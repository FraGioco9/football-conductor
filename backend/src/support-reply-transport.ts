// Separate native Email Sending boundary. Never shares transactional EMAIL.
// Documented structured Workers API and allowlisted reply headers. Provider
// acceptance is NOT proof of recipient delivery or an RFC Message-ID.
import {SUPPORT_ADDRESS,canonicalSupportAddress,validSupportMessageId,prepareSupportReply} from './support-mail-policy.ts';
import type {SupportEnvironment} from './support-mail-policy.ts';
export type ReplyMessage=ReturnType<typeof prepareSupportReply>;
export type ReplyOutcome={state:'ACCEPTED';providerId:string}|{state:'REJECTED'}|{state:'UNKNOWN'};
export type ReplyTransport={allows:(to:string)=>boolean;send:(message:ReplyMessage)=>Promise<ReplyOutcome>};
type NativeMessage={from:string;to:string;subject:string;text:string;headers?:Record<string,string>};
export interface SupportReplyEnv{
 SUPPORT_SEND_ENABLED?:string;SUPPORT_SEND_CERTIFIED?:string;SUPPORT_SEND_FROM?:string;
 SUPPORT_SEND_PREVIEW_RECIPIENTS?:string;SUPPORT_EMAIL?:{send(message:NativeMessage):Promise<unknown>};
}
export function validProviderId(value:unknown):value is string{
 return typeof value==='string'&&value.length>0&&value.length<=254&&/^[\x21-\x7e]+$/.test(value);
}
export function nativeSupportReplyTransport(env:SupportReplyEnv,mode:SupportEnvironment):ReplyTransport|undefined{
 if((mode!=='preview'&&mode!=='production')||env.SUPPORT_SEND_ENABLED!=='true'||env.SUPPORT_SEND_CERTIFIED!=='true'||env.SUPPORT_SEND_FROM!==SUPPORT_ADDRESS||typeof env.SUPPORT_EMAIL?.send!=='function')return;
 const binding=env.SUPPORT_EMAIL;
 const recipients=(env.SUPPORT_SEND_PREVIEW_RECIPIENTS??'').split(',');
 if(mode==='preview'&&(recipients.length>10||recipients.some(v=>canonicalSupportAddress(v)!==v||v===SUPPORT_ADDRESS)||new Set(recipients).size!==recipients.length))return;
 const allows=(to:string)=>canonicalSupportAddress(to)===to&&to!==SUPPORT_ADDRESS&&(mode==='production'||recipients.includes(to));
 return {allows,async send(message){
  if(message.from!==SUPPORT_ADDRESS||!allows(message.to)||message.inReplyTo!==null&&!validSupportMessageId(message.inReplyTo))return {state:'REJECTED'};
  // Defense in depth: even a future direct caller cannot bypass text budgets.
  try{const checked=prepareSupportReply({correspondent:message.to,verifiedRecipient:message.to,subject:message.subject,body:message.text,parentMessageId:message.inReplyTo});if(checked.subject!==message.subject)return {state:'REJECTED'}}catch{return {state:'REJECTED'}}
  const payload:NativeMessage={from:SUPPORT_ADDRESS,to:message.to,subject:message.subject,text:message.text};
  if(message.inReplyTo)payload.headers={'In-Reply-To':message.inReplyTo,'References':message.inReplyTo};
  try{
   const result=await binding.send(payload) as {messageId?:unknown}|null;
   return validProviderId(result?.messageId)?{state:'ACCEPTED',providerId:result.messageId}:{state:'UNKNOWN'};
  }catch{return {state:'UNKNOWN'}} // No provider error is certified as definitive yet.
 }};
}
