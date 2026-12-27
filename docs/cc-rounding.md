# $CC rounding rule

One rounding scale for **salaries, offers and prizes**. Every other $CC amount is not rounded with it, and percentages are always exact. Decided by the owner on 27 December 2026 in [#1231](https://github.com/FraGioco9/football-conductor/issues/1231).

**Status:** applied in the calibration engine (`tools/economy-v2-standalone/core.js`, `roundCc`) on 27 December 2026 and run on the four usual seeds ([results](../tools/economy-v2-balancing/diagnostics/phase-b-rounding-scale.md)); it is part of the calibration baseline by owner decision of the same day. **Not yet applied in the game**, which needs separate approval.

## What is rounded

- **Salaries:** the annual salary in a contract or a salary offer.
- **Offers:** the price offered or agreed for a player.
- **Prizes:** each single prize paid to a club.

## What is not rounded

- **Exact to the CC:** every percentage or share, such as loan instalments, agent and seller fees, release penalties, daily and partial payments.
- **Exact to the CC:** balances, totals and debts. Instalments must add up to the full amount.
- Market values keep their current rule (two significant digits, rounded up). Budgets and Academy costs stay the fixed amounts already set.

"Exact to the CC" means no scale is applied. When a percentage does not give a whole CC, only the fraction is settled, with the rule that calculation already has.

Example: 5% of an agreed price of 1,250,000 CC is 62,500 CC, not 63,000.

## Scale

Round half-up to the nearest multiple:

| Amount (CC) | Multiple of | Example |
|---|---:|---|
| Below 25,000 | 250 | 12,380 → 12,500 |
| 25,000 to below 50,000 | 500 | 31,260 → 31,500 |
| 50,000 to below 100,000 | 1,000 | 73,400 → 73,000 |
| 100,000 to below 250,000 | 2,500 | 137,600 → 137,500 |
| 250,000 to below 500,000 | 5,000 | 437,600 → 440,000 |
| 500,000 to below 1M | 10,000 | 723,000 → 720,000 |
| 1M to below 5M | 50,000 | 1,237,000 → 1,250,000 |
| 5M to below 10M | 100,000 | 6,440,000 → 6,400,000 |
| 10M to below 25M | 250,000 | 14,680,000 → 14,750,000 |
| 25M to below 50M | 500,000 | 37,260,000 → 37,500,000 |
| 50M to below 1B | 1,000,000 | 117,578,759 → 118,000,000 |
| 1B and above | 10,000,000 | 1,234,000,000 → 1,230,000,000 |

- Choose the band on the **unrounded** amount.
- Round **once**, at the end of the calculation, never the intermediate steps.
- From 1,000 CC up, a rounded amount is shown exactly by the compact K / M / B format with two decimals.

## Existing contracts

Signed contracts keep their salary until renewal. No stored salary is recalculated because of this rule, with one exception: the provisional Season 0 salaries, stored before the season starts. Their migration is in [PR #1233](https://github.com/FraGioco9/football-conductor/pull/1233) and has not been applied to any remote database.

## Special cases

- **Higher old salary:** when a player keeps the old salary at renewal or transfer because it is higher, it stays exactly as it is, even if it is not on the scale.
- **No amount fits:** when no amount on the scale lies between the seller's and the buyer's limits, there is no sale.
- **Typed offers:** when a person types an offer that is not on the scale, the game shows the rounded amount before they confirm.

## Needed before the game can use it

The game ledger and payroll store multiples of 1,000 CC only, so they can hold neither the steps of 250, 500 and 2,500 nor exact percentages. They must store whole CC first; [#1068](https://github.com/FraGioco9/football-conductor/issues/1068) tracks it.
