// #1021: pure text-only Support policy. No provider, database or HTTP binding.
// Input must come from a separately bounded MIME parser, not browser JSON.
export const SUPPORT_ADDRESS='support@footballconductor.com';
// Proposed isolated literal, not a configured route.
export const SUPPORT_PREVIEW_ADDRESS='support-preview@footballconductor.com';
export const SUPPORT_LIMITS=Object.freeze({
 rawBytes:15*1024*1024,bodyBytes:128*1024,alternativesBytes:512*1024,
 headerBytes:64*1024,entities:50,depth:8,attachments:5,
 attachmentBytes:5*1024*1024,aggregateAttachmentBytes:8*1024*1024,
 subjectBytes:512,references:32
});
export type SupportEnvironment='local'|'preview'|'production';
// Local and Preview synthetic fixtures may still exercise the canonical mailbox.
// The external email event is stricter: Preview never accepts production mail.
export const supportMailboxAllowed=(environment:SupportEnvironment,recipient:string)=>recipient===SUPPORT_ADDRESS||environment==='preview'&&recipient===SUPPORT_PREVIEW_ADDRESS;
export type SupportStatus='OPEN'|'WAITING_FOR_REPLY'|'RESOLVED';
const utf8=new TextEncoder();
const controls=/[\x00-\x1f\x7f-\x9f]/u;
const bodyControls=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u;
const fail=(code:string):never=>{throw new Error(code)};
const bytes=(s:string)=>utf8.encode(s).byteLength;
const bounded=(n:number,max:number)=>Number.isSafeInteger(n)&&n>=0&&n<=max;

// Conservative ASCII dot-atom subset. Unsupported syntax must not be
// normalized into a different correspondent. Domain A-labels are validated.
export function canonicalSupportAddress(value:string):string|null{
 if(typeof value!=='string'||value.length>254||controls.test(value))return null;
 const parts=value.split('@');
 if(parts.length!==2)return null;
 const [local,rawDomain]=parts,domain=rawDomain.toLowerCase();
 if(local.length<1||local.length>64||! /^[A-Za-z0-9!#$%&'*+/=?^_\x60{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_\x60{|}~-]+)*$/.test(local))return null;
 if(!/^[A-Za-z0-9.-]+$/.test(rawDomain)||domain.length>253||!domain.includes('.'))return null;
 if(!domain.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))return null;
 if(/^[0-9]+$/.test(domain.split('.').at(-1)!))return null;
 try{if(new URL('https://'+domain).hostname!==domain)return null}catch{return null}
 return local+'@'+domain;
}

export async function supportReceiptFingerprint(environment:SupportEnvironment,raw:Uint8Array,sender:string,recipient:string):Promise<string>{
 if(!['local','preview','production'].includes(environment))fail('support_invalid_environment');
 if(!(raw instanceof Uint8Array)||!bounded(raw.byteLength,SUPPORT_LIMITS.rawBytes)||!raw.byteLength)fail('support_raw_limit');
 const to=canonicalSupportAddress(recipient),from=sender===''?'':canonicalSupportAddress(sender);
 if(!to||!supportMailboxAllowed(environment,to)||from===null)fail('support_invalid_envelope');
 const parts=[utf8.encode('support-receipt-v1'),utf8.encode(environment),utf8.encode(from!),utf8.encode(to!),raw];
 const framed=new Uint8Array(parts.reduce((n,p)=>n+4+p.byteLength,0));
 const view=new DataView(framed.buffer);
 let offset=0;
 for(const part of parts){view.setUint32(offset,part.byteLength,false);offset+=4;framed.set(part,offset);offset+=part.byteLength}
 const digest=await crypto.subtle.digest('SHA-256',framed);
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

export interface ParsedSupportText{
 rawBytes:number;headerBytes:number;alternativesBytes:number;entities:number;depth:number;
 attachmentSizes:readonly number[];subject:string;body:string|null;
}
// The parser must supply decoded lengths for every part (including omitted
// attachments). No attachment bytes or original HTML are returned.
export function projectSupportText(input:ParsedSupportText){
 const l=SUPPORT_LIMITS;
 if(!bounded(input.rawBytes,l.rawBytes)||input.rawBytes===0||
 !bounded(input.headerBytes,l.headerBytes)||!bounded(input.alternativesBytes,l.alternativesBytes)||
 !bounded(input.entities,l.entities)||input.entities===0||!bounded(input.depth,l.depth)||
 !Array.isArray(input.attachmentSizes)||input.attachmentSizes.length>l.attachments||
 !input.attachmentSizes.every(n=>bounded(n,l.attachmentBytes))||
 input.attachmentSizes.reduce((a,b)=>a+b,0)>l.aggregateAttachmentBytes)fail('support_mime_limit');
 if(typeof input.subject!=='string'||controls.test(input.subject)||bytes(input.subject)>l.subjectBytes)fail('support_invalid_subject');
 if(typeof input.body!=='string'||!input.body.trim()||bodyControls.test(input.body))fail('support_body_unavailable');
 const body=input.body!;
 if(bytes(body)>l.bodyBytes)fail('support_body_limit');
 return {subject:input.subject,body,omittedAttachmentCount:input.attachmentSizes.length};
}

// An untrusted external Message-ID is optional. Only a narrow safe header
// subset participates in threading; all other forms remain unassociated.
export function validSupportMessageId(value:unknown):value is string{
 return typeof value==='string'&&value.length<=254&&/^<[A-Za-z0-9.!#$%&'*+/=?^_{}|~-]+@[A-Za-z0-9.-]+>$/.test(value);
}
export interface SupportThreadCandidate{
 conversationId:string;environment:SupportEnvironment;correspondent:string;externalMessageId:string;eligible:boolean;
}
export function resolveSupportThread(environment:SupportEnvironment,correspondent:string,references:readonly string[],candidates:readonly SupportThreadCandidate[]):string|null{
 const sender=canonicalSupportAddress(correspondent);
 if(!sender||!references.length||references.length>SUPPORT_LIMITS.references||!references.every(validSupportMessageId))return null;
 const ref=new Set(references);
 const matches=candidates.filter(c=>c.environment===environment&&ref.has(c.externalMessageId));
 // Ambiguous references, expired or different-correspondent matches cannot
 // silently redirect a message into an eligible conversation.
 if(!matches.length||matches.some(c=>!c.eligible||c.correspondent!==sender||!c.conversationId))return null;
 const ids=new Set(matches.map(c=>c.conversationId));
 return ids.size===1?matches[0].conversationId:null;
}

// Requires separately verified current server-side recipient evidence.
// Agreement of untrusted envelope/From/Reply-To alone does NOT prove entitlement.
export function prepareSupportReply(input:{
 correspondent:string;verifiedRecipient:string|null;subject:string;body:string;parentMessageId?:string|null;
}){
 const to=canonicalSupportAddress(input.correspondent);
 if(!to||to===SUPPORT_ADDRESS||input.verifiedRecipient!==to)fail('support_reply_recipient_unverified');
 if(typeof input.subject!=='string'||controls.test(input.subject)||bytes(input.subject)>SUPPORT_LIMITS.subjectBytes)fail('support_invalid_subject');
 const subject=/^re:/i.test(input.subject)?input.subject:'Re: '+input.subject;
 if(bytes(subject)>SUPPORT_LIMITS.subjectBytes)fail('support_invalid_subject');
 if(typeof input.body!=='string'||!input.body.trim()||bodyControls.test(input.body)||bytes(input.body)>SUPPORT_LIMITS.bodyBytes)fail('support_invalid_reply');
 if(input.parentMessageId!=null&&!validSupportMessageId(input.parentMessageId))fail('support_invalid_parent');
 // Provider adapter must certify threading support; no fabricated Message-ID.
 return {from:SUPPORT_ADDRESS,to:to!,subject,text:input.body,inReplyTo:input.parentMessageId??null};
}
