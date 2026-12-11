// The Explorer's filter settings: which rows the Services, Framework and Packages lists show. Stored in the
// browser and read synchronously when the lists first render, so a reload never flashes rows the settings hide.
// The rules themselves live in explorer-filter-rules.ts.
import { nextTick, ref } from 'vue';
import {
  DEFAULT_FILTER_SETTINGS,
  FILTER_SETTINGS_KEY,
  type FilterSettings,
  parseFilterSettings,
  showAllSettings,
} from './explorer-filter-rules';

export * from './explorer-filter-rules';

/**
 * What the list view's filter shows, for the status line under the filter box: the rows shown, the matches the
 * settings hide and their filter facts (which settings `Show all` turns on), the rows Packages adds (the end line),
 * and whether every chunk the filter needs is in (or failed), so the counts are final. Undefined while no list view
 * is filtering.
 */
export const filterResultStatus = ref<
  { shown: number; hidden: number; hiddenFacts: ReadonlySet<string>; more: number; settled: boolean } | undefined
>(undefined);

/** The shared settings. SSR-safe default; {@link initFilterSettings} reads the stored value. */
export const filterSettings = ref<FilterSettings>(DEFAULT_FILTER_SETTINGS);

/**
 * Whether the Filter settings menu is open, and whether opening it should move focus into it (the status line's
 * `M hidden by settings` does; the button on desktop does not).
 */
export const filterSettingsMenu = ref<{ open: boolean; focusInside: boolean }>({ open: false, focusInside: false });

export function openFilterSettings(focusInside: boolean): void {
  filterSettingsMenu.value = { open: true, focusInside };
}

export function closeFilterSettings(): void {
  filterSettingsMenu.value = { open: false, focusInside: false };
}

let initialized = false;

/** Read the stored settings. Client-only, idempotent; storage that cannot be read means the defaults. */
export function initFilterSettings(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  try {
    filterSettings.value = parseFilterSettings(window.localStorage.getItem(FILTER_SETTINGS_KEY));
  } catch {
    // Storage unavailable: keep the defaults for this session.
  }
}

/**
 * `Show all` on the status line: switch on every setting that hides one of the given rows (by filter fact), and
 * leave the others. Applies and persists like a change in the menu. The pressed button goes with the hidden rows,
 * so focus goes to the Filter settings button, as it does when the menu brings them in.
 */
export function showAllHidden(hiddenFacts: Iterable<string>, event?: Event): void {
  const from = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  setFilterSettings(showAllSettings(filterSettings.value, hiddenFacts));
  if (!from) return;
  void nextTick(() => {
    if (from.isConnected) return;
    const scope = from.ownerDocument.querySelector('.VPSidebar') ?? from.ownerDocument;
    scope.querySelector<HTMLElement>('.filter-settings-button')?.focus();
  });
}

/** Change the settings; applies at once and persists. */
export function setFilterSettings(next: FilterSettings): void {
  filterSettings.value = next;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FILTER_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: the settings still apply for this session.
  }
}
