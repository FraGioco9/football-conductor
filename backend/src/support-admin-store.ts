// Support-only data plane. The application Worker never binds this database.
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {supportRetentionDeadline,inspectSupportMaintenance,SUPPORT_REVIEW_AGE,supportReviewCondition} from './support-retention.ts';
import type {SupportEnvironment} from './support-mail-policy.ts';
import {SUPPORT_PAGE,SUPPORT_DETAIL_PAGE} from './support-wire.ts';
import type {ReplyTransport} from './support-reply-transport.ts';
import type {SupportAction} from './support-wire.ts';

const eligible="c.restricted=0 AND (c.expires_at IS NULL OR c.expires_at>?)";
const identity="EXISTS(SELECT 1 FROM support_store_identity WHERE singleton=1 AND environment=?)";
const grants=(manage:boolean)=>"EXISTS(SELECT 1 FROM support_admin_grants g WHERE g.actor_id=? AND g.can_read=1"+(manage?" AND g.can_manage=1":"")+")";
const readFields="c.id,c.correspondent,c.subject,c.status,c.latest_at,c.version,COALESCE(s.revision,0) AS read_revision,CASE WHEN EXISTS(SELECT 1 FROM support_inbound_messages m WHERE m.conversation_id=c.id AND m.sequence>COALESCE(s.through_sequence,0)) THEN 1 ELSE 0 END AS unread";
const readJoin=" FROM support_conversations c LEFT JOIN support_read_state s ON s.conversation_id=c.id AND s.actor_id=?";
type Summary={id:string;correspondent:string;subject:string;status:string;latest_at:number;version:number;read_revision:number;unread:number};
const missing=()=>new ApiError(404,'support_unavailable');
const conflict=()=>new ApiError(409,'support_conflict');

async function authorize(db:Database,environment:SupportEnvironment,actor:string,manage:boolean){
 const marker=await db.prepare("SELECT environment FROM support_store_identity WHERE singleton=1").first<{environment:string}>();
 if(marker?.environment!==environment)throw new ApiError(503,'support_unavailable');
 if(!await db.prepare("SELECT 1 AS allowed FROM support_admin_grants WHERE actor_id=? AND can_read=1"+(manage?" AND can_manage=1":"")).bind(actor).first())throw new ApiError(403,'permission_denied');
}
export async function executeSupportAction(db:Database,environment:SupportEnvironment,actor:string,now:number,action:Exclude<SupportAction,{op:'reply'|'sensitive_prepare'|'sensitive_execute'}>,transport?:ReplyTransport){
 const manage=action.op==='status';
 await authorize(db,environment,actor,manage);
 if(action.op==='access'){
  const row=await db.prepare('SELECT can_manage FROM support_admin_grants WHERE actor_id=? AND can_read=1 AND '+identity).bind(actor,environment).first<{can_manage:number}>();
  if(!row)throw new ApiError(403,'permission_denied');
  return {available:true,canManage:row.can_manage===1};
 }
 const gate=eligible+" AND "+identity+" AND "+grants(manage);
 const args=[now,environment,actor];
 if(action.op==='list'){
  let where=gate,params:unknown[]=[actor,...args];
  if(action.filter==='ACTIVE')where+=" AND c.status!='RESOLVED'";
  else if(action.filter==='REVIEW'){where+=" AND "+supportReviewCondition;params.push(now-SUPPORT_REVIEW_AGE,now)}
  else if(action.filter!=='ALL'){where+=" AND c.status=?";params.push(action.filter)}
  if(action.search){where+=" AND (instr(lower(c.subject),lower(?))>0 OR instr(lower(c.correspondent),lower(?))>0)";params.push(action.search,action.search)}
  if(action.cursor){where+=" AND (c.latest_at<? OR (c.latest_at=? AND c.id>?))";params.push(action.cursor.at,action.cursor.at,action.cursor.id)}
  const rows=(await db.prepare("SELECT "+readFields+readJoin+" WHERE "+where+" ORDER BY c.latest_at DESC,c.id LIMIT "+(SUPPORT_PAGE+1)).bind(...params).all<Summary>()).results;
  const items=rows.slice(0,SUPPORT_PAGE),last=items.at(-1);
  const maintenance=await inspectSupportMaintenance(db,environment,now);
  await authorize(db,environment,actor,false);
  return {items,nextCursor:rows.length>SUPPORT_PAGE&&last?{at:last.latest_at,id:last.id}:null,maintenance};
 }
 if(action.op==='detail'){
  // Both directions use the same conversation version sequence. Outbound
  // sequence is allocated at atomic acceptance finalization, not reservation.
  // Nonaccepted attempts never become messages or advance read watermarks.
  const before=action.before??Number.MAX_SAFE_INTEGER;
  const timeline="(SELECT id,conversation_id,sequence,received_at,subject,body,omitted_attachment_count,'INBOUND' AS direction FROM support_inbound_messages WHERE conversation_id=? AND sequence<? UNION ALL SELECT id,conversation_id,sequence,finished_at AS received_at,subject,body,0,'OUTBOUND' AS direction FROM support_reply_attempts WHERE conversation_id=? AND state='ACCEPTED' AND sequence<?)";
  // Use explicit actor parameter instead of relying on a personal read row.
  const privacyFields=",CASE WHEN EXISTS(SELECT 1 FROM support_sensitive_grants g JOIN support_admin_grants a ON a.actor_id=g.actor_id WHERE g.actor_id=? AND g.capability='PRIVACY' AND a.can_read=1 AND a.can_manage=1) AND c.purge_started_at IS NULL THEN 1 ELSE 0 END AS export_granted";
  const replyFields=",CASE WHEN EXISTS(SELECT 1 FROM support_reply_grants g JOIN support_admin_grants a ON a.actor_id=g.actor_id WHERE g.actor_id=? AND a.can_manage=1 AND a.can_read=1) THEN 1 ELSE 0 END AS reply_granted"+
   ",(SELECT v.recipient FROM support_verified_recipients v WHERE v.conversation_id=c.id AND v.recipient=c.correspondent AND v.verified_at<=? AND v.expires_at>?) AS verified_recipient"+
   ",(SELECT state FROM support_reply_attempts a WHERE a.conversation_id=c.id ORDER BY CASE WHEN state IN ('PENDING','UNKNOWN') THEN 0 ELSE 1 END,created_at DESC,id DESC LIMIT 1) AS reply_state";
  const rows=(await db.prepare("SELECT "+readFields+privacyFields+replyFields+",m.id AS message_id,m.sequence,m.received_at,m.subject AS message_subject,m.body,m.omitted_attachment_count,m.direction"+readJoin+
   " LEFT JOIN "+timeline+" m ON m.conversation_id=c.id WHERE c.id=? AND "+gate+" ORDER BY m.sequence DESC LIMIT "+(SUPPORT_DETAIL_PAGE+1))
   .bind(actor,actor,now,now,actor,action.id,before,action.id,before,action.id,...args).all<Summary&{export_granted:number;reply_granted:number;verified_recipient:string|null;reply_state:string|null;message_id:string|null;sequence:number|null;received_at:number;message_subject:string;body:string;omitted_attachment_count:number;direction:'INBOUND'|'OUTBOUND'}>()).results;
  if(!rows.length)throw missing();
  const first=rows[0];
  const conversation:Summary={id:first.id,correspondent:first.correspondent,subject:first.subject,status:first.status,latest_at:first.latest_at,version:first.version,read_revision:first.read_revision,unread:first.unread};
  const page=rows.filter(r=>r.message_id!==null).slice(0,SUPPORT_DETAIL_PAGE);
  const messages=page.map(r=>({id:r.message_id!,sequence:r.sequence!,received_at:r.received_at,subject:r.message_subject,body:r.body,omitted_attachment_count:r.omitted_attachment_count,direction:r.direction})).reverse();
  const blocked=first.reply_state==='PENDING'||first.reply_state==='UNKNOWN';
  const canReply=!!(transport&&first.reply_granted===1&&first.verified_recipient===first.correspondent&&first.status!=='RESOLVED'&&!blocked&&transport.allows(first.correspondent));
  await authorize(db,environment,actor,false);
  return {conversation,messages,nextBefore:rows.length>SUPPORT_DETAIL_PAGE?messages[0].sequence:null,reply:{canReply,state:first.reply_state},privacy:{canExport:first.export_granted===1&&!blocked}};
 }
 if(action.op==='read'){
  // Explicit personal acknowledgement of the exact conversation version,
  // never implicit on list/detail. Both the conversation and read-state revision
  // are conditional so a concurrent inbound or second tab cannot be overwritten.
  const result=await db.prepare("INSERT INTO support_read_state(conversation_id,actor_id,through_sequence,revision) SELECT c.id,?,CASE WHEN ?=1 THEN 0 ELSE COALESCE((SELECT MAX(m.sequence) FROM support_inbound_messages m WHERE m.conversation_id=c.id),0) END,?+1 FROM support_conversations c WHERE c.id=? AND c.version=? AND "+gate+
   " AND COALESCE((SELECT s.revision FROM support_read_state s WHERE s.conversation_id=c.id AND s.actor_id=?),0)=? ON CONFLICT(conversation_id,actor_id) DO UPDATE SET through_sequence=excluded.through_sequence,revision=excluded.revision")
   .bind(actor,action.unread?1:0,action.readRevision,action.id,action.version,...args,actor,action.readRevision).run();
  if(result.meta.changes!==1){await authorize(db,environment,actor,false);throw conflict()}
  return {ok:true,readRevision:action.readRevision+1};
 }
 // An audit event and state update share one D1 batch and identical conditional
 // guards. No subject/address/body or conversation ID in the retained audit.
 const guard="c.id=? AND c.version=? AND "+gate+" AND c.status!=? AND (c.status!='RESOLVED' OR ?=1) AND NOT EXISTS(SELECT 1 FROM support_reply_attempts a WHERE a.conversation_id=c.id AND a.state IN ('PENDING','UNKNOWN'))";
 const condition=[action.id,action.version,...args,action.status,action.reopenConfirmed?1:0];
 const resolved=action.status==='RESOLVED'?now:null;
 const expiry=resolved===null?null:supportRetentionDeadline(resolved);
 const results=await db.batch([
  db.prepare("INSERT INTO support_status_audit(id,actor_id,occurred_at,operation,reason_code) SELECT ?,?,?,?,CASE WHEN c.status='RESOLVED' THEN 'CONTINUING_SUPPORT_NEED' ELSE NULL END FROM support_conversations c WHERE "+guard).bind(crypto.randomUUID(),actor,now,action.status,...condition),
  db.prepare("UPDATE support_conversations AS c SET status=?,resolved_at=?,expires_at=?,version=version+1 WHERE "+guard).bind(action.status,resolved,expiry,...condition)
 ]);
 if(results[0].meta.changes!==1||results[1].meta.changes!==1){await authorize(db,environment,actor,true);throw conflict()}
 return {ok:true,version:action.version+1};
}
