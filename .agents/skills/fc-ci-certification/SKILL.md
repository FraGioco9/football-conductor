---
name: fc-ci-certification
description: Diagnose failing GitHub Actions CI, select local verification suites, manage IMPACT/FULL/REUSE certification modes, verify exact-head evidence, and register tests in CI ownership manifests. Use when debugging CI failures, choosing checks, requesting FULL certification, or adding/removing test files. Do not use for general issue/branch/PR authoring or merge steps (use fc-github-workflow).
---

# Football Conductor — CI & Exact-Head Certification

## When to use
- Selecting the minimal local test suites matching changed files before pushing.
- Checking existing GitHub Actions runs (`IMPACT`, `FULL`, `REUSE`) to avoid redundant CI dispatches.
- Diagnosing failing CI lanes, exact-head mismatches, or invalidated certifications.
- Adding, renaming, or removing any file under `tests/` or `backend/tests/` so CI discovery stays valid.

## When NOT to use
- Creating issues, naming branches, writing PR descriptions, or executing merge/roadmap updates → use `fc-github-workflow`.
- Running interactive visual browser QA or inspecting screenshots → use `fc-browser-qa`.

## Authoritative sources
- CI architecture, lanes, and certification rules: `docs/ci/README.md`
- Evidence reporting rules: `docs/ci/evidence-checklist.md`
- Certification resolver, runner, compact wrapper, and optional resume helper: `tools/ci-general-certification.mjs`, `tools/ci-general.mjs`, `tools/compact-check.mjs`, `tools/agent-resume.mjs`, `.github/workflows/ci-general.yml`
- Test ownership manifests: `tools/ci-test-ownership.json`, `tools/ci-general-tests.json`, `tools/ci-general-scope.json`, `tools/ci-discovery.mjs`

## Procedure
1. **Check existing CI runs first (including on cross-agent handoff):** inspect live runs for the exact PR HEAD (`node tools/agent-resume.mjs --pr <N>`, `gh pr checks <N>`, `gh run list --branch <branch>`) before repeating local suites or requesting any manual workflow dispatch.
   - Never treat plain text like `"CI PASS"` in a PR body or checkpoint as proof; verify a real completed `ci-general.yml` run matching the exact HEAD SHA, base SHA (`main`), and policy/workflow files.
   - If an exact-head run is `PENDING` (`queued`/`in_progress`), monitor/wait for it instead of dispatching a duplicate.
   - If a valid `FULL` certification already passed on the unchanged candidate (same HEAD, tree, base SHA, merge-base, policy digest, 10 jobs, Economy V2 receipt), reuse it via `REUSE` rather than re-running `FULL`.
   - If `main` moved ahead (`BEHIND`) or new commits were pushed after a prior run, mark the old certification invalidated and re-validate.
2. **Run targeted local verification (compact while iterating, full before finalizing):**
   - Backend validation runner (local-only, dependency-aware): `node tools/backend-check.mjs --plan`, `--quick` (not full), `--affected` (default), `--full` (**LOCAL FULL — never replaces GitHub Actions FULL certification**)
   - Test discovery (compact): `node tools/ci-discovery.mjs --summary`
   - Generated pages consistency: `node tools/generate-app-pages.mjs --check`
   - Single test file (compact): `node --test --test-reporter=dot <test-file>` or `node tools/compact-check.mjs -- <cmd>`
   - Full lanes before finalizing: `node tools/ci-general.mjs site`, `npm --prefix backend run typecheck && npm --prefix backend run test:contracts`, `node tools/ci-general.mjs runtime`, `node tools/ci-general.mjs engine`
   - **Linux checkout caveat:** when `backend/node_modules` is installed on Linux, `backend/node_modules/.bin` npm symlinks cause `tests/publication-gate.test.mjs` and `match-engine/tests/lab-route.test.mjs` to fail in the same checkout (CI runs `site`, `engine`, and `backend` in separate clean jobs; see `docs/local-environment.md`). Do not spend turns debugging that expected Linux checkout limitation locally.
3. **Register new or removed tests:** every test file in `tests/` or `backend/tests/` must be registered in `tools/ci-test-ownership.json` and `tools/ci-general-tests.json` (or `tools/ci-general-scope.json`). Always verify with `node tools/ci-discovery.mjs --summary`.
4. **Follow IMPACT → FULL → REUSE flow (details in `AGENTS.md` and `docs/ci/README.md`):**
   - Develop in Draft (`IMPACT`); request `FULL` (`gh workflow run ci-general.yml --ref <branch> -f mode=FULL -f pr_number=<N>`) when the candidate is final and Draft did not run all lanes.
   - `REUSE` automatically skips unchanged lanes on Draft → Ready only when an exact-head `FULL` certification matches; any mismatch fails closed to `FULL`.
5. **Diagnose failures progressively (avoid dumping raw logs first):** start with `node tools/compact-check.mjs --gh-run <run-id>` (or `gh run view <id> --json jobs`) to identify the failing job and step, then inspect only the targeted failed step log (`gh run view <id> --job <job-id> --log-failed`). Separate real regressions from branch-behind invalidations.
6. **Record exact-head evidence:** report every check truthfully as `PASS`, `FAIL`, `PENDING`, or `UNKNOWN` separately from root-cause classification (`assertion`, `application`, `environment`, `configuration`, `timeout`, `infrastructure`, `unknown`) with run ID/URL and exact commit SHA. Never treat truncated output, zero-executed tests, timeouts, or `LOCAL FULL` as a GitHub `FULL` `PASS`.

## Done criteria
- `node tools/ci-discovery.mjs` passes with zero unregistered tests.
- All applicable local checks and exact-head GitHub Actions runs are verified and accurately reported.
- No duplicate CI dispatches and no weakened or bypassed checks.

## Authorization boundaries
- Never modify certification logic, branch protection rulesets, or required check `CI Result` without explicit owner approval.
- Never bypass failing checks, fabricate `PASS`, or trigger paid runner escalations.
