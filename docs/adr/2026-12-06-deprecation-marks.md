# Deprecation Marks in the Outline, Tooltips and Type Lists

## Status

Accepted

Extends the outline entry shape of
[members in the type-page outline](./2026-10-22-outline-members.md) a third
time: the `extras` element that
[optional property marker](./2026-10-23-optional-prop-marker.md) introduced and
[method parameters in the outline](./2026-10-26-outline-method-parameters.md)
extended gains `deprecated`. Everything else in those records stands.

## Context

A deprecated member was marked only on its own row: the name struck and a
DEPRECATED label. A deprecated type was marked only on its own page, by the
header's stability chip. Every other place that lists them — the "On this page"
outline, the type hover tooltip and a module's type list — showed them like
any other, so a reader could pick a deprecated API without seeing the mark.

The outline already takes its display data from the row, through a data
attribute written from the jsii declaration (`data-optional`, `data-params`).
Parsing the rendered name for its strike class was rejected for the same reason
the parameter list did not parse the signature: it couples the outline to row
markup.

## Decision

- **`extras.deprecated` on a deprecated member's entry.** A member whose row is
  struck carries `{ deprecated: true }` in its outline extras; others carry no
  key. The flag rides the row as `data-deprecated="true"`, written by
  `memberRow` in `src/docgen/layout.ts` for property, construct-prop and method
  rows alike, and read by the collector in `src/docgen/outline-members.ts`
  beside `data-optional` and `data-params`.
- **The outline strikes the name in the link's own color.** The strike is a 1px
  `line-through` in `currentColor`, so the entry keeps the link's contrast at
  rest, on hover and when active. A hidden word "deprecated" follows the entry
  for assistive technology, inside an unselectable wrapper, so a copied name
  carries no mark. The hover title stays the bare name.
- **A deprecated type is marked where it is listed.** `TypeEntry.deprecated` is
  set from `typeStability()`, the value the page header chips. The type-summaries
  lookup carries `deprecated: true` for such a type; the hover tooltip strikes
  the name and adds a Deprecated chip. A module's type list strikes the name and
  adds a Deprecated chip after the kind chip. Both chips use the
  `--th-dep-bg`/`--th-dep-text` pair the page header uses, which keeps 7:1.
- **One color family for the strike.** The member-row strike moves from
  `--vp-c-divider` to `--th-dep-edge`, which clears the 3:1 a graphic needs on
  the page in both themes, so the row and the chips read as one mark.

## Consequences

- The e2e fixture's existing `region-info` service also supplies
  `region_info.FactName` (a deprecated member, `servicePrincipal`, on a type
  that is not deprecated) and the `region_info` README type list, which
  `test/e2e/deprecation-marks.spec.ts` uses; the fixture's service set is unchanged.
- Type pages index the same text as before. A module overview's type list now
  also indexes the word "Deprecated" after each deprecated type's kind chip, as
  it already indexes the kind chip.
