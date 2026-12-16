# Related View First Group Names The Relation

## Status

Accepted

## Context

The first group of the Related view was always called `Same resource`. Docgen filled it for every class from the struct its constructor takes and the interface `I<Name>`, whether or not a CloudFormation resource stood behind the class. On `BlockPublicAccess`, which is no resource, the group held its constructor parameter. In `aws_ecs`, 54 of the 102 pages that showed the group were not resources.

## Decision

A page is a resource page when it is a class that represents a CloudFormation resource (an L1 `Cfn…` class, or an L2 that has an L1), or the `<Name>Props` struct or the `I<Name>` interface of one. On a resource page the group stays `Same resource` with the rows it had.

On any other page the first group is named for what its row is. A class gets `Constructor parameter` with the struct its constructor takes. An interface gets `Implemented by` with the class of the same name that implements it. A struct gets no first group, because the class that takes it is already listed under `Type hierarchy` > `Used as props by`, and the types with a property of it under `Used as property in`.

The groups are open and counted like `Same resource`, and a filter reads their rows like any row. Their fold keys are `related:parameter` and `related:implementedby`. `Works with other services` and `Type hierarchy` are unchanged. Docgen writes the rows as `parameter` and `implementedBy` beside `same` in each page's related file.

## Consequences

A class that is no resource no longer lists its `I<Name>` interface in the first group; the interface stays under `Type hierarchy` > `Implements`. The first group names its relation on every page, so a reader no longer reads `Same resource` over a type that is no resource.
