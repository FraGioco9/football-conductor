// Source-only Email Routing entrypoint. No live routing/configuration shipped.
// Exact production mailbox only; synthetic tests call this with disposable D1.
// Preview public ingress is deliberately unavailable until an isolated route is certified.
import type {Database} from './database.ts';
import {SUPPORT_ADDRESS,canonicalSupportAddress,SUPPORT_LIMITS} from './support-mail-policy.ts';
import {ingestSupportText} from './support-ingest.ts';
export interface SupportIncomingEmail{
 readonly from:string;readonly to:string;readonly raw:ReadableStream<Uint8Array>;readonly rawSize:number;
 setReject(reason:string):void;
}
export interface SupportIngressEnv{
 SUPPORT_DB?:Database;SUPPORT_MODE?:string;SUPPORT_ENABLED?:string;
 SUPPORT_INGRESS_ENABLED?:string;SUPPORT_INGRESS_CERTIFIED?:string;
}
const permanent=new Set(['support_mime_invalid','support_mime_unsupported','support_mime_limit','support_body_limit','support_body_unavailable','support_ambiguous_sender','support_invalid_subject','support_invalid_envelope','support_raw_limit']);
export async function receiveSupportEmail(message:SupportIncomingEmail,env:SupportIngressEnv):Promise<void>{
 // Disabled/misconfigured service is a runtime failure, not a successful
 // delivery or permanent message-policy rejection. SMTP retry behavior is
 // unverified: keep forwarding until operational certification.
 if(env.SUPPORT_ENABLED!=='true'||env.SUPPORT_MODE!=='production'||env.SUPPORT_INGRESS_ENABLED!=='true'||env.SUPPORT_INGRESS_CERTIFIED!=='true'||!env.SUPPORT_DB)
  throw Error('support_ingress_unavailable');
 const db=env.SUPPORT_DB;
 try{
  const marker=await db.prepare('SELECT environment FROM support_store_identity WHERE singleton=1').first<{environment:string}>();
  if(marker?.environment!=='production')throw Error('support_ingress_unavailable');
 }catch{throw Error('support_ingress_unavailable')}
 if(message.to!==SUPPORT_ADDRESS||!canonicalSupportAddress(message.from)||canonicalSupportAddress(message.from)===SUPPORT_ADDRESS){
  message.setReject('Support recipient or sender not accepted.');return;
 }
 if(!Number.isSafeInteger(message.rawSize)||message.rawSize<1||message.rawSize>SUPPORT_LIMITS.rawBytes){
  message.setReject('Support message exceeds permitted size or is empty.');return;
 }
 let result:Awaited<ReturnType<typeof ingestSupportText>>;
 try{
  result=await ingestSupportText(db,{environment:'production',sender:message.from,recipient:message.to,
   now:Math.floor(Date.now()/1000),stream:message.raw,declaredSize:message.rawSize});
 }catch(error){
  if(error instanceof Error&&permanent.has(error.message)){
   message.setReject('Support message format or sender is not accepted.');return;
  }
  // No raw provider error, address, subject, body, raw MIME or fingerprint
  // is logged. Do not label a storage/stream failure as an SMTP rejection.
  throw Error('support_ingress_unavailable');
 }
 if(result.disposition!=='ACCEPTED'&&result.disposition!=='DUPLICATE')throw Error('support_ingress_unavailable');
 // Return only after durable application commit/duplicate evidence. No
 // forward(), reply(), waitUntil(), or claim of SMTP acknowledgement.
}
