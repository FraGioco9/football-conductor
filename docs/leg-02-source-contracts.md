# LEG-02 — versioned source contracts (issue #895)

This source-only candidate is not an authorization to publish or activate.
Baseline: `e958eb5f90b990e1e41e35d3d227e4e5872f86f7`. Historical receipts and calibration cohorts remain unchanged.

## Reserved protocol boundaries
Only the canonical CC denomination marker may authorize a player-detail response. The pool marker must remain fail-closed before dispatch. All source SHA claims in the reserved protocol family are removed from static asset replies before the configured SHA is applied. Unrelated headers are not blanket-rejected. Reserved development namespaces cannot reach fallback outside the explicit virtual and LAB mappings. Heavy CI scheduling checks continue to reject external operator controls; historical negative test literals are intentional.

## Generator seed versions
New implicit core/Node defaults use `fc-players-02`; new CLI requests without a seed use `fc-official-trial-02`. The algorithm and explicit seed interpretation have not changed. Record the emitted seed for reproducibility. Existing explicit legacy seed cohorts, snapshots and calibration fixtures remain unchanged. `tools/players-qa-seeds.mjs` pins V1 and independent V2 cohorts; QA commands accept an explicit cohort and default to V2. The diagnostics workflow retains its historical V1 evidence paths and produces V2 evidence separately. No workflow was executed. The Worker core is derived from the canonical Node source, not a separately edited algorithm.

## Offline transfer format
New local preparation uses `football-conductor-local-player-transfer-v2`. SHA-256 covers the entire sorted, compact, UTF-8 JSON payload, including the format, without the digest field. The reader can check V1 and V2 integrity without rewriting V1 or authorizing import. The normal writer only accepts a verified V2 bundle, preserves exclusive creation and private permissions, and leaves remote_import_authorized false. Integrity is not authentication. No import is implemented or authorized. The dated shared D1 procedure remains historical.

## Deterministic identities and progression

- Match slots: V1 preimage remains exact, including the public `m1_` shape. V2 uses `football-conductor-match-slot-v2`; league and knockout writers and the knockout verifier use the same immutable generation pin.
- Migration `0072` is additive source only. Existing generations are assigned V1 without rewriting any stored identity, hash or receipt. Generic bootstrap remains conservative V1. Only a separately authorized world-reset batch explicitly pins V2 before changing the generation; existing reset guards are unchanged. Where retained progression state exists the old domain is preserved, without bypassing the existing reset fences. No migration or reset is authorized here.
- Portraits: missing `identity_version` means exact V1. Newly minted identities carry `identity_version: 2` and use the explicit FC domain. Snapshot renderers dispatch by that marker and reject unknown versions; committed snapshots are never regenerated. Historical offline cutover builders retain their V1 behavior.
- Progression: the generation pin binds all 24 explicit digest/HMAC domains. V1 preimages are retained in a compatibility registry. V2 changes the domain tags, not XP units, ruleset semantics, event IDs, receipt keys or allocation formulas. The baseline reader uses the baseline generation's pin; durable daily adapters require the current generation's pin and reject mismatches. Manifest and reconciliation roots cannot mix versions. Key material is not exposed or rotated. No historical receipt is recalculated in storage.
- The immutable pin table is guarded against update, delete and replacement. The authorized reset inserts its pin in the same atomic batch as the existing reset operation. Native runtime and migration evidence remains a later explicitly authorized activity.

## Evidence and HOLD

All LEG-02 changes are source-only. Retained old literals are compatibility preimages, historical evidence, explicit V1 cohorts and negative guards, not new active brand defaults. Historical receipts are immutable. Static review is not native execution or deployment certification. No new CI, branch publication, merge, deployment, database operation, infrastructure deletion or upgrade follows from this candidate.
