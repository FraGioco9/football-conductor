import {beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import app from '../src/index.ts';
import support from '../src/support-worker.ts';
import {ingestSupportText} from '../src/support-ingest.ts';
import {SUPPORT_ADDRESS} from '../src/support-mail-policy.ts';
import {SUPPORT_INTERNAL_URL} from '../src/support-wire.ts';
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
 await sdb.batch(['support_read_state','support_status_audit','support_admin_grants','support_preservation_holds','support_inbound_messages','support_receipts','support_conversations','support_store_identity'].map(t=>sdb.prepare('DELETE FROM '+t)));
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
