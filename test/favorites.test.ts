import { readFileSync } from 'fs';
import { resolve } from 'path';
import { withFavoritesSearchBoost } from '../docs/.vitepress/theme/favorites-client.js';
import {
  apiPathFrom,
  ALIASES_STORAGE_KEY,
  categoryFor,
  COLLAPSED_GROUPS_STORAGE_KEY,
  COLLAPSED_STORAGE_KEY,
  FavoritesStore,
  GROUP_ORDER_STORAGE_KEY,
  GROUPS_STORAGE_KEY,
  normalizePath,
  pageId,
  rankFavoritesFirst,
  readCollapsed,
  serviceNameFor,
  STORAGE_KEY,
  StorageLike,
  UNGROUPED,
  writeCollapsed,
} from '../docs/.vitepress/theme/favorites.js';
import {
  MAX_SEARCH_CANDIDATES,
  MAX_SEARCH_RESULTS,
} from '../docs/.vitepress/theme/search-client.js';

const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

class FakeStorage implements StorageLike {
  private readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

const bucket = {
  path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket',
  title: 'Bucket',
};
const queue = {
  path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue',
  title: 'Queue',
};

describe('favorite pages', () => {
  describe('star/unstar logic', () => {
    test('add stars a page and isFavorite reflects it', () => {
      const store = new FavoritesStore(new FakeStorage());
      expect(store.add(bucket)).toBe(true);
      expect(store.isFavorite(bucket.path)).toBe(true);
      expect(store.isFavorite(queue.path)).toBe(false);
    });

    test('add refuses duplicates', () => {
      const store = new FavoritesStore(new FakeStorage());
      expect(store.add(bucket)).toBe(true);
      expect(store.add(bucket)).toBe(false);
      expect(store.list()).toHaveLength(1);
    });

    test('remove unstars a page', () => {
      const store = new FavoritesStore(new FakeStorage());
      store.add(bucket);
      expect(store.remove(bucket.path)).toBe(true);
      expect(store.isFavorite(bucket.path)).toBe(false);
      expect(store.remove(bucket.path)).toBe(false);
    });

    test('toggle stars then unstars', () => {
      const store = new FavoritesStore(new FakeStorage());
      expect(store.toggle(bucket)).toEqual({ favorited: true, rejected: false });
      expect(store.toggle(bucket)).toEqual({ favorited: false, rejected: false });
    });

    test('no cap: the twenty-first page can be starred', () => {
      const store = new FavoritesStore(new FakeStorage());
      for (let i = 0; i < 25; i++) {
        expect(store.add({ path: `/v2/docs/pkg.Page${i}`, title: `Page ${i}` })).toBe(true);
      }
      expect(store.add(bucket)).toBe(true);
      expect(store.toggle(queue)).toEqual({ favorited: true, rejected: false });
      expect(store.list()).toHaveLength(27);
    });

    test('subscribe notifies on changes and unsubscribe stops it', () => {
      const store = new FavoritesStore(new FakeStorage());
      const seen: number[] = [];
      const unsubscribe = store.subscribe((entries) => seen.push(entries.length));
      store.add(bucket);
      store.remove(bucket.path);
      unsubscribe();
      store.add(queue);
      expect(seen).toEqual([1, 0]);
    });
  });

  describe('persistence', () => {
    test('favorites round-trip through storage', () => {
      const storage = new FakeStorage();
      const first = new FavoritesStore(storage);
      first.add(bucket);
      first.add(queue);

      const second = new FavoritesStore(storage);
      expect(second.list()).toEqual([
        { ...bucket, group: 'Storage' },
        { ...queue, group: 'Application integration' },
      ]);
    });

    test('works without any storage (SSR)', () => {
      const store = new FavoritesStore(undefined);
      expect(store.add(bucket)).toBe(true);
      expect(store.isFavorite(bucket.path)).toBe(true);
    });

    test('corrupt stored JSON is discarded, not thrown', () => {
      const storage = new FakeStorage();
      storage.setItem(STORAGE_KEY, '{not json');
      expect(new FavoritesStore(storage).list()).toEqual([]);
      storage.setItem(STORAGE_KEY, '{"a":1}');
      expect(new FavoritesStore(storage).list()).toEqual([]);
      storage.setItem(STORAGE_KEY, '[{"path":1,"title":2},{"path":"/api/x","title":"X"}]');
      expect(new FavoritesStore(storage).list()).toEqual([{ path: '/api/x', title: 'X' }]);
    });

    test('every stored entry loads, however many there are', () => {
      const storage = new FakeStorage();
      const oversized = Array.from({ length: 25 }, (_, i) => ({
        path: `/v2/docs/pkg.Page${i}`,
        title: `Page ${i}`,
      }));
      storage.setItem(STORAGE_KEY, JSON.stringify(oversized));
      expect(new FavoritesStore(storage).list()).toHaveLength(25);
    });

    test('reload picks up external storage changes (cross-tab sync)', () => {
      const storage = new FakeStorage();
      const store = new FavoritesStore(storage);
      storage.setItem(STORAGE_KEY, JSON.stringify([bucket]));
      expect(store.list()).toEqual([]);
      store.reload();
      expect(store.list()).toEqual([{ ...bucket, group: 'Storage' }]);
    });
  });

  describe('path normalization', () => {
    test('strips .html so route and link forms match', () => {
      expect(normalizePath('/api/modules/ts/x/Y.html')).toBe('/api/modules/ts/x/Y');
    });

    test('collapses trailing index to the directory form', () => {
      expect(normalizePath('/api/index.html')).toBe('/api/');
      expect(normalizePath('/api/index')).toBe('/api/');
    });

    test('isFavorite matches across .html and clean forms', () => {
      const store = new FavoritesStore(new FakeStorage());
      store.add({ path: `${bucket.path}.html`, title: bucket.title });
      expect(store.isFavorite(bucket.path)).toBe(true);
    });

    test('apiPathFrom extracts base-stripped api paths from result URLs', () => {
      expect(apiPathFrom('/cdk-docs/v2/modules/ts/x/Y.html')).toBe('/v2/modules/ts/x/Y');
      expect(apiPathFrom('/cdk-docs/v2/modules/ts/x/Y.html#anchor')).toBe('/v2/modules/ts/x/Y');
      expect(apiPathFrom('/cdk-docs/versions.html')).toBeUndefined();
    });

    test('apiPathFrom strips the hosted base that route paths carry', () => {
      expect(apiPathFrom('/cdk/api/v2/docs/aws-cdk-lib.aws_sns.Topic.html')).toBe(
        '/v2/docs/aws-cdk-lib.aws_sns.Topic',
      );
      expect(apiPathFrom('/cdk/api/v2/')).toBe('/v2/');
      expect(apiPathFrom('/v2/docs/aws-cdk-lib.aws_sns.Topic.html')).toBe(
        '/v2/docs/aws-cdk-lib.aws_sns.Topic',
      );
      expect(apiPathFrom('/cdk/api/versions.html')).toBeUndefined();
    });
  });

  describe('search boosting', () => {
    test('rankFavoritesFirst moves starred items to the front, stably', () => {
      const items = ['a', 'b', 'c', 'd', 'e'];
      const starred = new Set(['d', 'b']);
      expect(rankFavoritesFirst(items, (i) => starred.has(i))).toEqual([
        'b', 'd', 'a', 'c', 'e',
      ]);
    });

    test('rankFavoritesFirst is a no-op without favorites', () => {
      const items = ['a', 'b', 'c'];
      expect(rankFavoritesFirst(items, () => false)).toEqual(items);
    });

    test('search returns the first display results without loading candidates', async () => {
      const dataLoads = Array.from({ length: MAX_SEARCH_CANDIDATES + 5 }, () => 0);
      const results = dataLoads.map((_, index) => ({
        data: async () => {
          dataLoads[index] += 1;
          return { url: `/v2/docs/pkg.Page${index}.html` };
        },
      }));
      const handle = withFavoritesSearchBoost(
        { debouncedSearch: async () => ({ results }) },
        new FavoritesStore(new FakeStorage()),
      );

      const search = await handle.debouncedSearch!();

      expect(search?.results).toEqual(results.slice(0, MAX_SEARCH_RESULTS));
      expect(dataLoads.every((loads) => loads === 0)).toBe(true);
    });

    test('search can boost a favorite from the bounded candidate pool', async () => {
      const dataLoads = Array.from({ length: MAX_SEARCH_CANDIDATES + 5 }, () => 0);
      const results = dataLoads.map((_, index) => ({
        data: async () => {
          dataLoads[index] += 1;
          return { url: `/v2/docs/pkg.Page${index}.html` };
        },
      }));
      const store = new FavoritesStore(new FakeStorage());
      store.add({ path: '/v2/docs/pkg.Page40', title: 'Page 40' });
      const handle = withFavoritesSearchBoost(
        { debouncedSearch: async () => ({ results }) },
        store,
      );

      const search = await handle.debouncedSearch!();

      expect(search?.results).toHaveLength(MAX_SEARCH_RESULTS);
      expect(search?.results?.[0]).toBe(results[40]);
      expect(
        dataLoads.slice(0, MAX_SEARCH_CANDIDATES).every((loads) => loads === 1),
      ).toBe(true);
      expect(
        dataLoads.slice(MAX_SEARCH_CANDIDATES).every((loads) => loads === 0),
      ).toBe(true);
    });

    test('client module wraps the pagefind handle and exposes the shared store', () => {
      const source = readFileSync(resolve(THEME_DIR, 'favorites-client.ts'), 'utf-8');
      expect(source).toContain('__pagefind__');
      expect(source).toContain('debouncedSearch');
      expect(source).toContain('__cdkDocsFavorites');
      expect(source).toContain('rankFavoritesFirst');
    });
  });

  describe('theme wiring', () => {
    const entry = readFileSync(resolve(THEME_DIR, 'index.ts'), 'utf-8');

    test('star toggle renders through the doc-before layout slot', () => {
      expect(entry).toMatch(/"doc-before":[^\n]*h\(FavoriteStar\)/);
    });

    test('favorites section renders through the sidebar-nav-before slot', () => {
      // The sidebar-nav-before slot hosts both the symbol filter and the
      // favorites list, and the slot's children sit inside one
      // `.sidebar-header` wrapper so they can be pinned as a block — so this
      // asserts the mount rather than the slot's exact expression.
      const mount = /"sidebar-nav-before":\s*\(\)\s*=>\s*([\s\S]*?)\n      "doc-before"/.exec(
        entry,
      );
      expect(mount).not.toBeNull();
      expect(mount![1]).toContain('h(FavoritesList)');
      expect(mount![1]).toContain('class: "sidebar-header"');
    });

    test('search boost is installed in enhanceApp', () => {
      expect(entry).toContain('installFavoritesSearchBoost()');
    });

    test('favorites stylesheet is loaded', () => {
      expect(entry).toContain('./favorites.css');
    });

    test('star component reflects state via aria-pressed and both icons', () => {
      const star = readFileSync(resolve(THEME_DIR, 'FavoriteStar.vue'), 'utf-8');
      expect(star).toContain(':aria-pressed="starred"');
      expect(star).toContain('★');
      expect(star).toContain('☆');
    });

    test('star derives its page path without knowing the api root, so a site base cannot hide it', () => {
      const star = readFileSync(resolve(THEME_DIR, 'FavoriteStar.vue'), 'utf-8');
      expect(star).toContain('apiPathFrom(route.path)');
      expect(star).not.toContain('API_ROOT');
      expect(star).not.toMatch(/['"]\/v2\//);
    });

    test('sidebar component supports unstar per item', () => {
      const list = readFileSync(resolve(THEME_DIR, 'FavoritesList.vue'), 'utf-8');
      expect(list).toContain('favorites-remove');
      expect(list).toContain('unstar');
    });

    test('favorites styling uses only theme variables (light + dark safe)', () => {
      const css = readFileSync(resolve(THEME_DIR, 'favorites.css'), 'utf-8');
      expect(css).toContain('var(--vp-c-brand-1)');
      expect(css).toContain('var(--vp-c-bg-soft)');
      // No hex literal anywhere in either of the view's stylesheets: colors
      // come from theme variables, and the one shadow is written as rgba().
      for (const file of ['favorites.css', 'favorites-reorder.css']) {
        expect(readFileSync(resolve(THEME_DIR, file), 'utf-8')).not.toMatch(
          /#[0-9a-fA-F]{3,8}\b/,
        );
      }
    });

  });

  describe('groups from the category map', () => {
    test('a page id drops the base, the extension and a readme suffix', () => {
      expect(pageId('/v2/docs/aws-cdk-lib.aws_sqs.Queue.html')).toBe(
        'aws-cdk-lib.aws_sqs.Queue',
      );
      expect(pageId('/v2/docs/aws-cdk-lib.aws_sqs-readme')).toBe('aws-cdk-lib.aws_sqs');
      expect(pageId('/v2/')).toBeUndefined();
    });

    test('a submodule page takes its submodule category', () => {
      expect(categoryFor('/v2/docs/aws-cdk-lib.aws_s3.Bucket')).toBe('Storage');
      expect(categoryFor('/v2/docs/aws-cdk-lib.aws_lambda.Function')).toBe('Compute');
      expect(categoryFor('/v2/docs/aws-cdk-lib.aws_sqs-readme')).toBe(
        'Application integration',
      );
    });

    test('a root type and the constructs library take the package category', () => {
      // The second part starts upper case, so it is a type name and the
      // package decides.
      expect(categoryFor('/v2/docs/aws-cdk-lib.Stack')).toBe('Framework');
      expect(categoryFor('/v2/docs/constructs.Construct')).toBe('Framework');
    });

    test('a scoped package reads its first underscore as the scope separator', () => {
      expect(categoryFor('/v2/docs/@aws-cdk_aws-amplify-alpha.App')).toBe(
        'Front-end and mobile',
      );
    });

    test('a reference-interface page takes the category of the service it belongs to', () => {
      // These pages sit under a shared `interfaces` submodule, one level down
      // per service, so the service's own key places them — and the row then
      // reads with the same service name the sidebar files it under.
      expect(categoryFor('/v2/docs/aws-cdk-lib.interfaces.aws_sqs.IQueueRef')).toBe(
        'Application integration',
      );
      expect(categoryFor('/v2/docs/aws-cdk-lib.interfaces.aws_s3.IBucketRef')).toBe('Storage');
      expect(categoryFor('/v2/docs/aws-cdk-lib.aws_sqs.Queue')).toBe('Application integration');
      // The submodule itself names no service, so it keeps no category.
      expect(categoryFor('/v2/docs/aws-cdk-lib.interfaces')).toBeUndefined();
    });

    test('a submodule the map does not name has no category, even under a mapped package', () => {
      for (const submodule of [
        'aws_awsexternalanthropic',
        'aws_healthagent',
        'aws_rtbfabric',
        'aws_scn',
        'aws_uxc',
      ]) {
        expect(categoryFor(`/v2/docs/aws-cdk-lib.${submodule}.Thing`)).toBeUndefined();
      }
    });

    test('an unmapped page shows in Ungrouped and keeps no stored group', () => {
      const storage = new FakeStorage();
      const store = new FavoritesStore(storage);
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' });
      expect(store.grouped()).toEqual([
        {
          name: UNGROUPED,
          entries: [{ path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' }],
        },
      ]);
      // No `group` written, so a category added to the map later places it.
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toEqual([
        { path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' },
      ]);
    });

    test('an entry with no group is placed by the map on read', () => {
      const storage = new FakeStorage();
      // Stored with no group, as an unmapped page is.
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([{ path: '/v2/docs/aws-cdk-lib.aws_s3.Bucket', title: 'Bucket' }]),
      );
      expect(new FavoritesStore(storage).grouped()[0].name).toBe('Storage');
    });

    test('groups sort A to Z with Ungrouped last, and rows A to Z inside', () => {
      const store = new FavoritesStore(new FakeStorage());
      store.add(queue);
      store.add(bucket);
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy', title: 'QueuePolicy' });
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' });
      expect(store.grouped().map((group) => [group.name, group.entries.map((e) => e.title)]))
        .toEqual([
          ['Application integration', ['Queue', 'QueuePolicy']],
          ['Storage', ['Bucket']],
          [UNGROUPED, ['Thing']],
        ]);
    });

    test('an entry stored without a group is placed and written back', () => {
      const storage = new FakeStorage();
      storage.setItem(STORAGE_KEY, JSON.stringify([{ path: bucket.path, title: 'Bucket' }]));
      const store = new FavoritesStore(storage);
      expect(store.grouped()[0].name).toBe('Storage');
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toEqual([
        { path: bucket.path, title: 'Bucket', group: 'Storage' },
      ]);
    });

    test('a stored group wins over the map, including an explicit Ungrouped', () => {
      const storage = new FakeStorage();
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: bucket.path, title: 'Bucket', group: 'Mine' },
          { path: queue.path, title: 'Queue', group: null },
        ]),
      );
      const store = new FavoritesStore(storage);
      expect(store.grouped().map((group) => group.name)).toEqual(['Mine', UNGROUPED]);
    });
  });

  describe('service name on a row', () => {
    const sections = [
      {
        items: [
          { text: 'aws-cdk-lib', modules: ['aws-cdk-lib', 'constructs'] },
          {
            text: 'aws-cdk-lib.triggers',
            label: 'Triggers',
            modules: ['aws-cdk-lib.triggers'],
          },
        ],
      },
      {
        items: [
          { text: 'SQS', modules: ['aws-cdk-lib.aws_sqs', 'aws-cdk-lib.interfaces.aws_sqs'] },
          { text: 'S3', modules: ['aws-cdk-lib.aws_s3'] },
          { text: 'EKS (legacy)', modules: ['aws-cdk-lib.aws_eks'] },
          { text: 'EKS V2', modules: ['aws-cdk-lib.aws_eks_v2'] },
        ],
      },
    ];

    test('a page takes the name its Services entry shows', () => {
      expect(serviceNameFor(queue.path, sections)).toBe('SQS');
      expect(serviceNameFor(bucket.path, sections)).toBe('S3');
    });

    test('the two EKS modules keep their own names', () => {
      expect(serviceNameFor('/v2/docs/aws-cdk-lib.aws_eks.Cluster', sections)).toBe(
        'EKS (legacy)',
      );
      expect(serviceNameFor('/v2/docs/aws-cdk-lib.aws_eks_v2.Cluster', sections)).toBe(
        'EKS V2',
      );
    });

    test('the longest matching module stem wins, so a root type reads as its package', () => {
      // `aws-cdk-lib` owns every root type, but `aws-cdk-lib.aws_sqs` owns the
      // SQS pages, so a prefix match alone would label every page aws-cdk-lib.
      expect(serviceNameFor('/v2/docs/aws-cdk-lib.Stack', sections)).toBe('aws-cdk-lib');
      expect(serviceNameFor('/v2/docs/aws-cdk-lib.triggers.Trigger', sections)).toBe(
        'Triggers',
      );
    });

    test('a Framework section reads as its friendly label, not its module name', () => {
      // The Framework nav gives Triggers, Testing and Custom Resources a label,
      // and the served skeleton carries it, so the row shows that name.
      expect(serviceNameFor('/v2/docs/aws-cdk-lib.triggers.Trigger', sections)).toBe(
        'Triggers',
      );
      expect(serviceNameFor('/v2/docs/aws-cdk-lib.Stack', sections)).toBe('aws-cdk-lib');
    });

    test('a page in neither list has no service', () => {
      expect(serviceNameFor('/v2/docs/pkg.Thing', sections)).toBeUndefined();
      expect(serviceNameFor('/v2/', sections)).toBeUndefined();
    });
  });

  describe('the reader’s own order', () => {
    const topic = { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' };
    const fn = { path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' };

    function withThree(): { store: FavoritesStore; storage: FakeStorage } {
      const storage = new FakeStorage();
      const store = new FavoritesStore(storage);
      store.add(queue);
      store.add(topic);
      store.add(bucket);
      return { store, storage };
    }

    const shown = (store: FavoritesStore) =>
      store.grouped().map((group) => [group.name, group.entries.map((e) => e.title)]);

    test('a starred page lands at its A to Z place in its group', () => {
      const { store } = withThree();
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue', 'Topic']],
        ['Storage', ['Bucket']],
      ]);
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy', title: 'Alarm' });
      expect(shown(store)[0]).toEqual(['Application integration', ['Alarm', 'Queue', 'Topic']]);
    });

    test('a group the reader ordered by hand still takes a new row A to Z', () => {
      const { store } = withThree();
      store.moveRow(topic.path, -1);
      expect(shown(store)[0]).toEqual(['Application integration', ['Topic', 'Queue']]);
      // The rule reads the rows as they stand: Topic is the first that sorts
      // after Rule, so Rule goes before it, even though the reader put Topic
      // at the top.
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_sns.Subscription', title: 'Rule' });
      expect(shown(store)[0]).toEqual([
        'Application integration',
        ['Rule', 'Topic', 'Queue'],
      ]);
    });

    test('a row moves inside its group and the array holds the order', () => {
      const { store, storage } = withThree();
      expect(store.moveRow(queue.path, 1)).toEqual({
        title: 'Queue',
        group: 'Application integration',
        index: 2,
        total: 2,
      });
      expect(shown(store)[0]).toEqual(['Application integration', ['Topic', 'Queue']]);
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title)).toEqual([
        'Topic',
        'Queue',
        'Bucket',
      ]);
    });

    test('a row at a group’s edge crosses into the group beside it', () => {
      const { store } = withThree();
      // Last row of the first group, so down lands at the start of the next.
      expect(store.moveRow(topic.path, 1)).toEqual({
        title: 'Topic',
        group: 'Storage',
        index: 1,
        total: 2,
        crossed: true,
      });
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue']],
        ['Storage', ['Topic', 'Bucket']],
      ]);
      // And back up to the end of the group above.
      expect(store.moveRow(topic.path, -1)?.index).toBe(2);
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue', 'Topic']],
        ['Storage', ['Bucket']],
      ]);
    });

    test('a step across an edge opens the folded group it lands in', () => {
      const { store } = withThree();
      store.setGroupCollapsed('Storage', true);
      // A row stepped into a folded group would be out of sight, with no link
      // for the focus to land on.
      expect(store.moveRow(topic.path, 1)?.crossed).toBe(true);
      expect(store.isGroupCollapsed('Storage')).toBe(false);
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue']],
        ['Storage', ['Topic', 'Bucket']],
      ]);
    });

    test('a page whose group has no rows yet is stored at the end', () => {
      const { store, storage } = withThree();
      store.add(fn);
      // Compute holds no seats in the array, so there is no A to Z place to
      // take; the grouped view still shows the group in its own.
      expect(
        JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title),
      ).toEqual(['Queue', 'Topic', 'Bucket', 'Function']);
      expect(shown(store).map(([name]) => name)).toEqual([
        'Application integration',
        'Compute',
        'Storage',
      ]);
    });

    test('nothing moves past the two ends of the view', () => {
      const { store } = withThree();
      expect(store.moveRow(queue.path, -1)).toBeUndefined();
      expect(store.moveRow(bucket.path, 1)).toBeUndefined();
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue', 'Topic']],
        ['Storage', ['Bucket']],
      ]);
    });

    test('a drop puts a row where the reader aimed', () => {
      const { store } = withThree();
      // Into the group beside it, at its end.
      expect(store.placeRow(queue.path, 'Storage', 1)).toEqual({
        title: 'Queue',
        group: 'Storage',
        index: 2,
        total: 2,
        crossed: true,
      });
      expect(shown(store)).toEqual([
        ['Application integration', ['Topic']],
        ['Storage', ['Bucket', 'Queue']],
      ]);
      // And inside one group, past its own old place.
      expect(store.placeRow(queue.path, 'Storage', 0)?.index).toBe(1);
      expect(shown(store)[1]).toEqual(['Storage', ['Queue', 'Bucket']]);
      // A drop on its own place changes nothing and says nothing.
      expect(store.placeRow(queue.path, 'Storage', 0)).toBeUndefined();
    });

    test('a row that changes group sits with its new group in the stored array', () => {
      const { store, storage } = withThree();
      const titles = () =>
        JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title);
      expect(titles()).toEqual(['Queue', 'Topic', 'Bucket']);

      // Topic is the last row of the first group, so one step down carries it
      // into Storage, where it takes the seat beside Bucket.
      expect(store.moveRow(topic.path, 1)?.crossed).toBe(true);
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue']],
        ['Storage', ['Topic', 'Bucket']],
      ]);
      expect(titles()).toEqual(['Queue', 'Topic', 'Bucket']);
    });

    test('a row that joins a middle group takes the seat beside it, not the end', () => {
      const storage = new FakeStorage();
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: bucket.path, title: 'Bucket', group: 'Storage' },
          { path: fn.path, title: 'Function', group: 'Compute' },
          { path: queue.path, title: 'Queue', group: 'Application integration' },
        ]),
      );
      const store = new FavoritesStore(storage);

      // Queue is alone in the first group, so one step down carries it into
      // Compute, which sits between the other two in the array.
      expect(store.moveRow(queue.path, 1)?.crossed).toBe(true);
      expect(
        JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title),
      ).toEqual(['Queue', 'Function', 'Bucket']);
    });

    test('a drop inside a group keeps that group together in the stored array', () => {
      const { store, storage } = withThree();
      // Queue and Topic are in one group, Bucket in another: moving Topic to
      // the top of its own group must not push Queue past Bucket.
      expect(store.placeRow(topic.path, 'Application integration', 0)?.index).toBe(1);
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title)).toEqual([
        'Topic',
        'Queue',
        'Bucket',
      ]);
    });

    test('a drop inside a group leaves the other groups’ seats alone', () => {
      const storage = new FakeStorage();
      // Application integration's two rows sit either side of Storage's row.
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: queue.path, title: 'Queue', group: 'Application integration' },
          { path: bucket.path, title: 'Bucket', group: 'Storage' },
          { path: topic.path, title: 'Topic', group: 'Application integration' },
        ]),
      );
      storage.setItem(
        GROUP_ORDER_STORAGE_KEY,
        JSON.stringify(['Application integration', 'Storage']),
      );
      const store = new FavoritesStore(storage);

      expect(store.placeRow(queue.path, 'Application integration', 2)?.index).toBe(2);
      expect(
        JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title),
      ).toEqual(['Topic', 'Bucket', 'Queue']);
    });

    test('a drop into Ungrouped takes it like any group', () => {
      const { store } = withThree();
      expect(store.placeRow(bucket.path, null, 0)?.group).toBe(UNGROUPED);
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue', 'Topic']],
        [UNGROUPED, ['Bucket']],
      ]);
    });

    test('a drop inside Ungrouped leaves the group field alone, so the map can still place it', () => {
      const storage = new FakeStorage();
      const store = new FavoritesStore(storage);
      // Two pages the map cannot place, so both sit in Ungrouped unasked.
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' });
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_scn.Other', title: 'Other' });
      expect(store.placeRow('/v2/docs/aws-cdk-lib.aws_scn.Thing', null, 0)?.group).toBe(UNGROUPED);

      expect(shown(store)).toEqual([[UNGROUPED, ['Thing', 'Other']]]);
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toEqual([
        { path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing' },
        { path: '/v2/docs/aws-cdk-lib.aws_scn.Other', title: 'Other' },
      ]);
    });

    test('a group moves one place and the order is stored', () => {
      const { store, storage } = withThree();
      expect(store.moveGroup('Storage', -1)).toEqual({
        title: 'Storage',
        group: 'Storage',
        index: 1,
        total: 2,
      });
      expect(shown(store).map(([name]) => name)).toEqual([
        'Storage',
        'Application integration',
      ]);
      expect(JSON.parse(storage.getItem(GROUP_ORDER_STORAGE_KEY)!)).toEqual([
        'Storage',
        'Application integration',
      ]);
      expect(store.moveGroup('Storage', -1)).toBeUndefined();
    });

    test('the Move to group list follows the reader’s group order', () => {
      const { store } = withThree();
      expect(store.groupNames()).toEqual(['Application integration', 'Storage']);
      store.moveGroup('Storage', -1);
      expect(store.groupNames()).toEqual(['Storage', 'Application integration']);
    });

    test('Ungrouped stays last and never moves', () => {
      const { store } = withThree();
      store.move(bucket.path, null);
      expect(shown(store).map(([name]) => name)).toEqual([
        'Application integration',
        UNGROUPED,
      ]);
      expect(store.moveGroup(UNGROUPED, -1)).toBeUndefined();
    });

    test('a rename keeps the group where the reader put it', () => {
      const { store } = withThree();
      store.moveGroup('Storage', -1);
      store.renameGroup('Storage', 'Zulu');
      expect(shown(store).map(([name]) => name)).toEqual(['Zulu', 'Application integration']);
    });

    test('a deleted group’s rows go to the end of Ungrouped in their order', () => {
      const { store, storage } = withThree();
      store.add(fn);
      store.move(fn.path, null);
      store.deleteGroup('Application integration');
      expect(shown(store)).toEqual([
        ['Storage', ['Bucket']],
        [UNGROUPED, ['Function', 'Queue', 'Topic']],
      ]);
      // And they take the seats Ungrouped already holds, so it reads as one run
      // of rows in the flat list.
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title)).toEqual(
        ['Bucket', 'Function', 'Queue', 'Topic'],
      );
    });

    test('a deleted group’s rows join Ungrouped’s seats, not the end of the array', () => {
      const storage = new FakeStorage();
      // Ungrouped's row sits before the other groups in the array, so its seats
      // and the array's end are different places.
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: '/v2/docs/aws-cdk-lib.aws_scn.Thing', title: 'Thing', group: null },
          { path: queue.path, title: 'Queue', group: 'Application integration' },
          { path: bucket.path, title: 'Bucket', group: 'Storage' },
        ]),
      );
      storage.setItem(
        GROUP_ORDER_STORAGE_KEY,
        JSON.stringify(['Application integration', 'Storage']),
      );
      const store = new FavoritesStore(storage);

      store.deleteGroup('Application integration');
      expect(
        JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title),
      ).toEqual(['Thing', 'Queue', 'Bucket']);
    });

    test('rows a deleted group sheds keep Ungrouped together in the array', () => {
      const { store, storage } = withThree();
      // A group the reader made, with a row moved into it, takes a seat after
      // the rows that were there.
      store.createGroup('Zebra');
      store.move(bucket.path, 'Zebra');
      store.move(queue.path, null);
      store.deleteGroup('Application integration');

      // Bucket holds the seat it had, and the two rows Ungrouped gains sit
      // together after the row already there.
      expect(
        JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title),
      ).toEqual(['Bucket', 'Queue', 'Topic']);
      expect(shown(store)).toEqual([
        ['Zebra', ['Bucket']],
        [UNGROUPED, ['Queue', 'Topic']],
      ]);
    });

    test('Undo puts a row and a group back where they were', () => {
      const { store } = withThree();
      const undo = store.snapshot();
      store.moveRow(queue.path, 1);
      store.moveGroup('Storage', -1);
      store.restore(undo);
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue', 'Topic']],
        ['Storage', ['Bucket']],
      ]);
    });

    test('favorites with no stored group order keep the A to Z order on first load', () => {
      const storage = new FakeStorage();
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: bucket.path, title: 'Bucket', group: 'Storage' },
          { path: topic.path, title: 'Topic', group: 'Application integration' },
          { path: queue.path, title: 'Queue', group: 'Application integration' },
        ]),
      );
      const store = new FavoritesStore(storage);
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue', 'Topic']],
        ['Storage', ['Bucket']],
      ]);
      // Written once, so the next load reads an order rather than making one.
      expect(JSON.parse(storage.getItem(GROUP_ORDER_STORAGE_KEY)!)).toEqual([
        'Application integration',
        'Storage',
      ]);
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title)).toEqual([
        'Queue',
        'Topic',
        'Bucket',
      ]);
    });

    test('an order key that is not an array is rebuilt, leaving the rows alone', () => {
      const { store, storage } = withThree();
      store.moveRow(queue.path, 1);
      storage.setItem(GROUP_ORDER_STORAGE_KEY, '"nonsense"');
      const next = new FavoritesStore(storage);
      expect(shown(next)).toEqual([
        ['Application integration', ['Topic', 'Queue']],
        ['Storage', ['Bucket']],
      ]);
      expect(JSON.parse(storage.getItem(GROUP_ORDER_STORAGE_KEY)!)).toEqual([
        'Application integration',
        'Storage',
      ]);
    });

    test('a name in the order that no group answers to is dropped on the next write', () => {
      const { storage } = withThree();
      storage.setItem(
        GROUP_ORDER_STORAGE_KEY,
        JSON.stringify(['Storage', 'Gone', 'Application integration']),
      );
      const next = new FavoritesStore(storage);
      next.moveRow(queue.path, 1);
      expect(JSON.parse(storage.getItem(GROUP_ORDER_STORAGE_KEY)!)).toEqual([
        'Storage',
        'Application integration',
      ]);
      expect(shown(next).map(([name]) => name)).toEqual(['Storage', 'Application integration']);
    });

    test('a stored group that spells Ungrouped in another case is that group', () => {
      const storage = new FakeStorage();
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: '/v2/docs/aws-cdk-lib.aws_sns.Thing', title: 'Thing', group: 'ungrouped' },
          { path: queue.path, title: 'Queue', group: 'Application integration' },
          { path: bucket.path, title: 'Bucket', group: null },
        ]),
      );
      const store = new FavoritesStore(storage);
      expect(shown(store)).toEqual([
        ['Application integration', ['Queue']],
        ['Ungrouped', ['Bucket', 'Thing']],
      ]);
      // The rows of Ungrouped are gathered by its exact name, so a variant left
      // standing would sit outside its seats and be written over by a reseat.
      store.deleteGroup('Application integration');
      expect(shown(store)).toEqual([['Ungrouped', ['Bucket', 'Thing', 'Queue']]]);
    });

    test('two spellings of one group name are one group', () => {
      const storage = new FakeStorage();
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: bucket.path, title: 'Bucket', group: 'Storage' },
          { path: queue.path, title: 'Queue', group: 'storage' },
          { path: topic.path, title: 'Topic', group: 'storage' },
        ]),
      );
      const store = new FavoritesStore(storage);
      expect(shown(store)).toEqual([['Storage', ['Bucket', 'Queue', 'Topic']]]);

      // Two groups overlapping seats would lose a row here and store another twice.
      store.moveRow(topic.path, -1);
      expect(shown(store)).toEqual([['Storage', ['Bucket', 'Topic', 'Queue']]]);
      const paths = (JSON.parse(storage.getItem(STORAGE_KEY)!) as { path: string }[]).map(
        (e) => e.path,
      );
      expect([...paths].sort()).toEqual([bucket.path, queue.path, topic.path].sort());
    });

    test('a stored spelling gives way to the one the map places rows under', () => {
      const storage = new FakeStorage();
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: bucket.path, title: 'Bucket', group: 'storage' },
          { path: '/v2/docs/aws-cdk-lib.aws_s3.BucketPolicy', title: 'BucketPolicy' },
        ]),
      );
      const store = new FavoritesStore(storage);
      expect(shown(store)).toEqual([['Storage', ['Bucket', 'BucketPolicy']]]);

      store.moveRow(bucket.path, 1);
      expect(shown(store)).toEqual([['Storage', ['BucketPolicy', 'Bucket']]]);
      const paths = (JSON.parse(storage.getItem(STORAGE_KEY)!) as { path: string }[]).map(
        (e) => e.path,
      );
      expect([...paths].sort()).toEqual(
        [bucket.path, '/v2/docs/aws-cdk-lib.aws_s3.BucketPolicy'].sort(),
      );
    });

    test('a stored spelling gives way to the reader’s own group spelling', () => {
      const storage = new FakeStorage();
      storage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(['storage']));
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: bucket.path, title: 'Bucket', group: 'Storage' },
          { path: '/v2/docs/aws-cdk-lib.aws_s3.BucketPolicy', title: 'BucketPolicy' },
        ]),
      );
      const store = new FavoritesStore(storage);
      // The reader named the group, so the rows the map places join it rather
      // than standing up a second group of the same name.
      expect(shown(store)).toEqual([['storage', ['Bucket', 'BucketPolicy']]]);
    });

    test('a reader with no favorites gets nothing written', () => {
      const storage = new FakeStorage();
      new FavoritesStore(storage);
      expect(storage.getItem(STORAGE_KEY)).toBeNull();
      expect(storage.getItem(GROUP_ORDER_STORAGE_KEY)).toBeNull();
    });

    test('a group kept after unstarring everything is written into the order', () => {
      const storage = new FakeStorage();
      storage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(['Mine']));
      new FavoritesStore(storage);
      expect(JSON.parse(storage.getItem(GROUP_ORDER_STORAGE_KEY)!)).toEqual(['Mine']);
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toEqual([]);
    });

    test('a storage that refuses to read leaves the store working, in memory', () => {
      const refusing: StorageLike = {
        getItem() {
          throw new Error('storage is blocked');
        },
        setItem() {
          throw new Error('storage is blocked');
        },
      };

      const store = new FavoritesStore(refusing);
      expect(store.list()).toEqual([]);
      store.add(queue);
      expect(shown(store)).toEqual([['Application integration', ['Queue']]]);
    });

    test('a group the map adds on load takes its A to Z place at once', () => {
      const storage = new FakeStorage();
      storage.setItem(STORAGE_KEY, JSON.stringify([bucket, queue]));
      storage.setItem(GROUP_ORDER_STORAGE_KEY, JSON.stringify(['Storage']));

      // Application integration is the map's answer for Queue and is not in
      // the stored order, so it takes its place by name rather than sitting last.
      const store = new FavoritesStore(storage);
      expect(shown(store).map(([name]) => name)).toEqual(['Application integration', 'Storage']);
    });

    test('a row the map places on a later load takes its A to Z seat', () => {
      const storage = new FakeStorage();
      // Alarm was starred while the map could not place it, so it kept no group
      // and sat with the ungrouped rows, after Storage's.
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify([
          { path: queue.path, title: 'Queue', group: 'Application integration' },
          { path: bucket.path, title: 'Bucket', group: 'Storage' },
          { path: '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy', title: 'Alarm' },
        ]),
      );
      storage.setItem(
        GROUP_ORDER_STORAGE_KEY,
        JSON.stringify(['Application integration', 'Storage']),
      );

      const store = new FavoritesStore(storage);
      expect(shown(store)).toEqual([
        ['Application integration', ['Alarm', 'Queue']],
        ['Storage', ['Bucket']],
      ]);
      expect(
        JSON.parse(storage.getItem(STORAGE_KEY)!).map((e: { title: string }) => e.title),
      ).toEqual(['Alarm', 'Queue', 'Bucket']);
    });

    test('a reorder in another tab arrives on reload, and is not written back over', () => {
      const { store, storage } = withThree();
      const other = new FavoritesStore(storage);
      other.moveGroup('Storage', -1);

      const before = store.revision();
      store.reload();
      expect(shown(store).map(([name]) => name)).toEqual(['Storage', 'Application integration']);
      expect(store.revision()).not.toBe(before);

      // The reloaded tab's own next write keeps the order it just read.
      store.moveRow(queue.path, 1);
      expect(JSON.parse(storage.getItem(GROUP_ORDER_STORAGE_KEY)!)).toEqual([
        'Storage',
        'Application integration',
      ]);
    });

    test('a group an older tab adds takes its A to Z place on reload', () => {
      const { store, storage } = withThree();
      // A tab on the previous theme appends a Lambda page and writes no group
      // order, so the group arrives unplaced.
      const saved = JSON.parse(storage.getItem(STORAGE_KEY)!);
      storage.setItem(STORAGE_KEY, JSON.stringify([...saved, { path: fn.path, title: fn.title }]));

      store.reload();
      expect(shown(store).map(([name]) => name)).toEqual([
        'Application integration',
        'Compute',
        'Storage',
      ]);
    });

    test('a group that loses its last row and gets one back takes its A to Z place', () => {
      const { store, storage } = withThree();
      store.moveGroup('Storage', -1);
      store.remove(bucket.path);
      store.add(bucket);
      expect(shown(store).map(([name]) => name)).toEqual(['Application integration', 'Storage']);
      expect(JSON.parse(storage.getItem(GROUP_ORDER_STORAGE_KEY)!)).toEqual([
        'Application integration',
        'Storage',
      ]);
    });
  });

  describe('group editing', () => {
    function withTwo(): { store: FavoritesStore; storage: FakeStorage } {
      const storage = new FakeStorage();
      const store = new FavoritesStore(storage);
      store.add(bucket);
      store.add(queue);
      return { store, storage };
    }

    test('move puts a favorite in another group and the move is stored', () => {
      const { store, storage } = withTwo();
      expect(store.move(queue.path, 'Storage')).toBe(true);
      expect(store.grouped().map((group) => [group.name, group.entries.length])).toEqual([
        ['Storage', 2],
      ]);
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toEqual([
        { path: bucket.path, title: 'Bucket', group: 'Storage' },
        { path: queue.path, title: 'Queue', group: 'Storage' },
      ]);
    });

    test('move to Ungrouped is stored as null, which the map does not override', () => {
      const { store, storage } = withTwo();
      store.move(queue.path, null);
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!)[1]).toEqual({
        path: queue.path,
        title: 'Queue',
        group: null,
      });
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_sqs.QueuePolicy', title: 'QueuePolicy' });
      expect(store.grouped().map((group) => group.name)).toEqual([
        'Application integration',
        'Storage',
        UNGROUPED,
      ]);
    });

    test('a new group is kept while it is empty', () => {
      const { store, storage } = withTwo();
      expect(store.createGroup('  Mine  ')).toBe(true);
      expect(store.grouped().map((group) => group.name)).toEqual([
        'Application integration',
        'Mine',
        'Storage',
      ]);
      expect(JSON.parse(storage.getItem(GROUPS_STORAGE_KEY)!)).toEqual(['Mine']);
      expect(new FavoritesStore(storage).grouped().map((group) => group.name)).toContain(
        'Mine',
      );
    });

    test('a name that is empty, reserved, too long or taken is refused', () => {
      const { store } = withTwo();
      expect(store.checkGroupName('   ')).toBe('empty');
      expect(store.checkGroupName('ungrouped')).toBe('reserved');
      expect(store.checkGroupName('x'.repeat(41))).toBe('too-long');
      expect(store.checkGroupName('x'.repeat(40))).toBe('ok');
      expect(store.checkGroupName('storage')).toBe('duplicate');
      // Renaming a group to the name it already has is not a clash with itself.
      expect(store.checkGroupName('Storage', 'Storage')).toBe('ok');
      expect(store.createGroup('storage')).toBe(false);
    });

    test('renaming a map group carries its favorites and stores an alias', () => {
      const { store, storage } = withTwo();
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' });
      expect(store.renameGroup('Compute', 'Servers')).toBeDefined();
      expect(store.grouped().map((group) => group.name)).toEqual([
        'Application integration',
        'Servers',
        'Storage',
      ]);
      expect(JSON.parse(storage.getItem(ALIASES_STORAGE_KEY)!)).toEqual({
        Compute: 'Servers',
      });

      // A Compute page favorited later joins the reader's name, also after a reload.
      const reloaded = new FavoritesStore(storage);
      reloaded.add({ path: '/v2/docs/aws-cdk-lib.aws_ec2.Instance', title: 'Instance' });
      expect(
        reloaded.grouped().find((group) => group.name === 'Servers')?.entries.map((e) => e.title),
      ).toEqual(['Function', 'Instance']);
    });

    test('renaming again moves the alias, and renaming back drops it', () => {
      const { store, storage } = withTwo();
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' });
      store.renameGroup('Compute', 'Servers');
      store.renameGroup('Servers', 'Hosts');
      expect(JSON.parse(storage.getItem(ALIASES_STORAGE_KEY)!)).toEqual({ Compute: 'Hosts' });
      store.renameGroup('Hosts', 'Compute');
      expect(JSON.parse(storage.getItem(ALIASES_STORAGE_KEY)!)).toEqual({});
      // The map owns the name again, so it is not the reader's to keep.
      expect(JSON.parse(storage.getItem(GROUPS_STORAGE_KEY) ?? '[]')).toEqual([]);
      store.remove('/v2/docs/aws-cdk-lib.aws_lambda.Function');
      expect(store.groupNames()).not.toContain('Compute');
    });

    test('renaming a group the reader made stores no alias', () => {
      const { store, storage } = withTwo();
      store.createGroup('Mine');
      store.move(queue.path, 'Mine');
      store.renameGroup('Mine', 'Ours');
      expect(JSON.parse(storage.getItem(ALIASES_STORAGE_KEY)!)).toEqual({});
      expect(store.grouped().map((group) => group.name)).toEqual(['Ours', 'Storage']);
    });

    test('deleting a group moves its favorites to Ungrouped and drops its alias', () => {
      const { store, storage } = withTwo();
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' });
      store.renameGroup('Compute', 'Servers');
      expect(store.countIn('Servers')).toBe(1);
      expect(store.deleteGroup('Servers')).toBeDefined();
      expect(store.grouped().map((group) => group.name)).toEqual([
        'Application integration',
        'Storage',
        UNGROUPED,
      ]);
      expect(JSON.parse(storage.getItem(ALIASES_STORAGE_KEY)!)).toEqual({});

      // The next Compute page creates the map's own group again.
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_ec2.Instance', title: 'Instance' });
      expect(store.grouped().map((group) => group.name)).toContain('Compute');
    });

    test('Ungrouped cannot be renamed or deleted', () => {
      const { store } = withTwo();
      store.move(queue.path, null);
      expect(store.deleteGroup(UNGROUPED)).toBeUndefined();
      expect(store.renameGroup(UNGROUPED, 'Rest')).toBeUndefined();
    });

    test('undo of a delete restores the favorites, the group and the alias', () => {
      const { store, storage } = withTwo();
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' });
      store.renameGroup('Compute', 'Servers');
      const undo = store.deleteGroup('Servers')!;
      store.restore(undo);
      expect(
        store.grouped().find((group) => group.name === 'Servers')?.entries.map((e) => e.title),
      ).toEqual(['Function']);
      expect(JSON.parse(storage.getItem(ALIASES_STORAGE_KEY)!)).toEqual({
        Compute: 'Servers',
      });
    });

    test('undo of a removal puts the favorite back in the group it was in', () => {
      const { store } = withTwo();
      store.move(queue.path, 'Storage');
      const undo = store.snapshot();
      store.remove(queue.path);
      expect(store.list()).toHaveLength(1);
      store.restore(undo);
      expect(
        store.grouped().find((group) => group.name === 'Storage')?.entries.map((e) => e.title),
      ).toEqual(['Bucket', 'Queue']);
    });

    test('a reader group spelled differently in case takes in the map category', () => {
      const { store } = withTwo();
      store.createGroup('compute');
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_ec2.Instance', title: 'Instance' });
      // One group, under the reader's spelling, rather than compute and Compute.
      expect(store.grouped().map((group) => [group.name, group.entries.map((e) => e.title)]))
        .toEqual([
          ['Application integration', ['Queue']],
          ['compute', ['Instance']],
          ['Storage', ['Bucket']],
        ]);
    });

    test('a group unfolds when a favorite lands in it, whichever path put it there', () => {
      const { store } = withTwo();
      store.setGroupCollapsed('Storage', true);
      store.remove(bucket.path);
      expect(store.isGroupCollapsed('Storage')).toBe(true);
      // Starring an S3 page again.
      store.add(bucket);
      expect(store.isGroupCollapsed('Storage')).toBe(false);

      store.setGroupCollapsed('Storage', true);
      store.move(queue.path, 'Storage');
      expect(store.isGroupCollapsed('Storage')).toBe(false);
    });

    test('renaming a group to its own name changes nothing', () => {
      const { store, storage } = withTwo();
      const before = store.revision();
      expect(store.renameGroup('Storage', 'Storage')).toBeUndefined();
      expect(JSON.parse(storage.getItem(GROUPS_STORAGE_KEY) ?? '[]')).toEqual([]);
      expect(store.revision()).toBe(before);
      // A group the map produced still goes when its last favorite does.
      store.remove(bucket.path);
      expect(store.groupNames()).not.toContain('Storage');
    });

    test('a rename that changes only the case goes through', () => {
      const { store } = withTwo();
      expect(store.renameGroup('Storage', 'storage')).toBeDefined();
      expect(store.grouped().map((group) => group.name)).toEqual([
        'Application integration',
        'storage',
      ]);
      // The alias points at the new spelling, so the next S3 page joins it
      // instead of recreating the map's own.
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_s3.CfnBucket', title: 'CfnBucket' });
      expect(store.grouped().map((group) => group.name)).toEqual([
        'Application integration',
        'storage',
      ]);
    });

    test('a fold follows a rename and does not outlive a delete', () => {
      const { store } = withTwo();
      store.setGroupCollapsed('Storage', true);
      store.renameGroup('Storage', 'Files');
      expect(store.isGroupCollapsed('Files')).toBe(true);
      expect(store.isGroupCollapsed('Storage')).toBe(false);

      store.setGroupCollapsed('Files', true);
      store.deleteGroup('Files');
      // A group recreated under that name must not come back folded.
      expect(store.isGroupCollapsed('Files')).toBe(false);
    });

    test('deleting a group opens Ungrouped, so the favorites it moves are in sight', () => {
      const { store } = withTwo();
      store.setGroupCollapsed(UNGROUPED, true);
      store.deleteGroup('Storage');
      expect(store.isGroupCollapsed(UNGROUPED)).toBe(false);

      // An empty group moves nothing, so a reader's fold of Ungrouped stands.
      store.createGroup('Mine');
      store.setGroupCollapsed(UNGROUPED, true);
      store.deleteGroup('Mine');
      expect(store.isGroupCollapsed(UNGROUPED)).toBe(true);
    });

    test('the revision counts favorite changes, so an Undo offer can tell one happened', () => {
      const { store } = withTwo();
      const start = store.revision();
      store.move(queue.path, 'Storage');
      expect(store.revision()).toBeGreaterThan(start);
      const afterMove = store.revision();
      // Folding changes no favorite, so an Undo offer survives it.
      store.setGroupCollapsed('Storage', true);
      expect(store.revision()).toBe(afterMove);
      store.remove(queue.path);
      expect(store.revision()).toBeGreaterThan(afterMove);
    });

    test('a reload moves the revision only when it changed what Undo restores', () => {
      const storage = new FakeStorage();
      const store = new FavoritesStore(storage);
      store.add(bucket);
      const before = store.revision();
      // What a fold in another tab looks like from here.
      storage.setItem(COLLAPSED_GROUPS_STORAGE_KEY, JSON.stringify(['Storage']));
      store.reload();
      expect(store.revision()).toBe(before);

      storage.setItem(STORAGE_KEY, JSON.stringify([{ path: queue.path, title: 'Queue' }]));
      store.reload();
      expect(store.revision()).toBeGreaterThan(before);
    });

    test('folding is saved per group name and defaults to open', () => {
      const { store, storage } = withTwo();
      expect(store.isGroupCollapsed('Storage')).toBe(false);
      store.setGroupCollapsed('Storage', true);
      expect(JSON.parse(storage.getItem(COLLAPSED_GROUPS_STORAGE_KEY)!)).toEqual(['Storage']);
      expect(new FavoritesStore(storage).isGroupCollapsed('Storage')).toBe(true);
      store.setGroupCollapsed('Storage', false);
      expect(JSON.parse(storage.getItem(COLLAPSED_GROUPS_STORAGE_KEY)!)).toEqual([]);
    });

    test('malformed group, alias and collapsed storage reads as empty', () => {
      const storage = new FakeStorage();
      storage.setItem(GROUPS_STORAGE_KEY, '{"not":"an array"}');
      storage.setItem(ALIASES_STORAGE_KEY, '["not an object"]');
      storage.setItem(COLLAPSED_GROUPS_STORAGE_KEY, 'nonsense');
      const store = new FavoritesStore(storage);
      store.add(bucket);
      expect(store.grouped().map((group) => group.name)).toEqual(['Storage']);
      expect(store.isGroupCollapsed('Storage')).toBe(false);
    });

    test('an alias whose value is not a usable string is dropped on read', () => {
      const storage = new FakeStorage();
      storage.setItem(
        ALIASES_STORAGE_KEY,
        JSON.stringify({ Compute: 7, Storage: '  ', Databases: 'Data' }),
      );
      const store = new FavoritesStore(storage);
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_lambda.Function', title: 'Function' });
      store.add(bucket);
      store.add({ path: '/v2/docs/aws-cdk-lib.aws_dynamodb.Table', title: 'Table' });
      expect(store.grouped().map((group) => group.name)).toEqual([
        'Compute',
        'Data',
        'Storage',
      ]);
    });
  });

  describe('the category map covers the modules with an overview page', () => {
    // The `readmes` of `docgen.baseline.json` are the modules with an overview
    // page, so one added to the library shows up here rather than silently
    // falling into Ungrouped. A submodule with no overview of its own — the
    // `interfaces.*` and `cfn-property-mixins.*` type pages — is outside this
    // record and so outside this check.
    const baseline = JSON.parse(
      readFileSync(resolve(ROOT, 'docgen.baseline.json'), 'utf-8'),
    ) as { readmes: Record<string, unknown> };
    const map = JSON.parse(
      readFileSync(resolve(THEME_DIR, 'favorite-categories.json'), 'utf-8'),
    ) as { categories: string[]; map: Record<string, string> };

    /**
     * Module ids with an overview page and no category, which land in
     * Ungrouped. Every one of them has to be listed here, so a module with an
     * overview cannot slip in unnoticed: a failure here means deciding its
     * category, not extending this list on sight. These are the ids no sibling
     * module places, so each one is an editorial decision of its own.
     */
    const UNMAPPED = [
      '@aws-cdk/metrics-facade-alpha',
      'aws-cdk-lib.amzn_sdc',
      'aws-cdk-lib.aws_artifact',
      'aws-cdk-lib.aws_awsexternalanthropic',
      'aws-cdk-lib.aws_codetest',
      'aws-cdk-lib.aws_controlcatalog',
      'aws-cdk-lib.aws_healthagent',
      'aws-cdk-lib.aws_iot1click',
      'aws-cdk-lib.aws_polly',
      'aws-cdk-lib.aws_rtbfabric',
      'aws-cdk-lib.aws_scn',
      'aws-cdk-lib.aws_states',
      'aws-cdk-lib.aws_usernotifications',
      'aws-cdk-lib.aws_uxc',
      'aws-cdk-lib.interfaces',
    ];

    test('every documented module reaches a category through the real lookup', () => {
      // Through `categoryFor`, not the map keys: a key the lookup can never
      // build (a three-part id) or a break in the scoped `_` rewrite would
      // both pass a direct key check while the site sent those pages to
      // Ungrouped. `@aws-cdk/x` is the page id `@aws-cdk_x`.
      const uncovered = Object.keys(baseline.readmes).filter(
        (id) =>
          !categoryFor(`/v2/docs/${id.replace('/', '_')}`) && !UNMAPPED.includes(id),
      );
      expect(uncovered).toEqual([]);
    });

    test('the unmapped list names only ids the lookup really cannot place', () => {
      const placed = UNMAPPED.filter((id) =>
        categoryFor(`/v2/docs/${id.replace('/', '_')}`),
      );
      expect(placed).toEqual([]);
      // And only ids the ledger records. The ledger keeps a row for a module
      // that is no longer installed, so this catches a typo rather than a
      // module that went away.
      expect(UNMAPPED.filter((id) => !(id in baseline.readmes))).toEqual([]);
    });

    test('every mapped value is one of the category names', () => {
      const unknown = Object.entries(map.map)
        .filter(([, category]) => !map.categories.includes(category))
        .map(([id]) => id);
      expect(unknown).toEqual([]);
    });

    test('every map key is one the lookup can build', () => {
      // The lookup builds `<package>`, `<package>.<submodule>`, and under
      // `interfaces` the service one level down. A key shaped any other way
      // could never be read.
      const unreachable = Object.keys(map.map).filter((key) => {
        const parts = key.split('.');
        return parts.length > 2 || (parts.length === 2 && !/^[a-z]/.test(parts[1]));
      });
      expect(unreachable).toEqual([]);
      expect(categoryFor('/v2/docs/aws-cdk-lib.aws_cloudfront.experimental.EdgeFunction')).toBe(
        'Networking',
      );
    });

    test('the category names are A to Z, which is the order the view shows', () => {
      expect(map.categories).toEqual(
        [...map.categories].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
      );
    });
  });

  describe('collapsed state', () => {
    test('collapsed by default when storage holds no preference', () => {
      expect(readCollapsed(new FakeStorage())).toBe(true);
      // Also with no storage at all (SSR): the section must not render
      // expanded on a first paint and then collapse.
      expect(readCollapsed(undefined)).toBe(true);
    });

    test('an explicit choice round-trips and survives a fresh read', () => {
      const storage = new FakeStorage();
      writeCollapsed(false, storage);
      expect(readCollapsed(storage)).toBe(false);
      writeCollapsed(true, storage);
      expect(readCollapsed(storage)).toBe(true);
    });

    test('the preference lives under its own key, leaving the entry list untouched', () => {
      const storage = new FakeStorage();
      const store = new FavoritesStore(storage);
      store.add(bucket);
      writeCollapsed(false, storage);
      expect(storage.getItem(COLLAPSED_STORAGE_KEY)).not.toBeNull();
      // The entries key still parses as the entry array — the collapse flag
      // did not change the stored shape of the favorites themselves.
      expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toEqual([
        { path: bucket.path, title: bucket.title, group: 'Storage' },
      ]);
      expect(new FavoritesStore(storage).list()).toHaveLength(1);
    });

    test('unparseable or absent values fall back to collapsed', () => {
      const storage = new FakeStorage();
      storage.setItem(COLLAPSED_STORAGE_KEY, 'not-a-boolean');
      expect(readCollapsed(storage)).toBe(true);
    });

    test('the section header is a keyboard-operable disclosure showing the count', () => {
      const list = readFileSync(resolve(THEME_DIR, 'FavoritesList.vue'), 'utf-8');
      // A real <button> (Enter/Space and tab order come free) wired to the
      // same aria contract the nav tree's groups use.
      expect(list).toMatch(/<button[^>]*class="favorites-toggle"/s);
      expect(list).toContain(':aria-expanded=');
      // `aria-controls` is a static attribute: the list id is constant, so
      // there is nothing to bind.
      expect(list).toMatch(/aria-controls="favorites-list"/);
      expect(list).toMatch(/id="favorites-list"/);
      // Count stays visible while collapsed so the feature is discoverable.
      expect(list).toContain('entries.length');
      // Same caret convention as ApiSidebarItem rather than a second style.
      expect(list).toContain('favorites-caret');
    });

    test('entry labels use the nav tree font size rather than a smaller one', () => {
      const css = readFileSync(resolve(THEME_DIR, 'favorites.css'), 'utf-8');
      const link = /\.favorites-link\s*\{[^}]*\}/s.exec(css)?.[0] ?? '';
      expect(link).toContain('font-size: 14px');
      expect(link).not.toContain('font-size: 13px');
    });
  });
});
