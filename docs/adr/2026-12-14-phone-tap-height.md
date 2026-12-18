# Phone Tap Height

## Status

Accepted. Superseded in part by [site Settings panel](./2026-12-18-site-settings-panel.md) for the phone menu's picker and language rows.

## Context

Below 960px most controls were 44px high or more, from the WCAG 2.5.5 target size (enhanced) guideline: Explorer rows
44px, the "On this page" bar 68px, the top bar 64px, the Focus mode strip 40px and menu rows 48px. The two bars above
the content took 132px. A row is a full-width target that touches the next row, so its height is the whole touch area,
and 44px is more than it needs.

## Decision

- **The standard tap height below 960px is 32px** for the Explorer's rows and fold headings, the view name row and the
  filter field (with the Explorer preview on), the filter settings button, the "On this page" buttons, the Focus mode
  strip and switch, breadcrumb links, the version badge and the menu pickers. The top bar is 52px, the "On this page"
  bar 49px, and menu link and language rows 40px.
  *Superseded for the menu — see [site Settings panel](./2026-12-18-site-settings-panel.md): the menu holds no pickers or language rows, and the Settings sheet's segments are 44px. Below 768px the version badge stays 32px with a 44px hit area.*
- **The sidebar keeps 44px rows with the Explorer preview off**: the standard belongs to the Explorer.
- **The Explorer rail keeps its 44px touch areas**, as do the Copy Markdown buttons, the star and the close button,
  which reach 44px with an overlay outside the painted box. The filter settings button's overlay reaches 44px on its
  left, right and top; below it, "Locate current page" keeps its own box and takes the taps where the two overlap. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): with the preview on there is no Locate row under the filter box, so nothing sits below the button's overlay.*
- **The minimum the repository's gate checks stays 24px**, the WCAG 2.5.8 minimum. Every target meets it.
- Sizes from 960px up do not change.

## Consequences

- This record amends the 44px phone sizes in [navbar, footer and layout](./2026-10-15-navbar-footer-and-layout.md),
  [brand theme and icons](./2026-10-15-brand-theme-and-icons.md),
  [Explorer one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md),
  [layout density](./2026-10-23-layout-density.md), [Services view](./2026-11-28-explorer-services-view.md),
  [Framework view](./2026-11-30-explorer-framework-view.md), [focus mode](./2026-12-08-focus-mode.md),
  [drawer follows the page offset](./2026-12-11-drawer-follows-page-offset.md),
  [sticky group heading](./2026-10-28-sidebar-sticky-group-heading.md) (its scroll padding) and
  [Explorer list order and groups](./2026-12-11-explorer-list-order-and-groups.md); each carries a note pointing here.
- The 44px floor no longer applies to the Explorer's rows, the bars and links below 960px. Comments that cite WCAG 2.5.5
  for these controls cite 2.5.8 and the 32px standard.
- The Explorer shows five more whole rows at 375 x 760px, and the bars above the content take 101px.
- New phone controls take 32px as their height. A control that sits apart from its neighbors, such as a button, gets a
  44px touch area from an overlay if it is smaller.
