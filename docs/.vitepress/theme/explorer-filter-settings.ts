// The Explorer's filter settings: which rows the Services, Framework and Packages lists show. Stored in the
// browser and read synchronously when the lists first render, so a reload never flashes rows the settings hide.
import { ref } from 'vue';
import { rowFact, type SidebarRowNode } from '../../../src/sidebar-rows';

/** Which constructs show: every one, only rows that are not L1, or every row but an L1 an L2 covers. */
export type ConstructsSetting = 'all' | 'l2' | 'l2-or-uncovered-l1';

export interface FilterSettings {
  readonly constructs: ConstructsSetting;
  readonly deprecated: boolean;
  readonly experimental: boolean;
  readonly helperTypes: boolean;
}

export const DEFAULT_FILTER_SETTINGS: FilterSettings = {
  constructs: 'all',
  deprecated: false,
  experimental: true,
  helperTypes: false,
};

/** localStorage key holding the settings as JSON. */
export const FILTER_SETTINGS_KEY = 'cdk-docs-explorer-filter-settings';

const CONSTRUCTS_VALUES: readonly ConstructsSetting[] = ['all', 'l2', 'l2-or-uncovered-l1'];

/**
 * The settings a stored value holds. A missing, wrongly typed or unknown field takes its default; a value that is
 * not a JSON object means every default.
 */
export function parseFilterSettings(raw: string | null | undefined): FilterSettings {
  let value: unknown;
  try {
    value = raw ? JSON.parse(raw) : undefined;
  } catch {
    value = undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return DEFAULT_FILTER_SETTINGS;
  const stored = value as Record<string, unknown>;
  const flag = (key: 'deprecated' | 'experimental' | 'helperTypes'): boolean =>
    typeof stored[key] === 'boolean' ? (stored[key] as boolean) : DEFAULT_FILTER_SETTINGS[key];
  return {
    constructs: CONSTRUCTS_VALUES.includes(stored.constructs as ConstructsSetting)
      ? (stored.constructs as ConstructsSetting)
      : DEFAULT_FILTER_SETTINGS.constructs,
    deprecated: flag('deprecated'),
    experimental: flag('experimental'),
    helperTypes: flag('helperTypes'),
  };
}

/** The settings that differ from their defaults, in menu order. */
export function changedSettings(settings: FilterSettings): (keyof FilterSettings)[] {
  return (['constructs', 'deprecated', 'experimental', 'helperTypes'] as const).filter(
    (key) => settings[key] !== DEFAULT_FILTER_SETTINGS[key],
  );
}

/** Whether the settings keep the rows of one fact key (`src/sidebar-rows.ts`, `rowFact`). */
export function keepsFact(key: string, settings: FilterSettings): boolean {
  const [level, stability, helper] = key;
  if (settings.constructs === 'l2' && (level === 'c' || level === 'l')) return false;
  if (settings.constructs === 'l2-or-uncovered-l1' && level === 'c') return false;
  if (!settings.deprecated && stability === 'd') return false;
  if (!settings.experimental && stability === 'e') return false;
  if (!settings.helperTypes && helper === 'y') return false;
  return true;
}

/** Whether the settings keep a construct or type row, by the kind group it sits in. */
export function keepsRow(node: SidebarRowNode, kindGroup: string | undefined, settings: FilterSettings): boolean {
  return keepsFact(rowFact(node, kindGroup), settings);
}

/** Whether the settings keep every row: nothing to hide, so the lists need not be filtered. */
export function keepsEverything(settings: FilterSettings): boolean {
  return settings.constructs === 'all' && settings.deprecated && settings.experimental && settings.helperTypes;
}

/** The shared settings. SSR-safe default; {@link initFilterSettings} reads the stored value. */
export const filterSettings = ref<FilterSettings>(DEFAULT_FILTER_SETTINGS);

/**
 * Whether the Filter settings menu is open, and whether opening it should move focus into it (the status line's
 * `M hidden by filter settings` does; the button on desktop does not).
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
