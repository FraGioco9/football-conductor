import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {prepareOrderedDailyManifestHeader as prepare,type CertifiedHeaderSource} from '../src/domain/progression/ordered-daily-manifest-header.ts';
import {abortUnless} from '../src/atomic-guard.ts';
import type {Database,Statement,SqlResult} from '../src/database.ts';
const generation='00000000-0000-4000-8000-000000000001';
const digest=(c:string)=>c.repeat(64);
const snapshot={generation,participants_hash:digest('a'),rules_hash:digest('b'),snapshot_json:'{"participantsHash":"'+digest('a')+'","rulesHash":"'+digest('b')+'"}'};
const pin={rulesetVersion:'v1',keyVersion:'test-key',keyCheck:digest('c'),rulesetHash:digest('d')};
const fixture=(recursive:number,activate=true,n=2,day=8)=>{
 const s=new DatabaseSync(':memory:');
 s.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers='+recursive);
 s.exec(`CREATE TABLE world_state(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT,revision INTEGER,season_number INTEGER,day INTEGER,phase TEXT);
 CREATE TABLE seasons(season_number INTEGER PRIMARY KEY,generation TEXT,participants_hash TEXT,rules_hash TEXT,snapshot_json TEXT);
 CREATE TABLE opening_world_staging(id INTEGER PRIMARY KEY);
 CREATE TABLE generated_players(id INTEGER PRIMARY KEY,entry_season INTEGER,payload_json TEXT);
 CREATE TABLE player_progression_state(player_id INTEGER PRIMARY KEY,baseline_world_generation TEXT,ruleset_version TEXT,draw_key_version TEXT,key_check TEXT,ruleset_hash TEXT);
 CREATE TABLE player_contract_clock_epochs(generation TEXT PRIMARY KEY,first_tick INTEGER,baseline_revision INTEGER,baseline_digest TEXT,recorded_at_ms INTEGER,policy_version TEXT);
 CREATE TABLE player_contract_clock_operations(generation TEXT,operation_order INTEGER,observed_tick INTEGER,world_revision INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_completions(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_obligations(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE club_training_revisions(generation TEXT,club_key TEXT,revision INTEGER,world_revision INTEGER,PRIMARY KEY(generation,club_key,revision));`);
 const ins=(sql:string,...args:(string|number)[])=>s.prepare(sql).run(...args);
 ins('INSERT INTO world_state VALUES(1,?,10,1,?,?)',generation,day-1,day===1?'preparing':'active');
 ins('INSERT INTO seasons VALUES(1,?,?,?,?)',generation,snapshot.participants_hash,snapshot.rules_hash,snapshot.snapshot_json);
 ins("INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,1,'contract-clock-v2')",generation,digest('e'));
 for(let i=1;i<=n;i++)ins('INSERT INTO generated_players VALUES(?,1,?)',i,'{"career_status":"active"}');
 ins('INSERT INTO generated_players VALUES(?,2,?)',n+1,'{"career_status":"active"}');
 ins('INSERT INTO generated_players VALUES(?,1,?)',n+2,'{"career_status":"retired"}');
 // Execute the immutable real 0061 header/pin DDL prefix; other F4 tables
 // are outside this isolated header-only rehearsal.
 const migration=readFileSync(new URL('../migrations/0061_progression_daily_event_storage.sql',import.meta.url),'utf8');
 const split=migration.indexOf('CREATE TABLE progression_daily_manifest (');
 assert.ok(split>0);const headerDdl=migration.slice(0,split);
 assert.equal(createHash('sha256').update(headerDdl).digest('hex'),'059bf040bef629e22ce55eda822ec4a476870c0f8dde10708b22dcdda2ddb5af');
 s.exec(headerDdl);
 s.exec(readFileSync(new URL('../migrations/0065_daily_training_snapshot_storage.sql',import.meta.url),'utf8'));
 if(activate)s.exec(readFileSync(new URL('./fixtures/ordered-training-snapshot-admission.REVIEW.sql',import.meta.url),'utf8'));
 function statement(sql:string,args:unknown[]=[]):Statement{
  return {bind:(...next)=>statement(sql,next),first:async<T>()=>(s.prepare(sql).get(...args as never[])??null) as T|null,
   run:async<T>()=>({results:[] as T[],meta:{changes:Number(s.prepare(sql).run(...args as never[]).changes)}}),
   all:async<T>()=>({results:s.prepare(sql).all(...args as never[]) as T[],meta:{changes:0}})};
 }
 // Real SQLite transactions. SELECT through all(), mutations through run().
 const db:Database={prepare:sql=>statement(sql),batch:async(sts)=>{s.exec('BEGIN');try{const results:SqlResult[]=[];for(const st of sts){try{results.push(await st.all())}catch(e){throw e}}s.exec('COMMIT');return results}catch(e){s.exec('ROLLBACK');throw e}}};
 const source:CertifiedHeaderSource={boundary:{generation,season:1,day,sourceRevision:10},baseScopeHash:digest('f'),snapshot,generationPin:pin,guards:[
  abortUnless(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=10 AND season_number=1 AND day=? AND phase=?',[generation,day-1,day===1?'preparing':'active']),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM opening_world_staging)',[]),
  abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM generated_players p JOIN world_state w ON w.id=1 WHERE p.entry_season<=w.season_number AND COALESCE(json_extract(p.payload_json,'$.career_status'),'') NOT IN ('active','retired'))`,[])
 ]};
 const op=(n:number)=>{ins('INSERT INTO player_contract_clock_operations VALUES(?,?,?,10)',generation,n,Math.max(0,day-2));ins('INSERT INTO pc_clock_fact_completions VALUES(?,?)',generation,n);ins('INSERT INTO pc_clock_fact_obligations VALUES(?,?)',generation,n)};
 const counts=()=>['progression_generation_pins','progression_daily_events','pc_daily_training_snapshot_pins'].map(t=>Number(s.prepare('SELECT COUNT(*) AS n FROM '+t).get()!.n));
 return {s,db,source,ins,op,counts,close:()=>s.close()};
};
for(const mode of [0,1]){
 test('full F4 header and rules pin + snapshot, retries preserve scope '+mode,async()=>{const f=fixture(mode);try{
  f.op(1);const p=await prepare(f.db,f.source);assert.equal(p.kind,'fresh');assert.equal(p.expectedCount,2);assert.deepEqual(f.counts(),[0,0,0]);await f.db.batch(p.statements);assert.deepEqual(f.counts(),[1,1,1]);
  f.op(2);f.ins('INSERT INTO club_training_revisions VALUES(?,?,0,10)',generation,'IT-1');const retry=await prepare(f.db,f.source);assert.equal(retry.kind,'existing');assert.equal(retry.scopeHash,p.scopeHash);await f.db.batch(retry.statements);assert.deepEqual(f.counts(),[1,1,1]);
 }finally{f.close()}});
 test('zero eligible population still requires snapshot '+mode,async()=>{const f=fixture(mode,true,0);try{const p=await prepare(f.db,f.source);assert.equal(p.expectedCount,0);await f.db.batch(p.statements);assert.deepEqual(f.counts(),[1,1,1]);}finally{f.close()}});
 test('inert trigger rollback includes generation pin '+mode,async()=>{const f=fixture(mode,false,0);try{const p=await prepare(f.db,f.source);await assert.rejects(f.db.batch(p.statements));assert.deepEqual(f.counts(),[0,0,0]);}finally{f.close()}});
 for(const [label,sql] of [['population','UPDATE generated_players SET payload_json=\'{"career_status":"retired"}\' WHERE id=1'],['season bytes',"UPDATE seasons SET snapshot_json='{}'"],['world','UPDATE world_state SET revision=11'],['opening staging','INSERT INTO opening_world_staging VALUES(1)']])test('atomic rollback on changed '+label+' '+mode,async()=>{const f=fixture(mode);try{const p=await prepare(f.db,f.source);f.s.exec(sql);await assert.rejects(f.db.batch(p.statements));assert.deepEqual(f.counts(),[0,0,0]);}finally{f.close()}});
 test('operation before batch forces new plan '+mode,async()=>{const f=fixture(mode);try{const p=await prepare(f.db,f.source);f.op(1);await assert.rejects(f.db.batch(p.statements));assert.deepEqual(f.counts(),[0,0,0]);const next=await prepare(f.db,f.source);assert.notEqual(next.scopeHash,p.scopeHash);await f.db.batch(next.statements);assert.deepEqual(f.counts(),[1,1,1]);}finally{f.close()}});
 test('generation pin mismatch blocks header, preserves prior pin '+mode,async()=>{const f=fixture(mode);try{f.ins('INSERT INTO progression_generation_pins VALUES(?,?,?,?,?)',generation,'wrong',pin.keyVersion,pin.keyCheck,pin.rulesetHash);const p=await prepare(f.db,f.source);await assert.rejects(f.db.batch(p.statements));assert.deepEqual(f.counts(),[1,0,0]);}finally{f.close()}});
 test('prior initialization mismatch blocks all writes '+mode,async()=>{const f=fixture(mode);try{f.ins('INSERT INTO player_progression_state VALUES(?,?,?,?,?,?)',1,generation,'wrong',pin.keyVersion,pin.keyCheck,pin.rulesetHash);const p=await prepare(f.db,f.source);await assert.rejects(f.db.batch(p.statements));assert.deepEqual(f.counts(),[0,0,0]);}finally{f.close()}});
 test('prior unpinned legacy header does not silently upgrade '+mode,async()=>{const f=fixture(mode,false);try{f.ins('INSERT INTO progression_generation_pins VALUES(?,?,?,?,?)',generation,pin.rulesetVersion,pin.keyVersion,pin.keyCheck,pin.rulesetHash);f.ins('INSERT INTO progression_daily_events(event_id,generation,season,day,source_revision,scope_hash,expected_count,source_snapshot_json,source_participants_hash,source_rules_hash) VALUES(?,?,1,8,10,?,2,?,?,?)',JSON.stringify(['progression-daily-v1',generation,1,8]),generation,digest('f'),snapshot.snapshot_json,snapshot.participants_hash,snapshot.rules_hash);await assert.rejects(prepare(f.db,f.source));assert.deepEqual(f.counts(),[1,1,0]);}finally{f.close()}});
 for(const day of [1,56])test('destination D'+day+' '+mode,async()=>{const f=fixture(mode,true,1,day);try{const p=await prepare(f.db,f.source);await f.db.batch(p.statements);assert.equal(f.s.prepare('SELECT destination_tick FROM pc_daily_training_snapshot_pins').get()!.destination_tick,day-1);assert.deepEqual(f.counts(),[1,1,1]);}finally{f.close()}});
}
