import { expect, test, type Page } from '@playwright/test';
import { API_OVERVIEW, glyphIcon, SKILLS_PAGE, SQS_OVERVIEW_PAGE, TOPIC_PAGE } from './fixture.js';

// The Copy Markdown split button at the top of the page: the main button copies the page's Markdown twin, the
// options button opens a menu that links the file. Clipboard contents and focus movement are only observable in a
// real browser.
test.describe('Copy Markdown control', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  const twin = TOPIC_PAGE.replace(/\.html$/, '.md');

  // The control is server-rendered, so its buttons exist before Vue hydrates. A click that lands first hits no
  // handler. `data-ready` is set in onMounted, so waiting for it removes the race on a slow runner.
  const open = async (page: Page, path: string = TOPIC_PAGE) => {
    await page.goto(path);
    await page.locator('.copy-markdown[data-ready]').waitFor();
  };

  test('on a page whose row has no chips the control sits in the row, right of the title', async ({ page }) => {
    await open(page, API_OVERVIEW);
    await expect(page.locator('.copy-markdown')).toBeInViewport();
    // The position is a bit field. Test the PRECEDING bit (2) by arithmetic; lint bans bitwise operators.
    const belowHeading = await page.evaluate(() => {
      const control = document.querySelector('.copy-markdown')!;
      const h1 = document.querySelector('.vp-doc h1')!;
      return Math.floor(control.compareDocumentPosition(h1) / Node.DOCUMENT_POSITION_PRECEDING) % 2 === 1;
    });
    expect(belowHeading).toBe(true);
    const control = (await page.locator('.copy-markdown').boundingBox())!;
    const heading = (await page.locator('.vp-doc h1').boundingBox())!;
    expect(control.y).toBeGreaterThanOrEqual(heading.y + heading.height);
  });

  test('on a type page the control is the first action of the chip row', async ({ page }) => {
    // Teleported on hydration, so a selector assertion alone could pass
    // against a copy left behind in `doc-before`.
    await open(page);
    await expect(page.locator('.type-header-row .type-action-copy .copy-markdown')).toHaveCount(1);
    await expect(page.locator('.copy-markdown')).toHaveCount(1);
    await expect(page.locator('.copy-markdown')).toHaveClass(/in-row/);
    // The split button keeps its two parts adjacent, main part first.
    const main = (await page.locator('.copy-markdown-main').boundingBox())!;
    const options = (await page.locator('.copy-markdown-options').boundingBox())!;
    expect(options.x).toBeGreaterThan(main.x);
    expect(Math.abs(options.y - main.y)).toBeLessThanOrEqual(1);
  });

  test('an API page with a row of no chips has the control in that row', async ({ page }) => {
    await open(page, API_OVERVIEW);
    await expect(page.locator('.type-header-row')).toHaveCount(1);
    await expect(page.locator('.type-header-row .type-chip')).toHaveCount(0);
    await expect(page.locator('.type-header-row .type-action-copy .copy-markdown')).toHaveCount(1);
    await expect(page.locator('.copy-markdown')).toHaveClass(/in-row/);
  });

  test('on a module overview the control is the first action of the chip row', async ({ page }) => {
    await open(page, SQS_OVERVIEW_PAGE);
    await expect(page.locator('.type-header-row .type-action-copy .copy-markdown')).toHaveCount(1);
    await expect(page.locator('.copy-markdown')).toHaveCount(1);
    await expect(page.locator('.copy-markdown')).toHaveClass(/in-row/);
  });

  test('a client-side navigation between type pages re-finds the row', async ({ page }) => {
    await open(page);
    await page.locator('.vp-doc a[href$="aws-cdk-lib.aws_sns.TopicBase.html"]').first().click();
    await expect(page.locator('.vp-doc h1')).toHaveText('TopicBase');
    await expect(page.locator('.type-header-row .type-action-copy .copy-markdown')).toHaveCount(1);
    await expect(page.locator('.copy-markdown')).toHaveCount(1);
  });

  test('a client-side navigation to an overview re-finds the overview\'s own row', async ({ page }) => {
    // The row the control was teleported into no longer exists on the new
    // page, so the Teleport has to be re-resolved to the overview's row.
    // Until then it still points at a removed span, which no assertion on the
    // type page can see.
    await open(page);
    await expect(page.locator('.type-header-row .type-action-copy .copy-markdown')).toHaveCount(1);

    await page.locator('.type-breadcrumb a').last().click();
    await expect(page.locator('.vp-doc h1')).toHaveText(/Construct Library/);
    await expect(page.locator('.type-header-row')).toHaveCount(1);

    const control = page.locator('.type-header-row .type-action-copy .copy-markdown');
    await expect(control).toHaveCount(1);
    await expect(control).toBeVisible();
    await expect(page.locator('.copy-markdown')).toHaveCount(1);
    await expect(control).toHaveClass(/in-row/);
  });


  test('a client-side navigation to a page whose row has no chips moves the control into that row', async ({ page }) => {
    // On a client-side navigation the mount is re-resolved to the new page's row. A full load never runs that.
    await open(page);
    await expect(page.locator('.type-header-row .type-action-copy .copy-markdown')).toHaveCount(1);
    await page.evaluate(() => {
      (window as unknown as { __spa?: boolean }).__spa = true;
    });
    await page.evaluate((href) => {
      const a = document.createElement('a');
      a.href = href;
      document.body.appendChild(a);
      a.click();
    }, API_OVERVIEW);
    await expect(page.locator('.type-header-row .type-chip')).toHaveCount(0);
    const control = page.locator('.type-header-row .type-action-copy .copy-markdown');
    await expect(control).toHaveCount(1);
    await expect(page.locator('.copy-markdown')).toHaveCount(1);
    await expect(control).toBeVisible();
    await expect(control).toHaveClass(/in-row/);
    // Still the same document: the navigation stayed client-side.
    expect(await page.evaluate(() => (window as unknown as { __spa?: boolean }).__spa)).toBe(true);
  });
  test('copies the page Markdown and shows Copied, then restores the label', async ({ page, request }) => {
    await open(page);
    const expected = await (await request.get(twin)).text();

    const copy = page.locator('.copy-markdown-main');
    await expect(copy).toHaveText('Copy Markdown');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeVisible();
    await copy.click();

    await expect(copy).toHaveText('Copied');
    await expect(page.locator('.copy-markdown [role="status"]')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);

    await expect(copy).toHaveText('Copy Markdown', { timeout: 5_000 });
    await expect(page.locator('.copy-markdown [role="status"]')).toHaveText('');
  });

  test('a second copy within two seconds re-announces: the live region empties, then fills again', async ({ page }) => {
    await open(page);
    const status = page.locator('.copy-markdown [role="status"]');
    const copy = page.locator('.copy-markdown-main');
    await copy.click();
    await expect(status).toHaveText('Copied');

    // Record every text the live region takes from here on, with a timestamp. A single tick between the empty
    // state and the refill would also log both texts, so the test measures how long the region stayed empty.
    await page.evaluate(() => {
      const node = document.querySelector('.copy-markdown [role="status"]')!;
      const seen: { text: string; at: number }[] = [];
      (window as unknown as { __statusSeen: typeof seen }).__statusSeen = seen;
      new MutationObserver(() => seen.push({ text: node.textContent ?? '', at: performance.now() })).observe(node, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    await copy.click();
    // The region already reads "Copied" from the first click, so wait on the log: the refill has happened only
    // once the observer has seen "Copied" again.
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { __statusSeen: { text: string }[] }).__statusSeen.some((e) => e.text === 'Copied'),
        ),
      )
      .toBe(true);
    const seen = await page.evaluate(
      () => (window as unknown as { __statusSeen: { text: string; at: number }[] }).__statusSeen,
    );
    const emptied = seen.find((entry) => entry.text === '');
    const refilled = seen.filter((entry) => entry.text === 'Copied').pop();
    expect(emptied).toBeDefined();
    expect(refilled).toBeDefined();
    // The component waits 100 ms between the two; allow some timer slack.
    expect(refilled!.at - emptied!.at).toBeGreaterThanOrEqual(80);
  });

  test('a copy that finishes after the reader navigates does not mark the next page', async ({ page }) => {
    // Hold the twin back so the copy is still in flight when the route changes.
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    await page.route(`**${twin}`, async (route) => {
      await gate;
      await route.continue();
    });
    await open(page);
    const copy = page.locator('.copy-markdown-main');
    await copy.click();

    await page.evaluate((href) => {
      const link = document.createElement('a');
      link.href = href;
      document.querySelector('.VPContent')!.appendChild(link);
      link.click();
    }, SQS_OVERVIEW_PAGE);
    await expect(page).toHaveURL(new RegExp(`${SQS_OVERVIEW_PAGE}$`));

    // Log every text the button and the live region take from here on. A retrying assertion would miss a stale
    // "Copied" that the 2 s reset clears inside its 5 s window, but the log keeps it.
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __textSeen: string[] }).__textSeen = seen;
      const read = () => {
        seen.push(document.querySelector('.copy-markdown-main')?.textContent ?? '');
        seen.push(document.querySelector('.copy-markdown [role="status"]')?.textContent ?? '');
      };
      read();
      new MutationObserver(read).observe(document.body, { childList: true, characterData: true, subtree: true });
    });

    const done = page.waitForResponse((response) => response.url().endsWith(twin));
    release();
    await done;
    // Past the 100 ms re-announce delay, so a stale result would have been logged by now.
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => (window as unknown as { __textSeen: string[] }).__textSeen);
    expect(seen).not.toContain('Copied');
    expect(seen).not.toContain('Copy failed');
    expect(await copy.textContent()).toBe('Copy Markdown');
  });

  test('a slow first copy that fails does not overwrite a second copy that succeeded', async ({ page }) => {
    // The first twin request waits behind a gate and then 404s; the second goes through at once.
    // Stub the clipboard so Chromium's own write queue cannot decide the outcome. Each write still waits for its
    // blob, so a failed fetch rejects that write. The real clipboard round trip is covered by the first test.
    await page.addInitScript(() => {
      const win = window as unknown as { __settled: number };
      win.__settled = 0;
      navigator.clipboard.write = async (items) => {
        try {
          await items[0].getType('text/plain');
        } finally {
          win.__settled += 1;
        }
      };
    });
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    let calls = 0;
    await page.route(`**${twin}`, async (route) => {
      calls += 1;
      if (calls === 1) {
        await gate;
        await route.fulfill({ status: 404, body: 'missing' });
      } else {
        await route.continue();
      }
    });
    await open(page);
    const copy = page.locator('.copy-markdown-main');
    await copy.click();
    await copy.click();
    await expect(copy).toHaveText('Copied');

    release();
    // Both writes have settled: the page has handled the 404, so a stale "Copy failed" would be on its way.
    await expect.poll(() => page.evaluate(() => (window as unknown as { __settled: number }).__settled)).toBe(2);
    await page.waitForTimeout(150); // past the 100 ms re-announce delay
    expect(await copy.textContent()).toBe('Copied');
  });

  test('shows Copy failed when the file cannot be fetched and the menu stays usable', async ({ page }) => {
    await page.route(`**${twin}`, (route) => route.fulfill({ status: 404, body: 'missing' }));
    await open(page);

    const copy = page.locator('.copy-markdown-main');
    await copy.click();
    await expect(copy).toHaveText('Copy failed');
    await expect(page.locator('.copy-markdown [role="status"]')).toHaveText('Copy failed');

    await page.getByRole('button', { name: 'More Markdown options' }).click();
    await expect(page.getByRole('menuitem', { name: 'View as Markdown' })).toBeVisible();
  });

  test('the options caret and the new-tab arrow are lucide icons, with the names unchanged', async ({ page }) => {
    await open(page);
    const options = page.getByRole('button', { name: 'More Markdown options' });
    const caret = options.locator('.glyph');
    expect(await glyphIcon(caret)).toBe('chevron-down');
    expect(await caret.boundingBox()).toMatchObject({ width: 16, height: 16 });
    await expect(options).toHaveText('');

    await options.click();
    const item = page.getByRole('menuitem', { name: 'View as Markdown (opens in a new tab)', exact: true });
    await expect(item).toBeVisible();
    const arrow = item.locator('.glyph');
    expect(await glyphIcon(arrow)).toBe('arrow-up-right');
    expect(await arrow.boundingBox()).toMatchObject({ width: 14, height: 14 });
  });

  for (const [mode, stored, width] of [
    ['light', null, 1280],
    ['dark', 'dark', 1280],
    ['light', null, 375],
    ['dark', 'dark', 375],
  ] as const) {
    test(`the split button keeps its width and centers the label in every state, ${mode} at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      if (stored) {
        await page.addInitScript((value) => window.localStorage.setItem('vitepress-theme-appearance', value), stored);
      }
      let fail = false;
      await page.route(`**${twin}`, (route) =>
        fail ? route.fulfill({ status: 404, body: 'missing' }) : route.continue(),
      );
      await open(page);
      await expect(page.locator('html')).toHaveClass(stored ? /\bdark\b/ : /^(?!.*\bdark\b)/);
      const copy = page.locator('.copy-markdown-main');
      const label = copy.locator('.copy-markdown-label');
      const split = page.locator('.copy-markdown-split');
      const options = page.locator('.copy-markdown-options');
      const star = page.locator('.type-header-row .favorite-star-button');
      const measure = async () => {
        const main = (await copy.boundingBox())!;
        // The label's own text run, not the span, which is as wide as the longest label.
        const text = await label.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el.firstChild ?? el);
          const box = range.getBoundingClientRect();
          return { left: box.left, right: box.right };
        });
        return {
          split: (await split.boundingBox())!.width,
          height: main.height,
          options: (await options.boundingBox())!.x,
          star: (await star.boundingBox())!.x,
          left: text.left - main.x,
          right: main.x + main.width - text.right,
          // Read last, so every value above was measured before the label went back to idle. The reserve is an
          // ::after pseudo-element, outside the DOM, so this is only the label showing.
          label: (await label.textContent())?.trim(),
        };
      };
      const idle = await measure();
      expect(idle.height).toBeCloseTo(32, 0);
      await copy.click();
      await expect(copy).toHaveText('Copied');
      // The accessible name is only the current label.
      await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
      const copied = await measure();
      await expect(copy).toHaveText('Copy Markdown', { timeout: 5_000 });
      fail = true;
      await copy.focus();
      await page.keyboard.press('Enter');
      await expect(copy).toHaveText('Copy failed');
      await expect(page.getByRole('button', { name: 'Copy failed', exact: true })).toBeVisible();
      const failed = await measure();
      // Each snapshot was taken before the label went back to idle.
      expect(copied.label).toBe('Copied');
      expect(failed.label).toBe('Copy failed');
      for (const state of [copied, failed]) {
        expect(Math.abs(state.split - idle.split)).toBeLessThanOrEqual(0.5);
        expect(state.height).toBeCloseTo(idle.height, 0);
        expect(Math.abs(state.options - idle.options)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(state.star - idle.star)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(state.left - state.right)).toBeLessThan(1);
      }
      // The focus ring after Enter is a 2px solid outline at a 2px offset.
      await expect(copy).toHaveCSS('outline-style', 'solid');
      await expect(copy).toHaveCSS('outline-width', '2px');
      await expect(copy).toHaveCSS('outline-offset', '2px');
      // The chip row does not scroll sideways.
      const row = page.locator('.type-header-row');
      expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    });
  }

  for (const width of [1280, 375]) {
    test(`the button in a row of no chips keeps its width and height and centers the label in every state at ${width}px`, async ({
      page,
    }) => {
      // The API overview has a row with no chips, so the control is the only thing in it.
      await page.setViewportSize({ width, height: 900 });
      let fail = false;
      await page.route('**/*.md', (route) =>
        fail ? route.fulfill({ status: 404, body: 'missing' }) : route.continue(),
      );
      await open(page, API_OVERVIEW);
      await expect(page.locator('.copy-markdown')).toHaveClass(/in-row/);
      const copy = page.locator('.copy-markdown-main');
      const label = copy.locator('.copy-markdown-label');
      const split = page.locator('.copy-markdown-split');
      const options = page.locator('.copy-markdown-options');
      const measure = async () => {
        const main = (await copy.boundingBox())!;
        const text = await label.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el.firstChild ?? el);
          const box = range.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
        });
        return {
          split: (await split.boundingBox())!.width,
          options: (await options.boundingBox())!.x,
          height: main.height,
          top: text.top - main.y,
          bottom: main.y + main.height - text.bottom,
          left: text.left - main.x,
          right: main.x + main.width - text.right,
          // Read last, so every value above was measured before the label went back to idle. The reserve is an
          // ::after pseudo-element, outside the DOM, so this is only the label showing.
          label: (await label.textContent())?.trim(),
        };
      };
      const idle = await measure();
      // The label is centered top to bottom, within the font's ascent and descent difference.
      expect(Math.abs(idle.top - idle.bottom)).toBeLessThan(3);
      await copy.click();
      await expect(copy).toHaveText('Copied');
      const copied = await measure();
      await expect(copy).toHaveText('Copy Markdown', { timeout: 5_000 });
      fail = true;
      await copy.click();
      await expect(copy).toHaveText('Copy failed');
      const failed = await measure();
      // Each snapshot was taken before the label went back to idle.
      expect(copied.label).toBe('Copied');
      expect(failed.label).toBe('Copy failed');
      for (const state of [copied, failed]) {
        expect(Math.abs(state.height - idle.height)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(state.top - idle.top)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(state.split - idle.split)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(state.options - idle.options)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(state.left - state.right)).toBeLessThan(1);
      }
    });
  }

  test('the options menu follows the keyboard contract', async ({ page }) => {
    await open(page);
    const options = page.getByRole('button', { name: 'More Markdown options' });
    const item = page.getByRole('menuitem', { name: 'View as Markdown' });

    await expect(options).toHaveAttribute('aria-haspopup', 'menu');
    await expect(options).toHaveAttribute('aria-expanded', 'false');
    await expect(item).toBeHidden();

    await options.focus();
    await page.keyboard.press('Enter');
    await expect(options).toHaveAttribute('aria-expanded', 'true');
    await expect(item).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(item).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(item).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(item).toBeHidden();
    await expect(options).toHaveAttribute('aria-expanded', 'false');
    await expect(options).toBeFocused();

    await page.keyboard.press('Space');
    await expect(item).toBeFocused();
  });

  test('Tab and Shift+Tab leave the open menu closed and move focus on', async ({ page }) => {
    await open(page);
    const options = page.getByRole('button', { name: 'More Markdown options' });
    const item = page.getByRole('menuitem', { name: 'View as Markdown' });

    await options.focus();
    await page.keyboard.press('Enter');
    await expect(item).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(item).toBeHidden();
    await expect(options).toHaveAttribute('aria-expanded', 'false');
    // Focus moved on past the control, in document order, and not back to the top of the page.
    expect(
      await page.evaluate(() => {
        const root = document.querySelector('.copy-markdown')!;
        const active = document.activeElement!;
        // Test DOCUMENT_POSITION_FOLLOWING (4) by arithmetic; lint bans bitwise operators.
        const following = Math.floor(root.compareDocumentPosition(active) / Node.DOCUMENT_POSITION_FOLLOWING) % 2 === 1;
        return active !== document.body && !root.contains(active) && following;
      }),
    ).toBe(true);

    await options.focus();
    await page.keyboard.press('Enter');
    await expect(item).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(item).toBeHidden();
    await expect(options).toHaveAttribute('aria-expanded', 'false');
    await expect(options).toBeFocused();
  });

  test('client-side navigation resets the menu and the result', async ({ page }) => {
    await open(page);
    const copy = page.locator('.copy-markdown-main');
    await copy.click();
    await expect(copy).toHaveText('Copied');
    await page.getByRole('button', { name: 'More Markdown options' }).click();
    await expect(page.getByRole('menuitem', { name: 'View as Markdown' })).toBeVisible();

    // Follow an in-site link through the router (no full page load), well inside the 2 s result window.
    await page.evaluate((href) => {
      const link = document.createElement('a');
      link.href = href;
      document.querySelector('.VPContent')!.appendChild(link);
      link.click();
    }, SQS_OVERVIEW_PAGE);
    await expect(page).toHaveURL(new RegExp(`${SQS_OVERVIEW_PAGE}$`));

    await expect(copy).toHaveText('Copy Markdown', { timeout: 1_000 });
    await expect(page.locator('.copy-markdown [role="status"]')).toHaveText('');
    await expect(page.getByRole('menuitem', { name: 'View as Markdown' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'More Markdown options' })).toHaveAttribute('aria-expanded', 'false');
  });

  test('a click outside closes the menu', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'More Markdown options' }).click();
    const item = page.getByRole('menuitem', { name: 'View as Markdown' });
    await expect(item).toBeVisible();

    // A raw mouse click at the page corner: Playwright's element click refuses the nav, which the content overlaps.
    await page.mouse.click(2, 2);
    await expect(item).toBeHidden();
  });

  test('clicking Copy Markdown closes an open menu', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'More Markdown options' }).click();
    const item = page.getByRole('menuitem', { name: 'View as Markdown' });
    await expect(item).toBeVisible();

    await page.locator('.copy-markdown-main').click();
    await expect(item).toBeHidden();
    await expect(page.getByRole('button', { name: 'More Markdown options' })).toHaveAttribute('aria-expanded', 'false');
  });

  test('moving focus outside the control closes the open menu', async ({ page }) => {
    await open(page);
    const options = page.getByRole('button', { name: 'More Markdown options' });
    await options.click();
    await expect(page.getByRole('menuitem', { name: 'View as Markdown' })).toBeVisible();

    // Script moves focus, as a screen reader or the search hotkey would, with no pointer press.
    await page.evaluate(() => {
      const link = document.createElement('a');
      link.href = '#';
      link.id = 'focus-target';
      document.body.appendChild(link);
      link.focus();
    });
    await expect(page.locator('#focus-target')).toBeFocused();
    await expect(page.getByRole('menuitem', { name: 'View as Markdown' })).toBeHidden();
    await expect(options).toHaveAttribute('aria-expanded', 'false');
  });

  test('the menu item opens the Markdown file in a new tab against the e2e server', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'More Markdown options' }).click();
    const item = page.getByRole('menuitem', { name: 'View as Markdown' });
    await expect(item).toHaveAttribute('href', twin);
    await expect(item).toHaveAttribute('target', '_blank');
    await expect(item).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(item).not.toHaveAttribute('download');

    // Clicking is what proves it: the browser must show the file, not save it.
    const downloads: unknown[] = [];
    page.context().on('page', (opened) => opened.on('download', (d) => downloads.push(d)));
    const [tab] = await Promise.all([page.context().waitForEvent('page'), item.click()]);
    await tab.waitForLoadState();
    expect(await tab.locator('body').innerText()).toMatch(/^# /);
    expect(downloads).toHaveLength(0);
  });

  test('activating View as Markdown with the keyboard returns focus to the options button', async ({ page }) => {
    await open(page);
    const options = page.getByRole('button', { name: 'More Markdown options' });
    const popup = page.waitForEvent('popup');
    await options.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await (await popup).close();
    await expect(options).toBeFocused();
  });

  test('Space on the View as Markdown item activates it without scrolling the page', async ({ page }) => {
    await open(page);
    const options = page.getByRole('button', { name: 'More Markdown options' });
    const popup = page.waitForEvent('popup');
    await options.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: 'View as Markdown' })).toBeFocused();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('Space');
    await (await popup).close();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    await expect(options).toBeFocused();
  });

  test('a hand-written page copies its own Markdown twin', async ({ page, request }) => {
    await open(page, SKILLS_PAGE);
    const expected = await (await request.get(SKILLS_PAGE.replace(/\.html$/, '.md'))).text();
    expect(expected.startsWith('# Agent Skills\n')).toBe(true);
    // By class, not by name: the button's name changes with its label.
    const copy = page.locator('.type-header-row .copy-markdown-main');
    await expect(copy).toHaveText('Copy Markdown');
    await copy.click();
    await expect(copy).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
  });

  test('a page outside the page frame shows no control', async ({ page }) => {
    for (const path of ['/', '/no-such-page.html']) {
      await page.goto(path);
      await expect(page.locator('.VPNav')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Copy Markdown' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'More Markdown options' })).toHaveCount(0);
    }
  });

  test('the control is kept out of the search index', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.copy-markdown')).toHaveAttribute('data-pagefind-ignore', '');
  });
});
