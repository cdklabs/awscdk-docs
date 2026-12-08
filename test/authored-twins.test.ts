import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { PAGE_REWRITES } from '../docs/.vitepress/page-url.js';
import { AUTHORED_TWINS, authoredTwinFor } from '../src/authored-twins.js';
import { generateDocs } from '../src/docgen/index.js';
import { TRACKED_PACKAGES, VERSION_SNAPSHOT_FILE } from '../src/docgen/versions.js';

const ROOT = resolve(import.meta.dirname, '..');
const DOCS = join(ROOT, 'docs');

describe('the hand-written pages that have a Markdown twin', () => {
  test.each(AUTHORED_TWINS.map((entry) => [entry.page, entry]))('%s: a source file served at that page, twin at its route', (_page, entry) => {
    expect(existsSync(join(DOCS, entry.source))).toBe(true);
    // The page is where the source is served: the rewrite for a moved page, the file's own path otherwise.
    expect(entry.page).toBe(PAGE_REWRITES[entry.source] ?? entry.source);
    // The twin is the page's route with `.md` for `.html`, which is the page's path under docs/ with a leading slash.
    expect(entry.twin).toBe(`/${entry.page}`);
  });

  test('a page with a twin is found by the path VitePress reports, and no other page is', () => {
    expect(authoredTwinFor('skills.md')).toBe('/skills.md');
    expect(authoredTwinFor('v2/docs/aws-construct-library.md')).toBe('/v2/docs/aws-construct-library.md');
    // The source path of a rewritten page is not the path it is served at.
    expect(authoredTwinFor('aws-construct-library.md')).toBeUndefined();
    expect(authoredTwinFor('index.md')).toBeUndefined();
    expect(authoredTwinFor('v2/docs/aws-cdk-lib.aws_s3.Bucket.md')).toBeUndefined();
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

  test('the versions twin keeps the page text above its table', () => {
    const versions = twin('versions.md');
    expect(versions).toContain('Current releases of the AWS CDK packages with links to release notes');
    expect(versions.indexOf('Current releases')).toBeLessThan(versions.indexOf('| Package |'));
    expect(versions).not.toContain('<script');
    expect(versions).not.toContain('{{');
  });

  test('without a snapshot the versions page gets no twin and the rest still do', () => {
    const dir = mkdtempSync(join(tmpdir(), 'authored-twins-nosnap-'));
    const agent = mkdtempSync(join(tmpdir(), 'authored-twins-nosnap-agent-'));
    try {
      generateDocs(
        { modules: ['constructs'] },
        { outDir: dir, agentOutDir: agent, packageRoot: ROOT, languages: ['ts'], overviewFile: join(dir, 'index.md'), authoredDocsDir: DOCS },
      );
      expect(existsSync(join(agent, 'versions.md'))).toBe(false);
      expect(existsSync(join(agent, 'skills.md'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(agent, { recursive: true, force: true });
    }
  });

  test('a package root without the pages or the snapshot gets no twin for them and docgen still succeeds', () => {
    const dir = mkdtempSync(join(tmpdir(), 'authored-twins-bare-'));
    const agent = mkdtempSync(join(tmpdir(), 'authored-twins-bare-agent-'));
    const docs = mkdtempSync(join(tmpdir(), 'authored-twins-bare-docs-'));
    try {
      // Only one of the four pages exists, and the snapshot file named does not.
      writeFileSync(join(docs, 'skills.md'), '# Agent Skills\n\nText.\n');
      generateDocs(
        { modules: ['constructs'] },
        {
          outDir: dir,
          agentOutDir: agent,
          packageRoot: ROOT,
          languages: ['ts'],
          overviewFile: join(dir, 'index.md'),
          authoredDocsDir: docs,
          versionsSnapshotFile: join(docs, VERSION_SNAPSHOT_FILE),
        },
      );
      expect(readFileSync(join(agent, 'skills.md'), 'utf-8')).toBe('# Agent Skills\n\nText.\n');
      for (const route of ['stability.md', 'versions.md', 'v2/docs/aws-construct-library.md']) {
        expect(existsSync(join(agent, route))).toBe(false);
      }
    } finally {
      for (const path of [dir, agent, docs]) rmSync(path, { recursive: true, force: true });
    }
  });

  test('without the docs directory no twin of a hand-written page is written', () => {
    const dir = mkdtempSync(join(tmpdir(), 'authored-twins-nodocs-'));
    const agent = mkdtempSync(join(tmpdir(), 'authored-twins-nodocs-agent-'));
    try {
      generateDocs(
        { modules: ['constructs'] },
        { outDir: dir, agentOutDir: agent, packageRoot: ROOT, languages: ['ts'], overviewFile: join(dir, 'index.md') },
      );
      for (const entry of AUTHORED_TWINS) {
        expect(existsSync(join(agent, entry.twin))).toBe(false);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(agent, { recursive: true, force: true });
    }
  });
});
