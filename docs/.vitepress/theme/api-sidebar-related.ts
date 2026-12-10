// The Explorer's Related view: the types related to the page a reader is on, as the tree the sidebar renders.
// Framework-free (no Vue, no DOM, no fetch), so the tests read it in plain Node.
import type { ApiSidebarNode } from './api-sidebar';
import { filterWords } from './explorer-filter-results';
import { keepsRow, type FilterSettings } from './explorer-filter-rules';
import { isFilterActive } from './sidebar-filter';
import type { RelatedPage, RelatedRow } from '../../../src/related-rows';

/** A group's sub-headings start open while the group holds at most this many rows. */
const RELATED_OPEN_LIMIT = 12;

/** The prefix of every fold key of the view. The keys name a group, not a page, so a fold holds on every page. */
export const RELATED_KEY_PREFIX = 'related:';

const SAME = { key: 'related:same', label: 'Same resource' };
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
  /** The number of types too many to list: the sub-heading holds one line that says so instead of rows. */
  readonly tooMany?: number;
}

/** The heading of the view on a type page: the name over the namespace. */
function relatedHeading(page: RelatedPage): string {
  return `Related to ${page.name}`;
}

/**
 * The tree of the Related view. A row shows when the filter settings keep it (Show helper types does not apply
 * to these rows) and, while filtering, when its name holds every word of the text or it sits under a service
 * sub-heading whose name does. The fixed names are not searched. A group or sub-heading with no row left is left
 * out, and a fold row's count is the number of type rows under it.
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
      else hidden += 1;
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
    // A too-many line names no type, so a filter text leaves it out.
    const parts = subs
      .map((sub) => ({
        sub,
        left: visible(sub.rows, sub.searched && words.length > 0 && holds(sub.text)),
        tooMany: words.length === 0 ? sub.tooMany ?? 0 : 0,
      }))
      .filter(({ left, tooMany }) => left.length > 0 || tooMany > 0);
    const count = parts.reduce((sum, { left, tooMany }) => sum + left.length + tooMany, 0);
    if (count > 0) defaults.push(which.key);
    shown += parts.reduce((sum, { left }) => sum + left.length, 0);
    const items = parts.map(({ sub, left, tooMany }): ApiSidebarNode => {
      const key = `${which.key}:${sub.text}`;
      if (count <= RELATED_OPEN_LIMIT) defaults.push(key);
      links.push(...left.map((row) => row.link));
      const rows = tooMany > 0
        ? [{ text: `Too many to list (${tooMany.toLocaleString('en-US')} subclasses)`, line: true }]
        : left.map(leaf);
      return { text: sub.text, key, kindGroup: true, count: left.length + tooMany, items: rows };
    });
    return group(which, items, count);
  };

  const groups = [
    ...flatGroup(SAME, page.same ?? []),
    ...nestedGroup(
      WORKS,
      (page.works ?? []).map((service) => ({ text: service.text, rows: service.items, searched: true })),
    ),
    ...nestedGroup(HIERARCHY, [
      { text: 'Extends', rows: page.extends ?? [], searched: false },
      { text: 'Implements', rows: page.implements ?? [], searched: false },
      { text: 'Extended by', rows: page.extendedBy ?? [], searched: false, tooMany: page.extendedByCount },
      { text: 'Used as props by', rows: page.propsUsers ?? [], searched: false },
    ]),
  ];
  return {
    nodes: [{ text: relatedHeading(page), library: page.namespace, items: groups }],
    shown,
    hidden,
    defaults,
    links,
  };
}

/** Whether a page has any related row at all, whatever the filter settings and the filter text hide. */
export function hasRelatedRows(page: RelatedPage): boolean {
  return (page.extendedByCount ?? 0) > 0
    || [page.same, page.extends, page.implements, page.extendedBy, page.propsUsers].some((rows) => (rows?.length ?? 0) > 0)
    || (page.works ?? []).some((service) => service.items.length > 0);
}
