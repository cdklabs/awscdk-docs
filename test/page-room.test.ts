import { readFileSync } from 'fs';
import { resolve } from 'path';

// The page layout's window-width rules exist twice: as VitePress's and wide-layout.css's media queries (window width)
// and, in page-room.css, as container queries on the `room` container (the page's width, under a page
// push). The browser spec (test/e2e/page-room.spec.ts) compares a pushed page with a real window; this pins the
// gate on every room block and the stock values the room blocks restate, so a VitePress upgrade that changes them
// fails here.
const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');
const VITEPRESS = resolve(ROOT, 'node_modules/vitepress/dist/client/theme-default');

const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '');
const norm = (s: string) => s.trim().replace(/\s+/g, ' ');

/** Every `@<kind> <condition> { … }` block with its body, brace-matched. */
function atBlocks(src: string, kind: 'media' | 'container'): Array<{ condition: string; body: string }> {
  const out: Array<{ condition: string; body: string }> = [];
  const re = new RegExp(`@${kind}\\s+([^{]+)\\{`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = re.lastIndex;
    while (depth > 0 && i < src.length) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    out.push({ condition: norm(m[1]), body: src.slice(re.lastIndex, i - 1) });
  }
  return out;
}

/** Declarations of the rule with exactly this selector in a block body. */
function decls(body: string, selector: string): string[] {
  for (const [, sel, rule] of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (norm(sel) === selector) return rule.split(';').map(norm).filter(Boolean);
  }
  return [];
}

const css = strip(readFileSync(resolve(THEME_DIR, 'page-room.css'), 'utf-8'));
const wideLayout = strip(readFileSync(resolve(THEME_DIR, 'wide-layout.css'), 'utf-8'));
const rooms = atBlocks(css, 'container');
const GATE = 'room (width <= calc(100vw - 24px))';
const room = (bounds: string) => rooms.find((b) => b.condition === `${GATE} and ${bounds}`)!.body;
const vpdoc = strip(readFileSync(resolve(VITEPRESS, 'components/VPDoc.vue'), 'utf-8'));
const localNav = strip(readFileSync(resolve(VITEPRESS, 'components/VPLocalNav.vue'), 'utf-8'));

describe('page layout sized by the room (page-room.css)', () => {
  test('the stylesheet is imported after wide-layout.css and page-offset.css', () => {
    const entry = readFileSync(resolve(THEME_DIR, 'index.ts'), 'utf-8');
    expect(entry.indexOf('./page-room.css')).toBeGreaterThan(entry.indexOf('./wide-layout.css'));
    expect(entry.indexOf('./page-room.css')).toBeGreaterThan(entry.indexOf('./page-offset.css'));
  });

  test('.Layout is the room container and the body fills the space a push leaves', () => {
    // From 960px only, the smallest room any block needs.
    const from960 = atBlocks(css, 'media').find((b) => b.condition === '(min-width: 960px)')!;
    expect(decls(from960.body, '.Layout')).toEqual(['container: room / inline-size']);
    for (const block of rooms) expect(block.condition).toMatch(/\(min-width: (960|1280|1440|1920)px\)/);
    expect(decls(css, 'body')).toEqual(['width: auto']);
  });

  test('every room block is gated, so with no push the window media queries alone apply', () => {
    expect(rooms.length).toBe(5);
    for (const block of rooms) expect(block.condition.startsWith(GATE)).toBe(true);
  });

  test('the room blocks never read the window width', () => {
    for (const block of rooms) expect(block.body).not.toMatch(/100vw/);
  });

  test('below 1280px the outline column goes and the "On this page" bar shows, undoing the stock 1280px rules', () => {
    const narrow = room('(min-width: 960px) and (max-width: 1279px)');
    // One class more than the scoped stock rule (a class plus the [data-v] attribute), so load order does not matter.
    expect(decls(narrow, '.Layout .VPLocalNav:not(.empty)')).toEqual(['display: block']);
    expect(decls(narrow, '.Layout .VPDoc .aside.aside')).toEqual(['display: none']);
    expect(decls(narrow, '.Layout .VPDoc.has-sidebar .container')).toEqual(['display: block']);
    // Below 1280px a real window keeps responsive.css's overflow guard on the content column.
    const responsive = strip(readFileSync(resolve(THEME_DIR, 'responsive.css'), 'utf-8'));
    const guard = decls(responsive, '.VPDoc .container, .VPDoc .content').find((d) => d.startsWith('min-width'))!;
    expect(guard).toBe('min-width: 0');
    expect(decls(narrow, '.Layout .VPDoc .content')).toEqual(['order: 0', 'margin: 0 auto', guard]);
    const stock = atBlocks(localNav, 'media').find((b) => b.condition === '(min-width: 1280px)')!;
    expect(decls(stock.body, '.VPLocalNav')).toEqual(['display: none']);
    const doc = atBlocks(vpdoc, 'media').filter((b) => b.condition === '(min-width: 1280px)');
    expect(doc.some((b) => decls(b.body, '.VPDoc .aside').includes('display: block'))).toBe(true);
    expect(doc.some((b) => decls(b.body, '.content').includes('min-width: 640px'))).toBe(true);
  });

  test('below 1920px the room restates the stock maximum and the column width of a page with a sidebar', () => {
    const below = room('(min-width: 960px) and (max-width: 1919px)');
    const vars = readFileSync(resolve(VITEPRESS, 'styles/vars.css'), 'utf-8');
    const stockMax = vars.match(/--vp-layout-max-width:\s*([^;]+);/)![1].trim();
    expect(decls(below, '.Layout :is(.VPContent, .VPSidebar, .VPLocalNav, .site-footer)')).toEqual([
      `--vp-layout-max-width: ${stockMax}`,
    ]);
    expect(vpdoc).toMatch(/\.VPDoc\.has-aside \.content-container\s*{\s*max-width:\s*688px/);
    // Only a page with a sidebar: a page without one has the page frame's widths at every window width.
    expect(decls(below, '.Layout .VPDoc.has-sidebar.has-aside .content-container')).toEqual([
      'max-width: 688px !important',
    ]);
    // The 1920px tier caps running prose; below 1920px the room lifts that cap again on a page with a sidebar.
    const prose = '.vp-doc > [data-pagefind-body] > :is(p, ul, ol, blockquote)';
    expect(decls(below, `.Layout .VPDoc.has-sidebar ${prose}`)).toEqual(['max-width: none']);
    const tier = atBlocks(wideLayout, 'media').find((b) => b.condition === '(min-width: 1920px)')!;
    expect(decls(tier.body, prose)).toEqual(['max-width: 784px']);
    // The room restates nothing for a page without a sidebar, so that page is laid out by the same rules in a
    // pushed page and in a real window.
    for (const block of rooms) expect(block.body).not.toContain(':not(.has-sidebar)');
    expect(css).not.toContain('versions-page');
  });

  test('below 1440px the room restates the stock 960px offsets', () => {
    const at = (src: string, cond: string, sel: string) =>
      atBlocks(src, 'media')
        .filter((b) => b.condition === cond)
        .flatMap((b) => decls(b.body, sel));
    const file = (p: string) => strip(readFileSync(p, 'utf-8'));
    const band = room('(min-width: 960px) and (max-width: 1439px)');
    expect(
      at(file(resolve(VITEPRESS, 'components/VPContent.vue')), '(min-width: 960px)', '.VPContent.has-sidebar'),
    ).toContain('padding-left: var(--vp-sidebar-width)');
    expect(decls(band, 'html:not([data-explorer-preview="on"]) .Layout .VPContent.has-sidebar')).toContain(
      'padding-left: var(--vp-sidebar-width)',
    );
    const localNav960 = at(
      file(resolve(VITEPRESS, 'components/VPLocalNav.vue')),
      '(min-width: 960px)',
      '.VPLocalNav.has-sidebar',
    );
    expect(localNav960).toEqual(decls(band, '.Layout .VPLocalNav.has-sidebar.has-sidebar'));
    expect(at(file(resolve(THEME_DIR, 'SiteFooter.vue')), '(min-width: 960px)', '.site-footer.has-sidebar')).toEqual(
      decls(band, 'html:not([data-explorer-preview="on"]) .Layout .site-footer.has-sidebar'),
    );
  });

  test('the page frame widths of a page without a sidebar come from one block, and they replace VPDoc.vue\'s', () => {
    const stockAt = (cond: string, sel: string) =>
      atBlocks(vpdoc, 'media')
        .filter((b) => b.condition === cond)
        .flatMap((b) => decls(b.body, sel));
    // The stock caps change at 960px and 1440px; the frame's do not, so a VitePress change to one of them is a
    // reason to look at this block, not a reason for it to follow.
    expect(stockAt('(min-width: 960px)', '.VPDoc:not(.has-sidebar) .container')).toContain('max-width: 992px');
    expect(stockAt('(min-width: 960px)', '.VPDoc:not(.has-sidebar) .content')).toContain('max-width: 752px');
    expect(stockAt('(min-width: 1440px)', '.VPDoc:not(.has-sidebar) .container')).toContain('max-width: 1104px');
    expect(stockAt('(min-width: 1440px)', '.VPDoc:not(.has-sidebar) .content')).toContain('max-width: 784px');
    const frame = atBlocks(wideLayout, 'media').find((b) => b.condition === '(min-width: 960px)')!;
    expect(decls(frame.body, '.VPDoc:not(.has-sidebar) > .container')).toEqual(['max-width: 1440px !important']);
    expect(decls(frame.body, '.VPDoc:not(.has-sidebar) .container > .content')).toEqual([
      'max-width: 1056px !important',
    ]);
    expect(decls(frame.body, '.VPDoc:not(.has-sidebar).has-aside .content-container')).toEqual([
      'max-width: 992px !important',
    ]);
    expect(
      decls(frame.body, '.VPDoc:not(.has-sidebar) .vp-doc > [data-pagefind-body] > :is(p, ul, ol, blockquote)'),
    ).toEqual(['max-width: 784px']);
  });

  test('the 1440px centering restates the stock sidebar, content and footer formulas with the room width', () => {
    // The stock rule with 100vw (or the fixed sidebar's 100%) read as 100cqw and the maximum as --room-max.
    const tight = (d: string) => norm(d).replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
    const asRoom = (d: string) =>
      tight(d.replace(/100vw|100%/g, '100cqw').replace(/var\(--vp-layout-max-width\)/g, 'var(--room-max)'));
    const stock = (file: string, sel: string) =>
      atBlocks(strip(readFileSync(file, 'utf-8')), 'media')
        .filter((b) => b.condition === '(min-width: 1440px)')
        .flatMap((b) => decls(b.body, sel))
        .map(asRoom)
        .sort();
    const centered = room('(min-width: 1440px)');
    const ours = (sel: string) => decls(centered, sel).sort();
    expect(ours('html:not([data-explorer-preview="on"]) .Layout .VPSidebar')).toEqual(
      stock(resolve(VITEPRESS, 'components/VPSidebar.vue'), '.VPSidebar'),
    );
    // The content and footer name the shared gutter `--room-gutter` = (100cqw - --room-max) / 2.
    const gutter = (d: string) =>
      tight(
        d
          .replace(/: var\(--room-gutter\)$/, ': calc((100cqw - var(--room-max)) / 2)')
          .replace('var(--room-gutter)', '(100cqw - var(--room-max)) / 2'),
      );
    expect(ours('html:not([data-explorer-preview="on"]) .Layout .VPContent.has-sidebar').map(gutter)).toEqual(
      stock(resolve(VITEPRESS, 'components/VPContent.vue'), '.VPContent.has-sidebar'),
    );
    expect(ours('html:not([data-explorer-preview="on"]) .Layout .site-footer.has-sidebar').map(gutter)).toEqual(
      stock(resolve(THEME_DIR, 'SiteFooter.vue'), '.site-footer.has-sidebar'),
    );
  });

  test('from 1920px the room takes the wide tier maximum', () => {
    expect(decls(room('(min-width: 1920px)'), '.Layout :is(.VPContent, .VPSidebar, .site-footer)')).toEqual([
      '--room-max: 1920px',
    ]);
    expect(wideLayout).toMatch(/@media \(min-width: 1920px\)\s*{\s*:root\s*{\s*--vp-layout-max-width:\s*1920px/);
  });

  test('the mirrored sidebar, content and footer rules leave the Explorer preview alone', () => {
    let checked = 0;
    for (const block of rooms) {
      for (const [, sel] of block.body.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
        // The `:is(...)` rules only set variables, which the preview's own rules do not read.
        if (!sel.includes(':is(') && /\.VPSidebar\b|\.VPContent\.has-sidebar|\.site-footer\.has-sidebar/.test(sel)) {
          checked++;
          expect(norm(sel).startsWith('html:not([data-explorer-preview="on"]) ')).toBe(true);
        }
      }
    }
    expect(checked).toBe(6);
  });
});
