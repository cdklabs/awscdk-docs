import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE, TOPIC_PAGE } from './fixture.js';

// The filter box keeps a history of the filters the reader acted on and recalls it with Up and Down. A filter is
// recorded when Enter opens a match, when the box loses focus, or when the page is hidden, never while typing; Escape
// and the `×` button record nothing.
const HISTORY_KEY = 'cdk-docs-explorer-filter-history';
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const SCHEMES = ['light', 'dark'] as const;
const HINT = 'Filter';
const PLAIN = 'Filter navigation…';

interface OpenOptions {
  scheme?: (typeof SCHEMES)[number];
  history?: string[];
  path?: string;
  noFinePointer?: boolean;
}

async function open(page: Page, { scheme = 'light', history, path = TOPIC_PAGE, noFinePointer = false }: OpenOptions = {}) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(
    (seed) => {
      // Seed once per test, so a navigation inside the test does not reset what the page stored.
      if (!window.sessionStorage.getItem('seeded')) {
        window.sessionStorage.setItem('seeded', '1');
        window.localStorage.setItem('vitepress-theme-appearance', seed.scheme);
        window.localStorage.setItem(seed.previewKey, 'on');
        if (seed.history) window.localStorage.setItem(seed.key, JSON.stringify(seed.history));
      }
      if (seed.noFinePointer) {
        const real = window.matchMedia.bind(window);
        window.matchMedia = (query: string) =>
          query === '(any-pointer: fine)' ? ({ ...real(query), matches: false } as MediaQueryList) : real(query);
      }
    },
    { scheme, history, key: HISTORY_KEY, previewKey: PREVIEW_KEY, noFinePointer },
  );
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
  await expect(page.locator('.nav-filter-input')).toBeAttached();
  // The input is server-rendered; the Filter settings button renders only after mount, so wait for it before any
  // assertion that the server-rendered page would already pass.
  await expect(page.getByRole('button', { name: /^Filter settings/ })).toBeAttached();
}

const input = (page: Page) => page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
const stored = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), HISTORY_KEY);
const historyHint = (page: Page) => page.locator('.nav-filter-history-hint');
const announcement = (page: Page) => page.locator('.nav-filter-box [aria-live="polite"]');

// Somewhere to click that is not a control: the page title.
const clickAway = (page: Page) => page.locator('.vp-doc h1').first().click();

for (const scheme of SCHEMES) {
  test.describe(`filter history (${scheme})`, () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('Enter on a match records the filter', async ({ page }) => {
      await open(page, { scheme });
      await input(page).fill('Queue');
      await input(page).press('Enter');
      await expect(page).toHaveURL(/aws-cdk-lib\.aws_sqs\.Queue/);
      await expect.poll(() => stored(page)).toBe('["Queue"]');
    });

    test('losing focus records an active filter, and a below-minimum one is not recorded', async ({ page }) => {
      await open(page, { scheme });
      await input(page).fill('Q');
      await clickAway(page);
      expect(await stored(page)).toBeNull();
      await input(page).fill('Queue');
      await clickAway(page);
      expect(await stored(page)).toBe('["Queue"]');
    });

    test('Escape and the clear button record nothing', async ({ page }) => {
      await open(page, { scheme });
      await input(page).fill('Queue');
      await input(page).press('Escape');
      await clickAway(page);
      expect(await stored(page)).toBeNull();

      await input(page).fill('Queue');
      // Hold the press: focus must stay in the input, so clearing is not a loss of focus.
      const clear = await page.getByRole('button', { name: 'Clear filter' }).boundingBox();
      await page.mouse.move(clear!.x + clear!.width / 2, clear!.y + clear!.height / 2);
      await page.mouse.down();
      await expect(input(page)).toBeFocused();
      await page.mouse.up();
      await expect(input(page)).toHaveValue('');
      await expect(input(page)).toBeFocused();
      await clickAway(page);
      expect(await stored(page)).toBeNull();
    });

    for (const modifier of ['Shift', 'Control', 'Alt', 'Meta']) {
      test(`${modifier}+ArrowUp keeps the browser default`, async ({ page }) => {
        await open(page, { scheme, history: ['Bucket'] });
        await input(page).fill('Queue');
        await input(page).press(`${modifier}+ArrowUp`);
        await expect(input(page)).toHaveValue('Queue');
      });
    }

    test('Up while an IME composes keeps the text', async ({ page }) => {
      await open(page, { scheme, history: ['Bucket'] });
      await input(page).fill('Queue');
      const up = (isComposing: boolean) =>
        input(page).evaluate((el, composing) => {
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', isComposing: composing, bubbles: true, cancelable: true }));
        }, isComposing);
      await up(true);
      await expect(input(page)).toHaveValue('Queue');
      await up(false);
      await expect(input(page)).toHaveValue('Bucket');
    });

    test('pagehide records the active filter', async ({ page }) => {
      await open(page, { scheme });
      await input(page).fill('Queue');
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      expect(await stored(page)).toBe('["Queue"]');
    });

    test('a keyboard clear records nothing, and tabbing out of the box records', async ({ page }) => {
      await open(page, { scheme });
      await input(page).fill('Queue');
      await input(page).press('Tab');
      await expect(page.getByRole('button', { name: 'Clear filter' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(input(page)).toBeFocused();
      await expect(input(page)).toHaveValue('');
      await clickAway(page);
      expect(await stored(page)).toBeNull();

      await input(page).fill('Queue');
      await input(page).press('Tab');
      await page.keyboard.press('Tab');
      await expect.poll(() => stored(page)).toBe('["Queue"]');
    });

    test('typing with pauses while the box keeps focus records nothing', async ({ page }) => {
      await open(page, { scheme });
      await input(page).pressSequentially('Queue', { delay: 300 });
      await page.waitForTimeout(1000);
      await expect(input(page)).toBeFocused();
      expect(await stored(page)).toBeNull();
    });

    test('a click on a result row records the query', async ({ page }) => {
      await open(page, { scheme });
      await input(page).fill('QueuePolicy');
      const row = page.locator('.VPSidebar a').filter({ hasText: /^QueuePolicy$/ }).first();
      await row.click();
      await expect.poll(() => stored(page)).toBe('["QueuePolicy"]');
    });

    test('Up and Down walk the history and come back to the empty box', async ({ page }) => {
      await open(page, { scheme, history: ['Bucket', 'Queue'] });
      await expect(input(page)).toHaveAttribute('placeholder', HINT);
      await input(page).focus();

      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Bucket');
      await expect(announcement(page)).toHaveText('Bucket, 1 of 2');
      // The list filters at once, as for typed text.
      await expect(page.locator('.nav-filter-hint')).toContainText('Enter opens');

      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Queue');
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Queue');
      // During a recall, Up at the oldest entry is swallowed: the caret stays at the end.
      expect(await input(page).evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(5);

      await input(page).press('ArrowDown');
      await expect(input(page)).toHaveValue('Bucket');
      await input(page).press('ArrowDown');
      await expect(input(page)).toHaveValue('');
      await expect(announcement(page)).toHaveText('Back to your text');
    });

    test('Down after a recall brings back the text the reader typed', async ({ page }) => {
      await open(page, { scheme, history: ['Bucket', 'Queue'] });
      await input(page).fill('Que');
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Bucket');
      await input(page).press('ArrowDown');
      await expect(input(page)).toHaveValue('Que');
      // The caret sits at the end of a recalled text.
      await input(page).press('ArrowUp');
      expect(await input(page).evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([6, 6]);
    });

    test('the history hint shows in the empty box, gives way to the clear button, and a press focuses the input', async ({ page }) => {
      await open(page, { scheme, history: ['Bucket'] });
      await expect(input(page)).toHaveAttribute('placeholder', HINT);
      await expect(historyHint(page)).toHaveText('for history');
      await expect(historyHint(page)).toHaveAttribute('aria-hidden', 'true');
      await expect(historyHint(page).locator('.glyph-history')).toHaveCSS('width', '16px');
      const color = await page.locator('.nav-filter-box').evaluate((box) => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--vp-c-text-2)';
        box.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      });
      await expect(historyHint(page)).toHaveCSS('color', color);

      await historyHint(page).click({ force: true });
      await expect(input(page)).toBeFocused();
      // A press on the magnifier also falls through to the box.
      await clickAway(page);
      await page.locator('.nav-filter-icon').click({ force: true });
      await expect(input(page)).toBeFocused();

      await input(page).press('Q');
      await expect(historyHint(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Clear filter' })).toBeVisible();
      await page.getByRole('button', { name: 'Clear filter' }).click();
      await expect(historyHint(page)).toBeVisible();
    });

    test('entries another tab adds show on the next focus and recall', async ({ page }) => {
      await open(page, { scheme });
      await expect(input(page)).toHaveAttribute('placeholder', PLAIN);
      await page.evaluate((key) => window.localStorage.setItem(key, '["Topic"]'), HISTORY_KEY);
      await input(page).focus();
      await expect(input(page)).toHaveAttribute('placeholder', HINT);
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Topic');
    });

    test('typing or Escape during a recall ends it, so the next Up starts from the newest entry', async ({ page }) => {
      await open(page, { scheme, history: ['Bucket', 'Queue'] });
      await input(page).focus();
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Bucket');
      await input(page).press('x');
      await expect(input(page)).toHaveValue('Bucketx');
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Bucket');
      await input(page).press('ArrowDown');
      await expect(input(page)).toHaveValue('Bucketx');

      await input(page).press('ArrowUp');
      await input(page).press('Escape');
      await expect(input(page)).toHaveValue('');
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Bucket');
    });

    test('leaving the box ends a recall, so the next Up reads the history again', async ({ page }) => {
      await open(page, { scheme, history: ['Bucket', 'Queue'] });
      await input(page).focus();
      await input(page).press('ArrowUp');
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Queue');
      await clickAway(page);
      expect(await stored(page)).toBe('["Queue","Bucket"]');
      await input(page).focus();
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Bucket');
    });

    test('Up and Down that would change nothing keep the browser caret move', async ({ page }) => {
      await open(page, { scheme, history: ['Queue'] });
      await input(page).fill('Queue');
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Queue');
      expect(await input(page).evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(0);
      await input(page).press('ArrowDown');
      expect(await input(page).evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(5);
    });

    test('with no history the placeholder is plain and Up leaves the text', async ({ page }) => {
      await open(page, { scheme });
      await expect(input(page)).toHaveAttribute('placeholder', PLAIN);
      await expect(historyHint(page)).toHaveCount(0);
      await input(page).focus();
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('');
      await input(page).fill('Queue');
      await input(page).press('ArrowUp');
      await expect(input(page)).toHaveValue('Queue');
    });

    test('the description names the keys only while there is history; the name stays', async ({ page }) => {
      await open(page, { scheme });
      await expect(input(page)).toHaveAccessibleDescription('');
      await input(page).fill('Queue');
      await clickAway(page);
      await expect(input(page)).toHaveAccessibleDescription('Use Up and Down arrows for filter history');
      await expect(input(page)).toHaveAccessibleName('Filter navigation in the sidebar');
    });
  });
}

// The placeholder fits beside the hint: the text is no wider than the input's content box, the input does not
// scroll, and the hint starts after the input on the same line.
async function placeholderFits(page: Page): Promise<void> {
  const fit = await input(page).evaluate((el: HTMLInputElement) => {
    const style = getComputedStyle(el);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const content = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const hint = el.parentElement!.querySelector('.nav-filter-history-hint')!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return {
      text: ctx.measureText(el.placeholder).width,
      content,
      scroll: el.scrollWidth,
      client: el.clientWidth,
      inputRight: box.right,
      hintLeft: hint.left,
      hintLines: el.parentElement!.querySelector('.nav-filter-history-hint span:last-child')!.getClientRects().length,
      sameLine: Math.abs(hint.top + hint.height / 2 - (box.top + box.height / 2)) < 1,
    };
  });
  expect(fit.text).toBeLessThanOrEqual(fit.content);
  expect(fit.scroll).toBeLessThanOrEqual(fit.client);
  expect(fit.hintLeft).toBeGreaterThanOrEqual(fit.inputRight);
  expect(fit.hintLines).toBe(1);
  expect(fit.sameLine).toBe(true);
}

test.describe('filter history hint at 1280', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the hint fits the 288px column', async ({ page }) => {
    await open(page, { history: ['Queue'], path: QUEUE_PAGE });
    await expect(input(page)).toHaveAttribute('placeholder', HINT);
    await placeholderFits(page);
  });

  test('a device with no fine pointer keeps the plain placeholder even with history', async ({ page }) => {
    await open(page, { history: ['Queue'], noFinePointer: true });
    await expect(input(page)).toHaveAttribute('placeholder', PLAIN);
    await expect(historyHint(page)).toHaveCount(0);
  });
});

test.describe('filter history hint in the drawer', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('the hint fits the drawer at 375', async ({ page }) => {
    await open(page, { history: ['Queue'], path: QUEUE_PAGE });
    await page.locator('.VPLocalNav button.menu').click();
    await expect(input(page)).toBeVisible();
    await expect(input(page)).toHaveAttribute('placeholder', HINT);
    await placeholderFits(page);
  });
});

test.describe('filter history hint in the drawer at 320', () => {
  test.use({ viewport: { width: 320, height: 760 } });

  test('the hint fits the drawer at 320', async ({ page }) => {
    await open(page, { history: ['Queue'], path: QUEUE_PAGE });
    await page.locator('.VPLocalNav button.menu').click();
    await expect(input(page)).toBeVisible();
    await expect(input(page)).toHaveAttribute('placeholder', HINT);
    await placeholderFits(page);
  });
});
