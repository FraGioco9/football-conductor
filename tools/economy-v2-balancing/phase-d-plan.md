# ECOV2 Phase D — plan

**Status: D1–D3 complete locally.** The active standalone uses the Phase C rules. D4 and later steps need their own owner approval. Input: the [approved Phase C values](phase-c-parameters.md).

## Steps

| Step | What it does | Depends on |
|---|---|---|
| D1. Align the branch | Align `economy-v2/balancing` with `main` and preserve the general checks and the four-seed opening audit | — |
| D2. Rules and configuration | Move the approved values and rules into the standalone model, including corrected opening cash. Replace C1 and remove superseded configurations from active use. Keep historical runs reproducible from their original Git revisions | D1 |
| D3. Check of the rules | Validate the replacement configuration with an independent opening audit and the standalone suite, then run 1, 5 and 50 seasons on the four seeds with the corrected opening cash (288M more than simulated) | D2 |
| D4. Certification (D07) | Independent check with real match results instead of the neutral model | D3, #967, #922 |
| D5. Game accounting | Whole CC in ledger, payroll and contracts, with the Season 0 salaries: one single migration (#1231 part B, #1233) | D4 |
| D6. Prizes, opening cash, salaries | Replace `draft-5`, credit the full league guarantee on day 28, and integrate the approved opening cash and relegation clause | D5 |
| D7. Market, Academy and AI clubs | Transfers and loans (#587), Academy (#586), rules for clubs without a coach. Offers do not exist in the game yet | D6 |
| D8. Pages | Amounts and new screens in five languages | D6, D7 |
| D9. Acceptance | Full test on an isolated world (#791), backup, then activation | All |

D1 to D3 stay in this Draft/HOLD PR and do not touch the game. D5 onwards needs separate PRs from `main`. Remote migrations, deploys, CI runs and activation are always separate approvals.

## D3 local verification

The standalone suite passed 130/130 tests on `5421443c`. The neutral simulation completed 50 seasons on each of the four approved seeds. Opening balances reconciled for 1,024 clubs across the four worlds. All 200 season closes passed the checks for nonnegative balances, cash and debt conservation, and issuance of 4.880bn CC. The independent five-season replays matched the corresponding prefixes for seeds 1268400334 and 1100082976.

| Seed | Opening cash (bn CC) | S1 cash | S5 cash | S50 cash | S50 debt (M CC) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 52841542 | 5.532 | 5.811 | 7.113 | 7.802 | 0.000 |
| 3943702941 | 5.557 | 5.858 | 7.605 | 7.821 | 0.000 |
| 1268400334 | 5.526 | 5.880 | 7.245 | 8.024 | 0.016 |
| 1100082976 | 5.593 | 5.819 | 7.339 | 7.202 | 0.000 |

Across seasons 11–50, mean cash was 7.704bn CC, mean wages 4.145bn CC, and mean debt 0.804M CC. A world averaged 0.66 clubs with debt, 83.3 transfers, and 5.7 clubs with fewer than 18 players. From season 20 onward, cash ranged from 6.556bn to 8.488bn CC. The highest single-club debt was 10.131M CC. Every club kept at least 11 players and had a goalkeeper at every season close.

Opening cash ranged from 5.526bn to 5.593bn CC. Phase C recorded 5.08–5.13bn CC. Applying the salary modifier a second time to the D3 cohorts gives 5.123–5.193bn CC as a diagnostic comparison. The historical calculation has not been independently recovered.

The [historical Phase B campaign](diagnostics/phase-b-salary-curve.md) averaged 7.74bn CC cash, 4.14bn CC wages, 0.2M CC debt and 85 transfers per world-season in the same window. Its cash range from season 20 was 7.3–8.2bn CC. Its highest single-club debt was 2.4M CC. D07 certification is a separate stage.

## D4 diagnostic preflight

The local DEV 11v11 laboratory ran the same fixture twice with two 30-second
halves. It reached full time at tick 5740 in both runs, with 22 players and a
provisional score of 0–0. The period and restart records replayed identically.
The engine code matched `main@b1481248` in the `match-engine/` subtree. The
clock suite passed 6/6 tests.

The laboratory exposes a provisional score and period and restart records.
Its output contains no official match result or match authority. D07 needs a
verified result bound to the scheduled fixture and its players, along with
verified role participation and ratings for sporting XP. These inputs remain
open in [#919](https://github.com/FraGioco9/football-conductor/issues/919),
[#922](https://github.com/FraGioco9/football-conductor/issues/922) and
[#967](https://github.com/FraGioco9/football-conductor/issues/967).

The Economy V2 regression suite passed 29/29 tests. An ordinary fixture
without verified A3 evidence holds both result recording and day advancement.
The snapshot digest is identical before and after each hold, including results,
XP, rewards and accounting. Execute the first D07 integration proof once a
verified match result is available. The diagnostic preflight is complete and
D07 certification is on hold.

### D07 standalone evidence refresh

On `2aa6fb67ba0adf577739509e0076325fbca70ab1` the local
`run-d07-evidence.mjs` report passed 117/117 tests and verified 269 pinned
sources. All 38 behavioral matrix entries have partial fixture evidence.
Across the full 68-entry trace, 56 are partial, 1 is blocked (A3) and 11
are unrun. The fixture links now use the approved rank and cup prizes
and the current opening and rollover tests. The report remains
`NOT_CERTIFIED`, with evidence digest
`ff2d2359cc2baa14d2073fba58fdcb3d8461fc857c5d13f16a0248ac9111d2cd`.

### First D07 integration proof

The closure of [#1027](https://github.com/FraGioco9/football-conductor/issues/1027)
certified unification of the development engine. The
[Match Engine roadmap](https://github.com/FraGioco9/football-conductor/issues/452)
still lists final engine certification and official match integration as
outstanding. The game source on `main@bbdb57e7` records results from
`temporary-lineup-v1` and exposes `test-rating-v1` where available.

Use an isolated match receipt bound to its season, scheduled fixture and
frozen lineups, with certified result, player participation and official
ratings. Under
[the approved A3 rule](https://github.com/FraGioco9/football-conductor/issues/1068#issuecomment-7746186310),
participation needs complete, non-overlapping minutes by actual role.
Compute appearance and time XP once per player and distribute the XP by
role share. Show that recording and replay produce the same result and XP
without a second credit, that the next day can advance, and that missing or
inconsistent evidence leaves the prior state intact. This is the first
integration proof within the
[approved D07 protocol](https://github.com/FraGioco9/football-conductor/issues/1068#issuecomment-7708718520).

### Temporary lineup XP

The approved local diagnostic gives each of the 22 verified starters a full
neutral match XP reference in the position fielded. The managed-day check
records the score and XP together, then advances the calendar and accrues
wages. It also checks that the day holds before result recording, a reserve
receives only their usual daily progression, and replay leaves the final
state unchanged. No seasonal measurement was requested.

The lineup path remains a local diagnostic. D07 still needs the certified
match adapter and evidence above. D5 follows D4 under the current plan.

## Participation reward timing (before D6)

| | Economy V2 standalone | Current game reward policy |
|---|---|---|
| Guaranteed league prize | 7M CC per D1 club and 1M CC per D2 club, credited in full on day 1 | The draft-5 policy credits half of participation on day 28 and half on day 56 |
| Cup rewards | Included in the day 56 settlement, including the minimum for qualified clubs | The draft-5 participation split also applies to cups |
| Results-based rewards | Day 56 settlement | Day 56 settlement |

**Approved for D6.** Credit the full league participation guarantee on
day 28 after official entrants are confirmed and the payment is funded.
Each D1 club receives 7M CC and each D2 club receives 1M CC. The credit
precedes the winter market on days 32–34. On day 56, pay the remainder due
by league position after deducting the guarantee already credited, and
settle cup rewards. Total annual issuance stays at 4.88bn CC.

Keep the approved opening-cash formula. Follow the normal payroll and
commitment rules when determining the funds available for the winter
market. The owner waived the separate first-market liquidity check for
this decision. This schedule is approved for implementation in D6.

## Deferred

Coach roles and salaries are deferred by owner decision. They are outside
the current Economy V2 scope and are no longer a prerequisite for D4.
Before D7, decide which market rules apply to all clubs and which guide
automated club management.

## Details to keep

- The relegation-risk rule stays a caution on signings: a D1 club at risk still receives the 7M guarantee, but counts 1M when it plans. So it can use 6M less than its budget at the first market.
- The guaranteed cup amount (2M / 0.7M) is on top of the budget for the 48 qualified clubs.
