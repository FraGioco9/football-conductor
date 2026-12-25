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
- Certification resolver and runner: `tools/ci-general-certification.mjs`, `tools/ci-general.mjs`, `.github/workflows/ci-general.yml`
- Test ownership manifests: `tools/ci-test-ownership.json`, `tools/ci-general-tests.json`, `tools/ci-general-scope.json`, `tools/ci-discovery.mjs`

## Procedure
1. **Check existing CI runs first:** inspect runs for the exact PR HEAD (`gh pr checks <N>`, `gh run list --branch <branch>`) before requesting any manual workflow dispatch.
2. **Run targeted local verification:**
   - Test discovery: `node tools/ci-discovery.mjs`
   - Generated pages consistency: `node tools/generate-app-pages.mjs --check`
   - Site contracts: `node tools/ci-general.mjs site`
   - Backend typecheck & contracts: `npm --prefix backend run typecheck && npm --prefix backend run test:contracts`
   - Backend runtime (isolated Worker/D1): `node tools/ci-general.mjs runtime`
   - Match Engine: `node tools/ci-general.mjs engine`
3. **Register new or removed tests:** every test file in `tests/` or `backend/tests/` must be registered in `tools/ci-test-ownership.json` and `tools/ci-general-tests.json` (or `tools/ci-general-scope.json`). Always verify with `node tools/ci-discovery.mjs`.
4. **Follow IMPACT → FULL → REUSE flow:**
   - Develop in Draft (`IMPACT` runs only lanes matching changed paths; docs-only PRs skip all lanes).
   - When the candidate is final and Draft did not run all lanes, request `FULL` (`gh workflow run ci-general.yml --ref <branch> -f mode=FULL -f pr_number=<N>`) or let Draft → Ready trigger `FULL`.
   - `REUSE` automatically skips lanes on Draft → Ready only when a completed successful `FULL` run matches exact repo, PR, HEAD SHA, Git tree, base SHA, merge-base, policy digest, all 10 required jobs, and Economy V2 receipt. Any mismatch fails closed to `FULL`.
5. **Diagnose failures cleanly:** inspect failed job logs (`gh run view <id> --log-failed`), separate real regressions from branch-behind invalidations, fix within authorized scope, and re-verify on the exact new HEAD SHA.
6. **Record exact-head evidence:** report every check truthfully as `PASS`, `FAIL`, `PENDING`, or `UNKNOWN` with run ID/URL and exact commit SHA.

## Done criteria
- `node tools/ci-discovery.mjs` passes with zero unregistered tests.
- All applicable local checks and exact-head GitHub Actions runs are verified and accurately reported.
- No duplicate CI dispatches and no weakened or bypassed checks.

## Authorization boundaries
- Never modify certification logic, branch protection rulesets, or required check `CI Result` without explicit owner approval.
- Never bypass failing checks, fabricate `PASS`, or trigger paid runner escalations.
