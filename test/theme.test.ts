import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

// The rule that opens at `selector`, up to its closing brace. Variable blocks hold no nested braces, so the
// first `}` ends the rule and no later rule leaks into a lookup.
const ruleAt = (css: string, selector: string, from = 0): string => {
  const start = from < 0 ? -1 : css.indexOf(selector, from);
  if (start < 0) {
    throw new Error(`rule ${selector} not found`);
  }
  return css.slice(start, css.indexOf('}', start));
};

describe('CDK brand theme', () => {
  describe('custom.css', () => {
    const css = readFileSync(resolve(THEME_DIR, 'custom.css'), 'utf-8');

    const lightBlock = css.slice(
      css.indexOf(':root {'),
      css.indexOf('.dark {'),
    );
    const darkBlock = ruleAt(css, '.dark {');

    describe('WCAG AA contrast', () => {
      const cssVar = (block: string, name: string): string => {
        const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
        if (!match) {
          throw new Error(`variable ${name} not found as a hex color`);
        }
        return match[1];
      };

      const luminance = (hex: string): number => {
        const channels = [1, 3, 5].map((i) => {
          const c = parseInt(hex.slice(i, i + 2), 16) / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };

      const contrast = (a: string, b: string): number => {
        const [la, lb] = [luminance(a), luminance(b)];
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
      };

      const AA = 4.5;

      // The Explorer's Services view paints its counts, sub-headings, kind group names, carets and row text in
      // `--explorer-sub`. It is painted only in the sidebar, whose surface is `--vp-c-bg-alt`, and the view's
      // target there is 7:1 (AAA) in both modes: 8.76:1 light, 7.48:1 dark.
      test.each([
        ['light', () => lightBlock],
        ['dark', () => darkBlock],
      ])('%s mode: --explorer-sub reaches 7:1 on the sidebar surface', (_mode, block) => {
        expect(contrast(cssVar(block(), '--explorer-sub'), cssVar(block(), '--vp-c-bg-alt'))).toBeGreaterThanOrEqual(7);
      });

      // The Settings panel's chosen segment paints its text and its focus ring in the sidebar color
      // (`--vp-c-bg-alt`) on a `--vp-c-brand-2` fill.
      test.each([
        ['light', () => lightBlock],
        ['dark', () => darkBlock],
      ])('%s mode: the chosen Settings segment text clears AA on its fill', (_mode, block) => {
        expect(contrast(cssVar(block(), '--vp-c-bg-alt'), cssVar(block(), '--vp-c-brand-2'))).toBeGreaterThanOrEqual(AA);
      });

      // The grouped Favorites view puts its quiet ink on `--vp-c-bg` panels too: the menu's "Move to group"
      // label and key hints, the toast's shortcut, the dragged card's service line and the Reorder bar's
      // hint. Those take `--explorer-sub-raised`, because the view's target there is 7:1, which the sidebar
      // token misses in dark mode.
      test.each([
        ['light', () => lightBlock],
        ['dark', () => darkBlock],
      ])('%s mode: --explorer-sub-raised reaches 7:1 on the raised surface', (_mode, block) => {
        expect(
          contrast(cssVar(block(), '--explorer-sub-raised'), cssVar(block(), '--vp-c-bg')),
        ).toBeGreaterThanOrEqual(7);
      });

      // A hovered or focused Favorites row or group heading lays `--vp-c-default-soft` over the sidebar. That
      // token is VitePress's translucent `--vp-c-gray-soft`, so the surface is composited here from the shipped
      // tint and this theme's `--vp-c-bg-alt` (#e7e9ee light, #1d242b dark today), and follows either if it
      // changes. The service name, group count and caret on it take `--explorer-sub-hover`: 7.77:1 light,
      // 7.28:1 dark.
      const vitepressVars = readFileSync(
        resolve(ROOT, 'node_modules/vitepress/dist/client/theme-default/styles/vars.css'),
        'utf-8',
      );
      // vars.css repeats `:root` and `.dark` per color family; the gray family's tint is declared once in each,
      // light first.
      const grayTints = [
        ...vitepressVars.matchAll(/--vp-c-gray-soft:\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/g),
      ].map((m) => m.slice(1, 5).map(Number));
      const hoverSurface = (tint: number[] | undefined, base: string): string => {
        if (!tint) {
          throw new Error('--vp-c-gray-soft not found as an rgba() tint');
        }
        const alpha = tint[3];
        return (
          '#' +
          [0, 1, 2]
            .map((i) => {
              const under = parseInt(base.slice(2 * i + 1, 2 * i + 3), 16);
              const value = Math.round(tint[i] * alpha + under * (1 - alpha));
              return value.toString(16).padStart(2, '0');
            })
            .join('')
        );
      };

      test('the hover surface is VitePress --vp-c-default-soft, as the composite assumes', () => {
        expect(vitepressVars).toMatch(/--vp-c-default-soft:\s*var\(--vp-c-gray-soft\)/);
      });

      test.each([
        ['light', () => lightBlock, 0],
        ['dark', () => darkBlock, 1],
      ])('%s mode: --explorer-sub-hover reaches 7:1 on the hover surface', (_mode, block, tintIndex) => {
        expect(grayTints).toHaveLength(2);
        const surface = hoverSurface(grayTints[tintIndex], cssVar(block(), '--vp-c-bg-alt'));
        expect(contrast(cssVar(block(), '--explorer-sub-hover'), surface)).toBeGreaterThanOrEqual(7);
        expect(contrast(cssVar(block(), '--explorer-sub-hover'), cssVar(block(), '--vp-c-bg-alt'))).toBeGreaterThanOrEqual(7);
      });

      // The grouped Favorites view bounds its menus, toast, name fields and shortcut hint with `--fv-edge`. They
      // are painted on `--vp-c-bg`, and a border that carries meaning needs 3:1; the token's own comments claim
      // 4.58:1 light and 4.7:1 dark.
      test.each([
        ['light', () => lightBlock],
        ['dark', () => darkBlock],
      ])('%s mode: --fv-edge reaches 3:1 on the surface it bounds', (_mode, block) => {
        expect(contrast(cssVar(block(), '--fv-edge'), cssVar(block(), '--vp-c-bg'))).toBeGreaterThanOrEqual(3);
      });

      test('light mode: body text on page background', () => {
        expect(
          contrast(cssVar(lightBlock, '--vp-c-text-1'), cssVar(lightBlock, '--vp-c-bg')),
        ).toBeGreaterThanOrEqual(AA);
      });

      test.each(['--vp-c-bg', '--vp-c-bg-alt', '--vp-c-bg-soft', '--vp-c-bg-elv'])(
        'light mode: body text on surface %s',
        (variable) => {
          expect(
            contrast(cssVar(lightBlock, '--vp-c-text-1'), cssVar(lightBlock, variable)),
          ).toBeGreaterThanOrEqual(AA);
        },
      );

      test.each(['--vp-c-brand-1', '--vp-c-brand-2'])(
        'light mode: link color %s on every surface',
        (variable) => {
          for (const surface of ['--vp-c-bg', '--vp-c-bg-alt', '--vp-c-bg-soft']) {
            expect(
              contrast(cssVar(lightBlock, variable), cssVar(lightBlock, surface)),
            ).toBeGreaterThanOrEqual(AA);
          }
        },
      );

      test('dark mode: body text on page background', () => {
        expect(
          contrast(cssVar(darkBlock, '--vp-c-text-1'), cssVar(darkBlock, '--vp-c-bg')),
        ).toBeGreaterThanOrEqual(AA);
      });

      test.each(['--vp-c-bg', '--vp-c-bg-alt', '--vp-c-bg-soft', '--vp-c-bg-elv'])(
        'dark mode: body text on surface %s',
        (variable) => {
          expect(
            contrast(cssVar(darkBlock, '--vp-c-text-1'), cssVar(darkBlock, variable)),
          ).toBeGreaterThanOrEqual(AA);
        },
      );

      test.each(['--vp-c-brand-1', '--vp-c-brand-2'])(
        'dark mode: link color %s on page background',
        (variable) => {
          expect(
            contrast(cssVar(darkBlock, variable), cssVar(darkBlock, '--vp-c-bg')),
          ).toBeGreaterThanOrEqual(AA);
        },
      );

      test.each([
        ['--vp-button-brand-text', '--vp-button-brand-bg'],
        ['--vp-button-brand-hover-text', '--vp-button-brand-hover-bg'],
        ['--vp-button-brand-active-text', '--vp-button-brand-active-bg'],
      ])('light mode: button %s on %s', (text, bg) => {
        expect(contrast(cssVar(lightBlock, text), cssVar(lightBlock, bg))).toBeGreaterThanOrEqual(AA);
      });

      test.each([
        ['--vp-button-brand-text', '--vp-button-brand-bg'],
        ['--vp-button-brand-hover-text', '--vp-button-brand-hover-bg'],
        ['--vp-button-brand-active-text', '--vp-button-brand-active-bg'],
      ])('dark mode: button %s on %s', (text, bg) => {
        expect(contrast(cssVar(darkBlock, text), cssVar(darkBlock, bg))).toBeGreaterThanOrEqual(AA);
      });

      // The home hero is a flat band on `--vp-c-bg-alt`; its title and tagline inks live in home-hero.css.
      const hero = readFileSync(resolve(THEME_DIR, 'home-hero.css'), 'utf-8');
      const heroLight = hero.slice(hero.indexOf('.VPHome .VPHero.VPHomeHero {'), hero.indexOf('.dark .VPHome'));
      const heroDark = ruleAt(hero, '.dark .VPHome .VPHero.VPHomeHero {');
      test.each([
        ['light', '--home-hero-title', () => heroLight, () => lightBlock],
        ['light', '--home-hero-tagline', () => heroLight, () => lightBlock],
        ['dark', '--home-hero-title', () => heroDark, () => darkBlock],
        ['dark', '--home-hero-tagline', () => heroDark, () => darkBlock],
      ])('%s mode: hero %s on the band clears 4.5:1', (_mode, ink, heroBlock, block) => {
        expect(contrast(cssVar(heroBlock(), ink), cssVar(block(), '--vp-c-bg-alt'))).toBeGreaterThanOrEqual(AA);
      });

      // The hero inks are hand-written copies of palette tokens; each must stay equal to the token it mirrors.
      test.each([
        ['light', '--home-hero-title', '--vp-c-text-1', () => heroLight, () => lightBlock],
        ['light', '--home-hero-tagline', '--explorer-sub', () => heroLight, () => lightBlock],
        ['dark', '--home-hero-title', '--vp-code-color', () => heroDark, () => darkBlock],
        ['dark', '--home-hero-tagline', '--vp-c-text-1', () => heroDark, () => darkBlock],
      ])('%s mode: hero %s copies %s', (_mode, ink, token, heroBlock, block) => {
        expect(cssVar(heroBlock(), ink).toLowerCase()).toBe(cssVar(block(), token).toLowerCase());
      });
    });

  });

});

// API kind badge palette. These hexes are this project's own, not VitePress
// ramps. The a11y e2e audit sees only the badges its sample pages render, so
// every kind is measured here, in both schemes.
describe('API kind badge palette', () => {
  const css = readFileSync(resolve(THEME_DIR, 'api-layout.css'), 'utf-8');

  // The palette declares its own `:root` / `.dark` pair, which is the
  // SECOND such pair in this stylesheet — slice from the palette block
  // rather than from the first `:root {` in the file.
  const paletteStart = css.indexOf('--cdk-badge-l1-bg');
  const darkStart = css.indexOf('.dark {', paletteStart);
  const lightBlock = css.slice(paletteStart, darkStart);
  const darkBlock = ruleAt(css, '.dark {', paletteStart);

  const KINDS = ['l1', 'l2', 'l3', 'mixin', 'facade', 'struct', 'interface', 'enum'] as const;

  const cssVar = (block: string, name: string): string => {
    const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
    if (!match) {
      throw new Error(`variable ${name} not found as a hex color`);
    }
    return match[1];
  };

  const luminance = (hex: string): number => {
    const channels = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };

  const contrast = (a: string, b: string): number => {
    const [la, lb] = [luminance(a), luminance(b)];
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  const AA = 4.5;

  test.each(KINDS)('light mode: %s badge text on its own background clears AA', (kind) => {
    expect(
      contrast(cssVar(lightBlock, `--cdk-badge-${kind}-text`), cssVar(lightBlock, `--cdk-badge-${kind}-bg`)),
    ).toBeGreaterThanOrEqual(AA);
  });

  test.each(KINDS)('dark mode: %s badge text on its own background clears AA', (kind) => {
    expect(
      contrast(cssVar(darkBlock, `--cdk-badge-${kind}-text`), cssVar(darkBlock, `--cdk-badge-${kind}-bg`)),
    ).toBeGreaterThanOrEqual(AA);
  });

  test.each(['struct', 'enum', 'l1'] as const)('light mode: the %s ink clears 7:1 on its own fill', (kind) => {
    expect(
      contrast(cssVar(lightBlock, `--cdk-badge-${kind}-text`), cssVar(lightBlock, `--cdk-badge-${kind}-bg`)),
    ).toBeGreaterThanOrEqual(7);
  });

  test('every kind has a distinct color in both schemes', () => {
    // The whole point of the issue: L1/L2/L3 were one amber and
    // Struct/Class one gray. A pair that collides again fails here.
    for (const block of [lightBlock, darkBlock]) {
      const seen = KINDS.map((kind) => cssVar(block, `--cdk-badge-${kind}-text`));
      expect(new Set(seen).size).toBe(KINDS.length);
      const backgrounds = KINDS.map((kind) => cssVar(block, `--cdk-badge-${kind}-bg`));
      expect(new Set(backgrounds).size).toBe(KINDS.length);
    }
  });

  describe('the level hues carry to the sidebar tag', () => {
    // The sidebar tag borrows only the level's FOREGROUND and keeps its
    // neutral chip, so these hues meet a surface they were not drawn
    // against — the triples above are paired with their own badge
    // backgrounds. That surface is the tag's own translucent chip
    // composited over the sidebar, not the sidebar alone: the chip keeps
    // `background-color: var(--vp-c-default-soft)`, which resolves to
    // VitePress's `--vp-c-gray-soft` and pulls the background away from the
    // text. Reading the sidebar color by itself flatters every pair by
    // roughly 11% light and 15% dark, so the alpha is read from VitePress's
    // own token and composited here — a retune upstream moves this
    // assertion with it. The tag is `aria-hidden`, which makes it the only
    // sighted channel for the level and owes the full 4.5:1.
    const themeCss = readFileSync(resolve(THEME_DIR, 'custom.css'), 'utf-8');
    const themeLight = themeCss.slice(themeCss.indexOf(':root {'), themeCss.indexOf('.dark {'));
    const themeDark = ruleAt(themeCss, '.dark {');
    const LEVELS = ['l1', 'l2', 'l3'] as const;

    // VitePress declares --vp-c-gray-soft once per scheme, `:root` first.
    // Pinning the count means a restructure upstream fails loudly here
    // instead of silently measuring the wrong scheme.
    const vpVars = readFileSync(
      resolve(ROOT, 'node_modules/vitepress/dist/client/theme-default/styles/vars.css'),
      'utf-8',
    );
    const softs = [...vpVars.matchAll(/--vp-c-gray-soft:\s*rgba\(([^)]+)\)/g)].map((m) =>
      m[1].split(',').map((part) => parseFloat(part.trim())),
    );
    expect(softs).toHaveLength(2);

    /** Flatten `soft` (r,g,b,a) over an opaque hex, per channel. */
    const composite = (soft: number[], overHex: string): string => {
      const [r, g, b, a] = soft;
      const channels = [r, g, b].map((layer, i) => {
        const base = parseInt(overHex.slice(1 + i * 2, 3 + i * 2), 16);
        return Math.round(a * layer + (1 - a) * base);
      });
      return `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    };

    const surfaces = {
      light: composite(softs[0], cssVar(themeLight, '--vp-c-bg-alt')),
      dark: composite(softs[1], cssVar(themeDark, '--vp-c-bg-alt')),
    };

    test.each(LEVELS)('light mode: %s tag hue on the sidebar surface clears AA', (level) => {
      expect(contrast(cssVar(lightBlock, `--cdk-badge-${level}-text`), surfaces.light)).toBeGreaterThanOrEqual(AA);
    });

    test.each(LEVELS)('dark mode: %s tag hue on the sidebar surface clears AA', (level) => {
      expect(contrast(cssVar(darkBlock, `--cdk-badge-${level}-text`), surfaces.dark)).toBeGreaterThanOrEqual(AA);
    });

  });

  describe('type page header', () => {
    // The header's own tokens. Secondary text owes 7:1 against the page it sits
    // on, a chip label 7:1 against its own fill, and a non-text graphic such as
    // the chevron 3:1 against the page. Both schemes are checked.
    const headerStart = css.indexOf('--th-text-2');
    const headerDarkStart = css.indexOf('.dark {', headerStart);
    const headerLight = css.slice(headerStart, headerDarkStart);
    const headerDark = ruleAt(css, '.dark {', headerStart);
    const themeCss = readFileSync(resolve(THEME_DIR, 'custom.css'), 'utf-8');
    const themeLight = themeCss.slice(themeCss.indexOf(':root {'), themeCss.indexOf('.dark {'));
    const themeDark = ruleAt(themeCss, '.dark {');
    // Read from the theme, so retuning the page background moves these ratios
    // instead of leaving them measured against a stale copy of it.
    const PAGE_BG = {
      light: cssVar(themeLight, '--vp-c-bg'),
      dark: cssVar(themeDark, '--vp-c-bg'),
    } as const;

    test('the breadcrumb current segment clears 7:1 on the page', () => {
      for (const [scheme, block] of [['light', headerLight], ['dark', headerDark]] as const) {
        expect(contrast(cssVar(block, '--th-text-2'), PAGE_BG[scheme])).toBeGreaterThanOrEqual(7);
      }
    });

    test('the chevron clears the 3:1 graphics floor', () => {
      // A non-text graphic (WCAG 1.4.11): it carries no word.
      for (const [scheme, block] of [['light', headerLight], ['dark', headerDark]] as const) {
        expect(contrast(cssVar(block, '--th-chevron'), PAGE_BG[scheme])).toBeGreaterThanOrEqual(3);
      }
    });

    test('the Experimental chip label clears 7:1 on its hover fill in both schemes', () => {
      // The hover fill is `color-mix(in srgb, bg, ink 6%)` in api-layout.css. This test restates the 6%, so it
      // does not follow a change to the stylesheet. Mixing in sRGB is a per-channel blend.
      const mix = (bg: string, ink: string, p: number) =>
        '#' + [1, 3, 5].map((i) => Math.round(
          parseInt(bg.slice(i, i + 2), 16) * (1 - p) + parseInt(ink.slice(i, i + 2), 16) * p,
        ).toString(16).padStart(2, '0')).join('');
      for (const block of [headerLight, headerDark]) {
        const ink = cssVar(block, '--th-exp-text');
        expect(contrast(ink, mix(cssVar(block, '--th-exp-bg'), ink, 0.06))).toBeGreaterThanOrEqual(7);
      }
    });

    test('the neutral chip label clears 7:1 on its own fill in both schemes', () => {
      // A plain class and a level-less construct take this chip, and its label
      // is 13px bold text, so it owes what any other chip label owes. The fill
      // is an opaque token for exactly this reason: a translucent one would
      // have to be composited before it could be read.
      for (const block of [headerLight, headerDark]) {
        expect(contrast(cssVar(block, '--th-chip-neutral-text'), cssVar(block, '--th-chip-neutral-bg')))
          .toBeGreaterThanOrEqual(7);
      }
    });

    test('the Abstract chip ink clears 7:1 on the page it sits on in both schemes', () => {
      // The chip has no fill, so its 13px bold label and its currentColor edge are read against the page itself.
      for (const [scheme, block] of [['light', headerLight], ['dark', headerDark]] as const) {
        expect(contrast(cssVar(block, '--th-chip-neutral-text'), PAGE_BG[scheme])).toBeGreaterThanOrEqual(7);
      }
    });

    test('each stability chip ink clears 7:1 on its own fill in both schemes', () => {
      for (const block of [headerLight, headerDark]) {
        for (const kind of ['stable', 'exp', 'dep', 'ext']) {
          expect(contrast(cssVar(block, `--th-${kind}-text`), cssVar(block, `--th-${kind}-bg`)))
            .toBeGreaterThanOrEqual(7);
        }
      }
    });

    test('a link in the deprecation note clears 4.5:1 on the note fill', () => {
      // A reason can carry a web link, which `escapeProse` turns into a Markdown
      // link. `--vp-c-brand-1` on this tint is under what body text owes, so
      // api-layout.css re-points the note's links to brand-2. This measures the
      // brand-2 pair only; `test/e2e/link-colors.spec.ts` checks that the rule applies it.
      for (const [header, theme] of [[headerLight, themeLight], [headerDark, themeDark]] as const) {
        expect(contrast(cssVar(theme, '--vp-c-brand-2'), cssVar(header, '--th-dep-bg')))
          .toBeGreaterThanOrEqual(4.5);
      }
    });

    test('the deprecation edge clears 4.5:1 on the note it bounds', () => {
      for (const block of [headerLight, headerDark]) {
        expect(contrast(cssVar(block, '--th-dep-edge'), cssVar(block, '--th-dep-bg')))
          .toBeGreaterThanOrEqual(4.5);
      }
    });

  });

});

// The bar's selected tab paints its label and underline in brand-1 straight on
// the bar's background, so that pair is measured in both schemes.
describe('selected language label contrast', () => {
  const themeCss = readFileSync(resolve(THEME_DIR, 'custom.css'), 'utf-8');
  const navCss = readFileSync(resolve(THEME_DIR, 'nav-controls.css'), 'utf-8');
  const lightBlock = themeCss.slice(themeCss.indexOf(':root {'), themeCss.indexOf('.dark {'));
  const darkBlock = ruleAt(themeCss, '.dark {');

  const hex = (block: string, name: string): string => {
    const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
    if (!match) {
      throw new Error(`variable ${name} not found as a hex color`);
    }
    return match[1];
  };

  const luminance = (value: string): number => {
    const channels = [1, 3, 5].map((i) => {
      const c = parseInt(value.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };

  const contrast = (a: string, b: string): number => {
    const [la, lb] = [luminance(a), luminance(b)];
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  const AA = 4.5;

  test.each([
    ['light', () => lightBlock],
    ['dark', () => darkBlock],
  ])('%s mode: the selected tab label and underline clear AA on the bar', (_mode, block) => {
    expect(contrast(hex(block(), '--vp-c-brand-1'), hex(block(), '--vp-c-bg'))).toBeGreaterThanOrEqual(AA);
  });

  // The top bar copies its colors into nav-controls.css, so the pairs it
  // paints are measured here from its own :root and .dark blocks.
  const navLight = navCss.slice(navCss.indexOf('\n:root {'), navCss.indexOf('\n.dark {'));
  const navDarkBlock = ruleAt(navCss, '\n.dark {');

  test.each([
    ['light', () => navLight, () => lightBlock],
    ['dark', () => navDarkBlock, () => darkBlock],
  ])('%s mode: the bar controls clear their contrast targets', (_mode, nav, palette) => {
    // Idle tabs, search placeholder, version and gear: muted text on the bar.
    expect(contrast(hex(nav(), '--tb-muted'), hex(palette(), '--vp-c-bg'))).toBeGreaterThanOrEqual(7);
    // Hovered idle controls: muted text and the bar's hover text
    // (tabs, version, gear) on the hover fill.
    expect(contrast(hex(nav(), '--tb-muted'), hex(nav(), '--tb-hover-bg'))).toBeGreaterThanOrEqual(AA);
    // The token is either a literal or exactly the primary text, so the fallback
    // below measures what the bar actually paints.
    expect(nav()).toMatch(/--tb-hover-fg: (#[0-9a-fA-F]{6}|var\(--vp-c-text-1\));/);
    const hoverFg = nav().includes('--tb-hover-fg: #') ? hex(nav(), '--tb-hover-fg') : hex(palette(), '--vp-c-text-1');
    expect(contrast(hoverFg, hex(nav(), '--tb-hover-bg'))).toBeGreaterThanOrEqual(7);
    // The search box edge and the shortcut chip edge sit on the bar's fill.
    expect(contrast(hex(nav(), '--tb-input-border'), hex(palette(), '--vp-c-bg'))).toBeGreaterThanOrEqual(AA);
    // The Explorer filter box edge sits on the sidebar fill (WCAG 1.4.11).
    expect(contrast(hex(nav(), '--tb-input-border'), hex(palette(), '--vp-c-bg-alt'))).toBeGreaterThanOrEqual(3);
  });

  test('every top bar copy that names a palette token still equals it', () => {
    // nav-controls.css marks each copy as `--name: #hex; /* = light|dark --token */`.
    const copies = [...navCss.matchAll(/--[\w-]+:\s*(#[0-9a-fA-F]{6});\s*\/\*\s*=\s*(light|dark)\s+(--[\w-]+)\s*\*\//g)];
    expect(copies.length).toBeGreaterThanOrEqual(4);
    for (const [, value, scheme, token] of copies) {
      const source = scheme === 'light' ? lightBlock : darkBlock;
      expect({ token, scheme, value: value.toLowerCase() }).toEqual({
        token,
        scheme,
        value: hex(source, token).toLowerCase(),
      });
    }
  });
});
