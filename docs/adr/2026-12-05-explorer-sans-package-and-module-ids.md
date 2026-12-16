# Explorer Preview: Package And Module Ids In The Sans Typeface

## Status

Accepted

## Context

The Explorer lists set package ids (`aws-cdk-lib`, `@aws-cdk/aws-amplify-alpha`) and module ids (`aws_s3`,
`assertions`) in the code font. The [Services](./2026-11-28-explorer-services-view.md),
[Framework](./2026-11-30-explorer-framework-view.md) and [Packages](./2026-12-03-explorer-packages-view.md) view ADRs
chose it, though none of them states why. Every other name in the same lists (services, types, constructs, favorites)
is in the site's sans family.

In a list an id does the job of a service row: the reader scans it and picks it. It is not code to copy. The code font
is also wider, about 7.8px a character at 13px. A measurement on a full generation of `aws-cdk-lib` 2.278.0 (42
packages, 1,075 module rows) with every group expanded, in a 256px list at 1280px and a 247px list in the phone
drawer, found 163 of the module rows wrapped at 1280px and 186 at 375px.

The wrap counts in this record, here and under Consequences, all come from that measurement. It was taken before this
change was written and records the release but no commit or command. The counts were not measured again on the change
itself, and no test asserts them: they need the full site, and the browser tests run on a small fixture.

## Decision

Every package or module id the Explorer shows is set in `--vp-font-family-base`. The rules are in
`explorer-preview.css`.

- **Packages, package heading** (`.api-sidebar-package-title`): sans, 14px, weight 700. It keeps its 20px line, its
  32px minimum height, its pin and its count.
- **Packages, module row**: sans, 14px, weight 400, in the text color, with the brand color on hover as before. *Superseded — see [one list size](./2026-12-16-explorer-one-list-size.md): the name is in `--explorer-sub` at the rows' density font size, still sans and weight 400.*
- **Services, module rows under `Modules`**: no rule of their own. The name takes the list's 14px sans at weight 400
  like every other row.
- **Framework, package id under a library name** (`.api-sidebar-library-id`) and **module id under a fold row name**
  (`.api-sidebar-subtext`): sans, 13px, weight 400, in `--explorer-sub`.
- **Filter hint, best match name** (`.nav-filter-best`): sans with the preview on, at the hint's 12px. With the preview
  off it keeps the code font.
- **Still in the code font:** page code blocks and signatures, member lists, the inheritance chain, type tooltips and
  the keyboard key in the Favorites toast. The `Enter` key cap in the filter hint follows the hint's own family, as
  before.

## Consequences

- For the sans family at the same list widths, that measurement gives 70 of the 1,075 module rows wrapped at 1280px
  and 105 at 375px. Package headings that wrap stay at 19 of 42 at 1280px and go from 20 to 22 at 375px.
- The package heading is 14px at weight 700 and the module rows under it 14px at weight 400, so the heading stays the
  heavier line. *Superseded for the module rows' size — see [one list size](./2026-12-16-explorer-one-list-size.md):
  they take the density font size, 15px at Spacious, and the heading stays the heavier line.* A 15px heading was also tried in that measurement and wrapped 22 of the 42 headings at 1280px.
- Inks do not change, so contrast does not: `--vp-c-text-1` and `--explorer-sub` stay above 7:1 in both modes.
- Filter results reuse the same rows, so they show the same fonts as the unfiltered lists.
- The code font of the module rows in the Services view ADR, of the library id and the module id in the Framework view
  ADR, and of the package heading in the Packages view ADR, with their 12px and 13px sizes, are superseded by this
  record. The Packages view ADR gives its module rows no font: their code font was a rule in `explorer-preview.css`
  only.
