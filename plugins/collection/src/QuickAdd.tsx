import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { Button, Popover } from 'react-aria-components';
import { categories, platforms } from './model.ts';
import type { Kind } from './model.ts';

export interface Draft { name: string; platform: string }
export const emptyDraft: Draft = { name: '', platform: '' };

const categoryArt = {
  books: <><path d="M7 5.5h20a1.5 1.5 0 0 1 1.5 1.5v27H8.2c-2.3 0-3.7 1.3-3.7 3V9.1c0-2.1.9-3.6 2.5-3.6Z"/><path d="M8.5 5.7V34m-4 2.4c0 1.6 1.3 2.6 3.4 2.6h20.6m-2.4-4.6v2.5M19.2 5.7v9l2.4-1.8 2.4 1.8v-9"/></>,
  films: <><rect x="3.5" y="8" width="27" height="26" rx="2"/><path d="M9 8v26m16-26v26M4 14h5m-5 7h5m-5 7h5m16-14h5m-5 7h5m-5 7h5m-20-7h15"/></>,
  games: <><path d="M10 13c-3.5.2-4.8 3.6-6 8.9-1 4.8-1 8.3 1.8 9 2.4.7 5.2-2.5 7.1-5h8.2c1.9 2.5 4.7 5.7 7.1 5 2.8-.7 2.8-4.2 1.8-9-1.2-5.3-2.5-8.7-6-8.9l-4.8.7h-4.4z"/><path d="M10 17v6m-3-3h6"/><circle cx="22.6" cy="20.6" r="1"/><circle cx="26.1" cy="17.4" r="1"/></>,
} satisfies Record<Kind, React.ReactNode>;

// Focusing before Popover is positioned would make touch-capable PCs wait for an on-screen keyboard.
function focusTitle(input: HTMLInputElement | null) { input?.focus({ preventScroll: true }); }

export function QuickAdd({ trigger, kind, draft, setDraft, saving, error, dismiss, cancel, collect }: {
  trigger: RefObject<HTMLButtonElement | null>; kind: Kind; draft: Draft; setDraft: (d: Draft) => void;
  saving: boolean; error: string; dismiss: () => void; cancel: () => void; collect: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  // A non-modal React Aria popover dismisses on focus changes, not on a press on blank paper.
  useEffect(() => {
    function outside(e: PointerEvent) {
      // A secondary press on the page behind the form must not open an entry menu through it.
      if (e.button === 2 && e.target instanceof Node && !panel.current?.contains(e.target)) {
        e.preventDefault();
        return;
      }
      if (!saving && e.target instanceof Node && !panel.current?.contains(e.target) && !trigger.current?.contains(e.target)) dismiss();
    }
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [trigger, saving, dismiss]);
  const c = categories[kind];
  return <Popover isOpen isNonModal={!saving} ref={panel} triggerRef={trigger} placement="bottom end" offset={12} containerPadding={8}
    className="quick-pop pb-layer" isKeyboardDismissDisabled restoreFocus={() => null}
    shouldCloseOnInteractOutside={el => !trigger.current?.contains(el)} onOpenChange={open => { if (!open && !saving) dismiss(); }}>
    {({ isEntering }) => <div id="quick-add" role="dialog" aria-label={'收录' + c.label} aria-busy={saving} onKeyDown={e => {
      if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.keyCode !== 229 && !saving) { e.preventDefault(); cancel(); }
    }}>
      <div className="quick-entry">
        <svg className="quick-art" aria-hidden="true" focusable="false" viewBox="0 0 34 42" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">{categoryArt[kind]}</svg>
        <div><label className="quick-label" htmlFor="quick-title">{c.field}</label>
          <input data-pb-edit id="quick-title" className="quick-title" ref={isEntering ? focusTitle : undefined} autoComplete="off" placeholder={'输入' + c.field} maxLength={160}
            value={draft.name} readOnly={saving} onChange={e => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); collect(); } }}/>
        </div>
      </div>
      {error && <p className="field-error" role="alert">未保存：{error}</p>}
      <div className="quick-actions">
        {kind === 'games' && <select className="quick-platform" aria-label="平台（选填）" value={draft.platform} disabled={saving}
          onChange={e => setDraft({ ...draft, platform: e.target.value })}>
          <option value="">平台（选填）</option>{platforms.map(p => <option key={p}>{p}</option>)}
        </select>}
        <Button className="quiet" isDisabled={saving} onPress={cancel}>取消</Button>
        <Button className="quick-save" isDisabled={saving || !draft.name.trim()} onPress={collect}>收录
          <svg width="13" height="13" aria-hidden="true" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d="M11.5 2.5v5A1.5 1.5 0 0 1 10 9H2.5m3-3-3 3 3 3"/></svg>
        </Button>
      </div>
    </div>}
  </Popover>;
}
