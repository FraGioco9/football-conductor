# ECOV2 Phase B — transfer market and forced sales

Diagnostic evidence for Phase C: not certification, not parameter approval. On 22 Dec 2026 the owner made the transfer market with forced sales part of the calibration baseline. Later that day, after the fifty-season trial below, the C1 contract rules, replacement sales, shorter contracts and the release penalty joined it; "baseline" in the tables of this file means the one before that second decision.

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

## Why clubs under pressure do not sell

Replay of the first 14 seasons of the forced-sales arm on the four seeds, with a probe on every player of each club the engine marks as forced to sell. The probe only reads: metrics and club files are byte-identical to the original run. Measured from season 2.

- Of 870 club-seasons under pressure, 415 sold someone and 455 sold nobody.
- In 451 of the 455 the club already had 18 players or fewer. The seller rule keeps `target - 1 - MAX_PAID` = 18 of 23 players, so nobody could be released.
- Demand is not the limit: every one of the 426 blocked tier 3 and 4 clubs had at least one player whom a buyer could afford at the low price.

| Clubs that sold nobody | Tier 3 | Tier 4 |
|---|---:|---:|
| Club-seasons | 209 | 221 |
| With 18 players or fewer | 209 | 217 |
| Players on the roster, mean | 16.1 | 16.4 |
| Players with a buyer, roster minimum ignored | 60% | 52% |
| Wages / expected prizes, median | 1.22 | 1.35 |
| Share of wages paid to the five best-paid players | 75% | 77% |
| Mean age of those five | 31.5 | 31.7 |
| Clubs whose gap one sale would cover (upper bound) | 72 | 102 |
| Clubs whose gap three sales would cover (upper bound) | 144 | 160 |

The roster does not recover: a club that stays under pressure receives exactly one player per season (the free Academy introduction), because paid ones need financial cover, and loses 1.4 to retirement. The club stays below 18 players, keeps its highest salaries and adds debt each season.

Limits:

- The upper bounds use the low price less about 10% for the seller fee, plus the salary saved. They ignore formation roles and buyers competing for the same money.
- Seasons 15–50 were not probed. The estimated share of clubs that do not sell is stable there (66–68%), and 65 of the 94 clubs in debt after season 50 have 19 players or fewer before the next retirements.

## Trial: C1 contract rules, replacement, shorter contracts, release penalty

Ten seasons on the four seeds, engine `ac3b3c6`. All rules were off in the baseline of the time, which repriced every salary every season; both arms below keep the signed salary until expiry or renewal and apply the C1 free-agent rules (`fixedContracts`, described in `forward-calibration.mjs`). The last arm adds `replacementSales` and `contractExits`.

Means per seed, season 10:

| | Baseline | C1 contracts | C1 contracts + three rules |
|---|---:|---:|---:|
| Clubs in debt | 31.8 | 22.3 | 13.5 |
| Total debt (M) | 247.3 | 131.1 | 94.5 |
| Season wages (M) | 4,599 | 4,322 | 4,339 |
| Total cash (M) | 4,870 | 6,402 | 6,343 |
| Tier 3 clubs in debt | 21.9% | 14.8% | 8.6% |
| Tier 4 clubs in debt | 15.4% | 10.9% | 7.6% |
| Mean suitability | 73.47 | 73.93 | 73.83 |

Debt by seed at season 10 (M):

| Seed | Baseline | C1 contracts | C1 contracts + three rules |
|---|---:|---:|---:|
| 52841542 | 241 | 64 | 129 |
| 3943702941 | 171 | 136 | 57 |
| 1268400334 | 302 | 183 | 108 |
| 1100082976 | 276 | 142 | 85 |

- In ten seasons per seed the last arm has 39 replacement sales and 1.75 releases with the penalty.
- About 1,300 contracts lapse per seed and nearly all those players sign again; about five are free at the end of season 10.
- Debt still rises in most seasons, so ten seasons do not show whether it settles.
- Fewer clubs are in debt on every seed; on 52841542 the three rules leave more total debt than C1 contracts alone.
- Simplifications: renewals are all signed at the season's close, the 24-hour auction is a sequence of club turns, and the test of whether a salary is worth paying approximates the C1 AI score.

Checks: cash, debt and issuance identities hold in every season; with the rules off, four seasons on seed 52841542 are byte-identical to the baseline.

### Fifty seasons

C1 contracts plus the three rules, same engine and seeds, 4/4 runs completed. The first ten seasons are byte-identical to the ten-season trial. Means per seed. **Calibration baseline since 22 Dec 2026 (owner decision)**; the engine defaults reproduce the first three seasons on seeds 52841542 and 1268400334.

| | Baseline | C1 contracts + three rules |
|---|---:|---:|
| Clubs in debt, mean of seasons 11–50 | 31.8 | 19.6 |
| Clubs in debt, mean of seasons 36–50 | 30.0 | 16.6 |
| Clubs in debt, season 50 | 23.5 | 29.3 |
| Total debt, mean of seasons 11–50 (M) | 567.9 | 184.9 |
| Total debt, season 50 (M) | 679.3 | 275.8 |
| Total cash, season 50 (M) | 5,241 | 8,370 |
| Spells in debt over 10 seasons (all four seeds) | 122 | 67 |
| Tier 1 / 2 / 3 / 4 / 5 in debt, mean of seasons 11–50 | 1.6 / 12.3 / 19.7 / 14.1 / 3.0% | 0.0 / 1.6 / 8.4 / 10.2 / 8.2% |
| Different champions per first division | 6.7 | 7.5 |

- Debt moves in waves instead of growing steadily: mean total debt is 72M at season 20, 333M at 32, 134M at 45 and 276M at 50. The run ends on a rising wave, which is why season 50 alone has more clubs in debt than the baseline.
- Tier 5 is worse than the baseline.
- Rosters: 9–17% of clubs are below 18 players at the seasons sampled from 10 to 50; 1794 of 51,200 club-seasons are below 15 and 16 below 11, too few for a starting eleven.
- Unsigned free agents rise from almost none to 40–78 per seed in the last seasons.
- Over 50 seasons per seed: 553 replacement sales, 69 releases, 1.9M of penalties.

## Roster floor of 18 (trial, not in the baseline)

> The rule has since been revised by owner decision: no Academy purchase on credit; after its own four paid places a club claims players from other clubs' Academies at the same price; a club may stay below 18 only in an emergency. The table below is for the earlier version.
>
> First revised version, "emergency" = the coverage guard allows no option, ten seasons on the four seeds: 86 clubs below 18 at season 10 (baseline 106), smallest roster 13, 13.3 clubs in debt per seed, total debt 101.4M, 51 Academy and 3 free-agent emergency signings, no claim from another club's Academy. In 150 of the 242 club-seasons below 18 the club started the season without debt, so the guard alone is too strict a test of an emergency.
>
> Second revised version, in which a club without debt whose expected prizes still pay its wages must also refill: PENDING.

Ten seasons on the four seeds with `rosterFloor:18`, off by default. A club below 18 players refills to 18 with free agents or Academy players, lower tiers included, whether or not it is in debt. Once it is no longer under pressure it sells the emergency signings below its own tier's Academy band. The full rule is in `forward-calibration.mjs`.

Means per seed at season 10, unless stated:

| | Baseline | Roster floor |
|---|---:|---:|
| Clubs below 18 players (all four seeds, of 1,024) | 106 | 0 |
| Smallest roster | 12 | 18 |
| Clubs in debt | 13.5 | 21.3 |
| Total debt (M) | 94.5 | 141.1 |
| Tier 3 / 4 / 5 clubs in debt | 8.6 / 7.6 / 0.0% | 12.1 / 12.2 / 3.1% |
| Total cash (M) | 6,343 | 6,358 |
| Mean suitability | 73.83 | 73.60 |

- Clubs in debt rise on every seed; total debt rises on three and falls on 1268400334 (108M to 95M).
- Emergency signings over ten seasons, all seeds: 270 Academy players, 258 of them from a lower tier, and 10 free agents. Few free agents are available in these seasons.
- 30 weak players are sold, at 0.91M on average. 130 are still held after the season 10 market: 92 by clubs still under pressure, 27 because the club has 18 players and cannot afford an own-tier replacement, 11 because the formation needs their role. None lacks a buyer alone.
- Assumptions to confirm: at most four paid introductions a season, as in C1; when nothing is affordable the club takes the option with the lowest first-year cost; an Academy price the club has no cash for becomes a debt at the season's close (18.2M per seed over ten seasons). C1 has no Academy purchase on credit.
- Ten seasons do not show whether the extra debt settles.

Checks: cash, debt and issuance identities hold in every season; with the rule off, three seasons on seeds 52841542 and 1268400334 are byte-identical to the baseline.

## Open points for Phase C

- With the current baseline: rosters too short for a starting eleven, more tier 5 clubs in debt, debt waves and late unsigned free agents (see Fifty seasons). A roster floor of 18 fixes the short rosters but puts more clubs in debt in the ten-season trial; adopting it needs an owner decision.
- The two points below were measured before the contract rules.
- About two in three club-seasons that look under pressure end with no forced sale (3,430 of 5,232, estimated from season-end data). The cause is the roster minimum, see above. Changing that rule needs an owner decision.
- Total debt still rises slightly in the second half, and some debts last for decades.
- Neutral seeded results, not the certified match adapter.
