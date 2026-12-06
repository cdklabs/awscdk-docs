import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { TOPIC_PAGE } from './fixture.js';

// The navbar logo is the two-color AWS logo, one cached SVG file that every page references: the file serves both
// color modes, so a cold load fetches it once and no CSS filter repaints it. Asserted on the network, on the served
// file and on the painted pixels.
test.describe('navbar logo: the two-color AWS logo, one cached file', () => {
  const title = (page: Page) => page.locator('.VPNavBarTitle > a.title');
  const logo = (page: Page) => title(page).locator('.nav-site-logo svg');
  const isLogoFile = (url: string) => /\/aws-logo\.svg$/.test(new URL(url).pathname);

  const openIn = async (page: Page, theme: 'light' | 'dark', width = 1280) => {
    await page.addInitScript((t) => localStorage.setItem('vitepress-theme-appearance', t), theme);
    await page.setViewportSize({ width, height: 800 });
    const file = page.waitForResponse((response) => isLogoFile(response.url()));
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

  test('a cold load draws one decorative logo and fetches one logo file', async ({ page }) => {
    const logoRequests: string[] = [];
    page.on('request', (r) => {
      if (/logo/i.test(new URL(r.url()).pathname)) {
        logoRequests.push(new URL(r.url()).pathname);
      }
    });
    await page.goto(TOPIC_PAGE, { waitUntil: 'networkidle' });

    await expect(logo(page)).toHaveCount(1);
    await expect(logo(page)).toBeVisible();
    await expect(title(page).locator('img')).toHaveCount(0);
    await expect(title(page).locator('.nav-site-logo')).toHaveAttribute('aria-hidden', 'true');
    // The link's hidden name says "AWS" once; the hidden logo adds no second one.
    await expect(title(page)).toHaveAccessibleName('AWS CDK Reference');
    // One file for both color modes, referenced and not inlined: the page's HTML carries no logo path data.
    expect(logoRequests).toEqual(['/aws-logo.svg']);
    await expect(logo(page).locator('use')).toHaveAttribute('href', '/aws-logo.svg#aws-logo');
    await expect(logo(page).locator('path')).toHaveCount(0);
  });

  test('the served file is the two-part logo: a currentColor wordmark and an orange smile', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    const file = await page.evaluate(async () => {
      const response = await fetch('/aws-logo.svg');
      const doc = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
      const root = doc.documentElement;
      const part = (name: string) => [...root.querySelectorAll(`[data-rg-logo-part="${name}"]`)];
      return {
        type: response.headers.get('content-type'),
        root: root.nodeName,
        id: root.getAttribute('id'),
        viewBox: root.getAttribute('viewBox'),
        groups: [...root.children].map((child) => child.getAttribute('data-rg-logo-part')),
        wordmark: part('wordmark').map((group) => [group.getAttribute('fill'), group.querySelectorAll('path').length > 0]),
        smile: part('smile').map((group) => [group.getAttribute('fill'), group.querySelectorAll('path').length > 0]),
        // Nothing in the file repaints a part: no style, no filter, no fill below the two groups.
        repaints: root.querySelectorAll('style, filter, [style], [filter], path[fill], path[stroke]').length,
      };
    });

    expect(file.type).toMatch(/^image\/svg\+xml/);
    expect(file.root).toBe('svg');
    expect(file.id).toBe('aws-logo');
    expect(file.viewBox).toBe('0 0 477.88 295.80');
    expect(file.groups).toEqual(['wordmark', 'smile']);
    expect(file.wordmark).toEqual([['currentColor', true]]);
    expect(file.smile).toEqual([['#FF6200', true]]);
    expect(file.repaints).toBe(0);
  });

  for (const [theme, wordmark, bar] of [
    ['light', '22,29,38', '255,255,255'],
    ['dark', '255,255,255', '22,29,38'],
  ] as const) {
    test(`the wordmark paints rgb(${wordmark}) and the smile orange in ${theme} mode, with no filter`, async ({
      page,
    }) => {
      await openIn(page, theme);
      const styles = await logo(page).evaluate((svg) => ({
        color: getComputedStyle(svg).color,
        filters: [svg, svg.parentElement!].map((el) => getComputedStyle(el).filter),
      }));
      expect(styles.color).toBe(`rgb(${wordmark.split(',').join(', ')})`);
      expect(styles.filters).toEqual(['none', 'none']);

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

  for (const width of [1280, 959, 768, 414, 375, 320]) {
    test(`the logo is 57 by 35px, whole and with clear space around it at ${width}px`, async ({ page }) => {
      await openIn(page, 'light', width);
      const box = (await logo(page).boundingBox())!;
      expect(box.width).toBeCloseTo(57, 0);
      expect(box.height).toBeCloseTo(35, 0);

      // The home link clips what leaves it, so the logo is whole only while its box sits inside the link.
      const link = (await title(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(link.x - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(link.x + link.width + 0.5);
      expect(box.y).toBeGreaterThanOrEqual(link.y - 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(link.y + link.height + 0.5);

      // The 64px bar centers the 35px logo. The link's 1px bottom border splits the 29px left over 14 and 15.
      const bar = (await page.locator('.VPNavBar').boundingBox())!;
      expect(bar.height).toBe(64);
      const above = box.y - bar.y;
      const below = bar.y + bar.height - (box.y + box.height);
      expect(above + below).toBeCloseTo(29, 0);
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
    expect((await logo(page).boundingBox())!.height).toBeCloseTo(35, 0);
  });
});
