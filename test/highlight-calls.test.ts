import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { jest } from '@jest/globals';

// Counts what the highlight hook asks of Shiki, by wrapping the real highlighter it creates.
const calls: Array<Record<string, unknown>> = [];
const shikiUrl = pathToFileURL(createRequire(import.meta.url).resolve('shiki')).href;
const actual = (await import(shikiUrl)) as typeof import('shiki');
jest.unstable_mockModule('shiki', () => ({
  ...actual,
  createHighlighter: async (options: Parameters<typeof actual.createHighlighter>[0]) => {
    const highlighter = await actual.createHighlighter(options);
    return new Proxy(highlighter, {
      get(target, prop, receiver) {
        if (prop === 'codeToHtml') {
          return (code: string, opts: Record<string, unknown>) => {
            calls.push(opts);
            return target.codeToHtml(code, opts as never);
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  },
}));
const { makeHighlight } = await import('../docs/.vitepress/highlight.js');
const { mayHoldLiterals } = await import('../docs/.vitepress/type-links.js');

const CODE = 'const bucket = new Bucket(this, "MyBucket"); // keep it';

beforeEach(() => {
  calls.length = 0;
});

test('a repeated fence is highlighted once', async () => {
  const highlight = await makeHighlight();
  const first = highlight(CODE, 'ts');
  expect(highlight(CODE, 'ts')).toBe(first);
  expect(calls).toHaveLength(1);
});

test('only a fence that offers type links asks for grammar scopes', async () => {
  const highlight = await makeHighlight();
  highlight(CODE, 'ts');
  highlight(CODE, 'ts', 'type-links=Bucket:/v2/docs/b.html');
  expect(calls.map((opts) => opts.includeExplanation)).toEqual([false, 'scopeName']);
});

test('a type-links fence with no string, comment or field name skips grammar scopes', async () => {
  const plain = 'const bucket = new Bucket(this, id);';
  expect(mayHoldLiterals(plain)).toBe(false);
  const highlight = await makeHighlight();
  highlight(plain, 'ts', 'type-links=Bucket:/v2/docs/b.html');
  expect(calls.map((opts) => opts.includeExplanation)).toEqual([false]);
});
