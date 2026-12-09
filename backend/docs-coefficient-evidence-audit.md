# COEF-F2 — Sporting evidence authority audit

Refs #1030 / #1031. Reviewed base `f5f32e6d06df519a193fc683d3bbe00c3d858554`. Backend only; merge, migration application and deployment HOLD.

## Verified source boundaries

- `http-admin.ts` wires `lineup-lifecycle-command.ts`, `season-archive-command-lineup-v1.ts`, `season-close-command-lineup-v1.ts` and `sporting-reset-preview.ts`. Older unversioned paths in historical documentation are not current authorities.
- `world-repository.ts` supplies world generation/revision/season/day/phase. Public sporting and match reads guard against stale world changes.
- `lineup-season-replay.ts` verifies immutable official per-match receipts and day envelopes. Reuse verified replay rather than public HTTP, debug fixtures or a new simulation.
- `league-standings.ts` exports canonical `rankLeagueTable`; reuse league placement rather than reimplementing tie rules. Domestic postseason is not league placement.
- `knockout-progression.ts` owns tie progression; reuse verified advancement, not guessed scores. Verify extra-time score semantics before adapting; penalties must not change match points.
- `season-snapshot-authority.ts` and `season-sporting-evidence.ts` are existing snapshot/evidence dependencies of the verified sporting reads.
- `lineup-lifecycle-command.ts` builds the atomic sporting-day batch; archive and close commands independently verify archive proof and use guarded D1 batches. Official coefficients must not become effective before successful close.
- `season-archive-read.ts` provides closed-season history; `public-world-history.ts` excludes active seasons and checks world consistency.
- `sporting-reset-preview.ts` delegates to `reset-world-command.ts`, which rotates generation and clears sporting records atomically. Coefficient persistence must participate in the same reset boundary.

## Remaining gates

Restore inventory and actual restore integration remain unverified. Inspect exact replay score and advancement shapes, active membership and calendar publication boundaries before implementing adapters. Inspect current migration inventory before assigning migration numbers. Do not treat missing evidence as zero points. No database or runtime certification claimed.

## Proposed persistence direction (not a schema approval or implementation)

Generation-scoped club and country seasonal facts and versioned live/official snapshots. Preserve full-precision ordering, immutable closed facts, source provenance and atomic guarded writes. Validate reset/restore, idempotency, inactive seasons and reactivation. No frontend or economic consumers.

## Replay projection

- The season projection consumes verified lineup replay. Domestic memberships come from the approved snapshot, tier and country from the division registry, and placement from the canonical standings. After the last league fixture it requires full league coverage.
- International match points use the leg's `homeGoals` and `awayGoals`, which the replay validates as regulation plus extra time. The deciding leg's `winnerClubId` provides advancement evidence, including shootouts and aggregate ties. Qualification and direct quarterfinal compensation use the complete international league table.
- The projection emits the active roster and country participant means. Historical window assembly still needs to supply inactive-season zeros. Lifecycle wiring, migration source, reset integration and restore certification remain pending.
- At the reviewed HEAD the main backend migration directory ends at `0066_club_training_save_receipts.sql`. This PR has no migration. Recheck the target branch and other pending schema changes before allocating a migration number.

## Persistence contract

- Migration `0071_sporting_coefficients.sql` stores a versioned immutable snapshot per verified day. An official publication references the day 56 snapshot and the verified archive hash. Official publication is accepted only at the closed world revision.
- Country fractions are serialized as decimal strings and included in the canonical facts hash. The snapshot retains the exact day receipt hash. Reset deletes publications before their snapshots and snapshots before sporting receipts using the existing reset permit.
- Storage statement builders are available for the daily and close batches. Runtime publication wiring, historical window reads and restore certification remain pending. The migration contains no backfill for seasons that predate publication.

## Lifecycle publication

- The first live snapshot is committed with international calendar publication, at the end of the verified empty prefix. Each subsequent sporting advance writes a snapshot with its day receipt and world revision.
- Closing re-derives day 56 from the independently verified archive replay. It requires the existing snapshot to match exactly, or seeds the missing final snapshot for an active season already at day 56 at rollout. The official publication is committed in the close batch. Existing closed seasons are outside this compatibility path.

## Internal reads

- Live reads use the exact current active-day snapshot and up to four preceding official seasons. Official reads use an already closed season and up to four of its predecessors. The anchor season's roster determines which clubs appear in that ranking.
- Missing membership in a covered season contributes zero for a club, preserving the residual coefficient after reactivation. Missing published history before rollout shortens the normalized window. A gap within the selected published window is rejected.
- The read verifies stored facts against their digest, matches the day receipt and (for official reads) the archive, and rechecks the world generation and revision before returning. Results expose exact point fractions as decimal strings for JSON consumers. Season 0 and unavailable snapshots have no ranking.

## Local D1 restore and reset verification

The operator persistence test writes a synthetic closed Season 1 and live Season 2 using the coefficient storage builders, closes the disposable D1 store, copies it in full, and reopens the copy with migrations disabled. It compares both rankings, advances only the copy, and invokes the authenticated reset command on it. The reset removes coefficient publications and snapshots and rotates the generation. Reopening the original confirms its live ranking is unchanged. This test exercises local Miniflare persistence with synthetic sporting receipts. The full official-season replay and hosted restore remain separate verification surfaces.
