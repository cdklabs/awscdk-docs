import { expect, test, type Page } from '@playwright/test';
import { IQUEUE_PAGE, QUEUE_PAGE } from './fixture.js';

// The `## Import` section of a type page: one code block with the type's import line, after the Example block and
// before the next section, following the language picker like the Example block.

function navSlider(page: Page) {
  return page.getByRole('radiogroup', { name: 'Select programming language' });
}

/** The Import block's language group: the variant group in the search-ignored block after the `Import` heading. */
function importGroup(page: Page) {
  return page.locator('h2#import + [data-pagefind-ignore] .lang-tabs');
}

/** Document order of the given h2 ids. */
async function h2Order(page: Page, ids: readonly string[]): Promise<string[]> {
  return page.locator('.vp-doc h2[id]').evaluateAll(
    (els, wanted) => els.map((el) => el.id).filter((id) => wanted.includes(id)),
    [...ids],
  );
}

test.describe('Import section (generated page)', () => {
  test('sits between Example and Initializer and is listed in On this page', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    await expect(page.locator('h2#import')).toHaveText(/Import/);
    expect(await h2Order(page, ['example', 'import', 'initializer'])).toEqual(['example', 'import', 'initializer']);

    const outline = page.locator('.VPDocAsideOutline a.outline-link');
    const hrefs = await outline.evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    const at = (href: string) => hrefs.indexOf(href);
    expect(at('#import')).toBeGreaterThan(at('#example'));
    expect(at('#initializer')).toBeGreaterThan(at('#import'));
  });

  test('a page without an Example starts with Import', async ({ page }) => {
    await page.goto(IQUEUE_PAGE);
    await expect(page.locator('h2#example')).toHaveCount(0);
    const ids = await page.locator('.vp-doc h2[id]').evaluateAll((els) => els.map((el) => el.id));
    expect(ids[0]).toBe('import');
  });

  test('the import line follows the language picker', async ({ page }) => {
    await page.goto(QUEUE_PAGE);
    const group = importGroup(page);
    const ts = group.locator('.lang-variant[data-lang="ts"] pre.shiki code');
    const python = group.locator('.lang-variant[data-lang="python"] pre.shiki code');
    await expect(ts).toHaveText("import { Queue } from 'aws-cdk-lib/aws-sqs';");
    await expect(python).toBeHidden();

    await navSlider(page).getByRole('radio', { name: 'Python' }).click();
    await expect(group).toHaveAttribute('data-active', 'python');
    await expect(python).toBeVisible();
    await expect(python).toHaveText('from aws_cdk.aws_sqs import Queue');
    await expect(ts).toBeHidden();

    await navSlider(page).getByRole('radio', { name: 'Go' }).click();
    const go = group.locator('.lang-variant[data-lang="go"] pre.shiki code');
    await expect(go).toBeVisible();
    await expect(go).toHaveText('import "github.com/aws/aws-cdk-go/awscdk/v2/awssqs"');
  });

  test('the copy button works on a non-canonical tab', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(QUEUE_PAGE);
    await navSlider(page).getByRole('radio', { name: 'Java' }).click();
    const block = importGroup(page).locator('.lang-variant[data-lang="java"] div[class*="language-"]');
    await expect(block).toBeVisible();
    const copy = block.locator('button.copy');
    await block.hover();
    await copy.click();
    await expect(copy).toHaveClass(/copied/);
    expect(await page.evaluate(() => navigator.clipboard.readText()))
      .toContain('import software.amazon.awscdk.services.sqs.Queue;');
  });

  test('a client-side visit renders the same blocks as the served page', async ({ page }) => {
    // The blocks reach Vue as v-html strings. A visit through the router renders them from the page's JS chunk, so
    // the code there must match the server-rendered HTML.
    const served = await (await page.request.get(QUEUE_PAGE)).text();
    await page.goto(IQUEUE_PAGE);
    // A marker on the window survives only a client-side visit, not a full page load.
    await page.evaluate(() => { (window as unknown as { clientVisit?: boolean }).clientVisit = true; });
    await page.locator('.vp-doc a[href$="/aws-cdk-lib.aws_sqs.Queue.html"]').first().click();
    await expect(page).toHaveURL(new RegExp(`${QUEUE_PAGE.replace(/\./g, '\\.')}$`));
    await expect(page.locator('h2#import')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { clientVisit?: boolean }).clientVisit)).toBe(true);
    await navSlider(page).getByRole('radio', { name: 'Python' }).click();
    await expect(importGroup(page)).toHaveAttribute('data-active', 'python');
    const variants = 'h2#import + [data-pagefind-ignore] .lang-variant';
    const live = await page.locator(variants).evaluateAll((els) => els.map((el) => el.innerHTML));
    const expected = await page.evaluate(
      ([html, selector]) => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll(selector)]
        .map((el) => el.innerHTML),
      [served, variants] as const,
    );
    expect(live).toHaveLength(5);
    expect(live).toEqual(expected);

    // The copy button of a client-rendered block works too.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const block = importGroup(page).locator('.lang-variant[data-lang="python"] div[class*="language-"]');
    await block.hover();
    await block.locator('button.copy').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('from aws_cdk.aws_sqs import Queue');
  });
});

test.describe('Import section on a phone', () => {
  test.use({ viewport: { width: 375, height: 720 } });

  test('a long line scrolls inside the block instead of wrapping', async ({ page }) => {
    await page.goto(`${QUEUE_PAGE}?lang=java`);
    const pre = importGroup(page).locator('.lang-variant[data-lang="java"] pre.shiki');
    await expect(pre).toBeVisible();
    await expect(pre.locator('code')).not.toHaveCSS('white-space', 'pre-wrap');
    // The line is wider than the block, and the block scrolls rather than widening the page.
    expect(await pre.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});
