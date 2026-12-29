# ECOV2 Phase B — signing levels for free agents and purchases

Diagnostic evidence for Phase C: not certification, not parameter approval. The rules have been part of the baseline since the owner decision of 29 Dec 2026. `signingLevels:false` restores the previous baseline. The C1 `config.js` is unchanged. The column "With the rules" below was the baseline until the relegation clause, adopted on 29 Dec 2026: see [`phase-b-relegation-clause.md`](phase-b-relegation-clause.md).

**Result: clubs in debt go from 1.9 to 0.6 and clubs under 18 players from 8.0 to 5.5 per season, on all four seeds. Squad strength, total cash and the number of transfers barely move.**

## Why

A club could sign players far from its own level and from that of its division. A club under 11 players took the cheapest free agent left at any salary, sometimes a veteran star: 78 times in the 200 simulated seasons at more than 1M CC a season, behind most of the heaviest debts (see [`phase-b-reserve-quality.md`](phase-b-reserve-quality.md)).

## The rules

**1. Level.** A free agent or a purchase must not miss the tolerance on both means: the club's squad, and all the players of the same division and country. Means are taken when the market opens.

| Club | Points below | Points above |
|---|---:|---:|
| Elite | 8 | no limit |
| Other D1 clubs | 8 | 10 |
| D2 clubs at or above the division mean | 10 | 12 |
| D2 clubs below the division mean | 12 | 12 |

The reserve minimums (77 / 70 / 61) still apply. Academy youngsters are exempt.

**2. Short squads.** A club under 18 players may take a weaker player only when it can afford no free agent or purchase in level, and never a stronger one.

**3. Under 11 players.** Beyond its means the club takes only free agents on 75,000 CC a season or less; then youngsters its cash pays in full, selling a player if needed; then any free agent, as the last possibility.

## Runs

50 seasons, 4/4 seeds completed, engine at `83241280` with the option on. The left-hand column is the campaign in [`phase-b-reserve-quality.md`](phase-b-reserve-quality.md), column "With the rule". With the new defaults the engine reproduces the first three seasons of this campaign on two seeds, and with `signingLevels:false` those of the previous one on the other two. Issuance is exactly 4.880bn in every season; no club falls below 11 players, lacks a goalkeeper or has negative cash.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Before | With the rules |
|---|---:|---:|
| Clubs in debt | 1.9 | 0.6 |
| Total debt (M) | 4.7 | 0.4 |
| Total debt, season 50 (M) | 1.1 | 2.5 |
| Highest debt of a club, all 50 seasons (M) | 12.9 | 5.5 |
| Longest time in debt, all 50 seasons (seasons) | 16 | 4 |
| Clubs under 18 players | 8.0 | 5.5 |
| Of which D1 / D2 | 1.4 / 6.6 | 1.4 / 4.1 |
| Clubs under 14 players | 3.6 | 1.7 |
| Clubs under 18 players, seasons 41–50 | 8.5 | 6.2 |
| Spells of six seasons or more under 18 players, total | 22 | 4 |
| Clubs with 18 or more players, balanced | 233.0 | 236.8 |
| Clubs with 23 players or more | 171.2 | 174.6 |
| Clubs that cannot fill every formation role | 64.7 | 65.2 |
| Weakest player, tier 1 / 2 / 3 | 71.2 / 62.3 / 55.7 | 72.4 / 62.4 / 55.6 |
| Total cash (bn) | 7.7 | 7.6 |
| Transfers per season | 86 | 87 |
| Transfer volume per season (M) | 1,306 | 1,210 |
| Renewals not payable, per season | 94 | 81 |
| Free agents left without a club, per season | 1.1 | 6.1 |
| Wages due per season (bn) | 4.15 | 4.16 |
| Mean suitability | 71.39 | 71.35 |
| Mean strength, D1 / D2 | 82.60 / 71.73 | 82.67 / 71.74 |
| Mean strength, weakest quarter of D2 | 67.02 | 67.29 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Before | With the rules |
|---|---|---|
| Clubs under 18 players | 6.9 / 9.0 / 8.3 / 7.8 | 5.1 / 6.3 / 5.3 / 5.4 |
| Clubs under 14 players | 2.8 / 4.2 / 3.8 / 3.8 | 1.6 / 1.9 / 1.8 / 1.5 |
| Clubs in debt | 1.3 / 2.4 / 1.9 / 2.2 | 0.4 / 0.7 / 0.6 / 0.5 |
| Total debt (M) | 1.8 / 7.2 / 3.7 / 6.2 | 0.2 / 0.5 / 0.7 / 0.3 |
| Transfers per season | 89 / 82 / 86 / 90 | 85 / 88 / 90 / 83 |
| Total cash (bn) | 7.8 / 7.6 / 7.6 / 7.8 | 7.5 / 7.8 / 7.6 / 7.5 |

- No signing or purchase was above level, and no purchase below it. About five signings per season were below level, all by clubs under 18 players at that moment.
- Emergency signings above 1M CC a season went from 78 to 0. The last possibility and the youngsters paid in cash were never needed; a separate stress test, with six clubs cut to four players, brought all six back to 11 or more by its second season.
- The six debts of 3M CC or more are all D2 clubs that had dropped from D1 one or two seasons earlier, with contracts still running.

## Limits

- One run per seed.
- D1 clubs under 23 players rise from 22.4 to 25.0 per season, because fewer players fit their level.
- The clubs that cannot fill every formation role do not improve.
- Results come from the neutral seeded match model, not the certified match adapter.
