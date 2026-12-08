import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');

describe('responsive mobile layout', () => {
  describe('default-theme mobile structure (dependency pin)', () => {
    // The responsive strategy relies on the default theme providing the
    // drawer, TOC dropdown, and table scroll. Pin those upstream facts so
    // a VitePress upgrade that changes them fails loudly here instead of
    // silently breaking mobile.
    const VP = resolve(ROOT, 'node_modules/vitepress/dist/client/theme-default');

    test('VPSidebar drawer and backdrop components exist', () => {
      expect(existsSync(resolve(VP, 'components/VPSidebar.vue'))).toBe(true);
      expect(existsSync(resolve(VP, 'components/VPBackdrop.vue'))).toBe(true);
    });

    test('local nav renders the TOC outline dropdown', () => {
      const localNav = readFileSync(resolve(VP, 'components/VPLocalNav.vue'), 'utf-8');
      expect(localNav).toContain('VPLocalNavOutlineDropdown');
    });

    test('doc tables scroll horizontally', () => {
      const vpDoc = readFileSync(resolve(VP, 'styles/components/vp-doc.css'), 'utf-8');
      const table = vpDoc.match(/\.vp-doc table\s*{[^}]*}/)?.[0] ?? '';
      expect(table).toContain('display: block');
      expect(table).toContain('overflow-x: auto');
    });

    test('doc code blocks scroll horizontally', () => {
      const vpDoc = readFileSync(resolve(VP, 'styles/components/vp-doc.css'), 'utf-8');
      expect(vpDoc).toMatch(
        /\.vp-doc div\[class\*='language-'\][^{]*{[^}]*overflow-x:\s*auto/,
      );
      expect(vpDoc).toMatch(/\[class\*='language-'\] pre\s*{[^}]*overflow-x:\s*auto/);
    });
  });
});
