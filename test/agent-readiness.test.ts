import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { join } from 'path';
import { GateRoot, gateRoot, runGate } from './gate-root.js';
const require = createRequire(import.meta.url);

// eslint-disable-next-line @typescript-eslint/no-require-imports
const runner = require('../scripts/agent-readiness-run.cjs');

/**
 * Guards the agent-readiness gate: the two thresholds it asserts,
 * the port substitution that keeps the scan pointed at the local server, the
 * 200 pre-check that stops the 404 page being scored, and the report parsing
 * that has to supply the verdict because the CLI exits 0 either way.
 */
describe('agent-readiness gate', () => {
  test('only the port is substituted, so the scan keeps its configured path', () => {
    expect(runner.urlForPort('http://127.0.0.1:4173/', 5199))
      .toBe('http://127.0.0.1:5199/');
  });

  test('a non-200 response is surfaced rather than scanned', async () => {
    const status = await runner.checkUrl('http://127.0.0.1:1/', async () => ({ status: 404 }));
    expect(status).toBe(404);
  });

  test('an unreachable server is surfaced as its failure reason', async () => {
    const reason = await runner.checkUrl('http://127.0.0.1:1/', async () => {
      throw new Error('connect ECONNREFUSED');
    });
    expect(reason).toContain('ECONNREFUSED');
  });

  test('the level and the check tallies are read off the report', () => {
    expect(runner.readLevel({
      currentLevel: 2,
      score: { passed: 9, failed: 4, total: 58 },
    })).toEqual({ level: 2, passed: 9, failed: 4, total: 58 });
  });

  test('a report without a level is rejected instead of scoring zero', () => {
    expect(() => runner.readLevel({ score: { passed: 6 } }))
      .toThrow('no integer currentLevel');
    expect(() => runner.readLevel(null)).toThrow('no JSON object');
  });
});

describe('agent-readiness gate run', () => {
  // A fake botvisibility that prints whatever the test left in bot-output.txt and records its arguments.
  const FAKE_BOTVISIBILITY = `
const fs = require('fs');
fs.writeFileSync('bot-args.json', JSON.stringify(process.argv.slice(2)));
process.stderr.write('scanning\\n');
process.stdout.write(fs.readFileSync('bot-output.txt', 'utf-8'));
`;
  // The page exists only in the temp site, so the gate's 200 check fails unless the server serves that site.
  const CONFIG = { url: 'http://127.0.0.1:4173/v2/docs/page.html', minLevel: 1, minPassed: 6 };
  // Each run boots the static server in a child process, so allow more than Jest's 5 s default.
  const TIMEOUT_MS = 20_000;

  let gate: GateRoot;
  const setup = (config: unknown = CONFIG, source: string | null = FAKE_BOTVISIBILITY) => {
    gate = gateRoot('agent-readiness-', { file: 'agent-readiness.config.json', body: config }, {
      name: 'botvisibility', source: source ?? undefined,
    });
  };
  const report = (currentLevel: number, passed: number) =>
    writeFileSync(join(gate.root, 'bot-output.txt'), JSON.stringify({
      currentLevel, score: { passed, failed: 10 - passed, total: 10 },
    }));

  afterEach(() => rmSync(gate.root, { recursive: true, force: true }));

  test('passes at the floors, scans the served URL and keeps the report', async () => {
    setup();
    report(1, 6);
    const run = await runGate(runner.main, gate);
    expect(run.code).toBe(0);
    expect(run.stdout).toBe('ok   agent readiness level 1 (floor 1) — 6 passed (floor 6), 4 failed of 10 checks');
    expect(run.stderr).toContain('scanning');
    const [url, flag] = JSON.parse(readFileSync(join(gate.root, 'bot-args.json'), 'utf-8'));
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/v2\/docs\/page\.html$/);
    expect(url).not.toBe(CONFIG.url);
    expect(flag).toBe('--json');
    expect(JSON.parse(readFileSync(join(gate.root, '.agent-readiness', 'report.json'), 'utf-8')).currentLevel).toBe(1);
  }, TIMEOUT_MS);

  test('fails when a check that passed before now fails', async () => {
    setup();
    report(1, 5);
    const run = await runGate(runner.main, gate);
    expect(run.code).toBe(1);
    expect(run.stdout).toMatch(/^FAIL agent readiness level 1/);
    expect(run.stderr).toContain('5 checks pass, below the floor of 6');
    expect(run.stderr).not.toContain('level 1 is below');
  }, TIMEOUT_MS);

  test('fails when the level drops below its floor', async () => {
    setup();
    report(0, 7);
    const run = await runGate(runner.main, gate);
    expect(run.code).toBe(1);
    expect(run.stderr).toContain('agent readiness level 0 is below the floor of 1');
    expect(run.stderr).not.toContain('checks pass, below');
  }, TIMEOUT_MS);

  test('refuses to scan a URL the server does not serve', async () => {
    setup({ ...CONFIG, url: 'http://127.0.0.1:4173/missing.html' });
    report(1, 6);
    await expect(runGate(runner.main, gate)).rejects.toThrow(/^not served \(404\): .*missing\.html — the scan would score/);
    expect(existsSync(join(gate.root, 'bot-args.json'))).toBe(false);
  }, TIMEOUT_MS);

  test('fails when botvisibility prints no report', async () => {
    setup();
    writeFileSync(join(gate.root, 'bot-output.txt'), '  \n');
    await expect(runGate(runner.main, gate)).rejects.toThrow(/botvisibility wrote no report for .* \(exit 0\)/);
    expect(existsSync(join(gate.root, '.agent-readiness'))).toBe(false);
  }, TIMEOUT_MS);

  test('fails when botvisibility is not installed', async () => {
    setup(CONFIG, null);
    await expect(runGate(runner.main, gate)).rejects.toThrow(/^botvisibility could not be run: .*ENOENT/);
  }, TIMEOUT_MS);

  test.each([
    [{ ...CONFIG, url: '' }, 'url must be a non-empty string'],
    [{ ...CONFIG, minLevel: -1 }, 'minLevel must be a non-negative integer'],
    [{ ...CONFIG, minPassed: 0 }, 'minPassed must be a positive integer'],
  ])('rejects an invalid config before starting the server: %j', async (config, message) => {
    setup(config);
    await expect(runGate(runner.main, gate)).rejects.toThrow(message);
  });
});
