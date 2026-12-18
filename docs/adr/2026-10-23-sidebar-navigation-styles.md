# API Sidebar Navigation Styles

## Status

Superseded by [Explorer is the only sidebar](./2026-12-17-explorer-only-sidebar.md): the tree, its two groupings and the `Navigation` picker are removed, and a stored package grouping moves the reader to the Explorer's Packages view. The skeleton's package-module data (`packageModules`) stays, since the filter reads it.

## Context

The API sidebar defaults to its service grouping. A later change will let readers choose a package grouping like the previous reference site. Building and serving a second tree would duplicate large generated assets and let the two views drift.

## Decision

The service view stays the default. Both views use the existing skeleton and per-section chunks under `docs/public/api-sidebar`; no package skeleton, chunks, or folder are emitted.

Each type leaf carries its jsii module FQN and one stable package kind. The skeleton carries one compact module table with the assembly, service and CloudFormation-only flags, real overview link, and section stems owning that module. The package view maps those stems to the existing hashed chunks and loads the chunks needed by an opened package, or by a closed package heading resting in view (see *What loads when*).

The package tree follows these rules:

- `API Reference` is first and contains only the existing API overview.
- `aws-cdk-lib` has one root entry and one entry per first-level submodule. Deeper modules fold into that first-level entry.
- Every other assembly has one entry. Its submodules remain inside it.
- Entries sort by FQN segments, with `aws-cdk-lib` entries first.
- Categories sort as Constructs, Mixins, Classes, Structs, Interfaces, Enums, CloudFormation Resources, then CloudFormation Property Types. Pages sort by document id.
- Facades use Classes. Traits use Interfaces. Construct-level chips remain leaf data.
- Service submodule leaves merge into the parent categories. A real submodule overview gets a category named by its full FQN.
- Non-service submodules get categories prefixed by their name after the parent. A real overview gets a category bearing that same short name.
- CloudFormation-only service entries carry structured state for an accessible superscript-one marker.
- Only top-level entries collapse. Routes, anchors, search, and the rendered service view do not change.

The package style's metadata (`packageModules`, and the module and kind fields on leaves) may grow the skeleton and the largest chunk by at most ten percent each when gzipped. (The Explorer's [Packages view](./2026-12-03-explorer-packages-view.md) sets a limit of its own for the per-module counts it adds to the skeleton, `moduleFacts` since the [filter settings](./2026-12-04-explorer-filter-settings.md).) Generated-output tests compare all service-view page links with the regrouped package view and require each link exactly once.

### The reader's choice

The second step lets readers pick the grouping. The choice is a plain reader preference, held and persisted like the code theme:

- **State.** `docs/.vitepress/theme/nav-style.ts` holds a shared `navStyle` ref of `service` (the default) or `package`, stored in `localStorage` under `cdk-docs-nav-style`. An unknown stored value falls back to `service`. The style changes no attribute and no stylesheet, so it needs no pre-hydration bootstrap script: the sidebar reads it when it mounts, before it renders a tree.
- **Picker.** The Settings menu gets a `Navigation` group with `By service` and `By package`, rendered by `NavStylePicker.vue` on the same segmented `aria-pressed` track as the theme pickers, with text segments because the two styles have no recognizable glyph. The mobile nav screen renders the same `NavStylePicker` as a direct row under its theme picker row, because the Settings dropdown is hidden below 768px and a phone reader otherwise has no way to switch; the drawer shows whichever style the reader last chose. (Amended 2026-11-18: the first version left the mobile nav screen without a navigation control.)
- **One load, two groupings.** `ApiSidebar.vue` keeps the fetched skeleton with its loaded chunks as the service tree and derives the package tree from the same loaded chunks with `buildPackageSidebar`. The tree the reader sees is picked by style (or, with the Explorer preview's Services view showing, is that view's list; see the [Services view ADR](./2026-11-28-explorer-services-view.md)); a switch regroups at once, shows no loading state, and requests only the chunks of groups the new style has open or shows closed in view. The package tree is rebuilt only while the package style is showing, at most once per 250 ms while chunks stream in, and on demand when the reader switches, because a rebuild walks every loaded leaf and the filter loads hundreds of chunks one by one when the file with every chunk cannot be fetched. A chunk preloaded for a closed heading only marks the tree stale; it is rebuilt when next read, on opening a package, navigating, Locate current page or a switch.
- **What loads when.** Both styles fetch the skeleton, the active page's chunk, and the chunk of every section the reader's stored choices reopen, on load. Opening a package loads the chunks its entry names (`chunks`) and no others; so does a closed package heading that stays in view, with the sidebar not scrolling, for 100 ms, ahead of the click. That costs the chunks each resting package heading names, about a screenful of packages on each load and after each scroll that stops, and never more than the whole tree (~472 KB gzip, every chunk the skeleton names) per session. Measured the same way as the service figures in `2026-10-15-sidebar-navigation.md` (the `npx projen docs:e2e` fixture build, each served file gzipped at Node's default level), a cold load of the SQS Queue page in the package style at 1440×900 fetches ~22 KB gzip in 10 requests: ~12 KB for the skeleton and that page's chunk, and 8 chunks named by the closed package headings in view. One package heading can name several chunks, since every deeper module folds into its first-level entry; headings that only pass by during a scroll fetch nothing. The filter loads every chunk in either style, as before. (Amended 2026-12-16: the filter now fetches every chunk's items in one file, `api-sidebar/chunks.<hash>.js`, named by the skeleton root's `allChunks`, so the per-session bound on chunk downloads becomes the whole tree plus, once a filter starts, that file, which holds the same data as the whole tree and so repeats any chunks already loaded; see [Explorer filter fetches every chunk in one file](./2026-12-16-explorer-filter-one-file.md).)
- **Defaults per style.** The service style opens the generated tree's pre-opened roots (Framework, Services). The package style opens `API Reference` and, through the same additive reveal that already unfolds the active page's ancestors, the entry holding the active page; every other package starts collapsed.
- **Memory per style.** Collapse memory and scroll memory each keep one store per style. The service style keeps the existing keys (`cdk-docs:sidebar-expanded:v1`, `cdk-docs-sidebar-scroll`), so a current reader loses nothing; the package style suffixes them with `:package`. A style prunes only its own collapse store, against its own tree's live keys, so loading one style never forgets the other's choices. The open set is kept per style too, so folding a package does not fold a service and the service style comes back as it was left.

  *With the Explorer preview's Services view showing, the service style's collapse store also holds that view's keys (a service at the root, `S3`; its parts and their kind groups under it, `S3` › `Types` › `Others` (*superseded — see [Explorer list order and groups](./2026-12-11-explorer-list-order-and-groups.md): `S3` › `Types` › `Structs`*)) and is pruned against both trees, and the view keeps a third scroll store (`cdk-docs-sidebar-scroll:services`); see the [Services view ADR](./2026-11-28-explorer-services-view.md). The [Framework view](./2026-11-30-explorer-framework-view.md) adds its own keys to the same store (its libraries at the root, `AWS CDK Library` › `Core` (*superseded — see [Explorer list order and groups](./2026-12-11-explorer-list-order-and-groups.md): `AWS CDK Library` › `Modules` › `Core`*)), so the store is pruned against three trees, and a fourth scroll store (`cdk-docs-sidebar-scroll:framework`). Showing it fetches the Framework section's five chunks, and its filter fetches those five rather than every chunk. The [Packages view](./2026-12-03-explorer-packages-view.md) adds its keys too (its packages at the root, `aws-cdk-lib` › `Modules` › `aws_s3`), so the store is pruned against four trees, and a fifth scroll store (`cdk-docs-sidebar-scroll:packages`).*
- **Everything else is shared.** The navigation filter, Favorites, Locate current page, the sticky header, keyboard navigation and the mobile drawer act on whichever tree is showing. Routes, anchors and page content do not change, and a style switch keeps the current page.

`test/nav-style.test.ts` pins the state module, the storage keys and the separation of the two collapse and scroll stores; `test/e2e/nav-style.spec.ts` pins the picker, the switch that refetches nothing, the per-style defaults and memory, the chunk-on-open and chunk-in-view rules and the filter in the package style, on the built site; `test/e2e/nav-style-mobile.spec.ts` pins the picker row in the mobile nav screen at 390 px and that it regroups the drawer.

## Consequences

The picker switches views without new generated assets. The existing service tree remains canonical and unchanged in presentation. Package grouping depends on the small metadata fields, so their output shape and gzip limits are tested.

A reader's sidebar state now lives in up to four stores instead of two, one collapse and one scroll store per style (five with the Explorer preview's Services view, which adds its own scroll store, six with its Framework view; see the [Services view ADR](./2026-11-28-explorer-services-view.md) and the [Framework view ADR](./2026-11-30-explorer-framework-view.md)). The package tree is a client-side regrouping, so its cost scales with the loaded leaves; the throttle bounds how often it is paid while chunks stream in.
