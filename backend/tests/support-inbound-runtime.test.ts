import {beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import support from '../src/support-worker.ts';
import {maintainSupport} from '../src/support-maintenance.ts';
import {ingestSupportText} from '../src/support-ingest.ts';
import {persistSupportInbound} from '../src/support-inbound-store.ts';
import {SUPPORT_ADDRESS} from '../src/support-mail-policy.ts';
import {purgeExpiredSupport,supportRetentionDeadline,supportConversationAccessible,supportReviewDue} from '../src/support-retention.ts';

const binding=env as {SUPPORT_DB:Database;DB:Database;SUPPORT_TEST_MIGRATIONS:readonly unknown[]};
const db=binding.SUPPORT_DB;
const sender='Person@example.invalid';
const day=86400;
const mail=(text:string,now=1000,reference='')=>{
 const raw=new TextEncoder().encode('From: '+sender+'\r\nSubject: Help\r\nMessage-ID: <a@example.invalid>\r\n'+(reference?'In-Reply-To: '+reference+'\r\n':'')+'\r\n'+text);
 return ingestSupportText(db,{environment:'local',sender,recipient:SUPPORT_ADDRESS,now,declaredSize:raw.length,stream:new ReadableStream<Uint8Array>({start(c){c.enqueue(raw);c.close()}})});
};
const count=async(table:string)=>Number((await db.prepare('SELECT COUNT(*) AS n FROM '+table).first<{n:number}>())?.n);
async function accepted(text='Hello',now=1000){
 const result=await mail(text,now);
 if(result.disposition!=='ACCEPTED')throw Error('expected_accepted');
 return result;
}
async function resolve(id:string,at:number){
 await db.prepare("UPDATE support_conversations SET status='RESOLVED',resolved_at=?,expires_at=?,version=version+1 WHERE id=?").bind(at,supportRetentionDeadline(at),id).run();
}
beforeAll(async()=>applyD1Migrations(db,binding.SUPPORT_TEST_MIGRATIONS));
beforeEach(async()=>{
 await db.batch(['support_status_audit','support_preservation_holds','support_inbound_messages','support_receipts','support_conversations','support_store_identity'].map(t=>db.prepare('DELETE FROM '+t)));
 await db.prepare("INSERT INTO support_store_identity VALUES(1,'local')").run();
});
describe('Support-only disposable Worker D1 (#1021)',()=>{
 it('uses a distinct binding and atomically deduplicates concurrent raw MIME ingress',async()=>{
  expect(await binding.DB.prepare("SELECT name FROM sqlite_master WHERE name='support_conversations'").first()).toBeNull();
  const results=await Promise.all([mail('Hello'),mail('Hello')]);
  expect(results.map(x=>x.disposition).sort()).toEqual(['ACCEPTED','DUPLICATE']);
  expect(await count('support_receipts')).toBe(1);
  expect(await count('support_conversations')).toBe(1);
  expect(await count('support_inbound_messages')).toBe(1);
 });
 it('reopens eligible threads and never rejoins an expired thread',async()=>{
  const first=await accepted();await resolve(first.conversationId,2000);
  const second=await mail('Reply',3000,'<a@example.invalid>');
  expect(second).toMatchObject({disposition:'ACCEPTED',conversationId:first.conversationId});
  await resolve(first.conversationId,4000);
  const third=await mail('Late',supportRetentionDeadline(4000),'<a@example.invalid>');
  expect(third.disposition).toBe('ACCEPTED');
  if(third.disposition==='ACCEPTED')expect(third.conversationId).not.toBe(first.conversationId);
 });
 it('rolls back all receipt and conversation changes on a D1 batch error',async()=>{
  await db.prepare("CREATE TRIGGER support_test_failure BEFORE INSERT ON support_inbound_messages BEGIN SELECT RAISE(ABORT,'synthetic'); END").run();
  try{
   await expect(mail('Hello')).rejects.toThrow();
   expect(await count('support_receipts')).toBe(0);
   expect(await count('support_conversations')).toBe(0);
  }finally{await db.prepare('DROP TRIGGER support_test_failure').run()}
  expect((await mail('Hello')).disposition).toBe('ACCEPTED');
 });
 it('enforces expiry before maintenance, calendar-year retention, and finite replay tombstones',async()=>{
  const leap=Date.UTC(2024,1,29,12)/1000;
  expect(supportRetentionDeadline(leap)).toBe(Date.UTC(2025,1,28,12)/1000);
  expect(supportReviewDue(1000,1000+30*day)).toBe(true);
  expect(supportReviewDue(1000,1000+30*day-1)).toBe(false);
  const first=await accepted();await resolve(first.conversationId,2000);
  const due=supportRetentionDeadline(2000);
  expect(supportConversationAccessible({restricted:0,expires_at:due},due)).toBe(false);
  expect((await purgeExpiredSupport(db,'local',due-1)).selected).toBe(0);
  expect(await purgeExpiredSupport(db,'local',due)).toMatchObject({conversationsDeleted:1,messagesDeleted:1,receiptsMinimized:1});
  expect(await count('support_conversations')).toBe(0);
  expect(await count('support_inbound_messages')).toBe(0);
  expect(await db.prepare('SELECT disposition,conversation_id,expires_at FROM support_receipts').first()).toMatchObject({disposition:'TOMBSTONE',conversation_id:null,expires_at:due+30*day});
  expect((await mail('Hello',due+1)).disposition).toBe('DUPLICATE');
  expect((await purgeExpiredSupport(db,'local',due+30*day-1)).tombstonesDeleted).toBe(0);
  expect((await purgeExpiredSupport(db,'local',due+30*day)).tombstonesDeleted).toBe(1);
  expect((await mail('Hello',due+30*day)).disposition).toBe('ACCEPTED');
 });
 it('blocks purge for a preservation hold even when its review is overdue',async()=>{
  const first=await accepted();await resolve(first.conversationId,2000);
  const due=supportRetentionDeadline(2000);
  await db.prepare("INSERT INTO support_preservation_holds VALUES('CONVERSATION',?,?,?)").bind(first.conversationId,due-200,due-100).run();
  expect((await purgeExpiredSupport(db,'local',due)).selected).toBe(0);
  expect(await count('support_inbound_messages')).toBe(1);
  expect(supportConversationAccessible({restricted:0,expires_at:due},due)).toBe(false);
 });
 it('minimizes expired quarantine receipts and rejects mismatched environment',async()=>{
  const raw=new TextEncoder().encode('synthetic quarantine');
  await persistSupportInbound(db,{environment:'local',sender,recipient:SUPPORT_ADDRESS,raw,now:1000,disposition:'QUARANTINED',reason:'BODY_UNAVAILABLE'});
  const due=1000+30*day;
  await expect(purgeExpiredSupport(db,'preview',due)).rejects.toThrow('support_store_unavailable');
  expect((await purgeExpiredSupport(db,'local',due)).receiptsMinimized).toBe(1);
  expect(await db.prepare('SELECT disposition,quarantine_reason,expires_at FROM support_receipts').first()).toMatchObject({disposition:'TOMBSTONE',quarantine_reason:null,expires_at:due+30*day});
 });
 it('bounds physical message deletion and resumes an interrupted purge without reopening',async()=>{
  const first=await accepted();
  // 51 additional distinct messages, all same conversation.
  for(let i=0;i<51;i++)expect(await mail('Reply '+i,1001+i,'<a@example.invalid>')).toMatchObject({conversationId:first.conversationId});
  await resolve(first.conversationId,2000);const due=supportRetentionDeadline(2000);
  expect(await purgeExpiredSupport(db,'local',due,1)).toMatchObject({selected:1,messagesDeleted:50,conversationsDeleted:0});
  expect(await count('support_inbound_messages')).toBe(2);
  expect(await db.prepare('SELECT restricted,purge_started_at FROM support_conversations').first()).toMatchObject({restricted:1,purge_started_at:due});
  expect(await purgeExpiredSupport(db,'local',due+1,1)).toMatchObject({messagesDeleted:2,receiptsMinimized:50,conversationsDeleted:0});
  expect(await purgeExpiredSupport(db,'local',due+2,1)).toMatchObject({messagesDeleted:0,receiptsMinimized:2,conversationsDeleted:1});
  expect(await count('support_receipts')).toBe(52);
  expect(await count('support_conversations')).toBe(0);
 });
});

describe('Dedicated Email Routing event (disposable D1 only)',()=>{
 const config=()=>({SUPPORT_DB:db,SUPPORT_MODE:'production',SUPPORT_ENABLED:'true',SUPPORT_INGRESS_ENABLED:'true',SUPPORT_INGRESS_CERTIFIED:'true'});
 async function productionMarker(){await db.prepare("UPDATE support_store_identity SET environment='production'").run()}
 function event(text='Hello',from=sender,to=SUPPORT_ADDRESS,rawSize?:number){
  const raw=new TextEncoder().encode('From: '+sender+'\r\nSubject: Help\r\n\r\n'+text);
  const rejected:string[]=[];
  return {rejected,message:{from,to,rawSize:rawSize??raw.length,raw:new ReadableStream<Uint8Array>({start(c){c.enqueue(raw);c.close()}}),setReject(reason:string){rejected.push(reason)}}};
 }
 it('fails closed without explicit certification or with mismatched environment, before consuming raw',async()=>{
  for(const env of [{...config(),SUPPORT_INGRESS_CERTIFIED:undefined},{...config(),SUPPORT_MODE:'preview'},config()]){
   const e=event();
   await expect(support.email(e.message,env)).rejects.toThrow('support_ingress_unavailable');
   expect(e.rejected).toEqual([]);expect(e.message.raw.locked).toBe(false);
  }
  expect(await count('support_receipts')).toBe(0);
 });
 it('commits exact mailbox event once and deduplicates replay without replying',async()=>{
  await productionMarker();
  for(let i=0;i<2;i++){
   const e=event();
   await support.email(e.message,config());
   expect(e.rejected).toEqual([]);
  }
  expect(await count('support_receipts')).toBe(1);
  expect(await count('support_inbound_messages')).toBe(1);
 });
 it('rejects permanent policy violations without normal storage or raw evidence leakage',async()=>{
  await productionMarker();
  for(const e of [event('private text',sender,'other@example.invalid'),event('private text','other@example.invalid'),event(''),event('private text',sender,SUPPORT_ADDRESS,16*1024*1024)]){
   await support.email(e.message,config());
   expect(e.rejected).toHaveLength(1);
   expect(e.rejected[0]).not.toContain('private text');
   expect(e.rejected[0]).not.toContain(sender);
  }
  expect(await count('support_receipts')).toBe(0);
 });
 it('does not acknowledge or permanently reject a failed storage transaction',async()=>{
  await productionMarker();
  await db.prepare("CREATE TRIGGER support_event_test_failure BEFORE INSERT ON support_inbound_messages BEGIN SELECT RAISE(ABORT,'private synthetic error'); END").run();
  const e=event();
  try{
   await expect(support.email(e.message,config())).rejects.toThrow('support_ingress_unavailable');
   expect(e.rejected).toEqual([]);expect(await count('support_receipts')).toBe(0);
  }finally{await db.prepare('DROP TRIGGER support_event_test_failure').run()}
  await support.email(event().message,config());expect(await count('support_inbound_messages')).toBe(1);
 });
 it('purges minimized audit at exact calendar expiry, independently of conversation retention',async()=>{
  const leap=Date.UTC(2024,1,29,12)/1000,due=supportRetentionDeadline(leap);
  await db.prepare("INSERT INTO support_status_audit(id,actor_id,occurred_at,operation) VALUES('audit-test','test-actor',?,'OPEN')").bind(leap).run();
  expect((await purgeExpiredSupport(db,'local',due-1)).auditDeleted).toBe(0);
  expect((await purgeExpiredSupport(db,'local',due)).auditDeleted).toBe(1);
  expect((await purgeExpiredSupport(db,'local',due)).auditDeleted).toBe(0);
 });
});

describe('Gated maintenance event',()=>{
 it('requires explicit enablement and matching environment before any purge',async()=>{
  const first=await accepted();await resolve(first.conversationId,2000);
  const due=supportRetentionDeadline(2000);
  const config={SUPPORT_DB:db,SUPPORT_MODE:'local',SUPPORT_ENABLED:'true',SUPPORT_MAINTENANCE_ENABLED:'true',SUPPORT_MAINTENANCE_CERTIFIED:'true'};
  await expect(maintainSupport({...config,SUPPORT_MAINTENANCE_CERTIFIED:undefined},due)).rejects.toThrow('support_maintenance_unavailable');
  await expect(maintainSupport({...config,SUPPORT_MODE:'preview'},due)).rejects.toThrow('support_maintenance_unavailable');
  expect(await count('support_conversations')).toBe(1);
  expect((await maintainSupport(config,due)).conversationsDeleted).toBe(1);
  expect((await maintainSupport(config,due)).conversationsDeleted).toBe(0);
 });
});
