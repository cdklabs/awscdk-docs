# Explorer Services Groups Constructs And Types By Resource

## Status

Accepted

*Superseded in part — see [Resources and Constructs parts](./2026-12-16-explorer-services-resources-and-constructs-parts.md)*

Supersedes the `Constructs` and `Types` bullets of the [Services view](./2026-11-28-explorer-services-view.md) (a flat
list of constructs, and kind groups merged across resources). The [list order and groups](./2026-12-11-explorer-list-order-and-groups.md)
rules for level order, folding headings and the `Enums`, `Structs`, `Interfaces` and `Classes` kind groups stand.

## Context

A reader looks for a construct by its AWS resource: the S3 bucket, with its L2 `Bucket`, its L1 `CfnBucket` and the
types that belong to it (`CfnBucketPropsMixin`, `BucketVersioning`, `BucketProps`, `IBucket`). The Services view listed
an open service's constructs flat and all its types in one `Types` part, so `Bucket` and `CfnBucket` sat rows apart
and `CfnBucketPropsMixin` sat in a `Types` part of dozens of types, far from `Bucket`. In a large service such as
`ECS` the flat list interleaved L3, L2, L1 and untagged rows.

The generated sidebar groups a service's types by resource too, but its groups do not fit as they are: a construct
with no CloudFormation resource type is grouped by its name stem, so `BucketBase`, `Asset` and every ECS L3 pattern
head a group of their own, and a group keyed by resource type is headed by an L2's name (`Ec2Service` for
`AWS::ECS::Service`).

## Decision

- **Folds for CloudFormation resources.** *Superseded — see [Resources and Constructs parts](./2026-12-16-explorer-services-resources-and-constructs-parts.md): fold rows sit in a `Resources` part and the other constructs in `Constructs`.* In an open service, the `Constructs` part lists a fold row for each
  CloudFormation resource type that an L1 `Cfn*` class of the service represents, and a plain construct row for every
  other construct. The fold's name is the type's name: `Bucket` for `AWS::S3::Bucket`, `Service` for
  `AWS::ECS::Service`. When two resources of the service end in the same name, each fold is named by its type without
  the `AWS::` prefix (`KinesisAnalytics::Application`, `KinesisAnalyticsV2::Application`), so each has its own key.
- **What a construct represents.** Docgen writes `resource` on a construct leaf of the chunks: the resource type of an
  L1 or an L2 (the one the type page's CloudFormation row shows), or, for an abstract base class with none, the one
  resource every concrete construct subclass represents (`representedResource` in `src/docgen/subclasses.ts`:
  `BucketBase` represents `AWS::S3::Bucket`; `BaseService` represents `AWS::ECS::Service`). An L3 represents nothing.
  The generated tree does not group by it, so the preview-off sidebar is unchanged. A construct whose resource no L1 of
  the service represents is a plain row.
- **Inside a fold.** First the constructs that represent the resource in level order (L3, L2, L1, then rows without a
  level, A to Z in each), then its types as closed kind groups in the order the `Types` part uses. The types come from
  the generated tree's groups: the types of a group whose construct joined a fold join that fold. When a group's
  constructs joined several folds (docgen merges `CfnApplication` and `CfnApplicationV2` into one `Application`
  group), each type follows the construct whose name is its longest prefix, and a type no name prefixes stays in
  `Types`. A kind group the fold
  has no rows for is not listed, and the filter settings apply to a fold's kind groups as they do to the `Types` part.
- **Types outside the folds.** The types of a group of plain rows and those of the generated `General` group (event
  types and shared helper types) stay in the service's `Types` part, in the same kind groups. The part counts these
  types only. A construct docgen routes to `General` is a plain row, or joins the fold of the resource it represents.
- **Order inside `Constructs`.** *Superseded — see [Resources and Constructs parts](./2026-12-16-explorer-services-resources-and-constructs-parts.md): folds are ordered in `Resources`, apart from the plain rows.* Folds and rows together by level: L3, L2, L1, then no level, a fold ranking by its best
  construct, A to Z inside each level with folds and rows mixed by name.
- **Counts and names.** *Superseded — see [Resources and Constructs parts](./2026-12-16-explorer-services-resources-and-constructs-parts.md): `Resources` counts its folds and `Constructs` its plain rows.* A fold counts its constructs and reads `Bucket, 3 constructs`. A resource with one construct is
  a fold too. The `Constructs` part still counts every construct of the service, so it equals the count on the closed
  service row. Under the filter settings a fold counts the construct rows it still shows and goes only when no row at
  all is left. A fold whose constructs are all hidden but that still holds types counts its type rows instead, so with
  the constructs setting hiding L1s an L1-only resource reads `QueueInlinePolicy, 1 type` over its kind groups; the
  `Constructs` part does not add those types to its count.
- **Pinning.** A fold's heading pins under the header while its rows scroll, as a resource group does in the
  preview-off tree, and covers the service row while it is pinned.
- **Open state.** *Superseded — see [Resources and Constructs parts](./2026-12-16-explorer-services-resources-and-constructs-parts.md): folds are remembered under `Resources`.* Folds start closed. Ancestors of the current page open as for any group: the fold that holds the page,
  and inside it the kind group that holds a type page. The reader's folds are remembered with the other fold rows,
  under keys that nest the fold under the part (`S3` › `Constructs` › `Bucket` › `Mixins`).
- **One resource.** A service whose generated tree has no resource groups lists its constructs directly, as before, and
  its `Types` part holds all its types.
- **Unchanged.** `Overview`, `Modules`, the counts on service rows, the filter settings' options and defaults, and the
  filter with its flat result lists (*superseded — see [Services filter results structure](./2026-12-16-explorer-services-filter-results-structure.md):
  Services results keep the list's parts, fold rows and kind groups*). The Framework view's module and constructs library lists stay flat.
- **Type rows in a fold** start at the row's own left edge, as in the `Types` part; construct rows keep the level tag's
  28px. A plain row stays at the part's depth, so it draws no nesting guide of a fold, and its tag or name starts one
  indent in, where the constructs inside a fold start. *Superseded — see [Resources and Constructs parts](./2026-12-16-explorer-services-resources-and-constructs-parts.md): a plain row has no extra indent.*

## Consequences

- Each construct leaf that represents a resource carries one more field in its chunk, the resource type string,
  which readers with the preview off download too. Measured on a full `npx projen docs:generate` of `aws-cdk-lib`
  2.279.0 and its alpha packages at commit `2c2f59e` (docgen output unchanged since): the 330 chunks, each as
  `JSON.stringify` with and without `resource` and gzipped at Node's default level, grow from 6,787,275 to 6,895,277
  bytes raw (1.6%) and from 490,048 to 505,463 bytes gzipped (3.1%); the largest chunk (`quicksight`) grows from
  30,203 to 30,399 bytes gzipped (0.6%). `test/api-layout.test.ts` bounds the gzipped growth at 5% on its own build.
- Stored folds keyed `S3` › `Types` › `<kind>` for a kind the `Types` part no longer has, once its types move into
  folds, no longer match a group and are pruned with other dead keys once the service is loaded.
- An abstract base joins a fold only when all its concrete construct subclasses represent the same resource; a base
  shared by two resources stays a plain row.
- Two nested types that share a short label are qualified only when they sit in one kind group, which is now one fold's
  group or the `Types` part.
