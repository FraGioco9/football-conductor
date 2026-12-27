# ECOV2 Phase B — funded signings

Diagnostic evidence for Phase C: not certification, not parameter approval. The rule has been part of the baseline since the owner decision of 27 Dec 2026; `fundedSignings:false` turns it off. The right-hand column below was the baseline until the round prizes joined it the same day, see [`phase-b-round-prizes.md`](phase-b-round-prizes.md); the runs below need `prizes:'B-overlap'`.

**Result: debt almost disappears on all four seeds, with the same average squad quality. The cost is three times as many unpayable renewals and more short squads, mostly in D2.**

## Rule

Every signing, renewals included, must fit in the club's free money: unlocked cash plus the guaranteed prize, less the wages and penalties already due this season. A club in debt has no free money. The earlier limits, such as expected prizes, still apply.

- Transfers, ordinary free agents and paid Academy players already had this limit. The rule adds renewals, cover for missing formation roles and the emergency intake under 18.
- Exempt: the free Academy youngster, the last resort under 11 players, and the Academy replacement in a forced sale, which the sale pays for.
- Running contracts are not touched. Only the current season is checked.

## Runs

- Engine at `57b7863`, 50 seasons, 4/4 seeds completed with the rule on.
- The previous baseline column comes from [`phase-b-prudent-wages.md`](phase-b-prudent-wages.md); it was not run again. With the rule off, five seasons on seeds 3943702941 and 52841542 are identical to the previous engine.
- Issuance is exactly 4.880bn, and the cash identity holds in every season. No club falls below 11 players or is without a goalkeeper.

## Comparison

Means over seasons 11–50 and the four seeds, unless stated.

| | Previous baseline | Funded signings |
|---|---:|---:|
| Clubs in debt | 14.4 | 2.7 |
| Total debt (M) | 53.6 | 4.7 |
| Total debt, season 50 (M) | 84.5 | 17.1 |
| Debt spells, all seasons and seeds | 855 | 177 |
| Spells of 10+ seasons | 38 | 3 |
| Clubs under 18 players | 28.6 | 34.6 |
| Clubs that cannot fill every formation role | about 68 | 76.7 |
| Renewals not payable, per season | 34.2 | 110.9 |
| Mean suitability | 72.85 | 72.92 |
| Wages paid per season (bn) | 4.02 | 4.03 |
| Academy spending per season (M) | 702 | 691 |
| Total cash (bn) | 11.7 | 11.8 |
| Cash held by D1 / D2 (bn) | 11.3 / 0.5 | 11.3 / 0.5 |

By seed (52841542, 3943702941, 1268400334, 1100082976):

- Clubs in debt: 14.5 → 2.1, 14.4 → 2.3, 13.1 → 2.9, 15.5 → 3.6.
- Total debt (M): 69.0 → 2.0, 41.7 → 3.2, 42.3 → 6.2, 61.4 → 7.4.

## Reading

- **The debt effect is solid.** The worst seed with the rule (3.6 clubs) is far below the best seed before it (13.1).
- **The short squads are mostly in D2:** 28.7 of the 34.6 clubs under 18. With the rule on, 11.4 clubs a season have fewer than 14 players, and 77 spells under 18 last 10 seasons or more.
- **The debt that remains is at the bottom.** In 154 of the 177 spells the club had 12 players when it entered debt; 43 clubs had just been relegated.
- **Debt is not zero and still moves in waves:** 8–10 clubs are in debt at season 50, and 35 spells are still open.

## Limits

- The previous baseline's values for clubs under 14 players, last-resort signings and long short-squad spells were not recorded, so those figures have no comparison.
- Mean suitability covers all clubs; it does not show how much weaker the short D2 squads are.
- The guaranteed prize is a small part of D2 income (0.75M per club, against an average prize of about 3.1M). A less strict measure was not tried.
