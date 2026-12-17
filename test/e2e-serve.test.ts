import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { request } from 'http';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

const ROOT = resolve(import.meta.dirname, '..');

// The static server every browser gate runs against: what it answers for a page, a directory, an unknown address,
// and an address that tries to leave the served root.
describe('e2e-serve.cjs', () => {
  // Spawning a Node process inside a busy suite can take seconds, so a test's timeout stays above the boot guard of
  // every server it boots.
  const BOOT_GUARD_MS = 15_000;
  const TEST_TIMEOUT_MS = BOOT_GUARD_MS + 5_000;
  const TWO_BOOT_TIMEOUT_MS = 2 * BOOT_GUARD_MS + 5_000;
  const SECRET = 'outside the served root';

  let dir: string;
  let served: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'e2e-serve-'));
    served = join(dir, 'root');
    mkdirSync(join(served, 'guide'), { recursive: true });
    writeFileSync(join(served, 'guide', 'index.html'), '<p>guide index</p>');
    writeFileSync(join(served, 'page.html'), '<p>page</p>');
    writeFileSync(join(served, 'data.bin'), 'bytes');
    writeFileSync(join(dir, 'secret.txt'), SECRET);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** Boots the server on an OS-assigned port over `root` and resolves the bound port. */
  const boot = (root: string): Promise<{ port: number; stop: () => void }> =>
    new Promise((res, rej) => {
      const child = spawn(process.execPath, [resolve(ROOT, 'scripts/e2e-serve.cjs'), '0'], {
        cwd: ROOT,
        env: { ...process.env, E2E_SERVE_ROOT: root, E2E_SERVE_GZIP: '' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        rej(new Error('server did not start'));
      }, BOOT_GUARD_MS);
      let stderr = '';
      child.stderr.on('data', (b: Buffer) => {
        stderr += b.toString();
      });
      // A server that dies at startup fails at once, with its own error.
      child.on('exit', (code) => {
        clearTimeout(timer);
        rej(new Error(`server exited with ${code} before listening: ${stderr}`));
      });
      child.stdout.on('data', (b: Buffer) => {
        const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(b.toString());
        if (m) {
          clearTimeout(timer);
          res({ port: Number(m[1]), stop: () => child.kill('SIGTERM') });
        }
      });
    });

  /** One request with the path sent exactly as written, so `..` segments reach the server unnormalized. */
  const get = (port: number, path: string): Promise<{ status: number; type?: string; body: string }> =>
    new Promise((res, rej) => {
      const req = request({ host: '127.0.0.1', port, path }, (r) => {
        let body = '';
        r.setEncoding('utf-8');
        r.on('data', (c: string) => {
          body += c;
        });
        r.on('end', () => res({ status: r.statusCode ?? 0, type: r.headers['content-type'], body }));
      });
      req.on('error', rej);
      req.end();
    });

  const withServer = async (root: string, run: (port: number) => Promise<void>) => {
    const s = await boot(root);
    try {
      await run(s.port);
    } finally {
      s.stop();
    }
  };

  test('serves a page with its content type, ignoring the query', async () => {
    await withServer(served, async (port) => {
      const r = await get(port, '/page.html?lang=python');
      expect(r).toEqual({ status: 200, type: 'text/html; charset=utf-8', body: '<p>page</p>' });
    });
  }, TEST_TIMEOUT_MS);

  test("serves a directory's index.html at the directory address", async () => {
    await withServer(served, async (port) => {
      for (const path of ['/guide', '/guide/']) {
        const r = await get(port, path);
        expect(r.status).toBe(200);
        expect(r.body).toBe('<p>guide index</p>');
      }
    });
  }, TEST_TIMEOUT_MS);

  test('serves an unknown extension as octet-stream', async () => {
    await withServer(served, async (port) => {
      const r = await get(port, '/data.bin');
      expect(r).toEqual({ status: 200, type: 'application/octet-stream', body: 'bytes' });
    });
  }, TEST_TIMEOUT_MS);

  test('answers an unknown address with 404 and the root 404 page when there is one', async () => {
    const withPage = join(dir, 'with-404');
    mkdirSync(withPage, { recursive: true });
    writeFileSync(join(withPage, '404.html'), '<p>not here</p>');
    await withServer(withPage, async (port) => {
      expect(await get(port, '/missing.html')).toEqual({
        status: 404,
        type: 'text/html; charset=utf-8',
        body: '<p>not here</p>',
      });
      // Asked for by name, the 404 page is still a 404.
      expect((await get(port, '/404.html')).status).toBe(404);
    });
    await withServer(served, async (port) => {
      const r = await get(port, '/missing.html');
      expect(r.status).toBe(404);
      expect(r.body).toBe('Not found');
    });
  }, TWO_BOOT_TIMEOUT_MS);

  test('never serves a file outside the root', async () => {
    // The positive control: served from one level up, the file is readable.
    await withServer(dir, async (port) => {
      expect((await get(port, '/secret.txt')).body).toBe(SECRET);
    });
    await withServer(served, async (port) => {
      for (const path of [
        '/../secret.txt',
        '/%2e%2e/secret.txt',
        '/..%2fsecret.txt',
        '/guide/../../secret.txt',
        '/%2e%2e%2f%2e%2e%2fsecret.txt',
        `/${join(dir, 'secret.txt')}`,
      ]) {
        const r = await get(port, path);
        expect([path, r.status]).toEqual([path, 404]);
        expect(r.body).not.toContain(SECRET);
      }
    });
  }, TWO_BOOT_TIMEOUT_MS);
});
