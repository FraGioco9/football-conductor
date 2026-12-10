import type {Database} from './database.ts';
import {isSensitive,supportScope} from './support-sensitive-policy.ts';
import {ApiError} from './errors.ts';
import {httpJson,httpError,readJsonBody} from './http-contract.ts';
import {SUPPORT_INTERNAL_URL,SUPPORT_RESPONSE_LIMIT,SUPPORT_REQUEST_LIMIT,parseSupportAction,supportActor,supportEnvironment,supportToken} from './support-wire.ts';
export interface SupportAdminEnv{
 PLAYER_MODE?:string;SUPPORT_ENABLED?:string;SUPPORT_ADMIN_ACTOR_ID?:string;SUPPORT_INTERNAL_TOKEN?:string;
 SUPPORT_SERVICE?:{fetch(request:Request):Promise<Response>};
}
async function boundedResponse(response:Response){
 const reader=response.body?.getReader();
 if(!reader)throw new ApiError(503,'support_unavailable');
 const parts:Uint8Array[]=[];let total=0,reads=0;
 try{
  for(;;){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(++reads>65536||total>SUPPORT_RESPONSE_LIMIT){await reader.cancel();throw new ApiError(503,'support_unavailable')}if(part.value.byteLength)parts.push(part.value.slice())}
 }finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let at=0;for(const p of parts){bytes.set(p,at);at+=p.byteLength}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
// Caller must have already passed canonical Admin session, Origin and CSRF.
// Never forward browser cookies, actor headers, URLs or arbitrary payloads.
export async function handleAuthorizedSupport(request:Request,env:SupportAdminEnv,actor:string,session?:{db:Database;digest:string;now:number}):Promise<Response>{
 try{
  if(env.SUPPORT_ENABLED!=='true'||!supportEnvironment(env.PLAYER_MODE)||!supportActor(env.SUPPORT_ADMIN_ACTOR_ID)||!supportToken(env.SUPPORT_INTERNAL_TOKEN)||typeof env.SUPPORT_SERVICE?.fetch!=='function')throw new ApiError(503,'support_unavailable');
  if(actor!==env.SUPPORT_ADMIN_ACTOR_ID)throw new ApiError(403,'permission_denied');
  const action=parseSupportAction(await readJsonBody(request,SUPPORT_REQUEST_LIMIT));
  const headers:Record<string,string>={'Content-Type':'application/json','X-Support-Internal':env.SUPPORT_INTERNAL_TOKEN,'X-Support-Actor':actor,'X-Support-Environment':env.PLAYER_MODE};
  if(isSensitive(action)){
   if(!session)throw new ApiError(403,'permission_denied');
   const row=await session.db.prepare("SELECT s.created_at FROM player_sessions s JOIN player_accounts a ON a.id=s.account_id WHERE s.token_digest=? AND s.account_id=? AND s.created_at>? AND s.created_at<=? AND s.expires_at>? AND a.status='active' AND a.email_verified_at IS NOT NULL AND a.credential_version=s.credential_version").bind(session.digest,actor,session.now-300,session.now,session.now).first<{created_at:number}>();
   if(!row||!Number.isSafeInteger(row.created_at))throw new ApiError(403,'permission_denied');
   headers['X-Support-Recent-Auth']=String(row.created_at);
   headers['X-Support-Session-Scope']=await supportScope(session.digest);
  }
  const result=await env.SUPPORT_SERVICE.fetch(new Request(SUPPORT_INTERNAL_URL,{method:'POST',headers,body:JSON.stringify(action)}));
  if(result.status!==200){
   const code=result.status===403?'permission_denied':result.status===404?'support_unavailable':result.status===409?'support_conflict':result.status===422?'invalid_support_request':'support_unavailable';
   throw new ApiError([403,404,409,422].includes(result.status)?result.status:503,code);
  }
  if(result.headers.get('content-type')?.split(';')[0]!=='application/json')throw new ApiError(503,'support_unavailable');
  return httpJson('account',200,await boundedResponse(result));
 }catch(error){return httpError('account',error,'support_unavailable')}
}
