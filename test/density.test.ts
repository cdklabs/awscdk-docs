import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

describe('type page information density', () => {
  const density = () => readFileSync(resolve(THEME_DIR, 'density.css'), 'utf-8');

  // Spacing and small font sizes are now expressed as `--density-*` custom
  // properties declared once on `:root` in density.css (today's values). The
  // tokenized rules below read `var(--density-*)`, so these tests resolve the
  // token's value from that `:root` block and assert on it, rather than on a
  // literal that no longer sits in the rule.
  const densityToken = (name: string): string => {
    const css = density();
    const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
    const m = root.match(new RegExp(`--density-${name}:\\s*([^;]+);`));
    expect(m).not.toBeNull();
    return m![1].trim();
  };

  describe('token layer', () => {
    test('presets keep the level order of the density tokens', () => {
      const css = density();
      // A preset block's own token overrides; anything it does not set falls
      // back to :root (Balanced).
      const block = (selector: string): Record<string, string> => {
        const from = css.indexOf(`${selector} {`);
        expect(from).toBeGreaterThan(-1);
        const body = css.slice(from, css.indexOf('}', from));
        return Object.fromEntries(
          [...body.matchAll(/--density-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
        );
      };
      const root = block(':root');
      const compact = { ...root, ...block('[data-density="compact"]') };
      const spacious = { ...root, ...block('[data-density="spacious"]') };
      const num = (v: string) => Number(v.replace(/px|rem$/, ''));

      // The order the maintainer settled, per token: Compact <= Balanced <= Spacious.
      for (const name of Object.keys(root)) {
        expect([name, num(compact[name]) <= num(root[name])]).toEqual([name, true]);
        expect([name, num(root[name]) <= num(spacious[name])]).toEqual([name, true]);
      }

      // Member rows: Compact is tighter than Balanced in both type and spacing
      // (ADR 2026-10-23-layout-density, "Levels"). Section headers keep their
      // per-level font, and the same margins at every level.
      for (const name of [
        'member-row-pad-y',
        'member-divider',
        'member-gap',
        'member-foldout-pad',
        'member-name-font',
        'member-type-font',
        'member-prose-font',
      ]) {
        expect([name, num(compact[name]) < num(root[name])]).toEqual([name, true]);
      }
      for (const name of Object.keys(root).filter((n) => /^section-header-/.test(n))) {
        expect([name, compact[name]]).toEqual([name, root[name]]);
      }
      // At every level the type is never larger than the name.
      for (const [level, tokens] of [['compact', compact], ['balanced', root], ['spacious', spacious]] as const) {
        expect([level, num(tokens['member-type-font']) <= num(tokens['member-name-font'])]).toEqual([level, true]);
      }
      // Outline values: the padding is strictly ordered, Compact has the
      // tighter line, and only Spacious takes the larger font.
      expect(num(compact['outline-pad'])).toBeLessThan(num(root['outline-pad']));
      expect(num(root['outline-pad'])).toBeLessThan(num(spacious['outline-pad']));
      expect(num(compact['outline-line'])).toBeLessThan(num(root['outline-line']));
      expect(compact['outline-font']).toBe(root['outline-font']);
      expect(num(spacious['outline-font'])).toBeGreaterThan(num(root['outline-font']));
      expect(compact['outline-indent']).toBe(root['outline-indent']);
      expect(spacious['outline-indent']).toBe(root['outline-indent']);
      // The outline font equals the sidebar link font at every level.
      for (const level of [compact, root, spacious]) {
        expect(level['outline-font']).toBe(level['sidebar-font']);
      }

      // The sidebar: one line height; Compact is one padding step and one
      // indent step tighter than Balanced, Spacious one font, padding and
      // indent step looser. Spacious is looser in the rows too.
      expect(compact['sidebar-line']).toBe(root['sidebar-line']);
      expect(spacious['sidebar-line']).toBe(root['sidebar-line']);
      expect(compact['sidebar-font']).toBe(root['sidebar-font']);
      expect(num(compact['sidebar-pad-y'])).toBeLessThan(num(root['sidebar-pad-y']));
      expect(num(compact['sidebar-indent'])).toBeLessThan(num(root['sidebar-indent']));
      expect(num(spacious['sidebar-font'])).toBeGreaterThan(num(root['sidebar-font']));
      expect(num(spacious['sidebar-pad-y'])).toBeGreaterThan(num(root['sidebar-pad-y']));
      expect(num(spacious['sidebar-indent'])).toBeGreaterThan(num(root['sidebar-indent']));
      expect(num(spacious['member-row-pad-y'])).toBeGreaterThan(num(root['member-row-pad-y']));

      // Every sidebar item stays a 24px target (WCAG 2.5.8) at every level:
      // font x line height + 2 x vertical padding.
      for (const level of [compact, root, spacious]) {
        const itemHeight = num(level['sidebar-font']) * num(level['sidebar-line'])
          + 2 * num(level['sidebar-pad-y']);
        expect(itemHeight).toBeGreaterThanOrEqual(24);
      }
    });

    test('outline tokens have the settled values at each level', () => {
      const css = density();
      const block = (selector: string): Record<string, string> => {
        const from = css.indexOf(`${selector} {`);
        expect(from).toBeGreaterThan(-1);
        const body = css.slice(from, css.indexOf('}', from));
        return Object.fromEntries(
          [...body.matchAll(/--density-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
        );
      };
      const balanced = block(':root');
      const compact = { ...balanced, ...block('[data-density="compact"]') };
      const spacious = { ...balanced, ...block('[data-density="spacious"]') };

      expect([
        compact['outline-font'], compact['outline-line'], compact['outline-pad'], compact['outline-indent'],
      ]).toEqual(['14px', '1.25', '4px', '16px']);
      expect([
        balanced['outline-font'], balanced['outline-line'], balanced['outline-pad'], balanced['outline-indent'],
      ]).toEqual(['14px', '1.3', '5px', '16px']);
      expect([
        spacious['outline-font'], spacious['outline-line'], spacious['outline-pad'], spacious['outline-indent'],
      ]).toEqual(['15px', '1.3', '6px', '16px']);
    });
  });

  describe('doc-body tables', () => {
    test('cell padding and block margin are tighter than the default theme', () => {
      expect(Number(densityToken('table-cell-pad-y').replace('px', ''))).toBeLessThan(8);
      expect(Number(densityToken('table-cell-pad-x').replace('px', ''))).toBeLessThan(16);
      expect(Number(densityToken('table-margin').replace('px', ''))).toBeLessThan(20);
    });
  });

  describe('member tokens', () => {
    test('row padding, divider and fold-out padding keep their tightened values', () => {
      expect(Number(densityToken('member-row-pad-y').replace('px', ''))).toBe(13);
      expect(densityToken('member-divider')).toBe('2px');
      expect(Number(densityToken('member-foldout-pad').replace('px', ''))).toBeLessThan(24);
    });
  });
});
