"""#804: pinned Wrangler rehearsal of the exact reviewed SQL, never remote.

The registered 0076 migration is applied from a temporary scoped directory
through the existing pinned Wrangler runner, always with --local.
"""
import hashlib
import json
import os
import re
import runpy
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
G = runpy.run_path(str(ROOT / "tests" / "test_player_agent_retirement_graph_migration.py"))
P = G["P"]
NAME = "0076_retire_player_agents.sql"
MIGRATION = ROOT / "migrations" / NAME
# Digest of the certified statements (header comments excluded), pinned so the
# registered migration can never drift from the reviewed rehearsal.
CERTIFIED_SHA256 = "ca2c31c337a297393adb840a7c5e36f86b241d7b285607a341e099ac8e111e2f"
DB_NAME = "fc-db-cleanup-01a-rehearsal"


def reviewed_paths():
    """The certified pre-retirement history; later migrations stay out."""
    paths = sorted(p for p in (ROOT / "migrations").glob("*.sql") if int(p.name[:4]) <= 75)
    assert len(paths) == 69 and int(paths[-1].name[:4]) == 75
    return paths


def application_rows(db, projected=False):
    rows = G["snapshot"](db, projected=projected)
    rows.pop("d1_migrations", None)
    if "sqlite_sequence" in rows:
        rows["sqlite_sequence"] = [r for r in rows["sqlite_sequence"] if r[0] != "d1_migrations"]
    for name in list(rows):
        if name.startswith("_cf_"):
            del rows[name]
    return rows


def locate(state):
    matches = []
    for path in state.rglob("*.sqlite"):
        with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            if db.execute("SELECT 1 FROM sqlite_schema WHERE name='d1_migrations' AND type='table'").fetchone():
                matches.append(path)
    if len(matches) != 1:
        raise AssertionError("Expected exactly one disposable D1 backing database")
    return matches[0]


def capture(path, projected=False):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        P["checked"](db)
        # Miniflare's _cf_* engine bookkeeping advances on CLI operations,
        # including a rejected transaction. It is not application history.
        # Keep every application row, the full migration ledger and ALL
        # sqlite_sequence entries in this stricter rollback comparison.
        # The complete schema (including engine metadata tables) stays checked.
        full = {name: rows for name, rows in G["snapshot"](db).items()
                if not name.startswith("_cf_")}
        return (P["schema"](db), application_rows(db, projected),
                db.execute("SELECT * FROM d1_migrations ORDER BY id").fetchall(),
                full)


class RetirePlayerAgentsWranglerTest(unittest.TestCase):
    def assert_retirement(self, before_schema, after_schema):
        old = {(kind, name) for kind, name, _, _ in before_schema}
        new = {(kind, name) for kind, name, _, _ in after_schema}
        removed = {(kind, name) for kind, name, table, _ in before_schema if table == G["AGENTS"]}
        self.assertEqual(len(removed), 9)
        self.assertEqual(old - new, removed)
        self.assertEqual(new - old, set())
        self.assertFalse(any(G["AGENTS"] in (sql or "") for _, _, _, sql in after_schema))

    def test_registered_statements_are_the_certified_ones(self):
        text = MIGRATION.read_text(encoding="utf-8")
        body = text[text.index("PRAGMA defer_foreign_keys=ON;"):]
        self.assertTrue(all(line.startswith("--") for line in text[:len(text) - len(body)].splitlines()))
        self.assertEqual(hashlib.sha256(body.encode("utf-8")).hexdigest(), CERTIFIED_SHA256)

    def test_exact_static_empty_replay(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.execute("PRAGMA foreign_keys=ON")
            for path in reviewed_paths():
                db.executescript(path.read_text(encoding="utf-8"))
            before = G["snapshot"](db, projected=True)
            schema = P["schema"](db)
            db.executescript("BEGIN IMMEDIATE;\n" + MIGRATION.read_text(encoding="utf-8"))
            P["checked"](db)
            self.assertEqual(G["snapshot"](db), before)
            self.assert_retirement(schema, P["schema"](db))
            db.commit()
            P["checked"](db)

    def test_pinned_wrangler_populated_upgrade_and_atomic_rejections(self):
        cli = ROOT / "node_modules" / "wrangler" / "bin" / "wrangler.js"
        self.assertTrue(cli.is_file(), "Install the existing pinned backend lockfile")
        env = {k: os.environ[k] for k in ("PATH", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "LD_LIBRARY_PATH") if k in os.environ}
        env.update(CI="true", WRANGLER_SEND_METRICS="false", NO_COLOR="1")
        with tempfile.TemporaryDirectory(prefix="fc-db-cleanup-01a-") as tmp:
            root = Path(tmp)
            env.update(HOME=str(root), USERPROFILE=str(root), XDG_CONFIG_HOME=str(root / "config-home"))
            state = root / "state"
            first, later, scoped, interrupted = (root / n for n in ("first", "later", "scoped", "interrupted"))
            for directory in (first, later, scoped, interrupted):
                directory.mkdir()
            paths = reviewed_paths()
            for path in paths:
                shutil.copyfile(path, (first if int(path.name[:4]) <= 50 else later) / path.name)
            self.assertEqual(len(list(first.iterdir())), 50)
            self.assertEqual(len(list(later.iterdir())), 19)
            sql = MIGRATION.read_bytes()
            shutil.copyfile(MIGRATION, scoped / NAME)
            self.assertEqual(list(scoped.iterdir()), [scoped / NAME])
            self.assertEqual((scoped / NAME).read_bytes(), sql)
            # Deliberate late failure AFTER the entire graph rebuild, exercising
            # the real Wrangler migration transaction rather than a Python rollback.
            (interrupted / NAME).write_bytes(sql + b"\nINSERT INTO economic_assertions(must_be_true) VALUES(0);\n")

            def config(directory):
                path = root / (directory.name + ".toml")
                path.write_text(
                    'name = "' + DB_NAME + '"\ncompatibility_date = "2026-10-26"\n'
                    '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "' + DB_NAME + '"\n'
                    'database_id = "00000000-0000-4000-8000-000000000804"\n'
                    'migrations_table = "d1_migrations"\nmigrations_dir = ' + json.dumps(str(directory)) + '\n',
                    encoding="utf-8")
                return path

            def run(args, reject=False):
                result = subprocess.run(["node", str(cli), *args], cwd=root, env=env,
                    text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=240)
                if reject:
                    self.assertNotEqual(result.returncode, 0, result.stdout[-6000:])
                    self.assertRegex(result.stdout, r"(?i)(CHECK constraint failed|must_be_true)")
                else:
                    self.assertEqual(result.returncode, 0, result.stdout[-6000:])
                return result.stdout

            def migrations(action, directory, target=state, reject=False):
                return run(["d1", "migrations", action, DB_NAME, "--local",
                            "--persist-to", str(target), "--config", str(config(directory))], reject)

            def listed(output):
                return set(re.findall(r"\b[0-9]{4}_[A-Za-z0-9_]+\.sql\b", output))

            self.assertRegex(run(["--version"]), r"\b4\.153\.0\b")
            migrations("apply", first)
            database = locate(state)
            # Seed synthetic history through the original schema with guards on.
            # Only the disposable SQLite backing file is opened, after Wrangler exits.
            with closing(sqlite3.connect(database)) as db:
                db.execute("PRAGMA foreign_keys=ON")
                P["seed_player"](db)
                G["seed_population"](db, population=6400, payroll=True)
                P["checked"](db)
            migrations("apply", later)
            with closing(sqlite3.connect(database)) as db:
                db.execute("PRAGMA foreign_keys=ON")
                db.execute("UPDATE sqlite_sequence SET seq=seq+7 WHERE name=?", (G["PARENT"],))
                db.commit()
                self.assertEqual(db.execute("SELECT COUNT(*) FROM player_signed_contracts").fetchone(), (6400,))
                self.assertEqual(db.execute("SELECT COUNT(*) FROM payroll_payment_receipts").fetchone(), (1,))
                self.assertEqual(G["inbound"](db), G["EXPECTED_FKS"])
                # Independent reference graph proof and exact resulting schema.
                with closing(sqlite3.connect(":memory:")) as reference:
                    db.backup(reference)
                    reference.execute("PRAGMA foreign_keys=ON")
                    G["apply_probe"](reference, G["candidate"](reference))
                    reference_schema = P["schema"](reference)
            pre = capture(database)
            before_schema, projected, ledger, _ = capture(database, projected=True)
            self.assertEqual([r[1] for r in ledger], [p.name for p in paths])
            self.assertEqual(listed(migrations("list", scoped)), {NAME})

            # Case 1: forced failure after all DDL, with no ledger advance.
            migrations("apply", interrupted, reject=True)
            self.assertEqual(capture(database), pre)
            self.assertEqual(listed(migrations("list", scoped)), {NAME})

            # Case 2: exact candidate must refuse existing agent history.
            denied_state = root / "denied-state"
            shutil.copytree(state, denied_state)
            denied_db = locate(denied_state)
            with closing(sqlite3.connect(denied_db)) as db:
                db.execute("PRAGMA foreign_keys=ON")
                generation, = db.execute("SELECT generation FROM world_state").fetchone()
                db.execute("""INSERT INTO player_agent_mandates
                    (player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key)
                    VALUES(193,?,'fixture',0,1,'fixture-existing-mandate')""", (generation,))
                db.commit()
            denied_pre = capture(denied_db)
            migrations("apply", scoped, denied_state, reject=True)
            self.assertEqual(capture(denied_db), denied_pre)
            self.assertEqual(listed(migrations("list", scoped, denied_state)), {NAME})

            # Case 3: exact registered migration, one migration ledger addition.
            migrations("apply", scoped)
            self.assertEqual(listed(migrations("list", scoped)), set())
            after_schema, rows, after_ledger, _ = capture(database)
            self.assertEqual(after_ledger[:-1], ledger)
            self.assertEqual(len(after_ledger), len(ledger) + 1)
            self.assertEqual(after_ledger[-1][1], NAME)
            self.assertEqual(rows, projected)
            self.assert_retirement(before_schema, after_schema)
            # Wrangler's SQL parser strips comments when applying a file.
            # Compare every significant SQL token against the independent graph
            # algorithm, preserving identifiers, literals, operators and order.
            # Ignore only comments/whitespace outside quoted SQL values.
            def definitions(items):
                return {(kind, name, table): tuple(
                    token for token in P["SQL_TOKENS"].findall((sql or "").strip().rstrip(";"))
                    if not token.isspace() and not token.startswith(("--", "/*")))
                    for kind, name, table, sql in items}
            actual, expected = definitions(after_schema), definitions(reference_schema)
            self.assertEqual(actual.keys(), expected.keys())
            for key in expected:
                with self.subTest(schema_object=key):
                    self.assertEqual(actual[key], expected[key])
            with closing(sqlite3.connect(database)) as db:
                db.execute("PRAGMA foreign_keys=ON")
                for statement in (
                    "UPDATE player_signed_contracts SET annual_salary_cc=150",
                    "DELETE FROM player_signed_contracts",
                    "UPDATE payroll_claims SET due_cc=due_cc+1",
                    "DELETE FROM payroll_payment_receipts",
                    "UPDATE economic_entries SET amount_cc=amount_cc+1",
                    "DELETE FROM economic_transactions",
                    "UPDATE world_state SET generation='00000000-0000-4000-8000-000000000999'"):
                    P["reject"](db, statement)
                P["checked"](db)
            self.assertEqual(capture(database)[1], projected)
            print("DB_CLEANUP_01A_WRANGLER", json.dumps({
                "wrangler": "4.153.0", "localOnly": True, "signedTerms": 6400,
                "historicPayrollReceipts": 1, "lateRollback": True, "mandateRejected": True,
                "ledgerAdded": 1, "retiredObjects": 9, "retainedRowsEqual": True,
                "referenceSchemaEqual": True, "registeredMigration": True,
                "remoteD1Certified": False
            }, sort_keys=True))


if __name__ == "__main__":
    unittest.main()
