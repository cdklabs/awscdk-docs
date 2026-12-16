# Explorer Services Lists Resources And Constructs In Separate Parts

## Status

Accepted

Supersedes the `Constructs` part, `Counts and names` and `One resource` bullets of
[Explorer Services Groups Constructs And Types By Resource](./2026-12-14-explorer-services-by-resource.md) where they
put fold rows and plain construct rows in one part. Its fold contents, names, order inside a fold, pinning and open
state stand.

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
- **One resource.** A service with no fold rows (one resource, listed without a fold row) has a single `Constructs`
  part. A service with only fold rows (`SQS`) has only `Resources`.
- **Open state and keys.** The current page opens the part that holds it. The reader's folds are remembered under keys
  that nest a fold under `Resources` (`S3` › `Resources` › `Bucket` › `Mixins`), so a fold remembered under
  `Constructs` is no longer matched and is pruned with other dead keys once the service is loaded.
- **Filter settings.** A part counts the rows it still shows. A fold counts as one row of `Resources`, whatever its own
  count reads.
- **Unchanged.** The count on a service row stays the number of constructs of the service, those inside folds included,
  and a fold's own count reads `Bucket, 3 constructs`.

## Consequences

- The part counts say what they count, and a construct that backs no resource no longer reads as the child of a fold.
- A plain row no longer needs the extra indent beside folds, so the stylesheet rule for it goes.
- The count of a closed service row is the sum of the constructs of both parts, not the count of one part.
