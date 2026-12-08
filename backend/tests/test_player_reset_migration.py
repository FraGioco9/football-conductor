"""Population reset migration: isolated SQLite integrity checks."""
import sqlite3
import unittest
from pathlib import Path

class PlayerResetMigrationTest(unittest.TestCase):
    def test_permit_and_atomic_rollback(self):
        db=sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.execute('PRAGMA foreign_keys=ON')
        for path in sorted((Path(__file__).resolve().parents[1]/'migrations').glob('*.sql')):
            db.executescript(path.read_text(encoding='utf-8'))
        before=db.execute('SELECT * FROM world_state').fetchall()
        db.execute("CREATE TABLE reset_test_parent(id INTEGER PRIMARY KEY)")
        db.execute("CREATE TABLE reset_test_child(id INTEGER REFERENCES reset_test_parent(id) ON DELETE RESTRICT)")
        db.execute("INSERT INTO reset_test_parent VALUES(1)")
        db.execute("INSERT INTO reset_test_child VALUES(1)")
        db.commit()
        with self.assertRaises(sqlite3.IntegrityError):
            with db:
                db.execute('INSERT INTO player_reset_permit VALUES(1)')
                db.execute('DELETE FROM reset_test_parent')
        self.assertEqual(db.execute('SELECT * FROM player_reset_permit').fetchall(),[])
        self.assertEqual(db.execute('SELECT * FROM reset_test_parent').fetchall(),[(1,)])
        with db:
            db.execute('INSERT INTO player_reset_permit VALUES(1)')
            for table in ('progression_daily_reconciliation_evidence','progression_daily_manifest',
                          'player_training_applied_sessions','player_attribute_progression_history',
                          'player_progression_event_receipts','player_progression_baselines',
                          'player_attribute_xp_state','player_progression_state','player_career_milestones',
                          'player_signed_contracts','player_agent_mandates','generated_players'):
                db.execute('DELETE FROM '+table)
            db.execute('DELETE FROM player_reset_permit')
        self.assertEqual(db.execute('SELECT * FROM world_state').fetchall(),before)
        self.assertEqual(db.execute('SELECT * FROM player_reset_permit').fetchall(),[])
        self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
