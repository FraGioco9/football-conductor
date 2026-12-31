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
| Economy, contracts, payments | 0037, 0039–0045, 0051 |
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

## Economy V2 accounting preflight

The [D5 preflight query](../backend/tools/economy-v2-accounting-preflight.sql)
reads a consistent game database snapshot and reports aggregate counts and
monetary totals for the ledger, holds, payroll and existing player contracts.
The `*_base` metrics are in thousands of CC. The provisional Season 0
salary total is already in whole CC. The query also reports staged opening
work, incomplete payroll, and contracts with existing payroll claims.

The combined migration in [#1231](https://github.com/FraGioco9/football-conductor/issues/1231)
and [#1233](https://github.com/FraGioco9/football-conductor/pull/1233) can be
developed and rehearsed locally with synthetic data. By owner decision,
the D5 plan has no backup requirement. Before a separately approved
remote application, run the read-only inventory against the target ledger.
The existing Season 0 salary migration is held for the combined change.

- Preserve legacy transaction amounts, request hashes and stored receipt
  payloads. Version new accounting evidence in whole CC and reconcile
  balances, open holds and outstanding payroll in one unit across the cutover.
- Preserve the value of previously signed salaries. Convert legacy units once.
  Round the provisional Season 0 amounts on the approved scale once, using
  the pre-start, payroll claim and staging guards from #1233.
- Use exact intermediate arithmetic for prorated payroll. Two adjacent
  installments must add up to the exact entitlement. The public API already
  uses whole CC, so avoid scaling a whole-CC amount again.
- Rehearse on an isolated copy with both legacy and provisional contracts,
  completed and outstanding payroll, and an open hold. Reconcile pre- and
  post-migration balances before any separately approved remote operation.

The [D5 SQL draft](../backend/tools/economy-v2-accounting-draft.sql) rehearses
the data conversion on an isolated database. It projects legacy balances,
holds, payroll claims and player contracts in whole CC, and applies the
approved Season 0 salary scale within the same transaction. The rehearsal
checks that it preserves persisted ledger and payroll evidence, restores
contract immutability and rolls back if Season 0 repricing is refused.

Run the rehearsal with
`python3 -B -m unittest discover -s backend/tests -p 'test_economy_v2_accounting_rehearsal_migration.py'`.
The draft lives outside `backend/migrations/` until the Worker can write,
read and replay the new evidence version and the database guards validate
it. Old and new amounts must be reconciled in whole CC before the combined
migration enters the application chain.

What a world reset deletes and keeps is described in [Calendar and world](calendar-and-world.md).
