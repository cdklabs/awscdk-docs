import {
  activeAncestorKeys,
  apiSidebarAsset,
  chunkAsset,
  chunkForPath,
  chunkNames,
  filterSidebarTree,
  groupKey,
  isActiveLink,
  isUnloadedChunk,
  loadedGroupKeys,
  moduleRowText,
  normalizePath,
  preOpenedRootKeys,
  retainedGroupKeys,
  locateOutsideView,
  serviceForPath,
  serviceNodes,
  servicesViewTree,
  withFilterSettings,
  serviceViewItems,
  unloadedChunkForKey,
  withChunk,
  withChunks,
  type ApiSidebarNode,
} from '../docs/.vitepress/theme/api-sidebar.js';
import { DEFAULT_FILTER_SETTINGS } from '../docs/.vitepress/theme/explorer-filter-rules.js';
import { splitTerms, termRank } from '../docs/.vitepress/theme/filterSymbols.js';
import { constructCount, serviceRows } from '../src/sidebar-rows.js';

describe('preOpenedRootKeys', () => {
  const leaf = (text: string): ApiSidebarNode => ({ text, link: `/${text}` });

  test('collects root groups the tree marks pre-opened', () => {
    const tree: ApiSidebarNode[] = [
      { text: 'Framework', collapsed: false, items: [leaf('Core')] },
      { text: 'Services', collapsed: false, items: [leaf('S3')] },
    ];
    expect(preOpenedRootKeys(tree)).toEqual(new Set(['Framework', 'Services']));
  });

  test('collapsed and unmarked root groups stay closed', () => {
    const tree: ApiSidebarNode[] = [
      { text: 'Closed', collapsed: true, items: [leaf('A')] },
      { text: 'Unmarked', items: [leaf('B')] },
    ];
    expect(preOpenedRootKeys(tree).size).toBe(0);
  });

  test('is root-only: nested pre-opened groups are not collected', () => {
    const tree: ApiSidebarNode[] = [
      {
        text: 'Framework',
        collapsed: false,
        items: [{ text: 'Constructs', collapsed: false, items: [leaf('App')] }],
      },
    ];
    expect(preOpenedRootKeys(tree)).toEqual(new Set(['Framework']));
  });

  test('ignores leaves regardless of their collapsed flag', () => {
    const tree: ApiSidebarNode[] = [{ text: 'Lone', collapsed: false }];
    expect(preOpenedRootKeys(tree).size).toBe(0);
  });
});

describe('normalizePath', () => {
  test('strips the site base, leading slash, .html, and trailing slash', () => {
    expect(normalizePath('/cdk-docs/api/modules/ts/aws-cdk-lib/aws-s3/Bucket.html', '/cdk-docs/'))
      .toBe('api/modules/ts/aws-cdk-lib/aws-s3/Bucket');
    expect(normalizePath('/cdk-docs/api/', '/cdk-docs/')).toBe('api');
    expect(normalizePath('/cdk-docs/', '/cdk-docs/')).toBe('');
  });

  test('normalizes a clean site-absolute link (base defaults to /)', () => {
    expect(normalizePath('/api/modules/ts/aws-cdk-lib/aws-s3/Bucket'))
      .toBe('api/modules/ts/aws-cdk-lib/aws-s3/Bucket');
  });

  test('drops a trailing /index', () => {
    expect(normalizePath('/api/modules/ts/aws-cdk-lib/index', '/')).toBe('api/modules/ts/aws-cdk-lib');
  });

  test('a base without a trailing slash is still stripped', () => {
    expect(normalizePath('/cdk-docs/api/x.html', '/cdk-docs')).toBe('api/x');
  });
});

describe('apiSidebarAsset', () => {
  test('points at the single canonical skeleton asset', () => {
    // There is ONE skeleton asset, not one per language: the sidebar always
    // fetches it, and the display language only flips node labels in place
    // (displayLabel below).
    expect(apiSidebarAsset('sidebar.0a1b2c3d.js')).toBe('/api-sidebar/sidebar.0a1b2c3d.js');
  });

  test('resolves to nothing when the build supplied no filename', () => {
    expect(apiSidebarAsset('')).toBe('');
  });

  test('chunk files sit beside the skeleton', () => {
    expect(chunkAsset('s3.0a1b2c3d.js')).toBe('/api-sidebar/chunks/s3.0a1b2c3d.js');
  });
});

describe('per-section chunks', () => {
  const leaf = (text: string, link: string): ApiSidebarNode => ({ text, link });
  const s3Items: ApiSidebarNode[] = [
    { text: 'Bucket', items: [leaf('Bucket', '/v2/docs/aws-cdk-lib.aws_s3.Bucket')] },
  ];
  const skeleton: ApiSidebarNode[] = [
    {
      text: 'Framework',
      section: true,
      collapsed: false,
      items: [{ text: 'aws-cdk-lib', collapsed: true, modules: ['aws-cdk-lib'], chunk: 'aws-cdk-lib' }],
    },
    {
      text: 'Services',
      section: true,
      collapsed: false,
      items: [
        { text: 'S3', collapsed: true, modules: ['aws-cdk-lib.aws_s3', 'aws-cdk-lib.aws_s3_deployment'], chunk: 's3' },
        { text: 'SNS', collapsed: true, modules: ['aws-cdk-lib.aws_sns'], chunk: 'sns' },
      ],
    },
  ];
  const DOCS = 'v2/docs/';

  test('chunkForPath resolves a type page and an overview page to their section', () => {
    expect(chunkForPath(skeleton, 'v2/docs/aws-cdk-lib.aws_sns.Topic', DOCS)).toBe('sns');
    expect(chunkForPath(skeleton, 'v2/docs/aws-cdk-lib.aws_sns-readme', DOCS)).toBe('sns');
    expect(chunkForPath(skeleton, 'v2/docs/aws-cdk-lib.aws_s3.CfnBucket.PolicyProperty', DOCS)).toBe('s3');
    expect(chunkForPath(skeleton, 'v2/docs/aws-cdk-lib.App', DOCS)).toBe('aws-cdk-lib');
  });

  test('chunkForPath matches whole stems: aws_s3 does not claim aws_s3_deployment pages by prefix', () => {
    const only: ApiSidebarNode[] = [
      { text: 'Services', section: true, items: [{ text: 'A', modules: ['aws-cdk-lib.aws_s3'], chunk: 'a' }] },
    ];
    // With no section owning aws_s3_deployment, a bare string-prefix match would wrongly answer `a`.
    expect(chunkForPath(only, 'v2/docs/aws-cdk-lib.aws_s3_deployment.BucketDeployment', DOCS)).toBeUndefined();
    expect(chunkForPath(only, 'v2/docs/aws-cdk-lib.aws_s3_deployment-readme', DOCS)).toBeUndefined();
    expect(chunkForPath(only, 'v2/docs/aws-cdk-lib.aws_s3.Bucket', DOCS)).toBe('a');
  });

  test('chunkForPath is undefined outside every section, such as the API root', () => {
    expect(chunkForPath(skeleton, 'v2', DOCS)).toBeUndefined();
    expect(chunkForPath(skeleton, 'v2/docs/unknown.Thing', DOCS)).toBeUndefined();
  });

  test('an unloaded section is a group, not a leaf, for ancestor and key walks', () => {
    // No items yet, but a chunk: it must still be a group so it renders as a
    // toggle and its key is known to the disclosure store.
    expect(loadedGroupKeys(skeleton)).toEqual(
      new Set(['Framework', groupKey('Framework', 'aws-cdk-lib'), 'Services', groupKey('Services', 'S3'), groupKey('Services', 'SNS')]),
    );
    expect(activeAncestorKeys(skeleton, 'v2/docs/aws-cdk-lib.aws_s3.Bucket').size).toBe(0);
  });

  test('withChunk puts a chunk in place without touching the other nodes', () => {
    const loaded = withChunk(skeleton, 's3', s3Items);
    expect(loaded[0]).toBe(skeleton[0]);
    expect(loaded[1]).not.toBe(skeleton[1]);
    expect(loaded[1].items![1]).toBe(skeleton[1].items![1]);
    expect(loaded[1].items![0].items).toBe(s3Items);
    expect(loaded[1].items![0].chunk).toBe('s3');
    // The active branch is now resolvable.
    expect(activeAncestorKeys(loaded, 'v2/docs/aws-cdk-lib.aws_s3.Bucket')).toEqual(
      new Set(['Services', groupKey('Services', 'S3'), groupKey(groupKey('Services', 'S3'), 'Bucket')]),
    );
    expect(unloadedChunkForKey(loaded, groupKey('Services', 'S3'))).toBeUndefined();
    expect(unloadedChunkForKey(loaded, groupKey('Services', 'SNS'))).toBe('sns');
  });

  test('withChunks puts several chunks in place in one pass and keeps untouched nodes', () => {
    const snsItems = [{ text: 'Topic', link: '/v2/docs/aws-cdk-lib.aws_sns.Topic' }];
    const loaded = withChunks(skeleton, new Map([['s3', s3Items], ['sns', snsItems]]));
    expect(loaded[0]).toBe(skeleton[0]);
    expect(loaded[1].items![0].items).toBe(s3Items);
    expect(loaded[1].items![1].items).toBe(snsItems);
    expect(withChunks(skeleton, new Map())[1]).toBe(skeleton[1]);
  });

  test('chunkNames lists every chunk in tree order', () => {
    expect(chunkNames(skeleton)).toEqual(['aws-cdk-lib', 's3', 'sns']);
  });

  test('retainedGroupKeys keeps stored keys under unloaded sections and drops dead ones under loaded sections', () => {
    const loaded = withChunk(skeleton, 's3', s3Items);
    const stored = [
      groupKey(groupKey('Services', 'SNS'), 'Topic'), // inside an unloaded section: cannot be judged, keep
      groupKey(groupKey('Services', 'S3'), 'Bucket'), // inside a loaded section and present: keep
      groupKey(groupKey('Services', 'S3'), 'Gone'), // inside a loaded section and absent: drop
      groupKey('Services', 'Removed'), // a section the tree no longer has: drop
    ];
    const keep = retainedGroupKeys(loaded, stored);
    expect(keep.has(stored[0])).toBe(true);
    expect(keep.has(stored[1])).toBe(true);
    expect(keep.has(stored[2])).toBe(false);
    expect(keep.has(stored[3])).toBe(false);
  });
});

describe('isActiveLink', () => {
  const active = normalizePath('/cdk-docs/api/modules/ts/aws-cdk-lib/aws-s3/Bucket.html', '/cdk-docs/');

  test('matches the current page across base/.html differences', () => {
    expect(isActiveLink('/api/modules/ts/aws-cdk-lib/aws-s3/Bucket', active)).toBe(true);
  });

  test('does not match a different page or an undefined link', () => {
    expect(isActiveLink('/api/modules/ts/aws-cdk-lib/aws-s3/BucketPolicy', active)).toBe(false);
    expect(isActiveLink(undefined, active)).toBe(false);
  });
});

describe('activeAncestorKeys', () => {
  const tree: ApiSidebarNode[] = [
    {
      text: 'S3',
      items: [
        {
          text: 'Bucket',
          items: [
            {
              text: 'Constructs',
              items: [{ text: 'Bucket', link: '/api/modules/ts/aws-cdk-lib/aws-s3/Bucket' }],
            },
          ],
        },
      ],
    },
    {
      text: 'SQS',
      items: [
        {
          text: 'Queue',
          items: [{ text: 'Queue', link: '/api/modules/ts/aws-cdk-lib/aws-sqs/Queue' }],
        },
      ],
    },
  ];

  test('returns the keys of every group on the path to the active leaf', () => {
    const active = normalizePath('/cdk-docs/api/modules/ts/aws-cdk-lib/aws-s3/Bucket.html', '/cdk-docs/');
    const keys = activeAncestorKeys(tree, active);
    expect(keys.has(groupKey('', 'S3'))).toBe(true);
    expect(keys.has(groupKey(groupKey('', 'S3'), 'Bucket'))).toBe(true);
    expect(keys.has(groupKey(groupKey(groupKey('', 'S3'), 'Bucket'), 'Constructs'))).toBe(true);
    // The unrelated SQS branch stays closed.
    expect(keys.has(groupKey('', 'SQS'))).toBe(false);
  });

  test('returns an empty set when no leaf matches', () => {
    const keys = activeAncestorKeys(tree, 'api/modules/ts/aws-cdk-lib/aws-lambda/Function');
    expect(keys.size).toBe(0);
  });
});

describe('groupKey', () => {
  test('composes a stable, unambiguous key from ancestor texts', () => {
    const s3 = groupKey('', 'S3');
    const s3Bucket = groupKey(s3, 'Bucket');
    expect(s3).not.toBe(groupKey('', 'SQS'));
    expect(s3Bucket).not.toBe(groupKey(groupKey('', 'SQS'), 'Bucket'));
    expect(s3Bucket.startsWith(s3)).toBe(true);
  });
});

describe('filterSidebarTree', () => {
  const tree: ApiSidebarNode[] = [
    {
      text: 'S3',
      items: [
        {
          text: 'AccessPoint',
          items: [
            {
              text: 'Constructs',
              items: [
                { text: 'CfnAccessPoint', link: '/api/modules/ts/aws-cdk-lib/aws-s3/CfnAccessPoint' },
              ],
            },
          ],
        },
        {
          text: 'Bucket',
          items: [
            {
              text: 'Constructs',
              items: [
                { text: 'Bucket', link: '/api/modules/ts/aws-cdk-lib/aws-s3/Bucket' },
                { text: 'CfnBucket', link: '/api/modules/ts/aws-cdk-lib/aws-s3/CfnBucket' },
              ],
            },
            {
              text: 'Interfaces',
              items: [{ text: 'IBucket', link: '/api/modules/ts/aws-cdk-lib/aws-s3/IBucket' }],
            },
            {
              text: 'Others',
              items: [{ text: 'BucketProps', link: '/api/modules/ts/aws-cdk-lib/aws-s3/BucketProps' }],
            },
          ],
        },
      ],
    },
    {
      text: 'SQS',
      items: [
        {
          text: 'Queue',
          items: [{ text: 'Queue', link: '/api/modules/ts/aws-cdk-lib/aws-sqs/Queue' }],
        },
      ],
    },
    {
      text: 'SNS',
      items: [
        {
          text: 'Topic',
          items: [{ text: 'Topic', link: '/api/modules/ts/aws-cdk-lib/aws-sns/Topic' }],
        },
      ],
    },
  ];
  const matcher = (text: string, term: string) => termRank(text, term) !== undefined;
  const byQuery = (query: string) => filterSidebarTree(tree, splitTerms(query), matcher);

  test('keeps matching leaves and their ancestor groups, drops the rest', () => {
    const result = byQuery('queue');
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe('SQS');
    expect(result[0].items![0].text).toBe('Queue');
  });

  test('a matching group keeps its entire subtree', () => {
    const result = byQuery('s3');
    expect(result).toHaveLength(1);
    // Full subtree survives, including the non-matching Interfaces group.
    expect(result[0]).toEqual(tree[0]);
  });

  test('prunes non-matching siblings inside a surviving group', () => {
    const result = byQuery('ibucket');
    expect(result).toHaveLength(1);
    const bucket = result[0].items![0];
    expect(bucket.text).toBe('Bucket');
    expect(bucket.items!.map((n) => n.text)).toEqual(['Interfaces']);
    expect(bucket.items![0].items![0].text).toBe('IBucket');
  });

  test('matching is consistent with termRank (case-insensitive, word boundaries)', () => {
    const names = byQuery('BUCKET')
      .flatMap((s) => s.items!)
      .map((n) => n.text);
    expect(names).toEqual(['Bucket']);
  });

  test('returns an empty array when nothing matches', () => {
    expect(byQuery('lambda')).toEqual([]);
  });

  test('never mutates the input tree', () => {
    const snapshot = JSON.stringify(tree);
    byQuery('ibucket');
    byQuery('s3 bucket');
    expect(JSON.stringify(tree)).toBe(snapshot);
  });

  test('multiple terms AND across the ancestor path', () => {
    // "s3 bucket": the S3 heading satisfies "s3", the Bucket resource
    // satisfies "bucket" — its subtree (Bucket, CfnBucket, BucketProps)
    // is kept. CfnAccessPoint (S3, no "bucket" on its path) and the
    // SNS/SQS branches are dropped.
    const result = byQuery('s3 bucket');
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe('S3');
    expect(result[0].items!.map((n) => n.text)).toEqual(['Bucket']);
    const leaves = result[0].items![0].items!.flatMap((k) => k.items!).map((n) => n.text);
    expect(leaves).toEqual(['Bucket', 'CfnBucket', 'IBucket', 'BucketProps']);
  });

  test('term order does not change the result set', () => {
    expect(byQuery('bucket s3')).toEqual(byQuery('s3 bucket'));
  });

  test('a leaf can satisfy the last remaining term itself', () => {
    // "sqs queue": SQS heading satisfies "sqs", the leaf "Queue"
    // satisfies "queue"; SNS Topic never matches.
    const result = byQuery('sqs queue');
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe('SQS');
    expect(byQuery('sqs topic')).toEqual([]);
  });

  test('a single node can satisfy several terms at once', () => {
    const result = byQuery('buck et');
    expect(result).toHaveLength(1);
    expect(result[0].items!.map((n) => n.text)).toEqual(['Bucket']);
  });

  test('no terms keeps every node', () => {
    expect(filterSidebarTree(tree, [], matcher)).toEqual(tree);
  });

  test('a friendly section label matches as well as the module name behind it', () => {
    const framework: ApiSidebarNode[] = [
      {
        text: 'aws-cdk-lib.assertions',
        label: 'Testing',
        items: [{ text: 'Template', link: '/api/aws-cdk-lib/assertions/template' }],
      },
      { text: 'aws-cdk-lib.triggers', label: 'Triggers', items: [{ text: 'Trigger', link: '/t' }] },
    ];
    const find = (query: string) => filterSidebarTree(framework, splitTerms(query), matcher).map((n) => n.text);
    expect(find('testing')).toEqual(['aws-cdk-lib.assertions']);
    expect(find('assertions')).toEqual(['aws-cdk-lib.assertions']);
    expect(find('testing template')).toEqual(['aws-cdk-lib.assertions']);
  });

  test('a library heading whose chunk has not landed stays while filtering; a loaded one stays only with matching rows', () => {
    const framework: ApiSidebarNode[] = [
      { text: 'AWS CDK Library', library: 'aws-cdk-lib', items: [{ text: 'Trigger', link: '/t' }] },
      { text: 'Constructs library', library: 'constructs', chunk: 'constructs', items: [] },
    ];
    const find = (query: string) => filterSidebarTree(framework, splitTerms(query), matcher);
    expect(find('zzzz').map((n) => n.text)).toEqual(['Constructs library']);
    expect(find('zzzz')[0]).toBe(framework[1]);
    expect(find('trigger').map((n) => n.text)).toEqual(['AWS CDK Library', 'Constructs library']);
  });

  test('a module row whose own chunk has not landed stays while filtering, and keeps its heading', () => {
    const triggers: ApiSidebarNode = {
      text: 'aws-cdk-lib.triggers',
      label: 'Triggers',
      subtext: 'triggers',
      collapsed: true,
      typeCount: true,
      chunk: 'aws-cdk-lib.triggers',
    };
    const framework: ApiSidebarNode[] = [
      {
        text: 'AWS CDK Library',
        library: 'aws-cdk-lib',
        items: [
          { text: 'Core', collapsed: true, typeCount: true, count: 1, items: [{ text: 'Stack', link: '/stack' }] },
          triggers,
        ],
      },
    ];
    const find = (query: string) => filterSidebarTree(framework, splitTerms(query), matcher);
    // A term no loaded row matches: the unloaded row is kept as it is, so the list is not reported as searched.
    expect(find('zzzz').map((n) => n.text)).toEqual(['AWS CDK Library']);
    expect(find('zzzz')[0].items?.map((n) => n.text)).toEqual(['aws-cdk-lib.triggers']);
    expect(find('zzzz')[0].items?.[0]).toBe(triggers);
    // The unloaded row stays beside a loaded row that matches.
    expect(find('stack')[0].items?.map((n) => n.text)).toEqual(['Core', 'aws-cdk-lib.triggers']);
    // Once the chunk is here the row is searched like any other and goes when nothing in it matches.
    const loaded = { ...triggers, chunk: undefined, count: 1, items: [{ text: 'Trigger', link: '/trigger' }] };
    const withRows = [{ ...framework[0], items: [framework[0].items![0], loaded] }];
    expect(filterSidebarTree(withRows, splitTerms('zzzz'), matcher)).toEqual([]);
    expect(filterSidebarTree(withRows, splitTerms('trigger'), matcher)[0].items?.map((n) => n.text)).toEqual([
      'aws-cdk-lib.triggers',
    ]);
  });
});

// A construct level is display metadata: it must not touch identity, links or filtering.
describe('construct level tags', () => {
  const bucket: ApiSidebarNode = {
    text: 'Bucket',
    link: '/api/aws-cdk-lib/aws-s3/Bucket',
    level: 'L2',
  };

  test('a level does not change the node key, the link or filter matching', () => {
    const plain: ApiSidebarNode = { text: 'Bucket', link: '/api/aws-cdk-lib/aws-s3/Bucket' };
    expect(groupKey('svc', bucket.text)).toBe(groupKey('svc', plain.text));
    expect(isActiveLink(bucket.link, normalizePath('/api/aws-cdk-lib/aws-s3/Bucket.html'))).toBe(
      true,
    );
    // The tree filter sees only `text`, so "l2" must not match a level.
    const tree: ApiSidebarNode[] = [{ text: 'S3', items: [bucket] }];
    const matches = (query: string) =>
      filterSidebarTree(tree, splitTerms(query), (text, term) => termRank(text, term) !== undefined);
    expect(matches('bucket')).toHaveLength(1);
    expect(matches('l2')).toHaveLength(0);
  });
});

// The Explorer's Services view: one A to Z list of services derived from the generated tree, each open service
// listing Overview, Modules, Resources, Constructs and Types (docs/adr/2026-11-28-explorer-services-view.md).
describe('Services view', () => {
  const D = '/v2/docs/';
  const type = (text: string, id: string, kind: string, level?: 'L1' | 'L2' | 'L3', label?: string): ApiSidebarNode => ({
    text,
    ...(label ? { label } : {}),
    link: `${D}${id}`,
    module: id.slice(0, id.lastIndexOf('.')),
    kind: kind as ApiSidebarNode['kind'],
    ...(level ? { level } : {}),
  });
  const readme = (text: string, id: string, labels?: Record<string, string>): ApiSidebarNode => ({
    text,
    ...(labels ? { labels } : {}),
    link: `${D}${id}-readme`,
  });
  const kindGroup = (text: string, items: ApiSidebarNode[]): ApiSidebarNode => ({ text, collapsed: true, kindGroup: true, items });
  const represents = (node: ApiSidebarNode, resource: string): ApiSidebarNode => ({ ...node, resource });
  // S3 in the shape of its generated chunk: four overview pages, then resource groups (a leaf per construct, the
  // L2 before its L1, kind groups after), then the `General` group holding only kind groups.
  const s3Items: ApiSidebarNode[] = [
    readme('Overview', 'aws-cdk-lib.aws_s3'),
    readme('aws_s3_assets', 'aws-cdk-lib.aws_s3_assets', { python: 'aws_cdk.aws_s3_assets', go: 'awss3assets' }),
    readme('aws_s3_deployment', 'aws-cdk-lib.aws_s3_deployment'),
    readme('aws_s3_notifications', 'aws-cdk-lib.aws_s3_notifications'),
    {
      text: 'Asset',
      collapsed: true,
      items: [
        type('Asset', 'aws-cdk-lib.aws_s3_assets.Asset', 'construct'),
        kindGroup('Others', [type('AssetProps', 'aws-cdk-lib.aws_s3_assets.AssetProps', 'struct')]),
      ],
    },
    {
      text: 'Bucket',
      collapsed: true,
      items: [
        represents(type('Bucket', 'aws-cdk-lib.aws_s3.Bucket', 'construct', 'L2'), 'AWS::S3::Bucket'),
        represents(type('CfnBucket', 'aws-cdk-lib.aws_s3.CfnBucket', 'cfn-resource', 'L1'), 'AWS::S3::Bucket'),
        kindGroup('Mixins', [type('BucketMixin', 'aws-cdk-lib.aws_s3.mixins.BucketMixin', 'mixin')]),
        kindGroup('Facades', [type('BucketFacade', 'aws-cdk-lib.aws_s3.BucketFacade', 'class')]),
        kindGroup('Others', [
          type('CfnBucket.PolicyProperty', 'aws-cdk-lib.aws_s3.CfnBucket.PolicyProperty', 'cfn-property', undefined, 'PolicyProperty'),
          type('BucketProps', 'aws-cdk-lib.aws_s3.BucketProps', 'struct'),
        ]),
      ],
    },
    {
      text: 'BucketDeployment',
      collapsed: true,
      items: [type('BucketDeployment', 'aws-cdk-lib.aws_s3_deployment.BucketDeployment', 'construct')],
    },
    {
      text: 'General',
      collapsed: true,
      items: [
        kindGroup('Events', [type('BucketEvents', 'aws-cdk-lib.aws_s3.events.BucketEvents', 'class')]),
        kindGroup('Others', [type('IBucketRef', 'aws-cdk-lib.interfaces.aws_s3.IBucketRef', 'interface')]),
      ],
    },
  ];
  // A service with one resource: its constructs and kind groups sit at the top level.
  const polly: ApiSidebarNode[] = [
    readme('Overview', 'aws-cdk-lib.aws_polly'),
    type('CfnLexicon', 'aws-cdk-lib.aws_polly.CfnLexicon', 'cfn-resource', 'L1'),
    kindGroup('Mixins', [type('CfnLexiconMixin', 'aws-cdk-lib.aws_polly.mixins.CfnLexiconMixin', 'mixin')]),
    kindGroup('Others', [type('CfnLexiconProps', 'aws-cdk-lib.aws_polly.CfnLexiconProps', 'struct')]),
  ];
  // An alpha-only service: its only overview is the scoped package's readme.
  const amplify: ApiSidebarNode[] = [
    readme('Overview', '@aws-cdk_aws-amplify-alpha'),
    type('App', '@aws-cdk_aws-amplify-alpha.App', 'construct', 'L2'),
  ];
  const service = (text: string, chunk: string, modules: string[], items?: ApiSidebarNode[], count?: number): ApiSidebarNode => ({
    text,
    collapsed: true,
    modules,
    chunk,
    ...(count !== undefined ? { facts: `osn${count}` } : {}),
    ...(items ? { items } : {}),
  });
  const skeleton: ApiSidebarNode[] = [
    {
      text: 'Framework',
      section: true,
      collapsed: false,
      items: [{ text: 'constructs', collapsed: true, modules: ['constructs'], chunk: 'constructs' }],
    },
    {
      text: 'Services',
      section: true,
      collapsed: false,
      items: [
        service('Amplify', 'amplify', ['@aws-cdk_aws-amplify-alpha'], amplify, 1),
        service('EKS (legacy)', 'eks_legacy', ['aws-cdk-lib.aws_eks', 'aws-cdk-lib.interfaces.aws_eks'], undefined, 25),
        service('EKS V2', 'eks_v2', ['aws-cdk-lib.aws_eks_v2'], undefined, 24),
        service('Polly', 'polly', ['aws-cdk-lib.aws_polly'], polly, 1),
        service('S3', 's3', ['aws-cdk-lib.aws_s3', 'aws-cdk-lib.aws_s3_assets', 'aws-cdk-lib.aws_s3_deployment', 'aws-cdk-lib.aws_s3_notifications', 'aws-cdk-lib.interfaces.aws_s3'], s3Items, 4),
        service('eBay-like lowercase', 'ebay', ['aws-cdk-lib.aws_ebay'], undefined, 0),
      ],
    },
  ];

  test("S3's construct rows are its leaves outside kind groups plus a Constructs kind group; overviews and kinds are not", () => {
    const rows = serviceRows(s3Items);
    expect(rows.constructs.map((r) => r.text)).toEqual(['Asset', 'Bucket', 'CfnBucket', 'BucketDeployment']);
    expect(rows.overviews.map((r) => r.text)).toEqual(['Overview', 'aws_s3_assets', 'aws_s3_deployment', 'aws_s3_notifications']);
    expect([...rows.kinds.keys()]).toEqual(['Others', 'Mixins', 'Facades', 'Events']);
    expect(rows.kinds.get('Others')!.map((r) => r.text)).toEqual(['AssetProps', 'CfnBucket.PolicyProperty', 'BucketProps', 'IBucketRef']);
    expect(`osn${constructCount(s3Items)}`).toBe(serviceNodes(skeleton).find((s) => s.text === 'S3')!.facts);
    // A single-resource service keeps its constructs at the top level; they still count, its overview does not.
    expect(serviceRows(polly).constructs.map((r) => r.text)).toEqual(['CfnLexicon']);
    // A construct docgen routes to `General` sits in a `Constructs` kind group: a construct row, not a kind.
    const withGeneralConstructs: ApiSidebarNode[] = [
      { text: 'General', collapsed: true, items: [kindGroup('Constructs', [type('Rule', 'aws-cdk-lib.aws_x.events.Rule', 'construct')])] },
    ];
    expect(serviceRows(withGeneralConstructs).constructs.map((r) => r.text)).toEqual(['Rule']);
    expect(serviceRows(withGeneralConstructs).kinds.has('Constructs')).toBe(false);
    expect(constructCount(withGeneralConstructs)).toBe(1);
  });

  test('the list is the Services section A to Z, case-insensitive, with EKS as two plain rows', () => {
    expect(servicesViewTree(skeleton).map((s) => s.text)).toEqual(['Amplify', 'eBay-like lowercase', 'EKS (legacy)', 'EKS V2', 'Polly', 'S3']);
    expect(servicesViewTree([])).toEqual([]);
    expect(servicesViewTree([skeleton[0]])).toEqual([]);
  });

  test('an unloaded service keeps its skeleton node, so the chunk is fetched on open and the count shows closed', () => {
    const eks = servicesViewTree(skeleton).find((s) => s.text === 'EKS (legacy)')!;
    expect(eks).toMatchObject(serviceNodes(skeleton).find((s) => s.text === 'EKS (legacy)')!);
    // The same node on every read, so an untouched closed row keeps its identity.
    expect(servicesViewTree(skeleton).find((s) => s.text === 'EKS (legacy)')).toBe(eks);
    expect(isUnloadedChunk(eks)).toBe(true);
    expect(eks.count).toBe(25);
    expect(unloadedChunkForKey(servicesViewTree(skeleton), 'EKS (legacy)')).toBe('eks_legacy');
    expect(unloadedChunkForKey(servicesViewTree(skeleton), 'S3')).toBeUndefined();
  });

  test('an open service lists Overview, Modules, Resources, Constructs and Types in that order', () => {
    const items = serviceViewItems(s3Items, false, true);
    expect(items.map((n) => n.text)).toEqual(['Overview', 'Modules', 'Resources', 'Constructs', 'Types']);
    const [overview, modules, resources, constructs, types] = items;
    // The main module is the aws-cdk-lib module with the shortest page id.
    expect(overview).toEqual({ text: 'Overview', link: `${D}aws-cdk-lib.aws_s3-readme` });
    expect(modules.part).toBe(true);
    expect(modules.count).toBeUndefined();
    // Module rows are named by module id and count the type rows of their module.
    expect(modules.items!.map((m) => [m.text, m.moduleRow, m.count])).toEqual([
      ['aws_s3_assets', true, 2],
      ['aws_s3_deployment', true, 1],
      ['aws_s3_notifications', true, 0],
    ]);
    expect(modules.items![0].link).toBe(`${D}aws-cdk-lib.aws_s3_assets-readme`);
    // The per-language labels travel with the row, so a language switch renames it as in the preview-off tree.
    expect(modules.items![0].labels).toEqual({ python: 'aws_cdk.aws_s3_assets', go: 'awss3assets' });
    expect(modules.items![1].labels).toBeUndefined();
    // Resources: a fold per CloudFormation resource an L1 represents; the count is the fold rows.
    expect(resources.part).toBe(true);
    expect(resources.count).toBe(1);
    expect(resources.items!.map((c) => [c.text, c.resourceFold, c.count])).toEqual([['Bucket', true, 2]]);
    // Constructs: the constructs no fold holds, in level order, A to Z inside each; the count is its rows.
    expect(constructs.part).toBe(true);
    expect(constructs.count).toBe(2);
    expect(constructs.items!.map((c) => [c.text, c.resourceFold])).toEqual([
      ['Asset', undefined],
      ['BucketDeployment', undefined],
    ]);
    // A fold lists its constructs in level order, then its closed kind groups in the fixed order.
    const bucket = resources.items![0];
    expect(bucket.collapsed).toBe(true);
    expect(bucket.items!.map((n) => [n.text, n.level ?? n.kindGroup, n.count])).toEqual([
      ['Bucket', 'L2', undefined],
      ['CfnBucket', 'L1', undefined],
      ['Mixins', true, 1],
      ['Facades', true, 1],
      ['Structs', true, 2],
    ]);
    // The generated `Others` group is split by row kind; a property type is a struct.
    expect(bucket.items![4].items!.map((r) => r.label ?? r.text)).toEqual(['BucketProps', 'PolicyProperty']);
    expect(bucket.items![4].items![1]).toMatchObject({ text: 'CfnBucket.PolicyProperty', label: 'PolicyProperty' });
    // Types: the types outside the folds, a plain row's group's and General's, closed, rows A to Z by display label.
    expect(types.part).toBe(true);
    expect(types.count).toBe(3);
    expect(types.items!.map((k) => [k.text, k.kindGroup, k.collapsed, k.count])).toEqual([
      ['Events', true, true, 1],
      ['Structs', true, true, 1],
      ['Interfaces', true, true, 1],
    ]);
    expect(types.items![1].items!.map((r) => r.text)).toEqual(['AssetProps']);
    expect(types.items![2].items!.map((r) => r.text)).toEqual(['IBucketRef']);
  });

  test('an abstract base and the L2s of a resource join its fold, named by the resource type, with their types', () => {
    const ecsService = 'AWS::ECS::Service';
    const items: ApiSidebarNode[] = [
      {
        text: 'BaseService',
        collapsed: true,
        items: [
          represents(type('BaseService', 'aws-cdk-lib.aws_ecs.BaseService', 'construct', 'L2'), ecsService),
          kindGroup('Others', [type('BaseServiceProps', 'aws-cdk-lib.aws_ecs.BaseServiceProps', 'struct')]),
        ],
      },
      {
        text: 'Ec2Service',
        collapsed: true,
        items: [
          represents(type('Ec2Service', 'aws-cdk-lib.aws_ecs.Ec2Service', 'construct', 'L2'), ecsService),
          represents(type('FargateService', 'aws-cdk-lib.aws_ecs.FargateService', 'construct', 'L2'), ecsService),
          represents(type('CfnService', 'aws-cdk-lib.aws_ecs.CfnService', 'cfn-resource', 'L1'), ecsService),
          kindGroup('Mixins', [type('CfnServicePropsMixin', 'aws-cdk-lib.aws_ecs.mixins.CfnServicePropsMixin', 'mixin')]),
        ],
      },
      {
        text: 'ApplicationLoadBalancedFargateService',
        collapsed: true,
        items: [
          type('ApplicationLoadBalancedFargateService', 'aws-cdk-lib.aws_ecs_patterns.ApplicationLoadBalancedFargateService', 'construct', 'L3'),
          kindGroup('Others', [type('ApplicationLoadBalancedFargateServiceProps', 'aws-cdk-lib.aws_ecs_patterns.ApplicationLoadBalancedFargateServiceProps', 'struct')]),
        ],
      },
      // An L2 whose resource no L1 of the service represents stays a plain row.
      { text: 'Lone', collapsed: true, items: [represents(type('Lone', 'aws-cdk-lib.aws_ecs.Lone', 'construct', 'L2'), 'AWS::Other::Lone')] },
    ];
    const parts = serviceViewItems(items, false, true);
    const constructs = parts.find((n) => n.text === 'Constructs')!;
    const resources = parts.find((n) => n.text === 'Resources')!;
    expect(constructs.count).toBe(2);
    expect(constructs.items!.map((n) => n.text)).toEqual(['ApplicationLoadBalancedFargateService', 'Lone']);
    expect(resources.count).toBe(1);
    expect(resources.items!.map((n) => [n.text, n.resourceFold, n.count])).toEqual([['Service', true, 4]]);
    const fold = resources.items![0];
    expect(fold.items!.map((n) => n.text)).toEqual(['BaseService', 'Ec2Service', 'FargateService', 'CfnService', 'Mixins', 'Structs']);
    expect(fold.items!.find((n) => n.text === 'Structs')!.items!.map((n) => n.text)).toEqual(['BaseServiceProps']);
    // The plain row's types stay in Types.
    expect(parts.find((n) => n.text === 'Types')!.items![0].items!.map((n) => n.text)).toEqual(['ApplicationLoadBalancedFargateServiceProps']);
  });

  test('folds read by level, then A to Z, a fold ranking by its best construct, and the rows stay apart', () => {
    const res = (name: string) => `AWS::X::${name}`;
    const group = (text: string, ...rows: ApiSidebarNode[]): ApiSidebarNode => ({ text, collapsed: true, items: rows });
    const items = [
      group('Zed', represents(type('CfnZed', 'aws-cdk-lib.aws_x.CfnZed', 'cfn-resource', 'L1'), res('Zed'))),
      group('Plain', type('Plain', 'aws-cdk-lib.aws_x.Plain', 'construct')),
      group('Beta', represents(type('Beta', 'aws-cdk-lib.aws_x.Beta', 'construct', 'L2'), res('Beta')), represents(type('CfnBeta', 'aws-cdk-lib.aws_x.CfnBeta', 'cfn-resource', 'L1'), res('Beta'))),
      group('Alpha', represents(type('CfnAlpha', 'aws-cdk-lib.aws_x.CfnAlpha', 'cfn-resource', 'L1'), res('Alpha'))),
      group('Top', type('Top', 'aws-cdk-lib.aws_x.Top', 'construct', 'L3')),
      group('Mid', type('Mid', 'aws-cdk-lib.aws_x.Mid', 'construct', 'L2')),
    ];
    const parts = serviceViewItems(items, false, true);
    expect(parts.find((n) => n.text === 'Resources')!.items!.map((n) => [n.text, n.count])).toEqual([
      ['Beta', 2], ['Alpha', 1], ['Zed', 1],
    ]);
    expect(parts.find((n) => n.text === 'Constructs')!.items!.map((n) => n.text)).toEqual(['Top', 'Mid', 'Plain']);
  });

  test('two resources ending in the same name get folds named by their type without the AWS prefix', () => {
    const group = (text: string, resource: string): ApiSidebarNode => ({
      text,
      collapsed: true,
      items: [represents(type(`Cfn${text}`, `aws-cdk-lib.aws_x.Cfn${text}`, 'cfn-resource', 'L1'), resource)],
    });
    const items = [group('Application', 'AWS::X::Application'), group('ApplicationV2', 'AWS::XV2::Application'), group('Other', 'AWS::X::Other')];
    const resources = serviceViewItems(items, false, true).find((n) => n.text === 'Resources')!;
    expect(resources.items!.map((n) => n.text)).toEqual(['Other', 'X::Application', 'XV2::Application']);
  });

  test('in a group holding two folded resources, each type follows the construct its name starts with', () => {
    const items: ApiSidebarNode[] = [
      {
        text: 'Application',
        collapsed: true,
        items: [
          represents(type('CfnApplication', 'aws-cdk-lib.aws_ka.CfnApplication', 'cfn-resource', 'L1'), 'AWS::KinesisAnalytics::Application'),
          represents(type('CfnApplicationV2', 'aws-cdk-lib.aws_ka.CfnApplicationV2', 'cfn-resource', 'L1'), 'AWS::KinesisAnalyticsV2::Application'),
          kindGroup('Others', [
            type('CfnApplication.InputProperty', 'aws-cdk-lib.aws_ka.CfnApplication.InputProperty', 'cfn-property'),
            type('CfnApplicationV2.CodeContentProperty', 'aws-cdk-lib.aws_ka.CfnApplicationV2.CodeContentProperty', 'cfn-property'),
            type('ApplicationShared', 'aws-cdk-lib.aws_ka.ApplicationShared', 'struct'),
          ]),
        ],
      },
      { text: 'Other', collapsed: true, items: [type('Other', 'aws-cdk-lib.aws_ka.Other', 'construct', 'L2')] },
    ];
    const parts = serviceViewItems(items, false, true);
    const resources = parts.find((n) => n.text === 'Resources')!;
    const fold = (name: string) => resources.items!.find((n) => n.text === name)!;
    const typesOf = (node: ApiSidebarNode) => node.items!.filter((n) => n.kindGroup).flatMap((g) => g.items!.map((r) => r.text));
    expect(typesOf(fold('KinesisAnalytics::Application'))).toEqual(['CfnApplication.InputProperty']);
    expect(typesOf(fold('KinesisAnalyticsV2::Application'))).toEqual(['CfnApplicationV2.CodeContentProperty']);
    expect(typesOf(parts.find((n) => n.text === 'Types')!)).toEqual(['ApplicationShared']);
  });

  test('without byResource the constructs of a service with resource groups stay flat', () => {
    expect(serviceViewItems(s3Items).find((n) => n.text === 'Constructs')!.items!.map((n) => n.text)).toEqual([
      'Bucket', 'CfnBucket', 'Asset', 'BucketDeployment',
    ]);
  });

  test('a service with one resource lists its constructs directly and all its types under Types', () => {
    const items = serviceViewItems(polly, false, true);
    expect(items.map((n) => n.text)).toEqual(['Overview', 'Constructs', 'Types']);
    const constructs = items.find((n) => n.text === 'Constructs')!;
    expect(constructs.items!.map((n) => [n.text, n.resourceFold])).toEqual([['CfnLexicon', undefined]]);
    expect(items.find((n) => n.text === 'Types')!.items!.map((n) => [n.text, n.count])).toEqual([['Mixins', 1], ['Structs', 1]]);
  });

  test('a construct of the General group is a plain row, and General types stay in Types', () => {
    const items: ApiSidebarNode[] = [
      { text: 'Rule', collapsed: true, items: [type('Rule', 'aws-cdk-lib.aws_x.Rule', 'construct', 'L2')] },
      { text: 'Thing', collapsed: true, items: [represents(type('CfnThing', 'aws-cdk-lib.aws_x.CfnThing', 'cfn-resource', 'L1'), 'AWS::X::Thing')] },
      {
        text: 'General',
        collapsed: true,
        items: [
          kindGroup('Constructs', [
            type('Target', 'aws-cdk-lib.aws_x.events.Target', 'construct'),
            represents(type('ThingRule', 'aws-cdk-lib.aws_x.events.ThingRule', 'construct', 'L2'), 'AWS::X::Thing'),
          ]),
          kindGroup('Events', [type('Evt', 'aws-cdk-lib.aws_x.events.Evt', 'class')]),
        ],
      },
    ];
    const parts = serviceViewItems(items, false, true);
    const constructs = parts.find((n) => n.text === 'Constructs')!;
    const resources = parts.find((n) => n.text === 'Resources')!;
    expect(constructs.count).toBe(2);
    expect(constructs.items!.map((n) => n.text)).toEqual(['Rule', 'Target']);
    // A General construct that represents a resource joins its fold, while General's types stay in Types.
    expect(resources.items!.map((n) => n.text)).toEqual(['Thing']);
    expect(resources.items![0].items!.map((n) => n.text)).toEqual(['ThingRule', 'CfnThing']);
    expect(parts.find((n) => n.text === 'Types')!.items!.map((n) => n.text)).toEqual(['Events']);
  });

  test('the filter settings count a fold by its constructs shown and drop a fold with no row left', () => {
    const bucket = 'AWS::S3::Bucket';
    const items: ApiSidebarNode[] = [
      {
        text: 'Bucket',
        collapsed: true,
        items: [
          represents(type('Bucket', 'aws-cdk-lib.aws_s3.Bucket', 'construct', 'L2'), bucket),
          represents(type('CfnBucket', 'aws-cdk-lib.aws_s3.CfnBucket', 'cfn-resource', 'L1'), bucket),
        ],
      },
      {
        text: 'Lonely',
        collapsed: true,
        items: [
          represents(type('CfnLonely', 'aws-cdk-lib.aws_s3.CfnLonely', 'cfn-resource', 'L1'), 'AWS::S3::Lonely'),
          kindGroup('Mixins', [type('CfnLonelyMixin', 'aws-cdk-lib.aws_s3.mixins.CfnLonelyMixin', 'mixin')]),
        ],
      },
      { text: 'Bare', collapsed: true, items: [represents(type('CfnBare', 'aws-cdk-lib.aws_s3.CfnBare', 'cfn-resource', 'L1'), 'AWS::S3::Bare')] },
      { text: 'Asset', collapsed: true, items: [type('Asset', 'aws-cdk-lib.aws_s3_assets.Asset', 'construct')] },
    ];
    const s3Service: ApiSidebarNode = { text: 'S3', collapsed: true, items: serviceViewItems(items, false, true) };
    const shown = (constructs: 'all' | 'l2') =>
      withFilterSettings([s3Service], { ...DEFAULT_FILTER_SETTINGS, constructs }, 'v2/docs/none', '/')[0].items!;
    const [kept] = shown('all');
    expect(kept.count).toBe(3);
    expect(kept.items!.map((n) => [n.text, n.count])).toEqual([['Bucket', 2], ['Bare', 1], ['Lonely', 1]]);
    expect(shown('all')[1].items!.map((n) => n.text)).toEqual(['Asset']);
    // Hiding the L1s leaves a resource that holds types as a fold counting its types, and drops one with nothing left.
    const [l2, l2Constructs] = shown('l2');
    expect(l2.count).toBe(2);
    expect(l2.items!.map((n) => [n.text, n.count, n.typeCount])).toEqual([['Bucket', 1, undefined], ['Lonely', 1, true]]);
    expect(l2Constructs.count).toBe(1);
    expect(l2.items![1].items!.map((n) => [n.text, n.count])).toEqual([['Mixins', 1]]);
  });

  test('a fold left with only the current page keeps it and counts no construct', () => {
    const items: ApiSidebarNode[] = [
      { text: 'Bucket', collapsed: true, items: [represents(type('Bucket', 'aws-cdk-lib.aws_s3.Bucket', 'construct', 'L2'), 'AWS::S3::Bucket')] },
      { text: 'Bare', collapsed: true, items: [represents(type('CfnBare', 'aws-cdk-lib.aws_s3.CfnBare', 'cfn-resource', 'L1'), 'AWS::S3::Bare')] },
    ];
    const s3Service: ApiSidebarNode = { text: 'S3', collapsed: true, items: serviceViewItems(items, false, true) };
    const settings = { ...DEFAULT_FILTER_SETTINGS, constructs: 'l2' as const };
    const resources = withFilterSettings([s3Service], settings, 'v2/docs/aws-cdk-lib.aws_s3.CfnBare', '/')[0].items![0];
    const bare = resources.items!.find((n) => n.text === 'Bare')!;
    expect([bare.count, bare.typeCount, bare.items![0].filteredOut]).toEqual([0, undefined, true]);
    expect(resources.count).toBe(1);
  });

  test('a deprecated construct stays ahead of the kind groups of its fold', () => {
    const thing = 'AWS::X::Thing';
    const items: ApiSidebarNode[] = [
      {
        text: 'Thing',
        collapsed: true,
        items: [
          { ...represents(type('OldThing', 'aws-cdk-lib.aws_x.OldThing', 'construct', 'L2'), thing), stability: 'deprecated' },
          represents(type('CfnThing', 'aws-cdk-lib.aws_x.CfnThing', 'cfn-resource', 'L1'), thing),
          kindGroup('Mixins', [type('ThingMixin', 'aws-cdk-lib.aws_x.mixins.ThingMixin', 'mixin')]),
        ],
      },
      { text: 'Other', collapsed: true, items: [type('Other', 'aws-cdk-lib.aws_x.Other', 'construct', 'L2')] },
    ];
    const tree: ApiSidebarNode = { text: 'X', collapsed: true, items: serviceViewItems(items, false, true) };
    const settings = { ...DEFAULT_FILTER_SETTINGS, deprecated: true };
    const fold = withFilterSettings([tree], settings, 'v2/docs/none', '/')[0].items![0].items!.find((n) => n.text === 'Thing')!;
    expect(fold.items!.map((n) => n.text)).toEqual(['CfnThing', 'OldThing', 'Mixins']);
  });

  test('two nested types sharing a short label show their owner-qualified text in a merged kind group', () => {
    const items: ApiSidebarNode[] = [
      {
        text: 'Launch',
        collapsed: true,
        items: [
          type('CfnLaunchTemplate', 'aws-cdk-lib.aws_ec2.CfnLaunchTemplate', 'construct', 'L1'),
          type('CfnSpotFleet', 'aws-cdk-lib.aws_ec2.CfnSpotFleet', 'construct', 'L1'),
          kindGroup('Others', [
            type('CfnLaunchTemplate.BlockDeviceMappingProperty', 'aws-cdk-lib.aws_ec2.CfnLaunchTemplate.BlockDeviceMappingProperty', 'struct', undefined, 'BlockDeviceMappingProperty'),
            type('CfnLaunchTemplate.EbsProperty', 'aws-cdk-lib.aws_ec2.CfnLaunchTemplate.EbsProperty', 'struct', undefined, 'EbsProperty'),
          ]),
        ],
      },
      {
        text: 'Spot',
        collapsed: true,
        items: [
          type('Spot', 'aws-cdk-lib.aws_ec2.Spot', 'construct', 'L2'),
          kindGroup('Others', [
            type('CfnSpotFleet.BlockDeviceMappingProperty', 'aws-cdk-lib.aws_ec2.CfnSpotFleet.BlockDeviceMappingProperty', 'struct', undefined, 'BlockDeviceMappingProperty'),
          ]),
        ],
      },
    ];
    // No L1 represents a resource here, so every type is in Types, merged across the groups.
    const others = serviceViewItems(items, false, true).find((p) => p.text === 'Types')!.items![0];
    const shown = others.items!.map((r) => r.label ?? r.text);
    // The colliding pair is qualified and sorted by what it shows; the lone short label stays short.
    expect(shown).toEqual(['CfnLaunchTemplate.BlockDeviceMappingProperty', 'CfnSpotFleet.BlockDeviceMappingProperty', 'EbsProperty']);
    expect(new Set(shown).size).toBe(shown.length);
    expect(others.items![0].label).toBeUndefined();
    expect(others.items![2]).toMatchObject({ text: 'CfnLaunchTemplate.EbsProperty', label: 'EbsProperty' });
    // The flat filtered list reuses the same rows.
    const flat = serviceViewItems(items, true).filter((r) => r.kind === 'struct').map((r) => r.label ?? r.text);
    expect(flat).toEqual(shown);
  });

  test('a Type index row is listed after the type rows of its kind group and counted by no count', () => {
    const index: ApiSidebarNode = { text: 'Type index', link: `${D}aws-cdk-lib.aws_x-readme` };
    const items: ApiSidebarNode[] = [
      readme('Overview', 'aws-cdk-lib.aws_x'),
      readme('aws_x_extra', 'aws-cdk-lib.aws_x_extra'),
      type('Thing', 'aws-cdk-lib.aws_x.Thing', 'construct', 'L2'),
      kindGroup('Others', [type('ZProps', 'aws-cdk-lib.aws_x.ZProps', 'struct'), index, type('AProps', 'aws-cdk-lib.aws_x_extra.AProps', 'struct')]),
    ];
    const parts = serviceViewItems(items, false, true);
    const others = parts.find((n) => n.text === 'Types')!.items![0];
    expect(others.items!.map((r) => r.text)).toEqual(['AProps', 'ZProps', 'Type index']);
    expect(others.count).toBe(2);
    expect(parts.find((n) => n.text === 'Types')!.count).toBe(2);
    // The index row is no type page of any module either.
    expect(parts.find((n) => n.text === 'Modules')!.items![0].count).toBe(1);
    expect(serviceViewItems(items, true).map((n) => n.text)).toEqual(['Overview', 'aws_x_extra', 'Thing', 'AProps', 'ZProps', 'Type index']);
  });

  test('a kind group the fixed order does not know follows the known ones, so no row is dropped', () => {
    const items: ApiSidebarNode[] = [
      type('Thing', 'aws-cdk-lib.aws_x.Thing', 'construct', 'L2'),
      kindGroup('Others', [type('ThingProps', 'aws-cdk-lib.aws_x.ThingProps', 'struct')]),
      kindGroup('Widgets', [type('ZWidget', 'aws-cdk-lib.aws_x.ZWidget', 'class'), type('AWidget', 'aws-cdk-lib.aws_x.AWidget', 'class')]),
      kindGroup('Mixins', [type('ThingMixin', 'aws-cdk-lib.aws_x.mixins.ThingMixin', 'mixin')]),
    ];
    const types = serviceViewItems(items).find((n) => n.text === 'Types')!;
    expect(types.items!.map((k) => k.text)).toEqual(['Mixins', 'Structs', 'Widgets']);
    expect(types.count).toBe(4);
    expect(types.items![2].items!.map((r) => r.text)).toEqual(['AWidget', 'ZWidget']);
    expect(serviceViewItems(items, true).map((n) => n.text)).toEqual(['Thing', 'ThingMixin', 'ThingProps', 'AWidget', 'ZWidget']);
  });

  test('the generated Others group is listed as Enums, Structs, Interfaces and Classes, after the other kinds', () => {
    const index: ApiSidebarNode = { text: 'Type index', link: `${D}aws-cdk-lib.aws_x-readme` };
    const items: ApiSidebarNode[] = [
      kindGroup('Others', [
        type('ZClass', 'aws-cdk-lib.aws_x.ZClass', 'class'),
        type('IThing', 'aws-cdk-lib.aws_x.IThing', 'interface'),
        type('Mode', 'aws-cdk-lib.aws_x.Mode', 'enum'),
        type('ThingProps', 'aws-cdk-lib.aws_x.ThingProps', 'struct'),
        type('CfnThing.TagProperty', 'aws-cdk-lib.aws_x.CfnThing.TagProperty', 'cfn-property', undefined, 'TagProperty'),
        type('AClass', 'aws-cdk-lib.aws_x.AClass', 'class'),
        index,
      ]),
      kindGroup('Events', [type('ThingEvents', 'aws-cdk-lib.aws_x.events.ThingEvents', 'class')]),
    ];
    const types = serviceViewItems(items).find((n) => n.text === 'Types')!;
    expect(types.items!.map((k) => [k.text, k.count])).toEqual([
      ['Events', 1],
      ['Enums', 1],
      ['Structs', 2],
      ['Interfaces', 1],
      ['Classes', 2],
    ]);
    // Each group lists its rows A to Z; a Type index row goes to the last group, after its type rows.
    expect(types.items![2].items!.map((r) => r.label ?? r.text)).toEqual(['TagProperty', 'ThingProps']);
    expect(types.items![4].items!.map((r) => r.text)).toEqual(['AClass', 'ZClass', 'Type index']);
    expect(types.count).toBe(7);
  });

  test('a Type index row goes to the last split group that has rows, or to Classes when none has', () => {
    const index: ApiSidebarNode = { text: 'Type index', link: `${D}aws-cdk-lib.aws_x-readme` };
    const noClasses = serviceViewItems([
      kindGroup('Others', [
        type('Mode', 'aws-cdk-lib.aws_x.Mode', 'enum'),
        type('ThingProps', 'aws-cdk-lib.aws_x.ThingProps', 'struct'),
        index,
      ]),
    ]).find((n) => n.text === 'Types')!;
    expect(noClasses.items!.map((k) => k.text)).toEqual(['Enums', 'Structs']);
    expect(noClasses.items![1].items!.map((r) => r.text)).toEqual(['ThingProps', 'Type index']);
    const onlyIndex = serviceViewItems([kindGroup('Others', [index])]).find((n) => n.text === 'Types')!;
    expect(onlyIndex.items!.map((k) => [k.text, k.count])).toEqual([['Classes', 0]]);
  });

  test('parts a service lacks are left out; a lone scoped overview is the Overview', () => {
    expect(serviceViewItems(polly).map((n) => n.text)).toEqual(['Overview', 'Constructs', 'Types']);
    expect(serviceViewItems(amplify).map((n) => n.text)).toEqual(['Overview', 'Constructs']);
    expect(serviceViewItems(amplify)[0].link).toBe(`${D}@aws-cdk_aws-amplify-alpha-readme`);
    expect(serviceViewItems([type('Lone', 'aws-cdk-lib.aws_x.Lone', 'construct')]).map((n) => n.text)).toEqual(['Constructs']);
    expect(moduleRowText('@aws-cdk_aws-amplify-alpha')).toBe('@aws-cdk/aws-amplify-alpha');
    expect(moduleRowText('aws-cdk-lib.aws_s3_assets')).toBe('aws_s3_assets');
  });

  test('while filtering the rows come back flat, so the filter keeps matching rows and the count is the matches', () => {
    const flat = serviceViewItems(s3Items, true);
    expect(flat.every((n) => !n.part && !n.kindGroup)).toBe(true);
    expect(flat.map((n) => n.text)).toEqual([
      'Overview', 'aws_s3_assets', 'aws_s3_deployment', 'aws_s3_notifications',
      'Bucket', 'CfnBucket', 'Asset', 'BucketDeployment',
      'BucketMixin', 'BucketFacade', 'BucketEvents', 'AssetProps', 'BucketProps', 'CfnBucket.PolicyProperty', 'IBucketRef',
    ]);
    const matches = (text: string, term: string) => termRank(text, term) !== undefined;
    const filtered = filterSidebarTree(servicesViewTree(skeleton, true), ['bucket'], matches);
    // S3 stays with its matching rows only; a service whose name matches keeps every row; the rest leave.
    expect(filtered.map((s) => s.text)).toEqual(['S3']);
    expect(filtered[0].items!.map((n) => n.text)).toEqual([
      'Bucket', 'CfnBucket', 'BucketDeployment', 'BucketMixin', 'BucketFacade', 'BucketEvents', 'BucketProps', 'CfnBucket.PolicyProperty', 'IBucketRef',
    ]);
    const byName = filterSidebarTree(servicesViewTree(skeleton, true), ['polly'], matches);
    expect(byName[0].items!.length).toBe(serviceViewItems(polly, true).length);
    // The flat list has no kind group or resource rows, so their names are not terms here (the ADR records it).
    expect(filterSidebarTree(servicesViewTree(skeleton, true), ['others'], matches)).toEqual([]);
    expect(filterSidebarTree(servicesViewTree(skeleton, true), ['s3', 'facades'], matches)).toEqual([]);
    expect(filterSidebarTree(servicesViewTree(skeleton, true), ['s3', 'facade'], matches)[0].items!.map((n) => n.text)).toEqual(['BucketFacade']);
  });

  test('serviceForPath names the service owning a page, and none for a framework page', () => {
    const DOCS = 'v2/docs/';
    expect(serviceForPath(skeleton, 'v2/docs/aws-cdk-lib.aws_s3.Bucket', DOCS)?.text).toBe('S3');
    expect(serviceForPath(skeleton, 'v2/docs/aws-cdk-lib.aws_s3_deployment-readme', DOCS)?.text).toBe('S3');
    expect(serviceForPath(skeleton, 'v2/docs/aws-cdk-lib.interfaces.aws_eks.IClusterRef', DOCS)?.text).toBe('EKS (legacy)');
    expect(serviceForPath(skeleton, 'v2/docs/aws-cdk-lib.aws_eks_v2.Cluster', DOCS)?.text).toBe('EKS V2');
    expect(serviceForPath(skeleton, 'v2/docs/constructs.Construct', DOCS)).toBeUndefined();
    expect(serviceForPath(skeleton, 'v2/docs/aws-cdk-lib.Stack', DOCS)).toBeUndefined();
    expect(serviceForPath(skeleton, 'v2/', DOCS)).toBeUndefined();
  });

  test('Locate current page leaves the Services view for a page in no service, and stays for a page in one', () => {
    const view = servicesViewTree(skeleton);
    // The chunks the fixture loaded; the EKS ones are still on their way.
    const loaded = (chunk: string) => ['amplify', 'polly', 's3'].includes(chunk);
    const outside = (path: string, settled: (chunk: string) => boolean = loaded) =>
      locateOutsideView('services', skeleton, view, path, 'v2/docs/', settled);
    expect(outside('v2/docs/aws-cdk-lib.aws_s3.Bucket')).toBe(false);
    expect(outside('v2/docs/constructs.Construct')).toBe(true);
    expect(outside('v2/docs/aws-cdk-lib.Stack')).toBe(true);
    // A service page whose chunk is not here yet stays: its row may come with it.
    expect(outside('v2/docs/aws-cdk-lib.aws_eks_v2.Cluster')).toBe(false);
    // A page under a service's stems that no row of the loaded service lists (an overview no sidebar names) leaves.
    expect(outside('v2/docs/aws-cdk-lib.interfaces.aws_s3-readme')).toBe(true);
    // So does a service page whose chunk failed: it has no row in the view.
    expect(outside('v2/docs/aws-cdk-lib.aws_eks_v2.Cluster', () => true)).toBe(true);
  });

  test('the active page opens its service, its resource fold and the kind group that holds it', () => {
    const tree = servicesViewTree(skeleton);
    const resources = groupKey('S3', 'Resources');
    expect(activeAncestorKeys(tree, 'v2/docs/aws-cdk-lib.aws_s3.Bucket')).toEqual(
      new Set(['S3', resources, groupKey(resources, 'Bucket')]),
    );
    expect(activeAncestorKeys(tree, 'v2/docs/aws-cdk-lib.aws_s3.BucketProps')).toEqual(
      new Set(['S3', resources, groupKey(resources, 'Bucket'), groupKey(groupKey(resources, 'Bucket'), 'Structs')]),
    );
    expect(activeAncestorKeys(tree, 'v2/docs/aws-cdk-lib.aws_s3_assets.Asset')).toEqual(
      new Set(['S3', groupKey('S3', 'Constructs')]),
    );
    const types = groupKey('S3', 'Types');
    expect(activeAncestorKeys(tree, 'v2/docs/aws-cdk-lib.interfaces.aws_s3.IBucketRef')).toEqual(
      new Set(['S3', types, groupKey(types, 'Interfaces')]),
    );
  });
});
