import {
  chunkForPath,
  filterSidebarTree,
  isUnloadedChunk,
  namesModule,
  packageDisplayId,
  packagesViewTree,
  retainedGroupKeys,
  treeHasLink,
  typeRowCount,
  unloadedChunkForKey,
  unloadedOwnChunkForKey,
  withChunk,
  type ApiSidebarNode,
} from '../docs/.vitepress/theme/api-sidebar.js';
import { moduleOf, moduleRowCounts } from '../src/sidebar-rows.js';

// The Packages view (docs/adr/2026-12-03-explorer-packages-view.md): the tree api-sidebar.ts derives from the
// skeleton's module ids and row counts, and from the chunks once loaded. The fixture is a small generated-shaped
// tree; test/api-layout.test.ts checks the same functions against the real generated skeleton and chunks.

const DOCS = '/v2/docs/';

function leaf(id: string, extra: Partial<ApiSidebarNode> = {}): ApiSidebarNode {
  return { text: id.split('.').slice(-1)[0], link: `${DOCS}${id}`, kind: 'class', ...extra };
}
function construct(id: string, level?: 'L1' | 'L2' | 'L3'): ApiSidebarNode {
  return leaf(id, { kind: 'construct', ...(level ? { level } : {}) });
}
function overview(id: string): ApiSidebarNode {
  return { text: 'Overview', link: `${DOCS}${id}-readme` };
}
function kindGroup(text: string, items: ApiSidebarNode[]): ApiSidebarNode {
  return { text, kindGroup: true, collapsed: true, items };
}

// The main library's chunk: its own types and one nested module.
const LIB_ITEMS: ApiSidebarNode[] = [
  overview('aws-cdk-lib'),
  kindGroup('Constructs', [
    construct('aws-cdk-lib.CfnOutput', 'L1'),
    construct('aws-cdk-lib.Stack', 'L2'),
    construct('aws-cdk-lib.App', 'L2'),
  ]),
  kindGroup('Others', [leaf('aws-cdk-lib.Token'), leaf('aws-cdk-lib.Arn')]),
  {
    text: 'aws-cdk-lib.pipelines',
    collapsed: true,
    modules: ['aws-cdk-lib.pipelines'],
    items: [overview('aws-cdk-lib.pipelines'), construct('aws-cdk-lib.pipelines.CodePipeline', 'L3')],
  },
];

// A service chunk with rows of three modules: the main one, a nested `interfaces` one without an overview, and an
// alpha package's root.
const S3_ITEMS: ApiSidebarNode[] = [
  overview('aws-cdk-lib.aws_s3'),
  {
    text: 'Bucket',
    collapsed: true,
    items: [
      construct('aws-cdk-lib.aws_s3.Bucket', 'L2'),
      construct('aws-cdk-lib.aws_s3.CfnBucket', 'L1'),
      kindGroup('Mixins', [leaf('aws-cdk-lib.aws_s3.BucketMixin', { kind: 'mixin' })]),
      kindGroup('Others', [
        leaf('aws-cdk-lib.aws_s3.CfnBucket.PolicyProperty', { text: 'CfnBucket.PolicyProperty', label: 'PolicyProperty' }),
        leaf('aws-cdk-lib.aws_s3.BucketProps'),
      ]),
    ],
  },
  kindGroup('Others', [leaf('aws-cdk-lib.interfaces.aws_s3.IBucketRef', { kind: 'interface' })]),
  overview('@aws-cdk_aws-s3tables-alpha'),
  construct('@aws-cdk_aws-s3tables-alpha.TableBucket', 'L2'),
  construct('aws-cdk-lib.aws_s3.BucketPolicy'),
];

const CONSTRUCTS_ITEMS: ApiSidebarNode[] = [
  overview('constructs'),
  kindGroup('Constructs', [construct('constructs.Construct')]),
];

// The served skeleton: every section without its items, naming its chunk, with its module ids and their row counts.
function skeleton(): ApiSidebarNode[] {
  return [
    {
      text: 'Framework',
      section: true,
      items: [
        {
          text: 'aws-cdk-lib',
          chunk: 'lib.json',
          modules: ['aws-cdk-lib', 'aws-cdk-lib.pipelines'],
          moduleFacts: ['osn5', 'osn1'],
        },
        { text: 'constructs', chunk: 'constructs.json', modules: ['constructs'], moduleFacts: ['osn1'] },
      ],
    },
    {
      text: 'Services',
      section: true,
      items: [
        {
          text: 'S3',
          chunk: 's3.json',
          facts: 'osn4',
          modules: ['@aws-cdk_aws-s3tables-alpha', 'aws-cdk-lib.aws_s3', 'aws-cdk-lib.interfaces.aws_s3'],
          moduleFacts: ['osn1', 'osn6', 'osn1'],
        },
      ],
    },
  ];
}

const CHUNKS: Record<string, ApiSidebarNode[]> = {
  'lib.json': LIB_ITEMS,
  'constructs.json': CONSTRUCTS_ITEMS,
  's3.json': S3_ITEMS,
};

function loaded(...names: string[]): ApiSidebarNode[] {
  return names.reduce((tree, name) => withChunk(tree, name, CHUNKS[name]), skeleton());
}
const ALL = Object.keys(CHUNKS);

function texts(nodes: readonly ApiSidebarNode[] | undefined): string[] {
  return (nodes ?? []).map((node) => node.text);
}
function find(nodes: readonly ApiSidebarNode[] | undefined, text: string): ApiSidebarNode {
  const node = (nodes ?? []).find((n) => n.text === text);
  if (!node) throw new Error(`no ${text} in ${texts(nodes).join(', ')}`);
  return node;
}
function links(nodes: readonly ApiSidebarNode[]): string[] {
  return nodes.flatMap((node) => [...(node.link ? [node.link] : []), ...links(node.items ?? [])]);
}

describe('moduleOf and moduleRowCounts', () => {
  const ids = new Set(['aws-cdk-lib', 'aws-cdk-lib.aws_s3', 'aws-cdk-lib.aws_s3_assets', 'aws-cdk-lib.interfaces.aws_s3']);

  test('a page belongs to the longest module id that prefixes it at a dot', () => {
    expect(moduleOf('aws-cdk-lib.aws_s3.CfnBucket.PolicyProperty', ids)).toBe('aws-cdk-lib.aws_s3');
    expect(moduleOf('aws-cdk-lib.aws_s3_assets.Asset', ids)).toBe('aws-cdk-lib.aws_s3_assets');
    expect(moduleOf('aws-cdk-lib.interfaces.aws_s3.IBucketRef', ids)).toBe('aws-cdk-lib.interfaces.aws_s3');
    expect(moduleOf('aws-cdk-lib.Stack', ids)).toBe('aws-cdk-lib');
    expect(moduleOf('aws-cdk-lib.aws_s3', ids)).toBe('aws-cdk-lib.aws_s3');
    expect(moduleOf('constructs.Construct', ids)).toBeUndefined();
  });

  test('counts the construct and type rows of each module, never an overview or a Type index row', () => {
    const counts = moduleRowCounts(S3_ITEMS, new Set(skeleton()[1].items![0].modules));
    expect(Object.fromEntries(counts)).toEqual({
      'aws-cdk-lib.aws_s3': 6,
      'aws-cdk-lib.interfaces.aws_s3': 1,
      '@aws-cdk_aws-s3tables-alpha': 1,
    });
    const lib = moduleRowCounts(
      [...LIB_ITEMS, kindGroup('Others', [{ text: 'Type index', link: `${DOCS}aws-cdk-lib` }])],
      new Set(['aws-cdk-lib', 'aws-cdk-lib.pipelines']),
    );
    expect(Object.fromEntries(lib)).toEqual({ 'aws-cdk-lib': 5, 'aws-cdk-lib.pipelines': 1 });
  });
});

describe('namesModule', () => {
  test('a module is named by its id, the service module it belongs to, and that service without aws_', () => {
    for (const id of ['aws_s3', 'interfaces.aws_s3', 'aws_s3.mixins', 'aws_s3.events']) {
      expect(namesModule(id, id)).toBe(true);
      expect(namesModule(id, 'aws_s3')).toBe(true);
      expect(namesModule(id, 's3')).toBe(true);
      expect(namesModule(id, 'S3')).toBe(true);
    }
    expect(namesModule('aws_s3_assets', 's3')).toBe(false);
    // A bare structural submodule of a standalone package is not named by the structural word either.
    for (const word of ['mixins', 'events', 'interfaces', 'MIXINS']) expect(namesModule(word.toLowerCase(), word)).toBe(false);
    expect(namesModule('aws_s3_assets', 's3_assets')).toBe(true);
  });

  test('part of a name, or a structural word alone, names no module', () => {
    for (const term of ['aws', 'aws_s', 'mixins', 'events', 'interfaces', 'interfaces.aws']) {
      for (const id of ['aws_s3', 'interfaces.aws_s3', 'aws_s3.mixins', 'aws_s3.events']) {
        expect(namesModule(id, term)).toBe(false);
      }
    }
  });
});

describe('packagesViewTree', () => {
  test('is empty before the skeleton is loaded', () => {
    expect(packagesViewTree([])).toEqual([]);
  });

  test('shows a scoped package with its slash', () => {
    expect(packageDisplayId('@aws-cdk_aws-amplify-alpha')).toBe('@aws-cdk/aws-amplify-alpha');
    expect(packageDisplayId('aws-cdk-lib')).toBe('aws-cdk-lib');
  });

  test('from the skeleton alone: every package heading, module row and count, A to Z, scoped packages last', () => {
    const view = packagesViewTree(skeleton());
    expect(texts(view)).toEqual(['aws-cdk-lib', 'constructs', '@aws-cdk/aws-s3tables-alpha']);
    expect(view.every((pkg) => pkg.packageHeading)).toBe(true);
    expect(view.map((pkg) => pkg.count)).toEqual([13, 1, 1]);
    // The own rows wait for the chunk of the package's own module.
    expect(view.map((pkg) => pkg.ownChunk)).toEqual(['lib.json', 'constructs.json', 's3.json']);
    const modules = find(view[0].items, 'Modules');
    expect(modules.part).toBe(true);
    expect(modules.count).toBe(3);
    // Module rows drop the package prefix and sort in code point order; each is closed, names its chunk and shows
    // the skeleton's count.
    expect(modules.items!.map((row) => [row.text, row.count, row.chunk, row.collapsed])).toEqual([
      ['aws_s3', 6, 's3.json', true],
      ['interfaces.aws_s3', 1, 's3.json', true],
      ['pipelines', 1, 'lib.json', true],
    ]);
    expect(modules.items!.every((row) => row.packageModule && row.typeCount && !row.items)).toBe(true);
    // A package of one module has no Modules part.
    expect(view[1].items).toEqual([]);
  });

  test('a package lists Overview, its own Constructs (L2, L1, L3, untagged) and Types, then Modules', () => {
    const view = packagesViewTree(loaded('lib.json'));
    const lib = view[0];
    expect(lib.ownChunk).toBeUndefined();
    expect(texts(lib.items)).toEqual(['Overview', 'Constructs', 'Types', 'Modules']);
    expect(find(lib.items, 'Overview').link).toBe(`${DOCS}aws-cdk-lib-readme`);
    const constructs = find(lib.items, 'Constructs');
    expect(constructs.count).toBe(3);
    expect(texts(constructs.items)).toEqual(['App', 'Stack', 'CfnOutput']);
    const types = find(lib.items, 'Types');
    expect(types.count).toBe(2);
    expect(texts(types.items)).toEqual(['Others']);
    expect(texts(find(types.items, 'Others').items)).toEqual(['Arn', 'Token']);
    // The nested module's rows are not the package's own.
    expect(links(constructs.items!)).not.toContain(`${DOCS}aws-cdk-lib.pipelines.CodePipeline`);
    const pipelines = find(find(lib.items, 'Modules').items, 'pipelines');
    expect(pipelines.chunk).toBeUndefined();
    expect(texts(pipelines.items)).toEqual(['Overview', 'Constructs']);
  });

  test('an open module lists its Overview, Constructs and Types from a chunk shared with other modules', () => {
    const view = packagesViewTree(loaded('s3.json'));
    const modules = find(view[0].items, 'Modules');
    const s3 = find(modules.items, 'aws_s3');
    expect(texts(s3.items)).toEqual(['Overview', 'Constructs', 'Types']);
    const constructs = find(s3.items, 'Constructs');
    expect(constructs.items!.map((row) => `${row.level ?? '-'} ${row.text}`)).toEqual([
      'L2 Bucket',
      'L1 CfnBucket',
      '- BucketPolicy',
    ]);
    const types = find(s3.items, 'Types');
    expect(texts(types.items)).toEqual(['Mixins', 'Others']);
    expect(find(types.items, 'Others').items!.map((row) => row.label ?? row.text)).toEqual(['BucketProps', 'PolicyProperty']);
    // A module without an overview page has no Overview row.
    expect(texts(find(modules.items, 'interfaces.aws_s3').items)).toEqual(['Types']);
    // The alpha package's own rows come from the same chunk.
    const alpha = find(view, '@aws-cdk/aws-s3tables-alpha');
    expect(alpha.ownChunk).toBeUndefined();
    expect(texts(alpha.items)).toEqual(['Overview', 'Constructs']);
  });

  test('every page of the tree is a row once, and every count equals the rows inside', () => {
    const tree = loaded(...ALL);
    const view = packagesViewTree(tree);
    const pages = links(Object.values(CHUNKS).flat());
    const rows = links(view);
    expect(rows.slice().sort()).toEqual(pages.slice().sort());
    expect(new Set(rows).size).toBe(rows.length);
    for (const pkg of view) {
      expect(typeRowCount(pkg.items ?? [])).toBe(pkg.count);
      for (const row of pkg.items?.find((node) => node.text === 'Modules')?.items ?? []) {
        expect(typeRowCount(row.items ?? [])).toBe(row.count);
      }
    }
  });

  test('flat: no sub-headings, the package own rows first, then each module with one flat list', () => {
    const view = packagesViewTree(loaded(...ALL), true);
    const lib = view[0];
    expect(texts(lib.items)).toEqual([
      'Overview',
      'App',
      'Stack',
      'CfnOutput',
      'Arn',
      'Token',
      'aws_s3',
      'interfaces.aws_s3',
      'pipelines',
    ]);
    expect(texts(find(lib.items, 'aws_s3').items)).toEqual([
      'Overview',
      'Bucket',
      'CfnBucket',
      'BucketPolicy',
      'BucketMixin',
      'BucketProps',
      'CfnBucket.PolicyProperty',
    ]);
  });

  test('the filter keeps matching rows under their module and package, and a package or module name keeps all', () => {
    const view = packagesViewTree(loaded(...ALL), true);
    const match = (text: string, term: string) => text.toLowerCase().includes(term);
    const bucket = filterSidebarTree(view, ['bucketpolicy'], match);
    expect(texts(bucket)).toEqual(['aws-cdk-lib']);
    expect(texts(bucket[0].items)).toEqual(['aws_s3']);
    expect(texts(bucket[0].items![0].items)).toEqual(['BucketPolicy']);
    // A term naming the module is met by every row under it; one naming the package by every row of the package.
    const s3 = filterSidebarTree(view, ['interfaces.aws_s3'], match);
    expect(texts(s3[0].items)).toEqual(['interfaces.aws_s3']);
    expect(texts(s3[0].items![0].items)).toEqual(['IBucketRef']);
    for (const term of ['aws-s3tables-alpha', '@aws-cdk/aws-s3tables-alpha', 'AWS-S3TABLES-ALPHA']) {
      const alpha = filterSidebarTree(view, [term], match);
      expect(texts(alpha)).toEqual(['@aws-cdk/aws-s3tables-alpha']);
      expect(typeRowCount(alpha[0].items!)).toBe(1);
    }
    // A word many package or module ids share is no name: it keeps only the rows it matches.
    expect(filterSidebarTree(view, ['alpha'], match)).toEqual([]);
    expect(filterSidebarTree(view, ['aws'], match)).toEqual([]);
    expect(filterSidebarTree(view, ['aws_s'], match)).toEqual([]);
    expect(filterSidebarTree(view, ['s3tables'], match)).toEqual([]);
    // A module is named by any of the forms `namesModule` accepts.
    for (const term of ['aws_s3', 's3', 'S3']) {
      const s3rows = filterSidebarTree(view, [term], match);
      expect(texts(s3rows[0].items)).toEqual(['aws_s3', 'interfaces.aws_s3']);
      expect(typeRowCount(s3rows[0].items!)).toBe(7);
    }
    // A package term and a row term together.
    const both = filterSidebarTree(view, ['constructs', 'construct'], match);
    expect(texts(both)).toEqual(['constructs']);
  });

  test('a heading is pending until its own rows and every module row are loaded', () => {
    expect(packagesViewTree(skeleton()).every((pkg) => pkg.rowsPending)).toBe(true);
    const partial = packagesViewTree(loaded('lib.json'));
    // `aws-cdk-lib` has its own rows and `pipelines`, but `aws_s3` waits for s3.json.
    expect(find(partial, 'aws-cdk-lib').ownChunk).toBeUndefined();
    expect(find(partial, 'aws-cdk-lib').rowsPending).toBe(true);
    // `constructs` waits for its own chunk.
    expect(find(partial, 'constructs').rowsPending).toBe(true);
    const all = packagesViewTree(loaded(...ALL));
    expect(all.some((pkg) => pkg.rowsPending)).toBe(false);
    // The flag survives the filter's copy of a kept heading.
    const kept = filterSidebarTree(packagesViewTree(loaded('lib.json'), true), ['pipelines'], (t, term) =>
      t.toLowerCase().includes(term));
    expect(kept[0].rowsPending).toBe(true);
    // A module row whose chunk is pending and whose name the term does not name is dropped, not kept unsearched.
    expect(texts(kept[0].items)).toEqual(['pipelines']);
  });

  test('chunk lookups: a closed module row and a package own rows name the chunk they wait for', () => {
    const view = packagesViewTree(skeleton());
    expect(unloadedChunkForKey(view, 'aws-cdk-lib\u0000Modules\u0000aws_s3')).toBe('s3.json');
    expect(unloadedOwnChunkForKey(view, 'aws-cdk-lib')).toBe('lib.json');
    expect(unloadedOwnChunkForKey(packagesViewTree(loaded('lib.json')), 'aws-cdk-lib')).toBeUndefined();
  });

  test('stored folds under a module whose chunk is not loaded are kept', () => {
    const stored = ['aws-cdk-lib\u0000Modules\u0000aws_s3\u0000Types\u0000Others'];
    expect(retainedGroupKeys(packagesViewTree(skeleton()), stored).has(stored[0])).toBe(true);
  });

  test('a stored fold of a module that no longer exists is pruned, even while the package own rows load', () => {
    const dead = 'aws-cdk-lib\u0000Modules\u0000aws_gone';
    const deadKind = 'aws-cdk-lib\u0000Modules\u0000aws_gone\u0000Types\u0000Others';
    const live = 'aws-cdk-lib\u0000Modules\u0000aws_s3\u0000Types\u0000Others';
    const kept = retainedGroupKeys(packagesViewTree(skeleton()), [dead, deadKind, live]);
    expect(kept.has(dead)).toBe(false);
    expect(kept.has(deadKind)).toBe(false);
    // A fold under a module whose chunk is not loaded is still kept.
    expect(kept.has(live)).toBe(true);
  });

  test('stored folds under a package own rows are kept until those rows load', () => {
    const stored = ['aws-cdk-lib\u0000Types\u0000Others', 'constructs\u0000Types\u0000Mixins'];
    const kept = retainedGroupKeys(packagesViewTree(skeleton()), stored);
    expect(stored.every((key) => kept.has(key))).toBe(true);
    // Once loaded, a key that no longer exists is pruned.
    const loadedKept = retainedGroupKeys(packagesViewTree(loaded(...ALL)), stored);
    expect(loadedKept.has('aws-cdk-lib\u0000Types\u0000Others')).toBe(true);
    expect(loadedKept.has('constructs\u0000Types\u0000Mixins')).toBe(false);
  });

  test('treeHasLink says whether Locate current page has a target once the page chunk is here', () => {
    const view = packagesViewTree(loaded(...ALL));
    expect(treeHasLink(view, 'v2/docs/aws-cdk-lib.aws_s3.Bucket')).toBe(true);
    expect(treeHasLink(view, 'v2/docs/aws-cdk-lib.interfaces.aws_s3-readme')).toBe(false);
  });

  test('an untouched section keeps its derived rows when another chunk lands', () => {
    const base = loaded('s3.json');
    const one = packagesViewTree(base);
    const two = packagesViewTree(withChunk(base, 'lib.json', LIB_ITEMS));
    const s3 = (view: ApiSidebarNode[]) => find(find(view[0].items, 'Modules').items, 'aws_s3').items;
    expect(s3(two)).toBe(s3(one));
  });
});

describe('Overview rows the skeleton flags (moduleOverviews)', () => {
  // The skeleton above, with the overview flags docgen writes: `1` for a module whose overview page is not a row of
  // its section's chunk. The `interfaces` module and a mixins module are structural modules with a page; one scoped
  // package has no type at all, and one has every type in a submodule.
  function flagged(): ApiSidebarNode[] {
    const [framework, services] = skeleton();
    const [lib, constructs] = framework.items!;
    const s3 = services.items![0];
    return [
      {
        ...framework,
        items: [
          {
            ...lib,
            modules: ['@aws-cdk_metrics-facade-alpha', '@aws-cdk_mixins-preview', 'aws-cdk-lib', 'aws-cdk-lib.pipelines'],
            moduleFacts: ['', '', 'osn5', 'osn1'],
            moduleOverviews: '1100',
          },
          { ...constructs, moduleOverviews: '0' },
        ],
      },
      {
        ...services,
        items: [
          {
            ...s3,
            modules: [
              '@aws-cdk_aws-s3tables-alpha',
              '@aws-cdk_mixins-preview.aws_s3.mixins',
              'aws-cdk-lib.aws_s3',
              'aws-cdk-lib.interfaces.aws_s3',
            ],
            moduleFacts: ['osn1', '', 'osn6', 'osn1'],
            moduleOverviews: '0101',
          },
        ],
      },
    ];
  }
  const loadedFlagged = (...names: string[]): ApiSidebarNode[] =>
    names.reduce((tree, name) => withChunk(tree, name, CHUNKS[name]), flagged());
  const page = (id: string): string => `${DOCS}${id}-readme`;
  const overviewRow = (id: string): ApiSidebarNode => ({ text: 'Overview', link: page(id) });
  const moduleRow = (view: ApiSidebarNode[], pkg: string, name: string): ApiSidebarNode =>
    find(find(find(view, pkg).items, 'Modules').items, name);

  test('a package with an overview page and no type is a heading with a count of 0 and its Overview row', () => {
    const view = packagesViewTree(flagged());
    expect(texts(view)).toEqual([
      'aws-cdk-lib',
      'constructs',
      '@aws-cdk/aws-s3tables-alpha',
      '@aws-cdk/metrics-facade-alpha',
      '@aws-cdk/mixins-preview',
    ]);
    const facade = find(view, '@aws-cdk/metrics-facade-alpha');
    expect(facade.packageHeading).toBe(true);
    expect(facade.count).toBe(0);
    expect(facade.items).toEqual([overviewRow('@aws-cdk_metrics-facade-alpha')]);
    // Nothing of it sits in a chunk, so it waits for none.
    expect(facade.ownChunk).toBeUndefined();
    expect(facade.rowsPending).toBeUndefined();
  });

  test('a package whose types all sit in its modules has its Overview row above Modules', () => {
    const preview = find(packagesViewTree(flagged()), '@aws-cdk/mixins-preview');
    expect(texts(preview.items)).toEqual(['Overview', 'Modules']);
    expect(preview.items![0]).toEqual(overviewRow('@aws-cdk_mixins-preview'));
    expect(preview.ownChunk).toBeUndefined();
    // Its one module owns no row of a chunk either: the row is complete from the skeleton.
    const mixins = find(preview.items![1].items, 'aws_s3.mixins');
    expect(mixins.chunk).toBeUndefined();
    expect(mixins.count).toBe(0);
    expect(mixins.items).toEqual([overviewRow('@aws-cdk_mixins-preview.aws_s3.mixins')]);
    expect(preview.rowsPending).toBeUndefined();
  });

  test('a flagged module shows its Overview before its chunk is loaded, and still waits for the chunk', () => {
    const row = moduleRow(packagesViewTree(flagged()), 'aws-cdk-lib', 'interfaces.aws_s3');
    expect(row.chunk).toBe('s3.json');
    expect(row.count).toBe(1);
    expect(row.items).toEqual([overviewRow('aws-cdk-lib.interfaces.aws_s3')]);
    expect(isUnloadedChunk(row)).toBe(true);
    expect(unloadedChunkForKey(packagesViewTree(flagged()), 'aws-cdk-lib\u0000Modules\u0000interfaces.aws_s3')).toBe('s3.json');
    // A module whose page is a row of the chunk gets it from the chunk.
    const s3 = moduleRow(packagesViewTree(flagged()), 'aws-cdk-lib', 'aws_s3');
    expect(s3.items).toBeUndefined();
  });

  test('once loaded, Overview is the first row of the module, before Constructs and Types', () => {
    const view = packagesViewTree(loadedFlagged(...ALL));
    const row = moduleRow(view, 'aws-cdk-lib', 'interfaces.aws_s3');
    expect(row.chunk).toBeUndefined();
    expect(texts(row.items)).toEqual(['Overview', 'Types']);
    expect(row.items![0]).toEqual(overviewRow('aws-cdk-lib.interfaces.aws_s3'));
    // The count is the type rows alone.
    expect(row.count).toBe(1);
    expect(typeRowCount(row.items!)).toBe(1);
    expect(texts(moduleRow(view, 'aws-cdk-lib', 'aws_s3').items)).toEqual(['Overview', 'Constructs', 'Types']);
  });

  test('every overview page is the link of exactly one Overview row', () => {
    const overviews = (view: ApiSidebarNode[]) => links(view).filter((link) => link.endsWith('-readme')).sort();
    const pages = [
      '@aws-cdk_aws-s3tables-alpha',
      '@aws-cdk_metrics-facade-alpha',
      '@aws-cdk_mixins-preview',
      '@aws-cdk_mixins-preview.aws_s3.mixins',
      'aws-cdk-lib',
      'aws-cdk-lib.aws_s3',
      'aws-cdk-lib.interfaces.aws_s3',
      'aws-cdk-lib.pipelines',
      'constructs',
    ].map(page).sort();
    expect(overviews(packagesViewTree(loadedFlagged(...ALL)))).toEqual(pages);
    // Without the flags no row is added: a module with no overview page gets none.
    expect(overviews(packagesViewTree(loaded(...ALL)))).toEqual(
      ['@aws-cdk_aws-s3tables-alpha', 'aws-cdk-lib', 'aws-cdk-lib.aws_s3', 'aws-cdk-lib.pipelines', 'constructs'].map(page).sort(),
    );
  });

  test('while the filter is active a loaded module lists its Overview first, and an unloaded one lists nothing', () => {
    const flat = moduleRow2(packagesViewTree(loadedFlagged(...ALL), true), 'aws-cdk-lib', 'interfaces.aws_s3');
    expect(texts(flat.items)).toEqual(['Overview', 'IBucketRef']);
    const waiting = moduleRow2(packagesViewTree(flagged(), true), 'aws-cdk-lib', 'interfaces.aws_s3');
    expect(waiting.chunk).toBe('s3.json');
    expect(waiting.items).toBeUndefined();
  });

  test('Locate current page finds a flagged overview page', () => {
    const tree = flagged();
    const view = packagesViewTree(tree);
    expect(treeHasLink(view, 'v2/docs/aws-cdk-lib.interfaces.aws_s3-readme')).toBe(true);
    expect(treeHasLink(view, 'v2/docs/@aws-cdk_metrics-facade-alpha-readme')).toBe(true);
    // With every chunk here the rows are the same, and a module whose page is a row of its chunk has it too.
    const loadedView = packagesViewTree(loadedFlagged(...ALL));
    expect(treeHasLink(loadedView, 'v2/docs/aws-cdk-lib.interfaces.aws_s3-readme')).toBe(true);
    expect(treeHasLink(loadedView, 'v2/docs/@aws-cdk_metrics-facade-alpha-readme')).toBe(true);
    expect(treeHasLink(loadedView, 'v2/docs/@aws-cdk_mixins-preview.aws_s3.mixins-readme')).toBe(true);
    // A page no chunk owns has no row, so Locate stays in the showing view for it.
    expect(treeHasLink(loadedView, 'v2/docs/aws-construct-library')).toBe(false);
  });

  test('a page of a module that owns no row of a chunk waits for no chunk', () => {
    const tree = flagged();
    // The package with no type, and the one whose types all sit in its modules: the skeleton alone has their row.
    expect(chunkForPath(tree, 'v2/docs/@aws-cdk_metrics-facade-alpha-readme', 'v2/docs/')).toBeUndefined();
    expect(chunkForPath(tree, 'v2/docs/@aws-cdk_mixins-preview-readme', 'v2/docs/')).toBeUndefined();
    // A flagged module with types names the chunk that holds them, for its overview page too.
    expect(chunkForPath(tree, 'v2/docs/aws-cdk-lib.interfaces.aws_s3-readme', 'v2/docs/')).toBe('s3.json');
    expect(chunkForPath(tree, 'v2/docs/aws-cdk-lib.interfaces.aws_s3.IBucketRef', 'v2/docs/')).toBe('s3.json');
    // A page under a shorter stem of the same package still finds that stem's chunk.
    expect(chunkForPath(tree, 'v2/docs/aws-cdk-lib.App', 'v2/docs/')).toBe('lib.json');
  });

  // With the filter active the module rows follow the package's own rows, with no Modules part.
  function moduleRow2(view: ApiSidebarNode[], pkg: string, name: string): ApiSidebarNode {
    return find(find(view, pkg).items, name);
  }
});
