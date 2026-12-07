import * as fs from 'fs';
import * as path from 'path';

// Computes contrast ratios from the theme's own color tokens, so a later color change that fails WCAG fails here.
describe('theme color contrast', () => {
  test('every color pair fixed for the audit clears AA where it renders', () => {
    // The counterpart to the exemption: the colors this repo DOES own are
    // fixed rather than waived. Asserted as a computed ratio, not as a literal
    // hex, so any later lightening fails here instead of passing a pin that
    // only checks the value has not changed.
    //
    // All five pairs are listed because only the audit finds them: code inside
    // a link, the active sidebar entry and the kind badge each need a rendered
    // page to measure. Backgrounds are the values axe measures, several of them
    // composites of a soft tint over a surface; each is computed from the theme
    // tokens, so a surface change re-measures every pair.
    const luminance = (hex: string) => {
      const channel = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      const h = hex.replace('#', '');
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const read = (file: string) =>
      fs.readFileSync(path.join(import.meta.dirname, '..', 'docs', '.vitepress', 'theme', file), 'utf-8');
    const valueOf = (css: string, variable: string) => {
      const match = css.match(new RegExp(`${variable}:\\s*(#[0-9a-fA-F]{6})`));
      expect(match).not.toBeNull();
      return match![1];
    };

    const rgbaOf = (css: string, variable: string) => {
      const match = css.match(new RegExp(`${variable}:\\s*rgba\\(([^)]+)\\)`));
      expect(match).not.toBeNull();
      return match![1].split(',').map((part) => parseFloat(part.trim()));
    };
    // Flatten a translucent layer (r, g, b, a) over an opaque hex surface.
    const composite = ([r, g, b, a]: number[], over: string) =>
      `#${[r, g, b]
        .map((layer, i) => Math.round(a * layer + (1 - a) * parseInt(over.slice(1 + i * 2, 3 + i * 2), 16)))
        .map((c) => c.toString(16).padStart(2, '0'))
        .join('')}`;
    // VitePress declares --vp-c-gray-soft once per scheme, `:root` first. Code chips are this layer.
    const vpVars = fs.readFileSync(
      path.join(import.meta.dirname, '..', 'node_modules/vitepress/dist/client/theme-default/styles/vars.css'),
      'utf-8',
    );
    const graySoft = [...vpVars.matchAll(/--vp-c-gray-soft:\s*rgba\(([^)]+)\)/g)].map((m) =>
      m[1].split(',').map((part) => parseFloat(part.trim())),
    );
    expect(graySoft).toHaveLength(2);

    const custom = read('custom.css');
    const lightBlock = custom.slice(custom.indexOf(':root {'), custom.indexOf('.dark {'));
    const page = valueOf(lightBlock, '--vp-c-bg');
    const chip = composite(graySoft[0], page);
    const brandTint = (over: string) => composite(rgbaOf(lightBlock, '--vp-c-brand-soft'), over);
    // Code chips on the page, on shaded cells, on another gray layer, and on a tip's tint.
    const CODE_CHIPS = [
      chip,
      composite(graySoft[0], valueOf(lightBlock, '--vp-c-bg-soft')),
      composite(graySoft[0], chip),
      brandTint(page),
    ];
    const pairs: [string, string[]][] = [
      // Inline code, and code inside a link — a DIFFERENT variable, and the
      // majority of findings, since the module type lists are columns of linked code.
      [valueOf(custom, '--vp-code-color'), CODE_CHIPS],
      [valueOf(custom, '--vp-code-link-color'), CODE_CHIPS],
      // The fenced-block language label, on the code surface.
      [valueOf(custom, '--vp-code-lang-color'), [valueOf(lightBlock, '--vp-c-bg-alt')]],
      // The `tip` ramp: the kind badge every API page carries, and tip
      // callouts, both on the soft brand tint composited over the page.
      [valueOf(custom, '--vp-c-tip-1'), [brandTint(page)]],
      // Callout links/code and the active sidebar entry both land on brand-2.
      [
        valueOf(custom, '--vp-c-brand-2'),
        [composite(graySoft[0], chip), chip, brandTint(valueOf(lightBlock, '--vp-c-bg-alt'))],
      ],
    ];
    for (const [foreground, backgrounds] of pairs) {
      for (const background of backgrounds) {
        expect(ratio(foreground, background)).toBeGreaterThanOrEqual(4.5);
      }
    }

    // The decoupled code-theme values are a separate consumer: they apply once
    // a reader picks a code theme, which is why re-pinning them alone did not
    // fix the default page.
    const codeTheme = read('code-theme.css');
    expect(ratio(valueOf(codeTheme, '--vp-code-lang-color'), valueOf(codeTheme, '--vp-code-block-bg')))
      .toBeGreaterThanOrEqual(4.5);

    // DARK is pinned too, and this is not symmetry for its own sake: the gate
    // audits the default (light) scheme only, so every dark value here is
    // otherwise asserted by comment alone — which is exactly how a dark
    // language label at 3.4:1 reached review. Values are read from the `.dark`
    // block, so a `var()` reference there would fail this on purpose.
    const darkBlock = custom.slice(custom.indexOf('.dark {'));
    const DARK_SURFACES = ['--vp-c-bg-alt', '--vp-c-bg', '--vp-c-bg-soft'].map((v) => valueOf(darkBlock, v));
    // The kind badge and the active sidebar entry sit on the brand tint in dark mode too.
    const darkTint = (over: string) => composite(rgbaOf(darkBlock, '--vp-c-brand-soft'), over);
    const darkPairs: [string, string[]][] = [
      [valueOf(darkBlock, '--vp-code-color'), DARK_SURFACES],
      [valueOf(darkBlock, '--vp-code-link-color'), DARK_SURFACES],
      [valueOf(darkBlock, '--vp-code-lang-color'), DARK_SURFACES],
      [valueOf(darkBlock, '--vp-c-tip-1'), [...DARK_SURFACES, darkTint(valueOf(darkBlock, '--vp-c-bg'))]],
      // The H1 source chip is a link at rest, so brand-2 has to clear AA on
      // the chip's own tint as well as the page; its light sibling is the first code chip above.
      [
        valueOf(darkBlock, '--vp-c-brand-2'),
        [
          ...DARK_SURFACES,
          composite(graySoft[1], valueOf(darkBlock, '--vp-c-bg')),
          darkTint(valueOf(darkBlock, '--vp-c-bg-alt')),
        ],
      ],
    ];
    for (const [foreground, backgrounds] of darkPairs) {
      for (const background of backgrounds) {
        expect(ratio(foreground, background)).toBeGreaterThanOrEqual(4.5);
      }
    }
    // The dark code-theme label has the same exposure as its light sibling.
    // Anchored on the variable BLOCK, not the first mention of the attribute:
    // the file opens with `html[data-code-theme='dark'] pre span` rules, so a
    // looser anchor reads the light value and passes for the wrong reason.
    const darkCodeTheme = codeTheme.slice(codeTheme.indexOf("data-code-theme='dark'] {"));
    expect(ratio(valueOf(darkCodeTheme, '--vp-code-lang-color'), valueOf(darkCodeTheme, '--vp-code-block-bg')))
      .toBeGreaterThanOrEqual(4.5);

    // Two fixes are rules, not values, so pin that they still point at the
    // corrected step rather than back at brand-1. The callout rule lives in its
    // own stylesheet because custom.css is variables-only by invariant, so its
    // import is pinned too — an unimported stylesheet fixes nothing.
    const callouts = read('callouts.css');
    expect(callouts).toMatch(/\.custom-block\.note code,?\s*\{?[\s\S]{0,80}--vp-c-brand-2/);
    expect(
      fs.readFileSync(
        path.join(import.meta.dirname, '..', 'docs', '.vitepress', 'theme', 'index.ts'),
        'utf-8',
      ),
    ).toContain('./callouts.css');
    expect(read('api-sidebar.css')).toMatch(
      /\.api-sidebar-link\.active\s*\{[^}]*--vp-c-brand-2/,
    );
    // The source link lives in the type-metadata block rather than the H1,
    // so the brand-2 rule is homed there.
    expect(read('api-layout.css')).toMatch(
      /\.type-metadata-value a\s*\{[^}]*--vp-c-brand-2/,
    );
  });

  test('the accented nesting guide clears 3:1 on the sidebar in light and dark', () => {
    // The accent guide is the only sighted cue for which group holds the
    // current page, so it is a graphical object under WCAG 1.4.11. Its
    // color is read from the rule that draws it, and both the color and the
    // sidebar surface (`--vp-sidebar-bg-color` defaults to `--vp-c-bg-alt`)
    // are read from the theme, so a later change to either fails here.
    const luminance = (hex: string) => {
      const channel = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      const h = hex.replace('#', '');
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const theme = (file: string) =>
      fs.readFileSync(path.join(import.meta.dirname, '..', 'docs', '.vitepress', 'theme', file), 'utf-8');
    const valueOf = (css: string, variable: string) => {
      const match = css.match(new RegExp(`${variable}:\\s*(#[0-9a-fA-F]{6})`));
      expect(match).not.toBeNull();
      return match![1];
    };

    const sidebar = theme('api-sidebar.css');
    const accent = sidebar.match(/--api-sidebar-guide-accent-color:\s*var\((--[\w-]+)\)/);
    expect(accent).not.toBeNull();
    expect(accent![1]).toBe('--vp-c-brand-1');
    expect(sidebar).toMatch(
      /\.api-sidebar-item\[data-active-parent\] \.api-sidebar-item > \.api-sidebar-link::before[^{]*\{[^}]*--api-sidebar-guide-accent-color[^}]*background-size: 2px 100%/,
    );

    const custom = theme('custom.css');
    const dark = custom.slice(custom.indexOf('.dark {'));
    expect(ratio(valueOf(custom, accent![1]), valueOf(custom, '--vp-c-bg-alt')))
      .toBeGreaterThanOrEqual(3);
    expect(ratio(valueOf(dark, accent![1]), valueOf(dark, '--vp-c-bg-alt')))
      .toBeGreaterThanOrEqual(3);
  });
});
