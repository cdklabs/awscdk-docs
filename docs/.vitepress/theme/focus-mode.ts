// Focus mode: a reading layout for type pages that hides the top bar and the footer and collapses the Explorer list
// to its rail. `html[data-focus-mode="on"]` carries it, and every CSS rule for it keys on that attribute.
//
// The state lives in memory only. It survives client-side navigation, and a reload turns it off. While it is on, the
// Explorer list can still be opened, closed and switched to another view from the rail, but none of that is stored,
// and turning focus mode off puts the list and its view back the way they were before.
import { ref } from 'vue';
import {
  explorerCollapsed,
  explorerView,
  setExplorerCollapsed,
  setExplorerTransient,
  setExplorerView,
  type ExplorerView,
} from './explorer-preview';

/** Whether focus mode is on. SSR-safe default (off). */
export const focusMode = ref(false);

let collapsedBefore: 'on' | 'off' = 'off';
let viewBefore: ExplorerView = explorerView.value;

export function setFocusMode(on: boolean): void {
  if (on === focusMode.value) return;
  focusMode.value = on;
  if (typeof window === 'undefined') return;
  const root = document.documentElement;
  if (on) {
    collapsedBefore = explorerCollapsed.value;
    viewBefore = explorerView.value;
    setExplorerTransient(true);
    setExplorerCollapsed('on');
    root.setAttribute('data-focus-mode', 'on');
  } else {
    root.removeAttribute('data-focus-mode');
    setExplorerView(viewBefore);
    setExplorerCollapsed(collapsedBefore);
    setExplorerTransient(false);
  }
}
