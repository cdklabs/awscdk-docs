import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');
const SCRIPT = join(ROOT, 'scripts', 'package-site.sh');
const BASH = execFileSync('bash', ['-c', 'command -v bash'], { encoding: 'utf-8' }).trim();
const MB = 1048576;

describe('package-site.sh', () => {
  let dir: string;
  let bin: string;
  let dist: string;

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'package-site-')));
    bin = join(dir, 'bin');
    dist = join(dir, 'dist');
    mkdirSync(bin);
    mkdirSync(dist);
    writeFileSync(join(dist, 'index.html'), '<html></html>');
    // PATH holds only the tools the script needs, so whether 7z is installed on this machine does not matter.
    for (const tool of ['rm', 'wc', 'head']) {
      symlinkSync(execFileSync('bash', ['-c', `command -v ${tool}`], { encoding: 'utf-8' }).trim(), join(bin, tool));
    }
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  // A stand-in archiver: logs its name, working directory and arguments, and writes `bytes` to the archive path,
  // which both real tools take as their second-to-last argument.
  const stub = (name: string, bytes: number) => {
    const path = join(bin, name);
    writeFileSync(path, [
      `#!${BASH}`,
      `echo "${name} $PWD $*" >> "${join(dir, 'calls.log')}"`,
      `head -c ${bytes} /dev/zero > "\${@: -2:1}"`,
      '',
    ].join('\n'), { mode: 0o755 });
  };

  const run = (args: string[], env: Record<string, string> = {}) =>
    spawnSync(BASH, [SCRIPT, ...args], { cwd: dir, encoding: 'utf-8', env: { PATH: bin, ...env } });

  const calls = () => readFileSync(join(dir, 'calls.log'), 'utf-8').trim().split('\n');

  test('zips the contents of the dist root with zip when 7z is missing', () => {
    stub('zip', 10);
    const result = run([dist, join(dir, 'site.zip')]);
    expect(result.status).toBe(0);
    expect(calls()).toEqual([`zip ${dist} -qry ${join(dir, 'site.zip')} .`]);
    expect(result.stdout).toContain('Site zip is 0 MB (limit 900 MB)');
  });

  test('prefers 7z when it is installed', () => {
    stub('zip', 10);
    stub('7z', 10);
    expect(run([dist, join(dir, 'site.zip')]).status).toBe(0);
    expect(calls()).toEqual([`7z ${dist} a -tzip -mmt=on -bso0 -bsp0 ${join(dir, 'site.zip')} .`]);
  });

  test('resolves a relative zip path against the caller, not the dist root', () => {
    stub('zip', 10);
    expect(run([dist, 'out.zip']).status).toBe(0);
    expect(calls()).toEqual([`zip ${dist} -qry ${join(dir, 'out.zip')} .`]);
    expect(statSync(join(dir, 'out.zip')).size).toBe(10);
  });

  test('replaces an existing zip instead of adding to it', () => {
    writeFileSync(join(dir, 'site.zip'), 'stale');
    // The stub appends, so a leftover file would make the archive larger than what the stub wrote.
    writeFileSync(join(bin, 'zip'), [
      `#!${BASH}`,
      'head -c 10 /dev/zero >> "${@: -2:1}"',
      '',
    ].join('\n'), { mode: 0o755 });
    expect(run([dist, join(dir, 'site.zip')]).status).toBe(0);
    expect(statSync(join(dir, 'site.zip')).size).toBe(10);
  });

  test('fails when the zip is larger than MAX_ZIP_MB', () => {
    stub('zip', 3 * MB);
    const result = run([dist, join(dir, 'site.zip')], { MAX_ZIP_MB: '2' });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('Site zip is 3 MB (limit 2 MB)');
    expect(result.stderr).toContain('::error::Site zip is 3 MB');
  });

  test('passes at exactly MAX_ZIP_MB', () => {
    stub('zip', 2 * MB);
    expect(run([dist, join(dir, 'site.zip')], { MAX_ZIP_MB: '2' }).status).toBe(0);
  });

  test('exits 2 without archiving when the dist root is missing', () => {
    stub('zip', 10);
    const result = run([join(dir, 'missing'), join(dir, 'site.zip')]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`dist root not found: ${join(dir, 'missing')}`);
    expect(() => statSync(join(dir, 'calls.log'))).toThrow();
  });
});
