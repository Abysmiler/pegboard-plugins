// 待办: three columns as in DESIGN.md. The sidebar picks a view, the middle lists its tasks, the right shows one task.
// Every change goes through model.ts and is saved by store.ts.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, I18nProvider, Input, Menu, MenuItem, SearchField, Separator } from 'react-aria-components';
import { parse } from './dates.ts';
import { Add, Calendar, Clear, Delete, DoneCircle, Edit, List, Menu as MenuIcon, More, Search, Star, Sun, Warning } from './icons.tsx';
import * as M from './model.ts';
import type { Removed, View } from './model.ts';
import { Confirm, UndoBar, ToolMenuTrigger } from './parts.tsx';
import { Detail } from './Detail.tsx';
import type { DetailActions } from './Detail.tsx';
import { Sidebar } from './Sidebar.tsx';
import { Tasks } from './Tasks.tsx';
import type { Actions } from './Tasks.tsx';
import { enter, escapeEdit, newId, useToday, useTodo } from './store.ts';

const WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const typing = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el as HTMLElement | null)?.isContentEditable;
};

export function App() {
  const { status, data, update, failed, retry, usage } = useTodo();
  const today = useToday();
  const [view, setView] = useState<View>({ kind: 'today' });
  const [mode, setMode] = useState<'add' | 'search' | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const [undo, setUndo] = useState<{ text: string; removed: Removed; view?: View } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; text: string; action: string; run: () => void } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const addInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const addTrigger = useRef<HTMLButtonElement>(null);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement>(null);
  const finding = mode === 'search';
  const searching = finding && query.trim() !== '';
  // A list that has gone (deleted here) falls back to 今天.
  const live: View = view.kind === 'list' && !data.lists.some(l => l.id === view.id) ? { kind: 'today' } : view;
  const sections = useMemo(() => (searching ? M.search(data, query) : M.sections(data, live, today)), [data, live, today, query, searching]);
  const counts = useMemo(() => M.counts(data, today), [data, today]);
  const task = selected ? M.find(data, selected) : undefined;
  const list = live.kind === 'list' ? data.lists.find(l => l.id === live.id) : undefined;

  // The input stays mounted so hiding it to search does not throw away a draft.
  const openInput = useCallback((next: 'add' | 'search') => {
    if (next === 'add' && !addInput.current) return;
    // Title and step edits commit on blur, before a shortcut unmounts their detail panel.
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
    if (next === 'add') setQuery('');
    setDrawer(false);
    setSelected(null);
    setMode(next);
    requestAnimationFrame(() => {
      if (next === 'search') searchInput.current?.select();
      else {
        addInput.current?.scrollIntoView({ block: 'nearest' });
        addInput.current?.focus();
      }
    });
  }, []);
  const closeInput = () => {
    setMode(null);
    setQuery('');
    const trigger = finding ? searchTrigger : addTrigger;
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const closeDrawer = useCallback(() => {
    setDrawer(false);
    requestAnimationFrame(() => drawerTrigger.current?.focus());
  }, []);
  useEffect(() => {
    if (!drawer) return;
    const narrow = matchMedia('(max-width: 760px)');
    const sync = () => { if (!narrow.matches) setDrawer(false); };
    document.querySelector<HTMLButtonElement>('.side .nav')?.focus();
    narrow.addEventListener('change', sync);
    return () => narrow.removeEventListener('change', sync);
  }, [drawer]);

  const go = (next: View) => {
    setView(next); setMode(null); setQuery(''); setRenaming(false);
    if (drawer) closeDrawer();
  };
  const removeTask = useCallback((id: string) => {
    const t = M.find(data, id);
    if (!t) return;
    update(d => { const r = M.removeTask(d, id); setUndo({ text: `已删除“${t.title}”`, removed: r.removed }); return r.data; });
    setSelected(s => (s === id ? null : s));
  }, [data, update]);

  const act: Actions & DetailActions = {
    done: (id, done) => update(d => M.setDone(d, id, done, today, Date.now(), newId())),
    important: (id, important) => update(d => M.setImportant(d, id, important)),
    date: (id, day) => update(d => M.setDate(d, id, day)),
    repeat: (id, repeat) => update(d => M.setRepeat(d, id, repeat, today)),
    move: (id, to) => update(d => M.moveToList(d, id, to)),
    remove: removeTask,
    reorder: (ids, target, where) => update(d => {
      let next = d;
      for (const id of where === 'after' ? [...ids].reverse() : ids) next = M.moveTask(next, id, target, where);
      return next;
    }),
    rename: (id, title) => update(d => M.rename(d, id, title)),
    note: (id, note) => update(d => M.setNote(d, id, note)),
    addStep: (id, title) => update(d => M.addStep(d, id, title, newId())),
    step: (id, step, patch) => update(d => M.setStep(d, id, step, patch)),
    removeStep: (id, step) => update(d => M.removeStep(d, id, step)),
  };

  const dropTasks = (ids: string[], to: View) => update(d => ids.reduce((next, id) => (
    to.kind === 'today' ? M.setDate(next, id, today)
      : to.kind === 'important' ? M.setImportant(next, id, true)
      : to.kind === 'list' ? M.moveToList(next, id, to.id) : next
  ), d));

  const newList = () => {
    const id = newId();
    update(d => M.addList(d, '新清单', id));
    setView({ kind: 'list', id }); setMode(null); setQuery(''); setRenaming(true); setDrawer(false);
  };
  const deleteList = () => {
    if (!list || list.id === M.INBOX) return;
    const n = data.tasks.filter(t => t.list === list.id).length;
    setConfirm({
      title: `删除清单“${list.name}”？`,
      text: n ? `清单里的 ${n} 个任务会一起删除。删除后几秒内可以撤销。` : '这个清单是空的。删除后几秒内可以撤销。',
      action: '删除清单',
      run: () => update(d => { const r = M.removeList(d, list.id); setUndo({ text: `已删除清单“${list.name}”`, removed: r.removed, view: live }); return r.data; }),
    });
  };
  const deleteDone = () => {
    if (!list) return;
    const n = data.tasks.filter(t => t.list === list.id && t.done !== null).length;
    if (!n) return;
    setConfirm({
      title: `删除“${list.name}”里已完成的任务？`,
      text: `一共 ${n} 个。删除后几秒内可以撤销。`,
      action: '删除',
      run: () => update(d => { const r = M.removeDone(d, list.id); setUndo({ text: `已删除 ${n} 个已完成的任务`, removed: r.removed }); return r.data; }),
    });
  };

  // Ctrl+N 添加任务, Ctrl+F 搜索, Ctrl+D 完成或取消, Delete 删除, Esc 关闭详情. Pegboard keeps its own keys.
  const keys = useRef({ task, data, act });
  keys.current = { task, data, act };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || document.querySelector('[role="menu"], [role="dialog"], [role="alertdialog"]')) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey && !e.altKey && !e.shiftKey && (k === 'n' || k === 'f')) {
        e.preventDefault();
        openInput(k === 'n' ? 'add' : 'search');
        return;
      }
      if (drawer) {
        if (e.key === 'Escape') closeDrawer();
        return;
      }
      if (typing()) return;
      const { task: detail, data, act: a } = keys.current;
      // A context menu may return focus to another row without selecting it.
      const row = document.activeElement?.closest<HTMLElement>('.row[data-key]');
      const t = row ? M.find(data, row.dataset.key!) : detail;
      if (e.ctrlKey && !e.altKey && !e.shiftKey && k === 'd' && t) { e.preventDefault(); a.done(t.id, t.done === null); }
      else if (e.key === 'Delete' && t) { e.preventDefault(); a.remove(t.id); }
      else if (e.key === 'Escape' && detail) setSelected(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [drawer, closeDrawer, openInput]);

  if (status.kind === 'connecting') return null;
  if (status.kind === 'problem') {
    return <div className="center"><div className="problem" role="alert"><Warning size={22} /><p>{status.text}</p></div></div>;
  }

  const titles: Record<string, string> = { today: '今天', planned: '计划', important: '重要', done: '已完成' };
  const title = searching ? '搜索' : list ? list.name : titles[live.kind];
  const sub = !searching && live.kind === 'today' ? `${parse(today).getMonth() + 1}月${parse(today).getDate()}日 ${WEEK[parse(today).getDay()]}` : null;
  const empty = searching ? { icon: <Search size={28} />, text: '没有找到' }
    : live.kind === 'today' ? { icon: <Sun size={28} />, text: '今天没有待办' }
    : live.kind === 'planned' ? { icon: <Calendar size={28} />, text: '没有安排日期的任务' }
    : live.kind === 'important' ? { icon: <Star size={28} />, text: '没有标为重要的任务' }
    : live.kind === 'done' ? { icon: <DoneCircle size={28} />, text: '还没有完成的任务' }
    : { icon: <List size={28} />, text: '这个清单还没有任务' };
  const tag = live.kind === 'planned' ? '今天' : live.kind === 'important' ? '重要' : null;

  return (
    <I18nProvider locale="zh-CN">
      <div className={`app${drawer ? ' drawer-open' : ''}`}>
        <Sidebar data={data} view={live} counts={counts} searching={searching} onView={go} onNewList={newList} onDropTasks={dropTasks}
          onMoveList={(id, target, where) => update(d => M.moveList(d, id, target, where))} />
        {drawer ? <div className="drawer-scrim" onClick={closeDrawer} /> : null}
        <main className="main" inert={drawer}>
          <header className="head" data-finding={finding}>
            <Button ref={drawerTrigger} className="icon-button drawer-button" aria-label="列表" aria-expanded={drawer}
              onPress={() => { setSelected(null); setDrawer(true); }}><MenuIcon /></Button>
            {renaming && list ? (
              <ListName name={list.name} onDone={name => { if (name !== null) update(d => M.renameList(d, list.id, name)); setRenaming(false); }} />
            ) : <h1>{title}</h1>}
            {sub ? <span className="head-sub">{sub}</span> : null}
            {finding ? (
              <div className="find-active" onKeyDownCapture={e => {
                if (e.key !== 'Escape') return;
                e.stopPropagation();
                if (escapeEdit(e)) closeInput();
              }}>
                <SearchField aria-label="搜索任务" value={query} onChange={q => { setQuery(q); setSelected(null); }} className="search">
                  <Search size={16} />
                  <Input data-pb-edit ref={searchInput} placeholder="搜索任务" />
                  {query ? <Button className="search-clear" aria-label="清除搜索"><Clear size={16} /></Button> : <kbd>Ctrl+F</kbd>}
                </SearchField>
                <Button className="end-find" onPress={closeInput}>取消</Button>
              </div>
            ) : (
              <div className="commands">
                <span title="搜索任务 (Ctrl+F)">
                  <Button ref={searchTrigger} className="icon-button" aria-label="搜索任务" aria-keyshortcuts="Control+F"
                    onPress={() => openInput('search')}><Search size={19} /></Button>
                </span>
                {live.kind !== 'done' ? (
                  <span title="添加任务 (Ctrl+N)">
                    <Button ref={addTrigger} className="new-task" aria-expanded={mode === 'add'} aria-keyshortcuts="Control+N"
                      onPress={() => openInput('add')}><Add size={17} />添加任务</Button>
                  </span>
                ) : null}
              </div>
            )}
            {list && !finding ? (
              <ToolMenuTrigger>
                <Button className="icon-button" aria-label={`更多选项：${list.name}`}><More /></Button>
                <Menu aria-label={`更多选项：${list.name}`} className="menu">
                  {list.id !== M.INBOX ? <MenuItem className="menu-item" onAction={() => setRenaming(true)}><Edit />重命名清单</MenuItem> : null}
                  <MenuItem className="menu-item" onAction={deleteDone} isDisabled={!data.tasks.some(t => t.list === list.id && t.done !== null)}><Delete />删除已完成的任务…</MenuItem>
                  {list.id !== M.INBOX ? <><Separator className="menu-separator" /><MenuItem className="menu-item" onAction={deleteList}><Delete />删除清单…</MenuItem></> : null}
                </Menu>
              </ToolMenuTrigger>
            ) : null}
          </header>

          {failed ? <Banner action={<Button className="button" onPress={() => void retry()}>重试</Button>}>没能保存：{failed} 改动还在这个页面里，关掉前请重试。</Banner> : null}
          {status.offline ? <Banner>不在 Pegboard 里：改动只留在这个页面，关掉就没了。</Banner> : null}
          {usage >= 0.8 ? <Banner>数据已经用了 {Math.round(usage * 100)}%（上限 1 MiB）。可以在清单的“更多选项”里删除已完成的任务。</Banner> : null}

          <div className="scroll pb-scroll" onClickCapture={e => {
            // Collapsing on blur would move the clicked task between pointerdown and pointerup.
            if (mode !== 'add' || addInput.current?.value.trim()) return;
            if (e.target instanceof Element && !e.target.closest('.add')) setMode(null);
          }}>
            {live.kind !== 'done' ? (
              <div className="add" hidden={mode !== 'add'}>
                <Add size={20} />
                <input
                  data-pb-edit
                  ref={addInput}
                  aria-label="添加任务"
                  placeholder="添加任务"
                  maxLength={M.MAX_TITLE}
                  autoComplete="off"
                  onKeyDown={e => {
                    if (escapeEdit(e)) {
                      e.stopPropagation();
                      closeInput();
                      return;
                    }
                    // A plugin's page cannot submit forms (its frame has no allow-forms), so Enter is handled here.
                    if (!enter(e)) return;
                    const input = e.currentTarget;
                    if (!input.value.trim()) return;
                    update(d => M.addTask(d, live, input.value, today, newId(), Date.now()));
                    input.value = '';
                  }}
                />
                {tag ? <span className="tag">{tag === '重要' ? <Star size={14} /> : <Sun size={14} />}{tag}</span> : null}
                <kbd>Ctrl+N</kbd>
              </div>
            ) : null}
            <Tasks
              data={data}
              sections={sections}
              view={searching ? null : live}
              today={today}
              selected={selected}
              onSelect={setSelected}
              folds={folds}
              onFold={(key, open) => setFolds(f => ({ ...f, [key]: open }))}
              act={act}
              empty={empty}
            />
          </div>
        </main>
        {task ? <Detail task={task} data={data} today={today} act={act} onClose={() => setSelected(null)} /> : null}
        {undo ? (
          <UndoBar
            text={undo.text}
            onGone={() => setUndo(null)}
            onUndo={() => { const u = undo; setUndo(null); update(d => M.restore(d, u.removed)); if (u.view) setView(u.view); }}
          />
        ) : null}
        {confirm ? (
          <Confirm title={confirm.title} action={confirm.action} onCancel={() => setConfirm(null)} onConfirm={() => { const c = confirm; setConfirm(null); c.run(); }}>
            {confirm.text}
          </Confirm>
        ) : null}
      </div>
    </I18nProvider>
  );
}

function Banner({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="banner" role="alert"><span className="dot" aria-hidden /><p>{children}</p>{action}</div>;
}

/** The list's name, edited where the title was: Enter or leaving it keeps it, Esc does not. */
function ListName({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const finish = (value: string | null) => { if (done.current) return; done.current = true; onDone(value); };
  return (
    <input
      ref={ref}
      className="list-name"
      aria-label="清单名称"
      defaultValue={name}
      maxLength={M.MAX_LIST}
      onBlur={e => finish(e.currentTarget.value.trim() || null)}
      onKeyDown={e => {
        if (enter(e)) finish(e.currentTarget.value.trim() || null);
        if (escapeEdit(e)) { e.stopPropagation(); finish(null); }
      }}
    />
  );
}
