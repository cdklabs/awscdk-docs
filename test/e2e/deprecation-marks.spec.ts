import { expect, test, type Page } from '@playwright/test';

// Deprecated members and types are marked wherever they are listed, not only on their own row or page: the "On
// this page" outline strikes a deprecated member's name, the hover tooltip and the module type list strike a
// deprecated type's name and add a Deprecated chip. `region_info.FactName.servicePrincipal` is a deprecated member
// of a type that is not deprecated; `region_info.Default` is a deprecated type.
const FACT_NAME_PAGE = '/v2/docs/aws-cdk-lib.region_info.FactName.html';
const REGION_INFO_OVERVIEW_PAGE = '/v2/docs/aws-cdk-lib.region_info-readme.html';
const DEFAULT_LINK = 'a[href$="/aws-cdk-lib.region_info.Default.html"]';

const SCHEMES = ['light', 'dark'] as const;

async function open(page: Page, url: string, scheme: (typeof SCHEMES)[number]): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript((s) => window.localStorage.setItem('vitepress-theme-appearance', s), scheme);
  await page.goto(url);
}

test.describe('deprecation marks', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const scheme of SCHEMES) {
    test(`the outline strikes a deprecated member and only that member (${scheme})`, async ({ page }) => {
      await open(page, FACT_NAME_PAGE, scheme);
      const aside = page.locator('.VPDocAsideOutline');
      await expect(aside).toBeVisible();

      const deprecatedRows = await page.locator('.vp-doc .member-row[data-deprecated="true"]').evaluateAll(
        (rows) => rows.map((r) => r.id),
      );
      expect(deprecatedRows.length).toBeGreaterThan(0);
      const struck = await aside.locator('a.outline-link[data-deprecated="true"]').evaluateAll(
        (links) => links.map((l) => (l as HTMLAnchorElement).hash.slice(1)),
      );
      // Row and outline agree member for member.
      expect(struck.sort()).toEqual(deprecatedRows.sort());

      const entry = aside.locator(`a.outline-link[href="#${deprecatedRows[0]}"]`);
      const name = entry.locator('.outline-name-deprecated');
      await expect(name).toHaveCSS('text-decoration-line', 'line-through');
      // The strike is drawn in the link's own ink, so the entry keeps the link's contrast.
      const [color, strike] = await name.evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.color, style.textDecorationColor];
      });
      expect(strike).toBe(color);
      // A screen reader hears the word; it is never painted.
      const label = entry.locator('.outline-optional-label', { hasText: 'deprecated' });
      await expect(label).toHaveCount(1);
      expect((await label.boundingBox())!.width).toBeLessThanOrEqual(1);
      // Display only: a copied name carries no "deprecated".
      await expect(entry.locator('.outline-deprecated')).toHaveCSS('user-select', 'none');
      // The hover title stays the bare name.
      await expect(entry).not.toHaveAttribute('title', /deprecated/);

      // A member that is not deprecated is not struck.
      const plain = aside.locator('a.outline-link:not([data-deprecated])').first();
      await expect(plain).toBeAttached();
      await expect(plain.locator('.outline-name-deprecated')).toHaveCount(0);
    });

    test(`the module type list strikes a deprecated type and chips it (${scheme})`, async ({ page }) => {
      await open(page, REGION_INFO_OVERVIEW_PAGE, scheme);
      const item = page.locator('.type-list li', { has: page.locator(DEFAULT_LINK) });
      await expect(item).toHaveCount(1);
      await expect(item.locator('code.type-name-deprecated')).toHaveCSS('text-decoration-line', 'line-through');
      const chip = item.locator('.type-kind-deprecated');
      await expect(chip).toHaveText('Deprecated');
      await expect(chip).toBeVisible();

      // A type that is not deprecated has neither mark.
      const plain = page.locator('.type-list li', { has: page.locator('a[href$="/aws-cdk-lib.region_info.FactName.html"]') });
      await expect(plain).toHaveCount(1);
      await expect(plain.locator('.type-name-deprecated, .type-kind-deprecated')).toHaveCount(0);
    });

    test(`the tooltip strikes a deprecated type and chips it (${scheme})`, async ({ page }) => {
      await open(page, REGION_INFO_OVERVIEW_PAGE, scheme);
      const link = page.locator(`.VPDoc ${DEFAULT_LINK}`).first();
      // Scroll first and let the scroll settle: the scroll listener hides a pending tooltip (see type-tooltips.spec).
      await link.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await link.hover();

      const tooltip = page.locator('#api-type-tooltip');
      await expect(tooltip).toHaveAttribute('aria-hidden', 'false', { timeout: 15_000 });
      await expect(tooltip.locator('.type-tooltip-name-deprecated')).toHaveCSS('text-decoration-line', 'line-through');
      const chip = tooltip.locator('.type-tooltip-deprecated');
      await expect(chip).toHaveText('Deprecated');
      await expect(chip).toBeVisible();

      // A type that is not deprecated gets a plain tooltip.
      await page.locator('h1').first().hover();
      await expect(tooltip).toHaveAttribute('aria-hidden', 'true');
      const plain = page.locator('.VPDoc a[href$="/aws-cdk-lib.region_info.FactName.html"]').first();
      await plain.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await plain.hover();
      await expect(tooltip).toHaveAttribute('aria-hidden', 'false', { timeout: 15_000 });
      await expect(tooltip.locator('.type-tooltip-name')).toBeVisible();
      await expect(tooltip.locator('.type-tooltip-name-deprecated, .type-tooltip-deprecated')).toHaveCount(0);
    });
  }
});
