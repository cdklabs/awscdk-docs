import { jest } from '@jest/globals';
import {
  changedSettings,
  DEFAULT_FILTER_SETTINGS,
  FILTER_SETTINGS_KEY,
  FilterSettings,
  keepsFact,
  keepsRow,
  parseFilterSettings,
  showAllSettings,
} from '../docs/.vitepress/theme/explorer-filter-settings';
import { decodeFactCounts, encodeFactCounts, factCounts, rowFact, sumFactCounts } from '../src/sidebar-rows';

describe('stored filter settings', () => {
  test('a missing, malformed or non-object value means every default', () => {
    for (const raw of [null, undefined, '', '{', 'null', '[]', '"all"', '3']) {
      expect(parseFilterSettings(raw)).toEqual(DEFAULT_FILTER_SETTINGS);
    }
  });

  test('the defaults show every construct, experimental rows, and no deprecated rows or helper types', () => {
    expect(DEFAULT_FILTER_SETTINGS).toEqual({ constructs: 'all', deprecated: false, experimental: true, helperTypes: false });
  });

  test('each field is read on its own; a wrongly typed or unknown field takes its default', () => {
    expect(parseFilterSettings('{"constructs":"l2","deprecated":true,"experimental":false,"helperTypes":true}')).toEqual({
      constructs: 'l2',
      deprecated: true,
      experimental: false,
      helperTypes: true,
    });
    expect(parseFilterSettings('{"constructs":"l1","deprecated":"yes","helperTypes":true}')).toEqual({
      ...DEFAULT_FILTER_SETTINGS,
      helperTypes: true,
    });
    expect(parseFilterSettings('{"constructs":"l2-or-uncovered-l1"}').constructs).toBe('l2-or-uncovered-l1');
  });

  test('the changed settings are the ones that differ from their defaults, in menu order', () => {
    expect(changedSettings(DEFAULT_FILTER_SETTINGS)).toEqual([]);
    expect(changedSettings({ ...DEFAULT_FILTER_SETTINGS, deprecated: true, constructs: 'l2' })).toEqual(['constructs', 'deprecated']);
  });
});

describe('which rows the settings keep', () => {
  const all: FilterSettings = { constructs: 'all', deprecated: true, experimental: true, helperTypes: true };

  test('the row facts read the level class, the stability and the helper kind', () => {
    expect(rowFact({ text: 'CfnBucket', kind: 'cfn-resource', level: 'L1', covered: true }, undefined)).toBe('csn');
    expect(rowFact({ text: 'CfnLexicon', kind: 'cfn-resource', level: 'L1' }, undefined)).toBe('lsn');
    expect(rowFact({ text: 'Bucket', kind: 'construct', level: 'L2', stability: 'deprecated' }, undefined)).toBe('odn');
    expect(rowFact({ text: 'BucketProps', kind: 'struct', stability: 'experimental' }, 'Others')).toBe('oey');
    // Only the Others group holds helper types, and a plain class in it is no helper.
    expect(rowFact({ text: 'BucketProps', kind: 'struct' }, 'Events')).toBe('osn');
    expect(rowFact({ text: 'BucketPolicyBase', kind: 'class' }, 'Others')).toBe('osn');
  });

  test('each setting hides only the rows it names', () => {
    const kept = (settings: FilterSettings) =>
      ['csn', 'lsn', 'osn', 'oen', 'odn', 'osy'].filter((key) => keepsFact(key, settings));
    expect(kept(all)).toEqual(['csn', 'lsn', 'osn', 'oen', 'odn', 'osy']);
    expect(kept({ ...all, constructs: 'l2' })).toEqual(['osn', 'oen', 'odn', 'osy']);
    expect(kept({ ...all, constructs: 'l2-or-uncovered-l1' })).toEqual(['lsn', 'osn', 'oen', 'odn', 'osy']);
    expect(kept({ ...all, deprecated: false })).toEqual(['csn', 'lsn', 'osn', 'oen', 'osy']);
    expect(kept({ ...all, experimental: false })).toEqual(['csn', 'lsn', 'osn', 'odn', 'osy']);
    expect(kept({ ...all, helperTypes: false })).toEqual(['csn', 'lsn', 'osn', 'oen', 'odn']);
    expect(keepsRow({ text: 'CfnBucket', kind: 'cfn-resource', level: 'L1', covered: true }, undefined, { ...all, constructs: 'l2' })).toBe(false);
  });

  test('Show all turns on only the settings that hide one of the given rows', () => {
    // Default settings, helper types hidden: only Show helper types turns on; deprecated stays off.
    expect(showAllSettings(DEFAULT_FILTER_SETTINGS, ['osy', 'oey'])).toEqual({ ...DEFAULT_FILTER_SETTINGS, helperTypes: true });
    // Show only L2s with deprecated off: L1 rows and deprecated rows hidden; the others stay as they were.
    const l2: FilterSettings = { constructs: 'l2', deprecated: false, experimental: false, helperTypes: false };
    expect(showAllSettings(l2, ['csn', 'odn'])).toEqual({ constructs: 'all', deprecated: true, experimental: false, helperTypes: false });
    // A row hidden for two reasons turns both on.
    expect(showAllSettings(l2, ['ldn'])).toEqual({ constructs: 'all', deprecated: true, experimental: false, helperTypes: false });
    // An L1 no L2 covers is not what L2s and L1s with no L2 hides.
    const uncovered: FilterSettings = { ...l2, constructs: 'l2-or-uncovered-l1' };
    expect(showAllSettings(uncovered, ['lsn'])).toEqual(uncovered);
    expect(showAllSettings(uncovered, ['csn']).constructs).toBe('all');
    expect(showAllSettings(l2, ['oen'])).toEqual({ ...l2, experimental: true });
    expect(showAllSettings(l2, [])).toEqual(l2);
    // Once applied, the settings keep every row they were given.
    for (const facts of [['csn', 'odn'], ['ldn', 'oey'], ['osy']]) {
      const next = showAllSettings(l2, facts);
      expect(facts.every((fact) => keepsFact(fact, next))).toBe(true);
    }
  });

  test('counts by fact round-trip through the skeleton form and sum to what the settings keep', () => {
    const rows = [
      { leaf: { text: 'CfnBucket', kind: 'cfn-resource', level: 'L1', covered: true }, kindGroup: undefined },
      ...Array.from({ length: 12 }, (_, i) => ({ leaf: { text: `Cfn${i}`, kind: 'cfn-resource', level: 'L1' }, kindGroup: undefined })),
      { leaf: { text: 'Bucket', kind: 'construct', level: 'L2' }, kindGroup: undefined },
    ];
    const encoded = encodeFactCounts(factCounts(rows));
    expect(encoded).toBe('csn1lsn12osn1');
    const counts = decodeFactCounts(encoded);
    expect(sumFactCounts(counts)).toBe(14);
    expect(sumFactCounts(counts, (key) => keepsFact(key, { ...all, constructs: 'l2' }))).toBe(1);
    expect(sumFactCounts(counts, (key) => keepsFact(key, { ...all, constructs: 'l2-or-uncovered-l1' }))).toBe(13);
    expect(decodeFactCounts('')).toEqual({});
  });
});

describe('shared settings state', () => {
  type Module = typeof import('../docs/.vitepress/theme/explorer-filter-settings.js');
  let store: Record<string, string>;
  let failRead: boolean;
  let failWrite: boolean;

  const load = async (): Promise<Module> => import('../docs/.vitepress/theme/explorer-filter-settings.js');

  beforeEach(() => {
    jest.resetModules();
    store = {};
    failRead = false;
    failWrite = false;
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (key: string) => {
          if (failRead) throw new Error('denied');
          return key in store ? store[key] : null;
        },
        setItem: (key: string, value: string) => {
          if (failWrite) throw new Error('denied');
          store[key] = value;
        },
      },
    };
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
  });

  test('the menu opens with or without moving focus inside, and closes', async () => {
    const mod = await load();
    expect(mod.filterSettingsMenu.value).toEqual({ open: false, focusInside: false });
    mod.openFilterSettings(true);
    expect(mod.filterSettingsMenu.value).toEqual({ open: true, focusInside: true });
    mod.openFilterSettings(false);
    expect(mod.filterSettingsMenu.value).toEqual({ open: true, focusInside: false });
    mod.closeFilterSettings();
    expect(mod.filterSettingsMenu.value).toEqual({ open: false, focusInside: false });
  });

  test('init reads the stored settings once', async () => {
    store[FILTER_SETTINGS_KEY] = '{"constructs":"l2","deprecated":true}';
    const mod = await load();
    expect(mod.filterSettings.value).toEqual(DEFAULT_FILTER_SETTINGS);
    mod.initFilterSettings();
    expect(mod.filterSettings.value).toEqual({ ...DEFAULT_FILTER_SETTINGS, constructs: 'l2', deprecated: true });

    store[FILTER_SETTINGS_KEY] = '{"constructs":"all"}';
    mod.initFilterSettings();
    expect(mod.filterSettings.value.constructs).toBe('l2');
  });

  test('storage that cannot be read keeps the defaults', async () => {
    failRead = true;
    const mod = await load();
    mod.initFilterSettings();
    expect(mod.filterSettings.value).toEqual(DEFAULT_FILTER_SETTINGS);
  });

  test('init without a window keeps the defaults and leaves the read for later', async () => {
    const win = (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).window;
    const mod = await load();
    mod.initFilterSettings();
    expect(mod.filterSettings.value).toEqual(DEFAULT_FILTER_SETTINGS);

    (globalThis as Record<string, unknown>).window = win;
    store[FILTER_SETTINGS_KEY] = '{"constructs":"l2"}';
    mod.initFilterSettings();
    expect(mod.filterSettings.value.constructs).toBe('l2');
  });

  test('a change applies at once and is stored for the next load', async () => {
    const next: FilterSettings = { ...DEFAULT_FILTER_SETTINGS, helperTypes: true };
    const mod = await load();
    mod.setFilterSettings(next);
    expect(mod.filterSettings.value).toEqual(next);
    expect(parseFilterSettings(store[FILTER_SETTINGS_KEY])).toEqual(next);
  });

  test('a change still applies when storage cannot be written or there is no window', async () => {
    failWrite = true;
    const mod = await load();
    const l2: FilterSettings = { ...DEFAULT_FILTER_SETTINGS, constructs: 'l2' };
    mod.setFilterSettings(l2);
    expect(mod.filterSettings.value).toEqual(l2);
    expect(store).toEqual({});

    delete (globalThis as Record<string, unknown>).window;
    const deprecated: FilterSettings = { ...DEFAULT_FILTER_SETTINGS, deprecated: true };
    mod.setFilterSettings(deprecated);
    expect(mod.filterSettings.value).toEqual(deprecated);
  });
});
