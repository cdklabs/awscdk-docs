import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { CONSTRUCTS_OVERVIEW_PAGE, CORE_OVERVIEW_PAGE, DEPRECATED_TYPE_PAGE } from './fixture.js';

// Links and code in note and info callouts, and links in a type's deprecation note, sit on a tint where the
// stock brand-1 link color is under 4.5:1, so they take brand-2. Measured on the rendered page in both modes.

/** The computed color a probe element gets from a theme variable, in the same place as the target. */
async function variableColor(target: Locator, variable: string): Promise<string> {
  return target.evaluate((el, name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    el.parentElement!.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, variable);
}

async function expectBrand2(page: Page, selector: string, label: string): Promise<void> {
  const target = page.locator(selector).first();
  const brand2 = await variableColor(target, '--vp-c-brand-2');
  expect(brand2, 'brand-2 and brand-1 differ, so the check can fail').not.toBe(
    await variableColor(target, '--vp-c-brand-1'),
  );
  expect(await target.evaluate((el) => getComputedStyle(el).color), label).toBe(brand2);
}

/** One axe pass for all targets: the first contrast pass on a large page styles every node and takes ~20 s. */
async function expectContrast(page: Page, selectors: string[], label: string): Promise<void> {
  const axe = new AxeBuilder({ page }).withRules(['color-contrast']);
  for (const selector of selectors) axe.include(selector);
  const results = await axe.analyze();
  expect(results.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), `${label} contrast`).toEqual([]);
}

async function open(page: Page, baseURL: string, path: string, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((t) => localStorage.setItem('vitepress-theme-appearance', t), theme);
  // README badges come from third-party hosts that can hold the load event past the test timeout.
  const origin = new URL(baseURL).origin;
  await page.route((url) => url.origin !== origin, (route) => route.abort());
  await page.goto(path);
  if (theme === 'dark') await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  else await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
}

/** Adds a link to the first paragraph in a block, as a Markdown link in that block renders. */
async function addLink(page: Page, paragraph: string): Promise<void> {
  await page.locator(paragraph).first().evaluate((p) => {
    const a = document.createElement('a');
    a.href = 'https://example.com/';
    a.textContent = 'migration guide';
    a.className = 'added-link';
    p.append(a);
  });
}

// No fixture info callout or deprecation reason carries a link, so those blocks get one added to the rendered page.
const BLOCKS = [
  {
    name: 'a note callout',
    path: CORE_OVERVIEW_PAGE,
    cases: [
      { name: 'a link in a note callout', selector: '.vp-doc .custom-block.note a[href^="http"]' },
      { name: 'code in a note callout', selector: '.vp-doc .custom-block.note p code' },
    ],
  },
  {
    name: 'an info callout',
    path: CONSTRUCTS_OVERVIEW_PAGE,
    paragraph: '.vp-doc .custom-block.info p:not(.custom-block-title)',
    cases: [
      { name: 'a link in an info callout', selector: '.vp-doc .custom-block.info a.added-link' },
      { name: 'code in an info callout', selector: '.vp-doc .custom-block.info p code' },
    ],
  },
  {
    name: 'a deprecation note',
    path: DEPRECATED_TYPE_PAGE,
    paragraph: '.vp-doc .type-deprecated-note p',
    cases: [{ name: 'a link in a deprecation note', selector: '.vp-doc .type-deprecated-note a.added-link' }],
  },
];

for (const theme of ['light', 'dark'] as const) {
  test.describe(`brand-2 links on tinted blocks (${theme})`, () => {
    // The overview pages carry ~30k nodes; their contrast pass alone is close to the 30 s default.
    test.describe.configure({ timeout: 90_000 });

    for (const { name, path, paragraph, cases } of BLOCKS) {
      test(name, async ({ page, baseURL }) => {
        await open(page, baseURL!, path, theme);
        if (paragraph) await addLink(page, paragraph);
        for (const { name: label, selector } of cases) await expectBrand2(page, selector, label);
        await expectContrast(page, cases.map((c) => c.selector), name);
      });
    }
  });
}
