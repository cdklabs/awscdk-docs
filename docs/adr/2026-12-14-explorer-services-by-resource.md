# Explorer Services: Constructs Grouped by Resource

## Status

Accepted

## Context

A reader looks for a construct by its AWS resource: the S3 bucket, with its L2 `Bucket` and its L1 `CfnBucket` side by side. The preview-off sidebar groups every service that way. The [Services view](./2026-11-28-explorer-services-view.md) listed an open service's constructs as one flat list in the order of the generated tree, so `Bucket` and `CfnBucket` sat several rows apart, and in a large service such as `ECS` the L3, L2, L1 and untagged rows were interleaved.

## Decision

In an open service of the Services view, the `Constructs` part lists one closed fold row per resource instead of the flat list. `serviceViewItems` takes the grouping the generated chunk already carries (a group of the service that holds construct rows; `General` holds none) and the Services view asks for it; the Framework and Packages views keep their flat lists.

- **Fold row.** The existing fold row of the lists: caret, name in 14px semibold, count at the right edge. The count is the resource's construct rows, and the accessible name reads `Bucket, 2 constructs`. A resource with one construct is a fold row too, so every resource reads the same.
- **Inside a fold row** the constructs are listed L3, L2, L1, then rows without a level, A to Z in each, with the rows' existing style.
- **Order of the fold rows.** By the best level among the resource's constructs (a resource holding an L3 first, then L2, then L1, then none), A to Z inside each.
- **Open state.** Closed, except the resource that holds the current page, which the existing reveal of the current page opens. A fold made by the reader is stored with the other folds, under the key of the part and the resource name.
- **One resource.** A service whose chunk has fewer than two resource groups lists its constructs directly, as the preview-off tree does.
- **Counts.** The count of the `Constructs` part and of the closed service row stays the number of constructs of the service. The filter settings drop a fold row whose constructs they all hide and recount the others, so a fold row's count is the rows it shows. The filter's own flat result lists are unchanged.
- **Types.** Related types stay in the service's `Types` part, which belongs to the service and not to a resource.

## Consequences

- The service row no longer carries the accent of the nesting guide for the current page when the page is a construct: the fold row of its resource does, as the innermost group.
- A reader who wants every construct of a large service opens its fold rows one by one. The flat list remains available through the filter.
- The fold row's key adds the resource name below the part (`S3` › `Constructs` › `Bucket`), so stored folds of the earlier flat list are not affected.
