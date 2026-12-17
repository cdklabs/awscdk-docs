/**
 * The rows of one service in the generated API sidebar, read the way the Explorer's Services view lists them.
 *
 * A service's chunk (`docs/public/api-sidebar/chunks/<service>`) is the generated tree for that service: its overview
 * pages first, then one group per resource (a leaf per construct, plus kind groups for the supporting types) or,
 * for a service with a single resource, the constructs and kind groups directly. This module flattens that tree
 * into three lists under one rule, shared by docgen (which writes each service's row counts per filter fact into
 * the served skeleton, so a closed row shows its count without loading the chunk) and the client (which lists the
 * same rows once the service is open), so the count on a closed row always equals the construct and type rows the
 * open service lists: those of its `Constructs` and `Types` parts plus those inside the folds of its `Resources`
 * part.
 *
 * It also holds the page-id and module-ownership rule (`rowPageId`, `moduleOf`, `rowOwners`) that docgen's
 * build-failing checks in `splitSidebarChunks` and the Packages view use, and the filter facts (`rowFact`,
 * `factCounts`, `moduleFactCounts`) docgen writes as `facts` and `moduleFacts`.
 *
 * Framework-free and dependency-free: docgen runs it in Node, the theme in the browser, and the tests in plain Node.
 */

/** A type's jsii stability when it is not stable. */
export type RowStability = 'experimental' | 'deprecated';

/** The structural shape both `SidebarItem` (docgen) and `ApiSidebarNode` (theme) satisfy. */
export interface SidebarRowNode {
  readonly text: string;
  readonly link?: string;
  /** Stable kind of a type leaf. Absent on an overview (readme) leaf, which is how the two are told apart. */
  readonly kind?: string;
  /** Construct level tag of a leaf (`L1`, `L2`, `L3`). */
  readonly level?: string;
  readonly stability?: RowStability;
  /** An L1 leaf whose resource has an L2 in the same section. */
  readonly covered?: boolean;
  /** The CloudFormation resource a construct leaf represents, which the Services view folds it under. */
  readonly resource?: string;
  /** Docgen's mark on a helper type (see {@link isHelperRow}), so a regrouped list still knows it. */
  readonly helper?: boolean;
  readonly kindGroup?: boolean;
  readonly chunk?: string;
  readonly items?: readonly SidebarRowNode[];
}

interface ServiceRows<T extends SidebarRowNode> {
  /** Overview pages: the leaves at the service's top level that are readmes (no `kind`). In tree order. */
  readonly overviews: T[];
  /**
   * Construct rows: every leaf outside a kind group that is not an overview, plus the leaves of the `Constructs`
   * kind group, resource by resource in tree order.
   */
  readonly constructs: T[];
  /**
   * Supporting types by kind group name (`Mixins`, `Others`, ...), merged across the service's resources. A kind
   * group's leaves include docgen's kind-less `Type index` row for types without a page of their own; callers
   * that count types tell it apart by its missing `kind`.
   */
  readonly kinds: Map<string, T[]>;
}

/** The kind group docgen gives constructs in a flat section; its leaves are construct rows, not supporting types. */
const CONSTRUCTS_KIND = 'Constructs';

/** Whether a leaf is an overview (readme) page rather than a type page: type leaves carry a `kind`, readmes do not. */
function isOverviewRow(node: SidebarRowNode): boolean {
  return node.kind === undefined;
}

function isLeaf(node: SidebarRowNode): boolean {
  return !node.chunk && (!node.items || node.items.length === 0);
}

/** Every leaf under a node, in tree order. */
function leaves<T extends SidebarRowNode>(items: readonly T[]): T[] {
  const out: T[] = [];
  for (const node of items) {
    if (isLeaf(node)) out.push(node);
    else out.push(...leaves((node.items ?? []) as readonly T[]));
  }
  return out;
}

/**
 * Classify one service's loaded items into overview, construct and kind-group rows. A leaf at the top level is an
 * overview when it has no `kind` (a readme), else a construct; a kind group's leaves are supporting types of that kind,
 * except the `Constructs` kind group, whose leaves are constructs; any other group (a resource, `General`) is
 * walked with the same rule, its leaves being constructs.
 */
export function serviceRows<T extends SidebarRowNode>(items: readonly T[]): ServiceRows<T> {
  const rows: ServiceRows<T> = { overviews: [], constructs: [], kinds: new Map() };
  const walk = (nodes: readonly T[], top: boolean): void => {
    for (const node of nodes) {
      if (isLeaf(node)) {
        if (top && isOverviewRow(node)) rows.overviews.push(node);
        else rows.constructs.push(node);
        continue;
      }
      const children = (node.items ?? []) as readonly T[];
      if (!node.kindGroup) {
        walk(children, false);
        continue;
      }
      const kindLeaves = leaves(children);
      if (node.text === CONSTRUCTS_KIND) {
        rows.constructs.push(...kindLeaves);
        continue;
      }
      const list = rows.kinds.get(node.text);
      if (list) list.push(...kindLeaves);
      else rows.kinds.set(node.text, [...kindLeaves]);
    }
  };
  walk(items, true);
  return rows;
}

/** The number of construct rows of a service, unfiltered: a lower bound the tests check `facts` against. */
export function constructCount(items: readonly SidebarRowNode[]): number {
  return serviceRows(items).constructs.length;
}

/** The page id of a generated link: its last path segment, less a readme's `-readme` suffix. */
export function rowPageId(link: string | undefined): string {
  const last = (link ?? '').replace(/\/+$/, '').split('/').pop() ?? '';
  return last.replace(/-readme$/, '');
}

/**
 * The module that owns a page, by page id: the longest module id (a section's `modules` entry, such as
 * `aws-cdk-lib.aws_s3`) that is the page id or a dot-separated prefix of it. `aws-cdk-lib.aws_s3.CfnBucket.Policy`
 * belongs to `aws-cdk-lib.aws_s3`, `aws-cdk-lib.aws_s3_assets.Asset` to `aws-cdk-lib.aws_s3_assets`. Undefined when
 * no module id is a prefix.
 */
export function moduleOf(id: string, modules: ReadonlySet<string>): string | undefined {
  let candidate = id;
  for (;;) {
    if (modules.has(candidate)) return candidate;
    const dot = candidate.lastIndexOf('.');
    if (dot === -1) return undefined;
    candidate = candidate.slice(0, dot);
  }
}

/**
 * The number of construct and type rows (every leaf with a `kind`; overviews and `Type index` rows are not
 * counted) each module owns in one section's items, by module id, unfiltered, by the ownership rule the client also
 * uses (`moduleOf`, `rowPageId`). Docgen writes the same rows per filter fact instead (`moduleFactCounts`); the tests
 * check those against these totals.
 */
export function moduleRowCounts(items: readonly SidebarRowNode[], modules: ReadonlySet<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const leaf of leaves(items)) {
    if (leaf.kind === undefined || !leaf.link) continue;
    const owner = moduleOf(rowPageId(leaf.link), modules);
    if (owner !== undefined) counts.set(owner, (counts.get(owner) ?? 0) + 1);
  }
  return counts;
}

/**
 * Who owns the rows of a section's items, over every linked leaf (Overview and `Type index` rows included): the
 * module ids that own at least one, and the links no module id owns.
 */
export function rowOwners(
  items: readonly SidebarRowNode[],
  modules: ReadonlySet<string>,
): { owners: Set<string>; unowned: string[] } {
  const owners = new Set<string>();
  const unowned: string[] = [];
  for (const leaf of leaves(items)) {
    if (!leaf.link) continue;
    const owner = moduleOf(rowPageId(leaf.link), modules);
    if (owner === undefined) unowned.push(leaf.link);
    else owners.add(owner);
  }
  return { owners, unowned };
}

/** The generated tree's group of the types that belong to no resource. */
export const GENERAL_GROUP = 'General';

/** The kind group whose structs, interfaces, enums and property types are helper types. */
export const OTHERS_KIND = 'Others';
const HELPER_KINDS: ReadonlySet<string> = new Set(['struct', 'interface', 'enum', 'cfn-property']);

/** Whether a row is a helper type: a struct, interface, enum or property type in the `Others` kind group. */
export function isHelperRow(node: SidebarRowNode, kindGroup: string | undefined): boolean {
  if (node.helper) return true;
  return kindGroup === OTHERS_KIND && node.kind !== undefined && HELPER_KINDS.has(node.kind);
}

/**
 * The facts the Explorer's filter settings read from a row, as a three-letter key: the level class (`c` an L1 an L2
 * covers, `l` any other L1, `o` everything else), the stability (`s`table, `e`xperimental, `d`eprecated) and whether
 * it is a helper type (`y`, `n`). Counts on closed rows are kept per key, so the client sums the keys the settings
 * keep without loading a chunk.
 */
export function rowFact(node: SidebarRowNode, kindGroup: string | undefined): string {
  const level = node.level === 'L1' ? (node.covered ? 'c' : 'l') : 'o';
  const stability = node.stability === 'deprecated' ? 'd' : node.stability === 'experimental' ? 'e' : 's';
  return `${level}${stability}${isHelperRow(node, kindGroup) ? 'y' : 'n'}`;
}

/** Row counts by fact key (see {@link rowFact}), written sparsely: only the keys that occur. */
type FactCounts = Readonly<Record<string, number>>;

/** Every leaf under some items with the name of the kind group it sits in, if any. */
function leavesInKindGroups<T extends SidebarRowNode>(
  items: readonly T[],
  kindGroup?: string,
): { leaf: T; kindGroup: string | undefined }[] {
  const out: { leaf: T; kindGroup: string | undefined }[] = [];
  for (const node of items) {
    if (isLeaf(node)) out.push({ leaf: node, kindGroup });
    else out.push(...leavesInKindGroups((node.items ?? []) as readonly T[], node.kindGroup ? node.text : kindGroup));
  }
  return out;
}

/** Count rows by fact key, with the keys in a stable order. */
export function factCounts(rows: readonly { leaf: SidebarRowNode; kindGroup: string | undefined }[]): FactCounts {
  const counts: Record<string, number> = {};
  for (const { leaf, kindGroup } of rows) {
    const key = rowFact(leaf, kindGroup);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * The construct and type rows of a service by fact key: what a Services row counts under any settings. A kind group's
 * kind-less `Type index` row is listed, not counted.
 */
export function serviceFactCounts(items: readonly SidebarRowNode[]): FactCounts {
  const rows = serviceRows(items);
  return factCounts([
    ...rows.constructs.map((leaf) => ({ leaf, kindGroup: undefined })),
    ...[...rows.kinds].flatMap(([kindGroup, list]) =>
      list.filter((leaf) => leaf.kind !== undefined).map((leaf) => ({ leaf, kindGroup })),
    ),
  ]);
}

/**
 * The construct and type rows each module owns in one section's items, by module id and fact key: what a closed
 * Packages module row and package heading count under any settings. The same rows {@link moduleRowCounts} counts.
 */
export function moduleFactCounts(
  items: readonly SidebarRowNode[],
  modules: ReadonlySet<string>,
): Map<string, FactCounts> {
  const byModule = new Map<string, { leaf: SidebarRowNode; kindGroup: string | undefined }[]>();
  for (const row of leavesInKindGroups(items)) {
    if (row.leaf.kind === undefined || !row.leaf.link) continue;
    const owner = moduleOf(rowPageId(row.leaf.link), modules);
    if (owner === undefined) continue;
    const list = byModule.get(owner) ?? [];
    list.push(row);
    byModule.set(owner, list);
  }
  return new Map([...byModule].map(([id, rows]) => [id, factCounts(rows)]));
}

/**
 * Fact counts as the served skeleton carries them: each key followed by its count (`csn2lsn8osn6`), the keys in
 * {@link factCounts} order. An empty string is no rows.
 */
export function encodeFactCounts(counts: FactCounts): string {
  return Object.entries(counts).map(([key, n]) => `${key}${n}`).join('');
}

const FACT_ENTRY = /([clo][sed][yn])(\d+)/g;

/** Read {@link encodeFactCounts} back. */
export function decodeFactCounts(encoded: string | undefined): FactCounts {
  const counts: Record<string, number> = {};
  for (const [, key, n] of (encoded ?? '').matchAll(FACT_ENTRY)) counts[key] = Number(n);
  return counts;
}

/** The rows of some fact counts whose key `keep` accepts; every row when `keep` is absent. */
export function sumFactCounts(counts: FactCounts, keep?: (key: string) => boolean): number {
  let sum = 0;
  for (const [key, n] of Object.entries(counts)) if (!keep || keep(key)) sum += n;
  return sum;
}

/** Several fact counts added together, with the keys in a stable order. */
export function addFactCounts(list: readonly FactCounts[]): FactCounts {
  const sum: Record<string, number> = {};
  for (const counts of list) for (const [key, n] of Object.entries(counts)) sum[key] = (sum[key] ?? 0) + n;
  return Object.fromEntries(Object.entries(sum).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Construct levels in reading order: the highest-level, most opinionated construct first and the raw CloudFormation
 * resource last, because an L3 pattern is the answer for most callers and an L1 is the escape hatch.
 */
const LEVEL_ORDER: readonly string[] = ['L3', 'L2', 'L1'];

/**
 * A construct level's place in reading order: L3, L2, L1, then everything without a level (types that are not
 * constructs, and constructs the heuristics could not place), which share the last rank. The one order of construct
 * rows: docgen's `byLevelThenName` (the generated sidebar's leaf lists and the overview pages' type lists) and every
 * list view of the Explorer rank by it.
 */
export function levelRank(level?: string): number {
  const rank = level ? LEVEL_ORDER.indexOf(level) : -1;
  return rank === -1 ? LEVEL_ORDER.length : rank;
}
