/** GEN-04 full population rehearsal: disposable local Miniflare state only.
 * Direct synthetic fixture inserts, not an official opening-world generation/reset.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {openLocalDatabase} from '../tools/operator-local.mts';
import {runLocalFormationPreparation} from '../tools/prepare-formation-backfill-local.mts';
import {runLocalFormationApplication} from '../tools/apply-formation-backfill-local.mts';
import {validateFormationPlan,applyFormationBackfillPlan,REMOTE_FORMATION_CHUNK} from '../tools/formation-backfill-apply.mts';
import {formationPlanSchema,prepareFormationBackfillPlan} from '../tools/formation-backfill-plan.mts';
import {FormationRemoteDatabase,FORMATION_DEV_ID,FORMATION_DEV_NAME,formationWireQuery} from '../tools/formation-backfill-remote-db.mts';
import {isFormationClubId} from '../src/player-formation-club.mjs';
import type {Database} from '../src/database.ts';

// The REST wire adapter is driven against real disposable Miniflare SQL.
// No network or credentials; only the transport envelope is simulated.
function remoteFixture(db:Database,writes:boolean,trace:number[]){
 const request:typeof fetch=async (input,init)=>{
  const url=String(input);assert.ok(url.includes('/d1/database/'+FORMATION_DEV_ID));
  assert.equal(init?.redirect,'error');
  if(init?.method==='GET')return Response.json({success:true,result:{uuid:FORMATION_DEV_ID,name:FORMATION_DEV_NAME}});
  const batch=JSON.parse(String(init?.body)).batch as {sql:string;params:string[]}[];
  trace.push(batch.length);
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
test('GEN-04 full 6400-player transaction, durable backup, late rollback and replay across local restart',{timeout:300000},async()=>{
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
  const prep=await runLocalFormationPreparation(['--persist-to',state,'--out',planPath,'--confirm-worker-stopped']);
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
  await assert.rejects(runLocalFormationApplication(args),/formation_world_late_rollback/);
  assert.deepEqual(await readFile(backup),bytes);
  handle=await openLocalDatabase(state,{requireExisting:true,migrate:false});
  assert.equal(digest(JSON.stringify(await capture(handle.db))),beforeHash);
  const remotePlan={...plan,schema:formationPlanSchema('remote-dev'),localOnly:false};
  assert.throws(()=>validateFormationPlan(remotePlan),/invalid formation plan/);
  const trace:number[]=[],remote=remoteFixture(handle.db,true,trace);
  await remote.verifyTarget();
  await assert.rejects(applyFormationBackfillPlan(remote,remotePlan,'remote-dev'),/formation_remote_request_failed/);
  assert.ok(trace.includes(3*Math.ceil(6400/REMOTE_FORMATION_CHUNK)+2),'one complete remote atomic request expected');
  assert.equal(digest(JSON.stringify(await capture(handle.db))),beforeHash);
  await handle.db.prepare('DROP TRIGGER formation_world_fixture_abort').run();
  await handle.close();handle=undefined;
  const result=await runLocalFormationApplication(args);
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
  const remoteWrite=remoteFixture(handle.db,true,trace);await remoteWrite.verifyTarget();
  const remoteResult=await applyFormationBackfillPlan(remoteWrite,remotePlan,'remote-dev');
  assert.deepEqual(remoteResult,{total:6400,updated:6000,alreadyApplied:false,unrelatedFieldsUnchanged:true});
  assert.deepEqual(await capture(handle.db),expected);
  const remoteReplay=await applyFormationBackfillPlan(remoteWrite,remotePlan,'remote-dev');
  assert.deepEqual(remoteReplay,{total:6400,updated:0,alreadyApplied:true,unrelatedFieldsUnchanged:true});
  assert.deepEqual(await capture(handle.db),expected);
  console.log('GEN04_REMOTE_WIRE_WORLD_6400 '+JSON.stringify({total:6400,oneBatch:trace.includes(3*Math.ceil(6400/REMOTE_FORMATION_CHUNK)+2),groups:Math.ceil(6400/REMOTE_FORMATION_CHUNK),updated:6000,lateRollback:true,replayUpdated:0,unchangedAuxiliaryTables:true,transport:'mock-rest-real-local-d1',remoteLive:false}));
  const afterHash=digest(JSON.stringify(after));
  await handle.close();handle=undefined;
  const replay=await runLocalFormationApplication(args);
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
