import { expect, test, type Locator, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const height = async (locator: Locator) => (await locator.first().boundingBox())!.height;

async function open(page: Page, width: number, preview: 'on' | 'off' = 'on') {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [PREVIEW_KEY, preview] as const);
  await page.setViewportSize({ width, height: 760 });
  await page.goto(QUEUE_PAGE);
  await page.locator('.copy-markdown[data-ready]').waitFor();
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

test.describe('phone tap height', () => {
  for (const width of [375, 390, 430, 600, 768, 959]) {
    test(`Explorer rows and fold headings are 32px high at ${width}px`, async ({ page }) => {
      await open(page, width);
      await page.locator('.VPLocalNav .menu').click();
      const rows = page.locator(
        '.VPSidebar :is(.api-sidebar-link, .api-sidebar-group, .api-sidebar-heading-toggle):visible',
      );
      await expect(rows.first()).toBeVisible();
      // A name that wraps to a second line makes its row taller, so only one-line rows are measured.
      const heights = await rows.evaluateAll((els) =>
        els
          .filter((el) => (el.querySelector('.api-sidebar-text')?.getBoundingClientRect().height ?? 0) <= 21.4)
          .map((el) => el.getBoundingClientRect().height),
      );
      expect(heights.length).toBeGreaterThan(0);
      expect(new Set(heights.map((h) => Math.round(h)))).toEqual(new Set([32]));
    });
  }

  test('the drawer controls keep their sizes at 375px', async ({ page }) => {
    await open(page, 375);
    await page.locator('.VPLocalNav .menu').click();
    const buttons = page.locator('.ExplorerRail .explorer-rail-button');
    await expect(buttons.first()).toBeVisible();
    await expect.poll(async () => (await buttons.first().boundingBox())!.x).toBeGreaterThanOrEqual(0);
    const all = await buttons.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
    const boxes = all.filter((box) => box.width > 0);
    expect(boxes.length).toBeGreaterThan(1);
    for (const box of boxes) {
      expect([box.width, box.height]).toEqual([40, 40]);
    }
    expect(boxes[3].top - boxes[2].bottom).toBe(4);
    const area = await buttons.first().evaluate((el) => {
      const style = getComputedStyle(el, '::after');
      return { top: parseFloat(style.top), bottom: parseFloat(style.bottom) };
    });
    expect(40 - area.top - area.bottom).toBeGreaterThanOrEqual(44);

    expect(await height(page.locator('.nav-filter-box'))).toBe(32);
    const settings = page.locator('.filter-settings-button');
    expect(await height(settings)).toBe(32);
    // The painted button is 32px; `::before` reaches 7px beyond its 30px padding box on each side.
    const settingsArea = await settings.evaluate((el) => el.clientHeight - 2 * parseFloat(getComputedStyle(el, '::before').top));
    expect(settingsArea).toBeGreaterThanOrEqual(44);
  });

  test('drawer rows keep 44px with the Explorer preview off at 375px', async ({ page }) => {
    await open(page, 375, 'off');
    await page.locator('.VPLocalNav .menu').click();
    const rows = page.locator('.VPSidebar :is(.api-sidebar-link, .api-sidebar-group):visible');
    await expect(rows.first()).toBeVisible();
    const heights = await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(0);
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);
  });

  for (const width of [375, 768, 959]) {
    test(`the bars are 52px, 49px and 32px high at ${width}px`, async ({ page }) => {
      await open(page, width);
      expect(await height(page.locator('.VPNav'))).toBe(52);
      expect(await height(page.locator('.VPLocalNav'))).toBe(49);
      expect(await height(page.locator('.focus-mode-strip'))).toBe(32);
      expect(await height(page.locator('.VPNavBar .content-body > .version-badge'))).toBe(32);
      if (width < 768) {
        // Below 768px search is the bare 48px icon and the hamburger shows.
        const search = (await page.locator('.VPNavBar .content-body > .search .nav-search-btn-wait').boundingBox())!;
        const menu = (await page.locator('.VPNavBarHamburger').boundingBox())!;
        expect([search.width, search.height, menu.width, menu.height]).toEqual([48, 52, 48, 52]);
      }
    });
  }

  for (const width of [375, 768, 959]) {
    test(`with Focus mode on at ${width}px the strip is pinned under the local bar and a followed link clears it`, async ({
      page,
    }) => {
      await open(page, width);
      await page.getByRole('switch', { name: 'Focus mode' }).locator('visible=true').click();
      await page.evaluate(() => window.scrollTo(0, 600));
      const strip = (await page.locator('.focus-mode-strip').boundingBox())!;
      expect(strip.y).toBe(49);
      // A tap just under the pinned strip, in line with the switch, lands on the page and not on the switch.
      const track = (await page.locator('.focus-mode-strip .focus-mode-track').boundingBox())!;
      const below = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('.focus-mode-switch') ?? null,
        [track.x + track.width / 2, strip.y + strip.height + 3],
      );
      expect(below).toBeNull();
      const heading = page.locator('.vp-doc h2[id]').first();
      const id = await heading.getAttribute('id');
      await page.evaluate((hash) => {
        window.location.hash = hash;
      }, id!);
      // The heading lands just under the pinned bars, not merely somewhere below them.
      await expect
        .poll(async () => {
          const y = (await heading.boundingBox())!.y;
          return y >= 81 && y < 81 + 16;
        })
        .toBe(true);
    });
  }

  test('menu rows are 40px and the pickers are 32px high at 375px', async ({ page }) => {
    await open(page, 375);
    await page.locator('.VPNavBarHamburger').click();
    await expect(page.locator('.VPNavScreen')).toBeVisible();
    // The menu fades in; measure it once the transition has finished.
    await expect
      .poll(() => page.locator('.VPNavScreen').evaluate((el) => el.getAnimations({ subtree: true }).length === 0))
      .toBe(true);
    expect(await height(page.locator('.VPNavScreen .VPLink.link'))).toBe(40);
    const language = page.locator('.VPNavScreen .language-option');
    await expect(language.first()).toBeVisible();
    expect(await height(language)).toBe(40);
    for (const picker of ['.theme-picker-option', '.nav-style-option', '.explorer-preview-option']) {
      expect(await height(page.locator(`.VPNavScreen ${picker}`)), picker).toBe(32);
    }
  });
});
