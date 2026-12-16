# Explorer Preview: The Related View

## Status

Accepted. Extends the order of the rail's views in [rail order](./2026-12-07-explorer-rail-order.md) with a
fifth view, and supersedes the heights and positions the rail needs there and in the records that one names. *The drawer rail's heights are superseded — see
[one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer shows the 48px desktop rail, which needs
245px, and 237px below 400px of viewport height.* *Superseded again — see
[close button in the rail](./2026-12-11-explorer-close-in-rail.md): with Close Explorer the drawer's rail needs
302px, and 294px below 400px of height.*

## Context

A type page does not tell a reader which other types go with it. On `Queue` the L1 is linked in the facts box
and the props struct sits in its own section, but nothing leads to `IQueue`, and nothing leads from the L1,
the props or the interface back to `Queue`. The types of other services that work with a queue
(`SqsEventSource`, `SqsSubscription`) take an `IQueue`, so they appear only on the `IQueue` page, in a row that
shows two names and folds the rest. The parents and interfaces are in the hierarchy box, which is a good place
to read them and a poor list to keep beside the page.

## Decision

The Explorer rail gets a **Related** view after Packages. It lists the types related to the page a reader is
on, in three groups, with the rows, fold rows, counts, level badges, tags, filter and filter settings the
Services, Framework and Packages views use. Only the grouping is new. The hierarchy box does not change.

- **The button.** `EXPLORER_VIEWS` gets `related`, with the label `Related` and the Lucide `waypoints` glyph.
  It is always enabled and shows no badge. The head script in `config.mts` accepts the stored value.
- **Heading.** On a class, interface or struct page the view starts with `Related to <Name>` over the
  namespace (`aws-cdk-lib.aws_sqs`), drawn like a library heading of the Framework view.
- **Same resource.** The class the page's resource is named after, its L1, its props struct and its
  interface, in that order, without the page's own type. `Queue`, `CfnQueue`, `IQueue` and `QueueProps` all
  name `Queue`, and so does `CfnQueueProps`, which follows its class. `Cfn<Name>` names `<Name>` only as an L1
  of it, when both name one CloudFormation resource type, `<Name>` through the resource it wraps or by
  carrying the type itself: `CfnResource` is no L1 of `Resource`, so it is its
  own, and `CfnResourceProps` names `CfnResource`. A class with no such sibling is its own, and its props and
  interface name it; an interface or struct with no class has no group. The L1
  comes from the same lookup as the page's facts box, except on an L1's own page and its props page, which keep
  that L1: `aws_eks_v2` has its own L1s of resource types whose first L1 is in `aws_eks`, and the lookup finds
  only the first. The props struct is the first initializer parameter
  whose type is a struct, and the interface is `I<Name>` in the same namespace. (*Superseded — see
  [Related view first group names the relation](./2026-12-16-related-first-group-names-relation.md): the group is
  `Same resource` only on a resource page.*)
- **Works with other services.** Every type that has a member which takes the page's type as a parameter,
  returns it or hands it out as a static: the data behind the `used as argument in`, `returned by` and
  `obtainable from` rows. A class also counts the uses of its `I<Name>` interface. Owners in the page's own
  service are left out. The rest are grouped by the label of the sidebar section that holds them, a service
  name or a Framework section's name, A to Z, with the types A to Z under each. A Framework module the sidebar
  nests under a library (`aws-cdk-lib.pipelines` under `aws-cdk-lib`) is a section of its own, so its types are
  not counted as the library's core. Two types with one name under one sub-heading carry their namespace after
  the name, with a space between the two. (*Superseded — see
  [Explorer list order and groups](./2026-12-11-explorer-list-order-and-groups.md): the types under a
  service read in level order.*)
- **Type hierarchy**, always last: `Extends` (a class's base classes, nearest first; the interfaces an
  interface or struct extends), `Implements` (every interface a class implements, as the hierarchy box lists
  them), `Extended by` (a class's direct subclasses, A to Z; a name that repeats carries its namespace, as
  under a service) and `Used as props by` (the classes whose initializer takes a struct). A deeper subclass is
  a row of its own base, not of every ancestor. (*Superseded — see
  [Explorer list order and groups](./2026-12-11-explorer-list-order-and-groups.md): `Extended by` and
  `Used as props by` read in level order.*) Last comes `Used as property in`: every class, interface or struct,
  of any service, with a property whose type names the page's type, bare, as the element of a list or map, or
  as a member of a union, in level order like `Used as props by`. A class counts only the properties of its own type, not those of its `I<Name>` interface, so `Bucket` does not list the holders of an `IBucket`; the interface's page lists them. A name that repeats carries its namespace, as under a service. A property is counted where it is declared: a redeclaration counts only for the
  types a narrowed type adds, a static is never a redeclaration, and a protected property does not count. An owner already listed under a service in `Works with other services` because a static property gives the type is not listed again. `IResolvable` (`UNTRACKED_PROPERTY_TYPE` in `src/docgen/symbols.ts`) lists none: an L1 property
  accepts it beside its value almost everywhere. An L1, its props and the property types declared in it do not
  list each other, since they mostly name each other and the L1's page already leads to them; an L1 type of
  another resource still counts. The rows are of the property's owner, so an L1 owner carries its level badge
  and the Constructs setting hides it like any L1 row. A class with more than 500 direct subclasses
  (`EXTENDED_BY_LIMIT` in `src/docgen/related.ts`) gets their count instead of their rows: its `Extended by`
  sub-heading carries the count and holds one line, `Too many to list (<count> subclasses)`, drawn like a row
  but no link, which a filter text leaves out. Docgen counts them by filter fact (`rowFact`), so the count is
  of the subclasses the filter settings keep, the rest count as hidden, and a sub-heading whose count the
  settings bring to zero is left out. For the open rule under Fold rows the line counts as one row. The few classes above the limit (`Mixin`, `CfnResource`)
  have thousands of subclasses each, and their rows would make the file that holds them, and every view that
  fetches it, many times bigger. `Used as property in` has the same limit and line, which counts `types` (`CfnTag`, whose
  property every taggable L1 type has, is above it). The implementers (`implemented by`) are not in the view;
  they stay in the hierarchy box. (*Superseded — see
  [Related view first group names the relation](./2026-12-16-related-first-group-names-relation.md): on an interface
  page that is no resource page, the class of the same name that implements it is listed under `Implemented by`.*)
- **Rows.** A row carries what the generated sidebar says about the type: its level badge, its Preview or
  Deprecated tag, and whether an L2 covers an L1. Docgen reads these off the sidebar tree it has just built,
  so the view and the Services view cannot disagree. No list is cut, except `Extended by` and `Used as
  property in` above their limit, which show the count instead.
- **Fold rows.** Each group and sub-heading is a fold row with its count of type rows. Groups start open. A
  group's sub-headings start open while the group holds at most 12 rows and closed above that, counted on
  the rows the filter settings keep. A reader's own toggles are stored in the store the other list views use
  (`cdk-docs:sidebar-expanded:v1`), under keys that name the group and not the page: `related:same`,
  `related:works`, `related:hier` and `related:<group>:<sub-heading>` (`related:works:Lambda`) (*superseded — see
  [Explorer list order and groups](./2026-12-11-explorer-list-order-and-groups.md): the `Related to <Name>` heading
  folds under `related:view`*; see also
  [Related view first group names the relation](./2026-12-16-related-first-group-names-relation.md): the first group
  also folds under `related:parameter` and `related:implementedby`). A folded
  Lambda stays folded on every page. The store's pruning keeps these keys, since no tree lists them.
- **Filter.** The shared filter box filters the view in place. A row matches when its name holds every word
  of the text; a service sub-heading whose name holds every word keeps all its rows; the fixed names are not
  searched. Counts become match counts, groups with a match show open, and a fold made while filtering is not
  stored. The filter reads the view's own file and fetches no sidebar chunk. The view is not ranked: Enter
  opens the first match in view order. Locate current page is not shown, since the page is not a row of its
  own list.
- **Filter settings.** Constructs, Show deprecated and Show experimental apply as in the other views. Show
  helper types does not: these rows carry no helper mark, and its row is not in the menu while the view is
  open. A changed Show helper types is not counted on the settings button or in the menu there, so the count
  matches the rows the menu marks. Hidden rows are not counted.
- **Nothing to show.** A type with no related row shows the heading and `Nothing related to <Name>.`. A page
  that is not a class, interface or struct shows `Open a type to see what's related.` and no heading. When
  the filter settings hide every row the view shows the heading, a `N hidden by settings` button that opens
  the menu and, 12px after it, `Show all`, which switches on the settings that hide those rows
  (`showAllSettings`).
  Each is a status line, styled like `No matching entries`.
- **Following a row.** From 960px the view stays open and shows the new page's relations. Below 960px the
  drawer closes, as for the other views.
- **Data.** Docgen spreads the pages over 1,024 files under `api-sidebar/related` (`RELATED_FILES` in
  `src/related-rows.ts`), each keyed by page id. A page's file is named by a hash of its page id
  (`relatedFileOf`, a 32-bit string hash, `417.json`), so docgen and the view find it from the id alone, and a reader
  opening the view on one page fetches the rows of a few dozen pages instead of a whole module's: a module's
  file grows with its most used types (`Duration`, `IRole`), which every page of that module would pay for.
  The view fetches a file only while the view is open, once per file: a page change or a view switch while the
  file is on its way waits for that fetch, and a failed one is asked for again. A page outside the modules the
  sidebar skeleton lists asks for no file. A file that holds no class, interface or struct page is not
  written, and a missing file means no entries. The files are not content-hashed: a hashed name would need a
  list of names in something every reader loads.
- **Versioned per build.** The hosting serves `.json` with a one-day `max-age`, so a fixed address would keep
  answering with the copy cached before a deploy. The view asks for `<n>.json?v=<build id>`, with the
  id that versions `hashmap.json` in the [hashmap cache buster](./2026-10-19-hashmap-cache-buster.md):
  `DOCS_BUILD_ID` when set, otherwise the checked-out commit. The config resolves it once and hands it to the
  theme as `themeConfig.buildId`. A query needs no list of names, so the files keep their fixed names. A build
  with no id asks for the bare name.
- **While the file loads, or does not.** The view shows `Loading…`, and after a failed fetch `Could not load
  this list.` with a `Try again` button. These, the lines under Nothing to show and the hidden-rows button are
  one status line that stays in the page and changes its words, so each change is announced. Try again puts
  focus on that line; when the fetch settles and focus is still there, it moves to the new Try again after a
  second failure and to the view's heading once the rows are here. A filter text typed before the file is
  here does not say `No matching entries`: the view's own line speaks until there are rows to filter.
- **Rejected.** Related rows inside each page or in the sidebar chunks: every reader would pay for them. One
  file per page: tens of thousands of small files. One file per module: a core page's view would fetch the
  rows of every core type, the most used ones included. `Used as property in` in a file of its own: the view
  shows it with the other groups, so every page would need a second fetch. A hashed file per module named in
  the skeleton: the skeleton would grow for readers who never open the view. A view of its own component: the rows, folds,
  filter and settings would be copied instead of shared.

## Consequences

- **Size.** A file holds about 1/1,024 of all pages, so its size follows the corpus, not a module: a typical
  file is a few KB gzipped, and the largest are the files that hold one of the most used types. `Used as
  property in` is the largest group on those types, and its limit caps it. Measure with
  `npx projen docs:generate` and, in `docs/public/api-sidebar/related`, `ls | wc -l` for the count,
  `cat *.json | wc -c` for the bytes and `gzip -c <file> | wc -c` per file for the gzipped sizes. The build
  copies these files as they are. A reader who never opens the view fetches none of them, and no page, sidebar
  chunk or skeleton grows.
- **Following a row fetches.** Two pages share a file about once in 1,024, so following a row, also to a type
  of the same resource, usually fetches a new file and shows `Loading…` while it comes, where a module's file
  served the pages of its module from the first fetch. Each such fetch is a small file. Hashing a key shared by
  a resource's types (the name without `Cfn`, `I` or `Props`) would keep them in one file, at the cost of a
  naming rule that docgen and the view must both follow; it was left out for the simpler rule.
- **Freshness.** A deploy changes the query, so a copy cached before it is never used, and builds of one
  commit share an address. A reader fetches each related file again after each deploy, also when its content
  did not change: one small file per page visited. A page left open across a deploy keeps asking with the old query.
- **A long Extended by closes the hierarchy.** The 12-row rule counts every row of Type hierarchy, so on a
  class with many subclasses listed (`Resource`) the short `Extends` and `Implements` sub-headings start
  closed too, as under any group above 12 rows. A too-many line is one row, so above the limit they start
  open.
- **Alpha packages count.** The site documents the alpha packages, so `Queue` lists 13 types in nine
  services, not the nine in seven that `aws-cdk-lib` alone gives. With 13 rows its service sub-headings start
  closed, by the 12-row rule. With Show experimental off it lists nine, and they start open.
- **The rail is one button taller.** At 1280 x 800 Related starts at y=261 on the 48px rail, and 255px down
  the drawer's rail. The desktop rail needs 302px from 400px of viewport height and 294px below it, so it
  fits down to 358px and scrolls below that; in a browser without range media queries it needs 306px. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in Services, Framework and Packages the rail needs 350px, or 342px below 400px of height, and fits down to 414px; without range queries it needs 354px.* The
  drawer's rail needs 319px, and 261px below 400px of viewport height.
- **Two short viewports scroll.** The drawer's rail no longer fits 320 x 256 (a 1280 x 1024 screen at 400%
  zoom) or 384 x 216 (a 1920 x 1080 screen at 500% zoom): it needs 261px there and scrolls by wheel, touch
  and focus, with the edge shadow as the cue. Five 46px buttons alone are 230px, so 384 x 216 cannot fit
  them at any spacing. Buttons of 45px would fit 320 x 256 again; the rail's layout was left as it is.
- **Keyboard.** Tab goes Favorites, Services, Framework, Packages, Related, then the toggle. *Superseded — see [Locate in the rail](./2026-12-14-explorer-locate-in-rail.md): in the Services, Framework and Packages views Locate current page sits between Related and the toggle.* In the drawer
  Tab wraps from Related to Favorites. *Superseded for the drawer — see [one-pane drawer](./2026-12-09-explorer-one-pane-drawer.md): the drawer's rail has no Tab wrap; Tab runs from the last view to the filter.* *Superseded for Close Explorer — see [close button in the rail](./2026-12-11-explorer-close-in-rail.md): Tab runs from the last view to Close Explorer, then the filter.*
- The row component reads two new fields: a fold row's whole key, and a row's namespace note. The other
  views set neither.
