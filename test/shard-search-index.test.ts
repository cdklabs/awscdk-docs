import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { jest } from '@jest/globals';
import { resolveConfig, type SiteConfig } from 'vitepress';

// A shard renders only part of the site, so it must write no Pagefind index: the merge step indexes the whole tree
// once. This resolves the real site config the way `vitepress build` does, then runs its build-end hook over a
// one-page output directory, with and without SHARD_BUILD.

const DOCS = join(import.meta.dirname, '..', 'docs');

async function runBuildEnd(env: Record<string, string>): Promise<string[]> {
  const saved = { SHARD_BUILD: process.env.SHARD_BUILD, DOCS_BUILD_ID: process.env.DOCS_BUILD_ID };
  delete process.env.SHARD_BUILD;
  Object.assign(process.env, env);
  const outDir = mkdtempSync(join(tmpdir(), 'shard-search-index-'));
  try {
    const site = await resolveConfig(DOCS, 'build', 'production');
    // Vite calls configResolved during a real build; the Pagefind plugin hooks the build end there.
    const plugins = (site.userConfig.vite?.plugins ?? []) as unknown[];
    for (const plugin of plugins.flat(Infinity) as Array<{ configResolved?: unknown } | null>) {
      const hook = plugin?.configResolved;
      if (typeof hook === 'function') await hook({ vitepress: site });
    }
    writeFileSync(
      join(outDir, 'index.html'),
      '<!doctype html><html lang="en"><body data-pagefind-body><h1>Bucket</h1><p>An S3 bucket.</p></body></html>',
    );
    await site.buildEnd?.({ ...site, outDir } as SiteConfig);
    return readdirSync(outDir).sort();
  } finally {
    rmSync(outDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

describe('Pagefind indexing at the end of the build', () => {
  beforeEach(() => {
    for (const method of ['log', 'time', 'timeEnd'] as const) jest.spyOn(console, method).mockImplementation(() => {});
  });

  test('a full build writes the search index', async () => {
    const files = await runBuildEnd({});
    expect(files).toEqual(['index.html', 'pagefind']);
  }, 120_000);

  test('a shard build writes no search index', async () => {
    const files = await runBuildEnd({ SHARD_BUILD: '1', DOCS_BUILD_ID: 'test' });
    expect(files).toEqual(['index.html']);
  }, 120_000);
});
