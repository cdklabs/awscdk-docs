<script setup lang="ts">
// Navbar symbol filter. Typing narrows the API sidebar in place — the query is
// published into the shared `sidebarFilterQuery` state consumed by ApiSidebar.vue;
// there is no popup. Enter jumps to the best-ranked symbol match from the
// generated symbol index, fetched lazily on first focus, or, when the text is
// one module's name (`aws-s3`), to that module's Overview. Distinct from
// Pagefind full-text search.
import { useData, useRouter, withBase } from "vitepress";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { API_DOCS_ROOT } from "../../../src/site-routes";
import { apiSidebarAsset, loadApiSidebar } from "./api-sidebar";
import { explorerPreview, explorerView } from "./explorer-preview";
import FilterSettings from "./FilterSettings.vue";
import { filterResultStatus, openFilterSettings, showAllHidden } from "./explorer-filter-settings";
import { relatedEnterTarget } from "./related-state";
import { filterHistory, type HistoryNav, stepHistory } from "./filter-history";
import { filterSymbols, type SymbolEntry } from "./filterSymbols";
import { moduleEnterTarget, moduleStems } from "./module-enter";
import { pageHref } from "./page-href";
import { filterClearRequest, isFilterActive, sidebarFilterQuery } from "./sidebar-filter";

const query = ref("");
// The Filter settings decide what the four list views show; the Favorites and API views and the preview-off
// sidebar have none.
// The stored preview and view are read on the client only, so the button waits for mount: the server-rendered
// markup never has it, and hydration matches.
const mounted = ref(false);
onMounted(() => {
  mounted.value = true;
  finePointer.value = window.matchMedia?.("(any-pointer: fine)").matches ?? true;
  historyCount.value = filterHistory.read().length;
  window.addEventListener("pagehide", onPageHide);
});
onBeforeUnmount(() => {
  window.removeEventListener("pagehide", onPageHide);
});

// Filter history: the filters the reader acted on, recalled with Up and Down. A filter is recorded when the reader
// acts on it (Enter opens a match, the box loses focus, the page is hidden), never on a key press or a pause. Any move
// of focus out of the box records, a move to Filter settings included. The count drives the hint and the description;
// both appear only once there is something to recall, and the visible hint only where a fine pointer suggests a
// keyboard with arrow keys.
const historyCount = ref(0);
const finePointer = ref(false);
const historyNav = ref<HistoryNav | undefined>(undefined);
const historyAnnouncement = ref("");
const hasHistory = computed(() => mounted.value && historyCount.value > 0);
const showsHistoryHint = computed(() => hasHistory.value && finePointer.value);
// With the hint at the box's right end, the placeholder shortens to `Filter` so the two share one line.
const placeholder = computed(() => (showsHistoryHint.value ? "Filter" : "Filter navigation…"));

// The hint and the box padding are not controls: a press there focuses the input, and keeps focus in it when it
// already has it, so it is not a loss of focus that records the filter.
function onBoxMousedown(e: MouseEvent) {
  if (e.target === e.currentTarget) {
    e.preventDefault();
    inputEl.value?.focus();
  }
}

function record(text: string) {
  if (isFilterActive(text)) {
    historyCount.value = filterHistory.record(text).length;
  }
}

function onPageHide() {
  record(query.value);
}

// Focus moving between the input and its own clear button stays inside the box: a reader who tabs to `×` to clear
// has not left the filter. Leaving the box from either records the filter.
function onBlur(e: FocusEvent) {
  if (e.relatedTarget instanceof Element && e.relatedTarget.closest(".nav-filter-box")) {
    return;
  }
  record(query.value);
  // The recall snapshot is stale once the filter is recorded: the next Up starts a fresh recall from storage.
  endRecall();
}

function onFocus() {
  void load();
  // Another tab may have added to the shared history.
  historyCount.value = filterHistory.read().length;
}

// Typing, deleting, clearing or leaving the box ends a recall: the next Up starts from the newest entry again.
function endRecall() {
  historyNav.value = undefined;
  historyAnnouncement.value = "";
}

// True when the key was used: a step changed the text, or a recall is under way (Up at the oldest entry stays put).
// Otherwise the browser default runs, so Up on text equal to the only entry still moves the caret.
function recall(direction: "up" | "down"): boolean {
  const active = historyNav.value !== undefined;
  // Read again when a recall starts, so another tab's entries are seen.
  const history = historyNav.value ? [] : filterHistory.read();
  historyCount.value = historyNav.value ? historyCount.value : history.length;
  if (!historyNav.value && history.length === 0) {
    return false;
  }
  const step = stepHistory(history, historyNav.value, query.value, direction);
  if (step) {
    historyNav.value = step.nav;
    historyAnnouncement.value = step.announcement;
    query.value = step.text;
    void nextTick(() => {
      const input = inputEl.value;
      input?.setSelectionRange(input.value.length, input.value.length);
    });
  }
  return step !== undefined || active;
}
const resultStatus = computed(() =>
  showsFilterSettings.value && isFilterActive(query.value) ? filterResultStatus.value : undefined,
);
const showsFilterSettings = computed(
  () =>
    mounted.value &&
    explorerPreview.value === "on" &&
    (explorerView.value === "services" ||
      explorerView.value === "framework" ||
      explorerView.value === "packages" ||
      explorerView.value === "related"),
);
// The Related view lists its own matches in view order, and Enter opens the first of them.
const relatedOpen = computed(
  () => mounted.value && explorerPreview.value === "on" && explorerView.value === "related",
);
const symbols = ref<SymbolEntry[]>([]);
// The page-id stems of every module, read from the sidebar skeleton (`loadApiSidebar` memoizes it, so this costs no
// request when the Explorer has it), for Enter's module rule.
const stems = ref<string[]>([]);
// Set once the skeleton load has settled either way, so the hint never names a symbol that Enter would not open.
const stemsReady = ref(false);
const inputEl = ref<HTMLInputElement | null>(null);
const router = useRouter();
const { theme } = useData();

// Publish into the shared filter state so the API sidebar narrows as the user
// types; a below-minimum query publishes as blank.
watch(query, (value) => {
  sidebarFilterQuery.value = isFilterActive(value) ? value : "";
});

// Single in-flight load of the symbol index, kicked off on first focus. Kept
// as a promise (not a boolean) so the Enter handler can await it: a fast
// typist can press Enter before the fetch resolves. A failed load clears the
// promise so a later focus or Enter retries; when the index is absent,
// Enter opens no symbol (a module's Overview still works).
let loadPromise: Promise<void> | undefined;
function load(): Promise<void> {
  void loadStems();
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const asset = apiSidebarAsset(theme.value.symbolsAsset ?? "");
        const res = asset ? await fetch(withBase(asset)) : undefined;
        if (res?.ok) {
          symbols.value = await res.json();
          return;
        }
      } catch {
        // fall through to retry on the next focus/Enter
      }
      loadPromise = undefined;
    })();
  }
  return loadPromise;
}

// The sidebar skeleton, for the module stems Enter's module rule reads. A failed load clears the promise so a later
// focus or Enter retries; while it is absent, Enter keeps the symbol rule.
let stemsPromise: Promise<void> | undefined;
function loadStems(): Promise<void> {
  if (!stemsPromise) {
    const asset = apiSidebarAsset(theme.value.apiSidebarAsset ?? "");
    stemsPromise = asset
      ? loadApiSidebar(withBase(asset), "skeleton").then(
          (nodes) => {
            stems.value = moduleStems(nodes);
            stemsReady.value = true;
          },
          () => {
            stemsPromise = undefined;
            stemsReady.value = true;
          },
        )
      : Promise.resolve().then(() => {
          stemsReady.value = true;
        });
  }
  return stemsPromise;
}

// Outside the Related view, a text that is one module's name opens its Overview; any other text the best-ranked symbol.
function enterTarget(text: string) {
  if (relatedOpen.value) return relatedEnterTarget.value;
  return moduleEnterTarget(text, stems.value, API_DOCS_ROOT) ?? filterSymbols(symbols.value, text, 1)[0];
}

const best = computed(() =>
  isFilterActive(query.value) && (relatedOpen.value || stemsReady.value) ? enterTarget(query.value) : undefined,
);
// The word after a module's name (`Overview`), kept whole beside the name when the name is cut short.
const bestSuffix = computed(() => (best.value && "suffix" in best.value ? best.value.suffix : undefined));

function clear() {
  query.value = "";
  endRecall();
}

// The Explorer rail's Locate button empties the filter before it locates the page.
watch(filterClearRequest, clear);

// The visible "×" affordance: clearing via the button returns focus to the input
// so the user can type a new query immediately. (Escape needs no refocus.)
function onClear() {
  clear();
  inputEl.value?.focus();
}

// Below 960px the sidebar is a drawer that VitePress closes on navigation, but it stays in the tab order (opacity and
// transform only), so refocusing the input there would land focus on a control the reader cannot see.
function focusInput() {
  if (window.matchMedia?.("(min-width: 960px)").matches === false) {
    return;
  }
  inputEl.value?.focus();
}

// Enter opens the module Overview or the best-ranked symbol for the query as typed
// at press time: capture the query synchronously, await the (possibly still
// in-flight) index and skeleton loads, then pick. If the user kept typing while the index loaded, the captured
// query is stale — drop the navigation rather than jump somewhere wrong.
//
// The jump clears the box and holds focus on the input while the page loads. After navigation, focus returns to the
// input only where the sidebar is a fixed rail (960px and wider), so the next query can be typed straight away. In the
// narrow drawer it stays where VitePress puts it on route change.
async function onEnter() {
  const pressed = query.value;
  if (!isFilterActive(pressed)) {
    return;
  }
  if (!relatedOpen.value) await Promise.all([load(), loadStems()]);
  if (query.value !== pressed) {
    return;
  }
  const target = enterTarget(pressed);
  if (target) {
    record(pressed);
    // Activated from the hint button, the focused element unmounts with the hint: hold focus on the input while the
    // page loads, at any width (the drawer is still open here). Only the refocus after navigation is width-guarded.
    inputEl.value?.focus();
    clear();
    await router.go(pageHref(target.link));
    focusInput();
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    clear();
    return;
  }
  if (e.key === "Enter") {
    e.preventDefault();
    void onEnter();
    return;
  }
  // Plain Up and Down recall the history; with a modifier, or while an IME composes, the browser keeps the key.
  if (
    (e.key === "ArrowUp" || e.key === "ArrowDown") &&
    !e.isComposing &&
    !e.shiftKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey &&
    recall(e.key === "ArrowUp" ? "up" : "down")
  ) {
    e.preventDefault();
  }
}
</script>

<template>
  <div class="nav-filter">
    <div class="nav-filter-row">
      <div class="nav-filter-box" @mousedown="onBoxMousedown">
        <span class="glyph glyph-search nav-filter-icon" aria-hidden="true" />
        <input
          ref="inputEl"
          v-model="query"
          class="nav-filter-input"
          type="text"
          :placeholder="placeholder"
          aria-label="Filter navigation in the sidebar"
          :aria-describedby="hasHistory ? 'nav-filter-history-help' : undefined"
          @focus="onFocus"
          @blur="onBlur"
          @input="endRecall"
          @keydown="onKeydown"
        />
        <!-- The visible hint is hidden from screen readers, so the description says it in words. -->
        <span v-if="hasHistory" id="nav-filter-history-help" class="nav-filter-visually-hidden">Use Up and Down arrows for filter history</span>
        <!-- Each recall, as "<entry>, <n> of <total>": a value that script sets in a focused input is not reliably
             read. Mounted empty, like the result line, so the first announcement is read. -->
        <span class="nav-filter-visually-hidden" aria-live="polite">{{ historyAnnouncement }}</span>
        <!-- The history hint takes the clear button's slot while the box is empty. Not a control: clicks pass
             through to the box, which focuses the input. -->
        <span v-if="showsHistoryHint && query.length === 0" class="nav-filter-history-hint" aria-hidden="true">
          <span class="glyph glyph-history nav-filter-history-glyph" />
          <span>for history</span>
        </span>
        <!-- Rendered only while the input has a value (v-if), so the hidden
             control is never announced or tab-reachable when empty. The press keeps focus in the input, so clearing
             is not a loss of focus and does not record the text the reader gave up. -->
        <button
          v-if="query.length > 0"
          class="nav-filter-clear"
          type="button"
          aria-label="Clear filter"
          @mousedown.prevent
          @click="onClear"
          @blur="onBlur"
        >
          <span class="glyph glyph-clear nav-filter-clear-glyph" aria-hidden="true" />
        </button>
      </div>
      <FilterSettings v-if="showsFilterSettings" />
    </div>
    <!-- The list views' filter result: the rows shown and, as a button that opens the menu, the matches the
         Filter settings hide, then `Show all`, which turns those settings on. Live, so a change of text or
         settings is announced; the region is mounted empty beforehand, since one inserted with its text
         already in it is not reliably read. Busy while chunks still land, so the count is announced once it
         is final. -->
    <p
      v-if="showsFilterSettings"
      class="filter-status-line"
      role="status"
      :aria-busy="resultStatus && !resultStatus.settled ? 'true' : undefined"
    >
      <template v-if="resultStatus">
        <span>{{ resultStatus.shown }} {{ resultStatus.shown === 1 ? "match" : "matches" }}</span>
        <template v-if="resultStatus.hidden > 0">
          <button type="button" class="filter-status-hidden" @click="openFilterSettings(true)">
            {{ resultStatus.hidden }} hidden by settings
          </button>
          <!-- Turns on every setting that hides one of the matches, and no other. The name adds "hidden matches" so it
               differs from the menu's Show all radio. -->
          <button
            type="button"
            class="filter-status-hidden filter-status-show-all"
            aria-label="Show all hidden matches"
            @click="showAllHidden(resultStatus.hiddenFacts, $event)"
          >
            Show all
          </button>
        </template>
      </template>
    </p>
    <div class="nav-filter-status">
      <p class="nav-filter-hint" aria-live="polite">
        <!-- One button, so a pointer does what Enter does. Its name is its visible text. -->
        <button v-if="best" type="button" class="nav-filter-hint-button" @click="onEnter">
          <kbd class="nav-filter-key">Enter</kbd>{{ ' ' }}
          <span>opens</span>{{ ' ' }}
          <span class="nav-filter-best" :title="best.name">{{ best.name }}</span
          ><template v-if="bestSuffix">{{ ' ' }}<span class="nav-filter-best-suffix">{{ bestSuffix }}</span></template>
        </button>
      </p>
      <!-- Withheld while filtering: the row is too narrow for both, and the
           hint describes what Enter does instead. The Explorer's Locate is a rail button. -->
      <slot v-if="!isFilterActive(query)" name="status-actions" />
    </div>
  </div>
</template>

<style scoped>
/* Colors come from VitePress theme variables so light and dark mode are handled
   automatically.

   A 40px box with an 8px radius on a --vp-c-bg-alt fill, a 1px --tb-input-border
   edge at rest that turns brand-colored on hover/focus, an inset magnifier icon,
   and the 13px/500 muted placeholder. */
.nav-filter {
  display: block;
  /* Mounted at the top of the sidebar (sidebar-nav-before slot), above the
     favorites list and the API nav tree it filters. */
  margin: 0;
}

/* The box takes the width the Filter settings button leaves; the row places the settings menu. */
.nav-filter-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
}

.nav-filter-box {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  height: 40px;
  padding: 0 10px 0 12px;
  /* A resting edge in the top-bar search button's own token, so the box shows where it is before it is touched
     (WCAG 1.4.11: 5.16:1 light, 7.48:1 dark on the sidebar fill). Hover and focus recolor this same 1px border,
     so nothing moves between states. */
  border: 1px solid var(--tb-input-border);
  border-radius: 8px;
  background-color: var(--vp-c-bg-alt);
  transition: border-color 0.25s;
}

.nav-filter-box:hover,
.nav-filter-box:focus-within {
  border-color: var(--vp-c-brand-1);
}

/* Below 960px the status line's 44px touch area reaches past its 24px button; the box and the hint paint above
   it, so a tap on either still lands on its own control. */
@media (max-width: 959px) {
  .nav-filter-box,
  .nav-filter-hint-button {
    position: relative;
    z-index: 1;
  }
}

/* Focus gets its own indicator on top of the shared brand border so a keyboard
   user can distinguish focus from hover. Same 2px inset outline the theme's
   other focusable controls use, so it reads as one treatment and costs no
   layout shift. */
.nav-filter-box:focus-within {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: -2px;
}

/* The shared search glyph, tinted with the theme's text colors. Presses pass through to the box, which focuses the
   input. */
.nav-filter-icon {
  pointer-events: none;
  width: 14px;
  height: 14px;
  margin-right: 8px;
  background-color: var(--vp-c-text-2);
  transition: background-color 0.25s;
}

.nav-filter-box:hover .nav-filter-icon,
.nav-filter-box:focus-within .nav-filter-icon {
  background-color: var(--vp-c-text-1);
}

.nav-filter-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--vp-c-text-1);
  font-size: 13px;
  font-weight: 500;
}

.nav-filter-input:focus {
  outline: none;
}

.nav-filter-input::placeholder {
  color: var(--vp-c-text-2);
  transition: color 0.25s;
}

.nav-filter-box:hover .nav-filter-input::placeholder {
  color: var(--vp-c-text-1);
}

.nav-filter-clear {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-left: 6px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--vp-c-text-3);
  cursor: pointer;
  transition: color 0.25s;
}

.nav-filter-clear:hover {
  color: var(--vp-c-text-1);
}

.nav-filter-clear:focus-visible {
  outline: 1px solid var(--vp-c-brand-1);
}

.nav-filter-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  /* 24px: the hint button and the locate control fit inside the row, so nothing overhangs the header. */
  min-height: 24px;
  margin: 2px 0 0;
}

.nav-filter-hint {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 0 9px;
  overflow: hidden;
  color: var(--vp-c-text-3);
  font-size: 12px;
  line-height: 18px;
}

.nav-filter-hint-button {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 24px;
  max-width: 100%;
  min-height: 24px;
  /* 3px each side gives the inset focus ring room that is not the chip's border or the name. */
  padding: 0 3px;
  overflow: hidden;
  color: var(--vp-c-text-2);
  font: inherit;
  line-height: 18px;
  background: none;
  border: 0;
  border-radius: 4px;
  cursor: pointer;
}

.nav-filter-hint-button:hover .nav-filter-best {
  color: var(--vp-c-brand-1);
}

.nav-filter-hint-button:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  /* Inset: the paragraph clips overflow, so an outside ring would lose its top and bottom. */
  outline-offset: -2px;
}

.nav-filter-key {
  flex: none;
  min-width: 24px;
  padding: 0 4px;
  color: var(--vp-c-text-2);
  font-family: inherit;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
  border: 1px solid var(--vp-c-divider);
  border-radius: 4px;
}

.nav-filter-best {
  min-width: 0;
  overflow: hidden;
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-mono);
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The word after a module's name stays whole: it is what tells a module hint from a symbol hint. */
.nav-filter-best-suffix {
  flex: none;
  white-space: nowrap;
}

.nav-filter-clear-glyph {
  width: 14px;
  height: 14px;
}

/* Text-2, the placeholder's color: the words are text, so they need 4.5:1 on the box fill, which text-3 misses. */
.nav-filter-history-hint {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: 6px;
  color: var(--vp-c-text-2);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  pointer-events: none;
}

.nav-filter-history-glyph {
  width: 16px;
  height: 16px;
}

.nav-filter-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
