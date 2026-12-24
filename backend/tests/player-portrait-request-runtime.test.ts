import {afterEach,beforeAll,beforeEach,it,expect,vi} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {handleAdmin} from '../src/http-admin.ts';
import {buildFamilyV42PortraitSnapshotForPlayer} from '../src/player-portrait-family-v42.mjs';
import {buildV43PortraitSnapshotForPlayer,renderV43PortraitPromptFromSnapshot} from '../src/player-portrait-v43.mjs';
import {buildV44PortraitSnapshotForPlayer,renderV44PortraitPromptFromSnapshot} from '../src/player-portrait-v44.mjs';
import {resolveCatalogueNameOrigins} from '../src/player-portrait-name-origins.mjs';
import type {Database} from '../src/database.ts';

const db=(env as any).DB as Database;
const origin='http://app.localhost:2000',actor='photo-request-admin',email='photo-request@example.invalid',token='c'.repeat(64);
const key='synthetic-photo-key',now=Math.floor(Date.now()/1000);
const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin,PORTRAIT_REQUEST_KEY:key};
let csrf='';
async function req(path:string,payload:unknown,overrides:Record<string,unknown>={}){
 return handleAdmin(new Request(origin+'/api/admin/players'+path,{method:'POST',
  headers:{Cookie:'fc_player_local='+token,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(payload)}),{...service,...overrides});
}
async function player(id=7,version:42|43|44=42):Promise<number>{
 const {generation}=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:number}>())!;
 const account=(await db.prepare('SELECT id FROM player_accounts').first<{id:string}>())!.id;
 const batch='00000000-0000-4000-8000-000000000076';
 const source={id,age:18,initial_age:18,retirement_age:39,first_name:'Marco',last_name:'Rossi',name:'Marco Rossi',career_status:'active',
  nationality:'ITA',secondary_nationality:null,height_cm:183,preferred_foot:'right',primary_position:'ST',secondary_positions:[],
  birthplace:{country:'ITA'},attributes:{strength:75,speed:64,agility:71,stamina:80}};
 const input={...source,name_origins:resolveCatalogueNameOrigins(source)} as any;
 const snapshot=version===44?await buildV44PortraitSnapshotForPlayer(input):version===43?await buildV43PortraitSnapshotForPlayer(input):await buildFamilyV42PortraitSnapshotForPlayer(input,2);
 await db.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,0,?,'{}','[]',1,'s','committed',1,2,1)`).bind(batch,generation,account).run();
 await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)')
  .bind(id,batch,generation,JSON.stringify(source)).run();
 await db.prepare(`INSERT INTO player_portrait_profiles(player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at)
  VALUES(?,?,?,?,'pending',NULL,1)`).bind(id,snapshot.schema_version,snapshot.prompt_version,JSON.stringify(snapshot)).run();
 return id;
}
const profiles=async()=>(await db.prepare('SELECT * FROM player_portrait_profiles').all<any>()).results;
const waitingPhoto=(player_id:number,sha256='a'.repeat(64))=>({player_id,sha256,bytes:900,width:1086,height:1448,appearance_fingerprint:'f',received_at:'2026-12-24T10:00:00.000Z'});
/** The queue answers its status and the request separately; only `sent` calls ask for a photo. */
function queue(status:number,body:unknown,photos:unknown[]=[]){
 const mock=vi.fn(async(url:string,_init:RequestInit)=>url.endsWith('/status')
  ?Response.json({waiting:false,listening:true,photos}):Response.json(body,{status}));
 vi.stubGlobal('fetch',mock);
 return Object.assign(mock,{sent:()=>mock.mock.calls.filter(([url])=>url.endsWith('/request'))});
}
beforeAll(async()=>{await applyD1Migrations(db,(env as any).TEST_MIGRATIONS)});
beforeEach(async()=>{
 await clearTestWorld(db);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)')
  .bind(actor,email,'test-no-real-login',now-100).run();
 ({csrf}=await seedUnifiedAdminHttp(db,actor,email,now,token));
});
afterEach(()=>vi.unstubAllGlobals());

it('sends the stored appearance once and releases the handoff lock',async()=>{
 const playerId=await player(),before=await profiles();
 const fetched=queue(202,{delivered:true});
 const response=await req('/photo',{playerId});
 expect(response.status).toBe(200);
 const text=await response.text();
 expect(JSON.parse(text)).toEqual({playerId,state:'sent'});
 expect(text).not.toContain(key);
 expect(fetched.sent()).toHaveLength(1);
 const [url,init]=fetched.sent()[0]!;
 expect(url).toMatch(/^https:\/\//);
 expect((init.headers as any).Authorization).toBe('Bearer '+key);
 const sent=JSON.parse(String(init.body));
 expect(Object.keys(sent).sort()).toEqual(['appearance_fingerprint','image_prompt','player_id']);
 expect(sent.player_id).toBe(playerId);
 expect(sent.appearance_fingerprint).toBe(JSON.parse(before[0].snapshot_json).appearance_fingerprint);
 expect(sent.image_prompt).toMatch(/exactly 3:4/);
 expect(sent.image_prompt.length).toBeLessThanOrEqual(12000);
 expect(await profiles()).toEqual(before);
});

it('reports every queue outcome without retrying',async()=>{
 const playerId=await player();
 for(const [status,body,expected,result] of [
  [200,{delivered:false},200,{playerId,state:'not_listening'}],
  [409,{error:'photo_in_progress'},409,{error:{code:'portrait_in_progress'}}],
  [401,{error:'unauthorized'},503,{error:{code:'portrait_request_unavailable'}}],
  [302,{},503,{error:{code:'portrait_request_unavailable'}}]
 ] as const){
  const fetched=queue(status,body),response=await req('/photo',{playerId});
  expect(response.status).toBe(expected);
  expect(await response.json()).toMatchObject(result);
  expect(fetched.sent()).toHaveLength(1);
 }
});

it('refuses invalid, unknown, unconfigured and Production requests before any outbound call',async()=>{
 const fetched=queue(202,{delivered:true});
 for(const body of [{},{playerId:'1'},{playerId:0},{playerId:1.5},{playerId:1,extra:true},{playerId:1,replaces:'x'},{playerId:1,replaces:null},[1]])
  expect((await req('/photo',body)).status).toBe(400);
 expect((await req('/photo',{playerId:999999})).status).toBe(404);
 const missing=await req('/photo',{playerId:1},{PORTRAIT_REQUEST_KEY:undefined});
 expect(missing.status).toBe(503);
 expect(await missing.json()).toMatchObject({error:{code:'portrait_request_not_configured'}});
 expect((await req('/photo',{playerId:1},{PLAYER_MODE:'production'})).status).toBeGreaterThanOrEqual(400);
 expect(fetched).not.toHaveBeenCalled();
});

it.each([
 ['approved',7,'portrait_already_exists'],
 ['busy',7,'portrait_in_progress']
] as const)('blocks %s before contacting the queue',async(kind,id,code)=>{
 const playerId=await player(id);
 if(kind==='approved')await db.prepare("UPDATE player_portrait_profiles SET status='approved',asset_key='assets/players/portraits/7.webp' WHERE player_id=7").run();
 if(kind==='busy')await db.prepare('UPDATE player_portrait_profiles SET generation_started_at_ms=123 WHERE player_id=7').run();
 const before=await profiles(),fetched=queue(202,{delivered:true});
 const response=await req('/photo',{playerId});
 expect(response.status).toBe(409);
 expect(await response.json()).toMatchObject({error:{code}});
 expect(fetched).not.toHaveBeenCalled();
 expect(await profiles()).toEqual(before);
});

it('blocks a concurrent submission and releases the reservation on network failure',async()=>{
 const playerId=await player(),before=await profiles();
 let second:Response|undefined;
 const fetchMock=vi.fn().mockRejectedValue(new Error('offline')).mockImplementationOnce(async()=>{
  second=await req('/photo',{playerId});
  throw new Error('offline');
 });
 vi.stubGlobal('fetch',fetchMock);
 expect((await req('/photo',{playerId})).status).toBe(503);
 expect(second?.status).toBe(409);
 expect(await second?.json()).toMatchObject({error:{code:'portrait_in_progress'}});
 expect(fetchMock).toHaveBeenCalledTimes(1);
 expect(await profiles()).toEqual(before);
});

it('never asks for a second photo while one of that player waits for review',async()=>{
 const playerId=await player(),before=await profiles();
 const fetched=queue(202,{delivered:true},[waitingPhoto(8,'b'.repeat(64)),waitingPhoto(playerId)]);
 const refused=await req('/photo',{playerId});
 expect(refused.status).toBe(409);
 expect(await refused.json()).toMatchObject({error:{code:'portrait_pending_review'}});
 expect(fetched.sent()).toHaveLength(0);
 expect(await profiles()).toEqual(before);
 // Another player's waiting photo is no obstacle.
 const free=queue(202,{delivered:true},[waitingPhoto(8)]);
 expect((await req('/photo',{playerId})).status).toBe(200);
 expect(free.sent()).toHaveLength(1);
});

it('lets Photo Review replace only the exact waiting photo of that player',async()=>{
 const playerId=await player(),mine='a'.repeat(64),other='b'.repeat(64);
 const fetched=queue(202,{delivered:true},[waitingPhoto(playerId,mine),waitingPhoto(8,other)]);
 for(const replaces of [other,'c'.repeat(64)]){
  const response=await req('/photo',{playerId,replaces});
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({error:{code:'portrait_not_found'}});
 }
 expect(fetched.sent()).toHaveLength(0);
 expect(await (await req('/photo',{playerId,replaces:mine})).json()).toEqual({playerId,state:'sent'});
 expect(fetched.sent()).toHaveLength(1);
 expect(Object.keys(JSON.parse(String(fetched.sent()[0]![1].body))).sort()).toEqual(['appearance_fingerprint','image_prompt','player_id']);
});

it.each([['refused',()=>Response.json({},{status:401})],['malformed',()=>Response.json({photos:[{player_id:'7'}]})]] as const)(
 'asks for nothing when the waiting photos are %s',async(_kind,answer)=>{
 const playerId=await player(),before=await profiles(),mock=vi.fn(async()=>answer());
 vi.stubGlobal('fetch',mock);
 const response=await req('/photo',{playerId});
 expect(response.status).toBe(503);
 expect(await response.json()).toMatchObject({error:{code:'portrait_request_unavailable'}});
 expect(mock).toHaveBeenCalledTimes(1);
 expect(await profiles()).toEqual(before);
});

// Actual isolated Worker/D1 path, with a stubbed external queue, never a photo call.
it.each([[43,renderV43PortraitPromptFromSnapshot],[44,renderV44PortraitPromptFromSnapshot]] as const)(
 'sends canonical version %s without rewriting its immutable profile',async(version,render)=>{
 const playerId=await player(6445,version),before=await profiles();
 const snapshot=JSON.parse(before[0].snapshot_json),fetched=queue(202,{delivered:true});
 const response=await req('/photo',{playerId});
 expect(response.status).toBe(200);
 expect(fetched.sent()).toHaveLength(1);
 const payload=JSON.parse(String(fetched.sent()[0]![1].body));
 expect(payload.player_id).toBe(playerId);
 expect(payload.appearance_fingerprint).toBe(snapshot.appearance_fingerprint);
 expect(payload.image_prompt).toContain(await render(snapshot));
 expect(await profiles()).toEqual(before);
});
it.each([43,44] as const)('rejects a tampered version %s descriptor before reserving or contacting the queue',async version=>{
 const playerId=await player(6445,version);
 const row=(await profiles())[0],snapshot=JSON.parse(row.snapshot_json);
 snapshot.appearance_traits.face='forged face';
 await db.prepare('UPDATE player_portrait_profiles SET snapshot_json=? WHERE player_id=?').bind(JSON.stringify(snapshot),playerId).run();
 const before=await profiles(),fetched=queue(202,{delivered:true});
 const response=await req('/photo',{playerId});
 expect(response.status).toBe(409);
 expect(await response.json()).toMatchObject({error:{code:'portrait_unsupported'}});
 expect(fetched).not.toHaveBeenCalled();
 expect(await profiles()).toEqual(before);
});
it('applies the same approved and in-progress fences to V4.3',async()=>{
 const playerId=await player(6445,43),fetched=queue(202,{delivered:true});
 await db.prepare('UPDATE player_portrait_profiles SET generation_started_at_ms=123 WHERE player_id=?').bind(playerId).run();
 expect((await req('/photo',{playerId})).status).toBe(409);
 await db.prepare("UPDATE player_portrait_profiles SET generation_started_at_ms=NULL,status='approved',asset_key=? WHERE player_id=?").bind('assets/players/portraits/6445.webp',playerId).run();
 expect(await (await req('/photo',{playerId})).json()).toMatchObject({error:{code:'portrait_already_exists'}});
 expect(fetched).not.toHaveBeenCalled();
});

it('checks the generation slot without submitting a job or returning preview data',async()=>{
 const mock=vi.fn(async()=>Response.json({waiting:true,photos:[],listening:true}));
 vi.stubGlobal('fetch',mock);
 expect(await (await req('/photo',{action:'status'})).json()).toEqual({waiting:true});
 expect((await req('/photo',{action:'status',playerId:7})).status).toBe(400);
 expect(mock).toHaveBeenCalledTimes(1);
 expect(mock).toHaveBeenCalledWith(expect.stringMatching(/\/status$/),expect.anything());
});
