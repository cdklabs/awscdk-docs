# Explorer Services Lists Resources And Constructs In Separate Parts

## Status

Accepted

Amends the closed-count and open-service notes of the [Services view](./2026-11-28-explorer-services-view.md): the
closed count is the construct rows of both parts (*superseded — see [counts match the rows listed](./2026-12-16-explorer-services-counts-match-rows.md): a service
row counts its construct and type rows*), and an open service lists `Resources` before `Constructs`.
Supersedes the 'Folds for CloudFormation resources' bullet of
[Explorer Services Groups Constructs And Types By Resource](./2026-12-14-explorer-services-by-resource.md) where it
puts fold rows and plain construct rows in one `Constructs` part, its 'Order inside `Constructs`', 'Counts and names'
and 'Open state' (its keys) bullets, and the plain-row sentence of 'Type rows in a fold'. Its fold
contents, names, order inside a fold, pinning and folds starting closed stand.

## Context

The `Constructs` part of an open service held one fold row per CloudFormation resource and, after the last fold, a plain
row for each construct that backs no resource (`Asset`, `BucketDeployment` and `DeployTimeSubstitutedFile` in `S3`).
The fold rows are resources, not constructs, and the part's count was the number of constructs inside them (`S3`: 16),
not the number of rows under the heading (10). The plain rows sat at the indent of a fold's children, so they read as
the children of the last fold.

## Decision

- **Parts of a service**, in order: `Overview`, `Modules`, `Resources`, `Constructs`, `Types`. A part with no rows is
  not listed.
- **`Resources`** holds the fold rows. Its count is the number of fold rows (`S3`: 10) and its accessible name reads
  `Resources, 10 resources`. The fold rows, their order, their open state and their contents are unchanged.
- **`Constructs`** holds the constructs that no fold holds, in the order of the other construct lists (L3, L2, L1, rows
  without a level, A to Z in each), with the level tag and name alignment of every construct list. Its count is its
  number of rows (`S3`: 3) and its accessible name reads `Constructs, 3 constructs`.
- **One resource.** Unchanged, and a service with no fold rows (one resource, listed without a fold row) has a single `Constructs`
  part. A service with only fold rows (`SQS`) has only `Resources`.
- **Open state and keys.** The current page opens the part that holds it. The reader's folds are remembered under keys
  that nest a fold under `Resources` (`S3` › `Resources` › `Bucket` › `Mixins`), so a fold remembered under
  `Constructs` is no longer matched and is pruned with other dead keys once the service is loaded. A folded `Constructs` heading stays folded and now folds the
  plain construct rows; `Resources` starts open.
- **Filter settings.** A part counts the rows it still shows. A fold counts as one row of `Resources`, whatever its own
  count reads.
- **Unchanged.** Folds rank by their best construct's level (L3, L2, L1, no level), A to Z inside each. A resource with
  one construct is a fold too. Under the filter settings a fold counts the construct rows it still shows, or its type
  rows when only types are left (`QueueInlinePolicy, 1 type`), and goes only when no row is left. A service whose
  generated tree has no resource groups lists its constructs directly, and its `Types` part holds all its types. The
  count on a service row stays the number of constructs of the service, those inside folds included
  (*superseded — see [counts match the rows listed](./2026-12-16-explorer-services-counts-match-rows.md): a service row counts its construct and type rows*),
  and a fold's own count reads `Bucket, 3 constructs`.

## Consequences

- The part counts say what they count, and a construct that backs no resource no longer reads as the child of a fold.
- A plain row no longer needs the extra indent beside folds, so the stylesheet rule for it goes.
- The count of a closed service row is the sum of the constructs of both parts, not the count of one part.
  *Superseded — see [counts match the rows listed](./2026-12-16-explorer-services-counts-match-rows.md): it is the construct and type rows of every part.*
