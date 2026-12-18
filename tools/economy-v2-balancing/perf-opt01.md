# OPT-01 — ECOV2-PERF-01 (#1090)
Draft/HOLD. No execution without explicit owner approval; no workflow integration. Frozen C1 and separate score-only diagnostic, ordinary Sporting XP NOT_MODELLED. No change to historical run #50187750700, no adoption or D07 certification. This is diagnostic instrumentation, not a speed improvement itself.

## Protocol
Clean exact-head checkout, Node 22, existing backend lockfile, fresh external output directories. Only after owner approval:
- `node --test tools/economy-v2-balancing/perf-opt01.test.mjs` and existing diagnostic tests.
- `node --experimental-strip-types tools/economy-v2-balancing/perf-opt01.mjs --owner-authorized-opt01 micro SEED SHA /tmp/micro`
- `node tools/economy-v2-balancing/perf-opt01.mjs --owner-authorized-opt01 baseline SEED SHA 1 /tmp/baseline`
- `node tools/economy-v2-balancing/perf-opt01.mjs --owner-authorized-opt01 profile SEED SHA 1 /tmp/profile`
- `node tools/economy-v2-balancing/perf-opt01.mjs --owner-authorized-opt01 verify /tmp/baseline/campaign/report.json /tmp/profile/campaign/report.json /tmp/baseline/probe.json /tmp/profile/probe.json`

5/50 require corresponding prior completed reports in each mode. Seeds 52841542, 3943702941, 1268400334, 1100082976. B01 measures clone, serialization, digest, suitability, invariant and AI alternatives on the actual frozen S0, with five samples after warmup and output/state digest checks. B02/B03 use first day/seven day timing prefixes from complete runs, not independent truncated executions. B04/B05/B06/B07 map to one/four seed 1/5/50 seasons. Each run preserves failure/partial evidence. Never substitute synthetic success for a HOLD.

Profile mode collects CPU profile, GC count/duration, direct counters at checked call sites, CPU usage, sampled heap/RSS peaks and OS RSS high-water mark. Heap is an **observed** peak, not an absolute allocator high-water mark. Counts cover instrumented standalone diagnostic call sites, not every backend internals call. Direct counters exclude witness serialization. Both modes collect identical deterministic full-state and projected daily witnesses and RNG input-sequence hash; their overhead is common and reported separately. Compare median and p95 on identical Node/host across three authorized short replicates. Target <5% profile overhead relative to witness baseline; also measure uninstrumented campaign wall time separately, so common evidence cost is not misrepresented. No performance certification from a profile alone.

## Equivalence evidence map (proposed mapping; historical EQ definitions not asserted)
- EQ-01 exact revision/tree and seed; EQ-02 scenario/version/configuration; EQ-03 official=false and XP NOT_MODELLED; EQ-04 report integrity/status/completed annual series.
- EQ-05 daily/transition continuity and revision; EQ-06 full state digest; EQ-07 ordered RNG input transcript; EQ-08 club/finance; EQ-09 players/progression; EQ-10 fixture schedule; EQ-11 match results; EQ-12 receipts; EQ-13 rights; EQ-14 market; EQ-15 settlement flags/clock; EQ-16 annual digest binding.
- Same report and exact witnesses are required, not tolerances. Receipt/state digests are computed using the canonical serialization; no substituted or official sporting outcomes. Profile counters and resource evidence required. A mismatch fails closed. These are diagnostic equivalence checks, not independent D07 certification.
- No tests or benchmark executed at implementation time. OPT-02–07 deferred. Target 50 completed seasons within 60 minutes remains unmeasured.
