# ECOV2 Phase B — prudent wages

Diagnostic evidence for Phase C: not certification, not parameter approval. The rule has been part of the baseline since the owner decision of 24 Dec 2026 (`70fd55f`); `prudentWages:false` turns it off. The prize distribution used here, `B-overlap`, joined the baseline the same day, so the right-hand column below was the baseline until 27 Dec 2026, when [funded signings](phase-b-funded-signings.md) joined it.

**Result: fewer clubs in debt on all four seeds, with the same squad quality. The cost is more idle cash, almost all in D1.**

## Rule

Above 18 players a club commits to wages only up to the prizes it expects; cash does not count. At 18 or fewer the baseline limit applies, which also counts cash left after debt.

- It covers renewals, cover for missing formation roles, and paid Academy youngsters and upgrades. Free agents and transfers already had this limit.
- Exempt: the free Academy youngster, emergency intake under 18, the last resort under 11, Academy replacements in forced sales, and season 1, when no prizes are expected yet.

## Runs

- Engine at `f328c54`, prizes `B-overlap`, new salary rounding (`ad92f29`), 50 seasons, 4/4 seeds completed for each arm.
- Issuance is exactly 4.880bn, and the cash and debt identities hold in every season. No club falls below 11 players.
- The B reference was run again because the earlier one used the old rounding. The new opening worlds have the same players as the old ones, and 519–582 of 5,888 salaries per seed change by at most 500 CC.
- With the option off, five seasons on seed 3943702941 are identical to the previous engine.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated. "B" is the distribution `B-overlap`, not the earlier prize curve B.

| | B | B + prudent wages |
|---|---:|---:|
| Clubs in debt | 18.4 | 14.4 |
| Total debt (M) | 87.5 | 53.6 |
| Total debt, season 50 (M) | 120.3 | 84.5 |
| Debt spells, all seasons and seeds | 1,028 | 855 |
| Spells of 10+ seasons | 53 | 38 |
| Clubs under 18 players | 33.1 | 28.6 |
| Renewals not payable, per season | 30.2 | 34.2 |
| Mean suitability | 72.83 | 72.85 |
| Wages paid per season (bn) | 4.00 | 4.02 |
| Academy spending per season (M) | 790 | 702 |
| Total cash (bn) | 10.0 | 11.7 |
| Cash held by D1 / D2 (bn) | 9.6 / 0.4 | 11.3 / 0.5 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

- Clubs in debt: 20.8 → 14.5, 18.4 → 14.4, 16.5 → 13.1, 17.9 → 15.5.
- Total debt (M): 112.8 → 69.0, 75.7 → 41.7, 95.5 → 42.3, 66.1 → 61.4.

## Reading

- **Clubs in debt is the solid signal.** Every prudent run (13.1–15.5) is below all eight B runs, old and new rounding (16.5–20.8).
- **Total debt is noisy.** The rounding change alone moved single seeds by up to 64M in the B arm, so the direction is credible and the exact size is not.
- **The extra cash is mostly unspent Academy money.** Academy spending falls by 88M a season while wages stay level.
- **Debt is reduced, not solved.** 85 spells are still open at season 50 and debt still moves in waves.

## Limits

- The rule was tried only on `B-overlap`, not on the earlier prize curve B. The earlier baseline had 11.7 clubs in debt and 48.8M of debt, but with the old rounding, so the two are not directly comparable.
- One definition of the minimum (18 players) was tried.
