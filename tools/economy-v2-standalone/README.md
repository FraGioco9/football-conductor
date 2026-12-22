## C1 balancing candidate — current normative runtime (Draft/HOLD)

The original baseline is historical. See [selected C1 parameters](../economy-v2-balancing/selected-parameters.md) and owner decisions in #1068 comments 7822329642, 7822456656 and 7822855240. The runtime config is now versioned ECOV2-CC-SYN-v2-C1; seed domains and player generation IDs remain unchanged, so the four previously frozen salary/cohort digests can be independently compared. Mandatory current-season reserve and spendable/status are distinct from the explicitly named forecast fields. S+1 stress alone does not block current spending; mandatory liabilities and holds persist, with new current coverage at rollover. Opening cash is funded exactly once after player contracts exist, with equality after actual G1 participation and a fail-closed negative grant. No automatic later top-up. D1/D2 480M/50M, split 30/30/40 and 40/30/30; placement exponent3; cup pools360/120M; Academy20/10/5/2.5/.75M; free budget30/16/10/8/1.5M. C1 preflight requires exact four-seed immutable salary/cohort hashes, 256/256 current arithmetic admission per seed, exact individual cash and equal free budget; independently records forecast. The synthetic D07 certification and A3 remain HOLD. No actual production adoption. All material below before this revision is historical, not current C1 authority.

# ECOV2-CC-SYN-01 — standalone CC-only implementation baseline

**Current pre-merge boundary:** General #50150787946 passed 104/104 standalone tests on `282c2964`; all prior checkpoint descriptions below are historical. The merge preflight reuses the same economic rules, verifies the combined main/PR tree and evaluates the four approved S0 seeds for structural integrity and independent financial arithmetic. Financial HOLD is a reported outcome, never permission to open a world. D07 certification, A3, full campaigns, commercial activation and game integration remain separate. No balancing parameters have changed.

## Historical implementation record

Authority: #1068 comments 7746287642, 7747343476, 7747422304, 7747548906, 7747678205. Same isolated candidate; no execution or publication. All 62 decisions, six clarifications, B/P4, B0 and TIME A3-R/C3 unchanged; A3 deferred. Main parent fe89546c6345af44ce63592eec5cda154c129119.

## Connected source
- manifest.json/config.js: normative configuration, individual source pins, exact S0 age/role/tier/term quotas, 68 trace rows / 38 behavioral matrix IDs, all evidence NOT RUN or BLOCKED.
- core.js/domain.js: original monetary arithmetic plus exact F1, balanced age strata, retained matching, outcome-only adapter including second-leg forfeits, deterministic keys and idempotent transaction base.
- canonical-adapters.mjs, daily-adapter.ts, neutral-maturation-adapter.ts: pure pinned generator/progression, /55 daily planner and explicitly theoretical private neutral maturity reference (not an A3 fallback). V42 synthetic portrait snapshot uses the same canonical catalogue-name provenance resolver as generation-command; no actual images, DB or permanent identity allocation.
- source-hash.ts/calendar-adapter.ts/schedule-adapter.ts/standings-adapter.ts: isolated canonical hash and S1 marker/initial schedule source; D04B correction for double forfeits in standings and head-to-head. Knockout phase generation and qualification integration still incomplete.
- genesis.mjs: canonical S0 bootstrap, retained synthetic payload validation and deterministic matching, conditional private maturity path, generation cap95/primary target cap90 fail-closed, private progression and portrait provenance, salary/contract and D05F arithmetic, initial synthetic schedule, explicit registration snapshot, manifest digest, deterministic nested management shares. No population produced. Retained matching compatibility and maturity distribution/reference and all canonical parity need verification.
- lifecycle.js/runtime.mjs: connected admitted synthetic state, closed command dispatcher, snapshot/receipt order, protected funds and debt/annual settlement routines, C01 Academy preparation/introductions, request freeze, sign/renew/terminate, registration, transfer offer/current-window binding, auction bid/withdraw/award, simple bilateral loans and returns, daily canonical progression and B1 administrative XP, fixture result validation, digest-based replay. Unsupported combinations fail closed. No ordinary A3 advancement and no skipping required results. Input consistency still not a full independently certified authority boundary.
- policy.mjs: public-view exact F1 scoring/review order and application of authority-supplied alternatives; full alternative enumeration, proxy/H2H policy and guard/non-interference integration incomplete.
- oracle.cjs/contracts.test.cjs: independent limited arithmetic and connected source fixtures; no tests executed. Not complete D07 behavioral/negative/fault/replay matrix.
- index.html: self-contained status/export and local report reader with identical config/core/domain/lifecycle script bytes. Full canonical runtime browser bundling and interactive campaign/report not complete; no run enabled.

## Hard stops
Do not call this complete or certify gates. Remaining non-deferred work includes full age-conditioned distribution and retained identity/slot/source evidence; complete transitive import/source closure and native TS/ESM checks; full source-verified knockout/qualification, ambiguous/bye/holder/membership and season rollover; transfer/option across windows, fully correct loan/return/termination/retirement/registration/cutoff/auction invalidation and payment prefix/event authority; F1 policy for all approved actions, protected public/hidden boundary and scenario pairing; complete independent 38-ID matrix plus all 62+6 evidence, actual offline canonical runtime, replay/HTML report and runtime hash. Existing transaction and receipt guards are not independent certification. A3 explicitly deferred; no neutral/zero/single-role fallback. Candidate gates 0–7 HOLD/NOT RUN. No 20×50 campaign, no G3, no production/EUR/real retained. No actual generation, simulation, executed test or CI authorized.

## Additional connected guards (not certified)
- D05D / V2.27B: post-event deterministic auction admission reconstruction, immediate release and receipt of invalidated bids, closing rechecks AI minimum and legal player/club guards. Prospective roster count includes mandatory loan returns and irrevocable contracts, without deducting anticipated sales; current and future cap checked on new admissions. Three additional authored tests; zero run. Full event authority, rollover and all mandatory-return/option interactions still incomplete. This does not certify the 38 matrix or the 62+6 coverage.

## Binding transfer waiting path (not certified)
- The closed reducer chooses the first eligible current/winter/next-season snapshot for a binding transfer, verifies seller contract coverage at confirmation, reserves the price/agent/salary/slot, preserves the original owner until execution, and at a due current-season snapshot checks projected post-effect coverage before payment. Temporary insolvency/capacity/coverage waits within the original window; cancellation at the deadline releases H to debt priority; the receipt records the outcome. Cross-season reserved agreements still cannot be executed until the unresolved rollover authority is completed. Loans with options, third-party loan transfers and deferred-renewal interactions remain incomplete. Three new authored tests, none run. Retained identity digest now also binds actual identity fields and the synthetic provenance scope; it is not external inventory authority or full retained compatibility proof.

## Standalone knockout calendar and cup evidence

The runtime derives administrative knockout fixtures from the canonical calendar and completed league tables. The knockout projection distinguishes incomplete receipts, double elimination, an empty branch and a bye. It seals completed brackets and computes cup reward allocations at G55 before opening the G56 transition. This seal is read-only evidence: it does not issue awards, resolve a final bye title, or open a new season. Ordinary A3 remains deferred. The HTML embeds the updated reducer for source parity and remains a status/report UI.

## Offline replay bundle

Build with the locked backend esbuild from a checkout at the exact requested commit.
The build reads committed Git blobs and admits external standalone dependencies only
when their blob identities match the source manifest. Use an unused output path
outside the standalone source directory.

```sh
node tools/economy-v2-standalone/build-offline.mjs <full-commit-sha> ./out/economy-v2-offline.html
```

The HTML embeds the same synthetic dispatcher and requires no network. The adjacent
build manifest identifies the commit and tree, the input blobs, and the script,
template and HTML SHA-256 values. The checked-in HTML remains the status template.
The local replay viewer re-derives the opening club catalogue, seeded slots,
registration digest, fixture list and calendar coverage at admission. Its
financial check also verifies each initial participation right, including
its default opening cutoff. Independent certification of the generated
population and its provenance remains part of D07.
The local replay viewer accepts canonical JSON with
`schema: "ecov2-offline-replay-v1"`, `scope: "synthetic-CC-only"`, the exact
`revision`, an admitted `genesis` manifest, `commands` and an `expectedDigest`.
It runs only on explicit selection and exports a digest-bound JSON report
without exporting private state. A matched replay does not certify D07.

## Player price calculator (draft)

`player-price.js` prices a player from public inputs only: age and suitability in
each role covered. It returns a central value, a low-high range, and the versatility
bonus (up to 10%). Every price is rounded up to two significant digits, the rule the
game already uses. A 16-year-old costs the C1 Academy cost of the matching tier; the
price then follows the expected remaining career. Its settings are draft and separate
from the frozen C1 configuration. `index.html` and the offline bundle show it, and the
forward engine's trial transfer market closes every sale inside the range. The game
does not use it yet.

## S0 feasibility evidence

Run this one-seed audit from a clean checkout at the requested revision.
It uses an explicit empty synthetic retained inventory and an empty registration
snapshot. It writes one digest-bound JSON report to stdout and exits 2 on
HOLD or BLOCKED. It does not publish a world or start a campaign.

```sh
node tools/economy-v2-standalone/run-genesis-evidence.mjs <approved-new-seed> <full-commit-sha>
```

The generation target is capped at 85 and generated attributes at 95 at
age 16. The canonical private maturation path advances the reference profile to
the opening age using the progression rules, including their attribute ceiling
of 99. The age-16 generation limits do not constrain the mature result.
References remain within their exact age, role and tier. New players get an
independent identity and fresh private progression state at S0. Matching gives
eligible retained players priority within the same empirical strata.

The audit counts mature reference profiles above the age-16 target limit and
excludes private player snapshots. Financial admission remains NOT RUN when
preparation fails. The report carries no D07 certification.

When preparation reaches D05F, the evidence report includes each active
club's economic status, division and annual wages grouped by contract expiry.
The standalone finance suite checks all 256 club rows against an independent
two-season cash forecast. Its fixtures cover the approved Modest D2 stress
case, the exact coverage boundary, a one-CC shortfall and invalid opening
inputs. These fixture results do not certify a generated population.

## D07 standalone fixture evidence

Run from the clean exact-head checkout with its pinned canonical sources.

```sh
node tools/economy-v2-standalone/run-d07-evidence.mjs <full-commit-sha>
```

The runner executes the standalone suites and writes one JSON report with
the revision, runtime, 68 trace rows, the 38-behavior subset and named fixture
results. It exits 2 for a failed suite or a mapped result that was skipped,
marked TODO or absent. A passing fixture gives partial evidence for its
mapped decisions. Unmapped decisions remain NOT RUN and A3 remains deferred.
The report alone does not certify D07.

Pass the exact-head HTML build manifest as the second argument to
`run-d07-evidence.mjs` to compare its bundle inputs against the observed Node
module loads. The runner verifies the Git object and SHA-256 of every bundle
input and records the two inventories in its digest-bound report. The Node
loader rejects file modules outside the pinned sources. The browser check
uses the same comparison before opening the HTML over `file://`.


## Current Phase 1 boundary

The opening target at age 16 is 85; the canonical mature reference may
exceed it. The historical four approved S0 seeds each reached 5,888 players
and D05F (826/1,024 club-seed rows covered; four financial HOLDs). Those
results do not certify any subsequent tree. Salary rules, rewards and initial
cash are unchanged. Financial calibration is deferred until the functional
Phase 1 is complete; no guard or financial gate is waived. Earlier status
notes in this README describe their historical checkpoints, not current
execution results. F1 compares incremental S/S+1 commitments separately from
full-term exposure, and the prospective roster counts continuing contracts,
known mandatory returns and binding agreements, not anticipated auctions or
private retirement draws. G56 closing checks bind the club inventory to
active domestic membership and, when present, the international league
schedule. These are implementation guards, not independent D07 certification.

The management-cycle entry point visits active clubs in deterministic keyed
order on the eight review days, records begin/complete receipts, drains
same-snapshot mandatory cutoffs first and can resume an interrupted visit.
It evaluates incremental legal actions until no useful action remains.
Current eligibility is not inflated by pending signings or registrations;
planned coverage is separate. The AI target 23 and limited replacement
place 24 are policy, not legal roster limits. The daily wrapper drains due
cutoffs before the existing daily dispatcher; no result, title, rating,
retirement draw or ordinary sporting authority is fabricated. H2H pairing
and full integrated campaigns remain separate, not certified by fixtures.

## Integrated functional path (not campaign certification)

The day orchestrator combines scheduled or urgent management, explicit human
bilateral plans, canonical fixture admission and the daily cutoff. It returns
the committed prefix on HOLD; transition uses the existing G56 and G1 commands
and re-derives the sealed opening projection and roster before activation.
Nonbinding offers/negotiations expire at their original timestamps. Last-day
Academy choices and valid registrations may be handled outside weekly visits;
free-agent auctions are continuous until G35. Existing options and consensual
loan returns have guarded proxy paths. No automatic H2H frequency is assumed.
Ledger-only S0 replay fixtures are explicitly tagged and cannot advance sporting
or management state; generated S0 admission checks actual identity/provenance,
ordinary salary and maturation binding. This is not a substitute for independent
generated-population certification. No D05F waiver, A3 fallback, live retained
inventory, commercial operation or calibration.

## Consolidated Phase 1 functional evidence boundary

Generated S0 preparation now retains the complete private synthetic inventory
and empirical observations for deterministic pairing readback, including actual
mature-profile hashes and immutable retained career fields. A structural
mismatch reports BLOCKED; arithmetic HOLD never opens a world. The public S0
evidence report exports aggregate structural and financial results only.
Admitted worlds can select the already approved nested 0/25/50/100% human
share without mutating the sealed opening economics; replay records that
scenario. Ledger-only fixtures remain explicitly restricted.

For admitted worlds G55/G56 rederive the league schedule and every actual
knockout receipt, including absent reserve legs, from canonical membership
and result data. G1 verifies the same close and projection; subsequent seasons
retain the prior opening's league binding authority. The explicit finite
`runManagedSequence` combines day and transition steps, returns the committed
prefix on HOLD, and does not synthesize missing sporting results.

Bounded tests additionally compare 55/45 allocations and the pinned XP writer
across all primary roles and training programs. The D07 runner reports actual
mapped/unmapped decisions and fails if any of the 38 behavioral IDs lacks a
mapping. Mapping and fixture PASS do not constitute independent full D07
certification. Full generated S0 exact-revision execution, ordinary A3,
financial admission, and long campaigns retain their separate boundaries.
No tuning, commercial activation, real retained inventory, or game deployment.

## S0 preflight runner

The four-seed pre-merge audit preserves CI-ARCH-02: no additional active
workflow; the existing six-job General runs the audits on PR #1077 only.
The script is also reusable from a clean exact-revision checkout:

```sh
node tools/economy-v2-standalone/verify-s0-preflight.mjs <approved-new-seed> <full-commit-sha> ./out/s0-preflight.json
```

The report must pass structural readback and independent monetary arithmetic;
financial HOLD remains valid evidence, never admission. The four approved
seeds, all 104 standalone tests, source pins, and existing General lanes
remain unchanged. The earlier separate preflight workflow is historical
and is not part of this active workflow inventory.

## Actual opening roster suitability evidence (S0 v4)

The report contains read-only aggregate suitability statistics from canonical current attributes in the primary role, with the same GK 70/30 convention used for opening salaries. The per-player metric is rounded to a micro-point before summation (1e-6 precision). Report by club, status and world: counts, sum, min/max, top 11 by quality (not a role-constrained lineup), age sum, and age bands 16–20/21–25/26–30/31–35/36–39. No individual player IDs, names or attributes are exported. Unverified/partial populations report NOT RUN. The independent preflight checks status/club and age inventories and all aggregate reconciliations, keeps existing wage and cohort digest pins, and emits ECOV2_S0_ROSTER_QUALITY. Mean = sumMicros / players / scale; combine four seeds via sums and counts, never average rounded means. No change to generation, salaries, budget or C1 policy.
