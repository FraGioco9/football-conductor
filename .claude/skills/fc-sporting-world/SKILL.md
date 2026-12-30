---
name: fc-sporting-world
description: Maintain the shared persistent football world, 56-day sporting calendar, 8-country 16-division league structure, Sovereign and Federation Cups, promotions/relegations, standings, records, and official vs DEV/Debug data separation. Use when working on calendar rules, competition structures, cup qualification, rankings, or world invariants. Do not use for 3D physics Match Engine code (use fc-match-engine).
---

# Football Conductor — Persistent Sporting World & Competitions

## When to use
- Working on the 56-day sporting calendar, season rollover, or world clock invariants.
- Modifying or verifying competition structure (8 countries, 16 domestic divisions, 320 clubs, Sovereign Cup, Federation Cup), promotions/relegations, or international qualifications.
- Auditing official results, standings, tie-breakers, records, historical archives, or official vs DEV/Debug data boundaries.

## When NOT to use
- Working on 3D Rapier physics, movement, action LABs, or Match Engine mechanics → use `fc-match-engine`.
- Editing page CSS/HTML templates unrelated to sporting contracts or registries → use `fc-frontend`.

## Authoritative sources
- Calendar and world rules: `docs/calendar-and-world.md`
- Competitions, divisions, and clubs: `docs/competitions-and-clubs.md`
- Matches, rankings, and events: `docs/matches.md`
- Canonical registries & world data: `assets/sporting-contract.js`, `assets/rules-registry.js`, `assets/routes-registry.js`, `assets/world-calendar-model.js`, `data/clubs.json`, `data/divisions-registry.csv`
- World persistence & catalogue check: `backend/src/world-repository.ts`, `backend/tools/season-one-candidate.mts`

## Procedure
1. **Respect immutable world facts and shared-world invariants:**
   - One unique shared world (no save files, no parallel universes). Season 0 is unstarted; D1 and canonical registries are the source of truth.
   - 8 countries, 16 domestic divisions (2 per country), 320 clubs, 2 international cups (Sovereign Cup, Federation Cup), 56 sporting days.
2. **Watch constrained files:** `assets/world-calendar-model.js` is checked byte-for-byte by `backend/tools/season-one-candidate.mts` — never make formatting-only edits to it.
3. **Keep official and DEV/Debug data strictly separated:** never mix DEV preview/debug datasets (`tools/dev-match-simulator.mjs`, `tools/dev-standings-preview-data.mjs`) into official D1 sporting records, and never fabricate scores, standings, or historical snapshots.
4. **Verify season-to-season continuity:** check promotion/relegation counts, cup qualification slots, tie-break rules, and archive preservation across seasons.

## Verification & commands
```bash
node tools/backend-check.mjs --suite invariants        # canonical 8/16/320/56 structure, standings & self-match checks
node tools/backend-check.mjs --affected                # conservative fallback for registries/calendar/competition edits
npm --prefix backend run catalogue:check
node tools/ci-general.mjs site
```

## Done criteria
- Canonical registries, calendar model, and competition rules pass `catalogue:check`, contract tests, and site/runtime checks.
- No historical sporting data fabricated or altered; official and DEV/Debug paths remain isolated.

## Authorization boundaries
- **Never invent sporting results/scores, alter historical D1 snapshots, reset remote worlds, or change approved competition rules without explicit owner approval.**
