# ECOV2 Phase B — relegation salary clause

Diagnostic evidence for Phase C: not certification, not parameter approval. The rule has been part of the baseline since the owner decision of 29 Dec 2026. `relegationClause:false` restores the previous baseline. The C1 `config.js` is unchanged. The column "With the clause" below was the baseline until the new player generation, adopted on 30 Dec 2026: see [`phase-b-player-generation.md`](phase-b-player-generation.md).

**Result: relegated clubs fall into new debt about half as often, and fewer clubs are under 18 players. The price is a slightly stronger yo-yo: 57% of relegated clubs return to D1 at once, instead of 54%.**

## Why

Prizes fall from at least 7M CC in D1 to at most 8M CC in D2, while contracts run until expiry. In the previous baseline 51% of relegated clubs owed more in wages than they earned in prizes in their first D2 season.

## The rule

Every contract signed by a D1 club carries a clause: while that club plays in D2 the salary is 30% lower, and back in D1 it is the full one again.

- The contract keeps the full salary, so the return is exact and the cut never compounds.
- The division that counts is the club's in the first season of the contract. Contracts signed in D2 have no clause, also after a promotion and a new relegation.
- Opening contracts of D1 clubs have the clause.
- Renewals and transfers are new contracts. They start from the salary in force; the division of the signing club decides whether the new contract has the clause.
- The penalty for releasing a player is a share of the salary in force.
- Unpaid wages of past seasons stay due in full.
- The cut is a percentage: exact to the CC, not on the rounding scale.

## Runs

50 seasons, 4/4 seeds completed, engine at `f5e138a2` with the option on. The left-hand column is the campaign in [`phase-b-signing-levels.md`](phase-b-signing-levels.md), column "With the rules".

- With the new defaults the engine reproduces the first three seasons of this campaign on two seeds; with `relegationClause:false` those of the previous one on a third seed; with `signingLevels:false` those of the one before on the fourth.
- Every season and club, the clause was only on contracts signed in D1, the salary was 70% in D2 and the full one in D1.
- Issuance is exactly 4.880bn in every season; no club falls below 11 players, lacks a goalkeeper or has negative cash.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Before | With the clause |
|---|---:|---:|
| Relegated clubs with wages above prizes, first D2 season | 51% | 41% |
| New debts in the first three D2 seasons, total | 25 (38M) | 12 (11M) |
| Clubs in debt | 0.6 | 0.5 |
| Total debt (M) | 0.4 | 0.6 |
| Total debt, season 50 (M) | 2.5 | 1.7 |
| Highest debt of a club, all 50 seasons (M) | 5.5 | 14.0 |
| Longest time in debt, all 50 seasons (seasons) | 4 | 6 |
| Clubs under 18 players | 5.5 | 4.6 |
| Of which D1 / D2 | 1.4 / 4.1 | 1.4 / 3.2 |
| Clubs under 14 players | 1.7 | 1.4 |
| Clubs under 18 players, seasons 41–50 | 6.2 | 5.5 |
| Clubs with 18 or more players, balanced | 236.8 | 239.0 |
| Clubs with 23 players or more | 174.6 | 179.7 |
| Total cash (bn) | 7.6 | 7.6 |
| Transfers per season | 87 | 90 |
| Transfer volume per season (M) | 1,210 | 1,254 |
| Renewals not payable, per season | 81 | 75 |
| Mean suitability | 71.35 | 71.40 |
| Mean strength, D1 / D2 | 82.67 / 71.74 | 82.73 / 71.87 |
| Relegated clubs back in D1 at once | 54% | 57% |
| Relegated clubs back in D1 within three seasons | 79% | 81% |
| Promoted clubs still in D1 a season later | 38% | 42% |

By seed (52841542, 3943702941, 1268400334, 1100082976):

| | Before | With the clause |
|---|---|---|
| Clubs under 18 players | 5.1 / 6.3 / 5.3 / 5.4 | 4.2 / 4.4 / 5.0 / 4.8 |
| Clubs in debt | 0.4 / 0.7 / 0.6 / 0.5 | 0.4 / 0.3 / 0.6 / 0.5 |
| Total debt (M) | 0.2 / 0.5 / 0.7 / 0.3 | 0.1 / 1.5 / 0.4 / 0.4 |
| Relegated clubs back in D1 at once | 54 / 55 / 55 / 53% | 56 / 58 / 56 / 58% |

The clause lowers about 260 contracts and saves about 23M CC per season in all.

## Open: one large debt born in D1

The 14.0M debt is one Elite club (seed 3943702941), which had never been in D2 when the debt began, so its own contracts had not been cut. It had 171M in cash, spent 73M on two purchases in the season its prizes fell from 83M to 18M, and could not cover its wages the season after. It was still paying in its sixth season in debt, with 12 players. On the other three seeds the total debt is lower twice and 0.1M higher once.

## Limits

- One run per seed.
- Results come from the neutral seeded match model, not the certified match adapter.
