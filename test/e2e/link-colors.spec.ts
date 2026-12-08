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
  const results = await new AxeBuilder({ page }).include(selector).withRules(['color-contrast']).analyze();
  expect(results.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))), `${label} contrast`).toEqual([]);
}

async function open(page: Page, path: string, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((t) => localStorage.setItem('vitepress-theme-appearance', t), theme);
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

// No fixture info callout or deprecation reason carries a link, so those cases add one to the rendered block.
const CASES = [
  { name: 'a link in a note callout', path: CORE_OVERVIEW_PAGE, selector: '.vp-doc .custom-block.note a[href^="http"]' },
  { name: 'code in a note callout', path: CORE_OVERVIEW_PAGE, selector: '.vp-doc .custom-block.note p code' },
  {
    name: 'a link in an info callout',
    path: CONSTRUCTS_OVERVIEW_PAGE,
    selector: '.vp-doc .custom-block.info a.added-link',
    paragraph: '.vp-doc .custom-block.info p:not(.custom-block-title)',
  },
  { name: 'code in an info callout', path: CONSTRUCTS_OVERVIEW_PAGE, selector: '.vp-doc .custom-block.info p code' },
  {
    name: 'a link in a deprecation note',
    path: DEPRECATED_TYPE_PAGE,
    selector: '.vp-doc .type-deprecated-note a.added-link',
    paragraph: '.vp-doc .type-deprecated-note p',
  },
];

for (const theme of ['light', 'dark'] as const) {
  test.describe(`brand-2 links on tinted blocks (${theme})`, () => {
    for (const { name, path, selector, paragraph } of CASES) {
      test(name, async ({ page }) => {
        await open(page, path, theme);
        if (paragraph) await addLink(page, paragraph);
        await expectBrand2(page, selector, name);
      });
    }
  });
}
