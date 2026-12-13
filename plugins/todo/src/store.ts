// Where 待办's data lives: Pegboard's text for this plugin, read once when the page connects and written back at once
// after each change (saver.ts). Nothing is written until the saved text has been read and understood (model.load).

import { connect } from '@pegboard/kit';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dayOf } from './dates.ts';
import type { Day } from './dates.ts';
import { LIMIT, empty, load, size } from './model.ts';
import type { Data } from './model.ts';
import { Saver } from './saver.ts';

export type Status =
  | { kind: 'connecting' }
  /** `offline`: opened outside Pegboard (a browser during development); changes stay in this page. */
  | { kind: 'ready'; offline: boolean }
  /** The saved text could not be read: nothing is shown, nothing is written over it. */
  | { kind: 'problem'; text: string };

export function useTodo() {
  const [status, setStatus] = useState<Status>({ kind: 'connecting' });
  const [data, setData] = useState<Data>(empty);
  const [failed, setFailed] = useState<string | null>(null);
  const latest = useRef(data);
  /** Created once the saved text has been read and understood; until then nothing is written. */
  const saver = useRef<Saver | null>(null);

  useEffect(() => {
    let live = true;
    void connect().then(async p => {
      if (!live) return;
      if (!p) { setStatus({ kind: 'ready', offline: true }); return; }
      try {
        const text = await p.data.read();
        const result = load(text);
        if ('problem' in result) { setStatus({ kind: 'problem', text: result.problem }); return; }
        saver.current = new Saver(text, value => p.data.write(value), setFailed);
        latest.current = result.data;
        setData(result.data);
        setStatus({ kind: 'ready', offline: false });
      } catch (e) {
        setStatus({ kind: 'problem', text: `读不到保存的数据：${(e as Error).message}` });
      }
    });
    return () => { live = false; };
  }, []);

  /** Applies a change at once and saves it at once (see saver.ts). */
  const update = useCallback((change: (d: Data) => Data) => {
    const next = change(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setData(next);
    saver.current?.keep(JSON.stringify(next));
  }, []);

  const retry = useCallback(() => saver.current?.retry(), []);
  const usage = useMemo(() => size(data) / LIMIT, [data]);
  return { status, data, update, failed, retry, usage };
}

/** Today's date, which changes at midnight and when the page comes back after a while. */
export function useToday(): Day {
  const [today, setToday] = useState(() => dayOf(new Date()));
  useEffect(() => {
    const check = () => setToday(dayOf(new Date()));
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
    const timer = window.setTimeout(check, midnight + 500);
    document.addEventListener('visibilitychange', check);
    addEventListener('focus', check);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', check); removeEventListener('focus', check); };
  }, [today]);
  return today;
}

export function escapeEdit(e: { key: string; nativeEvent: KeyboardEvent }) {
  return e.key === 'Escape' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229;
}

/**
 * Enter that means “done”: not Shift+Enter, and not the Enter that picks a word in a Chinese input method (the browser
 * reports it while composing, or as key code 229).
 */
export function enter(e: { key: string; shiftKey: boolean; nativeEvent: KeyboardEvent }) {
  return e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229;
}

/** A short random identifier for a task, step or list. */
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
}
