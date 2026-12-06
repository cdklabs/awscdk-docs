# Explorer Preview: Collapse The List Column To The Rail

## Status

Accepted

## Context

With the Explorer preview on, the left side of every API page is the 72px rail of view buttons plus the 288px list column (filter row, Locate control and list) and its gutters, 392px in all ([rail ADR](./2026-11-26-explorer-preview-rail.md)). A reader who wants to focus on the documentation cannot get the list out of the way, and the content column is squeezed to 504px at a 1280px viewport.

## Decision

- **A toggle at the bottom of the rail.** The rail's last button, pinned to the bottom of the rail with a 48px by 1px separator above it, collapses the sidebar to the rail alone and expands it again. It looks like a view button (64px by 56px, a 20px Lucide icon over an 11px label) but is not a view: it has no selected state and no `aria-pressed`. The icon is `panel-left-close` and the label `Collapse` while the list is shown, `panel-left-open` and `Expand` while it is collapsed. The accessible name is `Collapse sidebar` or `Expand sidebar` and `aria-expanded` is `true` while the list is shown. It has no `title`: the visible label is the tooltip. Its ink is `--explorer-sub`, which is 8.76:1 on the light rail and 7.48:1 on the dark one. The separator is a border and not a background, so forced colors keep it.
- **The rail is the scroll box.** The toggle is the last item in the rail's own column (`margin-top: auto`), not a sticky layer, so on a short viewport it scrolls with the views and never covers one. From 400px of height up the rail needs 319px, so everything fits, the toggle sits on the bottom edge and the four views stay at y=72, 130, 188 and 246. Below 400px the buttons shrink to 46px and the rail needs 269px, which fits down to 333px of viewport height. Below that the rail scrolls as it does today and focusing the toggle scrolls it into view.
- **Collapsed layout, desktop only.** `html[data-explorer-preview="on"][data-explorer-collapsed="on"]` sets `visibility: hidden` on `.VPSidebar` and `visibility: visible` on the rail inside it. The sidebar keeps its box, so the list's scroll position survives, and the list column leaves the tab order and the accessibility tree. The page starts at the rail's right edge: `.VPContent.has-sidebar` pads left by the rail's left edge plus 72px and the footer by 24px more. *Superseded — see [rail at the window edge](./2026-12-06-explorer-rail-at-window-edge.md): the rail is at x=0, the page pads left by 72px and, from 1440px, right by 0, so it is centered in the space right of the rail.* The content column keeps its caps (688px, or 992px from 1920px), so at 1280, 1440, 1600 and 1920px it starts at x=204, 284, 364 and 372. There is no transition: the change is one jump of a full-page reflow, and motion would carry no information.
- **The top bar does not change.** The title lane stays 392px and `--vp-sidebar-width` stays 392px, so the language tabs, the search, the links, the version badge and the gear sit where they do with the list shown.
- **Pressing a view while collapsed expands.** A view button pressed while the list is collapsed expands it and selects that view, the selected one included. Focus stays on the pressed button. Pressing the selected view while the list is shown changes nothing, as before.
- **Persistence.** `localStorage` key `cdk-docs-explorer-collapsed`, `on` or `off`; anything else, or no key, means `off`. `explorer-preview.ts` holds the state next to the view key. With the preview on and the key `on`, `<html>` carries `data-explorer-collapsed="on"`. The head script in `config.mts` sets it in the same `try` block that sets `data-explorer-view`, before first paint, so a reload shows the collapsed layout from the first frame. The attribute is absent while the preview is off and the stored value is kept, so turning the preview back on restores it.
- **Phones.** Below 960px nothing changes: the sidebar is already a drawer behind the Views button. The toggle is `display: none` there, it is not a Tab stop of the drawer's rail (the Tab wrap in `ExplorerRail.vue` ends at the last view), and the stored value has no effect. Nothing is written there.
- **While collapsed** the filter, Filter settings, Locate current page, the sticky group headings and the list are not shown and take no focus. The filter text is kept and shows again on expand, and the list comes back at the scroll position it had. A pending Favorites Undo offer is withdrawn, along with its Ctrl/⌘Z shortcut, and the shortcut is also ignored from 960px up while the collapsed layout is in effect, because the toast is hidden with the list.
- **Pages without the API sidebar** (home, Skills, Versions) have no rail and no toggle and ignore the stored value.

## Consequences

- The head script grows by one `localStorage` read and one `setAttribute`, about 110 bytes on every page. The new read sits inside the preview-`on` branch, so a reader who never opted in runs none of it.
- The view values and the other attributes of the rail ADR are unchanged. A reader who never opens the preview sees nothing new.
- Out of scope: a larger zen mode that hides the top bar, the outline and the rail, a keyboard shortcut (the site has none for the sidebar), animating the width change, collapsing per view or per page, and collapsing automatically by viewport width.
