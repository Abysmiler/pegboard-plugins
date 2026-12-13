// Small pieces shared by the views: the undo bar, the confirmation dialog, and the pickers for a day, a repeat and a list.

import { parseDate } from '@internationalized/date';
import { useEffect, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import {
  Button, Calendar, CalendarCell, CalendarGrid, CalendarGridBody, CalendarGridHeader, CalendarHeaderCell, Dialog, Heading,
  Menu, MenuItem, MenuTrigger, Modal, ModalOverlay, Popover,
} from 'react-aria-components';
import { useMenuBlur } from '../../../shared/context.ts';
import { REPEATS, addDays, dayLabel, nextMonday, weekday } from './dates.ts';
import type { Day, Repeat } from './dates.ts';
import { Check, Left, Pick, Right, Sun, Tomorrow } from './icons.tsx';
import type { List } from './model.ts';

/** “已删除…” with 撤销 for six seconds, at the bottom of the page. */
export function UndoBar({ text, onUndo, onGone }: { text: string; onUndo: () => void; onGone: () => void }) {
  useEffect(() => { const t = window.setTimeout(onGone, 6000); return () => window.clearTimeout(t); }, [text, onGone]);
  return (
    <div className="undo" role="status">
      <span className="undo-text">{text}</span>
      <button type="button" onClick={onUndo}>撤销</button>
    </div>
  );
}

/** A question that needs an answer before anything is deleted. */
export function Confirm({ title, children, action, onConfirm, onCancel }: {
  title: string; children: ReactNode; action: string; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <ModalOverlay isOpen isDismissable onOpenChange={open => { if (!open) onCancel(); }} className="scrim pb-layer">
      <Modal className="modal">
        <Dialog role="alertdialog" className="dialog">
          <Heading slot="title" className="dialog-title">{title}</Heading>
          <p className="dialog-text">{children}</p>
          <div className="dialog-buttons">
            <Button className="button" onPress={onCancel} autoFocus>取消</Button>
            <Button className="button risky" onPress={onConfirm}>{action}</Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function restoreHere<T>({ defaultTarget }: { defaultTarget: T | null }) {
  return document.hasFocus() ? defaultTarget : null;
}

export function ToolMenuTrigger({ children: [trigger, menu] }: { children: [ReactNode, ReactNode] }) {
  const [open, setOpen] = useState(false);
  useMenuBlur(open, () => setOpen(false));
  return (
    <MenuTrigger isOpen={open} onOpenChange={setOpen}>
      {trigger}
      <Popover className="popover pb-layer" placement="bottom end" restoreFocus={restoreHere}>{menu}</Popover>
    </MenuTrigger>
  );
}

/** Picks a day: 今天, 明天, 下周一, or any day on the calendar. */
export function DayPicker({ triggerRef, value, today, onPick, onClose, placement = 'bottom start' }: {
  triggerRef: RefObject<Element | null>; value: Day | null; today: Day; onPick: (day: Day) => void; onClose: () => void;
  placement?: 'bottom start' | 'bottom end' | 'left top';
}) {
  useMenuBlur(true, onClose);
  const quick: [string, Day, ReactNode][] = [
    ['今天', today, <Sun key="s" />],
    ['明天', addDays(today, 1), <Tomorrow key="t" />],
    ['下周一', nextMonday(today), <Pick key="p" />],
  ];
  const pick = (day: Day) => { onPick(day); onClose(); };
  return (
    <Popover triggerRef={triggerRef} restoreFocus={restoreHere} isOpen onOpenChange={open => { if (!open) onClose(); }} placement={placement} offset={6} className="popover pb-layer">
      <Dialog aria-label="选择日期" className="day-picker">
        <div className="quick">
          {quick.map(([label, day, icon]) => (
            <Button key={label} className="menu-item" onPress={() => pick(day)}>
              {icon}<span>{label}</span><span className="menu-hint">{weekday(day)}</span>
            </Button>
          ))}
        </div>
        <Calendar
          aria-label="日历"
          value={value ? parseDate(value) : null}
          defaultFocusedValue={parseDate(value ?? today)}
          onChange={date => pick(date.toString())}
          className="calendar"
        >
          <header className="calendar-head">
            <Heading className="calendar-title" />
            <Button slot="previous" className="icon-button" aria-label="上个月"><Left /></Button>
            <Button slot="next" className="icon-button" aria-label="下个月"><Right /></Button>
          </header>
          <CalendarGrid weekdayStyle="narrow">
            <CalendarGridHeader>{day => <CalendarHeaderCell className="calendar-weekday">{day}</CalendarHeaderCell>}</CalendarGridHeader>
            <CalendarGridBody>{date => <CalendarCell date={date} className={({ date: d }) => `calendar-day${d.toString() === today ? ' is-today' : ''}`} />}</CalendarGridBody>
          </CalendarGrid>
        </Calendar>
      </Dialog>
    </Popover>
  );
}

/** The menu items for a repeat, with 不重复 when one is set. */
export function repeatItems(current: Repeat | null, choose: (r: Repeat | null) => void) {
  return [
    ...(Object.keys(REPEATS) as Repeat[]).map(r => (
      <MenuItem key={r} id={`repeat:${r}`} textValue={REPEATS[r]} className="menu-item" onAction={() => choose(r)}>
        <span className="menu-check">{current === r ? <Check /> : null}</span>{REPEATS[r]}
      </MenuItem>
    )),
    ...(current ? [<MenuItem key="none" id="repeat:none" className="menu-item" onAction={() => choose(null)}><span className="menu-check" />不重复</MenuItem>] : []),
  ];
}

/** A menu of the lists, with a tick on the current one. */
export function ListMenu({ lists, current, onPick, label = '移到清单' }: { lists: List[]; current: string; onPick: (id: string) => void; label?: string }) {
  return (
    <Menu aria-label={label} className="menu" onAction={key => onPick(String(key))}>
      {lists.map(l => (
        <MenuItem key={l.id} id={l.id} textValue={l.name} className="menu-item">
          <span className="menu-check">{l.id === current ? <Check /> : null}</span>{l.name}
        </MenuItem>
      ))}
    </Menu>
  );
}

/** “今天（12月10日 周四）”. */
export const fullDay = (day: Day, today: Day) => {
  const label = dayLabel(day, today);
  const d = new Date(`${day}T00:00`);
  const md = `${d.getMonth() + 1}月${d.getDate()}日 ${weekday(day)}`;
  return label === '今天' || label === '明天' || label === '昨天' ? `${label}（${md}）` : md;
};
