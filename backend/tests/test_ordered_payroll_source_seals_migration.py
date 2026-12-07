"""PC-F1 ordered payroll source seal migration: additive and inert."""
import sqlite3
import unittest
from pathlib import Path

M = Path(__file__).resolve().parents[1] / "migrations"
DDL = M / "0070_ordered_payroll_source_seals.sql"
TABLE = "pc_payroll_source_seals"
GEN = "00000000-0000-4000-8000-000000000001"
RUN = "payroll:g:2:56:IT-1"
SOURCE = "a" * 64
EVIDENCE = "b" * 64
CLAIMS = "c" * 64
DIGEST = "d" * 64


def snapshot(run=RUN, generation=GEN, season=2, day=56, revision=6557,
             policy="policy-v1", watermark=81, source=SOURCE,
             evidence=EVIDENCE, claims=CLAIMS):
    import json
    return json.dumps({
        "schema": "ordered-payroll-source-seal-v1",
        "run": {"id": run, "generation": generation, "season": season,
                "day": day, "worldRevision": revision,
                "policyVersion": policy},
        "watermark": watermark, "sourceHash": source,
        "evidenceDigest": evidence, "claimDigest": claims
    }, separators=(",", ":"))


class OrderedPayrollSourceSealMigrationTest(unittest.TestCase):
    def database(self):
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys=ON")
        for migration in sorted(M.glob("*.sql")):
            if int(migration.name[:4]) < 70:
                db.executescript(migration.read_text(encoding="utf-8"))
        db.commit()
        return db

    def test_additive_inert_storage_on_full_migration_chain(self):
        for recursive in (0, 1):
            with self.subTest(recursive_triggers=recursive), self.database() as db:
                db.execute(f"PRAGMA recursive_triggers={recursive}")
                before = set(db.execute(
                    "SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL"))
                db.executescript(DDL.read_text(encoding="utf-8"))
                after = set(db.execute(
                    "SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL"))
                added = {(kind, name) for kind, name, _ in after - before}
                self.assertEqual(added, {
                    ("table", TABLE),
                    ("index", TABLE + "_generation_payday"),
                    ("trigger", TABLE + "_storage_hold_insert"),
                    ("trigger", TABLE + "_immutable_update"),
                    ("trigger", TABLE + "_immutable_delete"),
                })
                self.assertTrue(before <= after)
                self.assertEqual(db.execute("PRAGMA integrity_check").fetchall(), [("ok",)])
                self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_storage_hold_and_append_only_guards(self):
        with self.database() as db:
            db.executescript(DDL.read_text(encoding="utf-8"))
            # The actual payroll run insert guard and its foreign-key parents
            # are outside this source-seal storage test. Use a disposable
            # parent row only, then exercise the exact source-seal table.
            db.execute("DROP TRIGGER payroll_run_insert_guard")
            db.execute("PRAGMA foreign_keys=OFF")
            db.execute(
                "INSERT INTO payroll_runs(id,generation,season,day,club_key,world_revision,policy_version,source_hash) "
                "VALUES(?,?,?,?,?,?,?,?)",
                (RUN, GEN, 2, 56, "IT-1", 6557, "policy-v1", SOURCE))
            values = (RUN, GEN, 2, 56, 6557, 81, "policy-v1", SOURCE,
                      EVIDENCE, CLAIMS, snapshot(), DIGEST)
            insert = (
                f"INSERT INTO {TABLE}(run_id,generation,season,day,world_revision,"
                "operation_watermark,policy_version,source_hash,evidence_digest,"
                "claim_digest,snapshot_json,snapshot_digest) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
            with self.assertRaisesRegex(sqlite3.IntegrityError, "storage HOLD"):
                db.execute(insert, values)
            # A rejected source seal must not leave a partially admitted run.
            # Model the caller transaction using a savepoint in this disposable fixture.
            db.execute("SAVEPOINT ordered_admission")
            candidate = RUN + ":candidate"
            db.execute(
                "INSERT INTO payroll_runs(id,generation,season,day,club_key,world_revision,policy_version,source_hash) "
                "VALUES(?,?,?,?,?,?,?,?)",
                (candidate, GEN, 2, 28, "IT-1", 6557, "policy-v1", SOURCE))
            candidate_values = (candidate, GEN, 2, 28, 6557, 81, "policy-v1", SOURCE,
                                EVIDENCE, CLAIMS, snapshot(run=candidate, day=28), DIGEST)
            with self.assertRaisesRegex(sqlite3.IntegrityError, "storage HOLD"):
                db.execute(insert, candidate_values)
            db.execute("ROLLBACK TO ordered_admission")
            db.execute("RELEASE ordered_admission")
            self.assertIsNone(db.execute("SELECT id FROM payroll_runs WHERE id=?", (candidate,)).fetchone())
            self.assertEqual(db.execute(f"SELECT COUNT(*) FROM {TABLE}").fetchone(), (0,))
            db.execute(f"DROP TRIGGER {TABLE}_storage_hold_insert")
            db.execute(insert, values)
            with self.assertRaisesRegex(sqlite3.IntegrityError, "immutable"):
                db.execute(f"UPDATE {TABLE} SET operation_watermark=82 WHERE run_id=?", (RUN,))
            with self.assertRaisesRegex(sqlite3.IntegrityError, "immutable"):
                db.execute(f"DELETE FROM {TABLE} WHERE run_id=?", (RUN,))
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(insert, values)
            bad = list(values)
            bad[10] = snapshot(watermark=82)
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(insert.replace("INSERT INTO", "INSERT OR REPLACE INTO"), bad)
            self.assertEqual(db.execute(f"SELECT COUNT(*) FROM {TABLE}").fetchone(), (1,))


if __name__ == "__main__":
    unittest.main()
