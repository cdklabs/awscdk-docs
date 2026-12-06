import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');

/**
 * Rule bodies inside one media query, keyed by each individual selector.
 *
 * Brace-matched rather than sliced to end of file, so a declaration in a
 * later breakpoint cannot satisfy an assertion about this one. A shared
 * selector list maps every selector in it to the same body, and a selector
 * that appears in several rules gets their bodies joined, as the cascade does.
 */
function rulesInMediaBlock(source: string, query: string): Map<string, string> {
  const start = source.indexOf(query);
  if (start < 0) {
    throw new Error(`media query not found: ${query}`);
  }
  const open = source.indexOf('{', start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') {
      depth++;
    } else if (source[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) {
    throw new Error(`unterminated media block: ${query}`);
  }

  // Comments are stripped first: they sit between rules and would otherwise
  // be read as part of the following selector list.
  const block = source.slice(open + 1, end).replace(/\/\*[\s\S]*?\*\//g, '');

  const rules = new Map<string, string>();
  for (const [, selectors, body] of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(',')) {
      const clean = selector.trim().replace(/\s+/g, ' ');
      if (clean) {
        rules.set(clean, (rules.get(clean) ?? '') + body);
      }
    }
  }
  return rules;
}

describe('type page header below the tablet breakpoint', () => {
  const css = readFileSync(resolve(THEME_DIR, 'responsive.css'), 'utf-8');
  // The stylesheet carries several 767px blocks, so the header's own is found
  // from its section heading rather than by taking the first match.
  const tabletRules = rulesInMediaBlock(
    css.slice(css.indexOf('Type page header below the tablet breakpoint')),
    '@media (max-width: 767px)',
  );

  test('the title steps down from its desktop size, still scoped to type pages', () => {
    const h1 = tabletRules.get('.vp-doc h1:has(+ .type-header)');
    expect(h1).toContain('font-size: 32px');
    expect(h1).toContain('line-height: 1.1');
    // Unscoped, it would shrink every H1 on the site below 768px.
    expect(tabletRules.get('.vp-doc h1')).toBeUndefined();
  });

  test('the spacer takes the full row, so chips keep one line and the actions take the next', () => {
    // The wrap is forced by the spacer growing to the row width rather than by
    // a width query on the groups, which would have to guess the chip count.
    expect(tabletRules.get('.type-header-gap')).toContain('flex-basis: 100%');
  });

  test('a breadcrumb link becomes a flex box, so a min-height can bind at all', () => {
    // An inline anchor's height is its line box, which padding alone does not
    // grow, so the 44px rule in the 959px block would otherwise do nothing.
    const mobileRules = rulesInMediaBlock(css, '@media (max-width: 959px)');
    expect(mobileRules.get('.type-breadcrumb a')).toContain('display: inline-flex');
  });

  test('the linking stability chip reaches the touch target through an overlay, not its own box', () => {
    const mobileRules = rulesInMediaBlock(css, '@media (max-width: 959px)');
    // The chip keeps its 24px painted height next to the kind chip, so the
    // 44px comes from a positioned pseudo-element the overlay anchors.
    expect(mobileRules.get('.vp-doc a.type-chip-stability')).toContain('position: relative');
    const overlay = mobileRules.get('.vp-doc a.type-chip-stability::before');
    expect(overlay).toContain('position: absolute');
    // Vertical only: the chip's padding box is 22px inside its 1px border, so
    // 11px above and below reaches 44px, and 0 to the sides keeps the area off
    // the neighboring chip and the row's gap.
    expect(overlay).toContain('inset: -11px 0');
  });

  describe('the type page action pills keep their desktop box on a phone', () => {
    const mobileRules = rulesInMediaBlock(css, '@media (max-width: 959px)');
    const PILLS = [
      '.vp-doc .type-actions .copy-markdown-main',
      '.vp-doc .type-actions .copy-markdown-options',
      '.vp-doc .type-actions .favorite-star-button',
    ] as const;

    test.each(PILLS)('%s stays 32px tall with a thinner edge and a lighter label', (selector) => {
      // The row-scoped rule outranks the unscoped 44px pills above it, which
      // still apply to the same controls on guide pages and in the doc-before
      // slot.
      const body = mobileRules.get(selector);
      expect(body).toContain('height: 32px');
      expect(body).toContain('min-height: 32px');
      expect(body).toContain('border-width: 1.5px');
      expect(body).toContain('font-weight: 600');
      expect(body).toContain('position: relative');
    });

    test.each(PILLS.slice(1))('%s drops the 44px width floor to its 32px box', (selector) => {
      // Copy Markdown is left out so the component's own 8.5em floor still
      // binds, which this rule's higher specificity would override; its label
      // reserves the idle label's width, so the row stays still when the label
      // changes to Copied.
      expect(mobileRules.get(selector)).toContain('min-width: 32px');
    });

    test('Copy Markdown keeps its own width floor on a phone', () => {
      expect(mobileRules.get(PILLS[0])).not.toContain('min-width');
    });

    test.each(PILLS)('%s reaches 44px through an overlay, not its own box', (selector) => {
      // The padding box is 29px inside a 1.5px edge, so 7.5px above and below
      // reaches 44px; 0 to the sides keeps the areas apart across the row gap.
      const overlay = mobileRules.get(`${selector}::before`);
      expect(overlay).toContain('position: absolute');
      expect(overlay).toContain('inset: -7.5px 0');
    });

    test('the actions box reserves no phone-only height, so the row is as tall as its pills', () => {
      expect(mobileRules.get('.type-actions')).toBeUndefined();
    });
  });
});

describe('responsive mobile layout', () => {
  const cssPath = resolve(THEME_DIR, 'responsive.css');
  const css = readFileSync(cssPath, 'utf-8');

  test('responsive stylesheet exists and is imported by the theme entry', () => {
    expect(existsSync(cssPath)).toBe(true);
    const entry = readFileSync(resolve(THEME_DIR, 'index.ts'), 'utf-8');
    expect(entry).toContain('./responsive.css');
  });

  describe('breakpoints mirror the default theme', () => {
    test('defines a tablet breakpoint at 767px', () => {
      expect(css).toContain('@media (max-width: 767px)');
    });

    test('defines a mobile-sidebar breakpoint at 959px', () => {
      expect(css).toContain('@media (max-width: 959px)');
    });
  });

  describe('horizontal overflow guard', () => {
    test('doc containers allow flex children to shrink (min-width: 0)', () => {
      expect(css).toMatch(/\.VPDoc[\s\S]*?min-width:\s*0/);
    });

    test('doc content wraps long words instead of overflowing', () => {
      expect(css).toMatch(/\.vp-doc\s*{[^}]*overflow-wrap/);
    });
  });

  describe('signature blocks', () => {
    test('signature blocks get touch momentum scrolling and a width cap', () => {
      const block = css.match(/pre\.signature\s*{[^}]*}/)?.[0] ?? '';
      expect(block).toContain('-webkit-overflow-scrolling: touch');
      expect(block).toContain('max-width: 100%');
    });

    test('signature blocks keep horizontal scroll from signatures.css', () => {
      // The scroll rule itself lives in signatures.css -- guard it there so
      // a refactor cannot silently drop mobile code scrolling.
      const signatures = readFileSync(resolve(THEME_DIR, 'signatures.css'), 'utf-8');
      expect(signatures).toMatch(/pre\.signature\s*{[^}]*overflow-x:\s*auto/);
    });

    test('mobile tightens signature padding inside the tablet breakpoint', () => {
      const mobile = css.slice(css.indexOf('@media (max-width: 767px)'));
      expect(mobile).toMatch(/pre\.signature\s*{[^}]*padding/);
    });

    test('initializer fences wrap on narrow screens instead of scrolling', () => {
      // The `## Initializer` block is a Shiki fence, so the narrow-viewport
      // wrap is scoped to the initializer's Pagefind-ignored container and
      // example fences keep scrolling.
      const mobile = css.slice(css.indexOf('@media (max-width: 767px)'));
      const block = mobile.match(/h2#initializer \+ div\[data-pagefind-ignore\] pre\.shiki,\s*h2#initializer \+ div\[data-pagefind-ignore\] pre\.shiki code\s*{[^}]*}/)?.[0] ?? '';
      expect(block).toContain('white-space: pre-wrap');
      expect(block).toContain('overflow-wrap: anywhere');
    });
  });

  describe('touch targets (WCAG 2.5.5)', () => {
    const mobileNavRules = rulesInMediaBlock(css, '@media (max-width: 959px)');

    /**
     * The dimensions each rule must declare for itself.
     *
     * The sidebar drawer rows are height-only: they are block-level and their
     * width is the drawer's (247px inside a 311px drawer at a 375px viewport),
     * so a 44px `min-width` could never bind. The Markdown menu row is the same: it
     * fills the menu's width.
     */
    const TOUCH_TARGETS: ReadonlyArray<
      readonly [string, string, ReadonlyArray<'min-height' | 'min-width'>]
    > = [
      ['.VPLocalNav .menu', 'local nav menu button', ['min-height', 'min-width']],
      ['.VPLocalNavOutlineDropdown > button', 'TOC dropdown button', ['min-height', 'min-width']],
      ['.VPSidebar .VPSidebarItem .item', 'sidebar drawer rows', ['min-height']],
      ['.VPSidebar .api-sidebar-group', 'API sidebar groups', ['min-height']],
      ['.VPSidebar .api-sidebar-link', 'API sidebar links', ['min-height']],
      ['.VPNavBarHamburger', 'navbar hamburger', ['min-height', 'min-width']],
      ['.favorite-star-button', 'standalone favorite star', ['min-height', 'min-width']],
      ['.copy-markdown-main', 'Copy Markdown button', ['min-height', 'min-width']],
      ['.copy-markdown-options', 'Markdown options button', ['min-height', 'min-width']],
      ['.copy-markdown-item', 'Markdown menu row', ['min-height']],
      // Height only: the chevron after each crumb already carries the
      // horizontal room, and a 44px min-width would stretch a short segment
      // into a ragged trail.
      ['.type-breadcrumb a', 'breadcrumb links', ['min-height']],
    ];

    // These two guards pin the parse: the block is brace-bounded, and every
    // selector in a list gets its own entry.
    test('the block is bounded and does not reach the next breakpoint', () => {
      expect(mobileNavRules.size).toBeGreaterThan(0);
      // `.search-dialog` lives in the 767px block below this one.
      expect(css).toContain('.search-dialog');
      expect([...mobileNavRules.keys()]).not.toContain('.search-dialog');
    });

    test('a shared selector list yields one entry per selector', () => {
      // These two share a single rule body; both must resolve to it.
      expect(mobileNavRules.get('.VPLocalNav .menu')).toBe(
        mobileNavRules.get('.VPLocalNavOutlineDropdown > button'),
      );
    });

    // Bounds the exemption: a second height-only target cannot be added
    // without editing this assertion, which is where the reason belongs.
    test('only the block-level sidebar rows are exempt from min-width', () => {
      const exempt = TOUCH_TARGETS.filter(([, , dims]) => !dims.includes('min-width')).map(
        ([selector]) => selector,
      );
      expect(exempt).toEqual([
        '.VPSidebar .VPSidebarItem .item',
        '.VPSidebar .api-sidebar-group',
        '.VPSidebar .api-sidebar-link',
        '.copy-markdown-item',
        '.type-breadcrumb a',
      ]);
    });

    test.each(TOUCH_TARGETS)(
      '%s (%s) declares its own touch dimensions',
      (selector, _label, dimensions) => {
        const body = mobileNavRules.get(selector);
        expect(body).toBeDefined();
        for (const dimension of dimensions) {
          expect(body).toMatch(new RegExp(`${dimension}:\\s*44px`));
        }
      },
    );
  });

  describe('pagefind search dialog', () => {
    const mobile = css.slice(css.indexOf('@media (max-width: 767px)'));

    test('dialog goes full-width on small screens', () => {
      const dialog = mobile.match(/\.search-dialog\s*{[^}]*}/)?.[0] ?? '';
      expect(dialog).toMatch(/width:\s*100%/);
      expect(dialog).toMatch(/max-width:\s*none/);
    });

    test('search input uses 16px font to prevent iOS zoom-on-focus', () => {
      const input = mobile.match(/\.pagefind-ui__search-input\s*{[^}]*}/)?.[0] ?? '';
      expect(input).toContain('font-size: 16px');
    });
  });

  describe('light/dark mode safety', () => {
    test('sets no raw colors -- layout-only rules work in both themes', () => {
      // Any color must come from theme variables; a hard-coded color here
      // would only be correct in one of the two modes.
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/(?<![-\w])(?:color|background(?:-color)?):/);
    });
  });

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
