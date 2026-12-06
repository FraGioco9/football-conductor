// Source-only Email Routing entrypoint. No live routing/configuration shipped.
// Production exact mailbox; isolated Preview literal and proof for synthetic fixtures only.
import type {Database} from './database.ts';
import {SUPPORT_ADDRESS,SUPPORT_PREVIEW_ADDRESS,canonicalSupportAddress,SUPPORT_LIMITS} from './support-mail-policy.ts';
import {supportToken} from './support-wire.ts';
import {requireSupportRecoveryFence,type SupportRecoveryEnv} from './support-recovery-fence.ts';
import {ingestSupportText} from './support-ingest.ts';
export interface SupportIncomingEmail{
 readonly headers?:{get(name:string):string|null};
 readonly from:string;readonly to:string;readonly raw:ReadableStream<Uint8Array>;readonly rawSize:number;
 setReject(reason:string):void;
}
export interface SupportIngressEnv extends SupportRecoveryEnv{
 SUPPORT_DB?:Database;SUPPORT_MODE?:string;SUPPORT_ENABLED?:string;
 SUPPORT_INGRESS_ENABLED?:string;SUPPORT_INGRESS_CERTIFIED?:string;
 SUPPORT_PREVIEW_INGRESS_ENABLED?:string;SUPPORT_PREVIEW_INGRESS_SENDERS?:string;SUPPORT_PREVIEW_INGRESS_TOKEN?:string;
}
const permanent=new Set(['support_mime_invalid','support_mime_unsupported','support_mime_limit','support_body_limit','support_body_unavailable','support_ambiguous_sender','support_invalid_subject','support_invalid_envelope','support_raw_limit']);
function previewProof(message:SupportIncomingEmail,env:SupportIngressEnv){
 const senders=(env.SUPPORT_PREVIEW_INGRESS_SENDERS??'').split(',');
 const configured=env.SUPPORT_PREVIEW_INGRESS_TOKEN,proof=message.headers?.get('X-FC-Support-Preview');
 if(!supportToken(configured)||!supportToken(proof)||senders.length>10||senders.some(s=>canonicalSupportAddress(s)!==s||s===SUPPORT_ADDRESS||s===SUPPORT_PREVIEW_ADDRESS)||new Set(senders).size!==senders.length||!senders.includes(canonicalSupportAddress(message.from)??''))return false;
 let difference=0;for(let i=0;i<64;i++)difference|=configured.charCodeAt(i)^proof.charCodeAt(i);
 return difference===0;
}
export async function receiveSupportEmail(message:SupportIncomingEmail,env:SupportIngressEnv):Promise<void>{
 // Disabled/misconfigured service is a runtime failure, not a successful
 // delivery or permanent message-policy rejection. SMTP retry behavior is
 // unverified: keep forwarding until operational certification.
 const mode=env.SUPPORT_MODE;
 if(env.SUPPORT_ENABLED!=='true'||(mode!=='production'&&mode!=='preview')||!env.SUPPORT_DB||(mode==='production'?(env.SUPPORT_INGRESS_ENABLED!=='true'||env.SUPPORT_INGRESS_CERTIFIED!=='true'):(env.SUPPORT_PREVIEW_INGRESS_ENABLED!=='true'||!supportToken(env.SUPPORT_PREVIEW_INGRESS_TOKEN))))
  throw Error('support_ingress_unavailable');
 const db=env.SUPPORT_DB;
 try{
  const marker=await db.prepare('SELECT environment FROM support_store_identity WHERE singleton=1').first<{environment:string}>();
  if(marker?.environment!==mode)throw Error('support_ingress_unavailable');
  await requireSupportRecoveryFence(env,mode);
 }catch{throw Error('support_ingress_unavailable')}
 const target=mode==='production'?SUPPORT_ADDRESS:SUPPORT_PREVIEW_ADDRESS;
 if(message.to!==target||!canonicalSupportAddress(message.from)||canonicalSupportAddress(message.from)===SUPPORT_ADDRESS||canonicalSupportAddress(message.from)===SUPPORT_PREVIEW_ADDRESS||mode==='preview'&&!previewProof(message,env)){
  message.setReject('Support recipient or sender not accepted.');return;
 }
 if(!Number.isSafeInteger(message.rawSize)||message.rawSize<1||message.rawSize>SUPPORT_LIMITS.rawBytes){
  message.setReject('Support message exceeds permitted size or is empty.');return;
 }
 let result:Awaited<ReturnType<typeof ingestSupportText>>;
 try{
  result=await ingestSupportText(db,{environment:mode,sender:message.from,recipient:message.to,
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
