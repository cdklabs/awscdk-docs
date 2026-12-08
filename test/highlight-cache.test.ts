import { makeHighlight } from '../docs/.vitepress/highlight.js';
import { NOLINK_CLASS, applyTypeLinks } from '../docs/.vitepress/type-links.js';

// A fence must render the same whatever the hook highlighted before it, so a page's HTML does not depend on page
// order. Each case is compared with a fresh hook (an empty cache), which is what a page gets when highlighted alone.
const CODE = 'const bucket = new Bucket(this, "MyBucket"); // keep it';
const LINKED = 'type-links=Bucket:/v2/docs/b.html';

describe('highlight hook output does not depend on fence order', () => {
  test('a plain fence after a linked fence with the same code matches a fresh hook', async () => {
    const alone = (await makeHighlight())(CODE, 'ts');
    const highlight = await makeHighlight();
    // The linked fence marks its string and comment; the plain fence alone does not.
    expect(alone).not.toContain(NOLINK_CLASS);
    expect(highlight(CODE, 'ts', LINKED)).toContain(NOLINK_CLASS);
    expect(highlight(CODE, 'ts')).toBe(alone);
  });

  test('a linked fence after a plain fence with the same code matches a fresh hook', async () => {
    const alone = (await makeHighlight())(CODE, 'ts', LINKED);
    const highlight = await makeHighlight();
    highlight(CODE, 'ts');
    expect(highlight(CODE, 'ts', LINKED)).toBe(alone);
  });

  test('both orders give the same HTML for each fence', async () => {
    const first = await makeHighlight();
    const a = [first(CODE, 'ts', LINKED), first(CODE, 'ts')];
    const second = await makeHighlight();
    const b = [second(CODE, 'ts'), second(CODE, 'ts', LINKED)].reverse();
    expect(a).toEqual(b);
  });

  test('type links are applied per call, so a cached fence links to each page\'s own target', async () => {
    const highlight = await makeHighlight();
    const a = highlight(CODE, 'ts', 'type-links=Bucket:/v2/docs/a.html');
    const b = highlight(CODE, 'ts', 'type-links=Bucket:/v2/docs/b.html');
    expect(a).toContain('href="/v2/docs/a.html"');
    expect(b).toContain('href="/v2/docs/b.html"');
    expect(b).not.toContain('/v2/docs/a.html');
  });

  test('code differing only in trailing whitespace is not served from the same cache entry', async () => {
    const highlight = await makeHighlight();
    const alone = (await makeHighlight())(`${CODE}\n`, 'ts');
    const first = highlight(CODE, 'ts');
    expect(alone).not.toBe(first);
    expect(highlight(`${CODE}\n`, 'ts')).toBe(alone);
  });

  test('a repeated fence renders identical HTML', async () => {
    const highlight = await makeHighlight();
    expect(highlight(CODE, 'ts', LINKED)).toBe(highlight(CODE, 'ts', LINKED));
    expect(highlight(CODE, 'ts')).toBe(highlight(CODE, 'ts'));
  });
});

// Inline type links in generated signature fences: docgen emits
// a `type-links=Name:href,…` fence attribute and the hook wraps the mapped
// identifiers in anchors AFTER highlighting. The contract that keeps the
// cache correct: the cache stores the PURE Shiki output and links are
// applied per call — the same signature text can resolve to different link
// targets on different pages, so a linkified cached value would poison
// duplicate-fence hits.
describe('signature fence type links', () => {
  // The hook runs on every fence on the site, so `type-links=` values from authored README fences
  // are third-party input and both sides of each pair must be validated.
  const HTML = '<pre class="shiki"><span>new Bucket(scope: Construct)</span></pre>';

  test('links a mapped identifier to its site-relative page', () => {
    const out = applyTypeLinks(HTML, 'type-links=Construct:/v2/docs/constructs.Construct.html');
    expect(out).toContain(
      '<a class="code-type-link" href="/v2/docs/constructs.Construct.html">Construct</a>',
    );
  });

  test('identifiers are matched on boundaries and only inside text runs', () => {
    // No match inside a longer identifier, and tag contents are untouched.
    const html = '<pre class="Construct"><span>IConstruct Construct</span></pre>';
    const out = applyTypeLinks(html, 'type-links=Construct:/a.html');
    expect(out).toContain('class="Construct"'); // attribute untouched
    expect(out).toContain('IConstruct <a'); // boundary: prefix not linked
    expect(out.match(/<a /g)).toHaveLength(1);
  });

  test('a hostile javascript: href emits NO anchor', () => {
    const out = applyTypeLinks(HTML, 'type-links=Construct:javascript:alert(document.domain)');
    expect(out).toBe(HTML);
    expect(out).not.toContain('<a');
  });

  test('an attribute-breakout href emits NO anchor', () => {
    const out = applyTypeLinks(HTML, 'type-links=Construct:/a.html"><img/src=x/onerror=alert(1)>');
    expect(out).toBe(HTML);
  });

  test('a protocol-relative href emits NO anchor', () => {
    const out = applyTypeLinks(HTML, 'type-links=Construct://evil.example/x');
    expect(out).toBe(HTML);
  });

  test('a backslash after the leading slash emits NO anchor', () => {
    const out = applyTypeLinks(HTML, 'type-links=Construct:/\\evil.example/x');
    expect(out).toBe(HTML);
  });

  test('an @-scoped alpha package href is linked', () => {
    // assemblyDocId keeps a leading `@` verbatim, so every alpha type's page
    // href contains `@`; dropping these would unlink every alpha package.
    const out = applyTypeLinks(
      HTML,
      'type-links=Construct:/v2/docs/@aws-cdk_aws-amplify-alpha.AppProps.html',
    );
    expect(out).toContain(
      '<a class="code-type-link" href="/v2/docs/@aws-cdk_aws-amplify-alpha.AppProps.html">Construct</a>',
    );
  });

  test('non-site-relative and non-identifier pairs are dropped, valid ones kept', () => {
    const out = applyTypeLinks(
      HTML,
      'type-links=Construct:https://evil.example/x,Bucket:/v2/docs/aws-cdk-lib.aws_s3.Bucket.html',
    );
    expect(out).not.toContain('evil.example');
    expect(out).toContain('<a class="code-type-link" href="/v2/docs/aws-cdk-lib.aws_s3.Bucket.html">Bucket</a>');
  });

  test('the emitted anchor carries the code-type-link class', () => {
    const out = applyTypeLinks(HTML, 'type-links=Construct:/a.html');
    expect(out).toContain('<a class="code-type-link"');
  });
});
