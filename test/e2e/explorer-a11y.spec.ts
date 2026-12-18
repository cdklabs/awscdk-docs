import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { CONSTRUCT_LIBRARY_PAGE, CONSTRUCT_PAGE, FAILING_IMPACTS, QUEUE_PAGE } from './fixture.js';
import { openSettings } from './settings-panel.js';

const VIEW_KEY = 'cdk-docs-explorer-view';
const FILTER_SETTINGS_KEY = 'cdk-docs-explorer-filter-settings';
// The props of an L1 with no L2: its two related rows are that L1, so the Show only L2s setting hides every row.
const RELATED_HIDDEN_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.CfnQueueInlinePolicyProps.html';
const FAVORITES = [
  { path: '/v2/docs/aws-cdk-lib.aws_sns.Topic', title: 'Topic' },
  { path: '/v2/docs/aws-cdk-lib.aws_sqs.Queue', title: 'Queue' },
];

// Axe over the Explorer: the rail, the gear's Settings panel, the Favorites
// view, the phone drawer with its rail, and dark mode. Scoped to the top bar and the sidebar without its tree,
// so the audit stays quick and never meets the vendored code-token colors. The Pagefind search button is left out:
// below 768px it has no accessible name, and it is not part of this feature.
async function audit(page: Page, label: string, withTree = false, alsoInclude: readonly string[] = []): Promise<void> {
  let builder = new AxeBuilder({ page })
    .options({ rules: { 'label-content-name-mismatch': { enabled: true } } })
    .include('.VPNav')
    .include('.VPSidebar')
    .exclude('.nav-search-btn-wait');
  // Content teleported out of the sidebar (the Filter settings sheet on phones).
  for (const selector of alsoInclude) builder = builder.include(selector);
  // The Services view IS the tree, so its audits keep `.api-sidebar` in.
  if (!withTree) builder = builder.exclude('.api-sidebar');
  const results = await builder.analyze();
  const failing = results.violations.filter(
    (v) => v.impact && (FAILING_IMPACTS as readonly string[]).includes(v.impact),
  );
  const detail = failing
    .map((v) => `${v.id} (${v.impact}) — ${v.help} — first at: ${v.nodes[0]?.target?.join(' ') ?? 'unknown target'}`)
    .join('\n');
  expect(detail, `axe-core found gating violations on ${label}:\n${detail}`).toBe('');
}

async function open(page: Page, stored: Record<string, string>, path = QUEUE_PAGE): Promise<void> {
  await page.addInitScript(
    ([entries, favorites]) => {
      for (const [key, value] of Object.entries(entries as Record<string, string>)) window.localStorage.setItem(key, value);
      window.localStorage.setItem('cdk-docs:favourites', JSON.stringify(favorites));
    },
    [stored, FAVORITES] as const,
  );
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
  await expect(page.locator('#explorer-rail')).toBeAttached();
}

// Removes whatever favorites are left, so the Favorites view shows its empty line.
async function emptyFavorites(page: Page): Promise<void> {
  const section = page.locator('.favorites-section');
  const remove = section.getByRole('button', { name: /^Remove / });
  for (let left = await remove.count(); left > 0; left--) {
    await remove.first().click();
  }
  await expect(section.locator('.favorites-empty')).toBeVisible();
}

/**
 * The Packages view with the `aws_sns` module chunk and the `aws-cdk-lib` chunk (the package's own rows) failing: the
 * view as loaded (in the drawer, with the page's own module open), an open module row's failure line, and the
 * package heading's failure line, each audited.
 */
async function auditPackagesFailures(
  page: Page,
  stored: Record<string, string>,
  mode: string,
  drawer: boolean,
): Promise<void> {
  await page.route(/\/api-sidebar\/chunks\/(sns|aws-cdk-lib)\.[0-9a-f]{8}\.js$/, (route) => route.abort());
  await open(page, { ...stored, [VIEW_KEY]: 'packages' });
  if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
  const where = drawer ? 'in the drawer' : 'on desktop';
  if (drawer) await page.locator('.VPLocalNav button.menu').click();
  const lib = page
    .getByRole('navigation', { name: 'Packages', exact: true })
    .locator('.api-sidebar-package[data-package="aws-cdk-lib"]');
  await expect(lib.getByRole('button', { name: /^aws_sqs, / })).toHaveAttribute('aria-expanded', 'true');
  if (drawer) {
    await expect(page.locator('.explorer-view-name')).toHaveText('Packages');
    await audit(page, `the Packages view ${where} with a module open in ${mode} mode`, true);
  }
  const sns = lib.getByRole('button', { name: /^aws_sns, / });
  await sns.scrollIntoViewIfNeeded();
  await sns.click();
  const snsItem = lib
    .locator('.api-sidebar-item[data-package-module]')
    .filter({ has: page.getByRole('button', { name: /^aws_sns, / }) });
  await expect(snsItem.getByRole('status')).toContainText('Could not load this list.');
  await audit(page, `the Packages view ${where} with a failed module chunk in ${mode} mode`, true);
  // A module whose Overview row comes from the skeleton lists it at once, so its failure line and the retry
  // follow that row.
  // The module is a row under the `interfaces` group row; a row's element id holds its whole module id.
  const group = lib.locator('[id="api-sidebar-module-aws-cdk-lib-interfaces"]');
  await group.scrollIntoViewIfNeeded();
  await group.click();
  const flagged = lib.locator('[id="api-sidebar-module-aws-cdk-lib-interfaces.aws_sns"]');
  await flagged.scrollIntoViewIfNeeded();
  await flagged.click();
  const flaggedItem = flagged.locator('xpath=..');
  const overview = flaggedItem
    .locator(':scope > .api-sidebar-list > .api-sidebar-item')
    .first()
    .getByRole('link', { name: 'Overview', exact: true });
  await expect(overview).toBeVisible();
  const flaggedLine = flaggedItem.locator(':scope > .api-sidebar-status');
  await expect(flaggedLine).toContainText('Could not load this list.');
  await expect(flaggedLine.getByRole('button', { name: 'Try again' })).toBeVisible();
  const overviewBox = (await overview.boundingBox())!;
  expect((await flaggedLine.boundingBox())!.y).toBeGreaterThanOrEqual(overviewBox.y + overviewBox.height - 1);
  await audit(page, `the Packages view ${where} with a failed flagged module chunk in ${mode} mode`, true);
  await page.locator('.VPSidebar').evaluate((el) => (el.scrollTop = 0));
  await expect(lib.locator(':scope > .api-sidebar-status')).toContainText('Could not load this list.');
  await audit(page, `the Packages view ${where} with a failed package chunk in ${mode} mode`, true);
}

/** Opens the first row's menu, which exists only while it is open. */
async function openRowMenu(page: Page): Promise<void> {
  const row = page.locator('.favorites-section .favorites-item').first();
  await row.getByRole('button', { name: /^Actions for / }).click();
  await expect(row.getByRole('menu')).toBeVisible();
}

/** Takes an open row menu to its "Move to group" level, a second set of items. */
async function openMoveLevel(page: Page): Promise<void> {
  const row = page.locator('.favorites-section .favorites-item').first();
  await row.getByRole('menuitem', { name: 'Move to group…' }).click();
  await expect(row.getByRole('menuitemradio').first()).toBeVisible();
}

/** Opens the first group heading's menu, once the sidebar has stopped moving. */
async function openGroupMenu(page: Page): Promise<void> {
  const head = page.locator('.favorites-section .favorites-group-head').first();
  await settle(page);
  await head.getByRole('button', { name: /^Actions for group / }).click();
  await expect(head.getByRole('menu')).toBeVisible();
}

/** Waits for the sidebar's own transitions and scrolling, so a click does not chase a moving button. */
async function settle(page: Page): Promise<void> {
  const sidebar = page.locator('.VPSidebar');
  await expect
    .poll(() => sidebar.evaluate((el) => el.getAnimations({ subtree: true }).length === 0))
    .toBe(true);
  let last = -1;
  await expect
    .poll(async () => {
      const top = await sidebar.evaluate((el) => el.scrollTop);
      const same = top === last;
      last = top;
      return same;
    })
    .toBe(true);
}

/** Leaves a name field showing its error, which is a state of its own. */
async function refuseGroupName(page: Page): Promise<void> {
  const section = page.locator('.favorites-section');
  await section.getByRole('button', { name: 'New group' }).click();
  const field = section.getByRole('textbox', { name: 'New group name' });
  const taken = await section.locator('.favorites-group-name').first().textContent();
  await field.fill(taken!.trim());
  await field.press('Enter');
  await expect(section.locator('.favorites-name-error')).toBeVisible();
}

/** The Favorites view inside the phone drawer, which holds the sidebar below 960px. */
async function openDrawer(page: Page): Promise<void> {
  await open(page, { [VIEW_KEY]: 'favorites' });
  await page.locator('.VPLocalNav button.menu').click();
  await expect(page.locator('.favorites-static-heading')).toBeVisible();
}

/** Turns on Reorder mode, where the rows and groups carry arrow buttons. */
async function enterReorderMode(page: Page): Promise<void> {
  await page.locator('.favorites-section').getByRole('button', { name: 'Reorder' }).click();
  await expect(page.getByRole('group', { name: 'Reorder favorites' })).toBeVisible();
}

/**
 * The states of the Favorites view that exist only while something is open:
 * each menu level, a refused name and the Undo toast.
 */
async function auditFavoritesStates(page: Page, label: string): Promise<void> {
  await audit(page, `the Favorites view ${label}`);
  await openRowMenu(page);
  await audit(page, `the Favorites view with a row menu open ${label}`);
  await openMoveLevel(page);
  await audit(page, `the Favorites view with the Move to group list open ${label}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await openGroupMenu(page);
  await audit(page, `the Favorites view with a group menu open ${label}`);
  await page.keyboard.press('Escape');
  await refuseGroupName(page);
  await audit(page, `the Favorites view with a refused group name ${label}`);
  await page.keyboard.press('Escape');
  await showToast(page);
  await audit(page, `the Favorites view with the Undo toast showing ${label}`);
}

/**
 * Removes one favorite, which is what puts the Undo toast on the page. Below
 * 960px the row has no x, so the removal goes through its menu, as a reader's
 * would.
 */
async function showToast(page: Page): Promise<void> {
  const section = page.locator('.favorites-section');
  const remove = section.getByRole('button', { name: /^Remove / }).first();
  if (await remove.isVisible()) {
    await remove.click();
  } else {
    await openRowMenu(page);
    await section.getByRole('menuitem', { name: 'Remove from Favorites' }).click();
  }
  await expect(section.locator('.favorites-toast')).toBeVisible();
}

test.describe('explorer accessibility audit (axe-core) @a11y', () => {
  // Each test sets up its own page and storage, so the file's tests spread over the workers.
  test.describe.configure({ mode: 'parallel', timeout: 300_000 });

  test.describe('desktop', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the collapsed rail in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await open(page, { ...stored, 'cdk-docs-explorer-collapsed': 'on' });
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        await expect(page.locator('.explorer-rail-toggle')).toHaveAttribute('aria-expanded', 'false');
        await audit(page, `the collapsed rail in ${mode} mode`);
      });
    }

    test('the rail with the gear panel open has no critical or serious violations', async ({ page }) => {
      await open(page, {});
      await openSettings(page);
      await audit(page, 'the rail with the gear panel open');
    });

    test('the Favorites view has no critical or serious violations', async ({ page }) => {
      await open(page, { [VIEW_KEY]: 'favorites' });
      await expect(page.locator('.favorites-static-heading')).toBeVisible();
      await auditFavoritesStates(page, 'at 1280px');
      await emptyFavorites(page);
      await audit(page, 'the empty Favorites view');
    });

    // The Services view with the active page's service open, a kind group open, the filter active, and Locate
    // current page switching a page in no service to Packages (docs/adr/2026-11-28-explorer-services-view.md).
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Services view in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        // Helper types shown, so the Structs kind group is there (the default filter settings hide it).
        await open(page, { ...stored, [VIEW_KEY]: 'services', [FILTER_SETTINGS_KEY]: JSON.stringify({ helperTypes: true }) });
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        const list = page.getByRole('navigation', { name: 'Services', exact: true });
        await expect(list.getByRole('button', { name: /^SQS, / })).toHaveAttribute('aria-expanded', 'true');
        await audit(page, `the Services view with SQS open in ${mode} mode`, true);
        // S3 has a Modules part (module links with counts), which SQS lacks.
        const s3 = list.getByRole('button', { name: /^S3, / });
        await s3.scrollIntoViewIfNeeded();
        await s3.click();
        await expect(list.locator('.api-sidebar-part[data-part="Modules"]').getByRole('link').first()).toBeVisible();
        await audit(page, `the Services view with S3 open in ${mode} mode`, true);
        await s3.click();
        const structs = list.locator('.api-sidebar-part[data-part="Types"] [data-kind-group] > .api-sidebar-group').filter({ hasText: 'Structs' });
        await structs.click();
        await expect(structs).toHaveAttribute('aria-expanded', 'true');
        await audit(page, `the Services view with a kind group open in ${mode} mode`, true);
        const foldKind = list.locator('.api-sidebar-part[data-part="Resources"] [data-kind-group] > .api-sidebar-group').first();
        await foldKind.click();
        await expect(foldKind).toHaveAttribute('aria-expanded', 'true');
        await audit(page, `the Services view with a resource fold's kind group open in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('queue');
        await expect(list.getByRole('button', { name: /^SQS, \d+ match/ })).toBeVisible();
        await audit(page, `the filtered Services view in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('');
        await page.goto(CONSTRUCT_PAGE);
        const locate = page.locator('.ExplorerRail .explorer-rail-locate');
        await expect(locate).not.toHaveAttribute('aria-disabled');
        await locate.click();
        await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
        await expect(page.getByRole('navigation', { name: 'Packages', exact: true }).locator('.api-sidebar-link.active')).toBeFocused();
        await audit(page, `the Packages view after Locate current page switched to it from Services in ${mode} mode`, true);
      });
    }

    // The Framework view with Core open, a module open, the filter active, and Locate current page switching a
    // service page to Packages (docs/adr/2026-11-30-explorer-framework-view.md).
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Framework view in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await open(page, { ...stored, [VIEW_KEY]: 'framework' }, CONSTRUCT_PAGE);
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        const list = page.getByRole('navigation', { name: 'Framework', exact: true });
        await expect(list.getByRole('link', { name: 'Construct', exact: true })).toHaveAttribute('aria-current', 'page');
        await audit(page, `the Framework view in ${mode} mode`, true);
        const core = list.getByRole('button', { name: /^Core, / });
        await core.click();
        await expect(list.locator('.api-sidebar-part[data-part="App structure"]').getByRole('link').first()).toBeVisible();
        await audit(page, `the Framework view with Core open in ${mode} mode`, true);
        await core.click();
        const module = list.getByRole('button', { name: /^Custom Resources, / });
        await module.click();
        await expect(module).toHaveAttribute('aria-expanded', 'true');
        await audit(page, `the Framework view with a module open in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('stack');
        await expect(list.getByRole('button', { name: /^Core, \d+ match/ })).toBeVisible();
        await audit(page, `the filtered Framework view in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('');
        await page.goto(QUEUE_PAGE);
        const locate = page.locator('.ExplorerRail .explorer-rail-locate');
        await expect(locate).not.toHaveAttribute('aria-disabled');
        await locate.click();
        await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
        await expect(page.getByRole('navigation', { name: 'Packages', exact: true }).locator('.api-sidebar-link.active')).toBeFocused();
        await audit(page, `the Packages view after Locate current page switched to it from Framework in ${mode} mode`, true);
      });
    }

    // The Packages view with a module open, the filter active, and the Locate control on a
    // page no row lists, which stays live (docs/adr/2026-12-03-explorer-packages-view.md).
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Packages view in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await open(page, { ...stored, [VIEW_KEY]: 'packages' });
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        const list = page.getByRole('navigation', { name: 'Packages', exact: true });
        const lib = list.locator('.api-sidebar-package[data-package="aws-cdk-lib"]');
        await expect(list.getByRole('link', { name: 'Queue (L2 construct)' })).toHaveAttribute('aria-current', 'page');
        await audit(page, `the Packages view with a module open in ${mode} mode`, true);
        await page.locator('.VPSidebar').evaluate((el) => (el.scrollTop = 0));
        await expect(lib.getByRole('link', { name: 'Overview' }).first()).toBeVisible();
        await audit(page, `the top of the Packages view in ${mode} mode`, true);
        // A folded part and a folded package heading: their lists are gone, the buttons and headings stay.
        const modules = lib.locator('.api-sidebar-part[data-part="Modules"] .api-sidebar-part-title > button').first();
        await modules.click();
        await expect(modules).toHaveAttribute('aria-expanded', 'false');
        const constructsPkg = list.locator('.api-sidebar-package[data-package="constructs"]');
        const pkgToggle = constructsPkg.getByRole('heading', { level: 2 }).getByRole('button');
        await pkgToggle.click();
        await expect(pkgToggle).toHaveAttribute('aria-expanded', 'false');
        await audit(page, `the Packages view with a part and a package heading folded in ${mode} mode`, true);
        await pkgToggle.click();
        await modules.click();
        await expect(modules).toHaveAttribute('aria-expanded', 'true');
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('queuepolicy');
        await expect(lib.getByRole('button', { name: /^aws_sqs, \d+ match/ })).toBeVisible();
        await audit(page, `the filtered Packages view in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('');
        await page.goto(CONSTRUCT_LIBRARY_PAGE);
        const locate = page.locator('.ExplorerRail .explorer-rail-locate');
        await expect(locate).not.toHaveAttribute('aria-disabled');
        await locate.click();
        await audit(page, `the Packages view after Locate current page on a page no row lists in ${mode} mode`, true);
      });
    }

    // The Related view: its heading, groups and rows, a service row open, the filter active, the hidden-rows
    // button and the failure line with its retry (docs/adr/2026-12-08-explorer-related-view.md).
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Related view in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await open(page, { ...stored, [VIEW_KEY]: 'related' });
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        const list = page.getByRole('navigation', { name: 'Related', exact: true });
        await expect(list.getByRole('button', { name: /^Same resource, / })).toBeVisible();
        await audit(page, `the Related view in ${mode} mode`, true);
        await list.getByRole('button', { name: /^Lambda, / }).click();
        await expect(list.getByRole('link', { name: /^SqsEventSource/ })).toBeVisible();
        await audit(page, `the Related view with a service open in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('sqs');
        await expect(list.getByRole('button', { name: /^Works with other services, \d+ match/ })).toBeVisible();
        await audit(page, `the filtered Related view in ${mode} mode`, true);
      });

      test(`the Related view's hidden-rows button and failure line in ${mode} mode have no critical or serious violations`, async ({
        page,
      }) => {
        await open(
          page,
          { ...stored, [VIEW_KEY]: 'related', [FILTER_SETTINGS_KEY]: JSON.stringify({ constructs: 'l2' }) },
          RELATED_HIDDEN_PAGE,
        );
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        await expect(page.locator('.related-line').getByRole('button', { name: /hidden by settings$/ })).toBeVisible();
        await audit(page, `the Related view with every row hidden in ${mode} mode`, true);
        await page.route('**/api-sidebar/related/**', (route) => route.fulfill({ status: 500 }));
        await page.goto(QUEUE_PAGE);
        await expect(page.locator('.related-line').getByRole('button', { name: 'Try again' })).toBeVisible();
        await audit(page, `the Related view with its failure line in ${mode} mode`, true);
      });
    }

    // The Packages view's failure lines: an open module row whose chunk failed, and a package heading whose own rows
    // failed, each with its Try again, in both modes.
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Packages view with failed chunks in ${mode} mode has no critical or serious violations`, async ({
        page,
      }) => {
        await auditPackagesFailures(page, stored, mode, false);
      });
    }

    // A library heading whose chunk failed: the live failure line with its retry, in both modes; then, filtering,
    // a module row whose chunk failed: the row's own failure line with its retry.
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Framework view with a failed library chunk in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await page.route(/\/api-sidebar\/chunks\/(constructs|aws-cdk-lib\.triggers)\./, (route) => route.abort());
        await open(page, { ...stored, [VIEW_KEY]: 'framework' });
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        const list = page.getByRole('navigation', { name: 'Framework', exact: true });
        await expect(list.locator('.api-sidebar-library[data-library="constructs"]').getByRole('status')).toContainText('Could not load this list.');
        await expect(list.locator('.api-sidebar-library[data-library="constructs"]').getByRole('button', { name: 'Try again' })).toBeVisible();
        await audit(page, `the Framework view with a failed library chunk in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('TriggerProps');
        await expect(list.locator('.api-sidebar-row-status')).toContainText('Could not load this list.');
        await audit(page, `the filtered Framework view with a failed module chunk in ${mode} mode`, true);
      });
    }

    // The Filter settings menu open, then the ranked results with the status line (and its hidden-matches button)
    // and with the end line (docs/adr/2026-12-04-explorer-filter-settings.md).
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Filter settings menu and the filter results in ${mode} mode have no critical or serious violations`, async ({
        page,
      }) => {
        await open(page, { ...stored, [VIEW_KEY]: 'services' });
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        const settings = page.getByRole('button', { name: /^Filter settings/ });
        await settings.click();
        const menu = page.getByRole('dialog', { name: 'Filter settings' });
        await expect(menu).toBeVisible();
        await audit(page, `the Filter settings menu in ${mode} mode`, true);
        await menu.getByRole('radio', { name: /^Show only L2s/ }).check();
        await audit(page, `the Filter settings menu with a changed setting in ${mode} mode`, true);
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        const status = page.locator('.filter-status-line');
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('queue');
        await expect(status.getByRole('button', { name: /^\d+ hidden by settings$/ })).toBeVisible();
        await audit(page, `the filter results with the status line in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('construct');
        await expect(page.getByRole('button', { name: /^\d+ more results? in Packages$/ })).toBeVisible();
        await audit(page, `the filter results with the end line in ${mode} mode`, true);
      });
    }

    test('dark mode has no critical or serious violations', async ({ page }) => {
      await open(page, { 'vitepress-theme-appearance': 'dark', [VIEW_KEY]: 'favorites' });
      await expect(page.locator('html')).toHaveClass(/dark/);
      await auditFavoritesStates(page, 'in dark mode');
      await emptyFavorites(page);
      await audit(page, 'the empty Favorites view in dark mode');
      await openSettings(page);
      await audit(page, 'the Settings panel in dark mode');
    });
  });

  // A wide screen that reports no hover runs Reorder mode too, and its layout
  // differs from the phone's: the heading, New group and Reorder share one
  // line instead of wrapping.
  test.describe('wide touch screen', () => {
    test.use({ viewport: { width: 1280, height: 900 }, hasTouch: true, isMobile: true });

    test('the tools line and Reorder mode have no critical or serious violations at 1280px', async ({
      page,
    }) => {
      await open(page, { [VIEW_KEY]: 'favorites' });
      await expect(page.locator('.favorites-static-heading')).toBeVisible();
      // The mode hides New group and Reorder, so their line is audited first.
      await audit(page, 'the Favorites view tools line at 1280px');
      await enterReorderMode(page);
      await audit(page, 'the Favorites view in Reorder mode at 1280px');
    });
  });

  test.describe('phone', () => {
    test.use({ viewport: { width: 375, height: 760 }, hasTouch: true });

    // The Services view in the drawer: 44px rows with counts, the name row reading Services, and the drawer
    // after Locate current page switched to Packages, in both modes.
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Services view in the drawer in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await open(page, { ...stored, [VIEW_KEY]: 'services' });
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        await page.locator('.VPLocalNav button.menu').click();
        const list = page.getByRole('navigation', { name: 'Services', exact: true });
        await expect(list.getByRole('button', { name: /^SQS, / })).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('.explorer-view-name')).toHaveText('Services');
        await audit(page, `the Services view in the drawer in ${mode} mode`, true);
        await page.goto(CONSTRUCT_PAGE);
        await page.locator('.VPLocalNav button.menu').click();
        const locate = page.locator('.ExplorerRail .explorer-rail-locate');
        await expect(locate).not.toHaveAttribute('aria-disabled');
        await locate.tap();
        await expect(page.locator('.explorer-view-name')).toHaveText('Packages');
        await expect(page.locator('.explorer-rail-live')).toHaveText('Shown in Packages');
        await audit(page, `the drawer after Locate current page switched to Packages in ${mode} mode`, true);
      });
    }

    // The Filter settings sheet over the drawer, then the filter results with the status line and the end line, in
    // both modes.
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Filter settings sheet and the filter results in the drawer in ${mode} mode have no critical or serious violations`, async ({
        page,
      }) => {
        await open(page, { ...stored, [VIEW_KEY]: 'services' });
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        await page.locator('.VPLocalNav button.menu').click();
        await page.getByRole('button', { name: /^Filter settings/ }).click();
        const sheet = page.getByRole('dialog', { name: 'Filter settings' });
        await expect(sheet).toHaveAttribute('aria-modal', 'true');
        await audit(page, `the Filter settings sheet in ${mode} mode`, false, ['.filter-settings-menu']);
        await sheet.getByRole('button', { name: 'Done' }).click();
        await expect(sheet).toBeHidden();
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('queue');
        await expect(page.locator('.filter-status-line').getByRole('button', { name: /hidden by settings$/ })).toBeVisible();
        await audit(page, `the filter results with the status line in the drawer in ${mode} mode`, true);
        await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('construct');
        await expect(page.getByRole('button', { name: /^\d+ more results? in Packages$/ })).toBeVisible();
        await audit(page, `the filter results with the end line in the drawer in ${mode} mode`, true);
      });
    }

    // The site Settings sheet on a phone: the modal dialog under `body`, Done and the five-language radio grid.
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the site Settings sheet in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await open(page, stored);
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        await openSettings(page);
        const sheet = page.getByRole('dialog', { name: 'Settings', exact: true });
        await expect(sheet).toHaveAttribute('aria-modal', 'true');
        await expect(sheet.getByRole('radiogroup', { name: 'Language' })).toBeVisible();
        await audit(page, `the site Settings sheet in ${mode} mode`, false, ['#settings-menu-panel']);
      });
    }

    // The Framework view in the drawer: the library headings and two-line module rows as drawer rows, a module
    // open, and the live failure line with its Try again overlay, which exists only below 960px, in both modes.
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Framework view in the drawer in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await open(page, { ...stored, [VIEW_KEY]: 'framework' }, CONSTRUCT_PAGE);
        if (mode === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
        await page.locator('.VPLocalNav button.menu').click();
        const list = page.getByRole('navigation', { name: 'Framework', exact: true });
        await expect(list.getByRole('link', { name: 'Construct', exact: true })).toHaveAttribute('aria-current', 'page');
        await expect(page.locator('.explorer-view-name')).toHaveText('Framework');
        await audit(page, `the Framework view in the drawer in ${mode} mode`, true);
        const module = list.getByRole('button', { name: /^Custom Resources, / });
        await module.scrollIntoViewIfNeeded();
        await module.click();
        await expect(module).toHaveAttribute('aria-expanded', 'true');
        await audit(page, `the Framework view in the drawer with a module open in ${mode} mode`, true);
        await page.route(/\/api-sidebar\/chunks\/constructs\./, (route) => route.abort());
        await page.goto(QUEUE_PAGE);
        await page.locator('.VPLocalNav button.menu').click();
        await expect(list.locator('.api-sidebar-library[data-library="constructs"]').getByRole('status')).toContainText('Could not load this list.');
        await expect(list.getByRole('button', { name: 'Try again' })).toBeVisible();
        await audit(page, `the Framework view in the drawer with a failed library chunk in ${mode} mode`, true);
      });
    }

    // The Packages view in the drawer: package headings and module rows as drawer rows, a module open, and both
    // failure lines with the Try again overlay that exists only below 960px, in both modes.
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Packages view in the drawer in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await auditPackagesFailures(page, stored, mode, true);
      });
    }

    // The Related view in the drawer: its rows as drawer rows, then the failure line with the Try again overlay
    // that exists only below 960px, in both modes.
    for (const [mode, stored] of [
      ['light', {}],
      ['dark', { 'vitepress-theme-appearance': 'dark' }],
    ] as const) {
      test(`the Related view in the drawer in ${mode} mode has no critical or serious violations`, async ({ page }) => {
        await open(page, { ...stored, [VIEW_KEY]: 'related' });
        await page.locator('.VPLocalNav button.menu').click();
        const list = page.getByRole('navigation', { name: 'Related', exact: true });
        await expect(list.getByRole('button', { name: /^Same resource, / })).toBeVisible();
        // The drawer fades in; an audit during it reads blended colors.
        await settle(page);
        await audit(page, `the Related view in the drawer in ${mode} mode`, true);
        await page.route('**/api-sidebar/related/**', (route) => route.fulfill({ status: 500 }));
        await page.goto(QUEUE_PAGE);
        await page.locator('.VPLocalNav button.menu').click();
        await expect(page.locator('.related-line').getByRole('button', { name: 'Try again' })).toBeVisible();
        await settle(page);
        await audit(page, `the Related view in the drawer with its failure line in ${mode} mode`, true);
      });
    }

    // Split in two, so the per-test budget holds: the phone drawer is slower
    // to settle than the desktop sidebar, and each audit is a scan of its own.
    test('the Favorites view and both menu levels have no critical or serious violations at 375px', async ({
      page,
    }) => {
      await openDrawer(page);
      await audit(page, 'the Favorites view at 375px');
      await openRowMenu(page);
      await audit(page, 'the Favorites view with a row menu open at 375px');
      await openMoveLevel(page);
      await audit(page, 'the Favorites view with the Move to group list open at 375px');
    });

    test('a group menu, a refused name and the Undo toast have no critical or serious violations at 375px', async ({
      page,
    }) => {
      await openDrawer(page);
      await openGroupMenu(page);
      await audit(page, 'the Favorites view with a group menu open at 375px');
      await page.keyboard.press('Escape');
      await refuseGroupName(page);
      await audit(page, 'the Favorites view with a refused group name at 375px');
      await page.keyboard.press('Escape');
      await showToast(page);
      await audit(page, 'the Favorites view with the Undo toast showing at 375px');
    });

    test('Reorder mode has no critical or serious violations at 375px, in both themes', async ({
      page,
    }) => {
      await openDrawer(page);
      await enterReorderMode(page);
      await audit(page, 'the Favorites view in Reorder mode at 375px');

      await open(page, { [VIEW_KEY]: 'favorites', 'vitepress-theme-appearance': 'dark' });
      await expect(page.locator('html')).toHaveClass(/dark/);
      await page.locator('.VPLocalNav button.menu').click();
      await enterReorderMode(page);
      await audit(page, 'the Favorites view in Reorder mode at 375px in dark mode');
    });

    test('the one-pane drawer with its rail and name row has no critical or serious violations', async ({ page }) => {
      await open(page, {});
      await page.locator('.VPLocalNav button.menu').click();
      await expect(page.getByRole('navigation', { name: 'Sidebar views' })).toBeVisible();
      await audit(page, 'the drawer with its rail');
    });

    test('the one-pane drawer in dark mode has no critical or serious violations', async ({ page }) => {
      await open(page, { 'vitepress-theme-appearance': 'dark' });
      await expect(page.locator('html')).toHaveClass(/dark/);
      await page.locator('.VPLocalNav button.menu').click();
      await expect(page.getByRole('navigation', { name: 'Sidebar views' })).toBeVisible();
      await audit(page, 'the drawer with its rail in dark mode');
    });
  });
});
