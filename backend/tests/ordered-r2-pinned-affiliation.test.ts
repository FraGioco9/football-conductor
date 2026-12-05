import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {resolveRenewalLineage as resolve,type LineageTerm,type LineageEvent} from '../src/ordered-renewal-lineage.ts';
const generation='00000000-0000-4000-8000-000000000001';
const term=(id:number,start:number,signedOrder:number,scheduledEndTick=112,clubKey='IT-1',startOrder=0):LineageTerm=>({id,playerId:1,generation,clubKey,start:{tick:start,order:startOrder},signedOrder,scheduledEndTick,legacyEnd:null});
const old=term(1,0,0,56),renewed=term(2,11,1),again=term(3,12,3,168);
const renewal:LineageEvent={kind:'renewal',oldId:1,newId:2,tick:10,order:1};
const cancel:LineageEvent={kind:'cancel_renewal',oldId:1,newId:2,renewalOrder:1,tick:10,order:2};
const renewal2:LineageEvent={kind:'renewal',oldId:1,newId:3,tick:11,order:3};
const cancellation2:LineageEvent={kind:'cancel_renewal',oldId:1,newId:3,renewalOrder:3,tick:11,order:4};
const fixture=(mode:number)=>{
 const s=new DatabaseSync(':memory:');s.exec('PRAGMA foreign_keys=ON;PRAGMA recursive_triggers='+mode);
 s.exec(`CREATE TABLE world_state(id INTEGER PRIMARY KEY,generation TEXT,revision INTEGER,season_number INTEGER,day INTEGER);
 CREATE TABLE progression_daily_events(event_id TEXT PRIMARY KEY,generation TEXT,season INTEGER,day INTEGER,source_revision INTEGER);
 CREATE TABLE pc_daily_training_snapshot_pins(event_id TEXT PRIMARY KEY,generation TEXT,destination_tick INTEGER,source_revision INTEGER,operation_watermark INTEGER,training_revisions_json TEXT);
 CREATE TABLE player_contract_clock_epochs(generation TEXT PRIMARY KEY,first_tick INTEGER);
 CREATE TABLE player_signed_contracts(id INTEGER PRIMARY KEY,player_id INTEGER,world_generation TEXT,club_key TEXT,start_tick INTEGER,clock_start_order INTEGER,clock_signed_order INTEGER,scheduled_end_tick INTEGER,closed_tick INTEGER,close_reason TEXT);
 CREATE TABLE progression_daily_manifest(event_id TEXT,player_id INTEGER,contract_id INTEGER,club_key TEXT,training_club TEXT,affiliation_episode TEXT,training_revision INTEGER,training_config_json TEXT);`);
 s.exec(readFileSync(new URL('./fixtures/ordered-affiliation.REVIEW.sql',import.meta.url),'utf8'));
 s.exec(readFileSync(new URL('./fixtures/ordered-r2-pinned-affiliation.REVIEW.sql',import.meta.url),'utf8'));
 s.prepare('INSERT INTO player_contract_clock_epochs VALUES(?,0)').run(generation);
 const t=(x:LineageTerm)=>s.prepare('INSERT INTO player_signed_contracts VALUES(?,?,?,?,?,?,?,?,?,?)').run(x.id,x.playerId,x.generation,x.clubKey,x.start.tick,x.start.order,x.signedOrder,x.scheduledEndTick,x.legacyEnd?.tick??null,x.legacyEnd?.kind??null);
 const e=(x:LineageEvent)=>s.prepare('INSERT INTO pc_r2_events_review VALUES(?,1,?,?,?,?,?,?,?)').run(generation,x.order,x.tick,x.kind,x.kind==='close'?x.termId:x.oldId,x.kind==='close'?null:x.newId,x.kind==='cancel_renewal'?x.renewalOrder:null,x.kind==='close'?x.reason:null);
 const pin=(tick:number,w:number)=>{
  const season=Math.floor(tick/56)+1,day=tick%56+1;
  s.exec('DELETE FROM world_state;DELETE FROM progression_daily_events;DELETE FROM pc_daily_training_snapshot_pins;');
  s.prepare('INSERT INTO world_state VALUES(1,?,10,?,?)').run(generation,season,day-1);
  s.prepare("INSERT INTO progression_daily_events VALUES('event',?,?,?,10)").run(generation,season,day);
  s.prepare("INSERT INTO pc_daily_training_snapshot_pins VALUES('event',?,?,10,?,'{}')").run(generation,tick,w);
 };
 const affiliation=()=>s.prepare("SELECT contract_id,club_key,episode_id FROM pc_f4_pinned_affiliation_review WHERE event_id='event' AND player_id=1").all().map(x=>[x.contract_id,x.club_key,x.episode_id]);
 const stale=()=>Number(s.prepare('SELECT COUNT(*) AS n FROM pc_f4_ordered_stale_contract_review').get()!.n);
 const staleEpisode=()=>Number(s.prepare('SELECT COUNT(*) AS n FROM pc_f4_ordered_stale_episode_review').get()!.n);
 return {s,t,e,pin,affiliation,stale,staleEpisode};
};
for(const mode of [0,1]){
 test('certified R2 histories: F4 SQL matches independent pure resolver / '+mode,()=>{
  const cases:[readonly LineageTerm[],readonly LineageEvent[]][]=[
   [[old],[]],[[old,renewed],[renewal]],[[old,renewed],[renewal,cancel]],[[old,renewed,again],[renewal,cancel,renewal2]],[[old,renewed,again],[renewal,cancel,renewal2,cancellation2]],
   [[old,renewed],[renewal,cancel,{kind:'close',termId:1,reason:'release',tick:12,order:3}]],
   [[old,renewed,term(4,12,3,112,'IT-2',3)],[renewal,cancel,{kind:'close',termId:1,reason:'transfer',tick:12,order:3}]],
   [[old,renewed,term(4,11,3,168)],[renewal,cancel,{kind:'renewal',oldId:1,newId:4,tick:10,order:3}]],
   [[old,term(2,56,1,112)],[{...renewal,tick:55},{...cancel,tick:55}]],
   [[{...old,legacyEnd:{tick:56,kind:'expiry'}},term(2,56,0,112)],[]],
   [[old,renewed],[renewal,{kind:'close',termId:1,reason:'release',tick:10,order:2}]],
  ];
  let count=0;
  for(const [terms,events] of cases){const f=fixture(mode);try{
   terms.forEach(f.t);events.forEach(f.e);
   for(const tick of [0,9,10,11,12,13,55,56,57,111,112,167,168])for(let watermark=0;watermark<=Math.max(0,...events.map(e=>e.order));watermark++){
    const x=resolve({generation,playerId:1,firstTick:0,point:{tick,order:0},watermark},terms,events);
    f.pin(tick,watermark);assert.deepEqual(f.affiliation(),x.current?[[x.current.id,x.current.clubKey,x.episodeId]]:[]);
    const projected=f.s.prepare("SELECT id,end_tick,end_order FROM pc_f4_pinned_terms_review WHERE player_id=1 AND (start_tick,start_order)<=(?,0) AND (?,0)<(end_tick,end_order)").all(tick,tick).map(y=>[y.id,y.end_tick,y.end_order]);
    assert.deepEqual(projected,x.current?[[x.current.id,x.current.end.tick,x.current.end.order]]:[]);count++;
   }
  }finally{f.s.close()}}
  assert.ok(count>=400);console.log('R2/R3 parity coordinates:',count,'recursive_triggers:',mode);
 });
 test('later cancellation leaves pinned manifest contract and episode valid / '+mode,()=>{const f=fixture(mode);try{
  f.t(old);f.t(renewed);f.e(renewal);f.pin(11,1);
  f.s.prepare("INSERT INTO progression_daily_manifest VALUES('event',1,2,'IT-1','IT-1',?,NULL,NULL)").run(JSON.stringify([generation,'IT-1',1]));
  assert.deepEqual(f.affiliation(),[[2,'IT-1',1]]);assert.equal(f.stale(),0);assert.equal(f.staleEpisode(),0);
  f.e(cancel);assert.deepEqual(f.affiliation(),[[2,'IT-1',1]]);assert.equal(f.stale(),0);assert.equal(f.staleEpisode(),0);
  // Disposable fixture selects a new hypothetical pin, NOT a real pin update.
  f.pin(11,2);assert.deepEqual(f.affiliation(),[[1,'IT-1',1]]);assert.equal(f.stale(),1);assert.equal(f.staleEpisode(),1);
 }finally{f.s.close()}});
 test('same-club repeat renewal preserves episode, canceled successor never returns / '+mode,()=>{const f=fixture(mode);try{
  [old,renewed,again].forEach(f.t);[renewal,cancel,renewal2,cancellation2].forEach(f.e);
  f.pin(12,3);assert.deepEqual(f.affiliation(),[[3,'IT-1',1]]);
  f.pin(12,4);assert.deepEqual(f.affiliation(),[[1,'IT-1',1]]);
  assert.equal(f.s.prepare('SELECT COUNT(*) n FROM player_signed_contracts').get()!.n,3);
  assert.equal(f.s.prepare('SELECT COUNT(*) n FROM pc_r2_events_review').get()!.n,4);
 }finally{f.s.close()}});
}
