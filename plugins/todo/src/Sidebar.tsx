// The left column: the four views, then the lists (收集箱 first, the user's own after it), then 新建清单. Tasks can be
// dropped on 今天 (it gets today's date), 重要 (a star) or a list (it moves there). Lists reorder by dragging.

import { Button, DropIndicator, DropZone, ListBox, ListBoxItem, isTextDropItem, useDragAndDrop } from 'react-aria-components';
import type { DropItem } from 'react-aria-components';
import type { ReactNode } from 'react';
import { Add, Calendar, DoneCircle, Inbox, List, Star, Sun } from './icons.tsx';
import { INBOX } from './model.ts';
import type { Data, View } from './model.ts';

export const TASK_TYPE = 'application/x-pegboard-todo-task';
const LIST_TYPE = 'application/x-pegboard-todo-list';

/** The task identifiers in a drop: one per dragged task. */
export async function droppedTasks(items: DropItem[]): Promise<string[]> {
  const out: string[] = [];
  for (const item of items) if (isTextDropItem(item) && item.types.has(TASK_TYPE)) out.push(await item.getText(TASK_TYPE));
  return out;
}

type Counts = { today: number; planned: number; important: number; lists: Record<string, number> };

export function Sidebar({ data, view, counts, searching, onView, onNewList, onDropTasks, onMoveList }: {
  data: Data;
  view: View;
  counts: Counts;
  searching: boolean;
  onView: (view: View) => void;
  onNewList: () => void;
  onDropTasks: (ids: string[], to: View) => void;
  onMoveList: (id: string, target: string, where: 'before' | 'after') => void;
}) {
  const current = (v: View) => !searching && v.kind === view.kind && (v.kind !== 'list' || (view.kind === 'list' && v.id === view.id));
  const smart: [View, string, ReactNode, number | null, boolean][] = [
    [{ kind: 'today' }, '今天', <Sun />, counts.today, true],
    [{ kind: 'planned' }, '计划', <Calendar />, counts.planned, false],
    [{ kind: 'important' }, '重要', <Star />, counts.important, true],
    [{ kind: 'done' }, '已完成', <DoneCircle />, null, false],
  ];
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: keys => [...keys].map(key => ({ [LIST_TYPE]: String(key), 'text/plain': data.lists.find(l => l.id === key)?.name ?? '' })),
    acceptedDragTypes: [TASK_TYPE, LIST_TYPE],
    getDropOperation: (target, types) => {
      if (target.type !== 'item') return 'cancel';
      if (types.has(TASK_TYPE)) return target.dropPosition === 'on' ? 'move' : 'cancel';
      // A list goes between lists, never above 收集箱.
      return target.dropPosition === 'on' || (target.key === INBOX && target.dropPosition === 'before') ? 'cancel' : 'move';
    },
    onReorder: e => { for (const key of e.keys) onMoveList(String(key), String(e.target.key), e.target.dropPosition === 'after' ? 'after' : 'before'); },
    onItemDrop: async e => {
      const ids = await droppedTasks(e.items);
      if (ids.length) onDropTasks(ids, { kind: 'list', id: String(e.target.key) });
    },
    renderDropIndicator: target => <DropIndicator target={target} className={({ isDropTarget }) => `drop-line${isDropTarget ? ' on' : ''}`} />,
  });
  return (
    <nav className="side" aria-label="列表">
      <div className="side-views">
        {smart.map(([v, name, icon, count, droppable]) => {
          const button = (
            <Button className="nav" aria-current={current(v) ? 'page' : undefined} onPress={() => onView(v)}>
              {icon}<span className="nav-name">{name}</span>{count ? <span className="nav-count">{count}</span> : null}
            </Button>
          );
          return droppable ? (
            <DropZone
              key={v.kind}
              aria-label={`拖到这里：${name}`}
              className="nav-drop"
              getDropOperation={types => (types.has(TASK_TYPE) ? 'move' : 'cancel')}
              onDrop={async e => { const ids = await droppedTasks(e.items); if (ids.length) onDropTasks(ids, v); }}
            >
              {button}
            </DropZone>
          ) : <div key={v.kind} className="nav-drop">{button}</div>;
        })}
      </div>
      <p className="side-label" id="lists-label">清单</p>
      <ListBox
        aria-labelledby="lists-label"
        className="side-lists"
        items={data.lists}
        selectionMode="single"
        selectionBehavior="replace"
        selectedKeys={!searching && view.kind === 'list' ? [view.id] : []}
        onSelectionChange={keys => { const id = [...keys][0]; if (id !== undefined) onView({ kind: 'list', id: String(id) }); }}
        dragAndDropHooks={dragAndDropHooks}
      >
        {list => (
          <ListBoxItem id={list.id} textValue={list.name} className="nav list-item">
            {list.id === INBOX ? <Inbox /> : <List />}
            <span className="nav-name">{list.name}</span>
            {counts.lists[list.id] ? <span className="nav-count">{counts.lists[list.id]}</span> : null}
          </ListBoxItem>
        )}
      </ListBox>
      <Button className="nav new-list" onPress={onNewList}><Add /><span className="nav-name">新建清单</span></Button>
    </nav>
  );
}
