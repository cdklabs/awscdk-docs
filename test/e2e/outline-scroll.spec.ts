import { expect, test, type Page } from '@playwright/test';
import { SQS_OVERVIEW_PAGE } from './fixture.js';

// The "On this page" outline marks the entry of the section the reader is in, and follows as they scroll with the
// wheel, without ever touching the outline. The SQS overview is a README page, so its outline lists headings only.
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 1024, height: 900 };

const outline = (page: Page) => page.locator('.VPDocAsideOutline');
const entries = (page: Page) => outline(page).locator('a.outline-link');

/** Each heading the outline lists, in page order. */
async function headingIds(page: Page): Promise<string[]> {
  const hrefs = await entries(page).evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
  return hrefs.map((href) => decodeURIComponent(href.slice(1)));
}

/** Wheel the page until the heading sits just below the top of the viewport. */
async function wheelTo(page: Page, id: string): Promise<void> {
  const heading = page.locator(`.vp-doc [id="${id}"]`);
  const delta = await heading.evaluate((el) => el.getBoundingClientRect().top - 20);
  await page.mouse.wheel(0, delta);
  // Wheel deltas land on whole pixels, so allow a pixel or two either way.
  await expect.poll(() => heading.evaluate((el) => Math.abs(el.getBoundingClientRect().top - 20)))
    .toBeLessThanOrEqual(2);
}

/** The outline's one active entry, and the marker bar beside it. */
async function expectActive(page: Page, id: string): Promise<void> {
  const link = entries(page).and(page.locator(`[href="#${encodeURIComponent(id)}"]`));
  await expect(link).toHaveClass(/\bactive\b/);
  await expect(entries(page).and(page.locator('.active'))).toHaveCount(1);
  const marker = outline(page).locator('.outline-marker');
  await expect(marker).toHaveCSS('opacity', '1');
  // The marker slides to the entry over a quarter second; poll until it sits level with it.
  await expect.poll(async () => {
    const [m, l] = await Promise.all([marker.boundingBox(), link.boundingBox()]);
    return Math.round(m!.y + m!.height / 2 - (l!.y + l!.height / 2));
  }).toBe(0);
}

async function pointAtArticle(page: Page): Promise<void> {
  // The wheel must land on the article, not on the outline, which scrolls on its own when it is tall.
  const box = (await page.locator('.vp-doc').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, 450);
}

test.describe('outline follows the reader while scrolling', () => {
  test('on a wide viewport the active entry follows each heading down the page and back up', async ({ page }) => {
    await page.setViewportSize(WIDE);
    await page.goto(SQS_OVERVIEW_PAGE);
    await expect(outline(page)).toBeVisible();
    const ids = await headingIds(page);
    expect(ids.length).toBeGreaterThanOrEqual(6);
    // At the top of the page the reader is in no section yet.
    await expect(entries(page).and(page.locator('.active'))).toHaveCount(0);
    await pointAtArticle(page);

    for (const id of ids) {
      await wheelTo(page, id);
      await expectActive(page, id);
    }
    for (const id of [...ids].reverse().slice(1)) {
      await wheelTo(page, id);
      await expectActive(page, id);
    }

    await page.mouse.wheel(0, -(await page.evaluate(() => window.scrollY)));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(entries(page).and(page.locator('.active'))).toHaveCount(0);
    await expect(outline(page).locator('.outline-marker')).toHaveCSS('opacity', '0');
  });

  test('below the outline breakpoint it is hidden, and it follows again once the viewport widens', async ({ page }) => {
    await page.setViewportSize(NARROW);
    await page.goto(SQS_OVERVIEW_PAGE);
    // The entries are rendered after hydration, even while the outline is hidden.
    await expect(entries(page).nth(5)).toBeAttached();
    await expect(outline(page)).toBeHidden();
    const ids = await headingIds(page);
    await pointAtArticle(page);
    await wheelTo(page, ids[2]);

    await page.setViewportSize(WIDE);
    await expect(outline(page)).toBeVisible();
    await pointAtArticle(page);
    await wheelTo(page, ids[4]);
    await expectActive(page, ids[4]);
  });
});
