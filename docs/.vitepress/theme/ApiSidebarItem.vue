<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from "vue";
import type { Ref } from "vue";
import { displayLabel, groupKey, isActiveLink, isUnloadedChunk, type ApiSidebarNode } from "./api-sidebar";
import { pageHref } from "./page-href";
import { isOpenWhileFiltering } from "./sidebar-filter";
import { collapseScrollDelta, isStuck, type StickyHeadings } from "./sidebar-sticky";

interface ApiSidebarContext {
  expanded: Ref<Set<string>>;
  activePath: Ref<string>;
  base: Ref<string>;
  toggle: (key: string) => void;
  /** Fetches a closed group's chunk once its heading has been in view for a moment. */
  watchHeading: (el: Element, key: string) => void;
  unwatchHeading: (el: Element) => void;
  /** True while the in-sidebar symbol filter is active. */
  filtering: Ref<boolean>;
  /** Groups folded during the current filter session; empty outside it. */
  filterCollapsed: Ref<Set<string>>;
  /** Shared display language; label variants flip with it. */
  displayLang: Ref<string>;
  /** Tracks which group heading is pinned under the header block. */
  sticky: StickyHeadings;
  /** The sidebar's scroll container, once mounted. */
  findScrollContainer: () => HTMLElement | null;
  /** True while the Explorer's Services view is showing. */
  servicesView: Ref<boolean>;
  /** True while the Explorer's Framework view is showing. Only the two list views render counts. */
  frameworkView: Ref<boolean>;
  /**
   * Chunk files whose last fetch failed; a fold row kept closed by the filter, and a Framework library heading,
   * say so and offer a retry.
   */
  failedChunks: Ref<Set<string>>;
  /** Fetches the Framework view's chunks again. */
  retryFrameworkChunks: () => void;
  /** A row the filter kept unsearched (its chunk not here) is gone with focus inside it; the root says so. */
  rowPruned: (label: string) => void;
  /** What a fold row the reader asked for a fetch has to say; the root's live line speaks it while filtering. */
  announceFilter: (text: string) => void;
}

const props = defineProps<{
  node: ApiSidebarNode;
  parentKey: string;
  depth: number;
}>();

// Provided by the ApiSidebar root; always present when this renders.
const ctx = inject<ApiSidebarContext>("apiSidebar")!;

// A section still in its chunk file has no items yet but is a group.
const isGroup = computed(
  () => !!props.node.chunk || (Array.isArray(props.node.items) && props.node.items.length > 0),
);
// The number at a row's right edge, in the Services and Framework views only:
// a closed service's construct count from the skeleton (which the API view's
// service rows carry too, and do not show), a part's or kind group's row
// count, a module's type count, `Core`'s type rows. While filtering, a fold
// row's count is its matching rows, so it follows the pruned items rather
// than the skeleton.
const count = computed(() => {
  if (!(ctx.servicesView.value || ctx.frameworkView.value) || props.node.count === undefined) return undefined;
  if (ctx.filtering.value && isGroup.value && !props.node.kindGroup) {
    // A name match keeps a service whose chunk is still in flight; no count until its rows are here.
    return isUnloadedChunk(props.node) ? undefined : props.node.items?.length ?? 0;
  }
  return props.node.count;
});
// A row with a count reads as one name with it: `S3, 16 constructs` (or
// `S3, 5 matches` while filtering), `Others, 12 types`, `aws_s3_assets, 3
// types`, `Core, 329 types`. The name is composed from the row's own content (the visible name,
// then the count with hidden text around it) rather than an `aria-label`: an
// override would have to repeat the visible text exactly, count included, to
// keep label-in-name (WCAG 2.5.3), and the count is itself part of the
// visible text. Part sub-headings are not controls and keep their text.
const countNoun = computed(() => {
  if (count.value === undefined || props.node.part) return undefined;
  if (props.node.kindGroup || props.node.moduleRow) return count.value === 1 ? " type" : " types";
  if (ctx.filtering.value) return count.value === 1 ? " match" : " matches";
  if (props.node.typeCount) return count.value === 1 ? " type" : " types";
  return count.value === 1 ? " construct" : " constructs";
});
const key = computed(() => groupKey(props.parentKey, props.node.text));
// The id a library heading's list is named by (`aria-labelledby`); one per package, so it is unique on the page.
const libraryId = computed(() => (props.node.library ? `api-sidebar-library-${props.node.library}` : undefined));
// A retry from a library heading's failure line. The line goes back to `Loading…` at once, which unmounts the
// focused button, so focus moves to the heading's title (a stable target) right away rather than to the body, and
// back to the new button when the fetch fails again. The title may sit under the sticky header when the failure
// line was scrolled to the top, so the browser scrolls it into view if needed; its `scroll-margin-top` keeps it
// below the header. The button comes back where it was, so that focus keeps the scroll position.
const titleEl = ref<HTMLElement | null>(null);
const retryEl = ref<HTMLElement | null>(null);
const retrying = ref(false);
const libraryFailed = computed(
  () => !!props.node.library && !!props.node.chunk && ctx.failedChunks.value.has(props.node.chunk),
);
function retryLibrary() {
  retrying.value = true;
  ctx.retryFrameworkChunks();
  nextTick(() => titleEl.value?.focus());
}
const libraryState = computed(() => {
  if (!props.node.library) return "none";
  if (!isUnloadedChunk(props.node)) return "loaded";
  return libraryFailed.value ? "failed" : "loading";
});
// The live line stays mounted once the list is here, so a retry the reader asked for is announced when it lands;
// a list that arrived on its own says nothing, and the line is empty and takes no room. The note is written only
// while the library's title (where the retry put focus) still holds focus, and cleared once focus leaves it, so it
// is never left behind to be read later as current news.
const loadedNote = ref("");
watch(
  libraryState,
  (state) => {
    if (state !== "loaded") loadedNote.value = "";
    if (state === "loading" || !retrying.value) return;
    retrying.value = false;
    if (state === "failed") nextTick(() => retryEl.value?.focus({ preventScroll: true }));
    if (state === "loaded" && titleEl.value && titleEl.value === document.activeElement) loadedNote.value = "List loaded.";
  },
);
// While filtering, a fold row whose chunk is not here is closed and a click fetches it. The row carries a line
// under its button for as long as the chunk is missing: `Could not load this list.` whenever the root has the
// chunk in `failedChunks` (it says why the row is closed), `Loading…` while a fetch the reader asked for is in
// flight, and empty (out of sight) while a background fetch runs with no failure noted. The button describes
// itself by the line while it says something. The failure offers `Try again`, which fetches the way a click on the
// row does; the line turns to `Loading…` and the button goes, so focus moves to the row's. The line itself is not
// live: a background failure while the reader types would otherwise be announced once per kept row. Once the
// reader has asked this row for a fetch, the root's live line speaks the same words (one line for the whole
// sidebar, cleared again once focus leaves the row, so browse mode does not find them later), so a click or a
// retry is never silent.
const rowFetching = ref(false);
const rowAsked = ref(false);
const rowChunkFailed = computed(() => !!props.node.chunk && ctx.failedChunks.value.has(props.node.chunk));
const rowLine = computed<"loading" | "failed" | undefined>(() => {
  if (!ctx.filtering.value || !isGroup.value || !isUnloadedChunk(props.node)) return undefined;
  if (rowFetching.value) return "loading";
  return rowChunkFailed.value ? "failed" : undefined;
});
const rowStatusId = computed(() => `api-sidebar-row-status-${key.value.replace(/[^\w-]+/g, "-")}`);
// The retry describes itself by the row's button, which names the row, so several retries never read alike.
const rowButtonId = computed(() => `api-sidebar-row-button-${key.value.replace(/[^\w-]+/g, "-")}`);
watch([() => isUnloadedChunk(props.node), rowChunkFailed, () => ctx.filtering.value], ([unloaded, failed, on]) => {
  if (!unloaded || failed || !on) rowFetching.value = false;
  if ((!unloaded || !on) && rowAsked.value) {
    // The rows came, or the filter ended. A landing is confirmed as the library heading's is (`List loaded.`)
    // while focus is still on the row's button, where the click or the retry put it; the note goes when focus
    // leaves the row, so it is not read later as current news. Otherwise the row has nothing more to say.
    rowAsked.value = false;
    const landed = !unloaded && on && !!itemEl.value?.contains(document.activeElement);
    rowLoadedNote.value = landed;
    ctx.announceFilter(landed ? "List loaded." : "");
  }
});
watch(rowLine, (line) => {
  if (!rowAsked.value || line === undefined) return;
  ctx.announceFilter(line === "loading" ? "Loading…" : "Could not load this list.");
});
// Whether the root's live line holds this row's `List loaded.`. Once focus leaves the row, the row stops speaking:
// whatever it wrote to the root's line (`Loading…`, the failure, `List loaded.`) is cleared, so browse mode does not
// read it later at the top of the sidebar as current news, and a fetch still in flight ends quietly (the row's own
// line shows the outcome). The retry's click moves focus to the row's button through a moment with no focus; that
// moment is not a leave.
const rowLoadedNote = ref(false);
let rowRefocusing = false;
function onRowFocusOut(event: FocusEvent) {
  if (rowRefocusing || itemEl.value?.contains(event.relatedTarget as Node | null)) return;
  if (!rowAsked.value && !rowLoadedNote.value) return;
  rowAsked.value = false;
  rowLoadedNote.value = false;
  ctx.announceFilter("");
}

// The active language's display label: flips in place on a language switch while
// the key, link target, and filter stay on the canonical `node.text`.
const label = computed(() => displayLabel(props.node, ctx.displayLang.value));
// Full canonical FQN for the leaf link's `title`/`aria-label` when the short
// display label is in effect: the visible text drops the owner qualifier
// (`CfnTopic.SubscriptionProperty` -> `SubscriptionProperty`), so hover and
// assistive tech keep the owner-qualified name. Scoped to the short-label case:
// a per-language variant is the entry's name in that language, so overriding its
// accessible name would break label-in-name for voice control.
const canonicalName = computed(() =>
  !isGroup.value && props.node.label !== undefined && label.value === props.node.label
    ? props.node.text
    : undefined,
);
// The level tag is `aria-hidden`, so the level is spelled out here, appended
// after the visible name so label-in-name still holds for voice control
// ("click Bucket" matches; "L2 construct Bucket" would not).
const accessibleName = computed(() => {
  const level = !isGroup.value ? props.node.level : undefined;
  const base = canonicalName.value ?? label.value;
  return level ? `${base} (${level} construct)` : canonicalName.value;
});
// While the symbol filter is active every surviving group starts open so
// matches are reachable, and the reader may fold it for the rest of the filter
// session; those folds live in the root's `filterCollapsed` set. The user's own
// expanded set is left untouched and takes over again the moment the filter
// is cleared. A group whose chunk is not here yet (loading or failed) has no
// rows to show, so it stays closed until they come or a click fetches them.
const open = computed(() =>
  ctx.filtering.value
    ? !isUnloadedChunk(props.node) && isOpenWhileFiltering(ctx.filterCollapsed.value, key.value)
    : ctx.expanded.value.has(key.value),
);
const active = computed(() =>
  isActiveLink(props.node.link, ctx.activePath.value, ctx.base.value),
);
// An open group whose own child list holds the active page link. The
// stylesheet accents this group's nesting guide line, so only the innermost
// group around the current page is marked. A part (Services view) adds a
// heading but no group, so a link inside a part counts for the service row.
const holdsActive = (child: ApiSidebarNode): boolean =>
  !child.section &&
  (child.part
    ? (child.items ?? []).some((row) => isActiveLink(row.link, ctx.activePath.value, ctx.base.value))
    : isActiveLink(child.link, ctx.activePath.value, ctx.base.value));
const activeParent = computed(() => isGroup.value && open.value && (props.node.items ?? []).some(holdsActive));

function retryRow() {
  rowRefocusing = true;
  onToggle();
  nextTick(() => {
    headingEl.value?.focus({ preventScroll: true });
    rowRefocusing = false;
  });
}

function onToggle() {
  // The root decides where the toggle lands: the filter session's fold set
  // while filtering (a fetch instead, for a group still without its rows), the
  // saved expansion state otherwise.
  if (ctx.filtering.value && isUnloadedChunk(props.node)) {
    rowFetching.value = true;
    rowAsked.value = true;
  }
  const group = itemEl.value;
  const heading = group?.firstElementChild;
  // A heading clicked while pinned is far below its natural row. Collapsing
  // shrinks the group to that row, so bring it back under the header block
  // instead of leaving the reader at an unrelated position.
  const wasPinned =
    open.value &&
    !!group &&
    heading instanceof HTMLElement &&
    isStuck(heading.getBoundingClientRect().top, group.getBoundingClientRect().top);
  ctx.toggle(key.value);
  if (!wasPinned) return;
  nextTick(() => {
    const container = ctx.findScrollContainer();
    if (!container || !group) return;
    const header = container.querySelector<HTMLElement>(".sidebar-header");
    const headerBottom = header
      ? header.getBoundingClientRect().bottom
      : container.getBoundingClientRect().top;
    container.scrollTop += collapseScrollDelta(group.getBoundingClientRect().top, headerBottom);
  });
}

// A closed group backed by a chunk file hands its heading to the root, which fetches
// any chunk it still misses once the heading has been in view for a moment.
const headingEl = ref<HTMLElement | null>(null);
const preloadable = computed(
  () => isGroup.value && !open.value && (isUnloadedChunk(props.node) || !!props.node.chunks?.length),
);
watch(
  [headingEl, preloadable, key],
  ([el, eligible, groupKey], previous) => {
    const prevEl = previous?.[0];
    if (prevEl && (prevEl !== el || !eligible)) ctx.unwatchHeading(prevEl);
    if (el && eligible) ctx.watchHeading(el, groupKey);
  },
  { flush: "post", immediate: true },
);

// Eligible to pin under the header: a collapsible group that is not a kind
// group. Only those `<li>`s are handed to the sticky tracker.
const itemEl = ref<HTMLElement | null>(null);
const sticky = computed(() => isGroup.value && !props.node.kindGroup);
watch(
  [itemEl, sticky],
  ([el, eligible], [prevEl]) => {
    if (prevEl && prevEl !== el) ctx.sticky.unregister(prevEl);
    if (!el) return;
    if (eligible) ctx.sticky.register(el);
    else ctx.sticky.unregister(el);
  },
  { flush: "post" },
);
onBeforeUnmount(() => {
  if (headingEl.value) ctx.unwatchHeading(headingEl.value);
  if (itemEl.value) ctx.sticky.unregister(itemEl.value);
  // A row that goes mid-fetch (its rows came and none matched, with focus elsewhere) must not leave its `Loading…`
  // in the root's line; the pruned-row note below, if any, is shown ahead of the announcement anyway.
  if (rowAsked.value || rowLoadedNote.value) ctx.announceFilter("");
  // A row kept unsearched while filtering goes when its rows come and none match: focus was inside it (a click, the
  // retry, or a Tab onto the closed row while a background fetch ran), so the root says so and puts focus back on
  // the filter. The row's node is the one last rendered, so it is still the unloaded one; any other item that goes
  // with focus inside it is left alone.
  if (ctx.filtering.value && isUnloadedChunk(props.node) && itemEl.value?.contains(document.activeElement)) {
    ctx.rowPruned(label.value);
  }
});
</script>

<template>
  <!-- Fixed structural section: a non-collapsible heading whose children are
       always visible. Not a button: there is nothing to toggle. -->
  <li
    v-if="node.section"
    class="api-sidebar-item api-sidebar-section"
    :style="{ '--api-sidebar-depth': depth }"
  >
    <p class="api-sidebar-section-title">{{ label }}</p>
    <ul class="api-sidebar-list">
      <ApiSidebarItem
        v-for="child in node.items"
        :key="child.text + (child.link || '')"
        :node="child"
        :parent-key="key"
        :depth="depth + 1"
      />
    </ul>
  </li>
  <!-- A library heading of the Framework view (AWS CDK Library, Constructs
       library): not a control, over a list named by it. The package id sits
       under the name on its own line. Its rows are one level in. While the
       library's own chunk (`aws-cdk-lib`, `constructs`) is still in flight the
       heading shows the sidebar's loading line rather than an empty list; once
       its fetch has failed, a failure line with a retry, since the heading
       itself is no control that would fetch again. The line is live and stays
       mounted with the list, so a retry the reader asked for is announced when
       the list lands while the library's title still holds focus. -->
  <li
    v-else-if="node.library"
    class="api-sidebar-item api-sidebar-library"
    :style="{ '--api-sidebar-depth': depth }"
    :data-library="node.library"
  >
    <p ref="titleEl" :id="libraryId" class="api-sidebar-library-title" tabindex="-1" @focusout="loadedNote = ''">
      <span class="api-sidebar-library-name">{{ label }}</span>
      <span class="api-sidebar-library-id">{{ node.library }}</span>
    </p>
    <p
      class="api-sidebar-status"
      :class="{ 'api-sidebar-status-quiet': libraryState === 'loaded' }"
      role="status"
    >
      <template v-if="libraryState === 'failed'"
        >Could not load this list.
        <button ref="retryEl" type="button" class="api-sidebar-retry" :aria-describedby="libraryId" @click="retryLibrary">
          Try again
        </button></template
      >
      <template v-else-if="libraryState === 'loading'">Loading…</template>
      <template v-else>{{ loadedNote }}</template>
    </p>
    <ul v-if="libraryState === 'loaded'" class="api-sidebar-list" :aria-labelledby="libraryId">
      <ApiSidebarItem
        v-for="child in node.items"
        :key="child.text + (child.link || '')"
        :node="child"
        :parent-key="key"
        :depth="depth + 1"
      />
    </ul>
  </li>
  <!-- A part of an open service in the Services view (Modules, Constructs,
       Types), or a group of Core in the Framework view: a sub-heading that is
       not a control, over a list named by it.
       Its rows sit at the part's own depth, under the service's row, so the
       part adds a heading but no indent. -->
  <li
    v-else-if="node.part"
    class="api-sidebar-item api-sidebar-part"
    :style="{ '--api-sidebar-depth': depth }"
    :data-part="node.text"
  >
    <p class="api-sidebar-part-title">
      <span class="api-sidebar-part-name">{{ label }}</span>
      <span v-if="count !== undefined" class="api-sidebar-count">{{ count }}</span>
    </p>
    <ul class="api-sidebar-list" :aria-label="label">
      <ApiSidebarItem
        v-for="child in node.items"
        :key="child.text + (child.link || '')"
        :node="child"
        :parent-key="key"
        :depth="depth"
      />
    </ul>
  </li>
  <li v-else ref="itemEl" class="api-sidebar-item" :style="{ '--api-sidebar-depth': depth }" :data-depth="depth" :data-kind-group="node.kindGroup ? '' : undefined" :data-active-parent="activeParent ? '' : undefined" @focusout="onRowFocusOut">
    <button
      v-if="isGroup"
      ref="headingEl"
      :id="rowButtonId"
      type="button"
      class="api-sidebar-group"
      :aria-expanded="open"
      :aria-describedby="rowLine ? rowStatusId : undefined"
      @click="onToggle"
    >
      <span class="api-sidebar-caret" :class="{ open }" aria-hidden="true">›</span>
      <!-- The row's name and count are flex items, which the name computation separates with a space, so the
           hidden comma ends the name span and the hidden noun ends the count: `S3, 16 constructs`. A Framework
           module row's second line (its module id) is a block inside the name span, so the button stays one flex
           line and the nesting guide runs its full height; the id is part of the name, since several labels share
           no word with their id (`Testing` over `assertions`): `Testing, assertions, 10 types`. -->
      <span class="api-sidebar-text"
        >{{ label }}<span v-if="countNoun !== undefined || node.subtext" class="api-sidebar-hidden">,</span
        ><span v-if="node.subtext" class="api-sidebar-subtext"
          >{{ node.subtext }}<span v-if="countNoun !== undefined" class="api-sidebar-hidden">,</span></span
        ></span
      >
      <span v-if="countNoun !== undefined" class="api-sidebar-count"
        >{{ count }}<span class="api-sidebar-hidden">{{ countNoun }}</span></span
      >
    </button>
    <a
      v-else
      class="api-sidebar-link"
      :class="{ active, 'api-sidebar-module': node.moduleRow }"
      :href="pageHref(node.link || '')"
      :title="canonicalName"
      :aria-label="accessibleName"
      :aria-current="active ? 'page' : undefined"
    >
      <!-- Construct level tag. Visually subordinate to the name and hidden from
           assistive tech, which gets the level from the link's aria-label. The
           glyph is drawn by the stylesheet from `data-level` rather than as DOM
           text, so the link's visible text stays the name alone. Only leveled
           constructs render it. -->
      <span v-if="node.level" class="api-sidebar-level" aria-hidden="true" :data-level="node.level"></span
      ><span class="api-sidebar-name"
        >{{ label }}<span v-if="countNoun !== undefined" class="api-sidebar-hidden">,</span></span
      ><span v-if="countNoun !== undefined" class="api-sidebar-count"
        >{{ count }}<span class="api-sidebar-hidden">{{ countNoun }}</span></span
      ></a
    >

    <template v-if="ctx.filtering.value && isGroup && isUnloadedChunk(node)">
      <p :id="rowStatusId" class="api-sidebar-status api-sidebar-row-status" :class="{ 'api-sidebar-status-quiet': !rowLine }">
        <template v-if="rowLine === 'loading'">Loading…</template>
        <template v-else-if="rowLine === 'failed'"
          >Could not load this list.
          <button type="button" class="api-sidebar-retry" :aria-describedby="rowButtonId" @click="retryRow">
            Try again
          </button></template
        >
      </p>
    </template>
    <!-- Collapsed subtrees are not rendered. `v-show` would create every
         descendant and only set `display: none`, putting the whole ~96,500-node
         symbol tree in the DOM of every API page. Unmounting is safe because a
         child holds no state of its own: expansion lives in the root's shared
         `expanded` key set (and, while filtering, its `filterCollapsed` set), and
         `syncActive` derives the active page's ancestors
         from the tree data rather than the DOM. -->
    <ul v-if="isGroup && open" class="api-sidebar-list">
      <ApiSidebarItem
        v-for="child in node.items"
        :key="child.text + (child.link || '')"
        :node="child"
        :parent-key="key"
        :depth="depth + 1"
      />
    </ul>
  </li>
</template>
