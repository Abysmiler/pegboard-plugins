import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayLabel, groupLabel, isDay, nextAfter, nextMonday, weekday } from '../src/dates.ts';
import {
  INBOX, VERSION, addList, addStep, addTask, counts, empty, facts, load, moveList, moveTask, moveToList, removeDone,
  removeList, removeTask, rename, restore, search, sections, setDate, setDone, setRepeat, setStep, size,
} from '../src/model.ts';

const today = '2026-12-10'; // a Thursday
const at = (day, hour = 12) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).getTime();
let n = 0;
const id = () => `t${++n}`;
const titles = section => section.tasks.map(t => t.title);

test('days are local dates that sort as text', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.ok(isDay('2028-02-29') && !isDay('2027-02-29') && !isDay('2026-1-5') && !isDay(null));
  assert.equal(weekday(today), '周四');
  assert.deepEqual(['2026-12-10', '2026-12-11', '2026-12-09', '2026-12-20', '2027-01-03'].map(d => dayLabel(d, today)), ['今天', '明天', '昨天', '12月20日', '2027年1月3日']);
  assert.equal(groupLabel('2026-12-20', today), '12月20日 周日');
  assert.equal(nextMonday(today), '2026-12-14');
  assert.equal(nextMonday('2026-12-14'), '2026-12-21', 'on a Monday, the next one');
});

test('a repeating task comes back after today, counted from its own day', () => {
  assert.equal(nextAfter('2026-12-10', 'daily', today), '2026-12-11');
  assert.equal(nextAfter('2026-12-07', 'daily', today), '2026-12-11', 'three days late: tomorrow, not a day in the past');
  assert.equal(nextAfter('2026-12-07', 'weekly', today), '2026-12-14');
  assert.equal(nextAfter('2026-12-05', 'monthly', today), '2027-01-05');
  assert.equal(nextAfter('2026-10-31', 'monthly', today), '2026-12-31', 'the 31st stays the 31st');
  assert.equal(nextAfter('2026-12-31', 'monthly', '2026-12-31'), '2027-01-31');
  assert.equal(nextAfter('2027-01-31', 'monthly', '2027-01-31'), '2027-02-28', 'a shorter month: its last day');
  assert.equal(nextAfter('2028-02-29', 'yearly', '2028-02-29'), '2029-02-28');
  assert.equal(nextAfter(today, 'weekdays', today), '2026-12-11');
  assert.equal(nextAfter('2026-12-11', 'weekdays', '2026-12-11'), '2026-12-14', 'Friday: next Monday');
  assert.equal(nextAfter('2026-12-01', 'weekdays', today), '2026-12-11', 'late: the next workday after today');
});

test('the add box puts a task first, with what the view says', () => {
  let d = addList(empty(), '工作', 'work');
  d = addTask(d, { kind: 'today' }, '  写周报 ', today, 'a', 1);
  d = addTask(d, { kind: 'important' }, '体检', today, 'b', 2);
  d = addTask(d, { kind: 'list', id: 'work' }, '开会', today, 'c', 3);
  d = addTask(d, { kind: 'list', id: 'gone' }, '无处可去', today, 'd', 4);
  d = addTask(d, { kind: 'planned' }, '整理计划', today, 'e', 5);
  assert.deepEqual(d.tasks.map(t => [t.title, t.list, t.date, t.important]), [
    ['整理计划', INBOX, today, false], ['无处可去', INBOX, null, false], ['开会', 'work', null, false], ['体检', INBOX, null, true], ['写周报', INBOX, today, false],
  ]);
});

function sample() {
  let d = addList(empty(), '生活', 'life');
  const add = (title, fields = {}) => {
    d = addTask(d, { kind: 'list', id: fields.list ?? INBOX }, title, today, id(), at(today));
    const task = d.tasks[0];
    d = { ...d, tasks: [{ ...task, ...fields }, ...d.tasks.slice(1)] };
    return task.id;
  };
  add('明年的', { date: '2027-01-05' });
  add('下周的', { date: '2026-12-15' });
  add('明天的', { date: '2026-12-11', important: true });
  add('随时', { list: 'life' });
  add('昨天做完', { date: '2026-12-09', done: at('2026-12-09') });
  add('今天做完', { date: today, done: at(today, 9) });
  add('今天的二', { date: today, list: 'life' });
  add('今天的一', { date: today });
  add('前天的', { date: '2026-12-08' });
  add('昨天的', { date: '2026-12-09' });
  return d;
}

test('views group tasks the way the sidebar promises', () => {
  const d = sample();
  const today_ = sections(d, { kind: 'today' }, today);
  assert.deepEqual(today_.map(s => [s.key, titles(s)]), [['late', ['前天的', '昨天的']], ['today', ['今天的一', '今天的二']], ['done', ['今天做完']]]);
  assert.ok(today_[0].late && today_[2].fold === 'open' && today_[1].sortable);
  const planned = sections(d, { kind: 'planned' }, today);
  assert.deepEqual(planned.map(s => [s.title, titles(s)]), [
    ['已过期', ['前天的', '昨天的']], ['今天', ['今天的一', '今天的二']], ['明天', ['明天的']], ['12月15日 周二', ['下周的']], ['2027年1月5日 周二', ['明年的']],
  ]);
  assert.deepEqual(titles(sections(d, { kind: 'important' }, today)[0]), ['明天的']);
  assert.deepEqual(sections(d, { kind: 'done' }, today).map(s => [s.title, titles(s)]), [['今天', ['今天做完']], ['昨天 周三', ['昨天做完']]]);
  const life = sections(d, { kind: 'list', id: 'life' }, today);
  assert.deepEqual(life.map(s => [s.key, titles(s), s.fold ?? null]), [['open', ['今天的二', '随时'], null], ['done', [], 'closed']]);
  assert.deepEqual(counts(d, today), { today: 4, planned: 7, important: 1, lists: { inbox: 6, life: 2 } });
  assert.deepEqual(search(d, '今天').map(s => [s.title, titles(s)]), [['收集箱', ['今天的一', '今天做完']], ['生活', ['今天的二']]]);
  assert.deepEqual(search(d, '  '), []);
});

test('each row says what its view does not', () => {
  const d = sample();
  const late = d.tasks.find(t => t.title === '昨天的');
  const name = list => d.lists.find(l => l.id === list).name;
  assert.deepEqual(facts(late, { kind: 'today' }, today, name), [{ kind: 'list', text: '收集箱' }, { kind: 'date', text: '昨天', late: true }]);
  assert.deepEqual(facts(late, { kind: 'list', id: INBOX }, today, name), [{ kind: 'date', text: '昨天', late: true }]);
  assert.deepEqual(facts(late, { kind: 'planned' }, today, name), [{ kind: 'list', text: '收集箱' }]);
  const busy = { ...late, repeat: 'daily', note: '记得带伞', steps: [{ id: 's', title: '一', done: true }, { id: 'r', title: '二', done: false }] };
  assert.deepEqual(facts(busy, { kind: 'list', id: INBOX }, today, name).map(f => f.text), ['昨天', '每天', '1/2', '有备注']);
});

test('done, and a repeating task coming back in its place', () => {
  let d = addTask(empty(), { kind: 'today' }, '倒垃圾', today, 'g', 1);
  d = setRepeat(d, 'g', 'daily', today);
  d = addStep(d, 'g', '分类', 's1');
  d = setStep(d, 'g', 's1', { done: true });
  d = addTask(d, { kind: 'today' }, '别的', today, 'o', 2);
  d = setDone(d, 'g', true, today, at(today), 'g2');
  assert.deepEqual(d.tasks.map(t => [t.id, t.date, t.repeat, t.done === null, t.steps.map(s => s.done)]), [
    ['o', today, null, true, []], ['g2', '2026-12-11', 'daily', true, [false]], ['g', today, null, false, [true]],
  ]);
  // Undoing the done one does not make it repeat again; the next one is already there.
  d = setDone(d, 'g', false, today, at(today), 'g3');
  assert.equal(d.tasks.length, 3);
  assert.equal(setDone(d, 'o', false, today, 0, 'x'), d, 'already not done: nothing changes');
  // A repeat needs a day; clearing the day clears the repeat.
  let e = addTask(empty(), { kind: 'list', id: INBOX }, '交房租', today, 'r', 1);
  e = setRepeat(e, 'r', 'monthly', today);
  assert.deepEqual([e.tasks[0].date, e.tasks[0].repeat], [today, 'monthly']);
  e = setDate(e, 'r', null);
  assert.deepEqual([e.tasks[0].date, e.tasks[0].repeat], [null, null]);
});

test('deleting can be undone, back in the same places', () => {
  const d = sample();
  const one = d.tasks[3].id;
  const { data: without, removed } = removeTask(d, one);
  assert.equal(without.tasks.length, d.tasks.length - 1);
  assert.deepEqual(restore(without, removed), d);
  const { data: noLife, removed: life } = removeList(d, 'life');
  assert.deepEqual(noLife.lists.map(l => l.id), [INBOX]);
  assert.ok(noLife.tasks.every(t => t.list === INBOX));
  assert.deepEqual(restore(noLife, life), d);
  assert.equal(removeList(d, INBOX).data, d, '收集箱 cannot be deleted');
  const { data: cleared, removed: done } = removeDone(d, INBOX);
  assert.ok(cleared.tasks.every(t => t.list !== INBOX || t.done === null));
  assert.deepEqual(restore(cleared, done), d);
  // Undo after the list went another way: its tasks come back to 收集箱.
  const { data: noTask, removed: task } = removeTask(d, d.tasks.find(t => t.list === 'life').id);
  const { data: gone } = removeList(noTask, 'life');
  assert.ok(restore(gone, task).tasks.every(t => t.list === INBOX));
});

test('moving tasks and lists', () => {
  const d = sample();
  const [a, b, c] = d.tasks.map(t => t.id);
  assert.deepEqual(moveTask(d, a, c, 'after').tasks.slice(0, 3).map(t => t.id), [b, c, a]);
  assert.deepEqual(moveTask(d, c, a, 'before').tasks.slice(0, 3).map(t => t.id), [c, a, b]);
  assert.equal(moveTask(d, a, a, 'after'), d);
  assert.equal(moveToList(d, a, 'life').tasks[0].list, 'life');
  assert.equal(moveToList(d, a, 'gone'), d);
  let e = addList(addList(d, '工作', 'work'), '生活', 'life2');
  assert.deepEqual(e.lists.map(l => l.name), ['收集箱', '生活', '工作', '生活 2'], 'a taken name gets a number');
  e = moveList(e, 'life2', INBOX, 'before');
  assert.deepEqual(e.lists.map(l => l.id), [INBOX, 'life2', 'life', 'work'], '收集箱 stays first');
  assert.equal(rename(e, a, '   '), e, 'a title cannot be emptied');
});

test('saved text is read only when it is all understood', () => {
  const d = sample();
  const saved = JSON.stringify({ ...d, theme: 'later field' });
  const read = load(saved);
  assert.equal(read.data.theme, 'later field', 'fields of a later build are kept');
  assert.deepEqual(read.data.tasks, d.tasks);
  assert.deepEqual(load(null).data, empty());
  assert.deepEqual(load('').data, empty());
  assert.match(load('{').problem, /读不出来/);
  assert.match(load('[]').problem, /不是待办的格式/);
  assert.match(load(JSON.stringify({ ...d, version: VERSION + 1 })).problem, /更新版本的待办/);
  const broken = { ...d, tasks: [...d.tasks, { id: 'x', title: 7 }] };
  assert.match(load(JSON.stringify(broken)).problem, /1 条读不懂/);
  const orphan = { ...d, tasks: [{ ...d.tasks[0], list: 'gone' }] };
  assert.equal(load(JSON.stringify(orphan)).data.tasks[0].list, INBOX);
  const noInbox = { ...d, lists: [{ id: 'life', name: '生活' }] };
  assert.deepEqual(load(JSON.stringify(noInbox)).data.lists.map(l => l.id), [INBOX, 'life']);
  assert.ok(size(d) > 100 && size(d) < 10000);
});
