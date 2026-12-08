import {
  editLinkFor,
  isGeneratedPage,
  REPO_URL,
  reportIssueUrl,
} from '../docs/.vitepress/theme/feedback.js';

// Upstream README URLs docgen resolves from the jsii assembly.
const S3_README = 'https://github.com/aws/aws-cdk/blob/HEAD/packages/aws-cdk-lib/aws-s3/README.md';
const ALPHA_README =
  'https://github.com/aws/aws-cdk/blob/HEAD/packages/@aws-cdk/aws-bedrock-alpha/README.md';

describe('generated page detection', () => {
  test('pages under v2/ are generated', () => {
    expect(isGeneratedPage('v2/docs/aws-cdk-lib.App.md')).toBe(true);
    expect(isGeneratedPage('v2/docs/constructs-readme.md')).toBe(true);
  });

  test('hand-written pages are not', () => {
    expect(isGeneratedPage('index.md')).toBe(false);
    expect(isGeneratedPage('versions.md')).toBe(false);
  });

  test('the generated /v2/ overview is', () => {
    expect(isGeneratedPage('v2/index.md')).toBe(true);
  });
});

describe('edit link generation', () => {
  test('a submodule README page links its real upstream README', () => {
    expect(editLinkFor('v2/docs/aws-cdk-lib.aws_s3-readme.md', S3_README)).toBe(S3_README);
  });

  test('an alpha package resolves to its own repository directory', () => {
    expect(editLinkFor('v2/docs/aws-cdk-lib.aws_bedrock-readme.md', ALPHA_README)).toBe(
      ALPHA_README,
    );
  });

  test('a symbol page has no upstream markdown file, so it gets no link', () => {
    expect(editLinkFor('v2/docs/aws-cdk-lib.App.md')).toBeUndefined();
    expect(editLinkFor('v2/docs/constructs-readme.md')).toBeUndefined();
  });

  test('the generated /v2/ overview gets no link without an upstream file', () => {
    expect(editLinkFor('v2/index.md')).toBeUndefined();
  });

  test('hand-written pages link to the markdown file editor in this site repository', () => {
    expect(REPO_URL).toBe('https://github.com/cdklabs/awscdk-docs');
    expect(editLinkFor('skills.md')).toBe(
      'https://github.com/cdklabs/awscdk-docs/edit/main/docs/skills.md',
    );
    expect(editLinkFor('index.md')).toBe('https://github.com/cdklabs/awscdk-docs/edit/main/docs/index.md');
  });

  test('a page with editLink: false in its frontmatter gets no edit link', () => {
    expect(editLinkFor('versions.md', undefined, false)).toBeUndefined();
    expect(editLinkFor('index.md', S3_README, false)).toBeUndefined();
    expect(editLinkFor('index.md', undefined, true)).toBe(`${REPO_URL}/edit/main/docs/index.md`);
  });

  test('a page that names its upstream file wins over any path rule', () => {
    // The upstream URL wins over the path rule, deliberately: a page that records
    // where its prose came from knows better than a path heuristic. docgen
    // only emits the key for generated pages, so this is reachable today
    // only if a hand-written page sets it itself — in which case honoring
    // it is the author's stated intent.
    expect(editLinkFor('index.md', S3_README)).toBe(S3_README);
  });
});

describe('report issue URL construction', () => {
  const params = {
    pageTitle: 'Bucket',
    pageUrl: 'https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_s3.Bucket',
    cdkVersion: '2.263.0',
    userAgent: 'Mozilla/5.0 (test)',
  };

  test('targets the new-issue endpoint of the docs repo', () => {
    const url = new URL(reportIssueUrl(params));
    expect(url.origin + url.pathname).toBe('https://github.com/cdklabs/awscdk-docs/issues/new');
  });

  test('pre-fills title, labels, and a body with page context', () => {
    const query = new URL(reportIssueUrl(params)).searchParams;
    expect(query.get('title')).toBe('Docs: Bucket');
    expect(query.get('labels')).toBe('documentation');
    const body = query.get('body')!;
    expect(body).toContain(`- Page: ${params.pageUrl}`);
    expect(body).toContain('- AWS CDK version: 2.263.0');
    expect(body).toContain('- Browser: Mozilla/5.0 (test)');
  });

  test('missing version and user agent fall back to "unknown"', () => {
    const body = new URL(
      reportIssueUrl({ pageTitle: 'App', pageUrl: 'https://example.com/app' }),
    ).searchParams.get('body')!;
    expect(body).toContain('- AWS CDK version: unknown');
    expect(body).toContain('- Browser: unknown');
  });

  test('special characters in the title survive a URL round-trip', () => {
    const title = new URL(
      reportIssueUrl({ ...params, pageTitle: 'Map<string, & weird>' }),
    ).searchParams.get('title');
    expect(title).toBe('Docs: Map<string, & weird>');
  });
});
