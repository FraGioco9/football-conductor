/** Unregistered G08-A3 Cloudflare Durable Object transport candidate.
 * The classic DO fetch interface intentionally has no public Worker route.
 * Only the trusted internal stub may reach it. A separate verified operator
 * service is mandatory for recovery; no configuration or bindings exist yet.
 */
import {ApiError} from './errors.ts';
import {createG08RestoreAuthority,initializeFreshG08Authority,type G08AuthorityStorage,type G08AuthorityTransaction} from './private-finance-restore-authority.ts';
import type {G08Fence,G08Grant} from './private-finance-g08.ts';

export type G08RestoreTarget=Parameters<typeof createG08RestoreAuthority>[1];
type Target=G08RestoreTarget;
export type RecoveryCommand=
 | {kind:'bootstrap';proof:string}
 | {kind:'inspect'}
 | {kind:'fence';operation:string;epoch:string}
 | {kind:'terminate';operation:string;epoch:string;grantId:string;proof:string}
 | {kind:'begin';operation:string;epoch:string;proof:string}
 | {kind:'resume';operation:string;epoch:string;proof:string};
export type OperatorRequest={command:RecoveryCommand;attestation:string};
type OperatorVerifier=(target:Readonly<Target>,request:Readonly<OperatorRequest>)=>Promise<boolean>;
type DurableStorage={transaction<T>(callback:(tx:G08AuthorityTransaction)=>Promise<T>):Promise<T>};
type Stub={fetch(request:Request):Promise<Response>};
const host='https://g08-authority.internal';
const unavailable=()=>new ApiError(503,'private_finance_unavailable');
const denied=()=>new ApiError(403,'private_finance_forbidden');
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const isGrant=(g:unknown):g is G08Grant=>exact(g,['id','epoch','environment','binding','deadline'])&&hex(g.id)&&hex(g.epoch)&&hex(g.binding)&&typeof g.environment==='string'&&typeof g.deadline==='number'&&Number.isSafeInteger(g.deadline)&&g.deadline>0;
const json=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0'}});
/** Use the actual transaction's get/put, never top-level storage operations.
 * Cloudflare commits transactional writes before its output gate releases
 * responses. No allowUnconfirmed, caching, automatic bootstrap or fallback. */
export function adaptG08DurableStorage(storage:DurableStorage):G08AuthorityStorage{
 if(!storage||typeof storage.transaction!=='function')throw unavailable();
 return {transaction:callback=>storage.transaction(tx=>callback({
  get:<T>(key:string)=>tx.get<T>(key),
  put:<T>(key:string,value:T)=>tx.put(key,value)
 }))};
}
export async function boundedG08Json(request:Request|Response):Promise<unknown>{
 const limit=8192,reader=request.body?.getReader();
 if(!reader)throw unavailable();
 let bytes=0;const chunks:Uint8Array[]=[];
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   bytes+=value.byteLength;if(bytes>limit){await reader.cancel();throw unavailable()}
   chunks.push(value);
  }
  const body=new Uint8Array(bytes);let offset=0;
  for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));
 }catch{throw unavailable()}finally{reader.releaseLock()}
}
export function parseG08RecoveryCommand(value:unknown):RecoveryCommand{
 if(!object(value))throw denied();
 if(exact(value,['kind'])&&value.kind==='inspect')return {kind:'inspect'};
 if(exact(value,['kind','proof'])&&value.kind==='bootstrap'&&hex(value.proof))return {kind:'bootstrap',proof:value.proof};
 if(exact(value,['kind','operation','epoch'])&&value.kind==='fence'&&hex(value.operation)&&hex(value.epoch))return {kind:'fence',operation:value.operation,epoch:value.epoch};
 if(exact(value,['kind','operation','epoch','proof'])&&(value.kind==='begin'||value.kind==='resume')&&hex(value.operation)&&hex(value.epoch)&&hex(value.proof))
  return {kind:value.kind,operation:value.operation,epoch:value.epoch,proof:value.proof};
 if(exact(value,['kind','operation','epoch','grantId','proof'])&&value.kind==='terminate'&&hex(value.operation)&&hex(value.epoch)&&hex(value.grantId)&&hex(value.proof))
  return {kind:'terminate',operation:value.operation,epoch:value.epoch,grantId:value.grantId,proof:value.proof};
 throw denied();
}
/** The recovery verifier is a trusted dependency of the authority only.
 * It must authenticate the operator, bind the exact target and canonical
 * command, enforce freshness/replay policy, and verify external evidence.
 * Missing verifier denies ALL administrative requests, including bootstrap.
 * A string formatted as a proof is never sufficient. */
export function createG08DurableEndpoint(storage:DurableStorage,target:Target,now:()=>number,verifyOperator?:OperatorVerifier){
 const identity=Object.freeze({...target}),adapted=adaptG08DurableStorage(storage),authority=createG08RestoreAuthority(adapted,identity,now);
 return {async fetch(request:Request):Promise<Response>{
  try{
   const url=new URL(request.url);
   // DO stubs normalize the incoming Host to an internal workerd URL.
   // Namespace binding is the capability boundary; validate exact method/path,
   // but do not bind authorization to a caller-supplied origin string.
   if(url.search||url.hash||request.method!=='POST'||!['/acquire','/finalize','/discard','/operator'].includes(url.pathname))return json(404,{error:'not_found'});
   if(request.headers.get('Content-Type')!=='application/json')throw denied();
   if(url.pathname==='/operator'&&!verifyOperator)throw denied();
   const body=await boundedG08Json(request);
   if(url.pathname==='/acquire'){
    if(!exact(body,['environment','binding'])||body.environment!==identity.environment||!hex(body.binding))throw denied();
    return json(200,await authority.readFence.acquire(identity.environment,body.binding));
   }
   if(url.pathname==='/finalize'||url.pathname==='/discard'){
    if(!isGrant(body)||body.environment!==identity.environment)throw denied();
    if(url.pathname==='/finalize')return json(200,{valid:await authority.readFence.finalize(body)});
    await authority.readFence.discard(body);return json(200,{discarded:true});
   }
   if(!exact(body,['command','attestation'])||typeof body.attestation!=='string'||body.attestation.length<1||body.attestation.length>4096)throw denied();
   const command=Object.freeze(parseG08RecoveryCommand(body.command));
   const input=Object.freeze({command,attestation:body.attestation});
   if(await verifyOperator!(identity,input)!==true)throw denied();
   const r=authority.recovery;
   switch(command.kind){
    case 'bootstrap':return json(200,{epoch:await initializeFreshG08Authority(adapted,identity,command.proof)});
    case 'inspect':return json(200,await r.inspect());
    case 'fence':return json(200,await r.fence(command.operation,command.epoch));
    case 'terminate':return json(200,{terminated:await r.attestTerminated(command.operation,command.epoch,command.grantId,command.proof)});
    case 'begin':return json(200,{accepted:await r.beginReconciliation(command.operation,command.epoch,command.proof)});
    case 'resume':return json(200,{epoch:await r.resume(command.operation,command.epoch,command.proof)});
   }
  }catch(e){
   const status=e instanceof ApiError&&[403,409,503].includes(e.status)?e.status:503;
   return json(status,{error:status===403?'private_finance_forbidden':status===409?'private_finance_restart':'private_finance_unavailable'});
  }
 }};
}
/** Read Worker receives only this capability, not an operator client.
 * Resolve stub from a trusted environment-specific namespace and exact
 * configured DO ID, never a request parameter. No retries on uncertain
 * acquire/finalize: a lost grant may require certified operator drain. */
export function createG08DurableFenceClient(stub:Stub,environment:string):G08Fence{
 async function call(path:string,body:unknown){
  try{
   const response=await stub.fetch(new Request(host+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
   if(response.status!==200||response.headers.get('Content-Type')!=='application/json')throw unavailable();
   return await boundedG08Json(response);
  }catch{throw unavailable()}
 }
 return {
  async acquire(pool,binding){
   if(pool!==environment||!hex(binding))throw unavailable();
   const result=await call('/acquire',{environment,binding});
   if(!isGrant(result)||result.environment!==environment||result.binding!==binding)throw unavailable();
   return result;
  },
  async finalize(grant){
   if(!isGrant(grant)||grant.environment!==environment)throw unavailable();
   const result=await call('/finalize',grant);
   if(!exact(result,['valid'])||typeof result.valid!=='boolean')throw unavailable();
   return result.valid;
  },
  async discard(grant){
   if(!isGrant(grant)||grant.environment!==environment)throw unavailable();
   const result=await call('/discard',grant);
   if(!exact(result,['discarded'])||result.discarded!==true)throw unavailable();
  }
 };
}
/** Concrete classic fetch-compatible DO class, intentionally not exported
 * from the active Worker entrypoint. A future separate authority Worker can
 * register this class only after its config and verifier service are approved.
 * Service binding is trusted configuration, never an internet fetch fallback.
 */
type AuthorityEnv={G08_AUTHORITY_TARGET:Target;G08_OPERATOR_VERIFIER?:Stub};
export class PrivateFinanceRestoreDurableObject{
 readonly #endpoint:ReturnType<typeof createG08DurableEndpoint>;
 constructor(state:{storage:DurableStorage},env:AuthorityEnv){
  const verifier=env.G08_OPERATOR_VERIFIER;
  const verify:OperatorVerifier|undefined=verifier?async(target,input)=>{
   const response=await verifier.fetch(new Request('https://g08-operator-verifier.internal/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({target,...input})}));
   if(response.status!==200||response.headers.get('Content-Type')!=='application/json')return false;
   const result=await boundedG08Json(response);return exact(result,['verified'])&&result.verified===true;
  }:undefined;
  this.#endpoint=createG08DurableEndpoint(state.storage,env.G08_AUTHORITY_TARGET,()=>Math.floor(Date.now()/1000),verify);
 }
 fetch(request:Request){return this.#endpoint.fetch(request)}
}
