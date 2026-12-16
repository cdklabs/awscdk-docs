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

Every CI job runs on the MicroVM runner except the ones listed below. projen's own workflows (build,
self-mutation, release, dependency upgrades, pull request lint, auto-approve, auto-queue) take it from
`githubOptions.workflowRunsOn`. The jobs `.projenrc.ts` defines name it in `runsOn`, and jobs whose project type
pins a runner get it by override. These stay where they are:

- **The site build** (`build-docs` in `docs-build` and `deploy-and-release`) stays on EC2: it needs far more memory
  than MicroVM offers.
- **The browser gates** (`docs-e2e`, `docs-a11y`, `docs-lighthouse`) stay on EC2. They install Chromium's system
  dependencies with Playwright's `--with-deps`, which supports Debian and Ubuntu, and the MicroVM images run Amazon
  Linux.
- **Jobs that call the GitHub CLI** stay on the GitHub-hosted runner, because the MicroVM image does not ship
  `gh`. These are auto-approve, auto-queue, self-mutation's patch check, the GitHub release, the CDK version check
  and its failure alert. `GITHUB_CLI_RUNNER` in `.projenrc.ts` names their runner.
- **The S3 publish job** stays on the GitHub-hosted runner. It assumes AWS roles through GitHub OIDC, and it moves
  only once the roles' trust policies are confirmed to accept a self-hosted runner.

A job fits when it has no x86-only binary or action, no `container:` or `services:` block, and its memory stays
within the runner's size. Jobs that need Docker stay where they are until the project enables privileged mode.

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
  service role carries only what the build needs to run and write its logs. Jobs that use a secret (the projen
  token for the upgrade, module-sync and self-mutation pull requests) receive it from GitHub for that job only, as
  on a GitHub-hosted runner. None of these jobs runs code from a fork.
- **`pull_request_target` jobs** (pull request lint) run the base branch's workflow with a read-only token. They
  never check out or run the pull request's code, so a fork cannot run its own code on this project through them.

## Consequences

- Small jobs no longer wait for GitHub-hosted capacity, and they start faster than on EC2.
- Jobs run on ARM, so a dependency without an ARM build breaks them. npm packages with native code must ship a
  `linux-arm64` build.
- The MicroVM image is not the GitHub-hosted image, so a tool a job calls may be missing. A job that moves from a
  trigger a pull request cannot test needs its tools checked on the MicroVM image first.
- The MicroVM project has no VPC, no local cache and no privileged mode unless a job needs Docker. Its webhook is
  `WORKFLOW_JOB_QUEUED`, like the EC2 project's.
- Jobs on a label whose project does not exist stay queued with no runner. Pointing the constant at another runner
  label moves every small job at once.
