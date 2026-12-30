# ECOV2 Phase B — player generation and growth of the game

Diagnostic evidence for Phase C: not certification, not parameter approval. The change has been part of the baseline since the owner decision of 30 Dec 2026. It has no option to switch it off: the previous baseline is the engine at `646994a6`. The C1 `config.js` is unchanged. The column "New players" below was the baseline until the recalibrated salary requests, adopted on 30 Dec 2026: see [`phase-b-salary-curve.md`](phase-b-salary-curve.md).

**Result: players are slightly stronger and salaries slightly higher, so clubs have less room for wages: 69 transfers per season instead of 90, and 7.2 clubs under 18 players instead of 4.6. Cash, prizes and debt stay close to the previous baseline.**

## Why

The game changed how it generates and develops players (#1254, #1256). The calibration must use the players the game will have.

## What changes

- **Start of the slowdown (#1254).** Every player has a private age, 26 to 29 (20 / 30 / 30 / 20%), from which growth slows down.
- **Attributes at 16 (#1256).** Drawn around the player's level by group for the role: essential +3, support −3, all others −18.
- **Experience by role (#1256).** Essential attributes weigh 150, support 100, all others 40, for natural growth, training and matches.
- **Cost of the top points (#1256).** Each point above 93 costs 20% more than the one before.
- **Growth from 16 to 34 (#1256)** is stronger.

Only the rules and the calibration adapters are taken from main. The storage of these values in the game's database comes with main.

Opening states, four seeds: mean suitability 72.2 → 72.9; players from 85 up 474 → 545 per world; from 90 up 78 → 98.

## Runs

50 seasons, 4/4 seeds completed, with the engine of `646994a6` plus these changes. The left-hand column is the campaign in [`phase-b-relegation-clause.md`](phase-b-relegation-clause.md), column "With the clause".

- The adopted engine reproduces the first three seasons of this campaign on all four seeds, and the script `calibration-s0.mjs` the four opening states, byte for byte: PASS.
- A separate 50-season run with #1254 alone gave almost the same results as the previous baseline: the differences come from #1256.
- Issuance is exactly 4.880bn in every season; no club falls below 11 players, lacks a goalkeeper or has negative cash.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Before | New players |
|---|---:|---:|
| Mean suitability | 71.40 | 71.81 |
| Mean strength, D1 / D2 | 82.73 / 71.87 | 82.88 / 72.13 |
| Wages per season (bn) | 4.16 | 4.23 |
| Total cash (bn) | 7.62 | 7.42 |
| D1 prizes / wages (bn) | 4.48 / 3.82 | 4.48 / 3.87 |
| Transfers per season | 90 | 69 |
| Transfer volume per season (M) | 1,254 | 1,010 |
| Renewals not payable, per season | 75 | 87 |
| Clubs in debt | 0.5 | 0.9 |
| Total debt (M) | 0.6 | 0.8 |
| Total debt, season 50 (M) | 1.7 | 0.7 |
| Highest debt of a club, all 50 seasons (M) | 14.0 | 6.9 |
| Clubs under 18 players | 4.6 | 7.2 |
| Of which D1 / D2 | 1.4 / 3.2 | 1.7 / 5.5 |
| Clubs under 14 players | 1.4 | 2.3 |
| Clubs under 18 players, seasons 41–50 | 5.5 | 8.0 |
| Clubs with 18 or more players, balanced | 239.0 | 233.1 |
| Clubs with 23 players or more | 179.7 | 167.5 |
| Relegated clubs with wages above prizes, first D2 season | 41% | 45% |
| Relegated clubs back in D1 at once | 57% | 54% |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Before | New players |
|---|---|---|
| Clubs under 18 players | 4.2 / 4.4 / 5.0 / 4.8 | 7.7 / 6.2 / 7.4 / 7.6 |
| Clubs in debt | 0.4 / 0.3 / 0.6 / 0.5 | 1.0 / 0.8 / 0.9 / 0.8 |
| Total debt (M) | 0.1 / 1.5 / 0.4 / 0.4 | 0.7 / 1.1 / 0.4 / 0.8 |

## Open: short squads and fewer transfers

Both move with wages, not with cash. Season by season, transfers fall when total wages rise (correlation −0.84) and do not follow the cash surplus. Short squads are mostly in D2 and usually last one season. The recalibrated salary requests answer this: see [`phase-b-salary-curve.md`](phase-b-salary-curve.md).

## Limits

- One run per seed.
- Results come from the neutral seeded match model, not the certified match adapter.
