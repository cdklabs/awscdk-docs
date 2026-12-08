// Client-side "favorite" pages. Users star API pages; stars persist in
// localStorage, surface in a sidebar section, and boost search results.
// Dependency-free (no vitepress imports) so the logic is testable under Jest.
import { API_DOCS_ROOT, API_ROOT } from "../../../src/site-routes";
import categories from "./favorite-categories.json";

/**
 * A starred page. `path` is the base-stripped route (no `.html`).
 *
 * `group` is the reader's own placement and wins over the category map: a
 * string is that group and `null` is their own move to Ungrouped. An absent
 * field means the map decides; when the map has a category it is written back
 * on the next read, and when it has none the field stays absent and the
 * favorite shows in Ungrouped, so a category added later still reaches it.
 */
export interface FavoriteEntry {
  path: string;
  title: string;
  group?: string | null;
}

/** Minimal Storage surface so tests can inject a fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STORAGE_KEY = "cdk-docs:favourites";

/**
 * Collapsed/expanded state of the sidebar favorites section. A separate key
 * from STORAGE_KEY (which holds the entry array) to avoid an on-disk format
 * migration. `localStorage`, so the choice survives a reload.
 */
export const COLLAPSED_STORAGE_KEY = "cdk-docs:favourites:collapsed";

/**
 * Group names the reader made or renamed to. Stored so a group with no
 * favorites in it stays alive; names that only come from the category map are
 * not listed here, because the map recreates them.
 *
 * This key and the others below sit under the shipped `cdk-docs:favourites`
 * prefix, spelling and all. The cross-tab listener reloads on one prefix, so a
 * second spelling would mean a second check that is easy to forget, and every
 * reader of the favorites data would have two namespaces to know about.
 */
export const GROUPS_STORAGE_KEY = "cdk-docs:favourites:groups";

/**
 * Map group name to the name the reader renamed it to, e.g. `Compute` ->
 * `Servers`. Read whenever the map places a favorite, so the reader's name
 * follows the map group instead of a second group appearing beside it.
 */
export const ALIASES_STORAGE_KEY = "cdk-docs:favourites:aliases";

/** Names of the groups the reader folded in the Favorites view. */
export const COLLAPSED_GROUPS_STORAGE_KEY = "cdk-docs:favourites:collapsed-groups";

/**
 * The reader's group order, in display order, Ungrouped never stored. An
 * absent key marks favorites saved without one: the store then writes the
 * order the grouped view shows for them, so that view moves nothing.
 */
export const GROUP_ORDER_STORAGE_KEY = "cdk-docs:favourites:group-order";

/** The group of a favorite the map cannot place, and of one the reader moved out of every group. */
export const UNGROUPED = "Ungrouped";

/** A group name is trimmed and at most this long. */
export const GROUP_NAME_MAX_LENGTH = 40;

/**
 * Whether the section should render collapsed. Collapsed is the default, so a
 * first visit gives the nav tree the vertical space. Anything unrecognized in
 * storage reads as collapsed rather than throwing or flipping open.
 */
export function readCollapsed(storage?: StorageLike): boolean {
  try {
    return storage?.getItem(COLLAPSED_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

/** Persist the user's disclosure choice. */
export function writeCollapsed(collapsed: boolean, storage?: StorageLike): void {
  try {
    storage?.setItem(COLLAPSED_STORAGE_KEY, collapsed ? "true" : "false");
  } catch {
    // Storage full or unavailable: the choice holds for this session only.
  }
}

/** Canonical page path: strips a trailing `.html` and `index` suffix. */
export function normalizePath(path: string): string {
  return path.replace(/\.html$/, "").replace(/\/index$/, "/");
}

/**
 * Base-agnostic page path for an arbitrary URL (e.g. a Pagefind result
 * URL that includes the site base). Returns undefined for non-API URLs.
 */
export function apiPathFrom(url: string): string | undefined {
  const start = url.indexOf(API_ROOT);
  if (start < 0) {
    return undefined;
  }
  return normalizePath(url.slice(start).split(/[?#]/)[0]);
}

/**
 * Base-agnostic path of any page that can be a favorite: what a route path carries, without the site base, the
 * `.html` and the query. An API page keeps the `/v2/...` shape `apiPathFrom` gives it; a hand-written page such as
 * `/skills.html` becomes `/skills`. The entry of a page outside the API reference has no category, so it lands in
 * Ungrouped.
 */
export function pagePathFrom(url: string, base = "/"): string | undefined {
  const api = apiPathFrom(url);
  if (api !== undefined) {
    return api;
  }
  const path = url.split(/[?#]/)[0];
  const prefix = base.replace(/\/+$/, "");
  const rest = prefix !== "" && path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : path;
  return rest.startsWith("/") ? normalizePath(rest) : undefined;
}

/**
 * The favorite a result URL belongs to, or undefined when none does. The hosted base is not known where results
 * are ranked, so a page outside the API reference matches the stored path its URL ends with, whole segments only.
 */
export function favoritePathFor(url: string, favorites: readonly string[]): string | undefined {
  const api = apiPathFrom(url);
  if (api !== undefined) {
    return api;
  }
  const path = normalizePath(url.split(/[?#]/)[0]);
  return favorites.find((stored) => {
    const wanted = normalizePath(stored);
    return !wanted.startsWith(API_ROOT) && wanted.length > 1 && path.endsWith(wanted);
  });
}

/** Stable partition: favorites first, original order preserved. */
export function rankFavoritesFirst<T>(
  items: readonly T[],
  isFavorite: (item: T) => boolean,
): T[] {
  const starred: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    (isFavorite(item) ? starred : rest).push(item);
  }
  return [...starred, ...rest];
}

/** Every category name the map can produce, in display order. */
const CATEGORY_NAMES: readonly string[] = categories.categories;

const CATEGORY_MAP: Readonly<Record<string, string>> = categories.map;

/**
 * Page id of an API page path: the file stem docgen names the page by, with
 * `.html` and a `-readme` suffix dropped. Undefined for anything that is not a
 * documentation page, such as the API front page.
 */
export function pageId(path: string): string | undefined {
  const normalized = normalizePath(path);
  if (!normalized.startsWith(API_DOCS_ROOT)) {
    return undefined;
  }
  const id = normalized.slice(API_DOCS_ROOT.length).replace(/-readme$/, "");
  return id === "" || id.includes("/") ? undefined : id;
}

/**
 * The category the map gives a page, or undefined when it has none.
 *
 * The id's first dot-part is the package, with the first `_` of a scoped name
 * standing for `/` (`@aws-cdk_aws-bedrock-alpha`). A second part that starts
 * lowercase is a submodule and is looked up with the package; anything else
 * (a type name) falls back to the package alone. Under `interfaces` the
 * service is the third part, and that is what places the page.
 */
export function categoryFor(path: string): string | undefined {
  const id = pageId(path);
  if (!id) {
    return undefined;
  }
  const parts = id.split(".");
  const pkg = parts[0].startsWith("@")
    ? parts[0].replace("_", "/")
    : parts[0];
  // Interface pages sit one level further down, under a shared `interfaces`
  // submodule per service, so the service's own key is what places them.
  if (parts[1] === "interfaces" && parts.length > 2 && /^[a-z]/.test(parts[2])) {
    return CATEGORY_MAP[`${pkg}.${parts[2]}`];
  }
  if (parts.length > 1 && /^[a-z]/.test(parts[1])) {
    return CATEGORY_MAP[`${pkg}.${parts[1]}`];
  }
  return CATEGORY_MAP[pkg];
}

/** One entry of the Explorer's Framework or Services list, as the sidebar skeleton carries it. */
interface ServiceListEntry {
  readonly text: string;
  readonly label?: string;
  readonly modules?: readonly string[];
}

/**
 * The name the Explorer's Services (or Framework) list shows for a page, so
 * the two lists always agree on what a page's service is called.
 *
 * An entry owns a page when one of its module stems is the page id or a dot
 * prefix of it. The longest stem wins, because the Framework `aws-cdk-lib`
 * entry owns every root type while `aws-cdk-lib.aws_sqs` owns the SQS pages.
 */
export function serviceNameFor(
  path: string,
  sections: readonly { readonly items?: readonly ServiceListEntry[] }[],
): string | undefined {
  const id = pageId(path);
  if (!id) {
    return undefined;
  }
  let best: { length: number; name: string } | undefined;
  for (const section of sections) {
    for (const entry of section.items ?? []) {
      for (const stem of entry.modules ?? []) {
        if (id !== stem && !id.startsWith(`${stem}.`)) {
          continue;
        }
        if (!best || stem.length > best.length) {
          best = { length: stem.length, name: entry.label ?? entry.text };
        }
      }
    }
  }
  return best?.name;
}

/** A group of the Favorites view: its name and its favorites, both already in display order. */
export interface FavoriteGroup {
  name: string;
  entries: readonly FavoriteEntry[];
}

/** Why a group name was refused. `ok` means it can be used. */
type GroupNameCheck = "ok" | "empty" | "reserved" | "too-long" | "duplicate";

/**
 * The favorites, reader groups, aliases and group order an action changed,
 * which Undo puts back; folds are not part of it.
 */
export interface FavoritesUndo {
  entries: readonly FavoriteEntry[];
  groups: readonly string[];
  aliases: Readonly<Record<string, string>>;
  groupOrder?: readonly string[];
}

/** What a move changed, which the view reads out: `Queue (SQS), 2 of 5 in Storage.` */
interface FavoriteMove {
  /** The row's title, or the group's name for a group move. */
  title: string;
  group: string;
  /** One-based place among the rows of the group, or among the named groups. */
  index: number;
  total: number;
  /** Whether the row landed in another group. */
  crossed?: boolean;
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function byName(a: string, b: string): number {
  return a.toLowerCase().localeCompare(b.toLowerCase());
}

type FavoritesListener = (entries: readonly FavoriteEntry[]) => void;

export class FavoritesStore {
  private entries: FavoriteEntry[];
  private groups: string[];
  private aliases: Record<string, string>;
  private collapsedGroups: string[];
  private groupOrder: string[];
  private changes = 0;
  private readonly listeners = new Set<FavoritesListener>();

  constructor(private readonly storage?: StorageLike) {
    this.groups = this.readGroups();
    this.aliases = this.readAliases();
    this.collapsedGroups = this.readCollapsedGroups();
    this.groupOrder = this.readGroupOrder();
    this.entries = this.read();
    this.placeUnplaced();
    this.migrateOrder();
    this.rememberShowing();
  }

  list(): readonly FavoriteEntry[] {
    return this.entries;
  }

  /**
   * How many times the favorites, the groups, the aliases or the group order
   * have changed. An Undo offer records this and is withdrawn once it moves, so
   * Undo can never take back a change made after the action it offers to
   * reverse. Folding a group does not count, here or in another tab: it changes
   * no favorite.
   */
  revision(): number {
    return this.changes;
  }

  isFavorite(path: string): boolean {
    const key = normalizePath(path);
    return this.entries.some((e) => e.path === key);
  }

  /** Returns false only when the entry is already starred; there is no cap. */
  add(entry: FavoriteEntry): boolean {
    const path = normalizePath(entry.path);
    if (this.isFavorite(path)) {
      return false;
    }
    const placedEntry = this.placed({ path, title: entry.title });
    const group = this.groupOf(placedEntry);
    // A to Z inside its group, so a starred page lands where its name says.
    const at = this.placeInGroup(this.entries, placedEntry, group);
    this.entries = [...this.entries.slice(0, at), placedEntry, ...this.entries.slice(at)];
    this.rememberGroup(group);
    // A folded group would hide the favorite that was just added.
    this.unfold(group);
    this.persist();
    return true;
  }

  remove(path: string): boolean {
    const key = normalizePath(path);
    const next = this.entries.filter((e) => e.path !== key);
    if (next.length === this.entries.length) {
      return false;
    }
    this.entries = next;
    this.persist();
    return true;
  }

  /**
   * Star or unstar a page. `favorited` is the resulting state; `rejected`
   * is always false, since there is no cap.
   */
  toggle(entry: FavoriteEntry): { favorited: boolean; rejected: boolean } {
    if (this.isFavorite(entry.path)) {
      this.remove(entry.path);
      return { favorited: false, rejected: false };
    }
    const added = this.add(entry);
    return { favorited: added, rejected: !added };
  }

  /** The group a favorite shows under: its own when placed, else the map's, else Ungrouped. */
  groupOf(entry: FavoriteEntry): string {
    if (entry.group === null) {
      return UNGROUPED;
    }
    if (typeof entry.group === "string" && entry.group !== "") {
      return entry.group;
    }
    return this.mappedGroup(entry.path);
  }

  /**
   * The view's groups: the reader's group order, then any group it does not
   * name A to Z, with Ungrouped last. Each holds its favorites in stored-array
   * order. A group the reader made stays listed while empty; Ungrouped shows
   * only when something is in it.
   */
  grouped(): FavoriteGroup[] {
    const buckets = new Map<string, FavoriteEntry[]>();
    for (const name of this.groups) {
      buckets.set(name, []);
    }
    for (const entry of this.entries) {
      const name = this.groupOf(entry);
      const bucket = buckets.get(name);
      if (bucket) {
        bucket.push(entry);
      } else {
        buckets.set(name, [entry]);
      }
    }
    const named = [...buckets.entries()]
      .filter(([name]) => name !== UNGROUPED)
      .sort(([a], [b]) => this.byGroupOrder(a, b));
    const ungrouped = buckets.get(UNGROUPED) ?? [];
    const all = ungrouped.length > 0 ? [...named, [UNGROUPED, ungrouped] as const] : named;
    // Rows keep the order of the stored array, which is what a reorder writes.
    return all.map(([name, entries]) => ({ name, entries: [...entries] }));
  }

  /**
   * Group names in display order: the reader's order first, then any group the
   * order does not name, A to Z, which is how a group reaches the order in the
   * first place.
   */
  private byGroupOrder(a: string, b: string): number {
    const at = this.groupOrder.findIndex((name) => sameName(name, a));
    const bt = this.groupOrder.findIndex((name) => sameName(name, b));
    if (at !== -1 && bt !== -1) {
      return at - bt;
    }
    if (at !== -1) {
      return -1;
    }
    if (bt !== -1) {
      return 1;
    }
    return byName(a, b);
  }

  /** Group names a favorite can be moved into, in the order the menu shows them. */
  groupNames(): string[] {
    const names = new Set(this.grouped().map((g) => g.name));
    names.delete(UNGROUPED);
    return [...names];
  }

  /** Whether `name` can be used for a new group, or for renaming `exclude`. */
  checkGroupName(name: string, exclude?: string): GroupNameCheck {
    const trimmed = name.trim();
    if (trimmed === "") {
      return "empty";
    }
    if (sameName(trimmed, UNGROUPED)) {
      return "reserved";
    }
    if (trimmed.length > GROUP_NAME_MAX_LENGTH) {
      return "too-long";
    }
    const taken = this.groupNames().some(
      (existing) =>
        sameName(existing, trimmed) && !(exclude && sameName(existing, exclude)),
    );
    return taken ? "duplicate" : "ok";
  }

  /** Add an empty group the reader made. Returns false when the name is refused. */
  createGroup(name: string): boolean {
    if (this.checkGroupName(name) !== "ok") {
      return false;
    }
    const trimmed = name.trim();
    this.groups = [...this.groups, trimmed];
    this.rememberGroup(trimmed);
    this.persist();
    return true;
  }

  /**
   * Give a group a place in the reader's order: its A to Z place among the
   * names already there, so a new group lands where its name says and the
   * reader can then move it.
   */
  private rememberGroup(name: string): void {
    if (sameName(name, UNGROUPED) || this.groupOrder.some((n) => sameName(n, name))) {
      return;
    }
    const at = this.groupOrder.findIndex((n) => byName(n, name) > 0);
    this.groupOrder =
      at === -1
        ? [...this.groupOrder, name]
        : [...this.groupOrder.slice(0, at), name, ...this.groupOrder.slice(at)];
  }

  /**
   * Give every group that shows a place in the order. A group the map makes for
   * a favorite on load gets one here, so it sorts by name from the start rather
   * than sitting last until the reader's next write moves it.
   */
  private rememberShowing(): void {
    for (const name of this.namedGroups().sort(byName)) {
      this.rememberGroup(name);
    }
  }

  /**
   * The array index a favorite takes in `group`: before the first row of that
   * group whose title sorts after it, else after the group's last row. A group
   * the reader ordered by hand follows the same rule, so one rule covers both.
   */
  private placeInGroup(entries: readonly FavoriteEntry[], entry: FavoriteEntry, group: string): number {
    let last = entries.length;
    for (let i = 0; i < entries.length; i += 1) {
      if (!sameName(this.groupOf(entries[i]), group)) {
        continue;
      }
      if (byName(entries[i].title, entry.title) > 0) {
        return i;
      }
      last = i + 1;
    }
    return last;
  }

  /** Put a favorite in a group, or in Ungrouped with `null`. The map is not asked for it again. */
  move(path: string, group: string | null): boolean {
    const key = normalizePath(path);
    const target = group === null ? null : group.trim();
    const name = target ?? UNGROUPED;
    const current = this.entries.find((entry) => entry.path === key);
    if (!current || sameName(this.groupOf(current), name)) {
      return false;
    }
    const moved = { ...current, group: target };
    const rest = this.entries.filter((entry) => entry.path !== key);
    const at = this.placeInGroup(rest, moved, name);
    this.entries = [...rest.slice(0, at), moved, ...rest.slice(at)];
    if (target !== null) {
      this.rememberGroup(target);
    }
    this.unfold(name);
    this.persist();
    return true;
  }

  /**
   * Rename a group, carrying its favorites with it.
   *
   * A group the map produces also gets an alias, so a page the map puts there
   * later joins the reader's name instead of recreating the old one. Renaming
   * back to the map's own name drops the alias again.
   */
  renameGroup(from: string, to: string): FavoritesUndo | undefined {
    const trimmed = to.trim();
    // The same name is no rename: storing it would turn a group the map
    // produced into one of the reader's own, which outlives its last favorite.
    // Exact, so a rename that changes only the case still goes through.
    if (trimmed === from) {
      return undefined;
    }
    if (!this.groupNames().some((n) => sameName(n, from))) {
      return undefined;
    }
    if (this.checkGroupName(trimmed, from) !== "ok") {
      return undefined;
    }
    const undo = this.snapshot();
    const origins = this.mapOriginsOf(from);
    this.entries = this.entries.map((entry) =>
      this.groupOf(entry) === from ? { ...entry, group: trimmed } : entry,
    );
    // A rename back to a map name the group still fills leaves the map owning
    // it again, so it goes when its last favorite does. Keeping it while it is
    // empty would take away the name `submitName` focuses.
    const backToMap = origins.includes(trimmed) && this.countIn(trimmed) > 0;
    this.groups = [
      ...this.groups.filter((n) => !sameName(n, from)),
      ...(backToMap ? [] : [trimmed]),
    ];
    // The fold is the reader's choice about this group, so it follows the name.
    this.collapsedGroups = this.collapsedGroups.map((n) => (n === from ? trimmed : n));
    this.write(COLLAPSED_GROUPS_STORAGE_KEY, this.collapsedGroups);
    // The reader's place for this group is about the group, not its name.
    this.groupOrder = this.groupOrder.map((n) => (sameName(n, from) ? trimmed : n));
    if (!backToMap) {
      this.rememberGroup(trimmed);
    }
    for (const origin of origins) {
      // Exact, so a case-only rename keeps an alias, pointing at the new
      // spelling.
      if (origin === trimmed) {
        delete this.aliases[origin];
      } else {
        this.aliases[origin] = trimmed;
      }
    }
    this.persist();
    return undo;
  }

  /**
   * Delete a group: its favorites go to Ungrouped and its alias is dropped, so
   * the next page the map puts there creates the map's own group again.
   */
  deleteGroup(name: string): FavoritesUndo | undefined {
    if (name === UNGROUPED || !this.grouped().some((g) => g.name === name)) {
      return undefined;
    }
    const undo = this.snapshot();
    let moved = false;
    const rows: FavoriteEntry[] = [];
    this.entries = this.entries.filter((entry) => {
      if (this.groupOf(entry) !== name) {
        return true;
      }
      moved = true;
      rows.push({ ...entry, group: null });
      return false;
    });
    // The group's rows go to the end of Ungrouped, keeping their own order and
    // the seats Ungrouped already holds, so that group stays together.
    const ungrouped = this.entries.filter((entry) => this.groupOf(entry) === UNGROUPED);
    this.reseat(UNGROUPED, [...ungrouped, ...rows]);
    this.groups = this.groups.filter((n) => !sameName(n, name));
    this.groupOrder = this.groupOrder.filter((n) => !sameName(n, name));
    // Or a group recreated under the same name would come back folded.
    this.unfold(name);
    // A favorite that lands in a group unfolds it, here as on a move.
    if (moved) {
      this.unfold(UNGROUPED);
    }
    for (const origin of this.mapOriginsOf(name)) {
      delete this.aliases[origin];
    }
    this.persist();
    return undo;
  }

  /** How many favorites a group holds, for the toast that reports a delete. */
  countIn(name: string): number {
    return this.entries.filter((entry) => this.groupOf(entry) === name).length;
  }

  /** A record of the current state, to hand back to {@link restore}. */
  snapshot(): FavoritesUndo {
    return {
      entries: this.entries.map((entry) => ({ ...entry })),
      groups: [...this.groups],
      aliases: { ...this.aliases },
      groupOrder: [...this.groupOrder],
    };
  }

  /** Put back a state {@link snapshot} recorded, which is what Undo does. */
  restore(undo: FavoritesUndo): void {
    this.entries = undo.entries.map((entry) => ({ ...entry }));
    this.groups = [...undo.groups];
    this.aliases = { ...undo.aliases };
    this.groupOrder = [...(undo.groupOrder ?? this.groupOrder)];
    this.persist();
  }

  /**
   * Move a favorite one place in the reader's order. It crosses into the group
   * above or below at the ends, Ungrouped included, so one key reaches every
   * place. Returns what the view announces, or undefined when nothing moved.
   */
  moveRow(path: string, delta: -1 | 1): FavoriteMove | undefined {
    const key = normalizePath(path);
    const groups = this.grouped();
    const from = groups.findIndex((group) => group.entries.some((e) => e.path === key));
    if (from === -1) {
      return undefined;
    }
    const rows = groups[from].entries;
    const at = rows.findIndex((e) => e.path === key);
    const entry = rows[at];
    const next = at + delta;
    if (next >= 0 && next < rows.length) {
      const order = [...rows];
      order.splice(at, 1);
      order.splice(next, 0, entry);
      this.reseat(groups[from].name, order);
      this.persist();
      return { title: entry.title, group: groups[from].name, index: next + 1, total: rows.length };
    }
    const toward = from + delta;
    const target = groups[toward];
    if (!target) {
      return undefined;
    }
    const moved = { ...entry, group: target.name === UNGROUPED ? null : target.name };
    const rest = this.entries.filter((e) => e.path !== key);
    const edge = delta === -1 ? target.entries.length : 0;
    const seats = [...target.entries];
    seats.splice(edge, 0, moved);
    this.entries = rest;
    this.reseat(target.name, seats);
    this.unfold(target.name);
    this.persist();
    return {
      title: entry.title,
      group: target.name,
      index: edge + 1,
      total: seats.length,
      crossed: true,
    };
  }

  /**
   * Lay a group's rows out in `order`, in the array seats that group already
   * holds. A group's rows need not sit together in the array; only their order
   * among themselves is what the view reads.
   */
  private reseat(group: string, order: readonly FavoriteEntry[]): void {
    const seats: number[] = [];
    this.entries.forEach((entry, index) => {
      if (sameName(this.groupOf(entry), group)) {
        seats.push(index);
      }
    });
    const next = [...this.entries];
    const extra = order.slice(seats.length);
    order.slice(0, seats.length).forEach((entry, i) => {
      next[seats[i]] = entry;
    });
    // A row joining this group takes the seat after the group's last one, so
    // the group stays together in the array the flat list reads.
    const tail = seats.length > 0 ? seats[seats.length - 1] + 1 : next.length;
    this.entries = [...next.slice(0, tail), ...extra, ...next.slice(tail)];
  }

  /**
   * Put a favorite at an exact place: `index` counts the rows of `group` after
   * the row has left wherever it was. This is what a drop does, where the
   * reader aimed rather than stepped.
   */
  placeRow(path: string, group: string | null, index: number): FavoriteMove | undefined {
    const key = normalizePath(path);
    const name = group ?? UNGROUPED;
    const current = this.entries.find((entry) => entry.path === key);
    if (!current) {
      return undefined;
    }
    const was = this.groupOf(current);
    const rows = this.grouped().find((g) => sameName(g.name, name))?.entries ?? [];
    const without = rows.filter((entry) => entry.path !== key);
    const at = Math.max(0, Math.min(index, without.length));
    if (sameName(was, name) && rows.findIndex((entry) => entry.path === key) === at) {
      return undefined;
    }
    // The field is written only on a real change of group: for Ungrouped it
    // would otherwise turn an absent group into an explicit null, which says
    // the reader put it there and shuts the map out.
    const moved = sameName(was, name) ? current : { ...current, group };
    const seats = [...without];
    seats.splice(at, 0, moved);
    // The row keeps its own seat, so when this group's rows are split up in the
    // array, the other groups' rows keep the places the flat list reads them in.
    if (!sameName(was, name)) {
      this.entries = this.entries.filter((entry) => entry.path !== key);
    }
    this.reseat(name, seats);
    if (group !== null) {
      this.rememberGroup(group);
    }
    this.unfold(name);
    this.persist();
    return {
      title: current.title,
      group: name,
      index: at + 1,
      total: seats.length,
      crossed: !sameName(was, name),
    };
  }

  /** Move a named group one place. Ungrouped never moves and is always last. */
  moveGroup(name: string, delta: -1 | 1): FavoriteMove | undefined {
    const named = this.grouped()
      .map((group) => group.name)
      .filter((n) => !sameName(n, UNGROUPED));
    const at = named.findIndex((n) => sameName(n, name));
    const next = at + delta;
    if (at === -1 || next < 0 || next >= named.length) {
      return undefined;
    }
    const order = [...named];
    order.splice(at, 1);
    order.splice(next, 0, named[at]);
    this.groupOrder = order;
    this.persist();
    return { title: named[at], group: named[at], index: next + 1, total: named.length };
  }

  /** Whether the reader folded this group. */
  isGroupCollapsed(name: string): boolean {
    return this.collapsedGroups.some((n) => n === name);
  }

  /** Unfold a group, so what just landed in it is in sight. */
  private unfold(name: string): void {
    if (!this.collapsedGroups.includes(name)) {
      return;
    }
    this.collapsedGroups = this.collapsedGroups.filter((n) => n !== name);
    this.write(COLLAPSED_GROUPS_STORAGE_KEY, this.collapsedGroups);
  }

  /** Fold or unfold a group, saved by name. */
  setGroupCollapsed(name: string, collapsed: boolean): void {
    const next = this.collapsedGroups.filter((n) => n !== name);
    this.collapsedGroups = collapsed ? [...next, name] : next;
    this.write(COLLAPSED_GROUPS_STORAGE_KEY, this.collapsedGroups);
    this.notify();
  }

  /** Re-read from storage (cross-tab `storage` event sync). */
  reload(): void {
    // Every `cdk-docs:favourites*` key reaches here, folding included, so the
    // revision moves only when what Undo would restore actually differs.
    const before = JSON.stringify(this.snapshot());
    this.groups = this.readGroups();
    this.aliases = this.readAliases();
    this.collapsedGroups = this.readCollapsedGroups();
    this.groupOrder = this.readGroupOrder();
    this.entries = this.read();
    this.placeUnplaced();
    this.rememberShowing();
    if (JSON.stringify(this.snapshot()) !== before) {
      this.changes += 1;
    }
    this.notify();
  }

  subscribe(listener: FavoritesListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The map's group for a page, under the reader's name for it when they renamed it. */
  private mappedGroup(path: string): string {
    const category = categoryFor(path);
    return category ? this.mapName(category) : UNGROUPED;
  }

  /**
   * The name a category appears under: the reader's alias when they renamed
   * it, and the spelling of an existing group that differs only in case, so
   * `compute` and `Compute` cannot end up side by side.
   */
  private mapName(category: string): string {
    const name = this.aliases[category] ?? category;
    return this.groups.find((existing) => sameName(existing, name)) ?? name;
  }

  /** Map categories whose favorites currently land in `name`, so a rename or delete can follow the alias. */
  private mapOriginsOf(name: string): string[] {
    const origins = new Set<string>();
    for (const [category, alias] of Object.entries(this.aliases)) {
      if (sameName(alias, name)) {
        origins.add(category);
      }
    }
    if (CATEGORY_NAMES.some((category) => sameName(category, name))) {
      const canonical = CATEGORY_NAMES.find((category) => sameName(category, name));
      if (canonical && !this.aliases[canonical]) {
        origins.add(canonical);
      }
    }
    return [...origins];
  }

  /**
   * The entry with the map's category written onto it. A page the map cannot
   * place keeps no `group` at all, so a category added to the map later still
   * reaches it; `null` is reserved for the reader's own move to Ungrouped.
   */
  private placed(entry: FavoriteEntry): FavoriteEntry {
    if (entry.group !== undefined) {
      return entry;
    }
    const category = categoryFor(entry.path);
    if (!category) {
      return entry;
    }
    return { ...entry, group: this.mapName(category) };
  }

  /** Give the entries the map can place their group, and write the result back once. */
  private placeUnplaced(): void {
    const next = this.entries.map((entry) => this.placed(entry));
    const placedNow = next.filter((entry, index) => entry !== this.entries[index]);
    if (placedNow.length === 0) {
      return;
    }
    // A row the map places only now was never placed by the reader, so it takes
    // its A to Z seat in the group it has just joined, the way a new star does,
    // rather than keeping the seat it held among the ungrouped rows.
    let rows = next.filter((entry) => !placedNow.includes(entry));
    for (const entry of placedNow) {
      const at = this.placeInGroup(rows, entry, this.groupOf(entry));
      rows = [...rows.slice(0, at), entry, ...rows.slice(at)];
    }
    this.entries = rows;
    this.write(STORAGE_KEY, this.entries);
  }

  private read(): FavoriteEntry[] {
    // One spelling per group name: the reader's group list first, then the
    // map's (an alias or a category the reader has not renamed), then the
    // first spelling each name arrives in.
    const spelling = new Map<string, string>();
    for (const name of this.groups) {
      spelling.set(name.toLowerCase(), name);
    }
    const parsed = this.readArray(STORAGE_KEY);
    return parsed
      .filter(
        (e): e is FavoriteEntry =>
          typeof e === "object" &&
          e !== null &&
          typeof (e as FavoriteEntry).path === "string" &&
          typeof (e as FavoriteEntry).title === "string",
      )
      .map((e) => {
        const entry: FavoriteEntry = {
          path: normalizePath(e.path),
          title: e.title,
        };
        if (e.group === null || (typeof e.group === "string" && e.group !== "")) {
          entry.group =
            typeof e.group === "string" ? this.oneSpelling(e.group, spelling) : e.group;
        }
        return entry;
      });
  }

  /**
   * The one spelling a group name goes by, and no group at all for a variant of
   * Ungrouped. A group's rows are gathered by its exact name while the seats
   * they hold are found case-insensitively, so two spellings of one name would
   * show as two groups whose seats overlap, and a reseat of either would write
   * over rows of the other.
   */
  private oneSpelling(name: string, spelling: Map<string, string>): string | null {
    if (sameName(name, UNGROUPED)) {
      return null;
    }
    const key = name.toLowerCase();
    const first = spelling.get(key);
    if (first !== undefined) {
      return first;
    }
    const mapped = this.mapSpelling(name) ?? name;
    spelling.set(key, mapped);
    return mapped;
  }

  /**
   * The spelling the map gives a name, so a stored variant cannot sit beside
   * the name the rows the map places will take: a reader's alias, or a category
   * the reader has not renamed.
   */
  private mapSpelling(name: string): string | undefined {
    const alias = Object.values(this.aliases).find((value) => sameName(value, name));
    if (alias !== undefined) {
      return alias;
    }
    const category = CATEGORY_NAMES.find((value) => sameName(value, name));
    return category !== undefined && this.aliases[category] === undefined ? category : undefined;
  }

  private readGroups(): string[] {
    const names = this.readArray(GROUPS_STORAGE_KEY).filter(
      (n): n is string => typeof n === "string" && n.trim() !== "",
    );
    const seen: string[] = [];
    for (const name of names) {
      const trimmed = name.trim();
      if (!sameName(trimmed, UNGROUPED) && !seen.some((n) => sameName(n, trimmed))) {
        seen.push(trimmed);
      }
    }
    return seen;
  }

  private readAliases(): Record<string, string> {
    try {
      const raw = this.storage?.getItem(ALIASES_STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return {};
      }
      const out: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === "string" && value.trim() !== "") {
          out[key] = value.trim();
        }
      }
      return out;
    } catch {
      return {};
    }
  }

  private readCollapsedGroups(): string[] {
    return this.readArray(COLLAPSED_GROUPS_STORAGE_KEY).filter(
      (n): n is string => typeof n === "string",
    );
  }

  /** The stored group order, or an empty list when the key is absent or not an array. */
  private readGroupOrder(): string[] {
    return this.readArray(GROUP_ORDER_STORAGE_KEY)
      .filter((n): n is string => typeof n === "string")
      .filter((n) => !sameName(n, UNGROUPED));
  }

  /** Whether the order key is stored at all. A storage that refuses to read counts as absent. */
  private hasStoredOrder(): boolean {
    try {
      const raw = this.storage?.getItem(GROUP_ORDER_STORAGE_KEY);
      return raw !== null && raw !== undefined;
    } catch {
      return false;
    }
  }

  /**
   * Writes the order once for favorites saved without one: the entries are
   * sorted into the order the grouped view shows, so the first load after that
   * moves nothing there. The preview-off section reads the same array as a flat
   * list, so its rows take that order too. A key that is there but not an array
   * is rebuilt from the groups that show, A to Z, leaving the rows alone.
   */
  private migrateOrder(): void {
    if (!this.hasStoredOrder()) {
      // Nothing to migrate and nothing to write: a reader with no favorites
      // keeps empty storage.
      if (this.entries.length === 0 && this.groups.length === 0) {
        return;
      }
      const order = [...new Set(this.entries.map((e) => this.groupOf(e)))]
        .filter((name) => !sameName(name, UNGROUPED))
        .sort(byName);
      this.groupOrder = [...new Set([...this.groups, ...order].filter((n) => !sameName(n, UNGROUPED)))].sort(
        byName,
      );
      this.entries = this.inDisplayOrder();
      this.write(STORAGE_KEY, this.entries);
      this.write(GROUP_ORDER_STORAGE_KEY, this.groupOrder);
      return;
    }
    if (this.groupOrder.length === 0 && this.namedGroups().length > 0) {
      this.groupOrder = this.namedGroups().sort(byName);
      this.write(GROUP_ORDER_STORAGE_KEY, this.groupOrder);
    }
  }

  /** Every group that shows, Ungrouped left out. */
  private namedGroups(): string[] {
    const names = new Set([...this.groups, ...this.entries.map((e) => this.groupOf(e))]);
    names.delete(UNGROUPED);
    return [...names];
  }

  /** The entries sorted groups A to Z with rows A to Z by title, which is the order a first load writes. */
  private inDisplayOrder(): FavoriteEntry[] {
    const groups = [...this.namedGroups()].sort(byName);
    const rank = (entry: FavoriteEntry): number => {
      const name = this.groupOf(entry);
      const at = groups.findIndex((g) => sameName(g, name));
      return at === -1 ? groups.length : at;
    };
    return [...this.entries].sort(
      (a, b) => rank(a) - rank(b) || byName(a.title, b.title),
    );
  }

  private readArray(key: string): unknown[] {
    try {
      const raw = this.storage?.getItem(key);
      if (!raw) {
        return [];
      }
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    this.changes += 1;
    // Pruned in memory as well as on the way out, so a group that comes back
    // in this session takes the same place it would take after a reload.
    this.groupOrder = this.orderToStore();
    this.write(STORAGE_KEY, this.entries);
    this.write(GROUPS_STORAGE_KEY, this.groups);
    this.write(ALIASES_STORAGE_KEY, this.aliases);
    this.write(GROUP_ORDER_STORAGE_KEY, this.groupOrder);
    this.notify();
  }

  /** The order without names no group answers to any more, which is what a write drops. */
  private orderToStore(): string[] {
    const showing = this.namedGroups();
    return this.groupOrder.filter((name) => showing.some((n) => sameName(n, name)));
  }

  private write(key: string, value: unknown): void {
    try {
      this.storage?.setItem(key, JSON.stringify(value));
    } catch {
      // Storage full or unavailable: favorites stay in-memory this session.
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.entries);
    }
  }
}

let singleton: FavoritesStore | undefined;

/** Shared browser store (memory-only during SSR). */
export function favoritesStore(): FavoritesStore {
  singleton ??= new FavoritesStore(
    typeof localStorage === "undefined" ? undefined : localStorage,
  );
  return singleton;
}
