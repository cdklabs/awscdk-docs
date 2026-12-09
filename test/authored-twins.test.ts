import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve, sep } from 'path';
import { createMarkdownRenderer } from 'vitepress';
import { PAGE_REWRITES, pageSourceExcludes } from '../docs/.vitepress/page-url.js';
import {
  AUTHORED_PAGE_REWRITES,
  AUTHORED_SKIP_DIRS,
  authoredPagePath,
  authoredTwinFor,
  isAuthoredSource,
} from '../src/authored-twins.js';
import { generateDocs } from '../src/docgen/index.js';
import { absoluteDocsUrl, readVersionsData, TRACKED_PACKAGES, VERSION_SNAPSHOT_FILE } from '../src/docgen/versions.js';

const ROOT = resolve(import.meta.dirname, '..');
const DOCS = join(ROOT, 'docs');

describe('which pages have a Markdown twin that docgen does not name itself', () => {
  test('every hand-written page with the page frame has one, at its route with .md', () => {
    expect(authoredTwinFor('skills.md')).toBe('/skills.md');
    expect(authoredTwinFor('stability.md', {})).toBe('/stability.md');
    expect(authoredTwinFor('versions.md', { layout: 'doc' })).toBe('/versions.md');
    // A page added later needs nothing but to exist, in a folder too.
    expect(authoredTwinFor('a-new-page.md')).toBe('/a-new-page.md');
    expect(authoredTwinFor('guides/deep.md')).toBe('/guides/deep.md');
  });

  test('a rewritten page is answered at the path it is served at, not at its source path', () => {
    expect(authoredTwinFor('v2/docs/aws-construct-library.md')).toBe('/v2/docs/aws-construct-library.md');
    expect(authoredTwinFor('aws-construct-library.md')).toBeUndefined();
    expect(authoredPagePath('aws-construct-library.md')).toBe('v2/docs/aws-construct-library.md');
    expect(authoredPagePath('skills.md')).toBe('skills.md');
    // The site config serves the page through the same map.
    expect(PAGE_REWRITES).toBe(AUTHORED_PAGE_REWRITES);
    for (const source of Object.keys(AUTHORED_PAGE_REWRITES)) {
      expect(existsSync(join(DOCS, source))).toBe(true);
    }
  });

  test('the homepage, a page in another layout, a generated page, a decision record and a proof page have none', () => {
    expect(authoredTwinFor('index.md', { layout: 'home' })).toBeUndefined();
    expect(authoredTwinFor('bare.md', { layout: 'page' })).toBeUndefined();
    expect(authoredTwinFor('none.md', { layout: false })).toBeUndefined();
    expect(authoredTwinFor('v2/docs/aws-cdk-lib.aws_s3.Bucket.md')).toBeUndefined();
    expect(authoredTwinFor('v2/index.md')).toBeUndefined();
    expect(authoredTwinFor('adr/2026-12-08-shared-page-frame.md')).toBeUndefined();
    expect(authoredTwinFor('spike/proof.md')).toBeUndefined();
    expect(isAuthoredSource('public/readme.md')).toBe(false);
    expect(isAuthoredSource('versions.data.ts')).toBe(false);
    // A name that only starts like a skipped directory is a page.
    expect(isAuthoredSource('v2-migration.md')).toBe(true);
    expect(isAuthoredSource('adr.md')).toBe(true);
  });

  test('every directory the site does not serve is one docgen writes no twin for', () => {
    // The site config excludes sources by these patterns. A directory excluded there and not skipped here would
    // have its pages' Markdown published at a `.md` address with no page beside it.
    for (const shardBuild of [true, false]) {
      const excluded = pageSourceExcludes(shardBuild);
      expect(excluded.length).toBeGreaterThan(0);
      for (const pattern of excluded) {
        expect(pattern).toMatch(/^[^/*]+\/\*\*$/);
        expect(AUTHORED_SKIP_DIRS).toContain(pattern.replace(/\/\*\*$/, ''));
      }
    }
  });
});

describe('docgen writes the twins of the hand-written pages', () => {
  let outDir: string;
  let agentOutDir: string;
  const twin = (route: string): string => readFileSync(join(agentOutDir, route), 'utf-8');

  beforeAll(() => {
    outDir = mkdtempSync(join(tmpdir(), 'authored-twins-canonical-'));
    agentOutDir = mkdtempSync(join(tmpdir(), 'authored-twins-'));
    generateDocs(
      { modules: ['constructs'] },
      {
        outDir,
        agentOutDir,
        packageRoot: ROOT,
        languages: ['ts'],
        overviewFile: join(outDir, 'index.md'),
        overviewSourceFile: join(DOCS, 'aws-construct-library.md'),
        authoredDocsDir: DOCS,
        versionsSnapshotFile: join(ROOT, VERSION_SNAPSHOT_FILE),
      },
    );
  });

  afterAll(() => {
    rmSync(outDir, { recursive: true, force: true });
    rmSync(agentOutDir, { recursive: true, force: true });
  });

  test('each page has a file at its twin path, with its title as the first line', () => {
    expect(twin('skills.md').startsWith('# Agent Skills\n')).toBe(true);
    expect(twin('stability.md').startsWith('# API Stability\n')).toBe(true);
    expect(twin('versions.md').startsWith('# AWS CDK Versions\n')).toBe(true);
    expect(twin('v2/docs/aws-construct-library.md').startsWith('# AWS Construct Library\n')).toBe(true);
  });

  test('the twin holds the page text and none of the page markup or frontmatter', () => {
    const skills = twin('skills.md');
    expect(skills).toContain('teaches a coding agent how to work in a CDK codebase');
    expect(skills).not.toMatch(/^---$/m);
    expect(skills).not.toContain('date:');
    const library = twin('v2/docs/aws-construct-library.md');
    expect(library).toContain('The AWS Construct Library is the set of classes');
    expect(library).not.toContain('<LanguageTabs');
    expect(library).not.toContain('lang-variant');
  });

  test('the Construct Library page has the same text as the twin of the /v2/ landing page', () => {
    expect(twin('v2/docs/aws-construct-library.md')).toBe(twin('v2/index.md'));
  });

  test('the versions twin lists every tracked package and the v1 row, with absolute links', () => {
    const versions = twin('versions.md');
    const rows = versions.split('\n').filter((line) => /^\| .*\(`.*`\) \|/.test(line));
    expect(rows).toHaveLength(TRACKED_PACKAGES.length + 1);
    for (const pkg of TRACKED_PACKAGES) {
      expect(rows.some((row) => row.includes(`(\`${pkg.name}\`)`))).toBe(true);
    }
    expect(versions).toContain('| Package | Current version | Released |');
    // Every link in the table is absolute: a relative docs link would mean nothing to an agent.
    for (const row of rows) {
      for (const target of [...row.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1])) {
        expect(target).toMatch(/^https:\/\//);
      }
    }
    expect(versions).toContain('AWS CDK v1 is end-of-support since ');
    expect(versions).toMatch(/versions\.json/);
  });

  test('every value the versions page shows is in its twin', () => {
    // The page draws its table with a Vue template and the twin writes its own, so only the data is shared. These
    // are the fields that template reads; a field it starts to read belongs here and in the twin.
    const versions = twin('versions.md');
    const data = readVersionsData(join(ROOT, VERSION_SNAPSHOT_FILE));
    expect(data.packages.length).toBeGreaterThan(1);
    for (const pkg of data.packages) {
      const row = versions.split('\n').find((line) => line.includes(`(\`${pkg.name}\`)`));
      expect(row).toBeDefined();
      expect(row).toContain(`| ${pkg.label} (`);
      expect(row).toContain(`[v${pkg.current.version}](${pkg.current.releaseUrl})`);
      expect(row).toContain(`[docs](${absoluteDocsUrl(pkg.docsUrl)})`);
      expect(row).toContain(`| ${pkg.current.releaseDate} |`);
    }
    // The data's own date, labeled as such: the page's "Last updated" follows the build stamp, which the twin lacks.
    expect(versions).toContain(`Version data as of ${data.generatedAt.slice(0, 10)}, also as JSON: `);
    expect(versions).not.toContain('Last updated');
    expect(versions).toContain(`AWS CDK v1 is end-of-support since ${data.v1EndOfSupport};`);
    // The template reads these names and no others from the data.
    const template = readFileSync(join(DOCS, 'versions.md'), 'utf-8');
    const read = [...template.matchAll(/\b(?:pkg|data)\.([\w.]+)/g)].map((match) => match[1]);
    expect([...new Set(read)].sort()).toEqual([
      'current.releaseDate',
      'current.releaseUrl',
      'current.version',
      'docsUrl',
      'generatedAt',
      'label',
      'name',
      'packages',
      'v1EndOfSupport',
    ]);
  });

  test('the versions twin keeps the page text above its table', () => {
    const versions = twin('versions.md');
    expect(versions).toContain('Current releases of the AWS CDK packages with links to release notes');
    expect(versions.indexOf('Current releases')).toBeLessThan(versions.indexOf('| Package |'));
    expect(versions).not.toContain('<script');
    expect(versions).not.toContain('{{');
  });

  test('the versions twin says what the page says about v1, in the same words', () => {
    const data = readVersionsData(join(ROOT, VERSION_SNAPSHOT_FILE));
    const line = readFileSync(join(DOCS, 'versions.md'), 'utf-8')
      .split('\n')
      .map((text) => text.trim())
      .find((text) => text.startsWith('AWS CDK v1 '));
    expect(line).toBeDefined();
    expect(twin('versions.md')).toContain(line!.replace('{{ data.v1EndOfSupport }}', data.v1EndOfSupport));
  });

  test('the words the versions page spells out in its table and closing lines are in its twin', () => {
    // The twin writes its own table header and closing lines. The words the page's template spells out are compared
    // here, so a column label, a fixed cell or a sentence added to the template fails until the twin has it too.
    const page = readFileSync(join(DOCS, 'versions.md'), 'utf-8');
    const versions = twin('versions.md');
    const block = (source: string, pattern: RegExp): string => {
      const found = pattern.exec(source)?.[1];
      expect(found).toBeDefined();
      return found!;
    };
    /** The text of a template block: tags off, whitespace collapsed, interpolations kept. */
    const text = (html: string): string => html
      .replace(/<br\s*\/?>/g, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const INTERPOLATION = /\{\{.*?\}\}/g;

    const table = block(page, /<table class="versions-table">([\s\S]*?)<\/table>/);
    const labels = [...table.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((match) => match[1].trim());
    expect(labels.length).toBeGreaterThan(0);
    expect(versions).toContain(`| ${labels.join(' | ')} |`);

    // The fixed words of a table row, such as the `v` before a version and the `docs` link text.
    const words = text(block(table, /<tbody>([\s\S]*?)<\/tbody>/))
      .replace(INTERPOLATION, ' ')
      .split(/\s+/)
      .filter((word) => /[A-Za-z]/.test(word));
    expect(words.length).toBeGreaterThan(0);
    const rows = versions.split('\n').filter((line) => /^\| .*\(`.*`\) \|/.test(line));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      for (const word of words) {
        expect(row).toContain(word);
      }
    }

    // The sentences the twin words differently on purpose, each with the words it uses.
    const reworded: Record<string, string> = {
      // The twin has no build stamp to follow, so it states the date of its data.
      'Last updated {{ lastUpdated }}.': 'Version data as of ',
      // The twin has no link text to click, so it names the address.
      'Download version information as JSON.': 'also as JSON: ',
    };
    const sentences = text(block(page, /<p class="versions-generated-at">([\s\S]*?)<\/p>/)).split(/(?<=\.)\s+/);
    expect(sentences).toEqual(expect.arrayContaining(Object.keys(reworded)));
    for (const sentence of sentences) {
      const expected = sentence in reworded
        ? [reworded[sentence]]
        : sentence.split(INTERPOLATION).map((part) => part.trim()).filter((part) => /[A-Za-z]/.test(part));
      expect(expected.length).toBeGreaterThan(0);
      for (const part of expected) {
        expect(versions).toContain(part);
      }
    }
  });

  test('the pages docgen wrote a twin for are the pages the site config names one for', async () => {
    // The site config calls `authoredTwinFor` with the frontmatter VitePress parsed; docgen reads the layout with
    // a parser of its own. Each real source goes through VitePress's markdown pipeline here, which fills
    // `env.frontmatter` with the object the config receives, so the two parsers are compared on the real files.
    const md = await createMarkdownRenderer(DOCS);
    const served = readdirSync(DOCS, { recursive: true, encoding: 'utf-8' })
      .map((file) => file.split(sep).join('/'))
      .filter((file) => isAuthoredSource(file));
    expect(served).toContain('index.md');
    const named = served
      .map((source) => {
        const env: { frontmatter?: Record<string, unknown> } = {};
        md.render(readFileSync(join(DOCS, source), 'utf-8'), env);
        return authoredTwinFor(authoredPagePath(source), env.frontmatter ?? {});
      })
      .filter((href) => href !== undefined)
      .sort();
    // Every hand-written twin docgen wrote: the tree without the generated reference, plus the rewritten page.
    const written = readdirSync(agentOutDir, { recursive: true, encoding: 'utf-8' })
      .map((file) => file.split(sep).join('/'))
      .filter((file) => file.endsWith('.md'))
      .filter((file) => !file.startsWith('v2/') || Object.values(AUTHORED_PAGE_REWRITES).includes(file))
      .map((file) => `/${file}`)
      .sort();
    expect(named).toEqual(['/skills.md', '/stability.md', '/v2/docs/aws-construct-library.md', '/versions.md']);
    expect(written).toEqual(named);
  });
});

describe('docgen and a docs directory of its own', () => {
  /** Run docgen over a throwaway docs directory and hand back the twin tree. */
  function withDocs(files: Record<string, string>, check: (agent: string) => void, snapshot = false): void {
    const dir = mkdtempSync(join(tmpdir(), 'authored-twins-own-'));
    const agent = mkdtempSync(join(tmpdir(), 'authored-twins-own-agent-'));
    const docs = mkdtempSync(join(tmpdir(), 'authored-twins-own-docs-'));
    try {
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(dirname(join(docs, file)), { recursive: true });
        writeFileSync(join(docs, file), text);
      }
      generateDocs(
        { modules: ['constructs'] },
        {
          outDir: dir,
          agentOutDir: agent,
          packageRoot: ROOT,
          languages: ['ts'],
          overviewFile: join(dir, 'index.md'),
          authoredDocsDir: docs,
          // A path that does not exist unless the test asks for the real snapshot.
          versionsSnapshotFile: snapshot ? join(ROOT, VERSION_SNAPSHOT_FILE) : join(docs, VERSION_SNAPSHOT_FILE),
        },
      );
      check(agent);
    } finally {
      for (const path of [dir, agent, docs]) rmSync(path, { recursive: true, force: true });
    }
  }

  test('a new page with nothing but a title and text gets a twin at its route, in a folder too', () => {
    withDocs(
      { 'new-page.md': '# A New Page\n\nText.\n', 'guides/deep.md': '---\ntitle: "Deep"\n---\n\n# Deep\n\nMore.\n' },
      (agent) => {
        expect(readFileSync(join(agent, 'new-page.md'), 'utf-8')).toBe('# A New Page\n\nText.\n');
        expect(readFileSync(join(agent, 'guides', 'deep.md'), 'utf-8')).toBe('# Deep\n\nMore.\n');
      },
    );
  });

  test('the homepage, a page in another layout, a decision record, a proof page and a file that is not a page get none', () => {
    withDocs(
      {
        'index.md': '---\nlayout: home\n---\n\n# Home\n',
        'bare.md': '---\nlayout: page\n---\n\n# Bare\n',
        'none.md': '---\nlayout: false\n---\n\n# None\n',
        'adr/2026-01-01-a-record.md': '# A Record\n',
        'spike/proof.md': '# Proof\n',
        'public/readme.md': '# Asset\n',
        'notes.txt': 'not a page\n',
        'skills.md': '# Agent Skills\n\nText.\n',
      },
      (agent) => {
        const twins = readdirSync(agent, { recursive: true, encoding: 'utf-8' })
          .map((file) => file.split(sep).join('/'))
          .filter((file) => file.endsWith('.md') && !file.startsWith('v2/'));
        expect(twins).toEqual(['skills.md']);
      },
    );
  });

  test('a rewritten page gets its twin at the address it is served at', () => {
    withDocs({ 'aws-construct-library.md': '# AWS Construct Library\n\nText.\n' }, (agent) => {
      expect(readFileSync(join(agent, 'v2', 'docs', 'aws-construct-library.md'), 'utf-8')).toBe(
        '# AWS Construct Library\n\nText.\n',
      );
      expect(existsSync(join(agent, 'aws-construct-library.md'))).toBe(false);
    });
  });

  test('a page\'s script and style blocks are left out of its twin, in any case and with a space before >', () => {
    const page = '# With Code\n\nBefore.\n\n<script lang="ts">\nconst x = 1\n</script>\n\nMiddle.\n\n<SCRIPT>\nconst y = 2\n</script >\n\n'
      + 'After.\n\n<style scoped>\n.a { color: red; }\n</style>\n';
    withDocs({ 'with-code.md': page }, (agent) => {
      const twin = readFileSync(join(agent, 'with-code.md'), 'utf-8');
      expect(twin).toBe('# With Code\n\nBefore.\n\nMiddle.\n\nAfter.\n');
    });
  });

  test('a fenced sample of a script or style block stays in the twin', () => {
    const page = '# With A Sample\n\nA component:\n\n```vue\n<script setup>\nconst x = 1\n</script>\n\n<style>\n.a { color: red; }\n</style>\n```\n';
    withDocs({ 'with-sample.md': page }, (agent) => {
      const twin = readFileSync(join(agent, 'with-sample.md'), 'utf-8');
      expect(twin).toContain('<script setup>\nconst x = 1\n</script>');
      expect(twin).toContain('<style>\n.a { color: red; }\n</style>');
    });
  });

  test('a script or style tag named in a sentence is text: the twin keeps what stands between two of them', () => {
    const page = '# About Styles\n\nOpen the block with `<style>` on a line of its own.\n\nThe rules go here.\n\n'
      + 'Close it with `</style>`, and mention `<script setup>` freely.\n';
    withDocs({ 'about-styles.md': page }, (agent) => {
      const twin = readFileSync(join(agent, 'about-styles.md'), 'utf-8');
      expect(twin).toContain('Open the block with `<style>` on a line of its own.');
      expect(twin).toContain('The rules go here.');
      expect(twin).toContain('Close it with `</style>`, and mention `<script setup>` freely.');
    });
  });

  test('a script or style block indented by up to three spaces is still left out of the twin', () => {
    const page = '# Indented\n\nBefore.\n\n   <style>\n.a { color: red; }\n   </style>\n\nAfter.\n';
    withDocs({ 'indented.md': page }, (agent) => {
      expect(readFileSync(join(agent, 'indented.md'), 'utf-8')).toBe('# Indented\n\nBefore.\n\nAfter.\n');
    });
  });

  test('docgen and the site config agree on the twin of a page for each spelling of the layout key', async () => {
    // The site config reads the frontmatter VitePress parsed, so its renderer is the reference here.
    const spellings: Record<string, string> = {
      'no-frontmatter.md': '# Page\n',
      'no-key.md': '---\ntitle: "Page"\n---\n\n# Page\n',
      'empty-key.md': '---\nlayout:\ntitle: "Page"\n---\n\n# Page\n',
      'null.md': '---\nlayout: null\n---\n\n# Page\n',
      'null-title.md': '---\nlayout: Null\n---\n\n# Page\n',
      'null-upper.md': '---\nlayout: NULL\n---\n\n# Page\n',
      'tilde.md': '---\nlayout: ~\n---\n\n# Page\n',
      'doc.md': '---\nlayout: doc\n---\n\n# Page\n',
      'doc-quoted.md': '---\nlayout: "doc"\n---\n\n# Page\n',
      'doc-comment.md': '---\nlayout: doc # the default\n---\n\n# Page\n',
      'null-quoted.md': '---\nlayout: "null"\n---\n\n# Page\n',
      'page.md': '---\nlayout: page\n---\n\n# Page\n',
      'page-quoted.md': '---\nlayout: "page"\n---\n\n# Page\n',
      'page-single.md': "---\nlayout: 'page'\n---\n\n# Page\n",
      'false.md': '---\nlayout: false\n---\n\n# Page\n',
      'home.md': '---\nlayout: home\n---\n\n# Page\n',
    };
    const md = await createMarkdownRenderer(DOCS);
    const site = Object.entries(spellings)
      .filter(([source, text]) => {
        const env: { frontmatter?: Record<string, unknown> } = {};
        md.render(text, env);
        return authoredTwinFor(source, env.frontmatter ?? {}) !== undefined;
      })
      .map(([source]) => source)
      .sort();
    expect(site).toEqual([
      'doc-comment.md',
      'doc-quoted.md',
      'doc.md',
      'empty-key.md',
      'no-frontmatter.md',
      'no-key.md',
      'null-title.md',
      'null-upper.md',
      'null.md',
      'tilde.md',
    ]);
    withDocs(spellings, (agent) => {
      const written = readdirSync(agent, { recursive: true, encoding: 'utf-8' })
        .map((file) => file.split(sep).join('/'))
        .filter((file) => file.endsWith('.md') && !file.startsWith('v2/'))
        .sort();
      expect(written).toEqual(site);
    });
  });

  test('text below the versions page\'s script block stops docgen, since its twin would leave it out', () => {
    const page = readFileSync(join(DOCS, 'versions.md'), 'utf-8');
    const extended = page.replace('<style scoped>', '## Older releases\n\nSee the changelog.\n\n<style scoped>');
    expect(extended).not.toBe(page);
    expect(() => withDocs({ 'versions.md': extended }, () => undefined)).toThrow(/versions\.md has text below its script block/);
  });

  test('a page other than the versions page with a script setup block stops docgen, naming the page', () => {
    const page = '# Data\n\n<script setup>\nconst data = 1\n</script>\n\n{{ data }}\n';
    expect(() => withDocs({ 'data-page.md': page }, () => undefined)).toThrow(/data-page\.md has a <script setup> block/);
  });

  test('without the snapshot the versions twin is the opening text alone, so the page\'s link to it still resolves', () => {
    const page = readFileSync(join(DOCS, 'versions.md'), 'utf-8');
    withDocs({ 'versions.md': page }, (agent) => {
      const twin = readFileSync(join(agent, 'versions.md'), 'utf-8');
      expect(twin.startsWith('# AWS CDK Versions\n')).toBe(true);
      expect(twin).toContain('Current releases of the AWS CDK packages');
      // Exactly the text above the page's script block: none of the Vue template that draws the table.
      expect(twin.trimEnd().endsWith('experimental mean for the APIs in this reference.')).toBe(true);
      expect(twin).not.toContain('| Package |');
      expect(twin).not.toContain('<script');
      expect(twin).not.toContain('<table');
      expect(twin).not.toContain('<template');
      expect(twin).not.toContain('{{');
      expect(twin).not.toContain('v-for');
      expect(twin).not.toContain('versions-table');
    });
    withDocs({ 'versions.md': page }, (agent) => {
      expect(readFileSync(join(agent, 'versions.md'), 'utf-8')).toContain('| Package | Current version | Released |');
    }, true);
  });

  test('without the docs directory, or with one that does not exist, no twin of a hand-written page is written', () => {
    for (const authoredDocsDir of [undefined, join(tmpdir(), 'authored-twins-no-such-dir')]) {
      const dir = mkdtempSync(join(tmpdir(), 'authored-twins-nodocs-'));
      const agent = mkdtempSync(join(tmpdir(), 'authored-twins-nodocs-agent-'));
      try {
        generateDocs(
          { modules: ['constructs'] },
          { outDir: dir, agentOutDir: agent, packageRoot: ROOT, languages: ['ts'], overviewFile: join(dir, 'index.md'), authoredDocsDir },
        );
        for (const route of ['skills.md', 'stability.md', 'versions.md', 'v2/docs/aws-construct-library.md']) {
          expect(existsSync(join(agent, route))).toBe(false);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
        rmSync(agent, { recursive: true, force: true });
      }
    }
  });
});
