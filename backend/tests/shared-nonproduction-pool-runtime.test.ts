import {beforeAll,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import worker from '../src/index.ts';
import type {Database} from '../src/database.ts';
const binding=env as any,db=binding.DB as Database;
beforeAll(async()=>{await applyD1Migrations(db,binding.TEST_MIGRATIONS)});
const call=(mode:string,path='/api/account/session')=>{
 const origin=mode==='local'?'http://app.localhost:2000':'https://preview.example.invalid';
 return worker.fetch(new Request(origin+path,{headers:{'CF-Connecting-IP':'192.0.2.10'}}),{...binding,PLAYER_MODE:mode,PLAYER_ORIGIN:origin,PLAYER_TRUSTED_SOURCE:'cloudflare'});
};
it('unbound Preview fails closed while legacy unbound local and Production retain compatibility',async()=>{
 expect((await call('preview','/api/dev/environment')).status).toBe(503);
 expect((await call('preview')).status).toBe(503);
 expect((await call('local')).status).toBe(401);
 expect((await call('production')).status).toBe(401);
});
it('Production-stamped data cannot be opened by local or Preview modes, including anonymous world',async()=>{
 await db.prepare("INSERT INTO account_environment_pool VALUES(1,'production',1)").run();
 expect((await call('production')).status).toBe(401);
 for(const mode of ['local','preview'])for(const path of ['/api/account/session','/api/admin/world','/api/world','/api/competitions/IT-1/seasons/1','/api/calendar/seasons/1/days/1'])expect((await call(mode,path)).status).toBe(503);
});

it('canonical guard rejects retired, invalid or duplicate values and non-Preview pools before dispatch',async()=>{
 const names=['X-FA-Expected-Pool','X-FC-Expected-Pool'];
 const cases:Record<string,string>[]=[{}, {'X-FC-Expected-Pool':'dev-preview'}];
 const forbidden:Record<string,string>[]=names.flatMap(name=>['','production','dev-preview, dev-preview','DEV-PREVIEW'].map(value=>({[name]:value})));
 forbidden.push({'X-FA-Expected-Pool':'dev-preview'},{'X-FA-Expected-Pool':'dev-preview','X-FC-Expected-Pool':'dev-preview'},{'X-FA-Expected-Pool':'dev-preview','X-FC-Expected-Pool':'production'});
 forbidden.push({'X-Future-Expected-Pool':'dev-preview'},{'X-Future-Expected-Pool':'dev-preview','X-FC-Expected-Pool':'dev-preview'});
 for(const headers of [...cases,...forbidden])for(const mode of ['local','production','preview']){
  const valid=cases.includes(headers)&&(Object.keys(headers).length===0||mode==='preview');
  const res=await worker.fetch(new Request('https://preview.example.invalid/not-a-route',{headers}),{...binding,PLAYER_MODE:mode});
  expect(res.status).toBe(valid?404:503);
 }
 for(const headers of [...forbidden,...cases.slice(1)]){
  const poison={...binding,PLAYER_MODE:'production',get DB(){throw Error('guard dispatched')}};
  const res=await worker.fetch(new Request('https://preview.example.invalid/api/dev/environment',{headers}),poison);
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({error:{code:'environment_unavailable'}});
 }
});

it('combined duplicate pool headers cannot bypass the guard on a real login route',async()=>{
 for(const name of ['X-FA-Expected-Pool','X-FC-Expected-Pool']){
  const headers=new Headers({'Content-Type':'application/json'});headers.append(name,'dev-preview');headers.append(name,'dev-preview');
  let reads=0;
  const poison={...binding,PLAYER_MODE:'preview',get DB(){reads++;throw Error('guard dispatched')}};
  const res=await worker.fetch(new Request('https://preview.example.invalid/api/account/login',{method:'POST',headers,body:'{}'}),poison);
  expect(res.status).toBe(503);expect(await res.json()).toEqual({error:{code:'environment_unavailable'}});expect(reads).toBe(0);
 }
});
