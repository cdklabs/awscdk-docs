# Import Section on Type Pages

## Status

Accepted.

## Context

`translateImport()` in `src/docgen/languages.ts` builds the import line of a type in each language. It fed only the
generated Example snippets, and its output was wrong in four ways:

- The TypeScript path used the jsii submodule name (`aws-cdk-lib/aws_s3`). The package exports it with hyphens
  (`./aws-s3`), so Node rejects the underscored path with `ERR_PACKAGE_PATH_NOT_EXPORTED`. Some submodules, such as
  `interfaces.aws_s3` and `aws_cloudfront.experimental`, have no export of their own at all.
- A nested type (every `Cfn*` property type) imported its own name, which does not exist at module level in
  TypeScript, Python or Java.
- Go lines ended with a comment that repeated the package name, and nested submodules got Go paths directly under
  the versioned root (`.../v2/awsecrmixins`, `.../v2/experimental`), which `aws-cdk-go` does not publish.
- A nested submodule that declares no Java or C# target (`aws_cloudfront.experimental`) got a package that does not
  exist.

The line was also only visible inside an example, and many types (most interfaces) have none.

Root types of `aws-cdk-lib` (`App`, `Stack`, `Duration`) imported from the package root. That import works: the
root runs `export * from './core'`. It was not a bug. But it names no module, while every service type names its
own (`aws-cdk-lib/aws-s3`). The package also exports `./core`, which re-exports every root type.

## Decision

- **The imported name is the outermost type** after the (sub)module: `CfnBucket` for
  `aws_s3.CfnBucket.LifecycleConfigurationProperty`. C# and Go import a namespace or package and name no type.
- **TypeScript paths come from the package's `exports`.** `loadAssembly()` reads the `exports` keys of the package it
  loads and records them with `setPackageExports()`. The import uses the longest hyphenated prefix of the submodule
  path that the package exports. When only a parent is exported, the line imports the next segment as a namespace
  (`import { aws_s3 } from 'aws-cdk-lib/interfaces';`). A package with no subpath `exports` (the `@aws-cdk/*-alpha`
  packages) has only its root, which re-exports every jsii submodule, so the namespace comes from there
  (`import { mixins } from '@aws-cdk/aws-bedrock-alpha';`). With no package.json read, the hyphenated path is used.
- **Root types of `aws-cdk-lib` import from `aws-cdk-lib/core`** in TypeScript (`import { App } from
  'aws-cdk-lib/core';`) when the package exports `./core`. That entry point re-exports every root type and names the
  module they belong to, the same way a service type imports from its own module (`aws-cdk-lib/aws-s3`). A nested
  type of a root class imports its outer class from there too. Other packages, and an `aws-cdk-lib` without
  `./core`, import root types from the package root. Python, Java, C# and Go have no core module and keep the
  package root.
- **Go lines carry no comment, and Go paths follow the published layout.** A submodule is a directory inside its
  parent's, named by its `targets.go.packageName` or else its own segment lowercased without underscores:
  `.../v2/awsecr/awsecrmixins`, `.../v2/interfaces/interfacesawss3`, `.../v2/awscloudfront/experimental`. This is
  the directory tree of `aws-cdk-go`'s `awscdk` module.
- **A submodule without its own Java package or C# namespace** takes its nearest parent's and appends its own name
  (`software.amazon.awscdk.services.cloudfront.experimental`, `Amazon.CDK.AWS.CloudFront.Experimental`).
- **Every type page has an `Import` section**: an `h2` with the anchor `#import` and one code block per language, built
  like the Example block, so it follows the language picker and keeps its copy button on every tab. It comes right
  after the Example section, which puts it before the first other section (`Initializer`, `Properties` or `Members`)
  whether or not the page has an example. Construct, class, struct, interface, enum and interface-mixin pages all
  have it (a mixin page has no Example, so Import comes right after the metadata, before `Methods`). It is not
  tied to `emitExamples`: a package built without examples still shows its import lines. Overview and README pages
  have none. The code blocks are left out of the
  search index, like the Initializer signatures: the line is built from the type's name alone, and the title already
  indexes that name.
- **Sidebar TypeScript labels keep the jsii submodule name** (`aws-cdk-lib/aws_sqs`). They name the module, while
  the Import line is the specifier a reader types.

## Consequences

- The Import line and the generated Example snippets come from the same function, and the snippets name the type
  the way the import makes it reachable. A TypeScript namespace import instantiates through the namespace
  (`new experimental.EdgeFunction(...)`). A nested class is instantiated through its outer type in TypeScript,
  Python, Java and C# (`Outer.Inner`). Go instantiation is unchanged and uses the bare type name: no nested class
  in any documented package gets a generated example, and a test over every configured module keeps that true.
- When the TypeScript line imports a namespace (`import { aws_s3 } from 'aws-cdk-lib/interfaces';`), the TypeScript
  block adds a comment naming the type through it (`// aws_s3.IBucketRef`). Pages without an Example otherwise show
  no way to reach the type. The import line itself stays the single statement of the exact-output table.
- The section adds markup to every type page, and its non-TypeScript tabs stay hydrated so their copy buttons work.
  The `docs-site` deploy zip grew from 677 MB (710,226,291 bytes; docs-build run 47840665337, base `88c526a`) to
  702 MB (736,448,304 bytes; run 47866448272 at `f4eeb9d`, with mixin pages and root-namespace imports
  included), +25 MB, 702 MB of the 900 MB cap. That is small enough to keep the copy button on every tab. This includes packages built with `emitExamples: false`, such as `@aws-cdk/cfn-property-mixins`,
  whose roughly 2,056 pages now each carry the one-line blocks.
- Root types import from `aws-cdk-lib/core` by choice, so every type's import names the module it belongs to. The
  CDK v2 Developer Guide and the `aws-cdk-lib` README import core types from the package root
  (`import { App, Stack } from 'aws-cdk-lib';`), and so do authored examples shown verbatim on type pages. A core
  type page can therefore show `aws-cdk-lib/core` in its Import section and `'aws-cdk-lib'` in an authored Example.
  Both forms load the same objects. The generated Example snippets and the Markdown twin follow the Import line.
- The `go get`, NuGet and Maven install lines and the aliased TypeScript form
  (`import { aws_s3 as s3 } from 'aws-cdk-lib'`) are unchanged.
