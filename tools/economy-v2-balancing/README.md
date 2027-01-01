# Economy V2 balancing

The active standalone configuration is `ECOV2-CC-SYN-v3`. See the [approved
parameters](phase-c-parameters.md) and the [Phase D plan and evidence](phase-d-plan.md).
Install the pinned dependencies with `npm --prefix backend ci` and run the
commands from the repository root.

## Opening state and forward simulation

Use one of the four approved seeds listed in the Phase D plan. The first
command writes the opening world. The second runs the neutral calibration
for the requested number of seasons.

```sh
node tools/economy-v2-balancing/calibration-s0.mjs 52841542 /tmp/ecov2-s0.json
node tools/economy-v2-balancing/run-forward.mjs 5 /tmp/ecov2-s0.json
```

## Temporary lineup XP

The [lineup profile](diagnostic-feed.md) awards full neutral match XP to
the verified starters in their starting roles. The focused test covers
one managed day, including fixture settlement, payroll and replay.

```sh
node --test tools/economy-v2-balancing/*.test.mjs
```

For a local season with the lineup profile, use a clean checkout and a new
output directory.

```sh
node tools/economy-v2-balancing/run-diagnostic.mjs --diagnostic-lineup-xp 52841542 "$(git rev-parse HEAD)" 1 /tmp/ecov2-lineup
```

Full match XP and D07 certification depend on the official match feed
tracked in #919, #922 and #967.

[Historical calibrations and proposals](https://github.com/FraGioco9/football-conductor/tree/1e334d3cb2e8188a7b69abd3e84330c43901e4ae/tools/economy-v2-balancing)
can be reproduced from their original Git revision.
