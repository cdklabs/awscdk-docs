import { expect, test } from '@playwright/test';
import { SNS_OVERVIEW_PAGE, TOPIC_PAGE } from './fixture.js';

// Mobile-viewport behavior. The unit test pins the CSS
// declarations; only a browser can measure the boxes they produce, which is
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

  test('the standalone favorite star is a 44px tap target', async ({ page }) => {
    // A page with no chip row keeps the star in doc-before, where the box
    // itself is the target.
    await page.goto('/v2/');
    const star = page.locator('.favorite-star.standalone .favorite-star-button');
    await expect(star).toBeVisible();
    const box = (await star.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(MIN_TAP);
    expect(box.height).toBeGreaterThanOrEqual(MIN_TAP);
  });

  test('the sidebar drawer opens, closes, and its rows are 44px tall', async ({ page }) => {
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
    // could never fail.
    const row = sidebar.locator('.api-sidebar-group, .api-sidebar-link').first();
    await expect(row).toBeVisible();
    const rowBox = await row.boundingBox();
    expect(rowBox).not.toBeNull();
    expect(rowBox!.height).toBeGreaterThanOrEqual(MIN_TAP);

    await page.keyboard.press('Escape');
    await expect(sidebar).not.toHaveClass(/\bopen\b/);
  });
});
