import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

/**
 * Every group heading of the Explorer lists folds like the fold rows next to it: a part (`Constructs`, `Types`), a
 * library heading of Framework and a package heading of Packages. Headings start open, and a fold is remembered.
 */
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';

async function open(page: Page, view: string) {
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
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(QUEUE_PAGE);
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const list = (page: Page) => page.locator('.api-sidebar');

test('a part heading folds with the fold rows caret, and the fold is remembered on reload', async ({ page }) => {
  await open(page, 'services');
  const sqs = list(page)
    .locator('.api-sidebar-item')
    .filter({ has: page.getByRole('button', { name: /^SQS, / }) })
    .first();
  const types = sqs.locator('.api-sidebar-part[data-part="Types"]');
  const toggle = types.locator('.api-sidebar-part-title > button');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveAccessibleName(/^Types, \d+ types$/);
  await expect(toggle.locator('.api-sidebar-caret')).toHaveClass(/\bopen\b/);
  await expect(types.getByRole('list', { name: 'Types' })).toBeVisible();
  // The caret is the fold rows' 16px box, and the text starts 16px right of the heading's edge.
  const caret = (await toggle.locator('.api-sidebar-caret').boundingBox())!;
  const name = (await toggle.locator('.api-sidebar-part-name').boundingBox())!;
  expect(caret.width).toBe(16);
  expect(name.x - caret.x).toBeCloseTo(16, 0);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(types.getByRole('list', { name: 'Types' })).toHaveCount(0);
  // Its count stays.
  await expect(toggle).toHaveAccessibleName(/^Types, \d+ types$/);

  await page.reload();
  await page.locator('.copy-markdown[data-ready]').waitFor();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(types.getByRole('list', { name: 'Types' })).toBeVisible();
});

test('a library heading and a package heading fold their lists', async ({ page }) => {
  await open(page, 'framework');
  const lib = list(page).locator('.api-sidebar-library[data-library="constructs"]');
  const libToggle = lib.locator('.api-sidebar-library-title > button');
  await expect(libToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(lib.getByRole('list', { name: /Constructs library/ })).toBeVisible();
  await libToggle.click();
  await expect(libToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(lib.getByRole('list', { name: /Constructs library/ })).toHaveCount(0);

  await page.locator('nav[aria-label="Sidebar views"]').getByRole('button', { name: 'Packages' }).click();
  const pkg = list(page).locator('.api-sidebar-package[data-package="constructs"]');
  const pkgToggle = pkg.getByRole('heading', { level: 2 }).getByRole('button');
  await expect(pkgToggle).toHaveAttribute('aria-expanded', 'true');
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
});

test('a folded Related heading stays folded on another page', async ({ page }) => {
  await open(page, 'related');
  const heading = list(page).locator('.api-sidebar-library-title > button');
  await expect(heading).toHaveAccessibleName(/^Related to Queue/);
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
  await heading.click();
  await expect(heading).toHaveAttribute('aria-expanded', 'false');
  await page.goto('/v2/docs/aws-cdk-lib.aws_sns.Topic.html');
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
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(title).toBeInViewport();
  await expect(toggle).toBeInViewport();
});
