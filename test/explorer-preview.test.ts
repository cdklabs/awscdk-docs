import { jest } from '@jest/globals';

// Explorer preview state module: the switch and the selected view, stored in localStorage and mirrored
// as attributes on <html> so the preview's CSS can key on them before the app hydrates.
describe('explorer preview state', () => {
  let store: Record<string, string>;
  let attributes: Record<string, string>;

  beforeEach(() => {
    jest.resetModules();
    store = {};
    attributes = {};
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => (k in store ? store[k] : null),
        setItem: (k: string, v: string) => {
          store[k] = v;
        },
      },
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

  test('a reader who never opened the switch gets the preview off, the Services view and no attributes', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    expect(mod.explorerPreview.value).toBe('off');
    expect(mod.explorerView.value).toBe('services');
    expect(attributes).toEqual({});
  });

  test('a stored on choice and a stored view are read on init and set both attributes', async () => {
    store['cdk-docs-explorer-preview'] = 'on';
    store['cdk-docs-explorer-view'] = 'favorites';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    expect(mod.explorerPreview.value).toBe('on');
    expect(mod.explorerView.value).toBe('favorites');
    expect(attributes).toEqual({ 'data-explorer-preview': 'on', 'data-explorer-view': 'favorites' });
  });

  test('a stored services view is read on init and selects', async () => {
    store['cdk-docs-explorer-preview'] = 'on';
    store['cdk-docs-explorer-view'] = 'services';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    expect(mod.isExplorerView('services')).toBe(true);
    mod.initExplorerPreview();
    expect(mod.explorerView.value).toBe('services');
    expect(attributes['data-explorer-view']).toBe('services');
    mod.setExplorerView('favorites');
    mod.setExplorerView('services');
    expect(store['cdk-docs-explorer-view']).toBe('services');
    expect(attributes['data-explorer-view']).toBe('services');
    // The pre-hydration script in config.mts repeats the allowed values; test/e2e/explorer-preview.spec.ts
    // checks the attribute it sets before any bundle runs.
  });

  test('a stored framework view is read on init and selects', async () => {
    store['cdk-docs-explorer-preview'] = 'on';
    store['cdk-docs-explorer-view'] = 'framework';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    expect(mod.isExplorerView('framework')).toBe(true);
    mod.initExplorerPreview();
    expect(mod.explorerView.value).toBe('framework');
    expect(attributes['data-explorer-view']).toBe('framework');
    mod.setExplorerView('services');
    mod.setExplorerView('framework');
    expect(store['cdk-docs-explorer-view']).toBe('framework');
    expect(attributes['data-explorer-view']).toBe('framework');
  });

  test('the rail reads Favorites, Services, Framework, Packages, Related, each with a label and a glyph', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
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

  test('the view set is exactly the five rail views: a stored api or an unknown value is refused', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    for (const view of ['services', 'framework', 'packages', 'related', 'favorites']) {
      expect(mod.isExplorerView(view)).toBe(true);
    }
    expect(mod.isExplorerView('api')).toBe(false);
    expect(mod.isExplorerView('tree')).toBe(false);
    expect(mod.isExplorerView(null)).toBe(false);
  });

  test('a stored api view shows Services after a reload and leaves the stored value as it is', async () => {
    store['cdk-docs-explorer-preview'] = 'on';
    store['cdk-docs-explorer-view'] = 'api';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    expect(mod.explorerView.value).toBe('services');
    expect(attributes).toEqual({ 'data-explorer-preview': 'on', 'data-explorer-view': 'services' });
    expect(store['cdk-docs-explorer-view']).toBe('api');
    // The next view the reader picks replaces the stale value.
    mod.setExplorerView('favorites');
    expect(store['cdk-docs-explorer-view']).toBe('favorites');
  });

  test('each of the five stored views is restored on init', async () => {
    for (const view of ['services', 'framework', 'packages', 'related', 'favorites']) {
      jest.resetModules();
      store['cdk-docs-explorer-preview'] = 'on';
      store['cdk-docs-explorer-view'] = view;
      const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
      mod.initExplorerPreview();
      expect(mod.explorerView.value).toBe(view);
    }
  });


  test('unknown stored values fall back to off and the Services view, and are not rewritten', async () => {
    store['cdk-docs-explorer-preview'] = 'yes';
    store['cdk-docs-explorer-view'] = 'tree';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    expect(mod.explorerPreview.value).toBe('off');
    expect(mod.explorerView.value).toBe('services');
    expect(attributes).toEqual({});
    expect(store['cdk-docs-explorer-view']).toBe('tree');
  });

  test('turning the preview on persists it, selects the Services view and sets the attributes', async () => {
    store['cdk-docs-explorer-view'] = 'favorites';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    mod.setExplorerPreview('on');
    expect(store['cdk-docs-explorer-preview']).toBe('on');
    expect(store['cdk-docs-explorer-view']).toBe('services');
    expect(attributes).toEqual({ 'data-explorer-preview': 'on', 'data-explorer-view': 'services' });
  });

  test('turning the preview off persists it and removes both attributes', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.setExplorerPreview('on');
    mod.setExplorerPreview('off');
    expect(store['cdk-docs-explorer-preview']).toBe('off');
    expect(attributes).toEqual({});
  });

  test('selecting a view persists it and updates the attribute', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.setExplorerPreview('on');
    mod.setExplorerView('favorites');
    expect(mod.explorerView.value).toBe('favorites');
    expect(store['cdk-docs-explorer-view']).toBe('favorites');
    expect(attributes['data-explorer-view']).toBe('favorites');
  });

  test('turning the preview off folds an unfolded rail', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.setExplorerPreview('on');
    mod.railOpen.value = true;
    mod.setExplorerPreview('off');
    expect(mod.railOpen.value).toBe(false);
  });

  test('turning the preview on folds an unfolded rail', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.railOpen.value = true;
    mod.setExplorerPreview('on');
    expect(mod.railOpen.value).toBe(false);
  });

  test('a throwing storage leaves the choice in effect for the session', async () => {
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
      },
    };
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    expect(() => mod.initExplorerPreview()).not.toThrow();
    expect(() => mod.setExplorerPreview('on')).not.toThrow();
    expect(mod.explorerPreview.value).toBe('on');
    expect(attributes['data-explorer-preview']).toBe('on');
  });
  test('the collapsed state reads only an explicit on, mirrors it as an attribute while the preview is on and persists', async () => {
    store['cdk-docs-explorer-preview'] = 'on';
    store['cdk-docs-explorer-collapsed'] = 'on';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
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
    store['cdk-docs-explorer-preview'] = 'on';
    store['cdk-docs-explorer-collapsed'] = 'yes';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    expect(mod.explorerCollapsed.value).toBe('off');
    expect(attributes['data-explorer-collapsed']).toBeUndefined();
  });

  test('the collapsed value is kept while the preview is off and sets no attribute', async () => {
    store['cdk-docs-explorer-collapsed'] = 'on';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    expect(mod.explorerCollapsed.value).toBe('on');
    expect(attributes).toEqual({});
    mod.setExplorerPreview('on');
    expect(attributes['data-explorer-collapsed']).toBe('on');
    mod.setExplorerPreview('off');
    expect(attributes).toEqual({});
    expect(store['cdk-docs-explorer-collapsed']).toBe('on');
  });
});
