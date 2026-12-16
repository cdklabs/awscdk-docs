import { hasRelatedRows, relatedViewTree } from '../docs/.vitepress/theme/api-sidebar-related.js';
import type { ApiSidebarNode } from '../docs/.vitepress/theme/api-sidebar.js';
import { DEFAULT_FILTER_SETTINGS, type FilterSettings } from '../docs/.vitepress/theme/explorer-filter-rules.js';
import { RELATED_FILES, relatedAsset, relatedFileOf, type RelatedPage, type RelatedRow } from '../src/related-rows.js';

const row = (text: string, extra: Partial<RelatedRow> = {}): RelatedRow => ({ text, link: `/docs/${text}`, ...extra });

// The rows of a queue page: three of its resource, nine in seven other services, ten in its hierarchy.
const QUEUE: RelatedPage = {
  name: 'Queue',
  namespace: 'aws-cdk-lib.aws_sqs',
  same: [row('CfnQueue', { level: 'L1', covered: true }), row('QueueProps'), row('IQueue')],
  works: [
    { text: 'AppConfig', items: [row('SqsDestination', { link: '/docs/appconfig.SqsDestination' })] },
    { text: 'Auto Scaling', items: [row('QueueHook')] },
    { text: 'Events', items: [row('SqsQueue')] },
    {
      text: 'Lambda',
      items: [row('SqsDestination', { link: '/docs/lambda.SqsDestination' }), row('SqsDlq'), row('SqsEventSource')],
    },
    { text: 'S3', items: [row('SqsDestination', { link: '/docs/s3.SqsDestination' })] },
    { text: 'Scheduler', items: [row('SqsSendMessage')] },
    { text: 'SNS', items: [row('SqsSubscription')] },
  ],
  extends: [row('QueueBase', { level: 'L2' }), row('Resource', { level: 'L2' }), row('Construct')],
  implements: [
    row('IResource'), row('IEncryptedResource'), row('IQueue', { link: '/docs/IQueue' }), row('IEnvironmentAware'),
    row('IQueueRef', { stability: 'experimental' }), row('IConstruct'), row('IDependable'),
  ],
};

const settings = (changes: Partial<FilterSettings> = {}): FilterSettings =>
  ({ ...DEFAULT_FILTER_SETTINGS, ...changes });
// The groups under the heading, as `label (count)`, each with its sub-headings or rows.
const outline = (nodes: readonly ApiSidebarNode[]) =>
  (nodes[0].items ?? []).map((group) => [
    `${group.label} (${group.count})`,
    (group.items ?? []).map((item) => (item.items ? `${item.text} (${item.count})` : item.text)),
  ]);
const rowsUnder = (node: ApiSidebarNode): string[] =>
  (node.items ?? []).flatMap((item) => (item.items ? rowsUnder(item) : [item.label ?? item.text]));

describe('the Related view tree', () => {
  test('rows under a service, Extended by and Used as props by read L3, L2, L1, then untagged, A to Z in each', () => {
    const page: RelatedPage = {
      name: 'Bucket',
      namespace: 'aws-cdk-lib.aws_s3',
      works: [{ text: 'S3 Deployment', items: [row('Source'), row('bucketDeployment', { level: 'L2' }), row('CfnX', { level: 'L1' }), row('Assets', { level: 'L3' })] }],
      extendedBy: [row('ZBucket', { level: 'L2' }), row('ABucket', { level: 'L2' }), row('Helper')],
      propsUsers: [row('Plain'), row('CfnUser', { level: 'L1' })],
      extends: [row('Resource', { level: 'L2' }), row('Construct')],
    };
    const view = relatedViewTree(page, settings({ constructs: 'all' }));
    const [works, hierarchy] = view.nodes[0].items!;
    expect(rowsUnder(works)).toEqual(['Assets', 'bucketDeployment', 'CfnX', 'Source']);
    const sub = (text: string) => rowsUnder(hierarchy.items!.find((item) => item.text === text)!);
    expect(sub('Extended by')).toEqual(['ABucket', 'ZBucket', 'Helper']);
    expect(sub('Used as props by')).toEqual(['CfnUser', 'Plain']);
    // Extends keeps its meaning order.
    expect(sub('Extends')).toEqual(['Resource', 'Construct']);
  });

  test('a heading with the name over the namespace holds three groups, each a fold row with its count of types', () => {
    const view = relatedViewTree(QUEUE, settings());
    expect(view.nodes).toHaveLength(1);
    expect(view.nodes[0]).toMatchObject({ text: 'Related to Queue', library: 'aws-cdk-lib.aws_sqs' });
    expect(outline(view.nodes)).toEqual([
      ['Same resource (3)', ['CfnQueue', 'QueueProps', 'IQueue']],
      ['Works with other services (9)', [
        'AppConfig (1)', 'Auto Scaling (1)', 'Events (1)', 'Lambda (3)', 'S3 (1)', 'Scheduler (1)', 'SNS (1)',
      ]],
      ['Type hierarchy (10)', ['Extends (3)', 'Implements (7)']],
    ]);
    for (const group of view.nodes[0].items!) expect(group.typeCount).toBe(true);
    expect(view.shown).toBe(22);
    expect(view.hidden).toBe(0);
  });

  test('fold keys name the group and the sub-heading, not the page', () => {
    const groups = relatedViewTree(QUEUE, settings()).nodes[0].items!;
    expect(groups.map((group) => group.key)).toEqual(['related:same', 'related:works', 'related:hier']);
    expect(groups[1].items!.map((sub) => sub.key)).toContain('related:works:Lambda');
    expect(groups[2].items!.map((sub) => sub.key)).toEqual(['related:hier:Extends', 'related:hier:Implements']);
    expect(groups[1].items!.every((sub) => sub.kindGroup)).toBe(true);
    const other: RelatedPage = { ...QUEUE, name: 'IQueue' };
    expect(relatedViewTree(other, settings()).nodes[0].items!.map((group) => group.key)).toEqual(
      groups.map((group) => group.key),
    );
  });

  test('the first group is named for the relation of its rows, and counts and filters like any group', () => {
    const base = { name: 'AwsLogDriver', namespace: 'aws-cdk-lib.aws_ecs' };
    const parameter = relatedViewTree({ ...base, parameter: [row('AwsLogDriverProps')] }, settings());
    expect(outline(parameter.nodes)).toEqual([['Constructor parameter (1)', ['AwsLogDriverProps']]]);
    expect(parameter.nodes[0].items![0]).toMatchObject({ key: 'related:parameter', typeCount: true });
    expect(parameter.defaults).toEqual(['related:parameter']);
    const implemented = relatedViewTree({ ...base, implementedBy: [row('AlternateTarget')], extends: [row('Resource')] }, settings());
    expect(outline(implemented.nodes)).toEqual([['Implemented by (1)', ['AlternateTarget']], ['Type hierarchy (1)', ['Extends (1)']]]);
    expect(implemented.nodes[0].items![0]).toMatchObject({ key: 'related:implementedby', typeCount: true });
    expect(implemented.defaults).toContain('related:implementedby');
    expect(hasRelatedRows({ ...base, parameter: [row('AwsLogDriverProps')] })).toBe(true);
    expect(hasRelatedRows({ ...base, implementedBy: [row('AlternateTarget')] })).toBe(true);
    expect(relatedViewTree({ ...base, parameter: [row('AwsLogDriverProps')] }, settings(), 'props').shown).toBe(1);
    expect(relatedViewTree({ ...base, parameter: [row('AwsLogDriverProps')] }, settings(), 'zzz').shown).toBe(0);
  });

  test('a type row carries its link, level, stability and coverage', () => {
    const groups = relatedViewTree(QUEUE, settings()).nodes[0].items!;
    expect(groups[0].items![0]).toEqual({ text: 'CfnQueue', link: '/docs/CfnQueue', level: 'L1', covered: true });
    expect(groups[2].items![1].items![4])
      .toEqual({ text: 'IQueueRef', link: '/docs/IQueueRef', stability: 'experimental' });
  });

  test('every group starts open, and sub-headings start open while their group holds at most 12 rows', () => {
    expect(relatedViewTree(QUEUE, settings()).defaults).toEqual([
      'related:same',
      'related:works',
      'related:works:AppConfig', 'related:works:Auto Scaling', 'related:works:Events', 'related:works:Lambda',
      'related:works:S3', 'related:works:Scheduler', 'related:works:SNS',
      'related:hier',
      'related:hier:Extends', 'related:hier:Implements',
    ]);
    const many = (count: number): RelatedPage => ({
      name: 'IBucket',
      namespace: 'aws-cdk-lib.aws_s3',
      works: [
        { text: 'Lambda', items: Array.from({ length: count - 1 }, (_, index) => row(`Source${index}`)) },
        { text: 'SNS', items: [row('Topic')] },
      ],
    });
    expect(relatedViewTree(many(12), settings()).defaults).toEqual([
      'related:works', 'related:works:Lambda', 'related:works:SNS',
    ]);
    expect(relatedViewTree(many(13), settings()).defaults).toEqual(['related:works']);
  });

  test('a base class lists its subclasses under Extended by, after Extends and Implements', () => {
    const base: RelatedPage = {
      name: 'QueueBase',
      namespace: 'aws-cdk-lib.aws_sqs',
      extends: [row('Resource')],
      implements: [row('IQueue')],
      extendedBy: [row('Queue')],
    };
    expect(outline(relatedViewTree(base, settings()).nodes)).toEqual([
      ['Type hierarchy (3)', ['Extends (1)', 'Implements (1)', 'Extended by (1)']],
    ]);
    expect(hasRelatedRows({ name: 'Code', namespace: 'aws-cdk-lib.aws_lambda', extendedBy: [row('S3Code')] }))
      .toBe(true);
  });

  // 1,960 L1s, an L2 covers 10 of them, and 4 are deprecated.
  const CFN: RelatedPage = {
    name: 'CfnResource',
    namespace: 'aws-cdk-lib',
    extends: [row('CfnRefElement')],
    extendedByCount: { lsn: 1946, csn: 10, ldn: 4 },
  };

  test('too many subclasses show as one line with the count the settings keep, and a filter text leaves it out', () => {
    const view = relatedViewTree(CFN, settings());
    expect(outline(view.nodes)).toEqual([['Type hierarchy (1957)', ['Extends (1)', 'Extended by (1956)']]]);
    const extendedBy = view.nodes[0].items![0].items![1];
    expect(extendedBy.items).toEqual([{ text: 'Too many to list (1,956 subclasses)', line: true }]);
    // The line is no row: no link, not counted as shown. The deprecated ones are hidden.
    expect(view.shown).toBe(1);
    expect(view.hidden).toBe(4);
    expect(view.links).toEqual(['/docs/CfnRefElement']);
    // One line is one line for the open rule, so the short sub-headings start open.
    expect(view.defaults).toEqual(['related:hier', 'related:hier:Extends', 'related:hier:Extended by']);
    expect(outline(relatedViewTree(CFN, settings(), 'cfn').nodes)).toEqual([['Type hierarchy (1)', ['Extends (1)']]]);
    expect(hasRelatedRows({ name: 'CfnResource', namespace: 'aws-cdk-lib', extendedByCount: { lsn: 1 } })).toBe(true);
  });

  test('when the settings hide every counted subclass, Extended by is left out and they count as hidden', () => {
    const view = relatedViewTree(CFN, settings({ constructs: 'l2' }));
    expect(outline(view.nodes)).toEqual([['Type hierarchy (1)', ['Extends (1)']]]);
    expect(view.hidden).toBe(1960);
    expect([...view.hiddenFacts].sort()).toEqual(['csn', 'ldn', 'lsn']);
  });

  test('a too-many line is content, so the settings hide all only when it is gone too', () => {
    const only: RelatedPage = { name: 'CfnResource', namespace: 'aws-cdk-lib', extendedByCount: { lsn: 1946, csn: 10, ldn: 4 } };
    const view = relatedViewTree(only, settings());
    expect([view.shown, view.hidden, view.allHidden]).toEqual([0, 4, 0]);
    expect(relatedViewTree(only, settings({ constructs: 'l2' })).allHidden).toBe(1960);
  });

  test('Used as property in comes last in Type hierarchy, in level order, and the settings hide its L1 rows', () => {
    const page: RelatedPage = {
      name: 'BlockPublicAccess',
      namespace: 'aws-cdk-lib.aws_s3',
      propsUsers: [row('Bucket', { level: 'L2' })],
      usedAsProperty: [row('BucketProps'), row('RuleProperty', { level: 'L1' }), row('Deployment', { level: 'L3' })],
    };
    const all = relatedViewTree(page, settings({ constructs: 'all' }));
    expect(outline(all.nodes)).toEqual([['Type hierarchy (4)', ['Used as props by (1)', 'Used as property in (3)']]]);
    expect(rowsUnder(all.nodes[0].items![0].items![1])).toEqual(['Deployment', 'RuleProperty', 'BucketProps']);
    const l2 = relatedViewTree(page, settings({ constructs: 'l2' }));
    expect(outline(l2.nodes)).toEqual([['Type hierarchy (3)', ['Used as props by (1)', 'Used as property in (2)']]]);
    expect([l2.shown, l2.hidden]).toEqual([3, 1]);
    expect(hasRelatedRows({ name: 'X', namespace: 'x', usedAsProperty: [row('Y')] })).toBe(true);
  });

  test('too many types with a property of the type show as one line that counts types', () => {
    const page: RelatedPage = { name: 'CfnTag', namespace: 'aws-cdk-lib', usedAsPropertyCount: { lsn: 2300, osn: 7 } };
    const view = relatedViewTree(page, settings({ constructs: 'all' }));
    expect(outline(view.nodes)).toEqual([['Type hierarchy (2307)', ['Used as property in (2307)']]]);
    expect(view.nodes[0].items![0].items![0].items).toEqual([{ text: 'Too many to list (2,307 types)', line: true }]);
    const l2 = relatedViewTree(page, settings({ constructs: 'l2' }));
    expect([l2.hidden, [...l2.hiddenFacts]]).toEqual([2300, ['lsn']]);
    expect(hasRelatedRows(page)).toBe(true);
  });

  test('a long Extended by list starts every Type hierarchy sub-heading closed, as any group over 12 rows does', () => {
    const base: RelatedPage = {
      name: 'Resource',
      namespace: 'aws-cdk-lib',
      extends: [row('Construct')],
      implements: [row('IResource')],
      extendedBy: Array.from({ length: 11 }, (_, index) => row(`Sub${index}`)),
    };
    expect(relatedViewTree(base, settings()).defaults).toEqual(['related:hier']);
  });

  test('a group and a sub-heading with no row are left out', () => {
    const props: RelatedPage = { name: 'QueueProps', namespace: 'aws-cdk-lib.aws_sqs', propsUsers: [row('Queue')] };
    expect(outline(relatedViewTree(props, settings()).nodes)).toEqual([
      ['Type hierarchy (1)', ['Used as props by (1)']],
    ]);
    const bare: RelatedPage = { name: 'DeadLetterQueue', namespace: 'aws-cdk-lib.aws_sqs' };
    const view = relatedViewTree(bare, settings());
    expect(view.nodes[0]).toMatchObject({ text: 'Related to DeadLetterQueue', items: [] });
    expect(hasRelatedRows(bare)).toBe(false);
    expect(hasRelatedRows(props)).toBe(true);
  });

  test('a filter text keeps the rows whose name holds every word, and counts become matches', () => {
    const view = relatedViewTree(QUEUE, settings(), 'sqs');
    expect(outline(view.nodes)).toEqual([
      ['Works with other services (8)', [
        'AppConfig (1)', 'Events (1)', 'Lambda (3)', 'S3 (1)', 'Scheduler (1)', 'SNS (1)',
      ]],
    ]);
    expect(view.shown).toBe(8);
    // Enter opens the first match in view order.
    expect(view.links[0]).toBe('/docs/appconfig.SqsDestination');
    expect(outline(relatedViewTree(QUEUE, settings(), 'SQS dest').nodes)).toEqual([
      ['Works with other services (3)', ['AppConfig (1)', 'Lambda (1)', 'S3 (1)']],
    ]);
  });

  test('a service sub-heading whose name holds every word keeps all its rows', () => {
    const view = relatedViewTree(QUEUE, settings(), 'lambda');
    expect(outline(view.nodes)).toEqual([['Works with other services (3)', ['Lambda (3)']]]);
    expect(rowsUnder(view.nodes[0])).toEqual(['SqsDestination', 'SqsDlq', 'SqsEventSource']);
  });

  test('the fixed names are not searched', () => {
    for (const text of ['same resource', 'works with', 'hierarchy', 'extends', 'implements', 'related']) {
      expect(relatedViewTree(QUEUE, settings(), text).shown).toBe(0);
    }
    expect(relatedViewTree(QUEUE, settings(), 'zzz').nodes[0].items).toEqual([]);
  });

  test('a text of one character does not filter', () => {
    expect(relatedViewTree(QUEUE, settings(), 's').shown).toBe(22);
    expect(relatedViewTree(QUEUE, settings(), ' q ').shown).toBe(22);
  });

  test('the Constructs, deprecated and experimental settings hide rows and count them; helper types do not', () => {
    const page: RelatedPage = {
      ...QUEUE,
      works: [{ text: 'CloudFront', items: [row('S3Origin', { stability: 'deprecated' }), row('S3BucketOrigin')] }],
    };
    const shownBy = (changes: Partial<FilterSettings>) => {
      const view = relatedViewTree(page, settings(changes));
      return { rows: rowsUnder(view.nodes[0]), shown: view.shown, hidden: view.hidden };
    };
    // Deprecated rows are hidden by default; interfaces and structs show although Show helper types is off.
    expect(shownBy({})).toMatchObject({ shown: 14, hidden: 1 });
    expect(shownBy({}).rows).not.toContain('S3Origin');
    expect(shownBy({}).rows).toEqual(expect.arrayContaining(['QueueProps', 'IQueue', 'IResource']));
    expect(shownBy({ deprecated: true })).toMatchObject({ shown: 15, hidden: 0 });
    expect(shownBy({ helperTypes: true })).toMatchObject({ shown: 14, hidden: 1 });
    expect(shownBy({ experimental: false }).rows).not.toContain('IQueueRef');
    // CfnQueue is an L1 that an L2 covers: both narrower Constructs settings hide it.
    expect(shownBy({ constructs: 'l2' }).rows).not.toContain('CfnQueue');
    expect(shownBy({ constructs: 'l2-or-uncovered-l1' }).rows).not.toContain('CfnQueue');
    expect(shownBy({ constructs: 'all' }).rows).toContain('CfnQueue');
  });

  test('while filtering, hidden counts only the matches the settings hide', () => {
    const page: RelatedPage = {
      name: 'IBucket',
      namespace: 'aws-cdk-lib.aws_s3',
      works: [{ text: 'CloudFront', items: [row('S3Origin', { stability: 'deprecated' }), row('S3BucketOrigin')] }],
      extends: [row('IOld', { stability: 'deprecated' })],
    };
    expect(relatedViewTree(page, settings(), 'origin')).toMatchObject({ shown: 1, hidden: 1 });
    expect(relatedViewTree(page, settings())).toMatchObject({ shown: 1, hidden: 2 });
  });

  test('two rows that share a name under one sub-heading show their namespace and stay distinct rows', () => {
    const page: RelatedPage = {
      name: 'IThing',
      namespace: 'lib.aws_sqs',
      works: [{
        text: 'Lambda',
        items: [
          row('Sink', { link: '/docs/a.Sink', note: 'lib.aws_lambda_a' }),
          row('Sink', { link: '/docs/b.Sink', note: 'lib.aws_lambda_b' }),
        ],
      }],
    };
    const rows = relatedViewTree(page, settings()).nodes[0].items![0].items![0].items!;
    expect(rows).toEqual([
      { text: 'Sink lib.aws_lambda_a', label: 'Sink', note: 'lib.aws_lambda_a', link: '/docs/a.Sink' },
      { text: 'Sink lib.aws_lambda_b', label: 'Sink', note: 'lib.aws_lambda_b', link: '/docs/b.Sink' },
    ]);
  });
});

describe('the address of a page\'s related file', () => {
  test('the file is named by a hash of the page id, one of a fixed number, and carries the build id as a query', () => {
    const file = relatedFileOf('aws-cdk-lib.aws_sqs.Queue');
    expect(Number.isInteger(file) && file >= 0 && file < RELATED_FILES).toBe(true);
    expect(relatedAsset('aws-cdk-lib.aws_sqs.Queue', '4b4b4bd')).toBe(`/api-sidebar/related/${file}.json?v=4b4b4bd`);
    expect(relatedAsset('aws-cdk-lib.aws_sqs.Queue', 'release 1')).toBe(`/api-sidebar/related/${file}.json?v=release%201`);
    // The pages of one module spread over several files.
    const ids = ['Queue', 'IQueue', 'QueueProps', 'CfnQueue', 'DeadLetterQueue'].map((name) => `aws-cdk-lib.aws_sqs.${name}`);
    expect(new Set(ids.map(relatedFileOf)).size).toBeGreaterThan(1);
  });

  test('a build with no id asks for the bare name', () => {
    const file = relatedFileOf('aws-cdk-lib.aws_sqs.Queue');
    expect(relatedAsset('aws-cdk-lib.aws_sqs.Queue')).toBe(`/api-sidebar/related/${file}.json`);
    expect(relatedAsset('aws-cdk-lib.aws_sqs.Queue', '')).toBe(`/api-sidebar/related/${file}.json`);
  });
});
