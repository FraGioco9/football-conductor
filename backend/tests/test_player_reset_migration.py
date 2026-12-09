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
        payload2=json.dumps({**json.loads(payload),'id':194})
        db.execute("INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(194,?,?,0,?,1)",(draft,generation,payload2))
        db.execute("INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(194,?,'fixture',0,1,'fixture-mandate')",(generation,))
        mandate=db.execute('SELECT id FROM player_agent_mandates WHERE player_id=194').fetchone()[0]
        db.execute("""INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,signing_key)
            VALUES(194,?,'IT-1',1,0,1,56,40,40,40,80,'contract-draft-v1',?,'fixture-contract')""",(generation,mandate))
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute('DELETE FROM player_signed_contracts')
        accounts=db.execute('SELECT * FROM player_accounts').fetchall()
        before=db.execute('SELECT * FROM world_state').fetchall()
        tables=('progression_daily_reconciliation_evidence','progression_daily_manifest',
                'player_training_applied_sessions','player_attribute_progression_history',
                'player_progression_event_receipts','player_progression_baselines',
                'player_attribute_xp_state','player_progression_state','player_career_milestones',
                'player_signed_contracts','player_agent_mandates','generated_players')
        def snapshot():
            return {table:db.execute('SELECT * FROM '+table).fetchall() for table in tables}
        def reset():
            with db:
                db.execute('INSERT INTO player_reset_permit VALUES(1)')
                for table in tables:
                    db.execute('DELETE FROM '+table)
                db.execute('DELETE FROM player_reset_permit')
        # A protected external reference fails at the final player deletion,
        # after contracts and mandates have already been deleted in the batch.
        db.execute("CREATE TABLE reset_test_protected(player_id INTEGER REFERENCES generated_players(id) ON DELETE RESTRICT)")
        db.execute("INSERT INTO reset_test_protected VALUES(194)")
        db.commit()
        original=snapshot()
        with self.assertRaises(sqlite3.IntegrityError):
            reset()
        self.assertEqual(snapshot(),original)
        self.assertEqual(db.execute('SELECT * FROM player_reset_permit').fetchall(),[])
        self.assertEqual(db.execute('SELECT * FROM reset_test_protected').fetchall(),[(194,)])
        with db:
            db.execute('DELETE FROM reset_test_protected')
        reset()
        self.assertEqual(db.execute('SELECT * FROM world_state').fetchall(),before)
        self.assertEqual(db.execute('SELECT * FROM player_reset_permit').fetchall(),[])
        self.assertEqual(db.execute('SELECT COUNT(*) FROM generated_players').fetchone()[0],0)
        self.assertEqual(db.execute('SELECT COUNT(*) FROM player_signed_contracts').fetchone()[0],0)
        self.assertEqual(db.execute('SELECT COUNT(*) FROM player_agent_mandates').fetchone()[0],0)
        self.assertEqual(db.execute('SELECT * FROM player_accounts').fetchall(),accounts)
        self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
