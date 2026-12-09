import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createMarkdownRenderer, type MarkdownRenderer } from 'vitepress';
import { pageFrameRule } from '../docs/.vitepress/page-frame-rule.js';
import { renderOverviewHeader, renderTypeHeader } from '../src/docgen/header.js';
import { hasPageFrame, pageHeaderBlock, pageHeaderRow } from '../src/page-frame.js';

/** The row with no chips, as the theme's controls find it: both mount points, inside the header block. */
const EMPTY_ROW = '<div class="type-header-row" data-pagefind-ignore><span class="type-header-gap"></span>'
  + '<span class="type-actions"><span class="type-action-copy"></span><span class="type-action-fav"></span>'
  + '</span></div>';
const EMPTY_BLOCK = `<div class="type-header">\n${EMPTY_ROW}\n</div>`;

describe('which pages have the page frame', () => {
  test.each([
    ['a page with no layout key', {}, true],
    ['a page with the doc layout', { layout: 'doc' }, true],
    ['a page whose layout key is empty', { layout: null }, true],
    // The doc layout alone has the slots the controls render in.
    ['a page in the bare page layout', { layout: 'page' }, false],
    ['a page with no layout at all', { layout: false }, false],
    ['the homepage', { layout: 'home' }, false],
    ['the not-found page', { isNotFound: true }, false],
    ['a not-found page with the doc layout', { layout: 'doc', isNotFound: true }, false],
  ])('%s', (_name, page, expected) => {
    expect(hasPageFrame(page)).toBe(expected);
  });
});

describe('the header row markup', () => {
  test('a row with no chips holds the gap and the two mount points', () => {
    expect(pageHeaderRow()).toBe(EMPTY_ROW);
    expect(pageHeaderBlock()).toBe(EMPTY_BLOCK);
  });

  test('chips come first, a space apart, before the gap', () => {
    expect(pageHeaderRow(['<span class="a">A</span>', '<span class="b">B</span>'])).toBe(
      EMPTY_ROW.replace('<span class="type-header-gap">', '<span class="a">A</span> <span class="b">B</span>$&'),
    );
  });

  test('docgen writes its row from the same markup', () => {
    const typePage = renderTypeHeader({ name: 'Bucket', kind: { text: 'Class' } }).join('\n');
    const overview = renderOverviewHeader({ kind: 'Package' }).join('\n');
    for (const page of [typePage, overview]) {
      expect(page).toContain('<div class="type-header">\n<div class="type-header-row" data-pagefind-ignore>');
      expect(page).toContain(EMPTY_ROW.slice(EMPTY_ROW.indexOf('<span class="type-header-gap">')));
    }
  });
});

// Rendered through VitePress's own markdown pipeline, so the rule reads the frontmatter the way a build does.
describe('the header row of a rendered page', () => {
  let srcDir: string;
  let md: MarkdownRenderer;

  beforeAll(async () => {
    srcDir = mkdtempSync(join(tmpdir(), 'page-frame-'));
    md = await createMarkdownRenderer(srcDir, { config: pageFrameRule });
  });

  afterAll(() => {
    rmSync(srcDir, { recursive: true, force: true });
  });

  const render = (source: string): string => md.render(source, {});
  const blocks = (html: string): number => html.split('<div class="type-header">').length - 1;

  test('a page with only a title gets the row directly under the title', () => {
    const html = render('# Agent Skills\n\nThe first paragraph.\n');
    expect(html).toMatch(/<\/h1>\n<div class="type-header">\n/);
    expect(html).toContain(EMPTY_BLOCK);
    expect(html.indexOf(EMPTY_BLOCK)).toBeLessThan(html.indexOf('The first paragraph.'));
    expect(blocks(html)).toBe(1);
  });

  test('frontmatter other than the layout does not change that', () => {
    const html = render('---\ntitle: "A new page"\noutline: false\n---\n\n# A new page\n\nText.\n');
    expect(html).toMatch(/<\/h1>\n<div class="type-header">\n/);
    expect(blocks(html)).toBe(1);
  });

  test('the homepage gets no row', () => {
    const html = render('---\nlayout: home\n---\n\n# AWS Cloud Development Kit\n\nText.\n');
    expect(html).toContain('</h1>');
    expect(blocks(html)).toBe(0);
    expect(html).not.toContain('type-action-copy');
  });

  test('a page in a layout other than doc gets no row, since nothing there would fill it', () => {
    for (const layout of ['page', 'false']) {
      const html = render(`---\nlayout: ${layout}\n---\n\n# A Bare Page\n\nText.\n`);
      expect(html).toContain('</h1>');
      expect(blocks(html)).toBe(0);
    }
    // The doc layout named outright is the default.
    expect(blocks(render('---\nlayout: doc\n---\n\n# A Doc Page\n\nText.\n'))).toBe(1);
  });

  test('a type page keeps the row docgen wrote, with its chips, and gets no second one', () => {
    const source = renderTypeHeader({ name: 'Bucket', kind: { text: 'Class' }, stability: 'stable' }).join('\n');
    const html = render(`---\ntitle: "Bucket"\n---\n\n${source}\n\nA summary.\n`);
    expect(blocks(html)).toBe(1);
    expect(html.split('type-action-copy').length - 1).toBe(1);
    expect(html).toContain('<span class="type-chip type-chip-kind">Class</span>');
    expect(html).not.toContain(EMPTY_ROW);
  });

  test('an overview keeps the row docgen wrote', () => {
    const header = renderOverviewHeader({ kind: 'Package', stability: 'stable' }).join('\n');
    const html = render(`---\noutline: false\n---\n\n# aws-cdk-lib\n\n${header}\n\nText.\n`);
    expect(blocks(html)).toBe(1);
    expect(html).toContain('<span class="type-chip type-chip-kind">Package</span>');
  });

  test('only the page title counts: a later top-level heading gets no row', () => {
    const html = render('# First\n\nText.\n\n# Second\n\nMore.\n');
    expect(blocks(html)).toBe(1);
    expect(html.indexOf(EMPTY_BLOCK)).toBeLessThan(html.indexOf('Second'));
  });

  test('an inline parse gets no row, so a frontmatter title is still read back as its text', () => {
    // VitePress infers the page title from `parseInline(frontmatter.title)[0]`.
    const tokens = md.parseInline('Queue', {});
    expect(tokens.map((token) => token.type)).toEqual(['inline']);
    expect(tokens[0].content).toBe('Queue');
    expect(md.renderInline('A `Queue` title', {})).not.toContain('type-header');
  });

  test('a page without a title gets the row at its top', () => {
    const html = render('Just a paragraph.\n\n## A section\n');
    expect(html.startsWith(EMPTY_BLOCK)).toBe(true);
    expect(blocks(html)).toBe(1);
  });
});
