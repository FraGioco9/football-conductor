# Minimum opening treasury — M0–M6

Owner direction: prioritize minimum opening treasury (not minimum total long-run issuance). B5 is no longer the preferred scenario. Frozen original four S0 artifacts, 23,552 players, 1,024 club-seed rows, actual unchanged wages. Exact digest readback and independent arithmetic executed locally: report digest da45706cf670f0fb7ea849bff32ee036e729704df0fd698c2d85f66e70624e79; script Git blob must equal f0bcb3c514b344d61a85b0019418182dd9e38936.

Run `python tools/economy-v2-balancing/minimum_cash.py ecov2-s0-*.zip` with precisely the four original artifacts described in README. Every scenario uses the maximum reserve required across all four seeds for each status; then round upward to whole millions, floor 1M (test assumption), preserve non-increasing cash by status. Minimality verified by decreasing each status by 1M under these constraints. This is a minimum conditional on the specified reward vector, not an unconstrained optimum over reward design or a guarantee for unseen cohorts. No runtime config mutation.

All values in millions CC. Order cash: Elite/High/Established/Developing/Modest; D1/D2: participation/points/placement. All 1024 rows covered under each counterfactual, not actual admission.

| Scenario | D1 | D2 | Rounded minimum cash | Opening total | Maximum annual issuance |
|---|---|---|---|---:|---:|
| M0 | 120/120/160 | 24/8/8 | 182/115/36/8/1 | 9712 | 4120 |
| M1 | 300/40/60 | 30/5/5 | 171/104/24/8/1 | 8416 | 4120 |
| M2 | 288/40/56 | 42/7/7 | 171/104/24/6/1 | 8224 | 4120 |
| M3 | 360/48/72 | 36/6/6 | 167/100/20/7/1 | 7872 | 4824 |
| M4 | 450/60/90 | 45/7/8 | 160/93/14/6/1 | 7056 | 5880 |
| M5 | 600/80/120 | 60/10/10 | 150/83/4/4/1 | 5744 | 7640 |
| M6 | 320/32/48 | 32/4/4 | 169/102/23/7/1 | 8160 | 4120 |
| BOUND (not recommended) | 400/0/0 | 40/0/0 | 164/97/17/6/1 | 7440 | 4120 |

BOUND removes all domestic performance incentives; it is only a fixed-pool sensitivity, not a universal lower bound. M3 uses 75% participation and 25% performance, no new normative requirement. M3 exact raw minima 166.110/99.108/19.353/6.3275/0M; practical minimum 167/100/20/7/1M, guarantees D1 22.5M, D2/S2 2.25M. Opening cash -20% vs B5 with same recurring ceiling, +58.7% vs B0. Minimum free after coverage 0.890/0.892/0.647/0.6725/1M; only 57/64 Elite and 127/128 High can afford their Academy list price before incremental wages. This diagnostic is not purchase eligibility. M2/M6 keep the original annual issuance ceiling. M5 nearly doubles recurring issuance, risking inflation. Max potential D1 revenue (all domestic plus both cups, optimistic upper bound) minus S1 wages worst seed: 338.7105M M0/M1/M6, 210.7105M M2, 978.7105M M3, 1938.7105M M4, 3538.7105M M5; D2 corresponding 45.265/45.265/45.265, 173.265,109.265,205.265,365.265M. These are aggregate ceilings, not performance or sustainable cashflow guarantees.

Fixed: ordinary salary formula/contract multipliers/factors, actual opening wage obligations; age16 target85/generation95/career99; progression, population and roster constraints; calendar/window, coverage formula and full D05F gate; G0 and conservative G1 derived only from lawful participation, no anticipated points/cups, no grants or cross-club netting; fees, Academy prices 25/8/4/1.5/.5M and cups 450/150M; AI policy and distribution weights unchanged. Adjustable only initial cash by status and domestic pool amounts/shares in this comparison. Floor and rounding and 75/25 split are diagnostic design choices, not approved constraints. Next compare reward incentives, actual additional wages/market affordability and recurring monetary flows before selecting one candidate. A3/D07/G3 remain gated; Phase 2 1/4 milestones, no production or calibration adoption yet.
