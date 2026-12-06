import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { gzipSync } from 'zlib';
import { hashedAssetPath } from './hashed-assets.js';
import {
  chunkNames,
  frameworkViewTree,
  packagesViewTree,
  servicesViewTree,
  withChunk,
  type ApiSidebarNode,
} from '../docs/.vitepress/theme/api-sidebar.js';
import { generateDocs } from '../src/docgen/index.js';
import { FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES } from '../src/framework-view.js';

const ROOT = resolve(import.meta.dirname, '..');

// Every overview page docgen writes has one row in the Explorer's Packages view. Built on the real packages: the
// main library with its `interfaces` and mixins modules, the base library, a service's own alpha package, a package
// whose types all sit in mixins modules, and a package with no type at all.
describe('overview pages and the Packages view', () => {
  let tmp: string;
  let outDir: string;
  let publicDir: string;

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'packages-overview-rows-'));
    outDir = join(tmp, 'modules');
    publicDir = join(tmp, 'public');
    generateDocs(
      {
        modules: [
          'aws-cdk-lib',
          'constructs',
          '@aws-cdk/aws-codestar-alpha',
          '@aws-cdk/mixins-preview',
          '@aws-cdk/metrics-facade-alpha',
        ],
      },
      { outDir, publicDir, packageRoot: ROOT, languages: ['ts'] },
    );
  });

  afterAll(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  const skeletonBody = (): string => readFileSync(hashedAssetPath(join(publicDir, 'api-sidebar'), 'sidebar'), 'utf-8');
  const readSkeleton = (): ApiSidebarNode[] => JSON.parse(skeletonBody());
  function loadedTree(): ApiSidebarNode[] {
    let tree = readSkeleton();
    for (const chunk of chunkNames(tree)) {
      tree = withChunk(tree, chunk, JSON.parse(readFileSync(join(publicDir, 'api-sidebar', 'chunks', chunk), 'utf-8')));
    }
    return tree;
  }
  const links = (nodes: readonly ApiSidebarNode[]): string[] =>
    nodes.flatMap((node) => [...(node.link ? [node.link] : []), ...links(node.items ?? [])]);
  const overviewLinks = (nodes: readonly ApiSidebarNode[]): string[] =>
    links(nodes).filter((link) => link.endsWith('-readme')).sort();
  /** The overview pages docgen wrote, as site links, read from the files. */
  const writtenOverviews = (): string[] =>
    readdirSync(join(outDir, 'docs'))
      .filter((file) => file.endsWith('-readme.md'))
      .map((file) => `/v2/docs/${file.slice(0, -'.md'.length)}`)
      .sort();
  const find = (nodes: readonly ApiSidebarNode[] | undefined, text: string): ApiSidebarNode => {
    const node = (nodes ?? []).find((n) => n.text === text);
    if (!node) throw new Error(`no ${text}`);
    return node;
  };

  test('every overview page written is the link of exactly one Overview row', () => {
    const written = writtenOverviews();
    const rows = overviewLinks(packagesViewTree(loadedTree()));
    expect(written.length).toBeGreaterThan(600);
    expect(new Set(rows).size).toBe(rows.length);
    expect(rows).toEqual(written);
  });

  test('a module with no overview page has no Overview row', () => {
    const view = packagesViewTree(loadedTree());
    // The rule follows the pages that exist: a module row lists Overview exactly when its page was written.
    const written = new Set(writtenOverviews());
    const without: string[] = [];
    for (const pkg of view) {
      const id = pkg.text.replace('/', '_');
      for (const row of pkg.items!.find((node) => node.text === 'Modules')?.items ?? []) {
        const hasPage = written.has(`/v2/docs/${id}.${row.text}-readme`);
        expect([row.text, row.items!.some((item) => item.text === 'Overview')]).toEqual([row.text, hasPage]);
        if (!hasPage) without.push(`${id}.${row.text}`);
      }
    }
    // A generated events module is one of them: it has types and no overview page.
    expect(without.length).toBeGreaterThan(0);
    expect(without.some((id) => id.endsWith('.events'))).toBe(true);
  });

  test('a package with no type has a heading with a count of 0 and one Overview row', () => {
    // From the skeleton alone: nothing of the package sits in a chunk.
    const facade = find(packagesViewTree(readSkeleton()), '@aws-cdk/metrics-facade-alpha');
    expect(facade.count).toBe(0);
    expect(facade.ownChunk).toBeUndefined();
    expect(facade.items).toEqual([{ text: 'Overview', link: '/v2/docs/@aws-cdk_metrics-facade-alpha-readme' }]);
  });

  test('a package whose types sit in its modules has an Overview row above Modules', () => {
    const preview = find(packagesViewTree(loadedTree()), '@aws-cdk/mixins-preview');
    expect(preview.items!.slice(0, 2).map((row) => row.text)).toEqual(['Overview', 'Modules']);
    expect(preview.items![0].link).toBe('/v2/docs/@aws-cdk_mixins-preview-readme');
    const mixins = find(preview.items![1].items, 'aws_s3.mixins');
    expect(mixins.items![0]).toEqual({ text: 'Overview', link: '/v2/docs/@aws-cdk_mixins-preview.aws_s3.mixins-readme' });
  });

  test('an interfaces module opens to one Overview row, and its closed count is its type rows', () => {
    const row = (tree: ApiSidebarNode[]) =>
      find(find(find(packagesViewTree(tree), 'aws-cdk-lib').items, 'Modules').items, 'interfaces.aws_sns');
    const closed = row(readSkeleton());
    const open = row(loadedTree());
    expect(open.items!.filter((item) => item.text === 'Overview')).toEqual([
      { text: 'Overview', link: '/v2/docs/aws-cdk-lib.interfaces.aws_sns-readme' },
    ]);
    expect(open.items![0].text).toBe('Overview');
    expect(open.count).toBe(closed.count);
    expect(closed.count).toBeGreaterThan(0);
    // The Overview shows while the chunk loads.
    expect(closed.items).toEqual([{ text: 'Overview', link: '/v2/docs/aws-cdk-lib.interfaces.aws_sns-readme' }]);
    expect(typeof closed.chunk).toBe('string');
  });

  test('the Services and Framework views list no structural module overview', () => {
    const tree = loadedTree();
    const framework = frameworkViewTree(tree, FRAMEWORK_CORE_GROUPS, FRAMEWORK_MODULES);
    const listed = [...links(servicesViewTree(tree)), ...links(framework)];
    expect(listed.length).toBeGreaterThan(1000);
    const structural = listed.filter((link) => /\.interfaces(\.|-readme$)|\.mixins-readme$/.test(link) && link.endsWith('-readme'));
    expect(structural).toEqual([]);
    expect(listed).not.toContain('/v2/docs/@aws-cdk_metrics-facade-alpha-readme');
    // No chunk holds a row for a flagged page: the chunks are what those two views read.
    const chunkRows = new Set(links(tree));
    const flagged = readSkeleton()
      .flatMap((root) => root.items!)
      .flatMap((section) => section.modules!.filter((_, index) => section.moduleOverviews?.[index] === '1'));
    expect(flagged.length).toBeGreaterThan(300);
    expect(flagged.filter((id) => chunkRows.has(`/v2/docs/${id}-readme`))).toEqual([]);
  });

  test('the flags add less than 1 KB gzip to the skeleton', () => {
    const body = skeletonBody();
    const without = JSON.stringify(
      (JSON.parse(body) as ApiSidebarNode[]).map((root) => ({
        ...root,
        items: root.items!.map(({ moduleOverviews: _flags, ...section }) => section),
      })),
    );
    const growth = gzipSync(body).length - gzipSync(without).length;
    expect(growth).toBeGreaterThan(0);
    expect(growth).toBeLessThan(1024);
  });
});
