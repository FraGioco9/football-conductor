# ECOV2 Phase B — cash surplus

Diagnostic evidence for Phase C: not certification, not parameter approval. The rule has been part of the baseline since the owner decision of 27 Dec 2026, first with a share of one fifth and, by a second decision the same day, with one half. `cashSurplus:false` turns it off. The first tables below predate the tens prizes and the squad depth rule ([`phase-b-squad-depth.md`](phase-b-squad-depth.md)). The reserve is two seasons of wages since 28 Dec 2026: see [Reserve of two seasons](#reserve-of-two-seasons). All tables here use the C1 opening ages; the current results are in [`phase-b-opening-ages.md`](phase-b-opening-ages.md).

**Result of the share: with one half, rich clubs buy more and idle cash falls on all four seeds. Debt rises slightly, almost all on one seed.**

## Rule

A club with no debt keeps two seasons of wages in unlocked cash (three in the trials of the share below). It may use one half of the rest each season for:

- wages above its expected prizes;
- the part of a transfer price above what the player is worth to it, never above the calculator's high price. This applies only when no purchase pays for itself.

It is one amount for both uses. The other limits stay: money available, squad places, roles and the seller's minimum price. Clubs with debt, clubs below the reserve and season 1 follow the ordinary rules. Prizes and prices do not change.

## Runs

- One half: engine at `c7e947e0` with only `SURPLUS_SHARE` changed from 5 to 2, 50 seasons, 4/4 seeds completed. One fifth: engine at `8b1dc1cb` with the rule on, 50 seasons, 4/4 seeds.
- In both, issuance is exactly 4.880bn, the cash identity holds in every season, and no club falls below 11 players or is without a goalkeeper.
- The column without the rule is the campaign in [`phase-b-rounding-scale.md`](phase-b-rounding-scale.md), not run again.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Without the rule | One fifth | One half |
|---|---:|---:|---:|
| Transfers per season | 41.6 | 58.3 | 65.6 |
| Transfer volume per season (M) | 265 | 651 | 816 |
| Total cash (bn) | 11.6 | 9.6 | 9.0 |
| Total cash, season 50 (bn) | 14.2 | 11.0 | 10.1 |
| Cash of the 16 richest clubs (bn) | 6.1 | 4.4 | 4.1 |
| Cash held by D1 / D2 (bn) | 11.0 / 0.5 | 9.0 / 0.5 | 8.5 / 0.5 |
| Clubs in debt | 2.2 | 1.9 | 2.2 |
| Total debt (M) | 3.4 | 1.8 | 3.0 |
| Total debt, season 50 (M) | 10.1 | 6.3 | 4.2 |
| Clubs under 18 players | 28.5 | 30.1 | 29.1 |
| Clubs under 14 players | 8.5 | 8.3 | 9.2 |
| Clubs that cannot fill every formation role | 73.5 | 71.8 | 72.8 |
| Renewals not payable, per season | 91.4 | 90.6 | 91.7 |
| Mean suitability | 72.86 | 72.87 | 72.85 |
| Mean strength, D1 / D2 | 82.41 / 71.79 | 82.41 / 71.79 | 82.38 / 71.67 |
| Strength gap in D1, 16 strongest and 16 weakest clubs | 14.1 | 14.2 | 14.4 |
| Different clubs in the world's top 8 by strength, per seed | 38.5 | 36.0 | 33.5 |
| Wages due per season (bn) | 4.05 | 4.09 | 4.09 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Without the rule | One fifth | One half |
|---|---|---|---|
| Transfers per season | 41 / 40 / 44 / 41 | 56 / 58 / 59 / 60 | 66 / 65 / 68 / 64 |
| Total cash (bn) | 11.9 / 11.7 / 11.6 / 11.1 | 9.3 / 9.8 / 9.7 / 9.5 | 9.2 / 8.8 / 9.2 / 8.8 |
| Clubs in debt | 2.6 / 2.0 / 2.0 / 2.0 | 2.1 / 1.4 / 2.0 / 1.9 | 2.3 / 2.9 / 1.7 / 2.2 |
| Clubs under 18 players | 27.3 / 28.3 / 28.7 / 29.8 | 30.4 / 30.8 / 30.1 / 29.3 | 29.0 / 30.4 / 28.7 / 28.2 |

## How clubs use it

Per season, seasons 11–50:

| | One fifth | One half |
|---|---:|---:|
| Clubs with a surplus | 38 | 33 |
| Amount they may use (M) | 221 | 397 |
| Put into prices above their own valuation (M) | 136 | 259 |
| Purchases that use it | 15 | 20 |
| Average price of those purchases (M) | 24.6 | 26.0 |
| Average age of the players bought | 28.8 | 30.4 |
| Average suitability of the players bought | 85.6 | 85.7 |
| Clubs with a surplus that make such a purchase | 36% | 48% |
| Cases followed by debt within five seasons | 9 of 2,220 | 10 of 2,528 |

With one half, at the end of the market the best target still costs more than they may offer for 14 clubs, 10 have no squad place left (many because they have just bought) and 9 are stopped by a money limit.

## Reserve of two seasons

Second trial, on top of the tens prizes and the squad depth rule. **The reserve is two seasons of wages instead of three since the owner decision of 28 Dec 2026**; the share stays one half. The right-hand column was the baseline until the change of opening ages.

**Result: total cash falls by 12% and transfers rise by 25%, on all four seeds. Squads and strength gaps barely change. Purchases above the club's own valuation are for older players, and debt is slightly higher.**

Runs: engine at `37c04435` with only `SURPLUS_RESERVE` changed from 3 to 2, 50 seasons, 4/4 seeds completed. With the new default, the first five seasons are identical on the two seeds checked. The left-hand column is the campaign in [`phase-b-squad-depth.md`](phase-b-squad-depth.md). Issuance is exactly 4.880bn in every season, and no club falls below 11 players or has negative cash.

Means over seasons 11–50 and the four seeds, unless stated.

| | Three seasons | Two seasons |
|---|---:|---:|
| Total cash (bn) | 9.5 | 8.4 |
| Total cash, season 50 (bn) | 11.5 | 10.5 |
| Cash held by D1 / D2 (bn) | 8.9 / 0.6 | 7.8 / 0.6 |
| Cash of the 16 richest clubs (bn) | 4.1 | 3.5 |
| Transfers per season | 85.0 | 106.0 |
| Transfer volume per season (M) | 1,124 | 1,418 |
| Clubs in debt | 1.7 | 1.9 |
| Total debt (M) | 4.5 | 6.7 |
| Total debt, season 50 (M) | 2.1 | 2.7 |
| Clubs with 18 or more players, balanced | 233.8 | 234.8 |
| Clubs under 18 players | 7.4 | 7.5 |
| Clubs that cannot fill every formation role | 64.4 | 64.0 |
| Renewals not payable, per season | 68.8 | 72.0 |
| Wages due per season (bn) | 4.01 | 4.01 |
| Mean suitability | 71.20 | 71.06 |
| Mean strength, D1 / D2 | 82.53 / 71.48 | 82.46 / 71.37 |
| Strength gap in D1, 16 strongest and 16 weakest clubs | 15.5 | 15.6 |
| New clubs among the 16 strongest, per season | 3.8 | 3.5 |
| Clubs with a surplus | 48 | 99 |
| Amount they may use (M) | 496 | 892 |
| Put into prices above their own valuation (M) | 292 | 477 |
| Purchases that use it | 20 | 39 |
| Average price of those purchases (M) | 30.4 | 23.2 |
| Players aged 31 or older among them | 49% | 56% |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Three seasons | Two seasons |
|---|---|---|
| Total cash (bn) | 9.5 / 9.5 / 9.7 / 9.4 | 8.6 / 8.4 / 8.2 / 8.5 |
| Transfers per season | 83 / 85 / 88 / 84 | 109 / 107 / 101 / 107 |
| Clubs in debt | 1.8 / 1.7 / 2.6 / 0.9 | 2.2 / 1.8 / 1.7 / 1.8 |
| Total debt (M) | 4.3 / 3.4 / 7.9 / 2.3 | 12.0 / 4.4 / 3.9 / 6.7 |

### Cash moves in a wave

Season 50 is close to a peak, so a comparison that starts in a low season overstates the growth. Mean of the four seeds, total cash in bn:

| | Three seasons | Two seasons |
|---|---:|---:|
| First low (seasons 13–16) | 7.8 | 6.9 |
| First peak (seasons 24–27) | 10.8 | 9.5 |
| Second low (seasons 36–37) | 7.6 | 6.5 |
| Second peak (seasons 47–49) | 11.6 | 10.6 |

- The lows do not rise; the second peak is higher than the first. Two cycles are too few to establish a trend.
- The wave follows the generations. While many players retire, clubs buy many youngsters and cash falls; it builds up again afterwards, when Academy spending drops and the young squads are still cheap. The cause is the uneven opening ages: with the game's ages the wave is much smaller ([`phase-b-opening-ages.md`](phase-b-opening-ages.md)).
- D1 earns about 4.5bn a season in prizes and owes about 3.65bn in wages. The reserve does not change this.

## Limits

- One run per seed.
- From season 40 to 50 total cash grows by about 193M a season, against 231M with one fifth and 270M without the rule. Those seasons are the rising part of a wave, so this is not the long-run growth.
- Transfers only move cash between clubs; what leaves the system is the transfer fee. Wages due do not rise from one fifth to one half.
- With one half, 51% of the players bought this way are 31 or older (38% with one fifth), and turnover at the top is lower on three seeds of four.
- The reserve and the share were chosen, not optimised. Tried so far: shares of one fifth and one half, reserves of three and two seasons.
