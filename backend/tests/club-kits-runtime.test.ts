import {beforeAll,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {seedSignedTestTerm} from './fixtures/signed-contracts.ts';
import {handleAdmin} from '../src/http-admin.ts';
import worker from '../src/index.ts';
import {buildV43PortraitSnapshotForPlayer} from '../src/player-portrait-v43.mjs';
import {buildV44PortraitSnapshotForPlayer} from '../src/player-portrait-v44.mjs';
import {readWorld} from '../src/world-repository.ts';
import type {Database} from '../src/database.ts';

const bindings=env as any,db=bindings.DB as Database;
const origin='http://app.localhost:2000',now=Math.floor(Date.now()/1000);
const actor='kit-test-operator',email='kits@example.invalid',token='7'.repeat(64);
const draftId='00000000-0000-4000-8000-000000000073';
let csrf='',cookie='',accountId='';
const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin,PORTRAITS:bindings.PORTRAITS};
async function call(method:'GET'|'POST'|'PUT',path='',payload?:unknown,overrides:{csrf?:string;cookie?:string;preview?:boolean}={}){
 const requestOrigin=overrides.preview?'https://app.preview.footballconductor.com':origin;
 const response=await handleAdmin(new Request(requestOrigin+'/api/dev/club-kits'+path,{
  method,headers:{Cookie:overrides.cookie??(overrides.preview?cookie.replace('fc_player_local=','__Host-fc_player='):cookie),Origin:requestOrigin,
   ...(overrides.preview?{'X-FC-Expected-Pool':'dev-preview','CF-Connecting-IP':'192.0.2.1'}:{}),
   ...(method==='POST'?{'Content-Type':'application/json','X-CSRF-Token':overrides.csrf??csrf}:{})},
  body:method==='POST'?JSON.stringify(payload):undefined
 }),overrides.preview?{...service,PLAYER_MODE:'preview',PLAYER_ORIGIN:requestOrigin,PLAYER_TRUSTED_SOURCE:'cloudflare'}:service);
 return {status:response.status,data:await response.json() as any,headers:response.headers};
}
/** What any visitor of the club home page reads. */
async function visit(club:string,query='',method='GET'){
 const response=await worker.fetch(new Request(origin+'/api/clubs/'+club+'/kits'+query,{method}),{...bindings,...service} as any);
 return {status:response.status,data:await response.json() as any};
}
beforeAll(async()=>{
 await applyD1Migrations(db,bindings.TEST_MIGRATIONS);
 await clearTestWorld(db);
 await db.prepare("INSERT OR IGNORE INTO account_environment_pool(id,pool,initialized_at) VALUES(1,'dev-preview',?)").bind(now).run();
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)')
  .bind(actor,email,'fixture-no-login',now-100).run();
 ({csrf,cookie,playerId:accountId}=await seedUnifiedAdminHttp(db,actor,email,now,token));
 const {generation}=await readWorld(db);
 await db.prepare(`INSERT INTO player_generation_drafts
  (id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
  .bind(draftId,generation,0,accountId,'{}','[]',6,'kits-test','committed',now-100,now+100,now-50).run();
 for(const id of [1,44,45,46,47,48])
  await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,?,?,?)')
   .bind(id,draftId,generation,0,JSON.stringify({id,display_name:'Player '+id,initial_age:18,career_status:'active'}),now-10).run();
 await seedSignedTestTerm(db,generation,1,'IT-1',0,now,'kits-1');
 await seedSignedTestTerm(db,generation,44,'IT-3',0,now,'kits-44');
 await seedSignedTestTerm(db,generation,45,'IT-2',0,now,'kits-45');
 await seedSignedTestTerm(db,generation,46,'IT-2',0,now,'kits-46');
 await seedSignedTestTerm(db,generation,47,'IT-2',56,now,'kits-47');
 await seedSignedTestTerm(db,generation,48,'IT-2',0,now,'kits-48');
 for(const id of [44,45,46,47,48])await bindings.PORTRAITS.put('assets/players/portraits/'+id+'.webp','photo');
 for(const id of [1,44,45,46,47,48]){
  const approved=id!==46,asset=approved?'assets/players/portraits/'+id+'.webp':null;
  // Every portrait version is eligible; 1 is approved but not archived, 46 is archived but not approved.
  const snapshot=[1,48].includes(id)?await (id===48?buildV44PortraitSnapshotForPlayer:buildV43PortraitSnapshotForPlayer)({id,nationality:'ITA',attributes:{strength:58,speed:58,stamina:58,agility:58}}):{player_id:id,schema_version:'player-portraits-v5',prompt_version:'player-portrait-v4.2'};
  await db.prepare(`INSERT INTO player_portrait_profiles
    (player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at)
    VALUES(?,?,?,?,?,?,?)`)
   .bind(id,snapshot.schema_version,snapshot.prompt_version,JSON.stringify(snapshot),
    approved?'approved':'pending',asset,now-1).run();
 }
});

it('rejects Production and wrong pool markers; admits authenticated Admin on Preview (direct and bridge) and denies guests/non-admins',async()=>{
 const {digestOpaqueToken}=await import('../src/session-tokens.ts');
 const {playerCsrfFor}=await import('../src/player-auth.ts');
 for(const PLAYER_MODE of ['preview','production'])for(const method of ['GET','POST'])
  expect((await handleAdmin(new Request(origin+'/api/dev/club-kits',{method,headers:{Cookie:cookie,Origin:origin}}),{...service,PLAYER_MODE}as any)).status).toBeGreaterThanOrEqual(400);
 expect((await handleAdmin(new Request(origin+'/api/admin/club-kits',{headers:{Cookie:cookie,Origin:origin}}),service)).status).toBe(404);
 const previewOrigin='https://app.preview.footballconductor.com';
 const previewEnv={...service,PLAYER_MODE:'preview',PLAYER_ORIGIN:previewOrigin,PLAYER_TRUSTED_SOURCE:'cloudflare'};
 for(const PLAYER_MODE of ['production','preview']){
  const marker=PLAYER_MODE==='production'?'dev-preview':'production';
  const rejected=await handleAdmin(new Request(previewOrigin+'/api/dev/club-kits',{headers:{'X-FC-Expected-Pool':marker}}),{...previewEnv,PLAYER_MODE});
  expect(rejected.status).toBe(404);
 }
 // Bridge-marked Preview: guest 401, Admin 200.
 expect((await call('GET','',undefined,{preview:true,cookie:''})).status).toBe(401);
 expect((await call('GET','',undefined,{preview:true})).status).toBe(200);
 // Direct browser Preview (no X-FC-Expected-Pool header): guest 401, non-admin 403, Admin 200, Production 404.
 const previewCookie=cookie.replace('fc_player_local=','__Host-fc_player=');
 expect((await handleAdmin(new Request(previewOrigin+'/api/dev/club-kits',{headers:{'CF-Connecting-IP':'192.0.2.1'}}),previewEnv)).status).toBe(401);
 const regularToken='8'.repeat(64),regularId='kits-regular-player';
 await db.prepare('INSERT OR IGNORE INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .bind(regularId,'regular-kits@example.invalid','fixture-no-login',1,now-100,'active',now-100,now-100).run();
 await db.prepare('INSERT OR IGNORE INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)')
  .bind(await digestOpaqueToken(regularToken),regularId,1,await digestOpaqueToken(await playerCsrfFor(regularToken)),now-100,now-10,now+3600).run();
 expect((await handleAdmin(new Request(previewOrigin+'/api/dev/club-kits',{headers:{Cookie:'__Host-fc_player='+regularToken,'CF-Connecting-IP':'192.0.2.1'}}),previewEnv)).status).toBe(403);
 expect((await handleAdmin(new Request(previewOrigin+'/api/dev/club-kits',{headers:{Cookie:previewCookie,'CF-Connecting-IP':'192.0.2.1'}}),previewEnv)).status).toBe(200);
 expect((await handleAdmin(new Request(previewOrigin+'/api/dev/club-kits',{headers:{Cookie:previewCookie,'CF-Connecting-IP':'192.0.2.1'}}),{...previewEnv,PLAYER_MODE:'production'})).status).toBe(404);
});

it('reads clubs, deterministic defaults and the player who can wear the shirt',async()=>{
 expect((await call('GET','',undefined,{cookie:''})).status).toBe(401);
 expect((await call('PUT')).status).toBe(405);
 const clubs=await call('GET');
 expect(clubs.status).toBe(200);
 expect(clubs.headers.get('cache-control')).toContain('private');
 expect(clubs.data.clubs).toHaveLength(320);
 expect(clubs.data.clubs.find((c:any)=>c.clubKey==='IT-1')).toMatchObject({league:'IT-1',primaryColor:expect.stringMatching(/^#[0-9A-F]{6}$/)});
 expect(new Set(clubs.data.clubs.map((c:any)=>c.league)).size).toBe(17);
 for(const query of ['?bad=1','?club=it-1','?club=IT-41','?club=IT-1&club=IT-2','?club='])expect((await call('GET',query)).status).toBe(422);
 // Player 1 is signed and D1-approved, but its photo is not archived yet.
 const fallback=await call('GET','?club=IT-1');
 expect(fallback.data).toMatchObject({clubKey:'IT-1',version:0,savable:true,signed:false,players:[],fallbackPlayers:[{id:44,name:'Player 44'},{id:45,name:'Player 45'},{id:48,name:'Player 48'}]});
 expect(fallback.data.kits.third).toBeNull();
 expect((await call('GET','?club=IT-2')).data).toMatchObject({signed:true,players:[{id:45,name:'Player 45'},{id:48,name:'Player 48'}],fallbackPlayers:[{id:44,name:'Player 44'}]});
 expect(JSON.stringify(fallback.data)).not.toMatch(/initial_age|batch_id|csrf|actor/);
 const archived='assets/players/portraits/1.webp';
 await bindings.PORTRAITS.put(archived,'photo');
 try{expect((await call('GET','?club=IT-1')).data).toMatchObject({signed:true,players:[{id:1}]})}
 finally{await bindings.PORTRAITS.delete(archived)}
});

it('offers the first review batch only in the editor until the owner saves it',async()=>{
 const draft=await call('GET','?club=BR-1');
 expect(draft.data).toMatchObject({version:0,kits:{home:{pattern:'split3',sponsor:'caiuna'},away:{pattern:'crestBand',sponsor:'caiuna'},goalkeeper:{sponsor:'caiuna'}}});
 const publicBefore=await visit('BR-1');
 expect(publicBefore.data.kits.home.sponsorId).toBe('football-conductor');
 const mismatched=structuredClone(draft.data.kits); mismatched.away.sponsor='tucora';
 expect((await call('POST','',{clubKey:'BR-1',expectedVersion:0,kits:mismatched})).status).toBe(422);
 const saved=await call('POST','',{clubKey:'BR-1',expectedVersion:0,kits:draft.data.kits});
 expect(saved.status).toBe(200);
 expect(saved.data.version).toBe(1);
 expect((await call('GET','?club=BR-1')).data.kits).toEqual(saved.data.kits);
 expect((await visit('BR-1')).data.kits.home.sponsorId).toBe('caiuna');
});

it('opens a kit version saved before sponsor backgrounds were introduced',async()=>{
 const draft=await call('GET','?club=BR-10');
 const previous=structuredClone(draft.data.kits);
 for(const kit of Object.values(previous) as any[]) if(kit) {
  for(const key of ['sponsorPatch','sponsorPatchColor','tertiary','quaternary','tertiaryOpacity','quaternaryOpacity']) delete kit[key];
 }
 await db.prepare('INSERT INTO club_kit_versions(club_key,version,kits_json,actor_id,created_at_ms) VALUES(?,?,?,?,?)')
  .bind('BR-10',1,JSON.stringify(previous),actor,now).run();
 const result=await call('GET','?club=BR-10');
 expect(result.status).toBe(200);
 expect(result.data).toMatchObject({version:1,kits:{home:{sponsorPatch:false},away:{sponsorPatch:false},goalkeeper:{sponsorPatch:false}}});
});

it('gives every visitor the starting kits of a club and the players who may wear them, its own first',async()=>{
 const {status,data}=await visit('IT-1');
 expect(status).toBe(200);
 expect(Object.keys(data).sort()).toEqual(['clubKey','kits','league','wearers']);
 expect(Object.keys(data.kits).sort()).toEqual(['away','goalkeeper','home']);
 const {defaultKits,toRender}=await import('../../kit-editor/kit-model.mjs');
 const club=((await import('../../data/clubs.json')).default as any[]).find((row:any)=>row.countryId+'-'+row.clubId==='IT-1');
 expect(data).toMatchObject({clubKey:'IT-1',league:'IT-1',kits:{home:toRender(defaultKits(club).home)}});
 // 46 is not approved and 47 has no contract yet.
 expect(data.wearers).toEqual([1,44,45,48]);
 expect((await visit('IT-2')).data.wearers).toEqual([45,48,1,44]);
 expect((await visit('IT-41')).status).toBe(404);
 expect((await visit('IT-1','?club=IT-2')).status).toBe(422);
 expect((await visit('IT-1','','POST')).status).toBe(405);
});

it('reads kits stored before opacity existed as solid colours',async()=>{
 const {kits}=(await call('GET','?club=IT-3')).data;
 const old=Object.fromEntries(Object.entries(kits).map(([slot,kit])=>[slot,kit&&Object.fromEntries(Object.entries(kit).filter(([key])=>!key.endsWith('Opacity')&&!/^(shorts(Pattern|Secondary|Stripes|Width)|side(Style|Width))$/.test(key)))]));
 expect(old.home).not.toHaveProperty('primaryOpacity');expect(old.home).not.toHaveProperty('shortsPattern');
 await db.prepare("INSERT INTO club_kit_versions(club_key,version,kits_json,actor_id,created_at_ms) VALUES('IT-3',1,?,?,1)").bind(JSON.stringify(old),accountId).run();
 const restored=Object.fromEntries(Object.entries(kits).map(([slot,kit]:[string,any])=>[slot,kit&&{...kit,sideStyle:'single',sideWidth:20}]));
 expect((await call('GET','?club=IT-3')).data).toMatchObject({version:1,kits:restored});
 expect((await call('POST','',{clubKey:'IT-3',expectedVersion:1,kits:{...kits,home:{...kits.home,secondaryOpacity:40}}})).data).toMatchObject({version:2,kits:{home:{secondaryOpacity:40,primaryOpacity:100}}});
 expect((await call('POST','',{clubKey:'IT-3',expectedVersion:2,kits:{...kits,home:{...kits.home,secondaryOpacity:4}}})).status).toBe(422);
 // Collar, cuffs and hem are always solid.
 expect((await call('POST','',{clubKey:'IT-3',expectedVersion:2,kits:{...kits,home:{...kits.home,edgesOpacity:40}}})).status).toBe(422);
});

it('saves and serves even counts on shirts and shorts',async()=>{
 const {kits}=(await call('GET','?club=IT-7')).data;
 const changed={...kits,home:{...kits.home,pattern:'vertical',stripes:4,width:44,shortsPattern:'vertical',shortsStripes:6,shortsWidth:75}};
 const saved=await call('POST','',{clubKey:'IT-7',expectedVersion:0,kits:changed});
 expect(saved.status).toBe(200);
 expect((await call('GET','?club=IT-7')).data.kits.home).toMatchObject({stripes:4,width:44,shortsStripes:6,shortsWidth:75});
 const publicKit=(await visit('IT-7')).data.kits.home;
 expect(publicKit).toMatchObject({stripes:4,width:44,shortsStripes:6,shortsWidth:75});
});

it('opens goalkeepers stored in club colours as plain shirts in goalkeeper colours, and refuses new ones',async()=>{
 const {kits}=(await call('GET','?club=IT-4')).data,clubColours={...kits.goalkeeper,pattern:'vertical',primary:kits.home.primary};
 await db.prepare("INSERT INTO club_kit_versions(club_key,version,kits_json,actor_id,created_at_ms) VALUES('IT-4',1,?,?,1)").bind(JSON.stringify({...kits,goalkeeper:clubColours}),accountId).run();
 expect((await call('GET','?club=IT-4')).data).toMatchObject({version:1,kits});
 expect((await call('POST','',{clubKey:'IT-4',expectedVersion:1,kits:{...kits,goalkeeper:clubColours}})).status).toBe(422);
 // A white goalkeeper next to a white home shirt is refused too, whatever the editor lets through.
 const white={primary:'#FFFFFF',sleeves:'#FFFFFF'},goalkeeper={...kits.goalkeeper,...white,shortsColor:'#FFFFFF'};
 expect((await call('POST','',{clubKey:'IT-4',expectedVersion:1,kits:{...kits,home:{...kits.home,...white},goalkeeper}})).status).toBe(422);
 expect((await call('POST','',{clubKey:'IT-4',expectedVersion:1,kits:{...kits,home:{...kits.home,...white}}})).status).toBe(200);
});

it('stores a shirt sponsor as a new version while retaining previous kits',async()=>{
 const {kits}=(await call('GET','?club=IT-5')).data;
 expect((await call('POST','',{clubKey:'IT-5',expectedVersion:0,kits})).status).toBe(200);
 const sponsored={...kits,home:{...kits.home,sponsor:'traveno',sponsorColor:kits.home.sponsorColor === '#FFFFFF' ? '#333333' : '#FFFFFF',sponsorPatch:true,sponsorPatchColor:kits.home.primary},away:{...kits.away,sponsor:'traveno'},goalkeeper:{...kits.goalkeeper,sponsor:'traveno'}};
 expect((await call('POST','',{clubKey:'IT-5',expectedVersion:1,kits:sponsored})).status).toBe(200);
 expect((await call('GET','?club=IT-5')).data.kits.home).toMatchObject({sponsor:'traveno',sponsorColor:sponsored.home.sponsorColor,sponsorPatch:true,sponsorPatchColor:sponsored.home.sponsorPatchColor});
 expect((await visit('IT-5')).data.kits.home.sponsorPatch).toBe(sponsored.home.sponsorPatchColor);
 const versions=await db.prepare("SELECT kits_json FROM club_kit_versions WHERE club_key='IT-5' ORDER BY version").all();
 expect(versions.results).toHaveLength(2);
 expect(JSON.parse((versions.results[0] as any).kits_json).home.sponsorColor).toBe(kits.home.sponsorColor);
 expect((await call('POST','',{clubKey:'IT-5',expectedVersion:2,kits:{...sponsored,home:{...sponsored.home,sponsor:'unknown'}}})).status).toBe(422);
});


it('stores a manufacturer, shared sponsor ink and independent shorts hem without changing earlier versions',async()=>{
 const {kits}=(await call('GET','?club=IT-6')).data;
 expect((await call('POST','',{clubKey:'IT-6',expectedVersion:0,kits})).status).toBe(200);
 const changed=Object.fromEntries(Object.entries(kits).map(([slot,kit]:[string,any])=>[slot,kit&&{...kit,manufacturer:'veltra',sponsor:'football-conductor'}]));
 changed.home={...changed.home,sponsor:'football-conductor',sponsorColor:'#000000',edges:'#000000',shortsEdge:true,shortsEdgeColor:'#FFFFFF',pattern:'doubleBand',tertiary:'#000000',tertiaryOpacity:45};
 expect((await call('POST','',{clubKey:'IT-6',expectedVersion:1,kits:changed})).status).toBe(200);
 expect((await call('GET','?club=IT-6')).data.kits.home).toMatchObject({manufacturer:'veltra',sponsorColor:'#000000',edges:'#000000',shortsEdgeColor:'#FFFFFF',pattern:'doubleBand',tertiary:'#000000',tertiaryOpacity:45});
 expect((await visit('IT-6')).data.kits.home).toMatchObject({manufacturer:'veltra',sponsorColor:'#000000',hem:'#000000',shortsHem:'#FFFFFF',pattern:'doubleBand',tertiary:'#000000',opacity:{tertiary:45}});
 const versions=await db.prepare("SELECT kits_json FROM club_kit_versions WHERE club_key='IT-6' ORDER BY version").all();
 expect(JSON.parse((versions.results[0] as any).kits_json).home.manufacturer).toBe(kits.home.manufacturer);
 expect(JSON.parse((versions.results[1] as any).kits_json).home.manufacturer).toBe('veltra');
 const multicolour={...changed,home:{...changed.home,pattern:'split3',width:75,quaternary:'#808080',quaternaryOpacity:35,shortsPattern:'hive',shortsStripes:7}};
 expect((await call('POST','',{clubKey:'IT-6',expectedVersion:2,kits:multicolour})).status).toBe(200);
 expect((await call('GET','?club=IT-6')).data.kits.home).toMatchObject({pattern:'split3',quaternary:'#808080',quaternaryOpacity:35,shortsPattern:'hive',shortsStripes:7});
 expect((await visit('IT-6')).data.kits.home).toMatchObject({pattern:'split3',quaternary:'#808080',shortsPattern:'hive',shortsStripes:7,opacity:{quaternary:35}});
 expect((await call('POST','',{clubKey:'IT-6',expectedVersion:3,kits:{...multicolour,home:{...multicolour.home,shortsPattern:'halftone'}}})).status).toBe(422);
 const quarters={...multicolour,home:{...multicolour.home,pattern:'quarters',sleevesStyle:'reversed'}};
 expect((await call('POST','',{clubKey:'IT-6',expectedVersion:3,kits:quarters})).status).toBe(200);
 expect((await call('GET','?club=IT-6')).data.kits.home).toMatchObject({pattern:'quarters',sleevesStyle:'reversed'});
 expect((await visit('IT-6')).data.kits.home).toMatchObject({pattern:'quarters',reverseSleeves:true});
});



it('provides a default manufacturer for legacy kits while preserving explicit choices and stored history',async()=>{
 const {kits}=(await call('GET','?club=IT-9')).data;
 const legacy=Object.fromEntries(Object.entries(kits).map(([slot,kit]:[string,any])=>{
  if(!kit)return [slot,null];const {manufacturer,...rest}=kit;return [slot,rest];
 }));
 const text=JSON.stringify(legacy);
 await db.prepare("INSERT INTO club_kit_versions(club_key,version,kits_json,actor_id,created_at_ms) VALUES('IT-9',1,?,?,1)").bind(text,accountId).run();
 const restored=(await call('GET','?club=IT-9')).data.kits;
 expect(restored.home.manufacturer).toBe(kits.home.manufacturer);
 expect((await visit('IT-9')).data.kits.home.manufacturer).toBe(kits.home.manufacturer);
 const original=await db.prepare("SELECT kits_json FROM club_kit_versions WHERE club_key='IT-9' AND version=1").first();
 expect((original as any).kits_json).toBe(text);
 const without=Object.fromEntries(Object.entries(restored).map(([slot,kit]:[string,any])=>[slot,kit&&{...kit,manufacturer:null}]));
 expect((await call('POST','',{clubKey:'IT-9',expectedVersion:1,kits:without})).status).toBe(200);
 expect((await call('GET','?club=IT-9')).data.kits.home.manufacturer).toBeNull();
});

it('saves every kit together as immutable versions and refuses unofficial, stale or unauthorised changes',async()=>{
 const {kits}=(await call('GET','?club=IT-1')).data;
 const command={clubKey:'IT-1',expectedVersion:0,kits:{...kits,third:{...kits.home,primary:'#000000'}}};
 expect((await call('POST','',command,{csrf:'bad'})).status).toBe(403);
 expect((await call('POST','?club=IT-1',command)).status).toBe(422);
 expect((await call('POST','',{...command,extra:1})).status).toBe(422);
 expect((await call('POST','',{...command,kits:{...kits,home:{...kits.home,primary:'#123456'}}})).status).toBe(422);
 expect((await call('POST','',{...command,kits:{home:kits.home}})).status).toBe(422);
 expect((await call('POST','',{...command,expectedVersion:1})).status).toBe(409);
 expect((await call('POST','',command,{preview:true,csrf:'bad'})).status).toBe(403);
 expect((await call('POST','',command,{preview:true})).data).toMatchObject({clubKey:'IT-1',version:1,kits:{third:{primary:'#000000'}}});
 expect((await call('POST','',{...command,kits})).status).toBe(409);
 // The club page shows the saved kits, with the third one only while the club has it.
 expect((await visit('IT-1')).data.kits.third).toBeTruthy();
 // Saving the same kits again is not a new version.
 expect((await call('POST','',{...command,expectedVersion:1})).data.version).toBe(1);
 expect((await call('POST','',{...command,expectedVersion:1,kits})).data.version).toBe(2);
 expect((await call('GET','?club=IT-1')).data).toMatchObject({version:2,kits:{third:null}});
 expect((await call('GET','?club=IT-2')).data.version).toBe(0);
 expect((await visit('IT-1')).data.kits.third).toBeUndefined();
 expect((await db.prepare('SELECT version,actor_id AS actor FROM club_kit_versions WHERE club_key=\'IT-1\' ORDER BY version').all()).results)
  .toEqual([{version:1,actor:accountId},{version:2,actor:accountId}]);
 for(const sql of ["UPDATE club_kit_versions SET kits_json='{}'",'DELETE FROM club_kit_versions',
  "INSERT INTO club_kit_versions VALUES('IT-1',9,'{}','x',1)"])await expect(db.prepare(sql).run()).rejects.toThrow();
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(accountId).run();
 expect((await call('POST','',{...command,expectedVersion:2})).status).toBe(403);
 expect((await call('GET','?club=IT-1')).status).toBe(200);
});

it('still opens the editor on a database without the kit table, without offering to save',async()=>{
 await db.prepare('DROP TABLE club_kit_versions').run();
 const read=await call('GET','?club=IT-1');
 expect(read.status).toBe(200);
 expect(read.data).toMatchObject({version:0,savable:false,kits:{third:null}});
 expect(Object.keys((await visit('IT-1')).data.kits).sort()).toEqual(['away','goalkeeper','home']);
});
