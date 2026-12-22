/** GEN-04 full population rehearsal: disposable local Miniflare state only.
 * Direct synthetic fixture inserts, not an official opening-world generation/reset.
 */
import test,{type TestContext} from 'node:test';
import {Miniflare} from 'miniflare';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {openLocalDatabase} from '../tools/operator-local.mts';
import {runLocalFormationPreparation} from '../tools/prepare-formation-backfill-local.mts';
import {runLocalFormationApplication} from '../tools/apply-formation-backfill-local.mts';
import {validateFormationPlan,inspectFormationApplication,applyFormationBackfillPlan,REMOTE_FORMATION_CHUNK} from '../tools/formation-backfill-apply.mts';
import {formationPlanSchema,prepareFormationBackfillPlan} from '../tools/formation-backfill-plan.mts';
import {FormationRemoteDatabase,FORMATION_DEV_ID,FORMATION_DEV_NAME,formationWireQuery} from '../tools/formation-backfill-remote-db.mts';
import {isFormationClubId} from '../src/player-formation-club.mjs';
import type {Database,Statement} from '../src/database.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL} from '../src/effective-player-contracts.mjs';

// The REST wire adapter is driven against real disposable Miniflare SQL.
// No network or credentials; only the transport envelope is simulated.
function remoteFixture(db:Database,writes:boolean,trace:number[],writeTrace?:number[]){
 const request:typeof fetch=async (input,init)=>{
  const url=String(input);assert.ok(url.includes('/d1/database/'+FORMATION_DEV_ID));
  assert.equal(init?.redirect,'error');
  if(init?.method==='GET')return Response.json({success:true,result:{uuid:FORMATION_DEV_ID,name:FORMATION_DEV_NAME}});
  const batch=JSON.parse(String(init?.body)).batch as {sql:string;params:string[]}[];
  trace.push(batch.length);
  if(writeTrace&&batch.some(q=>q.sql.startsWith('INSERT INTO world_state(id,generation)'))){
   const grouped=batch.filter(q=>['before','update','after'].includes(guardKind(q.sql)));
   assert.ok(grouped.every(q=>(JSON.parse(q.params[q.params.length-1]) as unknown[]).length===REMOTE_FORMATION_CHUNK),'full remote wire groups retain exact size');
   assert.equal(grouped.length,(batch.length===51?1:3)*50,'actual remote guard/update groups');
   writeTrace.push(batch.length);
  }
  try{
   const result=await db.batch(batch.map(q=>db.prepare(q.sql).bind(...q.params)));
   return Response.json({success:true,result:result.map(x=>({...x,success:true,meta:{...x.meta,changed_db:x.meta.changes!==0,rows_written:x.meta.changes}}))});
  }catch{return Response.json({success:false,errors:[{message:'fixture aborted'}]},{status:400})}
 };
 return new FormationRemoteDatabase('a'.repeat(32),'synthetic-token',writes,request);
}
const digest=(bytes:string|Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
type PlayerRow={id:number;batch_id:string;world_generation:string;entry_season:number;created_at:number;payload_json:string};
// Snapshot reads are test-only, local synthetic D1 queries. Increase the page
// size without changing the operator's production pagination or any write path.
const SNAPSHOT_PAGE_SIZE=512;
async function rows<T extends {id:number}>(db:Database,sql:string){
 const output:T[]=[];let cursor=0;
 for(;;){
  const next=(await db.prepare(sql+' WHERE id>? ORDER BY id LIMIT ?').bind(cursor,SNAPSHOT_PAGE_SIZE).all<T>()).results;
  assert.ok(next.length<=SNAPSHOT_PAGE_SIZE);
  for(const row of next){assert.ok(row.id>cursor,'snapshot IDs must be strictly increasing');cursor=row.id;}
  output.push(...next);
  if(next.length<SNAPSHOT_PAGE_SIZE)break;
 }
 const count=await db.prepare('SELECT COUNT(*) AS total FROM ('+sql+') WHERE id>0').first<{total:number}>();
 assert.equal(output.length,count?.total,'snapshot must contain every positive-ID row');
 return output;
}
async function capture(db:Database){
 const players=await rows<PlayerRow>(db,'SELECT * FROM generated_players');
 const contracts=await rows<{id:number}>(db,'SELECT * FROM player_signed_contracts');
 const indexes=await rows<{id:number}>(db,'SELECT * FROM (SELECT player_id AS id,* FROM player_market_values)');
 const world=await db.prepare('SELECT * FROM world_state WHERE id=1').first();
 const drafts=(await db.prepare('SELECT * FROM player_generation_drafts ORDER BY id').all()).results;
 const milestones=(await db.prepare('SELECT * FROM player_career_milestones ORDER BY player_id,kind').all()).results;
 return {players,contracts,indexes,world,drafts,milestones};
}
// Observation only: keep actual bound D1 statements and delegate each batch
// exactly once. No substitute results, extra transactions or retry paths.
type GuardKind='fence'|'before'|'update'|'after'|'unknown';
type BatchShape={fence:number;before:number;update:number;after:number;unknown:number;groups:number[];elapsedMs:number;status:'PENDING'|'PASS'|'FAIL'};
type LocalTrace={batches:BatchShape[];guards:Set<string>};
const localTrace=():LocalTrace=>({batches:[],guards:new Set()});
function guardKind(sql:string):GuardKind{
 if(sql.startsWith('INSERT INTO world_state(id,generation)')){
  if(sql.includes('p.payload_json IS NOT j.beforePayloadJson'))return 'before';
  if(sql.includes('p.payload_json IS NOT j.afterPayloadJson'))return 'after';
  if(sql.includes('FROM world_state w WHERE w.id=1'))return 'fence';
 }
 if(sql.startsWith('WITH input AS (')&&sql.includes('UPDATE generated_players SET payload_json='))return 'update';
 return 'unknown';
}
function observedDatabase(db:Database,trace:LocalTrace):Database{
 const metadata=new WeakMap<Statement,{kind:GuardKind;size:number}>();
 return {
  prepare(sql){
   if(sql.startsWith('SELECT 1 WHERE NOT EXISTS(')&&sql.includes('j.currentClubKey'))trace.guards.add(sql);
   const statement=db.prepare(sql),kind=guardKind(sql);
   return {
    bind(...values){
     const bound=statement.bind(...values);
     // Keep only count metadata for synthetic fixture groups, never payloads.
     const size=kind==='before'||kind==='after'||kind==='update'
      ? (JSON.parse(String(values[values.length-1])) as unknown[]).length:0;
     metadata.set(bound,{kind,size});
     return bound;
    },
    first:<T=Record<string,unknown>,>()=>statement.first<T>(),
    run:<T=Record<string,unknown>,>()=>statement.run<T>(),
    all:<T=Record<string,unknown>,>()=>statement.all<T>()
   };
  },
  async batch(statements){
   const shape:BatchShape={fence:0,before:0,update:0,after:0,unknown:0,groups:[],elapsedMs:0,status:'PENDING'};
   for(const statement of statements){
    const meta=metadata.get(statement);
    shape[meta?.kind??'unknown']++;
    if(meta&&meta.size>0)shape.groups.push(meta.size);
   }
   trace.batches.push(shape);
   const start=performance.now();
   try{
    const result=await db.batch(statements);
    shape.status='PASS';return result;
   }catch(error){
    shape.status='FAIL';
    console.log('GEN04_OPERATOR_BATCH_FAILURE '+JSON.stringify({statements:statements.length,elapsedMs:Math.round(performance.now()-start),causes:transportCauses(error)}));
    throw error;
   }finally{shape.elapsedMs=Math.round(performance.now()-start)}
  }
 };
}
function assertLocalBatch(trace:LocalTrace,replay:boolean,groups=400,size=16){
 assert.equal(trace.batches.length,1,'one actual local D1 batch');
 const shape=trace.batches[0],expectedGroups=replay?groups:3*groups;
 assert.deepEqual({fence:shape.fence,before:shape.before,update:shape.update,after:shape.after,unknown:shape.unknown},
  {fence:replay?1:2,before:replay?0:groups,update:replay?0:groups,after:groups,unknown:0});
 assert.equal(shape.groups.length,expectedGroups);
 assert.ok(shape.groups.every(n=>n===size),'all actual bound groups retain exact size');
 return {statements:shape.fence+shape.before+shape.update+shape.after,beforeGroups:shape.before,updateGroups:shape.update,afterGroups:shape.after,groupSize:size,batchMs:shape.elapsedMs,status:shape.status};
}
// Scoped spy on the real Miniflare accessor, not on SQL or on the CLI result.
// The accessor still returns a facade over the actual disposable D1 instance;
// raw bound statements go unchanged into the original batch. Restore even on
// rejection so later cases are unaffected.
async function observedLocalApplication(t:TestContext,args:string[],trace:LocalTrace){
 const original=Miniflare.prototype.getD1Database;
 const spy=t.mock.method(Miniflare.prototype,'getD1Database',async function(this:Miniflare,...parameters:Parameters<typeof original>){
  const database=await original.apply(this,parameters);
  return observedDatabase(database as unknown as Database,trace) as unknown as Awaited<ReturnType<typeof original>>;
 });
 try{return await runLocalFormationApplication(args)}finally{spy.mock.restore()}
}
function transportCauses(error:unknown){
 const result:{name?:string;code?:string}[]=[],seen=new Set<unknown>();
 const safe=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_.-]{1,64}$/.test(v)?v:undefined;
 while(error&&typeof error==='object'&&result.length<6&&!seen.has(error)){
  seen.add(error);
  const e=error as {name?:unknown;code?:unknown;cause?:unknown};
  result.push({name:safe(e.name),code:safe(e.code)});error=e.cause;
 }
 return result;
}
async function phase<T>(name:string,work:()=>Promise<T>):Promise<T>{
 const start=performance.now();
 try{
  const result=await work();
  console.log('GEN04_OPERATOR_PHASE '+JSON.stringify({name,elapsedMs:Math.round(performance.now()-start),status:'PASS'}));
  return result;
 }catch(error){
  console.log('GEN04_OPERATOR_PHASE '+JSON.stringify({name,elapsedMs:Math.round(performance.now()-start),status:'FAIL',causes:transportCauses(error)}));
  throw error;
 }
}
function actualGuard(trace:LocalTrace,which:'before'|'after'){
 const guards=[...trace.guards].filter(sql=>sql.includes('p.payload_json IS NOT j.'+which+'PayloadJson'));
 assert.equal(guards.length,1,'actual read-only guard for '+which);
 return guards[0];
}
function oldGuard(sql:string){
 // Reconstruct the prior local guard from the actual current statement, not
 // from an independently copied query whose other conditions can drift.
 const expression='(SELECT json_array(COUNT(*),MIN(a.club_key)) FROM '+CURRENT_PLAYER_CONTRACTS_SQL+' a WHERE a.player_id=j.id) IS NOT json_array(CASE WHEN j.currentClubKey IS NULL THEN 0 ELSE 1 END,j.currentClubKey)';
 const join='LEFT JOIN generated_players p ON p.id=j.id';
 assert.ok(sql.includes(expression)&&sql.includes(join),'actual guard must use canonical indexed expression');
 return sql.replace(expression,'a.club_key IS NOT j.currentClubKey').replace(join,join+'\n LEFT JOIN '+CURRENT_PLAYER_CONTRACTS_SQL+' a ON a.player_id=j.id');
}
async function assertIndexedGuard(db:Database,sql:string,params:string){
 // EXPLAIN is read-only and uses the actual generated guard and bound group.
 const plan=(await db.prepare('EXPLAIN QUERY PLAN '+sql).bind(params).all<{detail:string}>()).results.map(row=>row.detail);
 const indexed=plan.some(detail=>/\bSEARCH c\b.*\bUSING (?:COVERING )?INDEX\b.*\bplayer_id=\?/i.test(detail));
 assert.ok(indexed,'canonical contract lookup must search an index by player_id: '+JSON.stringify(plan));
 assert.ok(!plan.some(detail=>/\b(?:MATERIALIZE a|SCAN c)\b/i.test(detail)),'no full effective-contract projection or contract scan: '+JSON.stringify(plan));
 return plan;
}
test('GEN-04 full 6400-player transaction, durable backup, late rollback and replay across local restart',{timeout:300000},async(t)=>{
 const root=await mkdtemp(join(await realpath(tmpdir()),'fc-formation-world-'));
 const state=join(root,'state'),planPath=join(root,'plan.private.json'),backup=join(root,'backup.private.json');
 let handle:Awaited<ReturnType<typeof openLocalDatabase>>|undefined;
 try{
  handle=await openLocalDatabase(state);
  const db=handle.db;
  const world=await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>();
  assert.ok(world);
  const generation=world.generation,created=1700000000;
  // Eight committed synthetic batches, 800 players each, retaining full row metadata.
  for(let batch=0;batch<8;batch++){
   const batchId=crypto.randomUUID();
   await db.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
    VALUES(?,?,0,'formation-world-fixture','{}','[]',800,?,'committed',?,?,?)`).bind(batchId,generation,'formation-world-'+batch,created,created+100,created).run();
   await db.prepare(`WITH RECURSIVE seq(id) AS (SELECT ? UNION ALL SELECT id+1 FROM seq WHERE id<?)
    INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at)
    SELECT id,?,?,0,CASE WHEN id<=400 THEN json_set(payload,'$.formationClubId','ENG-40')
      WHEN id%2=0 THEN json_set(payload,'$.formationClubId',NULL) ELSE payload END,?
    FROM (SELECT id,json_object('id',id,'first_name','Synthetic','last_name','Player '||id,
       'display_name','Synthetic Player '||id,'nationality',CASE WHEN id<=5600 THEN 'ITA' ELSE 'ARG' END,
       'secondary_nationality',CASE WHEN id BETWEEN 5601 AND 6000 THEN 'BRA' ELSE NULL END,
       'initial_age',16+id%24,'age',16+id%24,'retirement_age',40,'career_status',CASE WHEN id>6000 THEN 'retired' ELSE 'active' END,
       'primary_position','CM','secondary_positions',json('["DM"]'),'height_cm',180,'preferred_foot','right',
       'development_aptitude',55+id%40,'attributes',json_object('passing',1+id%95,'speed',1+(id+3)%95,'vision',60,'stamina',70),
       'nested',json_object('flag',json('true'),'value',json('null'),'array',json('[0,1.25,false]'))) AS payload FROM seq)`)
    .bind(batch*800+1,(batch+1)*800,batchId,generation,created).run();
  }
  // Real effective-contract read relation, not an injected clubKey in payload.
  await db.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,
   annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
   SELECT id,world_generation,'BR-1',?,0,1,56,50,40,40,80,'contract-draft-v1',50,'formation-fixture:'||id
   FROM generated_players WHERE id<=4800`).bind(created*1000).run();
  await db.prepare("UPDATE player_market_values SET config_version='formation-fixture',market_value_cc=12345").run();
  const before=await capture(db);
  assert.equal(before.players.length,6400);assert.equal(before.contracts.length,4800);assert.equal(before.indexes.length,6400);
  const beforeHash=digest(JSON.stringify(before));
  await handle.close();handle=undefined;
  const prep=await phase('prepare',()=>runLocalFormationPreparation(['--persist-to',state,'--out',planPath,'--confirm-worker-stopped']));
  assert.deepEqual({total:prep.total,preserved:prep.preserved,currentClub:prep.currentClub,random:prep.random,withoutCurrentClub:prep.withoutCurrentClub,applied:prep.applied},{total:6400,preserved:400,currentClub:2200,random:3800,withoutCurrentClub:1600,applied:false});
  assert.equal(prep.sourceUnchanged,true);assert.equal(prep.unrelatedFieldsUnchanged,true);
  const bytes=await readFile(planPath),sha=digest(bytes);
  assert.equal(prep.sha256,sha);
  const plan=validateFormationPlan(JSON.parse(bytes.toString('utf8')));
  for(const [i,row] of plan.records.entries()){
   assert.equal(row.beforePayloadJson,before.players[i].payload_json);
   assert.equal(row.currentClubKey,row.id<=4800?'BR-1':null);
   assert.ok(isFormationClubId(row.formationClubId));
   if(row.id<=400)assert.equal(row.afterPayloadJson,row.beforePayloadJson);
   else if(row.id<=4800)assert.ok(row.formationClubId==='BR-1'||/^IT-/.test(row.formationClubId));
   else if(row.id<=5600)assert.match(row.formationClubId,/^IT-/);
   else if(row.id<=6000)assert.match(row.formationClubId,/^BR-/);
   const {formationClubId:old,...original}=JSON.parse(row.beforePayloadJson);
   const {formationClubId:next,...updated}=JSON.parse(row.afterPayloadJson);
   assert.deepEqual(updated,original);
  }
  assert.equal(plan.records.filter(r=>r.id>400&&r.id<=4800&&r.formationClubId==='BR-1').length,2200);
  const args=['--persist-to',state,'--plan',planPath,'--sha256',sha,'--backup',backup,'--confirm-worker-stopped','--apply-local'];
  handle=await openLocalDatabase(state,{requireExisting:true,migrate:false});
  assert.equal(digest(JSON.stringify(await capture(handle.db))),beforeHash);
  // Failure after 399 groups have begun updating: must abort the one transaction.
  await handle.db.prepare("CREATE TRIGGER formation_world_fixture_abort BEFORE UPDATE OF payload_json ON generated_players WHEN NEW.id=6390 BEGIN SELECT RAISE(ABORT,'formation_world_late_rollback'); END").run();
  await handle.close();handle=undefined;
  const rollbackTrace=localTrace();
  await phase('local-late-rollback',()=>assert.rejects(observedLocalApplication(t,args,rollbackTrace),/formation_world_late_rollback/));
  const rollbackBatch=assertLocalBatch(rollbackTrace,false);
  assert.equal(rollbackBatch.statements,1202);assert.equal(rollbackBatch.status,'FAIL');
  assert.deepEqual(await readFile(backup),bytes);
  handle=await openLocalDatabase(state,{requireExisting:true,migrate:false});
  assert.equal(digest(JSON.stringify(await capture(handle.db))),beforeHash);
  const beforeGuard=actualGuard(rollbackTrace,'before'),afterGuard=actualGuard(rollbackTrace,'after');
  const group=JSON.stringify(plan.records.slice(0,16));
  const beforePlan=await assertIndexedGuard(handle.db,beforeGuard,group);
  const afterPlan=await assertIndexedGuard(handle.db,afterGuard,group);
  console.log('GEN04_OPERATOR_INDEX_PLAN '+JSON.stringify({population:6400,before:beforePlan,after:afterPlan}));
  const remotePlan={...plan,schema:formationPlanSchema('remote-dev'),localOnly:false};
  assert.throws(()=>validateFormationPlan(remotePlan),/invalid formation plan/);
  const trace:number[]=[],writeTrace:number[]=[],remote=remoteFixture(handle.db,true,trace,writeTrace);
  await remote.verifyTarget();
  await phase('mock-remote-late-rollback',()=>assert.rejects(applyFormationBackfillPlan(remote,remotePlan,'remote-dev'),/formation_remote_request_failed/));
  assert.ok(trace.includes(3*Math.ceil(6400/REMOTE_FORMATION_CHUNK)+2),'one complete remote atomic request expected');
  assert.equal(digest(JSON.stringify(await capture(handle.db))),beforeHash);
  await handle.db.prepare('DROP TRIGGER formation_world_fixture_abort').run();
  await handle.close();handle=undefined;
  const applyTrace=localTrace();
  const result=await phase('local-apply',()=>observedLocalApplication(t,args,applyTrace));
  const applyBatch=assertLocalBatch(applyTrace,false);
  assert.equal(applyBatch.statements,1202);assert.equal(applyBatch.status,'PASS');
  assert.deepEqual(result,{localOnly:true,planSha256:sha,backupSha256:sha,initialStatus:'ready',total:6400,updated:6000,alreadyApplied:false,unrelatedFieldsUnchanged:true});
  handle=await openLocalDatabase(state,{requireExisting:true,migrate:false});
  const after=await capture(handle.db);
  const expected={...before,players:before.players.map((row,i)=>({...row,payload_json:plan.records[i].afterPayloadJson}))};
  assert.deepEqual(after,expected);
  // Restore ONLY the synthetic fixture's exact payloads to exercise a second,
  // full successful application via the REST adapter. All other data stay put.
  const restore=before.players.map(row=>({id:row.id,payload:row.payload_json}));
  // Test fixture restoration only: identical 128-row SQL chunks, submitted
  // together to disposable Miniflare instead of 50 separate transport calls.
  // Never change production REMOTE_FORMATION_CHUNK or operator transactions.
  const restoreChunks=Array.from({length:Math.ceil(restore.length/128)},(_,i)=>restore.slice(i*128,(i+1)*128));
  const restoreResults=await handle.db.batch(restoreChunks.map(chunk=>handle!.db.prepare(`WITH input AS MATERIALIZED(SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.payload') AS payload FROM json_each(?))
   UPDATE generated_players SET payload_json=(SELECT payload FROM input WHERE input.id=generated_players.id) WHERE id IN (SELECT id FROM input)`).bind(JSON.stringify(chunk))));
  assert.equal(restoreResults.length,restoreChunks.length);
  for(const [i,result] of restoreResults.entries())assert.equal(result.meta.changes,restoreChunks[i].length);
  assert.equal(restoreResults.reduce((total,result)=>total+result.meta.changes,0),6400);
  assert.deepEqual(await capture(handle.db),before);
  console.log('CI_OPT_GEN04_FIXTURE_RESTORE '+JSON.stringify({rows:6400,chunks:restoreChunks.length,chunkSize:128,transportCalls:1,exactSnapshot:true,localOnly:true}));
  const remoteWrite=remoteFixture(handle.db,true,trace,writeTrace);await remoteWrite.verifyTarget();
  const remoteResult=await phase('mock-remote-apply',()=>applyFormationBackfillPlan(remoteWrite,remotePlan,'remote-dev'));
  assert.deepEqual(remoteResult,{total:6400,updated:6000,alreadyApplied:false,unrelatedFieldsUnchanged:true});
  assert.deepEqual(await capture(handle.db),expected);
  const remoteReplay=await phase('mock-remote-replay',()=>applyFormationBackfillPlan(remoteWrite,remotePlan,'remote-dev'));
  assert.deepEqual(remoteReplay,{total:6400,updated:0,alreadyApplied:true,unrelatedFieldsUnchanged:true});
  assert.deepEqual(await capture(handle.db),expected);
  console.log('GEN04_REMOTE_WIRE_WORLD_6400 '+JSON.stringify({total:6400,oneBatch:trace.includes(3*Math.ceil(6400/REMOTE_FORMATION_CHUNK)+2),groups:Math.ceil(6400/REMOTE_FORMATION_CHUNK),updated:6000,lateRollback:true,replayUpdated:0,unchangedAuxiliaryTables:true,transport:'mock-rest-real-local-d1',remoteLive:false}));
  const afterHash=digest(JSON.stringify(after));
  await handle.close();handle=undefined;
  const replayTrace=localTrace();
  const replay=await phase('local-replay',()=>observedLocalApplication(t,args,replayTrace));
  const replayBatch=assertLocalBatch(replayTrace,true);
  assert.equal(replayBatch.statements,401);assert.equal(replayBatch.status,'PASS');
  assert.deepEqual(writeTrace,[152,152,51],'remote rollback/apply/replay each use one complete wire batch');
  console.log('GEN04_OPERATOR_BATCHES '+JSON.stringify({localRollback:rollbackBatch,localApply:applyBatch,localReplay:replayBatch,remoteWriteStatements:writeTrace}));
  assert.deepEqual(replay,{...result,initialStatus:'alreadyApplied',updated:0,alreadyApplied:true});
  assert.deepEqual(await readFile(backup),bytes);
  handle=await openLocalDatabase(state,{requireExisting:true,migrate:false});
  assert.equal(digest(JSON.stringify(await capture(handle.db))),afterHash);
  console.log('GEN04_LOCAL_WORLD_6400 '+JSON.stringify({total:6400,contracted:4800,retired:400,preserved:400,currentClub:2200,random:3800,withoutCurrentClub:1600,updated:6000,groups:400,lateRollback:true,backupSha256:sha,beforeSha256:beforeHash,afterSha256:afterHash,unchangedAuxiliaryTables:true,unrelatedFieldsUnchanged:true,reopenedState:true,replayUpdated:0,localOnly:true}));
 }finally{await handle?.close();await rm(root,{recursive:true,force:true})}
});

test('GEN-04 remote DEV scope, REST typed parameters, read-only preparation and successful transaction',{timeout:120000},async()=>{
 assert.deepEqual(formationWireQuery('SELECT ? AS n,? AS text',[6401,'6401']),{sql:'SELECT CAST(? AS INTEGER) AS n,? AS text',params:['6401','6401']});
 assert.throws(()=>formationWireQuery('SELECT ?',[1.5]),/invalid_integer/);
 const root=await mkdtemp(join(await realpath(tmpdir()),'fc-formation-remote-'));
 let handle:Awaited<ReturnType<typeof openLocalDatabase>>|undefined;
 try{
  handle=await openLocalDatabase(join(root,'state'));
  const db=handle.db;
  const w=await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>();
  assert.ok(w);
  const id=crypto.randomUUID();
  await db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',2,'remote-fixture','committed',1,2,1)").bind(id,w.generation).run();
  for(let i=1;i<=2;i++)await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)').bind(i,id,w.generation,JSON.stringify({id:i,nationality:'ITA',career_status:'active',nested:{unchanged:true}})).run();
  const trace:number[]=[],read=remoteFixture(db,false,trace);
  await read.verifyTarget();
  await assert.rejects(read.prepare('UPDATE generated_players SET payload_json=payload_json').run(),/read_only/);
  const before=await capture(db);
  const plan=await prepareFormationBackfillPlan(read,()=>0.5,'remote-dev');
  assert.deepEqual(await capture(db),before);
  assert.equal(plan.localOnly,false);assert.equal(plan.total,2);
  assert.throws(()=>validateFormationPlan(plan),/invalid formation plan/);
  const wrong=new FormationRemoteDatabase('a'.repeat(32),'synthetic-token',false,async()=>Response.json({success:true,result:{uuid:'wrong',name:FORMATION_DEV_NAME}}));
  await assert.rejects(wrong.verifyTarget(),/wrong_target/);
  const partial=new FormationRemoteDatabase('a'.repeat(32),'synthetic-token',true,async()=>Response.json({success:true,result:[]}));
  await assert.rejects(partial.prepare('SELECT 1').all(),/invalid_result/);
  const write=remoteFixture(db,true,trace);await write.verifyTarget();
  assert.equal((await applyFormationBackfillPlan(write,plan,'remote-dev')).updated,2);
  const expected={...before,players:before.players.map((row,i)=>({...row,payload_json:plan.records[i].afterPayloadJson}))};
  assert.deepEqual(await capture(db),expected);
  assert.equal((await applyFormationBackfillPlan(write,plan,'remote-dev')).updated,0);
  assert.deepEqual(await capture(db),expected);
  console.log('GEN04_REMOTE_WIRE_CONTRACT '+JSON.stringify({typedInteger:true,scopeIsolation:true,wrongTargetRejected:true,partialResponseRejected:true,readOnly:true,updated:2,replayUpdated:0,remoteLive:false}));
 }finally{await handle?.close();await rm(root,{recursive:true,force:true})}
});


test('GEN-04 indexed canonical contract guard preserves valid states and rejects stale or ambiguous contracts',{timeout:120000},async()=>{
 const root=await mkdtemp(join(await realpath(tmpdir()),'fc-formation-indexed-'));
 let handle:Awaited<ReturnType<typeof openLocalDatabase>>|undefined;
 try{
  handle=await openLocalDatabase(join(root,'state'));
  const db=handle.db;
  const w=await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>();
  assert.ok(w);
  const id=crypto.randomUUID();
  await db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',5,'indexed-guard-fixture','committed',1,2,1)").bind(id,w.generation).run();
  for(let i=1;i<=5;i++)await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)').bind(i,id,w.generation,JSON.stringify({id:i,nationality:'ITA',career_status:i===4?'retired':'active',nested:{unchanged:true}})).run();

  // 1 active contract; 2 no contract; 3 closed history; 4 retired with a
  // signed term (not effective); 5 future term. Only player 1 is effective.
  await db.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,
   annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
   SELECT id,world_generation,'BR-1',1000,CASE WHEN id=5 THEN 1 ELSE 0 END,1,56,50,40,40,80,'contract-draft-v1',50,'indexed-guard:'||id
   FROM generated_players WHERE id IN (1,3,4,5)`).run();
  await db.prepare("UPDATE player_signed_contracts SET closed_tick=0,close_reason='release' WHERE player_id=3").run();
  const before=await capture(db);
  assert.equal(before.contracts.length,4);
  const plan=await prepareFormationBackfillPlan(db,()=>0.5);
  assert.deepEqual(plan.records.map(row=>row.currentClubKey),['BR-1',null,null,null,null]);
  const trace=localTrace(),observed=observedDatabase(db,trace);
  assert.equal(await inspectFormationApplication(observed,plan),'ready');
  const pre=actualGuard(trace,'before'),post=actualGuard(trace,'after');
  const oldPre=oldGuard(pre),oldPost=oldGuard(post);
  type Row=typeof plan.records[number];
  const verdict=async(sql:string,row:Row)=>!!await db.prepare(sql).bind(JSON.stringify([row])).first();
  const compare=async(sql:string,old:string,row:Row,expected:boolean)=>{
   assert.equal(await verdict(sql,row),expected);
   assert.equal(await verdict(old,row),expected);
  };
  for(const row of plan.records){
   await compare(pre,oldPre,row,true);
   await compare(post,oldPost,row,false);
  }
  const active=plan.records[0];
  await compare(pre,oldPre,{...active,currentClubKey:'IT-1'},false);
  await compare(pre,oldPre,{...active,currentClubKey:null},false);
  await compare(pre,oldPre,{...plan.records[1],currentClubKey:'BR-1'},false);
  // Invalid overlapping terms cannot be inserted through the real schema.
  // Read-only CTE shadows the contract table only for this adversarial query,
  // retaining all canonical predicates and running the actual guard in D1.
  const duplicated=(club:string)=>`WITH player_signed_contracts(player_id,club_key,id,world_generation,start_tick,scheduled_end_tick,closed_tick) AS (
   SELECT player_id,club_key,id,world_generation,start_tick,scheduled_end_tick,closed_tick FROM main.player_signed_contracts
   UNION ALL SELECT player_id,${club},id,world_generation,start_tick,scheduled_end_tick,closed_tick
   FROM main.player_signed_contracts WHERE player_id=1
  ) `;
  assert.equal(await verdict(duplicated('club_key')+pre,active),false);
  assert.equal(await verdict(duplicated('club_key')+oldPre,active),true,'old guard accepted duplicate same-club contracts');
  assert.equal(await verdict(duplicated("'IT-1'")+pre,active),false);
  assert.equal(await verdict(duplicated("'IT-1'")+oldPre,active),false);
  await assert.rejects(applyFormationBackfillPlan(observed,{...plan,schema:formationPlanSchema('remote-dev'),localOnly:false}),/invalid formation plan/);
  assert.deepEqual(await capture(db),before);
  // Real write and replay still use the same guarded single batch.
  const applied=await applyFormationBackfillPlan(observed,plan);
  assert.deepEqual(applied,{total:5,updated:5,alreadyApplied:false,unrelatedFieldsUnchanged:true});
  assert.equal(assertLocalBatch(trace,false,1,5).statements,5);
  const expected={...before,players:before.players.map((row,i)=>({...row,payload_json:plan.records[i].afterPayloadJson}))};
  assert.deepEqual(await capture(db),expected);
  for(const row of plan.records){
   await compare(pre,oldPre,row,false);
   await compare(post,oldPost,row,true);
  }
  assert.equal(await verdict(duplicated('club_key')+post,active),false);
  assert.equal(await verdict(duplicated("'IT-1'")+post,active),false);
  const replayTrace=localTrace();
  assert.deepEqual(await applyFormationBackfillPlan(observedDatabase(db,replayTrace),plan),{...applied,updated:0,alreadyApplied:true});
  assert.equal(assertLocalBatch(replayTrace,true,1,5).statements,2);
  assert.deepEqual(await capture(db),expected);
  // Real contract closure invalidates exact-state replay; no mutation from
  // the rejected plan, even when every formation payload is already applied.
  await db.prepare("UPDATE player_signed_contracts SET closed_tick=0,close_reason='release' WHERE player_id=1").run();
  const stale=await capture(db);
  await compare(post,oldPost,active,false);
  await assert.rejects(applyFormationBackfillPlan(db,plan),/stale or partially applied formation plan/);
  assert.deepEqual(await capture(db),stale);
  console.log('GEN04_OPERATOR_GUARD_EQ '+JSON.stringify({validCases:5,wrongClubRejected:true,scopeRejected:true,duplicateSameClubRejected:true,duplicateDifferentClubRejected:true,staleContractRejected:true,beforeAfter:true,oneBatch:true,localOnly:true}));
 }finally{await handle?.close();await rm(root,{recursive:true,force:true})}
});
