# Explorer List Order And Groups

## Status

Accepted

## Context

The Explorer lists (Services, Framework, Packages, Related and the filter results) read inconsistently. Packages
listed constructs L2, L1, L3; Services and Framework kept the generated tree order, so levels interleaved; the filter
results listed rows A to Z with levels mixed. Group headings (`Modules`, `Constructs`, `Types`, the library and
package headings, `Related to <Name>`) could not be folded, while the rows next to them could. The `Others` kind group
held enums, structs, interfaces and classes together. Packages put the `aws-cdk-lib` root module's own rows directly
under the package heading, and Framework listed `Core` above its `Modules` heading. `constructs.IMixin` showed as a
mixin, though it is the marker interface mixins implement. Untagged rows in Framework's `Core` groups started 28px
further right than the same rows elsewhere.

## Decision

- **Level order.** Every list of construct rows reads L3, L2, L1, then rows without a level, A to Z case-insensitive by
  the name shown inside each, ranked by one `levelRank` in `src/sidebar-rows.ts` that every view uses (docgen's
  `byLevelThenName` ranks by it too, for the generated sidebar and the overview pages' type lists): a service's,
  module's or package's `Constructs`, Framework `Core`'s `Constructs`, and Related's rows under a service, `Extended by`,
  `Used as props by` and `Used as property in`. While filtering, each ranked result group lists its rows in the same order, deprecated rows last (*superseded for the Services view — see [Services filter results structure](./2026-12-16-explorer-services-filter-results-structure.md): a Services result keeps the list's order; Framework and Packages results keep level order*);
  the match decides only which group comes first. A word that names a whole package keeps the view's order instead:
  its constructs in level order, then its types kind by kind, deprecated rows last. Lists with a meaning order keep it:
  Framework `Core`'s four groups, Related's `Same resource`, `Extends` and `Implements`, and Favorites.
- **Every group heading folds.** A part heading, a library heading of Framework (and `Related to <Name>`) and a package
  heading of Packages are one button each, with the fold rows' 16px caret at the left edge, `aria-expanded`, and its
  count inside its accessible name (`Types, 12 types`): after the name on a part heading, at the right edge on a
  package heading. A package heading stays an `<h2>` around its button; the `<h2>` is no longer focusable. A retry
  under any heading unfolds it for the session and moves focus to its button; the stored fold is left as it is, as
  Locate leaves it, so the heading is folded again on reload. Headings start open. A fold is remembered in the service style's store under the heading's fold key
  (`headingFoldKey`, the heading's key plus a suffix), held while the heading is folded, so the heading's own key stays
  free for the ancestors the current page opens. `Related to <Name>` has the key `related:view`, so its fold holds on
  every page. Locate current page unfolds the headings around the page's row for the session, leaving the stored fold as
  it is. A package heading folded while pinned scrolls back under the header. While filtering, a heading fold lasts for
  the filter session, as a fold row's does. A part or package heading's vertical padding is on its button, so the whole
  28px or 32px row folds. Below 960px a heading button is a 44px touch target, as every control in the drawer is. *Superseded — see
  [phone tap height](./2026-12-14-phone-tap-height.md): below 960px a heading button is a 32px row.*
- **`Others` becomes four groups.** Wherever a list shows the generated `Others` kind group, the Explorer lists it as
  `Enums`, `Structs` (structs and CloudFormation property types), `Interfaces` and `Classes`, in that order after
  `Mixins`, `Facades`, `Traits` and `Events`. A `Type index` row goes to the last of these groups that has rows. The
  split is in the client (`splitOthers`); the generated tree and the preview-off sidebar keep `Others`. Helper types
  stay as they were: enums, structs and interfaces are helpers.
- **Packages: `Core`.** The `aws-cdk-lib` heading holds `Overview` and `Modules`; the first module row is `Core`, in
  the module row style, holding the root module's `Constructs` and `Types` and counting as the module does. The
  loading line under the heading still fetches the root module's chunk once it is in view, as in the Packages view,
  so the Overview row loads as before.
  While filtering, the root module's rows stay directly under the heading.
- **Framework: `Core` in `Modules`.** `Core` is the first row of the `Modules` part, and the part counts it.
- **`constructs.IMixin` is an interface.** `buildMixinIndex` skips the marker interfaces, so the page badge, the
  symbol index and the lists read `Interface`. Mixin classes and their implementors are unchanged.
- **Untagged rows in Framework `Core`'s groups** start at the row's own left edge, as in a kind group; rows without a
  tag in a `Constructs` part keep the tag's 28px.

## Consequences

- Stored folds keyed by the old paths (`aws-cdk-lib` › `Types` › `Others`, `AWS CDK Library` › `Core`) no longer match
  a group. They are pruned on a load whose start-up has the owning root chunk (`aws-cdk-lib`); until then the
  unloaded-section and own-rows rules keep them, as they keep any key under an unloaded section.
- On `constructs.IMixin`, `Shims.asMixin` moves from the `returned-by` row to `obtainable-from`, as on any interface
  page, so a link to `#returned-by` there lands at the top of the page.
- With default filter settings, `constructs.IMixin` no longer appears in the Framework and Packages lists: as an
  interface it is a helper type, so it shows only with Show helper types on, or as the current page's row.
- Status lines under a library or package heading start 20px in (its 4px padding and the 16px caret), under the
  heading's text.
- Tests: `test/api-sidebar.test.ts`, `test/framework-view.test.ts`, `test/packages-view.test.ts`,
  `test/related-view.test.ts` and `test/api-layout.test.ts` cover the order, the groups and the Core rows;
  `test/e2e/explorer-heading-fold.spec.ts` covers the heading folds.
