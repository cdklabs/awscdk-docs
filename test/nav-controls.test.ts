import { existsSync, readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

describe('navbar layout', () => {
  describe('language tabs', () => {
    test('no third-party brand mark reaches the theme or its dependencies', () => {
      const files = readdirSync(THEME_DIR, { recursive: true, encoding: 'utf-8' })
        .filter((f) => /\.(vue|ts|css|mts)$/.test(f));
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        const source = readFileSync(resolve(THEME_DIR, file), 'utf-8');
        expect(source).not.toMatch(/devicon|simple-icons/);
      }
      const toggle = readFileSync(resolve(THEME_DIR, 'LanguageToggle.vue'), 'utf-8');
      const long = [...toggle.matchAll(/"(M[\d.\-\s,a-zA-Z]{60,})"/g)];
      expect(long).toHaveLength(0);
      expect(existsSync(resolve(THEME_DIR, 'language-icons.ts'))).toBe(false);
    });

    test('every language has a distinct badge abbreviation', async () => {
      const { LANGUAGE_ORDER, LANGUAGE_SHORT_LABELS } = await import('../docs/.vitepress/theme/languages-core.js');
      expect(Object.keys(LANGUAGE_SHORT_LABELS).sort()).toEqual([...LANGUAGE_ORDER].sort());
      const values = LANGUAGE_ORDER.map((lang) => LANGUAGE_SHORT_LABELS[lang]);
      expect(values.every((v) => v.length > 0)).toBe(true);
      expect(new Set(values).size).toBe(values.length);
    });
  });

  test('the nav geometry on pages without a sidebar mirrors the installed VitePress has-sidebar rules', () => {
    // nav-controls.css copies VitePress's has-sidebar geometry onto the other pages, so the bar keeps one
    // shape everywhere. Compare each copy with the installed rule, declarations and breakpoint tier both.
    const stripped = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = stripped(readFileSync(resolve(THEME_DIR, 'nav-controls.css'), 'utf-8'));
    const stockRules = stripped(
      readFileSync(resolve(ROOT, 'node_modules/vitepress/dist/client/theme-default/components/VPNavBar.vue'), 'utf-8'),
    );
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Declarations of every block whose selector list ends with this selector, in source order.
    const blocks = (src: string, selector: string) =>
      [...src.matchAll(new RegExp(`${escape(selector)}\\s*\\{([^}]*)\\}`, 'g'))].map((m) =>
        m[1].split(';').map((d) => d.trim().replace(/\s+/g, ' ')).filter(Boolean),
      );
    // The nearest enclosing @media condition of each of those blocks.
    const tiers = (src: string, selector: string) =>
      [...src.matchAll(new RegExp(`${escape(selector)}\\s*\\{`, 'g'))].map((m) => {
        const preceding = [...src.slice(0, m.index).matchAll(/@media ([^{]+)\{/g)].pop();
        return preceding ? preceding[1].trim() : '';
      });
    const PAIRS: Array<[string, string]> = [
      ['.VPNavBar:not(.has-sidebar) .wrapper', '.VPNavBar.has-sidebar .wrapper'],
      ['.VPNavBar:not(.has-sidebar) .container', '.VPNavBar.has-sidebar .container'],
      ['.VPNavBar:not(.has-sidebar) > .wrapper > .container > .title', '.VPNavBar.has-sidebar .title'],
      ['.VPNavBar:not(.has-sidebar) .content', '.VPNavBar.has-sidebar .content'],
    ];
    const STOCK_LANE_WIDTH =
      'width: calc((100% - (var(--vp-layout-max-width) - 64px)) / 2 + var(--vp-sidebar-width) - 32px)';
    for (const [ours, theirs] of PAIRS) {
      // The copied lane reads `100vw` for its width from 1440px, set in its own rule, so the stock `100%` width is
      // not copied.
      const stockDecls = blocks(stockRules, theirs).map((decls) => decls.filter((d) => d !== STOCK_LANE_WIDTH));
      expect(stockDecls.length).toBeGreaterThan(0);
      expect(blocks(rules, ours)).toEqual(stockDecls);
      expect(tiers(rules, ours)).toEqual(tiers(stockRules, theirs));
    }
    // The lane reads `100vw` like the content row; otherwise it is the stock formula.
    const LANE = '.Layout .VPNav .VPNavBar.VPNavBar > .wrapper > .container > .title';
    expect(blocks(stockRules, '.VPNavBar.has-sidebar .title').flat()).toContain(STOCK_LANE_WIDTH);
    expect(blocks(rules, LANE)[0]).toEqual([STOCK_LANE_WIDTH.replace('100%', '100vw')]);
    expect(tiers(rules, LANE)[0]).toBe('(min-width: 1440px)');
  });
});
