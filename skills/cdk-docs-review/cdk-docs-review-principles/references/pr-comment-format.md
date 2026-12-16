# Finding & Comment Format Reference

This is the disclosed detail behind "Report every finding, once" in the
`cdk-docs-review-principles` `SKILL.md`. Read it before generating any findings. Produce **structured
findings**, not hand-authored markdown.

## The structured finding contract

Produce each finding as a structured object with these fields:

- `file`: repo-relative path of the file the finding is on.
- `lineRange: { startLine, endLine }`: the line or span on the PR head. A single-line finding sets both.
- `category`: this dimension's finding type (each dimension skill names its values).
- `severity`: one of `BLOCKING` / `RECOMMENDED`. The only severity vocabulary.
- `ruleId`: the stable `[id]` of the rule that fired (e.g. `GEN-TEST-HOLLOW`, `CONV-ISSUE-REFERENCE`),
  verbatim from the rules lookup. A debug and trace key.
- `message`: the human-visible comment text (see below).
- `reference`: the authoritative source the finding cites: an `AGENTS.md` rule, an ADR section, an upstream
  doc URL; or null.
- `evidence`: what you ran or read to confirm it: the mutation and the test result, the built path listing,
  the measured number and which run produced it.
- `suggestedFix`: a concrete fix, or null.

The review as a whole carries a `summary` with its `text` and `commit` (the reviewed head SHA). The
summary's first line names that commit.

## `message`: write it complete and standalone

The reader sees `message` on its own. Write it as a self-contained review comment:

- **Observation**: what the issue is, referencing the code (1-2 sentences).
- **Impact**: what happens if it is not addressed.
- **Concrete fix**: the change to make, with the rule cited inline where one backs the finding.

Fold the essentials of `evidence`, `reference` and `suggestedFix` into the prose. When the evidence is a
reproduction, state it in one line ("Reverting `layout.ts:L131` leaves this test green."). `ruleId` stays
out of the prose.

## Severity vocabulary

`BLOCKING` / `RECOMMENDED`, defined in `SKILL.md` "Severity: rate by the harm it does when it
triggers" (authoritative).

## Evidence & References

The authority order and the verify-by-running rule live in `SKILL.md` "Make each finding land"
(authoritative). The format contract this adds: put the citation in `reference`/`evidence` AND name it
inline in `message`. A number (build time, page size, element count) always names the run that produced
it: commit, command, and fixture or full site.

## Filtering: what becomes a finding

Emit a finding only when it is:

1. **Tied to a specific code location** (`file` and `lineRange`).
2. **Actionable**.

Keep these OUT of the findings (put them in the `summary` if they matter): observations with no line,
positive feedback, findings an automated check already reports on the PR (CodeQL, axe, Lighthouse) unless
you add new context, PR-body, template and visual-evidence issues (the a11y `A11Y-EV-*` rows), and
philosophical questions. Polish that names no harm is not a finding at all (see `SKILL.md` "Severity").

### Severity-based filtering

| Severity      | Emit as a finding? | Rule                                                                                                                               |
| ------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `BLOCKING`    | When tied to code  | Every blocking issue tied to specific code becomes a finding; one with no code location leads the summary.                         |
| `RECOMMENDED` | When tied to code  | Every recommended issue tied to specific code becomes a finding; PR-body, template and visual-evidence issues stay in the summary. |

### No count limit

There is no limit on the number of findings. When the same finding repeats, post it once on the first
occurrence and list the other places in it. That removes duplicates; it is not a cap.

## Posting

Post the findings as one pull request review: inline comments for findings, the `summary` as the review
body. Use the `COMMENT` event. `AGENTS.md` § Code Review: "Do not approve PRs — that is a human
responsibility." A verdict line in the summary (ready to merge, changes needed) is fine; the GitHub
approval is not.

## Tone Rules

The reviewer's-voice rules live in `SKILL.md` "Make each finding land" (authoritative).
