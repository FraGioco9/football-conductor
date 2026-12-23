"""#804 DB-CLEANUP-01A: isolated player-agent retirement graph rehearsal.

This is NOT a registered migration or an application change. It opens only
synthetic in-memory SQLite databases; no production/DEV data or access.
The explicit forward SQL must be promoted only after review of this proof,
all application callers and a populated D1-compatible upgrade.
"""
import json
import re
import runpy
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
P = runpy.run_path(str(ROOT / "tools" / "rehearse-cc-schema.py"))
quote = P["quote"]
AGENTS = "player_agent_mandates"
PARENT = "player_signed_contracts"
CLAIMS = "payroll_claims"
GRAPH = (PARENT, CLAIMS, "payroll_allocations", "payroll_payment_receipts")
RETIRE = set(GRAPH) | {AGENTS}
REMOVED_COLUMNS = {PARENT: {"signed_mandate_id"}, CLAIMS: {"mandate_id"},
                   "payroll_claim_outstanding": {"mandate_id"}}
OLD_PURPOSES = "('PRIMARY_MANDATE_PURCHASE','MANDATE_TRADE','PAYROLL_HUMAN')"
DEDICATED = {"opening_world_block_mandate_insert",
             "player_agent_mandates_close_only", "player_agent_mandates_insert_guard",
             "player_agent_mandates_no_delete"}
EXPECTED_FKS = {(PARENT, AGENTS), (CLAIMS, PARENT), (CLAIMS, AGENTS),
                ("payroll_allocations", CLAIMS), ("payroll_payment_receipts", "payroll_allocations")}


def once(sql, old, new):
    if sql.count(old) != 1:
        raise AssertionError("reviewed SQL fragment changed: " + old)
    return sql.replace(old, new)


def pattern_once(sql, pattern, replacement):
    result, count = re.subn(pattern, replacement, sql, flags=re.DOTALL)
    if count != 1:
        raise AssertionError("reviewed SQL pattern changed: " + pattern)
    return result


def revise_table(name, sql):
    if name == PARENT:
        sql = pattern_once(sql, r"\n signed_mandate_id INTEGER REFERENCES player_agent_mandates\(id\) ON DELETE RESTRICT,", "")
        sql = pattern_once(sql, r" CHECK\(\(signed_mandate_id IS NULL AND (.*?\"ai_demand_cc\"=\"annual_salary_cc\")\)\s+OR \(signed_mandate_id IS NOT NULL AND \"ai_demand_cc\" IS NULL\)\),",
                           r" CHECK(\1),")
    elif name == CLAIMS:
        sql = pattern_once(sql, r"\n mandate_id INTEGER REFERENCES player_agent_mandates\(id\),", "")
        sql = once(sql, "recipient_id TEXT NOT NULL REFERENCES economic_accounts(id),",
                   "recipient_id TEXT NOT NULL REFERENCES economic_accounts(id) CHECK(recipient_id='reserve'),")
    return sql


def revise_trigger(name, sql):
    if name == "player_signed_contracts_insert_guard":
        sql = pattern_once(sql, r"\n  OR \(NEW\.signed_mandate_id IS NULL AND EXISTS\(.*?m\.start_tick<=NEW\.start_tick\)\)", "")
        return once(sql, "invalid contract interval or mandate", "invalid contract interval")
    if name == "player_signed_contracts_close_only":
        return once(sql, " OR NEW.signed_mandate_id IS NOT OLD.signed_mandate_id", "")
    if name == "opening_world_block_contract_insert":
        return once(sql, " AND NEW.signed_mandate_id IS NULL", "")
    if name == "opening_world_publish_guard":
        sql = once(sql, " AND NOT EXISTS(SELECT 1 FROM player_agent_mandates)", "")
        return once(sql, " AND c.signed_mandate_id IS NULL", "")
    if name == "opening_world_run_insert_guard":
        return once(sql, " OR EXISTS(SELECT 1 FROM player_agent_mandates)", "")
    if name == "player_contract_generation_guard":
        return once(sql, " OR EXISTS(SELECT 1 FROM player_agent_mandates)", "")
    if name == "payroll_claim_insert_guard":
        return pattern_once(sql, r" AND \(\(NEW\.mandate_id IS NULL.*?NEW\.recipient_id='user:'\|\|m\.account_id\)\)\)", " AND NEW.recipient_id='reserve')")
    if name == "payroll_receipt_insert_guard":
        return once(sql, "t.purpose=CASE WHEN c.mandate_id IS NULL THEN 'PAYROLL_AI' ELSE 'PAYROLL_HUMAN' END", "t.purpose='PAYROLL_AI'")
    if name in ("player_lifecycle_qualified_season", "player_lifecycle_season_two"):
        return pattern_once(sql, r"\n UPDATE player_agent_mandates SET end_tick=.*?;", "")
    if name == "economic_transaction_guard":
        return once(sql, "\nBEGIN\n", "\nBEGIN\n SELECT CASE WHEN NEW.purpose IN " + OLD_PURPOSES +
                    " THEN RAISE(ABORT,'player-agent purpose retired') END;\n")
    return sql


def prepare(population=1, payroll=False):
    db = P["prepare_baseline"]()
    try:
        P["seed_signed_and_ledger"](db)
        generation, = db.execute("SELECT generation FROM world_state").fetchone()
        # Synthetic graph scale only: one real guarded fixture term/payroll and
        # additional independent fixture terms; not an opening-world admission.
        for start in range(194, 193 + population, 1000):
            ids = range(start, min(start + 1000, 193 + population))
            payloads = [dict(id=i, initial_age=18, age=18, retirement_age=39,
                             first_name="Synthetic", last_name="Player",
                             career_status="active", nationality="ITA", attributes={"speed": 50})
                        for i in ids]
            batch = f"00000000-0000-4000-8000-{start:012d}"
            db.execute("""INSERT INTO player_generation_drafts
                (id,world_generation,season_number,account_id,options_json,candidates_json,count,
                 seed,status,created_at,expires_at,committed_at)
                VALUES(?,?,0,'fixture','{}',?,?,'fixture','committed',1,2,1)""",
                       (batch, generation, json.dumps(payloads), len(payloads)))
            db.executemany("""INSERT INTO generated_players
                (id,batch_id,world_generation,entry_season,payload_json,created_at)
                VALUES(?,?,?,0,?,1)""", [(p["id"], batch, generation, json.dumps(p)) for p in payloads])
            db.executemany("""INSERT INTO player_signed_contracts
                (player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,
                 scheduled_end_tick,annual_salary_arc,minimum_arc,reference_arc,maximum_arc,
                 policy_version,ai_demand_arc,signing_key)
                VALUES(?,?,'IT-2',1000,0,2,112,125,40,100,200,'contract-draft-v1',125,?)""",
                           [(p["id"], generation, f"fixture-sign-{p['id']}") for p in payloads])
        db.commit()
        if payroll:
            P["seed_payroll"](db)
        paths = sorted(p for p in (ROOT / "migrations").glob("*.sql") if 50 < int(p.name[:4]) <= 75)
        assert len(paths) == 19, "reviewed 69-migration baseline changed"
        for path in paths:
            db.executescript(path.read_text(encoding="utf-8"))
        # Explicitly model a sequence with retired IDs; never shrink high-water.
        db.execute("UPDATE sqlite_sequence SET seq=seq+7 WHERE name=?", (PARENT,))
        db.commit()
        P["checked"](db)
        return db
    except BaseException:
        db.close()
        raise


def inbound(db):
    return {(name, fk[2]) for kind, name in P["objects"](db) if kind == "table"
            for fk in db.execute("PRAGMA foreign_key_list(" + quote(name) + ")") if fk[2] in RETIRE}


def selected_definitions(db):
    ordered = db.execute("""SELECT type,name,tbl_name,sql FROM sqlite_schema
        WHERE type IN ('view','trigger') AND sql IS NOT NULL ORDER BY rowid""").fetchall()
    ids = {name: P["identifiers"](sql) for _, name, _, sql in ordered}
    affected = set(RETIRE)
    while True:
        additions = {name for kind, name, _, _ in ordered
                     if kind == "view" and ids[name] & affected}
        if additions <= affected:
            break
        affected |= additions
    tables = {table for kind, name, table, _ in ordered if kind == "trigger"
              and (table in RETIRE or ids[name] & affected or name == "economic_transaction_guard")}
    return [row for row in ordered if (row[0] == "view" and row[1] in affected)
            or (row[0] == "trigger" and row[2] in tables)]


def candidate(db):
    # Fail closed on new inbound dependencies or nonempty agent history.
    assert inbound(db) == EXPECTED_FKS, "unreviewed inbound contract/payroll dependency"
    definitions = P["schema"](db)
    ordered = selected_definitions(db)
    assert {name for kind, name, table, _ in ordered if kind == "trigger" and table == AGENTS} == DEDICATED
    shadow = {name: "__agent_probe_" + name for name in GRAPH}
    guard = "INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE "
    statements = [guard + "EXISTS(SELECT 1 FROM player_agent_mandates)"
                  " OR EXISTS(SELECT 1 FROM player_signed_contracts WHERE signed_mandate_id IS NOT NULL)"
                  " OR EXISTS(SELECT 1 FROM payroll_claims WHERE mandate_id IS NOT NULL OR recipient_id<>'reserve')"
                  " OR EXISTS(SELECT 1 FROM economic_transactions WHERE purpose IN " + OLD_PURPOSES + ")"
                  " OR EXISTS(SELECT 1 FROM player_reset_permit)"
                  " OR EXISTS(SELECT 1 FROM opening_world_staging)"]
    statements += ["CREATE TABLE __agent_probe_seq(seq INTEGER NOT NULL)",
                   "INSERT INTO __agent_probe_seq SELECT seq FROM sqlite_sequence WHERE name='player_signed_contracts'"]
    statements += ["DROP TRIGGER " + quote(name) for kind, name, _, _ in reversed(ordered) if kind == "trigger"]
    statements += ["DROP VIEW " + quote(name) for kind, name, _, _ in reversed(ordered) if kind == "view"]
    tables = {name: sql for kind, name, _, sql in definitions if kind == "table"}
    for name in GRAPH:
        sql = revise_table(name, tables[name])
        def remap(token):
            value = P["identifier"](token.group())
            return quote(shadow[value]) if value in shadow else token.group()
        statements.append(P["SQL_TOKENS"].sub(remap, sql))
        cols = ",".join(quote(c) for c in P["columns"](db, name) if c not in REMOVED_COLUMNS.get(name, set()))
        old, new = quote(name), quote(shadow[name])
        statements.append(f"INSERT INTO {new} ({cols}) SELECT {cols} FROM {old}")
        # Equal multisets: PK/UNIQUE enforced on both copies, compare both ways.
        statements.append(guard + f"(SELECT COUNT(*) FROM {new})<>(SELECT COUNT(*) FROM {old})"
                          f" OR EXISTS(SELECT {cols} FROM {new} EXCEPT SELECT {cols} FROM {old})"
                          f" OR EXISTS(SELECT {cols} FROM {old} EXCEPT SELECT {cols} FROM {new})")
    statements += ["DROP TABLE " + quote(name) for name in (*reversed(GRAPH), AGENTS)]
    statements += [f"ALTER TABLE {quote(shadow[name])} RENAME TO {quote(name)}" for name in GRAPH]
    statements += ["INSERT INTO sqlite_sequence(name,seq) SELECT 'player_signed_contracts',seq FROM __agent_probe_seq"
                   " WHERE NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='player_signed_contracts')",
                   "UPDATE sqlite_sequence SET seq=(SELECT seq FROM __agent_probe_seq)"
                   " WHERE name='player_signed_contracts' AND EXISTS(SELECT 1 FROM __agent_probe_seq)",
                   # SQLite creates a zero sequence on an empty INSERT SELECT.
                   # Restore absence only when it was absent in the source;
                   # fail closed rather than discard an unexpected nonzero sequence.
                   guard + "NOT EXISTS(SELECT 1 FROM __agent_probe_seq)"
                   " AND EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='player_signed_contracts' AND seq IS NOT 0)",
                   "DELETE FROM sqlite_sequence WHERE name='player_signed_contracts' AND seq=0"
                   " AND NOT EXISTS(SELECT 1 FROM __agent_probe_seq)",
                   "DROP TABLE __agent_probe_seq"]
    statements += [sql for kind, _, table, sql in definitions if kind == "index" and table in GRAPH and sql is not None]
    statements += [sql for kind, _, _, sql in ordered if kind == "view"]
    statements += [revise_trigger(name, sql) for kind, name, _, sql in ordered
                   if kind == "trigger" and name not in DEDICATED]
    return statements


def snapshot(db, projected=False):
    result = {}
    for kind, name in P["objects"](db):
        if projected and name == AGENTS:
            continue
        removed = REMOVED_COLUMNS.get(name, set()) if projected else set()
        cols = ",".join(quote(c) for c in P["columns"](db, name) if c not in removed)
        rows = db.execute(f"SELECT {cols} FROM {quote(name)}").fetchall()
        if projected and name == "sqlite_sequence":
            rows = [r for r in rows if r[0] != AGENTS]
        result[name] = sorted(rows, key=repr)
    return result


def apply_probe(db, statements, interrupt=False):
    assert not db.in_transaction and db.execute("PRAGMA foreign_keys").fetchone() == (1,)
    db.execute("BEGIN IMMEDIATE")
    try:
        db.execute("PRAGMA defer_foreign_keys=ON")
        for sql in statements:
            db.execute(sql)
            if interrupt and sql == "DROP TABLE " + quote(PARENT):
                raise RuntimeError("injected rollback after parent drop")
        P["checked"](db)
        db.commit()
    except BaseException:
        db.rollback()
        raise
    P["checked"](db)


class RetirePlayerAgentsMigrationTest(unittest.TestCase):
    def test_empty_fresh_replay(self):
        db = sqlite3.connect(':memory:')
        try:
            db.execute('PRAGMA foreign_keys=ON')
            paths = sorted(p for p in (ROOT / 'migrations').glob('*.sql') if int(p.name[:4]) <= 75)
            self.assertEqual(len(paths), 69)
            for path in paths:
                db.executescript(path.read_text(encoding='utf-8'))
            db.commit()
            before = snapshot(db, projected=True)
            apply_probe(db, candidate(db))
            self.assertEqual(snapshot(db), before)
            self.assertNotIn(AGENTS, {name for _, name in P['objects'](db)})
        finally:
            db.close()

    def test_population_with_signed_payroll_and_ledger_history(self):
        db = prepare(population=6400, payroll=True)
        try:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM player_signed_contracts").fetchone(), (6400,))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM payroll_payment_receipts").fetchone(), (1,))
            before = snapshot(db, projected=True)
            schema = P["schema"](db)
            old_sequence = db.execute("SELECT seq FROM sqlite_sequence WHERE name=?", (PARENT,)).fetchone()
            stmts = candidate(db)
            apply_probe(db, stmts)
            self.assertEqual(snapshot(db), before)
            after = P["schema"](db)
            old_objects = {(kind, name) for kind, name, _, _ in schema}
            new_objects = {(kind, name) for kind, name, _, _ in after}
            expected_removed = {(kind, name) for kind, name, table, _ in schema if table == AGENTS}
            self.assertEqual(old_objects - new_objects, expected_removed)
            self.assertFalse(new_objects - old_objects)
            self.assertEqual(len(expected_removed), 9)
            self.assertEqual(db.execute("SELECT seq FROM sqlite_sequence WHERE name=?", (PARENT,)).fetchone(), old_sequence)
            self.assertNotIn("signed_mandate_id", P["columns"](db, PARENT))
            self.assertNotIn("mandate_id", P["columns"](db, CLAIMS))
            self.assertFalse(any(AGENTS in (sql or "") for _, _, _, sql in after))
            for sql in ("UPDATE player_signed_contracts SET annual_salary_cc=150",
                        "DELETE FROM player_signed_contracts",
                        "UPDATE payroll_claims SET due_cc=due_cc+1",
                        "DELETE FROM payroll_payment_receipts",
                        "UPDATE economic_entries SET amount_cc=amount_cc+1",
                        "DELETE FROM economic_transactions",
                        "UPDATE world_state SET generation='00000000-0000-4000-8000-000000000999'"):
                P["reject"](db, sql)
            self.assertEqual(snapshot(db), before)
            self.assertEqual(db.execute("PRAGMA foreign_keys").fetchone(), (1,))
            # All non-agent history must survive exactly; this proof does not
            # certify the sealed live opening world or the application cutover.
            print("DB_CLEANUP_01A_REHEARSAL", json.dumps({
                "signed_terms": 6400, "historic_payroll_receipts": 1,
                "removed_objects": sorted(name for _, name in expected_removed),
                "statements": len(stmts), "sqlite": sqlite3.sqlite_version,
                "native_d1_certified": False, "registered_migration": False
            }, sort_keys=True))
        finally:
            db.close()

    def test_rollback_and_agent_history_rejection(self):
        db = prepare()
        try:
            stmts = candidate(db)
            before_schema, before_rows = P["schema"](db), snapshot(db)
            with self.assertRaisesRegex(RuntimeError, "injected rollback"):
                apply_probe(db, stmts, interrupt=True)
            self.assertEqual(P["schema"](db), before_schema)
            self.assertEqual(snapshot(db), before_rows)
            generation, = db.execute("SELECT generation FROM world_state").fetchone()
            db.execute("""INSERT INTO player_agent_mandates
                (player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key)
                VALUES(193,?,'fixture',0,1,'fixture-existing-mandate')""", (generation,))
            db.commit()
            before_schema, before_rows = P["schema"](db), snapshot(db)
            with self.assertRaises(sqlite3.IntegrityError):
                apply_probe(db, stmts)
            self.assertEqual(P["schema"](db), before_schema)
            self.assertEqual(snapshot(db), before_rows)
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
