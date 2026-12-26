---
name: fc-economy
description: Work on Football Conductor Economy V2 rules, Conductor Credits ($CC), salaries, contracts, rewards, club budgets, market value calculations, and standalone economic simulations. Use when verifying or updating economic formulas, rounding, contract terms, or Economy V2 replay checks. Do not use for player identity, name pools, or attribute generation rules (use fc-player-generation).
---

# Football Conductor — Economy V2 & Contracts

## When to use
- Checking approved economic parameters, currency units (`$CC`), salaries, contract rules, rewards, or club budgets.
- Inspecting or maintaining `backend/src/player-market-value.mjs`, economic ledger logic, or `tools/economy-v2-standalone/`.
- Running deterministic Economy V2 offline replay simulations and verifying Economy V2 CI policy compliance.

## When NOT to use
- Editing footballer identity, names, nationalities, birthplaces, physical/sporting attribute generation, or portrait references → use `fc-player-generation`.
- Writing raw D1 SQL migrations unrelated to economic formulas → use `fc-d1-migrations`.

## Authoritative sources
- Economy overview and active-vs-implemented status: `docs/economy.md`
- Contracts and market value behavior: `docs/players-and-contracts.md`
- Living Economy V2 decision log & parameters: GitHub issue `#1068` (and `#587` for transfers/contracts/loans)
- Standalone Economy V2 simulator & checks: `tools/economy-v2-standalone/`, `tools/ci-economic-inputs.cjs`
- Market value computation: `backend/src/player-market-value.mjs`

## Procedure
1. **Check current approved status (DEEP context, targeted reads):** read `docs/economy.md` and `#1068` before changing any formula or constant. Distinguish clearly between `PROPOSED`, `APPROVED`, `IMPLEMENTED`, and active/published rules (code present does not mean Economy V2 is active or published). Avoid reading bulky `tools/economy-v2-standalone/index.html` or full replay dumps unless directly inspecting offline bundle/replay output.
2. **Verify units, rounding, and invariants:**
   - Confirm currency denominations (`$CC`, 1,000 CC per base unit converted once at the public boundary — never double-scaled ×1,000), `NaN`/overflow guards, integer/rounding rules, minimum division salaries, and contract duration rules (1–3 seasons, ending on day 56).
   - Verify balance conservation (`Final = Initial + Inflows - Outflows`), double-entry ledger balance, and duplicate payment/claim rejection with independent expectations (avoid tautological tests).
   - Keep informative market value strictly separate from sporting attributes and never treat it as a forced sale price.
3. **Preserve Economy V2 CI policies:** check `tools/ci-economic-inputs.cjs` and `docs/ci/README.md` before touching any file pinned by Economy V2 applicability checks.
4. **Validate deterministically:** run reproducible seeded simulations and backend invariant/contract tests (`--seed <seed>` for single-case replay); never claim calibration validity without exact-seed evidence.

## Verification & commands
```bash
node tools/backend-check.mjs --suite invariants        # currency x1,000, conservation, payroll & duplicate-claim invariants
node tools/backend-check.mjs --integrity               # isolated SQLite ledger & contract integrity check
node tools/backend-check.mjs --affected                # targeted backend checks (contracts + runtime)
```
*(If refreshing a local-only market-value index: `node --experimental-strip-types tools/refresh-player-market-values.mts --state "<folder>" --confirm-local-refresh` from `backend/`.)*

## Done criteria
- Economic formulas, rounding, and unit handling match `#1068` and `docs/economy.md`.
- Seeded replay and backend contract tests pass without breaking Economy V2 CI policy checks.
- Documentation in `docs/economy.md` or `docs/players-and-contracts.md` is updated in the same PR if implemented behavior changed.

## Authorization boundaries
- **Never recalibrate economic parameters, activate monetary rewards/payroll/checkout, modify remote D1 economic ledgers, or treat `PROPOSED` parameters in `#1068` as approved without explicit owner authorization.**
