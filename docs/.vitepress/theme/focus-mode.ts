// Focus mode: a reading layout for type pages that hides the top bar and the footer and collapses the Explorer list
// to its rail. `html[data-focus-mode="on"]` carries it, and every CSS rule for it keys on that attribute.
//
// The state lives in memory only. It survives client-side navigation, and a reload turns it off. While it is on, the
// Explorer list can still be opened and closed from the rail, but those presses are not stored, and turning focus mode
// off puts the list back the way it was before.
import { ref } from 'vue';
import { explorerCollapsed, setExplorerCollapsed, setExplorerCollapsedTransient } from './explorer-preview';

/** Whether focus mode is on. SSR-safe default (off). */
export const focusMode = ref(false);

let collapsedBefore: 'on' | 'off' = 'off';

export function setFocusMode(on: boolean): void {
  if (on === focusMode.value) return;
  focusMode.value = on;
  if (typeof window === 'undefined') return;
  const root = document.documentElement;
  if (on) {
    collapsedBefore = explorerCollapsed.value;
    setExplorerCollapsedTransient(true);
    setExplorerCollapsed('on');
    root.setAttribute('data-focus-mode', 'on');
  } else {
    root.removeAttribute('data-focus-mode');
    setExplorerCollapsed(collapsedBefore);
    setExplorerCollapsedTransient(false);
  }
}
