// pegboard.js：插件页面和 Pegboard 说话用的小库，对应接入约定 1（docs/contract.md）。没有依赖，不用构建：
// 复制到页面旁边用 <script type="module"> 引入，或者在构建工具里 import。
//
// 一定要在入口模块里静态引入它：Pegboard 在页面加载完时只发一次连接消息，这个模块一加载就开始等，晚了就收不到。

const MAX_RUNNING = 8;
const MAX_TITLE = 40;
const MAX_NOTE = 80;
const LIMIT = 1 << 20;

/** Pegboard 回的错误码：`busy` 稍后可以重试，`too-large` 超过 1 MiB，`invalid` 请求不对，`storage` 本机读写失败。 */
export class PegboardError extends Error {
  /** @param {string} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = 'PegboardError';
    this.code = code;
  }
}

const MESSAGES = {
  busy: 'Pegboard 正在处理上一个请求。',
  'too-large': '内容超过 1 MiB，没有保存。',
  invalid: '请求的格式不对。',
  storage: '本机读写没有成功。',
};

/** @type {Promise<MessagePort | null>} */
const arrived = new Promise(resolve => {
  // 不在框架里（比如开发时直接用浏览器打开）：没有 Pegboard。
  if (window.parent === window) return resolve(null);
  addEventListener('message', function listen(event) {
    if (event.source !== window.parent || event.data?.type !== 'pegboard:connect' || event.ports.length !== 1) return;
    removeEventListener('message', listen);
    resolve(event.ports[0]);
  });
});

/** @type {Promise<import('./pegboard').Pegboard | null> | null} */
let connection = null;

/**
 * 连上 Pegboard。在 Pegboard 里得到一个连接；不在 Pegboard 里（浏览器直接打开）或 `timeout` 毫秒内没等到，得到 null。
 * 多次调用得到同一个连接。
 * @param {{ timeout?: number }} [options]
 */
export function connect({ timeout = 5000 } = {}) {
  connection ??= Promise.race([arrived, new Promise(resolve => setTimeout(resolve, timeout, null))])
    .then(port => (port ? open(port) : null));
  return connection;
}

/** @param {MessagePort} port */
function open(port) {
  let request = 0;
  /** @type {Map<number, { resolve: (value: string | null) => void, reject: (error: Error) => void }>} */
  const waiting = new Map();
  /** Requests not sent yet, oldest first; at most one is out at a time. @type {{ fields: object, attempt: number, resolve: (v: string | null) => void, reject: (e: Error) => void }[]} */
  const queue = [];
  let sending = false;
  /** @type {Map<number, Task>} */
  const tasks = new Map();
  let lastTask = 0;

  port.onmessage = ({ data: m }) => {
    if (m?.type === 'pegboard:data-result' && waiting.has(m.request)) {
      const { resolve, reject } = /** @type {NonNullable<ReturnType<typeof waiting.get>>} */ (waiting.get(m.request));
      waiting.delete(m.request);
      if (m.ok) resolve(m.value ?? null);
      else reject(new PegboardError(String(m.error), MESSAGES[/** @type {keyof MESSAGES} */ (m.error)] ?? '操作没有完成。'));
    } else if (m?.type === 'pegboard:cancel' && Number.isSafeInteger(m.task)) {
      tasks.get(m.task)?._cancel();
    }
  };

  /** Sends the oldest waiting request now, in this same turn of the event loop: a page being closed may not get another. */
  function next() {
    if (sending || !queue.length) return;
    sending = true;
    const job = /** @type {(typeof queue)[number]} */ (queue[0]);
    const id = ++request;
    new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      port.postMessage({ type: 'pegboard:data', request: id, ...job.fields });
    }).then(
      value => { queue.shift(); job.resolve(/** @type {string | null} */ (value)); },
      e => {
        // `busy`: try the same request again shortly, still ahead of the ones behind it.
        if (e instanceof PegboardError && e.code === 'busy' && job.attempt < 3) {
          job.attempt++;
          sending = false;
          setTimeout(next, 150 * job.attempt);
          return;
        }
        queue.shift();
        job.reject(e);
      },
    ).finally(() => {
      if (queue[0] === job) return; // waiting to try again
      sending = false;
      next();
    });
  }

  /**
   * One request at a time, in the order they were made: each waits for the reply to the one before. When nothing is
   * out, the request is posted at once, before this call returns.
   */
  function call(/** @type {object} */ fields) {
    const result = new Promise((resolve, reject) => queue.push({ fields, attempt: 0, resolve, reject }));
    next();
    return /** @type {Promise<string | null>} */ (result);
  }

  class Task {
    /** @param {import('./pegboard').TaskInit} init */
    constructor(init) {
      const title = text(init.title, MAX_TITLE, 'title');
      if (typeof init.background !== 'boolean' || typeof init.cancellable !== 'boolean') {
        throw new TypeError('任务要写明 background 和 cancellable（true 或 false）。');
      }
      if ([...tasks.values()].filter(t => t.running).length >= MAX_RUNNING) {
        throw new RangeError(`一个页面同时最多 ${MAX_RUNNING} 个运行中的任务。`);
      }
      this.id = ++lastTask;
      this.running = true;
      /** 用户在 Pegboard 里点了取消（只有 cancellable 的任务会收到）。收到后尽快停下，再调用 cancelled()。 */
      this.oncancel = /** @type {(() => void) | null} */ (null);
      tasks.set(this.id, this);
      this._send({ state: 'running', title, background: init.background, cancellable: init.cancellable, ...(init.percent === undefined ? {} : { percent: percent(init.percent) }) });
    }
    /** 进度 0～100；null 表示不知道。 @param {number | null} value */
    progress(value) { this._running({ percent: percent(value) }); }
    /** 改任务名。 @param {string} title */
    rename(title) { this._running({ title: text(title, MAX_TITLE, 'title') }); }
    /** 做完了。 @param {string} [note] */
    done(note) { this._end('done', note); }
    /** 失败了。 @param {string} [note] */
    fail(note) { this._end('failed', note); }
    /** 按用户的要求停下了。 @param {string} [note] */
    cancelled(note) { this._end('cancelled', note); }
    _running(/** @type {object} */ fields) { if (this.running) this._send({ state: 'running', ...fields }); }
    _end(/** @type {string} */ state, /** @type {string | undefined} */ note) {
      if (!this.running) return;
      const extra = note === undefined ? {} : { note: text(note, MAX_NOTE, 'note') };
      this.running = false;
      this._send({ state, ...extra });
      tasks.delete(this.id);
    }
    _cancel() { if (this.running) this.oncancel?.(); }
    _send(/** @type {object} */ fields) { port.postMessage({ type: 'pegboard:task', task: this.id, ...fields }); }
  }

  return {
    data: {
      /** 读出这个插件保存的文本；从没保存过是 null。 */
      read: () => call({ op: 'read' }),
      /** 整份替换保存的文本，最多 1 MiB（UTF-8）。写进磁盘后才算完成。 @param {string} value */
      write: async (value) => {
        if (typeof value !== 'string') throw new TypeError('只能保存字符串。');
        if (new TextEncoder().encode(value).length > LIMIT) throw new PegboardError('too-large', MESSAGES['too-large']);
        await call({ op: 'write', value });
      },
    },
    /** 开始一个要 Pegboard 知道的耗时任务。 @param {import('./pegboard').TaskInit} init */
    task: (init) => new Task(init),
  };
}

/** @param {unknown} value @param {number} max @param {string} what */
function text(value, max, what) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s || [...s].length > max || /\p{Cc}/u.test(s)) throw new TypeError(`${what} 要有 1～${max} 个字符，不能有换行。`);
  return s;
}
/** @param {number | null} value */
function percent(value) {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) throw new RangeError('进度要在 0～100 之间。');
  return value;
}

// Only pages that opt in track an editor. No parent access, data copy or connection required.
// A hidden frame keeps its viewport dimensions and visibilityState, but stops intersecting the screen.
if (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-pb-resume') && window.parent !== window) {
  /** @type {HTMLInputElement | HTMLTextAreaElement | null} */
  let editor = null;
  /** @param {EventTarget | null} target @returns {target is HTMLInputElement | HTMLTextAreaElement} */
  function editable(target) {
    return (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && ['text', 'search'].includes(target.type)))
      && target.hasAttribute('data-pb-edit') && !target.matches(':disabled, [readonly]');
  }
  document.addEventListener('focusin', ({ target }) => { editor = editable(target) ? target : null; }, true);
  // A press on blank paper can blur a field without a subsequent focusin. A deliberate blur stays in
  // this document; switching tabs instead blurs the frame just after its focused field.
  document.addEventListener('pointerdown', e => { if (e.target !== editor) editor = null; }, true);
  document.addEventListener('focusout', ({ target }) => {
    if (target === editor) requestAnimationFrame(() => {
      if (editor === target && document.hasFocus() && document.activeElement !== editor) editor = null;
    });
  }, true);
  // Out-of-flow boxes escape scrollports between them and their containing block.
  /** @param {HTMLElement} node */
  function clipParent(node) {
    const { position } = getComputedStyle(node);
    if (position === 'absolute' || position === 'fixed') return node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
    return node.parentElement;
  }
  // checkVisibility() still succeeds for boxes scrolled outside a clipping ancestor. Intersect
  // synchronously: focus can return from a modal before a new observer callback or frame.
  /** @param {HTMLElement} field */
  function inView(field) {
    const box = field.getBoundingClientRect();
    let left = Math.max(0, box.left), right = Math.min(document.documentElement.clientWidth, box.right);
    let top = Math.max(0, box.top), bottom = Math.min(document.documentElement.clientHeight, box.bottom);
    for (let parent = clipParent(field); parent; parent = clipParent(parent)) {
      const { overflowX, overflowY } = getComputedStyle(parent);
      if (overflowX === 'visible' && overflowY === 'visible') continue;
      const rect = parent.getBoundingClientRect();
      if (overflowX !== 'visible') {
        const x = rect.left + parent.clientLeft;
        left = Math.max(left, x);
        right = Math.min(right, x + parent.clientWidth);
      }
      if (overflowY !== 'visible') {
        const y = rect.top + parent.clientTop;
        top = Math.max(top, y);
        bottom = Math.min(bottom, y + parent.clientHeight);
      }
    }
    return left < right && top < bottom;
  }
  function resume() {
    const field = editor;
    if (!field || document.activeElement === field) return;
    editor = null;
    if (document.activeElement !== document.body || !field.isConnected || !editable(field)) return;
    if (field.closest('[inert], [hidden], [aria-hidden=true]') || !field.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
    if (inView(field)) field.focus({ preventScroll: true });
  }
  // A modal can hand focus back without ever hiding the page. A tab switch instead changes
  // intersection without focusing the frame. Both return paths must respect a newer focus.
  window.addEventListener('focus', resume);
  let hidden = false;
  new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (hidden && entry.isIntersecting) resume();
      hidden = !entry.isIntersecting;
    }
  }).observe(document.documentElement);
}
