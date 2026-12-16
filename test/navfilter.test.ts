import { filterSymbols, matchRank, splitTerms, SymbolEntry, termRank } from '../docs/.vitepress/theme/filterSymbols.js';
import { isOpenWhileFiltering, keepOpenWhileFiltering, toggleFilterCollapsed } from '../docs/.vitepress/theme/sidebar-filter.js';

function sym(name: string, overrides: Partial<SymbolEntry> = {}): SymbolEntry {
  return {
    name,
    kind: 'Class',
    link: `/api/${name.toLowerCase()}`,
    service: 'S3',
    ...overrides,
  };
}

describe('splitTerms', () => {
  test('splits on whitespace into lowercase terms', () => {
    expect(splitTerms('s3 Bucket')).toEqual(['s3', 'bucket']);
  });

  test('collapses repeated and edge whitespace', () => {
    expect(splitTerms('  s3\t  bucket \n')).toEqual(['s3', 'bucket']);
  });

  test('blank queries yield no terms', () => {
    expect(splitTerms('')).toEqual([]);
    expect(splitTerms('   ')).toEqual([]);
  });
});

describe('termRank', () => {
  test('ranks a single term like matchRank', () => {
    expect(termRank('Bucket', 'buck')).toBe(0);
    expect(termRank('CfnBucket', 'bucket')).toBe(1);
    expect(termRank('Subnet', 'ubn')).toBe(2);
    expect(termRank('Bucket', 'queue')).toBeUndefined();
  });

  test('is case-insensitive on both sides', () => {
    expect(termRank('BUCKET', 'bucket')).toBe(0);
    expect(termRank('bucket', 'BUCKET')).toBe(0);
  });
});

describe('matchRank', () => {
  test('prefix match ranks best', () => {
    expect(matchRank('Bucket', 'buck')).toBe(0);
  });

  test('word-boundary match ranks second (camelCase and separators)', () => {
    expect(matchRank('CfnBucket', 'bucket')).toBe(1);
    expect(matchRank('Deployment.Options', 'options')).toBe(1);
    expect(matchRank('event_sources', 'sources')).toBe(1);
  });

  test('plain substring ranks third', () => {
    expect(matchRank('Subnet', 'ubn')).toBe(2);
  });

  test('non-matches return undefined', () => {
    expect(matchRank('Bucket', 'queue')).toBeUndefined();
  });

  test('matching is case-insensitive', () => {
    expect(matchRank('BUCKET', 'bucket')).toBe(0);
    expect(matchRank('bucket', 'BUCKET')).toBe(0);
  });

  test('multiple terms combine with AND over the same name', () => {
    expect(matchRank('aws_s3.Bucket', 's3 bucket')).toBeDefined();
    expect(matchRank('aws_s3.Bucket', 's3 topic')).toBeUndefined();
  });

  test('term order does not affect matching', () => {
    expect(matchRank('aws_s3.Bucket', 'bucket s3'))
      .toBe(matchRank('aws_s3.Bucket', 's3 bucket'));
  });

  test('extra whitespace between terms is ignored', () => {
    expect(matchRank('aws_s3.Bucket', '  s3   bucket '))
      .toBe(matchRank('aws_s3.Bucket', 's3 bucket'));
  });
});

describe('filterSymbols', () => {
  const symbols = [
    sym('CfnBucket'),
    sym('Bucket'),
    sym('BucketPolicy'),
    sym('Queue', { service: 'SQS' }),
    sym('Distribution', { service: 'CloudFront' }),
  ];

  test('empty and blank queries return no results', () => {
    expect(filterSymbols(symbols, '')).toEqual([]);
    expect(filterSymbols(symbols, '   ')).toEqual([]);
  });

  test('ranks prefix matches before word-boundary matches', () => {
    const names = filterSymbols(symbols, 'bucket').map((s) => s.name);
    expect(names).toEqual(['Bucket', 'BucketPolicy', 'CfnBucket']);
  });

  test('excludes non-matching symbols', () => {
    const names = filterSymbols(symbols, 'queue').map((s) => s.name);
    expect(names).toEqual(['Queue']);
  });

  test('respects the result limit', () => {
    const many = Array.from({ length: 30 }, (_, i) => sym(`Bucket${i}`));
    expect(filterSymbols(many, 'bucket').length).toBe(20);
    expect(filterSymbols(many, 'bucket', 5).length).toBe(5);
  });

  test('breaks rank ties by shorter name first', () => {
    const names = filterSymbols([sym('BucketPolicyLong'), sym('Bucket')], 'buck').map((s) => s.name);
    expect(names).toEqual(['Bucket', 'BucketPolicyLong']);
  });

  test('multi-term queries AND across name and service', () => {
    const names = filterSymbols(symbols, 's3 bucket').map((s) => s.name);
    // Every S3 bucket type matches ("s3" via the service, "bucket" via
    // the name); Queue (SQS) and Distribution (CloudFront) do not.
    // Name-prefix matches (Bucket, BucketPolicy) outrank the
    // word-boundary CfnBucket.
    expect(names).toEqual(['Bucket', 'BucketPolicy', 'CfnBucket']);
  });

  test('term order does not change the result set', () => {
    expect(filterSymbols(symbols, 'bucket s3')).toEqual(filterSymbols(symbols, 's3 bucket'));
  });

  test('multi-term matching is case-insensitive with edge whitespace', () => {
    expect(filterSymbols(symbols, '  S3   BUCKET ')).toEqual(filterSymbols(symbols, 's3 bucket'));
  });

  test('a term matching nothing excludes the symbol despite other matches', () => {
    expect(filterSymbols(symbols, 'bucket zzz')).toEqual([]);
  });

  test('ranks the best AND-match first for Enter-to-jump', () => {
    // "s3 bucket": Bucket (name prefix + service) beats CfnBucket
    // (word-boundary + service) — the Enter target is aws_s3.Bucket.
    expect(filterSymbols(symbols, 's3 bucket', 1)[0].name).toBe('Bucket');
  });

  // A cross-service symbol carries both terms in its own name, so it beat the
  // canonical construct on summed name ranks.
  const crossService = [...symbols, sym('S3BucketOrigin', { service: 'CloudFront' })];

  test('a service term does not push the canonical construct below a name-only match', () => {
    expect(filterSymbols(crossService, 's3 bucket', 1)[0].name).toBe('Bucket');
  });

  test('the service qualifier still only reorders, never filters', () => {
    const names = filterSymbols(crossService, 's3 bucket').map((s) => s.name);
    expect(names).toEqual(['Bucket', 'BucketPolicy', 'CfnBucket', 'S3BucketOrigin']);
  });

  test('a service-only match stays below every name match', () => {
    const names = filterSymbols(crossService, 's3').map((s) => s.name);
    expect(names[0]).toBe('S3BucketOrigin');
    // The rest tie as service-only matches, so the shorter-name tie-break orders them.
    expect(names.slice(1)).toEqual(['Bucket', 'CfnBucket', 'BucketPolicy']);
  });

  // Two `Function` symbols match `function` identically; only the module's stability tells them apart.
  const stableAndAlpha = [
    sym('Function', { service: 'Bedrock', link: '/api/bedrock-alpha/function', experimental: true }),
    sym('Function', { service: 'Lambda', link: '/api/aws-lambda/function' }),
    sym('Bucket'),
  ];

  test('a rank tie between a stable and an experimental symbol resolves to the stable one', () => {
    const [first, second] = filterSymbols(stableAndAlpha, 'function');
    expect(first.service).toBe('Lambda');
    expect(second.service).toBe('Bedrock');
    // The Enter quick-route takes the first result, so it lands on the stable module regardless of input order.
    expect(filterSymbols([...stableAndAlpha].reverse(), 'function', 1)[0].service).toBe('Lambda');
  });

  test('stability breaks ties only: it never outranks a better match or the shorter-name rule', () => {
    // A more precise query still reaches the alpha symbol: `bedrock` matches only its service.
    expect(filterSymbols(stableAndAlpha, 'bedrock function', 1)[0].service).toBe('Bedrock');
    // A better name rank beats stability: a word-boundary match on a stable module loses to a prefix match on an
    // alpha one.
    const ranked = filterSymbols([sym('CfnFunction'), sym('Function', { experimental: true })], 'function');
    expect(ranked.map((s) => s.name)).toEqual(['Function', 'CfnFunction']);
    // Stability sits above the shorter-name rule: a longer stable name still precedes a shorter alpha one.
    const tied = filterSymbols([sym('Fn', { experimental: true }), sym('Function')], 'f');
    expect(tied.map((s) => s.name)).toEqual(['Function', 'Fn']);
  });

  test('a query only an experimental symbol matches still returns it', () => {
    const names = filterSymbols(stableAndAlpha, 'bedrock').map((s) => s.name);
    expect(names).toEqual(['Function']);
    expect(filterSymbols(stableAndAlpha, 'bedrock')[0].experimental).toBe(true);
  });
});

describe('filterSymbols construct-level terms', () => {
  const symbols = [
    sym('CfnBucket', { level: 'L1' }),
    sym('Bucket', { level: 'L2' }),
    sym('CfnQueue', { level: 'L1', service: 'SQS' }),
    sym('ApplicationLoadBalancedFargateService', { level: 'L3', service: 'ECS Patterns' }),
    sym('BucketEncryption', { kind: 'Enum' }),
  ];

  test('a bare level term returns only that level', () => {
    // Equal rank among level-only matches, so the documented tie-break applies: shorter name first.
    expect(filterSymbols(symbols, 'l1').map((s) => s.name)).toEqual(['CfnQueue', 'CfnBucket']);
    expect(filterSymbols(symbols, 'l2').map((s) => s.name)).toEqual(['Bucket']);
    expect(filterSymbols(symbols, 'l3').map((s) => s.name))
      .toEqual(['ApplicationLoadBalancedFargateService']);
  });

  test('is case-insensitive', () => {
    expect(filterSymbols(symbols, 'L2').map((s) => s.name)).toEqual(['Bucket']);
  });

  test('combines with a name term by AND', () => {
    expect(filterSymbols(symbols, 'l1 bucket').map((s) => s.name)).toEqual(['CfnBucket']);
    expect(filterSymbols(symbols, 'l2 bucket').map((s) => s.name)).toEqual(['Bucket']);
    expect(filterSymbols(symbols, 'l3 bucket')).toEqual([]);
  });

  test('combines with a service term by AND', () => {
    expect(filterSymbols(symbols, 'l1 sqs').map((s) => s.name)).toEqual(['CfnQueue']);
  });

  test('a symbol with no level never matches a level term', () => {
    expect(filterSymbols(symbols, 'l2 encryption')).toEqual([]);
    expect(filterSymbols([sym('BucketEncryption', { kind: 'Enum' })], 'l1')).toEqual([]);
  });

  test('a level term filters rather than matching a name substring', () => {
    // `Layer1` contains the two characters of an `l1` term; the term still means the level.
    const named = [sym('Layer1', { level: 'L2' })];
    expect(filterSymbols(named, 'l1')).toEqual([]);
    expect(filterSymbols(named, 'l2').map((s) => s.name)).toEqual(['Layer1']);
  });
});

describe('filter-session folds', () => {
  test('a surviving group is open until the reader folds it', () => {
    const none = new Set<string>();
    expect(isOpenWhileFiltering(none, 'aws-s3')).toBe(true);
    const folded = toggleFilterCollapsed(none, 'aws-s3');
    expect(isOpenWhileFiltering(folded, 'aws-s3')).toBe(false);
    // Other groups are untouched.
    expect(isOpenWhileFiltering(folded, 'aws-sqs')).toBe(true);
  });

  test('folding again reopens the group', () => {
    const folded = toggleFilterCollapsed(new Set(), 'aws-s3');
    const reopened = toggleFilterCollapsed(folded, 'aws-s3');
    expect(isOpenWhileFiltering(reopened, 'aws-s3')).toBe(true);
  });

  test('a group kept open stays open when it would start closed, and a choice the reader made wins', () => {
    const kept = keepOpenWhileFiltering(new Set(), 'Topic');
    expect(isOpenWhileFiltering(kept, 'Topic', true)).toBe(true);
    const closed = toggleFilterCollapsed(new Set(), 'Topic');
    expect(isOpenWhileFiltering(keepOpenWhileFiltering(closed, 'Topic'), 'Topic', true)).toBe(false);
  });

  test('a group that starts closed opens on a toggle, and the choice outlives a change of start state', () => {
    expect(isOpenWhileFiltering(new Set(), 'Bucket', true)).toBe(false);
    const opened = toggleFilterCollapsed(new Set(), 'Bucket', true);
    expect(isOpenWhileFiltering(opened, 'Bucket', true)).toBe(true);
    // A narrower query makes the group start open: the reader's choice still holds.
    expect(isOpenWhileFiltering(opened, 'Bucket', false)).toBe(true);
    const closed = toggleFilterCollapsed(opened, 'Bucket', true);
    expect(isOpenWhileFiltering(closed, 'Bucket', false)).toBe(false);
  });

  test('returns a new set and leaves the input alone', () => {
    const before = new Set(['aws-sqs']);
    const after = toggleFilterCollapsed(before, 'aws-s3');
    expect(after).not.toBe(before);
    expect([...before]).toEqual(['aws-sqs']);
    expect([...after].sort()).toEqual(['aws-s3', 'aws-sqs']);
  });
});
