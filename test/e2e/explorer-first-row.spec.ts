import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

// Where the first line of the Explorer's list starts in each list view: the same place in all four, under a filter
// box that never moves. Geometry is the same in light and dark, so one color scheme is measured.
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const VIEWS = ['services', 'framework', 'packages', 'related'] as const;
const FILTER_BOX = 'the filter box does not move';

async function open(page: Page, view: string, path: string) {
  await page.addInitScript(
    ([previewKey, viewKey, value]) => {
      window.localStorage.setItem(previewKey!, 'on');
      window.localStorage.setItem(viewKey!, value!);
    },
    [PREVIEW_KEY, VIEW_KEY, view],
  );
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
  await expect(page.locator('html')).toHaveAttribute('data-explorer-view', view);
  // The page is hydrated once the copy button is ready, and the list wears its view's class only after hydration.
  await page.locator('.copy-markdown[data-ready]').waitFor();
  await expect(
    page.locator(`.api-sidebar.${view}-view .api-sidebar-nav :is(.api-sidebar-heading-toggle, .api-sidebar-group, .api-sidebar-link)`).first(),
  ).toBeVisible();
}

// The filter box's rectangle and the first line of the list: the center of its text (a 20px line, so its top is 10px
// above), the left edge of its text, the center of its caret and the right edge of its count.
async function measure(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector('.VPSidebar .nav-filter-box')!.getBoundingClientRect();
    const row = document.querySelector('.api-sidebar-nav :is(.api-sidebar-heading-toggle, .api-sidebar-group, .api-sidebar-link)')!;
    const name = row.querySelector(
      '.api-sidebar-text, .api-sidebar-library-name, .api-sidebar-package-name, .api-sidebar-name',
    )!;
    const range = document.createRange();
    range.selectNodeContents(name);
    const text = range.getBoundingClientRect();
    const caret = row.querySelector('.api-sidebar-caret')?.getBoundingClientRect();
    const count = row.querySelector('.api-sidebar-count')?.getBoundingClientRect();
    return {
      box: { top: box.top, left: box.left, height: box.height },
      textTop: text.top + text.height / 2 - 10,
      textLeft: text.left,
      caretCenter: caret ? caret.left + caret.width / 2 : null,
      countRight: count ? count.right : null,
    };
  });
}

// Scrolled to the list's top. The sidebar restores its saved scroll after hydration, so the scroll is set again until
// the first line is in the window.
async function measureAtTop(page: Page) {
  let at: Awaited<ReturnType<typeof measure>> | undefined;
  await expect
    .poll(async () => {
      await page.locator('.VPSidebar').evaluate((el) => { el.scrollTop = 0; });
      // The list is briefly gone while a filter's chunks load.
      at = await measure(page).catch(() => at);
      return !!at && at.textTop > 100 && at.textTop < 400;
    }, { timeout: 20_000 })
    .toBe(true);
  return at!;
}

// Opens the page with the list on screen: the drawer below 960px, the sidebar from it.
async function openList(page: Page, view: string, label: 'desktop' | 'drawer') {
  await open(page, view, QUEUE_PAGE);
  if (label === 'drawer') {
    await page.locator('.VPLocalNav button.menu').click();
    await expect(page.locator('.VPSidebar.open')).toBeVisible();
    await expect.poll(async () => (await measureAtTop(page)).box.left).toBe(64);
  }
}

for (const [label, viewport, textTop] of [
  ['desktop', { width: 1280, height: 900 }, 142],
  ['drawer', { width: 375, height: 800 }, 136],
] as const) {
  test.describe(`the first list row on the ${label}`, () => {
    test.use({ viewport });

    for (const view of VIEWS) {
      test(`${view}: the first line starts at the same x and y under the same filter box`, async ({ page }) => {
        await openList(page, view, label);
        const first = await measureAtTop(page);
        expect(first.box, FILTER_BOX).toEqual({ top: 72, left: 64, height: label === 'desktop' ? 40 : 32 });
        expect(first.textLeft).toBeCloseTo(84, 0);
        // The text's center sits within a pixel of the middle of its 20px line.
        expect(Math.abs(first.textTop - textTop)).toBeLessThanOrEqual(1);
        expect(first.caretCenter).toBeCloseTo(76, 0);
      });
    }

    for (const view of VIEWS) {
      test(`${view}: a status line moves the first line down by its row and margin`, async ({ page }) => {
        await openList(page, view, label);
        const plain = await measureAtTop(page);
        const input = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
        const status = page.locator('.filter-status-line');
        const hidden = status.getByRole('button', { name: /^\d+ hidden by settings$/ });
        // The fixture's Framework list has no Queue rows. `QueueBase` and `Duration` are matches no setting hides.
        const queries = view === 'framework' ? ['Stack', 'Duration'] : ['queue', 'QueueBase'];
        for (const query of queries) {
          await input.fill(query);
          await expect(status).toContainText(/^[1-9]\d* match/, { timeout: 20_000 });
          if (view === 'services' && query === 'queue') await expect(hidden).toBeVisible({ timeout: 20_000 });
          await expect(status).not.toHaveAttribute('aria-busy', /.*/, { timeout: 20_000 });
          // The second query pins a status line with no buttons, the line the 24px minimum changes.
          if (query === queries[1]) await expect(status.getByRole('button')).toHaveCount(0);
          // A line of one row is 24px, so the list is 28px lower. Below 960px a line whose buttons wrap is taller.
          const height = (await status.boundingBox())!.height;
          if (label === 'desktop') expect(height, 'the status line is one 24px row').toBe(24);
          else expect(height).toBeGreaterThanOrEqual(24);
          const filtered = await measureAtTop(page);
          expect(filtered.box).toEqual(plain.box);
          expect(filtered.textTop - plain.textTop).toBeCloseTo(4 + height, 0);
        }
      });
    }
  });
}

test.describe('the first list row on the desktop, beside the other rows', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('a Services count ends where the Packages heading count ends and the rows keep their heights', async ({ page }) => {
    await open(page, 'services', QUEUE_PAGE);
    const services = await measureAtTop(page);
    const rowHeight = () => page.locator('.api-sidebar-nav :is(.api-sidebar-heading-toggle, .api-sidebar-group, .api-sidebar-link)')
      .first().evaluate((el) => el.getBoundingClientRect().height);
    expect(await rowHeight()).toBe(28);
    await page.getByRole('navigation', { name: 'Sidebar views' }).getByRole('button', { name: 'Packages' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'packages');
    const packages = await measureAtTop(page);
    expect(await rowHeight()).toBe(32);
    expect(services.countRight).not.toBeNull();
    expect(services.countRight).toBeCloseTo(packages.countRight!, 0);
  });
});
