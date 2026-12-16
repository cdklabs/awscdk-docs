import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE, TOPIC_PAGE } from './fixture.js';
import { relatedFileOf } from '../../src/related-rows.js';

/**
 * Every group heading of the Explorer lists folds like the fold rows next to it: a part (`Constructs`, `Types`), a
 * library heading of Framework and a package heading of Packages. Headings start open, and a fold is remembered.
 */
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';

async function open(page: Page, view: string, viewport = { width: 1280, height: 900 }) {
  await page.addInitScript(
    ([preview, viewKey, name]) => {
      // Seed only on the first load, so a reload keeps what the page stored.
      if (window.sessionStorage.getItem('seeded')) return;
      window.sessionStorage.setItem('seeded', '1');
      window.localStorage.setItem(preview, 'on');
      window.localStorage.setItem(viewKey, name);
    },
    [PREVIEW_KEY, VIEW_KEY, view] as const,
  );
  await page.setViewportSize(viewport);
  await page.goto(QUEUE_PAGE);
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const list = (page: Page) => page.locator('.api-sidebar');

/** Wait until the list's scroll to the current page's row has come to rest, so a later scroll is not overwritten. */
async function revealSettled(page: Page) {
  const sidebar = page.locator('.VPSidebar');
  let last = -1;
  await expect
    .poll(
      async () => {
        const top = await sidebar.evaluate((el) => el.scrollTop);
        const settled = top > 0 && top === last;
        last = top;
        return settled;
      },
      { intervals: [250] },
    )
    .toBe(true);
}

test('a part heading folds with the fold rows caret, and the fold is remembered on reload', async ({ page }) => {
  await open(page, 'services');
  const sqs = list(page)
    .locator('.api-sidebar-item')
    .filter({ has: page.getByRole('button', { name: /^SQS, / }) })
    .first();
  const types = sqs.locator('.api-sidebar-part[data-part="Constructs"]');
  const toggle = types.locator('.api-sidebar-part-title > button');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveAccessibleName(/^Constructs, \d+ constructs$/);
  await expect(toggle.locator('.api-sidebar-caret')).toHaveClass(/\bopen\b/);
  await expect(types.getByRole('list', { name: 'Constructs', exact: true })).toBeVisible();
  // The caret is the fold rows' 16px box, and the text starts 16px right of the heading's edge.
  // Its focus ring is inset, so a pinned row above it cannot paint over the top edge.
  await page.keyboard.press('Shift');
  await toggle.focus();
  expect(await toggle.evaluate((el) => getComputedStyle(el).outlineOffset)).toBe('-2px');
  await page.mouse.move(0, 0);
  // The open caret is turned 90deg, so its box is measured from its center.
  await expect(toggle.locator('.api-sidebar-caret')).toHaveCSS('width', '16px');
  const caret = (await toggle.locator('.api-sidebar-caret').boundingBox())!;
  const name = (await toggle.locator('.api-sidebar-part-name').boundingBox())!;
  expect(name.x - (caret.x + caret.width / 2)).toBeCloseTo(8, 0);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(types.getByRole('list', { name: 'Constructs', exact: true })).toHaveCount(0);
  // Its count stays.
  await expect(toggle).toHaveAccessibleName(/^Constructs, \d+ constructs$/);

  await page.reload();
  await page.locator('.copy-markdown[data-ready]').waitFor();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(types.getByRole('list', { name: 'Constructs', exact: true })).toBeVisible();
});

test('a library heading and a package heading fold their lists', async ({ page }) => {
  await open(page, 'framework');
  const lib = list(page).locator('.api-sidebar-library[data-library="constructs"]');
  const libToggle = lib.locator('.api-sidebar-library-title > button');
  await expect(libToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(lib.getByRole('list', { name: /Constructs library/ })).toBeVisible();
  // Scrolled into view under the header block, which paints over anything above it: the focus ring is inset.
  await page.keyboard.press('Shift');
  await libToggle.focus();
  expect(await libToggle.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  expect(await libToggle.evaluate((el) => getComputedStyle(el).outlineOffset)).toBe('-2px');
  await libToggle.click();
  await expect(libToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(lib.getByRole('list', { name: /Constructs library/ })).toHaveCount(0);

  await page.locator('nav[aria-label="Sidebar views"]').getByRole('button', { name: 'Packages' }).click();
  const pkg = list(page).locator('.api-sidebar-package[data-package="constructs"]');
  const pkgToggle = pkg.getByRole('heading', { level: 2 }).getByRole('button');
  await expect(pkgToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(pkg.locator(':scope > .api-sidebar-list')).toHaveCount(1);
  await pkgToggle.click();
  await expect(pkgToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(pkg.locator(':scope > .api-sidebar-list')).toHaveCount(0);
  // The heading stays a heading, so screen readers still move between packages by heading.
  await expect(pkg.getByRole('heading', { level: 2, name: /^constructs/ })).toBeVisible();
});

test('while filtering a heading fold lasts for the filter session only', async ({ page }) => {
  await open(page, 'packages');
  const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
  await filter.fill('construct');
  const pkg = list(page).locator('.api-sidebar-package[data-package="constructs"]');
  const toggle = pkg.getByRole('heading', { level: 2 }).getByRole('button');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await filter.fill('');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
});

test('Locate current page unfolds a folded heading around the page row', async ({ page }) => {
  await open(page, 'services');
  const sqs = list(page)
    .locator('.api-sidebar-item')
    .filter({ has: page.getByRole('button', { name: /^SQS, / }) })
    .first();
  const toggle = sqs.locator('.api-sidebar-part[data-part="Constructs"] .api-sidebar-part-title > button');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const row = list(page).getByRole('link', { name: 'Queue (L2 construct)' });
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: 'Locate current page' }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute('aria-current', 'page');
  // The unfold lasts for this session; the stored fold comes back on reload.
  await page.reload();
  await page.locator('.copy-markdown[data-ready]').waitFor();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('a folded Related heading stays folded on another page', async ({ page }) => {
  await open(page, 'related');
  const heading = list(page).locator('.api-sidebar-library-title > button');
  await expect(heading).toHaveAccessibleName(/^Related to Queue/);
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
  await heading.click();
  await expect(heading).toHaveAttribute('aria-expanded', 'false');
  await page.goto(TOPIC_PAGE);
  await page.locator('.copy-markdown[data-ready]').waitFor();
  await expect(heading).toHaveAccessibleName(/^Related to Topic/);
  await expect(heading).toHaveAttribute('aria-expanded', 'false');
});

test('folding a pinned package heading brings the heading back under the header', async ({ page }) => {
  await open(page, 'packages');
  const lib = list(page).locator('.api-sidebar-package[data-package="aws-cdk-lib"]');
  const title = lib.locator('.api-sidebar-package-title');
  // Scroll well into aws-cdk-lib's module rows, so its heading is pinned far below its own place.
  await page.locator('.VPSidebar').evaluate((el) => (el.scrollTop = 3000));
  const toggle = title.getByRole('button');
  // The package's top is above the viewport while its heading is pinned in it.
  expect((await lib.boundingBox())!.y).toBeLessThan(0);
  await expect(title).toBeInViewport();
  // The header block paints over anything above a pinned heading, so its focus ring is drawn inside the button.
  await page.keyboard.press('Shift');
  await toggle.focus();
  expect(await toggle.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  expect(await toggle.evaluate((el) => getComputedStyle(el).outlineOffset)).toBe('-2px');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(title).toBeInViewport();
  await expect(toggle).toBeInViewport();
});

test('on desktop a part or package fold button fills its 28px or 32px heading row', async ({ page }) => {
  await open(page, 'services');
  const sqs = list(page)
    .locator('.api-sidebar-item')
    .filter({ has: page.getByRole('button', { name: /^SQS, / }) })
    .first();
  const partTitle = sqs.locator('.api-sidebar-part[data-part="Constructs"] .api-sidebar-part-title');
  const partToggle = partTitle.getByRole('button');
  expect((await partTitle.boundingBox())!.height).toBe(28);
  expect((await partToggle.boundingBox())!.height).toBe(28);

  await page.locator('nav[aria-label="Sidebar views"]').getByRole('button', { name: 'Packages' }).click();
  const pkgTitle = list(page).locator('.api-sidebar-package[data-package="constructs"] .api-sidebar-package-title');
  await revealSettled(page);
  await pkgTitle.scrollIntoViewIfNeeded();
  const pkgToggle = pkgTitle.getByRole('button');
  expect((await pkgTitle.boundingBox())!.height).toBe(32);
  expect((await pkgToggle.boundingBox())!.height).toBe(32);
  // The inset focus ring (2px in, 2px wide) clears the count: it ends 4px inside the button.
  const pkgCount = (await pkgTitle.locator('.api-sidebar-count').boundingBox())!;
  const pkgBox = (await pkgToggle.boundingBox())!;
  expect(pkgBox.x + pkgBox.width - (pkgCount.x + pkgCount.width)).toBeGreaterThanOrEqual(4);
  // A click in the band above the name folds the package; it does not just focus the heading.
  const box = (await pkgToggle.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 2);
  await expect(pkgToggle).toHaveAttribute('aria-expanded', 'false');
});

test('in the phone drawer a part, a library and a package fold button are 32px rows', async ({ page }) => {
  await open(page, 'services', { width: 375, height: 760 });
  await page.locator('.VPLocalNav button.menu').click();
  await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
  const sqs = list(page)
    .locator('.api-sidebar-item')
    .filter({ has: page.getByRole('button', { name: /^SQS, / }) })
    .first();
  const partTitle = sqs.locator('.api-sidebar-part[data-part="Constructs"] .api-sidebar-part-title');
  await partTitle.scrollIntoViewIfNeeded();
  expect((await partTitle.getByRole('button').boundingBox())!.height).toBe(32);
  expect((await partTitle.boundingBox())!.height).toBe(32);

  await page.locator('nav[aria-label="Sidebar views"]').getByRole('button', { name: 'Framework' }).click();
  const libToggle = list(page).locator('.api-sidebar-library[data-library="constructs"] .api-sidebar-library-title > button');
  await libToggle.scrollIntoViewIfNeeded();
  expect((await libToggle.boundingBox())!.height).toBeGreaterThanOrEqual(32);
  await libToggle.click();
  await expect(libToggle).toHaveAttribute('aria-expanded', 'false');

  await page.locator('nav[aria-label="Sidebar views"]').getByRole('button', { name: 'Packages' }).click();
  const pkgTitle = list(page).locator('.api-sidebar-package[data-package="constructs"] .api-sidebar-package-title');
  await pkgTitle.scrollIntoViewIfNeeded();
  expect((await pkgTitle.getByRole('button').boundingBox())!.height).toBe(32);
  expect((await pkgTitle.boundingBox())!.height).toBe(32);
});

test('Try again under a folded package heading unfolds it for the session before the list loads', async ({ page }) => {
  let fail = true;
  await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]{8}\.js$/, (route) =>
    fail ? route.abort() : route.continue(),
  );
  await open(page, 'packages');
  const lib = list(page).locator('.api-sidebar-package[data-package="aws-cdk-lib"]');
  const toggle = lib.locator('.api-sidebar-package-title > .api-sidebar-heading-toggle');
  const retry = lib.getByRole('button', { name: 'Try again' });
  // The package's own rows are fetched once the loading line under its heading is in view.
  await revealSettled(page);
  await page.locator('.VPSidebar').evaluate((el) => (el.scrollTop = 0));
  await expect(retry).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fail = false;
  await retry.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toBeFocused();
  await expect(lib.getByRole('link', { name: 'Overview' }).first()).toBeVisible();
  await expect(lib.locator(':scope > .api-sidebar-status')).toHaveText('List loaded.');
  // The stored fold is left as it is: on reload the heading is folded again.
  await page.reload();
  await page.locator('.copy-markdown[data-ready]').waitFor();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('on desktop a library fold button keeps 2px under its package id, clear of the inset focus ring', async ({
  page,
}) => {
  await open(page, 'framework');
  const title = list(page).locator('.api-sidebar-library[data-library="constructs"] .api-sidebar-library-title');
  const toggle = title.locator('> .api-sidebar-heading-toggle');
  const id = (await title.locator('.api-sidebar-library-id').boundingBox())!;
  const box = (await toggle.boundingBox())!;
  expect(box.y + box.height - (id.y + id.height)).toBeGreaterThanOrEqual(2);
  // The title adds nothing under the button.
  const titleBox = (await title.boundingBox())!;
  expect(titleBox.y + titleBox.height).toBeCloseTo(box.y + box.height, 0);
});

test('Try again in a failed Related view unfolds a folded Related heading for the session', async ({ page }) => {
  let fail = false;
  await page.route('**/api-sidebar/related/**', (route) => (fail ? route.fulfill({ status: 500 }) : route.fallback()));
  await open(page, 'related');
  const heading = list(page).locator('.api-sidebar-library-title > button');
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
  await heading.click();
  await expect(heading).toHaveAttribute('aria-expanded', 'false');
  fail = true;
  await page.goto(TOPIC_PAGE);
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const retry = page.locator('.VPSidebar').getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(heading).toHaveAccessibleName(/^Related to Topic/);
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
  // The stored fold is left as it is: on reload the heading is folded again.
  await page.reload();
  await page.locator('.copy-markdown[data-ready]').waitFor();
  await expect(heading).toHaveAttribute('aria-expanded', 'false');
});

test('while filtering Try again in a failed Related view unfolds a Related heading folded in the filter session', async ({
  page,
}) => {
  let fail = false;
  await page.route('**/api-sidebar/related/**', (route) => (fail ? route.fulfill({ status: 500 }) : route.fallback()));
  // Topic's related file must differ from Queue's, so the in-app navigation fetches it and the fetch can fail.
  expect(relatedFileOf('aws-cdk-lib.aws_sns.Topic')).not.toBe(relatedFileOf('aws-cdk-lib.aws_sqs.Queue'));
  await open(page, 'related');
  const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
  await filter.fill('destination');
  const heading = list(page).locator('.api-sidebar-library-title > button');
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
  await heading.click();
  await expect(heading).toHaveAttribute('aria-expanded', 'false');
  // Another page opens in the app, so the filter stays and its related file fails to load.
  fail = true;
  await page.evaluate((href) => {
    const link = document.createElement('a');
    link.href = href;
    document.querySelector('.vp-doc')!.append(link);
    link.click();
  }, TOPIC_PAGE);
  await expect(page).toHaveURL(new RegExp(`${TOPIC_PAGE.replace(/\./g, '\\.')}$`));
  const retry = page.locator('.VPSidebar').getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await expect(filter).toHaveValue('destination');
  fail = false;
  await retry.click();
  await expect(heading).toHaveAccessibleName(/^Related to Topic/);
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
});
