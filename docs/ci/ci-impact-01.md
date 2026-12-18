# CI-IMPACT-01 — Selective development and pre-merge certification

Issue #1101. Draft/HOLD: candidate, not operational adoption.

## Lifecycle
- PR opened, synchronized, reopened: advisory selective feedback on the exact Git base/head/tree. No broad suite fallback. On synchronization, conversion to draft or reopening a lightweight General control run cancels obsolete final runs for that PR and reports HOLD; all expensive jobs are skipped. Selective concurrency separately cancels obsolete selective runs, never another PR's.
- Before merging, update the head to current main, convert to draft if necessary, then the repository owner explicitly marks it ready for review. The five native General jobs and reusable exhaustive Full Regression run in a single workflow attempt. All six lanes must succeed, including the FULL aggregate; the receipt must match head/tree/base and the current open non-draft PR and main base. Existing Economy V2 exact-tree checks remain mandatory. Required CI Result fails closed otherwise. New commits require a new explicit final certification; the existing strict up-to-date rule must stay enabled.
- No scheduled, standalone manual, or main-push General/FULL triggers. Diagnostics, manual preview and specialist workflows keep their independent opt-in policies. No deployment occurs in CI.
- Manual Cloudflare preview still requires the current canonical main commit, owner and immutable package. Its operational verifier now requires a unique merged same-repository PR, single-parent squash commit, identical certified PR head and main Git tree, matching squash parent/base, successful latest pre-merge run and exact attempt with all General and nested FULL jobs (only applicable parity may skip). Missing or ambiguous metadata, stale/failed evidence, post-merge reruns or tree differences fail closed. No push-CI fallback in deployment.

## Per-file selection
- Reuse the reviewed impact graph, canonical ownership inventory and engine schedule. Traverse literal reverse references at both exact revisions, including changed tests and reviewed area anchors. Log each selected test and its reason, plus all excluded inventory entries.
- Execute exact files with owner-specific runners: site Node, backend contracts/imports, runtime profiles, operator regression, Python migration, engine, and reviewed individual browser scripts. Browser runner provisions pinned engines only when selected. The browser area may still be HOLD if scenario-level/indirect coverage is not demonstrated; parity, cross-area orchestration and manual-only diagnostics are not guessed.
- Unknown, dynamic/nonliteral, deleted, renamed, unsupported or broad impact is advisory HOLD, never automatic FULL. Limit traversal and number of selected tests; no complete suite fallback. Direct reviewed documentation runs diff integrity only. CI-IMPACT policy changes run the three applicable contract files. These are development results, not full coverage certification.
- Candidate-side selector is advisory only. Required gate authority remains the existing ruleset #25124023 (CI Result and strict up-to-date base). No rule changes.

## Verification to complete
- GitHub automatic selective exact-head: contract tests and the lightweight HOLD control only, no expensive General or FULL.
- Validate representative source modifications, rename/delete, browser/engine/runtime runners, stale-base and cancellation race on actual GitHub; validate nested reusable job metadata and actual preview verifier against a certified merged tree without deploying. No full or deployment execution without separate approval.
- Reconcile CI-EVIDENCE-01 and open PRs without changing them. Literal dependency discovery is not proof of complete coverage; AC-02/03 remain open until all unresolved mappings are reviewed. No AC-01–AC-12 claimed fully certified solely from fixtures or skipped jobs.
