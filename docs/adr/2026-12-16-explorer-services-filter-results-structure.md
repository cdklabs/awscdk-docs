# Explorer Services Filter Results Use The List's Structure

## Status

Accepted

Supersedes, for the Services view's filter results, the flat result lists of the
[Services view](./2026-11-28-explorer-services-view.md) and
[Services by resource](./2026-12-14-explorer-services-by-resource.md), the owner-qualified result names of the
[filter settings](./2026-12-04-explorer-filter-settings.md), the result order of
[list order and groups](./2026-12-11-explorer-list-order-and-groups.md), and the rule of
[search and filter](./2026-10-15-search-and-filter.md) and [sidebar navigation](./2026-10-15-sidebar-navigation.md)
that every surviving group starts open. Those ADRs kept one flat, open list of rows under each result service. The
Framework and Packages results stay flat.

## Context

While filtering, a service listed its matches in one flat list. The same service without a filter listed parts, resource
fold rows and kind groups, so the two looked like different lists. Types showed their owner-qualified name
(`CfnApp.AccessLogS3ConfigProperty`), which wraps in the 320px column, where the list shows the short name under its
resource, and every row had 28px of extra left margin.

## Decision

- **Groups, ranking and settings are unchanged.** The groups are services, ranked as before; the word that matches is
  underlined where the shown name holds it (see Names); the filter settings decide which rows show; a service whose
  own name is matched lists all its rows.
- **Parts follow the list.** The parts are those of the
  [Resources and Constructs parts](./2026-12-16-explorer-services-resources-and-constructs-parts.md) ADR. While
  filtering, a part counts and names its matching rows (`Resources, 3 matches`), not its fold rows.
- **Rows are the list's rows.** The result ranks the rows of the unfiltered list (`servicesViewTree`), and each service
  keeps the list's parts (`Resources`, `Constructs`, `Types`), resource fold rows and kind groups around the rows that
  match, in the list's order, with the list's names and tags. A part, fold row or kind group with no match is left
  out; `Overview` and `Modules` hold no match.
- **Open state.** A fold row or kind group holding 12 or fewer matching rows starts open; one holding more starts
  closed, counting every matching row under it, types included. One that holds the current page starts open, so the
  reader's place stays listed, and stays open for the filter session when the reader moves to a page outside it, so
  the rows do not move under the click. The reader can open and close any of them for the filter session.
- **Counts.** A service, part, fold row and kind group count the matching rows under it, at any depth. A service, part
  and fold row read as matches to assistive technology; a kind group reads as types, since every row in it is a type.
- **Names.** A row shows the list's name, the short name of a type inside its resource. A word that matches only the
  owner (`bucket` for `CfnBucket.CorsRuleProperty`) keeps the row, with nothing underlined in the short name, so a
  result row shows the same name as in the list and an owner-only match adds no owner prefix.
- **Marks.** Kind group names are not underlined: the filter matches rows, not kind groups.
- **Margin.** The extra left margin of the filtered list applies to every filtered list view but Services (Framework,
  Packages and Related), whose result rows start where they start in the list.

## Consequences

- A fold's open state while filtering depends on how many rows it holds and whether it holds the current page, so the
  same fold can start open for one filter text and closed for another. A fold the reader opened or closed keeps that
  state for the filter session whatever the text.
- The ranked list builds the structured service tree instead of the flat one when a chunk lands.
