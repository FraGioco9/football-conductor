"""Offline coordinated CC DDL rehearsal; never opens a remote database."""
import runpy
import unittest
from pathlib import Path

PROBE = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'tools' / 'rehearse-cc-schema.py'))

class CcSchemaRehearsalTest(unittest.TestCase):
    def test_literal_and_identifier_boundary(self):
        rename = PROBE['renamed_sql']
        self.assertEqual(rename("SELECT amount_arc, 'amount_arc', '$.amountArc', 'ARC_ACQUISITION', \"amount_arc\" -- amount_arc"),
                         "SELECT amount_cc, 'amount_arc', '$.amountArc', 'ARC_ACQUISITION', \"amount_cc\" -- amount_arc")

    def test_coordinated_ddl_and_rollback(self):
        result = PROBE['run_coordinated']()
        self.assertEqual(result['result'], 'COORDINATED_REHEARSAL_PASS')
        self.assertEqual(result['renamed_columns'], 14)
        self.assertEqual(result['negative_guards'], 8)
        self.assertFalse(result['production_migration_certified'])

    def test_narrowed_candidate_and_paid_history(self):
        import hashlib
        import json
        result = PROBE['run_coordinated'](narrow=True, with_payroll=True, emit_sql=True)
        self.assertEqual(result['result'], 'COORDINATED_REHEARSAL_PASS')
        self.assertEqual(result['renamed_columns'], 14)
        self.assertEqual(result['negative_guards'], 12)
        self.assertLess(result['recreated_objects'], result['baseline_objects'])
        self.assertTrue(result['payroll_fixture'])
        self.assertFalse(result['production_migration_certified'])
        candidate = result.pop('candidate_sql')
        self.assertEqual(hashlib.sha256(candidate.encode()).hexdigest(), result['candidate_sha256'])
        # The active forward migration must be the exact native-certified artifact.
        stored = Path(__file__).resolve().parents[1] / 'migrations' / '0051_conductor_credits_columns.sql'
        self.assertEqual(stored.read_bytes(), candidate.encode('utf-8'))
        print("CC_DDL_CANDIDATE_META " + json.dumps(result, sort_keys=True))

    def test_pinned_sql_file_replays_historical_entries_and_materializes_new_entries(self):
        """Apply the exact reviewed artifact, not a regenerated statement list."""
        import hashlib
        import json
        import sqlite3

        candidate = Path(__file__).resolve().parents[1] / 'migrations' / '0051_conductor_credits_columns.sql'
        ddl = candidate.read_bytes()
        self.assertEqual(hashlib.sha256(ddl).hexdigest(),
                         '4b54a239bec40bcfec256663fdbcf31d68afe4b66aa086b5e6ee6edaf6ef0772')
        db = PROBE['prepare_baseline']()
        try:
            PROBE['seed_signed_and_ledger'](db)
            PROBE['seed_payroll'](db)
            before_schema, before_rows = PROBE['schema'](db), PROBE['rows'](db)
            historic = db.execute("SELECT id,request_hash,lines_json FROM economic_transactions ORDER BY id").fetchall()
            signed = db.execute('SELECT * FROM player_signed_contracts ORDER BY id')
            signed_v1 = [dict(zip([c[0] for c in signed.description], row)) for row in signed.fetchall()]
            # SQLite executescript commits any prior transaction, so start a new
            # explicit transaction in the script. Only the disposable DB is used.
            db.executescript("BEGIN;\n" + ddl.decode('utf-8'))
            self.assertTrue(db.in_transaction)
            self.assertEqual(PROBE['rows'](db), before_rows)
            signed = db.execute('SELECT id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc AS annual_salary_arc,minimum_cc AS minimum_arc,reference_cc AS reference_arc,maximum_cc AS maximum_arc,policy_version,signed_mandate_id,ai_demand_cc AS ai_demand_arc,signing_key,closed_tick,close_reason FROM player_signed_contracts ORDER BY id')
            self.assertEqual([dict(zip([c[0] for c in signed.description], row)) for row in signed.fetchall()], signed_v1)
            self.assertEqual(db.execute("SELECT id,request_hash,lines_json FROM economic_transactions ORDER BY id").fetchall(), historic)
            balances = lambda: db.execute("SELECT id,balance_cc,reserved_cc,available_cc FROM economic_available_balances ORDER BY id").fetchall()
            original_balances = balances()
            insert = """INSERT INTO economic_transactions
                (id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,
                 config_version,source_id,occurred_at,reversal_of,lines_json)
                VALUES(?,?,?,?,?,'system','fixture','cc-test-v1','cc-cutover-probe',2,?,?)"""
            def post(key, purpose, lines, reversal=None):
                payload = json.dumps(lines, separators=(',', ':'))
                db.execute(insert, (key, key, key, hashlib.sha256(payload.encode()).hexdigest(),
                                    purpose, reversal, payload))
                return payload

            # Physical SQL uses CC, but the persisted V1 wire contract is
            # deliberately unchanged. Reject unversioned new JSON keys.
            with self.assertRaises(sqlite3.IntegrityError):
                post('4'.zfill(36), 'CAPITAL_PURCHASE',
                     [{"accountId":"reserve","amountCc":-1},{"accountId":"club:IT-1","amountCc":1}])
            self.assertEqual(balances(), original_balances)
            txid = '5'.zfill(36)
            payload = post(txid, 'CAPITAL_PURCHASE',
                           [{"accountId":"reserve","amountArc":-1},{"accountId":"club:IT-1","amountArc":1}])
            self.assertEqual(db.execute("SELECT account_id,amount_cc FROM economic_entries WHERE transaction_id=? ORDER BY line_no", (txid,)).fetchall(),
                             [('reserve', -1), ('club:IT-1', 1)])
            self.assertEqual(db.execute("SELECT lines_json FROM economic_transactions WHERE id=?", (txid,)).fetchone(), (payload,))
            self.assertEqual(db.execute("SELECT SUM(balance_cc) FROM economic_balances").fetchone(), (0,))
            reverse_id = '6'.zfill(36)
            post(reverse_id, 'REVERSAL',
                 [{"accountId":"reserve","amountArc":1},{"accountId":"club:IT-1","amountArc":-1}], txid)
            self.assertEqual(balances(), original_balances)
            with self.assertRaises(sqlite3.IntegrityError):
                post('7'.zfill(36), 'REVERSAL',
                     [{"accountId":"reserve","amountArc":1},{"accountId":"club:IT-1","amountArc":-1}], txid)
            self.assertEqual(db.execute("SELECT annual_salary_cc,due_cc,outstanding_cc FROM payroll_claim_outstanding WHERE id='cc-claim'").fetchone(), (125, 62, 52))
            self.assertEqual(db.execute("SELECT id,request_hash,lines_json FROM economic_transactions WHERE id IN (?,?,?) ORDER BY id", tuple(row[0] for row in historic)).fetchall(), historic)
            PROBE['checked'](db)
            db.rollback()
            self.assertEqual(PROBE['schema'](db), before_schema)
            self.assertEqual(PROBE['rows'](db), before_rows)
        finally:
            db.close()

    def test_pinned_sql_after_inbox_0052_in_observed_dev_order(self):
        """DEV already applied 0052; prove 0051 on that disposable schema."""
        import hashlib
        import sqlite3

        migrations = Path(__file__).resolve().parents[1] / 'migrations'
        ddl = (migrations / '0051_conductor_credits_columns.sql').read_bytes()
        self.assertEqual(hashlib.sha256(ddl).hexdigest(),
                         '4b54a239bec40bcfec256663fdbcf31d68afe4b66aa086b5e6ee6edaf6ef0772')
        inbox = (migrations / '0052_inbox_messages.sql').read_text(encoding='utf-8')
        for with_payroll in (False, True):
            with self.subTest(with_payroll=with_payroll):
                db = PROBE['prepare_baseline']()
                try:
                    PROBE['seed_signed_and_ledger'](db)
                    if with_payroll:
                        PROBE['seed_payroll'](db)
                    # Reproduce the observed ordering without touching DEV.
                    db.executescript(inbox)
                    db.execute("""INSERT INTO inbox_messages
                        (id,recipient_account_id,sender_kind,kind,category,template_key,
                         payload_json,source_type,source_id,dedupe_key,created_at)
                        VALUES(?,'fixture','system','information','fixture','fixture',
                               '{}','fixture','fixture','fixture',1)""",
                               ('00000000-0000-4000-8000-000000000052',))
                    db.commit()
                    PROBE['checked'](db)
                    before_schema, before_rows = PROBE['schema'](db), PROBE['rows'](db)
                    before_columns = {name: PROBE['columns'](db, name)
                                      for _, name in PROBE['objects'](db)}
                    before_inbox = [row for row in before_schema if row[2] == 'inbox_messages']
                    self.assertEqual(len([row for row in before_inbox if row[3] is not None]), 3)
                    self.assertEqual(len(before_rows['inbox_messages']), 1)
                    self.assertEqual(db.execute('SELECT season_number,day FROM world_state WHERE id=1').fetchone(),
                                     (1, 28) if with_payroll else (0, 0))

                    # Apply the pinned DDL, not a regenerated candidate.
                    db.executescript("BEGIN;\n" + ddl.decode('utf-8'))
                    self.assertTrue(db.in_transaction)
                    self.assertEqual(PROBE['rows'](db), before_rows)
                    self.assertEqual([row for row in PROBE['schema'](db) if row[2] == 'inbox_messages'],
                                     before_inbox)
                    expected_columns = {name: tuple(PROBE['IDENTIFIERS'].get(col, col) for col in cols)
                                        for name, cols in before_columns.items()}
                    self.assertEqual({name: PROBE['columns'](db, name)
                                      for _, name in PROBE['objects'](db)}, expected_columns)
                    self.assertEqual(db.execute('SELECT annual_salary_cc FROM player_signed_contracts').fetchone(),
                                     (125,))
                    self.assertEqual(db.execute('SELECT market_value_cc FROM player_market_values').fetchone(),
                                     (123,))
                    self.assertEqual(db.execute('SELECT SUM(balance_cc) FROM economic_balances').fetchone(),
                                     (0,))
                    if with_payroll:
                        self.assertEqual(db.execute('SELECT annual_salary_cc,due_cc,outstanding_cc FROM payroll_claim_outstanding').fetchone(),
                                         (125, 62, 52))
                    else:
                        self.assertEqual(db.execute('SELECT COUNT(*) FROM payroll_claims').fetchone(), (0,))
                    PROBE['reject'](db, 'UPDATE player_signed_contracts SET annual_salary_cc=150')
                    PROBE['reject'](db, 'UPDATE economic_entries SET amount_cc=amount_cc+1')
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.execute("UPDATE inbox_messages SET recipient_account_id='missing-account'")
                    self.assertEqual(PROBE['rows'](db), before_rows)
                    PROBE['checked'](db)
                    db.rollback()
                    self.assertEqual(PROBE['schema'](db), before_schema)
                    self.assertEqual(PROBE['rows'](db), before_rows)
                    PROBE['checked'](db)
                finally:
                    db.close()
        print("CC_DEV_ORDER_REHEARSAL_PASS 0001-0050,0052,0051; synthetic Season 0 and paid-history fixtures; no remote certification")

    def test_runtime_sql_dependency_inventory(self):
        """Emit an exact source inventory; matches are not automatic edits."""
        import json
        import re
        root = Path(__file__).resolve().parents[2]
        names = PROBE['IDENTIFIERS']
        pattern = re.compile(r'(?<![A-Za-z0-9_])(?:' + '|'.join(map(re.escape, sorted(names))) + r')(?![A-Za-z0-9_])')
        inventory = {}
        # Read only checked-in source-shaped trees; avoid migrations, candidate
        # DDL, dependency directories, and generated HTML. A matching line can
        # be SQL, an API alias, a fixture or a historical literal: review each.
        for directory in ('backend/src', 'backend/tools', 'backend/tests', 'tools'):
            for source in sorted((root / directory).rglob('*')):
                if not source.is_file() or source.suffix not in ('.ts', '.mts', '.js', '.mjs', '.cjs', '.py'):
                    continue
                if any(part in ('node_modules', '__pycache__', '.git') for part in source.parts):
                    continue
                if source.name in ('rehearse-cc-schema.py', 'test_cc_schema_rehearsal_migration.py'):
                    continue
                hits = {}
                for line_no, line in enumerate(source.read_text(encoding='utf-8').splitlines(), 1):
                    for name in set(pattern.findall(line)):
                        hits.setdefault(name, []).append(line_no)
                if hits:
                    inventory[source.relative_to(root).as_posix()] = hits
        # Old physical columns must not survive in the canonical ledger/Genesis SQL.
        for path in ('backend/src/economic-ledger.ts', 'backend/src/economic-genesis.ts',
                     'backend/src/payroll-affordability.ts', 'backend/src/payroll-settlement-command.ts',
                     'backend/src/reward-settlement-command.ts', 'backend/src/admin-inspection.ts'):
            self.assertNotIn(path, inventory)
        # The frozen signed digest still has its original V1 field names.
        self.assertIn('backend/src/opening-world-operator.ts', inventory)
        for path, hits in sorted(inventory.items()):
            print("CC_SQL_DEPENDENCIES " + json.dumps({"path": path, "identifiers": hits}, sort_keys=True))
        print("CC_SQL_DEPENDENCY_META " + json.dumps({"files": len(inventory), "scope": "backend runtime/tools/tests and root tools; unclassified lexical matches, not a completeness or migration certificate"}, sort_keys=True))


class ContractClockStorageMigrationTest(unittest.TestCase):
    """T02-A: full existing schema, synthetic scale and paid-history preservation."""
    M = Path(__file__).resolve().parents[1] / 'migrations'
    DDL = M / '0059_player_contract_clock_storage.sql'

    def apply_before_clock(self, db, after=0):
        for path in sorted(self.M.glob('*.sql')):
            if after < int(path.name[:4]) < 59:
                db.executescript(path.read_text(encoding='utf-8'))

    def snapshot(self, db):
        from collections import Counter
        # Compare multisets of explicit original columns, including tables
        # declared WITHOUT ROWID. Do not rely on physical row order.
        tables = [r[0] for r in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
        return {name: ([r[1] for r in db.execute('PRAGMA table_info("' + name + '")')], Counter(db.execute('SELECT * FROM "' + name + '"')))
                for name in tables}

    def assert_preserved(self, db, before):
        from collections import Counter
        for name, (cols, rows) in before.items():
            quoted = ','.join('"' + c + '"' for c in cols)
            self.assertEqual(Counter(db.execute('SELECT ' + quoted + ' FROM "' + name + '"')), rows, name)
        self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assertEqual(db.execute('PRAGMA integrity_check').fetchall(), [('ok',)])

    def test_opening_scale_and_inert_guards(self):
        import json
        import sqlite3
        import uuid
        with sqlite3.connect(':memory:') as db:
            db.execute('PRAGMA foreign_keys=ON')
            self.apply_before_clock(db)
            gen = db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
            clubs = [f'{country}-{n}' for country in ('IT','ENG','ES','DE','FR','PT','NL','BR') for n in range(1,33)]
            for index, club in enumerate(clubs):
                draft = str(uuid.UUID(int=index+1))
                db.execute("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',25,'fixture','committed',1,2,1)", (draft,gen))
                for player in range(index*25+1,index*25+26):
                    payload = json.dumps(dict(id=player, age=22, retirement_age=40, career_status='active'))
                    db.execute('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)', (player,draft,gen,payload))
                    duration = 1+player%3
                    db.execute("""INSERT INTO player_signed_contracts
                    (player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
                    VALUES(?,?,?,1,0,?,?,125,40,100,200,'contract-draft-v1',125,?)""",
                    (player,gen,club,duration,duration*56,'fixture-'+str(player)))
            before = self.snapshot(db)
            definitions = db.execute("SELECT type,name,sql FROM sqlite_schema WHERE type IN ('trigger','index','view') AND sql IS NOT NULL ORDER BY name").fetchall()
            db.commit()
            db.executescript(self.DDL.read_text(encoding='utf-8'))
            self.assert_preserved(db,before)
            for typ,name,sql in definitions:
                self.assertEqual(db.execute('SELECT sql FROM sqlite_schema WHERE type=? AND name=?',(typ,name)).fetchone(),(sql,))
            self.assertEqual(db.execute('SELECT COUNT(*),COUNT(DISTINCT player_id),SUM(annual_salary_cc) FROM player_signed_contracts').fetchone(),(6400,6400,800000))
            self.assertEqual(db.execute('SELECT COUNT(*),MIN(n),MAX(n) FROM (SELECT COUNT(*) AS n FROM player_signed_contracts WHERE start_tick=0 AND closed_tick IS NULL GROUP BY club_key)').fetchone(),(256,25,25))
            self.assertEqual(db.execute('SELECT COUNT(*) FROM player_signed_contracts WHERE clock_signed_order=0 AND clock_start_order=0 AND clock_end_kind IS NULL AND clock_end_tick IS NULL AND clock_end_order IS NULL AND clock_end_event_order IS NULL').fetchone(),(6400,))
            for statement,args in [
                ("INSERT INTO player_contract_clock_epochs VALUES(?,0,0,?,1,'contract-clock-v2')",(gen,'a'*64)),
                ("INSERT INTO player_contract_clock_operations VALUES(?,1,'op',?,0,0,1,'renewal','{}',?)",(gen,'a'*64,'b'*64)),
                ("INSERT INTO player_contract_day_cutoffs VALUES(?,0,0,1,1,'contract-clock-v2')",(gen,)),
                ("UPDATE player_signed_contracts SET clock_start_order=1,clock_signed_order=1 WHERE player_id=1",()),
                ("UPDATE player_signed_contracts SET clock_end_tick=1,clock_end_order=1,clock_end_event_order=1,clock_end_kind='transfer' WHERE player_id=1",()),
                ("UPDATE player_signed_contracts SET annual_salary_cc=150 WHERE player_id=1",()),
                ("DELETE FROM player_signed_contracts WHERE player_id=1",()),
            ]:
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute(statement,args)
            self.assert_preserved(db,before)
            # Ordinary legacy closure remains allowed; all new fields remain inert.
            db.execute("UPDATE player_signed_contracts SET closed_tick=1,close_reason='release' WHERE player_id=1")
            self.assertEqual(db.execute('SELECT closed_tick,close_reason,clock_end_kind FROM player_signed_contracts WHERE player_id=1').fetchone(),(1,'release',None))
            print('PC_F1_T02_A opening-scale SQL fixture: 6400/6400 signed terms, 256 clubs x 25, unchanged historical columns; HOLD guards verified')

    def test_existing_paid_history_preserved(self):
        db = PROBE['prepare_baseline']()
        try:
            PROBE['seed_signed_and_ledger'](db)
            PROBE['seed_payroll'](db)
            self.apply_before_clock(db,after=50)
            before=self.snapshot(db)
            db.commit()
            db.executescript(self.DDL.read_text(encoding='utf-8'))
            self.assert_preserved(db,before)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM payroll_payment_receipts").fetchone(),(1,))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM payroll_claims").fetchone(),(1,))
            print('PC_F1_T02_A paid-history SQL fixture: original claims, payments, ledger and foreign keys preserved')
        finally:
            db.close()

    def test_approved_integration_storage_is_inert(self):
        """I4: additive 0062 only; preserve real parent schema and paid history."""
        import hashlib
        import sqlite3

        ddl = (self.M / '0062_player_contract_integration_storage.sql').read_bytes()
        self.assertEqual(hashlib.sha256(ddl).hexdigest(),
                         '38d331d61f4a926363ad650be35ef4aff1a888efb57f98fa7563cd0e6c4effdf')
        new_tables = (
            'player_contract_clock_renewal_overrides', 'pc_clock_fact_completions',
            'pc_clock_fact_obligations', 'payroll_canonical_proofs',
            'pc_payroll_seal_obligations',
        )
        for recursive in (0, 1):
            with self.subTest(recursive_triggers=recursive):
                db = PROBE['prepare_baseline']()
                try:
                    PROBE['seed_signed_and_ledger'](db)
                    PROBE['seed_payroll'](db)
                    # Use all available predecessors, including 0058/0060/0061
                    # when the corresponding independent progression PRs land.
                    self.apply_before_clock(db, after=50)
                    for path in sorted(self.M.glob('*.sql')):
                        if 59 <= int(path.name[:4]) < 62:
                            db.executescript(path.read_text(encoding='utf-8'))
                    db.commit()
                    db.execute(f'PRAGMA recursive_triggers={recursive}')
                    self.assertEqual(db.execute('PRAGMA foreign_keys').fetchone(), (1,))
                    before = self.snapshot(db)
                    definitions = db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name").fetchall()
                    gen = db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                    contract = db.execute('SELECT id FROM player_signed_contracts WHERE player_id=193').fetchone()[0]
                    h = 'a' * 64
                    # Verify transactional rollback without installing any writers.
                    db.executescript("BEGIN;\n" + ddl.decode('utf-8'))
                    self.assertTrue(db.in_transaction)
                    self.assert_preserved(db, before)
                    db.rollback()
                    self.assertEqual(db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name").fetchall(), definitions)
                    db.executescript(ddl.decode('utf-8'))
                    self.assert_preserved(db, before)
                    after = db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name").fetchall()
                    self.assertTrue(set(definitions) <= set(after))
                    self.assertEqual(set(self.snapshot(db)) - set(before), set(new_tables))
                    for table in new_tables:
                        self.assertEqual(db.execute('SELECT COUNT(*) FROM ' + table).fetchone(), (0,))
                        for action in ('insert', 'update', 'delete'):
                            name = table + '_storage_hold_' + action
                            trigger = db.execute("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?", (name,)).fetchone()
                            self.assertIsNotNone(trigger, name)
                            self.assertIn("RAISE(ABORT,'contract integration storage HOLD')", trigger[0])
                    for sql, args in (
                        ("INSERT INTO player_contract_clock_renewal_overrides VALUES(?,?,?,?,?,?)", (contract, gen, 1, 1, 1, 'release')),
                        ("INSERT INTO pc_clock_fact_completions VALUES(?,?)", (gen, 1)),
                        ("INSERT INTO pc_clock_fact_obligations VALUES(?,?)", (gen, 1)),
                        ("INSERT INTO payroll_canonical_proofs(run_id,proof_json,proof_digest) VALUES(?,?,?)",
                         ('cc-payroll', '{"schema":"payroll-proof-v2","run":{"id":"cc-payroll"}}', h)),
                        ("INSERT INTO pc_payroll_seal_obligations(run_id) VALUES(?)", ('cc-payroll',)),
                    ):
                        with self.assertRaisesRegex(sqlite3.IntegrityError, 'contract integration storage HOLD'):
                            db.execute(sql, args)
                        with self.assertRaisesRegex(sqlite3.IntegrityError, 'contract integration storage HOLD'):
                            db.execute(sql.replace('INSERT INTO', 'INSERT OR REPLACE INTO', 1), args)
                    with self.assertRaisesRegex(sqlite3.IntegrityError, 'contract clock HOLD'):
                        db.execute("INSERT INTO player_contract_clock_epochs VALUES(?,56,1,?,1,'contract-clock-v2')", (gen, h))
                    for table in ('pc_clock_fact_obligations', 'payroll_canonical_proofs', 'pc_payroll_seal_obligations'):
                        definition = db.execute("SELECT sql FROM sqlite_schema WHERE type='table' AND name=?", (table,)).fetchone()[0]
                        self.assertIn('DEFERRABLE INITIALLY DEFERRED', definition)
                    proof_fk = db.execute('PRAGMA foreign_key_list(payroll_canonical_proofs)').fetchall()
                    self.assertEqual({(row[3], row[4]) for row in proof_fk if row[2] == 'payroll_run_milestones'},
                                     {('run_id', 'run_id'), ('completion_kind', 'kind')})
                    self.assertEqual([row[2] for row in db.execute('PRAGMA index_info(player_contract_clock_club_candidates)')],
                                     ['world_generation', 'club_key', 'start_tick', 'scheduled_end_tick'])
                    self.assertEqual(db.execute("SELECT annual_salary_cc,due_cc,outstanding_cc FROM payroll_claim_outstanding WHERE id='cc-claim'").fetchone(),
                                     (125, 62, 52))
                    self.assert_preserved(db, before)
                    for table in new_tables:
                        self.assertEqual(db.execute('SELECT COUNT(*) FROM ' + table).fetchone(), (0,))
                finally:
                    db.close()
        print('PC_F1_I4 inert storage: original history, schema, rollback, HOLD guards and deferred FK declarations preserved')

    def test_approved_daily_training_snapshot_storage_is_inert(self):
        """R3 V2: exact reviewed inert DDL; no admission or operational writer."""
        import hashlib
        import sqlite3

        ddl = (self.M / '0065_daily_training_snapshot_storage.sql').read_bytes()
        self.assertEqual(hashlib.sha256(ddl).hexdigest(),
                         'd5f7168d4fd5aa5b86ce568607b7b126d3b7ec0b2169f77b359003fefa289b9f')
        table = 'pc_daily_training_snapshot_pins'
        triggers = {
            table + '_hold_insert': 'daily training snapshot HOLD',
            table + '_no_update': 'immutable daily training snapshot',
            table + '_no_delete': 'immutable daily training snapshot',
        }
        def definitions(db):
            return set(db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL"))
        for recursive in (0, 1):
            with self.subTest(recursive_triggers=recursive):
                db = PROBE['prepare_baseline']()
                try:
                    PROBE['seed_signed_and_ledger'](db)
                    PROBE['seed_payroll'](db)
                    self.apply_before_clock(db, after=50)
                    for path in sorted(self.M.glob('*.sql')):
                        if 59 <= int(path.name[:4]) < 65:
                            db.executescript(path.read_text(encoding='utf-8'))
                    db.commit()
                    db.execute(f'PRAGMA recursive_triggers={recursive}')
                    self.assertEqual(db.execute('PRAGMA foreign_keys').fetchone(), (1,))
                    before = self.snapshot(db)
                    original = definitions(db)
                    gen = db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                    db.executescript("BEGIN;\n" + ddl.decode('utf-8'))
                    self.assertTrue(db.in_transaction)
                    self.assert_preserved(db, before)
                    db.rollback()
                    self.assertEqual(definitions(db), original)
                    db.executescript(ddl.decode('utf-8'))
                    self.assert_preserved(db, before)
                    after = definitions(db)
                    self.assertTrue(original <= after)
                    self.assertEqual({(kind, name) for kind, name, _ in after - original},
                                     {('table', table)} | {('trigger', name) for name in triggers})
                    self.assertEqual(set(self.snapshot(db)) - set(before), {table})
                    self.assertEqual([row[1] for row in db.execute('PRAGMA table_info(' + table + ')')],
                                     ['event_id', 'generation', 'destination_tick', 'source_revision',
                                      'operation_watermark', 'training_revisions_json', 'policy_version'])
                    self.assertEqual({(row[2], row[3], row[4], row[6]) for row in db.execute('PRAGMA foreign_key_list(' + table + ')')},
                                     {('progression_daily_events', 'event_id', 'event_id', 'RESTRICT'),
                                      ('player_contract_clock_epochs', 'generation', 'generation', 'RESTRICT')})
                    for name, message in triggers.items():
                        definition = db.execute("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?", (name,)).fetchone()
                        self.assertIsNotNone(definition)
                        self.assertIn("RAISE(ABORT,'" + message + "')", definition[0])
                    for modifier in ('', ' OR ABORT', ' OR FAIL', ' OR IGNORE', ' OR REPLACE', ' OR ROLLBACK'):
                        with self.assertRaisesRegex(sqlite3.IntegrityError, 'daily training snapshot HOLD'):
                            db.execute('INSERT' + modifier + ' INTO ' + table + ' VALUES(?,?,?,?,?,?,?)',
                                       ('fixture', gen, 0, 0, 0, '{}', 'daily-training-snapshot-v2'))
                        self.assertEqual(db.execute('SELECT COUNT(*) FROM ' + table).fetchone(), (0,))
                    self.assertEqual(db.execute("SELECT annual_salary_cc,due_cc,outstanding_cc FROM payroll_claim_outstanding WHERE id='cc-claim'").fetchone(),
                                     (125, 62, 52))
                    self.assert_preserved(db, before)
                    self.assertEqual(definitions(db), after)
                finally:
                    db.close()
        print('PC_F1_R3 inert snapshot storage: exact DDL, rollback, HOLD and historical preservation verified')

    def test_approved_receipt_pair_forward_preserves_paid_history(self):
        """Actual forward migration on the full pre-0068 chain; no activation."""
        import sqlite3
        ddl = (self.M / '0068_contract_receipt_pair_storage.sql').read_text(encoding='utf-8')
        parent = 'player_contract_clock_operations'
        def definitions(db):
            return set(db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL"))
        for recursive in (0, 1):
            with self.subTest(recursive_triggers=recursive):
                db = PROBE['prepare_baseline']()
                try:
                    PROBE['seed_signed_and_ledger'](db)
                    PROBE['seed_payroll'](db)
                    for path in sorted(self.M.glob('*.sql')):
                        if 50 < int(path.name[:4]) < 68:
                            db.executescript(path.read_text(encoding='utf-8'))
                    db.commit()
                    db.execute(f'PRAGMA recursive_triggers={recursive}')
                    self.assertEqual(db.execute('PRAGMA foreign_keys').fetchone(), (1,))
                    original = definitions(db)
                    before = self.snapshot(db)
                    original_fks = set(db.execute('PRAGMA foreign_key_list(' + parent + ')'))
                    gen = db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                    self.assertEqual({row[2] for row in original_fks}, {'player_contract_clock_epochs'})
                    # A populated ordered epoch rejects the forward change atomically.
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.executescript("BEGIN;\nDROP TRIGGER player_contract_clock_epochs_hold_insert;\n"
                                         "INSERT INTO player_contract_clock_epochs "
                                         "SELECT generation,0,1,'" + 'a'*64 + "',1,'contract-clock-v2' FROM world_state WHERE id=1;\n" + ddl)
                    db.rollback()
                    self.assertEqual(definitions(db), original)
                    self.assert_preserved(db, before)
                    # Successful DDL remains rollbackable; committed schema differs
                    # only in the receipt parent definition, not in other objects.
                    db.executescript('BEGIN;\n' + ddl)
                    self.assert_preserved(db, before)
                    db.rollback()
                    self.assertEqual(definitions(db), original)
                    db.executescript('BEGIN;\n' + ddl + '\nCOMMIT;')
                    self.assert_preserved(db, before)
                    after = definitions(db)
                    self.assertEqual({row for row in after if row[1] != parent},
                                     {row for row in original if row[1] != parent})
                    fks = {(row[2], row[3], row[4], row[6]) for row in db.execute('PRAGMA foreign_key_list(' + parent + ')')}
                    self.assertEqual(fks, {('player_contract_clock_epochs','generation','generation','RESTRICT'),
                                           ('pc_clock_fact_obligations','generation','generation','NO ACTION'),
                                           ('pc_clock_fact_obligations','operation_order','operation_order','NO ACTION')})
                    definition = db.execute("SELECT sql FROM sqlite_schema WHERE name=?", (parent,)).fetchone()[0]
                    self.assertIn('DEFERRABLE INITIALLY DEFERRED', definition)
                    for modifier in ('', ' OR ABORT', ' OR FAIL', ' OR IGNORE', ' OR REPLACE', ' OR ROLLBACK'):
                        with self.assertRaisesRegex(sqlite3.IntegrityError, 'contract clock HOLD'):
                            db.execute('INSERT' + modifier + ' INTO ' + parent + " VALUES(?,1,'op',?,0,1,1,'renewal','{}',?)",
                                       (gen, 'a'*64, 'b'*64))
                    db.rollback()
                    self.assertEqual(db.execute("SELECT annual_salary_cc,due_cc,outstanding_cc FROM payroll_claim_outstanding WHERE id='cc-claim'").fetchone(),
                                     (125, 62, 52))
                    self.assert_preserved(db, before)
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.executescript('BEGIN;\n' + ddl)
                    db.rollback()
                    self.assertEqual(definitions(db), after)
                    self.assert_preserved(db, before)
                finally:
                    db.close()
        print('PC_F1_R2 reciprocal receipt FK: exact forward chain, paid-history preservation, rollback and HOLD verified')

    def test_approved_renewal_cancel_enum_preserves_paid_history(self):
        """Actual 0069 chain; preserve every historical row and all HOLDs."""
        import hashlib
        import sqlite3
        ddl_bytes = (self.M / '0069_contract_renewal_cancel_storage.sql').read_bytes()
        self.assertEqual(len(ddl_bytes), 5535)
        self.assertEqual(hashlib.sha1(b'blob ' + str(len(ddl_bytes)).encode() + b'\0' + ddl_bytes).hexdigest(),
                         'e640cb39b9e88642518345dd0615e71445dba0ba')
        ddl = ddl_bytes.decode('utf-8')
        parent = 'player_contract_clock_operations'
        def definitions(db):
            return set(db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL"))
        for recursive in (0, 1):
            with self.subTest(recursive_triggers=recursive):
                db = PROBE['prepare_baseline']()
                try:
                    PROBE['seed_signed_and_ledger'](db)
                    PROBE['seed_payroll'](db)
                    for path in sorted(self.M.glob('*.sql')):
                        if 50 < int(path.name[:4]) < 69:
                            db.executescript(path.read_text(encoding='utf-8'))
                    db.commit()
                    db.execute(f'PRAGMA recursive_triggers={recursive}')
                    before = self.snapshot(db)
                    original = definitions(db)
                    old = db.execute("SELECT sql FROM sqlite_schema WHERE name=?", (parent,)).fetchone()[0]
                    self.assertNotIn("'renewal_cancel'", old)
                    fks = set(db.execute('PRAGMA foreign_key_list(' + parent + ')'))
                    indexes = set(db.execute('PRAGMA index_list(' + parent + ')'))
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.executescript("BEGIN;\nDROP TRIGGER player_contract_clock_epochs_hold_insert;\n"
                                         "INSERT INTO player_contract_clock_epochs "
                                         "SELECT generation,0,1,'" + 'a'*64 + "',1,'contract-clock-v2' FROM world_state WHERE id=1;\n" + ddl)
                    db.rollback()
                    self.assertEqual(definitions(db), original)
                    self.assert_preserved(db, before)
                    db.executescript('BEGIN;\n' + ddl)
                    self.assert_preserved(db, before)
                    db.rollback()
                    self.assertEqual(definitions(db), original)
                    db.executescript('BEGIN;\n' + ddl + '\nCOMMIT;')
                    after = definitions(db)
                    self.assertEqual({row for row in after if row[1] != parent},
                                     {row for row in original if row[1] != parent})
                    self.assertEqual(db.execute("SELECT sql FROM sqlite_schema WHERE name=?", (parent,)).fetchone()[0],
                                     old.replace("'renewal','transfer'", "'renewal','renewal_cancel','transfer'"))
                    self.assertEqual(set(db.execute('PRAGMA foreign_key_list(' + parent + ')')), fks)
                    self.assertEqual(set(db.execute('PRAGMA index_list(' + parent + ')')), indexes)
                    gen = db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                    for modifier in ('', ' OR ABORT', ' OR FAIL', ' OR IGNORE', ' OR REPLACE', ' OR ROLLBACK'):
                        with self.assertRaisesRegex(sqlite3.IntegrityError, 'contract clock HOLD'):
                            db.execute('INSERT' + modifier + ' INTO ' + parent + " VALUES(?,1,'cancel',?,0,1,1,'renewal_cancel','{}',?)",
                                       (gen, 'a'*64, 'b'*64))
                    db.rollback()
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.executescript('BEGIN;\n' + ddl)
                    db.rollback()
                    self.assertEqual(definitions(db), after)
                    self.assertEqual(db.execute("SELECT annual_salary_cc,due_cc,outstanding_cc FROM payroll_claim_outstanding WHERE id='cc-claim'").fetchone(),
                                     (125, 62, 52))
                    self.assert_preserved(db, before)
                finally:
                    db.close()
        print('PC_F1_R2 cancellation enum: exact forward chain, paid-history preservation, rollback and HOLD verified')
