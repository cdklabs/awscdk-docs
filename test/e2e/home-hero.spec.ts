import { expect, test, type Page } from '@playwright/test';

/**
 * Home page hero: a flat band with a plain-ink title, like the AWS CDK product page.
 *
 * The unit tests pin the frontmatter and the ink contrast; only a browser can prove that the gradient is gone from
 * the title and the band, that the title wraps as intended, and that the primary button takes the product page shape.
 */
const SCHEMES = ['light', 'dark'] as const;
const WIDTHS = [1280, 375] as const;

async function open(page: Page, scheme: (typeof SCHEMES)[number]) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript((s) => window.localStorage.setItem('vitepress-theme-appearance', s), scheme);
  await page.goto('/');
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

for (const scheme of SCHEMES) {
  for (const width of WIDTHS) {
    test.describe(`home hero (${scheme}, ${width})`, () => {
      test.use({ viewport: { width, height: 900 } });

      test('the title, band and button match the flat product-page hero', async ({ page }) => {
        await open(page, scheme);
        const heading = page.locator('.VPHomeHero h1');
        // The two spans render as two lines, so compare the rendered text, not the joined textContent.
        await expect(heading).toBeVisible();
        expect((await heading.innerText()).replace(/\s+/g, ' ').trim()).toBe('AWS Cloud Development Kit API Reference');

        const styles = await page.evaluate(() => {
          const name = document.querySelector('.VPHomeHero .name')!;
          const text = document.querySelector('.VPHomeHero .text')!;
          const band = document.querySelector('.VPHomeHero')!;
          const tagline = document.querySelector('.VPHomeHero .tagline')!;
          const n = getComputedStyle(name);
          const t = getComputedStyle(text);
          return {
            nameImage: n.backgroundImage,
            nameFill: n.webkitTextFillColor,
            nameColor: n.color,
            textColor: t.color,
            nameSize: n.fontSize,
            textSize: t.fontSize,
            bandImage: getComputedStyle(band).backgroundImage,
            bandColor: getComputedStyle(band).backgroundColor,
            taglineColor: getComputedStyle(tagline).color,
          };
        });
        expect(styles.nameImage).toBe('none');
        expect(styles.bandImage).toBe('none');
        expect(styles.nameFill).toBe(styles.nameColor);
        expect(styles.textColor).toBe(styles.nameColor);
        expect(styles.textSize).toBe(styles.nameSize);
        expect(styles.nameSize).toBe(width >= 640 ? '40px' : '32px');
        // The inks the contrast test measures in home-hero.css.
        expect(styles.nameColor).toBe(scheme === 'light' ? 'rgb(15, 20, 26)' : 'rgb(235, 235, 240)');
        expect(styles.taglineColor).toBe(scheme === 'light' ? 'rgb(66, 70, 80)' : 'rgb(198, 198, 205)');
        expect(styles.bandColor).toBe(scheme === 'light' ? 'rgb(246, 246, 249)' : 'rgb(15, 20, 26)');
        await expect(page.locator('.VPHomeHero')).toHaveCSS('padding-bottom', '56px');
        await expect(page.locator('.VPHomeFeatures')).toHaveCSS('padding-top', '32px');
        const tagline = page.locator('.VPHomeHero .tagline');
        await expect(tagline).toHaveCSS('font-size', width >= 640 ? '18px' : '16px');
        await expect(tagline).toHaveCSS('font-weight', '400');

        const button = page.locator('.VPHomeHero .actions .VPButton');
        await expect(button).toHaveCount(1);
        await expect(button).toHaveText('Browse the reference');
        await expect(button).toHaveAttribute('href', /\/v2\/$/);
        await expect(button).toHaveCSS('border-radius', '4px');
        await expect(button).toHaveCSS('font-size', '16px');
        expect((await button.boundingBox())!.height).toBe(44);
      });

      test('the title wraps as intended and the tagline line count fits the width', async ({ page }) => {
        await open(page, scheme);
        const lines = await page.evaluate(() => {
          const count = (el: Element) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
            return tops.size;
          };
          return {
            name: count(document.querySelector('.VPHomeHero .name')!),
            text: count(document.querySelector('.VPHomeHero .text')!),
            tagline: count(document.querySelector('.VPHomeHero .tagline')!),
          };
        });
        expect(lines.name).toBe(width >= 640 ? 1 : 2);
        expect(lines.text).toBe(1);
        expect(lines.tagline).toBe(width >= 640 ? 1 : 2);
      });
    });
  }
}
