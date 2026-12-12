// How the Explorer list is laid out: a column beside the page, which the collapsed state shows and hides, or the
// drawer over the page.
//
// From 960px it is a column. Below that it is the drawer, except in focus mode from 600px: there the rail stays at
// the window's edge and the list is a column again, so the page beside it can be read and scrolled. Below 600px a
// 368px column would leave the page 7px of a 375px window, so the list stays the drawer that covers the window.
import { computed, ref } from 'vue';
import { closeDrawer, isDrawerOpen, openDrawer } from './explorer-drawer';
import { explorerCollapsed, explorerPreview, setExplorerCollapsed } from './explorer-preview';
import { focusMode } from './focus-mode';

const below960 = ref(false);
const below600 = ref(false);

/**
 * Whether the list is a column beside the page: from 960px, or with the Explorer preview on in focus mode from 600px.
 * With the preview off, focus mode leaves the drawer below 960px as it is. SSR-safe default: the desktop layout.
 */
export const listIsColumn = computed(
  () => !below960.value || (focusMode.value && explorerPreview.value === 'on' && !below600.value),
);

// In focus mode a list that is shown stays shown when the window crosses 600px (a phone turned on its side): the
// column becomes the open drawer and the open drawer becomes the column.
function carryListAcross(phone: boolean): void {
  if (!focusMode.value || explorerPreview.value !== 'on') return;
  if (phone) {
    if (explorerCollapsed.value === 'on') return;
    // Opening the drawer moves focus to its close button, as a press of the local bar's button does. A reader who was
    // on a control in the list keeps it: focus goes back there once the drawer has opened and that move is done.
    const active = document.activeElement;
    const kept = active instanceof HTMLElement && active.closest('.VPSidebar') ? active : null;
    // A reader whose focus is on the page is reading the page. The drawer would cover it, take focus and make the
    // page inert, so for them the list closes to the rail and focus stays. The local bar's button is the control that
    // shows the list, so focus on it does not count as the page.
    const onPage =
      active instanceof HTMLElement && active !== document.body && !kept && !active.closest('.VPLocalNav .menu');
    setExplorerCollapsed('on');
    if (onPage) return;
    // VitePress returns focus to the control that had it when the drawer opened, once the drawer closes. A control in
    // the list is hidden with the closed drawer, so the selected view button takes that part: it stays in view.
    if (kept) {
      document
        .querySelector<HTMLElement>('.ExplorerRail .explorer-rail-button.selected')
        ?.focus({ preventScroll: true });
    }
    openDrawer();
    if (kept) setTimeout(() => {
      if (kept.isConnected && isDrawerOpen()) kept.focus({ preventScroll: true });
    });
  } else if (isDrawerOpen()) {
    // The drawer's close button has no box from 600px. Focus on it moves to the selected view button here, before
    // the drawer closes, whatever order the width listeners run in: the close button's own listener hands focus
    // over only while the drawer is still open.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.matches('.explorer-close')) {
      document
        .querySelector<HTMLElement>('.ExplorerRail .explorer-rail-button.selected')
        ?.focus({ preventScroll: true });
    }
    closeDrawer();
    setExplorerCollapsed('off');
  }
}

let initialized = false;

/** Start following the window's width. Client-only, idempotent; called from onMounted, after hydration. */
export function initExplorerListMode(): void {
  if (initialized || typeof window === 'undefined' || !window.matchMedia) return;
  initialized = true;
  const narrow = window.matchMedia('(max-width: 959px)');
  // A zoomed window can be a fraction of a pixel wide. The column's CSS starts at `min-width: 600px`, so everything
  // under that counts as the phone here and in the CSS's drawer block: at 599.5px the list is the drawer in both.
  const phone = window.matchMedia('(max-width: 599.98px)');
  below960.value = narrow.matches;
  below600.value = phone.matches;
  narrow.addEventListener('change', (event) => {
    below960.value = event.matches;
  });
  phone.addEventListener('change', (event) => {
    below600.value = event.matches;
    carryListAcross(event.matches);
  });
}
