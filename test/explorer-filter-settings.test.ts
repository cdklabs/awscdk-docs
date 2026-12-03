import {
  changedSettings,
  DEFAULT_FILTER_SETTINGS,
  FilterSettings,
  keepsEverything,
  keepsFact,
  keepsRow,
  parseFilterSettings,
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
    expect(keepsEverything(all)).toBe(true);
    expect(keepsEverything(DEFAULT_FILTER_SETTINGS)).toBe(false);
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
