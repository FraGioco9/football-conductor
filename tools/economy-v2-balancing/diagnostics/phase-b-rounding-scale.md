# ECOV2 Phase B — $CC rounding scale

Diagnostic evidence for Phase C: not certification, not parameter approval. The scale of [`cc-rounding.md`](../../../docs/cc-rounding.md) (#1231) is in the calibration engine since `00e8b1f0`. It has been part of the baseline since the owner decision of 27 Dec 2026: the right-hand column below was the baseline until the cash surplus rule joined it the same day, see [`phase-b-cash-surplus.md`](phase-b-cash-surplus.md).

**Result: the scale does not visibly change the economy. Most differences are within the spread between seeds; short squads are slightly fewer on all four.**

## What changed in the engine

- Salaries, from 100,000 CC up: finer steps below 1M, coarser steps from 1M. Below 100,000 CC the steps are the same as before.
- Sale prices: the agreed price is on the scale. When no amount on the scale lies between the two limits, there is no sale.
- Prizes: no change, the baseline tables were already on the scale. A test keeps them there.
- C1 `config.js`, percentages, instalments, balances and debts: no change.

## Run

Engine at `00e8b1f0`, 50 seasons, 4/4 seeds completed. Issuance is exact, the cash identity holds in every season and no club falls below 11 players. The previous baseline column is the campaign with the relegation-risk rule in [`phase-b-round-prizes.md`](phase-b-round-prizes.md), not run again.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Previous baseline | With the scale |
|---|---:|---:|
| Clubs in debt | 2.3 | 2.2 |
| Total debt (M) | 3.6 | 3.4 |
| Total debt, season 50 (M) | 7.5 | 10.1 |
| Debt spells, all seasons and seeds | 181 | 186 |
| Spells of 10+ seasons | 5 | 2 |
| Clubs under 18 players | 30.5 | 28.5 |
| Clubs under 14 players | 9.2 | 8.5 |
| Clubs that cannot fill every formation role | 74.6 | 73.5 |
| Renewals not payable, per season | 94.2 | 91.4 |
| Mean suitability | 72.89 | 72.86 |
| Mean strength, D1 | 82.38 | 82.41 |
| Mean strength, D2 | 71.8 | 71.8 |
| Transfers per season | 41.7 | 41.6 |
| Wages paid per season (bn) | 4.03 | 4.05 |
| Total cash (bn) | 12.1 | 11.6 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Previous baseline | With the scale |
|---|---|---|
| Clubs in debt | 2.2 / 1.9 / 2.5 / 2.5 | 2.6 / 2.0 / 2.0 / 2.1 |
| Total debt (M) | 2.7 / 2.3 / 4.1 / 5.5 | 3.7 / 2.5 / 4.0 / 3.3 |
| Total debt, season 50 (M) | 8.4 / 2.7 / 4.1 / 14.7 | 4.1 / 12.3 / 19.1 / 5.0 |
| Clubs under 18 players | 32.2 / 29.4 / 30.0 / 30.3 | 27.3 / 28.3 / 28.7 / 29.8 |
| Total cash (bn) | 12.8 / 11.4 / 12.8 / 11.3 | 11.9 / 11.7 / 11.6 / 11.1 |

## Limits

- One run per seed. A changed amount alters every later choice, so small differences cannot be attributed to the scale itself.
- Season 50 falls in a debt wave on two seeds. On 1268400334 debt grows from 1M to 19M in the last four seasons, 11M of it in one D2 club; the run ends there, so how that wave closes is unknown. The previous baseline has waves of similar size, up to 18.7M.
