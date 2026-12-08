"""Population reset migration: isolated SQLite integrity checks."""
import sqlite3
import json
import unittest
from pathlib import Path

class PlayerResetMigrationTest(unittest.TestCase):
    def test_permit_and_atomic_rollback(self):
        db=sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.execute('PRAGMA foreign_keys=ON')
        for path in sorted((Path(__file__).resolve().parents[1]/'migrations').glob('*.sql')):
            db.executescript(path.read_text(encoding='utf-8'))
        generation=db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
        db.execute("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('fixture','fixture@example.invalid','synthetic',1,1,'active',1,1)")
        draft='00000000-0000-4000-8000-000000000042'
        db.execute("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?, ?,0,'fixture','{}','[{}]',1,'fixture','committed',1,2,1)",(draft,generation))
        payload=json.dumps({'id':193,'age':18,'initial_age':18,'retirement_age':39,'first_name':'Synthetic','last_name':'Player','career_status':'active','nationality':'ITA','attributes':{'speed':50}})
        db.execute("INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(193,?,?,0,?,1)",(draft,generation,payload))
        accounts=db.execute('SELECT * FROM player_accounts').fetchall()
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
        self.assertEqual(db.execute('SELECT COUNT(*) FROM generated_players').fetchone()[0],0)
        self.assertEqual(db.execute('SELECT * FROM player_accounts').fetchall(),accounts)
        self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
