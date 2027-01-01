# Temporary lineup XP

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

Run the managed-day check as described in the [README](README.md). The optional one-season runner records opening and settlement snapshots, fixture counts, cash and debt. A blocked managed day stops the run and records the last committed state. This profile is isolated from the official D07 evidence path.
