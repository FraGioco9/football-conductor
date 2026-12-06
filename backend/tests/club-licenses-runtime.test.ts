import {beforeAll,it,expect} from 'vitest';
import {measureApiResponse} from './fixtures/api-response-evidence.ts';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {clearTestWorld} from './fixtures/test-world.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {handlePlayer} from '../src/http-player.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
import {playerCsrfFor} from '../src/player-auth.ts';
import {licenseInboxStatements} from '../src/inbox.ts';
import {handleAdmin} from '../src/http-admin.ts';
import type {Database,Statement} from '../src/database.ts';

const binding=env as any,db=binding.DB as Database;
// Disposable local Worker diagnostics. Keep SQL/exception details out of the
// HTTP response, never log bind values, do not retry failed mutations or
// weaken the original status assertion. D1 receives only native statements.
function traceFixtureDatabase(native:Database,failures:string[]):Database{
 const statements=new WeakMap<Statement,{native:Statement;label:string}>();
 const label=(sql:string)=>sql.replace(/\s+/g,' ').slice(0,200);
 function describe(error:unknown){return error instanceof Error?error.message:String(error)}
 function sync<T>(stage:string,action:()=>T):T{
  try{return action()}catch(error){failures.push(stage+': '+describe(error));throw error}
 }
 async function checked<T>(stage:string,action:()=>Promise<T>):Promise<T>{
  try{return await action()}catch(error){failures.push(stage+': '+describe(error));throw error}
 }
 function wrap(statement:Statement,name:string):Statement{
  const result:Statement={
   bind:(...values)=>wrap(sync('bind '+name,()=>statement.bind(...values)),name),
   first:<T=Record<string,unknown>>()=>checked('first '+name,()=>statement.first<T>()),
   run:<T=Record<string,unknown>>()=>checked('run '+name,()=>statement.run<T>()),
   all:<T=Record<string,unknown>>()=>checked('all '+name,()=>statement.all<T>())
  };
  statements.set(result,{native:statement,label:name});return result;
 }
 return {
  prepare(sql){return wrap(sync('prepare '+label(sql),()=>native.prepare(sql)),label(sql))},
  batch(items){
   const unwrapped=items.map(item=>statements.get(item));
   if(unwrapped.some(item=>!item))throw new Error('Unexpected non-fixture statement');
   return checked('batch '+unwrapped.map((item,index)=>index+':'+item!.label).join(' | '),()=>native.batch(unwrapped.map(item=>item!.native)));
  }
 };
}

const origin='http://app.localhost:2000';
const now=Math.floor(Date.now()/1000);
const actorId='license-admin-fixture',email='license-admin@example.invalid',token='b'.repeat(64);
let csrf='',accountId='';
const service={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
async function call(method:'GET'|'POST'|'PUT',path='',body?:unknown,csrfOverride?:string){
 const response=await handleAdmin(new Request(origin+'/api/admin/club-licenses'+path,{
  method,headers:{Cookie:'fa_player_local='+token,Origin:origin,...(method==='POST'
   ?{'Content-Type':'application/json','X-CSRF-Token':csrfOverride??csrf}:{})},
  body:method==='POST'?JSON.stringify(body):undefined
 }),service);
 if(method==='GET')await measureApiResponse(response,'/api/admin/club-licenses'+path,false,'local-D1-320-clubs',true);
 return {status:response.status,data:await response.json() as any};
}
beforeAll(async()=>{
 await applyD1Migrations(db,binding.TEST_MIGRATIONS);
 await clearTestWorld(db);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)')
  .bind(actorId,email,'test-fixture',now-100).run();
 ({csrf,playerId:accountId}=await seedUnifiedAdminHttp(db,actorId,email,now,token));
});
it('protects license list, validates commands, and logs assign/revoke with optimistic versions',async()=>{
 const anon=await handleAdmin(new Request(origin+'/api/admin/club-licenses'),service);
 expect(anon.status).toBe(401);
 expect((await call('PUT')).status).toBe(405);
 expect((await call('GET','?bad=1')).status).toBe(422);
 const original=await call('GET');
 expect(original.status).toBe(200);
 expect(original.data.clubs).toHaveLength(320);
 expect(original.data.history).toEqual([]);
 const search=await call('GET','/accounts?q=license-admin');
 expect(search.status).toBe(200);
 expect(search.data.accounts).toContainEqual({id:accountId,email});
 expect((await call('GET','/accounts?q=a')).status).toBe(422);
 const command={clubKey:'IT-1',accountId,expectedAccountId:null,expectedVersion:0};
 expect((await call('POST','',command,'bad')).status).toBe(403);
 expect((await call('POST','',{...command,clubKey:'it-1'})).status).toBe(422);
 expect((await call('POST','',{...command,accountId:'missing'})).status).toBe(422);
 expect((await call('POST','',{...command,expectedVersion:1})).status).toBe(409);
 expect((await call('POST','',command)).data).toMatchObject({action:'assign',version:1});
 expect((await call('POST','',command)).status).toBe(409);
 const revoke={clubKey:'IT-1',accountId:null,expectedAccountId:accountId,expectedVersion:1};
 expect((await call('POST','',revoke)).data).toMatchObject({action:'revoke',version:2});
 expect((await call('POST','',command)).status).toBe(409);
 const latest=await call('GET');
 expect(latest.data.clubs.find((c:any)=>c.clubKey==='IT-1')).toMatchObject({accountId:null,version:2});
 expect(latest.data.history).toHaveLength(2);
 const eventId=latest.data.history[0].id;
 const inbox=async(path='',body?:unknown,authToken=token,csrfToken=csrf)=>{
  const response=await handlePlayer(new Request(origin+'/api/account/inbox'+path,{
   method:body===undefined?'GET':'POST',
   headers:{Origin:origin,Cookie:'fa_player_local='+authToken,...(body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrfToken})},
   body:body===undefined?undefined:JSON.stringify(body)
  }),service);
  return {status:response.status,data:await response.json() as any,cache:response.headers.get('Cache-Control')};
 };
 expect((await inbox('',undefined,'')).status).toBe(401);
 const initial=await inbox('?limit=1');
 expect(initial.status).toBe(200);
 expect(initial.cache).toContain('no-store');
 expect(initial.data.unreadCount).toBe(2);
 const projection=async(path:string,authToken=token)=>handlePlayer(new Request(origin+path,{headers:{Cookie:'fa_player_local='+authToken}}),service);
 expect(await (await projection('/api/account/permissions')).json()).toMatchObject({inboxUnreadCount:2});
 expect(await (await projection('/api/account/session')).json()).toMatchObject({inboxUnreadCount:2});
 expect(initial.data.messages).toHaveLength(1);
 expect(initial.data.nextCursor).toBeTruthy();
 const next=await inbox('?limit=1&cursor='+encodeURIComponent(initial.data.nextCursor));
 expect(next.data.messages).toHaveLength(1);
 const all=[initial.data.messages[0],next.data.messages[0]];
 expect(all.map(m=>m.templateKey).sort()).toEqual(['license.assigned','license.revoked']);
 expect(all.every(m=>m.sender.kind==='system'&&m.payload.clubKey==='IT-1'&&m.readAt===null)).toBe(true);
 expect(JSON.stringify(all)).not.toContain(email);
 expect(JSON.stringify(all)).not.toContain(accountId);
 expect((await inbox('?filter=all&filter=unread')).status).toBe(422);
 const id=all[0].id;
 expect((await inbox('/'+id)).data.message.readAt).toBeNull();
 expect((await inbox('/'+id+'/read',{read:true},token,'bad')).status).toBe(403);
 const read=await inbox('/'+id+'/read',{read:true});
 expect(read.status).toBe(200);
 expect(read.data.unreadCount).toBe(1);
 expect(await (await projection('/api/account/permissions')).json()).toMatchObject({inboxUnreadCount:1});
 expect(read.data.message.readAt).toBeGreaterThanOrEqual(read.data.message.createdAt);
 expect((await inbox('/'+id+'/read',{read:true})).data.message.readAt).toBe(read.data.message.readAt);
 expect((await inbox('?filter=unread')).data.messages).toHaveLength(1);
 expect((await inbox('/'+id+'/read',{read:false})).data.unreadCount).toBe(2);
 const other='inbox-other-fixture',otherToken='c'.repeat(64),otherCsrf=await playerCsrfFor(otherToken);
 await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .bind(other,'inbox-other@example.invalid','fixture',1,now-100,'active',now-100,now-100).run();
 await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)')
  .bind(await digestOpaqueToken(otherToken),other,1,await digestOpaqueToken(otherCsrf),now-100,now-10,now+3600).run();
 expect((await inbox('',undefined,otherToken,otherCsrf)).data.messages).toEqual([]);
 expect(await (await projection('/api/account/permissions',otherToken)).json()).toMatchObject({inboxUnreadCount:0});
 expect((await inbox('/'+id,undefined,otherToken,otherCsrf)).status).toBe(404);
 expect((await inbox('/'+id+'/read',{read:true},otherToken,otherCsrf)).status).toBe(404);
 const receipt=latest.data.history[0];
 await db.batch(licenseInboxStatements(db,{id:eventId,clubKey:'IT-1',oldAccountId:accountId,newAccountId:null,now:receipt.occurredAt}));
 expect((await inbox()).data.messages).toHaveLength(2);
 const assignAgain={clubKey:'IT-1',accountId,expectedAccountId:null,expectedVersion:2};
 expect((await call('POST','',assignAgain)).status).toBe(200);
 const replace={clubKey:'IT-1',accountId:other,expectedAccountId:accountId,expectedVersion:3};
 expect((await call('POST','',replace)).data.action).toBe('replace');
 expect((await inbox('',undefined,otherToken,otherCsrf)).data.messages[0].templateKey).toBe('license.assigned');
 expect((await inbox()).data.messages).toHaveLength(4);
 expect((await call('POST','',{clubKey:'IT-1',accountId:null,expectedAccountId:other,expectedVersion:4})).status).toBe(200);
 // #855: deny inactive catalogue clubs and second licenses, and cancel a pending
 // invitation atomically with custody revocation and recipient-only delivery.
 expect((await call('POST','',{clubKey:'IT-40',accountId,expectedAccountId:null,expectedVersion:0})).status).toBe(403);
 expect((await call('POST','',{clubKey:'IT-1',accountId,expectedAccountId:null,expectedVersion:5})).status).toBe(200);
 expect((await call('POST','',{clubKey:'IT-2',accountId,expectedAccountId:null,expectedVersion:0})).status).toBe(409);
 await db.prepare("UPDATE player_accounts SET username='coach_fixture' WHERE id=?").bind(other).run();
 const offerCall=async(path:string,body?:unknown,authToken=token,csrfToken=csrf,key=crypto.randomUUID())=>{
  const failures:string[]=[];
  const response=await handlePlayer(new Request(origin+'/api/account/club-roles/invitations'+path,{method:body===undefined?'GET':'POST',
   headers:{Origin:origin,Cookie:'fa_player_local='+authToken,...(body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrfToken,'Idempotency-Key':key})},
   body:body===undefined?undefined:JSON.stringify(body)}),{...service,DB:traceFixtureDatabase(db,failures)});
  return {status:response.status,data:await response.json() as any,diagnostics:failures};
 };
 const offerBody={clubKey:'IT-1',username:'coach_fixture',terms:{initialSeasons:2,annualSalaryBase:100,autoRenew:true}};
 const requestKey=crypto.randomUUID();
 const created=await offerCall('',offerBody,token,csrf,requestKey);
 expect(created.status,JSON.stringify({error:created.data?.error,diagnostics:created.diagnostics})).toBe(200);
 expect((await offerCall('',offerBody,token,csrf,requestKey)).data).toEqual(created.data);
 const offerPath='/'+created.data.invitationId;
 expect((await offerCall(offerPath,undefined,otherToken,otherCsrf)).data).toMatchObject({status:'pending',actions:['decline','accept'],annualSalaryBase:100});
 expect((await offerCall(offerPath)).data.actions).toEqual(['cancel']);
 const accountRoles=await (await projection('/api/account/club-roles')).json() as any;
 expect(accountRoles).toMatchObject({authority:{clubKey:'IT-1',formalPresident:true,effectiveCoach:true},canInvite:false,contract:null,
  outgoingInvitation:{id:created.data.invitationId,candidateUsername:'coach_fixture',canCancel:true}});
 expect(JSON.stringify(accountRoles)).not.toContain(other);
 const candidateRoles=await (await projection('/api/account/club-roles',otherToken)).json() as any;
 expect(candidateRoles).toMatchObject({authority:{clubKey:null},outgoingInvitation:null,canInvite:false});

 expect((await offerCall(offerPath+'/decline',{},token,csrf)).status).toBe(404);
 // Acceptance now has a real route. An unfunded fixture must fail closed,
 // not appear successful or mutate the existing invitation/contract.
 const unfunded=await offerCall(offerPath+'/accept',{},otherToken,otherCsrf);
 expect(unfunded.status,JSON.stringify({error:unfunded.data?.error,diagnostics:unfunded.diagnostics})).toBe(503);
 expect((await offerCall(offerPath,undefined,otherToken,otherCsrf)).data.status).toBe('pending');
 expect((await db.prepare('SELECT count(*) AS n FROM club_coach_contracts').first<{n:number}>())?.n).toBe(0);
 expect((await inbox('',undefined,otherToken,otherCsrf)).data.messages.filter((m:any)=>m.templateKey==='coach.invited')).toHaveLength(1);
 const declined=await offerCall(offerPath+'/decline',{},otherToken,otherCsrf);
 expect(declined.status,JSON.stringify({error:declined.data?.error,diagnostics:declined.diagnostics})).toBe(200);
 expect((await offerCall(offerPath,undefined,otherToken,otherCsrf)).data).toMatchObject({status:'declined',actions:[]});
 expect((await db.prepare('SELECT count(*) AS n FROM club_coach_contracts').first<{n:number}>())?.n).toBe(0);
 const generation=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
 const invitationId=crypto.randomUUID();
 await db.prepare(`INSERT INTO club_coach_invitations
  (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
  VALUES(?,'IT-1',?,?,6,?,'appointment',1,0,0,?,?)`).bind(invitationId,accountId,other,generation,now,now+604800).run();
 expect((await call('POST','',{clubKey:'IT-1',accountId:null,expectedAccountId:accountId,expectedVersion:6})).status).toBe(200);
 expect(await db.prepare('SELECT status FROM club_coach_invitations WHERE id=?').bind(invitationId).first()).toMatchObject({status:'cancelled'});
 const terminal=await db.prepare("SELECT id,kind FROM club_coach_events WHERE invitation_id=?").bind(invitationId).first<{id:string;kind:string}>();
 expect(terminal?.kind).toBe('cancelled');
 const otherMessages=(await inbox('',undefined,otherToken,otherCsrf)).data.messages;
 expect(otherMessages.filter((m:any)=>m.templateKey==='coach.invitation_cancelled')).toHaveLength(1);
 expect((await inbox()).data.messages.filter((m:any)=>m.templateKey==='coach.invitation_cancelled')).toHaveLength(1);
 expect(JSON.stringify(otherMessages)).not.toContain(accountId);

 // CRA-03: expiry takes precedence over custody cancellation. Seed a
 // historical pending offer in disposable D1; use the actual Admin route.
 expect((await call('POST','',{clubKey:'IT-1',accountId,expectedAccountId:null,expectedVersion:7})).status).toBe(200);
 const expiredId=crypto.randomUUID();
 await db.prepare(`INSERT INTO club_coach_invitations
  (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
  VALUES(?,'IT-1',?,?,8,?,'appointment',1,0,0,?,?)`).bind(expiredId,accountId,other,generation,now-604800,now).run();
 const expiredRevoke={clubKey:'IT-1',accountId:null,expectedAccountId:accountId,expectedVersion:8};
 const expiryResult=await call('POST','',expiredRevoke);
 expect(expiryResult.status).toBe(200);
 expect(expiryResult.data).toMatchObject({action:'revoke',version:9});
 const expiryEventId='coach-invitation-terminal:'+expiredId;
 const expiryReceipt=await db.prepare("SELECT id FROM club_license_events WHERE club_key='IT-1' AND version=9").first<{id:string}>();
 expect(expiryReceipt).not.toBeNull();
 expect(await db.prepare('SELECT status,resolved_at FROM club_coach_invitations WHERE id=?').bind(expiredId).first()).toEqual({status:'expired',resolved_at:expiryResult.data.occurredAt});
 expect(await db.prepare("SELECT kind,json_extract(payload_json,'$.reason') AS reason,json_extract(payload_json,'$.licenseEventId') AS licenseEventId FROM club_coach_events WHERE id=?").bind(expiryEventId).first()).toEqual({kind:'expired',reason:'timeout',licenseEventId:expiryReceipt!.id});
 const expiryNotices=async()=>db.prepare("SELECT recipient_account_id,template_key FROM inbox_messages WHERE source_type='club_coach_event' AND source_id=? ORDER BY recipient_account_id").bind(expiryEventId).all().then(r=>r.results);
 const notices=await expiryNotices();
 expect(notices).toEqual([accountId,other].sort().map(id=>({recipient_account_id:id,template_key:'coach.invitation_expired'})));
 expect((await offerCall('/'+expiredId,undefined,otherToken,otherCsrf)).data).toMatchObject({status:'expired',actions:[]});
 expect((await call('POST','',expiredRevoke)).status).toBe(409);
 expect(await expiryNotices()).toEqual(notices);
 expect(await db.prepare('SELECT COUNT(*) AS n FROM club_coach_events WHERE invitation_id=?').bind(expiredId).first()).toEqual({n:1});
 await db.prepare('DELETE FROM player_accounts WHERE id=?').bind(other).run();
 expect((await db.prepare('SELECT COUNT(*) AS count FROM inbox_messages WHERE recipient_account_id=?').bind(other).first<{count:number}>())?.count).toBe(0);

 await expect(db.prepare('DELETE FROM club_license_events WHERE id=?').bind(eventId).run()).rejects.toThrow();
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(accountId).run();
 expect((await call('GET')).status).toBe(200);
 expect((await call('POST','',command)).status).toBe(403);
});
