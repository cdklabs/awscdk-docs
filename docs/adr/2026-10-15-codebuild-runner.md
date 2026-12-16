# Build the Site on One CodeBuild Runner

## Status

Accepted

## Context

The full site cannot be built by one VitePress process: Rollup's chunk graph for the full page tree needs tens of GB, so the
build is split into page-balanced shards and merged afterwards
([site generator and build](./2026-10-15-site-generator-and-build.md)). GitHub-hosted runners carry 16 GB, which
forces one runner per shard: a 52-leg matrix where every leg checks out, installs and generates the docs only to
discard most of the output, ships its slice to a merge job as an artifact, and reports its own check. A matrix cannot
be a single required status check, and a job downstream of a failed leg is skipped rather than failed, which branch
protection treats as passing.

`docs:build:sharded` already does the whole build on one machine: it generates once, builds every shard in an
isolated workspace in parallel, then merges, indexes and verifies the site. It only needs a machine large enough to
run several shards at once.

## Decision

Build the site in a single `build` job on a self-hosted AWS CodeBuild runner. The job is defined once and runs in
`docs-build.yml` (pull requests, merge queue) and `deploy-and-release.yml` (`main`, manual dispatch).

### Runner and parameters

- **Label.** `codebuild-awscdk-docs-github-actions-runner-${{ github.run_id }}-${{ github.run_attempt }}` routes the
  job to the CodeBuild project; the run ID and attempt make the label unique to the job.
- **Machine.** `BUILD_GENERAL1_2XLARGE` (72 vCPU, 145 GB). A shard is roughly single-core bound, so memory, not
  cores, limits concurrency.
- **Build.** `docs:build:ci`, which runs `scripts/local-shard-build.sh` (the script behind `docs:build:sharded`)
  with a fixed shard count, a per-shard heap cap and a concurrency set in `.projenrc.ts`; `DOCS_BUILD_SHARDS`,
  `DOCS_BUILD_HEAP_MB` and `DOCS_BUILD_CONCURRENCY` override them for one run. The heap cap keeps a clear margin
  above what the heaviest shard needs, found by building that shard alone under lower caps until it runs out.
  Nothing checks the margin automatically. The per-shard `peak_rss_mb` line in the build log (resident memory,
  off-heap included) is the signal to watch: when the heaviest shard's reading rises toward the cap plus its
  off-heap memory, rebuild that shard alone under lower caps to find its need again, and raise the cap before it
  fails a build. The concurrency then keeps every running shard at its cap, plus its off-heap memory, within the
  machine's memory with headroom to spare, so a full wave of the heaviest shards cannot exhaust it. Every shard
  carries a fixed cost, so more shards lower the per-shard peak but lengthen the build.
- **One job, end to end.** The job generates the docs once, builds and merges every shard, indexes the site with
  Pagefind, verifies it and packages the site as the versioned S3 zip with `scripts/package-site.sh`. Packaging
  fails when the zip exceeds `MAX_ZIP_MB` in that script. The publish job depends on `build` directly
  ([publishing and hosting](./2026-10-15-publishing-and-hosting.md)).
- **Required check.** The job is named `build-docs`, and that is the required status check, so a failed shard fails
  it directly with the shard's log tail and nothing downstream can be skipped into a pass. The name keeps it apart
  from the `build` check of projen's `build.yml`, which is required too and would otherwise share its name.

### Trust model

The same job definition builds pull requests and merge-queue entries (in `docs-build`) and `main` (in
`deploy-and-release`), and only the `deploy-and-release` run on `main` is published.
Builds stay isolated from each other, so a pull request build cannot affect what gets published.

- **Who can start a build.** Anyone who opens a pull request. Fork pull requests build without maintainer approval,
  except for accounts GitHub considers new, which GitHub always holds for approval. Fork runs receive no write token,
  secrets or variables.
- **CodeBuild webhook.** One filter group, `EVENT` = `WORKFLOW_JOB_QUEUED`, for this repository.
- **A fresh environment per job.** CodeBuild starts one build per workflow job and terminates it when the job
  completes ([CodeBuild-hosted GitHub Actions runner](https://docs.aws.amazon.com/codebuild/latest/userguide/action-runner.html)),
  and on-demand compute discards the machine afterwards
  ([CodeBuild compute fleets](https://docs.aws.amazon.com/codebuild/latest/userguide/fleets.html)). The project uses
  on-demand compute and no project cache (`NO_CACHE`), so no state carries over between builds. Small jobs run on a
  separate MicroVM project with its own isolation ([small jobs on MicroVM](./2026-12-16-small-jobs-on-codebuild-microvm.md)).
- **Dependency cache.** Entries a `pull_request` run saves to the GitHub Actions cache are scoped to its merge ref,
  not the default branch
  ([GitHub dependency caching](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching)),
  and `npm ci` verifies every package against the lockfile.
- **Credentials.** The job asks only for `contents: read`; publishing credentials belong to the publish job. The
  CodeBuild service role carries only what the build needs to run and write its logs.

## Consequences

- One job, one log and one check. `docs:generate` and `npm ci` run once per build, the site never leaves the machine
  between building and packaging, and CI runs exactly the path a developer runs locally.
- Wall-clock time is bounded by the shards running at the set concurrency; the heaviest wave sets the critical
  path. Raising the shard count lengthens the build instead of adding runners, and changing the compute type or a
  content change that raises the per-shard peak means revisiting the concurrency.
- The build depends on infrastructure outside this repository: the CodeBuild project, its GitHub connection and the
  AWS account that pays for it. A missing or misconfigured project leaves the job queued with no runner.
- Parts of the trust model are configured outside this repository (the fork pull request approval setting, the
  CodeBuild webhook, compute, cache and service role); changing them means revisiting this ADR.
