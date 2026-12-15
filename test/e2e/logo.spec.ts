import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { TOPIC_PAGE } from './fixture.js';
import { navLogo, navLogoArtBox } from './nav-logo.js';

// The navbar logo is the two-color AWS logo as VitePress's own logo image: one supplied file per color mode, the
// one for the mode shown, and no CSS filter repaints it. Asserted on the network, on the served files and on the
// painted pixels.
test.describe('navbar logo: the two-color AWS logo, one file per color mode', () => {
  const title = (page: Page) => page.locator('.VPNavBarTitle > a.title');
  const logo = navLogo;
  const FILES = { light: '/aws-logo-light.svg', dark: '/aws-logo-dark.svg' } as const;

  const openIn = async (page: Page, theme: 'light' | 'dark', width = 1280) => {
    await page.addInitScript((t) => localStorage.setItem('vitepress-theme-appearance', t), theme);
    await page.setViewportSize({ width, height: 800 });
    const file = page.waitForResponse((response) => new URL(response.url()).pathname === FILES[theme]);
    await page.goto(TOPIC_PAGE);
    if (theme === 'dark') {
      await expect(page.locator('html')).toHaveClass(/dark/);
    } else {
      await expect(page.locator('html')).not.toHaveClass(/dark/);
    }
    await (await file).finished();
  };

  /** Pixels of a PNG screenshot (8-bit RGB or RGBA, not interlaced), as `r,g,b` strings. */
  const pixelsOf = (png: Buffer): string[] => {
    let width = 0;
    let height = 0;
    let channels = 0;
    const packed: Buffer[] = [];
    for (let at = 8; at < png.length; ) {
      const length = png.readUInt32BE(at);
      const type = png.toString('ascii', at + 4, at + 8);
      const body = png.subarray(at + 8, at + 8 + length);
      if (type === 'IHDR') {
        width = body.readUInt32BE(0);
        height = body.readUInt32BE(4);
        channels = body[9] === 6 ? 4 : 3;
        expect([body[8], body[12]], 'an 8-bit PNG that is not interlaced').toEqual([8, 0]);
        expect([2, 6], 'an RGB or RGBA PNG').toContain(body[9]);
      } else if (type === 'IDAT') {
        packed.push(body);
      }
      at += 12 + length;
    }
    const raw = inflateSync(Buffer.concat(packed));
    const stride = width * channels;
    const data = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (stride + 1)];
      for (let x = 0; x < stride; x++) {
        const left = x >= channels ? data[y * stride + x - channels] : 0;
        const up = y > 0 ? data[(y - 1) * stride + x] : 0;
        const corner = x >= channels && y > 0 ? data[(y - 1) * stride + x - channels] : 0;
        const paeth = () => {
          const estimate = left + up - corner;
          const [a, b, c] = [left, up, corner].map((value) => Math.abs(estimate - value));
          return a <= b && a <= c ? left : b <= c ? up : corner;
        };
        const predicted = [0, left, up, Math.floor((left + up) / 2), paeth()][filter];
        data[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + predicted) % 256;
      }
    }
    const pixels: string[] = [];
    for (let at = 0; at < data.length; at += channels) {
      pixels.push(`${data[at]},${data[at + 1]},${data[at + 2]}`);
    }
    return pixels;
  };

  test('a cold load draws one decorative logo image per color mode and shows the one for the mode', async ({
    page,
  }) => {
    const logoRequests: string[] = [];
    page.on('request', (r) => {
      if (/logo/i.test(new URL(r.url()).pathname)) {
        logoRequests.push(new URL(r.url()).pathname);
      }
    });
    await page.goto(TOPIC_PAGE, { waitUntil: 'networkidle' });

    // VitePress's own logo images: no markup of this theme draws the logo. The fixture's base is '/', so src cannot
    // show the base VitePress adds.
    const images = title(page).locator('img.logo');
    await expect(images).toHaveCount(2);
    await expect(title(page).locator('img.logo.light')).toHaveAttribute('src', FILES.light);
    await expect(title(page).locator('img.logo.dark')).toHaveAttribute('src', FILES.dark);
    await expect(title(page).locator('svg, use')).toHaveCount(0);
    await expect(logo(page)).toHaveCount(1);
    await expect(logo(page)).toHaveClass(/\blight\b/);
    // Decorative: the link's hidden name says "AWS" once, and neither image adds a second one.
    for (const image of await images.all()) {
      await expect(image).toHaveAttribute('alt', '');
    }
    await expect(title(page)).toHaveAccessibleName('AWS CDK Reference');
    expect([...new Set(logoRequests)].sort()).toEqual([FILES.dark, FILES.light]);
  });

  test('each served file is the logo alone, 400 by 250 with clear space and no background', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    const files = await page.evaluate(async (paths) => {
      const read = async (path: string) => {
        const response = await fetch(path);
        const text = await response.text();
        const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
        return {
          type: response.headers.get('content-type'),
          root: root.nodeName,
          viewBox: root.getAttribute('viewBox'),
          // The wordmark and the smile, and nothing that paints behind or over them.
          paths: root.querySelectorAll('path').length,
          others: root.querySelectorAll('rect, circle, ellipse, polygon, image, use, filter, mask').length,
          inheritsColor: /currentColor/i.test(text),
        };
      };
      return [await read(paths.light), await read(paths.dark)];
    }, FILES);

    for (const file of files) {
      expect(file.type).toMatch(/^image\/svg\+xml/);
      expect(file.root).toBe('svg');
      expect(file.viewBox).toBe('0 0 400 250');
      expect(file.paths).toBe(2);
      expect(file.others).toBe(0);
      expect(file.inheritsColor).toBe(false);
    }
  });

  for (const [theme, wordmark, bar] of [
    ['light', '0,0,0', '255,255,255'],
    ['dark', '255,255,255', '22,29,38'],
  ] as const) {
    test(`the wordmark paints rgb(${wordmark}) and the smile orange in ${theme} mode, with no filter`, async ({
      page,
    }) => {
      await openIn(page, theme);
      await expect(logo(page)).toHaveCount(1);
      await expect(logo(page)).toHaveAttribute('src', FILES[theme]);
      const filters = await logo(page).evaluate((img) =>
        [img, img.parentElement!].map((el) => getComputedStyle(el).filter),
      );
      expect(filters).toEqual(['none', 'none']);

      // The painted logo: whole pixels of the wordmark color and of the smile's orange, on the bar's background.
      const counts = new Map<string, number>();
      await expect(async () => {
        counts.clear();
        for (const pixel of pixelsOf(await logo(page).screenshot())) {
          counts.set(pixel, (counts.get(pixel) ?? 0) + 1);
        }
        expect(counts.get(wordmark) ?? 0, 'wordmark pixels').toBeGreaterThan(100);
      }).toPass({ timeout: 5000 });
      expect(counts.get('255,98,0') ?? 0, 'smile pixels').toBeGreaterThan(40);
      expect(counts.get(bar) ?? 0, 'bar background pixels').toBeGreaterThan(400);
    });
  }

  for (const [site, canvas, shown] of [
    ['light', 'dark', 'dark'],
    ['dark', 'light', 'light'],
  ] as const) {
    test(`in forced colors a ${canvas} canvas shows the ${shown}-mode file while the site is in ${site} mode`, async ({
      page,
    }) => {
      await page.emulateMedia({ forcedColors: 'active', colorScheme: canvas });
      await page.addInitScript((t) => localStorage.setItem('vitepress-theme-appearance', t), site);
      await page.goto(TOPIC_PAGE);
      await expect(logo(page)).toHaveCount(1);
      await expect(logo(page)).toHaveAttribute('src', FILES[shown]);
    });
  }

  for (const width of [1280, 959, 768, 414, 390, 375, 320]) {
    test(`the logo is 56 by 35px, whole and with clear space around it at ${width}px`, async ({ page }) => {
      await openIn(page, 'light', width);
      // The logo's shapes, without the clear space the file holds around them.
      const box = await navLogoArtBox(page);
      expect(box.width).toBeCloseTo(56, 0);
      expect(box.height).toBeCloseTo(35, 0);

      // The home link clips what leaves it, so the logo is whole only while its box sits inside the link.
      const link = (await title(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(link.x - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(link.x + link.width + 0.5);
      expect(box.y).toBeGreaterThanOrEqual(link.y - 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(link.y + link.height + 0.5);

      // The bar (64px from 960px, 52px below) centers the 35px logo. The link's 1px bottom border splits the rest.
      const bar = (await page.locator('.VPNavBar').boundingBox())!;
      const barHeight = width >= 960 ? 64 : 52;
      expect(bar.height).toBe(barHeight);
      const above = box.y - bar.y;
      const below = bar.y + bar.height - (box.y + box.height);
      expect(above + below).toBeCloseTo(barHeight - 35, 0);
      expect(Math.abs(above - below)).toBeLessThanOrEqual(1);

      // Every other painted part of the row keeps 16px from the logo: the title label and the controls on
      // the right, and the edge of the window on the left.
      const neighbors = await page.evaluate(() => {
        const nodes = [
          document.querySelector('.VPNavBarTitle .nav-site-title-full'),
          ...document.querySelectorAll('.VPNavBar .content-body > *'),
        ];
        return nodes
          .filter((el): el is HTMLElement => el instanceof HTMLElement)
          .map((el) => ({ name: el.className.split(' ')[0] || el.tagName, box: el.getBoundingClientRect() }))
          .filter(({ box: b }) => b.width > 0 && b.height > 0)
          .map(({ name, box: b }) => ({ name, left: b.left }));
      });
      expect(neighbors.length).toBeGreaterThan(0);
      for (const neighbor of neighbors) {
        expect(neighbor.left - (box.x + box.width), `${neighbor.name} at ${width}px`).toBeGreaterThanOrEqual(16);
      }
      expect(box.x).toBeGreaterThanOrEqual(16);
    });
  }

  test('on a phone the home link is at least 44px high around the 35px logo', async ({ page }) => {
    await openIn(page, 'light', 375);
    const link = (await title(page).boundingBox())!;
    expect(Math.round(link.height)).toBeGreaterThanOrEqual(44);
    expect(Math.round(link.width)).toBeGreaterThanOrEqual(44);
    expect((await navLogoArtBox(page)).height).toBeCloseTo(35, 0);
  });
});
