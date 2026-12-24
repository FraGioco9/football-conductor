# ECOV2 Phase B — early sales of players the club cannot renew

Diagnostic evidence for Phase C: not certification, not parameter approval. The rule is an option of the calibration engine (`earlySales:true`), off by default and not part of the baseline.

**Result: almost no effect. Recommendation: do not adopt.**

## Rule

A club offers a player in his last contract season when it expects not to be able to pay his renewal at the next opening, without waiting for debt. It asks the calculator's low price or, if higher, what he is worth to it this season alone. Formation roles stay protected. At the roster minimum the sale must also pay for an own-tier Academy replacement. Buyers follow the ordinary market rules. No debt is cancelled and no money is created.

## Runs

- Engine at `beb7977`, prizes `B-overlap`, 50 seasons, 4/4 seeds completed. Issuance is exactly 4.880bn and the cash and debt identities hold in all 200 seasons. No club falls below 11 players.
- The campaign ran on a copy of the engine that only adds logging. Its first six seasons on seed 52841542 are identical to the committed engine.
- With the option off, the first four seasons of trial B on seed 52841542 are reproduced exactly.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated. "B" is the distribution `B-overlap` (in the baseline since 24 Dec 2026), not the earlier prize curve B.

| | Baseline | B | B + early sales |
|---|---:|---:|---:|
| Clubs in debt | 11.7 | 18.4 | 17.0 |
| Total debt (M) | 48.8 | 74.4 | 73.7 |
| Total debt, season 50 (M) | 81.8 | 89.1 | 107.5 |
| Debt spells, all seasons and seeds | 796 | 976 | 1,011 |
| Spells of 10+ seasons | 20 | 54 | 49 |
| Clubs under 18 players | 23.8 | 33.7 | 32.2 |
| Renewals not payable, per season | 25.7 | 30.3 | 29.9 |
| Mean suitability | 73.08 | 72.82 | 72.83 |
| Total cash (bn) | 8.35 | 10.10 | 10.05 |

Mean debt by seed, B then B + early sales: 48.7 → 55.6, 98.2 → 102.0, 71.5 → 77.5, 79.2 → 59.5M. Three seeds of four are worse, so the small differences in the means are not evidence of a benefit.

## Why it does not work

Seasons 11–50, four seeds: 71 early sales, about 5.8M a season per seed, against 4,787 players lost because the renewal was not payable.

1. **Clubs rarely foresee the loss.** Only 277 of the 4,787 (6%) had been expected the season before.
2. **Expected leavers rarely sell.** Of those left unsold after the market, 686 were needed in the formation, 390 had buyers without the cash or wage room, 248 had no buyer at the price.

A 16-season replay on the four seeds (identical to the campaign) recorded both sides of the forecast:

- The forecast counts today's cash as available next season, although this season's wages use part of it. In clubs that missed a loss and stayed in their division, mean prizes expected fell from 9.1 to 6.9M and the reserve net of debt from 4.1 to −0.4M, with wages about level (9.9 to 10.2M).
- 282 of the 472 club-seasons with an unpayable renewal already had wages above expected prizes the season before.
- 445 of the 472 were already at the market's roster minimum (four below their usual size), where a sale must also pay for a replacement.
- Subtracting this season's expected shortfall from the reserve would raise the players covered from 157 to 440 of 1,068, but four warnings in five would be false (806 of 992 club-seasons). This was computed on the recorded data, not simulated.

The problem is upstream: these clubs carry wages their prizes do not cover, with rosters already too small to sell from.

## Limits

- One trial, with one definition of "expects not to be able to pay".
- The replay covers seasons 1–16; the causes may weigh differently later.
