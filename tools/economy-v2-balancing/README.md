# Economy V2 — Phase 2 balancing, S0 sensitivity B0–B6

The active standalone uses the [Phase C rules](phase-c-parameters.md). The B0–B6 experiment below is historical. Its source baseline was #1077, main `64cbb577ecdf8797053058e6fb595a25347c8c7f`, tree `b262df801c42cf96fd477a7796182515cf3213d6`. Economy V1 is retired. The baseline runtime and its manifest are unchanged. This experiment evaluates counterfactual parameter sets against immutable salary obligations; it is not a new S0 admission, not a long-run simulation and not D07 certification.

## Evidence and reproducibility

Four original synthetic ZIP artifacts from [General #50156207362](https://github.com/FraGioco9/football-conductor/actions/runs/50156207362): 17165041488 (52841542), 17163997164 (3943702941), 17165815773 (1268400334), 17164112393 (1100082976). Artifact retention is limited. The script accepts these exact ZIPs or their extracted original JSON files; all four evidence digests, exact revision, structural readback, 256 clubs per seed, opening salary obligations/terms and baseline coverage are independently rechecked. Same four 5,888-player cohorts, no reroll, no salary changes.

```sh
python tools/economy-v2-balancing/audit.py ecov2-s0-52841542.zip ecov2-s0-3943702941.zip ecov2-s0-1268400334.zip ecov2-s0-1100082976.zip
```

Local actual execution: PASS; output report SHA-256 digest (excluding digest field) `7d09e39ab84a7cdce77f56e0e27fca9cd29393896f382dc186879f96e678414e`. Script reproduces baseline 826/1024 covered, 55 current deficits, 143 S2-only stress, 6,532,433,000 CC sum of deficits.

## Frozen and adjustable inputs

Fixed rule boundaries: ordinary salary formula and seasonal factor 0.85–1.15; term multipliers 100/105/110/120/130%, renewals and Academy contract rules; age-16 target ≤85, generated attributes ≤95 and career cap99; existing progression; 320/256/64 clubs and initial 23 players per active club, 35 physical/25 registered; 55+1 days, windows G1–12/G32–34; no debt waiver, no anticipated points/cup rewards, no cross-club netting, G1 stress = D2 participation per club, no A3 fallback. D05F coverage remains all-or-nothing for an actual manifest.

Frozen for this iteration (potential separate calibration, not newly approved permanent values): Academy prices in status order 25/8/4/1.5/0.5 M; Sovereign 450 M, Federation 150 M; reward weighting exponents and allocation rules; fees and AI F1 policy weights 30/25/25/15/5 and P4. Change only status cash and domestic pool amounts in sensitivity. No production config writes.

## Exact scenario parameters (million CC)

Status order: Elite, High, Established, Developing, Modest. Domestic order: participation / points / placement; amount per league per season. Cup pools remain 450/150 for all. All prices and salaries unchanged.

| Scenario | Cash by status | D1 | D2 | Opening cash | Max annual emission | Covered/1024 |
|---|---|---|---|---:|---:|---:|
| B0 | 75/40/20/10/5 | 120/120/160 | 24/8/8 | 4960 | 4120 | 826 |
| B1 | 185/115/40/10/5 | 120/120/160 | 24/8/8 | 10400 | 4120 | 1024 |
| B2 | 180/115/35/10/5 | 200/90/110 | 32/4/4 | 10000 | 4120 | 1024 |
| B3 | 170/100/30/10/5 | 320/120/160 | 80/40/40 | 9040 | 6680 | 1024 |
| B4 | 185/115/40/10/5 | 200/120/160 | 48/16/16 | 10400 | 5080 | 1024 |
| B5 | 180/110/35/10/5 | 240/96/144 | 32/8/8 | 9840 | 4824 | 1024 |
| B6 | 185/115/35/10/5 | 240/96/144 | 32/8/8 | 10080 | 4824 | 1024 |

For each row, use existing wage obligations O0/O1, X=O0−G0, Y=O1−G1, R=max(0,X,X+Y), deficit=max(0,R−C), spendable=max(0,C−R). G0 is participation/16 in the current division, G1 is D2 participation/16. No assumed new contracts, performance or liquidity offsets. Actual S0 rows have H=debt=0 and no intra-season prefixes; the actual reducer's other gates remain untouched. Baseline S1 wages 3,697,137,500–3,736,024,500 CC, mean 3,712,078,250 CC. S2 binding wage obligations 2,607,236,000–2,678,013,500 CC. 93.6% of baseline shortfall is S2 additional reserve. All six counterfactual alternatives have zero deficits on these rows, not unseen-seed guarantees.

## Proposed B5 for further investigation, not adopted

D1 pools 240/96/144 (total 480, shares 50/20/30%); D2 32/8/8 (total 48, shares 66.67/16.67/16.67%). Guarantees D1 15M, D2 2M, S2 conservative 2M. Cash 180/110/35/10/5. Total opening cash +98.4%; recurring issuance max +17.1%. B5 balances additional recurring support with performance incentives, but the near-doubling of initial cash is a material risk, not a final target. High and Established have ample cash relative to Academy prices. Minimum and average spendable after existing coverage (M CC, rounded):

| Status | Minimum | Mean | Can afford one status-tier Academy list price before incremental wages |
|---|---:|---:|---:|
| Elite | 6.140 | 56.684 | 59/64 |
| High | 3.142 | 55.715 | 127/128 |
| Established | 7.897 | 31.095 | 256/256 |
| Developing | 3.173 | 9.088 | 384/384 |
| Modest | 4.888 | 4.999 | 192/192 |

List-price affordability is not a legal purchase test and excludes incremental contract wages. Next: compare actual marginal Academy/market affordability, domestic and international distribution, annual sources/sinks and renewal exposure; then propose one parameter set and consistently update manifest/config/reward and admission consumers/guards and tests. Independent full population validation required on the chosen parameterized candidate. Actual campaign/ordinary A3/D07/G3 remain gated. No integration, deploy, remote DB, merge or commercial activation. Phase 2 checklist: [x] baseline and opening sensitivity; [ ] reward/sink/market calibration; [ ] select and implement coherent candidate; [ ] independent validation. No percentages inferred from test counts.
