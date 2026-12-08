import { jest } from '@jest/globals';
import { createCollapseMemory, EXPANDED_STORE_KEY, type StorageLike } from '../docs/.vitepress/theme/sidebar-collapse.js';
import { createScrollMemory, SCROLL_STORE_KEY } from '../docs/.vitepress/theme/sidebar-scroll.js';

function fakeStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

// Navigation-style state module, modeled on code-theme.ts: a two-state choice
// (service / package) stored in localStorage that tells ApiSidebar.vue how to
// group the data it already holds (docs/adr/2026-10-23-sidebar-navigation-styles.md).
describe('navigation style state', () => {
  // Behavioral tests under node-env Jest (no jsdom): install the minimal
  // window surface the module touches, localStorage only.
  describe('behavior', () => {
    let store: Record<string, string>;

    beforeEach(() => {
      jest.resetModules();
      store = {};
      (globalThis as Record<string, unknown>).window = {
        localStorage: {
          getItem: (k: string) => (k in store ? store[k] : null),
          setItem: (k: string, v: string) => {
            store[k] = v;
          },
        },
      };
      (globalThis as Record<string, unknown>).document = {
        documentElement: { setAttribute() {}, removeAttribute() {}, getAttribute: () => null },
        // Vue's runtime-dom touches document.createElement at import time.
        createElement: () => ({ style: {}, setAttribute() {}, removeAttribute() {} }),
      };
    });

    afterEach(() => {
      delete (globalThis as Record<string, unknown>).window;
      delete (globalThis as Record<string, unknown>).document;
    });

    test('defaults to service', async () => {
      const mod = await import('../docs/.vitepress/theme/nav-style.js');
      mod.initNavStyle();
      expect(mod.navStyle.value).toBe('service');
    });

    test('a stored package choice is read on init', async () => {
      store['cdk-docs-nav-style'] = 'package';
      const mod = await import('../docs/.vitepress/theme/nav-style.js');
      mod.initNavStyle();
      expect(mod.navStyle.value).toBe('package');
    });

    test('an unknown stored value falls back to service', async () => {
      store['cdk-docs-nav-style'] = 'alphabetical';
      const mod = await import('../docs/.vitepress/theme/nav-style.js');
      mod.initNavStyle();
      expect(mod.navStyle.value).toBe('service');
    });

    test('setNavStyle persists the choice', async () => {
      const mod = await import('../docs/.vitepress/theme/nav-style.js');
      mod.setNavStyle('package');
      expect(mod.navStyle.value).toBe('package');
      expect(store['cdk-docs-nav-style']).toBe('package');
      mod.setNavStyle('service');
      expect(store['cdk-docs-nav-style']).toBe('service');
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
      const mod = await import('../docs/.vitepress/theme/nav-style.js');
      expect(() => mod.initNavStyle()).not.toThrow();
      expect(() => mod.setNavStyle('package')).not.toThrow();
      expect(mod.navStyle.value).toBe('package');
    });
  });

  describe('per-style storage keys', () => {
    test('the service style keeps the existing keys; the package style suffixes them', async () => {
      const { styleStorageKey } = await import('../docs/.vitepress/theme/nav-style.js');
      expect(styleStorageKey(EXPANDED_STORE_KEY, 'service')).toBe('cdk-docs:sidebar-expanded:v1');
      expect(styleStorageKey(EXPANDED_STORE_KEY, 'package')).toBe('cdk-docs:sidebar-expanded:v1:package');
      expect(styleStorageKey(SCROLL_STORE_KEY, 'service')).toBe('cdk-docs-sidebar-scroll');
      expect(styleStorageKey(SCROLL_STORE_KEY, 'package')).toBe('cdk-docs-sidebar-scroll:package');
    });

    test('two collapse stores over one storage keep their choices apart, and pruning one leaves the other whole', async () => {
      const { styleStorageKey } = await import('../docs/.vitepress/theme/nav-style.js');
      const storage = fakeStorage();
      const service = createCollapseMemory(storage, styleStorageKey(EXPANDED_STORE_KEY, 'service'));
      const pkg = createCollapseMemory(storage, styleStorageKey(EXPANDED_STORE_KEY, 'package'));
      service.set('Services\u0000aws_s3', true);
      pkg.set('aws-cdk-lib.aws_s3', true);
      pkg.set('API Reference', false);

      expect(service.get('aws-cdk-lib.aws_s3')).toBeUndefined();
      expect(pkg.get('Services\u0000aws_s3')).toBeUndefined();

      // Loading the package style prunes to the package tree's live keys only.
      pkg.prune(new Set(['API Reference', 'aws-cdk-lib.aws_s3']));
      expect(service.entries()).toEqual([['Services\u0000aws_s3', true]]);
      // And the service style's prune does not see the package keys as dead.
      service.prune(new Set(['Services\u0000aws_s3']));
      expect(pkg.entries()).toEqual([['aws-cdk-lib.aws_s3', true], ['API Reference', false]]);

      // A current reader's existing store is the service store, untouched in name.
      expect([...storage.data.keys()].sort()).toEqual([
        'cdk-docs:sidebar-expanded:v1',
        'cdk-docs:sidebar-expanded:v1:package',
      ]);
    });

    test('two scroll memories over one storage remember the same route separately', async () => {
      const { styleStorageKey } = await import('../docs/.vitepress/theme/nav-style.js');
      const storage = fakeStorage();
      const service = createScrollMemory(storage, styleStorageKey(SCROLL_STORE_KEY, 'service'));
      const pkg = createScrollMemory(storage, styleStorageKey(SCROLL_STORE_KEY, 'package'));
      service.save('v2/docs/aws-cdk-lib.aws_s3.Bucket', 120);
      pkg.save('v2/docs/aws-cdk-lib.aws_s3.Bucket', 480);
      expect(service.get('v2/docs/aws-cdk-lib.aws_s3.Bucket')).toBe(120);
      expect(pkg.get('v2/docs/aws-cdk-lib.aws_s3.Bucket')).toBe(480);
    });
  });
});
