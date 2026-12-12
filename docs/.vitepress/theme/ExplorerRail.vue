<script setup lang="ts">
// Explorer rail: a 48px column of icons at the sidebar's left edge, on the desktop sidebar from 960px and in the
// drawer below that, with the views of `EXPLORER_VIEWS` (Favorites, then a divider, then Services, Framework,
// Packages and Related) and, at the bottom, a toggle that collapses the list column to the rail (it is not a view
// and is not shown below 960px). It renders only while the Explorer preview is on and the page has the API sidebar,
// and it is a plain disclosure of views, not a tablist: each view is a <button> with aria-pressed. Outside focus mode
// below 960px the rail and the list share the drawer: a press on a view switches the list beside it, and the drawer
// stays open. In focus mode the rail stays beside the page instead (explorer-list-mode.ts): from 600px the list is a
// column the rail shows and hides as from 960px, and below 600px a press opens the drawer, a press on another view
// in the open drawer switches the list, and a press on the selected view closes it.
import { useRoute } from "vitepress";
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { API_ROOT } from "../../../src/site-routes";
import { closeDrawer, drawerOpen, isDrawerOpen, openDrawer } from "./explorer-drawer";
import { initExplorerListMode, listIsColumn, listIsRailDrawer } from "./explorer-list-mode";
import {
  EXPLORER_VIEWS,
  explorerCollapsed,
  explorerPreview,
  explorerView,
  setExplorerCollapsed,
  setExplorerView,
  type ExplorerView,
} from "./explorer-preview";
import { focusMode } from "./focus-mode";

const route = useRoute();
const mounted = ref(false);
const enabled = computed(
  () => mounted.value && explorerPreview.value === "on" && route.path.includes(API_ROOT),
);

// The two queries the CSS shows a rail tooltip under (explorer-preview.css). A zoomed window between 959px and
// 960px wide matches neither.
const wideQuery =
  typeof window === "undefined" || !window.matchMedia ? undefined : window.matchMedia("(min-width: 960px)");
const narrowQuery =
  typeof window === "undefined" || !window.matchMedia ? undefined : window.matchMedia("(max-width: 959px)");

// What the selected view button says through `aria-expanded`: whether the list is shown, wherever the rail has a
// part in showing it. That is the column, and in focus mode below 600px the drawer, which a press on a rail button
// opens. Elsewhere the rail is inside the drawer and has no such part, so the button carries no state: outside
// focus mode, and in a zoomed window between 959px and 960px wide, where no focus mode rule of the CSS applies.
const listShown = computed(() => {
  if (listIsColumn.value) return explorerCollapsed.value === "off";
  return listIsRailDrawer.value ? drawerOpen.value : undefined;
});

function pick(view: ExplorerView): void {
  // Where the list is a column (the desktop rail, and from 600px in focus mode), pressing a view while the list is
  // collapsed expands it and selects that view. Focus stays on the pressed button, which is not re-rendered.
  // Pressing the selected view while the list is shown collapses the list, the same as the toggle. So the selected
  // view button also carries `aria-expanded` there: a screen reader hears the list close on the button that closed
  // it, not only on the toggle. In the drawer the stored collapsed value has no effect, so a press there must not
  // overwrite the reader's desktop choice.
  if (listIsColumn.value) {
    if (explorerCollapsed.value === "on") setExplorerCollapsed("off");
    else if (view === explorerView.value) {
      setExplorerCollapsed("on");
      return;
    }
  } else if (listIsRailDrawer.value) {
    // Below 600px in focus mode the rail stays beside the page while the drawer is closed: a press opens the drawer
    // on that view. In the open drawer a press on another view switches the list. A press on the selected view
    // closes the drawer, as it collapses the column: the button says `aria-expanded`, so it has to act on it. Focus
    // stays on the button, which the rail keeps in view.
    if (drawerOpen.value && view === explorerView.value) {
      closeDrawer();
      return;
    }
    openDrawer();
  }
  setExplorerView(view);
}

// Tooltip: the buttons show icons only, so from 960px each button has a tooltip with its name, the element right
// after it. It is a `popover="hint"`: the button shows it on hover (after a short wait) and on keyboard focus (at
// once) and hides it when the pointer leaves and on blur. The browser draws it in the top layer, where the rail
// cannot clip it; where it supports hint popovers it also keeps one open at a time and closes it on Escape and on a
// press elsewhere (Safari treats `hint` as manual, see the icons-only rail ADR). The button's accessible name already
// says the same, so the tooltip is aria-hidden. A touch screen cannot hover, so a tap shows none. The open drawer
// below 960px shows none either, and names the selected view in the row above the list (ExplorerViewName.vue). In
// focus mode below 960px, while the drawer is not open (the rail alone, or the list as a column from 600px), the
// buttons show their tooltips as from 960px.
const TIP_DELAY_MS = 400;
let tipTimer: ReturnType<typeof setTimeout> | undefined;

const hoverable =
  typeof window === "undefined" || !window.matchMedia
    ? undefined
    : window.matchMedia("(hover: hover) and (pointer: fine)");

// Where the CSS shows an open tooltip: from 960px, and up to 959px in focus mode while the drawer is not open.
function showsTips(): boolean {
  return wideQuery?.matches === true || (narrowQuery?.matches === true && focusMode.value && !isDrawerOpen());
}

// A browser without the Popover API has no tooltip to show or hide: the CSS keeps the element hidden there.
function tipOf(button: HTMLElement): HTMLElement | null {
  const tip = button.nextElementSibling as HTMLElement | null;
  return tip && "showPopover" in tip ? tip : null;
}

function showTip(button: HTMLElement, byHover: boolean): void {
  const tip = tipOf(button);
  // A hover that was still waiting can come due after the rail has left the page.
  if (!tip?.isConnected) return;
  // Right of the button with an 8px gap and centered on it (the CSS shifts it up by half its height).
  const box = button.getBoundingClientRect();
  tip.style.left = `${box.right + 8}px`;
  tip.style.top = `${box.top + box.height / 2}px`;
  // Only a tooltip shown for hover takes the pointer (explorer-preview.css).
  tip.classList.toggle("hover", byHover);
  if (!tip.matches(":popover-open")) tip.showPopover();
}

function hideTip(tip: HTMLElement | null): void {
  if (tip?.matches(":popover-open")) tip.hidePopover();
}

function onButtonEnter(event: PointerEvent): void {
  if (!hoverable?.matches || event.pointerType === "touch" || !showsTips()) return;
  const button = event.currentTarget as HTMLElement;
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => showTip(button, true), TIP_DELAY_MS);
}

// The pointer may cross the gap onto the tooltip, and back, without closing it: content that shows on hover has to
// stay while the pointer is on it (WCAG 1.4.13).
function onButtonLeave(event: PointerEvent): void {
  const tip = tipOf(event.currentTarget as HTMLElement);
  clearTimeout(tipTimer);
  if (tip?.contains(event.relatedTarget as Node | null)) return;
  hideTip(tip);
}

function onTipLeave(event: PointerEvent): void {
  const tip = event.currentTarget as HTMLElement;
  if (tip.previousElementSibling?.contains(event.relatedTarget as Node | null)) return;
  hideTip(tip);
}

// Keyboard focus names the button on any device where the rail shows tooltips, one that cannot hover included:
// `:focus-visible` holds for a key press and not for a tap.
function onButtonFocus(event: FocusEvent): void {
  const button = event.currentTarget as HTMLElement;
  if (!button.matches(":focus-visible")) return;
  // A hover still waiting on another button would open that button's tooltip over this one a moment later.
  clearTimeout(tipTimer);
  // Escape returns focus here in the same step that closes the drawer, before its `open` class is removed: whether
  // the rail shows tooltips is read once that step has rendered.
  void nextTick(() => {
    if (document.activeElement === button && showsTips()) showTip(button, false);
  });
}

function onButtonBlur(event: FocusEvent): void {
  hideTip(tipOf(event.currentTarget as HTMLElement));
}

onMounted(() => {
  mounted.value = true;
  initExplorerListMode();
});

onBeforeUnmount(() => {
  clearTimeout(tipTimer);
});
</script>

<template>
  <div v-if="enabled" class="ExplorerRailRoot">
    <nav id="explorer-rail" class="ExplorerRail" aria-label="Sidebar views">
      <template v-for="view in EXPLORER_VIEWS" :key="view.value">
        <button
          type="button"
          class="explorer-rail-button"
          :class="{ selected: explorerView === view.value }"
          :aria-pressed="explorerView === view.value"
          :aria-expanded="explorerView === view.value ? listShown : undefined"
          :data-view="view.value"
          @click="pick(view.value)"
          @pointerenter="onButtonEnter"
          @pointerleave="onButtonLeave"
          @focus="onButtonFocus"
          @blur="onButtonBlur"
        >
          <span class="glyph explorer-rail-icon" :class="view.glyph" aria-hidden="true" />
          <span class="explorer-rail-label">{{ view.label }}</span>
        </button>
        <div class="explorer-rail-tooltip" popover="hint" role="tooltip" aria-hidden="true" @pointerleave="onTipLeave">
          {{ view.label }}
        </div>
        <!-- The reader's own list above the line, the views that browse the library below it. It comes after the
             tooltip: a button's tooltip is the element right after the button. -->
        <div v-if="view.value === 'favorites'" class="explorer-rail-divider" aria-hidden="true" />
      </template>
      <div class="explorer-rail-end">
        <button
          type="button"
          class="explorer-rail-button explorer-rail-toggle"
          :aria-expanded="explorerCollapsed === 'off'"
          :aria-label="explorerCollapsed === 'on' ? 'Expand sidebar' : 'Collapse sidebar'"
          @click="setExplorerCollapsed(explorerCollapsed === 'on' ? 'off' : 'on')"
          @pointerenter="onButtonEnter"
          @pointerleave="onButtonLeave"
          @focus="onButtonFocus"
          @blur="onButtonBlur"
        >
          <span
            class="glyph explorer-rail-icon"
            :class="explorerCollapsed === 'on' ? 'glyph-panel-left-open' : 'glyph-panel-left-close'"
            aria-hidden="true"
          />
          <span class="explorer-rail-label">{{ explorerCollapsed === "on" ? "Expand" : "Collapse" }}</span>
        </button>
        <div class="explorer-rail-tooltip" popover="hint" role="tooltip" aria-hidden="true" @pointerleave="onTipLeave">
          {{ explorerCollapsed === "on" ? "Expand sidebar" : "Collapse sidebar" }}
        </div>
      </div>
    </nav>
  </div>
</template>
