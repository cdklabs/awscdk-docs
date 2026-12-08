import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { hashedAssetPath } from './hashed-assets.js';
import type { TypeIndex } from '../src/docgen/constructs.js';
import { generateDocs } from '../src/docgen/index.js';
import { relatedTypes, type RelatedFacts } from '../src/docgen/related.js';
import type { RelatedPage, RelatedRow } from '../src/related-rows.js';
import { moduleOf } from '../src/sidebar-rows.js';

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

  const pagesOf = (module: string): Record<string, RelatedPage> =>
    JSON.parse(readFileSync(join(relatedDir, `${module}.json`), 'utf-8'));
  const page = (id: string, module: string): RelatedPage => pagesOf(module)[id];
  // A row as the list shows it: its level badge, then its name.
  const names = (rows: readonly RelatedRow[] = []) =>
    rows.map((row) => (row.level ? `${row.level} ${row.text}` : row.text));
  const services = (related: RelatedPage) =>
    (related.works ?? []).map((service) => [service.text, names(service.items)]);
  const QUEUE_SERVICES = [
    ['AppConfig', ['SqsDestination']],
    ['Auto Scaling', ['QueueHook']],
    ['Events', ['SqsQueue']],
    ['Lambda', ['SqsDestination', 'SqsDlq', 'SqsEventSource']],
    ['S3', ['SqsDestination']],
    ['Scheduler', ['SqsSendMessage']],
    ['SNS', ['SqsSubscription']],
  ];

  test('Queue lists the other types of its resource, the services that work with it, and its hierarchy', () => {
    const queue = page(`${SQS}.Queue`, SQS);
    expect({ name: queue.name, namespace: queue.namespace }).toEqual({ name: 'Queue', namespace: SQS });
    expect(queue.same).toEqual([
      { text: 'CfnQueue', link: link(`${SQS}.CfnQueue`), level: 'L1', covered: true },
      { text: 'QueueProps', link: link(`${SQS}.QueueProps`) },
      { text: 'IQueue', link: link(`${SQS}.IQueue`) },
    ]);
    expect(services(queue)).toEqual(QUEUE_SERVICES);
    // Base classes nearest first, then every interface the class implements.
    expect(names(queue.extends)).toEqual(['L2 QueueBase', 'L2 Resource', 'Construct']);
    expect(names(queue.implements)).toEqual([
      'IResource', 'IEncryptedResource', 'IQueue', 'IEnvironmentAware', 'IQueueRef', 'IConstruct', 'IDependable',
    ]);
    expect(queue.implements!.find((row) => row.text === 'IQueueRef')!.stability).toBe('experimental');
    expect(queue.propsUsers).toBeUndefined();
  });

  test('IQueue lists the class, the L1 and the props, the services Queue lists, and the interfaces it extends', () => {
    const iqueue = page(`${SQS}.IQueue`, SQS);
    expect(names(iqueue.same)).toEqual(['L2 Queue', 'L1 CfnQueue', 'QueueProps']);
    expect(services(iqueue)).toEqual(QUEUE_SERVICES);
    expect(names(iqueue.extends)).toEqual(['IResource', 'IQueueRef']);
    expect(iqueue.implements).toBeUndefined();
  });

  test('QueueProps lists the class, the L1 and the interface, no other service, and the class that takes it', () => {
    const props = page(`${SQS}.QueueProps`, SQS);
    expect(names(props.same)).toEqual(['L2 Queue', 'L1 CfnQueue', 'IQueue']);
    expect(props.works).toBeUndefined();
    expect(props.extends).toBeUndefined();
    expect(names(props.propsUsers)).toEqual(['L2 Queue']);
  });

  test('CfnQueue names Queue as its resource and is not covered by itself', () => {
    expect(names(page(`${SQS}.CfnQueue`, SQS).same)).toEqual(['L2 Queue', 'QueueProps', 'IQueue']);
  });

  test('IBucket has 14 sub-headings A to Z and 35 rows, one of them deprecated', () => {
    const works = page('aws-cdk-lib.aws_s3.IBucket', 'aws-cdk-lib.aws_s3').works!;
    const headings = works.map((service) => service.text);
    expect(headings).toHaveLength(14);
    expect(headings).toEqual([...headings].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase(), 'en')));
    expect(headings).not.toContain('S3');
    const rows = works.flatMap((service) => service.items.map((row) => ({ ...row, service: service.text })));
    expect(rows).toHaveLength(35);
    expect(rows.filter((row) => row.stability === 'deprecated').map((row) => [row.service, row.text]))
      .toEqual([['CloudFront', 'S3Origin']]);
    expect(works.find((service) => service.text === 'Lambda')!.items).toHaveLength(8);
    for (const service of works) {
      const texts = service.items.map((row) => row.text.toLowerCase());
      expect(texts).toEqual([...texts].sort());
    }
  });

  test('IGrantable has no resource and no hierarchy, and 43 sub-headings', () => {
    const grantable = page('aws-cdk-lib.aws_iam.IGrantable', 'aws-cdk-lib.aws_iam');
    expect(grantable.same).toBeUndefined();
    expect(grantable.extends).toBeUndefined();
    expect(grantable.implements).toBeUndefined();
    expect(grantable.propsUsers).toBeUndefined();
    expect(grantable.works).toHaveLength(43);
    expect(grantable.works!.map((service) => service.text)).not.toContain('IAM');
  });

  test('a type with nothing related has its name and namespace and no group', () => {
    expect(page(`${SQS}.DeadLetterQueue`, SQS)).toEqual({ name: 'DeadLetterQueue', namespace: SQS });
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
        ...related.extends ?? [], ...related.implements ?? [], ...related.propsUsers ?? [],
      ];
      expect(rows.map((row) => row.link)).not.toContain(link(id));
      expect((related.works ?? []).map((service) => service.text)).not.toContain('SQS');
    }
  });

  test('a generated row carries a namespace exactly when its name repeats under its sub-heading', () => {
    for (const file of readdirSync(relatedDir)) {
      const pages: Record<string, RelatedPage> = JSON.parse(readFileSync(join(relatedDir, file), 'utf-8'));
      for (const related of Object.values(pages)) {
        for (const service of related.works ?? []) {
          const counts = new Map<string, number>();
          for (const row of service.items) counts.set(row.text, (counts.get(row.text) ?? 0) + 1);
          for (const row of service.items) expect(row.note !== undefined).toBe(counts.get(row.text)! > 1);
        }
      }
    }
  });

  test('each file is named by the module id the sidebar skeleton lists for its pages', () => {
    const skeleton = JSON.parse(readFileSync(hashedAssetPath(join(relatedDir, '..'), 'sidebar'), 'utf-8'));
    const modules = new Set<string>(
      skeleton.flatMap((root: any) => root.items.flatMap((section: any) => section.modules ?? [])),
    );
    const files = readdirSync(relatedDir);
    expect(files).toContain(`${SQS}.json`);
    for (const file of files) {
      const module = file.replace(/\.json$/, '');
      expect(modules.has(module)).toBe(true);
      for (const id of Object.keys(JSON.parse(readFileSync(join(relatedDir, file), 'utf-8')))) {
        expect(moduleOf(id, modules)).toBe(module);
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
    obtainableFrom: new Map(),
    returnedBy: new Map(),
    argumentIn: new Map([
      [THING, OWNERS.map((ownerFqn) => ({ ownerFqn, memberName: 'add', kind: 'method' as const }))],
    ]),
  };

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
