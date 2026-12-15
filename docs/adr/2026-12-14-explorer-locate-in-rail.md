# Explorer Preview: Locate Current Page Is A Rail Button

## Status

Accepted. Supersedes the place of the Locate current page control in the Explorer (and the Services and Framework view ADRs' statement
that it has no tooltip): the text row in the status area
under the filter box, and the rule in [collapse the list column](./2026-12-05-explorer-collapse-list-column.md) that
Locate is not shown while the list column is collapsed. Supersedes the heights the rail needs in
[close button in the rail](./2026-12-11-explorer-close-in-rail.md) (302px, 294px below 400px of viewport height),
[Related view](./2026-12-08-explorer-related-view.md), [rail order](./2026-12-07-explorer-rail-order.md) (heights, the lower
divider's place and Tab order) and
in [icons-only rail](./2026-12-07-explorer-icons-only-rail.md) and
[one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md) (its Names bullet's tooltip rule too),
[phone tap height](./2026-12-14-phone-tap-height.md) (the Locate row under the Filter settings button), and, for this button,
the icons-only rail's rules that the drawer shows no tooltip (its "Not below 960px", "Not announced, not on a tap" and
"Rejected" bullets). What Locate does to the
list (reveal, unfold, flash,
focus, the switch to Packages and its note) is unchanged. The note's place and lifetime change (see "The note").

## Context

The Locate current page row shared the status area under the filter box with the `Enter opens ...` hint. While the
filter had two or more characters the line was too narrow for both, so the row was withheld: a filtered list had no
Locate. The page's own row is often not among the filtered results, which is when a reader most wants to find it.
With the list column collapsed to the rail there was no Locate either.

## Decision

- **A rail button.** With the Explorer preview on, Locate current page is a 40px button in the rail's bottom group,
  above the collapse toggle and under the same separator. Below 960px it sits above Close Explorer, which stays the
  group's last button. Its glyph is the Lucide `locate` icon (the existing `glyph-locate` mask) at 20px, stroke 2 in
  the 24px viewBox like every rail glyph. It takes the quieter ink of the toggle and Close Explorer, since it is
  not a view and has no selected state.
- **Name and tooltip.** Its accessible name is `Locate current page`, from the clipped label the other rail
  buttons use. It has the rail's `popover="hint"` tooltip with the same text. Nothing else names the button in the
  drawer, so, like Close Explorer, it shows its tooltip there too.
- **Pressing it.** A filter is emptied first, so the page's row can be in the list, and a list column collapsed to
  the rail is expanded, as a press on a view does. After one render the press asks the sidebar to locate, which
  reveals and flashes the row as before. The sidebar's view of the filter is blank at once and the filter input
  follows, so the located row is not a result of a stale query.
- **Shown while filtering and collapsed.** The button is in the rail with or without a filter and with the list
  column collapsed. The Related view lists the types around the page and not the page, and the Favorites view hides the filter and the
  list, so neither has a row to locate and the button is not drawn in them, as the row was not.
- **The text row.** With the preview on the row under the filter box is not drawn. The preview-off sidebar has no
  rail, so it keeps the row as it was.
- **The note.** The visually hidden live line that says `Shown in Packages` after a switch moves into the rail
  with the button. It stays mounted while a filter is active, so a note left by a switch persists until the next
  navigation, press or view change, or until the rail goes away (the preview is turned off), as it does without a
  filter.
- **Rail height.** The bottom group has one more 40px button and an 8px gap. The rail needs 350px, and 342px below
  400px of viewport height (302px and 294px in Favorites and Related, which have no Locate; 354px without range media queries, 306px there). The desktop rail has the 64px nav bar above it and fits down to 414px of viewport height;
  the drawer's has none and fits down to 342px.

## Consequences

- A reader who filters can reach the current page's row in one press.
- The rail is 48px taller. Below the heights above it scrolls, as it did before.
- In the Services, Framework and Packages views the bottom group holds two buttons at every width; in Favorites and
  Related it holds one, as before. In those three views Tab runs from the last view to Locate, then to the collapse
  toggle (from 960px) or Close Explorer (below it), then the filter.
- A reader with the preview off still has the row, and still loses it while filtering.

## Alternatives considered

- **Fit the row beside the hint.** The line is 288px wide; the hint's best match name is cut short by the row, and a
  longer name would lose to it.
- **Keep the row and add the button.** Two controls with one name in the same sidebar.
- **Keep the filter while locating.** The page's row is often not in the results, so the press would do nothing.
