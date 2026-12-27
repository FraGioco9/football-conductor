# CI and QA — operating guide

## Active architecture — path-aware General CI

**General CI** (`ci-general.yml`) runs on every PR to `main` and on every push to `main`. It uses a two-level approach:

### Level 1 — draft PR checks (targeted)

On each push to a **draft** PR, the workflow detects which files changed relative to the base branch and runs only the relevant lanes:

| Changed files | Lanes triggered |
|---|---|
| Only documentation (`docs/`, `*.md` at root) | None — instant CI pass |
| `tests/`, `templates/`, `assets/`, `data/`, generators | **source** (site tests) + **browser** |
| `backend/` | **backend** (contracts, typecheck, migrations) + **runtime** (Worker/D1, GEN-04) |
| `match-engine/` | **engine** |
| `*.html`, `*.css` | **source** + **browser** |
| `.github/workflows/`, `tools/ci-*` | All lanes |
| Mixed or unknown paths | All lanes |

**Economy V2 evidence:** the change-detection job verifies the exact Git tree and canonical manifest pins even on a docs-only run; any file pinned in `tools/economy-v2-standalone/manifest.json` must remain synchronized with its manifest entry. The existing browser job runs the standalone offline replay when the standalone tree or General workflow changes, or on every Level 2 run. Unchanged dependencies are explicitly reported as `NOT_RUN_UNCHANGED_DEPENDENCIES`, never as a replay PASS. The ordinary site/browser tests are still selected by the original path filter. The aggregate requires the exact-head receipt whenever replay is required; the sole historical exact SHA/tree exception remains unchanged. No old PR-number-specific S0 dispatches are restored.

### Level 2 — pre-merge certification (FULL) and exact-head REUSE

Every ready (non-draft) PR with any non-docs change requires **FULL** validation (all lanes plus Economy V2 verification). A Draft PR can also be pre-certified in **FULL** mode before marking it ready:

```bash
gh workflow run ci-general.yml --ref <branch> -f mode=FULL -f pr_number=<N>
```

When all 10 required FULL jobs succeed and `CI Result` passes, the workflow uploads a `ci-general-certification` artifact bound to the exact repository, PR number, HEAD SHA, Git tree, base SHA, merge-base, workflow/policy digest, and Economy V2 receipt (`tools/ci-general-certification.mjs`).

On `ready_for_review`, `reopened`, or duplicate `workflow_dispatch`, **REUSE** skips re-running test lanes only when `Detect changes` and `CI Result` both independently verify a prior completed, successful FULL run of `ci-general.yml` for the exact same candidate. Any new commit, update to `main` (`base.sha`), workflow/policy edit, IMPACT-only prior run, or missing/invalid receipt fails closed and runs **FULL**. Post-merge pushes to `main` never reuse.

**Concurrency:** `opened`, `synchronize`, and `reopened` cancel obsolete in-progress runs on older commits (`cancel-in-progress: true`); `ready_for_review`, `workflow_dispatch`, and `push` queue cleanly (`cancel-in-progress: false`) so an in-progress FULL run is never cancelled unnecessarily and is immediately reused once complete. Ready → Draft (`converted_to_draft`) triggers no CI.

### Lane inventory

| Lane | Job name | What it tests |
|---|---|---|
| **source** | General source and site (1/4 … 4/4) | Every site Node test, split into four parallel groups; group 1 also checks frontend syntax and generated pages |
| **backend** | General backend contracts and migrations | TypeScript typecheck, pure contracts, import graph, Python migrations, RF-04 |
| **runtime** | General local Worker and data integrity | Every Worker/D1 runtime test via Vitest except the ongoing-world lifecycle (~14 min, FULL only), GEN-04 formation backfill |
| **engine** | General match engine | Full match engine suite (~40 files), physics, replays |
| **browser** | General desktop browser | Playwright Chromium: navigation, rendering, accounts, crests, SB23; in PRs also the nightly Chromium suites of the changed areas |
| **result** | CI Result | Aggregator: validates that every required lane succeeded and every skipped lane is correctly skipped |

### Required check

Branch protection requires **CI Result**. It passes when:
- For docs-only PRs: no lanes ran, all correctly skipped
- For code PRs: every triggered lane succeeded
- Change detection itself succeeded

### FULL Regression

`ci-periodic-full.yml` runs every night at 02:17 UTC on `main` or on manual dispatch. It runs only what the PR lanes do not: the ongoing-world lifecycle, operator and Admin browser suites, account pages, the full browser suites on Chromium and Safari/WebKit, the engine benchmark and optional visual parity. Site and backend tests are not repeated there. It is not a PR gate.

**Keeping browser tests current:** in a PR the `browser` lane also runs `tools/ci-impact-browser.mjs`. It selects the nightly Chromium suites of the areas the PR touches (`admin` or `site`), so a change that breaks one of them is fixed in the same PR. Safari/WebKit stays nightly only. These suites use `tools/ci-browser-preview.mjs`, a synthetic world that needs no Worker, D1 or private portrait archive.

### Diagnostics

`ci-diagnostics.yml` remains a fixed owner-only manual specialist workflow. It is not called by any automatic CI.

## Local verification

Node.js 22 required. Run from repository root:

```bash
# All site tests
node tools/ci-general.mjs site

# Backend
npm --prefix backend ci
npm --prefix backend run typecheck
npm --prefix backend run test:contracts

# Runtime (Worker/D1)
node tools/ci-general.mjs runtime

# Match engine
npm --prefix match-engine ci
node tools/ci-general.mjs engine

# Generated pages (read-only check)
node tools/generate-app-pages.mjs --check

# Browser QA (requires Playwright)
node --experimental-strip-types tools/ci-general-browser.mjs
```

### Compact local verification and CI log inspection

During iteration, prefer compact or targeted outputs that keep original exit codes, test counts, failure diagnostics, and full-log recovery intact without weakening full pre-merge verification (`IMPACT` / `FULL` / `REUSE` and required check `CI Result` remain unchanged):

```bash
# Compact test-ownership discovery summary (instead of listing every test file path)
node tools/ci-discovery.mjs --summary

# Compact Node test runner output while iterating on a single suite
node --test --test-reporter=dot tests/<file>.test.mjs

# Fast backend contracts during iteration (excludes slow progression-career matrix; run full test:contracts before finalizing)
node backend/tools/run-contracts.mjs general-backend

# Compact wrapper preserving exit code, PASS/FAIL/UNKNOWN status, failure diagnostics, and saved raw log path
node tools/compact-check.mjs -- npm --prefix match-engine test

# Compact GitHub Actions run summary (shows only failing jobs/steps before pulling raw logs)
node tools/compact-check.mjs --gh-run <run-id>
```

Never treat truncated output as `PASS` or hide timeouts and execution errors.

### Local backend validation (`tools/backend-check.mjs`)

For backend work, `node tools/backend-check.mjs` provides a single local-only entrypoint across Linux and Windows 11/PowerShell (Node.js 22, zero external dependencies). It uses the canonical `tools/ci-test-ownership.json` manifest and `backend/tools/audit-import-graph.mjs` AST edges, and widens conservatively to full local backend suites on critical shared files (`world-repository.ts`, Worker entrypoints, migrations, registries, configs, unknown paths, or missing Git base):

```bash
node tools/backend-check.mjs --plan            # read-only impact & test selection plan
node tools/backend-check.mjs --quick           # fast iteration (typecheck, static, targeted contracts; not full)
node tools/backend-check.mjs --affected        # default: targeted contracts, runtimes, migrations & integrity
node tools/backend-check.mjs --full            # LOCAL FULL (does NOT replace GitHub Actions FULL certification)
node tools/backend-check.mjs --integrity       # isolated local SQLite migration & DB integrity check
node tools/backend-check.mjs --repro <file> --seed <seed> --test-name <pattern>  # single failure replay
node tools/backend-check.mjs --affected --json --handoff                         # structured JSON + handoff snippet
```

- **Status vs cause:** reports `PASS` / `FAIL` / `PENDING` / `UNKNOWN` separately from root-cause classification (`assertion`, `application`, `environment`, `configuration`, `timeout`, `infrastructure`, `unknown`).
- **No false `PASS`:** missing dependencies (`UNKNOWN`/`environment`), timeouts or signals (`UNKNOWN`), zero executed tests (`FAIL`/`configuration`), and remote D1 flags/configs (`FAIL`/`configuration`) fail closed. Truncated logs are persisted to `os.tmpdir()/fc-backend-check/` with secret redaction.
- **`LOCAL FULL` vs `GITHUB FULL`:** `--full` runs all applicable local backend checks (excluding slow multi-minute suites like `lineup-season56-e2e-runtime.test.ts` and `progression-career.test.ts` unless `--include-slow` is passed) and never replaces `ci-general.yml` **FULL** certification or required check **CI Result**.

### CI verification during cross-agent handoff

When resuming a PR from another agent or session, verify live exact-head CI state (`node tools/agent-resume.mjs --pr <N>`, `gh pr checks <N>`, or `gh run list --branch <branch>`) before running local suites or dispatching workflows:

- Never treat plain text like `"CI PASS"` in a PR body or checkpoint as proof on its own; verify a completed run bound to the exact PR HEAD, base SHA (`main`), and policy/workflow files.
- If an exact-head run is still `PENDING` (`queued` / `in_progress`), inspect or wait for it — never start a duplicate run.
- If `main` moved ahead (`BEHIND`) or new commits were pushed, treat prior exact-head certifications as invalidated and re-validate per `IMPACT` / `FULL` / `REUSE` rules.
- If a valid `FULL` certification already passed on the unchanged candidate, reuse it rather than re-running `FULL`.

## Evidence checklist

See [evidence-checklist.md](evidence-checklist.md) for accepted PASS / FAIL / PENDING / UNKNOWN statuses.
