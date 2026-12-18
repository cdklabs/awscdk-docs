import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { CONSTRUCT_PAGE, REPRESENTATIVE_PAGES, TOPIC_PAGE } from './fixture.js';

// Gates WCAG 2.5.8 target size (minimum) across the audited page set.
//
// `target-size` ships DISABLED in axe-core, so it is enabled by name here. The
// main audit runs the default rule set and would never evaluate it.
//
// It carries the `@a11y` tag, so it runs in the accessibility gate and is
// excluded from the browser e2e suite, exactly as the audit is.
test.describe('target size (WCAG 2.5.8) @a11y', () => {
  // Same budget as the audit: an API reference page carries thousands of
  // nodes, and the suite's default timeout is an order of magnitude short.
  test.describe.configure({ timeout: 300_000 });

  for (const pagePath of REPRESENTATIVE_PAGES) {
    test(`every target meets the 24px floor on ${pagePath}`, async ({ page }) => {
      await page.goto(pagePath);

      // Audit the hydrated page: the sidebar controls this rule covers mount
      // client-side, so a server-rendered shell has none of them.
      await expect(page.locator('.VPNav')).toBeVisible();
      const apiSidebar = page.locator('.api-sidebar');
      if (await apiSidebar.count()) {
        await expect(apiSidebar.locator('.api-sidebar-nav')).toBeVisible();
      }

      const results = await new AxeBuilder({ page })
        .options({ rules: { 'target-size': { enabled: true } } })
        .withRules(['target-size'])
        .analyze();

      // Name the offending selector and the size axe measured: a bare count
      // does not say which control shrank.
      const detail = results.violations
        .flatMap((violation) => violation.nodes)
        .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
        .join('\n');

      expect(detail, `target-size violations on ${pagePath}:\n${detail}`).toBe('');
    });
  }

  // The "View as Markdown" row exists only while the menu is open (it is `display: none` otherwise), so the scan
  // above never measures it. Open the menu first, then scan, on desktop and at a phone width where 44px applies.
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 800 }]) {
    test(`the open Copy Markdown menu meets the 24px floor at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(TOPIC_PAGE);
      await expect(page.locator('.VPNav')).toBeVisible();
      await page.locator('.copy-markdown[data-ready]').waitFor();
      await page.getByRole('button', { name: 'More Markdown options' }).click();
      await expect(page.getByRole('menuitem', { name: 'View as Markdown' })).toBeVisible();

      const results = await new AxeBuilder({ page })
        .options({ rules: { 'target-size': { enabled: true } } })
        .withRules(['target-size'])
        .analyze();
      const detail = results.violations
        .flatMap((violation) => violation.nodes)
        .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
        .join('\n');

      expect(detail, `target-size violations with the menu open:\n${detail}`).toBe('');
    });
  }

  // The Explorer's Framework view renders only with that view stored, so the page scans above
  // never measure its fold rows, kind groups or the `Try again` of a failed library chunk; the retry exists only
  // once a chunk fails, and a fold row's retry only while filtering. Scan the view with Core open and with the
  // `constructs` chunk refused, then filtering with the `triggers` chunk refused, on desktop and at a phone width
  // where the drawer applies.
  for (const viewport of [{ width: 1280, height: 900 }, { width: 375, height: 760 }]) {
    test(`the Framework view meets the 24px floor at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript(() => {
        window.localStorage.setItem('cdk-docs-explorer-view', 'framework');
      });
      await page.route(/\/api-sidebar\/chunks\/(constructs|aws-cdk-lib\.triggers)\./, (route) => route.abort());
      await page.goto(CONSTRUCT_PAGE);
      await expect(page.locator('.VPNav')).toBeVisible();
      if (viewport.width < 960) await page.locator('.VPLocalNav button.menu').click();
      const list = page.getByRole('navigation', { name: 'Framework', exact: true });
      await expect(list.getByRole('button', { name: 'Try again' })).toBeVisible();
      const core = list.getByRole('button', { name: /^Core, / });
      await core.click();
      await expect(core).toHaveAttribute('aria-expanded', 'true');

      const scan = async (state: string) => {
        const results = await new AxeBuilder({ page })
          .options({ rules: { 'target-size': { enabled: true } } })
          .withRules(['target-size'])
          .analyze();
        const detail = results.violations
          .flatMap((violation) => violation.nodes)
          .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
          .join('\n');
        expect(detail, `target-size violations in the Framework view ${state} at ${viewport.width}px:\n${detail}`).toBe('');
      };
      await scan('with Core open');

      // While filtering, the failed `Triggers` row carries a retry of its own.
      await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('TriggerProps');
      const triggers = list.getByRole('button', { name: /^Triggers, / });
      await expect(triggers).toHaveAttribute('aria-expanded', 'false');
      const rowRetry = list.locator('.api-sidebar-row-status').getByRole('button', { name: 'Try again' });
      await expect(rowRetry).toBeVisible();
      await scan('while filtering');
      // In the drawer the retry's touch target is a transparent overlay 12px past the text; the row button above
      // is sticky and would paint over an overlay that reached into it, so the line reserves the room. Taps just
      // inside the overlay's top and bottom edges land on the retry.
      if (viewport.width < 960) {
        const hits = await rowRetry.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const at = (y: number) => document.elementFromPoint(r.left + r.width / 2, y) === el;
          return { top: at(r.top - 11), bottom: at(r.bottom + 11) };
        });
        expect(hits).toEqual({ top: true, bottom: true });
      }
    });
  }

  // The Filter settings menu, the status line's hidden-matches button and the end line exist only while the menu is
  // open or a query is active. Scan with the menu open, then with `queue` (the status
  // line with hidden matches) and `construct` (the end line), on desktop and at a phone width.
  for (const viewport of [{ width: 1280, height: 900 }, { width: 375, height: 760 }]) {
    test(`the Filter settings and the filter results meet the 24px floor at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript(() => {
        window.localStorage.setItem('cdk-docs-explorer-view', 'services');
      });
      await page.goto(TOPIC_PAGE);
      await expect(page.locator('.VPNav')).toBeVisible();
      if (viewport.width < 960) await page.locator('.VPLocalNav button.menu').click();

      const scan = async (state: string) => {
        const results = await new AxeBuilder({ page })
          .options({ rules: { 'target-size': { enabled: true } } })
          .withRules(['target-size'])
          .analyze();
        const detail = results.violations
          .flatMap((violation) => violation.nodes)
          .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
          .join('\n');
        expect(detail, `target-size violations ${state} at ${viewport.width}px:\n${detail}`).toBe('');
      };
      const settings = page.getByRole('button', { name: /^Filter settings/ });
      await settings.click();
      await expect(page.getByRole('dialog', { name: 'Filter settings' })).toBeVisible();
      await scan('with the Filter settings open');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'Filter settings' })).toBeHidden();
      const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
      await filter.fill('queue');
      await expect(page.getByRole('button', { name: /^\d+ hidden by settings$/ })).toBeVisible({ timeout: 20_000 });
      await scan('with the status line');
      // In the drawer the status line's 44px touch areas reach 12px up into the filter row. The Filter settings
      // button keeps its whole box, and Show all keeps its touch area below it and to the side of the button.
      if (viewport.width < 960) {
        const showAll = page.locator('.filter-status-line').getByRole('button', { name: 'Show all hidden matches', exact: true });
        const hits = await page.evaluate(() => {
          const button = document.querySelector('.VPSidebar .filter-settings-button')!.getBoundingClientRect();
          const show = [...document.querySelectorAll('.filter-status-line button')].find((el) => el.textContent?.trim() === 'Show all')!;
          const r = show.getBoundingClientRect();
          const count = [...document.querySelectorAll('.filter-status-line button')]
            .find((el) => /hidden by settings$/.test(el.textContent?.trim() ?? ''))!;
          const c = count.getBoundingClientRect();
          const owner = (x: number, y: number) => {
            const el = document.elementFromPoint(x, y);
            if (el?.closest('.filter-settings-button')) return 'settings';
            return el?.closest('button') === show ? 'show all' : 'other';
          };
          return {
            settingsBottom: owner(button.left + button.width / 2, button.bottom - 1),
            showAllBelow: owner(r.left + r.width / 2, r.bottom + 11),
            countBottom: document.elementFromPoint(c.left + 8, c.bottom - 1)?.closest('button') === count ? 'count' : 'other',
          };
        });
        await expect(showAll).toBeVisible();
        expect(hits).toEqual({ settingsBottom: 'settings', showAllBelow: 'show all', countBottom: 'count' });
      }
      await filter.fill('construct');
      await expect(page.getByRole('button', { name: /^\d+ more results? in Packages$/ })).toBeVisible({ timeout: 20_000 });
      await scan('with the end line');
    });
  }

  // The mobile hamburger menu exists only while it is open below 768px, so the page scans above never measure its
  // language and theme rows. Open it at a phone width, then scan only the menu.
  test('the open mobile menu meets the 24px floor at 375px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.VPNav')).toBeVisible();
    await page.locator('.VPNavBarHamburger').click();
    await expect(page.locator('.VPNavScreen .ThemePicker')).toBeVisible();
    // The menu fades in; scan it once the transition has finished, not at partial opacity.
    await expect.poll(() => page.locator('.VPNavScreen').evaluate((el) => el.getAnimations({ subtree: true }).length === 0 && getComputedStyle(el).opacity === '1')).toBe(true);

    const results = await new AxeBuilder({ page })
      .include('.VPNavScreen')
      .options({ rules: { 'target-size': { enabled: true } } })
      .withRules(['target-size'])
      .analyze();
    const detail = results.violations
      .flatMap((violation) => violation.nodes)
      .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
      .join('\n');

    expect(detail, `target-size violations with the mobile menu open:\n${detail}`).toBe('');
  });

  // Across 768-1279px the bar's language options keep only 4px side padding, and below 1100px TypeScript paints
  // just "TS", so the narrowest option there is two letters wide. The page scans above run at the default width,
  // where neither applies. Scan the bar's picker in both states.
  for (const width of [1000, 1100]) {
    test(`the bar's language options meet the 24px floor at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(TOPIC_PAGE);
      const picker = page.locator('.VPNavBar .language-toggle');
      await expect(picker).toBeVisible();

      const results = await new AxeBuilder({ page })
        .include('.VPNavBar .language-toggle')
        .options({ rules: { 'target-size': { enabled: true } } })
        .withRules(['target-size'])
        .analyze();
      const detail = results.violations
        .flatMap((violation) => violation.nodes)
        .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
        .join('\n');

      expect(detail, `target-size violations in the bar's language picker at ${width}px:\n${detail}`).toBe('');
      // axe passes a target it could not measure, so check the narrowest option directly too.
      const widths = await picker.getByRole('radio').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
      expect(widths).toHaveLength(5);
      expect(Math.min(...widths)).toBeGreaterThanOrEqual(24);
    });
  }

  // The Favorites view's row and heading buttons exist only with that view and
  // favorites stored, so the page scans above never measure
  // them. Its menu exists only while open.
  for (const width of [1280, 375]) {
    test(`the Favorites view meets the 24px floor at ${width}px`, async ({ page }) => {
      await page.addInitScript(() => {
        window.localStorage.setItem('cdk-docs-explorer-view', 'favorites');
        window.localStorage.setItem(
          'cdk-docs:favourites',
          JSON.stringify([
            { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
            { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
            { path: '/v2/docs/constructs.Construct', title: 'Construct' },
          ]),
        );
      });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(TOPIC_PAGE);
      await expect(page.locator('.VPNav')).toBeVisible();
      if (width < 960) {
        await page.locator('.VPLocalNav button.menu').click();
      }
      await expect(page.locator('.favorites-static-heading')).toBeVisible();

      const scan = async (include: string) => {
        const results = await new AxeBuilder({ page })
          .include(include)
          .options({ rules: { 'target-size': { enabled: true } } })
          .withRules(['target-size'])
          .analyze();
        return results.violations
          .flatMap((violation) => violation.nodes)
          .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
          .join('\n');
      };

      // The rows and headings with nothing open. An open menu covers the rows
      // under it, which axe reads as an obscured target, so the menu is
      // measured on its own below.
      const rows = await scan('.favorites-section');
      expect(rows, `target-size violations on the Favorites rows at ${width}px:\n${rows}`).toBe('');

      // The drag handle is aria-hidden and not focusable, so axe skips it: its
      // own area is measured here instead.
      if (width >= 960) {
        const grip = await page
          .locator('.favorites-section .favorites-handle')
          .first()
          .evaluate((el) => {
            const own = el.getBoundingClientRect();
            const area = getComputedStyle(el, '::before');
            // The overlay's offsets are negative where it reaches past the
            // handle, so they are subtracted. A positive inset shrinks the
            // target instead, and must not read as growth.
            return {
              width: Math.max(own.width, own.width - parseFloat(area.left) - parseFloat(area.right)),
              height: Math.max(own.height, own.height - parseFloat(area.top) - parseFloat(area.bottom)),
            };
          });
        expect(grip.width).toBeGreaterThanOrEqual(24);
        expect(grip.height).toBeGreaterThanOrEqual(24);
      }

      const row = page.locator('.favorites-section .favorites-item').first();
      await row.getByRole('button', { name: /^Actions for / }).click();
      await expect(row.getByRole('menu')).toBeVisible();
      const menu = await scan('.favorites-menu');
      expect(menu, `target-size violations in the row menu at ${width}px:\n${menu}`).toBe('');

      // Below 960px the touch area comes from an overlay, which axe reads from
      // the box, so the overlay's own height is measured here. It matches the
      // row's 44px, so it reaches neither the row above nor the row below.
      if (width < 960) {
        const overlay = await row
          .getByRole('button', { name: /^Actions for / })
          .evaluate((el) => getComputedStyle(el, '::before').height);
        expect(parseFloat(overlay)).toBeCloseTo(44, 0);
        expect((await row.boundingBox())!.height).toBeCloseTo(44, 0);

        // Reorder mode draws controls of its own: a bar with Done, and an
        // arrow pair on every row and named heading.
        await page.keyboard.press('Escape');
        await page.locator('.favorites-section').getByRole('button', { name: 'Reorder' }).click();
        await expect(page.getByRole('group', { name: 'Reorder favorites' })).toBeVisible();
        const reorder = await scan('.favorites-section');
        expect(reorder, `target-size violations in Reorder mode at ${width}px:\n${reorder}`).toBe('');
      }
    });
  }

  // The sidebar filter's hint button exists only while a query is active and the symbol index has loaded, so the
  // scans above (empty filter) never evaluate it.
  test('the filter hint button meets target size and contrast while a query is active', async ({ page }) => {
    // The hint needs the symbol index, so holding its fetch shows the header with a query active and no hint yet.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/symbols\.[^/]+$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(TOPIC_PAGE);
    await expect(page.locator('.VPNav')).toBeVisible();
    await expect(page.locator('.api-sidebar .api-sidebar-nav')).toBeVisible();

    const headerHeight = () =>
      page.evaluate(() => document.querySelector('.VPSidebar .sidebar-header')!.getBoundingClientRect().height);

    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('Queue');
    // The filter's result line is a row of its own, shown whenever a query is active.
    await expect(page.locator('.filter-status-line')).toContainText(/\d+ match/);
    await expect(page.locator('.nav-filter-hint').getByRole('button')).toHaveCount(0);
    const withoutHint = await headerHeight();
    release();
    await expect(page.locator('.nav-filter-hint').getByRole('button')).toBeVisible();

    // The status row is reserved at 24px, so showing the hint must not grow the pinned header (a taller header
    // would cover the tree targets under it).
    expect(await headerHeight()).toBe(withoutHint);

    // Scoped to the hint. With a query active the tree pins group headings under the header, and a tree link scrolled
    // under them is reported as obscured. The height check above shows the hint does not cause that.
    // The hint's label sits on a muted token, so contrast is checked in both themes.
    const scan = async () => {
      const results = await new AxeBuilder({ page })
        .include('.nav-filter-hint')
        .options({ rules: { 'target-size': { enabled: true } } })
        .withRules(['target-size', 'color-contrast'])
        .analyze();
      return results.violations
        .flatMap((violation) => violation.nodes)
        .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
        .join('\n');
    };

    const lightDetail = await scan();
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    const darkDetail = await scan();
    const detail = [lightDetail && `light:\n${lightDetail}`, darkDetail && `dark:\n${darkDetail}`]
      .filter(Boolean)
      .join('\n');

    expect(detail, `axe violations on the filter hint:\n${detail}`).toBe('');
  });

  // Reorder mode runs on any screen with no hover, not only on narrow ones,
  // and the wide layout differs: the heading, New group and Reorder share one
  // line instead of wrapping. The scan above never reaches it, being inside
  // the narrow branch.
  test.describe('wide touch screen', () => {
    test.use({ viewport: { width: 1280, height: 900 }, hasTouch: true, isMobile: true });

    test('the tools line and Reorder mode meet the 24px floor here too', async ({ page }) => {
      await page.addInitScript(() => {
        window.localStorage.setItem('cdk-docs-explorer-view', 'favorites');
        window.localStorage.setItem(
          'cdk-docs:favourites',
          JSON.stringify([
            { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
            { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
            { path: '/v2/docs/constructs.Construct', title: 'Construct' },
          ]),
        );
      });
      await page.goto(TOPIC_PAGE);
      await expect(page.locator('.favorites-static-heading')).toBeVisible();

      const scanSection = async () => {
        const results = await new AxeBuilder({ page })
          .include('.favorites-section')
          .options({ rules: { 'target-size': { enabled: true } } })
          .withRules(['target-size'])
          .analyze();
        return results.violations
          .flatMap((violation) => violation.nodes)
          .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
          .join('\n');
      };

      // New group and Reorder are gone once the mode is on, so the line they
      // share is scanned first.
      const tools = await scanSection();
      expect(tools, `target-size violations on the tools line at 1280px:\n${tools}`).toBe('');

      // The three of them hold one 288px column, so Reorder must not be
      // pushed past the section's own edge.
      const [section, reorder] = await Promise.all([
        page.locator('.favorites-section').boundingBox(),
        page.locator('.favorites-section .favorites-reorder').boundingBox(),
      ]);
      expect(reorder!.x + reorder!.width).toBeLessThanOrEqual(section!.x + section!.width);

      await page.locator('.favorites-section').getByRole('button', { name: 'Reorder' }).click();
      await expect(page.getByRole('group', { name: 'Reorder favorites' })).toBeVisible();

      const mode = await scanSection();
      expect(mode, `target-size violations in Reorder mode at 1280px:\n${mode}`).toBe('');
    });
  });

  // The Focus mode strip copy of the switch shows only below 1280px, so the page scans above never measure it.
  // Scan it at a phone width with focus mode off and on.
  test('the Focus mode switch in the strip meets the 24px floor at 375px, off and on', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(TOPIC_PAGE);
    await page.locator('.copy-markdown[data-ready]').waitFor();
    const control = page.getByRole('switch', { name: 'Focus mode' }).locator('visible=true');
    for (const state of ['off', 'on']) {
      if (state === 'on') {
        await control.click();
        await expect(control).toHaveAttribute('aria-checked', 'true');
      }
      const results = await new AxeBuilder({ page })
        .include('.focus-mode-row')
        .options({ rules: { 'target-size': { enabled: true } } })
        .withRules(['target-size'])
        .analyze();
      const detail = results.violations
        .flatMap((violation) => violation.nodes)
        .map((node) => `${node.target.join(' ')} — ${node.failureSummary ?? ''}`)
        .join('\n');
      expect(detail, `target-size violations on the Focus mode switch, ${state}:\n${detail}`).toBe('');
    }
  });
});
