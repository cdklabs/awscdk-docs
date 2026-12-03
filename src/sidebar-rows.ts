/**
 * The rows of one service in the generated API sidebar, read the way the Explorer's Services view lists them.
 *
 * A service's chunk (`docs/public/api-sidebar/chunks/<service>`) is the generated tree for that service: its overview
 * pages first, then one group per resource (a leaf per construct, plus kind groups for the supporting types) or,
 * for a service with a single resource, the constructs and kind groups directly. This module flattens that tree
 * into three lists under one rule, shared by docgen (which writes each service's construct count into the served
 * skeleton, so a closed row shows it without loading the chunk) and the client (which lists the same rows once the
 * service is open), so the count on a closed row always equals the rows under `Constructs` once it is open.
 *
 * It also holds the page-id and module-ownership rule (`rowPageId`, `moduleOf`, `moduleRowCounts`, `rowOwners`) that
 * docgen's build-failing checks in `splitSidebarChunks` and the Packages view use.
 *
 * Framework-free and dependency-free: docgen runs it in Node, the theme in the browser, and the tests in plain Node.
 */

/** The structural shape both `SidebarItem` (docgen) and `ApiSidebarNode` (theme) satisfy. */
export interface SidebarRowNode {
  readonly text: string;
  readonly link?: string;
  /** Stable kind of a type leaf. Absent on an overview (readme) leaf, which is how the two are told apart. */
  readonly kind?: string;
  readonly kindGroup?: boolean;
  readonly chunk?: string;
  readonly items?: readonly SidebarRowNode[];
}

export interface ServiceRows<T extends SidebarRowNode> {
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
export function isOverviewRow(node: SidebarRowNode): boolean {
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

/** The number of construct rows of a service: what the Services view shows on a closed service row. */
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
 * counted) each module owns in one section's items, by module id. The Packages view shows these counts on a closed
 * module row and on a package heading before any chunk is loaded, so docgen writes them into the served skeleton
 * by the ownership rule the client also uses (`moduleOf`, `rowPageId`). The client lists the rows with its own walk;
 * `test/api-layout.test.ts` checks that each count equals the rows it lists.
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
