import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import type {Database,Statement,SqlResult} from '../src/database.ts';
import {prepareOrderedRenewalReceipt as prepare,readOrderedRenewalReceipt as read,type RenewalReceiptV3} from '../src/ordered-renewal-receipt.ts';
import {prepareOrderedBoundaryReceipt as prepareBoundary,readOrderedBoundaryReceipt as readBoundary,type BoundaryReceipt} from '../src/ordered-season-boundary-receipt.ts';
import {prepareOrderedOrdinaryLineageEvidence as normalize} from '../src/ordered-renewal-normalization.ts';
import {prepareOrderedOperationPrefix as prefix} from '../src/ordered-operation-prefix.ts';
const generation='00000000-0000-4000-8000-000000000001';
const terms={durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',signedMandateId:1};
const base={generation,playerId:1,clubKey:'IT-1',consentDigest:'a'.repeat(64),oldContractId:1};
const renewal=(order=1,successor=2):RenewalReceiptV3=>({schema:'contract-renewal-facts-v3',request:{...base,kind:'renewal',operationKey:'renew-'+order,terms:{...terms}},operationOrder:order,observedTick:7,worldRevision:8,recordedAtMs:1000+order,successorContractId:successor});
const cancel=(order=2,original=1,successor=2):RenewalReceiptV3=>({schema:'contract-renewal-facts-v3',request:{...base,kind:'renewal_cancel',operationKey:'cancel-'+order,renewalOrder:original,successorContractId:successor},operationOrder:order,observedTick:7,worldRevision:8,recordedAtMs:1000+order,successorContractId:successor});
function fixture(){
 // Deliberately reduced disposable parent schema: includes the future enum
 // and allows tampering to test the independent guards. Not activation DDL.
 const s=new DatabaseSync(':memory:');
 s.exec(`CREATE TABLE world_state(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT);
 CREATE TABLE player_contract_clock_operations(generation TEXT,operation_order INTEGER,operation_key TEXT,request_hash TEXT,observed_tick INTEGER,world_revision INTEGER,recorded_at_ms INTEGER,kind TEXT,result_json TEXT,result_digest TEXT,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_completions(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_clock_fact_obligations(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order));
 CREATE TABLE pc_contract_term_events(generation TEXT,operation_order INTEGER,contract_id INTEGER,kind TEXT,effective_tick INTEGER,effective_order INTEGER,successor_contract_id INTEGER,retracts_renewal_order INTEGER,PRIMARY KEY(generation,operation_order,contract_id));
 CREATE TABLE player_signed_contracts(id INTEGER PRIMARY KEY,world_generation TEXT,player_id INTEGER,club_key TEXT,clock_signed_order INTEGER,clock_start_order INTEGER,clock_end_event_order INTEGER,signed_at_ms INTEGER,signing_key TEXT,start_tick INTEGER,duration_seasons INTEGER,scheduled_end_tick INTEGER,annual_salary_cc INTEGER,minimum_cc INTEGER,reference_cc INTEGER,maximum_cc INTEGER,policy_version TEXT,signed_mandate_id INTEGER,ai_demand_cc INTEGER,closed_tick INTEGER,close_reason TEXT);
 CREATE TABLE player_contract_clock_renewal_overrides(generation TEXT,event_order INTEGER,contract_id INTEGER);
 CREATE TABLE player_agent_mandates(world_generation TEXT,clock_start_order INTEGER,clock_end_event_order INTEGER);`);
 const ins=(sql:string,...args:(string|number|null)[])=>s.prepare(sql).run(...args);
 ins("INSERT INTO player_signed_contracts VALUES(1,?,1,'IT-1',0,0,NULL,1,'legacy',0,1,56,100,40,100,200,'contract-draft-v1',NULL,125,NULL,NULL)",generation);
 function statement(sql:string,args:unknown[]=[]):Statement{return {bind:(...next)=>statement(sql,next),first:async<T>()=>(s.prepare(sql).get(...args as never[])??null) as T|null,run:async<T>()=>({results:[] as T[],meta:{changes:Number(s.prepare(sql).run(...args as never[]).changes)}}),all:async<T>()=>({results:s.prepare(sql).all(...args as never[]) as T[],meta:{changes:0}})}}
 const db:Database={prepare:sql=>statement(sql),batch:async(sts)=>{s.exec('BEGIN');try{const out:SqlResult[]=[];for(const st of sts)out.push(await st.all());s.exec('COMMIT');return out}catch(e){s.exec('ROLLBACK');throw e}}};
 const install=async(p:RenewalReceiptV3,prepared?:Awaited<ReturnType<typeof prepare>>)=>{
  const proof=prepared??await prepare(db,p);
  const q=p.request,o=p.operationOrder,n=p.successorContractId,renew=q.kind==='renewal';
  ins('INSERT INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)',generation,o,q.operationKey,proof.requestHash,p.observedTick,p.worldRevision,p.recordedAtMs,q.kind,proof.resultJson,proof.resultDigest);
  ins('INSERT INTO pc_clock_fact_completions VALUES(?,?)',generation,o);ins('INSERT INTO pc_clock_fact_obligations VALUES(?,?)',generation,o);
  ins('INSERT INTO pc_contract_term_events VALUES(?,?,?,?,?,?,?,?)',generation,o,q.oldContractId,q.kind,renew?p.observedTick+1:p.observedTick,renew?0:o,n,q.kind==='renewal_cancel'?q.renewalOrder:null);
  if(q.kind==='renewal')ins("INSERT INTO player_signed_contracts VALUES(?,?,1,'IT-1',?,0,NULL,?,?,?,2,112,100,40,100,200,'contract-draft-v1',1,NULL,NULL,NULL)",n,generation,o,p.recordedAtMs,'pc-clock:'+generation+':'+o+':term',p.observedTick+1);
  return proof;
 };
 return {db,s,ins,install,close:()=>s.close()};
}
const run=(name:string,fn:(f:ReturnType<typeof fixture>)=>Promise<void>)=>test(name,async()=>{const f=fixture();try{await fn(f)}finally{f.close()}});
run('renewal receipt binds full signed terms, exact rows and separate request/result digests',async f=>{const p=renewal(),a=await prepare(f.db,p);await assert.rejects(f.db.batch(a.guards));await f.install(p,a);await f.db.batch(a.guards);const b=await read(f.db,generation,1);assert.deepEqual(b.receipt,p);assert.equal(b.requestHash,a.requestHash);assert.equal(b.resultDigest,a.resultDigest);const c=await prepare(f.db,{...p,operationOrder:3,successorContractId:9});assert.equal(c.requestHash,a.requestHash);assert.notEqual(c.resultDigest,a.resultDigest);assert.notEqual((await prepare(f.db,{...p,request:{...p.request,consentDigest:'b'.repeat(64)}})).requestHash,a.requestHash)});
run('repeated renew/cancel receipts preserve exact original edge and historical replay',async f=>{await f.install(renewal());await f.install(cancel());await f.install(renewal(3,3));await f.install(cancel(4,3,3));for(let o=1;o<=4;o++)assert.equal((await read(f.db,generation,o)).receipt.operationOrder,o);assert.equal(f.s.prepare('SELECT COUNT(*) n FROM player_signed_contracts').get()!.n,3)});
run('invalid cancellation scope, late cancellation, wrong origin or forged digest rejected',async f=>{await assert.rejects(prepare(f.db,cancel()));await f.install(renewal());for(const p of [{...cancel(),observedTick:8},{...cancel(),request:{...cancel().request,clubKey:'IT-2'}},{...cancel(),request:{...cancel().request,playerId:2}},cancel(2,1,99),cancel(2,2,2)])await assert.rejects(prepare(f.db,p));f.ins('UPDATE player_contract_clock_operations SET result_digest=? WHERE operation_order=1','f'.repeat(64));await assert.rejects(prepare(f.db,cancel()))});
run('receipt guards reject missing completion, extra or altered event and mutated immutable signature',async f=>{const p=renewal(),a=await f.install(p);const fail=()=>assert.rejects(f.db.batch(a.guards));f.ins('DELETE FROM pc_clock_fact_completions');await fail();f.ins('INSERT INTO pc_clock_fact_completions VALUES(?,1)',generation);f.ins('DELETE FROM pc_clock_fact_obligations');await fail();f.ins('INSERT INTO pc_clock_fact_obligations VALUES(?,1)',generation);f.ins('UPDATE pc_contract_term_events SET effective_tick=9');await fail();f.ins('UPDATE pc_contract_term_events SET effective_tick=8');f.ins("INSERT INTO pc_contract_term_events VALUES(?,1,2,'release',7,1,NULL,NULL)",generation);await fail();f.ins('DELETE FROM pc_contract_term_events WHERE contract_id=2');f.ins('UPDATE player_signed_contracts SET annual_salary_cc=101 WHERE id=2');await fail();f.ins('UPDATE player_signed_contracts SET annual_salary_cc=100 WHERE id=2');await f.db.batch(a.guards)});
run('cancellation proof rejects stale origin and intervening event in same batch',async f=>{await f.install(renewal());const a=await f.install(cancel(3));await f.db.batch(a.guards);f.ins("INSERT INTO pc_contract_term_events VALUES(?,2,1,'release',7,2,NULL,NULL)",generation);await assert.rejects(f.db.batch(a.guards));f.ins('DELETE FROM pc_contract_term_events WHERE operation_order=2');f.ins('UPDATE player_signed_contracts SET clock_end_event_order=2 WHERE id=2');await assert.rejects(f.db.batch(a.guards));f.ins('UPDATE player_signed_contracts SET clock_end_event_order=NULL WHERE id=2');f.ins('INSERT INTO player_contract_clock_renewal_overrides VALUES(?,2,1)',generation);await assert.rejects(f.db.batch(a.guards));f.ins('DELETE FROM player_contract_clock_renewal_overrides');f.ins('UPDATE player_signed_contracts SET signed_mandate_id=2 WHERE id=2');await assert.rejects(f.db.batch(a.guards))});
run('unknown or legacy receipt schema and malformed request are never accepted as v3',async f=>{const p=renewal();for(const bad of [{...p,schema:'contract-facts-v2'},{...p,extra:true},{...p,request:{...p.request,consentDigest:null}},{...p,request:{...p.request,terms:{...terms,signedMandateId:null}}},{...p,request:{...p.request,terms:{...terms,durationSeasons:4}}}])await assert.rejects(prepare(f.db,bad));await f.install(p);f.ins('UPDATE player_contract_clock_operations SET result_json=? WHERE operation_order=1',JSON.stringify({...p,schema:'contract-facts-v2'}));await assert.rejects(read(f.db,generation,1))});
run('no duplicate legacy closure, override or mandate facts at v3 operation order',async f=>{const a=await f.install(renewal());for(const [sql,clear] of [["UPDATE player_signed_contracts SET clock_end_event_order=1 WHERE id=1","UPDATE player_signed_contracts SET clock_end_event_order=NULL WHERE id=1"],["INSERT INTO player_contract_clock_renewal_overrides VALUES('"+generation+"',1,1)","DELETE FROM player_contract_clock_renewal_overrides"],["INSERT INTO player_agent_mandates VALUES('"+generation+"',1,NULL)","DELETE FROM player_agent_mandates"]]){f.ins(sql);await assert.rejects(f.db.batch(a.guards));f.ins(clear)}await f.db.batch(a.guards)});

run('v3 normalization preserves exact original renewal and cancellation identities',async f=>{
 await f.install(renewal());await f.install(cancel());await f.install(renewal(3,3));await f.install(cancel(4,3,3));
 const proofs=await Promise.all([1,2,3,4].map(o=>normalize(f.db,generation,o)));
 for(const p of proofs){assert.equal(p.version,'v3');assert.equal(p.playerId,1);await f.db.batch(p.guards)}
 assert.deepEqual(proofs.map(p=>p.successorContractId),[2,null,3,null]);
 assert.deepEqual(proofs.map(p=>p.event),[
  {kind:'renewal',oldId:1,newId:2,order:1,tick:7},
  {kind:'cancel_renewal',oldId:1,newId:2,renewalOrder:1,order:2,tick:7},
  {kind:'renewal',oldId:1,newId:3,order:3,tick:7},
  {kind:'cancel_renewal',oldId:1,newId:3,renewalOrder:3,order:4,tick:7}
 ]);
 f.ins('UPDATE pc_contract_term_events SET effective_tick=9 WHERE operation_order=3');
 await assert.rejects(f.db.batch(proofs[2].guards));await assert.rejects(normalize(f.db,generation,3));
 await assert.rejects(normalize(f.db,generation,5));
});

const boundary=(termClosures:BoundaryReceipt['termClosures']=[[1,1,'retirement','primary'],[2,1,'future_retirement','event']],mandateClosures:BoundaryReceipt['mandateClosures']=[[1,1]]):BoundaryReceipt=>({schema:'contract-boundary-facts-v1',request:{generation,operationKey:'boundary-56',boundaryTick:56,qualificationDigest:'d'.repeat(64)},operationOrder:3,worldRevision:57,recordedAtMs:2000,termClosures,mandateClosures});
async function installBoundary(f:ReturnType<typeof fixture>,p=boundary()){
 // Synthetic future precontract; this fixture proves only the boundary's own facts.
 f.ins('UPDATE player_signed_contracts SET scheduled_end_tick=112,duration_seasons=2 WHERE id=1');
 f.ins("INSERT INTO player_signed_contracts VALUES(2,?,1,'IT-2',1,0,NULL,1001,'synthetic-precontract',112,1,168,100,40,100,200,'contract-draft-v1',1,NULL,NULL,NULL)",generation);
 f.s.exec(`ALTER TABLE player_signed_contracts ADD COLUMN clock_end_tick INTEGER;
 ALTER TABLE player_signed_contracts ADD COLUMN clock_end_order INTEGER;
 ALTER TABLE player_signed_contracts ADD COLUMN clock_end_kind TEXT;
 ALTER TABLE player_contract_clock_renewal_overrides ADD COLUMN end_tick INTEGER;
 ALTER TABLE player_contract_clock_renewal_overrides ADD COLUMN end_order INTEGER;
 ALTER TABLE player_contract_clock_renewal_overrides ADD COLUMN kind TEXT;
 ALTER TABLE player_agent_mandates ADD COLUMN id INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN player_id INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_tick INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_order INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_kind TEXT;
 ALTER TABLE player_agent_mandates ADD COLUMN end_tick INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN start_tick INTEGER;`);
 const a=await prepareBoundary(f.db,p);
 f.ins('INSERT INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)',generation,p.operationOrder,p.request.operationKey,a.requestHash,p.request.boundaryTick,p.worldRevision,p.recordedAtMs,'season_boundary',a.resultJson,a.resultDigest);
 f.ins('INSERT INTO pc_clock_fact_completions VALUES(?,3)',generation);f.ins('INSERT INTO pc_clock_fact_obligations VALUES(?,3)',generation);
 f.ins("UPDATE player_signed_contracts SET clock_end_event_order=3,clock_end_tick=56,clock_end_order=0,clock_end_kind='retirement' WHERE id=1");
 f.ins("INSERT INTO pc_contract_term_events VALUES(?,3,2,'future_retirement',56,0,NULL,NULL)",generation);
 f.ins("INSERT INTO player_agent_mandates(world_generation,clock_start_order,clock_end_event_order,id,player_id,clock_end_tick,clock_end_order,clock_end_kind,end_tick,start_tick) VALUES(?,0,3,1,1,56,0,'retirement',NULL,0)",generation);
 return a;
}
run('boundary receipt binds exact multi-term and mandate fact set and normalizes common order',async f=>{
 const p=boundary(),a=await installBoundary(f,p);await f.db.batch(a.guards);
 const e=await readBoundary(f.db,generation,3);assert.deepEqual(e.receipt,p);
 assert.deepEqual(e.events,[{playerId:1,event:{kind:'close',termId:1,reason:'retirement',tick:56,order:3}},{playerId:1,event:{kind:'close',termId:2,reason:'future_retirement',tick:56,order:3}}]);
 assert.equal(e.requestHash,a.requestHash);assert.equal(e.resultDigest,a.resultDigest);
});
run('boundary proof rejects missing, extra, wrong-player or wrong-coordinate facts',async f=>{
 const a=await installBoundary(f);const fail=()=>assert.rejects(f.db.batch(a.guards));
 f.ins('UPDATE pc_contract_term_events SET effective_tick=57 WHERE operation_order=3');await fail();f.ins('UPDATE pc_contract_term_events SET effective_tick=56 WHERE operation_order=3');
 f.ins('UPDATE player_signed_contracts SET start_tick=1 WHERE id=2');await fail();f.ins('UPDATE player_signed_contracts SET start_tick=112 WHERE id=2');
 f.ins('UPDATE player_agent_mandates SET player_id=2');await fail();f.ins('UPDATE player_agent_mandates SET player_id=1');
 f.ins('UPDATE player_signed_contracts SET clock_end_order=3 WHERE id=1');await fail();f.ins('UPDATE player_signed_contracts SET clock_end_order=0 WHERE id=1');
 f.ins("INSERT INTO pc_contract_term_events VALUES(?,3,1,'retirement',56,0,NULL,NULL)",generation);await fail();f.ins('DELETE FROM pc_contract_term_events WHERE operation_order=3 AND contract_id=1');
 f.ins('DELETE FROM pc_clock_fact_completions WHERE operation_order=3');await fail();f.ins('INSERT INTO pc_clock_fact_completions VALUES(?,3)',generation);
 await f.db.batch(a.guards);
 f.ins('DELETE FROM pc_contract_term_events WHERE operation_order=3');await assert.rejects(readBoundary(f.db,generation,3));
});
run('boundary schema rejects duplicates, unordered facts, invalid tick, and unknown schema',async f=>{
 const p=boundary();for(const bad of [{...p,termClosures:[p.termClosures[0],p.termClosures[0]]},{...p,termClosures:[...p.termClosures].reverse()},{...p,mandateClosures:[[1,1],[1,2]]},{...p,request:{...p.request,boundaryTick:55}},{...p,schema:'legacy'},{...p,termClosures:[[1,1,'expiry','override']]}])await assert.rejects(prepareBoundary(f.db,bad));
 await installBoundary(f);f.ins('UPDATE player_contract_clock_operations SET request_hash=? WHERE operation_order=3','f'.repeat(64));await assert.rejects(readBoundary(f.db,generation,3));
});

run('boundary override binds original renewal end and rejects unlisted legacy duplicate',async f=>{
 const p=boundary([[1,1,'retirement','override'],[2,1,'future_retirement','event']]);
 const a=await installBoundary(f,p);
 f.ins("UPDATE player_signed_contracts SET clock_end_event_order=1,clock_end_tick=112,clock_end_order=0,clock_end_kind='renewal' WHERE id=1");
 f.ins("INSERT INTO player_contract_clock_renewal_overrides(generation,event_order,contract_id,end_tick,end_order,kind) VALUES(?,3,1,56,0,'retirement')",generation);
 await f.db.batch(a.guards);
 assert.deepEqual((await readBoundary(f.db,generation,3)).receipt,p);
 f.ins('UPDATE player_signed_contracts SET clock_end_tick=55 WHERE id=1');await assert.rejects(f.db.batch(a.guards));
 f.ins('UPDATE player_signed_contracts SET clock_end_tick=112 WHERE id=1');
 f.ins("UPDATE player_signed_contracts SET clock_end_event_order=3,clock_end_kind='retirement',clock_end_tick=56 WHERE id=1");await assert.rejects(f.db.batch(a.guards));
});

function prefixWorld(f:ReturnType<typeof fixture>,season=2,day=1){
 f.s.exec(`ALTER TABLE world_state ADD COLUMN revision INTEGER;
 ALTER TABLE world_state ADD COLUMN season_number INTEGER;
 ALTER TABLE world_state ADD COLUMN day INTEGER;
 ALTER TABLE world_state ADD COLUMN phase TEXT;
 CREATE TABLE player_contract_clock_epochs(generation TEXT PRIMARY KEY,first_tick INTEGER,baseline_revision INTEGER,baseline_digest TEXT);`);
 f.ins("INSERT INTO world_state(id,generation,revision,season_number,day,phase) VALUES(1,?,1000,?,?,'active')",generation,season,day);
 f.ins('INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?)',generation,'a'.repeat(64));
 return {generation,revision:1000,seasonNumber:season,day,phase:'active' as const};
}
async function emptyBoundary(f:ReturnType<typeof fixture>,order:number,tick:number,revision=tick){
 const p:BoundaryReceipt={schema:'contract-boundary-facts-v1',request:{generation,operationKey:'boundary-'+tick,boundaryTick:tick,qualificationDigest:'d'.repeat(64)},operationOrder:order,worldRevision:revision,recordedAtMs:2000+order,termClosures:[],mandateClosures:[]};
 const a=await prepareBoundary(f.db,p);
 f.ins('INSERT INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)',generation,order,p.request.operationKey,a.requestHash,tick,p.worldRevision,p.recordedAtMs,'season_boundary',a.resultJson,a.resultDigest);
 f.ins('INSERT INTO pc_clock_fact_completions VALUES(?,?)',generation,order);f.ins('INSERT INTO pc_clock_fact_obligations VALUES(?,?)',generation,order);
}
run('prefix verifies v3 renewal/cancellation and a versioned boundary in one pinned stream',async f=>{
 const s=prefixWorld(f);await f.install(renewal());await f.install(cancel());await emptyBoundary(f,3,56);
 const p=await prefix(f.db,{...s,watermark:3});await f.db.batch(p.guards);
 assert.deepEqual(p.operations.map(o=>o.version),['v3','v3','boundary-v1']);
 assert.equal(p.digest,(await prefix(f.db,{...s,watermark:3})).digest);
 f.ins('UPDATE player_contract_clock_operations SET result_digest=? WHERE operation_order=3','f'.repeat(64));
 await assert.rejects(f.db.batch(p.guards));await assert.rejects(prefix(f.db,{...s,watermark:3}));
});
run('prefix rejects missing/extra operations, orphan facts, missing seals and stale world',async f=>{
 const s=prefixWorld(f,1,33);const zero=await prefix(f.db,{...s,watermark:0});await f.db.batch(zero.guards);
 await f.install(renewal());await assert.rejects(f.db.batch(zero.guards));
 const scope={...s,watermark:1};const p=await prefix(f.db,scope);await f.db.batch(p.guards);
 for(const bad of [{...scope,watermark:0},{...scope,watermark:2},{...scope,revision:999},{...scope,watermark:129}])await assert.rejects(prefix(f.db,bad));
 f.ins('UPDATE player_signed_contracts SET clock_signed_order=2 WHERE id=2');await assert.rejects(prefix(f.db,scope));await assert.rejects(f.db.batch(p.guards));
 f.ins('UPDATE player_signed_contracts SET clock_signed_order=1 WHERE id=2');
 f.ins('DELETE FROM pc_clock_fact_obligations');await assert.rejects(prefix(f.db,scope));
 f.ins('INSERT INTO pc_clock_fact_obligations VALUES(?,1)',generation);
 f.ins('INSERT INTO pc_clock_fact_completions VALUES(?,2)',generation);await assert.rejects(prefix(f.db,scope));f.ins('DELETE FROM pc_clock_fact_completions WHERE operation_order=2');
 await emptyBoundary(f,3,56);await assert.rejects(prefix(f.db,{...s,watermark:3}));
});
run('prefix traverses multiple pages and rejects boundary or chronology drift',async f=>{
 const s=prefixWorld(f,18);
 for(let i=1;i<=17;i++)await emptyBoundary(f,i,i*56);
 const scope={...s,watermark:17};const p=await prefix(f.db,scope);await f.db.batch(p.guards);
 assert.deepEqual(p.operations.map(o=>o.operationOrder),Array.from({length:17},(_,i)=>i+1));
 f.ins('UPDATE player_contract_clock_operations SET observed_tick=56 WHERE operation_order=17');
 await assert.rejects(prefix(f.db,scope));await assert.rejects(f.db.batch(p.guards));
});

run('prefix requires every crossed boundary, but never invents pre-epoch receipts',async f=>{
 const s=prefixWorld(f,3);
 await assert.rejects(prefix(f.db,{...s,watermark:0}));
 await emptyBoundary(f,1,112);await assert.rejects(prefix(f.db,{...s,watermark:1}));
 f.ins('UPDATE player_contract_clock_epochs SET first_tick=56');
 const p=await prefix(f.db,{...s,watermark:1});await f.db.batch(p.guards);
 f.ins('UPDATE player_contract_clock_epochs SET first_tick=112');
 await assert.rejects(prefix(f.db,{...s,watermark:1}));await assert.rejects(f.db.batch(p.guards));
});


import {prepareOrderedPlayerHistory as history} from '../src/ordered-player-history.ts';
function historyWorld(f:ReturnType<typeof fixture>){
 const s=prefixWorld(f,1,8);
 f.s.exec(`CREATE TABLE generated_players(id INTEGER PRIMARY KEY,world_generation TEXT,entry_season INTEGER,payload_json TEXT);
 CREATE TABLE player_contract_day_cutoffs(generation TEXT,tick INTEGER,sealed_order INTEGER,world_revision INTEGER,sealed_at_ms INTEGER,policy_version TEXT);
 ALTER TABLE player_agent_mandates ADD COLUMN id INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN player_id INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN account_id TEXT;
 ALTER TABLE player_agent_mandates ADD COLUMN start_tick INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN end_tick INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_tick INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_order INTEGER;
 ALTER TABLE player_agent_mandates ADD COLUMN clock_end_kind TEXT;`);
 f.ins("INSERT INTO generated_players VALUES(1,?,0,'{\"career_status\":\"active\"}'),(2,?,0,'{\"career_status\":\"active\"}')",generation,generation);
 f.ins("INSERT INTO player_agent_mandates(world_generation,clock_start_order,id,player_id,account_id,start_tick) VALUES(?,0,1,1,'agent',0)",generation);
 f.ins("INSERT INTO player_contract_day_cutoffs VALUES(?,7,0,8,1000,'contract-clock-v2')",generation);
 return s;
}
run('individual history preserves a sealed contract and mandate across renewal and cancellation',async f=>{
 const s=historyWorld(f);await f.install(renewal());
 const first=await prefix(f.db,{...s,watermark:1});const live=await history(f.db,first,1);
 assert.equal(live.current?.id,1);assert.equal(live.future?.id,2);assert.equal(live.current?.end.tick,8);assert.equal(live.mandate?.id,1);await f.db.batch(live.guards);
 const sealed=await history(f.db,first,1,{kind:'sealed',tick:7});assert.equal(sealed.current?.end.tick,56);assert.equal(sealed.future,null);assert.equal(sealed.watermark,0);
 await f.install(cancel());await assert.rejects(f.db.batch(live.guards));
 const second=await prefix(f.db,{...s,watermark:2});const after=await history(f.db,second,1);
 assert.equal(after.current?.id,1);assert.equal(after.current?.end.tick,56);assert.equal(after.future,null);assert.equal(after.episodeId,1);
 const again=await history(f.db,second,1,{kind:'sealed',tick:7});assert.deepEqual(again.current,sealed.current);assert.deepEqual(again.mandate,sealed.mandate);await f.db.batch(again.guards);
});
run('individual history rejects missing signing mandate, extra signature and foreign generation',async f=>{
 const s=historyWorld(f);await f.install(renewal());const p=await prefix(f.db,{...s,watermark:1});const good=await history(f.db,p,1);await f.db.batch(good.guards);
 f.ins('DELETE FROM player_agent_mandates WHERE id=1');await assert.rejects(history(f.db,p,1));await assert.rejects(f.db.batch(good.guards));
 f.ins("INSERT INTO player_agent_mandates(world_generation,clock_start_order,id,player_id,account_id,start_tick) VALUES(?,0,1,1,'agent',0)",generation);
 f.ins('UPDATE player_signed_contracts SET clock_signed_order=0 WHERE id=2');await assert.rejects(history(f.db,p,1));
 f.ins('UPDATE player_signed_contracts SET clock_signed_order=1 WHERE id=2');
 f.ins('UPDATE player_signed_contracts SET world_generation=? WHERE id=2','00000000-0000-4000-8000-000000000002');await assert.rejects(history(f.db,p,1));
});
run('individual history pins free agents and rejects forged or missing cutoff',async f=>{
 const s=historyWorld(f);const p=await prefix(f.db,{...s,watermark:0});const free=await history(f.db,p,2);assert.equal(free.current,null);assert.equal(free.future,null);assert.equal(free.mandate,null);await f.db.batch(free.guards);
 await assert.rejects(history(f.db,p,99));await assert.rejects(history(f.db,p,2,{kind:'sealed',tick:6}));
 const sealed=await history(f.db,p,2,{kind:'sealed',tick:7});await f.db.batch(sealed.guards);
 f.ins('UPDATE player_contract_day_cutoffs SET sealed_order=1');await assert.rejects(history(f.db,p,2,{kind:'sealed',tick:7}));await assert.rejects(f.db.batch(sealed.guards));
});

import {prepareOrderedCutoffChain as cutoffChain} from '../src/ordered-cutoff-chain.ts';
function cutFixture(f:ReturnType<typeof fixture>,season=1,day=8){
 const s=prefixWorld(f,season,day);
 f.s.exec('CREATE TABLE player_contract_day_cutoffs(generation TEXT,tick INTEGER,sealed_order INTEGER,world_revision INTEGER,sealed_at_ms INTEGER,policy_version TEXT,PRIMARY KEY(generation,tick))');
 const add=(tick:number,order:number,revision:number)=>f.ins("INSERT INTO player_contract_day_cutoffs VALUES(?,?,?,?,1000,'contract-clock-v2')",generation,tick,order,revision);
 return {s,add};
}
run('cutoff chain rejects gaps, surplus seals, invalid policy and changed snapshot',async f=>{
 const {s,add}=cutFixture(f);for(let t=0;t<8;t++)add(t,0,t+2);
 const p=await prefix(f.db,{...s,watermark:0});const chain=await cutoffChain(f.db,p);assert.equal(chain.cutoffs.length,8);await f.db.batch(chain.guards);
 f.ins('DELETE FROM player_contract_day_cutoffs WHERE tick=3');await assert.rejects(cutoffChain(f.db,p));await assert.rejects(f.db.batch(chain.guards));add(3,0,5);
 add(8,0,10);await assert.rejects(cutoffChain(f.db,p));f.ins('DELETE FROM player_contract_day_cutoffs WHERE tick=8');
 f.ins("UPDATE player_contract_day_cutoffs SET policy_version='legacy' WHERE tick=3");await assert.rejects(cutoffChain(f.db,p));f.ins("UPDATE player_contract_day_cutoffs SET policy_version='contract-clock-v2' WHERE tick=3");
 f.ins('UPDATE player_contract_day_cutoffs SET sealed_at_ms=1001 WHERE tick=3');await assert.rejects(f.db.batch(chain.guards));assert.notEqual((await cutoffChain(f.db,p)).digest,chain.digest);
});
run('cutoff chain requires ordinary operations after day entry and boundary before next first seal',async f=>{
 const {s,add}=cutFixture(f,2,1);await f.install(renewal());await f.install(cancel());await emptyBoundary(f,3,56,60);
 // Tick 7 entry revision 8, operations observed at 8. Subsequent seal
 // revisions exceed the two ordinary operations; boundary observes revision 60.
 for(let t=0;t<=56;t++)add(t,t<8?0:t<56?2:3,t<7?t+1+1:t===7?8:t===56?100:t+2);
 // Tick 6 must precede tick 7 strictly; baseline 1 makes revision 8
 // on D8 impossible for seven prior seals. Use an epoch baseline of 0.
 f.ins('UPDATE player_contract_clock_epochs SET baseline_revision=0');
 for(let t=0;t<7;t++)f.ins('UPDATE player_contract_day_cutoffs SET world_revision=? WHERE tick=?',t+1,t);
 const p=await prefix(f.db,{...s,watermark:3});const chain=await cutoffChain(f.db,p);await f.db.batch(chain.guards);assert.equal(chain.cutoffs[56][1],3);
 f.ins('UPDATE player_contract_day_cutoffs SET sealed_order=2 WHERE tick=56');await assert.rejects(cutoffChain(f.db,p));await assert.rejects(f.db.batch(chain.guards));f.ins('UPDATE player_contract_day_cutoffs SET sealed_order=3 WHERE tick=56');
 f.ins('UPDATE player_contract_day_cutoffs SET world_revision=61,sealed_order=3 WHERE tick=55');await assert.rejects(cutoffChain(f.db,p));f.ins('UPDATE player_contract_day_cutoffs SET world_revision=57,sealed_order=2 WHERE tick=55');
 f.ins('UPDATE player_contract_day_cutoffs SET world_revision=9,sealed_order=2 WHERE tick=7');await assert.rejects(cutoffChain(f.db,p));
});
run('cutoff chain spans multiple pages without accepting a pre-epoch seal',async f=>{
 const {s,add}=cutFixture(f,4,50);f.ins('UPDATE player_contract_clock_epochs SET first_tick=56');await emptyBoundary(f,1,112,114);await emptyBoundary(f,2,168,172);
 for(let t=56;t<218;t++)add(t,t<112?0:t<168?1:2,t+2+2*Math.floor((t-56)/56));
 const p=await prefix(f.db,{...s,watermark:2});const c=await cutoffChain(f.db,p);assert.equal(c.cutoffs.length,162);await f.db.batch(c.guards);
 add(55,0,57);await assert.rejects(cutoffChain(f.db,p));await assert.rejects(f.db.batch(c.guards));
});
