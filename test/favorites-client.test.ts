import { jest } from '@jest/globals';
import { withFavoritesSearchBoost } from '../docs/.vitepress/theme/favorites-client.js';
import { COLLAPSED_GROUPS_STORAGE_KEY, FavoritesStore, STORAGE_KEY, StorageLike } from '../docs/.vitepress/theme/favorites.js';

class FakeStorage implements StorageLike {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

type Result = { data(): Promise<{ url?: string }> };

const result = (url: string): Result => ({ data: async () => ({ url }) });

/** A Pagefind-like handle whose debounced search answers with `results`. */
const pagefind = (results: Result[] | undefined) => ({
  debouncedSearch: async () => (results ? { results } : null),
});

describe('withFavoritesSearchBoost', () => {
  test('a handle without a debounced search comes back without one', () => {
    const handle = withFavoritesSearchBoost({}, new FavoritesStore(new FakeStorage()));
    expect(handle.debouncedSearch).toBeUndefined();
  });

  test('a search with no result list is passed through', async () => {
    const handle = withFavoritesSearchBoost(pagefind(undefined), new FavoritesStore(new FakeStorage()));
    expect(await handle.debouncedSearch!()).toBeNull();
  });

  test('a single result is returned without loading its data', async () => {
    let loads = 0;
    const only = { data: async () => ((loads += 1), { url: '/v2/docs/pkg.Page.html' }) };
    const store = new FavoritesStore(new FakeStorage());
    store.add({ path: '/v2/docs/pkg.Page', title: 'Page' });
    const handle = withFavoritesSearchBoost(pagefind([only]), store);

    const search = await handle.debouncedSearch!();

    expect(search?.results).toEqual([only]);
    expect(loads).toBe(0);
  });

  test('a starred page moves to the top', async () => {
    const results = [result('/v2/docs/pkg.A.html'), result('/v2/docs/pkg.B.html'), result('/v2/docs/pkg.C.html')];
    const store = new FavoritesStore(new FakeStorage());
    store.add({ path: '/v2/docs/pkg.C', title: 'C' });
    const handle = withFavoritesSearchBoost(pagefind(results), store);

    const search = await handle.debouncedSearch!();

    expect(search?.results).toEqual([results[2], results[0], results[1]]);
  });

  test('a result whose data fails to load keeps the plain order', async () => {
    const results = [
      result('/v2/docs/pkg.B.html'),
      { data: () => Promise.reject(new Error('offline')) },
      result('/v2/docs/pkg.A.html'),
    ];
    const store = new FavoritesStore(new FakeStorage());
    store.add({ path: '/v2/docs/pkg.A', title: 'A' });
    const handle = withFavoritesSearchBoost(pagefind(results), store);

    const search = await handle.debouncedSearch!();

    expect(search?.results).toEqual(results);
  });
});

describe('installFavoritesSearchBoost', () => {
  type Win = EventTarget & {
    __pagefind__?: { debouncedSearch?(...args: unknown[]): Promise<{ results?: Result[] } | null> };
    __cdkDocsFavorites?: FavoritesStore;
  };
  let win: Win;
  let storage: FakeStorage;

  const install = async (): Promise<void> => {
    const mod = await import('../docs/.vitepress/theme/favorites-client.js');
    mod.installFavoritesSearchBoost();
  };

  beforeEach(() => {
    jest.resetModules();
    win = new EventTarget() as Win;
    storage = new FakeStorage();
    (globalThis as Record<string, unknown>).window = win;
    (globalThis as Record<string, unknown>).localStorage = storage;
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
  });

  test('without a window install returns without touching anything', async () => {
    delete (globalThis as Record<string, unknown>).window;
    await expect(install()).resolves.toBeUndefined();
  });

  test('a handle the plugin assigns later is boosted by the shared store', async () => {
    await install();
    const results = [result('/v2/docs/pkg.A.html'), result('/v2/docs/pkg.B.html')];
    win.__cdkDocsFavorites!.add({ path: '/v2/docs/pkg.B', title: 'B' });

    win.__pagefind__ = pagefind(results);
    const search = await win.__pagefind__!.debouncedSearch!();

    expect(search?.results).toEqual([results[1], results[0]]);
  });

  test('a handle already in place is boosted too', async () => {
    const results = [result('/v2/docs/pkg.A.html'), result('/v2/docs/pkg.B.html')];
    win.__pagefind__ = pagefind(results);
    await install();
    win.__cdkDocsFavorites!.add({ path: '/v2/docs/pkg.B', title: 'B' });

    const search = await win.__pagefind__!.debouncedSearch!();

    expect(search?.results).toEqual([results[1], results[0]]);
  });

  test('a second install adds nothing', async () => {
    const added = jest.spyOn(win, 'addEventListener');
    await install();
    await install();
    expect(added.mock.calls.map(([type]) => type)).toEqual(['storage']);
  });

  test('a storage change to any favorites key reloads the store, and unrelated keys are ignored', async () => {
    await install();
    const store = win.__cdkDocsFavorites!;
    const starred = JSON.stringify([{ path: '/v2/docs/pkg.A', title: 'A' }]);

    storage.setItem(STORAGE_KEY, starred);
    win.dispatchEvent(Object.assign(new Event('storage'), { key: 'other-key' }));
    expect(store.isFavorite('/v2/docs/pkg.A')).toBe(false);

    win.dispatchEvent(Object.assign(new Event('storage'), { key: STORAGE_KEY }));
    expect(store.isFavorite('/v2/docs/pkg.A')).toBe(true);

    storage.setItem(STORAGE_KEY, '[]');
    win.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
    expect(store.isFavorite('/v2/docs/pkg.A')).toBe(false);

    storage.setItem(STORAGE_KEY, starred);
    win.dispatchEvent(Object.assign(new Event('storage'), { key: COLLAPSED_GROUPS_STORAGE_KEY }));
    expect(store.isFavorite('/v2/docs/pkg.A')).toBe(true);
  });
});
