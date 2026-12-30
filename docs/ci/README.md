# CI and QA — operating guide

## Active architecture — General CI

**General CI** (`ci-general.yml`) is the sole automated CI workflow. It runs on every PR to `main` and on every push to `main`, checking only general rules of the site, backend, Worker/D1 runtime, match engine, and desktop browser rendering.

### Path-aware PR checks vs full `main` runs

- On **pull requests**, `Detect changes` selects only the lanes matching the changed files:
  - **Docs / agent files only** (`docs/`, `*.md`, `.agents/`, `.claude/`): no code lanes run — `CI Result` passes immediately.
  - **Frontend / site / data / tests / tools** (`assets/`, `templates/`, `data/`, `tools/`, `tests/`, `*.html`, `*.css`, generated pages): **Site checks** + **Browser smoke**.
  - **Backend** (`backend/`): **Backend checks** + **Worker runtime** + **Browser smoke**.
  - **Match Engine** (`match-engine/`): **Match engine**.
  - **Workflows / CI runner** (`.github/workflows/`, `tools/ci-general*`) or unknown paths: all lanes.
- On **push to `main`** or manual `workflow_dispatch`: all lanes run.

### Lane inventory

| Lane | Job name | What it tests |
|---|---|---|
| **changes** | Detect changes | Path filter selecting affected lanes |
| **site** | Site checks | JS syntax (`assets/`, `tools/`), `generate-app-pages.mjs --check`, and all `tests/*.test.mjs` suites |
| **backend** | Backend checks | TypeScript `typecheck`, backend general contracts, import graph, and Python D1 migration checks |
| **runtime** | Worker runtime | Local Worker/D1 Vitest runtime suite (excluding the 14-minute ongoing-world lifecycle test) |
| **engine** | Match engine | Match Engine suite (`npm --prefix match-engine test`) |
| **browser** | Browser smoke | Playwright Chromium desktop smoke (`tools/ci-general-browser.mjs`): navigation, rendering, themes, crests, accounts |
| **result** | CI Result | Required branch-protection aggregator confirming every enabled lane succeeded |

### Required check

Branch protection requires **CI Result**. It passes when `Detect changes` succeeds and every enabled lane succeeds (with non-enabled lanes skipped).

## Local verification

Node.js 22 required. Run from repository root:

```bash
# JS syntax and generated pages
node tools/ci-general.mjs syntax
node tools/generate-app-pages.mjs --check

# Site tests (auto-discovered from tests/*.test.mjs)
node tools/ci-general.mjs site

# Backend (typecheck, general contracts, import graph, migrations)
npm --prefix backend ci
node tools/ci-general.mjs backend

# Worker/D1 runtime tests
node tools/ci-general.mjs runtime

# Match engine
npm --prefix match-engine ci
node tools/ci-general.mjs engine

# Browser smoke (requires Playwright)
node --experimental-strip-types tools/ci-general-browser.mjs
```

### Compact local verification and CI log inspection

During iteration, prefer compact or targeted outputs that keep original exit codes, test counts, failure diagnostics, and full-log recovery intact:

```bash
# Single Node test file with compact output
node --test --test-reporter=dot tests/<file>.test.mjs

# Compact wrapper preserving exit code, PASS/FAIL/UNKNOWN status, failure diagnostics, and saved raw log path
node tools/compact-check.mjs -- npm --prefix match-engine test

# Compact GitHub Actions run summary (shows only failing jobs/steps before pulling raw logs)
node tools/compact-check.mjs --gh-run <run-id>
```

Never treat truncated output as `PASS` or hide timeouts and execution errors.

### Local backend validation (`tools/backend-check.mjs`)

For backend work, `node tools/backend-check.mjs` provides a local-only dependency-aware test runner (auto-discovering `backend/tests/`):

```bash
node tools/backend-check.mjs --plan            # read-only impact & test selection plan
node tools/backend-check.mjs --quick           # fast iteration (typecheck, targeted contracts)
node tools/backend-check.mjs --affected        # default: targeted contracts, runtimes, migrations & integrity
node tools/backend-check.mjs --integrity       # isolated local SQLite migration & DB integrity check
```

### CI verification during cross-agent handoff

When resuming a PR from another agent or session, verify live exact-head CI state (`node tools/agent-resume.mjs --pr <N>`, `gh pr checks <N>`, or `gh run list --branch <branch>`) before running local suites or dispatching workflows. Never treat plain text like `"CI PASS"` in a PR body as proof on its own; if an exact-head run is still `PENDING`, wait for it instead of starting a duplicate run.

## Evidence checklist

See [evidence-checklist.md](evidence-checklist.md) for accepted PASS / FAIL / PENDING / UNKNOWN statuses.
