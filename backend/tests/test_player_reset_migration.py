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
        # RESET-02: full migrated schema, including future additions. No inbound
        # FK may silently cascade or nullify non-contract data on contract deletion.
        refs=[]
        for (table,) in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
            for fk in db.execute('PRAGMA foreign_key_list("'+table.replace('"','""')+'")'):
                if fk[2]=='player_signed_contracts':
                    refs.append((table,fk[3],fk[6]))
                    self.assertIn(fk[6],('RESTRICT','NO ACTION'),(table,fk))
        # Canonical payroll FK is NO ACTION; keep the generic no-cascade fence above.
        self.assertIn(('payroll_claims','contract_id','NO ACTION'),refs)
        print('RC_SCHEMA_FK '+json.dumps({'references':refs,'allRestrictive':True}))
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

    def test_selective_wrangler_migration_only(self):
        """Actual pinned Wrangler, disposable local D1; never targets the shared database."""
        import hashlib
        import os
        import re
        import shutil
        import subprocess
        import tempfile

        backend=Path(__file__).resolve().parents[1]
        source=backend/'migrations'
        name='0065_player_reset_permit.sql'
        later=['0071_sporting_coefficients.sql','0072_deterministic_generation_domains.sql','0073_club_kits.sql',
               '0074_player_portrait_generations.sql','0075_portrait_generation_in_progress.sql']
        sql=(source/name).read_bytes()
        self.assertEqual(hashlib.sha1(b'blob '+str(len(sql)).encode()+b'\0'+sql).hexdigest(),
                         '84551af1f16ceaf00039d2fea2929e3cc871a0e3')
        cli=backend/'node_modules'/'wrangler'/'bin'/'wrangler.js'
        self.assertTrue(cli.is_file(), 'Install the pinned backend lockfile before this test')
        # Whitelist the process environment; no inherited API tokens, account
        # selectors, proxy overrides or project credentials.
        env={k:os.environ[k] for k in ('PATH','HOME','USERPROFILE','SYSTEMROOT','TEMP','TMP','TMPDIR','LD_LIBRARY_PATH') if k in os.environ}
        env.update(CI='true',WRANGLER_SEND_METRICS='false',NO_COLOR='1')
        with tempfile.TemporaryDirectory(prefix='fc-rp-0065-') as tmp:
            root=Path(tmp)
            env['HOME']=str(root)
            env['USERPROFILE']=str(root)
            env['XDG_CONFIG_HOME']=str(root/'config-home')
            state=root/'state'
            baseline=root/'baseline'
            scoped=root/'scoped'
            baseline.mkdir()
            scoped.mkdir()
            expected=sorted(p.name for p in source.glob('*.sql') if p.name<name or p.name.startswith('0066_'))
            self.assertTrue(any(x.startswith('0066_') for x in expected))
            for filename in expected:
                shutil.copyfile(source/filename,baseline/filename)
            shutil.copyfile(source/name,scoped/name)
            self.assertEqual(list(scoped.iterdir()),[scoped/name])
            self.assertEqual((scoped/name).read_bytes(),sql)
            # Configs are constructed from scratch with a synthetic UUID and
            # no remote binding. All calls use --local and a fresh persist dir.
            def config(label, directory):
                path=root/(label+'.toml')
                path.write_text(
                    'name = "fc-rp-0065-rehearsal"\ncompatibility_date = "2026-10-26"\n'
                    '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "fc-rp-0065-rehearsal"\n'
                    'database_id = "00000000-0000-4000-8000-000000000065"\n'
                    'migrations_table = "d1_migrations"\nmigrations_dir = '+json.dumps(str(directory))+'\n',
                    encoding='utf-8')
                return path
            baseline_config=config('baseline',baseline)
            scoped_config=config('scoped',scoped)
            full_config=config('full',source)
            def run(args):
                result=subprocess.run(['node',str(cli),*args],cwd=root,env=env,
                    text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=240)
                self.assertEqual(result.returncode,0,result.stdout[-6000:])
                return result.stdout
            self.assertRegex(run(['--version']),r'\b4\.153\.0\b')
            def migrations(action,cfg):
                return run(['d1','migrations',action,'fc-rp-0065-rehearsal','--local',
                            '--persist-to',str(state),'--config',str(cfg)])
            def listed(output):
                return set(re.findall(r'\b[0-9]{4}_[A-Za-z0-9_]+\.sql\b',output))
            migrations('apply',baseline_config)
            self.assertEqual(listed(migrations('list',full_config)),{name,*later})
            self.assertEqual(listed(migrations('list',scoped_config)),{name})
            # Wrangler has exited. Locate the one actual disposable D1 SQLite
            # backing database by its schema, not by an assumed hashed path.
            candidates=[]
            for path in state.rglob('*.sqlite'):
                with sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True) as db:
                    if db.execute("SELECT 1 FROM sqlite_schema WHERE name='d1_migrations' AND type='table'").fetchone():
                        candidates.append(path)
            self.assertEqual(len(candidates),1)
            database=candidates[0]
            with sqlite3.connect(database) as db:
                db.execute('PRAGMA foreign_keys=ON')
                generation=db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
                db.execute("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('fixture','fixture@example.invalid','synthetic',1,1,'active',1,1)")
                draft='00000000-0000-4000-8000-000000000065'
                db.execute("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?, ?,0,'fixture','{}','[{}]',1,'fixture','committed',1,2,1)",(draft,generation))
                payload=json.dumps({'id':193,'age':18,'initial_age':18,'retirement_age':39,'first_name':'Synthetic','last_name':'Player','career_status':'active','nationality':'ITA','attributes':{'speed':50}})
                db.execute("INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(193,?,?,0,?,1)",(draft,generation,payload))
                db.execute("INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(193,?,'fixture',0,1,'fixture-mandate')",(generation,))
                mandate=db.execute('SELECT id FROM player_agent_mandates WHERE player_id=193').fetchone()[0]
                db.execute("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,signing_key) VALUES(193,?,'IT-1',1,0,1,56,40,40,40,80,'contract-draft-v1',?,'fixture-contract')",(generation,mandate))
            def capture():
                with sqlite3.connect(database.resolve().as_uri()+'?mode=ro',uri=True) as db:
                    tables=[r[0] for r in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")]
                    rows={t:sorted(db.execute('SELECT * FROM "'+t.replace('"','""')+'"').fetchall(),key=repr) for t in tables}
                    schema={r[:2]:r[2] for r in db.execute("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")}
                    self.assertEqual(db.execute('PRAGMA quick_check').fetchall(),[('ok',)])
                    self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])
                    ledger=db.execute('SELECT name FROM d1_migrations ORDER BY id').fetchall()
                    return rows,schema,ledger
            pre,schema_before,ledger_before=capture()
            self.assertEqual([x[0] for x in ledger_before],expected)
            self.assertNotIn('player_reset_permit',pre)
            migrations('apply',scoped_config)
            self.assertEqual(listed(migrations('list',scoped_config)),set())
            self.assertEqual(listed(migrations('list',full_config)),set(later))
            post,schema_after,ledger_after=capture()
            self.assertEqual(ledger_after,ledger_before+[(name,)])
            self.assertEqual(post.pop('player_reset_permit'),[])
            # Snapshot rows use repr ordering for mixed SQLite value types.
            # Ledger IDs are numeric: compare by ID, including all columns.
            new_ledger=sorted(post.pop('d1_migrations'),key=lambda row:row[0])
            old_ledger=sorted(pre.pop('d1_migrations'),key=lambda row:row[0])
            self.assertEqual(len(new_ledger),len(old_ledger)+1)
            self.assertEqual(new_ledger[:-1],old_ledger)
            self.assertEqual(new_ledger[-1][1],name)
            self.assertGreater(new_ledger[-1][0],old_ledger[-1][0])
            self.assertEqual(pre,post)
            self.assertEqual(len(post['generated_players']),1)
            self.assertEqual(len(post['player_signed_contracts']),1)
            self.assertEqual(len(post['player_agent_mandates']),1)
            triggers=set(re.findall(r'DROP TRIGGER ([a-z_]+);',sql.decode()))
            self.assertEqual(len(triggers),9)
            changed={k for k in schema_before.keys()&schema_after.keys() if schema_before[k]!=schema_after[k]}
            self.assertEqual(changed,{('trigger',t) for t in triggers})
            self.assertEqual(schema_after.keys()-schema_before.keys(),{('table','player_reset_permit')})
            self.assertEqual(schema_before.keys()-schema_after.keys(),set())
            for trigger in triggers:
                self.assertIn('WHEN NOT EXISTS(SELECT 1 FROM player_reset_permit WHERE id=1)',schema_after[('trigger',trigger)])
            print('RP_0065_WRANGLER_SELECTIVE '+json.dumps({'wrangler':'4.153.0','localOnly':True,
                'prior0066Applied':True,'pendingBefore':[name,*later],'scoped':[name],
                'pendingAfter':later,'ledgerAdded':1,'guardTriggers':9,'permitEmpty':True,
                'retainedTables':len(post),'playersPreserved':1,'contractsPreserved':1,
                'mandatesPreserved':1,'integrity':True,'allApplicationRowsUnchanged':True}))
