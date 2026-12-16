import { expect, test, type Page } from '@playwright/test';
import { CFN_QUEUE_PAGE, IQUEUE_PAGE, QUEUE_PAGE, SQS_OVERVIEW_PAGE, relatedPage } from './fixture.js';
import { relatedFileOf, type RelatedPage, type RelatedRow } from '../../src/related-rows.js';

const PREVIEW_KEY = 'cdk-docs-explorer-preview';
const VIEW_KEY = 'cdk-docs-explorer-view';
const SETTINGS_KEY = 'cdk-docs-explorer-filter-settings';
const EXPANDED_KEY = 'cdk-docs:sidebar-expanded:v1';
const DEAD_LETTER_QUEUE_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.DeadLetterQueue.html';
const QUEUE_ATTRIBUTES_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.QueueAttributes.html';
const QUEUE_BASE_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.QueueBase.html';
// The props of an L1 with no L2: its two related rows are that L1, so Show only L2s hides every row.
const L1_ONLY_PAGE = '/v2/docs/aws-cdk-lib.aws_sqs.CfnQueueInlinePolicyProps.html';
// Two rows that share a name under one sub-heading, as a related file would list them.
const SHARED_NAME_ROWS = ['aws-cdk-lib.aws_lambda_destinations', 'aws-cdk-lib.aws_s3_notifications'].map((note) => ({
  text: 'SqsDestination', link: `/v2/docs/${note}.SqsDestination`, note,
}));
async function routeSharedName(page: Page) {
  await page.route('**/api-sidebar/related/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      'aws-cdk-lib.aws_sqs.Queue': {
        name: 'Queue', namespace: 'aws-cdk-lib.aws_sqs', works: [{ text: 'Lambda', items: SHARED_NAME_ROWS }],
      },
    }),
  }));
}

// Opens a page with the preview on and the Related view selected, as a reader who picked it earlier.
async function open(page: Page, path = QUEUE_PAGE, settings?: Record<string, unknown>) {
  await page.addInitScript(
    ([previewKey, viewKey, settingsKey, stored]) => {
      window.localStorage.setItem(previewKey!, 'on');
      if (!window.localStorage.getItem(viewKey!)) window.localStorage.setItem(viewKey!, 'related');
      if (stored && !window.localStorage.getItem(settingsKey!)) window.localStorage.setItem(settingsKey!, stored);
    },
    [PREVIEW_KEY, VIEW_KEY, SETTINGS_KEY, settings ? JSON.stringify(settings) : ''],
  );
  await page.goto(path);
  const accept = page.getByRole('button', { name: 'Accept' });
  if (await accept.count()) await accept.first().click();
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Sidebar views' });
const list = (page: Page) => page.locator('.api-sidebar');
const fold = (page: Page, name: string | RegExp) => list(page).getByRole('button', { name });
const row = (page: Page, name: string) => list(page).getByRole('link', { name, exact: true });
const filter = (page: Page) => page.locator('.VPSidebar .nav-filter-input');
const line = (page: Page) => list(page).locator('.related-line');
// The fold rows in view order, each as its accessible name.
const folds = (page: Page) =>
  list(page)
    .locator('.api-sidebar-group')
    .evaluateAll((els) =>
      els.map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').replace(/,(?=\d)/, ', ').trim()),
    );
const rowsUnder = (page: Page, name: string | RegExp) =>
  fold(page, name).locator('xpath=..').locator('.api-sidebar-link .api-sidebar-name').allInnerTexts();
// A fold row by its heading alone, whatever its count says.
const foldOf = (page: Page, heading: string) =>
  fold(page, new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, `));
const types = (count: number) => `${count} type${count === 1 ? '' : 's'}`;
// A row's accessible name: its name, its level badge, and the Preview tag of an experimental row.
const rowName = (item: RelatedRow) =>
  `${item.text}${item.level ? ` (${item.level} construct)` : ''}${item.stability === 'experimental' ? ', preview' : ''}`;
const isExperimental = (item: RelatedRow) => item.stability === 'experimental';
// Which of Queue's related types are experimental changes between CDK releases, so these tests read them from the
// fixture's data.
const queueRelated = () => relatedPage('aws-cdk-lib.aws_sqs.Queue');
// A CDK release can add a service integration or an interface to Queue, so the tests below read the rows and counts
// they expect from the same data. The default settings show every row but a deprecated one.
const shown = (rows: readonly RelatedRow[] = []) => rows.filter((item) => item.stability !== 'deprecated');
const serviceRows = (related: RelatedPage) => (related.works ?? []).flatMap((service) => shown(service.items));
// Service sub-headings start open while the group holds 12 rows or fewer.
const startsOpen = (related: RelatedPage) => serviceRows(related).length <= 12;
const serviceFold = (related: RelatedPage, text: string) =>
  `${text}, ${types(shown(related.works!.find((service) => service.text === text)!.items).length)}`;
const matches = (count: number) => `${count} match${count === 1 ? '' : 'es'}`;
// The sub-headings a filter text keeps: each with the rows that hold it, or all its rows when its own name does.
const serviceMatches = (related: RelatedPage, text: string) =>
  (related.works ?? [])
    .map((service) => ({
      text: service.text,
      items: shown(service.items).filter((item) => `${service.text} ${item.text}`.toLowerCase().includes(text)),
    }))
    .filter((service) => service.items.length > 0);
const matchCount = (related: RelatedPage, text: string) =>
  matches(serviceMatches(related, text).reduce((sum, service) => sum + service.items.length, 0));
const matchFolds = (related: RelatedPage, text: string) => [
  `Works with other services, ${matchCount(related, text)}`,
  ...serviceMatches(related, text).map((service) => `${service.text}, ${matches(service.items.length)}`),
];

test.describe('explorer related view from 960px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the rail has a Related button after Packages, with its glyph, its name as a tooltip and a pressed state', async ({
    page,
  }) => {
    await open(page);
    const names = await rail(page).locator('.explorer-rail-button .explorer-rail-label').allInnerTexts();
    expect(names.map((name) => name.trim()).slice(0, 5)).toEqual([
      'Favorites', 'Services', 'Framework', 'Packages', 'Related',
    ]);
    const related = rail(page).getByRole('button', { name: 'Related', exact: true });
    await expect(related).toBeEnabled();
    await expect(related).toHaveAttribute('aria-pressed', 'true');
    await expect(related).toHaveClass(/\bselected\b/);
    const icon = related.locator('.explorer-rail-icon');
    await expect(icon).toHaveClass(/\bglyph-related\b/);
    expect(await icon.evaluate((el) => getComputedStyle(el).getPropertyValue('--glyph'))).toContain('waypoints');
    expect(await icon.evaluate((el) => el.getBoundingClientRect().width)).toBe(20);
    // Same size and place in the column as the view above it.
    const box = (await related.boundingBox())!;
    const above = (await rail(page).getByRole('button', { name: 'Packages', exact: true }).boundingBox())!;
    expect({ width: box.width, height: box.height, x: box.x }).toEqual({ width: 40, height: 40, x: above.x });
    expect(box.y - (above.y + above.height)).toBe(4);
    await related.hover();
    await expect(page.locator('.explorer-rail-tooltip:popover-open')).toHaveText('Related');
  });

  test('on Queue the view shows the name over the namespace and three groups with their counts', async ({ page }) => {
    const related = queueRelated();
    const implemented = shown(related.implements).map((item) => item.text);
    // The hierarchy count below sums Extends and Implements, the only hierarchy sub-headings Queue has.
    expect([related.extendedBy, related.extendedByCount, related.propsUsers]).toEqual([undefined, undefined, undefined]);
    await open(page);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to Queue');
    await expect(list(page).locator('.api-sidebar-library-id')).toHaveText('aws-cdk-lib.aws_sqs');
    await expect(page.getByRole('navigation', { name: 'Related', exact: true })).toBeVisible();
    await expect(fold(page, 'Same resource, 3 types')).toHaveAttribute('aria-expanded', 'true');
    await expect(fold(page, `Works with other services, ${types(serviceRows(related).length)}`))
      .toHaveAttribute('aria-expanded', 'true');
    const hierarchy = shown(related.extends).length + implemented.length;
    await expect(fold(page, `Type hierarchy, ${types(hierarchy)}`)).toHaveAttribute('aria-expanded', 'true');
    expect(await rowsUnder(page, 'Same resource, 3 types')).toEqual(['CfnQueue', 'QueueProps', 'IQueue']);
    // A group's name and count are one size.
    for (const name of ['Same resource, 3 types', 'Extends, 3 types']) {
      await expect(fold(page, name).locator('.api-sidebar-count')).toHaveCSS('font-size', '14px');
    }
    expect(await rowsUnder(page, 'Extends, 3 types')).toEqual(['QueueBase', 'Resource', 'Construct']);
    expect(await rowsUnder(page, `Implements, ${types(implemented.length)}`)).toEqual(implemented);
    expect(implemented).toEqual(expect.arrayContaining(['IQueue', 'IConstruct', 'IDependable']));
    // Type hierarchy is the last group, and the page's own type is not listed.
    const groups = (await folds(page)).filter((name) => /^(Same resource|Works with|Type hierarchy)/.test(name));
    expect(groups.map((name) => name.split(',')[0])).toEqual([
      'Same resource', 'Works with other services', 'Type hierarchy',
    ]);
    await expect(row(page, 'Queue')).toHaveCount(0);
    await expect(list(page).getByText(/\bmore\b/)).toHaveCount(0);
  });

  test('construct rows carry the level badge before the name, Preview rows their tag, and no row a kind tag', async ({
    page,
  }) => {
    await open(page);
    const cfn = row(page, 'CfnQueue (L1 construct)');
    await expect(cfn.locator('.api-sidebar-level')).toHaveAttribute('data-level', 'L1');
    const badge = (await cfn.locator('.api-sidebar-level').boundingBox())!;
    const name = (await cfn.locator('.api-sidebar-name').boundingBox())!;
    expect(badge.x + badge.width).toBeLessThanOrEqual(name.x);
    await expect(row(page, 'QueueBase (L2 construct)').locator('.api-sidebar-level')).toHaveAttribute('data-level', 'L2');
    // Rows with no level and no stability mark show their name alone.
    const plain = list(page).locator('.api-sidebar-link', { hasText: 'QueueProps' });
    await expect(plain.locator('.api-sidebar-level, .api-sidebar-tag')).toHaveCount(0);
    // The hierarchy groups are open, and the service sub-headings only while the group holds 12 rows or fewer, so
    // the first experimental row of the data is opened into view if it sits under a closed one.
    const related = queueRelated();
    const hierarchy = [related.same, related.extends, related.implements].flatMap((rows) => rows ?? []);
    const services = related.works ?? [];
    const servicesOpen = services.reduce((sum, s) => sum + s.items.length, 0) <= 12;
    const service = hierarchy.some(isExperimental) ? undefined : services.find((s) => s.items.some(isExperimental));
    test.skip(!hierarchy.some(isExperimental) && !service, 'no related type of Queue is experimental in this release');
    if (service && !servicesOpen) await foldOf(page, service.text).click();
    const preview = (hierarchy.find(isExperimental) ?? service!.items.find(isExperimental))!;
    await expect(row(page, rowName(preview)).first().locator('.api-sidebar-tag')).toHaveAttribute('data-tag', 'Preview');
    // Every experimental row in view carries the tag, and no other row a tag at all.
    const inView = [...hierarchy, ...(servicesOpen ? services.flatMap((s) => s.items) : service?.items ?? [])]
      .filter(isExperimental);
    expect(await list(page).locator('.api-sidebar-tag').evaluateAll((els) => els.map((el) => el.getAttribute('data-tag'))))
      .toEqual(inView.map(() => 'Preview'));
  });

  test('service rows start closed while their group holds more than 12 rows, and open at 12 or fewer', async ({
    page,
  }) => {
    const related = queueRelated();
    const expanded = String(startsOpen(related));
    // Hierarchy sub-headings are open while the hierarchy holds 12 rows or fewer: Queue has only Extends and Implements.
    expect([related.extendedBy, related.extendedByCount, related.propsUsers]).toEqual([undefined, undefined, undefined]);
    const hierarchyOpen = String(shown(related.extends).length + shown(related.implements).length <= 12);
    test.skip(expanded === hierarchyOpen, "Queue's service and hierarchy groups no longer sit on opposite sides of 12 rows");
    await open(page);
    // Each service row shows its count, and is closed while the services hold more than 12 rows.
    await expect(fold(page, serviceFold(related, 'Lambda'))).toHaveAttribute('aria-expanded', expanded);
    await expect(fold(page, serviceFold(related, 'SNS'))).toHaveAttribute('aria-expanded', expanded);
    await expect(row(page, 'SqsEventSource')).toHaveCount(startsOpen(related) ? 1 : 0);
    await expect(fold(page, 'Extends, 3 types')).toHaveAttribute('aria-expanded', hierarchyOpen);
    await expect(fold(page, /^Implements, /)).toHaveAttribute('aria-expanded', hierarchyOpen);
  });

  test('with Show experimental off the counts leave out experimental rows and the service rows follow them', async ({
    page,
  }) => {
    const related = queueRelated();
    const works = related.works ?? [];
    const experimental = [related.same, related.extends, related.implements, ...works.map((s) => s.items)]
      .flatMap((rows) => rows ?? [])
      .filter(isExperimental);
    test.skip(experimental.length === 0, 'no related type of Queue is experimental in this release');
    const kept = works.map((s) => ({ text: s.text, items: s.items.filter((r) => !isExperimental(r)) }));
    const left = kept.filter((s) => s.items.length > 0);
    const keptRows = left.reduce((sum, s) => sum + s.items.length, 0);
    await open(page, QUEUE_PAGE, { experimental: false });
    await expect(fold(page, `Works with other services, ${types(keptRows)}`)).toBeVisible();
    // The 12-row rule counts the rows the filter keeps.
    const first = left[0];
    await expect(fold(page, `${first.text}, ${types(first.items.length)}`))
      .toHaveAttribute('aria-expanded', keptRows <= 12 ? 'true' : 'false');
    if (keptRows <= 12) {
      expect(await rowsUnder(page, `${first.text}, ${types(first.items.length)}`)).toEqual(first.items.map((r) => r.text));
    }
    // A service with only experimental rows has no sub-heading, and no experimental row is listed.
    for (const gone of kept.filter((s) => s.items.length === 0)) {
      await expect(foldOf(page, gone.text)).toHaveCount(0);
    }
    for (const hidden of experimental) {
      await expect(row(page, rowName(hidden))).toHaveCount(0);
    }
    const implementsKept = (related.implements ?? []).filter((r) => !isExperimental(r)).length;
    await expect(fold(page, `Implements, ${types(implementsKept)}`)).toBeVisible();
  });

  test('Enter and Space toggle a fold row, and the fold is stored under a key that names the group', async ({
    page,
  }) => {
    const related = queueRelated();
    const opened = !startsOpen(related);
    await open(page);
    const lambda = fold(page, serviceFold(related, 'Lambda'));
    await expect(lambda).toHaveAttribute('aria-expanded', String(!opened));
    await lambda.focus();
    await page.keyboard.press('Enter');
    await expect(lambda).toHaveAttribute('aria-expanded', String(opened));
    await expect(row(page, 'SqsEventSource')).toHaveCount(opened ? 1 : 0);
    const same = fold(page, 'Same resource, 3 types');
    await same.focus();
    await page.keyboard.press('Space');
    await expect(same).toHaveAttribute('aria-expanded', 'false');
    const stored = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? '[]'), EXPANDED_KEY);
    expect(stored).toEqual(expect.arrayContaining([['related:works:Lambda', opened], ['related:same', false]]));
    // The same folds on another page: IQueue lists the same services and the same resource.
    const iqueue = relatedPage('aws-cdk-lib.aws_sqs.IQueue');
    await page.goto(IQUEUE_PAGE);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to IQueue');
    await expect(fold(page, serviceFold(iqueue, 'Lambda'))).toHaveAttribute('aria-expanded', String(opened));
    await expect(fold(page, serviceFold(iqueue, 'SNS'))).toHaveAttribute('aria-expanded', String(startsOpen(iqueue)));
    await expect(fold(page, 'Same resource, 3 types')).toHaveAttribute('aria-expanded', 'false');
  });

  test('a filter text keeps the rows that hold it, marks it, counts matches and stores no fold', async ({ page }) => {
    const related = queueRelated();
    const lambda = matchFolds(related, 'sqs').find((name) => name.startsWith('Lambda, '))!;
    // Lambda starts closed, as a reader left it, whatever the release's row count opens it to.
    const folded = [['related:works:Lambda', false]];
    await page.addInitScript(([key, stored]) => window.localStorage.setItem(key!, stored!), [EXPANDED_KEY, JSON.stringify(folded)]);
    await open(page);
    await expect(fold(page, serviceFold(related, 'Lambda'))).toHaveAttribute('aria-expanded', 'false');
    await filter(page).fill('sqs');
    await expect(page.locator('.filter-status-line')).toHaveText(matchCount(related, 'sqs'));
    expect(await folds(page)).toEqual(matchFolds(related, 'sqs'));
    // Every group with a match shows open, also one that starts closed without a filter.
    await expect(fold(page, lambda)).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).locator('.api-sidebar-link .api-sidebar-mark').first()).toHaveText('Sqs');
    // A fold made while filtering lasts until the filter ends and is not stored.
    await fold(page, lambda).click();
    await expect(fold(page, lambda)).toHaveAttribute('aria-expanded', 'false');
    await fold(page, lambda).click();
    await expect(fold(page, lambda)).toHaveAttribute('aria-expanded', 'true');
    expect(await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? '[]'), EXPANDED_KEY)).toEqual(folded);
    await filter(page).fill('');
    await expect(fold(page, 'Same resource, 3 types')).toBeVisible();
    await expect(fold(page, serviceFold(related, 'Lambda'))).toHaveAttribute('aria-expanded', 'false');
  });

  test('a service name keeps all its rows, the fixed names are not searched, and one letter does not filter', async ({
    page,
  }) => {
    const related = queueRelated();
    const lambda = serviceMatches(related, 'lambda').find((service) => service.text === 'Lambda')!;
    await open(page);
    await filter(page).fill('lambda');
    expect(await folds(page)).toEqual(matchFolds(related, 'lambda'));
    expect(await rowsUnder(page, `Lambda, ${matches(lambda.items.length)}`)).toEqual(lambda.items.map((item) => item.text));
    expect(lambda.items.map((item) => item.text)).toEqual(expect.arrayContaining(['SqsDestination', 'SqsEventSource']));
    for (const text of ['hierarchy', 'implements', 'zzz']) {
      await filter(page).fill(text);
      await expect(list(page).locator('.api-sidebar-status').first()).toHaveText('No matching entries');
      await expect(list(page).locator('.api-sidebar-group')).toHaveCount(0);
    }
    await filter(page).fill('q');
    await expect(fold(page, 'Same resource, 3 types')).toBeVisible();
  });

  test('Enter opens the first match in view order and the view stays open on the new page', async ({ page }) => {
    await open(page);
    await filter(page).fill('queue');
    // Same resource comes first in the view, so its first match is the target, not the best-ranked symbol.
    await expect(page.locator('.nav-filter-hint-button')).toContainText('CfnQueue');
    await filter(page).press('Enter');
    await expect(page).toHaveURL(new RegExp(`${CFN_QUEUE_PAGE.replace(/\./g, '\\.')}$`));
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to CfnQueue');
    await expect(rail(page).getByRole('button', { name: 'Related', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('following a row keeps the Related view open and shows the new page\'s relations', async ({ page }) => {
    await open(page);
    await row(page, 'QueueProps').click();
    await expect(page).toHaveURL(/aws-cdk-lib\.aws_sqs\.QueueProps\.html$/);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to QueueProps');
    expect(await rowsUnder(page, 'Same resource, 3 types')).toEqual(['Queue', 'CfnQueue', 'IQueue']);
    expect(await folds(page)).toEqual(['Same resource, 3 types', 'Type hierarchy, 1 type', 'Used as props by, 1 type']);
    await expect(row(page, 'Queue (L2 construct)')).toHaveCount(2);
  });

  test('a type lists the types with a property of it under Used as property in, its own service too', async ({ page }) => {
    // `QueueProps.deadLetterQueue` is a `DeadLetterQueue`.
    await open(page, DEAD_LETTER_QUEUE_PAGE);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to DeadLetterQueue');
    const used = foldOf(page, 'Used as property in');
    expect(await used.locator('xpath=..').locator('.api-sidebar-link .api-sidebar-name').allInnerTexts())
      .toContain('QueueProps');
    await used.locator('xpath=..').getByRole('link', { name: 'QueueProps', exact: true }).click();
    await expect(page).toHaveURL(/aws-cdk-lib\.aws_sqs\.QueueProps\.html$/);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to QueueProps');
  });

  test('a name that repeats under Used as property in shows its namespace', async ({ page }) => {
    // Which holders of IQueue share a name changes between CDK releases, so the rows come from the fixture's data.
    const noted = shown(relatedPage('aws-cdk-lib.aws_sqs.IQueue').usedAsProperty)
      .filter((item) => item.note && !item.level && !item.stability);
    test.skip(noted.length === 0, 'no name repeats under Used as property in on IQueue in this release');
    await open(page, IQUEUE_PAGE);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to IQueue');
    const used = foldOf(page, 'Used as property in');
    if ((await used.getAttribute('aria-expanded')) === 'false') await used.click();
    for (const item of noted) {
      await expect(used.locator('xpath=..').getByRole('link', { name: `${item.text} ${item.note}`, exact: true }))
        .toBeVisible();
    }
  });

  test('a base class lists its direct subclasses under Extended by, after Extends and Implements', async ({ page }) => {
    await open(page, QUEUE_BASE_PAGE);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to QueueBase');
    const hierarchy = (await folds(page)).filter((name) => /^(Extends|Implements|Extended by),/.test(name));
    expect(hierarchy.map((name) => name.split(',')[0])).toEqual(['Extends', 'Implements', 'Extended by']);
    expect(await rowsUnder(page, 'Extended by, 1 type')).toEqual(['Queue']);
    await fold(page, 'Extended by, 1 type').locator('xpath=..').getByRole('link').click();
    await expect(page).toHaveURL(/aws-cdk-lib\.aws_sqs\.Queue\.html$/);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to Queue');
    await expect(fold(page, /^Extended by,/)).toHaveCount(0);
  });

  test('a class that is no resource names its first group for the struct its constructor takes', async ({ page }) => {
    await open(page, QUEUE_BASE_PAGE);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to QueueBase');
    await expect(fold(page, 'Constructor parameter, 1 type')).toHaveAttribute('aria-expanded', 'true');
    expect(await rowsUnder(page, 'Constructor parameter, 1 type')).toEqual(['ResourceProps']);
    await expect(foldOf(page, 'Same resource')).toHaveCount(0);
    await filter(page).fill('props');
    await expect(fold(page, `Constructor parameter, ${matches(1)}`)).toHaveAttribute('aria-expanded', 'true');
    expect(await rowsUnder(page, `Constructor parameter, ${matches(1)}`)).toEqual(['ResourceProps']);
  });

  test('a class with too many subclasses shows their count and one line that is no link', async ({ page }) => {
    // The fixture has no page of a class above the limit, so the page's file says Queue is one.
    await page.route('**/api-sidebar/related/**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        'aws-cdk-lib.aws_sqs.Queue': {
          name: 'Queue', namespace: 'aws-cdk-lib.aws_sqs', extendedByCount: { lsn: 1966, ldn: 4 },
        },
      }),
    }));
    await open(page);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to Queue');
    // The deprecated ones are not counted under the default settings, and one line keeps the fold open.
    const extendedBy = fold(page, 'Extended by, 1966 types');
    await expect(extendedBy).toHaveAttribute('aria-expanded', 'true');
    const under = extendedBy.locator('xpath=..');
    const tooMany = under.locator('.api-sidebar-line');
    await expect(tooMany).toHaveText('Too many to list (1,966 subclasses)');
    await expect(under.getByRole('link')).toHaveCount(0);
    // Drawn like a row, but hovering it does not light it up as a link.
    const color = await tooMany.evaluate((el) => getComputedStyle(el).color);
    await tooMany.hover();
    expect(await tooMany.evaluate((el) => getComputedStyle(el).color)).toBe(color);
  });

  test('the settings menu has no Show helper types row in Related, and has it in Services', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: /^Filter settings/ }).click();
    const menu = page.locator('#filter-settings-menu');
    await expect(menu.getByText('Show deprecated')).toBeVisible();
    await expect(menu.getByText('Show experimental')).toBeVisible();
    await expect(menu.getByText('Show only L2s')).toBeVisible();
    await expect(menu.getByText('Show helper types')).toHaveCount(0);
    // Show only L2s hides the L1 of the resource, and the row is not counted.
    await menu.getByRole('radio', { name: /^Show only L2s/ }).check();
    await expect(fold(page, 'Same resource, 2 types')).toBeVisible();
    await expect(row(page, 'CfnQueue (L1 construct)')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await rail(page).getByRole('button', { name: 'Services', exact: true }).click();
    await page.getByRole('button', { name: /^Filter settings/ }).click();
    await expect(menu.getByText('Show helper types')).toBeVisible();
  });

  test('a type with nothing related shows the heading and one line, and the button stays enabled', async ({ page }) => {
    await open(page, QUEUE_ATTRIBUTES_PAGE);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to QueueAttributes');
    await expect(line(page)).toHaveText('Nothing related to QueueAttributes.');
    await expect(list(page).locator('.api-sidebar-group')).toHaveCount(0);
    await expect(rail(page).getByRole('button', { name: 'Related', exact: true })).toBeEnabled();
  });

  test('a page that is not a type shows one line and no heading, in the style of No matching entries', async ({
    page,
  }) => {
    await open(page, SQS_OVERVIEW_PAGE);
    await expect(line(page)).toHaveText("Open a type to see what's related.");
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveCount(0);
    await expect(rail(page).getByRole('button', { name: 'Related', exact: true })).toBeEnabled();
    const style = (locator: ReturnType<typeof line>) =>
      locator.evaluate((el) => {
        const computed = getComputedStyle(el);
        return { color: computed.color, size: computed.fontSize, family: computed.fontFamily, left: computed.paddingLeft };
      });
    const empty = await style(line(page));
    await page.goto(QUEUE_PAGE);
    await filter(page).fill('zzz');
    const none = list(page).locator('.api-sidebar-status').first();
    await expect(none).toHaveText('No matching entries');
    expect(empty).toEqual(await style(none));
  });

  test('when the settings hide every related row the view shows the heading and the hidden-rows button', async ({
    page,
  }) => {
    await open(page, L1_ONLY_PAGE, { constructs: 'l2' });
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to CfnQueueInlinePolicyProps');
    await expect(list(page).locator('.api-sidebar-group')).toHaveCount(0);
    const hidden = line(page).getByRole('button', { name: '2 hidden by settings' });
    await expect(hidden).toBeVisible();
    await expect(line(page)).not.toContainText('Nothing related');
    await hidden.click();
    await expect(page.locator('#filter-settings-menu')).toBeVisible();
  });

  test('Show all on the Related line brings the hidden rows back', async ({ page }) => {
    await open(page, L1_ONLY_PAGE, { constructs: 'l2' });
    await expect(line(page)).toHaveText(/^2 hidden by settings\s+Show all\s*$/);
    const hidden = line(page).getByRole('button', { name: '2 hidden by settings' });
    const showAll = line(page).getByRole('button', { name: 'Show all hidden related rows', exact: true });
    // The line is a flex row with a 12px column gap, as the status line under the filter box is.
    const [first, second] = await Promise.all([hidden.boundingBox(), showAll.boundingBox()]);
    expect(Math.round(second!.x - (first!.x + first!.width))).toBe(12);
    await showAll.click();
    await expect(line(page).getByRole('button')).toHaveCount(0);
    await expect(list(page).locator('.api-sidebar-group')).not.toHaveCount(0);
    await expect(page.locator('.VPSidebar .filter-settings-button')).toBeFocused();
  });

  test('Locate current page is not shown in Related or Favorites, and is shown in Services', async ({ page }) => {
    await open(page);
    await expect(fold(page, 'Same resource, 3 types')).toBeVisible();
    await expect(rail(page).getByRole('button', { name: 'Locate current page' })).toHaveCount(0);
    await rail(page).getByRole('button', { name: 'Services', exact: true }).click();
    await expect(rail(page).getByRole('button', { name: 'Locate current page' })).toBeVisible();
    await rail(page).getByRole('button', { name: 'Favorites', exact: true }).click();
    await expect(rail(page).getByRole('button', { name: 'Locate current page' })).toHaveCount(0);
  });

  test('a reader who never opens Related fetches no related file', async ({ page }) => {
    const fetched: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api-sidebar/related/')) fetched.push(request.url());
    });
    await page.addInitScript(([key, view]) => {
      window.localStorage.setItem(key!, 'on');
      window.localStorage.setItem(view!, 'services');
    }, [PREVIEW_KEY, VIEW_KEY]);
    await page.goto(QUEUE_PAGE);
    await expect(page.getByRole('navigation', { name: 'Services', exact: true })).toBeVisible();
    await page.goto(IQUEUE_PAGE);
    await expect(page.getByRole('navigation', { name: 'Services', exact: true })).toBeVisible();
    expect(fetched).toEqual([]);
    // Opening the view fetches the file of the page it is on, and each file once, back on a page too.
    await rail(page).getByRole('button', { name: 'Related', exact: true }).click();
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to IQueue');
    await row(page, 'QueueProps').click();
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to QueueProps');
    await row(page, 'IQueue').click();
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to IQueue');
    const files = [...new Set(['IQueue', 'QueueProps'].map((name) => relatedFileOf(`aws-cdk-lib.aws_sqs.${name}`)))];
    // The address names the file by the page id's hash and carries the build's id, so a copy cached before a deploy
    // is not used.
    expect(fetched.map((url) => url.split('/').pop()!.replace(/\?v=[A-Za-z0-9._-]+$/, ''))).toEqual(
      files.map((file) => `${file}.json`),
    );
    for (const url of fetched) expect(url).toMatch(/\.json\?v=[A-Za-z0-9._-]+$/);
  });

  test('a failed fetch shows a failure line, and Try again loads the list and puts focus on its heading', async ({
    page,
  }) => {
    let fail = true;
    await page.route('**/api-sidebar/related/**', (route) => (fail ? route.fulfill({ status: 500 }) : route.fallback()));
    await open(page);
    await expect(line(page)).toHaveText(/^\s*Could not load this list\.\s+Try again\s*$/);
    await expect(line(page)).toHaveAttribute('role', 'status');
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveCount(0);
    fail = false;
    await line(page).getByRole('button', { name: 'Try again' }).click();
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to Queue');
    await expect(fold(page, 'Same resource, 3 types')).toBeVisible();
    await expect(line(page)).toHaveText('');
    await expect(list(page).locator('.api-sidebar-library-title > button')).toBeFocused();
  });

  test('Try again keeps focus on the line while it loads, and moves it to the new Try again when it fails again', async ({
    page,
  }) => {
    // The first fetch fails at once; the retry is held until the test lets it fail.
    let release = () => {};
    let arrived = () => {};
    const waiting = new Promise<void>((resolve) => (arrived = resolve));
    let held = false;
    await page.route('**/api-sidebar/related/**', async (route) => {
      if (held) {
        const letGo = new Promise<void>((resolve) => (release = resolve));
        arrived();
        await letGo;
      }
      await route.fulfill({ status: 500 });
    });
    await open(page);
    const retry = line(page).getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    held = true;
    await retry.focus();
    await page.keyboard.press('Enter');
    await expect(line(page)).toHaveText('Loading…');
    await expect(line(page)).toBeFocused();
    await waiting;
    release();
    await expect(line(page)).toContainText('Could not load this list.');
    await expect(retry).toBeFocused();
  });

  test('a page whose related file is missing shows the line of a page that is not a type, and no failure line', async ({
    page,
  }) => {
    await page.route('**/api-sidebar/related/**', (route) => route.fulfill({ status: 404 }));
    await open(page);
    await expect(line(page)).toHaveText("Open a type to see what's related.");
    await expect(line(page).getByRole('button')).toHaveCount(0);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveCount(0);
  });

  test('a filter text typed while the file loads or after it failed does not say No matching entries', async ({
    page,
  }) => {
    // The fetch is held until the test lets it fail.
    let release = () => {};
    let arrived = () => {};
    const waiting = new Promise<void>((resolve) => (arrived = resolve));
    await page.route('**/api-sidebar/related/**', async (route) => {
      const letGo = new Promise<void>((resolve) => (release = resolve));
      arrived();
      await letGo;
      await route.fulfill({ status: 500 });
    });
    await open(page);
    await expect(line(page)).toHaveText('Loading…');
    await filter(page).fill('zzz');
    await expect(list(page)).toHaveClass(/\bfiltering\b/);
    await expect(line(page)).toHaveText('Loading…');
    const root = list(page).locator('.api-sidebar-status').first();
    await expect(root).toHaveText('');
    await expect(root).toHaveClass(/\bapi-sidebar-status-quiet\b/);
    await waiting;
    release();
    await expect(line(page)).toContainText('Could not load this list.');
    await expect(root).toHaveText('');
    await expect(list(page)).not.toContainText('No matching entries');
  });

  test('two rows that share a name under one sub-heading show their namespace after the name', async ({ page }) => {
    const items = SHARED_NAME_ROWS;
    await routeSharedName(page);
    await open(page);
    await expect(fold(page, 'Lambda, 2 types')).toHaveAttribute('aria-expanded', 'true');
    expect(await list(page).locator('.api-sidebar-link .api-sidebar-note').allInnerTexts()).toEqual(
      items.map((item) => item.note),
    );
    // The namespace follows the name inside the row's link: the two in document order.
    expect(
      await list(page).locator('.api-sidebar-link').evaluateAll((links) =>
        links.map((link) =>
          [...link.querySelectorAll('.api-sidebar-name, .api-sidebar-note')].map((el) =>
            el.classList.contains('api-sidebar-note') ? 'note' : 'name',
          ),
        ),
      ),
    ).toEqual([['name', 'note'], ['name', 'note']]);
    // A space sits between the two, so the row can wrap there and copied text keeps the words apart.
    expect(await list(page).locator('.api-sidebar-link .api-sidebar-name').allTextContents()).toEqual(
      items.map((item) => `SqsDestination ${item.note}`),
    );
    // Read out, each row is its name and then its namespace, as two words.
    for (const item of items) {
      await expect(list(page).getByRole('link', { name: `SqsDestination ${item.note}`, exact: true })).toBeVisible();
    }
  });

  test('a filter text in Related fetches no sidebar chunk, and a view switched to while filtering fetches its own', async ({
    page,
  }) => {
    const chunks: string[] = [];
    page.on('request', (request) => {
      if (/\/api-sidebar\/(chunks\/|chunks\.[0-9a-f]{8}\.js)/.test(request.url())) chunks.push(request.url());
    });
    await open(page);
    await expect(fold(page, 'Same resource, 3 types')).toBeVisible();
    await page.waitForLoadState('networkidle');
    const before = chunks.length;
    await filter(page).fill('sqs');
    await expect(page.locator('.filter-status-line')).toHaveText(matchCount(queueRelated(), 'sqs'));
    await page.waitForLoadState('networkidle');
    expect(chunks).toHaveLength(before);
    await rail(page).getByRole('button', { name: 'Services', exact: true }).click();
    await expect.poll(() => chunks.length).toBeGreaterThan(before);
  });

  test('a changed Show helper types is not counted on the settings button in Related, and is in Services', async ({
    page,
  }) => {
    await open(page, QUEUE_PAGE, { helperTypes: true });
    await expect(fold(page, 'Same resource, 3 types')).toBeVisible();
    const button = page.locator('.VPSidebar').getByRole('button', { name: /^Filter settings/ });
    await expect(button).toHaveAccessibleName('Filter settings');
    await button.click();
    await expect(page.locator('#filter-settings-menu .filter-settings-summary')).toHaveText('All defaults');
    await page.keyboard.press('Escape');
    await rail(page).getByRole('button', { name: 'Services', exact: true }).click();
    await expect(button).toHaveAccessibleName('Filter settings, 1 changed');
  });

  test('a view switch while a page\'s file is on its way does not download it again', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api-sidebar/related/')) requested.push(request.url());
    });
    const held: (() => void)[] = [];
    await page.route('**/api-sidebar/related/**', async (route) => {
      await new Promise<void>((resolve) => held.push(resolve));
      await route.fallback();
    });
    await open(page);
    await expect(line(page)).toHaveText('Loading…');
    await rail(page).getByRole('button', { name: 'Services', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Services', exact: true })).toBeVisible();
    await rail(page).getByRole('button', { name: 'Related', exact: true }).click();
    await expect(line(page)).toHaveText('Loading…');
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await page.unroute('**/api-sidebar/related/**');
    for (const release of held) release();
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to Queue');
    expect(requested).toHaveLength(1);
  });
});

test.describe('explorer related view below 960px', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  async function openDrawer(page: Page, path = QUEUE_PAGE) {
    await open(page, path);
    await page.locator('.VPLocalNav button.menu').click();
    await expect(page.locator('.explorer-view-name')).toBeVisible();
  }

  test('in the drawer Show all keeps the count button its own box and moves focus to Filter settings', async ({ page }) => {
    await open(page, L1_ONLY_PAGE, { constructs: 'l2' });
    await page.locator('.VPLocalNav button.menu').click();
    await expect(page.locator('.explorer-view-name')).toBeVisible();
    const count = line(page).getByRole('button', { name: '2 hidden by settings' });
    const showAll = line(page).getByRole('button', { name: 'Show all hidden related rows', exact: true });
    await expect(showAll).toBeVisible();
    // A tap on the count button's lower edge opens the menu; Show all's touch area does not cover it. Polled, as
    // the drawer may still be sliding in; the value names what the tap would hit.
    await expect
      .poll(() =>
        count.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + 8, r.bottom - 1);
          if (hit?.closest('button') === el) return 'count';
          return hit ? `${hit.tagName.toLowerCase()}.${[...hit.classList].join('.')} "${hit.textContent?.trim().slice(0, 30)}"` : 'nothing';
        }),
      )
      .toBe('count');
    await showAll.click();
    await expect(line(page).getByRole('button')).toHaveCount(0);
    await expect(page.locator('.VPSidebar .filter-settings-button')).toBeFocused();
  });

  test('the name row reads Related, and the drawer rail lists Related after Packages with 44px hit areas', async ({
    page,
  }) => {
    await openDrawer(page);
    await expect(page.locator('.explorer-view-name')).toHaveText('Related');
    await expect(rail(page)).toBeVisible();
    const buttons = rail(page).locator('.explorer-rail-button[data-view]');
    expect((await buttons.locator('.explorer-rail-label').allInnerTexts()).map((name) => name.trim())).toEqual([
      'Favorites', 'Services', 'Framework', 'Packages', 'Related',
    ]);
    await expect(rail(page).getByRole('button', { name: 'Related', exact: true })).toHaveAttribute('aria-pressed', 'true');
    for (const reach of await buttons.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height - 2 * Number.parseFloat(getComputedStyle(el, '::after').top)),
    )) {
      expect(reach).toBeGreaterThanOrEqual(44);
    }
  });

  test('in the drawer a shared name and its namespace stay two words inside the row', async ({ page }) => {
    await routeSharedName(page);
    await openDrawer(page);
    const links = list(page).locator('.api-sidebar-link').filter({ has: page.locator('.api-sidebar-note') });
    await expect(links).toHaveCount(2);
    expect(await links.locator('.api-sidebar-name').allTextContents()).toEqual(
      SHARED_NAME_ROWS.map((item) => `SqsDestination ${item.note}`),
    );
    // Neither row is wider than the list, and nothing in a row runs past it. The list's edge is read in the same
    // frame as the rows, since the drawer may still be sliding in.
    for (const box of await links.evaluateAll((els) =>
      els.map((el) => ({
        right: el.getBoundingClientRect().right,
        edge: el.closest('.api-sidebar')!.getBoundingClientRect().right,
        scroll: el.scrollWidth,
        client: el.clientWidth,
      })),
    )) {
      expect(box.right).toBeLessThanOrEqual(box.edge);
      expect(box.scroll).toBeLessThanOrEqual(box.client);
    }
  });

  test('rows, fold rows and heading buttons are at least 32px tall, and selecting a type closes the drawer', async ({ page }) => {
    await openDrawer(page);
    await expect(list(page).locator('.api-sidebar-library-name')).toHaveText('Related to Queue');
    await expect(list(page).locator('.api-sidebar-heading-toggle')).not.toHaveCount(0);
    const heights = await list(page)
      .locator('.api-sidebar-group, .api-sidebar-link, .api-sidebar-heading-toggle')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(10);
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(32);
    await row(page, 'QueueProps').click();
    await expect(page).toHaveURL(/aws-cdk-lib\.aws_sqs\.QueueProps\.html$/);
    await expect(page.locator('.VPSidebar')).not.toHaveClass(/\bopen\b/);
  });
});
