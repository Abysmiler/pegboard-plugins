/** Schema 1 is a complete local snapshot. An entry keeps its ID across status, year, and group changes. */
export const categories = {
  books: { label: '书籍', field: '书名', unit: '本', states: ['想读', '在读', '已读'] },
  films: { label: '影视', field: '片名或剧名', unit: '部', states: ['想看', '在看', '已看'] },
  games: { label: '游戏', field: '游戏名', unit: '款', states: ['想玩', '在玩', '玩过'] },
} as const;
export const statuses = ['planned', 'active', 'done'] as const;
export const platforms = ['Steam', 'PlayStation', 'Nintendo Switch', 'Xbox', '移动端', '其他'];
export type Kind = keyof typeof categories;
export type Status = typeof statuses[number];
export interface Entry { id: string; kind: Kind; title: string; status: Status; year: number | null; platform: string | null }
export interface Library { version: 1; entries: Entry[] }
const wholeYear = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1000 && n <= 9999;
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const clean = (s: unknown, max: number): s is string => typeof s === 'string' && s.length > 0 && s.length <= max && s.trim() === s && !/[\u0000-\u001f\u007f]/.test(s);
const bad = () => new Error('收藏资料无法读取，原文件未改动。');

export function decode(text: string | null): Library {
  if (text === null) return { version: 1, entries: [] };
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { throw bad(); }
  if (!record(doc)) throw bad();
  if (doc.version !== 1) throw new Error('不支持这份收藏资料的版本，原文件未改动。');
  if (!Array.isArray(doc.entries)) throw bad();
  const ids = new Set<string>();
  for (const e of doc.entries) {
    if (!record(e) || typeof e.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(e.id) || ids.has(e.id)
      || !clean(e.title, 160) || typeof e.kind !== 'string' || !Object.hasOwn(categories, e.kind)
      || !statuses.includes(e.status as Status)
      || (e.kind !== 'games' && e.status === 'done' ? !wholeYear(e.year) : e.year !== null)
      || (e.platform !== null && (e.kind !== 'games' || !clean(e.platform, 48)))) throw bad();
    ids.add(e.id);
  }
  return doc as unknown as Library;
}

export function add(doc: Library, id: string, kind: Kind, name: string, platform: string | null = null): Library {
  const title = name.trim();
  if (!clean(title, 160)) throw new Error('请输入 1 至 160 个字符的作品名。');
  if (doc.entries.some(e => e.id === id)) throw new Error('没有生成新的作品标识，请重试。');
  const entry: Entry = { id, title, kind, status: 'planned', year: null, platform: kind === 'games' ? platform : null };
  return { ...doc, entries: [entry, ...doc.entries] };
}

export function readYear(text: string, now: number): number {
  const s = text.normalize('NFKC').trim();
  if (!/^[1-9][0-9]{3}$/.test(s)) throw new Error('请输入四位年份。');
  const value = Number(s);
  if (value > now) throw new Error(`不能晚于 ${now} 年。`);
  return value;
}

/** Supplying a year is a direct route from the plan into that year's completed works. */
export function setStatus(doc: Library, id: string, status: Status, now: number, selectedYear?: string): Library {
  const e = doc.entries.find(item => item.id === id);
  if (!e) throw new Error('没有找到这件作品。');
  const year = e.kind === 'games' || status !== 'done' ? null : selectedYear !== undefined ? readYear(selectedYear, now) : e.year ?? now;
  if (e.status === status && e.year === year) return doc;
  return { ...doc, entries: doc.entries.map(it => it.id === id ? { ...it, status, year } : it) };
}

export function without(doc: Library, id: string): Library {
  return { ...doc, entries: doc.entries.filter(e => e.id !== id) };
}

export interface Group { key: string; title: string; items: Entry[] }
const fold = (s: string) => s.normalize('NFKC').toLowerCase();
export function groups(doc: Library, kind: Kind, query = ''): Group[] {
  const q = fold(query.trim()), buckets = new Map<string, Group>();
  for (const e of doc.entries) {
    if (e.kind !== kind || (q && !fold(e.title).includes(q) && !(e.platform && fold(e.platform).includes(q)))) continue;
    const title = kind === 'games' ? e.platform ?? '未设平台' : e.status === 'done' ? String(e.year) : '计划清单';
    const key = kind === 'games' ? `p:${e.platform ?? ''}` : e.status === 'done' ? `y:${e.year}` : 'plan';
    if (!buckets.has(key)) buckets.set(key, { key, title, items: [] });
    buckets.get(key)!.items.push(e);
  }
  const list = [...buckets.values()];
  return kind === 'games' ? list : list.sort((a, b) => a.key === 'plan' ? -1 : b.key === 'plan' ? 1 : Number(b.title) - Number(a.title));
}
