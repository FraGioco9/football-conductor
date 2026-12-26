import {afterEach,beforeAll,beforeEach,it,expect,vi} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {handleAdmin} from '../src/http-admin.ts';
import {buildFamilyV42PortraitSnapshotForPlayer} from '../src/player-portrait-family-v42.mjs';
import {buildV43PortraitSnapshotForPlayer} from '../src/player-portrait-v43.mjs';
import {buildV44PortraitSnapshotForPlayer} from '../src/player-portrait-v44.mjs';
import {resolveCatalogueNameOrigins} from '../src/player-portrait-name-origins.mjs';
import {playerPhotoPrompt} from '../src/player-portrait-photo-prompt.mjs';
import {settlePhotoRequests} from '../src/player-portrait-request.ts';
import {keepWaitingPhoto,savedRequests,waitingPhoto,waitingPhotos} from '../src/player-photo-store.ts';
import {PHOTO_KEY,photoService,sha256Of,webp} from './fixtures/photo-service.ts';
import type {Database} from '../src/database.ts';

const db=(env as any).DB as Database,archive=(env as any).PORTRAITS;
const origin='http://app.localhost:2000',actor='photo-request-admin',email='photo-request@example.invalid',token='c'.repeat(64);
const now=Math.floor(Date.now()/1000);
const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin,PORTRAITS:archive,CHEAPESTIMAGEN_API_KEY:PHOTO_KEY};
const world=service;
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
const reserved=async()=>(await profiles())[0].generation_started_at_ms;
const keep=(playerId:number,sha256='a'.repeat(64))=>keepWaitingPhoto(archive,webp(),{playerId,sha256,fingerprint:'f',receivedAt:'2026-12-24T10:00:00.000Z',width:864,height:1152});
const code=async(response:Response)=>[response.status,((await response.json()) as any).error.code];
const minutes=(count:number)=>Date.now()+count*60_000;
beforeAll(async()=>{await applyD1Migrations(db,(env as any).TEST_MIGRATIONS)});
beforeEach(async()=>{
 await clearTestWorld(db);
 for(const {key} of (await archive.list()).objects)await archive.delete(key);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)')
  .bind(actor,email,'test-no-real-login',now-100).run();
 ({csrf}=await seedUnifiedAdminHttp(db,actor,email,now,token));
});
afterEach(()=>vi.unstubAllGlobals());

it.each([42,43,44] as const)('asks once for the exact photo of a version %s player and keeps the player reserved',async version=>{
 const playerId=await player(6445,version),before=(await profiles())[0],service=photoService();
 const response=await req('/photo',{playerId}),text=await response.text();
 expect(response.status,text).toBe(200);
 expect(JSON.parse(text)).toEqual({playerId,state:'sent'});
 expect(service.paid()).toHaveLength(1);
 const [,init]=service.paid()[0]!,headers=init.headers as Record<string,string>,{prompt,...settings}=JSON.parse(String(init.body));
 expect(headers.Authorization).toBe('Bearer '+PHOTO_KEY);
 expect(headers['Idempotency-Key']).toMatch(/^player-6445-\d+$/);
 expect(settings).toEqual({model:'gpt-image-2.6',size:'864x1152',quality:'auto',background:'transparent',output_format:'webp',
  output_compression:100,response_format:'url',n:1,async:true});
 expect(prompt).toBe((await playerPhotoPrompt(JSON.parse(before.snapshot_json))).prompt);
 expect(prompt).toContain('Both hands fully visible, relaxed and anatomically correct.');
 expect(prompt).toContain('small, clearly visible gap of transparent background between each hand (including the thumb and all fingertips) and the side of the shorts');
 expect(prompt).toContain('arms down close to the sides, without spreading them wide');
 expect(prompt).toContain('Keep hair completely off the jersey');
 expect(prompt).toContain('Do not crop the hands, fingers, shorts hems or hair.');
 expect(prompt).toContain('10-25 px transparent top margin');
 expect(prompt).toContain('at least 54 px of transparent clearance on each side');
 expect(prompt).not.toMatch(/smaller margins are acceptable|never less than 44 px|Never exceed 37 px/i);
 expect(prompt).toContain('864 x 1152 pixels with native transparent RGBA background');
 const started=await reserved();
 expect(await profiles()).toEqual([{...before,generation_started_at_ms:started}]);
 expect(await savedRequests(archive)).toMatchObject([{playerId,startedAtMs:started,taskId:'req_0000000001',failed:false}]);
 // A second click pays for nothing.
 expect(await code(await req('/photo',{playerId}))).toEqual([409,'portrait_in_progress']);
 expect(service.paid()).toHaveLength(1);
});

it('saves the finished original untouched, frees the player and asks for nothing else',async()=>{
 const playerId=await player(),before=await profiles(),service=photoService();
 await req('/photo',{playerId});
 expect(await (await req('/photo',{action:'status'})).json()).toEqual({open:1});
 expect(await reserved()).not.toBeNull();
 service.answers.state='succeeded';
 expect(await (await req('/photo',{action:'status'})).json()).toEqual({open:0});
 expect(await waitingPhoto(archive,playerId)).toMatchObject({playerId,width:864,height:1152,sha256:await sha256Of(webp()),
  fingerprint:JSON.parse(before[0].snapshot_json).appearance_fingerprint});
 expect(await profiles()).toEqual(before);
 expect(await savedRequests(archive)).toEqual([]);
 expect(service.paid()).toHaveLength(1);
 // The download carries no key.
 expect(service.mock.calls.find(([link])=>link===service.answers.url)![1].headers).toBeUndefined();
 expect(await code(await req('/photo',{playerId}))).toEqual([409,'portrait_pending_review']);
 expect((await req('/photo',{action:'status',playerId:7})).status).toBe(400);
});

it.each([
 [400,409,'portrait_service_refused'],[401,503,'portrait_service_key_refused'],[402,409,'portrait_service_no_credits'],
 [403,503,'portrait_service_key_refused'],[429,503,'portrait_service_busy']
] as const)('a refusal %i starts nothing and frees the player at once',async(status,expected,reason)=>{
 const playerId=await player(),before=await profiles();
 const service=photoService({start:()=>Response.json({error:{code:'x',message:'private detail'}},{status})});
 expect(await code(await req('/photo',{playerId}))).toEqual([expected,reason]);
 expect(service.paid()).toHaveLength(1);
 expect(await profiles()).toEqual(before);
 expect(await savedRequests(archive)).toEqual([]);
});

it.each([
 ['no answer',()=>Promise.reject(new Error('offline'))],['a gateway error',()=>Response.json({},{status:504})],
 ['an unknown answer',()=>Response.json({id:'other'},{status:202})],['a repeated key',()=>Response.json({},{status:409})]
] as [string,()=>Response|Promise<Response>][])('after %s the player stays reserved until the request can only be over',async(_kind,start)=>{
 const playerId=await player(),service=photoService({start});
 expect(await (await req('/photo',{playerId})).json()).toEqual({playerId,state:'unconfirmed'});
 expect(await code(await req('/photo',{playerId}))).toEqual([409,'portrait_in_progress']);
 expect((await settlePhotoRequests(db,world,{now:minutes(11)})).open).toHaveLength(1);
 expect(service.paid()).toHaveLength(1);
 expect((await settlePhotoRequests(db,world,{now:minutes(13)})).failed).toMatchObject([{playerId}]);
 expect(await reserved()).toBeNull();
 // Only a new click asks again, with its own key.
 service.answers.start=()=>Response.json({id:'req_0000000002'},{status:202});
 expect(await (await req('/photo',{playerId})).json()).toEqual({playerId,state:'sent'});
 expect(await savedRequests(archive)).toMatchObject([{taskId:'req_0000000002',failed:false}]);
 const keys=service.paid().map(([,init])=>(init.headers as any)['Idempotency-Key']);
 expect(new Set(keys).size).toBe(2);
});

it('blocks a concurrent submission',async()=>{
 const playerId=await player();let second:Response|undefined;
 const service=photoService();service.answers.start=async()=>{
  second=await req('/photo',{playerId});
  return Response.json({id:'req_0000000001'},{status:202});
 };
 expect((await req('/photo',{playerId})).status).toBe(200);
 expect(await code(second!)).toEqual([409,'portrait_in_progress']);
 expect(service.paid()).toHaveLength(1);
});

it.each(['failed','forgotten'] as const)('a %s request frees the player, stays visible for a day and is never repeated',async state=>{
 const playerId=await player(),before=await profiles(),service=photoService();
 await req('/photo',{playerId});service.answers.state=state;
 expect(await settlePhotoRequests(db,world)).toMatchObject({open:[],failed:[{playerId}]});
 expect(await profiles()).toEqual(before);
 expect((await settlePhotoRequests(db,world)).failed).toHaveLength(1);
 expect((await settlePhotoRequests(db,world,{now:minutes(25*60)})).failed).toEqual([]);
 expect(await waitingPhotos(archive)).toEqual([]);
 expect(await savedRequests(archive)).toEqual([]);
 expect(service.paid()).toHaveLength(1);
});

it('waits when the state or the file cannot be read, then recovers the same photo',async()=>{
 const playerId=await player(),service=photoService({state:'succeeded',file:()=>Response.json({},{status:503})});
 await req('/photo',{playerId});
 expect((await settlePhotoRequests(db,world)).open).toHaveLength(1);
 // Without a key nothing is asked, and nothing is lost.
 expect((await settlePhotoRequests(db,{...world,CHEAPESTIMAGEN_API_KEY:undefined})).open).toHaveLength(1);
 expect(await reserved()).not.toBeNull();
 service.answers.file=webp();
 // Another click reads the state first: the photo is there, so nothing new is paid.
 expect(await code(await req('/photo',{playerId}))).toEqual([409,'portrait_pending_review']);
 expect(service.paid()).toHaveLength(1);
});

it.each([
 ['another address',{url:'https://example.invalid/0.webp'}],['a file that is not WebP',{file:new Uint8Array(900)}],
 ['an oversized file',{file:()=>new Response(new Uint8Array(4*1024*1024+1))}]
])('never keeps %s',async(_kind,answers)=>{
 const playerId=await player(),service=photoService({state:'succeeded',...answers as object});
 await req('/photo',{playerId});
 expect((await settlePhotoRequests(db,world)).failed).toMatchObject([{playerId}]);
 expect(await waitingPhotos(archive)).toEqual([]);
 expect(await reserved()).toBeNull();
 expect(service.mock.calls.some(([link])=>link.startsWith('https://example.invalid'))).toBe(false);
});

it('refuses invalid, unknown, unconfigured and Production requests before any outbound call',async()=>{
 const service=photoService();
 for(const body of [{},{playerId:'1'},{playerId:0},{playerId:1.5},{playerId:1,extra:true},{playerId:1,replaces:'x'},{playerId:1,replaces:null},[1]])
  expect((await req('/photo',body)).status).toBe(400);
 expect((await req('/photo',{playerId:999999})).status).toBe(404);
 expect(await code(await req('/photo',{playerId:1},{CHEAPESTIMAGEN_API_KEY:undefined}))).toEqual([503,'portrait_request_not_configured']);
 expect(await code(await req('/photo',{playerId:1},{PORTRAITS:undefined}))).toEqual([503,'portrait_archive_not_configured']);
 expect((await req('/photo',{playerId:1},{PLAYER_MODE:'production'})).status).toBeGreaterThanOrEqual(400);
 expect(service).not.toHaveBeenCalled();
});

it('blocks approved and reserved players, and frees a reservation that never became a request',async()=>{
 const playerId=await player(),service=photoService(),set=(changes:string)=>db.prepare('UPDATE player_portrait_profiles SET '+changes).run();
 await set('generation_started_at_ms='+Date.now());
 expect(await code(await req('/photo',{playerId}))).toEqual([409,'portrait_in_progress']);
 await set("generation_started_at_ms=NULL,status='approved',asset_key='assets/players/portraits/7.webp'");
 const before=await profiles();
 expect(await code(await req('/photo',{playerId}))).toEqual([409,'portrait_already_exists']);
 expect(await profiles()).toEqual(before);
 expect(service).not.toHaveBeenCalled();
 await set("status='pending',asset_key=NULL,generation_started_at_ms=123");
 expect((await req('/photo',{playerId})).status).toBe(200);
});

it('never asks for a second photo while one of that player waits for review',async()=>{
 const playerId=await player(),before=await profiles(),service=photoService();
 await keep(8,'b'.repeat(64));await keep(playerId);
 expect(await code(await req('/photo',{playerId}))).toEqual([409,'portrait_pending_review']);
 expect(service.paid()).toHaveLength(0);
 expect(await profiles()).toEqual(before);
 // Another player's waiting photo is no obstacle.
 await archive.delete('private/player-photos/waiting/'+playerId+'.webp');
 expect((await req('/photo',{playerId})).status).toBe(200);
});

it('lets Photo Review replace only the exact waiting photo of that player',async()=>{
 const playerId=await player(),mine='a'.repeat(64),other='b'.repeat(64),service=photoService();
 await keep(playerId,mine);await keep(8,other);
 for(const replaces of [other,'c'.repeat(64)])
  expect(await code(await req('/photo',{playerId,replaces}))).toEqual([404,'portrait_not_found']);
 expect(service.paid()).toHaveLength(0);
 // A refused request keeps the photo that was there.
 service.answers.start=()=>Response.json({},{status:402});
 expect((await req('/photo',{playerId,replaces:mine})).status).toBe(409);
 expect(await waitingPhotos(archive)).toHaveLength(2);
 service.answers.start=()=>Response.json({id:'req_0000000003'},{status:202});
 expect(await (await req('/photo',{playerId,replaces:mine})).json()).toEqual({playerId,state:'sent'});
 expect((await waitingPhotos(archive)).map(photo=>photo.playerId)).toEqual([8]);
});

 it.each([43,44] as const)('rejects a tampered version %s descriptor before reserving or contacting the service',async version=>{
  const playerId=await player(6445,version);
  const row=(await profiles())[0],snapshot=JSON.parse(row.snapshot_json);
  snapshot.appearance_traits.face='forged face';
  await db.prepare('UPDATE player_portrait_profiles SET snapshot_json=? WHERE player_id=?').bind(JSON.stringify(snapshot),playerId).run();
  const before=await profiles(),service=photoService();
  expect(await code(await req('/photo',{playerId}))).toEqual([409,'portrait_unsupported']);
  expect(service).not.toHaveBeenCalled();
  expect(await profiles()).toEqual(before);
 });

 it('never inherits a real CHEAPESTIMAGEN_API_KEY or reaches CheapestImagen when fetch is unmocked',async()=>{
  expect((env as any).CHEAPESTIMAGEN_API_KEY).toBe('');
  const blocked=await fetch('https://api.cheapestimagen.com/v1/images/generations',{method:'POST'});
  expect(blocked.status).toBe(503);
  expect(blocked.headers.get('x-fc-test-blocked')).toBe('cheapestimagen');
 });
