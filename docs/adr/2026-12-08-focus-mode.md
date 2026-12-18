# Focus Mode

## Status

Accepted. Superseded in part by [site Settings panel](./2026-12-18-site-settings-panel.md) for what the Settings panel holds.

## Context

On a long type page a reader who only wants to read still sees the top bar, the Explorer list, the outline and the footer. At 1280px with the list open the text column is 528px of 1280px. Collapsing the list to the rail ([collapse ADR](./2026-12-05-explorer-collapse-list-column.md)) leaves the top bar and the footer. Readers arrive from the AWS CDK Developer Guide, which has a "Focus mode" switch, so the same name and behavior are expected here.

## Decision

- **The switch.** A `button` with `role="switch"` and `aria-checked`, named by its visible label "Focus mode": a 24x16px track with a 12px thumb that moves 8px, 8px from a 14px label in the body text color. Off, the track is `--vp-c-text-2` and the thumb `--vp-c-bg`; on, the track is `--vp-c-brand-1`. A transparent `::before` makes the hit area 44px high and at least 44px wide. *Superseded below 960px — see [phone tap height](./2026-12-14-phone-tap-height.md): the hit area is the switch's 32px height.* The focus ring is the one of the Copy Markdown button.
- **Where it sits.** Every page with the page frame shows it: every page in the doc layout, which is every page except the homepage and the not-found page, decided by the page's layout and not by a frontmatter flag (see [shared page frame](./2026-12-08-shared-page-frame.md)). A page outside the doc layout (home, plain pages, not found) has no place for the switch, so reaching one turns focus mode off. From 1280px it is a 32px row at the top of the outline column, 8px above "On this page", inside the outline's left line and in line with its entries (the `aside-outline-before` slot). Below 1280px it is a 40px strip under the "On this page" bar, 24px from the content's left edge (the `doc-top` slot). *Superseded below 960px — see [phone tap height](./2026-12-14-phone-tap-height.md): the strip is 32px, pinned at y = 49 under the 49px "On this page" bar.* Below 960px it is pinned with that bar while focus mode is on, so the way out stays in view, unless the window is under 480px tall (a landscape phone, high zoom), where pinned bars would take too much of the height; with focus mode off it scrolls away, so readers who never use the feature get no second pinned bar, except while it holds keyboard focus, so turning focus mode off from it keeps the switch in view. From 960px it always scrolls away with the page, because pinned under the top bar and the "On this page" bar it would cover the top of every heading a link jumps to. It never shares a row with the page header, so the breadcrumb, title and chip row keep their size, and from 1280px their position.
- **What it does.** `html[data-focus-mode="on"]` hides `.VPNav` and the site footer and sets `--vp-nav-height` to 0, so the rail, the sidebar, the "On this page" bar and the outline move to the top of the window. The Explorer list collapses to the rail. The content column is at most 992px and running text (top-level prose and the member descriptions in property and method rows) at most 784px at every width. The column, a 48px gap and the outline are kept within 1344px, so at 1920px the outline stays beside the text at x=1400 instead of at the window's edge.
- **The Explorer in focus mode.** The rail works as it does today: a view or Expand opens the list and pushes the content, Collapse closes it. While focus mode is on, neither the collapsed state nor a picked view is stored, whether the view is picked from the rail, from the phone drawer, or by Locate current page, and turning focus mode off restores the list and its view to the state they had before. The collapse ADR's Persistence rule and the [Packages view ADR](./2026-12-03-explorer-packages-view.md)'s Locate rule carry the same exception. With the Explorer preview off there is no rail and no list to collapse; focus mode then hides only the top bar and the footer, and the tree sidebar stays.
- **Lifetime.** The state is in memory only: it stays on through in-site navigation and a reload turns it off. Focus mode itself writes nothing to storage and needs no pre-paint script.
- **Search.** No search control is added; Ctrl K, ⌘K and `/` work because the hidden top bar stays mounted.
- **The outline next to a hidden footer.** The outline caps its height at the footer's top edge; a footer with no box counts as off-screen, and the cap is measured again whenever focus mode changes, so the hidden footer never clips the outline.

## Consequences

- The collapse ADR's out-of-scope "zen mode that hides the top bar" is now this feature, with the rail and the outline kept.
- Below 1280px every page with the page frame is 40px taller at the top, with focus mode on or off.
  *Superseded below 960px — see [drawer follows the page offset](./2026-12-11-drawer-follows-page-offset.md): the
  strip's bottom margin is 16px there, so the page is 24px taller below 768px and 8px taller from 768px.*
  *Later: below 960px the strip is 32px, so the page is 16px taller below 768px and as tall as without it from
  768px; see [phone tap height](./2026-12-14-phone-tap-height.md).*
- In focus mode the search button, the Settings menu (site and code theme, density, navigation style, Explorer preview), the language toggle, the version badge and, below 768px, the menu screen are hidden with the top bar. *Superseded for the panel's contents — see [site Settings panel](./2026-12-18-site-settings-panel.md): the Settings panel holds Site theme, Code theme and Layout, and below 768px Language; the gear is in the bar at every width and is hidden with it.* Search stays available from the keyboard only (Ctrl K, ⌘K, `/`), and the other controls come back when focus mode is turned off.
- Out of scope: a text size slider, a keyboard shortcut, and any change to the rail, its buttons or its tooltips.
