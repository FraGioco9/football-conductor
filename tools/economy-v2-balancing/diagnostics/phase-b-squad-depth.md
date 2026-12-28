# ECOV2 Phase B — tens prizes and squad depth

Diagnostic evidence for Phase C: not certification, not parameter approval. Both changes have been part of the baseline since the owner decision of 27 Dec 2026. `prizes:'round'` with `squadDepth:false` restores the previous baseline. The right-hand column below was the baseline until the cash reserve of two seasons, adopted on 28 Dec 2026: see [`phase-b-cash-surplus.md`](phase-b-cash-surplus.md#reserve-of-two-seasons).

**Result: on all four seeds, balanced squads of 18 or more go from about 150 to about 234 of 256 clubs, and clubs under 18 players from 29 to 7. The price is slightly weaker squads at the bottom of D2 and a little more idle cash.**

## Rules

**Prizes.** Same totals (500M and 50M per nation), guaranteed amounts (7M and 1M) and cups; rounder amounts by final rank:

- D1: 100 / 80 / 65 / 50 / 40 / 30 / 25 / 20 / 15 / 14 / 13 / 12 / 11 / 10 / 8 / 7M
- D2: 8 / 7 / 6 / 5 / 4 / 3.2 / 2.7 / 2.3 / 2 / 1.8 / 1.6 / 1.5 / 1.4 / 1.3 / 1.2 / 1M

**Squad depth.** A balanced squad has at least 2 goalkeepers, 6 defenders, 6 midfielders and 4 forwards.

- Up to 18, an obligation: a club that is under 18 or unbalanced and has no money for it offers its most valuable player, even a starter, and at once takes youngsters for the short departments. If nobody buys, it offers the next one.
- From 18 to 23, a goal: the club uses its own money first and may take youngsters from a cheaper tier. It may sell one starter only if the proceeds bring at least two players.
- At most two such sales per club and season, never below the calculator's low price. Clubs in debt are excluded: their own rule applies.
- The other limits stay: nothing on credit, and wages within what the club can pay.

## Runs

- New baseline: engine at `77718c08` with both options on, 50 seasons, 4/4 seeds completed. With both as defaults, the first five seasons are identical on the two seeds checked.
- Previous baseline: the one-half campaign in [`phase-b-cash-surplus.md`](phase-b-cash-surplus.md). With both options off, the engine reproduces it.
- Issuance is exactly 4.880bn in every season. No club falls below 11 players, is without a goalkeeper or has negative cash.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Previous baseline | New baseline |
|---|---:|---:|
| Clubs with 18 or more players, balanced | 150.5 | 233.8 |
| Clubs with 18 or more players, unbalanced | 76.4 | 14.9 |
| Clubs under 18 players | 29.1 | 7.4 |
| Clubs under 18 players, D1 / D2 | 6.4 / 22.7 | 1.2 / 6.2 |
| Clubs under 14 players | 9.2 | 3.3 |
| Clubs with 23 or more players | 117.7 | 175.0 |
| Clubs that cannot fill every formation role | 72.8 | 64.4 |
| Clubs in debt | 2.2 | 1.7 |
| Total debt (M) | 3.0 | 4.5 |
| Total debt, season 50 (M) | 4.2 | 2.1 |
| Total cash (bn) | 9.0 | 9.5 |
| Total cash, season 50 (bn) | 10.1 | 11.5 |
| Cash held by D1 / D2 (bn) | 8.5 / 0.5 | 8.9 / 0.6 |
| Transfers per season | 65.6 | 85.0 |
| Transfer volume per season (M) | 816 | 1,124 |
| Renewals not payable, per season | 91.7 | 68.8 |
| Wages due per season (bn) | 4.09 | 4.01 |
| Mean suitability | 72.85 | 71.20 |
| Mean strength, D1 / D2 | 82.38 / 71.67 | 82.53 / 71.48 |
| Mean strength, weakest quarter of D2 | 66.57 | 66.20 |
| Strength of the weakest club | 58.9 | 57.5 |
| Different clubs in the world's top 8 by strength, per seed | 33.5 | 35.8 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Previous baseline | New baseline |
|---|---|---|
| Clubs with 18 or more players, balanced | 149 / 151 / 153 / 149 | 233 / 234 / 233 / 235 |
| Clubs under 18 players | 29.0 / 30.4 / 28.7 / 28.2 | 8.1 / 7.8 / 8.0 / 5.7 |
| Clubs in debt | 2.3 / 2.9 / 1.7 / 2.2 | 1.8 / 1.7 / 2.6 / 0.9 |
| Total debt (M) | 2.2 / 5.9 / 1.8 / 2.1 | 4.3 / 3.4 / 7.9 / 2.3 |
| Total cash (bn) | 9.2 / 8.8 / 9.2 / 8.8 | 9.5 / 9.5 / 9.7 / 9.4 |
| Transfers per season | 66 / 65 / 68 / 64 | 83 / 85 / 88 / 84 |

The rule makes 12.8 sales per season under the obligation and 0.6 under the goal, 171M in all; 99% of the players sold are starters. About 50 youngsters per season come from a cheaper tier.

## Limits

- One run per seed. The two changes were tested together, so their separate effects are not known.
- About 22 clubs per season are still short or unbalanced, mostly in D2: nobody buys the players they offer, or wages are at the limit.
- Average debt rises on three seeds of four, although fewer clubs are in debt.
- Total cash is higher than before on all four seeds.
- Mean suitability falls because squads hold more youngsters; the weakest D2 clubs lose some strength.
- Results come from the neutral seeded match model, not the certified match adapter.
