---
name: fc-player-generation
description: Work on footballer identity, names, nationalities, birthplaces, physical traits, positions, attribute distributions, Youth Academy supply, training, and progression rules. Use when auditing or updating player generation, positional compatibility, attribute tails, or progression models. Do not use for salaries, contracts, budgets, or market value formulas (use fc-economy).
---

# Football Conductor — Player Generation & Progression

## When to use
- Auditing or updating footballer generation (names, nationalities, birthplaces, height, foot, positions, GK and outfield attributes).
- Checking attribute distributions, upper-tail caps (`1–95` initial generated vs `1–99` career progression/aptitude), positional compatibility, and deterministic seeds.
- Working on natural development, training programs, XP progression, or retirement rules (`backend/src/domain/progression/`).
- Verifying public projection boundaries and player/club/portrait reference integrity.

## When NOT to use
- Editing contract terms, salaries, market value formulas, rewards, or Economy V2 balancing → use `fc-economy`.
- Modifying portrait pixel segmentation, WebP generation, or Kit Editor rendering → use `fc-portraits-kits`.

## Authoritative sources
- Approved player rules and behavior guide: `docs/players-and-contracts.md` (consolidates historical `#390`)
- Delivery issues: `#1251` (generation & XP review), `#791` (world bootstrap), `#779` (seasonal progression & retirement), `#992` (training activation), `#967` (sporting XP)
- Public projection allowlist: `backend/src/footballer-public-projection.ts`
- Generation & audit scripts: `tools/players-name-pools.mjs`, `tools/players-birthplace-selection.mjs`, `tools/players-generation-audit.mjs`, `tools/players-generation-tail-audit.mjs`, `tools/players-qa-seeds.mjs`

## Procedure
1. **Verify approved rules in `docs/players-and-contracts.md`:**
   - Initial generated sporting attributes are capped at `1–95`; career progression and aptitude remain `1–99`.
   - Attributes are drawn at 16 around the primary level by role group (`ATTRIBUTE_GROUP_RULES`: essential `+3`, support `−3`, additional and other `−18`); all of them rise with the level. Outfield weights are `65/25/10`, goalkeepers `70/30`.
   - `LINKED_ATTRIBUTES` keeps speed–agility, tackling–marking and passing–vision partly linked; secondary positions lift the attributes they need while the level stays on the primary role.
   - Natural, training, and match XP weigh each attribute by role group (`PROGRESSION_ROLE_WEIGHTS`: essential `150`, support `100`, additional and other `40`).
   - One XP cost curve covers every attribute (`referenceThresholdXP`); the last points keep `98` very rare and `99` rarer still.
   - XP age multipliers use 4 sets driven by a private per-player growth-slowdown age (`26–29`, bell weights `20/30/30/20%`, 6-year decay).
   - Youth Academy seasonal supply follows `E3-A` (5 candidates per active club per season, 5 distinct primary roles; 0 for the 64 inactive clubs).
   - Never expose private fields (development aptitude, generation seed, retirement age, growth-slowdown age) in public projections.
2. **Keep generation, training, and progression distinct:** do not conflate initial generation rules with seasonal training/XP progression or economic contract rules.
3. **Preserve persistent identities:** never alter existing player IDs, portrait links, or club contract references during audits or code updates.
4. **Validate with deterministic seeds, monotonicity, and audits:** run `node tools/backend-check.mjs --suite invariants` (seeded property-based checks for progression monotonicity `after >= before` in `1..99`, initial generation cap `1..95`, valid positions, and private-field exclusion; replay any failure with `--repro backend/tests/backend-invariants-property.test.ts --seed <seed>`) alongside the existing generation audit scripts. Avoid reading multi-MB dataset files (`data/players/birthplaces/evidence/`, `assets/admin-birthplace-catalog.js`) into context during discovery — inspect them via targeted grep or audit scripts instead.

## Verification & commands
```bash
node tools/backend-check.mjs --suite invariants        # monotonicity, 1..95 cap, determinism & projection privacy
node tools/backend-check.mjs --affected                # targeted backend checks for modified player/progression files
node tools/players-generation-audit.mjs
node tools/players-generation-tail-audit.mjs
```

## Done criteria
- Attribute distributions, caps, positional compatibility, XP age sets, and seed reproducibility match `docs/players-and-contracts.md`.
- Public projection allowlist and portrait/club references remain intact.
- Backend typecheck and contract tests pass without touching live or remote player records.

## Authorization boundaries
- **Never regenerate real players, populate the opening world (`#791`), activate training/progression in production, or modify remote D1 player data without explicit owner authorization.**
