import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { expect, jest } from '@jest/globals';

/** A temp gate root: config file, a fake CLI in node_modules/.bin, and a small site for the static server. */
export interface GateRoot {
  readonly root: string;
  readonly site: string;
}

/**
 * Make a gate root. `bin.source` is the body of a Node script installed as `node_modules/.bin/<bin.name>`;
 * leave it out to test a missing binary.
 */
export function gateRoot(
  prefix: string,
  config: { file: string; body: unknown },
  bin: { name: string; source?: string },
): GateRoot {
  const root = mkdtempSync(join(tmpdir(), prefix));
  writeFileSync(join(root, config.file), JSON.stringify(config.body));
  if (bin.source !== undefined) {
    const binDir = join(root, 'node_modules', '.bin');
    mkdirSync(binDir, { recursive: true });
    const binPath = join(binDir, bin.name);
    writeFileSync(binPath, `#!${process.execPath}\n${bin.source}`);
    chmodSync(binPath, 0o755);
  }
  const site = join(root, 'site');
  mkdirSync(join(site, 'v2', 'docs'), { recursive: true });
  writeFileSync(join(site, 'index.html'), '<!doctype html><title>home</title>');
  writeFileSync(join(site, 'v2', 'docs', 'page.html'), '<!doctype html><title>page</title>');
  return { root, site };
}

/** What one in-process gate run printed, and the exit code it returned. */
export interface GateRun {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Run a gate's main() in this process against `gate`, with the static server serving `gate.site`. */
export async function runGate(main: (root: string) => Promise<number>, gate: GateRoot): Promise<GateRun> {
  const saved = process.env.E2E_SERVE_ROOT;
  const stdout: string[] = [];
  const stderr: string[] = [];
  const log = jest.spyOn(console, 'log').mockImplementation((...line) => void stdout.push(line.join(' ')));
  const error = jest.spyOn(console, 'error').mockImplementation((...line) => void stderr.push(line.join(' ')));
  const out = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  const err = jest.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    stderr.push(String(chunk));
    return true;
  });
  const sigintListeners = process.listenerCount('SIGINT');
  try {
    process.env.E2E_SERVE_ROOT = gate.site;
    const code = await main(gate.root);
    return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  } finally {
    log.mockRestore();
    error.mockRestore();
    out.mockRestore();
    err.mockRestore();
    if (saved === undefined) {
      delete process.env.E2E_SERVE_ROOT;
    } else {
      process.env.E2E_SERVE_ROOT = saved;
    }
    // The gate removes its SIGINT handler when it finishes, pass or throw.
    expect(process.listenerCount('SIGINT')).toBe(sigintListeners);
  }
}
