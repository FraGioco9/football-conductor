# ECOV2 Phase B — recalibrated salary requests

Diagnostic evidence for Phase C: not certification, not parameter approval. The curve has been part of the baseline since the owner decision of 30 Dec 2026. `recalibratedSalaries:false` restores the previous baseline. The C1 `config.js` is unchanged.

**Result: 85 transfers per season instead of 69, 5.1 clubs under 18 players instead of 7.2, and less debt. Salaries start 10% lower, but total wages settle only 2% lower: clubs use the room for more and slightly stronger players.**

## Why

The new player generation raised salaries, so clubs had less room for wages: fewer transfers and more short squads. See [`phase-b-player-generation.md`](phase-b-player-generation.md).

## What changes

The salary a player requests becomes C1's base salary times (8 + x⁸) / 9, with x = max(0, suitability − 50) / 49. It is defined for every suitability, decimals included.

| Suitability | One-season request, season factor 1 (CC) |
|---|---:|
| 45 or less | 17,750 |
| 50 (fixed point) | 20,000 |
| 99 (fixed point) | 25,000,000 |

- Below about 80 the request is 11% lower than before; the cut then shrinks to zero at 99.
- Season factor, contract length, renewal and Academy multipliers, the rounding scale and "a renewal or a transfer never pays less than the old salary" are unchanged.
- Opening contracts use the same curve. Each club's opening cash falls by the same amount as its opening wages, by C1's own rule (wages − guaranteed prize + budget): the free budget does not change.

`salary-curve.test.mjs` checks the values above, that the request never falls from 45 to 99 in steps of 0.001, and that on the C1 base the calculation equals C1's own.

## Runs

50 seasons, 4/4 seeds completed. The left-hand column is the campaign in [`phase-b-player-generation.md`](phase-b-player-generation.md), column "New players".

- With the option off, the engine reproduces the first two seasons of the previous baseline (two seeds checked): PASS.
- With its new defaults, the engine reproduces the first two seasons of this campaign on all four seeds: PASS.
- Issuance is exactly 4.880bn in every season; no club falls below 11 players, lacks a goalkeeper or has negative cash.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Before | New requests |
|---|---:|---:|
| Mean suitability | 71.81 | 72.12 |
| Mean strength, D1 / D2 | 82.88 / 72.13 | 83.27 / 72.65 |
| Wages per season (bn) | 4.23 | 4.14 |
| Total cash (bn) | 7.42 | 7.74 |
| D1 prizes / wages (bn) | 4.48 / 3.87 | 4.48 / 3.78 |
| Transfers per season | 69 | 85 |
| Transfer volume per season (M) | 1,010 | 1,373 |
| Renewals not payable, per season | 87 | 79 |
| Clubs in debt | 0.9 | 0.5 |
| Total debt (M) | 0.8 | 0.2 |
| Total debt, season 50 (M) | 0.7 | 0.3 |
| Highest debt of a club, all 50 seasons (M) | 6.9 | 2.4 |
| Longest debt of a club, seasons | 10 | 4 |
| Clubs under 18 players | 7.2 | 5.1 |
| Of which D1 / D2 | 1.7 / 5.5 | 1.2 / 3.9 |
| Clubs under 14 players | 2.3 | 1.6 |
| Clubs under 18 players, seasons 41–50 | 8.0 | 5.9 |
| Clubs with 18 or more players, balanced | 233.1 | 237.3 |
| Clubs with 23 players or more | 167.5 | 176.7 |
| Clubs with every main role covered | 183.3 | 180.9 |
| Relegated clubs with wages above prizes, first D2 season | 45% | 43% |
| Relegated clubs back in D1 at once | 54% | 53% |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Before | New requests |
|---|---|---|
| Transfers per season | 72 / 69 / 68 / 67 | 82 / 87 / 86 / 87 |
| Clubs under 18 players | 7.7 / 6.2 / 7.4 / 7.6 | 5.1 / 4.6 / 5.6 / 5.0 |
| Clubs in debt | 1.0 / 0.8 / 0.9 / 0.8 | 0.5 / 0.5 / 0.6 / 0.4 |
| Total debt (M) | 0.7 / 1.1 / 0.4 / 0.8 | 0.1 / 0.3 / 0.3 / 0.2 |

## Limits

- One run per seed.
- Clubs keep 4% more cash than before.
- Results come from the neutral seeded match model, not the certified match adapter.
