import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { runCli } from './cli-run.js';
import { agentMarkdownHref } from '../docs/.vitepress/agent-markdown.js';
import { copyMarkdownFrom } from '../docs/.vitepress/copy-markdown.js';
import { PAGE_REWRITES, pageSourceExcludes, pageUrl } from '../docs/.vitepress/page-url.js';
import { mapProse } from '../src/docgen/fences.js';
import { generateDocs } from '../src/docgen/index.js';
import { docsSiteUrl } from '../src/docgen/versions.js';

const ROOT = resolve(import.meta.dirname, '..');

/** Every file under `dir`, relative to it, sorted. */
function walk(dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const entryRel = rel ? join(rel, entry.name) : entry.name;
    if (entry.isDirectory()) {
      out.push(...walk(dir, entryRel));
    } else {
      out.push(entryRel);
    }
  }
  return out.sort();
}

function markdownLinks(markdown: string): string[] {
  const links: string[] = [];
  mapProse(markdown, (prose) => {
    const target = /(?:\]\(\s*|^\s{0,3}\[(?:\\.|[^\\\]\n])+\]:\s*)<?([^\s)>]+)>?/gm;
    links.push(...[...prose.matchAll(target)].map((match) => match[1]));
    return prose;
  });
  return links;
}

describe('agent-oriented Markdown twins', () => {
  let outDir: string;
  let agentOutDir: string;

  beforeAll(() => {
    outDir = mkdtempSync(join(tmpdir(), 'agent-md-canonical-'));
    agentOutDir = mkdtempSync(join(tmpdir(), 'agent-md-twins-'));
    generateDocs(
      { modules: ['constructs'] },
      { outDir, agentOutDir, packageRoot: ROOT, languages: ['ts', 'python'], overviewFile: join(outDir, 'index.md') },
    );
  });

  afterAll(() => {
    rmSync(outDir, { recursive: true, force: true });
    rmSync(agentOutDir, { recursive: true, force: true });
  });

  test('every generated page has a twin at the same site path, and nothing else is in the tree but the index', () => {
    const pages = walk(outDir).filter((f) => f.endsWith('.md'));
    const twins = walk(agentOutDir).filter((f) => f !== 'llms.txt');
    expect(twins.length).toBeGreaterThan(5);
    // Canonical pages sit at `<outDir>/docs/X.md` for the `/v2/docs/X` route and `<outDir>/index.md` for `/v2/`;
    // twins mirror the full route.
    expect(twins).toEqual(pages.map((p) => join('v2', p)));
    expect(twins).toContain(join('v2', 'index.md'));
  });

  test('llms.txt at the tree root lists every module overview twin exactly once, sorted, and nothing else', () => {
    const index = readFileSync(join(agentOutDir, 'llms.txt'), 'utf-8');
    expect(index.startsWith('# AWS CDK Reference\n\n> ')).toBe(true);
    expect(index).toContain('](https://docs.aws.amazon.com/cdk/api/sitemap.xml)');
    const listed = [...index.matchAll(/^- \[[^\]]+\]\(https:\/\/docs\.aws\.amazon\.com\/cdk\/api\/([^)]+)\): (\S+)$/gm)]
      .map((m) => ({ twin: m[1], module: m[2] }));
    const overviews = walk(agentOutDir).filter((f) => f.endsWith('-readme.md'));
    expect(listed.map((e) => e.twin).sort()).toEqual(overviews);
    expect(listed.map((e) => e.module)).toEqual([...listed.map((e) => e.module)].sort());
    expect(new Set(listed.map((e) => e.module)).size).toBe(listed.length);
    // The title is the overview's own H1, so an agent sees the library name rather than the package id.
    const constructs = listed.find((e) => e.module === 'constructs')!;
    const twin = readFileSync(join(agentOutDir, constructs.twin), 'utf-8');
    expect(index).toContain(`- [${/^# (.+)$/m.exec(twin)![1]}](`);
    // Every listed twin is a file that was written.
    for (const e of listed) {
      expect(existsSync(join(agentOutDir, e.twin))).toBe(true);
    }
  });

  test('the landing page names its twin too', () => {
    const landing = readFileSync(join(outDir, 'index.md'), 'utf-8');
    expect(landing.startsWith('---\nagentMarkdown: "/v2/index.md"\n')).toBe(true);
    expect(readFileSync(join(agentOutDir, 'v2', 'index.md'), 'utf-8').startsWith('# ')).toBe(true);
  });

  test('the canonical page names its twin in frontmatter, by the route with .md appended', () => {
    const page = readFileSync(join(outDir, 'docs', 'constructs.Node.md'), 'utf-8');
    expect(page.startsWith('---\nagentMarkdown: "/v2/docs/constructs.Node.md"\n')).toBe(true);
    // The rest of the frontmatter survives.
    expect(page).toContain('\ntitle: "Node"\n');
    expect(page).toMatch(/\noutlineMembers: .*\n/);
    expect(existsSync(join(agentOutDir, 'v2', 'docs', 'constructs.Node.md'))).toBe(true);
  });

  test('an overview page keeps its own frontmatter beside the key', () => {
    const readme = readFileSync(join(outDir, 'docs', 'constructs-readme.md'), 'utf-8');
    expect(readme.startsWith('---\nagentMarkdown: "/v2/docs/constructs-readme.md"\ntypeHeader: true\nupstreamEditUrl: ')).toBe(true);
    const twin = readFileSync(join(agentOutDir, 'v2', 'docs', 'constructs-readme.md'), 'utf-8');
    expect(twin.startsWith('# Constructs\n')).toBe(true);
    // The chip row becomes one classification line, as on a type page's twin.
    expect(twin).toMatch(/^# Constructs\n\nPackage · (Stable|Experimental)\n/);
    expect(twin).toContain('> **Separate package**');
  });

  test('the twin body is plain Markdown: content and every language kept, chrome gone', () => {
    const twin = readFileSync(join(agentOutDir, 'v2', 'docs', 'constructs.Node.md'), 'utf-8');
    const canonical = readFileSync(join(outDir, 'docs', 'constructs.Node.md'), 'utf-8');
    expect(twin.startsWith('# Node\n')).toBe(true);
    expect(twin).toContain('TypeScript:\n\n```ts');
    expect(twin).toContain('Python:\n\n```python');
    expect(twin).not.toContain('agentMarkdown');
    for (const marker of [
      '<LanguageTabs', 'lang-variant', '<Badge', 'data-pagefind', '<nav', '<table', '<td', 'v-pre', '---\n',
    ]) {
      expect(twin).not.toContain(marker);
    }
    // The metadata table is rewritten, not dropped: the page had one, and its rows survive as bullets.
    expect(canonical).toContain('<table class="type-metadata"');
    expect(twin).toMatch(/^- Source: /m);
    // Real content shrinks but survives: a documented member and its prose are still there.
    expect(twin).toContain('addDependency');
    expect(twin.length).toBeLessThan(canonical.length);
    expect(twin.length).toBeGreaterThan(canonical.length / 10);
  });

  test('site links in twins name emitted pages and external links stay external', () => {
    const siteUrl = docsSiteUrl();
    // The deployed shard build ships the twins, so check against the pages that build serves.
    const excludedPrefixes = pageSourceExcludes(true).map((pattern) => {
      // The test matches by directory prefix, so only `dir/**` patterns are supported.
      expect(pattern).toMatch(/^[^*?[\]{}]+\/\*\*$/);
      return pattern.slice(0, -2);
    });
    const excluded = ['.vitepress/', 'v2/', ...excludedPrefixes];
    const emittedPages = new Set([
      ...walk(outDir)
        .filter((file) => file.endsWith('.md'))
        .map((file) => pageUrl(`v2/${file}`, siteUrl)),
      ...walk(join(ROOT, 'docs'))
        .filter((file) => file.endsWith('.md') && !excluded.some((prefix) => file.startsWith(prefix)))
        .map((file) => pageUrl(PAGE_REWRITES[file] ?? file, siteUrl)),
    ]);
    const links = walk(agentOutDir)
      .filter((file) => file.endsWith('.md'))
      .flatMap((file) => markdownLinks(readFileSync(join(agentOutDir, file), 'utf-8')));
    const siteLinks = links.filter((link) => link.startsWith(siteUrl));
    const leftovers = links.filter((link) => link.startsWith('/') && !link.startsWith('//'));

    expect(leftovers).toEqual([]);
    expect(siteLinks.length).toBeGreaterThan(5);
    for (const link of siteLinks) {
      const path = link.split(/[?#]/, 1)[0];
      expect(path).not.toContain('.html.html');
      expect(emittedPages.has(path)).toBe(true);
    }
    expect(links.some((link) => link.startsWith('https://') && !link.startsWith(siteUrl))).toBe(true);
  });

  test('a build with one language emits one copy and no language labels', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agent-md-ts-'));
    try {
      const out = join(dir, 'docs');
      const agent = join(dir, 'agent');
      generateDocs({ modules: ['constructs'] }, { outDir: out, agentOutDir: agent, packageRoot: ROOT, languages: ['ts'] });
      const twin = readFileSync(join(agent, 'v2', 'docs', 'constructs.Node.md'), 'utf-8');
      expect(twin).toContain('```ts');
      expect(twin).not.toContain('TypeScript:');
      expect(twin).not.toContain('```python');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('without agentOutDir nothing changes: no key, no twins', () => {
    const plain = mkdtempSync(join(tmpdir(), 'agent-md-off-'));
    try {
      generateDocs({ modules: ['constructs'] }, { outDir: plain, packageRoot: ROOT, languages: ['ts'] });
      const page = readFileSync(join(plain, 'docs', 'constructs.Node.md'), 'utf-8');
      expect(page).not.toContain('agentMarkdown');
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
  });
});

describe('agentMarkdownHref', () => {
  test('mirrors the hosted path under the site base', () => {
    expect(agentMarkdownHref('/v2/docs/aws-cdk-lib.aws_s3.Bucket.md', '/'))
      .toBe('/v2/docs/aws-cdk-lib.aws_s3.Bucket.md');
    expect(agentMarkdownHref('/v2/docs/aws-cdk-lib.aws_s3.Bucket.md', '/cdk/api/')).toBe(
      '/cdk/api/v2/docs/aws-cdk-lib.aws_s3.Bucket.md',
    );
    expect(agentMarkdownHref('/v2/docs/x.md', '/cdk/api')).toBe('/cdk/api/v2/docs/x.md');
  });
});

describe('merge-shards overlays the twins once, after the shards', () => {
  test('--agent-markdown copies the tree into the merged site and reports the count', async () => {
    const work = mkdtempSync(join(tmpdir(), 'agent-md-merge-'));
    try {
      const shard = join(work, 'shard-0');
      mkdirSync(join(shard, 'v2', 'docs'), { recursive: true });
      writeFileSync(join(shard, 'index.html'), '<html></html>');
      writeFileSync(join(shard, 'v2', 'docs', 'pkg.Type.html'), '<html></html>');
      writeFileSync(join(shard, 'hashmap.json'), '{"a":"1"}');
      const agent = join(work, 'agent');
      mkdirSync(join(agent, 'v2', 'docs'), { recursive: true });
      writeFileSync(join(agent, 'v2', 'docs', 'pkg.Type.md'), '# Type\n');
      const out = join(work, 'docs', '.vitepress', 'dist');

      const { stdout: log } = await runCli(join(ROOT, 'scripts', 'merge-shards.cjs'), {
        cwd: work,
        args: [out, '--agent-markdown', agent, shard],
      });

      expect(readFileSync(join(out, 'v2', 'docs', 'pkg.Type.md'), 'utf-8')).toBe('# Type\n');
      const rootTwin = readFileSync(join(out, 'index.md'), 'utf-8');
      expect(rootTwin).toContain('# AWS CDK API Reference');
      expect(rootTwin).toContain('## What is the AWS CDK');
      expect(rootTwin).toContain('## Getting started');
      expect(rootTwin).not.toContain('layout: home');
      expect(existsSync(join(out, 'v2', 'docs', 'pkg.Type.html'))).toBe(true);
      expect(JSON.parse(readFileSync(join(out, 'hashmap.json'), 'utf-8'))).toEqual({ a: '1' });
      expect(log).toContain('1 HTML pages'.replace('1 HTML', '2 HTML'));
      expect(log).toContain('2 Markdown twins');
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  test('a symbolic-link entry is refused instead of copied', () => {
    const work = mkdtempSync(join(tmpdir(), 'agent-md-symlink-'));
    try {
      const agent = join(work, 'agent');
      mkdirSync(join(agent, 'v2', 'docs'), { recursive: true });
      const target = join(work, 'outside.md');
      writeFileSync(target, '# Outside\n');
      symlinkSync(target, join(agent, 'v2', 'docs', 'linked.md'));

      mkdirSync(join(work, 'site'));
      expect(() => execFileSync(
        'node',
        [join(ROOT, 'scripts', 'agent-markdown-overlay.cjs'), agent, join(work, 'site')],
        { encoding: 'utf-8', cwd: work, stdio: 'pipe' },
      )).toThrow(/agent markdown overlay refuses symbolic link/);
      expect(existsSync(join(work, 'site', 'v2', 'docs', 'linked.md'))).toBe(false);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  test('the twins never enter a VitePress build: the tree lives outside docs/', () => {
    const cli = readFileSync(join(ROOT, 'src', 'docgen', 'cli.ts'), 'utf-8');
    expect(cli).toMatch(/agentOutDir: path\.join\(root, 'dist-agent-markdown'\)/);
    // The local sharded build overlays the twins itself; a single-shard run (one CI matrix leg, whose dist is a
    // shard artifact) does not, so the twins travel once, in their own artifact.
    const shardBuild = readFileSync(join(ROOT, 'scripts', 'local-shard-build.sh'), 'utf-8');
    expect(shardBuild).toContain('[ -n "$SINGLE" ] || AGENT_MARKDOWN=(--agent-markdown dist-agent-markdown)');
    expect(shardBuild).toContain('"${AGENT_MARKDOWN[@]}" "${MERGE_SOURCES[@]}"');
    // shard-prune only ever touches docs/; the agent tree is not under it.
    expect(readFileSync(join(ROOT, 'scripts', 'shard-prune.cjs'), 'utf-8')).not.toContain('agent');
  });
});

describe('the page advertises its twin only when one exists', () => {
  const config = readFileSync(join(ROOT, 'docs', '.vitepress', 'config.mts'), 'utf-8');

  test('the head carries the llms.txt-style alternate link, from the same key', () => {
    expect(config).toContain('transformHead');
    expect(config).toContain('rel: "alternate", type: "text/markdown"');
    expect(config).toContain('pageData.frontmatter.agentMarkdown');
  });

  test('the head carries the site index as a text/plain alternate on every page, unconditionally', () => {
    // The twin link is gated on the page having a twin; the index link is not, since the index exists whenever the
    // twins do and is the file an agent that landed anywhere should be able to start from.
    expect(config).toMatch(/head\.push\(\["link", \{ rel: "alternate", type: "text\/plain", href: agentMarkdownHref\("llms\.txt"/);
    const guarded = config.indexOf('if (typeof twin === "string")');
    expect(config.indexOf('type: "text/plain"')).toBeLessThan(guarded);
  });
});

describe('agent-oriented Markdown twins with every site language', () => {
  // The Initializer signature block comes from docgen's own translators, not rosetta, so its five copies do not
  // depend on which snippets a library's tablet happens to translate.
  test('the Node twin carries the Initializer in all five languages, in site order, and members stay canonical', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agent-md-all-'));
    try {
      const out = join(dir, 'docs');
      const agent = join(dir, 'agent');
      generateDocs(
        { modules: ['constructs'] },
        { outDir: out, agentOutDir: agent, packageRoot: ROOT, languages: ['ts', 'python', 'java', 'dotnet', 'go'] },
      );
      const twin = readFileSync(join(agent, 'v2', 'docs', 'constructs.Node.md'), 'utf-8');
      const section = twin.indexOf('\n## Initializer\n');
      expect(section).toBeGreaterThan(-1);
      const end = twin.indexOf('\n## ', section + 1);
      expect(end).toBeGreaterThan(section);
      const initializer = twin.slice(section, end);
      const labels = [
        'TypeScript:\n\n```ts', 'Python:\n\n```python', 'Java:\n\n```java', 'C#:\n\n```csharp', 'Go:\n\n```go',
      ];
      const at = labels.map((label) => initializer.indexOf(label));
      expect(at.every((i) => i >= 0)).toBe(true);
      expect([...at].sort((x, y) => x - y)).toEqual(at);
      // Members keep the canonical (TypeScript) name only; no member bullet is spelled in snake case.
      expect(twin).toMatch(/^- `addr`: string — /m);
      expect(twin).not.toMatch(/^\s*- `[a-z]+_[a-z_]+/m);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});

describe('copyMarkdownFrom', () => {
  const clipboard = () => {
    const written: string[] = [];
    return { written, writeText: async (text: string) => void written.push(text) };
  };

  test('writes the fetched Markdown to the clipboard and reports success', async () => {
    const board = clipboard();
    const fetched: string[] = [];
    const result = await copyMarkdownFrom('/v2/docs/x.md', {
      fetch: async (url) => {
        fetched.push(url);
        return { ok: true, text: async () => '# X\n' };
      },
      clipboard: board,
    });
    expect(result).toBe('copied');
    expect(fetched).toEqual(['/v2/docs/x.md']);
    expect(board.written).toEqual(['# X\n']);
  });

  test('reports failure and writes nothing when the file cannot be fetched', async () => {
    const board = clipboard();
    expect(await copyMarkdownFrom('/x.md', { fetch: async () => ({ ok: false, text: async () => 'no' }), clipboard: board })).toBe(
      'failed',
    );
    expect(await copyMarkdownFrom('/x.md', { fetch: async () => { throw new Error('offline'); }, clipboard: board })).toBe('failed');
    expect(board.written).toEqual([]);
  });

  test('reports failure when the clipboard refuses the text', async () => {
    const result = await copyMarkdownFrom('/x.md', {
      fetch: async () => ({ ok: true, text: async () => '# X' }),
      clipboard: { writeText: async () => { throw new Error('denied'); } },
    });
    expect(result).toBe('failed');
  });

  test('starts the clipboard write before the fetch finishes, so a slow fetch cannot outlast the click', async () => {
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const written: string[] = [];
    const pending = copyMarkdownFrom('/x.md', {
      fetch: async () => {
        await gate;
        order.push('fetched');
        return { ok: true, text: async () => '# X' };
      },
      clipboard: {
        writeText: async () => { throw new Error('writeText must not be used'); },
        write: async (items) => {
          order.push('write started');
          written.push(await (items[0] as Promise<string>));
        },
      },
      item: (text) => text,
    });
    await Promise.resolve();
    release();
    expect(await pending).toBe('copied');
    expect(order).toEqual(['write started', 'fetched']);
    expect(written).toEqual(['# X']);
  });

  test('falls back to writeText when the browser has write but no ClipboardItem', async () => {
    const board = clipboard();
    const result = await copyMarkdownFrom('/x.md', {
      fetch: async () => ({ ok: true, text: async () => '# X' }),
      clipboard: { ...board, write: async () => { throw new Error('write must not be used without item'); } },
    });
    expect(result).toBe('copied');
    expect(board.written).toEqual(['# X']);
  });

  test('reports failure from the write path when the file cannot be fetched', async () => {
    const result = await copyMarkdownFrom('/x.md', {
      fetch: async () => ({ ok: false, text: async () => 'no' }),
      clipboard: { writeText: async () => undefined, write: async (items) => void (await (items[0] as Promise<string>)) },
      item: (text) => text,
    });
    expect(result).toBe('failed');
  });
});
