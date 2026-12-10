import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { checkFiles, checkManifest, label, part, safePath, validId } from '../rules.mjs';
import { check, crc32, pack } from '../pack.mjs';

const manifest = (fields = {}) => JSON.stringify({ id: 'sample', name: '样本', version: '0.1.0', category: '测试', contract: { min: 1, max: 1 }, entry: 'web/index.html', ...fields });

test('names follow the package rules Pegboard checks', () => {
  for (const good of ['web/index.html', 'a', 'a-b_c.d', 'x/y/z.js', 'con1', 'comx', 'com10.js', 'lpt.txt', '.well-known/x']) assert.ok(safePath(good), good);
  // The cases Pegboard's own tests refuse (rejects_ambiguous_and_unsafe_paths), and a few more.
  for (const bad of ['../other', '/absolute', 'X:ads', 'x\\file', 'AUX.txt', 'com1.bin', 'x/./y', 'x//y', 'a.', '', 'a b', '中文.js', 'nul', 'Lpt9', 'x/'.repeat(121) + 'x']) {
    assert.ok(!safePath(bad), bad);
  }
  assert.ok(part('a'.repeat(100)) && !part('a'.repeat(101)));
  assert.ok(validId('todo') && validId('my-plugin-2') && !validId('Todo') && !validId('2do') && !validId('my_plugin') && !validId('con') && !validId('a'.repeat(65)));
  assert.ok(label('待办', 80) && !label(' 待办', 80) && !label('待\n办', 80) && !label('\u202E待办', 80) && !label('', 80) && !label('长'.repeat(81), 80));
});

test('manifests are checked as Pegboard checks them', () => {
  assert.equal(checkManifest(manifest()).manifest.id, 'sample');
  assert.match(checkManifest('{').problem, /不是有效的 JSON/);
  assert.match(checkManifest(manifest({ icon: 'x.svg' })).problem, /多了 icon/);
  assert.match(checkManifest(JSON.stringify({ id: 'sample' })).problem, /缺少 name/);
  assert.match(checkManifest(manifest({ contract: { min: 1, max: 1, extra: 1 } })).problem, /不是有效的插件清单/);
  assert.match(checkManifest(manifest({ id: 'Sample' })).problem, /^id /);
  assert.match(checkManifest(manifest({ version: '1.0 beta' })).problem, /^version /);
  assert.match(checkManifest(manifest({ contract: { min: 2, max: 1 } })).problem, /^contract /);
  assert.match(checkManifest(manifest({ contract: { min: 0, max: 0 } })).problem, /只支持旧的接入约定/);
  assert.match(checkManifest(manifest({ entry: 'web/index.htm' })).problem, /^entry /);
  assert.match(checkManifest(manifest({ entry: '../index.html' })).problem, /^entry /);
  // A plugin for a later contract may carry fields this kit does not know: it needs a newer Pegboard.
  assert.match(checkManifest(manifest({ contract: { min: 2, max: 2 }, icon: 'x.svg' })).problem, /需要更新版本的 Pegboard/);
});

test('the file list is checked for names, sizes and spellings', () => {
  const ok = new Map([['pegboard.json', 100], ['web/index.html', 10], ['web/app.js', 10]]);
  assert.deepEqual(checkFiles(ok), []);
  assert.match(checkFiles(new Map([['web/index.html', 1]])).join(), /缺少 pegboard\.json/);
  assert.match(checkFiles(new Map([...ok, ['Web/other.js', 1]])).join(), /重名或冲突/);
  assert.match(checkFiles(new Map([...ok, ['web/app.js/x', 1]])).join(), /重名或冲突/);
  assert.match(checkFiles(new Map([...ok, ['web/big.bin', 8 * 1024 * 1024 + 1]])).join(), /文件太大/);
  assert.match(checkFiles(new Map([...ok, ['pegboard.json', 16 * 1024 + 1]])).join(), /文件太大/);
  const many = new Map(ok);
  for (let i = 0; i < 512; i++) many.set(`f/${i}.js`, 1);
  assert.match(checkFiles(many).join(), /文件太多/);
});

/** The entries of a ZIP, read from its central directory, with each file inflated and its CRC checked. */
function unzip(bytes) {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = bytes.readUInt16LE(end + 10);
  let at = bytes.readUInt32LE(end + 16);
  const files = [];
  for (let i = 0; i < count; i++) {
    assert.equal(bytes.readUInt32LE(at), 0x02014b50);
    const method = bytes.readUInt16LE(at + 10), crc = bytes.readUInt32LE(at + 16), size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28), local = bytes.readUInt32LE(at + 42);
    assert.equal(bytes.readUInt32LE(at + 38), 0, 'no attributes: Pegboard reads a plain file');
    const name = bytes.toString('utf8', at + 46, at + 46 + nameLength);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    assert.deepEqual(bytes.subarray(local + 4, local + 30), bytes.subarray(at + 6, at + 32), 'local and central headers agree');
    const start = local + 30 + bytes.readUInt16LE(local + 26);
    const body = bytes.subarray(start, start + size);
    const data = method === 8 ? inflateRawSync(body) : body;
    assert.equal(crc32(data), crc);
    files.push([name, data.toString('utf8')]);
    at += 46 + nameLength;
  }
  return files;
}

test('a folder packs into the same bytes every time, named for its release', t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pegboard-kit-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dist = path.join(root, 'dist');
  mkdirSync(path.join(dist, 'web'), { recursive: true });
  writeFileSync(path.join(dist, 'pegboard.json'), manifest());
  writeFileSync(path.join(dist, 'web', 'index.html'), '<p>样本</p>'.repeat(50));
  writeFileSync(path.join(dist, 'web', 'app.js'), 'x');
  const first = pack(dist, path.join(root, 'out'));
  assert.equal(path.basename(first.file), 'sample-0.1.0.zip');
  assert.deepEqual(unzip(first.bytes), [['pegboard.json', manifest()], ['web/app.js', 'x'], ['web/index.html', '<p>样本</p>'.repeat(50)]]);
  const second = pack(dist, path.join(root, 'again'));
  assert.equal(second.sha256, first.sha256);
  assert.deepEqual(readFileSync(second.file), first.bytes);

  writeFileSync(path.join(dist, 'pegboard.json'), manifest({ entry: 'web/missing.html' }));
  assert.throws(() => pack(dist, path.join(root, 'out')), /入口页面不存在/);
  writeFileSync(path.join(dist, 'pegboard.json'), manifest());
  writeFileSync(path.join(dist, 'web', 'bad name.js'), '');
  assert.throws(() => pack(dist, path.join(root, 'out')), /文件名不能用：web\/bad name\.js/);
  rmSync(path.join(dist, 'web', 'bad name.js'));
  assert.deepEqual(check(dist).problems, []);
});

test('links and junctions are refused, not followed', { skip: process.platform !== 'win32' }, t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pegboard-kit-'));
  const link = path.join(root, 'dist', 'web', 'out');
  t.after(() => { if (existsSync(link)) rmdirSync(link); rmSync(root, { recursive: true, force: true }); });
  mkdirSync(path.join(root, 'dist', 'web'), { recursive: true });
  mkdirSync(path.join(root, 'outside'));
  writeFileSync(path.join(root, 'outside', 'secret.txt'), 'secret');
  writeFileSync(path.join(root, 'dist', 'pegboard.json'), manifest());
  writeFileSync(path.join(root, 'dist', 'web', 'index.html'), '');
  execFileSync('cmd.exe', ['/C', 'mklink', '/J', link, path.join(root, 'outside')], { windowsHide: true });
  assert.match(check(path.join(root, 'dist')).problems.join(), /不能打包链接或联接点：web\/out/);
});

test('pegboard.js speaks the contract over the port Pegboard hands over', async () => {
  // A page in a frame: the parent window sends one connect message with a port.
  const listeners = [];
  const parent = {};
  Object.assign(globalThis, {
    window: globalThis,
    parent,
    addEventListener: (_, fn) => listeners.push(fn),
    removeEventListener: (_, fn) => listeners.splice(listeners.indexOf(fn), 1),
  });
  const { connect, PegboardError } = await import('../pegboard.js');
  const { port1: host, port2 } = new MessageChannel();
  // What the page posts, as it posts it.
  const sent = [];
  const post = port2.postMessage.bind(port2);
  port2.postMessage = m => { sent.push(m); post(m); };
  listeners.forEach(fn => fn({ source: {}, data: { type: 'pegboard:connect' }, ports: [port2] }));
  assert.equal(listeners.length, 1, 'a message from another window is ignored');
  listeners[0]({ source: parent, data: { type: 'pegboard:connect' }, ports: [port2] });
  assert.equal(listeners.length, 0);

  // Pegboard's side, as its data bridge answers: one request at a time, `busy` otherwise.
  let saved = null, busyOnce = true, inFlight = 0;
  const seen = [];
  host.onmessage = ({ data: m }) => {
    seen.push(m);
    if (m.type !== 'pegboard:data') return;
    const answer = body => host.postMessage({ type: 'pegboard:data-result', request: m.request, ...body });
    if (inFlight || (m.op === 'write' && busyOnce)) { busyOnce = false; return answer({ ok: false, error: 'busy' }); }
    inFlight++;
    setTimeout(() => {
      inFlight--;
      if (m.op === 'write') saved = m.value;
      answer({ ok: true, value: m.op === 'read' ? saved : null });
    }, 5);
  };
  const pegboard = await connect();
  assert.ok(pegboard);
  // A request is posted before the call returns when nothing else is out: a page being closed may get no later turn.
  // The next one waits for the reply to the first.
  const out = sent.length;
  const first = pegboard.data.read();
  assert.equal(sent.length, out + 1, 'posted at once');
  const second = pegboard.data.read();
  assert.equal(sent.length, out + 1, 'the second waits');
  await first;
  await second;
  assert.equal(sent.length, out + 2);
  assert.equal(await connect(), pegboard, 'one connection per page');
  assert.equal(await pegboard.data.read(), null);
  // Several writes at once go one after another; a busy answer is tried again.
  await Promise.all([pegboard.data.write('一'), pegboard.data.write('二'), pegboard.data.write('三')]);
  assert.equal(saved, '三');
  assert.equal(await pegboard.data.read(), '三');
  const requests = seen.filter(m => m.type === 'pegboard:data').map(m => m.request);
  assert.deepEqual(requests, [...requests].sort((a, b) => a - b), 'request numbers only grow');
  await assert.rejects(pegboard.data.write('字'.repeat(400000)), e => e instanceof PegboardError && e.code === 'too-large');

  // Tasks: the first message says everything, later ones only what changed; the end counts once.
  const task = pegboard.task({ title: '导出', background: true, cancellable: true });
  task.progress(40);
  let cancelled = false;
  task.oncancel = () => { cancelled = true; task.cancelled('已停止'); };
  host.postMessage({ type: 'pegboard:cancel', task: task.id });
  await new Promise(r => setTimeout(r, 20));
  assert.ok(cancelled && !task.running);
  task.done();
  assert.deepEqual(seen.filter(m => m.type === 'pegboard:task'), [
    { type: 'pegboard:task', task: 1, state: 'running', title: '导出', background: true, cancellable: true },
    { type: 'pegboard:task', task: 1, state: 'running', percent: 40 },
    { type: 'pegboard:task', task: 1, state: 'cancelled', note: '已停止' },
  ]);
  assert.equal(pegboard.task({ title: '第二个', background: false, cancellable: false }).id, 2);
  assert.throws(() => pegboard.task({ title: '', background: true, cancellable: true }), TypeError);
  assert.throws(() => pegboard.task({ title: '缺字段' }), TypeError);
  for (let i = 0; i < 7; i++) pegboard.task({ title: `任务 ${i}`, background: true, cancellable: false });
  assert.throws(() => pegboard.task({ title: '第九个', background: true, cancellable: false }), RangeError);
  host.close();
});

// The variables Pegboard's shared style promises (contract “Pegboard 提供的样式”); Pegboard's own test checks the same list.
const SHARED = [
  'font', 'mono',
  'bg', 'surface', 'tile', 'ink', 'ink2', 'ink3', 'sub', 'faint', 'line', 'hover', 'press', 'edge',
  'blue', 'blue-soft', 'dot', 'pri', 'pri-ink', 'scrim', 'scroll', 'scroll-hover', 'lift', 'float', 'button-shadow',
  'radius-card', 'radius-control',
  'dur-pop', 'ease-pop', 'dur-smooth', 'ease-smooth', 'dur-quick', 'ease-quick', 'dur-tint', 'ease-tint',
];

test("pegboard.css takes Pegboard's shared style first and keeps its own values only as fallbacks", () => {
  const css = readFileSync(new URL('../pegboard.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim();
  assert.ok(css.startsWith('@import url("http://pegboard-plugin.localhost/shared/pegboard.css");'), 'the import comes first');
  // A fallback sits in :where(:root), which counts for nothing, so Pegboard's :root values win and a plugin's own
  // :root still overrides both.
  // Every --pb- declaration must sit in a :where(:root) block, wherever it is: at the top, after the @import, or inside
  // a media query. Take those blocks out and nothing with --pb- may be left.
  const outside = css.replace(/:where\(:root\)\s*\{[^}]*\}/g, '');
  assert.doesNotMatch(outside, /--pb-[a-z0-9-]+\s*:/, 'no variable outside :where(:root)');
  assert.deepEqual([...new Set([...css.matchAll(/--pb-([a-z0-9-]+):/g)].map((m) => m[1]))].sort(), [...SHARED].sort());
});
