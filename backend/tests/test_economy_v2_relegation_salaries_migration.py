"""Checks the seasonal salary view and both payroll guards in isolated SQLite."""
import json
from pathlib import Path
import runpy
import sqlite3
import unittest

BACKEND = Path(__file__).resolve().parents[1]
MIGRATIONS = BACKEND / 'migrations'
MIGRATION = MIGRATIONS / '0081_economy_v2_relegation_salaries.sql'
PROBE = runpy.run_path(str(BACKEND / 'tools' / 'rehearse-cc-schema.py'))
GEN = '00000000-0000-4000-8000-000000000001'


class RelegationSalariesTest(unittest.TestCase):
    def test_upgrade_preserves_signed_terms_ledger_and_paid_receipts(self):
        db = PROBE['prepare_baseline']()
        self.addCleanup(db.close)
        PROBE['seed_signed_and_ledger'](db)
        PROBE['seed_payroll'](db)
        for migration in sorted(MIGRATIONS.glob('*.sql')):
            if PROBE['BASELINE'] < int(migration.name[:4]) < 81:
                db.executescript(migration.read_text())
        tables = (
            'world_state', 'player_signed_contracts', 'economic_transactions', 'economic_entries',
            'economic_holds', 'economic_hold_releases', 'economic_available_balances',
            'payroll_runs', 'payroll_claims', 'payroll_allocations', 'payroll_run_milestones',
            'payroll_payment_receipts',
        )
        before = {name: db.execute('SELECT * FROM ' + name).fetchall() for name in tables}
        db.executescript(MIGRATION.read_text())
        self.assertEqual({name: db.execute('SELECT * FROM ' + name).fetchall() for name in tables}, before)
        PROBE['checked'](db)

    def test_relegation_membership_and_payroll_guards(self):
        # Synthetic sporting authority. The game approval writer is covered separately.
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.executescript("""
            CREATE TABLE world_state(id,generation,season_number,day,revision,phase);
            CREATE TABLE seasons(season_number INTEGER PRIMARY KEY,generation,snapshot_json);
            CREATE TABLE season_membership_approvals(generation,target_season,snapshot_hash);
            CREATE TABLE season_membership_approval_proofs(generation,target_season);
            CREATE TABLE season_admin_events(season_number,event_id,status,receipt_hash);
            CREATE TABLE player_signed_contracts(
                id INTEGER PRIMARY KEY,world_generation,club_key,start_tick,scheduled_end_tick,
                closed_tick,annual_salary_cc,policy_version
            );
            CREATE TABLE payroll_runs(id,generation,season,day,club_key,world_revision);
            CREATE TABLE payroll_claims(id,run_id,contract_id,recipient_id,from_tick,to_tick,annual_salary_cc,due_cc);
            CREATE TABLE payroll_run_milestones(run_id,kind);
            CREATE TABLE payroll_allocations(run_id,claim_id);
            CREATE VIEW payroll_claim_outstanding AS
                SELECT id,run_id,due_cc AS outstanding_cc FROM payroll_claims;
            CREATE VIEW player_contract_promotion_boundaries AS
                SELECT 4 AS contract_id,40000 AS annual_salary_cc,2 AS effective_season;
            CREATE VIEW player_contract_promotion_salary AS SELECT * FROM player_contract_promotion_boundaries;
            CREATE TRIGGER payroll_claim_insert_guard BEFORE INSERT ON payroll_claims BEGIN SELECT 1; END;
            CREATE TRIGGER payroll_seal_insert_guard BEFORE INSERT ON payroll_run_milestones BEGIN SELECT 1; END;
        """)
        db.executescript(MIGRATION.read_text())
        fixtures = (
            (1, ['IT-1', 'IT-2'], ['IT-3', 'IT-4']),
            (2, ['IT-3', 'IT-4'], ['IT-1', 'IT-2']),
            (3, ['IT-1', 'IT-3', 'IT-4'], ['IT-2']),
        )
        for season, first, second in fixtures:
            snapshot = {'bindings': [
                {'competitionId': 'IT-1', 'clubIds': first},
                {'competitionId': 'IT-2', 'clubIds': second},
                {'competitionId': 'int-1', 'clubIds': fixtures[0][1]},
            ]}
            db.execute('INSERT INTO seasons VALUES(?,?,?)', (season, GEN, json.dumps(snapshot)))
        db.executemany('INSERT INTO player_signed_contracts VALUES(?,?,?,0,168,NULL,?,?)', [
            (1, GEN, 'IT-1', 17_755, 'contract-economy-v2-v1'),
            (2, GEN, 'IT-2', 17_755, 'contract-economy-v2-v1'),
            (3, GEN, 'IT-3', 17_755, 'contract-economy-v2-v1'),
            (4, GEN, 'IT-4', 21_000, 'contract-whole-cc-v1'),
        ])
        db.execute('INSERT INTO world_state VALUES(1,?,2,28,5,\'active\')', (GEN,))

        def effective_rates():
            return db.execute("""
                SELECT c.id, COALESCE(a.annual_salary_cc,c.annual_salary_cc)
                FROM player_signed_contracts c LEFT JOIN player_contract_promotion_salary a ON a.contract_id=c.id
                ORDER BY c.id
            """).fetchall()

        self.assertEqual(effective_rates(), [(1, 12_429), (2, 12_429), (3, 17_755), (4, 40_000)])
        db.execute("INSERT INTO payroll_runs VALUES('s2',?,2,28,'IT-1',5)", (GEN,))
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'invalid payroll claim'):
            db.execute("INSERT INTO payroll_claims VALUES('claim','s2',1,'reserve',56,84,17755,8877)")
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'incomplete payroll allocation'):
            db.execute("INSERT INTO payroll_run_milestones VALUES('s2','sealed')")
        db.execute("INSERT INTO payroll_claims VALUES('claim','s2',1,'reserve',56,84,12429,6214)")
        db.execute("INSERT INTO payroll_allocations VALUES('s2','claim')")
        db.execute("INSERT INTO payroll_run_milestones VALUES('s2','sealed')")

        db.execute('UPDATE world_state SET season_number=3,revision=6')
        self.assertEqual(effective_rates(), [(1, 17_755), (2, 17_755), (3, 17_755), (4, 40_000)])
        db.execute("INSERT INTO season_membership_approvals VALUES(?,3,'approved')", (GEN,))
        db.execute('INSERT INTO season_membership_approval_proofs VALUES(?,3)', (GEN,))
        db.execute("INSERT INTO season_admin_events VALUES(2,'season:next-prepare','completed','approved')")
        self.assertEqual(effective_rates(), [(1, 17_755), (2, 12_429), (3, 17_755), (4, 40_000)])
        self.assertEqual(db.execute("SELECT annual_salary_cc,due_cc FROM payroll_claims").fetchall(), [(12_429, 6_214)])
        self.assertEqual(db.execute("SELECT annual_salary_cc FROM player_signed_contracts WHERE id=2").fetchone(), (17_755,))
