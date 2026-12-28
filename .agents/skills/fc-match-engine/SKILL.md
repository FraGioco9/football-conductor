---
name: fc-match-engine
description: Develop, test, and validate the 3D Rapier physics Match Engine, 60 Hz tick, action LABs, 1v1-to-11v11 mechanics, and deterministic simulation under match-engine/. Use when working on ball physics, player movement, actions, LAB scenarios, or Match Engine regressions. Do not use for league tables, cups, calendar, or official sporting world state (use fc-sporting-world).
---

# Football Conductor — Match Engine

## When to use
- Modifying or debugging physical simulation modules, shoe-to-ball contact, movement, actions, or LAB scenarios in `match-engine/`.
- Validating determinism, seeds, trajectories, events, or performance benchmarks for the 60 Hz Rapier engine.
- Preparing or testing incremental Match Engine roadmap steps (such as `#1023` opposed mechanics, `#962` rules, `#963` tactics).

## When NOT to use
- Editing calendar days, domestic/cup structures, standings, promotions/relegations, or official D1 sporting history → use `fc-sporting-world`.
- Running general site visual QA outside Match Engine LABs → use `fc-browser-qa`.

## Authoritative sources
- Match Engine overview, module map, and commands: `match-engine/README.md`
- Single living design, decision log & roadmap: GitHub issue `#452` (`MATCH-ENGINE-01`, consolidates former `#1022`)
- Active step issues: `#1023` (1v1–11v11 opposed mechanics), `#962` (rules), `#963` (intelligence & tactics)
- Core modules: `match-engine/src/core.mjs`, `match-engine/src/canonical-runtime.mjs`, `match-engine/src/canonical-tick.mjs`, `match-engine/src/canonical-scenario.mjs`, `match-engine/src/player-movement.mjs`, `match-engine/src/private-physical-action-executor.mjs`

## Procedure
1. **Retrieve approved decisions first:** read `match-engine/README.md` and `#452` (`MATCH-ENGINE-01`). Respect all `APPROVED` invariants:
   - Single unified 3D Rapier engine (60 Hz) rendered in 2D for all LABs and 11v11.
   - Single grass pitch model; neutral reference attributes until final calibration.
   - Experimental and **DEV-only / lab-only** (`/dev/match-engine` on `app.localhost:2000`, the opted-in `--lan` address, or Cloudflare DEV Preview; Admin session required, blocked on all other hosts). Not connected to official fixtures or D1.
2. **Locate exact modules:** map the target mechanic to `match-engine/src/` before editing. Never reintroduce removed Archive LABs or unknown/unvalidated options.
3. **Preserve physical integrity and determinism:**
   - Every contact, possession, event, and score must come from the physical simulation — never fabricate outcomes.
   - Preserve deterministic seed replay and certified reference equivalence where required by tests.
4. **Test regressions and browser LABs:** run the Match Engine unit/regression suite, browser LAB tests, and benchmark when performance-sensitive.

## Verification & commands
```bash
node --test --test-reporter=dot match-engine/tests/<target>.test.mjs   # fast iteration
npm --prefix match-engine test                                         # full suite before finalizing
node --test match-engine/tests/action-labs-browser.test.mjs match-engine/tests/lab-viewport-browser.test.mjs
npm --prefix match-engine run bench -- 6000
node tools/ci-general.mjs engine
```

## Done criteria
- All Match Engine unit, regression, and LAB browser tests pass with zero broken determinism.
- No unapproved football rules, attribute calibrations, or official-fixture wiring introduced.
- Visual check items for the owner are clearly noted when a mechanic changes visibly.

## Authorization boundaries
- Never invent football rules, change approved fundamental parameters, connect the Match Engine to official D1 matches, or claim the site is published without explicit owner approval.
