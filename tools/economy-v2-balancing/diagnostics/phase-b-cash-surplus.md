# ECOV2 Phase B — cash surplus

Diagnostic evidence for Phase C: not certification, not parameter approval. The rule has been part of the baseline since the owner decision of 27 Dec 2026; `cashSurplus:false` turns it off. The right-hand column below is the current baseline.

**Result: rich clubs buy more and idle cash falls on all four seeds, with no more debt. Cash still accumulates, more slowly.**

## Rule

A club with no debt keeps three seasons of wages in unlocked cash. It may use one fifth of the rest each season for:

- wages above its expected prizes;
- the part of a transfer price above what the player is worth to it, never above the calculator's high price. This applies only when no purchase pays for itself.

It is one amount for both uses. The other limits stay: money available, squad places, roles and the seller's minimum price. Clubs with debt, clubs below the reserve and season 1 follow the ordinary rules. Prizes and prices do not change.

## Runs

- Engine at `8b1dc1cb` with the rule on, 50 seasons, 4/4 seeds completed. Issuance is exactly 4.880bn, the cash identity holds in every season, and no club falls below 11 players or is without a goalkeeper.
- The previous baseline column is the campaign in [`phase-b-rounding-scale.md`](phase-b-rounding-scale.md), not run again. With the rule off, three seasons on seeds 52841542 and 3943702941 are identical to that campaign.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Previous baseline | Cash surplus |
|---|---:|---:|
| Transfers per season | 41.6 | 58.3 |
| Transfer volume per season (M) | 265 | 651 |
| Total cash (bn) | 11.6 | 9.6 |
| Total cash, season 50 (bn) | 14.2 | 11.0 |
| Cash of the 16 richest clubs (bn) | 6.1 | 4.4 |
| Cash held by D1 / D2 (bn) | 11.0 / 0.5 | 9.0 / 0.5 |
| Clubs in debt | 2.2 | 1.9 |
| Total debt (M) | 3.4 | 1.8 |
| Total debt, season 50 (M) | 10.1 | 6.3 |
| Clubs under 18 players | 28.5 | 30.1 |
| Clubs under 14 players | 8.5 | 8.3 |
| Clubs that cannot fill every formation role | 73.5 | 71.8 |
| Renewals not payable, per season | 91.4 | 90.6 |
| Mean suitability | 72.86 | 72.87 |
| Mean strength, D1 / D2 | 82.41 / 71.79 | 82.41 / 71.79 |
| Strength gap in D1, 16 strongest and 16 weakest clubs | 14.1 | 14.2 |
| Different clubs in the world's top 8 by strength, per seed | 38.5 | 36.0 |
| Wages due per season (bn) | 4.05 | 4.09 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Previous baseline | Cash surplus |
|---|---|---|
| Transfers per season | 41 / 40 / 44 / 41 | 56 / 58 / 59 / 60 |
| Total cash (bn) | 11.9 / 11.7 / 11.6 / 11.1 | 9.3 / 9.8 / 9.7 / 9.5 |
| Clubs in debt | 2.6 / 2.0 / 2.0 / 2.0 | 2.1 / 1.4 / 2.0 / 1.9 |
| Clubs under 18 players | 27.3 / 28.3 / 28.7 / 29.8 | 30.4 / 30.8 / 30.1 / 29.3 |

## How clubs use it

Per season, seasons 11–50:

- 38 clubs have a surplus, 221M in all. They put 136M into prices above their own valuation.
- 15 purchases use it, at 24.6M on average, 9.1M of it above the buyer's valuation. The average player is 28.8 years old with suitability 85.6.
- 36% of the clubs with a surplus make such a purchase. At the end of the market, for 19 clubs the best target still costs more than they may offer, 10 have no squad place left (many because they have just bought) and 8 are stopped by a money limit.
- Of 2,220 cases of a club buying this way in a season, 9 were followed by debt within five seasons.

## Limits

- One run per seed. The short-squad change (+1.6 clubs) goes the other way on one seed.
- The rule does not stop accumulation: from season 40 to 50 total cash still grows by about 230M a season, against 270M before.
- Turnover at the top is slightly lower on all four seeds.
- The reserve of three seasons and the one-fifth share were chosen, not optimised; no other values were tried.
