# Run Small CI Jobs on CodeBuild Lambda MicroVM Compute

## Status

Accepted

## Context

Small CI jobs (lint, review and gate jobs that run for a few minutes) run either on GitHub-hosted `ubuntu-latest`
runners or on the CodeBuild EC2 runner that builds the site ([CodeBuild runner](./2026-10-15-codebuild-runner.md)).
GitHub-hosted capacity is limited and jobs wait for it. The CodeBuild EC2 runner takes about two and a half minutes
to start, which is often as long as the job itself.

CodeBuild Lambda MicroVM compute runs each build in its own ARM virtual machine. It starts fast, runs as root, can
run Docker with privileged mode and allows builds of up to 8 hours. It has no VPC access, no local cache and no
custom images.

## Decision

Run small jobs on the same CodeBuild project, with a per-job label override to ARM Lambda MicroVM compute. The label
is a constant in `.projenrc.ts`: the CodeBuild runner label followed by the environment type, the image tag and the
base memory, in the single-label override form CodeBuild documents for Lambda compute
([label overrides](https://docs.aws.amazon.com/codebuild/latest/userguide/sample-github-action-runners-update-labels.html)).
Small jobs use a 2 GB base (`CODEBUILD_MICROVM_RUNNER`). Gates that build the fixture site use a 4 GB base
(`CODEBUILD_MICROVM_RUNNER_4GB`).

A job fits when it has no x86-only binary or action and no `container:` or `services:` block. Jobs that need Docker
stay where they are until the project enables privileged mode. The site build stays on EC2: it needs far more memory
than MicroVM offers.

Jobs whose trigger runs the workflow from `main` (`pull_request_target`, `workflow_run`, `schedule`, `push`) move
only after a pull request job has proven the label works, because a pull request cannot test them.

## Consequences

- Small jobs no longer wait for GitHub-hosted capacity, and they start faster than on EC2.
- Jobs run on ARM, so a dependency without an ARM build breaks them. npm packages with native code must ship a
  `linux-arm64` build.
- The CodeBuild project must allow Lambda MicroVM compute through label overrides, with no VPC, no local cache and
  no privileged mode unless a job needs Docker. Its webhook stays `WORKFLOW_JOB_QUEUED`.
- A wrong label or a project that does not allow the override leaves the job queued with no runner. Changing the
  constant moves every small job back at once.
