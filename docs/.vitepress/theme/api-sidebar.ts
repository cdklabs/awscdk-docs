/**
 * Client-side logic for the lazy-loaded API sidebar.
 *
 * The generated Service -> Resource -> Kind tree (one leaf per documented type,
 * ~21.9k entries) is emitted once by docgen as static assets under
 * `docs/public/api-sidebar/` — a skeleton of section nodes, one chunk per
 * section, and `chunks.<hash>.js` with every chunk's items — rather than inlined
 * into every API page. The `ApiSidebar` component fetches the skeleton once per
 * session, a chunk when its section is needed and, for the filter, the file with
 * every chunk in one request, and renders native `<a>` links, preserving SPA navigation,
 * active-state, the mobile drawer, and theming.
 *
 * Framework-free (no Vue, no DOM, no fetch at import time) so these helpers can
 * be unit-tested in plain Node.
 */

import { type FilterSettings, keepsFact } from './explorer-filter-rules';
import {
  filterWords,
  groupWords,
  namesGroup,
  rankResults,
  readName,
  STRUCTURAL_WORDS,
  type ResultRow,
} from './explorer-filter-results';
import {
  addFactCounts,
  decodeFactCounts,
  encodeFactCounts,
  factCounts,
  GENERAL_GROUP,
  levelRank,
  moduleOf,
  OTHERS_KIND,
  rowFact,
  rowPageId,
  type RowStability,
  serviceRows,
  sumFactCounts,
} from '../../../src/sidebar-rows';
import { API_DOCS_ROOT } from '../../../src/site-routes';

export type ApiSidebarKind =
  | 'construct'
  | 'mixin'
  | 'class'
  | 'struct'
  | 'interface'
  | 'enum'
  | 'cfn-resource'
  | 'cfn-property';

export type ApiSidebarPackageModuleData = readonly [
  flags: string,
  scopedAssemblies: readonly string[],
  extras?: readonly (readonly [fqn: string, flags: number])[],
];

export interface ApiSidebarPackageModule {
  readonly fqn: string;
  readonly assembly: string;
  readonly service: boolean;
  readonly cloudFormationOnly: boolean;
  readonly overview?: string;
  readonly sectionStems: readonly string[];
}

export interface ApiSidebarNode {
  readonly text: string;
  /**
   * Canonical display label when it should differ from `text`: nested type names
   * keep their owner-qualified `text` (`CfnBucket.PolicyProperty`) as identity
   * while displaying only the last FQN segment (`PolicyProperty`). Absent when
   * they coincide.
   */
  readonly label?: string;
  /** Site-absolute link to a page (leaves only). */
  readonly link?: string;
  /** Whether a group starts collapsed (advisory; runtime state is separate). */
  readonly collapsed?: boolean;
  /**
   * Per-language display labels. `text` is the canonical (language-stable) label
   * and doubles as the node's stable identity (group keys, filter matching);
   * only languages whose display differs are present. Absent on single-language
   * builds.
   */
  readonly labels?: Readonly<Record<string, string>>;
  /**
   * Fixed structural header: renders as a non-collapsible section heading with
   * its children always visible — the top-level Framework / Services nodes.
   * Never toggles, so it needs no expansion-state key.
   */
  readonly section?: boolean;
  /**
   * Marks a kind group (Constructs / Mixins / Facades / Traits / Others) so the
   * tree can de-emphasize it without guessing from depth. Read by
   * `ApiSidebarItem.vue` as the `data-kind-group` attribute the stylesheet keys
   * that de-emphasis on; survives filtering via `filterSidebarTree`'s node
   * spread. Absent on everything that is not a kind group.
   */
  readonly kindGroup?: boolean;
  /**
   * Construct level of a leaf, rendered as a compact tag before the name. Kept
   * out of `text`/`label` because those are the node's identity (group keys,
   * filter matching), so a level folded into the label would make `Bucket` match
   * a filter for `l2`. Absent on groups and non-leveled constructs.
   */
  readonly level?: 'L1' | 'L2' | 'L3';
  /** A type leaf's jsii stability when it is `experimental` or `deprecated`; absent when stable. */
  readonly stability?: RowStability;
  /** An L1 leaf whose resource has an L2 in the same section. */
  readonly covered?: boolean;
  /** The CloudFormation resource a construct leaf represents (`AWS::S3::Bucket`), which the Services view folds by. */
  readonly resource?: string;
  /** A helper type, as docgen marks it in an `Others` kind group (`isHelperRow`). */
  readonly helper?: boolean;
  /**
   * The row of the current page, which the filter settings would hide: the list views keep it, tagged `Filtered
   * out`, so the reader sees where they are. Client-derived only.
   */
  readonly filteredOut?: boolean;
  /** Owning jsii module FQN for a type leaf. */
  readonly module?: string;
  /** Stable package-view kind for a type leaf. */
  readonly kind?: ApiSidebarKind;
  /** Compact module metadata used to regroup existing leaves by package. Present on the served skeleton root only. */
  readonly packageModules?: ApiSidebarPackageModuleData;
  /** Whether a package entry contains only CloudFormation types. */
  readonly cloudFormationOnly?: boolean;
  /** Chunk files needed to materialize a package-view entry. */
  readonly chunks?: readonly string[];
  /**
   * Name of the file holding every chunk's items, keyed by chunk file name.
   * Present on the first root of the served skeleton only.
   */
  readonly allChunks?: string;
  /** Page-id stems (`<docId>[.<submodule>]`) whose pages this section owns. Section nodes only. */
  readonly modules?: readonly string[];
  /** Name of the chunk file holding this section's items, which the served skeleton omits. */
  readonly chunk?: string;
  /**
   * A number shown at the row's right edge. On a Services row, the construct and type rows its skeleton `facts`
   * count (`src/sidebar-rows.ts`); on the rows the list views derive (`servicesViewTree`, `frameworkViewTree`,
   * `packagesViewTree`), the row count of a part and of a kind group, a module row's type rows, a Framework fold
   * row's (`Core`, a module) type rows, the construct and type rows of a package heading or a package's module row,
   * and a Services resource fold's construct rows. The Services `Resources` part counts its fold rows and its
   * `Constructs` part its construct rows, not the constructs inside the folds. In a Services filter result every
   * service, part, fold row and kind group counts the matching rows under it, types included. Absent everywhere else.
   */
  readonly count?: number;
  /**
   * A part of an open service in the Services view (`Modules`, `Resources`, `Constructs`, `Types`), a Core group or the
   * `Modules` sub-heading of the Framework view, or a `Constructs`, `Types` or `Modules` sub-heading of a package or
   * an open module in the Packages view: a sub-heading over a fold button (folded by `headingFoldKey(key)`); its
   * rows sit one level below the part and are hidden while it is folded. Client-derived only.
   */
  readonly part?: boolean;
  /**
   * A fold row of the `Resources` part of an open service in the Services view: one CloudFormation resource that an
   * L1 of the service represents, holding the constructs that represent it and then its type kind groups. Its
   * `count` is its construct rows; under the filter settings, a fold with no construct row left but with types counts
   * its type rows instead (`typeCount`); in a filter result, its matching rows. Client-derived only.
   */
  readonly resourceFold?: boolean;
  /**
   * A fold row or kind group of a Services filter result holding more rows than `OPEN_RESULT_ROWS`: it starts closed
   * unless it holds the current page, where every other group of the results starts open. Client-derived only.
   */
  readonly startsClosed?: boolean;
  /** A line of text where rows would be, drawn like a row but no link: the Related view's too-many line. */
  readonly line?: boolean;
  /**
   * A module row of the Services view: the overview link of a service's other module, named by its id. In the
   * Services view its `facts` are the type rows of the service its module owns, so the filter settings count the rows
   * the list shows.
   */
  readonly moduleRow?: boolean;
  /**
   * A service row of the Services view, closed or open. It counts the construct and type rows listed under it, and
   * the filter settings leave it out when it would count none. Client-derived only.
   */
  readonly serviceRow?: boolean;
  /**
   * A library heading of the Framework view (`AWS CDK Library`, `Constructs library`): a heading over a fold button,
   * carrying the package id (`aws-cdk-lib`, `constructs`) shown under the name. It folds by `headingFoldKey(key)`,
   * so its own key stays free for the active page's ancestors. Its text is the first segment of every row key
   * beneath it (`AWS CDK Library` › `Modules` › `Core`), so renaming it drops the stored folds. The filter never
   * matches its name: a term matches a row or the fold row that holds it. Client-derived only.
   */
  readonly library?: string;
  /**
   * The second line of a fold row of the Framework view: a module row shows its label and, under it, the module
   * id without the library prefix (`custom_resources`). The filter matches it in place of `text`. Client-derived
   * only.
   */
  readonly subtext?: string;
  /**
   * A fold row whose `count` is a number of type rows (`Core`, a Framework module, a Packages module row, a Services
   * resource fold whose constructs the filter settings all hide), so it reads `Core, 329 types` rather than with the
   * default `constructs` noun. The filter reads it too: a Framework fold
   * row with `typeCount` whose chunk has not landed is kept unsearched (`filterSidebarTree`); a Packages module
   * row (`packageModule`) is not, since its package heading already shows the rows are pending. Client-derived only.
   */
  readonly typeCount?: boolean;
  /**
   * On a section of the served skeleton, one entry per entry of `modules`: the construct and type rows that module
   * owns, counted per filter fact (`decodeFactCounts`), which the Packages view shows before any chunk is loaded.
   */
  readonly moduleFacts?: readonly string[];
  /**
   * On a section of the served skeleton, one character per entry of `modules`: `1` for a module whose overview page
   * is not a row of the section's chunk. The Packages view adds that module's Overview row itself, from the id.
   */
  readonly moduleOverviews?: string;
  /**
   * The rows a row's count counts, per filter fact (`decodeFactCounts`): on a Services section of the served
   * skeleton its construct and type rows, on a Services module row the type rows of its module, on a Packages module
   * row and package heading their construct and type rows. The filter settings sum the facts they keep
   * (`withFilterSettings`), so a closed row needs no chunk.
   */
  readonly facts?: string;
  /**
   * A package heading of the Packages view (`aws-cdk-lib`, `@aws-cdk/aws-amplify-alpha`): an `<h2>` around a fold
   * button, folded by `headingFoldKey(key)`, that pins while its rows scroll, over every row of the package. Its
   * text is the package id, and it is the first segment of every row key beneath it (`aws-cdk-lib` › `Modules` ›
   * `aws_s3`). Unlike a library heading, the filter matches its name (`namesPackage`), so a term naming the package
   * keeps every row of it. Client-derived only.
   */
  readonly packageHeading?: boolean;
  /**
   * On a package heading, the chunk holding the package's own rows (its Overview, constructs and types) while that
   * chunk is not loaded; a loading line holds their place, and that line (not the pinned heading) fetches the chunk
   * once in view. Absent once the rows are here, and on a package without rows of its own. Client-derived only.
   */
  readonly ownChunk?: string;
  /** A module row of the Packages view: a fold row named by its module id. Client-derived only. */
  readonly packageModule?: boolean;
  /**
   * On a module row that sits under a group row of the Packages view (`interfaces` › `aws_s3`): the module's whole
   * id without the package prefix (`interfaces.aws_s3`), since `text` is only the part after the first dot. Names
   * the row's element, and marks the row as one that does not pin. Client-derived only.
   */
  readonly moduleName?: string;
  /**
   * On a package heading, set while the package's own rows or any of its modules' rows are not loaded yet, so a
   * filtered heading shows no count until every row it would count is here. Client-derived only.
   */
  readonly rowsPending?: boolean;
  /**
   * A fold row of the Related view, or its `Related to <Name>` heading (`related:view`): its whole key, in place of
   * the path of its ancestors' texts, so the fold is the same on every page (`related:works`,
   * `related:works:Lambda`). The view sets the row's `count` itself, also
   * while filtering, when it is the number of matches under the row. Client-derived only.
   */
  readonly key?: string;
  /** A type row of the Related view whose name another row beside it shares: its namespace, shown after the name. */
  readonly note?: string;
  readonly items?: ApiSidebarNode[];
}

/**
 * The label to display for a node under the active language: the language's
 * variant when the generated tree carries one, else the canonical short label,
 * else the canonical text. Links and group keys always use the canonical text
 * (the filter matches the label too), so display shortening and language
 * switching relabel in place.
 */
export function displayLabel(node: ApiSidebarNode, lang: string): string {
  return node.labels?.[lang] ?? node.label ?? node.text;
}

/** Separator for composing a group's stable key from its ancestor texts. */
const KEY_SEP = '\u0000';

/**
 * Normalize a path for comparison: drop the site base, any leading slash, a
 * `.html` suffix, a trailing `/index`, and a trailing slash. VitePress route
 * paths carry the base and may end in `.html`; generated sidebar links are
 * clean and site-absolute, so both sides must be normalized before an
 * equality check.
 */
export function normalizePath(path: string, base = '/'): string {
  let p = path;
  if (base && base !== '/') {
    const trimmed = base.replace(/\/+$/, '');
    if (p === trimmed) {
      p = '/';
    } else if (p.startsWith(trimmed + '/')) {
      p = p.slice(trimmed.length);
    }
  }
  return p
    .replace(/^\/+/, '')
    .replace(/\.html$/, '')
    .replace(/\/index$/, '')
    .replace(/\/+$/, '');
}

/** Site-absolute path of a served api-sidebar asset, by the hashed filename themeConfig carries; empty when absent. */
export function apiSidebarAsset(file: string): string {
  return file ? `/api-sidebar/${file}` : '';
}

/** Site-absolute path of the chunk file holding one section's items, named by the skeleton. */
export function chunkAsset(chunk: string): string {
  return `/api-sidebar/chunks/${chunk}`;
}

/** The first segment of a group key: the text of its root node (a package id in the Packages view). */
export function rootKeyOf(key: string): string {
  const end = key.indexOf(KEY_SEP);
  return end === -1 ? key : key.slice(0, end);
}

/** Stable key for a group node: the path of its ancestor texts. */
export function groupKey(parentKey: string, text: string): string {
  return parentKey ? `${parentKey}${KEY_SEP}${text}` : text;
}

/** The suffix of a heading's fold key. */
const HEADING_FOLD = `${KEY_SEP}\u0001fold`;

/**
 * The key a group heading (a part, a library or package heading) is folded by. A heading starts open, so the
 * expansion state holds this key while the heading is folded, and the heading's own key stays free for the
 * ancestors the current page opens.
 */
export function headingFoldKey(key: string): string {
  return `${key}${HEADING_FOLD}`;
}

function isLeaf(node: ApiSidebarNode): boolean {
  return !node.chunk && (!node.items || node.items.length === 0);
}

/**
 * Whether a section's items are still in its chunk file rather than in the tree. A module row of the Packages view
 * names its chunk only until that is loaded, so it waits for it even when it already lists its Overview row.
 */
export function isUnloadedChunk(node: ApiSidebarNode): boolean {
  return !!node.chunk && (!!node.packageModule || !node.items || node.items.length === 0);
}

/**
 * Keys of the root groups the generated tree marks pre-opened (`collapsed:
 * false`) — the Framework / Services groupings — so the sidebar opens them on
 * load. Root-only: deeper `collapsed` flags stay advisory.
 */
export function preOpenedRootKeys(nodes: readonly ApiSidebarNode[]): Set<string> {
  const keys = new Set<string>();
  for (const node of nodes) {
    if (!isLeaf(node) && node.collapsed === false) {
      keys.add(groupKey('', node.text));
    }
  }
  return keys;
}

/**
 * Every group key in the tree. Used to prune the persisted disclosure store of
 * keys that no longer exist, so a renamed or removed module cannot keep a dead
 * entry alive or resurrect it if the name returns.
 */
export function groupKeys(nodes: readonly ApiSidebarNode[]): Set<string> {
  const keys = new Set<string>();
  const walk = (items: readonly ApiSidebarNode[], parentKey: string): void => {
    for (const node of items) {
      if (isLeaf(node)) continue;
      const key = groupKey(parentKey, node.text);
      keys.add(key);
      walk(node.items ?? [], key);
    }
  };
  walk(nodes, '');
  return keys;
}

/** Keys of every group in the tree, descending only into sections whose items are loaded. */
export function loadedGroupKeys(nodes: readonly ApiSidebarNode[]): Set<string> {
  const keys = new Set<string>();
  const walk = (items: readonly ApiSidebarNode[], parentKey: string): void => {
    for (const node of items) {
      if (isLeaf(node)) continue;
      const key = groupKey(parentKey, node.text);
      keys.add(key);
      if (!isUnloadedChunk(node)) walk(node.items ?? [], key);
    }
  };
  walk(nodes, '');
  return keys;
}

/**
 * Keys a disclosure store may keep: every loaded group, stored keys under sections still unloaded, and the fold key
 * of each heading that is still a group of the tree.
 */
export function retainedGroupKeys(
  nodes: readonly ApiSidebarNode[],
  storedKeys: Iterable<string>,
): Set<string> {
  const keys = loadedGroupKeys(nodes);
  const unloaded: string[] = [];
  // A package heading whose own rows are not loaded yet keeps the folds stored under its own rows, but not those
  // under its module rows: those come from the skeleton, so a dead module key is pruned as anywhere else (a module
  // row whose chunk is not loaded keeps its own folds through the unloaded-section rule).
  const ownRows: { prefix: string; modules: string }[] = [];
  const walk = (items: readonly ApiSidebarNode[], parentKey: string): void => {
    for (const node of items) {
      const key = groupKey(parentKey, node.text);
      // It may have no items of its own, so this comes before the leaf check.
      if (node.ownChunk) {
        ownRows.push({ prefix: key + KEY_SEP, modules: groupKey(key, PACKAGE_MODULES_PART) + KEY_SEP });
      }
      if (isLeaf(node)) continue;
      if (isUnloadedChunk(node)) unloaded.push(key + KEY_SEP);
      else walk(node.items ?? [], key);
    }
  };
  walk(nodes, '');
  const groups = new Set(keys);
  for (const stored of storedKeys) {
    const underUnloaded = unloaded.some((prefix) => stored.startsWith(prefix));
    const underOwnRows = ownRows.some(({ prefix, modules }) => stored.startsWith(prefix) && !stored.startsWith(modules));
    // A heading's fold is kept while the heading is a group of the tree.
    const heading = stored.endsWith(HEADING_FOLD) && groups.has(stored.slice(0, -HEADING_FOLD.length));
    if (underUnloaded || underOwnRows || heading) keys.add(stored);
  }
  return keys;
}

/**
 * The chunk owning a normalized page path (`<prefix><stem>.<Type>` or `<prefix><stem>-readme`); longest stem wins.
 * A stem the skeleton flags (`moduleOverviews`) and counts no row for (`moduleFacts`) is passed over, so the
 * overview page of a package with no row names no chunk. Such a page of a submodule still falls to the longest
 * shorter stem that owns rows (`aws-cdk-lib` for `aws-cdk-lib.<submodule>-readme`).
 */
export function chunkForPath(
  nodes: readonly ApiSidebarNode[],
  activePath: string,
  docsPrefix: string,
): string | undefined {
  let best: { chunk: string; length: number } | undefined;
  const visit = (items: readonly ApiSidebarNode[]): void => {
    for (const node of items) {
      if (node.chunk && node.modules) {
        for (const [index, stem] of node.modules.entries()) {
          const rowless =
            node.moduleOverviews?.[index] === '1' &&
            sumFactCounts(decodeFactCounts(node.moduleFacts?.[index] ?? '')) === 0;
          if (rowless) continue;
          const owns =
            activePath === `${docsPrefix}${stem}-readme` || activePath.startsWith(`${docsPrefix}${stem}.`);
          if (owns && (!best || stem.length > best.length)) {
            best = { chunk: node.chunk, length: stem.length };
          }
        }
      }
      if (node.items) visit(node.items);
    }
  };
  visit(nodes);
  return best?.chunk;
}

/** The tree with the items of several sections in place, in one pass; untouched nodes keep their identity. */
export function withChunks(
  nodes: readonly ApiSidebarNode[],
  items: ReadonlyMap<string, ApiSidebarNode[]>,
): ApiSidebarNode[] {
  return nodes.map((node) => {
    const own = node.chunk === undefined ? undefined : items.get(node.chunk);
    if (own) return { ...node, items: own };
    if (!node.items) return node;
    const next = withChunks(node.items, items);
    return next.some((n, i) => n !== node.items![i]) ? { ...node, items: next } : node;
  });
}

/** The tree with one section's items in place; untouched nodes keep their identity. */
export function withChunk(
  nodes: readonly ApiSidebarNode[],
  chunk: string,
  items: ApiSidebarNode[],
): ApiSidebarNode[] {
  return nodes.map((node) => {
    if (node.chunk === chunk) return { ...node, items };
    if (!node.items) return node;
    const next = withChunk(node.items, chunk, items);
    return next.some((n, i) => n !== node.items![i]) ? { ...node, items: next } : node;
  });
}

/** Names of every chunk the skeleton refers to, in tree order. */
export function chunkNames(nodes: readonly ApiSidebarNode[]): string[] {
  const names: string[] = [];
  const visit = (items: readonly ApiSidebarNode[]): void => {
    for (const node of items) {
      if (node.chunk) names.push(node.chunk);
      if (node.items) visit(node.items);
    }
  };
  visit(nodes);
  return names;
}

/** The chunk of the section whose group key is `key`, if that section is still unloaded. */
export function unloadedChunkForKey(nodes: readonly ApiSidebarNode[], key: string): string | undefined {
  let found: string | undefined;
  const walk = (items: readonly ApiSidebarNode[], parentKey: string): void => {
    for (const node of items) {
      if (isLeaf(node) || found) continue;
      const nodeKey = groupKey(parentKey, node.text);
      if (nodeKey === key) {
        if (isUnloadedChunk(node)) found = node.chunk;
        return;
      }
      walk(node.items ?? [], nodeKey);
    }
  };
  walk(nodes, '');
  return found;
}

/** Whether a leaf link is the active page. `activePath` must be normalized. */
export function isActiveLink(link: string | undefined, activePath: string, base = '/'): boolean {
  return !!link && normalizePath(link, base) === activePath;
}

/**
 * Keys of every group that (transitively) contains a leaf whose link matches
 * `activePath`, so the tree can auto-expand to reveal the current page.
 * `activePath` must already be normalized.
 */
export function activeAncestorKeys(
  nodes: readonly ApiSidebarNode[],
  activePath: string,
  base = '/',
): Set<string> {
  const keys = new Set<string>();
  const walk = (items: readonly ApiSidebarNode[], parentKey: string): boolean => {
    let hit = false;
    for (const node of items) {
      if (isLeaf(node)) {
        if (isActiveLink(node.link, activePath, base)) {
          hit = true;
        }
        continue;
      }
      const key = groupKey(parentKey, node.text);
      if (walk(node.items ?? [], key)) {
        keys.add(key);
        hit = true;
      }
    }
    return hit;
  };
  walk(nodes, '');
  return keys;
}

/**
 * Whether a filter term names a module of the Packages view, by its id without the package prefix: the whole id
 * (`interfaces.aws_s3`, `aws_s3.mixins`), the service module it is a structural part of (`aws_s3`, with the
 * `interfaces.` prefix and a `.mixins` or `.events` suffix dropped, as the Services view groups them), that name's
 * last dotted segment, or that segment without the `aws_` service prefix (`s3`). Part of a name, and a structural
 * word alone (`mixins`, `events`, `interfaces`), is no match: either would keep hundreds of modules whole.
 */
export function namesModule(id: string, term: string): boolean {
  const wanted = term.toLowerCase();
  // Also a bare structural submodule of a standalone package (`@aws-cdk/aws-bedrock-alpha`'s `mixins`): its rows
  // are found by their own names instead.
  if (STRUCTURAL_WORDS.has(wanted)) return false;
  const whole = id.toLowerCase();
  const name = whole.replace(/^interfaces\./, '').replace(/\.(mixins|events)$/, '');
  const last = name.slice(name.lastIndexOf('.') + 1);
  return (
    wanted === whole ||
    wanted === name ||
    wanted === last ||
    (last.startsWith('aws_') && wanted === last.slice('aws_'.length))
  );
}

/**
 * Whether a filter term names a package: its whole id, its name after the scope (`aws-codestar-alpha`), or a term
 * whose reading (`readName`) is the package's short name, read from its name after the scope as `moduleEnterTarget`
 * does (`codestar-alpha` and `codestar_alpha` for `@aws-cdk/aws-codestar-alpha`).
 */
function namesPackage(id: string, term: string): boolean {
  const wanted = term.toLowerCase();
  const name = id.toLowerCase();
  const unscoped = name.startsWith('@') ? name.slice(name.indexOf('/') + 1) : name;
  return wanted === name || wanted === unscoped || readName(wanted) === readName(unscoped);
}

/**
 * Prune a sidebar tree down to entries matching every query term (AND), for the
 * in-sidebar symbol filter. A term is satisfied for a node when it matches the
 * node's own text (its `subtext` in place of `text` when it has one; never for a
 * `library` heading; and, in the Packages view, a package heading or a module row
 * is met only by a term that names it, `namesPackage` and `namesModule`, never by
 * part of its name) or any ancestor's text — the tree spreads a symbol's qualified
 * name across levels (Service -> Resource -> Kind -> type), so "s3 bucket" keeps
 * `Bucket` under the S3 section while dropping `Topic` under SNS. A node whose
 * path satisfies all terms is kept with its whole subtree; otherwise a group is
 * kept only when a descendant path satisfies the remaining terms. A library
 * heading or a `typeCount` fold row whose chunk has not landed is kept as it
 * is, unsearched, so an empty result never stands for rows that were never
 * fetched. Term order never matters. Pure: never mutates the input; an empty
 * result means "no matches".
 */
export function filterSidebarTree(
  nodes: readonly ApiSidebarNode[],
  terms: readonly string[],
  termMatches: (text: string, term: string) => boolean,
): ApiSidebarNode[] {
  const out: ApiSidebarNode[] = [];
  for (const node of nodes) {
    // A library heading or a Framework module row whose chunk is loading or failed has no rows to search yet: it
    // stays as it is (the heading with its live line and retry, the row closed and fetching when opened), so the
    // filter never claims to have searched a list it does not have. A Packages module row is left out: its
    // package heading shows no count while rows are pending (`rowsPending`).
    if ((node.library || (node.typeCount && !node.packageModule)) && isUnloadedChunk(node)) {
      out.push(node);
      continue;
    }
    // A friendly label (`Testing` for `aws-cdk-lib.assertions`) is matched as well as the module name it stands for;
    // a row that shows a short id under its label (`assertions`) matches on that id rather than on the full section
    // name, which it never shows. A library heading of the Framework view is no row and holds no rows of its own,
    // so its name matches nothing: it stays only while one of its rows does.
    // A package heading of the Packages view is met only by a term that names the package: its whole id, the
    // name after the `@aws-cdk/` scope, or a term that reads (`readName`) as that name. A module row is met only
    // by a term that names it (`namesModule` lists the forms). Words most ids share (`aws`, `cdk`, `alpha`, `aws_s`)
    // would otherwise keep every row of nearly every package or module.
    const meets = (term: string): boolean => {
      if (node.library) return false;
      if (node.packageHeading) return namesPackage(node.text, term);
      if (node.packageModule) return namesModule(node.text, term);
      return termMatches(node.subtext ?? node.text, term) || (node.label !== undefined && termMatches(node.label, term));
    };
    const remaining = terms.filter((term) => !meets(term));
    if (remaining.length === 0) {
      out.push(node);
      continue;
    }
    if (!isLeaf(node)) {
      const kept = filterSidebarTree(node.items ?? [], remaining, termMatches);
      if (kept.length > 0) {
        out.push({ ...node, items: kept });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Services view: one A to Z list of services derived from the generated tree
// ---------------------------------------------------------------------------

/** The generated tree's fixed Services section. */
const SERVICES_SECTION = 'Services';

/** The main library's module prefix in page ids, dropped from module row text. */
const CDK_LIB_PREFIX = 'aws-cdk-lib.';

/**
 * The kind groups of an open service's `Types` part, in the order they are listed; any other kind follows them. The
 * generated `Others` group is split by row kind into the last four (`OTHERS_SPLIT`).
 */
const SERVICE_KIND_ORDER: readonly string[] = [
  'Mixins', 'Facades', 'Traits', 'Events', 'Enums', 'Structs', 'Interfaces', 'Classes',
];

/** The group each row kind of `Others` goes to; a kind not listed here goes to `Classes`. */
const OTHERS_SPLIT: Readonly<Record<string, string>> = {
  enum: 'Enums',
  struct: 'Structs',
  'cfn-property': 'Structs',
  interface: 'Interfaces',
  class: 'Classes',
};

/**
 * The kind groups with `Others` split into `Enums`, `Structs`, `Interfaces` and `Classes` by row kind. Its kind-less
 * `Type index` rows go to the last of those groups that has a row, or to `Classes` when none has.
 */
function splitOthers(kinds: ReadonlyMap<string, readonly ApiSidebarNode[]>): Map<string, ApiSidebarNode[]> {
  const out = new Map<string, ApiSidebarNode[]>();
  for (const [kind, rows] of kinds) {
    if (kind !== OTHERS_KIND) {
      out.set(kind, [...(out.get(kind) ?? []), ...rows]);
      continue;
    }
    const index: ApiSidebarNode[] = [];
    for (const row of rows) {
      if (!isTypeRow(row)) {
        index.push(row);
        continue;
      }
      const group = OTHERS_SPLIT[row.kind!] ?? 'Classes';
      const list = out.get(group);
      if (list) list.push(row);
      else out.set(group, [row]);
    }
    if (index.length > 0) {
      const split = ['Classes', 'Interfaces', 'Structs', 'Enums'];
      const last = split.find((group) => out.has(group)) ?? 'Classes';
      out.set(last, [...(out.get(last) ?? []), ...index]);
    }
  }
  return out;
}

/** Construct rows in level order (`levelRank`), A to Z by display label inside each level. */
export function byLevelThenText(rows: readonly ApiSidebarNode[]): ApiSidebarNode[] {
  return [...rows].sort(
    (a, b) => levelRank(a.level) - levelRank(b.level) || compareRowText(a.label ?? a.text, b.label ?? b.text),
  );
}

/** One shared collator: `localeCompare` with options builds a new one per call, which sorts of large lists pay for. */
const rowCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

/** Case-insensitive A to Z, the order the generated Services section already uses. */
export function compareRowText(a: string, b: string): number {
  return rowCollator.compare(a, b);
}

/** The page id of a generated link: its last path segment, less a readme's `-readme` suffix. */
export const pageId = rowPageId;

/**
 * A module's display id, from its overview page id: `aws-cdk-lib.aws_s3_assets` is `aws_s3_assets`, and a scoped
 * package's flattened id (`@aws-cdk_aws-amplify-alpha`) is its package name (`@aws-cdk/aws-amplify-alpha`).
 */
export function moduleRowText(id: string): string {
  if (id.startsWith(CDK_LIB_PREFIX)) return id.slice(CDK_LIB_PREFIX.length);
  if (id.startsWith('@')) return id.replace('_', '/');
  return id;
}

/** The service nodes of the generated tree, A to Z; empty before the skeleton is loaded. */
export function serviceNodes(nodes: readonly ApiSidebarNode[]): ApiSidebarNode[] {
  const section = nodes.find((node) => node.section && node.text === SERVICES_SECTION);
  return [...(section?.items ?? [])].sort((a, b) => compareRowText(a.label ?? a.text, b.label ?? b.text));
}

/**
 * The service whose pages own a normalized page path (longest stem wins, as `chunkForPath`), or undefined when
 * the page is in no service: a framework page, a `constructs` page, or a page outside the generated docs.
 */
export function serviceForPath(
  nodes: readonly ApiSidebarNode[],
  activePath: string,
  docsPrefix: string,
): ApiSidebarNode | undefined {
  let best: { node: ApiSidebarNode; length: number } | undefined;
  for (const node of serviceNodes(nodes)) {
    for (const stem of node.modules ?? []) {
      const owns = activePath === `${docsPrefix}${stem}-readme` || activePath.startsWith(`${docsPrefix}${stem}.`);
      if (owns && (!best || stem.length > best.length)) best = { node, length: stem.length };
    }
  }
  return best?.node;
}

/**
 * Among a service's overview rows, the one of its main module: the `aws-cdk-lib` module with the shortest page id
 * (`aws-cdk-lib.aws_s3` for S3), else the first overview row. Undefined for a service with no overview page.
 */
function mainOverview(overviews: readonly ApiSidebarNode[]): ApiSidebarNode | undefined {
  let main: ApiSidebarNode | undefined;
  for (const row of overviews) {
    const id = pageId(row.link);
    if (!id.startsWith(CDK_LIB_PREFIX)) continue;
    if (!main || id.length < pageId(main.link).length) main = row;
  }
  return main ?? overviews[0];
}

// A short label names a nested type only under its owner's resource group, which a merged kind group has no
// more; rows that share one show their owner-qualified text instead, so two `BlockDeviceMappingProperty`
// rows read `CfnLaunchTemplate.BlockDeviceMappingProperty` and `CfnSpotFleet.BlockDeviceMappingProperty`.
function qualifyCollisions(group: readonly ApiSidebarNode[]): ApiSidebarNode[] {
  const uses = new Map<string, number>();
  for (const row of group) if (row.label !== undefined) uses.set(row.label, (uses.get(row.label) ?? 0) + 1);
  return group.map((row) => {
    if (row.label === undefined || uses.get(row.label)! < 2) return row;
    const { label: _label, ...qualified } = row;
    return qualified;
  });
}

// A type row has a `kind`; a kind group's `Type index` leaf has none and is listed, not counted.
function isTypeRow(row: ApiSidebarNode): boolean {
  return row.kind !== undefined;
}

/**
 * The closed kind groups of a `Types` part: one per kind in `SERVICE_KIND_ORDER`, then any kind the generator adds
 * later in tree order, each holding its type rows A to Z by display label (owner-qualified when two share a short
 * label) and then its kind-less `Type index` rows. The count is the type rows.
 */
function kindGroupNodes(generated: ReadonlyMap<string, readonly ApiSidebarNode[]>): ApiSidebarNode[] {
  const kinds = splitOthers(generated);
  const kindNames = [
    ...SERVICE_KIND_ORDER.filter((kind) => kinds.has(kind)),
    ...[...kinds.keys()].filter((kind) => !SERVICE_KIND_ORDER.includes(kind)),
  ];
  return kindNames.map((kind) => {
    const all = qualifyCollisions(kinds.get(kind)!);
    const typed = all.filter(isTypeRow).sort((a, b) => compareRowText(a.label ?? a.text, b.label ?? b.text));
    const leaves = [...typed, ...all.filter((row) => !isTypeRow(row))];
    return { text: kind, kindGroup: true, collapsed: true, count: typed.length, items: leaves };
  });
}

/** The kinds of several groups merged, each kind keeping its rows in group order. */
function mergeKinds(into: Map<string, ApiSidebarNode[]>, kinds: ReadonlyMap<string, readonly ApiSidebarNode[]>): void {
  for (const [kind, list] of kinds) into.set(kind, [...(into.get(kind) ?? []), ...list]);
}

interface ResourceFolds {
  /** The `Resources` part's fold rows. */
  readonly folds: ApiSidebarNode[];
  /** The `Constructs` part's rows: the constructs that no fold holds. */
  readonly plain: ApiSidebarNode[];
  /** The kinds the `Types` part lists. */
  readonly kinds: Map<string, ApiSidebarNode[]>;
}

/**
 * The `Resources` folds, the `Constructs` rows and the `Types` kinds of a service that has resource groups. A fold
 * exists for each CloudFormation resource an L1 of the service represents, named by the resource type's last segment
 * (`AWS::ECS::Service` is `Service`), and holds every construct that represents it (`resource`), wherever docgen
 * grouped it. A generated group's types follow its construct into the fold. When the group's constructs joined
 * several folds (docgen merges `CfnApplication` and `CfnApplicationV2` into one `Application` group), each type follows
 * the construct whose name is its longest prefix (`CfnApplicationV2.CodeContentProperty`), and a type no name
 * prefixes stays in `Types`. The types of other groups and of `General` stay in `Types`. Every other construct is a
 * plain row. Folds read in level order, a fold ranking by its best construct, A to Z inside each level.
 */
function resourceFolds(groups: readonly ApiSidebarNode[]): ResourceFolds {
  const all = groups.map((group) => ({ group, rows: serviceRows([group]) }));
  const resources = new Set<string>();
  for (const { rows } of all) {
    for (const row of rows.constructs) if (row.kind === 'cfn-resource' && row.resource) resources.add(row.resource);
  }
  type Fold = { constructs: ApiSidebarNode[]; kinds: Map<string, ApiSidebarNode[]> };
  const folds = new Map<string, Fold>();
  const plain: ApiSidebarNode[] = [];
  const kinds = new Map<string, ApiSidebarNode[]>();
  for (const { group, rows } of all) {
    const homes = new Map<string, string>();
    for (const row of rows.constructs) {
      if (row.resource && resources.has(row.resource)) {
        const fold: Fold = folds.get(row.resource) ?? { constructs: [], kinds: new Map() };
        fold.constructs.push(row);
        folds.set(row.resource, fold);
        homes.set(row.text, row.resource);
      } else {
        plain.push(row);
      }
    }
    const resourcesHere = new Set(homes.values());
    if (group.text === GENERAL_GROUP || resourcesHere.size === 0) {
      mergeKinds(kinds, rows.kinds);
    } else if (resourcesHere.size === 1) {
      mergeKinds(folds.get([...resourcesHere][0])!.kinds, rows.kinds);
    } else {
      const names = [...homes.keys()].sort((a, b) => b.length - a.length);
      for (const [kind, list] of rows.kinds) {
        for (const row of list) {
          const owner = names.find((name) => row.text.startsWith(name));
          mergeKinds(owner ? folds.get(homes.get(owner)!)!.kinds : kinds, new Map([[kind, [row]]]));
        }
      }
    }
  }
  // A fold is named by the resource type's last segment, or by the type without its `AWS::` prefix when another
  // resource of the service ends in the same name (`KinesisAnalyticsV2::Application`), so every fold has its own key.
  const lastSegment = (resource: string) => resource.slice(resource.lastIndexOf(':') + 1);
  const segmentUses = new Map<string, number>();
  for (const resource of folds.keys()) segmentUses.set(lastSegment(resource), (segmentUses.get(lastSegment(resource)) ?? 0) + 1);
  const foldName = (resource: string) =>
    segmentUses.get(lastSegment(resource))! > 1 ? resource.replace(/^AWS::/, '') : lastSegment(resource);
  const foldRows = [...folds].map(([resource, fold]): ApiSidebarNode => {
    const constructs = byLevelThenText(fold.constructs);
    return {
      text: foldName(resource),
      resourceFold: true,
      collapsed: true,
      count: constructs.length,
      items: [...constructs, ...kindGroupNodes(fold.kinds)],
    };
  });
  return { folds: foldRows.sort(byBestLevelThenText), plain, kinds };
}

/** Folds in level order (a fold by its best construct), A to Z by name. */
function byBestLevelThenText(a: ApiSidebarNode, b: ApiSidebarNode): number {
  const rank = (node: ApiSidebarNode) => Math.min(...(node.items ?? []).filter(isLeaf).map((row) => levelRank(row.level)));
  return rank(a) - rank(b) || compareRowText(a.label ?? a.text, b.label ?? b.text);
}

/** The `Types` part over a list of kind groups, counting their type rows. */
function typesPart(kinds: readonly ApiSidebarNode[]): ApiSidebarNode {
  const count = kinds.reduce((sum, kind) => sum + (kind.count ?? 0), 0);
  return { text: 'Types', part: true, count, items: [...kinds] };
}

/**
 * The rows of one open service, as the Services view lists them. In order, each part only when it has rows:
 * `Overview` (the main module's overview page), `Modules` (the other overview pages, named by module id with
 * the generated per-language labels, each counting the type rows of its module), `Resources` (with `byResource`
 * only), `Constructs` and `Types`.
 * `Constructs` lists every construct flat in level order (L3, L2, L1, then rows without a level, A to Z inside
 * each), and `Types` holds one closed kind group per kind the service has, rows A to Z by display label; two nested
 * types that share a short label show their owner-qualified text. With `byResource` set (the Services view) a
 * service with resource groups lists a fold per CloudFormation resource under `Resources` and its other constructs
 * under `Constructs` (see `resourceFolds`), and its `Types` part holds only the types outside the folds.
 * A kind group's `Type index` row (a kind-less leaf docgen adds for types
 * without a page of their own) is listed after the sorted type rows and left out of the type and construct counts;
 * while filtering, a service's count is its visible rows, this one included. With `flat` set (the Framework
 * view while the filter is active) the same rows come back as one flat list without parts or kind groups:
 * overview, modules, constructs, then the types kind by kind, so the filter prunes rows rather than groups.
 * The Framework view lists a module and the constructs library without `byResource`.
 */
export function serviceViewItems(items: readonly ApiSidebarNode[], flat = false, byResource = false): ApiSidebarNode[] {
  const rows = serviceRows(items);
  const main = mainOverview(rows.overviews);
  const overview: ApiSidebarNode[] = main ? [{ text: 'Overview', link: main.link }] : [];
  // Every type row of the service with its kind group, for the per-module counts.
  const typeRows = [
    ...rows.constructs.map((leaf) => ({ leaf, kindGroup: undefined })),
    ...[...rows.kinds].flatMap(([kindGroup, list]) => list.map((leaf) => ({ leaf, kindGroup }))),
  ].filter(({ leaf }) => isTypeRow(leaf));
  const modules: ApiSidebarNode[] = rows.overviews
    .filter((row) => row !== main)
    .map((row) => {
      const id = pageId(row.link);
      const facts = factCounts(typeRows.filter(({ leaf }) => pageId(leaf.link).startsWith(`${id}.`)));
      // The per-language labels stay with the row, so the Services view and the preview-off tree name a module the
      // same way in every language.
      return {
        text: moduleRowText(id),
        ...(row.labels ? { labels: row.labels } : {}),
        link: row.link,
        moduleRow: true,
        count: sumFactCounts(facts),
        // Only the Services view's module rows follow the filter settings; the Framework view's always stay.
        ...(byResource ? { facts: encodeFactCounts(facts) } : {}),
      };
    });
  const constructs = byLevelThenText(rows.constructs);
  if (flat) {
    const kinds = kindGroupNodes(rows.kinds);
    return [...overview, ...modules, ...constructs, ...kinds.flatMap((kind) => kind.items ?? [])];
  }
  const groups = items.filter((node) => !isLeaf(node) && !node.kindGroup);
  const grouped = byResource && groups.length > 0 ? resourceFolds(groups) : undefined;
  // The known kinds in their fixed order, then any kind group the generator adds later, in tree order, so no
  // row is ever dropped.
  const kinds = kindGroupNodes(grouped ? grouped.kinds : rows.kinds);
  const parts: ApiSidebarNode[] = [];
  if (modules.length > 0) parts.push({ text: 'Modules', part: true, items: modules });
  const plain = grouped ? byLevelThenText(grouped.plain) : constructs;
  if (grouped && grouped.folds.length > 0) {
    parts.push({ text: 'Resources', part: true, count: grouped.folds.length, items: grouped.folds });
  }
  if (plain.length > 0) parts.push({ text: 'Constructs', part: true, count: plain.length, items: plain });
  if (kinds.length > 0) parts.push(typesPart(kinds));
  return [...overview, ...parts];
}

/**
 * The Services view's tree: the generated Services section's nodes, A to Z, each loaded one carrying the rows of
 * `serviceViewItems` and each unloaded one kept as the skeleton node (its `chunk` names the file to fetch) with the
 * `count` its skeleton `facts` give, each tagged `serviceRow`. The service nodes are the roots, so a service's group
 * key is its text and the keys of its parts and their kind groups nest under it (`S3` › `Types` › `Classes`), apart
 * from the preview-off tree's keys under `Services`.
 */
export function servicesViewTree(nodes: readonly ApiSidebarNode[]): ApiSidebarNode[] {
  return serviceNodes(nodes).map((service) =>
    isUnloadedChunk(service) ? closedServiceNode(service) : serviceViewNode(service),
  );
}

// A closed service row with its count, one per skeleton node, so an untouched row keeps its identity.
const closedServiceNodes = new WeakMap<ApiSidebarNode, ApiSidebarNode>();

function closedServiceNode(service: ApiSidebarNode): ApiSidebarNode {
  if (service.facts === undefined) return service;
  let node = closedServiceNodes.get(service);
  if (!node) {
    node = { ...service, serviceRow: true, count: sumFactCounts(decodeFactCounts(service.facts)) };
    closedServiceNodes.set(service, node);
  }
  return node;
}

// The derived rows of a loaded service, by the service node. `withChunk` keeps every untouched node's identity,
// so when one more chunk lands only that service is rebuilt; the filter merges every chunk at once (`withChunks`), or
// streams them in one by one on the per-chunk fallback.
const serviceViewNodes = new WeakMap<ApiSidebarNode, ApiSidebarNode>();

function serviceViewNode(service: ApiSidebarNode): ApiSidebarNode {
  let node = serviceViewNodes.get(service);
  if (!node) {
    node = { ...service, serviceRow: true, items: serviceViewItems(service.items ?? [], false, true) };
    serviceViewNodes.set(service, node);
  }
  return node;
}

// ---------------------------------------------------------------------------
// Framework view: the framework part of the CDK, derived from the Framework section's chunks
// ---------------------------------------------------------------------------

/** The generated tree's fixed Framework section. */
const FRAMEWORK_SECTION = 'Framework';

/** The main library's section and page id. */
const CDK_LIB = 'aws-cdk-lib';

/** The constructs library's section and page id. */
const CONSTRUCTS_LIB = 'constructs';

/** The library headings of the view, by package id. */
const FRAMEWORK_LIBRARIES: Readonly<Record<string, string>> = {
  [CDK_LIB]: 'AWS CDK Library',
  [CONSTRUCTS_LIB]: 'Constructs library',
};

/** The fold row of the main library's own types. */
const FRAMEWORK_CORE = 'Core';

/** The sub-heading over the main library's module rows. */
const FRAMEWORK_MODULES_PART = 'Modules';

/** Whether a section name or page id is one of the scoped `@aws-cdk/` packages the view leaves to a Packages view. */
function isScopedPackage(id: string): boolean {
  return id.startsWith('@');
}

/**
 * The Framework section's nodes (`aws-cdk-lib`, its three chunked modules, `constructs`); empty before the skeleton
 * is loaded.
 */
function frameworkSectionNodes(nodes: readonly ApiSidebarNode[]): readonly ApiSidebarNode[] {
  return nodes.find((node) => node.section && node.text === FRAMEWORK_SECTION)?.items ?? [];
}

/** The chunk files the Framework view lists, in skeleton order; the view fetches them all when first shown. */
export function frameworkChunks(nodes: readonly ApiSidebarNode[]): string[] {
  return frameworkSectionNodes(nodes).flatMap((node) => (node.chunk ? [node.chunk] : []));
}

/**
 * Whether `Locate current page` has to leave the showing Explorer view to find the page. In the Services view the
 * page is in no service (a framework or `constructs` page), or its service's chunk has settled (loaded or failed)
 * and no row of the view links to it (an overview page only Packages lists, under a service's stems). In the
 * Framework view no row of the view links to it (a service page, a scoped package's page, or a page whose
 * Framework list failed to load). A page that can have a Framework row (`mayHaveFrameworkRow`) is never outside
 * while a Framework chunk is still on its way (`settled` is false for it), since a module row renders only once the
 * `aws-cdk-lib` chunk is here; a scoped `@aws-cdk/` page, which the view never lists, does not wait.
 * `viewTree` is the showing view's tree. The Packages view lists every page that has a row, so there is nowhere
 * further to go.
 */
export function locateOutsideView(
  view: 'services' | 'framework',
  skeleton: readonly ApiSidebarNode[],
  viewTree: readonly ApiSidebarNode[],
  activePath: string,
  docsPrefix: string,
  settled: (chunk: string) => boolean,
  base = '/',
): boolean {
  const owner = chunkForPath(skeleton, activePath, docsPrefix);
  if (view === 'services') {
    if (serviceForPath(skeleton, activePath, docsPrefix) === undefined) return true;
    return owner !== undefined && settled(owner) && !treeHasLink(viewTree, activePath, base);
  }
  const pending = mayHaveFrameworkRow(skeleton, activePath, docsPrefix) && !frameworkChunks(skeleton).every(settled);
  return !pending && !treeHasLink(viewTree, activePath, base);
}

/**
 * Whether the page can have a row in the Framework view once its chunks are here: a Framework chunk owns it and it
 * is not a scoped `@aws-cdk/` package's page, which the view never lists. Locate waits for the Framework chunks only
 * for such a page.
 */
export function mayHaveFrameworkRow(
  skeleton: readonly ApiSidebarNode[],
  activePath: string,
  docsPrefix: string,
): boolean {
  if (isScopedPackage(activePath.slice(docsPrefix.length))) return false;
  const owner = chunkForPath(skeleton, activePath, docsPrefix);
  return owner !== undefined && frameworkChunks(skeleton).includes(owner);
}

/**
 * The modules of the main library that the view does not know: `aws-cdk-lib` modules, nested in the library's
 * chunk or shipped as a Framework section of their own, that are neither a scoped package nor listed in `modules`.
 * Empty on the data the list was written for; a test fails when a release adds one, so the list is updated on
 * purpose rather than the module silently left out.
 */
export function unlistedFrameworkModules(
  nodes: readonly ApiSidebarNode[],
  modules: readonly { readonly section: string }[],
): string[] {
  const sections = frameworkSectionNodes(nodes);
  const lib = sections.find((node) => node.text === CDK_LIB);
  const listed = new Set(modules.map((module) => module.section));
  return [
    ...(lib?.items ?? []).filter((node) => node.modules),
    ...sections.filter((node) => node.text.startsWith(CDK_LIB_PREFIX)),
  ]
    .filter((node) => !isScopedPackage(node.text) && !listed.has(node.text))
    .map((node) => node.text);
}

/**
 * The rows of the main library's own types (`Core`), from its chunk's top-level rows (its modules and the scoped
 * packages left aside). In order: the groups of `groups`, each a sub-heading with the members the build documents
 * in the listed order; `Constructs`, the other construct rows in level order; `Types`, closed kind groups of the
 * other type rows. Each page appears once: a row a group lists is not repeated. With `flat` set the same rows come
 * back as one list, group members first, then constructs, then types kind by kind.
 */
export function frameworkCoreItems(
  libItems: readonly ApiSidebarNode[],
  groups: readonly { readonly title: string; readonly members: readonly string[] }[],
  flat = false,
): ApiSidebarNode[] {
  const own = libItems.filter((node) => !node.modules);
  const rows = serviceRows(own);
  const byId = new Map<string, ApiSidebarNode>();
  for (const row of [...rows.constructs, ...[...rows.kinds.values()].flat()]) byId.set(pageId(row.link), row);
  const grouped = new Set<ApiSidebarNode>();
  const groupNodes: ApiSidebarNode[] = [];
  for (const group of groups) {
    const found = group.members
      .map((name) => byId.get(`${CDK_LIB}.${name}`))
      .filter((row): row is ApiSidebarNode => row !== undefined);
    if (found.length === 0) continue;
    for (const row of found) grouped.add(row);
    // A hand-picked member is one readers look for first, so the helper-type setting never hides it.
    const members = found.map((row) => (row.helper ? (({ helper: _helper, ...rest }) => rest)(row) : row));
    groupNodes.push({ text: group.title, part: true, count: members.length, items: members });
  }
  const constructs = byLevelThenText(rows.constructs.filter((row) => !grouped.has(row)));
  const kinds = new Map<string, ApiSidebarNode[]>();
  for (const [kind, list] of rows.kinds) {
    const left = list.filter((row) => !grouped.has(row));
    if (left.length > 0) kinds.set(kind, left);
  }
  const kindGroups = kindGroupNodes(kinds);
  if (flat) {
    return [
      ...groupNodes.flatMap((group) => group.items ?? []),
      ...constructs,
      ...kindGroups.flatMap((kind) => kind.items ?? []),
    ];
  }
  const parts: ApiSidebarNode[] = [...groupNodes];
  if (constructs.length > 0) {
    parts.push({ text: 'Constructs', part: true, count: constructs.length, items: constructs });
  }
  if (kindGroups.length > 0) parts.push(typesPart(kindGroups));
  return parts;
}

/** The number of rows listed under a list of nodes: every leaf with a link, an Overview and a `Type index` included. */
export function linkRowCount(items: readonly ApiSidebarNode[]): number {
  let count = 0;
  for (const node of items) {
    if (isLeaf(node)) {
      if (node.link) count += 1;
    } else {
      count += linkRowCount(node.items ?? []);
    }
  }
  return count;
}

/** The number of type rows under a list of parts or kind groups: every leaf with a `kind`. */
export function typeRowCount(items: readonly ApiSidebarNode[]): number {
  let count = 0;
  for (const node of items) {
    if (isLeaf(node)) {
      if (isTypeRow(node)) count += 1;
    } else {
      count += typeRowCount(node.items ?? []);
    }
  }
  return count;
}

/**
 * A fold row of the Framework view (`Core` or a module): `text` is its stable key, `label` the shown name, `count`
 * its type rows. One whose chunk is still in flight keeps the chunk name, so the sidebar fetches it on open as it
 * does a closed service, and shows no count until the rows are here.
 */
function foldRow(
  text: string,
  label: string,
  items: ApiSidebarNode[] | undefined,
  chunk: string | undefined,
  subtext?: string,
): ApiSidebarNode {
  const row: ApiSidebarNode = {
    text,
    ...(label !== text ? { label } : {}),
    ...(subtext !== undefined ? { subtext } : {}),
    collapsed: true,
    typeCount: true,
  };
  if (!items) return { ...row, chunk };
  return { ...row, count: typeRowCount(items), items };
}

/**
 * The Framework view's tree: the `AWS CDK Library` heading over `Overview` and a `Modules` sub-heading with the
 * `Core` fold row first, then one fold row per entry of `modules` in that order (a module the build does not
 * document is skipped); then the `Constructs library` heading over its Overview, constructs and types. Every row
 * comes from the Framework section's five chunks; a library heading whose chunk is not here yet names it and lists
 * nothing, and a module row whose own chunk is not here yet is a closed row naming it, fetched when opened. The
 * library headings are the roots, so `Core` keys as `AWS CDK Library` › `Modules` › `Core`, as a module does. With
 * `flat` set (the filter is active) each fold row holds one flat list of its rows, the `Modules` sub-heading is
 * gone and the module rows sit under the library heading, so the filter prunes rows and keeps the list order.
 * Empty before the skeleton is loaded.
 */
export function frameworkViewTree(
  nodes: readonly ApiSidebarNode[],
  groups: readonly { readonly title: string; readonly members: readonly string[] }[],
  modules: readonly { readonly section: string; readonly label: string }[],
  flat = false,
): ApiSidebarNode[] {
  // `withChunk` keeps every untouched node's identity, so the Framework section node changes only when one of its
  // own chunks lands: the tree is rebuilt then, and not for the service chunks the filter merges in (all at once, or
  // one by one on the per-chunk fallback).
  const section = nodes.find((node) => node.section && node.text === FRAMEWORK_SECTION);
  if (!section) return [];
  let cached = frameworkViewTrees.get(section);
  if (!cached || cached.groups !== groups || cached.modules !== modules) {
    cached = { groups, modules };
    frameworkViewTrees.set(section, cached);
  }
  const key = flat ? 'flat' : 'parts';
  cached[key] ??= buildFrameworkViewTree(section.items ?? [], groups, modules, flat);
  return cached[key];
}

// The derived trees by Framework section node, one with parts and one flat, for the data lists they were built
// from. The app passes the same two constants every time, so the section node is the only input that changes.
interface FrameworkViewCache {
  readonly groups: readonly { readonly title: string; readonly members: readonly string[] }[];
  readonly modules: readonly { readonly section: string; readonly label: string }[];
  parts?: ApiSidebarNode[];
  flat?: ApiSidebarNode[];
}
const frameworkViewTrees = new WeakMap<ApiSidebarNode, FrameworkViewCache>();

function buildFrameworkViewTree(
  sections: readonly ApiSidebarNode[],
  groups: readonly { readonly title: string; readonly members: readonly string[] }[],
  modules: readonly { readonly section: string; readonly label: string }[],
  flat: boolean,
): ApiSidebarNode[] {
  const lib = sections.find((node) => node.text === CDK_LIB);
  if (!lib) return [];
  // Until the main library's chunk is here, its heading names the chunk and lists nothing: Overview, Core's rows
  // and five of the eight module rows all come from that chunk, so a list of closed rows without counts would
  // only be replaced once it lands. The heading shows the loading or failure line meanwhile, as `constructs` does.
  if (isUnloadedChunk(lib)) {
    return [
      { text: FRAMEWORK_LIBRARIES[CDK_LIB], library: CDK_LIB, chunk: lib.chunk },
      ...constructsLibrary(sections, flat),
    ];
  }
  const libItems = lib.items ?? [];
  const libRows: ApiSidebarNode[] = [];
  const overview = libItems.find((node) => isLeaf(node) && node.kind === undefined && node.link);
  if (overview) libRows.push({ text: 'Overview', link: overview.link });
  // `Core` is the first module row.
  const moduleRows: ApiSidebarNode[] = [
    foldRow(FRAMEWORK_CORE, FRAMEWORK_CORE, frameworkCoreItems(libItems, groups, flat), undefined),
  ];
  for (const module of modules) {
    // A module is a section of its own (its chunk, fetched when the row is opened) or a node inside the main
    // library's chunk; one the build does not document is skipped.
    const section = sections.find((node) => node.text === module.section);
    const source = section ?? libItems.find((node) => node.text === module.section);
    if (!source) continue;
    const items = isUnloadedChunk(source) ? undefined : source.items ?? [];
    moduleRows.push(
      foldRow(
        module.section,
        module.label,
        items && serviceViewItems(items, flat),
        section?.chunk,
        moduleRowText(module.section),
      ),
    );
  }
  if (flat) libRows.push(...moduleRows);
  else if (moduleRows.length > 0) {
    libRows.push({ text: FRAMEWORK_MODULES_PART, part: true, count: moduleRows.length, items: moduleRows });
  }
  return [
    { text: FRAMEWORK_LIBRARIES[CDK_LIB], library: CDK_LIB, items: libRows },
    ...constructsLibrary(sections, flat),
  ];
}

/**
 * The `constructs` library heading over its rows, or naming its chunk while that is not here; none without the
 * section.
 */
function constructsLibrary(sections: readonly ApiSidebarNode[], flat: boolean): ApiSidebarNode[] {
  const constructs = sections.find((node) => node.text === CONSTRUCTS_LIB);
  if (!constructs) return [];
  const items = isUnloadedChunk(constructs) ? undefined : serviceViewItems(constructs.items ?? [], flat);
  return [
    {
      text: FRAMEWORK_LIBRARIES[CONSTRUCTS_LIB],
      library: CONSTRUCTS_LIB,
      ...(items ? { items } : { chunk: constructs.chunk }),
    },
  ];
}

/**
 * Whether a leaf of the tree links to the normalized `activePath`: the Framework view's `Locate current page` has a
 * target.
 */
export function treeHasLink(nodes: readonly ApiSidebarNode[], activePath: string, base = '/'): boolean {
  for (const node of nodes) {
    if (isLeaf(node)) {
      if (isActiveLink(node.link, activePath, base)) return true;
    } else if (treeHasLink(node.items ?? [], activePath, base)) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Packages view: every documented package, each with its own rows and its modules
// ---------------------------------------------------------------------------

/** The sub-heading over a package's module rows. */
const PACKAGE_MODULES_PART = 'Modules';

/** Code point order, which the Packages view sorts packages and modules by. */
function compareCodePoints(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * A package's id as the view shows it, from its form in page ids: a scoped package is flattened with an underscore
 * (`@aws-cdk_aws-amplify-alpha`) and shown with its slash (`@aws-cdk/aws-amplify-alpha`).
 */
export function packageDisplayId(id: string): string {
  return id.startsWith('@') ? id.replace('_', '/') : id;
}

/** The skeleton's sections, which carry the module ids and their row counts; empty before it is loaded. */
function moduleSections(nodes: readonly ApiSidebarNode[]): ApiSidebarNode[] {
  return nodes.flatMap((root) => root.items ?? []).filter((section) => section.modules !== undefined);
}

/** One module's rows in its section's loaded items, before they are sorted into parts. */
interface ModuleLeaves {
  overview?: ApiSidebarNode;
  readonly constructs: ApiSidebarNode[];
  readonly kinds: Map<string, ApiSidebarNode[]>;
}

/**
 * The rows of a loaded section by the module that owns each (`moduleOf`), in one walk: a kind-less leaf outside a
 * kind group whose page is a readme is the module's overview; a leaf in a kind group other than `Constructs` is a
 * type of that kind (a kind-less `Type index` leaf included, listed and not counted); every other leaf is a
 * construct row.
 */
function sectionModuleLeaves(items: readonly ApiSidebarNode[], ids: ReadonlySet<string>): Map<string, ModuleLeaves> {
  const byModule = new Map<string, ModuleLeaves>();
  const walk = (nodes: readonly ApiSidebarNode[], kindGroup: string | undefined): void => {
    for (const node of nodes) {
      if (!isLeaf(node)) {
        walk(node.items ?? [], node.kindGroup ? node.text : kindGroup);
        continue;
      }
      if (!node.link) continue;
      const owner = moduleOf(rowPageId(node.link), ids);
      if (owner === undefined) continue;
      let rows = byModule.get(owner);
      if (!rows) {
        rows = { constructs: [], kinds: new Map() };
        byModule.set(owner, rows);
      }
      if (kindGroup !== undefined && kindGroup !== 'Constructs') {
        const list = rows.kinds.get(kindGroup);
        if (list) list.push(node);
        else rows.kinds.set(kindGroup, [node]);
      } else if (node.kind === undefined && node.link.endsWith('-readme') && !rows.overview) {
        rows.overview = node;
      } else {
        rows.constructs.push(node);
      }
    }
  };
  walk(items, undefined);
  return byModule;
}

/**
 * The rows of one module (or of a package's own module) as the Packages view lists them, each part only when it has
 * rows: `Overview`, `Constructs` (L3, then L2, then L1, then rows without a level, A to Z inside each) and `Types`
 * (closed kind groups as in the Services view). With `flat` set (the filter is active) the same rows come back as
 * one list: the overview, the constructs, then the types kind by kind.
 */
function packageModuleItems(rows: ModuleLeaves | undefined, flat: boolean, flaggedOverview?: ApiSidebarNode): ApiSidebarNode[] {
  // The chunk's own Overview row, else the one the skeleton flags (`moduleOverviews`): a module has one page.
  const overview: ApiSidebarNode[] = rows?.overview
    ? [{ text: 'Overview', link: rows.overview.link }]
    : flaggedOverview ? [flaggedOverview] : [];
  if (!rows) return overview;
  const constructs = byLevelThenText(rows.constructs);
  const kinds = kindGroupNodes(rows.kinds);
  if (flat) return [...overview, ...constructs, ...kinds.flatMap((kind) => kind.items ?? [])];
  const parts: ApiSidebarNode[] = [...overview];
  if (constructs.length > 0) parts.push({ text: 'Constructs', part: true, count: constructs.length, items: constructs });
  if (kinds.length > 0) parts.push(typesPart(kinds));
  return parts;
}

// By section node: the rows of a loaded section by module, the derived lists, and the finished module rows, each by
// module and shape. `withChunk` keeps every untouched node's identity, so when one more chunk lands only that
// section's lists and rows are rebuilt; every other module row stays the same object.
interface PackageSectionCache {
  readonly ids: ReadonlySet<string>;
  leaves?: Map<string, ModuleLeaves>;
  readonly items: Map<string, ApiSidebarNode[]>;
  readonly rows: Map<string, ApiSidebarNode>;
}
const packageSections = new WeakMap<ApiSidebarNode, PackageSectionCache>();

function sectionCache(section: ApiSidebarNode, ids: ReadonlySet<string>): PackageSectionCache {
  let cached = packageSections.get(section);
  if (!cached || cached.ids !== ids) {
    cached = { ids, items: new Map(), rows: new Map() };
    packageSections.set(section, cached);
  }
  return cached;
}

function moduleItemsOf(module: PackageModuleRef, ids: ReadonlySet<string>, flat: boolean): ApiSidebarNode[] {
  const cached = sectionCache(module.section, ids);
  const key = `${flat ? 'flat' : 'parts'}:${module.id}`;
  let items = cached.items.get(key);
  if (!items) {
    cached.leaves ??= sectionModuleLeaves(module.section.items ?? [], ids);
    items = packageModuleItems(cached.leaves.get(module.id), flat, module.overview);
    cached.items.set(key, items);
  }
  return items;
}

/**
 * Whether a module's rows are all here: its section's chunk is loaded, or the module owns no row of it. A module
 * with a flagged Overview and no construct or type owns none, so the skeleton alone completes it.
 */
function moduleRowsHere(module: PackageModuleRef): boolean {
  return !isUnloadedChunk(module.section) || (module.overview !== undefined && module.count === 0);
}

/**
 * A module row: closed, named by its id without the package prefix, naming its chunk until that is loaded. A module
 * the skeleton alone completes (`moduleRowsHere`: a flagged Overview and no type) names no chunk and holds its
 * Overview from the start. A row under a group shows `name`, the id after the first dot, and carries the whole id
 * without the package prefix as `moduleName`. A module is a row of one shape per form of the tree, so the cached
 * row is that shape.
 */
function moduleRowOf(
  module: PackageModuleRef,
  name: string,
  ids: ReadonlySet<string>,
  flat: boolean,
  moduleName?: string,
): ApiSidebarNode {
  const cached = sectionCache(module.section, ids);
  const key = `${flat ? 'flat' : 'parts'}:${module.id}`;
  let row = cached.rows.get(key);
  if (!row) {
    const base = {
      text: name,
      collapsed: true,
      typeCount: true,
      packageModule: true,
      ...(moduleName !== undefined ? { moduleName } : {}),
      count: module.count,
      facts: module.facts,
    };
    if (moduleRowsHere(module)) {
      row = { ...base, items: isUnloadedChunk(module.section) ? [module.overview!] : moduleItemsOf(module, ids, flat) };
    } else if (module.overview && !flat) {
      // The Overview shows while the chunk loads; the row still names the chunk it waits for.
      row = { ...base, chunk: module.section.chunk, items: [module.overview] };
    } else {
      row = { ...base, chunk: module.section.chunk };
    }
    cached.rows.set(key, row);
  }
  return row;
}

// A group row by its package and first segment, with the rows it was built from: the row is reused while its own
// module's row and every child row are the same objects, so a chunk that lands rebuilds only the groups it touches.
const moduleGroups = new Map<string, { readonly parts: readonly ApiSidebarNode[]; readonly row: ApiSidebarNode }>();

/**
 * The module rows of a package as its `Modules` part lists them, in code point order of the first segment of
 * each id without the package prefix. A module id with no dot, and no other module under it, is its row. Ids that
 * share a first segment are one group row named by that segment (`interfaces`, `aws_s3`): the row of the module
 * that segment names, with its chunk and its own rows, when there is one, and a row with no page otherwise. The
 * group ends with a `Modules` part of its own, one row per module under it, named by the id after the first dot
 * (`aws_sns`, `mixins`) in code point order, as a package heading lists its modules. A group counts its own rows
 * and those of every module under it.
 */
function groupedModuleRows(
  pkg: string,
  modules: readonly { readonly module: PackageModuleRef; readonly name: string }[],
  ids: ReadonlySet<string>,
): ApiSidebarNode[] {
  const groups = new Map<string, { own?: PackageModuleRef; under: { module: PackageModuleRef; name: string }[] }>();
  for (const { module, name } of modules) {
    const dot = name.indexOf('.');
    const head = dot === -1 ? name : name.slice(0, dot);
    let group = groups.get(head);
    if (!group) {
      group = { under: [] };
      groups.set(head, group);
    }
    if (dot === -1) group.own = module;
    else group.under.push({ module, name });
  }
  return [...groups.entries()]
    .sort(([a], [b]) => compareCodePoints(a, b))
    .map(([head, { own, under }]) => {
      const ownRow = own ? moduleRowOf(own, head, ids, false) : undefined;
      if (under.length === 0) return ownRow!;
      const children = under
        .map(({ module, name }) => ({ module, name, rest: name.slice(head.length + 1) }))
        .sort((a, b) => compareCodePoints(a.rest, b.rest))
        .map(({ module, name, rest }) => moduleRowOf(module, rest, ids, false, name));
      const parts = ownRow ? [ownRow, ...children] : children;
      const key = `${pkg}${KEY_SEP}${head}`;
      const cached = moduleGroups.get(key);
      if (cached && cached.parts.length === parts.length && cached.parts.every((part, index) => part === parts[index])) {
        return cached.row;
      }
      const members = own ? [own, ...under.map(({ module }) => module)] : under.map(({ module }) => module);
      const row: ApiSidebarNode = {
        ...(ownRow ?? { text: head, collapsed: true, typeCount: true, packageModule: true }),
        count: members.reduce((sum, module) => sum + module.count, 0),
        facts: encodeFactCounts(addFactCounts(members.map((module) => decodeFactCounts(module.facts)))),
        items: [
          ...(ownRow?.items ?? []),
          { text: PACKAGE_MODULES_PART, part: true, count: children.length, items: children },
        ],
      };
      moduleGroups.set(key, { parts, row });
      return row;
    });
}

/**
 * The `Modules` part a group row of the Packages view ends with, which lists the modules under it; undefined for
 * any other node. The row's own rows (its Overview, Constructs and Types) are the items before it.
 */
export function groupModulesPart(node: ApiSidebarNode): ApiSidebarNode | undefined {
  if (!node.packageModule) return undefined;
  const last = node.items?.[node.items.length - 1];
  return last?.part && last.text === PACKAGE_MODULES_PART ? last : undefined;
}

// The skeleton's module ids. A chunk landing replaces the root nodes but not the ids, so the last set is reused while
// its content is the same: the section caches are keyed on it.
let lastIds: Set<string> | undefined;
function moduleIdsOf(sections: readonly ApiSidebarNode[]): Set<string> {
  const ids = new Set(sections.flatMap((section) => section.modules ?? []));
  if (lastIds && lastIds.size === ids.size && [...ids].every((id) => lastIds!.has(id))) return lastIds;
  lastIds = ids;
  return ids;
}

/** A module of the skeleton: its id, its row count and the section whose chunk holds its rows. */
interface PackageModuleRef {
  readonly id: string;
  readonly count: number;
  /** The rows of `count` per filter fact, as the skeleton carries them. */
  readonly facts: string;
  readonly section: ApiSidebarNode;
  /**
   * The module's Overview row when the skeleton flags it (`moduleOverviews`): its overview page is not a row of
   * the section's chunk, so the view links the page the module id names.
   */
  readonly overview?: ApiSidebarNode;
}

// One Overview row per flagged module id, so a row keeps its identity across rebuilds of the view.
const flaggedOverviews = new Map<string, ApiSidebarNode>();
function flaggedOverviewOf(id: string): ApiSidebarNode {
  let row = flaggedOverviews.get(id);
  if (!row) {
    row = { text: 'Overview', link: `${API_DOCS_ROOT}${id}-readme` };
    flaggedOverviews.set(id, row);
  }
  return row;
}

/** The Packages view's module row of the main library's own module. */
const PACKAGE_CORE = 'Core';

// One `Core` row per set of parts, so the row keeps its identity while its rows do.
const coreRows = new WeakMap<ApiSidebarNode, ApiSidebarNode>();

/**
 * The `Core` module row of the main library: a closed fold row in the module row style over the own module's
 * `Constructs` and `Types` parts, counting as the module does. While its chunk is not here it names that chunk.
 * Undefined when the own module has no row besides its Overview.
 */
function coreModuleRow(root: PackageModuleRef, own: readonly ApiSidebarNode[], loaded: boolean): ApiSidebarNode | undefined {
  const base = {
    text: PACKAGE_CORE,
    collapsed: true,
    typeCount: true,
    packageModule: true,
    count: root.count,
    facts: root.facts,
  };
  if (!loaded) return root.count > 0 ? { ...base, chunk: root.section.chunk } : undefined;
  const parts = own.filter((row) => row.part);
  if (parts.length === 0) return undefined;
  let row = coreRows.get(parts[0]);
  if (!row || row.count !== root.count || row.items?.length !== parts.length) {
    row = { ...base, items: parts };
    coreRows.set(parts[0], row);
  }
  return row;
}

/**
 * The Packages view's tree: one package heading per package of the skeleton's module ids (a package is a module
 * id's first segment), the ones without a scope first, then the `@` ones, each in code point order of the shown
 * id. Under a heading: the package's own rows (`packageModuleItems` of the module whose id is the package id), then
 * the `Modules` sub-heading with one closed fold row per other module (for `aws-cdk-lib`, its own rows but the
 * Overview are the first module row, `Core`; `coreModuleRow`), in code point order of its id without the
 * package prefix (`aws_s3`). Every heading, module row and count comes from the skeleton (`moduleFacts`); a module
 * whose chunk is not here yet is a closed row naming it, fetched when opened, and a package whose own rows are not
 * here yet names their chunk in `ownChunk`. A module, or a package's own module, that the skeleton completes (a
 * flagged Overview and no type) names no chunk: its Overview row is all it has. The package headings are the
 * roots, so a module row keys as `aws-cdk-lib` › `Modules` › `aws_s3`. With `flat` set (the filter is active) each
 * module row holds one flat list, the `Modules` sub-heading is gone and the module rows follow the package's own
 * rows. Empty before the skeleton is loaded.
 */
export function packagesViewTree(nodes: readonly ApiSidebarNode[], flat = false): ApiSidebarNode[] {
  const sections = moduleSections(nodes);
  if (sections.length === 0) return [];
  const ids = moduleIdsOf(sections);
  const packages = new Map<string, { root?: PackageModuleRef; modules: PackageModuleRef[] }>();
  for (const section of sections) {
    (section.modules ?? []).forEach((id, index) => {
      const pkg = id.split('.')[0];
      let entry = packages.get(pkg);
      if (!entry) {
        entry = { modules: [] };
        packages.set(pkg, entry);
      }
      const facts = section.moduleFacts?.[index] ?? '';
      const overview = section.moduleOverviews?.[index] === '1' ? flaggedOverviewOf(id) : undefined;
      const ref: PackageModuleRef = {
        id,
        count: sumFactCounts(decodeFactCounts(facts)),
        facts,
        section,
        ...(overview ? { overview } : {}),
      };
      if (id === pkg) entry.root = ref;
      else entry.modules.push(ref);
    });
  }
  const scoped = (id: string): number => (id.startsWith('@') ? 1 : 0);
  return [...packages.entries()]
    .map(([pkg, entry]) => ({ pkg, shown: packageDisplayId(pkg), ...entry }))
    .sort((a, b) => scoped(a.shown) - scoped(b.shown) || compareCodePoints(a.shown, b.shown))
    .map(({ pkg, shown, root, modules }) => {
      const rootLoaded = root !== undefined && moduleRowsHere(root);
      // A flagged Overview is the package's first own row from the start; its other own rows come with the chunk.
      let own: ApiSidebarNode[] = [];
      if (root !== undefined && !isUnloadedChunk(root.section)) own = moduleItemsOf(root, ids, flat);
      else if (root?.overview && (rootLoaded || !flat)) own = [root.overview];
      const named = modules.map((module) => ({ module, name: module.id.slice(pkg.length + 1) }));
      const moduleRows = flat
        ? named
            .sort((a, b) => compareCodePoints(a.name, b.name))
            .map(({ module, name }) => moduleRowOf(module, name, ids, true))
        : groupedModuleRows(pkg, named, ids);
      if (!flat && pkg === CDK_LIB && root !== undefined) {
        // The main library's own rows, but its Overview, are the first module row, `Core`.
        const core = coreModuleRow(root, own, rootLoaded);
        own = own.filter((row) => !row.part);
        if (core) moduleRows.unshift(core);
      }
      const items = [...own];
      if (flat) items.push(...moduleRows);
      else if (moduleRows.length > 0) {
        items.push({ text: PACKAGE_MODULES_PART, part: true, count: moduleRows.length, items: moduleRows });
      }
      const count = (root?.count ?? 0) + modules.reduce((sum, module) => sum + module.count, 0);
      const facts = encodeFactCounts(
        addFactCounts([root, ...modules].flatMap((module) => (module ? [decodeFactCounts(module.facts)] : []))),
      );
      const ownPending = root !== undefined && !rootLoaded;
      const pending = ownPending || modules.some((module) => !moduleRowsHere(module));
      return {
        text: shown,
        packageHeading: true,
        count,
        facts,
        ...(root !== undefined && ownPending ? { ownChunk: root.section.chunk } : {}),
        ...(pending ? { rowsPending: true } : {}),
        items,
      };
    });
}

/** The chunk a package heading's own rows still wait for, by the heading's key (its text). */
export function unloadedOwnChunkForKey(tree: readonly ApiSidebarNode[], key: string): string | undefined {
  return tree.find((node) => node.packageHeading && node.text === key)?.ownChunk;
}

// ---------------------------------------------------------------------------
// Fetch memoization (client-only; never invoked from tests)
// ---------------------------------------------------------------------------

const sidebarCache = new Map<string, Promise<unknown>>();

/**
 * Fetch a sidebar asset (skeleton, chunk or the combined chunks file), memoized by `key`;
 * a failed fetch is evicted so it can retry.
 */
export function loadApiSidebar<T = ApiSidebarNode[]>(url: string, key: string): Promise<T> {
  let promise = sidebarCache.get(key) as Promise<T> | undefined;
  if (!promise) {
    promise = fetch(url)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`api sidebar fetch failed: ${res.status}`);
        }
        return res.json() as Promise<T>;
      })
      .catch((err) => {
        sidebarCache.delete(key);
        throw err;
      });
    sidebarCache.set(key, promise);
  }
  return promise;
}

/**
 * Deprecated rows after the other rows of a list, each part keeping its order. Kind-less leaves after the first type
 * row (a kind group's `Type index`) stay last, after the deprecated rows.
 */
function deprecatedLast(items: readonly ApiSidebarNode[]): ApiSidebarNode[] {
  if (!items.some((node) => node.stability === 'deprecated')) return [...items];
  const firstType = items.findIndex(isTypeRow);
  const trailing = (node: ApiSidebarNode, index: number) =>
    firstType >= 0 && index > firstType && isLeaf(node) && !isTypeRow(node);
  const rest = items.filter((node, index) => node.stability !== 'deprecated' && !trailing(node, index));
  const deprecated = items.filter((node, index) => node.stability === 'deprecated' && !trailing(node, index));
  return [...rest, ...deprecated, ...items.filter(trailing)];
}

/** The type rows a list shows, the current page kept only for the filter settings not counting. */
function shownTypeRows(items: readonly ApiSidebarNode[]): number {
  let count = 0;
  for (const node of items) {
    if (isLeaf(node)) {
      if (isTypeRow(node) && !node.filteredOut) count += 1;
    } else {
      count += shownTypeRows(node.items ?? []);
    }
  }
  return count;
}

// One result per tree node, settings and enclosing kind group: the list views rebuild often (a chunk landing, a
// fold), and an untouched node must keep its identity.
const settingsCache = new WeakMap<ApiSidebarNode, Map<string, ApiSidebarNode | null>>();

/**
 * A list view's tree (Services, Framework, Packages) as the filter settings show it. A construct or type row the
 * settings hide goes, except the row of the current page, which stays tagged `filteredOut`. A kind group with no
 * type row left goes, and so does a part or a Services view resource fold with no row left. A Services service or
 * module row that would count 0 goes too, except a service that holds the current page or owns it by its module
 * stems (`ownsPage`), and the module row of the current page, which stay with no number; any other module or heading
 * always stays. Counts follow: a row with `facts` (a closed or open service, a Services
 * module row, a Packages module row and heading) sums the facts the settings keep, so a closed row and its open
 * list agree with no chunk loaded; a kind group, a part and a Framework fold row count the rows they still show. A
 * resource fold counts the construct rows it still shows; one with none left but types counts its type rows instead
 * (`typeCount`), so it reads `QueueInlinePolicy, 1 type`.
 * Deprecated rows sort after the other rows of their list; in a resource
 * fold, its construct rows (deprecated last) stay ahead of its kind groups.
 */
export function withFilterSettings(
  nodes: readonly ApiSidebarNode[],
  settings: FilterSettings,
  activePath: string,
  base = '/',
): ApiSidebarNode[] {
  // The cache does not key on the current page: only the nodes that hold its row depend on it, and those are rebuilt
  // on every call, so a page change rebuilds one path from the root and caches nothing per page.
  const key = `${settings.constructs}|${settings.deprecated}|${settings.experimental}|${settings.helperTypes}|${base}`;
  const onActivePath = activeAncestors(nodes, activePath, base);
  const keep = (fact: string) => keepsFact(fact, settings);
  const factCount = (facts: string) => sumFactCounts(decodeFactCounts(facts), keep);

  const visit = (node: ApiSidebarNode, kindGroup: string | undefined): ApiSidebarNode | undefined => {
    // The module row of the current page stays, with no number, when the settings leave it no row to count.
    if (node.moduleRow && node.facts !== undefined && factCount(node.facts) === 0) {
      if (!isActiveLink(node.link, activePath, base)) return undefined;
      const { count: _count, ...row } = node;
      return row;
    }
    // A closed service with nothing to count goes, except the one that owns the current page: it stays, with no
    // number, until its rows land, and a press fetches them again after a failure. Not cached, since it depends on
    // the page.
    if (node.serviceRow && !node.items && node.facts !== undefined && factCount(node.facts) === 0) {
      if (!ownsPage(node, activePath)) return undefined;
      const { count: _count, ...service } = node;
      return service;
    }
    // A package heading whose own rows are not here yet has no items, but it is a heading, not a row. A Services
    // module row is a leaf with `facts`, counted below.
    if (isLeaf(node) && !node.chunk && !node.packageHeading && node.facts === undefined) {
      if (!isTypeRow(node) || keepsFact(rowFact(node, kindGroup), settings)) return node;
      return isActiveLink(node.link, activePath, base) ? { ...node, filteredOut: true } : undefined;
    }
    // The views keep the identity of every untouched node (a module row, an open service), so a subtree is
    // rebuilt only when it changed: a chunk landing re-reads one module, not the whole list.
    const nodeKey = `${key}|${kindGroup ?? ''}`;
    // A service whose module stems own the page is rebuilt too, so it is kept by the same rule open as closed.
    const fresh = onActivePath.has(node) || (!!node.serviceRow && ownsPage(node, activePath));
    let cached = settingsCache.get(node);
    const hit = fresh ? undefined : cached?.get(nodeKey);
    if (hit !== undefined) return hit ?? undefined;
    let result: ApiSidebarNode | undefined;
    if (!node.items) {
      result = node.facts !== undefined ? { ...node, count: factCount(node.facts) } : node;
    } else {
      const inner = node.kindGroup ? node.text : kindGroup;
      const visited = node.items.flatMap((child) => visit(child, inner) ?? []);
      // A fold's deprecated constructs stay ahead of its kind groups.
      const items = node.resourceFold
        ? [...deprecatedLast(visited.filter(isLeaf)), ...visited.filter((child) => !isLeaf(child))]
        : deprecatedLast(visited);
      const empty = node.kindGroup ? shownTypeRows(items) === 0 && !items.some((row) => row.filteredOut) : items.length === 0;
      if ((node.kindGroup || node.part || node.resourceFold) && empty) {
        result = undefined;
      } else {
        let count = node.count;
        if (node.facts !== undefined) count = factCount(node.facts);
        else if (node.kindGroup) count = shownTypeRows(items);
        else if (node.part) {
          // A kind group adds its own count and a resource fold always adds one, even when it holds only the kept
          // current page; any other row adds one unless it is only the kept current page.
          const rowsOf = (child: ApiSidebarNode): number => {
            if (child.kindGroup) return child.count ?? 0;
            return child.filteredOut ? 0 : 1;
          };
          count = items.reduce((sum, child) => sum + rowsOf(child), 0);
        } else if (node.resourceFold) {
          count = items.filter((child) => isLeaf(child) && !child.filteredOut).length;
          const types = shownTypeRows(items);
          if (count === 0 && types > 0) {
            result = { ...node, items, count: types, typeCount: true };
          }
        } else if (node.typeCount && count !== undefined) count = shownTypeRows(items);
        if (node.serviceRow && count === 0) {
          // A service with no row to count goes, except one that holds or owns the current page, which shows no number.
          if (fresh) {
            const { count: _count, ...service } = node;
            result = { ...service, items };
          }
        } else {
          result ??= { ...node, items, ...(count !== undefined ? { count } : {}) };
        }
      }
    }
    if (fresh) return result;
    if (!cached) {
      cached = new Map();
      settingsCache.set(node, cached);
    }
    cached.set(nodeKey, result ?? null);
    return result;
  };
  return nodes.flatMap((node) => visit(node, undefined) ?? []);
}

/**
 * Whether a service section owns a normalized page path: the path is one of its module's overview pages
 * (`…/<stem>-readme`) or a page under one of its modules (`…/<stem>.<Type>`). Unlike `serviceForPath` it does not
 * pick the longest stem, so a page two services' stems cover counts for both.
 */
function ownsPage(service: ApiSidebarNode, activePath: string): boolean {
  return (service.modules ?? []).some(
    (stem) => activePath.endsWith(`/${stem}-readme`) || activePath.includes(`/${stem}.`),
  );
}

/** The nodes that hold the current page's row, from the root down: one walk with no copies. */
function activeAncestors(nodes: readonly ApiSidebarNode[], activePath: string, base: string): Set<ApiSidebarNode> {
  const path: ApiSidebarNode[] = [];
  const out = new Set<ApiSidebarNode>();
  const walk = (list: readonly ApiSidebarNode[]): void => {
    for (const node of list) {
      if (!node.items) {
        if (node.link && isActiveLink(node.link, activePath, base)) for (const ancestor of path) out.add(ancestor);
        continue;
      }
      path.push(node);
      walk(node.items);
      path.pop();
    }
  };
  walk(nodes);
  return out;
}

/** A list view's filter result: the ranked tree and the numbers its status line and end line show. */
interface RankedListView {
  readonly nodes: ApiSidebarNode[];
  /** The rows shown. */
  readonly shown: number;
  /** The matching rows the filter settings hide. */
  readonly hidden: number;
  /** The filter facts of those rows, for `Show all` (`showAllSettings`). */
  readonly hiddenFacts: ReadonlySet<string>;
  /** The links of the rows shown, for the end line's count of rows another view adds. */
  readonly links: ReadonlySet<string>;
}

interface RankedRow extends ResultRow {
  readonly node: ApiSidebarNode;
  /** The row's filter facts (`rowFact`), read once. */
  readonly fact: string;
}

// The result rows of a fold's items, by the items array: an untouched fold keeps its items array.
const rankedRowsCache = new WeakMap<readonly ApiSidebarNode[], RankedRow[]>();

/** The type rows of a list, those inside its parts, resource folds and kind groups included. */
function typeRows(items: readonly ApiSidebarNode[]): ApiSidebarNode[] {
  return items.flatMap((node) => {
    if (isLeaf(node)) return !node.chunk && isTypeRow(node) ? [node] : [];
    return node.part || node.resourceFold || node.kindGroup ? typeRows(node.items ?? []) : [];
  });
}

/** A fold row or kind group of a Services filter result holding more rows than this starts closed. */
const OPEN_RESULT_ROWS = 12;

/**
 * The parts of a service as the unfiltered list draws them, cut down to the rows in `rows`: a part, fold row or kind
 * group with no such row is left out, and each counts the rows under it. Rows keep the list's order and names.
 */
function matchingParts(items: readonly ApiSidebarNode[], rows: ReadonlySet<ApiSidebarNode>): ApiSidebarNode[] {
  const kept: ApiSidebarNode[] = [];
  for (const node of items) {
    if (isLeaf(node)) {
      if (rows.has(node)) kept.push(node);
    } else if (node.part || node.resourceFold || node.kindGroup) {
      const inner = matchingParts(node.items ?? [], rows);
      if (inner.length === 0) continue;
      const count = inner.reduce((sum, child) => sum + (isLeaf(child) ? 1 : child.count ?? 0), 0);
      // A fold's constructs stay ahead of its kind groups.
      const ordered = node.resourceFold
        ? [...deprecatedLast(inner.filter(isLeaf)), ...inner.filter((child) => !isLeaf(child))]
        : deprecatedLast(inner);
      const closes = (node.resourceFold || node.kindGroup) && count > OPEN_RESULT_ROWS;
      kept.push({ ...node, items: ordered, count, ...(closes ? { startsClosed: true } : {}) });
    }
  }
  return kept;
}

/** The name a fold row is grouped and ranked by: the name it shows (`Testing` for `aws-cdk-lib.assertions`). */
function groupName(node: ApiSidebarNode): string {
  return node.label ?? node.text;
}

function isFold(node: ApiSidebarNode): boolean {
  return !node.library && !node.packageHeading && (node.items !== undefined || node.chunk !== undefined) && !isLeaf(node);
}

/**
 * The Services, Framework or Packages view while the filter is active, as the filter results rank it. `nodes` is
 * the view's tree before the filter settings apply (Framework and Packages fold rows hold one flat list, a Services
 * service holds its parts): a match they hide is counted for the status line, not shown. A row matches by its full
 * name (`rankResults`); Overview and module rows never do. Each group is one fold row of the view (a service, a
 * framework module, a package's module) holding its matches, its count the rows shown. Framework and Packages
 * matches read in level order. A service keeps the parts, fold rows and kind groups of the list around its matches,
 * each counting the matches under it, and a fold row or kind group over `OPEN_RESULT_ROWS` matches starts closed.
 * Library and package headings keep their order; a package's own matches come first under its heading, then its
 * modules ranked. A fold row whose chunk is not here yet stays, after the ranked groups, when a word names it or it
 * is a Framework fold row, so its loading or failure line can show.
 */
export function rankedListView(nodes: readonly ApiSidebarNode[], text: string, settings: FilterSettings): RankedListView {
  const rowsOf = (items: readonly ApiSidebarNode[]): RankedRow[] => {
    let rows = rankedRowsCache.get(items);
    if (!rows) {
      rows = typeRows(items).map((node) => ({
        name: node.text,
        deprecated: node.stability === 'deprecated',
        kept: true,
        fact: rowFact(node, undefined),
        node,
      }));
      rankedRowsCache.set(items, rows);
    }
    return rows.map((row) => ({ ...row, kept: keepsFact(row.fact, settings) }));
  };
  const headings = nodes.filter((node) => node.library || node.packageHeading);
  const folds = headings.length > 0 ? headings.flatMap((heading) => (heading.items ?? []).filter(isFold)) : nodes.filter(isFold);
  const viewGroupNames = [
    ...folds.flatMap((fold) => [groupName(fold), ...(fold.subtext ? [fold.subtext] : [])]),
    ...headings.filter((h) => h.library && !(h.items ?? []).some(isFold)).map(groupName),
  ];
  const words = filterWords(text);
  // Structural words name no Packages module; in Services `events` still names the Events service.
  const excluded = headings.some((node) => node.packageHeading) ? STRUCTURAL_WORDS : undefined;
  const named = groupWords(words, viewGroupNames, excluded);
  let shown = 0;
  let hidden = 0;
  const hiddenFacts = new Set<string>();
  const links = new Set<string>();
  // A Framework or Packages result row shows its full owner-qualified name, which it is matched by. Inside a group
  // the rows read in level order, A to Z inside each level, with deprecated rows last; the match decides only which
  // group comes first.
  const inLevelOrder = (rows: readonly RankedRow[]): RankedRow[] =>
    [...rows].sort(
      (a, b) =>
        Number(a.deprecated) - Number(b.deprecated) ||
        levelRank(a.node.level) - levelRank(b.node.level) ||
        compareRowText(a.name, b.name),
    );
  const show = (rows: readonly RankedRow[]): ApiSidebarNode[] =>
    rows.map((row) => {
      if (row.node.link) links.add(row.node.link);
      if (row.node.label === undefined) return row.node;
      const { label: _label, ...qualified } = row.node;
      return qualified;
    });
  const rankFolds = (list: readonly ApiSidebarNode[], query = text): ApiSidebarNode[] => {
    const loaded = list.filter((fold) => fold.items !== undefined);
    const result = rankResults(
      query,
      loaded.map((fold) => ({
        name: groupName(fold),
        ...(fold.subtext ? { aliases: [fold.subtext] } : {}),
        rows: rowsOf(fold.items!),
      })),
      named,
      excluded,
    );
    shown += result.shown;
    hidden += result.hidden;
    for (const fact of result.hiddenFacts) hiddenFacts.add(fact);
    const byName = new Map(loaded.map((fold) => [groupName(fold), fold]));
    const ranked = result.groups.map((group) => {
      const fold = byName.get(group.name)!;
      if (fold.items!.some((node) => node.part)) {
        // A service keeps the parts, fold rows and kind groups of the list around its matches.
        for (const row of group.rows) if (row.node.link) links.add(row.node.link);
        const items = matchingParts(fold.items!, new Set(group.rows.map((row) => row.node)));
        return { ...fold, items, count: group.rows.length };
      }
      return { ...fold, items: show(inLevelOrder(group.rows)), count: group.rows.length };
    });
    const waiting = list.filter(
      (fold) =>
        fold.items === undefined &&
        ((fold.typeCount && !fold.packageModule) ||
          [groupName(fold), ...(fold.subtext ? [fold.subtext] : [])].some((name) => namesGroup(name, named, excluded))),
    );
    return [...ranked, ...waiting];
  };
  const rankOwn = (heading: ApiSidebarNode, query = text): ApiSidebarNode[] => {
    const result = rankResults(query, [{ name: groupName(heading), rows: rowsOf(heading.items ?? []) }], named, excluded);
    shown += result.shown;
    hidden += result.hidden;
    for (const fact of result.hiddenFacts) hiddenFacts.add(fact);
    return show(inLevelOrder(result.groups[0]?.rows ?? []));
  };

  if (headings.length === 0) {
    const ranked = rankFolds(nodes);
    return { nodes: ranked, shown, hidden, hiddenFacts, links };
  }
  // A word that names a package keeps every row of it, as in the unfiltered Packages view (`namesPackage`): every
  // row the settings keep, in the view's order with deprecated rows last, its own rows first and then its modules.
  const notDeprecatedFirst = (rows: readonly RankedRow[]): RankedRow[] => [
    ...rows.filter((row) => !row.deprecated),
    ...rows.filter((row) => row.deprecated),
  ];
  const everyRow = (heading: ApiSidebarNode): ApiSidebarNode[] => {
    const own = rowsOf(heading.items ?? []);
    const kept = notDeprecatedFirst(own.filter((row) => row.kept));
    shown += kept.length;
    hidden += own.length - kept.length;
    for (const row of own) if (!row.kept) hiddenFacts.add(row.fact);
    const folds = (heading.items ?? []).filter(isFold).flatMap((fold) => {
      if (fold.items === undefined) return [fold];
      const rows = rowsOf(fold.items);
      const keep = notDeprecatedFirst(rows.filter((row) => row.kept));
      shown += keep.length;
      hidden += rows.length - keep.length;
      for (const row of rows) if (!row.kept) hiddenFacts.add(row.fact);
      return keep.length > 0 ? [{ ...fold, items: show(keep), count: keep.length }] : [];
    });
    return [...show(kept), ...folds];
  };

  const out: ApiSidebarNode[] = [];
  for (const heading of headings) {
    const before = shown;
    const others = heading.packageHeading ? words.filter((word) => !namesPackage(heading.text, word)) : words;
    const packageNamed = others.length < words.length;
    // With more words than the package's name, the rest match its rows as any words do.
    const query = others.join(' ');
    let items: ApiSidebarNode[];
    if (packageNamed && others.length === 0) items = everyRow(heading);
    else items = [...rankOwn(heading, query), ...rankFolds((heading.items ?? []).filter(isFold), query)];
    // A heading whose own rows are not here yet (loading or failed) stays, so its loading or failure line shows.
    if (items.length === 0 && !heading.ownChunk && !isUnloadedChunk(heading)) continue;
    out.push({ ...heading, items, ...(heading.count !== undefined ? { count: shown - before } : {}) });
  }
  return { nodes: out, shown, hidden, hiddenFacts, links };
}
