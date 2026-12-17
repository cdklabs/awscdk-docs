import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { gzipSync } from 'zlib';
import { hashedAssetPath } from './hashed-assets.js';
import { buildPackageSidebar, decodePackageModules } from '../docs/.vitepress/theme/api-sidebar-package.js';
import {
  chunkNames,
  frameworkChunks,
  frameworkViewTree,
  packagesViewTree,
  typeRowCount,
  serviceViewItems,
  unlistedFrameworkModules,
  withChunk,
  type ApiSidebarNode,
  servicesViewTree,
  withFilterSettings,
  rankedListView,
  normalizePath,
} from '../docs/.vitepress/theme/api-sidebar.js';
import { moreResults } from '../docs/.vitepress/theme/explorer-filter-results';
import {
  DEFAULT_FILTER_SETTINGS,
  FilterSettings,
  keepsFact,
  keepsRow,
  showAllSettings,
} from '../docs/.vitepress/theme/explorer-filter-settings';
import { assetHash } from '../src/docgen/asset-hash.js';
import { generateDocs } from '../src/docgen/index.js';
import { renderExpandableProps, renderTypeMetadata, TypeMetadataRow } from '../src/docgen/layout.js';
import { FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES } from '../src/framework-view.js';
import { constructCount, decodeFactCounts, rowPageId, serviceRows, sumFactCounts } from '../src/sidebar-rows.js';

const ROOT = resolve(import.meta.dirname, '..');
// Gzip growth the filter facts may add: the row facts to the chunks (largest and all), the Services `facts` to the
// skeleton. The ADRs hold the measured figures. The Services `facts` (construct and type rows of each service) measure
// 1.104 on this test build and 1.1199 to 1.1201 on a full `npx projen docs:generate` of aws-cdk-lib 2.279.0, so their
// bound covers both with headroom.
const FACTS_CHUNK_FACTOR = 1.05;
const SERVICE_FACTS_FACTOR = 1.13;
// Gzip growth the represented resource on construct leaves may add to the chunks (largest and all).
const RESOURCE_CHUNK_FACTOR = 1.05;

const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

describe('API page layout', () => {
  let tmp: string;
  let outDir: string;
  let publicDir: string;

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'api-layout-'));
    outDir = join(tmp, 'modules');
    publicDir = join(tmp, 'public');
    // Two scoped packages for the Packages view: one whose rows sit in a service section with `aws-cdk-lib`
    // modules (CodeStar), and one nested under `aws-cdk-lib` in the Framework section.
    generateDocs(
      { modules: ['aws-cdk-lib', 'constructs', '@aws-cdk/aws-codestar-alpha', '@aws-cdk/integ-tests-alpha'] },
      { outDir, publicDir, packageRoot: ROOT, languages: ['ts'] },
    );
  });

  afterAll(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  describe('lazy API sidebar asset', () => {
    test('emits the sidebar tree as a served static asset', () => {
      const assetFile = hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar');
      expect(existsSync(assetFile)).toBe(true);
      const tree = JSON.parse(readFileSync(assetFile, 'utf-8'));
      expect(Array.isArray(tree)).toBe(true);
      // Framework and Services are the two top-level groupings; the Core
      // group leads Framework, grouping the foundational constructs/core/
      // assets types, and every aws_* service module sits under Services.
      // Framework headings are package-qualified module names.
      expect(tree.map((t: { text: string }) => t.text)).toEqual(['Framework', 'Services']);
      expect(tree[0].items[0].text).toBe('aws-cdk-lib');
      const frameworkSections = tree[0].items.map((s: { text: string }) => s.text);
      // `aws-cdk-lib.pipelines` is not on the curated top level: it nests under `aws-cdk-lib`, whose skeleton
      // node lists its page stem so the chunk is still found.
      expect(frameworkSections).not.toContain('aws-cdk-lib.pipelines');
      expect(tree[0].items[0].modules).toContain('aws-cdk-lib.pipelines');
      expect(frameworkSections).not.toContain('Pipelines');
      expect(frameworkSections.some((s: string) => s.startsWith('S3'))).toBe(false);
      const serviceSections = tree[1].items.map((s: { text: string }) => s.text);
      expect(serviceSections).toContain('S3');
      expect(serviceSections).toContain('Lambda');
      expect(serviceSections).not.toContain('Core');
      expect(serviceSections).not.toContain('aws-cdk-lib');
      expect(serviceSections.length).toBeGreaterThan(100);
    });

    test('one file holds every chunk, named by the skeleton and keyed by chunk file name', () => {
      const dir = join(publicDir, 'api-sidebar');
      const skeleton = JSON.parse(readFileSync(hashedAssetPath(dir, 'sidebar'), 'utf-8'));
      const bundle = JSON.parse(readFileSync(join(dir, skeleton[0].allChunks), 'utf-8'));
      const files = skeleton.flatMap((root: any) => root.items).map((s: any) => s.chunk);
      expect(Object.keys(bundle)).toEqual(files);
      for (const file of files) {
        expect(bundle[file]).toEqual(JSON.parse(readFileSync(join(dir, 'chunks', file), 'utf-8')));
      }
    });

    test('the served skeleton plus its chunks reassemble the generated modules tree', () => {
      const skeleton = JSON.parse(readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar'), 'utf-8'));
      const generated = JSON.parse(readFileSync(join(outDir, 'sidebar.json'), 'utf-8'));
      // The skeleton holds no section items: each section names its chunk file instead.
      const sections = [...skeleton[0].items, ...skeleton[1].items];
      expect(sections.every((s: any) => s.items === undefined && typeof s.chunk === 'string')).toBe(true);
      expect(new Set(sections.map((s: any) => s.chunk)).size).toBe(sections.length);
      // Putting every chunk back yields exactly the canonical tree. The skeleton's own additions come off first:
      // the package table and the `allChunks` file name on the first root, and the construct and type `facts` on
      // every Services section (the Explorer's Services view counts them on a closed row); Framework sections carry
      // none; and the module `moduleFacts` and `moduleOverviews` on every section (the Explorer's Packages view counts
      // the rows and adds the Overview rows before any chunk is loaded).
      const served = ({ chunk, facts: _facts, moduleFacts: _moduleFacts, moduleOverviews: _overviews, ...section }: any) => ({
        ...section,
        items: JSON.parse(readFileSync(join(publicDir, 'api-sidebar', 'chunks', chunk), 'utf-8')),
      });
      const rebuilt = skeleton.map(({ packageModules: _packageModules, allChunks: _allChunks, ...root }: any) => ({
        ...root,
        items: root.items.map(served),
      }));
      expect(rebuilt).toEqual(generated);
      expect(skeleton[0].items.every((s: any) => s.facts === undefined)).toBe(true);
      expect(skeleton[1].items.every((s: any) => typeof s.facts === 'string')).toBe(true);
      // The count is the number of construct and type rows the client lists once the chunk is open: the rows
      // with a `kind` in the parts the Services view builds from the generated chunk (Overview, module and
      // `Type index` rows have none). Docgen and the client share the rule (src/sidebar-rows.ts); this pins the two
      // on the generated data.
      for (const section of skeleton[1].items) {
        const items = JSON.parse(readFileSync(join(publicDir, 'api-sidebar', 'chunks', section.chunk), 'utf-8'));
        const listed = typeRowCount(serviceViewItems(items, false, true));
        const count = sumFactCounts(decodeFactCounts(section.facts));
        expect([section.text, count]).toEqual([section.text, listed]);
        expect(count).toBeGreaterThanOrEqual(constructCount(items));
      }
    });

    test('a closed service counts the construct and type rows each construct setting keeps, as the open list does', () => {
      const skeleton = JSON.parse(readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar'), 'utf-8'));
      const s3 = skeleton[1].items.find((section: any) => section.text === 'S3');
      const items = JSON.parse(readFileSync(join(publicDir, 'api-sidebar', 'chunks', s3.chunk), 'utf-8'));
      const rows = serviceRows(items);
      // The 16, 6 and 14 construct rows of each setting, plus the 17 type rows the defaults keep.
      const expected = { 'all': 33, 'l2': 23, 'l2-or-uncovered-l1': 31 } as const;
      for (const [setting, n] of Object.entries(expected)) {
        const settings: FilterSettings = { ...DEFAULT_FILTER_SETTINGS, constructs: setting as FilterSettings['constructs'] };
        const closed = sumFactCounts(decodeFactCounts(s3.facts), (key) => keepsFact(key, settings));
        const open =
          rows.constructs.filter((row: any) => keepsRow(row, undefined, settings)).length +
          [...rows.kinds].reduce(
            (sum, [kind, list]) => sum + list.filter((row: any) => row.kind && keepsRow(row, kind, settings)).length,
            0,
          );
        expect([setting, closed, open]).toEqual([setting, n, n]);
      }
    });

    test('the package view regroups every generated page exactly once', () => {
      const skeleton = JSON.parse(readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar'), 'utf-8'));
      const generated = JSON.parse(readFileSync(join(outDir, 'sidebar.json'), 'utf-8'));
      const sections = skeleton.flatMap((root: any) => root.items);
      const chunks = new Map<string, any[]>(sections.map((section: any) => [
        section.chunk,
        JSON.parse(readFileSync(join(publicDir, 'api-sidebar', 'chunks', section.chunk), 'utf-8')),
      ]));
      const packageModules = decodePackageModules(skeleton[0].packageModules, skeleton, '/v2/');
      const packageTree = buildPackageSidebar(
        packageModules,
        skeleton,
        chunks,
        '/v2/',
      );
      const pageLinks = (tree: any[]): string[] => {
        const links: string[] = [];
        const visit = (nodes: any[]): void => nodes.forEach((node) => {
          if (node.link && node.link !== '/v2/') links.push(node.link);
          if (node.items) visit(node.items);
        });
        visit(tree);
        return links;
      };
      const serviceLinks = pageLinks(generated).sort();
      const packageLinks = pageLinks(packageTree).sort();
      const serviceSet = new Set(serviceLinks);
      const packageSet = new Set(packageLinks);

      expect({
        missing: serviceLinks.filter((link) => !packageSet.has(link)),
        extra: packageLinks.filter((link) => !serviceSet.has(link)),
        duplicates: packageLinks.filter((link, index) => packageLinks.indexOf(link) !== index),
      }).toEqual({ missing: [], extra: [], duplicates: [] });
      expect(packageModules.length).toBeGreaterThan(100);
      expect(skeleton.slice(1).every((root: any) => root.packageModules === undefined)).toBe(true);
    });

    // The Explorer's Framework view (docs/adr/2026-11-30-explorer-framework-view.md) is derived from the Framework
    // section's chunks and the hand-kept order in src/framework-view.ts; these pin the two on the generated data.
    describe('the Framework view', () => {
      function loadedTree(): ApiSidebarNode[] {
        let tree: ApiSidebarNode[] = JSON.parse(readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar'), 'utf-8'));
        for (const chunk of frameworkChunks(tree)) {
          tree = withChunk(tree, chunk, JSON.parse(readFileSync(join(publicDir, 'api-sidebar', 'chunks', chunk), 'utf-8')));
        }
        return tree;
      }
      const links = (nodes: readonly ApiSidebarNode[]): string[] =>
        nodes.flatMap((node) => (node.items?.length ? links(node.items) : node.link ? [node.link] : []));
      // A type row carries a `kind`; an overview and a kind group's `Type index` row do not.
      const typeRows = (nodes: readonly ApiSidebarNode[]): number =>
        nodes.reduce((sum, node) => sum + (node.items?.length ? typeRows(node.items) : node.kind ? 1 : 0), 0);

      test('every Core group member and every module of the data file exists in the generated tree', () => {
        const tree = frameworkViewTree(loadedTree(), FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES);
        const modules = tree[0].items!.find((node) => node.text === 'Modules')!;
        // Core is the first module row.
        const [core, ...moduleRows] = modules.items!;
        expect(core.text).toBe('Core');
        for (const group of FRAMEWORK_CORE_GROUPS) {
          const part = core.items!.find((node) => node.text === group.title);
          expect(part?.items?.map((row) => row.text)).toEqual([...group.members]);
          expect(part?.count).toBe(group.members.length);
        }
        expect(moduleRows.map((node) => node.text)).toEqual(FRAMEWORK_MODULES.map((module) => module.section));
        for (const row of moduleRows) {
          expect(row.chunk).toBeUndefined();
          expect(row.count).toBeGreaterThan(0);
          expect(row.items![0]).toMatchObject({ text: 'Overview' });
        }
      });

      test('under the default settings Values and tools keeps every member, RemovalPolicy included', () => {
        const tree = frameworkViewTree(loadedTree(), FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES);
        const view = withFilterSettings(tree, DEFAULT_FILTER_SETTINGS, '/none');
        const core = view[0].items!.find((node) => node.text === 'Modules')!.items![0];
        const values = core.items!.find((node) => node.text === 'Values and tools')!;
        const group = FRAMEWORK_CORE_GROUPS.find((g) => g.title === 'Values and tools')!;
        expect(values.items!.map((row) => row.text)).toEqual([...group.members]);
        expect(values.count).toBe(group.members.length);
        expect(core.count).toBe(typeRows(core.items!));
      });

      test('no module of the main library is missing from the data file', () => {
        // A new `aws-cdk-lib` module that is not a service must be added to FRAMEWORK_MODULES on purpose.
        const tree = loadedTree();
        expect(unlistedFrameworkModules(tree, FRAMEWORK_MODULES)).toEqual([]);
        // The guard sees a module nested in the library's chunk and one shipped as a section of its own.
        const without = (section: string) => FRAMEWORK_MODULES.filter((module) => module.section !== section);
        expect(unlistedFrameworkModules(tree, without('aws-cdk-lib.pipelines'))).toEqual(['aws-cdk-lib.pipelines']);
        expect(unlistedFrameworkModules(tree, without('aws-cdk-lib.triggers'))).toEqual(['aws-cdk-lib.triggers']);
      });

      test('every Framework page except the scoped packages is a row of the view, once, and the counts are the rows', () => {
        const tree = loadedTree();
        const view = frameworkViewTree(tree, FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES);
        const rows = links(view);
        expect(new Set(rows).size).toBe(rows.length);
        const framework = tree.find((node) => node.text === 'Framework')!.items!;
        const pages = links(framework.flatMap((section) => section.items!.filter((node) => !node.text.startsWith('@'))));
        expect([...rows].sort()).toEqual([...pages].sort());
        // Core's count and a module's count are their type rows; Core has a few hundred of them.
        const lib = view[0].items!;
        const core = lib.find((node) => node.text === 'Modules')!.items![0];
        expect(core.text).toBe('Core');
        expect(core.count).toBe(typeRows(core.items!));
        expect(core.count).toBeGreaterThan(200);
        for (const row of lib.find((node) => node.text === 'Modules')!.items!) {
          expect(row.count).toBe(typeRows(row.items!));
        }
        // The constructs library lists its Overview, its constructs and its types.
        expect(view[1].items!.map((node) => node.text)).toEqual(['Overview', 'Constructs', 'Types']);
      });
    });

    // The Explorer's Packages view (docs/adr/2026-12-03-explorer-packages-view.md) renders every heading, module row
    // and count from the skeleton and the rows from the chunks; these pin the two to each other on the generated data.
    describe('the Packages view', () => {
      const readSkeleton = (): ApiSidebarNode[] =>
        JSON.parse(readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar'), 'utf-8'));
      function loadedTree(): ApiSidebarNode[] {
        let tree = readSkeleton();
        for (const chunk of chunkNames(tree)) {
          tree = withChunk(tree, chunk, JSON.parse(readFileSync(join(publicDir, 'api-sidebar', 'chunks', chunk), 'utf-8')));
        }
        return tree;
      }
      const links = (nodes: readonly ApiSidebarNode[]): string[] =>
        nodes.flatMap((node) => [...(node.link ? [node.link] : []), ...links(node.items ?? [])]);

      test('the skeleton carries a row count and a chunk for every module', () => {
        const sections = readSkeleton().flatMap((root) => root.items!);
        for (const section of sections) {
          expect(section.moduleFacts).toHaveLength(section.modules!.length);
          expect(typeof section.chunk).toBe('string');
        }
        // A module id is listed by exactly one section, so its rows sit in exactly one chunk.
        const ids = sections.flatMap((section) => section.modules!);
        expect(new Set(ids).size).toBe(ids.length);
      });

      test('the skeleton alone gives every package heading, module row and count', () => {
        const view = packagesViewTree(readSkeleton());
        expect(view.map((pkg) => pkg.text)).toEqual([
          'aws-cdk-lib',
          'constructs',
          '@aws-cdk/aws-codestar-alpha',
          '@aws-cdk/integ-tests-alpha',
        ]);
        const modules = view[0].items!.find((node) => node.text === 'Modules')!;
        expect(modules.count).toBe(modules.items!.length);
        const names = modules.items!.map((row) => row.text);
        expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
        expect(names).toContain('aws_s3');
        expect(names.some((name) => name.startsWith('aws-cdk-lib'))).toBe(false);
        expect(modules.items!.every((row) => typeof row.chunk === 'string' && typeof row.count === 'number')).toBe(true);
      });

      test('aws-cdk-lib holds Overview and Modules, and its own module is the first module row, Core', () => {
        const view = packagesViewTree(loadedTree());
        const lib = view[0];
        expect(lib.items!.map((node) => node.text)).toEqual(['Overview', 'Modules']);
        const core = lib.items![1].items![0];
        expect(core).toMatchObject({ text: 'Core', packageModule: true, collapsed: true });
        expect(core.items!.map((node) => node.text)).toEqual(['Constructs', 'Types']);
        // Its constructs read L3, L2, L1, then rows without a level.
        const ranks = core.items![0].items!.map((row) => ['L3', 'L2', 'L1'].indexOf(row.level ?? '') + 4 * Number(!row.level));
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
        // No kind group of any list is `Others`.
        const kindGroups = (nodes: readonly ApiSidebarNode[]): string[] =>
          nodes.flatMap((node) => [...(node.kindGroup ? [node.text] : []), ...kindGroups(node.items ?? [])]);
        expect(kindGroups(view)).not.toContain('Others');
        expect(kindGroups(core.items!)).toEqual(expect.arrayContaining(['Enums', 'Structs', 'Interfaces', 'Classes']));
      });

      test('every page of the tree is a row once, and every count equals the rows inside', () => {
        const tree = loadedTree();
        const view = packagesViewTree(tree);
        const rows = links(view);
        expect(new Set(rows).size).toBe(rows.length);
        const pages = new Set(links(tree));
        // The rows are every page of the tree, plus the overview pages the skeleton flags (`moduleOverviews`):
        // pages of structural modules, which are no row of a chunk.
        const flagged = readSkeleton()
          .flatMap((root) => root.items!)
          .flatMap((section) => section.modules!.filter((_, index) => section.moduleOverviews?.[index] === '1'))
          .map((id) => `/v2/docs/${id}-readme`);
        expect(flagged).toContain('/v2/docs/aws-cdk-lib.interfaces.aws_s3-readme');
        expect(flagged.filter((link) => pages.has(link))).toEqual([]);
        expect([...rows].sort()).toEqual([...pages, ...flagged].sort());
        const closed = packagesViewTree(readSkeleton());
        view.forEach((pkg, index) => {
          expect(pkg.count).toBe(typeRowCount(pkg.items!));
          expect(closed[index].count).toBe(pkg.count);
          for (const row of pkg.items!.find((node) => node.text === 'Modules')?.items ?? []) {
            expect(row.count).toBe(typeRowCount(row.items!));
            // Every module row has rows once loaded, so no row turns from a button into a link.
            expect(row.items!.length).toBeGreaterThan(0);
          }
        });
      });

      // Every combination of the four filter settings.
      const everySetting: FilterSettings[] = (['all', 'l2', 'l2-or-uncovered-l1'] as const).flatMap((constructs) =>
        [false, true].flatMap((deprecated) =>
          [false, true].flatMap((experimental) =>
            [false, true].map((helperTypes) => ({ constructs, deprecated, experimental, helperTypes })),
          ),
        ),
      );

      test('under every filter setting, a closed row counts the rows its open list shows', () => {
        const tree = loadedTree();
        const skeleton = readSkeleton();
        for (const settings of everySetting) {
          const label = JSON.stringify(settings);
          // Services: a closed service counts the construct and type rows its open parts list, and a service, part,
          // fold, kind group or module row that would count 0 is not listed.
          const closedServices = withFilterSettings(servicesViewTree(skeleton), settings, '/none');
          const openServices = withFilterSettings(servicesViewTree(tree), settings, '/none');
          expect(closedServices.map((service) => service.text)).toEqual(openServices.map((service) => service.text));
          openServices.forEach((service, index) => {
            const listed = typeRowCount(service.items!);
            expect([label, service.text, closedServices[index].count]).toEqual([label, service.text, listed]);
            expect([label, service.text, service.count]).toEqual([label, service.text, listed]);
            // A module row counts the listed type rows of its module.
            const typeLinks = (nodes: readonly ApiSidebarNode[]): string[] =>
              nodes.flatMap((node) => (node.items ? typeLinks(node.items) : node.kind && node.link ? [node.link] : []));
            const pages = typeLinks(service.items!).map((link) => rowPageId(link));
            const check = (nodes: readonly ApiSidebarNode[]): void => {
              for (const node of nodes) {
                const name = [label, service.text, node.text];
                if (node.count !== undefined) expect([...name, node.count > 0]).toEqual([...name, true]);
                if (node.moduleRow) {
                  const id = rowPageId(node.link);
                  expect([...name, node.count]).toEqual([...name, pages.filter((page) => page.startsWith(`${id}.`)).length]);
                }
                check(node.items ?? []);
              }
            };
            check([service]);
          });
          // Packages: a closed heading and module row count the type rows their open lists show.
          const closed = withFilterSettings(packagesViewTree(skeleton), settings, '/none');
          const open = withFilterSettings(packagesViewTree(tree), settings, '/none');
          open.forEach((pkg, index) => {
            expect([label, pkg.text, closed[index].count]).toEqual([label, pkg.text, typeRowCount(pkg.items!)]);
            for (const row of pkg.items!.find((node) => node.text === 'Modules')?.items ?? []) {
              expect([label, row.text, row.count]).toEqual([label, row.text, typeRowCount(row.items!)]);
            }
          });
          // Framework: a fold row counts the rows it shows, and a kind group with no row left is gone.
          for (const library of withFilterSettings(
            frameworkViewTree(tree, FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES),
            settings,
            '/none',
          )) {
            const check = (nodes: readonly ApiSidebarNode[]): void => {
              for (const node of nodes) {
                if (node.kindGroup) expect(typeRowCount(node.items!)).toBeGreaterThan(0);
                if (node.typeCount || node.kindGroup) expect(node.count).toBe(typeRowCount(node.items ?? []));
                check(node.items ?? []);
              }
            };
            check(library.items ?? []);
          }
        }
      });

      test('the defaults hide helper types and deprecated rows; the current page keeps its row, tagged', () => {
        const tree = loadedTree();
        const leaves = (nodes: readonly ApiSidebarNode[], group?: string): { node: ApiSidebarNode; group?: string }[] =>
          nodes.flatMap((node) =>
            node.items ? leaves(node.items, node.kindGroup ? node.text : group) : [{ node, group }],
          );
        const view = withFilterSettings(servicesViewTree(tree), DEFAULT_FILTER_SETTINGS, '/none');
        const rows = leaves(view);
        expect(rows.some(({ node }) => node.stability === 'deprecated')).toBe(false);
        expect(
          rows.some(({ group }) => group === 'Enums' || group === 'Structs' || group === 'Interfaces'),
        ).toBe(false);
        expect(rows.some(({ group }) => group === 'Mixins')).toBe(true);
        // A struct page the defaults hide still shows in its open service, tagged.
        const hidden = leaves(servicesViewTree(tree)).find(({ node, group }) => group === 'Structs' && node.kind === 'struct' && node.link)!;
        const current = leaves(withFilterSettings(servicesViewTree(tree), DEFAULT_FILTER_SETTINGS, normalizePath(hidden.node.link!, '/')))
          .filter(({ node }) => node.link === hidden.node.link);
        expect(current.map(({ node }) => node.filteredOut)).toEqual([true]);
      });

      test('a service counts the rows listed under it, and a service with none left is not listed', () => {
        const tree = loadedTree();
        const l2: FilterSettings = { ...DEFAULT_FILTER_SETTINGS, constructs: 'l2' };
        const helpers: FilterSettings = { ...DEFAULT_FILTER_SETTINGS, helperTypes: true };
        const service = (settings: FilterSettings, name: string, view = servicesViewTree(tree), path = '/none') =>
          withFilterSettings(view, settings, path).find((node) => node.text === name);
        // S3 under Show only L2s reads 23 closed and open, and its module rows count the rows of their module.
        expect(service(l2, 'S3', servicesViewTree(readSkeleton()))?.count).toBe(23);
        const s3 = service(l2, 'S3')!;
        expect(s3.count).toBe(23);
        const modules = s3.items!.find((node) => node.text === 'Modules')!.items!;
        expect(modules.map((row) => [row.text, row.count])).toEqual([
          ['aws_s3_assets', 1],
          ['aws_s3_deployment', 4],
          ['aws_s3_notifications', 3],
        ]);
        // A service of only helper types is not listed under the defaults, and counts its types once they are shown.
        expect(['BCM', 'Billing', 'PI'].map((name) => service(DEFAULT_FILTER_SETTINGS, name))).toEqual([
          undefined,
          undefined,
          undefined,
        ]);
        expect(['BCM', 'Billing', 'PI'].map((name) => service(helpers, name)?.count)).toEqual([4, 2, 2]);
        // OpenSearch under Show only L2s has only its Overview: it is listed, with no number, only on that page.
        expect(service(l2, 'OpenSearch')).toBeUndefined();
        const overview = servicesViewTree(tree).find((node) => node.text === 'OpenSearch')!.items![0];
        expect(overview.text).toBe('Overview');
        const onPage = service(l2, 'OpenSearch', servicesViewTree(tree), normalizePath(overview.link!, '/'))!;
        expect(onPage.count).toBeUndefined();
        expect(onPage.items!.map((node) => node.text)).toEqual(['Overview']);
        // Still closed (its chunk not here), it stays on that page as a closed row with no number.
        const closed = service(l2, 'OpenSearch', servicesViewTree(readSkeleton()), normalizePath(overview.link!, '/'))!;
        expect([closed.count, closed.items, typeof closed.chunk]).toEqual([undefined, undefined, 'string']);
        expect(service(l2, 'OpenSearch', servicesViewTree(readSkeleton()))).toBeUndefined();
        // On one of its type pages, which Show only L2s hides, the closed service stays too.
        const leaves = (nodes: readonly ApiSidebarNode[]): ApiSidebarNode[] =>
          nodes.flatMap((node) => (node.items ? leaves(node.items) : [node]));
        const typeRow = leaves(servicesViewTree(tree).find((node) => node.text === 'OpenSearch')!.items!).find((row) => row.kind)!;
        const onType = service(l2, 'OpenSearch', servicesViewTree(readSkeleton()), normalizePath(typeRow.link!, '/'))!;
        expect([onType.count, onType.items, typeof onType.chunk]).toEqual([undefined, undefined, 'string']);
      });

      test('a module row the settings leave no row is not listed, except on its own page', () => {
        const tree = loadedTree();
        const autoscaling = (path: string) =>
          withFilterSettings(servicesViewTree(tree), DEFAULT_FILTER_SETTINGS, path).find((node) => node.text === 'Auto Scaling')!;
        const names = (service: ApiSidebarNode) =>
          (service.items!.find((node) => node.text === 'Modules')?.items ?? []).map((row) => row.text);
        expect(names(autoscaling('/none'))).not.toContain('aws_autoscaling_common');
        const row = servicesViewTree(tree)
          .find((node) => node.text === 'Auto Scaling')!
          .items!.find((node) => node.text === 'Modules')!
          .items!.find((node) => node.text === 'aws_autoscaling_common')!;
        const onPage = autoscaling(normalizePath(row.link!, '/'))
          .items!.find((node) => node.text === 'Modules')!
          .items!.find((node) => node.text === 'aws_autoscaling_common')!;
        expect(onPage.count).toBeUndefined();
      });

      test('a page change rebuilds only the service that holds the page row', () => {
        const view = servicesViewTree(loadedTree());
        const sqs = view.find((node) => node.text === 'SQS')!;
        const sns = view.find((node) => node.text === 'SNS')!;
        const pageIn = (service: ApiSidebarNode) =>
          normalizePath(rowsOf(service).find((row) => row.link)!.link!, '/');
        const rowsOf = (node: ApiSidebarNode): ApiSidebarNode[] => (node.items ?? []).flatMap((child) => (child.items ? rowsOf(child) : [child]));
        const onSqs = withFilterSettings(view, DEFAULT_FILTER_SETTINGS, pageIn(sqs));
        const onSns = withFilterSettings(view, DEFAULT_FILTER_SETTINGS, pageIn(sns));
        // Services with no row left are not listed, so the indexes come from the filtered list.
        const index = (name: string) => onSqs.findIndex((node) => node.text === name);
        const others = onSqs.map((node, i) => i).filter((i) => i !== index('SQS') && i !== index('SNS'));
        expect(onSqs.map((node) => node.text)).toEqual(onSns.map((node) => node.text));
        expect(others.every((i) => onSqs[i] === onSns[i])).toBe(true);
        expect(onSqs[index('SQS')]).not.toBe(onSns[index('SQS')]);
      });

      describe('ranked filter results', () => {
        const everything: FilterSettings = { constructs: 'all', deprecated: true, experimental: true, helperTypes: true };
        const rows = (nodes: readonly ApiSidebarNode[]): ApiSidebarNode[] =>
          nodes.flatMap((node) => (node.items ? rows(node.items) : [node]));

        test('s3 bucket in Services: S3 first with Bucket first; every row holds the name word; counts add up', () => {
          const tree = loadedTree();
          const view = rankedListView(servicesViewTree(tree), 's3 bucket', DEFAULT_FILTER_SETTINGS);
          expect(view.nodes[0].text).toBe('S3');
          expect(rows(view.nodes[0].items!.filter((part) => part.text === 'Resources'))[0].text).toBe('Bucket');
          // Every result row holds the name word in its owner-qualified name.
          expect(rows(view.nodes).every((row) => row.text.toLowerCase().includes('bucket'))).toBe(true);
          expect(view.nodes.map((group) => group.count)).toEqual(view.nodes.map((group) => rows([group]).length));
          expect(rows(view.nodes)).toHaveLength(view.shown);
          // The hidden count is the matches the defaults hide: every match minus the rows shown.
          const all = rankedListView(servicesViewTree(tree), 's3 bucket', everything);
          expect(all.hidden).toBe(0);
          expect(view.hidden).toBe(all.shown - view.shown);
          expect(view.hidden).toBeGreaterThan(0);
        });

        test('a service result keeps the parts, fold rows and kind groups of the list, with their own counts', () => {
          const tree = loadedTree();
          const list = servicesViewTree(tree);
          const view = rankedListView(list, 's3', everything);
          const byLink = new Map(rows(list).map((row) => [row.link, row]));
          const groups = (nodes: readonly ApiSidebarNode[]): ApiSidebarNode[] =>
            nodes.flatMap((node) => (node.items ? [node, ...groups(node.items)] : []));
          const checked = groups(view.nodes);
          expect(checked.some((node) => node.resourceFold)).toBe(true);
          expect(checked.some((node) => node.kindGroup)).toBe(true);
          for (const node of checked) {
            expect(node.count).toBe(rows([node]).length);
            if (node.resourceFold || node.kindGroup) expect(!!node.startsClosed).toBe(node.count! > 12);
          }
          // Both branches of the 12-row rule are really checked.
          expect(checked.some((node) => node.startsClosed)).toBe(true);
          expect(checked.some((node) => (node.resourceFold || node.kindGroup) && !node.startsClosed)).toBe(true);
          // A row is the list's row, so a type keeps the name the list shows for it.
          expect(rows(view.nodes).every((row) => byLink.get(row.link) === row)).toBe(true);
          // Rows keep the order of the list as the settings draw it, deprecated rows last.
          const drawn = withFilterSettings(list, everything, '/none');
          for (const group of view.nodes) {
            const order = rows(drawn.find((node) => node.text === group.text)!.items!).map((row) => row.link);
            const shown = rows(group.items!).map((row) => row.link);
            expect(shown).toEqual(order.filter((link) => shown.includes(link)));
          }
          const parts = view.nodes[0].items!.map((part) => part.text);
          expect(parts.every((part) => ['Resources', 'Constructs', 'Types'].includes(part))).toBe(true);
        });

        test('a row matched only through its owner keeps the list name', () => {
          const tree = loadedTree();
          const list = servicesViewTree(tree);
          const owned = rows(list).find((row) => row.label !== undefined && row.text !== row.label)!;
          const owner = owned.text.slice(0, owned.text.indexOf('.')).toLowerCase();
          const shown = rows(rankedListView(list, owner, everything).nodes).find((row) => row.link === owned.link)!;
          expect(shown.label).toBe(owned.label);
        });

        test('under Show only L2s, a text matching only types of an L1-only service lists them, counted', () => {
          const tree = loadedTree();
          const l2: FilterSettings = { ...DEFAULT_FILTER_SETTINGS, constructs: 'l2' };
          const list = servicesViewTree(tree);
          // A service whose constructs are all L1, and the full name of one of its types the settings keep.
          const service = list.find((node) => {
            const typed = rows(node.items ?? []).filter((row) => row.kind);
            return typed.some((row) => row.level === 'L1') && typed.every((row) => row.level === 'L1' || !row.level)
              && typed.some((row) => !row.level && keepsRow(row, undefined, l2));
          })!;
          const type = rows(service.items!).find((row) => row.kind && !row.level && keepsRow(row, undefined, l2))!;
          const view = rankedListView(list, type.text, l2);
          const group = view.nodes.find((node) => node.text === service.text)!;
          expect(rows(group.items!).map((row) => row.link)).toContain(type.link);
          expect(rows(group.items!).every((row) => row.level !== 'L1')).toBe(true);
          expect(group.count).toBe(rows(group.items!).length);
          expect(view.nodes.every((node) => (node.count ?? 1) > 0)).toBe(true);
        });

        test('Overview rows never match, and a deprecated match sorts after the others of its group', () => {
          const tree = loadedTree();
          // The name of a deprecated row, so the text matches at least one deprecated row.
          const word = rows(servicesViewTree(tree)).find((row) => row.stability === 'deprecated')!.text.toLowerCase();
          const view = rankedListView(servicesViewTree(tree), word, everything);
          expect(rows(view.nodes).some((row) => !row.kind && row.text === 'Overview')).toBe(false);
          // Some match is deprecated, so the order below is really checked.
          expect(rows(view.nodes).some((row) => row.stability === 'deprecated')).toBe(true);
          const lists = (nodes: readonly ApiSidebarNode[]): ApiSidebarNode[][] =>
            nodes.flatMap((node) => (node.items ? [node.items, ...lists(node.items)] : []));
          let checked = 0;
          for (const items of lists(view.nodes)) {
            const deprecated = items.filter((row) => !row.items).map((row) => row.stability === 'deprecated');
            if (deprecated.includes(true)) checked += 1;
            expect(deprecated).toEqual([...deprecated].sort((a, b) => Number(a) - Number(b)));
          }
          expect(checked).toBeGreaterThan(0);
        });

        test('Packages: the rows of a result group read L3, L2, L1, then untagged, A to Z inside each', () => {
          const view = rankedListView(packagesViewTree(loadedTree(), true), 'aws_s3', DEFAULT_FILTER_SETTINGS);
          const s3 = view.nodes.find((node) => node.text === 'aws-cdk-lib')!.items!.find((node) => node.text === 'aws_s3')!;
          const levels = s3.items!.map((row) => row.level ?? '-');
          const rank = (level: string) => ['L3', 'L2', 'L1', '-'].indexOf(level);
          expect(levels.map(rank)).toEqual([...levels.map(rank)].sort((a, b) => a - b));
          expect(s3.items!.filter((row) => row.level === 'L2').map((row) => row.text).slice(0, 3)).toEqual([
            'Bucket',
            'BucketBase',
            'BucketPolicy',
          ]);
          for (const level of ['L2', 'L1', '-']) {
            const names = s3.items!.filter((row) => (row.level ?? '-') === level).map((row) => row.text);
            expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
          }
        });

        test("Packages: a package's own matches come first under its heading; a word that names a package keeps it whole", () => {
          const tree = loadedTree();
          const view = rankedListView(packagesViewTree(tree, true), 'bucket', DEFAULT_FILTER_SETTINGS);
          const lib = view.nodes.find((node) => node.text === 'aws-cdk-lib')!;
          const firstFold = lib.items!.findIndex((node) => node.items !== undefined);
          expect(lib.items!.slice(firstFold).every((node) => node.items !== undefined)).toBe(true);
          expect(lib.count).toBe(rows(lib.items!).length);
          // The whole codestar package under the defaults: every row the settings keep.
          const named = rankedListView(packagesViewTree(tree, true), 'aws-codestar-alpha', DEFAULT_FILTER_SETTINGS);
          expect(named.nodes.map((node) => node.text)).toEqual(['@aws-cdk/aws-codestar-alpha']);
          const codestar = named.nodes[0];
          const whole = withFilterSettings(packagesViewTree(tree, true), DEFAULT_FILTER_SETTINGS, '/none')
            .find((node) => node.text === codestar.text)!;
          expect(rows(codestar.items!).map((row) => row.link)).toEqual(
            rows(whole.items!).filter((row) => row.kind).map((row) => row.link),
          );
          // The package's short name, read as `moduleEnterTarget` reads it, names it too.
          for (const short of ['codestar-alpha', 'codestar_alpha', 'Codestar-Alpha']) {
            const read = rankedListView(packagesViewTree(tree, true), short, DEFAULT_FILTER_SETTINGS);
            expect(read.nodes.map((node) => node.text)).toEqual(['@aws-cdk/aws-codestar-alpha']);
            expect([read.shown, read.hidden]).toEqual([named.shown, named.hidden]);
          }
          // With deprecated rows shown, a named package's lists still put them last.
          const wholeLib = rankedListView(packagesViewTree(tree, true), 'aws-cdk-lib', everything).nodes
            .find((node) => node.text === 'aws-cdk-lib')!;
          const lists = [
            wholeLib.items!.filter((node) => !node.items),
            ...wholeLib.items!.filter((node) => node.items).map((node) => node.items!),
          ];
          expect(lists.some((list) => list.some((row) => row.stability === 'deprecated'))).toBe(true);
          for (const list of lists) {
            const deprecated = list.map((row) => row.stability === 'deprecated');
            expect(deprecated).toEqual([...deprecated].sort((a, b) => Number(a) - Number(b)));
          }
        });

        test('Packages: Show all on the facts of the hidden matches leaves none hidden, on every ranking path', () => {
          const tree = loadedTree();
          const strict: FilterSettings = { constructs: 'l2', deprecated: false, experimental: false, helperTypes: false };
          // A named package's own rows and modules, then a package's own matches (the last two) and its modules.
          for (const text of ['aws-codestar-alpha', 'aws-cdk-lib', 'bucket', 'acknowledgment', 'constructorder']) {
            for (const settings of [DEFAULT_FILTER_SETTINGS, strict]) {
              const view = rankedListView(packagesViewTree(tree, true), text, settings);
              expect(view.hiddenFacts.size > 0).toBe(view.hidden > 0);
              const after = rankedListView(packagesViewTree(tree, true), text, showAllSettings(settings, view.hiddenFacts));
              expect([text, after.hidden]).toEqual([text, 0]);
              expect(after.shown).toBe(view.shown + view.hidden);
            }
            expect(rankedListView(packagesViewTree(tree, true), text, strict).hidden).toBeGreaterThan(0);
          }
        });

        test("Packages: a module's whole id keeps every row of it, and its service's name keeps its interfaces", () => {
          const tree = loadedTree();
          const lib = (text: string) =>
            rankedListView(packagesViewTree(tree, true), text, everything).nodes.find((node) => node.text === 'aws-cdk-lib')!;
          const modulesOf = (heading: ApiSidebarNode) => heading.items!.filter((node) => node.items).map((node) => node.text);
          // The flat tree lists each module as one fold row under its package heading.
          const s3 = packagesViewTree(tree, true)
            .find((node) => node.text === 'aws-cdk-lib')!
            .items!.find((node) => node.text === 'aws_s3' && node.items)!;
          const named = lib('aws_s3').items!.find((node) => node.text === 'aws_s3')!;
          expect(named.items!.length).toBe(rows(s3.items!).filter((row) => row.kind).length);
          expect(modulesOf(lib('s3'))).toEqual(expect.arrayContaining(['aws_s3', 'interfaces.aws_s3']));
        });

        test('events names the Events service in Services, which keeps every row of it', () => {
          const tree = loadedTree();
          const view = rankedListView(servicesViewTree(tree), 'events', DEFAULT_FILTER_SETTINGS);
          const events = view.nodes[0];
          expect(events.text).toBe('Events');
          const whole = withFilterSettings(servicesViewTree(tree), DEFAULT_FILTER_SETTINGS, '/none')
            .find((node) => node.text === 'Events')!;
          expect(new Set(rows(events.items!).map((row) => row.link))).toEqual(
            new Set(rows(whole.items!).filter((row) => row.kind).map((row) => row.link)),
          );
        });

        test('aws-events and aws_events name aws_events in Packages, not a bare events module beside it', () => {
          const fold = (text: string, row: string): ApiSidebarNode => ({
            text,
            packageModule: true,
            items: [{ text: row, link: `/v2/docs/x.${text}.${row}`, kind: 'class' }],
          });
          const view: ApiSidebarNode[] = [
            { text: '@aws-cdk/x', packageHeading: true, items: [fold('events', 'EventPattern'), fold('aws_events', 'Rule')] },
          ];
          for (const text of ['aws-events', 'aws_events']) {
            const heading = rankedListView(view, text, everything).nodes[0];
            expect(heading.items!.map((node) => [node.text, (node.items ?? []).map((row) => row.text)])).toEqual([
              ['aws_events', ['Rule']],
            ]);
          }
        });

        test('events names no Packages module, so every result row holds the word', () => {
          const tree = loadedTree();
          const view = rankedListView(packagesViewTree(tree, true), 'events', everything);
          expect(view.shown).toBeGreaterThan(0);
          expect(rows(view.nodes).every((row) => row.text.toLowerCase().includes('events'))).toBe(true);
        });

        test('the end line counts the Packages rows the Services view does not show', () => {
          const tree = loadedTree();
          const services = rankedListView(servicesViewTree(tree), 'bucket', DEFAULT_FILTER_SETTINGS);
          // The links are every row the Services result shows, inside its parts, folds and kind groups.
          expect(services.links).toEqual(new Set(rows(services.nodes).map((row) => row.link)));
          const packages = rankedListView(packagesViewTree(tree, true), 'bucket', DEFAULT_FILTER_SETTINGS);
          // A word that names no group matches by row name in every view, and Packages lists every page once.
          expect([...services.links].every((link) => packages.links.has(link))).toBe(true);
          expect(moreResults(services.links, [...packages.links])).toBe(packages.links.size - services.links.size);
          const framework = rankedListView(
            frameworkViewTree(tree, FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES, true),
            'stack',
            DEFAULT_FILTER_SETTINGS,
          );
          const stackPackages = rankedListView(packagesViewTree(tree, true), 'stack', DEFAULT_FILTER_SETTINGS);
          expect(moreResults(framework.links, [...stackPackages.links])).toBeGreaterThan(0);
        });
      });
    });

    test('skeleton metadata stays within its gzip limits', () => {
      const skeleton = JSON.parse(readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar'), 'utf-8'));
      const gzip = (value: unknown): number => gzipSync(JSON.stringify(value)).length;
      // Each field is bounded against a baseline with the other stripped too, so neither gives the other headroom.
      // The Packages view's module row counts ride in the same skeleton every reader downloads.
      const withoutModuleFacts = skeleton.map((root: any) => ({
        ...root,
        items: root.items.map(({ moduleFacts: _moduleFacts, ...section }: any) => section),
      }));
      const withoutBoth = withoutModuleFacts.map(({ packageModules: _packageModules, ...root }: any) => root);
      expect(gzip(withoutModuleFacts)).toBeLessThanOrEqual(gzip(withoutBoth) * 1.1);
      // The module row counts are bounded per module id. The per-id cost varies with the package mix, and this
      // four-package build is the only one checked; the ADR holds the measured figures.
      const moduleIds = skeleton.flatMap((root: any) => root.items).flatMap((section: any) => section.modules ?? []);
      expect((gzip(skeleton) - gzip(withoutModuleFacts)) / moduleIds.length).toBeLessThanOrEqual(3.5);

      const chunksDir = join(publicDir, 'api-sidebar', 'chunks');
      const sizes = readdirSync(chunksDir).map((file) => {
        const chunk = JSON.parse(readFileSync(join(chunksDir, file), 'utf-8'));
        const strip = (nodes: any[]): any[] => nodes.map(({ module: _module, kind: _kind, items, ...node }) => ({
          ...node,
          ...(items ? { items: strip(items) } : {}),
        }));
        // The row filter facts are bounded on their own, against a baseline without them and with everything else.
        const stripFacts = (nodes: any[]): any[] =>
          nodes.map(({ stability: _s, covered: _c, helper: _h, items, ...node }) => ({
            ...node,
            ...(items ? { items: stripFacts(items) } : {}),
          }));
        const stripResource = (nodes: any[]): any[] =>
          nodes.map(({ resource: _r, items, ...node }) => ({
            ...node,
            ...(items ? { items: stripResource(items) } : {}),
          }));
        return {
          full: gzip(chunk),
          base: gzip(strip(chunk)),
          withoutFacts: gzip(stripFacts(chunk)),
          withoutResource: gzip(stripResource(chunk)),
        };
      });
      const largest = sizes.reduce((left, right) => right.full > left.full ? right : left);
      expect(largest.full).toBeLessThanOrEqual(largest.base * 1.1);
      const total = (key: 'full' | 'withoutFacts' | 'withoutResource') => sizes.reduce((sum, size) => sum + size[key], 0);
      expect(largest.full).toBeLessThanOrEqual(largest.withoutFacts * FACTS_CHUNK_FACTOR);
      expect(total('full')).toBeLessThanOrEqual(total('withoutFacts') * FACTS_CHUNK_FACTOR);
      expect(largest.full).toBeLessThanOrEqual(largest.withoutResource * RESOURCE_CHUNK_FACTOR);
      expect(total('full')).toBeLessThanOrEqual(total('withoutResource') * RESOURCE_CHUNK_FACTOR);
      // The Services `facts` strings ride in the skeleton too.
      const withoutServiceFacts = skeleton.map((root: any) => ({
        ...root,
        items: root.items.map(({ facts: _facts, ...section }: any) => section),
      }));
      expect(gzip(skeleton)).toBeLessThanOrEqual(gzip(withoutServiceFacts) * SERVICE_FACTS_FACTOR);
    });

    test('a section names the page stems it owns so the client can pick its chunk from the page path', () => {
      const skeleton = JSON.parse(readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar'), 'utf-8'));
      const s3 = skeleton[1].items.find((s: any) => s.text === 'S3');
      expect(s3.modules).toContain('aws-cdk-lib.aws_s3');
      // Structural submodules roll into the service that owns their types.
      expect(s3.modules.some((m: string) => m.startsWith('aws-cdk-lib.interfaces.aws_s3'))).toBe(true);
      expect(s3.chunk).toMatch(/^s3\.[0-9a-f]{8}\.js$/);
      const core = skeleton[0].items.find((s: any) => s.text === 'aws-cdk-lib');
      expect(core.modules).toContain('aws-cdk-lib');
      // Chunk filenames are URL-safe, and each carries its file's content hash.
      const sections = [...skeleton[0].items, ...skeleton[1].items];
      expect(sections.every((s: any) => /^[a-z0-9._-]+\.[0-9a-f]{8}\.js$/.test(s.chunk))).toBe(true);
    });
  });

  describe('inheritance chain', () => {
    test('construct pages render a linked breadcrumb from root ancestor to self', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      expect(page).toContain('<nav class="inheritance-chain" aria-label="Type hierarchy" data-pagefind-ignore>');
      // Cross-assembly root and intermediate ancestors are clickable links
      expect(page).toContain('<a class="chain-item" href="/v2/docs/constructs.Construct.html">Construct</a>');
      expect(page).toContain('<a class="chain-item" href="/v2/docs/aws-cdk-lib.Resource.html">Resource</a>');
      // The type itself is the non-linked terminal crumb
      expect(page).toContain('<span class="chain-item chain-current">Bucket</span>');
      // Root ancestor comes before the direct parent
      expect(page.indexOf('>Construct</a>')).toBeLessThan(page.indexOf('>Resource</a>'));
    });

    test('root types without a base class still surface their implemented interfaces', () => {
      // Construct has no base class, but implements IConstruct: the
      // hierarchy bar renders with just the implements group.
      const page = readFileSync(join(outDir, 'docs', 'constructs.Construct.md'), 'utf-8');
      expect(page).toContain('<nav class="inheritance-chain"');
      // The relation is a ROW beneath the breadcrumb line, not an inline
      // group appended to it.
      expect(page).toContain('<div class="chain-line"><span class="chain-item chain-current">Construct</span></div>');
      expect(page).toContain('<div class="chain-row"><span class="chain-label">implements</span>');
    });

    test('the implements list includes interfaces reached through interface inheritance', () => {
      // `Bucket` declares no interfaces of its own: `IBucket` arrives from
      // the `BucketBase` ancestor. `IBucketRef` is one level further out,
      // reached through `IBucket extends IBucketRef`, so a walk that reads
      // `interfaces` off classes alone would drop it.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      expect(page).toContain('>IBucketRef<');
      expect(page).toContain('>IBucket<');
      // Reached only through the class ancestor chain, still present.
      expect(page).toContain('>IResource<');

      // Deterministic order, pinned as an exact sequence. The set is
      // sorted by FULLY-QUALIFIED name, so the short names deliberately do
      // not read alphabetically: `aws-cdk-lib.IResource` sorts ahead of
      // `aws-cdk-lib.aws_s3.IBucket` because uppercase precedes lowercase,
      // and `constructs.*` sorts last. Asserting the exact list is what
      // documents that and what fails if the sort key ever changes —
      // membership assertions above already cover reachability. Bounded by
      // the row's own end, since the block carries further rows after it.
      const impl = /<span class="chain-label">implements<\/span>(.*?)<\/div>/s.exec(page)?.[1] ?? '';
      const names = [...impl.matchAll(/>([A-Z]\w+)</g)].map((m) => m[1]);
      expect(names).toEqual([
        'IResource',
        'IEncryptedResource',
        'IBucket',
        'IEnvironmentAware',
        'IBucketRef',
        'IConstruct',
        'IDependable',
      ]);
    });

    test('types with no base class, interfaces, subclasses or producing statics get no chain', () => {
      // Arn is a plain root class implementing nothing, extended by nothing, and no static member hands one out.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.Arn.md'), 'utf-8');
      expect(page).not.toContain('inheritance-chain');
    });
  });

  describe('interface implementors', () => {
    test('an interface page lists the classes implementing it, including transitively', () => {
      // IBucketRef is the reported case: nothing declares it as
      // implemented — Bucket's chain names IBucket, which extends it.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.interfaces.aws_s3.IBucketRef.md'), 'utf-8');
      expect(page).toContain('<span class="chain-label">implemented by</span>');
      expect(page).toMatch(/>Bucket<\/a>/);
    });

    test('a widely implemented interface is capped rather than listing thousands', () => {
      // Measured on this corpus: IConstruct has over 2300 implementors,
      // against 1720 interfaces that have exactly one.
      const page = readFileSync(join(outDir, 'docs', 'constructs.IConstruct.md'), 'utf-8');
      expect(page).toContain('<span class="chain-label">implemented by</span>');
      // Truncation is the row's two-line budget rather than a fixed link
      // cap. What must not regress is that this page truncates at all and
      // says how much it hid, and that the hidden names stay reachable
      // rather than being dropped.
      const row = page.slice(page.indexOf('<span class="chain-label">implemented by'));
      const [visible] = row.split('<details');
      const shown = (visible.match(/class="chain-item"/g) ?? []).length;
      expect(shown).toBeGreaterThan(0);
      expect(shown).toBeLessThan(30);
      expect(row).toMatch(/<summary[^>]*>[0-9,]+ more<\/summary>/);
      expect((row.match(/class="chain-item"/g) ?? []).length).toBeGreaterThan(2000);
      // Label in Name (WCAG 2.5.3): the visible `2,507 more` must appear in
      // the accessible name — `aria-label="Show 2507 more"` beside a
      // formatted visible count is a speech-input failure the axe gate
      // cannot catch, since 2.5.3 is not machine-testable. Both must come
      // from the same formatted value.
      // The name also names the ROW, so a reader moving by controls can tell one block's disclosures apart.
      const summary = row.match(/<summary aria-label="([^"]+) more implemented by">([0-9,]+) more<\/summary>/);
      expect(summary).not.toBeNull();
      expect(summary![1]).toBe(summary![2]);
      expect(summary![2]).toContain(',');
    });
  });

  describe('struct props users', () => {
    const hierarchy = (page: string): string => {
      const start = page.indexOf('<nav class="inheritance-chain"');
      return start === -1 ? '' : page.slice(start, page.indexOf('</nav>', start));
    };

    test('a struct used as props lists its consumers as a row of the hierarchy block', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.AppProps.md'), 'utf-8');
      const block = hierarchy(page);
      expect(block).toContain(
        '<div class="chain-row" id="used-as-props-by"><span class="chain-label">used as props by</span>',
      );
      expect(block).toContain('<a class="chain-item" href="/v2/docs/aws-cdk-lib.App.html">App</a>');
      expect(page).not.toContain('## Used as props by');
    });

    test('every consumer stays linked, including those behind the overflow disclosure', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      const block = hierarchy(page);
      const row = block.slice(block.indexOf('id="used-as-props-by"'));
      expect(row).toContain('<a class="chain-item" href="/v2/docs/aws-cdk-lib.aws_s3.Bucket.html">Bucket</a>');
    });

    test('a struct no class takes as props has no props-users row or heading', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.CfnBucket.LifecycleConfigurationProperty.md'), 'utf-8');
      expect(page).not.toContain('used as props by');
      expect(page).not.toContain('Used as props by');
      expect(page).not.toContain('used-as-props-by');
    });

    test('an interface that is not a struct gets no props-users row', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.IBucket.md'), 'utf-8');
      expect(hierarchy(page)).toContain('<span class="chain-label">extends</span>');
      expect(page).not.toContain('used as props by');
    });
  });

  describe('class subclasses', () => {
    test('a construct base class lists its subclasses behind a disclosure with the honest total', () => {
      // Construct is the reported case and it routes through
      // renderConstructPage, not renderClassPage — measured at 2301
      // transitive descendants on this corpus.
      const page = readFileSync(join(outDir, 'docs', 'constructs.Construct.md'), 'utf-8');
      // `superclass of` is a row of the hierarchy bar, so
      // both directions of Construct's inheritance sit in one block.
      expect(page).toContain('<span class="chain-label">superclass of</span>');
      // Honest hidden count with thousands separators, against the 2,301+
      // transitive descendants this page is the reported case for.
      const row = page.slice(page.indexOf('<span class="chain-label">superclass of'));
      expect(row).toMatch(/<summary[^>]*>[0-9,]+ more<\/summary>/);
      // Scoped to the row: `chain-item` is shared with the breadcrumb and the
      // `implements` row above it.
      const [visible] = row.split('<details');
      const shown = (visible.match(/<a class="chain-item"/g) ?? []).length;
      expect(shown).toBeGreaterThan(0);
      expect(shown).toBeLessThan(30);
      expect((row.match(/<a class="chain-item"/g) ?? []).length).toBeGreaterThan(2000);
    });

    test('a leaf class page gets no subclasses section', () => {
      // Bucket has no descendants at all in this corpus.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      expect(page).not.toContain('## Subclasses');
    });
  });

  describe('deprecation marks in the generated output', () => {
    // Property rows (only they carry data-optional) and method rows (only they carry data-params) are written on
    // separate paths, so each is checked on its own.
    test.each([
      ['property', /<div class="member-row" id="([^"]+)" data-optional="(?:input|output)" data-deprecated="true">/],
      ['method', /<div class="member-row" id="([^"]+)" data-params="[^"]*" data-deprecated="true">/],
    ] as const)('a deprecated %s row carries data-deprecated, and its outline entry carries the mark', (_kind, rowPattern) => {
      const docs = join(outDir, 'docs');
      const page = readdirSync(docs)
        .filter((file) => file.endsWith('.md'))
        .map((file) => readFileSync(join(docs, file), 'utf-8'))
        .find((text) => rowPattern.test(text))!;
      expect(page).toBeDefined();
      const [, anchor] = rowPattern.exec(page)!;
      // The row's own name is struck, so the data and the visible mark agree.
      const row = page.slice(page.indexOf(`id="${anchor}"`));
      expect(row.slice(0, row.indexOf('</div>'))).toMatch(/member-name-deprecated/);
      const outline = JSON.parse(/^outlineMembers: (.*)$/m.exec(page)![1]) as Record<string, unknown[][]>;
      const entry = Object.values(outline).flat().find((item) => item[0] === anchor)!;
      expect(entry[2]).toMatchObject({ deprecated: true });
    });

    test('a stable member row carries no data-deprecated', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      expect(page).toContain('<div class="member-row" id="versioned" data-optional="input">');
    });

    test('the type summaries mark a deprecated type, and only a deprecated one', () => {
      const summaries = JSON.parse(
        readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'type-summaries'), 'utf-8'),
      ) as Record<string, { deprecated?: unknown }>;
      const marked = Object.values(summaries).filter((entry) => entry.deprecated !== undefined);
      expect(marked.length).toBeGreaterThan(0);
      expect(marked.every((entry) => entry.deprecated === true)).toBe(true);
      expect(summaries['/v2/docs/aws-cdk-lib.aws_s3.Bucket']).not.toHaveProperty('deprecated');
    });

    test('a README type list strikes a deprecated type and adds its Deprecated chip', () => {
      const docs = join(outDir, 'docs');
      const readme = readdirSync(docs)
        .filter((file) => file.endsWith('-readme.md'))
        .map((file) => readFileSync(join(docs, file), 'utf-8'))
        .find((text) => text.includes('type-kind-deprecated'))!;
      expect(readme).toBeDefined();
      expect(readme).toMatch(
        /<code class="type-name-deprecated">[^\n]*<\/code>\]\([^)]+\) <span class="type-kind">[^<]+<\/span> <span class="type-kind type-kind-deprecated">Deprecated<\/span>/,
      );
    });
  });

  describe('member rows', () => {
    test('props render as chrome-less rows inside a v-pre container', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      expect(page).toContain('<div class="props-table member-list" v-pre>');
      expect(page).not.toContain('<div class="props-table member-list" v-pre data-pagefind-ignore>');
      expect(page).toContain('<code class="member-name">versioned</code>');
      // Property names are indexable, while the type and body stay excluded.
      expect(page).toContain('<span class="member-type" data-pagefind-ignore title=');
      expect(page).toContain('<div class="member-summary" data-pagefind-ignore>');
    });

    test('every member row carries an id and a named permalink', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      // The id is on the ROW, so navigating to it lands on the whole member
      // rather than on one span inside it.
      expect(page).toContain('<div class="member-row" id="versioned" data-optional="input">');
      expect(page).toContain('<a class="member-permalink" href="#versioned"'
        + ' aria-label="Permalink to versioned" data-pagefind-ignore>#</a>');
      // The permalink is kept out of the index, and the header-line parts are space-separated, so a search excerpt
      // reads `fromBucketArn(...) static`.
      const bucket = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      const row = bucket.slice(bucket.indexOf('<div class="member-row" id="frombucketarn"'));
      const line = row.slice(0, row.indexOf('</div>'));
      expect(line).toContain('</code> <span class="member-static">static</span> <a class="member-permalink"');
      // Identity is the canonical TS name, not the displayed one, so a deep
      // link survives a language switch.
      const rows = [...page.matchAll(/<div class="member-row" id="([^"]+)"/g)].map((m) => m[1]);
      expect(rows.length).toBeGreaterThan(5);
      expect(new Set(rows).size).toBe(rows.length);
      for (const id of rows) {
        expect(page).toContain(`href="#${id}"`);
      }
    });

    test('a row with extra docs expands via a disclosure beside it, not around it', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      // The header line — which carries the type's link — is a SIBLING of the
      // disclosure. Nesting it inside <summary> would be a
      // `nested-interactive` violation, so this asserts the ORDER: the line
      // closes before <details> opens.
      const row = page.slice(page.indexOf('<div class="member-row"'));
      expect(row).toMatch(
        /<div class="member-line"[^>]*>[\s\S]*?<\/div>\n(?:<div class="member-summary"[^>]*>[\s\S]*?<\/div>\n)?(?:<div class="member-extra"[^>]*>[\s\S]*?<\/div>\n)?<details class="member-disclosure"[^>]*>/,
      );
      expect(page).toContain('<div class="member-details">');
    });

    test('no member row nests markup inside its disclosure control', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      // The control carries a text LABEL, so an empty-summary check would not
      // express the guarantee. What must hold is that the label is only text:
      // any element inside it — above all a link — would put interactive
      // content inside a control.
      const summaries = [...page.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map((m) => m[1]);
      expect(summaries.length).toBeGreaterThan(0);
      for (const label of summaries) {
        expect(label).not.toMatch(/<[a-z]/i);
        expect(label.trim().length).toBeGreaterThan(0);
      }
    });

    test('the disclosure label names what it opens, and bare rows have none', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      const labels = [...page.matchAll(/<summary>([^<]+)<\/summary>/g)].map((m) => m[1]);
      expect(labels.length).toBeGreaterThan(0);
      // Derived from the contents, never jsii's own field names: "Remarks" is
      // not reader-facing vocabulary.
      for (const label of labels) {
        expect(label).not.toMatch(/remarks/i);
        expect(label).toMatch(/parameters?|returns|example|default|notes|more detail/);
      }
      // A row with nothing extra gets no control at all, which is where the
      // reclaimed space comes from — so controls must be FEWER than rows.
      const rows = (page.match(/<div class="member-row" id=/g) ?? []).length;
      expect(labels.length).toBeLessThan(rows);
    });

    test('required props render a distinct badge; optional props do not', () => {
      // FunctionProps: code, handler, and runtime are required.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_lambda.FunctionProps.md'), 'utf-8');
      // The required marker is its own styled element, present in the built
      // markup (no client JS).
      expect(page).toContain('<span class="member-required">required</span>');

      // An optional prop renders NO required marker. BucketProps.accessControl
      // is optional; render its single row in isolation and confirm the marker
      // is absent so "optional stays distinguishable from required" is pinned
      // on output, not just on the required side.
      const optionalRow = renderExpandableProps(
        [{ name: 'accessControl', type: { primitive: 'string' }, optional: true }] as any,
        () => undefined,
      ).join('\n');
      expect(optionalRow).not.toContain('member-required');
    });

    test('an optional prop shows a display-only ? after its name, spoken by kind; a required prop shows none', () => {
      const optional = { name: 'accessControl', type: { primitive: 'string' }, optional: true } as any;
      const required = { name: 'code', type: { primitive: 'string' } } as any;

      // An input (struct prop): the `?` hugs the name, is hidden from assistive technology, and is spoken as
      // "optional". It is out of the search index and the row records its kind as data for the outline.
      const input = renderExpandableProps([optional], () => undefined, { optionalKind: 'input' }).join('\n');
      expect(input).toContain(
        '<code class="member-name">accessControl</code><span class="member-optional" data-pagefind-ignore>'
        + '<span aria-hidden="true">?</span><span class="member-optional-label">optional</span></span>',
      );
      expect(input).toContain('<div class="member-row" id="accesscontrol" data-optional="input">');
      // The anchor and the permalink name carry no mark.
      expect(input).toContain('href="#accesscontrol" aria-label="Permalink to accessControl"');

      // An output (class property): same mark, spoken as "may be undefined".
      const output = renderExpandableProps([optional], () => undefined, { optionalKind: 'output' }).join('\n');
      expect(output).toContain('<span class="member-optional-label">may be undefined</span>');
      expect(output).toContain('data-optional="output"');

      // A required prop gets no mark and no optional data, and keeps its badge.
      const req = renderExpandableProps([required], () => undefined, { optionalKind: 'input' }).join('\n');
      expect(req).not.toContain('member-optional');
      expect(req).not.toContain('data-optional');
      expect(req).toContain('<span class="member-required">required</span>');

      // Every language variant carries the mark, not just TypeScript.
      const multi = renderExpandableProps([optional], () => undefined, {
        optionalKind: 'input',
        languages: ['ts', 'python'],
      }).join('\n');
      expect(multi.match(/class="member-optional"/g)).toHaveLength(2);
    });

    test('struct and construct props are inputs; class properties are outputs', () => {
      const props = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      expect(props).toContain('<div class="member-row" id="bucketname" data-optional="input">');
      const bucket = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      expect(bucket).toContain('<div class="member-row" id="props-bucketprops-bucketname" data-optional="input">');
      // Bucket.bucketName is always set: an output with no mark.
      expect(bucket).toContain('<div class="member-row" id="bucketname">');
      // Bucket.encryptionKey may be undefined.
      expect(bucket).toContain('<div class="member-row" id="encryptionkey" data-optional="output">');
    });

    test('the required badge marks inputs only, never an output', () => {
      // One row of a built page, from its opening div to the next row.
      const row = (page: string, id: string): string => {
        const start = page.indexOf(`<div class="member-row" id="${id}"`);
        expect(start).toBeGreaterThanOrEqual(0);
        const next = page.indexOf('<div class="member-row" id=', start + 1);
        return page.slice(start, next < 0 ? undefined : next);
      };

      // Class properties are outputs: always-set bucketArn and bucketName carry no badge and no mark, and the
      // optional encryptionKey keeps its `?`, spoken as "may be undefined".
      const bucket = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      for (const id of ['bucketarn', 'bucketname']) {
        expect(row(bucket, id)).not.toContain('member-required');
        expect(row(bucket, id)).not.toContain('member-optional');
      }
      expect(row(bucket, 'encryptionkey')).not.toContain('member-required');
      expect(row(bucket, 'encryptionkey')).toContain('<span class="member-optional-label">may be undefined</span>');
      // No output on the page carries the badge: BucketProps has no required prop, so the page has none at all.
      expect(bucket).not.toContain('member-required');

      // Struct props are inputs and keep the badge, on the struct page and in a construct's inlined props.
      const functionProps = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_lambda.FunctionProps.md'), 'utf-8');
      expect(row(functionProps, 'code')).toContain('<span class="member-required">required</span>');
      const fn = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_lambda.Function.md'), 'utf-8');
      expect(row(fn, 'props-functionprops-code')).toContain('<span class="member-required">required</span>');
      // ...while the same construct's own always-set output does not.
      expect(row(fn, 'functionarn')).not.toContain('member-required');

      // Behavioral interfaces are outputs too.
      const iBucket = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.IBucket.md'), 'utf-8');
      expect(row(iBucket, 'bucketarn')).not.toContain('member-required');

      // The rule lives in the row renderer, keyed on the table's kind.
      const required = { name: 'code', type: { primitive: 'string' } } as any;
      expect(renderExpandableProps([required], () => undefined, { optionalKind: 'input' }).join('\n'))
        .toContain('<span class="member-required">required</span>');
      expect(renderExpandableProps([required], () => undefined, { optionalKind: 'output' }).join('\n'))
        .not.toContain('member-required');
    });

    test('a value default renders inline in the header line', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      // A value default (one token, within budget) renders inline as `= value`
      // with no title and no ellipsis.
      expect(page).toMatch(/<span class="member-default" data-pagefind-ignore>= [^<\s]+<\/span>/);
      // The inline chip never carries a space — a spaced default is prose and
      // goes on its own `Default:` line instead, not in the header.
      const inline = [...page.matchAll(/<span class="member-default" data-pagefind-ignore>= ([^<]*)<\/span>/g)].map((m) => m[1]);
      expect(inline.length).toBeGreaterThan(0);
      for (const v of inline) {
        expect(v).not.toMatch(/\s/);
      }
    });

    /*
     * A descriptive (prose) default is shown in full on its own always-visible
     * line labelled `Default:`, not truncated and not behind the disclosure.
     */
    test('a descriptive default renders in full on a Default: line, not in the header', () => {
      const out = renderExpandableProps(
        [{
          name: 'physicalName',
          type: { primitive: 'string' },
          optional: true,
          docs: { default: 'Assigned by CloudFormation (recommended)' },
        }] as any,
        () => undefined,
      );
      const joined = out.join('\n');
      // Not in the header, and not truncated anywhere.
      expect(joined).not.toContain('member-default');
      expect(joined).not.toContain('…');
      // On an always-visible line (member-extra), not inside the disclosure.
      const extraAt = joined.indexOf('class="member-extra"');
      const detailsAt = joined.indexOf('class="member-disclosure"');
      const defaultAt = joined.indexOf('**Default:** Assigned by CloudFormation (recommended)');
      expect(extraAt).toBeGreaterThan(-1);
      expect(defaultAt).toBeGreaterThan(extraAt);
      expect(detailsAt === -1 || defaultAt < detailsAt).toBe(true);
      // Exactly one `Default:` — no duplicate between header and body.
      expect((joined.match(/\*\*Default:\*\*/g) ?? []).length).toBe(1);
    });

    /*
     * Most `@default` values in the assembly are jsii's prose form — a leading
     * `- ` meaning "no value, here is what happens instead". Rendered verbatim
     * after `= ` that reads as broken markup, and the previous assertion above
     * passes on it, so the shape needs pinning on the real corpus as well as
     * on a fixture.
     */
    test('a prose-form default loses its marker rather than rendering "= -"', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      const defaults = [...page.matchAll(/<span class="member-default" data-pagefind-ignore>= ([^<]+)<\/span>/g)]
        .map((m) => m[1]);
      expect(defaults.length).toBeGreaterThan(0);
      for (const value of defaults) {
        expect(value).not.toMatch(/^-\s/);
      }
    });

    test('the marker is stripped, and a negative number is left alone', () => {
      const prop = (name: string, dflt: string) => ({
        name,
        type: { primitive: 'string' },
        optional: true,
        docs: { default: dflt },
      });
      const out = renderExpandableProps(
        [
          prop('displayName', '- No display name'),
          prop('offset', '-1'),
          prop('dash', '-'),
        ] as any,
        () => undefined,
      ).join('\n');
      // Header spans carry only VALUE defaults now: `-1` qualifies (one token,
      // no space); `- No display name` strips to `No display name`, which has
      // spaces and is therefore prose; a bare `-` produces nothing.
      const shown = [...out.matchAll(/<span class="member-default" data-pagefind-ignore>= ([^<]*)<\/span>/g)]
        .map((m) => m[1]);
      expect(shown).toEqual(['-1']);
      // The stripped prose default shows in full on its own `Default:` line.
      expect(out).toContain('**Default:** No display name');
      // The bare marker earns no `Default:` line either.
      expect((out.match(/\*\*Default:\*\*/g) ?? []).length).toBe(1);
    });

    /*
     * Three properties in the assembly carry `@default -` with nothing after
     * it. The marker has to be recognized at end-of-string too, or those
     * render the bare `= -` the stripping exists to remove.
     */
    test('a default that is only the marker earns no header slot at all', () => {
      const page = readFileSync(
        join(outDir, 'docs', 'aws-cdk-lib.aws_ec2.AmazonLinuxImageProps.md'), 'utf-8');
      const at = page.indexOf('<div class="member-row" id="kernel" data-optional="input">');
      expect(at).toBeGreaterThan(-1);
      const line = page.slice(at, page.indexOf('</div>', at));
      expect(line).toContain('>kernel</code>');
      expect(line).not.toContain('member-default');
    });

    /*
     * The value-vs-prose split is keyed on internal whitespace and the inline
     * budget. A one-token value within budget stays inline; a spaced phrase, or
     * a token past the budget, is prose on its own full `Default:` line.
     */
    test('the value-vs-prose split decides inline chip versus full Default: line', () => {
      const prop = (name: string, dflt: string) => ({
        name,
        type: { primitive: 'string' },
        optional: true,
        docs: { default: dflt },
      });
      // A spaced phrase, 24 chars: prose, shown in full, not inline.
      const phrase = 'No filtering on region!!';
      expect(phrase).toHaveLength(24);
      // A single token past the 32-char budget: prose, shown in full, not inline.
      const longToken = 'aws_cdk_lib.RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE';
      expect(longToken.length).toBeGreaterThan(32);
      expect(longToken).not.toMatch(/\s/);
      // A single token within budget: value, inline.
      const value = 'RemovalPolicy.DESTROY';
      const out = renderExpandableProps(
        [prop('region', phrase), prop('policy', longToken), prop('mode', value)] as any,
        () => undefined,
      ).join('\n');
      // Only the within-budget token is an inline chip.
      const inline = [...out.matchAll(/<span class="member-default" data-pagefind-ignore>= ([^<]*)<\/span>/g)].map((m) => m[1]);
      expect(inline).toEqual([value]);
      // Both prose defaults render in full on their own line, untruncated.
      expect(out).toContain(`**Default:** ${phrase}`);
      expect(out).toContain(`**Default:** ${longToken}`);
      expect(out).not.toContain('…');
    });

    /**
     * A jsii `@default` is a doc block, so it can span several lines and even
     * contain a blank one. A multi-line default is prose, so it renders on its
     * own `Default:` line; `defaultText` still collapses the block to one line
     * first, so a blank line cannot terminate the surrounding raw-HTML block
     * and no emitted line is left mid-markup. A single-line default never
     * exercises this, so the unit suite can be green while the docs build fails.
     */
    test('a multi-line default collapses onto a single Default: line', () => {
      const multiline = 'Default priorities:\n\n- 100 for `SetTag`\n- 200 for `RemoveTag`';
      const out = renderExpandableProps(
        [{
          name: 'priority',
          type: { primitive: 'number' },
          optional: true,
          docs: { default: multiline },
        }] as any,
        () => undefined,
      );
      // The header line is ONE line that closes itself, and carries no default
      // chip (a multi-line default is prose).
      const headers = out.filter((line) => line.includes('class="member-line"'));
      expect(headers).toHaveLength(1);
      expect(headers[0].endsWith('</div>')).toBe(true);
      expect(headers[0]).not.toContain('member-default');
      // The collapsed default is one line of prose, no raw newline survived.
      const joined = out.join('\n');
      expect(joined).toContain('**Default:** Default priorities: - 100 for `SetTag` - 200 for `RemoveTag`');
    });

    test('construct props sections use the member-row layout', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      const propsIdx = page.indexOf('## Construct Props {#props-bucketprops}');
      expect(propsIdx).toBeGreaterThan(-1);
      expect(page.indexOf('<div class="props-table member-list" v-pre>', propsIdx))
        .toBeGreaterThan(propsIdx);
    });
  });

  describe('summary lines render Markdown links', () => {
    test('the CfnFunction runtime summary links the word runtime to the Lambda runtimes page', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_lambda.CfnFunction.md'), 'utf-8');
      const row = page.match(/<div class="member-row" id="runtime"[\s\S]*?<div class="member-summary"[^>]*>([^\n]*)<\/div>/);
      expect(row).not.toBeNull();
      const summary = row![1];
      // Opens in a new tab like every other external link on the page.
      expect(summary).toContain(
        '<a href="https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html" target="_blank" rel="noopener noreferrer">runtime</a>',
      );
      expect(summary).not.toMatch(/\[runtime\]|\(https:/);
    });
  });

  describe('methods render as member rows too', () => {
    test('a method is one row carrying its full signature inline', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      expect(page).toContain('## Methods');
      expect(page).toContain('<div class="methods-table member-list" v-pre>');
      expect(page).toMatch(/<code class="member-signature"><span class="sig-name">grantRead<\/span>/);
      // No per-member heading and no full-width signature block.
      expect(page).not.toContain('### grantRead');
      expect(page).not.toContain('<pre v-pre class="signature" data-pagefind-ignore>');
    });

    test('every parameter type and the return type stays its own link', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      // Anchored on a NAMED method: the first signature on the page may take
      // only primitives, which would make this pass or fail on ordering
      // rather than on whether parameter types are linked. grantRead takes an
      // IGrantable and returns a Grant, so both must resolve to anchors.
      const at = page.indexOf('<span class="sig-name">grantRead</span>');
      expect(at).toBeGreaterThan(-1);
      const row = page.slice(at, page.indexOf('</code>', at));
      // A signature with parameters must link more than one type, or the row
      // has collapsed the parameter types into plain text.
      const links = (row.match(/<a class="sig-type"/g) ?? []).length;
      expect(links).toBeGreaterThan(1);
    });

    test('method detail folds into the shared disclosure', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      expect(page).toContain('<details class="member-disclosure">');
      expect(page).toContain('**Parameters**');
      // The parallel method-only vocabulary is gone: one control, one body
      // surface, shared by both sections, enforced structurally.
      expect(page).not.toContain('method-details');
    });

    test('the section heading survives; per-member headings do not', () => {
      // Members carry no headings of their own. The outline keeps its section
      // entries and deep links go through the `#` permalink, which resolves
      // to the same slug a per-member heading would have produced.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      const methods = page.slice(page.indexOf('## Methods'));
      expect(methods).toContain('## Methods');
      expect(methods).not.toMatch(/^### /m);
      expect(methods).toContain('<a class="member-permalink" href="#grantread"');
    });
  });

  describe('page structure', () => {
    test('construct pages order: inheritance -> props -> properties -> methods', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.Bucket.md'), 'utf-8');
      const chain = page.indexOf('inheritance-chain');
      const props = page.indexOf('## Construct Props {#props-bucketprops}');
      const properties = page.indexOf('## Properties');
      const methods = page.indexOf('## Methods');
      expect(chain).toBeGreaterThan(-1);
      expect(chain).toBeLessThan(props);
      expect(props).toBeLessThan(properties);
      expect(properties).toBeLessThan(methods);
    });

    test('class pages put properties before methods', () => {
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.TagManager.md'), 'utf-8');
      const properties = page.indexOf('## Properties');
      const methods = page.indexOf('## Methods');
      expect(properties).toBeGreaterThan(-1);
      expect(properties).toBeLessThan(methods);
    });
  });

  describe('type-summary tooltips', () => {
    test('docgen writes a content-hashed type-summary lookup beside the api-sidebar assets', () => {
      const file = hashedAssetPath(join(publicDir, 'api-sidebar'), 'type-summaries');
      const summaries = JSON.parse(readFileSync(file, 'utf-8'));
      expect(file.endsWith(`type-summaries.${assetHash(readFileSync(file, 'utf-8'))}.js`)).toBe(true);
      expect(existsSync(join(publicDir, 'type-summaries.json'))).toBe(false);
      expect(summaries['/v2/docs/aws-cdk-lib.aws_s3.Bucket']).toEqual({
        name: 'Bucket',
        // `kind` stays the classification value: `searchKind` derives the
        // Pagefind filter from its first word, and the module type lists print it.
        kind: 'Construct (L2)',
        // The reader-facing label and its level ride alongside for the hover
        // preview's chip, so the preview and the page's kind chip
        // are the same string from the same helper.
        label: 'L2 construct',
        // The canonical `ConstructLevel`, identical to what the sidebar nav
        // data emits — one field name, one value, for one determination.
        level: 'L2',
        summary: expect.any(String),
      });
      expect(summaries['/v2/docs/aws-cdk-lib.aws_s3.BucketProps'].kind).toBe('Struct');
      expect(summaries['/v2/docs/aws-cdk-lib.aws_s3.BucketEncryption'].kind).toBe('Enum');
      // Unleveled kinds carry NEITHER field, so the file does not grow for
      // the thousands of types that have no construct level to show.
      for (const key of [
        '/v2/docs/aws-cdk-lib.aws_s3.BucketProps',
        '/v2/docs/aws-cdk-lib.aws_s3.BucketEncryption',
      ]) {
        expect(summaries[key]).not.toHaveProperty('label');
        expect(summaries[key]).not.toHaveProperty('level');
      }
    });

    test('no public dir option, no summaries file', () => {
      // The main generation above passed publicDir; a run without it must not throw
      const bare = mkdtempSync(join(tmpdir(), 'api-layout-bare-'));
      try {
        generateDocs({ modules: ['constructs'] }, { outDir: join(bare, 'modules'), packageRoot: ROOT, languages: ['ts'] });
        expect(readdirSync(bare)).toEqual(['modules']);
      } finally {
        rmSync(bare, { recursive: true, force: true });
      }
    });
  });

  describe('theme integration', () => {
    const css = () => readFileSync(resolve(THEME_DIR, 'api-layout.css'), 'utf-8');

    test('the Properties and Methods section headers are distinct from a symbol name', () => {
      // The `## Properties` / `## Methods` headings (h2#properties, h2#methods)
      // sit directly above member rows, so their font size must stay clearly
      // above a symbol name's.
      // The header font size is the --density-section-header-font token and
      // the name size (`.member-list .member-line`) is --density-member-name-font,
      // both declared once on :root in density.css (Balanced), per ADR
      // 2026-10-23-layout-density. Resolve them from that :root block.
      const dcss = readFileSync(resolve(THEME_DIR, 'density.css'), 'utf-8');
      const root = dcss.slice(dcss.indexOf(':root {'), dcss.indexOf('}', dcss.indexOf(':root {')));
      const remToken = (name: string) => Number((root.match(new RegExp(`--density-${name}:\\s*([\\d.]+)rem;`)) ?? [])[1]);
      const headerSize = remToken('section-header-font');
      const nameSize = remToken('member-name-font');
      expect(nameSize).toBeGreaterThan(0);
      expect(headerSize).toBe(1.4);
      expect(headerSize).toBeGreaterThan(nameSize);
    });

    describe('the deprecated marker is legible in both schemes', () => {
      // The row's own surface is the page background, which custom.css sets per
      // scheme — so the contrast is computed against the value that actually
      // ships rather than an assumed white.
      const theme = () =>
        readFileSync(resolve(import.meta.dirname, '../docs/.vitepress/theme/custom.css'), 'utf-8');

      const hex = (block: string, name: string): string => {
        const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
        if (!match) {
          throw new Error(`variable ${name} not found as a hex color`);
        }
        return match[1];
      };

      const luminance = (value: string): number => {
        const channels = [1, 3, 5].map((i) => {
          const c = parseInt(value.slice(i, i + 2), 16) / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };

      const contrast = (a: string, b: string): number => {
        const [la, lb] = [luminance(a), luminance(b)];
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
      };

      const split = (sheet: string) => ({
        light: sheet.slice(sheet.indexOf(':root {'), sheet.indexOf('.dark {')),
        dark: sheet.slice(sheet.indexOf('.dark {')),
      });

      test.each(['light', 'dark'] as const)('%s mode meets AA on the page background', (scheme) => {
        const layout = split(css())[scheme];
        const surface = split(theme())[scheme];
        expect(contrast(hex(layout, '--api-c-deprecated'), hex(surface, '--vp-c-bg')))
          .toBeGreaterThanOrEqual(4.5);
      });

      test.each(['light', 'dark'] as const)('%s mode: the theme\'s own text tokens keep AA on the flash color', (scheme) => {
        // The flash starts at its darkest and, under reduced motion, stays. The
        // tokens this theme declares are checked here; text-2 comes from
        // VitePress and is measured as a rendered color in the e2e spec.
        const layout = split(css())[scheme];
        const surface = split(theme())[scheme];
        const signatures = split(readFileSync(join(THEME_DIR, 'signatures.css'), 'utf-8'))[scheme];
        const flash = hex(layout, '--api-c-flash');
        const texts = [
          hex(surface, '--vp-c-text-1'),
          hex(surface, '--vp-c-brand-1'),
          hex(surface, '--vp-c-brand-2'),
          hex(layout, '--api-c-type'),
          hex(layout, '--api-c-deprecated'),
          hex(signatures, '--sig-c-type-param'),
        ];
        for (const text of texts) {
          expect([scheme, text, contrast(text, flash) >= 4.5]).toEqual([scheme, text, true]);
        }
      });

      test.each(['light', 'dark'] as const)('%s mode: --th-dep-edge clears 3:1 on the page', (scheme) => {
        const layout = split(css())[scheme];
        const surface = split(theme())[scheme];
        expect(contrast(hex(layout, '--th-dep-edge'), hex(surface, '--vp-c-bg'))).toBeGreaterThanOrEqual(3);
      });

      test.each(['light', 'dark'] as const)('%s mode: --th-dep-text clears 7:1 on --th-dep-bg', (scheme) => {
        const layout = split(css())[scheme];
        expect(contrast(hex(layout, '--th-dep-text'), hex(layout, '--th-dep-bg'))).toBeGreaterThanOrEqual(7);
      });
    });

  });

  describe('long translated types wrap inside their row', () => {
    test('a dot in a long qualified name is a break point, and only in the visible copy', () => {
      // The renderer follows every dot in a qualified name longer than the
      // narrowest column holds with a `<wbr>`, so a nested-type name wraps
      // after the dot rather than running past the row. A short name gets
      // none: its dot would be taken before the space or bracket beside it.
      // The `title` is plain text and keeps the spelling intact, and an
      // `href` keeps its dots so the link still resolves.
      // Two L1s' props carry nested-type names on both sides of the budget:
      // `CfnTopic.LoggingConfigProperty` and `CfnBucket.AccelerateConfigurationProperty`.
      const pages = ['aws-cdk-lib.aws_sns.CfnTopicProps.md', 'aws-cdk-lib.aws_s3.CfnBucketProps.md']
        .map((name) => readFileSync(join(outDir, 'docs', name), 'utf-8'));
      // The type span nests `sig-punct` spans, so its end is the matching close tag, not the first `</span>`.
      const typeSpans = (page: string): { attrs: string; inner: string }[] => {
        const out = [];
        for (const open of page.matchAll(/<span class="member-type"([^>]*)>/g)) {
          let depth = 1;
          const tags = page.slice(open.index + open[0].length).matchAll(/<\/?span\b/g);
          for (const tag of tags) {
            depth += tag[0] === '<span' ? 1 : -1;
            if (depth === 0) {
              out.push({ attrs: open[1], inner: page.slice(open.index + open[0].length, open.index + open[0].length + tag.index) });
              break;
            }
          }
        }
        return out;
      };
      const names = pages.flatMap(typeSpans).flatMap(({ attrs, inner }) => {
        expect(attrs).not.toContain('<wbr>');
        for (const [, href] of inner.matchAll(/href="([^"]*)"/g)) {
          expect(href).not.toContain('<wbr>');
        }
        // Qualified names in the text, with any `<wbr>` the renderer put inside them.
        return [...inner.replace(/<(?!wbr>)[^>]*>/g, ' ').matchAll(/[\w.]+(?:<wbr>[\w.]*)*/g)]
          .map(([name]) => ({ name, text: name.replace(/<wbr>/g, '') }));
      });
      const dotted = names.filter(({ text }) => text.includes('.'));
      const long = dotted.filter(({ text }) => text.length > 32);
      const short = dotted.filter(({ text }) => text.length <= 32);
      expect(long.length).toBeGreaterThan(0);
      expect(short.length).toBeGreaterThan(0);
      for (const { name, text } of long) {
        expect(name.match(/\.<wbr>/g)?.length).toBe(text.split('.').length - 1);
      }
      for (const { name } of short) {
        expect(name).not.toContain('<wbr>');
      }
    });

    test('the summary sits in its own block, so it never shares the line with the type', () => {
      // On one line with the type, the shrink would have to be weighted so a
      // long description yields before the type wraps. The summary sits in
      // its own block instead, which removes the competition rather than
      // tuning it — so it must NOT be inside the header line, and must carry
      // no clamp of its own, being free to wrap.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      expect(page).toMatch(/<\/div>\n<div class="member-summary"[^>]*>/);
      expect(page).not.toMatch(/<div class="member-line"[^>]*>[^\n]*<div class="member-summary"[^>]*>/);
    });

    test('the type keeps its full value in a title', () => {
      // The row is the only place the type appears, and the title is its
      // plain-text spelling without the `<wbr>` break points.
      // This fixture generates TypeScript alone; the translated spellings are
      // asserted in the e2e spec, against the five-language build that ships.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      const typed = [...page.matchAll(/<span class="member-type"([^>]*)>/g)];
      expect(typed.length).toBeGreaterThan(0);
      for (const span of typed) {
        expect(span[1]).toMatch(/ title="[^"]+"/);
      }
    });

    test('a wrapped type keeps every link it had', () => {
      // The anchors are children of the type span, so the break points must
      // not change an href — the type stays a way to navigate.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      const inType = page.slice(page.indexOf('<span class="member-type'));
      expect(inType).toContain('<a class="sig-type" title="" href="');
    });

    test('a linked type does not show two tooltips at once', () => {
      // A native `title` is inherited by descendants, and `type-tooltips.ts`
      // already renders a hover card for any link into the API docs — so the
      // span's title has to be blanked over the anchors or every linked type
      // in every props table shows the browser bubble on top of the card.
      // Scoped to the type spans: signature anchors have no titled ancestor
      // and are deliberately left alone.
      const page = readFileSync(join(outDir, 'docs', 'aws-cdk-lib.aws_s3.BucketProps.md'), 'utf-8');
      const spans = [...page.matchAll(/<span class="member-type"[^>]*>(.*?)<\/span>/g)]
        .map((m) => m[1])
        .filter((inner) => inner.includes('<a class="sig-type"'));
      expect(spans.length).toBeGreaterThan(0);
      for (const inner of spans) {
        for (const anchor of inner.matchAll(/<a class="sig-type"([^>]*)>/g)) {
          expect(anchor[1]).toContain('title=""');
        }
      }
    });
  });
});

describe('renderTypeMetadata', () => {
  test('no rows renders nothing at all -- not an empty container', () => {
    // A page with no provenance must emit no markup at all, which is what
    // lets the six renderers call the emitter unconditionally.
    expect(renderTypeMetadata([])).toEqual([]);
  });

  test('a fourth row is just a row -- the emitter is not arity-bound', () => {
    const rows: TypeMetadataRow[] = [
      { label: 'CloudFormation', value: '<code>AWS::S3::Bucket</code>' },
      { label: 'L1 type', value: '<code>CfnBucket</code>' },
      { label: 'Source', value: '<a href="https://example.com/x.ts#L1">Source</a>' },
      { label: 'Since', value: '<code>2.100.0</code>' },
    ];
    const [html, blank] = renderTypeMetadata(rows);
    expect(blank).toBe('');
    expect([...html.matchAll(/<th class="type-metadata-label" scope="row">([^<]*)<\/th>/g)].map((m) => m[1]))
      .toEqual(['CloudFormation', 'L1 type', 'Source', 'Since']);
    expect((html.match(/<td class="type-metadata-value">/g) ?? [])).toHaveLength(4);
    expect((html.match(/<tr>/g) ?? [])).toHaveLength(4);
    expect((html.match(/<table /g) ?? [])).toHaveLength(1);
    expect(html).toContain('aria-label="Type metadata"');
  });

  test('labels are escaped and values are passed through as the pre-escaped HTML they are', () => {
    const [html] = renderTypeMetadata([{ label: 'A & B', value: '<code>x &amp; y</code>' }]);
    expect(html).toContain('<th class="type-metadata-label" scope="row">A &amp; B</th>');
    expect(html).toContain('<td class="type-metadata-value"><code>x &amp; y</code></td>');
  });
});

describe('withFilterSettings row order', () => {
  test("deprecated rows go after the other rows, and a kind group's Type index row stays last", () => {
    const everything: FilterSettings = { constructs: 'all', deprecated: true, experimental: true, helperTypes: true };
    const group: ApiSidebarNode = {
      text: 'Others',
      kindGroup: true,
      items: [
        { text: 'Old', kind: 'class', link: '/old', stability: 'deprecated' },
        { text: 'New', kind: 'class', link: '/new' },
        { text: 'Type index', link: '/index' },
      ],
    };
    const [shown] = withFilterSettings([{ text: 'Service', items: [group] }], everything, '/none');
    expect(shown.items![0].items!.map((row) => row.text)).toEqual(['New', 'Old', 'Type index']);
  });

  test('a kind-less row ahead of the first type row keeps its place', () => {
    const everything: FilterSettings = { constructs: 'all', deprecated: true, experimental: true, helperTypes: true };
    const list: ApiSidebarNode = {
      text: 'aws_s3',
      items: [
        { text: 'Overview', link: '/overview' },
        { text: 'Old', kind: 'class', link: '/old', stability: 'deprecated' },
        { text: 'New', kind: 'class', link: '/new' },
      ],
    };
    const [shown] = withFilterSettings([list], everything, '/none');
    expect(shown.items!.map((row) => row.text)).toEqual(['Overview', 'New', 'Old']);
  });
});
