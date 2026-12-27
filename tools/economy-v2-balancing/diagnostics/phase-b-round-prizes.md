# ECOV2 Phase B — round prizes

Diagnostic evidence for Phase C: not certification, not parameter approval. **Not part of the baseline**: `prizes:'round'` is off by default and awaits an owner decision.

**Result: debt more than doubles on all four seeds and short squads increase. The larger D1 guarantee is the likely cause: clubs commit more wages, then are relegated.**

## Prizes

Pools and issuance do not change: 500M per D1, 50M per D2, 360M Sovereign, 120M Federation, 4.880bn a year.

- **Leagues:** one round amount per final rank and no points prize. The guaranteed part is included, so the last place gets nothing on top of it.
- **Cups:** round amounts by round reached, plus the league-phase match prize.
- **Guards:** besides the division's guaranteed prize, a club qualified for a cup counts that cup's first-phase amount, in that season only.

| M | Guaranteed | Total by rank, 1st to 16th |
|---|---:|---|
| D1 | 7 (was 3.4375) | 101, 81, 64, 51, 40, 32, 25, 20, 16, 13, 12, 11, 10, 9, 8, 7 |
| D2 | 1 (was 0.75) | 8, 6.7, 5.7, 4.8, 4.1, 3.4, 2.9, 2.5, 2.1, 1.8, 1.6, 1.5, 1.4, 1.3, 1.2, 1 |

| M | Champion | Finalist | Semi-final | Quarter-final | Playoff | First phase (guaranteed) | Match win / draw |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sovereign | 75 | 45 | 30 | 15 | 6 | 2 | 1 / 0.5 |
| Federation | 25 | 15 | 10 | 5 | 2.5 | 0.7 | 0.3 / 0.15 |

## Runs

- Engine at `74f7af5b`, 50 seasons, 4/4 seeds completed. The baseline column is the campaign in [`phase-b-funded-signings.md`](phase-b-funded-signings.md), not run again.
- Issuance is exact and the cash identity holds in every season. No club falls below 11 players.
- With the option off, two seasons on seeds 52841542 and 3943702941 are identical to the baseline.
- Transfer-price gains: the paired simulations were rebuilt, because the original script was not kept. On the baseline curve they are mostly within about 10% of the engine's values, and up to 28% away in the least populated or smallest ones. The new curve therefore uses the engine's values plus the measured difference between the two curves, at most 0.6M per point.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Baseline | Round prizes |
|---|---:|---:|
| Clubs in debt | 2.7 | 6.3 |
| Total debt (M) | 4.7 | 11.2 |
| Total debt, season 50 (M) | 17.1 | 24.4 |
| Debt spells, all seasons and seeds | 177 | 452 |
| Spells of 10+ seasons | 3 | 9 |
| Clubs under 18 players | 34.6 | 40.0 |
| Clubs under 14 players | 11.4 | 16.6 |
| Clubs that cannot fill every formation role | 76.7 | 82.6 |
| Renewals not payable, per season | 110.9 | 140.7 |
| Mean suitability | 72.92 | 72.90 |
| Mean strength, D2 | 71.6 | 71.3 |
| Total cash (bn) | 11.8 | 11.4 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

- Clubs in debt: 2.1 → 6.2, 2.3 → 5.9, 2.9 → 8.0, 3.6 → 5.2.
- Total debt (M): 2.0 → 8.9, 3.2 → 8.2, 6.2 → 21.0, 7.4 → 6.8.

## Where the new debt starts

Clubs entering debt, all seasons and seeds:

| Club | Baseline | Round prizes |
|---|---:|---:|
| Just relegated | 43 | 221 |
| Stayed in D2 | 130 | 192 |
| Stayed in D1 | 2 | 38 |
| Just promoted | 2 | 1 |

- **Relegated clubs explain two thirds of the increase.** Their mean prizes go from about 8M in D1 to about 5M in D2, as before. With 7M guaranteed instead of 3.4M the signing check lets them commit more, and contracts outlast the division.
- **The cup guarantee is not a visible source of debt.** Of the 221 relegated clubs that entered debt, one had played a cup the season before. Every cup club in these runs was in D1.

## Limits

- The larger guarantee, the missing points prize and the cup guarantee were tried together; no run isolates one of them.
- Total debt falls slightly on one seed; the number of clubs in debt rises on all four.
