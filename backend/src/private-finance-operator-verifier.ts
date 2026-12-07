/** Unregistered operator-verifier service. Trust roots and the independent
 * evidence/replay store must be separately authorized; no signing capability,
 * public dispatch, credentials or provider binding are installed here. */
import {boundedG08Json,parseG08RecoveryCommand,type G08RestoreTarget,type RecoveryCommand} from './private-finance-restore-do.ts';
import type {G08AuthorityStorage} from './private-finance-restore-authority.ts';
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const kid=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,32}$/.test(v);
const int=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>obj(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const targetFields=(t:G08RestoreTarget)=>[t.environment,t.databaseIdentity,t.configurationIdentity];
const encode64=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function decode64(s:string,max:number):Uint8Array<ArrayBuffer>{
 if(!/^[A-Za-z0-9_-]+$/.test(s)||s.length>max||s.length%4===1)throw Error('invalid attestation');
 const b=Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
 if(encode64(b)!==s)throw Error('invalid attestation');
 return b;
}
function commandFields(c:RecoveryCommand):readonly unknown[]{
 switch(c.kind){
  case 'inspect':return [c.kind];
  case 'bootstrap':return [c.kind,c.proof];
  case 'fence':return [c.kind,c.operation,c.epoch];
  case 'terminate':return [c.kind,c.operation,c.epoch,c.grantId,c.proof];
  case 'begin':case 'resume':return [c.kind,c.operation,c.epoch,c.proof];
 }
}
export type G08OperatorClaims={keyId:string;nonce:string;issuedAt:number;expiresAt:number};
export function g08OperatorSignedBytes(target:G08RestoreTarget,command:RecoveryCommand,claims:G08OperatorClaims){
 return encoder.encode(JSON.stringify(['g08-operator-v1',targetFields(target),commandFields(command),claims.keyId,claims.nonce,claims.issuedAt,claims.expiresAt]));
}
type Trust={publicKey:CryptoKey;allowed:readonly RecoveryCommand['kind'][];notBefore:number;notAfter:number};
type EvidenceInput={target:Readonly<G08RestoreTarget>;command:Readonly<RecoveryCommand>;claims:Readonly<G08OperatorClaims>};
/** This dependency must check live, independent, certified evidence for the
 * exact command, including bootstrap, drain, restore/credentials and
 * reconciliation. Signature verification alone never proves those facts. */
type EvidenceVerifier=(input:EvidenceInput)=>Promise<boolean>;
const reply=(verified:boolean)=>new Response(JSON.stringify({verified}),{status:verified?200:403,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0'}});
/** Store is separate from the restorable ledger. One-use replay records
 * persist until a separately certified retention procedure; never TTL-reuse.
 * Verification can burn a nonce even if downstream authority fails: inspect
 * and use a newly authorized command rather than retrying the same token. */
export function createG08OperatorVerifier(target:G08RestoreTarget,trust:ReadonlyMap<string,Trust>,store:G08AuthorityStorage,now:()=>number,verifyEvidence:EvidenceVerifier){
 const identity=Object.freeze({...target});
 const roots=new Map([...trust].map(([id,t])=>[id,{...t,allowed:[...t.allowed]}]));
 return {async fetch(request:Request):Promise<Response>{
  try{
   // Internal service-binding calls may receive a normalized DO hostname.
   // The verifier is reachable only through its private namespace binding;
   // exact method/path and body validation remain authoritative.
   const url=new URL(request.url);
   if(url.pathname!=='/verify'||url.search||url.hash||request.method!=='POST'||request.headers.get('Content-Type')!=='application/json')return reply(false);
   const input=await boundedG08Json(request);
   if(!exact(input,['target','command','attestation'])||!exact(input.target,['environment','databaseIdentity','configurationIdentity'])||
      input.target.environment!==identity.environment||input.target.databaseIdentity!==identity.databaseIdentity||input.target.configurationIdentity!==identity.configurationIdentity||
      typeof input.attestation!=='string'||input.attestation.length>4096)return reply(false);
   const command=Object.freeze(parseG08RecoveryCommand(input.command));
   const parts=input.attestation.split('.');
   if(parts.length!==3||parts[0]!=='g08op1')return reply(false);
   const raw:unknown=JSON.parse(decoder.decode(decode64(parts[1],1024)));
   if(!exact(raw,['keyId','nonce','issuedAt','expiresAt'])||!kid(raw.keyId)||!hex(raw.nonce)||!int(raw.issuedAt)||!int(raw.expiresAt))return reply(false);
   const claims=Object.freeze({keyId:raw.keyId,nonce:raw.nonce,issuedAt:raw.issuedAt,expiresAt:raw.expiresAt});
   const root=roots.get(claims.keyId),n=now();
   if(!root||!int(n)||!int(root.notBefore)||!int(root.notAfter)||claims.issuedAt>n||claims.expiresAt<=n||
      claims.expiresAt<=claims.issuedAt||claims.expiresAt-claims.issuedAt>60||claims.issuedAt<root.notBefore||claims.expiresAt>root.notAfter||
      !root.allowed.includes(command.kind)||root.publicKey.type!=='public'||root.publicKey.algorithm.name!=='ECDSA'||
      (root.publicKey.algorithm as EcKeyAlgorithm).namedCurve!=='P-256'||!root.publicKey.usages.includes('verify'))return reply(false);
   const signature=decode64(parts[2],128);
   if(signature.length!==64||!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},root.publicKey,signature,g08OperatorSignedBytes(identity,command,claims)))return reply(false);
   if(await verifyEvidence({target:identity,command,claims})!==true)return reply(false);
   const accepted=await store.transaction(async tx=>{
    const current=now();if(!int(current)||current<n||current>=claims.expiresAt)return false;
    const key='g08-operator-nonce:'+claims.nonce;
    if(await tx.get<unknown>(key)!==undefined)return false;
    await tx.put(key,{keyId:claims.keyId,expiresAt:claims.expiresAt,kind:command.kind});
    return true;
   });
   return reply(accepted===true);
  }catch{return reply(false)}
 }};
}
