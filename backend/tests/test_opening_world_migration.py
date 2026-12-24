"""Opening World: full SQLite migration chain, clean and late 0042. No network."""
import json
import sqlite3
import unittest
from pathlib import Path

MIGRATIONS=Path(__file__).resolve().parents[1]/'migrations'

def opening_migration_orders(files):
    """Late 0042 was supported through 0050; 0051 requires its existing triggers.
    Exercise both upgrade histories, then apply all subsequent migrations in
    canonical order. Never silently omit a migration from either history.
    """
    opening=next(p for p in files if p.name.startswith('0042_'))
    baseline=[p for p in files if int(p.name[:4])<=50]
    dependent=[p for p in files if int(p.name[:4])>50]
    return (('canonical',files),
            ('late-0042',[p for p in baseline if p!=opening]+[opening]+dependent))


class OpeningWorldMigrationTest(unittest.TestCase):
    def test_clean_and_late_opening_migration(self):
        files=sorted(MIGRATIONS.glob('*.sql'))
        for history,order in opening_migration_orders(files):
            with self.subTest(history=history):
                self.assertCountEqual(order,files)
                db=sqlite3.connect(':memory:')
                try:
                    db.execute('PRAGMA foreign_keys=ON')
                    for path in order:
                        db.executescript(path.read_text(encoding='utf-8'))
                    self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
                    generation=db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM opening_world_staging').fetchone()[0],0)
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM economic_genesis_status').fetchone()[0],0)
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM opening_world_contract_slots').fetchone()[0],0)
                    root='a'*64
                    body={'schema':'opening-persistence-v2','runKey':root,'worldGeneration':generation,'worldRevision':0,'slotCount':6400,'batchSize':25,'initialHighWater':0,
                          'batchIntentHashes':['b'*64]*256,'contractClubs':['club-'+str(i) for i in range(256)],'contractTerms':[1]*6400,'baseline':[]}
                    db.execute('INSERT INTO opening_world_runs VALUES(?,?,-1,?,0,0,?,NULL,1)',(root,generation,root,json.dumps(body)))
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM opening_world_staging').fetchone()[0],1)
                    for statement in ["UPDATE world_state SET revision=1 WHERE id=1",
                                      "UPDATE world_state SET season_number=1,phase='preparing',revision=1 WHERE id=1",
                                      "DELETE FROM opening_world_runs"]:
                        with self.assertRaises(sqlite3.IntegrityError):
                            db.execute(statement)
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.execute('INSERT INTO opening_world_runs VALUES(?,?,256,?,0,0,?,NULL,1)',(root,generation,'c'*64,json.dumps({'schema':'opening-publication-v1','runKey':root})))
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM opening_world_staging').fetchone()[0],1)
                    self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
                finally:
                    db.close()

    def test_flexible_root_and_legacy_fail_closed(self):
        for schema,size,accepted in [('opening-persistence-v3',23,True),('opening-persistence-v2',23,False),
                                     ('opening-persistence-v3',25,False),('opening-persistence-v3',0,False)]:
            with self.subTest(schema=schema,size=size):
                db=sqlite3.connect(':memory:')
                try:
                    db.execute('PRAGMA foreign_keys=ON')
                    for path in sorted(MIGRATIONS.glob('*.sql')):
                        db.executescript(path.read_text(encoding='utf-8'))
                    generation=db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                    root='a'*64
                    body={'schema':schema,'runKey':root,'worldGeneration':generation,'worldRevision':0,
                          'slotCount':256*size,'batchSize':size,'initialHighWater':0,
                          'batchIntentHashes':['b'*64]*256,'contractClubs':['club-'+str(i) for i in range(256)],
                          'contractTerms':[1]*(256*size),'baseline':[]}
                    def insert():
                        db.execute('INSERT INTO opening_world_runs VALUES(?,?,-1,?,0,0,?,NULL,1)',(root,generation,root,json.dumps(body)))
                    if not accepted:
                        with self.assertRaisesRegex(sqlite3.IntegrityError,'invalid opening root'):
                            insert()
                        continue
                    body['slotCount']+=1
                    with self.assertRaisesRegex(sqlite3.IntegrityError,'invalid opening root'):
                        insert()
                    body['slotCount']-=1
                    insert()
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.execute('DELETE FROM opening_world_runs')
                    with self.assertRaisesRegex(sqlite3.IntegrityError,'opening publication incomplete'):
                        db.execute('INSERT INTO opening_world_runs VALUES(?,?,256,?,0,0,?,NULL,1)',(root,generation,'c'*64,json.dumps({'schema':'opening-publication-v1','runKey':root})))
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM opening_world_staging').fetchone()[0],1)
                    self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
                finally:
                    db.close()

    def test_upgrade_preserves_existing_player_and_sporting_generation(self):
        files=sorted(MIGRATIONS.glob('*.sql'))
        prefix=[p for p in files if int(p.name[:4])<=41]
        later=[p for p in files if int(p.name[:4])>=42]
        for history,order in opening_migration_orders(later):
            with self.subTest(history=history):
                self.assertCountEqual(order,later)
                db=sqlite3.connect(':memory:')
                try:
                    db.execute('PRAGMA foreign_keys=ON')
                    for path in prefix:
                        db.executescript(path.read_text(encoding='utf-8'))
                    generation=db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                    db.execute("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('fixture','fixture@example.invalid','synthetic',1,1,'active',1,1)")
                    db.execute("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES('00000000-0000-4000-8000-000000000042',?,0,'fixture','{}','[{}]',1,'fixture','committed',1,2,1)",(generation,))
                    payload=json.dumps({'id':193,'age':18,'initial_age':18,'retirement_age':39,'first_name':'Synthetic','last_name':'Player','career_status':'active','nationality':'ITA','attributes':{'speed':50}})
                    db.execute("INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(193,'00000000-0000-4000-8000-000000000042',?,0,?,1)",(generation,payload))
                    portrait=json.dumps({'schema_version':'player-portraits-v5','prompt_version':'player-portrait-v4.2','player_id':193,'appearance_fingerprint':'abcdef0123456789'})
                    db.execute("INSERT INTO player_portrait_profiles(player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at) VALUES(193,'player-portraits-v5','player-portrait-v4.2',?,'approved','synthetic/193.webp',1)",(portrait,))
                    db.execute("UPDATE player_market_values SET config_version='fixture',market_value_arc=123 WHERE player_id=193")
                    db.execute("UPDATE world_state SET season_number=1,revision=1,phase='preparing' WHERE id=1")
                    db.commit()
                    queries=['SELECT * FROM world_state','SELECT * FROM generated_players','SELECT * FROM player_generation_drafts','SELECT player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at FROM player_portrait_profiles','SELECT * FROM player_market_values',"SELECT seq FROM sqlite_sequence WHERE name='generated_players'"]
                    original=[db.execute(q).fetchall() for q in queries]
                    for path in order:
                        db.executescript(path.read_text(encoding='utf-8'))
                    self.assertEqual([db.execute(q).fetchall() for q in queries],original)
                    self.assertEqual(db.execute('SELECT market_value_cc FROM player_market_values WHERE player_id=193').fetchone(),(123,))
                    self.assertEqual(db.execute('SELECT generation_started_at_ms FROM player_portrait_profiles WHERE player_id=193').fetchone(),(None,))
                    self.assertNotIn('market_value_arc',[c[1] for c in db.execute('PRAGMA table_info(player_market_values)')])
                    self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM opening_world_staging').fetchone()[0],0)
                    self.assertEqual(db.execute('SELECT COUNT(*) FROM economic_genesis_status').fetchone()[0],0)
                finally:
                    db.close()

    def test_v43_compatibility_preserves_rows_and_opening_locks(self):
        files=sorted(MIGRATIONS.glob('*.sql'))
        migration=next(p for p in files if p.name.startswith('0077_'))
        prefix=[p for p in files if int(p.name[:4])<77]
        for staging in (False,True):
            with self.subTest(staging=staging):
                db=sqlite3.connect(':memory:')
                try:
                    db.execute('PRAGMA foreign_keys=ON')
                    for path in prefix:
                        db.executescript(path.read_text(encoding='utf-8'))
                    generation=db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                    db.execute("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('fixture','fixture@example.invalid','synthetic',1,1,'active',1,1)")
                    draft='00000000-0000-4000-8000-000000000077'
                    db.execute("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[{}, {}, {}]',3,'fixture','committed',1,2,1)",(draft,generation))
                    for pid in (193,194,195):
                        payload=json.dumps({'id':pid,'age':18,'initial_age':18,'retirement_age':39,'first_name':'Synthetic','last_name':'Player','career_status':'active','nationality':'ITA','attributes':{'speed':50}})
                        db.execute("INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)",(pid,draft,generation,payload))
                    for pid,status,asset,lock in ((193,'approved','assets/players/portraits/193.webp',None),(194,'pending',None,1234567)):
                        snapshot=json.dumps({'schema_version':'player-portraits-v5','prompt_version':'player-portrait-v4.2','player_id':pid,'appearance_fingerprint':format(pid,'016x')},indent=2)
                        db.execute("INSERT INTO player_portrait_profiles VALUES(?,'player-portraits-v5','player-portrait-v4.2',?,?,?,?,?)",(pid,snapshot,status,asset,17,lock))
                    if staging:
                        root='a'*64
                        body={'schema':'opening-persistence-v2','runKey':root,'worldGeneration':generation,'worldRevision':0,'slotCount':6400,'batchSize':25,'initialHighWater':195,
                              'batchIntentHashes':['b'*64]*256,'contractClubs':['club-'+str(i) for i in range(256)],'contractTerms':[1]*6400,'baseline':[{'id':i} for i in (193,194,195)]}
                        db.execute('INSERT INTO opening_world_runs VALUES(?,?,-1,?,195,195,?,NULL,1)',(root,generation,root,json.dumps(body)))
                    db.commit()
                    queries=['SELECT * FROM player_portrait_profiles ORDER BY player_id','SELECT * FROM generated_players ORDER BY id','SELECT * FROM opening_world_runs','SELECT * FROM world_state','SELECT * FROM player_generation_drafts','SELECT * FROM sqlite_sequence ORDER BY name',
                             "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='player_portrait_profiles' ORDER BY name"]
                    original=[db.execute(q).fetchall() for q in queries]
                    db.executescript(migration.read_text(encoding='utf-8'))
                    self.assertEqual([db.execute(q).fetchall() for q in queries],original)
                    self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
                    self.assertEqual(db.execute("SELECT COUNT(*) FROM sqlite_master WHERE name IN ('player_portrait_profiles_v43_next','player_portrait_v43_copy_guard')").fetchone()[0],0)
                    if staging:
                        for sql in ("UPDATE player_portrait_profiles SET generation_started_at_ms=NULL WHERE player_id=194","DELETE FROM player_portrait_profiles WHERE player_id=193"):
                            with self.assertRaisesRegex(sqlite3.IntegrityError,'opening world staging lock'):
                                db.execute(sql)
                    else:
                        v43={'schema_version':'player-portraits-v6','prompt_version':'player-portrait-v4.3','identity_version':3,'player_id':195,'appearance_fingerprint':'0123456789abcdef'}
                        sql="INSERT INTO player_portrait_profiles(player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at) VALUES(?,?,?,?,'pending',NULL,17)"
                        for schema,prompt,snapshot in [('player-portraits-v5','player-portrait-v4.3',v43),
                            ('player-portraits-v6','player-portrait-v4.2',v43),
                            ('player-portraits-v6','player-portrait-v4.3',dict(v43,identity_version=2)),
                            ('player-portraits-v6','player-portrait-v4.3',dict(v43,player_id=196)),
                            ('player-portraits-v6','player-portrait-v4.3',dict(v43,prompt_version='player-portrait-v4.2')),
                            ('player-portraits-v6','player-portrait-v4.3',dict(v43,appearance_fingerprint='forged'))]:
                            with self.assertRaises(sqlite3.IntegrityError):
                                db.execute(sql,(195,schema,prompt,json.dumps(snapshot)))
                        db.execute(sql,(195,v43['schema_version'],v43['prompt_version'],json.dumps(v43)))
                        self.assertEqual(db.execute('SELECT COUNT(*) FROM player_portrait_profiles').fetchone()[0],3)
                        db.execute("UPDATE player_portrait_profiles SET status='approved',asset_key='assets/players/portraits/195.webp' WHERE player_id=195")
                        self.assertEqual(db.execute("SELECT COUNT(*) FROM player_portrait_profiles WHERE status='approved'").fetchone()[0],2)
                        with self.assertRaises(sqlite3.IntegrityError):
                            db.execute(sql,(196,v43['schema_version'],v43['prompt_version'],json.dumps(dict(v43,player_id=196))))
                        self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
                finally:
                    db.close()

if __name__=='__main__':
    unittest.main()
