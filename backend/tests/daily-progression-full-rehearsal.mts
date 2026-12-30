// Explicit local-only D12-F4 performance rehearsal; not an ordinary CI gate.
// Run with FC_RUN_DAILY_PROGRESSION_SCALE=1 from backend, using pinned Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Database,Statement} from '../src/database.ts';
import {openLocalDatabase} from '../tools/operator-local.mts';
import {readWorld} from '../src/world-repository.ts';
import {measurePublicProgression} from './fixtures/public-progression-read-benchmark.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {PROGRESSION_ATTRIBUTES,createProgressionRuleset} from '../src/domain/progression/attribute-xp.ts';
import {createPrivateProgressionContext} from '../src/domain/progression/private-progression-context.ts';
import {initializePrivateProgression} from '../src/domain/progression/private-progression-repository.ts';
import {createNaturalAllocationRules} from '../src/domain/progression/position-allocation.ts';
import {createNaturalNumericalRules} from '../src/domain/progression/natural-development.ts';
import {readDailyAdmissionPage} from '../src/domain/progression/daily-event-admission.ts';
import {appendIsolatedDestinationPage,commitIsolatedDestinationMember} from '../src/domain/progression/natural-event-repository.ts';
import {openIsolatedDailyManifest,beginIsolatedDailyProcessing,beginIsolatedDailyReconciliation,reconcileIsolatedDailyPage,completeIsolatedDailyEvent,isolatedDailyCompletionGuard} from '../src/domain/progression/daily-event-manifest-repository.ts';

if(process.env.FA_RUN_DAILY_PROGRESSION_SCALE!==undefined||process.env.FA_DAILY_SCALE_CLUBS!==undefined||process.env.FA_RUN_PUBLIC_PROGRESSION_READ_SCALE!==undefined)throw Error('Retired progression scale settings; use the FC_ environment names');
if(process.env.FC_RUN_DAILY_PROGRESSION_SCALE!=='1')throw Error('Explicit isolated scale rehearsal authorization required');
const clubCount=Number(process.env.FC_DAILY_SCALE_CLUBS??'256');
assert.ok(Number.isSafeInteger(clubCount)&&clubCount>=1&&clubCount<=256,'invalid synthetic club count');
const expected=clubCount*25,now=1800000000000;
const core=createProgressionRuleset('isolated-f4-scale-core',Array.from({length:98},(_,i)=>100+(i+1)**2),0);
const rules=createNaturalNumericalRules({version:'isolated-f4-scale-natural',mode:'isolated-test-only',baseDailyUnits:100000,allocation:createNaturalAllocationRules({essential:150,support:100,additional:40,other:40,outfieldKeeper:3},[0,1500,2500,3200,3600,3800]),aptitudeScale:40,youthDecay:.025,collapseRate:.55});
const training={version:'isolated-f4-scale-training',mode:'isolated-test-only' as const,baseDailyUnits:100000};
function instrumentation(db:Database){
 const metrics={calls:0,statements:0,maxBatch:0,maxSqlBytes:0,maxBindCount:0,maxValueBytes:0,maxCallMs:0};
 const raw=new WeakMap<Statement,Statement>();
 async function timed<T>(count:number,work:()=>Promise<T>){
  const start=performance.now();metrics.calls++;metrics.statements+=count;metrics.maxBatch=Math.max(metrics.maxBatch,count);
  try{return await work()}finally{metrics.maxCallMs=Math.max(metrics.maxCallMs,performance.now()-start)}
 }
 function wrap(s:Statement):Statement{
  const result:Statement={
   bind(...values:unknown[]){metrics.maxBindCount=Math.max(metrics.maxBindCount,values.length);
    for(const v of values)if(typeof v==='string')metrics.maxValueBytes=Math.max(metrics.maxValueBytes,Buffer.byteLength(v,'utf8'));
    return wrap(s.bind(...values));},
   first<T=Record<string,unknown>>(){return timed(1,()=>s.first<T>())},
   all<T=Record<string,unknown>>(){return timed(1,()=>s.all<T>())},
   run<T=Record<string,unknown>>(){return timed(1,()=>s.run<T>())}
  };raw.set(result,s);return result;
 }
 const measured:Database={prepare(sql){metrics.maxSqlBytes=Math.max(metrics.maxSqlBytes,Buffer.byteLength(sql,'utf8'));return wrap(db.prepare(sql))},batch(stmts){return timed(stmts.length,()=>db.batch(stmts.map(s=>raw.get(s)!)))}};
 return {measured,metrics};
}
test('isolated D12-F4 full population, exact receipts, bounded calls and reconciliation',{timeout:240*60*1000},async()=>{
 const state=await mkdtemp(join(tmpdir(),'fc-daily-scale-'));
 let handle:Awaited<ReturnType<typeof openLocalDatabase>>|undefined;
 const timings:Record<string,unknown>[]=[];
 try{
  handle=await openLocalDatabase(state);
  const db=handle.db;
  const phase=async<T,>(name:string,work:(d:Database)=>Promise<T>)=>{
   const {measured,metrics}=instrumentation(db),start=performance.now();
   try{return await work(measured)}finally{
    const elapsedMs=Math.round(performance.now()-start);
    const result={name,clubs:clubCount,players:expected,...metrics,elapsedMs};
    timings.push(result);console.log('D12-F4 isolated metrics:',JSON.stringify(result));
    assert.ok(metrics.maxBindCount<=100,'D1 bind parameter limit');
    assert.ok(metrics.maxSqlBytes<=100000,'D1 SQL text limit');
    assert.ok(metrics.maxValueBytes<=2000000,'D1 per-value limit');
   }
  };
  const initial=await readWorld(db),snapshot=await loadApprovedSnapshot();
  const active=[...new Set(snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))].sort();
  assert.equal(active.length,256);
  const payload={first_name:'Scale',last_name:'Fixture',nationality:'ITA',primary_position:'ST',secondary_positions:['RW'],height_cm:180,preferred_foot:'right',age:18,initial_age:18,development_aptitude:60,retirement_age:38,career_status:'active',attributes:Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,60]))};
  const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(19),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const context=await createPrivateProgressionContext(core,'isolated-f4-scale-key',key);
  // Synthetic inventory only; this deliberately does not claim generation,
  // economy, contract negotiation or official match lifecycle coverage.
  await phase('seed',async d=>{
   for(let c=0;c<clubCount;c++){
    const draft=crypto.randomUUID();
    await d.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
    VALUES(?,?,0,'f4-scale-fixture','{}','[]',25,'scale-fixture','committed',1,3,2)`).bind(draft,initial.generation).run();
    const ids=Array.from({length:25},(_,i)=>c*25+i+1);
    await d.batch(ids.map(id=>d.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,2)').bind(id,draft,initial.generation,JSON.stringify(payload))));
    await d.batch(ids.map(id=>d.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
    VALUES(?,?,?,?,0,1,56,125,40,100,200,'contract-draft-v1',125,?)`).bind(id,initial.generation,active[c],now,'f4-scale-term-'+id)));
   }
   await d.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)').bind(initial.generation,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now/1000).run();
   await d.prepare("UPDATE world_state SET season_number=1,day=7,phase='active',revision=revision+1 WHERE id=1").run();
  });
  const world=await readWorld(db);
  await phase('initialize',async d=>{for(let id=1;id<=expected;id++){await initializePrivateProgression(d,id,world,context,now);if(id%100===0||id===expected)console.log('D12-F4 isolated progress:',JSON.stringify({stage:'initialize',count:id,expected}));}});
  const event=await openIsolatedDailyManifest(db,world,context);assert.equal(event.expectedCount,expected);
  await phase('append manifest',async d=>{
   let after=0,count=0;
   for(;;){
    const page=await readDailyAdmissionPage(d,world,context,after,100);
    assert.equal(page.total,expected);
    for(const m of page.members){
     assert.equal(m.playerId,++count);assert.equal(m.trainingClub,active[Math.floor((m.playerId-1)/25)]);
    }
    let cursor=after,appended=0;
    while(cursor<page.nextPlayerId){
     const written=await appendIsolatedDestinationPage(d,world,context,rules,training,cursor,Math.min(10,page.members.length-appended));
     assert.ok(written.count>0);appended+=written.count;cursor=written.nextPlayerId;
    }
    assert.equal(appended,page.members.length);assert.equal(cursor,page.nextPlayerId);
    if(count%100===0||count===expected)console.log('D12-F4 isolated progress:',JSON.stringify({stage:'manifest',count,expected}));
    after=page.nextPlayerId;if(!page.hasMore)break;
   }
   assert.equal(count,expected);
  });
  const sealed=await phase('seal and enter processing',d=>beginIsolatedDailyProcessing(d,world,context,rules,training));assert.equal(sealed.count,expected);
  let first:Awaited<ReturnType<typeof commitIsolatedDestinationMember>>|undefined;
  await phase('commit each player',async d=>{
   for(let id=1;id<=expected;id++){
    const result=await commitIsolatedDestinationMember(d,id,world,context,rules,training);
    if(id===1)first=result;
    if(id%100===0||id===expected)console.log('D12-F4 isolated progress:',JSON.stringify({stage:'commit',count:id,expected}));
   }
   assert.deepEqual(await commitIsolatedDestinationMember(d,1,world,context,rules,training),first);
  });
  let completion:Awaited<ReturnType<typeof completeIsolatedDailyEvent>>|undefined;
  await phase('reconcile and complete',async d=>{
   await beginIsolatedDailyReconciliation(d,world,context);
   let after=0,count=0;
   for(;;){
    const page=await reconcileIsolatedDailyPage(d,world,context,after,100);
    count+=page.count;after=page.nextPlayerId;
    if(page.count)console.log('D12-F4 isolated progress:',JSON.stringify({stage:'reconcile',count,expected}));
    if(page.count<100)break;
   }
   assert.equal(count,expected);
   const completed=await completeIsolatedDailyEvent(d,world,context);completion=completed;
   assert.equal(completed.count,expected);
   assert.deepEqual(await completeIsolatedDailyEvent(d,world,context),completed);
   await d.batch([isolatedDailyCompletionGuard(d,world,completed.manifestRoot,completed.receiptRoot)]);
  });
  for(const table of ['player_progression_state','player_progression_baselines','progression_daily_manifest','player_progression_event_receipts','progression_destination_training_receipts','progression_daily_reconciliation']){
   assert.equal((await db.prepare('SELECT COUNT(*) n FROM '+table).first<{n:number}>())!.n,expected,table);
  }
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM player_attribute_xp_state').first<{n:number}>())!.n,expected*PROGRESSION_ATTRIBUTES.length);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts WHERE event_sequence<>1').first<{n:number}>())!.n,0);
  assert.deepEqual(await readWorld(db),world);
  if(process.env.FC_RUN_PUBLIC_PROGRESSION_READ_SCALE==='1'){
   // The existing full F4 population is real native local D1 evidence.
   // Publication here is ONLY a disposable fixture clock advance.
   assert.ok(completion);
   await measurePublicProgression(db,1,'?view=overview',{samples:10,expectStatus:409,label:'full-population-completed-unpublished'});
   await db.batch([isolatedDailyCompletionGuard(db,world,completion.manifestRoot,completion.receiptRoot),
    db.prepare('UPDATE world_state SET day=8,revision=revision+1 WHERE id=1')]);
   for(const id of [...new Set([1,Math.ceil(expected/2),expected])]){
    await measurePublicProgression(db,id,'?period=season',{samples:20,label:'full-population-published-chart'});
    await measurePublicProgression(db,id,'?view=overview',{samples:20,label:'full-population-published-overview'});
   }
  }
  console.log('D12-F4 isolated scale result:',JSON.stringify({status:'PASS',fullPopulation:clubCount===256,clubs:clubCount,players:expected,stages:timings,scope:'local Miniflare; not remote latency or official calendar acceptance'}));
 }finally{try{await handle?.close()}finally{await rm(state,{recursive:true,force:true})}}
});
