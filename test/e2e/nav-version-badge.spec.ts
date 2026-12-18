import { expect, test } from '@playwright/test';
import { TOPIC_PAGE } from './fixture.js';

// Navbar aws-cdk-lib version badge: the release the docs were
// generated from is visible in the chrome on every page, and the badge is
// the link to the Versions page rather than a dead label.
test.describe('navbar version badge', () => {
  test('shows the aws-cdk-lib version in the navbar and links to the versions page', async ({
    page,
  }) => {
    await page.goto(TOPIC_PAGE);
    const badge = page.locator('.VPNavBar .version-badge');
    await expect(badge).toBeVisible();
    // A real semver, with the v prefix and no "undefined" leaking through
    // from an absent package.
    await expect(badge).toHaveText(/^v\d+\.\d+\.\d+/);
    const href = await badge.getAttribute('href');
    expect(href).toMatch(/\/versions\.html$/);
    // Accessible name says what is versioned, not just the number.
    await expect(badge).toHaveAttribute('aria-label', /aws-cdk-lib/);
  });

  test('the badge renders on non-API pages too', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.VPNavBar .version-badge')).toBeVisible();
  });

  test('following the badge lands on the versions page', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await page.locator('.VPNavBar .version-badge').click();
    await expect(page).toHaveURL(/\/versions/);
  });

  // From 1112px up, where the bar has room for it beside the Explorer's 368px title lane, the badge matches the search
  // trigger's 40px height. Layout can round to a fraction of a pixel.
  for (const width of [1112, 1280, 1440]) {
    test(`is 40px tall, level with the search trigger, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(TOPIC_PAGE);
      const badge = (await page.locator('.VPNavBar .content-body > .version-badge').boundingBox())!;
      const search = (await page.locator('.VPNavBar .content-body > .search .nav-search-btn-wait').boundingBox())!;
      expect(Math.abs(badge.height - 40)).toBeLessThan(0.5);
      expect(Math.abs(badge.height - search.height)).toBeLessThan(0.5);
      expect(Math.abs(badge.y + badge.height / 2 - (search.y + search.height / 2))).toBeLessThan(1);
    });
  }

  test('visible in the mobile navbar without overflowing the row', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(TOPIC_PAGE);

    const wrapper = page.locator('.VPNavBar .wrapper');
    const title = page.locator('.VPNavBarTitle .title');
    const badge = page.locator('.VPNavBar .content-body > .version-badge');
    const search = page.locator('.VPNavBar .content-body > .search');

    await expect(badge).toBeVisible();
    await expect(badge).toHaveText(/^v\d+\.\d+\.\d+/);
    await expect(badge).toHaveAttribute('href', /\/versions\.html$/);
    await expect(badge).toHaveAttribute('aria-label', /aws-cdk-lib/);

    const titleBox = await title.boundingBox();
    const badgeBox = await badge.boundingBox();
    const searchBox = await search.boundingBox();
    expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(badgeBox!.x + 1);
    expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(searchBox!.x + 1);
    expect(badgeBox!.width).toBeGreaterThanOrEqual(44);
    // The phone bar's controls touch, so each is a 44 x 44px target.
    expect(badgeBox!.height).toBe(44);

    const overflows = (element: Element) => element.scrollWidth > element.clientWidth + 1;
    expect(await wrapper.evaluate(overflows)).toBe(false);

    await page.locator('.VPNavBar .container > .title').evaluate((element) => {
      const forcedTitle = element as HTMLElement;
      forcedTitle.style.flexShrink = '0';
      forcedTitle.style.width = '500px';
    });
    expect(await wrapper.evaluate(overflows)).toBe(true);
  });
});
