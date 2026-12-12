// The drawer below 960px. VitePress keeps its open state in a ref of its Layout that nothing exports, so the theme
// reaches it through the two controls the Layout wires to that ref: the local bar's button, which opens it, and the
// backdrop, which closes it.

import { ref } from 'vue';

let opener: (() => void) | undefined;

/** The local bar (ApiLocalNav.vue) owns the event that opens the drawer and registers it here while it is mounted. */
export function registerDrawerOpener(open: (() => void) | undefined): void {
  opener = open;
}

/**
 * Whether the Layout holds the drawer open, for templates that say so. The local bar receives that state as its
 * `open` prop and publishes it here. SSR-safe default (closed).
 */
export const drawerOpen = ref(false);

export function setDrawerOpen(open: boolean): void {
  drawerOpen.value = open;
}

export function isDrawerOpen(): boolean {
  return typeof document !== 'undefined' && document.querySelector('.VPSidebar.open') !== null;
}

/**
 * Open the drawer. Focus moves into it, as it does on a press of the local bar's button. A page without a sidebar
 * has no drawer: VitePress would still show its backdrop over the whole window, with nothing on it to close it by.
 */
export function openDrawer(): void {
  if (typeof document === 'undefined' || !document.querySelector('.VPSidebar') || isDrawerOpen()) return;
  opener?.();
}

/**
 * Close the drawer and leave focus where it is. The backdrop is in the page only while the drawer is open, and a
 * press on it closes the drawer; the Escape release that also closes it would move focus to the control that opened
 * it.
 */
export function closeDrawer(): void {
  if (typeof document === 'undefined') return;
  document.querySelector<HTMLElement>('.VPBackdrop')?.click();
}

/**
 * Apply a change to the drawer's box at once. The drawer's rules slide and fade every change of its transform and
 * opacity, which is right for opening and closing it and wrong for a layout that only switches: the reader would see
 * the list flash by on its way out.
 */
export function withoutDrawerTransition(change: () => void): void {
  const drawer = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.VPSidebar');
  if (!drawer) {
    change();
    return;
  }
  drawer.style.transition = 'none';
  change();
  // Reading a layout value applies the change while the transition is off.
  void drawer.offsetWidth;
  drawer.style.transition = '';
}
