<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, provide, ref, shallowRef, watch } from "vue";
import { useData, useRoute, withBase } from "vitepress";
import ApiSidebarItem from "./ApiSidebarItem.vue";
import {
  activeAncestorKeys,
  headingFoldKey,
  apiSidebarAsset,
  chunkAsset,
  chunkForPath,
  chunkNames,
  filterSidebarTree,
  frameworkChunks,
  frameworkViewTree,
  isUnloadedChunk,
  groupKeys,
  loadApiSidebar,
  locateOutsideView,
  mayHaveFrameworkRow,
  normalizePath,
  packagesViewTree,
  preOpenedRootKeys,
  retainedGroupKeys,
  servicesViewTree,
  treeHasLink,
  unloadedChunkForKey,
  unloadedOwnChunkForKey,
  withChunk,
  withChunks,
  type ApiSidebarNode,
  rankedListView,
  withFilterSettings,
} from "./api-sidebar";
import { buildPackageSidebar, decodePackageModules } from "./api-sidebar-package";
import { hasRelatedRows, RELATED_HEADING_KEY, RELATED_KEY_PREFIX, relatedViewTree } from "./api-sidebar-related";
import { relatedAsset, relatedFileOf, type RelatedPage } from "../../../src/related-rows";
import { moduleOf, rowPageId } from "../../../src/sidebar-rows";
import { relatedEnterTarget } from "./related-state";
import { API_ROOT } from "../../../src/site-routes";
import { FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES } from "../../../src/framework-view";
import { splitTerms, termRank } from "./filterSymbols";
import { pageHref } from "./page-href";
import { activeLanguage, initLanguageState } from "./language-state";
import { initNavStyle, navStyle, styleStorageKey, type NavStyle } from "./nav-style";
import { explorerPreview, explorerView, setExplorerView } from "./explorer-preview";
import {
  filterResultStatus,
  filterSettings,
  initFilterSettings,
  openFilterSettings,
  showAllHidden,
} from "./explorer-filter-settings";
import { filterWords, moreResults } from "./explorer-filter-results";
import { keepOpenWhileFiltering, sidebarFilterQuery, toggleFilterCollapsed } from "./sidebar-filter";
import { jumpToCurrentRequest, jumpToCurrentSwitchNote, SHOWN_IN_PACKAGES } from "./sidebar-jump";
import { animateScrollTop } from "./smooth-scroll";
import { enclosingStickyHeight, StickyHeadings } from "./sidebar-sticky";
import { createCollapseMemory, effectiveExpanded, EXPANDED_STORE_KEY } from "./sidebar-collapse";
import {
  createScrollMemory,
  createThrottledScrollSaver,
  isFullyVisible,
  revealScrollTop,
  SCROLL_STORE_KEY,
} from "./sidebar-scroll";

const route = useRoute();
const { site, theme } = useData();

const base = computed(() => site.value.base || "/");
const activePath = computed(() => normalizePath(route.path, base.value));
// Only the API section gets this sidebar; elsewhere the component is inert.
// normalizePath strips the base and outer slashes, so compare in that shape.
const API_SECTION = API_ROOT.replace(/^\/|\/$/g, "");
const isApi = computed(
  () => activePath.value === API_SECTION || activePath.value.startsWith(`${API_SECTION}/`),
);

// The generated service tree: the skeleton with every loaded section's items
// in place. It is the only data ever fetched; the package style below is a
// regrouping of it (docs/adr/2026-10-23-sidebar-navigation-styles.md).
const serviceTree = shallowRef<ApiSidebarNode[]>([]);
// The tree the list views read while filtering: the service tree, refreshed at once and then at most once per
// cooldown while chunks land, so the burst of landings of the per-chunk fallback, used when the file with every chunk
// cannot be fetched, re-ranks a few times instead of once per chunk. A keystroke ranks against it at once; only
// landings wait.
const rankTree = shallowRef<ApiSidebarNode[]>([]);
const RANK_TREE_COOLDOWN_MS = 250;
let rankTreeCooldown: ReturnType<typeof setTimeout> | undefined;
let rankTreeStale = false;
function scheduleRankTree(): void {
  // The server render has nothing to throttle and must leave no timer behind.
  if (typeof window === "undefined") {
    rankTree.value = serviceTree.value;
    return;
  }
  rankTreeStale = true;
  if (rankTreeCooldown !== undefined) return;
  rankTreeStale = false;
  rankTree.value = serviceTree.value;
  rankTreeCooldown = setTimeout(() => {
    rankTreeCooldown = undefined;
    if (rankTreeStale) scheduleRankTree();
  }, RANK_TREE_COOLDOWN_MS);
}
watch(serviceTree, scheduleRankTree, { immediate: true });
// Items of every loaded chunk, by chunk name: the grouper reads leaves from
// here, and a name's presence is what marks a section as loaded.
const chunkItems = new Map<string, readonly ApiSidebarNode[]>();
const packageModules = computed(() => {
  const data = serviceTree.value[0]?.packageModules;
  return data ? decodePackageModules(data, serviceTree.value, API_ROOT) : [];
});
// Rebuilt from the loaded chunks, so an opened package fills in as its chunks
// arrive. Nothing is fetched for it. The rebuild walks every loaded leaf, and
// the filter streams in hundreds of chunks when the file with every chunk cannot be fetched, so it is throttled: one
// rebuild at once, then at most one per cooldown while more chunks land, and
// none at all while the service style is showing (the tree is rebuilt on
// demand when the reader switches).
const packageTree = shallowRef<ApiSidebarNode[]>([]);
const PACKAGE_REBUILD_COOLDOWN_MS = 250;
let packageStale = true;
let packageCooldown: ReturnType<typeof setTimeout> | undefined;
function rebuildPackageTree() {
  packageStale = false;
  packageTree.value = buildPackageSidebar(packageModules.value, serviceTree.value, chunkItems, API_ROOT);
}
function ensurePackageTree() {
  if (packageStale) rebuildPackageTree();
}
function schedulePackageRebuild() {
  packageStale = true;
  if (styleKey.value !== "package") return;
  if (packageCooldown !== undefined) return;
  rebuildPackageTree();
  packageCooldown = setTimeout(() => {
    packageCooldown = undefined;
    if (packageStale) schedulePackageRebuild();
  }, PACKAGE_REBUILD_COOLDOWN_MS);
}
// The Explorer preview's Services view: one A to Z list of the generated tree's
// services, each open one listing its rows by part (api-sidebar.ts,
// docs/adr/2026-11-28-explorer-services-view.md). Derived from the same
// skeleton and chunks as the service tree, so it fetches nothing of its own.
// Gated on mount like the rail, so the server render is the preview-off tree. While the filter is active the
// results keep the same parts, fold rows and kind groups around the matching rows.
const mounted = ref(false);
const servicesView = computed(
  () => mounted.value && explorerPreview.value === "on" && explorerView.value === "services",
);
// The four list views show what the Filter settings keep (explorer-filter-settings.ts); read before the first
// list renders, so a reload shows no row the settings hide.
initFilterSettings();
function listUnderSettings(nodes: ApiSidebarNode[]): ApiSidebarNode[] {
  return withFilterSettings(nodes, filterSettings.value, activePath.value, base.value);
}
// While filtering the list views read the throttled tree, so a landing does not rebuild them each time.
function listSource(): ApiSidebarNode[] {
  return filtering.value ? rankTree.value : serviceTree.value;
}
const servicesTree = computed(() =>
  servicesView.value ? listUnderSettings(servicesViewTree(listSource())) : [],
);
// The Explorer preview's Framework view: the two libraries of the generated
// tree's Framework section, Core in the hand-kept groups of src/framework-view.ts
// and the modules most used first (docs/adr/2026-11-30-explorer-framework-view.md).
// Derived from the Framework section's five chunks, which the view fetches
// together when first shown, so every count is built from the rows.
const frameworkView = computed(
  () => mounted.value && explorerPreview.value === "on" && explorerView.value === "framework",
);
const frameworkTree = computed(() =>
  frameworkView.value
    ? listUnderSettings(frameworkViewTree(listSource(), FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES, filtering.value))
    : [],
);
// The Explorer preview's Packages view: one pinned heading per package, its own
// rows, then its modules as closed rows (docs/adr/2026-12-03-explorer-packages-view.md).
// Every heading, module row and count comes from the skeleton; a module's chunk
// is fetched when it is opened, and a package's own rows when their place in the
// list comes into view.
const packagesView = computed(
  () => mounted.value && explorerPreview.value === "on" && explorerView.value === "packages",
);
const packagesTree = computed(() =>
  packagesView.value ? listUnderSettings(packagesViewTree(listSource(), filtering.value)) : [],
);
// The Explorer preview's Related view: the types related to the page the reader is on, in three groups
// (api-sidebar-related.ts). Its rows come from files that each hold a few pages, found by page id and fetched when
// one of those pages is first shown in the view, so a reader who never opens the view loads none of it.
const relatedView = computed(
  () => mounted.value && explorerPreview.value === "on" && explorerView.value === "related",
);
const relatedFiles = new Map<number, Record<string, RelatedPage>>();
// The fetch of a file while it is on its way, so a page change or a view switch during it does not download the
// file again. A failed fetch is dropped, so Try again and the next page ask anew.
const relatedFetches = new Map<number, Promise<Record<string, RelatedPage>>>();
function relatedFile(id: string): Promise<Record<string, RelatedPage>> {
  const file = relatedFileOf(id);
  let pending = relatedFetches.get(file);
  if (!pending) {
    pending = fetch(withBase(relatedAsset(id, theme.value.buildId ?? ""))).then((response) => {
      // A file that holds no class, interface or struct page is not written.
      if (response.status === 404) return {};
      if (!response.ok) throw new Error(`related types: ${response.status}`);
      return response.json() as Promise<Record<string, RelatedPage>>;
    });
    pending.catch(() => relatedFetches.delete(file));
    relatedFetches.set(file, pending);
  }
  return pending;
}
// The page the view is on: its id, whether its file is here, and its entry (absent for a page that is
// not a class, interface or struct).
const relatedState = shallowRef<{ id: string; status: "loading" | "failed" | "ready"; page?: RelatedPage }>({
  id: "",
  status: "loading",
});
// Whether a page belongs to a module the sidebar lists: only such a page can have related types.
function inModule(id: string): boolean {
  const modules = new Set<string>();
  for (const root of serviceTree.value) {
    for (const section of root.items ?? []) for (const module of section.modules ?? []) modules.add(module);
  }
  return moduleOf(id, modules) !== undefined;
}
function loadRelated() {
  if (!relatedView.value || status.value !== "ready") return;
  const id = rowPageId(activePath.value);
  const here = inModule(id) ? relatedFiles.get(relatedFileOf(id)) : {};
  if (here) {
    relatedState.value = { id, status: "ready", page: here[id] };
    return;
  }
  relatedState.value = { id, status: "loading" };
  const current = () => relatedView.value && rowPageId(activePath.value) === id;
  relatedFile(id).then(
    (pages) => {
      relatedFiles.set(relatedFileOf(id), pages);
      if (current()) relatedState.value = { id, status: "ready", page: pages[id] };
    },
    () => {
      if (current()) relatedState.value = { id, status: "failed" };
    },
  );
}
// A retry from the view's failure line. The line goes back to `Loading…` at once, which takes the retry button
// away, so focus moves to the line itself, which stays mounted. When the fetch settles and focus is still there,
// it moves on: to the new retry when the fetch failed again, to the view's heading when the rows came.
const relatedLineEl = ref<HTMLElement | null>(null);
const relatedRetryEl = ref<HTMLElement | null>(null);
let relatedRetried: string | undefined;
function retryRelated() {
  relatedRetried = relatedState.value.id;
  loadRelated();
  nextTick(() => relatedLineEl.value?.focus());
}
watch(relatedState, (state) => {
  if (state.id === relatedRetried && state.status === "loading") return;
  const asked = state.id === relatedRetried;
  relatedRetried = undefined;
  if (!asked || document.activeElement !== relatedLineEl.value) return;
  nextTick(() => {
    // The rows the reader asked for are not left behind a folded `Related to <Name>` heading: it unfolds for this
    // session, after the folds watcher has rebuilt the open set for the page (the stored fold is left as it is).
    // While filtering, the fold lives in the filter session's fold set, which a page change does not clear.
    const fold = headingFoldKey(RELATED_HEADING_KEY);
    const folded = filtering.value ? filterCollapsed.value.has(fold) : expanded.value.has(fold);
    if (state.status === "ready" && folded) unfoldHeading(fold);
    const heading = rootEl.value?.querySelector<HTMLElement>(".api-sidebar-library-title > button");
    (relatedRetryEl.value ?? heading)?.focus({ preventScroll: true });
  });
});
const relatedResult = computed(() => {
  const page = relatedState.value.page;
  return relatedView.value && page ? relatedViewTree(page, filterSettings.value, sidebarFilterQuery.value) : undefined;
});
// The Services, Framework, Packages and Related views are the Explorer's list views:
// counts on their rows, the parts and the sub-headings they share.
const listView = computed(
  () => servicesView.value || frameworkView.value || packagesView.value || relatedView.value,
);
const tree = computed(() => {
  if (servicesView.value) return servicesTree.value;
  if (frameworkView.value) return frameworkTree.value;
  if (packagesView.value) return packagesTree.value;
  if (relatedView.value) return relatedResult.value?.nodes ?? [];
  return navStyle.value === "package" ? packageTree.value : serviceTree.value;
});
// The style whose open set and stores the showing tree uses. The Services
// view keys its services at the root (`S3`), the Framework view its libraries
// (`AWS CDK Library` › `Modules` › `Core`), the Packages view its packages (`aws-cdk-lib` ›
// `Modules` › `aws_s3`), the Related view its groups (`related:works`,
// `related:works:Lambda`) and the preview-off tree keys them under `Framework`
// and `Services`, so all five live in the service style's store without a
// clash, and the package style never applies to the list views.
const styleKey = computed<NavStyle>(() => (listView.value ? "service" : navStyle.value));
const status = ref<"idle" | "loading" | "ready" | "error">("idle");
// One open set per style: the two trees share no group keys, and a reader
// who folds a package must find it folded when they come back to that style.
const expandedByStyle = ref<Record<NavStyle, Set<string>>>({ service: new Set(), package: new Set() });
const expanded = computed(() => expandedByStyle.value[styleKey.value]);
function setExpanded(next: Set<string>) {
  expandedByStyle.value = { ...expandedByStyle.value, [styleKey.value]: next };
}
const rootEl = ref<HTMLElement | null>(null);
// Chunk files whose last fetch failed, in every view. A fold row kept closed by
// the filter, a Framework library heading, a package heading waiting for its own
// rows and an open Packages module row say so and offer a retry. A fetch the
// reader asks for takes the chunk out while in flight (`loadChunkNoting`), so a
// repeat failure is a change the live line announces; a chunk that lands leaves it.
const failedChunks = ref(new Set<string>());
const navLabel = computed(() => {
  if (servicesView.value) return "Services";
  if (frameworkView.value) return "Framework";
  if (packagesView.value) return "Packages";
  if (relatedView.value) return "Related";
  return "API reference navigation";
});

// Persistent disclosure memory: which groups the reader unfolded or
// folded by hand. Uses localStorage (not sessionStorage) so the choice
// survives a browser restart and a new tab. One store per style, under the
// style-suffixed key, so pruning one style's dead keys never touches the
// other's and the service store keeps its historical key.
const localStore = typeof window !== "undefined" ? window.localStorage : undefined;
const collapseMemories = {
  service: createCollapseMemory(localStore, styleStorageKey(EXPANDED_STORE_KEY, "service")),
  package: createCollapseMemory(localStore, styleStorageKey(EXPANDED_STORE_KEY, "package")),
};
const collapseMemory = computed(() => collapseMemories[styleKey.value]);
// Which styles have had their store pruned and defaults applied this session.
const initializedStyles = new Set<NavStyle>();

// Per-route sidebar scroll memory: the sidebar is an inner scroller the
// browser never restores itself, so remember scrollTop per route and put
// it back on history traversal and full page loads. Per style too: the same
// route sits at a different offset in each tree.
const sessionStore = typeof window !== "undefined" ? window.sessionStorage : undefined;
const scrollMemories = {
  service: createScrollMemory(sessionStore, styleStorageKey(SCROLL_STORE_KEY, "service")),
  package: createScrollMemory(sessionStore, styleStorageKey(SCROLL_STORE_KEY, "package")),
};
// The Services and Framework views are lists of their own, so each keeps a store
// of its own: a position saved in one points nowhere useful in another tree.
const servicesScrollMemory = createScrollMemory(sessionStore, `${SCROLL_STORE_KEY}:services`);
const frameworkScrollMemory = createScrollMemory(sessionStore, `${SCROLL_STORE_KEY}:framework`);
const packagesScrollMemory = createScrollMemory(sessionStore, `${SCROLL_STORE_KEY}:packages`);
const relatedScrollMemory = createScrollMemory(sessionStore, `${SCROLL_STORE_KEY}:related`);
const scrollMemory = computed(() => {
  if (servicesView.value) return servicesScrollMemory;
  if (frameworkView.value) return frameworkScrollMemory;
  if (packagesView.value) return packagesScrollMemory;
  if (relatedView.value) return relatedScrollMemory;
  return scrollMemories[navStyle.value];
});
let scrollContainer: HTMLElement | null = null;
let lastSidebarScroll = 0; // performance.now() of the last sidebar scroll
let traversal = false; // set by popstate, consumed by the route watcher
const recordScroll = createThrottledScrollSaver(
  (path, top) => scrollMemory.value.save(path, top),
  (flush) => requestAnimationFrame(flush),
);

// The VitePress sidebar (`aside.VPSidebar`) is the scroller, on desktop and
// inside the mobile drawer alike. Re-resolved on demand: the aside unmounts
// on sidebar-less pages, and a fresh one needs the listener re-attached
// (the old listener is garbage-collected with its element).
function findScrollContainer(): HTMLElement | null {
  const el = (rootEl.value?.closest(".VPSidebar") as HTMLElement | null) ?? null;
  if (el && el !== scrollContainer) {
    el.addEventListener("scroll", onSidebarScroll, { passive: true });
    scrollContainer = el;
  }
  if (scrollContainer) sticky.attach(scrollContainer);
  return scrollContainer;
}

// Pinned group headings: the nearest enclosing group stays visible under the
// header block while its entries scroll. Items register their own `<li>`.
const sticky = new StickyHeadings();

// Remember the position for the current route. Route and position are
// read here and handed over as values: reading either when the frame
// runs would file it under the incoming route.
function onSidebarScroll() {
  lastSidebarScroll = performance.now();
  rearmCoveredHeadings();
  if (!scrollContainer || !isApi.value) return;
  recordScroll(activePath.value, scrollContainer.scrollTop);
}

function onPopState() {
  traversal = true;
}

// After the tree renders on a (re)loaded page: a remembered position wins
// (reload, hard back into the tab); otherwise bring the active entry into
// view so a deep link doesn't land with its sidebar entry off-screen.
function revealOnLoad() {
  nextTick(() => {
    const container = findScrollContainer();
    if (!container) return;
    const saved = scrollMemory.value.get(activePath.value);
    if (saved !== undefined) {
      // A remembered position wins over revealing the active entry: a
      // reload restores the exact scrollTop, even though that can leave
      // the active entry off-screen on a revisited route.
      container.scrollTop = saved;
      return;
    }
    scrollActiveIntoView(container);
  });
}

function scrollActiveIntoView(container: HTMLElement): boolean {
  const active = container.querySelector<HTMLElement>(".api-sidebar-link.active");
  if (!active) return false;
  // `null` means "do not scroll": the entry has no box yet (a closed drawer
  // hides the whole tree), or it is already in view. An entry with no box
  // cannot be scrolled to — only re-attempted once it has one — and
  // computing a target from its zero-size rect would jump the sidebar
  // somewhere unrelated. A collapsed group renders no
  // descendants at all, so its entries are absent here rather
  // than present-but-hidden, and the `!active` return above covers them.
  //
  // The visible region is the container box minus the pinned header block.
  // The header paints over tree rows even though the container contains them,
  // so visibility and focus scrolling both use its measured bottom edge.
  // Desktop starts the scrollport below the navbar; the drawer instead keeps
  // top padding, and this measurement handles both without a breakpoint value.
  const containerBox = container.getBoundingClientRect();
  const header = container.querySelector<HTMLElement>(".sidebar-header");
  // Once the entry is in view, its nearest enclosing group heading is pinned
  // directly under the header, so that heading's height is occluded too.
  const visibleTop =
    (header
      ? Math.max(containerBox.top, header.getBoundingClientRect().bottom)
      : containerBox.top) + enclosingStickyHeight(active);
  const occluded = visibleTop - containerBox.top;
  // Keep the browser's OWN scroll-into-view clear of the block too: keyboard
  // focus landing on a row near the top would otherwise park it behind the
  // header. Set from the measured inset rather than a CSS literal, so there
  // is one source of truth — the block's height depends on whether the
  // favorites list is expanded.
  container.style.scrollPaddingTop = `${occluded}px`;
  const visibleBox = {
    top: visibleTop,
    bottom: containerBox.bottom,
    height: containerBox.bottom - visibleTop,
  };
  const activeBox = active.getBoundingClientRect();
  if (active.offsetParent !== null && activeBox.height > 0 && isFullyVisible(activeBox, visibleBox)) {
    return true;
  }
  const target = revealScrollTop(
    activeBox,
    visibleBox,
    active.offsetParent !== null,
    container.scrollTop,
    // Center within the VISIBLE region, not the whole scrollport: the offset
    // handed to the reveal is already relative to `visibleBox.top`, so
    // centering against the full height would land the entry off-center by
    // the header's height.
    container.clientHeight - occluded,
  );
  if (target === null) return false;
  // The reveal is a scroll from now on, before its first frame: a heading or loading line the list shows only until
  // the reveal moves it away must not count as seen. A slow first layout (thousands of rows) can delay that frame
  // past the preload delay.
  lastSidebarScroll = performance.now();
  // Duration-pinned reveal: native smooth scroll scales its duration with
  // distance, so a jump across the full index overshoots the ~300ms
  // budget. Reduced motion is honored inside the helper.
  animateScrollTop(container, target);
  return false;
}

// In-sidebar symbol filter: the navbar filter input publishes its query
// into shared state; a non-blank query prunes the tree to matching
// entries (plus their ancestor groups) and opens the remaining groups by
// default. Whitespace-separated terms combine with AND, and a term satisfied
// by an ancestor heading counts for the whole subtree. The user's own
// `expanded` set is never touched, so clearing the query restores the
// pre-filter expansion state.
const filterTerms = computed(() => splitTerms(sidebarFilterQuery.value));
const filtering = computed(() => filterTerms.value.length > 0);
// Groups the reader folded or opened during the current filter session. Kept apart from
// `expanded` so a fold made in the temporary filtered view is never saved:
// the set is emptied when the filter ends or the navigation style switches,
// and it is never written to storage. Editing the query keeps it, so refining
// a search does not undo the reader's own clicks.
const filterCollapsed = ref(new Set<string>());
// What became of a row kept unsearched while filtering (its chunk not here) when it is gone with focus inside it:
// the rows came, from a fetch the reader asked for or from the background, and none matched, so the filter pruned
// the row, button and live line together. The root's own live line says so and focus goes back to the filter
// input; a new query, a view switch, or a row's next words through `announceFilter` start the note over.
const filterNote = ref("");
// What a fold row the reader asked for a fetch has to say (`Loading…`, the failure), spoken once through the
// root's live line rather than by a live line of the row's own, which browse mode would read a second time.
const filterAnnouncement = ref("");
function announceFilter(text: string) {
  if (text) filterNote.value = "";
  filterAnnouncement.value = text;
}
function resetFilterNote() {
  filterNote.value = "";
  filterAnnouncement.value = "";
}
watch(filterTerms, resetFilterNote);
// New query terms start the list at the top. Otherwise the tree's scroll (the drawer opens at the current page)
// carries over, cut down to the height of the first rows drawn, and parks the top matches under the pinned headings.
// Clearing the query also starts the tree at the top. Only the terms reset it, so a reader scroll while rows land
// holds.
watch(() => filterTerms.value.join(" "), () => {
  const container = isApi.value ? findScrollContainer() : null;
  if (container) container.scrollTop = 0;
});
function rowPruned(label: string) {
  filterNote.value = `No matches in ${label}.`;
  nextTick(() => {
    const input = rootEl.value?.closest(".VPSidebar")?.querySelector<HTMLElement>(".nav-filter-input");
    input?.focus();
  });
}
// While filtering, the list views show the ranked filter results (explorer-filter-results.ts), read from the
// view's tree before the filter settings apply, so the matches the settings hide are counted.
// Kept per tree, so a keystroke ranks the same tree again and its per-list row cache hits.
const rawListTrees = new WeakMap<readonly ApiSidebarNode[], Map<string, ApiSidebarNode[]>>();
function rawListTree(view: "services" | "framework" | "packages"): ApiSidebarNode[] {
  const tree = rankTree.value;
  let byView = rawListTrees.get(tree);
  if (!byView) rawListTrees.set(tree, (byView = new Map()));
  let ranked = byView.get(view);
  if (!ranked) {
    if (view === "services") ranked = servicesViewTree(tree);
    else if (view === "framework") ranked = frameworkViewTree(tree, FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES, true);
    else ranked = packagesViewTree(tree, true);
    byView.set(view, ranked);
  }
  return ranked;
}
const currentListView = computed(() =>
  servicesView.value ? "services" : frameworkView.value ? "framework" : packagesView.value ? "packages" : undefined,
);
const rankedList = computed(() =>
  filtering.value && currentListView.value
    ? rankedListView(rawListTree(currentListView.value), sidebarFilterQuery.value, filterSettings.value)
    : undefined,
);
// The end line: the rows Packages shows for the same text and settings that this view does not. It needs a second
// ranking pass over the Packages tree, so it runs off the hot path: once per cooldown after a change, never in the
// flush of a keystroke or a chunk landing, so the ranked list renders first and the end line follows.
const morePackageResults = shallowRef(0);
const END_LINE_COOLDOWN_MS = 250;
let endLineCooldown: ReturnType<typeof setTimeout> | undefined;
let endLineStale = false;
function countMorePackageResults(): void {
  endLineStale = false;
  const ranked = rankedList.value;
  if (!ranked || currentListView.value === "packages") {
    morePackageResults.value = 0;
    return;
  }
  const packages = rankedListView(rawListTree("packages"), sidebarFilterQuery.value, filterSettings.value);
  morePackageResults.value = moreResults(ranked.links, [...packages.links]);
}
function scheduleEndLine(): void {
  endLineStale = true;
  // No end line to count: clear it at once, which costs nothing.
  if (!rankedList.value || currentListView.value === "packages") {
    countMorePackageResults();
    return;
  }
  if (endLineCooldown !== undefined) return;
  endLineCooldown = setTimeout(() => {
    endLineCooldown = undefined;
    if (endLineStale) countMorePackageResults();
  }, END_LINE_COOLDOWN_MS);
}
// The tree too: a chunk that adds only Packages rows (the `constructs` library) leaves this view's result as it was.
watch([rankedList, rankTree], scheduleEndLine, { immediate: true });
onUnmounted(() => {
  if (endLineCooldown !== undefined) clearTimeout(endLineCooldown);
  if (rankTreeCooldown !== undefined) clearTimeout(rankTreeCooldown);
});
// Switches to Packages with the same filter text and puts focus in the filter box.
function showInPackages(): void {
  setExplorerView("packages");
  nextTick(() => rootEl.value?.closest(".VPSidebar")?.querySelector<HTMLElement>(".nav-filter-input")?.focus());
}
// Every chunk the filter fetches is in the ranked tree or failed, so the counts no longer climb.
const filterChunksSettled = computed(() => {
  const tree = rankTree.value;
  const wanted = new Set(frameworkView.value ? frameworkChunks(tree) : chunkNames(tree));
  const failed = failedChunks.value;
  const pending = (nodes: readonly ApiSidebarNode[]): boolean =>
    nodes.some(
      (node) =>
        (node.chunk !== undefined && wanted.has(node.chunk) && isUnloadedChunk(node) && !failed.has(node.chunk)) ||
        (node.items !== undefined && pending(node.items)),
    );
  return !pending(tree);
});
// What the Related view found for the filter text; the view is not ranked, and its rows are all here.
const relatedFiltered = computed(() => (filtering.value ? relatedResult.value : undefined));
watch(
  [rankedList, morePackageResults, filterChunksSettled, relatedFiltered],
  ([ranked, more, settled, related]) => {
    if (related) {
      const { shown, hidden, hiddenFacts } = related;
      filterResultStatus.value = { shown, hidden, hiddenFacts, more: 0, settled: true };
    } else {
      filterResultStatus.value = ranked
        ? { shown: ranked.shown, hidden: ranked.hidden, hiddenFacts: ranked.hiddenFacts, more, settled }
        : undefined;
    }
  },
  { immediate: true },
);
// Every match is one the Filter settings hide: the status line under the filter box speaks for the list then.
const settingsHideAll = computed(() => {
  const result = relatedFiltered.value ?? rankedList.value;
  return result !== undefined && result.shown === 0 && result.hidden > 0;
});
// The name a link has in a tree.
function rowName(nodes: readonly ApiSidebarNode[], link: string): string | undefined {
  for (const node of nodes) {
    if (node.link === link) return node.label ?? node.text;
    const name = rowName(node.items ?? [], link);
    if (name !== undefined) return name;
  }
  return undefined;
}
// Enter in the filter box opens the Related view's first match in view order.
watch(
  relatedFiltered,
  (related) => {
    const link = related?.links[0];
    const name = link === undefined ? undefined : rowName(related!.nodes, link);
    relatedEnterTarget.value = link !== undefined && name !== undefined ? { name, link } : undefined;
  },
  { immediate: true },
);
// The Related view's folds: every group starts open and a group's sub-headings while it holds few rows, with the
// reader's stored choices on top. The keys name a group and not a page, so the open set is rebuilt for each page.
watch(
  () => (filtering.value ? undefined : relatedResult.value?.defaults),
  (defaults) => {
    if (!defaults) return;
    const stored = collapseMemories.service.entries().filter(([key]) => key.startsWith(RELATED_KEY_PREFIX));
    const next = new Set([...expandedByStyle.value.service].filter((key) => !key.startsWith(RELATED_KEY_PREFIX)));
    for (const key of effectiveExpanded(defaults, stored)) next.add(key);
    expandedByStyle.value = { ...expandedByStyle.value, service: next };
  },
);
// The Related view's file is not here yet, or did not load: there are no rows to filter, so the view's own line
// speaks and the root's filter line stays quiet.
const relatedPending = computed(() => relatedView.value && relatedState.value.status !== "ready");
const relatedFailed = computed(
  () => relatedView.value && status.value === "ready" && relatedState.value.status === "failed",
);
// The words the Related view shows in place of its rows. A filter text has its own line once the rows are here.
const relatedLine = computed(() => {
  if (!relatedView.value || status.value !== "ready") return "";
  const { status: loaded, page } = relatedState.value;
  if (loaded === "loading") return "Loading…";
  if (loaded === "failed" || filtering.value) return "";
  if (!page) return "Open a type to see what's related.";
  return hasRelatedRows(page) ? "" : `Nothing related to ${page.name}.`;
});
// The page has related rows and the Filter settings hide every one: how many.
const relatedAllHidden = computed(() => {
  const result = relatedResult.value;
  return !filtering.value && result ? result.allHidden : 0;
});
const displayTree = computed(() => {
  if (relatedView.value) return filtering.value && relatedResult.value?.shown === 0 ? [] : tree.value;
  if (rankedList.value) return rankedList.value.nodes;
  return filtering.value
    ? filterSidebarTree(
      tree.value,
      filterTerms.value,
      (text, term) => termRank(text, term) !== undefined,
    )
    : tree.value;
});


function flashActive(active: HTMLElement) {
  active.classList.remove("locate-flash");
  void active.offsetWidth;
  active.classList.add("locate-flash");
  window.setTimeout(() => active.classList.remove("locate-flash"), 1600);
}
// Union the active page's ancestor groups into the open set (never
// auto-collapses a group the user opened themselves). Runs against the
// active style's tree, so a style switch reveals the page in the new tree.
function syncActive() {
  if (status.value !== "ready") return;
  // A preload may have left the package tree stale; the active page's leaf must be in it.
  if (styleKey.value === "package") ensurePackageTree();
  const ancestors = activeAncestorKeys(tree.value, activePath.value, base.value);
  if (ancestors.size === 0) return;
  const next = new Set(expanded.value);
  for (const key of ancestors) next.add(key);
  setExpanded(next);
}

// Generated page links live under `<API root>docs/`.
const DOCS_PREFIX = `${API_SECTION}/docs/`;

function loadChunk(name: string, preloading = false): Promise<void> {
  if (chunkItems.has(name)) return Promise.resolve();
  return loadApiSidebar(withBase(chunkAsset(name)), `chunk:${name}`).then((items) => {
    if (!chunkItems.has(name)) {
      chunkItems.set(name, items);
      // Both styles read from here: the service tree takes the items in
      // place, and the package tree is regrouped from the loaded chunks.
      serviceTree.value = withChunk(serviceTree.value, name, items);
    }
    // A landing clears an earlier failure whoever asked for the fetch, so `failedChunks` holds only chunks whose
    // last fetch failed.
    if (failedChunks.value.has(name)) {
      failedChunks.value = new Set([...failedChunks.value].filter((other) => other !== name));
    }
    // A preload lands in closed groups the reader cannot see into, so the package tree is only
    // marked stale and rebuilt when next read: on open, navigation, Locate current page or a style
    // switch. Any other load, including an open that joined a preload in flight, regroups at once.
    if (preloading) packageStale = true;
    else schedulePackageRebuild();
  }, (err) => {
    // Noted for every chunk, so a heading that waits for one (a Framework library, a package's own rows) can say
    // so and offer a retry; the chunk is fetched again the next time it is needed either way. A fetch that fails
    // after the rows came from the file with every chunk notes nothing.
    if (!chunkItems.has(name) && !failedChunks.value.has(name)) {
      failedChunks.value = new Set([...failedChunks.value, name]);
    }
    throw err;
  });
}

// A fetch whose outcome the rows report: `loadChunk` notes a failure in `failedChunks` and clears it when a
// fetch lands. Resolves either way.
function loadChunkNoted(name: string): Promise<void> {
  return loadChunk(name).catch(() => undefined);
}

// A fetch the reader asked for: the chunk leaves `failedChunks` while it is in flight, so the live line that
// reports it goes back to loading, and comes back on a repeat failure so that change is announced too.
function loadChunkNoting(name: string): void {
  if (failedChunks.value.has(name)) {
    failedChunks.value = new Set([...failedChunks.value].filter((other) => other !== name));
  }
  void loadChunkNoted(name);
}

// Resolves even on a failed fetch: the skeleton stays usable and the chunk is retried when next needed.
function loadActiveChunk(): Promise<void> {
  const name = chunkForPath(serviceTree.value, activePath.value, DOCS_PREFIX);
  return name ? loadChunk(name).catch(() => undefined) : Promise.resolve();
}

// The filter prunes the whole corpus, so it needs every section's items. They come in one file and merge into the
// tree in one pass; when that file cannot be fetched, each section's chunk is fetched on its own. A failure is
// noted, so the section's row, kept closed by the filter, says why.
function loadAllChunks() {
  const names = chunkNames(serviceTree.value).filter((name) => !chunkItems.has(name));
  if (names.length === 0) return;
  const file = serviceTree.value[0]?.allChunks;
  const each = () => {
    for (const name of names) void loadChunkNoted(name);
  };
  if (!file) return each();
  loadApiSidebar<Record<string, ApiSidebarNode[]> | null>(withBase(apiSidebarAsset(file)), "all-chunks").then((all) => {
    // A body that is not an object takes the same per-chunk path as a failed fetch.
    if (typeof all !== "object" || all === null) return each();
    const landed = new Map<string, ApiSidebarNode[]>();
    for (const name of names) {
      const items = all[name];
      if (!Array.isArray(items)) void loadChunkNoted(name);
      else if (!chunkItems.has(name)) {
        chunkItems.set(name, items);
        landed.set(name, items);
      }
    }
    if (landed.size === 0) return;
    serviceTree.value = withChunks(serviceTree.value, landed);
    if (failedChunks.value.size > 0) {
      failedChunks.value = new Set([...failedChunks.value].filter((name) => !landed.has(name)));
    }
    schedulePackageRebuild();
  }, each);
}

// The chunk files a package entry needs but does not have yet. A
// package is a top-level entry, so its key is its text. `rebuild` refreshes a
// stale package tree first; a preload skips it, since that would bypass the throttle.
function unloadedPackageChunks(key: string, rebuild = true): string[] {
  if (rebuild) ensurePackageTree();
  const entry = packageTree.value.find((node) => node.text === key);
  return (entry?.chunks ?? []).filter((name) => !chunkItems.has(name));
}

// The chunk a service-style key still misses: a section of the preview-off
// tree, a service of the Services view, a fold row of the Framework view, or a
// module row or a package's own rows in the Packages view (the same chunk files
// either way).
function unloadedServiceChunk(key: string): string | undefined {
  return (
    unloadedChunkForKey(serviceTree.value, key) ??
    unloadedChunkForKey(servicesTree.value, key) ??
    unloadedChunkForKey(frameworkTree.value, key) ??
    unloadedChunkForKey(packagesTree.value, key) ??
    unloadedOwnChunkForKey(packagesTree.value, key)
  );
}

// The route whose row a Framework landing has revealed; later landings for that route leave the view alone.
let frameworkRevealedPath: string | undefined;
// The Framework view lists every row of its five chunks at once (Core's count,
// the module counts), so showing it fetches them all (the ADR has the size).
// A chunk whose fetch failed is retried the next time this runs and stays
// noted in `failedChunks` meanwhile.
function loadFrameworkChunks(retry = false) {
  const names = frameworkChunks(serviceTree.value);
  // Only a retry the reader asked for goes back to the loading line, so a repeat failure is a change the live line
  // announces; a background retry (a route change, a filter, a view switch) stays quiet until it lands.
  if (retry && names.some((name) => failedChunks.value.has(name))) {
    failedChunks.value = new Set([...failedChunks.value].filter((name) => !names.includes(name)));
  }
  // The active page's own chunk is fetched on load, but its row may come with another: a page of a module that
  // has a chunk of its own sits under the `AWS CDK Library` heading, whose rows come with the `aws-cdk-lib` chunk.
  // The landing that first puts the active row in the tree reveals the page as the load does: its folds open, and
  // it scrolls into view unless a remembered position for the route was put back (as on a reload) or focus is in
  // the sidebar (a retry just put it on the library's title). Other landings change nothing the reader sees: the
  // route is marked revealed once its row is in the tree, so a landing from any batch, including one started on an
  // earlier route, skips a route already shown.
  if (frameworkView.value && treeHasLink(frameworkTree.value, activePath.value, base.value)) {
    frameworkRevealedPath = activePath.value;
  }
  for (const name of names) {
    const landing = !chunkItems.has(name);
    // `loadChunkNoted` notes the outcome in `failedChunks` and resolves either way, so a landing is one that put
    // the chunk's items in the tree.
    void loadChunkNoted(name).then(() => {
      if (
        landing &&
        chunkItems.has(name) &&
        frameworkView.value &&
        frameworkRevealedPath !== activePath.value &&
        treeHasLink(frameworkTree.value, activePath.value, base.value)
      ) {
        frameworkRevealedPath = activePath.value;
        syncActive();
        nextTick(() => {
          const container = findScrollContainer();
          if (!container || scrollMemory.value.get(activePath.value) !== undefined) return;
          if (rootEl.value?.contains(document.activeElement)) return;
          scrollActiveIntoView(container);
        });
      }
    });
  }
}

// The chunks the filter needs: the whole corpus for the API and Services
// views, only the Framework section's for the Framework view, which reads
// nothing else, and none for the Related view, which filters its own file.
function loadFilterChunks() {
  if (relatedView.value) return;
  if (frameworkView.value) loadFrameworkChunks();
  else loadAllChunks();
}

// The chunk files a group in the showing style needs but does not have yet.
function unloadedChunks(key: string, rebuild: boolean): string[] {
  if (styleKey.value === "package") return unloadedPackageChunks(key, rebuild);
  const chunk = unloadedServiceChunk(key);
  return chunk ? [chunk] : [];
}

// Load what the open entries of the package style need: the packages the
// reader has open, which after a fresh switch is the one holding the active
// page (already fetched for the service style) and nothing else.
function loadOpenPackageChunks() {
  for (const key of expandedByStyle.value.package) {
    for (const name of unloadedPackageChunks(key)) loadChunk(name).catch(() => undefined);
  }
}

// Load what the open groups of the service style need. A group the reader
// opened before a reload comes back open from the stored choices, and only
// closed headings are preloaded, so without this its child list would render
// empty under an open caret.
function loadOpenServiceChunks() {
  // Only the showing list: the store also holds the other views' open groups (the preview-off tree's under
  // `Services`, the Services view's at the root, the Framework view's under its libraries), whose chunks this
  // view never shows.
  const showing = tree.value;
  for (const key of expandedByStyle.value.service) {
    const chunk = unloadedChunkForKey(showing, key);
    if (chunk) loadChunk(chunk).catch(() => undefined);
  }
}

// The open groups of the active style fetch any chunk they still miss.
function loadOpenChunks() {
  if (styleKey.value === "package") loadOpenPackageChunks();
  else loadOpenServiceChunks();
}

// The groups a style opens before any reader choice: the generated tree's
// pre-opened roots (Framework, Services) for the service style; the API
// Reference entry for the package style, where every package starts
// collapsed and the active page's own package is opened by syncActive.
function styleDefaults(style: NavStyle): string[] {
  return style === "package" ? ["API Reference"] : [...preOpenedRootKeys(serviceTree.value)];
}

// First use of a style this session: restore the reader's own disclosure
// choices on top of that style's defaults -- an untouched default stays open,
// a collapsed one stays collapsed, an opened one comes back open. Prune
// first so a key for a module that no longer exists leaves storage, within
// loaded sections only, and only in this style's own store.
function initStyle(style: NavStyle) {
  if (initializedStyles.has(style)) return;
  initializedStyles.add(style);
  const memory = collapseMemories[style];
  if (style === "package") ensurePackageTree();
  const styleTree = style === "package" ? packageTree.value : serviceTree.value;
  const stored = memory.entries().map(([key]) => key);
  const live = style === "package" ? groupKeys(styleTree) : retainedGroupKeys(styleTree, stored);
  // The service store also holds the Services view's keys (a service at the
  // root, its parts and their kind groups under it), the Framework view's (its
  // libraries at the root, `AWS CDK Library` › `Modules` › `Core`) and the Packages view's
  // (its packages at the root, `aws-cdk-lib` › `Modules` › `aws_s3`), which the
  // preview-off tree does not have.
  if (style === "service") {
    for (const key of retainedGroupKeys(servicesViewTree(serviceTree.value), stored)) live.add(key);
    const framework = frameworkViewTree(serviceTree.value, FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES);
    for (const key of retainedGroupKeys(framework, stored)) live.add(key);
    for (const key of retainedGroupKeys(packagesViewTree(serviceTree.value), stored)) live.add(key);
    // The Related view's keys name its groups, which no tree here lists.
    for (const key of stored) if (key.startsWith(RELATED_KEY_PREFIX)) live.add(key);
  }
  memory.prune(live);
  expandedByStyle.value = {
    ...expandedByStyle.value,
    [style]: effectiveExpanded([...expandedByStyle.value[style], ...styleDefaults(style)], memory.entries()),
  };
}

function ensureLoaded() {
  if (!isApi.value || status.value === "loading" || status.value === "ready") {
    return;
  }
  const skeleton = apiSidebarAsset(theme.value.apiSidebarAsset ?? "");
  if (!skeleton) {
    status.value = "error";
    return;
  }
  status.value = "loading";
  loadApiSidebar(withBase(skeleton), "skeleton")
    .then((nodes) => {
      serviceTree.value = nodes;
      return loadActiveChunk();
    })
    .then(() => {
      initStyle(styleKey.value);
      status.value = "ready";
      // A query typed while the skeleton was in flight is already filtering.
      if (filtering.value) loadFilterChunks();
      if (frameworkView.value) loadFrameworkChunks();
      loadRelated();
      syncActive();
      loadOpenChunks();
      revealOnLoad();
    })
    .catch(() => {
      status.value = "error";
    });
}

// Start fetching a closed group's chunk once its heading has stayed in view, with
// the sidebar not scrolling, for PRELOAD_DELAY_MS, so a tap, click or Enter on any
// heading the reader can see usually finds its items loaded. Headings that only
// pass by during a scroll, the reader's or the load-time reveal, fetch nothing.
function preload(key: string) {
  if (filtering.value || status.value !== "ready") return;
  for (const name of unloadedChunks(key, false)) loadChunk(name, true).catch(() => undefined);
}
// Whether a heading's group still misses a chunk. Before the sidebar is ready nothing is known, so it counts.
// The service style checks its own node in the item, so only a package entry is looked up here.
function needsChunks(key: string): boolean {
  if (status.value !== "ready" || filtering.value || styleKey.value !== "package") return true;
  return unloadedPackageChunks(key, false).length > 0;
}

const PRELOAD_DELAY_MS = 100;
const headingKeys = new Map<Element, string>();
const headingTimers = new Map<Element, ReturnType<typeof setTimeout>>();
// Headings in the scroller but under its sticky header: only a scroll or a header resize can uncover them.
const coveredHeadings = new Set<Element>();
let headingObserver: IntersectionObserver | undefined;
let headerObserver: ResizeObserver | undefined;
function clearHeadingTimer(el: Element) {
  const timer = headingTimers.get(el);
  if (timer !== undefined) clearTimeout(timer);
  headingTimers.delete(el);
  coveredHeadings.delete(el);
}
function armHeading(el: Element, delay: number) {
  coveredHeadings.delete(el);
  headingTimers.set(el, setTimeout(() => {
    const still = performance.now() - lastSidebarScroll;
    if (still < PRELOAD_DELAY_MS) {
      armHeading(el, PRELOAD_DELAY_MS - still);
      return;
    }
    headingTimers.delete(el);
    // The observer reports a scroll one frame late and cannot see the sticky header painted over the
    // scroller, so check the heading is visible now. One that has left the scroller is dropped when
    // the observer reports it; one under the header waits for a scroll or a header resize.
    if (!headingInView(el)) {
      coveredHeadings.add(el);
      return;
    }
    const key = headingKeys.get(el);
    if (key !== undefined) preload(key);
    // Nothing is left to fetch for it; a group closed again registers anew.
    unwatchHeading(el);
  }, delay));
}
function rearmCoveredHeadings() {
  for (const el of [...coveredHeadings]) armHeading(el, PRELOAD_DELAY_MS);
}
function headingInView(el: Element): boolean {
  const box = el.getBoundingClientRect();
  const scroller = el.closest(".VPSidebar");
  const scrollerBox = scroller?.getBoundingClientRect();
  const header = scroller?.querySelector<HTMLElement>(".sidebar-header")?.getBoundingClientRect();
  const top = Math.max(0, scrollerBox?.top ?? 0, header?.bottom ?? 0);
  const bottom = Math.min(window.innerHeight, scrollerBox?.bottom ?? window.innerHeight);
  return box.height > 0 && box.bottom > top && box.top < bottom;
}
function onHeadingsSeen(entries: IntersectionObserverEntry[]) {
  for (const entry of entries) {
    const el = entry.target;
    if (!entry.isIntersecting) clearHeadingTimer(el);
    else if (!headingTimers.has(el)) armHeading(el, PRELOAD_DELAY_MS);
  }
}
function watchHeading(el: Element, key: string) {
  if (typeof IntersectionObserver === "undefined" || !needsChunks(key)) return;
  headingObserver ??= new IntersectionObserver(onHeadingsSeen);
  const header = el.closest(".VPSidebar")?.querySelector(".sidebar-header");
  if (!headerObserver && header && typeof ResizeObserver !== "undefined") {
    headerObserver = new ResizeObserver(rearmCoveredHeadings);
    headerObserver.observe(header);
  }
  headingKeys.set(el, key);
  headingObserver.observe(el);
}
function unwatchHeading(el: Element) {
  headingObserver?.unobserve(el);
  headingKeys.delete(el);
  clearHeadingTimer(el);
}

function toggle(key: string, startsClosed = false) {
  // While filtering, a toggle folds or unfolds the group for this filter
  // session only; neither `expanded` nor the store is touched. A service-style
  // group still without its rows (its one chunk loading or failed) is shown
  // closed by the item, so the click fetches instead (joining a fetch in
  // flight), notes the outcome in `failedChunks` so the row can say so, and the
  // group opens by default once the rows are here. A package entry is built from
  // whatever chunks it has and is never shown closed for a missing one, so it
  // folds like any other group.
  if (filtering.value) {
    const missing = styleKey.value === "package" ? undefined : unloadedServiceChunk(key);
    if (missing) {
      loadChunkNoting(missing);
      return;
    }
    filterCollapsed.value = toggleFilterCollapsed(filterCollapsed.value, key, startsClosed);
    return;
  }
  const next = new Set(expanded.value);
  const open = !next.has(key);
  if (open) next.add(key);
  else next.delete(key);
  setExpanded(next);
  // Only an explicit toggle is remembered. syncActive's auto-reveal does
  // not write here, otherwise visiting one deep page would pin its whole
  // ancestor chain open for good.
  collapseMemory.value.set(key, open);
  if (!open) return;
  for (const name of unloadedChunks(key, true)) loadChunk(name).catch(() => undefined);
}

// Unfolds a folded heading for this session, as Locate does: `collapseMemory` is not written, so the stored fold
// comes back on reload. While filtering, a fold lasts for the filter session only, so `toggle` is already that.
function unfoldHeading(foldKey: string) {
  if (filtering.value) {
    if (filterCollapsed.value.has(foldKey)) toggle(foldKey);
    return;
  }
  if (!expanded.value.has(foldKey)) return;
  const next = new Set(expanded.value);
  next.delete(foldKey);
  setExpanded(next);
}

// A style or view switch regroups the data already here: no new skeleton, no
// new status. The new style gets its defaults and stored choices on first
// use, the active page is revealed in it, and the packages it has open fetch
// any chunk they still miss. The Services view, the Framework view and the API
// view share the service style, so a switch between them reveals the page and
// loads what the open groups need without re-initializing the store.
watch([navStyle, servicesView, frameworkView, packagesView, relatedView], () => {
  // Folds made while filtering belong to the tree they were made in, as does the note about a row it pruned.
  filterCollapsed.value = new Set();
  resetFilterNote();
  if (status.value !== "ready") return;
  if (styleKey.value === "package") ensurePackageTree();
  initStyle(styleKey.value);
  if (frameworkView.value) loadFrameworkChunks();
  loadRelated();
  // A switch mid-filter: the new view's filtered tree needs its chunks.
  if (filtering.value) loadFilterChunks();
  syncActive();
  loadOpenChunks();
  nextTick(() => {
    const container = findScrollContainer();
    if (container) scrollActiveIntoView(container);
  });
});

// Fetches one chunk again, clearing its failure first: a package heading's own
// rows, or an open module row (its Try again, or a reopen after a failure). The
// line goes back to loading first, so a repeat failure is a change the live line
// announces.
function retryChunk(name: string) {
  loadChunkNoting(name);
}

// The display language is the shared client-side language selection
// driving every LanguageTabs group. Item labels flip with it in place;
// links, keys, and expansion state stay canonical.
provide("apiSidebar", {
  expanded,
  activePath,
  base,
  toggle,
  keepOpen: (key: string) => {
    filterCollapsed.value = keepOpenWhileFiltering(filterCollapsed.value, key);
  },
  unfoldHeading,
  watchHeading,
  unwatchHeading,
  filtering,
  markWords: computed(() =>
    rankedList.value || relatedFiltered.value ? filterWords(sidebarFilterQuery.value) : [],
  ),
  filterCollapsed,
  displayLang: activeLanguage,
  sticky,
  findScrollContainer,
  servicesView,
  frameworkView,
  packagesView,
  relatedView,
  failedChunks,
  retryFrameworkChunks: () => loadFrameworkChunks(true),
  retryChunk,
  rowPruned,
  announceFilter,
});

onMounted(() => {
  mounted.value = true;
  // Idempotent; the sidebar renders on pages without any LanguageTabs
  // group, so it must hydrate the shared language selection itself.
  initLanguageState();
  // The stored navigation style decides which tree renders first, so read it
  // before the skeleton arrives; no request depends on it.
  initNavStyle();
  window.addEventListener("popstate", onPopState);
  ensureLoaded();
});
onUnmounted(() => {
  jumpToCurrentSwitchNote.value = "";
  window.removeEventListener("popstate", onPopState);
  sticky.detach();
  if (packageCooldown !== undefined) clearTimeout(packageCooldown);
  headingObserver?.disconnect();
  headerObserver?.disconnect();
  coveredHeadings.clear();
  for (const timer of headingTimers.values()) clearTimeout(timer);
  headingTimers.clear();
  headingKeys.clear();
});
// Client-side navigation keeps this component mounted, so react to route
// changes: load on first entry into /api/, and re-open the active branch.
watch(isApi, ensureLoaded);
watch(filtering, (active) => {
  if (active) {
    if (status.value === "ready") loadFilterChunks();
    return;
  }
  // The filter ended (cleared, shortened, or Enter jumped): drop the folds
  // made in the filtered view so the pre-filter tree comes back exactly.
  filterCollapsed.value = new Set();
});
// A chunk is settled once it is loaded or its fetch failed.
const chunkSettled = (name: string) => chunkItems.has(name) || failedChunks.value.has(name);
// Whether the page is outside the showing list view: in Services a page in no service, or one no row of its settled
// (loaded or failed) service lists; in Framework a page that is no row of it. Packages lists every page that has a
// row, and the other views have nowhere to go.
function pageOutsideView(): boolean {
  const view = servicesView.value ? "services" : frameworkView.value ? "framework" : undefined;
  if (!view) return false;
  return locateOutsideView(
    view,
    serviceTree.value,
    view === "services" ? servicesTree.value : frameworkTree.value,
    activePath.value,
    DOCS_PREFIX,
    chunkSettled,
    base.value,
  );
}
// "Locate current page": unfold and reveal an off-screen entry, or flash an entry that is already visible. A page
// outside the showing Explorer view switches to Packages first and then locates the row there, when Packages has a
// row for it; otherwise the press ends in the showing view.
watch(jumpToCurrentRequest, async () => {
  if (!isApi.value || status.value !== "ready") return;
  jumpToCurrentSwitchNote.value = "";
  const path = activePath.value;
  const view = explorerView.value;
  const from = document.activeElement;
  // A press that waits stops if the reader moves to another page, picks another view, starts a filter or moves focus
  // meanwhile, so it never takes focus back from where the reader went.
  const stale = () =>
    path !== activePath.value || view !== explorerView.value || filtering.value || document.activeElement !== from;
  // A page that can have a Framework row, and has none yet, waits for the view's chunks that have not settled yet
  // (one request each, joined when already in flight), so it is not sent to Packages for a list still on its way.
  // This wait skips a chunk whose fetch failed; the library's Try again retries it. Any other page, a scoped
  // package's page or one whose row is already here included, goes at once.
  if (
    frameworkView.value &&
    mayHaveFrameworkRow(serviceTree.value, path, DOCS_PREFIX) &&
    !treeHasLink(frameworkTree.value, path, base.value)
  ) {
    const names = frameworkChunks(serviceTree.value);
    await Promise.all(names.filter((name) => !chunkSettled(name)).map(loadChunkNoted));
  }
  // In Services the question needs the page's own chunk: after a client-side navigation it may still be on its way.
  if (servicesView.value) {
    const own = chunkForPath(serviceTree.value, path, DOCS_PREFIX);
    if (own !== undefined && !chunkSettled(own)) await loadActiveChunk();
  }
  // A press that waited stops here if the reader moved on, so locateActive never takes focus back from them.
  if (stale()) return;
  if (!pageOutsideView() && !packagesView.value) return locateActive();
  // Packages is the last place to look, so the page's own chunk is fetched first (again, if it failed). A page that
  // Packages has no row for (no chunk owns it, or its own list did not load) stays in the showing view and the line
  // stays empty, rather than claiming a row was shown. An overview page the skeleton flags has its row without a chunk.
  await loadActiveChunk();
  if (stale()) return;
  if (!treeHasLink(packagesViewTree(serviceTree.value), path, base.value)) return;
  // Asked again: the fetch may have brought the page's row into the showing view.
  if (!pageOutsideView()) return locateActive();
  setExplorerView("packages");
  jumpToCurrentSwitchNote.value = SHOWN_IN_PACKAGES;
  // The view switch regroups the tree and reveals the page (the watcher above); locate once it has rendered.
  await nextTick();
  locateActive();
});
function locateActive() {
  const container = findScrollContainer();
  const active = container?.querySelector<HTMLElement>(".api-sidebar-link.active");
  if (container && active) {
    flashActive(active);
    const visible = scrollActiveIntoView(container);
    active.focus({ preventScroll: true });
    if (visible) return;
  }
  loadActiveChunk().then(() => {
    syncActive();
    // A heading the reader folded hides the page's row; Locate unfolds the headings around it for this session
    // (the stored fold is left as it is).
    const folds = [...activeAncestorKeys(tree.value, activePath.value, base.value)].map(headingFoldKey);
    if (folds.some((key) => expanded.value.has(key))) {
      const next = new Set(expanded.value);
      for (const key of folds) next.delete(key);
      setExpanded(next);
    }
    nextTick(() => {
      const nextContainer = findScrollContainer();
      if (!nextContainer) return;
      const nextActive = nextContainer.querySelector<HTMLElement>(".api-sidebar-link.active");
      if (!nextActive) return;
      scrollActiveIntoView(nextContainer);
      nextActive.focus({ preventScroll: true });
    });
  });
}
// A view picked on the rail ends any note but the one Locate's own switch to Packages just set.
watch(explorerView, (view) => {
  if (view !== "packages" || jumpToCurrentSwitchNote.value !== SHOWN_IN_PACKAGES) jumpToCurrentSwitchNote.value = "";
});
watch(activePath, (next, prev) => {
  jumpToCurrentSwitchNote.value = "";
  const wasTraversal = traversal;
  traversal = false;
  // Snapshot the outgoing page's position even when no scroll event fired
  // there (flush is 'pre': the old DOM — and container — is still mounted).
  if (scrollContainer && (prev === API_SECTION || prev.startsWith(`${API_SECTION}/`))) {
    scrollMemory.value.save(prev, scrollContainer.scrollTop);
  }
  syncActive();
  if (!isApi.value) return;
  if (status.value === "ready") {
    loadActiveChunk().then(syncActive);
    // A Framework chunk whose fetch failed gets another try on the next page.
    if (frameworkView.value) loadFrameworkChunks();
    loadRelated();
  }
  nextTick(() => {
    const container = findScrollContainer();
    if (!container) return;
    if (wasTraversal) {
      // Back/forward: put the sidebar where it was on that page. Forward
      // (link) navigation deliberately restores nothing.
      const saved = scrollMemory.value.get(next);
      if (saved !== undefined) {
        container.scrollTop = saved;
      }
    }
  });
});
</script>

<template>
  <div
    v-if="isApi"
    ref="rootEl"
    class="api-sidebar"
    :class="{
      'services-view': servicesView,
      'framework-view': frameworkView,
      'packages-view': packagesView,
      'related-view': relatedView,
      'list-view': listView,
      filtering,
    }"
  >
    <p v-if="status === 'loading' || status === 'idle'" class="api-sidebar-status">
      Loading API index…
    </p>
    <p v-else-if="status === 'error'" class="api-sidebar-status">
      Could not load the API index.
      <a :href="pageHref(API_ROOT)">Browse the API reference →</a>
    </p>
    <!-- While filtering the root keeps one live line: `No matching entries` over an empty tree, otherwise the
         note about a row kept unsearched that the filter pruned once its rows came, shown while it says so (a
         sighted reader sees where the row went too), otherwise what a row the reader asked for a fetch has to say,
         clipped since the row shows it itself; clipped too while it has nothing to say. -->
    <p
      v-else-if="filtering"
      class="api-sidebar-status"
      :class="{
        'api-sidebar-status-quiet': (displayTree.length > 0 && !filterNote) || settingsHideAll || relatedPending,
      }"
      role="status"
    >
      <!-- When the settings hide every match, the status line under the filter box says so and offers them. While
           the Related view's file is loading or has failed, that view's own line below says so. -->
      <template v-if="settingsHideAll || relatedPending" />
      <template v-else-if="displayTree.length === 0">No matching entries</template>
      <template v-else>{{ filterNote || filterAnnouncement }}</template>
    </p>
    <!-- The Services view lists the services themselves as the roots, at the
         depth they have under the preview-off tree's Services heading, so their rows
         indent as they do there. The Framework view's roots are its library
         headings, whose rows sit one level in, at the depth of a service's. -->
    <nav
      v-if="status === 'ready' && ((!filtering && !relatedView) || displayTree.length > 0)"
      class="api-sidebar-nav"
      :aria-label="navLabel"
    >
      <ul class="api-sidebar-list">
        <ApiSidebarItem
          v-for="node in displayTree"
          :key="node.text"
          :node="node"
          :parent-key="''"
          :depth="listView ? 1 : 0"
        />
      </ul>
    </nav>
    <!-- The Related view's one line in place of its rows: nothing related to the type, no type on the page, the
         rows still loading or not loaded, or every row hidden by the Filter settings, which the first button opens
         and `Show all` brings back by turning on the settings that hide them. A status line like
         `No matching entries`, so it takes that line's style. It is one element that stays mounted while the view
         is open and changes only its words, so each change is announced and a retry has a place to put focus;
         with nothing to say it is clipped. -->
    <p
      v-if="relatedView && status === 'ready'"
      ref="relatedLineEl"
      class="api-sidebar-status related-line"
      :class="{ 'api-sidebar-status-quiet': !relatedLine && !relatedFailed && relatedAllHidden === 0 }"
      role="status"
      tabindex="-1"
    >
      <template v-if="relatedLine">{{ relatedLine }}</template>
      <template v-else-if="relatedFailed"
        >Could not load this list.
        <button ref="relatedRetryEl" type="button" class="api-sidebar-retry" @click="retryRelated">
          Try again
        </button></template
      >
      <template v-else-if="relatedAllHidden > 0">
        <button type="button" class="filter-status-hidden" @click="openFilterSettings(true)">
          {{ relatedAllHidden }} hidden by settings
        </button>
        <button
          type="button"
          class="filter-status-hidden filter-status-show-all"
          aria-label="Show all hidden related rows"
          @click="showAllHidden(relatedResult?.hiddenFacts ?? [], $event)"
        >
          Show all
        </button>
      </template>
    </p>
    <!-- The end line: the same text has more results in Packages. Pressing it shows them there. -->
    <div v-if="status === 'ready' && morePackageResults > 0" class="filter-end-line">
      <button type="button" class="filter-end-line-button" @click="showInPackages">
        {{ morePackageResults }} more {{ morePackageResults === 1 ? "result" : "results" }} in Packages
      </button>
    </div>
  </div>
</template>
