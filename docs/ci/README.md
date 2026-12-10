# CI and QA — current operating guide

## CI-ARCH-02 — active architecture (cutover candidate, #785)

- **General CI** (`ci-general.yml`): every PR to main (including drafts) and main push, independent of changed paths or PR body. Five fixed lanes and native `CI Result`; every lane must actually succeed. Strict up-to-date branch protection remains.
- **General execution balance (2026-12-10 audit):** the 36 site contracts at the audited main SHA were serial and ran for 964 seconds on run 48589069188. Four sampled General runs had source/site lane wall times of 981, 616, 626 and 993 seconds. On the first run the other four required lanes took 312, 170, 156 and 103 seconds. The five existing isolated runners now share the site inventory through one deterministic partition: publication on backend, environment isolation on runtime, match presentation on engine, protected presentation on browser, all remaining (including new) site contracts on source. Each group runs serially on its own runner; all five jobs and CI Result must still succeed. Local `node tools/ci-general.mjs site` runs the entire original list. No path-based skips, marker-based waivers, historical receipts, new workflows, or removed scenarios. The 02D negative cases restore exact bytes/paths between mutations instead of rebuilding identical complete packages for every mutation (six stage calls reduced to three for those cases). FULL and diagnostics are unchanged. Timings after the change require actual exact-head runs; runner-minute savings and wall-time reductions are not yet certified.
- **FULL Regression** (`ci-periodic-full.yml`): Sunday 02:17 UTC or manual dispatch on exact SHA; all exhaustive local suites, both browser engines, optional explicit ancestor CSS/visual parity. It is not a PR gate.
- **Diagnostics** (`ci-diagnostics.yml`): fixed owner-only manual specialist choices, exact source. `preview-cutover` is an explicitly selected read-only HTTPS exception: five fixed anonymous GETs against the approved Preview app (canonical/retired/mixed/wrong pool and anonymous session), no credentials, redirects, retries, deployment or DB writes. It logs only status and contract-match results, not response bodies; no automatic CI calls it. This is hosted protocol smoke, not authenticated browser QA.
- **Manual Cloudflare DEV Preview**, **Debug manifest hash**, **public Debug audit**: unchanged owner/exact-source boundaries. Preview now requires the latest successful exact-main General push and all six actual job records.
- No automatic deploy or remote database action. General smoke is not a substitute for FULL regression. For risky changes use the manual FULL or appropriate explicit diagnostic.

Owner reported adding `CI Result` then removing the two legacy required contexts; settings cannot be read or changed through the connector. Confirm ruleset configuration separately in GitHub. Main `cbac36fc` has passed General (47464460370) and standalone FULL (47464504319). Final cutover must pass exact-head General and standalone FULL again. Align open PRs and measure representative normal usage before closing #785.

The previous guide below is retained as historical documentation; its selectors, old check identities and trigger instructions no longer describe active CI.

---

# Historical pre-cutover operating guide


**Living source baseline:** `main@f9b595636d02d4a1ebfdbd967e1a97c18f2dd41d` (2026-11-06). Actual workflow authority: `.github/workflows/landing-checks.yml`, `int24-browser-qa.yml`, `admin-world-checks.yml`, `ci-opt-03-full-gate.yml`, plus `tools/ci-opt-01-impact.mjs`, `tools/ci-discovery.mjs` and `tools/ci-test-ownership.json`.

## Modes and gates

| Mode | Typical selection | Evidence limits |
| --- | --- | --- |
| FAST | Draft PR only touching `docs/`, `README.md` or other allowlisted docs | Essential contracts, **not FULL browser** |
| TARGETED | One reviewed Calendar/Clubs/Competitions/Guide/Admin area | Bounded tests relevant to that area |
| TARGETED Match Engine | Main-aligned isolated LAB diff with verified economic source | ME-01, Site and Browser on the exact PR head/base. Admin records the executed FULL source, tree and attempt. Economic rehearsal is inherited. |
| FULL | Other ready-for-review, main, unknown/shared/CI/CSS/routing/DB/security changes | Site, Browser, Admin and exact-head FULL evidence gate |

On main-based PRs, reviewed Site and Browser areas can use targeted checks after a previous complete execution and a cumulative source-to-candidate impact check. Existing standalone test edits can use the ownership inventory. Unknown or shared dependencies retain their owning suites. ME-01 continues to run on engine changes.

**Historical pre-#842 policy:** The two-season Opening World case ran once in a dedicated, loopback-only step from an archive of its versioned inputs. If those inputs and CI policy match a certified execution, the scope summary links its source and the operator suite still runs its other checks. A selected or inherited result never supplies fresh FULL evidence.

For a direct-main crest-only PR, the economic selector may also inherit an executed receipt when the only changed archived input is the canonical `publishedCrestIds` line in `assets/match-public-context.mjs`. It verifies the SVG paths against the Git tree, all four JSON catalogues and the match shell, and rejects any other candidate changes. Site, Browser, remaining Admin checks and the exact-head evidence gate are unchanged. Missing or unproven evidence falls back to execution; policy changes themselves still require fresh FULL coverage.

**Important:** `backend/docs-*.md` is **not** covered by the `docs/` FAST classifier prefix and can trigger FULL. Never change selector or publication rules to avoid it. An older green HEAD, PENDING, skipped or cancelled run is not proof of current FULL acceptance. Ready-for-review may start another automatic cycle; do not manually dispatch duplicate suites.

## Phase 3 CI namespace compatibility (#972)

The private same-job scratch paths for impact plans, public inventory, the pinned historical Player checkout, Playwright installations and the manual Debug hash temporary directory use the FC namespace. Their producers and consumers must change together. Exact-head selection, trusted-base checkout locations, concurrency identities, workflow triggers, artifact upload names and published report formats remain unchanged.

The runner-temp directory `fc-ci-artifacts` is intentionally retained: the Browser upload combines it with additional paths, so renaming it may change downloaded archive member paths. `FC_CI_REPORT_DIR` remains the explicit local diagnostic override. Keep the existing `FC_PERF`, `FC_PERF_SUMMARY` and `FC_VISUAL_FRAME` log framing byte-compatible with historical and potentially external consumers. A later protocol transition requires an independently reviewed parser/consumer inventory, versioned framing or compatibility plan, and archive-layout tests; do not dual-emit large screenshot payloads or rename trusted policy paths just for branding.

## Windows 11 PowerShell targeted reproduction

Node.js 22; commands run at the repository root:

```powershell
node tools/ci-discovery.mjs
node tools/generate-app-pages.mjs --check
node --test tests/ci-opt-01-impact.test.mjs
node --test --test-concurrency=1 (Get-ChildItem .\tests\*.test.mjs | Select-Object -ExpandProperty FullName)
```

The full Node suite is optional for a documentation-only edit. First verify relative Markdown links/anchors, referenced file paths and real npm scripts, route names, `git diff --check` and zero generated changes. For backend-specific changes: `npm --prefix backend ci`, then `npm --prefix backend run typecheck` and `npm --prefix backend run test:contracts`.

## Browser and acceptance

`tests/int24-browser-qa.mjs` is the broad Browser QA owner. [FE-05 visual regression](../architecture/fe-05-visual-regression.md) checks **same-SHA** deterministic stability, not cross-commit approved golden files. [FE-03 profiler](../architecture/fe-03-frontend-performance.md) is optional Chromium lab instrumentation, not proof of live Production performance. Real iPhone Safari and assistive-tech acceptance remain UNKNOWN if not physically tested.

Use one task branch, grouped commits, one Draft/HOLD PR and exact-head verification; merge requires a separate explicit authorization and does not authorize deploy, secrets or remote D1. Preserve fail-closed public publication guard. For dated implementation context see [CI-FAST-01](../architecture/ci-fast-01.md), [CI-OPT-02](../ci-opt-02-workflow-ledger.md), [CI-OPT-04/05 plan](ci-opt-04-05-plan.md) and [technical report](ci-opt-04-05.md).

## CI-ARCH-01 (#842) — candidate transition

The full-scale Opening World diagnostic is isolated in `backend/tests/opening-world-full-rehearsal.mts` and is not part of routine operator or Vitest commands. Explicitly authorized exceptional diagnostics may use the archived local-only runner; no automatic workflow calls it. Never copy real DEV/production state.

Admin transition runs the full ordinary suite and its existing account/browser and operator checks. The two-season fixture `backend/tests/lineup-season56-e2e-runtime.test.ts` runs once as **Verify ongoing-world lifecycle without bootstrap**, with a reduced synthetic population. It covers four paydays, arrears, rollback, Rewards, archive continuity, expiry, retirement, effective roster and terms spanning seasons, and market value refresh. The SQLite lifecycle migration suite checks promotion wage floors and historical claims. The required exact-head gate demands the ongoing-world execution plus migration, contract, import, typecheck and restart evidence. It does not consult a historical bootstrap receipt for current Admin evidence.

The candidate temporarily retains full Admin coverage for every PR while the unified dependency planner is being verified. Existing required check names and main protection are unchanged. Historical evidence functions remain only for legacy verification and the still-unmigrated public selectors; do not merge the incomplete architecture as the final redesign. Runtime and exact-head evidence are required before acceptance.

### Shared impact planner — shadow checkpoint

`tools/ci-impact-planner.mjs` generates an exact-base/head JSON plan with selected and excluded domains, consumer chains, changed file modes and status, and conservative fallback reasons. It is **shadow only**: no active workflow consumes its exclusions yet. Run `node tools/ci-impact-planner.mjs --base <40-char-base> --head <40-char-head>` on the exact checkout. For historical comparisons only, append `--historical-shadow`; its output is not gate evidence. The planner uses reviewed ownership, explicit non-import consumer edges, an additional literal backend-consumer veto on both revisions and semantic crest catalogue equivalence. It deliberately keeps backend, economic, database and engine changes broad pending transitive audit; unknown, mixed, malformed, deleted or mode-changed entries fail closed. It does not certify arbitrary dynamic references or an arbitrary new frontend path.

First regression cases: #838, reviewed CSS, crest projections, #840-shaped mixed API/frontend changes, economics/migrations, engine, unknown paths, rename/delete/symlink and invalid exact SHA. Next: validate real historical diffs, complete the graph with build/runtime dependencies, bind actual selected jobs and gate receipts to the same plan, and migrate only after exact-head positive/negative proof.

### Historical tree inspection and gate shadow wiring

Compared complete recursive GitHub trees for #838 (four Player UI files), #840 both stacked and cumulative (backend entry point, read API, preview proxy and UI; FULL), and merged #834 (seven crest/projection files). The six IT-5 projection bodies are equivalent after normalizing only the canonical crest catalogue (35 -> 36 entries). #838's scoped plan remains conditional on real bilateral Git consumer checks. Connector comparisons are not a substitute for executing `planExact` in a checkout.

The Site, Browser and Admin scope jobs now record a JSON shadow plan for the exact PR event base/head and require an actual successful planner step for current gate evidence/reuse. This step cannot authorize exclusions; existing execution coverage and required check identities are unchanged. The new real-Git temporary-repository regression exercises exact checkout, historical-only inspection, backend consumer veto, and deletion. A future activation must independently derive and verify the expected plan from a trusted base before skipping any jobs; merely seeing a shadow marker is not authorization.

### Initial active selection — ongoing-world only

The independent gate and Admin scope derive the same decision using code from the exact trusted PR base checkout, never executing the candidate planner for authorization. If the trusted base does not yet contain the active policy, the decision is RUN. The first reviewed activation boundary is limited to verified Player-detail changes and semantically equivalent crest projections; everything else still runs ongoing-world. An independently verified SKIP must correspond to a skipped lifecycle execution and explicit successful decision/omission steps on the same PR base/head. All other Admin contract, migration, runtime, operator, account and browser evidence remains required. Candidate policy changes always run FULL. The gate blocks a changed live base/head. The shadow report is not authorization. Scoped runs cannot be reused as FULL evidence. Site/Browser narrowing and historical public selectors remain a later migration.

### Retire historical public selection

Current Site/Browser scopes no longer ask `economicSource` for previous merged receipts. The exact-head gate only accepts current PASS evidence (including the separately authorized ongoing-world omission); the historical selected/inherited receipt readers remain as compatibility/audit functions, not current admission paths. Main push reuse is limited to a successful full public run for the identical merged tree and parent with a successful current planner step. Existing Draft-only FAST/TARGETED public diagnostics remain advisory, and explicit final verification still runs all public lanes. They do not provide current integration-gate evidence. The next stage must migrate these diagnostics and public execution into the shared dependency plan without dropping visual/account coverage.

The trusted-policy regression also exercises separate real Git checkouts, a positive reviewed Player UI change, stale candidate HEAD, a changed candidate policy that must never be evaluated, a backend consumer and dirty trusted policy. A policy-changing PR must run the ordinary lifecycle test even when its other files would qualify for exclusion.

### Expanded reviewed frontend boundary

The trusted decision now independently identifies pure backend foundation omissions as well as ongoing-world omissions. Only reviewed, single-area player detail/directory, club/competition pages, calendar, guide, shared CSS and semantically verified crests can omit foundation contracts, migration, typecheck/import audit, ordinary Worker suite and ongoing-world. All retained browser lanes, account engines, operator restart/persistence and integrated Admin Worker/browser checks remain required. Unknown paths, portraits pending dynamic dependency review, public API, economy, migrations, mixed/CI changes remain conservative. The exact-head observer verifies every omitted step was actually skipped and every retained required step passed; no scoped Admin result becomes reusable FULL evidence. Older trusted policies without the backend field default to RUN.

### Periodic FULL regression

`ci-periodic-full.yml` calls the four canonical ordinary validation workflows on the same main commit, with no inherited secrets or remote changes. Proposed cadence: Sundays at 02:17 UTC, also manual main-only dispatch for pre-release verification. Non-PR events bypass trusted exclusions and exact-head reuse, run the complete ordinary Admin suite (including reduced two-season lifecycle), Site contracts, Browser QA and Match Engine. PR-base-only CSS/visual parity remains checked on actual PRs; the scheduled run includes non-base-dependent Browser selector and Match Detail journeys. It is regression evidence, never a replacement for exact PR base/head proof. The exceptional full bootstrap remains manual and is not part of periodic or release validation. Cron is not active until the candidate is merged.

Reusable Site/Browser workflows use distinct fixed concurrency namespaces (the caller's `github.workflow` value is shared by all called workflows). Scheduled and manual pre-release calls exercise the same non-base-dependent browser selector and Match Detail checks. Existing PR/main coverage remains unchanged.

### Trusted public Draft selection (candidate)

Site and Browser derive advisory Draft routing from the exact trusted base policy using the same dependency graph as Admin. The previous classifier is retained only as a conservative test-inventory veto inside that policy; it cannot independently grant a narrowed lane. Independently reviewed Calendar, Guide, Club and Competition non-CSS scopes with matching test inventories can select TARGETED. FAST is limited to README.md and two explicitly reviewed Match Engine research documents. Other documentation, unsupported areas, CSS, ambiguous/mixed paths, missing or dirty policy and stale identity default to FULL. Final review, explicit final verification, main and periodic runs still require FULL public evidence. This is a staged migration; no public scoped result satisfies the required gate yet.

### Initial final public evidence candidate

Final Site-only selection is initially restricted to independently verified non-CSS Guide scope. The final Guide execution has its own step and requires the Guide contract in the trusted inventory, in addition to the existing essential contracts. Browser retains ordinary final FULL lanes. The gate independently derives permission from exact trusted base, checks current live PR review state and explicit full-verification marker, requires successful selection and execution plus skipped ordinary FULL and advisory steps, and rechecks permission before passing. Scoped evidence is not reusable as FULL. Main, periodic/release, explicit full-verification and unsupported areas retain full public execution. Player, crest and other final scopes still require coverage proof.

### Player and crest Site inventory shadow

The public test candidate inventory now covers Player detail/directory and semantically equivalent crest projections. It validates Site ownership against both exact Git trees, collects direct literal consumers in both revisions (including basename references), retains reviewed mandatory anchors, essential tests and broad shared public integration families, and reports every remaining test as pending exclusion review. All actual tests remain required by the current policy; this report is not an authorization or a transitive dependency proof. Dynamic references, helper imports and Chrome-dependent contracts need review before activating further final Site scopes. Run `node tools/ci-public-inventory.mjs --base <sha> --head <sha> --historical-shadow` for a historical comparison. Site scope uploads the exact-head diagnostic in its existing artifact; no additional workflow or browser omission is introduced.

### Isolated Account / Admin access browser lanes (candidate)

The same Account engine matrix now schedules Account and dedicated Admin access/Settings as two isolated jobs per engine, keeping all nine Account scripts and the dedicated Admin script exactly once per engine. WebKit stays serial inside each suite. Both use the same pinned Playwright image and exact HEAD. Local previews bind port 2000, so parallel jobs are used rather than concurrent processes on one runner. The current evidence observer requires each dedicated Admin access job's actual execution and exact-head step, alongside both original Account jobs, and rejects wrong-lane execution. No historical Admin evidence is promoted to current proof. In run 46275448673, the WebKit Account step was 272s; dedicated Admin access added 73.7s serially. Parallel isolation can reduce the wall-clock critical path at the expense of two additional runner setups; no actual timing improvement is claimed until measured. All assertions and full periodic/release coverage remain unchanged.

### Final Guide Browser activation candidate

The same trusted exact-base planner now has an independent, stricter final Browser decision for only `guide/index.html` and `tests/guide.test.mjs`. Both Chromium and WebKit execute the existing Guide smoke matrix, including shared shell and Player transport probes. CSS, Player and crest paths, unknown/mixed changes, explicit FULL verification, main and periodic runs retain all ordinary FULL browser lanes. The current gate independently requires live non-Draft authorization, exact base/head, successful scope selection and the actual core lane with both engine journeys, successful aggregation and explicitly skipped FULL and parity markers. Selected results cannot be reused as FULL. Site Chrome provisioning is retained for selected suites as well as FULL to avoid silently losing legacy browser contracts. No test is removed. Actual scoped CI and timing proof remain pending.

### Phase 2: historical public proof and Node isolation diagnostics

The historical replay runs only on PRs changing the public proof implementation, not routine product or branding PRs. It examines pinned real Git trees for #838 Player detail (4 changes), #834 crest (7), and PT-4 crest (7), checks complete 210-file Site inventories at both revisions and exports three shadow-only JSON artifacts in the existing Site scope job. No historical receipt can authorize a skip. The Player fixture is checked out at its pinned SHA and is never executed; current tooling reads its Git objects. Crest cases are main ancestors. The #838 Player case is a pinned negative control: both revisions of `backend/src/preview.ts` serve `/players/_shared/index.html`. Require the exact four paths, the explicit backend consumer veto, all domains selected and the complete FULL Site inventory. This is not a Player narrowing proof. Crest cases still require scoped semantic equivalence. Missing fixtures, unexplained FULL outcomes, malformed partitions or failed semantic equivalence fail this policy-change diagnostic, rather than reporting a misleading success.

Three closed-input unit test groups (Admin permissions cache, World Calendar pure model, World Clock adapter) have been reviewed from source and pinned to their exact regular Git blobs at phase-1 main. A positive review requires unchanged inputs on both sides, no changed dependency, and that the test is still in pending review; even these tests remain in the actual required Site inventory until separately authorized. The report includes the complete input fingerprint map. This does not claim a general static transitive dependency proof.

Phase-1 run 46280538812 reported 212 serial Site test files (299.441s) and zero audited parallel files because the existing all-or-nothing executable fingerprint review was stale. The runner now exposes all mismatching/missing fingerprints, retaining serial fallback and all 212 tests. Re-audit before changing the reviewed concurrency set; no unmeasured speedup claim.

### Phase 2: independent Node isolation fingerprints

Actual phase-2 run 46283478015: historical Player FULL veto retained 210/210 tests; both crest cases reported 191 candidate / 19 pending review, with three reviewed closed-input groups. No public omissions are activated. Site FULL ran 212 serial files in 352.391s; six stale executable fingerprints disabled the entire previous parallel lane.

Re-audited the original four suites and two closed-input unit suites (Admin permissions cache and World Clock adapter). Each now has its own complete input map, including read-only Guide/competition catalogue, controller and sixteen domestic HTML files, and exact raw Git blob fingerprints. A changed/missing input retains every affected suite in the serial lane while independent unchanged reviewed suites can still run with bounded concurrency two. The default reads reject non-regular files. All discovered suites remain required, and the unreviewed/resource suites remain serial. Benchmark mode still requires the entire review to be valid and runs the existing three serial/parallel paired trials, comparing TAP coverage. No general parallelization or speed improvement is claimed without actual results.

### Phase 2: exact registry checkout integrity

The committed `data/clubs-registry.csv` currently has raw CRLF bytes while its former `text eol=lf` attribute instructed Git to normalize them. An isolated Actions checkout reported this tracked file as modified before any tests. The trusted-base policy deliberately rejects dirty checkouts, so the mismatch can force otherwise eligible scoped plans to FULL. Preserve the existing approved CSV bytes with the per-path `-text` attribute; do not renormalize the registry or disable the clean-checkout guard. The trusted-policy Git fixture includes a CRLF registry under the production attribute and checks exact blob preservation, clean initial checkout and rejection of actual tracked or untracked modifications. CI policy changes still require FULL validation; a positive scoped production run requires a trusted base containing the fix. No new omission is authorized by this change.

### Phase 2: diagnostic benchmarks are not FULL prerequisites

Run `node tools/ci-opt-01-node-runner.mjs --benchmark` only as an explicitly requested diagnostic on reviewed unchanged inputs. It still rejects stale fingerprints. Ordinary Site FULL invokes the partition runner once, with every stale group routed to the required serial lane. Exact-head run 46289800601 failed before executing FULL because a rebase changed the competition manifest and compact catalogue pins while the review file itself remained in the PR delta. Removing the automatic diagnostic invocation restores the intended independent fallback; it does not bypass a failing product test or loosen the fingerprint policy.

Historical isolated heavy Chrome run 46288769656 (b5b8c32, Google Chrome 158.0.8127.36, Node v22.23.5, Linux) completed both paired orders with four passing TAP tests each, zero failures/skips/cancellations/todos, and both Chrome profiles: serial 202822/199332 ms versus parallel 139785/142120 ms (mean 201077 versus 140952.5 ms, 29.9% lower for the two-suite pair). Parallel per-suite readiness and evaluation spans grew, indicating contention; the combined wall time nevertheless decreased. This is not an entire Site or CI speedup. Current main changed the Club browser suite and dependencies, so the prior result is historical only. Both heavy suites remain serial pending current-tree review and comparable measurement. No new exclusions.

### Phase 2: reviewed catalogue refresh and Account/Admin timing samples

At main `9a32fe5`, compared all 23 competition-model review inputs: 21 exact regular blobs unchanged; the manifest and compact JSON differ from `1309285` only by the same two `clubCrests` additions (IT-7 and NL-3). No sporting/rule/controller/test change. Refresh only these two reviewed blob IDs. Future catalogue drift still routes this suite to serial; no test omission or blanket approval of generated files. Actual exact-head execution remains required.

For the Account/Admin browser lanes, use job creation to last job completion as the lane wall window (includes queue), and sum job start-to-completion durations as runner-time proxy, not invoiced minutes. From actual Actions job timestamps: pre-split 46275448673, 414s wall / 595s runner sum / queues 19–34s; split 46280538405, 782s / 750s / queues 363–444s; split 46291526573, 274s / 598s / queues 2–5s. All relevant jobs succeeded. The low-queue split sample is 33.8% shorter in wall time at approximately unchanged runner time, but high queue and variable suite durations can erase the gain. These are observational samples across different revisions/runners, not a controlled before/after experiment or whole-CI critical path. Keep isolated lanes and track queue/cost tradeoffs; do not increase the number of runner jobs merely on this evidence.

### Phase 2: bounded heavy Chrome pair

Current isolated run 46292915611 (fbfcd69, Chrome 158.0.8127.36 / Node v22.23.5 / Linux, four CPUs, 15982 MiB) completed both paired orders: serial 211692/206491 ms, parallel 139027/141560 ms, four passing tests and two complete profiles in every trial. Mean 209091.5 vs 140293.5 ms, 32.9% lower (68.798 s for the pair). The registry preflight passed without any local override. These timings are not whole-CI savings.

The ordinary FULL runner now has a dedicated heavy lane, at most two test processes, before the independent unit and serial lanes. It requires the reviewed full tracked tree fingerprint (2324 non-policy entries from the benchmark baseline, including dynamic dependencies), a clean checkout, GitHub Actions Linux, the reviewed Chrome and Node versions, at least four CPUs and 15 GiB memory, and no external-preview/shared-screenshot settings. Only four explicit CI policy/evidence files are excluded from the tree digest; no product files are excluded. Missing proof, changed tree, runtime or capacity, incomplete pair or the retired serial override (which is rejected as a parallel-lane input) retain both suites in serial FULL. This deliberately conservative first activation will fall back after any other tracked tree change, even unrelated; broader dependency proof remains a separate milestone. Strict TAP/profile validation and clean-tree postcheck apply to the heavy lane; no failing parallel execution is retried or masked. The temporary diagnostic workflow is not included. Actual integrated FULL CI and fallback validation remain required.

### Phase 2: isolated ongoing-world lifecycle

Controlled diagnostic 46297388231 on exact diagnostic head 6b902a7 (main 9fb3ce30 plus registry byte-integrity correction and temporary diagnostic workflow) completed all three Ubuntu 24.04 jobs. Ordinary Worker: 73 files / 357 tests in both serial and split jobs; lifecycle: one file / one test in each. Compared every reported file and its test count: the split union is identical to the serial set (74 unique files, 358 passing tests, no duplicate/missing files or skips). Worker command 151.283 s serial / 99.813 s isolated; lifecycle 428.289 s serial / 461.205 s isolated. Workflow creation to serial completion 601 s versus split completion 488 s; job start to completion wall 598 s versus 485 s (-113 s, -18.9%), summed job durations 598 s versus 601 s (+3 s). One paired hosted sample, not billed runner minutes or a whole-CI promise. The temporary diagnostic workflow stays outside this PR.

The ordinary Admin workflow now runs the same ongoing-world command in an independent local runner with pinned toolchain, exact checkout, discovery and unique diagnostics. The foundation Worker command retains the explicit lifecycle exclusion. Both depend on scope; periodic/manual FULL uses the same reusable workflow without authorized omissions or historical bootstrap. The exact-head observer requires the split marker, a single matching lifecycle job with successful checkout/discovery/marker and actual execution or independently authorized skip (including skipped install); rejects duplicated legacy execution. Existing trusted omission and FULL reuse boundaries remain: reuse-only results do not create a new source receipt, and scoped results cannot become FULL. The observer retains the older serial evidence shape for historical compatibility. Required check identities remain unchanged. Rollback is the previous serial workflow and matching observer together; do not change the producer without its gate and regression tests. Actual integrated PR validation remains required. The ARC main changes invalidate the older full-tree Chrome fingerprint; keep the conservative serial fallback and do not refresh unreviewed pins.

## ME-01 — outcome-independent autonomous replay

Owner decision (2026-12-03): a bounded autonomous football simulation does not have to score a goal to pass. The original eight 22-player deterministic replays, real contacts, boundary classification, score consistency on observed goals, restart assertions and existing touchline witness remain required. Report autonomous goal occurrence as diagnostic evidence only. A 0–0 simulation is valid. The independent physical B05 goal/posts/bar, mirrored real Rapier full-ball goal and same-world kickoff tests remain mandatory. No change to simulation inputs, physics, goal rules or the test inventory other than retiring the incidental UME-06B occurrence assertion.

The former single-PR #914/#900 locomotion exception is retired (historical receipts remain immutable). ME-01 always runs the ordinary `npm --prefix match-engine test` suite, then the existing routing, viewport, Chrome LAB and benchmark steps. The exact-head FULL observer requires all normal steps and rejects historical scoped-only runs; no new omission, workflow dispatch, protection change or synthetic PASS. Dedicated 11v11 development and formal ME-06 acceptance remain separate.
