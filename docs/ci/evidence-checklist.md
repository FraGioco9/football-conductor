# Evidence checklist

A short, non-normative summary of rules that already live in [AGENTS.md](../../AGENTS.md) and
[docs/ci/README.md](README.md). It introduces no policy of its own; where it appears to differ from
those documents, they win.

## The four statuses

Report a check as exactly one of:

| Status | Meaning |
| --- | --- |
| **PASS** | An actual run at the exact HEAD being reviewed finished successfully, and the run is linked. |
| **FAIL** | An actual run at that exact HEAD finished unsuccessfully. |
| **PENDING** | A run at that exact HEAD was started and has not finished. |
| **UNKNOWN** | No run at that exact HEAD exists, or its result cannot be read. |

There is no fifth status. "Should pass", "expected green" and "equivalent to the previous run" are
UNKNOWN.

## What counts as evidence

- A completed run **at the exact HEAD** under review, linked by URL, with its scope named.
- The real job records of that run, not a partial or cancelled attempt.

## What does not count

- A local PASS on Windows or in a container. Local test PASS is never hosted QA.
- A green result at an **earlier** HEAD of the same branch, however small the later diff.
- A skipped, cancelled or still-running run.
- Static reasoning that a change is equivalent to something already certified.
- A Level 1 (draft targeted) or Level 2 (pre-merge gate) run reported, or implied, as FULL Regression.
- A successful run of a *different* workflow than the one whose gate is claimed.

## Scope honesty

`Level 1 (draft targeted)`, `Level 2 (pre-merge gate)`, and `FULL Regression` are not interchangeable. State the scope next to each check and state
plainly what the evidence does **not** cover. Do not manually re-dispatch or duplicate a run that
CI already performs.

## Before claiming a milestone

1. The branch HEAD is stable and its SHA is written down.
2. Each claimed check has a link to a run at that SHA.
3. Anything not covered is listed as not covered.
4. The issue checklist is updated only after the evidence exists, with commit or PR links.

If any of that is missing, stop, document the blocker and leave the PR in Draft.
