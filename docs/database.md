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

- Convert stored monetary amounts once to whole CC, including historical
  balances, ledger legs, holds, payroll and contracts. Keep record identifiers
  and references. All accounting code after the cutover uses whole CC.
- Preserve the value of previously signed salaries. The provisional Season 0
  salaries already use whole CC. Round only the eligible open provisional
  contracts, with the pre-start, payroll claim and staging guards from #1233.
- Use exact intermediate arithmetic for prorated payroll. The public API already
  uses whole CC, so avoid scaling a whole-CC amount again.

The [D5 SQL draft](../backend/tools/economy-v2-accounting-draft.sql) rewrites
the stored amounts on an isolated database and rebuilds transaction line
payloads in whole CC. A cutover marker rejects a second conversion. The
rehearsal checks the resulting balances, payroll claims and contract amounts
through the regular database tables and views.

Run the rehearsal with
`python3 -B -m unittest discover -s backend/tests -p 'test_economy_v2_accounting_rehearsal_migration.py'`.
The draft lives outside `backend/migrations/`. Posting remains disabled in
the rehearsal until the Worker, database guards and dependent receipt digests
are ready for the single whole-CC format.

What a world reset deletes and keeps is described in [Calendar and world](calendar-and-world.md).
