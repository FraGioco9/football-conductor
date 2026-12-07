# R21-I02 — native progression audit
Audited PR head b2fe25ce2f91a722c3d0e3b15212e47897f823fd.
- attribute-xp.ts blob 39b47908eaea2d5963f3f719418ea171114d59e9: nonnegative integer allocations, increment-only thresholds, cap 99, residual retention below cap.
- natural-development.ts blob 8093718da8c962381696cfda5036b9843c0b9c18: age factor applies only to new accrual; onset 26–29; no decline. Explicit isolated-test-only coefficients.
- training-daily.ts blob 33793bf9fe72dfa87d1a45088611b05c9b2e9f68: 45 training days, joint application, provisional inputs.
- backend/tests/fixtures/daily-progression.ts: disposable thresholds and daily units, NOT calibrated career parameters.
- docs/architecture/d12-f2-natural-development-history.md: C01/C02 numerical certification outstanding; official sporting XP separately gated.

## Gate
No economic optimization using fixture coefficients as certified values. Native sample must use versioned sport-only coefficients, synthetic individual trajectories must preserve monotonic attributes and reproduce native age/role/aptitude distributions and tails on independent samples. Report sample sizes, errors and uncertainty; do not infer calibration success from metadata alone. No production data or writes. R21 progression gate is a structural check only. Native sample runner and numerical calibration remain pending. Draft/HOLD.

## Binding PLAN-01 reuse (R21)
Use approved PLAN-01 functional parameters, not economic fitting: 20 attributes, cap 99, no attribute decline, initial XP truncated normal mean 50% SD 10 percentage points, 56 natural days, 45 training days, group/individual 50/50, reference source mix natural/group/individual/sporting 40/15/15/30, saturated attribute recovery 50% (individual focus 0%), rating neutral 6.0 and malus/bonus asymmetry 2:1, actual played roles for sporting allocation, age and aptitude factors. The source mix is a reference, not a per-player guaranteed quota.
C01/C02 numerical thresholds, daily XP budgets, age/aptitude curves and sporting coefficients remain unapproved unless a later canonical decision is located. Existing diagnostic grid is not a selection mechanism for R21. Do not select or optimize these coefficients against Academy prices or rewards. Block certified economic runs until canonical numerical configuration and sporting integration are available. Synthetic data only.
