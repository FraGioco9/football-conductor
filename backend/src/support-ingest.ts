import type {Database} from './database.ts';
import type {SupportEnvironment} from './support-mail-policy.ts';
import {readSupportRaw} from './support-raw-reader.ts';
import {parseSupportMime} from './support-mime.ts';
import {persistSupportInbound} from './support-inbound-store.ts';

// Internal source-only orchestration; the dedicated email event calls this.
// No configured routing, public HTTP endpoint or SMTP acknowledgement guarantee.
export async function ingestSupportText(db:Database,input:{
 environment:SupportEnvironment;sender:string;recipient:string;now:number;
 stream:ReadableStream<Uint8Array>;declaredSize?:number;
}){
 const raw=await readSupportRaw(input.stream,input.declaredSize);
 const parsed=parseSupportMime(raw,input.sender,input.recipient,input.environment);
 // Unsupported input is explicitly rejected above, not acknowledged with a
 // reason-only receipt that would irreversibly lose otherwise readable mail.
 return persistSupportInbound(db,{environment:input.environment,sender:input.sender,recipient:input.recipient,
  now:input.now,raw,disposition:'ACCEPTED',...parsed});
}
