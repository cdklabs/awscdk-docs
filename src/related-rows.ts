// The rows of the Explorer's Related view, as docgen writes them and the theme reads them. Framework-free.
import type { RowStability } from './sidebar-rows.js';

/** One type row of the Related view. */
export interface RelatedRow {
  readonly text: string;
  readonly link: string;
  readonly level?: 'L1' | 'L2' | 'L3';
  readonly stability?: RowStability;
  readonly covered?: boolean;
  /** The row's namespace, set when another row under the same sub-heading has the same name. */
  readonly note?: string;
}

/** A service sub-heading of the "Works with other services" group. */
export interface RelatedService {
  readonly text: string;
  readonly items: readonly RelatedRow[];
}

/** The related types of one class, interface or struct page. A group with no rows is absent. */
export interface RelatedPage {
  readonly name: string;
  readonly namespace: string;
  readonly same?: readonly RelatedRow[];
  readonly works?: readonly RelatedService[];
  readonly extends?: readonly RelatedRow[];
  readonly implements?: readonly RelatedRow[];
  /** The direct subclasses of a class, A to Z. */
  readonly extendedBy?: readonly RelatedRow[];
  /**
   * The number of direct subclasses by filter fact (`rowFact`), set instead of `extendedBy` when there are too many
   * to list, so the view counts the ones the filter settings keep.
   */
  readonly extendedByCount?: Readonly<Record<string, number>>;
  readonly propsUsers?: readonly RelatedRow[];
}

/**
 * Site-absolute path of the served file that holds the related types of one module's pages. The file has a fixed
 * name and the hosting keeps `.json` for a day, so the path carries the build's id as a query: a deploy changes
 * the address and a copy cached before it is not used. A build with no id asks for the bare name.
 */
export function relatedAsset(module: string, buildId = ''): string {
  const file = `/api-sidebar/related/${module}.json`;
  return buildId ? `${file}?v=${encodeURIComponent(buildId)}` : file;
}
