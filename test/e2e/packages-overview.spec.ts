import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

// Every overview page has a row in the Explorer's Packages view. The fixture keeps three pages that no other view
// lists: the overview of an `interfaces` module, of a mixins module, and of a package with no type at all.
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const SHOW_EVERY_ROW = {
  'cdk-docs-explorer-filter-settings': JSON.stringify({
    constructs: 'all',
    deprecated: true,
    experimental: true,
    helperTypes: true,
  }),
};
const INTERFACES_OVERVIEW = '/v2/docs/aws-cdk-lib.interfaces.aws_sns-readme.html';
const MIXINS_OVERVIEW = '/v2/docs/aws-cdk-lib.aws_lambda.mixins-readme.html';
const FACADE_OVERVIEW = '/v2/docs/@aws-cdk_metrics-facade-alpha-readme.html';
const FACADE = '@aws-cdk/metrics-facade-alpha';

async function dismissConsent(page: Page) {
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const list = (page: Page) => page.getByRole('navigation', { name: 'Packages', exact: true });
const pkg = (page: Page, id: string) => list(page).locator(`.api-sidebar-package[data-package="${id}"]`);
const named = (name: string) => new RegExp(`^${name.replace(/\./g, '\\.')}, `);
const moduleItem = (page: Page, name: string, id = 'aws-cdk-lib') =>
  pkg(page, id)
    .locator('.api-sidebar-item[data-package-module]')
    .filter({ has: page.getByRole('button', { name: named(name) }) });
const moduleRow = (page: Page, name: string, id = 'aws-cdk-lib') => moduleItem(page, name, id).getByRole('button', { name: named(name) });
const rowsOf = (item: ReturnType<Page['locator']>) => item.locator(':scope > .api-sidebar-list > .api-sidebar-item');
const overviewOf = (item: ReturnType<Page['locator']>) => rowsOf(item).first().getByRole('link', { name: 'Overview', exact: true });
const countOf = async (row: ReturnType<Page['locator']>) =>
  Number.parseInt((await row.locator('.api-sidebar-count').first().textContent()) ?? '', 10);

for (const theme of ['light', 'dark'] as const) {
  for (const width of [1280, 375]) {
    test.describe(`Packages view overview rows (${theme}, ${width}px)`, () => {
      test.use({ viewport: { width, height: 900 } });

      const openPackages = async (page: Page, path = QUEUE_PAGE) => {
        const stored = { ...SHOW_EVERY_ROW, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages', 'vitepress-theme-appearance': theme };
        await page.addInitScript((entries) => {
          for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
        }, stored);
        await page.goto(path);
        await dismissConsent(page);
        await openDrawer(page);
      };
      // Below 960px the list is in the drawer, which closes on every navigation.
      const openDrawer = async (page: Page) => {
        if (width < 960) await page.locator('.VPLocalNav button.menu').click();
        await expect(list(page)).toBeVisible();
      };

      test('an interfaces module opens to its Overview row, which leads to its page', async ({ page }) => {
        await openPackages(page);
        const item = moduleItem(page, 'interfaces.aws_sns');
        const row = moduleRow(page, 'interfaces.aws_sns');
        await row.scrollIntoViewIfNeeded();
        await expect(row).toHaveAttribute('aria-expanded', 'false');
        const closedCount = await countOf(row);
        expect(closedCount).toBeGreaterThan(0);

        await row.click();
        await expect(row).toHaveAttribute('aria-expanded', 'true');
        // Overview first, then the module's types; the count is still the type rows alone.
        const overview = overviewOf(item);
        await expect(overview).toBeVisible();
        await expect(rowsOf(item).nth(1).locator('.api-sidebar-part-title')).toContainText('Types');
        await expect(item.getByRole('link', { name: 'Overview', exact: true })).toHaveCount(1);
        expect(await countOf(row)).toBe(closedCount);

        // The row is the Overview row every module has: the same type and indentation as the one a chunk carries.
        const sns = moduleItem(page, 'aws_sns');
        await moduleRow(page, 'aws_sns').click();
        const reference = overviewOf(sns);
        await expect(reference).toBeVisible();
        const styleOf = (link: ReturnType<Page['locator']>) =>
          link.evaluate((el) => {
            const style = getComputedStyle(el);
            const { height } = el.getBoundingClientRect();
            return { size: style.fontSize, color: style.color, weight: style.fontWeight, pad: style.paddingLeft, height };
          });
        expect(await styleOf(overview)).toEqual(await styleOf(reference));
        expect((await overview.boundingBox())!.x).toBeCloseTo((await reference.boundingBox())!.x, 0);

        await overview.click();
        await expect(page).toHaveURL(INTERFACES_OVERVIEW);
        await expect(page.locator('h1')).toContainText('aws-cdk-lib.interfaces.aws_sns');
        // On its page the row is the current one, inside its open module.
        await openDrawer(page);
        const current = overviewOf(moduleItem(page, 'interfaces.aws_sns'));
        await expect(current).toHaveAttribute('aria-current', 'page');
        await expect(moduleRow(page, 'interfaces.aws_sns')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('button.sidebar-jump-current')).not.toHaveAttribute('aria-disabled');
      });

      test('a mixins module opens to its Overview row, which leads to its page', async ({ page }) => {
        await openPackages(page);
        const item = moduleItem(page, 'aws_lambda.mixins');
        const row = moduleRow(page, 'aws_lambda.mixins');
        await row.scrollIntoViewIfNeeded();
        await row.click();
        const overview = overviewOf(item);
        await expect(overview).toBeVisible();
        await overview.click();
        await expect(page).toHaveURL(MIXINS_OVERVIEW);
        await expect(page.locator('h1')).toContainText('aws-cdk-lib.aws_lambda.mixins');
      });

      test('the package with no type is a heading with a count of 0 over one Overview row', async ({ page }) => {
        await openPackages(page);
        const facade = pkg(page, FACADE);
        await facade.scrollIntoViewIfNeeded();
        await expect(list(page).getByRole('heading', { level: 2, name: `${FACADE}, 0 types` })).toBeVisible();
        // One row, there from the start: no loading line, no Modules part.
        const rows = facade.locator(':scope > .api-sidebar-list > .api-sidebar-item');
        await expect(rows).toHaveCount(1);
        await expect(facade.locator('.api-sidebar-status')).toHaveCount(0);
        const overview = rows.first().getByRole('link', { name: 'Overview', exact: true });
        await expect(overview).toBeVisible();

        await overview.click();
        await expect(page).toHaveURL(FACADE_OVERVIEW);
        await expect(page.locator('h1')).toContainText('Metrics Facade');
        await openDrawer(page);
        const current = pkg(page, FACADE).getByRole('link', { name: 'Overview', exact: true });
        await expect(current).toHaveAttribute('aria-current', 'page');
        await expect(page.locator('button.sidebar-jump-current')).not.toHaveAttribute('aria-disabled');
      });

      test('Locate current page in the Services view goes to the Overview row in Packages', async ({ page }) => {
        // The Services view has no row for the overview of an interfaces module, so Locate looks in Packages.
        const stored = { ...SHOW_EVERY_ROW, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services', 'vitepress-theme-appearance': theme };
        await page.addInitScript((entries) => {
          for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
        }, stored);
        await page.goto(INTERFACES_OVERVIEW);
        await dismissConsent(page);
        if (width < 960) await page.locator('.VPLocalNav button.menu').click();
        await expect(page.getByRole('navigation', { name: 'Services', exact: true })).toBeVisible();

        await page.locator('button.sidebar-jump-current').click();
        await expect(page.locator('.sidebar-jump-current-live')).toHaveText('Shown in Packages');
        await expect(list(page)).toBeVisible();
        const current = overviewOf(moduleItem(page, 'interfaces.aws_sns'));
        await expect(current).toHaveAttribute('aria-current', 'page');
        await expect(current).toBeFocused();
        await expect(moduleRow(page, 'interfaces.aws_sns')).toHaveAttribute('aria-expanded', 'true');
      });

      test('a package whose types sit in its modules lists Overview above Modules', async ({ page }) => {
        await openPackages(page);
        const preview = pkg(page, '@aws-cdk/mixins-preview');
        await preview.scrollIntoViewIfNeeded();
        const rows = preview.locator(':scope > .api-sidebar-list > .api-sidebar-item');
        await expect(rows.first().getByRole('link', { name: 'Overview', exact: true })).toHaveAttribute(
          'href',
          '/v2/docs/@aws-cdk_mixins-preview-readme.html',
        );
        await expect(rows.nth(1)).toHaveAttribute('data-part', 'Modules');
      });
    });
  }
}

test.describe('Packages view overview rows while a chunk loads', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the Overview row shows at once and keeps its place when the other rows land', async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, async (route) => {
      await gate;
      await route.continue();
    });
    const stored = { ...SHOW_EVERY_ROW, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' };
    await page.addInitScript((entries) => {
      for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
    }, stored);
    await page.goto(QUEUE_PAGE);
    await dismissConsent(page);

    const item = moduleItem(page, 'interfaces.aws_sns');
    const row = moduleRow(page, 'interfaces.aws_sns');
    await row.scrollIntoViewIfNeeded();
    await row.click();
    const overview = overviewOf(item);
    const line = item.locator(':scope > .api-sidebar-status');
    await expect(overview).toBeVisible();
    await expect(line).toHaveText('Loading…');
    await expect(rowsOf(item)).toHaveCount(1);
    // The loading line follows the row it has, so the row does not move when the line goes.
    const before = (await overview.boundingBox())!;
    expect((await line.boundingBox())!.y).toBeGreaterThanOrEqual(before.y + before.height - 1);
    await overview.focus();

    release();
    await expect(rowsOf(item).nth(1).locator('.api-sidebar-part-title')).toContainText('Types');
    await expect(line).toHaveCount(0);
    const after = (await overview.boundingBox())!;
    expect(after.y).toBeCloseTo(before.y, 0);
    await expect(overview).toBeFocused();
  });

  test('when the chunk fails, the Overview row stays and the retry follows it', async ({ page }) => {
    let failing = true;
    await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, (route) => (failing ? route.abort() : route.continue()));
    const stored = { ...SHOW_EVERY_ROW, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' };
    await page.addInitScript((entries) => {
      for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
    }, stored);
    await page.goto(QUEUE_PAGE);
    await dismissConsent(page);

    const item = moduleItem(page, 'interfaces.aws_sns');
    const row = moduleRow(page, 'interfaces.aws_sns');
    await row.scrollIntoViewIfNeeded();
    await row.click();
    const overview = overviewOf(item);
    const line = item.locator(':scope > .api-sidebar-status');
    const retry = line.getByRole('button', { name: 'Try again' });
    await expect(overview).toBeVisible();
    await expect(line).toContainText('Could not load this list.');
    await expect(rowsOf(item)).toHaveCount(1);
    const before = (await overview.boundingBox())!;
    expect((await line.boundingBox())!.y).toBeGreaterThanOrEqual(before.y + before.height - 1);

    // The keyboard reaches them in the order they are shown: the row, its Overview, then the retry.
    await row.focus();
    await page.keyboard.press('Tab');
    await expect(overview).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(retry).toBeFocused();

    // The retry leaves with its line, so focus goes to the row's own button; the Overview has not moved.
    failing = false;
    await retry.click();
    await expect(row).toBeFocused();
    await expect(rowsOf(item).nth(1).locator('.api-sidebar-part-title')).toContainText('Types');
    await expect(retry).toHaveCount(0);
    expect((await overview.boundingBox())!.y).toBeCloseTo(before.y, 0);
  });
});
