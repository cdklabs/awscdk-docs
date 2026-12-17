import { expect, test } from '@playwright/test';
import { SNS_OVERVIEW_PAGE, TOPIC_PAGE } from './fixture.js';

// Mobile-viewport behavior. Only a browser can measure the boxes the 44px floor produces, which is
// the class AGENTS.md rule 7 requires an e2e spec for. The star in both of its
// placements and the row height are measured because they are the boxes the
// 44px floor changes.
test.describe('mobile viewport: drawer and tap targets', () => {
  test.use({ viewport: { width: 375, height: 720 } });

  const MIN_TAP = 44;

  test('the overview favorite star is a 44px tap target', async ({ page }) => {
    // The overview's star sits in the chip row, like a type page's: a 32px
    // square that reaches 44px through a transparent overlay above and below.
    await page.goto(SNS_OVERVIEW_PAGE);

    const star = page.locator('.type-header-row .favorite-star-button').first();
    await expect(star).toBeVisible();
    // The overlay is placed from the padding box, so the edge does not count.
    const tap = await star.evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return el.clientHeight - parseFloat(style.top) - parseFloat(style.bottom);
    });
    expect(tap).toBeGreaterThanOrEqual(MIN_TAP);
  });

  test('the favorite star of the API landing page has a 44px-tall tap area', async ({ page }) => {
    // The row's star is a 32px box whose overlay reaches 44px tall from its padding box, as on a type page.
    await page.goto('/v2/');
    const star = page.locator('.type-header-row .favorite-star-button');
    await expect(star).toBeVisible();
    const tap = await star.evaluate((el) => {
      const before = getComputedStyle(el, '::before');
      return el.clientHeight - parseFloat(before.top) - parseFloat(before.bottom);
    });
    expect(tap).toBeGreaterThanOrEqual(MIN_TAP);
  });

  test('the sidebar drawer opens, closes, and its rows are 32px tall', async ({ page }) => {
    await page.goto(TOPIC_PAGE);

    const sidebar = page.locator('aside.VPSidebar');
    const toggle = page.locator('.VPLocalNav .menu');

    // Closed to begin with: the drawer is off-canvas until the local-nav
    // Menu button is tapped (the navbar hamburger opens the nav screen, a
    // different surface).
    await expect(sidebar).not.toHaveClass(/\bopen\b/);

    await toggle.click();
    await expect(sidebar).toHaveClass(/\bopen\b/);

    // Height only: the row's width is the drawer's, so a width assertion here
    // could never fail. Explorer rows are 32px, the phone standard: rows touch,
    // so the row is the whole touch area.
    const row = sidebar.locator('.api-sidebar-group, .api-sidebar-link').first();
    await expect(row).toBeVisible();
    const rowBox = await row.boundingBox();
    expect(rowBox).not.toBeNull();
    expect(rowBox!.height).toBeGreaterThanOrEqual(32);

    await page.keyboard.press('Escape');
    await expect(sidebar).not.toHaveClass(/\bopen\b/);
  });
});
