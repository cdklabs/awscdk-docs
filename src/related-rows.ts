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
  readonly propsUsers?: readonly RelatedRow[];
}

/** Site-absolute path of the served file that holds the related types of one module's pages. */
export function relatedAsset(module: string): string {
  return `/api-sidebar/related/${module}.json`;
}
