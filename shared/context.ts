import { useEffect } from 'react';
import type { PopoverProps } from 'react-aria-components';

// Opt-in for the two official pages only. Do not change the kit's defaults for other plugins.
function editing(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  if (target.matches('textarea, input:not([type]), input:is([type=text], [type=search], [type=number])') ||
      (target instanceof HTMLElement && target.isContentEditable)) return true;
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  return range.intersectsNode(target) && (event.button < 0 || [...range.getClientRects()].some(rect =>
    event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom));
}

document.addEventListener('contextmenu', event => {
  // Leave the browser's text menu alone, without also opening the surrounding item's menu.
  if (editing(event)) event.stopPropagation();
  else event.preventDefault();
}, true);

// On Windows the menu key and Shift+F10 also supply coordinates (the centre of the target).
export function menuPoint(event: MouseEvent) {
  return event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined;
}

// Popover forwards this callback to FocusScope. There null means "use the default"; only
// false vetoes restoration. Popover's narrower 1.23 type omits the boolean result.
export function restoreMenuFocus(source?: HTMLElement) {
  return (({ defaultTarget }) => {
    const target = source ?? defaultTarget;
    return document.hasFocus() && target?.isConnected ? target : false;
  }) as PopoverProps['restoreFocus'];
}

// A modal menu left in an unfocused frame would pull focus back from the next document.
export function useMenuBlur(open: boolean, dismiss: () => void) {
  useEffect(() => {
    if (!open) return;
    window.addEventListener('blur', dismiss);
    return () => window.removeEventListener('blur', dismiss);
  }, [open, dismiss]);
}
