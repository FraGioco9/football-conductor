import test,{describe} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareTrainingSnapshotAdmission as prepare} from '../src/ordered-training-snapshot-admission.ts';
import {DatabaseSync} from 'node:sqlite';
import type {Database,Statement,SqlResult} from '../src/database.ts';
const g='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',base='a'.repeat(64);
const b={generation:g,season:1,day:8,sourceRevision:10};
for(const recursive of [0,1])describe('R3 snapshot admission recursive_triggers='+recursive,()=>{
async function fixture(activate=true){
 const s=new DatabaseSync(':memory:');
 s.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers='+recursive);
 s.exec(`CREATE TABLE world_state(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT,revision INTEGER,season_number INTEGER,day INTEGER,phase TEXT);
 CREATE TABLE progression_daily_events(event_id TEXT PRIMARY KEY,generation TEXT,season INTEGER,day INTEGER,source_revision INTEGER,phase TEXT,scope_hash TEXT,expected_count INTEGER);
 CREATE TABLE player_contract_clock_epochs(generation TEXT PRIMARY KEY,first_tick INTEGER,baseline_revision INTEGER,baseline_digest TEXT,recorded_at_ms INTEGER,policy_version TEXT);

 CREATE TABLE player_contract_clock_operations(generation TEXT,operation_order INTEGER,observed_tick INTEGER,world_revision INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_completions(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_obligations(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE club_training_revisions(generation TEXT,club_key TEXT,revision INTEGER,world_revision INTEGER,PRIMARY KEY(generation,club_key,revision));`);
 const ins=(sql:string,...args:(string|number)[])=>s.prepare(sql).run(...args);
 ins("INSERT INTO world_state VALUES(1,?,10,1,7,'active')",g);

 ins("INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,1,'contract-clock-v2')",g,base);
 s.exec(readFileSync(new URL('../migrations/0065_daily_training_snapshot_storage.sql',import.meta.url),'utf8'));
 if(activate)s.exec(readFileSync(new URL('./fixtures/ordered-training-snapshot-admission.REVIEW.sql',import.meta.url),'utf8'));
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
const header=(db:Database,scope:string,count=1,boundary=b)=>db.prepare("INSERT INTO progression_daily_events VALUES(?,?,?,?,?,'Pending',?,?)").bind(JSON.stringify(['progression-daily-v1',boundary.generation,boundary.season,boundary.day]),boundary.generation,boundary.season,boundary.day,boundary.sourceRevision,scope,count);
const count=(f:Awaited<ReturnType<typeof fixture>>)=>['progression_daily_events','pc_daily_training_snapshot_pins'].map(t=>Number(f.s.prepare('SELECT COUNT(*) AS n FROM '+t).get()!.n));
async function fresh(f:Awaited<ReturnType<typeof fixture>>,boundary=b){const a=await prepare(f.db,boundary,base,1);if(a.kind!=='fresh')throw Error('expected fresh');return a}
async function commit(f:Awaited<ReturnType<typeof fixture>>,a:Awaited<ReturnType<typeof fresh>>,scope=a.scopeHash,n=1,boundary=b){await f.db.batch([...a.before,header(f.db,scope,n,boundary),...a.after])}
test('atomic header creates exact immutable snapshot, retry uses persisted pin',async()=>{const f=await fixture();try{const a=await fresh(f);assert.equal(a.pin.operationWatermark,1);await commit(f,a);assert.deepEqual(count(f),[1,1]);f.op(2);f.ins('INSERT INTO club_training_revisions VALUES(?,?,1,10)',g,'IT-1');const retry=await prepare(f.db,b,base,1);assert.equal(retry.kind,'existing');if(retry.kind==='existing'){assert.deepEqual(retry.evidence.pin,a.pin);assert.equal(retry.evidence.scopeHash,a.scopeHash)}await assert.rejects(prepare(f.db,b,base,2));await assert.rejects(prepare(f.db,b,'b'.repeat(64),1));}finally{f.close()}});
for(const [name,mutate] of [
 ['operation', (f:Awaited<ReturnType<typeof fixture>>)=>f.op(2)],
 ['configuration', (f:Awaited<ReturnType<typeof fixture>>)=>f.ins('INSERT INTO club_training_revisions VALUES(?,?,1,10)',g,'IT-1')],
 ['world revision', (f:Awaited<ReturnType<typeof fixture>>)=>f.s.exec('UPDATE world_state SET revision=11')],
 ['epoch identity', (f:Awaited<ReturnType<typeof fixture>>)=>f.s.exec('UPDATE player_contract_clock_epochs SET recorded_at_ms=2')]
] as const)test('fresh CAS rejects intervening '+name,async()=>{const f=await fixture();try{const a=await fresh(f);mutate(f);await assert.rejects(commit(f,a));assert.deepEqual(count(f),[0,0]);if(name==='operation'||name==='configuration'){const next=await fresh(f);assert.notEqual(next.scopeHash,a.scopeHash);await commit(f,next);assert.deepEqual(count(f),[1,1]);}}finally{f.close()}});
test('competing admissions: second fresh CAS cannot replace winner',async()=>{const f=await fixture();try{const a=await fresh(f),other=await fresh(f);await commit(f,a);await assert.rejects(commit(f,other));assert.deepEqual(count(f),[1,1]);assert.equal((await prepare(f.db,b,base,1)).kind,'existing')}finally{f.close()}});
for(const [name,scope,n] of [['wrong scope','b'.repeat(64),1],['wrong count',null,2]] as const)test('postguard rolls back header and pin on '+name,async()=>{const f=await fixture();try{const a=await fresh(f);await assert.rejects(commit(f,a,scope??a.scopeHash,n));assert.deepEqual(count(f),[0,0])}finally{f.close()}});
test('inert schema: no header may commit without pin',async()=>{const f=await fixture(false);try{const a=await fresh(f);await assert.rejects(commit(f,a));assert.deepEqual(count(f),[0,0]);await f.db.batch([header(f.db,a.scopeHash)]);await assert.rejects(prepare(f.db,b,base,1));assert.deepEqual(count(f),[1,0])}finally{f.close()}});
for(const [name,sql] of [['missing completion','DELETE FROM pc_clock_fact_completions'],['missing obligation','DELETE FROM pc_clock_fact_obligations'],['gap','UPDATE player_contract_clock_operations SET operation_order=2'],['future tick','UPDATE player_contract_clock_operations SET observed_tick=7'],['future config','UPDATE club_training_revisions SET world_revision=11'],['orphan obligation',"INSERT INTO pc_clock_fact_obligations SELECT generation,2 FROM world_state"],['wrong epoch','UPDATE player_contract_clock_epochs SET first_tick=56']])test('reject invalid fresh evidence: '+name,async()=>{const f=await fixture();try{f.s.exec(sql);await assert.rejects(fresh(f));assert.deepEqual(count(f),[0,0])}finally{f.close()}});
for(const day of [1,56])test('atomic destination D'+day,async()=>{const f=await fixture();try{const boundary={...b,day};f.ins('UPDATE world_state SET day=?,phase=?',day-1,day===1?'preparing':'active');f.ins('UPDATE player_contract_clock_operations SET observed_tick=?',day===1?0:54);const a=await fresh(f,boundary);assert.equal(a.pin.destinationTick,day-1);await commit(f,a,a.scopeHash,1,boundary);assert.equal((await prepare(f.db,boundary,base,1)).kind,'existing')}finally{f.close()}});
test('zero operations and zero config revisions remain a genuine empty snapshot',async()=>{const f=await fixture();try{f.s.exec('DELETE FROM pc_clock_fact_completions; DELETE FROM pc_clock_fact_obligations; DELETE FROM player_contract_clock_operations; DELETE FROM club_training_revisions');const a=await fresh(f);assert.equal(a.pin.operationWatermark,0);assert.deepEqual(a.pin.revisions,[]);await commit(f,a);f.op(1);const retry=await prepare(f.db,b,base,1);assert.equal(retry.kind,'existing');if(retry.kind==='existing')assert.deepEqual(retry.evidence.pin,a.pin)}finally{f.close()}});
test('256 clubs and 1000 operations: deterministic admission and persisted read',async()=>{const f=await fixture();try{for(const country of ['IT','ENG','ES','DE','FR','PT','NL','BR'])for(let i=1;i<=32;i++)if(country!=='IT'||i!==1)f.ins('INSERT INTO club_training_revisions VALUES(?,?,0,10)',g,country+'-'+i);for(let n=2;n<=1000;n++)f.op(n);const a=await fresh(f);assert.equal(a.pin.operationWatermark,1000);assert.equal(a.pin.revisions.length,256);await commit(f,a);assert.equal((await prepare(f.db,b,base,1)).kind,'existing')}finally{f.close()}});
test('other-generation changes do not invalidate fresh candidate',async()=>{const f=await fixture();try{const a=await fresh(f);f.op(1,6,10,other);f.ins('INSERT INTO club_training_revisions VALUES(?,?,5,10)',other,'IT-1');await commit(f,a);assert.deepEqual(count(f),[1,1])}finally{f.close()}});
});
