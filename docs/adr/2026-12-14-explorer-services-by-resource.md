# Explorer Services Groups Constructs And Types By Resource

## Status

Accepted

Supersedes the `Constructs` and `Types` bullets of the [Services view](./2026-11-28-explorer-services-view.md) (a flat
list of constructs, and kind groups merged across resources). The [list order and groups](./2026-12-11-explorer-list-order-and-groups.md)
rules for level order, folding headings and the `Enums`, `Structs`, `Interfaces` and `Classes` kind groups stand.

## Context

A reader looks for a construct by its AWS resource: the S3 bucket, with its L2 `Bucket`, its L1 `CfnBucket` and the
types that belong to it (`CfnBucketPropsMixin`, `BucketVersioning`, `BucketProps`, `IBucket`). The sidebar with the
Explorer preview off groups every service that way. The Services view listed an open service's constructs flat and all
its types in one `Types` part, so `Bucket` and `CfnBucket` sat four rows apart and `CfnBucketPropsMixin` sat in a
`Types` part of dozens of types, far from `Bucket`. In a large service such as `ECS` the flat list interleaved L3, L2,
L1 and untagged rows.

## Decision

- **Resource folds.** In an open service with several resources, the `Constructs` part lists one fold row per resource
  instead of the flat list. The resource of a row is the grouping the generated sidebar already carries: the group it
  sits in under its service in the preview-off tree. The fold's name is that group's name (`Bucket` for
  `AWS::S3::Bucket`), which docgen keeps language-neutral. A fold is a generated resource group, which may be a
  name-stem group with no CloudFormation resource (`Asset`, `QueueBase`). A group with one construct is a fold row
  too, so every resource reads the same.
- **Inside a fold.** First the resource's constructs in level order (L3, L2, L1, then rows without a level, A to Z in
  each), then its types as closed kind groups in the order the `Types` part uses. A kind group the resource has no
  rows for is not listed, and the filter settings apply to a resource's kind groups as they do to the `Types` part.
- **Order of folds.** By the best level among the resource's constructs (a resource holding an L3 first, then L2, then
  L1, then none), A to Z inside each.
- **Counts and names.** A fold counts its constructs and reads `Bucket, 2 constructs`. The `Constructs` part still
  counts every construct of the service, so it equals the count on the closed service row. Under the filter settings a
  fold counts the construct rows it still shows and goes only when no row at all is left, so with the constructs
  setting hiding L1s an L1-only resource stays as `<name>, 0 constructs` over its type kind groups.
- **Pinning.** A fold's heading pins under the header while its rows scroll, as a resource group does in the
  preview-off tree, and covers the service row while it is pinned.
- **Open state.** Folds start closed. Ancestors of the current page open as for any group: the resource that holds the
  page, and inside it the kind group that holds a type page. The reader's folds are remembered with the other fold
  rows, under keys that nest the fold under the part (`S3` › `Constructs` › `Bucket` › `Mixins`).
- **Types of no resource.** The generated `General` group (event types and shared helper types) stays in the service's
  `Types` part, in the same kind groups, and the part counts only these types. The types of any other generated group sit in its fold. A construct that docgen routes to
  `General` (an event rule) has no resource, so it is a fold named `General` in `Constructs`, which keeps it in the
  list and in the count.
- **One resource.** A service whose generated tree has no resource groups lists its constructs directly, as before, and
  its `Types` part holds all its types.
- **Unchanged.** `Overview`, `Modules`, the counts on service rows, the filter settings' options and defaults, and the filter with its flat
  result lists. The fold is built in `serviceViewItems` from the generated groups; the generated tree and the
  preview-off sidebar are untouched.
- **Type rows in a fold** start at the row's own left edge, as in the `Types` part; only construct rows keep the
  level tag's 28px.

## Consequences

- Stored folds keyed `S3` › `Types` › `<kind>` for a kind the `Types` part no longer has, once its resource types move
  into folds, no longer match a group and are pruned with other dead keys once the service is loaded.
- A resource fold adds one row per generated resource group, plus a `General` fold when docgen routes a construct
  there, so a closed service list is longer than the flat one, in exchange for the types sitting next to their
  constructs.
- Two nested types that share a short label are qualified only when they sit in one kind group, which is now one
  resource's group or the `Types` part.
