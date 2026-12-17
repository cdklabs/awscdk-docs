import { jest } from '@jest/globals';

// Explorer state module: the selected view and the collapsed state, stored in localStorage and mirrored as
// attributes on <html> so the Explorer's CSS can key on them before the app hydrates, and the one-time migration of
// the keys the old sidebar's controls stored.
describe('explorer state', () => {
  let store: Record<string, string>;
  let session: Record<string, string>;
  let attributes: Record<string, string>;

  const fakeStorage = (data: Record<string, string>) => ({
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
  });

  beforeEach(() => {
    jest.resetModules();
    store = {};
    session = {};
    attributes = {};
    (globalThis as Record<string, unknown>).window = {
      localStorage: fakeStorage(store),
      sessionStorage: fakeStorage(session),
    };
    (globalThis as Record<string, unknown>).document = {
      documentElement: {
        setAttribute: (k: string, v: string) => {
          attributes[k] = v;
        },
        removeAttribute: (k: string) => {
          delete attributes[k];
        },
      },
      // Vue's runtime-dom touches document.createElement at import time.
      createElement: () => ({ style: {}, setAttribute() {}, removeAttribute() {} }),
    };
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).document;
  });

  const load = () => import('../docs/.vitepress/theme/explorer.js');

  test('a first visit gets the Services view, expanded, and the view attribute', async () => {
    const mod = await load();
    mod.initExplorer();
    expect(mod.explorerView.value).toBe('services');
    expect(mod.explorerCollapsed.value).toBe('off');
    expect(attributes).toEqual({ 'data-explorer-view': 'services' });
    expect(store).toEqual({});
  });

  describe('migration of the old sidebar keys', () => {
    const OTHER_KEYS = {
      'cdk-docs:favourites': '[]',
      'cdk-docs:favourites:collapsed': 'false',
      'cdk-docs-explorer-filter-settings': '{}',
      'cdk-docs-density': 'compact',
      'cdk-docs-theme': 'dark',
      'cdk-docs-code-theme': 'light',
      'cdk-docs:sidebar-expanded:v1': '[]',
    };

    test('a reader with the Explorer on keeps the stored view and collapsed state', async () => {
      Object.assign(store, {
        'cdk-docs-explorer-preview': 'on',
        'cdk-docs-explorer-view': 'framework',
        'cdk-docs-explorer-collapsed': 'on',
        'cdk-docs-nav-style': 'package',
      });
      const mod = await load();
      mod.initExplorer();
      expect(mod.explorerView.value).toBe('framework');
      expect(mod.explorerCollapsed.value).toBe('on');
      expect(attributes).toEqual({ 'data-explorer-view': 'framework', 'data-explorer-collapsed': 'on' });
      expect(store).toEqual({ 'cdk-docs-explorer-view': 'framework', 'cdk-docs-explorer-collapsed': 'on' });
    });

    test('a reader of the old tree grouped by package lands in Packages, expanded, with the old keys removed', async () => {
      Object.assign(store, OTHER_KEYS, {
        'cdk-docs-explorer-preview': 'off',
        'cdk-docs-explorer-view': 'framework',
        'cdk-docs-explorer-collapsed': 'on',
        'cdk-docs-nav-style': 'package',
        'cdk-docs:sidebar-expanded:v1:package': '[]',
      });
      session['cdk-docs-sidebar-scroll:package'] = '{}';
      session['cdk-docs-sidebar-scroll:services'] = '{}';
      const mod = await load();
      mod.initExplorer();
      expect(mod.explorerView.value).toBe('packages');
      expect(mod.explorerCollapsed.value).toBe('off');
      expect(attributes).toEqual({ 'data-explorer-view': 'packages' });
      // Favorites, filter settings, density, themes and the list views' fold memory are left as they were.
      expect(store).toEqual({ ...OTHER_KEYS, 'cdk-docs-explorer-view': 'packages' });
      expect(session).toEqual({ 'cdk-docs-sidebar-scroll:services': '{}' });
    });

    test('a reader of the old tree with no stored switch and no grouping lands in Services', async () => {
      Object.assign(store, { 'cdk-docs-nav-style': 'service', 'cdk-docs-explorer-view': 'favorites' });
      const mod = await load();
      mod.initExplorer();
      expect(mod.explorerView.value).toBe('services');
      expect(store).toEqual({ 'cdk-docs-explorer-view': 'services' });
    });

    test('a stored switch set to off with no grouping lands in Services', async () => {
      Object.assign(store, { 'cdk-docs-explorer-preview': 'off', 'cdk-docs-explorer-view': 'favorites' });
      const mod = await load();
      mod.initExplorer();
      expect(mod.explorerView.value).toBe('services');
      expect(store).toEqual({ 'cdk-docs-explorer-view': 'services' });
    });

    test('an unknown grouping lands in Services', async () => {
      Object.assign(store, { 'cdk-docs-nav-style': 'module' });
      const mod = await load();
      mod.initExplorer();
      expect(mod.explorerView.value).toBe('services');
      expect(store).toEqual({ 'cdk-docs-explorer-view': 'services' });
    });

    test('a second run changes nothing', async () => {
      Object.assign(store, { 'cdk-docs-nav-style': 'package', 'cdk-docs-explorer-collapsed': 'on' });
      const mod = await load();
      mod.migrateStoredExplorer(fakeStorage(store), fakeStorage(session));
      const once = { ...store };
      store['cdk-docs-explorer-collapsed'] = 'on';
      mod.migrateStoredExplorer(fakeStorage(store), fakeStorage(session));
      expect(once).toEqual({ 'cdk-docs-explorer-view': 'packages' });
      // With neither old key present the migration touches nothing, not even a collapsed state stored since.
      expect(store).toEqual({ 'cdk-docs-explorer-view': 'packages', 'cdk-docs-explorer-collapsed': 'on' });
    });
  });

  test('a storage that refuses writes still applies the stored view and collapsed state', async () => {
    Object.assign(store, {
      'cdk-docs-nav-style': 'package',
      'cdk-docs-explorer-view': 'framework',
      'cdk-docs-explorer-collapsed': 'on',
    });
    const refuse = () => {
      throw new Error('quota');
    };
    (globalThis as Record<string, unknown>).window = {
      localStorage: { getItem: (k: string) => (k in store ? store[k] : null), setItem: refuse, removeItem: refuse },
      sessionStorage: fakeStorage(session),
    };
    const mod = await load();
    expect(() => mod.initExplorer()).not.toThrow();
    expect(mod.explorerView.value).toBe('framework');
    expect(mod.explorerCollapsed.value).toBe('on');
    expect(attributes).toEqual({ 'data-explorer-view': 'framework', 'data-explorer-collapsed': 'on' });
  });

  test('a refused write of the view still leaves an old-tree reader expanded', async () => {
    Object.assign(store, {
      'cdk-docs-nav-style': 'package',
      'cdk-docs-explorer-view': 'framework',
      'cdk-docs-explorer-collapsed': 'on',
    });
    const local = fakeStorage(store);
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        ...local,
        setItem: () => {
          throw new Error('quota');
        },
      },
      sessionStorage: fakeStorage(session),
    };
    const mod = await load();
    mod.initExplorer();
    expect(mod.explorerCollapsed.value).toBe('off');
    expect(attributes).toEqual({ 'data-explorer-view': 'framework' });
  });

  test('an unknown stored view, a stored api included, shows Services and is left as it is', async () => {
    for (const view of ['api', 'tree']) {
      jest.resetModules();
      store['cdk-docs-explorer-view'] = view;
      const mod = await load();
      mod.initExplorer();
      expect(mod.explorerView.value).toBe('services');
      expect(attributes['data-explorer-view']).toBe('services');
      expect(store['cdk-docs-explorer-view']).toBe(view);
    }
  });

  test('a storage that throws keeps the defaults and still sets the view attribute', async () => {
    const denied = () => {
      throw new Error('denied');
    };
    (globalThis as Record<string, unknown>).window = {
      localStorage: { getItem: denied, setItem: denied, removeItem: denied },
      get sessionStorage() {
        return denied();
      },
    };
    const mod = await load();
    expect(() => mod.initExplorer()).not.toThrow();
    expect(mod.explorerView.value).toBe('services');
    expect(mod.explorerCollapsed.value).toBe('off');
    expect(attributes).toEqual({ 'data-explorer-view': 'services' });
    expect(() => mod.setExplorerView('packages')).not.toThrow();
    expect(attributes['data-explorer-view']).toBe('packages');
  });

  test('the rail reads Favorites, Services, Framework, Packages, Related, each with a label and a glyph', async () => {
    const mod = await load();
    expect(mod.EXPLORER_VIEWS.map((view) => view.value)).toEqual([
      'favorites',
      'services',
      'framework',
      'packages',
      'related',
    ]);
    const related = mod.EXPLORER_VIEWS.find((view) => view.value === 'related')!;
    expect(related.label).toBe('Related');
    expect(related.glyph).toBe('glyph-related');
    const framework = mod.EXPLORER_VIEWS.find((view) => view.value === 'framework')!;
    expect(framework.label).toBe('Framework');
    expect(framework.glyph).toBe('glyph-framework');
    const packages = mod.EXPLORER_VIEWS.find((view) => view.value === 'packages')!;
    expect(packages.label).toBe('Packages');
    expect(packages.glyph).toBe('glyph-packages');
    expect(mod.DEFAULT_EXPLORER_VIEW).toBe('services');
  });

  test('the view set is exactly the five rail views', async () => {
    const mod = await load();
    for (const view of ['services', 'framework', 'packages', 'related', 'favorites']) {
      expect(mod.isExplorerView(view)).toBe(true);
    }
    expect(mod.isExplorerView('api')).toBe(false);
    expect(mod.isExplorerView('tree')).toBe(false);
    expect(mod.isExplorerView(null)).toBe(false);
  });

  test('each of the five stored views is restored on init', async () => {
    for (const view of ['services', 'framework', 'packages', 'related', 'favorites']) {
      jest.resetModules();
      store['cdk-docs-explorer-view'] = view;
      const mod = await load();
      mod.initExplorer();
      expect(mod.explorerView.value).toBe(view);
      expect(attributes['data-explorer-view']).toBe(view);
    }
  });

  test('selecting a view persists it and updates the attribute', async () => {
    const mod = await load();
    mod.initExplorer();
    mod.setExplorerView('favorites');
    expect(mod.explorerView.value).toBe('favorites');
    expect(store['cdk-docs-explorer-view']).toBe('favorites');
    expect(attributes['data-explorer-view']).toBe('favorites');
  });

  test('the collapsed state reads only an explicit on, mirrors it as an attribute and persists', async () => {
    store['cdk-docs-explorer-collapsed'] = 'on';
    const mod = await load();
    mod.initExplorer();
    expect(mod.explorerCollapsed.value).toBe('on');
    expect(attributes['data-explorer-collapsed']).toBe('on');
    mod.setExplorerCollapsed('off');
    expect(store['cdk-docs-explorer-collapsed']).toBe('off');
    expect(attributes['data-explorer-collapsed']).toBeUndefined();
    mod.setExplorerCollapsed('on');
    expect(store['cdk-docs-explorer-collapsed']).toBe('on');
    expect(attributes['data-explorer-collapsed']).toBe('on');
  });

  test('an unknown stored collapsed value means expanded', async () => {
    store['cdk-docs-explorer-collapsed'] = 'yes';
    const mod = await load();
    mod.initExplorer();
    expect(mod.explorerCollapsed.value).toBe('off');
    expect(attributes['data-explorer-collapsed']).toBeUndefined();
  });
});
