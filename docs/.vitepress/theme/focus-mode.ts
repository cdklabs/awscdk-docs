// Focus mode: a reading layout for doc pages that hides the top bar and the footer and collapses the Explorer list
// to its rail. `html[data-focus-mode="on"]` carries it, and every CSS rule for it keys on that attribute.
//
// The state lives in memory only. It survives client-side navigation, and a reload turns it off. While it is on, the
// Explorer list can still be opened, closed and switched to another view from the rail, but none of that is stored,
// and turning focus mode off puts the list and its view back the way they were before.
import { ref } from 'vue';
import { closeDrawer, isDrawerOpen, withoutDrawerTransition } from './explorer-drawer';
import {
  explorerCollapsed,
  explorerPreview,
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
    // With the Explorer preview on, below 960px focus mode shows the rail beside the page and the list as a column or
    // as the drawer that covers the window (explorer-list-mode.ts). A drawer left open over the page would keep its
    // scrim and its scroll lock. With the preview off the layout below 960px stays as it is, and so does the drawer.
    if (explorerPreview.value === 'on' && isDrawerOpen()) closeDrawer();
    collapsedBefore = explorerCollapsed.value;
    viewBefore = explorerView.value;
    setExplorerTransient(true);
    setExplorerCollapsed('on');
    root.setAttribute('data-focus-mode', 'on');
  } else {
    // Below 960px the sidebar goes back to being the closed drawer, off the window: at once, not with the drawer's
    // slide, or a list that was hidden would flash by.
    withoutDrawerTransition(() => root.removeAttribute('data-focus-mode'));
    setExplorerView(viewBefore);
    setExplorerCollapsed(collapsedBefore);
    setExplorerTransient(false);
  }
}
