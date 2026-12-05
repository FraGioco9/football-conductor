import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readOrderedTrainingSnapshot as read} from '../src/ordered-training-snapshot-reader.ts';
import {trainingSnapshotScopeInput,type TrainingSnapshotRow} from '../src/ordered-training-snapshot-scope.ts';
import type {Database,Statement,SqlResult} from '../src/database.ts';
const g='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',base='a'.repeat(64);
const b={generation:g,season:1,day:8,sourceRevision:10};
const event=JSON.stringify(['progression-daily-v1',g,1,8]);
const row:TrainingSnapshotRow={event_id:event,generation:g,destination_tick:7,source_revision:10,operation_watermark:1,training_revisions_json:'{"IT-1":0}',policy_version:'daily-training-snapshot-v2'};
const digest=async(v:unknown)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))).toString('hex');
const fail=/ordered_training_snapshot_evidence_unavailable/;
async function fixture(){
 const s=new DatabaseSync(':memory:');
 s.exec(`CREATE TABLE world_state(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT,revision INTEGER,season_number INTEGER,day INTEGER,phase TEXT);
 CREATE TABLE progression_daily_events(event_id TEXT PRIMARY KEY,generation TEXT,season INTEGER,day INTEGER,source_revision INTEGER,phase TEXT,scope_hash TEXT,expected_count INTEGER);
 CREATE TABLE player_contract_clock_epochs(generation TEXT PRIMARY KEY,first_tick INTEGER,baseline_revision INTEGER,baseline_digest TEXT,recorded_at_ms INTEGER,policy_version TEXT);
 CREATE TABLE pc_daily_training_snapshot_pins(event_id TEXT PRIMARY KEY,generation TEXT,destination_tick INTEGER,source_revision INTEGER,operation_watermark INTEGER,training_revisions_json TEXT,policy_version TEXT);
 CREATE TABLE player_contract_clock_operations(generation TEXT,operation_order INTEGER,observed_tick INTEGER,world_revision INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_completions(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_obligations(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE club_training_revisions(generation TEXT,club_key TEXT,revision INTEGER,world_revision INTEGER,PRIMARY KEY(generation,club_key,revision));`);
 const ins=(sql:string,...args:(string|number)[])=>s.prepare(sql).run(...args);
 ins("INSERT INTO world_state VALUES(1,?,10,1,7,'active')",g);
 ins("INSERT INTO progression_daily_events VALUES(?,?,1,8,10,'Pending',?,1)",event,g,await digest(trainingSnapshotScopeInput(base,b,row)));
 ins("INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,1,'contract-clock-v2')",g,base);
 ins('INSERT INTO pc_daily_training_snapshot_pins VALUES(?,?,?,?,?,?,?)',...Object.values(row));
 const op=(n:number,tick=6,rev=10,generation=g)=>{ins('INSERT INTO player_contract_clock_operations VALUES(?,?,?,?)',generation,n,tick,rev);ins('INSERT INTO pc_clock_fact_completions VALUES(?,?)',generation,n);ins('INSERT INTO pc_clock_fact_obligations VALUES(?,?)',generation,n)};
 op(1);ins('INSERT INTO club_training_revisions VALUES(?,?,0,10)',g,'IT-1');
 // Actual SQLite executes the exact reader/guard SQL; only the D1 transport is replaced.
 function stmt(sql:string,args:unknown[]=[]):Statement{
  return {bind:(...next)=>stmt(sql,next),first:async<T>()=>(s.prepare(sql).get(...args as never[])??null) as T|null,
   run:async<T>()=>({results:[] as T[],meta:{changes:Number(s.prepare(sql).run(...args as never[]).changes)}}),
   all:async<T>()=>({results:s.prepare(sql).all(...args as never[]) as T[],meta:{changes:0}})};
 }
 const db:Database={prepare:sql=>stmt(sql),batch:async(statements)=>{s.exec('BEGIN');try{const results:SqlResult[]= [];for(const st of statements)results.push(await st.run());s.exec('COMMIT');return results}catch(e){s.exec('ROLLBACK');throw e}}};
 return {s,db,op,ins,close:()=>s.close()};
}
for(const phase of ['Pending','Frozen','Processing','Reconciliation','Completed'])test('persisted pin and same-batch guard survive later facts in '+phase,async()=>{
 const f=await fixture();try{
  const before=await read(f.db,b,base);assert.equal(before.pin.operationWatermark,1);assert.deepEqual(before.pin.revisions,[['IT-1',0]]);
  f.ins('UPDATE progression_daily_events SET phase=?',phase);f.op(2);f.op(1,6,10,other);f.ins('INSERT INTO club_training_revisions VALUES(?,?,1,10)',g,'IT-1');f.ins('INSERT INTO club_training_revisions VALUES(?,?,0,10)',g,'IT-2');
  const after=await read(f.db,b,base);assert.deepEqual(after.pin,before.pin);assert.equal(after.scopeHash,before.scopeHash);await f.db.batch(before.guards);
 }finally{f.close()}
});
for(const [name,sql] of [
 ['missing pin','DELETE FROM pc_daily_training_snapshot_pins'],['missing header','DELETE FROM progression_daily_events'],['stale world','UPDATE world_state SET revision=11'],['wrong destination','UPDATE pc_daily_training_snapshot_pins SET destination_tick=8'],['missing completion','DELETE FROM pc_clock_fact_completions'],['missing obligation','DELETE FROM pc_clock_fact_obligations'],['gap','DELETE FROM player_contract_clock_operations'],['future prefix','UPDATE player_contract_clock_operations SET observed_tick=7'],['future revision','UPDATE player_contract_clock_operations SET world_revision=11'],['missing config','DELETE FROM club_training_revisions'],['future config','UPDATE club_training_revisions SET world_revision=11'],['changed scope',"UPDATE progression_daily_events SET scope_hash='wrong'"],['corrupt epoch',"UPDATE player_contract_clock_epochs SET baseline_digest='wrong'"],['different valid epoch',"UPDATE player_contract_clock_epochs SET recorded_at_ms=2"],['changed map',"UPDATE pc_daily_training_snapshot_pins SET training_revisions_json='{}'"]])test('guard rejects '+name,async()=>{
 const f=await fixture();try{const e=await read(f.db,b,base);f.s.exec(sql);await assert.rejects(f.db.batch(e.guards));if(name!=='different valid epoch')await assert.rejects(read(f.db,b,base),fail)}finally{f.close()}
});
test('no fallback to a wrong base scope or stale event',async()=>{const f=await fixture();try{await assert.rejects(read(f.db,b,'b'.repeat(64)),fail);await assert.rejects(read(f.db,{...b,day:9},base),fail)}finally{f.close()}});
test('zero watermark and empty configuration map are valid, later first operation is irrelevant',async()=>{
 const f=await fixture();try{
  const zero={...row,operation_watermark:0,training_revisions_json:'{}'};
  f.s.exec('DELETE FROM pc_clock_fact_completions; DELETE FROM pc_clock_fact_obligations; DELETE FROM player_contract_clock_operations; DELETE FROM club_training_revisions; UPDATE pc_daily_training_snapshot_pins SET operation_watermark=0,training_revisions_json=\'{}\'');
  f.ins('UPDATE progression_daily_events SET scope_hash=?',await digest(trainingSnapshotScopeInput(base,b,zero)));
  const e=await read(f.db,b,base);assert.equal(e.pin.operationWatermark,0);assert.deepEqual(e.pin.revisions,[]);f.op(1);await f.db.batch(e.guards);
 }finally{f.close()}
});
test('pinned prefix rejects order regression even with complete rows',async()=>{
 const f=await fixture();try{
  f.op(2,5,10);f.s.exec('UPDATE pc_daily_training_snapshot_pins SET operation_watermark=2');
  f.ins('UPDATE progression_daily_events SET scope_hash=?',await digest(trainingSnapshotScopeInput(base,b,{...row,operation_watermark:2})));
  await assert.rejects(read(f.db,b,base),fail);
 }finally{f.close()}
});
test('a revision from another generation cannot satisfy pinned configuration',async()=>{
 const f=await fixture();try{f.ins('UPDATE club_training_revisions SET generation=?',other);await assert.rejects(read(f.db,b,base),fail)}finally{f.close()}
});
for(const day of [1,56])test('destination boundary D'+day+' and rejection after day entry',async()=>{
 const f=await fixture();try{
  const boundary={...b,day},id=JSON.stringify(['progression-daily-v1',g,1,day]);
  const changed={...row,event_id:id,destination_tick:day-1};
  f.ins('UPDATE world_state SET day=?,phase=?',day-1,day===1?'preparing':'active');
  f.ins('UPDATE progression_daily_events SET event_id=?,day=?,scope_hash=?',id,day,await digest(trainingSnapshotScopeInput(base,boundary,changed)));
  f.ins('UPDATE pc_daily_training_snapshot_pins SET event_id=?,destination_tick=?',id,day-1);
  f.ins('UPDATE player_contract_clock_operations SET observed_tick=?',day===1?0:54);
  const e=await read(f.db,boundary,base);assert.equal(e.pin.destinationTick,day-1);
  f.ins("UPDATE world_state SET day=?,phase='active',revision=11",day);await assert.rejects(f.db.batch(e.guards));await assert.rejects(read(f.db,boundary,base),fail);
 }finally{f.close()}
});
