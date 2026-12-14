// The rules of the Explorer's filter settings: their values, defaults and stored form, and which rows they keep.
// Framework-free, so the list views (api-sidebar.ts) and the tests read them in plain Node.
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

/**
 * The settings `Show all` on the status line leaves: every setting that hides at least one of the given fact keys
 * switched to its showing value (`Show all` constructs, deprecated, experimental or helper types on), the others as
 * they are. A row the settings hide for two reasons turns both on.
 */
export function showAllSettings(settings: FilterSettings, hiddenFacts: Iterable<string>): FilterSettings {
  let { constructs, deprecated, experimental, helperTypes } = settings;
  for (const [level, stability, helper] of hiddenFacts) {
    if ((constructs === 'l2' && (level === 'c' || level === 'l')) || (constructs === 'l2-or-uncovered-l1' && level === 'c')) {
      constructs = 'all';
    }
    if (!deprecated && stability === 'd') deprecated = true;
    if (!experimental && stability === 'e') experimental = true;
    if (!helperTypes && helper === 'y') helperTypes = true;
  }
  return { constructs, deprecated, experimental, helperTypes };
}

/** Whether the settings keep a construct or type row, by the kind group it sits in. */
export function keepsRow(node: SidebarRowNode, kindGroup: string | undefined, settings: FilterSettings): boolean {
  return keepsFact(rowFact(node, kindGroup), settings);
}

