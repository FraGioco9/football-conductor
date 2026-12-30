import type {Database} from '../src/database.ts';
import {beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import worker from '../src/index.ts';
import {hashPassword} from '../src/passwords.ts';

const binding=env as any,db=binding.DB as Database,origin='http://localhost:2000';
const configured={...binding,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
const password='synthetic-player-password-2026';
let verifier:string;

function request(path:string,body?:unknown,headers:Record<string,string>={},method=body===undefined?'GET':'POST'){
 return worker.fetch(new Request(origin+path,{
  method,
  headers:{Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},
  body:body===undefined?undefined:JSON.stringify(body)
 }),configured);
}
const cookie=(response:Response)=>response.headers.get('set-cookie')!.split(';')[0];
const login=(email:string)=>request('/api/account/login',{email,password});

beforeAll(async()=>{
 await applyD1Migrations(db,binding.TEST_MIGRATIONS);
 verifier=await hashPassword(password);
});

beforeEach(async()=>{
 await db.batch([
  db.prepare('DELETE FROM account_recent_searches'),
  db.prepare('DELETE FROM player_sessions'),
  db.prepare('DELETE FROM player_accounts'),
  db.prepare('DELETE FROM player_auth_throttles')
 ]);
 await db.batch([
  db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
   .bind('player-1','player1@example.invalid',verifier,1,100,'active',100,100),
  db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
   .bind('player-2','player2@example.invalid',verifier,1,100,'active',100,100)
 ]);
});

describe('SEARCH-02 per-account recent searches Worker+D1 runtime',()=>{
 it('requires authentication and CSRF, enforces max 5 items, deduplicates, and isolates accounts',async()=>{
  expect((await request('/api/account/recent-searches')).status).toBe(401);
  expect((await request('/api/account/recent-searches/record',{href:'/dashboard',kind:'page',label:'Dashboard'})).status).toBe(401);

  const signed1=await login('player1@example.invalid');
  const cookie1=cookie(signed1);
  const initial=await request('/api/account/recent-searches',undefined,{Cookie:cookie1});
  expect(initial.status).toBe(200);
  const csrf1=initial.headers.get('X-CSRF-Token')!;
  expect(csrf1).toBeTruthy();
  expect(await initial.json()).toEqual({items:[],csrfToken:csrf1});

  // Missing CSRF must fail.
  expect((await request('/api/account/recent-searches/record',{href:'/dashboard',kind:'page',label:'Dashboard'},{Cookie:cookie1})).status).toBe(403);

  // Record 6 distinct items -> keeps only the 5 most recent.
  const entries=[
   {href:'/dashboard',kind:'page',label:'Dashboard',meta:'',mediaKey:''},
   {href:'/clubs/it/1/overview',kind:'club',label:'Club One',meta:'Milan · IT',mediaKey:'IT-1'},
   {href:'/players/42',kind:'player',label:'Marco Rossi',meta:'',mediaKey:'42'},
   {href:'/competitions/it-1/standings',kind:'division',label:'Serie Maggiore',meta:'Italy',mediaKey:'IT-1'},
   {href:'/competitions/int-1/standings',kind:'cup',label:'Sovereign Cup',meta:'',mediaKey:'int-1'},
   {href:'/calendar',kind:'page',label:'Calendar',meta:'',mediaKey:''}
  ];
  for(const item of entries){
   const res=await request('/api/account/recent-searches/record',item,{Cookie:cookie1,'X-CSRF-Token':csrf1});
   expect(res.status).toBe(200);
  }
  const afterSix=await (await request('/api/account/recent-searches',undefined,{Cookie:cookie1})).json() as {items:Array<{href:string}>};
  expect(afterSix.items.length).toBe(5);
  expect(afterSix.items.some(i=>i.href==='/dashboard')).toBe(false);
  expect(afterSix.items[0].href).toBe('/calendar');

  // Re-recording an existing item moves it to the top without duplicating.
  const bumped=await (await request('/api/account/recent-searches/record',entries[1],{Cookie:cookie1,'X-CSRF-Token':csrf1})).json() as {items:Array<{href:string}>};
  expect(bumped.items.length).toBe(5);
  expect(bumped.items[0].href).toBe('/clubs/it/1/overview');

  // Account 2 is completely isolated.
  const signed2=await login('player2@example.invalid');
  const cookie2=cookie(signed2);
  const acc2=await (await request('/api/account/recent-searches',undefined,{Cookie:cookie2})).json() as {items:unknown[]};
  expect(acc2.items).toEqual([]);

  // Single remove and clearAll work.
  const removed=await (await request('/api/account/recent-searches/remove',{href:'/clubs/it/1/overview'},{Cookie:cookie1,'X-CSRF-Token':csrf1})).json() as {items:Array<{href:string}>};
  expect(removed.items.length).toBe(4);
  expect(removed.items.some(i=>i.href==='/clubs/it/1/overview')).toBe(false);

  const cleared=await (await request('/api/account/recent-searches/remove',{clearAll:true},{Cookie:cookie1,'X-CSRF-Token':csrf1})).json() as {items:unknown[]};
  expect(cleared.items).toEqual([]);
 });

 it('rejects invalid or privileged destinations and malformed media keys',async()=>{
  const signed=await login('player1@example.invalid');
  const cookie1=cookie(signed);
  const csrf=(await request('/api/account/recent-searches',undefined,{Cookie:cookie1})).headers.get('X-CSRF-Token')!;

  for(const bad of [
   {href:'/admin',kind:'page',label:'Admin'},
   {href:'https://evil.example/',kind:'page',label:'Evil'},
   {href:'/clubs/it/999/overview',kind:'club',label:'Bad Club',mediaKey:'IT-999'},
   {href:'/clubs/it/1/overview',kind:'club',label:'Bad Key',mediaKey:'../secret'},
   {href:'/players/1',kind:'player',label:'Bad Media',mediaKey:'abc'},
   {href:'/dashboard',kind:'page',label:''}
  ]){
   const res=await request('/api/account/recent-searches/record',bad,{Cookie:cookie1,'X-CSRF-Token':csrf});
   expect(res.status).toBe(422);
  }
 });
});
