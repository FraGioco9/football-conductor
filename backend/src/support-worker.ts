// Dedicated private Support Worker source. No Wrangler routes/bindings are
// provisioned here. Never expose this Worker publicly. The transport credential
// is separate from all session, transactional-email and account credentials.
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {httpJson,httpError,readJsonBody} from './http-contract.ts';
import {SUPPORT_INTERNAL_URL,parseSupportAction,supportActor,supportEnvironment,supportToken} from './support-wire.ts';
import {receiveSupportEmail,type SupportIncomingEmail,type SupportIngressEnv} from './support-email-event.ts';
import {isSensitive} from './support-sensitive-policy.ts';
import {executeSupportSensitive} from './support-sensitive.ts';
import {maintainSupport,type SupportMaintenanceEnv} from './support-maintenance.ts';
import {openSupportRecoveryJournal} from './support-recovery-journal.ts';
import {requireSupportRecoveryFence} from './support-recovery-fence.ts';
import {executeSupportReply} from './support-reply.ts';
import {nativeSupportReplyTransport,type SupportReplyEnv} from './support-reply-transport.ts';
import {SUPPORT_REQUEST_LIMIT} from './support-wire.ts';
import {executeSupportAction} from './support-admin-store.ts';
export interface SupportWorkerEnv extends SupportReplyEnv,SupportIngressEnv,SupportMaintenanceEnv{
 SUPPORT_DB?:Database;SUPPORT_MODE?:string;SUPPORT_INTERNAL_TOKEN?:string;SUPPORT_ENABLED?:string;
}
function equalToken(a:string,b:string){
 let different=0;
 for(let i=0;i<64;i++)different|=a.charCodeAt(i)^b.charCodeAt(i);
 return different===0;
}
export default {
 async scheduled(_event:unknown,env:SupportWorkerEnv):Promise<void>{await maintainSupport(env)},
 async email(message:SupportIncomingEmail,env:SupportWorkerEnv):Promise<void>{await receiveSupportEmail(message,env)},
 async fetch(request:Request,env:SupportWorkerEnv):Promise<Response>{
  try{
   if(request.url!==SUPPORT_INTERNAL_URL||request.method!=='POST')throw new ApiError(404,'support_unavailable');
   if(env.SUPPORT_ENABLED!=='true'||!supportEnvironment(env.SUPPORT_MODE)||!supportToken(env.SUPPORT_INTERNAL_TOKEN)||!env.SUPPORT_DB)throw new ApiError(503,'support_unavailable');
   const token=request.headers.get('X-Support-Internal');
   if(!supportToken(token)||!equalToken(token,env.SUPPORT_INTERNAL_TOKEN))throw new ApiError(403,'permission_denied');
   const actor=request.headers.get('X-Support-Actor');
   if(!supportActor(actor)||request.headers.get('X-Support-Environment')!==env.SUPPORT_MODE)throw new ApiError(403,'permission_denied');
   try{await requireSupportRecoveryFence(env,env.SUPPORT_MODE)}catch{throw new ApiError(503,'support_unavailable')}
   const action=parseSupportAction(await readJsonBody(request,SUPPORT_REQUEST_LIMIT));
   const journal=isSensitive(action)||action.op==='reply'?await openSupportRecoveryJournal(env,env.SUPPORT_MODE):undefined;
   if(isSensitive(action))return httpJson('account',200,await executeSupportSensitive(env.SUPPORT_DB,env.SUPPORT_MODE,actor,Math.floor(Date.now()/1000),{sessionScope:request.headers.get('X-Support-Session-Scope')??'',authenticatedAt:Number(request.headers.get('X-Support-Recent-Auth'))},action,journal));
   if(action.op==='reply')return httpJson('account',200,await executeSupportReply(env.SUPPORT_DB,env.SUPPORT_MODE,actor,Math.floor(Date.now()/1000),action,nativeSupportReplyTransport(env,env.SUPPORT_MODE),journal));
   return httpJson('account',200,await executeSupportAction(env.SUPPORT_DB,env.SUPPORT_MODE,actor,Math.floor(Date.now()/1000),action,nativeSupportReplyTransport(env,env.SUPPORT_MODE)));
  }catch(error){return httpError('account',error,'support_unavailable')}
 }
};
