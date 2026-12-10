import { join, resolve } from 'path';
import { createMarkdownRenderer } from 'vitepress';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { makeHighlight } from '../docs/.vitepress/highlight.js';
import { staticCodeBlocks } from '../docs/.vitepress/static-code-blocks.js';
import { importSection } from '../src/docgen/examples.js';
import { loadAssembly } from '../src/docgen/index.js';

const ROOT = resolve(import.meta.dirname, '..');

/** A type page's Import section as docgen writes it, then a fence of another section. */
function page(): string {
  const cdk = loadAssembly(join(ROOT, 'node_modules', 'aws-cdk-lib'));
  const langs = ['ts', 'python', 'java', 'dotnet', 'go'] as const;
  return [
    ...importSection(cdk.types!['aws-cdk-lib.interfaces.aws_s3.IBucketRef'], cdk, langs),
    '## Initializer {#initializer}',
    '',
    '```ts',
    "new Bucket(this, 'MyBucket');",
    '```',
    '',
  ].join('\n');
}

/** The page body as the server renderer prints it, with the theme's tab group as a plain slot wrapper. */
async function serverHtml(markdown: string): Promise<{ template: string; html: string }> {
  // VitePress keeps one renderer per process, so every call gets the rule.
  const md = await createMarkdownRenderer(ROOT, { highlight: await makeHighlight(), config: staticCodeBlocks });
  const template = `<div>${md.render(markdown, {})}</div>`;
  const app = createSSRApp({ template });
  app.component('LanguageTabs', { props: ['langs'], template: '<div class="lang-tabs"><slot /></div>' });
  return { template, html: await renderToString(app) };
}

describe('static Import code blocks', () => {
  let markdown: string;
  beforeAll(() => {
    markdown = page();
  });

  test('the page renders to the same HTML as without the rule', async () => {
    // Under another section id the rule leaves the blocks as markup; the id is put back to compare the rest.
    const plain = await serverHtml(markdown.replace('{#import}', '{#import-markup}'));
    const staticBlocks = await serverHtml(markdown);
    expect(plain.template).not.toContain('v-html');
    expect(staticBlocks.html).toBe(plain.html.replaceAll('import-markup', 'import'));
    // The served blocks are the highlighted lines, quotes and the namespace comment included.
    expect(plain.html).toContain('&#39;aws-cdk-lib/interfaces&#39;');
    expect(plain.html).toContain('// aws_s3.IBucketRef');
  });

  test('each Import block reaches Vue as one string; other sections keep their markup', async () => {
    const { template } = await serverHtml(markdown);
    const [imports, rest] = template.split('id="initializer"');
    expect(imports.match(/ v-html='/g)).toHaveLength(5);
    expect(imports.replace(/ v-html='[^']*'/g, '')).not.toContain('<pre');
    expect(rest).not.toContain('v-html');
    expect(rest).toContain('<pre');
  });

  test('a fence the printer cannot reproduce keeps its markup', async () => {
    // `:line-numbers` adds a `<br>` per line, a void element.
    const { template } = await serverHtml('## Import {#import}\n\n```ts:line-numbers\nconst a = 1;\n```\n');
    expect(template).toContain('<br>');
    expect(template).not.toContain('v-html');
  });
});
