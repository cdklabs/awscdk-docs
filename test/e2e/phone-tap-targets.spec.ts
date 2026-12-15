import { expect, test, type Locator, type Page } from '@playwright/test';
import { API_OVERVIEW, EXPERIMENTAL_TYPE_PAGE, TOPIC_PAGE } from './fixture.js';

// Below 960px each tap control checked here must reach its height: 32px for the "On this page" buttons, breadcrumb
// links and menu pickers (WCAG 2.5.8), and 44px for the rest. Some controls grow their painted box;
// others keep it and take a transparent overlay outside it. So this measures the area a tap actually lands on: how
// far from the control's center the browser's hit test still returns the control, in each direction.
const STEP = 0.25;
// Hit testing and layout land on fractions of a pixel.
const TOLERANCE = 0.5;

async function tapArea(target: Locator): Promise<{ width: number; height: number }> {
  await target.scrollIntoViewIfNeeded();
  return target.evaluate((el, step) => {
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const hits = (x: number, y: number) => {
      const at = document.elementFromPoint(x, y);
      return !!at && (at === el || el.contains(at));
    };
    const reach = (dx: number, dy: number) => {
      let d = 0;
      while (d < 100 && hits(cx + dx * (d + step), cy + dy * (d + step))) d += step;
      return d;
    };
    return { width: reach(-1, 0) + reach(1, 0), height: reach(0, -1) + reach(0, 1) };
  }, STEP);
}

async function expectTapArea(target: Locator, label: string, want: { width?: number; height: number }) {
  const area = await tapArea(target);
  expect(area.height, `${label} tap height`).toBeGreaterThanOrEqual(want.height - TOLERANCE);
  if (want.width) expect(area.width, `${label} tap width`).toBeGreaterThanOrEqual(want.width - TOLERANCE);
}

async function openPage(page: Page, path: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(path);
  await expect(page.locator('.VPNav')).toBeVisible();
}

for (const width of [375, 800]) {
  test.describe(`phone and tablet tap targets at ${width}px`, () => {
    test('the sidebar menu and the outline dropdown buttons are 32px high', async ({ page }) => {
      await openPage(page, TOPIC_PAGE, width);
      await expectTapArea(page.locator('.VPLocalNav .menu'), 'sidebar menu', { width: 44, height: 32 });
      await expectTapArea(page.locator('.VPLocalNavOutlineDropdown > button'), 'outline dropdown', {
        width: 44,
        height: 32,
      });
    });

    test('the breadcrumb links are 32px tall', async ({ page }) => {
      await openPage(page, TOPIC_PAGE, width);
      const links = page.locator('.type-breadcrumb a');
      expect(await links.count()).toBeGreaterThan(0);
      for (const link of await links.all()) {
        await expectTapArea(link, `breadcrumb ${await link.textContent()}`, { height: 32 });
      }
    });

    test('the Copy Markdown pills on the chip row are 44px tall', async ({ page }) => {
      await openPage(page, TOPIC_PAGE, width);
      await page.locator('.type-actions .copy-markdown[data-ready]').waitFor();
      await expectTapArea(page.locator('.type-actions .copy-markdown-main'), 'Copy Markdown', { height: 44 });
      await expectTapArea(page.locator('.type-actions .copy-markdown-options'), 'More Markdown options', {
        height: 44,
      });
    });

    test('the Copy Markdown menu items are 44px tall', async ({ page }) => {
      await openPage(page, TOPIC_PAGE, width);
      await page.locator('.copy-markdown[data-ready]').waitFor();
      await page.getByRole('button', { name: 'More Markdown options' }).click();
      const items = page.locator('.copy-markdown-item');
      await expect(items.first()).toBeVisible();
      for (const item of await items.all()) {
        await expectTapArea(item, `menu item ${await item.textContent()}`, { height: 44 });
      }
    });

    test('the Experimental chip is 44px tall', async ({ page }) => {
      await openPage(page, EXPERIMENTAL_TYPE_PAGE, width);
      await expectTapArea(page.locator('.vp-doc a.type-chip-stability'), 'Experimental chip', { height: 44 });
    });

    test('the page actions beside the Experimental chip are 44px tall', async ({ page }) => {
      await openPage(page, EXPERIMENTAL_TYPE_PAGE, width);
      await page.locator('.type-actions .copy-markdown[data-ready]').waitFor();
      await expectTapArea(page.locator('.type-actions .copy-markdown-main'), 'Copy Markdown', { height: 44 });
      await expectTapArea(page.locator('.type-actions .copy-markdown-options'), 'More Markdown options', {
        height: 44,
      });
      await expectTapArea(page.locator('.type-actions .favorite-star-button'), 'favorite star', { height: 44 });
    });
  });
}

test('the Copy Markdown pills in a row of no chips are 44px tall at 375px', async ({ page }) => {
  // The API overview has the header row with no chips, so its pills are the row's: 32px boxes with a 44px tap area.
  await openPage(page, API_OVERVIEW, 375);
  const control = page.locator('.type-actions .copy-markdown[data-ready]');
  await control.waitFor();
  await expect(page.locator('.copy-markdown')).toHaveCount(1);
  await expectTapArea(control.locator('.copy-markdown-main'), 'Copy Markdown', { height: 44 });
  await expectTapArea(control.locator('.copy-markdown-options'), 'More Markdown options', { height: 44 });
});

test('the Explorer preview options in the phone menu are 32px at 375px', async ({ page }) => {
  await openPage(page, TOPIC_PAGE, 375);
  await page.locator('.VPNavBarHamburger').click();
  const options = page.locator('.VPNavScreen .ExplorerPreviewPicker .explorer-preview-option');
  await expect(options.first()).toBeVisible();
  // The menu fades in; measure it once the transition has finished.
  await expect
    .poll(() => page.locator('.VPNavScreen').evaluate((el) => el.getAnimations({ subtree: true }).length === 0))
    .toBe(true);
  expect(await options.count()).toBe(2);
  for (const option of await options.all()) {
    await expectTapArea(option, `phone menu ${await option.textContent()}`, { width: 32, height: 32 });
  }
});

test('the Explorer preview options in the Settings dropdown are 44px at 800px', async ({ page }) => {
  await openPage(page, TOPIC_PAGE, 800);
  await page.locator('.VPNavBar .settings-trigger').click();
  const options = page.locator('.VPNavBar .SettingsMenu .explorer-preview-option');
  await expect(options.first()).toBeVisible();
  expect(await options.count()).toBe(2);
  for (const option of await options.all()) {
    await expectTapArea(option, `Settings ${await option.textContent()}`, { width: 44, height: 44 });
  }
});
