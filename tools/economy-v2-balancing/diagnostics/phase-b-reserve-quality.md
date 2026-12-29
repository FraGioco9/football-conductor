# ECOV2 Phase B — reserve quality for free agents

Diagnostic evidence for Phase C: not certification, not parameter approval. The rule has been part of the baseline since the owner decision of 29 Dec 2026. `reserveQuality:false` with `signingLevels:false` restores the previous baseline. The C1 `config.js` is unchanged. The column "With the rule" below was the baseline until the signing levels, adopted on 29 Dec 2026: see [`phase-b-signing-levels.md`](phase-b-signing-levels.md).

**Result: Elite reserves are much stronger (the weakest player goes from 62.0 to 71.2 on average). The price is slightly more clubs in debt or under 18 players, and a transfer market 13% smaller by count.** The owner's goal is sensible values, not zero debt.

## Why

Elite clubs filled their last places with the best free agent left, whatever his level, so some reserves were in the 50s.

## The rule

A club with 18 players or more signs a free agent as a reserve only if his suitability reaches the lower Academy bound of the tier below its own:

| Club tier | Minimum |
|---|---:|
| 1 (Elite) | 77 |
| 2 | 70 |
| 3 | 61 |
| 4–5 | none |

Not affected: players who improve the best eleven, players who cover an empty formation role, players already at the club, and clubs under 18 players.

## Runs

50 seasons, 4/4 seeds completed, engine at `2cd6a6e9`. The left-hand column is the campaign in [`phase-b-cheap-free-agents.md`](phase-b-cheap-free-agents.md), column "With the rule"; the same engine with the rule off reproduces it exactly on all four seeds. Issuance is exactly 4.880bn in every season; no club falls below 11 players, lacks a goalkeeper or has negative cash.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Before | With the rule |
|---|---:|---:|
| Weakest player, tier 1 / 2 / 3 | 62.0 / 59.3 / 56.0 | 71.2 / 62.3 / 55.7 |
| Players 19–23 of the squad, tier 1 / 2 / 3 | 72.3 / 66.8 / 60.4 | 77.9 / 69.4 / 60.2 |
| Elite players under 60 | 2.6% | 1.1% |
| Clubs under 18 players | 6.9 | 8.0 |
| Of which D1 / D2 | 1.2 / 5.7 | 1.4 / 6.6 |
| Clubs under 14 players | 2.8 | 3.6 |
| Clubs under 18 players, seasons 41–50 | 9.7 | 8.5 |
| Spells of six seasons or more under 18 players, total | 9 | 22 |
| Clubs with 18 or more players, balanced | 234.7 | 233.0 |
| Clubs with 23 players or more | 170.4 | 171.2 |
| Clubs that cannot fill every formation role | 63.4 | 64.7 |
| Clubs in debt | 1.3 | 1.9 |
| Total debt (M) | 2.7 | 4.7 |
| Total debt, season 50 (M) | 6.1 | 1.1 |
| Total cash (bn) | 8.3 | 7.7 |
| Transfers per season | 99 | 86 |
| Transfer volume per season (M) | 1,701 | 1,306 |
| Renewals not payable, per season | 88 | 94 |
| Wages due per season (bn) | 4.10 | 4.15 |
| Mean suitability | 71.22 | 71.39 |
| Mean strength, D1 / D2 | 82.62 / 71.77 | 82.60 / 71.73 |
| Mean strength, weakest quarter of D2 | 67.27 | 67.02 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Before | With the rule |
|---|---|---|
| Clubs under 18 players | 6.9 / 6.6 / 7.5 / 6.5 | 6.9 / 9.0 / 8.3 / 7.8 |
| Clubs under 14 players | 2.8 / 2.7 / 3.4 / 2.2 | 2.8 / 4.2 / 3.8 / 3.8 |
| Clubs in debt | 1.5 / 1.2 / 1.7 / 0.9 | 1.3 / 2.4 / 1.9 / 2.2 |
| Total debt (M) | 3.2 / 1.5 / 3.7 / 2.2 | 1.8 / 7.2 / 3.7 / 6.2 |
| Transfers per season | 92 / 99 / 104 / 104 | 89 / 82 / 86 / 90 |
| Total cash (bn) | 8.0 / 8.3 / 8.5 / 8.4 | 7.8 / 7.6 / 7.6 / 7.8 |

## Expensive last-resort signings

Solved by the signing levels: see [`phase-b-signing-levels.md`](phase-b-signing-levels.md). With this rule alone:

A club under 11 players signs the cheapest free agent left, at any salary. When no cheap one is left, that can be a veteran star. It happened 78 times in the 200 simulated seasons (62 before this rule), at more than 1M CC a season and mostly above 8M. No club was in debt the season before.

- Of the 24 heaviest debts (3M or more, or lasting six seasons or more), 18 began in the season of such a signing or the season after.
- Of the 25 spells of six seasons or more under 18 players in all 50 seasons, 18 include such a signing or follow one by a season; 10 began that way.

## Limits

- One run per seed.
- Tier 3 gains nothing from its minimum.
- The cause of the smaller transfer market has not been analysed.
- Results come from the neutral seeded match model, not the certified match adapter.
