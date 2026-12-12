<!--
  "Favorites" quick-access section rendered at the top of the sidebar via the
  default theme's `sidebar-nav-before` layout slot. Populated in onMounted to
  avoid hydration mismatches on a statically generated site.

  Collapsible and collapsed by default: the section sits above the primary
  FRAMEWORK/SERVICES tree, so an always-open list would push the tree down. The
  header is a real disclosure button with the same aria contract and caret as the
  nav tree's own groups; the count stays visible while collapsed for
  discoverability.

  With the Explorer preview on, the section moves out of the sidebar tree and becomes
  the Favorites view: a grouped list, one group per AWS service category, which
  the reader can regroup, rename and fold. Each row names its page's service, so
  two favorites with the same name tell apart. Removals and group deletions are
  undoable from a toast. The preview-off sidebar keeps the flat list and its own
  stored collapsed state.
-->
<script setup lang="ts">
import { useData, useRoute, withBase } from "vitepress";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { API_ROOT } from "../../../src/site-routes";
import { apiSidebarAsset, loadApiSidebar, type ApiSidebarNode } from "./api-sidebar";
import { initExplorerListMode, listIsColumn } from "./explorer-list-mode";
import { explorerCollapsed, explorerPreview, explorerView } from "./explorer-preview";
import { focusMode } from "./focus-mode";
import {
  favoritesStore,
  GROUP_NAME_MAX_LENGTH,
  pageId,
  readCollapsed,
  serviceNameFor,
  UNGROUPED,
  writeCollapsed,
  type FavoriteEntry,
  type FavoriteGroup,
  type FavoritesUndo,
} from "./favorites";
import { pageHref } from "./page-href";
import { TOOLTIP_DISMISS_EVENT } from "./type-tooltips";
// The rules only this component's markup matches. VitePress builds one
// stylesheet for the site, so this is for reading, not for loading.
import "./favorites-reorder.css";

/** How long an Undo offer stays, in milliseconds. */
const TOAST_MS = 8000;

/** The gap the toast keeps from the bottom of the sidebar, as the CSS sets it. */
const TOAST_GAP = 16;

/** The gap the Reorder bar keeps below itself, as the CSS sets it. */
const REORDER_BAR_GAP = 8;

/** Which menu is open: a row's (by page path) or a group heading's (by name). */
interface OpenMenu {
  kind: "row" | "group";
  key: string;
  /** `groups` is the "Move to group" level of a row menu. */
  level: "menu" | "groups";
}

/** An inline name field: a new group, or a rename of one. */
interface NameField {
  mode: "create" | "rename";
  /** The group being renamed, or the favorite a new group is being made for. */
  target?: string;
  value: string;
  error: string;
}

const route = useRoute();
const { theme } = useData();

const entries = ref<readonly FavoriteEntry[]>([]);
const groups = ref<FavoriteGroup[]>([]);
// Collapsed until storage says otherwise, and read in onMounted with the
// entries: reading it during setup would run on the server too, where
// there is no localStorage, and a first paint that disagreed with the
// stored choice would flicker.
const collapsed = ref(true);
// Gated on mount, like the entries, so a stored preview choice never disagrees with the server render.
const mounted = ref(false);
const openMenu = ref<OpenMenu | null>(null);
/** Whether the open menu panel had to flip above its button for want of room below. */
const menuAbove = ref(false);

/**
 * Whether the view has just used an Escape. The sidebar closes the phone
 * drawer on the key's *release*, so swallowing the keydown is not enough.
 */
let escapeUsed = false;

/**
 * Keeps the Escape that closed a menu or a name field from also closing the
 * drawer the view sits in. An Escape the view did not use still reaches the
 * sidebar, so a reader with nothing open can still close the drawer with it.
 */
function keepEscape(event: KeyboardEvent): void {
  if (!escapeUsed) {
    return;
  }
  escapeUsed = false;
  event.stopPropagation();
}

/**
 * Forgets a press whose release never came, which is what a window losing
 * focus between the two leaves behind. Without this the next Escape would be
 * swallowed and the drawer would refuse to close.
 */
function forgetEscape(): void {
  escapeUsed = false;
}
const nameField = ref<NameField | null>(null);
const toast = ref<{
  text: string;
  undo: FavoritesUndo;
  focus: string;
  /** The store revision this offer belongs to; a later change withdraws it. */
  revision: number;
} | null>(null);
const announcement = ref("");
/** Service name per page path, from the Explorer's own Framework and Services lists. */
const services = ref<Record<string, string>>({});
/** A touch screen has no keys to press, so the Undo shortcut is not offered there. */
const touchOnly = ref(false);

const viewMode = computed(
  () => mounted.value && explorerPreview.value === "on" && route.path.includes(API_ROOT),
);
const viewShown = computed(() => viewMode.value && explorerView.value === "favorites");
const visible = computed(() =>
  viewMode.value
    ? viewShown.value
    : route.path.includes(API_ROOT) && entries.value.length > 0,
);
/** The Undo shortcut is shown only where there are keys to press it on. */
const shortcutShown = computed(() => !touchOnly.value);
// Apple platforms press Command for Undo, and macOS writes it ⌘Z; they also
// spell Alt as ⌥, so the menu hints read that way there. The chip is
// aria-hidden, so the symbol is never spoken; the hint says the word, which a
// screen reader reads whole where it would spell out "Cmd". Read in onMounted,
// so the server render and first client render agree on the Ctrl+Z spelling.
const applePlatform = ref(false);
const undoKeyChip = computed(() => (applePlatform.value ? "⌘Z" : "Ctrl+Z"));
const undoKeySpoken = computed(() => (applePlatform.value ? "Command+Z" : "Ctrl+Z"));

const moveUpHint = computed(() => (applePlatform.value ? "⌥↑" : "Alt+↑"));
const moveDownHint = computed(() => (applePlatform.value ? "⌥↓" : "Alt+↓"));

/**
 * The Alt chord is announced only where the visible key hints are shown. A
 * screen without hover has the arrow buttons of Reorder mode instead, and
 * usually no key to press the chord on.
 */
const moveChord = computed(() =>
  shortcutShown.value ? "Alt+ArrowUp Alt+ArrowDown" : undefined,
);

/** How far a pointer travels before a press becomes a drag. */
const DRAG_SLOP = 4;

/** How far the dragged card is inset from the left of the view's column. */
const DRAG_CARD_INSET = 24;

/** How close to the edge of the scroller the pointer auto-scrolls it, and how fast at most. */
const DRAG_EDGE = 40;
const DRAG_SPEED = 12;

/** The same edge in Reorder mode, where a finger aims less precisely than a pointer. */
const DRAG_EDGE_MODE = 48;

/** How long a finger rests on a row in Reorder mode before it carries the row. */
const HOLD_MS = 500;

/** How far that finger may wander and still be resting, which is more than a pointer's slop. */
const HOLD_SLOP = 10;

/** The row being dragged, drawn as a card that follows the pointer. */
const drag = ref<{ path: string; title: string; service?: string; x: number; y: number } | null>(null);
/** Where the drop would land: an index inside a group, or a whole group when its heading takes it. */
const dropAt = ref<{ group: string; index: number } | null>(null);
const dropGroup = ref<string | null>(null);

let pending: { path: string; pointerId: number; y: number } | undefined;
/** A finger resting on a row in Reorder mode, and the view its moves are read on. */
let hold:
  | { path: string; id: number; x: number; y: number; timer: number; view: HTMLElement }
  | undefined;
let scrollTimer: number | undefined;
let drawerWatch: MutationObserver | undefined;

let unsubscribe: (() => void) | undefined;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastLeft = TOAST_MS;

const noHover =
  typeof window === "undefined" || !window.matchMedia
    ? undefined
    : window.matchMedia("(hover: none)");

/**
 * Below 960px, where Reorder mode is offered whatever the input. Whether the list is the drawer there is
 * `listIsColumn` (explorer-list-mode.ts): in focus mode from 600px it is a column.
 */
const narrowWidth =
  typeof window === "undefined" || !window.matchMedia
    ? undefined
    : window.matchMedia("(max-width: 959px)");

function onHoverChange(event: MediaQueryListEvent): void {
  touchOnly.value = event.matches;
  // A wide screen that gains a pointer, a 2-in-1 with a trackpad attached,
  // leaves the mode the way a widening pointer window does: the taller rows
  // and the finger-sized areas are gone there.
  if (!event.matches && reordering.value && !narrowWidth?.matches) {
    leaveMode();
  }
}

function refresh(): void {
  entries.value = favoritesStore().list();
  groups.value = favoritesStore().grouped();
  // Undo restores the state the action changed, so it must not survive a
  // later change — a move, a group edit, a star on this page or in another
  // tab — which it would otherwise throw away.
  if (toast.value && toast.value.revision !== favoritesStore().revision()) {
    dismissToast();
  }
}

onMounted(() => {
  mounted.value = true;
  initExplorerListMode();
  refresh();
  collapsed.value = readCollapsed(
    typeof localStorage === "undefined" ? undefined : localStorage,
  );
  unsubscribe = favoritesStore().subscribe(refresh);
  loadServices();
  touchOnly.value = noHover?.matches ?? false;
  applePlatform.value = /mac|iphone|ipad|ipod/i.test(
    navigator.platform || navigator.userAgent,
  );
  noHover?.addEventListener("change", onHoverChange);
  narrowWidth?.addEventListener("change", onNarrowWidthChange);
  watchDrawer();
  document.addEventListener("pointerdown", onOutsidePointerDown);
  document.addEventListener("keydown", onDocumentKey);
  window.addEventListener("blur", forgetEscape);
});
/** A tap or click outside an open menu closes it, which Escape alone cannot do on a touch screen. */
function onOutsidePointerDown(event: PointerEvent): void {
  if (!openMenu.value) {
    return;
  }
  const target = event.target;
  if (
    target instanceof Element &&
    (target.closest(".favorites-menu") || target.closest("[data-fav-actions]"))
  ) {
    return;
  }
  openMenu.value = null;
}

onUnmounted(() => {
  unsubscribe?.();
  clearToastTimer();
  // A drag in hand would otherwise keep its window listeners and its scroll
  // timer after the view has gone.
  endDrag();
  noHover?.removeEventListener("change", onHoverChange);
  narrowWidth?.removeEventListener("change", onNarrowWidthChange);
  drawerWatch?.disconnect();
  drawerWatch = undefined;
  if (typeof document !== "undefined") {
    document.removeEventListener("pointerdown", onOutsidePointerDown);
    document.removeEventListener("keydown", onDocumentKey);
    window.removeEventListener("blur", forgetEscape);
    const scroller = document.querySelector<HTMLElement>(".VPSidebar");
    if (scroller) {
      scroller.style.scrollPaddingBottom = "";
      scroller.style.removeProperty("--fv-reorder-pad");
    }
  }
});

/** The skeleton's sections once fetched, so a page starred later still gets its service name. */
let sectionsLoaded: ApiSidebarNode[] | undefined;

/**
 * The service names, read from the generated sidebar skeleton the Explorer
 * already fetches. `loadApiSidebar` memoizes by key, so the view costs no
 * extra request when the API tree has loaded the same asset.
 */
function loadServices(): void {
  const asset = apiSidebarAsset(theme.value.apiSidebarAsset ?? "");
  if (!asset) {
    return;
  }
  loadApiSidebar(withBase(asset), "skeleton")
    .then((sections: ApiSidebarNode[]) => {
      const next: Record<string, string> = {};
      for (const entry of favoritesStore().list()) {
        const name = serviceNameFor(entry.path, sections);
        if (name) {
          next[entry.path] = name;
        }
      }
      services.value = next;
      sectionsLoaded = sections;
    })
    .catch(() => {
      // No service names this session; the rows still carry their titles.
    });
}

function serviceOf(entry: FavoriteEntry): string | undefined {
  const known = services.value[entry.path];
  if (known) {
    return known;
  }
  // A page starred after the skeleton arrived.
  return sectionsLoaded ? serviceNameFor(entry.path, sectionsLoaded) : undefined;
}

/**
 * The row's name for a control or a message. Two favorites can carry the same
 * title — a `CfnStage` from two API Gateway modules, say — so the service goes
 * in the name a screen reader reads, not only in the row's own text.
 */
function rowName(entry: FavoriteEntry): string {
  const service = serviceOf(entry);
  return service ? `${entry.title} (${service})` : entry.title;
}

function linkFor(entry: FavoriteEntry): string {
  return pageHref(entry.path);
}

function unstar(entry: FavoriteEntry): void {
  favoritesStore().remove(entry.path);
}

function toggle(): void {
  collapsed.value = !collapsed.value;
  writeCollapsed(
    collapsed.value,
    typeof localStorage === "undefined" ? undefined : localStorage,
  );
}

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

function isCollapsed(name: string): boolean {
  return favoritesStore().isGroupCollapsed(name);
}

function toggleGroup(name: string): void {
  favoritesStore().setGroupCollapsed(name, !isCollapsed(name));
}

function groupTargets(): string[] {
  return favoritesStore().groupNames();
}

function groupOf(entry: FavoriteEntry): string {
  return favoritesStore().groupOf(entry);
}

// ---------------------------------------------------------------------------
// Menus
// ---------------------------------------------------------------------------

function menuOpen(kind: OpenMenu["kind"], key: string): boolean {
  return openMenu.value?.kind === kind && openMenu.value.key === key;
}

function openFor(kind: OpenMenu["kind"], key: string): void {
  openMenu.value = { kind, key, level: "menu" };
  focusFirstItem();
}

function closeMenu(focusKey?: string): void {
  openMenu.value = null;
  if (focusKey) {
    focus(`[data-fav-actions="${cssEscape(focusKey)}"]`);
  }
}

function toggleFor(kind: OpenMenu["kind"], key: string): void {
  if (menuOpen(kind, key)) {
    closeMenu(key);
  } else {
    openFor(kind, key);
  }
}

function showGroupLevel(): void {
  if (openMenu.value) {
    openMenu.value = { ...openMenu.value, level: "groups" };
    focusFirstItem();
  }
}

function showMenuLevel(): void {
  if (openMenu.value) {
    openMenu.value = { ...openMenu.value, level: "menu" };
    // Back to the item that opened the group list, not to the top of the menu:
    // that is where the reader was.
    void nextTick(() => {
      const panel = document.querySelector<HTMLElement>(".favorites-menu");
      const opener = panel?.querySelector<HTMLElement>('[aria-haspopup="menu"]');
      if (opener) {
        opener.focus();
        return;
      }
      focusFirstItem();
    });
  }
}

/** Arrow, Home, End and Escape inside an open menu. */
function onMenuKey(event: KeyboardEvent, key: string): void {
  const items = menuItems(event.currentTarget as HTMLElement);
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = (index + step + items.length) % items.length;
    items[next]?.focus();
  } else if (event.key === "Home") {
    event.preventDefault();
    items[0]?.focus();
  } else if (event.key === "End") {
    event.preventDefault();
    items[items.length - 1]?.focus();
  } else if (event.key === "Escape") {
    event.preventDefault();
    // Kept from the sidebar, which would otherwise close the whole phone
    // drawer the menu sits in.
    event.stopPropagation();
    escapeUsed = true;
    if (openMenu.value?.level === "groups") {
      showMenuLevel();
    } else {
      closeMenu(key);
    }
  } else if (event.key === "ArrowLeft" && openMenu.value?.level === "groups") {
    event.preventDefault();
    showMenuLevel();
  } else if (event.key === "Tab") {
    // Focus first, or the browser is left recovering from a removed element
    // and Tab moves from wherever it decides that was.
    focus(`[data-fav-actions="${cssEscape(key)}"]`);
    openMenu.value = null;
  }
}

function menuItems(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
}

function focusFirstItem(): void {
  void nextTick(() => {
    const panel = document.querySelector<HTMLElement>(".favorites-menu");
    if (!panel) {
      return;
    }
    placeMenu(panel);
    // After the placement has rendered, so focusing cannot scroll the panel
    // into view and hide the fact that it had no room.
    void nextTick(() => menuItems(panel)[0]?.focus());
  });
}

/**
 * Open the panel upwards when it would run past the bottom of the sidebar it
 * scrolls in and it fits in the room above, so the last rows of a long list —
 * and the taller group list on a phone — do not hide their own items below the
 * fold. The room above counts what scrolling up can bring into view; a panel
 * taller than that would put its first items past the top of the scroller,
 * where nothing can reach them, so it is left below instead, where the
 * scroller can follow it.
 *
 * Measured from the button rather than from the panel: the panel's own box
 * already carries whichever placement is current, so reading it would answer
 * the question it is being asked.
 */
function placeMenu(panel: HTMLElement): void {
  const scroller = panel.closest(".VPSidebar");
  const anchor = panel.parentElement;
  if (!scroller || !anchor) {
    menuAbove.value = false;
    return;
  }
  const box = scroller.getBoundingClientRect();
  const button = anchor.getBoundingClientRect();
  const below = box.bottom - button.bottom;
  const above = button.top - box.top + scroller.scrollTop;
  // The 2px is the gap the placement leaves between panel and button.
  menuAbove.value = panel.offsetHeight > below && panel.offsetHeight + 2 <= above;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function removeEntry(entry: FavoriteEntry): void {
  const group = groupOf(entry);
  const neighbor = neighborOf(entry, group);
  // Read while the old list stands: the group may not survive the removal.
  const at = groups.value.findIndex((g) => g.name === group);
  const nearGroup = groups.value[at + 1]?.name ?? groups.value[at - 1]?.name;
  const undo = favoritesStore().snapshot();
  closeMenu();
  favoritesStore().remove(entry.path);
  showToast(`Removed “${rowName(entry)}” from Favorites.`, undo, entry.path);
  focusAfter(neighbor, group, nearGroup);
}

/**
 * Keep focus on the control the reader is using. A reorder re-renders the row
 * or group, and a node that moves — or is built again in another group's list
 * — loses focus, which would strand a reader mid-way through a run of presses.
 */
function keepFocus(): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !isInView(active)) {
    return;
  }
  const selector = focusSelector(active);
  if (selector) {
    void nextTick(() => focus(selector));
  }
}

/** A selector that finds the focused control again once the view has re-rendered. */
function focusSelector(element: HTMLElement): string | undefined {
  const { favLink, favActions, favGroup } = element.dataset;
  if (favLink) {
    return `[data-fav-link="${cssEscape(favLink)}"]`;
  }
  if (favActions) {
    return `[data-fav-actions="${cssEscape(favActions)}"]`;
  }
  if (favGroup) {
    return `[data-fav-group="${cssEscape(favGroup)}"]`;
  }
  const row = element.closest<HTMLElement>("[data-fav-row]")?.dataset.favRow;
  return row && element.classList.contains("favorites-remove")
    ? `[data-fav-row="${cssEscape(row)}"] .favorites-remove`
    : undefined;
}

/**
 * Move a row one place, which also carries it into the group above or below at
 * the edges. A reorder offers no Undo of its own: the same control moves the
 * row on again. A step that empties a map group does remove it, since an empty
 * map group does not show, and that one the step cannot take back. It does end
 * an open offer, whose Undo would take the move back with it.
 */
function moveRowBy(entry: FavoriteEntry, delta: -1 | 1): void {
  const result = favoritesStore().moveRow(entry.path, delta);
  if (!result) {
    announce(`${rowName(entry)} is already ${delta === -1 ? "first" : "last"}.`);
    return;
  }
  keepFocus();
  dismissToast();
  announce(
    result.crossed
      ? `Moved ${rowName(entry)} to ${result.group}, ${result.index} of ${result.total}.`
      : `${rowName(entry)}, ${result.index} of ${result.total} in ${result.group}.`,
  );
}

/** Move a named group one place. Ungrouped is always last and says so. */
function moveGroupBy(name: string, delta: -1 | 1): void {
  if (name === UNGROUPED) {
    announce(`${UNGROUPED} is always last.`);
    return;
  }
  const result = favoritesStore().moveGroup(name, delta);
  if (!result) {
    announce(`${name} is already ${delta === -1 ? "first" : "last"}.`);
    return;
  }
  keepFocus();
  dismissToast();
  announce(`${name}, group ${result.index} of ${result.total}.`);
}

/** Whether a row has anywhere to go: a neighboring row, or a neighboring group, empty or not. */
function rowCanMove(entry: FavoriteEntry, delta: -1 | 1): boolean {
  const list = groups.value;
  const from = list.findIndex((g) => g.entries.some((e) => e.path === entry.path));
  if (from === -1) {
    return false;
  }
  const at = list[from].entries.findIndex((e) => e.path === entry.path);
  return delta === -1
    ? at > 0 || from > 0
    : at < list[from].entries.length - 1 || from < list.length - 1;
}

/** Whether a named group has anywhere to go. Ungrouped never moves. */
function groupCanMove(name: string, delta: -1 | 1): boolean {
  if (name === UNGROUPED) {
    return false;
  }
  const named = groups.value.map((g) => g.name).filter((n) => n !== UNGROUPED);
  const at = named.indexOf(name);
  return delta === -1 ? at > 0 : at !== -1 && at < named.length - 1;
}

/** Move a row from a menu item, then hand focus back to the button that opened it. */
function moveRowFromMenu(entry: FavoriteEntry, delta: -1 | 1): void {
  if (!rowCanMove(entry, delta)) {
    return;
  }
  closeMenu();
  moveRowBy(entry, delta);
  // After the move has rendered: the row's own node is what moves, and a node
  // the browser moves loses focus.
  void nextTick(() => focus(`[data-fav-actions="${cssEscape(entry.path)}"]`));
}

function moveGroupFromMenu(name: string, delta: -1 | 1): void {
  if (!groupCanMove(name, delta)) {
    return;
  }
  closeMenu();
  moveGroupBy(name, delta);
  void nextTick(() => focus(`[data-fav-actions="${cssEscape(name)}"]`));
}

// ---------------------------------------------------------------------------
// Reorder mode (screens with no hover, and narrow windows)
// ---------------------------------------------------------------------------

/**
 * A screen with no hover has no handle to reveal at rest, so the whole view
 * enters a mode instead. A narrow window with a pointer gets it too, where the
 * head has no room for the tools beside the heading.
 */
const reordering = ref(false);

function startReorder(): void {
  reordering.value = true;
  closeMenu();
  // A name field the mode would strip of its controls, leaving a reader's
  // Escape with nowhere to send focus.
  nameField.value = null;
  announce("Reorder mode. Use the up and down buttons on each row and group.");
  void nextTick(() => {
    document.querySelector<HTMLElement>(".favorites-section .favorites-reorder-done")?.focus();
  });
}

function endReorder(): void {
  if (!reordering.value) {
    return;
  }
  reordering.value = false;
  announce("Reorder mode off.");
  void nextTick(() => {
    focus(".favorites-reorder");
  });
}

/**
 * Leave the mode by Escape. A reader holding a control the mode drew keeps
 * their place in the list, since the Reorder button is at the top and a long
 * list would lose them; from anywhere else, Done and Escape agree.
 */
function endReorderByKey(): void {
  const active = document.activeElement;
  const row =
    active instanceof HTMLElement
      ? active.closest<HTMLElement>("[data-fav-row]")?.dataset.favRow
      : undefined;
  const group =
    active instanceof HTMLElement
      ? active.closest<HTMLElement>("[data-fav-group-name]")?.dataset.favGroupName
      : undefined;
  if (row === undefined && group === undefined) {
    endReorder();
    return;
  }
  reordering.value = false;
  announce("Reorder mode off.");
  void nextTick(() => {
    if (row && focus(`[data-fav-link="${cssEscape(row)}"]`)) {
      return;
    }
    if (group && focus(`[data-fav-group="${cssEscape(group)}"]`)) {
      return;
    }
    focus(".favorites-reorder");
  });
}

// Leaving the Favorites view ends the mode: it is about this list and is never
// stored.
watch(viewShown, (shown) => {
  if (!shown) {
    reordering.value = false;
  }
});

// A page the reader follows a link to is a new list to read, not one to
// arrange. The drawer closing covers this below the breakpoint; a screen with
// no hover and no drawer needs it said here.
watch(
  () => route.path,
  () => {
    reordering.value = false;
  },
);

/**
 * Below 960px, hiding the list ends the mode. A reader who showed it again
 * would otherwise meet a list whose titles are plain text, with nothing on the
 * screen saying why they no longer open. Where the list is the drawer, it is
 * hidden when the drawer closes: this observer. Where it is a column (focus
 * mode from 600px), it is hidden when the column collapses, and when focus
 * mode is turned off: the watcher below. A list that only changes form when
 * the window crosses 600px stays shown, and the mode stays on. Outside focus
 * mode a window that narrows past 960px keeps the mode for its drawer.
 */
function watchDrawer(): void {
  const sidebar = document.querySelector(".VPSidebar");
  if (!sidebar || typeof MutationObserver === "undefined") {
    return;
  }
  drawerWatch = new MutationObserver(() => {
    // The column is never `open`, so a class change on it is not the drawer closing.
    if (reordering.value && !listIsColumn.value && !sidebar.classList.contains("open")) {
      reordering.value = false;
    }
  });
  drawerWatch.observe(sidebar, { attributes: true, attributeFilter: ["class"] });
}

// Turning focus mode on over an open drawer from 600px lands here too: the list becomes a column and collapses in
// the same step, before the drawer has lost its `open` class.
watch([listIsColumn, explorerCollapsed, focusMode], ([column, collapsed], [wasColumn, , wasFocusMode]) => {
  if (!reordering.value || !narrowWidth?.matches) {
    return;
  }
  if (column) {
    if (collapsed === "on") {
      reordering.value = false;
    }
    return;
  }
  // Only the focus mode column counts here. A window that narrows past 960px outside focus mode also stops being a
  // column, and the mode stays on in its drawer: a touch screen turned to portrait has no other way to reorder.
  if (!wasColumn || !wasFocusMode) {
    return;
  }
  // The focus mode column became the drawer: the window narrowed past 600px, or focus mode was turned off. A drawer
  // that is opening has its `open` class a moment later; one that did not open (the reader's focus was on the page,
  // or focus mode is off) has hidden the list.
  setTimeout(() => {
    if (reordering.value && !listIsColumn.value && !document.querySelector(".VPSidebar.open")) {
      reordering.value = false;
    }
  });
});

/**
 * The mode belongs to a screen with no hover, at any width, and to a narrow
 * window where the Reorder button shows. A window with a pointer that grows
 * to 960px leaves the mode: there the handle, the keys and the
 * menu items take over, and the taller rows and finger-sized areas go with it.
 * Focus goes to the row or heading the reader was on, since the control they
 * held is one the mode drew.
 */
function onNarrowWidthChange(event: MediaQueryListEvent): void {
  if (event.matches || !reordering.value || touchOnly.value) {
    return;
  }
  leaveMode();
}

/**
 * Leave the mode and hand focus to the row or heading the reader was on, since
 * the control they held is one the mode drew.
 */
function leaveMode(): void {
  const active = document.activeElement;
  const held = isInView(active);
  const row =
    active instanceof HTMLElement
      ? active.closest<HTMLElement>("[data-fav-row]")?.dataset.favRow
      : undefined;
  const group =
    active instanceof HTMLElement
      ? active.closest<HTMLElement>("[data-fav-group-name]")?.dataset.favGroupName
      : undefined;
  reordering.value = false;
  if (!held) {
    return;
  }
  void nextTick(() => {
    if (row && focus(`[data-fav-link="${cssEscape(row)}"]`)) {
      return;
    }
    if (group && focus(`[data-fav-group="${cssEscape(group)}"]`)) {
      return;
    }
    focus(".favorites-new-group");
  });
}

/**
 * While the bar is pinned to the top of the sidebar, the sidebar keeps its
 * height clear when it scrolls something into view. Without that, a button
 * under the bar counts as visible, nothing scrolls, and a keyboard reader
 * focuses a control they cannot see. The height goes into a property of this
 * view's own, which a stylesheet rule reads: `scroll-padding-top` itself is
 * written inline by the sticky headings, and the grouped view sets it to 0.
 */
watch(reordering, (on) => {
  void nextTick(() => {
    const scroller = document.querySelector<HTMLElement>(".VPSidebar");
    if (!scroller) {
      return;
    }
    const bar = document.querySelector<HTMLElement>(".favorites-section .favorites-reorder-bar");
    if (on && bar) {
      scroller.style.setProperty("--fv-reorder-pad", `${bar.offsetHeight + REORDER_BAR_GAP}px`);
    } else {
      scroller.style.removeProperty("--fv-reorder-pad");
    }
  });
});

/**
 * The mode can end while a finger still holds or carries a row, by Escape, by
 * Done, by the backdrop, by a widening window or by leaving the view. The row
 * goes back: lifting the finger must not reorder a list that has left the mode.
 * This runs before the title span is swapped back to a link.
 */
watch(reordering, (on) => {
  if (!on && hold) {
    cancelDrag();
  }
});

/**
 * One press of an arrow button in Reorder mode. Focus stays on the button, or
 * crosses to its partner when the press used up the only direction left.
 */
function stepRow(entry: FavoriteEntry, delta: -1 | 1): void {
  if (!rowCanMove(entry, delta)) {
    return;
  }
  moveRowBy(entry, delta);
  void nextTick(() => {
    const row = document.querySelector<HTMLElement>(
      `.favorites-section [data-fav-row="${cssEscape(entry.path)}"]`,
    );
    const buttons = [...(row?.querySelectorAll<HTMLElement>(".favorites-step") ?? [])];
    const want = delta === -1 ? buttons[0] : buttons[1];
    const other = delta === -1 ? buttons[1] : buttons[0];
    (want?.getAttribute("aria-disabled") === "true" ? other : want)?.focus();
  });
}

function stepGroup(name: string, delta: -1 | 1): void {
  if (!groupCanMove(name, delta)) {
    return;
  }
  moveGroupBy(name, delta);
  void nextTick(() => {
    const head = document.querySelector<HTMLElement>(
      `.favorites-section [data-fav-group-name="${cssEscape(name)}"] .favorites-group-head`,
    );
    const buttons = [...(head?.querySelectorAll<HTMLElement>(".favorites-step") ?? [])];
    const want = delta === -1 ? buttons[0] : buttons[1];
    const other = delta === -1 ? buttons[1] : buttons[0];
    (want?.getAttribute("aria-disabled") === "true" ? other : want)?.focus();
  });
}

// ---------------------------------------------------------------------------
// Dragging a row
// ---------------------------------------------------------------------------

/**
 * A press arms a drag; the drag itself starts once the pointer has traveled,
 * so a press that does not move leaves the row alone. The handle takes this
 * for every pointer type, and in Reorder mode the row itself takes it for all
 * but touch, which goes through the hold.
 */
function onHandleDown(event: PointerEvent, entry: FavoriteEntry): void {
  // A press while a row is already in hand is ignored, or a second finger on
  // another handle would steer the first row's card and drop it where it aimed.
  // A row carried by a hold counts as in hand too.
  if (pending || hold) {
    return;
  }
  if (event.button !== 0 && event.pointerType === "mouse") {
    return;
  }
  // No text selection under the hand that is dragging a row.
  event.preventDefault();
  pending = { path: entry.path, pointerId: event.pointerId, y: event.clientY };
  window.addEventListener("pointermove", onDragMove);
  window.addEventListener("pointerup", onDragUp);
  window.addEventListener("pointercancel", cancelDrag);
  window.addEventListener("keydown", onDragKey);
}

/** The card is fixed to the viewport, so it is inset from the view's own column rather than the page. */
function cardLeft(): number {
  const column = document.querySelector<HTMLElement>(".favorites-section");
  return (column?.getBoundingClientRect().left ?? 0) + DRAG_CARD_INSET;
}

function onDragMove(event: PointerEvent): void {
  if (!pending || event.pointerId !== pending.pointerId) {
    return;
  }
  if (!drag.value) {
    if (Math.abs(event.clientY - pending.y) < DRAG_SLOP) {
      return;
    }
    const entry = favoritesStore()
      .list()
      .find((e) => e.path === pending?.path);
    if (!entry) {
      cancelDrag();
      return;
    }
    drag.value = {
      path: entry.path,
      title: entry.title,
      service: serviceOf(entry),
      x: cardLeft(),
      y: event.clientY,
    };
    hideTooltip();
  }
  event.preventDefault();
  drag.value.y = event.clientY;
  aimDrop(event.clientX, event.clientY);
  edgeScroll(event.clientX, event.clientY);
}

/** Read the row or heading under the pointer and set where the drop would land. */
function aimDrop(x: number, y: number): void {
  const under = document.elementFromPoint(x, y);
  const row = under instanceof Element ? under.closest<HTMLElement>(".favorites-item") : null;
  const head = under instanceof Element ? under.closest<HTMLElement>(".favorites-group-head") : null;
  const empty = under instanceof Element ? under.closest<HTMLElement>(".favorites-group-empty") : null;
  if (row) {
    const group = groupOfRow(row);
    const rows = groups.value.find((g) => g.name === group)?.entries ?? [];
    // From the row itself: in Reorder mode the title is a span with no link.
    const at = rows.findIndex((e) => e.path === row.dataset.favRow);
    if (at === -1) {
      dropAt.value = null;
      dropGroup.value = null;
      return;
    }
    const box = row.getBoundingClientRect();
    dropAt.value = { group, index: y < box.top + box.height / 2 ? at : at + 1 };
    dropGroup.value = null;
    return;
  }
  if (head || empty) {
    const group = groupOfRow((head ?? empty) as HTMLElement);
    // A folded heading, or an empty group's line, takes the row at the end.
    if (head && !isCollapsed(group) && (groups.value.find((g) => g.name === group)?.entries.length ?? 0) > 0) {
      dropAt.value = { group, index: 0 };
      dropGroup.value = null;
      return;
    }
    dropGroup.value = group;
    dropAt.value = null;
    return;
  }
  dropAt.value = null;
  dropGroup.value = null;
}

/**
 * The seat a drop means to the store. `dropAt` counts the rows as they are
 * drawn, the dragged row among them, while the store counts the seats left
 * once that row has gone: a drop below its own place is one seat lower.
 */
function dropIndex(path: string, target: { group: string; index: number }): number {
  const rows = groups.value.find((g) => g.name === target.group)?.entries ?? [];
  const from = rows.findIndex((entry) => entry.path === path);
  return from !== -1 && from < target.index ? target.index - 1 : target.index;
}

/** The group a row or heading element belongs to, read from the DOM the view wrote. */
function groupOfRow(element: HTMLElement): string {
  const list = element.closest<HTMLElement>(".favorites-group");
  return list?.dataset.favGroupName ?? UNGROUPED;
}

/**
 * While the pointer rests near an edge of the sidebar, the sidebar follows it.
 * Each step re-aims the drop: the list moves under a still pointer, so the row
 * it was over is not the row it is over once the scrolling has carried on.
 */
function edgeScroll(x: number, y: number): void {
  const scroller = document.querySelector<HTMLElement>(".VPSidebar");
  if (!scroller) {
    return;
  }
  const box = scroller.getBoundingClientRect();
  const edge = reordering.value ? DRAG_EDGE_MODE : DRAG_EDGE;
  const above = y - box.top;
  const below = box.bottom - y;
  const step =
    above < edge
      ? -Math.ceil(((edge - above) / edge) * DRAG_SPEED)
      : below < edge
        ? Math.ceil(((edge - below) / edge) * DRAG_SPEED)
        : 0;
  window.clearInterval(scrollTimer);
  scrollTimer = undefined;
  if (step === 0) {
    return;
  }
  scrollTimer = window.setInterval(() => {
    scroller.scrollTop += step;
    aimDrop(x, y);
  }, 16);
}

function onDragUp(event: PointerEvent): void {
  if (pending && event.pointerId !== pending.pointerId) {
    return;
  }
  dropRow();
}

/** The release: the row goes where it was aimed, and focus comes back to it. */
function dropRow(): void {
  const current = drag.value;
  const target = dropAt.value;
  const group = dropGroup.value;
  const path = current?.path;
  endDrag();
  if (!path) {
    return;
  }
  const result = target
    ? favoritesStore().placeRow(
        path,
        target.group === UNGROUPED ? null : target.group,
        dropIndex(path, target),
      )
    : group
      ? favoritesStore().placeRow(
          path,
          group === UNGROUPED ? null : group,
          groups.value.find((g) => g.name === group)?.entries.length ?? 0,
        )
      : undefined;
  if (result) {
    dismissToast();
    const name = current?.service ? `${current.title} (${current.service})` : (current?.title ?? "");
    announce(
      result.crossed
        ? `Moved ${name} to ${result.group}, ${result.index} of ${result.total}.`
        : `${name}, ${result.index} of ${result.total} in ${result.group}.`,
    );
  }
  void nextTick(() => {
    // The row's link, or in Reorder mode one of its arrow buttons: the row is
    // rebuilt by the move, so focus has to be taken again either way.
    const row = `.favorites-section [data-fav-row="${cssEscape(path)}"]`;
    const target =
      document.querySelector<HTMLElement>(`${row} [data-fav-link]`) ??
      document.querySelector<HTMLElement>(`${row} .favorites-step:not([aria-disabled="true"])`);
    target?.focus({ preventScroll: true });
  });
}

/**
 * Escape leaves the row where it was, like a release outside the view. This is
 * the path for a drag the reader started and then moved focus out of; a drag
 * with focus inside the view is called off by the view's own handler.
 */
function onDragKey(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    cancelDrag();
    keepDragEscape();
  }
}

/**
 * Keeps the Escape that called a drag off from also closing the drawer. The
 * drag holds focus on the sidebar rather than inside the view, so the view's
 * own keyup handler never sees that Escape; this one swallows it where the
 * drawer listens, and gives up on the next key or on the window losing focus.
 */
function keepDragEscape(): void {
  const stop = (): void => {
    window.removeEventListener("keyup", swallow, true);
    window.removeEventListener("blur", stop);
  };
  function swallow(event: KeyboardEvent): void {
    stop();
    if (event.key === "Escape") {
      event.stopImmediatePropagation();
    }
  }
  window.addEventListener("keyup", swallow, true);
  window.addEventListener("blur", stop);
}

function cancelDrag(): void {
  endDrag();
}

function endDrag(): void {
  pending = undefined;
  drag.value = null;
  dropAt.value = null;
  dropGroup.value = null;
  window.clearInterval(scrollTimer);
  scrollTimer = undefined;
  if (hold) {
    window.clearTimeout(hold.timer);
    hold.view.removeEventListener("touchmove", onHoldMove);
    hold = undefined;
  }
  window.removeEventListener("touchstart", onHoldSecondFinger);
  window.removeEventListener("touchend", onHoldEnd);
  window.removeEventListener("touchcancel", cancelDrag);
  window.removeEventListener("pointermove", onDragMove);
  window.removeEventListener("pointerup", onDragUp);
  window.removeEventListener("pointercancel", cancelDrag);
  window.removeEventListener("keydown", onDragKey);
}

/**
 * In Reorder mode a finger resting on a row carries it, as a press on the
 * handle does: the whole row is a drag target there, and the handle is a 16px
 * column to aim at. Outside the mode a long press stays the browser's own.
 */
function onRowTouchStart(event: TouchEvent, entry: FavoriteEntry): void {
  if (!reordering.value || event.touches.length > 1 || hold || pending || drag.value) {
    return;
  }
  if (controlUnder(event.target)) {
    return;
  }
  const view = (event.currentTarget as HTMLElement).closest<HTMLElement>(".favorites-section");
  const touch = event.touches[0];
  if (!view || !touch) {
    return;
  }
  hold = {
    path: entry.path,
    id: touch.identifier,
    x: touch.clientX,
    y: touch.clientY,
    timer: window.setTimeout(holdFired, HOLD_MS),
    view,
  };
  // Not passive: once the row is in hand these moves are the drag, and the
  // browser must not scroll the list under the finger.
  view.addEventListener("touchmove", onHoldMove, { passive: false });
  window.addEventListener("touchstart", onHoldSecondFinger, { passive: true });
  window.addEventListener("touchend", onHoldEnd);
  window.addEventListener("touchcancel", cancelDrag);
  // The browser taking the touch for a gesture of its own arrives here.
  window.addEventListener("pointercancel", cancelDrag);
  window.addEventListener("keydown", onDragKey);
}

/** The hold stood still long enough: the row leaves the list for the card. */
function holdFired(): void {
  const current = hold;
  if (!current || drag.value) {
    return;
  }
  // The mode can end under the resting finger, by Escape, by Done, by a
  // widening window or by leaving the view, and the row is no target then.
  if (!reordering.value) {
    cancelDrag();
    return;
  }
  const entry = favoritesStore()
    .list()
    .find((e) => e.path === current.path);
  if (!entry) {
    cancelDrag();
    return;
  }
  drag.value = {
    path: entry.path,
    title: entry.title,
    service: serviceOf(entry),
    x: cardLeft(),
    y: current.y,
  };
  hideTooltip();
  aimDrop(current.x, current.y);
}

function onHoldMove(event: TouchEvent): void {
  const current = hold;
  // The finger that started the hold, which is not always the first in the list.
  const touch = current
    ? [...event.touches].find((point) => point.identifier === current.id)
    : undefined;
  if (!current || !touch) {
    return;
  }
  if (!drag.value) {
    // The finger traveled, or the browser has stopped letting this touch be
    // canceled, which means it has taken it for a scroll: either way the
    // touch was a scroll of the list all along.
    if (!event.cancelable || Math.hypot(touch.clientX - current.x, touch.clientY - current.y) > HOLD_SLOP) {
      cancelDrag();
    }
    return;
  }
  // A move the view can no longer cancel belongs to a scroll already running,
  // so the row goes back rather than being carried over a moving list.
  if (!event.cancelable) {
    cancelDrag();
    return;
  }
  event.preventDefault();
  drag.value.y = touch.clientY;
  aimDrop(touch.clientX, touch.clientY);
  edgeScroll(touch.clientX, touch.clientY);
}

/**
 * A second finger landing anywhere before the hold fires means a pinch or a
 * two-finger scroll, not a move. Once the row is in hand the extra finger is
 * ignored instead, as a second press on a handle is.
 */
function onHoldSecondFinger(event: TouchEvent): void {
  if (hold && !drag.value && event.touches.length > 1) {
    cancelDrag();
  }
}

function onHoldEnd(event: TouchEvent): void {
  const current = hold;
  if (!current) {
    return;
  }
  // Another finger lifting is not the release of the row in hand.
  if (![...event.changedTouches].some((point) => point.identifier === current.id)) {
    return;
  }
  if (drag.value) {
    dropRow();
    return;
  }
  cancelDrag();
}

/**
 * In the mode a pointer takes the row as a drag target too: the title is text
 * there, so a press on it arms the drag a press on the handle arms. A finger
 * goes through the hold instead, which leaves the list scrollable.
 */
function onRowPointerDown(event: PointerEvent, entry: FavoriteEntry): void {
  if (!reordering.value || event.pointerType === "touch") {
    return;
  }
  if (controlUnder(event.target)) {
    return;
  }
  onHandleDown(event, entry);
}

/** A control of the row's own in Reorder mode, which takes its press rather than the row. */
function controlUnder(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".favorites-handle, .favorites-step") !== null;
}

/** While a finger rests on a row the system menu stays shut, so the press can carry it. */
function onRowMenu(event: Event): void {
  if (hold) {
    event.preventDefault();
  }
}

/** An open type tooltip would cover the rows the drop is aimed at. */
function hideTooltip(): void {
  document.dispatchEvent(new Event(TOOLTIP_DISMISS_EVENT));
}

/** The row link focus should land on after `entry` goes: the next row, else the previous. */
function neighborOf(entry: FavoriteEntry, group: string): string | undefined {
  const rows = groups.value.find((g) => g.name === group)?.entries ?? [];
  const index = rows.findIndex((e) => e.path === entry.path);
  return rows[index + 1]?.path ?? rows[index - 1]?.path;
}

/**
 * Focus the next row, else its group's heading, else the New group button,
 * else the empty-state line. The last two are what catch a group that is no
 * longer rendered because its only favorite just went.
 */
function focusAfter(path: string | undefined, group: string, nearGroup?: string): void {
  void nextTick(() => {
    if (path && focus(`[data-fav-link="${cssEscape(path)}"]`)) {
      return;
    }
    if (focus(`[data-fav-group="${cssEscape(group)}"]`)) {
      return;
    }
    // The group went with its last favorite, so the heading beside it is the
    // nearest place to carry on from. The New group button is at the top.
    if (nearGroup && focus(`[data-fav-group="${cssEscape(nearGroup)}"]`)) {
      return;
    }
    if (focus(".favorites-new-group")) {
      return;
    }
    focus(".favorites-empty");
  });
}

function moveEntry(entry: FavoriteEntry, group: string | null): void {
  closeMenu();
  // The store unfolds the target, so the row the move is about stays in sight.
  // A row moved to the group it is already in does not move, and nothing is
  // announced for it: the menu offers the current group as the checked item.
  if (favoritesStore().move(entry.path, group)) {
    announce(`Moved ${rowName(entry)} to ${group ?? UNGROUPED}.`);
  }
  void nextTick(() => focus(`[data-fav-link="${cssEscape(entry.path)}"]`));
}

function startCreate(target?: string): void {
  closeMenu();
  nameField.value = { mode: "create", target, value: "", error: "" };
  focusField();
}

function startRename(name: string): void {
  closeMenu();
  nameField.value = { mode: "rename", target: name, value: name, error: "" };
  focusField();
}

function focusField(): void {
  void nextTick(() => {
    const field = document.querySelector<HTMLInputElement>(".favorites-name-input");
    field?.focus();
    field?.select();
  });
}

function submitName(): void {
  const field = nameField.value;
  if (!field) {
    return;
  }
  const name = field.value.trim();
  if (name === "") {
    cancelName();
    return;
  }
  const store = favoritesStore();
  const check = store.checkGroupName(
    name,
    field.mode === "rename" ? field.target : undefined,
  );
  if (check !== "ok") {
    field.error =
      check === "duplicate"
        ? `A group named “${name}” already exists.`
        : check === "reserved"
          ? `“${UNGROUPED}” is reserved.`
          : `A group name is 1 to ${GROUP_NAME_MAX_LENGTH} characters.`;
    // The message is a plain line under the field, which a screen reader
    // would otherwise never reach.
    announce(field.error);
    return;
  }
  if (field.mode === "rename" && field.target) {
    store.renameGroup(field.target, name);
  } else {
    store.createGroup(name);
    if (field.target) {
      store.move(field.target, name);
    }
  }
  nameField.value = null;
  void nextTick(() => focus(`[data-fav-group="${cssEscape(name)}"]`));
}

/** Escape in a name field: the view takes the key, so the drawer keeps it. */
function cancelNameByKey(): void {
  escapeUsed = true;
  cancelName();
}

function cancelName(): void {
  const field = nameField.value;
  nameField.value = null;
  void nextTick(() => {
    if (field?.mode === "rename" && field.target) {
      focus(`[data-fav-group="${cssEscape(field.target)}"]`);
    } else if (field?.target) {
      // Opened from a row's menu, so focus goes back to that row's button.
      focus(`[data-fav-actions="${cssEscape(field.target)}"]`);
    } else {
      focus(".favorites-new-group");
    }
  });
}

function removeGroup(name: string): void {
  const count = favoritesStore().countIn(name);
  closeMenu();
  const undo = favoritesStore().deleteGroup(name);
  if (!undo) {
    return;
  }
  const moved =
    count === 0
      ? ""
      : ` ${count} favorite${count === 1 ? "" : "s"} moved to ${UNGROUPED}.`;
  showToast(`Deleted group “${name}”.${moved}`, undo, name);
  focusAfter(undefined, UNGROUPED);
}

// ---------------------------------------------------------------------------
// Undo toast
// ---------------------------------------------------------------------------

function showToast(text: string, undo: FavoritesUndo, focusKey: string): void {
  toast.value = { text, undo, focus: focusKey, revision: favoritesStore().revision() };
  // A toast that replaces another reuses the same element, so no fresh
  // pointerenter or focusin follows: the holds are read from the page instead
  // of assumed to be off.
  const showing = document.querySelector(".favorites-section .favorites-toast");
  pointerInside = showing?.matches(":hover") ?? false;
  focusInside = isInView(document.activeElement);
  toastLeft = TOAST_MS;
  if (pointerInside || focusInside) {
    clearToastTimer();
  } else {
    startToastTimer();
  }
  // The toast arrives already filled, which a live region may not announce,
  // so the view's own polite region is what speaks it — and it names the way
  // back, because the Undo button is several tab stops away. The shortcut is
  // named only where there are keys to press it on.
  const back = shortcutShown.value
    ? `Undo is available, or press ${undoKeySpoken.value}.`
    : "Undo is available.";
  announce(`${text} ${back}`);
}

/** Whether a node is inside the view, which is what holds the Undo offer. */
function isInView(node: EventTarget | Node | null): boolean {
  const root = document.querySelector(".favorites-section");
  return node instanceof Node && !!root?.contains(node);
}

/**
 * Speak a message in the view's polite region. Cleared first, so the same
 * message twice over is two announcements rather than no change at all.
 */
function announce(message: string): void {
  announcement.value = "";
  void nextTick(() => {
    announcement.value = message;
  });
}

function dismissToast(): void {
  toast.value = null;
  clearToastTimer();
}

/** An offer the reader can no longer see is withdrawn, along with the key that takes it. */
watch(viewShown, (shown) => {
  if (!shown) {
    dismissToast();
  }
});

// A collapsed list column hides the toast, so its offer and shortcut go with it. Where the list is the drawer the
// collapsed state hides nothing: in focus mode it turns on when the window narrows past 600px and the shown column
// becomes the open drawer, toast and all.
watch(explorerCollapsed, (collapsed) => {
  if (collapsed === "on" && listIsColumn.value) {
    dismissToast();
  }
});

/**
 * The toast sticks to the bottom of the sidebar, so while it shows the
 * sidebar reserves its height when it scrolls something into view. Without
 * that, a row under the toast counts as visible, nothing scrolls, and a
 * keyboard reader can focus — and remove — a row they cannot see.
 */
watch(toast, (showing) => {
  void nextTick(() => {
    const scroller = document.querySelector<HTMLElement>(".VPSidebar");
    if (!scroller) {
      return;
    }
    const panel = document.querySelector<HTMLElement>(".favorites-section .favorites-toast");
    scroller.style.scrollPaddingBottom =
      showing && panel ? `${panel.offsetHeight + TOAST_GAP}px` : "";
  });
});

let toastStarted = 0;

function startToastTimer(): void {
  clearToastTimer();
  const started = Date.now();
  toastTimer = setTimeout(() => {
    toast.value = null;
  }, toastLeft);
  toastStarted = started;
}

/**
 * Whether the pointer is over the toast, and whether focus is inside the
 * view. Two reasons, tracked apart: one must not resume what the other is
 * holding, or a mouse crossing the toast would restart the timer under a
 * keyboard user and take the focused Undo button out from under them.
 *
 * Focus counts anywhere in the view, not only on the toast: the offer sits
 * after every group, so a reader on a screen reader — who swipes or tabs
 * through the rows to reach it — would otherwise lose it on the way.
 */
let pointerInside = false;
let focusInside = false;

function holdToast(kind: "pointer" | "focus", inside: boolean): void {
  if (kind === "pointer") {
    pointerInside = inside;
  } else {
    focusInside = inside;
  }
  if (pointerInside || focusInside) {
    pauseToast();
  } else {
    resumeToast();
  }
}

/** Focus moving between two controls of the view is not focus leaving it. */
function onViewFocusOut(event: FocusEvent): void {
  if (isInView(event.relatedTarget)) {
    return;
  }
  holdToast("focus", false);
}

/**
 * Scrolls a focused row out from under the toast. The toast sticks to the
 * bottom of the sidebar and paints over the rows behind it, and a covered row
 * still counts as visible, so nothing moves on its own: a keyboard reader
 * would focus — and could remove — a row they cannot see.
 */
function keepClearOfToast(target: EventTarget | null): void {
  if (!toast.value || !(target instanceof HTMLElement)) {
    return;
  }
  const scroller = document.querySelector<HTMLElement>(".VPSidebar");
  const panel = document.querySelector<HTMLElement>(".favorites-section .favorites-toast");
  if (!scroller || !panel || panel.contains(target)) {
    return;
  }
  const overlap = target.getBoundingClientRect().bottom - panel.getBoundingClientRect().top;
  if (overlap > 0) {
    scroller.scrollTop += overlap + TOAST_GAP;
  }
}

function onViewFocusIn(event: FocusEvent): void {
  holdToast("focus", true);
  keepClearOfToast(event.target);
}

/** The timer pauses while the pointer is over the toast or focus is in the view. */
function pauseToast(): void {
  if (toastTimer === undefined) {
    return;
  }
  toastLeft = Math.max(0, toastLeft - (Date.now() - toastStarted));
  clearToastTimer();
}

function resumeToast(): void {
  if (toast.value && toastTimer === undefined) {
    startToastTimer();
  }
}

function clearToastTimer(): void {
  if (toastTimer !== undefined) {
    clearTimeout(toastTimer);
    toastTimer = undefined;
  }
}

/**
 * Put the last change back. Focus follows the restored row only for a reader
 * who was in the view; a press from the page would otherwise lose their place
 * in it, so they get the message instead.
 */
function undoLast(moveFocus = true): void {
  const current = toast.value;
  if (!current) {
    return;
  }
  favoritesStore().restore(current.undo);
  // The group may have been folded while the offer stood, and a row put back
  // inside a folded group would be restored out of sight.
  const back = favoritesStore().list().find((entry) => entry.path === current.focus);
  if (back) {
    favoritesStore().setGroupCollapsed(groupOf(back), false);
  }
  dismissToast();
  if (!moveFocus) {
    announce("Undone.");
    return;
  }
  void nextTick(() => {
    // The row's link, or one of its arrow buttons in Reorder mode, where the
    // title is text; a group name falls back to its heading.
    if (focus(`[data-fav-link="${cssEscape(current.focus)}"]`)) {
      return;
    }
    if (
      focus(
        `[data-fav-row="${cssEscape(current.focus)}"] .favorites-step:not([aria-disabled="true"])`,
      )
    ) {
      return;
    }
    focus(`[data-fav-group="${cssEscape(current.focus)}"]`);
  });
}

/** Alt and the arrows on a group heading or its ⋯ move the group. */
function onGroupKey(event: KeyboardEvent, name: string): void {
  if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) {
    return;
  }
  event.preventDefault();
  moveGroupBy(name, event.key === "ArrowUp" ? -1 : 1);
}

/** Delete removes the focused favorite; Ctrl+Z (Cmd+Z) takes the Undo the toast offers. */
function onViewKey(event: KeyboardEvent, entry?: FavoriteEntry): void {
  // A name field has its own undo, and Delete there edits text.
  if (event.target instanceof HTMLInputElement) {
    return;
  }
  // A drag in hand is what Escape cancels first, before the mode it runs in.
  // A finger resting on a row counts: the hold it armed is a drag to come.
  if (event.key === "Escape" && (drag.value || pending || hold)) {
    event.preventDefault();
    event.stopPropagation();
    escapeUsed = true;
    cancelDrag();
    return;
  }
  // Escape leaves Reorder mode before it reaches the drawer.
  if (event.key === "Escape" && reordering.value) {
    event.preventDefault();
    event.stopPropagation();
    escapeUsed = true;
    endReorderByKey();
    return;
  }
  // Alt and the arrows move what has focus. Prevented, or the page scrolls and
  // the browser treats the chord as a step through history.
  if (entry && event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    moveRowBy(entry, event.key === "ArrowUp" ? -1 : 1);
    return;
  }
  // Shift or Alt makes it another chord, Ctrl+Shift+Z being redo.
  if (
    (event.key === "z" || event.key === "Z") &&
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    !event.altKey
  ) {
    if (toast.value && !collapsedHidesView()) {
      event.preventDefault();
      undoLast();
    }
    return;
  }
  if (entry && (event.key === "Delete" || event.key === "Backspace")) {
    event.preventDefault();
    removeEntry(entry);
  }
}

/**
 * The collapsed layout hides the sidebar, toast included, wherever the list is a column (from 960px, and from 600px
 * in focus mode) and wherever the offer was made (a drawer widened past 960px keeps its toast), so the Undo shortcut
 * is ignored there, in the view's own handler and the page's.
 */
function collapsedHidesView(): boolean {
  return document.documentElement.getAttribute("data-explorer-collapsed") === "on" && listIsColumn.value;
}

/**
 * The toast advertises the Undo shortcut (Ctrl+Z, or ⌘Z on Apple platforms),
 * and a reader who has moved on is exactly who needs it, so the key is taken
 * from anywhere on the page while the offer stands. A text field keeps its own
 * undo.
 */
function onDocumentKey(event: KeyboardEvent): void {
  if (!toast.value || !viewShown.value || event.defaultPrevented) {
    return;
  }
  // Where the list is not a column the view sits in a drawer that can be closed over it, and undo puts focus on a
  // row, so a closed drawer counts as a hidden view.
  const sidebar = document.querySelector(".VPSidebar");
  if (!listIsColumn.value && !sidebar?.classList.contains("open")) {
    return;
  }
  if (collapsedHidesView()) {
    return;
  }
  if (
    (event.key !== "z" && event.key !== "Z") ||
    !(event.ctrlKey || event.metaKey) ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const target = event.target;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  ) {
    return;
  }
  event.preventDefault();
  undoLast(isInView(event.target));
}

// ---------------------------------------------------------------------------
// Focus helpers
// ---------------------------------------------------------------------------

/** Focuses what the selector names, and says whether focus actually landed. */
function focus(selector: string): boolean {
  const target = document.querySelector<HTMLElement>(`.favorites-section ${selector}`);
  target?.focus();
  return target !== null && document.activeElement === target;
}

/** `CSS.escape` is not in jsdom or in every target browser, so quote the few characters a path or name can carry. */
function cssEscape(value: string): string {
  return value.replace(/["\\]/g, "\\$&");
}
</script>

<template>
  <nav
    v-if="visible"
    class="favorites-section"
    :class="{ 'favorites-grouped': viewShown, 'favorites-drag-live': drag !== null }"
    aria-label="Favorites"
    @keydown="onViewKey($event)"
    @keyup.esc="keepEscape($event)"
    @focusin="onViewFocusIn($event)"
    @focusout="onViewFocusOut($event)"
  >
    <template v-if="viewShown">
      <div class="favorites-view-head">
        <h2 class="favorites-static-heading">
          <span class="glyph glyph-star favorites-static-star" aria-hidden="true"></span>Favorites ({{ entries.length }})
        </h2>
        <!-- One button, wherever the line puts it: two would give the view two
             controls with one name. -->
        <button
          v-if="entries.length > 0 && !reordering"
          type="button"
          class="favorites-new-group"
          @click="startCreate()"
        >
          <span class="favorites-plus" aria-hidden="true">+</span>New group
        </button>
        <button
          v-if="entries.length > 0 && !reordering"
          type="button"
          class="favorites-reorder"
          @click="startReorder()"
        >
          <span class="glyph glyph-reorder favorites-reorder-icon" aria-hidden="true" />
          Reorder
        </button>
      </div>
      <div
        v-if="reordering"
        class="favorites-reorder-bar"
        role="group"
        aria-label="Reorder favorites"
      >
        <span class="favorites-reorder-text">
          <span class="favorites-reorder-title">Reorder</span>
          <span class="favorites-reorder-hint">Drag a row, or use ↑ ↓</span>
        </span>
        <button type="button" class="favorites-reorder-done" @click="endReorder()">Done</button>
      </div>
      <p v-if="entries.length === 0" class="favorites-empty" tabindex="-1">
        <strong>No favorites yet.</strong><br />
        Select Add to favorites (☆) on an API page to add it. Favorites sort into groups,
        such as Storage or Compute, and stay in this browser.
      </p>
      <template v-else>
        <div v-if="nameField && nameField.mode === 'create'" class="favorites-name-field">
          <input
            class="favorites-name-input"
            type="text"
            aria-label="New group name"
            placeholder="Group name"
            :maxlength="GROUP_NAME_MAX_LENGTH"
            :value="nameField.value"
            @input="nameField.value = ($event.target as HTMLInputElement).value"
            :aria-invalid="nameField.error ? 'true' : undefined"
            :aria-describedby="nameField.error ? 'favorites-name-error' : undefined"
            @keydown.enter.prevent="submitName"
            @keydown.esc.prevent.stop="cancelNameByKey"
          />
          <p v-if="nameField.error" id="favorites-name-error" class="favorites-name-error">
            {{ nameField.error }}
          </p>
        </div>
        <div
          v-for="group in groups"
          :key="group.name"
          class="favorites-group"
          :data-fav-group-name="group.name"
          :class="{ 'favorites-group-target': dropGroup === group.name }"
        >
          <div class="favorites-group-head">
            <template v-if="nameField && nameField.mode === 'rename' && nameField.target === group.name">
              <div class="favorites-name-field favorites-rename-field">
                <input
                  class="favorites-name-input"
                  type="text"
                  aria-label="Group name"
                  :maxlength="GROUP_NAME_MAX_LENGTH"
                  :value="nameField.value"
                  :aria-invalid="nameField.error ? 'true' : undefined"
                  :aria-describedby="nameField.error ? 'favorites-name-error' : undefined"
                  @input="nameField.value = ($event.target as HTMLInputElement).value"
                  @keydown.enter.prevent="submitName"
                  @keydown.esc.prevent.stop="cancelNameByKey"
                />
                <p v-if="nameField.error" id="favorites-name-error" class="favorites-name-error">
                  {{ nameField.error }}
                </p>
              </div>
            </template>
            <template v-else>
              <button
                type="button"
                class="favorites-group-toggle"
                :data-fav-group="group.name"
                :aria-expanded="!isCollapsed(group.name)"
                :aria-keyshortcuts="group.name === UNGROUPED ? undefined : moveChord"
                @click="toggleGroup(group.name)"
                @keydown="onGroupKey($event, group.name)"
              >
                <span
                  class="favorites-caret"
                  :class="{ open: !isCollapsed(group.name) }"
                  aria-hidden="true"
                  >›</span
                >
                <span class="favorites-group-name">{{ group.name }}</span>
                <span class="favorites-group-count">({{ group.entries.length }})</span>
              </button>
              <template v-if="reordering && group.name !== UNGROUPED">
                <button
                  type="button"
                  class="favorites-step"
                  :aria-label="`Move group ${group.name} up`"
                  :aria-disabled="groupCanMove(group.name, -1) ? undefined : 'true'"
                  @click="stepGroup(group.name, -1)"
                >
                  <span class="glyph glyph-move-up favorites-step-glyph" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  class="favorites-step"
                  :aria-label="`Move group ${group.name} down`"
                  :aria-disabled="groupCanMove(group.name, 1) ? undefined : 'true'"
                  @click="stepGroup(group.name, 1)"
                >
                  <span class="glyph glyph-move-down favorites-step-glyph" aria-hidden="true" />
                </button>
              </template>
              <button
                v-if="group.name !== UNGROUPED && !reordering"
                type="button"
                class="favorites-actions"
                :data-fav-actions="group.name"
                :aria-label="`Actions for group ${group.name}`"
                :title="`Actions for group ${group.name}`"
                :aria-keyshortcuts="moveChord"
                aria-haspopup="menu"
                :aria-expanded="menuOpen('group', group.name)"
                @click="toggleFor('group', group.name)"
                @keydown.down.exact.prevent="openFor('group', group.name)"
                @keydown="onGroupKey($event, group.name)"
              >
                <span class="glyph glyph-ellipsis favorites-actions-glyph" aria-hidden="true" />
              </button>
              <div
                v-if="menuOpen('group', group.name)"
                class="favorites-menu"
                :class="{ 'favorites-menu-above': menuAbove }"
                role="menu"
                :aria-label="`Actions for group ${group.name}`"
                @keydown="onMenuKey($event, group.name)"
              >
                <button type="button" role="menuitem" class="favorites-menu-item" @click="startRename(group.name)">
                  Rename
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="favorites-menu-item"
                  :aria-disabled="groupCanMove(group.name, -1) ? undefined : 'true'"
                  @click="moveGroupFromMenu(group.name, -1)"
                >
                  Move group up<span v-if="shortcutShown" class="favorites-menu-key" aria-hidden="true">{{ moveUpHint }}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="favorites-menu-item"
                  :aria-disabled="groupCanMove(group.name, 1) ? undefined : 'true'"
                  @click="moveGroupFromMenu(group.name, 1)"
                >
                  Move group down<span v-if="shortcutShown" class="favorites-menu-key" aria-hidden="true">{{ moveDownHint }}</span>
                </button>
                <button type="button" role="menuitem" class="favorites-menu-item" @click="removeGroup(group.name)">
                  Delete group
                </button>
              </div>
            </template>
          </div>
          <ul
            v-show="!isCollapsed(group.name)"
            class="favorites-list"
            :aria-label="group.name"
          >
            <li
              v-for="entry in group.entries"
              :key="entry.path"
              class="favorites-item"
              :data-fav-row="entry.path"
              :class="{
                'favorites-item-dragging': drag?.path === entry.path,
                'favorites-drop-above':
                  dropAt?.group === group.name &&
                  dropAt.index === group.entries.indexOf(entry),
                'favorites-drop-below':
                  dropAt?.group === group.name &&
                  dropAt.index === group.entries.length &&
                  group.entries.indexOf(entry) === group.entries.length - 1,
              }"
              @touchstart.passive="onRowTouchStart($event, entry)"
              @pointerdown="onRowPointerDown($event, entry)"
              @contextmenu="onRowMenu($event)"
            >
              <span
                v-if="!touchOnly || reordering"
                class="favorites-handle"
                :class="{ 'favorites-handle-mode': reordering }"
                title="Drag to reorder"
                aria-hidden="true"
                @pointerdown="onHandleDown($event, entry)"
              >
                <span class="glyph glyph-grip favorites-handle-glyph" aria-hidden="true" />
              </span>
              <a
                v-if="!reordering"
                class="favorites-link"
                :href="linkFor(entry)"
                :title="pageId(entry.path) ?? entry.title"
                :data-fav-link="entry.path"
                :aria-keyshortcuts="moveChord"
                @keydown="onViewKey($event, entry)"
                ><span class="favorites-title">{{ entry.title }}</span
                ><span v-if="serviceOf(entry)" class="favorites-service"
                  >{{ ' ' }}<span aria-hidden="true">·&nbsp;</span>{{ serviceOf(entry) }}</span
                ></a
              >
              <!-- In the mode the title is plain text: a tap there would follow
                   the link while the reader is arranging rows. -->
              <span v-else class="favorites-link favorites-link-static"
                >{{ entry.title
                }}<span v-if="serviceOf(entry)" class="favorites-service"
                  >{{ ' ' }}<span aria-hidden="true">·&nbsp;</span>{{ serviceOf(entry) }}</span
                ></span
              >
              <template v-if="reordering">
                <button
                  type="button"
                  class="favorites-step"
                  :aria-label="`Move ${rowName(entry)} up`"
                  :aria-disabled="rowCanMove(entry, -1) ? undefined : 'true'"
                  @click="stepRow(entry, -1)"
                >
                  <span class="glyph glyph-move-up favorites-step-glyph" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  class="favorites-step"
                  :aria-label="`Move ${rowName(entry)} down`"
                  :aria-disabled="rowCanMove(entry, 1) ? undefined : 'true'"
                  @click="stepRow(entry, 1)"
                >
                  <span class="glyph glyph-move-down favorites-step-glyph" aria-hidden="true" />
                </button>
              </template>
              <button
                v-if="!reordering"
                type="button"
                class="favorites-actions"
                :data-fav-actions="entry.path"
                :aria-label="`Actions for ${rowName(entry)}`"
                :title="`Actions for ${rowName(entry)}`"
                :aria-keyshortcuts="moveChord"
                aria-haspopup="menu"
                :aria-expanded="menuOpen('row', entry.path)"
                @click="toggleFor('row', entry.path)"
                @keydown.down.exact.prevent="openFor('row', entry.path)"
                @keydown="onViewKey($event, entry)"
              >
                <span class="glyph glyph-ellipsis favorites-actions-glyph" aria-hidden="true" />
              </button>
              <button
                v-if="!reordering"
                type="button"
                class="favorites-remove"
                :aria-label="`Remove ${rowName(entry)} from Favorites`"
                :title="`Remove ${rowName(entry)} from Favorites`"
                :aria-keyshortcuts="moveChord"
                @click="removeEntry(entry)"
                @keydown="onViewKey($event, entry)"
              >
                <span aria-hidden="true">✕</span>
              </button>
              <div
                v-if="menuOpen('row', entry.path)"
                class="favorites-menu"
                :class="{ 'favorites-menu-above': menuAbove }"
                role="menu"
                :aria-label="
                  openMenu?.level === 'groups'
                    ? `Move ${rowName(entry)} to group`
                    : `Actions for ${rowName(entry)}`
                "
                @keydown="onMenuKey($event, entry.path)"
              >
                <template v-if="openMenu?.level === 'menu'">
                  <button
                    type="button"
                    role="menuitem"
                    class="favorites-menu-item"
                    :aria-disabled="rowCanMove(entry, -1) ? undefined : 'true'"
                    @click="moveRowFromMenu(entry, -1)"
                  >
                    Move up<span v-if="shortcutShown" class="favorites-menu-key" aria-hidden="true">{{ moveUpHint }}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    class="favorites-menu-item"
                    :aria-disabled="rowCanMove(entry, 1) ? undefined : 'true'"
                    @click="moveRowFromMenu(entry, 1)"
                  >
                    Move down<span v-if="shortcutShown" class="favorites-menu-key" aria-hidden="true">{{ moveDownHint }}</span>
                  </button>
                  <hr class="favorites-menu-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    class="favorites-menu-item"
                    aria-haspopup="menu"
                    @click="showGroupLevel"
                    @keydown.right.prevent="showGroupLevel"
                  >
                    Move to group…<span class="favorites-menu-more" aria-hidden="true">›</span>
                  </button>
                  <button type="button" role="menuitem" class="favorites-menu-item" @click="removeEntry(entry)">
                    Remove from Favorites
                  </button>
                </template>
                <template v-else>
                  <p class="favorites-menu-label" aria-hidden="true">Move to group</p>
                  <button
                    v-for="name in groupTargets()"
                    :key="name"
                    type="button"
                    role="menuitemradio"
                    class="favorites-menu-item"
                    :aria-checked="groupOf(entry) === name"
                    @click="moveEntry(entry, name)"
                  >
                    <span class="favorites-menu-check" aria-hidden="true">{{
                      groupOf(entry) === name ? "✓" : ""
                    }}</span>{{ name }}
                  </button>
                  <button
                    type="button"
                    role="menuitemradio"
                    class="favorites-menu-item"
                    :aria-checked="groupOf(entry) === UNGROUPED"
                    @click="moveEntry(entry, null)"
                  >
                    <span class="favorites-menu-check" aria-hidden="true">{{
                      groupOf(entry) === UNGROUPED ? "✓" : ""
                    }}</span>{{ UNGROUPED }}
                  </button>
                  <hr class="favorites-menu-divider" />
                  <button type="button" role="menuitem" class="favorites-menu-item" @click="startCreate(entry.path)">
                    New group…
                  </button>
                  <button type="button" role="menuitem" class="favorites-menu-item" @click="showMenuLevel">
                    <span class="favorites-menu-check" aria-hidden="true">‹</span>Back
                  </button>
                </template>
              </div>
            </li>
          </ul>
          <p
            v-if="group.entries.length === 0"
            v-show="!isCollapsed(group.name)"
            class="favorites-group-empty"
          >
            No favorites in this group.
          </p>
        </div>
      </template>
      <div
        v-if="toast"
        class="favorites-toast"
        @pointerenter="holdToast('pointer', true)"
        @pointerleave="holdToast('pointer', false)"
      >
        <span class="favorites-toast-text">{{ toast.text }}</span>
        <button
          type="button"
          class="favorites-undo"
          :aria-keyshortcuts="shortcutShown ? 'Control+Z Meta+Z' : undefined"
          @click="undoLast()"
        >
          Undo
        </button>
        <kbd v-if="shortcutShown" class="favorites-toast-key" aria-hidden="true">{{ undoKeyChip }}</kbd>
      </div>
      <span class="favorites-live" role="status" aria-live="polite">{{ announcement }}</span>
      <div
        v-if="drag"
        class="favorites-drag-card"
        aria-hidden="true"
        :style="{ top: `${drag.y}px`, left: `${drag.x}px` }"
      >
        <span class="favorites-handle favorites-handle-card">
          <span class="glyph glyph-grip favorites-handle-glyph" aria-hidden="true" />
        </span>
        <span class="favorites-drag-title"
          >{{ drag.title
          }}<span v-if="drag.service" class="favorites-drag-service"> · {{ drag.service }}</span></span
        >
      </div>
    </template>
    <template v-else>
      <button
        type="button"
        class="favorites-toggle"
        :aria-expanded="!collapsed"
        aria-controls="favorites-list"
        @click="toggle"
      >
        <span
          class="favorites-caret"
          :class="{ open: !collapsed }"
          aria-hidden="true"
          >›</span
        >
        <span class="favorites-heading">★ Favorites ({{ entries.length }})</span>
      </button>
      <ul v-show="!collapsed" id="favorites-list" class="favorites-list">
        <li v-for="entry in entries" :key="entry.path" class="favorites-item">
          <a class="favorites-link" :href="linkFor(entry)">{{ entry.title }}</a>
          <button
            type="button"
            class="favorites-remove"
            :title="`Remove ${entry.title} from favorites`"
            :aria-label="`Remove ${entry.title} from favorites`"
            @click="unstar(entry)"
          >
            ✕
          </button>
        </li>
      </ul>
    </template>
  </nav>
</template>
