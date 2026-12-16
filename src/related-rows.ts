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
  /** The other types of the page's CloudFormation resource, on a resource page. */
  readonly same?: readonly RelatedRow[];
  /** The struct a class's constructor takes, on a class page that is no resource page. */
  readonly parameter?: readonly RelatedRow[];
  /** The class of the same name that implements the interface, on an interface page that is no resource page. */
  readonly implementedBy?: readonly RelatedRow[];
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
  /** The types with a property whose type names the page's type, A to Z. */
  readonly usedAsProperty?: readonly RelatedRow[];
  /** Their number by filter fact, set instead of `usedAsProperty` when there are too many to list. */
  readonly usedAsPropertyCount?: Readonly<Record<string, number>>;
}

/** The number of files the related types of all pages are spread over. */
export const RELATED_FILES = 1024;

/**
 * The file that holds a page's related types: a hash of its page id (each code unit added to 31 times the hash so
 * far, kept to 32 bits), so docgen and the view find it from the id alone, and a reader fetches a few pages' rows
 * instead of a whole module's.
 */
export function relatedFileOf(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 2 ** 32;
  }
  return hash % RELATED_FILES;
}

/**
 * Site-absolute path of the served file that holds the related types of a page, by its page id. The file has a
 * fixed name and the hosting keeps `.json` for a day, so the path carries the build's id as a query: a deploy
 * changes the address and a copy cached before it is not used. A build with no id asks for the bare name.
 */
export function relatedAsset(id: string, buildId = ''): string {
  const file = `/api-sidebar/related/${relatedFileOf(id)}.json`;
  return buildId ? `${file}?v=${encodeURIComponent(buildId)}` : file;
}
