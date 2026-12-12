// Closing the Explorer drawer from the rail's Close Explorer button, and the focus rules of the open drawer.
// Below 600px the drawer covers the whole page, so the dimmed strip a tap would close it by is gone. Opening the
// drawer there moves focus to the button. Nothing behind the drawer is visible, so the rest of the layout is `inert`
// while the drawer covers it, and Tab wraps between the drawer's first and last controls. From 960px there is no
// drawer and the button has no box: focus it held moves to the selected view button of the rail.
import { useRoute } from "vitepress";
import { onBeforeUnmount, onMounted, watch, type Ref } from "vue";

const TAB_STOPS = "a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]";

function query(media: string): MediaQueryList | undefined {
  return typeof window === "undefined" || !window.matchMedia ? undefined : window.matchMedia(media);
}

function drawer(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".VPSidebar");
}

// Focus for a rail button, without scrolling the drawer: while the drawer slides in, its transform makes it the
// fixed rail's containing block, so the rail sits where the list is scrolled to and the browser would scroll the
// list to the top to reach it. Only the rail scrolls, when it is too short for the button.
function focusRailButton(button: HTMLElement | null | undefined): void {
  if (!button) return;
  button.focus({ preventScroll: true });
  const rail = button.closest<HTMLElement>(".ExplorerRail");
  if (!rail) return;
  const top = button.getBoundingClientRect().top - rail.getBoundingClientRect().top + rail.scrollTop;
  const bottom = top + button.offsetHeight;
  // The rail's 8px padding at either end stays in view with the button.
  if (top - 8 < rail.scrollTop) rail.scrollTop = top - 8;
  else if (bottom + 8 > rail.scrollTop + rail.clientHeight) rail.scrollTop = bottom + 8 - rail.clientHeight;
}

// The first or the last control of the drawer that Tab reaches. The list can hold thousands of rows, so the last
// one is read from the end.
function edgeTabStop(root: HTMLElement, last: boolean): HTMLElement | undefined {
  const stops = root.querySelectorAll<HTMLElement>(TAB_STOPS);
  for (let step = 0; step < stops.length; step++) {
    const stop = stops[last ? stops.length - 1 - step : step];
    if (stop.tabIndex < 0 || stop.closest("[inert]")) continue;
    // No box means `display: none` on the control or an ancestor.
    if (stop.getClientRects().length > 0 && getComputedStyle(stop).visibility !== "hidden") return stop;
  }
  return undefined;
}

/**
 * Wires the Close Explorer button of the rail to the drawer.
 *
 * @param button the rail's Close Explorer button
 * @param enabled whether the Explorer rail is rendered
 * @returns `close`, which closes the drawer and returns focus to the control that opened it, and `focusIsPlaced`,
 *   which holds while the drawer itself is moving focus to the button
 */
export function useExplorerClose(
  button: Ref<HTMLButtonElement | null>,
  enabled: Ref<boolean>,
): { close: () => void; focusIsPlaced: () => boolean } {
  const route = useRoute();
  const fullWidth = query("(max-width: 599px)");
  const inDrawer = query("(max-width: 959px)");

  // The children of VitePress's layout other than the drawer: the skip link, the nav bar, the local nav, the page
  // and the footer. While the open drawer covers them they are `inert`, so they leave the accessibility tree and
  // the focus order: a screen reader's swipe or virtual cursor stays in the drawer, as Tab does. Only the elements
  // made inert here are given back. Sheets and dialogs teleported to `<body>` are outside the layout and stay live.
  let covered: HTMLElement[] = [];

  function setPageInert(inert: boolean): void {
    for (const element of covered) element.inert = false;
    covered = [];
    const root = drawer();
    if (!inert || !root?.parentElement) return;
    for (const element of root.parentElement.children) {
      if (element === root || !(element instanceof HTMLElement) || element.inert) continue;
      element.inert = true;
      covered.push(element);
    }
  }

  function syncPageInert(): void {
    setPageInert(Boolean(enabled.value && fullWidth?.matches && drawer()?.classList.contains("open")));
  }

  // VitePress moves focus behind the drawer in the same step in which it closes it: to the control that opened the
  // drawer on the Escape release, to the top of the page on a route change. The drawer still has its `open` class
  // then, so the page is given back first. If the drawer is still open once that step is over (the Filter settings
  // sheet took the Escape and stopped its release), the page is inert again.
  let pending: ReturnType<typeof setTimeout> | undefined;

  function givePageBack(): void {
    if (covered.length === 0) return;
    setPageInert(false);
    clearTimeout(pending);
    pending = setTimeout(syncPageInert);
  }

  // A capture listener at the window runs ahead of VitePress's own.
  function onKeyup(event: KeyboardEvent): void {
    if (event.key === "Escape") givePageBack();
  }

  // VitePress keeps the drawer's open state in a ref of its Layout that nothing exports, and closes the drawer when
  // Escape is released: the same release closes it from here and returns focus to the control that opened it.
  function close(): void {
    givePageBack();
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape" }));
  }

  // Focus the drawer places on the button is not the reader asking for its name, so the rail shows no tooltip for
  // it. The button's focus event runs inside the `focus()` call, so the mark is up for that event alone.
  let placing = false;

  function focusButton(): void {
    placing = true;
    focusRailButton(button.value);
    placing = false;
  }

  // The browser may drop focus from the hidden button before the media query reports, so `held` remembers that the
  // button was the last control to take focus.
  let held = false;

  function onFocusin(event: FocusEvent): void {
    held = event.target === button.value;
  }

  // Narrowing below 600px: the drawer comes to cover the page. Focus left on the page, or on the drawer rather than a
  // control in it, moves to the button, as it does when the drawer opens at that width. Focus leaves the page
  // before the page turns inert.
  function onFullWidthChange(event: MediaQueryListEvent): void {
    const root = drawer();
    if (event.matches && root?.classList.contains("open")) {
      const active = document.activeElement;
      const onControl = active && root.contains(active) && active !== root && active.id !== "VPSidebarNav";
      if (!onControl) focusButton();
    }
    syncPageInert();
  }

  // Widening to 960px: the button has no box there, so focus it held moves to the selected view button. A reader
  // who rotates a tablet keeps a place in the sidebar.
  function onDrawerChange(event: MediaQueryListEvent): void {
    if (event.matches || !drawer()?.classList.contains("open")) return;
    const active = document.activeElement;
    if (active !== button.value && !(held && (!active || active === document.body))) return;
    focusRailButton(document.querySelector<HTMLElement>(".ExplorerRail .explorer-rail-button.selected"));
  }

  // Below 600px Tab stays in the drawer. The drawer and its `<nav>` take focus without being Tab stops (VitePress
  // focuses the drawer when it opens, a click between rows focuses the nav), so Shift+Tab wraps from anything at
  // or before the first control, and Tab from anything at or after the last one.
  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Tab" || !enabled.value || !fullWidth?.matches) return;
    const root = drawer();
    const active = document.activeElement;
    if (!root?.classList.contains("open") || !active || !root.contains(active)) return;
    const first = edgeTabStop(root, false);
    const last = edgeTabStop(root, true);
    if (!first || !last) return;
    if (event.shiftKey) {
      const before = first.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_PRECEDING;
      if (active !== first && !before) return;
      event.preventDefault();
      last.focus();
    } else {
      const after = last.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (active !== last && !after) return;
      event.preventDefault();
      // The drawer's first control is a rail button: the rail comes first in the drawer.
      focusRailButton(first);
    }
  }

  // The class changes in the same flush in which VitePress focuses the drawer, and an observer reports after that
  // flush, so the focus set here is the one that stays.
  let observer: MutationObserver | undefined;

  function watchDrawer(): void {
    observer?.disconnect();
    observer = undefined;
    const root = drawer();
    syncPageInert();
    if (!enabled.value || !root) return;
    let wasOpen = root.classList.contains("open");
    observer = new MutationObserver(() => {
      const open = root.classList.contains("open");
      if (open && !wasOpen && fullWidth?.matches) focusButton();
      wasOpen = open;
      syncPageInert();
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
  }

  watch(enabled, watchDrawer, { flush: "post" });

  // Synchronous, so it runs before the watcher with which VitePress's skip link takes focus on a route change.
  watch(() => route.path, givePageBack, { flush: "sync" });

  onMounted(() => {
    document.addEventListener("keydown", onKeydown);
    document.addEventListener("focusin", onFocusin);
    window.addEventListener("keyup", onKeyup, { capture: true });
    fullWidth?.addEventListener("change", onFullWidthChange);
    inDrawer?.addEventListener("change", onDrawerChange);
  });

  onBeforeUnmount(() => {
    document.removeEventListener("keydown", onKeydown);
    document.removeEventListener("focusin", onFocusin);
    window.removeEventListener("keyup", onKeyup, { capture: true });
    fullWidth?.removeEventListener("change", onFullWidthChange);
    inDrawer?.removeEventListener("change", onDrawerChange);
    observer?.disconnect();
    clearTimeout(pending);
    setPageInert(false);
  });

  return { close, focusIsPlaced: () => placing };
}
