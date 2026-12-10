# Import Code Blocks as Static Strings

## Status

Accepted.

## Context

Every type page has an Import section: one highlighted code block per enabled language inside a `<LanguageTabs>`
group (ADR 2026-12-07-type-page-import-section). Vue folds static markup into one string only outside component
slots. Inside the group's slot, every highlighted token of every block became a render call in the page's client and
server bundles. Bundling those calls was most of what the section cost a shard build: on a shard of 493 pages it
added about 8 s, of which about 5 s was Rollup and garbage collection, against about 1.5 s for Shiki.

## Decision

A markdown-it rule in `docs/.vitepress/static-code-blocks.ts` marks the fences under the `import` heading and prints
each one as VitePress's `<div class="language-…">` wrapper with its children in `v-html`. The string holds the markup
as Vue's server renderer would print it: parsed with Vue's own template parser, then printed with Vue's attribute
and text escaping. So the served HTML is byte for byte what it was. Only the page chunks change: one string per
block instead of a tree of render calls.

Other fences keep their markup. The Example blocks carry type links and tooltips that the theme reads as live
markup.

## Consequences

- A shard build is about 4 s faster per 500 pages. The page chunks are smaller.
- Hydration leaves a `v-html` element's children alone, so the copy button (a document-level listener in VitePress)
  and the language tabs work as before.
- If a later Vue changes how its server renderer prints attributes or text, the strings and the rest of the page
  could drift apart. `test/static-code-blocks.test.ts` renders an Import section with and without the rule and
  requires the same HTML.
