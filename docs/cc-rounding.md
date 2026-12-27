# $CC rounding rule

One rounding rule for every $CC amount: salaries, prizes, market values, prices, budgets, costs, fees and penalties. Decided by the owner on 27 December 2026 in [#1231](https://github.com/FraGioco9/football-conductor/issues/1231).

**Status:** scale approved, **not yet implemented**. Code, data and the calibration baseline still use their previous rules until separately approved.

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

Signed contracts keep their salary until renewal. No stored salary is recalculated because of this rule.

## Still to be confirmed by the owner

These are the recommendations in #1231, not approved rules:

- **Always exact:** balances, totals, debts, daily and partial payments. For a fee, the fee is rounded and the other party receives the exact remainder.
- **Prizes:** fixed round tables only, no formula shares.
- **Display:** compact format in lists, full amount in confirmations and receipts.
- **Limits:** an amount above zero is at least 250 CC; a price with a minimum and a maximum stays inside them.

## Needed before implementation

The game ledger and payroll store multiples of 1,000 CC only, so they cannot hold steps of 250, 500 or 2,500. This must be solved first; [#1068](https://github.com/FraGioco9/football-conductor/issues/1068) tracks it for contract salaries.
