# Explorer List Levels Share One Size And Part Rows Sit One Indent In

## Status

Accepted

Supersedes the part depth of the [Services view](./2026-11-28-explorer-services-view.md) (a part's rows at the part's
own depth, and fold row names in `--vp-c-text-1`), the module row's text color and fixed 14px in
[sans package and module ids](./2026-12-05-explorer-sans-package-and-module-ids.md), and the fixed 14px fold row
names and the part depth of the [Framework view](./2026-11-30-explorer-framework-view.md). Their other rules stand.

## Context

In an open service of the Explorer the text got smaller and then bigger again. `S3` was 14px, its part headings
(`Modules`, `Resources`, `Constructs`, `Types`) 12px weight 700, the resource fold rows 14px weight 600 in the
text color, and the kind groups 13px weight 500. A heading was smaller than the row above it, and the rows under it
were bigger and heavier than the heading.

A part added a heading but no indent: its rows sat at the part's own depth, so a fold row such as `Bucket` started at
the same x as the part heading above it (94px at 1280px and the default density). It read as a sibling of the
heading, not as a row inside it. The same held for the kind groups under `Types` and the module rows under `Modules`.

## Decision

- **One size.** Every level of a list view is the rows' font size (`--density-sidebar-font`, 14px at the default
  density): the service row, the part heading and its count, fold rows, kind group rows, their counts and every row.
  The level shows in weight and ink only, and each level is equal to or lighter than the one above it:

  | Level | Weight | Ink |
  |---|---|---|
  | Service row | 600 | `--vp-c-text-1` |
  | Part heading | 600 | `--explorer-sub` |
  | Part heading count | 400 | `--explorer-sub` |
  | Resource fold row, kind group row, and their counts | 500 (counts 400) | `--explorer-sub` |
  | Overview, module, construct and type rows | 400 | `--explorer-sub` |

  A Packages module row is a fold row and a module row: it takes the fold row ink and keeps its 400 name. The fold
  row weight and ink apply in the Services and Packages views; the Framework view keeps its 600 fold row names in
  `--vp-c-text-1`. The Packages module names and the Framework fold row names follow the token too, so a row's name
  and count are one size at every density. Library headings and package headings keep their style; service rows keep
  their weight and ink, and their count takes the rows' font size like every other row count, in every list view
  and while filtering. A package heading's count keeps its 13px.
- **Part heading row.** 28px high on desktop: 4px padding, a 20px line, 4px padding, with a 20px caret box. Below
  960px it stays a 32px drawer row.
- **Current page.** The heading of the innermost part around the current page is in `--vp-c-brand-2`, the accent
  the active row uses. Where parts nest (a Packages module's `Constructs` inside the package's `Modules`), only the
  inner heading takes it. The heading's name is also underlined, so the cue does not rest on color alone. A folded
  part keeps both on its heading, the one cue left while its rows are hidden; no guide is accented then.
- **Indent.** A part's rows sit one level deeper than the part, so everything under a part heading starts one indent
  (`--density-sidebar-indent`: 12px, 14px or 16px) right of the heading's text and keeps its place relative to the
  other rows of the part. At 1280px and the default density, with `S3` and its `Bucket` fold open on any type page
  (the x does not depend on the page): the `Resources` heading at 94px, the `Bucket` fold row at 108px, the `Bucket`
  L2 tag at 122px and its name at 150px, `Mixins` in the fold at 122px, and `aws_s3_assets` under `Modules`, `Events`
  under `Types` and the `Asset` row's tag space under `Constructs` at 108px *(amended — see [first row
  alignment](./2026-12-16-explorer-first-row-alignment.md): the Services list is inset 4px, so these x positions are 98px, 112px,
  126px, 154px, 126px and 112px)*. The rule holds in every view that shows part headings.
- **Guides.** The nesting guides follow the rows' depth, so a part's rows draw one more guide, under the heading's
  caret. A part is a level of its own for the accented guide too: when one of its own rows is the current page, the
  part, not the row above it, carries `data-active-parent`, so the accent is on the part's caret line, the nearest
  one to the row.

## Consequences

- The tree reads top-down: no part heading is smaller than a row under it, and every row under a heading is inside it.
  Library and package headings stay 14px, so at Spacious the 15px rows under them are one pixel larger; their weight
  700 keeps them the heavier line.
- A part's rows are one indent (12px, 14px, 16px) narrower for each part around them: one in the Services view, two
  for a Packages module's rows, three for a module under a Packages group row. A long name wraps a little sooner.
- `data-depth` and `--api-sidebar-depth` on a part's rows are one higher than before; the guide lines and the accented
  guide follow from it.
