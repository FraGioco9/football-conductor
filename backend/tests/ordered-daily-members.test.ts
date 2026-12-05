import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {prepareOrderedDailyManifestHeader as prepare,type CertifiedHeaderSource} from '../src/domain/progression/ordered-daily-manifest-header.ts';
import {readOrderedDailyMembers as members} from '../src/domain/progression/ordered-daily-members.ts';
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
 CREATE TABLE generated_players(id INTEGER PRIMARY KEY,entry_season INTEGER,payload_json TEXT,world_generation TEXT);
 CREATE TABLE player_progression_state(player_id INTEGER PRIMARY KEY,baseline_world_generation TEXT,ruleset_version TEXT,draw_key_version TEXT,key_check TEXT,ruleset_hash TEXT);
 CREATE TABLE player_contract_clock_epochs(generation TEXT PRIMARY KEY,first_tick INTEGER,baseline_revision INTEGER,baseline_digest TEXT,recorded_at_ms INTEGER,policy_version TEXT);
 CREATE TABLE player_contract_clock_operations(generation TEXT,operation_order INTEGER,observed_tick INTEGER,world_revision INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_completions(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_obligations(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE club_training_revisions(generation TEXT,club_key TEXT,revision INTEGER,world_revision INTEGER,config_json TEXT,PRIMARY KEY(generation,club_key,revision));
 CREATE TABLE player_signed_contracts(id INTEGER PRIMARY KEY,player_id INTEGER,world_generation TEXT,club_key TEXT,start_tick INTEGER,clock_start_order INTEGER,clock_signed_order INTEGER,scheduled_end_tick INTEGER,closed_tick INTEGER,close_reason TEXT,clock_end_tick INTEGER,clock_end_order INTEGER,clock_end_event_order INTEGER,clock_end_kind TEXT);
 CREATE TABLE player_contract_clock_renewal_overrides(contract_id INTEGER PRIMARY KEY,generation TEXT,end_tick INTEGER,end_order INTEGER,event_order INTEGER,kind TEXT);
 CREATE TABLE progression_daily_manifest(event_id,player_id,contract_id,club_key,training_club,affiliation_episode,training_revision,training_config_json);`);
 const ins=(sql:string,...args:(string|number)[])=>s.prepare(sql).run(...args);
 ins('INSERT INTO world_state VALUES(1,?,10,1,?,?)',generation,day-1,day===1?'preparing':'active');
 ins('INSERT INTO seasons VALUES(1,?,?,?,?)',generation,snapshot.participants_hash,snapshot.rules_hash,snapshot.snapshot_json);
 ins("INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,1,'contract-clock-v2')",generation,digest('e'));
 for(let i=1;i<=n;i++)ins('INSERT INTO generated_players VALUES(?,1,?,?)',i,'{"career_status":"active"}',generation);
 ins('INSERT INTO generated_players VALUES(?,2,?,?)',n+1,'{"career_status":"active"}',generation);
 ins('INSERT INTO generated_players VALUES(?,1,?,?)',n+2,'{"career_status":"retired"}',generation);
 // Execute the immutable real 0061 header/pin DDL prefix; other F4 tables
 // are outside this isolated header-only rehearsal.
 const migration=readFileSync(new URL('../migrations/0061_progression_daily_event_storage.sql',import.meta.url),'utf8');
 const split=migration.indexOf('CREATE TABLE progression_daily_manifest (');
 assert.ok(split>0);const headerDdl=migration.slice(0,split);
 assert.equal(createHash('sha256').update(headerDdl).digest('hex'),'059bf040bef629e22ce55eda822ec4a476870c0f8dde10708b22dcdda2ddb5af');
 s.exec(headerDdl);
 s.exec(readFileSync(new URL('../migrations/0065_daily_training_snapshot_storage.sql',import.meta.url),'utf8'));
 if(activate)s.exec(readFileSync(new URL('./fixtures/ordered-training-snapshot-admission.REVIEW.sql',import.meta.url),'utf8'));
 s.exec(readFileSync(new URL('./fixtures/ordered-affiliation.REVIEW.sql',import.meta.url),'utf8'));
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

const clubs=['IT','ENG','ES','DE','FR','PT','NL','BR'].flatMap(c=>Array.from({length:32},(_,i)=>`${c}-${i+1}`));
const src=(f:ReturnType<typeof fixture>,training=true)=>({...f.source,activeClubs:clubs,training});
const cfg=(f:ReturnType<typeof fixture>,club='IT-1',revision=0)=>f.ins('INSERT INTO club_training_revisions VALUES(?,?,?,10,?)',generation,club,revision,JSON.stringify({clubKey:club,revision}));
const term=(f:ReturnType<typeof fixture>,id=1,player=1,club='IT-1',start=0,order=0,signed=0)=>f.ins('INSERT INTO player_signed_contracts VALUES(?,?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,NULL)',id,player,generation,club,start,order,signed,56);
const open=async(f:ReturnType<typeof fixture>)=>{const p=await prepare(f.db,f.source);await f.db.batch(p.statements);return p};
for(const mode of [0,1]){
 test('historical page, pagination and free agent '+mode,async()=>{const f=fixture(mode);try{term(f);cfg(f);await open(f);const a=await members(f.db,src(f),0,1);assert.equal(a.page.total,2);assert.equal(a.page.hasMore,true);assert.equal(a.page.members[0].contractId,1);assert.equal(a.page.members[0].trainingRevision,0);assert.equal(a.page.members[0].affiliationEpisode,JSON.stringify([generation,'IT-1',1]));assert.equal(a.page.members[0].trainingConfigJson,JSON.stringify({clubKey:'IT-1',revision:0}));await f.db.batch(a.guards);const b=await members(f.db,src(f),a.page.nextPlayerId,1);assert.equal(b.page.members[0].contractId,null);assert.equal(b.page.hasMore,false);assert.equal(b.page.nextPlayerId,2)}finally{f.close()}});
 test('later contract transfer and coach revision do not change page or guard '+mode,async()=>{const f=fixture(mode);try{term(f);cfg(f);await open(f);const a=await members(f.db,src(f));f.op(1);f.s.exec("UPDATE player_signed_contracts SET clock_end_tick=6,clock_end_order=1,clock_end_event_order=1,clock_end_kind='transfer' WHERE id=1");term(f,2,1,'IT-2',6,1,1);cfg(f,'IT-1',1);cfg(f,'IT-2',0);const b=await members(f.db,src(f));assert.deepEqual(a.page,b.page);await f.db.batch(a.guards)}finally{f.close()}});
 test('same-club renewal retains episode at cutoff '+mode,async()=>{const f=fixture(mode);try{term(f,9);f.op(1);f.s.exec("UPDATE player_signed_contracts SET clock_end_tick=7,clock_end_order=0,clock_end_event_order=1,clock_end_kind='renewal'");term(f,2,1,'IT-1',7,0,1);await open(f);const a=await members(f.db,src(f));assert.equal(a.page.members[0].contractId,2);assert.equal(a.page.members[0].affiliationEpisode,JSON.stringify([generation,'IT-1',9]))}finally{f.close()}});
 test('absent config is not later zero revision '+mode,async()=>{const f=fixture(mode);try{term(f);await open(f);cfg(f);const a=await members(f.db,src(f));assert.equal(a.page.members[0].trainingRevision,null);assert.equal(a.page.members[0].trainingConfigJson,null)}finally{f.close()}});
 test('nontraining day and inactive club omit training fields '+mode,async()=>{const f=fixture(mode);try{term(f,1,1,'IT-40');term(f,2,2,'IT-1');cfg(f,'IT-1');await open(f);const a=await members(f.db,src(f)),b=await members(f.db,src(f,false));assert.equal(a.page.members[0].contractId,1);assert.equal(a.page.members[0].trainingClub,null);assert.equal(b.page.members[1].trainingClub,null);assert.equal(b.page.members[1].trainingConfigJson,null)}finally{f.close()}});
 test('overlap fails closed '+mode,async()=>{const f=fixture(mode);try{term(f);term(f,2,1,'IT-2');await open(f);await assert.rejects(members(f.db,src(f)))}finally{f.close()}});
 test('same-batch payload and config byte CAS '+mode,async()=>{const f=fixture(mode);try{term(f);cfg(f);await open(f);const a=await members(f.db,src(f));f.s.exec(`UPDATE generated_players SET payload_json='{"career_status":"active","age":23}' WHERE id=1`);await assert.rejects(f.db.batch(a.guards));const b=await members(f.db,src(f));f.s.exec(`UPDATE club_training_revisions SET config_json='{"clubKey":"IT-1","revision":0,"extra":true}'`);await assert.rejects(f.db.batch(b.guards))}finally{f.close()}});
 test('invalid stored config identity rejected '+mode,async()=>{const f=fixture(mode);try{term(f);cfg(f);await open(f);f.s.exec("UPDATE club_training_revisions SET config_json='{}'");await assert.rejects(members(f.db,src(f)))}finally{f.close()}});
 test('empty population still needs header scope '+mode,async()=>{const f=fixture(mode,true,0);try{await open(f);const a=await members(f.db,src(f));assert.deepEqual(a.page.members,[]);await f.db.batch(a.guards);await assert.rejects(members(f.db,{...src(f),baseScopeHash:digest('a')}))}finally{f.close()}});
 test('initialized progression identity mismatch fails closed '+mode,async()=>{const f=fixture(mode);try{await open(f);f.s.exec('DROP TRIGGER progression_initialization_pin_guard');f.ins('INSERT INTO player_progression_state VALUES(?,?,?,?,?,?)',1,generation,'wrong',pin.keyVersion,pin.keyCheck,pin.rulesetHash);await assert.rejects(members(f.db,src(f)))}finally{f.close()}});
 test('requires pending header and bounded active club list '+mode,async()=>{const f=fixture(mode);try{await open(f);await assert.rejects(members(f.db,{...src(f),activeClubs:clubs.slice(1)}));await assert.rejects(members(f.db,src(f),0,101));f.s.exec("UPDATE progression_daily_events SET phase='Frozen',manifest_root='"+digest('a')+"'");await assert.rejects(members(f.db,src(f)))}finally{f.close()}});
}
test('full synthetic 6400-player population, stable keyset coverage',async()=>{
 const f=fixture(0,true,6400);try{
  f.s.exec('CREATE INDEX contract_member_fixture ON player_signed_contracts(world_generation,player_id,start_tick);');
  f.s.exec('BEGIN');for(let i=1;i<=6400;i++)term(f,i,i,clubs[(i-1)%256]);for(const c of clubs)cfg(f,c);f.s.exec('COMMIT');
  await open(f);let cursor=0,count=0,pages=0;const start=performance.now();
  for(;;){const e=await members(f.db,src(f),cursor,100);assert.equal(e.page.total,6400);for(const m of e.page.members){assert.equal(m.playerId,++count);assert.equal(m.contractId,m.playerId);assert.equal(m.trainingRevision,0)}pages++;cursor=e.page.nextPlayerId;if(!e.page.hasMore)break;}
  assert.equal(count,6400);assert.equal(pages,64);console.log('MEMBER_REVIEW_LOCAL_SCALE',JSON.stringify({count,pages,ms:Math.round(performance.now()-start)}));
 }finally{f.close()}
});

test('100-player page with four complete club configs fits bounded evidence',async()=>{
 const f=fixture(0,true,100);try{
 const selected=clubs.slice(0,4);
 const attrs=Object.fromEntries(Array.from({length:22},(_,i)=>['attribute_'+i,50]));
 const sizes=[];
 for(let j=0;j<4;j++){
  const club=selected[j], ids=Array.from({length:25},(_,i)=>j*25+i+1);
  for(const id of ids){term(f,id,id,club);f.ins('UPDATE generated_players SET payload_json=? WHERE id=?',JSON.stringify({career_status:'active',first_name:'Synthetic',last_name:'Player',nationality:'IT',age:25,primary_position:'CM',secondary_positions:['AM','DM'],attributes:attrs}),id);}
  const cfg=JSON.stringify({clubKey:club,revision:0,groups:Array.from({length:4},(_,i)=>({id:'group-'+i,name:'Group '+i,program:'General Training'})),assignments:ids.map(id=>({playerId:id,affiliationEpisode:JSON.stringify([generation,club,id]),groupId:'group-0',individual:{mode:'Position',position:'CM'}}))});
  sizes.push(Buffer.byteLength(cfg));f.ins('INSERT INTO club_training_revisions VALUES(?,?,0,10,?)',generation,club,cfg);
 }
 await open(f);
 const rawSizes:number[]=[];
 const db:Database={...f.db,batch:async(sts)=>{const a=await f.db.batch(sts);const raw=a.at(-1)?.results[0]?.snapshot;if(typeof raw==='string')rawSizes.push(Buffer.byteLength(raw));return a;}};
 const outcome=await members(db,src(f),0,100).then(e=>({accepted:true,count:e.page.members.length}),e=>({accepted:false,error:String(e)}));
 console.log('SIZE_PROBE',JSON.stringify({configs:sizes,rawSizes,outcome}));
 assert.deepEqual(outcome,{accepted:true,count:100});
 assert.equal(rawSizes.length,1);assert.ok(rawSizes[0]<120000);
 }finally{f.close()}
});

test('dispersed page with 100 distinct clubs',async()=>{
 const f=fixture(0,true,100);try{
 const attrs=Object.fromEntries(Array.from({length:22},(_,i)=>['attribute_'+i,50]));
 for(let i=1;i<=100;i++){
  const club=clubs[i-1];term(f,i,i,club);
  f.ins('UPDATE generated_players SET payload_json=? WHERE id=?',JSON.stringify({career_status:'active',first_name:'Synthetic',last_name:'Player',nationality:'IT',age:25,primary_position:'CM',secondary_positions:['AM','DM'],attributes:attrs}),i);
  const ids=[i,...Array.from({length:24},(_,j)=>1000+i*25+j)];
  const cfg=JSON.stringify({clubKey:club,revision:0,groups:Array.from({length:4},(_,j)=>({id:'group-'+j,name:'Group '+j,program:'General Training'})),assignments:ids.map(id=>({playerId:id,affiliationEpisode:JSON.stringify([generation,club,id]),groupId:'group-0',individual:{mode:'Position',position:'CM'}}))});
  f.ins('INSERT INTO club_training_revisions VALUES(?,?,0,10,?)',generation,club,cfg);
 }
 await open(f);
 const rawSizes:number[]=[];
 const db:Database={...f.db,batch:async(sts)=>{const a=await f.db.batch(sts);const raw=a.at(-1)?.results[0]?.snapshot;if(typeof raw==='string')rawSizes.push(Buffer.byteLength(raw));return a;}};
 const results=[];
 for(const limit of [100,75,50,25]){
  const outcome=await members(db,src(f),0,limit).then(e=>({accepted:true as const,count:e.page.members.length,hasMore:e.page.hasMore}),e=>({accepted:false as const,error:String(e)}));
  results.push({limit,rawBytes:rawSizes.at(-1),...outcome});
 }
 console.log('DISPERSED_PAGE_PROBE',JSON.stringify(results));
 const first=results[0];assert.ok(first.accepted,'expected successful bounded page');assert.equal(first.count,50);assert.equal(first.hasMore,true);
 assert.equal(results[2].accepted,true);assert.ok(results[2].rawBytes!<500000);
 let cursor=0;const actual:number[]=[];
 for(;;){const e=await members(db,src(f),cursor,100);await f.db.batch(e.guards);actual.push(...e.page.members.map(m=>m.playerId));cursor=e.page.nextPlayerId;if(!e.page.hasMore)break;}
 assert.deepEqual(actual,Array.from({length:100},(_,i)=>i+1));
 }finally{f.close()}
});

test('oversize evidence at minimum page size fails closed',async()=>{const f=fixture(0,true,1);try{term(f);f.ins('INSERT INTO club_training_revisions VALUES(?,?,0,10,?)',generation,'IT-1',JSON.stringify({clubKey:'IT-1',revision:0,oversized:'x'.repeat(510000)}));await open(f);await assert.rejects(members(f.db,src(f),0,100),/ordered_daily_member_evidence_unavailable/);}finally{f.close()}});
