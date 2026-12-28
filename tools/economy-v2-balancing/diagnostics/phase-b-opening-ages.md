# ECOV2 Phase B — opening ages of the game

Diagnostic evidence for Phase C: not certification, not parameter approval. By owner decision of 28 Dec 2026, the calibration starts from the opening ages the game plans for Season 0. The C1 `config.js` is unchanged. The column "Game ages" below was the baseline until the cheap free agents rule, adopted on the same day: see [`phase-b-cheap-free-agents.md`](phase-b-cheap-free-agents.md).

**Result: the wave in cash, wages and retirements was caused mainly by the opening ages. With the game's ages it is much smaller on all four seeds, and total cash stays between 8.5bn and 9.2bn from season 20 to 50. More D2 clubs are short of players, and more money moves on the market.**

## What changes

C1 opens with many players aged 21–30 and few above 30, so few retire at first and very many ten years later. The game's planner (`tools/world-bootstrap-791/planner.mjs`, approved reference profile) uses stationary ages: every season about as many players retire as enter.

| Opening ages, 5,888 players | 16–20 | 21–25 | 26–30 | 31–34 | 35–39 |
|---|---:|---:|---:|---:|---:|
| C1 | 1,178 | 2,237 | 1,766 | 589 | 118 |
| Game | 1,142 | 1,505 | 1,501 | 1,174 | 566 |

[`calibration-s0.mjs`](../calibration-s0.mjs) produces the opening state: the planner's own function, scaled from 6,400 players to 5,888, and then the ordinary C1 genesis. Clubs, squad roles per club and fixtures are identical to the previous states. What follows from the ages also changes: opening wages are 4.03–4.08bn (3.70–3.74bn before), opening cash 5.19–5.24bn (4.86–4.90bn), and contracts are shorter because older players sign for fewer seasons.

## Runs

Engine at `9f4b2a95`, unchanged, 50 seasons, 4/4 seeds completed. The left-hand column is the campaign in [`phase-b-cash-surplus.md`](phase-b-cash-surplus.md), section "Reserve of two seasons". Issuance is exactly 4.880bn and the cash identity holds in every season; no club falls below 11 players, lacks a goalkeeper or has negative cash.

## The wave

Lowest and highest season, mean of the four seeds, seasons 11–50:

| | C1 ages | Game ages |
|---|---:|---:|
| Retirements | 104–458 | 220–311 |
| Academy arrivals | 105–520 | 213–316 |
| Wages due (bn) | 3.27–4.73 | 3.84–4.24 |
| Academy spending (bn) | 0.10–1.47 | 0.45–0.87 |
| Total cash (bn) | 6.5–10.6 | 8.1–9.2 |
| Mean suitability | 69.6–72.5 | 70.5–71.6 |

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | C1 ages | Game ages |
|---|---:|---:|
| Total cash (bn) | 8.4 | 8.8 |
| Total cash, season 50 (bn) | 10.5 | 8.9 |
| Cash held by D1 / D2 (bn) | 7.8 / 0.6 | 8.2 / 0.6 |
| Cash of the 16 richest clubs (bn) | 3.5 | 3.9 |
| Clubs in debt | 1.9 | 1.9 |
| Total debt (M) | 6.7 | 5.6 |
| Clubs in debt, season 50 | 1.8 | 3.3 |
| Total debt, season 50 (M) | 2.7 | 11.6 |
| Transfers per season | 106 | 115 |
| Transfer volume per season (M) | 1,418 | 2,014 |
| Put into prices above the club's own valuation (M) | 477 | 772 |
| Clubs with 18 or more players, balanced | 234.8 | 231.6 |
| Clubs under 18 players, D1 / D2 | 1.1 / 6.4 | 1.5 / 9.3 |
| Clubs that cannot fill every formation role | 64.0 | 69.2 |
| Renewals not payable, per season | 72 | 82 |
| Wages due per season (bn) | 4.01 | 4.04 |
| Mean suitability | 71.06 | 70.89 |
| Mean strength, D1 / D2 | 82.46 / 71.37 | 82.56 / 71.44 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | C1 ages | Game ages |
|---|---|---|
| Total cash (bn) | 8.6 / 8.4 / 8.1 / 8.5 | 8.6 / 8.9 / 8.8 / 8.8 |
| Transfers per season | 109 / 107 / 101 / 107 | 113 / 115 / 113 / 118 |
| Clubs in debt | 2.2 / 1.8 / 1.7 / 1.8 | 0.9 / 1.6 / 2.1 / 3.1 |
| Total debt (M) | 12.0 / 4.4 / 3.9 / 6.7 | 1.3 / 4.1 / 5.3 / 11.5 |
| Clubs under 18 players | 8.5 / 6.5 / 7.8 / 7.2 | 8.4 / 10.3 / 11.0 / 13.3 |

## Limits

- One run per seed.
- A smaller wave remains. The engine brings every youngster in at 16, while the game's profile spreads arrivals over 16–19: a replay of ages alone, without money, gives 213–301 retirements per season, close to the campaign.
- In season 1 the engine applies the retirement risk of two ages, the player's current one and the next, so 383 players retire instead of about 300. The same happened in the previous campaigns (103 instead of about 79). From season 2 on, one risk per season applies.
- Season 50 debt is higher mostly on seed 1100082976: five D2 clubs, 31M. On that seed debt also reached 26M in season 9 and 29M in season 40, and fell again both times.
- The cause of the higher transfer volume has not been analysed.
- These are the ages the game plans; the players in the online database were not checked.

## Opening states

SHA-256 of the files used in the campaign. To make them again: `node tools/economy-v2-balancing/calibration-s0.mjs <seed> <output.json>`.

| Seed | SHA-256 |
|---|---|
| 52841542 | `14324614ee8b8507f8eed86639f600c4ae028e58e0c96a3b7d307aa579598f61` |
| 3943702941 | `9008758f7a557701b1ade9d0d284e336eecf3d9e9e2ebdf394fadf57f2ab84ac` |
| 1268400334 | `01d29f48fe9754d9122a927a188821842cbf2661d821cc75113cad636603d00f` |
| 1100082976 | `1df58a25fb37d40c80522c3bd828aff533e1d2bb9eba26595d02aecc9c325ccf` |
