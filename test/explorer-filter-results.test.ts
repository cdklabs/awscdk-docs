import {
  filterWords,
  groupNameParts,
  groupWords,
  markWords,
  moreResults,
  rankResults,
  readName,
  ResultGroup,
  ResultRow,
  STRUCTURAL_WORDS,
} from '../docs/.vitepress/theme/explorer-filter-results';

const row = (name: string, extra: Partial<ResultRow> = {}): ResultRow => ({ name, kept: true, fact: 'osn', ...extra });
const group = (name: string, ...rows: ResultRow[]): ResultGroup<ResultRow> => ({ name, rows });
const names = (rows: readonly ResultRow[]) => rows.map((r) => r.name);

describe('filter words and group names', () => {
  test('the text is lowercased and split at spaces', () => {
    expect(filterWords('  S3  Bucket ')).toEqual(['s3', 'bucket']);
  });

  test("a group name drops a leading aws_ or aws- and splits at spaces, '_', '.' and '-'", () => {
    expect(groupNameParts('S3 Express')).toEqual(['s3', 'express']);
    expect(groupNameParts('aws_s3_assets')).toEqual(['s3', 'assets']);
    expect(groupNameParts('interfaces.aws_s3')).toEqual(['s3']);
    expect(groupNameParts('aws_s3.mixins')).toEqual(['s3', 'mixins']);
    expect(groupNameParts('EKS (legacy)')).toEqual(['eks', '(legacy)']);
  });

  test("a word names a group when it is the group's whole name or its first part", () => {
    expect([...groupWords(['s3', 'bucket'], ['S3', 'S3 Express', 'CloudFront'])]).toEqual(['s3']);
    expect([...groupWords(['eks'], ['EKS (legacy)', 'EKS V2'])]).toEqual(['eks']);
    expect([...groupWords(['express'], ['S3 Express'])]).toEqual([]);
  });
});

describe('ranked filter results', () => {
  const services = [
    group('CloudFront', row('S3BucketOrigin'), row('Distribution')),
    group('S3 Express', row('CfnDirectoryBucket'), row('CfnAccessPoint')),
    group('S3', row('BucketBase'), row('Bucket'), row('BucketPolicy'), row('IBucket'), row('CfnBucket'), row('Queue')),
    group('Route 53', row('BucketWebsiteTarget')),
    group('S3 Tables', row('TableBucket', { kept: false }), row('CfnTableBucket')),
  ];

  test('s3 bucket: S3 first with the exact name first, then the services s3 starts, then the rest A to Z', () => {
    const result = rankResults('s3 bucket', services);
    expect(result.groups.map((g) => [g.name, g.rank])).toEqual([
      ['S3', 1],
      ['S3 Express', 2],
      ['S3 Tables', 2],
      ['CloudFront', 4],
      ['Route 53', 4],
    ]);
    // A name word must be in every row's name; the group word need not be.
    expect(names(result.groups[0].rows)).toEqual(['Bucket', 'BucketBase', 'BucketPolicy', 'CfnBucket', 'IBucket']);
    expect(names(result.groups[3].rows)).toEqual(['S3BucketOrigin']);
    // The row the settings hide is counted, not shown.
    expect(names(result.groups[2].rows)).toEqual(['CfnTableBucket']);
    expect([result.shown, result.hidden]).toEqual([9, 1]);
  });

  test('a hidden match gives its filter facts, so Show all knows which settings hide it', () => {
    const result = rankResults('bucket', [
      group('S3', row('Bucket', { fact: 'osn' }), row('BucketProps', { kept: false, fact: 'osy' }), row('CfnBucket', { kept: false, fact: 'csn' })),
      group('S3 Tables', row('TableBucket', { kept: false, fact: 'osy' })),
    ]);
    expect(result.hidden).toBe(3);
    expect([...result.hiddenFacts].sort()).toEqual(['csn', 'osy']);
  });

  test('with group words only, every row of a named group matches; elsewhere a row must hold the words', () => {
    const result = rankResults('eks', [
      group('EKS (legacy)', row('Cluster'), row('Nodegroup')),
      group('EKS V2', row('Cluster')),
      group('IAM', row('EksPodIdentity'), row('Role')),
    ]);
    expect(result.groups.map((g) => [g.name, names(g.rows)])).toEqual([
      ['EKS (legacy)', ['Cluster', 'Nodegroup']],
      ['EKS V2', ['Cluster']],
      ['IAM', ['EksPodIdentity']],
    ]);
  });

  test('healthcheck: a deprecated row sorts after every other row, even as the exact name', () => {
    const result = rankResults('healthcheck', [
      group('Auto Scaling', row('HealthCheck', { deprecated: true }), row('HealthChecks'), row('AdditionalHealthCheck')),
      group('App Runner', row('HealthCheckProtocol')),
    ]);
    expect(result.groups.map((g) => g.name)).toEqual(['Auto Scaling', 'App Runner']);
    expect(result.groups[0].rank).toBe(3);
    expect(names(result.groups[0].rows)).toEqual(['HealthChecks', 'AdditionalHealthCheck', 'HealthCheck']);
  });

  test('a full name tells rows of different owners apart; a name that only starts with the word ranks before the rest', () => {
    const result = rankResults('bucket', [group('S3', row('ObjectCreated.Bucket'), row('Bucket'), row('BucketProps'), row('CfnBucket'))]);
    expect(names(result.groups[0].rows)).toEqual(['Bucket', 'BucketProps', 'CfnBucket', 'ObjectCreated.Bucket']);
  });

  test('a group answers to its aliases as to its name: a Framework module to its module id', () => {
    const testing = { name: 'Testing', aliases: ['assertions'], rows: [row('Template'), row('Match')] };
    const result = rankResults('assertions', [group('Core', row('Stack'), row('AssertionsHelper')), testing]);
    expect(result.groups.map((g) => [g.name, g.rank, names(g.rows)])).toEqual([
      ['Testing', 1, ['Match', 'Template']],
      ['Core', 4, ['AssertionsHelper']],
    ]);
    // With a name word, the alias still names the group and the rows must hold the name word.
    expect(names(rankResults('assertions match', [testing]).groups[0].rows)).toEqual(['Match']);
  });

  test("a Packages module answers to its whole id and its service's name; a structural word alone names none", () => {
    const modules = [
      group('aws_s3', row('Bucket')),
      group('interfaces.aws_s3', row('IBucketRef')),
      group('aws_s3.mixins', row('CfnBucketMixin')),
      group('aws_sqs', row('Queue')),
    ];
    expect(rankResults('aws_s3', modules).groups.map((g) => [g.name, g.rank, names(g.rows)])).toEqual([
      ['aws_s3', 1, ['Bucket']],
    ]);
    expect(rankResults('interfaces.aws_s3', modules).groups.map((g) => g.name)).toEqual(['interfaces.aws_s3']);
    expect(rankResults('s3', modules).groups.map((g) => [g.name, g.rank])).toEqual([
      ['aws_s3', 1],
      ['interfaces.aws_s3', 1],
      ['aws_s3.mixins', 2],
    ]);
    expect([...groupWords(['interfaces', 'mixins'], modules.map((g) => g.name), STRUCTURAL_WORDS)]).toEqual([]);
    // Not even a group whose whole name, or first part, is structural: a bare `mixins` module, or `aws_events`.
    expect([...groupWords(['mixins', 'events'], ['mixins', 'aws_events', 'interfaces.aws_events'], STRUCTURAL_WORDS)])
      .toEqual([]);
    const bare = [group('mixins', row('CfnAgentMixin')), group('aws_s3', row('Bucket'))];
    // `mixins` is a name word there, so the bare module keeps only rows whose names hold it: none here.
    expect(rankResults('mixins', bare, undefined, STRUCTURAL_WORDS).groups).toEqual([]);
  });

  test('a module name reads the same with or without aws- and aws_, in any case', () => {
    expect(['s3', 'aws-s3', 'aws_s3', 'AWS-S3'].map(readName)).toEqual(['s3', 's3', 's3', 's3']);
    expect(readName('aws-codestar-alpha')).toBe('codestar_alpha');
    expect(readName('pipelines')).toBe('pipelines');
  });

  test('aws-s3 names what aws_s3 names in Packages, and the S3 service in Services; rows match as typed', () => {
    const modules = [
      group('aws_s3', row('Bucket'), row('BucketPolicy')),
      group('interfaces.aws_s3', row('IBucketRef')),
      group('aws_s3.mixins', row('CfnBucketMixin')),
      group('aws_s3_assets', row('Asset')),
      group('aws_sqs', row('Queue')),
    ];
    const shape = (text: string) =>
      rankResults(text, modules, undefined, STRUCTURAL_WORDS).groups.map((g) => [g.name, g.rank, names(g.rows)]);
    expect(shape('aws-s3')).toEqual([['aws_s3', 1, ['Bucket', 'BucketPolicy']]]);
    expect(shape('AWS-S3')).toEqual(shape('aws_s3'));
    const sections = [group('S3', row('Bucket')), group('S3 Express', row('CfnDirectoryBucket')), group('SQS', row('Queue'))];
    expect(rankResults('aws-s3', sections).groups.map((g) => [g.name, g.rank])).toEqual([
      ['S3', 1],
      ['S3 Express', 2],
    ]);
    // A row is matched by its name as typed: no row name holds `aws-s3`.
    expect(rankResults('aws-s3', [group('SQS', row('Queue'))]).groups).toEqual([]);
    expect(names(rankResults('aws-s3 policy', modules, undefined, STRUCTURAL_WORDS).groups[0].rows)).toEqual(['BucketPolicy']);
  });

  test('in Packages, aws-mixins names no bare mixins module, and aws-events names aws_events, not a bare events', () => {
    const bare = [
      group('mixins', row('CfnAgentMixin')),
      group('events', row('EventPattern')),
      group('aws_events', row('Rule')),
    ];
    expect(rankResults('aws-mixins', bare, undefined, STRUCTURAL_WORDS).groups).toEqual([]);
    for (const text of ['aws-events', 'aws_events']) {
      expect(rankResults(text, bare, undefined, STRUCTURAL_WORDS).groups.map((g) => [g.name, g.rank])).toEqual([
        ['aws_events', 1],
      ]);
    }
  });

  test('outside Packages a structural word still names its group: `events` is the Events service', () => {
    const result = rankResults('events', [group('Events', row('Rule')), group('S3', row('BucketEvents'))]);
    expect(result.groups.map((g) => [g.name, g.rank, names(g.rows)])).toEqual([
      ['Events', 1, ['Rule']],
      ['S3', 4, ['BucketEvents']],
    ]);
  });

  test('no words means no result; a group with no row shown is left out', () => {
    expect(rankResults(' ', services)).toEqual({ groups: [], shown: 0, hidden: 0, hiddenFacts: new Set() });
    expect(rankResults('zzz', services).groups).toEqual([]);
  });
});

describe('marks and the end line', () => {
  test('matched text is split out for <mark>, overlaps merged, case kept', () => {
    expect(markWords('BucketBase', ['bucket'])).toEqual([
      { text: 'Bucket', mark: true },
      { text: 'Base', mark: false },
    ]);
    expect(markWords('S3 Express', ['s3', 'xp'])).toEqual([
      { text: 'S3', mark: true },
      { text: ' E', mark: false },
      { text: 'xp', mark: true },
      { text: 'ress', mark: false },
    ]);
  });

  test('the end line counts the rows the other view shows that this one does not', () => {
    expect(moreResults(new Set(['/a', '/b']), ['/a', '/c', '/d', '/c'])).toBe(2);
    expect(moreResults(new Set(['/a']), ['/a'])).toBe(0);
  });
});
