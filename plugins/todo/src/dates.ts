// Calendar days as the user sees them: local dates written YYYY-MM-DD, which also sort as text. No times.

export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');
export const dayOf = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isDay = (s: unknown): s is Day => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && dayOf(parse(s)) === s;

/** Local midnight of `day`. */
export function parse(day: Day): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export const addDays = (day: Day, n: number): Day => {
  const d = parse(day);
  return dayOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
/** Whole days from `from` to `to` (negative when `to` is earlier). Daylight saving makes a day 23 or 25 hours. */
export const between = (from: Day, to: Day) => Math.round((parse(to).getTime() - parse(from).getTime()) / 864e5);

const WEEK = '日一二三四五六';
export const weekday = (day: Day) => '周' + WEEK[parse(day).getDay()];

/** 今天、明天、昨天, else 12月20日 (with the year when it is not this year's). */
export function dayLabel(day: Day, today: Day): string {
  const n = between(today, day);
  if (n === 0) return '今天';
  if (n === 1) return '明天';
  if (n === -1) return '昨天';
  const d = parse(day);
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  return day.slice(0, 4) === today.slice(0, 4) ? md : `${d.getFullYear()}年${md}`;
}
/** A heading for a group of days: 今天 and 明天 alone, else 12月20日 周日. */
export const groupLabel = (day: Day, today: Day) => {
  const n = between(today, day);
  return n === 0 || n === 1 ? dayLabel(day, today) : `${dayLabel(day, today)} ${weekday(day)}`;
};
/** The coming Monday (a week on when today is Monday). */
export const nextMonday = (today: Day) => addDays(today, ((8 - parse(today).getDay()) % 7) || 7);

export type Repeat = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';
export const REPEATS: Readonly<Record<Repeat, string>> = { daily: '每天', weekdays: '工作日', weekly: '每周', monthly: '每月', yearly: '每年' };
export const isRepeat = (s: unknown): s is Repeat => typeof s === 'string' && s in REPEATS;

/** `due` moved on by `n` periods. Months and years keep the day of the month, or the month's last day when it has fewer. */
function shift(due: Day, repeat: Repeat, n: number): Day {
  const d = parse(due);
  if (repeat === 'daily') return addDays(due, n);
  if (repeat === 'weekly') return addDays(due, 7 * n);
  const months = repeat === 'monthly' ? n : 12 * n;
  const first = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return dayOf(new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last)));
}
const workday = (day: Day) => { const w = parse(day).getDay(); return w !== 0 && w !== 6; };

/**
 * When a repeating task comes back after it is done: the first time after today, counted from its date. A daily
 * task three days late comes back tomorrow; a monthly one on the 31st comes back on the 31st, or the 30th.
 */
export function nextAfter(due: Day, repeat: Repeat, today: Day): Day {
  if (repeat === 'weekdays') {
    let day = addDays(due > today ? due : today, 1);
    while (!workday(day)) day = addDays(day, 1);
    return day;
  }
  for (let n = 1; ; n++) {
    const next = shift(due, repeat, n);
    if (next > today) return next;
  }
}
