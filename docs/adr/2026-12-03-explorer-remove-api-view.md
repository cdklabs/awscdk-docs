# Explorer Preview: Remove The API View, Services Is The Default

## Status

Accepted

## Context

With the Explorer preview on, the rail read Services, Framework, Packages, API, Favorites. The API view was today's
sidebar tree, a Framework section and a Services section in one list, without its Favorites section. Once the
[Services](./2026-11-28-explorer-services-view.md), [Framework](./2026-11-30-explorer-framework-view.md) and
[Packages](./2026-12-03-explorer-packages-view.md) views existed, every page of that tree was a row of at least one of
them: on `aws-cdk-lib` 2.278.0 the tree has 29,741 pages, Services lists 29,140 (the whole `Services` section),
Framework 537 of the `Framework` section's 601, and Packages all 29,741, each once. The 64 pages only Packages lists are
the three framework packages the Framework view leaves out. So the API view repeated pages three other views already
reach, and a reader picked between one tree that held everything and three lists sorted by what they look for.

## Decision

The `API` button leaves the rail, which now reads Services, Framework, Packages, Favorites. *Superseded for the
order — see [rail order](./2026-12-07-explorer-rail-order.md): Favorites, a divider, Services, Framework,
Packages.* *Extended — see [Related view](./2026-12-08-explorer-related-view.md): Related follows Packages.* The sidebar with the preview
off does not change: it is the same tree, filter, folds and Favorites section, grouped by service or by package as the
navigation style setting says.

- **Views.** `ExplorerView` is `'services' | 'framework' | 'packages' | 'favorites'`, and `isExplorerView` accepts
  exactly these four. The `api` entry is gone from `EXPLORER_VIEWS`, so the rail and the phone Views button never show
  `API`. The `glyph-api` class is gone with it; nothing else used it. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the rail sits beside the list and the Views button is gone.*
- **Default.** `DEFAULT_EXPLORER_VIEW` is `services`. Services is first in the rail and holds 29,140 of the 29,741
  pages, so Locate current page works on almost every page a reader arrives on, and it is the view built for the way
  most readers look for a construct: by AWS service. *Superseded for the order — see
  [rail order](./2026-12-07-explorer-rail-order.md): Favorites is first in the rail; Services stays the default, as
  the first of the views that browse the library.* Turning the preview on starts in Services and stores `services`.
- **Stored values.** A stored `cdk-docs-explorer-view` of `api`, or any value not in the list, shows Services. The
  stored value is not rewritten on load; the next view the reader picks replaces it. The head script in `config.mts`
  lists the four values by hand and falls back to `services`, so a reload with a stored `api` paints the Services view
  from the first frame.
- **Phones.** Below 960px the Views button shows the selected view's glyph and label as before; the unfolded rail lists
  the four views, with Services first and Favorites last for the Tab wrap. Four 56px buttons need 246px; below 400px of
  viewport height they are 46px and need 206px, and a viewport shorter still scrolls the rail as the Packages view ADR
  describes. *Superseded for the order and the heights — see [rail order](./2026-12-07-explorer-rail-order.md):
  Favorites is first and Packages last for the Tab wrap, and with the divider under Favorites the drawer's rail needs
  261px, or 213px below 400px of viewport height.* *Superseded again — see [Related view](./2026-12-08-explorer-related-view.md): Related is last for the Tab wrap, and with five views the drawer's rail needs 319px, or 261px below 400px of viewport height.* *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the rail sits beside the list and the Views button is gone.*

## Consequences

- The rail is one button shorter. The Packages view ADR placed Packages before API so that only Favorites moves up a
  slot when API goes; that is what happens here.
- The preview-off tree keeps its own expansion store keys (`Services` › `S3`, `Framework` › `aws-cdk-lib`) and its own scroll
  memory, as the list views never shared them. Comments and tests that compared a list view with "the API view" now
  compare it with the preview-off tree, which readers reach from the Settings panel's `Explorer preview` switch.
- The 345 overview pages no sidebar lists are unchanged: the API view did not list them either. *Superseded — the
  Packages view now lists each of them as an Overview row; see
  [the Packages view](./2026-12-03-explorer-packages-view.md).*
- The [rail ADR](./2026-11-26-explorer-preview-rail.md)'s API view, its `glyph-api` and its "anything else means `api`"
  rule, the "default view is still `api`" and "anything else still means `api`" rules of the Services, Framework and
  Packages view ADRs, and the five-button rail heights of the Packages view ADR, are superseded by this record.
