import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEPRECATED_TYPE_PAGE } from './fixture.js';

// Links and code in note and info callouts, and links in a type's deprecation note, sit on a tint where the
// stock brand-1 link color is under 4.5:1, so they take brand-2. Measured on the rendered page in both modes.
const CORE_OVERVIEW = '/v2/docs/aws-cdk-lib-readme.html';
const CONSTRUCTS_OVERVIEW = '/v2/docs/constructs-readme.html';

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

async function expectBrand2(target: Locator, label: string): Promise<void> {
  const brand2 = await variableColor(target, '--vp-c-brand-2');
  expect(brand2, 'brand-2 and brand-1 differ, so the check can fail').not.toBe(
    await variableColor(target, '--vp-c-brand-1'),
  );
  expect(await target.evaluate((el) => getComputedStyle(el).color), label).toBe(brand2);
}

async function open(page: Page, path: string, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((t) => localStorage.setItem('vitepress-theme-appearance', t), theme);
  await page.goto(path);
  if (theme === 'dark') await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  else await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`brand-2 links on tinted blocks (${theme})`, () => {
    test('a link in a note callout', async ({ page }) => {
      await open(page, CORE_OVERVIEW, theme);
      await expectBrand2(page.locator('.vp-doc .custom-block.note a[href^="http"]').first(), 'note callout link');
    });

    test('code in an info callout', async ({ page }) => {
      await open(page, CONSTRUCTS_OVERVIEW, theme);
      await expectBrand2(page.locator('.vp-doc .custom-block.info p code').first(), 'info callout code');
    });

    test('a link in a deprecation note', async ({ page }) => {
      await open(page, DEPRECATED_TYPE_PAGE, theme);
      // No fixture reason carries a link, so one is added to the rendered note, as a reason with a URL renders.
      await page.locator('.vp-doc .type-deprecated-note p').first().evaluate((p) => {
        const a = document.createElement('a');
        a.href = 'https://example.com/';
        a.textContent = 'migration guide';
        p.append(a);
      });
      await expectBrand2(page.locator('.vp-doc .type-deprecated-note a'), 'deprecation note link');
    });
  });
}
