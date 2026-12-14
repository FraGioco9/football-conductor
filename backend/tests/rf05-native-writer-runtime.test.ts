// Native S1 test; only run in the authorized disposable Worker test environment.
import {beforeAll,beforeEach,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedOperator} from './fixtures/unified-operator.ts';
import {handleAdmin} from '../src/http-admin.ts';
import worker from '../src/index.ts';
import type {Database} from '../src/database.ts';
import {safePlayerOptions} from '../src/players-generation-command.ts';
import {resolveClubGeography} from '../src/player-birthplace-catalog.mjs';
import {ATTRIBUTES} from '../src/players-generator-core.mjs';

const db=(env as any).DB as Database;
const origin='http://app.localhost:2000';
const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
const version='X-FC-Player-Replay-Version';
let actor:Awaited<ReturnType<typeof seedUnifiedOperator>>;
beforeAll(async()=>{await applyD1Migrations(db,(env as any).TEST_MIGRATIONS)});
beforeEach(async()=>{
 await clearTestWorld(db);
 actor=await seedUnifiedOperator(db,'rf05-native-operator','rf05-native@example.invalid',Math.floor(Date.now()/1000),'c'.repeat(64));
});
function request(path:string,body:unknown,header:string|null='1'){
 const headers=new Headers({Cookie:actor.cookie,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':actor.csrf});
 if(header!==null)headers.set(version,header);
 return new Request(origin+'/api/admin/players'+path,{method:'POST',headers,body:JSON.stringify(body)});
}
async function post(path:string,body:unknown,header:string|null='1'){
 const response=await handleAdmin(request(path,body,header),service);
 expect(response.status).toBe(200);
 return await response.json() as any;
}
const row=(id:string)=>db.prepare('SELECT * FROM player_generation_drafts WHERE id=?').bind(id).first<Record<string,unknown>>();
const count=async(table:'player_generation_drafts'|'generated_players')=>(await db.prepare('SELECT COUNT(*) AS n FROM '+table).first<{n:number}>())?.n;
const base={count:1,primaryNationality:'ITA',primaryPosition:'ST'};
async function inspectNative(requested:Record<string,unknown>,mode:'automatic'|'manual'){
 const p=await post('/preview',{options:requested});
 const original=await row(p.draftId);expect(original).not.toBeNull();
 const effective={...requested,birthplaceEnabled:true,seed:p.summary.seed};
 expect(original!.seed).toBe(p.summary.seed);
 expect(JSON.parse(String(original!.options_json))).toEqual({...effective,_fcReplay:{version:1,seedMode:mode}});
 expect(p.replay).toEqual({version:1,seedMode:mode,replayOptions:requested});
 const detail=await post('/draft',{draftId:p.draftId});
 expect(detail.replay).toEqual(p.replay);
 expect(detail.options).toEqual(effective);
 expect(detail.options).not.toHaveProperty('_fcReplay');
 expect(detail.summary.seed).toBe(p.summary.seed);
 expect(detail.candidates).toEqual(p.candidates);
 expect(detail.ccDenomination).toBe(p.ccDenomination);
 expect(await row(p.draftId)).toEqual(original);
 return {p,original:original!,detail};
}
it('native V1 Automatic survives read and regenerate without replaying its seed',async()=>{
 const a=await inspectNative(base,'automatic');
 const b=await inspectNative(base,'automatic');
 const c=await inspectNative(a.detail.replay.replayOptions,'automatic');
 const d=await inspectNative(b.detail.replay.replayOptions,'automatic');
 const seeds=[a,b,c,d].map(x=>x.p.summary.seed);
 for(const seed of seeds)expect(seed).toMatch(/^fc-auto-[0-9a-f-]{36}$/);
 expect(new Set(seeds).size).toBe(4);
 expect(await row(a.p.draftId)).toEqual(a.original);
 expect(await row(b.p.draftId)).toEqual(b.original);
 expect(await count('generated_players')).toBe(0);
},30000);
it.each( ['fc-auto-12345678-1234-4234-8234-123456789abc','fa-auto-'+'12345678-1234-4234-8234-123456789abc','auto','  auto  ',' ','a','a'.repeat(64)])('native V1 Manual preserves seed exactly: %s',async(seed)=>{
  const a=await inspectNative({...base,seed},'manual');
  const b=await inspectNative(a.detail.replay.replayOptions,'manual');
  expect(a.p.summary.seed).toBe(seed);expect(b.p.summary.seed).toBe(seed);
  const withoutPreviewIds=(items:any[])=>items.map(({preview_id,...rest})=>rest);
  expect(withoutPreviewIds(b.p.candidates)).toEqual(withoutPreviewIds(a.p.candidates));
  expect(await row(a.p.draftId)).toEqual(a.original);
  expect(await count('generated_players')).toBe(0);
},30000);
it('native S1 preserves strict seed validation at both boundaries',async()=>{
 const before=await count('player_generation_drafts');
 for(const seed of ['',null,1,'a'.repeat(65),'line\nbreak','line\rbreak']){
  const response=await handleAdmin(request('/preview',{options:{...base,seed}}),service);
  expect(response.status).toBe(422);
 }
 expect(await count('player_generation_drafts')).toBe(before);
 expect(await count('generated_players')).toBe(0);
 for(const seed of ['a','a'.repeat(64)])await inspectNative({...base,seed},'manual');
},30000);
it('native V1 preserves all 25 validated options including geography',async()=>{
 const city=resolveClubGeography('IT',1);
 const fields={count:1,seed:'all-fields',firstName:'Mario',lastName:'Rossi',primaryNationality:'ITA',secondaryNationality:'none',
  age:[16,19],height:[170,185],preferredFoot:'right',primaryPosition:'ST',allowedPositions:['ST','RW'],
  secondaryCount:1,secondaryPositions:['AM'],allowedSecondaries:['AM','RW'],secondaryPositionPolicy:'c01',
  attributeDispersion:'marked',goalkeeperSuitability:'70-30',positionRelationship:'c01',developmentAptitude:[1,99],
  primarySuitability:[45,85],attributes:{[ATTRIBUTES[0]]:[1,95]},club:{countryId:'IT',clubId:1},
  birthplaceCountry:city.country,birthplaceRegion:city.region_id,birthplaceCity:city.id};
 expect(Object.keys(fields)).toHaveLength(25);
 expect(safePlayerOptions({options:fields})).toEqual(fields);
 const result=await inspectNative(fields,'manual');
 expect(safePlayerOptions({options:result.detail.replay.replayOptions})).toEqual(fields);
 expect(await count('generated_players')).toBe(0);
},30000);
it('native S1 denies old clients and private inputs without a domain write',async()=>{
 const a=await inspectNative(base,'automatic');
 const before=await count('player_generation_drafts');
 for(const path of ['/preview','/draft'])for(const header of [null,'','01','1, 1','2']){
  const req=request(path,path==='/preview'?{options:base}:{draftId:a.p.draftId},header);
  const response=await handleAdmin(req,service);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({error:{code:'players_replay_upgrade_required'}});
  expect(req.bodyUsed).toBe(false);
 }
 for(const key of ['_fcReplay','replay','seedMode','seedCandidate','replayOptions','birthplaceEnabled']){
  const response=await handleAdmin(request('/preview',{options:{...base,[key]:true}}),service);
  expect(response.status).toBe(422);
 }
 expect(await row(a.p.draftId)).toEqual(a.original);
 expect(await count('player_generation_drafts')).toBe(before);
 expect(await count('generated_players')).toBe(0);
},30000);
it('native V1 commit preserves storage, receipt idempotency and public projection',async()=>{
 const a=await inspectNative({...base,seed:'  auto  '},'manual');
 const command={draftId:a.p.draftId,confirmation:'GENERATE PLAYERS'};
 const result=await post('/commit',command,null);
 expect(result).toMatchObject({batchId:a.p.draftId,count:1,alreadyCommitted:false});
 const committed=await row(a.p.draftId);expect(committed).not.toBeNull();
 for(const key of ['options_json','candidates_json','seed','count','account_id','world_generation','season_number'])
  expect(committed![key]).toBe(a.original[key]);
 for(const header of [null,'1','01']){
  expect(await post('/commit',command,header)).toMatchObject({batchId:a.p.draftId,count:1,alreadyCommitted:true});
  expect(await row(a.p.draftId)).toEqual(committed);
 }
 expect(await count('generated_players')).toBe(1);
 const detail=await post('/draft',{draftId:a.p.draftId});
 expect(detail.status).toBe('committed');expect(detail.replay).toEqual(a.p.replay);
 const publicResponse=await worker.fetch(new Request(origin+'/api/players'),service);
 expect(publicResponse.status).toBe(200);
 const listing=await publicResponse.json() as any;expect(listing.count).toBe(1);
 for(const key of ['_fcReplay','replay','seedCandidate','seedMode','seed','replayOptions'])
  expect(listing.players[0]).not.toHaveProperty(key);
},30000);
