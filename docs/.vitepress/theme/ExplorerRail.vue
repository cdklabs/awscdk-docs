<script setup lang="ts">
// Explorer rail: a 48px column of icons at the sidebar's left edge, on the desktop sidebar from 960px and in the
// drawer below that, with the views of `EXPLORER_VIEWS` (Favorites, then a divider, then Services, Framework,
// Packages and Related) and, at the bottom under a separator, buttons that are not views: Locate current page, then
// from 960px a toggle that collapses the list column to the rail, below 960px Close Explorer, which closes the
// drawer. The rail renders only while the Explorer preview is on and the page has the API sidebar, and it is a plain
// disclosure of views, not a tablist: each view is a <button> with aria-pressed. Below 960px the rail and the list
// share the drawer: a press on a view switches the list beside it, and the drawer stays open.
import { useRoute } from "vitepress";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { API_ROOT } from "../../../src/site-routes";
import { useExplorerClose } from "./explorer-close";
import {
  EXPLORER_VIEWS,
  explorerCollapsed,
  explorerPreview,
  explorerView,
  setExplorerCollapsed,
  setExplorerView,
  type ExplorerView,
} from "./explorer-preview";
import { sidebarFilterQuery, requestFilterClear } from "./sidebar-filter";
import { jumpToCurrentSwitchNote, requestJumpToCurrent } from "./sidebar-jump";

const route = useRoute();
const mounted = ref(false);
const enabled = computed(
  () => mounted.value && explorerPreview.value === "on" && route.path.includes(API_ROOT),
);

// The live line goes with the rail, so the preview-off row's line does not inherit its note.
watch(enabled, () => {
  jumpToCurrentSwitchNote.value = "";
});

const narrowQuery =
  typeof window === "undefined" || !window.matchMedia ? undefined : window.matchMedia("(max-width: 959px)");
// Whether the rail is in the drawer. The list column cannot collapse there.
const narrow = ref(false);

function onNarrowChange(event: MediaQueryListEvent): void {
  narrow.value = event.matches;
  clearTimeout(tipTimer);
  // Close Explorer has no box from 960px, so a tooltip it had open goes with it. The pointer may still rest where
  // the button was, and no pointer or focus event would close it.
  if (!event.matches && closeButton.value) hideTip(tipOf(closeButton.value));
  // Locate has a box at both widths, but the rail it sits in moves between the desktop column and the drawer.
  if (locateButton.value) hideTip(tipOf(locateButton.value));
}

// The Related view lists the types around the page, not the page itself, and the Favorites view hides the list, so
// neither has a row to locate.
const locateShown = computed(() => explorerView.value !== "related" && explorerView.value !== "favorites");

const closeButton = ref<HTMLButtonElement | null>(null);
const locateButton = ref<HTMLButtonElement | null>(null);
const { close, focusIsPlaced } = useExplorerClose(closeButton, enabled);

function pick(view: ExplorerView): void {
  // Pressing a view on the desktop rail while the list column is collapsed expands it and selects that view. Focus
  // stays on the pressed button, which is not re-rendered. In the drawer the stored collapsed value has no effect,
  // so a press there must not overwrite the reader's desktop choice. Pressing the selected view on the desktop rail
  // while the list is shown collapses the list, the same as the toggle. So the selected view button also carries
  // `aria-expanded` on the desktop rail: a screen reader hears the list close on the button that closed it, not
  // only on the toggle.
  if (!narrowQuery?.matches) {
    if (explorerCollapsed.value === "on") setExplorerCollapsed("off");
    else if (view === explorerView.value) {
      setExplorerCollapsed("on");
      return;
    }
  }
  setExplorerView(view);
}

// Tooltip: the buttons show icons only, so from 960px each button has a tooltip with its name, the element right
// after it. It is a `popover="hint"`: the button shows it on hover (after a short wait) and on keyboard focus (at
// once) and hides it when the pointer leaves and on blur. The browser draws it in the top layer, where the rail
// cannot clip it; where it supports hint popovers it also keeps one open at a time and closes it on Escape and on a
// press elsewhere (Safari treats `hint` as manual, see the icons-only rail ADR). The button's accessible name already
// says the same, so the tooltip is aria-hidden. A touch screen cannot hover, so a tap shows none. In the drawer
// below 960px the view buttons show none either: the row above the list names the selected view
// (ExplorerViewName.vue). Close Explorer and Locate current page are not views and nothing else names them, so they
// show their tooltips there.
const TIP_DELAY_MS = 400;
let tipTimer: ReturnType<typeof setTimeout> | undefined;

const hoverable =
  typeof window === "undefined" || !window.matchMedia
    ? undefined
    : window.matchMedia("(hover: hover) and (pointer: fine)");

// Whether the button shows a tooltip at this width. Close Explorer has a box only below 960px.
function hasTip(button: HTMLElement): boolean {
  return button === closeButton.value || button === locateButton.value || narrowQuery?.matches === false;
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
  const button = event.currentTarget as HTMLElement;
  if (!hoverable?.matches || event.pointerType === "touch" || !hasTip(button)) return;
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

// Keyboard focus names the button on any device, one that cannot hover included: `:focus-visible` holds for a key
// press and not for a tap.
function onButtonFocus(event: FocusEvent): void {
  const button = event.currentTarget as HTMLElement;
  if (!hasTip(button) || !button.matches(":focus-visible")) return;
  // A hover still waiting on another button would open that button's tooltip over this one a moment later.
  clearTimeout(tipTimer);
  // Below 600px the drawer moves focus to Close Explorer when it opens. The reader did not ask for the name there,
  // and the tooltip would cover the lowest list rows: it shows once the reader moves focus to the button.
  if (button === closeButton.value && focusIsPlaced()) return;
  afterDrawerSlide(button, () => {
    if (document.activeElement === button) showTip(button, false);
  });
}

// A reader can move focus back to Close Explorer while the drawer is still sliding in from the left edge. The
// tooltip is placed from the button's box and drawn in the top layer, so one placed mid-slide would stay off the
// screen: it waits until the drawer has come to rest. VitePress slides the drawer in over 0.5s.
const SLIDE_LIMIT_MS = 700;
let slideTimer: ReturnType<typeof setTimeout> | undefined;
let endSlideWait: (() => void) | undefined;

function afterDrawerSlide(button: HTMLElement, show: () => void): void {
  endSlideWait?.();
  const sidebar = button.closest<HTMLElement>(".VPSidebar");
  // The open drawer has no transform once it is at rest. Its left edge says nothing: under a push it rests off 0.
  if (!narrowQuery?.matches || !sidebar || getComputedStyle(sidebar).transform === "none") {
    show();
    return;
  }
  const onEnd = (event: TransitionEvent): void => {
    if (event.target === sidebar && event.propertyName === "transform") finish(true);
  };
  const finish = (run: boolean): void => {
    sidebar.removeEventListener("transitionend", onEnd);
    clearTimeout(slideTimer);
    endSlideWait = undefined;
    if (run) show();
  };
  endSlideWait = () => finish(false);
  sidebar.addEventListener("transitionend", onEnd);
  // A slide that never reports its end (the transition was cut short) must not leave the button without its name.
  slideTimer = setTimeout(() => finish(true), SLIDE_LIMIT_MS);
}

function onButtonBlur(event: FocusEvent): void {
  endSlideWait?.();
  hideTip(tipOf(event.currentTarget as HTMLElement));
}

// Locate current page: the page's own row is often not in a filtered list, so the filter is emptied first, and a
// list column collapsed to the rail is opened, so there is a row to reveal. When either changed the list, the press
// waits one tick for it to render before it asks the sidebar to locate.
async function onLocate(): Promise<void> {
  // A hover still waiting would open the tooltip over the list a moment later, and an open hover one would stay. A
  // focus tooltip closes on blur once the sidebar focuses the row, and keeps the button named if it does not.
  clearTimeout(tipTimer);
  const tip = locateButton.value ? tipOf(locateButton.value) : null;
  if (tip?.classList.contains("hover")) hideTip(tip);
  // The input is always emptied, a query under the minimum length included. The press waits a tick only when the
  // list was filtered or collapsed, since only then does it re-render.
  const emptied = sidebarFilterQuery.value !== "";
  const opened = !narrowQuery?.matches && explorerCollapsed.value === "on";
  requestFilterClear();
  if (opened) setExplorerCollapsed("off");
  if (emptied || opened) await nextTick();
  requestJumpToCurrent();
}

// A click on Close Explorer slides the drawer away under the pointer, with no pointer event to end a hover. A hover
// still waiting would open the tooltip over the page a moment later, and an open one would stay.
function onClose(): void {
  clearTimeout(tipTimer);
  endSlideWait?.();
  if (closeButton.value) hideTip(tipOf(closeButton.value));
  close();
}

onMounted(() => {
  mounted.value = true;
  narrow.value = Boolean(narrowQuery?.matches);
  narrowQuery?.addEventListener("change", onNarrowChange);
});

onBeforeUnmount(() => {
  narrowQuery?.removeEventListener("change", onNarrowChange);
  clearTimeout(tipTimer);
  endSlideWait?.();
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
          :aria-expanded="explorerView === view.value && !narrow ? explorerCollapsed === 'off' : undefined"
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
        <template v-if="locateShown">
          <button
            ref="locateButton"
            type="button"
            class="explorer-rail-button explorer-rail-locate"
            @click="onLocate"
            @pointerenter="onButtonEnter"
            @pointerleave="onButtonLeave"
            @focus="onButtonFocus"
            @blur="onButtonBlur"
          >
            <span class="glyph explorer-rail-icon glyph-locate" aria-hidden="true" />
            <span class="explorer-rail-label">Locate current page</span>
          </button>
          <div class="explorer-rail-tooltip" popover="hint" role="tooltip" aria-hidden="true" @pointerleave="onTipLeave">
            Locate current page
          </div>
        </template>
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
        <!-- Below 960px, in the toggle's place (explorer-preview.css shows one of the two). -->
        <button
          ref="closeButton"
          type="button"
          class="explorer-rail-button explorer-rail-close"
          aria-controls="VPSidebarNav"
          @click="onClose"
          @pointerenter="onButtonEnter"
          @pointerleave="onButtonLeave"
          @focus="onButtonFocus"
          @blur="onButtonBlur"
        >
          <span class="glyph explorer-rail-icon glyph-clear" aria-hidden="true" />
          <span class="explorer-rail-label">Close Explorer</span>
        </button>
        <div class="explorer-rail-tooltip" popover="hint" role="tooltip" aria-hidden="true" @pointerleave="onTipLeave">
          Close Explorer
        </div>
      </div>
    </nav>
    <!-- Read by a screen reader after Locate current page switches to Packages, never painted. -->
    <span class="explorer-rail-live" role="status" aria-live="polite">{{ jumpToCurrentSwitchNote }}</span>
  </div>
</template>
