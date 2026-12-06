/** G08 cursor key lifecycle candidate. No operational secret or key is
 * generated here. Use independent transactional storage, not ledger D1.
 * Each actual AES key has one lifetime budget across all issuers. */
import {ApiError} from './errors.ts';
import {G08_TOKEN_AGE,type G08Keyring} from './private-finance-g08.ts';
import type {G08AuthorityStorage} from './private-finance-restore-authority.ts';
const down=()=>new ApiError(503,'private_finance_unavailable');
const kid=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,32}$/.test(v);
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const int=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
const MAX_USES=1_000_000; // conservative candidate cap, not approved operational tuning
type KeyPolicy={keyId:string;environment:string;fingerprint:string;notBefore:number;sealUntil:number;openUntil:number;maxUses:number};
type Budget={policy:KeyPolicy;uses:number;retired:boolean};
type Material={policy:KeyPolicy;raw:Uint8Array<ArrayBuffer>};
function valid(p:KeyPolicy){
 return !!p&&kid(p.keyId)&&typeof p.environment==='string'&&p.environment.length>0&&p.environment.length<=128&&hex(p.fingerprint)&&
  int(p.notBefore)&&int(p.sealUntil)&&int(p.openUntil)&&p.sealUntil>p.notBefore&&p.openUntil-p.sealUntil>=G08_TOKEN_AGE&&int(p.maxUses)&&p.maxUses<=MAX_USES;
}
const slot=(p:KeyPolicy)=>'g08-cursor-key:'+p.fingerprint;
function same(a:KeyPolicy,b:KeyPolicy){return valid(a)&&valid(b)&&a.keyId===b.keyId&&a.environment===b.environment&&a.fingerprint===b.fingerprint&&a.notBefore===b.notBefore&&a.sealUntil===b.sealUntil&&a.openUntil===b.openUntil&&a.maxUses===b.maxUses}
function goodBudget(b:Budget|undefined,p:KeyPolicy):b is Budget{return !!b&&same(b.policy,p)&&Number.isSafeInteger(b.uses)&&b.uses>=0&&b.uses<=p.maxUses&&typeof b.retired==='boolean'}
/** Explicit trusted administration primitive. No automatic initialization
 * or reset of an existing budget, even on restore or key rotation. All
 * environments must provision distinct key material and never reuse it. */
export async function registerG08KeyBudget(store:G08AuthorityStorage,policy:KeyPolicy){
 if(!valid(policy))throw down();
 const p=Object.freeze({...policy});
 try{await store.transaction(async tx=>{
  if(await tx.get<unknown>(slot(p))!==undefined||await tx.get<unknown>('g08-cursor-id:'+p.environment+':'+p.keyId)!==undefined)throw down();
  await tx.put(slot(p),{policy:p,uses:0,retired:false});
  await tx.put('g08-cursor-id:'+p.environment+':'+p.keyId,p.fingerprint);
 })}catch{throw down()}
}
export async function retireG08KeyBudget(store:G08AuthorityStorage,policy:KeyPolicy){
 if(!valid(policy))throw down();
 try{await store.transaction(async tx=>{
  const b=await tx.get<Budget>(slot(policy));if(!goodBudget(b,policy))throw down();
  await tx.put(slot(policy),{...b,retired:true});
 })}catch{throw down()}
}
export async function g08KeyFingerprint(raw:Uint8Array<ArrayBuffer>){
 if(raw.byteLength!==32)throw down();
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');
}
/** Per-request managed ring: validate lifetime, target and actual material,
 * import nonextractable keys; reserve each seal durably before encryption.
 * Past sealUntil may still decrypt until openUntil. Retired keys are absent.
 * No positive cache across requests; global revocation of in-flight reads
 * still requires the independent fence and old-version drain. */
export async function createG08ManagedKeyring(store:G08AuthorityStorage,environment:string,activeId:string,materials:readonly Material[],now:()=>number):Promise<G08Keyring>{
 try{
  const time=now();if(!int(time)||!kid(activeId)||materials.length<1||materials.length>4)throw down();
  const keys=new Map<string,CryptoKey>(),policies=new Map<string,KeyPolicy>(),seen=new Set<string>();
  for(const item of materials){
   const p=Object.freeze({...item.policy}),raw=new Uint8Array(item.raw);
   try{
    if(!valid(p)||p.environment!==environment||policies.has(p.keyId)||seen.has(p.fingerprint)||await g08KeyFingerprint(raw)!==p.fingerprint)throw down();
    policies.set(p.keyId,p);seen.add(p.fingerprint);
    const b=await store.transaction(async tx=>tx.get<Budget>(slot(p)));
    if(!goodBudget(b,p))throw down();
    if(!b.retired&&time>=p.notBefore&&time<p.openUntil)keys.set(p.keyId,await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']));
   }finally{raw.fill(0)}
  }
  const active=policies.get(activeId);
  if(!active||!keys.has(activeId)||time>=active.sealUntil)throw down();
  return {activeId,keys,reserveSeal:async id=>{
   if(id!==activeId)throw down();
   try{await store.transaction(async tx=>{
    const n=now(),b=await tx.get<Budget>(slot(active));
    if(!int(n)||n<time||n<active.notBefore||n>=active.sealUntil||!goodBudget(b,active)||b.retired||b.uses>=active.maxUses)throw down();
    await tx.put(slot(active),{...b,uses:b.uses+1});
   })}catch{throw down()}
  }};
 }catch{throw down()}
}
