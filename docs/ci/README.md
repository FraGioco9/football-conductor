# CI and QA — operating guide

## Active architecture — path-aware General CI

**General CI** (`ci-general.yml`) runs on every PR to `main` and on every push to `main`. It uses a two-level approach:

### Level 1 — PR checks (targeted)

On each PR push (`opened`, `synchronize`, `reopened`), the workflow detects which files changed relative to the base branch and runs only the relevant lanes:

| Changed files | Lanes triggered |
|---|---|
| Only documentation (`docs/`, `*.md` at root) | None — instant CI pass |
| `tests/`, `templates/`, `assets/`, `data/`, generators | **source** (site tests) + **browser** |
| `backend/` | **backend** (contracts, typecheck, migrations) + **runtime** (Worker/D1, GEN-04) |
| `match-engine/` | **engine** |
| `*.html`, `*.css` | **source** + **browser** |
| `.github/workflows/`, `tools/ci-*` | All lanes |
| Mixed or unknown paths | All lanes |

**Economy V2 evidence:** the change-detection job verifies the exact Git tree and canonical manifest pins even on a docs-only run; a pinned file such as AGENTS.md must remain synchronized with its manifest entry. The existing browser job runs the standalone offline replay when the standalone tree or General workflow changes, or on every Level 2 run. Unchanged dependencies are explicitly reported as `NOT_RUN_UNCHANGED_DEPENDENCIES`, never as a replay PASS. The ordinary site/browser tests are still selected by the original path filter. The aggregate requires the exact-head receipt whenever replay is required; the sole historical exact SHA/tree exception remains unchanged. No old PR-number-specific S0 dispatches are restored.

### Level 2 — pre-merge gate (full)

When a PR transitions from draft to ready-for-review (`ready_for_review` event), all lanes run unconditionally. This is the full verification gate before merge. Push to `main` and `workflow_dispatch` also trigger full runs.

### Lane inventory

| Lane | Job name | What it tests |
|---|---|---|
| **source** | General source and site | Frontend syntax, generated pages, all ~210 site Node tests |
| **backend** | General backend contracts and migrations | TypeScript typecheck, pure contracts, import graph, Python migrations, RF-04 |
| **runtime** | General local Worker and data integrity | Worker/D1 runtime tests via Vitest, GEN-04 formation backfill |
| **engine** | General match engine | Full match engine suite (~70 files), physics, replays |
| **browser** | General desktop browser | Playwright Chromium: navigation, rendering, accounts, crests, SB23 |
| **result** | CI Result | Aggregator: validates that every required lane succeeded and every skipped lane is correctly skipped |

### Required check

Branch protection requires **CI Result**. It passes when:
- For docs-only PRs: no lanes ran, all correctly skipped
- For code PRs: every triggered lane succeeded
- Change detection itself succeeded

### FULL Regression

`ci-periodic-full.yml` runs Sunday 02:17 UTC or on manual dispatch. It executes all exhaustive local suites, both browser engines, and optional visual parity. It is not a PR gate.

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

## Evidence checklist

See [evidence-checklist.md](evidence-checklist.md) for accepted PASS / FAIL / PENDING / UNKNOWN statuses.
