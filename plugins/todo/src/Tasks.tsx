// The middle column's list: the tasks of a view in its sections, one GridList so the arrow keys move across sections.
// A folded section (已完成) sits below it with its own list. Rows reorder by dragging within a section the user orders
// (今天, a list, 重要); any row can be dragged onto 今天, 重要 or a list in the sidebar.

import { useRef, useState } from 'react';
import type { Key, ReactNode, RefObject } from 'react';
import {
  Button, DropIndicator, GridList, GridListHeader, GridListItem, GridListSection, Menu, MenuItem, Popover, Separator,
  SubmenuTrigger, useDragAndDrop,
} from 'react-aria-components';
import type { DragAndDropOptions, DropTarget } from 'react-aria-components';

type DropTargetDelegate = NonNullable<DragAndDropOptions['dropTargetDelegate']>;
import type { Day } from './dates.ts';
import { Check, Delete, Down, Grip, MoveTo, Note, NoDate, Pick, Repeat, Right, Star, StarFill, Steps, Sun, Tomorrow } from './icons.tsx';
import { facts, find, tomorrow } from './model.ts';
import type { Data, List, Section, Task, View } from './model.ts';
import { DayPicker, ListMenu } from './parts.tsx';
import { menuPoint, restoreMenuFocus, useMenuBlur } from '../../../shared/context.ts';
import { TASK_TYPE } from './Sidebar.tsx';

export type Actions = {
  done: (id: string, done: boolean) => void;
  important: (id: string, important: boolean) => void;
  date: (id: string, day: Day | null) => void;
  move: (id: string, list: string) => void;
  remove: (id: string) => void;
  reorder: (ids: string[], target: string, where: 'before' | 'after') => void;
};

/**
 * Where a dragged row would land. React Aria's own delegate looks at the collection's top level only, which here is
 * the sections, so it finds no row at all. This one goes by the rows on screen: the upper half of a row is before it,
 * the lower half after it. `x` and `y` are relative to the list.
 */
class RowTargets implements DropTargetDelegate {
  constructor(private list: RefObject<HTMLDivElement | null>, private isRow: (key: string) => boolean) {}
  getDropTargetFromPoint(_x: number, y: number, isValid: (target: DropTarget) => boolean): DropTarget | null {
    const list = this.list.current;
    if (!list) return null;
    const top = list.getBoundingClientRect().top + y;
    const rows = [...list.querySelectorAll<HTMLElement>('[role="row"][data-key]')].filter(r => this.isRow(r.dataset.key!));
    const target = (row: HTMLElement, first: 'before' | 'after'): DropTarget | null => {
      for (const where of [first, first === 'before' ? 'after' : 'before'] as const) {
        const t: DropTarget = { type: 'item', key: row.dataset.key!, dropPosition: where };
        if (isValid(t)) return t;
      }
      return null;
    };
    for (const row of rows) {
      const r = row.getBoundingClientRect();
      if (top < r.bottom) return target(row, top < r.top + r.height / 2 ? 'before' : 'after');
    }
    return rows.length ? target(rows[rows.length - 1], 'after') : null;
  }
}

const dragItems = (data: Data) => (keys: Set<Key>) =>
  [...keys].map(key => ({ [TASK_TYPE]: String(key), 'text/plain': find(data, String(key))?.title ?? '' }));

export function Tasks({ data, sections, view, today, selected, onSelect, folds, onFold, act, empty }: {
  data: Data;
  sections: Section[];
  /** null while searching. */
  view: View | null;
  today: Day;
  selected: string | null;
  onSelect: (id: string | null) => void;
  folds: Record<string, boolean>;
  onFold: (key: string, open: boolean) => void;
  act: Actions;
  empty: { icon: ReactNode; text: string };
}) {
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; source: HTMLElement; picking?: boolean } | null>(null);
  useMenuBlur(!!menu, () => setMenu(null));
  const anchor = useRef<HTMLDivElement>(null);
  const listName = (id: string) => data.lists.find(l => l.id === id)?.name ?? '';
  const shown = sections.filter(s => !s.fold && s.tasks.length);
  const folded = sections.filter(s => s.fold && s.tasks.length);
  const sectionOf = new Map<string, Section>();
  for (const s of sections) for (const t of s.tasks) sectionOf.set(t.id, s);

  const mainList = useRef<HTMLDivElement>(null);
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: dragItems(data),
    dropTargetDelegate: new RowTargets(mainList, key => sectionOf.has(key)),
    getDropOperation: target => (target.type === 'item' && target.dropPosition !== 'on' && sectionOf.get(String(target.key))?.sortable ? 'move' : 'cancel'),
    onReorder: e => {
      const target = String(e.target.key);
      const ids = [...e.keys].map(String).filter(id => sectionOf.get(id) === sectionOf.get(target));
      if (ids.length) act.reorder(ids, target, e.target.dropPosition === 'after' ? 'after' : 'before');
    },
    renderDropIndicator: target => <DropIndicator target={target} className={({ isDropTarget }) => `drop-line${isDropTarget ? ' on' : ''}`} />,
  });
  const { dragAndDropHooks: foldedDrag } = useDragAndDrop({ getItems: dragItems(data) });

  const openMenu = (id: string, e: React.MouseEvent) => {
    const row = e.currentTarget.getBoundingClientRect();
    const point = menuPoint(e.nativeEvent) ?? { x: row.left + 48, y: row.bottom };
    const active = document.activeElement;
    const source = active instanceof HTMLElement && (active.matches('input, textarea') || e.currentTarget.contains(active))
      ? active : e.currentTarget as HTMLElement;
    setMenu({ id, source, ...point });
  };
  const row = (task: Task) => (
    <GridListItem
      key={task.id}
      id={task.id}
      textValue={task.title}
      className={`row${task.done !== null ? ' done' : ''}`}
      data-context={menu?.id === task.id || undefined}
      onMouseDown={e => {
        // Preserve the editor until the popover takes focus, so Escape can return to it.
        if (e.button === 2 && document.activeElement?.matches('input, textarea')) e.preventDefault();
      }}
      onContextMenu={e => openMenu(task.id, e)}
    >
      <Button slot="drag" className="grip" aria-label={`拖动：${task.title}`}><Grip /></Button>
      <Button className="check" aria-label={task.done !== null ? `标为未完成：${task.title}` : `标为完成：${task.title}`} onPress={() => act.done(task.id, task.done === null)}>
        <Check />
      </Button>
      <div className="row-text">
        <span className="row-title pb-copy">{task.title}</span>
        <Facts task={task} view={view} today={today} listName={listName} />
      </div>
      <Button
        className={`star${task.important ? ' on' : ''}`}
        aria-label={task.important ? `取消重要：${task.title}` : `标为重要：${task.title}`}
        onPress={() => act.important(task.id, !task.important)}
      >
        {task.important ? <StarFill /> : <Star />}
      </Button>
    </GridListItem>
  );
  const list = (key: string, label: string, items: Section[], hooks?: typeof dragAndDropHooks, ref?: RefObject<HTMLDivElement | null>) => (
    <GridList
      key={key}
      ref={ref}
      aria-label={label}
      className="rows"
      selectionMode="single"
      selectionBehavior="replace"
      escapeKeyBehavior="none"
      selectedKeys={selected ? [selected] : []}
      // A click on the open task keeps it open (Esc or × closes it), as in other todo apps.
      onSelectionChange={keys => { const id = [...keys][0]; if (id !== undefined) onSelect(String(id)); }}
      dragAndDropHooks={hooks}
    >
      {items.map(s => (
        <GridListSection key={s.key} id={s.key} className="section">
          {s.title ? (
            <GridListHeader className={`section-head${s.late ? ' late' : ''}`}>
              {s.late ? <span className="dot" aria-hidden /> : null}{s.title}<span className="count">{s.tasks.length}</span>
            </GridListHeader>
          ) : null}
          {s.tasks.map(row)}
        </GridListSection>
      ))}
    </GridList>
  );

  const current = menu ? find(data, menu.id) : undefined;
  return (
    <>
      {shown.length ? list('main', '任务', shown, dragAndDropHooks, mainList) : <div className="empty">{empty.icon}<p>{empty.text}</p></div>}
      {folded.map(s => {
        const open = folds[s.key] ?? s.fold === 'open';
        return (
          <div key={s.key} className="folded">
            <Button className="fold" aria-expanded={open} onPress={() => onFold(s.key, !open)}>
              {open ? <Down /> : <Right />}{s.title}<span className="count">{s.tasks.length}</span>
            </Button>
            {open ? list(s.key, s.title ?? '', [{ ...s, title: null }], foldedDrag) : null}
          </div>
        );
      })}
      <div ref={anchor} className="menu-anchor" style={menu ? { left: menu.x, top: menu.y } : undefined} />
      {menu && current && !menu.picking ? (
        <Popover triggerRef={anchor} restoreFocus={restoreMenuFocus(menu.source)} isOpen onOpenChange={open => { if (!open) setMenu(null); }} placement="bottom start" offset={2} className="popover task-menu pb-layer">
          <Menu aria-label={`任务：${current.title}`} className="menu" autoFocus="first" onAction={() => setMenu(state => state?.picking ? state : null)}>
            <MenuItem className="menu-item" onAction={() => act.done(current.id, current.done === null)}>
              <Check />{current.done === null ? '标为完成' : '标为未完成'}<kbd className="menu-hint">Ctrl+D</kbd>
            </MenuItem>
            <MenuItem className="menu-item" onAction={() => act.important(current.id, !current.important)}>
              {current.important ? <StarFill /> : <Star />}{current.important ? '取消重要' : '标为重要'}
            </MenuItem>
            <Separator className="menu-separator" />
            <MenuItem className="menu-item" onAction={() => act.date(current.id, today)}><Sun />今天</MenuItem>
            <MenuItem className="menu-item" onAction={() => act.date(current.id, tomorrow(today))}><Tomorrow />明天</MenuItem>
            <MenuItem className="menu-item" onAction={() => setMenu({ ...menu, picking: true })}><Pick />选择日期…</MenuItem>
            {current.date ? <MenuItem className="menu-item" onAction={() => act.date(current.id, null)}><NoDate />清除日期</MenuItem> : null}
            <Separator className="menu-separator" />
            <SubmenuTrigger>
              <MenuItem className="menu-item"><MoveTo />移到清单<Right className="menu-hint" /></MenuItem>
              <Popover className="popover pb-layer" offset={-4} restoreFocus={restoreMenuFocus()}>
                <ListMenu lists={data.lists} current={current.list} onPick={id => { act.move(current.id, id); setMenu(null); }} />
              </Popover>
            </SubmenuTrigger>
            <Separator className="menu-separator" />
            <MenuItem className="menu-item" onAction={() => act.remove(current.id)}><Delete />删除<kbd className="menu-hint">Delete</kbd></MenuItem>
          </Menu>
        </Popover>
      ) : null}
      {menu && current && menu.picking ? (
        <div onKeyDownCapture={e => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.stopPropagation();
            setMenu({ ...menu, picking: false });
          }
        }}>
          <DayPicker triggerRef={anchor} source={menu.source} value={current.date} today={today} onPick={day => act.date(current.id, day)} onClose={() => setMenu(null)} />
        </div>
      ) : null}
    </>
  );
}

/** The line under a task's title: what the view does not already say. */
function Facts({ task, view, today, listName }: { task: Task; view: View | null; today: Day; listName: (id: string) => string }) {
  const items = facts(task, view, today, listName);
  if (!items.length) return null;
  const icon = { list: null, date: null, repeat: <Repeat />, steps: <Steps />, note: <Note /> } as const;
  return (
    <span className="facts">
      {items.map(f => (
        <span key={f.kind} className={`fact${f.late ? ' late' : ''}`} title={f.kind === 'note' ? '有备注' : undefined}>
          {f.kind === 'date' ? <span className="fact-day">{f.late ? <span className="dot" aria-hidden /> : null}{f.text}</span> : null}
          {icon[f.kind]}{f.kind === 'note' ? <span className="sr-only">有备注</span> : f.kind === 'date' ? null : f.text}
        </span>
      ))}
    </span>
  );
}

export type { List };
