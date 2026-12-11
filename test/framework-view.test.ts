import {
  filterSidebarTree,
  frameworkChunks,
  frameworkCoreItems,
  frameworkViewTree,
  locateOutsideView,
  treeHasLink,
  unlistedFrameworkModules,
  withChunk,
  type ApiSidebarNode,
} from '../docs/.vitepress/theme/api-sidebar.js';
import { FRAMEWORK_NAV } from '../src/docgen/framework-nav.js';
import { FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES } from '../src/framework-view.js';

// The Framework view (docs/adr/2026-11-30-explorer-framework-view.md): the hand-kept order in
// src/framework-view.ts, and the tree api-sidebar.ts derives from the Framework section's chunks.
// The fixture is a small generated-shaped tree; test/api-layout.test.ts checks the same functions
// against the real generated skeleton and chunks.

const DOCS = '/v2/docs/';

function leaf(id: string, extra: Partial<ApiSidebarNode> = {}): ApiSidebarNode {
  return { text: id.split('.').pop()!, link: `${DOCS}${id}`, kind: 'class', ...extra };
}
function construct(id: string, level: 'L1' | 'L2' = 'L2'): ApiSidebarNode {
  return leaf(id, { kind: 'construct', level });
}
function overview(id: string): ApiSidebarNode {
  return { text: 'Overview', link: `${DOCS}${id}-readme` };
}
function kindGroup(text: string, items: ApiSidebarNode[]): ApiSidebarNode {
  return { text, kindGroup: true, collapsed: true, items };
}

// The main library's chunk: its own types, two nested modules and a scoped package the view leaves out.
const LIB_ITEMS: ApiSidebarNode[] = [
  overview('aws-cdk-lib'),
  kindGroup('Constructs', [
    construct('aws-cdk-lib.App'),
    construct('aws-cdk-lib.Stack'),
    construct('aws-cdk-lib.CfnResource', 'L1'),
    construct('aws-cdk-lib.CfnOutput', 'L1'),
    construct('aws-cdk-lib.CfnHook', 'L1'),
  ]),
  kindGroup('Others', [
    leaf('aws-cdk-lib.Token'),
    leaf('aws-cdk-lib.Duration'),
    leaf('aws-cdk-lib.Arn'),
    leaf('aws-cdk-lib.Annotations'),
    { text: 'Type index', link: `${DOCS}aws-cdk-lib-types` },
  ]),
  {
    text: 'aws-cdk-lib.region_info',
    collapsed: true,
    modules: ['aws-cdk-lib.region_info'],
    items: [overview('aws-cdk-lib.region_info'), kindGroup('Others', [leaf('aws-cdk-lib.region_info.Fact')])],
  },
  {
    text: 'aws-cdk-lib.pipelines',
    collapsed: true,
    modules: ['aws-cdk-lib.pipelines'],
    items: [
      overview('aws-cdk-lib.pipelines'),
      {
        text: 'CodePipeline',
        collapsed: true,
        items: [construct('aws-cdk-lib.pipelines.CodePipeline'), kindGroup('Others', [leaf('aws-cdk-lib.pipelines.CodePipelineProps')])],
      },
    ],
  },
  {
    text: '@aws-cdk/integ-tests-alpha',
    collapsed: true,
    modules: ['@aws-cdk_integ-tests-alpha'],
    items: [overview('@aws-cdk_integ-tests-alpha'), construct('@aws-cdk_integ-tests-alpha.IntegTest')],
  },
];
const TRIGGERS_ITEMS: ApiSidebarNode[] = [
  overview('aws-cdk-lib.triggers'),
  { text: 'Trigger', collapsed: true, items: [construct('aws-cdk-lib.triggers.Trigger'), kindGroup('Others', [leaf('aws-cdk-lib.triggers.TriggerProps')])] },
];
const CONSTRUCTS_ITEMS: ApiSidebarNode[] = [
  overview('constructs'),
  kindGroup('Constructs', [construct('constructs.Construct')]),
  kindGroup('Others', [leaf('constructs.IMixin', { kind: 'interface' })]),
  kindGroup('Others', [leaf('constructs.Node'), leaf('constructs.Dependable')]),
];
const SKELETON: ApiSidebarNode[] = [
  {
    text: 'Framework',
    section: true,
    collapsed: false,
    items: [
      { text: 'aws-cdk-lib', collapsed: true, modules: ['aws-cdk-lib', 'aws-cdk-lib.region_info', 'aws-cdk-lib.pipelines', '@aws-cdk_integ-tests-alpha'], chunk: 'lib' },
      { text: 'aws-cdk-lib.triggers', collapsed: true, modules: ['aws-cdk-lib.triggers'], label: 'Triggers', chunk: 'triggers' },
      { text: 'constructs', collapsed: true, modules: ['constructs'], chunk: 'constructs' },
    ],
  },
  {
    text: 'Services',
    section: true,
    collapsed: false,
    items: [{ text: 'S3', collapsed: true, modules: ['aws-cdk-lib.aws_s3'], chunk: 's3', facts: 'osn1' }],
  },
];
const GROUPS = [
  { title: 'App structure', members: ['App', 'Stack', 'Missing'] },
  { title: 'Resources', members: ['CfnResource'] },
  { title: 'Values and tools', members: ['Duration', 'Token'] },
  { title: 'Nothing documented', members: ['Gone'] },
];
const MODULES = [
  { section: 'aws-cdk-lib.triggers', label: 'Triggers' },
  { section: 'aws-cdk-lib.pipelines', label: 'CDK Pipelines' },
  { section: 'aws-cdk-lib.region_info', label: 'Region information' },
  { section: 'aws-cdk-lib.absent', label: 'Not in this build' },
];

function loaded(): ApiSidebarNode[] {
  let tree = withChunk(SKELETON, 'lib', LIB_ITEMS);
  tree = withChunk(tree, 'triggers', TRIGGERS_ITEMS);
  return withChunk(tree, 'constructs', CONSTRUCTS_ITEMS);
}
function links(nodes: readonly ApiSidebarNode[]): string[] {
  return nodes.flatMap((node) => (node.items?.length ? links(node.items) : node.link ? [node.link] : []));
}
const texts = (nodes: readonly ApiSidebarNode[] | undefined) => (nodes ?? []).map((node) => node.text);

describe('the data file', () => {
  test('Core opens to four groups in a fixed order, the modules come most used first', () => {
    expect(FRAMEWORK_CORE_GROUPS.map((group) => group.title)).toEqual([
      'App structure',
      'Resources',
      'CloudFormation',
      'Values and tools',
    ]);
    expect(FRAMEWORK_CORE_GROUPS[0].members).toEqual(['App', 'Stage', 'Stack', 'NestedStack']);
    expect(FRAMEWORK_MODULES.map((module) => module.section)).toEqual([
      'aws-cdk-lib.custom_resources',
      'aws-cdk-lib.assertions',
      'aws-cdk-lib.triggers',
      'aws-cdk-lib.pipelines',
      'aws-cdk-lib.cloudformation_include',
      'aws-cdk-lib.region_info',
      'aws-cdk-lib.cloud_assembly_schema',
      'aws-cdk-lib.cx_api',
    ]);
  });

  test('a module label the generated sidebar also carries is the same here', () => {
    // Docgen labels three modules in the skeleton (`Testing` for `aws-cdk-lib.assertions`); the view's label for the
    // same section must not drift from it.
    for (const entry of FRAMEWORK_NAV.topLevel) {
      if (entry.label === undefined) continue;
      const module = FRAMEWORK_MODULES.find((m) => m.section === entry.section);
      expect(module?.label).toBe(entry.label);
    }
  });

  test('no member and no module is listed twice', () => {
    const members = FRAMEWORK_CORE_GROUPS.flatMap((group) => group.members);
    expect(new Set(members).size).toBe(members.length);
    const sections = FRAMEWORK_MODULES.map((module) => module.section);
    expect(new Set(sections).size).toBe(sections.length);
    for (const module of FRAMEWORK_MODULES) expect(module.section.startsWith('aws-cdk-lib.')).toBe(true);
  });
});

describe('frameworkCoreItems', () => {
  test('lists the groups in the listed order, then the other constructs, then the other types once each', () => {
    const items = frameworkCoreItems(LIB_ITEMS, GROUPS);
    expect(texts(items)).toEqual(['App structure', 'Resources', 'Values and tools', 'Constructs', 'Types']);
    // A group lists the members the build documents, in the listed order (not A to Z); a group with none is gone.
    expect(texts(items[0].items)).toEqual(['App', 'Stack']);
    expect(items[0]).toMatchObject({ part: true, count: 2 });
    expect(texts(items[2].items)).toEqual(['Duration', 'Token']);
    // The other constructs in level order, A to Z inside each level; a grouped one is not repeated.
    expect(texts(items[3].items)).toEqual(['CfnHook', 'CfnOutput']);
    expect(items[3]).toMatchObject({ part: true, count: 2 });
    // The other types as closed kind groups, A to Z, the kind-less `Type index` row last and not counted.
    expect(items[4]).toMatchObject({ part: true, count: 2 });
    expect(items[4].items![0]).toMatchObject({ text: 'Classes', kindGroup: true, collapsed: true, count: 2 });
    expect(texts(items[4].items![0].items)).toEqual(['Annotations', 'Arn', 'Type index']);
    // The nested modules and the scoped package are not Core's rows.
    const all = links(items);
    expect(all).not.toContain(`${DOCS}aws-cdk-lib.region_info.Fact`);
    expect(all).not.toContain(`${DOCS}@aws-cdk_integ-tests-alpha.IntegTest`);
    expect(new Set(all).size).toBe(all.length);
  });

  test('flat: group members, then constructs, then types, with no sub-headings', () => {
    expect(texts(frameworkCoreItems(LIB_ITEMS, GROUPS, true))).toEqual([
      'App', 'Stack', 'CfnResource', 'Duration', 'Token', 'CfnHook', 'CfnOutput', 'Annotations', 'Arn', 'Type index',
    ]);
  });
});

describe('frameworkViewTree', () => {
  test('is empty before the skeleton is loaded', () => {
    expect(frameworkViewTree([], GROUPS, MODULES)).toEqual([]);
  });

  test('names the chunks the view fetches, in skeleton order', () => {
    expect(frameworkChunks(SKELETON)).toEqual(['lib', 'triggers', 'constructs']);
  });

  test('Locate current page leaves the view for a page that is no row of it, and stays for one that is', () => {
    const tree = loaded();
    const view = frameworkViewTree(tree, GROUPS, MODULES);
    const outside = (path: string, settled: (chunk: string) => boolean = () => true) =>
      locateOutsideView('framework', tree, view, `v2/docs/${path}`, 'v2/docs/', settled);
    // A page that has a row stays.
    expect(outside('aws-cdk-lib.Stack')).toBe(false);
    expect(outside('aws-cdk-lib-readme')).toBe(false);
    expect(outside('aws-cdk-lib.triggers.Trigger')).toBe(false);
    expect(outside('constructs.Construct')).toBe(false);
    // A service page and a scoped package's page are in no part of the view: Locate goes to Packages.
    expect(outside('aws-cdk-lib.aws_s3.Bucket')).toBe(true);
    expect(outside('@aws-cdk_integ-tests-alpha.IntegTest')).toBe(true);
  });

  test('Locate current page leaves the view when the list the page depends on failed, and waits while it loads', () => {
    // Only the constructs chunk landed: the library's rows are missing, so `aws-cdk-lib.Stack` has no row.
    const tree = withChunk(SKELETON, 'constructs', CONSTRUCTS_ITEMS);
    const view = frameworkViewTree(tree, GROUPS, MODULES);
    const outside = (path: string, settled: (chunk: string) => boolean) =>
      locateOutsideView('framework', tree, view, `v2/docs/${path}`, 'v2/docs/', settled);
    // The library chunk failed (settled, with no rows): the page counts as not in the view.
    expect(outside('aws-cdk-lib.Stack', () => true)).toBe(true);
    // A Framework chunk still on its way: a page it owns is not sent away yet.
    expect(outside('aws-cdk-lib.Stack', (chunk) => chunk === 'constructs')).toBe(false);
    // A scoped package's page is never a row of the view, so it does not wait for the other chunks.
    expect(outside('@aws-cdk_integ-tests-alpha.IntegTest', (chunk) => chunk !== 'constructs')).toBe(true);
    // A page no Framework chunk owns leaves at once.
    expect(outside('aws-cdk-lib.aws_s3.Bucket', () => false)).toBe(true);
  });

  test('two library headings over Overview and Modules, Core first, and the constructs rows', () => {
    const tree = frameworkViewTree(loaded(), GROUPS, MODULES);
    expect(tree.map((node) => [node.text, node.library])).toEqual([
      ['AWS CDK Library', 'aws-cdk-lib'],
      ['Constructs library', 'constructs'],
    ]);
    const lib = tree[0].items!;
    expect(texts(lib)).toEqual(['Overview', 'Modules']);
    expect(lib[0].link).toBe(`${DOCS}aws-cdk-lib-readme`);
    // Core is the first module row and counts its type rows: 3 grouped constructs, 2 grouped types, 2 other
    // constructs, 2 other types.
    const core = lib[1].items![0];
    expect(core).toMatchObject({ text: 'Core', collapsed: true, typeCount: true, count: 9 });
    expect(core.chunk).toBeUndefined();
    expect(texts(core.items)).toEqual(['App structure', 'Resources', 'Values and tools', 'Constructs', 'Types']);
    // Then the modules in the data-file order, a module of its own chunk and nested ones alike; one the build lacks
    // is skipped. The part counts Core too.
    expect(lib[1]).toMatchObject({ text: 'Modules', part: true, count: 4 });
    const modules = lib[1].items!.slice(1);
    expect(modules.map((node) => [node.text, node.label, node.subtext, node.count])).toEqual([
      ['aws-cdk-lib.triggers', 'Triggers', 'triggers', 2],
      ['aws-cdk-lib.pipelines', 'CDK Pipelines', 'pipelines', 2],
      ['aws-cdk-lib.region_info', 'Region information', 'region_info', 1],
    ]);
    for (const module of modules) expect(module).toMatchObject({ collapsed: true, typeCount: true });
    // An open module: Overview, Constructs (when it has any), Types as closed kind groups.
    expect(texts(modules[0].items)).toEqual(['Overview', 'Constructs', 'Types']);
    expect(texts(modules[2].items)).toEqual(['Overview', 'Types']);
    // The constructs library: the same three parts under its heading.
    const constructs = tree[1].items!;
    expect(texts(constructs)).toEqual(['Overview', 'Constructs', 'Types']);
    expect(texts(constructs[2].items)).toEqual(['Interfaces', 'Classes']);
  });

  test('every Framework page except the scoped packages is a row, once', () => {
    const tree = loaded();
    const rows = links(frameworkViewTree(tree, GROUPS, MODULES));
    const framework = tree[0].items!.flatMap((section) =>
      (section.items ?? []).filter((node) => !node.text.startsWith('@')),
    );
    expect(rows.sort()).toEqual(links(framework).sort());
    expect(new Set(rows).size).toBe(rows.length);
    expect(rows).not.toContain(`${DOCS}@aws-cdk_integ-tests-alpha.IntegTest`);
  });

  test('a module row whose own chunk is not here yet names it and shows no count', () => {
    const tree = frameworkViewTree(withChunk(SKELETON, 'lib', LIB_ITEMS), GROUPS, MODULES);
    const lib = tree[0].items!;
    expect(lib[1].items![0]).toMatchObject({ text: 'Core', count: 9 });
    expect(lib[1].items![0].chunk).toBeUndefined();
    const triggers = lib[1].items![1];
    expect(triggers).toMatchObject({ text: 'aws-cdk-lib.triggers', label: 'Triggers', chunk: 'triggers' });
    expect(triggers.count).toBeUndefined();
    expect(triggers.items).toBeUndefined();
    // A nested module comes with the main chunk and never names one.
    expect(lib[1].items![2].chunk).toBeUndefined();
    expect(tree[1]).toMatchObject({ text: 'Constructs library', chunk: 'constructs' });
    expect(tree[1].items).toBeUndefined();
  });

  test('a library heading whose own chunk is not here yet names it and lists nothing', () => {
    // Before the main chunk: its heading names the chunk; the constructs library is unaffected.
    const bare = frameworkViewTree(withChunk(SKELETON, 'constructs', CONSTRUCTS_ITEMS), GROUPS, MODULES);
    expect(bare[0]).toMatchObject({ text: 'AWS CDK Library', library: 'aws-cdk-lib', chunk: 'lib' });
    expect(bare[0].items).toBeUndefined();
    expect(texts(bare[1].items)).toEqual(['Overview', 'Constructs', 'Types']);
    expect(frameworkViewTree(SKELETON, GROUPS, MODULES).map((node) => node.chunk)).toEqual(['lib', 'constructs']);
  });

  test('flat: fold rows hold one flat list each and the module rows sit under the heading', () => {
    const tree = frameworkViewTree(loaded(), GROUPS, MODULES, true);
    const lib = tree[0].items!;
    expect(texts(lib)).toEqual(['Overview', 'Core', 'aws-cdk-lib.triggers', 'aws-cdk-lib.pipelines', 'aws-cdk-lib.region_info']);
    expect(lib[1].items!.every((node) => node.link !== undefined)).toBe(true);
    expect(texts(lib[2].items)).toEqual(['Overview', 'Trigger', 'TriggerProps']);
    expect(texts(tree[1].items)).toEqual(['Overview', 'Construct', 'IMixin', 'Dependable', 'Node']);
  });

  test('the filter keeps a fold row with matching rows, a fold row whose name matches with all, and never a bare heading', () => {
    const tree = frameworkViewTree(loaded(), GROUPS, MODULES, true);
    const matches = (text: string, term: string) => text.toLowerCase().includes(term);
    // `stack` matches a Core row only: the Constructs library heading goes, Core keeps the one row.
    const stack = filterSidebarTree(tree, ['stack'], matches);
    expect(texts(stack)).toEqual(['AWS CDK Library']);
    expect(texts(stack[0].items)).toEqual(['Core']);
    expect(texts(stack[0].items![0].items)).toEqual(['Stack']);
    // A module's label or its shown id keeps all of its rows; the full section name, which the row never shows,
    // is no match, so `aws-cdk-lib` finds no module by name.
    const pipelines = filterSidebarTree(tree, ['pipelines'], matches);
    expect(texts(pipelines[0].items)).toEqual(['aws-cdk-lib.pipelines']);
    expect(texts(pipelines[0].items![0].items)).toEqual(['Overview', 'CodePipeline', 'CodePipelineProps']);
    const label = filterSidebarTree(tree, ['information'], matches);
    expect(texts(label[0].items)).toEqual(['aws-cdk-lib.region_info']);
    expect(texts(label[0].items![0].items)).toEqual(['Overview', 'Fact']);
    expect(filterSidebarTree(tree, ['aws-cdk-lib'], matches)).toEqual([]);
    // The library heading's own name is no match: `library` finds nothing.
    expect(filterSidebarTree(tree, ['library'], matches)).toEqual([]);
    // A row of the constructs library is listed under its heading.
    const node = filterSidebarTree(tree, ['node'], matches);
    expect(node.map((n) => n.text)).toEqual(['Constructs library']);
    expect(texts(node[0].items)).toEqual(['Node']);
  });

  test('treeHasLink says whether Locate current page has a target', () => {
    const tree = frameworkViewTree(loaded(), GROUPS, MODULES);
    expect(treeHasLink(tree, 'v2/docs/aws-cdk-lib.Stack')).toBe(true);
    expect(treeHasLink(tree, 'v2/docs/aws-cdk-lib-readme')).toBe(true);
    expect(treeHasLink(tree, 'v2/docs/aws-cdk-lib.pipelines.CodePipelineProps')).toBe(true);
    expect(treeHasLink(tree, 'v2/docs/constructs.Node')).toBe(true);
    expect(treeHasLink(tree, 'v2/docs/aws-cdk-lib.aws_s3.Bucket')).toBe(false);
    expect(treeHasLink(tree, 'v2/docs/@aws-cdk_integ-tests-alpha.IntegTest')).toBe(false);
  });

  test('the cached tree is rebuilt when the data lists change', () => {
    const tree = loaded();
    const first = frameworkViewTree(tree, GROUPS, MODULES);
    expect(frameworkViewTree(tree, GROUPS, MODULES)).toBe(first);
    const fewer = frameworkViewTree(tree, GROUPS, MODULES.slice(0, 1));
    expect(fewer).not.toBe(first);
    expect(texts(fewer[0].items![1].items)).toEqual(['Core', 'aws-cdk-lib.triggers']);
    expect(frameworkViewTree(withChunk(tree, 'lib', [...LIB_ITEMS]), GROUPS, MODULES)).not.toBe(first);
  });

  test('unlistedFrameworkModules names a main-library module the data file does not know', () => {
    const tree = loaded();
    expect(unlistedFrameworkModules(tree, MODULES)).toEqual([]);
    expect(unlistedFrameworkModules(tree, MODULES.slice(0, 2))).toEqual(['aws-cdk-lib.region_info']);
    // A module shipped as a Framework section of its own is reported too, from the skeleton alone.
    expect(unlistedFrameworkModules(tree, MODULES.slice(1))).toEqual(['aws-cdk-lib.triggers']);
    expect(unlistedFrameworkModules(SKELETON, MODULES)).toEqual([]);
    expect(unlistedFrameworkModules(SKELETON, MODULES.slice(1))).toEqual(['aws-cdk-lib.triggers']);
  });
});
