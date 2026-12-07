// The Explorer filter's history: the filters a reader acted on, newest first, recalled in the box with Up and Down.
// The list rules and the Up and Down steps are pure functions; the storage wrapper keeps the list in the browser and
// falls back to memory for the page when storage cannot be used.
import { isFilterActive } from './sidebar-filter';

/** localStorage key holding the history as a JSON array of strings, newest first. */
export const FILTER_HISTORY_KEY = 'cdk-docs-explorer-filter-history';

/** Most entries kept. Up reaches any of them in a few presses. */
export const FILTER_HISTORY_SIZE = 20;

function sameText(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * The stored history as a clean list. A missing value, text that is not JSON, a value that is not an array and items
 * that are not strings give no entries; only active filters count, trimmed, without repeats, at most
 * {@link FILTER_HISTORY_SIZE}.
 */
export function parseFilterHistory(raw: string | null | undefined): string[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const entries: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !isFilterActive(item)) continue;
    const text = item.trim();
    if (entries.some((entry) => sameText(entry, text))) continue;
    entries.push(text);
    if (entries.length === FILTER_HISTORY_SIZE) break;
  }
  return entries;
}

/**
 * The history with `text` added as the newest entry. The text is trimmed; one that is not an active filter leaves the
 * list as it is. An entry with the same letters (case ignored) is removed first, so the newest spelling is kept; the
 * oldest entry goes once the list is full.
 */
export function addToHistory(history: readonly string[], text: string): string[] {
  if (!isFilterActive(text)) return [...history];
  const entry = text.trim();
  return [entry, ...history.filter((old) => !sameText(old, entry))].slice(0, FILTER_HISTORY_SIZE);
}

/**
 * Where Up and Down are in the history: the entries being walked, the one shown, and the reader's own text from before
 * the first Up. Undefined while the box shows the reader's own text.
 */
export interface HistoryNav {
  readonly entries: readonly string[];
  readonly index: number;
  readonly draft: string;
}

/** What a step shows: the box text, the new position, and what to announce. */
export interface HistoryStep {
  readonly text: string;
  readonly nav: HistoryNav | undefined;
  readonly announcement: string;
}

/** The text a screen reader hears when the reader's own text returns. */
export const BACK_TO_DRAFT = 'Back to your text';

/**
 * One press of Up or Down. Up from the reader's own text keeps it as the draft and shows the newest entry, skipping an
 * entry equal to the draft so the same text never shows twice in a row; Up at the oldest and Down on the reader's own
 * text change nothing; Down from the newest brings the draft back. Undefined means the press changes nothing.
 */
export function stepHistory(
  history: readonly string[],
  nav: HistoryNav | undefined,
  liveText: string,
  direction: 'up' | 'down',
): HistoryStep | undefined {
  if (!nav) {
    if (direction === 'down') return undefined;
    const entries = history.length > 0 && sameText(history[0], liveText.trim()) ? history.slice(1) : history;
    if (entries.length === 0) return undefined;
    return show({ entries, index: 0, draft: liveText });
  }
  if (direction === 'up') {
    return nav.index + 1 < nav.entries.length ? show({ ...nav, index: nav.index + 1 }) : undefined;
  }
  if (nav.index === 0) {
    return { text: nav.draft, nav: undefined, announcement: BACK_TO_DRAFT };
  }
  return show({ ...nav, index: nav.index - 1 });
}

function show(nav: HistoryNav): HistoryStep {
  const text = nav.entries[nav.index];
  return { text, nav, announcement: `${text}, ${nav.index + 1} of ${nav.entries.length}` };
}

/** The storage a history store reads and writes; `window.localStorage` in the browser. */
export interface HistoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** A history kept in storage, or in memory once storage cannot be read or written. */
export interface FilterHistoryStore {
  /** The current entries, read again from storage so another tab's additions are seen. */
  read(): string[];
  /** Add an acted-on filter and save at once. Returns the new list. */
  record(text: string): string[];
}

export function createFilterHistoryStore(storage: () => HistoryStorage | undefined): FilterHistoryStore {
  let memory: string[] = [];
  let memoryOnly = false;

  function read(): string[] {
    if (memoryOnly) return [...memory];
    try {
      const store = storage();
      if (!store) {
        memoryOnly = true;
        return [...memory];
      }
      memory = parseFilterHistory(store.getItem(FILTER_HISTORY_KEY));
    } catch {
      memoryOnly = true;
    }
    return [...memory];
  }

  function record(text: string): string[] {
    const next = addToHistory(read(), text);
    memory = next;
    if (!memoryOnly) {
      try {
        storage()?.setItem(FILTER_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Storage full or blocked: keep the history in memory for the rest of the page.
        memoryOnly = true;
      }
    }
    return [...next];
  }

  return { read, record };
}

/** The site's filter history, in the browser's localStorage. */
export const filterHistory = createFilterHistoryStore(() =>
  typeof window === 'undefined' ? undefined : window.localStorage,
);
