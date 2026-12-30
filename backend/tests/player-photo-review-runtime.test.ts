import {afterEach,beforeAll,beforeEach,it,expect,vi} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import app from '../src/index.ts';
import {REVIEW_PHOTO_MAX_BYTES} from '../src/player-photo-service.ts';
import {keepWaitingPhoto,saveRequest} from '../src/player-photo-store.ts';
import {PHOTO_KEY,photoService,sha256Of,webp} from './fixtures/photo-service.ts';
import {protectedResponseLimit} from '../src/api-response-bounds.mjs';
import {buildV44PortraitSnapshotForPlayer} from '../src/player-portrait-v44.mjs';
import {resolveCatalogueNameOrigins} from '../src/player-portrait-name-origins.mjs';
import type {Database} from '../src/database.ts';

const db=(env as any).DB as Database;
const origin='http://app.localhost:2000',actor='photo-review-admin',email='photo-review@example.invalid',token='d'.repeat(64);
const archive=(env as any).PORTRAITS,now=Math.floor(Date.now()/1000),file=webp({mark:5});
const service={...(env as any),PLAYER_MODE:'local',PLAYER_ORIGIN:origin,CHEAPESTIMAGEN_API_KEY:PHOTO_KEY};
let sha256='',csrf='';
const review=(overrides:Record<string,unknown>={},query='',method='GET',cookie='fc_player_local='+token)=>
 app.fetch(new Request(origin+'/api/dev/player-photo'+query,{method,headers:{...(cookie?{Cookie:cookie}:{}),Origin:origin}}),{...service,...overrides} as any);
async function player(id=7){
 const {generation}=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:number}>())!;
 const account=(await db.prepare('SELECT id FROM player_accounts').first<{id:string}>())!.id,batch='00000000-0000-4000-8000-000000000077';
 const source={id,age:18,initial_age:18,retirement_age:39,first_name:'Marco',last_name:'Rossi',name:'Marco Rossi',career_status:'active',
  nationality:'ITA',secondary_nationality:null,height_cm:183,preferred_foot:'right',primary_position:'ST',secondary_positions:[],
  birthplace:{country:'ITA'},attributes:{strength:75,speed:64,agility:71,stamina:80}};
 const snapshot=await buildV44PortraitSnapshotForPlayer({...source,name_origins:resolveCatalogueNameOrigins(source)} as any);
 await db.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,0,?,'{}','[]',1,'s','committed',1,2,1)`).bind(batch,generation,account).run();
 await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)')
  .bind(id,batch,generation,JSON.stringify(source)).run();
 await db.prepare(`INSERT INTO player_portrait_profiles(player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at)
  VALUES(?,?,?,?,'pending',NULL,1)`).bind(id,snapshot.schema_version,snapshot.prompt_version,JSON.stringify(snapshot)).run();
 return snapshot.appearance_fingerprint as string;
}
/** One photo that already arrived from the service, kept as the untouched original. */
const received=(changes:Record<string,unknown>={})=>keepWaitingPhoto(archive,file,{playerId:7,sha256,fingerprint:'x',receivedAt:'2026-12-23T22:14:00.000Z',width:864,height:1152,...changes} as any);
const objects=async()=>(await archive.list()).objects.map((item:any)=>item.key).sort();
beforeAll(async()=>{
 await applyD1Migrations(db,(env as any).TEST_MIGRATIONS);
 sha256=await sha256Of(file);
});
beforeEach(async()=>{
 await clearTestWorld(db);
 for(const {key} of (await archive.list()).objects)await archive.delete(key);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(actor,email,'test-no-real-login',now-100).run();
 ({csrf}=await seedUnifiedAdminHttp(db,actor,email,now,token));
});
afterEach(()=>vi.unstubAllGlobals());

it('returns the original photo with the planned appearance and changes nothing',async()=>{
 const fingerprint=await player(),profile=()=>db.prepare('SELECT * FROM player_portrait_profiles').all<any>().then(r=>r.results),before=await profile();
 await received({fingerprint});
 const service=photoService(),response=await review({},'?sha256='+sha256),text=await response.text();
 expect(response.status,text).toBe(200);
 expect(response.headers.get('cache-control')).toMatch(/no-store/);
 expect(text).not.toContain(PHOTO_KEY);
 const {photo}=JSON.parse(text);
 expect(photo).toMatchObject({playerId:7,name:'Marco Rossi',current:true,width:864,height:1152,sha256});
 expect(Uint8Array.from(atob(photo.webp),c=>c.charCodeAt(0))).toEqual(file);
 expect(photo.traits.length).toBeGreaterThan(1);
 expect(photo.traits.join(' ')).not.toMatch(/Pose:/);
 expect(service).not.toHaveBeenCalled();
 expect(await profile()).toEqual(before);
});
it('lists the waiting photos in order without pixels, the open requests and the failed ones',async()=>{
 await player();
 expect(await (await review()).json()).toEqual({requests:[],failed:[],photos:[]});
 const entry=(playerId:number,sha:string,name:string|null,receivedAt:string)=>({playerId,name,receivedAt,width:864,height:1152,bytes:file.length,sha256:sha});
 const other='b'.repeat(64),earlier='2026-12-23T21:00:00.000Z',startedAtMs=Date.now();
 await received();await received({playerId:8,sha256:other,receivedAt:earlier});
 await saveRequest(archive,{playerId:7,startedAtMs,fingerprint:'x',taskId:'req_0000000001',failed:false});
 await saveRequest(archive,{playerId:9,startedAtMs,fingerprint:'x',taskId:'req_0000000002',failed:true});
 const service=photoService(),startedAt=new Date(startedAtMs).toISOString();
 expect(await (await review()).json()).toEqual({requests:[{playerId:7,name:'Marco Rossi',startedAt}],failed:[{playerId:9,name:null,startedAt}],
  photos:[entry(8,other,null,earlier),entry(7,sha256,'Marco Rossi','2026-12-23T22:14:00.000Z')]});
 expect(service.paid()).toHaveLength(0);
});
it('marks a photo made for another appearance or an unknown player',async()=>{
 await received();
 expect((await (await review({},'?sha256='+sha256)).json() as any).photo).toMatchObject({name:null,traits:[],current:false});
 await player();
 expect((await (await review({},'?sha256='+sha256)).json() as any).photo).toMatchObject({name:'Marco Rossi',current:false});
});
it('refuses a replaced photo and an unavailable archive, and works without the key',async()=>{
 await received();
 const code=async(response:Response)=>[response.status,((await response.json()) as any).error.code];
 expect(await code(await review({},'?sha256='+'0'.repeat(64)))).toEqual([404,'portrait_not_found']);
 const lost={...archive,list:async()=>{throw new Error('lost')}};
 expect(await code(await review({PORTRAITS:lost}))).toEqual([503,'portrait_archive_unavailable']);
 expect(await code(await review({PORTRAITS:undefined}))).toEqual([503,'portrait_archive_not_configured']);
 const service=photoService();
 expect(((await (await review({CHEAPESTIMAGEN_API_KEY:undefined})).json()) as any).photos).toHaveLength(1);
 expect(service).not.toHaveBeenCalled();
});
it('needs an administrator, a non-production mode and an exact GET',async()=>{
 const service=photoService();
 expect((await review({},'','GET','')).status).toBe(401);
 expect((await review({PLAYER_MODE:'production'})).status).toBeGreaterThanOrEqual(400);
 for(const query of ['?player=7','?sha256=7','?sha256='+'a'.repeat(64)+'&player=7'])expect((await review({},query)).status,query).toBe(422);
 expect((await review({},'','POST')).status).toBeGreaterThanOrEqual(400);
 expect(service).not.toHaveBeenCalled();
});
it('fits the largest accepted photo in the API response limit',()=>{
 expect(Math.ceil(REVIEW_PHOTO_MAX_BYTES/3)*4+65536).toBeLessThanOrEqual(protectedResponseLimit('/api/dev/player-photo?sha256='+'a'.repeat(64),false));
});

it('discards only the selected preview without starting generation or approving it',async()=>{
 const body={action:'discard',playerId:7,sha256};
 const discard=(payload=body,secret=csrf,overrides={})=>app.fetch(new Request(origin+'/api/dev/player-photo',{method:'POST',
  headers:{Cookie:'fc_player_local='+token,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':secret},
  body:JSON.stringify(payload)}),{...service,...overrides} as any);
 await received();await received({playerId:8,sha256:'b'.repeat(64)});
 const mock=photoService(),both=await objects();
 expect((await discard(body,'invalid')).status).toBe(403);
 expect((await discard({...body,sha256:'wrong'})).status).toBe(400);
 expect((await discard({...body,playerId:8})).status).toBe(404);
 expect((await discard(body,csrf,{PORTRAITS:{...archive,head:(k:string)=>archive.head(k),get:(...a:any[])=>archive.get(...a),list:(o:any)=>archive.list(o),delete:async()=>{throw new Error('lost')}}})).status).toBe(503);
 expect(await objects()).toEqual(both);
 expect((await discard()).status).toBe(200);
 expect(await objects()).toEqual(both.filter((key:string)=>!key.includes('/7.')));
 expect(mock).not.toHaveBeenCalled();
});

it('allows direct Admin access on Cloudflare DEV Preview while blocking guests, non-admins and Production',async()=>{
 const {digestOpaqueToken}=await import('../src/session-tokens.ts');
 const {playerCsrfFor}=await import('../src/player-auth.ts');
 const previewOrigin='https://app.preview.footballconductor.com';
 await db.prepare("INSERT OR IGNORE INTO account_environment_pool(id,pool,initialized_at) VALUES(1,'dev-preview',?)").bind(now).run();
 const previewEnv={...service,PLAYER_MODE:'preview',PLAYER_ORIGIN:previewOrigin,PLAYER_TRUSTED_SOURCE:'cloudflare'};
 const regularToken='e'.repeat(64),regularId='photo-regular-player';
 await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .bind(regularId,'regular-photo@example.invalid','fixture-no-login',1,now-100,'active',now-100,now-100).run();
 await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)')
  .bind(await digestOpaqueToken(regularToken),regularId,1,await digestOpaqueToken(await playerCsrfFor(regularToken)),now-100,now-10,now+3600).run();
 const ask=(cookie:string,overrides:Record<string,unknown>={})=>app.fetch(new Request(previewOrigin+'/api/dev/player-photo',{
  headers:{...(cookie?{Cookie:cookie}:{}),'CF-Connecting-IP':'192.0.2.1'}
 }),{...previewEnv,...overrides} as any);
 expect((await ask('')).status).toBe(401);
 expect((await ask('__Host-fc_player='+regularToken)).status).toBe(403);
 expect((await ask('__Host-fc_player='+token)).status).toBe(200);
 expect((await ask('__Host-fc_player='+token,{PLAYER_MODE:'production'})).status).toBe(404);
});
