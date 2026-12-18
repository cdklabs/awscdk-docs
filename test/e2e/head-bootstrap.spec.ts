import { expect, test, type Page } from '@playwright/test';
import { CONSTRUCT_PAGE, QUEUE_PAGE } from './fixture.js';

// The inline scripts in every page's <head> re-apply stored choices before first paint. With every script bundle
// blocked the app never starts, so whatever is on <html> here can only have come from those inline scripts.
async function openWithoutBundles(page: Page, stored: Record<string, string>, path = QUEUE_PAGE): Promise<void> {
  await page.route('**/*.js', (route) => route.abort());
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, stored);
  await page.goto(path);
}

test.describe('pre-paint head scripts', () => {
  test('the app does not start when the bundles are blocked', async ({ page }) => {
    await openWithoutBundles(page, {});
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await page.evaluate(() => !('__VP_SITE_DATA__' in window))).toBe(true);
  });

  test('a stored code theme sets data-code-theme', async ({ page }) => {
    await openWithoutBundles(page, { 'cdk-docs-code-theme': 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-code-theme', 'dark');
  });

  test('a stored density sets data-density', async ({ page }) => {
    await openWithoutBundles(page, { 'cdk-docs-density': 'compact' });
    await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  });

  for (const [foldout, path] of [['details.member-disclosure', QUEUE_PAGE], ['details.chain-more', CONSTRUCT_PAGE]]) {
    test(`stored Spacious opens every ${foldout} as the parser inserts it`, async ({ page }) => {
      // Counted at DOMContentLoaded, before the head script's own sweep then: this listener is registered first.
      await page.addInitScript((sel) => {
        document.addEventListener('DOMContentLoaded', () => {
          const all = [...document.querySelectorAll<HTMLDetailsElement>(sel)];
          (window as unknown as { foldouts: number[] }).foldouts = [all.length, all.filter((d) => !d.open).length];
        });
      }, foldout);
      await openWithoutBundles(page, { 'cdk-docs-density': 'spacious' }, path);
      await expect(page.locator('html')).toHaveAttribute('data-density', 'spacious');
      const [count, closed] = await page.evaluate(() => (window as unknown as { foldouts: number[] }).foldouts);
      expect(count).toBeGreaterThan(0);
      expect(closed).toBe(0);
    });
  }

  test('with nothing stored the Explorer shows Services, and no attribute of the old switch is set', async ({ page }) => {
    await openWithoutBundles(page, {});
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-explorer-view', 'services');
    await expect(html).not.toHaveAttribute('data-explorer-collapsed');
    await expect(html).not.toHaveAttribute('data-explorer-preview');
  });

  test('a stored package grouping of the old sidebar selects Packages, expanded, before the app starts', async ({ page }) => {
    await openWithoutBundles(page, {
      'cdk-docs-nav-style': 'package',
      'cdk-docs-explorer-collapsed': 'on',
      'cdk-docs:sidebar-expanded:v1:package': '[]',
    });
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-explorer-view', 'packages');
    await expect(html).not.toHaveAttribute('data-explorer-collapsed');
    await expect(html).not.toHaveAttribute('data-explorer-preview');
    // The head script writes only what first paint needs; the app removes the old keys once it starts.
    const stored = await page.evaluate(() => ({ ...localStorage }));
    expect(stored).toEqual({
      'cdk-docs-explorer-view': 'packages',
      'cdk-docs-nav-style': 'package',
      'cdk-docs:sidebar-expanded:v1:package': '[]',
    });
  });

  test('a stored collapsed Explorer list sets data-explorer-collapsed', async ({ page }) => {
    await openWithoutBundles(page, {
      'cdk-docs-explorer-preview': 'on',
      'cdk-docs-explorer-view': 'packages',
      'cdk-docs-explorer-collapsed': 'on',
    });
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-preview');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'packages');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
  });

  test('unknown stored values set nothing, and an unknown view falls back to Services', async ({ page }) => {
    await openWithoutBundles(page, {
      'cdk-docs-code-theme': 'sepia',
      'cdk-docs-density': 'cozy',
      'cdk-docs-explorer-view': 'api',
      'cdk-docs-explorer-collapsed': 'true',
    });
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-explorer-view', 'services');
    await expect(html).not.toHaveAttribute('data-code-theme');
    await expect(html).not.toHaveAttribute('data-density');
    await expect(html).not.toHaveAttribute('data-explorer-collapsed');
  });
});
