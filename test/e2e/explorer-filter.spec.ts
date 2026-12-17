import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEPRECATED_TYPE_PAGE, EXPERIMENTAL_TYPE_PAGE, glyphIcon, QUEUE_PAGE, QUEUE_PROPS_PAGE, refuseCombinedChunks } from './fixture.js';

// The Explorer's Filter settings: the button beside the filter box, its menu and sheet, and what the settings do to
// the Services, Framework and Packages lists.
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const SETTINGS_KEY = 'cdk-docs-explorer-filter-settings';

// Resolve a theme token through a probe, so color assertions follow the active light or dark theme.
const tokenColor = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);

const textLeft = (locator: Locator) =>
  locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().left;
  });

async function open(page: Page, stored: Record<string, string> = {}, path = QUEUE_PAGE) {
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) window.localStorage.setItem(key, value);
  }, stored);
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const button = (page: Page) => page.getByRole('button', { name: /^Filter settings/ });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Filter settings' });
const filter = (page: Page) => page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });

type Point = { x: number; y: number };

// The points of a settings row a click must toggle: the control, the label text, the description line, and 2px
// inside each of the row's four edges.
async function rowPoints(row: Locator): Promise<Record<string, Point>> {
  const center = async (locator: Locator, dx?: number): Promise<Point> => {
    const box = (await locator.boundingBox())!;
    return { x: dx === undefined ? box.x + box.width / 2 : box.x + dx, y: box.y + box.height / 2 };
  };
  const box = (await row.boundingBox())!;
  const midX = box.x + box.width / 2;
  const midY = box.y + box.height / 2;
  return {
    control: await center(row.locator('input')),
    label: await center(row.locator('.filter-settings-label'), 4),
    description: await center(row.locator('.filter-settings-sub'), 4),
    left: { x: box.x + 2, y: midY },
    right: { x: box.x + box.width - 2, y: midY },
    top: { x: midX, y: box.y + 2 },
    bottom: { x: midX, y: box.y + box.height - 2 },
  };
}

const controlStates = (page: Page) =>
  menu(page)
    .locator('input')
    .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).checked));

async function pointOf(locator: Locator): Promise<Point> {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.describe('Filter settings on desktop', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the button sits right of the filter box in the three list views only', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await expect(button(page)).toBeVisible();
    const box = (await page.locator('.nav-filter-box').boundingBox())!;
    const own = (await button(page).boundingBox())!;
    expect([own.width, own.height]).toEqual([40, 40]);
    expect(Math.round(own.x - (box.x + box.width))).toBe(8);
    expect(await glyphIcon(button(page).locator('.glyph'))).toBe('sliders-horizontal');
    for (const view of ['Framework', 'Packages']) {
      await page.getByRole('navigation', { name: 'Sidebar views' }).getByRole('button', { name: view }).click();
      await expect(button(page)).toBeVisible();
    }
    await page.getByRole('navigation', { name: 'Sidebar views' }).getByRole('button', { name: 'Favorites' }).click();
    await expect(button(page)).toHaveCount(0);
  });

  test('the preview-off sidebar has no Filter settings button', async ({ page }) => {
    await open(page);
    await expect(page.locator('.nav-filter-box')).toBeVisible();
    await expect(button(page)).toHaveCount(0);
  });

  test('the menu opens and closes from the keyboard, and a change shows on the button and in the footer', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await button(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    // On desktop focus stays on the button.
    await expect(button(page)).toBeFocused();
    await expect(menu(page).getByRole('radio', { name: /^Show all/ })).toBeChecked();
    await expect(menu(page).getByRole('checkbox', { name: /^Show experimental/ })).toBeChecked();
    await expect(menu(page).getByText('All defaults')).toBeVisible();
    await expect(menu(page).getByRole('button', { name: 'Reset to defaults' })).toHaveAttribute('aria-disabled', 'true');
    // Every row starts with Show.
    const labels = await menu(page).locator('.filter-settings-label').allTextContents();
    expect(labels.every((label) => label.startsWith('Show'))).toBe(true);
    // Arrow keys move the radio selection.
    await menu(page).getByRole('radio', { name: /^Show all/ }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(menu(page).getByRole('radio', { name: /^Show only L2s/ })).toBeChecked();
    await expect(button(page)).toHaveAccessibleName('Filter settings, 1 changed');
    await expect(menu(page).getByText('1 changed', { exact: true })).toBeVisible();
    // Space toggles a checkbox.
    await menu(page).getByRole('checkbox', { name: /^Show deprecated/ }).focus();
    await page.keyboard.press('Space');
    await expect(button(page)).toHaveAccessibleName('Filter settings, 2 changed');
    // Escape closes and returns focus to the button.
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect(button(page)).toBeFocused();
    // The settings survive a reload.
    await page.reload();
    await expect(button(page)).toHaveAccessibleName('Filter settings, 2 changed');
    expect(JSON.parse((await page.evaluate((key) => window.localStorage.getItem(key), SETTINGS_KEY))!)).toEqual({
      constructs: 'l2',
      deprecated: true,
      experimental: true,
      helperTypes: false,
    });
    // Reset brings back the defaults.
    await button(page).click();
    await menu(page).getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(button(page)).toHaveAccessibleName('Filter settings');
    // Tabbing past Reset leaves the panel, which closes so it no longer covers the list.
    await menu(page).getByRole('button', { name: 'Reset to defaults' }).focus();
    await page.keyboard.press('Tab');
    await expect(menu(page)).toBeHidden();
    // A click outside closes the menu.
    await button(page).click();
    await expect(menu(page)).toBeVisible();
    await page.locator('main').click({ position: { x: 10, y: 10 } });
    await expect(menu(page)).toBeHidden();
  });

  test('a click anywhere on a row toggles it, and a click elsewhere in the menu keeps it open', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await button(page).click();
    await expect(menu(page)).toBeVisible();
    const click = (point: Point) => page.mouse.click(point.x, point.y);
    const showAll = menu(page).getByRole('radio', { name: /^Show all/ });
    const onlyL2s = menu(page).getByRole('radio', { name: /^Show only L2s/ });
    const experimental = menu(page).getByRole('checkbox', { name: /^Show experimental/ });
    const deprecated = menu(page).getByRole('checkbox', { name: /^Show deprecated/ });
    const row = (control: Locator) => control.locator('xpath=ancestor::label[1]');

    for (const [part, point] of Object.entries(await rowPoints(row(onlyL2s)))) {
      await showAll.check();
      await click(point);
      await expect(onlyL2s, part).toBeChecked();
      await expect(menu(page), part).toBeVisible();
    }
    for (const [part, point] of Object.entries(await rowPoints(row(experimental)))) {
      const before = await experimental.isChecked();
      await click(point);
      await expect(experimental, part).toBeChecked({ checked: !before });
      await expect(menu(page), part).toBeVisible();
    }

    // The changed dot of Show deprecated and the Default badge of Show all toggle their rows.
    await deprecated.check();
    await click(await pointOf(row(deprecated).locator('.filter-settings-dot')));
    await expect(deprecated).not.toBeChecked();
    await expect(menu(page)).toBeVisible();
    await onlyL2s.check();
    await click(await pointOf(row(showAll).locator('.filter-settings-badge')));
    await expect(showAll).toBeChecked();
    await expect(menu(page)).toBeVisible();

    // The parts outside the rows change nothing and keep the menu open.
    await onlyL2s.check();
    await expect(menu(page).locator('.filter-settings-summary')).toHaveText(/^\d changed$/);
    const states = await controlStates(page);
    const box = (await menu(page).boundingBox())!;
    const others: Record<string, Point> = {
      heading: await pointOf(menu(page).locator('.filter-settings-legend').first()),
      title: await pointOf(menu(page).locator('.filter-settings-title')),
      separator: await pointOf(menu(page).locator('.filter-settings-separator').first()),
      summary: await pointOf(menu(page).locator('.filter-settings-summary')),
      padding: { x: box.x + 4, y: box.y + box.height / 2 },
    };
    for (const [part, point] of Object.entries(others)) {
      await click(point);
      await expect(menu(page), part).toBeVisible();
      expect(await controlStates(page), part).toEqual(states);
    }
    // A key press makes the focused menu match :focus-visible; its box still shows no ring.
    await expect(menu(page)).toBeFocused();
    await page.keyboard.press('Shift');
    expect(await menu(page).evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    await expect(menu(page)).toHaveCSS('outline-style', 'none');

    // Reset to defaults restores the defaults and keeps the menu open.
    await menu(page).getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(showAll).toBeChecked();
    await expect(menu(page).getByText('All defaults')).toBeVisible();
    await expect(menu(page)).toBeVisible();

    // Escape closes the menu after a press on its padding, and the button closes it too.
    await click(others.padding);
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect(button(page)).toBeFocused();
    await button(page).click();
    await expect(menu(page)).toBeVisible();
    await click(others.title);
    await button(page).click();
    await expect(menu(page)).toBeHidden();
  });

  test('in forced colors a checked control still looks checked', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await button(page).click();
    const fill = (name: RegExp) =>
      menu(page).getByRole('radio', { name }).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await fill(/^Show all/)).not.toBe(await fill(/^Show only L2s/));
    const check = menu(page).getByRole('checkbox', { name: /^Show experimental/ });
    expect(await check.evaluate((el) => getComputedStyle(el).forcedColorAdjust)).toBe('none');
  });

  test('on a short desktop window the menu scrolls inside the viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await button(page).click();
    const panel = (await menu(page).boundingBox())!;
    expect(panel.y + panel.height).toBeLessThanOrEqual(520);
    const reset = menu(page).getByRole('button', { name: 'Reset to defaults' });
    await reset.scrollIntoViewIfNeeded();
    const box = (await reset.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(520);
    await expect(reset).toBeInViewport();
  });

  test('a malformed stored value means the defaults', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services', [SETTINGS_KEY]: '{oops' });
    await expect(button(page)).toHaveAccessibleName('Filter settings');
  });
});

test.describe('what the Filter settings show', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  const list = (page: Page, name: string) => page.getByRole('navigation', { name, exact: true });
  const countOf = async (row: ReturnType<Page['locator']>) =>
    Number.parseInt((await row.locator('.api-sidebar-count').first().textContent()) ?? '', 10);
  // The type rows an open service lists: the counts of its kind groups, in its resource folds and its Types part.
  const typeRows = async (page: Page, name: string) => {
    const item = list(page, 'Services')
      .locator(':scope > .api-sidebar-list > .api-sidebar-item')
      .filter({ has: page.getByRole('button', { name: new RegExp(`^${name}, `) }) });
    const kinds = await item.locator('[data-kind-group] > .api-sidebar-group').all();
    return (await Promise.all(kinds.map((kind) => countOf(kind)))).reduce((a, b) => a + b, 0);
  };

  test('a closed count and the open list follow a change at once, with no reload', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, QUEUE_PROPS_PAGE);
    const sns = list(page, 'Services').getByRole('button', { name: /^SNS, / });
    const sqs = list(page, 'Services').getByRole('button', { name: /^SQS, / });
    const closedAll = await countOf(sns);
    const openAll = await countOf(sqs);
    await expect(list(page, 'Services').getByRole('link', { name: 'CfnQueue (L1 construct)' })).toBeVisible();
    await button(page).click();
    await menu(page).getByRole('radio', { name: /^Show only L2s/ }).check();
    // The closed SNS row loads no chunk to recount; the open SQS list drops its L1 rows.
    expect(await countOf(sns)).toBeLessThan(closedAll);
    await expect(list(page, 'Services').getByRole('link', { name: 'CfnQueue (L1 construct)' })).toHaveCount(0);
    // SQS, the current page's service, is the one open service.
    const constructs = list(page, 'Services').locator('.api-sidebar-part[data-part="Resources"]');
    expect(await countOf(sqs)).toBeLessThan(openAll);
    // The count is the construct links the folds list, once every fold is open, and the type rows.
    const folds = constructs.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group');
    for (const fold of await folds.all()) {
      if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
    }
    // Only each fold's own construct links, so the current page's filtered-out type row is not counted.
    const rows = constructs.locator(
      ':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-list > .api-sidebar-item > a.api-sidebar-link',
    );
    expect(await countOf(sqs)).toBe((await rows.count()) + (await typeRows(page, 'SQS')));
  });

  test('Show L2s and L1s with no L2 hides only the L1s an L2 covers, and survives a reload', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    const services = list(page, 'Services');
    const row = (name: string) => services.getByRole('link', { name: `${name} (L1 construct)`, exact: true });
    const sns = services.getByRole('button', { name: /^SNS, / });
    const radio = (name: RegExp) => menu(page).getByRole('radio', { name });
    // Queue covers CfnQueue and QueuePolicy covers CfnQueuePolicy; no L2 covers CfnQueueInlinePolicy.
    for (const fold of ['QueuePolicy', 'QueueInlinePolicy']) await services.getByRole('button', { name: new RegExp(`^${fold}, `) }).click();
    for (const name of ['CfnQueue', 'CfnQueuePolicy', 'CfnQueueInlinePolicy']) await expect(row(name)).toBeVisible();
    const closedAll = await countOf(sns);
    await button(page).click();
    await radio(/^Show only L2s/).check();
    await expect(row('CfnQueueInlinePolicy')).toHaveCount(0);
    // The L1-only resource keeps its types as a fold that counts them.
    await expect(services.getByRole('button', { name: /^QueueInlinePolicy, \d+ types?$/ })).toBeVisible();
    await expect(services.getByRole('button', { name: /^Mixins, 1 type$/ }).last()).toBeVisible();
    const closedL2 = await countOf(sns);
    await radio(/^Show L2s and L1s with no L2/).check();
    await expect(button(page)).toHaveAccessibleName('Filter settings, 1 changed');
    await expect(row('CfnQueue')).toHaveCount(0);
    await expect(row('CfnQueuePolicy')).toHaveCount(0);
    await expect(row('CfnQueueInlinePolicy')).toBeVisible();
    await expect(services.getByRole('link', { name: 'Queue (L2 construct)' })).toBeVisible();
    await expect(services.getByRole('link', { name: 'QueuePolicy (L2 construct)' })).toBeVisible();
    // The closed SNS count keeps its uncovered L1 too: fewer rows than Show all, more than Show only L2s.
    const closedUncovered = await countOf(sns);
    expect(closedUncovered).toBeLessThan(closedAll);
    expect(closedUncovered).toBeGreaterThan(closedL2);
    // The open SQS count is the rows its list shows: the construct links of its folds and its type rows.
    const sqs = services.getByRole('button', { name: /^SQS, / });
    const constructs = services.locator('.api-sidebar-part[data-part="Resources"]');
    const constructLinks = constructs.locator(
      ':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-list > .api-sidebar-item > a.api-sidebar-link',
    );
    expect(await countOf(sqs)).toBe((await constructLinks.count()) + (await typeRows(page, 'SQS')));
    await page.keyboard.press('Escape');
    // The choice survives a reload.
    await page.reload();
    await expect(button(page)).toHaveAccessibleName('Filter settings, 1 changed');
    await expect(row('CfnQueue')).toHaveCount(0);
    await expect(row('CfnQueueInlinePolicy')).toBeVisible();
    await button(page).click();
    await expect(radio(/^Show L2s and L1s with no L2/)).toBeChecked();
    // Back to Show all brings the covered L1s back.
    await radio(/^Show all/).check();
    await expect(row('CfnQueue')).toBeVisible();
    await expect(row('CfnQueuePolicy')).toBeVisible();
    expect(await countOf(sns)).toBe(closedAll);
  });

  test('the default settings hide helper types; the current page keeps its row, tagged Filtered out', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' }, QUEUE_PROPS_PAGE);
    const props = list(page, 'Services').getByRole('link', { name: 'QueueProps, filtered out' });
    await expect(props).toHaveAttribute('aria-current', 'page');
    // The tag's word is drawn from `data-tag`, so the link's visible text stays the name.
    await expect(props.locator('.api-sidebar-tag')).toHaveAttribute('data-tag', 'Filtered out');
    expect(await props.locator('.api-sidebar-tag').evaluate((el) => getComputedStyle(el, '::before').content)).toBe('"Filtered out"');
    // Leaving the page drops the row the settings hide.
    await list(page, 'Services').getByRole('link', { name: 'Queue (L2 construct)' }).click();
    await expect(page).toHaveURL(/aws_sqs\.Queue/);
    await expect(list(page, 'Services').getByRole('link', { name: /^QueueProps/ })).toHaveCount(0);
  });

  test('deprecated rows show when asked, struck through and tagged; experimental rows carry Preview', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'framework', [SETTINGS_KEY]: '{"deprecated":true,"helperTypes":true}' }, DEPRECATED_TYPE_PAGE);
    const row = list(page, 'Framework').getByRole('link', { name: 'Default, deprecated' });
    await expect(row.locator('.api-sidebar-tag')).toHaveAttribute('data-tag', 'Deprecated');
    await expect(row.locator('.api-sidebar-name')).toHaveCSS('text-decoration-line', 'line-through');
    // Deprecated rows sort after every other row of their list.
    const names = await row.locator('xpath=ancestor::ul[1]').locator(':scope > li .api-sidebar-link').evaluateAll((links) =>
      links.map((link) => link.getAttribute('aria-label') ?? link.textContent ?? ''),
    );
    const firstDeprecated = names.findIndex((name) => name.endsWith(', deprecated'));
    expect(names.slice(firstDeprecated).every((name) => name.endsWith(', deprecated'))).toBe(true);
    await page.goto(EXPERIMENTAL_TYPE_PAGE);
    await page.getByRole('navigation', { name: 'Sidebar views' }).getByRole('button', { name: 'Packages' }).click();
    await expect(list(page, 'Packages').getByRole('link', { name: /^GitHubRepository \(L2 construct\), preview$/ })).toBeVisible();
  });
});

test.describe('ranked filter results', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  const status = (page: Page) => page.locator('.VPSidebar .filter-status-line');

  test('the status line counts the matches and opens the menu on the ones the settings hide', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    // Mounted empty before the filter starts, so the first count is a change the live region announces.
    await expect(status(page)).toBeEmpty();
    await filter(page).fill('queue');
    await expect(status(page)).toHaveAttribute('role', 'status');
    await expect(status(page)).toContainText(/^\d+ match(es)?/);
    // Once every chunk is in, the number is the rows the list shows.
    const links = page.locator('.api-sidebar-nav a.api-sidebar-link');
    await expect
      .poll(async () => {
        const said = Number.parseInt((await status(page).textContent()) ?? '', 10);
        return said - (await links.count());
      }, { timeout: 20_000 })
      .toBe(0);
    // The defaults hide QueueProps, so a match is hidden.
    const hidden = status(page).getByRole('button', { name: /^\d+ hidden by settings$/ });
    await hidden.click();
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).getByRole('radio', { name: /^Show all/ })).toBeFocused();
    // Escape goes back to where the menu was opened from.
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect(hidden).toBeFocused();
    await hidden.click();
    // Showing helper types brings the hidden matches into the list; the hidden-matches button goes, so focus goes to
    // the Filter settings button.
    await menu(page).getByRole('checkbox', { name: /^Show helper types/ }).check();
    await page.keyboard.press('Escape');
    await expect(button(page)).toBeFocused();
    await expect(page.getByRole('navigation', { name: 'Services', exact: true }).getByRole('link', { name: 'QueueProps', exact: true })).toBeVisible();
    // Matched text is marked.
    await expect(page.getByRole('navigation', { name: 'Services', exact: true }).locator('mark.api-sidebar-mark').first()).toHaveText(/queue/i);
  });

  test('Show all turns on only the settings that hide a match', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await filter(page).fill('bucket');
    // The defaults hide helper types (BucketProps and the like) among the matches.
    const hidden = status(page).getByRole('button', { name: /^\d+ hidden by settings$/ });
    await expect(hidden).toBeVisible({ timeout: 20_000 });
    const showAll = status(page).getByRole('button', { name: 'Show all hidden matches', exact: true });
    await expect(showAll).toBeVisible();
    // The two links sit 12px apart.
    const [first, second] = await Promise.all([hidden.boundingBox(), showAll.boundingBox()]);
    expect(Math.round(second!.x - (first!.x + first!.width))).toBe(12);
    await expect(status(page)).not.toHaveAttribute('aria-busy', /.*/, { timeout: 20_000 });
    const before = Number.parseInt((await status(page).textContent()) ?? '', 10);
    const hiddenCount = Number.parseInt((await hidden.textContent()) ?? '', 10);
    await showAll.click();
    // Helper types turn on and nothing else; the change is stored as a menu change is.
    await expect
      .poll(async () => JSON.parse((await page.evaluate((key) => window.localStorage.getItem(key), SETTINGS_KEY)) ?? '{}'))
      .toEqual({ constructs: 'all', deprecated: false, experimental: true, helperTypes: true });
    await expect(status(page)).toHaveText(`${before + hiddenCount} matches`);
    await expect(button(page)).toHaveAccessibleName('Filter settings, 1 changed');
    // The pressed button is gone with the hidden rows, so focus is on the Filter settings button.
    await expect(button(page)).toBeFocused();
  });

  test('the status line stays busy until every chunk the filter needs is in', async ({ page }) => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    await refuseCombinedChunks(page);
    await page.route(/\/api-sidebar\/chunks\/codestar\.[0-9a-f]{8}\.js$/, async (route) => {
      await hold;
      await route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await filter(page).fill('queue');
    await expect(status(page)).toContainText(/^\d+ match(es)?/);
    await expect(status(page)).toHaveAttribute('aria-busy', 'true');
    release();
    await expect(status(page)).not.toHaveAttribute('aria-busy', /.*/, { timeout: 20_000 });
  });

  test('the status line stays busy until the file holding every chunk is in', async ({ page }) => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    let held = 0;
    await page.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, async (route) => {
      held += 1;
      await hold;
      await route.continue();
    });
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await filter(page).fill('queue');
    await expect(status(page)).toContainText(/^\d+ match(es)?/);
    await expect(status(page)).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => held).toBe(1);
    release();
    await expect(status(page)).not.toHaveAttribute('aria-busy', /.*/, { timeout: 20_000 });
  });

  test('when the settings hide every match, only the status line speaks', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    // QueueEncryption is an enum, a helper type the defaults hide, and no other row holds the word.
    await filter(page).fill('queueencryption');
    await expect(status(page).getByRole('button', { name: /^\d+ hidden by settings$/ })).toBeVisible({ timeout: 20_000 });
    await expect(status(page)).toContainText('0 matches');
    await expect(page.locator('.VPSidebar').getByText('No matching entries')).toHaveCount(0);
  });

  test('the end line counts the rows Packages adds and switches there with the same text', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    // The constructs library is in Packages, not in Services.
    await filter(page).fill('construct');
    const end = page.getByRole('button', { name: /^\d+ more results? in Packages$/ });
    // The count needs the `constructs` chunk, which lands among every chunk the filter fetches; on a loaded runner
    // that takes longer than the default wait.
    await expect(end).toBeVisible({ timeout: 20_000 });
    await end.click();
    await expect(page.getByRole('navigation', { name: 'Sidebar views' }).getByRole('button', { name: 'Packages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(filter(page)).toHaveValue('construct');
    await expect(filter(page)).toBeFocused();
    await expect(page.getByRole('navigation', { name: 'Packages', exact: true }).locator('.api-sidebar-package[data-package="constructs"]')).toBeVisible();
    // Packages itself has no end line.
    await expect(page.getByRole('button', { name: /more results? in Packages$/ })).toHaveCount(0);
  });
});

test.describe('the Explorer filter visual contract', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  for (const appearance of ['light', 'dark']) {
    test(`filter text uses secondary ink and one 4px-grid column in ${appearance} mode`, async ({ page }) => {
      await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services', 'vitepress-theme-appearance': appearance });
      expect(await page.locator('html').evaluate((el) => el.classList.contains('dark'))).toBe(appearance === 'dark');
      const sub = await tokenColor(page, '--explorer-sub');
      await filter(page).fill('queue');
      const hint = page.locator('.VPSidebar .nav-filter-hint-button');
      await expect(hint).toBeVisible();
      expect(await filter(page).evaluate((el) => getComputedStyle(el, '::placeholder').color)).toBe(sub);
      await expect(hint).toHaveCSS('color', sub);
      await expect(hint.locator('.nav-filter-key')).toHaveCSS('color', sub);
      await expect(hint.locator('.nav-filter-best')).toHaveCSS('color', sub);
      // The preview-scoped ink yields to the existing hover colors.
      const text1 = await tokenColor(page, '--vp-c-text-1');
      await page.locator('.VPSidebar .nav-filter-box').hover();
      await expect
        .poll(() => filter(page).evaluate((el) => getComputedStyle(el, '::placeholder').color))
        .toBe(text1);
      await page.mouse.move(0, 0);
      const brand1 = await tokenColor(page, '--vp-c-brand-1');
      await hint.hover();
      await expect(hint.locator('.nav-filter-best')).toHaveCSS('color', brand1);
      await page.mouse.move(0, 0);
      const status = page.locator('.VPSidebar .filter-status-line');
      await expect(status).toHaveCSS('margin-top', '4px');
      // The hint button's box, not the key chip inside its 3px padding, starts at the status text.
      expect(Math.round((await hint.boundingBox())!.x)).toBe(Math.round(await textLeft(status)));
      // The quiet live line stays clipped, so the empty-state rule must not reach it.
      const quiet = page.locator('.list-view > .api-sidebar-status-quiet');
      await expect(quiet).toHaveCSS('padding', '0px');
      expect((await quiet.boundingBox())!.height).toBeLessThanOrEqual(1);
      // The empty message has the same ink, line height and text column as the status line above it.
      await filter(page).fill('zzzzzzzz');
      const empty = page.locator('.list-view > .api-sidebar-status[role="status"]');
      await expect(empty).toHaveText('No matching entries');
      await expect(empty).toHaveCSS('color', sub);
      await expect(empty).toHaveCSS('line-height', '20px');
      expect(Math.round(await textLeft(empty))).toBe(Math.round(await textLeft(status)));
    });
  }

  test('the preview-off filter keeps its default secondary ink', async ({ page }) => {
    await open(page);
    const text2 = await tokenColor(page, '--vp-c-text-2');
    await filter(page).fill('queue');
    const hint = page.locator('.VPSidebar .nav-filter-hint-button');
    await expect(hint).toBeVisible();
    expect(await filter(page).evaluate((el) => getComputedStyle(el, '::placeholder').color)).toBe(text2);
    await expect(hint).toHaveCSS('color', text2);
    await expect(hint.locator('.nav-filter-key')).toHaveCSS('color', text2);
    await expect(hint.locator('.nav-filter-best')).toHaveCSS('color', text2);
    await filter(page).fill('zzzzzzzz');
    const empty = page.locator('.api-sidebar > .api-sidebar-status[role="status"]');
    await expect(empty).toHaveText('No matching entries');
    await expect(empty).toHaveCSS('color', text2);
  });

  test('the Packages end line starts in the same text column', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await filter(page).fill('construct');
    const end = page.getByRole('button', { name: /^\d+ more results? in Packages$/ });
    await expect(end).toBeVisible({ timeout: 20_000 });
    const status = page.locator('.VPSidebar .filter-status-line');
    expect(Math.round(await textLeft(end))).toBe(Math.round(await textLeft(status)));
  });

  test('the settings menu uses the 4px grid', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await button(page).click();
    const title = menu(page).locator('.filter-settings-title');
    await expect(title).toHaveCSS('padding-top', '4px');
    await expect(title).toHaveCSS('padding-right', '6px');
    await expect(title).toHaveCSS('padding-bottom', '4px');
    await expect(title).toHaveCSS('padding-left', '6px');
    const option = menu(page).locator('.filter-settings-option').first();
    await expect(option).toHaveCSS('padding-top', '8px');
    await expect(option).toHaveCSS('padding-right', '6px');
    await expect(option).toHaveCSS('padding-bottom', '8px');
    await expect(option).toHaveCSS('padding-left', '6px');
    const separator = menu(page).locator('.filter-settings-separator').first();
    await expect(separator).toHaveCSS('margin-top', '8px');
    await expect(separator).toHaveCSS('margin-bottom', '8px');
  });
});

test.describe('Filter settings on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test("the status line's touch area leaves the filter box and the Enter hint their own taps", async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await page.locator('.VPLocalNav button.menu').click();
    await filter(page).fill('queue');
    await expect(page.getByRole('button', { name: /^\d+ hidden by settings$/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.VPSidebar .nav-filter-hint-button')).toBeVisible();
    const lands = await page.evaluate(() => {
      const hint = document.querySelector<HTMLElement>('.VPSidebar .nav-filter-hint-button')!;
      const box = document.querySelector<HTMLElement>('.VPSidebar .nav-filter-box')!;
      const own = (el: HTMLElement, x: number, y: number) => el.contains(document.elementFromPoint(x, y));
      const h = hint.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      return { hint: own(hint, h.left + h.width / 2, h.top + 4), box: own(box, b.left + 40, b.bottom - 3) };
    });
    expect(lands).toEqual({ hint: true, box: true });
  });

  test('a new query starts its results at the top, below the pinned headings', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await page.locator('.VPLocalNav button.menu').click();
    const sidebar = page.locator('.VPSidebar');
    const firstRow = page.locator('.api-sidebar-nav a.api-sidebar-link').first();
    // Load every row first, so the second query draws its whole list at once and the scroll it keeps is not left to
    // how the first rows happen to land.
    await filter(page).fill('queue');
    await expect(page.getByRole('button', { name: /^\d+ hidden by settings$/ })).toBeVisible({ timeout: 20_000 });
    await filter(page).fill('');
    await expect(page.locator('.VPSidebar .filter-status-line')).toBeEmpty();
    // Deep in the tree, as the drawer opens at the current page.
    await sidebar.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => sidebar.evaluate((el) => el.scrollTop)).toBeGreaterThan(2000);
    await filter(page).fill('queue');
    await expect(page.getByRole('button', { name: /^\d+ hidden by settings$/ })).toBeVisible();
    expect(await sidebar.evaluate((el) => el.scrollTop)).toBe(0);
    // Taps just inside the first row's top and bottom edges land on it: no heading or header paints over it.
    const hits = await firstRow.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const at = (y: number) => el.contains(document.elementFromPoint(r.left + r.width / 2, y));
      return { top: at(r.top + 1), bottom: at(r.bottom - 1) };
    });
    expect(hits).toEqual({ top: true, bottom: true });
  });

  test('filter text uses the Explorer secondary ink in the drawer', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await page.locator('.VPLocalNav button.menu').click();
    await page.mouse.move(0, 0);
    const sub = await tokenColor(page, '--explorer-sub');
    await filter(page).fill('queue');
    const hint = page.locator('.VPSidebar .nav-filter-hint-button');
    await expect(hint).toBeVisible();
    expect(await filter(page).evaluate((el) => getComputedStyle(el, '::placeholder').color)).toBe(sub);
    await expect(hint).toHaveCSS('color', sub);
    await expect(hint.locator('.nav-filter-key')).toHaveCSS('color', sub);
    await expect(hint.locator('.nav-filter-best')).toHaveCSS('color', sub);
    await filter(page).fill('zzzzzzzz');
    const empty = page.locator('.list-view > .api-sidebar-status[role="status"]');
    await expect(empty).toHaveText('No matching entries');
    await expect(empty).toHaveCSS('color', sub);
    await expect(empty).toHaveCSS('line-height', '20px');
  });

  test('the menu is a modal bottom sheet with 48px rows and Done', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await page.locator('.VPLocalNav button.menu').click();
    // The drawer slides in, and a box read mid-slide is off by a fraction of a pixel; measure it at rest.
    await expect
      .poll(() => page.locator('.VPSidebar').evaluate((el) => el.getAnimations({ subtree: true }).length))
      .toBe(0);
    const own = (await button(page).boundingBox())!;
    expect([own.width, own.height]).toEqual([32, 32]);
    // A 44px touch area: a tap 5.5px past the 32px button's left, right and top edges still hits it.
    const hits = await button(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const at = (x: number, y: number) => el.contains(document.elementFromPoint(x, y));
      const midX = r.left + r.width / 2;
      const midY = r.top + r.height / 2;
      return [at(r.left - 5.5, midY), at(r.right + 5.5, midY), at(midX, r.top - 5.5)];
    });
    expect(hits).toEqual([true, true, true]);
    await button(page).click();
    await expect(menu(page)).toHaveAttribute('aria-modal', 'true');
    await expect(menu(page).getByRole('radio', { name: /^Show all/ })).toBeFocused();
    const sheet = (await menu(page).boundingBox())!;
    expect(Math.round(sheet.y + sheet.height)).toBe(760);
    const row = (await menu(page).locator('.filter-settings-option').first().boundingBox())!;
    expect(row.height).toBeGreaterThanOrEqual(48);
    expect(await page.locator('.VPSidebar').evaluate((el) => (el as HTMLElement).inert)).toBe(true);
    const done = menu(page).getByRole('button', { name: 'Done' });
    expect((await done.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Tab wraps inside the modal sheet, both ways.
    await done.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(menu(page).getByRole('button', { name: 'Reset to defaults' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(done).toBeFocused();
    await done.click();
    await expect(menu(page)).toBeHidden();
    await expect(button(page)).toBeFocused();
    expect(await page.locator('.VPSidebar').evaluate((el) => (el as HTMLElement).inert)).toBe(false);
    // Escape closes the sheet alone: the drawer stays open and focus returns to the button.
    await button(page).click();
    await expect(menu(page).getByRole('radio', { name: /^Show all/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    await expect(page.locator('.VPSidebar')).toHaveClass(/open/);
    await expect(button(page)).toBeFocused();
  });

  test('option subtext uses a 20px line and a 56px row', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await page.locator('.VPLocalNav button.menu').click();
    await button(page).click();
    const option = menu(page).locator('.filter-settings-option').first();
    await expect(option.locator('.filter-settings-sub')).toHaveCSS('line-height', '20px');
    expect(Math.round((await option.boundingBox())!.height)).toBe(56);
  });
});

test.describe('first filter fetch', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  const links = (page: Page) => page.locator('.api-sidebar-nav a.api-sidebar-link');
  const sidebarRequests = (page: Page) => {
    const urls: string[] = [];
    page.on('request', (req) => {
      const path = new URL(req.url()).pathname;
      if (path.includes('/api-sidebar/')) urls.push(path);
    });
    return urls;
  };
  const rowsAfterTyping = async (page: Page) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await filter(page).fill('s3');
    const status = page.locator('.VPSidebar .filter-status-line');
    await expect(status).toContainText(/^\d+ match(es)?/);
    await expect(status).not.toHaveAttribute('aria-busy', /.*/, { timeout: 30_000 });
    return links(page).evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  };

  test('typing fetches the rows of every service in a few requests and lists the same rows as one fetch each', async ({ page }) => {
    const urls = sidebarRequests(page);
    const rows = await rowsAfterTyping(page);
    expect(rows.length).toBeGreaterThan(0);
    expect(urls.filter((url) => url.includes('/api-sidebar/chunks/')).length).toBeLessThanOrEqual(20);

    const other = await page.context().newPage();
    await other.setViewportSize({ width: 1280, height: 900 });
    await refuseCombinedChunks(other);
    const each = sidebarRequests(other);
    expect(await rowsAfterTyping(other)).toEqual(rows);
    expect(each.filter((url) => url.includes('/api-sidebar/chunks/')).length).toBeGreaterThan(20);
    await other.close();
  });

  test('a file missing a chunk fetches that chunk on its own and lists the same rows', async ({ page }) => {
    const rows = await rowsAfterTyping(page);
    const other = await page.context().newPage();
    await other.setViewportSize({ width: 1280, height: 900 });
    // The S3 chunk holds rows `s3` lists; the file is served without it, so the client merges the rest and fetches S3.
    let served = 0;
    await other.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, async (route) => {
      served += 1;
      const all = (await (await route.fetch()).json()) as Record<string, unknown>;
      for (const name of Object.keys(all)) if (/^s3\.[0-9a-f]{8}\.js$/.test(name)) delete all[name];
      return route.fulfill({ json: all });
    });
    const urls = sidebarRequests(other);
    expect(await rowsAfterTyping(other)).toEqual(rows);
    expect(served).toBe(1);
    expect(urls.filter((url) => /\/api-sidebar\/chunks\/s3\.[0-9a-f]{8}\.js$/.test(url))).toHaveLength(1);
    await other.close();
  });

  test('a file whose body is not an object falls back to one fetch per chunk', async ({ page }) => {
    const rows = await rowsAfterTyping(page);
    const other = await page.context().newPage();
    await other.setViewportSize({ width: 1280, height: 900 });
    let served = 0;
    await other.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, (route) => {
      served += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
    });
    expect(await rowsAfterTyping(other)).toEqual(rows);
    expect(served).toBe(1);
    await other.close();
  });

  test('a filter that brings an earlier failed chunk clears its failure line', async ({ page }) => {
    // The SNS chunk fails until released and the first file fetch fails; the next filter fetches the file again.
    // No view shows a failure once a chunk's rows are in (every failure line needs the chunk unloaded), so the line
    // going away, with the file fetched again and no SNS fetch of its own, is what the reader can see of the cleanup.
    let snsFails = true;
    let snsAfterRelease = 0;
    let fileRequests = 0;
    await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, (route) => {
      if (snsFails) return route.abort();
      snsAfterRelease += 1;
      return route.continue();
    });
    await page.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, (route) => {
      fileRequests += 1;
      return fileRequests === 1 ? route.abort() : route.continue();
    });
    await open(page);
    await filter(page).fill('SN');
    const failure = page.locator('.api-sidebar-row-status', { hasText: 'Could not load this list.' });
    await expect(failure).toHaveCount(1);
    snsFails = false;
    await filter(page).fill('');
    await filter(page).fill('SNS');
    await expect(failure).toHaveCount(0);
    await expect(links(page).first()).toBeVisible();
    expect(fileRequests).toBe(2);
    expect(snsAfterRelease).toBe(0);
  });

  test('rows that land from the file while Try again has focus move focus to the row and say so', async ({ page }) => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, async (route) => {
      await hold;
      await route.continue();
    });
    await page.route(/\/api-sidebar\/chunks\/sns\.[0-9a-f]{8}\.js$/, (route) => route.abort());
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await filter(page).fill('SNS');
    const row = page.locator('.api-sidebar-nav li.api-sidebar-item').filter({ has: page.getByRole('button', { name: 'SNS', exact: true }) }).last();
    await row.getByRole('button', { name: 'SNS', exact: true }).click();
    const retry = row.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    await retry.focus();
    release();
    // With its rows here the row's button names its count.
    await expect(page.locator('.api-sidebar-row-status', { hasText: 'Could not load this list.' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^SNS, / })).toBeFocused();
    await expect(page.locator('.api-sidebar > .api-sidebar-status')).toHaveText('List loaded.');
  });

  test('typing again with the rows loaded lists them in under 200ms', async ({ page }) => {
    await rowsAfterTyping(page);
    // One warm-up re-type, then the best of three, so one stall of a shared runner does not fail the bound.
    await retype(page);
    const tries: number[] = [];
    for (let i = 0; i < 3; i++) tries.push(await retype(page));
    expect(Math.min(...tries)).toBeLessThan(200);
  });

  async function retype(page: Page): Promise<number> {
    await filter(page).fill('');
    await expect(links(page).first()).toBeVisible();
    const unfiltered = await links(page).count();
    return page.evaluate(
      (before) =>
        new Promise<number>((resolve) => {
          const input = document.querySelector<HTMLInputElement>('.nav-filter-box input')!;
          const start = performance.now();
          input.value = 's3';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          const tick = () => {
            const said = document.querySelector('.VPSidebar .filter-status-line')?.textContent ?? '';
            const shown = document.querySelectorAll('.api-sidebar-nav a.api-sidebar-link').length;
            if (/^\d+ match/.test(said) && shown > 0 && shown !== before) {
              resolve(performance.now() - start);
            } else {requestAnimationFrame(tick);}
          };
          requestAnimationFrame(tick);
        }),
      unfiltered,
    );
  }
});

test.describe('Filter settings on a touch phone', () => {
  test.use({ viewport: { width: 375, height: 760 }, hasTouch: true });

  test('a tap anywhere on a row toggles it and the sheet stays open', async ({ page }) => {
    await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'services' });
    await page.locator('.VPLocalNav button.menu').tap();
    await expect
      .poll(() => page.locator('.VPSidebar').evaluate((el) => el.getAnimations({ subtree: true }).length))
      .toBe(0);
    await button(page).tap();
    await expect(menu(page)).toBeVisible();
    await expect
      .poll(() => menu(page).evaluate((el) => el.getAnimations({ subtree: true }).length))
      .toBe(0);
    const tap = (point: Point) => page.touchscreen.tap(point.x, point.y);
    const showAll = menu(page).getByRole('radio', { name: /^Show all/ });
    const onlyL2s = menu(page).getByRole('radio', { name: /^Show only L2s/ });
    const experimental = menu(page).getByRole('checkbox', { name: /^Show experimental/ });
    const row = (control: Locator) => control.locator('xpath=ancestor::label[1]');
    for (const [part, point] of Object.entries(await rowPoints(row(onlyL2s)))) {
      await showAll.check();
      await tap(point);
      await expect(onlyL2s, part).toBeChecked();
      await expect(menu(page), part).toBeVisible();
    }
    for (const [part, point] of Object.entries(await rowPoints(row(experimental)))) {
      const before = await experimental.isChecked();
      await tap(point);
      await expect(experimental, part).toBeChecked({ checked: !before });
      await expect(menu(page), part).toBeVisible();
    }
    // A tap on the title focuses the sheet itself, and Shift+Tab from there wraps to its last control.
    await tap(await pointOf(menu(page).locator('.filter-settings-title')));
    await expect(menu(page)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(menu(page).getByRole('button', { name: 'Reset to defaults' })).toBeFocused();
  });
});

test('in filtered Packages results an untagged row starts where a tagged row does', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, { [PREVIEW_KEY]: 'on', [VIEW_KEY]: 'packages' });
  await filter(page).fill('queue');
  const nav = page.getByRole('navigation', { name: 'Packages', exact: true });
  const rows = nav.locator('a.api-sidebar-link');
  const tagged = rows.filter({ has: page.locator('.api-sidebar-level') }).first();
  const untagged = rows.filter({ hasNot: page.locator('.api-sidebar-level') }).first();
  await expect(tagged).toBeVisible({ timeout: 20_000 });
  await expect(untagged).toBeVisible();
  const x = async (row: Locator) => (await row.locator('.api-sidebar-name').boundingBox())!.x;
  expect(await x(untagged)).toBeCloseTo(await x(tagged), 0);
});
