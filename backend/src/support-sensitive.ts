// Restricted manual operations only. Caller has authenticated session/CSRF
// and private transport; independent evidence review occurs outside this API.
import type {Database,Statement} from './database.ts';
import {ApiError} from './errors.ts';
import type {SupportEnvironment} from './support-mail-policy.ts';
import {sensitiveCapability,validRecentSupportAuth} from './support-sensitive-policy.ts';
import type {RecentSupportAuth,SensitiveAction} from './support-sensitive-policy.ts';
const conflict=()=>new ApiError(409,'support_conflict');
const identity="EXISTS(SELECT 1 FROM support_store_identity WHERE singleton=1 AND environment=?)";
const grant="EXISTS(SELECT 1 FROM support_sensitive_grants g JOIN support_admin_grants a ON a.actor_id=g.actor_id WHERE g.actor_id=? AND g.capability=? AND a.can_read=1 AND a.can_manage=1)";
const uncertain="EXISTS(SELECT 1 FROM support_reply_attempts a WHERE a.conversation_id=c.id AND a.state IN ('PENDING','UNKNOWN'))";
const held="EXISTS(SELECT 1 FROM support_preservation_holds h WHERE h.target_kind='CONVERSATION' AND h.target_id=c.id)";
export async function executeSupportSensitive(db:Database,environment:SupportEnvironment,actor:string,now:number,auth:RecentSupportAuth|undefined,action:SensitiveAction){
 if(!validRecentSupportAuth(auth,now))throw new ApiError(403,'permission_denied');
 const c=action.command,capability=sensitiveCapability(c.operation);
 if(!await db.prepare("SELECT 1 AS allowed WHERE "+identity).bind(environment).first())throw new ApiError(503,'support_unavailable');
 if(!await db.prepare("SELECT 1 AS allowed WHERE "+grant).bind(actor,capability).first())throw new ApiError(403,'permission_denied');
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([environment,actor,c.operation,c.id,c.version,c.evidenceRef,c.attemptId,c.providerId])));
 const hash=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
 // A versioned, exact conversation scope. UNKNOWN is a finished provider
 // attempt; PENDING is deliberately not recoverable while a dispatcher may
 // still be active. A separate certified quiescence process is necessary.
 let condition="c.id=? AND c.version=? AND c.purge_started_at IS NULL AND "+identity+" AND "+grant;
 const params:unknown[]=[c.id,c.version,environment,actor,capability];
 if(c.operation==='VERIFY_RECIPIENT'||c.operation==='REVOKE_RECIPIENT'){
  condition+=" AND c.restricted=0 AND (c.expires_at IS NULL OR c.expires_at>?) AND NOT "+uncertain;params.push(now);
 }else if(c.operation.startsWith('RECONCILE_')){
  condition+=" AND EXISTS(SELECT 1 FROM support_reply_attempts a WHERE a.id=? AND a.conversation_id=c.id AND a.state='UNKNOWN')";params.push(c.attemptId);
 }else if(c.operation==='ERASE'){
  condition+=" AND NOT "+uncertain+" AND NOT "+held;
 }else if(c.operation==='RELEASE_HOLD'){
  condition+=" AND "+held;
 }
 const guard="EXISTS(SELECT 1 FROM support_conversations c WHERE "+condition+")";
 if(action.op==='sensitive_prepare'){
  const id=crypto.randomUUID(),expiresAt=Math.min(now+300,auth.authenticatedAt+300);
  const inserted=await db.prepare("INSERT INTO support_sensitive_confirmations(id,actor_id,session_scope,command_hash,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE "+guard).bind(id,actor,auth.sessionScope,hash,now,expiresAt,...params).run();
  if(inserted.meta.changes!==1)throw conflict();
  return {confirmationId:id,expiresAt};
 }
 const execution=crypto.randomUUID();
 const selected="EXISTS(SELECT 1 FROM support_sensitive_confirmations WHERE id=? AND consumed_by=?)";
 const bound=[action.confirmationId,execution];
 const statements:Statement[]=[
  db.prepare("UPDATE support_sensitive_confirmations SET consumed_by=? WHERE id=? AND actor_id=? AND session_scope=? AND command_hash=? AND consumed_by IS NULL AND expires_at>? AND "+guard).bind(execution,action.confirmationId,actor,auth.sessionScope,hash,now,...params)
 ];
 const add=(sql:string,...args:unknown[])=>statements.push(db.prepare(sql).bind(...args,...bound));
 if(c.operation==='VERIFY_RECIPIENT'){
  add("INSERT INTO support_verified_recipients(conversation_id,recipient,verified_at,expires_at,verified_by) SELECT id,correspondent,?,?,? FROM support_conversations WHERE id=? AND "+selected+" ON CONFLICT(conversation_id) DO UPDATE SET recipient=excluded.recipient,verified_at=excluded.verified_at,expires_at=excluded.expires_at,verified_by=excluded.verified_by",now,now+30*86400,actor,c.id);
 }else if(c.operation==='REVOKE_RECIPIENT'){
  add("DELETE FROM support_verified_recipients WHERE conversation_id=? AND "+selected,c.id);
 }else if(c.operation==='HOLD'){
  add("INSERT INTO support_preservation_holds(target_kind,target_id,created_at,review_at) SELECT 'CONVERSATION',?,?,? WHERE "+selected+" ON CONFLICT(target_kind,target_id) DO UPDATE SET review_at=excluded.review_at,created_at=excluded.created_at",c.id,now,now+90*86400);
 }else if(c.operation==='RELEASE_HOLD'){
  add("DELETE FROM support_preservation_holds WHERE target_kind='CONVERSATION' AND target_id=? AND "+selected,c.id);
 }else if(c.operation==='ERASE'){
  // Immediately deny access and future sends. Reuse bounded physical purge
  // with an expired resolved record; no claim that provider backups are gone.
  add("UPDATE support_conversations SET restricted=1,status='RESOLVED',resolved_at=?,expires_at=? WHERE id=? AND "+selected,now-1,now,c.id);
 }else{
  const accepted=c.operation==='RECONCILE_ACCEPTED';
  add("UPDATE support_reply_attempts SET state=?,provider_id=?,sequence=CASE WHEN ?=1 THEN (SELECT version+1 FROM support_conversations WHERE id=?) ELSE NULL END WHERE id=? AND conversation_id=? AND state='UNKNOWN' AND "+selected,accepted?'ACCEPTED':'REJECTED',c.providerId,accepted?1:0,c.id,c.attemptId,c.id);
  if(accepted)add("UPDATE support_conversations SET latest_at=MAX(latest_at,(SELECT finished_at FROM support_reply_attempts WHERE id=?)) WHERE id=? AND "+selected,c.attemptId,c.id);
 }
 add("UPDATE support_conversations SET version=version+1 WHERE id=? AND "+selected,c.id);
 add("INSERT INTO support_sensitive_audit(id,actor_id,occurred_at,operation,evidence_ref) SELECT ?,?,?,?,? WHERE "+selected,execution,actor,now,c.operation,c.evidenceRef);
 const results=await db.batch(statements);
 if(results[0].meta.changes!==1||results.at(-1)?.meta.changes!==1)throw conflict();
 return {ok:true,version:c.version+1};
}
