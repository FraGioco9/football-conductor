---
name: fc-d1-migrations
description: Design, review, and test SQLite/D1 schema changes, migrations, constraints, foreign keys, and referential integrity in backend/migrations/ and backend/support-migrations/. Use when inspecting or creating D1 migrations, auditing schema compatibility, or testing database upgrades locally. Do not use for Worker HTTP handlers or API routing (use fc-backend-api).
---

# Football Conductor — D1 Database & Migrations

## When to use
- Inspecting existing SQLite/D1 schemas, indexes, triggers, or foreign key constraints.
- Authoring or reviewing a new migration under `backend/migrations/` (game database) or `backend/support-migrations/` (separate support database).
- Verifying backward compatibility, persistent ID preservation, and rollback safety on an isolated local database.

## When NOT to use
- Editing Worker HTTP routes, auth middleware, or response serialization without schema changes → use `fc-backend-api`.
- Running world population or player generation scripts → use `fc-player-generation`.

## Authoritative sources
- Database architecture and rules: `docs/database.md`
- Game DB migrations: `backend/migrations/`
- Support DB migrations (separate database): `backend/support-migrations/`
- Persistence repository & migration tests: `backend/src/world-repository.ts`, `backend/tests/`

## Procedure
1. **Verify target database separation:** confirm whether the change belongs to the **game database** (`backend/migrations/`) or the **support database** (`backend/support-migrations/`). **Never apply `backend/support-migrations/` to the game database.**
2. **Inspect existing migrations first:** check the latest numbered SQL file in the target folder, existing table definitions, foreign keys, unique constraints, and `world-repository.ts` queries.
3. **Follow immutability and data-safety rules:**
   - Never delete, rename, or rewrite already-merged migrations. Always add a new sequentially numbered `.sql` migration.
   - Never delete historical game data (sporting results, world snapshots, receipts, persistent player/club IDs).
   - Keep schema changes backward-compatible with existing rows and deterministic across fresh and upgraded databases.
4. **Verify constraints and query impact:** check foreign keys, `NOT NULL` defaults, index coverage, and `EXPLAIN QUERY PLAN` for hot paths when adding or altering tables.
5. **Test on isolated local SQLite/D1 only:** run `node tools/backend-check.mjs --integrity` (fast local SQLite full-chain, upgrade, resume, `PRAGMA foreign_key_check`, `PRAGMA integrity_check`, and strict game-vs-support separation under `os.tmpdir()`), Python migration unit tests, and isolated Miniflare Worker/D1 runtime checks; never touch remote DEV or Production D1. Local SQLite checks do not replace Miniflare/Worker D1 runtime tests.

## Verification & commands
```bash
node tools/backend-check.mjs --integrity                                   # isolated local SQLite integrity & migration safety
node tools/backend-check.mjs --suite integrity                             # integrity + negative FK/orphan/ledger fixtures
python3 -B -m unittest discover -s backend/tests -p 'test_*migration.py'   # add -v only on failure
node tools/backend-check.mjs --affected                                    # conservative fallback for migration changes
```

## Done criteria
- Isolated SQLite integrity/migration safety, Python migration tests, backend contracts, and Miniflare Worker/D1 runtime checks pass.
- No existing migrations or historical records were deleted or altered.
- Game DB (`backend/migrations/`) and Support DB (`backend/support-migrations/`) remain strictly separated.

## Authorization boundaries
- **Hard stops:** schema changes require owner approval before implementation; **remote D1 migrations, destructive DB resets, automated test mutations against Cloudflare Preview D1, and production DB changes are strictly forbidden without explicit owner authorization.**
