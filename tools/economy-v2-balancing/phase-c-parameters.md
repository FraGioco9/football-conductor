# ECOV2 Phase C — approved values

**Status: approved by the owner on 30 Dec 2026**, with one correction: the game must use the corrected opening cash of section 2, not the simulated one. Phase D has not started. The C1 `config.js` is still frozen, and none of this is on main or in the game.

- Source: calibration engine `forward-calibration.mjs` at `9dc0190b`, default options.
- Evidence: 50 seasons on the four pinned seeds, [`phase-b-salary-curve.md`](diagnostics/phase-b-salary-curve.md). Each rule has its own page in [`diagnostics/`](diagnostics/).
- "C1" is the frozen configuration `ECOV2-CC-SYN-v2-C1`. Values in CC; M = million, bn = billion.

## 1. Prizes and issuance

| Item | C1 | Final value | |
|---|---|---|---|
| D1 prizes per nation | 480M: 144M guaranteed, 144M points, 192M placement | 500M, one amount per final rank | Changed |
| D2 prizes per nation | 50M: 20M guaranteed, 15M points, 15M placement | 50M, one amount per final rank | Changed |
| Guaranteed league prize per club, D1 / D2 | 9M / 1.25M | 7M / 1M, included in the amounts by rank | Changed |
| Cup prizes, Sovereign / Federation | 360M / 120M, by exponential round weights | Same totals: one amount per round plus a prize per league-phase match | Changed |
| Annual issuance | 4.72bn | 4.88bn (8 × 550M + 480M) | Changed |

| Final rank | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| D1 (M) | 100 | 80 | 65 | 50 | 40 | 30 | 25 | 20 | 15 | 14 | 13 | 12 | 11 | 10 | 8 | 7 |
| D2 (M) | 8 | 7 | 6 | 5 | 4 | 3.2 | 2.7 | 2.3 | 2 | 1.8 | 1.6 | 1.5 | 1.4 | 1.3 | 1.2 | 1 |

| Cup (M) | Champion to league phase | League-phase win / draw |
|---|---|---|
| Sovereign | 75 / 45 / 30 / 15 / 6 / 2 | 1 / 0.5 |
| Federation | 25 / 15 / 10 / 5 / 2.5 / 0.7 | 0.3 / 0.15 |

The last cup amount is guaranteed to every qualified club.

## 2. Club tiers, budgets and Academy

Unchanged from C1, except the opening cash.

| | Elite | High | Established | Developing | Modest |
|---|---:|---:|---:|---:|---:|
| Clubs | 16 | 32 | 64 | 96 | 48 |
| Opening free budget | 30M | 16M | 10M | 8M | 1.5M |
| Academy cost per youngster | 20M | 10M | 5M | 2.5M | 0.75M |
| Academy suitability | 82–85 | 77–81 | 70–76 | 61–69 | 50–60 |

- One free youngster per club and season, up to four paid ones. A club buys first from the tier above its own when it can afford it, and may use a cheaper tier to complete its squad. The club chooses the department; the exact role is drawn (new).
- **Opening cash in the game:** opening wages, minus the final guaranteed league prize (7M in D1, 1M in D2), plus the budget above. After the guaranteed prize is credited, every club has exactly its budget free.
- On the four seeds this gives 5.08bn to 5.13bn in total, no club below zero and every budget exact (PASS 4/4).
- The Phase B campaign used C1's guaranteed prizes (9M / 1.25M) instead: 288M less, once, at the start. The corrected amount has not been simulated over the seasons yet.

## 3. Salaries and contracts

| Item | C1 | Final value | |
|---|---|---|---|
| Salary request | C1 base salary | C1 base × (8 + x⁸) / 9, with x = max(0, suitability − 50) / 49; opening contracts included | Changed |
| Rounding | Salaries only, other steps from 100,000 up | Half-up on the scale of [`docs/cc-rounding.md`](../../docs/cc-rounding.md), for salaries, offers and prizes only | Changed |
| Multiplier for 1 / 2 / 3 / 4 / 5 seasons | 1 / 1.05 / 1.10 / 1.20 / 1.30 | Same | Unchanged |
| Renewal / Academy multiplier | 0.9 / two thirds | Same | Unchanged |
| Season factor | 0.85 to 1.15 | Same | Unchanged |
| Renewal or transfer | Never below the old salary | Same | Unchanged |
| Signed salary | Holds until expiry or renewal | Same | Unchanged |
| Relegation clause | None | Contracts signed by a D1 club pay 30% less in D2 and the full salary again in D1; never cumulative; none for contracts signed in D2 | New |
| Release penalty | 25% of the remaining salary | Same | Unchanged |

One-season request at season factor 1, both columns on the final rounding scale:

| Suitability | C1 | Final value |
|---|---:|---:|
| 45 | 20,000 | 17,750 |
| 50 | 22,500 | 20,000 |
| 60 | 28,500 | 25,000 |
| 70 | 85,000 | 76,000 |
| 80 | 810,000 | 730,000 |
| 85 | 2,300,000 | 2,050,000 |
| 90 | 5,800,000 | 5,300,000 |
| 95 | 13,500,000 | 12,750,000 |
| 99 | 25,000,000 | 25,000,000 |

## 4. Market

| Item | Final value | |
|---|---|---|
| Player price | Shared calculator `player-price.js` (draft 2): value of a 16-year-old 0.75M at suitability 55, 2.5M at 65, 5M at 73, 10M at 79, 20M at 83.5; following seasons weigh 0.85 each; range ±30% at 16, ±15% from 25 | New |
| Agent fee / seller fee | 5% of the contract's salary / 5% of the price, 15% in the original Academy window | Unchanged |
| Renewals | Only what the club can pay from expected prizes plus cash left after debt | New |
| Prudent wages | Above 18 players, wages only up to expected prizes | New |
| Funded signings | Every signing must fit in cash plus the guaranteed prize, less wages already committed; none for a club in debt | New |
| Relegation risk | The weaker half of each D1 counts 1M guaranteed instead of 7M | New |
| Cash surplus | Two seasons of wages stay in cash; half of the rest may be used each season | New |
| Signing levels, points below / above the average | Elite 8 / no limit; other D1 8 / 10; D2 at or above average 10 / 12; other D2 12 / 12 | New |
| Reserve quality | Free agents as reserves from suitability 77 (Elite), 70 (tier 2), 61 (tier 3) | New |

Exceptions are in the table of #1068.

## 5. Squad and debt

| Item | Final value | |
|---|---|---|
| Obligation | 18 players, with at least 2 goalkeepers, 6 defenders, 6 midfielders, 4 forwards | New |
| Goal | 23 players, with the club's own money first | New |
| Sales to complete a squad | Two per club and season, never below the low price | New |
| Cheap free agents | 75,000 CC a season or less, for clubs under 18 and without debt | New |
| Under 11 players | Cheap free agents even in debt, then youngsters paid in cash; dearer free agents last | New |
| Clubs in debt | Must accept the low price if they cannot cover debt and wages; one-season renewals; may release players | New |
| Academy on credit, debt cancellation | Never | Unchanged |

## 6. Players

| Item | Final value | |
|---|---|---|
| Opening ages | Those the game plans for Season 0 | Changed |
| Generation and growth | The rules on main (#1254, #1256) | Changed |
| Retirement | Drawn from 33 to 40: 2, 5, 12, 25, 45, 70, 90, 100% a year | Same curve as the game's market value |

## What these values produce

Averages over seasons 11–50, four seeds.

| | |
|---|---:|
| Clubs in debt, of 256 | 0.5 |
| Highest debt of a club / longest debt | 2.4M / 4 seasons |
| Total cash, seasons 20–50 | 7.3bn to 8.2bn |
| Wages per season | 4.14bn |
| Transfers per season | 85 (1.4bn) |
| Clubs with a balanced squad of 18 or more | 237 |
| Clubs under 18 players | 5.1 |
| Average suitability | 72.12 |

## Known limits, accepted

- About 19 clubs per season are still short or unbalanced, mostly in D2, and about 62 cannot fill every formation role.
- A club whose prizes collapse can stay in debt for a few seasons.
- D1 clubs earn more than they pay in wages (about 4.5bn against 3.8bn) and keep most of the cash. Closed on 30 Dec 2026 with no new rule: total cash stays stable.
- One run per seed, with a neutral match model instead of the certified match adapter.
- C1 rules the engine does not simulate, such as weekly reviews, loans and registration, still need validation in Phase D.

## Owner decisions, 30 Dec 2026

1. **Values:** sections 1 to 6 approved.
2. **Opening cash:** corrected as in section 2.
3. **Issuance:** annual limit raised from 4.72bn to 4.88bn.
4. **Limits:** the list above is accepted.

These values are the input of Phase D; a later change needs a new owner decision. The approval does not start Phase D, certify anything (D07), or touch the game, its accounting (#1231) or the Season 0 salaries (#1233). Next: the [Phase D plan](phase-d-plan.md).
