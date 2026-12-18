import { expect, test, type Locator, type Page } from '@playwright/test';
import { glyphIcon, TOPIC_PAGE } from './fixture.js';
import { choose, openSettings, radio, settingsGear, settingsGroup } from './settings-panel.js';

// Independent code-block theme: a second
// choice (Light / Same as site / Dark) in the Settings panel behind the
// navbar's gear decouples the code-block colors from the site theme.
// "Same as site" (the
// out-of-the-box state) follows the Site theme — including "Device" —
// because it removes the data attribute and lets VitePress's stock
// `.dark`-keyed rules drive the already-embedded Shiki dual-theme vars.

/** The first highlighted token span that carries both Shiki palettes. */
function tokenSpan(page: Page): Locator {
  return page.locator('.vp-doc pre.vp-code span[style*="--shiki-light"]').first();
}

/** Read the span's own dual-theme palette (from its inline style vars). */
async function tokenPalette(span: Locator): Promise<{ light: string; dark: string }> {
  return span.evaluate((el) => {
    const hexToRgb = (hex: string) => {
      const raw = hex.replace('#', '');
      const h = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
      const channel = (i: number) => parseInt(h.slice(i * 2, i * 2 + 2), 16);
      return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
    };
    const s = getComputedStyle(el);
    return {
      light: hexToRgb(s.getPropertyValue('--shiki-light').trim()),
      dark: hexToRgb(s.getPropertyValue('--shiki-dark').trim()),
    };
  });
}

const siteGroup = (page: Page): Locator => settingsGroup(page, 'Site theme');
const codeGroup = (page: Page): Locator => settingsGroup(page, 'Code theme');

test.describe('independent code-block theme', () => {
  test('the Code theme control cycles Light -> Dark -> Same as site', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await openSettings(page);
    const code = codeGroup(page);
    await expect(code).toBeVisible();

    // Out of the box the code theme is Same as site (follows the site theme).
    await expect(radio(code, 'Same as site')).toBeChecked();

    await choose(code, 'Light');
    await expect(radio(code, 'Light')).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-code-theme', 'light');

    await choose(code, 'Dark');
    await expect(radio(code, 'Dark')).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-code-theme', 'dark');

    // Same as site removes the attribute entirely: back to following the site.
    await choose(code, 'Same as site');
    await expect(radio(code, 'Same as site')).toBeChecked();
    await expect(page.locator('html')).not.toHaveAttribute('data-code-theme');
  });

  test('Same as site follows the Site theme, including Device', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await openSettings(page);
    const span = tokenSpan(page);
    const palette = await tokenPalette(span);
    expect(palette.light).not.toBe(palette.dark);

    // Explicit site light -> light tokens; site dark -> dark tokens.
    await choose(siteGroup(page), 'Light');
    await expect(span).toHaveCSS('color', palette.light);
    await choose(siteGroup(page), 'Dark');
    await expect(span).toHaveCSS('color', palette.dark);

    // Device: the code blocks track the OS preference transitively.
    await page.emulateMedia({ colorScheme: 'light' });
    await choose(siteGroup(page), 'Device');
    await expect(span).toHaveCSS('color', palette.light);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(span).toHaveCSS('color', palette.dark);
  });

  test('decoupling: dark site with light code blocks (and vice-versa)', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await openSettings(page);
    const span = tokenSpan(page);
    const palette = await tokenPalette(span);
    const block = page.locator(".vp-doc div[class*='language-']").first();

    // Site dark + code LIGHT: light tokens on the light surface while the
    // page stays dark.
    await choose(siteGroup(page), 'Dark');
    await choose(codeGroup(page), 'Light');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(span).toHaveCSS('color', palette.light);
    // Light surface stack (--vp-c-bg-alt #f6f6f9 from custom.css).
    await expect(block).toHaveCSS('background-color', 'rgb(246, 246, 249)');

    // Site light + code DARK: the mirror image.
    await choose(siteGroup(page), 'Light');
    await choose(codeGroup(page), 'Dark');
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect(span).toHaveCSS('color', palette.dark);
    // Dark surface stack (--vp-c-bg-alt #0f141a from custom.css).
    await expect(block).toHaveCSS('background-color', 'rgb(15, 20, 26)');
  });

  test('a decoupled choice persists across reloads with no wrong-theme flash window', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await openSettings(page);
    await choose(siteGroup(page), 'Dark');
    await choose(codeGroup(page), 'Light');

    await page.reload();
    // The panel closes on reload; reopen before asserting on the control.
    await openSettings(page);
    // The pre-hydration bootstrap script (config.mts head) re-applies the
    // stored decoupled choice before the theme even hydrates.
    await expect(page.locator('html')).toHaveAttribute('data-code-theme', 'light');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(radio(codeGroup(page), 'Light')).toBeChecked();
    const span = tokenSpan(page);
    const palette = await tokenPalette(span);
    await expect(span).toHaveCSS('color', palette.light);

    // Re-choosing Same as site persists too and re-couples after reload.
    await choose(codeGroup(page), 'Same as site');
    await page.reload();
    await expect(page.locator('html')).not.toHaveAttribute('data-code-theme');
    await openSettings(page);
    await expect(radio(codeGroup(page), 'Same as site')).toBeChecked();
  });

  test('the settings trigger sits level with the search trigger', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    const search = page.locator('.VPNavBar .content-body > .search .nav-search-btn-wait');
    const searchBox = await search.boundingBox();
    const box = await settingsGear(page).boundingBox();
    expect(box!.height).toBeCloseTo(searchBox!.height, 0);
    expect(
      Math.abs(box!.y + box!.height / 2 - (searchBox!.y + searchBox!.height / 2)),
    ).toBeLessThan(2);
  });

  test('the Settings gear mask is the Lucide settings icon', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    expect(await glyphIcon(settingsGear(page).locator('.glyph'))).toBe('settings');
  });

  test('every group is labeled in visible text and every value is text', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await openSettings(page);
    const panel = page.getByRole('dialog', { name: 'Settings', exact: true });
    for (const legend of ['Site theme', 'Code theme', 'Layout']) {
      await expect(panel.getByRole('radiogroup', { name: legend })).toBeVisible();
    }
    await expect(panel.locator('.glyph')).toHaveCount(0);
  });

  test('a stored non-default choice is the one shown chosen on first load', async ({ page }) => {
    // The server renders no choice, so the stored one must appear once the client has read storage.
    await page.goto(TOPIC_PAGE);
    await page.evaluate(() => {
      window.localStorage.setItem('vitepress-theme-appearance', 'dark');
      window.localStorage.setItem('cdk-docs-code-theme', 'light');
    });
    await page.reload();
    await openSettings(page);

    // Exactly one chosen value per group, and it is the stored one.
    await expect(siteGroup(page).locator('input:checked')).toHaveCount(1);
    await expect(radio(siteGroup(page), 'Dark')).toBeChecked();
    await expect(codeGroup(page).locator('input:checked')).toHaveCount(1);
    await expect(radio(codeGroup(page), 'Light')).toBeChecked();
  });
});
