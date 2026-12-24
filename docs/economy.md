# Economy

Balance values and open decisions are in [issue #1068](https://github.com/FraGioco9/football-conductor/issues/1068). This page describes only the foundations already in the code. The first economic model (Economy V1) is retired.

## Currency

The only currency is **Conductor Credits**, written `$CC` or CC. It has no real-money value.

Amounts are stored in an internal unit worth 1,000 CC. `assets/cc-denomination.mjs` converts them and `assets/cc-amount-format.mjs` formats them. Convert once, at the public boundary: never twice, and never rewrite stored amounts. Public addresses always answer in CC.

## Ledger

`backend/src/economic-ledger.ts`

- Every movement is a permanent transaction with two equal and opposite lines.
- Balances are always calculated from the movements; nobody can edit them.
- A movement is saved entirely or not at all, and repeating it has no effect.
- Only the server can create movements. There is no direct transfer from a person to a club.
- A sporting reset does not delete the ledger.

The initial allocation (*genesis*) gives every one of the 320 clubs its starting funds. It runs once and survives sporting resets.

## Rewards

Rewards are paid on day 28 (participation) and day 56 (placement and outcome), from certified results only. The figure shown in the interface is an estimate, not a right to payment.

## Salaries

Salaries mature every day and are paid on days 28 and 56, after rewards. The oldest debt is paid first; if the money is not enough it is divided proportionally and the rest stays owed.

## Status

These parts being in the code does not mean they are active in the shared world. Activating or changing them needs owner approval. Economy V2 ([#1078](https://github.com/FraGioco9/football-conductor/pull/1078)) will replace the values and connect them to the game.
