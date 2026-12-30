import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 assertSafeTestDbPath,
 applyMigrationDirectory,
 applyMigrationFiles,
 auditDatabaseIntegrity,
 verifyMigrationSafety
} from '../tools/db-integrity-check.mjs';

const BACKEND_DIR=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const GAME_MIGRATIONS=resolve(BACKEND_DIR,'migrations');
const SUPPORT_MIGRATIONS=resolve(BACKEND_DIR,'support-migrations');

function createFreshGameMemoryDb(){
 const db=new DatabaseSync(':memory:');
 applyMigrationDirectory(db,GAME_MIGRATIONS);
 return db;
}

test('full isolated migration safety verification passes for game, support, and recovery DBs',()=>{
 const result=verifyMigrationSafety();
 assert.equal(result.status,'PASS',JSON.stringify(result.scenarios,null,2));
 assert.equal(result.ok,true);
 assert.equal(result.runtimeLayer,'local-sqlite-node');
 assert.equal(result.replacesMiniflareD1,false);
 assert.ok(result.scenarios.some(s=>s.name==='game_db_fresh_and_resume'&&s.ok));
 assert.ok(result.scenarios.some(s=>s.name==='game_db_populated_upgrade'&&s.ok));
 assert.ok(result.scenarios.some(s=>s.name==='support_db_isolated_install'&&s.ok));
});

test('negative fixture (Scenario 6): detects orphan player contract referencing nonexistent footballer',()=>{
 const db=createFreshGameMemoryDb();
 try{
  const world=db.prepare('SELECT generation FROM world_state WHERE id=1').get() as {generation:string};
  // Temporarily disable FK enforcement to simulate corrupted/orphan persisted state
  db.exec('PRAGMA foreign_keys = OFF;');
  db.prepare(`
   INSERT INTO player_signed_contracts(
    id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,
    scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key
   ) VALUES (1,999999,?,'IT-1',1000,0,2,112,40,40,40,100,'test-v1',40,'orphan-sign-key')
  `).run(world.generation);
  const audit=auditDatabaseIntegrity(db,{kind:'game'});
  assert.equal(audit.ok,false);
  assert.ok(audit.violations.some(v=>v.code==='orphan_player_contract'));
  assert.ok(audit.violations.some(v=>v.code==='foreign_key_violation'));
 }finally{db.close();}
});

test('negative fixture (Scenario 7): rejects invalid foreign key at write time and detects FK violation on audit',()=>{
 const db=createFreshGameMemoryDb();
 try{
  const world=db.prepare('SELECT generation FROM world_state WHERE id=1').get() as {generation:string};
  // With PRAGMA foreign_keys = ON, SQLite blocks inserting a generated_player with nonexistent batch_id
  assert.throws(()=>{
   db.prepare(`
    INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at)
    VALUES(1,'00000000-0000-4000-8000-000000000000',?,0,'{}',100)
   `).run(world.generation);
  },/FOREIGN KEY constraint failed/);

  // Even if bypassed offline, PRAGMA foreign_key_check catches it
  db.exec('PRAGMA foreign_keys = OFF;');
  db.prepare(`
   INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at)
   VALUES(1,'00000000-0000-4000-8000-000000000000',?,0,'{}',100)
  `).run(world.generation);
  const audit=auditDatabaseIntegrity(db,{kind:'game'});
  assert.equal(audit.ok,false);
  assert.ok(audit.violations.some(v=>v.code==='foreign_key_violation'));
 }finally{db.close();}
});

test('negative fixture (Scenario 8): incompatible migration fails cleanly and preserves prior DB state for resume',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  applyMigrationDirectory(db,GAME_MIGRATIONS,{limit:2});
  const worldBefore=db.prepare('SELECT generation, revision FROM world_state WHERE id=1').get();
  assert.throws(()=>{
   applyMigrationFiles(db,[
    {name:'9999_incompatible_fixture.sql',sql:'ALTER TABLE nonexistent_table_xyz ADD COLUMN broken INTEGER;'}
   ]);
  },/migration_failed:9999_incompatible_fixture\.sql/);
  const applied=db.prepare("SELECT name FROM d1_migrations WHERE name='9999_incompatible_fixture.sql'").get();
  assert.equal(applied,undefined);
  assert.deepEqual(db.prepare('SELECT generation, revision FROM world_state WHERE id=1').get(),worldBefore);
  // Resuming with a valid migration succeeds cleanly
  const resumed=applyMigrationFiles(db,[
   {name:'9999_fixed_fixture.sql',sql:'CREATE TABLE temp_resume_check (id INTEGER PRIMARY KEY);'}
  ]);
  assert.deepEqual(resumed.newlyApplied,['9999_fixed_fixture.sql']);
 }finally{db.close();}
});

test('negative fixture (Scenario 9): SQLite CHECK blocks self-match in season_match_slots and audit catches legacy table violation',()=>{
 const db=createFreshGameMemoryDb();
 try{
  const world=db.prepare('SELECT generation FROM world_state WHERE id=1').get() as {generation:string};
  const matchId='m1_'+'a'.repeat(32);
  // Production schema itself prevents home_club_id = away_club_id via CHECK constraint
  assert.throws(()=>{
   db.prepare(`
    INSERT INTO season_match_slots(
     match_id,generation,season_number,competition_id,phase_id,slot_id,source_fixture_id,
     marker,scheduled_day,round_number,home_club_id,away_club_id,source_kind,source_hash,published_at
    ) VALUES (
     ?,?,1,'IT-1','league','slot-1','fix-1',
     'R1',13,1,'IT-1','IT-1','test','${'a'.repeat(64)}',1000
    )
   `).run(matchId,world.generation);
  },/CHECK constraint failed/);

  // Also verify auditDatabaseIntegrity catches a self-match in an unguarded table
  const unguarded=new DatabaseSync(':memory:');
  try{
   unguarded.exec(`
    CREATE TABLE season_match_slots (
     match_id TEXT PRIMARY KEY, competition_id TEXT, scheduled_day INTEGER,
     home_club_id TEXT, away_club_id TEXT
    );
    INSERT INTO season_match_slots VALUES ('m1_test','IT-1',13,'IT-1','IT-1');
   `);
   const audit=auditDatabaseIntegrity(unguarded,{kind:'game'});
   assert.equal(audit.ok,false);
   assert.ok(audit.violations.some(v=>v.code==='sporting_self_match'));
  }finally{unguarded.close();}
 }finally{db.close();}
});

test('negative fixture (Scenario 11): rejects duplicate business_key and detects unbalanced economic ledger',()=>{
 const db=createFreshGameMemoryDb();
 try{
  db.prepare(`INSERT INTO economic_accounts(id,kind,owner_id,created_at) VALUES ('issuance','ISSUANCE_CONTROL','platform',1),('reserve','PLATFORM_RESERVE','platform',1)`).run();
  db.prepare(`
   INSERT INTO economic_policy_versions
   VALUES('v1',1,'test',1000,2000,'{}','{}')
  `).run();
  db.prepare(`INSERT INTO economic_control VALUES(1,'v1',1)`).run();
  const tx1='11111111-1111-4111-8111-111111111111';
  const tx2='22222222-2222-4222-8222-222222222222';
  const validLines=JSON.stringify([{accountId:'issuance',amountArc:-1000},{accountId:'reserve',amountArc:1000}]);
  db.prepare(`
   INSERT INTO economic_transactions(id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,occurred_at,lines_json)
   VALUES(?,'dup-key','req-1','${'a'.repeat(64)}','GENESIS_RESERVE','system','test','v1','src-1',10,?)
  `).run(tx1,validLines);
  // Duplicate payment business_key rejected by UNIQUE constraint / trigger
  assert.throws(()=>{
   db.prepare(`
    INSERT INTO economic_transactions(id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,occurred_at,lines_json)
    VALUES(?,'dup-key','req-2','${'b'.repeat(64)}','GENESIS_RESERVE','system','test','v1','src-2',11,?)
   `).run(tx2,validLines);
  },/UNIQUE constraint failed|duplicate|constraint failed|genesis/i);
  // Sealed transaction trigger auto-materializes balanced entries, so valid DB passes audit
  const audit=auditDatabaseIntegrity(db,{kind:'game'});
  assert.equal(audit.ok,true);
  const entryCount=db.prepare('SELECT COUNT(*) AS n FROM economic_entries WHERE transaction_id=?').get(tx1) as {n:number};
  assert.equal(entryCount.n,2);

  // Also verify global zero-sum conservation detection on an unguarded unbalanced entry table
  const unguarded=new DatabaseSync(':memory:');
  try{
   unguarded.exec(`
    CREATE TABLE economic_accounts (id TEXT PRIMARY KEY, kind TEXT, owner_id TEXT, created_at INTEGER);
    CREATE TABLE economic_transactions (id TEXT PRIMARY KEY, business_key TEXT);
    CREATE TABLE economic_entries (transaction_id TEXT, line_no INTEGER, account_id TEXT, amount_cc INTEGER);
    INSERT INTO economic_accounts VALUES ('reserve','PLATFORM_RESERVE','platform',1);
    INSERT INTO economic_transactions VALUES ('tx-1','key-1');
    INSERT INTO economic_entries VALUES ('tx-1',0,'reserve',1000);
   `);
   const unguardedAudit=auditDatabaseIntegrity(unguarded,{kind:'game'});
   assert.equal(unguardedAudit.ok,false);
   assert.ok(unguardedAudit.violations.some(v=>v.code==='unbalanced_economic_transaction'));
   assert.ok(unguardedAudit.violations.some(v=>v.code==='economic_conservation_broken'));
  }finally{unguarded.close();}
 }finally{db.close();}
});

test('game and support database separation catches cross-contamination',()=>{
 const db=createFreshGameMemoryDb();
 try{
  applyMigrationDirectory(db,SUPPORT_MIGRATIONS);
  const audit=auditDatabaseIntegrity(db,{kind:'game'});
  assert.equal(audit.ok,false);
  assert.ok(audit.violations.some(v=>v.code==='support_tables_in_game_db'));
 }finally{db.close();}
});

test('negative fixture (Scenario 18): assertSafeTestDbPath refuses remote URIs, .wrangler state, and non-tmp paths',()=>{
 assert.equal(assertSafeTestDbPath(':memory:'),':memory:');
 assert.throws(()=>assertSafeTestDbPath('https://api.cloudflare.com/d1'),/remote_target_forbidden/);
 assert.throws(()=>assertSafeTestDbPath('d1://football-conductor-dev'),/remote_target_forbidden/);
 assert.throws(()=>assertSafeTestDbPath('backend/wrangler.shared-dev.toml'),/remote_target_forbidden/);
 assert.throws(()=>assertSafeTestDbPath('/tmp/project/.wrangler/state/v3/d1/db.sqlite'),/wrangler_state_forbidden/);
 assert.throws(()=>assertSafeTestDbPath(resolve(BACKEND_DIR,'local-personal.sqlite')),/must_be_memory_or_tmpdir/);
});
