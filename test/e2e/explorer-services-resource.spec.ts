import { expect, test, type Page } from '@playwright/test';
import { QUEUE_PAGE, QUEUE_PROPS_PAGE } from './fixture.js';

/**
 * In an open service the Services view lists a fold row per CloudFormation resource under `Constructs`, each holding
 * the constructs that represent it and its type kind groups, and a plain row for every other construct. The fixture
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
    .filter({ has: page.getByRole('button', { name: new RegExp(`^${name}, `) }) });
const part = (item: ReturnType<Page['locator']>, name: string) => item.locator(`.api-sidebar-part[data-part="${name}"]`);
const folds = (constructs: ReturnType<Page['locator']>) =>
  constructs.locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-group');
const countOf = async (row: ReturnType<Page['locator']>) =>
  Number.parseInt((await row.locator('.api-sidebar-count').textContent()) ?? '', 10);
const painted = async (rows: ReturnType<Page['locator']>) =>
  (await rows.locator('.api-sidebar-text').allTextContents()).map((text) => text.replace(/,$/, ''));

test('an open service lists a fold row per resource, the best level first, and the current page opens its fold', async ({ page }) => {
  await open(page);
  const constructs = part(service(page, 'SQS'), 'Constructs');
  // L2 resources first, then the L1-only one, A to Z inside each; the abstract QueueBase is inside Queue.
  expect(await painted(folds(constructs))).toEqual(['Queue', 'QueuePolicy', 'QueueInlinePolicy']);
  const queue = folds(constructs).first();
  await expect(queue).toHaveAccessibleName('Queue, 3 constructs');
  await expect(folds(constructs).nth(1)).toHaveAccessibleName('QueuePolicy, 2 constructs');
  await expect(queue).toHaveAttribute('aria-expanded', 'true');
  for (const fold of (await folds(constructs).all()).slice(1)) await expect(fold).toHaveAttribute('aria-expanded', 'false');
  // The part counts the constructs of the service, as the closed service row does.
  await expect(constructs.locator('.api-sidebar-part-title .api-sidebar-count')).toHaveText(/^6\b/);
  await expect(service(page, 'SQS').getByRole('button', { name: /^SQS, / })).toHaveAccessibleName('SQS, 6 constructs');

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
  const queue = folds(part(sqs, 'Constructs')).first();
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
  const constructs = part(service(page, 'SQS'), 'Constructs');
  const policy = folds(constructs).filter({ hasText: /^QueuePolicy,/ });
  await policy.click();
  await expect(policy).toHaveAttribute('aria-expanded', 'true');
  await expect(service(page, 'SQS').getByRole('link', { name: 'QueuePolicy (L2 construct)' })).toBeVisible();
  await page.reload();
  await expect(folds(part(service(page, 'SQS'), 'Constructs')).filter({ hasText: /^QueuePolicy,/ })).toHaveAttribute('aria-expanded', 'true');
});

test('a service with one resource lists its constructs without a fold row', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /^Polly, / }).click();
  const polly = service(page, 'Polly');
  const constructs = part(polly, 'Constructs');
  await expect(constructs.getByRole('link', { name: 'CfnLexicon (L1 construct)' })).toBeVisible();
  await expect(folds(constructs)).toHaveCount(0);
  // All its types are in the Types part.
  expect(await painted(part(polly, 'Types').locator('[data-kind-group] > .api-sidebar-group'))).toEqual(['Mixins']);
});

test('on a phone the drawer lists the same folds', async ({ page }) => {
  await open(page, QUEUE_PAGE, undefined, { width: 375, height: 800 });
  await page.locator('.VPLocalNav button.menu').click();
  const constructs = part(service(page, 'SQS'), 'Constructs');
  expect(await painted(folds(constructs))).toEqual(['Queue', 'QueuePolicy', 'QueueInlinePolicy']);
  await expect(folds(constructs).first()).toHaveAttribute('aria-expanded', 'true');
  // A type row inside the fold's kind group stays inside the drawer.
  const queue = folds(constructs).first().locator('xpath=..');
  await queue.getByRole('button', { name: /^Mixins, / }).click();
  const box = (await queue.getByRole('link').last().boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  // A plain row beside folds keeps its indented name inside the drawer.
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
  const queue = folds(part(sqs, 'Constructs')).first().locator('xpath=..');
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
  const queue = folds(part(sqs, 'Constructs')).first().locator('xpath=..');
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

test('S3 lists its resource folds and its plain rows in one level order, with BucketBase inside Bucket', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /^S3, / }).click();
  const constructs = part(service(page, 'S3'), 'Constructs');
  const rows = constructs.locator(':scope > .api-sidebar-list > .api-sidebar-item > :is(.api-sidebar-group, .api-sidebar-link)');
  await expect(rows.first()).toBeVisible();
  const names = (await rows.locator(':scope > .api-sidebar-text, :scope > .api-sidebar-name').allTextContents()).map((t) => t.replace(/,$/, ''));
  // The L2 folds first, then the L1-only folds, then the plain rows without a level.
  expect(names.slice(0, 2)).toEqual(['Bucket', 'BucketPolicy']);
  const foldNames = await painted(folds(constructs));
  expect(foldNames.length).toBeGreaterThan(2);
  const lastFold = Math.max(...foldNames.map((name) => names.indexOf(name)));
  for (const plain of ['Asset', 'BucketDeployment', 'DeployTimeSubstitutedFile']) {
    expect(names.indexOf(plain)).toBeGreaterThan(lastFold);
  }
  // A plain row draws no nesting guide of the fold column: its guide is the same as a fold row's.
  // The last fold sits right above the plain rows.
  const storageLensGroup = folds(constructs).last();
  await storageLensGroup.click();
  const guideWidth = (row: ReturnType<Page['locator']>) => row.evaluate((el) => getComputedStyle(el, '::before').width);
  const asset = constructs.getByRole('link', { name: 'Asset', exact: true });
  expect(await guideWidth(asset)).toBe(await guideWidth(storageLensGroup));
  // Its name still starts where a construct's name inside a fold does.
  const inFold = storageLensGroup.locator('xpath=..').getByRole('link').first();
  const nameX = async (row: ReturnType<Page['locator']>) => (await row.locator('.api-sidebar-name').boundingBox())!.x;
  expect(await nameX(asset)).toBeCloseTo(await nameX(inFold), 0);
  const bucket = constructs.getByRole('button', { name: /^Bucket, \d+ constructs$/ });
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
  const fold = constructs.getByRole('button', { name: /^Service, \d+ constructs$/ });
  await fold.click();
  const names = await fold.locator('xpath=..').getByRole('link').locator('.api-sidebar-name').allTextContents();
  // The abstract base and the L1 join the fold, whatever else a release adds; the count is the constructs listed.
  expect(names).toEqual(expect.arrayContaining(['BaseService', 'CfnService']));
  expect(names.length).toBe(await countOf(fold));
  // A tagged plain row (an L3 pattern) starts its tag where a construct's tag inside a fold does.
  const tagged = constructs
    .locator(':scope > .api-sidebar-list > .api-sidebar-item > .api-sidebar-link')
    .filter({ has: page.locator('.api-sidebar-level') })
    .first();
  await expect(tagged).toBeVisible();
  const inFold = fold.locator('xpath=..').getByRole('link').first();
  expect((await tagged.locator('.api-sidebar-name').boundingBox())!.x)
    .toBeCloseTo((await inFold.locator('.api-sidebar-name').boundingBox())!.x, 0);
});

test.describe('filter results in the Services view', () => {
  const filter = (page: Page) => page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
  const nameX = async (row: ReturnType<Page['locator']>) => (await row.locator('.api-sidebar-name').boundingBox())!.x;

  test('a service lists its matches in the parts, fold rows and kind groups of the list, with short names', async ({ page }) => {
    await open(page, QUEUE_PAGE, HELPER_TYPES);
    await filter(page).fill('s3');
    const amplify = service(page, 'Amplifygen3');
    await expect(amplify).toBeVisible();
    const app = folds(part(amplify, 'Constructs')).filter({ hasText: /^App,/ });
    await expect(app).toHaveAttribute('aria-expanded', 'true');
    const structs = app.locator('xpath=..').getByRole('button', { name: /^Structs, / });
    await expect(structs).toHaveAttribute('aria-expanded', 'true');
    const rows = structs.locator('xpath=..').getByRole('link');
    expect(await rows.locator('.api-sidebar-name').allTextContents()).toEqual([
      'AccessLogS3ConfigProperty',
      'DatabaseS3ConfigProperty',
      'WafS3ConfigProperty',
    ]);
    await expect(rows.first().locator('mark')).toHaveText('S3');
    await expect(structs).toHaveAccessibleName('Structs, 3 types');
    const constructs = part(amplify, 'Constructs');
    const heading = constructs.getByRole('button', { name: /^Constructs, \d+ matches$/ });
    expect(await countOf(heading)).toBe(await constructs.getByRole('link').count());
    expect(await countOf(app)).toBe(await app.locator('xpath=..').getByRole('link').count());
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
    const constructs = part(service(page, 'S3'), 'Constructs');
    const bucket = folds(constructs).filter({ hasText: /^Bucket,/ });
    await expect(bucket).toHaveAttribute('aria-expanded', 'false');
    await bucket.click();
    await expect(bucket).toHaveAttribute('aria-expanded', 'true');
    await bucket.click();
    await expect(bucket).toHaveAttribute('aria-expanded', 'false');
    const policy = folds(constructs).filter({ hasText: /^BucketPolicy,/ });
    await expect(policy).toHaveAttribute('aria-expanded', 'true');
    await policy.click();
    await expect(policy).toHaveAttribute('aria-expanded', 'false');
  });

  test('a result row starts where the same row of the list starts', async ({ page }) => {
    await open(page, QUEUE_PROPS_PAGE, HELPER_TYPES);
    const sqs = service(page, 'SQS');
    const row = sqs.getByRole('link', { name: 'QueueProps', exact: true });
    await expect(row).toBeVisible();
    const inList = await nameX(row);
    await filter(page).fill('queue');
    const result = service(page, 'SQS').getByRole('link', { name: 'QueueProps', exact: true });
    await expect(result).toBeVisible();
    expect(await nameX(result)).toBe(inList);
  });

  test('a plain construct row beside folds starts where it starts in the list, with no fold left in the result', async ({ page }) => {
    await open(page, QUEUE_PAGE, HELPER_TYPES);
    await page.getByRole('button', { name: /^S3, / }).click();
    const inList = await nameX(part(service(page, 'S3'), 'Constructs').getByRole('link', { name: 'Asset', exact: true }));
    await filter(page).fill('asset');
    const result = service(page, 'S3').getByRole('link', { name: 'Asset', exact: true });
    await expect(result).toBeVisible();
    await expect(folds(part(service(page, 'S3'), 'Constructs'))).toHaveCount(0);
    expect(await nameX(result)).toBe(inList);
  });
});
