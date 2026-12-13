// The right column: one task in full. The title and the note are edited in place and saved as they change; steps,
// day, repeat and list sit in between. Closing it (Esc, ×) does not change anything.

import { useRef, useState } from 'react';
import { Button, Menu, MenuTrigger, TextArea, TextField } from 'react-aria-components';
import { REPEATS, dayLabel, weekday } from './dates.ts';
import type { Day, Repeat as RepeatKind } from './dates.ts';
import { Add, Calendar, Check, Close, Delete, Inbox, List, Repeat, Right, Star, StarFill } from './icons.tsx';
import { INBOX, MAX_NOTE, MAX_TITLE } from './model.ts';
import type { Data, Task } from './model.ts';
import { DayPicker, ListMenu, ToolMenuTrigger, fullDay, repeatItems } from './parts.tsx';
import { enter, escapeEdit } from './store.ts';

export type DetailActions = {
  rename: (id: string, title: string) => void;
  note: (id: string, note: string) => void;
  done: (id: string, done: boolean) => void;
  important: (id: string, important: boolean) => void;
  date: (id: string, day: Day | null) => void;
  repeat: (id: string, repeat: RepeatKind | null) => void;
  move: (id: string, list: string) => void;
  remove: (id: string) => void;
  addStep: (id: string, title: string) => void;
  step: (id: string, step: string, patch: { title?: string; done?: boolean }) => void;
  removeStep: (id: string, step: string) => void;
};

export function Detail({ task, data, today, act, onClose }: { task: Task; data: Data; today: Day; act: DetailActions; onClose: () => void }) {
  const [picking, setPicking] = useState(false);
  const dayButton = useRef<HTMLButtonElement>(null);
  const list = data.lists.find(l => l.id === task.list);
  const created = new Date(task.created);
  const createdDay = `${created.getMonth() + 1}月${created.getDate()}日`;
  const doneDay = task.done !== null ? new Date(task.done) : null;
  return (
    <aside className="detail" aria-label={`任务详情：${task.title}`}>
      <div className="detail-top">
        <Button className="icon-button" aria-label="关闭详情" onPress={onClose}><Close /></Button>
      </div>
      <div className="detail-body pb-scroll">
        <div className={`detail-title${task.done !== null ? ' done' : ''}`}>
          <Button className="check big" aria-label={task.done !== null ? '标为未完成' : '标为完成'} onPress={() => act.done(task.id, task.done === null)}><Check /></Button>
          <Editable key={task.id} value={task.title} label="任务名" max={MAX_TITLE} className="title-input" onCommit={title => act.rename(task.id, title)} />
          <Button className={`star${task.important ? ' on' : ''}`} aria-label={task.important ? '取消重要' : '标为重要'} onPress={() => act.important(task.id, !task.important)}>
            {task.important ? <StarFill /> : <Star />}
          </Button>
        </div>

        <ul className="steps" aria-label="步骤">
          {task.steps.map(s => (
            <li key={JSON.stringify([task.id, s.id])} className={`step${s.done ? ' done' : ''}`}>
              <Button className="check small" aria-label={s.done ? `标为未完成：${s.title}` : `标为完成：${s.title}`} onPress={() => act.step(task.id, s.id, { done: !s.done })}><Check /></Button>
              <Editable value={s.title} label="步骤" max={MAX_TITLE} className="step-input" onCommit={title => act.step(task.id, s.id, { title })} />
              <Button className="icon-button quiet" aria-label={`删除步骤：${s.title}`} onPress={() => act.removeStep(task.id, s.id)}><Close size={16} /></Button>
            </li>
          ))}
          <li className="step add-step">
            <Add size={16} />
            <NewLine label="添加步骤" onAdd={title => act.addStep(task.id, title)} />
          </li>
        </ul>

        <div className="fields">
          <div className="field">
            <Button ref={dayButton} className="field-button" onPress={() => setPicking(true)}>
              <Calendar />
              {task.date ? <span className={task.date < today && task.done === null ? 'late' : undefined}>{fullDay(task.date, today)}</span> : <span className="placeholder">添加日期</span>}
            </Button>
            {task.date ? <Button className="icon-button quiet" aria-label="清除日期" onPress={() => act.date(task.id, null)}><Close size={16} /></Button> : null}
            {picking ? <DayPicker triggerRef={dayButton} value={task.date} today={today} onPick={day => act.date(task.id, day)} onClose={() => setPicking(false)} placement="bottom end" /> : null}
          </div>
          <div className="field">
            <ToolMenuTrigger>
              <Button className="field-button"><Repeat />{task.repeat ? <span>{REPEATS[task.repeat]}</span> : <span className="placeholder">重复</span>}</Button>
              <Menu aria-label="重复" className="menu">{repeatItems(task.repeat, r => act.repeat(task.id, r))}</Menu>
            </ToolMenuTrigger>
            {task.repeat ? <Button className="icon-button quiet" aria-label="不重复" onPress={() => act.repeat(task.id, null)}><Close size={16} /></Button> : null}
          </div>
          <div className="field">
            <ToolMenuTrigger>
              <Button className="field-button">{task.list === INBOX ? <Inbox /> : <List />}<span>{list?.name}</span><Right className="field-more" /></Button>
              <ListMenu lists={data.lists} current={task.list} onPick={id => act.move(task.id, id)} label="清单" />
            </ToolMenuTrigger>
          </div>
        </div>

        <Note key={task.id} value={task.note} onChange={note => act.note(task.id, note)} />
      </div>
      <footer className="detail-foot">
        <span>
          {doneDay
            ? `完成于 ${dayLabel(`${doneDay.getFullYear()}-${String(doneDay.getMonth() + 1).padStart(2, '0')}-${String(doneDay.getDate()).padStart(2, '0')}`, today)}`
            : `创建于 ${createdDay} ${weekday(`${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`)}`}
        </span>
        <Button className="icon-button" aria-label="删除任务" onPress={() => act.remove(task.id)}><Delete /></Button>
      </footer>
    </aside>
  );
}

/** A one-line text edited in place: Enter or leaving it saves, Esc puts it back, an empty one is not saved. */
function Editable({ value, label, max, className, onCommit }: { value: string; label: string; max: number; className: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  // The menu saves the normalized model, not the display buffer. Keep the same textarea and
  // selection for Escape; reset the buffer only on an ordinary blur or a change of task/step.
  const composing = useRef(false);
  return (
    <TextField aria-label={label} value={text} onChange={v => setText(v.replace(/\n/g, ''))} maxLength={max} className={className}>
      <TextArea data-pb-edit
        rows={1}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; }}
        onBlur={e => {
          if (composing.current) return;
          const clean = text.replace(/\s+/g, ' ').trim();
          if (clean && clean !== value) onCommit(clean);
          if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('.task-menu'))) setText(clean || value);
        }}
        onKeyDown={e => {
          if (enter(e)) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); }
          if (escapeEdit(e) && text !== value) { e.stopPropagation(); setText(value); }
        }}
        ref={autoSize}
        onInput={e => fit(e.currentTarget)}
      />
    </TextField>
  );
}

/** The line that adds a step: Enter adds it and stays for the next one. */
function NewLine({ label, onAdd }: { label: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <TextField aria-label={label} value={text} onChange={setText} maxLength={MAX_TITLE} className="step-input new">
      <TextArea data-pb-edit
        rows={1}
        placeholder={label}
        onKeyDown={e => {
          if (!enter(e)) return;
          e.preventDefault();
          if (text.trim()) { onAdd(text); setText(''); }
        }}
      />
    </TextField>
  );
}

/** The note: plain text, saved as it is typed. */
function Note({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <TextField aria-label="备注" value={text} onChange={v => { setText(v); onChange(v); }} maxLength={MAX_NOTE} className="note">
      <TextArea data-pb-edit placeholder="添加备注" ref={autoSize} onInput={e => fit(e.currentTarget)} />
    </TextField>
  );
}

function fit(area: HTMLTextAreaElement) { area.style.height = 'auto'; area.style.height = `${area.scrollHeight}px`; }
const autoSize = (area: HTMLTextAreaElement | null) => { if (area) requestAnimationFrame(() => fit(area)); };
