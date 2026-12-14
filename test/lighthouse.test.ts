import { spawn } from 'child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'fs';
import { get as httpGet } from 'http';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { jest } from '@jest/globals';
import { GateRoot, gateRoot, runGate } from './gate-root.js';
const require = createRequire(import.meta.url);

const ROOT = resolve(import.meta.dirname, '..');

// eslint-disable-next-line @typescript-eslint/no-require-imports
const budget = require('../scripts/lighthouse-budget.cjs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const runner = require('../scripts/lighthouse-run.cjs');

/**
 * Guards the Lighthouse performance gate's scripts: the invocation shape, the
 * median score assertion, URL substitution, the combined gzipped JS+CSS budget
 * Lighthouse cannot express, and the gzip-served collect step it is measured against.
 */
describe('Lighthouse performance gate', () => {
  const config = JSON.parse(readFileSync(resolve(ROOT, 'lighthouse.config.json'), 'utf-8'));

  describe('lighthouse invocation', () => {
    test('pins the audit shape: performance + agentic browsing, desktop, headless, JSON+HTML', () => {
      const args = runner.lighthouseArgs('http://127.0.0.1:1234/', '/tmp/out', false);
      expect(args[0]).toBe('http://127.0.0.1:1234/');
      expect(args).toContain('--only-categories=performance,agentic-browsing');
      expect(args).toContain('--preset=desktop');
      expect(args).toContain('--chrome-flags=--headless=new');
      expect(args).toContain('--output=json');
      expect(args).toContain('--output=html');
      expect(args).toContain('--output-path=/tmp/out');
      expect(args).toContain('--blocked-url-patterns=*docs.aws.amazon.com*');
    });

    test('turns off the Chrome sandbox only when running as root', () => {
      const args = runner.lighthouseArgs('http://127.0.0.1:1234/', '/tmp/out', true);
      expect(args).toContain('--chrome-flags=--headless=new --no-sandbox');
      expect(args).not.toContain('--chrome-flags=--headless=new');
    });
  });

  describe('median score assertion', () => {
    const report = (url: string, score: number | null) => ({
      requestedUrl: url,
      categories: { performance: { score } },
    });

    test('even run counts take the lower middle, never rounding a failure up', () => {
      expect(runner.median([0.8, 1.0])).toBe(0.8);
      expect(runner.median([0.7, 0.95, 1.0])).toBe(0.95);
      expect(runner.median([1.0])).toBe(1.0);
    });

    test('fails a page whose median is below the threshold', () => {
      const { failures } = runner.assertScores([
        report('http://x/a', 0.95),
        report('http://x/a', 0.85),
        report('http://x/a', 0.8),
      ], 0.9);
      expect(failures).toHaveLength(1);
      expect(failures[0].score).toBe(0.85);
    });

    test('passes when every page medians at or above the threshold', () => {
      const { results, failures } = runner.assertScores([
        report('http://x/a', 0.9),
        report('http://x/b', 1.0),
      ], 0.9);
      expect(results).toHaveLength(2);
      expect(failures).toHaveLength(0);
    });

    test('a null score (Lighthouse runtime error) throws rather than being skipped', () => {
      expect(() => runner.assertScores([report('http://x/a', null)], 0.9))
        .toThrow(/no performance score/);
    });
  });

  describe('agentic browsing summary (report only)', () => {
    test('logs Chrome version, category score and each audit result', () => {
      const lines = runner.agenticSummary({
        requestedUrl: 'http://x/a',
        environment: { hostUserAgent: 'Mozilla/5.0 HeadlessChrome/159.0.1.2 Safari/537.36' },
        categories: {
          'agentic-browsing': {
            score: 0.5,
            auditRefs: [{ id: 'llms-txt' }, { id: 'cls' }, { id: 'webmcp' }, { id: 'broken' }, { id: 'gone' }],
          },
        },
        audits: {
          'llms-txt': { score: 1, scoreDisplayMode: 'binary' },
          'cls': { score: 0.4, scoreDisplayMode: 'numeric' },
          'webmcp': { score: null, scoreDisplayMode: 'notApplicable' },
          'broken': { score: null, scoreDisplayMode: 'error' },
        },
      });
      expect(lines).toEqual([
        'chrome 159.0.1.2 — http://x/a',
        'agentic-browsing 0.50 (report only) — http://x/a',
        '  llms-txt: pass',
        '  cls: fail',
        '  webmcp: n/a',
        '  broken: error',
        '  gone: missing',
      ]);
    });

    test('says the category is missing instead of throwing', () => {
      const lines = runner.agenticSummary({ requestedUrl: 'http://x/a', categories: {} });
      expect(lines).toEqual([
        'chrome unknown — http://x/a',
        'agentic-browsing missing from report (Lighthouse unknown) — http://x/a',
      ]);
    });

    test('prints n/a when the category score is null', () => {
      const lines = runner.agenticSummary({
        requestedUrl: 'http://x/a',
        categories: { 'agentic-browsing': { score: null, auditRefs: [] } },
        audits: {},
      });
      expect(lines[1]).toBe('agentic-browsing n/a (report only) — http://x/a');
    });
  });

  describe('URL substitution', () => {
    test('the runner does not override the configured URL list', () => {
      // Only the port is substituted; a subset would shrink the audit while
      // still reporting success.
      const urls = runner.urlsForPort(12345);
      expect(urls).toHaveLength(config.urls.length);
      expect(urls.map((u: string) => new URL(u).pathname)).toEqual(
        config.urls.map((u: string) => new URL(u).pathname),
      );
      expect(new Set(urls.map((u: string) => new URL(u).port))).toEqual(new Set(['12345']));
    });
  });

  describe('combined gzipped JS+CSS budget', () => {
    const report = (script: number, stylesheet: number, url = 'https://example.test/') => ({
      finalDisplayedUrl: url,
      audits: {
        'resource-summary': {
          details: {
            items: [
              { resourceType: 'total', transferSize: script + stylesheet + 5000 },
              { resourceType: 'script', transferSize: script },
              { resourceType: 'stylesheet', transferSize: stylesheet },
              { resourceType: 'image', transferSize: 900_000 },
            ],
          },
        },
      },
    });

    test('the budget is 400KB', () => {
      expect(budget.BUDGET_BYTES).toBe(400 * 1024);
    });

    test('sums script and stylesheet, ignoring other resource types', () => {
      const m = budget.measure(report(300_000, 20_000));
      expect(m.bytes).toBe(320_000);
      expect(m.url).toBe('https://example.test/');
    });

    test('passes a page inside the budget', () => {
      const { violations } = budget.check([report(300_000, 20_000)]);
      expect(violations).toHaveLength(0);
    });

    test('fails a page whose JS and CSS only exceed the budget COMBINED', () => {
      // 300KB each: within any per-resource-type 400KB cap, over the
      // combined budget — the case Lighthouse budgets cannot express.
      const { violations } = budget.check([report(300 * 1024, 300 * 1024)]);
      expect(violations).toHaveLength(1);
      expect(violations[0].bytes).toBe(600 * 1024);
    });

    test('reports a missing resource type as zero rather than throwing', () => {
      // items is PRESENT but empty — a page that ships neither JS nor CSS.
      const m = budget.measure({ audits: { 'resource-summary': { details: { items: [] } } } });
      expect(m.bytes).toBe(0);
      expect(m.breakdown).toEqual({ script: 0, stylesheet: 0 });
    });

    test('throws when the resource-summary audit is absent, rather than measuring zero', () => {
      // resource-summary is a hidden diagnostic audit, so a lighthouse bump
      // could rename or drop it. Measuring zero would pass the budget while
      // measuring nothing.
      expect(() => budget.measure({
        finalDisplayedUrl: 'https://example.test/p',
        audits: {},
      })).toThrow(/resource-summary/);
      expect(() => budget.measure({ audits: {} })).toThrow(/no resource-summary audit items/);
    });

    test('names the offending URL when it throws', () => {
      expect(() => budget.measure({
        finalDisplayedUrl: 'https://example.test/broken',
        audits: { 'resource-summary': { details: {} } },
      })).toThrow(/https:\/\/example\.test\/broken/);
    });

    test('flags only the offending page when several are audited', () => {
      const { measurements, violations } = budget.check([
        report(100_000, 10_000, 'https://example.test/ok'),
        report(500 * 1024, 10_000, 'https://example.test/fat'),
      ]);
      expect(measurements).toHaveLength(2);
      expect(violations.map((v: any) => v.url)).toEqual(['https://example.test/fat']);
    });

    test('collapses repeated runs of one URL to the worst run', () => {
      // One report per run per URL; the gate must not let a lighter run
      // excuse a heavier one.
      const { measurements, violations } = budget.check([
        report(100_000, 10_000, 'https://example.test/p'),
        report(500 * 1024, 10_000, 'https://example.test/p'),
        report(120_000, 10_000, 'https://example.test/p'),
      ]);
      expect(measurements).toHaveLength(1);
      expect(measurements[0].bytes).toBe(500 * 1024 + 10_000);
      expect(violations).toHaveLength(1);
    });
  });

  test('the budget script the gate invokes exists', () => {
    expect(existsSync(resolve(ROOT, 'scripts/lighthouse-budget.cjs'))).toBe(true);
  });

  describe('stale report hygiene', () => {
    // Without this the budget check reads earlier runs' reports as if they
    // belonged to this one.
    let dir: string;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'lh-reports-'));
    });
    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    test('removes reports left by an earlier run', () => {
      writeFileSync(join(dir, 'host-_-20260101.report.json'), '{}');
      writeFileSync(join(dir, 'lhr-1735689600000.json'), '{}');
      writeFileSync(join(dir, 'host-_-20260101.report.html'), '<html></html>');
      runner.clearReports(dir);
      expect(readdirSync(dir)).toHaveLength(0);
    });

    test('is a no-op when the directory does not exist', () => {
      expect(() => runner.clearReports(join(dir, 'missing'))).not.toThrow();
    });
  });

  describe('audited pages must really be served', () => {
    // With only the categories the runner requests, Lighthouse never runs
    // http-status-code, so it would score the 404 page — which is small and
    // fast, so it passes both gates while measuring nothing.
    test('reports every non-200 page', async () => {
      const status: Record<string, number> = {
        'http://x/ok': 200,
        'http://x/missing': 404,
        'http://x/boom': 500,
      };
      const bad = await runner.checkUrls(
        Object.keys(status),
        async (u: string) => ({ status: status[u] }),
      );
      expect(bad.map((b: any) => b.url)).toEqual(['http://x/missing', 'http://x/boom']);
    });

    test('passes when every page returns 200', async () => {
      const bad = await runner.checkUrls(
        ['http://x/a', 'http://x/b'],
        async () => ({ status: 200 }),
      );
      expect(bad).toEqual([]);
    });

    test('treats a connection error as a failure rather than throwing', async () => {
      const bad = await runner.checkUrls(['http://x/a'], async () => {
        throw new Error('ECONNREFUSED');
      });
      expect(bad).toHaveLength(1);
      expect(bad[0].status).toBe('ECONNREFUSED');
    });
  });

  describe('static server gate mode (behavioral)', () => {
    // Every byte the budget compares against depends on this behavior, so it
    // is tested against a running server rather than by grepping the source.
    const HASHED = 'assets/style.CF53hZYg.css';
    const UNHASHED = 'plain.css';
    const RAW = '.a{color:red}'.repeat(3000);

    // Each of these spawns a Node process and waits on its stdout, inside a
    // 58-suite run where workers contend. The per-test timeout MUST exceed the
    // boot guard: with Jest's 5s default the guard can never fire, so a slow
    // boot reports an unrelated Jest timeout while boot's promise is still
    // pending — `finally` never runs and the server is orphaned on its port.
    const BOOT_GUARD_MS = 15_000;
    const TEST_TIMEOUT_MS = BOOT_GUARD_MS + 5_000;

    let fixture: string;

    beforeAll(() => {
      fixture = mkdtempSync(join(tmpdir(), 'lh-serve-'));
      mkdirSync(join(fixture, 'assets'), { recursive: true });
      writeFileSync(join(fixture, HASHED), RAW);
      writeFileSync(join(fixture, UNHASHED), RAW);
    });
    afterAll(() => {
      rmSync(fixture, { recursive: true, force: true });
    });

    /** Boot the server on an OS-assigned port and resolve the bound port. */
    const boot = (env: NodeJS.ProcessEnv): Promise<{ port: number; stop: () => void }> =>
      new Promise((res, rej) => {
        const child = spawn(process.execPath, [resolve(ROOT, 'scripts/e2e-serve.cjs'), '0'], {
          cwd: ROOT,
          env: { ...process.env, E2E_SERVE_ROOT: fixture, ...env },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const timer = setTimeout(() => {
          child.kill('SIGTERM');
          rej(new Error('server did not start'));
        }, BOOT_GUARD_MS);
        child.stdout.on('data', (b: Buffer) => {
          const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(b.toString());
          if (m) {
            clearTimeout(timer);
            res({ port: Number(m[1]), stop: () => child.kill('SIGTERM') });
          }
        });
      });

    /** One raw request; returns headers and the exact bytes on the wire. */
    const get = (
      port: number,
      path_: string,
      headers: Record<string, string>,
    ): Promise<{ headers: any; bytes: number }> =>
      new Promise((res, rej) => {
        const req = httpGet(
          { host: '127.0.0.1', port, path: `/${path_}`, headers },
          (r) => {
            let bytes = 0;
            r.on('data', (c: Buffer) => {
              bytes += c.length;
            });
            r.on('end', () => res({ headers: r.headers, bytes }));
          },
        );
        req.on('error', rej);
      });

    test('gate mode gzips a CSS asset when the client accepts it', async () => {
      const s = await boot({ E2E_SERVE_GZIP: '1' });
      try {
        const r = await get(s.port, HASHED, { 'accept-encoding': 'gzip' });
        expect(r.headers['content-encoding']).toBe('gzip');
        // Highly repetitive CSS: compressed must be a small fraction of raw.
        expect(r.bytes).toBeLessThan(RAW.length / 10);
      } finally {
        s.stop();
      }
    }, TEST_TIMEOUT_MS);

    test('gate mode serves plain when the client does not accept gzip', async () => {
      const s = await boot({ E2E_SERVE_GZIP: '1' });
      try {
        const r = await get(s.port, HASHED, { 'accept-encoding': 'identity' });
        expect(r.headers['content-encoding']).toBeUndefined();
        expect(r.bytes).toBe(RAW.length);
      } finally {
        s.stop();
      }
    }, TEST_TIMEOUT_MS);

    test('default mode never gzips, so the e2e suite is unaffected', async () => {
      const s = await boot({});
      try {
        const r = await get(s.port, HASHED, { 'accept-encoding': 'gzip' });
        expect(r.headers['content-encoding']).toBeUndefined();
        expect(r.bytes).toBe(RAW.length);
      } finally {
        s.stop();
      }
    }, TEST_TIMEOUT_MS);

    test('hashed assets are immutable, unhashed get a short TTL', async () => {
      const s = await boot({ E2E_SERVE_GZIP: '1' });
      try {
        const hashed = await get(s.port, HASHED, { 'accept-encoding': 'gzip' });
        const unhashed = await get(s.port, UNHASHED, { 'accept-encoding': 'gzip' });
        expect(hashed.headers['cache-control']).toBe('public, max-age=31536000, immutable');
        expect(unhashed.headers['cache-control']).toBe('public, max-age=600');
      } finally {
        s.stop();
      }
    }, TEST_TIMEOUT_MS);

    test('default mode sends no cache-control at all', async () => {
      const s = await boot({});
      try {
        const r = await get(s.port, HASHED, { 'accept-encoding': 'gzip' });
        expect(r.headers['cache-control']).toBeUndefined();
      } finally {
        s.stop();
      }
    }, TEST_TIMEOUT_MS);
  });
});

describe('Lighthouse gate run', () => {
  // A fake lighthouse: looks the page path up in lighthouse-plan.json, then exits, writes nothing,
  // or writes a report with that score and that much JS+CSS. Every call is appended to lighthouse-calls.log.
  const FAKE_LIGHTHOUSE = `
const fs = require('fs');
const [url, ...flags] = process.argv.slice(2);
fs.appendFileSync('lighthouse-calls.log', url + '\\n');
const plan = JSON.parse(fs.readFileSync('lighthouse-plan.json', 'utf-8'))[new URL(url).pathname];
if (plan.exit) process.exit(plan.exit);
if (plan.noReport) process.exit(0);
const base = flags.find((f) => f.startsWith('--output-path=')).slice('--output-path='.length);
fs.writeFileSync(base + '.report.json', JSON.stringify({
  requestedUrl: url,
  finalDisplayedUrl: url,
  environment: { hostUserAgent: 'Mozilla/5.0 HeadlessChrome/131.0.6778.85' },
  categories: { performance: { score: plan.score } },
  audits: { 'resource-summary': { details: { items: [
    { resourceType: 'script', transferSize: plan.script ?? 1024 },
    { resourceType: 'stylesheet', transferSize: plan.stylesheet ?? 1024 },
  ] } } },
}));
fs.writeFileSync(base + '.report.html', '<html></html>');
`;
  const CONFIG = {
    urls: ['http://127.0.0.1:4173/', 'http://127.0.0.1:4173/v2/docs/page.html'],
    numberOfRuns: 2,
    minScore: 0.9,
  };
  // Each run boots the static server in a child process, so allow more than Jest's 5 s default.
  const TIMEOUT_MS = 20_000;

  let gate: GateRoot;
  const setup = (plan: Record<string, object>, config: unknown = CONFIG) => {
    gate = gateRoot('lighthouse-run-', { file: 'lighthouse.config.json', body: config }, {
      name: 'lighthouse', source: FAKE_LIGHTHOUSE,
    });
    writeFileSync(join(gate.root, 'lighthouse-plan.json'), JSON.stringify(plan));
  };
  const calls = () => readFileSync(join(gate.root, 'lighthouse-calls.log'), 'utf-8').trim().split('\n');
  const reportDir = () => join(gate.root, '.lighthouseci');

  afterEach(() => {
    if (gate) rmSync(gate.root, { recursive: true, force: true });
  });

  test('audits each configured page numberOfRuns times on the served port and passes', async () => {
    setup({ '/': { score: 0.95 }, '/v2/docs/page.html': { score: 0.9 } });
    mkdirSync(reportDir());
    writeFileSync(join(reportDir(), 'stale-1.report.json'), '{}');

    const run = await runGate(runner.main, gate);

    expect(run.code).toBe(0);
    const audited = calls();
    expect(audited).toHaveLength(4);
    expect(new Set(audited.map((u) => new URL(u).pathname))).toEqual(new Set(['/', '/v2/docs/page.html']));
    expect(audited.every((u) => new URL(u).port !== '4173')).toBe(true);
    expect(readdirSync(reportDir()).sort()).toEqual([
      'home-1.report.html', 'home-1.report.json', 'home-2.report.html', 'home-2.report.json',
      'v2_docs_page.html-1.report.html', 'v2_docs_page.html-1.report.json',
      'v2_docs_page.html-2.report.html', 'v2_docs_page.html-2.report.json',
    ]);
    expect(run.stdout).toMatch(/^ok {3}performance 0\.95 \(median of 2\) — http:\/\/127\.0\.0\.1:\d+\/$/m);
    expect(run.stdout).toMatch(/^ok {3}performance 0\.90 \(median of 2\) — .*\/v2\/docs\/page\.html$/m);
    expect(run.stdout).toContain('chrome 131.0.6778.85 — ');
    expect(run.stdout).toContain('agentic-browsing missing from report');
  }, TIMEOUT_MS);

  test('fails when a page medians below minScore', async () => {
    setup({ '/': { score: 0.95 }, '/v2/docs/page.html': { score: 0.89 } });
    const run = await runGate(runner.main, gate);
    expect(run.code).toBe(1);
    expect(run.stdout).toMatch(/^FAIL performance 0\.89 \(median of 2\) — .*page\.html$/m);
    expect(run.stderr).toContain('1 page(s) below the 0.9 performance score');
  }, TIMEOUT_MS);

  test('refuses to audit a page the server does not serve, before running lighthouse', async () => {
    setup({}, { ...CONFIG, urls: [...CONFIG.urls, 'http://127.0.0.1:4173/v2/docs/missing.html'] });
    await expect(runGate(runner.main, gate)).rejects.toThrow(
      '1 configured page(s) do not return 200 — the audit would measure the 404 page',
    );
    expect(existsSync(join(gate.root, 'lighthouse-calls.log'))).toBe(false);
  }, TIMEOUT_MS);

  test('fails when lighthouse exits non-zero', async () => {
    setup({ '/': { exit: 3 } });
    await expect(runGate(runner.main, gate)).rejects.toThrow(/^lighthouse exited with 3 for http:\/\/127\.0\.0\.1:\d+\/$/);
  }, TIMEOUT_MS);

  test('fails when lighthouse succeeds without writing a report', async () => {
    setup({ '/': { noReport: true } });
    await expect(runGate(runner.main, gate)).rejects.toThrow(/wrote no report at .*home-1\.report\.json$/);
  }, TIMEOUT_MS);

  test.each([
    [{ ...CONFIG, urls: [] }, 'defines no urls'],
    [{ ...CONFIG, numberOfRuns: 0 }, 'numberOfRuns must be a positive integer'],
    [{ ...CONFIG, minScore: '0.9' }, 'minScore must be a number'],
  ])('rejects an invalid config before starting the server: %j', async (config, message) => {
    setup({}, config);
    await expect(runGate(runner.main, gate)).rejects.toThrow(message);
  });

  describe('budget check over the written reports', () => {
    const runBudget = (dir: string) => {
      const out: string[] = [];
      const err: string[] = [];
      const log = jest.spyOn(console, 'log').mockImplementation((...line) => void out.push(line.join(' ')));
      const error = jest.spyOn(console, 'error').mockImplementation((...line) => void err.push(line.join(' ')));
      try {
        return { code: budget.main(dir) as number, stdout: out.join('\n'), stderr: err.join('\n') };
      } finally {
        log.mockRestore();
        error.mockRestore();
      }
    };

    test('passes pages within the budget, one line per page', async () => {
      setup({ '/': { score: 1, script: 300 * 1024 }, '/v2/docs/page.html': { score: 1, stylesheet: 2048 } });
      expect((await runGate(runner.main, gate)).code).toBe(0);
      const run = runBudget(reportDir());
      expect(run.code).toBe(0);
      expect(run.stdout.split('\n')).toEqual([
        expect.stringMatching(/^ok {3}301\.0KB gzipped JS\+CSS \(script 300\.0KB, stylesheet 1\.0KB\) — http:.*\/$/),
        expect.stringMatching(/^ok {3}3\.0KB gzipped JS\+CSS \(script 1\.0KB, stylesheet 2\.0KB\) — .*page\.html$/),
        '',
        'All 2 page(s) within the 400.0KB budget',
      ]);
    }, TIMEOUT_MS);

    test('fails a page over the combined budget', async () => {
      setup({ '/': { score: 1, script: 300 * 1024, stylesheet: 101 * 1024 }, '/v2/docs/page.html': { score: 1 } });
      expect((await runGate(runner.main, gate)).code).toBe(0);
      const run = runBudget(reportDir());
      expect(run.code).toBe(1);
      expect(run.stdout).toMatch(/^FAIL 401\.0KB gzipped JS\+CSS/m);
      expect(run.stderr).toBe('\n1 page(s) over the 400.0KB gzipped JS+CSS budget');
    }, TIMEOUT_MS);

    test('fails when the collect step left no reports', () => {
      const dir = mkdtempSync(join(tmpdir(), 'lh-budget-'));
      try {
        expect(() => runBudget(join(dir, 'missing'))).toThrow('run the collect step before the budget check');
        writeFileSync(join(dir, 'other.html'), '');
        expect(() => runBudget(dir)).toThrow('No Lighthouse JSON reports in');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
