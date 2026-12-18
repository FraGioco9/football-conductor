# CI-IMPACT-01 — Selective development and pre-merge certification

Issue #1101. Draft/HOLD: candidate, not operational adoption.

## Lifecycle
- PR opened, synchronized, reopened: Selective development feedback only. Exact base must be an ancestor of exact head; diverged/unknown/unsupported changes HOLD, never automatically trigger exhaustive tests.
- Final owner action: convert PR to ready for review after updating to current main. General and Full Regression run on that exact PR head. CI Result still requires all five native General jobs and Economy V2 exact-tree evidence, then observes the latest matching Full Regression Result from GitHub Actions for the same PR, head and base. Missing, stale, failed or mismatched evidence blocks merge. A new pushed commit cannot reuse the previous check; convert to draft and then ready again for final certification. Manual feature-branch General cannot satisfy CI Result.
- Scheduled FULL retired. Manual FULL remains owner-only for explicit diagnostics; never substitutes for the PR certificate. Specialist/manual economy, preview, diagnostics workflows remain unchanged.
- Transitional main-push General remains unchanged in scope because the existing manual Cloudflare preview verifier requires all six exact main-push jobs (including Economy receipt). Replacing it with certified-tree reuse requires a separate compatible deployment-verifier migration before the strict no-complete-post-merge AC can be closed. No deploy changes in this candidate.

## Coverage and limitations
The established reviewed shadow graph drives selective General groups. Documentation changes in the reviewed set check diff integrity; known CI policy changes run the two relevant contract files. Other scoped changes run conservative General domain groups (not yet individual transitive test-file selection); broad/unknown/deleted/renamed/ambiguous paths HOLD. Unsupported engine-wide/shared changes require further reviewed mapping; no FULL automatic fallback. Selective results are advisory, not coverage certification. The full workflow retains all exhaustive lanes, and parity runs for the supported CSS range when applicable.

The selector is candidate-side, permitted only as advisory feedback, not a trusted merge authority. No status-check or ruleset change. The existing active ruleset #25124023 demands CI Result and strict up-to-date base. Required merge evidence is fail-closed. Selective updates cancel their superseded selective runs; superseded in-flight final runs cannot certify another head or base, but automatic cancellation of those final runs is pending.

## Verification to complete
- GitHub automatic selective run on this Draft exact-head: verify contract regressions and absence of General/FULL on opening.
- Exercise lifecycle: docs, reviewed front-end, backend/economy, known policy, mixed/unknown, rename/delete, stale base, exact head/tree and current base, canceled/failed/missing FULL, and manual feature-branch rejection.
- Complete reviewed fine-grained map, validate actual GitHub run metadata and race behavior for Full observer, cancel obsolete final runs and reconcile CI-EVIDENCE-01 and open PRs.
- Resolve transitional main-push/deployment dependency with separate review; no bypass or weakening.
- No AC-01–AC-12 claimed fully certified until actual evidence.
