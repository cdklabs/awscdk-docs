import { readFileSync } from 'fs';
import { resolve } from 'path';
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

  test('a reader who never opened the switch gets the preview off, the API view and no attributes', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    expect(mod.explorerPreview.value).toBe('off');
    expect(mod.explorerView.value).toBe('api');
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
    mod.setExplorerView('api');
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
    mod.setExplorerView('api');
    mod.setExplorerView('framework');
    expect(store['cdk-docs-explorer-view']).toBe('framework');
    expect(attributes['data-explorer-view']).toBe('framework');
  });

  test('the rail reads Services, Framework, Packages, API, Favorites, each with a label and a glyph', async () => {
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    expect(mod.EXPLORER_VIEWS.map((view) => view.value)).toEqual([
      'services',
      'framework',
      'packages',
      'api',
      'favorites',
    ]);
    const framework = mod.EXPLORER_VIEWS.find((view) => view.value === 'framework')!;
    expect(framework.label).toBe('Framework');
    expect(framework.glyph).toBe('glyph-framework');
    const packages = mod.EXPLORER_VIEWS.find((view) => view.value === 'packages')!;
    expect(packages.label).toBe('Packages');
    expect(packages.glyph).toBe('glyph-packages');
    expect(mod.DEFAULT_EXPLORER_VIEW).toBe('api');
  });

  test('a stored Packages view is restored, and every value accepted before still is', async () => {
    for (const view of ['services', 'framework', 'packages', 'api', 'favorites']) {
      jest.resetModules();
      store['cdk-docs-explorer-preview'] = 'on';
      store['cdk-docs-explorer-view'] = view;
      const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
      mod.initExplorerPreview();
      expect(mod.explorerView.value).toBe(view);
    }
  });

  test('the head script accepts the same views as the module, so a reload does not flash another view', () => {
    const config = readFileSync(resolve(import.meta.dirname, '../docs/.vitepress/config.mts'), 'utf-8');
    const check = /v === "favorites"[^?]*\? v : "api"/.exec(config)?.[0] ?? '';
    const accepted = [...check.matchAll(/v === "([a-z]+)"/g)].map((m) => m[1]).sort();
    expect(accepted).toEqual(['favorites', 'framework', 'packages', 'services']);
  });

  test('unknown stored values fall back to off and the API view', async () => {
    store['cdk-docs-explorer-preview'] = 'yes';
    store['cdk-docs-explorer-view'] = 'tree';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    expect(mod.explorerPreview.value).toBe('off');
    expect(mod.explorerView.value).toBe('api');
    expect(attributes).toEqual({});
  });

  test('turning the preview on persists it, selects the API view and sets the attributes', async () => {
    store['cdk-docs-explorer-view'] = 'favorites';
    const mod = await import('../docs/.vitepress/theme/explorer-preview.js');
    mod.initExplorerPreview();
    mod.setExplorerPreview('on');
    expect(store['cdk-docs-explorer-preview']).toBe('on');
    expect(store['cdk-docs-explorer-view']).toBe('api');
    expect(attributes).toEqual({ 'data-explorer-preview': 'on', 'data-explorer-view': 'api' });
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
});
