# Run Small CI Jobs on CodeBuild Lambda MicroVM Compute

## Status

Accepted

## Context

Small CI jobs (lint, review and gate jobs that run for a few minutes) run either on GitHub-hosted `ubuntu-latest`
runners or on the CodeBuild EC2 runner that builds the site ([CodeBuild runner](./2026-10-15-codebuild-runner.md)).
GitHub-hosted capacity is limited and jobs wait for it. The CodeBuild EC2 runner is slow to start, often as slow as
the job itself.

CodeBuild Lambda MicroVM compute runs each build in its own ARM virtual machine. It starts fast, runs as root, can
run Docker with privileged mode and allows builds of up to 8 hours. It has no VPC access, no local cache and no
custom images.

## Decision

Run small jobs on a separate CodeBuild runner project, `awscdk-docs-github-actions-runner-microvm`, whose
environment is ARM Lambda MicroVM compute with the largest base size (`BUILD_MICROVM_BASE_8GB`: 4 vCPUs and 8 GiB,
scaling up to 16 vCPUs and 32 GiB). MicroVM is chosen for its start-up time. A separate project is needed because
the documented runner label overrides cover EC2 and Lambda compute only
([label overrides](https://docs.aws.amazon.com/codebuild/latest/userguide/sample-github-action-runners-update-labels.html)).
The job label is a constant in `.projenrc.ts`, `CODEBUILD_MICROVM_RUNNER`, with no overrides.

Every CI job runs on the MicroVM runner except the release site build (`build-docs` in `deploy-and-release`),
which stays on EC2: it runs from `main` only, and it builds faster on the larger machine. projen's own workflows
(build, self-mutation, release, dependency upgrades, pull request lint, auto-approve, auto-queue) and the S3 publish
job take it from `githubOptions.workflowRunsOn`. The jobs `.projenrc.ts` defines name it in `runsOn`, and jobs whose
project type pins a runner get it by override. Two kinds of job need more than the small ones:

- **The browser gates** (`docs-e2e`, `docs-a11y`, `docs-lighthouse`) run Playwright's Chromium. Playwright's
  `--with-deps` installs Chromium's system libraries with apt, and the MicroVM images run Amazon Linux, so one shared
  step in `.projenrc.ts` installs them with dnf, then installs Chromium without `--with-deps`. Lighthouse runs the
  same Chromium through `CHROME_PATH`.
- **The pull request site build** (`build-docs` in `docs-build`) builds the same shards with the same heap as the
  release build, but runs fewer at once so their peak memory fits the runner.

A job fits when it has no x86-only binary or action, no `container:` or `services:` block, and its memory stays
within the runner's size. Jobs that need Docker stay where they are until the project enables privileged mode. A
tool the MicroVM image lacks is no reason to keep a job off it: the job installs the tool in a step, pinned to a
version and verified against the release's published checksum. The GitHub CLI is installed this way, by one shared
step in `.projenrc.ts`, in every job that calls `gh`. System libraries from the image's own Amazon Linux
repositories are the exception: dnf installs them unpinned and checks their signatures. Only a tool that cannot be installed in a step keeps a job off
MicroVM.

Jobs whose only triggers run the workflow from `main` (`pull_request_target`, `workflow_run`, `schedule`, `push`,
`workflow_dispatch`) move only after a pull request job has proven the MicroVM runner works, because a pull request
cannot test them. A job that also runs on `pull_request`, such as `agent-readiness`, moves with all its triggers,
since its pull request run tests the same label.

### Trust model

The MicroVM project follows the trust model of the EC2 runner project
([CodeBuild runner](./2026-10-15-codebuild-runner.md)), with these differences:

- **Who can start a build.** Anyone who opens a pull request, as on the EC2 project. Fork runs receive no write
  token, secrets or variables.
- **Isolation.** Each build runs as root in its own isolated MicroVM
  ([Lambda MicroVM](https://docs.aws.amazon.com/codebuild/latest/userguide/lambda-microvm.html)), and CodeBuild
  terminates the build when the job completes
  ([CodeBuild-hosted GitHub Actions runner](https://docs.aws.amazon.com/codebuild/latest/userguide/action-runner.html)).
  Root access is limited to that MicroVM. The project uses no local cache, so no state carries over between builds.
- **Privileged mode.** The project runs without it. Privileged mode is a project setting, so enabling it for a
  Docker job would apply to fork pull request builds too; that means revisiting this trust model.
- **Credentials.** Jobs ask only for the GitHub token permissions they need. The project carries no secrets, and its
  service role carries only what the build needs to run and write its logs. Jobs that use a repository secret or an
  AWS role receive it through GitHub for that job only, as on a GitHub-hosted runner: secrets come with the job,
  and the AWS roles trust the GitHub OIDC token's claims, not the runner. None of these jobs runs code from a fork.
- **`pull_request_target` jobs** (auto-approve, auto-queue, pull request lint) run the base branch's workflow, the
  first two with a write token. They never check out or run the pull request's code, so a fork cannot run its own
  code on this project through them.

## Consequences

- Small jobs no longer wait for GitHub-hosted capacity, and they start faster than on EC2.
- Jobs run on ARM, so a dependency without an ARM build breaks them. npm packages with native code must ship a
  `linux-arm64` build.
- The MicroVM image is not the GitHub-hosted image, so a tool a job calls may be missing. A job that moves from a
  trigger a pull request cannot test needs its tools checked on the MicroVM image first, and each installed tool is
  one more pin to bump.
- The MicroVM project has no VPC, no local cache and no privileged mode unless a job needs Docker. Its webhook is
  `WORKFLOW_JOB_QUEUED`, like the EC2 project's.
- The pull request site build takes longer than the release build and runs on ARM, while the release build runs on
  x86. It proves the site builds; it does not prove the release build fits EC2's memory or that an x86-only failure
  is absent.
- Lighthouse audits with Playwright's Chromium, so its browser version moves with the Playwright pin.
- Jobs on a label whose project does not exist stay queued with no runner. Pointing the constant at another runner
  label moves every small job at once.
