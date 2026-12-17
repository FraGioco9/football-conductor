import {beforeAll,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {handleAdmin} from '../src/http-admin.ts';
import {readWorld} from '../src/world-repository.ts';
import {seedSignedTestTerm} from './fixtures/signed-contracts.ts';
import type {Database} from '../src/database.ts';

const bindings=env as any,db=bindings.DB as Database;
const origin='http://app.localhost:2000',now=Math.floor(Date.now()/1000);
const actor='contract-test-operator',email='contracts@example.invalid',token='9'.repeat(64);
const draftId='00000000-0000-4000-8000-000000000029';
let csrf='',accountId='',generation='',revision=0;
const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
async function call(method:'GET'|'POST'|'PUT',path:string,payload?:unknown,csrfOverride?:string){
 const response=await handleAdmin(new Request(origin+'/api/admin/contracts'+path,{
  method,headers:{Cookie:'fc_player_local='+token,Origin:origin,
   ...(method==='POST'?{'Content-Type':'application/json','X-CSRF-Token':csrfOverride??csrf}:{})},
  body:method==='POST'?JSON.stringify(payload):undefined
 }),service);
 return {status:response.status,data:await response.json() as any,headers:response.headers};
}
// Separate disposable Worker/D1 file: immutable contract records must not be reset between tests.
beforeAll(async()=>{
 await applyD1Migrations(db,bindings.TEST_MIGRATIONS);
 await clearTestWorld(db);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)')
  .bind(actor,email,'fixture-no-login',now-100).run();
 ({csrf,playerId:accountId}=await seedUnifiedAdminHttp(db,actor,email,now,token));
 const world=await readWorld(db);generation=world.generation;revision=world.revision;
 await db.prepare(`INSERT INTO player_generation_drafts
  (id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
  .bind(draftId,generation,0,accountId,'{}','[]',3,'contracts-test','committed',now-100,now+100,now-50).run();
 for(const id of [1,2,3]){
  const payload={id,first_name:'First'+id,last_name:'Last'+id,
   display_name:'First'+id+' Last'+id,career_status:'active',initial_age:18,development_aptitude:70};
  await db.prepare(`INSERT INTO generated_players
   (id,batch_id,world_generation,entry_season,payload_json,created_at)
   VALUES(?,?,?,?,?,?)`).bind(id,draftId,generation,0,JSON.stringify(payload),now-10).run();
 }
 await seedSignedTestTerm(db,generation,1,'IT-1',0,now,'admin-contract-fixture');
});
it('returns protected, paginated signed-term inspection and canonical club labels',async()=>{
 const res=await call('GET','?page=1');
 expect(res.status).toBe(200);
 expect(res.data).toMatchObject({count:3,page:1,pageSize:50,totalPages:1,worldGeneration:generation,worldRevision:revision});
 expect(res.data.players).toEqual([
  {id:1,canPrepareContract:false,name:'First1 Last1',clubKey:'IT-1',secondary_positions:[],contract:{id:expect.any(Number),annualSalaryCc:125000,durationSeasons:1,startTick:0,endTick:56,signedAt:new Date(now*1000).toISOString()}},
  {id:2,canPrepareContract:true,name:'First2 Last2',clubKey:null,secondary_positions:[],contract:null},
  {id:3,canPrepareContract:true,name:'First3 Last3',clubKey:null,secondary_positions:[],contract:null}
 ]);
 expect(res.data.clubs).toHaveLength(320);
 expect(res.data.ccDenomination).toBe('cc-denomination-v2');
 const cc=await call('GET','?page=1&denomination=cc2');
 expect(cc.status).toBe(422);
 expect((await call('GET','?playerId=2&denomination=cc2')).status).toBe(422);
 for(const query of ['?denomination=arc2','?denomination=arc1','?denomination=cc2&denomination=cc2','?denomination=%63c2'])expect((await call('GET',query)).status).toBe(422);
 expect(JSON.stringify(res.data)).not.toMatch(/development_aptitude|initial_age|batch_id|seed|csrfToken|signing_key|signed_mandate_id/);
 expect(res.headers.get('cache-control')).toContain('private');
 expect((await call('GET','?playerId=2')).data.players[0].contract).toBeNull();
 expect((await call('GET','?playerId=99')).status).toBe(404);
});


it('RC_RUNTIME_RESET: standalone contracts reset preserves unrelated rows and fails closed',async()=>{
 const send=async(path:string,payload:unknown,csrfOverride=csrf,mode='local',cookie=token,requestOrigin=origin)=>{
  const response=await handleAdmin(new Request(origin+path,{
   method:'POST',headers:{Cookie:'fc_player_local='+cookie,Origin:requestOrigin,'Content-Type':'application/json','X-CSRF-Token':csrfOverride},
   body:JSON.stringify(payload)
  }),{...service,PLAYER_MODE:mode});
  return {status:response.status,data:await response.json() as any};
 };
 const preview=async(scopes=['contracts'])=>(await send('/api/admin/reset/preview',{scopes})).data;
 const input=(p:any)=>({confirmation:p.confirmation,expectedGeneration:p.world.generation,expectedRevision:p.world.revision,expiresAt:p.expiresAt,previewToken:p.previewToken});
 const reset=(p:any,csrfOverride=csrf,mode='local',cookie=token,requestOrigin=origin)=>send('/api/admin/contracts/reset',p,csrfOverride,mode,cookie,requestOrigin);
 const schema=(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all<{name:string}>()).results;
 const retained=schema.map(x=>x.name).filter(n=>n!=='player_signed_contracts');
 // Auth refreshes last_seen_at on each request; all other session fields and rows are compared.
 const snapshot=async(names:string[])=>Object.fromEntries(await Promise.all(names.map(async name=>{
  const rows=(await db.prepare('SELECT * FROM "'+name+'"').all()).results;
  return [name,(name==='player_sessions'?rows.map(r=>({...r,last_seen_at:0})):rows).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))];
 })));
 const all=()=>snapshot([...retained,'player_signed_contracts']);
 const before=await all();
 expect(before.generated_players).toHaveLength(3);
 expect(before.player_signed_contracts).toHaveLength(1);
 expect(await preview(['contracts','sporting'])).toMatchObject({executable:false,blockers:['contract_reset_select_contracts_only']});
 expect(await preview(['contracts','players'])).toMatchObject({executable:false,blockers:['player_reset_select_players_only']});
 expect(await preview(['contracts','economy'])).toMatchObject({executable:false});
 const first=await preview();
 expect(first).toMatchObject({executable:true,confirmation:'RESET CONTRACTS',counts:{player_signed_contracts:1,generated_players:3}});
 expect((await reset({confirmation:'RESET CONTRACTS'})).status).toBe(422);
 for(const res of [await reset({...input(first),confirmation:'wrong'}),await reset({...input(first),previewToken:'0'.repeat(64)}),
  await reset({...input(first),expiresAt:1}),await reset(input(first),'invalid'),await reset(input(first),csrf,'production'),
  await reset(input(first),csrf,'local','0'.repeat(64)),await reset(input(first),csrf,'local',token,'https://example.invalid')])
  expect(res.status).toBeGreaterThanOrEqual(400);
 expect(await all()).toEqual(before);
 // A second test term changes the signed inventory without changing the world.
 await seedSignedTestTerm(db,generation,2,'IT-2',0,now,'rc-second-fixture');
 expect((await reset(input(first))).data).toEqual({error:{code:'stale_reset_preview'}});
 // A canonical signing receipt, even with no physical FK, blocks both preview
 // and execution of a previously valid token. Preserve the receipt until test cleanup.
 const prior=await preview();
 await db.prepare("INSERT INTO admin_operations(id,generation,idempotency_key,request_hash,account_id,command,expected_revision,resulting_revision,outcome_json,created_at) VALUES(?,?,?,?,?,'sign-initial-ai-contract-v1',0,1,'{}',?)")
  .bind('rc-audit-fixture',generation,'rc-audit-fixture','a'.repeat(64),actor,now).run();
 const audited=await all();
 expect(await preview()).toMatchObject({executable:false,blockers:['contract_reset_evidence']});
 expect(await reset(input(prior))).toEqual({status:409,data:{error:{code:'contract_reset_evidence'}}});
 expect(await all()).toEqual(audited);
 await db.prepare("DELETE FROM admin_operations WHERE id='rc-audit-fixture'").run();
 // A represented player is protected even when the inserted test term itself
 // was AI-signed. An unrelated mandate is retained, not reset.
 await db.prepare("INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(2,?,?,0,?,'rc-protected-mandate')")
  .bind(generation,accountId,now*1000).run();
 expect(await preview()).toMatchObject({executable:false,blockers:['contract_history_protected']});
 expect(await reset(input(prior))).toEqual({status:409,data:{error:{code:'contract_history_protected'}}});
 await db.batch([db.prepare('INSERT INTO player_reset_permit(id) VALUES(1)'),db.prepare("DELETE FROM player_agent_mandates WHERE acquisition_key='rc-protected-mandate'"),db.prepare('DELETE FROM player_reset_permit WHERE id=1')]);
 await db.prepare("INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(3,?,?,0,?,'rc-retained-mandate')")
  .bind(generation,accountId,now*1000).run();
 const latest=await preview();
 expect(latest).toMatchObject({executable:true,counts:{player_signed_contracts:2,player_agent_mandates:1}});
 // A restrictive FK on the last row aborts the entire batch, including permit.
 await db.prepare('CREATE TABLE rc_runtime_protected(contract_id INTEGER REFERENCES player_signed_contracts(id) ON DELETE RESTRICT)').run();
 await db.prepare('INSERT INTO rc_runtime_protected SELECT MAX(id) FROM player_signed_contracts').run();
 const beforeFailure=await all();
 const sequence=await db.prepare('SELECT * FROM sqlite_sequence ORDER BY name').all();
 expect(await reset(input(latest))).toEqual({status:409,data:{error:{code:'contract_reset_blocked'}}});
 expect(await all()).toEqual(beforeFailure);
 expect((await db.prepare('SELECT * FROM rc_runtime_protected').all()).results).toHaveLength(1);
 expect((await db.prepare('SELECT * FROM player_reset_permit').all()).results).toEqual([]);
 await db.prepare('DROP TABLE rc_runtime_protected').run();
 const keep=await snapshot(retained);
 // The financial/contract dependencies must remain guarded at execution as well.
 const receipt=await reset(input(latest));
 expect(receipt).toEqual({status:200,data:{reset:true,deletedContracts:2}});
 expect(await snapshot(retained)).toEqual(keep);
 expect((await db.prepare('SELECT * FROM sqlite_sequence ORDER BY name').all()).results).toEqual(sequence.results);
 expect((await db.prepare('SELECT * FROM player_signed_contracts').all()).results).toEqual([]);
 expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
 expect((await reset(input(latest))).data).toEqual({error:{code:'stale_reset_preview'}});
 expect(await preview()).toMatchObject({executable:true,counts:{generated_players:3,player_signed_contracts:0}});
 // Restore the pre-existing runtime fixture for the independent RP regression.
 await seedSignedTestTerm(db,generation,1,'IT-1',0,now,'admin-contract-fixture');
 console.log('RC_RUNTIME_RESET '+JSON.stringify({contracts:2,playersPreserved:3,retainedTables:retained.length,mandatesPreserved:1,sequencePreserved:true,signingReceiptBlocked:true,representationBlocked:true,rollback:true,stalePreview:true,localOnly:true}));
});

it('RP_RUNTIME_RESET: authenticated local reset deletes only players and contracts, with atomic rollback',async()=>{
 const reset=async(payload:unknown={confirmation:'RESET PLAYERS'},csrfOverride=csrf,mode='local',cookie=token)=>{
  const response=await handleAdmin(new Request(origin+'/api/admin/players/reset',{
   method:'POST',headers:{Cookie:'fc_player_local='+cookie,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':csrfOverride},
   body:JSON.stringify(payload)
  }),{...service,PLAYER_MODE:mode});
  return {status:response.status,data:await response.json() as any};
 };
 const preview=async(scopes=['players'])=>{
  const response=await handleAdmin(new Request(origin+'/api/admin/reset/preview',{
   method:'POST',headers:{Cookie:'fc_player_local='+token,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':csrf},
   body:JSON.stringify({scopes})
  }),service);
  expect(response.status).toBe(200);
  return await response.json() as any;
 };
 const tables=['world_state','player_accounts','admin_accounts','account_permissions','club_license_state','economic_accounts','economic_control','economic_transactions','economic_entries','seasons','season_calendars','player_generation_drafts'];
 const snapshot=async(names:string[])=>Object.fromEntries(await Promise.all(names.map(async name=>[name,(await db.prepare('SELECT * FROM '+name).all()).results.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))])));
 // Use the shared beforeAll fixture, independent of test execution order.
 const owned=['generated_players','player_signed_contracts','player_agent_mandates','player_portrait_profiles','player_market_values','player_progression_state','player_career_milestones'];
 const before=await snapshot(owned),retained=await snapshot(tables);
 expect(before.generated_players).toHaveLength(3);
 expect(before.player_signed_contracts).toHaveLength(1);
 expect(await preview()).toMatchObject({scopes:['players'],executable:true,confirmation:'RESET PLAYERS',counts:{generated_players:3,player_signed_contracts:1}});
 expect(await preview(['players','contracts'])).toMatchObject({executable:false,confirmation:null,blockers:['player_reset_select_players_only']});
 // Reproduce the actual shared DEV symptom in disposable D1 only.
 await db.prepare('DROP TABLE player_reset_permit').run();
 expect(await preview()).toMatchObject({executable:false,confirmation:null,blockers:['player_reset_migration_0065_missing']});
 expect(await reset()).toEqual({status:409,data:{error:{code:'player_reset_migration_0065_missing'}}});
 expect(await snapshot(owned)).toEqual(before);
 expect(await snapshot(tables)).toEqual(retained);
 await db.prepare('CREATE TABLE player_reset_permit (id INTEGER PRIMARY KEY CHECK(id=1))').run();
 expect(await preview()).toMatchObject({executable:true,confirmation:'RESET PLAYERS'});
 console.log('RP_DEV_DIAGNOSTICS '+JSON.stringify({mixedScope:true,missing0065:true,missing0065DirectPost:true,unchanged:true}));
 expect((await reset({confirmation:'wrong'})).status).toBe(422);
 expect((await reset(undefined,'invalid')).status).toBeGreaterThanOrEqual(400);
 expect((await reset(undefined,csrf,'production')).status).toBeGreaterThanOrEqual(400);
 expect((await reset(undefined,csrf,'local','0'.repeat(64))).status).toBeGreaterThanOrEqual(400);
 expect(await snapshot(owned)).toEqual(before);
 // Synthetic external restrictive FK: failure after the signed contract delete.
 await db.prepare('CREATE TABLE rp_runtime_protected(player_id INTEGER REFERENCES generated_players(id) ON DELETE RESTRICT)').run();
 await db.prepare('INSERT INTO rp_runtime_protected VALUES(1)').run();
 expect(await reset()).toMatchObject({status:409,data:{error:{code:'player_reset_blocked'}}});
 expect(await snapshot(owned)).toEqual(before);
 expect(await snapshot(tables)).toEqual(retained);
 expect((await db.prepare('SELECT * FROM player_reset_permit').all()).results).toEqual([]);
 expect((await db.prepare('SELECT * FROM rp_runtime_protected').all()).results).toEqual([{player_id:1}]);
 await db.prepare('DROP TABLE rp_runtime_protected').run();
 expect(await reset()).toEqual({status:200,data:{reset:true}});
 const after=await snapshot(owned);
 for(const rows of Object.values(after))expect(rows).toEqual([]);
 expect(await snapshot(tables)).toEqual(retained);
 expect((await db.prepare('SELECT * FROM player_reset_permit').all()).results).toEqual([]);
 expect(await preview()).toMatchObject({counts:{generated_players:0,player_signed_contracts:0}});
 expect(await reset()).toEqual({status:200,data:{reset:true}});
 console.log('RP_RUNTIME_RESET',JSON.stringify({players:3,contracts:1,rollback:true,retainedTables:tables.length,emptyRepeat:true,localOnly:true}));
});
