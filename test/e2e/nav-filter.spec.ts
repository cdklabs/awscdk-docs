import { expect, test, type Page } from '@playwright/test';
import { apiSidebarAssetPath, glyphIcon, QUEUE_PAGE, refuseCombinedChunks, TOPIC_PAGE } from './fixture.js';
import { topButton } from './sidebar-view.js';

// In-sidebar symbol filter: the filter input sits at
// the top of the sidebar and narrows the API sidebar tree IN PLACE — there is no popup listbox.
// Enter jumps to the best-ranked symbol from the lazily-fetched symbol index.
test.describe('in-sidebar symbol filter', () => {
  // ApiSidebar fetches the skeleton and the page's chunk on mount; wait for it.
  async function waitForSidebar(page: Page) {
    await expect(page.locator('.api-sidebar-nav')).toBeVisible();
  }

  const filterInput = (page: Page) =>
    page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });

  test('typing narrows the API sidebar in place (no popup)', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const sidebar = page.locator('.api-sidebar');
    const input = filterInput(page);
    await expect(input).toBeVisible();

    // Baseline: the SNS-only "Topic" entry is present in the full tree.
    await expect(sidebar.getByText('Topic', { exact: true })).not.toHaveCount(0);

    await input.fill('Queue');

    // The tree is pruned to matching entries plus their ancestor groups
    // (forced open): a Queue entry is shown, the SNS-only "Topic" entry is
    // removed from the tree entirely.
    await expect(sidebar.getByText('Queue', { exact: true }).first()).toBeVisible();
    await expect(sidebar.getByText('Topic', { exact: true })).toHaveCount(0);

    // Narrowing happens in place: no popup listbox may appear.
    await expect(page.locator('#nav-filter-listbox')).toHaveCount(0);

    const hint = page.locator('.nav-filter-hint');
    await expect(hint).toContainText('Enter opens');
    await expect(hint).not.toContainText('Filtering sidebar');
  });

  test('a below-minimum query leaves the sidebar unfiltered and offers no jump', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const sidebar = page.locator('.api-sidebar');
    const input = filterInput(page);
    const before = await sidebar.getByText('Topic', { exact: true }).count();

    await input.fill('Q');

    await expect(sidebar.getByText('Topic', { exact: true })).toHaveCount(before);
    await expect(page.locator('.nav-filter-hint')).toBeEmpty();
    await expect(page.locator('.sidebar-jump-current')).toHaveCount(1);

    await input.fill('Qu');
    await expect(page.locator('.nav-filter-hint')).toContainText('Enter opens');
  });

  test('Enter keeps focus in the filter input', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    await input.fill('Queue');
    await input.press('Enter');

    await expect(page).toHaveURL(/aws-cdk-lib\.aws_sqs\.Queue/);
    await expect(filterInput(page)).toBeFocused();
    await expect(filterInput(page)).toHaveValue('');
  });

  test('the filter sits below the pinned header top edge, clear of the navbar', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);
    await filterInput(page).focus();

    const gap = await page.evaluate(() => {
      const box = document.querySelector('.nav-filter-box')!.getBoundingClientRect();
      const header = document.querySelector('.sidebar-header')!.getBoundingClientRect();
      return box.top - header.top;
    });
    // The pinned header carries 8px of top padding on desktop so the focused
    // filter box's inset ring clears the navbar border it is pinned against.
    // The box therefore starts 8px below the header's box top, not flush with
    // it — a flush box (gap 0) is the crowded state this spacing fixes.
    expect(gap).toBe(8);
  });

  test('Enter jumps to the best-ranked symbol', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    await input.fill('Queue');
    await input.press('Enter');

    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs\.Queue/);
    await expect(page.locator('h1').first()).toContainText('Queue');
  });

  test("a module's name, with or without aws- and aws_, opens its Overview", async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    for (const text of ['sqs', 'aws-sqs', 'aws_sqs']) {
      await input.fill(text);
      await expect(page.locator('.nav-filter-hint-button')).toHaveAccessibleName('Enter opens aws_sqs Overview');
    }
    await input.press('Enter');
    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs-readme/);

    // Two words keep the symbol rule.
    await input.fill('sqs queue');
    await expect(page.locator('.nav-filter-best')).toBeVisible();
    await expect(page.locator('.nav-filter-hint-button')).not.toHaveAccessibleName(/Overview$/);
  });

  test('the module hint waits for the skeleton, so it never shows a symbol first', async ({ page }) => {
    // Hold the skeleton before the page asks for it: `loadApiSidebar` memoizes it, so the filter's module stems
    // wait on this same request. The symbol index is not held, so the symbol rule has an answer the whole time.
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**${apiSidebarAssetPath('sidebar')}`, async (route) => {
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    });
    await page.goto(TOPIC_PAGE);

    const symbols = page.waitForResponse((response) => response.url().endsWith(apiSidebarAssetPath('symbols')));
    const input = filterInput(page);
    await input.fill('sqs');
    // Wait for the whole index body, then two frames, so the filter has read it and rendered: no fixed timeout.
    await (await symbols).finished();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const hint = page.locator('.nav-filter-hint-button');
    // The symbol index is in and the skeleton is not: no hint yet, rather than a symbol that flips to the Overview.
    await expect(hint).toBeHidden();

    release();
    await expect(hint).toHaveAccessibleName('Enter opens aws_sqs Overview');
  });

  test('a module hint cut short keeps Overview whole after the name', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);
    await filterInput(page).fill('aws-sqs');
    const button = page.locator('.nav-filter-hint-button');
    await expect(button).toHaveAccessibleName('Enter opens aws_sqs Overview');
    // Narrow the hint row to 24px less than the hint needs, so only the module's name has to give way.
    await button.evaluate((el) => {
      el.style.maxWidth = `${el.scrollWidth - 24}px`;
    });
    const best = page.locator('.nav-filter-best');
    const suffix = page.locator('.nav-filter-best-suffix');
    expect(await best.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await suffix.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const [buttonBox, suffixBox] = await Promise.all([button.boundingBox(), suffix.boundingBox()]);
    expect(suffixBox!.width).toBeGreaterThan(0);
    expect(suffixBox!.x + suffixBox!.width).toBeLessThanOrEqual(buttonBox!.x + buttonBox!.width + 0.5);
  });

  test('an l1/l2/l3 term selects the construct of that level', async ({ page }) => {
    // The level term is a filter on the symbol index, not a substring of the name: `queue` alone is ambiguous
    // between the L2 `Queue` and the L1 `CfnQueue`, and the level term decides which one Enter resolves to.
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);

    await input.fill('l2 queue');
    await input.press('Enter');
    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs\.Queue/);

    await input.fill('l1 queue');
    await input.press('Enter');
    // Several services define a `CfnQueue`; they tie on rank and name, so the level is what this asserts.
    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_\w+\.CfnQueue/);
  });

  test('a bare level term resolves to a construct of that level', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    await input.fill('l3');
    await input.press('Enter');

    // Every L3 construct in the corpus lives in a `*_patterns` submodule, which is what makes the level
    // assertion possible from the URL alone.
    await expect(page).toHaveURL(/_patterns\./);
  });

  test('Enter prefers a stable module over an alpha one when both match equally', async ({ page }) => {
    // `function` matches the alpha module's `Function` and two aws-cdk-lib ones (CloudFront, Lambda) with the same
    // rank; the complete symbol index ships with the fixture even though none of the pages do, so the URL is the
    // assertion. Which of the two stable constructs wins is not part of this rule.
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    await input.fill('function');
    await input.press('Enter');

    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_\w+\.Function/);
  });

  test('Enter pressed before the symbol index loads still jumps to the best match', async ({ page }) => {
    // Deterministically exercise the race that makes the spec above flaky:
    // the index is fetched lazily on first focus, so an Enter handler that
    // read the index synchronously would no-op or jump to the previously
    // highlighted symbol when Enter arrives before the fetch resolves. Delay
    // the index response so Enter is GUARANTEED to fire while the load is
    // still in flight; the handler must await the load and then rank the query
    // captured at press time.
    await page.route(`**${apiSidebarAssetPath('symbols')}`, async (route) => {
      const response = await route.fetch();
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fulfill({ response });
    });

    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    await input.fill('Queue');
    // The index fetch (kicked off by the focus from fill) is still pending
    // behind the 1.5s delay — this Enter lands mid-load by construction.
    await input.press('Enter');

    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs\.Queue/);
    await expect(page.locator('h1').first()).toContainText('Queue');
  });

  test('Escape clears the query and restores the full sidebar', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const sidebar = page.locator('.api-sidebar');
    const input = filterInput(page);

    await input.fill('Queue');
    await expect(sidebar.getByText('Topic', { exact: true })).toHaveCount(0);

    await input.press('Escape');
    await expect(input).toHaveValue('');
    // The SNS "Topic" entry is back in the tree once the filter is cleared.
    await expect(sidebar.getByText('Topic', { exact: true })).not.toHaveCount(0);
  });

  test('clear button appears with input, clears on click, and refocuses', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const sidebar = page.locator('.api-sidebar');
    const input = filterInput(page);
    const clearButton = page.getByRole('button', { name: 'Clear filter' });

    // Not rendered at all while the input is empty (v-if, not css-hidden).
    await expect(clearButton).toHaveCount(0);

    await input.fill('Queue');
    await expect(clearButton).toBeVisible();
    await expect(sidebar.getByText('Topic', { exact: true })).toHaveCount(0);

    await clearButton.click();

    // Query cleared, full sidebar restored, button gone, input refocused.
    await expect(input).toHaveValue('');
    await expect(sidebar.getByText('Topic', { exact: true })).not.toHaveCount(0);
    await expect(clearButton).toHaveCount(0);
    await expect(input).toBeFocused();
  });

  test('a query with no matches shows the empty state', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    await filterInput(page).fill('zzz-no-such-symbol');

    await expect(
      page.locator('.api-sidebar-status').filter({ hasText: 'No matching entries' }),
    ).toBeVisible();
  });

  test('whitespace-separated terms combine with AND, order-independent', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const sidebar = page.locator('.api-sidebar');
    const input = filterInput(page);

    // "sqs queue": the SQS section satisfies "sqs" and the Queue entry
    // satisfies "queue" — Queue stays, the SNS-only Topic is dropped.
    await input.fill('sqs queue');
    await expect(sidebar.getByText('Queue', { exact: true }).first()).toBeVisible();
    await expect(sidebar.getByText('Topic', { exact: true })).toHaveCount(0);

    // Same result set with the terms reversed.
    await input.fill('queue sqs');
    await expect(sidebar.getByText('Queue', { exact: true }).first()).toBeVisible();
    await expect(sidebar.getByText('Topic', { exact: true })).toHaveCount(0);

    // AND, not OR: terms matching only different services yield nothing.
    await input.fill('sns queue');
    await expect(
      page.locator('.api-sidebar-status').filter({ hasText: 'No matching entries' }),
    ).toBeVisible();
  });

  test('control is visually integrated with the theme search treatment', async ({ page }) => {
    // The filter was restructured from a bare input into a composite
    // control mirroring VitePress's own navbar search button: a flex
    // .nav-filter-box wrapping a decorative magnifier icon, the input,
    // and (while non-empty) the clear button, with the focus treatment
    // moved from the input to the box. Jest never renders the site, so
    // this structural/visual contract is asserted here (AGENTS.md rule
    // on interactive theme features).
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const box = page.locator('.nav-filter-box');
    const icon = box.locator('.nav-filter-icon');
    const input = filterInput(page);

    // The magnifier icon renders inside the box and is decorative only
    // (hidden from assistive tech — the input keeps the aria-label).
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(await glyphIcon(icon)).toBe('search');

    // Resting state: the box shows its gray edge (see the resting-edge test).
    const resting = await box.evaluate((el) => getComputedStyle(el).borderTopColor);

    // Focusing the INPUT highlights the WHOLE box (:focus-within brand
    // border); what this rejects is the input carrying its own
    // border/outline while the box stays inert.
    await input.focus();
    await expect
      .poll(() => box.evaluate((el) => getComputedStyle(el).borderTopColor))
      .not.toBe(resting);
    await expect
      .poll(() => input.evaluate((el) => getComputedStyle(el).outlineStyle))
      .toBe('none');

    // The clear button mounts INSIDE the box (a flex sibling of the
    // input, no longer absolutely positioned over it) and still works
    // through the restructure.
    await input.fill('Queue');
    const clearButton = box.getByRole('button', { name: 'Clear filter' });
    await expect(clearButton).toBeVisible();
    expect(await glyphIcon(clearButton.locator('.glyph'))).toBe('x');
    await clearButton.click();
    await expect(input).toHaveValue('');
  });

  // WCAG 1.4.11: a control shows where it is before it is touched. At rest the box carries a 1px edge in
  // --tb-input-border, the top-bar search button's token (light #656871, dark #a4a4ad), and the box keeps its
  // 40px height and 8px radius.
  for (const scheme of ['light', 'dark'] as const) {
    for (const width of [1280, 375]) {
      test(`at rest the box has a visible gray edge (${scheme}, ${width}px)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.addInitScript((s) => window.localStorage.setItem('vitepress-theme-appearance', s), scheme);
        await page.setViewportSize({ width, height: 800 });
        await page.goto(TOPIC_PAGE);
        if (width < 960) {
          await page.locator('.VPLocalNav button.menu').click();
          await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
        }
        await waitForSidebar(page);
        if (scheme === 'dark') {
          await expect(page.locator('html')).toHaveClass(/\bdark\b/);
        } else {
          await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
        }

        const box = page.locator('.nav-filter-box');
        await expect(box).toBeVisible();
        const expected = scheme === 'dark' ? 'rgb(164, 164, 173)' : 'rgb(101, 104, 113)';
        const style = await box.evaluate((el) => {
          const s = getComputedStyle(el);
          return { color: s.borderTopColor, width: s.borderTopWidth, radius: s.borderTopLeftRadius };
        });
        expect(style).toEqual({ color: expected, width: '1px', radius: '8px' });
        expect((await box.boundingBox())!.height).toBeCloseTo(40, 0);
      });
    }
  }

  test('the box does not move between rest, hover and focus', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);
    const box = page.locator('.nav-filter-box');
    const icon = box.locator('.nav-filter-icon');
    // The border sits inside the box's fixed outer size, so a border change only shows in its contents.
    const rect = async () => {
      const [b, i, f] = await Promise.all([
        box.evaluate((el) => el.getBoundingClientRect().toJSON()),
        icon.evaluate((el) => el.getBoundingClientRect().toJSON()),
        filterInput(page).evaluate((el) => el.getBoundingClientRect().toJSON()),
      ]);
      return [b.x, b.y, b.width, b.height, i.x, i.y, f.x, f.y, f.width, f.height];
    };
    const resting = await box.evaluate((el) => getComputedStyle(el).borderTopColor);
    const rest = await rect();
    await box.hover();
    await expect.poll(() => box.evaluate((el) => getComputedStyle(el).borderTopColor)).not.toBe(resting);
    expect(await rect()).toEqual(rest);
    await filterInput(page).focus();
    await expect.poll(() => box.evaluate((el) => getComputedStyle(el).outlineWidth)).toBe('2px');
    expect(await rect()).toEqual(rest);
  });

  test('focus is visually distinct from hover, not just the same border', async ({ page }) => {
    // WCAG 1.4.11: hover and focus-within shared one 1px border-color
    // declaration, so the focused state and a passing pointer rendered
    // identically. Focus now also draws the theme's 2px inset outline.
    // Computed styles are the only honest way to assert this, so it lives
    // here rather than in Jest.
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const box = page.locator('.nav-filter-box');
    const input = filterInput(page);
    const outlineOf = () =>
      box.evaluate((el) => {
        const s = getComputedStyle(el);
        return `${s.outlineStyle} ${s.outlineWidth}`;
      });

    // Hovering brings up the brand border but NO outline.
    const resting = await box.evaluate((el) => getComputedStyle(el).borderTopColor);
    await box.hover();
    await expect.poll(() => box.evaluate((el) => getComputedStyle(el).borderTopColor)).not.toBe(resting);
    const hovered = await outlineOf();
    expect(hovered).toMatch(/^(none|solid 0px)/);

    // Focusing the input adds the 2px inset outline on top of it, so the
    // two states are no longer the same rendering.
    await input.focus();
    await expect.poll(outlineOf).toBe('solid 2px');
    await expect.poll(() => box.evaluate((el) => getComputedStyle(el).outlineOffset)).toBe('-2px');
    expect(await outlineOf()).not.toBe(hovered);
  });

  // The sidebar is 320px, so a symbol name can be several times wider than the
  // row it is hinted in. The name has to give way on one line instead of
  // wrapping, because the row is reserved and the tree below it must not move.
  const LONG_QUERY = 'InstanceAccessControlAttribute';

  test('a long best-match name stays on one line and truncates with an ellipsis', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    await filterInput(page).fill(LONG_QUERY);

    const best = page.locator('.nav-filter-best');
    await expect(best).toContainText('InstanceAccessControlAttributeConfiguration');

    const box = await best.evaluate((el) => {
      const s = getComputedStyle(el);
      const lineHeight = parseFloat(s.lineHeight);
      return {
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        lines: Math.round(el.getBoundingClientRect().height / lineHeight),
        whiteSpace: s.whiteSpace,
        textOverflow: s.textOverflow,
      };
    });

    // The overflow is what makes the ellipsis observable rather than declared.
    expect(box.scrollWidth).toBeGreaterThan(box.clientWidth);
    expect(box.lines).toBe(1);
    expect(box.whiteSpace).toBe('nowrap');
    expect(box.textOverflow).toBe('ellipsis');

    // The truncated text is unreadable on its own, so the full name has to
    // remain reachable.
    await expect(best).toHaveAttribute('title', await best.innerText());
  });

  test('the hint row does not grow when a long name is hinted', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const rowHeight = () =>
      page.locator('.nav-filter-status').evaluate((el) => el.getBoundingClientRect().height);

    const input = filterInput(page);
    await input.fill('');
    const reserved = await rowHeight();

    await input.fill(LONG_QUERY);
    await expect(page.locator('.nav-filter-best')).toBeVisible();
    expect(await rowHeight()).toBe(reserved);
  });

  test('the hint is one button whose name is its visible text', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);
    await filterInput(page).fill('Queue');

    const hint = page.locator('.nav-filter-hint');
    const button = hint.getByRole('button');
    await expect(button).toHaveCount(1);
    await expect(button.locator('kbd')).toHaveText('Enter');
    await expect(button.locator('.glyph')).toHaveCount(0);

    // WCAG 2.5.3: the accessible name is the visible text, nothing more.
    const visible = (await button.innerText()).replace(/\s+/g, ' ').trim();
    expect(visible).toMatch(/^Enter opens \S+/);
    await expect(button).toHaveAccessibleName(visible);

    // The live region stays polite and wraps the button.
    await expect(hint).toHaveAttribute('aria-live', 'polite');
  });

  test('the hint button is at least 24 by 24 CSS pixels', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);
    await filterInput(page).fill('Queue');

    const box = await page.locator('.nav-filter-hint').getByRole('button').boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(24);
    expect(box!.height).toBeGreaterThanOrEqual(24);
  });

  test('no hint button renders while the filter is empty', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);
    await filterInput(page).fill('Queue');
    await expect(page.locator('.nav-filter-hint').getByRole('button')).toHaveCount(1);
    await filterInput(page).fill('');
    await expect(page.locator('.nav-filter-hint').getByRole('button')).toHaveCount(0);
  });

  test('clicking the hint does what Enter does: opens the best match, clears and refocuses the input', async ({
    page,
  }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    await input.fill('Queue');
    await page.locator('.nav-filter-hint').getByRole('button').click();

    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs\.Queue\.html$/);
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
  });

  for (const how of ['clicking the hint', 'Enter in the input'] as const) {
    test(`below the sidebar breakpoint, ${how} leaves focus outside the closed drawer`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(TOPIC_PAGE);
      await page.locator('.VPLocalNav button.menu').click();
      // Positive control: a click lost before hydration must fail here, not pass the closed-drawer check below.
      await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
      const input = filterInput(page);
      await input.fill('Queue');
      const button = page.locator('.nav-filter-hint').getByRole('button');
      await expect(button).toBeVisible();
      if (how === 'clicking the hint') {
        await button.click();
      } else {
        await input.press('Enter');
      }

      await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs\.Queue\.html$/);
      await expect(page.locator('.VPSidebar')).not.toHaveClass(/\bopen\b/);
      expect(await page.evaluate(() => !!document.activeElement?.closest('.VPSidebar'))).toBe(false);
    });
  }

  test('below the sidebar breakpoint, the hint for the current page keeps focus on the input and the drawer open', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(TOPIC_PAGE);
    await page.locator('.VPLocalNav button.menu').click();
    await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
    const input = filterInput(page);
    await input.fill('Topic');
    const button = page.locator('.nav-filter-hint').getByRole('button');
    await expect(button).toBeVisible();
    // Pin the precondition: the best match is this page, so the jump stays on the same route.
    await expect(button).toHaveAccessibleName('Enter opens Topic');
    await button.click();
    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sns\.Topic\.html$/);

    // Same route, so VitePress neither closes the drawer nor moves focus: the input must still hold it.
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
  });

  test('focus moves to the input before the activated hint button unmounts', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    await input.fill('Queue');
    await expect(page.locator('.nav-filter-hint').getByRole('button')).toBeVisible();

    // Hold the Queue page's script chunks until the read is done, so the old page stays rendered however fast the
    // network is (VitePress may already have prefetched them). Released in `finally` so the navigation can finish.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/aws_sqs\.Queue[^/]*\.js(\?.*)?$/, async (route) => {
      await held;
      await route.continue();
    });

    try {
      // One read, no retry: activate the button, wait one macrotask so the filter has cleared and the button has
      // unmounted, then record where focus is.
      const seen = await page.evaluate(async () => {
        const button = document.querySelector<HTMLButtonElement>('.nav-filter-hint button')!;
        const heading = () => document.querySelector('.vp-doc h1')?.textContent ?? null;
        const before = heading();
        button.focus();
        button.click();
        await new Promise((resolve) => setTimeout(resolve, 0));
        return {
          before,
          unmounted: !document.contains(button),
          oldPageStillRendered: heading() === before,
          onInput: document.activeElement?.matches('.nav-filter-input') ?? false,
        };
      });
      // A null heading would make the "old page still rendered" check pass vacuously.
      expect(seen.before).toContain('Topic');
      expect(seen).toMatchObject({ unmounted: true, oldPageStillRendered: true, onInput: true });
    } finally {
      release();
    }

    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs\.Queue\.html$/);
    await expect(input).toBeFocused();
  });

  test('Tab reaches the hint button after the input and Space activates it', async ({ page }) => {
    await page.goto(TOPIC_PAGE);
    await waitForSidebar(page);

    const input = filterInput(page);
    await input.fill('Queue');
    // The button renders once the symbol index has loaded: wait for it before tabbing.
    const button = page.locator('.nav-filter-hint').getByRole('button');
    await expect(button).toBeVisible();
    // The clear button sits between the input and the hint.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Clear filter' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await page.keyboard.press('Space');

    await expect(page).toHaveURL(/\/v2\/docs\/aws-cdk-lib\.aws_sqs\.Queue\.html$/);
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
  });

  // Folding while filtering. Surviving groups start open, the reader can fold
  // and unfold them for the rest of the filter session, and nothing of that
  // survives the filter: clearing it restores the exact pre-filter tree and
  // the persisted collapse store is never written.
  test.describe('folding while filtering', () => {
    const EXPANDED_KEY = 'cdk-docs:sidebar-expanded:v1';
    const groups = (page: Page) => page.locator('.api-sidebar-nav button.api-sidebar-group');
    /** Every group heading with its disclosure state, in document order. */
    const disclosureSnapshot = (page: Page) =>
      groups(page).evaluateAll((els) =>
        els.map((el) => [el.textContent?.trim() ?? '', el.getAttribute('aria-expanded')] as const),
      );
    const storedRaw = (page: Page) =>
      page.evaluate((key) => window.localStorage.getItem(key), EXPANDED_KEY);
    /**
     * Type a query and wait for the filtered tree to settle. Activating the
     * filter fetches every sidebar chunk, and each arriving chunk re-renders
     * the pruned tree, so a click issued mid-stream can land on a row that has
     * since moved. The reader never clicks that fast; the test must not either.
     */
    async function filterFor(page: Page, query: string) {
      await filterInput(page).fill(query);
      await page.waitForLoadState('networkidle');
      await expect.poll(() => groups(page).count()).toBeGreaterThan(0);
    }
    /** The first surviving group that has rendered children. */
    const groupWithChildren = (page: Page) =>
      page
        .locator('.api-sidebar-nav li.api-sidebar-item')
        .filter({ has: page.locator(':scope > button.api-sidebar-group') })
        .filter({ has: page.locator(':scope > ul.api-sidebar-list') })
        .first();

    test('a surviving group folds and unfolds by click and keyboard, and the query can keep changing', async ({ page }) => {
      await page.goto(TOPIC_PAGE);
      await waitForSidebar(page);

      // "TopicPolicy" survives in more than one service of the fixture (SNS's
      // own, plus Bedrock's guardrail topic policy): at least two groups
      // remain, every one of them open. A broader query like "Cfn" would keep
      // thousands of groups through the mixins package and bog the test down.
      await filterFor(page, 'TopicPolicy');
      await expect(groups(page).first()).toBeVisible();
      expect(await groups(page).count()).toBeGreaterThanOrEqual(2);
      expect((await disclosureSnapshot(page)).every(([, expanded]) => expanded === 'true')).toBe(true);

      const name = (await groupWithChildren(page).locator(':scope > button.api-sidebar-group .api-sidebar-text').innerText()).trim();
      // Pin the row by its heading from here on: "first group with children"
      // would resolve to a different group once this one is folded.
      const heading = page.getByRole('button', { name, exact: true });
      const children = heading.locator('..').locator(':scope > ul.api-sidebar-list');
      await expect(children).toHaveCount(1);

      // Click folds: children unmount, the state announces closed.
      await heading.click();
      await expect(heading).toHaveAttribute('aria-expanded', 'false');
      await expect(children).toHaveCount(0);

      // Editing the query while the filter stays active keeps the fold.
      // "TopicPolic" matches a superset of "TopicPolicy", so the folded group
      // still survives.
      await filterFor(page, 'TopicPolic');
      await expect(heading).toHaveAttribute('aria-expanded', 'false');
      await filterFor(page, 'TopicPolicy');
      await expect(heading).toHaveAttribute('aria-expanded', 'false');

      // Space on the focused heading unfolds it, and focus stays put.
      await heading.focus();
      await page.keyboard.press('Space');
      await expect(heading).toHaveAttribute('aria-expanded', 'true');
      await expect(heading).toBeFocused();
      await expect(children).toHaveCount(1);

      // Enter folds it again.
      await page.keyboard.press('Enter');
      await expect(heading).toHaveAttribute('aria-expanded', 'false');
      await expect(heading).toBeFocused();
    });

    test('clearing the filter restores the pre-filter tree and the store stays untouched', async ({ page }) => {
      await page.goto(TOPIC_PAGE);
      await waitForSidebar(page);
      await expect(page.locator('.api-sidebar a.api-sidebar-link.active')).toBeVisible();
      const input = filterInput(page);

      const before = await disclosureSnapshot(page);
      const storeBefore = await storedRaw(page);
      expect(before.length).toBeGreaterThan(0);

      await filterFor(page, 'TopicPolicy');
      const heading = groupWithChildren(page).locator(':scope > button.api-sidebar-group');
      const name = (await heading.locator('.api-sidebar-text').innerText()).trim();
      await heading.click();
      await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-expanded', 'false');

      // Clear button: the exact pre-filter disclosure state comes back, and
      // nothing from the filter session reached localStorage.
      await page.getByRole('button', { name: 'Clear filter' }).click();
      await expect(input).toHaveValue('');
      await expect.poll(() => disclosureSnapshot(page)).toEqual(before);
      expect(await storedRaw(page)).toBe(storeBefore);

      // Same through Escape, after folding a group again.
      await filterFor(page, 'TopicPolicy');
      await groupWithChildren(page).locator(':scope > button.api-sidebar-group').click();
      await input.press('Escape');
      await expect.poll(() => disclosureSnapshot(page)).toEqual(before);
      expect(await storedRaw(page)).toBe(storeBefore);

      // A reload shows the pre-filter state too: nothing was persisted.
      await page.reload();
      await waitForSidebar(page);
      await expect(page.locator('.api-sidebar a.api-sidebar-link.active')).toBeVisible();
      await expect.poll(() => disclosureSnapshot(page)).toEqual(before);
      expect(await storedRaw(page)).toBe(storeBefore);
    });

    test('switching the navigation style while filtering starts the new tree fully open', async ({ page }) => {
      await page.goto(TOPIC_PAGE);
      await waitForSidebar(page);

      await filterFor(page, 'TopicPolicy');
      const heading = groupWithChildren(page).locator(':scope > button.api-sidebar-group');
      const name = (await heading.locator('.api-sidebar-text').innerText()).trim();
      await heading.click();
      await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-expanded', 'false');

      const accept = page.getByRole('button', { name: 'Accept' });
      if (await accept.count()) await accept.first().click();
      const trigger = page.getByRole('button', { name: 'Settings' });
      if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
      await page.getByRole('group', { name: 'Navigation' }).getByRole('button', { name: 'By package' }).click();

      // The filtered package tree renders with every surviving group open.
      await expect(groups(page).first()).toBeVisible();
      await expect.poll(async () =>
        (await disclosureSnapshot(page)).every(([, expanded]) => expanded === 'true'),
      ).toBe(true);
      expect(await storedRaw(page)).toBeNull();
    });

    test('in the package style, an entry folds while one of its chunks is still held', async ({ page }) => {
      await page.addInitScript((key) => {
        window.localStorage.setItem(key, 'package');
      }, 'cdk-docs-nav-style');
      // The SNS chunk never lands: the package entry shows open with the rows it has (none), and a click folds it.
      await refuseCombinedChunks(page);
      await page.route('**/api-sidebar/chunks/sns.*', () => new Promise<void>(() => undefined));
      await page.goto(QUEUE_PAGE);
      await waitForSidebar(page);
      await expect(topButton(page, 'API Reference')).toHaveAttribute('aria-expanded', 'true');

      await filterInput(page).fill('aws_sns');
      const sns = page.getByRole('button', { name: /^aws-cdk-lib\.aws_sns\b/ });
      await expect(sns).toHaveAttribute('aria-expanded', 'true');
      await sns.click();
      await expect(sns).toHaveAttribute('aria-expanded', 'false');
      await sns.click();
      await expect(sns).toHaveAttribute('aria-expanded', 'true');
      expect(await storedRaw(page)).toBeNull();
    });

    test('with the preview off, a section whose chunk failed during the filter says so before any click', async ({ page }) => {
      // The filter's own fetch of the SNS chunk fails: the section the name keeps is closed and its line says why.
      await refuseCombinedChunks(page);
      await page.route('**/api-sidebar/chunks/sns.*', (route) => route.abort());
      await page.goto(QUEUE_PAGE);
      await waitForSidebar(page);
      await filterInput(page).fill('SNS');
      const sns = page.getByRole('button', { name: 'SNS', exact: true });
      const item = page.locator('.api-sidebar-nav li.api-sidebar-item').filter({ has: sns }).last();
      await expect(sns).toHaveAttribute('aria-expanded', 'false');
      await expect(item.locator('.api-sidebar-row-status')).toContainText('Could not load this list.');
      await expect(item.getByRole('button', { name: 'Try again' })).toHaveAccessibleDescription('SNS');
      // The retry keeps the sidebar's own focus ring: the Explorer preview's library-heading ring is scoped away.
      const retry = item.getByRole('button', { name: 'Try again' });
      await retry.focus();
      await expect(retry).toBeFocused();
      await expect(retry).toHaveCSS('outline-offset', '2px');
      // The reader asked for nothing, so nothing announces the background failure.
      await expect(item.getByRole('status')).toHaveCount(0);
      await expect(page.locator('.api-sidebar > .api-sidebar-status')).toBeEmpty();
    });

    test('with the preview off, background failures of several chunks fill no live region', async ({ page }) => {
      // Three chunks fail while the reader types (`Notifications` keeps three sections by name): each kept section
      // shows the failure on its line, and no live region speaks, so the reader is not told the same thing once per
      // row.
      await refuseCombinedChunks(page);
      await page.route(/\/api-sidebar\/chunks\/(codestar_)?notifications(_contacts)?\./, (route) => route.abort());
      await page.goto(TOPIC_PAGE);
      await waitForSidebar(page);
      await filterInput(page).fill('Notifications');
      const failed = page.locator('.api-sidebar-row-status', { hasText: 'Could not load this list.' });
      await expect(failed).toHaveCount(3);
      await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toHaveAttribute('aria-expanded', 'false');
      const spoken = page.locator('.api-sidebar [role="status"]').filter({ hasNotText: /^\s*$/ });
      await expect(spoken).toHaveCount(0);
    });

    test('with the preview off, a section kept by name while its chunk is missing stays closed and says why', async ({ page }) => {
      // The SNS chunk is held, then refused: the section stays as a closed row; a click fetches and the row's live
      // line reads `Loading…`; the failure is noted so the line says so and offers a retry; the retry fetches, and
      // focus comes to the row's button, which opens once the rows are here.
      let mode: 'hold' | 'pass' = 'hold';
      const pending: (() => void)[] = [];
      await refuseCombinedChunks(page);
      await page.route('**/api-sidebar/chunks/sns.*', async (route) => {
        if (mode === 'pass') return route.continue();
        await new Promise<void>((resolve) => pending.push(resolve));
        return route.abort();
      });
      await page.goto(QUEUE_PAGE);
      await waitForSidebar(page);

      await filterInput(page).fill('SNS');
      // Without its rows the section's button has no count, so its name is the bare label.
      const sns = page.getByRole('button', { name: 'SNS', exact: true });
      await expect(sns).toHaveAttribute('aria-expanded', 'false');
      const item = page.locator('.api-sidebar-nav li.api-sidebar-item').filter({ has: sns }).last();
      const status = item.locator('.api-sidebar-row-status');
      // A row the reader asked for speaks through the root's live line, one for the whole sidebar.
      const live = page.locator('.api-sidebar > .api-sidebar-status');
      await expect(status).toBeEmpty();
      await expect(live).toBeEmpty();
      await sns.click();
      await expect(status).toHaveText('Loading…');
      await expect(live).toHaveText('Loading…');
      await expect(sns).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(() => pending.length).toBeGreaterThan(0);
      for (const release of pending.splice(0)) release();
      await expect(status).toContainText('Could not load this list.');
      await expect(live).toHaveText('Could not load this list.');
      await expect(sns).toHaveAccessibleDescription(/^Could not load this list\.\s*Try again$/);
      // Once focus leaves the row, the root's line is cleared.
      await filterInput(page).focus();
      await expect(live).toBeEmpty();
      await expect(status).toContainText('Could not load this list.');

      mode = 'pass';
      await status.getByRole('button', { name: 'Try again' }).click();
      await expect(sns).toBeFocused();
      await expect(sns).toHaveAttribute('aria-expanded', 'true');
      await expect(status).toHaveCount(0);
      // The landing is confirmed while focus is on the row, and cleared once focus leaves it.
      await expect(live).toHaveText('List loaded.');
      await expect(item.getByText('Topic', { exact: true }).first()).toBeVisible();
      await filterInput(page).focus();
      await expect(live).toBeEmpty();
      expect(await storedRaw(page)).toBeNull();
    });
  });
});
