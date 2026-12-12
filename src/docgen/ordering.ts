import type { ConstructLevel } from './constructs.js';
import { levelRank } from '../sidebar-rows.js';

/**
 * Sort by construct level (L3, L2, L1, then unleveled; `levelRank` in
 * `src/sidebar-rows.ts`, which the Explorer's list views rank by too),
 * alphabetically within each tier. Shared by the two places that order type
 * lists — the sidebar's leaf lists and the entries within each kind group of
 * a module's type list.
 *
 * The level is taken from the field the caller already carries
 * (`SidebarEntry.level` / `TypeEntry.level`, both from
 * {@link constructLevel}); nothing is re-classified here.
 */
export function byLevelThenName<T extends { readonly name: string; readonly level?: ConstructLevel }>(
  a: T,
  b: T,
): number {
  return levelRank(a.level) - levelRank(b.level) || a.name.localeCompare(b.name);
}
