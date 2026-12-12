import {
  activeAncestorKeys,
  chunkForPath,
  filterSidebarTree,
  groupKey,
  headingFoldKey,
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
    construct('aws-cdk-lib.App', 'L3'),
    construct('aws-cdk-lib.Resource'),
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
        leaf('aws-cdk-lib.aws_s3.CfnBucket.PolicyProperty', { text: 'CfnBucket.PolicyProperty', label: 'PolicyProperty', kind: 'cfn-property' }),
        leaf('aws-cdk-lib.aws_s3.BucketProps', { kind: 'struct' }),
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
          moduleFacts: ['osn6', 'osn1'],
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
    expect(Object.fromEntries(lib)).toEqual({ 'aws-cdk-lib': 6, 'aws-cdk-lib.pipelines': 1 });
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
    expect(view.map((pkg) => pkg.count)).toEqual([14, 1, 1]);
    // The own rows wait for the chunk of the package's own module.
    expect(view.map((pkg) => pkg.ownChunk)).toEqual(['lib.json', 'constructs.json', 's3.json']);
    const modules = find(view[0].items, 'Modules');
    expect(modules.part).toBe(true);
    expect(modules.count).toBe(4);
    // The main library's own module is the first row, `Core`. The other module rows drop the package prefix and sort
    // in code point order; each is closed and shows the skeleton's count. A module names its chunk; `interfaces` is
    // the group row of `interfaces.aws_s3` and names none.
    expect(modules.items!.map((row) => [row.text, row.count, row.chunk, row.collapsed])).toEqual([
      ['Core', 6, 'lib.json', true],
      ['aws_s3', 6, 's3.json', true],
      ['interfaces', 1, undefined, true],
      ['pipelines', 1, 'lib.json', true],
    ]);
    expect(modules.items!.every((row) => row.packageModule && row.typeCount)).toBe(true);
    expect(modules.items!.filter((row) => row.items).map((row) => row.text)).toEqual(['interfaces']);
    const under = find(find(modules.items, 'interfaces').items, 'Modules').items!;
    expect(under.map((row) => [row.text, row.count, row.chunk, row.collapsed])).toEqual([['aws_s3', 1, 's3.json', true]]);
    expect(under.every((row) => row.packageModule && row.typeCount && !row.items)).toBe(true);
    // A package of one module has no Modules part.
    expect(view[1].items).toEqual([]);
  });

  test('aws-cdk-lib lists Overview and Modules; its own Constructs (L3, L2, L1, untagged) and Types are in Core', () => {
    const view = packagesViewTree(loaded('lib.json'));
    const lib = view[0];
    expect(lib.ownChunk).toBeUndefined();
    expect(texts(lib.items)).toEqual(['Overview', 'Modules']);
    expect(find(lib.items, 'Overview').link).toBe(`${DOCS}aws-cdk-lib-readme`);
    const core = find(lib.items, 'Modules').items![0];
    expect(core).toMatchObject({ text: 'Core', collapsed: true, typeCount: true, packageModule: true, count: 6 });
    expect(core.chunk).toBeUndefined();
    expect(texts(core.items)).toEqual(['Constructs', 'Types']);
    const constructs = find(core.items, 'Constructs');
    expect(constructs.count).toBe(4);
    expect(texts(constructs.items)).toEqual(['App', 'Stack', 'CfnOutput', 'Resource']);
    const types = find(core.items, 'Types');
    expect(types.count).toBe(2);
    expect(texts(types.items)).toEqual(['Classes']);
    expect(texts(find(types.items, 'Classes').items)).toEqual(['Arn', 'Token']);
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
    expect(texts(types.items)).toEqual(['Mixins', 'Structs']);
    expect(find(types.items, 'Structs').items!.map((row) => row.label ?? row.text)).toEqual(['BucketProps', 'PolicyProperty']);
    // A module without an overview page has no Overview row.
    const interfaces = find(find(modules.items, 'interfaces').items, 'Modules');
    expect(texts(find(interfaces.items, 'aws_s3').items)).toEqual(['Types']);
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
      'Resource',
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
    const core = 'aws-cdk-lib\u0000Modules\u0000Core\u0000Types\u0000Classes';
    // A fold key that names no group of the tree once aws-cdk-lib's own rows are loaded.
    const old = 'aws-cdk-lib\u0000Types\u0000Others';
    const stored = [core, old, 'constructs\u0000Types\u0000Mixins'];
    const kept = retainedGroupKeys(packagesViewTree(skeleton()), stored);
    expect(stored.every((key) => kept.has(key))).toBe(true);
    // Once loaded, a key that no longer exists is pruned.
    const loadedKept = retainedGroupKeys(packagesViewTree(loaded(...ALL)), stored);
    expect(loadedKept.has(core)).toBe(true);
    expect(loadedKept.has(old)).toBe(false);
    expect(loadedKept.has('constructs\u0000Types\u0000Mixins')).toBe(false);
  });

  test('a stored heading fold is kept while its heading is a group of the tree', () => {
    const pkgFold = headingFoldKey('aws-cdk-lib');
    const partFold = headingFoldKey(groupKey('aws-cdk-lib', 'Modules'));
    const gone = headingFoldKey(groupKey('aws-cdk-lib', 'Gone'));
    const kept = retainedGroupKeys(packagesViewTree(loaded(...ALL)), [pkgFold, partFold, gone]);
    expect(kept.has(pkgFold)).toBe(true);
    expect(kept.has(partFold)).toBe(true);
    expect(kept.has(gone)).toBe(false);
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
            moduleFacts: ['', '', 'osn6', 'osn1'],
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
  // A module row by its id without the package prefix: a dotted id is a row under the group of its first segment.
  const moduleRow = (view: ApiSidebarNode[], pkg: string, name: string): ApiSidebarNode => {
    const rows = find(find(view, pkg).items, 'Modules').items;
    const dot = name.indexOf('.');
    if (dot === -1) return find(rows, name);
    return find(find(find(rows, name.slice(0, dot)).items, 'Modules').items, name.slice(dot + 1));
  };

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
    const mixins = moduleRow(packagesViewTree(flagged()), '@aws-cdk/mixins-preview', 'aws_s3.mixins');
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
    const key = ['aws-cdk-lib', 'Modules', 'interfaces', 'Modules', 'aws_s3'].join('\u0000');
    expect(unloadedChunkForKey(packagesViewTree(flagged()), key)).toBe('s3.json');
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

  describe('modules grouped under their first segment', () => {
    const KEY = (...parts: string[]): string => parts.join('\u0000');
    const modulesOf = (view: ApiSidebarNode[], pkg: string): ApiSidebarNode => find(find(view, pkg).items, 'Modules');
    const child = (group: ApiSidebarNode, name: string): ApiSidebarNode => find(find(group.items, 'Modules').items, name);
    // The flagged skeleton with a mixins module of `aws_s3`: two rows of its own, and an overview page the flags name.
    function withMixins(): ApiSidebarNode[] {
      const [framework, services] = flagged();
      const s3 = services.items![0];
      return [
        framework,
        {
          ...services,
          items: [
            {
              ...s3,
              modules: [...s3.modules!, 'aws-cdk-lib.aws_s3.mixins'],
              moduleFacts: [...s3.moduleFacts!, 'osn2'],
              moduleOverviews: `${s3.moduleOverviews}1`,
            },
          ],
        },
      ];
    }

    test('a module id with a dot is a row under its first segment, and the list is the first segments', () => {
      const lib = modulesOf(packagesViewTree(flagged()), 'aws-cdk-lib');
      expect(texts(lib.items)).toEqual(['Core', 'aws_s3', 'interfaces', 'pipelines']);
      expect(lib.count).toBe(4);
      // No module is named `interfaces` here: the group has no page, waits for no chunk, and counts its children.
      const interfaces = find(lib.items, 'interfaces');
      expect(interfaces.packageModule).toBe(true);
      expect(interfaces.typeCount).toBe(true);
      expect(interfaces.collapsed).toBe(true);
      expect(interfaces.link).toBeUndefined();
      expect(interfaces.chunk).toBeUndefined();
      expect(isUnloadedChunk(interfaces)).toBe(false);
      expect(interfaces.count).toBe(1);
      expect(texts(interfaces.items)).toEqual(['Modules']);
      const part = find(interfaces.items, 'Modules');
      expect(part.part).toBe(true);
      expect(part.count).toBe(1);
      // The child shows its id after the first dot, keeps its whole name, and is the module row it was.
      const s3 = child(interfaces, 'aws_s3');
      expect(s3.moduleName).toBe('interfaces.aws_s3');
      expect(s3.packageModule).toBe(true);
      expect(s3.count).toBe(1);
      expect(s3.chunk).toBe('s3.json');
      expect(s3.items).toEqual([overviewRow('aws-cdk-lib.interfaces.aws_s3')]);
      // A module with no dot and no child is the row it was, with no second name.
      expect(find(lib.items, 'aws_s3').moduleName).toBeUndefined();
      expect(find(lib.items, 'aws_s3').count).toBe(6);
    });

    test('a group that is a module keeps its own rows, then lists its children; its count is the sum', () => {
      const tree = withMixins();
      const lib = modulesOf(packagesViewTree(tree), 'aws-cdk-lib');
      expect(texts(lib.items)).toEqual(['Core', 'aws_s3', 'interfaces', 'pipelines']);
      const s3 = find(lib.items, 'aws_s3');
      expect(s3.count).toBe(8);
      // Its own rows wait for its chunk; its children are here from the skeleton.
      expect(s3.chunk).toBe('s3.json');
      expect(texts(s3.items)).toEqual(['Modules']);
      const mixins = child(s3, 'mixins');
      expect(mixins.moduleName).toBe('aws_s3.mixins');
      expect(mixins.count).toBe(2);
      expect(mixins.items).toEqual([overviewRow('aws-cdk-lib.aws_s3.mixins')]);
      const loadedTree = withChunk(tree, 's3.json', CHUNKS['s3.json']);
      const loadedS3 = find(modulesOf(packagesViewTree(loadedTree), 'aws-cdk-lib').items, 'aws_s3');
      expect(loadedS3.chunk).toBeUndefined();
      expect(texts(loadedS3.items)).toEqual(['Overview', 'Constructs', 'Types', 'Modules']);
      expect(loadedS3.count).toBe(8);
      // The package counts every module once, grouped or not.
      expect(find(packagesViewTree(tree), 'aws-cdk-lib').count).toBe(16);
    });

    test('a group with no module of its own is a row with no page', () => {
      const preview = modulesOf(packagesViewTree(flagged()), '@aws-cdk/mixins-preview');
      expect(texts(preview.items)).toEqual(['aws_s3']);
      const group = preview.items![0];
      expect(group.link).toBeUndefined();
      expect(group.chunk).toBeUndefined();
      expect(group.count).toBe(0);
      const mixins = child(group, 'mixins');
      expect(mixins.moduleName).toBe('aws_s3.mixins');
      expect(mixins.items).toEqual([overviewRow('@aws-cdk_mixins-preview.aws_s3.mixins')]);
    });

    test('keys run through the group: the chunk a child waits for, and the path to the current page', () => {
      const view = packagesViewTree(flagged());
      const group = KEY('aws-cdk-lib', 'Modules', 'interfaces');
      const row = KEY(group, 'Modules', 'aws_s3');
      expect(unloadedChunkForKey(view, row)).toBe('s3.json');
      expect(unloadedChunkForKey(view, group)).toBeUndefined();
      const open = activeAncestorKeys(view, 'v2/docs/aws-cdk-lib.interfaces.aws_s3-readme');
      expect(open.has(group)).toBe(true);
      expect(open.has(KEY(group, 'Modules'))).toBe(true);
      expect(open.has(row)).toBe(true);
      // A stored fold under a child whose chunk is not here is kept, as under any module row.
      const stored = [KEY(row, 'Types', 'Others')];
      expect([...retainedGroupKeys(view, stored)]).toContain(stored[0]);
    });

    test('the flat form keeps one row per module under its whole name', () => {
      const lib = find(packagesViewTree(flagged(), true), 'aws-cdk-lib');
      expect(texts(lib.items)).toContain('interfaces.aws_s3');
      expect(texts(lib.items)).not.toContain('interfaces');
      expect(find(lib.items, 'interfaces.aws_s3').moduleName).toBeUndefined();
    });

    test('a group row keeps its identity when a chunk of another section lands', () => {
      const tree = flagged();
      const before = find(modulesOf(packagesViewTree(tree), 'aws-cdk-lib').items, 'interfaces');
      const after = find(modulesOf(packagesViewTree(withChunk(tree, 'lib.json', CHUNKS['lib.json'])), 'aws-cdk-lib').items, 'interfaces');
      expect(after).toBe(before);
    });
  });

  // With the filter active the module rows follow the package's own rows, with no Modules part.
  function moduleRow2(view: ApiSidebarNode[], pkg: string, name: string): ApiSidebarNode {
    return find(find(view, pkg).items, name);
  }
});
