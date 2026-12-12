import { expect, test, type Locator, type Page } from '@playwright/test';
import { QUEUE_PAGE } from './fixture.js';

const PREVIEW_KEY = 'cdk-docs-explorer-preview';

async function dismissConsent(page: Page) {
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

async function open(page: Page, stored: Record<string, string> = {}) {
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries as Record<string, string>)) window.localStorage.setItem(key, value);
  }, stored);
  await page.goto(QUEUE_PAGE);
  await dismissConsent(page);
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });

const systemInk = (page: Page, name: 'ButtonText' | 'CanvasText') =>
  page.evaluate((color) => {
    const probe = document.createElement('span');
    probe.style.color = color;
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, name);

const expectSystemInk = async (page: Page, locator: Locator, system: 'ButtonText' | 'CanvasText', what: string) => {
  const [ink, expected] = await Promise.all([
    locator.evaluate((el) => getComputedStyle(el).backgroundColor),
    systemInk(page, system),
  ]);
  expect(ink, `${what} paints in ${system}`).toBe(expected);
};

const expectInkOf = async (icon: Locator, text: Locator, what: string) => {
  const [ink, label] = await Promise.all([
    icon.evaluate((el) => getComputedStyle(el).backgroundColor),
    text.evaluate((el) => getComputedStyle(el).color),
  ]);
  expect(ink, `${what} paints in the text color beside it`).toBe(label);
};

test.describe('Explorer icons in forced colors', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the icons paint in their text color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await expect(rail(page)).toBeVisible();

    // A mask paints through background-color, which forced colors flattens to the canvas. Each glyph takes the
    // system color of the text beside it: ButtonText inside a button, CanvasText next to plain text.
    for (const name of ['Services', 'Framework', 'Packages', 'Favorites']) {
      const button = rail(page).getByRole('button', { name });
      await expectInkOf(button.locator('.explorer-rail-icon'), button.locator('.explorer-rail-label'), `${name} rail icon`);
    }
    await expectInkOf(page.locator('.nav-filter-icon'), page.locator('.nav-filter-input'), 'the search icon');
    await expectSystemInk(page, page.locator('.nav-filter-icon'), 'CanvasText', 'the search icon');
    await expectSystemInk(page, page.locator('.filter-settings-glyph'), 'ButtonText', 'the Filter settings icon');
    await expectInkOf(
      page.locator('.jump-to-current-glyph'),
      page.locator('.sidebar-jump-current-text'),
      'the Locate current page icon',
    );

    // The clear glyph only renders once the filter has text.
    await page.locator('.nav-filter-input').fill('queue');
    await expect(page.locator('.nav-filter-clear-glyph')).toBeVisible();
    await expectSystemInk(page, page.locator('.nav-filter-clear-glyph'), 'ButtonText', 'the clear icon');

    // The settings gear and the theme picker glyphs live in the nav panel.
    await page.locator('.VPNavBar .settings-trigger').click();
    const panel = page.locator('#settings-menu-panel');
    await expect(panel).toBeVisible();
    await expectSystemInk(page, page.locator('.settings-gear'), 'ButtonText', 'the settings gear');
    const panelIcons = panel.locator('.theme-picker-icon');
    await expect(panelIcons.first()).toBeVisible();
    for (const icon of await panelIcons.all()) {
      await expectSystemInk(page, icon, 'ButtonText', 'a theme picker icon');
    }

    // The floating control appears once the page is scrolled.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const backToTop = page.getByRole('button', { name: 'Back to top' });
    await expect(backToTop).toBeVisible();
    await expectSystemInk(page, backToTop.locator('.back-to-top-glyph'), 'ButtonText', 'the back-to-top icon');

    // The same system colors hold in a dark forced-colors theme.
    await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
    for (const name of ['Services', 'Framework', 'Packages', 'Favorites']) {
      const button = rail(page).getByRole('button', { name });
      await expectInkOf(button.locator('.explorer-rail-icon'), button.locator('.explorer-rail-label'), `${name} rail icon`);
    }
    await expectSystemInk(page, page.locator('.nav-filter-icon'), 'CanvasText', 'the search icon in dark forced colors');
  });

  test('the filter history icon paints in its text color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [PREVIEW_KEY]: 'on', 'cdk-docs-explorer-filter-history': '["Queue"]' });
    const glyph = page.locator('.nav-filter-history-glyph');
    await expect(glyph).toBeVisible();
    await expectSystemInk(page, glyph, 'CanvasText', 'the filter history icon');
    await expectInkOf(glyph, page.locator('.nav-filter-history-hint'), 'the filter history icon');
  });

  test('the phone Explorer button compass follows its label', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    const icon = page.locator('.VPLocalNav .menu-glyph');
    await expect(icon).toBeVisible();
    await expectSystemInk(page, icon, 'ButtonText', 'the Explorer button compass');

    // The phone nav screen renders the theme picker without group labels, so its decorative code glyph is visible.
    await page.locator('.VPNavBarHamburger').click();
    const screen = page.locator('.VPNavScreen');
    await expect(screen).toBeVisible();
    const groupGlyph = screen.locator('.theme-picker-group-glyph');
    await expect(groupGlyph).toBeVisible();
    await expectSystemInk(page, groupGlyph, 'CanvasText', 'the phone theme picker group glyph');
    const phoneIcons = screen.locator('.theme-picker-icon');
    await expect(phoneIcons.first()).toBeVisible();
    for (const pickerIcon of await phoneIcons.all()) {
      await expectSystemInk(page, pickerIcon, 'ButtonText', 'a phone theme picker icon');
    }
  });

  test('the Close Explorer icon follows its button text and keeps its focus outline', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await page.locator('.VPLocalNav button.menu').focus();
    await page.keyboard.press('Enter');
    const close = page.getByRole('button', { name: 'Close Explorer' });
    const glyph = close.locator('.explorer-rail-icon');
    await expect(close).toBeFocused();
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme });
      await expect(glyph).toBeVisible();
      await expectInkOf(glyph, close, `the close icon in ${colorScheme} forced colors`);
      await expectSystemInk(page, glyph, 'ButtonText', `the close icon in ${colorScheme} forced colors`);
      await expect(close).toHaveCSS('outline-style', 'solid');
      await expect(close).toHaveCSS('outline-width', '2px');
    }
  });

  test('the filter and Locate icons keep their ink with the preview off', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page);
    await expect(page.locator('.nav-filter-icon'), 'the search icon renders with the preview off').toBeVisible();
    await expectSystemInk(page, page.locator('.nav-filter-icon'), 'CanvasText', 'the search icon with the preview off');
    await expect(page.locator('.jump-to-current-glyph'), 'the Locate icon renders with the preview off').toBeVisible();
    await expectSystemInk(page, page.locator('.jump-to-current-glyph'), 'ButtonText', 'the Locate icon with the preview off');
  });
});
