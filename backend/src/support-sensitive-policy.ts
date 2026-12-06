// Manual restricted operations, not a new dashboard or identity provider.
// Evidence reference identifies independently reviewed evidence; it is not
// itself evidence. No email text, provider payload or raw identity document.
import {ApiError} from './errors.ts';
import {supportId,supportToken} from './support-wire.ts';
export type SensitiveOperation='VERIFY_RECIPIENT'|'REVOKE_RECIPIENT'|'RECONCILE_ACCEPTED'|'RECONCILE_REJECTED'|'HOLD'|'RELEASE_HOLD'|'ERASE'|'EXPORT_PAGE'|'CANCEL_UNCLAIMED';
export type SensitiveCommand={operation:SensitiveOperation;id:string;version:number;evidenceRef:string;attemptId:string|null;providerId:string|null;offset:number|null};
export type SensitiveAction={op:'sensitive_prepare'|'sensitive_execute';command:SensitiveCommand;confirmationId:string|null};
const invalid=()=>new ApiError(422,'invalid_support_request');
export function parseSensitiveAction(value:Record<string,unknown>):SensitiveAction{
 if(Object.keys(value).some(k=>!['op','command','confirmationId'].includes(k)))throw invalid();
 if(value.op!=='sensitive_prepare'&&value.op!=='sensitive_execute')throw invalid();
 if(value.op==='sensitive_execute'?!supportId(value.confirmationId):value.confirmationId!=null)throw invalid();
 if(!value.command||typeof value.command!=='object'||Array.isArray(value.command))throw invalid();
 const c=value.command as Record<string,unknown>;
 if(Object.keys(c).some(k=>!['operation','id','version','evidenceRef','attemptId','providerId','offset'].includes(k)))throw invalid();
 if(!supportId(c.id)||typeof c.version!=='number'||!Number.isSafeInteger(c.version)||c.version<0||!supportId(c.evidenceRef))throw invalid();
 const operation=c.operation;
 if(operation!=='VERIFY_RECIPIENT'&&operation!=='REVOKE_RECIPIENT'&&operation!=='RECONCILE_ACCEPTED'&&operation!=='RECONCILE_REJECTED'&&operation!=='HOLD'&&operation!=='RELEASE_HOLD'&&operation!=='ERASE'&&operation!=='EXPORT_PAGE'&&operation!=='CANCEL_UNCLAIMED')throw invalid();
 if(operation==='EXPORT_PAGE'?(typeof c.offset!=='number'||!Number.isSafeInteger(c.offset)||c.offset<0||c.offset>=500||c.offset%3!==0):c.offset!=null)throw invalid();
 const reconcile=operation==='RECONCILE_ACCEPTED'||operation==='RECONCILE_REJECTED'||operation==='CANCEL_UNCLAIMED';
 if(reconcile?!supportId(c.attemptId):c.attemptId!=null)throw invalid();
 // Only a confirmed acceptance has a provider reference. It is not a
 // fabricated RFC Message-ID. Manual evidence must establish exact attempt.
 if(operation==='RECONCILE_ACCEPTED'?(typeof c.providerId!=='string'||!/^[\x21-\x7e]{1,254}$/.test(c.providerId)):c.providerId!=null)throw invalid();
 return {op:value.op,confirmationId:value.op==='sensitive_execute'?value.confirmationId as string:null,command:{operation,id:c.id,version:c.version,evidenceRef:c.evidenceRef,attemptId:reconcile?c.attemptId as string:null,providerId:operation==='RECONCILE_ACCEPTED'?c.providerId as string:null,offset:operation==='EXPORT_PAGE'?c.offset as number:null}};
}
export const isSensitive=(action:{op:string}):action is SensitiveAction=>action.op==='sensitive_prepare'||action.op==='sensitive_execute';
export function sensitiveCapability(operation:SensitiveOperation){
 return operation==='VERIFY_RECIPIENT'||operation==='REVOKE_RECIPIENT'?'RECIPIENT':(operation.startsWith('RECONCILE_')||operation==='CANCEL_UNCLAIMED')?'RECOVERY':'PRIVACY';
}
export type RecentSupportAuth={sessionScope:string;authenticatedAt:number};
export function validRecentSupportAuth(value:RecentSupportAuth|undefined,now:number):value is RecentSupportAuth{
 return !!value&&supportToken(value.sessionScope)&&Number.isSafeInteger(value.authenticatedAt)&&value.authenticatedAt>0&&value.authenticatedAt<=now&&now-value.authenticatedAt<300;
}
export async function supportScope(digest:string){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('support-sensitive-session-v1:'+digest));
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
