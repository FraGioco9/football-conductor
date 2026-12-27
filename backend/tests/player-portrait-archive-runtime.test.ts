import {afterEach,beforeAll,beforeEach,it,expect,vi} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import app from '../src/index.ts';
import preview from '../src/preview.ts';
import {ARCHIVE_MAX_BYTES,archivedPlayerIds,isPortraitWebP} from '../src/player-portrait-archive.ts';
import {keepWaitingPhoto,waitingPhotos} from '../src/player-photo-store.ts';
import {PHOTO_KEY,webp as original} from './fixtures/photo-service.ts';
import {buildV44PortraitSnapshotForPlayer} from '../src/player-portrait-v44.mjs';
import {resolveCatalogueNameOrigins} from '../src/player-portrait-name-origins.mjs';
import type {Database} from '../src/database.ts';

const db=(env as any).DB as Database,archive=(env as any).PORTRAITS;
const origin='http://app.localhost:2000',actor='photo-archive-admin',email='photo-archive@example.invalid',token='e'.repeat(64);
const now=Math.floor(Date.now()/1000),sha256='c'.repeat(64),asset='assets/players/portraits/7.webp';
const service={...(env as any),PLAYER_MODE:'local',PLAYER_ORIGIN:origin,CHEAPESTIMAGEN_API_KEY:PHOTO_KEY};
let csrf='';
const webp=(changes={})=>original({width:768,height:1024,...changes});
const encoded=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes));
const approve=(body:unknown={},overrides:Record<string,unknown>={},headers:Record<string,string>={},query='')=>
 app.fetch(new Request(origin+'/api/dev/player-photo'+query,{method:'POST',headers:{Cookie:'fc_player_local='+token,Origin:origin,
  'Content-Type':'application/json','X-CSRF-Token':csrf,...headers},body:JSON.stringify({playerId:7,sha256,webp:encoded(webp()),...body as object})}),{...service,...overrides} as any);
const open=(id:number|string=7,headers:Record<string,string>={},overrides:Record<string,unknown>={},method='GET')=>
 app.fetch(new Request(origin+'/api/players/'+id+'/portrait.webp',{method,headers}),{...service,...overrides} as any);
const profile=()=>db.prepare('SELECT status,asset_key FROM player_portrait_profiles WHERE player_id=7').first<{status:string;asset_key:string|null}>();
const code=async(response:Response)=>[response.status,((await response.json()) as any).error.code];
const pending={status:'pending',asset_key:null},approved={status:'approved',asset_key:asset};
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
/** The original that waits for review: one for the seeded player unless told otherwise. */
const waiting=(fingerprint:string,changes:Record<string,unknown>={})=>keepWaitingPhoto(archive,original(),{playerId:7,sha256,fingerprint,
 receivedAt:'2026-12-23T22:14:00.000Z',width:864,height:1152,...changes} as any);
const published=async()=>(await archive.list({prefix:'assets/'})).objects;
/** The archive with some of its operations replaced. */
const altered=(changes:Record<string,unknown>)=>({head:(k:string)=>archive.head(k),get:(...a:any[])=>archive.get(...a),put:(...a:any[])=>archive.put(...a),
 list:(o:any)=>archive.list(o),delete:(k:any)=>archive.delete(k),...changes});
beforeAll(async()=>{await applyD1Migrations(db,(env as any).TEST_MIGRATIONS)});
beforeEach(async()=>{
 await clearTestWorld(db);
 for(const {key} of (await archive.list()).objects)await archive.delete(key);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(actor,email,'test-no-real-login',now-100).run();
 ({csrf}=await seedUnifiedAdminHttp(db,actor,email,now,token));
});
afterEach(()=>vi.unstubAllGlobals());

it('publishes a photo only after its approval, at the exact bytes that were approved',async()=>{
 await waiting(await player());
 expect((await open()).status).toBe(404);
 const response=await approve(),text=await response.text();
 expect(response.status,text).toBe(200);expect(JSON.parse(text)).toEqual({playerId:7});
 expect(await profile()).toEqual(approved);
 const photo=await open();
 expect(photo.status).toBe(200);
 expect(Object.fromEntries(['content-type','x-content-type-options','cache-control'].map(name=>[name,photo.headers.get(name)]))).toEqual(
  {'content-type':'image/webp','x-content-type-options':'nosniff','cache-control':'public, max-age=60, s-maxage=60, must-revalidate'});
 expect(new Uint8Array(await photo.arrayBuffer())).toEqual(webp());
 const again=await open(7,{'If-None-Match':photo.headers.get('etag')!});
 expect(again.status).toBe(304);expect(await again.text()).toBe('');
 expect(await waitingPhotos(archive)).toEqual([]);
});
it('never publishes an object without an approved profile, nor a profile without its object',async()=>{
 await player();await archive.put(asset,webp());
 expect((await open()).status).toBe(404);
 await db.prepare("UPDATE player_portrait_profiles SET status='approved',asset_key=? WHERE player_id=7").bind(asset).run();
 expect((await open()).status).toBe(200);
 await archive.delete(asset);expect((await open()).status).toBe(404);
 expect((await open(7,{},{PORTRAITS:undefined})).status).toBe(404);
 expect((await open(7,{},{},'POST')).status).toBe(405);expect((await open('07')).status).toBe(404);
});
it('never replaces an approved photo and lets a finished approval be repeated',async()=>{
 const fingerprint=await player();await waiting(fingerprint);
 expect((await approve()).status).toBe(200);
 await waiting(fingerprint);
 expect((await approve()).status).toBe(200);
 expect(await waitingPhotos(archive)).toEqual([]);
 await waiting(fingerprint,{sha256:'d'.repeat(64)});
 expect(await code(await approve({sha256:'d'.repeat(64),webp:encoded(webp({mark:9}))}))).toEqual([409,'portrait_already_exists']);
 expect(new Uint8Array(await (await open()).arrayBuffer())).toEqual(webp());
});
it('leaves the player without a photo when the last step fails, then completes on a second attempt',async()=>{
 await waiting(await player());
 const broken={...db,prepare:(sql:string)=>db.prepare(sql),batch:async()=>{throw new Error('lost')}};
 expect(await code(await approve({}, {DB:broken}))).toEqual([409,'portrait_in_progress']);
 expect(await profile()).toEqual(pending);expect((await open()).status).toBe(404);
 expect((await approve()).status).toBe(200);expect(await profile()).toEqual(approved);
});
it('does not mix two approvals of different photos of the same player',async()=>{
 const fingerprint=await player(),other='d'.repeat(64);
 await archive.put(asset,webp({mark:9}),{customMetadata:{source:other}});
 await waiting(fingerprint);expect(await code(await approve())).toEqual([409,'portrait_in_progress']);
 const old=altered({head:async(k:string)=>{const found=await archive.head(k);return k!==asset?found:found&&{etag:found.etag,size:found.size,customMetadata:found.customMetadata,uploaded:new Date(0)}}});
 expect((await approve({}, {PORTRAITS:old})).status).toBe(200);
 expect(new Uint8Array(await (await open()).arrayBuffer())).toEqual(webp());
});
it('keeps the approval when the reviewed original cannot be cleared',async()=>{
 await waiting(await player());
 expect((await approve({},{PORTRAITS:altered({delete:async()=>{throw new Error('lost')}})})).status).toBe(200);expect(await profile()).toEqual(approved);
});
it('stops at the storage limit',async()=>{
 await waiting(await player());
 const full=altered({put:vi.fn(),list:async({cursor}:any)=>cursor
  ?{objects:[{key:'assets/players/portraits/9.webp',size:1}],truncated:false}:{objects:[{key:'assets/players/portraits/8.webp',size:ARCHIVE_MAX_BYTES-400}],truncated:true,cursor:'next'}}) as any;
 expect(await code(await approve({}, {PORTRAITS:full}))).toEqual([409,'portrait_archive_full']);
 expect(full.put).not.toHaveBeenCalled();expect(await profile()).toEqual(pending);
});
it('refuses photos that are not the waiting one, not current or not in the game format',async()=>{
 const fingerprint=await player();
 expect(await code(await approve())).toEqual([404,'portrait_not_found']);
 await waiting(fingerprint,{playerId:8});expect(await code(await approve())).toEqual([404,'portrait_not_found']);
 await waiting(fingerprint,{sha256:'d'.repeat(64)});expect(await code(await approve())).toEqual([404,'portrait_not_found']);
 await waiting('x');expect(await code(await approve())).toEqual([409,'portrait_outdated']);
 await waiting(fingerprint);
 for(const body of [{webp:encoded(webp({alpha:0}))},{webp:encoded(webp({width:1086,height:1448}))},{webp:encoded(webp().subarray(0,300))},{webp:'%'},
  {webp:encoded(new Uint8Array(400))},{playerId:'7'},{playerId:0},{sha256:'x'},{extra:1}])
  expect(await code(await approve(body)),JSON.stringify(body).slice(0,60)).toEqual([422,'invalid_portrait']);
 expect(await code(await approve({playerId:8}))).toEqual([404,'portrait_not_found']);
 expect(await code(await approve({webp:'A'.repeat(1600*1024)}))).toEqual([413,'request_too_large']);
 expect(await published()).toEqual([]);expect(await profile()).toEqual(pending);
});
it('needs an administrator, the CSRF token, a non-production mode and a configured archive',async()=>{
 await waiting(await player());
 expect((await approve({}, {}, {'X-CSRF-Token':'bad'})).status).toBe(403);
 expect((await approve({}, {}, {Cookie:''})).status).toBe(401);
 expect((await approve({}, {}, {Origin:'https://example.invalid'})).status).toBe(403);
 expect((await approve({}, {PLAYER_MODE:'production'})).status).toBeGreaterThanOrEqual(400);
 expect((await approve({}, {}, {}, '?x=1')).status).toBe(422);
 expect(await code(await approve({}, {PORTRAITS:undefined}))).toEqual([503,'portrait_archive_not_configured']);
 expect(await profile()).toEqual(pending);
 // Approving costs nothing, so it does not need the key of the photo service.
 expect((await approve({}, {CHEAPESTIMAGEN_API_KEY:undefined})).status).toBe(200);
});
it('never serves or lists the private originals',async()=>{
 await waiting(await player());
 expect(await archivedPlayerIds(env as any)).toEqual(new Set());
 expect((await open()).status).toBe(404);
});
it('lists the archived players for the Kit Editor',async()=>{
 await archive.put(asset,webp());
 expect(await archivedPlayerIds(env as any)).toEqual(new Set([7]));
 expect(await archivedPlayerIds({})).toEqual(new Set());
});
it('reads the header of extended photos too',()=>{
 const bytes=webp();bytes.set([...'VP8X'].map(c=>c.charCodeAt(0)),12);bytes[20]=0x10;bytes.set([0xff,2,0,0xff,3,0],24);
 expect(isPortraitWebP(bytes)).toBe(true);bytes[20]=0;expect(isPortraitWebP(bytes)).toBe(false);
});

it('the hosted DEV site answers the public photo path from the archive, only for approved players',async()=>{
 await player();
 await db.prepare("INSERT OR IGNORE INTO account_environment_pool(id,pool,initialized_at) VALUES(1,'dev-preview',?)").bind(now).run();
 const app='https://app.preview.footballconductor.com',site='https://preview.footballconductor.com';
 const assets=vi.fn(async()=>new Response(null,{status:404}));
 const hosted={...(env as any),PLAYER_MODE:'preview',PLAYER_ORIGIN:app,PLAYER_TRUSTED_SOURCE:'cloudflare',ASSETS:{fetch:assets}};
 const visit=(url:string,init:RequestInit={})=>preview.fetch(new Request(url,init),hosted as any);
 await archive.put(asset,webp());
 expect((await visit(app+'/'+asset)).status).toBe(404);
 await db.prepare("UPDATE player_portrait_profiles SET status='approved',asset_key=? WHERE player_id=7").bind(asset).run();
 const photo=await visit(app+'/'+asset);
 expect([photo.status,photo.headers.get('Content-Type')]).toEqual([200,'image/webp']);
 expect(new Uint8Array(await photo.arrayBuffer())).toEqual(webp());
 const head=await visit(app+'/'+asset,{method:'HEAD'});
 expect([head.status,(await head.arrayBuffer()).byteLength]).toEqual([200,0]);
 expect((await visit(app+'/'+asset,{headers:{'If-None-Match':photo.headers.get('ETag')!}})).status).toBe(304);
 expect((await visit(app+'/'+asset,{method:'POST'})).status).toBe(405);
 expect(assets).not.toHaveBeenCalled();
 // The public marketing host never reads player data.
 expect((await visit(site+'/'+asset)).status).toBe(404);
 expect(assets).toHaveBeenCalledTimes(1);
});

it('accepts a pending reviewed photo when its previous archive object is older than the upload grace period',async()=>{
 const fingerprint=await player();await waiting(fingerprint);
 await archive.put(asset,webp({mark:9}),{customMetadata:{source:'d'.repeat(64)}});
 const old=altered({head:async(k:string)=>{const found=await archive.head(k);return k!==asset?found:found&&{etag:found.etag,size:found.size,customMetadata:found.customMetadata,uploaded:new Date(Date.now()-300_000)}}});
 const response=await approve({}, {PORTRAITS:old});const text=await response.text();
 expect(response.status,text).toBe(200);expect(await profile()).toEqual(approved);
 expect(new Uint8Array(await (await open()).arrayBuffer())).toEqual(webp());
});
