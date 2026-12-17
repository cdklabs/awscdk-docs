<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from "vue";
import type { Ref } from "vue";
import {
  displayLabel,
  groupKey,
  groupModulesPart,
  headingFoldKey,
  isActiveLink,
  isUnloadedChunk,
  linkRowCount,
  rootKeyOf,
  type ApiSidebarNode,
} from "./api-sidebar";
import { markWords } from "./explorer-filter-results";
import { pageHref } from "./page-href";
import { isOpenWhileFiltering } from "./sidebar-filter";
import { collapseScrollDelta, isStuck, packageTitleHeight, type StickyHeadings } from "./sidebar-sticky";

interface ApiSidebarContext {
  expanded: Ref<Set<string>>;
  activePath: Ref<string>;
  base: Ref<string>;
  toggle: (key: string, startsClosed?: boolean) => void;
  /** While filtering, keeps a group open for the rest of the filter session unless the reader chose its state. */
  keepOpen: (key: string) => void;
  /** Unfolds a folded heading (its fold key) for this session; the stored fold is left as it is. */
  unfoldHeading: (foldKey: string) => void;
  /** Fetches a closed group's chunk once its heading has been in view for a moment. */
  watchHeading: (el: Element, key: string) => void;
  unwatchHeading: (el: Element) => void;
  /** True while the in-sidebar symbol filter is active. */
  filtering: Ref<boolean>;
  /** While a list view filters, the words its rows and groups mark (`<mark>`); empty otherwise. */
  markWords: Ref<string[]>;
  /** Groups the reader folded or opened during the current filter session; empty outside it. */
  filterCollapsed: Ref<Set<string>>;
  /** Shared display language; label variants flip with it. */
  displayLang: Ref<string>;
  /** Tracks which group heading is pinned under the header block. */
  sticky: StickyHeadings;
  /** The sidebar's scroll container, once mounted. */
  findScrollContainer: () => HTMLElement | null;
  /** True while the Explorer's Services view is showing. */
  servicesView: Ref<boolean>;
  /** True while the Explorer's Framework view is showing. */
  frameworkView: Ref<boolean>;
  /** True while the Explorer's Packages view is showing. */
  packagesView: Ref<boolean>;
  /** True while the Explorer's Related view is showing. Only the four list views render counts. */
  relatedView: Ref<boolean>;
  /**
   * Chunk files whose last fetch failed; a fold row kept closed by the filter, a library heading of the Framework
   * view, a package heading of the Packages view waiting for its own rows, or an open Packages module row says so
   * and offers a retry.
   */
  failedChunks: Ref<Set<string>>;
  /** Fetches the Framework view's chunks again. */
  retryFrameworkChunks: () => void;
  /**
   * Fetches one chunk again, clearing its failure first: a package heading's own rows, or an open module row (its
   * `Try again`, or a reopen after a failure).
   */
  retryChunk: (name: string) => void;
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

// A section still in its chunk file has no items yet but is a group. A module row of the Packages view is a group
// whatever its chunk holds, so it never turns from a button into a link while focused.
const isGroup = computed(
  () =>
    !!props.node.packageModule ||
    !!props.node.chunk ||
    (Array.isArray(props.node.items) && props.node.items.length > 0),
);
// The number at a row's right edge, in the Services, Framework and Packages
// views only: a service's construct and type rows from the skeleton (which the
// preview-off tree's service rows carry too, and do not show), a part's or kind group's
// row count, a module's type count, `Core`'s type rows, a package's or a package
// module's construct and type rows. While filtering, a fold row's count is its
// matching rows, so it follows the pruned items rather than the skeleton; in the
// Packages view those are every listed row, an Overview and a `Type index` row
// included, so the count equals what is listed under it.
const count = computed(() => {
  const listView =
    ctx.servicesView.value || ctx.frameworkView.value || ctx.packagesView.value || ctx.relatedView.value;
  if (!listView || props.node.count === undefined) return undefined;
  // A fold row of the Related view: the view counts its type rows itself, the matches while filtering.
  if (props.node.key !== undefined) return props.node.count;
  if (ctx.filtering.value && (props.node.packageHeading || props.node.packageModule)) {
    // No count until every row it would count is here, as for a service still in flight. The matches are every
    // listed row, an Overview included, so `N matches` equals what is listed under it.
    if (isUnloadedChunk(props.node) || props.node.rowsPending) return undefined;
    return linkRowCount(props.node.items ?? []);
  }
  if (ctx.filtering.value && isGroup.value && !props.node.kindGroup) {
    // A service, part or resource fold of the Services results counts the matching rows under it, at any depth.
    const servicesResult = props.node.part || props.node.resourceFold || props.node.items?.some((child) => child.part);
    if (servicesResult) return props.node.count;
    // A name match keeps a service whose chunk is still in flight; no count until its rows are here.
    return isUnloadedChunk(props.node) ? undefined : props.node.items?.length ?? 0;
  }
  return props.node.count;
});
// A row with a count reads as one name with it: `S3, 88 constructs and types` (or
// `S3, 5 matches` while filtering), `Structs, 12 types`, `aws_s3_assets, 3
// types`, `Core, 329 types`. The name is composed from the row's own content (the visible name,
// then the count with hidden text around it) rather than an `aria-label`: an
// override would have to repeat the visible text exactly, count included, to
// keep label-in-name (WCAG 2.5.3), and the count is itself part of the
// visible text. Part sub-headings name their count with `partNoun`.
const countNoun = computed(() => {
  if (count.value === undefined || props.node.part) return undefined;
  if (props.node.key !== undefined && ctx.filtering.value) return count.value === 1 ? " match" : " matches";
  if (props.node.kindGroup || props.node.moduleRow) return count.value === 1 ? " type" : " types";
  if (ctx.filtering.value) return count.value === 1 ? " match" : " matches";
  if (props.node.serviceRow) return count.value === 1 ? " construct or type" : " constructs and types";
  if (props.node.typeCount || props.node.packageHeading) return count.value === 1 ? " type" : " types";
  return count.value === 1 ? " construct" : " constructs";
});
const key = computed(() => props.node.key ?? groupKey(props.parentKey, props.node.text));
// The id a library or package heading's list is named by (`aria-labelledby`); one per package, so it is unique on
// the page.
const libraryId = computed(() => {
  if (props.node.library) return `api-sidebar-library-${props.node.library}`;
  return props.node.packageHeading ? `api-sidebar-package-${props.node.text}` : undefined;
});
// A retry from a library heading's failure line. The line goes back to `Loading…` at once, which unmounts the
// focused button, so focus moves to the heading's fold button (`headingControl`, a stable target) right away rather
// than to the body, and back to the new retry button when the fetch fails again. The fold button may sit under the
// sticky header when the failure line was scrolled to the top, so the browser scrolls it into view if needed; its
// `scroll-margin-top` keeps it below the header. The retry button comes back where it was, so that focus keeps the
// scroll position.
const titleEl = ref<HTMLElement | null>(null);
// A package heading's fold button: a retry puts focus on it. The sticky `<h2>` stays `titleEl`, since its size and
// pinned state are measured.
const packageToggleEl = ref<HTMLElement | null>(null);
// Where a retry puts focus: the heading's fold button.
const headingControl = () => (props.node.packageHeading ? packageToggleEl.value : titleEl.value);
const retryEl = ref<HTMLElement | null>(null);
const retrying = ref(false);
// The chunk a heading's rows wait for: a library's own chunk, or the chunk of a package's own rows.
const waitingChunk = computed(() => {
  if (props.node.library) return isUnloadedChunk(props.node) ? props.node.chunk : undefined;
  return props.node.packageHeading ? props.node.ownChunk : undefined;
});
const libraryFailed = computed(() => !!waitingChunk.value && ctx.failedChunks.value.has(waitingChunk.value));
function retryLibrary() {
  retrying.value = true;
  // A retry unfolds a folded heading for this session, so `List loaded.` speaks of a list the reader can reach
  // (the stored fold is left as it is).
  if (!headingOpen.value) ctx.unfoldHeading(headingKey.value);
  if (props.node.library) ctx.retryFrameworkChunks();
  else if (waitingChunk.value) ctx.retryChunk(waitingChunk.value);
  nextTick(() => headingControl()?.focus());
}
const libraryState = computed(() => {
  if (!props.node.library && !props.node.packageHeading) return "none";
  if (!waitingChunk.value) return "loaded";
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
    // Rows that land while focus is on Try again take the button away; focus goes to the heading's fold button.
    if (state !== "failed" && retryEl.value && retryEl.value === document.activeElement) {
      nextTick(() => headingControl()?.focus());
    }
    if (state !== "loaded") loadedNote.value = "";
    if (state === "loading" || !retrying.value) return;
    retrying.value = false;
    if (state === "failed") nextTick(() => retryEl.value?.focus({ preventScroll: true }));
    const control = headingControl();
    if (state === "loaded" && control && control === document.activeElement) loadedNote.value = "List loaded.";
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
  // Rows that land, or a failure that clears, while focus is on the row's line (its Try again) take that line away,
  // so focus goes to the row's button instead of falling to the page.
  if ((!unloaded || !failed) && document.getElementById(rowStatusId.value)?.contains(document.activeElement)) {
    rowRefocusing = true;
    nextTick(() => {
      headingEl.value?.focus({ preventScroll: true });
      rowRefocusing = false;
    });
  }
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
// line shows the outcome). The retry's click, and rows or a cleared failure that take the retry away, move focus to the
// row's button through a moment with no focus; that moment is not a leave.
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
// The shown name in pieces, the matched words marked while a list view filters.
const marked = computed(() =>
  ctx.markWords.value.length > 0 && !(props.node.kindGroup && ctx.servicesView.value)
    ? markWords(label.value, ctx.markWords.value)
    : [{ text: label.value, mark: false }],
);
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
// The list views tag a row the filter settings concern: `Filtered out` on the current page's row they would hide,
// else `Deprecated` or `Preview`. The tag is hidden from assistive tech and its word ends the accessible name.
const rowTag = computed(() => {
  const listView =
    ctx.servicesView.value || ctx.frameworkView.value || ctx.packagesView.value || ctx.relatedView.value;
  if (isGroup.value || !listView) return undefined;
  if (props.node.filteredOut) return "Filtered out";
  if (props.node.stability === "deprecated") return "Deprecated";
  if (props.node.stability === "experimental") return "Preview";
  return undefined;
});
const accessibleName = computed(() => {
  const level = !isGroup.value ? props.node.level : undefined;
  const base = canonicalName.value ?? label.value;
  const named = level ? `${base} (${level} construct)` : canonicalName.value;
  if (!rowTag.value) return named;
  return `${named ?? base}, ${rowTag.value.toLowerCase()}`;
});
// While the symbol filter is active every surviving group starts open so matches are reachable, except a Services
// fold row or kind group with more than 12 matches, which starts closed unless it holds the current page (and then
// stays open after the reader leaves that page). The reader may flip any of them for the rest of the filter
// session; those choices live in the root's `filterCollapsed` set. The user's own expanded set is left untouched and
// takes over again the moment the filter is cleared. A group whose chunk is not here yet (loading or failed) has no
// rows to show, so it stays closed until they come or a click fetches them.
// Only a fold that starts closed asks, so other rows do not walk their subtree on every page change.
const holdsPage = computed(() => !!props.node.startsClosed && holdsActiveOutsideParts(props.node.items ?? []));
const startsClosed = computed(() => !!props.node.startsClosed && !holdsPage.value);
const open = computed(() =>
  ctx.filtering.value
    ? !isUnloadedChunk(props.node) &&
      isOpenWhileFiltering(ctx.filterCollapsed.value, key.value, startsClosed.value)
    : ctx.expanded.value.has(key.value),
);
const active = computed(() =>
  isActiveLink(props.node.link, ctx.activePath.value, ctx.base.value),
);
// A heading of a list view (a part, a library or a package heading) is a fold control too. It starts open: the
// expansion state (or, while filtering, the filter session's fold set) holds its fold key while it is folded.
const headingKey = computed(() => headingFoldKey(key.value));
const headingOpen = computed(() =>
  ctx.filtering.value
    ? isOpenWhileFiltering(ctx.filterCollapsed.value, headingKey.value)
    : !ctx.expanded.value.has(headingKey.value),
);
function onHeadingToggle() {
  // A package heading folded while pinned is far below its natural place. Folding shrinks the package to its
  // heading, so bring that heading back under the header block, as a pinned fold row does.
  const group = packageEl.value;
  const title = titleEl.value;
  const wasPinned =
    !!props.node.packageHeading &&
    headingOpen.value &&
    !!group &&
    !!title &&
    isStuck(title.getBoundingClientRect().top, group.getBoundingClientRect().top);
  ctx.toggle(headingKey.value);
  if (!wasPinned) return;
  nextTick(() => {
    const container = ctx.findScrollContainer();
    if (!container || !group) return;
    const header = container.querySelector<HTMLElement>(".sidebar-header");
    const headerBottom = header ? header.getBoundingClientRect().bottom : container.getBoundingClientRect().top;
    container.scrollTop += collapseScrollDelta(group.getBoundingClientRect().top, headerBottom);
  });
}
// Whether the current page's row is under these rows with no other part in between.
const holdsActiveOutsideParts = (items: readonly ApiSidebarNode[]): boolean =>
  items.some((child) =>
    child.part
      ? false
      : child.items?.length
        ? holdsActiveOutsideParts(child.items)
        : isActiveLink(child.link, ctx.activePath.value, ctx.base.value),
  );
// The innermost part around the current page: the stylesheet draws its heading in the accent color.
const partHoldsActive = computed(() => !!props.node.part && holdsActiveOutsideParts(props.node.items ?? []));
// The reader moves to a page outside a fold that only the page held open: it stays open for the filter session, so
// the rows do not move under the click. A query edit that drops the page's row leaves the fold to its start state.
watch([holdsPage, () => ctx.activePath.value], ([holds, path], [held, before]) => {
  if (ctx.filtering.value && props.node.startsClosed && held && !holds && path !== before) ctx.keepOpen(key.value);
});
// A part's count is part of its button's name, as a fold row's is: `Constructs, 40 constructs`.
const partNoun = computed(() => {
  if (count.value === undefined) return undefined;
  const one = count.value === 1;
  // While the Services view filters, a part counts every matching row under it, types in its folds included.
  if (ctx.filtering.value && ctx.servicesView.value) return one ? " match" : " matches";
  if (props.node.items?.some((child) => child.resourceFold)) return one ? " resource" : " resources";
  if (props.node.text === "Modules") return one ? " module" : " modules";
  // A part of only construct rows, such as a Framework Core group, counts constructs like the Constructs part.
  const allConstructs =
    props.node.text === "Constructs" || (!!props.node.items?.length && props.node.items.every((row) => row.level));
  if (allConstructs) return one ? " construct" : " constructs";
  return one ? " type" : " types";
});
// An open group or part whose own child list holds the active page link. The
// stylesheet accents its nesting guide line, so only the innermost group or
// part around the current page is marked.
const holdsActive = (child: ApiSidebarNode): boolean =>
  !child.section && !child.part && isActiveLink(child.link, ctx.activePath.value, ctx.base.value);
const activeParent = computed(() =>
  props.node.part
    ? headingOpen.value && (props.node.items ?? []).some(holdsActive)
    : isGroup.value && open.value && (props.node.items ?? []).some(holdsActive),
);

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
  // Reopening a module row whose chunk failed is a new attempt: its line starts at `Loading…` again, so a repeat
  // failure is a change the live line announces, and focus stays on the row (only `Try again` moves it).
  if (props.node.packageModule && !open.value) {
    moduleRetrying.value = false;
    if (props.node.chunk && ctx.failedChunks.value.has(props.node.chunk)) ctx.retryChunk(props.node.chunk);
  }
  ctx.toggle(key.value, startsClosed.value);
  if (!wasPinned) return;
  nextTick(() => {
    const container = ctx.findScrollContainer();
    if (!container || !group) return;
    const header = container.querySelector<HTMLElement>(".sidebar-header");
    const headerBottom = header
      ? header.getBoundingClientRect().bottom
      : container.getBoundingClientRect().top;
    // A module row of the Packages view lands under its pinned package heading rather than behind it.
    const bandBottom = headerBottom + packageTitleHeight(group);
    container.scrollTop += collapseScrollDelta(group.getBoundingClientRect().top, bandBottom);
  });
}

// A closed group backed by a chunk file hands its heading to the root, which fetches
// any chunk it still misses once the heading has been in view for a moment.
const headingEl = ref<HTMLElement | null>(null);
// A module row of the Packages view is not preloaded: a list of hundreds of closed module rows would fetch every
// chunk the reader scrolls past, so its chunk is fetched when the row is opened.
const preloadable = computed(
  () =>
    isGroup.value &&
    !open.value &&
    !props.node.packageModule &&
    (isUnloadedChunk(props.node) || !!props.node.chunks?.length),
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

// An open module row of the Packages view waits for its chunk with a loading
// line, or a failure line and a retry. The retry unmounts with the line, so
// focus moves to the row's own button, and back to the new retry if the
// fetch fails again.
const moduleRetryEl = ref<HTMLElement | null>(null);
// The id of a module row's own button, by package id and module id (the package id is the first segment of the
// row's key). The row's `Try again` is described by it, so each retry says which list it fetches.
// A row under a group shows only the id after the first dot, so its whole module id (`moduleName`) names it: a
// child `aws_sns` of `interfaces` and the `aws_sns` row beside the group have different ids.
const moduleIdPrefix = computed(() => `api-sidebar-module-${rootKeyOf(props.parentKey)}-`);
const moduleRowId = computed(() =>
  props.node.packageModule ? `${moduleIdPrefix.value}${props.node.moduleName ?? props.node.text}` : undefined,
);
// What a module row's `Try again` is described by. A row under a group reads only the id after the first dot
// (`mixins` under `aws_lambda` and under `aws_s3` alike), so its retry names the group row first, then its own.
const moduleRetryDescribedBy = computed(() => {
  const name = props.node.moduleName;
  if (name === undefined) return moduleRowId.value;
  return `${moduleIdPrefix.value}${name.slice(0, name.indexOf("."))} ${moduleRowId.value}`;
});
// A row's button id: a Packages module row's names its package and module, any other row's its key.
const buttonId = computed(() => moduleRowId.value ?? rowButtonId.value);
const moduleRetrying = ref(false);
// `List loaded.` once a retry the reader asked for lands while the row's button holds focus; cleared on focusout.
const moduleLoadedNote = ref("");
const moduleWaiting = computed(() => !!props.node.packageModule && open.value && isUnloadedChunk(props.node));
const moduleFailed = computed(
  () => moduleWaiting.value && !!props.node.chunk && ctx.failedChunks.value.has(props.node.chunk),
);
// Whether the row's list is rendered: an open group's, unless it is a module row with nothing to list yet.
const listShown = computed(
  () => isGroup.value && open.value && (!!props.node.items?.length || !moduleWaiting.value),
);
// A module row lists its own rows (its Overview, Constructs and Types) and, when it is a group row, the `Modules`
// part of the modules under it. The two are separate lists with the row's line between them, so the line always
// follows the row's own rows and precedes the modules under it: an Overview the skeleton gave the row keeps its
// place, the rows of the chunk land above the line's place, and a failure reads as the row's own and not as that
// of the last module listed. A row that is no group has one list, with the line after it.
const underPart = computed(() => groupModulesPart(props.node));
const ownItems = computed(() => (underPart.value ? props.node.items!.slice(0, -1) : (props.node.items ?? [])));
// When a group row's own rows land, they are inserted above its `Modules` part. If keyboard focus is on a row
// after the line inside this row (a module under the group), the sidebar scrolls by what was inserted, so the
// focused row stays where it is on screen, as under a package heading whose own rows land.
const moduleStatusEl = ref<HTMLElement | null>(null);
watch(
  moduleWaiting,
  (waiting, was) => {
    if (!was || waiting || !underPart.value || !itemEl.value) return;
    // The line is still mounted here (`flush: "pre"`), so it anchors what counts as after it.
    const focused = document.activeElement;
    const line = moduleStatusEl.value;
    if (!(focused instanceof HTMLElement) || !line || !itemEl.value.contains(focused)) return;
    if (!(line.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
    const before = focused.getBoundingClientRect().top;
    nextTick(() => {
      const container = ctx.findScrollContainer();
      if (!container || !focused.isConnected) return;
      container.scrollTop += focused.getBoundingClientRect().top - before;
    });
  },
  { flush: "pre" },
);
function retryModule() {
  if (!props.node.chunk) return;
  moduleRetrying.value = true;
  ctx.retryChunk(props.node.chunk);
  nextTick(() => headingEl.value?.focus());
}
watch(moduleFailed, (failed) => {
  // Rows that land while focus is on Try again take the button away; focus goes to the row's button.
  if (!failed && moduleRetryEl.value && moduleRetryEl.value === document.activeElement) {
    nextTick(() => headingEl.value?.focus({ preventScroll: true }));
  }
  if (!moduleRetrying.value) return;
  if (failed) nextTick(() => moduleRetryEl.value?.focus({ preventScroll: true }));
});
watch(moduleWaiting, (waiting) => {
  if (waiting) {
    moduleLoadedNote.value = "";
    return;
  }
  if (!moduleRetrying.value) return;
  moduleRetrying.value = false;
  if (open.value && headingEl.value === document.activeElement) moduleLoadedNote.value = "List loaded.";
});

// Eligible to pin under the header: a collapsible group that is not a kind
// group. Only those `<li>`s are handed to the sticky tracker. A closed module
// row of the Packages view never pins (there are hundreds of them), so it is
// handed over only while open. A module row under a group row never pins: the
// group row above it does, so the pinned band stays the package heading and one row.
const itemEl = ref<HTMLElement | null>(null);
const nestedModule = computed(() => !!props.node.packageModule && props.node.moduleName !== undefined);
const sticky = computed(
  () =>
    isGroup.value &&
    !props.node.kindGroup &&
    !nestedModule.value &&
    (!props.node.packageModule || open.value),
);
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

// A package heading of the Packages view. Its own rows (Overview, constructs, types) come with the chunk of the
// package's own module; until it is here a loading line holds their place, and that line, rather than the pinned
// heading, is what hands the chunk to the root once in view, so a package whose own rows the reader has scrolled
// past fetches nothing. The `<li>` takes part in the pinned band like a fold row, so the tracker counts the
// heading's height; that height is also the offset an open module row pins at, below the heading.
const packageEl = ref<HTMLElement | null>(null);
const ownStatusEl = ref<HTMLElement | null>(null);
const packageHeadingHeight = ref<number | undefined>(undefined);
let packageResize: ResizeObserver | undefined;
watch(
  [ownStatusEl, () => (libraryState.value === "loading" && props.node.packageHeading ? key.value : undefined)],
  ([el, groupKey], previous) => {
    const prevEl = previous?.[0];
    if (prevEl && (prevEl !== el || groupKey === undefined)) ctx.unwatchHeading(prevEl);
    if (el && groupKey !== undefined) ctx.watchHeading(el, groupKey);
  },
  { flush: "post", immediate: true },
);
watch(
  [packageEl, titleEl],
  ([el, title], previous) => {
    const prevEl = previous?.[0];
    if (prevEl && prevEl !== el) ctx.sticky.unregister(prevEl);
    packageResize?.disconnect();
    packageResize = undefined;
    if (!el || !title || !props.node.packageHeading) return;
    ctx.sticky.register(el);
    if (typeof ResizeObserver === "undefined") return;
    packageResize = new ResizeObserver(() => {
      packageHeadingHeight.value = title.getBoundingClientRect().height;
    });
    packageResize.observe(title);
  },
  { flush: "post", immediate: true },
);
// When a package's own rows land, they take the loading line's place above the module rows. If keyboard focus is on a
// row after the line in the package (a reader who tabbed past it, with or without the filter), the sidebar scrolls by
// what was inserted, so the focused row stays where it is on screen. Otherwise the rows appear in place of the line,
// as any list that loads does.
watch(
  () => props.node.ownChunk,
  (now, previous) => {
    if (!previous || now || !packageEl.value) return;
    // Anchored on the loading line, which is still mounted here (`flush: "pre"`): any focused row after it in the
    // package, in the full list or the filtered one (which has no `Modules` part), is pushed down by the insert.
    const focused = document.activeElement;
    const line = ownStatusEl.value;
    if (!(focused instanceof HTMLElement) || !line || !packageEl.value.contains(focused)) return;
    if (!(line.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
    const before = focused.getBoundingClientRect().top;
    nextTick(() => {
      const container = ctx.findScrollContainer();
      if (!container || !focused.isConnected) return;
      container.scrollTop += focused.getBoundingClientRect().top - before;
    });
  },
  { flush: "pre" },
);
const packageStyle = computed(() => ({
  "--api-sidebar-depth": props.depth,
  ...(packageHeadingHeight.value !== undefined
    ? { "--api-sidebar-package-heading": `${packageHeadingHeight.value}px` }
    : {}),
}));
onBeforeUnmount(() => {
  if (headingEl.value) ctx.unwatchHeading(headingEl.value);
  if (ownStatusEl.value) ctx.unwatchHeading(ownStatusEl.value);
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
  if (packageEl.value) ctx.sticky.unregister(packageEl.value);
  packageResize?.disconnect();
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
  <!-- A package heading of the Packages view: a heading over a fold button, pinned while its
       package scrolls, over one list of every row of the package, named by it.
       The count is part of the list's name (`aws-cdk-lib, 23390 types`). Until
       the package's own rows are here a loading line (or a failure line with a
       retry) holds their place above the module rows the skeleton already has. -->
  <li
    v-else-if="node.packageHeading"
    ref="packageEl"
    class="api-sidebar-item api-sidebar-package"
    :style="packageStyle"
    :data-package="node.text"
  >
    <!-- A real heading, so screen readers can move between packages by heading. -->
    <h2 ref="titleEl" class="api-sidebar-package-title" @focusout="loadedNote = ''">
      <button
        ref="packageToggleEl"
        :id="libraryId"
        type="button"
        class="api-sidebar-heading-toggle"
        :aria-expanded="headingOpen"
        @click="onHeadingToggle"
      >
        <span class="api-sidebar-caret" :class="{ open: headingOpen }" aria-hidden="true"></span>
        <span class="api-sidebar-package-name"
          >{{ label }}<span v-if="countNoun !== undefined" class="api-sidebar-hidden">,</span></span
        ><span v-if="countNoun !== undefined" class="api-sidebar-count"
          >{{ count }}<span class="api-sidebar-hidden">{{ countNoun }}</span></span
        >
      </button>
    </h2>
    <!-- Stays mounted after a retry the reader asked for lands, to say `List loaded.` while the title has focus. -->
    <p
      v-if="node.ownChunk || loadedNote"
      ref="ownStatusEl"
      class="api-sidebar-status"
      :class="{ 'api-sidebar-status-quiet': libraryState === 'loaded' }"
      role="status"
    >
      <template v-if="libraryFailed"
        >Could not load this list.
        <button
          ref="retryEl"
          type="button"
          class="api-sidebar-retry"
          :aria-describedby="libraryId"
          @click="retryLibrary"
        >
          Try again
        </button></template
      >
      <template v-else-if="libraryState === 'loading'">Loading…</template>
      <template v-else>{{ loadedNote }}</template>
    </p>
    <ul v-if="node.items?.length && headingOpen" class="api-sidebar-list" :aria-labelledby="libraryId">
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
       library, Related to <Name>): a fold button over a list named by it. The package id sits
       under the name on its own line. Its rows are one level in. While the
       library's own chunk (`aws-cdk-lib`, `constructs`) is still in flight the
       heading shows the sidebar's loading line rather than an empty list; once
       its fetch has failed, a failure line with a retry, since the heading
       itself only folds and does not fetch again. The line is live and stays
       mounted with the list, so a retry the reader asked for is announced when
       the list lands while the library's title still holds focus. -->
  <li
    v-else-if="node.library"
    class="api-sidebar-item api-sidebar-library"
    :style="{ '--api-sidebar-depth': depth }"
    :data-library="node.library"
  >
    <p class="api-sidebar-library-title">
      <button
        ref="titleEl"
        :id="libraryId"
        type="button"
        class="api-sidebar-heading-toggle"
        :aria-expanded="headingOpen"
        @click="onHeadingToggle"
        @focusout="loadedNote = ''"
      >
        <span class="api-sidebar-caret" :class="{ open: headingOpen }" aria-hidden="true"></span>
        <span class="api-sidebar-library-text">
          <span class="api-sidebar-library-name">{{ label }}</span>
          <span class="api-sidebar-library-id">{{ node.library }}</span>
        </span>
      </button>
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
    <ul v-if="libraryState === 'loaded' && headingOpen" class="api-sidebar-list" :aria-labelledby="libraryId">
      <ApiSidebarItem
        v-for="child in node.items"
        :key="child.text + (child.link || '')"
        :node="child"
        :parent-key="key"
        :depth="depth + 1"
      />
    </ul>
  </li>
  <!-- A part of an open service in the Services view (Modules, Resources,
       Constructs, Types), or a group of Core in the Framework view: a sub-heading that is
       a fold button, over a list named by it.
       Its rows sit one level deeper than the part, so they start one indent
       right of the heading's text. -->
  <li
    v-else-if="node.part"
    class="api-sidebar-item api-sidebar-part"
    :style="{ '--api-sidebar-depth': depth }"
    :data-part="node.text"
    :data-active-part="partHoldsActive ? '' : undefined"
    :data-active-parent="activeParent ? '' : undefined"
  >
    <p class="api-sidebar-part-title">
      <button type="button" class="api-sidebar-heading-toggle" :aria-expanded="headingOpen" @click="onHeadingToggle">
        <span class="api-sidebar-caret" :class="{ open: headingOpen }" aria-hidden="true"></span>
        <span class="api-sidebar-part-name"
          >{{ label }}<span v-if="partNoun !== undefined" class="api-sidebar-hidden">,</span></span
        ><span v-if="count !== undefined" class="api-sidebar-count"
          >{{ count }}<span class="api-sidebar-hidden">{{ partNoun }}</span></span
        >
      </button>
    </p>
    <ul v-if="headingOpen" class="api-sidebar-list" :aria-label="label">
      <ApiSidebarItem
        v-for="child in node.items"
        :key="child.text + (child.link || '')"
        :node="child"
        :parent-key="key"
        :depth="depth + 1"
      />
    </ul>
  </li>
  <li v-else ref="itemEl" class="api-sidebar-item" :style="{ '--api-sidebar-depth': depth }" :data-depth="depth" :data-kind-group="node.kindGroup ? '' : undefined" :data-package-module="node.packageModule ? (nestedModule ? 'nested' : '') : undefined" :data-active-parent="activeParent ? '' : undefined" @focusout="onRowFocusOut">
    <button
      v-if="isGroup"
      ref="headingEl"
      :id="buttonId"
      type="button"
      class="api-sidebar-group"
      :aria-expanded="open"
      :aria-describedby="rowLine ? rowStatusId : undefined"
      @click="onToggle"
      @focusout="moduleLoadedNote = ''"
    >
      <span class="api-sidebar-caret" :class="{ open }" aria-hidden="true"></span>
      <!-- The row's name and count are flex items, which the name computation separates with a space, so the
           hidden comma ends the name span and the hidden noun ends the count: `S3, 88 constructs and types`. A
           Framework module row's second line (its module id) is a block inside the name span, so the button stays one
           flex line and the nesting guide runs its full height; the id is part of the name, since several labels share
           no word with their id (`Testing` over `assertions`): `Testing, assertions, 10 types`. -->
      <span class="api-sidebar-text"
        ><template v-for="(piece, index) in marked" :key="index"
          ><mark v-if="piece.mark" class="api-sidebar-mark">{{ piece.text }}</mark
          ><template v-else>{{ piece.text }}</template></template
        ><span v-if="countNoun !== undefined || node.subtext" class="api-sidebar-hidden">,</span
        ><span v-if="node.subtext" class="api-sidebar-subtext"
          >{{ node.subtext }}<span v-if="countNoun !== undefined" class="api-sidebar-hidden">,</span></span
        ></span
      >
      <span v-if="countNoun !== undefined" class="api-sidebar-count"
        >{{ count }}<span class="api-sidebar-hidden">{{ countNoun }}</span></span
      >
    </button>
    <span v-else-if="node.line" class="api-sidebar-link api-sidebar-line"
      ><span class="api-sidebar-name">{{ node.text }}</span></span
    >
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
      ><span class="api-sidebar-name" :class="{ 'api-sidebar-deprecated': rowTag === 'Deprecated' }"
        ><template v-for="(piece, index) in marked" :key="index"
          ><mark v-if="piece.mark" class="api-sidebar-mark">{{ piece.text }}</mark
          ><template v-else>{{ piece.text }}</template></template
        ><template v-if="node.note"
          >{{ " " }}<span class="api-sidebar-note">{{ node.note }}</span></template
        ><span v-if="countNoun !== undefined" class="api-sidebar-hidden">,</span></span
      ><span v-if="countNoun !== undefined" class="api-sidebar-count"
        >{{ count }}<span class="api-sidebar-hidden">{{ countNoun }}</span></span
      ><span v-if="rowTag" class="api-sidebar-tag" aria-hidden="true" :data-tag="rowTag"></span></a
    >

    <template v-if="ctx.filtering.value && isGroup && isUnloadedChunk(node)">
      <p :id="rowStatusId" class="api-sidebar-status api-sidebar-row-status" :class="{ 'api-sidebar-status-quiet': !rowLine }">
        <template v-if="rowLine === 'loading'">Loading…</template>
        <template v-else-if="rowLine === 'failed'"
          >Could not load this list.
          <button type="button" class="api-sidebar-retry" :aria-describedby="buttonId" @click="retryRow">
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
    <ul v-if="listShown && (ownItems.length > 0 || !underPart)" class="api-sidebar-list">
      <ApiSidebarItem
        v-for="child in ownItems"
        :key="child.text + (child.link || '')"
        :node="child"
        :parent-key="key"
        :depth="depth + 1"
      />
    </ul>
    <!-- An open module row of the Packages view whose chunk is not here yet:
         the sidebar's loading line, or once the fetch has failed a failure
         line with a retry. Live, so the change is announced. It follows the
         row's own rows, so an Overview row the skeleton already gave the
         module keeps its place when the other rows land, and it precedes the
         `Modules` part of a group row, which is a list of its own below. -->
    <p
      v-if="moduleWaiting || moduleLoadedNote"
      ref="moduleStatusEl"
      class="api-sidebar-status"
      :class="{ 'api-sidebar-status-quiet': !moduleWaiting }"
      role="status"
    >
      <template v-if="moduleFailed"
        >Could not load this list.
        <button
          ref="moduleRetryEl"
          type="button"
          class="api-sidebar-retry"
          :aria-describedby="moduleRetryDescribedBy"
          @click="retryModule"
        >
          Try again
        </button></template
      >
      <template v-else-if="moduleWaiting">Loading…</template>
      <template v-else>{{ moduleLoadedNote }}</template>
    </p>
    <ul v-if="listShown && underPart" class="api-sidebar-list">
      <ApiSidebarItem :key="underPart.text" :node="underPart" :parent-key="key" :depth="depth + 1" />
    </ul>
  </li>
</template>
