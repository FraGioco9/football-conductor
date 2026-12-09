import {beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import support from '../src/support-worker.ts';
import {openSupportRecoveryJournal,inspectSupportRestorePage,inspectSupportRestoreLocalPage,inspectSupportRestoreAuthority} from '../src/support-recovery-journal.ts';
import {executeSupportReply} from '../src/support-reply.ts';
import {maintainSupport} from '../src/support-maintenance.ts';
import {ingestSupportText} from '../src/support-ingest.ts';
import {persistSupportInbound} from '../src/support-inbound-store.ts';
import {SUPPORT_ADDRESS,SUPPORT_PREVIEW_ADDRESS} from '../src/support-mail-policy.ts';
import {purgeExpiredSupport,supportRetentionDeadline,supportConversationAccessible,supportReviewDue,inspectSupportMaintenance} from '../src/support-retention.ts';

const binding=env as {SUPPORT_DB:Database;SUPPORT_RECOVERY_DB:Database;DB:Database;SUPPORT_TEST_MIGRATIONS:readonly unknown[];SUPPORT_RECOVERY_TEST_MIGRATIONS:readonly unknown[]};
const db=binding.SUPPORT_DB,witness=binding.SUPPORT_RECOVERY_DB,epoch='a'.repeat(64);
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
beforeAll(async()=>{await applyD1Migrations(db,binding.SUPPORT_TEST_MIGRATIONS);await applyD1Migrations(witness,binding.SUPPORT_RECOVERY_TEST_MIGRATIONS)});
beforeEach(async()=>{
 await witness.batch([witness.prepare('DELETE FROM support_recovery_journal'),witness.prepare('DELETE FROM support_recovery_guard')]);
 await db.batch(['support_sensitive_confirmations','support_admin_grants','support_restore_identity','support_status_audit','support_preservation_holds','support_inbound_messages','support_receipts','support_conversations','support_store_identity'].map(t=>db.prepare('DELETE FROM '+t)));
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
 const config=()=>({SUPPORT_DB:db,SUPPORT_RECOVERY_DB:witness,SUPPORT_MODE:'production',SUPPORT_ENABLED:'true',SUPPORT_INGRESS_ENABLED:'true',SUPPORT_INGRESS_CERTIFIED:'true'});
 async function marker(mode:'preview'|'production'){
  await db.batch([db.prepare('UPDATE support_store_identity SET environment=?').bind(mode),db.prepare('INSERT INTO support_restore_identity VALUES(1,?)').bind(epoch)]);
  await witness.prepare("INSERT INTO support_recovery_guard VALUES(1,?,?,'ACTIVE')").bind(mode,epoch).run();
 }
 const productionMarker=()=>marker('production');
 function event(text='Hello',from=sender,to=SUPPORT_ADDRESS,rawSize?:number,proof?:string){
  const raw=new TextEncoder().encode('From: '+sender+'\r\nSubject: Help\r\n\r\n'+text);
  const rejected:string[]=[];
  return {rejected,message:{from,to,headers:new Headers(proof?{'X-FC-Support-Preview':proof}:{}),rawSize:rawSize??raw.length,raw:new ReadableStream<Uint8Array>({start(c){c.enqueue(raw);c.close()}}),setReject(reason:string){rejected.push(reason)}}};
 }
 it('fails closed without explicit certification or with mismatched environment, before consuming raw',async()=>{
  for(const env of [{...config(),SUPPORT_INGRESS_CERTIFIED:undefined},{...config(),SUPPORT_MODE:'preview'},config()]){
   const e=event();
   await expect(support.email(e.message,env)).rejects.toThrow('support_ingress_unavailable');
   expect(e.rejected).toEqual([]);expect(e.message.raw.locked).toBe(false);
  }
  expect(await count('support_receipts')).toBe(0);
 });
 it('isolates Preview ingress by literal route, proof, sender and independent identity',async()=>{
  await marker('preview');
  const proof='b'.repeat(64);
  const preview={...config(),SUPPORT_MODE:'preview',SUPPORT_PREVIEW_INGRESS_ENABLED:'true',SUPPORT_PREVIEW_INGRESS_SENDERS:sender,SUPPORT_PREVIEW_INGRESS_TOKEN:proof};
  for(const e of [event('Hello',sender,SUPPORT_ADDRESS,undefined,proof),event('Hello',sender,SUPPORT_PREVIEW_ADDRESS),event('Hello','other@example.invalid',SUPPORT_PREVIEW_ADDRESS,undefined,proof)]){
   await support.email(e.message,preview);expect(e.rejected).toHaveLength(1);
  }
  expect(await count('support_receipts')).toBe(0);
  for(let i=0;i<2;i++){
   const e=event('Synthetic Preview',sender,SUPPORT_PREVIEW_ADDRESS,undefined,proof);
   await support.email(e.message,preview);expect(e.rejected).toEqual([]);
  }
  expect(await count('support_inbound_messages')).toBe(1);
  await witness.prepare("UPDATE support_recovery_guard SET state='FENCED',epoch=?").bind('c'.repeat(64)).run();
  const fenced=event('Another synthetic fixture',sender,SUPPORT_PREVIEW_ADDRESS,undefined,proof);
  await expect(support.email(fenced.message,preview)).rejects.toThrow('support_ingress_unavailable');
  expect(fenced.rejected).toEqual([]);
  expect(await count('support_inbound_messages')).toBe(1);
 });
 it('fences private reads and scheduled maintenance after external epoch rotation or missing witness',async()=>{
  await productionMarker();
  await support.email(event().message,config());
  const env={...config(),SUPPORT_INTERNAL_TOKEN:'d'.repeat(64),SUPPORT_MAINTENANCE_ENABLED:'true',SUPPORT_MAINTENANCE_CERTIFIED:'true'};
  const req=()=>new Request('https://support.internal/v1',{method:'POST',headers:{'Content-Type':'application/json','X-Support-Internal':'d'.repeat(64),'X-Support-Actor':'synthetic-operator','X-Support-Environment':'production'},body:'{"op":"access"}'});
  await db.prepare("INSERT INTO support_admin_grants VALUES('synthetic-operator',1,1)").run();
  expect((await support.fetch(req(),env)).status).toBe(200);
  expect((await support.fetch(req(),{...env,SUPPORT_RECOVERY_DB:undefined})).status).toBe(503);
  expect((await support.fetch(req(),{...env,SUPPORT_RECOVERY_DB:db})).status).toBe(503);
  await witness.prepare('UPDATE support_recovery_guard SET epoch=?').bind('e'.repeat(64)).run();
  expect((await support.fetch(req(),env)).status).toBe(503);
  await expect(maintainSupport(env)).rejects.toThrow('support_maintenance_unavailable');
  expect(await count('support_inbound_messages')).toBe(1);
 });
 it('records deletion intent before purge and fences a simulated restored conversation',async()=>{
  await productionMarker();
  await support.email(event().message,config());
  const row=await db.prepare('SELECT id FROM support_conversations').first<{id:string}>();
  if(!row)throw Error('fixture');
  const resolved=Math.floor(Date.now()/1000),due=supportRetentionDeadline(resolved);
  await resolve(row.id,resolved);
  const journal=await openSupportRecoveryJournal(config(),'production');
  // Simulate witness outage at the write boundary: no local purge.
  await witness.prepare("CREATE TRIGGER witness_test_failure BEFORE INSERT ON support_recovery_journal BEGIN SELECT RAISE(ABORT,'synthetic'); END").run();
  try{await expect(purgeExpiredSupport(db,'production',due,1,journal)).rejects.toThrow();expect(await count('support_inbound_messages')).toBe(1)}
  finally{await witness.prepare('DROP TRIGGER witness_test_failure').run()}
  expect((await purgeExpiredSupport(db,'production',due,1,journal)).conversationsDeleted).toBe(1);
  expect(await witness.prepare("SELECT kind,target_id,outcome FROM support_recovery_journal").first()).toEqual({kind:'PURGE_CONVERSATION',target_id:row.id,outcome:'APPLIED'});
  // Simulate old snapshot restoring the erased case, not an actual PITR.
  await db.prepare("INSERT INTO support_conversations(id,correspondent,subject,status,created_at,latest_at) VALUES(?,'synthetic@example.invalid','synthetic','OPEN',?,?)").bind(row.id,resolved,resolved).run();
  await witness.prepare("UPDATE support_recovery_guard SET state='FENCED',epoch=?").bind('f'.repeat(64)).run();
  const review=await inspectSupportRestorePage(db,witness,'production');
  expect(review).toMatchObject({items:[{kind:'PURGE_CONVERSATION',targetId:row.id,reviewRequired:true}],activationAuthorized:false,next:null});
  await expect(support.email(event('Another').message,config())).rejects.toThrow('support_ingress_unavailable');
 });
 it('requires an independent dispatch claim, never repeats a witnessed conversation version',async()=>{
  await productionMarker();
  await support.email(event().message,config());
  const row=await db.prepare('SELECT id FROM support_conversations').first<{id:string}>();
  if(!row)throw Error('fixture');
  const t=Math.floor(Date.now()/1000),actor='synthetic-operator';
  await db.batch([db.prepare('INSERT INTO support_admin_grants VALUES(?,1,1)').bind(actor),db.prepare('INSERT INTO support_reply_grants VALUES(?)').bind(actor),db.prepare('INSERT INTO support_verified_recipients VALUES(?,?,?,?,?)').bind(row.id,sender,t-1,t+300,actor)]);
  const journal=await openSupportRecoveryJournal(config(),'production');
  const command={op:'reply' as const,id:row.id,version:1,requestId:crypto.randomUUID(),recipient:sender,body:'Synthetic reply'};
  let calls=0;
  const transport={allows:()=>true,send:async()=>{calls++;return {state:'ACCEPTED' as const,providerId:'synthetic-provider-id'}}};
  await expect(executeSupportReply(db,'production',actor,t,command,transport)).rejects.toMatchObject({status:503});
  expect(calls).toBe(0);
  expect(await executeSupportReply(db,'production',actor,t,command,transport,journal)).toMatchObject({state:'ACCEPTED'});
  expect(await witness.prepare('SELECT kind,target_id,conversation_id,expected_version,outcome FROM support_recovery_journal').first()).toEqual({kind:'DISPATCH',target_id:command.requestId,conversation_id:row.id,expected_version:1,outcome:'ACCEPTED'});
  // Old snapshot before send, even a new request ID cannot repeat that version.
  await db.batch([db.prepare('DELETE FROM support_reply_attempts'),db.prepare('UPDATE support_conversations SET version=1 WHERE id=?').bind(row.id)]);
  expect(await executeSupportReply(db,'production',actor,t,{...command,requestId:crypto.randomUUID()},transport,journal)).toMatchObject({state:'UNKNOWN'});
  expect(calls).toBe(1);
  expect(await witness.prepare('SELECT COUNT(*) AS n FROM support_recovery_journal').first()).toEqual({n:1});
  await witness.prepare("UPDATE support_recovery_guard SET state='FENCED'").run();
  expect(await inspectSupportRestorePage(db,witness,'production')).toMatchObject({items:[{kind:'DISPATCH',reviewRequired:true}],activationAuthorized:false});
 });
 it('reconciles both directions and reports missing, conflicting and unresolved receipts without mutating either store',async()=>{
  await productionMarker();await support.email(event().message,config());
  const row=await db.prepare('SELECT id FROM support_conversations').first<{id:string}>();
  if(!row)throw Error('fixture');
  const t=Math.floor(Date.now()/1000),actor='synthetic-operator';
  await db.batch([db.prepare('INSERT INTO support_admin_grants VALUES(?,1,1)').bind(actor),db.prepare('INSERT INTO support_reply_grants VALUES(?)').bind(actor),db.prepare('INSERT INTO support_verified_recipients VALUES(?,?,?,?,?)').bind(row.id,sender,t-1,t+300,actor)]);
  const journal=await openSupportRecoveryJournal(config(),'production');
  const command={op:'reply' as const,id:row.id,version:1,requestId:crypto.randomUUID(),recipient:sender,body:'Synthetic reply'};
  let calls=0;
  const transport={allows:()=>true,send:async()=>{calls++;return {state:'ACCEPTED' as const,providerId:'synthetic-provider-id'}}};
  expect(await executeSupportReply(db,'production',actor,t,command,transport,journal)).toMatchObject({state:'ACCEPTED'});
  await witness.prepare("UPDATE support_recovery_guard SET state='FENCED'").run();
  expect(await inspectSupportRestoreLocalPage(db,witness,'production')).toMatchObject({items:[{id:command.requestId,state:'ACCEPTED',reasons:[],reviewRequired:false}],next:null,activationAuthorized:false});
  expect(await inspectSupportRestorePage(db,witness,'production')).toMatchObject({items:[{reviewRequired:false}],activationAuthorized:false});
  // A stale local receipt with a different request ID conflicts with the
  // independent version claim; an incomplete local attempt needs review too.
  const orphan=crypto.randomUUID(),pending=crypto.randomUUID();
  await db.batch([db.prepare('UPDATE support_reply_attempts SET id=? WHERE id=?').bind(orphan,command.requestId),db.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,state,subject,body) VALUES(?,?,?,?,?,?,'PENDING','Synthetic','Synthetic')").bind(pending,row.id,actor,'b'.repeat(64),2,t)]);
  const first=await inspectSupportRestoreLocalPage(db,witness,'production',null,1);
  expect(first.next).not.toBeNull();expect(first.items).toHaveLength(1);
  const second=await inspectSupportRestoreLocalPage(db,witness,'production',first.next,1);
  expect(second.next).toBeNull();
  const items=[...first.items,...second.items];
  expect(items.find(x=>x.id===orphan)).toMatchObject({reviewRequired:true,reasons:['MISSING_WITNESS','VERSION_CLAIM_MISMATCH']});
  expect(items.find(x=>x.id===pending)).toMatchObject({reviewRequired:true,reasons:['MISSING_WITNESS','UNRESOLVED','UNCLAIMED','INCOMPLETE_RECEIPT']});
  expect(await inspectSupportRestorePage(db,witness,'production')).toMatchObject({items:[{reviewRequired:true}],activationAuthorized:false});
  expect(await count('support_reply_attempts')).toBe(2);expect(calls).toBe(1);
  expect(await witness.prepare('SELECT COUNT(*) AS n FROM support_recovery_journal').first()).toEqual({n:1});
 });
 it('flags historical grants and confirmation rows even when expired, and refuses review outside a fenced environment',async()=>{
  await productionMarker();await support.email(event().message,config());
  const row=await db.prepare('SELECT id FROM support_conversations').first<{id:string}>();
  if(!row)throw Error('fixture');
  await expect(inspectSupportRestoreAuthority(db,witness,'production')).rejects.toThrow('support_recovery_fenced');
  await expect(inspectSupportRestoreLocalPage(db,witness,'production')).rejects.toThrow('support_recovery_fenced');
  const actor='synthetic-operator',readOnly='synthetic-reader';
  await db.batch([db.prepare('INSERT INTO support_admin_grants VALUES(?,1,1)').bind(actor),db.prepare('INSERT INTO support_admin_grants VALUES(?,1,0)').bind(readOnly),db.prepare('INSERT INTO support_reply_grants VALUES(?)').bind(actor),db.prepare('INSERT INTO support_verified_recipients VALUES(?,?,?,?,?)').bind(row.id,sender,1,2,actor),db.prepare("INSERT INTO support_sensitive_grants VALUES(?,'RECOVERY')").bind(actor),db.prepare('INSERT INTO support_sensitive_confirmations(id,actor_id,session_scope,command_hash,created_at,expires_at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor,'synthetic-session','synthetic-hash',1,2)]);
  await witness.prepare("UPDATE support_recovery_guard SET state='FENCED',epoch=?").bind('f'.repeat(64)).run();
  expect(await inspectSupportRestoreAuthority(db,witness,'production')).toEqual({counts:{adminGrants:2,manageGrants:1,replyGrants:1,verifiedRecipients:1,sensitiveGrants:1,confirmations:1},reviewRequired:true,activationAuthorized:false});
  await expect(inspectSupportRestoreAuthority(db,witness,'preview')).rejects.toThrow('support_recovery_fenced');
  await expect(inspectSupportRestoreLocalPage(db,witness,'production',null,26)).rejects.toThrow('support_recovery_fenced');
  expect(await count('support_admin_grants')).toBe(2);expect(await count('support_sensitive_confirmations')).toBe(1);
  await db.batch([db.prepare('DELETE FROM support_sensitive_confirmations'),db.prepare('DELETE FROM support_verified_recipients'),db.prepare('DELETE FROM support_admin_grants')]);
  expect(await inspectSupportRestoreAuthority(db,witness,'production')).toEqual({counts:{adminGrants:0,manageGrants:0,replyGrants:0,verifiedRecipients:0,sensitiveGrants:0,confirmations:0},reviewRequired:false,activationAuthorized:false});
 });
 it('retains the independent claim across epoch rotation and reports unfinished intent without automatic recovery',async()=>{
  await productionMarker();await support.email(event().message,config());
  const row=await db.prepare('SELECT id FROM support_conversations').first<{id:string}>();
  if(!row)throw Error('fixture');
  const t=Math.floor(Date.now()/1000),id=crypto.randomUUID();
  const journal=await openSupportRecoveryJournal(config(),'production');
  expect(await journal!.claimDispatch(id,row.id,1,t)).toBe(true);
  await witness.prepare("UPDATE support_recovery_guard SET state='FENCED',epoch=?").bind('f'.repeat(64)).run();
  expect(await inspectSupportRestorePage(db,witness,'production')).toMatchObject({items:[{kind:'DISPATCH',outcome:'INTENT',reviewRequired:true}],activationAuthorized:false});
  await expect(openSupportRecoveryJournal(config(),'production')).rejects.toThrow('support_recovery_fenced');
  // Disposable fixture only: simulate separately reviewed epoch rotation.
  // This is NOT a procedure for reactivating a real restored database.
  await db.prepare('UPDATE support_restore_identity SET epoch=?').bind('f'.repeat(64)).run();
  await witness.prepare("UPDATE support_recovery_guard SET state='ACTIVE'").run();
  const rotated=await openSupportRecoveryJournal(config(),'production');
  expect(await rotated!.claimDispatch(crypto.randomUUID(),row.id,1,t+1)).toBe(false);
  expect(await rotated!.claimDispatch(id,row.id,1,t+1)).toBe(false);
  expect(await witness.prepare('SELECT COUNT(*) AS n FROM support_recovery_journal').first()).toEqual({n:1});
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
 it('removes expired recipient verifications in bounded cycles without touching current grants or unresolved receipts',async()=>{
  const t=100000,actor='synthetic-operator',ids=Array.from({length:52},()=>crypto.randomUUID());
  await db.batch([db.prepare('INSERT INTO support_admin_grants VALUES(?,1,1)').bind(actor),db.prepare('INSERT INTO support_reply_grants VALUES(?)').bind(actor)]);
  for(let i=0;i<ids.length;i++){
   await db.batch([
    db.prepare("INSERT INTO support_conversations(id,correspondent,subject,status,created_at,latest_at,version) VALUES(?,'synthetic@example.invalid','Synthetic','OPEN',?,?,1)").bind(ids[i],t-100,t-100),
    db.prepare("INSERT INTO support_verified_recipients VALUES(?,'synthetic@example.invalid',?,?,?)").bind(ids[i],t-100,i===51?t+1:t,actor)
   ]);
  }
  const pending=crypto.randomUUID(),unknown=crypto.randomUUID();
  await db.batch([
   db.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,dispatch_claimed_at,state,subject,body) VALUES(?,?,?,?,1,?,?,'PENDING','Synthetic','Synthetic')").bind(pending,ids[0],actor,'a'.repeat(64),t-2,t-2),
   db.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,dispatch_claimed_at,finished_at,state,subject,body) VALUES(?,?,?,?,1,?,?,?,'UNKNOWN','Synthetic','Synthetic')").bind(unknown,ids[1],actor,'b'.repeat(64),t-2,t-2,t-1)
  ]);
  const config={SUPPORT_DB:db,SUPPORT_MODE:'local',SUPPORT_ENABLED:'true',SUPPORT_MAINTENANCE_ENABLED:'true',SUPPORT_MAINTENANCE_CERTIFIED:'true'};
  expect((await inspectSupportMaintenance(db,'local',t)).expiredRecipients).toBe(51);
  await expect(maintainSupport({...config,SUPPORT_MAINTENANCE_ENABLED:'false'},t)).rejects.toThrow('support_maintenance_unavailable');
  expect(await count('support_verified_recipients')).toBe(52);
  expect((await maintainSupport(config,t)).recipientVerificationsDeleted).toBe(50);
  expect((await maintainSupport(config,t)).recipientVerificationsDeleted).toBe(1);
  expect((await maintainSupport(config,t)).recipientVerificationsDeleted).toBe(0);
  expect(await count('support_verified_recipients')).toBe(1);
  expect(await db.prepare('SELECT conversation_id FROM support_verified_recipients').first()).toEqual({conversation_id:ids[51]});
  expect(await count('support_reply_grants')).toBe(1);
  expect(await count('support_conversations')).toBe(52);
  expect((await db.prepare("SELECT COUNT(*) AS n FROM support_conversations WHERE version=1 AND status='OPEN'").first<{n:number}>())?.n).toBe(52);
  expect((await db.prepare('SELECT id,state FROM support_reply_attempts ORDER BY state').all()).results).toEqual([{id:pending,state:'PENDING'},{id:unknown,state:'UNKNOWN'}]);
  expect((await inspectSupportMaintenance(db,'local',t)).uncertainReplies).toBe(2);
  expect((await maintainSupport(config,t+1)).recipientVerificationsDeleted).toBe(1);
 });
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
