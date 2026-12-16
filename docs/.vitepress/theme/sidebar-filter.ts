/**
 * Shared reactive state between the navbar symbol filter input (NavFilter.vue)
 * and the lazy-loaded API sidebar (ApiSidebar.vue): typing in the filter narrows
 * the sidebar tree in place instead of opening a popup. A module-level ref is
 * enough — both components live in the same client app and there is one input.
 */
import { ref } from 'vue';

/** The current filter query; blank means "not filtering". */
export const sidebarFilterQuery = ref('');

/** Bumped to ask the filter input to empty itself, as the clear button does. */
export const filterClearRequest = ref(0);

/** Empty the filter. The sidebar's view of the query is blank at once; the input follows in the same tick. */
export function requestFilterClear(): void {
  sidebarFilterQuery.value = '';
  filterClearRequest.value += 1;
}

/** Shortest query that filters. One character matches too much to be useful. */
const MIN_FILTER_QUERY_LENGTH = 2;

/**
 * Whether a query is long enough to act on. The single definition of that: a
 * shorter query must behave exactly like an empty one everywhere — no narrowing,
 * no Enter target, no hint — so the publisher, the ranker and the template all
 * ask this rather than each testing a length.
 */
export function isFilterActive(query: string): boolean {
  return query.trim().length >= MIN_FILTER_QUERY_LENGTH;
}

/** The key under which the set holds a group the reader opened during the filter session. */
const OPENED = '\u0001opened';

/**
 * Folds the reader made while the filter is active. A group follows its start state (open, or closed when it holds
 * many matches) until the reader toggles it; then the set holds the key itself for a group they closed or the key
 * with `OPENED` for one they opened, so the choice survives edits to the query. The set is separate from the
 * reader's saved expansion state on purpose: it lives only while the filter is active (the sidebar empties it when
 * the filter ends or the navigation style switches) and is never written to storage, so clearing the filter
 * restores the exact pre-filter tree. Returns a new set so a Vue ref holding it sees the change.
 */
export function toggleFilterCollapsed(collapsed: ReadonlySet<string>, key: string, startsClosed = false): Set<string> {
  const open = isOpenWhileFiltering(collapsed, key, startsClosed);
  const next = new Set(collapsed);
  next.delete(key);
  next.delete(key + OPENED);
  next.add(open ? key : key + OPENED);
  return next;
}

/**
 * The set with a group kept open as if the reader had opened it, unless the reader already chose its state. A fold
 * held open by the current page stays open this way when the reader moves to a page outside it.
 */
export function keepOpenWhileFiltering(collapsed: ReadonlySet<string>, key: string): Set<string> {
  if (collapsed.has(key) || collapsed.has(key + OPENED)) return new Set(collapsed);
  return new Set(collapsed).add(key + OPENED);
}

/** Whether a group shows its children while filtering: the reader's choice, else its start state. */
export function isOpenWhileFiltering(collapsed: ReadonlySet<string>, key: string, startsClosed = false): boolean {
  if (collapsed.has(key)) return false;
  return collapsed.has(key + OPENED) || !startsClosed;
}
