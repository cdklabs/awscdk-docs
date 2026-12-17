# Search and Filter

## Status

Accepted

## Context

The site needs two complementary ways to find things across hundreds of CDK
modules and tens of thousands of API pages: full-text search over page prose,
and a fast "jump to a known symbol" filter. Both must be fully static — no
external service, no backend, no per-keystroke network round-trip — because the
site is served from static hosting (see
[publishing-and-hosting](./2026-10-15-publishing-and-hosting.md)).

These are different workflows and are kept separate: full-text search answers
"which pages are *about* this term", while the symbol filter answers "take me to
`s3.Bucket`". Conflating them buries the canonical page under thousands of
incidental type-cell mentions, so each is tuned for its own job and the two
coexist.

## Decision

### Full-text search: Pagefind

Full-text search uses **Pagefind**, integrated via `vitepress-plugin-pagefind`
(both declared as dev dependencies in `.projenrc.ts`). `pagefindPlugin()` is
registered in the VitePress config's `vite.plugins`; it runs the Pagefind
indexer over the rendered output after the build and replaces the default navbar
search UI. The built-in VitePress local search (MiniSearch) is not configured.
Generated pages carry a stable Pagefind date from docgen's `date` frontmatter (see the versions and history ADR),
and handwritten pages carry their content-revised date as a fixed `date` in their own frontmatter, so the plugin's
date meta on every page does not change from build to build.

Pagefind indexes the built site into sharded static files, so a query downloads
only small index fragments on demand rather than one monolithic in-memory index.
This keeps search fast and bandwidth low as the API surface grows, and the output
is plain static files.

- *Rejected alternatives:* MiniSearch (single monolithic index does not scale to
  an API reference of this size); Algolia DocSearch (hosted external service,
  ruled out by the local-only constraint).

### Index relevance (docgen, `src/docgen/search.ts`)

The plugin marks the whole rendered article as `data-pagefind-body`, so without
intervention every type cell, signature, facts table, and cross-reference list
is indexed and `bucket` matches thousands of pages that merely *mention* a
bucket. Docgen counters this:

- Wrap generated boilerplate in `data-pagefind-ignore` (via `ignoreBlock`):
  property type cells, facts/metadata tables, signatures, the type-hierarchy
  block (including a struct's "used as props by" row), and cross-reference lists
  ("Referenced by"), and each member row's `#` permalink. Property names stay indexable inside their existing
  type-page entry, matching method names without creating per-member results;
  property types and descriptions stay ignored so they cannot add incidental
  matches. Symbol *lookup* is the type-ahead filter's job. This also shrinks the
  index.
- Weight the H1 symbol name with `data-pagefind-weight="10"` (via
  `weightedTitle`) so an exact title match ranks decisively first (Pagefind's
  default h1 weight is 7).
- Emit hidden `data-pagefind-filter` spans `module:<slug>` and
  `kind:<construct|class|struct|interface|enum|mixin|facade|trait>` on every API
  page (`searchModule`, `searchKind`, `searchFilterHtml`). The module slug is the
  submodule slug when present else the assembly slug, lowercase with hyphens,
  matching the URL; the kind is coarse and lowercase. Module overview pages
  (submodule and package, written by `emitOverview`) carry `kind:overview`
  beside their `module:` filter; a package overview uses the module value its
  root types carry (`constructs`, `aws-cdk-lib`).
- A root `pagefind.yml` carries `div.aside`/`a.header-anchor` exclude selectors
  so the CI post-merge `npx pagefind` run matches the plugin's own flags.

### Query filters and warm-up (theme, `search-client.ts`)

The plugin's search UI always passes empty Pagefind options, so filters and
ranking are applied by wrapping the `window.__pagefind__` handle rather than
forking the UI:

- `withQueryFilters()` parses `module:` / `kind:` tokens out of the query text
  (`parseSearchQuery`; recognized keys only — unknown keys and empty values stay
  in the text) and forwards them as real Pagefind `filters`. A token-only query
  searches with `null` text, which Pagefind treats as "all pages matching the
  filters".
- A `module:` value is forgiving, because the index stores the slug
  (`aws-s3`) while the sidebar and import paths show `aws_s3`. The typed value
  is normalized (lowercase, `_` and `/` to `-`, leading `@` dropped) and
  resolved against the module list the engine reports through `filters()`,
  read once per handle: a value equal to a known module selects that module
  only; otherwise every known module whose hyphen-separated words contain the
  typed words in order, each as a prefix, is selected and passed as an any-of
  filter (`module:s3` selects `aws-s3`, `aws-s3-assets`, `aws-s3-deployment`,
  `aws-s3-notifications`, `aws-s3tables-alpha`). A value that selects no
  module answers empty without a search. `kind:` stays an exact match. When a
  module value matches nothing, or the selection returns no results, a hint
  under the result list names up to five close modules (containing matches
  first, then by edit distance). The syntax stays typed; there is no dropdown.
  `withQueryFilters()` also keeps only the first 50 ranked candidates before
  another wrapper can call each result's `data()`. The favorites wrapper reorders that
  bounded pool, then returns 20 display results; without favorites it returns the
  first 20 directly, so broad queries load 20 fragments instead of every match.
  The search heading says `Top 20 results` rather than implying the capped count
  is the total match count. This wrap composes with the favorites-boost property
  trap on the same handle.
- Service overview pin. A short service name such as `RDS` has one right
  answer, the module overview, but ranking alone cannot reach it: the overview
  is long (its length is penalized) and its H1 is the README title, while short
  event and property pages carry the acronym in their weighted H1. Weighting,
  repeating or adding the acronym to the overview's H1, and `pageLength: 0`,
  were each tried on a local Pagefind 1.5.2 index and still lost. So when the
  query has no `module:`/`kind:` token and its trimmed text is one word that,
  normalized like a `module:` value, equals a known module (`aws_rds`) or
  equals `t` where `aws-t` is known (`rds`, `s3`, `lambda`), `withQueryFilters()`
  runs one extra undebounced search for the module's service words
  (`aws-rds` -> `rds`) with filters `{ module: [slug], kind: ["overview"] }`.
  It searches words, not `null`, because the plugin builds each dialog entry
  from a result's matched-term locations and a `null`-text result has none,
  so it would not render; and it searches the service word rather than the
  typed text, because `aws_rds` itself is not on the overview page. Its
  first result goes first in the
  candidate pool and its later duplicate (same `id`) is dropped; the pool stays
  capped at 50 and keeps the main search's counts and facets. Several words, a
  filter token, no module list, no matching module, or an empty overview search
  leave the result exactly as it was. The favorites wrapper runs after this, so a
  starred page can still rise above the pinned overview.
- `warmSearchIndex()` imports and `init()`s Pagefind immediately on client mount
  instead of waiting for the plugin's `requestIdleCallback`, so the first query
  after a cold page load hits a warm engine. A `<link rel="modulepreload">` in
  the head warms the module fetch, and the warm-up reads that link's href so a
  based build (e.g. `/cdk-docs/`) resolves the real path instead of 404ing.
  Import failure on the dev server (no built index) is swallowed.
- Ranking is tuned at search time via `pagefind.options({ ranking: SEARCH_RANKING })`
  before `init()`, where `SEARCH_RANKING = { termSimilarity: 3.0,
  termFrequency: 0.4, termSaturation: 1.2 }`: for reference docs, defining a term
  once beats mentioning it often. Ranking is not an index-time option (no
  `ranking` key in `pagefind.yml`), so it must be set on the loaded module in the
  browser.

### Keyboard shortcuts (theme, `search-hotkeys.ts`)

The plugin opens its dialog on Cmd+K and Ctrl+K and keeps the open state
private. The theme adds `/`, the shortcut most documentation sites use, without
forking the plugin: a document `keydown` listener opens search by clicking the
plugin's navbar trigger (`.nav-search-btn-wait`) and prevents the default so the
slash is not typed. It fires only for a plain `/` (no Ctrl, Meta or Alt) while
focus is outside every editable element (`input`, `textarea`, `select`,
`contenteditable`) and the dialog is closed, so the navigation filter and the
query input still receive a typed slash. AltGr counts as a plain key, since on
Windows it reports as Ctrl+Alt while typing a character. The navbar button
announces every opening shortcut through `aria-keyshortcuts` (`/ Control+K
Meta+K`), stamped once from the theme's `setup()` after mount; its visible text
and accessible name stay the plugin's own, and no visible `/` hint is added.

The plugin prevents the browser default for Ctrl+K but not for Cmd+K, so on
macOS a browser that binds Cmd+K itself (Firefox's web search bar) could act on
the key too. A capture-phase `window` listener prevents the default for Cmd+K
and Ctrl+K, and leaves the key alone when Alt or Shift is also held. It runs
before the plugin's own window listener, which ignores `defaultPrevented` and
still opens the dialog. The theme only declines to prevent the Alt and Shift
chords; the plugin still opens search on them, and still prevents the default
for Ctrl+Alt+K, because its own check ignores Alt.

WCAG 2.1.4 (Character Key Shortcuts) accepts a single-character shortcut when it
can be turned off, remapped, or is active only while a control has focus. This
shortcut ships without an opt-out: the request asked for the same `/` behavior
most documentation sites have and scoped out new search UI, and adding a
Settings toggle is a product decision for the maintainers rather than part of
this change. The mitigations in place are that the key is inert in every
editable field, that the dialog it opens closes with Esc without losing the
page, and that Cmd+K and Ctrl+K remain the announced alternatives. If a reader
reports a conflict with speech input or a browser quick-find, the intended
follow-up is a persisted opt-out in the Settings menu that also drops `/` from
`aria-keyshortcuts`.

### Canonical-language indexing (docgen, `src/docgen/variants.ts`)

Every symbol page embeds language-variant regions (signatures, member names,
code examples) for every enabled language in the DOM, toggled client-side (see
[multi-language](./2026-10-15-multi-language.md)). CSS-hidden variants are still
index-visible, so without care a symbol would be indexed once per language with
near-identical transliterated spellings, multiplying both index size and noise.

Pagefind indexes **only the canonical language's variant** of each region: the
variant emitters stamp `data-pagefind-ignore` on every `.lang-variant` whose
language is not canonical. The canonical language is the site default
(TypeScript) when enabled, else the first enabled language in canonical display
order (`canonicalLanguage()`). This agrees with the canonical URL slugs and
heading anchors, so search results surface canonical identifiers for every
reader regardless of their active language, and with one enabled language the
emitters produce bare canonical output with no wrapper or ignore attribute.

### Symbol type-ahead filter

A client-side filter matches constructs, classes, interfaces, enums, mixins,
facades, and traits by name and navigates straight to the API page:

- **Build-time symbol index.** `buildSymbolIndex` flattens the same
  `SidebarEntry` data that feeds the service sidebar into a content-hashed static
  asset (`api-sidebar/symbols.<hash>.js`), fetched once, lazily on first focus of
  the filter input. Each entry carries `name`, `kind`, `link`, `service`, an
  optional `experimental: true` flag (set from the jsii `docs.stability`, present
  only for alpha modules), and an optional construct `level` (`L1`/`L2`/`L3`,
  carried through from the sidebar entry — see
  [sidebar-navigation](./2026-10-15-sidebar-navigation.md)). Types without a
  dedicated page fall back to their (sub)module type list so every result is
  navigable.
- **Component placement.** `NavFilter.vue` is injected at the top of the sidebar
  via the default theme's `sidebar-nav-before` slot, above the favorites list and
  the API nav tree it filters. It is a sidebar navigation aid, so it follows the
  sidebar's own responsive behavior (wide viewports and the mobile drawer) and
  leaves the Pagefind navbar search untouched.
- **Pure, testable matching.** Matching and ranking live framework-free in
  `filterSymbols.ts` (symbol index, Enter-to-jump) and `api-sidebar.ts`
  (`filterSidebarTree`, in-place tree pruning), unit-tested with Jest and sharing
  one case-insensitive algorithm. *Superseded — see [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): `filterSidebarTree` is removed; the Services, Framework and Packages views filter with `rankedListView`, and the Related view filters its own rows.*

### In-sidebar filtering, no popup

Typing in the filter narrows the API sidebar tree in place rather than opening a
floating listbox:

- `NavFilter.vue` publishes its query into a module-level Vue ref
  (`sidebarFilterQuery` in `sidebar-filter.ts`) that `ApiSidebar.vue` consumes. A
  tiny shared ref is preferred over an event bus or provide/inject because both
  components live in one client app with exactly one filter input.
- A minimum query length gates action: `MIN_FILTER_QUERY_LENGTH = 2` and
  `isFilterActive()`. A shorter query behaves exactly like an empty one — no
  narrowing, no Enter target, no hint.
- *Superseded — see [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): `filterSidebarTree` is removed; the Services, Framework and Packages views filter with `rankedListView`, and the Related view filters its own rows.* `filterSidebarTree` prunes (never mutates) the loaded tree: a node whose path
  satisfies every term keeps its whole subtree, a group survives only if a
  descendant does, except a Framework library heading or module row whose
  chunk has not landed, which is kept unsearched (see
  [explorer-framework-view](./2026-11-30-explorer-framework-view.md)). (With
  the Explorer preview on, the Services, Framework and Packages views use
  `rankedListView` instead, which groups and ranks the matches; see
  [explorer-filter-settings](./2026-12-04-explorer-filter-settings.md). The
  preview-off sidebar keeps `filterSidebarTree`; Superseded — see [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): `filterSidebarTree` is removed; the Services, Framework and Packages views filter with `rankedListView`, and the Related view filters its own rows.) While
  filtering, surviving groups start open so matches are
  reachable (*superseded for the Services view — see
  [Services filter results structure](./2026-12-16-explorer-services-filter-results-structure.md): a fold row or
  kind group with more than 12 matches starts closed*), and the reader can fold and unfold them; a surviving group whose
  chunk is still loading or has failed starts closed in the service style of
  every view (a package-style entry, built from several chunks, shows the rows
  it has and folds as usual), with a line under the row that says
  `Could not load this list.` with a `Try again` button whenever the chunk has
  failed (the filter's own fetches note a failure in `failedChunks`, so the
  closed row explains itself) and `Loading…` while a fetch the reader asked
  for is in flight; that line is not live, so a background failure is not
  announced once per kept row, and the root's one live line speaks the same
  words (clipped, since the row shows them) only once the reader has asked
  the row for a fetch, then `List loaded.` when the rows come while focus is
  still on the row (cleared once focus leaves it); opening the row or its
  `Try again` fetches the chunk
  (joining a fetch in flight) rather than folding it; when the rows come and
  none match, the row goes with its line and with focus on it, so the root's
  own live line says `No matches in <row>.` and focus returns to the filter
  input (only a row kept unsearched earns this, whether the reader fetched it
  or a background fetch landed; any other item that goes with focus inside it
  is left alone; a new query, a view switch, or the next words a kept row
  speaks through the root's line (`Loading…`, the failure, `List loaded.`)
  clear the note, and a row that then loses focus leaves the line empty); the
  fold choices live only for the active filter (a separate `filterCollapsed` set in the sidebar root,
  emptied when the filter ends or the navigation style switches) and are never
  saved. The user's own expansion state is never written, so clearing the input
  restores the exact pre-filter sidebar.
- New query terms scroll the sidebar to the top, so the first matches show
  below the pinned headings rather than wherever the tree's scroll (the current
  page, in the drawer) lands once cut down to the first rows drawn. Clearing
  the query also starts the tree at the top. Nothing else resets it, so a
  reader who scrolls while rows land keeps that position. The edit also stops
  an on-load reveal still in flight, so the reveal does not undo the reset (see
  [sidebar navigation](./2026-10-15-sidebar-navigation.md)).
- **Enter-to-jump** (*Extended — see [explorer filter history](./2026-12-07-explorer-filter-history.md) and [explorer filter settings](./2026-12-04-explorer-filter-settings.md)*) navigates to the best-ranked `filterSymbols` match from the
  lazily fetched index, with an inline `aria-live` hint naming the target while
  typing; Escape clears. The hint is a `<button>` whose name is its visible
  text, so a click does what Enter does. At 960px and wider focus returns to
  the input after the jump. In the narrow drawer it is left where VitePress
  puts it on route change (a jump to the current page keeps focus on the
  input and the drawer open), because the closed drawer stays in the tab order
  (it is only transparent and translated off-screen). On non-`/v2/` pages the
  sidebar does not render but Enter-to-jump still works, so the input is not
  dead weight. One-word text that is a module's name (`aws-s3`) opens that
  module's Overview before any symbol, with the preview on or off and outside
  `/v2/` too; only the Related view keeps its own rule (see [explorer filter
  settings](./2026-12-04-explorer-filter-settings.md)).
- The input is a plain labeled text field plus a polite live region — no
  `role="combobox"`/`role="listbox"` overlay. Colors use VitePress theme
  variables so the brand theme applies in both modes.

### AND-based multi-term matching with qualifiers

The query is tokenized once by `splitTerms` (lowercase, whitespace-split,
collapsing repeats) and terms combine with **AND**, order-independent: every term
must match for an entry to survive. A blank/short query means "not filtering".

- **Rank tiers** (lower is better), summed per term so more precise matches sort
  first: name prefix (0), word-boundary — camelCase or `.`/`_` segment start (1),
  substring (2), and context/qualifier (3). Ties break stable-before-alpha, then
  shorter name, then alphabetically, then index order. So `function` opens the
  `aws-cdk-lib` `Function`, while naming the alpha symbol more precisely still
  reaches it.
- **Service as a qualifier.** A term may be satisfied by the entry's `service`
  label (admitting all of a service's symbols for `s3`), but a service match
  *qualifies the area* rather than identifying the symbol: it costs nothing once
  some other term matches the name, and only when no term matches the name does
  every qualifier pay the context rank. So `s3 bucket` ranks `Bucket` (S3) ahead
  of an `S3BucketOrigin` whose bare name happens to carry both terms. This mirrors
  how `filterSidebarTree` consumes an ancestor match for a whole subtree, keeping
  the two surfaces consistent. *Superseded — see [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): `filterSidebarTree` is removed; the Services, Framework and Packages views filter with `rankedListView`, and the Related view filters its own rows.*
- **Construct level terms.** `l1`, `l2`, `l3` (case-insensitive) form a fixed
  three-term vocabulary — no `level:` prefix, no general field grammar. A level
  term is satisfied **only** by the entry's `level`, never by the name or
  service, so `Layer1` does not answer `l1` and an entry with no level (every
  interface, struct, enum, mixin, facade, trait) can never match one. A level term
  ranks as a qualifier on the same rule as service, so `l2 bucket` ranks by
  `bucket` alone among L2 constructs and a bare `l2` puts every L2 construct at one
  rank. This applies to the type-ahead/Enter-to-jump only: `filterSidebarTree`
  matches on node text alone, so `l2` resolves a jump target while pruning the
  visible tree to nothing. *Superseded — see [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): `filterSidebarTree` is removed; the Services, Framework and Packages views filter with `rankedListView`, and the Related view filters its own rows.*

## Consequences

- Search scales with site size and stays local-only: no external service, no
  telemetry. The index is built from rendered output, so dev-mode search reflects
  the last build rather than live edits.
- `bucket` matches pages whose prose/title concern buckets and `aws-s3.Bucket`
  ranks near the top; queries are scopable by `module:`/`kind:` without any filter
  dropdown UI. The `module:`/`kind:` token syntax and the `l1`/`l2`/`l3`
  vocabulary are bespoke and documented in the placeholder; a native dropdown
  would require forking the plugin's Search.vue and is out of scope.
- Property/parameter *names* are no longer full-text searchable — the type-ahead
  filter and on-page Ctrl+F cover that lookup. If too aggressive, individual
  sections can be re-included by dropping their `ignoreBlock` wrapper.
- Pagefind index size and result counts stay flat as languages are enabled; a
  transliterated spelling (`add_to_resource_policy`) does not match full-text
  search, but the canonical spelling and type names (the dominant need) always do.
- The symbol index is one extra content-hashed asset per build (gitignored like
  the rest of the generated docs), fetched only after user intent. It grows with
  the documented API surface and by one short `level` field per leveled construct.
- The type-ahead and full-text search remain complementary, not redundant: the
  filter matches symbol names, Pagefind matches prose.
- Typing a level term (`l2`) jumps on Enter but empties the visible sidebar,
  because the tree still matches on text — the honest cost of not widening the
  shared tree predicate here. Whether the tree should become level-aware is a
  separate question. A future full-FQN match key would retire the service
  fallback (and its qualifier rule) but not the level term, since a level is not
  part of an FQN.
