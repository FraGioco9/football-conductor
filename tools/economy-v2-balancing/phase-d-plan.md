# ECOV2 Phase D — plan

**D1–D4 are complete for the temporary lineup-based profile. D5 is complete in DEV through [#1273](https://github.com/FraGioco9/football-conductor/pull/1273).** The standalone uses the [approved Phase C values](phase-c-parameters.md).

## Steps

| Step | What it does | Depends on |
|---|---|---|
| D1. Align the branch | Align `economy-v2/balancing` with `main` and preserve the general checks and the four-seed opening audit | — |
| D2. Rules and configuration | Move the approved values and rules into the standalone model, including corrected opening cash. Use the approved Phase C configuration | D1 |
| D3. Check of the rules | Validate the replacement configuration with an independent opening audit and the standalone suite, then run 1, 5 and 50 seasons on the four seeds with the approved opening cash | D2 |
| D4. Temporary lineup-based validation | Use a scheduled result and verified starting lineups to check match XP, replay and day advancement in the standalone | D3 |
| D5. Game accounting | Whole CC in ledger, payroll and contracts, with the Season 0 salaries: one single migration (#1231 part B, #1233) | D4 |
| D6. Prizes, opening cash, salaries | Replace `draft-5`, credit the full league guarantee on day 28, and integrate the approved opening cash and relegation clause | D5 |
| D7. Market, Academy and AI clubs | Transfers and loans (#587), Academy (#586), and automated club market rules | D6 |
| D8. Pages | Amounts and new screens in five languages | D6, D7 |
| D9. Acceptance | Test the full Economy V2 flow with the temporary match engine on an isolated world (#791), then activate with approval | D4–D8 |

D1–D4 are delivered in [#1078](https://github.com/FraGioco9/football-conductor/pull/1078). [#1068](https://github.com/FraGioco9/football-conductor/issues/1068) tracks the remaining stages.

## D3 local verification

The standalone suite passed 130/130 tests on `5421443c`. The neutral simulation completed 50 seasons on each of the four approved seeds. Opening balances reconciled for 1,024 clubs across the four worlds. All 200 season closes passed the checks for nonnegative balances, cash and debt conservation, and issuance of 4.880bn CC. The independent five-season replays matched the corresponding prefixes for seeds 1268400334 and 1100082976.

| Seed | Opening cash (bn CC) | S1 cash | S5 cash | S50 cash | S50 debt (M CC) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 52841542 | 5.532 | 5.811 | 7.113 | 7.802 | 0.000 |
| 3943702941 | 5.557 | 5.858 | 7.605 | 7.821 | 0.000 |
| 1268400334 | 5.526 | 5.880 | 7.245 | 8.024 | 0.016 |
| 1100082976 | 5.593 | 5.819 | 7.339 | 7.202 | 0.000 |

Across seasons 11–50, mean cash was 7.704bn CC, mean wages 4.145bn CC, and mean debt 0.804M CC. A world averaged 0.66 clubs with debt, 83.3 transfers, and 5.7 clubs with fewer than 18 players. From season 20 onward, cash ranged from 6.556bn to 8.488bn CC. The highest single-club debt was 10.131M CC. Every club kept at least 11 players and had a goalkeeper at every season close.

D07 certification is a separate stage.

## D4 temporary lineup-based validation

Use the data available from the temporary match engine: a result linked to
its scheduled fixture and the verified starting XIs, with each player's
fielded role. Credit each of the 22 starters once with the full neutral
match XP reference in that role. The rule uses neither minutes nor ratings
and awards no match XP to the bench.

The local managed-day check uses the standalone score-only engine and
verified lineups. It records result and XP together, advances the calendar,
and accrues wages. It also checks that the day holds before result recording,
a reserve receives only ordinary daily progression, and replay leaves the
final state unchanged. This check is the D4 prerequisite for D5. D9 covers
the corresponding flow with the game's `temporary-lineup-v1` feed before
activation. The lineup diagnostic and standalone managed-day suites
passed 37/37 tests locally.

## Later certification for full match XP

The
[approved D07 protocol](https://github.com/FraGioco9/football-conductor/issues/1068#issuecomment-7708718520)
applies when the certified match feed is available. The approved
[A3 rule](https://github.com/FraGioco9/football-conductor/issues/1068#issuecomment-7746186310)
requires a certified result, official ratings and complete, non-overlapping
participation minutes by actual role. Those inputs are tracked in
[#919](https://github.com/FraGioco9/football-conductor/issues/919),
[#922](https://github.com/FraGioco9/football-conductor/issues/922) and
[#967](https://github.com/FraGioco9/football-conductor/issues/967).
Full match XP and its certification can proceed once those inputs are ready.

On `2aa6fb67ba0adf577739509e0076325fbca70ab1` the local
`run-d07-evidence.mjs` report passed 117/117 tests and verified 269 pinned
sources. All 38 behavioral matrix entries have partial fixture evidence.
Across the full 68-entry trace, 56 are partial, 1 is blocked (A3) and 11
are unrun. The report remains `NOT_CERTIFIED`, with evidence digest
`ff2d2359cc2baa14d2073fba58fdcb3d8461fc857c5d13f16a0248ac9111d2cd`.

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

Club coaches are deferred. Before D7, decide which market rules apply to all clubs and which guide automated clubs.

## Details to keep

- The relegation-risk rule stays a caution on signings: a D1 club at risk still receives the 7M guarantee, but counts 1M when it plans. So it can use 6M less than its budget at the first market.
- The guaranteed cup amount (2M / 0.7M) is on top of the budget for the 48 qualified clubs.
