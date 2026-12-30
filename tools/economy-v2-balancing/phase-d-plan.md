# ECOV2 Phase D — plan

**Status: D1 and D2 implemented locally.** The active standalone configuration uses the Phase C rules. D3 and later steps need their own owner approval. Input: the [approved Phase C values](phase-c-parameters.md).

## Steps

| Step | What it does | Depends on |
|---|---|---|
| D1. Align the branch | Align `economy-v2/balancing` with `main` and preserve the general checks and the four-seed opening audit | — |
| D2. Rules and configuration | Move the approved values and rules into the standalone model, including corrected opening cash. Replace C1 and remove superseded configurations from active use. Keep historical runs reproducible from their original Git revisions | D1 |
| D3. Check of the rules | Validate the replacement configuration with an independent opening audit and the standalone suite, then run 1, 5 and 50 seasons on the four seeds with the corrected opening cash (288M more than simulated) | D2 |
| D4. Certification (D07) | Independent check with real match results instead of the neutral model | D3, #967, #922 |
| D5. Game accounting | Whole CC in ledger, payroll and contracts, with the Season 0 salaries: one single migration (#1231 part B, #1233) | D4 |
| D6. Prizes, opening cash, salaries | The game still has the older prize schedule (`draft-5`) and no relegation clause | D5 |
| D7. Market, Academy and AI clubs | Transfers and loans (#587), Academy (#586), rules for clubs without a coach. Offers do not exist in the game yet | D6 |
| D8. Pages | Amounts and new screens in five languages | D6, D7 |
| D9. Acceptance | Full test on an isolated world (#791), backup, then activation | All |

D1 to D3 stay in this Draft/HOLD PR and do not touch the game. D5 onwards needs separate PRs from `main`. Remote migrations, deploys, CI runs and activation are always separate approvals.

## D2 local verification

The standalone suite, targeted regression checks and offline build passed. A
synthetic opening run with seed `52841542` generated 5,888 players across 256
clubs. Every club had its exact approved free budget after the league guarantee
and opening wages. Total opening cash was 5,532,129,250 CC, above the historical
Phase C range of 5.08–5.13bn CC. The historical range is a comparison point for
D3. The other three seeds and the multi-season runs are pending.

## Decisions still needed

1. **Coach salaries (before D4).** In the game a club can also pay a coach. The simulation has no coach salaries, so their weight on club finances is UNKNOWN.
2. **When the guaranteed prize is paid (before D6).** The approved rules count it from the first day of the season. The game documentation pays participation on day 28.
3. **Clubs with a human coach (before D7).** Which rules are limits for everyone, such as signings the club can pay, and which only guide AI clubs, such as squad depth and signing levels.

## Details to keep

- The relegation-risk rule stays a caution on signings: a D1 club at risk still receives the 7M guarantee, but counts 1M when it plans. So it can use 6M less than its budget at the first market.
- The guaranteed cup amount (2M / 0.7M) is on top of the budget for the 48 qualified clubs.
