# Import Code Blocks as Static Strings

## Status

Accepted.

## Context

Every type page has an Import section: one highlighted code block per enabled language inside a `<LanguageTabs>`
group (ADR 2026-12-07-type-page-import-section). Vue folds static markup into one string only outside component
slots. Inside the group's slot, every highlighted token of every block became a render call in the page's client and
server bundles. Bundling those calls was most of what the section cost a shard build. Measured on commit `ac2bcd8`
with `vitepress build docs` in one shard workspace of `scripts/local-shard-build.sh` (shard 10 of 72, 493 pages), one
build at a time on a 16-core machine: 54.3 s with the section, 46.0 s with it cut out of the Markdown. CPU profiles of
the two builds put about 5 s of the 8.3 s in Rollup and garbage collection, and 1.3 to 1.9 s in Shiki.

## Decision

A markdown-it rule in `docs/.vitepress/static-code-blocks.ts` marks the fences under the `import` heading and prints
each one as VitePress's `<div class="language-…">` wrapper with its children in `v-html`. The string holds the markup
as Vue's server renderer would print it: parsed with Vue's own template parser, then printed with Vue's attribute
and text escaping. So the served HTML is byte for byte what it was. Only the page chunks change: one string per
block instead of a tree of render calls.

Other fences keep their markup. Only the Import section was measured and checked for byte identity; Example and
Initializer fences, which can carry type links, are left for a separately measured change.

## Consequences

- The same shard 10 build, on the same machine, went from 54.3 s to 50.4 s; Rollup self time fell by 3.0 s. In CI,
  the shard phase of `docs-build` took 689 s on this change against 661 to 730 s on the four main runs before it.
  The page chunks are smaller.
- Hydration leaves a `v-html` element's children alone, so the copy button (a document-level listener in VitePress)
  and the language tabs work as before.
- If a later Vue changes how its server renderer prints attributes or text, the strings and the rest of the page
  could drift apart. `test/static-code-blocks.test.ts` renders an Import section with and without the rule and
  requires the same HTML.
