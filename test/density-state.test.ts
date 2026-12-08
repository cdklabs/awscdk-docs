import { jest } from '@jest/globals';

// Layout-density state module, modeled on code-theme.ts. A tri-state choice
// (compact / balanced / spacious) stored in localStorage drives a
// `data-density` attribute on <html>; `balanced` (today's values) is the
// absence of the attribute.
describe('layout density state', () => {
  // Behavioral tests. The repo runs node-env Jest with no jsdom (and adding
  // one is out of scope — no new dependency), so we install the minimal
  // window/document surface the module actually touches: localStorage,
  // documentElement's attribute methods, requestAnimationFrame, and
  // querySelectorAll for the page's fold-outs.
  describe('behavior', () => {
    let store: Record<string, string>;
    let attrs: Record<string, string>;
    let foldouts: { open: boolean }[];
    let selectors: string[];

    beforeEach(() => {
      jest.resetModules();
      store = {};
      attrs = {};
      foldouts = [{ open: false }, { open: false }, { open: true }];
      selectors = [];
      const fakeWindow = {
        localStorage: {
          getItem: (k: string) => (k in store ? store[k] : null),
          setItem: (k: string, v: string) => {
            store[k] = v;
          },
        },
        requestAnimationFrame: (cb: () => void) => {
          cb();
          return 0;
        },
      };
      const documentElement = {
        setAttribute: (name: string, value: string) => {
          attrs[name] = value;
        },
        removeAttribute: (name: string) => {
          delete attrs[name];
        },
        getAttribute: (name: string) => (name in attrs ? attrs[name] : null),
      };
      (globalThis as Record<string, unknown>).window = fakeWindow;
      (globalThis as Record<string, unknown>).document = {
        documentElement,
        querySelectorAll: (selector: string) => {
          selectors.push(selector);
          return foldouts;
        },
        // Vue's runtime-dom touches document.createElement at import time;
        // a no-op element keeps the import from throwing under node-env.
        createElement: () => ({ style: {}, setAttribute() {}, removeAttribute() {} }),
      };
    });

    afterEach(() => {
      delete (globalThis as Record<string, unknown>).window;
      delete (globalThis as Record<string, unknown>).document;
    });

    test('default is balanced, and applying it leaves no attribute', async () => {
      const mod = await import('../docs/.vitepress/theme/density.js');
      mod.initDensity();
      expect(mod.density.value).toBe('balanced');
      expect('data-density' in attrs).toBe(false);
    });

    test('a stored compact value is read and applied before first paint', async () => {
      store['cdk-docs-density'] = 'compact';
      const mod = await import('../docs/.vitepress/theme/density.js');
      mod.initDensity();
      expect(mod.density.value).toBe('compact');
      expect(attrs['data-density']).toBe('compact');
    });

    test('an unknown stored value falls back to balanced (no attribute)', async () => {
      store['cdk-docs-density'] = 'cozy';
      const mod = await import('../docs/.vitepress/theme/density.js');
      mod.initDensity();
      expect(mod.density.value).toBe('balanced');
      expect('data-density' in attrs).toBe(false);
    });

    test('setDensity persists and applies — sets the attribute, then removes it for balanced', async () => {
      const mod = await import('../docs/.vitepress/theme/density.js');
      mod.setDensity('spacious');
      expect(store['cdk-docs-density']).toBe('spacious');
      expect(attrs['data-density']).toBe('spacious');

      mod.setDensity('balanced');
      expect(store['cdk-docs-density']).toBe('balanced');
      expect('data-density' in attrs).toBe(false);
    });

    test('Spacious opens every fold-out on the page; Balanced and Compact close them', async () => {
      const mod = await import('../docs/.vitepress/theme/density.js');
      mod.setDensity('spacious');
      expect(foldouts.map((d) => d.open)).toEqual([true, true, true]);
      expect(selectors.at(-1)).toBe(mod.FOLDOUT_SELECTOR);

      mod.setDensity('balanced');
      expect(foldouts.map((d) => d.open)).toEqual([false, false, false]);

      foldouts[1].open = true; // a reader opened one
      mod.setDensity('compact');
      expect(foldouts.map((d) => d.open)).toEqual([false, false, false]);
    });

    test('a stored spacious choice reopens fold-outs once the app has hydrated', async () => {
      store['cdk-docs-density'] = 'spacious';
      const mod = await import('../docs/.vitepress/theme/density.js');
      mod.initDensity();
      expect(attrs['data-density']).toBe('spacious');
      expect(foldouts.map((d) => d.open)).toEqual([true, true, true]);
    });

    test('a choice made with the picker survives a reload', async () => {
      // The Layout picker calls setDensity. A reload is a fresh module over the
      // same localStorage and a fresh <html> with no attribute.
      const first = await import('../docs/.vitepress/theme/density.js');
      first.setDensity('compact');
      expect(first.density.value).toBe('compact');
      expect(attrs['data-density']).toBe('compact');

      jest.resetModules();
      attrs = {};
      const reloaded = await import('../docs/.vitepress/theme/density.js');
      expect(reloaded.density.value).toBe('balanced');
      reloaded.initDensity();
      expect(reloaded.density.value).toBe('compact');
      expect(attrs['data-density']).toBe('compact');
    });
  });
});
