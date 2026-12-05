<script setup lang="ts">
// Close button of the Explorer drawer, first item in the sidebar header. Below 600px the drawer covers the whole
// page, so the dimmed strip a tap would close it by is gone (CSS shows the button only there, and only while the
// drawer is open). Opening the drawer moves focus here, and Tab wraps between this button and the drawer's last
// control, since nothing behind the drawer is visible.
import { useRoute } from "vitepress";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { API_ROOT } from "../../../src/site-routes";
import { explorerPreview, railOpen } from "./explorer-preview";

const TAB_STOPS = "a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]";

const route = useRoute();
const mounted = ref(false);
const enabled = computed(
  () => mounted.value && explorerPreview.value === "on" && route.path.includes(API_ROOT),
);
const button = ref<HTMLButtonElement | null>(null);

const fullWidth =
  typeof window === "undefined" || !window.matchMedia ? undefined : window.matchMedia("(max-width: 599px)");

function drawer(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".VPSidebar");
}

// VitePress keeps the drawer's open state in a ref of its Layout that nothing exports, and closes the drawer when
// Escape is released: the same release closes it from here and returns focus to the control that opened it.
function close(): void {
  window.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape" }));
}

// The button is pinned with the header, so it is always in view. Without `preventScroll` the browser scrolls the
// list to clear the header's scroll padding, which moves the current page's row out of view.
function focusButton(): void {
  button.value?.focus({ preventScroll: true });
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

// While the rail is unfolded it keeps focus itself (ExplorerRail.vue), so the wrap applies to the folded drawer only.
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Tab" || !enabled.value || railOpen.value || !fullWidth?.matches || !button.value) return;
  const root = drawer();
  if (!root?.classList.contains("open")) return;
  if (event.shiftKey && document.activeElement === button.value) {
    const last = lastTabStop(root);
    if (!last || last === button.value) return;
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === lastTabStop(root)) {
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
  if (!enabled.value || !root) return;
  let wasOpen = root.classList.contains("open");
  observer = new MutationObserver(() => {
    const open = root.classList.contains("open");
    if (open && !wasOpen && fullWidth?.matches) focusButton();
    wasOpen = open;
  });
  observer.observe(root, { attributes: true, attributeFilter: ["class"] });
}

watch(enabled, watchDrawer, { flush: "post" });

onMounted(() => {
  mounted.value = true;
  document.addEventListener("keydown", onKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKeydown);
  observer?.disconnect();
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
