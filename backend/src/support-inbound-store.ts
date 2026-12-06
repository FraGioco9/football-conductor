// Isolated Support storage. No active Worker or Admin route calls this module.
// Only a trusted bounded MIME parser/ingestion handler may construct inputs.
import type {Database} from './database.ts';
import {canonicalSupportAddress,projectSupportText,supportReceiptFingerprint,validSupportMessageId,SUPPORT_ADDRESS,SUPPORT_PREVIEW_ADDRESS,supportMailboxAllowed,SUPPORT_LIMITS} from './support-mail-policy.ts';
import type {ParsedSupportText,SupportEnvironment} from './support-mail-policy.ts';

type QuarantineReason='BODY_UNAVAILABLE'|'AMBIGUOUS_SENDER'|'MALFORMED_SAFE_METADATA';
type Envelope={environment:SupportEnvironment;sender:string;recipient:string;raw:Uint8Array;now:number};
export type SupportIngestInput=Envelope&(
 {disposition:'ACCEPTED';parsed:ParsedSupportText;externalMessageId?:string|null;references:readonly string[]}
 |{disposition:'QUARANTINED';reason:QuarantineReason}
);
export type SupportIngestResult={disposition:'DUPLICATE'}|{disposition:'QUARANTINED';receiptId:string}|{disposition:'ACCEPTED';conversationId:string;messageId:string};

const quarantineReasons=['BODY_UNAVAILABLE','AMBIGUOUS_SENDER','MALFORMED_SAFE_METADATA'];
const thirtyDays=30*24*60*60;
// Identity is checked before work and again in the transactional INSERT.
// A missing/mismatched marker must never fall back to another database.
async function requireSupportIdentity(db:Database,environment:SupportEnvironment){
 const row=await db.prepare('SELECT environment FROM support_store_identity WHERE singleton=1').first<{environment:string}>();
 if(row?.environment!==environment)throw Error('support_store_unavailable');
}

export async function persistSupportInbound(db:Database,input:SupportIngestInput):Promise<SupportIngestResult>{
 if(!Number.isSafeInteger(input.now)||input.now<0||input.now>253402300799-thirtyDays)throw Error('support_invalid_time');
 if(!supportMailboxAllowed(input.environment,input.recipient))throw Error('support_invalid_envelope');
 const fingerprint=await supportReceiptFingerprint(input.environment,input.raw,input.sender,input.recipient);
 const sender=canonicalSupportAddress(input.sender);
 const attempt=crypto.randomUUID();
 await requireSupportIdentity(db,input.environment);
 if(input.disposition==='QUARANTINED'){
  if(!quarantineReasons.includes(input.reason))throw Error('support_invalid_quarantine');
  const results=await db.batch([
   db.prepare("INSERT INTO support_receipts(fingerprint,attempt_id,disposition,received_at,quarantine_reason,expires_at) SELECT ?,?,'QUARANTINED',?,?,? FROM support_store_identity WHERE singleton=1 AND environment=? ON CONFLICT(fingerprint) DO NOTHING")
    .bind(fingerprint,attempt,input.now,input.reason,input.now+thirtyDays,input.environment)
  ]);
  if(results[0]?.meta.changes===1)return {disposition:'QUARANTINED',receiptId:attempt};
  await requireSupportIdentity(db,input.environment);
  const existing=await db.prepare('SELECT 1 AS present FROM support_receipts WHERE fingerprint=?').bind(fingerprint).first<{present:number}>();
  if(existing?.present===1)return {disposition:'DUPLICATE'};
  throw Error('support_store_unavailable');
 }
 if(input.disposition!=='ACCEPTED'||!sender||(sender===SUPPORT_ADDRESS||sender===SUPPORT_PREVIEW_ADDRESS)||input.parsed.rawBytes!==input.raw.byteLength)throw Error('support_invalid_ingest');
 const projection=projectSupportText(input.parsed);
 const external=validSupportMessageId(input.externalMessageId)?input.externalMessageId:null;
 // Invalid/over-budget reference lists do not join a thread. The authoritative
 // match is resolved INSIDE the same atomic batch as persistence, not from an
 // earlier read. All matching rows must belong to one eligible correspondent.
 const refs=input.references.length<=SUPPORT_LIMITS.references&&input.references.every(validSupportMessageId)?[...new Set(input.references)]:[];
 const newId=crypto.randomUUID(),messageId=crypto.randomUUID();
 const matchSql=refs.length?
  "(SELECT CASE WHEN COUNT(*)>0 AND COUNT(DISTINCT c.id)=1 AND SUM(CASE WHEN c.correspondent=? AND c.restricted=0 AND (c.expires_at IS NULL OR c.expires_at>?) THEN 1 ELSE 0 END)=COUNT(*) THEN MIN(c.id) END FROM support_inbound_messages m JOIN support_conversations c ON c.id=m.conversation_id WHERE m.external_message_id IN ("+refs.map(()=>'?').join(',')+"))":"NULL";
 const matchArgs=refs.length?[sender,input.now,...refs]:[];
 const results=await db.batch([
  db.prepare("INSERT INTO support_receipts(fingerprint,attempt_id,disposition,conversation_id,received_at) SELECT ?,?,'ACCEPTED',COALESCE("+matchSql+",?),? FROM support_store_identity WHERE singleton=1 AND environment=? ON CONFLICT(fingerprint) DO NOTHING")
   .bind(fingerprint,attempt,...matchArgs,newId,input.now,input.environment),
  db.prepare("INSERT INTO support_conversations(id,correspondent,subject,status,created_at,latest_at) SELECT conversation_id,?,?,'OPEN',?,? FROM support_receipts WHERE attempt_id=? AND conversation_id=?")
   .bind(sender,projection.subject,input.now,input.now,attempt,newId),
  db.prepare("INSERT INTO support_inbound_messages(id,conversation_id,fingerprint,external_message_id,sequence,received_at,subject,body,omitted_attachment_count) SELECT ?,r.conversation_id,r.fingerprint,?,c.version+1,?,?,?,? FROM support_receipts r JOIN support_conversations c ON c.id=r.conversation_id WHERE r.attempt_id=?")
   .bind(messageId,external,input.now,projection.subject,projection.body,projection.omittedAttachmentCount,attempt),
  db.prepare("UPDATE support_conversations SET status='OPEN',resolved_at=NULL,expires_at=NULL,latest_at=MAX(latest_at,?),version=version+1 WHERE id=(SELECT conversation_id FROM support_receipts WHERE attempt_id=?)")
   .bind(input.now,attempt)
 ]);
 if(results[0]?.meta.changes===0){
  await requireSupportIdentity(db,input.environment);
  const existing=await db.prepare('SELECT 1 AS present FROM support_receipts WHERE fingerprint=?').bind(fingerprint).first<{present:number}>();
  if(existing?.present===1)return {disposition:'DUPLICATE'};
  throw Error('support_store_unavailable');
 }
 if(results[0]?.meta.changes!==1||results[2]?.meta.changes!==1||results[3]?.meta.changes!==1)throw Error('support_commit_unconfirmed');
 const receipt=await db.prepare("SELECT conversation_id FROM support_receipts WHERE attempt_id=? AND disposition='ACCEPTED'").bind(attempt).first<{conversation_id:string}>();
 if(!receipt?.conversation_id)throw Error('support_commit_unconfirmed');
 return {disposition:'ACCEPTED',conversationId:receipt.conversation_id,messageId};
}
