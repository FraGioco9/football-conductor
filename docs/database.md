# Database

The world is stored in Cloudflare D1 (SQLite). D1 is the source of truth for the verified state of the world.

## Migrations

`backend/migrations/` contains the numbered changes to the database.

- Migrations are only added, **never edited or deleted**, even when a later one replaces them.
- Applying one to a remote database needs separate owner approval.
- `backend/wrangler.toml` is for isolated automated tests only; ordinary local development (`node tools/dev.mjs`) uses `backend/wrangler.shared-dev.toml` against the shared Cloudflare Preview D1 (`football-conductor-dev`).

| Area | Main migrations |
| --- | --- |
| World, seasons, administration | 0001, 0005, 0010, 0011 |
| Calendars, draws, results, knockouts | 0002–0004, 0006 |
| Season archives | 0007–0009, 0012 |
| Player accounts and permissions | 0013–0018, 0035 |
| Stadiums and match receipts | 0027–0030 |
| Economy, contracts, payments | 0037, 0039–0045, 0051, 0079 |
| Coach, progression, training | 0053–0066, 0072 |
| International coefficients | 0071 |
| Club kits | 0073 |
| Portraits | 0074, 0075, 0077, 0078 |

## Reading and writing

- Several separate reads are not one snapshot. Code that needs them together checks the world generation and revision before and after, and gives up if they changed.
- Related writes go in one atomic batch with checks (`command-guards.ts`, `atomic-guard.ts`): everything is saved or nothing is.
- Database triggers prevent changes to historical records.
- All database access is in the backend; pages use the API.

## Local integrity and migration verification

- `backend/migrations/` (game database) and `backend/support-migrations/` (separate support database) must never be mixed.
- Run `node backend/tools/db-integrity-check.mjs` (or `node tools/backend-check.mjs --integrity`) to verify the full migration chain, empty/populated upgrades, `PRAGMA foreign_key_check`, `PRAGMA integrity_check`, cross-DB separation, and structural/ledger/contract invariants on disposable local SQLite databases under `os.tmpdir()`.
- Local SQLite checks complement — and do not replace — Miniflare/Worker D1 runtime tests (`node tools/ci-general.mjs runtime`) or GitHub Actions certification.

What a world reset deletes and keeps is described in [Calendar and world](calendar-and-world.md).
