// The checks Pegboard makes on a plugin package (contract 1), so a folder can be checked before it is packed.
// Pegboard is the authority: where the two differ, Pegboard decides and this file is corrected to match.
// The rules are in docs/contract.md.

/** What Pegboard 0.0.9 supports. A plugin fits when its own range shares a version with this one. */
export const CONTRACT = Object.freeze({ min: 1, max: 1 });

export const LIMITS = Object.freeze({
  zip: 16 << 20,
  entries: 512,
  file: 8 << 20,
  total: 32 << 20,
  manifest: 16 << 10,
  path: 240,
  part: 100,
});

export const MANIFEST = 'pegboard.json';
const FIELDS = ['id', 'name', 'version', 'category', 'contract', 'entry'];
const bytes = s => Buffer.byteLength(s, 'utf8');

/** One part of a path: letters, digits, `.`, `_`, `-`; not `.` or `..`, no trailing dot, no Windows device name. */
export function part(s) {
  if (!s || bytes(s) > LIMITS.part || s.endsWith('.') || s === '.' || s === '..') return false;
  if (!/^[A-Za-z0-9._-]+$/.test(s)) return false;
  const stem = s.split('.')[0].toUpperCase();
  if (['CON', 'PRN', 'AUX', 'NUL'].includes(stem)) return false;
  return !/^(COM|LPT)[0-9]$/.test(stem);
}

/** A path inside a package: parts joined by `/`, at most 240 bytes. */
export const safePath = s => typeof s === 'string' && bytes(s) <= LIMITS.path && s.split('/').every(part);

/** A plugin identifier: a lowercase letter, then lowercase letters, digits and `-`; at most 64 bytes. */
export const validId = s => typeof s === 'string' && bytes(s) <= 64 && part(s) && /^[a-z][a-z0-9-]*$/.test(s);

/** A name for people: not empty, no spaces around it, no control or direction characters, at most `limit` characters. */
export function label(s, limit) {
  return typeof s === 'string' && s.length > 0 && s.trim() === s && [...s].length <= limit &&
    !/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(s);
}

const integer = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

/**
 * Checks a manifest's text. Returns `{ manifest }`, or `{ problem }` with the sentence Pegboard would show. Unknown
 * fields are refused unless the plugin is written for a later contract than this kit knows: Pegboard then reads only
 * `contract` and asks for a newer Pegboard.
 */
export function checkManifest(text) {
  let m;
  try { m = JSON.parse(text); } catch { return { problem: 'pegboard.json 不是有效的 JSON。' }; }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { problem: 'pegboard.json 不是有效的插件清单，请核对字段。' };
  const later = m.contract && integer(m.contract.min) && integer(m.contract.max) && m.contract.min <= m.contract.max && m.contract.min > CONTRACT.max;
  if (later) return { problem: '这个插件需要更新版本的 Pegboard（清单要的接入约定比这个工具包新）。' };
  const unknown = Object.keys(m).filter(k => !FIELDS.includes(k));
  const missing = FIELDS.filter(k => !(k in m));
  const range = m.contract && typeof m.contract === 'object' ? Object.keys(m.contract) : [];
  if (unknown.length || missing.length || range.length !== 2 || !('min' in m.contract) || !('max' in m.contract)) {
    const what = [...unknown.map(k => `多了 ${k}`), ...missing.map(k => `缺少 ${k}`)].join('，');
    return { problem: `pegboard.json 不是有效的插件清单${what ? `（${what}）` : ''}，请核对字段。` };
  }
  if (!validId(m.id)) return { problem: 'id 只能用小写字母开头，后面跟小写字母、数字和 -，最长 64 字节。' };
  if (!label(m.name, 80)) return { problem: 'name 不能为空，最多 80 个字符，首尾不留空格。' };
  if (!label(m.category, 40)) return { problem: 'category 不能为空，最多 40 个字符，首尾不留空格。' };
  if (!label(m.version, 32) || !/^[A-Za-z0-9.+-]+$/.test(m.version)) return { problem: 'version 只能用英文字母、数字和 .-+，最多 32 个字符。' };
  if (!integer(m.contract.min) || !integer(m.contract.max) || m.contract.min > m.contract.max) return { problem: 'contract 的 min、max 要是非负整数，min 不大于 max。' };
  if (m.contract.max < CONTRACT.min) return { problem: '这个插件只支持旧的接入约定，当前的 Pegboard 打不开。' };
  if (!safePath(m.entry) || !m.entry.endsWith('.html')) return { problem: 'entry 必须是包内的 .html 文件，用相对路径。' };
  return { manifest: m };
}

/**
 * Checks the list of files that would go into the package: their paths and sizes, the totals, the manifest and its
 * entry page. `files` maps each path (with `/`) to its size in bytes. Returns the problems found, empty when none.
 */
export function checkFiles(files) {
  const problems = [];
  const names = [...files.keys()];
  if (names.length > LIMITS.entries) problems.push(`文件太多：${names.length} 个，最多 ${LIMITS.entries} 个。`);
  let total = 0;
  // Every prefix, lower-cased, with how it is spelled and whether it is a folder: two spellings of one name, or a
  // name that is both a file and a folder, cannot both be in a package.
  const seen = new Map();
  for (const name of names) {
    const size = files.get(name);
    total += size;
    if (!safePath(name)) { problems.push(`文件名不能用：${name}。只用英文字母、数字、点、下划线、短横线。`); continue; }
    if (size > (name === MANIFEST ? LIMITS.manifest : LIMITS.file)) problems.push(`文件太大：${name}。`);
    const parts = name.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const prefix = parts.slice(0, i).join('/'), folder = i < parts.length;
      const before = seen.get(prefix.toLowerCase());
      if (!before) seen.set(prefix.toLowerCase(), { prefix, folder });
      else if (before.prefix !== prefix || !before.folder || !folder) { problems.push(`重名或冲突的路径：${prefix}。`); break; }
    }
  }
  if (total > LIMITS.total) problems.push(`解压后太大：${total} 字节，最多 ${LIMITS.total} 字节。`);
  if (!files.has(MANIFEST)) problems.push('根目录缺少 pegboard.json。');
  return problems;
}

/** The repository index is extensible. Unlike a plugin manifest, it ignores unknown fields at every level. */
export function checkCatalog(text) {
  if (typeof text !== 'string' || bytes(text) > (256 << 10)) return { problem: '目录不能超过 256 KiB。' };
  let catalog, members = -1; // The reviver also visits a synthetic root member.
  const nonIntegral = new WeakMap();
  try {
    catalog = JSON.parse(text, function (key, value, context) {
      if (!Array.isArray(this)) ++members;
      if (typeof value === 'number' && !/^(?:0|[1-9][0-9]*)$/.test(context.source)) {
        const fields = nonIntegral.get(this) ?? new Set(); fields.add(key); nonIntegral.set(this, fields);
      }
      return value;
    });
  } catch { return { problem: '目录不是有效的 JSON。' }; }
  // JSON.parse keeps only the last of two equal keys. Count key tokens in the already-valid input,
  // skipping complete strings (including escaped quotes), and compare to the surviving members.
  const keys = text.matchAll(/"(?:[^"\\]|\\.)*"\s*(:)?/g);
  for (const token of keys) if (token[1]) --members;
  if (members !== 0) return { problem: '目录的对象不能重复声明字段。' };
  const uint = (o, key) => integer(o?.[key]) && !nonIntegral.get(o)?.has(key);
  if (catalog?.format !== 1 || !uint(catalog,'format')) return { problem: '不支持这个目录格式。' };
  if (!Array.isArray(catalog.plugins) || catalog.plugins.length > 64) return { problem: '目录最多列 64 个插件。' };
  const ids = new Set(), hashes = new Set();
  for (const p of catalog.plugins) {
    if (!validId(p?.id) || ids.has(p.id) || !label(p.summary, 160)) return { problem: '目录标识重复或插件信息无效。' };
    ids.add(p.id);
    if (!Array.isArray(p.releases) || !p.releases.length || p.releases.length > 64) return { problem: '每个插件应有 1 到 64 个发行版本。' };
    const versions = new Set();
    for (const r of p.releases) {
      const v = r?.version;
      if (!label(r?.name, 80) || !label(r?.category, 40)) return { problem: '发行版本缺少有效的名称或分类。' };
      if (typeof v !== 'string' || v.split('.').length !== 3 || !v.split('.').every(n => integer(Number(n)) && String(Number(n)) === n) || versions.has(v)) return { problem: '目录版本必须是不重复的三段非负十进制整数。' };
      const range = r.contract;
      if (!uint(range, 'min') || !uint(range, 'max') || range.min > range.max) return { problem: '目录版本的接入范围无效。' };
      if (typeof r.sha256 !== 'string' || r.sha256.length !== 64 || !/^[0-9a-f]+$/.test(r.sha256) || hashes.has(r.sha256)) return { problem: '目录指纹重复或不是 64 位小写 SHA-256。' };
      versions.add(v); hashes.add(r.sha256);
    }
  }
  return { catalog };
}
