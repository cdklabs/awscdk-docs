import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE, QUEUE_PROPS_PAGE, SQS_OVERVIEW_PAGE, TOPIC_PAGE, servedChunk, servedServices } from './fixture.js';
import { moduleRowText } from '../../docs/.vitepress/theme/api-sidebar.js';
import {
  DEFAULT_FILTER_SETTINGS,
  type FilterSettings,
  keepsFact,
  keepsRow,
} from '../../docs/.vitepress/theme/explorer-filter-rules.js';
import {
  decodeFactCounts,
  rowPageId,
  serviceRows,
  type SidebarRowNode,
  sumFactCounts,
} from '../../src/sidebar-rows.js';

/**
 * In an open service the Services view lists a fold row per CloudFormation resource under `Resources`, each holding
 * the constructs that represent it and its type kind groups, and every other construct under `Constructs`. The fixture
 * keeps the complete sidebar chunks, so any service lists its real rows; only SQS, SNS and Codestar have pages.
 */
const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const SETTINGS_KEY = 'cdk-docs-explorer-filter-settings';
const HELPER_TYPES = JSON.stringify({ constructs: 'all', deprecated: false, experimental: true, helperTypes: true });

test.describe.configure({ mode: 'parallel' });

async function open(page: Page, path = QUEUE_PAGE, settings?: string, viewport = { width: 1280, height: 900 }) {
  await page.addInitScript(
    ([preview, view, key, value]) => {
      window.localStorage.setItem(preview, 'on');
      window.localStorage.setItem(view, 'services');
      if (value) window.localStorage.setItem(key, value);
    },
    [PREVIEW_KEY, VIEW_KEY, SETTINGS_KEY, settings ?? ''] as const,
  );
  await page.setViewportSize(viewport);
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const list = (page: Page) => page.getByRole('navigation', { name: 'Services', exact: true });
const service = (page: Page, name: string) =>
  list(page)
    .locator(':scope > .api-sidebar-list > .api-sidebar-item')
    .filter({ has: page.getByRole('button', { name: new RegExp(`^${escaped(name)}, `) }) });
const part = (item: ReturnType<Page['locator']>, name: string) => item.locator(`.api-sidebar-part[data-part="${name}"]`);
const folds = (constructs: ReturnType<Page['locator']>) =>
  constructs.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group');
const countOf = async (row: ReturnType<Page['locator']>) =>
  Number.parseInt((await row.locator('.api-sidebar-count').textContent()) ?? '', 10);
const painted = async (rows: ReturnType<Page['locator']>) =>
  (await rows.locator('.api-sidebar-text').allTextContents()).map((text) => text.replace(/,$/, ''));

test('an open service lists a fold row per resource, the best level first, and the current page opens its fold', async ({ page }) => {
  await open(page);
  const constructs = part(service(page, 'SQS'), 'Resources');
  // L2 resources first, then the L1-only one, A to Z inside each; the abstract QueueBase is inside Queue.
  expect(await painted(folds(constructs))).toEqual(['Queue', 'QueuePolicy', 'QueueInlinePolicy']);
  const queue = folds(constructs).first();
  await expect(queue).toHaveAccessibleName('Queue, 3 constructs');
  await expect(folds(constructs).nth(1)).toHaveAccessibleName('QueuePolicy, 2 constructs');
  await expect(queue).toHaveAttribute('aria-expanded', 'true');
  for (const fold of (await folds(constructs).all()).slice(1)) await expect(fold).toHaveAttribute('aria-expanded', 'false');
  // The part counts its fold rows; the service row counts the construct and type rows of the service.
  await expect(constructs.getByRole('button', { name: 'Resources, 3 resources' })).toBeVisible();
  await expect(constructs.locator('.api-sidebar-part-title .api-sidebar-count')).toHaveText(/^3\b/);
  await expect(part(service(page, 'SQS'), 'Constructs')).toHaveCount(0);
  await expect(service(page, 'SQS').getByRole('button', { name: /^SQS, / })).toHaveAccessibleName(
    named('SQS', counted('SQS', DEFAULT_FILTER_SETTINGS)),
  );

  // The fold lists its constructs, L2 above L1, then its closed kind groups; the helper types are off by default.
  const item = constructs.locator(':scope > .api-sidebar-list > .api-sidebar-item').first();
  expect(await item.getByRole('link').locator('.api-sidebar-name').allTextContents()).toEqual(['Queue', 'QueueBase', 'CfnQueue']);
  expect(await painted(item.locator('[data-kind-group] > .api-sidebar-group'))).toEqual(['Mixins', 'Facades']);
  await expect(item.getByRole('link', { name: 'Queue (L2 construct)' })).toHaveAttribute('aria-current', 'page');
  await expect(item.getByRole('button', { name: 'Mixins, 1 type' })).toHaveAttribute('aria-expanded', 'false');
  // With the helper types hidden, no type of no resource is left, so the service has no Types part.
  await expect(part(service(page, 'SQS'), 'Types')).toHaveCount(0);
});

test('a type page opens its resource fold and its kind group; the Types part holds the types of no resource', async ({ page }) => {
  await open(page, QUEUE_PROPS_PAGE, HELPER_TYPES);
  const sqs = service(page, 'SQS');
  const queue = folds(part(sqs, 'Resources')).first();
  await expect(queue).toHaveAttribute('aria-expanded', 'true');
  const structs = queue.locator('xpath=..').getByRole('button', { name: /^Structs, \d+ types$/ });
  await expect(structs).toHaveAttribute('aria-expanded', 'true');
  const current = sqs.getByRole('link', { name: 'QueueProps', exact: true });
  await expect(current).toHaveAttribute('aria-current', 'page');
  // A type row in a fold's kind group starts at the row's own left edge, with no level tag's space.
  await expect(current.locator('.api-sidebar-name')).toHaveCSS('margin-left', '0px');
  // The types of the General group stay in the Types part, in their own closed kind groups, apart from the fold's.
  const types = part(sqs, 'Types');
  expect(await painted(types.locator('[data-kind-group] > .api-sidebar-group'))).toEqual(expect.arrayContaining(['Structs']));
  await types.getByRole('button', { name: /^Structs, / }).click();
  const general = await types.getByRole('link').locator('.api-sidebar-name').allTextContents();
  expect(general).toEqual(expect.arrayContaining(['DeadLetterQueue']));
  await expect(types.getByRole('link', { name: 'QueueProps', exact: true })).toHaveCount(0);
});

test('a fold made by the reader is remembered on reload', async ({ page }) => {
  await open(page);
  const constructs = part(service(page, 'SQS'), 'Resources');
  const policy = folds(constructs).filter({ hasText: /^QueuePolicy,/ });
  await policy.click();
  await expect(policy).toHaveAttribute('aria-expanded', 'true');
  await expect(service(page, 'SQS').getByRole('link', { name: 'QueuePolicy (L2 construct)' })).toBeVisible();
  await page.reload();
  await expect(folds(part(service(page, 'SQS'), 'Resources')).filter({ hasText: /^QueuePolicy,/ })).toHaveAttribute('aria-expanded', 'true');
});

test('a service with one resource lists its constructs without a fold row', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /^Polly, / }).click();
  const polly = service(page, 'Polly');
  const constructs = part(polly, 'Constructs');
  await expect(constructs.getByRole('link', { name: 'CfnLexicon (L1 construct)' })).toBeVisible();
  await expect(folds(constructs)).toHaveCount(0);
  await expect(part(polly, 'Resources')).toHaveCount(0);
  // All its types are in the Types part.
  expect(await painted(part(polly, 'Types').locator('[data-kind-group] > .api-sidebar-group'))).toEqual(['Mixins']);
});

test('on a phone the drawer lists the same folds', async ({ page }) => {
  await open(page, QUEUE_PAGE, undefined, { width: 375, height: 800 });
  await page.locator('.VPLocalNav button.menu').click();
  const constructs = part(service(page, 'SQS'), 'Resources');
  expect(await painted(folds(constructs))).toEqual(['Queue', 'QueuePolicy', 'QueueInlinePolicy']);
  await expect(folds(constructs).first()).toHaveAttribute('aria-expanded', 'true');
  // A type row inside the fold's kind group stays inside the drawer.
  const queue = folds(constructs).first().locator('xpath=..');
  await queue.getByRole('button', { name: /^Mixins, / }).click();
  const box = (await queue.getByRole('link').last().boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  // A row of the Constructs part stays inside the drawer.
  await page.getByRole('button', { name: /^S3, / }).click();
  const asset = part(service(page, 'S3'), 'Constructs').getByRole('link', { name: 'Asset', exact: true });
  const name = (await asset.locator('.api-sidebar-name').boundingBox())!;
  expect(name.x).toBeGreaterThanOrEqual(0);
  expect(name.x + name.width).toBeLessThanOrEqual(375);
  expect(await page.locator('aside.VPSidebar').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('an open fold pins its heading while its rows scroll, covering the service row', async ({ page }) => {
  await open(page, QUEUE_PROPS_PAGE, HELPER_TYPES, { width: 1280, height: 600 });
  const sqs = service(page, 'SQS');
  const queue = folds(part(sqs, 'Resources')).first().locator('xpath=..');
  await expect(queue.getByRole('link', { name: 'QueueProps', exact: true })).toBeVisible();
  // Scroll the fold's top edge 60px above the header block, so its rows are still under it.
  await queue.evaluate((el) => {
    const aside = el.closest('aside.VPSidebar') as HTMLElement;
    const header = aside.querySelector('.sidebar-header') as HTMLElement;
    aside.scrollTop += el.getBoundingClientRect().top - header.getBoundingClientRect().bottom + 60;
  });
  await expect(queue).toHaveAttribute('data-sticky-pinned', '');
  await expect(sqs).toHaveAttribute('data-sticky-covered', '');
  const pinned = queue.locator(':scope > .api-sidebar-group');
  const headerBottom = await page.locator('.sidebar-header').evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await pinned.boundingBox())!.y).toBeGreaterThanOrEqual(headerBottom - 1);
});

test('a row reached by Tab inside a pinned fold lands below its pinned heading', async ({ page }) => {
  await open(page, QUEUE_PROPS_PAGE, HELPER_TYPES, { width: 1280, height: 600 });
  const sqs = service(page, 'SQS');
  const queue = folds(part(sqs, 'Resources')).first().locator('xpath=..');
  const rows = queue.getByRole('link');
  await expect(rows.first()).toBeVisible();
  // Pin the fold, then focus its first row and Tab to the next.
  await queue.evaluate((el) => {
    const aside = el.closest('aside.VPSidebar') as HTMLElement;
    const header = aside.querySelector('.sidebar-header') as HTMLElement;
    aside.scrollTop += el.getBoundingClientRect().top - header.getBoundingClientRect().bottom + 60;
  });
  await expect(queue).toHaveAttribute('data-sticky-pinned', '');
  await rows.first().focus();
  await page.keyboard.press('Tab');
  const focused = page.locator(':focus');
  const pinnedBottom = (await queue.locator(':scope > .api-sidebar-group').boundingBox())!;
  const box = (await focused.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(pinnedBottom.y + pinnedBottom.height - 1);
});

test('S3 lists its resource folds under Resources and the other constructs under Constructs', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /^S3, / }).click();
  const s3 = service(page, 'S3');
  const resources = part(s3, 'Resources');
  const constructs = part(s3, 'Constructs');
  await expect(resources.getByRole('button', { name: /^Resources, \d+ resources$/ })).toBeVisible();
  // The L2 folds first, then the L1-only folds; the part holds fold rows only.
  const foldNames = await painted(folds(resources));
  expect(foldNames.length).toBeGreaterThan(2);
  expect(foldNames.slice(0, 2)).toEqual(['Bucket', 'BucketPolicy']);
  await expect(resources.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-link')).toHaveCount(0);
  await expect(resources.locator('.api-sidebar-part-title .api-sidebar-count')).toHaveText(new RegExp(`^${String(foldNames.length)}\\b`));
  // The constructs that back no resource follow, as plain rows in the same level order.
  const rows = constructs.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-link');
  const names = await rows.locator('.api-sidebar-name').allTextContents();
  expect(names).toEqual(expect.arrayContaining(['Asset', 'BucketDeployment', 'DeployTimeSubstitutedFile']));
  await expect(folds(constructs)).toHaveCount(0);
  await expect(constructs.getByRole('button', { name: `Constructs, ${String(names.length)} constructs` })).toBeVisible();
  const bucket = resources.getByRole('button', { name: /^Bucket, \d+ constructs$/ });
  await bucket.click();
  const members = await bucket.locator('xpath=..').getByRole('link').locator('.api-sidebar-name').allTextContents();
  // The abstract base and the L1 join the fold, whatever else a release adds; the count is the constructs listed.
  expect(members).toEqual(expect.arrayContaining(['Bucket', 'BucketBase', 'CfnBucket']));
  expect(members.length).toBe(await countOf(bucket));
});

test('ECS folds every construct of the Service resource, its abstract base included', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /^ECS, / }).click();
  const constructs = part(service(page, 'ECS'), 'Constructs');
  const resources = part(service(page, 'ECS'), 'Resources');
  const fold = resources.getByRole('button', { name: /^Service, \d+ constructs$/ });
  await fold.click();
  const names = await fold.locator('xpath=..').getByRole('link').locator('.api-sidebar-name').allTextContents();
  // The abstract base and the L1 join the fold, whatever else a release adds; the count is the constructs listed.
  expect(names).toEqual(expect.arrayContaining(['BaseService', 'CfnService']));
  expect(names.length).toBe(await countOf(fold));
  // The L3 patterns lead the Constructs part, which follows Resources.
  const rows = constructs.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-link');
  await expect(rows.first().locator('.api-sidebar-level')).toHaveAttribute('data-level', 'L3');
  await expect(service(page, 'ECS').locator('.api-sidebar-part-name')).toHaveText([/^Modules/, /^Resources/, /^Constructs/, /^Types/]);
  // The rows without a level keep the tag's space, so every name of the list starts at the same x.
  const untagged = rows.filter({ hasNot: page.locator('.api-sidebar-level') }).first();
  expect((await rows.first().locator('.api-sidebar-name').boundingBox())!.x)
    .toBeCloseTo((await untagged.locator('.api-sidebar-name').boundingBox())!.x, 0);
});

test.describe('filter results in the Services view', () => {
  const filter = (page: Page) => page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
  const nameX = async (row: ReturnType<Page['locator']>) => (await row.locator('.api-sidebar-name').boundingBox())!.x;

  test('a service lists its matches in the parts, fold rows and kind groups of the list, with short names', async ({ page }) => {
    await open(page, QUEUE_PAGE, HELPER_TYPES);
    await filter(page).fill('s3');
    // The first open resource fold of a service other than S3 that holds an open kind group of type rows.
    const others = list(page)
      .locator(':scope > .api-sidebar-list > .api-sidebar-item')
      .filter({ hasNot: page.getByRole('button', { name: /^S3, / }) });
    const fold = others
      .locator('.api-sidebar-part[data-part="Resources"] > .api-sidebar-list > .api-sidebar-item')
      .filter({ has: page.locator(':scope > .api-sidebar-group[aria-expanded="true"]') })
      .filter({ has: page.locator('[data-kind-group] > .api-sidebar-group[aria-expanded="true"]') })
      .first();
    const foldRow = fold.locator(':scope > .api-sidebar-group');
    await expect(foldRow).toBeVisible();
    const home = fold.locator('xpath=ancestor::li[contains(@class, "api-sidebar-part")]/ancestor::li[1]');
    const kind = fold.locator('[data-kind-group] > .api-sidebar-group[aria-expanded="true"]').first();
    await expect(kind).toBeVisible();
    const rows = kind.locator('xpath=..').getByRole('link');
    // Short names, with no owner prefix; the matched word is marked wherever the name holds it, and the kind group
    // counts the rows it lists.
    const names = await rows.locator('.api-sidebar-name').allTextContents();
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).not.toContain('.');
    for (const row of await rows.all()) {
      const name = (await row.locator('.api-sidebar-name').textContent()) ?? '';
      await expect(row.locator('mark')).toHaveCount(name.includes('S3') ? 1 : 0);
    }
    expect(await countOf(kind)).toBe(names.length);
    // A fold row or kind group over 12 rows starts closed: open each, so every counted row is listed.
    for (let closed = home.locator('.api-sidebar-group[aria-expanded="false"]'); await closed.count(); ) {
      await closed.first().click();
    }
    const resources = part(home, 'Resources');
    const heading = resources.getByRole('button', { name: /^Resources, \d+ matches$/ });
    expect(await countOf(heading)).toBe(await resources.getByRole('link').count());
    expect(await countOf(foldRow)).toBe(await fold.getByRole('link').count());
  });

  test('a kind group name holds no mark, whatever the filter text', async ({ page }) => {
    await open(page, QUEUE_PAGE, HELPER_TYPES);
    await filter(page).fill('ts');
    const structs = list(page).locator('[data-kind-group] > .api-sidebar-group').filter({ hasText: /^Structs/ }).first();
    await expect(structs).toBeVisible();
    await expect(structs.locator('mark')).toHaveCount(0);
  });

  test('a fold row with more than 12 matches starts closed, one with fewer starts open, and the reader can flip both', async ({ page }) => {
    await open(page, QUEUE_PAGE, HELPER_TYPES);
    await filter(page).fill('s3');
    const resources = part(service(page, 'S3'), 'Resources');
    await expect(folds(resources).first()).toBeVisible();
    // A fold row over 12 matches, found by its count rather than its name.
    const sizes = await Promise.all((await folds(resources).all()).map((fold) => countOf(fold)));
    const big = folds(resources).nth(sizes.findIndex((n) => n > 12));
    expect(sizes.some((n) => n > 12), 'a fold over 12 matches').toBe(true);
    await expect(big).toHaveAttribute('aria-expanded', 'false');
    await big.click();
    await expect(big).toHaveAttribute('aria-expanded', 'true');
    await big.click();
    await expect(big).toHaveAttribute('aria-expanded', 'false');
    // Every fold row follows the rule by its own count, whatever the data holds.
    const all = await folds(resources).all();
    const counts = await Promise.all(all.map((fold) => countOf(fold)));
    const small = all[counts.findIndex((n) => n <= 12)];
    expect(small, 'a fold of 12 or fewer').toBeDefined();
    for (const [index, fold] of all.entries()) {
      await expect(fold).toHaveAttribute('aria-expanded', counts[index] > 12 ? 'false' : 'true');
    }
    await small.click();
    await expect(small).toHaveAttribute('aria-expanded', 'false');
  });

  test('a fold row that holds the current page starts open, and stays open when the reader leaves the page', async ({
    page,
  }) => {
    await open(page, TOPIC_PAGE, HELPER_TYPES);
    await filter(page).fill('topic');
    const sns = service(page, 'SNS');
    await expect(sns.locator('a[aria-current="page"]')).toBeVisible();
    const button = part(sns, 'Resources')
      .locator(':scope > .api-sidebar-list > .api-sidebar-item')
      .filter({ has: page.locator('a[aria-current="page"]') })
      .locator(':scope > .api-sidebar-group');
    const id = (await button.getAttribute('id'))!;
    const fold = page.locator(`[id="${id}"]`);
    // Only a fold over 12 matches would start closed without the page in it.
    const matches = await countOf(fold);
    test.skip(matches <= 12, `the fold holds ${matches} matches for "topic", so it would start open anyway`);
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    // A row below the fold opens another page: the fold stays open and the new current row stays in view.
    await sns.getByRole('link', { name: 'TopicPolicy (L2 construct)' }).click();
    await expect(page).toHaveURL(/aws_sns\.TopicPolicy\.html$/);
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await expect(sns.locator('a[aria-current="page"]')).toBeInViewport();
    // The reader can still close it.
    await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'false');
  });

  test('a result row starts where the same row of the list starts', async ({ page }) => {
    await open(page, QUEUE_PROPS_PAGE, HELPER_TYPES);
    const sqs = service(page, 'SQS');
    const row = sqs.getByRole('link', { name: 'QueueProps', exact: true });
    await expect(row).toBeVisible();
    const inList = await nameX(row);
    await filter(page).fill('queueprops');
    const result = service(page, 'SQS').getByRole('link', { name: 'QueueProps', exact: true });
    await expect(result).toBeVisible();
    expect(await nameX(result)).toBe(inList);
  });

  test('a plain construct row starts where it starts in the list, with no resource left in the result', async ({ page }) => {
    await open(page, QUEUE_PAGE, HELPER_TYPES);
    await page.getByRole('button', { name: /^S3, / }).click();
    const inList = await nameX(part(service(page, 'S3'), 'Constructs').getByRole('link', { name: 'Asset', exact: true }));
    await filter(page).fill('asset');
    const result = service(page, 'S3').getByRole('link', { name: 'Asset', exact: true });
    await expect(result).toBeVisible();
    await expect(part(service(page, 'S3'), 'Resources')).toHaveCount(0);
    expect(await nameX(result)).toBe(inList);
  });
});

test('every level of an open service is 14px, and the rows under a part heading start one indent right of it', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: /^S3, / }).click();
  const s3 = service(page, 'S3');
  const resources = part(s3, 'Resources');
  const bucket = resources.getByRole('button', { name: /^Bucket, \d+ constructs$/ });
  await bucket.click();
  const fold = bucket.locator('xpath=..');
  const l2 = fold.getByRole('link', { name: 'Bucket (L2 construct)' });
  const kind = fold.locator('[data-kind-group] > .api-sidebar-group').first();
  const moduleRow = part(s3, 'Modules').getByRole('link').first();
  const typesKind = part(s3, 'Types').locator('[data-kind-group] > .api-sidebar-group').first();
  await expect(l2).toBeVisible();
  const x = async (el: ReturnType<Page['locator']>) => (await el.boundingBox())!.x;
  const partName = (name: string) => part(s3, name).locator('.api-sidebar-part-name');
  // At 1280px and the default 14px indent: the heading text at 98px (the list is
  // inset 4px), everything under it one indent further in.
  expect(await x(partName('Resources'))).toBeCloseTo(98, 0);
  expect(await x(bucket.locator('.api-sidebar-text'))).toBeCloseTo(112, 0);
  expect(await x(l2.locator('.api-sidebar-level'))).toBeCloseTo(126, 0);
  expect(await x(l2.locator('.api-sidebar-name'))).toBeCloseTo(154, 0);
  expect(await x(kind.locator('.api-sidebar-text'))).toBeCloseTo(126, 0);
  expect(await x(moduleRow.locator('.api-sidebar-name'))).toBeCloseTo((await x(partName('Modules'))) + 14, 0);
  expect(await x(typesKind.locator('.api-sidebar-text'))).toBeCloseTo((await x(partName('Types'))) + 14, 0);
  // An untagged plain row keeps the tag's 28px after the indent.
  const asset = part(s3, 'Constructs').getByRole('link', { name: 'Asset', exact: true });
  expect(await x(asset.locator('.api-sidebar-name'))).toBeCloseTo((await x(partName('Constructs'))) + 14 + 28, 0);

  // One size; the level shows in weight and ink, each level no heavier than the one above it. Off hover.
  await page.mouse.move(0, 0);
  const sub = 'rgb(66, 70, 80)';
  const levels: [ReturnType<Page['locator']>, string, string][] = [
    [service(page, 'S3').locator(':scope > .api-sidebar-group > .api-sidebar-text'), '600', 'rgb(15, 20, 26)'],
    [service(page, 'S3').locator(':scope > .api-sidebar-group > .api-sidebar-count'), '400', sub],
    [resources.locator('.api-sidebar-part-title'), '600', sub],
    [resources.locator('.api-sidebar-part-title .api-sidebar-count'), '400', sub],
    [bucket.locator('.api-sidebar-text'), '500', sub],
    [bucket.locator('.api-sidebar-count'), '400', sub],
    [kind, '500', sub],
    [typesKind, '500', sub],
    [l2.locator('.api-sidebar-name'), '400', sub],
    [moduleRow.locator('.api-sidebar-count'), '400', sub],
  ];
  for (const [el, weight, color] of levels) {
    await expect(el).toHaveCSS('font-size', '14px');
    await expect(el).toHaveCSS('font-weight', weight);
    await expect(el).toHaveCSS('color', color);
  }
  await typesKind.click();
  await expect(typesKind.locator('xpath=..').getByRole('link').first()).toHaveCSS('font-size', '14px');
  // While filtering, a group's match count is the rows' size too.
  await page.getByRole('textbox', { name: 'Filter navigation in the sidebar' }).fill('bucket');
  const s3Group = list(page).getByRole('button', { name: /^S3, / }).first();
  await expect(s3Group.locator('.api-sidebar-count')).toHaveCSS('font-size', '14px');
});

for (const [density, indent] of [
  ['compact', 12],
  ['spacious', 16],
] as const) {
  test(`at the ${density} density a fold row starts one ${indent}px indent right of its part heading`, async ({ page }) => {
    await page.addInitScript((value) => window.localStorage.setItem('cdk-docs-density', value), density);
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-density', density);
    const constructs = part(service(page, 'SQS'), 'Resources');
    const heading = (await constructs.locator('.api-sidebar-part-name').boundingBox())!;
    const row = (await folds(constructs).first().locator('.api-sidebar-text').boundingBox())!;
    expect(row.x - heading.x).toBeCloseTo(indent, 0);
    // Every level takes the density's row size.
    const size = density === 'spacious' ? '15px' : '14px';
    for (const el of [
      constructs.locator('.api-sidebar-part-title'),
      constructs.locator('.api-sidebar-part-title .api-sidebar-count'),
      folds(constructs).first().locator('.api-sidebar-text'),
      folds(constructs).first().locator('.api-sidebar-count'),
    ]) {
      await expect(el).toHaveCSS('font-size', size);
    }
  });
}

test('at the spacious density the Packages module names and the Framework fold row names are 15px', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('cdk-docs-density', 'spacious');
    window.localStorage.setItem('cdk-docs-explorer-preview', 'on');
  });
  for (const view of ['packages', 'framework'] as const) {
    await page.addInitScript((value) => window.localStorage.setItem('cdk-docs-explorer-view', value), view);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(QUEUE_PAGE);
    await expect(page.locator('html')).toHaveAttribute('data-density', 'spacious');
    const name =
      view === 'packages'
        ? page
          .getByRole('navigation', { name: 'Packages', exact: true })
          .locator('.api-sidebar-item[data-package-module] > .api-sidebar-group > .api-sidebar-text')
          .first()
        : page
          .getByRole('navigation', { name: 'Framework', exact: true })
          .getByRole('button', { name: /^Core, / })
          .locator('.api-sidebar-text');
    await expect(name).toHaveCSS('font-size', '15px');
  }
});

// The rows some served `facts` count under some settings, summed the way the client sums them.
const sumUnder = (facts: string, settings: FilterSettings) =>
  sumFactCounts(decodeFactCounts(facts), (key) => keepsFact(key, settings));
// What a service row counts under some settings, read from the served skeleton.
const counted = (name: string, settings: FilterSettings): number => {
  const section = servedServices().find((s) => s.text === name);
  if (!section) throw new Error(`no ${name} service in the fixture's skeleton`);
  return sumUnder(section.facts, settings);
};
// The first service of the skeleton that `pick` accepts, so the case follows the fixture's CDK release.
const pickService = (pick: (facts: string) => boolean, why: string): string => {
  const found = servedServices().find((s) => pick(s.facts));
  if (!found) throw new Error(`the fixture's skeleton has no service ${why}`);
  return found.text;
};
// A service row's accessible name with its count: `S3, 88 constructs and types`, `OpenSearch, 1 construct or type`.
const named = (name: string, n: number) => `${name}, ${n} ${n === 1 ? 'construct or type' : 'constructs and types'}`;
// A service name as a literal part of a pattern (`EKS (legacy)`).
const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DEFAULTS = DEFAULT_FILTER_SETTINGS;
const ONLY_L2S: FilterSettings = { ...DEFAULTS, constructs: 'l2' };
const WITH_HELPERS: FilterSettings = { ...DEFAULTS, helperTypes: true };
const WITH_DEPRECATED: FilterSettings = { ...DEFAULTS, deprecated: true };

test('a service row counts the rows listed under it, and a service with nothing to count is not listed', async ({ page }) => {
  await open(page, QUEUE_PAGE, JSON.stringify(ONLY_L2S));
  const row = (name: string) => list(page).getByRole('button', { name: new RegExp(`^${name}, `) });
  // Closed and open, S3 reads the construct and type rows it lists.
  const s3 = counted('S3', ONLY_L2S);
  await expect(row('S3')).toHaveAccessibleName(named('S3', s3));
  await row('S3').click();
  await expect(row('S3')).toHaveAttribute('aria-expanded', 'true');
  await expect(row('S3')).toHaveAccessibleName(named('S3', s3));
  const item = service(page, 'S3');
  for (let closed = item.locator('.api-sidebar-group[aria-expanded="false"]'); await closed.count(); ) {
    await closed.first().click();
  }
  // Every link but Overview, the module rows and the kind groups' `Type index` rows (listed, not counted; their
  // links come from the served chunk) is a construct or type row.
  const s3Chunk = servedChunk<SidebarRowNode>(servedServices().find((s) => s.text === 'S3')!.chunk);
  const typeIndex = new Set(
    [...serviceRows(s3Chunk).kinds.values()].flat().filter((leaf) => !leaf.kind).map((leaf) => leaf.link),
  );
  const modules = part(item, 'Modules').getByRole('link');
  const hrefs = await item.getByRole('link').evaluateAll((els) =>
    els.filter((el) => !el.closest('[data-part="Modules"]')).map((el) => el.getAttribute('href') ?? ''),
  );
  const rows = hrefs.filter(
    (href) => !/-readme(\.html)?$/.test(href) && !typeIndex.has(href.replace(/\.html$/, '')),
  );
  expect(rows).toHaveLength(s3);
  // A module row counts the listed rows of its module.
  expect(await modules.count()).toBeGreaterThan(0);
  for (const link of await modules.all()) {
    const id = /([^/]+)-readme/.exec((await link.getAttribute('href')) ?? '')![1];
    const n = rows.filter((href) => href.includes(`/${id}.`)).length;
    expect(n).toBeGreaterThan(0);
    await expect(link).toHaveAccessibleName(new RegExp(`, ${n} types?$`));
  }
});

test('a service with nothing to count under Show only L2s is listed only while it has rows', async ({ page }) => {
  const none = pickService(
    (facts) => sumUnder(facts, ONLY_L2S) === 0 && sumUnder(facts, DEFAULTS) > 0,
    'listed under the defaults with nothing left under Show only L2s',
  );
  await open(page);
  const row = list(page).getByRole('button', { name: new RegExp(`^${escaped(none)}(, |$)`) });
  await expect(row).toHaveAccessibleName(named(none, counted(none, DEFAULTS)));
  await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [SETTINGS_KEY, JSON.stringify(ONLY_L2S)] as const);
  await page.reload();
  // The list is back, with S3 reading its Show only L2s count, before the absence is checked.
  await expect(list(page)).toBeVisible();
  const s3 = list(page).getByRole('button', { name: /^S3, / });
  await expect(s3).toHaveAccessibleName(named('S3', counted('S3', ONLY_L2S)));
  await expect(row).toHaveCount(0);
});

const shown = (page: Page, settings: FilterSettings) =>
  page.evaluate(
    ([key, value]) => window.localStorage.setItem(key, value),
    [SETTINGS_KEY, JSON.stringify(settings)] as const,
  );

test('a service of only helper types is listed once they are shown', async ({ page }) => {
  const helperOnly = pickService(
    (facts) => sumUnder(facts, DEFAULTS) === 0 && sumUnder(facts, WITH_HELPERS) > 0,
    'of only helper types',
  );
  await open(page);
  const row = (name: string) => list(page).getByRole('button', { name: new RegExp(`^${escaped(name)}(, |$)`) });
  // A closed service row reads the rows its skeleton counts under the settings; the list is there before the absence
  // is checked.
  await expect(list(page)).toBeVisible();
  for (const name of ['S3', 'SNS', 'Lambda']) {
    await expect(row(name)).toHaveAccessibleName(named(name, counted(name, DEFAULTS)));
  }
  await expect(row(helperOnly)).toHaveCount(0);
  await shown(page, WITH_HELPERS);
  await page.reload();
  await expect(list(page)).toBeVisible();
  await expect(row(helperOnly)).toHaveAccessibleName(named(helperOnly, counted(helperOnly, WITH_HELPERS)));
});

test('a module row whose rows only Show deprecated keeps is listed only once deprecated rows are shown', async ({ page }) => {
  // The first service of the served data with such a module, so the case follows the fixture's CDK release.
  const pick = servedServices().flatMap((section) => {
    const { overviews, constructs, kinds } = serviceRows(servedChunk<SidebarRowNode>(section.chunk));
    const typed = [
      ...constructs.map((leaf) => ({ leaf, kind: undefined as string | undefined })),
      ...[...kinds].flatMap(([kind, leaves]) => leaves.map((leaf) => ({ leaf, kind }))),
    ].filter(({ leaf }) => leaf.kind !== undefined);
    // The main module's overview is the service's Overview row, not a module row: the `aws-cdk-lib` module with the
    // shortest page id, else the first overview.
    const ids = overviews.map((overview) => rowPageId(overview.link));
    const lib = ids.filter((id) => id.startsWith('aws-cdk-lib.')).sort((a, b) => a.length - b.length)[0];
    const main = lib ?? ids[0];
    const id = ids
      .filter((moduleId) => moduleId !== main)
      .find((moduleId) => {
        const own = typed.filter(({ leaf }) => rowPageId(leaf.link).startsWith(`${moduleId}.`));
        return own.length > 0 && own.every(({ leaf, kind }) => !keepsRow(leaf, kind, DEFAULTS))
          && own.some(({ leaf, kind }) => keepsRow(leaf, kind, WITH_DEPRECATED));
      });
    return id ? [{ service: section.text, module: moduleRowText(id) }] : [];
  })[0];
  test.skip(!pick, 'the fixture has no module whose rows only Show deprecated keeps');
  const { service: name, module } = pick!;
  await open(page);
  const row = list(page).getByRole('button', { name: new RegExp(`^${escaped(name)}, `) });
  await row.scrollIntoViewIfNeeded();
  await row.click();
  const modules = part(service(page, name), 'Modules');
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  // The open service lists its rows before the absence is checked.
  await expect(service(page, name).getByRole('link').first()).toBeVisible();
  await expect(modules.getByRole('link', { name: new RegExp(`^${escaped(module)}(, |$)`) })).toHaveCount(0);
  await shown(page, WITH_DEPRECATED);
  await page.reload();
  // The service stays open across the reload.
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(modules.getByRole('link', { name: new RegExp(`^${escaped(module)}, \\d+ types?$`) })).toBeVisible();
});

test('on its own page, a module row the settings leave no row stays, with no number', async ({ page }) => {
  // With experimental rows hidden, the CodeStar alpha module has no row left to count.
  const STABLE = JSON.stringify({ constructs: 'all', deprecated: false, experimental: false, helperTypes: false });
  const name = '@aws-cdk/aws-codestar-alpha';
  await open(page, QUEUE_PAGE, STABLE);
  const codestar = list(page).getByRole('button', { name: /^CodeStar, / });
  await codestar.scrollIntoViewIfNeeded();
  await codestar.click();
  await expect(codestar).toHaveAttribute('aria-expanded', 'true');
  await expect(service(page, 'CodeStar').getByRole('link').first()).toBeVisible();
  await expect(service(page, 'CodeStar').getByRole('link', { name: new RegExp(`^${name}`) })).toHaveCount(0);

  // Its own page opens CodeStar once the chunk lands, and lists the row with no count.
  await page.goto('/v2/docs/@aws-cdk_aws-codestar-alpha-readme.html');
  await expect(codestar).toHaveAttribute('aria-expanded', 'true');
  const row = part(service(page, 'CodeStar'), 'Modules').getByRole('link', { name: new RegExp(`^${name}`) });
  await expect(row).toBeVisible();
  await expect(row).toHaveAccessibleName(name);
  await expect(row).toHaveAttribute('aria-current', 'page');
  await expect(row.locator('.api-sidebar-count')).toHaveCount(0);
});

test("the current page's service with nothing to count stays as a closed row with no number, and a press fetches it", async ({ page }) => {
  // SQS made into a service with only its Overview: no row to count in the skeleton or in its chunk.
  await page.route(/\/api-sidebar\/sidebar\.[0-9a-f]+\.js/, async (route) => {
    const skeleton = await (await route.fetch()).json();
    for (const root of skeleton) for (const section of root.items) if (section.text === 'SQS') section.facts = '';
    await route.fulfill({ json: skeleton });
  });
  let fail = true;
  await page.route(/\/api-sidebar\/chunks\/sqs\.[0-9a-f]+\.js/, async (route) => {
    if (fail) return route.abort();
    const items = await (await route.fetch()).json();
    const overviews = items.filter((node: { kind?: string; items?: unknown }) => !node.kind && !node.items);
    return route.fulfill({ json: overviews });
  });
  await open(page, SQS_OVERVIEW_PAGE);
  const sqs = list(page).getByRole('button', { name: 'SQS', exact: true });
  await expect(sqs).toHaveAttribute('aria-expanded', 'false');
  await expect(sqs.locator('.api-sidebar-count')).toHaveCount(0);
  // SNS, which has rows, still reads its count.
  await expect(list(page).getByRole('button', { name: /^SNS, \d+ constructs and types$/ })).toHaveCount(1);

  fail = false;
  await sqs.click();
  await expect(sqs).toHaveAttribute('aria-expanded', 'true');
  const item = list(page)
    .locator(':scope > .api-sidebar-list > .api-sidebar-item')
    .filter({ has: page.getByRole('button', { name: 'SQS', exact: true }) });
  await expect(item.getByRole('link')).toHaveCount(1);
  await expect(item.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  await expect(sqs).toHaveAccessibleName('SQS');
  await expect(sqs.locator('.api-sidebar-count')).toHaveCount(0);
});

test("a service kept for the current page stays listed and focused once its chunk lands without the page's row", async ({ page }) => {
  // SQS with nothing to count, and a chunk that lists no row at all, so no row of it holds the current page.
  await page.route(/\/api-sidebar\/sidebar\.[0-9a-f]+\.js/, async (route) => {
    const skeleton = await (await route.fetch()).json();
    for (const root of skeleton) for (const section of root.items) if (section.text === 'SQS') section.facts = '';
    await route.fulfill({ json: skeleton });
  });
  let fail = true;
  await page.route(/\/api-sidebar\/chunks\/sqs\.[0-9a-f]+\.js/, (route) => (fail ? route.abort() : route.fulfill({ json: [] })));
  await open(page, SQS_OVERVIEW_PAGE);
  const sqs = list(page).getByRole('button', { name: 'SQS', exact: true });
  await expect(sqs).toHaveAttribute('aria-expanded', 'false');
  fail = false;
  await sqs.focus();
  await page.keyboard.press('Enter');
  await expect(sqs).toHaveAttribute('aria-expanded', 'true');
  await expect(sqs).toBeFocused();
  await expect(sqs.locator('.api-sidebar-count')).toHaveCount(0);
});
