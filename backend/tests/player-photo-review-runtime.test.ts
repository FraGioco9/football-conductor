import {afterEach,beforeAll,beforeEach,it,expect,vi} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import app from '../src/index.ts';
import {REVIEW_PHOTO_MAX_BYTES} from '../src/player-photo-review.ts';
import {protectedResponseLimit} from '../src/api-response-bounds.mjs';
import {buildV43PortraitSnapshotForPlayer} from '../src/player-portrait-v43.mjs';
import {resolveCatalogueNameOrigins} from '../src/player-portrait-name-origins.mjs';
import type {Database} from '../src/database.ts';

const db=(env as any).DB as Database;
const origin='http://app.localhost:2000',actor='photo-review-admin',email='photo-review@example.invalid',token='d'.repeat(64);
const key='synthetic-photo-key',now=Math.floor(Date.now()/1000),bytes=new Uint8Array(70000).map((_,i)=>i%251);
const service={...(env as any),PLAYER_MODE:'local',PLAYER_ORIGIN:origin,PORTRAIT_REQUEST_KEY:key};
let sha256='',csrf='';
const review=(overrides:Record<string,unknown>={},query='',method='GET',cookie='fc_player_local='+token)=>
 app.fetch(new Request(origin+'/api/dev/player-photo'+query,{method,headers:{...(cookie?{Cookie:cookie}:{}),Origin:origin}}),{...service,...overrides} as any);
async function player(id=7){
 const {generation}=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:number}>())!;
 const account=(await db.prepare('SELECT id FROM player_accounts').first<{id:string}>())!.id,batch='00000000-0000-4000-8000-000000000077';
 const source={id,age:18,initial_age:18,retirement_age:39,first_name:'Marco',last_name:'Rossi',name:'Marco Rossi',career_status:'active',
  nationality:'ITA',secondary_nationality:null,height_cm:183,preferred_foot:'right',primary_position:'ST',secondary_positions:[],
  birthplace:{country:'ITA'},attributes:{strength:75,speed:64,agility:71,stamina:80}};
 const snapshot=await buildV43PortraitSnapshotForPlayer({...source,name_origins:resolveCatalogueNameOrigins(source)} as any);
 await db.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,0,?,'{}','[]',1,'s','committed',1,2,1)`).bind(batch,generation,account).run();
 await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)')
  .bind(id,batch,generation,JSON.stringify(source)).run();
 await db.prepare(`INSERT INTO player_portrait_profiles(player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at)
  VALUES(?,?,?,?,'pending',NULL,1)`).bind(id,snapshot.schema_version,snapshot.prompt_version,JSON.stringify(snapshot)).run();
 return snapshot.appearance_fingerprint as string;
}
const received=(changes:Record<string,unknown>={})=>({type:'image/png',bytes:bytes.length,sha256,player_id:7,appearance_fingerprint:'x',
 received_at:'2026-12-23T22:14:00.000Z',width:1086,height:1448,...changes});
/** An array is a queue that keeps several photos; anything else one that keeps only the latest. */
function queue(photo:unknown,{waiting=false,listening=true,status=200}={}){
 const mock=vi.fn(async(url:string,_init:RequestInit)=>url.endsWith('/status')
  ?Response.json({waiting,listening,...(Array.isArray(photo)?{photos:photo,photo:photo.at(-1)??null}:{photo})},{status}):new Response(bytes));
 vi.stubGlobal('fetch',mock);return mock;
}
beforeAll(async()=>{
 await applyD1Migrations(db,(env as any).TEST_MIGRATIONS);
 sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
});
beforeEach(async()=>{
 await clearTestWorld(db);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(actor,email,'test-no-real-login',now-100).run();
 ({csrf}=await seedUnifiedAdminHttp(db,actor,email,now,token));
});
afterEach(()=>vi.unstubAllGlobals());

it('returns the original photo with the planned appearance and changes nothing',async()=>{
 const fingerprint=await player(),profile=()=>db.prepare('SELECT * FROM player_portrait_profiles').all<any>().then(r=>r.results),before=await profile();
 const fetched=queue(received({appearance_fingerprint:fingerprint})),response=await review({},'?sha256='+sha256),text=await response.text();
 expect(response.status,text).toBe(200);
 expect(response.headers.get('cache-control')).toMatch(/no-store/);
 expect(text).not.toContain(key);
 const {photo}=JSON.parse(text);
 expect(photo).toMatchObject({playerId:7,name:'Marco Rossi',current:true,width:1086,height:1448,sha256});
 expect(Uint8Array.from(atob(photo.png),c=>c.charCodeAt(0))).toEqual(bytes);
 expect(photo.traits.length).toBeGreaterThan(1);
 expect(photo.traits.join(' ')).not.toMatch(/Pose:/);
 expect(fetched.mock.calls.every(([,init])=>(init.method??'GET')==='GET'&&(init.headers as any).Authorization==='Bearer '+key)).toBe(true);
 expect(await profile()).toEqual(before);
});
it('lists every waiting photo in order, without pixels, from either kind of queue',async()=>{
 await player();
 const entry=(playerId:number,sha:string,name:string|null)=>({playerId,name,receivedAt:'2026-12-23T22:14:00.000Z',width:1086,height:1448,bytes:bytes.length,sha256:sha});
 const other='b'.repeat(64),fetched=queue([received({player_id:8,sha256:other}),received()],{waiting:true});
 expect(await (await review()).json()).toEqual({waiting:true,listening:true,photos:[entry(8,other,null),entry(7,sha256,'Marco Rossi')]});
 expect(fetched).toHaveBeenCalledTimes(1);
 expect((await (await review({},'?sha256='+sha256)).json() as any).photo).toMatchObject({playerId:7,name:'Marco Rossi'});
 expect(fetched.mock.calls.at(-1)![0]).toMatch(new RegExp('/photo\\?sha256='+sha256+'$'));
 queue(received());
 expect(await (await review()).json()).toEqual({waiting:false,listening:true,photos:[entry(7,sha256,'Marco Rossi')]});
});
it('marks a photo made for another appearance or an unknown player',async()=>{
 queue(received());
 expect((await (await review({},'?sha256='+sha256)).json() as any).photo).toMatchObject({name:null,traits:[],current:false});
 await player();
 expect((await (await review({},'?sha256='+sha256)).json() as any).photo).toMatchObject({name:'Marco Rossi',current:false});
});
it('reports an empty queue and a photo in progress',async()=>{
 queue(null);expect(await (await review()).json()).toEqual({waiting:false,listening:true,photos:[]});
 queue(null,{waiting:true,listening:false});expect(await (await review()).json()).toEqual({waiting:true,listening:false,photos:[]});
});
it('refuses a replaced, oversized or malformed photo and an unavailable queue',async()=>{
 queue(received({sha256:'0'.repeat(64)}));expect((await review({},'?sha256='+'0'.repeat(64))).status).toBe(503);
 const gone=(queue([received()]),await review({},'?sha256='+'0'.repeat(64)));
 expect(gone.status).toBe(404);expect(await gone.json()).toMatchObject({error:{code:'portrait_not_found'}});
 for(const photo of [[received(),null],Array(101).fill(received()),received({bytes:REVIEW_PHOTO_MAX_BYTES+1}),received({width:0}),received({received_at:'never'})]){
  queue(photo);expect((await review()).status).toBe(503);
 }
 queue(null,{status:500});
 const failed=await review();expect(failed.status).toBe(503);expect(await failed.json()).toMatchObject({error:{code:'portrait_request_unavailable'}});
});
it('needs the key, an administrator, a non-production mode and an exact GET',async()=>{
 const fetched=queue(null);
 const missing=await review({PORTRAIT_REQUEST_KEY:undefined});
 expect(missing.status).toBe(503);expect(await missing.json()).toMatchObject({error:{code:'portrait_request_not_configured'}});
 expect((await review({},'','GET','')).status).toBe(401);
 expect((await review({PLAYER_MODE:'production'})).status).toBeGreaterThanOrEqual(400);
 for(const query of ['?player=7','?sha256=7','?sha256='+'a'.repeat(64)+'&player=7'])expect((await review({},query)).status,query).toBe(422);
 expect((await review({},'','POST')).status).toBeGreaterThanOrEqual(400);
 expect(fetched).not.toHaveBeenCalled();
});
it('fits the largest accepted photo in the API response limit',()=>{
 expect(Math.ceil(REVIEW_PHOTO_MAX_BYTES/3)*4+65536).toBeLessThanOrEqual(protectedResponseLimit('/api/dev/player-photo?sha256='+'a'.repeat(64),false));
});

it('discards only the selected preview without starting generation or approving it',async()=>{
 const body={action:'discard',playerId:7,sha256};
 const discard=(payload=body,secret=csrf)=>app.fetch(new Request(origin+'/api/dev/player-photo',{method:'POST',
  headers:{Cookie:'fc_player_local='+token,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':secret},
  body:JSON.stringify(payload)}),service);
 const mock=queue([received(),received({player_id:8,sha256:'b'.repeat(64)})]);
 expect((await discard(body,'invalid')).status).toBe(403);
 expect((await discard({...body,sha256:'wrong'})).status).toBe(400);
 expect(mock).not.toHaveBeenCalled();
 expect((await discard({...body,playerId:8})).status).toBe(404);
 expect((await discard()).status).toBe(200);
 expect(mock.mock.calls.map(call=>String(call[0]).split('/').pop())).toEqual(['status','status','discard']);
 expect(JSON.parse((mock.mock.calls.at(-1) as unknown as [string,RequestInit])[1].body as string)).toEqual({sha256});
 mock.mockResolvedValueOnce(Response.json({photos:[received()]})).mockResolvedValueOnce(new Response(null,{status:503}));
 expect((await discard()).status).toBe(503);
});
