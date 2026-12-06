/** G08-A3 source-only authority candidate. Independent strongly consistent
 * storage is mandatory. Never store this state in the finance D1 image.
 * No Worker binding, namespace, RPC dispatcher, restore capability or secret
 * is configured. Administrative methods are trusted-operator-only; do not
 * expose them to the read Worker or to public HTTP. */
import {ApiError} from './errors.ts';
import type {G08Fence,G08Grant} from './private-finance-g08.ts';

const unavailable=()=>new ApiError(503,'private_finance_unavailable');
const conflict=()=>new ApiError(409,'private_finance_restart');
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const text=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\u0000-\u001f\u007f]/.test(v);
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
const storageKey='g08-authority-v1';
const MAX_GRANTS=128,LEASE_SECONDS=60; // provisional isolated limits
type Target=Readonly<{environment:string;databaseIdentity:string;configurationIdentity:string}>;
type Status='READY'|'FENCED'|'RECONCILING';
type Recovery={id:string;previousEpoch:string;drainProof:string|null;reconciliationProof:string|null};
type State={version:1;target:Target;epoch:string;status:Status;grants:G08Grant[];recovery:Recovery|null;lastCompleted:string|null};
/** Structural subset of independent durable transactional storage. Callback
 * may retry; no external effects inside it. Provider must commit before
 * resolving, serialize conflicting transactions, and retain state on restart. */
export interface G08AuthorityTransaction{
 get<T>(key:string):Promise<T|undefined>;
 put<T>(key:string,value:T):Promise<void>;
}
export interface G08AuthorityStorage{
 transaction<T>(callback:(tx:G08AuthorityTransaction)=>Promise<T>):Promise<T>;
}
function equalTarget(a:Target,b:Target){return a.environment===b.environment&&a.databaseIdentity===b.databaseIdentity&&a.configurationIdentity===b.configurationIdentity}
function validTarget(a:Target){return !!a&&text(a.environment)&&text(a.databaseIdentity)&&text(a.configurationIdentity)}
function validGrant(g:G08Grant,environment:string){return !!g&&hex(g.id)&&hex(g.epoch)&&hex(g.binding)&&g.environment===environment&&integer(g.deadline)}
function sameGrant(a:G08Grant,b:G08Grant){return a.id===b.id&&a.epoch===b.epoch&&a.environment===b.environment&&a.binding===b.binding&&a.deadline===b.deadline}
function validState(s:State|undefined,target:Target):s is State{
 if(!s||s.version!==1||!validTarget(s.target)||!equalTarget(s.target,target)||!hex(s.epoch)||!['READY','FENCED','RECONCILING'].includes(s.status)||
    !Array.isArray(s.grants)||s.grants.length>MAX_GRANTS||s.grants.some(g=>!validGrant(g,target.environment))||
    new Set(s.grants.map(g=>g.id)).size!==s.grants.length||!(s.lastCompleted===null||hex(s.lastCompleted)))return false;
 if(s.status==='READY')return s.recovery===null&&s.grants.every(g=>g.epoch===s.epoch);
 const r=s.recovery;
 if(!r||!hex(r.id)||!hex(r.previousEpoch)||r.previousEpoch===s.epoch||r.id===s.lastCompleted||
    !(r.drainProof===null||hex(r.drainProof))||r.reconciliationProof!==null||
    s.grants.some(g=>g.epoch!==r.previousEpoch))return false;
 return s.status==='FENCED'?r.drainProof===null:s.grants.length===0&&hex(r.drainProof);
}
function timestamp(now:()=>number){const n=now();if(!integer(n)||n>Number.MAX_SAFE_INTEGER-LEASE_SECONDS)throw unavailable();return n}
function nextEpoch(prior:string){const epoch=random();if(epoch===prior)throw unavailable();return epoch}
/** No automatic bootstrap: missing/corrupt/mismatched storage stays closed.
 * Caller must give this constructor a trusted target, not a header or D1 row.
 * Only the returned readFence is intended for future Worker-side use. */
export function createG08RestoreAuthority(storage:G08AuthorityStorage,target:Target,now:()=>number){
 if(!validTarget(target))throw unavailable();
 const identity=Object.freeze({...target});
 async function transaction<T>(fn:(state:State,tx:G08AuthorityTransaction)=>Promise<T>):Promise<T>{
  try{return await storage.transaction(async tx=>{
   const s=await tx.get<State>(storageKey);
   if(!validState(s,identity))throw unavailable();
   return fn(s,tx);
  })}catch(e){if(e instanceof ApiError&&e.status===409)throw conflict();throw unavailable()}
 }
 async function save(tx:G08AuthorityTransaction,s:State){if(!validState(s,identity))throw unavailable();await tx.put(storageKey,s)}
 const readFence:G08Fence={
  async acquire(environment,binding){
   if(environment!==identity.environment||!hex(binding))throw unavailable();
   return transaction(async(s,tx)=>{
    if(s.status!=='READY'||s.grants.length>=MAX_GRANTS)throw unavailable();
    const id=random();if(s.grants.some(g=>g.id===id))throw unavailable();
    const grant:G08Grant={id,epoch:s.epoch,environment,binding,deadline:timestamp(now)+LEASE_SECONDS};
    await save(tx,{...s,grants:[...s.grants,grant]});return {...grant};
   });
  },
  async finalize(grant){
   if(!validGrant(grant,identity.environment))return false;
   return transaction(async(s,tx)=>{
    const g=s.grants.find(v=>v.id===grant.id);
    if(!g||!sameGrant(g,grant))return false;
    const valid=s.status==='READY'&&s.epoch===g.epoch&&timestamp(now)<g.deadline;
    // The caller has settled its work. Consume the exact lease even if
    // fencing or expiry means that no response may escape.
    await save(tx,{...s,grants:s.grants.filter(v=>v.id!==g.id)});
    return valid;
   });
  },
  async discard(grant){
   if(!validGrant(grant,identity.environment))throw unavailable();
   await transaction(async(s,tx)=>{
    const g=s.grants.find(v=>v.id===grant.id);
    if(!g)return;
    if(!sameGrant(g,grant))throw unavailable();
    await save(tx,{...s,grants:s.grants.filter(v=>v.id!==g.id)});
   });
  }
 };
 // Administration is intentionally not exposed by readFence. Proofs below
 // are opaque references to independently verified operator evidence, NOT
 // verification of writer drain, process termination or D1 reconciliation.
 // Future operator integration must authenticate and verify these proofs.
 const recovery={
  async inspect(){return transaction(async s=>({status:s.status,epoch:s.epoch,activeGrants:s.grants.length,operation:s.recovery?.id??null,lastCompleted:s.lastCompleted}))},
  async fence(operation:string,expectedEpoch:string){
   if(!hex(operation)||!hex(expectedEpoch))throw unavailable();
   return transaction(async(s,tx)=>{
    if(s.recovery?.id===operation&&s.recovery.previousEpoch===expectedEpoch)return {status:s.status,epoch:s.epoch,activeGrants:s.grants.length};
    if(s.status!=='READY'||s.epoch!==expectedEpoch||s.lastCompleted===operation)throw conflict();
    const epoch=nextEpoch(s.epoch);
    await save(tx,{...s,status:'FENCED',epoch,recovery:{id:operation,previousEpoch:s.epoch,drainProof:null,reconciliationProof:null}});
    return {status:'FENCED' as const,epoch,activeGrants:s.grants.length};
   });
  },
  /** Optional explicit termination proof, not an expired-lease cleanup.
   * Only a future independently authenticated operator can attest that
   * an abandoned operation and its old reader have actually stopped. */
  async attestTerminated(operation:string,epoch:string,grantId:string,terminationProof:string){
   if(!hex(operation)||!hex(epoch)||!hex(grantId)||!hex(terminationProof))throw unavailable();
   return transaction(async(s,tx)=>{
    if(s.status!=='FENCED'||s.epoch!==epoch||s.recovery?.id!==operation)throw conflict();
    if(!s.grants.some(g=>g.id===grantId))return false;
    // The external audit must retain the per-grant evidence; the authority
    // retains no identity or financial payload. TTL alone never calls this.
    await save(tx,{...s,grants:s.grants.filter(g=>g.id!==grantId)});return true;
   });
  },
  async beginReconciliation(operation:string,epoch:string,drainProof:string){
   if(!hex(operation)||!hex(epoch)||!hex(drainProof))throw unavailable();
   return transaction(async(s,tx)=>{
    if(s.epoch!==epoch||s.recovery?.id!==operation)throw conflict();
    if(s.status==='RECONCILING'&&s.recovery.drainProof===drainProof)return true;
    if(s.status!=='FENCED'||s.grants.length!==0)throw conflict();
    await save(tx,{...s,status:'RECONCILING',recovery:{...s.recovery,drainProof}});return true;
   });
  },
  async resume(operation:string,epoch:string,reconciliationProof:string){
   if(!hex(operation)||!hex(epoch)||!hex(reconciliationProof))throw unavailable();
   return transaction(async(s,tx)=>{
    if(s.status!=='RECONCILING'||s.epoch!==epoch||s.recovery?.id!==operation||s.grants.length!==0)throw conflict();
    const fresh=nextEpoch(s.epoch);
    if(fresh===s.recovery.previousEpoch)throw unavailable();
    await save(tx,{...s,status:'READY',epoch:fresh,recovery:null,lastCompleted:operation});
    return fresh;
   });
  }
 };
 return {readFence,recovery};
}
/** Explicit source-only bootstrap primitive for a separately authorized
 * fresh namespace. Never call automatically from a read or a recovery.
 * Existing state (including corrupt state) cannot be overwritten. */
export async function initializeFreshG08Authority(storage:G08AuthorityStorage,target:Target,certifiedBootstrapProof:string){
 if(!validTarget(target)||!hex(certifiedBootstrapProof))throw unavailable();
 try{return await storage.transaction(async tx=>{
  if(await tx.get<unknown>(storageKey)!==undefined)throw conflict();
  const epoch=random(),state:State={version:1,target:{...target},epoch,status:'READY',grants:[],recovery:null,lastCompleted:null};
  await tx.put(storageKey,state);return epoch;
 })}catch(e){if(e instanceof ApiError&&e.status===409)throw conflict();throw unavailable()}
}
