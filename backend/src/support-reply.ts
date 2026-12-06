// Durable human send command, no automatic retry/recovery or live provisioning.
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {prepareSupportReply} from './support-mail-policy.ts';
import type {SupportEnvironment} from './support-mail-policy.ts';
import type {ReplyTransport,ReplyOutcome} from './support-reply-transport.ts';
import {validProviderId} from './support-reply-transport.ts';
import type {SupportRecoveryJournal} from './support-recovery-journal.ts';
import type {SupportAction} from './support-wire.ts';
type Command=Extract<SupportAction,{op:'reply'}>;
type Receipt={id:string;request_hash:string;state:'PENDING'|'ACCEPTED'|'REJECTED'|'UNKNOWN'};
const identity="EXISTS(SELECT 1 FROM support_store_identity WHERE singleton=1 AND environment=?)";
const grant="EXISTS(SELECT 1 FROM support_admin_grants g JOIN support_reply_grants r ON r.actor_id=g.actor_id WHERE g.actor_id=? AND g.can_read=1 AND g.can_manage=1)";
const eligible="c.restricted=0 AND c.status!='RESOLVED' AND (c.expires_at IS NULL OR c.expires_at>?)";
const conflict=()=>new ApiError(409,'support_conflict');
async function authorize(db:Database,environment:SupportEnvironment,actor:string){
 if(!await db.prepare("SELECT 1 AS allowed WHERE "+identity).bind(environment).first())throw new ApiError(503,'support_unavailable');
 if(!await db.prepare("SELECT 1 AS allowed WHERE "+grant).bind(actor).first())throw new ApiError(403,'permission_denied');
}
function result(row:Receipt){return {receiptId:row.id,state:row.state==='PENDING'?'UNKNOWN':row.state}}
export async function executeSupportReply(db:Database,environment:SupportEnvironment,actor:string,now:number,command:Command,transport?:ReplyTransport,journal?:SupportRecoveryJournal){
 await authorize(db,environment,actor);
 if(environment!=='local'&&!journal)throw new ApiError(503,'support_unavailable');
 if(!transport)throw new ApiError(503,'support_unavailable');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([environment,actor,command.id,command.version,command.recipient,command.body])));
 const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 const lookup=()=>db.prepare("SELECT a.id,a.request_hash,a.state FROM support_reply_attempts a JOIN support_conversations c ON c.id=a.conversation_id WHERE a.id=? AND a.actor_id=? AND a.conversation_id=? AND "+eligible+" AND "+identity+" AND "+grant).bind(command.requestId,actor,command.id,now,environment,actor).first<Receipt>();
 const existing=await lookup();
 if(existing){if(existing.request_hash!==hash)throw conflict();return result(existing)}
 const row=await db.prepare("SELECT c.correspondent,c.subject,v.recipient AS verified_recipient,(SELECT m.external_message_id FROM support_inbound_messages m WHERE m.conversation_id=c.id ORDER BY m.sequence DESC LIMIT 1) AS parent FROM support_conversations c JOIN support_verified_recipients v ON v.conversation_id=c.id AND v.recipient=c.correspondent AND v.verified_at<=? AND v.expires_at>? WHERE c.id=? AND c.version=? AND "+eligible+" AND "+identity+" AND "+grant)
  .bind(now,now,command.id,command.version,now,environment,actor).first<{correspondent:string;subject:string;verified_recipient:string;parent:string|null}>();
 if(!row||row.correspondent!==command.recipient)throw conflict();
 let message:ReturnType<typeof prepareSupportReply>;
 try{message=prepareSupportReply({correspondent:row.correspondent,verifiedRecipient:row.verified_recipient,subject:row.subject,body:command.body,parentMessageId:row.parent})}
 catch{throw new ApiError(422,'invalid_support_request')}
 if(!transport.allows(message.to))throw new ApiError(403,'permission_denied');
 // Insert the in-flight receipt only if the version, recipient verification,
 // permissions and environment are still valid. Unique indexes fence concurrent
 // submissions, including different request IDs for the same version.
 const guard="c.id=? AND c.version=? AND c.correspondent=? AND "+eligible+" AND "+identity+" AND "+grant+" AND EXISTS(SELECT 1 FROM support_verified_recipients v WHERE v.conversation_id=c.id AND v.recipient=c.correspondent AND v.verified_at<=? AND v.expires_at>?)";
 const reserved=await db.prepare("INSERT INTO support_reply_attempts(id,conversation_id,actor_id,request_hash,expected_version,created_at,state,subject,body) SELECT ?,c.id,?,?,c.version,?,'PENDING',?,? FROM support_conversations c WHERE "+guard+" ON CONFLICT DO NOTHING")
  .bind(command.requestId,actor,hash,now,message.subject,message.text,command.id,command.version,message.to,now,environment,actor,now,now).run();
 if(reserved.meta.changes!==1){const prior=await lookup();if(prior&&prior.request_hash===hash)return result(prior);throw conflict()}
 // A crash from here onward leaves PENDING and must never trigger resend.
 // Atomically claim the reserved receipt immediately before provider dispatch.
 // A restricted cancellation can win only BEFORE this claim. Once claimed,
 // a crash stays fenced even if no provider call actually occurred.
 let outcome:ReplyOutcome={state:'UNKNOWN'};
 let witnessed=false;
 try{
  const fresh=Math.max(now,Math.floor(Date.now()/1000));
  const claim=await db.prepare("UPDATE support_reply_attempts SET dispatch_claimed_at=? WHERE id=? AND request_hash=? AND state='PENDING' AND dispatch_claimed_at IS NULL AND EXISTS(SELECT 1 FROM support_conversations c WHERE "+guard+")").bind(fresh,command.requestId,hash,command.id,command.version,message.to,fresh,environment,actor,fresh,fresh).run();
  if(claim.meta.changes!==1){
   const prior=await lookup();
   if(prior?.state==='REJECTED'&&prior.request_hash===hash)return result(prior);
   outcome={state:'REJECTED'};
  }
  else{
   // External claim is durable before invoking the provider. A restored
   // local receipt/version can never repeat the same witnessed dispatch.
   if(journal){
    witnessed=await journal.claimDispatch(command.requestId,command.id,command.version,fresh);
    if(!witnessed)throw Error('support_dispatch_already_witnessed');
   }
   const delivered=await transport.send(message);
   outcome=delivered?.state==='ACCEPTED'&&validProviderId(delivered.providerId)?delivered:delivered?.state==='REJECTED'?delivered:{state:'UNKNOWN'};
  }
 }catch{/* Unknown whether transport was invoked or accepted. Never retry. */}
 const finished=Math.max(now,Math.floor(Date.now()/1000));
 // If witness completion fails, retain local PENDING and external INTENT;
 // never pretend a provider result has been durably reconciled.
 if(witnessed)await journal!.finish(command.requestId,outcome.state,finished);
 // Finish receipt and increment version atomically. Update substantive
 // activity only on confirmed provider acceptance, never change case status.
 // If commit fails, original PENDING receipt continues to fence all sends.
 // If an authorized cancellation won before dispatch, return its receipt;
 // never overwrite it or manufacture acceptance.
 const final=await db.batch([
  db.prepare("UPDATE support_conversations SET version=version+1,latest_at=CASE WHEN ?='ACCEPTED' THEN MAX(latest_at,?) ELSE latest_at END WHERE id=? AND EXISTS(SELECT 1 FROM support_reply_attempts WHERE id=? AND conversation_id=support_conversations.id AND state='PENDING' AND request_hash=?) AND "+identity)
   .bind(outcome.state,finished,command.id,command.requestId,hash,environment),
  db.prepare("UPDATE support_reply_attempts SET state=?,finished_at=?,provider_id=?,sequence=CASE WHEN ?='ACCEPTED' THEN (SELECT version FROM support_conversations WHERE id=support_reply_attempts.conversation_id) ELSE NULL END WHERE id=? AND request_hash=? AND state='PENDING' AND "+identity)
   .bind(outcome.state,finished,outcome.state==='ACCEPTED'?outcome.providerId:null,outcome.state,command.requestId,hash,environment)
 ]);
 if(final[0].meta.changes!==1||final[1].meta.changes!==1){
  const prior=await lookup();
  if(prior?.state==='REJECTED'&&prior.request_hash===hash)return result(prior);
  throw new ApiError(503,'support_unavailable');
 }
 await authorize(db,environment,actor);
 return {receiptId:command.requestId,state:outcome.state};
}
