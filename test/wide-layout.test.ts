import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const THEME_DIR = resolve(ROOT, 'docs/.vitepress/theme');
const VITEPRESS = resolve(ROOT, 'node_modules/vitepress/dist/client/theme-default');

/** Split a selector list on the commas between selectors, not the ones inside `:is(...)`. */
const splitSelectors = (list: string) => list.split(/,(?![^(]*\))/).map((s) => s.trim().replace(/\s+/g, ' '));

/** The body of EVERY `@media <query>` block in the stylesheet, brace-matched, comments stripped. */
function mediaBlocks(css: string, query: string): string[] {
  const blocks: string[] = [];
  const marker = `@media ${query}`;
  for (let start = css.indexOf(marker); start >= 0; start = css.indexOf(marker, start + 1)) {
    const open = css.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++;
      if (css[i] === '}' && --depth === 0) {
        blocks.push(css.slice(open + 1, i).replace(/\/\*[\s\S]*?\*\//g, ''));
        break;
      }
    }
  }
  return blocks;
}

/** Declarations of every rule whose selector list contains `selector`, across all blocks of the media query. */
function declarations(css: string, query: string, selector: string): string[] {
  const found: string[] = [];
  for (const block of mediaBlocks(css, query)) {
    for (const [, selectors, body] of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (splitSelectors(selectors).includes(selector)) {
        found.push(...body.split(';').map((d) => d.trim().replace(/\s+/g, ' ')).filter(Boolean));
      }
    }
  }
  return found;
}

// wide-layout.css copies stock VitePress offsets and builds on its 1440px tier values. These tests compare
// those copies with the installed sources, so a VitePress upgrade that moves them fails here.
// test/e2e/wide-layout.spec.ts measures the rendered result.
describe('wide-screen layout tier (wide-layout.css)', () => {
  const css = readFileSync(resolve(THEME_DIR, 'wide-layout.css'), 'utf-8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');

  test('the stock tier values the overrides depend on are still what VitePress ships', () => {
    // A VitePress bump that moves a cap to another tier or changes its value
    // should fail here, not silently leave the override pointing at a
    // different geometry, so each tiered cap is read from its own media block.
    const doc = readFileSync(resolve(VITEPRESS, 'components/VPDoc.vue'), 'utf-8');
    const vars = readFileSync(resolve(VITEPRESS, 'styles/vars.css'), 'utf-8');
    expect(vars).toMatch(/--vp-layout-max-width:\s*1440px/);
    expect(declarations(doc, '(min-width: 1440px)', '.VPDoc:not(.has-sidebar) .container')).toContain('max-width: 1104px');
    expect(declarations(doc, '(min-width: 1440px)', '.VPDoc:not(.has-sidebar) .content')).toContain('max-width: 784px');
    expect(declarations(doc, '(min-width: 960px)', '.VPDoc:not(.has-sidebar) .container')).toContain('max-width: 992px');
    // The column cap sits outside any media query.
    expect(doc).toMatch(/\.VPDoc\.has-aside \.content-container\s*{\s*max-width:\s*688px/);
  });

  test('a page without a sidebar has the page frame widths from 960px, and no page sits in a sidebar lane', () => {
    // One block, whatever the window: the stock caps change at 960px and 1440px, the frame's do not.
    const frame = '(min-width: 960px)';
    expect(declarations(stripped, frame, '.VPDoc:not(.has-sidebar) > .container')).toEqual(['max-width: 1440px !important']);
    expect(declarations(stripped, frame, '.VPDoc:not(.has-sidebar) .container > .content')).toEqual([
      'max-width: 1056px !important',
    ]);
    expect(declarations(stripped, frame, '.VPDoc:not(.has-sidebar).has-aside .content-container')).toEqual([
      'max-width: 992px !important',
    ]);
    expect(
      declarations(stripped, frame, '.VPDoc:not(.has-sidebar) .vp-doc > [data-pagefind-body] > :is(p, ul, ol, blockquote)'),
    ).toEqual(['max-width: 784px']);
    // The versions page used to be offset into the lane right of the sidebar; it has no sidebar and no hook now.
    expect(stripped).not.toContain('versions-page');
    expect(readFileSync(resolve(ROOT, 'docs/versions.md'), 'utf-8')).not.toContain('pageClass');
  });

  test('the wide tier keeps the root maximum, the column beside the outline and the prose cap', () => {
    const tier = '(min-width: 1920px)';
    expect(declarations(stripped, tier, ':root')).toEqual(['--vp-layout-max-width: 1920px']);
    expect(declarations(stripped, tier, '.VPDoc.has-aside .content-container')).toEqual(['max-width: 992px !important']);
    expect(declarations(stripped, tier, '.vp-doc > [data-pagefind-body] > :is(p, ul, ol, blockquote)')).toEqual([
      'max-width: 784px',
    ]);
  });
});
