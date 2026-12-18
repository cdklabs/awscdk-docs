# Explorer Is The Only Sidebar

## Status

Accepted. Superseded in part by [site Settings panel](./2026-12-18-site-settings-panel.md) for what the phone menu holds.

## Context

The API reference had two sidebars. The first was a tree with two groupings, by service and by package, chosen in the Settings panel's `Navigation` group ([sidebar navigation styles](./2026-10-23-sidebar-navigation-styles.md)). The second was the Explorer: a rail of views (Favorites, Services, Framework, Packages, Related) beside a list, with a filter, filter settings, Locate current page and a collapse toggle. The Explorer shipped as an opt-in preview behind an `Explorer preview` switch ([preview rail](./2026-11-26-explorer-preview-rail.md)), so every reader started on the tree, and every stylesheet, component and test carried two modes.

Both groupings of the tree now exist as Explorer views: by service is the Services view, and by package is the Packages view, which follows the old package grouping of submodules. The Favorites section that sat above the tree is the Favorites view.

## Decision

The Explorer is the sidebar of every API page. The old tree, the `Navigation` group and the `Explorer preview` switch are removed.

- **What becomes unconditional.** The rail, the list views, the filter and its settings, Locate current page, the collapse toggle and the Favorites view apply to every reader. `explorer-preview.css` and `explorer-preview.ts` are renamed `explorer.css` and `explorer.ts`; the `explorerPreview` ref, its type and its setter are deleted. The rules that were keyed on `html[data-explorer-preview="on"]` start with `html:root` instead, which keeps the weight they had over the default theme's scoped rules, so the cascade is the one readers of the preview saw. Rules keyed on `data-explorer-view` and `data-explorer-collapsed` stay.
- **The head script.** The inline script in `config.mts` sets `data-explorer-view` on every page before first paint (`services` when nothing valid is stored, also when storage cannot be read) and `data-explorer-collapsed="on"` for a stored collapsed list. It no longer sets `data-explorer-preview`. The sidebar width at first paint is the Explorer's (368px from 960px, or the rail alone when collapsed), so a reload never moves the page.
- **What is removed.** The old tree and its rendering in `ApiSidebar.vue`: the package-grouped tree (`api-sidebar-package.ts`), the per-style open sets, collapse stores and scroll stores, the style defaults, and the tree-only filter (`filterSidebarTree`). The `Navigation` group (`NavStylePicker.vue`, `nav-style.ts`) and the `Explorer preview` group (`ExplorerPreviewPicker.vue`), in the Settings panel and in the phone menu, with their rules in `nav-controls.css`. The tree's `Locate current page` row under the filter box (`JumpToCurrent.vue`), since Locate is a rail button. The Favorites section above the tree, its collapsed state (`readCollapsed`, `writeCollapsed`) and its disclosure styles. The room rules in `page-room.css` that mirrored the tree's sidebar, content and footer offsets, which applied only with the preview off.
- **What stays.** The skeleton's package-module data (`packageModules`) and its builder in docgen stay: the filter reads it to know which modules have an Overview page for Enter (`moduleStems` in `module-enter.ts`, which now holds `decodePackageModules`). The keys of the Explorer's own state keep their names: `cdk-docs-explorer-view`, `cdk-docs-explorer-collapsed`, and `cdk-docs:sidebar-expanded:v1` for the list views' folds.
- **Stored values.** A reader can have values from the old controls in storage. One migration, `migrateStoredExplorer` in `explorer.ts`, runs when the module initializes. Before first paint the head script applies only the part first paint needs, the view and the collapsed state, so the page is drawn at its final width; the key removals stay in the module, which runs on the same load, to keep the script that every page carries small:

  | Stored | Result |
  |---|---|
  | `cdk-docs-explorer-preview` = `on` | The stored view and collapsed state are kept as they are. |
  | the switch `off` or absent, and `cdk-docs-nav-style` = `package` | Packages, with the list expanded. |
  | the switch `off` or absent, and `cdk-docs-nav-style` = `service`, absent or unknown | Services, with the list expanded. |

  For a reader of the old tree the migration removes `cdk-docs-explorer-collapsed` and then writes the view, so a refused write still leaves the list expanded; for every reader with an old key it then removes `cdk-docs-explorer-preview` and `cdk-docs-nav-style`. It also removes the package tree's own memory, `cdk-docs:sidebar-expanded:v1:package` in localStorage and `cdk-docs-sidebar-scroll:package` in sessionStorage. With neither old key present it does nothing, so it is idempotent. It never touches favorites (`cdk-docs:favourites*`), filter settings, density or the themes. An unknown stored view still means Services.

  A reader who turned the preview on chose the Explorer and may have picked a view in it. A reader with the preview off has a stored view only from a past trial, so the old grouping is the better sign of what they expect to find. No notice is shown: both groupings exist as views, Favorites is one press in the rail, and the rail is visible on the first page.

## Consequences

- Every reader sees the Explorer. The Settings panel and the phone menu hold Site theme, Code theme and Layout. *Superseded — see [site Settings panel](./2026-12-18-site-settings-panel.md): the phone menu holds only links; the Settings panel holds these groups at every width, and below 768px a Language group too.*
- `llms.txt`, the Markdown twins and the sitemap do not depend on the sidebar and are unchanged.
- The two-mode tests are replaced by tests of the one mode: the migration table in `test/explorer.test.ts`, the head script in `test/e2e/head-bootstrap.spec.ts` and `test/e2e/explorer.spec.ts`, and the browser specs no longer seed a key of the old sidebar's controls (`cdk-docs-explorer-preview`, `cdk-docs-nav-style`), apart from the specs that test the migration.
- `density.css` still declares the sidebar line height `1.4`; `explorer.css` sets `1.428571` over it, as it did for the preview.
- Browser checks written for the old sidebar now measure the Explorer, whose geometry was already the preview's: drawer rows are 32px, the sidebar column is 368px, the version badge leaves the bar from 960px to 1111px, and past 1920px the content lane starts at the sidebar's right edge while the top bar stays centered. The target-size check of the filter hint compares the pinned header with a query active before and after the hint appears, holding the symbol index the hint needs, because the filter's result line, a row of its own, shows whenever a query is active.
- The migration is removed, with its first-paint part in the head script, in the first release after 2027-06-30: six months gives readers of the old sidebar time to load a page, and nothing else reads the old keys. A reader who has not visited by then lands in Services, the default.
- This ADR supersedes the [sidebar navigation styles](./2026-10-23-sidebar-navigation-styles.md) ADR, apart from the package-module data in the skeleton, and the opt-in parts of the [preview rail](./2026-11-26-explorer-preview-rail.md) ADR: the switch, the `data-explorer-preview` attribute and the preview-off sidebar. It also supersedes the tree's pre-opened roots, its Locate row and its Favorites section in [sidebar navigation](./2026-10-15-sidebar-navigation.md), the phone-menu pickers and the 320px sidebar in [navbar, footer and layout](./2026-10-15-navbar-footer-and-layout.md), the tree filter `filterSidebarTree` in [search and filter](./2026-10-15-search-and-filter.md), and the `COLLAPSED_STORAGE_KEY` constant in [repository conventions](./2026-10-15-repository-conventions.md); each of those passages carries a note. Where another ADR describes what a reader sees with the preview off, or with it on, the preview-off part no longer applies and the preview-on part applies to every reader.
