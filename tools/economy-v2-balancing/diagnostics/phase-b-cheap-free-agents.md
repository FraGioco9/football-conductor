# ECOV2 Phase B — cheap free agents for short squads

Diagnostic evidence for Phase C: not certification, not parameter approval. The rule has been part of the baseline since the owner decision of 28 Dec 2026. `freeDepth:false` restores the previous baseline. The C1 `config.js` is unchanged. The column "With the rule" below was the baseline until the reserve quality rule, adopted on 29 Dec 2026: see [`phase-b-reserve-quality.md`](phase-b-reserve-quality.md).

**Result: clubs under 18 players go from 10.8 to 6.9 per season, on all four seeds, and very few stay short for long. The price is a transfer market about 15% smaller.**

## Why

A club had to keep the money for the youngsters it still missed before signing any free agent. A short club therefore let cheap free agents go, and clubs with 18 players or more signed them. Over seasons 11–24, this blocked 5.2 of the 11.3 short clubs per season.

## The rule

For clubs with fewer than 18 players and no debt:

- They may sign free agents on a season salary of 75,000 CC or less without first keeping the money for youngsters.
- They choose before clubs that already have 18 players, but after clubs under 11. Each signs the cheapest free agent that leaves fewer players missing to a balanced squad.
- The check on wages already due and the limit of expected prizes still apply.

The salary limit was chosen for the trial, and no other value was tested.

## Runs

50 seasons, 4/4 seeds completed, engine at `dc052f41`. The left-hand column is the campaign in [`phase-b-opening-ages.md`](phase-b-opening-ages.md), column "Game ages". Issuance is exactly 4.880bn in every season; no club falls below 11 players, lacks a goalkeeper or has negative cash.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Before | With the rule |
|---|---:|---:|
| Clubs under 18 players | 10.8 | 6.9 |
| Of which D1 / D2 | 1.5 / 9.3 | 1.2 / 5.7 |
| Clubs under 14 players | 3.7 | 2.8 |
| Clubs under 18 players, seasons 41–50 | 14.1 | 9.7 |
| Spells of six seasons or more under 18 players, total | 70 | 9 |
| Clubs with 18 or more players, balanced | 231.6 | 234.7 |
| Clubs with 23 players or more | 174.0 | 170.4 |
| Clubs that cannot fill every formation role | 69.2 | 63.4 |
| Signings under the rule, per season | – | 30.8 |
| Salaries of those signings (M) | – | 0.9 |
| Clubs in debt | 1.9 | 1.3 |
| Total debt (M) | 5.6 | 2.7 |
| Total debt, season 50 (M) | 11.6 | 6.1 |
| Total cash (bn) | 8.8 | 8.3 |
| Transfers per season | 115 | 99 |
| Transfer volume per season (M) | 2,014 | 1,701 |
| Renewals not payable, per season | 82 | 88 |
| Wages due per season (bn) | 4.04 | 4.10 |
| Mean suitability | 70.89 | 71.22 |
| Mean strength, D1 / D2 | 82.56 / 71.44 | 82.62 / 71.77 |
| Mean strength, weakest quarter of D2 | 66.15 | 67.27 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Before | With the rule |
|---|---|---|
| Clubs under 18 players | 8.4 / 10.3 / 11.0 / 13.3 | 6.9 / 6.6 / 7.5 / 6.5 |
| Clubs under 14 players | 2.2 / 3.3 / 3.9 / 5.3 | 2.8 / 2.7 / 3.4 / 2.2 |
| Clubs in debt | 0.9 / 1.6 / 2.1 / 3.1 | 1.5 / 1.2 / 1.7 / 0.9 |
| Total debt (M) | 1.3 / 4.1 / 5.3 / 11.5 | 3.2 / 1.5 / 3.7 / 2.2 |
| Transfers per season | 113 / 115 / 113 / 118 | 92 / 99 / 104 / 104 |
| Total cash (bn) | 8.6 / 8.9 / 8.8 / 8.8 | 8.0 / 8.3 / 8.5 / 8.4 |

## Limits

- One run per seed.
- Short clubs still rise in the last ten seasons, from a lower level.
- On seed 52841542, clubs under 14 players, clubs in debt and total debt are higher than before.
- The cause of the smaller transfer market has not been analysed.
- Results come from the neutral seeded match model, not the certified match adapter.
