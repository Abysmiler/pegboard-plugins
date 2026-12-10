// 待办's data and everything that changes it, without any UI: each change returns new data and leaves the old as it
// was. Saved as one JSON text in Pegboard (see store.ts). The format has a version; this build writes version 1.

import { REPEATS, addDays, dayLabel, groupLabel, isDay, isRepeat, nextAfter } from './dates.ts';
import type { Day, Repeat } from './dates.ts';

export const VERSION = 1;
export const INBOX = 'inbox';

export type Step = { id: string; title: string; done: boolean };
export type Task = {
  id: string;
  list: string;
  title: string;
  /** The day it is for; none: 随时. */
  date: Day | null;
  repeat: Repeat | null;
  important: boolean;
  /** When it was done (ms since 1970), or null. */
  done: number | null;
  note: string;
  steps: Step[];
  created: number;
};
export type List = { id: string; name: string };
/** Tasks are kept in the user's order: new ones first, drags move them. */
export type Data = { version: number; lists: List[]; tasks: Task[] };

export const empty = (): Data => ({ version: VERSION, lists: [{ id: INBOX, name: '收集箱' }], tasks: [] });

const text = (v: unknown, max: number): v is string => typeof v === 'string' && [...v].length <= max;
export const MAX_TITLE = 500;
export const MAX_NOTE = 20000;
export const MAX_LIST = 60;

/**
 * Reads saved text. Fields this build does not know are kept as they are, so saving does not lose what a later
 * build of the same format wrote. Anything else it cannot read (a later format, text that is not this format, an
 * entry it does not understand) is refused whole: the caller then neither shows nor saves, so nothing is written
 * over it.
 */
export function load(saved: string | null): { data: Data } | { problem: string } {
  if (saved === null || saved === '') return { data: empty() };
  const keep = '为了不覆盖它，待办先不打开。';
  let raw: unknown;
  try { raw = JSON.parse(saved); } catch { return { problem: '保存的数据读不出来。' + keep }; }
  const d = raw as Partial<Data> | null;
  if (!d || typeof d !== 'object' || typeof d.version !== 'number' || !Array.isArray(d.lists) || !Array.isArray(d.tasks)) {
    return { problem: '保存的数据不是待办的格式。' + keep };
  }
  if (d.version > VERSION) return { problem: '这些数据是更新版本的待办保存的，请先更新待办。' };
  const badLists = d.lists.filter(l => !l || typeof l.id !== 'string' || !l.id || !text(l.name, MAX_LIST)).length;
  const badTasks = d.tasks.filter(t => !(
    !!t && typeof t.id === 'string' && typeof t.list === 'string' && text(t.title, MAX_TITLE) &&
    (t.date === null || isDay(t.date)) && (t.repeat === null || isRepeat(t.repeat)) &&
    typeof t.important === 'boolean' && (t.done === null || Number.isFinite(t.done)) &&
    typeof t.note === 'string' && Array.isArray(t.steps) && Number.isFinite(t.created) &&
    t.steps.every(s => !!s && typeof s.id === 'string' && typeof s.title === 'string' && typeof s.done === 'boolean')
  )).length;
  if (badLists + badTasks) return { problem: `保存的数据里有 ${badLists + badTasks} 条读不懂。` + keep };
  const lists = [...d.lists];
  if (!lists.some(l => l.id === INBOX)) lists.unshift({ id: INBOX, name: '收集箱' });
  // A task whose list has gone (it cannot be, unless the text was edited) goes to 收集箱 rather than out of sight.
  const known = new Set(lists.map(l => l.id));
  const tasks = d.tasks.map(t => (known.has(t.list) ? t : { ...t, list: INBOX }));
  return { data: { ...d, version: VERSION, lists, tasks } as Data };
}

/** What a view shows. */
export type View =
  | { kind: 'today' }
  | { kind: 'planned' }
  | { kind: 'important' }
  | { kind: 'done' }
  | { kind: 'list'; id: string };
export type Section = {
  key: string;
  title: string | null;
  /** 已过期: shown with a small red dot. */
  late?: boolean;
  /** Folded away until opened (已完成 in a list). */
  fold?: 'open' | 'closed';
  tasks: Task[];
  /** Dragging reorders tasks here. */
  sortable?: boolean;
};

const localDay = (ms: number): Day => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const byDate = (a: Task, b: Task) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : 0);

/** The sections of a view, in the user's order within each. */
export function sections(data: Data, view: View, today: Day): Section[] {
  const open = data.tasks.filter(t => t.done === null);
  const done = data.tasks.filter(t => t.done !== null);
  switch (view.kind) {
    case 'today': return [
      { key: 'late', title: '已过期', late: true, tasks: open.filter(t => t.date !== null && t.date < today).sort(byDate) },
      { key: 'today', title: null, tasks: open.filter(t => t.date === today), sortable: true },
      { key: 'done', title: '已完成', fold: 'open', tasks: done.filter(t => localDay(t.done!) === today).sort((a, b) => b.done! - a.done!) },
    ];
    case 'planned': {
      const dated = open.filter(t => t.date !== null).sort(byDate);
      const out: Section[] = [];
      for (const t of dated) {
        const key = t.date! < today ? 'late' : t.date!;
        const last = out.at(-1);
        if (last?.key === key) last.tasks.push(t);
        else out.push({ key, title: key === 'late' ? '已过期' : groupLabel(key, today), late: key === 'late', tasks: [t] });
      }
      return out;
    }
    case 'important': return [{ key: 'important', title: null, tasks: open.filter(t => t.important), sortable: true }];
    case 'done': {
      const out: Section[] = [];
      for (const t of [...done].sort((a, b) => b.done! - a.done!)) {
        const key = localDay(t.done!);
        const last = out.at(-1);
        if (last?.key === key) last.tasks.push(t);
        else out.push({ key, title: groupLabel(key, today), tasks: [t] });
      }
      return out;
    }
    case 'list': return [
      { key: 'open', title: null, tasks: open.filter(t => t.list === view.id), sortable: true },
      { key: 'done', title: '已完成', fold: 'closed', tasks: done.filter(t => t.list === view.id).sort((a, b) => b.done! - a.done!) },
    ];
  }
}

/** Search across every list: title, note and steps, any letter case. Grouped by list, lists in their order. */
export function search(data: Data, query: string): Section[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [];
  const hit = (t: Task) => [t.title, t.note, ...t.steps.map(s => s.title)].some(s => s.toLocaleLowerCase().includes(q));
  return data.lists
    .map(l => ({ key: l.id, title: l.name, tasks: data.tasks.filter(t => t.list === l.id && hit(t)).sort((a, b) => Number(a.done !== null) - Number(b.done !== null)) }))
    .filter(s => s.tasks.length);
}

/** The numbers beside each entry of the sidebar: tasks not done yet. */
export function counts(data: Data, today: Day) {
  const open = data.tasks.filter(t => t.done === null);
  const lists: Record<string, number> = {};
  for (const l of data.lists) lists[l.id] = 0;
  for (const t of open) lists[t.list] = (lists[t.list] ?? 0) + 1;
  return {
    today: open.filter(t => t.date !== null && t.date <= today).length,
    planned: open.filter(t => t.date !== null).length,
    important: open.filter(t => t.important).length,
    lists,
  };
}

/** A new task from the add box, first in its view: 今天 and 计划 give it today, 重要 a star, a list itself. */
export function addTask(data: Data, view: View, title: string, today: Day, id: string, now: number): Data {
  const task: Task = {
    id, title: title.trim().slice(0, MAX_TITLE),
    list: view.kind === 'list' && data.lists.some(l => l.id === view.id) ? view.id : INBOX,
    date: view.kind === 'today' || view.kind === 'planned' ? today : null,
    repeat: null, important: view.kind === 'important', done: null, note: '', steps: [], created: now,
  };
  return { ...data, tasks: [task, ...data.tasks] };
}

export const find = (data: Data, id: string) => data.tasks.find(t => t.id === id);
const change = (data: Data, id: string, fn: (t: Task) => Task): Data => ({ ...data, tasks: data.tasks.map(t => (t.id === id ? fn(t) : t)) });

export const rename = (data: Data, id: string, title: string) => {
  const clean = title.trim().slice(0, MAX_TITLE);
  return clean ? change(data, id, t => ({ ...t, title: clean })) : data;
};
export const setNote = (data: Data, id: string, note: string) => change(data, id, t => ({ ...t, note: note.slice(0, MAX_NOTE) }));
export const setImportant = (data: Data, id: string, important: boolean) => change(data, id, t => ({ ...t, important }));
/** A task without a day cannot repeat: clearing the day clears the repeat. */
export const setDate = (data: Data, id: string, date: Day | null) => change(data, id, t => ({ ...t, date, repeat: date === null ? null : t.repeat }));
/** Repeating needs a day: one without gets today. */
export const setRepeat = (data: Data, id: string, repeat: Repeat | null, today: Day) =>
  change(data, id, t => ({ ...t, repeat, date: repeat && t.date === null ? today : t.date }));
export const moveToList = (data: Data, id: string, list: string) =>
  data.lists.some(l => l.id === list) ? change(data, id, t => ({ ...t, list })) : data;

/**
 * Done or not done. A repeating task that is done comes back as a new task, in its place, for its next day; the done
 * one keeps its day and stops repeating, so undoing it does not repeat twice.
 */
export function setDone(data: Data, id: string, done: boolean, today: Day, now: number, nextId: string): Data {
  const task = find(data, id);
  if (!task || (task.done !== null) === done) return data;
  if (!done) return change(data, id, t => ({ ...t, done: null }));
  const finished: Task = { ...task, done: now, repeat: null };
  if (!task.repeat || !task.date) return change(data, id, () => finished);
  const next: Task = { ...task, id: nextId, date: nextAfter(task.date, task.repeat, today), done: null, created: now, steps: task.steps.map(s => ({ ...s, done: false })) };
  return { ...data, tasks: data.tasks.flatMap(t => (t.id === id ? [next, finished] : [t])) };
}

/** What a deletion took away, enough to put it back where it was. */
export type Removed = { tasks: { task: Task; at: number }[]; list?: { list: List; at: number } };

function take(data: Data, keep: (t: Task) => boolean): { tasks: Task[]; removed: Removed['tasks'] } {
  const tasks: Task[] = [], removed: Removed['tasks'] = [];
  data.tasks.forEach((task, at) => (keep(task) ? tasks.push(task) : removed.push({ task, at })));
  return { tasks, removed };
}
export function removeTask(data: Data, id: string): { data: Data; removed: Removed } {
  const { tasks, removed } = take(data, t => t.id !== id);
  return { data: { ...data, tasks }, removed: { tasks: removed } };
}
/** Deletes a list and its tasks. 收集箱 stays. */
export function removeList(data: Data, id: string): { data: Data; removed: Removed } {
  const at = data.lists.findIndex(l => l.id === id);
  if (id === INBOX || at < 0) return { data, removed: { tasks: [] } };
  const { tasks, removed } = take(data, t => t.list !== id);
  return { data: { ...data, lists: data.lists.filter(l => l.id !== id), tasks }, removed: { tasks: removed, list: { list: data.lists[at], at } } };
}
export function removeDone(data: Data, list: string): { data: Data; removed: Removed } {
  const { tasks, removed } = take(data, t => !(t.list === list && t.done !== null));
  return { data: { ...data, tasks }, removed: { tasks: removed } };
}
/** Puts back what was deleted, at its places, as far as they still exist. Tasks whose list is gone go to 收集箱. */
export function restore(data: Data, removed: Removed): Data {
  const lists = [...data.lists];
  if (removed.list && !lists.some(l => l.id === removed.list!.list.id)) lists.splice(Math.min(removed.list.at, lists.length), 0, removed.list.list);
  const known = new Set(lists.map(l => l.id));
  const tasks = [...data.tasks];
  for (const { task, at } of [...removed.tasks].sort((a, b) => a.at - b.at)) {
    if (tasks.some(t => t.id === task.id)) continue;
    tasks.splice(Math.min(at, tasks.length), 0, known.has(task.list) ? task : { ...task, list: INBOX });
  }
  return { ...data, lists, tasks };
}

/** Moves a task to just before or after another, in the order every view shares. */
export function moveTask(data: Data, id: string, target: string, where: 'before' | 'after'): Data {
  const task = find(data, id);
  if (!task || id === target || !find(data, target)) return data;
  const rest = data.tasks.filter(t => t.id !== id);
  const at = rest.findIndex(t => t.id === target) + (where === 'after' ? 1 : 0);
  return { ...data, tasks: [...rest.slice(0, at), task, ...rest.slice(at)] };
}

export function addList(data: Data, name: string, id: string): Data {
  return { ...data, lists: [...data.lists, { id, name: cleanName(data, name) }] };
}
export const renameList = (data: Data, id: string, name: string) =>
  id === INBOX || !name.trim() ? data : { ...data, lists: data.lists.map(l => (l.id === id ? { ...l, name: name.trim().slice(0, MAX_LIST) } : l)) };
/** “新清单”, or “新清单 2” when that name is taken. */
function cleanName(data: Data, name: string) {
  const base = name.trim().slice(0, MAX_LIST) || '新清单';
  const taken = new Set(data.lists.map(l => l.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}
/** Reorders the lists. 收集箱 stays first. */
export function moveList(data: Data, id: string, target: string, where: 'before' | 'after'): Data {
  if (id === INBOX || id === target) return data;
  const list = data.lists.find(l => l.id === id);
  if (!list) return data;
  const rest = data.lists.filter(l => l.id !== id);
  const at = Math.max(1, rest.findIndex(l => l.id === target) + (where === 'after' ? 1 : 0));
  return { ...data, lists: [...rest.slice(0, at), list, ...rest.slice(at)] };
}

export const addStep = (data: Data, id: string, title: string, stepId: string) =>
  title.trim() ? change(data, id, t => ({ ...t, steps: [...t.steps, { id: stepId, title: title.trim().slice(0, MAX_TITLE), done: false }] })) : data;
export const setStep = (data: Data, id: string, stepId: string, patch: Partial<Pick<Step, 'title' | 'done'>>) =>
  change(data, id, t => ({ ...t, steps: t.steps.map(s => (s.id === stepId ? { ...s, ...patch, title: (patch.title ?? s.title).trim().slice(0, MAX_TITLE) || s.title } : s)) }));
export const removeStep = (data: Data, id: string, stepId: string) => change(data, id, t => ({ ...t, steps: t.steps.filter(s => s.id !== stepId) }));

/** Bytes the saved text takes, of Pegboard's 1 MiB. */
export const LIMIT = 1 << 20;
export const size = (data: Data) => new TextEncoder().encode(JSON.stringify(data)).length;

/** The task's line under its title: what the view does not already say. */
export function facts(task: Task, view: View | null, today: Day, listName: (id: string) => string) {
  const out: { kind: 'list' | 'date' | 'repeat' | 'steps' | 'note'; text: string; late?: boolean }[] = [];
  if (!view || view.kind !== 'list') out.push({ kind: 'list', text: listName(task.list) });
  const showDate = task.date && task.done === null && !(view?.kind === 'planned') && !(view?.kind === 'today' && task.date === today);
  if (showDate) out.push({ kind: 'date', text: dayLabel(task.date!, today), late: task.date! < today });
  if (task.repeat && task.done === null) out.push({ kind: 'repeat', text: REPEATS[task.repeat] });
  if (task.steps.length) out.push({ kind: 'steps', text: `${task.steps.filter(s => s.done).length}/${task.steps.length}` });
  if (task.note.trim()) out.push({ kind: 'note', text: '有备注' });
  return out;
}

/** Tomorrow, for the menus. */
export const tomorrow = (today: Day) => addDays(today, 1);
