import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { hashedAssetPath } from './hashed-assets.js';
import type { TypeIndex } from '../src/docgen/constructs.js';
import { generateDocs, loadAssembly } from '../src/docgen/index.js';
import { EXTENDED_BY_LIMIT, relatedFacts, relatedTypes, type RelatedFacts } from '../src/docgen/related.js';
import type { SidebarItem } from '../src/docgen/sidebar.js';
import { RELATED_FILES, relatedFileOf, type RelatedPage, type RelatedRow } from '../src/related-rows.js';

const ROOT = resolve(import.meta.dirname, '..');
const SQS = 'aws-cdk-lib.aws_sqs';
const link = (id: string) => `/v2/docs/${id}`;

describe('related types of a page', () => {
  let tmp: string;
  let relatedDir: string;

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'related-types-'));
    const publicDir = join(tmp, 'public');
    generateDocs(
      { modules: ['aws-cdk-lib', 'constructs'] },
      { outDir: join(tmp, 'modules'), publicDir, packageRoot: ROOT, languages: ['ts'] },
    );
    relatedDir = join(publicDir, 'api-sidebar', 'related');
  });

  afterAll(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  const fileOf = (id: string): Record<string, RelatedPage> =>
    JSON.parse(readFileSync(join(relatedDir, `${relatedFileOf(id)}.json`), 'utf-8'));
  const page = (id: string): RelatedPage => fileOf(id)[id];
  // The entries of every page of a module, from all files.
  const pagesOf = (module: string): Record<string, RelatedPage> => {
    const pages: Record<string, RelatedPage> = {};
    for (const file of readdirSync(relatedDir)) {
      for (const [id, related] of Object.entries<RelatedPage>(JSON.parse(readFileSync(join(relatedDir, file), 'utf-8')))) {
        if (id === module || id.startsWith(`${module}.`)) pages[id] = related;
      }
    }
    return pages;
  };
  // A row as the list shows it: its level badge, then its name.
  const names = (rows: readonly RelatedRow[] = []) =>
    rows.map((row) => (row.level ? `${row.level} ${row.text}` : row.text));
  const services = (related: RelatedPage) =>
    (related.works ?? []).map((service): [string, string[]] => [service.text, names(service.items)]);
  // The entries of a list that a test names, in the list's order. A CDK release can add an integration, an interface
  // or a subclass to real data, so a test of real data names long-lived entries and checks their order.
  const known = (list: readonly string[], named: readonly string[]) => list.filter((entry) => named.includes(entry));
  // A to Z as the generator sorts: lowercased by code unit, then the text itself.
  const caseless = (texts: readonly string[]) =>
    [...texts].sort((a, b) => {
      const [x, y] = [a.toLowerCase(), b.toLowerCase()];
      return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
    });
  // Every named service with its named rows, in order, and every sub-heading and its rows A to Z.
  const expectServices = (related: RelatedPage, named: readonly (readonly [string, readonly string[]])[]) => {
    const actual = new Map(services(related));
    expect(known([...actual.keys()], named.map(([text]) => text))).toEqual(named.map(([text]) => text));
    for (const [text, rows] of named) expect(known(actual.get(text)!, rows)).toEqual(rows);
    expect([...actual.keys()]).toEqual(caseless([...actual.keys()]));
    for (const service of related.works ?? []) {
      const texts = service.items.map((row) => row.text.toLowerCase());
      expect(texts).toEqual([...texts].sort());
    }
  };
  const QUEUE_SERVICES: [string, string[]][] = [
    ['AppConfig', ['SqsDestination']],
    ['Auto Scaling', ['QueueHook']],
    ['Events', ['SqsQueue']],
    ['Lambda', ['SqsDestination', 'SqsDlq', 'SqsEventSource']],
    ['S3', ['SqsDestination']],
    ['Scheduler', ['SqsSendMessage']],
    ['SNS', ['SqsSubscription']],
  ];

  test('Queue lists the other types of its resource, the services that work with it, and its hierarchy', () => {
    const queue = page(`${SQS}.Queue`);
    expect({ name: queue.name, namespace: queue.namespace }).toEqual({ name: 'Queue', namespace: SQS });
    expect(queue.same).toEqual([
      { text: 'CfnQueue', link: link(`${SQS}.CfnQueue`), level: 'L1', covered: true },
      { text: 'QueueProps', link: link(`${SQS}.QueueProps`) },
      { text: 'IQueue', link: link(`${SQS}.IQueue`) },
    ]);
    expectServices(queue, QUEUE_SERVICES);
    // Base classes nearest first, then every interface the class implements.
    expect(names(queue.extends)).toEqual(['L2 QueueBase', 'L2 Resource', 'Construct']);
    const IMPLEMENTS = [
      'IResource', 'IEncryptedResource', 'IQueue', 'IEnvironmentAware', 'IQueueRef', 'IConstruct', 'IDependable',
    ];
    expect(known(names(queue.implements), IMPLEMENTS)).toEqual(IMPLEMENTS);
    expect(queue.propsUsers).toBeUndefined();
  });

  test('IQueue lists the class, the L1 and the props, the services Queue lists, and the interfaces it extends', () => {
    const iqueue = page(`${SQS}.IQueue`);
    expect(names(iqueue.same)).toEqual(['L2 Queue', 'L1 CfnQueue', 'QueueProps']);
    // Queue's page also lists the members that take the class itself, so it holds every row IQueue lists.
    const queueServices = new Map(services(page(`${SQS}.Queue`)));
    for (const [text, rows] of services(iqueue)) expect(queueServices.get(text)).toEqual(expect.arrayContaining(rows));
    expectServices(iqueue, QUEUE_SERVICES);
    expect(known(names(iqueue.extends), ['IResource', 'IQueueRef'])).toEqual(['IResource', 'IQueueRef']);
    expect(iqueue.implements).toBeUndefined();
  });

  test('QueueProps lists the class, the L1 and the interface, no other service, and the class that takes it', () => {
    const props = page(`${SQS}.QueueProps`);
    expect(names(props.same)).toEqual(['L2 Queue', 'L1 CfnQueue', 'IQueue']);
    expect(props.works).toBeUndefined();
    expect(props.extends).toBeUndefined();
    expect(names(props.propsUsers)).toEqual(['L2 Queue']);
  });

  test('CfnQueue names Queue as its resource and is not covered by itself', () => {
    expect(names(page(`${SQS}.CfnQueue`).same)).toEqual(['L2 Queue', 'QueueProps', 'IQueue']);
  });

  test('the props of an L1 name the L2 of that L1, and list both', () => {
    expect(names(page(`${SQS}.CfnQueueProps`).same)).toEqual(['L2 Queue', 'L1 CfnQueue', 'QueueProps', 'IQueue']);
  });

  test('a class that is no resource lists the struct its constructor takes, and no same-resource rows', () => {
    const S3 = 'aws-cdk-lib.aws_s3';
    const take = (id: string) => {
      const related = page(id);
      expect(related.same).toBeUndefined();
      expect(related.implementedBy).toBeUndefined();
      return names(related.parameter);
    };
    expect(take(`${S3}.BlockPublicAccess`)).toEqual(['BlockPublicAccessOptions']);
    expect(take(`${S3}.BucketBase`)).toEqual(['ResourceProps']);
    expect(take('aws-cdk-lib.aws_ecs.AwsLogDriver')).toEqual(['AwsLogDriverProps']);
    expect(take('aws-cdk-lib.aws_ecs.AssetEnvironmentFile')).toEqual(['AssetOptions']);
  });

  test('a resource page keeps its same-resource rows and has no constructor parameter group', () => {
    for (const id of [`${SQS}.Queue`, `${SQS}.CfnQueue`, `${SQS}.QueueProps`, `${SQS}.IQueue`]) {
      expect(page(id).parameter).toBeUndefined();
      expect(page(id).implementedBy).toBeUndefined();
    }
    expect(names(page('aws-cdk-lib.aws_ecs.Cluster').same)).toContain('L1 CfnCluster');
    expect(names(page('aws-cdk-lib.aws_ecs.CfnCluster').same)).toContain('L2 Cluster');
  });

  test('an interface of a class that is no resource lists the class, and a struct of it lists no first group', () => {
    const ECS = 'aws-cdk-lib.aws_ecs';
    const iface = page(`${ECS}.IAlternateTarget`);
    expect(names(iface.implementedBy)).toEqual(['AlternateTarget']);
    expect(iface.same).toBeUndefined();
    // `Peer` only hands out `IPeer` values from its statics; it does not implement the interface.
    expect(page('aws-cdk-lib.aws_ec2.Peer')).toBeDefined();
    expect(page('aws-cdk-lib.aws_ec2.IPeer').implementedBy).toBeUndefined();
    const props = page(`${ECS}.AlternateTargetProps`);
    expect(props.same).toBeUndefined();
    expect(props.parameter).toBeUndefined();
    expect(props.implementedBy).toBeUndefined();
    expect(names(props.propsUsers)).toEqual(['AlternateTarget']);
  });

  test('a Cfn class that is no L1 of any resource is no resource page, and its props are not either', () => {
    // `CfnResource` is the base of every L1, and tagged with no resource type.
    const base = page('aws-cdk-lib.CfnResource');
    expect(base.same).toBeUndefined();
    expect(names(base.parameter)).toEqual(['CfnResourceProps']);
    expect(page('aws-cdk-lib.CfnResourceProps').same).toBeUndefined();
  });

  test('an L1 whose resource type has an L1 in another namespace too names the L2 beside it, and stays its L1', () => {
    // `aws_eks_v2` has its own L1s of the resource types `aws_eks` has L1s of, and its L2 pages link the latter.
    const EKS = 'aws-cdk-lib.aws_eks_v2';
    const links = (id: string) => page(id).same!.map((row) => row.link);
    // The L1's own page leaves it out, as every page does its own type.
    expect(names(page(`${EKS}.CfnCluster`).same)).toEqual(['L2 Cluster', 'ClusterProps', 'ICluster']);
    expect(links(`${EKS}.CfnCluster`)).toEqual([
      link(`${EKS}.Cluster`), link(`${EKS}.ClusterProps`), link(`${EKS}.ICluster`),
    ]);
    // Its props list the L1 they belong to, not the other namespace's.
    expect(names(page(`${EKS}.CfnClusterProps`).same)).toEqual([
      'L2 Cluster', 'L1 CfnCluster', 'ClusterProps', 'ICluster',
    ]);
    expect(links(`${EKS}.CfnClusterProps`)).toEqual([
      link(`${EKS}.Cluster`), link(`${EKS}.CfnCluster`), link(`${EKS}.ClusterProps`), link(`${EKS}.ICluster`),
    ]);
    // The L2's page keeps the L1 its facts box links.
    expect(links(`${EKS}.Cluster`)[0]).toBe(link('aws-cdk-lib.aws_eks.CfnCluster'));
  });

  test('IBucket lists its services A to Z without S3, and a row is deprecated exactly when its type is', () => {
    const bucket = page('aws-cdk-lib.aws_s3.IBucket');
    expect(bucket.works!.map((service) => service.text)).not.toContain('S3');
    expectServices(bucket, [
      ['CloudFront', ['S3BucketOrigin', 'S3Origin']],
      ['EC2', ['InitFile', 'InitSource']],
      ['Lambda', ['Code', 'S3Code']],
      ['Route 53', ['BucketWebsiteTarget']],
    ]);
    const types = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib')).types!;
    const rows = bucket.works!.flatMap((service) => service.items);
    for (const row of rows) {
      const fqn = row.link.replace('/v2/docs/', '');
      expect([fqn, row.stability === 'deprecated']).toEqual([fqn, types[fqn].docs?.stability === 'deprecated']);
    }
    expect(rows.find((row) => row.text === 'S3Origin')!.stability).toBe('deprecated');
  });

  test('IGrantable has no resource and no hierarchy, and its services A to Z without IAM', () => {
    const grantable = page('aws-cdk-lib.aws_iam.IGrantable');
    expect(grantable.same).toBeUndefined();
    expect(grantable.extends).toBeUndefined();
    expect(grantable.implements).toBeUndefined();
    expect(grantable.propsUsers).toBeUndefined();
    const headings = grantable.works!.map((service) => service.text);
    expect(headings).toEqual(caseless(headings));
    expect(new Set(headings).size).toBe(headings.length);
    const NAMED = ['DynamoDB', 'KMS', 'Lambda', 'S3', 'SNS', 'SQS'];
    expect(known(headings, NAMED)).toEqual(NAMED);
    expect(headings).not.toContain('IAM');
    // A Framework module nested under the library is a sub-heading of its own, not the library's.
    expect(headings).toContain('aws-cdk-lib.pipelines');
    expect(headings).not.toContain('aws-cdk-lib');
  });

  test('Code lists its direct subclasses A to Z, and a class with none has no such group', () => {
    const LAMBDA = 'aws-cdk-lib.aws_lambda';
    const subclasses = names(page(`${LAMBDA}.Code`).extendedBy);
    const NAMED = [
      'AssetCode', 'AssetImageCode', 'CfnParametersCode', 'EcrImageCode', 'InlineCode', 'S3Code', 'S3CodeV2',
    ];
    expect(known(subclasses, NAMED)).toEqual(NAMED);
    expect(subclasses).toEqual(caseless(subclasses));
    for (const none of [page(`${LAMBDA}.S3Code`), page(`${SQS}.Queue`)]) {
      expect(none.extendedBy).toBeUndefined();
      expect(none.extendedByCount).toBeUndefined();
    }
  });

  test('Resource lists only its direct subclasses, A to Z across namespaces', () => {
    const rows = page('aws-cdk-lib.Resource').extendedBy!;
    // `Queue` extends `QueueBase`, so it is a row of that page, not of `Resource`.
    expect(rows.map((row) => row.link)).toContain(link(`${SQS}.QueueBase`));
    expect(rows.map((row) => row.link)).not.toContain(link(`${SQS}.Queue`));
    // The index is FQN-sorted, so a name order differs from it only when the rows span namespaces.
    const texts = rows.map((row) => row.text);
    expect(texts).toEqual(caseless(texts));
    expect(texts).not.toEqual(rows.map((row) => row.link).sort().map((l) => l.split('.').pop()));
  });

  test('a class with more direct subclasses than the limit gets their count and no rows', () => {
    const cfn = page('aws-cdk-lib.CfnResource');
    expect(cfn.extendedBy).toBeUndefined();
    // Counted by filter fact: every subclass of `CfnResource` is an L1, in one of the two L1 classes.
    const counts = cfn.extendedByCount!;
    expect(Object.values(counts).reduce((sum, n) => sum + n, 0)).toBeGreaterThan(EXTENDED_BY_LIMIT);
    expect(Object.keys(counts).every((fact) => /^[cl][sed]n$/.test(fact))).toBe(true);
  });

  test('a type with nothing related has its name and namespace and no group', () => {
    expect(page(`${SQS}.QueueAttributes`)).toEqual({ name: 'QueueAttributes', namespace: SQS });
  });

  test('a type lists the types with a property of it, of its own service too, in a list or not', () => {
    const S3 = 'aws-cdk-lib.aws_s3';
    // `BucketProps.blockPublicAccess` is a `BlockPublicAccess`, `blockedEncryptionTypes` a list of the other.
    for (const id of [`${S3}.BlockPublicAccess`, `${S3}.BlockedEncryptionType`]) {
      expect(names(page(id).usedAsProperty)).toContain('BucketProps');
    }
    expect(names(page(`${SQS}.DeadLetterQueue`).usedAsProperty)).toContain('QueueProps');
    // `IResolvable` is accepted beside nearly every L1 value, so it lists none.
    const resolvable = page('aws-cdk-lib.IResolvable');
    expect([resolvable.usedAsProperty, resolvable.usedAsPropertyCount]).toEqual([undefined, undefined]);
  });

  test('an enum page and a module overview have no entry', () => {
    const pages = pagesOf(SQS);
    expect(pages[`${SQS}.QueueEncryption`]).toBeUndefined();
    expect(pages[SQS]).toBeUndefined();
  });

  test('no page lists itself, and no service sub-heading is the page\'s own service', () => {
    const pages = pagesOf(SQS);
    for (const [id, related] of Object.entries(pages)) {
      const rows = [
        ...related.same ?? [], ...(related.works ?? []).flatMap((service) => service.items),
        ...related.extends ?? [], ...related.implements ?? [], ...related.extendedBy ?? [],
        ...related.propsUsers ?? [], ...related.usedAsProperty ?? [],
      ];
      expect(rows.map((row) => row.link)).not.toContain(link(id));
      expect((related.works ?? []).map((service) => service.text)).not.toContain('SQS');
    }
  });

  test('a generated row carries a namespace exactly when its name repeats under its sub-heading', () => {
    for (const file of readdirSync(relatedDir)) {
      const pages: Record<string, RelatedPage> = JSON.parse(readFileSync(join(relatedDir, file), 'utf-8'));
      for (const related of Object.values(pages)) {
        for (const items of [
          ...(related.works ?? []).map((service) => service.items), related.extendedBy ?? [], related.usedAsProperty ?? [],
        ]) {
          const counts = new Map<string, number>();
          for (const row of items) counts.set(row.text, (counts.get(row.text) ?? 0) + 1);
          for (const row of items) expect(row.note !== undefined).toBe(counts.get(row.text)! > 1);
        }
      }
    }
  });

  test('each page sits in the file its page id names, out of a fixed number of files', () => {
    const skeleton = JSON.parse(readFileSync(hashedAssetPath(join(relatedDir, '..'), 'sidebar'), 'utf-8'));
    const files = readdirSync(relatedDir);
    expect(files.length).toBeLessThanOrEqual(RELATED_FILES);
    expect(files).toContain(`${relatedFileOf(`${SQS}.Queue`)}.json`);
    for (const file of files) {
      for (const id of Object.keys(JSON.parse(readFileSync(join(relatedDir, file), 'utf-8')))) {
        expect(file).toBe(`${relatedFileOf(id)}.json`);
      }
    }
    // The skeleton, which every reader loads, does not name the files.
    expect(JSON.stringify(skeleton)).not.toContain('related/');
  });
});

describe('related types on a small corpus', () => {
  const type = (kind: 'class' | 'interface', fqn: string) => {
    const parts = fqn.split('.');
    return { kind, assembly: parts[0], fqn, name: parts[parts.length - 1], namespace: parts.slice(1, -1).join('.') };
  };
  const THING = 'lib.aws_sqs.IThing';
  const OWNERS = ['lib.aws_lambda_a.Sink', 'lib.aws_lambda_b.Sink', 'lib.aws_lambda_a.Other'];
  const index = new Map(
    [type('interface', THING), ...OWNERS.map((fqn) => type('class', fqn))].map((entry) => [entry.fqn, { type: entry }]),
  ) as unknown as TypeIndex;
  const facts = new Map<string, RelatedFacts>([
    [`/docs/${THING}`, { section: 'SQS' }],
    ...OWNERS.map((fqn): [string, RelatedFacts] => [`/docs/${fqn}`, { section: 'Lambda' }]),
  ]);
  const usage = {
    propsUsers: new Map(),
    propertyIn: new Map(),
    obtainableFrom: new Map(),
    returnedBy: new Map(),
    argumentIn: new Map([
      [THING, OWNERS.map((ownerFqn) => ({ ownerFqn, memberName: 'add', kind: 'method' as const }))],
    ]),
  };

  test('a module nested under a Framework library is a section of its own', () => {
    const row = (name: string): SidebarItem => ({ text: name, link: `/docs/${name}`, kind: 'class' });
    const sidebar: SidebarItem[] = [{
      text: 'Framework',
      section: true,
      items: [{
        text: 'lib',
        label: 'Library',
        modules: ['lib', 'lib.pipelines'],
        items: [
          { text: 'Constructs', kindGroup: true, items: [row('lib.Stack')] },
          { text: 'lib.pipelines', modules: ['lib.pipelines'], items: [{ text: 'Constructs', items: [row('lib.pipelines.Pipe')] }] },
        ],
      }],
    }];
    const sections = relatedFacts(sidebar);
    expect(sections.get('/docs/lib.Stack')!.section).toBe('Library');
    expect(sections.get('/docs/lib.pipelines.Pipe')!.section).toBe('lib.pipelines');
    // So a core type lists the nested module's owner, under that module's name.
    const nested = new Map(
      [type('class', 'lib.Stack'), type('class', 'lib.pipelines.Pipe')].map((entry) => [entry.fqn, { type: entry }]),
    ) as unknown as TypeIndex;
    const uses = {
      propsUsers: new Map(),
      propertyIn: new Map(),
      obtainableFrom: new Map(),
      returnedBy: new Map(),
      argumentIn: new Map([['lib.Stack', [{ ownerFqn: 'lib.pipelines.Pipe', memberName: 'add', kind: 'method' as const }]]]),
    };
    const related = relatedTypes('lib.Stack', { index: nested, usage: uses, facts: sections, linkFor: (fqn) => `/docs/${fqn}` });
    expect(related!.works).toEqual([{ text: 'lib.pipelines', items: [{ text: 'Pipe', link: '/docs/lib.pipelines.Pipe' }] }]);
  });

  // The related types of an L1 `CfnThing` of `AWS::X::Thing` beside a class `Thing` with the given jsii tags.
  const besideNamesake = (tags: Record<string, string>) => {
    const tagged = (fqn: string, custom: Record<string, string>) => ({ ...type('class', fqn), docs: { custom } });
    const l1 = tagged('lib.aws_x.CfnThing', { cloudformationResource: 'AWS::X::Thing' });
    const pair = [l1, tagged('lib.aws_x.Thing', tags)];
    const none = { propsUsers: new Map(), propertyIn: new Map(), obtainableFrom: new Map(), returnedBy: new Map(), argumentIn: new Map() };
    return relatedTypes(l1.fqn, {
      index: new Map(pair.map((entry) => [entry.fqn, { type: entry }])) as unknown as TypeIndex,
      usage: none,
      facts: new Map<string, RelatedFacts>(pair.map((entry) => [`/docs/${entry.fqn}`, { section: 'X' }])),
      linkFor: (fqn) => `/docs/${fqn}`,
    });
  };

  test('a Cfn class whose namesake wraps another resource type is its own resource', () => {
    const related = besideNamesake({ resource: 'AWS::X::Other' });
    expect(related).toEqual({ name: 'CfnThing', namespace: 'lib.aws_x' });
  });

  test('a Cfn class names a namesake that wraps its resource type, or carries that type itself', () => {
    const thing = [{ text: 'Thing', link: '/docs/lib.aws_x.Thing' }];
    expect(besideNamesake({ resource: 'AWS::X::Thing' })!.same).toEqual(thing);
    expect(besideNamesake({ cloudformationResource: 'AWS::X::Thing' })!.same).toEqual(thing);
  });

  test('a row carries the stability its sidebar entry has, and a stable row none', () => {
    const sidebar: SidebarItem[] = [{
      text: 'Services',
      section: true,
      items: [
        { text: 'SQS', items: [{ text: 'IThing', link: `/docs/${THING}`, kind: 'interface' }] },
        {
          text: 'Lambda',
          items: OWNERS.map((fqn, i): SidebarItem => ({
            text: fqn, link: `/docs/${fqn}`, kind: 'class', ...(i === 0 ? { stability: 'experimental' as const } : {}),
          })),
        },
      ],
    }];
    const related = relatedTypes(THING, { index, usage, facts: relatedFacts(sidebar), linkFor: (fqn) => `/docs/${fqn}` });
    expect(related!.works![0].items.map((row) => [row.link, row.stability])).toEqual([
      ['/docs/lib.aws_lambda_a.Other', undefined],
      ['/docs/lib.aws_lambda_a.Sink', 'experimental'],
      ['/docs/lib.aws_lambda_b.Sink', undefined],
    ]);
  });

  test('a name that repeats under one sub-heading carries its namespace, and no other row does', () => {
    const related = relatedTypes(THING, { index, usage, facts, linkFor: (fqn) => `/docs/${fqn}` });
    expect(related!.works).toEqual([{
      text: 'Lambda',
      items: [
        { text: 'Other', link: '/docs/lib.aws_lambda_a.Other' },
        { text: 'Sink', link: '/docs/lib.aws_lambda_a.Sink', note: 'lib.aws_lambda_a' },
        { text: 'Sink', link: '/docs/lib.aws_lambda_b.Sink', note: 'lib.aws_lambda_b' },
      ],
    }]);
  });
});
