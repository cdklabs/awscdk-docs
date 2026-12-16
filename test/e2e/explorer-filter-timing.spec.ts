import { test } from '@playwright/test';

// Times the first Explorer filter under DevTools throttling, through the one combined file and through the per-chunk
// fallback, up to the last change of the row count. It measures and prints, it asserts nothing, so it runs only when
// asked:
// MEASURE_FILTER=1 E2E_SERVE_GZIP=1 npx playwright test --config test/e2e/playwright.config.ts --workers=1 \
//   test/e2e/explorer-filter-timing.spec.ts
test.skip(!process.env.MEASURE_FILTER, 'set MEASURE_FILTER=1 to time the filter');

const cases = [
  { name: 'none', latency: 0, bps: -1, cpu: 1 },
  { name: '100ms', latency: 100, bps: -1, cpu: 1 },
  { name: '100ms+2.5MB/s', latency: 100, bps: 2.5e6, cpu: 1 },
  { name: '100ms+cpu4x', latency: 100, bps: -1, cpu: 4 },
];
for (const mode of ['file', 'per-chunk']) {
  for (const c of cases) {
    for (const run of [1, 2, 3]) {
      test(`times the first filter, ${mode}, ${c.name}, run ${run}`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.addInitScript(() => { localStorage.setItem('cdk-docs-explorer-preview', 'on'); localStorage.setItem('cdk-docs-explorer-view', 'services'); });
        if (mode === 'per-chunk') await page.route(/\/api-sidebar\/chunks\.[0-9a-f]{8}\.js$/, (r) => r.abort());
        let reqs = 0;
        page.on('request', (r) => { if (r.url().includes('/api-sidebar/chunks/') || /chunks\.[0-9a-f]{8}\.js/.test(r.url())) reqs++; });
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: c.latency, downloadThroughput: c.bps, uploadThroughput: c.bps });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: c.cpu });
        await page.goto('/v2/docs/aws-cdk-lib.aws_sns.Topic.html');
        await page.locator('.api-sidebar-nav').waitFor();
        await page.waitForLoadState('networkidle');
        const before = reqs;
        const input = page.getByRole('textbox', { name: 'Filter navigation in the sidebar' });
        await input.click();
        const t0 = Date.now();
        await input.pressSequentially('s3');
        const links = page.locator('.api-sidebar-nav a.api-sidebar-link');
        let last = -1, stableSince = Date.now();
        for (;;) {
          const n = await links.count();
          if (n !== last) { last = n; stableSince = Date.now(); }
          const busy = await page.locator('.VPSidebar .filter-status-line').getAttribute('aria-busy');
          if (n > 0 && busy === null && Date.now() - stableSince >= 500) break;
          if (Date.now() - t0 > 60_000) break;
          await page.waitForTimeout(50);
        }
        console.log(`RESULT ${mode}|${c.name}|${((stableSince - t0) / 1000).toFixed(2)}|${last}|${reqs - before}`);
      });
    }
  }
}
