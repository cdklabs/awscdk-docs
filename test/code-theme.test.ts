import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

// vitepress-plugin-pagefind hard-codes its search trigger at this height
// with no CSS variable exposed, so the nav controls pin the same literal
// value here rather than depending on the plugin's internal source layout.
const PAGEFIND_SEARCH_TRIGGER_HEIGHT_PX = 40;

// Independent code-block theme: a second
// tri-state control (Light / Default / Dark) decouples the code-block
// colors from the site theme by switching the ALREADY-EMBEDDED Shiki
// dual-theme CSS vars via a data attribute — no second Shiki pass.
describe('independent code-block theme', () => {
  const cssPath = resolve(THEME_DIR, 'code-theme.css');
  const css = readFileSync(cssPath, 'utf-8');
  const component = readFileSync(resolve(THEME_DIR, 'ThemePicker.vue'), 'utf-8');

  describe('rendering switch (code-theme.css)', () => {
    test('chrome colors mirror custom.css surfaces, divider and language label, not free-floating literals', () => {
      // The decoupled blocks re-pin the brand SURFACE vars from custom.css.
      // Read that file's own `:root` / `.dark` values (like the 40px test
      // reads the pagefind plugin source) so retuning a surface in
      // custom.css fails here loudly
      // instead of the decoupled blocks silently keeping stale colors.
      const brand = readFileSync(resolve(THEME_DIR, 'custom.css'), 'utf-8');
      const cssVar = (source: string, selector: string, name: string): string => {
        const block = source.match(
          new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`),
        );
        expect(block).not.toBeNull();
        const value = block![1].match(new RegExp(`${name}:\\s*([^;]+);`));
        expect(value).not.toBeNull();
        return value![1].trim();
      };
      const surfaces: Array<[codeVar: string, brandVar: string]> = [
        ['--vp-code-block-bg', '--vp-c-bg-alt'],
        ['--vp-code-copy-code-bg', '--vp-c-bg-soft'],
        ['--vp-code-copy-code-hover-bg', '--vp-c-bg'],
        ['--vp-code-lang-color', '--vp-code-lang-color'],
        ['--vp-code-copy-code-border-color', '--vp-c-divider'],
        ['--vp-code-copy-code-hover-border-color', '--vp-c-divider'],
      ];
      for (const [scheme, brandSelector] of [
        ['light', ':root'],
        ['dark', '.dark'],
      ] as const) {
        for (const [codeVar, brandVar] of surfaces) {
          expect(cssVar(css, `html\\[data-code-theme='${scheme}'\\]`, codeVar)).toBe(
            cssVar(brand, brandSelector, brandVar),
          );
        }
      }
    });
  });

  describe('picker component', () => {
    test('both groups sit level with the 40px search trigger and Settings gear', () => {
      // The picker restates the literal the pagefind plugin hard-codes for
      // its search trigger, like SettingsMenu.vue's trigger, so the nav
      // controls share a baseline.
      const groupHeight = component.match(
        /\.theme-picker-group\s*\{[^}]*?height:\s*(\d+)px/,
      );
      expect(groupHeight).not.toBeNull();
      expect(Number(groupHeight![1])).toBe(PAGEFIND_SEARCH_TRIGGER_HEIGHT_PX);
    });

    test('segments hold the 24px WCAG 2.5.8 minimum target size at every breakpoint', () => {
      // The picker's segments were AA-conformant (28x24) before the
      // doubled control landed; nav-row width must be bought from chrome
      // (gaps, padding, margins), never by squeezing the targets below
      // the 24px minimum. Guard both places a width is (or was) set: the
      // scoped base rule — which the mobile nav-screen copy inherits —
      // and any override in nav-controls.css's 768–1279px block.
      const baseWidth = component.match(
        /\.theme-picker-option\s*\{[^}]*?width:\s*(\d+)px/,
      );
      expect(baseWidth).not.toBeNull();
      expect(Number(baseWidth![1])).toBeGreaterThanOrEqual(24);

      const navControls = readFileSync(
        resolve(THEME_DIR, 'nav-controls.css'),
        'utf-8',
      );
      // Any theme-picker-option width override anywhere in the nav CSS
      // must also respect the minimum (absent is fine — the base rule
      // then applies).
      const overrides = navControls.matchAll(
        /\.theme-picker-option[^{]*\{[^}]*?width:\s*(\d+)px/g,
      );
      for (const m of overrides) {
        expect(Number(m[1])).toBeGreaterThanOrEqual(24);
      }
    });
  });
});
