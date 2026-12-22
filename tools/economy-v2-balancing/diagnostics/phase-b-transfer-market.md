# ECOV2 Phase B — transfer market and forced sales

Diagnostic evidence for Phase C: not certification, not parameter approval. On 22 Dec 2026 the owner made the transfer market with forced sales part of the calibration baseline.

- Three arms, all with prize curve B, the same four S0 states and 50 seasons: **static** (no transfers), **free market** (engine `ad166bd`), **forced sales** (engine `63df3b9`). 12/12 runs completed.
- In every season issuance is exactly 4.880bn and the cash and debt identities hold.
- All 10,287 sales in the forced arm (8,198 in the free arm) close inside the calculator's range, rounded to two significant digits. The first ten seasons of the forced arm match a separate ten-season run at `81f408f`.
- **Free market**: a sale happens when it benefits both clubs, at a price inside the range of `economy-v2-standalone/player-price.js`.
- **Forced sales**: a club in debt whose cash plus expected prizes do not cover debt plus wages accepts the calculator's low price for any player it can release, until they do. Roster and role minimums still hold.
- Units: CC. Figures are means of the four seeds unless stated.

## Comparison

| Metric | Static | Free market | Forced sales |
|---|---:|---:|---:|
| Clubs in debt, season 50 (of 256) | 53.5 | 48.8 | 23.5 |
| Clubs in debt, mean of seasons 1–10 | 13.6 | 16.8 | 12.5 |
| Clubs in debt, mean of seasons 11–20 | 37.7 | 43.0 | 32.6 |
| Clubs in debt, mean of seasons 21–35 | 67.1 | 46.5 | 32.9 |
| Clubs in debt, mean of seasons 36–50 | 52.1 | 51.1 | 30.0 |
| Total debt, season 50 | 1.26bn | 1.66bn | 0.68bn |
| Total debt, mean of seasons 21–35 | 1.80bn | 1.30bn | 0.55bn |
| Total debt, mean of seasons 36–50 | 1.42bn | 1.63bn | 0.69bn |
| Total cash, season 50 | 4.66bn | 4.57bn | 5.24bn |
| Debts cleared by the next season | 13.6% | 14.7% | 29.4% |
| Mean spell in debt (seasons) | 6.4 | 6.0 | 3.3 |
| Spells of 10+ seasons (all four seeds) | 293 | 255 | 139 |
| Longest spell (seasons) | 48 | 46 | 43 |
| Different champions per league over 50 seasons | 11.8 | 11.9 | 12.0 |

## By seed: mean clubs in debt, seasons 36–50

| Seed | Static | Free market | Forced sales |
|---|---:|---:|---:|
| 52841542 | 55.7 | 54.0 | 32.9 |
| 3943702941 | 48.5 | 47.4 | 30.4 |
| 1268400334 | 55.6 | 47.8 | 32.1 |
| 1100082976 | 48.7 | 55.3 | 24.7 |

## Forced sales

- 2,898 in total, about 14 per season and seed. Median price 4.5M; 18% were starters.
- Mean club strength by tier at season 50 stays within 0.3 points of the static arm.

## Open points for Phase C

- About two in three club-seasons that look under pressure end with no forced sale (3,430 of 5,232). This is estimated from season-end data, not from the engine's own test. Most are tier 3 and 4 clubs. The cause, no buyer or no player that can be released, has not been measured.
- Total debt still rises slightly in the second half, and some debts last for decades.
- Neutral seeded results, not the certified match adapter.
