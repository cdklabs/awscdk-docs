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

// The two widths at which the CSS lays the list out as a column, each read through the CSS's own query, so the
// script and the styles cannot disagree at a width between two whole pixels (a zoomed window): VitePress's desktop
// layout, and the focus mode column of explorer-preview.css.
const DESKTOP = '(min-width: 960px)';
const FOCUS_COLUMN = '(min-width: 600px) and (max-width: 959px)';
/** Every width under 600px, a fraction of a pixel under included: the query of the CSS's two drawer blocks. */
export const PHONE = 'not all and (min-width: 600px)';

const desktop = ref(true);
const focusColumn = ref(false);
const phoneWidth = ref(false);

/**
 * Whether the list is a column beside the page: from 960px, or with the Explorer preview on in focus mode from 600px.
 * With the preview off, focus mode leaves the drawer below 960px as it is. SSR-safe default: the desktop layout.
 */
export const listIsColumn = computed(
  () => desktop.value || (focusMode.value && explorerPreview.value === 'on' && focusColumn.value),
);

/**
 * Whether the list is the drawer that the rail opens and closes: under 600px in focus mode with the Explorer preview
 * on, where the rail stays beside the page. Between 959px and 960px no focus mode rule of the CSS applies, so there
 * the list is VitePress's drawer with the rail inside it, as outside focus mode. SSR-safe default: no.
 */
export const listIsRailDrawer = computed(
  () => focusMode.value && explorerPreview.value === 'on' && phoneWidth.value,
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
  const wide = window.matchMedia(DESKTOP);
  const column = window.matchMedia(FOCUS_COLUMN);
  // The phone is the column's `min-width: 600px` negated, so every width is on one side: here, in the CSS's two
  // drawer blocks (focus mode and full width) and in the close button's script. At 599.5px and at 599.99px the list
  // is the full-width drawer in all four.
  const phone = window.matchMedia(PHONE);
  let wasPhone = phone.matches;
  // One step for all three queries. A crossing of 600px changes two of them, and their listeners run one after the
  // other with the watchers of `listIsColumn` in between: a column that is still collapsed, as the drawer's list
  // was, would end Reorder mode before the list is carried across. Whichever listener runs first does it all.
  const sync = (): void => {
    desktop.value = wide.matches;
    focusColumn.value = column.matches;
    const isPhone = phone.matches;
    phoneWidth.value = isPhone;
    if (isPhone === wasPhone) return;
    wasPhone = isPhone;
    carryListAcross(isPhone);
  };
  sync();
  wide.addEventListener('change', sync);
  column.addEventListener('change', sync);
  phone.addEventListener('change', sync);
}
