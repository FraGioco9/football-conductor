# Economy

Balance values and open decisions are in [issue #1068](https://github.com/FraGioco9/football-conductor/issues/1068). This page describes only the foundations already in the code. The first economic model (Economy V1) is retired.

## Currency

The only currency is **Conductor Credits**, written `$CC` or CC. It has no real-money value.

Migration 0080 converts the accounting unit to one whole CC. Stored and
public amounts use the same unit. The API validates integer amounts, and
`assets/cc-amount-format.mjs` formats them for display.

## Ledger

`backend/src/economic-ledger.ts`

- Every movement is a permanent transaction with two equal and opposite lines.
- Balances are always calculated from the movements; nobody can edit them.
- A movement is saved entirely or not at all, and repeating it has no effect.
- Only the server can create movements. There is no direct transfer from a person to a club.
- A sporting reset does not delete the ledger.

The initial allocation (*genesis*) gives every one of the 320 clubs its starting funds. It runs once and survives sporting resets.

Economy V2 computes opening capital from the annual wages of the opening
roster, minus the league guarantee plus the approved tier budget. The
funding preview derives those wages from the pinned opening plan using the
same salary calculation as the signing command. The world publisher
reconciles the signed annual wages to the approved capital before
publication.

## Rewards

For a world funded with the Economy V2 rewards policy, the league guarantee
is the lowest final-rank award in each division's approved prize table. The
full amount is paid on day 28 from the funded reserve after entrant
confirmation. On day 56 the league pays each club's final-rank award minus
that guarantee. Cup round awards and league-phase win and draw awards are
also paid on day 56. League ranks and cup results come from verified
sporting receipts. The annual budget is 4.88 billion CC.

The shared world operator funds new openings with Economy V2. The calendar
enrolls each payday against the active funding policy and its full annual
reserve. Existing receipts are reconciled against the policy that funded
them. The display is an estimate. Settlement uses the funded schedule and
authoritative sporting evidence.

## Salaries

Salaries mature every day and are paid on days 28 and 56, after rewards. The oldest debt is paid first; if the money is not enough it is divided proportionally and the rest stays owed.

Player payroll and signing coverage use the cash available after market
reservations. A reservation is recognized only if it belongs to a binding
agreement for the buyer under the active economy policy and current world
generation. Unrecognized open reservations still prevent payroll and new
signings until their purpose can be verified.

## Status

These parts being in the code does not mean they are active in the shared world. Activating or changing them needs owner approval. The [Economy V2 standalone](https://github.com/FraGioco9/football-conductor/pull/1078) established the approved values. [#1068](https://github.com/FraGioco9/football-conductor/issues/1068) tracks game integration and activation.
