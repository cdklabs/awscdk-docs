import { expect, test, type Page } from '@playwright/test';
import {
  API_OVERVIEW,
  CONSTRUCT_LIBRARY_PAGE,
  CORE_OVERVIEW_PAGE,
  QUEUE_PAGE,
  SKILLS_PAGE,
  SQS_OVERVIEW_PAGE,
  VERSIONS_PAGE,
} from './fixture.js';
import { pageHref } from '../../src/docgen/links.js';
import { STABILITY_ROUTE } from '../../src/site-routes.js';

// Every page except the homepage and the not-found page has one page frame: the title, the header row with Copy
// Markdown and the star, the divider, the Focus mode switch, the outline, a column of at most 992px and text of at
// most 784px. The values are the ones of a type page. These tests open one page of each kind and compare the
// parts, so a page type added later that misses a part fails here.
const STABILITY_PAGE = pageHref(STABILITY_ROUTE);
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';

interface Kind {
  readonly name: string;
  readonly path: string;
  /** Whether the page has chips in its row. */
  readonly chips: boolean;
  /** Whether the page lists its headings in the outline. */
  readonly outline: boolean;
  /** Whether the Explorer shows: the pages under the API reference. */
  readonly explorer: boolean;
}

const KINDS: readonly Kind[] = [
  { name: 'a type page', path: QUEUE_PAGE, chips: true, outline: true, explorer: true },
  { name: 'a module overview', path: SQS_OVERVIEW_PAGE, chips: true, outline: true, explorer: true },
  { name: 'a package overview', path: CORE_OVERVIEW_PAGE, chips: true, outline: true, explorer: true },
  { name: 'the API reference overview', path: API_OVERVIEW, chips: false, outline: true, explorer: true },
  { name: 'the historical construct library address', path: CONSTRUCT_LIBRARY_PAGE, chips: false, outline: true, explorer: true },
  { name: 'Agent Skills', path: SKILLS_PAGE, chips: false, outline: true, explorer: false },
  { name: 'API Stability', path: STABILITY_PAGE, chips: false, outline: true, explorer: false },
  { name: 'AWS CDK Versions', path: VERSIONS_PAGE, chips: false, outline: false, explorer: false },
];

async function open(page: Page, path: string, width = 1280) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((key) => window.localStorage.setItem(key, 'on'), PREVIEW_KEY);
  await page.goto(path);
  // The controls are server-rendered, so a click before hydration hits no handler. Copy Markdown sets `data-ready` in
  // onMounted, which marks the page as hydrated.
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

/** The box of an element: left, top, right, bottom. */
async function edges(page: Page, selector: string) {
  const box = (await page.locator(selector).first().boundingBox())!;
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height, width: box.width, height: box.height };
}

test.describe('the page frame at 1280px', () => {
  for (const kind of KINDS) {
    test.describe(kind.name, () => {
      test('the title is 42px and 700, with the row 20px under it and the divider 16px under the row', async ({ page }) => {
        await open(page, kind.path);
        const title = page.locator('.vp-doc h1').first();
        await expect(title).toHaveCSS('font-size', '42px');
        await expect(title).toHaveCSS('font-weight', '700');
        await expect(title).toHaveCSS('line-height', '44.1px');
        const h1 = await edges(page, '.vp-doc h1');
        const row = await edges(page, '.type-header-row');
        const header = await edges(page, '.type-header');
        expect(row.top - h1.bottom).toBeCloseTo(20, 0);
        expect(row.height).toBe(32);
        // The block's own bottom edge is the divider: 16px of padding under the row, then the 1px line.
        await expect(page.locator('.type-header').first()).toHaveCSS('border-bottom-width', '1px');
        await expect(page.locator('.type-header').first()).toHaveCSS('padding-bottom', '16px');
        expect(header.bottom - row.bottom).toBeCloseTo(17, 0);
      });

      test('Copy Markdown and the star end the row, with the same right edge as the column', async ({ page }) => {
        await open(page, kind.path);
        const row = await edges(page, '.type-header-row');
        const copy = await edges(page, '.type-header-row .copy-markdown');
        const star = await edges(page, '.type-header-row .favorite-star-button');
        expect(star.right).toBeCloseTo(row.right, 0);
        expect(copy.right).toBeLessThanOrEqual(star.left);
        expect(copy.height).toBe(32);
        expect(star.width).toBe(32);
        expect(star.height).toBe(32);
        // One of each, in the row.
        await expect(page.locator('.copy-markdown')).toHaveCount(1);
        await expect(page.locator('.favorite-star-button')).toHaveCount(1);
        const column = await edges(page, '.VPDoc .content-container');
        expect(row.right).toBeCloseTo(column.right, 0);
        expect(row.left).toBeCloseTo(column.left, 0);
      });

      test(kind.chips ? 'the row holds chips' : 'the row holds no chips', async ({ page }) => {
        await open(page, kind.path);
        // A page with chips has the kind and, unless the package is stable, the stability: the count is not fixed.
        const count = await page.locator('.type-header-row .type-chip').count();
        expect(kind.chips ? count > 0 : count === 0).toBe(true);
      });

      test('the Focus mode switch is a row above "On this page" and turns focus mode on and off', async ({ page }) => {
        await open(page, kind.path);
        const row = page.locator('.focus-mode-aside');
        await expect(row).toBeVisible();
        await expect(page.locator('.focus-mode-strip')).toBeHidden();
        const switchRow = await edges(page, '.focus-mode-aside');
        expect(switchRow.height).toBe(40);
        const toggle = page.getByRole('switch', { name: 'Focus mode' }).locator('visible=true');
        await toggle.click();
        await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on');
        await expect(page.locator('.VPNav')).toBeHidden();
        await expect(page.locator('.site-footer')).toBeHidden();
        await toggle.click();
        await expect(page.locator('html')).not.toHaveAttribute('data-focus-mode', 'on');
        await expect(page.locator('.VPNav')).toBeVisible();
      });

      test(kind.outline ? 'the outline lists the headings' : 'the outline is the switch row alone', async ({ page }) => {
        await open(page, kind.path);
        const entries = page.locator('.VPDocAsideOutline .outline-link, .api-doc-aside-outline a');
        if (kind.outline) {
          expect(await entries.count()).toBeGreaterThan(0);
        } else {
          await expect(page.locator('.focus-mode-aside')).toBeVisible();
          await expect(entries).toHaveCount(0);
        }
      });

      test(kind.explorer ? 'the Explorer rail and list are there' : 'the Explorer is not there', async ({ page }) => {
        await open(page, kind.path);
        if (kind.explorer) {
          await expect(page.getByRole('navigation', { name: 'Sidebar views' })).toBeVisible();
          await expect(page.locator('.VPSidebar')).toBeVisible();
        } else {
          await expect(page.getByRole('navigation', { name: 'Sidebar views' })).toHaveCount(0);
          await expect(page.locator('.VPSidebar')).toHaveCount(0);
          await expect(page.locator('.ExplorerRailRoot')).toHaveCount(0);
        }
      });

      test('the column is at most 992px and running text at most 784px', async ({ page }) => {
        await open(page, kind.path);
        const column = await edges(page, '.VPDoc .content-container');
        expect(column.width).toBeLessThanOrEqual(992);
        const prose = await page.locator('.vp-doc > [data-pagefind-body] > p').first().boundingBox();
        expect(prose!.width).toBeLessThanOrEqual(784);
      });
    });
  }

  test('a page with no breadcrumb starts its title at the top of the content area, 112px from the window top', async ({
    page,
  }) => {
    for (const path of [SKILLS_PAGE, STABILITY_PAGE, VERSIONS_PAGE, API_OVERVIEW]) {
      await open(page, path);
      expect((await edges(page, '.vp-doc h1')).top, path).toBe(112);
    }
  });

  test('at 1280px the star of a guide page and of a type page are the same distance from the window edge', async ({
    page,
  }) => {
    // The guide page has no Explorer, yet its column ends where a type page's does at this width.
    await open(page, QUEUE_PAGE);
    const typeStar = await edges(page, '.type-header-row .favorite-star-button');
    for (const path of [SKILLS_PAGE, STABILITY_PAGE, VERSIONS_PAGE]) {
      await open(page, path);
      const star = await edges(page, '.type-header-row .favorite-star-button');
      expect(star.right, path).toBeCloseTo(typeStar.right, 0);
    }
  });
});

test.describe('a page without the Explorer', () => {
  for (const [name, path] of [
    ['Agent Skills', SKILLS_PAGE],
    ['API Stability', STABILITY_PAGE],
    ['AWS CDK Versions', VERSIONS_PAGE],
  ] as const) {
    test(`${name} is centered in the window with its column and outline as one group`, async ({ page }) => {
      for (const width of [1280, 1440, 1920]) {
        await open(page, path, width);
        const column = await edges(page, '.VPDoc .content-container');
        const outline = await edges(page, '.VPDoc .aside');
        const left = column.left;
        const right = outline.right;
        // The group is centered: the space left of the column and right of the outline differ by at most the
        // content padding that sits inside the container.
        expect(Math.abs(left - (width - right)), `${name} at ${width}px`).toBeLessThanOrEqual(32);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
    });
  }

  test('on a narrow window the Focus mode switch is a strip under the "On this page" bar', async ({ page }) => {
    await open(page, SKILLS_PAGE, 1100);
    await expect(page.locator('.focus-mode-strip')).toBeVisible();
    expect((await edges(page, '.focus-mode-strip')).height).toBe(40);
    await expect(page.locator('.focus-mode-aside')).toBeHidden();
  });

  for (const [name, path] of [
    ['Agent Skills', SKILLS_PAGE],
    ['API Stability', STABILITY_PAGE],
    ['AWS CDK Versions', VERSIONS_PAGE],
  ] as const) {
    test(`${name} on a phone has no sideways scroll, keeps the row controls in the window and the strip pinned`, async ({
      page,
    }) => {
      await open(page, path, 375);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
      await expect(page.locator('.focus-mode-strip')).toBeVisible();
      for (const selector of ['.type-header-row .favorite-star-button', '.type-header-row .copy-markdown']) {
        const box = await edges(page, selector);
        expect(box.left, selector).toBeGreaterThanOrEqual(0);
        expect(box.right, selector).toBeLessThanOrEqual(375);
      }
      await page.getByRole('switch', { name: 'Focus mode' }).locator('visible=true').click();
      await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'on');
      await page.mouse.wheel(0, 1500);
      await expect(page.locator('.focus-mode-strip')).toBeInViewport();
    });
  }
});

test.describe('search and a starred page outside the API reference', () => {
  test('a starred Agent Skills page is the first result of a search that also matches other pages', async ({ page }) => {
    const first = async () => {
      await page.goto(QUEUE_PAGE);
      await page.locator('.blog-search button').click();
      // `aws` matches Agent Skills and many pages that rank above it.
      await page.locator('#search-input').fill('aws');
      // Result items carry their page route in data-value, with the matched section's anchor.
      const result = page.locator('.search-dialog [data-value^="/"]').first();
      await expect(result).toBeVisible({ timeout: 15_000 });
      return (await result.getAttribute('data-value'))?.split('#')[0];
    };
    // Without the star another page ranks first, so the order below is the star's doing.
    expect(await first()).not.toBe(SKILLS_PAGE);
    await page.evaluate(() => {
      window.localStorage.setItem('cdk-docs:favourites', JSON.stringify([{ path: '/skills', title: 'Agent Skills' }]));
    });
    expect(await first()).toBe(SKILLS_PAGE);
  });
});

test.describe('starring a page outside the API reference', () => {
  const openFavorites = async (page: Page) => {
    await page.addInitScript(
      ([preview, view, previewKey, viewKey]) => {
        window.localStorage.setItem(previewKey, preview);
        window.localStorage.setItem(viewKey, view);
      },
      ['on', 'favorites', PREVIEW_KEY, VIEW_KEY],
    );
    await page.goto(QUEUE_PAGE);
    await expect(page.locator('.favorites-static-heading')).toBeVisible();
  };

  test('Agent Skills lands in Ungrouped as a row of its own title, opens the page and is removed from either side', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(SKILLS_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();
    const accept = page.getByRole('button', { name: 'Accept' });
    if (await accept.count()) await accept.first().click();
    const star = page.locator('.type-header-row .favorite-star-button');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => JSON.parse(window.localStorage.getItem('cdk-docs:favourites') ?? '[]'))).toEqual([
      { path: '/skills', title: 'Agent Skills' },
    ]);

    await openFavorites(page);
    const view = page.locator('.favorites-section');
    await expect(view.locator('.favorites-group-name')).toHaveText(['Ungrouped']);
    const row = view.locator('[data-fav-row="/skills"]');
    await expect(row).toHaveCount(1);
    // The title alone: no service name follows it.
    await expect(row.locator('.favorites-link')).toHaveText('Agent Skills');
    await expect(row.locator('.favorites-service')).toHaveCount(0);

    // The row opens the page.
    await row.locator('.favorites-link').click();
    await expect(page).toHaveURL(/\/skills\.html$/);
    await expect(page.locator('.type-header-row .favorite-star-button')).toHaveAttribute('aria-pressed', 'true');

    // Unstarring on the page removes the entry.
    await page.locator('.type-header-row .favorite-star-button').click();
    expect(await page.evaluate(() => JSON.parse(window.localStorage.getItem('cdk-docs:favourites') ?? '[]'))).toEqual([]);

    // And so does the row's own remove button.
    await page.locator('.type-header-row .favorite-star-button').click();
    await openFavorites(page);
    const again = page.locator('.favorites-section [data-fav-row="/skills"]');
    await again.hover();
    await again.getByRole('button', { name: 'Remove Agent Skills from Favorites' }).click();
    await expect(page.locator('.favorites-section [data-fav-row="/skills"]')).toHaveCount(0);
  });

  test('each of the three guide pages has its own entry, stored by route', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const [path, title] of [
      [SKILLS_PAGE, 'Agent Skills'],
      [STABILITY_PAGE, 'API Stability'],
      [VERSIONS_PAGE, 'AWS CDK Versions'],
    ] as const) {
      await page.goto(path);
      await page.locator('.copy-markdown[data-ready]').waitFor();
      const accept = page.getByRole('button', { name: 'Accept' });
      if (await accept.count()) await accept.first().click();
      await page.locator('.type-header-row .favorite-star-button').click();
      const stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem('cdk-docs:favourites') ?? '[]'));
      expect(stored.map((entry: { title: string }) => entry.title)).toContain(title);
    }
    const stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem('cdk-docs:favourites') ?? '[]'));
    expect(stored.map((entry: { path: string }) => entry.path)).toEqual(['/skills', '/stability', '/versions']);
  });
});

test.describe('the pages outside the frame', () => {
  test('the homepage has no header row, no Focus mode switch and no frame outline', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.locator('.type-header-row')).toHaveCount(0);
    await expect(page.locator('.type-header')).toHaveCount(0);
    await expect(page.locator('.focus-mode-row')).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Focus mode' })).toHaveCount(0);
    await expect(page.locator('.copy-markdown, .favorite-star-button')).toHaveCount(0);
    await expect(page.locator('.VPDocAsideOutline')).toHaveCount(0);
  });

  test('the not-found page has no header row, no Focus mode switch and no frame outline', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/no-such-page.html');
    // The page rendered: every check below is an absence, which a blank page would pass too.
    await expect(page.locator('.not-found')).toBeVisible();
    await expect(page.locator('.not-found-title')).toHaveText('This page does not exist');
    await expect(page.locator('.type-header-row')).toHaveCount(0);
    await expect(page.locator('.focus-mode-row')).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Focus mode' })).toHaveCount(0);
    await expect(page.locator('.copy-markdown, .favorite-star-button')).toHaveCount(0);
    await expect(page.locator('.VPDocAsideOutline')).toHaveCount(0);
  });
});
