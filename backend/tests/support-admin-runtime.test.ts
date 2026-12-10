import {beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import app from '../src/index.ts';
import support from '../src/support-worker.ts';
import {ingestSupportText} from '../src/support-ingest.ts';
import {SUPPORT_ADDRESS} from '../src/support-mail-policy.ts';
import {SUPPORT_INTERNAL_URL} from '../src/support-wire.ts';
import {executeSupportAction} from '../src/support-admin-store.ts';
import {executeSupportReply} from '../src/support-reply.ts';
import {nativeSupportReplyTransport,type ReplyTransport} from '../src/support-reply-transport.ts';
import {parseSupportAction} from '../src/support-wire.ts';
import {seedUnifiedOperator} from './fixtures/unified-operator.ts';

const binding=env as any,db=binding.DB as Database,sdb=binding.SUPPORT_DB as Database;
const origin='http://app.localhost:2000',token='a'.repeat(64),internal='b'.repeat(64);
const now=()=>Math.floor(Date.now()/1000);
const supportEnv={SUPPORT_DB:sdb,SUPPORT_MODE:'local',SUPPORT_INTERNAL_TOKEN:internal,SUPPORT_ENABLED:'true'};
let identity:Awaited<ReturnType<typeof seedUnifiedOperator>>;
let calls=0;
const service={fetch:(request:Request)=>{calls++;return support.fetch(request,supportEnv)}};
const config=()=>({...binding,PLAYER_MODE:'local',PLAYER_ORIGIN:origin,SUPPORT_ENABLED:'true',SUPPORT_ADMIN_ACTOR_ID:identity.playerId,SUPPORT_INTERNAL_TOKEN:internal,SUPPORT_SERVICE:service});
const post=(body:unknown,headers:Record<string,string>={},extra:Record<string,unknown>={})=>app.fetch(new Request(origin+'/api/admin/support',{method:'POST',headers:{Origin:origin,Cookie:identity.cookie,'X-CSRF-Token':identity.csrf,'Content-Type':'application/json',...headers},body:JSON.stringify(body)}),{...config(),...extra});
async function mail(text='Hello',reference=''){
 const sender='Person@example.invalid';
 const raw=new TextEncoder().encode('From: '+sender+'\r\nSubject: Help\r\nMessage-ID: <a@example.invalid>\r\n'+(reference?'In-Reply-To: '+reference+'\r\n':'')+'\r\n'+text);
 const res=await ingestSupportText(sdb,{environment:'local',sender,recipient:SUPPORT_ADDRESS,now:now(),declaredSize:raw.length,stream:new ReadableStream<Uint8Array>({start(c){c.enqueue(raw);c.close()}})});
 if(res.disposition!=='ACCEPTED')throw Error('fixture_ingress');
 return res;
}
beforeAll(async()=>{await applyD1Migrations(db,binding.TEST_MIGRATIONS);await applyD1Migrations(sdb,binding.SUPPORT_TEST_MIGRATIONS)});
beforeEach(async()=>{
 await db.batch(['player_admin_operator_links','account_permissions','player_sessions','player_accounts','admin_accounts'].map(t=>db.prepare('DELETE FROM '+t)));
 await sdb.batch(['support_sensitive_confirmations','support_sensitive_audit','support_read_state','support_status_audit','support_admin_grants','support_preservation_holds','support_inbound_messages','support_receipts','support_conversations','support_store_identity'].map(t=>sdb.prepare('DELETE FROM '+t)));
 identity=await seedUnifiedOperator(db,'support-test','support-test@example.invalid',now(),token);
 await sdb.batch([sdb.prepare("INSERT INTO support_store_identity VALUES(1,'local')"),sdb.prepare('INSERT INTO support_admin_grants VALUES(?,1,1)').bind(identity.playerId)]);
 calls=0;
});
describe('Support Admin private service boundary',()=>{
 it('requires session, same-origin CSRF and explicit actor opt-in before service calls',async()=>{
  for(const [headers,status] of [[{Cookie:''},401],[{Origin:'https://evil.invalid'},403],[{'X-CSRF-Token':'wrong'},403]] as [Record<string,string>,number][])expect((await post({op:'list'},headers)).status).toBe(status);
  expect((await post({op:'list'},{'X-Support-Actor':identity.playerId},{SUPPORT_ADMIN_ACTOR_ID:'someone-else'})).status).toBe(403);
  expect((await post({op:'list'},{},{SUPPORT_ENABLED:undefined})).status).toBe(503);
  expect((await post({op:'list',actor:identity.playerId})).status).toBe(422);
  expect(calls).toBe(0);
 });
 it('independently rejects invalid private credentials, environment and revoked grants',async()=>{
  const direct=(headers:Record<string,string>)=>support.fetch(new Request(SUPPORT_INTERNAL_URL,{method:'POST',headers:{'Content-Type':'application/json','X-Support-Actor':identity.playerId,'X-Support-Environment':'local',...headers},body:'{"op":"list"}'}),supportEnv);
  expect((await direct({})).status).toBe(403);
  expect((await direct({'X-Support-Internal':internal,'X-Support-Environment':'preview'})).status).toBe(403);
  await sdb.prepare('DELETE FROM support_admin_grants').run();
  expect((await post({op:'list'})).status).toBe(403);
 });
 it('returns only capability metadata for the directory probe',async()=>{
  await mail('private content');
  expect(await (await post({op:'access'})).json()).toEqual({available:true,canManage:true});
  await sdb.prepare('UPDATE support_admin_grants SET can_manage=0').run();
  expect(await (await post({op:'access'})).json()).toEqual({available:true,canManage:false});
  await sdb.prepare('DELETE FROM support_admin_grants').run();
  expect((await post({op:'access'})).status).toBe(403);
 });
 it('lists safe metadata and bounded detail without marking read or exposing receipts',async()=>{
  const first=await mail('<script>literal text</script>');
  const list=await post({op:'list',search:'help'});
  expect(list.status).toBe(200);expect(list.headers.get('cache-control')).toContain('no-store');
  const payload=await list.json() as any;
  expect(payload.items).toHaveLength(1);expect(payload.items[0]).toMatchObject({id:first.conversationId,unread:1,version:1,read_revision:0});
  expect(payload.items[0]).not.toHaveProperty('body');
  expect(JSON.stringify(payload)).not.toContain('fingerprint');
  const detail=await (await post({op:'detail',id:first.conversationId})).json() as any;
  expect(detail.messages[0]).toMatchObject({body:'<script>literal text</script>',sequence:1});
  expect(detail.conversation.unread).toBe(1);
  expect(await sdb.prepare('SELECT * FROM support_read_state').first()).toBeNull();
 });
 it('lists only eligible cases due for review and reports aggregate maintenance backlog without exposing private data',async()=>{
  const t=now(),age=30*86400,ids=Array.from({length:6},()=>crypto.randomUUID());
  const insert=(id:string,status:string,latest:number,restricted:number,resolved:number|null,expires:number|null)=>sdb.prepare("INSERT INTO support_conversations(id,correspondent,subject,status,created_at,latest_at,version,restricted,resolved_at,expires_at) VALUES(?,'private@example.invalid','Private synthetic subject',?,?,?,1,?,?,?)").bind(id,status,latest,latest,restricted,resolved,expires);
  await sdb.batch([
   insert(ids[0],'OPEN',t-age,0,null,null),
   insert(ids[1],'WAITING_FOR_REPLY',t-age-1,0,null,null),
   insert(ids[2],'OPEN',t-age+1,0,null,null),
   insert(ids[3],'OPEN',t-age-1,1,null,null),
   insert(ids[4],'RESOLVED',t-age-1,0,t-age-1,t),
   insert(ids[5],'RESOLVED',t-age-1,0,t-age-1,t),
   sdb.prepare("INSERT INTO support_preservation_holds VALUES('CONVERSATION',?,?,?)").bind(ids[5],t-100,t),
   sdb.prepare("INSERT INTO support_verified_recipients VALUES(?,'private@example.invalid',?,?,?)").bind(ids[0],t-100,t,identity.playerId),
   sdb.prepare("UPDATE support_admin_grants SET can_manage=0")
  ]);
  const result=await executeSupportAction(sdb,'local',identity.playerId,t,parseSupportAction({op:'list',filter:'REVIEW'}) as Extract<ReturnType<typeof parseSupportAction>,{op:'list'}>);
  expect(result).toMatchObject({items:[{id:ids[0]},{id:ids[1]}],nextCursor:null,maintenance:{reviewDue:2,expiredCases:2,purgeableCases:1,blockedExpiredCases:1,holdsDue:1,quarantineDue:0,tombstonesDue:0,expiredRecipients:1,expiredConfirmations:0,uncertainReplies:0}});
  const response=await post({op:'list',filter:'REVIEW'});
  expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toContain('no-store');
  const data=await response.json() as any;
  expect(data.maintenance).toMatchObject({expiredCases:2,purgeableCases:1,blockedExpiredCases:1,holdsDue:1,expiredRecipients:1});
  expect(JSON.stringify(data.maintenance)).not.toContain('private');
  expect(JSON.stringify(data.maintenance)).not.toContain(ids[5]);
  expect((await post({op:'list',filter:'REVIEW'},{'X-CSRF-Token':'wrong'})).status).toBe(403);
  expect(await sdb.prepare('SELECT COUNT(*) AS n FROM support_verified_recipients').first()).toEqual({n:1});
  expect(await sdb.prepare('SELECT COUNT(*) AS n FROM support_conversations').first()).toEqual({n:6});
  await sdb.prepare('DELETE FROM support_admin_grants').run();
  expect((await post({op:'list',filter:'REVIEW'})).status).toBe(403);
 });
 it('uses explicit read revision and blocks stale acknowledgement after new inbound',async()=>{
  const first=await mail();
  const read={op:'read',id:first.conversationId,version:1,readRevision:0,unread:false};
  expect((await post(read)).status).toBe(200);
  expect((await post(read)).status).toBe(409);
  expect((await (await post({op:'list'})).json() as any).items[0].unread).toBe(0);
  await mail('New message','<a@example.invalid>');
  expect((await post({...read,readRevision:1})).status).toBe(409);
  expect((await (await post({op:'list'})).json() as any).items[0].unread).toBe(1);
 });
 it('requires manage grant for status, versions mutations and denies expired content',async()=>{
  const first=await mail();
  const cmd={op:'status',id:first.conversationId,version:1,status:'RESOLVED',reopenConfirmed:false};
  await sdb.prepare('UPDATE support_admin_grants SET can_manage=0').run();
  expect((await post(cmd)).status).toBe(403);
  await sdb.prepare('UPDATE support_admin_grants SET can_manage=1').run();
  expect((await post(cmd)).status).toBe(200);
  expect((await post(cmd)).status).toBe(409);
  expect((await post({...cmd,status:'OPEN',version:2})).status).toBe(409);
  expect((await post({...cmd,status:'OPEN',version:2,reopenConfirmed:true})).status).toBe(200);
  expect((await post({...cmd,version:3})).status).toBe(200);
  await sdb.prepare('UPDATE support_conversations SET resolved_at=?,expires_at=? WHERE id=?').bind(now()-2,now()-1,first.conversationId).run();
  expect((await post({op:'detail',id:first.conversationId})).status).toBe(404);
  expect((await (await post({op:'list',filter:'ALL'})).json() as any).items).toHaveLength(0);
  const audit=(await sdb.prepare('SELECT * FROM support_status_audit').all()).results;
  expect(audit).toHaveLength(3);expect(JSON.stringify(audit)).not.toContain('Person@example.invalid');
 });
 it('does not require game-world write permission for explicitly authorized Support',async()=>{
  await db.prepare("DELETE FROM account_permissions WHERE permission='admin.world.write' AND account_id=?").bind(identity.playerId).run();
  const first=await mail();
  expect((await post({op:'status',id:first.conversationId,version:1,status:'WAITING_FOR_REPLY',reopenConfirmed:false})).status).toBe(200);
  await db.prepare("DELETE FROM account_permissions WHERE permission='admin.access' AND account_id=?").bind(identity.playerId).run();
  expect((await post({op:'list'})).status).toBe(403);
 });
});

describe('Human reply receipt and native adapter (synthetic only)',()=>{
 async function fixture(){
  const first=await mail();
  const t=now();
  await sdb.batch([sdb.prepare('INSERT INTO support_reply_grants VALUES(?)').bind(identity.playerId),
   sdb.prepare('INSERT INTO support_verified_recipients VALUES(?,?,?,?,?)').bind(first.conversationId,'Person@example.invalid',t-1,t+3600,identity.playerId)]);
  const command={op:'reply' as const,id:first.conversationId,version:1,requestId:crypto.randomUUID(),recipient:'Person@example.invalid',body:'Thank you'};
  return {first,command};
 }
 it('fails closed without live enablement, explicit grant and current independently verified recipient',async()=>{
  const {command}=await fixture();
  expect((await post(command)).status).toBe(503);
  let count=0;const transport:ReplyTransport={allows:()=>true,send:async()=>{count++;return {state:'ACCEPTED',providerId:'synthetic-id'}}};
  await sdb.prepare('DELETE FROM support_verified_recipients').run();
  await expect(executeSupportReply(sdb,'local',identity.playerId,now(),command,transport)).rejects.toMatchObject({status:409});
  await sdb.prepare('DELETE FROM support_reply_grants').run();
  await expect(executeSupportReply(sdb,'local',identity.playerId,now(),command,transport)).rejects.toMatchObject({status:403});
  expect(count).toBe(0);
 });
 it('reserves one durable attempt, returns same receipt on replay and never duplicates concurrent calls',async()=>{
  const {first,command}=await fixture();
  let count=0;const transport:ReplyTransport={allows:()=>true,send:async()=>{count++;return {state:'ACCEPTED',providerId:'synthetic-id'}}};
  const execute=()=>executeSupportReply(sdb,'local',identity.playerId,now(),command,transport);
  await Promise.all([execute(),execute()]);
  expect(count).toBe(1);
  expect(await execute()).toEqual({receiptId:command.requestId,state:'ACCEPTED'});
  expect(await sdb.prepare('SELECT status,version FROM support_conversations WHERE id=?').bind(first.conversationId).first()).toEqual({status:'OPEN',version:2});
  await expect(executeSupportReply(sdb,'local',identity.playerId,now(),{...command,body:'Changed'},transport)).rejects.toMatchObject({status:409});
 });
 it('blocks new sends and lifecycle changes when acceptance is uncertain',async()=>{
  const {command}=await fixture();let count=0;
  const transport:ReplyTransport={allows:()=>true,send:async()=>{count++;throw Error('synthetic provider timeout')}};
  expect(await executeSupportReply(sdb,'local',identity.playerId,now(),command,transport)).toMatchObject({state:'UNKNOWN'});
  expect(await executeSupportReply(sdb,'local',identity.playerId,now(),command,transport)).toMatchObject({state:'UNKNOWN'});
  await expect(executeSupportReply(sdb,'local',identity.playerId,now(),{...command,version:2,requestId:crypto.randomUUID()},transport)).rejects.toMatchObject({status:409});
  expect((await post({op:'status',id:command.id,version:2,status:'RESOLVED',reopenConfirmed:false})).status).toBe(409);
  expect(count).toBe(1);
 });
 it('projects mixed timeline in sequence, capability and uncertainty without exposing provider IDs',async()=>{
  const {first,command}=await fixture();
  const transport:ReplyTransport={allows:()=>true,send:async()=>({state:'ACCEPTED',providerId:'synthetic-secret-provider-id'})};
  const detail=()=>executeSupportAction(sdb,'local',identity.playerId,now(),{op:'detail',id:first.conversationId,before:null},transport);
  expect(await detail()).toMatchObject({reply:{canReply:true,state:null}});
  expect(await (await post({op:'detail',id:first.conversationId})).json()).toMatchObject({reply:{canReply:false,state:null}});
  await executeSupportReply(sdb,'local',identity.playerId,now(),command,transport);
  await mail('Follow up','<a@example.invalid>');
  const data=await detail();
  expect(data).toMatchObject({conversation:{version:3,unread:1},messages:[
   {sequence:1,direction:'INBOUND',body:'Hello'},
   {sequence:2,direction:'OUTBOUND',body:'Thank you'},
   {sequence:3,direction:'INBOUND',body:'Follow up'}]});
  expect(JSON.stringify(data)).not.toContain('synthetic-secret-provider-id');
  await executeSupportReply(sdb,'local',identity.playerId,now(),{...command,version:3,requestId:crypto.randomUUID()}, {allows:()=>true,send:async()=>({state:'UNKNOWN'})});
  expect(await detail()).toMatchObject({reply:{canReply:false,state:'UNKNOWN'},messages:[{sequence:1},{sequence:2},{sequence:3}]});
 });
 it('never sends to a client-selected alternate recipient or with unauthorized fields',async()=>{
  const {command}=await fixture();let count=0;
  const transport:ReplyTransport={allows:()=>true,send:async()=>{count++;return {state:'REJECTED'}}};
  await expect(executeSupportReply(sdb,'local',identity.playerId,now(),{...command,recipient:'other@example.invalid'},transport)).rejects.toMatchObject({status:409});
  expect(()=>parseSupportAction({...command,cc:'other@example.invalid'})).toThrow();
  expect(count).toBe(0);
 });
 it('uses only fixed native text sender and allowed threading headers; ambiguous provider result stays unknown',async()=>{
  const sent:unknown[]=[];
  const config={SUPPORT_SEND_ENABLED:'true',SUPPORT_SEND_CERTIFIED:'true',SUPPORT_SEND_FROM:SUPPORT_ADDRESS,SUPPORT_SEND_PREVIEW_RECIPIENTS:'Person@example.invalid',SUPPORT_EMAIL:{async send(message:unknown){sent.push(message);return {messageId:'synthetic-provider-id'}}}};
  expect(nativeSupportReplyTransport(config,'local')).toBeUndefined();
  expect(nativeSupportReplyTransport({...config,SUPPORT_SEND_CERTIFIED:undefined},'preview')).toBeUndefined();
  const transport=nativeSupportReplyTransport(config,'preview')!;
  expect(transport.allows('other@example.invalid')).toBe(false);
  expect(await transport.send({from:SUPPORT_ADDRESS,to:'Person@example.invalid',subject:'Re: Help',text:'Hi',inReplyTo:'<a@example.invalid>'})).toEqual({state:'ACCEPTED',providerId:'synthetic-provider-id'});
  expect(await transport.send({from:SUPPORT_ADDRESS,to:'Person@example.invalid',subject:'Re: Help',text:'a'.repeat(131073),inReplyTo:null})).toEqual({state:'REJECTED'});
  expect(await transport.send({from:SUPPORT_ADDRESS,to:'Person@example.invalid',subject:'Re: Help\r\nBcc: other@example.invalid',text:'Hi',inReplyTo:null})).toEqual({state:'REJECTED'});
  expect(sent).toEqual([{from:SUPPORT_ADDRESS,to:'Person@example.invalid',subject:'Re: Help',text:'Hi',headers:{'In-Reply-To':'<a@example.invalid>','References':'<a@example.invalid>'}}]);
  const unknown=nativeSupportReplyTransport({...config,SUPPORT_EMAIL:{async send(){return {}}}},'preview')!;
  expect(await unknown.send({from:SUPPORT_ADDRESS,to:'Person@example.invalid',subject:'Re: Help',text:'Hi',inReplyTo:null})).toEqual({state:'UNKNOWN'});
 });
});

describe('Restricted Support manual operations',()=>{
 async function prepare(operation:string,id:string,version:number,extra:Record<string,unknown>={}){
  const command={operation,id,version,evidenceRef:crypto.randomUUID(),...extra};
  const response=await post({op:'sensitive_prepare',command});
  return {command,response};
 }
 async function confirm(command:unknown,response:Response){
  expect(response.status).toBe(200);
  const {confirmationId}=await response.json() as {confirmationId:string};
  return {op:'sensitive_execute',command,confirmationId};
 }
 async function grant(capability:string){await sdb.prepare('INSERT INTO support_sensitive_grants VALUES(?,?)').bind(identity.playerId,capability).run()}
 it('requires independently granted capability and recent canonical session, not client headers',async()=>{
  const first=await mail();
  expect((await prepare('VERIFY_RECIPIENT',first.conversationId,1)).response.status).toBe(403);
  await grant('RECIPIENT');
  await db.prepare('UPDATE player_sessions SET created_at=?').bind(now()-301).run();
  const command={operation:'VERIFY_RECIPIENT',id:first.conversationId,version:1,evidenceRef:crypto.randomUUID()};
  expect((await post({op:'sensitive_prepare',command},{'X-Support-Recent-Auth':String(now()),'X-Support-Session-Scope':'a'.repeat(64)})).status).toBe(403);
  expect(await sdb.prepare('SELECT * FROM support_verified_recipients').first()).toBeNull();
 });
 it('binds confirmation to exact scope, consumes once and derives verified address from stored conversation',async()=>{
  const first=await mail();await grant('RECIPIENT');
  const {command,response}=await prepare('VERIFY_RECIPIENT',first.conversationId,1);
  const cmd=await confirm(command,response);
  expect((await post({...cmd,command:{...command,evidenceRef:crypto.randomUUID()}})).status).toBe(409);
  expect((await post(cmd)).status).toBe(200);
  expect((await post(cmd)).status).toBe(409);
  expect(await sdb.prepare('SELECT recipient,verified_by FROM support_verified_recipients').first()).toMatchObject({recipient:'Person@example.invalid',verified_by:identity.playerId});
  const revoke=await prepare('REVOKE_RECIPIENT',first.conversationId,2);
  expect((await post(await confirm(revoke.command,revoke.response))).status).toBe(200);
  expect(await sdb.prepare('SELECT * FROM support_verified_recipients').first()).toBeNull();
 });
 it('revokes a verified recipient even when a pending send is fenced; never clears the receipt',async()=>{
  const first=await mail();await grant('RECIPIENT');
  const verified=await prepare('VERIFY_RECIPIENT',first.conversationId,1);
  expect((await post(await confirm(verified.command,verified.response))).status).toBe(200);
  const attempt=crypto.randomUUID();
  await sdb.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,state,subject,body) VALUES(?,?,?,?,?,?,'PENDING','Re: Help','Synthetic')").bind(attempt,first.conversationId,identity.playerId,'a'.repeat(64),2,now()).run();
  const revoke=await prepare('REVOKE_RECIPIENT',first.conversationId,2);
  expect((await post(await confirm(revoke.command,revoke.response))).status).toBe(200);
  expect(await sdb.prepare('SELECT * FROM support_verified_recipients').first()).toBeNull();
  expect(await sdb.prepare('SELECT state FROM support_reply_attempts WHERE id=?').bind(attempt).first()).toEqual({state:'PENDING'});
  expect((await prepare('VERIFY_RECIPIENT',first.conversationId,3)).response.status).toBe(409);
 });
 it('bounds unconsumed confirmations and rejects a different session',async()=>{
  const first=await mail();await grant('PRIVACY');
  const prepared=await prepare('EXPORT_PAGE',first.conversationId,1,{offset:0});
  const cmd=await confirm(prepared.command,prepared.response);
  const supportPolicy=await import('../src/support-sensitive-policy.ts');
  const action=parseSupportAction(cmd);
  if(!supportPolicy.isSensitive(action))throw Error('expected sensitive');
  const {executeSupportSensitive}=await import('../src/support-sensitive.ts');
  await expect(executeSupportSensitive(sdb,'local',identity.playerId,now(),{sessionScope:'f'.repeat(64),authenticatedAt:now()-1},action)).rejects.toMatchObject({status:409});
  for(let n=1;n<20;n++)expect((await prepare('EXPORT_PAGE',first.conversationId,1,{offset:0})).response.status).toBe(200);
  expect((await prepare('EXPORT_PAGE',first.conversationId,1,{offset:0})).response.status).toBe(409);
  expect((await post(cmd)).status).toBe(200);
  expect((await prepare('EXPORT_PAGE',first.conversationId,1,{offset:0})).response.status).toBe(200);
 });
 it('blocks erasure while held; release and verified early erasure immediately deny ordinary access',async()=>{
  const first=await mail();await grant('PRIVACY');
  const hold=await prepare('HOLD',first.conversationId,1);
  expect((await post(await confirm(hold.command,hold.response))).status).toBe(200);
  expect((await prepare('ERASE',first.conversationId,2)).response.status).toBe(409);
  const release=await prepare('RELEASE_HOLD',first.conversationId,2);
  expect((await post(await confirm(release.command,release.response))).status).toBe(200);
  const erase=await prepare('ERASE',first.conversationId,3);
  expect((await post(await confirm(erase.command,erase.response))).status).toBe(200);
  expect((await post({op:'detail',id:first.conversationId})).status).toBe(404);
  expect(await sdb.prepare('SELECT restricted,status FROM support_conversations').first()).toMatchObject({restricted:1,status:'RESOLVED'});
 });
 it('exposes export capability only with privacy management and binds review scope across pages to one session',async()=>{
  const first=await mail('Synthetic review');
  const detail=async()=>await (await post({op:'detail',id:first.conversationId})).json() as any;
  expect((await detail()).privacy).toEqual({canExport:false});
  await grant('PRIVACY');
  expect((await detail()).privacy).toEqual({canExport:true});
  await sdb.prepare('UPDATE support_admin_grants SET can_manage=0').run();
  expect((await detail()).privacy).toEqual({canExport:false});
  await sdb.prepare('UPDATE support_admin_grants SET can_manage=1').run();
  const evidenceRef=crypto.randomUUID();
  const a=await prepare('EXPORT_PAGE',first.conversationId,1,{offset:0,evidenceRef});
  const b=await prepare('EXPORT_PAGE',first.conversationId,1,{offset:3,evidenceRef});
  expect(a.response.status).toBe(200);expect(b.response.status).toBe(200);
  const x=await a.response.json() as any,y=await b.response.json() as any;
  expect(x.reviewScope).toMatch(/^[a-f0-9]{64}$/);expect(y.reviewScope).toBe(x.reviewScope);
  expect(x.confirmationId).not.toBe(y.confirmationId);
  expect(x.remainingSeconds).toBeGreaterThan(0);expect(x.remainingSeconds).toBeLessThanOrEqual(300);
  const {executeSupportSensitive}=await import('../src/support-sensitive.ts');
  const {isSensitive}=await import('../src/support-sensitive-policy.ts');
  const action=parseSupportAction({op:'sensitive_prepare',command:a.command});
  if(!isSensitive(action))throw Error('expected sensitive');
  const other=await executeSupportSensitive(sdb,'local',identity.playerId,now(),{sessionScope:'f'.repeat(64),authenticatedAt:now()-1},action);
  expect(other).toHaveProperty('reviewScope');expect((other as any).reviewScope).not.toBe(x.reviewScope);
  await sdb.prepare("DELETE FROM support_sensitive_grants WHERE capability='PRIVACY'").run();
  expect((await detail()).privacy).toEqual({canExport:false});
  expect((await post({op:'sensitive_execute',command:a.command,confirmationId:x.confirmationId})).status).toBe(403);
  expect(await sdb.prepare("SELECT COUNT(*) AS n FROM support_sensitive_audit WHERE operation='EXPORT_PAGE'").first()).toEqual({n:0});
 });
 it('exports scoped pages only after fresh privacy confirmation, omits internal identifiers, and refuses replay',async()=>{
  const first=await mail('private first text');
  await mail('private second text','<a@example.invalid>');
  await mail('private third text','<a@example.invalid>');
  await mail('private fourth text','<a@example.invalid>');
  const unrelated=await mail('unrelated secret');
  expect(unrelated.conversationId).not.toBe(first.conversationId);
  expect((await prepare('EXPORT_PAGE',first.conversationId,4,{offset:0})).response.status).toBe(403);
  await grant('PRIVACY');
  const prepared=await prepare('EXPORT_PAGE',first.conversationId,4,{offset:0});
  const cmd=await confirm(prepared.command,prepared.response);
  const response=await post(cmd);
  expect(response.status).toBe(200);
  const data=await response.json() as any;
  expect(data).toMatchObject({ok:true,version:4,offset:0,nextOffset:3,scopeLimitReached:false,reviewRequired:true});
  expect(data.items).toHaveLength(3);
  expect(data.conversation).toMatchObject({correspondent:'Person@example.invalid',subject:'Help',status:'OPEN'});
  expect(data.items.map((row:any)=>row.body)).toEqual(['private first text','private second text','private third text']);
  expect(JSON.stringify(data)).not.toContain('unrelated secret');
  expect(JSON.stringify(data)).not.toContain('fingerprint');
  expect(JSON.stringify(data)).not.toContain('provider_id');
  expect((await post(cmd)).status).toBe(409);
  const more=await prepare('EXPORT_PAGE',first.conversationId,4,{offset:3});
  const last=await post(await confirm(more.command,more.response));
  expect(await last.json()).toMatchObject({items:[{direction:'INBOUND',body:'private fourth text'}],nextOffset:null,scopeLimitReached:false});
 });
 it('enforces the actual D1 export boundary at 499, 500 and 501 rows with exact offsets and audit',async()=>{
  await grant('PRIVACY');
  const id=crypto.randomUUID(),t=now(),evidenceRef=crypto.randomUUID();
  await sdb.prepare("INSERT INTO support_conversations(id,correspondent,subject,status,created_at,latest_at,version) VALUES(?,'synthetic@example.invalid','Boundary','OPEN',?,?,499)").bind(id,t,t).run();
  // Synthetic deterministic rows, inserted in bounded SQL statements.
  const append=async(from:number,to:number)=>{
   await sdb.batch([
    sdb.prepare("WITH RECURSIVE n(i) AS (SELECT CAST(? AS INTEGER) UNION ALL SELECT i+1 FROM n WHERE i<CAST(? AS INTEGER)) INSERT INTO support_receipts(fingerprint,attempt_id,disposition,conversation_id,received_at) SELECT printf('%064x',i),'fixture-receipt-'||i,'ACCEPTED',?,? FROM n").bind(from,to,id,t),
    sdb.prepare("WITH RECURSIVE n(i) AS (SELECT CAST(? AS INTEGER) UNION ALL SELECT i+1 FROM n WHERE i<CAST(? AS INTEGER)) INSERT INTO support_inbound_messages(id,conversation_id,fingerprint,sequence,received_at,subject,body,omitted_attachment_count) SELECT 'fixture-message-'||i,?,printf('%064x',i),i,?,'Synthetic','row-'||i,0 FROM n").bind(from,to,id,t),
    sdb.prepare('UPDATE support_conversations SET version=? WHERE id=?').bind(to,id)
   ]);
  };
  await append(1,499);
  for(const count of [499,500,501]){
   if(count>499)await append(count,count);
   const get=async(offset:number)=>{
    const prepared=await prepare('EXPORT_PAGE',id,count,{offset,evidenceRef});
    const cmd=await confirm(prepared.command,prepared.response);
    const res=await post(cmd);expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    return await res.json() as any;
   };
   const first=await get(0),before=await get(495),last=await get(498);
   expect(first.items.map((x:any)=>x.body)).toEqual(['row-1','row-2','row-3']);expect(first.nextOffset).toBe(3);
   expect(before.items.map((x:any)=>x.body)).toEqual(['row-496','row-497','row-498']);expect(before.nextOffset).toBe(498);
   expect(last.items.map((x:any)=>x.body)).toEqual(count===499?['row-499']:['row-499','row-500']);
   expect(last).toMatchObject({nextOffset:null,scopeLimitReached:count===501,reviewRequired:true,version:count,offset:498});
   expect((await prepare('EXPORT_PAGE',id,count,{offset:501,evidenceRef})).response.status).toBe(422);
  }
  expect(await sdb.prepare("SELECT COUNT(*) AS n FROM support_sensitive_audit WHERE operation='EXPORT_PAGE'").first()).toEqual({n:9});
 });
 it('rechecks version, current permission, expiry and uncertain receipts after export preparation',async()=>{
  const first=await mail('Synthetic scope');await grant('PRIVACY');
  const get=async(version=1)=>{const a=await prepare('EXPORT_PAGE',first.conversationId,version,{offset:0});return confirm(a.command,a.response)};
  const stale=await get();
  await sdb.prepare('UPDATE support_conversations SET version=2 WHERE id=?').bind(first.conversationId).run();
  expect((await post(stale)).status).toBe(409);
  const revoked=await get(2);
  await sdb.prepare('UPDATE support_admin_grants SET can_manage=0').run();
  expect((await post(revoked)).status).toBe(403);
  await sdb.prepare('UPDATE support_admin_grants SET can_manage=1').run();
  const expired=await get(2);
  await sdb.prepare("UPDATE support_conversations SET status='RESOLVED',resolved_at=?,expires_at=? WHERE id=?").bind(now()-2,now()-1,first.conversationId).run();
  expect((await post(expired)).status).toBe(409);
  await sdb.prepare("UPDATE support_conversations SET status='OPEN',resolved_at=NULL,expires_at=NULL WHERE id=?").bind(first.conversationId).run();
  const restricted=await get(2);
  await sdb.prepare('UPDATE support_conversations SET restricted=1 WHERE id=?').bind(first.conversationId).run();
  expect((await post(restricted)).status).toBe(409);
  await sdb.prepare('UPDATE support_conversations SET restricted=0 WHERE id=?').bind(first.conversationId).run();
  const uncertain=await get(2),attempt=crypto.randomUUID();
  await sdb.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,state,subject,body) VALUES(?,?,?,?,2,?,'PENDING','Synthetic','Synthetic')").bind(attempt,first.conversationId,identity.playerId,'a'.repeat(64),now()).run();
  expect((await post(uncertain)).status).toBe(409);
  expect((await prepare('EXPORT_PAGE',first.conversationId,2,{offset:0})).response.status).toBe(409);
  await sdb.prepare("UPDATE support_reply_attempts SET state='UNKNOWN',finished_at=? WHERE id=?").bind(now(),attempt).run();
  expect((await prepare('EXPORT_PAGE',first.conversationId,2,{offset:0})).response.status).toBe(409);
  expect(await sdb.prepare("SELECT COUNT(*) AS n FROM support_sensitive_audit WHERE operation='EXPORT_PAGE'").first()).toEqual({n:0});
 });
 it('denies exact session and confirmation expiry boundaries with no export audit on denial',async()=>{
  const first=await mail('Synthetic expiry');await grant('PRIVACY');
  const {executeSupportSensitive}=await import('../src/support-sensitive.ts');
  const {isSensitive}=await import('../src/support-sensitive-policy.ts');
  const t=now(),auth={sessionScope:'d'.repeat(64),authenticatedAt:t-299};
  const command={operation:'EXPORT_PAGE',id:first.conversationId,version:1,evidenceRef:crypto.randomUUID(),offset:0};
  const parse=(input:unknown)=>{const action=parseSupportAction(input);if(!isSensitive(action))throw Error('expected sensitive');return action};
  const prep=parse({op:'sensitive_prepare',command});
  const ticket=await executeSupportSensitive(sdb,'local',identity.playerId,t,auth,prep);
  if(!('confirmationId' in ticket))throw Error('expected ticket');
  expect(ticket.expiresAt).toBe(t+1);
  const exec=parse({op:'sensitive_execute',command,confirmationId:ticket.confirmationId});
  await expect(executeSupportSensitive(sdb,'local',identity.playerId,t+1,auth,exec)).rejects.toMatchObject({status:403});
  await expect(executeSupportSensitive(sdb,'local',identity.playerId,t+1,{...auth,authenticatedAt:t+1},exec)).rejects.toMatchObject({status:409});
  const a=await prepare('EXPORT_PAGE',first.conversationId,1,{offset:0});
  const cmd=await confirm(a.command,a.response);
  await db.prepare('UPDATE player_sessions SET created_at=?').bind(now()-300).run();
  expect((await post(cmd)).status).toBe(403);
  expect(await sdb.prepare("SELECT COUNT(*) AS n FROM support_sensitive_audit WHERE operation='EXPORT_PAGE'").first()).toEqual({n:0});
 });
 it('cancels only an unclaimed reservation and preserves claimed PENDING lock',async()=>{
  const first=await mail();await grant('RECOVERY');
  const attempt=crypto.randomUUID();
  await sdb.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,state,subject,body) VALUES(?,?,?,?,?,?,'PENDING','Re: Help','Synthetic')").bind(attempt,first.conversationId,identity.playerId,'a'.repeat(64),1,now()-5).run();
  const prepared=await prepare('CANCEL_UNCLAIMED',first.conversationId,1,{attemptId:attempt});
  const cmd=await confirm(prepared.command,prepared.response);
  // A concurrent claim wins after preparation. Execution must recheck.
  await sdb.prepare('UPDATE support_reply_attempts SET dispatch_claimed_at=? WHERE id=?').bind(now(),attempt).run();
  expect((await post(cmd)).status).toBe(409);
  expect((await prepare('CANCEL_UNCLAIMED',first.conversationId,1,{attemptId:attempt})).response.status).toBe(409);
  expect(await sdb.prepare('SELECT state FROM support_reply_attempts WHERE id=?').bind(attempt).first()).toEqual({state:'PENDING'});
  // Separate synthetic conversation, never undo a real claim.
  const second=await mail('Another request'),reservation=crypto.randomUUID();
  await sdb.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,state,subject,body) VALUES(?,?,?,?,?,?,'PENDING','Re: Help','Synthetic')").bind(reservation,second.conversationId,identity.playerId,'b'.repeat(64),1,now()-5).run();
  const cancel=await prepare('CANCEL_UNCLAIMED',second.conversationId,1,{attemptId:reservation});
  const execute=await confirm(cancel.command,cancel.response);
  expect((await post(execute)).status).toBe(200);
  expect((await post(execute)).status).toBe(409);
  expect(await sdb.prepare('SELECT state,dispatch_claimed_at FROM support_reply_attempts WHERE id=?').bind(reservation).first()).toEqual({state:'REJECTED',dispatch_claimed_at:null});
  const late=await sdb.prepare("UPDATE support_reply_attempts SET dispatch_claimed_at=? WHERE id=? AND state='PENDING' AND dispatch_claimed_at IS NULL").bind(now(),reservation).run();
  expect(late.meta.changes).toBe(0);
 });
 it('only reconciles finished UNKNOWN evidence, never dispatches, and rejects PENDING reconciliation',async()=>{
  const first=await mail();await grant('RECOVERY');
  const attempt=crypto.randomUUID();
  await sdb.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,state,subject,body) VALUES(?,?,?,?,?,?,'PENDING','Re: Help','Synthetic')").bind(attempt,first.conversationId,identity.playerId,'a'.repeat(64),1,now()-5).run();
  const extra={attemptId:attempt,providerId:'synthetic-provider-id'};
  expect((await prepare('RECONCILE_ACCEPTED',first.conversationId,1,extra)).response.status).toBe(409);
  await sdb.prepare("UPDATE support_reply_attempts SET state='UNKNOWN',finished_at=? WHERE id=?").bind(now(),attempt).run();
  const recovery=await prepare('RECONCILE_ACCEPTED',first.conversationId,1,extra);
  expect((await post(await confirm(recovery.command,recovery.response))).status).toBe(200);
  expect(await sdb.prepare('SELECT state,sequence FROM support_reply_attempts WHERE id=?').bind(attempt).first()).toMatchObject({state:'ACCEPTED',sequence:2});
 });
});
