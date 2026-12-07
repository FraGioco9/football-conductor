import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import type {Database,Statement,SqlResult} from '../src/database.ts';
import {prepareOrderedBaselineCapture as capture,prepareOrderedEpochCutover as prepareCutover,verifyOrderedBaseline as verify} from '../src/ordered-epoch-baseline.ts';
const generation='00000000-0000-4000-8000-000000000001',hash='a'.repeat(64),runKey='b'.repeat(64);
const source={generation,revision:6500,seasonNumber:2};
function fixture(){
 const s=new DatabaseSync(':memory:');
 s.exec(`CREATE TABLE world_state(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT,revision INTEGER,season_number INTEGER,day INTEGER,phase TEXT);
 CREATE TABLE opening_world_runs(run_key TEXT,world_generation TEXT,batch_index INTEGER,request_hash TEXT,payload_json TEXT,PRIMARY KEY(run_key,batch_index));
 CREATE TABLE admin_operations(id TEXT PRIMARY KEY,generation TEXT NOT NULL,command TEXT,expected_revision INTEGER,resulting_revision INTEGER,request_hash TEXT,outcome_json TEXT,idempotency_key TEXT NOT NULL,UNIQUE(generation,idempotency_key));
 CREATE VIEW opening_world_staging AS SELECT * FROM opening_world_runs r WHERE batch_index=-1 AND NOT EXISTS(SELECT 1 FROM opening_world_runs p WHERE p.run_key=r.run_key AND p.batch_index=256);
 CREATE TABLE player_contract_clock_epochs(generation TEXT,first_tick INTEGER,baseline_revision INTEGER,baseline_digest TEXT,policy_version TEXT);
 CREATE TABLE player_contract_clock_operations(generation TEXT);
 CREATE TABLE player_contract_day_cutoffs(generation TEXT);
 CREATE TABLE player_contract_clock_renewal_overrides(generation TEXT);
 CREATE TABLE pc_contract_term_events(generation TEXT);
 CREATE TABLE generated_players(id INTEGER PRIMARY KEY,world_generation TEXT,entry_season INTEGER,batch_id TEXT,created_at INTEGER);
 CREATE TABLE player_signed_contracts(id INTEGER PRIMARY KEY,player_id INTEGER,world_generation TEXT,club_key TEXT,signed_at_ms INTEGER,start_tick INTEGER,duration_seasons INTEGER,scheduled_end_tick INTEGER,annual_salary_cc INTEGER,minimum_cc INTEGER,reference_cc INTEGER,maximum_cc INTEGER,policy_version TEXT,signed_mandate_id INTEGER,ai_demand_cc INTEGER,signing_key TEXT,closed_tick INTEGER,close_reason TEXT,clock_start_order INTEGER,clock_signed_order INTEGER,clock_end_event_order INTEGER);
 CREATE TABLE player_agent_mandates(id INTEGER PRIMARY KEY,player_id INTEGER,world_generation TEXT,account_id TEXT,start_tick INTEGER,end_tick INTEGER,acquired_at_ms INTEGER,acquisition_key TEXT,clock_start_order INTEGER,clock_end_event_order INTEGER);`);
 const run=(sql:string,...args:(string|number|null)[])=>s.prepare(sql).run(...args);
 run("INSERT INTO world_state VALUES(1,?,6500,2,0,'preparing')",generation);
 for(let i=-1;i<=256;i++)run('INSERT INTO opening_world_runs VALUES(?,?,?,?,?)',runKey,generation,i,hash,JSON.stringify({schema:'opening-publication-v1',runKey}));
 run("INSERT INTO admin_operations VALUES('publication',?,'publish-opening-world-v1',6400,6401,?,?,'publish-key')",generation,hash,JSON.stringify({openingRunKey:runKey}));
 const add=(id:number,entry=0)=>run("INSERT INTO generated_players VALUES(?,?,?,'batch',1000)",id,generation,entry);
 const term=(id:number,p:number,order=0)=>run("INSERT INTO player_signed_contracts VALUES(?,?,?,'IT-1',1000,0,2,112,125,40,100,200,'contract-draft-v1',NULL,125,?,NULL,NULL,0,?,NULL)",id,p,generation,'term-'+id,order);
 function statement(sql:string,args:unknown[]=[]):Statement{return {bind:(...next)=>statement(sql,next),first:async<T>()=>(s.prepare(sql).get(...args as never[])??null) as T|null,run:async<T>()=>({results:[] as T[],meta:{changes:Number(s.prepare(sql).run(...args as never[]).changes)}}),all:async<T>()=>({results:s.prepare(sql).all(...args as never[]) as T[],meta:{changes:0}})}}
 const db:Database={prepare:sql=>statement(sql),batch:async(sts)=>{s.exec('BEGIN');try{const out:SqlResult[]=[];for(const st of sts)out.push(await st.all());s.exec('COMMIT');return out}catch(e){s.exec('ROLLBACK');throw e}}};
 const install=(digest:string)=>{run("INSERT INTO player_contract_clock_epochs VALUES(?,56,6500,?,'contract-clock-v2')",generation,digest);run("UPDATE world_state SET phase='active',day=1,revision=6501");};
 return {s,db,run,add,term,install,close:()=>s.close()};
}
const scenario=(name:string,fn:(f:ReturnType<typeof fixture>)=>Promise<void>)=>test(name,async()=>{const f=fixture();try{await fn(f)}finally{f.close()}});
scenario('captures all opening identities and order-zero signed facts, including free agents',async f=>{
 for(let i=1;i<=205;i++)f.add(i);
 for(let i=1;i<=203;i++)f.term(i,i);
 f.run("INSERT INTO player_agent_mandates VALUES(1,1,?,'agent',0,NULL,1000,'mandate-1',0,NULL)",generation);
 f.run('UPDATE player_signed_contracts SET signed_mandate_id=1,ai_demand_cc=NULL WHERE id=1');
 const a=await capture(f.db,source,hash);await f.db.batch(a.guards);
 assert.equal(a.manifest.players.length,205);assert.equal(a.manifest.terms.count,203);assert.equal(a.manifest.mandates.count,1);
 assert.equal((await capture(f.db,source,hash)).digest,a.digest);
 f.add(206,3);await assert.rejects(f.db.batch(a.guards));f.run('DELETE FROM generated_players WHERE id=206');
 f.run('UPDATE player_signed_contracts SET annual_salary_cc=126,ai_demand_cc=126 WHERE id=2');await assert.rejects(f.db.batch(a.guards));
});
scenario('anchored legacy set remains stable under new ordered facts and entrant additions',async f=>{
 f.add(1);f.add(2);f.term(1,1);const a=await capture(f.db,source,hash);f.install(a.digest);
 f.add(3,2);f.term(2,3,1);f.run('UPDATE player_signed_contracts SET clock_end_event_order=1 WHERE id=1');
 const b=await verify(f.db,a.manifest);assert.equal(b.digest,a.digest);await f.db.batch(b.guards);
 await assert.rejects(capture(f.db,source,hash));
 await assert.rejects(verify(f.db,{...a.manifest,authorityDigest:'c'.repeat(64)}));
 f.term(3,3);await assert.rejects(verify(f.db,a.manifest));await assert.rejects(f.db.batch(b.guards));
 f.run('DELETE FROM player_signed_contracts WHERE id=3');await f.db.batch(b.guards);
 f.run('UPDATE generated_players SET entry_season=1 WHERE id=2');await assert.rejects(verify(f.db,a.manifest));await assert.rejects(f.db.batch(b.guards));
});
scenario('rejects unsafe cutover, missing publication, future legacy closure and bad mandate',async f=>{
 f.add(1);f.term(1,1);
 f.run("UPDATE world_state SET day=1,phase='active'");await assert.rejects(capture(f.db,source,hash));
 f.run("UPDATE world_state SET day=0,phase='preparing'");
 f.run('DELETE FROM opening_world_runs WHERE batch_index=7');await assert.rejects(capture(f.db,source,hash));
 f.run('INSERT INTO opening_world_runs VALUES(?,?,7,?,?)',runKey,generation,hash,'{}');
 f.run("UPDATE player_signed_contracts SET closed_tick=57,close_reason='release'");await assert.rejects(capture(f.db,source,hash));
 f.run('UPDATE player_signed_contracts SET closed_tick=NULL,close_reason=NULL,signed_mandate_id=99,ai_demand_cc=NULL');await assert.rejects(capture(f.db,source,hash));
 f.run('UPDATE player_signed_contracts SET signed_mandate_id=NULL,ai_demand_cc=125');
 f.run('INSERT INTO player_contract_clock_operations VALUES(?)',generation);await assert.rejects(capture(f.db,source,hash));
});
scenario('cutover candidate binds the approved digest and atomically pins the original facts',async f=>{
 f.add(1);f.term(1,1);
 f.s.exec(`ALTER TABLE player_contract_clock_epochs ADD COLUMN recorded_at_ms INTEGER;
 CREATE TRIGGER player_contract_clock_epochs_hold_insert BEFORE INSERT ON player_contract_clock_epochs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;`);
 const a=await capture(f.db,source,hash);
 await assert.rejects(prepareCutover(f.db,source,hash,'0'.repeat(64),1000),/ordered_baseline_invalid/);
 await assert.rejects(prepareCutover(f.db,source,hash,a.digest,0),/ordered_baseline_invalid/);
 const p=await prepareCutover(f.db,source,hash,a.digest,1000);
 assert.deepEqual(p.manifest,a.manifest);
 await assert.rejects(f.db.batch(p.statements),/contract clock HOLD/);
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM player_contract_clock_epochs').get()?.n,0);
 // The production HOLD remains installed. Exercise candidate insertion only in this fixture.
 f.s.exec('DROP TRIGGER player_contract_clock_epochs_hold_insert');
 f.run('UPDATE world_state SET revision=6501');
 await assert.rejects(f.db.batch(p.statements));
 f.run('UPDATE world_state SET revision=6500');
 f.run('UPDATE player_signed_contracts SET annual_salary_cc=126,ai_demand_cc=126 WHERE id=1');
 await assert.rejects(f.db.batch(p.statements));
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM player_contract_clock_epochs').get()?.n,0);
 f.run('UPDATE player_signed_contracts SET annual_salary_cc=125,ai_demand_cc=125 WHERE id=1');
 await f.db.batch(p.statements);
 assert.equal((await verify(f.db,a.manifest)).digest,a.digest);
 await assert.rejects(f.db.batch(p.statements));
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM player_contract_clock_epochs').get()?.n,1);
});

scenario('S0 cutover captures 6400 synthetic signatures without inventing post-epoch facts',async f=>{
 f.run("UPDATE world_state SET season_number=0,phase='unstarted',revision=6401");
 const s={generation,revision:6401,seasonNumber:0};
 f.s.exec('BEGIN');for(let i=1;i<=6400;i++){f.add(i);f.term(i,i)}f.s.exec('COMMIT');
 const a=await capture(f.db,s,hash);assert.equal(a.manifest.firstTick,0);assert.equal(a.manifest.players.length,6400);assert.equal(a.manifest.terms.count,6400);assert.equal(a.manifest.mandates.count,0);assert.equal(a.guards.length,133);await f.db.batch(a.guards);
 f.run("INSERT INTO player_contract_clock_epochs VALUES(?,0,6401,?,'contract-clock-v2')",generation,a.digest);
 f.run("UPDATE world_state SET season_number=1,day=1,phase='active',revision=6402");
 const b=await verify(f.db,a.manifest);assert.equal(b.digest,a.digest);assert.equal(b.guards.length,132);await f.db.batch(b.guards);
});

import {prepareOrderedHistoryReview as review} from '../src/ordered-history-review.ts';
const reviewScope={generation,revision:6501,seasonNumber:2,day:1,phase:'active' as const,watermark:0};
function installReviewSchema(f:ReturnType<typeof fixture>){
 f.s.exec(`ALTER TABLE generated_players ADD COLUMN payload_json TEXT NOT NULL DEFAULT '{"career_status":"active"}';
 ALTER TABLE player_contract_clock_operations ADD COLUMN operation_order INTEGER;
 ALTER TABLE player_contract_clock_operations ADD COLUMN observed_tick INTEGER;
 ALTER TABLE player_contract_clock_operations ADD COLUMN world_revision INTEGER;
 ALTER TABLE player_contract_clock_operations ADD COLUMN recorded_at_ms INTEGER;
 ALTER TABLE player_contract_clock_operations ADD COLUMN kind TEXT;
 ALTER TABLE player_contract_clock_operations ADD COLUMN operation_key TEXT;
 ALTER TABLE player_contract_clock_operations ADD COLUMN request_hash TEXT;
 ALTER TABLE player_contract_clock_operations ADD COLUMN result_digest TEXT;
 ALTER TABLE player_contract_clock_operations ADD COLUMN result_json TEXT;
 ALTER TABLE player_contract_day_cutoffs ADD COLUMN tick INTEGER;
 ALTER TABLE player_contract_day_cutoffs ADD COLUMN sealed_order INTEGER;
 ALTER TABLE player_contract_day_cutoffs ADD COLUMN world_revision INTEGER;
 ALTER TABLE player_contract_day_cutoffs ADD COLUMN sealed_at_ms INTEGER;
 ALTER TABLE player_contract_day_cutoffs ADD COLUMN policy_version TEXT;
 ALTER TABLE player_contract_clock_renewal_overrides ADD COLUMN event_order INTEGER;
 ALTER TABLE player_contract_clock_renewal_overrides ADD COLUMN contract_id INTEGER;
 ALTER TABLE player_contract_clock_renewal_overrides ADD COLUMN end_tick INTEGER;
 ALTER TABLE player_contract_clock_renewal_overrides ADD COLUMN end_order INTEGER;
 ALTER TABLE player_contract_clock_renewal_overrides ADD COLUMN kind TEXT;
 ALTER TABLE pc_contract_term_events ADD COLUMN operation_order INTEGER;
 ALTER TABLE pc_contract_term_events ADD COLUMN contract_id INTEGER;
 ALTER TABLE pc_contract_term_events ADD COLUMN kind TEXT;
 ALTER TABLE pc_contract_term_events ADD COLUMN effective_tick INTEGER;
 ALTER TABLE pc_contract_term_events ADD COLUMN effective_order INTEGER;
 ALTER TABLE pc_contract_term_events ADD COLUMN successor_contract_id INTEGER;
 ALTER TABLE pc_contract_term_events ADD COLUMN retracts_renewal_order INTEGER;
 ALTER TABLE player_signed_contracts ADD COLUMN clock_end_tick INTEGER;
 ALTER TABLE player_signed_contracts ADD COLUMN clock_end_order INTEGER;
 ALTER TABLE player_signed_contracts ADD COLUMN clock_end_kind TEXT;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_tick INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_order INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_kind TEXT;
 CREATE TABLE pc_clock_fact_completions(generation TEXT,operation_order INTEGER);
 CREATE TABLE pc_clock_fact_obligations(generation TEXT,operation_order INTEGER);
 CREATE TABLE player_generation_drafts(id TEXT PRIMARY KEY,world_generation TEXT,season_number INTEGER,status TEXT,count INTEGER,committed_at INTEGER);`);
 f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,56,0,6501,2000000,'contract-clock-v2')",generation);
}
import {prepareOrderedFirstCutoff,prepareOrderedSeasonOpeningCutoff} from '../src/ordered-cutoff-chain.ts';
scenario('first cutoff brackets canonical day entry and rolls back a failed seal',async f=>{
 f.add(1);f.term(1,1);
 const baseline=await capture(f.db,source,hash);
 installReviewSchema(f);
 f.run('DELETE FROM player_contract_day_cutoffs');
 f.s.exec(`ALTER TABLE player_contract_clock_epochs ADD COLUMN recorded_at_ms INTEGER;
 CREATE TRIGGER player_contract_clock_epochs_hold_insert BEFORE INSERT ON player_contract_clock_epochs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;
 CREATE TRIGGER player_contract_day_cutoffs_hold_insert BEFORE INSERT ON player_contract_day_cutoffs
 BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END;`);
 f.s.exec(readFileSync(new URL('./fixtures/ordered-opening-cutover.sql',import.meta.url),'utf8'));
 await assert.rejects(f.db.batch([f.db.prepare("INSERT INTO player_contract_clock_epochs(generation,first_tick,baseline_revision,baseline_digest,recorded_at_ms,policy_version) VALUES(?,0,6500,?,1000,'contract-clock-v2')").bind(generation,baseline.digest)]),/invalid opening contract epoch/);
 const epoch=await prepareCutover(f.db,source,hash,baseline.digest,1000);
 await f.db.batch(epoch.statements);
 assert.throws(()=>f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,56,0,6501,2000000,'contract-clock-v2')",generation),/invalid opening contract cutoff/);
 const scope={generation,seasonNumber:2,revision:6500,baselineDigest:baseline.digest};
 await assert.rejects(prepareOrderedFirstCutoff(f.db,{...scope,baselineDigest:'0'.repeat(64)},2000000));
 const plan=await prepareOrderedFirstCutoff(f.db,scope,2000000);
 const enter=f.db.prepare("UPDATE world_state SET day=1, phase='active', revision=6501 WHERE id=1");
 const statements=[plan.beforeDayEntry,enter,...plan.afterDayEntry];
 await assert.rejects(f.db.batch([plan.beforeDayEntry,...plan.afterDayEntry]));
 f.s.exec(`CREATE TRIGGER cutoff_review_hold BEFORE INSERT ON player_contract_day_cutoffs
  BEGIN SELECT RAISE(ABORT,'cutoff HOLD'); END;`);
 await assert.rejects(f.db.batch(statements),/cutoff HOLD/);
 assert.equal(f.s.prepare('SELECT revision FROM world_state WHERE id=1').get()?.revision,6500);
 f.s.exec('DROP TRIGGER cutoff_review_hold');
 const invalidSeal=f.db.prepare("INSERT INTO player_contract_day_cutoffs VALUES(?,56,1,6501,2000000,'contract-clock-v2')").bind(generation);
 await assert.rejects(f.db.batch([enter,invalidSeal]),/invalid opening contract cutoff/);
 assert.equal(f.s.prepare('SELECT revision FROM world_state WHERE id=1').get()?.revision,6500);
 await f.db.batch(statements);
 const result=f.s.prepare('SELECT tick,sealed_order,world_revision FROM player_contract_day_cutoffs').get();
 assert.deepEqual({...result},{tick:56,sealed_order:0,world_revision:6501});
 await assert.rejects(f.db.batch(statements));
 const reviewed=await review(f.db,baseline.manifest,reviewScope,[1]);
 await f.db.batch(reviewed.guards);
});
const newPlayer=(f:ReturnType<typeof fixture>,id:number,batch='new',season=2)=>f.run('INSERT INTO generated_players(id,world_generation,entry_season,batch_id,created_at) VALUES(?,?,?,?,2001)',id,generation,season,batch);
const newBatch=(f:ReturnType<typeof fixture>,count=2)=>f.run("INSERT INTO player_generation_drafts VALUES('new',?,2,'committed',?,2001)",generation,count);
scenario('composed review shares global guards and binds latest and sealed projections',async f=>{
 f.add(1);f.add(2);f.term(1,1);const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 const single=await review(f.db,a.manifest,reviewScope,[1]);const both=await review(f.db,a.manifest,reviewScope,[2,1]);
 assert.equal(both.guards.length,single.guards.length+1);
 assert.equal(both.populationCount,2);assert.equal(both.laterEntrantCount,0);assert.deepEqual(both.players.map(p=>p.playerId),[1,2]);
 assert.equal(both.players[0].current?.id,1);assert.equal(both.players[1].current,null);assert.equal(both.baselineDigest,a.digest);
 assert.equal(both.digest,(await review(f.db,a.manifest,reviewScope,[1,2])).digest);await f.db.batch(both.guards);
 const sealed=await review(f.db,a.manifest,reviewScope,[1,2],{kind:'sealed',tick:56});await f.db.batch(sealed.guards);
 assert.equal(sealed.players[0].watermark,0);assert.deepEqual(sealed.players[0].current,both.players[0].current);
 f.run('UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000001');await assert.rejects(f.db.batch(sealed.guards));
 newPlayer(f,3);await assert.rejects(f.db.batch(both.guards));await assert.rejects(review(f.db,a.manifest,reviewScope,[1]));
});
scenario('composed review validates every later batch and refuses uncertain same-season seal membership',async f=>{
 f.add(1);f.term(1,1);const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 newPlayer(f,2);newPlayer(f,3);await assert.rejects(review(f.db,a.manifest,reviewScope,[1]));newBatch(f);
 const p=await review(f.db,a.manifest,reviewScope,[1,2,3]);assert.equal(p.laterEntrantCount,2);assert.equal(p.populationCount,3);assert.equal(p.players[2].current,null);await f.db.batch([...p.guards]);
 await assert.rejects(review(f.db,a.manifest,reviewScope,[2],{kind:'sealed',tick:56}));
 await f.db.batch((await review(f.db,a.manifest,reviewScope,[1],{kind:'sealed',tick:56})).guards);
 f.run("UPDATE player_generation_drafts SET status='preview'");await assert.rejects(review(f.db,a.manifest,reviewScope,[1]));await assert.rejects(f.db.batch([...p.guards]));
 f.run("UPDATE player_generation_drafts SET status='committed',count=1");await assert.rejects(review(f.db,a.manifest,reviewScope,[1]));
 f.run('UPDATE player_generation_drafts SET count=2');await f.db.batch([...p.guards]);
 f.run('UPDATE generated_players SET entry_season=1 WHERE id=2');await assert.rejects(review(f.db,a.manifest,reviewScope,[1]));
});
scenario('composed review rejects identity reuse, mixed scope, duplicate selection and missing seal',async f=>{
 f.add(1);f.add(3);const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 for(const ids of [[],[1,1],[9],Array.from({length:65},(_,i)=>i+1)])await assert.rejects(review(f.db,a.manifest,reviewScope,ids));
 await assert.rejects(review(f.db,a.manifest,{...reviewScope,revision:6502},[1]));
 await assert.rejects(review(f.db,{...a.manifest,authorityDigest:'c'.repeat(64)},reviewScope,[1]));
 newPlayer(f,2);newBatch(f,1);await assert.rejects(review(f.db,a.manifest,reviewScope,[1]));
 f.run('DELETE FROM generated_players WHERE id=2');newPlayer(f,4,'batch');await assert.rejects(review(f.db,a.manifest,reviewScope,[1]));
 f.run('DELETE FROM generated_players WHERE id=4');await f.db.batch((await review(f.db,a.manifest,reviewScope,[1])).guards);
 f.run('DELETE FROM player_contract_day_cutoffs');await assert.rejects(review(f.db,a.manifest,reviewScope,[1]));
});
scenario('composed review binds real V3 receipts and guards a sealed result against later cancellation',async f=>{
 f.add(1);f.add(2);f.term(1,1);
 f.run("INSERT INTO player_agent_mandates VALUES(1,1,?,'agent',0,NULL,1000,'mandate-1',0,NULL)",generation);
 f.run('UPDATE player_signed_contracts SET signed_mandate_id=1,ai_demand_cc=NULL WHERE id=1');
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 const {prepareOrderedRenewalReceipt:prepare}=await import('../src/ordered-renewal-receipt.ts');
 const q={generation,playerId:1,clubKey:'IT-1',operationKey:'renew-1',consentDigest:hash,oldContractId:1,kind:'renewal' as const,terms:{durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',signedMandateId:1}};
 const p={schema:'contract-renewal-facts-v3' as const,request:q,operationOrder:1,observedTick:56,worldRevision:6501,recordedAtMs:2000001,successorContractId:2};
 const store=async(input:unknown)=>{const e=await prepare(f.db,input),r=e.receipt,o=r.operationOrder,v=r.request;
  f.run('INSERT INTO player_contract_clock_operations(generation,operation_order,observed_tick,world_revision,recorded_at_ms,kind,operation_key,request_hash,result_digest,result_json) VALUES(?,?,?,?,?,?,?,?,?,?)',generation,o,r.observedTick,r.worldRevision,r.recordedAtMs,v.kind,v.operationKey,e.requestHash,e.resultDigest,e.resultJson);
  f.run('INSERT INTO pc_clock_fact_completions VALUES(?,?)',generation,o);f.run('INSERT INTO pc_clock_fact_obligations VALUES(?,?)',generation,o);
  f.run('INSERT INTO pc_contract_term_events VALUES(?,?,?,?,?,?,?,?)',generation,o,1,v.kind,v.kind==='renewal'?57:56,v.kind==='renewal'?0:o,2,v.kind==='renewal'?null:1);
 };
 await store(p);
 f.run("INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,closed_tick,close_reason,clock_start_order,clock_signed_order,clock_end_event_order) VALUES(2,1,?,'IT-1',2000001,57,2,168,100,40,100,200,'contract-draft-v1',1,NULL,?,NULL,NULL,0,1,NULL)",generation,'pc-clock:'+generation+':1:term');
 const scope={...reviewScope,watermark:1};const live=await review(f.db,a.manifest,scope,[1,2]);await f.db.batch(live.guards);
 assert.equal(live.players[0].future?.id,2);assert.equal(live.players[0].current?.end.tick,57);
 const sealed=await review(f.db,a.manifest,scope,[1],{kind:'sealed',tick:56});assert.equal(sealed.players[0].current?.end.tick,112);
 const {terms:_,...request}=q;await store({...p,operationOrder:2,recordedAtMs:2000002,request:{...request,kind:'renewal_cancel',operationKey:'cancel-2',renewalOrder:1,successorContractId:2}});
 await assert.rejects(f.db.batch(sealed.guards));
 const latest=await review(f.db,a.manifest,{...scope,watermark:2},[1]);assert.equal(latest.players[0].future,null);assert.equal(latest.players[0].current?.end.tick,112);
 const again=await review(f.db,a.manifest,{...scope,watermark:2},[1],{kind:'sealed',tick:56});assert.deepEqual(again.players[0],sealed.players[0]);await f.db.batch(again.guards);
});

import {createOrderedReviewBudget as budget} from '../src/ordered-review-budget.ts';
scenario('review meter reserves final atomic batch and rejects foreign statements and exhausted budget',async f=>{
 const meter=budget(f.db,{maxCalls:3,maxBatchStatements:3,maxBatchPayloadBytes:20000});
 const db=meter.db;
 await db.prepare('SELECT 1').first();
 await db.batch([db.prepare('SELECT 2'),db.prepare('SELECT 3')]);
 await assert.rejects(db.prepare('SELECT 4').first(),/ordered_review_budget_exceeded/);
 await assert.rejects(meter.finish([f.db.prepare('SELECT 1')]),/ordered_review_budget_exceeded/);
 await meter.finish([db.prepare('SELECT 5')]);
 assert.deepEqual(meter.metrics(),{calls:3,statements:4,largestBatch:2,maxBindings:0,maxSqlBytes:8,maxValueBytes:0,totalPayloadBytes:32,finished:true});
 assert.throws(()=>db.prepare('SELECT 6'),/ordered_review_budget_exceeded/);
});
scenario('review meter rejects oversize statements before execution and preserves failed batch rollback',async f=>{
 const meter=budget(f.db,{maxCalls:5,maxBatchStatements:2,maxBatchPayloadBytes:1000}),db=meter.db;
 assert.throws(()=>db.prepare(' '.repeat(100001)),/ordered_review_budget_exceeded/);
 assert.throws(()=>db.prepare('SELECT 1').bind(...Array(101).fill(1)),/ordered_review_budget_exceeded/);
 assert.throws(()=>db.prepare('SELECT ?').bind('é'.repeat(1000001)),/ordered_review_budget_exceeded/);
 await assert.rejects(db.batch([db.prepare('SELECT 1'),db.prepare('SELECT 2'),db.prepare('SELECT 3')]),/ordered_review_budget_exceeded/);
 await assert.rejects(db.prepare('SELECT ?').bind('é'.repeat(500)).first(),/ordered_review_budget_exceeded/);
 assert.equal(meter.metrics().calls,0);
 await assert.rejects(meter.finish([db.prepare('UPDATE world_state SET revision=6501'),db.prepare('INSERT INTO world_state(id,generation) VALUES(2,?)').bind(generation)]));
 assert.equal(f.s.prepare('SELECT revision FROM world_state').get()!.revision,6500);
 assert.equal(meter.metrics().finished,true);
 await assert.rejects(meter.finish([]),/ordered_review_budget_exceeded/);
});
scenario('measures 6400-player composed review in one bounded final transaction',async f=>{
 f.s.exec('BEGIN');for(let i=1;i<=6400;i++){f.add(i);f.term(i,i)}f.s.exec('COMMIT');
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 const meter=budget(f.db,{maxCalls:1000,maxBatchStatements:1000,maxBatchPayloadBytes:8000000});
 const p=await review(meter.db,a.manifest,reviewScope,[1,6400]);
 await meter.finish(p.guards);
 const m=meter.metrics();assert.equal(p.populationCount,6400);assert.equal(p.players.length,2);
 assert.ok(m.calls>50&&m.calls<1000);assert.equal(m.largestBatch,p.guards.length);assert.equal(m.finished,true);
 console.log('PC_F1_REVIEW_RESOURCE_PROBE',JSON.stringify(m));
});

import {prepareOrderedCheckpointReviewAdmission as admit} from '../src/ordered-checkpoint-review-admission.ts';
// Disposable review schema only. Deliberately not a migration or trusted
// checkpoint store; no reader is permitted to use it as activation evidence.
const checkpointReviewSql=`CREATE TABLE pc_review_checkpoints(
 generation TEXT NOT NULL,sequence INTEGER NOT NULL CHECK(sequence>0),digest TEXT NOT NULL CHECK(length(digest)=64),previous_digest TEXT NOT NULL,checkpoint_json TEXT NOT NULL CHECK(json_valid(checkpoint_json)),population_high_id INTEGER NOT NULL CHECK(population_high_id>0),
 PRIMARY KEY(generation,sequence),UNIQUE(generation,sequence,digest),UNIQUE(generation,digest),
 FOREIGN KEY(generation,sequence,digest) REFERENCES pc_review_checkpoint_completions(generation,sequence,digest) DEFERRABLE INITIALLY DEFERRED);
 CREATE TABLE pc_review_checkpoint_completions(generation TEXT NOT NULL,sequence INTEGER NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(generation,sequence,digest),
 FOREIGN KEY(generation,sequence,digest) REFERENCES pc_review_checkpoints(generation,sequence,digest));
 CREATE TRIGGER pc_review_checkpoint_append BEFORE INSERT ON pc_review_checkpoints BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM pc_review_checkpoints WHERE generation=NEW.generation AND (sequence=NEW.sequence OR digest=NEW.digest))
 OR EXISTS(SELECT 1 FROM pc_review_checkpoints c WHERE c.generation=NEW.generation AND NOT EXISTS(SELECT 1 FROM pc_review_checkpoint_completions p WHERE p.generation=c.generation AND p.sequence=c.sequence AND p.digest=c.digest))
 OR NEW.sequence<>COALESCE((SELECT MAX(sequence) FROM pc_review_checkpoints WHERE generation=NEW.generation),0)+1
 OR NEW.previous_digest IS NOT COALESCE((SELECT digest FROM pc_review_checkpoints WHERE generation=NEW.generation ORDER BY sequence DESC LIMIT 1),(SELECT baseline_digest FROM player_contract_clock_epochs WHERE generation=NEW.generation))
 OR NOT EXISTS(SELECT 1 FROM world_state WHERE id=1 AND generation=NEW.generation)
 OR json_extract(NEW.checkpoint_json,'$.schema') IS NOT 'contract-checkpoint-v1'
 OR json_extract(NEW.checkpoint_json,'$.epoch.generation') IS NOT NEW.generation
 OR json_extract(NEW.checkpoint_json,'$.sequence') IS NOT NEW.sequence
 OR json_extract(NEW.checkpoint_json,'$.previousDigest') IS NOT NEW.previous_digest
 THEN RAISE(ABORT,'invalid review checkpoint append') END; END;
 CREATE TRIGGER pc_review_checkpoint_completion_insert BEFORE INSERT ON pc_review_checkpoint_completions BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM pc_review_checkpoint_completions WHERE generation=NEW.generation AND sequence=NEW.sequence)
 OR NOT EXISTS(SELECT 1 FROM pc_review_checkpoints WHERE generation=NEW.generation AND sequence=NEW.sequence AND digest=NEW.digest)
 THEN RAISE(ABORT,'invalid review completion') END; END;
 CREATE TRIGGER pc_review_checkpoint_update BEFORE UPDATE ON pc_review_checkpoints BEGIN SELECT RAISE(ABORT,'immutable review checkpoint'); END;
 CREATE TRIGGER pc_review_checkpoint_delete BEFORE DELETE ON pc_review_checkpoints BEGIN SELECT RAISE(ABORT,'immutable review checkpoint'); END;
 CREATE TRIGGER pc_review_completion_update BEFORE UPDATE ON pc_review_checkpoint_completions BEGIN SELECT RAISE(ABORT,'immutable review completion'); END;
 CREATE TRIGGER pc_review_completion_delete BEFORE DELETE ON pc_review_checkpoint_completions BEGIN SELECT RAISE(ABORT,'immutable review completion'); END;`;
const {generation: _reviewGeneration,...checkpointScope}=reviewScope;
async function checkpointFixture(f:ReturnType<typeof fixture>){
 f.add(1);f.term(1,1);const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 f.s.exec('PRAGMA foreign_keys=ON;'+checkpointReviewSql);return a;
}
const advanceReviewDay=(f:ReturnType<typeof fixture>)=>{f.run('UPDATE world_state SET day=2,revision=6502');f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,57,0,6502,2000001,'contract-clock-v2')",generation);return {...checkpointScope,day:2,revision:6502};};
scenario('review checkpoint append and completion are atomic, immutable and single-head',async f=>{
 const a=await checkpointFixture(f),p=await admit(f.db,a.manifest,checkpointScope),race=await admit(f.db,a.manifest,checkpointScope);
 assert.equal(p.reviewOnly,true);assert.equal(p.checkpoint.sequence,1);
 await assert.rejects(f.db.batch(p.statements.slice(0,-2))); // missing deferred completion
 assert.equal(f.s.prepare('SELECT COUNT(*) n FROM pc_review_checkpoints').get()!.n,0);
 await f.db.batch(p.statements);await assert.rejects(f.db.batch(race.statements));
 for(const sql of ['UPDATE pc_review_checkpoints SET digest=digest','DELETE FROM pc_review_checkpoints','UPDATE pc_review_checkpoint_completions SET digest=digest','DELETE FROM pc_review_checkpoint_completions','INSERT OR REPLACE INTO pc_review_checkpoints SELECT * FROM pc_review_checkpoints','INSERT OR REPLACE INTO pc_review_checkpoint_completions SELECT * FROM pc_review_checkpoint_completions'])assert.throws(()=>f.s.exec(sql));
 await assert.rejects(admit(f.db,a.manifest,checkpointScope));
 const scope=advanceReviewDay(f),next=await admit(f.db,a.manifest,scope);
 assert.equal(next.checkpoint.sequence,2);assert.equal(next.checkpoint.previousDigest,p.digest);await f.db.batch(next.statements);
 assert.equal(f.s.prepare('SELECT COUNT(*) n FROM pc_review_checkpoint_completions').get()!.n,2);
});
scenario('review checkpoint source and predecessor seal drift abort the final transaction',async f=>{
 const a=await checkpointFixture(f),p=await admit(f.db,a.manifest,checkpointScope);
 f.run('UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000002');await assert.rejects(f.db.batch(p.statements));
 f.run('UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000000');await f.db.batch(p.statements);
 const scope=advanceReviewDay(f),next=await admit(f.db,a.manifest,scope);
 f.run('UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000003 WHERE tick=56');await assert.rejects(f.db.batch(next.statements));
 f.run('UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000000 WHERE tick=56');
 f.run('UPDATE world_state SET generation=?','00000000-0000-4000-8000-000000000002');await assert.rejects(f.db.batch(next.statements));
 assert.equal(f.s.prepare('SELECT COUNT(*) n FROM pc_review_checkpoints').get()!.n,1);
});
scenario('review checkpoint checks actual V3 suffix receipt and rolls back on fact drift',async f=>{
 f.add(1);f.term(1,1);f.run("INSERT INTO player_agent_mandates VALUES(1,1,?,'agent',0,NULL,1000,'mandate-1',0,NULL)",generation);f.run('UPDATE player_signed_contracts SET signed_mandate_id=1,ai_demand_cc=NULL WHERE id=1');
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);f.s.exec('PRAGMA foreign_keys=ON;'+checkpointReviewSql);
 const first=await admit(f.db,a.manifest,checkpointScope);await f.db.batch(first.statements);
 const {prepareOrderedRenewalReceipt:prepare}=await import('../src/ordered-renewal-receipt.ts');
 const request={generation,playerId:1,clubKey:'IT-1',operationKey:'renew-1',consentDigest:hash,oldContractId:1,kind:'renewal' as const,terms:{durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',signedMandateId:1}};
 const p=await prepare(f.db,{schema:'contract-renewal-facts-v3',request,operationOrder:1,observedTick:56,worldRevision:6501,recordedAtMs:2000001,successorContractId:2});
 f.run('INSERT INTO player_contract_clock_operations(generation,operation_order,observed_tick,world_revision,recorded_at_ms,kind,operation_key,request_hash,result_digest,result_json) VALUES(?,1,56,6501,2000001,?,?,?,?,?)',generation,request.kind,request.operationKey,p.requestHash,p.resultDigest,p.resultJson);
 f.run('INSERT INTO pc_clock_fact_completions VALUES(?,1)',generation);f.run('INSERT INTO pc_clock_fact_obligations VALUES(?,1)',generation);
 f.run("INSERT INTO pc_contract_term_events VALUES(?,1,1,'renewal',57,0,2,NULL)",generation);
 f.run("INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,closed_tick,close_reason,clock_start_order,clock_signed_order,clock_end_event_order) VALUES(2,1,?,'IT-1',2000001,57,2,168,100,40,100,200,'contract-draft-v1',1,NULL,?,NULL,NULL,0,1,NULL)",generation,'pc-clock:'+generation+':1:term');
 const scope={...checkpointScope,watermark:1},next=await admit(f.db,a.manifest,scope);
 assert.equal(next.checkpoint.previousDigest,first.digest);f.run('UPDATE player_signed_contracts SET annual_salary_cc=101 WHERE id=2');await assert.rejects(f.db.batch(next.statements));await assert.rejects(admit(f.db,a.manifest,scope));
 f.run('UPDATE player_signed_contracts SET annual_salary_cc=100 WHERE id=2');await f.db.batch(next.statements);assert.equal(next.checkpoint.scope.watermark,1);
 assert.notEqual(next.checkpoint.roots.terms,first.checkpoint.roots.terms);
 assert.equal(next.checkpoint.roots.mandates,first.checkpoint.roots.mandates);
 assert.equal(next.checkpoint.roots.population,first.checkpoint.roots.population);
 f.run('UPDATE world_state SET day=2,revision=6502');
 f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,57,1,6502,2000002,'contract-clock-v2')",generation);
 const laterScope={...scope,day:2,revision:6502},later=await admit(f.db,a.manifest,laterScope);
 // No new receipt in this segment: re-attestation must still detect a
 // tampered signature owned by an earlier completed checkpoint.
 f.run('UPDATE player_signed_contracts SET annual_salary_cc=101 WHERE id=2');
 await assert.rejects(f.db.batch(later.statements));await assert.rejects(admit(f.db,a.manifest,laterScope));
 f.run('UPDATE player_signed_contracts SET annual_salary_cc=100 WHERE id=2');
 await f.db.batch(later.statements);assert.equal(later.checkpoint.roots.terms,next.checkpoint.roots.terms);

});

import {prepareOrderedCheckpointState as checkpointState} from '../src/ordered-checkpoint-state.ts';
scenario('checkpoint state independently derives all roots and rejects stale source rows',async f=>{
 const a=await checkpointFixture(f);
 const state=await checkpointState(f.db,a.manifest,checkpointScope);assert.deepEqual(state.counts,{players:1,terms:1,mandates:0,overrides:0,events:0});
 await f.db.batch(state.guards);const p=await admit(f.db,a.manifest,checkpointScope);assert.deepEqual(p.checkpoint.roots,state.roots);
 newPlayer(f,2);newBatch(f,1);const after=await checkpointState(f.db,a.manifest,checkpointScope);
 assert.notEqual(after.roots.population,state.roots.population);assert.equal(after.roots.terms,state.roots.terms);assert.equal(after.roots.mandates,state.roots.mandates);
 await assert.rejects(f.db.batch(p.statements));
 f.run('DELETE FROM generated_players WHERE id=2');await f.db.batch(p.statements);
});
scenario('checkpoint state rejects unreceipted historical rows even at existing order',async f=>{
 const a=await checkpointFixture(f);const p=await admit(f.db,a.manifest,checkpointScope);await f.db.batch(p.statements);
 const scope=advanceReviewDay(f);const next=await admit(f.db,a.manifest,scope);
 f.run("UPDATE player_signed_contracts SET annual_salary_cc=126,ai_demand_cc=126 WHERE id=1");
 await assert.rejects(f.db.batch(next.statements));await assert.rejects(checkpointState(f.db,a.manifest,scope));
 f.run("UPDATE player_signed_contracts SET annual_salary_cc=125,ai_demand_cc=125 WHERE id=1");await f.db.batch(next.statements);
});

scenario('checkpoint predecessor roots reject internally consistent rewrites of prior seals and later entrant identities',async f=>{
 const a=await checkpointFixture(f);newPlayer(f,2);newBatch(f,1);
 const first=await admit(f.db,a.manifest,checkpointScope);await f.db.batch(first.statements);
 const day2=advanceReviewDay(f),second=await admit(f.db,a.manifest,day2);await f.db.batch(second.statements);
 f.run('UPDATE world_state SET day=3,revision=6503');f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,58,0,6503,2000002,'contract-clock-v2')",generation);
 const day3={...day2,day:3,revision:6503};
 f.run('UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000099 WHERE tick=56');
 await checkpointState(f.db,a.manifest,day3); // structurally valid but not the committed history
 await assert.rejects(admit(f.db,a.manifest,day3));
 f.run('UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000000 WHERE tick=56');
 f.run('UPDATE generated_players SET created_at=2002 WHERE id=2');f.run('UPDATE player_generation_drafts SET committed_at=2002');
 await checkpointState(f.db,a.manifest,day3);
 await assert.rejects(admit(f.db,a.manifest,day3));
 f.run('UPDATE generated_players SET created_at=2001 WHERE id=2');f.run('UPDATE player_generation_drafts SET committed_at=2001');
 const third=await admit(f.db,a.manifest,day3);await f.db.batch(third.statements);
 assert.equal(third.checkpoint.previousDigest,second.digest);
});
scenario('checkpoint predecessor allows receipted season boundary closures without rewriting the old roots',async f=>{
 f.add(1);f.term(1,1);f.run("INSERT INTO player_agent_mandates VALUES(1,1,?,'agent',0,NULL,1000,'mandate-1',0,NULL)",generation);
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);f.s.exec('PRAGMA foreign_keys=ON;'+checkpointReviewSql);
 for(let tick=57;tick<=111;tick++)f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,?,2000001,'contract-clock-v2')",generation,tick,6501+tick-56);
 f.run("UPDATE world_state SET day=56,revision=6557,phase='closed'");
 const end={...checkpointScope,day:56,revision:6557,phase:'closed' as const};
 const first=await admit(f.db,a.manifest,end);await f.db.batch(first.statements);
 const {prepareOrderedBoundaryReceipt:prepare}=await import('../src/ordered-season-boundary-receipt.ts');
 const receipt={schema:'contract-boundary-facts-v1',request:{generation,operationKey:'boundary-112',boundaryTick:112,qualificationDigest:hash},operationOrder:1,worldRevision:6557,recordedAtMs:2000002,termClosures:[[1,1,'retirement','primary']],mandateClosures:[[1,1]]};
 const p=await prepare(f.db,receipt);
 f.run("INSERT INTO player_contract_clock_operations(generation,operation_order,observed_tick,world_revision,recorded_at_ms,kind,operation_key,request_hash,result_digest,result_json) VALUES(?,1,112,6557,2000002,'season_boundary',?,?,?,?)",generation,receipt.request.operationKey,p.requestHash,p.resultDigest,p.resultJson);
 f.run('INSERT INTO pc_clock_fact_completions VALUES(?,1)',generation);f.run('INSERT INTO pc_clock_fact_obligations VALUES(?,1)',generation);
 f.run("UPDATE player_signed_contracts SET clock_end_tick=112,clock_end_order=0,clock_end_event_order=1,clock_end_kind='retirement' WHERE id=1");
 f.run("UPDATE player_agent_mandates SET clock_end_tick=112,clock_end_order=0,clock_end_event_order=1,clock_end_kind='retirement' WHERE id=1");
 f.run("UPDATE world_state SET season_number=3,day=0,revision=6557,phase='preparing'");
 const opening={generation,seasonNumber:3,revision:6557,baselineDigest:a.digest};
 await assert.rejects(prepareOrderedSeasonOpeningCutoff(f.db,opening,'0'.repeat(64),2000003));
 const seal=await prepareOrderedSeasonOpeningCutoff(f.db,opening,p.resultDigest,2000003);
 const enter=f.db.prepare("UPDATE world_state SET day=1,revision=6558,phase='active'");
 const batch=[...seal.beforeDayEntry,enter,...seal.afterDayEntry];
 f.s.exec("CREATE TRIGGER reject_boundary_seal BEFORE INSERT ON player_contract_day_cutoffs WHEN NEW.tick=112 BEGIN SELECT RAISE(ABORT,'test boundary seal failure'); END");
 await assert.rejects(f.db.batch(batch),/test boundary seal failure/);
 assert.equal(f.s.prepare('SELECT day FROM world_state').get()?.day,0);
 f.s.exec('DROP TRIGGER reject_boundary_seal');
 await f.db.batch(batch);
 await assert.rejects(f.db.batch(batch));
 const scope={...checkpointScope,seasonNumber:3,revision:6558,watermark:1};
 const second=await admit(f.db,a.manifest,scope);await f.db.batch(second.statements);
 assert.notEqual(second.checkpoint.roots.terms,first.checkpoint.roots.terms);assert.notEqual(second.checkpoint.roots.mandates,first.checkpoint.roots.mandates);
 assert.equal(second.checkpoint.roots.population,first.checkpoint.roots.population);
 f.run('UPDATE world_state SET day=2,revision=6559');f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,113,1,6559,2000004,'contract-clock-v2')",generation);
 const next={...scope,day:2,revision:6559};
 // A fully rehashed old boundary receipt is internally consistent but cannot
 // replace the previous checkpoint's certified receipt header.
 const forged=await prepare(f.db,{...receipt,request:{...receipt.request,qualificationDigest:'f'.repeat(64)}});
 f.run('UPDATE player_contract_clock_operations SET request_hash=?,result_digest=?,result_json=?',forged.requestHash,forged.resultDigest,forged.resultJson);
 await checkpointState(f.db,a.manifest,next);await assert.rejects(admit(f.db,a.manifest,next));
 f.run('UPDATE player_contract_clock_operations SET request_hash=?,result_digest=?,result_json=?',p.requestHash,p.resultDigest,p.resultJson);
 await f.db.batch((await admit(f.db,a.manifest,next)).statements);
});


import {checkpointFactFences} from './fixtures/checkpoint-history-fences.ts';
const checkpointFactFencesSql=()=>checkpointFactFences().join('\n');
scenario('checkpoint fences reject mutation and second append while current-generation completion is pending',async f=>{
 const a=await checkpointFixture(f);
 await f.db.batch((await admit(f.db,a.manifest,checkpointScope)).statements);
 f.s.exec(checkpointFactFencesSql());
 const scope=advanceReviewDay(f),next=await admit(f.db,a.manifest,scope);
 const insert='INSERT INTO pc_review_checkpoints(generation,sequence,digest,previous_digest,checkpoint_json,population_high_id) VALUES(?,?,?,?,?,?)';
 f.s.exec('BEGIN');
 try{
  f.run(insert,generation,2,next.digest,next.checkpoint.previousDigest,JSON.stringify(next.checkpoint),1);
  assert.throws(()=>f.run('UPDATE world_state SET revision=6503'),/checkpoint history fence/);
  assert.throws(()=>f.run("UPDATE generated_players SET payload_json='{}' WHERE id=1"),/checkpoint history fence/);
  const third={...next.checkpoint,sequence:3,previousDigest:next.digest};
  assert.throws(()=>f.run(insert,generation,3,'f'.repeat(64),next.digest,JSON.stringify(third),1),/invalid review checkpoint append/);
  await assert.rejects(admit(f.db,a.manifest,scope),/ordered_checkpoint_review_admission_invalid/);
  assert.throws(()=>f.run('INSERT INTO pc_review_checkpoint_completions VALUES(?,?,?)',generation,2,'e'.repeat(64)),/invalid review completion/);
  f.run('INSERT INTO pc_review_checkpoint_completions VALUES(?,?,?)',generation,2,next.digest);
  f.run("UPDATE generated_players SET payload_json='{}' WHERE id=1");
  f.s.exec('COMMIT');
 }catch(e){f.s.exec('ROLLBACK');throw e}
 assert.equal(f.s.prepare('SELECT COUNT(*) n FROM pc_review_checkpoint_completions').get()!.n,2);
});
scenario('checkpoint fences prohibit historical update delete replace and backdated append',async f=>{
 const a=await checkpointFixture(f);newPlayer(f,2);newBatch(f,1);
 await f.db.batch((await admit(f.db,a.manifest,checkpointScope)).statements);f.s.exec(checkpointFactFencesSql());
 for(const sql of [
  'UPDATE player_signed_contracts SET annual_salary_cc=126,ai_demand_cc=126 WHERE id=1',
  'DELETE FROM player_signed_contracts WHERE id=1',
  'INSERT OR REPLACE INTO player_signed_contracts SELECT * FROM player_signed_contracts WHERE id=1',
  'UPDATE generated_players SET created_at=2002 WHERE id=2',
  'DELETE FROM generated_players WHERE id=2',
  'INSERT OR REPLACE INTO generated_players SELECT * FROM generated_players WHERE id=2',
  'UPDATE player_generation_drafts SET committed_at=2002',
  'DELETE FROM player_generation_drafts',
  'INSERT OR REPLACE INTO player_generation_drafts SELECT * FROM player_generation_drafts',
  'UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000099',
  'DELETE FROM player_contract_day_cutoffs',
  'INSERT OR REPLACE INTO player_contract_day_cutoffs SELECT * FROM player_contract_day_cutoffs',
  'UPDATE player_contract_clock_epochs SET baseline_revision=6501',
  'DELETE FROM opening_world_runs WHERE batch_index=0',
  'UPDATE admin_operations SET request_hash=request_hash',
  "UPDATE world_state SET generation='00000000-0000-4000-8000-000000000002'",
  "UPDATE world_state SET revision=6499",
 ])assert.throws(()=>f.s.exec(sql),/checkpoint history fence/,sql);
 // A different primary key must not bypass the production composite UNIQUE
 // key when SQLite REPLACE skips DELETE triggers (recursive_triggers=OFF).
 const publication=f.s.prepare("SELECT * FROM admin_operations WHERE id='publication'").get();
 for(const recursive of [0,1]){
  f.s.exec('PRAGMA recursive_triggers='+recursive);
  assert.throws(()=>f.s.exec("INSERT OR REPLACE INTO admin_operations SELECT 'replacement',generation,command,expected_revision,resulting_revision,request_hash,outcome_json,idempotency_key FROM admin_operations WHERE id='publication'"),/checkpoint history fence/);
  assert.deepEqual(f.s.prepare("SELECT * FROM admin_operations WHERE id='publication'").get(),publication);
 }
 f.s.exec("INSERT INTO admin_operations SELECT 'new-operation',generation,'unrelated-command',expected_revision,resulting_revision,request_hash,outcome_json,'fresh-key' FROM admin_operations WHERE id='publication'");
 f.s.exec("INSERT INTO admin_operations SELECT 'other-generation','00000000-0000-4000-8000-000000000002','unrelated-command',expected_revision,resulting_revision,request_hash,outcome_json,idempotency_key FROM admin_operations WHERE id='publication'");
 assert.equal(f.s.prepare('SELECT COUNT(*) n FROM admin_operations').get()!.n,3);
 // Purely sporting payload changes are outside the identity root.
 f.run(`UPDATE generated_players SET payload_json='{"career_status":"active","age":20}' WHERE id=2`);
 const scope=advanceReviewDay(f);await f.db.batch((await admit(f.db,a.manifest,scope)).statements);
});
scenario('checkpoint fences permit only prospective ordered facts and freeze them at completion',async f=>{
 f.add(1);f.term(1,1);const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);f.s.exec('PRAGMA foreign_keys=ON;'+checkpointReviewSql);
 await f.db.batch((await admit(f.db,a.manifest,checkpointScope)).statements);f.s.exec(checkpointFactFencesSql());
 // Deliberately test the storage fence separately from receipt semantics.
 // Only the real writer/receipt admission may certify this synthetic operation.
 const writeOp=(order:number,key:string)=>f.run("INSERT INTO player_contract_clock_operations(generation,operation_order,observed_tick,world_revision,recorded_at_ms,kind,operation_key,request_hash,result_digest,result_json) VALUES(?,?,56,6501,2000001,'mutual_release',?,?,?,'{}')",generation,order,key,hash,hash);
 assert.throws(()=>writeOp(2,'gap'),/checkpoint history fence/);
 assert.throws(()=>f.run('UPDATE player_signed_contracts SET clock_end_tick=56,clock_end_order=1,clock_end_event_order=1,clock_end_kind=\'release\' WHERE id=1'),/checkpoint history fence/);
 writeOp(1,'release');
 assert.throws(()=>writeOp(2,'next'),/checkpoint history fence/);
 assert.throws(()=>f.run('INSERT INTO pc_clock_fact_completions VALUES(?,1)',generation),/checkpoint history fence/);
 f.run("UPDATE player_signed_contracts SET clock_end_tick=56,clock_end_order=1,clock_end_event_order=1,clock_end_kind='release' WHERE id=1");
 assert.throws(()=>f.run("UPDATE player_signed_contracts SET clock_end_tick=57 WHERE id=1"),/checkpoint history fence/);
 f.run('INSERT INTO pc_clock_fact_obligations VALUES(?,1)',generation);
 assert.throws(()=>writeOp(2,'next'),/checkpoint history fence/);
 f.run('INSERT INTO pc_clock_fact_completions VALUES(?,1)',generation);
 assert.throws(()=>writeOp(2,'release'),/checkpoint history fence/);
 for(const sql of ['UPDATE player_contract_clock_operations SET result_json=result_json','DELETE FROM player_contract_clock_operations','INSERT OR REPLACE INTO player_contract_clock_operations SELECT * FROM player_contract_clock_operations','INSERT INTO pc_contract_term_events VALUES(\''+generation+"',1,1,'release',56,1,NULL,NULL)",'DELETE FROM pc_clock_fact_completions','INSERT OR REPLACE INTO pc_clock_fact_obligations SELECT * FROM pc_clock_fact_obligations'])assert.throws(()=>f.s.exec(sql),/checkpoint history fence/,sql);
 assert.equal(f.s.prepare('SELECT clock_end_event_order FROM player_signed_contracts WHERE id=1').get()!.clock_end_event_order,1);
 // No real receipt was created: the composed admission must still fail closed.
 await assert.rejects(admit(f.db,a.manifest,{...checkpointScope,watermark:1}));
});
scenario('checkpoint fences preserve a real V3 renewal and admit a complete new generation batch',async f=>{
 f.add(1);f.term(1,1);f.run("INSERT INTO player_agent_mandates VALUES(1,1,?,'agent',0,NULL,1000,'mandate-1',0,NULL)",generation);f.run('UPDATE player_signed_contracts SET signed_mandate_id=1,ai_demand_cc=NULL WHERE id=1');
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);f.s.exec('PRAGMA foreign_keys=ON;'+checkpointReviewSql);
 const first=await admit(f.db,a.manifest,checkpointScope);await f.db.batch(first.statements);f.s.exec(checkpointFactFencesSql());
 const {prepareOrderedRenewalReceipt:prepare}=await import('../src/ordered-renewal-receipt.ts');
 const request={generation,playerId:1,clubKey:'IT-1',operationKey:'renew-1',consentDigest:hash,oldContractId:1,kind:'renewal' as const,terms:{durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',signedMandateId:1}};
 const p=await prepare(f.db,{schema:'contract-renewal-facts-v3',request,operationOrder:1,observedTick:56,worldRevision:6501,recordedAtMs:2000001,successorContractId:2});
 f.s.exec('BEGIN');
 f.run('INSERT INTO player_contract_clock_operations(generation,operation_order,observed_tick,world_revision,recorded_at_ms,kind,operation_key,request_hash,result_digest,result_json) VALUES(?,1,56,6501,2000001,?,?,?,?,?)',generation,request.kind,request.operationKey,p.requestHash,p.resultDigest,p.resultJson);
 f.run('INSERT INTO pc_clock_fact_obligations VALUES(?,1)',generation);
 f.run("INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,closed_tick,close_reason,clock_start_order,clock_signed_order,clock_end_event_order) VALUES(2,1,?,'IT-1',2000001,57,2,168,100,40,100,200,'contract-draft-v1',1,NULL,?,NULL,NULL,0,1,NULL)",generation,'pc-clock:'+generation+':1:term');
 f.run("INSERT INTO pc_contract_term_events VALUES(?,1,1,'renewal',57,0,2,NULL)",generation);
 f.run('INSERT INTO pc_clock_fact_completions VALUES(?,1)',generation);f.s.exec('COMMIT');
 assert.throws(()=>f.run('UPDATE pc_contract_term_events SET effective_tick=58'),/checkpoint history fence/);
 assert.throws(()=>f.run('UPDATE player_agent_mandates SET account_id=\'other\''),/checkpoint history fence/);
 const next=await admit(f.db,a.manifest,{...checkpointScope,watermark:1});await f.db.batch(next.statements);
 f.s.exec('BEGIN');f.run("INSERT INTO player_generation_drafts VALUES('new',?,2,'preview',1,NULL)",generation);newPlayer(f,2);f.run("UPDATE player_generation_drafts SET status='committed',committed_at=2001 WHERE id='new'");f.s.exec('COMMIT');
 f.run('UPDATE world_state SET day=2,revision=6502');f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,57,1,6502,2000002,'contract-clock-v2')",generation);
 const later=await admit(f.db,a.manifest,{...checkpointScope,day:2,revision:6502,watermark:1});await f.db.batch(later.statements);
 assert.equal(later.checkpoint.previousDigest,next.digest);assert.notEqual(later.checkpoint.roots.population,next.checkpoint.roots.population);assert.equal(later.checkpoint.roots.terms,next.checkpoint.roots.terms);
});

import {prepareOrderedV3WriteCandidate as v3Candidate} from '../src/ordered-v3-write-candidate.ts';
import {prepareOrderedMixedAdmission as mixedAdmission} from '../src/ordered-mixed-admission.ts';
import {prepareOrderedMixedV2WriteCandidate as mixedV2} from '../src/ordered-v2-mixed-write-candidate.ts';
import {canonicalHash} from '../src/catalogue-snapshot.ts';
scenario('bounded V3 candidate atomically renews and retracts through a disposable writer, pins F4 and preserves replay',async f=>{
 f.add(1);f.add(2);f.term(1,1);
 f.run("INSERT INTO player_agent_mandates VALUES(1,1,?,'agent',0,NULL,1000,'mandate-1',0,NULL)",generation);
 f.run('UPDATE player_signed_contracts SET signed_mandate_id=1,ai_demand_cc=NULL WHERE id=1');
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 f.s.exec("CREATE TABLE player_accounts(id TEXT PRIMARY KEY,status TEXT,email_verified_at INTEGER); INSERT INTO player_accounts VALUES('agent','active',1); CREATE TABLE progression_daily_events(generation TEXT,phase TEXT,season INTEGER,day INTEGER)");
 const q={generation,playerId:1,clubKey:'IT-1',operationKey:'v3-renew-1',consentDigest:hash,oldContractId:1,kind:'renewal' as const,terms:{durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',signedMandateId:1}};
 const p={schema:'contract-renewal-facts-v3' as const,request:q,operationOrder:1,observedTick:56,worldRevision:6501,recordedAtMs:2000001,successorContractId:2};
 const make=(input:unknown=p,scope=reviewScope)=>v3Candidate(f.db,a.manifest,scope,input);
 const count=()=>Number(f.s.prepare('SELECT COUNT(*) n FROM player_contract_clock_operations').get()!.n);
 for(const bad of [{...p,operationOrder:2},{...p,worldRevision:6502},{...p,successorContractId:1},{...p,request:{...q,terms:{...q.terms,signedMandateId:2}}},{...p,request:{...q,terms:{...q.terms,maximumCc:201}}}])await assert.rejects(make(bad));
 const first=await make(),race=await make();assert.equal(first.kind,'fresh');
 // No trigger: the receipt alone cannot satisfy postconditions; roll back.
 await assert.rejects(f.db.batch(first.statements));assert.equal(count(),0);
 f.run("INSERT INTO progression_daily_events VALUES(?,'Pending',2,2)",generation);
 await assert.rejects(make());await assert.rejects(f.db.batch(first.statements));assert.equal(count(),0);
 f.run('DELETE FROM progression_daily_events');
 f.run("UPDATE player_accounts SET status='disabled'");await assert.rejects(make());await assert.rejects(f.db.batch(first.statements));assert.equal(count(),0);
 f.run("UPDATE player_accounts SET status='active'");
 // TEST ONLY, deliberately reduced schema and synthetic writer. Actual
 // activation SQL, independent authority and financial guards remain HOLD.
 const j=(key:string)=>"json_extract(NEW.result_json,'$."+key+"')";
 const field=(key:string)=>j('request.'+key),term=(key:string)=>field('terms.'+key);
 f.s.exec(`CREATE TRIGGER review_v3_writer AFTER INSERT ON player_contract_clock_operations WHEN json_extract(NEW.result_json,'$.schema')='contract-renewal-facts-v3' BEGIN
 INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,closed_tick,close_reason,clock_start_order,clock_signed_order,clock_end_event_order)
 SELECT ${j('successorContractId')},${field('playerId')},NEW.generation,${field('clubKey')},NEW.recorded_at_ms,NEW.observed_tick+1,${term('durationSeasons')},((NEW.observed_tick+1)/56+${term('durationSeasons')})*56,${term('annualSalaryCc')},${term('minimumCc')},${term('referenceCc')},${term('maximumCc')},${term('policyVersion')},${term('signedMandateId')},NULL,'pc-clock:'||NEW.generation||':'||NEW.operation_order||':term',NULL,NULL,0,NEW.operation_order,NULL WHERE NEW.kind='renewal';
 INSERT INTO pc_contract_term_events VALUES(NEW.generation,NEW.operation_order,${field('oldContractId')},NEW.kind,CASE WHEN NEW.kind='renewal' THEN NEW.observed_tick+1 ELSE NEW.observed_tick END,CASE WHEN NEW.kind='renewal' THEN 0 ELSE NEW.operation_order END,${j('successorContractId')},${field('renewalOrder')});
 INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
 INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
 END`);
 await f.db.batch(first.statements);assert.equal(count(),1);
 await assert.rejects(f.db.batch(race.statements));assert.equal(count(),1);
 const scope1={...reviewScope,watermark:1};
 const replay=await make(p,scope1);assert.equal(replay.kind,'replay');await f.db.batch(replay.statements);assert.equal(count(),1);
 await assert.rejects(make({...p,request:{...q,consentDigest:'c'.repeat(64)}},scope1));
 await assert.rejects(make({...p,operationOrder:2,successorContractId:3,request:{...q,operationKey:'double-renew'}},scope1));
 const {terms:_,...old}=q;
 const cancel={...p,operationOrder:2,recordedAtMs:2000002,request:{...old,kind:'renewal_cancel' as const,operationKey:'v3-cancel-2',renewalOrder:1,successorContractId:2}};
 const c=await make(cancel,scope1);assert.equal(c.kind,'fresh');
 // Corrupt completion in a competing trigger must abort every new fact.
 f.s.exec("CREATE TRIGGER review_v3_fault AFTER INSERT ON pc_clock_fact_obligations WHEN NEW.operation_order=2 BEGIN DELETE FROM pc_clock_fact_completions WHERE operation_order=2; END");
 await assert.rejects(f.db.batch(c.statements));assert.equal(count(),1);
 f.s.exec('DROP TRIGGER review_v3_fault');
 await f.db.batch(c.statements);assert.equal(count(),2);
 const scope2={...reviewScope,watermark:2};
 const latest=await review(f.db,a.manifest,scope2,[1]);assert.equal(latest.players[0].future,null);assert.equal(latest.players[0].current?.end.tick,112);
 const sealed=await review(f.db,a.manifest,scope2,[1],{kind:'sealed',tick:56});assert.equal(sealed.players[0].current?.end.tick,112);assert.equal(sealed.players[0].watermark,0);
 assert.equal(Number(f.s.prepare('SELECT COUNT(*) n FROM player_signed_contracts').get()!.n),2);
 const replayCancel=await make(cancel,scope2);assert.equal(replayCancel.kind,'replay');await f.db.batch(replayCancel.statements);
 await assert.rejects(make({...cancel,operationOrder:3,request:{...cancel.request,operationKey:'repeat-cancel'}},scope2));
 assert.equal(count(),2);
 const next=await make({...p,operationOrder:3,successorContractId:3,recordedAtMs:2000003,request:{...q,operationKey:'v3-renew-3'}},scope2);
 await f.db.batch(next.statements);assert.equal(count(),3);
 const scope3={...scope2,watermark:3};
 assert.equal((await review(f.db,a.manifest,scope3,[1])).players[0].future?.id,3);
 // Common admission recognizes both receipt versions without reopening the
 // legacy V2 direct-column reader. A second player's V2 mandate is used
 // as a reduced, independently canonical historical receipt fixture.
 const v2Request={generation,playerId:2,operationKey:'mixed-v2-mandate',consentDigest:hash,action:{kind:'mandate_acquire' as const,accountId:'agent'}};
 const requestHash=await canonicalHash(['contract-structural-request-v2',v2Request]);
 const identity={generation,playerId:2,operationKey:v2Request.operationKey,requestHash,version:'v2' as const,kind:'mandate_acquire' as const};
 const admit=(scope=scope3,input:Parameters<typeof mixedAdmission>[3]=identity)=>mixedAdmission(f.db,a.manifest,scope,input);
 const fresh=await admit();assert.equal(fresh.kind,'fresh');if(fresh.kind!=='fresh')throw Error('expected fresh mixed admission');
 assert.equal(fresh.operationOrder,4);assert.equal(fresh.observedTick,56);assert.equal(fresh.history.players[0].mandate,null);
 await f.db.batch(fresh.guards);assert.equal(count(),3);
 f.run("INSERT INTO progression_daily_events VALUES(?,'Pending',2,2)",generation);
 await assert.rejects(admit());await assert.rejects(f.db.batch(fresh.guards));f.run('DELETE FROM progression_daily_events');
 f.run("UPDATE generated_players SET payload_json='{\"career_status\":\"retired\"}' WHERE id=2");
 await assert.rejects(admit());await assert.rejects(f.db.batch(fresh.guards));f.run("UPDATE generated_players SET payload_json='{\"career_status\":\"active\"}' WHERE id=2");
 const r={schema:'contract-facts-v2',generation,playerId:2,kind:'mandate_acquire',operationOrder:4,observedTick:56,worldRevision:6501,consentDigest:hash,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:null,newMandate:[2,'agent',56],signingKey:null,acquisitionKey:'pc-clock:'+generation+':4:mandate'};
 // Canonical fresh V2 candidate replaces the manually assembled receipt
 // batch. Keep the independent r/requestHash above as exact parity vectors.
 const makeV2=(scope=scope3,input=v2Request)=>mixedV2(f.db,a.manifest,scope,input,2000004);
 const v2=await makeV2(),v2Race=await makeV2();
 assert.equal(v2.kind,'fresh');if(v2.kind!=='fresh')throw Error('expected fresh V2 candidate');
 assert.deepEqual(v2.result,r);assert.equal(v2.requestHash,requestHash);assert.equal(v2.resultDigest,await canonicalHash(r));
 await assert.rejects(f.db.batch(v2.statements));assert.equal(count(),3);
 // Release is now supported, but not for a free agent or a binding
 // pending V3 renewal. Distinguish invalid scope from unsupported kind.
 await assert.rejects(mixedV2(f.db,a.manifest,scope3,{...v2Request,action:{kind:'mutual_release'}},2000004),/release_scope/);
 await assert.rejects(mixedV2(f.db,a.manifest,scope3,{...v2Request,playerId:1,action:{kind:'mutual_release'}},2000004),/release_scope/);
 await assert.rejects(mixedV2(f.db,a.manifest,scope3,{...v2Request,action:{kind:'precontract_dissolve'}},2000004),/dissolution_scope/);
 await assert.rejects(mixedV2(f.db,a.manifest,scope3,{...v2Request,action:{kind:'renewal',terms:{clubKey:'IT-1',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null}}},2000004),/kind_hold/);
 assert.equal(count(),3);
 await assert.rejects(makeV2(scope3,{...v2Request,playerId:1}));
 await assert.rejects(makeV2({...scope3,watermark:2}));
 await assert.rejects(makeV2(scope3,{...v2Request,action:{kind:'mandate_acquire',accountId:'missing'}}));
 f.run("UPDATE player_accounts SET status='disabled'");await assert.rejects(makeV2());await assert.rejects(f.db.batch(v2.statements));f.run("UPDATE player_accounts SET status='active'");
 f.run("INSERT INTO progression_daily_events VALUES(?,'Pending',2,2)",generation);await assert.rejects(makeV2());await assert.rejects(f.db.batch(v2.statements));f.run('DELETE FROM progression_daily_events');
 f.run("UPDATE generated_players SET payload_json='{\"career_status\":\"retired\"}' WHERE id=2");await assert.rejects(makeV2());await assert.rejects(f.db.batch(v2.statements));f.run("UPDATE generated_players SET payload_json='{\"career_status\":\"active\"}' WHERE id=2");
 // Disposable reduced writer only. Every fact is receipt-owned and the
 // candidate postconditions must detect an incomplete or unrelated write.
 f.s.exec(`CREATE TRIGGER review_v2_writer AFTER INSERT ON player_contract_clock_operations WHEN NEW.kind='mandate_acquire' AND json_extract(NEW.result_json,'$.schema')='contract-facts-v2' BEGIN
 INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,end_tick,acquired_at_ms,acquisition_key,clock_start_order,clock_end_event_order) VALUES(${j('playerId')},NEW.generation,${j('newMandate[1]')},NEW.observed_tick,NULL,NEW.recorded_at_ms,${j('acquisitionKey')},NEW.operation_order,NULL);
 INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
 INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
 END`);
 f.s.exec("CREATE TRIGGER review_v2_fault AFTER INSERT ON pc_clock_fact_obligations WHEN NEW.operation_order=4 BEGIN DELETE FROM pc_clock_fact_completions WHERE operation_order=4; END");
 await assert.rejects(f.db.batch(v2.statements));assert.equal(count(),3);assert.equal(Number(f.s.prepare('SELECT COUNT(*) n FROM player_agent_mandates').get()!.n),1);
 f.s.exec('DROP TRIGGER review_v2_fault');
 f.s.exec("CREATE TRIGGER review_v2_extra AFTER INSERT ON pc_clock_fact_obligations WHEN NEW.operation_order=4 BEGIN INSERT INTO pc_contract_term_events VALUES(NEW.generation,4,1,'renewal',57,0,3,NULL); END");
 await assert.rejects(f.db.batch(v2.statements));assert.equal(count(),3);f.s.exec('DROP TRIGGER review_v2_extra');
 await f.db.batch(v2.statements);
 await assert.rejects(f.db.batch(v2Race.statements));
 assert.equal(count(),4);await assert.rejects(f.db.batch(fresh.guards));
 const scope4={...scope3,watermark:4};
 const replayCandidate=await makeV2(scope4);assert.equal(replayCandidate.kind,'replay');assert.deepEqual(replayCandidate.result,r);await f.db.batch(replayCandidate.statements);
 await assert.rejects(makeV2(scope4,{...v2Request,consentDigest:'c'.repeat(64)}));
 await assert.rejects(makeV2(scope4,{...v2Request,operationKey:'duplicate-mandate'}));
 const replayV2=await admit(scope4);assert.equal(replayV2.kind,'replay');if(replayV2.kind!=='replay')throw Error('expected V2 replay');
 assert.equal(replayV2.version,'v2');assert.deepEqual(replayV2.receipt,r);await f.db.batch(replayV2.guards);
 const replayV3=await make(p,scope4);assert.equal(replayV3.kind,'replay');await f.db.batch(replayV3.statements);
 assert.equal(count(),4);
 await assert.rejects(admit(scope4,{...identity,playerId:1}));
 await assert.rejects(admit(scope4,{...identity,requestHash:'c'.repeat(64)}));
 await assert.rejects(admit(scope4,{...identity,version:'v3',kind:'renewal'}));
 const originalHash=(await f.s.prepare('SELECT request_hash FROM player_contract_clock_operations WHERE operation_order=1').get()!).request_hash as string;
 await assert.rejects(admit(scope4,{version:'v2',generation,playerId:1,kind:'renewal',operationKey:q.operationKey,requestHash:originalHash}));
 const projection=await review(f.db,a.manifest,scope4,[1,2]);assert.equal(projection.players[0].future?.id,3);assert.equal(projection.players[1].mandate?.id,2);await f.db.batch(projection.guards);
 const sealedMixed=await review(f.db,a.manifest,scope4,[1,2],{kind:'sealed',tick:56});assert.equal(sealedMixed.players[0].future,null);assert.equal(sealedMixed.players[1].mandate,null);await f.db.batch(sealedMixed.guards);
 assert.equal(count(),4);
});

import {createOrderedCheckpointPopulationEvidenceReview as populationEvidence} from '../src/ordered-checkpoint-population-evidence.ts';
import {createOrderedCheckpointReviewSession as fullCheckpoint} from '../src/ordered-checkpoint-review.ts';
import {buildOrderedPlayerIndex} from '../src/ordered-checkpoint-player-index.ts';
scenario('Q2-B aggregate matches complete small checkpoint oracle and all original guards',async f=>{
 for(let i=1;i<=64;i++){f.add(i*2);if(i%2===0)f.term(i,i*2);}
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 const session=await populationEvidence(f.db,a.manifest,reviewScope),page=await session.preparePage(0),p=await session.assemble([page]);
 const oracle=fullCheckpoint(f.db,a.manifest,'indexed-review'),expected=await oracle.prepare(reviewScope);
 assert.equal(p.status,'unaccepted');assert.equal(p.populationCount,64);
 assert.deepEqual(p.roots,expected.checkpoint.roots);assert.deepEqual(p.players,expected.players);assert.equal(p.historyDigest,expected.historyDigest);
 assert.equal(p.guards.length,(await review(f.db,a.manifest,reviewScope,p.players.map(x=>x.playerId))).guards.length);
 const index=await buildOrderedPlayerIndex(expected.checkpoint,expected.digest,p.indexEvidence);
 await oracle.accept(expected);assert.equal(index.anchorDigest,oracle.currentIndex()?.anchorDigest);
 await f.db.batch([...p.guards]);
 // Returned data never aliases private page evidence.
 p.players[0].playerId=999;
 assert.deepEqual((await session.assemble([page])).players,expected.players);
});
scenario('Q2-B exact multi-page coverage rejects omissions, reordering, copies, mutation and foreign sessions',async f=>{
 for(let i=1;i<=129;i++){f.add(i*2);f.term(i,i*2);}
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 newPlayer(f,259);newPlayer(f,260);newBatch(f);
 const session=await populationEvidence(f.db,a.manifest,reviewScope),pages=[];
 assert.deepEqual(session.plan.pages.map(p=>p.count),[64,64,3]);
 for(const p of session.plan.pages)pages.push(await session.preparePage(p.ordinal));
 const p=await session.assemble(pages);
 assert.equal(p.populationCount,131);assert.deepEqual(p.players.map(x=>x.playerId),[...Array.from({length:129},(_,i)=>(i+1)*2),259,260]);
 const certificate=await session.certify(pages);
 assert.equal(certificate.status,'review-certified');
 assert.equal(certificate.digest,p.digest);
 assert.equal(certificate.populationCount,131);
 assert.ok(certificate.usage.statements<p.guards.length);
 await assert.rejects(session.certify(pages.slice(0,2)));
 const projections=[];
 for(const page of session.plan.pages)projections.push(...(await review(f.db,a.manifest,reviewScope,page.identities.map(i=>i[0]))).players);
 assert.deepEqual(p.players,projections);
 const again=await session.assemble(pages);assert.equal(again.digest,p.digest);
 await assert.rejects(session.preparePage(-1));await assert.rejects(session.preparePage(3));
 await assert.rejects(session.assemble(pages.slice(0,2)));await assert.rejects(session.assemble([pages[0],pages[0],pages[2]]));
 await assert.rejects(session.assemble([pages[1],pages[0],pages[2]]));await assert.rejects(session.assemble(structuredClone(pages)));
 const foreign=await populationEvidence(f.db,a.manifest,reviewScope);
 await assert.rejects(session.assemble([pages[0],pages[1],await foreign.preparePage(2)]));
 const tampered=await session.preparePage(2);(tampered.rows[0].history as {watermark:number}).watermark=1;
 await assert.rejects(session.assemble([pages[0],pages[1],tampered]));
 // Assembly alone cannot certify a live DB: the retained final predicates
 // still reject a historical player change, even on an earlier page.
 await f.db.batch([...p.guards]);
 f.run("UPDATE generated_players SET payload_json='{\"career_status\":\"retired\"}' WHERE id=2");
 await assert.rejects(f.db.batch([...p.guards]));
 await assert.rejects(session.certify(pages));
 f.run("UPDATE generated_players SET payload_json='{\"career_status\":\"active\"}' WHERE id=2");
 await f.db.batch([...p.guards]);
 assert.deepEqual(await session.certify(pages),certificate);
 // World revision is a shared source predicate and must survive packing.
 f.run('UPDATE world_state SET revision=revision+1');
 await assert.rejects(session.certify(pages));
});

scenario('Q2-C certifies all 6400 synthetic players in one final budgeted batch',async f=>{
 for(let i=1;i<=6400;i++){f.add(i*2);f.term(i,i*2);}
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 const meter=budget(f.db,{maxCalls:1000,maxBatchStatements:512,maxBatchPayloadBytes:4*1024*1024});
 const session=await populationEvidence(meter.db,a.manifest,reviewScope),pages=[];
 const sharedCalls=meter.metrics().calls;
 for(const page of session.plan.pages)pages.push(await session.preparePage(page.ordinal));
 assert.equal(meter.metrics().calls-sharedCalls,100);
 const certificate=await session.certify(pages);
 assert.equal(meter.metrics().calls-sharedCalls,101);
 assert.equal(pages.length,100);
 assert.equal(certificate.populationCount,6400);
 assert.equal(certificate.usage.calls,1);
 assert.ok(certificate.usage.largestBatch<=512);
 console.log('PC_F1_Q2C_RESOURCE_PROBE',JSON.stringify({sharedCalls,...meter.metrics(),final:certificate.usage}));
});

import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
test('Q2-C on local D1 certifies all pages and rolls back player and shared source drift',async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}));
 const f=fixture();
 try{
  f.run("UPDATE world_state SET season_number=0,phase='unstarted',revision=6401");
  for(let i=1;i<=131;i++){f.add(i*2);f.term(i,i*2);}
  const a=await capture(f.db,{generation,revision:6401,seasonNumber:0},hash);
  f.run("INSERT INTO player_contract_clock_epochs VALUES(?,0,6401,?,'contract-clock-v2')",generation,a.digest);
  f.run("UPDATE world_state SET season_number=1,day=1,phase='active',revision=6402");
  installReviewSchema(f);
  f.run("UPDATE player_contract_day_cutoffs SET tick=0, world_revision=6402");
  const raw=await mf.getD1Database('DB');
  const schemas=f.s.prepare("SELECT name,type,sql FROM sqlite_master WHERE type IN ('table','view')").all() as {name:string;type:string;sql:string}[];
  for(const entry of schemas)await raw.prepare(entry.sql).run();
  for(const {name,type} of schemas){
   if(type!=='table')continue;
   const rows=f.s.prepare('SELECT * FROM '+name).all();
   if(!rows.length)continue;
   const columns=Object.keys(rows[0]);
   const values=columns.map((_,i)=>"json_extract(value,'$["+i+"]')").join(',');
   const insert=raw.prepare('INSERT INTO '+name+' SELECT '+values+' FROM json_each(?)');
   for(let i=0;i<rows.length;i+=100){
    await insert.bind(JSON.stringify(rows.slice(i,i+100).map(row=>columns.map(column=>row[column])))).run();
   }
  }
  // Inject the source change in the same D1 batch, immediately before the guards.
  let fault='',calls=0;
  const db:Database={prepare:sql=>raw.prepare(sql) as unknown as Statement,batch:async statements=>{
   calls++;
   const batch=statements as unknown as ReturnType<typeof raw.prepare>[];
   return await raw.batch(fault?[raw.prepare(fault),...batch]:batch) as unknown as SqlResult[];
  }};
  const scope={generation,revision:6402,seasonNumber:1,day:1,phase:'active' as const,watermark:0};
  const session=await populationEvidence(db,a.manifest,scope);
  const pages=[];
  calls=0;
  for(const page of session.plan.pages)pages.push(await session.preparePage(page.ordinal));
  assert.equal(calls,3);
  calls=0;
  const result=await session.certify(pages);
  assert.equal(result.populationCount,131);
  assert.equal(calls,1);
  fault="UPDATE generated_players SET payload_json=json_set(payload_json,'$.career_status','retired') WHERE id=262";
  await assert.rejects(session.certify(pages));
  assert.equal(await raw.prepare("SELECT json_extract(payload_json,'$.career_status') AS status FROM generated_players WHERE id=262").first('status'),'active');
  fault="UPDATE world_state SET revision=6403";
  await assert.rejects(session.certify(pages));
  assert.equal(await raw.prepare('SELECT revision FROM world_state WHERE id=1').first('revision'),6402);
  fault='';
  assert.deepEqual(await session.certify(pages),result);
  assert.equal(calls,4);
  console.log('PC_F1_Q2_D1',JSON.stringify(result.usage));
  // Move the isolated database to a prepared second season with a sealed
  // previous season and an already accepted, empty boundary receipt.
  await raw.batch([
   raw.prepare("WITH RECURSIVE ticks(t) AS (VALUES(1) UNION ALL SELECT t+1 FROM ticks WHERE t<55) INSERT INTO player_contract_day_cutoffs SELECT ?,t,0,6402+t,2000000,'contract-clock-v2' FROM ticks").bind(generation),
   raw.prepare("UPDATE world_state SET season_number=2,day=0,phase='preparing',revision=6459 WHERE id=1"),
   raw.prepare("CREATE TRIGGER player_contract_clock_epochs_hold_insert BEFORE INSERT ON player_contract_clock_epochs BEGIN SELECT RAISE(ABORT,'HOLD'); END"),
   raw.prepare("CREATE TRIGGER player_contract_day_cutoffs_hold_insert BEFORE INSERT ON player_contract_day_cutoffs BEGIN SELECT RAISE(ABORT,'HOLD'); END")
  ]);
  const ddl=readFileSync(new URL('./fixtures/ordered-opening-cutover.sql',import.meta.url),'utf8').split(/(?=^(?:DROP|CREATE) TRIGGER )/m).slice(1);
  await raw.batch(ddl.map(sql=>raw.prepare(sql)));
  const {prepareOrderedBoundaryReceipt}=await import('../src/ordered-season-boundary-receipt.ts');
  const boundary=await prepareOrderedBoundaryReceipt(db,{
   schema:'contract-boundary-facts-v1',request:{generation,operationKey:'native-boundary-56',boundaryTick:56,qualificationDigest:hash},
   operationOrder:1,worldRevision:6459,recordedAtMs:2000001,termClosures:[],mandateClosures:[]
  });
  await raw.batch([
   raw.prepare("INSERT INTO player_contract_clock_operations(generation,operation_order,observed_tick,world_revision,recorded_at_ms,kind,operation_key,request_hash,result_digest,result_json) VALUES(?,1,56,6459,2000001,'season_boundary',?,?,?,?)").bind(generation,'native-boundary-56',boundary.requestHash,boundary.resultDigest,boundary.resultJson),
   raw.prepare('INSERT INTO pc_clock_fact_completions VALUES(?,1)').bind(generation),
   raw.prepare('INSERT INTO pc_clock_fact_obligations VALUES(?,1)').bind(generation)
  ]);
  const seasonalSource={generation,seasonNumber:2,revision:6459,baselineDigest:a.digest};
  await assert.rejects(prepareOrderedSeasonOpeningCutoff(db,seasonalSource,'0'.repeat(64),2000002));
  // An old seal with a non-monotonic revision must not be accepted just
  // because the final old-day seal and boundary digest still match.
  await raw.prepare('UPDATE player_contract_day_cutoffs SET world_revision=6402 WHERE tick=10').run();
  await assert.rejects(prepareOrderedSeasonOpeningCutoff(db,seasonalSource,boundary.resultDigest,2000002));
  await raw.prepare('UPDATE player_contract_day_cutoffs SET world_revision=6412 WHERE tick=10').run();
  const seal=await prepareOrderedSeasonOpeningCutoff(db,seasonalSource,boundary.resultDigest,2000002);
  const enter=db.prepare("UPDATE world_state SET day=1,phase='active',revision=6460 WHERE id=1");
  const writes=[...seal.beforeDayEntry,enter,...seal.afterDayEntry];
  const receipt=db.prepare("INSERT INTO admin_operations VALUES('test-start',?,'start-admin-calendar-v1',6459,6460,?,'{}','test-start')").bind(generation,hash);
  // A drift in an early seal after preparation must abort the complete
  // transaction, even if its changed timestamp is individually valid.
  fault='UPDATE player_contract_day_cutoffs SET sealed_at_ms=2000003 WHERE tick=10';
  await assert.rejects(db.batch([...writes,receipt]));
  fault='';
  assert.equal(await raw.prepare('SELECT sealed_at_ms FROM player_contract_day_cutoffs WHERE tick=10').first('sealed_at_ms'),2000000);
  assert.equal(await raw.prepare('SELECT day FROM world_state WHERE id=1').first('day'),0);
  assert.equal(await raw.prepare('SELECT COUNT(*) AS n FROM player_contract_day_cutoffs WHERE tick=56').first('n'),0);
  await assert.rejects(db.batch([...writes,receipt,receipt]));
  assert.equal(await raw.prepare('SELECT day FROM world_state WHERE id=1').first('day'),0);
  assert.equal(await raw.prepare('SELECT COUNT(*) AS n FROM player_contract_day_cutoffs WHERE tick=56').first('n'),0);
  await db.batch([...writes,receipt]);
  assert.equal(await raw.prepare('SELECT sealed_order FROM player_contract_day_cutoffs WHERE tick=56').first('sealed_order'),1);
  assert.equal(await raw.prepare('SELECT day FROM world_state WHERE id=1').first('day'),1);
  await assert.rejects(db.batch([...writes,receipt]));
 }finally{f.close();await mf.dispose();}
});


import {prepareOrderedBoundaryPlan} from '../src/ordered-boundary-cohort.ts';
scenario('D56 boundary plan derives exact closures from independently read histories and demographics',async f=>{
 for(let i=1;i<=5;i++)f.add(i);
 f.term(1,1);f.term(3,3);f.term(4,4);
 f.run('UPDATE player_signed_contracts SET duration_seasons=3,scheduled_end_tick=168 WHERE id IN (3,4)');
 f.run("INSERT INTO player_agent_mandates VALUES(2,2,?,'agent',0,NULL,1000,'mandate-2',0,NULL)",generation);
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 f.run("UPDATE generated_players SET payload_json=json_object('age',25,'retirement_age',35,'career_status','active')");
 f.run("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',34) WHERE id IN (2,3)");
 f.run("UPDATE generated_players SET payload_json=json_set(payload_json,'$.career_status','retired','$.age',35) WHERE id=5");
 for(let tick=57;tick<=111;tick++)f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,?,2000001,'contract-clock-v2')",generation,tick,6501+tick-56);
 f.run("UPDATE world_state SET day=56,revision=6557,phase='closed'");
 const end={generation,seasonNumber:2,revision:6557};
 const plan=await prepareOrderedBoundaryPlan(f.db,a.manifest,end);
 assert.deepEqual(plan.players.map(p=>p.playerId),[1,2,3,4]);
 assert.deepEqual(plan.closures,{termClosures:[[1,1,'expiry'],[3,3,'retirement']],mandateClosures:[[2,2]],retiredPlayerIds:[2,3]});
 await f.db.batch(plan.guards);
 assert.equal((await prepareOrderedBoundaryPlan(f.db,a.manifest,end)).digest,plan.digest);
 f.run("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',33) WHERE id=3");
 await assert.rejects(f.db.batch(plan.guards));
 const changed=await prepareOrderedBoundaryPlan(f.db,a.manifest,end);
 assert.notEqual(changed.digest,plan.digest);assert.deepEqual(changed.closures.retiredPlayerIds,[2]);
 f.run("UPDATE generated_players SET payload_json=json_set(payload_json,'$.career_status','retired') WHERE id=4");
 await assert.rejects(prepareOrderedBoundaryPlan(f.db,a.manifest,end));
 f.run("UPDATE generated_players SET payload_json=json_set(payload_json,'$.career_status','active') WHERE id=4");
 f.run("UPDATE player_signed_contracts SET annual_salary_cc=126,ai_demand_cc=126 WHERE id=1");
 await assert.rejects(f.db.batch(changed.guards));await assert.rejects(prepareOrderedBoundaryPlan(f.db,a.manifest,end));
});


import {prepareOrderedBoundaryWriteCandidate} from '../src/ordered-boundary-cohort.ts';
import {readOrderedBoundaryReceipt} from '../src/ordered-season-boundary-receipt.ts';
scenario('D56 boundary writer and aging postconditions commit or roll back as one candidate batch',async f=>{
 for(let i=1;i<=4;i++)f.add(i);
 f.term(1,1);f.term(3,3);f.term(4,4);
 f.run('UPDATE player_signed_contracts SET duration_seasons=3,scheduled_end_tick=168 WHERE id IN (3,4)');
 f.run("INSERT INTO player_agent_mandates VALUES(2,2,?,'agent',0,NULL,1000,'mandate-2',0,NULL)",generation);
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 f.run("UPDATE generated_players SET payload_json=json_object('age',25,'retirement_age',35,'career_status','active')");
 f.run("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',34) WHERE id IN (2,3)");
 for(let tick=57;tick<=111;tick++)f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,?,2000001,'contract-clock-v2')",generation,tick,6501+tick-56);
 f.run("UPDATE world_state SET day=56,revision=6557,phase='closed'");
 const end={generation,seasonNumber:2,revision:6557};
 const p=await prepareOrderedBoundaryWriteCandidate(f.db,a.manifest,end,'boundary-candidate-112',hash,2000002);
 assert.deepEqual(p.receipt.termClosures,[[1,1,'expiry','event'],[3,3,'retirement','event']]);
 assert.deepEqual(p.receipt.mandateClosures,[[2,2]]);
 const age=f.db.prepare(`UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',json_extract(payload_json,'$.age')+1,
  '$.career_status',CASE WHEN json_extract(payload_json,'$.age')+1>=json_extract(payload_json,'$.retirement_age') THEN 'retired' ELSE 'active' END)
  WHERE world_generation=? AND entry_season<=2 AND json_extract(payload_json,'$.career_status')='active'`).bind(generation);
 const enter=f.db.prepare("UPDATE world_state SET season_number=3,day=0,phase='preparing',revision=6558");
 const batch=[...p.beforeAging,age,enter,...p.afterAging];
 const unchanged=()=>{
  assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM player_contract_clock_operations').get()?.n,0);
  assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM pc_contract_term_events').get()?.n,0);
  assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM pc_clock_fact_obligations').get()?.n,0);
  assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM pc_clock_fact_completions').get()?.n,0);
  assert.equal(f.s.prepare('SELECT clock_end_event_order FROM player_agent_mandates WHERE id=2').get()?.clock_end_event_order,null);
  assert.equal(f.s.prepare('SELECT revision FROM world_state').get()?.revision,6557);
  assert.equal(f.s.prepare("SELECT json_extract(payload_json,'$.age') age FROM generated_players WHERE id=2").get()?.age,34);
 };
 await assert.rejects(f.db.batch([...p.beforeAging,enter,...p.afterAging]));unchanged();
 await assert.rejects(f.db.batch([...p.beforeAging,age,enter,
  f.db.prepare('DELETE FROM pc_contract_term_events WHERE contract_id=1'),...p.afterAging]));unchanged();
 await f.db.batch(batch);
 assert.equal((await readOrderedBoundaryReceipt(f.db,generation,1)).resultDigest,p.resultDigest);
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM pc_contract_term_events').get()?.n,2);
 assert.equal(f.s.prepare("SELECT json_extract(payload_json,'$.career_status') status FROM generated_players WHERE id=2").get()?.status,'retired');
 assert.equal(f.s.prepare("SELECT json_extract(payload_json,'$.age') age FROM generated_players WHERE id=4").get()?.age,26);
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM player_signed_contracts WHERE closed_tick IS NOT NULL OR clock_end_event_order IS NOT NULL').get()?.n,0);
 await assert.rejects(f.db.batch(batch));
});


scenario('D56 ordered lifecycle dispatch preserves the canonical qualified SQL aging trigger',async f=>{
 for(let i=1;i<=4;i++)f.add(i);
 f.term(1,1);f.term(3,3);f.term(4,4);
 f.run('UPDATE player_signed_contracts SET duration_seasons=3,scheduled_end_tick=168 WHERE id IN (3,4)');
 f.run("INSERT INTO player_agent_mandates VALUES(2,2,?,'agent',0,NULL,1000,'mandate-2',0,NULL)",generation);
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 f.run("UPDATE generated_players SET payload_json=json_object('age',25,'retirement_age',35,'career_status','active')");
 f.run("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',34) WHERE id IN (2,3)");
 for(let tick=57;tick<=111;tick++)f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,?,2000001,'contract-clock-v2')",generation,tick,6501+tick-56);
 f.run("UPDATE world_state SET day=56,revision=6557,phase='closed'");
 f.s.exec(`CREATE TABLE seasons(season_number INTEGER PRIMARY KEY,generation TEXT);
 CREATE TABLE season_membership_approvals(generation TEXT,target_season INTEGER,source_archive_hash TEXT,snapshot_hash TEXT);
 CREATE TABLE season_membership_approval_proofs(generation TEXT,target_season INTEGER,source_summary_hash TEXT);
 CREATE TABLE season_archives(generation TEXT,season_number INTEGER,archive_hash TEXT);
 CREATE TABLE season_archive_summaries(generation TEXT,season_number INTEGER,archive_hash TEXT,summary_hash TEXT);
 CREATE TABLE season_admin_events(season_number INTEGER,event_id TEXT,status TEXT,receipt_hash TEXT);
 CREATE TABLE retired_observed(player_id INTEGER,season INTEGER,age INTEGER);
 CREATE TRIGGER record_retired_review AFTER UPDATE OF payload_json ON generated_players
 WHEN json_extract(OLD.payload_json,'$.career_status')='active' AND json_extract(NEW.payload_json,'$.career_status')='retired'
 BEGIN INSERT INTO retired_observed SELECT NEW.id,season_number,json_extract(NEW.payload_json,'$.age') FROM world_state WHERE id=1; END;`);
 for(const [file,name] of [['0046_player_lifecycle_season_two.sql','player_lifecycle_season_two'],['0050_player_lifecycle_all_seasons.sql','player_lifecycle_qualified_season']]){
  const migration=readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8');
  const body=migration.match(new RegExp('CREATE TRIGGER '+name+'[\\s\\S]*?\\nEND;'))?.[0];
  assert.ok(body);f.s.exec(body);
 }
 f.s.exec(readFileSync(new URL('./fixtures/ordered-boundary-lifecycle.REVIEW.sql',import.meta.url),'utf8'));
 f.run("INSERT INTO seasons VALUES(3,?)",generation);
 f.run("INSERT INTO season_membership_approvals VALUES(?,3,'archive','snapshot')",generation);
 f.run("INSERT INTO season_membership_approval_proofs VALUES(?,3,'summary')",generation);
 f.run("INSERT INTO season_archives VALUES(?,2,'archive')",generation);
 f.run("INSERT INTO season_archive_summaries VALUES(?,2,'archive','summary')",generation);
 f.run("INSERT INTO season_admin_events VALUES(2,'season:close','completed','archive'),(2,'season:next-prepare','completed','snapshot')");
 const enter=f.db.prepare("UPDATE world_state SET season_number=3,day=0,phase='preparing',revision=6558");
 await assert.rejects(f.db.batch([enter]),/ordered season boundary required/);
 const p=await prepareOrderedBoundaryWriteCandidate(f.db,a.manifest,{generation,seasonNumber:2,revision:6557},'season-boundary:2',hash,2000002);
 const batch=[...p.beforeAging,enter,...p.afterAging];
 await assert.rejects(f.db.batch([...p.beforeAging,f.db.prepare("DELETE FROM season_membership_approval_proofs"),enter,...p.afterAging]),/invalid qualified lifecycle transition/);
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM player_contract_clock_operations').get()?.n,0);
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM retired_observed').get()?.n,0);
 await f.db.batch(batch);
 assert.equal((await readOrderedBoundaryReceipt(f.db,generation,1)).resultDigest,p.resultDigest);
 assert.equal(f.s.prepare('SELECT COUNT(*) AS n FROM player_signed_contracts WHERE closed_tick IS NOT NULL').get()?.n,0);
 assert.equal(f.s.prepare('SELECT end_tick FROM player_agent_mandates WHERE id=2').get()?.end_tick,null);
 assert.deepEqual(f.s.prepare('SELECT player_id,season,age FROM retired_observed ORDER BY player_id').all().map(row=>({...row})),[{player_id:2,season:2,age:35},{player_id:3,season:2,age:35}]);
 assert.equal(f.s.prepare('SELECT season_number FROM world_state').get()?.season_number,3);
 await assert.rejects(f.db.batch(batch));
});


import {prepareOrderedPaydayEvidence,isPreparedOrderedPaydayEvidence} from '../src/ordered-payroll-evidence.ts';
scenario('ordered payroll evidence pins whole cohort, daily seals, salaries and promotion projection',async f=>{
 f.add(1);f.add(2);f.add(3);f.term(1,1);f.term(2,2);
 f.run("UPDATE player_signed_contracts SET annual_salary_cc=25,minimum_cc=20,reference_cc=20,maximum_cc=40,ai_demand_cc=25 WHERE id=2");
 f.run("INSERT INTO player_agent_mandates VALUES(1,1,?,'agent',0,NULL,1000,'mandate-1',0,NULL)",generation);
 f.run('UPDATE player_signed_contracts SET signed_mandate_id=1,ai_demand_cc=NULL WHERE id=1');
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 f.s.exec('CREATE TABLE player_contract_promotion_boundaries(contract_id INTEGER,annual_salary_cc INTEGER,effective_season INTEGER); INSERT INTO player_contract_promotion_boundaries VALUES(2,40,2);');
 for(let tick=57;tick<=111;tick++)f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,?,2000001,'contract-clock-v2')",generation,tick,6501+tick-56);
 f.run("UPDATE world_state SET day=56,revision=6556");
 const scope={...reviewScope,day:56,revision:6556};
 const p=await prepareOrderedPaydayEvidence(f.db,a.manifest,scope);
 assert.equal(isPreparedOrderedPaydayEvidence(p),true);assert.equal(Object.isFrozen(p),true);assert.equal(Object.isFrozen(p.claims),true);assert.equal(Object.isFrozen(p.guards),true);
 assert.equal(p.population,3);assert.equal(p.earningDays,56);assert.equal(p.totalDueBaseCc,83);
 assert.deepEqual(p.claims.map(c=>[c.contractId,c.accountId,c.annualSalaryBaseCc,c.fromTick,c.toTick,c.dueBaseCc]),[[1,'agent',125,84,112,63],[2,null,40,84,112,20]]);
 await f.db.batch([...p.guards]);
 assert.equal((await prepareOrderedPaydayEvidence(f.db,a.manifest,scope)).digest,p.digest);
 f.run('DELETE FROM player_contract_promotion_boundaries');await assert.rejects(f.db.batch([...p.guards]));
 f.run('INSERT INTO player_contract_promotion_boundaries VALUES(2,40,2)');await f.db.batch([...p.guards]);
 f.run('UPDATE player_signed_contracts SET annual_salary_cc=26 WHERE id=2');await assert.rejects(f.db.batch([...p.guards]));
 f.run('UPDATE player_signed_contracts SET annual_salary_cc=25 WHERE id=2');
 f.run('DELETE FROM player_contract_day_cutoffs WHERE tick=80');await assert.rejects(f.db.batch([...p.guards]));
 await assert.rejects(prepareOrderedPaydayEvidence(f.db,a.manifest,scope));
});


import {preparePayrollSealRows,orderedPayrollResumeGuards,verifyPayrollSettlementProjection,prepareOrderedPayrollStoredSeal,buildOrderedPayrollSourceSeal,verifyOrderedPayrollSourceSeal} from '../src/payroll-seal-plan.ts';
scenario('ordered payroll seal shares canonical rows, prioritizes arrears and is blocked atomically by storage HOLD',async f=>{
 f.add(1);f.add(2);f.term(1,1);f.term(2,2);
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 f.s.exec(`CREATE TABLE player_contract_promotion_boundaries(contract_id INTEGER,annual_salary_cc INTEGER,effective_season INTEGER);
 CREATE TABLE economic_assertions(must_be_true INTEGER CHECK(must_be_true=1));
 CREATE TABLE payroll_runs(id TEXT PRIMARY KEY,generation TEXT,season INTEGER,day INTEGER,club_key TEXT,world_revision INTEGER,policy_version TEXT,source_hash TEXT);
 CREATE TABLE payroll_claims(id TEXT PRIMARY KEY,run_id TEXT REFERENCES payroll_runs(id),contract_id INTEGER,mandate_id INTEGER,recipient_id TEXT,from_tick INTEGER,to_tick INTEGER,annual_salary_cc INTEGER,due_cc INTEGER);
 CREATE TABLE payroll_allocations(id TEXT PRIMARY KEY,run_id TEXT REFERENCES payroll_runs(id),claim_id TEXT REFERENCES payroll_claims(id),planned_cc INTEGER);
 CREATE TABLE payroll_run_milestones(run_id TEXT REFERENCES payroll_runs(id),kind TEXT,digest TEXT,PRIMARY KEY(run_id,kind));
 CREATE TABLE pc_payroll_seal_obligations(run_id TEXT PRIMARY KEY REFERENCES payroll_runs(id),kind TEXT NOT NULL DEFAULT 'sealed' CHECK(kind='sealed'),FOREIGN KEY(run_id,kind) REFERENCES payroll_run_milestones(run_id,kind) DEFERRABLE INITIALLY DEFERRED);
 CREATE TRIGGER payroll_seal_hold BEFORE INSERT ON pc_payroll_seal_obligations BEGIN SELECT RAISE(ABORT,'contract integration storage HOLD'); END;`);
 for(let tick=57;tick<=111;tick++)f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,?,2000001,'contract-clock-v2')",generation,tick,6501+tick-56);
 f.run("UPDATE world_state SET day=56,revision=6556");
 const p=await prepareOrderedPaydayEvidence(f.db,a.manifest,{...reviewScope,day:56,revision:6556});
 const run={id:'review-new',generation,season:2,day:56 as const,club_key:'IT-1',world_revision:6556,policy_version:'review-policy',source_hash:p.digest};
 const old={...p.claims[0],id:'review-old-claim',day:28 as const,fromTick:56,toTick:84,dueBaseCc:62,previousPaidBaseCc:12};
 f.run("INSERT INTO payroll_runs VALUES('review-old',?,2,28,'IT-1',6528,'review-policy',?)",generation,hash);
 f.run("INSERT INTO payroll_claims VALUES('review-old-claim','review-old',1,NULL,'reserve',56,84,125,62)");
 const ordered=await preparePayrollSealRows(f.db,run,[...p.claims],[old],70,false,true);
 const legacy=await preparePayrollSealRows(f.db,run,[...p.claims],[old],70,false);
 assert.equal(ordered.planHash,legacy.planHash);assert.deepEqual(ordered.claimRows,legacy.claimRows);assert.deepEqual(ordered.allocations,legacy.allocations);
 assert.equal(ordered.plan.allocations.find(x=>x.id===old.id)?.paidBaseCc,50);
 assert.equal(ordered.plan.paidBaseCc,70);assert.equal(ordered.plan.arrearsBaseCc,106);
 await assert.rejects(preparePayrollSealRows(f.db,run,[...p.claims],[old],70,true,true),/coach_payday_insufficient_combined_funds/);
 const n=(table:string)=>f.s.prepare('SELECT COUNT(*) AS n FROM '+table).get()?.n;
 await assert.rejects(f.db.batch([...p.guards,...ordered.statements]),/contract integration storage HOLD/);
 assert.equal(n('payroll_runs'),1);assert.equal(n('payroll_claims'),1);assert.equal(n('payroll_allocations'),0);assert.equal(n('pc_payroll_seal_obligations'),0);
 // Disposable reduced storage proof only. No replacement of live SQL or ledger.
 f.s.exec('DROP TRIGGER payroll_seal_hold');
 const withoutSeal=ordered.statements.filter((_,i)=>i!==4);
 await assert.rejects(f.db.batch([...p.guards,...withoutSeal]));
 assert.equal(n('payroll_runs'),1);assert.equal(n('pc_payroll_seal_obligations'),0);
 f.run('DELETE FROM player_contract_day_cutoffs WHERE tick=80');
 await assert.rejects(f.db.batch([...p.guards,...ordered.statements]));
 assert.equal(n('payroll_runs'),1);
 f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,80,0,6525,2000001,'contract-clock-v2')",generation);
 await f.db.batch([...p.guards,...ordered.statements]);
 assert.equal(n('payroll_runs'),2);assert.equal(n('payroll_claims'),3);assert.equal(n('payroll_allocations'),3);assert.equal(n('pc_payroll_seal_obligations'),1);
 const resume=orderedPayrollResumeGuards(f.db,run,p.claims);
 await f.db.batch([...p.guards,...resume]);
 await assert.rejects(f.db.batch(orderedPayrollResumeGuards(f.db,{...run,source_hash:'f'.repeat(64)},p.claims)));
 f.run("UPDATE payroll_claims SET due_cc=due_cc+1 WHERE id=?",p.claims[0].id);
 await assert.rejects(f.db.batch(resume));
 f.run("UPDATE payroll_claims SET due_cc=due_cc-1 WHERE id=?",p.claims[0].id);
 f.run("DELETE FROM payroll_allocations WHERE run_id=? AND claim_id=?",run.id,p.claims[0].id);
 await assert.rejects(f.db.batch(resume));
 f.run("INSERT INTO payroll_allocations VALUES(?,?,?,?)",...(()=>{const row=ordered.allocations.find(x=>x[1]===p.claims[0].id)!;return [row[0],run.id,row[1],row[2]] as const})());
 await f.db.batch(resume);
 await assert.rejects(f.db.batch([...p.guards,...ordered.statements]));
});


scenario('ordered payroll SQL review guard checks sealed days, human mandate recipient and complete club coverage',async f=>{
 f.add(1);f.term(1,1);
 const a=await capture(f.db,source,hash);f.install(a.digest);installReviewSchema(f);
 f.s.exec(`CREATE TABLE player_contract_promotion_boundaries(contract_id INTEGER,annual_salary_cc INTEGER,effective_season INTEGER);
 CREATE TABLE payroll_runs(id TEXT PRIMARY KEY,generation TEXT,season INTEGER,day INTEGER,club_key TEXT,world_revision INTEGER,policy_version TEXT,source_hash TEXT);
 CREATE TABLE payroll_claims(id TEXT PRIMARY KEY,run_id TEXT,contract_id INTEGER,mandate_id INTEGER,recipient_id TEXT,from_tick INTEGER,to_tick INTEGER,annual_salary_cc INTEGER,due_cc INTEGER);
 CREATE TABLE payroll_allocations(id TEXT PRIMARY KEY,run_id TEXT,claim_id TEXT,planned_cc INTEGER);
 CREATE TABLE payroll_run_milestones(run_id TEXT,kind TEXT,digest TEXT);
 CREATE TABLE pc_payroll_seal_obligations(run_id TEXT,kind TEXT);
 CREATE TABLE pc_payroll_source_seals(run_id TEXT PRIMARY KEY,generation TEXT,season INTEGER,day INTEGER,world_revision INTEGER,policy_version TEXT,source_hash TEXT);
 CREATE VIEW payroll_claim_outstanding AS SELECT id,run_id,0 AS outstanding_cc FROM payroll_claims;`);
 f.run('UPDATE player_contract_day_cutoffs SET sealed_order=0');
 for(let tick=57;tick<84;tick++)f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,0,2000001,'contract-clock-v2')",generation,tick);
 f.run("UPDATE world_state SET day=28,revision=6528,phase='active'");
 f.run("INSERT INTO payroll_runs VALUES('ordered',?,2,28,'IT-1',6528,'policy',?)",generation,hash);
 f.run("INSERT INTO pc_payroll_seal_obligations VALUES('ordered','sealed')");
 f.s.exec(readFileSync(new URL('./fixtures/ordered-payroll-guards.REVIEW.sql',import.meta.url),'utf8'));
 const claim=(id='claim',wage=125,recipient='reserve',mandate:number|null=null)=>f.db.prepare('INSERT INTO payroll_claims VALUES(?,?,?,?,?,?,?,?,?)').bind(id,'ordered',1,mandate,recipient,56,84,wage,62);
 await assert.rejects(claim('missing-source').run(),/ordered payroll source seal missing or mismatched/);
 await assert.rejects(f.db.prepare("INSERT INTO payroll_run_milestones VALUES('ordered','sealed',?)").bind(hash).run());
 f.run("INSERT INTO pc_payroll_source_seals VALUES('ordered',?,2,28,6527,'policy',?)",generation,hash);
 await assert.rejects(claim('stale-source').run(),/ordered payroll source seal missing or mismatched/);
 f.run("UPDATE pc_payroll_source_seals SET world_revision=6528 WHERE run_id='ordered'");
 await assert.rejects(claim('bad-rate',126).run());
 f.run("INSERT INTO player_agent_mandates(id,player_id,world_generation,account_id,start_tick,end_tick,acquired_at_ms,acquisition_key,clock_start_order,clock_end_event_order,clock_end_tick,clock_end_order,clock_end_kind) VALUES(7,1,?,'agent',0,NULL,1000,'mandate-7',0,NULL,NULL,NULL,NULL)",generation);
 await assert.rejects(claim('bad-null-recipient').run());
 await assert.rejects(claim('wrong-agent',125,'user:other',7).run());
 f.run('DELETE FROM player_contract_day_cutoffs WHERE tick=70');
 await assert.rejects(claim('missing-seal-day',125,'user:agent',7).run());
 f.run("INSERT INTO player_contract_day_cutoffs VALUES(?,70,0,6515,2000001,'contract-clock-v2')",generation);
 const diag=f.s.prepare(`SELECT
  (SELECT COUNT(*) FROM payroll_runs r JOIN player_signed_contracts c ON c.id=1
   WHERE r.id='ordered' AND r.generation=c.world_generation AND r.club_key=c.club_key
    AND 56>=MAX(c.start_tick,(r.season-1)*56+r.day-28)
    AND 84<=MIN(COALESCE(c.closed_tick,c.scheduled_end_tick),(r.season-1)*56+r.day)) AS run_contract,
  (SELECT COUNT(*) FROM player_contract_day_cutoffs d WHERE d.generation=? AND d.tick BETWEEN 56 AND 83) AS cutoff_count,
  (SELECT COUNT(*) FROM player_contract_day_cutoffs d WHERE d.generation=? AND d.tick BETWEEN 56 AND 83
   AND NOT (0<d.tick OR (0=d.tick AND 0<=d.sealed_order))) AS mandate_start_bad,
  (SELECT COUNT(*) FROM player_contract_day_cutoffs d WHERE d.generation=? AND d.tick BETWEEN 56 AND 83
   AND NOT (9007199254740991>d.tick OR (9007199254740991=d.tick AND 0>d.sealed_order))) AS mandate_end_bad,
  (SELECT COUNT(*) FROM player_agent_mandates m WHERE m.id=7 AND m.player_id=1 AND m.world_generation=? AND 'user:agent'='user:'||m.account_id) AS mandate_identity,
  (SELECT 125=(SELECT annual_salary_cc FROM player_signed_contracts WHERE id=1)) AS salary_ok,
  (SELECT 62=(125*(84-MAX(0,56)))/56-(125*(56-MAX(0,56)))/56) AS due_ok
 `).get(generation,generation,generation,generation);
 assert.deepEqual({...diag},{run_contract:1,cutoff_count:28,mandate_start_bad:0,mandate_end_bad:0,mandate_identity:1,salary_ok:1,due_ok:1},JSON.stringify(diag));
 await claim('valid-human',125,'user:agent',7).run();
 await assert.rejects(f.db.prepare("INSERT INTO payroll_run_milestones VALUES('ordered','sealed',?)").bind(hash).run());
 f.run("INSERT INTO payroll_allocations VALUES('allocation','ordered','valid-human',62)");
 await f.db.prepare("INSERT INTO payroll_run_milestones VALUES('ordered','sealed',?)").bind(hash).run();
});


scenario('pure payroll reconciliation validates the sealed allocation and ledger projection',async f=>{
 const {canonicalHash}=await import('../src/catalogue-snapshot.ts');
 const {payrollCompletionV1}=await import('../src/economic-evidence-codec.mjs');
 const runId='payroll:fixture:2:56:IT-1',sourceHash=hash;
 const allocations=[['allocation-a','claim-a',70],['allocation-b','claim-b',30]] as [string,string,number][];
 const rows=[
  {id:'allocation-a',claim_id:'claim-a',planned_cc:70,paid_cc:40,reversed:0,outstanding_cc:50},
  {id:'allocation-b',claim_id:'claim-b',planned_cc:30,paid_cc:30,reversed:0,outstanding_cc:0}
 ];
 const receipts=[
  {id:'tx-a',business_key:'allocation-a:0',request_hash:hash,allocation_id:'allocation-a'},
  {id:'tx-b',business_key:'allocation-b:0',request_hash:hash,allocation_id:'allocation-b'}
 ];
 const seal=await canonicalHash({sourceHash,allocations});
 const pending=await verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:undefined,allocations,rows,receipts});
 assert.deepEqual([pending.plannedBaseCc,pending.paidBaseCc,pending.arrearsBaseCc,pending.pendingBaseCc,pending.dueBaseCc,pending.status],[100,70,20,30,120,'pending']);
 const completeHash=await canonicalHash(payrollCompletionV1({runId,seal,plannedCc:100,paidCc:100,arrearsCc:20,receipts}));
 const complete=await verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:completeHash,allocations,rows:[
  {...rows[0],paid_cc:70,outstanding_cc:20},{...rows[1],paid_cc:30,outstanding_cc:0}
 ],receipts});
 assert.equal(complete.status,'complete');assert.equal(complete.arrearsBaseCc,20);
 // A later receipt cannot make an earlier partial projection complete.
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:completeHash,allocations,rows,receipts}));
 // Allocation identity and ledger amounts must agree independently of totals.
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:undefined,allocations,rows:rows.map((r,i)=>({...r,claim_id:rows[1-i].claim_id})),receipts}));
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:undefined,allocations,rows:rows.map((r,i)=>i===0?{...r,paid_cc:71}:r),receipts}));
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:undefined,allocations,rows,receipts:receipts.map((r,i)=>i===0?{...r,allocation_id:'unknown-allocation'}:r)}));
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal:'0'.repeat(64),completed:undefined,allocations,rows,receipts}));
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:completeHash,allocations,rows,receipts}));
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:undefined,allocations,rows:[...rows,{...rows[0],id:'duplicate'}],receipts}));
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:undefined,allocations,rows,receipts:[...receipts,receipts[0]]}));
 await assert.rejects(verifyPayrollSettlementProjection({runId,sourceHash,seal,completed:undefined,allocations,rows:rows.map(r=>({...r,reversed:1})),receipts}));
});



scenario('ordered payroll durable source seal proposal is append-only and verifies exact database coordinates',async f=>{
 const input={runId:'payroll:g:2:56:IT-1',generation,season:2,day:56 as const,worldRevision:6557,watermark:81,
  policyVersion:'policy-v1',sourceHash:hash,evidenceDigest:'a'.repeat(64),claimDigest:'b'.repeat(64)};
 const seal=await buildOrderedPayrollSourceSeal(input);
 f.s.exec('CREATE TABLE payroll_runs(id TEXT PRIMARY KEY)');
 f.s.exec(readFileSync(new URL('./fixtures/ordered-payroll-source-seals.REVIEW.sql',import.meta.url),'utf8'));
 f.run("INSERT INTO payroll_runs VALUES(?)",input.runId);
 f.run(seal.insertStatement,...seal.insertValues);
 const row=f.s.prepare('SELECT * FROM pc_payroll_source_seals WHERE run_id=?').get(input.runId);
 assert.deepEqual((await verifyOrderedPayrollSourceSeal(row as never,input.runId)).snapshot,seal.snapshot);
 assert.throws(()=>f.run("UPDATE pc_payroll_source_seals SET operation_watermark=82 WHERE run_id=?",input.runId),/immutable/);
 assert.throws(()=>f.run("DELETE FROM pc_payroll_source_seals WHERE run_id=?",input.runId),/immutable/);
 assert.throws(()=>f.run(seal.insertStatement,...seal.insertValues),/UNIQUE|PRIMARY KEY/);
 await assert.rejects(verifyOrderedPayrollSourceSeal({...row as object,operation_watermark:82} as never,input.runId));
});

scenario('stored ordered payroll source seal resumes from its immutable watermark after later same-day operations',async f=>{
 const {canonicalHash}=await import('../src/catalogue-snapshot.ts');
 const run={id:'payroll:g:2:56:IT-1',generation,season:2,day:56 as const,club_key:'IT-1',
  world_revision:6557,policy_version:'policy-v1',source_hash:hash};
 const claims=[
  ['claim-ai',run.id,101,null,'reserve',84,112,125,62],
  ['claim-human',run.id,102,7,'user:agent',84,112,90,45]
 ];
 const claimDigest=await canonicalHash(claims);
 f.s.exec(`CREATE TABLE payroll_runs(
  id TEXT PRIMARY KEY,generation TEXT,season INTEGER,day INTEGER,club_key TEXT,
  world_revision INTEGER,policy_version TEXT,source_hash TEXT);
 CREATE TABLE payroll_claims(
  id TEXT PRIMARY KEY,run_id TEXT,contract_id INTEGER,mandate_id INTEGER,recipient_id TEXT,
  from_tick INTEGER,to_tick INTEGER,annual_salary_cc INTEGER,due_cc INTEGER);
 CREATE TABLE economic_assertions(must_be_true INTEGER CHECK(must_be_true=1));
`);
 f.s.exec(readFileSync(new URL('./fixtures/ordered-payroll-source-seals.REVIEW.sql',import.meta.url),'utf8'));
 f.s.exec('ALTER TABLE player_contract_clock_operations ADD COLUMN operation_order INTEGER');
 f.run('INSERT INTO payroll_runs VALUES(?,?,?,?,?,?,?,?)',run.id,run.generation,run.season,run.day,run.club_key,run.world_revision,run.policy_version,run.source_hash);
 for(const row of claims)f.run('INSERT INTO payroll_claims VALUES(?,?,?,?,?,?,?,?,?)',...row);
 const source=await buildOrderedPayrollSourceSeal({runId:run.id,generation,season:2,day:56,worldRevision:6557,
  watermark:81,policyVersion:run.policy_version,sourceHash:run.source_hash,evidenceDigest:'a'.repeat(64),claimDigest});
 f.run(source.insertStatement,...source.insertValues);
 f.run('INSERT INTO player_contract_clock_operations VALUES(?,81)',generation);
 const stored=await prepareOrderedPayrollStoredSeal(f.db,run);
 assert.equal(stored.row.operation_watermark,81);
 assert.equal(stored.claimDigest,claimDigest);
 assert.deepEqual(stored.claimRows,claims);
 await f.db.batch(stored.guards);
 // Later same-day contract operations do not alter the sealed source snapshot.
 f.run('INSERT INTO player_contract_clock_operations VALUES(?,82)',generation);
 const replay=await prepareOrderedPayrollStoredSeal(f.db,run);
 assert.equal(replay.row.operation_watermark,81);
 assert.equal(replay.verified.digest,source.digest);
 await f.db.batch(replay.guards);
 // Any mutation of the sealed claim set is caught before a resume/post batch.
 f.run("UPDATE payroll_claims SET due_cc=due_cc+1 WHERE id='claim-ai'");
 await assert.rejects(prepareOrderedPayrollStoredSeal(f.db,run));
 f.run("UPDATE payroll_claims SET due_cc=due_cc-1 WHERE id='claim-ai'");
 // A changed run tuple is rejected even when the source seal itself is intact.
 await assert.rejects(prepareOrderedPayrollStoredSeal(f.db,{...run,world_revision:6558}));
});
