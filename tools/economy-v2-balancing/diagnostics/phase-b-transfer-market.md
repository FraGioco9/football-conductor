# ECOV2 Phase B — transfer market and forced sales

Diagnostic evidence for Phase C: not certification, not parameter approval. On 22 Dec 2026 the owner made the transfer market with forced sales part of the calibration baseline. Later that day, after the fifty-season trial below, the C1 contract rules, replacement sales, shorter contracts and the release penalty joined it; "baseline" in the first tables means the one before that second decision. On 23 Dec 2026 the owner added four more rules: the roster floor of 18, prizes expected in the current division, renewals only when payable and the eleven-player rule. The relegation parachute stays out. From "Roster floor of 18" on, "baseline" means the one before this last decision; the results of the current one are the last column of "Eleven-player rule, fifty seasons".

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

C1 contracts plus the three rules, same engine and seeds, 4/4 runs completed. The first ten seasons are byte-identical to the ten-season trial. Means per seed. **Calibration baseline since 22 Dec 2026 (owner decision)**; the engine defaults of that date reproduced the first three seasons on seeds 52841542 and 1268400334.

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

## Roster floor of 18 (baseline since 23 Dec 2026)

Ten seasons on the four seeds with `rosterFloor:18`. A club below 18 players refills to 18 with free agents or Academy players, lower tiers included. By owner decision there is no Academy purchase on credit, a club that has used its own four paid places claims players from other clubs' Academies at the same price, and a club may stay below 18 only in an emergency. Once it is no longer under pressure it sells the emergency signings below its own tier's Academy band. The full rule is in `forward-calibration.mjs`.

Emergency means debt, wages above expected prizes, or no option the club can pay for.

Means per seed at season 10, unless stated:

| | Baseline | Earlier version, Academy on credit | Guard only | Current rule |
|---|---:|---:|---:|---:|
| Clubs below 18 players (all four seeds, of 1,024) | 106 | 0 | 86 | 63 |
| Smallest roster | 12 | 18 | 13 | 12 |
| Clubs in debt | 13.5 | 21.3 | 13.3 | 16.5 |
| Total debt (M) | 94.5 | 141.1 | 101.4 | 111.9 |
| Tier 3 / 4 / 5 clubs in debt | 8.6 / 7.6 / 0.0% | 12.1 / 12.2 / 3.1% | 9.0 / 7.3 / 0.0% | 10.2 / 9.9 / 0.0% |
| Total cash (M) | 6,343 | 6,358 | 6,304 | 6,169 |
| Mean suitability | 73.83 | 73.60 | 73.80 | 73.75 |

- "Guard only" lets a club stay short whenever C1's coverage guard allows no option. In 150 of its 242 club-seasons below 18 the club started the season without debt, so the current rule narrows the emergency.
- The 63 clubs below 18 at season 10: 33 have debt, 25 have wages above expected prizes, 5 cannot pay for any option. The number still grows, from 41 at season 8.
- Emergency signings over ten seasons, all seeds: 105 Academy players, 86 of them from a lower tier, and 5 free agents. 18 weak players are sold, at 1.88M on average.
- No club claims a player from another club's Academy in ten seasons, so that part of the rule is not exercised.
- By owner decision a claim uses none of the origin club's four places. Assumption to confirm: the price of a claimed player leaves the system, like a club's own Academy cost, and does not go to the origin club.
- Ten seasons do not show whether the short rosters and the extra debt settle.

Checks: cash, debt and issuance identities hold in every season; with the rule off, three seasons on seeds 52841542 and 1268400334 are byte-identical to the baseline.

## Where the debt comes from (seasons 2–10, four seeds)

A case is a club that starts a season without debt and closes it in debt. Baseline 111 cases, current roster rule 127.

| Mean per case (M) | Baseline | Roster rule |
|---|---:|---:|
| Opening cash | 5.3 | 5.0 |
| Prizes of the season | 7.4 | 6.3 |
| Mean prizes of the previous three seasons | 14.4 | 13.1 |
| Wages | 15.9 | 13.7 |
| Players bought | 0.0 | 0.0 |
| Academy and other costs | 0.0 | 0.5 |

- Prizes fall while signed wages stay. A relegated tier 3–4 club goes from 10.8M to 4.4M of prizes on average, with wages of 6.9M before and 7.4M after (baseline).
- Relegation: 46 of the 111 baseline cases are clubs relegated for that season and 27 were last in D1 two or three seasons before. 14 are longer-standing D2 clubs and 24 are D1 clubs. With the roster rule: 56, 33, 17 and 21.
- A relegated club without debt enters debt in 5.4% of cases, against 1.1% for clubs staying in D2 and 0.5% for clubs in D1 (baseline).
- In 49 of the 111 baseline cases the club was not under pressure when the season started, because the check uses the mean prizes of the last three seasons, D1 included; 30 of them had just been relegated. With the roster rule: 69 of 127, 41 of them just relegated.
- Transfers do not cause it. With the roster rule, 8 of the 127 cases would have closed without debt but for Academy and other costs.

## Prizes expected in the current division (baseline since 23 Dec 2026)

Option `currentPrizes`. A club counts on the mean prizes earned since it last changed division (three seasons at most). Right after a change it counts on the average of its new division and club tier in the season just played. Run with the roster rule, ten seasons, four seeds: all complete with the cash and debt identities holding. Values at season 10, cash and debt as means per seed.

| | Baseline | Roster rule | Roster rule + current division |
|---|---:|---:|---:|
| Total debt (M) | 94.5 | 111.9 | 78.4 |
| Clubs in debt per seed | 13.5 | 16.5 | 11.3 |
| Clubs under 18 players, of 1,024 | 106 | 63 | 75 |
| Smallest roster | 12 | 12 | 13 |
| Total cash (M) | 6,343 | 6,169 | 7,079 |
| Mean suitability | 73.83 | 73.75 | 73.58 |
| Relegated clubs entering debt, seasons 2–10 | 46 of 853 | 56 of 852 | 25 of 856 |
| Promoted clubs entering debt, seasons 2–10 | 1 of 815 | 0 of 811 | 5 of 833 |

- More contracts lapse, as expected when more clubs offer one-season renewals: 7,569 against 5,259 with the roster rule alone.
- Clubs under 18 at season 10: 34 in debt, 35 with wages above expected prizes, 6 unable to pay.
- Debt still grows from season to season (66.3M at season 9, 78.4M at season 10). Ten seasons do not show where it settles.
- Checks: with both options off, three seasons on seeds 52841542 and 1268400334 match the baseline byte for byte. Freeing claims from the origin club's places leaves the roster-rule results unchanged on all four seeds, because no club claimed. In a separate copy where every paid introduction was a claim, two seeds ran ten and eight seasons with the identities holding.

## Fifty seasons with both rules (22 Dec 2026)

Roster rule and current-division prizes together, engine at `24faf0f`, four seeds, all complete with the cash and debt identities holding. The first ten seasons match the ten-season trial byte for byte. Means per seed; the baseline is the existing 50-season run.

| Seasons | Debt (M), baseline / both rules | Clubs in debt | Clubs under 18 | Cash (M) | Mean suitability |
|---|---:|---:|---:|---:|---:|
| 11–20 | 87 / 127 | 14.3 / 12.5 | 42.8 / 22.4 | 6,471 / 7,016 | 73.15 / 72.99 |
| 21–30 | 199 / 211 | 23.9 / 23.2 | 23.3 / 19.6 | 7,777 / 8,589 | 73.51 / 73.65 |
| 31–40 | 277 / 355 | 24.7 / 28.5 | 51.8 / 43.5 | 7,918 / 8,705 | 72.95 / 72.52 |
| 41–50 | 176 / 263 | 15.7 / 17.3 | 22.6 / 18.3 | 8,689 / 10,693 | 73.07 / 72.92 |

- The lower debt seen at season 10 does not last. From season 11 total debt is higher than the baseline in every decade, with about as many clubs in debt.
- Relegated clubs still enter debt less often: 216 of 4,463 against 321 of 4,522.
- Part of the debt can hardly be repaid. At season 50, 24 clubs (18 in the baseline) have been in debt for ten seasons or more and hold 45% of it (39%). BR-3 on seed 1100082976 owes 118M with 12 players, 0.4M of wages and 1.6M of prizes, after 30 seasons in debt.
- Wages move in waves in both runs: with both rules 4.7bn around seasons 26–28, 3.2bn at 38–40, 4.8bn at 50. Debt was highest in seasons 31–40, after the first peak.
- No run of 50 seasons has only one of the two rules, so the higher debt cannot be assigned to either.
- No accepted rule was found for debt a club cannot repay. That is an owner decision.

## Relegation parachute, fifty seasons (23 Dec 2026, trial, not in the baseline)

Option `parachute`, off by default, run together with the two trial rules above. A relegated club receives 50% of the drop between its last D1 prizes (league and cups) and the mean prizes of the D2 clubs that season, then 25% one season later if it is still in D2. D1 league prizes of the same season pay for it, so issuance stays at 4.88bn. The money is locked until the close of the second season: spending checks ignore it, and it covers wages and debts only when ordinary cash falls short. What is left then becomes ordinary cash. A new relegation starts again without adding to the previous parachute. It does not count as expected prizes.

Engine at `39df0d0`, four seeds, all complete with the cash, debt and lock checks holding. Means per seed.

| Seasons | Debt (M), baseline / both rules / + parachute | Clubs in debt | Clubs under 18 | Cash (M) | Mean suitability |
|---|---:|---:|---:|---:|---:|
| 1–10 | 36 / 28 / 15 | 5.7 / 4.7 / 2.7 | 7.6 / 6.7 / 5.1 | 6,850 / 7,305 / 7,315 | 73.31 / 73.16 / 73.14 |
| 11–20 | 87 / 127 / 62 | 14.2 / 12.5 / 8.4 | 42.8 / 22.4 / 19.9 | 6,471 / 7,016 / 7,187 | 73.15 / 72.99 / 73.09 |
| 21–30 | 199 / 211 / 158 | 23.9 / 23.2 / 21.7 | 23.3 / 19.6 / 21.7 | 7,777 / 8,589 / 9,757 | 73.51 / 73.65 / 73.84 |
| 31–40 | 277 / 355 / 264 | 24.6 / 28.4 / 21.9 | 51.8 / 43.5 / 38.3 | 7,918 / 8,705 / 10,598 | 72.95 / 72.52 / 72.45 |
| 41–50 | 176 / 263 / 175 | 15.7 / 17.3 / 12.3 | 22.6 / 18.3 / 16.7 | 8,689 / 10,693 / 12,882 | 73.07 / 72.92 / 73.01 |

- Debt at season 50: 275.8M / 394.7M / 200.7M. By seed, both rules against parachute: 308 to 341, 433 to 168, 353 to 151, 485 to 143. One seed of four ends higher.
- Clubs entering debt in the season after relegation: 321 / 216 / 75 of 4,704. New debt in the first three D2 seasons falls from 571M to 263M per seed; new debt in D1 goes from 773M to 719M, so the lower D1 prizes do not raise it.
- Cost: 115.8M per season on average. Most of it is not needed: about 73% is still there at the unlock and becomes ordinary cash, at least 7% covers wages or debts. Total cash rises further, to 12.7bn at season 50 (10.8bn with both rules, 8.4bn in the baseline).
- Long debts remain: 21 clubs have been in debt for ten seasons or more at season 50 (18 / 24) and hold 62% of the debt (39% / 45%).
- Wage waves remain: 4.4bn a season in 21–30, 3.5bn in 31–40.

Debt that keeps growing for years. Episodes in which a club's debt rises in at least four further seasons make up 44–46% of new debt in all three runs. PT-29 on seed 52841542 earns 2–4M a season and carries a wage bill of 11–15M from season 26 to 39 with 12–18 players; its debt reaches 166M, and the bill drops to 0.9M in one season. Likely cause, read from the code and not traced to a player: a contract that expires is renewed at no less than the old salary whenever the club has no spare player in that role, even in debt. The same role check also blocks the release with a penalty.

- Checks: with the option off, three seasons on seeds 52841542 and 1268400334 match the previous engine byte for byte. The first four seasons of the long run match a separate short run on the same two seeds. The payment rule was tested on relegation, promotion and second relegation.

## Renewals only when payable, with and without the parachute (rule in the baseline since 23 Dec 2026, parachute not)

Option `payableRenewals`. A club's wages, renewals included, must fit in its expected prizes plus the unlocked cash left after its debt. If they do not, expiring players leave, even when their role has no spare or the roster is at its minimum. Contracts still running are not touched. A club left short of a formation role may sign a free agent for it within the same limit, even in debt.

The parachute changes too: it is now new money on top of the D1 (500M), D2 (50M) and cup prizes, and no longer comes out of D1 prizes. In the fifty-season run above it averaged 3.9M in the first payment and 1.9M in the second.

Engine at `b3686f1`, ten seasons, four seeds, all complete with the cash, debt, issuance and lock checks holding. Means per seed; all arms after the baseline include the two earlier trial rules. The parachute-only arm is the first ten seasons of the run above, still paid from D1 prizes.

| Seasons 1–10 | Baseline | Two rules | + parachute only | + renewal rule only | + both |
|---|---:|---:|---:|---:|---:|
| Mean debt (M) | 35.7 | 28.0 | 14.8 | 12.0 | 12.6 |
| Debt at season 10 (M) | 94.5 | 78.4 | 47.5 | 30.1 | 19.9 |
| Clubs in debt at season 10 | 13.5 | 11.3 | 7.3 | 6.5 | 3.8 |
| Relegated clubs entering debt (of 216) | 11.5 | 6.3 | 2.3 | 1.5 | 0.5 |
| Clubs under 18 players, per season | 7.6 | 6.7 | 5.1 | 6.6 | 4.8 |
| Club-seasons under 11, all four seeds | 0 | 0 | 0 | 8 | 9 |
| Smallest roster | 12 | 12 | 12 | 9 | 7 |
| Mean suitability at season 10 | 73.83 | 73.58 | 73.57 | 73.57 | 73.57 |
| Issuance per season (bn) | 4.88 | 4.88 | 4.88 | 4.88 | 4.99 |

- The renewal rule alone cuts the debt at season 10 by 62% against the two rules. Adding the parachute gives no lower mean debt; at season 10 it is lower on two seeds (69 to 26, 24 to 15) and higher on two (11 to 20, 16 to 18), so its extra effect is not established.
- Defect: some rosters fall under 11, which cannot field a team. The clubs come from a richer period: the contracts still running already exceed the lower prizes, so every expiring player leaves, cheap ones included, and no replacement fits the limit. NL-4 on seed 3943702941 goes from 18 players to 7 in three seasons.
- The remaining debt mostly comes from running contracts, which the rule does not touch.
- Ten seasons do not test long debts, which appear after about season 20.
- Checks: with both options off, three seasons on seeds 52841542 and 1268400334 match the previous engine byte for byte. The first four seasons match separate short runs, one per arm. The parachute payment rule was tested again with D1 and D2 prizes left untouched.

### Renewal rule, fifty seasons (23 Dec 2026)

Same engine (`b3686f1`) and rules, four seeds, with no protection for rosters under 11 (owner decision for this run). All runs completed with the cash, debt, issuance and lock checks holding, and their first ten seasons match the ten-season runs byte for byte. Means per seed unless stated.

| Fifty seasons | Baseline | Two rules | + parachute only | + renewal rule only | + both |
|---|---:|---:|---:|---:|---:|
| Mean debt, seasons 11–50 (M) | 184.9 | 239.0 | 164.6 | 40.3 | 17.1 |
| Debt at season 50 (M) | 275.8 | 394.7 | 200.7 | 39.9 | 35.0 |
| Clubs in debt, seasons 11–50 | 19.6 | 20.4 | 16.1 | 10.8 | 5.6 |
| In debt for 10+ seasons at season 50, all seeds | 18 | 24 | 21 | 1 | 0 |
| Relegated clubs entering debt, all seeds (of 4,704) | 321 | 216 | 75 | 83 | 14 |
| Clubs under 18 players, seasons 11–50 | 35.1 | 26.0 | 24.2 | 22.8 | 15.8 |
| Club-seasons under 11, all seeds (of 51,200) | 16 | 20 | 27 | 272 | 97 |
| Smallest roster | 9 | 9 | 8 | 5 | 6 |
| Mean suitability, seasons 11–50 | 73.17 | 73.02 | 73.10 | 73.07 | 73.21 |
| Cash at season 50 (M) | 8,370 | 10,828 | 12,682 | 10,082 | 11,888 |
| Issuance per season (bn) | 4.88 | 4.88 | 4.88 | 4.88 | 5.00 |

- The renewal rule alone cuts mean debt by 83% against the two rules and removes almost all long debts. It works on all four seeds (36 to 47M in seasons 11–50, against 126 to 396M).
- The parachute on top lowers mean debt further on every seed (40 to 17M), but debt at season 50 is lower on only two of four. It costs about 117M a season of new money.
- Rosters under 11 are the price of the rule. Without the parachute there are 99 spells in 93 clubs: 37 last one season, 16 last five or more, the longest ten; 9 are still open at season 50. With it, 46 spells, 26 of one season, longest seven, 2 still open. The case is rare but exists in the baseline too. The simulator lets these clubs play with fewer than 11 players; the game cannot, so a rule was added, see the next section.
- Wage waves remain: without the parachute 4.50bn a season in 21–30, 3.67bn in 31–40.

### Eleven-player rule, fifty seasons (23 Dec 2026)

**The four rules together are the calibration baseline since 23 Dec 2026 (owner decision)**, and the last column is the result at that adoption. The engine defaults of that commit (`1a727e1`) reproduced the first three seasons of this run on seed 52841542 and the first six on 1268400334 byte for byte. `rosterFloor:0, currentPrizes:false, payableRenewals:false` gives back the previous baseline (three seasons on seed 52841542, byte for byte).

Option `fieldEleven`. A club under 11 players that can afford no free agent signs the cheapest one, even in debt or beyond its income, until it has 11. These clubs choose before the others in the free-agent market. Role does not matter, and no Academy player is taken on credit. The rule is added to the roster floor, the current-division prizes and the renewal rule, without the parachute.

Engine at `0645d42`, four seeds, all complete with the cash, debt and issuance checks holding. Means per seed unless stated.

| Fifty seasons | Renewal rule only | + eleven-player rule |
|---|---:|---:|
| Club-seasons under 11, all seeds (of 51,200) | 272 | 0 |
| Smallest roster | 5 | 12 |
| Mean debt, seasons 11–50 (M) | 40.3 | 38.7 |
| Debt at season 50 (M) | 39.9 | 66.4 |
| Clubs in debt, seasons 11–50 | 10.8 | 10.0 |
| Clubs in debt at season 50 | 15.8 | 18.8 |
| In debt for 10+ seasons at season 50, all seeds | 1 | 0 |
| Relegated clubs entering debt, all seeds (of 4,704) | 83 | 94 |
| Clubs under 18 players, seasons 11–50 | 22.8 | 21.7 |
| Mean suitability, seasons 11–50 | 73.07 | 73.10 |
| Cash at season 50 (M) | 10,082 | 9,707 |
| Issuance per season (bn) | 4.88 | 4.88 |

- No club ends a season's intake under 11. The rule made 417 signings in 181 club-seasons (124 clubs), 10.5M of yearly wages in all: median 0.025M, highest 0.033M, mean suitability 58.
- No clear effect on debt. Mean debt in seasons 11–50 is higher on two seeds (42 to 49M, 36 to 44M) and lower on two (37 to 31M, 47 to 31M). Debt at season 50 is higher on all four, but that is one season, and these signings cost too little to explain it directly. No debt reaches ten seasons.
- The eleven players may not cover every role, a goalkeeper included. Measured in the next section.
- Two earlier versions were dropped. Signing after the market, or in turn with the other clubs, left only expensive free agents (up to 14.5M a year) or none, and all four runs stopped between seasons 10 and 14 with a club under 11.
- Checks: with the option off, three seasons on seed 52841542 and four on 1268400334 match the previous results byte for byte.

### Academy department choice, fifty seasons (23 Dec 2026)

**Part of the calibration baseline since 23 Dec 2026 (owner decision)**, option `academyRoles`; the last column below is the result at that adoption. The engine defaults of that commit (`a404c2e`) reproduced the first three seasons of this run on seeds 52841542 and 1268400334 byte for byte; today `squadPlanning:false, spreadReserves:false` does. `academyRoles:false, spreadReserves:false` gives back the baseline before this rule.

The club chooses goalkeeper, defender, midfielder or forward for the Academy youngster to be generated, claims from other clubs' academies included. Order: the department furthest below its formation places (1/4/3/3); then the first formation role nobody can play, even as a secondary role; then the department furthest below the opening squad (3/8/7/5). The exact role inside the department is still drawn by the canonical generator.

Engine at `529d0c9`, four seeds, fifty seasons, all complete with the cash, debt and issuance checks holding. The saved baseline run had no role data, so the baseline was run again for 25 seasons: roles are compared over seasons 11–25, the economy over fifty.

| Roles, clubs per season of 256, seasons 11–25 | Previous baseline | + department choice |
|---|---:|---:|
| No goalkeeper | 20.95 | 0.07 |
| A department short of its formation places | 61.5 | 1.95 |
| A formation place nobody can play, even as secondary role | 124.8 | 59.3 |
| A formation place without a primary-role player | 216.8 | 195.0 |
| Mean squad GK / DF / MF / FW | 2.0 / 7.4 / 7.4 / 4.3 | 2.9 / 7.0 / 6.5 / 4.7 |

| Economy, fifty seasons | Previous baseline | + department choice |
|---|---:|---:|
| Mean debt, seasons 11–50 (M) | 38.7 | 39.9 |
| Debt at season 50 (M) | 66.4 | 59.9 |
| Clubs in debt, seasons 11–50 | 10.0 | 10.3 |
| In debt for 10+ seasons at season 50, all seeds | 0 | 2 |
| Relegated clubs entering debt, all seeds (of 4,704) | 94 | 88 |
| Clubs under 18 players, seasons 11–50 | 21.7 | 21.9 |
| Mean suitability, seasons 11–50 | 73.10 | 73.09 |
| Cash at season 50 (M) | 9,707 | 9,612 |

- The previous baseline had a real goalkeeper problem: about 21 clubs a season had none (18 to 24 by seed at season 25), for up to 16 seasons in a row within the 25 observed.
- With the choice, over all fifty seasons and all seeds, 37 of 51,200 club-seasons have no goalkeeper: 16 spells, the longest six seasons, all in squads of 21 or more. None in smaller squads.
- Exact roles remain uncovered in 60 clubs a season (seasons 11–50), mostly central midfielder. Choosing the department does not choose the role inside it. In squads of 12 to 14 players 71% have such a gap, in squads of 21 or more 16 to 17%.
- No clear effect on the economy: mean debt is higher on two seeds and lower on two. The two long debts (18 and 25 seasons, clubs PT-6 and ES-12 on seed 52841542) did not occur in the previous baseline.
- Limit: the simulator scores a club on its best eleven players whatever their role, so gaps carry no sporting penalty and better coverage no reward. The sporting value of the rule is not measured here.
- Checks: with the option off, the 25 seasons match the saved baseline byte for byte on all four seeds. With the department limited to the one originally drawn, 200 of 200 candidates equal those of the canonical generator.

### Why clubs miss a goalkeeper or enter debt (23 Dec 2026)

Analysis of the fifty seasons of the previous baseline (Academy department choice), four seeds.

- Missing goalkeeper: 16 spells, 37 of 51,200 club-seasons, none in a club entering debt. The likely cause is a retirement whose place is filled by an outfield free agent: the squad is full, so the Academy youngster never comes.
- Debt: 718 entries, 1,332M at entry. 576 of them had prizes below the club's own recent average by at least the debt. In 363 the debt would not exist with last season's prize alone, in 61 with last season's wages alone. 360 last one season.

| Debt entries, all seeds | Clubs | Debt at entry (M) |
|---|---:|---:|
| Stays in D1 | 228 | 843 |
| Stays in D2 | 358 | 214 |
| Promoted | 44 | 175 |
| Relegated | 88 | 101 |

### Squad planning and spread reserves, fifty seasons (23 Dec 2026)

**Part of the calibration baseline since 23 Dec 2026 (owner decision)**, options `squadPlanning` and `spreadReserves`; the last column of the tables below is the baseline's result. With no options, the engine reproduces the first three seasons of this run on seeds 52841542 and 1268400334 byte for byte. With both options off it gives back the previous baseline (same two seeds, three seasons, byte for byte).

The two rules ran together at `bfcfd12` on four seeds for fifty seasons. All runs complete with the cash, debt and issuance checks holding.

- `squadPlanning` (owner's rule): a club forecasts who it will lose next season and covers the gap in time. Losses are retirements, from age and the public retirement curve (the hidden retirement age is never read), and renewals it could not pay. A department is at risk above a 10% chance of falling below its formation places (1/4/3/3). The club then signs a free agent, buys or claims from the Academy, at most one player over its squad target, and, unless forced to sell, keeps the players it needs there. The 10% threshold is an implementation choice, not an approved value.
- `spreadReserves` (owner's rule): for a renewal of N years, only 1/N of the cash counts as available each season.

| Clubs per season of 256, seasons 11–50 | Previous baseline | + both rules |
|---|---:|---:|
| No goalkeeper | 0.23 | 0 |
| A department short of its formation places | 3.04 | 1.09 |
| A formation place nobody can play, even as secondary role | 59.9 | 61.9 |
| Under 18 players | 21.9 | 23.8 |
| In debt | 10.3 | 11.7 |

| Economy | Previous baseline | + both rules |
|---|---:|---:|
| Mean debt, seasons 11–50 (M) | 39.9 | 48.8 |
| Mean debt by seed (M) | 55.9 / 34.7 / 36.7 / 32.3 | 53.6 / 31.9 / 60.4 / 49.1 |
| Debt at season 50 (M) | 59.9 | 81.8 |
| Debt entries, all seeds | 718 | 796 |
| Relegated clubs entering debt, all seeds (of 4,704) | 88 | 137 |
| Relegated clubs entering debt by seed | 22 / 17 / 28 / 21 | 39 / 31 / 35 / 32 |
| Mean suitability, seasons 11–50 | 73.09 | 73.08 |
| Cash at season 50 (M) | 9,612 | 9,640 |

Seed order: 52841542, 3943702941, 1268400334, 1100082976.

- Coverage works: no club is ever without a goalkeeper, and short departments fall by about two thirds. Planning led to 1,426 free-agent signings and 1,256 purchases in all.
- Debt does not improve. The mean is higher on two seeds and slightly lower on two, so no clear effect on the total. Relegated clubs entering debt rise on all four seeds, which looks systematic.
- The two rules ran together, so the rise cannot be assigned to either, and its cause is not known. The owner adopted both with this rise reported; separate runs would be needed to explain it.
- Checks: with both options off, eight seasons on seeds 52841542 and 1100082976 match the previous baseline byte for byte.

## Open points for Phase C

- With the current baseline:
  - Relegated clubs entering debt rose from 88 to 137 of 4,704 with the last two rules, on all four seeds. The cause is not known.
  - About 62 of 256 clubs per season cannot fill every formation role, mostly central midfielder; none lacks a goalkeeper. The simulator gives these gaps no sporting penalty.
  - 23.8 of 256 clubs per season have fewer than 18 players.
  - Debt still moves in waves: each seed peaks between 140M and 166M (107M to 164M with the previous baseline). On seed 1100082976 the peak is the last season, with debt still rising. Two clubs are in debt for 23 and 33 seasons at season 50 (FR-2 on seed 52841542, BR-2 on seed 1268400334).
  - Free agents left without a club come in waves too: 101 to 274 per seed at season 50 (121 to 156).
  - Tier 5 clubs end 4.1% of their seasons in debt over the fifty seasons (3.0%).
- The two points below were measured before the contract rules.
- About two in three club-seasons that look under pressure end with no forced sale (3,430 of 5,232, estimated from season-end data). The cause is the roster minimum, see above. Changing that rule needs an owner decision.
- Total debt still rises slightly in the second half, and some debts last for decades.
- Neutral seeded results, not the certified match adapter.
