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
import {validateFormationPlan} from '../tools/formation-backfill-apply.mts';
import {isFormationClubId} from '../src/player-formation-club.mjs';
import type {Database} from '../src/database.ts';

const digest=(bytes:string|Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
type PlayerRow={id:number;batch_id:string;world_generation:string;entry_season:number;created_at:number;payload_json:string};
async function rows<T extends {id:number}>(db:Database,sql:string){
 const output:T[]=[];let cursor=0;
 for(;;){
  const next=(await db.prepare(sql+' WHERE id>? ORDER BY id LIMIT 100').bind(cursor).all<T>()).results;
  output.push(...next);if(next.length<100)return output;cursor=next.at(-1)!.id;
 }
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
  await handle.db.prepare('DROP TRIGGER formation_world_fixture_abort').run();
  await handle.close();handle=undefined;
  const result=await runLocalFormationApplication(args);
  assert.deepEqual(result,{localOnly:true,planSha256:sha,backupSha256:sha,initialStatus:'ready',total:6400,updated:6000,alreadyApplied:false,unrelatedFieldsUnchanged:true});
  handle=await openLocalDatabase(state,{requireExisting:true,migrate:false});
  const after=await capture(handle.db);
  const expected={...before,players:before.players.map((row,i)=>({...row,payload_json:plan.records[i].afterPayloadJson}))};
  assert.deepEqual(after,expected);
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
