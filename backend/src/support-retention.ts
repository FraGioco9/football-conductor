// #1021: bounded expiry maintenance for isolated text-only Support D1.
// No scheduler, remote invocation, Admin action, or provider backup mutation.
import type {Database} from './database.ts';
import type {SupportRecoveryJournal} from './support-recovery-journal.ts';
import type {SupportEnvironment} from './support-mail-policy.ts';
const DAY=86400;
export const SUPPORT_PURGE_LIMIT=25;
export const SUPPORT_PURGE_ROWS=50;
export function supportRetentionDeadline(resolvedAt:number):number{
 if(!Number.isSafeInteger(resolvedAt)||resolvedAt<0||resolvedAt>253370764799)throw Error('support_invalid_time');
 const date=new Date(resolvedAt*1000),day=date.getUTCDate();
 date.setUTCDate(1);date.setUTCFullYear(date.getUTCFullYear()+1);
 const max=new Date(date.getTime());max.setUTCMonth(max.getUTCMonth()+1,0);
 date.setUTCDate(Math.min(day,max.getUTCDate()));
 return date.getTime()/1000;
}
export function supportReviewDue(latestAt:number,now:number):boolean{
 return Number.isSafeInteger(latestAt)&&latestAt>=0&&Number.isSafeInteger(now)&&now-latestAt>=30*DAY;
}
export function supportConversationAccessible(row:{restricted:number;expires_at:number|null},now:number):boolean{
 return Number.isSafeInteger(now)&&now>=0&&row.restricted===0&&(row.expires_at===null||Number.isSafeInteger(row.expires_at)&&row.expires_at>now);
}
const identity="EXISTS(SELECT 1 FROM support_store_identity WHERE singleton=1 AND environment=?)";
const noUncertain=(target:string)=>"NOT EXISTS(SELECT 1 FROM support_reply_attempts a WHERE a.conversation_id="+target+" AND a.state IN ('PENDING','UNKNOWN'))";
const noHold=(kind:string,target:string)=>"NOT EXISTS(SELECT 1 FROM support_preservation_holds h WHERE h.target_kind='"+kind+"' AND h.target_id="+target+")";
async function checkIdentity(db:Database,environment:SupportEnvironment){
 if(!['local','preview','production'].includes(environment))throw Error('support_store_unavailable');
 const row=await db.prepare('SELECT environment FROM support_store_identity WHERE singleton=1').first<{environment:string}>();
 if(row?.environment!==environment)throw Error('support_store_unavailable');
}
// Shared metadata-only review condition, also used by the Admin list.
export const SUPPORT_REVIEW_AGE=30*DAY;
export const supportReviewCondition="c.status!='RESOLVED' AND c.restricted=0 AND c.latest_at>=0 AND c.latest_at<=? AND (c.expires_at IS NULL OR c.expires_at>?)";
export async function inspectSupportMaintenance(db:Database,environment:SupportEnvironment,now:number){
 if(!Number.isSafeInteger(now)||now<0||now>253402300799-30*DAY)throw Error('support_invalid_purge');
 await checkIdentity(db,environment);
 const summary=await db.prepare("SELECT "+
  "(SELECT COUNT(*) FROM support_conversations c WHERE "+supportReviewCondition+") AS reviewDue,"+
  "(SELECT COUNT(*) FROM support_conversations c WHERE status='RESOLVED' AND expires_at<=?) AS expiredCases,"+
  "(SELECT COUNT(*) FROM support_conversations c WHERE status='RESOLVED' AND expires_at<=? AND "+noHold('CONVERSATION','c.id')+" AND "+noUncertain('c.id')+") AS purgeableCases,"+
  "(SELECT COUNT(*) FROM support_preservation_holds WHERE review_at<=?) AS holdsDue,"+
  "(SELECT COUNT(*) FROM support_receipts r WHERE disposition='QUARANTINED' AND expires_at<=? AND "+noHold('QUARANTINE','r.attempt_id')+") AS quarantineDue,"+
  "(SELECT COUNT(*) FROM support_receipts r WHERE disposition='TOMBSTONE' AND expires_at<=? AND NOT EXISTS(SELECT 1 FROM support_inbound_messages m WHERE m.fingerprint=r.fingerprint)) AS tombstonesDue,"+
  "(SELECT COUNT(*) FROM support_verified_recipients WHERE expires_at<=?) AS expiredRecipients,"+
  "(SELECT COUNT(*) FROM support_sensitive_confirmations WHERE expires_at<=?) AS expiredConfirmations,"+
  "(SELECT COUNT(*) FROM support_reply_attempts WHERE state IN ('PENDING','UNKNOWN')) AS uncertainReplies")
  .bind(now-SUPPORT_REVIEW_AGE,now,now,now,now,now,now,now,now).first<{reviewDue:number;expiredCases:number;purgeableCases:number;holdsDue:number;quarantineDue:number;tombstonesDue:number;expiredRecipients:number;expiredConfirmations:number;uncertainReplies:number}>();
 if(!summary)throw Error('support_store_unavailable');
 await checkIdentity(db,environment);
 return {...summary,blockedExpiredCases:summary.expiredCases-summary.purgeableCases};
}
export async function purgeExpiredSupport(db:Database,environment:SupportEnvironment,now:number,limit=SUPPORT_PURGE_LIMIT,journal?:SupportRecoveryJournal){
 if(!Number.isSafeInteger(now)||now<0||now>253402300799-30*DAY||!Number.isSafeInteger(limit)||limit<1||limit>SUPPORT_PURGE_LIMIT)throw Error('support_invalid_purge');
 await checkIdentity(db,environment);
 if(environment!=='local'&&!journal)throw Error('support_recovery_fenced');
 // This deliberately excludes held items regardless of review expiry. They
 // require human review, never automatic release or access expansion.
 const rows=await db.prepare("SELECT kind,id FROM ("+
  "SELECT 'CONVERSATION' AS kind,id,expires_at AS due FROM support_conversations c WHERE status='RESOLVED' AND expires_at<=? AND "+noHold('CONVERSATION','c.id')+" AND "+noUncertain('c.id')+
  " UNION ALL SELECT 'QUARANTINE',attempt_id,expires_at FROM support_receipts r WHERE disposition='QUARANTINED' AND expires_at<=? AND "+noHold('QUARANTINE','r.attempt_id')+
  " UNION ALL SELECT 'TOMBSTONE',attempt_id,expires_at FROM support_receipts r WHERE disposition='TOMBSTONE' AND expires_at<=? AND NOT EXISTS(SELECT 1 FROM support_inbound_messages m WHERE m.fingerprint=r.fingerprint)"+
  ") ORDER BY due,kind,id LIMIT ?").bind(now,now,now,limit).all<{kind:string;id:string}>();
 const out={selected:rows.results.length,conversationsDeleted:0,messagesDeleted:0,receiptsMinimized:0,tombstonesDeleted:0,auditDeleted:0,recipientVerificationsDeleted:0,confirmationsDeleted:0};
 for(const target of rows.results){
  const kind=target.kind==='CONVERSATION'?'PURGE_CONVERSATION':target.kind==='QUARANTINE'?'PURGE_QUARANTINE':'PURGE_TOMBSTONE';
  const intent=journal?await journal.beginDeletion(kind,target.id,now):undefined;
  let changed=0;
  if(target.kind==='CONVERSATION'){
   // Every stage rechecks current expiry, hold and environment inside the
   // same transaction. First logically restrict, then delete bounded batches.
   // Receipts remain associated until all original text is gone.
   const eligible="id=? AND status='RESOLVED' AND expires_at<=? AND "+identity+" AND "+noHold('CONVERSATION','support_conversations.id')+" AND "+noUncertain('support_conversations.id');
   const started="EXISTS(SELECT 1 FROM support_conversations c WHERE c.id=? AND c.restricted=1 AND c.purge_started_at IS NOT NULL AND c.status='RESOLVED' AND c.expires_at<=? AND "+noHold('CONVERSATION','c.id')+" AND "+noUncertain('c.id')+") AND "+identity;
   const args=[target.id,now,environment];
   const result=await db.batch([
    db.prepare("UPDATE support_conversations SET restricted=1,purge_started_at=COALESCE(purge_started_at,?),version=version+1 WHERE "+eligible+" AND purge_started_at IS NULL").bind(now,...args),
    db.prepare("DELETE FROM support_inbound_messages WHERE id IN (SELECT id FROM support_inbound_messages WHERE conversation_id=? ORDER BY received_at,id LIMIT "+SUPPORT_PURGE_ROWS+") AND "+started).bind(target.id,...args),
    db.prepare("UPDATE support_receipts SET disposition='TOMBSTONE',conversation_id=NULL,quarantine_reason=NULL,expires_at=MAX(?,received_at+?) WHERE fingerprint IN (SELECT fingerprint FROM support_receipts WHERE conversation_id=? AND disposition='ACCEPTED' ORDER BY fingerprint LIMIT "+SUPPORT_PURGE_ROWS+") AND "+started+" AND NOT EXISTS(SELECT 1 FROM support_inbound_messages WHERE conversation_id=?)").bind(now+30*DAY,30*DAY,target.id,...args,target.id),
    db.prepare("DELETE FROM support_reply_attempts WHERE id IN (SELECT id FROM support_reply_attempts WHERE conversation_id=? ORDER BY created_at,id LIMIT "+SUPPORT_PURGE_ROWS+") AND "+started).bind(target.id,...args),
    db.prepare("DELETE FROM support_conversations WHERE "+eligible+" AND restricted=1 AND purge_started_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM support_inbound_messages WHERE conversation_id=support_conversations.id) AND NOT EXISTS(SELECT 1 FROM support_receipts WHERE conversation_id=support_conversations.id) AND NOT EXISTS(SELECT 1 FROM support_reply_attempts WHERE conversation_id=support_conversations.id)").bind(...args)
   ]);
   changed=result.reduce((sum,row)=>sum+row.meta.changes,0);
   out.messagesDeleted+=result[1].meta.changes;out.receiptsMinimized+=result[2].meta.changes;out.conversationsDeleted+=result[4].meta.changes;
  }else if(target.kind==='QUARANTINE'){
   const result=await db.prepare("UPDATE support_receipts SET disposition='TOMBSTONE',quarantine_reason=NULL,expires_at=MAX(?,received_at+?) WHERE attempt_id=? AND disposition='QUARANTINED' AND expires_at<=? AND "+identity+" AND "+noHold('QUARANTINE','support_receipts.attempt_id')).bind(now+30*DAY,30*DAY,target.id,now,environment).run();
   changed=result.meta.changes;
   out.receiptsMinimized+=result.meta.changes;
  }else if(target.kind==='TOMBSTONE'){
   const result=await db.prepare("DELETE FROM support_receipts WHERE attempt_id=? AND disposition='TOMBSTONE' AND expires_at<=? AND "+identity+" AND NOT EXISTS(SELECT 1 FROM support_inbound_messages m WHERE m.fingerprint=support_receipts.fingerprint)").bind(target.id,now,environment).run();
   changed=result.meta.changes;
   out.tombstonesDeleted+=result.meta.changes;
  }else throw Error('support_invalid_purge_target');
  if(intent)await journal!.finish(intent,changed?'APPLIED':'NO_EFFECT',Math.max(now,Math.floor(Date.now()/1000)));
 }
 // Minimized status audit has its own calendar-year clock. Select oldest
 // bounded candidates, then recheck exact occurrence and environment at delete.
 // A year is at least 365 days; exact calendar expiry handles leap dates.
 const audit=(await db.prepare('SELECT id,occurred_at FROM support_status_audit WHERE occurred_at<=? ORDER BY occurred_at,id LIMIT '+SUPPORT_PURGE_ROWS).bind(now-365*DAY).all<{id:string;occurred_at:number}>()).results;
 for(const row of audit){
  if(supportRetentionDeadline(row.occurred_at)>now)continue;
  const removed=await db.prepare('DELETE FROM support_status_audit WHERE id=? AND occurred_at=? AND '+identity).bind(row.id,row.occurred_at,environment).run();
  out.auditDeleted+=removed.meta.changes;
 }
 const sensitiveAudit=(await db.prepare('SELECT id,occurred_at FROM support_sensitive_audit WHERE occurred_at<=? ORDER BY occurred_at,id LIMIT '+SUPPORT_PURGE_ROWS).bind(now-365*DAY).all<{id:string;occurred_at:number}>()).results;
 for(const row of sensitiveAudit){
  if(supportRetentionDeadline(row.occurred_at)>now)continue;
  const removed=await db.prepare('DELETE FROM support_sensitive_audit WHERE id=? AND occurred_at=? AND '+identity).bind(row.id,row.occurred_at,environment).run();
  out.auditDeleted+=removed.meta.changes;
 }
 // Expiry already denies dispatch. Removing a stale verification neither
 // revokes a current one nor unlocks a pending/unknown receipt. Recheck
 // expiry and environment in the same bounded SQL statement.
 const recipients=await db.prepare('DELETE FROM support_verified_recipients WHERE conversation_id IN (SELECT conversation_id FROM support_verified_recipients WHERE expires_at<=? ORDER BY expires_at,conversation_id LIMIT '+SUPPORT_PURGE_ROWS+') AND expires_at<=? AND '+identity).bind(now,now,environment).run();
 out.recipientVerificationsDeleted=recipients.meta.changes;
 const confirmations=await db.prepare('DELETE FROM support_sensitive_confirmations WHERE id IN (SELECT id FROM support_sensitive_confirmations WHERE expires_at<=? ORDER BY expires_at,id LIMIT '+SUPPORT_PURGE_ROWS+') AND expires_at<=? AND '+identity).bind(now,now,environment).run();
 out.confirmationsDeleted=confirmations.meta.changes;
 await checkIdentity(db,environment);
 return out;
}
