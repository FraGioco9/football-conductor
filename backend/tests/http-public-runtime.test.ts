import assert from 'node:assert/strict';
import {test} from 'vitest';
import worker from '../src/index.ts';
import type { Env } from '../src/index.ts';
import {API_ROUTE_INVENTORY} from '../src/api-route-inventory.mjs';

const row = {schema_version:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:0,season_number:0,day:0,phase:'unstarted',password_verifier:'should-not-leak'};
const env: Env = {DB:{prepare: () => ({first: async <T>() => row as T})}};
const fetch = (path:string, opts?:RequestInit, override:Env=env) =>
  worker.fetch(new Request('https://example.invalid'+path,opts),override);

test('public endpoint returns only validated world with no-store response', async () => {
  const response=await fetch('/api/world');
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control')??'',/no-store/);
  const body=await response.json() as Record<string,unknown>;
  assert.deepEqual(body,{world:{schemaVersion:1,generation:row.generation,revision:0,seasonNumber:0,day:0,phase:'unstarted'}});
  assert.doesNotMatch(JSON.stringify(body),/password|session|verifier/);
});
test('unavailable or invalid database fails closed and never fabricates Season 0', async () => {
  for(const missing of [{}, {DB:{prepare:()=>({first:async()=>null})}}] as Env[]){
    const response=await fetch('/api/world',undefined,missing);
    assert.equal(response.status,503);
    assert.deepEqual(await response.json(),{error:{code:'world_unavailable'}});
  }
});
test('no mutating or unauthenticated admin route is enabled', async () => {
  for(const path of ['/api/admin','/api/admin/session','/api/admin/prepare']){
    const response=await fetch(path,{method:'POST',body:'{}',headers:{'Content-Type':'application/json'}});
    assert.equal(response.status,path==='/api/admin/session'?405:404);
  }
  assert.equal((await fetch('/api/world',{method:'POST'})).status,405);
  assert.equal((await fetch('/api/random')).status,404);
});

test('anonymous public world does not depend on unified Player configuration or cookie state',async()=>{
 const plain=await fetch('/api/world');
 const withInvalidPlayerCookie=await fetch('/api/world',{headers:{Cookie:'fc_player_local=invalid-session'}});
 const withOldAdminCookie=await fetch('/api/world',{headers:{Cookie:'fa_admin_local=obsolete'}});
 assert.equal(plain.status,200);
 assert.equal(withInvalidPlayerCookie.status,200);
 assert.equal(withOldAdminCookie.status,200);
 assert.deepEqual(await plain.json(),await withInvalidPlayerCookie.json());
 assert.deepEqual(await withOldAdminCookie.json(),{world:{schemaVersion:1,generation:row.generation,revision:0,seasonNumber:0,day:0,phase:'unstarted'}});
 assert.equal((await fetch('/api/account/session')).status,503);
 assert.equal((await fetch('/api/world')).status,200);
});

test('#858 public Profile projects only a valid current username and rejects other selectors',async()=>{
 const queries:string[]=[],args:unknown[][]=[];
 const db={prepare:(sql:string)=>{queries.push(sql);return {bind:(...values:unknown[])=>{args.push(values);return {first:async()=>values[0]==='agent01'?{username:'Agent01',email:'private@example.invalid',id:'private-id',city:'Private'}:null}}}},batch:async()=>{throw Error('read only')}};
 const testEnv={DB:db} as unknown as Env;
 const response=await fetch('/api/profiles/agent01',{headers:{Cookie:'private=ignored'}},testEnv);
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{username:'Agent01'});
 assert.match(response.headers.get('cache-control')??'',/no-store/);
 assert.match(queries[0],/^SELECT username FROM player_accounts WHERE username=\? COLLATE NOCASE AND status='active' AND email_verified_at IS NOT NULL$/);
 assert.deepEqual(args,[['agent01']]);
 assert.equal((await fetch('/api/profiles/unknown',undefined,testEnv)).status,404);
 assert.equal((await fetch('/api/profiles/Agent01?email=x',undefined,testEnv)).status,422);
 assert.equal((await fetch('/api/profiles/Agent01',{method:'POST'},testEnv)).status,405);
 assert.equal((await fetch('/api/profiles/ab',undefined,testEnv)).status,404);
 assert.equal((await fetch('/api/profiles/Agent01',undefined,{})).status,503);
});

test('retired club season overview is not a Worker route and never touches the database',async()=>{
 const neverDb={DB:{prepare:()=>{throw Error('retired route must not query D1')}}} as unknown as Env;
 for(const method of ['GET','POST'])for(const path of ['/api/clubs/IT-1/seasons/1/overview','/api/clubs/IT-1/seasons/1/overview?season=2']){
  const response=await fetch(path,{method},neverDb);
  assert.equal(response.status,404);
  assert.deepEqual(await response.json(),{error:{code:'not_found'}});
 }
});

test('canonical API inventory has real Worker dispatch and denies unsupported methods',async()=>{
 for(const route of API_ROUTE_INVENTORY){
  // DELETE is unsupported on all listed resources; route method guard runs
  // before authenticated or sporting reads, without performing a mutation.
  const response=await fetch(route.example,{method:'DELETE'});
  assert.equal(response.status,405,route.path);
 }
});

test('public World rejects query selectors before database reads',async()=>{
 const neverDb={DB:{prepare:()=>{throw Error('invalid world query must not read database')}}} as unknown as Env;
 for(const path of ['/api/world?extra=1','/api/world?season=1','/api/world?denomination=cc2']){
  const response=await fetch(path,undefined,neverDb);assert.equal(response.status,422,path);
  assert.deepEqual(await response.json(),{error:{code:'invalid_public_request'}});
 }
});
