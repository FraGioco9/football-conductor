# OPT-01 — issue #1090
HOLD. No execution without explicit owner approval. No workflow added. Base 5d96e017005d026dad46f84ed2e04cf9b21219bc; target diagnostic branch, not main or canonical C1. No changes to #1078/#1089 or their run.

## Protocol
Use clean exact-head checkout, Node 22, existing backend lockfile, fresh external output directories. After authorization run node --test tools/economy-v2-balancing/perf-opt01.test.mjs and existing diagnostic tests. Run baseline and profile separately on same exact revision and seed:
node tools/economy-v2-balancing/perf-opt01.mjs --owner-authorized-opt01 baseline SEED SHA 1 /tmp/baseline
node tools/economy-v2-balancing/perf-opt01.mjs --owner-authorized-opt01 profile SEED SHA 1 /tmp/profile
node tools/economy-v2-balancing/perf-opt01.mjs --owner-authorized-opt01 verify /tmp/baseline/campaign/report.json /tmp/profile/campaign/report.json

5 and 50 require corresponding prior completed reports in each mode. Seeds 52841542, 3943702941, 1268400334, 1100082976. B04/B05/B06/B07 map to one/four seed 1/5/50 seasons. B02/B03 use first day/seven day timing prefixes from complete runs, not independent truncated executions. B01 microbenchmarks and direct operation counters, peak RSS/heap instrumentation remain pending; CPU profiles and GC traces provide initial attribution only. No claim of complete EQ-01–16 from report comparison alone; daily state, RNG and receipt equivalence require additional evidence. Compare median and p95 of three authorized short replicates, record environment and overhead; target <5% instrumentation overhead, no tolerance on substantive report fields. HOLD on mismatch or failure. No optimizations OPT-02–07. No D07 certification.
