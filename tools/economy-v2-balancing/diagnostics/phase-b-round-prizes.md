# ECOV2 Phase B — round prizes

Diagnostic evidence for Phase C: not certification, not parameter approval. The round prizes and the relegation-risk rule have been part of the baseline since the owner decision of 27 Dec 2026. `prizes:'B-overlap'` restores the previous baseline and `relegationRisk:false` leaves the round prizes alone. The right-hand column below was the baseline until the [rounding scale](phase-b-rounding-scale.md) was adopted the same day.

**Result: with the relegation-risk rule, the round prizes do about as well as the previous baseline on debt and better on short squads. Without it, clubs in debt more than double.**

## Prizes

Pools and issuance do not change: 500M per D1, 50M per D2, 360M Sovereign, 120M Federation, 4.880bn a year.

- **Leagues:** one round amount per final rank and no points prize. The guaranteed part is included, so the last place gets nothing on top of it.
- **Cups:** round amounts by round reached, plus the league-phase match prize.
- **Guards:** besides the division's guaranteed prize, a club qualified for a cup counts that cup's first-phase amount, in that season only.
- **Relegation-risk rule (second trial, owner request, 27 Dec 2026):** a D1 club at risk of relegation counts only 1M of league guarantee, as in D2. The prizes paid do not change. At risk is the weaker half of each D1 (8 of 16), by the strength of the best eleven when the season's market opens. The owner asked for the rule; this definition of risk is ours. In the first trial about 98% of the relegated clubs came from the weaker half, by strength during the season.

| M | Guaranteed | Total by rank, 1st to 16th |
|---|---:|---|
| D1 | 7 (was 3.4375) | 101, 81, 64, 51, 40, 32, 25, 20, 16, 13, 12, 11, 10, 9, 8, 7 |
| D2 | 1 (was 0.75) | 8, 6.7, 5.7, 4.8, 4.1, 3.4, 2.9, 2.5, 2.1, 1.8, 1.6, 1.5, 1.4, 1.3, 1.2, 1 |

| M | Champion | Finalist | Semi-final | Quarter-final | Playoff | First phase (guaranteed) | Match win / draw |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sovereign | 75 | 45 | 30 | 15 | 6 | 2 | 1 / 0.5 |
| Federation | 25 | 15 | 10 | 5 | 2.5 | 0.7 | 0.3 / 0.15 |

## Runs

- Round prizes alone: engine at `74f7af5b`. With the relegation-risk rule: `2d98b2fb`. Each ran 50 seasons, 4/4 seeds completed. The previous baseline column is the campaign in [`phase-b-funded-signings.md`](phase-b-funded-signings.md), not run again.
- Issuance is exact and the cash identity holds in every season. No club falls below 11 players.
- With both options off, two seasons on seeds 52841542 and 3943702941 are identical to the previous baseline, and the relegation-risk option leaves the round prizes alone unchanged (two seasons, seed 3943702941).
- Transfer-price gains: the paired simulations were rebuilt, because the original script was not kept. On the previous curve they are mostly within about 10% of the engine's values, and up to 28% away in the least populated or smallest ones. The new curve therefore uses the engine's values plus the measured difference between the two curves, at most 0.6M per point.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Previous baseline | Round prizes alone | With relegation-risk rule |
|---|---:|---:|---:|
| Clubs in debt | 2.7 | 6.3 | 2.3 |
| Total debt (M) | 4.7 | 11.2 | 3.6 |
| Total debt, season 50 (M) | 17.1 | 24.4 | 7.5 |
| Debt spells, all seasons and seeds | 177 | 452 | 181 |
| Spells of 10+ seasons | 3 | 9 | 5 |
| Clubs under 18 players | 34.6 | 40.0 | 30.5 |
| Clubs under 14 players | 11.4 | 16.6 | 9.2 |
| Clubs that cannot fill every formation role | 76.7 | 82.6 | 74.6 |
| Renewals not payable, per season | 110.9 | 140.7 | 94.2 |
| Mean suitability | 72.92 | 72.90 | 72.89 |
| Mean strength, D1 | 82.46 | 82.45 | 82.38 |
| Mean strength, D2 | 71.6 | 71.3 | 71.8 |
| Total cash (bn) | 11.8 | 11.4 | 12.1 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Previous baseline | Round prizes alone | With relegation-risk rule |
|---|---|---|---|
| Clubs in debt | 2.1 / 2.3 / 2.9 / 3.6 | 6.2 / 5.9 / 8.0 / 5.2 | 2.2 / 1.9 / 2.5 / 2.5 |
| Total debt (M) | 2.0 / 3.2 / 6.2 / 7.4 | 8.9 / 8.2 / 21.0 / 6.8 | 2.7 / 2.3 / 4.1 / 5.5 |

## Where debt starts

Clubs entering debt, all seasons and seeds:

| Club | Previous baseline | Round prizes alone | With relegation-risk rule |
|---|---:|---:|---:|
| Just relegated | 43 | 221 | 29 |
| Stayed in D2 | 130 | 192 | 136 |
| Stayed in D1 | 2 | 38 | 15 |
| Just promoted | 2 | 1 | 1 |

- **Relegation is the main channel.** Alone, the round prizes add 178 cases among relegated clubs, two thirds of the increase. Prizes fall from about 8M in D1 to about 5M in D2 in all three runs, and contracts outlast the division. Counting 1M for the clubs at risk removes these cases, with the same prizes paid, so the 7M guarantee is their main cause.
- **The gain on debt over the previous baseline is small.** Debt spells are the same (181 and 177), and seed 52841542 is slightly worse. Short squads improve on all four seeds. The lower average debt is within the spread between seeds.
- **The cup guarantee is not a visible source of debt.** In each trial one relegated club that entered debt had played a cup the season before.

## Limits

- The larger guarantee, the missing points prize and the cup guarantee were tried together; no run isolates one of them.
- Only one definition of risk was tried. A stronger club that is relegated by surprise still counted 7M.
- More D1 clubs enter debt than in the previous baseline (15 cases against 2 in 200 seasons), still very few.
