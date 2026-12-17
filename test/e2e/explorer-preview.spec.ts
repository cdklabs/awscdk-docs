import { expect, test, type Page } from '@playwright/test';
import { CFN_QUEUE_PAGE, chunkBase, CONSTRUCT_LIBRARY_PAGE, CONSTRUCT_PAGE, DEPRECATED_TYPE_PAGE, EXPERIMENTAL_TYPE_PAGE, glyphIcon, IMIXIN_PAGE, QUEUE_PAGE, TRIGGER_PAGE, QUEUE_PROPS_PAGE, refuseCombinedChunks, SKILLS_PAGE, SQS_OVERVIEW_PAGE, VERSIONS_PAGE } from './fixture.js';

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const FAVORITES_KEY = 'cdk-docs:favourites';
const FAVORITES = [
  { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
  { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
];

// Each test sets up its own page and storage, so the file's tests spread over the workers.
test.describe.configure({ mode: 'parallel' });

async function dismissConsent(page: Page) {
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

// These specs check how each view lists the tree, so they start with Filter settings that show every row;
// test/e2e/explorer-filter.spec.ts checks the defaults and what each setting hides.
const SHOW_EVERY_ROW = {
  'cdk-docs-explorer-filter-settings': JSON.stringify({
    constructs: 'all',
    deprecated: true,
    experimental: true,
    helperTypes: true,
  }),
};

async function open(page: Page, stored: Record<string, string> = {}, favorites = false, path = QUEUE_PAGE) {
  stored = { ...SHOW_EVERY_ROW, ...stored };
  await page.addInitScript(
    ([entries, fav]) => {
      for (const [key, value] of Object.entries(entries as Record<string, string>)) window.localStorage.setItem(key, value);
      if (fav) window.localStorage.setItem('cdk-docs:favourites', JSON.stringify(fav));
    },
    [stored, favorites ? FAVORITES : null] as const,
  );
  await page.goto(path);
  await dismissConsent(page);
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });
// Every tooltip on the page, shown or not, apart from the rail's closed ones: each rail button has a tooltip element
// of its own, which counts only while it is open.
const tooltips = (page: Page) =>
  page.locator('[role="tooltip"]:not(.explorer-rail-tooltip), .explorer-rail-tooltip:popover-open');
const closeButton = (page: Page) => page.getByRole('button', { name: 'Close Explorer' });
const menuButton = (page: Page) => page.locator('.VPLocalNav button.menu');

// Whether the layout's children other than the drawer (the skip link, the nav bar, the local nav, the page and the
// footer) are `inert`: all of them, none of them, or only some. `none` means the layout has no such children, so a
// check for `reachable` cannot pass on a layout it does not find.
const behindDrawer = (page: Page) =>
  page.locator('.Layout > :not(.VPSidebar)').evaluateAll((els) => {
    if (els.length === 0) return 'none';
    const inert = els.filter((el) => (el as HTMLElement).inert).length;
    if (inert === 0) return 'reachable';
    return inert === els.length ? 'inert' : 'mixed';
  });

// The main library's own chunk, not a module chunk such as `aws-cdk-lib.triggers.<hash>.js`.
const LIB_CHUNK = /\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/;

// The site's sans stack (`--vp-font-family-base`) and any code font, as `getComputedStyle` reports them.
const SANS = /^"?Amazon Ember"?, Helvetica, Arial, sans-serif$/;
const CODE_FONT = /mono|Menlo|Consolas|Courier/i;
const fontOf = (locator: ReturnType<Page['locator']>) => locator.evaluate((el) => getComputedStyle(el).fontFamily);

// The left edge of an element's first text run: a status line's words, or a library heading's name. Template
// whitespace before the first child is skipped.
const textLeft = async (locator: ReturnType<Page['locator']>) =>
  locator.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let text = walker.nextNode();
    while (text && !text.textContent!.trim()) text = walker.nextNode();
    const range = document.createRange();
    range.selectNodeContents(text ?? el);
    return range.getBoundingClientRect().left;
  });

// The right edge of that run's last non-space character, such as the period before the retry.
const textRight = async (locator: ReturnType<Page['locator']>) =>
  locator.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let text = walker.nextNode();
    while (text && !text.textContent!.trim()) text = walker.nextNode();
    const range = document.createRange();
    range.setStart(text!, 0);
    range.setEnd(text!, text!.textContent!.trimEnd().length);
    return range.getBoundingClientRect().right;
  });

// The outer left edge of an element's focus ring, from its computed outline width and offset.
const ringLeft = async (locator: ReturnType<Page['locator']>) =>
  locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return el.getBoundingClientRect().left - Number.parseFloat(style.outlineOffset) - Number.parseFloat(style.outlineWidth);
  });

test.describe('explorer preview on desktop', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the preview is off by default: gear in the bar, no rail, favorites section in the sidebar', async ({ page }) => {
    await open(page, {}, true);
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-preview', /.*/);
    await expect(page.locator('.VPNavBar .settings-trigger')).toBeVisible();
    await expect(page.locator('.VPSidebar')).toHaveCSS('width', '320px');
    await expect(page.locator('.favorites-section')).toBeVisible();
    // The rail renders only after mount, so it is checked once a post-mount element is on the page.
    await expect(rail(page)).toHaveCount(0);
    await page.locator('.VPNavBar .settings-trigger').click();
    const group = page.locator('#settings-menu-panel').getByRole('group', { name: 'Explorer preview' });
    await expect(group.getByRole('button')).toHaveText(['Off', 'On']);
    await expect(group.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('turning the preview on adds the rail, keeps the gear and leaves focus on the On segment', async ({ page }) => {
    await open(page);
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'On', exact: true }).click();

    await expect(page.locator('.VPNavBar .settings-trigger')).toBeVisible();
    await expect(rail(page)).toBeVisible();
    await expect(rail(page).getByRole('button')).toHaveText([
      'Favorites', 'Services', 'Framework', 'Packages', 'Related', 'Locate current page', 'Collapse',
    ]);
    await expect(rail(page).getByRole('button', { name: 'Settings' })).toHaveCount(0);
    await expect(rail(page).getByRole('button', { name: 'API' })).toHaveCount(0);
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    await expect(rail(page).getByRole('button', { name: 'Favorites' })).toHaveAttribute('aria-pressed', 'false');
    const box = await rail(page).boundingBox();
    expect(box!.width).toBe(48);
    expect(box!.x).toBe(0);
    await expect(page.locator('.VPSidebar')).toHaveCSS('width', '368px');
    await expect(page.locator('.VPSidebar')).toHaveCSS('padding-left', '64px');

    // The panel stays open under the gear, and focus sits on the same segment.
    const on = page.locator('#settings-menu-panel').getByRole('button', { name: 'On', exact: true });
    await expect(on).toBeFocused();
    await expect(on).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), PREVIEW_KEY)).toBe('on');
  });

  test('turning the preview off from the gear panel removes the rail, closes the panel and returns focus to the gear', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await expect(rail(page)).toBeVisible();
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'Off', exact: true }).click();
    await expect(rail(page)).toHaveCount(0);
    await expect(page.locator('.VPSidebar')).toHaveCSS('width', '320px');
    await expect(page.locator('.VPNavBar .settings-trigger')).toBeFocused();
    await expect(page.locator('#settings-menu-panel')).toBeHidden();
    expect(await page.evaluate((key) => window.localStorage.getItem(key), PREVIEW_KEY)).toBe('off');
  });

  test('the Services view keeps the filter and list and drops the favorites section; Favorites shows only the list', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' }, true);
    await expect(page.locator('.favorites-section')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Filter navigation in the sidebar' })).toBeVisible();
    await expect(page.locator('.api-sidebar')).toBeVisible();

    await rail(page).getByRole('button', { name: 'Favorites' }).click();
    await expect(rail(page).getByRole('button', { name: 'Favorites' })).toHaveAttribute('aria-pressed', 'true');
    const section = page.locator('.favorites-section');
    await expect(section.getByRole('heading', { name: 'Favorites (2)' })).toBeVisible();
    // Grouped by service, so the rows read A to Z inside their group rather
    // than in the order they were starred.
    await expect(section.locator('.favorites-group-name')).toHaveText(['Application integration']);
    await expect(section.locator('.favorites-link')).toHaveText(['Queue · SQS', 'Topic · SNS']);
    await expect(section.locator('.favorites-toggle')).toHaveCount(0);
    await expect(page.locator('.VPSidebar .nav-filter')).toBeHidden();
    await expect(page.locator('.VPSidebar .api-sidebar')).toBeHidden();
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('favorites');

    // Back in the Services view the section is gone again. The section is never in the server HTML, so this is
    // checked after the view was switched at runtime, while both entries are still stored.
    await rail(page).getByRole('button', { name: 'Services' }).click();
    await expect(page.locator('.favorites-section')).toHaveCount(0);
    await rail(page).getByRole('button', { name: 'Favorites' }).click();

    await section.getByRole('button', { name: 'Remove Topic (SNS) from Favorites' }).click();
    await section.getByRole('button', { name: 'Remove Queue (SQS) from Favorites' }).click();
    await expect(section.getByRole('heading', { name: 'Favorites (0)' })).toBeVisible();
    await expect(section.locator('.favorites-empty')).toHaveText(
      /No favorites yet\.\s*Select Add to favorites \(☆\) on an API page to add it\./,
    );
    // The view's helper text takes the Explorer's quieter ink, like its counts and carets.
    const sub = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--explorer-sub').trim(),
    );
    expect(sub).toBe('#424650');
    await expect(section.locator('.favorites-empty')).toHaveCSS('color', 'rgb(66, 70, 80)');
  });

  test('the switch and the view the reader chose survive a reload, and the head script sets both attributes first', async ({
    page,
  }) => {
    await open(page, {}, true);
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'On', exact: true }).click();
    await rail(page).getByRole('button', { name: 'Favorites' }).click();
    await page.addInitScript(() => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive') return;
        const html = document.documentElement;
        (window as unknown as { __early: string[] }).__early = [
          html.getAttribute('data-explorer-preview') ?? '',
          html.getAttribute('data-explorer-view') ?? '',
        ];
      });
    });
    await page.reload();
    // `interactive` comes after inline head scripts and before any module script, so the attributes seen
    // then can only have come from the head script.
    expect(await page.evaluate(() => (window as unknown as { __early: string[] }).__early)).toEqual([
      'on',
      'favorites',
    ]);
    await expect(rail(page).getByRole('button', { name: 'Favorites' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.favorites-section')).toBeVisible();
  });

  test('the head script ignores an unknown preview value and sets no attribute for it', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive') return;
        const html = document.documentElement;
        (window as unknown as { __early: string[] }).__early = [
          html.getAttribute('data-explorer-preview') ?? '',
          html.getAttribute('data-explorer-view') ?? '',
        ];
      });
    });
    await open(page, { [PREVIEW_KEY]: 'yes', [VIEW_KEY]: 'tree' });
    expect(await page.evaluate(() => (window as unknown as { __early: string[] }).__early)).toEqual(['', '']);
    // The rail renders only after mount, so wait for the panel to show the switch read from storage first.
    await page.locator('.VPNavBar .settings-trigger').click();
    await expect(page.locator('#settings-menu-panel [data-value="off"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(rail(page)).toHaveCount(0);
  });

  test('an unknown stored view falls back to the Services view with the preview on', async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive') return;
        const html = document.documentElement;
        (window as unknown as { __early: string[] }).__early = [
          html.getAttribute('data-explorer-preview') ?? '',
          html.getAttribute('data-explorer-view') ?? '',
        ];
      });
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'tree' });
    expect(await page.evaluate(() => (window as unknown as { __early: string[] }).__early)).toEqual(['on', 'services']);
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('tree');
  });

  test('a stored api view paints the Services view from the first frame and is not rewritten', async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive') return;
        const html = document.documentElement;
        (window as unknown as { __early: string[] }).__early = [
          html.getAttribute('data-explorer-preview') ?? '',
          html.getAttribute('data-explorer-view') ?? '',
        ];
      });
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'api' });
    expect(await page.evaluate(() => (window as unknown as { __early: string[] }).__early)).toEqual(['on', 'services']);
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'services');
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    await expect(rail(page).getByRole('button', { name: 'API' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Services' })).toBeVisible();
    // The stale value stays until the reader picks a view.
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('api');
    await rail(page).getByRole('button', { name: 'Favorites' }).click();
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('favorites');
  });

  // The 368px sidebar variable moves where the top bar's controls start, so the row, gear included,
  // is measured at the tightest one-row widths on a page with the sidebar and on ones without.
  for (const [pagePath, label] of [
    [QUEUE_PAGE, 'an API page'],
    ['/', 'the home page'],
    [SKILLS_PAGE, 'the skills page'],
    [VERSIONS_PAGE, 'the versions page'],
  ] as const) {
    for (const width of [960, 1000, 1024, 1100, 1111, 1112, 1119, 1120, 1280, 1282, 1295, 1296]) {
      test(`the top bar row fits at ${width}px on ${label} with the preview on`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await open(page, { [PREVIEW_KEY]: 'on' }, false, pagePath);
        // The version badge leaves the bar from 960px to 1111px with the preview on; the Versions link covers it.
        const badge = '.VPNavBar .content-body > .version-badge';
        if (width < 1112) {
          await expect(page.locator(badge), 'the version badge is hidden below 1112px').toBeHidden();
        }
        const controls = [
          '.VPNavBar .language-toggle',
          '.VPNavBar .content-body > .search',
          '.VPNavBar .content-body > .VPNavBarMenu',
          ...(width < 1112 ? [] : [badge]),
          '.VPNavBar .settings-trigger',
        ];
        const boxes = [];
        for (const selector of controls) {
          const control = page.locator(selector).first();
          await expect(control, `${selector} is visible`).toBeVisible();
          const box = await control.boundingBox();
          expect(box, `${selector} has a box`).not.toBeNull();
          boxes.push(box!);
        }
        const title = await page.locator('.VPNavBar .container > .title').boundingBox();
        expect(boxes[0].x, 'the first control starts after the title lane').toBeGreaterThanOrEqual(title!.x + title!.width);
        // The search button keeps at least its 36px icon width where the row is tightest.
        expect(boxes[1].width, 'the search button keeps its icon width').toBeGreaterThanOrEqual(36);
        // The last language tab keeps at least 8px from the search button, so a hovered tab's fill does not touch it.
        // The button sits inside the search wrapper, which itself starts flush with the tabs.
        const searchButton = await page.locator('.VPNavBar .content-body > .search .nav-search-btn-wait').boundingBox();
        expect(searchButton, 'the search button has a box').not.toBeNull();
        expect(searchButton!.x - (boxes[0].x + boxes[0].width), 'the tabs keep 8px from the search').toBeGreaterThanOrEqual(8);
        // From 1280px, where the search shows its label, the tabs keep their full 14px of side padding.
        if (width >= 1280) {
          await expect(page.locator('.VPNavBar .language-toggle .language-option').first()).toHaveCSS('padding-left', '14px');
        }
        for (let i = 1; i < boxes.length; i++) {
          expect(boxes[i].x, 'controls do not overlap').toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 1);
        }
        const last = boxes[boxes.length - 1];
        expect(last.x + last.width, 'the gear ends at least 8px inside the viewport').toBeLessThanOrEqual(width - 8);
        // Same distance from the viewport edge as with the preview off.
        expect(width - (last.x + last.width), 'the gear sits 32px from the viewport edge').toBeCloseTo(32, 0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        await expect(page.locator('.VPNavBar .settings-trigger')).toBeVisible();
        // The title lane follows the preview, not the page: 368px on every page, so the controls do not move.
        expect(title!.width).toBe(368);
      });
    }
  }

  test('the Favorites view keeps the tree and filter until the view has rendered', async ({ page }) => {
    // Without the theme's scripts the heading never renders, which is the window before hydration.
    await page.route('**/*.js', (route) => route.abort());
    await page.addInitScript(
      ([preview, view]) => {
        window.localStorage.setItem(preview, 'on');
        window.localStorage.setItem(view, 'favorites');
      },
      [PREVIEW_KEY, VIEW_KEY],
    );
    await page.goto(QUEUE_PAGE);
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'favorites');
    await expect(page.locator('.favorites-static-heading')).toHaveCount(0);
    await expect(page.locator('.VPSidebar .nav-filter')).toBeVisible();
    // Positive control: the same rule without the heading condition hides the filter.
    await page.addStyleTag({
      content:
        'html[data-explorer-preview="on"][data-explorer-view="favorites"] .VPSidebar :is(.nav-filter, .api-sidebar) { display: none; }',
    });
    await expect(page.locator('.VPSidebar .nav-filter')).toBeHidden();
  });

  test('in forced colors the selected rail button keeps a visible marker and the other does not', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [PREVIEW_KEY]: 'on' });
    const colors = (name: string) =>
      rail(page)
        .getByRole('button', { name })
        .evaluate((el) => ({
          marker: getComputedStyle(el, '::before').backgroundColor,
          background: getComputedStyle(el.closest('.ExplorerRail') ?? el).backgroundColor,
        }));
    await expect(rail(page)).toBeVisible();
    // Forced colors flatten every background to the canvas color, so the marker has to differ from the rail's.
    const selected = await colors('Services');
    expect(selected.marker, 'the selected marker is not transparent').not.toMatch(/, 0\)$/);
    expect(selected.marker, 'the selected marker differs from the rail background').not.toBe(selected.background);
    expect((await colors('Favorites')).marker, 'the other buttons have no marker').toMatch(/, 0\)$/);
    expect((await colors('Packages')).marker, 'the other buttons have no marker').toMatch(/, 0\)$/);
    expect((await colors('Framework')).marker, 'the other buttons have no marker').toMatch(/, 0\)$/);
    // The marker sits in the gutter left of the button (docs/adr/2026-11-30-explorer-framework-view.md), so it
    // covers no label, `Framework` included.
    const marker = await rail(page)
      .getByRole('button', { name: 'Services' })
      .evaluate((el) => {
        const style = getComputedStyle(el, '::before');
        return { left: style.left, width: style.width };
      });
    expect(marker).toEqual({ left: '-3px', width: '3px' });
    await page.locator('.VPNavBar .settings-trigger').click();
    const panel = page.locator('#settings-menu-panel');
    // The pressed switch segment stands out from the panel,
    // since the gear panel is the only cue on pages without the rail.
    const segment = (name: string) =>
      panel
        .getByRole('button', { name, exact: true })
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    const panelBackground = await panel.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await segment('On'), 'the pressed On segment differs from the panel background').not.toBe(panelBackground);
  });

  for (const [pagePath, label] of [
    [QUEUE_PAGE, 'an API page'],
    ['/', 'the home page'],
    [SKILLS_PAGE, 'the skills page'],
  ] as const) {
    test(`hiding the version badge keeps the language tabs 8px from the search at 960px on ${label}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 960, height: 800 });
      await open(page, { [PREVIEW_KEY]: 'on' }, false, pagePath);
      const gearEnd = async () => {
        const box = (await page.locator('.VPNavBar .settings-trigger').boundingBox())!;
        return box.x + box.width;
      };
      const tabsToSearch = async () => {
        const tabs = (await page.locator('.VPNavBar .content-body > .language-toggle').boundingBox())!;
        const search = (await page.locator('.VPNavBar .content-body > .search .nav-search-btn-wait').boundingBox())!;
        return search.x - (tabs.x + tabs.width);
      };
      expect(960 - (await gearEnd()), 'the gear sits 32px from the viewport edge').toBeCloseTo(32, 0);
      const withRule = await tabsToSearch();
      expect(withRule, 'the tabs keep 8px from the search').toBeGreaterThanOrEqual(8);
      // Positive control: show the badge again and the row needs more room, which the gap before the search pays.
      await page.addStyleTag({ content: '.VPNavBar .content-body > .version-badge { display: flex !important; }' });
      const withoutRule = await tabsToSearch();
      expect(withRule - withoutRule, 'hiding the badge gives the row room back').toBeGreaterThanOrEqual(16);
      expect(withoutRule, 'with the badge shown the tabs come closer than 8px to the search').toBeLessThan(8);
    });
  }

  test('the title lane is 368px on every page with the preview on and 320px with it off', async ({ page }) => {
    const lane = async () => (await page.locator('.VPNavBar .container > .title').boundingBox())!.width;
    await open(page, { [PREVIEW_KEY]: 'on' });
    for (const path of [QUEUE_PAGE, '/', SKILLS_PAGE, VERSIONS_PAGE]) {
      await page.goto(path);
      expect(await lane(), `${path} with the preview on`).toBe(368);
    }
    const off = await page.context().newPage();
    await open(off, { [PREVIEW_KEY]: 'off' });
    for (const path of [QUEUE_PAGE, '/', SKILLS_PAGE, VERSIONS_PAGE]) {
      await off.goto(path);
      expect((await off.locator('.VPNavBar .container > .title').boundingBox())!.width, `${path} with it off`).toBe(320);
    }
  });

  test('on a page without the rail the gear stays, and the switch there turns the preview off', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' }, false, '/');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-preview', 'on');
    await expect(rail(page)).toHaveCount(0);
    const gear = page.locator('.VPNavBar .settings-trigger');
    await expect(gear).toBeVisible();
    await gear.click();
    const panel = page.locator('#settings-menu-panel');
    await expect(panel.locator('[data-value="on"]')).toHaveAttribute('aria-pressed', 'true');
    await panel.getByRole('button', { name: 'Off', exact: true }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-preview', /.*/);
    await expect(gear).toBeFocused();
    await expect(gear).toHaveAttribute('aria-expanded', 'false');
    await expect(panel).toBeHidden();
    expect(await page.evaluate((key) => window.localStorage.getItem(key), PREVIEW_KEY)).toBe('off');
  });

  test('turning the preview on from the gear on a page without the rail keeps the gear and the focus', async ({
    page,
  }) => {
    await open(page, {}, false, '/');
    await page.locator('.VPNavBar .settings-trigger').click();
    const on = page.locator('#settings-menu-panel').getByRole('button', { name: 'On', exact: true });
    await on.click();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-preview', 'on');
    await expect(page.locator('.VPNavBar .settings-trigger')).toBeVisible();
    await expect(on).toBeFocused();
  });
  test('with the preview on, the gear panel opens, and Escape closes it and returns focus to the gear', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const gear = page.locator('.VPNavBar .settings-trigger');
    await expect(gear).toHaveAttribute('aria-haspopup', 'true');
    await expect(gear).toHaveAttribute('aria-expanded', 'false');
    await gear.click();
    await expect(gear).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#settings-menu-panel')).toBeVisible();
    await expect(page.locator('#settings-menu-panel [data-value="on"]')).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('Escape');
    await expect(page.locator('#settings-menu-panel')).toBeHidden();
    await expect(gear).toBeFocused();

    await gear.click();
    await page.mouse.click(700, 300);
    await expect(page.locator('#settings-menu-panel')).toBeHidden();
  });
  // The rail and the sidebar do not follow the centered layout: at every desktop width the rail is at x=0, the sidebar
  // is 368px wide at x=0 and the list column sits between 16px gutters. The page is centered in the space to the right.
  for (const { width, column } of [
    { width: 960, column: null },
    { width: 1280, column: null },
    { width: 1440, column: { x: 432, width: 688 } },
    { width: 1536, column: { x: 480, width: 688 } },
    { width: 1728, column: { x: 576, width: 688 } },
    { width: 1920, column: { x: 520, width: 992 } },
    { width: 2048, column: null },
    { width: 2560, column: { x: 840, width: 992 } },
  ]) {
    test(`at ${width}px the rail is at the window edge and the list column is 288px wide between 16px gutters`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, { [PREVIEW_KEY]: 'on' });
      const sidebar = page.locator('.VPSidebar');
      await expect(sidebar).toHaveCSS('padding-left', '64px');
      await expect(sidebar).toHaveCSS('padding-right', '16px');
      const railBox = (await rail(page).boundingBox())!;
      expect(railBox.x).toBe(0);
      expect(railBox.width).toBe(48);
      const sidebarBox = (await sidebar.boundingBox())!;
      expect(sidebarBox.x).toBe(0);
      expect(sidebarBox.width).toBe(368);
      const list = (await page.locator('.VPSidebar .api-sidebar').boundingBox())!;
      expect(list.x).toBe(64);
      expect(list.width).toBe(288);
      expect(sidebarBox.x + sidebarBox.width - (list.x + list.width)).toBe(16);
      // The pixel at the window's left edge below the top bar is the rail, not a band of sidebar background.
      expect(await page.evaluate(() => !!document.elementFromPoint(2, 400)?.closest('.ExplorerRail'))).toBe(true);
      if (column) expect(await boxOf(page.locator('.VPDoc .content-container'))).toMatchObject(column);
      // The footer starts 24px after the sidebar at every width, not after VitePress's centering offset.
      expect(await page.locator('footer.site-footer').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('392px');
    });
  }

  test('at 1280px the sidebar stays 368px wide, the filter input is 194px and Filter settings ends 16px from the edge', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const sidebar = (await page.locator('.VPSidebar').boundingBox())!;
    expect(sidebar.x).toBe(0);
    expect(sidebar.width).toBe(368);
    expect((await page.locator('.VPSidebar .nav-filter-input').boundingBox())!.width).toBe(194);
    const settings = (await page.locator('.VPSidebar .filter-settings-button').boundingBox())!;
    expect(settings.width).toBe(40);
    expect(sidebar.width - (settings.x + settings.width)).toBe(16);
    // The page column starts where the sidebar ends.
    await expect(page.locator('.VPContent')).toHaveCSS('padding-left', '368px');
  });

  // In forced colors the rail reserves a scrollbar gutter and grows by it, into the 32px gap before the list. The
  // test reads the gutter's width from the rail, so it holds whatever that width is (15px in headless Chromium, which
  // makes the rail 63px): the rail is 48px plus the gutter, the list starts 32px after those 48px, and the gutter
  // stops short of the list.
  for (const { width, railLeft, paddingLeft } of [
    { width: 1280, railLeft: 0, paddingLeft: 80 },
    { width: 1600, railLeft: 0, paddingLeft: 80 },
    { width: 2560, railLeft: 0, paddingLeft: 80 },
  ]) {
    test(`in forced colors at ${width}px the rail is 48px plus its gutter, and the list starts 32px after the 48px`, async ({
      page,
    }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await page.setViewportSize({ width, height: 900 });
      await open(page, { [PREVIEW_KEY]: 'on' });
      const sidebar = page.locator('.VPSidebar');
      await expect(sidebar).toHaveCSS('padding-left', `${paddingLeft}px`);
      await expect(sidebar).toHaveCSS('padding-right', '16px');
      await expect(rail(page)).toHaveCSS('scrollbar-gutter', 'stable');
      const railBox = (await rail(page).boundingBox())!;
      expect(railBox.x).toBe(railLeft);
      // What the border box holds beyond the client box and the borders is the gutter.
      const gutter = await rail(page).evaluate((el) => {
        const style = getComputedStyle(el);
        const borders = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
        return (el as HTMLElement).offsetWidth - el.clientWidth - borders;
      });
      expect(railBox.width - gutter).toBe(48);
      const list = (await page.locator('.VPSidebar .api-sidebar').boundingBox())!;
      expect(list.x - (railBox.x + railBox.width - gutter)).toBe(32);
      expect(railBox.x + railBox.width).toBeLessThanOrEqual(list.x);
      expect(list.width).toBe(272);
    });
  }

  test('with the preview off the sidebar keeps its 32px gutters', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'off' });
    const sidebar = page.locator('.VPSidebar');
    await expect(sidebar).toHaveCSS('width', '320px');
    await expect(sidebar).toHaveCSS('padding-left', '32px');
    await expect(sidebar).toHaveCSS('padding-right', '32px');
    expect((await page.locator('.VPSidebar .api-sidebar').boundingBox())!.width).toBe(256);
  });

  test('scrolling the sidebar leaves the rail where it is', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 400 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    const railBefore = await rail(page).boundingBox();
    const scrolled = await page.locator('.VPSidebar').evaluate((el) => {
      el.scrollTo(0, 200);
      return el.scrollTop;
    });
    expect(scrolled, 'the sidebar scrolled').toBeGreaterThan(0);
    expect((await rail(page).boundingBox())!.y).toBe(railBefore!.y);
  });

  test('each rail button is a Tab stop in order', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await rail(page).getByRole('button', { name: 'Favorites' }).focus();
    await page.keyboard.press('Tab');
    await expect(rail(page).getByRole('button', { name: 'Services' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(rail(page).getByRole('button', { name: 'Related' })).toBeFocused();
  });
});

const COLLAPSED_KEY = 'cdk-docs-explorer-collapsed';
const toggle = (page: Page) => rail(page).locator('.explorer-rail-toggle');
const boxOf = async (locator: ReturnType<Page['locator']>) => {
  const b = await locator.boundingBox();
  return { x: b!.x, y: b!.y, width: b!.width, height: b!.height };
};

test.describe('explorer preview collapse toggle', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the toggle is the rail\'s last button, at the bottom, and the views keep their places', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const button = toggle(page);
    await expect(button).toHaveAccessibleName('Collapse sidebar');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(button).not.toHaveAttribute('title');
    await expect(button.locator('.explorer-rail-label')).toHaveText('Collapse');
    await expect(button.locator('.explorer-rail-icon')).toHaveClass(/glyph-panel-left-close/);
    expect(await boxOf(button)).toEqual({ x: 4, y: 752, width: 40, height: 40 });
    const tops = [];
    for (const name of ['Favorites', 'Services', 'Framework', 'Packages']) {
      tops.push((await boxOf(rail(page).getByRole('button', { name })))!.y);
    }
    expect(tops).toEqual([72, 129, 173, 217]);
    const separator = await rail(page).locator('.explorer-rail-end').evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return { width: style.width, height: style.height, border: style.borderTopWidth };
    });
    expect(separator).toEqual({ width: '32px', height: '1px', border: '1px' });
    // It is not a view: no pressed state.
    await expect(button).not.toHaveAttribute('aria-pressed');
  });

  test('collapsing leaves the rail alone and widens the page, expanding puts the list back', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await expect(page.locator('.VPSidebar .nav-filter')).toBeVisible();
    await toggle(page).click();
    await expect(toggle(page)).toHaveAccessibleName('Expand sidebar');
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle(page).locator('.explorer-rail-label')).toHaveText('Expand');
    await expect(toggle(page).locator('.explorer-rail-icon')).toHaveClass(/glyph-panel-left-open/);
    await expect(toggle(page)).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
    await expect(page.locator('.VPSidebar .nav-filter')).toBeHidden();
    await expect(page.locator('.VPSidebar .api-sidebar')).toBeHidden();
    expect(await boxOf(rail(page))).toEqual({ x: 0, y: 64, width: 48, height: 736 });
    expect(await boxOf(toggle(page))).toEqual({ x: 4, y: 752, width: 40, height: 40 });
    expect((await boxOf(page.locator('.VPDoc')))!.x).toBe(48);
    expect((await boxOf(page.locator('.VPDoc .content-container')))).toMatchObject({ x: 192, width: 688 });
    expect(await page.locator('footer.site-footer').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px');
    await toggle(page).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
    await expect(page.locator('.VPSidebar .nav-filter')).toBeVisible();
    expect((await boxOf(page.locator('.VPDoc .content-container')))).toMatchObject({ x: 432, width: 528 });
  });

  // Collapsed, the rail stays at x=0 and the page area starts at its right edge, with the content column centered in
  // the space to the right of the rail up to its cap.
  for (const [width, x, columnWidth] of [
    [960, null, null],
    [1280, null, null],
    [1440, 272, 688],
    [1536, 320, 688],
    [1600, 352, 688],
    [1728, 416, 688],
    [1920, 360, 992],
    [2048, null, null],
    [2560, 680, 992],
  ] as const) {
    test(`collapsed at ${width}px the rail is at the window edge and the page starts after it`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, { [PREVIEW_KEY]: 'on', [COLLAPSED_KEY]: 'on' });
      const railBox = await boxOf(rail(page));
      expect(railBox.x).toBe(0);
      expect((await boxOf(page.locator('.VPDoc'))).x).toBe(railBox.x + railBox.width);
      if (x !== null) expect(await boxOf(page.locator('.VPDoc .content-container'))).toMatchObject({ x, width: columnWidth });
      expect(await page.locator('footer.site-footer').evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px');
      expect(await page.evaluate(() => !!document.elementFromPoint(2, 400)?.closest('.ExplorerRail'))).toBe(true);
    });
  }

  test('the top bar is the same expanded and collapsed', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const bar = page.locator('.VPNavBar .settings-trigger');
    const before = await boxOf(bar);
    const lane = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--vp-sidebar-width').trim());
    await toggle(page).click();
    expect(await boxOf(bar)).toEqual(before);
    expect(lane).toBe('368px');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--vp-sidebar-width').trim())).toBe('368px');
  });

  test('the collapsed state survives a reload and the head script sets the attribute before hydration', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await toggle(page).click();
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), COLLAPSED_KEY)).toBe('on');
    await page.addInitScript(() => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive') return;
        (window as unknown as { __early: string }).__early =
          document.documentElement.getAttribute('data-explorer-collapsed') ?? '';
      });
    });
    await page.reload();
    expect(await page.evaluate(() => (window as unknown as { __early: string }).__early)).toBe('on');
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    await toggle(page).click();
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), COLLAPSED_KEY)).toBe('off');
  });

  test('an unknown stored value means expanded', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [COLLAPSED_KEY]: 'yes' });
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  });

  test('with the preview off the stored value does nothing and is kept for later', async ({ page }) => {
    await open(page, { [COLLAPSED_KEY]: 'on' });
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
    await expect(page.locator('.VPSidebar .nav-filter')).toBeVisible();
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'On', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'Off', exact: true }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
    expect(await page.evaluate((key) => localStorage.getItem(key), COLLAPSED_KEY)).toBe('on');
  });

  test('pressing a view while collapsed expands the list and selects it; pressing the selected view again collapses it, keeping focus', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [COLLAPSED_KEY]: 'on' });
    const framework = rail(page).getByRole('button', { name: 'Framework' });
    await framework.click();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
    await expect(framework).toHaveAttribute('aria-pressed', 'true');
    await expect(framework).toBeFocused();
    await expect(page.locator('.VPSidebar .nav-filter')).toBeVisible();
    // The selected view's own button, pressed collapsed, also expands.
    await toggle(page).click();
    await framework.click();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
    await expect(framework).toHaveAttribute('aria-pressed', 'true');
    // Pressed expanded, the selected view collapses the list and keeps focus.
    await framework.click();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
    expect(await page.evaluate((key) => localStorage.getItem(key), COLLAPSED_KEY)).toBe('on');
    await expect(framework).toHaveAttribute('aria-pressed', 'true');
    await expect(framework).toBeFocused();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    // The selected view button reports the list state itself; the others carry no aria-expanded.
    await expect(framework).toHaveAttribute('aria-expanded', 'false');
    await expect(rail(page).getByRole('button', { name: 'Services' })).not.toHaveAttribute('aria-expanded');
  });

  test('pressing the selected view while the list is shown collapses it, by mouse, Enter and Space', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    for (const name of ['Services', 'Framework', 'Packages', 'Favorites']) {
      for (const how of ['click', 'Enter', 'Space'] as const) {
        const button = rail(page).getByRole('button', { name });
        // Expand on this view: a press while collapsed expands and selects it.
        if ((await page.locator('html').getAttribute('data-explorer-collapsed')) === 'on') await button.click();
        else if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
        await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        await expect(button).toHaveAttribute('aria-expanded', 'true');
        if (how === 'click') {await button.click();} else {
          await button.focus();
          await page.keyboard.press(how);
        }
        await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        await expect(button).toHaveAttribute('aria-expanded', 'false');
        await expect(button).toBeFocused();
      }
    }
  });

  test('pressing a view that is not selected while the list is shown only switches the view', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const services = rail(page).getByRole('button', { name: 'Services' });
    const framework = rail(page).getByRole('button', { name: 'Framework' });
    // Services is the default view, so it is selected without a press.
    await expect(services).toHaveAttribute('aria-pressed', 'true');
    await framework.click();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
    await expect(framework).toHaveAttribute('aria-pressed', 'true');
    await expect(services).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.VPSidebar .nav-filter')).toBeVisible();
  });

  test('Tab goes through the five views, Locate, then the toggle, then the page; collapsed, no list control takes focus', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [COLLAPSED_KEY]: 'on' });
    await rail(page).getByRole('button', { name: 'Favorites' }).focus();
    for (const name of ['Services', 'Framework', 'Packages', 'Related']) {
      await page.keyboard.press('Tab');
      await expect(rail(page).getByRole('button', { name })).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(rail(page).getByRole('button', { name: 'Locate current page' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(toggle(page)).toBeFocused();
    await page.keyboard.press('Tab');
    const inListOrRail = await page.evaluate(
      () => !!document.activeElement?.closest('.VPSidebar') || document.activeElement === document.body,
    );
    expect(inListOrRail, 'focus left the sidebar for the page').toBe(false);
    await expect(page.locator('.VPSidebar .nav-filter-input')).toBeHidden();
  });

  test('the toggle takes the hover ink of the list rows in dark mode', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', 'vitepress-theme-appearance': 'dark' });
    await expect(page.locator('html')).toHaveClass(/dark/);
    await toggle(page).hover();
    const hoverInk = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--explorer-sub-hover)';
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    // The rail buttons transition their color, so wait for it to settle.
    await expect.poll(() => toggle(page).evaluate((el) => getComputedStyle(el).color)).toBe(hoverInk);
  });

  test('the list comes back at the scroll position it had', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    // The list first scrolls to the current page's row; scroll after that, so it does not overwrite the position.
    let last = -1;
    await expect
      .poll(
        async () => {
          const top = await page.locator('.VPSidebar').evaluate((el) => el.scrollTop);
          const settled = top > 0 && top === last;
          last = top;
          return settled;
        },
        { intervals: [250] },
      )
      .toBe(true);
    const scrolled = await page.locator('.VPSidebar').evaluate((el) => {
      el.scrollTo(0, 300);
      return el.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);
    await toggle(page).click();
    await toggle(page).click();
    expect(await page.locator('.VPSidebar').evaluate((el) => el.scrollTop)).toBe(scrolled);
  });

  test('on a short viewport the focused toggle scrolls into view and covers no view button', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 300 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await toggle(page).focus();
    const railBox = await boxOf(rail(page));
    const toggleBox = await boxOf(toggle(page));
    expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(railBox.y + railBox.height);
    const lastView = await boxOf(rail(page).getByRole('button', { name: 'Related' }));
    expect(lastView.y + lastView.height).toBeLessThanOrEqual(toggleBox.y);
  });

  test('on a phone there is no toggle and a stored collapsed value changes nothing', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 760 });
    await open(page, { [PREVIEW_KEY]: 'on', [COLLAPSED_KEY]: 'on' });
    await page.locator('.VPLocalNav button.menu').click();
    await expect(page.locator('.VPSidebar .nav-filter')).toBeVisible();
    await expect(rail(page)).toBeVisible();
    await expect(toggle(page)).toBeHidden();
    // Tab runs from the last view to Locate, past the hidden toggle to Close Explorer, then to the filter.
    await rail(page).getByRole('button', { name: 'Related' }).focus();
    await page.keyboard.press('Tab');
    await expect(rail(page).getByRole('button', { name: 'Locate current page' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(closeButton(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.VPSidebar .nav-filter-input')).toBeFocused();
    // Picking a view in the drawer must not overwrite the reader's desktop choice.
    await rail(page).getByRole('button', { name: 'Framework' }).click();
    await expect(page.locator('.VPSidebar')).toHaveClass(/open/);
    await expect(page.locator('.explorer-view-name')).toHaveText('Framework');
    expect(await page.evaluate((key) => localStorage.getItem(key), COLLAPSED_KEY)).toBe('on');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
    // Locate in the drawer does not overwrite the desktop choice either.
    await rail(page).getByRole('button', { name: 'Locate current page' }).click();
    expect(await page.evaluate((key) => localStorage.getItem(key), COLLAPSED_KEY)).toBe('on');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
  });

  for (const width of [960, 1024, 1279]) {
    test(`collapsed at ${width}px the "On this page" bar keeps its place relative to the page`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, { [PREVIEW_KEY]: 'on' });
      const outline = page.locator('.VPLocalNavOutlineDropdown > button');
      const doc = page.locator('.VPDoc');
      // Expanded, the dropdown button sits a fixed distance right of the page area's left edge.
      const offset = (await boxOf(outline)).x - (await boxOf(doc)).x;
      await toggle(page).click();
      await expect(page.locator('html')).toHaveAttribute('data-explorer-collapsed', 'on');
      expect((await boxOf(doc)).x).toBe(48);
      expect((await boxOf(outline)).x - 48).toBe(offset);
    });
  }
});

test.describe('explorer preview on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('the local bar button reads Explorer with a compass; with the preview off it reads Menu', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const menu = menuButton(page);
    await expect(menu).toHaveText('Explorer');
    await expect(page.getByRole('button', { name: 'Explorer', exact: true })).toBeVisible();
    const glyph = menu.locator('.glyph');
    expect(await glyphIcon(glyph)).toBe('compass');
    const glyphBox = (await glyph.boundingBox())!;
    expect(glyphBox.width).toBe(20);
    expect(glyphBox.height).toBe(20);
    const box = (await menu.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(32);

    await open(page, { [PREVIEW_KEY]: 'off' });
    await expect(menuButton(page)).toHaveText('Menu');
    await expect(menuButton(page).locator('.vpi-align-left')).toBeAttached();
  });

  test('the drawer is one pane: the rail at its left edge and the list beside it, with no Views button or scrim', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' }, true);
    await menuButton(page).click();
    await expect.poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x).toBe(0);
    await expect(rail(page)).toBeVisible();
    const railBox = await boxOf(rail(page));
    expect([railBox.x, railBox.y, railBox.width, railBox.height]).toEqual([0, 0, 48, 760]);
    await expect(page.getByRole('button', { name: /^Views/ })).toHaveCount(0);
    await expect(page.locator('.explorer-rail-scrim')).toHaveCount(0);
    await expect(rail(page)).toHaveCSS('box-shadow', 'none');

    const names = ['Favorites', 'Services', 'Framework', 'Packages', 'Related'];
    await expect(rail(page).locator('.explorer-rail-button[data-view]')).toHaveText(names);
    for (const name of names) {
      const button = rail(page).getByRole('button', { name, exact: true });
      const box = await boxOf(button);
      expect([box.x, box.width, box.height], name).toEqual([4, 40, 40]);
      const hit = await button.evaluate((el) => getComputedStyle(el, '::after').inset);
      expect(hit, `${name}'s hit area`).toBe('-2px');
    }
    await expect(rail(page).locator('.explorer-rail-divider')).toHaveCSS('width', '32px');
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);

    const name = page.locator('.explorer-view-name');
    await expect(name).toHaveText('Services');
    const nameBox = await boxOf(name);
    expect([nameBox.x, nameBox.height]).toEqual([64, 32]);
    await expect(name).toHaveCSS('font-size', '13px');
    await expect(name).toHaveCSS('font-weight', '700');
    await expect(name).toHaveCSS('margin-bottom', '8px');
    const list = await boxOf(page.locator('.VPSidebar .api-sidebar'));
    expect([list.x, list.width]).toEqual([64, 295]);

    await rail(page).getByRole('button', { name: 'Favorites' }).click();
    await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
    await expect(name).toHaveCount(0);
    await expect(page.locator('.favorites-static-heading')).toHaveText('Favorites (2)');
    await expect(page.locator('.favorites-section .favorites-link')).toHaveText(['Queue · SQS', 'Topic · SNS']);
  });

  test('a press on a view switches the list in place and writes no collapsed value', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    const services = rail(page).getByRole('button', { name: 'Services' });
    await expect(services).toHaveAttribute('aria-pressed', 'true');
    // In the drawer the view buttons do not control the list column, so none carries aria-expanded.
    await expect(services).not.toHaveAttribute('aria-expanded');
    for (const view of ['Packages', 'Framework', 'Related', 'Services']) {
      const button = rail(page).getByRole('button', { name: view, exact: true });
      await button.click();
      await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(button).toBeFocused();
      await expect(page.locator('.explorer-view-name')).toHaveText(view);
    }
    expect(await page.evaluate((key) => localStorage.getItem(key), COLLAPSED_KEY)).toBeNull();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed');
  });

  test('the rail buttons sit in the tab order with Close Explorer last, before the filter', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    await expect(closeButton(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.VPSidebar .nav-filter-input')).toBeFocused();
    await rail(page).getByRole('button', { name: 'Favorites' }).focus();
    for (const name of ['Services', 'Framework', 'Packages', 'Related', 'Locate current page', 'Close Explorer']) {
      await page.keyboard.press('Tab');
      await expect(rail(page).getByRole('button', { name, exact: true })).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(page.locator('.VPSidebar .nav-filter-input')).toBeFocused();
  });

  test('the phone menu keeps all its setting rows with the preview on, and the switch there turns it off', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await page.locator('.VPNavBarHamburger').click();
    const screen = page.locator('.VPNavScreen');
    const group = screen.getByRole('group', { name: 'Explorer preview' });
    await expect(group).toBeVisible();
    for (const name of ['Off', 'On']) {
      const box = await group.getByRole('button', { name, exact: true }).boundingBox();
      expect(box!.width, `the ${name} segment is at least 32px wide`).toBeGreaterThanOrEqual(32);
      expect(box!.height, `the ${name} segment is at least 32px tall`).toBeGreaterThanOrEqual(32);
    }
    await expect(group.getByRole('button', { name: 'On', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(screen.getByRole('group', { name: 'Navigation' })).toBeVisible();
    await expect(screen.getByRole('group', { name: 'Site theme' })).toBeVisible();
    await group.getByRole('button', { name: 'Off', exact: true }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-preview', /.*/);
    await expect(group.getByRole('button', { name: 'Off', exact: true })).toBeFocused();
  });

  test('the phone menu offers the preview switch, and turning it on keeps the rows and the focus', async ({ page }) => {
    await open(page);
    await page.locator('.VPNavBarHamburger').click();
    const screen = page.locator('.VPNavScreen');
    const group = screen.getByRole('group', { name: 'Explorer preview' });
    await expect(group).toBeVisible();
    await group.getByRole('button', { name: 'On', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-preview', 'on');
    await expect(group).toBeVisible();
    await expect(screen.getByRole('group', { name: 'Navigation' })).toBeVisible();
    await expect(group.getByRole('button', { name: 'On', exact: true })).toBeFocused();
  });
  test('at 800px the gear is in the bar with the preview on, and turning it off from there closes the panel and returns focus to the gear', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 700 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    const gear = page.locator('.VPNavBar .settings-trigger');
    await expect(gear).toBeVisible();
    await gear.click();
    const panel = page.locator('#settings-menu-panel');
    for (const name of ['Off', 'On']) {
      const box = await panel.getByRole('group', { name: 'Explorer preview' }).getByRole('button', { name, exact: true }).boundingBox();
      expect(box!.width, `the ${name} segment is at least 44px wide`).toBeGreaterThanOrEqual(44);
      expect(box!.height, `the ${name} segment is at least 44px tall`).toBeGreaterThanOrEqual(44);
    }
    await panel.getByRole('button', { name: 'Off', exact: true }).click();
    await expect(rail(page)).toHaveCount(0);
    await expect(gear).toBeFocused();
    await expect(page.locator('#settings-menu-panel')).toBeHidden();
  });
  test('the drawer fills the viewport with the rail and 16px gutters, so the list column is 295px wide and rows stay 32px tall', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await page.locator('.VPLocalNav button.menu').click();
    const sidebar = page.locator('.VPSidebar');
    await expect(sidebar).toHaveCSS('padding-left', '64px');
    await expect(sidebar).toHaveCSS('padding-right', '16px');
    await expect(sidebar).toHaveCSS('padding-top', '32px');
    await expect(sidebar).toHaveCSS('padding-bottom', '96px');
    await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(0);
    expect((await sidebar.boundingBox())!.width).toBe(375);
    const list = (await page.locator('.VPSidebar .api-sidebar').boundingBox())!;
    expect(list.x).toBe(64);
    expect(list.width).toBe(295);

    expect((await page.locator('.explorer-view-name').boundingBox())!.height).toBe(32);
    const heights = await page
      .locator('.VPSidebar .api-sidebar a:visible, .VPSidebar .api-sidebar button:visible')
      .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(0);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(32);
  });

  test('with the preview off the drawer keeps its 32px gutters', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'off' });
    await page.locator('.VPLocalNav button.menu').click();
    const sidebar = page.locator('.VPSidebar');
    await expect(sidebar).toHaveCSS('padding-left', '32px');
    await expect(sidebar).toHaveCSS('padding-right', '32px');
    await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(0);
    expect((await sidebar.boundingBox())!.width).toBe(311);
    expect((await page.locator('.VPSidebar .api-sidebar').boundingBox())!.width).toBe(247);
    await expect(closeButton(page)).toHaveCount(0);
  });

  test('the drawer is the full viewport width below 600px and up to 368px wide from 600px up', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    const sidebar = page.locator('.VPSidebar');
    const list = page.locator('.VPSidebar .api-sidebar');
    // Measured once the drawer has slid in: its transform skews the boxes by a fraction of a pixel on the way.
    await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(0);
    for (const width of [320, 360, 375, 390, 430, 599]) {
      await page.setViewportSize({ width, height: 760 });
      await expect.poll(async () => (await sidebar.boundingBox())!.width, `the drawer at ${width}px`).toBe(width);
      await expect
        .poll(async () => (await list.boundingBox())!.width, `the list column at ${width}px`)
        .toBe(width - 80);
      await expect(closeButton(page), `the close button at ${width}px`).toBeVisible();
    }
    for (const viewport of [
      { width: 600, height: 760 },
      { width: 768, height: 760 },
      { width: 959, height: 760 },
      { width: 667, height: 375 },
      { width: 812, height: 375 },
    ]) {
      await page.setViewportSize(viewport);
      await expect
        .poll(async () => (await sidebar.boundingBox())!.width, `the drawer at ${viewport.width}px`)
        .toBe(Math.min(viewport.width - 64, 368));
      await expect
        .poll(async () => (await list.boundingBox())!.width, `the list column at ${viewport.width}px`)
        .toBe(288);
      await expect(closeButton(page), `the close button at ${viewport.width}px`).toBeVisible();
    }
  });

  test('at 599px the drawer covers the page and its backdrop; at 600px a tap on the dimmed page closes it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 599, height: 760 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    const sidebar = page.locator('.VPSidebar');
    await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(0);
    const inDrawer = (x: number) =>
      page.evaluate((px) => document.elementFromPoint(px, 400)?.closest('.VPSidebar') !== null, x);
    expect(await inDrawer(1), 'the left edge is the drawer').toBe(true);
    expect(await inDrawer(598), 'the right edge is the drawer').toBe(true);

    await page.setViewportSize({ width: 600, height: 760 });
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(368);
    expect(await inDrawer(598), 'the page shows beside the drawer').toBe(false);
    await page.mouse.click(500, 400);
    await expect(sidebar).not.toHaveClass(/\bopen\b/);
  });

  test('Close Explorer is a 40px rail button with a 20px x and a 44px hit area, at the bottom of the rail', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    const close = closeButton(page);
    await expect(close).toBeVisible();
    await expect(close).toHaveAttribute('aria-controls', 'VPSidebarNav');
    await expect(page.locator('.VPSidebar #VPSidebarNav')).toBeAttached();

    await expect.poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x).toBe(0);
    const box = (await close.boundingBox())!;
    const railBox = (await rail(page).boundingBox())!;
    // The rail's 8px bottom padding under the button.
    expect([box.x, box.width, box.height, railBox.y + railBox.height - (box.y + box.height)]).toEqual([4, 40, 40, 8]);
    const glyph = close.locator('.glyph');
    expect(await glyphIcon(glyph)).toBe('x');
    const glyphBox = (await glyph.boundingBox())!;
    expect(glyphBox.width).toBe(20);
    expect(glyphBox.height).toBe(20);
    // A 44px hit area, as on every rail button.
    expect(await close.evaluate((el) => getComputedStyle(el, '::after').inset)).toBe('-2px');

    // The view name row spans the list column: nothing is reserved at its right end.
    const name = (await page.locator('.explorer-view-name').boundingBox())!;
    const list = (await page.locator('.VPSidebar .api-sidebar').boundingBox())!;
    expect([name.x, name.width]).toEqual([list.x, list.width]);
    await expect(page.locator('.explorer-close')).toHaveCount(0);
  });

  test('opening the drawer focuses the close button; Enter, Space, a tap and Escape close it from there', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const menu = menuButton(page);
    const sidebar = page.locator('.VPSidebar');
    const close = closeButton(page);
    await expect(close, 'no close button while the drawer is closed').toBeHidden();

    for (const key of ['Enter', 'Space', 'Escape']) {
      await menu.focus();
      await page.keyboard.press('Enter');
      await expect(sidebar).toHaveClass(/\bopen\b/);
      await expect(close, `the close button takes focus before ${key}`).toBeFocused();
      await expect(close).toHaveCSS('outline-style', 'solid');
      await expect(close).toHaveCSS('outline-width', '2px');
      await expect(close).toHaveCSS('outline-offset', '0px');
      await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
      await page.keyboard.press(key);
      await expect(sidebar, `${key} closes the drawer`).not.toHaveClass(/\bopen\b/);
      await expect(menu, `${key} returns focus to the Menu button`).toBeFocused();
      await expect(close).toBeHidden();
      await expect(page.locator('body')).toHaveCSS('overflow', 'visible');
    }

    await menu.click();
    await expect(close).toBeFocused();
    await close.click();
    await expect(sidebar).not.toHaveClass(/\bopen\b/);
    await expect(menu).toBeFocused();
  });

  test('focusing the close button leaves the list where it was, with the current page row in view', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const sidebar = page.locator('.VPSidebar');
    const active = page.locator('.VPSidebar .api-sidebar-link.active');
    await expect(active).toBeAttached();
    // The list centers the current page row once its rows have loaded; wait until that scroll has come to rest.
    let before = -1;
    await expect
      .poll(
        async () => {
          const top = await sidebar.evaluate((el) => el.scrollTop);
          const settled = top > 0 && top === before;
          before = top;
          return settled;
        },
        { intervals: [500] },
      )
      .toBe(true);
    await menuButton(page).click();
    await expect(closeButton(page)).toBeFocused();
    await expect(active).toBeInViewport({ ratio: 1 });
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBe(before);

    // The wrap from the last row moves focus to the rail, which is fixed, without scrolling the list back up.
    await rail(page).getByRole('button', { name: 'Favorites' }).focus();
    await page.keyboard.press('Shift+Tab');
    const atEnd = await sidebar.evaluate((el) => el.scrollTop);
    expect(atEnd).toBeGreaterThan(before);
    await page.keyboard.press('Tab');
    await expect(rail(page).getByRole('button', { name: 'Favorites' })).toBeFocused();
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBe(atEnd);
  });

  test('Tab runs from the first rail button through the drawer and wraps there, below 600px only', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    const close = closeButton(page);
    const first = rail(page).getByRole('button', { name: 'Favorites' });
    const last = page.locator('.VPSidebar .api-sidebar a:visible, .VPSidebar .api-sidebar button:visible').last();
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(rail(page).getByRole('button', { name: 'Locate current page' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.VPSidebar .nav-filter-input')).toBeFocused();

    await first.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(last, 'Shift+Tab on the first rail button moves to the last row').toBeFocused();
    await page.keyboard.press('Tab');
    await expect(first, 'Tab on the last row moves to the first rail button').toBeFocused();

    // From 600px the page beside the drawer is visible, so Tab leaves the drawer for it.
    await page.setViewportSize({ width: 700, height: 760 });
    await last.focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('.VPSidebar') === null)).toBe(true);
    await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
  });

  test('Shift+Tab from the drawer itself, focused by a click between rows, wraps to the last row', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    await expect(closeButton(page)).toBeFocused();
    const nav = page.locator('#VPSidebarNav');
    const last = page.locator('.VPSidebar .api-sidebar a:visible, .VPSidebar .api-sidebar button:visible').last();
    await nav.focus();
    await expect(nav).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(last).toBeFocused();

    // Forward from there, Tab reaches the first rail button.
    await nav.focus();
    await page.keyboard.press('Tab');
    await expect(rail(page).getByRole('button', { name: 'Favorites' })).toBeFocused();
  });

  test('narrowing below 600px with the drawer open moves focus from the covered page to the close button', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 700, height: 760 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    const menu = menuButton(page);
    const sidebar = page.locator('.VPSidebar');
    await menu.focus();
    await page.keyboard.press('Enter');
    await expect(sidebar).toHaveClass(/\bopen\b/);
    await expect(closeButton(page), 'the close button is in the rail from 600px up too').toBeVisible();
    await expect(closeButton(page), 'but opening there does not focus it').not.toBeFocused();

    // Opened from 600px up, the drawer holds focus itself and no control in it does.
    await page.setViewportSize({ width: 375, height: 760 });
    await expect(closeButton(page)).toBeFocused();
    await expect(sidebar).toHaveClass(/\bopen\b/);
    // The drawer placed that focus, so the button shows no tooltip, though a key press opened the drawer.
    expect(await closeButton(page).evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(0);
    // Longer than the 700ms a tooltip waits at most for the drawer's slide.
    await page.waitForTimeout(900);
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveCount(0);

    // Focus on the page beside the drawer, which the narrowed drawer then covers.
    await page.setViewportSize({ width: 700, height: 760 });
    await menu.focus();
    await expect(menu).toBeFocused();
    await page.setViewportSize({ width: 375, height: 760 });
    await expect(closeButton(page)).toBeFocused();
    await expect(sidebar).toHaveClass(/\bopen\b/);

    // A control in the drawer keeps its focus when the drawer narrows.
    await page.setViewportSize({ width: 700, height: 760 });
    const filter = page.locator('.VPSidebar .nav-filter-input');
    await filter.focus();
    await page.setViewportSize({ width: 375, height: 760 });
    await expect(closeButton(page)).toBeVisible();
    await expect(filter).toBeFocused();
  });

  test('below 600px the page behind the open drawer is inert, and every way of closing the drawer gives it back', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const menu = menuButton(page);
    const sidebar = page.locator('.VPSidebar');
    const close = closeButton(page);
    expect(await behindDrawer(page)).toBe('reachable');

    // Space clicks on its release, so the close runs inside a real keyup; Enter and a tap do not.
    for (const how of ['Escape', 'Enter', 'Space', 'a tap']) {
      await menu.focus();
      await page.keyboard.press('Enter');
      await expect(close).toBeFocused();
      await expect.poll(() => behindDrawer(page), `the page is inert before ${how}`).toBe('inert');
      expect(await sidebar.evaluate((el) => (el as HTMLElement).inert), 'the drawer is not inert').toBe(false);
      // Nothing behind the drawer takes focus or is in the accessibility tree, so a screen reader stays in the drawer.
      const focused = await menu.evaluate((el) => {
        (el as HTMLElement).focus();
        return document.activeElement === el;
      });
      expect(focused, 'the Menu button cannot take focus').toBe(false);
      if (how === 'a tap') await close.click();
      else await page.keyboard.press(how);
      await expect(sidebar, `${how} closes the drawer`).not.toHaveClass(/\bopen\b/);
      await expect(menu, `${how} returns focus to the Menu button`).toBeFocused();
      await expect.poll(() => behindDrawer(page), `the page is back after ${how}`).toBe('reachable');
    }

    // The search shortcut clicks the search button of the inert nav bar; the dialog itself is outside the layout.
    await menu.click();
    await expect.poll(() => behindDrawer(page)).toBe('inert');
    await page.keyboard.press('/');
    await expect(page.locator('#search-input')).toBeFocused();
  });

  test('the page stays inert when Escape closes the Filter settings sheet, and follows the drawer across 600px and a route change', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const sidebar = page.locator('.VPSidebar');
    await menuButton(page).click();
    await expect.poll(() => behindDrawer(page)).toBe('inert');

    // The Filter settings sheet takes the Escape and stops its release; it is outside the layout and closes alone.
    await page.getByRole('button', { name: /^Filter settings/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filter settings' });
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(sidebar).toHaveClass(/\bopen\b/);
    await expect.poll(() => behindDrawer(page), 'the page behind the drawer after the sheet closes').toBe('inert');

    await page.setViewportSize({ width: 700, height: 760 });
    await expect.poll(() => behindDrawer(page), 'from 600px up the page shows beside the drawer').toBe('reachable');
    await page.setViewportSize({ width: 375, height: 760 });
    await expect.poll(() => behindDrawer(page), 'narrowed again, the drawer covers the page').toBe('inert');

    // A row opens its page. The drawer closes and focus goes to the top of the new page, as it does with the
    // preview off: the skip link's focus target is a child of the layout, so it is given back before the move.
    await page.evaluate((href) => {
      (document.querySelector(`.VPSidebar a[href$="${href}"]`) as HTMLAnchorElement).click();
    }, CFN_QUEUE_PAGE);
    await expect(page).toHaveURL(new RegExp(`${CFN_QUEUE_PAGE}$`));
    await expect(sidebar).not.toHaveClass(/\bopen\b/);
    await expect.poll(() => behindDrawer(page), 'the page is back after the route change').toBe('reachable');
    const onTop = () =>
      page.evaluate(() => document.activeElement === document.querySelector('.Layout > span[tabindex="-1"]'));
    expect(await onTop(), 'focus is on the skip link target').toBe(true);
  });

  test('with the preview off the page behind the open drawer is not inert', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'off' });
    await menuButton(page).click();
    const sidebar = page.locator('.VPSidebar');
    await expect.poll(async () => (await sidebar.boundingBox())!.x).toBe(0);
    expect(await behindDrawer(page)).toBe('reachable');
  });

  test('on a viewport too short for the rail, opening the drawer scrolls the rail to Close Explorer', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 260 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    const close = closeButton(page);
    await expect(close).toBeFocused();
    await expect(close).toBeInViewport({ ratio: 1 });
    // The wrap to the first rail button brings it back into view.
    const first = rail(page).getByRole('button', { name: 'Favorites' });
    await expect(first).not.toBeInViewport({ ratio: 1 });
    await page.locator('.VPSidebar .api-sidebar a:visible, .VPSidebar .api-sidebar button:visible').last().focus();
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport({ ratio: 1 });
  });

  test('widening to 960px while Close Explorer has focus moves focus to the selected view button', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    await expect(closeButton(page)).toBeFocused();
    // From 600px the drawer stays open and the button stays in the rail, so focus stays on it.
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(closeButton(page)).toBeFocused();
    await page.setViewportSize({ width: 960, height: 760 });
    await expect(closeButton(page)).toBeHidden();
    await expect(rail(page).getByRole('button', { name: 'Services' })).toBeFocused();
  });

  test('in the Favorites view the heading row spans the list column, with nothing reserved at its right end', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'favorites' }, true);
    await menuButton(page).click();
    await expect(closeButton(page)).toBeVisible();
    await expect.poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x).toBe(0);
    const headRow = page.locator('.VPSidebar .favorites-view-head');
    await expect(headRow).toHaveCSS('margin-right', '0px');
    const head = (await headRow.boundingBox())!;
    const list = (await page.locator('.VPSidebar .favorites-section').first().boundingBox())!;
    expect(head.x + head.width).toBe(list.x + list.width);
    await expect(page.locator('.VPSidebar .sidebar-header')).not.toHaveCSS('position', 'relative');
  });

  test('in forced colors the drawer list starts at 80px, clear of the rail and its scrollbar gutter', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    await expect.poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x).toBe(0);
    await expect(page.locator('.VPSidebar')).toHaveCSS('padding-left', '80px');
    expect((await page.locator('.VPSidebar .api-sidebar').boundingBox())!.x).toBe(80);
    const railBox = (await rail(page).boundingBox())!;
    expect(railBox.x + railBox.width).toBeLessThanOrEqual(80);
  });

  test('the rail stays fixed to the viewport when the drawer scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 400 });
    await open(page, { [PREVIEW_KEY]: 'on' });
    await page.locator('.VPLocalNav button.menu').click();
    await expect(rail(page)).toBeVisible();
    // The drawer slides in with a transform, which carries the fixed rail with it until the slide ends.
    await expect.poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x).toBe(0);
    const scrolled = await page.locator('.VPSidebar').evaluate((el) => {
      el.scrollTo(0, 200);
      return el.scrollTop;
    });
    expect(scrolled, 'the drawer scrolled').toBeGreaterThan(0);
    const box = (await rail(page).boundingBox())!;
    expect(box.y).toBe(0);
    expect(box.height).toBe(400);
  });

  test('the closed drawer keeps its rail out of the tab order and the accessibility tree', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await expect(menuButton(page)).toHaveText('Explorer');
    await expect(rail(page)).toBeHidden();
    // Out of the accessibility tree: the role query finds no navigation, and the element is `visibility: hidden`.
    await expect(page.locator('.ExplorerRail')).toHaveCSS('visibility', 'hidden');
    await menuButton(page).click();
    await expect(rail(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.VPSidebar')).not.toHaveClass(/\bopen\b/);
    await expect(rail(page)).toBeHidden();
    // Tab from the Explorer button never lands on a rail button of the closed drawer.
    await menuButton(page).focus();
    for (let presses = 0; presses < 8; presses++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement?.closest('.ExplorerRail') === null)).toBe(true);
    }
  });

  test('Escape on a rail button closes the drawer and returns focus to the Explorer button', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await menuButton(page).click();
    await rail(page).getByRole('button', { name: 'Packages' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.VPSidebar')).not.toHaveClass(/\bopen\b/);
    await expect(menuButton(page)).toBeFocused();
  });

});

// The Services view: one A to Z list of the services, each open one listing Overview, Modules, Resources,
// Constructs and Types (docs/adr/2026-11-28-explorer-services-view.md). The fixture keeps the complete sidebar
// skeleton and chunks (every service) while its pages are pruned to SNS, SQS, Codestar and the framework.
test.describe('explorer preview Services view', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  const list = (page: Page) => page.getByRole('navigation', { name: 'Services', exact: true });
  // The service rows: the list's own items, not the rows nested under an open service.
  const rootItems = (page: Page) => list(page).locator(':scope > .api-sidebar-list > .api-sidebar-item');
  const rootNames = (page: Page) =>
    list(page).locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group .api-sidebar-text');
  // A service row's name span ends with a comma and its count with a noun, both unpainted (font-size 0) but part
  // of the text, so the row reads `S3, 88 constructs and types`; the painted parts are read through these.
  const paintedNames = async (page: Page) => (await rootNames(page).allTextContents()).map((t) => t.replace(/,$/, ''));
  const countOf = async (row: ReturnType<Page['locator']>) => Number.parseInt((await row.locator('.api-sidebar-count').textContent()) ?? '', 10);
  const serviceItem = (page: Page, name: string) =>
    rootItems(page).filter({ has: page.getByRole('button', { name: new RegExp(`^${name}, `) }) });
  const serviceRow = (page: Page, name: string) => list(page).getByRole('button', { name: new RegExp(`^${name}, `) });
  const locate = (page: Page) => page.locator('.ExplorerRail .explorer-rail-locate');
  // Opens every closed resource fold of an open service, so the rows of its constructs are listed.
  const openResourceFolds = async (service: ReturnType<Page['locator']>) => {
    const folds = service.locator('.api-sidebar-part[data-part="Resources"] > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group');
    for (const fold of await folds.all()) {
      if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
    }
  };

  test('with the preview off, a row caret is the same Lucide chevron, with no text glyph', async ({ page }) => {
    await open(page, {});
    const caret = page.locator('.VPSidebar .api-sidebar-group .api-sidebar-caret').first();
    await expect(caret).toBeVisible();
    await expect(caret).toHaveText('');
    const mark = await caret.evaluate((el) => {
      const before = getComputedStyle(el, '::before');
      return { mask: before.maskImage, width: before.width, height: before.height };
    });
    expect(/lucide-(?!static)([a-z0-9-]+)/.exec(mark.mask)?.[1]).toBe('chevron-right');
    expect([mark.width, mark.height]).toEqual(['16px', '16px']);
  });

  test('a row caret is the Lucide chevron in a 16px box, with no text glyph painted', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    const caret = serviceRow(page, 'SQS').locator('.api-sidebar-caret');
    const mark = await caret.evaluate((el) => {
      const before = getComputedStyle(el, '::before');
      return { mask: before.maskImage, width: before.width, height: before.height };
    });
    expect(/lucide-(?!static)([a-z0-9-]+)/.exec(mark.mask)?.[1]).toBe('chevron-right');
    expect([mark.width, mark.height]).toEqual(['16px', '16px']);
    await expect(caret).toHaveText('');
    // The caret box is the row's first 20px line, so the chevron centers on it (4px padding + 10px). Both boxes are
    // read in one evaluation: the load-time reveal scrolls the list, so two reads can land on different frames.
    const { rowTop, caretCenter } = await caret.evaluate((el) => {
      const c = el.getBoundingClientRect();
      return { rowTop: el.closest('button')!.getBoundingClientRect().top, caretCenter: c.top + c.height / 2 };
    });
    expect(caretCenter).toBeCloseTo(rowTop + 14, 0);
    // The 28px row: a 20px line and 4px padding. Measured on a row with no count, because a count's fixed 20px
    // line would hold a row at 28px whatever the line token is; precision 1 tells a 28px row from a 1.4 line's 27.6px.
    // The row under Queue in its fold: L2 rows come first, A to Z.
    const queueBase = list(page).getByRole('link', { name: 'QueueBase (L2 construct)' });
    await queueBase.scrollIntoViewIfNeeded();
    expect((await queueBase.boundingBox())!.height).toBeCloseTo(28, 1);
  });

  test('in forced colors a row caret keeps the system text color', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    const { ink, text } = await serviceRow(page, 'SQS').locator('.api-sidebar-caret').evaluate((el) => {
      const probe = document.createElement('span');
      probe.style.color = 'CanvasText';
      document.body.appendChild(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return { ink: getComputedStyle(el, '::before').backgroundColor, text: value };
    });
    expect(ink).toBe(text);
  });

  test('the rail lists Services after Favorites with its glyph; selecting it shows one A to Z list with counts', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'favorites' });
    const services = rail(page).getByRole('button', { name: 'Services' });
    await expect(rail(page).getByRole('button')).toHaveText([
      'Favorites', 'Services', 'Framework', 'Packages', 'Related', 'Collapse',
    ]);
    await expect(services).toHaveAttribute('aria-pressed', 'false');
    const box = await services.boundingBox();
    expect(box!.width).toBe(40);
    expect(box!.height).toBe(40);
    // Each rail glyph is a lucide icon, inlined as a mask like the other glyphs.
    await expect(services.locator('.glyph')).toHaveClass(/glyph-services/);
    expect(await glyphIcon(services.locator('.glyph'))).toBe('layout-grid');
    expect(await glyphIcon(rail(page).getByRole('button', { name: 'Favorites' }).locator('.glyph'))).toBe('star');

    await services.click();
    await expect(services).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('services');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'services');
    // The filter and Locate stay; the preview-off tree's section titles and Framework section are gone.
    await expect(page.getByRole('textbox', { name: 'Filter navigation in the sidebar' })).toBeVisible();
    await expect(locate(page)).toBeVisible();
    await expect(page.locator('.api-sidebar.services-view')).toBeVisible();
    await expect(page.locator('.api-sidebar-section-title')).toHaveCount(0);
    // One list: the Services section's rows, A to Z case-insensitive, EKS as two plain rows, no Framework row.
    const names = await paintedNames(page);
    expect(names.length).toBeGreaterThan(300);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
    expect(names).toEqual(expect.arrayContaining(['EKS (legacy)', 'EKS V2', 'SNS', 'SQS']));
    expect(names).not.toContain('aws-cdk-lib');
    expect(names).not.toContain('constructs');
    expect(names[0].localeCompare('EKS (legacy)', undefined, { sensitivity: 'base' })).toBeLessThan(0);
    // Every closed row shows a count from the skeleton: no chunk is fetched for it.
    await expect(list(page).locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group .api-sidebar-count')).toHaveCount(names.length);
    // The active page's service opens on load (the route's ancestors open, as in the preview-off tree); the others
    // are closed and show their row count from the skeleton, as `Name, N constructs and types`.
    await expect(serviceRow(page, 'SQS')).toHaveAttribute('aria-expanded', 'true');
    await expect(serviceRow(page, 'SNS')).toHaveAttribute('aria-expanded', 'false');
    const snsCount = await countOf(serviceRow(page, 'SNS'));
    expect(snsCount).toBeGreaterThan(0);
    await expect(serviceRow(page, 'SNS')).toHaveAccessibleName(`SNS, ${snsCount} constructs and types`);
    await expect(serviceRow(page, 'SNS').locator('.api-sidebar-count')).toHaveCSS('font-variant-numeric', 'tabular-nums');
  });

  test('an open service lists Overview, Resources and Types; its rows add up to the service count', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    const sqs = serviceItem(page, 'SQS');
    await expect(serviceRow(page, 'SQS')).toHaveAttribute('aria-expanded', 'true');
    const parts = sqs.locator('.api-sidebar-part');
    await expect(parts.locator('.api-sidebar-part-name')).toHaveText([/^Resources/, /^Types/]);
    await expect(sqs.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', new RegExp(SQS_OVERVIEW_PAGE.replace('.html', '')));
    const constructs = sqs.locator('.api-sidebar-part[data-part="Resources"]');
    await expect(constructs.getByRole('list', { name: 'Resources' })).toBeVisible();
    const rows = constructs.getByRole('link');
    const count = await countOf(serviceRow(page, 'SQS'));
    // One fold row per CloudFormation resource, closed except the one that holds the current page. SQS has no plain
    // rows, so the service counts the constructs of its folds, the type rows of their kind groups and those of its
    // Types part.
    const folds = constructs.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group');
    const foldCounts = await Promise.all((await folds.all()).map((fold) => countOf(fold)));
    await expect(folds.filter({ hasText: /^Queue,/ })).toHaveAttribute('aria-expanded', 'true');
    await expect(folds.filter({ hasText: /^QueuePolicy,/ })).toHaveAttribute('aria-expanded', 'false');
    await openResourceFolds(sqs);
    const constructCount = foldCounts.reduce((a, b) => a + b, 0);
    await expect(rows).toHaveCount(constructCount);
    const foldKinds = constructs.locator('[data-kind-group] > .api-sidebar-group');
    const foldTypes = (await Promise.all((await foldKinds.all()).map((kind) => countOf(kind)))).reduce((a, b) => a + b, 0);
    const typesPart = await countOf(sqs.locator('.api-sidebar-part[data-part="Types"] .api-sidebar-part-title'));
    expect(constructCount + foldTypes + typesPart).toBe(count);
    expect(count).toBeGreaterThan(constructCount);
    await expect(constructs.locator('.api-sidebar-part-title .api-sidebar-count')).toHaveText(new RegExp(`^${String(foldCounts.length)}\\b`));
    await expect(constructs.getByRole('button', { name: /^Resources, \d+ resources$/ })).toBeVisible();
    // The L2 before its L1, the current page selected, and tags on leveled rows.
    const texts = await rows.locator('.api-sidebar-name').allTextContents();
    expect(texts.indexOf('Queue')).toBeLessThan(texts.indexOf('CfnQueue'));
    await expect(sqs.getByRole('link', { name: 'Queue (L2 construct)' })).toHaveAttribute('aria-current', 'page');
    // The resource fold holds the current page, so its guide carries the accent.
    await expect(folds.filter({ hasText: /^Queue,/ }).locator('xpath=..')).toHaveAttribute('data-active-parent', '');
    await expect(sqs.getByRole('link', { name: 'Queue (L2 construct)' }).locator('.api-sidebar-level')).toHaveAttribute('data-level', 'L2');
    // Every SQS construct is tagged; S3's Asset and BucketDeployment represent no resource, so they are untagged rows
    // of the Constructs part, which follows its Resources part.
    await serviceRow(page, 'S3').scrollIntoViewIfNeeded();
    await serviceRow(page, 'S3').click();
    const s3 = serviceItem(page, 'S3');
    await expect(s3.getByRole('link', { name: 'Asset', exact: true })).toBeVisible();
    await expect(s3.locator('.api-sidebar-part-name')).toHaveText([/^Modules/, /^Resources/, /^Constructs/, /^Types/]);
    await openResourceFolds(s3);
    await expect(s3.locator('.api-sidebar-part[data-part="Resources"]').getByRole('link', { name: 'Asset', exact: true })).toHaveCount(0);
    await expect(s3.locator('.api-sidebar-part[data-part="Resources"]').locator('.api-sidebar-level').first()).toBeVisible();
    const asset = s3.locator('.api-sidebar-part[data-part="Constructs"]').getByRole('link', { name: 'Asset', exact: true });
    await expect(asset.locator('.api-sidebar-level')).toHaveCount(0);
    // S3 has other overview pages: the Modules part is a list named Modules whose links read as module id and
    // type count, in the list's own 14px sans like every other row.
    const modules = serviceItem(page, 'S3').locator('.api-sidebar-part[data-part="Modules"]');
    await expect(modules.getByRole('list', { name: 'Modules' })).toBeVisible();
    await expect(modules.getByRole('link').first()).toHaveAccessibleName(/^aws_s3_\w+, \d+ types?$/);
    const moduleName = modules.getByRole('link').first().locator('.api-sidebar-name');
    await expect(moduleName).toHaveCSS('font-size', '14px');
    await expect(moduleName).toHaveCSS('font-weight', '400');
    expect(await fontOf(moduleName)).toMatch(SANS);
    await expect(modules.getByRole('link').first()).toHaveAttribute('href', /aws-cdk-lib\.aws_s3_\w+-readme/);
    await serviceRow(page, 'S3').click();
    await serviceRow(page, 'SQS').scrollIntoViewIfNeeded();
    // Types: the closed kind groups of the types that belong to no resource, in the fixed order, opening to a flat
    // A to Z list.
    const types = sqs.locator('.api-sidebar-part[data-part="Types"]');
    const kinds = types.locator('[data-kind-group] > .api-sidebar-group');
    const kindNames = (await kinds.locator('.api-sidebar-text').allTextContents()).map((t) => t.replace(/,$/, ''));
    expect(kindNames).toContain('Structs');
    expect(kindNames).not.toContain('Others');
    const order = ['Mixins', 'Facades', 'Traits', 'Events', 'Enums', 'Structs', 'Interfaces', 'Classes'];
    expect(kindNames.map((k) => order.indexOf(k))).toEqual([...kindNames.map((k) => order.indexOf(k))].sort((a, b) => a - b));
    for (const kind of await kinds.all()) await expect(kind).toHaveAttribute('aria-expanded', 'false');
    const othersItem = types.locator('[data-kind-group]').filter({ hasText: 'Structs' });
    const others = othersItem.locator('> .api-sidebar-group');
    const othersCount = await countOf(others);
    await expect(others).toHaveAccessibleName(`Structs, ${othersCount} types`);
    await others.click();
    await expect(others).toHaveAttribute('aria-expanded', 'true');
    const otherRows = othersItem.getByRole('link');
    await expect(otherRows).toHaveCount(othersCount);
    const names = await otherRows.locator('.api-sidebar-name').allTextContents();
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
    expect(names).toContain('DeadLetterQueue');
    expect(names).not.toContain('QueueProps');
    // The sub-headings and counts use the view's quieter ink, the heading over the current page the accent; the
    // service name keeps text-1.
    const sub = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--explorer-sub').trim());
    expect(sub).toBe('#424650');
    await expect(types.locator('.api-sidebar-part-title')).toHaveCSS('color', 'rgb(66, 70, 80)');
    await expect(constructs.locator('.api-sidebar-part-title')).toHaveCSS('color', 'rgb(0, 26, 153)');
    await expect(constructs.locator('.api-sidebar-part-title')).toHaveCSS('font-size', '14px');
    await expect(constructs.locator('.api-sidebar-part-title')).toHaveCSS('padding-left', '14px');
    // On the 28px row grid: 4px above, a 20px line, 4px below.
    expect((await constructs.locator('.api-sidebar-part-title').boundingBox())!.height).toBeCloseTo(28, 1);
    await expect(serviceRow(page, 'SQS').locator('.api-sidebar-text')).toHaveCSS('color', 'rgb(15, 20, 26)');
    // Closing a service hides its rows. Opening another and reloading keeps it open: the choice is stored
    // (the active page's own service re-opens on load, as the preview-off tree reveals the page).
    await serviceRow(page, 'SQS').click();
    await expect(serviceRow(page, 'SQS')).toHaveAttribute('aria-expanded', 'false');
    await expect(sqs.locator('.api-sidebar-part')).toHaveCount(0);
    await serviceRow(page, 'SNS').click();
    await expect(serviceRow(page, 'SNS')).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('button', { name: /^Topic, \d+ constructs?$/ })).toBeVisible();
    await page.reload();
    await dismissConsent(page);
    await expect(serviceRow(page, 'SNS')).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('button', { name: /^Topic, \d+ constructs?$/ })).toBeVisible();
    // The Services view's SNS key is not the preview-off tree's: with SNS open here, the tree's SNS under its
    // Services heading is still closed, and turning the preview back on finds SNS still open.
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'Off', exact: true }).click();
    const treeSns = page.getByRole('navigation', { name: 'API reference navigation' }).getByRole('button', { name: 'SNS' });
    await expect(treeSns).toHaveAttribute('aria-expanded', 'false');
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'On', exact: true }).click();
    await page.locator('.VPNavBar .settings-trigger').click();
    await expect(serviceRow(page, 'SNS')).toHaveAttribute('aria-expanded', 'true');
    await serviceRow(page, 'SNS').click();
    await page.reload();
    await dismissConsent(page);
    await expect(serviceRow(page, 'SNS')).toHaveAttribute('aria-expanded', 'false');
  });

  test('Locate current page opens the service and selects the row; on a page in no service it switches to Packages', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, QUEUE_PROPS_PAGE);
    await expect(locate(page)).not.toHaveAttribute('aria-disabled', /.*/);
    // Fold the service, then Locate: the service opens, its Types group too, and the row is selected and focused.
    await serviceRow(page, 'SQS').click();
    await expect(serviceRow(page, 'SQS')).toHaveAttribute('aria-expanded', 'false');
    await locate(page).click();
    await expect(serviceRow(page, 'SQS')).toHaveAttribute('aria-expanded', 'true');
    const row = list(page).getByRole('link', { name: 'QueueProps', exact: true });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    // The label at rest (the pointer moved off it) takes the list views' quiet ink; the Framework view checks the
    // same.
    await page.mouse.move(0, 0);
    await expect(locate(page)).toHaveCSS('color', 'rgb(66, 70, 80)');

    // A page in a service stays in the view and says nothing.
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();

    // A page in no service: the control is live, with no dimming and no tooltip, and Locate goes to Packages.
    await page.goto(CONSTRUCT_PAGE);
    await expect(locate(page)).not.toHaveAttribute('aria-disabled', /.*/);
    await expect(locate(page)).not.toHaveAttribute('aria-describedby', /.*/);
    await expect(locate(page)).toHaveCSS('cursor', 'pointer');
    await expect(locate(page)).toHaveCSS('opacity', '1');
    await expect(tooltips(page)).toHaveCount(0);
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
    await locate(page).click();
    // The switch is a normal one: the rail button is selected, the choice is stored, and the page's row is selected
    // and has focus in the Packages list.
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('packages');
    const located = page.getByRole('navigation', { name: 'Packages', exact: true }).locator('.api-sidebar-link.active');
    await expect(located).toHaveAttribute('aria-current', 'page');
    await expect(located).toBeFocused();
    await expect(located).toBeInViewport();
    // The polite line says where the page went, and a reload stays on Packages.
    await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
    // `open` stores the view again on every load of this page, so the reload is checked in a second page of the
    // same context, which shares the storage.
    const again = await page.context().newPage();
    await again.goto(CONSTRUCT_PAGE);
    await dismissConsent(again);
    await expect(rail(again).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(again.locator('.explorer-rail-live')).toBeEmpty();
    await again.close();
    // Every press clears the line first: Locate again, now in Packages where the page has a row, says nothing.
    await locate(page).click();
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
    // A view picked on the rail clears the note left by Locate's own switch.
    await rail(page).getByRole('button', { name: 'Services' }).click();
    await locate(page).click();
    await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
    await rail(page).getByRole('button', { name: 'Services' }).click();
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
    // The button stays while a filter is active.
    await locate(page).click();
    await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.fill('construct');
    await expect(locate(page)).toHaveCount(1);
    await filter.fill('');
    // The note left by the switch outlives the filter.
    await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
    // The preview-off tree has the text row, with no dimmed state on the same page.
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'Off', exact: true }).click();
    await expect(locate(page)).toHaveCount(0);
    const textRow = page.locator('button.sidebar-jump-current');
    await expect(textRow).not.toHaveAttribute('aria-disabled', /.*/);
    // Turning the preview back on brings the rail back with an empty live line.
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'On', exact: true }).click();
    await expect(page.locator('.explorer-rail-live')).toHaveCount(1);
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
    await expect(tooltips(page)).toHaveCount(0);
  });

  test('Locate current page is a rail button above the collapse toggle, and the filter box has no Locate row', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, QUEUE_PROPS_PAGE);
    const button = rail(page).getByRole('button', { name: 'Locate current page' });
    await expect(button).toBeVisible();
    await expect(page.locator('.VPSidebar .sidebar-jump-current')).toHaveCount(0);
    expect(await glyphIcon(button.locator('.glyph'))).toBe('locate');
    const [box, glyph, above] = await Promise.all([
      button.boundingBox(),
      button.locator('.glyph').boundingBox(),
      toggle(page).boundingBox(),
    ]);
    expect([box!.width, box!.height, glyph!.width, glyph!.height]).toEqual([40, 40, 20, 20]);
    expect(box!.y + box!.height).toBeLessThan(above!.y);
    // The group's separator lies above both buttons.
    await expect(rail(page).locator('.explorer-rail-end > .explorer-rail-locate')).toHaveCount(1);
    // Hover shows the tooltip with its name.
    await button.hover();
    await expect(page.locator('.explorer-rail-locate + .explorer-rail-tooltip')).toBeVisible();
    await expect(page.locator('.explorer-rail-locate + .explorer-rail-tooltip')).toHaveText('Locate current page');
  });

  test('the text row is hidden before the page hydrates when the preview is on', async ({ page }) => {
    await page.addInitScript(([key]) => window.localStorage.setItem(key, 'on'), [PREVIEW_KEY]);
    // Without the theme's scripts the server render is all there is, and the head script has set the preview attribute.
    await page.route('**/*.js', (route) => route.abort());
    await page.goto(QUEUE_PROPS_PAGE);
    await expect(page.locator('html')).toHaveAttribute('data-explorer-preview', 'on');
    await expect(page.locator('.sidebar-jump-current-root')).toHaveCount(1);
    await expect(page.locator('.sidebar-jump-current-root')).toHaveCSS('display', 'none');
  });

  test('Locate current page from the keyboard shows the tooltip', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, QUEUE_PROPS_PAGE);
    await toggle(page).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(locate(page)).toBeFocused();
    await expect(page.locator('.explorer-rail-locate + .explorer-rail-tooltip')).toBeVisible();
  });

  test('Locate current page clears a filter, then reveals and flashes the page row', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, QUEUE_PROPS_PAGE);
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.fill('topic');
    await expect(locate(page)).toBeVisible();
    await expect(list(page).getByRole('link', { name: 'QueueProps', exact: true })).toHaveCount(0);
    await locate(page).click();
    await expect(filter).toHaveValue('');
    const row = list(page).getByRole('link', { name: 'QueueProps', exact: true });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    await expect(row).toHaveClass(/locate-flash/);
  });

  test('Locate current page without a filter flashes the page row', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, QUEUE_PROPS_PAGE);
    await locate(page).click();
    const row = list(page).getByRole('link', { name: 'QueueProps', exact: true });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toBeFocused();
    await expect(row).toHaveClass(/locate-flash/);
  });

  test('Locate current page is in the rail with the list column collapsed, and opens the list', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services', [COLLAPSED_KEY]: 'on' }, false, QUEUE_PROPS_PAGE);
    await expect(locate(page)).toBeVisible();
    await locate(page).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed', 'on');
    const row = list(page).getByRole('link', { name: 'QueueProps', exact: true });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toBeFocused();
  });

  test('the Shown in Packages note is announced from the collapsed rail', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services', [COLLAPSED_KEY]: 'on' }, false, CONSTRUCT_PAGE);
    await expect(page.locator('.explorer-rail-live')).toHaveCSS('visibility', 'visible');
    await locate(page).click();
    await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
    await expect(page.locator('html')).not.toHaveAttribute('data-explorer-collapsed', 'on');
  });

  test('Locate current page shows a row the Filter settings hide, tagged Filtered out, and changes no setting', async ({
    page,
  }) => {
    const settings = JSON.stringify({ constructs: 'l2', deprecated: true, experimental: true, helperTypes: true });
    await open(
      page,
      { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework', 'cdk-docs-explorer-filter-settings': settings },
      false,
      CFN_QUEUE_PAGE,
    );
    await locate(page).click();
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    const row = page.getByRole('navigation', { name: 'Packages', exact: true }).locator('.api-sidebar-link.active');
    await expect(row).toBeFocused();
    await expect(row.locator('.api-sidebar-tag')).toHaveAttribute('data-tag', 'Filtered out');
    expect(await page.evaluate(() => window.localStorage.getItem('cdk-docs-explorer-filter-settings'))).toBe(settings);
  });

  test('Locate current page on a page Packages has no row for stays in the view and says nothing', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, CONSTRUCT_LIBRARY_PAGE);
    await locate(page).click();
    await page.waitForTimeout(400);
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('services');
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
    await expect(tooltips(page)).toHaveCount(0);
  });

  test('Locate current page is offered with one typed character and with two, and a press empties the filter', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, CONSTRUCT_PAGE);
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.fill('q');
    await expect(locate(page)).toHaveCount(1);
    await locate(page).click();
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(filter).toHaveValue('');
    await filter.fill('qu');
    await expect(locate(page)).toHaveCount(1);
  });

  test('the filter keeps the services with matches, open, with the match count; a name match keeps every row', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    const names = rootNames(page);
    // Counted once the list is there: SQS opens for the active page.
    await expect(serviceRow(page, 'SQS')).toHaveAttribute('aria-expanded', 'true');
    const all = await names.count();
    // SQS is open for the active page: its count is its construct rows and its type rows.
    const sqs = serviceItem(page, 'SQS');
    const sqsRows = await countOf(serviceRow(page, 'SQS'));
    await filter.fill('queueprops');
    // Only services with a matching row stay, each open, and the count on each is its matching rows. SQS holds
    // the exact name, so it ranks first; the rest follow A to Z.
    await expect(serviceRow(page, 'SQS')).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => names.count()).toBeLessThan(all / 4);
    const kept = await paintedNames(page);
    expect(kept[0]).toBe('SQS');
    expect(kept.slice(1)).toEqual([...kept.slice(1)].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
    for (const row of await rootItems(page).all()) {
      await expect(row.locator('> .api-sidebar-group')).toHaveAttribute('aria-expanded', 'true');
      // A fold row or kind group over 12 rows starts closed: open each until none is left.
      for (let closed = row.locator('[aria-expanded="false"]'); await closed.count(); ) await closed.first().click();
      const count = await countOf(row.locator('> .api-sidebar-group'));
      await expect(row.getByRole('link')).toHaveCount(count);
    }
    const rows = sqs.getByRole('link');
    const matches = await rows.count();
    expect(matches).toBeGreaterThanOrEqual(1);
    for (const name of await rows.evaluateAll((els) => els.map((el) => el.getAttribute('title') ?? el.textContent ?? ''))) {
      expect(name.toLowerCase()).toContain('queueprops');
    }
    await expect(serviceRow(page, 'SQS')).toHaveAccessibleName(`SQS, ${matches} ${matches === 1 ? 'match' : 'matches'}`);

    // A word that names a service keeps every construct and type row of it (an Overview row never matches) in the
    // parts, fold rows and kind groups of the list, and ranks it first; services whose rows merely mention SQS keep
    // only those rows.
    await filter.fill('sqs');
    // A fold row or kind group over 12 rows starts closed: open each until none is left.
    for (let closed = sqs.locator('[aria-expanded="false"]'); await closed.count(); ) await closed.first().click();
    await expect(rows).toHaveCount(sqsRows);
    expect((await paintedNames(page))[0]).toBe('SQS');
    await expect(sqs.getByRole('link', { name: 'Overview' })).toHaveCount(0);
    await expect(sqs.locator('.api-sidebar-part[data-part="Resources"]')).toHaveCount(1);
    expect(await countOf(serviceRow(page, 'SQS'))).toBe(sqsRows);
    expect(await paintedNames(page)).toContain('Lambda');
    const lambda = await serviceItem(page, 'Lambda').getByRole('link').evaluateAll((els) => els.map((el) => el.getAttribute('title') ?? el.textContent ?? ''));
    for (const name of lambda) expect(name.toLowerCase()).toContain('sqs');

    await filter.fill('zzzzzz');
    await expect(page.locator('.api-sidebar-status').filter({ hasText: 'No matching entries' })).toBeVisible();
    await filter.fill('');
    // Every chunk is loaded now, so the whole list is rebuilt with parts once the filter ends.
    await expect.poll(() => names.count(), { timeout: 20_000 }).toBe(all);
    await expect(serviceRow(page, 'SNS')).toHaveAttribute('aria-expanded', 'false');
  });

  test('with the package nav style stored, the Services view still opens services from their chunks', async ({ page }) => {
    // The Services view always uses the service style's stores and chunk lookup; the stored package style
    // applies to the preview-off tree alone.
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services', 'cdk-docs-nav-style': 'package' });
    await expect(serviceRow(page, 'SQS')).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('link', { name: 'Queue (L2 construct)' })).toBeVisible();
    await serviceRow(page, 'SNS').click();
    await expect(serviceRow(page, 'SNS')).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('button', { name: /^Topic, \d+ constructs?$/ })).toBeVisible();
    await page.reload();
    await dismissConsent(page);
    await expect(serviceRow(page, 'SNS')).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('button', { name: /^Topic, \d+ constructs?$/ })).toBeVisible();
    // The preview-off tree comes up in the stored package style.
    await page.locator('.VPNavBar .settings-trigger').click();
    await page.locator('#settings-menu-panel').getByRole('button', { name: 'Off', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'API reference navigation' }).getByRole('button', { name: 'API Reference' })).toBeVisible();
  });

  test('the Services view keeps its own per-route scroll memory, apart from the preview-off tree\'s', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await expect(list(page)).toBeVisible();
    // The on-load reveal scrolls the active row into view first; scroll away once it has landed.
    await expect(list(page).getByRole('link', { name: 'Queue (L2 construct)' })).toBeInViewport();
    const sidebar = page.locator('.VPSidebar');
    const settled = async () => {
      const before = await sidebar.evaluate((el) => el.scrollTop);
      await page.waitForTimeout(400);
      return (await sidebar.evaluate((el) => el.scrollTop)) === before;
    };
    await expect.poll(settled, { timeout: 10_000 }).toBe(true);
    await sidebar.evaluate((el) => (el.scrollTop = 200));
    await expect.poll(() => sidebar.evaluate((el) => el.scrollTop)).toBe(200);
    const stored = (key: string) =>
      page.evaluate((k) => {
        const raw = window.sessionStorage.getItem(k);
        const entries: [string, number][] = raw ? JSON.parse(raw) : [];
        return entries.find(([path]) => path.endsWith('aws_sqs.Queue'))?.[1];
      }, key);
    // The rAF-throttled save lands in the Services view's own store, not the preview-off tree's.
    await expect.poll(() => stored('cdk-docs-sidebar-scroll:services')).toBe(200);
    expect(await stored('cdk-docs-sidebar-scroll')).toBeUndefined();
    await page.reload();
    await dismissConsent(page);
    await expect(list(page)).toBeVisible();
    await expect.poll(() => sidebar.evaluate((el) => el.scrollTop), { timeout: 10_000 }).toBe(200);
  });

  test('the head script restores the stored Services view attribute before any bundle runs', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'services');
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.api-sidebar.services-view')).toBeVisible();
    // Before first paint only the inline head script in config.mts has run. With every script bundle blocked
    // the app never starts, so the attribute can only have come from that script.
    await page.route('**/*.js', (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-preview', 'on');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'services');
    expect(await page.evaluate(() => document.querySelector('.ExplorerRail'))).toBeNull();
  });
});

test.describe('explorer preview Services view with touch', () => {
  test.use({ viewport: { width: 1280, height: 900 }, hasTouch: true });

  test('a tap on Locate current page on a page in no service switches to Packages, with no tooltip', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, CONSTRUCT_PAGE);
    const locate = page.locator('.ExplorerRail .explorer-rail-locate');
    await expect(locate).not.toHaveAttribute('aria-disabled', /.*/);
    await locate.tap();
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(tooltips(page)).toHaveCount(0);
  });
});

test.describe('explorer preview Services view on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  const list = (page: Page) => page.getByRole('navigation', { name: 'Services', exact: true });

  test('Locate current page on a page in no service switches to Packages: the name row reads Packages and the drawer stays open', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, false, CONSTRUCT_PAGE);
    await page.locator('.VPLocalNav button.menu').click();
    await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
    const views = page.locator('.explorer-view-name');
    await expect(views).toHaveText('Services');
    const locate = page.locator('.ExplorerRail .explorer-rail-locate');
    await expect(locate).not.toHaveAttribute('aria-disabled', /.*/);
    await locate.click();
    await expect(views).toHaveText('Packages');
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
    await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
    const row = page.getByRole('navigation', { name: 'Packages', exact: true }).locator('.api-sidebar-link.active');
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toBeFocused();
    await expect(tooltips(page)).toHaveCount(0);
  });

  test('the name row reads Services, picking it keeps the drawer open, and rows are 32px drawer rows', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await page.locator('.VPLocalNav button.menu').click();
    const views = page.locator('.explorer-view-name');
    await expect(views).toHaveText('Services');
    await expect(rail(page).getByRole('button')).toHaveText(['Favorites', 'Services', 'Framework', 'Packages', 'Related', 'Locate current page', 'Close Explorer']);
    await rail(page).getByRole('button', { name: 'Services' }).click();
    await expect(rail(page)).toBeVisible();
    await expect(views).toHaveText('Services');
    await expect(list(page)).toBeVisible();

    // The rows are 32px drawer rows with no overlay: 6px padding through the density token (so the nesting guide
    // grows with it) around the 20px line. A tap near a row's bottom edge and a tap on the boundary between two
    // construct rows both land on the upper row.
    const sqs = list(page).getByRole('button', { name: /^SQS, / });
    await sqs.scrollIntoViewIfNeeded();
    const sqsBox = (await sqs.boundingBox())!;
    expect(sqsBox.height).toBeGreaterThanOrEqual(32);
    const queue = list(page).getByRole('link', { name: 'Queue (L2 construct)' });
    // The row under Queue in its fold: L2 rows come first, A to Z.
    const queueBase = list(page).getByRole('link', { name: 'QueueBase (L2 construct)' });
    await queue.scrollIntoViewIfNeeded();
    const queueBox = (await queue.boundingBox())!;
    const queueBaseBox = (await queueBase.boundingBox())!;
    expect(queueBox.height).toBeCloseTo(32, 1);
    await expect(queue).toHaveCSS('padding-top', '6px');
    await expect(queue).toHaveCSS('padding-bottom', '6px');
    // The guide line cancels the padding through the same token, so it stays unbroken.
    expect(await queue.evaluate((el) => getComputedStyle(el, '::before').marginTop)).toBe('-6px');
    expect(queueBaseBox.y).toBeGreaterThanOrEqual(queueBox.y + queueBox.height);
    const hitAt = (x: number, y: number) =>
      page.evaluate(
        ([px, py]) => document.elementFromPoint(px, py)?.closest('a.api-sidebar-link')?.getAttribute('href') ?? null,
        [x, y] as const,
      );
    expect(await hitAt(queueBox.x + queueBox.width / 2, queueBox.y + queueBox.height - 3)).toContain('aws_sqs.Queue.html');
    expect(await hitAt(queueBox.x + queueBox.width / 2, queueBaseBox.y - 1)).toContain('aws_sqs.Queue.html');
    expect(await hitAt(queueBaseBox.x + queueBaseBox.width / 2, queueBaseBox.y + 3)).toContain('aws_sqs.QueueBase.html');
  });
});

// The Framework view (docs/adr/2026-11-30-explorer-framework-view.md): two library headings, Core in its
// hand-kept groups, the modules most used first, the constructs library. The fixture keeps the complete sidebar
// skeleton and chunks, so the list is the real one; only the `constructs`, `region_info` and `triggers` pages exist
// as pages.
test.describe('explorer preview Framework view', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  const list = (page: Page) => page.getByRole('navigation', { name: 'Framework', exact: true });
  const library = (page: Page, id: string) => list(page).locator(`.api-sidebar-library[data-library="${id}"]`);
  const foldRow = (page: Page, name: string) => list(page).getByRole('button', { name: new RegExp(`^${name}, `) });
  // The `<li>` of a fold row, whose child list holds the row's parts and rows.
  const foldItem = (page: Page, name: string) =>
    list(page).locator('.api-sidebar-item').filter({ has: page.getByRole('button', { name: new RegExp(`^${name}, `) }) }).last();
  const countOf = async (row: ReturnType<Page['locator']>) =>
    Number.parseInt((await row.locator('.api-sidebar-count').first().textContent()) ?? '', 10);
  const locate = (page: Page) => page.locator('.ExplorerRail .explorer-rail-locate');
  const names = async (rows: ReturnType<Page['locator']>) =>
    (await rows.locator('.api-sidebar-name').allTextContents()).map((t) => t.replace(/,$/, ''));
  // The direct children of a fold row's list: link rows and part sub-headings, in order.
  const childNames = (item: ReturnType<Page['locator']>) =>
    item.locator(
      ':scope > .api-sidebar-list > .api-sidebar-item > a .api-sidebar-name, :scope > .api-sidebar-list > .api-sidebar-part > .api-sidebar-part-title .api-sidebar-part-name',
    );

  test('the rail lists Framework below Services with its glyph; selecting it shows the two libraries', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    const framework = rail(page).getByRole('button', { name: 'Framework' });
    await expect(framework).toHaveAttribute('aria-pressed', 'false');
    const box = (await framework.boundingBox())!;
    expect(box.width).toBe(40);
    expect(box.height).toBe(40);
    await expect(framework.locator('.glyph')).toHaveClass(/glyph-framework/);
    expect(await glyphIcon(framework.locator('.glyph'))).toBe('layers');
    // The focus ring draws outside the button. From 960px the label is the button's clipped accessible name, so
    // nothing of it is painted for the ring to clear.
    await framework.focus();
    await expect(framework).toBeFocused();
    const ring = await framework.evaluate((el) => {
      const style = getComputedStyle(el);
      return { width: style.outlineWidth, offset: style.outlineOffset };
    });
    expect(ring).toEqual({ width: '2px', offset: '0px' });

    await framework.click();
    await expect(framework).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('framework');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'framework');
    // The marker sits left of the button, clear of it.
    const marker = await framework.evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return { left: style.left, width: style.width };
    });
    expect(marker).toEqual({ left: '-3px', width: '3px' });

    // The filter and Locate stay; the preview-off tree's section titles are gone; no letter row, no index.
    await expect(page.getByRole('textbox', { name: 'Filter navigation in the sidebar' })).toBeVisible();
    await expect(locate(page)).toBeVisible();
    await expect(page.locator('.api-sidebar.framework-view')).toBeVisible();
    await expect(page.locator('.api-sidebar-section-title')).toHaveCount(0);
    // Two library headings, each a fold button: name and package id, naming the list under it.
    const headings = list(page).locator('.api-sidebar-library-title');
    await expect(headings.locator('.api-sidebar-library-name')).toHaveText(['AWS CDK Library', 'Constructs library']);
    await expect(headings.locator('.api-sidebar-library-id')).toHaveText(['aws-cdk-lib', 'constructs']);
    await expect(headings.first()).toHaveCSS('font-size', '14px');
    await expect(headings.first()).toHaveCSS('font-weight', '700');
    await expect(headings.first().locator('.api-sidebar-library-id')).toHaveCSS('font-size', '13px');
    await expect(headings.first().locator('.api-sidebar-library-id')).toHaveCSS('font-weight', '400');
    expect(await fontOf(headings.first().locator('.api-sidebar-library-id'))).toMatch(SANS);
    await expect(headings.first().locator('.api-sidebar-library-id')).toHaveCSS('color', 'rgb(66, 70, 80)');
    await expect(list(page).getByRole('list', { name: 'AWS CDK Library' })).toBeVisible();
    await expect(list(page).getByRole('list', { name: 'Constructs library' })).toBeVisible();

    // `aws-cdk-lib`: Overview, then a Modules sub-heading whose nine rows start with a closed Core row with its count.
    const lib = library(page, 'aws-cdk-lib');
    await expect(lib.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', /aws-cdk-lib-readme/);
    const core = foldRow(page, 'Core');
    await expect(core).toHaveAttribute('aria-expanded', 'false');
    const coreCount = await countOf(core);
    expect(coreCount).toBeGreaterThan(200);
    await expect(core).toHaveAccessibleName(`Core, ${coreCount} types`);
    await expect(core.locator('.api-sidebar-text')).toHaveCSS('font-size', '14px');
    await expect(core.locator('.api-sidebar-text')).toHaveCSS('font-weight', '600');
    const modules = lib.locator('.api-sidebar-part[data-part="Modules"]');
    // Core is the first of the 9 module rows.
    await expect(modules.locator('.api-sidebar-part-title > button')).toHaveAccessibleName('Modules, 9 modules');
    const moduleRows = modules.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group');
    await expect(moduleRows.locator('.api-sidebar-text')).toHaveText([
      /^Core/,
      /^Custom Resources/,
      /^Testing/,
      /^Triggers/,
      /^CDK Pipelines/,
      /^CloudFormation include/,
      /^Region information/,
      /^Cloud assembly schema/,
      /^Cloud executable API/,
    ]);
    // The id ends with an unpainted comma, part of the row's name.
    expect((await moduleRows.locator('.api-sidebar-subtext').allTextContents()).map((t) => t.replace(/,$/, ''))).toEqual([
      'custom_resources',
      'assertions',
      'triggers',
      'pipelines',
      'cloudformation_include',
      'region_info',
      'cloud_assembly_schema',
      'cx_api',
    ]);
    await expect(moduleRows.locator('.api-sidebar-subtext').first()).toHaveCSS('font-size', '13px');
    await expect(moduleRows.locator('.api-sidebar-subtext').first()).toHaveCSS('font-weight', '400');
    expect(await fontOf(moduleRows.locator('.api-sidebar-subtext').first())).toMatch(SANS);
    // A two-line module row: the 20px name line, the 16px id line and 4px padding above and below.
    // A module row after Core: two lines, the label and the module id.
    expect((await moduleRows.nth(1).boundingBox())!.height).toBeCloseTo(44, 1);
    for (const row of await moduleRows.all()) {
      await expect(row).toHaveAttribute('aria-expanded', 'false');
      expect(await countOf(row)).toBeGreaterThan(0);
    }
    // A module row's name carries its id after the label: several labels share no word with their id.
    const triggers = foldRow(page, 'Triggers');
    await expect(triggers).toHaveAccessibleName(`Triggers, triggers, ${await countOf(triggers)} types`);
    const testingRow = foldRow(page, 'Testing');
    await expect(testingRow).toHaveAccessibleName(`Testing, assertions, ${await countOf(testingRow)} types`);

    // The constructs library: Overview, two constructs, closed kind groups.
    const constructs = library(page, 'constructs');
    await expect(constructs.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', /constructs-readme/);
    expect(await names(constructs.locator('.api-sidebar-part[data-part="Constructs"]').getByRole('link'))).toEqual(['Construct', 'RootConstruct']);
    const kinds = constructs.locator('.api-sidebar-part[data-part="Types"] .api-sidebar-item[data-kind-group] > .api-sidebar-group');
    await expect(kinds.locator('.api-sidebar-text')).toHaveText([/^Enums/, /^Structs/, /^Interfaces/, /^Classes/]);
    await expect(kinds.first()).toHaveAttribute('aria-expanded', 'false');
    // Quiet ink on the rows and counts; a construct row without a tag keeps the tag's space.
    const construct = constructs.getByRole('link', { name: 'Construct', exact: true });
    await expect(construct).toHaveCSS('color', 'rgb(66, 70, 80)');
    await expect(core.locator('.api-sidebar-count')).toHaveCSS('color', 'rgb(66, 70, 80)');
    await expect(construct.locator('.api-sidebar-name')).toHaveCSS('margin-left', '28px');
  });

  test('Core opens to its groups, then Constructs and Types; a module opens to Overview, Constructs and Types', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const core = foldRow(page, 'Core');
    const coreCount = await countOf(core);
    await core.click();
    await expect(core).toHaveAttribute('aria-expanded', 'true');
    const coreItem = foldItem(page, 'Core');
    await expect(childNames(coreItem)).toHaveText([/^App structure/, /^Resources/, /^CloudFormation/, /^Values and tools/, /^Constructs/, /^Types/]);
    const group = (name: string) => coreItem.locator(`:scope > .api-sidebar-list > .api-sidebar-part[data-part="${name}"]`);
    // The groups list their members in the listed order, not A to Z, with the level tags.
    expect(await names(group('App structure').getByRole('link'))).toEqual(['App', 'Stage', 'Stack', 'NestedStack']);
    expect(await names(group('Resources').getByRole('link'))).toEqual(['Resource', 'CustomResource', 'CfnResource']);
    expect(await names(group('CloudFormation').getByRole('link'))).toEqual(['CfnOutput', 'CfnParameter', 'CfnCondition', 'CfnMapping']);
    expect(await names(group('Values and tools').getByRole('link'))).toEqual([
      'Aspects', 'Tags', 'Duration', 'Size', 'SecretValue', 'Fn', 'Token', 'RemovalPolicy',
    ]);
    await expect(group('App structure').getByRole('link', { name: 'Stack (L2 construct)', exact: true })).toBeVisible();
    await expect(group('Resources').getByRole('link', { name: 'CfnResource (L1 construct)', exact: true })).toBeVisible();
    await expect(group('App structure').locator('.api-sidebar-part-title .api-sidebar-count')).toHaveText(new RegExp(`^${'4'}\\b`));
    await expect(group('App structure').getByRole('list', { name: 'App structure' })).toBeVisible();
    // A group's rows start one indent right of its heading's text.
    const groupText = (await group('App structure').locator('.api-sidebar-part-name').boundingBox())!;
    const firstTag = (await group('App structure').locator('.api-sidebar-level').first().boundingBox())!;
    expect(firstTag.x - groupText.x).toBeCloseTo(14, 0);
    // A group of only constructs counts constructs; a group that holds a type counts types.
    await expect(group('App structure').locator('.api-sidebar-part-title').getByRole('button')).toHaveAccessibleName(
      /^App structure, 4 constructs$/,
    );
    await expect(group('Values and tools').locator('.api-sidebar-part-title').getByRole('button')).toHaveAccessibleName(
      /, \d+ types$/,
    );
    // A type row without a tag starts at the row's left edge, where a tagged row starts its 22px tag and 6px gap.
    const tagged = (await group('App structure').getByRole('link').first().locator('.api-sidebar-name').boundingBox())!;
    const untagged = (await group('Values and tools').getByRole('link').first().locator('.api-sidebar-name').boundingBox())!;
    expect(untagged.x).toBeCloseTo(tagged.x - 28, 0);
    // The other constructs, flat, none of them grouped; the other types as closed kind groups, none grouped.
    const otherConstructs = await names(group('Constructs').getByRole('link'));
    expect(otherConstructs.length).toBeGreaterThan(20);
    expect(otherConstructs).not.toContain('Stack');
    expect(otherConstructs).not.toContain('CfnResource');
    await expect(group('Constructs').locator('.api-sidebar-part-title .api-sidebar-count')).toHaveText(new RegExp(`^${String(otherConstructs.length)}\\b`));
    const others = group('Types').getByRole('button', { name: /^Classes, / });
    await expect(others).toHaveAttribute('aria-expanded', 'false');
    await others.click();
    const otherTypes = await names(group('Types').getByRole('link'));
    expect(otherTypes).not.toContain('Duration');
    expect(otherTypes).not.toContain('Token');
    // A to Z, the deprecated rows after the others.
    const deprecated = await names(group('Types').getByRole('link', { name: /, deprecated$/ }));
    const current = otherTypes.filter((name) => !deprecated.includes(name));
    const byName = (rows: string[]) => [...rows].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    expect(otherTypes).toEqual([...byName(current), ...byName(deprecated)]);
    // Every row inside Core once, and the count on the row is their number.
    const inside = await coreItem.locator('a.api-sidebar-link').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(new Set(inside).size).toBe(inside.length);
    const typeCount = parseInt((await group('Types').locator('.api-sidebar-part-title .api-sidebar-count').textContent())!, 10);
    expect(coreCount).toBe(11 + 8 + otherConstructs.length + typeCount);
    // Closing Core hides its rows again.
    await core.click();
    await expect(core).toHaveAttribute('aria-expanded', 'false');
    await expect(coreItem.locator(':scope > .api-sidebar-list')).toHaveCount(0);

    // A module with constructs: Overview, Constructs, Types. One without: Overview and Types.
    await foldRow(page, 'Triggers').click();
    const triggersItem = foldItem(page, 'Triggers');
    await expect(childNames(triggersItem)).toHaveText([/^Overview,?$/, /^Constructs,?$/, /^Types,?$/]);
    await expect(triggersItem.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', /aws-cdk-lib\.triggers-readme/);
    await expect(triggersItem.getByRole('link', { name: 'Trigger', exact: true })).toBeVisible();
    await foldRow(page, 'Testing').click();
    await expect(childNames(foldItem(page, 'Testing'))).toHaveText([/^Overview,?$/, /^Types,?$/]);
    // The folds survive a reload; so does the view.
    await page.reload();
    await dismissConsent(page);
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'framework');
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'true');
    await expect(foldRow(page, 'Testing')).toHaveAttribute('aria-expanded', 'true');
    await expect(foldRow(page, 'Core')).toHaveAttribute('aria-expanded', 'false');
  });

  test('Locate current page opens the fold rows and selects the row; on a page in no part of the view it switches to Packages', async ({
    page,
  }) => {
    // A `constructs` page: its row is a construct row under the Constructs library, selected on load.
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, CONSTRUCT_PAGE);
    await expect(list(page).getByRole('link', { name: 'Construct', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    await expect(locate(page)).toHaveCSS('color', 'rgb(66, 70, 80)');
    // A page inside a kind group of a module: the module and the kind group open for it on load, and Locate
    // brings the row back after the module was closed.
    await page.goto(DEPRECATED_TYPE_PAGE);
    await dismissConsent(page);
    await expect(foldRow(page, 'Region information')).toHaveAttribute('aria-expanded', 'true');
    const row = list(page).getByRole('link', { name: 'Default' });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await foldRow(page, 'Region information').click();
    await expect(row).toBeHidden();
    await locate(page).click();
    await expect(foldRow(page, 'Region information')).toHaveAttribute('aria-expanded', 'true');
    await expect(row).toBeVisible();
    await expect(row).toBeFocused();
    // A page in a kind group of the constructs library opens the kind group.
    await page.goto(IMIXIN_PAGE);
    await dismissConsent(page);
    await expect(library(page, 'constructs').getByRole('button', { name: /^Interfaces, / })).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('link', { name: 'IMixin' })).toHaveAttribute('aria-current', 'page');

    // A service page is in no part of the view: the control is live, with no tooltip, and Locate goes to Packages.
    await page.goto(QUEUE_PAGE);
    await dismissConsent(page);
    const live = locate(page);
    await expect(live).not.toHaveAttribute('aria-disabled');
    await expect(live).not.toHaveAttribute('aria-describedby');
    await expect(live).toHaveCSS('cursor', 'pointer');
    await expect(tooltips(page)).toHaveCount(0);
    await live.click();
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
    const queueRow = page.getByRole('navigation', { name: 'Packages', exact: true }).getByRole('link', { name: 'Queue (L2 construct)' });
    await expect(queueRow).toHaveAttribute('aria-current', 'page');
    await expect(queueRow).toBeFocused();
    // The row is scrolled to the middle of the list.
    const listBox = (await page.locator('.VPSidebar').boundingBox())!;
    const rowBox = (await queueRow.boundingBox())!;
    expect(Math.abs(rowBox.y + rowBox.height / 2 - (listBox.y + listBox.height / 2))).toBeLessThan(listBox.height / 4);
    // The note goes with the next navigation, so it is not read again.
    await page.getByRole('navigation', { name: 'Packages', exact: true }).getByRole('link', { name: 'CfnQueue (L1 construct)' }).click();
    await expect(page).toHaveURL(/aws_sqs\.CfnQueue/);
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
    // Back in the Framework view on a Framework page, Locate stays and says nothing.
    await rail(page).getByRole('button', { name: 'Framework' }).click();
    await page.goto(CONSTRUCT_PAGE);
    await dismissConsent(page);
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    await locate(page).click();
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toHaveAttribute('aria-pressed', 'true');
    await expect(list(page).getByRole('link', { name: 'Construct', exact: true })).toBeFocused();
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
  });

  test('the filter keeps the fold rows with matches, open and flat, with the match count; a name match keeps every row', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.fill('stack');
    const core = foldRow(page, 'Core');
    await expect(core).toHaveAttribute('aria-expanded', 'true');
    const coreItem = foldItem(page, 'Core');
    // Core's rows flat, no sub-headings, group members first; the count is the matches.
    await expect(coreItem.locator('.api-sidebar-part')).toHaveCount(0);
    const rows = await names(coreItem.getByRole('link'));
    // In level order: L3, L2, L1, then rows without a level, A to Z inside each.
    const levels = await coreItem.getByRole('link').evaluateAll((els) =>
      els.map((el) => el.querySelector('.api-sidebar-level')?.getAttribute('data-level') ?? '-'),
    );
    const rank = (level: string) => ['L3', 'L2', 'L1', '-'].indexOf(level);
    expect(levels.map(rank)).toEqual([...levels.map(rank)].sort((a, b) => a - b));
    expect(rows).toContain('Stack');
    // A term matches a row's canonical text: a nested type shows its short label and matches on its owner-qualified
    // name (`CfnStackSet.AutoDeploymentProperty`), kept in the link's title as in the preview-off tree.
    const matched = await coreItem.getByRole('link').evaluateAll((els) => els.map((el) => el.getAttribute('title') ?? el.textContent ?? ''));
    for (const row of matched) expect(row.toLowerCase()).toContain('stack');
    await expect(core).toHaveAccessibleName(`Core, ${rows.length} matches`);
    // Modules with matches follow, in the data-file order, each with only its matching rows; no Modules heading.
    await expect(library(page, 'aws-cdk-lib').locator('.api-sidebar-part[data-part="Modules"]')).toHaveCount(0);
    const openRows = library(page, 'aws-cdk-lib').locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group .api-sidebar-text');
    // The name span holds the label, a hidden comma and, on a module row, the id; the label is the part before
    // the comma.
    const openNames = (await openRows.allTextContents()).map((t) => t.split(',')[0]);
    expect(openNames[0]).toBe('Core');
    expect(openNames).toContain('CDK Pipelines');
    expect(openNames).not.toContain('Testing');
    expect(openNames.indexOf('CDK Pipelines')).toBeLessThan(openNames.indexOf('Cloud assembly schema'));
    // No row of the constructs library matches, so its heading is gone.
    await expect(library(page, 'constructs')).toHaveCount(0);

    // A module's label keeps every row of it; its id does too.
    await filter.fill('testing');
    await expect(foldRow(page, 'Testing')).toHaveAttribute('aria-expanded', 'true');
    await expect(foldRow(page, 'Core')).toHaveCount(0);
    const testingItem = foldItem(page, 'Testing');
    // Every construct and type row of it; an Overview row never matches.
    await expect(testingItem.getByRole('link', { name: 'Overview', exact: true })).toHaveCount(0);
    const testingRows = await testingItem.getByRole('link').count();
    expect(testingRows).toBeGreaterThan(0);
    await expect(foldRow(page, 'Testing')).toHaveAccessibleName(`Testing, assertions, ${testingRows} matches`);
    await filter.fill('assertions');
    await expect(foldRow(page, 'Testing')).toHaveAccessibleName(`Testing, assertions, ${testingRows} matches`);
    // The full section name `aws-cdk-lib` is not shown, so it matches no module.
    await filter.fill('aws-cdk-lib');
    await expect(page.locator('.api-sidebar').getByRole('status')).toHaveText('No matching entries');
    // A library heading's own name is no match.
    await filter.fill('library');
    await expect(page.locator('.api-sidebar').getByRole('status')).toHaveText('No matching entries');
    // A constructs row is listed under its heading, flat.
    await filter.fill('IMixin');
    await expect(library(page, 'constructs').locator('.api-sidebar-part')).toHaveCount(0);
    expect(await names(library(page, 'constructs').getByRole('link'))).toEqual(['IMixin']);
    // Clearing the filter brings the closed list back, with nothing saved from the filtered folds.
    await filter.fill('');
    await expect(foldRow(page, 'Core')).toHaveAttribute('aria-expanded', 'false');
    await expect(foldRow(page, 'Testing')).toHaveAttribute('aria-expanded', 'false');
  });

  test('a library whose chunk is loading shows the loading line; a failed chunk shows a retry that fetches it', async ({
    page,
  }) => {
    // The `constructs` chunk is held on first request, then refused; the other four land, so the list is
    // otherwise complete.
    let release: ((fail: boolean) => void) | undefined;
    let held = true;
    await page.route(/\/api-sidebar\/chunks\/constructs\./, async (route) => {
      if (!held) return route.continue();
      const fail = await new Promise<boolean>((resolve) => {
        release = resolve;
      });
      return fail ? route.abort() : route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
    const constructs = library(page, 'constructs');
    const status = constructs.getByRole('status');
    await expect(status).toHaveText('Loading…');
    await expect(constructs.getByRole('list')).toHaveCount(0);
    await expect(foldRow(page, 'Core')).toBeVisible();
    // A service page is in no part of the view and no Framework chunk owns it: the control is live, never dimmed.
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    // The fetch fails: the heading says so and offers a retry; the list stays absent.
    expect(release).toBeDefined();
    release!(true);
    await expect(status).toContainText('Could not load this list.');
    const retry = status.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    // The retry says which library it is for, so two failed headings do not read as two identical controls.
    await expect(retry).toHaveAttribute('aria-describedby', 'api-sidebar-library-constructs');
    await expect(constructs.locator('#api-sidebar-library-constructs')).toContainText('Constructs library');
    await expect(constructs.getByRole('list')).toHaveCount(0);
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    // A retry that fails again goes through the loading line and back to the failure line, so both are announced.
    held = true;
    // The failure line scrolled to the top: the title is above it, under the sticky header.
    await status.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await retry.focus();
    await page.keyboard.press('Enter');
    await expect(status).toHaveText('Loading…');
    // The button is gone with the failure line, so focus is on the library's title while the fetch is in flight,
    // scrolled into view below the header.
    const title = constructs.locator('.api-sidebar-library-title > button');
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    const headerBottom = (await page.locator('.VPSidebar .sidebar-header').boundingBox())!;
    expect((await title.boundingBox())!.y).toBeGreaterThanOrEqual(headerBottom.y + headerBottom.height - 0.5);
    expect(release).toBeDefined();
    release!(true);
    await expect(status).toContainText('Could not load this list.');
    await expect(retry).toBeFocused();
    // The retry fetches the chunk again; the list replaces the line and focus stays on the library's title.
    held = false;
    await page.keyboard.press('Enter');
    await expect(childNames(constructs)).toHaveText([/^Overview,?$/, /^Constructs,?$/, /^Types,?$/]);
    // The live line stays with the list and says the retry landed, out of sight and taking no room.
    await expect(status).toHaveText('List loaded.');
    expect((await status.boundingBox())!.height).toBeLessThanOrEqual(1);
    await expect(constructs.locator('.api-sidebar-library-title > button')).toBeFocused();
    // Once focus leaves the title the note is gone, so it is not read later as current news.
    await constructs.locator('.api-sidebar-library-title > button').blur();
    await expect(status).toBeEmpty();
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
  });

  test('Locate waits for the Framework list that holds the row, then focuses the row in Framework', async ({ page }) => {
    let release: (() => void) | undefined;
    // The library chunk only, not `aws-cdk-lib.triggers`: the Trigger row sits under the library heading.
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toHaveText('Loading…');
    await locate(page).click();
    expect(release).toBeDefined();
    release!();
    await expect(list(page).locator('.api-sidebar-link.active')).toBeFocused();
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('a view picked while Locate waits for a Framework list still loading is kept', async ({ page }) => {
    let release: (() => void) | undefined;
    await page.route(LIB_CHUNK, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    // The Trigger row sits under the library heading, so Locate waits for the `aws-cdk-lib` chunk still in flight.
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toHaveText('Loading…');
    await locate(page).click();
    // A click that does not move focus, so only the view change can end the press.
    await rail(page).getByRole('button', { name: 'Services' }).dispatchEvent('click');
    expect(release).toBeDefined();
    // Wait for the held request to end, so the fixed wait below only covers what runs after it.
    const ended = page.waitForEvent('requestfinished', (request) => LIB_CHUNK.test(request.url()));
    release!();
    await ended;
    await page.waitForTimeout(400);
    // The press stops once it sees the view changed, so the page (in no service) is not sent on to Packages.
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('services');
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
  });

  test('a filter started while Locate waits for a Framework list ends the press, and focus stays in the filter', async ({
    page,
  }) => {
    let release: (() => void) | undefined;
    await page.route(LIB_CHUNK, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toHaveText('Loading…');
    // The press starts with focus in the filter box and leaves it there, so only the filter can end the press.
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.focus();
    await locate(page).dispatchEvent('click');
    await filter.fill('trigger');
    expect(release).toBeDefined();
    // Wait for the held request to end, so the fixed wait below only covers what runs after it.
    const ended = page.waitForEvent('requestfinished', (request) => LIB_CHUNK.test(request.url()));
    release!();
    await ended;
    await page.waitForTimeout(400);
    await expect(filter).toBeFocused();
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('focus moved while Locate waits for a Framework list ends the press, and focus stays where it went', async ({
    page,
  }) => {
    let release: (() => void) | undefined;
    await page.route(LIB_CHUNK, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toHaveText('Loading…');
    await locate(page).click();
    // The reader moves on into the page.
    const heading = page.locator('.vp-doc h1');
    await heading.evaluate((el) => {
      el.setAttribute('tabindex', '-1');
      (el as HTMLElement).focus();
    });
    expect(release).toBeDefined();
    // Wait for the held request to end, so the fixed wait below only covers what runs after it.
    const ended = page.waitForEvent('requestfinished', (request) => LIB_CHUNK.test(request.url()));
    release!();
    await ended;
    await page.waitForTimeout(400);
    await expect(heading).toBeFocused();
  });

  test('a page change while Locate waits for a Framework list ends the press', async ({ page }) => {
    let release: (() => void) | undefined;
    await page.route(LIB_CHUNK, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toHaveText('Loading…');
    await locate(page).click();
    // A client-side navigation to a service page (the router takes the click on an in-page link).
    await page.evaluate((href) => {
      const link = document.createElement('a');
      link.href = href;
      document.querySelector('.vp-doc')!.append(link);
      link.click();
    }, QUEUE_PAGE);
    await expect(page).toHaveURL(/aws_sqs\.Queue/);
    // VitePress moves focus on a route change; put it back on the control, so focus is what it was at the press.
    await locate(page).focus();
    expect(release).toBeDefined();
    // Wait for the held request to end, so the fixed wait below only covers what runs after it.
    const ended = page.waitForEvent('requestfinished', (request) => LIB_CHUNK.test(request.url()));
    release!();
    await ended;
    await page.waitForTimeout(400);
    // Without the check, the press would go on with the new page, which is in no part of Framework, and switch.
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('framework');
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
  });

  test('Locate waits only for Framework lists still on their way: a failed one is not fetched again', async ({ page }) => {
    let requests = 0;
    await page.route(/\/api-sidebar\/chunks\/constructs\./, (route) => {
      requests += 1;
      return route.abort();
    });
    let release: (() => void) | undefined;
    await page.route(LIB_CHUNK, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    // The `constructs` chunk failed on load and the `aws-cdk-lib` chunk, which holds the Trigger row, is in flight.
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    await expect(library(page, 'constructs').getByRole('status')).toContainText('Could not load this list.');
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toHaveText('Loading…');
    const before = requests;
    // The press waits for the library chunk only.
    await locate(page).click();
    expect(release).toBeDefined();
    release!();
    await expect(list(page).locator('.api-sidebar-link.active')).toBeFocused();
    await page.waitForTimeout(300);
    expect(requests).toBe(before);
  });

  test('Locate current page on a service page does not wait for a Framework list that is still loading', async ({ page }) => {
    let release: (() => void) | undefined;
    await page.route(/\/api-sidebar\/chunks\/constructs\./, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
    await expect(library(page, 'constructs').getByRole('status')).toHaveText('Loading…');
    // No Framework chunk owns a service page, so there is nothing to wait for: Locate goes to Packages at once.
    await locate(page).click();
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
    release?.();
  });

  for (const [mode, stored] of [
    ['light', {}],
    ['dark', { 'vitepress-theme-appearance': 'dark' }],
  ] as const) {
    test(`the library status line takes the heading's indent and quiet ink, and the retry ring stays on the button in ${mode} mode`, async ({
      page,
    }) => {
      // The `constructs` chunk is held, then refused, so the loading and the failure line are measured under the
      // same heading.
      let release: ((fail: boolean) => void) | undefined;
      await page.route(/\/api-sidebar\/chunks\/constructs\./, async (route) => {
        const fail = await new Promise<boolean>((resolve) => {
          release = resolve;
        });
        return fail ? route.abort() : route.continue();
      });
      await open(page, { ...stored, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
      const constructs = library(page, 'constructs');
      const status = constructs.getByRole('status');
      const title = constructs.locator('.api-sidebar-library-title > button');
      await expect(status).toHaveText('Loading…');
      if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
      // The line's text starts at the heading's text x.
      expect(Math.abs((await textLeft(status)) - (await textLeft(title.locator('.api-sidebar-library-name'))))).toBeLessThanOrEqual(0.5);
      // The heading's 4px padding and its 16px caret.
      await expect(status).toHaveCSS('padding-left', '20px');
      await expect(status).toHaveCSS('color', mode === 'dark' ? 'rgb(164, 164, 173)' : 'rgb(66, 70, 80)');
      expect(release).toBeDefined();
      release!(true);
      await expect(status).toContainText('Could not load this list.');
      const retry = status.getByRole('button', { name: 'Try again' });
      await retry.focus();
      await expect(retry).toBeFocused();
      await expect(retry).toHaveCSS('outline-style', 'solid');
      await expect(retry).toHaveCSS('outline-offset', '0px');
      // The ring's outer left edge stays right of the period before the button.
      expect(await ringLeft(retry)).toBeGreaterThan(await textRight(status));
    });
  }

  test('a retry whose list lands after focus has moved on leaves no loaded note behind', async ({ page }) => {
    // The `constructs` chunk is refused until the retry, which is held while the reader moves to the filter.
    let mode: 'abort' | 'hold' | 'pass' = 'abort';
    let release: (() => void) | undefined;
    await page.route(/\/api-sidebar\/chunks\/constructs\./, async (route) => {
      if (mode === 'hold') {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return route.continue();
      }
      return mode === 'abort' ? route.abort() : route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
    const constructs = library(page, 'constructs');
    const status = constructs.getByRole('status');
    await expect(status).toContainText('Could not load this list.');
    mode = 'hold';
    await status.getByRole('button', { name: 'Try again' }).click();
    await expect(status).toHaveText('Loading…');
    await expect(constructs.locator('.api-sidebar-library-title > button')).toBeFocused();
    // The reader tabs on to the filter before the list lands: the title no longer holds focus, so the landing
    // writes no `List loaded.` that a later visit to the heading would read as news.
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).focus();
    await expect.poll(() => release !== undefined).toBe(true);
    release!();
    await expect(childNames(constructs)).toHaveText([/^Overview,?$/, /^Constructs,?$/, /^Types,?$/]);
    await expect(status).toBeEmpty();
  });

  test('the AWS CDK Library heading has the same loading and failure lines for its own chunk', async ({ page }) => {
    let blocked = true;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/, (route) => (blocked ? route.abort() : route.continue()));
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, CONSTRUCT_PAGE);
    const lib = library(page, 'aws-cdk-lib');
    const status = lib.getByRole('status');
    await expect(status).toContainText('Could not load this list.');
    await expect(lib.getByRole('list')).toHaveCount(0);
    await expect(foldRow(page, 'Core')).toHaveCount(0);
    // The constructs library is here, with the current page's row.
    await expect(list(page).getByRole('link', { name: 'Construct', exact: true })).toHaveAttribute('aria-current', 'page');
    blocked = false;
    await status.getByRole('button', { name: 'Try again' }).click();
    await expect(lib.getByRole('link', { name: 'Overview' })).toBeVisible();
    await expect(foldRow(page, 'Core')).toHaveAttribute('aria-expanded', 'false');
    await expect(lib.locator('.api-sidebar-part[data-part="Modules"] .api-sidebar-part-title > button').first()).toHaveAccessibleName('Modules, 9 modules');
    await expect(lib.getByRole('status')).toHaveText('List loaded.');
    await expect(lib.locator('.api-sidebar-library-title > button')).toBeFocused();
  });

  test('a page of a module with its own chunk is revealed once the aws-cdk-lib chunk lands', async ({ page }) => {
    // The page's own chunk (`triggers`) is fetched on load; its row sits under the `AWS CDK Library` heading, whose
    // rows come with the `aws-cdk-lib` chunk, held here until the page has settled.
    let release: (() => void) | undefined;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    const lib = library(page, 'aws-cdk-lib');
    await expect(lib.getByRole('status')).toHaveText('Loading…');
    await expect(list(page).locator('.api-sidebar-link.active')).toHaveCount(0);
    // A page a Framework chunk owns waits for every chunk: the control is live, not dimmed.
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    expect(release).toBeDefined();
    release!();
    // The module row opens for the page and its row is selected and in view, as on a plain load.
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'true');
    const row = list(page).getByRole('link', { name: 'Trigger', exact: true });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toBeInViewport();
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    // A plain load of the same page, every chunk here: the same state.
    await page.unroute(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/);
    await page.reload();
    await dismissConsent(page);
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('link', { name: 'Trigger', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  test('a landing reveals the page only once, and not over a remembered scroll position or a focused retry', async ({
    page,
  }) => {
    // On the Construct page with `constructs` failed: the reader opens Core and closes Triggers, then retries from
    // the heading. The landing that brings the Construct row opens no fold the reader closed and does not scroll
    // the focused title away.
    let blocked = true;
    await page.route(/\/api-sidebar\/chunks\/constructs\./, (route) => (blocked ? route.abort() : route.continue()));
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, CONSTRUCT_PAGE);
    const constructs = library(page, 'constructs');
    await expect(constructs.getByRole('status')).toContainText('Could not load this list.');
    await foldRow(page, 'Core').click();
    await expect(foldRow(page, 'Core')).toHaveAttribute('aria-expanded', 'true');
    await foldRow(page, 'Triggers').click();
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'true');
    await foldRow(page, 'Triggers').click();
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'false');
    const retry = constructs.getByRole('button', { name: 'Try again' });
    await retry.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    blocked = false;
    await retry.focus();
    await page.keyboard.press('Enter');
    const title = constructs.locator('.api-sidebar-library-title > button');
    await expect(title).toBeFocused();
    await expect(list(page).getByRole('link', { name: 'Construct', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(title).toBeInViewport();
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'false');
    await expect(foldRow(page, 'Core')).toHaveAttribute('aria-expanded', 'true');
  });

  test('only the landing that brings the page row reveals it; a later landing leaves a closed fold closed', async ({
    page,
  }) => {
    // On the Trigger page both library chunks land late. The `aws-cdk-lib` landing brings the Trigger row and
    // reveals it; the reader then closes Triggers. The `constructs` landing that follows brings rows the page is not
    // among, so it opens nothing and moves nothing.
    const held = new Map<string, () => void>();
    const hold = (name: string, pattern: RegExp) =>
      page.route(pattern, async (route) => {
        await new Promise<void>((resolve) => {
          held.set(name, resolve);
        });
        return route.continue();
      });
    await hold('aws-cdk-lib', /\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/);
    await hold('constructs', /\/api-sidebar\/chunks\/constructs\./);
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toHaveText('Loading…');
    await expect(library(page, 'constructs').getByRole('status')).toHaveText('Loading…');
    expect(held.get('aws-cdk-lib')).toBeDefined();
    expect(held.get('constructs')).toBeDefined();
    held.get('aws-cdk-lib')!();
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('link', { name: 'Trigger', exact: true })).toHaveAttribute('aria-current', 'page');
    await foldRow(page, 'Triggers').click();
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'false');
    const sidebar = page.locator('.VPSidebar');
    const before = await sidebar.evaluate((el) => el.scrollTop);
    held.get('constructs')!();
    await expect(list(page).getByRole('list', { name: 'Constructs library' })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'false');
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBe(before);
  });

  test('a landing started on an earlier route leaves the page a later route revealed alone', async ({ page }) => {
    // On a service page `constructs` is still in flight. The reader moves to the Trigger page, which is revealed, and
    // closes Triggers. The late `constructs` landing belongs to the service page's batch and reopens nothing.
    let release: (() => void) | undefined;
    await page.route(/\/api-sidebar\/chunks\/constructs\./, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
    await expect(library(page, 'constructs').getByRole('status')).toHaveText('Loading…');
    expect(release).toBeDefined();
    await foldRow(page, 'Triggers').click();
    await list(page).getByRole('link', { name: 'Trigger', exact: true }).click();
    await expect(page).toHaveURL(/triggers\.Trigger/);
    await expect(list(page).getByRole('link', { name: 'Trigger', exact: true })).toHaveAttribute('aria-current', 'page');
    await foldRow(page, 'Triggers').click();
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'false');
    const sidebar = page.locator('.VPSidebar');
    const before = await sidebar.evaluate((el) => el.scrollTop);
    release!();
    await expect(list(page).getByRole('list', { name: 'Constructs library' })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'false');
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBe(before);
  });

  test('a library whose chunk failed keeps its failure line and retry while the filter is active', async ({ page }) => {
    let blocked = true;
    await page.route(/\/api-sidebar\/chunks\/constructs\./, (route) => (blocked ? route.abort() : route.continue()));
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const constructs = library(page, 'constructs');
    await expect(constructs.getByRole('status')).toContainText('Could not load this list.');
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    // A term no loaded row matches: only the failed heading keeps the tree from being empty, so the reader sees the
    // list was not searched instead of a false "No matching entries".
    await filter.fill('zzzz');
    await expect(constructs.getByRole('status')).toContainText('Could not load this list.');
    await expect(constructs.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(library(page, 'aws-cdk-lib')).toHaveCount(0);
    await expect(page.locator('.api-sidebar').getByText('No matching entries')).toHaveCount(0);
    // Once the retry brings the rows the list is searched too, and nothing matches.
    blocked = false;
    await constructs.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('.api-sidebar').getByText('No matching entries')).toBeVisible();
    // The heading left the tree with the rows searched, and "No matching entries" was the announcement; cleared, the
    // heading is back with its list and an empty live line.
    await filter.fill('');
    await expect(constructs.getByRole('status')).toBeEmpty();
    await expect(list(page).getByRole('link', { name: 'Construct', exact: true })).toBeVisible();
  });

  test('a module row whose own chunk failed stays while the filter is active, and fetches again when opened', async ({
    page,
  }) => {
    let mode: 'abort' | 'hold' | 'pass' = 'abort';
    let release: (() => void) | undefined;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.triggers\./, async (route) => {
      if (mode === 'hold') {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return route.abort();
      }
      return mode === 'abort' ? route.abort() : route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const triggers = foldRow(page, 'Triggers');
    await expect(triggers).toHaveAttribute('aria-expanded', 'false');
    await expect(foldRow(page, 'Core')).toBeVisible();
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    // A term only a Triggers row would match: the row's list was never fetched, so the row stays closed under its
    // heading instead of a false "No matching entries", and the other rows are pruned as usual.
    await filter.fill('TriggerProps');
    await expect(triggers).toBeVisible();
    await expect(triggers).toHaveAttribute('aria-expanded', 'false');
    await expect(library(page, 'aws-cdk-lib')).toBeVisible();
    await expect(foldRow(page, 'Core')).toHaveCount(0);
    await expect(library(page, 'constructs')).toHaveCount(0);
    await expect(page.locator('.api-sidebar').getByText('No matching entries')).toHaveCount(0);
    // The background fetch failed when the filter began, so the closed row already says why, click or no click,
    // offers a retry, and the button describes itself by that line. The reader did not ask for that fetch, so the
    // row's live line says nothing yet.
    const rowStatus = foldItem(page, 'Triggers').locator('.api-sidebar-row-status');
    const rowLive = page.locator('.api-sidebar > .api-sidebar-status');
    await expect(rowStatus).toContainText('Could not load this list.');
    await expect(foldItem(page, 'Triggers').getByRole('status')).toHaveCount(0);
    await expect(rowLive).toBeEmpty();
    await expect(triggers).toHaveAttribute('aria-describedby', (await rowStatus.getAttribute('id'))!);
    await expect(triggers).toHaveAccessibleDescription(/^Could not load this list\.\s*Try again$/);
    // The retry is described by the row's button, so two failed rows' retries never read alike.
    await expect(rowStatus.getByRole('button', { name: 'Try again' })).toHaveAccessibleDescription(/^Triggers, triggers/);
    // A fold row's retry in the preview's list takes offset 0 too, so its ring stays clear of the period before it.
    const rowRetry = rowStatus.getByRole('button', { name: 'Try again' });
    await rowRetry.focus();
    await expect(rowRetry).toHaveCSS('outline-style', 'solid');
    await expect(rowRetry).toHaveCSS('outline-offset', '0px');
    await expect(rowStatus).toHaveCSS('color', 'rgb(66, 70, 80)');
    await expect.poll(async () => (await ringLeft(rowRetry)) - (await textRight(rowStatus))).toBeGreaterThan(0);
    // `Try again` fetches as a click on the row does; held in flight, the line reads `Loading…` and the root's live
    // line now speaks too (clipped: the row shows the words itself), the retry is gone so focus moves to the row's
    // button, and when the fetch fails once more both go back to the failure.
    mode = 'hold';
    await rowStatus.getByRole('button', { name: 'Try again' }).click();
    await expect(rowStatus).toHaveText('Loading…');
    await expect(rowLive).toHaveText('Loading…');
    await expect(triggers).toBeFocused();
    await expect(triggers).toHaveAccessibleDescription('Loading…');
    await expect(triggers).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => release !== undefined).toBe(true);
    release!();
    await expect(rowStatus).toContainText('Could not load this list.');
    await expect(rowLive).toHaveText('Could not load this list.');
    // Once focus leaves the row, the root's line is cleared, so browse mode does not find the words later.
    await filter.focus();
    await expect(rowLive).toBeEmpty();
    await expect(rowStatus).toContainText('Could not load this list.');
    // A click on the row fetches once more; the rows come, the row's line goes, the filter applies to them, and the
    // landing is confirmed while focus is still on the row (as the library heading's `List loaded.` is), then
    // cleared once focus leaves the row.
    mode = 'pass';
    await triggers.click();
    await expect(triggers).toHaveAttribute('aria-expanded', 'true');
    await expect(rowStatus).toHaveCount(0);
    await expect(rowLive).toHaveText('List loaded.');
    await expect(triggers).not.toHaveAttribute('aria-describedby');
    await filter.focus();
    await expect(rowLive).toBeEmpty();
    await expect(foldItem(page, 'Triggers').getByRole('link', { name: 'TriggerProps', exact: true })).toBeVisible();
    await expect(triggers).toHaveAccessibleName('Triggers, triggers, 1 match');
    // With the rows here, a term none of them matches is reported as such.
    await filter.fill('zzzz');
    await expect(page.locator('.api-sidebar').getByText('No matching entries')).toBeVisible();
  });

  test('a fetched module row with no matching rows goes with a note, and focus returns to the filter', async ({ page }) => {
    let blocked = true;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.triggers\./, (route) => (blocked ? route.abort() : route.continue()));
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const triggers = foldRow(page, 'Triggers');
    await expect(triggers).toHaveAttribute('aria-expanded', 'false');
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    // `Stack` matches Core rows and no Triggers row; the unloaded Triggers row is kept all the same.
    await filter.fill('Stack');
    await expect(foldRow(page, 'Core')).toBeVisible();
    await expect(triggers).toBeVisible();
    const rowStatus = foldItem(page, 'Triggers').locator('.api-sidebar-row-status');
    await expect(rowStatus).toContainText('Could not load this list.');
    // The retry puts focus on the row's button; the rows come and none match, so the row goes. Focus is not lost
    // with it: the root's live line says what happened and the filter input has focus again.
    blocked = false;
    await rowStatus.getByRole('button', { name: 'Try again' }).click();
    await expect(triggers).toHaveCount(0);
    await expect(filter).toBeFocused();
    const note = page.locator('.api-sidebar > .api-sidebar-status');
    await expect(note).toHaveText('No matches in Triggers.');
    await expect(note).toBeVisible();
    expect((await note.boundingBox())!.height).toBeGreaterThan(1);
    await expect(foldRow(page, 'Core')).toBeVisible();
    // A new query starts the line over, out of sight.
    await filter.fill('Stacks');
    await expect(note).toBeEmpty();
    expect((await note.boundingBox())!.height).toBeLessThanOrEqual(1);

    // A row neither fetched nor kept unsearched earns no note: folding Core while one of its links has focus
    // unmounts that link with focus inside it, and nothing is said, nor does focus move to the filter.
    const core = foldRow(page, 'Core');
    await expect(core).toHaveAttribute('aria-expanded', 'true');
    const link = foldItem(page, 'Core').getByRole('link').first();
    await link.focus();
    await expect(link).toBeFocused();
    await core.evaluate((el) => (el as HTMLButtonElement).click());
    await expect(core).toHaveAttribute('aria-expanded', 'false');
    await expect(note).toBeEmpty();
    await expect(filter).not.toBeFocused();
  });

  test('a kept row clicked after a prune replaces the note on the root line with its own words', async ({ page }) => {
    let blocked = true;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.triggers\./, (route) => (blocked ? route.abort() : route.continue()));
    // The Custom Resources chunk is refused throughout, so its row stays kept unsearched with a failure line.
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.custom_resources\./, (route) => route.abort());
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const triggers = foldRow(page, 'Triggers');
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.fill('Stack');
    const rowStatus = foldItem(page, 'Triggers').locator('.api-sidebar-row-status');
    await expect(rowStatus).toContainText('Could not load this list.');
    blocked = false;
    await rowStatus.getByRole('button', { name: 'Try again' }).click();
    await expect(triggers).toHaveCount(0);
    await expect(filter).toBeFocused();
    const note = page.locator('.api-sidebar > .api-sidebar-status');
    await expect(note).toHaveText('No matches in Triggers.');
    // The click is not silent: the row's words take the note's place, then stay out of sight.
    const customResources = foldRow(page, 'Custom Resources');
    const customResourcesStatus = foldItem(page, 'Custom Resources').locator('.api-sidebar-row-status');
    await expect(customResourcesStatus).toContainText('Could not load this list.');
    await expect(customResourcesStatus).toHaveCSS('color', 'rgb(66, 70, 80)');
    await customResources.click();
    await expect(note).toHaveText(/^(Loading…|Could not load this list\.)$/);
    await expect(note).toHaveText('Could not load this list.');
    expect((await note.boundingBox())!.height).toBeLessThanOrEqual(1);
  });

  test('a fetched row pruned while focus is elsewhere leaves no note and no stale Loading…', async ({ page }) => {
    // The held Triggers row is opened without focus ever entering it (focus stays in the filter), and the rows land
    // with no match: the row goes without a word, and only its unmount can clear the `Loading…` it wrote to the
    // root's line.
    let release: (() => void) | undefined;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.triggers\./, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const triggers = foldRow(page, 'Triggers');
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.fill('Stack');
    await expect(triggers).toBeVisible();
    const note = page.locator('.api-sidebar > .api-sidebar-status');
    await filter.focus();
    await triggers.evaluate((el) => (el as HTMLButtonElement).click());
    await expect(note).toHaveText('Loading…');
    await expect(filter).toBeFocused();
    await expect.poll(() => release !== undefined).toBe(true);
    release!();
    await expect(triggers).toHaveCount(0);
    await expect(note).toBeEmpty();
    await expect(filter).toBeFocused();
  });

  test('a row kept unsearched that a background fetch then prunes under focus leaves the same note', async ({ page }) => {
    // The `triggers` chunk is held: the filter keeps the row unsearched, the reader Tabs onto it without clicking,
    // and the background fetch the filter started lands with no matching row.
    let release: (() => void) | undefined;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.triggers\./, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const triggers = foldRow(page, 'Triggers');
    await expect(triggers).toHaveAttribute('aria-expanded', 'false');
    const filter = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filter.fill('Stack');
    await expect(triggers).toBeVisible();
    await expect(foldItem(page, 'Triggers').locator('.api-sidebar-row-status')).toBeEmpty();
    await triggers.focus();
    await expect(triggers).toBeFocused();
    await expect.poll(() => release !== undefined).toBe(true);
    release!();
    await expect(triggers).toHaveCount(0);
    await expect(filter).toBeFocused();
    const note = page.locator('.api-sidebar > .api-sidebar-status');
    await expect(note).toHaveText('No matches in Triggers.');
    // A view switch clears the note: it belongs to the tree it was made in.
    await rail(page).getByRole('button', { name: 'Services' }).click();
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    await expect(note).toBeEmpty();
  });

  test('a background retry of a failed chunk keeps the failure line; only Try again shows the loading line', async ({
    page,
  }) => {
    await page.route(/\/api-sidebar\/chunks\/constructs\./, (route) => route.abort());
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
    const status = library(page, 'constructs').getByRole('status');
    await expect(status).toContainText('Could not load this list.');
    // Record every text the live line takes from here on.
    await status.evaluate((el) => {
      const seen: string[] = [];
      new MutationObserver(() => seen.push(el.textContent ?? '')).observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
      });
      (window as unknown as { __statusTexts: string[] }).__statusTexts = seen;
    });
    const texts = () => page.evaluate(() => (window as unknown as { __statusTexts: string[] }).__statusTexts);
    // A route change retries the chunk in the background: the line never goes back to "Loading…".
    await foldRow(page, 'Region information').click();
    await foldItem(page, 'Region information').getByRole('button', { name: /^Classes, / }).click();
    await list(page).getByRole('link', { name: 'Default, deprecated', exact: true }).click();
    await expect(page).toHaveURL(/region_info\.Default/);
    await page.waitForTimeout(500);
    await expect(status).toContainText('Could not load this list.');
    expect((await texts()).filter((text) => text.includes('Loading'))).toEqual([]);
    // So does a filter.
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('zzzz');
    await page.waitForTimeout(500);
    await expect(status).toContainText('Could not load this list.');
    expect((await texts()).filter((text) => text.includes('Loading'))).toEqual([]);
    // Try again is the reader's own request, and the line says so.
    await library(page, 'constructs').getByRole('button', { name: 'Try again' }).click();
    await expect.poll(async () => (await texts()).some((text) => text.includes('Loading'))).toBe(true);
    await expect(status).toContainText('Could not load this list.');
  });

  test('a landing does not scroll over the position a reload put back', async ({ page }) => {
    // First visit: scroll the sidebar on the Trigger page, so the route has a remembered position.
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, TRIGGER_PAGE);
    await expect(list(page).getByRole('link', { name: 'Trigger', exact: true })).toHaveAttribute('aria-current', 'page');
    const sidebar = page.locator('.VPSidebar');
    await sidebar.evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.waitForTimeout(300);
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBe(0);
    // Reload with the `aws-cdk-lib` chunk held: the position comes back first, and the landing leaves it.
    let release: (() => void) | undefined;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/, async (route) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return route.continue();
    });
    await page.reload();
    await dismissConsent(page);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toHaveText('Loading…');
    expect(release).toBeDefined();
    release!();
    await expect(foldRow(page, 'Triggers')).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('link', { name: 'Trigger', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.waitForTimeout(500);
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBe(0);
  });

  test('a failed chunk counts as settled: Locate stays in the view when the page needs it for its Packages row, and switches when it does not', async ({ page }) => {
    let blocked = true;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/, (route) => (blocked ? route.abort() : route.continue()));
    // A region_info page: its row comes with the `aws-cdk-lib` chunk, which fails.
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, DEPRECATED_TYPE_PAGE);
    const lib = library(page, 'aws-cdk-lib');
    await expect(lib.getByRole('status')).toContainText('Could not load this list.');
    // The failed chunk holds the page's Packages row too: the control stays live, with no tooltip, and Locate stays
    // in Framework and says nothing.
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    await expect(tooltips(page)).toHaveCount(0);
    const ended = page.waitForEvent('requestfailed', (request) => /\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/.test(request.url()));
    await locate(page).click();
    await ended;
    await page.waitForTimeout(400);
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
    // A page of a module with a chunk of its own: that chunk loads, but its Framework row sits under the library
    // heading, whose rows come with the failed chunk. Its Packages row is in its own chunk, so it goes to Packages.
    await page.goto(TRIGGER_PAGE);
    await dismissConsent(page);
    await expect(lib.getByRole('status')).toContainText('Could not load this list.');
    await locate(page).click();
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    // A retry that succeeds brings the row, and Locate stays in the view.
    await rail(page).getByRole('button', { name: 'Framework' }).click();
    await page.goto(DEPRECATED_TYPE_PAGE);
    await dismissConsent(page);
    await expect(lib.getByRole('status')).toContainText('Could not load this list.');
    blocked = false;
    await lib.getByRole('button', { name: 'Try again' }).click();
    await expect(list(page).getByRole('link', { name: 'Default, deprecated', exact: true })).toHaveAttribute('aria-current', 'page');
    await locate(page).click();
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toHaveAttribute('aria-pressed', 'true');
    await expect(list(page).getByRole('link', { name: 'Default, deprecated', exact: true })).toBeFocused();
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
  });

  test('Locate after a failed chunk loads on the press stays in Framework, since the fetch brought the row', async ({ page }) => {
    let blocked = true;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/, (route) => (blocked ? route.abort() : route.continue()));
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, DEPRECATED_TYPE_PAGE);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toContainText('Could not load this list.');
    blocked = false;
    // The press fetches the page's own chunk again; it lands, and with it the page's Framework row.
    await locate(page).click();
    await expect(list(page).getByRole('link', { name: 'Default, deprecated', exact: true })).toBeFocused();
    await expect(rail(page).getByRole('button', { name: 'Framework' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('framework');
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
  });

  test('a view picked while Locate waits for a fetch is kept, and no note lands afterwards', async ({ page }) => {
    let release: ((fail: boolean) => void) | undefined;
    let hold = false;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/, async (route) => {
      if (!hold) return route.abort();
      const fail = await new Promise<boolean>((resolve) => {
        release = resolve;
      });
      return fail ? route.abort() : route.continue();
    });
    // The library chunk failed on load, so the press fetches it again; that fetch is held.
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, DEPRECATED_TYPE_PAGE);
    await expect(library(page, 'aws-cdk-lib').getByRole('status')).toContainText('Could not load this list.');
    hold = true;
    await locate(page).click();
    await expect.poll(() => release !== undefined).toBe(true);
    // A click that does not move focus, so only the view change can end the press.
    await rail(page).getByRole('button', { name: 'Services' }).dispatchEvent('click');
    // The held fetch lands after the reader moved on. The page now has a Packages row and is in no service, so only
    // the check after the fetch keeps the press from switching to Packages.
    // Wait for the held request to end, so the fixed wait below only covers what runs after it.
    const ended = page.waitForEvent('requestfinished', (request) => /\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]+\.js/.test(request.url()));
    release!(false);
    await ended;
    await page.waitForTimeout(400);
    await expect(rail(page).getByRole('button', { name: 'Services' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('services');
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
  });

  test('a failed Framework chunk is fetched again on the next client-side route change', async ({ page }) => {
    let blocked = true;
    await page.route(/\/api-sidebar\/chunks\/constructs\./, (route) => (blocked ? route.abort() : route.continue()));
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
    const constructs = library(page, 'constructs');
    await expect(constructs.getByRole('status')).toContainText('Could not load this list.');
    blocked = false;
    await foldRow(page, 'Region information').click();
    await foldItem(page, 'Region information').getByRole('button', { name: /^Classes, / }).click();
    await list(page).getByRole('link', { name: 'Default, deprecated', exact: true }).click();
    await expect(page).toHaveURL(/region_info\.Default/);
    await expect(childNames(constructs)).toHaveText([/^Overview,?$/, /^Constructs,?$/, /^Types,?$/]);
    // The list came on its own, not from the reader's retry: the live line stays, empty.
    await expect(constructs.getByRole('status')).toBeEmpty();
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    // Back on the service page with every chunk here, Locate goes to Packages.
    await page.goBack();
    await expect(page).toHaveURL(/aws_sqs\.Queue/);
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    await locate(page).click();
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('a filter in the Framework view fetches only the Framework chunks; switching view mid-filter loads the other tree', async ({
    page,
  }) => {
    const chunkRequests: string[] = [];
    page.on('request', (request) => {
      // A chunk file, or the file holding every chunk, which a filter over the service chunks fetches.
      const match = /\/api-sidebar\/chunks\/([^?]+)|\/api-sidebar\/(chunks\.[0-9a-f]{8}\.js)/.exec(request.url());
      if (match) chunkRequests.push(match[1] ?? match[2]);
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    await expect(foldRow(page, 'Core')).toBeVisible();
    // A chunk file is `<section>.<hash>.js`; the Framework section has five.
    const framework = ['aws-cdk-lib', 'aws-cdk-lib.custom_resources', 'aws-cdk-lib.assertions', 'aws-cdk-lib.triggers', 'constructs'];
    const isFramework = (name: string) => framework.includes(name.replace(/\.[0-9a-f]+\.js$/, ''));
    // The load fetches the active page's own chunk (SQS) as in every view; from here on, only the filter fetches.
    await page.waitForTimeout(500);
    const beforeFilter = chunkRequests.length;
    // A service type matches nothing here, and the filter asks for no chunk outside the Framework section.
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('Topic');
    await expect(page.locator('.api-sidebar').getByRole('status')).toHaveText('No matching entries');
    await page.waitForTimeout(500);
    const outside = chunkRequests.slice(beforeFilter).filter((name) => !isFramework(name));
    expect(outside, 'no chunk outside the Framework section was fetched for the filter').toEqual([]);
    // Switching to the Services view with the filter still active loads what that list needs: the SNS row appears.
    await rail(page).getByRole('button', { name: 'Services' }).click();
    const services = page.getByRole('navigation', { name: 'Services' });
    await expect(services.locator('[id="api-sidebar-row-button-SNS-Resources-Topic"]')).toBeVisible();
    expect(chunkRequests.slice(beforeFilter).some((name) => !isFramework(name)), 'the Services view filter fetched the service chunks').toBe(true);
  });

  // The head script repeats the allowed values, so every stored view the module accepts must come back before
  // any bundle runs.
  for (const view of ['services', 'framework', 'packages', 'favorites'] as const) {
    test(`the head script restores the stored ${view} view attribute before any bundle runs`, async ({ page }) => {
      await page.addInitScript(([preview, key, value]) => {
        window.localStorage.setItem(preview, 'on');
        window.localStorage.setItem(key, value);
      }, [PREVIEW_KEY, VIEW_KEY, view] as const);
      await page.route('**/*.js', (route) => route.abort());
      await page.goto(QUEUE_PAGE, { waitUntil: 'commit' });
      await expect(page.locator('html')).toHaveAttribute('data-explorer-view', view);
    });
  }
});

test.describe('explorer preview Framework view on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('picking Framework switches the drawer list, the name row reads Framework, and rows are 32px drawer rows', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' }, false, CONSTRUCT_PAGE);
    await page.locator('.VPLocalNav button.menu').click();
    await rail(page).getByRole('button', { name: 'Framework' }).click();
    await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
    await expect(page.locator('.explorer-view-name')).toHaveText('Framework');
    const list = page.getByRole('navigation', { name: 'Framework', exact: true });
    await expect(list).toBeVisible();
    const core = list.getByRole('button', { name: /^Core, / });
    expect((await core.boundingBox())!.height).toBeGreaterThanOrEqual(32);
    const module = list.getByRole('button', { name: /^Custom Resources, / });
    expect((await module.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const construct = list.getByRole('link', { name: 'Construct', exact: true });
    await construct.scrollIntoViewIfNeeded();
    expect((await construct.boundingBox())!.height).toBeGreaterThanOrEqual(32);
    await expect(construct).toHaveAttribute('aria-current', 'page');
  });

  test('the retry in a failed library heading has a 44px touch target in the drawer', async ({ page }) => {
    await page.route(/\/api-sidebar\/chunks\/constructs\./, (route) => route.abort());
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
    await page.locator('.VPLocalNav button.menu').click();
    const list = page.getByRole('navigation', { name: 'Framework', exact: true });
    const retry = list.getByRole('button', { name: 'Try again' });
    // Centered, so the points just outside the button are on screen.
    await retry.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await retry.boundingBox())!;
    expect(box.height).toBeLessThan(44);
    // The transparent overlay extends the hit area to 44px, as the type page's chips do.
    const overlay = await retry.evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return { position: style.position, height: Number.parseFloat(style.height) };
    });
    expect(overlay.position).toBe('absolute');
    expect(overlay.height).toBeGreaterThanOrEqual(44);
    // A tap 8px under the painted button lands on it (the drawer may still be settling its scroll, so poll).
    await expect
      .poll(async () => {
        const b = (await retry.boundingBox())!;
        return page.evaluate(
          ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent?.trim() ?? null,
          [b.x + b.width / 2, b.y + b.height + 8] as const,
        );
      })
      .toBe('Try again');
  });

  for (const [mode, stored] of [
    ['light', {}],
    ['dark', { 'vitepress-theme-appearance': 'dark' }],
  ] as const) {
    test(`the library status line keeps the heading indent, quiet ink and retry ring in the drawer in ${mode} mode`, async ({
      page,
    }) => {
      await page.route(/\/api-sidebar\/chunks\/constructs\./, (route) => route.abort());
      await open(page, { ...stored, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' }, false, QUEUE_PAGE);
      await page.locator('.VPLocalNav button.menu').click();
      const list = page.getByRole('navigation', { name: 'Framework', exact: true });
      const constructs = list.locator('.api-sidebar-library[data-library="constructs"]');
      const status = constructs.getByRole('status');
      await expect(status).toContainText('Could not load this list.');
      const title = constructs.locator('.api-sidebar-library-title > button');
      // The drawer slides in, so poll until both measurements are taken at rest.
      await expect
        .poll(async () => Math.abs((await textLeft(status)) - (await textLeft(title.locator('.api-sidebar-library-name')))))
        .toBeLessThanOrEqual(0.5);
      if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
      await expect(status).toHaveCSS('color', mode === 'dark' ? 'rgb(164, 164, 173)' : 'rgb(66, 70, 80)');
      const retry = status.getByRole('button', { name: 'Try again' });
      // The drawer was opened with a pointer; a key press switches to keyboard modality so `:focus-visible` matches.
      await page.keyboard.press('Shift');
      await retry.focus();
      await expect(retry).toBeFocused();
      await expect(retry).toHaveCSS('outline-style', 'solid');
      await expect(retry).toHaveCSS('outline-offset', '0px');
      await expect.poll(async () => (await ringLeft(retry)) - (await textRight(status))).toBeGreaterThan(0);
    });
  }
});

test.describe('explorer preview Packages view', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  const list = (page: Page) => page.getByRole('navigation', { name: 'Packages', exact: true });
  const pkg = (page: Page, id: string) => list(page).locator(`.api-sidebar-package[data-package="${id}"]`);
  // Module rows of `aws-cdk-lib` unless named: the mixins packages have modules of the same names (`aws_sqs`).
  const moduleRow = (page: Page, name: string, id = 'aws-cdk-lib') =>
    pkg(page, id).getByRole('button', { name: new RegExp(`^${name}, `) });
  const moduleItem = (page: Page, name: string, id = 'aws-cdk-lib') =>
    pkg(page, id)
      .locator('.api-sidebar-item[data-package-module]')
      .filter({ has: page.getByRole('button', { name: new RegExp(`^${name}, `) }) });
  const countOf = async (row: ReturnType<Page['locator']>) =>
    Number.parseInt((await row.locator('.api-sidebar-count').first().textContent()) ?? '', 10);
  const locate = (page: Page) => page.locator('.ExplorerRail .explorer-rail-locate');
  // Scrolls the sidebar to its top once the load-time reveal of the page's row is over: the reveal animates
  // scrollTop frame by frame, so a scroll made during it is undone on its next frame.
  const scrollSidebarToTop = (page: Page) =>
    expect
      .poll(() =>
        page.locator('.VPSidebar').evaluate(async (el) => {
          if (!el.querySelector('.api-sidebar-link.active')) return false;
          el.scrollTop = 0;
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return el.scrollTop === 0;
        }),
      )
      .toBe(true);
  const recordChunks = (page: Page): string[] => {
    const names: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api-sidebar/chunks/')) names.push(chunkBase(request.url()));
    });
    return names;
  };

  test('the rail lists Packages after Framework with its glyph; the list starts from the skeleton alone', async ({
    page,
  }) => {
    const chunks = recordChunks(page);
    await open(page, { [PREVIEW_KEY]: 'on' });
    await expect(rail(page).getByRole('button')).toHaveText([
      'Favorites', 'Services', 'Framework', 'Packages', 'Related', 'Locate current page', 'Collapse',
    ]);
    const button = rail(page).getByRole('button', { name: 'Packages' });
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    const box = (await button.boundingBox())!;
    expect(box.width).toBe(40);
    expect(box.height).toBe(40);
    await expect(button.locator('.glyph')).toHaveClass(/glyph-packages/);
    expect(await glyphIcon(button.locator('.glyph'))).toBe('box');

    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate((key) => window.localStorage.getItem(key), VIEW_KEY)).toBe('packages');
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'packages');
    await expect(page.locator('.api-sidebar.packages-view')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Filter navigation in the sidebar' })).toBeVisible();
    await expect(locate(page)).toBeVisible();

    // One heading per package: the unscoped ones, then the `@` ones A to Z, with no version number.
    const ids = await list(page).locator('.api-sidebar-package-name').allTextContents();
    const shown = ids.map((t) => t.replace(/,$/, ''));
    expect(shown.slice(0, 2)).toEqual(['aws-cdk-lib', 'constructs']);
    const scoped = shown.slice(2);
    expect(scoped.every((id) => id.startsWith('@aws-cdk/'))).toBe(true);
    expect(scoped).toEqual([...scoped].sort());
    expect(shown).toContain('@aws-cdk/aws-codestar-alpha');
    expect(shown.some((id) => /\d+\.\d+/.test(id))).toBe(false);
    // The heading: sans, 14px bold, pinned under the header block, not a tab stop itself (its fold button is),
    // naming its list.
    const title = pkg(page, 'aws-cdk-lib').locator('.api-sidebar-package-title');
    await expect(title).toHaveCSS('position', 'sticky');
    await expect(title).toHaveCSS('font-size', '14px');
    await expect(title).toHaveCSS('font-weight', '700');
    await expect(title).toHaveCSS('line-height', '20px');
    await expect(title).toHaveCSS('min-height', '32px');
    await expect(title).not.toHaveAttribute('tabindex');
    // A real heading, so a screen reader moves between packages by heading.
    await expect(list(page).getByRole('heading', { level: 2, name: /^aws-cdk-lib, \d+ types$/ })).toBeVisible();
    await expect(list(page).getByRole('heading', { name: /^@aws-cdk\/aws-codestar-alpha, / })).toHaveCount(1);
    expect(await fontOf(title)).toMatch(SANS);
    const libCount = await countOf(title);
    expect(libCount).toBeGreaterThan(20000);
    await expect(list(page).getByRole('list', { name: `aws-cdk-lib, ${libCount} types` })).toBeVisible();
    // 8px between packages.
    await expect(pkg(page, 'constructs')).toHaveCSS('margin-top', '8px');

    // Module rows without the package prefix, A to Z, closed, each with its count; the Modules sub-heading counts them.
    // A module id with a dot is a row under its first segment's row, so no row here is named with a dot.
    const modules = pkg(page, 'aws-cdk-lib').locator('.api-sidebar-part[data-part="Modules"]');
    const rows = modules.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group');
    const names = (await rows.locator('.api-sidebar-text').allTextContents()).map((t) => t.replace(/,$/, ''));
    expect(names.length).toBeGreaterThan(300);
    expect(names.filter((name) => name.includes('.'))).toEqual([]);
    expect(await countOf(modules.locator('.api-sidebar-part-title'))).toBe(names.length);
    expect(names).toEqual([...names].sort());
    expect(names).toContain('aws_s3');
    expect(names.some((name) => name.startsWith('aws-cdk-lib'))).toBe(false);
    const sns = moduleRow(page, 'aws_sns');
    await expect(sns).toHaveAttribute('aria-expanded', 'false');
    await expect(sns).toHaveAccessibleName(`aws_sns, ${await countOf(sns)} types`);
    expect(await fontOf(sns.locator('.api-sidebar-text'))).toMatch(SANS);
    await expect(sns.locator('.api-sidebar-text')).toHaveCSS('font-size', '14px');
    await expect(sns.locator('.api-sidebar-text')).toHaveCSS('font-weight', '400');
    // The module id takes the quieter ink at rest and the brand color on hover.
    const restColor = await sns.locator('.api-sidebar-text').evaluate((el) => getComputedStyle(el).color);
    await sns.hover();
    await expect.poll(() => sns.locator('.api-sidebar-text').evaluate((el) => getComputedStyle(el).color)).not.toBe(restColor);
    // On the Queue page, whose row is far down the list, showing the view fetched no chunk but the page's own
    // (`aws_sqs`, which opens for the page). The `sqs` entry is the control that the listener sees chunk requests at
    // all. With the reader at `aws_sqs`, the pinned
    // `aws-cdk-lib` heading fetched nothing: its own rows load only when their place is in view.
    expect(chunks).toContain('sqs');
    expect([...new Set(chunks)]).toEqual(['sqs']);
    expect(chunks).not.toContain('aws-cdk-lib');
  });

  test('opening a module loads its one chunk and lists Overview, Constructs and Types; the fold is saved', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    await expect(moduleRow(page, 'aws_sqs')).toHaveAttribute('aria-expanded', 'true');
    const chunks = recordChunks(page);
    const sns = moduleRow(page, 'aws_sns');
    const count = await countOf(sns);
    await sns.click();
    await expect(sns).toHaveAttribute('aria-expanded', 'true');
    const item = moduleItem(page, 'aws_sns');
    await expect(item.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', /aws-cdk-lib\.aws_sns-readme/);
    const parts = item.locator(':scope > .api-sidebar-list > .api-sidebar-part > .api-sidebar-part-title .api-sidebar-part-name');
    await expect(parts).toHaveText([/^Constructs/, /^Types/]);
    await expect(item.getByRole('list', { name: 'Constructs' })).toBeVisible();
    // Constructs: L2 before L1.
    const levels = await item
      .locator('.api-sidebar-part[data-part="Constructs"] .api-sidebar-level')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-level')));
    expect(levels.indexOf('L1')).toBeGreaterThan(levels.lastIndexOf('L2'));
    await expect(item.getByRole('link', { name: 'Topic (L2 construct)' })).toBeVisible();
    // Kind groups start closed, and the count is the rows inside once open.
    const kinds = item.locator('.api-sidebar-part[data-part="Types"] .api-sidebar-item[data-kind-group] > .api-sidebar-group');
    for (const kind of await kinds.all()) await expect(kind).toHaveAttribute('aria-expanded', 'false');
    const constructs = await item.locator('.api-sidebar-part[data-part="Constructs"] .api-sidebar-link').count();
    const types = await countOf(item.locator('.api-sidebar-part[data-part="Types"] > .api-sidebar-part-title'));
    expect(constructs + types).toBe(count);
    expect(chunks).toEqual(['sns']);
    // Saved: a reload keeps it open; closing it again closes it.
    await page.reload();
    await expect(moduleRow(page, 'aws_sns')).toHaveAttribute('aria-expanded', 'true');
    await moduleRow(page, 'aws_sns').click();
    await expect(moduleRow(page, 'aws_sns')).toHaveAttribute('aria-expanded', 'false');
    await expect(item.getByRole('link', { name: 'Overview' })).toBeHidden();
  });

  test('the rows under a part heading start one indent right of its text', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    const item = moduleItem(page, 'aws_sqs');
    const x = async (el: ReturnType<Page['locator']>) => (await el.first().boundingBox())!.x;
    const partName = (name: string) => item.locator(`.api-sidebar-part[data-part="${name}"] .api-sidebar-part-name`);
    const constructs = item.locator('.api-sidebar-part[data-part="Constructs"] .api-sidebar-level');
    await expect(constructs.first()).toBeVisible();
    expect(await x(constructs)).toBeCloseTo((await x(partName('Constructs'))) + 14, 0);
    const kind = item.locator('.api-sidebar-part[data-part="Types"] [data-kind-group] > .api-sidebar-group .api-sidebar-text');
    expect(await x(kind)).toBeCloseTo((await x(partName('Types'))) + 14, 0);
    // The current page is a row of `aws_sqs` › `Constructs`: that part, the innermost around it, takes the heading
    // accent and the accented guide, and the package's `Modules` part around it takes neither.
    const ownPart = item.locator('.api-sidebar-part[data-part="Constructs"]');
    await expect(ownPart).toHaveAttribute('data-active-part', '');
    await expect(ownPart).toHaveAttribute('data-active-parent', '');
    await expect(page.locator('.api-sidebar-part[data-active-part]')).toHaveCount(1);
    await expect(page.locator('li[data-active-parent]')).toHaveCount(1);
    // Folded, the part keeps its heading accent, the one cue left; its rows are gone, so no guide is accented.
    const ownToggle = ownPart.locator('.api-sidebar-part-title > button');
    await ownToggle.click();
    await expect(ownToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(ownPart).toHaveAttribute('data-active-part', '');
    await expect(ownPart.locator('.api-sidebar-part-title')).toHaveCSS('color', 'rgb(0, 26, 153)');
    await expect(ownPart.locator('.api-sidebar-part-name')).toHaveCSS('text-decoration-line', 'underline');
    await expect(page.locator('li[data-active-parent]')).toHaveCount(0);
    await ownToggle.click();
    await expect(ownToggle).toHaveAttribute('aria-expanded', 'true');
    const lib = pkg(page, 'aws-cdk-lib');
    const modules = lib.locator(':scope > .api-sidebar-list > .api-sidebar-part[data-part="Modules"]');
    const moduleText = modules.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group .api-sidebar-text');
    expect(await x(moduleText)).toBeCloseTo((await x(modules.locator('.api-sidebar-part-name'))) + 14, 0);
    // A module row is a fold row in the quieter ink, its name at the module rows' 400.
    await page.mouse.move(0, 0);
    await expect(moduleText.first()).toHaveCSS('font-weight', '400');
    await expect(moduleText.first()).toHaveCSS('color', 'rgb(66, 70, 80)');
  });

  test('a package own rows load when their place comes into view', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    const lib = pkg(page, 'aws-cdk-lib');
    await scrollSidebarToTop(page);
    await expect(lib.getByRole('link', { name: 'Overview' }).first()).toHaveAttribute('href', /aws-cdk-lib-readme/);
    await expect(lib.locator(':scope > .api-sidebar-status')).toHaveCount(0);
    const parts = lib.locator(':scope > .api-sidebar-list > .api-sidebar-part > .api-sidebar-part-title .api-sidebar-part-name');
    await expect(parts).toHaveText([/^Modules/]);
    // The package's own constructs and types are the first module row, Core.
    const first = lib.locator('.api-sidebar-part[data-part="Modules"] > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group').first();
    await expect(first.locator('.api-sidebar-text')).toHaveText(/^Core/);
  });

  test('a focused module row stays in place when the package own rows land above it', async ({ page }) => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]{8}\.js$/, async (route) => {
      await hold;
      await route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    const lib = pkg(page, 'aws-cdk-lib');
    await scrollSidebarToTop(page);
    await expect(lib.locator(':scope > .api-sidebar-status')).toHaveText('Loading…');
    // A module row a few rows down. When the own rows land, the loading line goes and the Overview takes its place,
    // which is shorter, so the sidebar is scrolled a little first: the correction can then scroll back up.
    const first = lib.locator('.api-sidebar-part[data-part="Modules"] > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group').nth(4);
    await page.locator('.VPSidebar').evaluate((el) => (el.scrollTop = 40));
    await first.focus();
    // Focus may scroll the row into view; read its place once that has settled.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const before = (await first.boundingBox())!;
    release();
    await expect(lib.getByRole('link', { name: 'Overview' }).first()).toBeAttached();
    await expect(first).toBeFocused();
    const title = lib.locator('.api-sidebar-package-title');
    await expect
      .poll(async () => {
        const after = (await first.boundingBox())!;
        const t = (await title.boundingBox())!;
        const viewport = page.viewportSize()!;
        return Math.abs(after.y - before.y) <= 1 && after.y >= t.y + t.height - 0.5 && after.y + after.height <= viewport.height;
      })
      .toBe(true);
  });

  test('with the filter active, a focused row stays in place when the package own rows land above it', async ({
    page,
  }) => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]{8}\.js$/, async (route) => {
      await hold;
      await route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    // `stack` matches rows of the package's own types (`Stack`) and of many modules (`CfnStack`).
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('stack');
    const lib = pkg(page, 'aws-cdk-lib');
    await expect(lib.locator(':scope > .api-sidebar-status')).toHaveText('Loading…');
    const first = lib.locator('.api-sidebar-item[data-package-module] > .api-sidebar-group').first();
    await expect(first).toBeVisible();
    await page.locator('.VPSidebar').evaluate((el) => (el.scrollTop = 0));
    await first.focus();
    // Focus may scroll the row into view; read its place once that has settled.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const before = (await first.boundingBox())!;
    release();
    await expect(lib.getByRole('link', { name: 'Stack (L2 construct)', exact: true })).toBeAttached();
    await expect(first).toBeFocused();
    await expect.poll(async () => Math.abs((await first.boundingBox())!.y - before.y)).toBeLessThanOrEqual(1);
  });

  test('a failed package own chunk shows a retry that fetches it', async ({ page }) => {
    let fail = true;
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]{8}\.js$/, (route) =>
      fail ? route.abort() : route.continue(),
    );
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    await scrollSidebarToTop(page);
    const lib = pkg(page, 'aws-cdk-lib');
    const retry = lib.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    await expect(lib.locator(':scope > .api-sidebar-status')).toHaveAttribute('role', 'status');
    fail = false;
    await retry.click();
    // Focus goes to the heading's fold button, so Enter or Space folds the package from there.
    await expect(lib.locator('.api-sidebar-package-title > .api-sidebar-heading-toggle')).toBeFocused();
    await expect(lib.getByRole('link', { name: 'Overview' }).first()).toBeVisible();
    await expect(retry).toHaveCount(0);
    // The live line stays to say the list the reader asked for is here, while the heading's button holds focus.
    const status = lib.locator(':scope > .api-sidebar-status');
    await expect(status).toHaveText('List loaded.');
    await page.keyboard.press('Tab');
    await expect(status).toHaveCount(0);
  });

  test('an open module whose chunk failed shows a retry that fetches it', async ({ page }) => {
    let fail = true;
    let hold: Promise<void> | undefined;
    await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, async (route) => {
      if (hold) await hold;
      return fail ? route.abort() : route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    const sns = moduleRow(page, 'aws_sns');
    await sns.click();
    await expect(sns).toHaveAttribute('aria-expanded', 'true');
    const item = moduleItem(page, 'aws_sns');
    const status = item.locator(':scope > .api-sidebar-status');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toContainText('Could not load this list.');
    // Closing and reopening the row is a new attempt: the line starts at Loading again and focus stays on the row.
    let release!: () => void;
    hold = new Promise<void>((resolve) => (release = resolve));
    await sns.click();
    await sns.click();
    await expect(status).toHaveText('Loading…');
    await expect(sns).toBeFocused();
    release();
    hold = undefined;
    await expect(status).toContainText('Could not load this list.');
    await expect(sns).toBeFocused();
    const retry = item.getByRole('button', { name: 'Try again' });
    // The retry says which list it fetches.
    await expect(retry).toHaveAccessibleDescription(/^aws_sns, /);
    fail = false;
    await retry.click();
    await expect(item.getByRole('link', { name: 'Overview' })).toBeVisible();
    // The retry went with the failure line, so focus went to the row's own button, and the line says the list is here.
    await expect(sns).toBeFocused();
    await expect(status).toHaveText('List loaded.');
    await page.keyboard.press('Tab');
    await expect(status).toHaveCount(0);
  });

  test('with the filter active, a module row whose chunk failed says so and offers a retry', async ({ page }) => {
    let fail = true;
    await refuseCombinedChunks(page);
    await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, (route) => (fail ? route.abort() : route.continue()));
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('sns');
    // Its rows are not here, so the row shows no count yet.
    const item = pkg(page, 'aws-cdk-lib')
      .locator('.api-sidebar-item[data-package-module]')
      .filter({ has: page.getByRole('button', { name: /^aws_sns\b/ }) });
    const line = item.locator(':scope > .api-sidebar-row-status');
    await expect(line).toContainText('Could not load this list.');
    const retry = item.getByRole('button', { name: 'Try again' });
    await expect(retry).toHaveAccessibleDescription(/^aws_sns\b/);
    fail = false;
    // Pressed from the keyboard: the other modules' rows are still landing above it, and a row that lands between the
    // pointer's aim and its click moves the list, so the click opens another row's link.
    await retry.press('Enter');
    await expect(item.getByRole('link', { name: 'Topic (L2 construct)' })).toBeVisible();
    await expect(line).toHaveCount(0);
  });

  // The quiet ink of a loading or failure line, by mode.
  const QUIET_INK = { light: 'rgb(66, 70, 80)', dark: 'rgb(164, 164, 173)' } as const;
  const MODES = [
    ['light', {}],
    ['dark', { 'vitepress-theme-appearance': 'dark' }],
  ] as const;

  // Holds a chunk's request until the test releases it, then refuses it, so a line is measured loading and then failed.
  const holdChunk = async (page: Page, chunk: RegExp) => {
    const waiting: Array<() => void> = [];
    await page.route(chunk, async (route) => {
      await new Promise<void>((resolve) => waiting.push(resolve));
      return route.abort();
    });
    return async () => {
      await expect.poll(() => waiting.length).toBeGreaterThan(0);
      for (const resolve of waiting.splice(0)) resolve();
    };
  };

  // A module row of the filtered list: its name has no count until its rows are here.
  const filteredModule = (page: Page, name: string) =>
    pkg(page, 'aws-cdk-lib')
      .locator('.api-sidebar-item[data-package-module]')
      .filter({ has: page.getByRole('button', { name: new RegExp(`^${name}\\b`) }) });

  // What a loading or failure line shares in the three places: its text starts at `anchor`'s text, it is in the quiet
  // ink, and its retry's ring (outline offset 0) stays clear of the period before it. The drawer slides in, so the
  // measurements are polled until both ends are taken at rest.
  // Both edges are read in one evaluation, so a re-render between two reads cannot skew the difference.
  const startGap = async (line: ReturnType<Page['locator']>, anchor: ReturnType<Page['locator']>) => {
    const target = await anchor.elementHandle();
    return line.evaluate((el, other) => {
      const left = (node: Element) => {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        let text = walker.nextNode();
        while (text && !text.textContent!.trim()) text = walker.nextNode();
        const range = document.createRange();
        range.selectNodeContents(text ?? node);
        return range.getBoundingClientRect().left;
      };
      return Math.abs(left(el) - left(other as Element));
    }, target);
  };
  const expectStart = async (line: ReturnType<Page['locator']>, anchor: ReturnType<Page['locator']>) =>
    expect.poll(() => startGap(line, anchor), { timeout: 15_000 }).toBeLessThanOrEqual(0.5);
  const expectLoading = async (line: ReturnType<Page['locator']>, anchor: ReturnType<Page['locator']>, mode: 'light' | 'dark') => {
    await expect(line).toHaveText('Loading…');
    await expectStart(line, anchor);
    await expect(line).toHaveCSS('color', QUIET_INK[mode]);
  };
  const expectFailed = async (
    page: Page,
    line: ReturnType<Page['locator']>,
    anchor: ReturnType<Page['locator']>,
    mode: 'light' | 'dark',
  ) => {
    await expect(line).toContainText('Could not load this list.');
    await expectStart(line, anchor);
    await expect(line).toHaveCSS('color', QUIET_INK[mode]);
    const retry = line.getByRole('button', { name: 'Try again' });
    // A key press switches to keyboard modality, so `:focus-visible` matches the focused retry.
    await page.keyboard.press('Shift');
    await retry.focus();
    await expect(retry).toBeFocused();
    await expect(retry).toHaveCSS('outline-style', 'solid');
    await expect(retry).toHaveCSS('outline-offset', '0px');
    await expect.poll(async () => (await ringLeft(retry)) - (await textRight(line))).toBeGreaterThan(0);
  };

  for (const [mode, stored] of MODES) {
    test(`a package's own rows line starts under the package name, in the quiet ink, with the retry ring clear of the period in ${mode} mode`, async ({
      page,
    }) => {
      const settle = await holdChunk(page, /\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]{8}\.js$/);
      await open(page, { ...stored, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
      await scrollSidebarToTop(page);
      if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
      const lib = pkg(page, 'aws-cdk-lib');
      const line = lib.locator(':scope > .api-sidebar-status');
      const name = lib.locator('.api-sidebar-package-name');
      await expectLoading(line, name, mode);
      await expect(line).toHaveCSS('padding-top', '6px');
      await expect(line).toHaveCSS('padding-bottom', '6px');
      await settle();
      await expectFailed(page, line, name, mode);
      await expect(line).toHaveCSS('padding-top', '6px');
    });

    test(`an open module row line starts under the row label, in the quiet ink, with the retry ring clear of the period in ${mode} mode`, async ({
      page,
    }) => {
      const settle = await holdChunk(page, /\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/);
      await open(page, { ...stored, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
      if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
      const sns = moduleRow(page, 'aws_sns');
      await sns.click();
      const item = moduleItem(page, 'aws_sns');
      const line = item.locator(':scope > .api-sidebar-status');
      const label = sns.locator('.api-sidebar-text');
      await expectLoading(line, label, mode);
      await expect(line).toHaveCSS('padding-top', '6px');
      await expect(line).toHaveCSS('padding-bottom', '6px');
      await settle();
      await expectFailed(page, line, label, mode);
    });

    test(`a fold row line keeps its start under the row label, takes the quiet ink, and the retry ring is clear of the period in ${mode} mode`, async ({
      page,
    }) => {
      // The filter's own fetch is refused; the retry's fetch is held, then refused, so the line is measured failed,
      // loading and failed again.
      let requests = 0;
      const held: Array<() => void> = [];
      await refuseCombinedChunks(page);
      await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, async (route) => {
        requests += 1;
        if (requests > 1) await new Promise<void>((resolve) => held.push(resolve));
        return route.abort();
      });
      await open(page, { ...stored, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
      if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
      await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('sns');
      const item = filteredModule(page, 'aws_sns');
      const line = item.locator(':scope > .api-sidebar-row-status');
      const label = item.getByRole('button', { name: /^aws_sns\b/ }).locator('.api-sidebar-text');
      await expectFailed(page, line, label, mode);
      await expect(line).toHaveCSS('padding-top', '4px');
      await line.getByRole('button', { name: 'Try again' }).click();
      await expectLoading(line, label, mode);
      await expect(line).toHaveCSS('padding-top', '4px');
      await expect.poll(() => held.length).toBeGreaterThan(0);
      for (const release of held.splice(0)) release();
      await expectFailed(page, line, label, mode);
    });
  }

  test('with the preview off, a fold row retry keeps the sidebar own ring offset', async ({ page }) => {
    await refuseCombinedChunks(page);
    await page.route(/\/api-sidebar\/chunks\/sns\./, (route) => route.abort());
    await open(page);
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('SNS');
    const sns = page.getByRole('button', { name: 'SNS', exact: true });
    const item = page.locator('.api-sidebar-nav li.api-sidebar-item').filter({ has: sns }).last();
    const retry = item.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    await page.keyboard.press('Shift');
    await retry.focus();
    await expect(retry).toBeFocused();
    await expect(retry).toHaveCSS('outline-style', 'solid');
    await expect(retry).toHaveCSS('outline-offset', '2px');
  });

  test.describe('in the drawer on a phone', () => {
    test.use({ viewport: { width: 375, height: 760 } });

    for (const [mode, stored] of MODES) {
      test(`the package rows, open module and fold row lines keep their start, quiet ink and retry ring in ${mode} mode`, async ({
        page,
      }) => {
        await refuseCombinedChunks(page);
        await page.route(/\/api-sidebar\/chunks\/(aws-cdk-lib|sns)\.[0-9a-f]{8}\.js$/, (route) => route.abort());
        await open(page, { ...stored, [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
        await page.locator('.VPLocalNav button.menu').click();
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        // A package's own rows.
        const lib = pkg(page, 'aws-cdk-lib');
        const own = lib.locator(':scope > .api-sidebar-status');
        await scrollSidebarToTop(page);
        await expectFailed(page, own, lib.locator('.api-sidebar-package-name'), mode);
        await expect(own).toHaveCSS('padding-top', '12px');
        await expect(own).toHaveCSS('padding-bottom', '12px');
        // An open module row.
        const sns = moduleRow(page, 'aws_sns');
        await sns.click();
        const openLine = moduleItem(page, 'aws_sns').locator(':scope > .api-sidebar-status');
        await expectFailed(page, openLine, sns.locator('.api-sidebar-text'), mode);
        await expect(openLine).toHaveCSS('padding-top', '12px');
        await expect(openLine).toHaveCSS('padding-bottom', '12px');
        // A fold row of the filtered list.
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('sns');
        const foldItem = filteredModule(page, 'aws_sns');
        const fold = foldItem.locator(':scope > .api-sidebar-row-status');
        await expectFailed(page, fold, foldItem.getByRole('button', { name: /^aws_sns\b/ }).locator('.api-sidebar-text'), mode);
        await expect(fold).toHaveCSS('padding-top', '12px');
      });
    }
  });

  test('the package heading stays pinned while its package scrolls, and an open module row pins under it', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    const sqs = moduleRow(page, 'aws_sqs');
    await expect(sqs).toHaveAttribute('aria-expanded', 'true');
    const sidebar = page.locator('.VPSidebar');
    // Scroll so the aws_sqs rows pass under the header block.
    await sqs.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await sidebar.evaluate((el) => (el.scrollTop += 120));
    const title = pkg(page, 'aws-cdk-lib').locator('.api-sidebar-package-title');
    await expect
      .poll(async () => {
        const header = (await page.locator('.sidebar-header').boundingBox())!;
        const t = (await title.boundingBox())!;
        const m = (await sqs.boundingBox())!;
        return [Math.round(t.y - (header.y + header.height)), Math.round(m.y - (t.y + t.height))];
      })
      .toEqual([0, 0]);
    // A closed module row does not pin.
    await expect(moduleRow(page, 'aws_sns')).toHaveCSS('position', 'static');
    // Collapsing the pinned module row brings it back right under the pinned package heading, not behind it. Click
    // where the row is painted: `locator.click()` would first scroll it out of the pinned band, as the band's
    // scroll padding covers it, and a reader's click does not scroll.
    const pinned = (await sqs.boundingBox())!;
    await page.mouse.click(pinned.x + pinned.width / 2, pinned.y + pinned.height / 2);
    await expect(sqs).toHaveAttribute('aria-expanded', 'false');
    await expect
      .poll(async () => {
        const row = (await sqs.boundingBox())!;
        const head = (await title.boundingBox())!;
        return Math.abs(Math.round(row.y - (head.y + head.height)));
      })
      .toBe(0);
    // At the end of an open module its row slides up through the package heading's band; the heading stays on top.
    await sqs.click();
    await expect(sqs).toHaveAttribute('aria-expanded', 'true');
    const sqsItem = moduleItem(page, 'aws_sqs');
    await sqsItem.evaluate((li) => {
      const scroller = li.closest('.VPSidebar') as HTMLElement;
      const heading = li.closest('.api-sidebar-package')!.querySelector('.api-sidebar-package-title')!;
      // Put the module's end 10px under the heading's bottom edge, so its row overlaps the heading's band.
      scroller.scrollTop += li.getBoundingClientRect().bottom - heading.getBoundingClientRect().bottom - 10;
    });
    await expect
      .poll(() =>
        title.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + 20, box.top + box.height / 2);
          return !!hit && el.contains(hit);
        }),
      )
      .toBe(true);
    // At the end of the package the next heading pushes it out of the way.
    await pkg(page, 'constructs').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const next = pkg(page, 'constructs').locator('.api-sidebar-package-title');
    await expect.poll(async () => (await title.boundingBox())!.y + (await title.boundingBox())!.height).toBeLessThanOrEqual(
      (await next.boundingBox())!.y + 0.5,
    );
  });

  test('Locate current page opens the module and selects the row; on a page no row lists it stays live and does nothing', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    const row = list(page).getByRole('link', { name: 'Queue (L2 construct)' });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    await moduleRow(page, 'aws_sqs').click();
    await expect(row).toBeHidden();
    await locate(page).click();
    await expect(moduleRow(page, 'aws_sqs')).toHaveAttribute('aria-expanded', 'true');
    await expect(row).toBeVisible();
    await expect(row).toBeFocused();
    // A page in a kind group: the route change opens the module and the kind group.
    await page.goto(QUEUE_PROPS_PAGE);
    await dismissConsent(page);
    const props = list(page).getByRole('link', { name: 'QueueProps', exact: true });
    await expect(props).toHaveAttribute('aria-current', 'page');
    // A page of a package's own types opens the kind group only.
    await page.goto(EXPERIMENTAL_TYPE_PAGE);
    await dismissConsent(page);
    await expect(list(page).locator('.api-sidebar-link.active')).toHaveCount(1);
    // A page no row lists (an overview page no sidebar names): the control is live, with no tooltip, and Locate has
    // no row to select, so it leaves the view and the list alone.
    await page.goto(CONSTRUCT_LIBRARY_PAGE);
    await dismissConsent(page);
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
    await expect(locate(page)).not.toHaveAttribute('aria-describedby');
    await expect(tooltips(page)).toHaveCount(0);
    await locate(page).click();
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(list(page).locator('.api-sidebar-link.active')).toHaveCount(0);
    await page.waitForTimeout(400);
    await expect(page.locator('.explorer-rail-live')).toBeEmpty();
    await page.goto(QUEUE_PAGE);
    await dismissConsent(page);
    await expect(locate(page)).not.toHaveAttribute('aria-disabled');
  });

  test('the filter keeps the packages with matches, each module open and flat, counting the matches', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('queuepolicy');
    const sqs = moduleRow(page, 'aws_sqs');
    await expect(sqs).toHaveAttribute('aria-expanded', 'true');
    const item = moduleItem(page, 'aws_sqs');
    await expect(item.locator('.api-sidebar-part')).toHaveCount(0);
    const links = item.locator('.api-sidebar-link');
    const shown = await links.count();
    expect(shown).toBeGreaterThan(0);
    await expect(sqs).toHaveAccessibleName(`aws_sqs, ${shown} ${shown === 1 ? 'match' : 'matches'}`);
    for (const name of await links.locator('.api-sidebar-name').allTextContents()) expect(name.toLowerCase()).toContain('queuepolicy');
    // The heading counts its matches.
    await expect.poll(async () => countOf(pkg(page, 'aws-cdk-lib').locator('.api-sidebar-package-title'))).toBeGreaterThanOrEqual(shown);
    // An Overview row never matches, even when its name is the word; the count equals the rows listed.
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('sqs overview');
    await expect(list(page).getByRole('link', { name: 'Overview', exact: true })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('sqs');
    await expect(sqs).toHaveAccessibleName(`aws_sqs, ${await links.count()} ${(await links.count()) === 1 ? 'match' : 'matches'}`);
    // A package name keeps every row of the package.
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('aws-codestar-alpha');
    const codestar = pkg(page, '@aws-cdk/aws-codestar-alpha');
    await expect(codestar).toBeVisible();
    await expect(list(page).locator('.api-sidebar-package')).toHaveCount(1);
    // Every row of the package, flat, rows that do not contain the term included.
    await expect(codestar.getByRole('link', { name: 'GitHubRepository (L2 construct), preview' })).toBeVisible();
    await expect(codestar.getByRole('link', { name: 'IGitHubRepository, preview', exact: true })).toBeVisible();
    // Clearing the filter brings the list back.
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('');
    await expect(pkg(page, 'aws-cdk-lib')).toBeVisible();
  });

  test('a filtered package heading shows no count until all its rows are here, then the rows it lists', async ({
    page,
  }) => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    // The CodeStar chunk holds the alpha package's own rows; keep it in flight while the filter runs.
    await refuseCombinedChunks(page);
    await page.route(/\/api-sidebar\/chunks\/codestar\.[0-9a-f]{8}\.js$/, async (route) => {
      await hold;
      await route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('aws-codestar-alpha');
    const codestar = pkg(page, '@aws-cdk/aws-codestar-alpha');
    const title = codestar.locator('.api-sidebar-package-title');
    await expect(title).toBeVisible();
    await expect(codestar.locator(':scope > .api-sidebar-status')).toHaveText('Loading…');
    await expect(title.locator('.api-sidebar-count')).toHaveCount(0);
    await expect(title.locator('.api-sidebar-package-name')).toHaveText('@aws-cdk/aws-codestar-alpha');
    release();
    await expect(codestar.getByRole('link', { name: 'GitHubRepository (L2 construct), preview' })).toBeVisible();
    const listed = await codestar.locator('.api-sidebar-link').count();
    await expect(title.locator('.api-sidebar-count')).toHaveText(new RegExp(`^${listed}\\b`));
    await expect(list(page).getByRole('list', { name: `@aws-cdk/aws-codestar-alpha, ${listed} matches` })).toBeVisible();
  });

  test('a package heading whose rows come from the file while its Try again has focus moves focus to the heading', async ({
    page,
  }) => {
    // The heading's own fetch of the aws-cdk-lib chunk fails once its loading line is in view, so it offers Try again.
    // A filter then asks for the file with every chunk, which is held, and is cleared. The file brings the rows and
    // the button goes. The failure comes first because the line fetches only while no filter is active.
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    let fileRequests = 0;
    await page.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, async (route) => {
      fileRequests += 1;
      await hold;
      await route.continue();
    });
    await page.route(/\/api-sidebar\/chunks\/aws-cdk-lib\.[0-9a-f]{8}\.js$/, (route) => route.abort());
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    await scrollSidebarToTop(page);
    const lib = pkg(page, 'aws-cdk-lib');
    const retry = lib.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    const filterBox = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filterBox.fill('sns');
    await expect.poll(() => fileRequests).toBe(1);
    await filterBox.fill('');
    await expect(retry).toBeVisible();
    await retry.focus();
    release();
    await expect(lib.getByRole('link', { name: 'Overview' }).first()).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(lib.locator('.api-sidebar-package-title > .api-sidebar-heading-toggle')).toBeFocused();
  });

  test('an open module row whose rows come from the file while its Try again has focus moves focus to the row', async ({
    page,
  }) => {
    // As for the heading above: a held filter asks for the file, the filter is cleared, and the row's own fetch fails.
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    let fileRequests = 0;
    await page.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, async (route) => {
      fileRequests += 1;
      await hold;
      await route.continue();
    });
    await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, (route) => route.abort());
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    const filterBox = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
    await filterBox.fill('sns');
    await expect.poll(() => fileRequests).toBe(1);
    await filterBox.fill('');
    const sns = moduleRow(page, 'aws_sns');
    await sns.click();
    const item = moduleItem(page, 'aws_sns');
    const retry = item.locator(':scope > .api-sidebar-status').getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    await retry.focus();
    release();
    await expect(item.getByRole('link', { name: 'Topic (L2 construct)' })).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(sns).toBeFocused();
  });

  test('the stored Packages view survives a reload', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await rail(page).getByRole('button', { name: 'Packages' }).click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-explorer-view', 'packages');
    await expect(rail(page).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(list(page)).toBeVisible();
  });
});

test.describe('explorer preview Packages view on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('picking Packages switches the drawer list, the name row reads Packages, and rows are 32px drawer rows', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await page.locator('.VPLocalNav button.menu').click();
    await expect(rail(page).getByRole('button')).toHaveText(['Favorites', 'Services', 'Framework', 'Packages', 'Related', 'Locate current page', 'Close Explorer']);
    await rail(page).getByRole('button', { name: 'Packages' }).click();
    await expect(page.locator('.VPSidebar')).toHaveClass(/\bopen\b/);
    await expect(page.locator('.explorer-view-name')).toHaveText('Packages');
    const list = page.getByRole('navigation', { name: 'Packages', exact: true });
    const sqs = list.locator('.api-sidebar-package[data-package="aws-cdk-lib"]').getByRole('button', { name: /^aws_sqs, / });
    await expect(sqs).toHaveAttribute('aria-expanded', 'true');
    expect((await sqs.boundingBox())!.height).toBeGreaterThanOrEqual(32);
    const queue = list.getByRole('link', { name: 'Queue (L2 construct)' });
    await queue.scrollIntoViewIfNeeded();
    expect((await queue.boundingBox())!.height).toBeGreaterThanOrEqual(32);
    await expect(queue).toHaveAttribute('aria-current', 'page');
    // The package heading's fold button is a 32px drawer row; the heading adds no padding around it.
    const title = list.locator('.api-sidebar-package-title').first();
    expect((await title.boundingBox())!.height).toBe(32);
  });

  test('an open module row failure line holds the retry touch area inside it', async ({ page }) => {
    await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, (route) => route.abort());
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    await page.locator('.VPLocalNav button.menu').click();
    const list = page.getByRole('navigation', { name: 'Packages', exact: true });
    const item = list
      .locator('.api-sidebar-package[data-package="aws-cdk-lib"] .api-sidebar-item[data-package-module]')
      .filter({ has: page.getByRole('button', { name: /^aws_sns, / }) });
    await item.getByRole('button', { name: /^aws_sns, / }).click();
    const line = item.locator(':scope > .api-sidebar-status');
    await expect(line).toContainText('Could not load this list.');
    const retry = line.getByRole('button', { name: 'Try again' });
    await retry.scrollIntoViewIfNeeded();
    // The retry's overlay reaches 12px above and below the button; the line's own box covers it.
    const [lineBox, retryBox] = [(await line.boundingBox())!, (await retry.boundingBox())!];
    expect(retryBox.y - 12).toBeGreaterThanOrEqual(lineBox.y - 0.5);
    expect(retryBox.y + retryBox.height + 12).toBeLessThanOrEqual(lineBox.y + lineBox.height + 0.5);
  });
});

test.describe('explorer rail on a short viewport', () => {
  // Five 40px buttons, the divider under Favorites, and under a separator Locate current page and one more button (the
  // collapse toggle from 960px, Close Explorer in the drawer) need 350px, and 342px below 400px of height, where the
  // divider keeps 4px above and below. The desktop rail has a 64px nav bar above it and fits down to 414px of viewport
  // height; the drawer's, with no nav bar, fits down to 342px. Each scrolls below that. The five views fit at 320x256
  // (a 1280x1024 screen at 400% zoom) and at 384x237; 160px of height clips Related.
  const showRail = async (page: Page, width: number) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    if (width < 960) {
      await page.locator('.VPLocalNav button.menu').click();
      // The drawer slides in with a transform, which carries the fixed rail with it until the slide ends.
      await expect.poll(async () => (await page.locator('.VPSidebar').boundingBox())!.x).toBe(0);
    }
    await expect(rail(page)).toBeVisible();
  };

  for (const viewport of [
    { width: 320, height: 256 },
    { width: 1280, height: 358 },
    { width: 384, height: 237 },
  ]) {
    test(`at ${viewport.width}x${viewport.height} all five view buttons fit in the rail scrolled to its top`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await showRail(page, viewport.width);
      // Opening the drawer focused Close Explorer at the bottom; start from the top.
      await rail(page).evaluate((el) => (el.scrollTop = 0));
      // The bottom group's button comes after the views and may sit below the fold.
      const buttons = rail(page).locator('.explorer-rail-button[data-view]');
      await expect(buttons).toHaveCount(5);
      for (const button of await buttons.all()) {
        const box = (await button.boundingBox())!;
        // A button is 40px with a 44px hit area, in the drawer as on desktop.
        const reach = await button.evaluate((el) => -2 * Number.parseFloat(getComputedStyle(el, '::after').top) || 0);
        expect(box.height + reach).toBeGreaterThanOrEqual(44);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      }
    });
  }

  for (const viewport of [
    { width: 320, height: 256 },
    { width: 384, height: 216 },
  ]) {
    test(`at ${viewport.width}x${viewport.height} the drawer rail needs 342px and scrolls to Close Explorer`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await showRail(page, viewport.width);
      expect(await rail(page).evaluate((el) => ({ needs: el.scrollHeight, has: el.clientHeight }))).toEqual({
        needs: 342,
        has: viewport.height,
      });
      const last = closeButton(page);
      await last.focus();
      await expect
        .poll(async () => {
          const box = (await last.boundingBox())!;
          return box.y >= 0 && box.y + box.height <= viewport.height;
        })
        .toBe(true);
    });
  }

  // The drawer's rail runs the whole height of the window, without the nav bar above it.
  test('at 375x342 the drawer rail with Close Explorer fits without scrolling, and at 375x341 it scrolls', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 342 });
    await showRail(page, 375);
    expect(await rail(page).evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    await page.setViewportSize({ width: 375, height: 341 });
    expect(await rail(page).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  });

  test('at 1280x414 the desktop rail with the collapse toggle fits without scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 414 });
    await showRail(page, 1280);
    await expect(toggle(page)).toHaveCSS('height', '40px');
    expect(await rail(page).evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  });

  test('at 1280x413 the desktop rail with the collapse toggle scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 413 });
    await showRail(page, 1280);
    expect(await rail(page).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  });

  test('on a viewport shorter still the rail scrolls by wheel and by focus, with no scrollbar taking width', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 160 });
    await showRail(page, 320);
    const last = rail(page).getByRole('button', { name: 'Related' });
    const inView = async () => {
      const box = (await last.boundingBox())!;
      return box.y >= 0 && box.y + box.height <= 160;
    };
    // Opening the drawer focused Close Explorer at the bottom; start from the top.
    await rail(page).evaluate((el) => (el.scrollTop = 0));
    expect(await inView()).toBe(false);
    // A pointer user: the wheel over the rail scrolls it.
    const railBox = (await rail(page).boundingBox())!;
    await page.mouse.move(railBox.x + railBox.width / 2, railBox.y + 40);
    await page.mouse.wheel(0, 200);
    await expect.poll(inView).toBe(true);
    // A keyboard user: focus brings a button into view.
    await rail(page).evaluate((el) => (el.scrollTop = 0));
    await last.focus();
    await expect.poll(inView).toBe(true);
    // The column keeps its width: no scrollbar takes space from the buttons.
    const widths = await rail(page).evaluate((el) => ({ client: el.clientWidth, offset: el.offsetWidth }));
    expect(widths.offset - widths.client).toBeLessThanOrEqual(1);
    await expect(rail(page)).toHaveCSS('scrollbar-width', 'none');
  });

  test('in forced colors, where the gradient cue is gone, the rail shows its scrollbar', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 320, height: 160 });
    await showRail(page, 320);
    await expect(rail(page)).toHaveCSS('scrollbar-width', 'auto');
    expect(await rail(page).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    // The scrollbar takes no room from the buttons: every button, and the selected one's marker in the left padding,
    // stays inside the rail's content width.
    const fit = await rail(page).evaluate((el) => {
      const box = el.getBoundingClientRect();
      const inner = { left: box.left + el.clientLeft, right: box.left + el.clientLeft + el.clientWidth };
      return [...el.querySelectorAll<HTMLElement>('.explorer-rail-button[data-view]')].map((button) => {
        const b = button.getBoundingClientRect();
        const marker = button.classList.contains('selected')
          ? b.left + Number.parseFloat(getComputedStyle(button, '::before').left)
          : b.left;
        return marker >= inner.left - 0.5 && b.right <= inner.right + 0.5 && b.width === 40;
      });
    });
    expect(fit).toEqual([true, true, true, true, true]);
  });

  // With no scrollbar, the edge shadow is the cue that more buttons sit off-screen; its strongest edge, blended over
  // the rail's surface, must stand out in both modes.
  for (const [mode, stored] of [
    ['light', {}],
    ['dark', { 'vitepress-theme-appearance': 'dark' }],
  ] as const) {
    test(`in ${mode} mode the rail's edge cue is at least 3:1 against its surface`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 160 });
      await page.addInitScript((entries) => {
        for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
      }, stored as Record<string, string>);
      await showRail(page, 320);
      const contrast = await rail(page).evaluate((el) => {
        const style = getComputedStyle(el);
        const parse = (text: string) => text.match(/[\d.]+/g)!.map(Number);
        const [r, g, b] = parse(style.backgroundColor);
        const shadows = [...style.backgroundImage.matchAll(/radial-gradient\([^)]*?(rgba\([^)]*\))/g)].map((m) => m[1]);
        const [sr, sg, sb, sa] = parse(shadows[0]);
        const mix = [sr * sa + r * (1 - sa), sg * sa + g * (1 - sa), sb * sa + b * (1 - sa)];
        const lum = (c: number[]) =>
          c
            .map((v) => v / 255)
            .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
            .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        const [hi, lo] = [lum(mix), lum([r, g, b])].sort((a, b2) => b2 - a);
        return { shadows: shadows.length, ratio: (hi + 0.05) / (lo + 0.05) };
      });
      expect(contrast.shadows).toBe(2);
      expect(contrast.ratio).toBeGreaterThanOrEqual(3);
    });
  }
});

test.describe('explorer preview Packages view on a short viewport', () => {
  // The pinned band is the header block, the package heading and an open module row; on a short viewport it must
  // still leave room for the rows under it.
  for (const viewport of [
    { width: 320, height: 256 },
    { width: 1280, height: 320 },
  ]) {
    test(`at ${viewport.width}x${viewport.height} only the package heading pins and a focused row stays in view`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
      if (viewport.width < 960) await page.locator('.VPLocalNav button.menu').click();
      const list = page.getByRole('navigation', { name: 'Packages', exact: true });
      const lib = list.locator('.api-sidebar-package[data-package="aws-cdk-lib"]');
      const sqs = lib.getByRole('button', { name: /^aws_sqs, / });
      await expect(sqs).toHaveAttribute('aria-expanded', 'true');
      // An open module row does not pin here: three pinned layers would leave too little room.
      await expect(sqs).toHaveCSS('position', 'static');
      await sqs.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.locator('.VPSidebar').evaluate((el) => (el.scrollTop += 200));
      const title = lib.locator('.api-sidebar-package-title');
      const header = page.locator('.sidebar-header');
      await expect
        .poll(async () => {
          const t = (await title.boundingBox())!;
          const h = (await header.boundingBox())!;
          return Math.round(t.y - (h.y + h.height));
        })
        .toBe(0);
      const band = (await title.boundingBox())!;
      // At least one 32px row fits under the pinned band.
      expect(viewport.height - (band.y + band.height)).toBeGreaterThanOrEqual(32);
      // A row focused by keyboard lands fully below the band.
      const row = lib.getByRole('link', { name: 'CfnQueue (L1 construct)' });
      await row.focus();
      const belowBand = async (link: typeof row) => {
        const r = (await link.boundingBox())!;
        const t = (await title.boundingBox())!;
        return r.y >= t.y + t.height - 0.5 && r.y + r.height <= viewport.height + 0.5;
      };
      await expect.poll(() => belowBand(row)).toBe(true);
      // Locate brings the page's row back below the package heading alone, the only band that pins here, and the
      // scroll padding it sets counts that heading and the header, not the unpinned module row.
      await page.locator('.VPSidebar').evaluate((el) => (el.scrollTop = 0));
      await page.locator('.ExplorerRail .explorer-rail-locate').click();
      const queue = lib.getByRole('link', { name: 'Queue (L2 construct)' });
      await expect(queue).toBeFocused();
      await expect.poll(() => belowBand(queue)).toBe(true);
      const padding = await page.locator('.VPSidebar').evaluate((el) => Number.parseFloat(el.style.scrollPaddingTop));
      const headerBox = (await header.boundingBox())!;
      const sidebarTop = (await page.locator('.VPSidebar').boundingBox())!.y;
      const titleHeight = (await title.boundingBox())!.height;
      expect(padding).toBeLessThanOrEqual(headerBox.y + headerBox.height - sidebarTop + titleHeight + 1);
    });
  }
});

// Package and module ids are names the reader scans and picks, so the lists set them in the sans stack. The code
// font is left for code.
test.describe('explorer preview typefaces', () => {
  // Every kind of element under the sidebar that draws text in a code font: in a text node of its own, or in the
  // generated content of its `::before` or `::after` (the level glyph and the row tags are drawn that way).
  const codeFontText = (page: Page) =>
    page.locator('.VPSidebar').evaluate((sidebar, pattern) => {
      const code = new RegExp(pattern, 'i');
      const found = new Set<string>();
      for (const el of sidebar.querySelectorAll<HTMLElement>('*')) {
        const name = `${el.tagName.toLowerCase()}.${el.className}`;
        const ownText = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
        if (ownText && code.test(getComputedStyle(el).fontFamily)) found.add(name);
        for (const pseudo of ['::before', '::after']) {
          const style = getComputedStyle(el, pseudo);
          const drawsText = !['none', 'normal', '""'].includes(style.content);
          if (drawsText && code.test(style.fontFamily)) found.add(`${name}${pseudo}`);
        }
      }
      return [...found];
    }, CODE_FONT.source);

  const filter = (page: Page) => page.locator('.VPSidebar .nav-filter-input');

  test('the Services view sets no text in a code font, with or without a filter', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    const list = page.getByRole('navigation', { name: 'Services', exact: true });
    // S3 lists its other modules by id.
    await list.getByRole('button', { name: /^S3, / }).click();
    await expect(list.locator('.api-sidebar-module').first()).toBeVisible();
    expect(await codeFontText(page)).toEqual([]);

    await filter(page).fill('bucket');
    await expect(page.locator('.VPSidebar .nav-filter-best')).toBeVisible();
    await expect(list.locator('.api-sidebar-mark').first()).toBeVisible();
    expect(await codeFontText(page)).toEqual([]);
  });

  test('the Framework view sets no text in a code font, with or without a filter', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework' });
    const list = page.getByRole('navigation', { name: 'Framework', exact: true });
    await expect(list.locator('.api-sidebar-library-id').first()).toBeVisible();
    await expect(list.locator('.api-sidebar-subtext').first()).toBeVisible();
    expect(await codeFontText(page)).toEqual([]);

    await filter(page).fill('stack');
    await expect(page.locator('.VPSidebar .nav-filter-best')).toBeVisible();
    await expect(list.locator('.api-sidebar-mark').first()).toBeVisible();
    expect(await codeFontText(page)).toEqual([]);
  });

  test('the Packages view sets no text in a code font, with or without a filter', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
    const list = page.getByRole('navigation', { name: 'Packages', exact: true });
    await expect(list.locator('.api-sidebar-package-title').first()).toBeVisible();
    await expect(list.locator('.api-sidebar-item[data-package-module]').first()).toBeVisible();
    expect(await codeFontText(page)).toEqual([]);

    await filter(page).fill('queue');
    await expect(page.locator('.VPSidebar .nav-filter-best')).toBeVisible();
    await expect(list.locator('.api-sidebar-mark').first()).toBeVisible();
    expect(await codeFontText(page)).toEqual([]);
  });

  // The key cap in the undo toast keeps the code font, so the toast is shown and that one element is let through.
  test('the Favorites view sets no text in a code font but the undo toast key', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'favorites' }, true);
    const section = page.locator('.favorites-section');
    await expect(section.locator('.favorites-link').first()).toBeVisible();
    expect(await codeFontText(page)).toEqual([]);

    await section.getByRole('button', { name: /^Remove / }).first().click();
    await expect(page.locator('.VPSidebar .favorites-toast-key')).toBeVisible();
    expect(await fontOf(page.locator('.VPSidebar .favorites-toast-key'))).toMatch(CODE_FONT);
    const found = await codeFontText(page);
    // The key is the one element known to be in the code font, so the scan has to report it.
    expect(found.some((entry) => entry.startsWith('kbd.favorites-toast-key'))).toBe(true);
    expect(found.filter((entry) => !entry.startsWith('kbd.favorites-toast-key'))).toEqual([]);
  });

  test('the filter hint names its best match in sans with the preview on and in the code font with it off', async ({
    page,
  }) => {
    await open(page, { [PREVIEW_KEY]: 'on' });
    await filter(page).fill('bucket');
    const best = page.locator('.VPSidebar .nav-filter-best');
    await expect(best).toBeVisible();
    expect(await fontOf(best)).toMatch(SANS);
    await expect(best).toHaveCSS('font-size', '12px');
    // The Enter key cap beside it follows the hint's own family.
    expect(await fontOf(page.locator('.VPSidebar .nav-filter-key'))).toMatch(SANS);

    const off = await page.context().newPage();
    await open(off, { [PREVIEW_KEY]: 'off' });
    await filter(off).fill('bucket');
    const offBest = off.locator('.VPSidebar .nav-filter-best');
    await expect(offBest).toBeVisible();
    expect(await fontOf(offBest)).toMatch(CODE_FONT);
    await expect(offBest).toHaveCSS('font-size', '12px');
  });
});
