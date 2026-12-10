# #891 — Conductor Credits currency contract (Draft/HOLD)

> **Current request contract (5 December 2026).** The [API cleanup](architecture/api-cleanup-01.md#a01--intervention-log) retired the optional currency query selector described below. Use the canonical URL without that selector. The response version marker and Player Detail denomination header still apply. The December 1 text records the original cutover.

## Current task-branch contract — 1 December 2026

On task-branch baseline `692266c`, the sole public currency is **Conductor Credits ($CC)**. This is implemented source, not a deployment or final certification. The owner has rejected a legacy API compatibility window. Unmarked monetary requests and requests with the optional current `denomination=cc2` marker use the same public CC projection; obsolete monetary markers and sort keys are rejected. The response marker is `ccDenomination: "cc-denomination-v2"`; Player Detail retains its three-field body and uses the historical header recorded on that baseline. The #1036 source candidate emits only `X-FC-CC-Denomination`; older header names are no longer accepted by the current reader. The current public monetary keys and their explicit conversions are owned by [cc-read-projection.mjs](../backend/src/cc-read-projection.mjs). No alternative unscaled public monetary response is supported.

Canonical accounting integers remain unchanged. The public conversion is exactly 1,000 CC per base unit, using [cc-denomination.mjs](../assets/cc-denomination.mjs); format already-public amounts with [cc-amount-format.mjs](../assets/cc-amount-format.mjs). Do not apply a second conversion or recalculate signed terms, ledger entries, or rewards. Migration 0051 renames physical monetary columns, not amounts. Historical V1 serialization and hashes retain their original keys, including the ordered signed-opening-contract row preimage in the bootstrap persistence module and the economic evidence codecs. Rejection tests for retired transport identifiers are not compatibility implementations.

The earlier [#830 denomination report](arc-denomination-830.md) and [youth quote sensitivity](economy-full-payroll-arc-quote.md) are historical records, not current transport or pricing instructions. Preserve their original units, values and evidence. The [technical cutover record](currency-brand-891-cutover.md) records the superseding owner decision and staged migration evidence. Historical calibration snapshots and applied migrations must not be renamed or rewritten simply for terminology consistency.

## Native inventory and certification checkpoint — 1 December 2026

On exact head `c58dcbed0889e32c6737ca4fe94222bf767acc12`, the [Site landing job](https://github.com/FraGioco9/football-conductor/actions/runs/46720539709/job/142905777381) emitted a tracked-path lexical inventory: 2,427 tracked paths, 2,397 scanned text files, 30 skipped binary paths and 265 matching files. The [Site](https://github.com/FraGioco9/football-conductor/actions/runs/46720539709), [Browser QA](https://github.com/FraGioco9/football-conductor/actions/runs/46720539854), [Admin World](https://github.com/FraGioco9/football-conductor/actions/runs/46720539718) and [FULL gate](https://github.com/FraGioco9/football-conductor/actions/runs/46720539862) workflows all succeeded on that head. This evidence is not a certification of a later commit or the deployed world.

Review distinguishes sporting `Archive` identifiers, geometric arcs, historical research scripts/config/results, immutable journal/receipt codecs and negative tests from active monetary copy. The runtime evidence codec, Genesis rules and receipt checks, ledger purpose enum, signed-contract receipt and opening-world V1 projections retain their original serialized literals by design. Old input keys in rejection guards are not compatibility. The dated #822/#839 contract documentation is superseded by the CC-only projection; the dated v5 calibration quantities remain in original base units, with the current public denomination explicitly linked. Transfers boundary wording and two CSS comments are updated without changes to styles or behavior.

**Outstanding:** complete per-path classification of historical research/config/test candidates and remaining ambiguous matches; fresh exact-head checks after this documentation/comment change; owner visual QA, including physical Safari; separate live read-only #830 acceptance and authorized coordinated activation. The native inventory is a lexical candidate list, not automatic proof of zero obsolete active references. No remote migration, deployment or merge is implied by this documentation.

---

## Historical initial branding checkpoint (superseded where inconsistent)

Baseline: `c878e6450ef142acf615aac991fb2522b4e2cc2f`. Owner-approved public name: **Conductor Credits ($CC)**. This is a partial source checkpoint, not a certified rebrand or release. No additional multiplication, conversion, financial rounding, database or API modification.

## Classified references inspected

| Class | Examples | Handling |
| --- | --- | --- |
| Public presentation | `assets/market-value-format.js`, directory and Transfers filters, `assets/app.js` Rewards translations, Admin Contracts and inspection copy | Central public metadata; use it for all monetary display; remaining labels and generator integrations pending. |
| Public static first paint | `tools/generate-app-pages.mjs`, `templates/transfers-content.html`, `tools/render-admin-contracts.mjs`, `tools/render-admin-inspection.mjs`, `tools/render-competition-rewards.mjs` | Run canonical generators; never patch generated HTML directly. |
| Technical transport | `denomination=arc2`, `arcDenomination`, `arc-denomination-v2`, `X-FA-ARC-Denomination`, `market_value_arc`, salary/paid Arc fields | Preserve exactly; no silent reinterpretation. Any API rename requires prior approval. |
| Canonical accounting | `assets/arc-denomination.mjs`, `backend/src/arc-contract-projection.ts`, `backend/src/arc-economy-projection.ts`, `backend/src/economic-ledger.ts`, 0039/0045 migrations | Preserve base integers, policy/version identifiers, original rounding, immutable ledger and signed/receipt/hash evidence. |
| Historical fixtures and research | `docs/economy-*`, historical #835, `assets/competition-rewards.mjs` legacy base-unit formatter | Preserve frozen economic results and historical identity. Review actual consumers before renaming any technical reference. |

The merged #843 Profile is username-only; its previous salary/career implementation is not in main. #835 certified 6,400 indexed valuations totaling 6,198,061 base units, 6,400 signed terms totaling 752,368 base annual wages, 320 club treasuries totaling 1,920,000 base, reward hold 2,400,000 base, Genesis 4,320,000 base and original hashes. #864 cutover and owner QA are recorded in #681; live endpoint/marker and post-cutover amount parity are not reverified here.

## Remaining work

- Complete full repository content inventory, remaining public/Admin localized copy, error/confirmation messages, Landing/Guide, and active economic docs; distinguish historical/internal uses.
- Coordinate Admin inspection with active #885 rather than overwrite its lifecycle work.
- Verify suffix typography against owner's examples. This initial symbol-only change preserves existing suffix tables, decimal grouping, compact rounding and exact formatting; current EN K and localized suffixes are not yet aligned with examples where they differ.
- Run canonical generation and check, update remaining display-only test expectations, run actual local/suite QA and grouped exact-head CI. Generated outputs are deliberately not hand edited; current draft is incomplete and is not ready to merge.
- Live read-only #830 acceptance, including protected Admin, is still outstanding. No remote operation, issuance, deploy, calendar advancement or merge authorized.

Tooling limitation: repository checkout/network and browser/hosted endpoint access unavailable in this session. GitHub code-search returned no hits despite known strings; direct source inspection only, not a comprehensive absence proof.

## Technical naming checkpoint

The owner subsequently required complete CC naming, not a public-only rebrand. The permanent retention recommendations in the initial table are superseded by the staged migration proposal in [currency-brand-891-cutover.md](currency-brand-891-cutover.md). Historical signed and hashed formats remain immutable. The new primary formatter function names are `formatExactCc` and `formatCompactCc`; old exports are temporary compatibility aliases pending inventory and retirement. No API or DB changes in this checkpoint.
