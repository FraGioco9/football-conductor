# ECOV2 Phase C — approved values

The owner approved these values on 30 December 2026. The active standalone configuration is `ECOV2-CC-SYN-v3`. Amounts are in CC, with M for million and bn for billion. The [Phase D verification](phase-d-plan.md#d3-local-verification) records the simulation with the approved opening cash and the four pinned seeds.

## 1. Prizes and issuance

| Item | Final value |
| --- | --- |
| D1 prizes per nation | 500M, one amount per final rank |
| D2 prizes per nation | 50M, one amount per final rank |
| Guaranteed league prize per club, D1 / D2 | 7M / 1M, included in the amounts by rank |
| Cup prizes, Sovereign / Federation | 360M / 120M, one amount per round plus a prize per league-phase match |
| Annual issuance | 4.88bn (8 × 550M + 480M) |

| Final rank | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| D1 (M) | 100 | 80 | 65 | 50 | 40 | 30 | 25 | 20 | 15 | 14 | 13 | 12 | 11 | 10 | 8 | 7 |
| D2 (M) | 8 | 7 | 6 | 5 | 4 | 3.2 | 2.7 | 2.3 | 2 | 1.8 | 1.6 | 1.5 | 1.4 | 1.3 | 1.2 | 1 |

| Cup (M) | Champion to league phase | League-phase win / draw |
| --- | --- |
| Sovereign | 75 / 45 / 30 / 15 / 6 / 2 | 1 / 0.5 |
| Federation | 25 / 15 / 10 / 5 / 2.5 / 0.7 | 0.3 / 0.15 |

The last cup amount is guaranteed to every qualified club.

## 2. Club tiers, budgets and Academy

| | Elite | High | Established | Developing | Modest |
|---|---:|---:|---:|---:|---:|
| Clubs | 16 | 32 | 64 | 96 | 48 |
| Opening free budget | 30M | 16M | 10M | 8M | 1.5M |
| Academy cost per youngster | 20M | 10M | 5M | 2.5M | 0.75M |
| Academy suitability | 82–85 | 77–81 | 70–76 | 61–69 | 50–60 |

- One free youngster per club and season, up to four paid ones. A club buys first from the tier above its own when it can afford it, and may use a cheaper tier to complete its squad. The club chooses the department; the exact role is drawn.
- **Opening cash in the game:** opening wages, minus the final guaranteed league prize (7M in D1, 1M in D2), plus the budget above. After the guaranteed prize is credited, every club has exactly its budget free.

## 3. Salaries and contracts

| Item | Final value |
| --- | --- |
| Salary request | Base salary × (8 + x⁸) / 9, with x = max(0, suitability − 50) / 49. Includes opening contracts. |
| Rounding | Half-up on the scale of [`docs/cc-rounding.md`](../../docs/cc-rounding.md), for salaries, offers and prizes only |
| Multiplier for 1 / 2 / 3 / 4 / 5 seasons | 1 / 1.05 / 1.10 / 1.20 / 1.30 |
| Renewal / Academy multiplier | 0.9 / two thirds |
| Season factor | 0.85 to 1.15 |
| Renewal or transfer | Never below the old salary |
| Signed salary | Holds until expiry or renewal |
| Relegation clause | Contracts signed by a D1 club pay 30% less in D2 and the full salary again in D1. The reduction applies once per salary. Contracts signed in D2 have no clause. |
| Release penalty | 25% of the remaining salary |

Rounded one-season requests at season factor 1.

| Suitability | Final value |
| --- | ---: |
| 45 | 17,750 |
| 50 | 20,000 |
| 60 | 25,000 |
| 70 | 76,000 |
| 80 | 730,000 |
| 85 | 2,050,000 |
| 90 | 5,300,000 |
| 95 | 12,750,000 |
| 99 | 25,000,000 |

## 4. Market

| Item | Final value |
| --- | --- |
| Player price | Shared calculator `player-price.js`. value of a 16-year-old 0.75M at suitability 55, 2.5M at 65, 5M at 73, 10M at 79, 20M at 83.5. Following seasons weigh 0.85 each. The range is ±30% at 16, ±15% from 25 |
| Agent fee / seller fee | 5% of the contract's salary / 5% of the price, 15% in the original Academy window |
| Renewals | Only what the club can pay from expected prizes plus cash left after debt |
| Prudent wages | Above 18 players, wages only up to expected prizes |
| Funded signings | Every signing must fit in cash plus the guaranteed prize, less wages already committed. A club in debt cannot sign. |
| Relegation risk | The weaker half of each D1 counts 1M guaranteed instead of 7M |
| Cash surplus | Two seasons of wages stay in cash. Clubs may use half the rest each season. |
| Signing levels, points below / above the average | Elite 8 / no limit; other D1 8 / 10; D2 at or above average 10 / 12; other D2 12 / 12 |
| Reserve quality | Free agents as reserves from suitability 77 (Elite), 70 (tier 2), 61 (tier 3) |

Exceptions are in the table of #1068.

## 5. Squad and debt

| Item | Final value |
| --- | --- |
| Obligation | 18 players, with at least 2 goalkeepers, 6 defenders, 6 midfielders, 4 forwards |
| Goal | 23 players, with the club's own money first |
| Sales to complete a squad | Two per club and season, never below the low price |
| Cheap free agents | 75,000 CC a season or less, for clubs under 18 and without debt |
| Under 11 players | Cheap free agents even in debt, then youngsters paid in cash; dearer free agents last |
| Clubs in debt | Must accept the low price if they cannot cover debt and wages. These clubs renew for one season and may release players. |
| Academy on credit, debt cancellation | Never |

## 6. Players

| Item | Final value |
| --- | --- |
| Opening ages | Those the game plans for Season 0 |
| Generation and growth | The rules on main (#1254, #1256) |
| Retirement | Drawn from 33 to 40: 2, 5, 12, 25, 45, 70, 90, 100% a year (the game’s market value curve) |

## Accepted calibration limits

- About 19 clubs per season are still short or unbalanced, mostly in D2, and about 62 cannot fill every formation role.
- A club whose prizes collapse can stay in debt for a few seasons.
- D1 clubs earn more than they pay in wages (about 4.5bn against 3.8bn) and keep most of the cash. The owner accepted this distribution on 30 December 2026.
- One run per seed, using the neutral match model.
- Weekly reviews, loans and registration still need validation in the integrated game.

Game integration and full match XP certification are tracked in the [Phase D plan](phase-d-plan.md).
