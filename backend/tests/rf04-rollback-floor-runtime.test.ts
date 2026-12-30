import {beforeAll,beforeEach,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedOperator} from './fixtures/unified-operator.ts';
import {previewPlayerGeneration} from '../src/players-generation-command.ts';
import {handleAdmin} from '../src/http-admin.ts';
import worker from '../src/index.ts';
import hosted from '../src/preview.ts';
import type {Database} from '../src/database.ts';
const db=(env as any).DB as Database;
const origin='http://app.localhost:2000',token='d'.repeat(64),now=Math.floor(Date.now()/1000);
const prefix='/api/admin/players';
const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
let actor:Awaited<ReturnType<typeof seedUnifiedOperator>>;
beforeAll(async()=>{await applyD1Migrations(db,(env as any).TEST_MIGRATIONS)});
beforeEach(async()=>{await clearTestWorld(db);actor=await seedUnifiedOperator(db,'rf04-operator','rf04@example.invalid',now,token)});
const version='X-FC-Player-Replay-Version';
function req(path:string,value:string|null='1',body='{}',overrides:Record<string,string>={},method='POST'){
 const headers=new Headers({Cookie:actor.cookie,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':actor.csrf,...overrides});
 if(value!==null)headers.set(version,value);
 return new Request(origin+prefix+path,{method,headers,body:method==='POST'?body:undefined});
}
async function error(response:Response,status:number,code:string){
 expect(response.status).toBe(status);
 expect(await response.json()).toEqual({error:{code}});
 expect(response.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
 expect(response.headers.get('Location')).toBeNull();
 expect(response.headers.get('Retry-After')).toBeNull();
}
const rows=async(table:string)=>(await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results;
const snapshot=async()=>Promise.all(['player_generation_drafts','generated_players','player_portrait_profiles','world_state'].map(rows));
// HTTP requests advance last_seen_at; direct fixture calls must use the current clock
// rather than the module-load timestamp (the atomic session guard rejects future last_seen_at).
const seed=async(value='rf04-exact-seed')=>previewPlayerGeneration(db,actor.session,{options:{count:1,seed:value}},Math.floor(Date.now()/1000));
const read=async(id:string,value:string|null='1')=>handleAdmin(req('/draft',value,JSON.stringify({draftId:id})),service);
it('version and authorization checks precede preview validation and rejected requests leave domain state untouched',async()=>{
 const expired=await seed('expired-fixture');await db.prepare('UPDATE player_generation_drafts SET created_at=created_at-7200,expires_at=expires_at-7200 WHERE id=?').bind(expired.draftId).run();
 const before=await snapshot(),sql:string[]=[];let batches=0;
 const tracked:Database={prepare(q){sql.push(q);return db.prepare(q)},batch(s){batches++;return db.batch(s)}};
 const svc={...service,DB:tracked};
 for(const path of ['/preview','/draft']){
  for(const value of [null,'','01','1.0','+1','0','2','text','1, 1','1, 2']){
   const request=req(path,value,'not-json');
   await error(await handleAdmin(request,svc),409,'players_replay_upgrade_required');
   expect(request.bodyUsed).toBe(false);
  }
  const duplicate=req(path,'1');duplicate.headers.append(version,'1');
  await error(await handleAdmin(duplicate,svc),409,'players_replay_upgrade_required');expect(duplicate.bodyUsed).toBe(false);
  for(const value of [null,'1']){
   expect((await handleAdmin(req(path,value,'{}',{Cookie:''}),svc)).status).toBe(401);
   expect((await handleAdmin(req(path,value,'{}',{'X-CSRF-Token':''}),svc)).status).toBe(403);
   expect((await handleAdmin(req(path,value,'{}',{Origin:'https://invalid.example'}),svc)).status).toBe(403);
   expect((await handleAdmin(req(path,value),{...svc,PLAYER_ORIGIN:'https://invalid.example'})).status).toBe(503);
   expect((await handleAdmin(req(path,value,'{}',{},'GET'),svc)).status).toBe(405);
  }
 }
 await error(await handleAdmin(req('/preview','1','{}'),svc),422,'invalid_players_generation');
 await error(await handleAdmin(req('/preview','1','not-json'),svc),400,'invalid_json');
 for(const value of [null,'1']){
  await error(await handleAdmin(req('/preview?unexpected=1',value,'bad'),svc),422,'invalid_admin_query');
  await error(await handleAdmin(req('/draft?unexpected=1',value,'bad'),svc),422,'invalid_players_generation');
 }
 expect((await handleAdmin(req('/draft','1','{}'),svc)).status).toBe(422);
 expect((await handleAdmin(req('/draft','1',JSON.stringify({draftId:expired.draftId,_fcReplay:{}})),svc)).status).toBe(422);
 expect(sql.filter(q=>/\b(player_generation_drafts|generated_players|player_portrait_profiles|world_state)\b/i.test(q))).toEqual([]);
 expect(batches).toBe(0);
 // Session last_seen_at is the original authenticated request side effect, not a domain write.
 expect(await snapshot()).toEqual(before);
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(actor.playerId).run();
 for(const path of ['/preview','/draft'])for(const value of [null,'1'])expect((await handleAdmin(req(path,value),svc)).status).toBe(403);
 console.log('RF04_SERVER_VERSION_GATE PASS');
},30000);
it('R1 reads mixed storage without writes and preserves exact commit and public projection',async()=>{
 const p=await seed('  auto  ');
 const original=await db.prepare('SELECT * FROM player_generation_drafts WHERE id=?').bind(p.draftId).first<any>();
 const base={count:1,seed:p.summary.seed,birthplaceEnabled:true};
 const cases:Array<[unknown,unknown]>=[
  [base,{version:1,seedMode:'undetermined',replayOptions:{count:1},seedCandidate:p.summary.seed}],
  [{count:1},{version:1,seedMode:'automatic',replayOptions:{count:1}}],
  [{...base,_fcReplay:{version:1,seedMode:'automatic'}},{version:1,seedMode:'automatic',replayOptions:{count:1}}],
  [{...base,_fcReplay:{version:1,seedMode:'manual'}},{version:1,seedMode:'manual',replayOptions:{count:1,seed:p.summary.seed}}],
  [{...base,_fcReplay:{version:2,seedMode:'manual'}},{version:1,status:'blocked',reason:'unsupported_storage_version'}],
  [{mode:'opening-world-internal',runKey:'fixture',index:0},{version:1,status:'blocked',reason:'invalid_replay_options'}],
 ];
 for(const [options,replay] of cases){
  await db.prepare('UPDATE player_generation_drafts SET options_json=? WHERE id=?').bind(JSON.stringify(options),p.draftId).run();
  const before=await snapshot(),response=await read(p.draftId);
  expect(response.status).toBe(200);const data=await response.json() as any;
  expect(data.replay).toEqual(replay);expect(data.summary.seed).toBe(p.summary.seed);
  expect(data.ccDenomination).toBe('cc-denomination-v2');expect(data.options).not.toHaveProperty('_fcReplay');
  expect(await snapshot()).toEqual(before);
 }
 const v1={...base,_fcReplay:{version:1,seedMode:'manual'}};
 await db.prepare('UPDATE player_generation_drafts SET options_json=? WHERE id=?').bind(JSON.stringify(v1),p.draftId).run();
 const approval=JSON.stringify({draftId:p.draftId,confirmation:'GENERATE PLAYERS'});
 const commit=await handleAdmin(req('/commit',null,approval),service);
 expect(commit.status).toBe(200);expect(await commit.json()).toMatchObject({batchId:p.draftId,count:1,alreadyCommitted:false});
 const committed=await snapshot();
 for(const v of ['1','01',null]){
  const repeat=await handleAdmin(req('/commit',v,approval),service);
  expect(repeat.status).toBe(200);expect(await repeat.json()).toMatchObject({batchId:p.draftId,count:1,alreadyCommitted:true});
  expect(await snapshot()).toEqual(committed);
 }
 const persisted=await db.prepare('SELECT * FROM player_generation_drafts WHERE id=?').bind(p.draftId).first<any>();
 expect(persisted.options_json).toBe(JSON.stringify(v1));expect(persisted.candidates_json).toBe(original.candidates_json);expect(persisted.seed).toBe(original.seed);
 const reread=await read(p.draftId);expect(reread.status).toBe(200);expect(await reread.json()).toMatchObject({status:'committed',replay:{version:1,seedMode:'manual',replayOptions:{count:1,seed:p.summary.seed}}});
 const publicResponse=await worker.fetch(new Request(origin+'/api/players'),service);
 expect(publicResponse.status).toBe(200);const listing=await publicResponse.json() as any;expect(listing.count).toBe(1);
 for(const key of ['_fcReplay','replay','seedCandidate','seedMode','seed','replayOptions'])expect(listing.players[0]).not.toHaveProperty(key);
 const pending=await seed('rf04-expire');await db.prepare('UPDATE player_generation_drafts SET created_at=created_at-7200,expires_at=expires_at-7200 WHERE id=?').bind(pending.draftId).run();
 expect((await read(pending.draftId)).status).toBe(409);
 expect((await handleAdmin(req('/commit','invalid',JSON.stringify({draftId:pending.draftId,confirmation:'GENERATE PLAYERS'})),service)).status).toBe(409);
 console.log('RF04_R1_MIXED_STORAGE PASS');console.log('RF04_COMMIT_INVARIANCE PASS');
},30000);
it('R1 keeps owner, stale world, pending V0/V1 and commit header boundaries',async()=>{
 const p=await seed('rf04-owner-v0'),other=await seedUnifiedOperator(db,'rf04-other','rf04-other@example.invalid',now,'e'.repeat(64));
 const approval=(id:string)=>JSON.stringify({draftId:id,confirmation:'GENERATE PLAYERS'});
 const otherHeaders={Cookie:other.cookie,'X-CSRF-Token':other.csrf};
 const before=await snapshot();
 await error(await handleAdmin(req('/draft','1',JSON.stringify({draftId:p.draftId}),otherHeaders),service),404,'players_preview_not_found');
 await error(await handleAdmin(req('/commit','invalid',approval(p.draftId),otherHeaders),service),404,'players_preview_not_found');
 expect(await snapshot()).toEqual(before);
 // An old valid pending row is still approved even if its client supplies an invalid replay header.
 const v0=await handleAdmin(req('/commit','01',approval(p.draftId)),service);
 expect(v0.status).toBe(200);expect(await v0.json()).toMatchObject({batchId:p.draftId,count:1,alreadyCommitted:false});
 const p2=await seed('rf04-v1-auto');
 const stored={count:1,seed:p2.summary.seed,birthplaceEnabled:true,_fcReplay:{version:1,seedMode:'automatic'}};
 await db.prepare('UPDATE player_generation_drafts SET options_json=? WHERE id=?').bind(JSON.stringify(stored),p2.draftId).run();
 const v1=await handleAdmin(req('/commit','1',approval(p2.draftId)),service);
 expect(v1.status).toBe(200);expect(await v1.json()).toMatchObject({batchId:p2.draftId,count:1,alreadyCommitted:false});
 expect((await db.prepare('SELECT options_json FROM player_generation_drafts WHERE id=?').bind(p2.draftId).first())?.options_json).toBe(JSON.stringify(stored));
 const stale=await seed('rf04-stale');
 // Change the draft's world identity, not the real world or another committed batch.
 await db.prepare('UPDATE player_generation_drafts SET world_generation=? WHERE id=?').bind(crypto.randomUUID(),stale.draftId).run();
 const unchanged=await snapshot();
 await error(await read(stale.draftId),409,'stale_players_preview');
 await error(await handleAdmin(req('/commit',null,approval(stale.draftId)),service),409,'stale_players_preview');
 expect(await snapshot()).toEqual(unchanged);
 console.log('RF04_OWNER_STALE_COMMIT PASS');
},30000);
it('hosted app allows authorized preview creation with the replay header and the public host returns 404',async()=>{
 const pool=await db.prepare('SELECT pool FROM account_environment_pool WHERE id=1').first<{pool:string}>();
 if(!pool)await db.prepare("INSERT INTO account_environment_pool VALUES(1,'dev-preview',1)").run();
 else expect(pool.pool).toBe('dev-preview');
 const app='https://app.preview.footballconductor.com',site='https://preview.footballconductor.com';
 let assets=0;
 const config={DB:db,PLAYER_MODE:'preview',PLAYER_ORIGIN:app,PLAYER_TRUSTED_SOURCE:'cloudflare',ASSETS:{fetch:async()=>{assets++;throw Error('unexpected asset call')}}};
 for(const value of [null,'1']){
  const headers=new Headers({Origin:app,Cookie:'__Host-fc_player='+token,'X-CSRF-Token':actor.csrf,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1','X-FC-Expected-Pool':'dev-preview'});
  if(value!==null)headers.set(version,value);
  const body=JSON.stringify({options:{count:1,seed:'hosted-rf04',age:25}});
  const request=new Request(app+prefix+'/preview',{method:'POST',headers,body});
  const response=await hosted.fetch(request,config);
  if(value===null){
   await error(response,409,'players_replay_upgrade_required');
   expect(request.bodyUsed).toBe(false);
  }else{
   expect(response.status).toBe(200);
   expect(response.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
   expect(await response.json()).toMatchObject({
    summary:{count:1,seed:'hosted-rf04'},candidates:[{age:25}],
    replay:{version:1,seedMode:'manual'}
   });
  }
  expect((await hosted.fetch(new Request(site+prefix+'/preview',{method:'POST',headers,body}),config)).status).toBe(404);
 }
 expect(await rows('player_generation_drafts')).toHaveLength(1);
 expect(await rows('generated_players')).toHaveLength(0);
 expect(assets).toBe(0);
 console.log('RF04_TRANSPORT_SECURITY PASS');
},30000);
