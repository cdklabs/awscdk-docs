<script setup lang="ts">
// Explorer rail: a column at the sidebar's left edge (48px of icons from 960px, 72px with labels in the drawer below
// that) with the views of `EXPLORER_VIEWS` (Services, Framework,
// Packages, Favorites) and, at the bottom, a toggle that collapses the list column to the rail (it is not a view and
// is not shown below 960px). It renders only while the Explorer preview is on and the page has the
// API sidebar, and it is a plain disclosure of views, not a tablist: each view is a <button> with aria-pressed.
//
// Below 960px the rail stays hidden until ExplorerViewsButton.vue unfolds it over a scrim; picking a view,
// Escape from anywhere, a route change, a tap on the scrim or moving keyboard focus out of the rail folds it
// again. The scrim keeps pointers off the tree behind it. The covered controls (the Views button, the filter,
// the Favorites list and the tree) are `inert` while the rail is unfolded, so they leave the accessibility tree
// and the tab order too, and Tab wraps between the first and last view button. The focus rule below is the fallback.
import { useRoute } from "vitepress";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { API_ROOT } from "../../../src/site-routes";
import { swallowEscapeRelease } from "./escape-release";
import {
  EXPLORER_VIEWS,
  explorerCollapsed,
  explorerPreview,
  explorerView,
  railOpen,
  setExplorerCollapsed,
  setExplorerView,
  type ExplorerView,
} from "./explorer-preview";

const route = useRoute();
const mounted = ref(false);
const enabled = computed(
  () => mounted.value && explorerPreview.value === "on" && route.path.includes(API_ROOT),
);

function views(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".explorer-views-button");
}

function pick(view: ExplorerView): void {
  // Pressing a view on the desktop rail while the list column is collapsed expands it and selects that view. Focus
  // stays on the pressed button, which is not re-rendered. In the phone drawer (`railOpen`) the stored collapsed
  // value has no effect, so a press there must not overwrite the reader's desktop choice.
  if (explorerCollapsed.value === 'on' && !railOpen.value) setExplorerCollapsed('off');
  setExplorerView(view);
  if (railOpen.value) {
    railOpen.value = false;
    views()?.focus();
  }
}

function foldRail(): void {
  if (!railOpen.value) return;
  railOpen.value = false;
  views()?.focus();
}

// VitePress closes the whole drawer when Escape is released, so the Escape keyup is stopped at the window
// (escape-release.ts) once the keydown has folded the rail.

// Escape folds the rail wherever focus is: the Views button and the tree behind the scrim must not leave the
// rail unfolded when VitePress closes the drawer.
function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !enabled.value || !railOpen.value) return;
  swallowEscapeRelease();
  foldRail();
}

// While the rail is unfolded, focus stays in the rail. Anywhere else (the Views button, the filter and the tree
// behind the scrim) folds it: the rail and scrim cover those controls. Focus is already where the reader put it,
// so it is not moved.
function onDocumentFocusin(event: FocusEvent): void {
  if (!railOpen.value || !enabled.value) return;
  const target = event.target as Element | null;
  if (!target?.closest || target.closest(".ExplorerRailRoot")) return;
  railOpen.value = false;
}

// Everything the unfolded rail and its scrim cover. Set synchronously with the fold state, so a fold can move
// focus back to the Views button in the same tick.
function setCoveredInert(inert: boolean): void {
  const covered = document.querySelectorAll<HTMLElement>(".VPSidebar .sidebar-header, .VPSidebar .api-sidebar");
  for (const element of covered) element.inert = inert;
}

// Tab wraps inside the unfolded rail: nothing behind it can take focus, and leaving it for the browser's own UI
// would skip the way back to the Views button.
function onRailKeydown(event: KeyboardEvent): void {
  if (event.key !== "Tab" || !railOpen.value) return;
  // The collapse toggle is not part of the drawer (it is not shown below 960px), so it is not a wrap end.
  const buttons = [
    ...document.querySelectorAll<HTMLElement>(".ExplorerRail .explorer-rail-button:not(.explorer-rail-toggle)"),
  ];
  const first = buttons[0];
  const last = buttons[buttons.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

// Tooltip: from 960px the buttons show icons only, so hovering one (after a short wait) or focusing it with the
// keyboard (at once) names it. It is one element outside the rail's scroll box, so the rail cannot clip it, placed
// from the button's box. The button's accessible name already says the same, so the tooltip is aria-hidden. A touch
// screen cannot hover, so a tap shows none, and the drawer below 960px keeps its labels and shows none either.
type TipTarget = { button: HTMLElement; view?: ExplorerView };
const TIP_DELAY_MS = 400;
const hovered = ref<TipTarget | null>(null);
const focused = ref<TipTarget | null>(null);
const tipBox = ref({ left: 0, top: 0 });
let tipTimer: ReturnType<typeof setTimeout> | undefined;

const tipTarget = computed(() => hovered.value ?? focused.value);
const tipText = computed(() => {
  const target = tipTarget.value;
  if (!target) return "";
  if (!target.view) return explorerCollapsed.value === "on" ? "Expand sidebar" : "Collapse sidebar";
  return EXPLORER_VIEWS.find((view) => view.value === target.view)?.label ?? "";
});

const hoverable =
  typeof window === "undefined" || !window.matchMedia
    ? undefined
    : window.matchMedia("(min-width: 960px) and (hover: hover) and (pointer: fine)");

watch(
  tipTarget,
  (target) => {
    if (!target) return;
    const box = target.button.getBoundingClientRect();
    tipBox.value = { left: box.right + 8, top: box.top + box.height / 2 };
  },
  { flush: "sync" },
);

function hideTip(): void {
  clearTimeout(tipTimer);
  hovered.value = null;
  focused.value = null;
}

function onButtonEnter(event: PointerEvent, view?: ExplorerView): void {
  if (!hoverable?.matches || event.pointerType === "touch") return;
  const button = event.currentTarget as HTMLElement;
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => {
    hovered.value = { button, view };
  }, TIP_DELAY_MS);
}

// The pointer may cross the gap onto the tooltip, and back, without closing it.
function onPointerLeave(event: PointerEvent): void {
  const to = event.relatedTarget as Element | null;
  if (to?.closest?.(".explorer-rail-tooltip") || (to && hovered.value?.button.contains(to))) return;
  clearTimeout(tipTimer);
  hovered.value = null;
}

// Keyboard focus names the button on any device from 960px, one that cannot hover included: `:focus-visible` holds
// for a key press and not for a tap.
function onButtonFocus(event: FocusEvent, view?: ExplorerView): void {
  const button = event.currentTarget as HTMLElement;
  if (narrow?.matches !== false || !button.matches(":focus-visible")) return;
  // Focus takes over from a pointer that rests on another button, and from a hover still waiting to show.
  clearTimeout(tipTimer);
  hovered.value = null;
  focused.value = { button, view };
}

function onButtonBlur(): void {
  focused.value = null;
}

// Escape hides the tooltip and nothing else: the press stops here, before any menu, dialog or drawer sees it.
function onTipKeydown(event: KeyboardEvent): void {
  // An Escape that only cancels a text composition is left to the field it belongs to.
  if (event.key !== "Escape" || event.isComposing || !enabled.value || !tipTarget.value) return;
  // The tooltip takes the whole press, the browser's own reaction included. The search guard that prevents it while
  // search is open (search-hotkeys.ts) listens on the document and never sees a press stopped here.
  event.preventDefault();
  event.stopPropagation();
  swallowEscapeRelease();
  hideTip();
}

// Only the hover tooltip depends on a device that can hover; a focus tooltip stays while the width allows it.
function onHoverableChange(): void {
  clearTimeout(tipTimer);
  hovered.value = null;
}

// The tooltip's place comes from its button's box. A scroll of the rail or a resize of the window moves the
// buttons, so a hover tooltip closes, and a focus tooltip follows its button: focusing a button that was scrolled
// away scrolls it into view, and the toggle sits at the rail's bottom, which moves with the window's height.
function onRailMove(): void {
  clearTimeout(tipTimer);
  hovered.value = null;
  const target = focused.value;
  if (!target) return;
  const box = target.button.getBoundingClientRect();
  tipBox.value = { left: box.right + 8, top: box.top + box.height / 2 };
}

watch(railOpen, (open) => setCoveredInert(open), { flush: "sync" });

// The rail is a drawer only while it is enabled and the viewport is narrow. Leaving either state folds it, so
// the sidebar never stays inert behind a rail that no longer acts as a drawer.
// A tooltip does not outlive the rail: its button is gone, and no pointer or blur event is sure to say so.
watch(enabled, (on) => {
  if (on) return;
  railOpen.value = false;
  hideTip();
});

const narrow =
  typeof window === "undefined" || !window.matchMedia ? undefined : window.matchMedia("(max-width: 959px)");

function onNarrowChange(event: MediaQueryListEvent): void {
  if (!event.matches) railOpen.value = false;
  // The tooltip belongs to the desktop rail, and a device that cannot hover never reports a hover change.
  hideTip();
}

watch(
  () => route.path,
  () => {
    railOpen.value = false;
    hideTip();
  },
);

onMounted(() => {
  mounted.value = true;
  // The shared fold state can be left over from another page, so a rail that mounts later starts folded.
  railOpen.value = false;
  document.addEventListener("keydown", onDocumentKeydown);
  document.addEventListener("focusin", onDocumentFocusin);
  document.addEventListener("keydown", onRailKeydown);
  narrow?.addEventListener("change", onNarrowChange);
  // Capture phase at the window, so the press is stopped before any other Escape handler runs.
  window.addEventListener("keydown", onTipKeydown, true);
  hoverable?.addEventListener("change", onHoverableChange);
  window.addEventListener("resize", onRailMove, { passive: true });
});

onBeforeUnmount(() => {
  document.removeEventListener("keydown", onDocumentKeydown);
  document.removeEventListener("focusin", onDocumentFocusin);
  document.removeEventListener("keydown", onRailKeydown);
  narrow?.removeEventListener("change", onNarrowChange);
  window.removeEventListener("keydown", onTipKeydown, true);
  hoverable?.removeEventListener("change", onHoverableChange);
  window.removeEventListener("resize", onRailMove);
  clearTimeout(tipTimer);
  setCoveredInert(false);
});
</script>

<template>
  <div v-if="enabled" class="ExplorerRailRoot">
    <div v-if="railOpen" class="explorer-rail-scrim" @click="foldRail" />
    <nav
      id="explorer-rail"
      class="ExplorerRail"
      :class="{ open: railOpen }"
      aria-label="Sidebar views"
      @scroll.passive="onRailMove"
    >
      <button
        v-for="view in EXPLORER_VIEWS"
        :key="view.value"
        type="button"
        class="explorer-rail-button"
        :class="{ selected: explorerView === view.value }"
        :aria-pressed="explorerView === view.value"
        :data-view="view.value"
        @click="pick(view.value)"
        @pointerenter="onButtonEnter($event, view.value)"
        @pointerleave="onPointerLeave"
        @focus="onButtonFocus($event, view.value)"
        @blur="onButtonBlur"
      >
        <span class="glyph explorer-rail-icon" :class="view.glyph" aria-hidden="true" />
        <span class="explorer-rail-label">{{ view.label }}</span>
      </button>
      <div class="explorer-rail-end">
        <button
          type="button"
          class="explorer-rail-button explorer-rail-toggle"
          :aria-expanded="explorerCollapsed === 'off'"
          :aria-label="explorerCollapsed === 'on' ? 'Expand sidebar' : 'Collapse sidebar'"
          @click="setExplorerCollapsed(explorerCollapsed === 'on' ? 'off' : 'on')"
          @pointerenter="onButtonEnter($event)"
          @pointerleave="onPointerLeave"
          @focus="onButtonFocus($event)"
          @blur="onButtonBlur"
        >
          <span
            class="glyph explorer-rail-icon"
            :class="explorerCollapsed === 'on' ? 'glyph-panel-left-open' : 'glyph-panel-left-close'"
            aria-hidden="true"
          />
          <span class="explorer-rail-label">{{ explorerCollapsed === "on" ? "Expand" : "Collapse" }}</span>
        </button>
      </div>
    </nav>
    <div
      v-show="tipTarget"
      class="explorer-rail-tooltip"
      :class="{ hover: hovered !== null }"
      aria-hidden="true"
      :style="{ left: `${tipBox.left}px`, top: `${tipBox.top}px` }"
      @pointerleave="onPointerLeave"
    >
      {{ tipText }}
    </div>
  </div>
</template>
