# SEO and Agent Discoverability

## Status

Accepted

## Context

The reference is a large generated corpus (tens of thousands of pages) served under a
version-scoped sub-path of `docs.aws.amazon.com` (`/cdk/api/v2/…`), built as
parallel VitePress shards and merged by `scripts/merge-shards.cjs`. Making it
discoverable to both search crawlers and reading agents requires machine
signals the pages did not originally emit — a canonical URL, a sitemap,
structured data, plain-Markdown twins, an `llms.txt` index — plus a route to
the official AWS CDK agent skill and a CI gate that guards the whole set.

Three facts constrain every signal below. The site serves four language
variants of each API page from one document, selected by a `?lang=` query the
client reads (see [multi-language](./2026-10-15-multi-language.md)); a
machine-readable statement that contradicts another is worse than none, so all
absolute-URL signals resolve routes the same way and carry no query; and
anything placed in `docs/public/` is copied into every shard, so per-page
agent artifacts cannot live there.

Absolute URLs use `DOCS_SITE_URL` (default
`https://docs.aws.amazon.com/cdk/api/`, overridable for a preview host; see
[publishing-and-hosting](./2026-10-15-publishing-and-hosting.md)), normalized
to a trailing slash, which already carries the deploy sub-path.

## Decision

### Canonical URLs

Each page declares `<link rel="canonical">` equal to its own absolute URL: the
site prefix, the version segment, the page path, and `.html` on every route
but the home page, which is the bare site URL. The href carries no `?lang=`
query — the language variants are one document, which is the case a canonical
exists to state. The URL comes from a single `pageUrl` helper
(`docs/.vitepress/page-url.ts`), which the canonical and the JSON-LD `url`
both resolve. VitePress writes the sitemap `<loc>` with an equivalent rule of
its own (see Sitemap), so a page's canonical and its sitemap entry are equal
because both follow the same route rule, not because they share code. The
version segment is part of the canonical, so `v2` and any future major are distinct canonical pages rather than variants.

### Sitemap

VitePress writes the sitemap: `config.mts` sets
`sitemap: { hostname: docsSiteUrl() }`, so every build emits a `sitemap.xml`
listing the pages it rendered, with VitePress's own `srcExclude`/`rewrites`/
`cleanUrls` rules applied. `scripts/sitemap-merge.cjs` unions the shards'
`<url>` entries keyed by `<loc>`, sorts them, and copies them verbatim;
`merge-shards.cjs` merges `sitemap.xml` actively (like `hashmap.json`) rather
than overlaying it. The protocol limit is enforced at the merge: up to 50,000
URLs is one `sitemap.xml`; past that the union is split into `sitemap-1.xml`,
`sitemap-2.xml`, … behind a `sitemap.xml` sitemap index, whose `<loc>`s are
resolved against the site URL recovered from the entries (the root page's
`<loc>` is the bare hostname). Only the canonical tree is listed — no `?lang=`
variants, no Markdown twins. No `robots.txt` with a `Sitemap:` line: the
platform owns `/robots.txt`, and a file at `/cdk/api/robots.txt` is not
consulted.

### Structured data (JSON-LD)

`docs/.vitepress/structured-data.ts` emits one `application/ld+json` node per
page: the home page is a `WebSite`, every other page a `TechArticle`
referencing the site node by `@id`. `dateModified` is `contentRevised()` — the
same version-history value the footer's "Page last updated" stamp shows (see
[versions-and-history](./2026-10-15-versions-and-history.md)), not a build
timestamp, so a rebuild with no content change does not re-date any page.
Resolution is day-level. JSON for the script element escapes `<`, `>`, `&`,
U+2028 and U+2029 as `\uXXXX` so the text cannot close the element. The module
takes no VitePress import, so tests assert against the produced object.

### Agent Markdown twins

Every generated page ships a plain-Markdown twin at its own URL with `.md` for
`.html`. The twin is a transform of the finished canonical page
(`src/docgen/agent-markdown.ts`), not a second renderer, so there is one source
of truth for what a page says. It parses the page with `htmlparser2` (a regex
cannot pair the nested per-language signature markup), after swapping anything
that merely looks like markup — fenced/indented code, autolinks,
`<placeholder>` tokens — for placeholders restored byte for byte. It drops
frontmatter, the breadcrumb `<nav>`, Vue
components (`<Badge>` and any PascalCase tag), Pagefind markers and structural
`<div>`s; member lists become bullets, the type hierarchy becomes
`Extends:`/`Implements:` lines (one `Label: …` line per relation row, emitted
for `Extends:` only when the type has an ancestor; entries shown without
opening the row's disclosure keep their cross-page link, folded entries render
as text, except in the `obtainable from` row, where every factory keeps its
deep link, because the link to the factory is the point of that row. The
`used as argument in` and `returned by` rows fold to text, measured on the
change that introduced them by running `toAgentMarkdown` over the generated
page with the fold linked and unlinked: on `aws_cloudwatch.MetricOptions`, the largest rendered
usage row at 618 entries, the two lines go 28.0 KB to 102.9 KB and the whole
twin 34.1 KB to 109.1 KB, three times its size, all of it before the first
`##` heading; `aws_iam.IGrantable` goes 19.8 KB to 67.9 KB and `aws_iam.Grant`
24.0 KB to 72.1 KB. Tens of kilobytes of URLs, not hundreds, but still several
times the API surface the twin carries, for a list whose entries a reader of
the rendered page sees folded away), the type header's chip row, which module and
package overviews also carry, becomes one `Kind · Stability` line (an
overview's stability is its package's), the kind alone when the type has no stability, and a
deprecated type's note becomes a `Deprecated: <reason>` paragraph (*Later: an
abstract class's chip row adds an Abstract chip between kind and stability, so
its twin line reads `Kind · Abstract · Stability`; see
[abstract class chip](./2026-12-10-abstract-class-chip.md).*), the
type-metadata table becomes `- Label: value`
bullets, `:::` containers become titled blockquotes. The type-metadata table is the only
`<table>` the transform parses; every other table-shaped text passes through
literally. Headings, prose, fenced code and tables pass through. Links keep
their text and external target. Site page links use `pageHref()` for the
`.html` route, then `DOCS_SITE_URL` to become absolute URLs, so they work when
the Markdown is fetched, saved or pasted without a site origin. They target the
rendered page, which every link target has, rather than a twin, which only
generated pages have: authored routes such as `/stability`, `/versions` and
`/skills` ship no twin. *Later: the hand-written pages with the page frame have
twins too, and five statements of this section changed with that; see the note
at the end of the section.* Each rendered page advertises its own twin through
`<link rel="alternate" type="text/markdown">`. Other root-relative Markdown
targets, such as `/llms.txt` and `![…](…)` image sources, are joined onto
`DOCS_SITE_URL` unchanged, except that under `/v2/` only the lowercase
extensions in `API_ASSET_EXTENSION` (`src/docgen/agent-markdown.ts`) count as
files, so PascalCase type IDs such as `…Map` stay pages. Raw `<a href>` anchors are rewritten the same way,
with `(`, `)` and `|` in the target percent-encoded, as in rewritten Markdown
links, so the copied URL still works; other raw HTML such as
`<img src>`, and autolinks, pass through as authored. Targets that still
contain whitespace or a backslash after CommonMark punctuation escapes are
removed stay as authored. Only single-line,
untitled inline links within one text run are rewritten, and so are those in a
module type list, whose entries are rendered first and rewritten as finished
Markdown because each link is split across `<code>` nodes; reference definitions
and titled links pass through. The pipeline test builds the `constructs`
package only. It fails if a Markdown link, image or reference definition in a
twin there holds a root-relative target, and checks that each twin site link is
the `pageUrl()` of a page the site serves. Twins of other packages are not
scanned.

The twin keeps type-page `## Example` sections, README examples and initializer
signatures in every enabled language
(superseding the earlier rule that it dropped every non-canonical variant), so a reader or
assistant working in Python, Java, C# or Go gets their own code. Member `@example`
blocks are authored in TypeScript and appear once as a `ts` fence, as on the page. An example
group becomes one fenced block per language, in the site's language order, each
after a plain label line naming the language (`Python:`). A copy in another
language whose first fence is tagged `ts` (docgen's `fenceFor(…, 'ts')`) is the TypeScript source docgen fills
in for a snippet that was not translated, and it is never labeled as that
language; the TypeScript copy itself is never one, whatever its fences. With
TypeScript enabled, the TypeScript copy's label names the languages that fall
back on it (`TypeScript (also shown for Python):`) and the fallbacks are not
repeated. Without TypeScript, one fallback copy stands in at the position of
the first language using it, labeled `TypeScript (shown for Python):`. A
language docgen leaves out of a group, such as a type example with no
translation, is not listed; the page shows it the first embedded language's
example (TypeScript when it is enabled). A README fence with no translation, a
fence inside a list item, and a type example translated into no other language
are not variant groups: they appear once, unlabeled, as the `ts` fence the page
shows. Member
names, types and inline signatures (member bullets, names in tables and
parameter lists) keep the canonical spelling only: TypeScript when it is enabled, and otherwise the
first enabled language. Prose, tables and links appear once. The languages are
the ones the page was built with, so a one-language build emits one copy and no
labels.

docgen writes the twins to a sibling tree outside `docs/`,
`dist-agent-markdown/v2/docs/<page>.md`, laid out site-root-relative, via the
optional `GenerateOptions.agentOutDir`. The canonical page records its twin in
frontmatter as `agentMarkdown: "/v2/docs/<page>.md"` — the only existence
signal the site consults, so no page can advertise a twin that was not
produced. A "Copy Markdown" split button and a
`<link rel="alternate" type="text/markdown">` in `<head>` both render from it.
The button renders in the `doc-before` slot above the breadcrumb bar; on a type
page or a module or package overview, whose header carries a chip row, it
teleports into that row on mount (*later: on every page with the page frame;
see the note at the end of the section*). It
is in the served HTML either way, so the in-page link to the twin is there for
an agent or crawler that reads the markup without running JavaScript. It is not
reachable by a browser user in that state: the waiting section is
`visibility: hidden`, and the "View as Markdown" anchor sits in a menu a script
opens. While it waits for the row it is positioned out of the layout rather
than left unrendered, because the row reserves its own room for the pills and a
control painted above the breadcrumb first would shift the page.
The main button fetches the twin from the same origin and copies its text; a
menu next to it holds a "View as Markdown" link that opens the file in a new
tab. That relies on the host serving `.md` as `text/markdown` or `text/plain`
without `Content-Disposition: attachment`; this repository does not set that
metadata (see [publishing and hosting](./2026-10-15-publishing-and-hosting.md)).
The footer no longer carries a Markdown link, and a page without a twin shows
no button.
`merge-shards.cjs` overlays the tree once, after the shards and before the page
count, behind an explicit `--agent-markdown <dir>` flag; a missing tree fails
the merge. The hand-written homepage is the one exception: it declares
`agentMarkdown: "/index.md"`, and `scripts/agent-markdown-overlay.cjs`
transforms its finished Markdown into the root twin during the same overlay
step, keeping the advertised file and its producer together. The sizes below
are a point-in-time measurement against `aws-cdk-lib` 2.277.0 and grow with
each CDK release, so re-measure rather than reuse them. The compressed
corpus (`tar | gzip -6` over `dist-agent-markdown` after a full
`docs:generate`, five languages) is about 23 MB with
examples in every enabled language (22,752,643 B), up from about
12 MB at `f18f6ea` when the twin kept TypeScript only. The deployed
`docs-site` zip (the same five-language build), which
`package-site.sh` checks against its 900 MiB `MAX_ZIP_MB` gate, was 661 MiB at
`f36e864`. The tree is overlaid
once, with no per-shard cost.

The home page twin at `/index.md` is the one twin with a fixed heading,
`# AWS CDK API Reference`, written by `scripts/agent-markdown-overlay.cjs`. It
matches the home page's JSON-LD `WebSite` name (`SITE_NAME` in
`docs/.vitepress/structured-data.ts`), not the hero title; the document title
and the `llms.txt` H1 use `SITE_TITLE`, "AWS CDK Reference".

*Later: every hand-written page with the page frame has a twin, at its route
with `.md` for `.html` (`/skills.md`, `/stability.md`, `/versions.md` and
`/v2/docs/aws-construct-library.md` for the page served through a rewrite); see
[shared page frame](./2026-12-08-shared-page-frame.md). Five statements above
changed with that. Those routes now ship a twin. Docgen-written frontmatter is no
longer the only existence signal: one rule, `authoredTwinFor()` in
`src/authored-twins.ts`, decides which hand-written pages have a twin, the site
config sets their `agentMarkdown` key from it, and docgen walks `docs/` with the
same rule to write the files. The two read a page's `layout` with different
parsers: the site config gets VitePress's YAML result, docgen reads the key
itself. `test/authored-twins.test.ts` checks that the pages named and the files
written are the same set, on every current source and on each spelling of the
`layout` key, so a page cannot advertise a twin that was not produced. The homepage is still the one twin the overlay
writes, but no longer the one hand-written page with a twin. And the twin of
`/versions` is a deliberate second renderer: the page draws its table from data
with a Vue template, so the twin writes that table from the same data
(`renderVersionsTwin()` in `src/docgen/versions.ts`) under the page's own
opening text, and a test checks that every value the template reads and every
word it spells out reaches the twin. Docgen stops when the page has text below its script block other than the
two template blocks, since the twin would leave that text out. Its date line is the data's own date, not the page's last change. Every
other twin is still a transform of its page. Last, the button no longer has a
place above the breadcrumb bar: it renders in the `doc-before` slot, taking no
room, and on mount teleports into the header row that every page with the page
frame carries in its served HTML, chip row or not.*

### llms.txt index

docgen writes `llms.txt` at the root of the agent-markdown tree
(`src/docgen/llms-txt.ts`), and the overlay carries it to the site root beside
`sitemap.xml`; the merge step is untouched because every build runs the same
docgen and writes the identical file. It lists module overviews, not pages:
one line per emitted `…-readme` overview (package root and every submodule;
see [docgen-sources-and-modules](./2026-10-15-docgen-sources-and-modules.md)),
titled by the overview's H1, annotated with the module id, linked at the
overview's Markdown twin, sorted by module id in code-point order so the
package root heads its submodules. The summary names the documented version and
points at `sitemap.xml` for the full page set — no `llms-full.txt`, which would
be tens of megabytes. Every page advertises the index unconditionally as
`<link rel="alternate" type="text/plain">` beside the twin link. The site title
lives in `src/site-routes.ts` as `SITE_TITLE` so docgen and the theme name it
from one constant. Whether the platform's root `/llms.txt` references this one
is a cross-team concern this repository cannot settle.

### Link to the AWS CDK agent skill (do not vendor)

A reader reaches the official skill through one in-site page, `docs/skills.md`,
which carries the documented `npx skills add` install command verbatim in a
`bash` fence (so the theme's copy button applies), one paragraph on what the
skill covers, and outbound links to the skill directory and upstream README.
The command string is pinned as an exact literal in a test, so upstream drift
fails the build rather than shipping a line that does not work. The site does
not fetch, vendor or repackage the Apache-2.0 skill files: `npx skills add`
fetches against upstream on the reader's machine, there is exactly one
published copy, and vendoring would incur silent drift plus NOTICE/attribution
obligations. The page is reachable from a `Skills` navbar entry (link
`/skills`) and a home `Agent Skills` feature card. The navbar holds **exactly
three** text entries — API Reference, Skills, Versions — and that count is
load-bearing: a fourth text entry overflows the shared control row at
1000–1280px (see
[navbar-footer-and-layout](./2026-10-15-navbar-footer-and-layout.md)), so the
entry count is pinned and `Home` is forbidden from returning (the site title
already links home).

### Agent-readiness CI gate

A `docs:agent-readiness` task (declared in `.projenrc.ts`) builds the fixture
site, serves it on an OS-assigned loopback port, and scans it with
`botvisibility` (a devDependency). `botvisibility` is the only candidate that
scans a loopback target — `isreadyai` and `foglift-scan` both reject private
addresses before running any check — which decided the tool for this
not-yet-public site. The CLI exits 0 regardless of outcome, so
`scripts/agent-readiness-run.cjs` derives the verdict from the parsed `--json`
report, after confirming the URL returns 200 (a 404 page would score as a real
report). It asserts two floors from `agent-readiness.config.json`:
`minLevel: 0` (coarse, currently inert — level 0 is the floor of the scale) and
`minPassed: 6`, the threshold that actually binds, so losing a check that
passes today turns the gate red. The scan targets the entry point only; the
checks are site-wide properties. The report is uploaded as an artifact on every
run, including failures.

## Consequences

- Every build emits `sitemap.xml`, per-page canonical and JSON-LD, per-page
  Markdown twins advertised from `<head>` and the Copy Markdown button, and a root `llms.txt`;
  the merged site unions the sitemaps and overlays the twins and index once.
- Changing the published prefix (`DOCS_SITE_URL`) moves the canonical, sitemap,
  and JSON-LD `url` together, since all three resolve routes through `pageUrl`;
  a preview deploy gets a sitemap and canonicals rooted at its host. The twins'
  site links move with it too, built from `pageHref()` rather than `pageUrl`.
- Bumping `CONTENT_REVISED_DATE` re-dates every page without a later release of
  its own, in both the JSON-LD and the footer.
- The twin keeps every enabled language's type-page and README examples and
  initializer signatures (labeled, where the page has a variant per language),
  member `@example` blocks once in TypeScript,
  and member names, member tables, warnings and cross-links once in
  the canonical language; it drops badges, breadcrumb
  and search plumbing. Widening what it keeps is a change to one transform. The
  merge step has one non-shard input, and a missing twin tree or module index
  fails the build.
- The install command is deliberately duplicated between upstream and this
  repo; the pin turns silent drift into a failing test. Readers who want the
  skill's contents still leave the site to read the single published copy.
- The agent-readiness gate reports a regression as a count (the named checks
  live in the uploaded report, not the failure message, so renames upstream do
  not break it). If the site becomes public, `isreadyai` and `foglift-scan`
  re-enter scope, since each refuses only private addresses.
- If a future VitePress applies `base` to sitemap URLs itself, the hostname
  would double the prefix; the e2e assertion that fixture pages appear at
  exactly their public URL is what catches it.

### Rejected alternatives

- **Vendoring or build-time fetching the agent skill** — third-party content
  on an uncontrolled cadence; a mirror drifts the day it lands.
- **A runtime manifest of which pages have twins** — 23k entries for a yes/no
  the build already records in frontmatter.
- **`llms-full.txt` concatenating every twin** — tens of megabytes.
- **Generating the sitemap in docgen or crawling the merged dist** — docgen
  does not know the authored pages or exclusion rules; a post-merge crawl is a
  second walk over ~23,600 files and would list any stray HTML (the 404 page).
