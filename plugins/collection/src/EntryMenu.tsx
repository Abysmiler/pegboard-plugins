import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Menu, MenuItem, Popover, Separator } from 'react-aria-components';
import { restoreMenuFocus } from '../../../shared/context.ts';
import { categories, readYear, statuses } from './model.ts';
import type { Entry, Status } from './model.ts';

export interface Target { entry: Entry; anchor: HTMLButtonElement; point?: { x: number; y: number } }
export function EntryMenu({ target, saving, writeError, close, change, remove }: {
  target: Target; saving: boolean; writeError: string; close: () => void;
  change: (s: Status, year?: string) => void; remove: () => void;
}) {
  const { entry, anchor } = target, anchorRef = useRef(anchor), input = useRef<HTMLInputElement>(null);
  const point = useRef<HTMLSpanElement>(null);
  const [pane, setPane] = useState<'status' | 'year'>('status');
  const [year, setYear] = useState(String(entry.year ?? new Date().getFullYear())), [error, setError] = useState('');
  const labels = categories[entry.kind].states;
  useEffect(() => { if (pane === 'year') { input.current?.focus(); input.current?.select(); } }, [pane]);
  function accept() {
    if (saving) return;
    try { readYear(year, new Date().getFullYear()); } catch (e) { setError((e as Error).message); return; }
    change('done', year);
  }
  return <>
    {target.point && <span ref={point} aria-hidden style={{position:'fixed', pointerEvents:'none', left:target.point.x, top:target.point.y}} />}
    <Popover isOpen restoreFocus={restoreMenuFocus(anchor)} triggerRef={target.point ? point : anchorRef} placement={target.point ? 'bottom start' : 'bottom end'} isKeyboardDismissDisabled={pane === 'year'} offset={2} containerPadding={6}
    className="pop pb-layer" aria-label={`${entry.title}的选项`} onOpenChange={open => { if (!open) close(); }}>
    {pane === 'status' ? <Menu aria-label={`${entry.title}的状态`} className="menu" autoFocus="first" onAction={key => {
      if (saving) return;
      if (key === 'year') setPane('year'); else if (key === 'remove') remove(); else change(key as Status);
    }}>
      {statuses.map((s, i) => <MenuItem key={s} id={s} className="option" textValue={labels[i]} aria-label={`${labels[i]}${entry.status===s?'，当前状态':''}`}>
        {labels[i]}{entry.status===s && <span aria-hidden="true">✓</span>}
      </MenuItem>)}
      <Separator className="separator" />
      {entry.kind !== 'games' && <MenuItem id="year" className="option secondary">设置年份…</MenuItem>}
      <MenuItem id="remove" className="option secondary">移出收藏</MenuItem>
    </Menu> : <Dialog aria-label={entry.kind==='books'?'读完年份':'看完年份'} className="year-pane"><div onKeyDownCapture={e => {
      if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
        e.stopPropagation();
        setPane('status');
      }
    }}>
      <div className="year-head"><Button aria-label="返回状态菜单" onPress={()=>setPane('status')}>‹</Button><label htmlFor="year">{entry.kind==='books'?'读完年份':'看完年份'}</label></div>
      <div className="year-input"><input data-pb-edit id="year" ref={input} value={year} inputMode="numeric" maxLength={4} readOnly={saving} aria-invalid={!!error} aria-describedby={error?'year-error':undefined}
        onChange={e=>{setYear(e.target.value);setError('')}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();accept()}}}/><Button className="action" isDisabled={saving} onPress={accept}>确定</Button></div>
      {error && <p id="year-error" className="field-error" role="alert">{error}</p>}
    </div></Dialog>}
    {writeError && <p role="alert" className="field-error">未保存：{writeError}</p>}
    </Popover></>;
}
