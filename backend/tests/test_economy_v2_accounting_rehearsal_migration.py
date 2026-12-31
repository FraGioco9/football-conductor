"""Whole-CC migration draft against an isolated copy of the game schema."""
from pathlib import Path
import runpy
import sqlite3
import unittest

BACKEND = Path(__file__).resolve().parents[1]
PROBE = runpy.run_path(str(BACKEND / 'tools' / 'rehearse-cc-schema.py'))
DRAFT = (BACKEND / 'tools' / 'economy-v2-accounting-draft.sql').read_text(encoding='utf-8')
HISTORY = (
    'economic_transactions', 'economic_entries', 'economic_holds', 'economic_hold_releases',
    'payroll_runs', 'payroll_claims', 'payroll_allocations', 'payroll_run_milestones',
    'payroll_payment_receipts',
)


class EconomyV2AccountingRehearsalTest(unittest.TestCase):
    def database(self, with_payroll=False):
        db = PROBE['prepare_baseline']()
        self.addCleanup(db.close)
        PROBE['seed_signed_and_ledger'](db)
        if with_payroll:
            PROBE['seed_payroll'](db)
        for migration in sorted((BACKEND / 'migrations').glob('*.sql')):
            if int(migration.name[:4]) > PROBE['BASELINE']:
                db.executescript(migration.read_text(encoding='utf-8'))
        return db

    @staticmethod
    def add_provisional_contracts(db, amounts):
        generation = db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
        for player, amount in enumerate(amounts, 194):
            db.execute("""
                INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at)
                SELECT ?,batch_id,world_generation,entry_season,json_set(payload_json,'$.id',?),created_at
                FROM generated_players WHERE id=193
            """, (player, player))
            db.execute("""
                INSERT INTO player_signed_contracts
                    (player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,
                     annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
                VALUES(?,?,'IT-1',1,0,1,56,?,?,?,?,'C1-genesis-provisional',?,?)
            """, (player, generation, amount, amount, amount, amount, amount, f'provisional-{player}'))
        db.commit()

    @staticmethod
    def migrate(db):
        try:
            db.executescript('BEGIN;\n' + DRAFT + '\nCOMMIT;')
        except sqlite3.Error:
            db.rollback()
            raise

    def test_rounds_open_provisional_terms_once_and_preserves_ledger_evidence(self):
        db = self.database()
        # One half-up boundary in every band, plus the point just below 25,000 CC.
        pairs = (
            (20_875, 21_000), (24_999, 25_000), (25_250, 25_500), (50_500, 51_000),
            (101_250, 102_500), (252_500, 255_000), (505_000, 510_000), (1_025_000, 1_050_000),
            (5_050_000, 5_100_000), (10_125_000, 10_250_000), (25_250_000, 25_500_000),
            (50_500_000, 51_000_000), (1_005_000_000, 1_010_000_000),
        )
        self.add_provisional_contracts(db, [amount for amount, _ in pairs] + [20_875])
        last = 194 + len(pairs)
        db.execute("UPDATE player_signed_contracts SET closed_tick=0,close_reason='release' WHERE player_id=?", (last,))
        db.commit()
        before = self.history(db)
        trigger_sql = self.contract_trigger(db)
        revision = db.execute('SELECT revision FROM world_state').fetchone()[0]

        self.migrate(db)

        self.assertEqual(self.history(db), before)
        self.assertEqual(self.contract_trigger(db), trigger_sql)
        self.assertEqual(db.execute('SELECT revision FROM world_state').fetchone()[0], revision + 1)
        self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assertEqual(db.execute('PRAGMA integrity_check').fetchall(), [('ok',)])
        self.assertEqual(db.execute("""
            SELECT annual_salary_cc,minimum_cc,reference_cc,maximum_cc,ai_demand_cc
            FROM player_legacy_contracts_whole_cc ORDER BY player_id
        """).fetchall(), [(125000, 40000, 100000, 200000, 125000)]
                         + [(rounded,) * 5 for _, rounded in pairs] + [(20875,) * 5])
        self.assertEqual(db.execute("""
            SELECT annual_salary_cc FROM player_signed_contracts WHERE player_id=193
        """).fetchone(), (125,))
        self.assertEqual(db.execute("""
            SELECT balance_cc,reserved_cc,available_cc FROM economic_legacy_balances_whole_cc WHERE id='club:IT-1'
        """).fetchone(), (20000, 3000, 17000))
        self.assertEqual(db.execute("""
            SELECT amount_cc,remaining_cc FROM economic_legacy_holds_whole_cc WHERE id='hold'
        """).fetchone(), (5000, 3000))
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'immutable contract history'):
            db.execute('UPDATE player_signed_contracts SET reference_cc=reference_cc+1 WHERE player_id=194')

    def test_projects_existing_payroll_without_rewriting_receipts_or_arrears(self):
        db = self.database(with_payroll=True)
        before = self.history(db)
        self.migrate(db)
        self.assertEqual(self.history(db), before)
        self.assertEqual(db.execute("""
            SELECT annual_salary_cc,due_cc,outstanding_cc FROM payroll_legacy_claims_whole_cc WHERE id='cc-claim'
        """).fetchone(), (125000, 62000, 52000))

    def test_rejects_repricing_when_the_world_is_already_preparing(self):
        db = self.database()
        self.add_provisional_contracts(db, [20_875])
        db.execute("UPDATE world_state SET season_number=1,phase='preparing'")
        db.commit()
        before = list(db.iterdump())
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'must_be_true'):
            self.migrate(db)
        self.assertEqual(list(db.iterdump()), before)

    @staticmethod
    def history(db):
        return {name: sorted(db.execute(f'SELECT * FROM {name}').fetchall(), key=repr) for name in HISTORY}

    @staticmethod
    def contract_trigger(db):
        return db.execute(
            "SELECT sql FROM sqlite_schema WHERE name='player_signed_contracts_close_only'"
        ).fetchone()[0]
