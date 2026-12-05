import {test} from 'node:test';
import assert from 'node:assert/strict';
import {expectedBoundaryClosures as expected,assertBoundaryClosureCoverage as check,type BoundaryPlayer} from '../src/ordered-boundary-coverage.ts';
import type {BoundaryReceipt} from '../src/ordered-season-boundary-receipt.ts';
const generation='00000000-0000-4000-8000-000000000001';
const scope={generation,boundaryTick:56,watermark:7};
const term=(id:number,start:number,end:number,scheduledEndTick=end)=>({id,start:{tick:start,order:0},end:{tick:end,order:0},scheduledEndTick});
const player=(id:number,overrides:Partial<BoundaryPlayer>={}):BoundaryPlayer=>({playerId:id,entrySeason:0,age:25,retirementAge:35,current:null,future:null,mandateId:null,...overrides});
const players=[player(1,{current:{...term(1,0,56),endKind:'scheduled'}}),player(2,{age:34,current:{...term(2,0,56,112),endKind:'renewal'},future:term(3,56,168),mandateId:2}),player(3,{age:34,mandateId:3}),player(4,{current:{...term(4,0,56,112),endKind:'renewal'},future:term(5,56,168)}),player(5,{current:{...term(6,0,112),endKind:'scheduled'}}),player(6,{age:34,current:{...term(7,0,56),endKind:'scheduled'}}),player(7,{age:34,future:term(8,112,168)})];
const receipt:BoundaryReceipt={schema:'contract-boundary-facts-v1',request:{generation,operationKey:'boundary',boundaryTick:56,qualificationDigest:'a'.repeat(64)},operationOrder:8,worldRevision:57,recordedAtMs:1000,termClosures:[[1,1,'expiry','primary'],[2,2,'retirement','override'],[3,2,'future_retirement','event'],[7,6,'retirement','primary'],[8,7,'future_retirement','event']],mandateClosures:[[2,2],[3,3]]};
test('boundary coverage: expiry, coincident retirement, renewal, future and free-agent mandate',()=>{assert.deepEqual(check(scope,players,receipt),{termClosures:receipt.termClosures.map(([id,p,k])=>[id,p,k]),mandateClosures:receipt.mandateClosures,retiredPlayerIds:[2,3,6,7]});assert.deepEqual(expected(scope,[...players].reverse()),expected(scope,players))});
test('boundary coverage rejects missing/extra/wrong kind or player and mismatched scope',()=>{for(const r of [{...receipt,termClosures:receipt.termClosures.slice(1)},{...receipt,termClosures:[...receipt.termClosures,[9,5,'retirement','event']]},{...receipt,termClosures:[[1,1,'retirement','primary'],...receipt.termClosures.slice(1)]},{...receipt,mandateClosures:[[2,1],[3,3]]},{...receipt,mandateClosures:[]},{...receipt,operationOrder:9},{...receipt,request:{...receipt.request,boundaryTick:112}}])assert.throws(()=>check(scope,players,r as BoundaryReceipt),/ordered_boundary_coverage_invalid/)});
test('boundary coverage rejects invalid cohort rows or inconsistent term/mandate projections',()=>{for(const p of [player(1),player(8,{entrySeason:2}),player(8,{age:35}),player(8,{mandateId:2}),player(8,{current:{...term(1,0,112),endKind:'scheduled'}}),player(8,{current:{...term(9,0,56,112),endKind:'renewal'}}),player(8,{future:term(9,55,112)}),player(8,{current:{...term(9,0,112),endKind:'scheduled'},future:term(10,56,168)})])assert.throws(()=>expected(scope,[...players,p]),/ordered_boundary_coverage_invalid/)});
test('boundary coverage scales to 6400 synthetic players without omitting retirements or expiries',()=>{const cohort=Array.from({length:6400},(_,i)=>player(i+1,{age:i%4===0?34:25,current:{...term(i+1,0,i%2===0?56:112),endKind:'scheduled'},mandateId:i+1}));const e=expected(scope,cohort);assert.equal(e.termClosures.length,3200);assert.equal(e.termClosures.filter(t=>t[2]==='retirement').length,1600);assert.equal(e.mandateClosures.length,1600);assert.equal(e.retiredPlayerIds.length,1600)});

import {DatabaseSync} from 'node:sqlite';
import type {Database,Statement,SqlResult} from '../src/database.ts';
import {prepareBoundaryCohort,bindBoundaryCohort} from '../src/ordered-boundary-cohort.ts';
function cohortFixture(){
 const s=new DatabaseSync(':memory:');
 s.exec(`CREATE TABLE world_state(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT,revision INTEGER,season_number INTEGER,phase TEXT,day INTEGER);
 CREATE TABLE player_contract_clock_epochs(generation TEXT PRIMARY KEY,first_tick INTEGER,baseline_revision INTEGER,baseline_digest TEXT);
 CREATE TABLE player_contract_day_cutoffs(generation TEXT,tick INTEGER,sealed_order INTEGER,world_revision INTEGER);
 CREATE TABLE player_contract_clock_operations(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE generated_players(id INTEGER PRIMARY KEY,world_generation TEXT,entry_season INTEGER,payload_json TEXT);`);
 const ins=(sql:string,...args:(string|number|null)[])=>s.prepare(sql).run(...args);
 ins("INSERT INTO world_state VALUES(1,?,57,1,'closed',56)",generation);
 ins('INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?)',generation,'a'.repeat(64));
 ins('INSERT INTO player_contract_day_cutoffs VALUES(?,55,0,56)',generation);
 for(let i=1;i<=7;i++)ins('INSERT INTO player_contract_clock_operations VALUES(?,?)',generation,i);
 function statement(sql:string,args:unknown[]=[]):Statement{return {bind:(...next)=>statement(sql,next),first:async<T>()=>(s.prepare(sql).get(...args as never[])??null) as T|null,run:async<T>()=>({results:[] as T[],meta:{changes:Number(s.prepare(sql).run(...args as never[]).changes)}}),all:async<T>()=>({results:s.prepare(sql).all(...args as never[]) as T[],meta:{changes:0}})}}
 const db:Database={prepare:sql=>statement(sql),batch:async(sts)=>{s.exec('BEGIN');try{const out:SqlResult[]=[];for(const st of sts)out.push(await st.all());s.exec('COMMIT');return out}catch(e){s.exec('ROLLBACK');throw e}}};
 const add=(id:number,age=25,entry=0,status='active',g=generation)=>ins('INSERT INTO generated_players VALUES(?,?,?,?)',id,g,entry,JSON.stringify({age,retirement_age:35,career_status:status}));
 return {s,db,ins,add,close:()=>s.close()};
}
const source={generation,revision:57,seasonNumber:1};
test('D56 cohort pins every page, free agents, and exact terminal empty page',async()=>{
 const f=cohortFixture();try{
  for(let i=1;i<=205;i++)f.add(i);
  f.add(206,35,0,'retired');f.add(207,25,2);f.add(208,25,0,'active','00000000-0000-4000-8000-000000000002');
  const p=await prepareBoundaryCohort(f.db,source);assert.equal(p.rows.length,205);assert.equal(p.guards.length,5);assert.equal(p.scope.watermark,7);await f.db.batch(p.guards);
  f.add(209);await assert.rejects(f.db.batch(p.guards));f.ins('DELETE FROM generated_players WHERE id=209');await f.db.batch(p.guards);
  f.ins('DELETE FROM generated_players WHERE id=100');await assert.rejects(f.db.batch(p.guards));
 }finally{f.close()}
});
test('D56 cohort rejects demographic and order drift, invalid source age and nonclosed world',async()=>{
 const f=cohortFixture();try{
  f.add(1);const p=await prepareBoundaryCohort(f.db,source);
  f.ins("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',26)");await assert.rejects(f.db.batch(p.guards));
  f.ins("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',25)");f.ins('DELETE FROM player_contract_clock_operations WHERE operation_order=3');await assert.rejects(f.db.batch(p.guards));await assert.rejects(prepareBoundaryCohort(f.db,source));
  f.ins('INSERT INTO player_contract_clock_operations VALUES(?,3)',generation);
  f.ins("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',35)");await assert.rejects(prepareBoundaryCohort(f.db,source));
  f.ins("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',25)");f.ins("UPDATE world_state SET phase='active'");await assert.rejects(prepareBoundaryCohort(f.db,source));
 }finally{f.close()}
});
test('D56 cohort rejects omitted, extra and changed player projections independently of receipts',async()=>{
 const f=cohortFixture();try{
  for(const p of players)f.add(p.playerId,p.age,p.entrySeason);
  const c=await prepareBoundaryCohort(f.db,source);
  assert.deepEqual(bindBoundaryCohort(c,[...players].reverse(),receipt),check(scope,players,receipt));
  for(const p of [players.slice(1),[...players,player(99)],[{...players[0],age:26},...players.slice(1)]])assert.throws(()=>bindBoundaryCohort(c,p,receipt));
  assert.throws(()=>bindBoundaryCohort(c,players,{...receipt,worldRevision:58}));
 }finally{f.close()}
});
