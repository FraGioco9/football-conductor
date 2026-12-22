import type {Database} from '../src/database.ts';
import {beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import worker from '../src/index.ts';
import {ADMIN_ROUTE_METHODS,ACCOUNT_ROUTE_METHODS,API_ROUTE_INVENTORY,requiresGenericAdminQueryGuard,isPublicAccountCommand} from '../src/api-route-inventory.mjs';
import {hashPassword} from '../src/passwords.ts';
import {linkExistingAdminOperator} from '../src/admin-operator-migration.ts';

const binding=env as any,db=binding.DB as Database,origin='http://localhost:2000';
const local={...binding,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
const password='auth-boundaries-test-password-2026';
const email='boundary-player@example.invalid';
const adminReads=[
 '/api/admin/audit','/api/admin/club-kits','/api/admin/club-kits?club=IT-1','/api/admin/matches','/api/admin/inspection/access','/api/admin/monitoring','/api/admin/reset/options','/api/admin/economy/summary','/api/admin/economy/reconciliation','/api/admin/economy/clubs','/api/admin/economy/ledger',
 '/api/admin/players','/api/admin/session','/api/admin/world','/api/admin/seasons/events','/api/admin/seasons/archives',
 '/api/admin/seasons/next-candidate'
];
const adminWrites=[
 '/api/admin/reset/preview','/api/admin/contracts/reset',
 '/api/admin/players/preview','/api/admin/players/commit','/api/admin/seasons/next-approve','/api/admin/seasons/next-prepare','/api/admin/seasons/prepare',
 '/api/admin/seasons/advance',
 '/api/admin/seasons/events/reschedule','/api/admin/seasons/events/initialize','/api/admin/seasons/events/confirm',
 '/api/admin/seasons/events/start','/api/admin/seasons/events/advance','/api/admin/seasons/events/domestic-calendar',
 '/api/admin/seasons/events/international-draw','/api/admin/seasons/events/international-calendar',
 '/api/admin/seasons/archive','/api/admin/seasons/close','/api/admin/world/reset'
];
const playerReads=['/api/account/session','/api/account/sessions','/api/account/permissions'];
const playerWrites=['/api/account/logout','/api/account/change-password','/api/account/profile','/api/account/change-email','/api/account/revoke-other-sessions','/api/account/delete'];
function send(path:string,method:'GET'|'POST',cookie?:string,headers:Record<string,string>={}){
 return worker.fetch(new Request(origin+path,{
  method,headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(method==='POST'?{'Content-Type':'application/json'}:{}),...headers},
  body:method==='POST'?'{}':undefined
 }),local);
}
let verifier:string;
beforeAll(async()=>{await applyD1Migrations(db,binding.TEST_MIGRATIONS);verifier=await hashPassword(password)});
beforeEach(async()=>{
 await db.batch([
  db.prepare('DELETE FROM player_admin_operator_links'),
  db.prepare('DELETE FROM account_permissions'),
  db.prepare('DELETE FROM player_sessions'),
  db.prepare('DELETE FROM player_one_time_tokens'),
  db.prepare('DELETE FROM player_accounts'),
  db.prepare('DELETE FROM player_auth_throttles')
 ]);
 await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .bind('boundary-player',email,verifier,1,100,'active',100,100).run();
});
describe('BE-05 per-route negative access matrix (Worker with disposable D1)',()=>{
 it('denies anonymous Player private reads/writes and all active Admin routes',async()=>{
  for(const path of [...playerReads,...adminReads]){
   const response=await send(path,'GET');
   expect([path,response.status]).toEqual([path,401]);
   expect(response.headers.get('cache-control')).toBe('private, no-store, max-age=0');
   expect(response.headers.get('vary')).toBe('Cookie');
  }
  for(const path of [...playerWrites,...adminWrites]){
   const response=await send(path,'POST');
   expect([path,response.status]).toEqual([path,401]);
  }
 });
 it('allows Player self-access but denies every Admin route without operator link and grants',async()=>{
  const signed=await worker.fetch(new Request(origin+'/api/account/login',{
   method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
   body:JSON.stringify({email,password})
  }),local);
  expect(signed.status).toBe(200);
  const cookie=signed.headers.get('set-cookie')!.split(';')[0];
  for(const path of playerReads.slice(0,3))
   expect([path,(await send(path,'GET',cookie)).status]).toEqual([path,200]);
  for(const path of [...adminReads,...adminWrites]){
   const response=await send(path,adminReads.includes(path)?'GET':'POST',cookie);
   expect([path,response.status]).toEqual([path,403]);
  }
  for(const path of ['/api/player/admin/world','/api/account/admin/world','/api/admin/seasons/history','/api/admin/seasons/history?season=1'])expect((await send(path,'GET',cookie)).status).toBe(404);
  expect((await send('/api/world','GET',cookie)).status).toBe(200);
  expect((await send('/api/world','GET')).status).toBe(200);
 });
 it('preserves strict Origin, cookie and retired legacy Admin failures',async()=>{
  for(const path of ['/api/admin/login','/api/admin/logout','/api/admin/seasons/calendar','/api/admin/seasons/start','/api/admin/seasons/history','/api/admin/seasons/history?season=1']){
   expect((await send(path,'POST')).status).toBe(404);
   expect((await send(path,'GET')).status).toBe(404);
  }
  expect((await send('/api/admin/world','GET',undefined,{Cookie:'fa_admin_local='+('a'.repeat(64))})).status).toBe(401);
  expect((await send('/api/account/login','POST',undefined,{Origin:'https://attacker.invalid'})).status).toBe(403);
  expect((await send('/api/admin/seasons/prepare','POST',undefined,{Origin:'https://attacker.invalid'})).status).toBe(403);
  expect((await send('/api/admin/seasons/prepare','POST',undefined,{Origin:''})).status).toBe(403);
  expect((await send('/api/admin/world','GET',undefined,{Cookie:'fc_player_local=a; fc_player_local=b'})).status).toBe(401);
 });
});

it('enforces Admin read/write and explicit finance read on every inspection route',async()=>{
 const now=Math.floor(Date.now()/1000);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind('inspection-operator',email,'historical-only',now).run();
 await linkExistingAdminOperator(db,{playerAccountId:'boundary-player',legacyAdminId:'inspection-operator',approvedBy:'fixture'},now);
 const signed=await worker.fetch(new Request(origin+'/api/account/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email,password})}),local);
 expect(signed.status).toBe(200);
 const cookie=signed.headers.get('set-cookie')!.split(';')[0],session=await send('/api/admin/session','GET',cookie);
 const csrf=(await session.json() as {csrfToken:string}).csrfToken;
 // Test every static route that previously ignored selectors using valid credentials;
 // every malformed command must fail before performing its domain mutation.
 const beforeMalformed=await db.prepare('SELECT * FROM world_state WHERE id=1').first();
 for(const [path,method] of Object.entries(ADMIN_ROUTE_METHODS))if(requiresGenericAdminQueryGuard(path)){
  const verb=method as 'GET'|'POST';
  expect([path,(await send(path+'?unexpected=1',verb,cookie,{'X-CSRF-Token':csrf})).status]).toEqual([path,422]);
  expect((await send(path+'?unexpected=1',verb)).status).toBe(401);
  if(verb==='POST')expect((await send(path+'?unexpected=1',verb,cookie,{'X-CSRF-Token':'bad'})).status).toBe(403);
 }
 for(const [path,method] of Object.entries(ACCOUNT_ROUTE_METHODS)){
  const verb=method as 'GET'|'POST';
  const malformed=await send(path+'?unexpected=1',verb,cookie,{'X-CSRF-Token':csrf});
  expect([path,malformed.status]).toEqual([path,422]);
  expect(await malformed.json()).toEqual({error:{code:'invalid_account_request'}});
  if(!isPublicAccountCommand(path)){
   expect((await send(path+'?unexpected=1',verb)).status).toBe(401);
   if(verb==='POST')expect((await send(path+'?unexpected=1',verb,cookie,{'X-CSRF-Token':'bad'})).status).toBe(403);
  }
 }
 expect(await db.prepare('SELECT * FROM world_state WHERE id=1').first()).toEqual(beforeMalformed);
 expect((await send('/api/account/session','GET',cookie)).status).toBe(200);
 expect(API_ROUTE_INVENTORY.filter(r=>r.access==='admin'&&requiresGenericAdminQueryGuard(r.path)).every(r=>r.query==='none')).toBe(true);
 const preview=()=>worker.fetch(new Request(origin+'/api/admin/reset/preview',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({scopes:['sporting']})}),local);
 const caps=async()=>await (await send('/api/admin/inspection/access','GET',cookie)).json();
 const matches=await send('/api/admin/matches','GET',cookie);
 expect(matches.status).toBe(200);expect(await matches.json()).toMatchObject({selectedSeason:0,rows:[],nextCursor:null});
 expect(matches.headers.get('cache-control')).toBe('private, no-store, max-age=0');
 expect((await send('/api/admin/matches','POST',cookie)).status).toBe(405);
 expect((await send('/api/admin/matches?status=failed','GET',cookie)).status).toBe(422);
 const financePaths=adminReads.filter(p=>p.startsWith('/api/admin/economy/'));
 expect(await caps()).toEqual({reset:true,economy:false,monitoring:true,audit:true});
 const monitoring=async()=>await send('/api/admin/monitoring','GET',cookie);
 const initialMonitoring=await monitoring();
 expect(initialMonitoring.status).toBe(200);
 expect(initialMonitoring.headers.get('cache-control')).toBe('private, no-store, max-age=0');
 expect(await initialMonitoring.json()).toMatchObject({services:{databaseAccess:'read_verified'},world:{seasonNumber:0}});
 for(const path of financePaths)expect((await send(path,'GET',cookie)).status).toBe(403);
 expect((await send('/api/admin/reset/options','GET',cookie)).status).toBe(200);
 expect((await send('/api/admin/reset/preview','POST',cookie)).status).toBe(403);
 const previewResponse=await preview();expect(previewResponse.status).toBe(200);expect(await previewResponse.json()).toMatchObject({executable:false});
 const world=await db.prepare('SELECT * FROM world_state WHERE id=1').first<{generation:string;revision:number}>();
 const bypass=await worker.fetch(new Request(origin+'/api/admin/world/reset',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':csrf,'Idempotency-Key':'legacy-reset-bypass-0001'},body:JSON.stringify({expectedGeneration:world!.generation,expectedRevision:world!.revision,confirmation:'RESET SEASON 0'})}),local);
 expect(bypass.status).toBe(422);expect(await bypass.json()).toMatchObject({error:{code:'reset_confirmation_required'}});
 expect(await db.prepare('SELECT * FROM world_state WHERE id=1').first()).toEqual(world);
 await db.prepare("INSERT INTO economic_finance_permissions VALUES(?,'read',?,?)").bind('boundary-player','fixture',now).run();
 expect(await caps()).toEqual({reset:true,economy:true,monitoring:true,audit:true});
 for(const path of financePaths){const res=await send(path,'GET',cookie);expect([path,res.status]).toEqual([path,200]);expect(res.headers.get('cache-control')).toContain('no-store');expect((await send(path,'POST',cookie)).status).toBe(405)}
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind('boundary-player').run();
 expect(await caps()).toEqual({reset:false,economy:true,monitoring:true,audit:true});
 const audit=await send('/api/admin/audit','GET',cookie);expect(audit.status).toBe(200);expect(audit.headers.get('cache-control')).toContain('no-store');expect(await audit.json()).toMatchObject({finance:true,rows:[]});
 expect((await send('/api/admin/audit','POST',cookie)).status).toBe(405);
 expect((await send('/api/admin/audit?category=world&category=players','GET',cookie)).status).toBe(422);
 expect((await send('/api/admin/reset/options','GET',cookie)).status).toBe(403);expect((await preview()).status).toBe(403);
 await db.prepare("DELETE FROM economic_finance_permissions WHERE account_id=?").bind('boundary-player').run();
 for(const path of financePaths)expect((await send(path,'GET',cookie)).status).toBe(403);
 expect(await caps()).toEqual({reset:false,economy:false,monitoring:true,audit:true});
 expect((await monitoring()).status).toBe(200);
 expect((await send('/api/admin/matches','GET',cookie)).status).toBe(200);
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.read'").bind('boundary-player').run();
 expect((await monitoring()).status).toBe(403);
 expect((await send('/api/admin/matches','GET',cookie)).status).toBe(403);
 expect((await send('/api/admin/inspection/access','GET',cookie)).status).toBe(403);
 expect(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first()).toMatchObject({n:0});
 expect((await send('/api/admin/reset/execute','POST',cookie)).status).toBe(404);
});
