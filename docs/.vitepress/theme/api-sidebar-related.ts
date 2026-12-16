// The Explorer's Related view: the types related to the page a reader is on, as the tree the sidebar renders.
// Framework-free (no Vue, no DOM, no fetch), so the tests read it in plain Node.
import { compareRowText, type ApiSidebarNode } from './api-sidebar';
import { filterWords } from './explorer-filter-results';
import { keepsFact, keepsRow, type FilterSettings } from './explorer-filter-rules';
import { rowFact } from '../../../src/sidebar-rows';
import { isFilterActive } from './sidebar-filter';
import type { RelatedPage, RelatedRow } from '../../../src/related-rows';
import { levelRank } from '../../../src/sidebar-rows';

/** A group's sub-headings start open while the group holds at most this many rows. */
const RELATED_OPEN_LIMIT = 12;

/** The prefix of every fold key of the view. The keys name a group, not a page, so a fold holds on every page. */
export const RELATED_KEY_PREFIX = 'related:';
/** The `Related to <Name>` heading's key: the same on every page, so its fold holds on every page. */
export const RELATED_HEADING_KEY = `${RELATED_KEY_PREFIX}view`;

const SAME = { key: 'related:same', label: 'Same resource' };
const PARAMETER = { key: 'related:parameter', label: 'Constructor parameter' };
const IMPLEMENTED_BY = { key: 'related:implementedby', label: 'Implemented by' };
const WORKS = { key: 'related:works', label: 'Works with other services' };
const HIERARCHY = { key: 'related:hier', label: 'Type hierarchy' };

/** What the Related view shows for one page under the filter settings and the filter text. */
interface RelatedView {
  /** The heading over the groups that have a row left; no group when nothing is left. */
  readonly nodes: ApiSidebarNode[];
  /** The type rows shown. */
  readonly shown: number;
  /** The rows the filter settings hide: of the matches while filtering, of every row otherwise. */
  readonly hidden: number;
  /** The rows the filter settings hide when they leave nothing to draw, no row and no too-many line; else 0. */
  readonly allHidden: number;
  /** The filter facts of the hidden rows, for `Show all` (`showAllSettings`). */
  readonly hiddenFacts: ReadonlySet<string>;
  /** The fold keys that start open: every group, and the sub-headings of a group within the open limit. */
  readonly defaults: string[];
  /** The links of the shown rows, in view order. */
  readonly links: string[];
}

interface SubHeading {
  readonly text: string;
  readonly rows: readonly RelatedRow[];
  /** Whether the filter reads the sub-heading's name: a service's, not a fixed one. */
  readonly searched: boolean;
  /** The types too many to list, counted by filter fact: the sub-heading holds one line that says so instead. */
  readonly tooMany?: Readonly<Record<string, number>>;
  /** What the too-many line counts: `subclasses`, `types`. */
  readonly unit?: string;
}

/**
 * Rows in level order (`levelRank`, as in the other list views): L3, L2, L1, then rows without a level, A to Z inside
 * each.
 */
function byLevel(rows: readonly RelatedRow[]): RelatedRow[] {
  return [...rows].sort((a, b) => levelRank(a.level) - levelRank(b.level) || compareRowText(a.text, b.text));
}

/** The heading of the view on a type page: the name over the namespace. */
function relatedHeading(page: RelatedPage): string {
  return `Related to ${page.name}`;
}

/**
 * The tree of the Related view. A row shows when the filter settings keep it (Show helper types does not apply
 * to these rows) and, while filtering, when its name holds every word of the text or it sits under a service
 * sub-heading whose name does. The fixed names are not searched. A group or sub-heading with no row left is left
 * out, and a fold row's count is the number of type rows under it, except a too-many line, which stands in for
 * the types the settings keep and counts as that many.
 */
export function relatedViewTree(page: RelatedPage, settings: FilterSettings, query = ''): RelatedView {
  const words = isFilterActive(query) ? filterWords(query) : [];
  const holds = (name: string): boolean => {
    const lowered = name.toLowerCase();
    return words.every((word) => lowered.includes(word));
  };
  // No row is marked a helper type and none sits in a kind group, so Show helper types hides nothing here.
  const kept = (row: RelatedRow): boolean => keepsRow(row, undefined, settings);
  let shown = 0;
  let hidden = 0;
  const hiddenFacts = new Set<string>();
  let lines = 0;
  const defaults: string[] = [];
  const links: string[] = [];

  const leaf = (row: RelatedRow): ApiSidebarNode => ({
    // Two rows that share a name sit under one sub-heading, so the namespace is part of the row's identity.
    text: row.note ? `${row.text} ${row.note}` : row.text,
    ...(row.note ? { label: row.text, note: row.note } : {}),
    link: row.link,
    ...(row.level ? { level: row.level } : {}),
    ...(row.stability ? { stability: row.stability } : {}),
    ...(row.covered ? { covered: true } : {}),
  });
  // The rows of one list that show, in order; counts the ones the settings hide.
  const visible = (rows: readonly RelatedRow[], named: boolean): RelatedRow[] => {
    const out: RelatedRow[] = [];
    for (const row of rows) {
      if (!named && !holds(row.text)) continue;
      if (kept(row)) out.push(row);
      else {
        hidden += 1;
        hiddenFacts.add(rowFact(row, undefined));
      }
    }
    return out;
  };
  const group = (
    { key, label }: { key: string; label: string },
    items: ApiSidebarNode[],
    count: number,
  ): ApiSidebarNode[] => (count > 0 ? [{ text: key, label, key, count, typeCount: true, items }] : []);
  const flatGroup = (which: { key: string; label: string }, rows: readonly RelatedRow[]): ApiSidebarNode[] => {
    const left = visible(rows, false);
    if (left.length > 0) defaults.push(which.key);
    shown += left.length;
    links.push(...left.map((row) => row.link));
    return group(which, left.map(leaf), left.length);
  };
  const nestedGroup = (which: { key: string; label: string }, subs: readonly SubHeading[]): ApiSidebarNode[] => {
    // The types of a too-many line the settings keep; the rest are hidden. It names no type, so a filter text
    // leaves it out.
    const keptOf = (facts: Readonly<Record<string, number>> = {}): number => {
      if (words.length > 0) return 0;
      let keptCount = 0;
      for (const [fact, n] of Object.entries(facts)) {
        if (keepsFact(fact, settings)) keptCount += n;
        else if (n > 0) {
          hidden += n;
          hiddenFacts.add(fact);
        }
      }
      return keptCount;
    };
    const parts = subs
      .map((sub) => ({
        sub,
        left: visible(sub.rows, sub.searched && words.length > 0 && holds(sub.text)),
        tooMany: keptOf(sub.tooMany),
      }))
      .filter(({ left, tooMany }) => left.length > 0 || tooMany > 0);
    const count = parts.reduce((sum, { left, tooMany }) => sum + left.length + tooMany, 0);
    // The open rule counts the lines the group draws, so a too-many line counts as one.
    const drawn = parts.reduce((sum, { left, tooMany }) => sum + left.length + (tooMany > 0 ? 1 : 0), 0);
    if (count > 0) defaults.push(which.key);
    shown += parts.reduce((sum, { left }) => sum + left.length, 0);
    lines += parts.filter(({ tooMany }) => tooMany > 0).length;
    const items = parts.map(({ sub, left, tooMany }): ApiSidebarNode => {
      const key = `${which.key}:${sub.text}`;
      if (drawn <= RELATED_OPEN_LIMIT) defaults.push(key);
      links.push(...left.map((row) => row.link));
      const rows = tooMany > 0
        ? [{ text: `Too many to list (${tooMany.toLocaleString('en-US')} ${sub.unit})`, line: true }]
        : left.map(leaf);
      return { text: sub.text, key, kindGroup: true, count: left.length + tooMany, items: rows };
    });
    return group(which, items, count);
  };

  const groups = [
    ...flatGroup(SAME, page.same ?? []),
    ...flatGroup(PARAMETER, page.parameter ?? []),
    ...flatGroup(IMPLEMENTED_BY, page.implementedBy ?? []),
    ...nestedGroup(
      WORKS,
      (page.works ?? []).map((service) => ({ text: service.text, rows: byLevel(service.items), searched: true })),
    ),
    ...nestedGroup(HIERARCHY, [
      { text: 'Extends', rows: page.extends ?? [], searched: false },
      { text: 'Implements', rows: page.implements ?? [], searched: false },
      {
        text: 'Extended by', rows: byLevel(page.extendedBy ?? []), searched: false,
        tooMany: page.extendedByCount, unit: 'subclasses',
      },
      { text: 'Used as props by', rows: byLevel(page.propsUsers ?? []), searched: false },
      {
        text: 'Used as property in', rows: byLevel(page.usedAsProperty ?? []), searched: false,
        tooMany: page.usedAsPropertyCount, unit: 'types',
      },
    ]),
  ];
  return {
    // The heading's key names the view, not the page, so a fold of it holds on every page.
    nodes: [
      { text: relatedHeading(page), key: RELATED_HEADING_KEY, library: page.namespace, items: groups },
    ],
    shown,
    hidden,
    allHidden: shown + lines === 0 ? hidden : 0,
    hiddenFacts,
    defaults,
    links,
  };
}

/** Whether a page has any related row at all, whatever the filter settings and the filter text hide. */
export function hasRelatedRows(page: RelatedPage): boolean {
  return [page.extendedByCount, page.usedAsPropertyCount].some((counts) => Object.values(counts ?? {}).some((n) => n > 0))
    || [page.same, page.parameter, page.implementedBy, page.extends, page.implements, page.extendedBy, page.propsUsers, page.usedAsProperty]
      .some((rows) => (rows?.length ?? 0) > 0)
    || (page.works ?? []).some((service) => service.items.length > 0);
}
