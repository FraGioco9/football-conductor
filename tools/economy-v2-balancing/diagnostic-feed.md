# C1 outcome-only diagnostic experiment (not D07, not official)

Owner continuation after explicit proposal for a separate diagnostic feed. Reuses existing deterministic outcomeOnly score generator (canonical frozen XI / schedule), C1 economics and daily Natural + Training. Deliberate scenario assumption: ordinary match Sporting XP is **NOT MODELLED**; no simulated minutes/rating/appearance, no A1/A2/A3 fallback in canonical engine. B1 administrative logic is unchanged. Therefore long-run suitability is conditional on this scenario, not the actual future gameplay equilibrium or a rigorous lower bound. Review at 09:00 UTC, results at 18:00 UTC: explicit experimental receipt-clock choices; all existing market cutoffs remain. No official result or eligibility waiver.

Temporary diagnostic copy has a distinct runtime version. Canonical code/manifest is untouched, A3 stays blocked in approved #1078, the canonical verifier rejects the diagnostic version. Patch anchors require exact source match, and approved canonical bytes/source pins are checked before copying. The diagnostic copy alone accepts tagged score-only receipts and validates regulation/aggregate/ET/penalties, never pretends that an ordinary match was a forfeit. Existing financial, registration, fixture/closing seal, management, ledger and rollover guards remain. Any HOLD stops rather than skips fixtures or forces rollover. No official approval, G3, live/DB actions or deployment. No automated workflow added.

Commands after checking out this isolated candidate and installing the pinned backend dependencies:

`node --test tools/economy-v2-balancing/diagnostic-feed.test.mjs tools/economy-v2-balancing/annual-quality.test.mjs`

`node --experimental-strip-types tools/economy-v2-balancing/run-diagnostic.mjs --diagnostic-no-ordinary-xp 52841542 <exact HEAD> 1 <new output directory>`

First 1 and 5 season proofs; only after those are actually reviewed, repeat 50 for all four seeds. Existing integrated runtime is not performance-qualified for this workload; potential expensive state copies and receipt histories, availability/role-matching or membership HOLD. No estimate or claim of 50 completed seasons. Output reports actual completed G56 snapshots, partial HOLD prefix, aggregate roster metrics, cash/held/debt, result counts, version and state digest. Not full independent ledger/replay evidence. The 200 world-season diagnostic is a separate experimental slice, not the 1000-world-season D07 certification campaign.

Reproducible witness inventory: four seeds × four modes × 32 test XIs = 512 outcomes, 512 deterministic replays, 54 ET, 27 penalties and 52 draws in the preliminary V8 SHA-256 reference harness. These are fixture scores, not actual S0 teams or completed seasons. Native Node full-season execution remains NOT RUN. The runner now enforces same-seed/same-exact-revision successful 1-season proof before 5, and 1+5 before 50, via digest-bound JSON inputs; does not treat an interrupted run as successful. Canonical C1 subtree and diagnostic file bytes are pinned, final/partial reports written atomically with SHA256. Use prior report paths as final arguments for the 5/50 command.

## Temporary lineup XP for #1078 and #1068

Each of the 22 verified starters receives one full neutral match XP reference
(the player's seasonal Sporting budget divided by 25, rounded once). The
existing role weights and progression thresholds apply to the position in
the frozen XI, including eligible secondary positions. The XP is posted
atomically with the fixture receipt. Bench players receive no XP from this
rule. Score, minutes, ratings, and substitutions do not enter the calculation.

The temporary profile has its own diagnostic version and labels its receipts
`NEUTRAL_STARTERS`. The current result feed supplies the verified XIs. A
future certified match feed can supply minutes and other match evidence for
the full policy going forward.

Use `--diagnostic-lineup-xp` in place of the old flag for a one-season local
run. The profile does not produce annual roster-quality metrics. The targeted
functional check runs with
`node --test tools/economy-v2-balancing/lineup-xp.test.mjs`.
