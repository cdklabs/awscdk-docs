import { expect, test, type Page } from '@playwright/test';
import { apiSidebarAssetPath, QUEUE_PAGE } from './fixture.js';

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
// A module row by its id without the package prefix (`aws_sns`, `interfaces.aws_sns`). The row's element id holds
// that whole id, which tells the `aws_sns` row under the `interfaces` group from the `aws_sns` row beside it.
const moduleRow = (page: Page, name: string, id = 'aws-cdk-lib') =>
  list(page).locator(`[id="api-sidebar-module-${id}-${name}"]`);
const moduleItem = (page: Page, name: string, id = 'aws-cdk-lib') => moduleRow(page, name, id).locator('xpath=..');
// A module with a dot in its id is a row under the group of its first segment: open that group, so the row is there.
const openGroupOf = async (page: Page, name: string, id = 'aws-cdk-lib') => {
  const group = moduleRow(page, name.slice(0, name.indexOf('.')), id);
  await group.scrollIntoViewIfNeeded();
  if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click();
  await expect(moduleRow(page, name, id)).toBeVisible();
};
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
        await openGroupOf(page, 'interfaces.aws_sns');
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
        const { pad, ...type } = await styleOf(overview);
        const { pad: referencePad, ...referenceType } = await styleOf(reference);
        expect(type).toEqual(referenceType);
        // Each Overview is indented one step past its own module row; this module's row sits one level deeper.
        const padOf = (el: ReturnType<Page['locator']>) => el.evaluate((node) => parseFloat(getComputedStyle(node).paddingLeft));
        const step = parseFloat(referencePad) - (await padOf(moduleRow(page, 'aws_sns')));
        expect(step).toBeGreaterThan(0);
        expect(parseFloat(pad) - (await padOf(row))).toBeCloseTo(step, 0);
        expect(await padOf(row)).toBeGreaterThan(await padOf(moduleRow(page, 'aws_sns')));

        await overview.click();
        await expect(page).toHaveURL(INTERFACES_OVERVIEW);
        await expect(page.locator('h1')).toContainText('aws-cdk-lib.interfaces.aws_sns');
        // On its page the row is the current one, inside its open module.
        await openDrawer(page);
        const current = overviewOf(moduleItem(page, 'interfaces.aws_sns'));
        await expect(current).toHaveAttribute('aria-current', 'page');
        await expect(moduleRow(page, 'interfaces.aws_sns')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('.ExplorerRail .explorer-rail-locate')).not.toHaveAttribute('aria-disabled');
      });

      test('a mixins module opens to its Overview row, which leads to its page', async ({ page }) => {
        await openPackages(page);
        const item = moduleItem(page, 'aws_lambda.mixins');
        const row = moduleRow(page, 'aws_lambda.mixins');
        await openGroupOf(page, 'aws_lambda.mixins');
        await row.scrollIntoViewIfNeeded();
        await row.click();
        const overview = overviewOf(item);
        await expect(overview).toBeVisible();
        await overview.click();
        await expect(page).toHaveURL(MIXINS_OVERVIEW);
        await expect(page.locator('h1')).toContainText('aws-cdk-lib.aws_lambda.mixins');
      });

      test('a module with a dot in its id is a row under its first segment', async ({ page }) => {
        await openPackages(page);
        // No row of the package is named with a dot while every group is closed.
        const rowNames = await pkg(page, 'aws-cdk-lib').locator('.api-sidebar-group .api-sidebar-text').allTextContents();
        expect(rowNames.length).toBeGreaterThan(300);
        expect(rowNames.filter((name) => name.includes('.'))).toEqual([]);

        // `interfaces` is a group: closed, it counts the rows of every module under it.
        const group = moduleRow(page, 'interfaces');
        await group.scrollIntoViewIfNeeded();
        await expect(group).toHaveAttribute('aria-expanded', 'false');
        const groupCount = await countOf(group);
        await group.click();
        const child = moduleRow(page, 'interfaces.aws_sns');
        await expect(child).toBeVisible();
        await expect(child.locator('.api-sidebar-text')).toHaveText(/^aws_sns,?$/);
        await expect(child).toHaveAttribute('aria-expanded', 'false');
        expect(groupCount).toBeGreaterThan(await countOf(child));
        // The rows under it are a Modules part of the group, in id order.
        const part = moduleItem(page, 'interfaces').locator(':scope > .api-sidebar-list > .api-sidebar-part[data-part="Modules"]');
        const underRows = part.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group');
        const under = (await underRows.locator('.api-sidebar-text').allTextContents()).map((text) => text.replace(/,$/, ''));
        expect(under.length).toBeGreaterThan(100);
        expect(under).toEqual([...under].sort());
        expect(await countOf(part.locator('.api-sidebar-part-title'))).toBe(under.length);
        // The `aws_sns` row beside the group is another row, with its own element.
        await expect(moduleRow(page, 'aws_sns')).toHaveCount(1);
        await expect(page.locator('[id="api-sidebar-module-aws-cdk-lib-aws_sns"]')).toHaveCount(1);

        // Open, the group row pins under the package heading; a row under it does not.
        await child.click();
        await expect(overviewOf(moduleItem(page, 'interfaces.aws_sns'))).toBeVisible();
        expect(await group.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
        expect(await child.evaluate((el) => getComputedStyle(el).position)).toBe('static');

        // A group that is a module too lists its own rows first, then the modules under it.
        const lambda = moduleRow(page, 'aws_lambda');
        await lambda.scrollIntoViewIfNeeded();
        await lambda.click();
        const lambdaRows = rowsOf(moduleItem(page, 'aws_lambda'));
        await expect(lambdaRows.first().getByRole('link', { name: 'Overview', exact: true })).toBeVisible();
        await expect(lambdaRows.last()).toHaveAttribute('data-part', 'Modules');
        await expect(moduleRow(page, 'aws_lambda.mixins').locator('.api-sidebar-text')).toHaveText(/^mixins,?$/);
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
        await expect(page.locator('.ExplorerRail .explorer-rail-locate')).not.toHaveAttribute('aria-disabled');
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

        await page.locator('.ExplorerRail .explorer-rail-locate').click();
        await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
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
    await openGroupOf(page, 'interfaces.aws_sns');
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
    await openGroupOf(page, 'interfaces.aws_sns');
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

    // The row reads only `aws_sns`, as the row beside the group does: the retry names the group row, then its own.
    await expect(retry).toHaveAccessibleDescription(/^interfaces, \d+ types aws_sns, \d+ types$/);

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

// `aws_lambda` is a module and a group: its own rows come with its chunk, and its mixins module is there from the
// skeleton. Until the chunk is here it lists only the `Modules` part, so its line comes first.
for (const width of [1280, 375]) {
  test.describe(`Packages view group row while its own chunk loads (${width}px)`, () => {
    test.use({ viewport: { width, height: 900 } });
    const LAMBDA_CHUNK = /\/api-sidebar\/chunks\/lambda\.[0-9a-f]{8}\.js$/;

    const openPackages = async (page: Page) => {
      const stored = { ...SHOW_EVERY_ROW, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' };
      await page.addInitScript((entries) => {
        for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
      }, stored);
      await page.goto(QUEUE_PAGE);
      await dismissConsent(page);
      // Below 960px the list is in the drawer.
      if (width < 960) await page.locator('.VPLocalNav button.menu').click();
      await expect(list(page)).toBeVisible();
    };
    const modulesPartOf = (item: ReturnType<Page['locator']>) =>
      item.locator(':scope > .api-sidebar-list > .api-sidebar-part[data-part="Modules"]');

    test('the loading line sits above the modules under the group, and a focused module keeps its place', async ({ page }) => {
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(LAMBDA_CHUNK, async (route) => {
        await gate;
        await route.continue();
      });
      await openPackages(page);

      const item = moduleItem(page, 'aws_lambda');
      const row = moduleRow(page, 'aws_lambda');
      await row.scrollIntoViewIfNeeded();
      await row.click();
      const line = item.locator(':scope > .api-sidebar-status');
      const mixins = moduleRow(page, 'aws_lambda.mixins');
      await expect(line).toHaveText('Loading…');
      await expect(mixins).toBeVisible();
      // The row's own rows will land where the line is, so the line comes before the modules under the row.
      const lineBox = (await line.boundingBox())!;
      expect(lineBox.y + lineBox.height).toBeLessThanOrEqual((await modulesPartOf(item).boundingBox())!.y + 1);
      await mixins.focus();
      const before = (await mixins.boundingBox())!.y;

      release();
      await expect(rowsOf(item).first().getByRole('link', { name: 'Overview', exact: true })).toBeVisible();
      await expect(line).toHaveCount(0);
      await expect(rowsOf(item).last()).toHaveAttribute('data-part', 'Modules');
      // The own rows were inserted above the focused module; the sidebar scrolled by their height.
      await expect(mixins).toBeFocused();
      await expect.poll(async () => Math.abs((await mixins.boundingBox())!.y - before)).toBeLessThan(1);
    });

    test('a group row whose Overview comes from the skeleton keeps it above the line, and its modules below', async ({ page }) => {
      // The build's `aws_lambda` gets its Overview from its chunk. Served with its flag set, it is a group row
      // whose Overview is there before the chunk: the row's own rows and the modules under it are two lists, and
      // the line sits between them.
      const skeletonPath = apiSidebarAssetPath('sidebar');
      await page.route(
        (url) => url.pathname.endsWith(skeletonPath),
        async (route) => {
          const response = await route.fetch();
          const tree = (await response.json()) as { items?: { modules?: string[]; moduleOverviews?: string }[] }[];
          for (const section of tree.flatMap((root) => root.items ?? [])) {
            const index = (section.modules ?? []).indexOf('aws-cdk-lib.aws_lambda');
            if (index === -1) continue;
            const flags = (section.moduleOverviews ?? '0'.repeat(section.modules!.length)).split('');
            flags[index] = '1';
            section.moduleOverviews = flags.join('');
          }
          await route.fulfill({ response, json: tree });
        },
      );
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(LAMBDA_CHUNK, async (route) => {
        await gate;
        await route.continue();
      });
      await openPackages(page);

      const item = moduleItem(page, 'aws_lambda');
      const row = moduleRow(page, 'aws_lambda');
      await row.scrollIntoViewIfNeeded();
      await row.click();
      const overview = rowsOf(item).first().getByRole('link', { name: 'Overview', exact: true });
      const line = item.locator(':scope > .api-sidebar-status');
      const mixins = moduleRow(page, 'aws_lambda.mixins');
      await expect(overview).toBeVisible();
      await expect(line).toHaveText('Loading…');
      await expect(mixins).toBeVisible();
      // In order: the Overview, the line, the modules under the row.
      const overviewBox = (await overview.boundingBox())!;
      const lineBox = (await line.boundingBox())!;
      expect(overviewBox.y + overviewBox.height).toBeLessThanOrEqual(lineBox.y + 1);
      expect(lineBox.y + lineBox.height).toBeLessThanOrEqual((await modulesPartOf(item).boundingBox())!.y + 1);
      await mixins.focus();
      const before = (await mixins.boundingBox())!.y;

      release();
      await expect(rowsOf(item).nth(1).locator('.api-sidebar-part-title')).toContainText('Constructs');
      await expect(line).toHaveCount(0);
      await expect(rowsOf(item).first().getByRole('link', { name: 'Overview', exact: true })).toHaveCount(1);
      await expect(rowsOf(item).last()).toHaveAttribute('data-part', 'Modules');
      // The rows of the chunk were inserted above the focused module; the sidebar scrolled by their height.
      await expect(mixins).toBeFocused();
      await expect.poll(async () => Math.abs((await mixins.boundingBox())!.y - before)).toBeLessThan(1);
    });

    test('when the chunk fails, the failure line and its retry sit above the modules under the group', async ({ page }) => {
      let failing = true;
      await page.route(LAMBDA_CHUNK, (route) => (failing ? route.abort() : route.continue()));
      await openPackages(page);

      const item = moduleItem(page, 'aws_lambda');
      const row = moduleRow(page, 'aws_lambda');
      await row.scrollIntoViewIfNeeded();
      await row.click();
      const line = item.locator(':scope > .api-sidebar-status');
      const retry = line.getByRole('button', { name: 'Try again' });
      const mixins = moduleRow(page, 'aws_lambda.mixins');
      await expect(line).toContainText('Could not load this list.');
      await expect(mixins).toBeVisible();
      // A row of the list itself: its retry is described by its own row alone.
      await expect(retry).toHaveAccessibleDescription(/^aws_lambda, \d+ types$/);
      const lineBox = (await line.boundingBox())!;
      expect(lineBox.y + lineBox.height).toBeLessThanOrEqual((await modulesPartOf(item).boundingBox())!.y + 1);

      // The keyboard reaches them in the order they are shown: the row, its retry, the Modules heading, then the
      // module under it.
      await row.focus();
      await page.keyboard.press('Tab');
      await expect(retry).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(modulesPartOf(item).locator('.api-sidebar-part-title > button')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(mixins).toBeFocused();

      // The retry leaves with its line, so focus goes to the row's own button, and the own rows come first.
      failing = false;
      await retry.click();
      await expect(row).toBeFocused();
      await expect(rowsOf(item).first().getByRole('link', { name: 'Overview', exact: true })).toBeVisible();
      await expect(retry).toHaveCount(0);
      await expect(rowsOf(item).last()).toHaveAttribute('data-part', 'Modules');
    });
  });
}
