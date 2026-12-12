<script setup lang="ts">
// Close button of the Explorer drawer, first item in the sidebar header. Below 600px the drawer covers the whole
// page, so the dimmed strip a tap would close it by is gone (CSS shows the button only there, and only while the
// drawer is open). Opening the drawer moves focus here. Nothing behind the drawer is visible, so the rest of the
// layout is `inert` while the drawer covers it, and Tab wraps between this button and the drawer's last control.
// Widening out of that range hands its focus to the selected view button of the rail.
import { useRoute } from "vitepress";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { API_ROOT } from "../../../src/site-routes";
import { PHONE } from "./explorer-list-mode";
import { explorerPreview } from "./explorer-preview";

const TAB_STOPS = "a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]";

const route = useRoute();
const mounted = ref(false);
const enabled = computed(
  () => mounted.value && explorerPreview.value === "on" && route.path.includes(API_ROOT),
);
const button = ref<HTMLButtonElement | null>(null);

// The query of the CSS's full-width drawer block: every width under 600px. A zoomed window a fraction of a pixel
// under 600px gets the full-width drawer and this button's focus, inert page and Tab wrap together.
const fullWidth = typeof window === "undefined" || !window.matchMedia ? undefined : window.matchMedia(PHONE);

function drawer(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".VPSidebar");
}

// The children of VitePress's layout other than the drawer: the skip link, the nav bar, the local nav, the page and
// the footer. While the open drawer covers them they are `inert`, so they leave the accessibility tree and the
// focus order: a screen reader's swipe or virtual cursor stays in the drawer, as Tab does. Only the elements made
// inert here are given back. Sheets and dialogs teleported to `<body>` are outside the layout and stay live.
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

// Focus for a control of the header. The header is pinned in every view but Favorites, where it scrolls with the
// list. A control already in view is focused without scrolling: the browser would otherwise scroll the list to
// clear the header's scroll padding, which moves the current page's row out of view. One that has scrolled away
// is scrolled back into view.
function focusInHeader(control: HTMLElement | null | undefined): void {
  if (!control) return;
  const box = control.getBoundingClientRect();
  control.focus({ preventScroll: box.top >= 0 && box.bottom <= window.innerHeight });
}

function focusButton(): void {
  focusInHeader(button.value);
}

// From 600px up the button has no box, so focus it held moves to the selected view button, the next control of the
// header: a reader who rotates a phone keeps a place in the open drawer. The browser may drop focus from the hidden
// button before the media query reports, so `held` remembers that the button was the last control to take focus.
let held = false;

function onFocusin(event: FocusEvent): void {
  held = event.target === button.value;
}

function moveFocusAcross(narrow: boolean): void {
  const root = drawer();
  if (!root?.classList.contains("open")) return;
  const active = document.activeElement;
  if (narrow) {
    // The drawer now covers the page. Focus left on the page, or on the drawer rather than a control in it, moves
    // to the button, as it does when the drawer opens at this width.
    const onControl = active && root.contains(active) && active !== root && active.id !== "VPSidebarNav";
    if (!onControl) focusButton();
    return;
  }
  if (active !== button.value && !(held && (!active || active === document.body))) return;
  focusInHeader(document.querySelector<HTMLElement>(".ExplorerRail .explorer-rail-button.selected"));
}

// Focus leaves the page before the page turns inert.
function onWidthChange(event: MediaQueryListEvent): void {
  moveFocusAcross(event.matches);
  syncPageInert();
}

// The last control of the drawer that Tab reaches. The list can hold thousands of rows, so it is read from the end.
function lastTabStop(root: HTMLElement): HTMLElement | undefined {
  const stops = root.querySelectorAll<HTMLElement>(TAB_STOPS);
  for (let index = stops.length - 1; index >= 0; index--) {
    const stop = stops[index];
    if (stop.tabIndex < 0 || stop.closest("[inert]")) continue;
    // No box means `display: none` on the control or an ancestor.
    if (stop.getClientRects().length > 0 && getComputedStyle(stop).visibility !== "hidden") return stop;
  }
  return undefined;
}

// The close button is the drawer's first Tab stop. The drawer and its `<nav>` take focus without being Tab stops
// (VitePress focuses the drawer when it opens, a click between rows focuses the nav), so Shift+Tab wraps from
// anything at or before the button, and Tab from anything at or after the last control.
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Tab" || !enabled.value || !fullWidth?.matches || !button.value) return;
  const root = drawer();
  const active = document.activeElement;
  if (!root?.classList.contains("open") || !active || !root.contains(active)) return;
  const last = lastTabStop(root);
  if (!last) return;
  if (event.shiftKey) {
    const before = button.value.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_PRECEDING;
    if (active !== button.value && !before) return;
    event.preventDefault();
    last.focus();
  } else {
    const after = last.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING;
    if (active !== last && !after) return;
    event.preventDefault();
    focusButton();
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
  mounted.value = true;
  document.addEventListener("keydown", onKeydown);
  document.addEventListener("focusin", onFocusin);
  window.addEventListener("keyup", onKeyup, { capture: true });
  fullWidth?.addEventListener("change", onWidthChange);
});

onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKeydown);
  document.removeEventListener("focusin", onFocusin);
  window.removeEventListener("keyup", onKeyup, { capture: true });
  fullWidth?.removeEventListener("change", onWidthChange);
  observer?.disconnect();
  clearTimeout(pending);
  setPageInert(false);
});
</script>

<template>
  <button
    v-if="enabled"
    ref="button"
    type="button"
    class="explorer-close"
    aria-label="Close sidebar"
    aria-controls="VPSidebarNav"
    @click="close"
  >
    <span class="glyph glyph-clear explorer-close-glyph" aria-hidden="true" />
  </button>
</template>
