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
| Economy, contracts, payments | 0037, 0039–0045, 0051, 0080–0081 |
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

## Whole-CC accounting cutover

[0080](../backend/migrations/0080_economy_whole_cc.sql) converts stored
monetary values once to whole CC and applies the approved scale to
eligible open Season 0 provisional contracts. It preserves their identity,
avoids multiplying already whole-CC salaries, and converts journal lines,
holds, payroll, policy budgets and market index values in the same migration.

Run the [read-only preflight](../backend/tools/economy-v2-accounting-preflight.sql)
on the target database before an authorized application. Its `*_base` metrics
are in the pre-cutover thousands of CC. The migration rejects staged opening
work, unfinished payroll and an active season with posted rewards. Finish the
season close before conversion if reward postings have already begun.
Historical journal identifiers and original request fingerprints stay linked.
The Worker compares all normalized intent fields when retrying a journal
posting.

Deploy the matching Worker and page build with the separately approved
database cutover. Serve the game only once the database and Worker use the
same unit. The owner waived the D5 backup prerequisite.

What a world reset deletes and keeps is described in [Calendar and world](calendar-and-world.md).
