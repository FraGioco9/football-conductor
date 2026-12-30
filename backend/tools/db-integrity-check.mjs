#!/usr/bin/env node
// AI-HARNESS-07 (07-C): Isolated local SQLite Database Integrity & Migration Safety Checker.
// Uses Node.js 22 built-in `node:sqlite` (zero external dependencies, Windows + Linux).
// Strictly local & isolated: never touches remote D1, `.wrangler`, or existing user DBs.
// Clearly distinguished from Miniflare/Worker D1 runtime tests (`replacesMiniflareD1: false`).
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..','..');
const CLUB_ID_RE=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
const UUID_V4_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function assertSafeTestDbPath(dbPath){
 if(dbPath===':memory:')return ':memory:';
 const raw=String(dbPath||'');
 if(!raw)throw new Error('unsafe_db_path:empty');
 if(/^(?:https?|d1|cloudflare|wss?):/i.test(raw)||raw.includes('wrangler.shared-dev')){
  throw new Error(`unsafe_db_path:remote_target_forbidden:${raw}`);
 }
 const resolved=resolve(raw);
 const normalized=resolved.replace(/\\/g,'/');
 if(normalized.includes('/.wrangler/')){
  throw new Error(`unsafe_db_path:wrangler_state_forbidden:${resolved}`);
 }
 const tempRoot=resolve(tmpdir()).replace(/\\/g,'/');
 if(!normalized.startsWith(tempRoot+'/')&&normalized!==tempRoot){
  throw new Error(`unsafe_db_path:must_be_memory_or_tmpdir:${resolved}`);
 }
 return resolved;
}

export function listSqlMigrations(dirPath){
 if(!existsSync(dirPath))throw new Error(`missing_migrations_dir:${dirPath}`);
 return readdirSync(dirPath)
  .filter(name=>/^\d+_.*\.sql$/i.test(name))
  .sort((a,b)=>a.localeCompare(b));
}

export function ensureMigrationsTable(db){
 db.exec(`
  CREATE TABLE IF NOT EXISTS d1_migrations (
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   name TEXT NOT NULL UNIQUE,
   applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
 `);
}

export function applyMigrationFiles(db,files,{skipApplied=true}={}){
 db.exec('PRAGMA foreign_keys = ON;');
 ensureMigrationsTable(db);
 const appliedRows=db.prepare('SELECT name FROM d1_migrations').all();
 const alreadyApplied=new Set(appliedRows.map(r=>r.name));
 const newlyApplied=[];
 const skipped=[];

 for(const item of files){
  if(skipApplied&&alreadyApplied.has(item.name)){
   skipped.push(item.name);
   continue;
  }
  const sql=typeof item.sql==='string'?item.sql:readFileSync(item.path,'utf8');
  const hasExplicitTx=/\b(?:BEGIN|COMMIT|ROLLBACK)\b/i.test(sql);
  try{
   if(!hasExplicitTx)db.exec('BEGIN;');
   db.exec(sql);
   db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(item.name);
   if(!hasExplicitTx)db.exec('COMMIT;');
   newlyApplied.push(item.name);
  }catch(error){
   if(!hasExplicitTx){
    try{db.exec('ROLLBACK;');}catch{
     // Already rolled back by SQLite
    }
   }
   const err=new Error(`migration_failed:${item.name}:${error instanceof Error?error.message:String(error)}`);
   err.migration=item.name;
   err.cause=error;
   throw err;
  }
 }
 return {newlyApplied,skipped,totalApplied:alreadyApplied.size+newlyApplied.length};
}

export function applyMigrationDirectory(db,dirPath,{limit=null,skipApplied=true}={}){
 const names=listSqlMigrations(dirPath);
 const selected=limit===null?names:names.slice(0,limit);
 const files=selected.map(name=>({name,path:join(dirPath,name)}));
 return applyMigrationFiles(db,files,{skipApplied});
}

function tableSet(db){
 return new Set(
  db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name)
 );
}

export function auditDatabaseIntegrity(db,{kind='game'}={}){
 const violations=[];
 const checks=[];
 const tables=tableSet(db);

 // 1. Native SQLite integrity_check
 const icRows=db.prepare('PRAGMA integrity_check').all();
 const icOk=icRows.length===1&&String(icRows[0]?.integrity_check||'').toLowerCase()==='ok';
 checks.push({name:'sqlite_integrity_check',ok:icOk});
 if(!icOk){
  violations.push({code:'sqlite_integrity_check_failed',detail:icRows});
 }

 // 2. Native SQLite foreign_key_check
 const fkRows=db.prepare('PRAGMA foreign_key_check').all();
 checks.push({name:'sqlite_foreign_key_check',ok:fkRows.length===0,count:fkRows.length});
 if(fkRows.length>0){
  violations.push({code:'foreign_key_violation',count:fkRows.length,sample:fkRows.slice(0,5)});
 }

 // 3. Strict game vs support DB separation
 const supportTables=[...tables].filter(t=>t.startsWith('support_'));
 const gameCoreTables=['world_state','generated_players','economic_transactions','player_signed_contracts'].filter(t=>tables.has(t));
 if(kind==='game'){
  const sepOk=supportTables.length===0;
  checks.push({name:'game_support_db_separation',ok:sepOk});
  if(!sepOk)violations.push({code:'support_tables_in_game_db',tables:supportTables});
 }else if(kind==='support'||kind==='support-recovery'){
  const sepOk=gameCoreTables.length===0;
  checks.push({name:'support_game_db_separation',ok:sepOk});
  if(!sepOk)violations.push({code:'game_tables_in_support_db',tables:gameCoreTables});
 }

 if(kind!=='game'){
  return {
   ok:violations.length===0,
   kind,
   runtimeLayer:'local-sqlite-node',
   replacesMiniflareD1:false,
   tableCount:tables.size,
   checks,
   violations
  };
 }

 // 4. World singleton invariant
 if(tables.has('world_state')){
  const worlds=db.prepare('SELECT id, schema_version, generation, revision, season_number, day, phase FROM world_state').all();
  const validWorld=worlds.length===1
   &&worlds[0].id===1
   &&worlds[0].schema_version===1
   &&UUID_V4_RE.test(String(worlds[0].generation||''))
   &&Number.isInteger(worlds[0].revision)&&worlds[0].revision>=0
   &&Number.isInteger(worlds[0].day)&&worlds[0].day>=0&&worlds[0].day<=56;
  checks.push({name:'world_singleton_invariant',ok:validWorld});
  if(!validWorld)violations.push({code:'invalid_world_singleton',rows:worlds});
 }

 // 5. Orphan contracts, active contract uniqueness & temporal/monetary sanity
 if(tables.has('player_signed_contracts')&&tables.has('generated_players')){
  const orphanContracts=db.prepare(`
   SELECT c.id, c.player_id, c.club_key
   FROM player_signed_contracts c
   LEFT JOIN generated_players p ON p.id = c.player_id
   WHERE p.id IS NULL
  `).all();
  checks.push({name:'no_orphan_player_contracts',ok:orphanContracts.length===0,count:orphanContracts.length});
  if(orphanContracts.length>0){
   violations.push({code:'orphan_player_contract',count:orphanContracts.length,sample:orphanContracts.slice(0,5)});
  }

  const invalidClubContracts=db.prepare('SELECT id, club_key FROM player_signed_contracts').all()
   .filter(r=>!CLUB_ID_RE.test(String(r.club_key||'')));
  checks.push({name:'valid_contract_club_keys',ok:invalidClubContracts.length===0,count:invalidClubContracts.length});
  if(invalidClubContracts.length>0){
   violations.push({code:'invalid_contract_club_key',count:invalidClubContracts.length,sample:invalidClubContracts.slice(0,5)});
  }

  const dupActive=db.prepare(`
   SELECT player_id, COUNT(*) AS active_count
   FROM player_signed_contracts
   WHERE closed_tick IS NULL
   GROUP BY player_id
   HAVING COUNT(*) > 1
  `).all();
  checks.push({name:'single_active_contract_per_player',ok:dupActive.length===0,count:dupActive.length});
  if(dupActive.length>0){
   violations.push({code:'duplicate_active_player_contract',count:dupActive.length,sample:dupActive.slice(0,5)});
  }

  const badTerms=db.prepare(`
   SELECT id, start_tick, scheduled_end_tick, duration_seasons, annual_salary_cc, minimum_cc
   FROM player_signed_contracts
   WHERE scheduled_end_tick <= start_tick
      OR duration_seasons < 1 OR duration_seasons > 3
      OR annual_salary_cc <= 0
      OR annual_salary_cc < minimum_cc
  `).all();
  checks.push({name:'valid_contract_terms',ok:badTerms.length===0,count:badTerms.length});
  if(badTerms.length>0){
   violations.push({code:'invalid_contract_terms',count:badTerms.length,sample:badTerms.slice(0,5)});
  }
 }

 // 6. Economic ledger double-entry & conservation checks
 if(tables.has('economic_transactions')&&tables.has('economic_entries')&&tables.has('economic_accounts')){
  const unbalancedTx=db.prepare(`
   SELECT t.id, COUNT(e.line_no) AS entry_count, COALESCE(SUM(e.amount_cc), 0) AS net_amount
   FROM economic_transactions t
   LEFT JOIN economic_entries e ON e.transaction_id = t.id
   GROUP BY t.id
   HAVING COUNT(e.line_no) < 2 OR COALESCE(SUM(e.amount_cc), 0) != 0
  `).all();
  checks.push({name:'economic_double_entry_balanced',ok:unbalancedTx.length===0,count:unbalancedTx.length});
  if(unbalancedTx.length>0){
   violations.push({code:'unbalanced_economic_transaction',count:unbalancedTx.length,sample:unbalancedTx.slice(0,5)});
  }

  const orphanEntries=db.prepare(`
   SELECT e.transaction_id, e.line_no, e.account_id
   FROM economic_entries e
   LEFT JOIN economic_transactions t ON t.id = e.transaction_id
   LEFT JOIN economic_accounts a ON a.id = e.account_id
   WHERE t.id IS NULL OR a.id IS NULL
  `).all();
  checks.push({name:'no_orphan_economic_entries',ok:orphanEntries.length===0,count:orphanEntries.length});
  if(orphanEntries.length>0){
   violations.push({code:'orphan_economic_entry',count:orphanEntries.length,sample:orphanEntries.slice(0,5)});
  }

  const globalSumRow=db.prepare('SELECT COALESCE(SUM(amount_cc), 0) AS total FROM economic_entries').get();
  const globalZero=Number(globalSumRow?.total||0)===0;
  checks.push({name:'economic_global_conservation',ok:globalZero,total:Number(globalSumRow?.total||0)});
  if(!globalZero){
   violations.push({code:'economic_conservation_broken',total:Number(globalSumRow?.total||0)});
  }

  const dupBusinessKeys=db.prepare(`
   SELECT business_key, COUNT(*) AS c
   FROM economic_transactions
   GROUP BY business_key
   HAVING COUNT(*) > 1
  `).all();
  checks.push({name:'unique_economic_business_keys',ok:dupBusinessKeys.length===0,count:dupBusinessKeys.length});
  if(dupBusinessKeys.length>0){
   violations.push({code:'duplicate_economic_business_key',count:dupBusinessKeys.length,sample:dupBusinessKeys.slice(0,5)});
  }
 }

 // 7. Sporting schedule integrity (no self-matches, valid days & clubs)
 if(tables.has('season_match_slots')){
  const selfMatches=db.prepare(`
   SELECT match_id, competition_id, scheduled_day, home_club_id, away_club_id
   FROM season_match_slots
   WHERE home_club_id = away_club_id
  `).all();
  checks.push({name:'no_self_matches',ok:selfMatches.length===0,count:selfMatches.length});
  if(selfMatches.length>0){
   violations.push({code:'sporting_self_match',count:selfMatches.length,sample:selfMatches.slice(0,5)});
  }

  const invalidMatchDays=db.prepare(`
   SELECT match_id, scheduled_day
   FROM season_match_slots
   WHERE scheduled_day < 1 OR scheduled_day > 56
  `).all();
  checks.push({name:'valid_match_sporting_days',ok:invalidMatchDays.length===0,count:invalidMatchDays.length});
  if(invalidMatchDays.length>0){
   violations.push({code:'invalid_match_sporting_day',count:invalidMatchDays.length,sample:invalidMatchDays.slice(0,5)});
  }

  const badMatchClubs=db.prepare('SELECT match_id, home_club_id, away_club_id FROM season_match_slots').all()
   .filter(r=>!CLUB_ID_RE.test(String(r.home_club_id||''))||!CLUB_ID_RE.test(String(r.away_club_id||'')));
  checks.push({name:'valid_match_club_ids',ok:badMatchClubs.length===0,count:badMatchClubs.length});
  if(badMatchClubs.length>0){
   violations.push({code:'invalid_match_club_id',count:badMatchClubs.length,sample:badMatchClubs.slice(0,5)});
  }
 }

 return {
  ok:violations.length===0,
  kind,
  runtimeLayer:'local-sqlite-node',
  replacesMiniflareD1:false,
  tableCount:tables.size,
  checks,
  violations
 };
}

export function verifyMigrationSafety({root=ROOT}={}){
 const started=Date.now();
 const workDir=mkdtempSync(join(tmpdir(),'fc-db-integrity-'));
 const gameDir=join(root,'backend','migrations');
 const supportDir=join(root,'backend','support-migrations');
 const recoveryDir=join(root,'backend','support-recovery-migrations');
 const scenarios=[];

 try{
  // Scenario A: Game DB fresh empty install + already-applied resume
  const freshPath=assertSafeTestDbPath(join(workDir,'game-fresh.sqlite'));
  const freshDb=new DatabaseSync(freshPath);
  freshDb.exec('PRAGMA synchronous = OFF; PRAGMA journal_mode = MEMORY;');
  try{
   const applied=applyMigrationDirectory(freshDb,gameDir);
   const worldBefore=freshDb.prepare('SELECT generation, revision FROM world_state WHERE id=1').get();
   const reapply=applyMigrationDirectory(freshDb,gameDir,{skipApplied:true});
   const worldAfter=freshDb.prepare('SELECT generation, revision FROM world_state WHERE id=1').get();
   const audit=auditDatabaseIntegrity(freshDb,{kind:'game'});
   const resumeOk=reapply.newlyApplied.length===0
    &&reapply.skipped.length===applied.newlyApplied.length
    &&worldBefore.generation===worldAfter.generation
    &&worldBefore.revision===worldAfter.revision;
   scenarios.push({
    name:'game_db_fresh_and_resume',
    ok:audit.ok&&resumeOk,
    migrationsApplied:applied.newlyApplied.length,
    resumedSkipped:reapply.skipped.length,
    tableCount:audit.tableCount,
    violations:audit.violations
   });
  }finally{freshDb.close();}

  // Scenario B: Game DB populated upgrade (apply first 45 migrations, seed valid rows, apply remaining)
  const upgradePath=assertSafeTestDbPath(join(workDir,'game-upgrade.sqlite'));
  const upgradeDb=new DatabaseSync(upgradePath);
  upgradeDb.exec('PRAGMA synchronous = OFF; PRAGMA journal_mode = MEMORY;');
  try{
   const allNames=listSqlMigrations(gameDir);
   const splitIdx=Math.min(45,Math.max(1,allNames.length-10));
   const phase1=applyMigrationDirectory(upgradeDb,gameDir,{limit:splitIdx});
   const world=upgradeDb.prepare('SELECT generation FROM world_state WHERE id=1').get();
   const draftId='11111111-1111-4111-8111-111111111111';
   upgradeDb.prepare(`
    INSERT INTO player_accounts(id,email_normalized,password_verifier,username,status,email_verified_at,created_at,updated_at)
    VALUES('upg-acc-1','upg@example.invalid','synthetic-hash','UpgradeUser01','active',100,100,100)
   `).run();
   upgradeDb.prepare(`
    INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
    VALUES(?,?,0,'upg-acc-1','{}','[]',1,'upgrade-seed','committed',100,200,150)
   `).run(draftId,world.generation);
   upgradeDb.prepare(`
    INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at)
    VALUES(101,?,?,0,'{"first_name":"Test","last_name":"Player"}',100)
   `).run(draftId,world.generation);
   const phase2=applyMigrationDirectory(upgradeDb,gameDir,{skipApplied:true});
   const preservedAccount=upgradeDb.prepare("SELECT id, username FROM player_accounts WHERE id='upg-acc-1'").get();
   const preservedPlayer=upgradeDb.prepare('SELECT id, world_generation FROM generated_players WHERE id=101').get();
   const audit=auditDatabaseIntegrity(upgradeDb,{kind:'game'});
   const preservedOk=preservedAccount?.username==='UpgradeUser01'
    &&preservedPlayer?.id===101
    &&preservedPlayer?.world_generation===world.generation
    &&phase1.newlyApplied.length+phase2.newlyApplied.length===allNames.length;
   scenarios.push({
    name:'game_db_populated_upgrade',
    ok:audit.ok&&preservedOk,
    phase1Migrations:phase1.newlyApplied.length,
    phase2Migrations:phase2.newlyApplied.length,
    preservedOk,
    violations:audit.violations
   });
  }finally{upgradeDb.close();}

  // Scenario C: Support DB isolated install (strictly separate from game DB)
  const supportPath=assertSafeTestDbPath(join(workDir,'support-fresh.sqlite'));
  const supportDb=new DatabaseSync(supportPath);
  supportDb.exec('PRAGMA synchronous = OFF; PRAGMA journal_mode = MEMORY;');
  try{
   const applied=applyMigrationDirectory(supportDb,supportDir);
   const audit=auditDatabaseIntegrity(supportDb,{kind:'support'});
   scenarios.push({
    name:'support_db_isolated_install',
    ok:audit.ok,
    migrationsApplied:applied.newlyApplied.length,
    tableCount:audit.tableCount,
    violations:audit.violations
   });
  }finally{supportDb.close();}

  // Scenario D: Support Recovery DB isolated install
  if(existsSync(recoveryDir)){
   const recPath=assertSafeTestDbPath(join(workDir,'support-recovery.sqlite'));
   const recDb=new DatabaseSync(recPath);
   try{
    const applied=applyMigrationDirectory(recDb,recoveryDir);
    const audit=auditDatabaseIntegrity(recDb,{kind:'support-recovery'});
    scenarios.push({
     name:'support_recovery_db_isolated_install',
     ok:audit.ok,
     migrationsApplied:applied.newlyApplied.length,
     tableCount:audit.tableCount,
     violations:audit.violations
    });
   }finally{recDb.close();}
  }

  const ok=scenarios.every(s=>s.ok);
  return {
   status:ok?'PASS':'FAIL',
   ok,
   runtimeLayer:'local-sqlite-node',
   replacesMiniflareD1:false,
   isolatedTempDir:workDir,
   cleanedUp:true,
   durationMs:Date.now()-started,
   scenarios
  };
 }finally{
  rmSync(workDir,{recursive:true,force:true});
 }
}

const isMain=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(isMain){
 const jsonMode=process.argv.includes('--json');
 const result=verifyMigrationSafety();
 if(jsonMode){
  console.log(JSON.stringify(result,null,2));
 }else{
  console.log(`DB_INTEGRITY_CHECK | status=${result.status} | layer=${result.runtimeLayer} | duration=${(result.durationMs/1000).toFixed(2)}s`);
  for(const s of result.scenarios){
   console.log(`  [${s.ok?'PASS':'FAIL'}] ${s.name} (migrations=${s.migrationsApplied??(s.phase1Migrations+s.phase2Migrations)} tables=${s.tableCount??'-'})`);
   if(!s.ok&&s.violations?.length)console.log(`    Violations: ${JSON.stringify(s.violations)}`);
  }
  console.log('Note: Local SQLite verification does NOT replace Miniflare/Worker D1 runtime tests.');
 }
 process.exit(result.ok?0:1);
}
