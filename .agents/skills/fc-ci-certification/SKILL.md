---
name: fc-ci-certification
description: Diagnose failing GitHub Actions CI, select local verification suites, inspect exact-head runs, and verify required CI Result checks. Use when debugging CI failures, choosing local checks, or verifying PR CI status. Do not use for general issue/branch/PR authoring or merge steps (use fc-github-workflow).
---
# Football Conductor — General CI & Verification

## When to use
- Selecting minimal local test suites matching changed files before pushing.
- Checking existing GitHub Actions runs (`ci-general.yml`) to avoid redundant runs.
- Diagnosing failing CI lanes or inspecting exact-head CI status before review or merge.

## When NOT to use
- Creating issues, naming branches, writing PR descriptions, or executing merge/roadmap updates → use `fc-github-workflow`.
- Running interactive visual browser QA or inspecting screenshots → use `fc-browser-qa`.

## Authoritative sources
- CI architecture and lanes: `docs/ci/README.md`
- Evidence reporting rules: `docs/ci/evidence-checklist.md`
- General CI runner and workflow: `tools/ci-general.mjs`, `tools/compact-check.mjs`, `tools/agent-resume.mjs`, `.github/workflows/ci-general.yml`

## Procedure
1. **Check existing CI runs first (including on cross-agent handoff):** inspect live runs for the exact PR HEAD (`node tools/agent-resume.mjs --pr <N>`, `gh pr checks <N>`, `gh run list --branch <branch>`) before repeating local suites or dispatching a workflow.
   - Never treat plain text like `"CI PASS"` in a PR body or checkpoint as proof; verify a real completed `ci-general.yml` run matching the exact HEAD SHA.
   - If an exact-head run is `PENDING` (`queued`/`in_progress`), monitor/wait for it instead of dispatching a duplicate.
2. **Run targeted local verification (compact while iterating, full lane before finalizing):**
   - Backend validation runner (local-only): `node tools/backend-check.mjs --plan`, `--quick`, `--affected`, `--integrity`
   - Syntax & generated pages: `node tools/ci-general.mjs syntax && node tools/generate-app-pages.mjs --check`
   - Single test file (compact): `node --test --test-reporter=dot tests/<file>.test.mjs` or `node tools/compact-check.mjs -- <cmd>`
   - Full lanes before finalizing: `node tools/ci-general.mjs site`, `node tools/ci-general.mjs backend`, `node tools/ci-general.mjs runtime`, `node tools/ci-general.mjs engine`
   - **Auto-discovery:** tests in `tests/*.test.mjs` and `backend/tests/` are discovered automatically — no manual test ownership manifest is required.
   - **Linux checkout caveat:** when backend dependencies are installed on Linux, `backend/node_modules/.bin` npm symlinks cause `tests/publication-gate.test.mjs` and `match-engine/tests/lab-route.test.mjs` to fail in the same checkout (CI runs `site`, `engine`, and `backend` in separate clean jobs; see `docs/local-environment.md`).
3. **Diagnose failures progressively (avoid dumping raw logs first):** start with `node tools/compact-check.mjs --gh-run <run-id>` (or `gh run view <id> --json jobs`) to identify the failing job and step, then inspect only the targeted failed step log (`gh run view <id> --job <job-id> --log-failed`).
4. **Record exact-head evidence:** report every check truthfully as `PASS`, `FAIL`, `PENDING`, or `UNKNOWN` separately from root-cause classification (`assertion`, `application`, `environment`, `configuration`, `timeout`, `infrastructure`, `unknown`) with run ID/URL and exact commit SHA. Never treat truncated output, zero-executed tests, or timeouts as `PASS`.

## Done criteria
- All applicable local checks and exact-head GitHub Actions runs (`ci-general.yml` / `CI Result`) are verified and accurately reported.
- No duplicate CI dispatches and no weakened or bypassed checks.

## Authorization boundaries
- Never modify branch protection rulesets or required check `CI Result` without explicit owner approval.
- Never bypass failing checks, fabricate `PASS`, or trigger paid runner escalations.
