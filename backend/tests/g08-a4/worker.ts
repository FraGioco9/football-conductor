import {PrivateFinanceRestoreDurableObject,adaptG08DurableStorage} from '../../src/private-finance-restore-do.ts';
import {createG08OperatorVerifier} from '../../src/private-finance-operator-verifier.ts';
import {createG08ManagedKeyring,g08KeyFingerprint,registerG08KeyBudget,retireG08KeyBudget} from '../../src/private-finance-managed-keys.ts';
import type {G08AuthorityStorage} from '../../src/private-finance-restore-authority.ts';

const target=Object.freeze({
 environment:'g08-a4-workerd',
 databaseIdentity:'local-disposable-do-only',
 configurationIdentity:'g08-a4-workerd-v1'
});
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{
 status,headers:{'content-type':'application/json','cache-control':'private, no-store'}
});
async function body(request:Request){return await request.json() as Record<string,any>}
function hexToBytes(value:string){
 if(!/^(?:[a-f0-9]{2})+$/.test(value))throw new Error('invalid test key bytes');
 return Uint8Array.from(value.match(/.{2}/g)!,x=>parseInt(x,16));
}
const epoch=()=>Math.floor(Date.now()/1000);

export class G08AuthorityDO extends PrivateFinanceRestoreDurableObject{
 constructor(ctx:any,env:any){
  const verifier=env.G08_VERIFIER.get(env.G08_VERIFIER.idFromName('g08-a4-workerd-verifier'));
  super(ctx as never,{
   G08_AUTHORITY_TARGET:target,
   G08_OPERATOR_VERIFIER:verifier
  });
 }
 async fetch(request:Request){
  const response=await super.fetch(request);
  if(response.status===404)console.log('G08_AUTHORITY_ROUTE_DIAGNOSTIC',JSON.stringify({url:request.url,method:request.method,body:await response.clone().text()}));
  return response;
 }
}
/** Test-only verifier registration surface. It is not part of the production
 * Worker and its namespace exists only in this isolated workerd config. */
export class G08VerifierDO{
 constructor(private readonly ctx:any){}
 async fetch(request:Request):Promise<Response>{
  const path=new URL(request.url).pathname;
  if(path==='/verify')console.log('G08_VERIFIER_ROUTE_DIAGNOSTIC',request.url);
  try{
   if(request.method!=='POST')return json({error:'not_found'},404);
   const input=await body(request.clone());
   if(path==='/_test/register'){
    const {keyId,publicJwk,allowed,notBefore,notAfter,proofs}=input;
    if(typeof keyId!=='string'||!publicJwk||!Array.isArray(allowed)||!proofs) return json({error:'invalid'},422);
    const key='g08-test-trust:'+keyId;
    if(await this.ctx.storage.get(key)!==undefined)return json({error:'exists'},409);
    await crypto.subtle.importKey('jwk',publicJwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    await this.ctx.storage.transaction(async (tx:any)=>{
     if(await tx.get(key)!==undefined)throw new Error('exists');
     await tx.put(key,{publicJwk,allowed,notBefore,notAfter,proofs});
    });
    return json({registered:true});
   }
   if(path==='/_test/authorize-fence'){
    if(typeof input.operation!=='string'||!/^[a-f0-9]{64}$/.test(input.operation))return json({error:'invalid'},422);
    await this.ctx.storage.put('g08-test-fence:'+input.operation,true);
    return json({authorized:true});
   }
   if(path==='/_test/rollback'){
    const before=await this.ctx.storage.get('g08-test-rollback');
    let threw=false;
    try{await this.ctx.storage.transaction(async (tx:any)=>{
     await tx.put('g08-test-rollback','must-not-commit');
     throw new Error('EXPECTED_G08_ROLLBACK');
    });}catch(error){threw=String(error).includes('EXPECTED_G08_ROLLBACK')}
    const after=await this.ctx.storage.get('g08-test-rollback');
    return json({threw,unchanged:before===after,after:after??null});
   }
   if(path==='/verify'){
    const parts=typeof input.attestation==='string'?input.attestation.split('.'):[];
    if(parts.length!==3)return json({verified:false},403);
    let claims:Record<string,any>;
    try{
     const encoded=parts[1].replace(/-/g,'+').replace(/_/g,'/');
     claims=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded+'='.repeat((4-encoded.length%4)%4)),c=>c.charCodeAt(0))));
    }catch{return json({verified:false},403)}
    const record=await this.ctx.storage.get('g08-test-trust:'+claims.keyId) as {
     publicJwk:JsonWebKey;allowed:RecoveryCommand['kind'][];notBefore:number;notAfter:number;proofs:Record<string,string>
    }|undefined;
    if(!record)return json({verified:false},403);
    const publicKey=await crypto.subtle.importKey('jwk',record.publicJwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    const evidence=async({command}: {command:RecoveryCommand})=>{
     if(!record.allowed.includes(command.kind))return false;
     if(command.kind==='bootstrap'||command.kind==='begin'||command.kind==='resume')
      return command.proof===record.proofs[command.kind];
     if(command.kind==='fence')return await this.ctx.storage.get('g08-test-fence:'+command.operation)===true;
     if(command.kind==='terminate')return command.proof===record.proofs.terminate;
     return command.kind==='inspect';
    };
    const service=createG08OperatorVerifier(target,new Map([[claims.keyId,{
     publicKey,allowed:record.allowed,notBefore:record.notBefore,notAfter:record.notAfter
    }]]),adaptG08DurableStorage(this.ctx.storage as never),epoch,evidence);
    return service.fetch(request);
   }
   return json({error:'not_found'},404);
  }catch(error){return json({error:String(error).slice(0,180)},503)}
 }
}

export class G08KeyBudgetDO{
 constructor(private readonly ctx:any){}
 async fetch(request:Request):Promise<Response>{
  try{
   if(request.method!=='POST')return json({error:'not_found'},404);
   const path=new URL(request.url).pathname,input=await body(request);
   const store=adaptG08DurableStorage(this.ctx.storage as never) as G08AuthorityStorage;
   if(path==='/_test/register'){
    await registerG08KeyBudget(store,input.policy);
    return json({registered:true});
   }
   if(path==='/_test/reserve'||path==='/_test/roundtrip'||path==='/_test/retire'){
    const policy=input.policy,raw=hexToBytes(input.rawHex);
    const ring=await createG08ManagedKeyring(store,target.environment,policy.keyId,[{policy,raw}],epoch);
    if(path==='/_test/retire'){
     await retireG08KeyBudget(store,policy);return json({retired:true});
    }
    const reserveSeal=ring.reserveSeal;
    if(!reserveSeal)throw new Error('managed keyring has no durable seal reservation');
    await reserveSeal(policy.keyId);
    if(path==='/_test/roundtrip'){
     const key=ring.keys.get(policy.keyId);if(!key)throw new Error('key unavailable');
     const iv=crypto.getRandomValues(new Uint8Array(12)),plain=new TextEncoder().encode('g08-a4-managed-key-roundtrip');
     const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain);
     const opened=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ciphertext);
     if(new TextDecoder().decode(opened)!=='g08-a4-managed-key-roundtrip')throw new Error('roundtrip mismatch');
    }
    return json({reserved:true,roundtrip:path==='/_test/roundtrip'});
   }
   return json({error:'not_found'},404);
  }catch(error){
   const code=(error as {code?:string})?.code;
   return json({error:String(error).slice(0,180)},code==='private_finance_unavailable'?429:503);
  }
 }
}
export default {async fetch(){return new Response('not_found',{status:404})}};

export type RecoveryCommand=
 | {kind:'bootstrap';proof:string}
 | {kind:'inspect'}
 | {kind:'fence';operation:string;epoch:string}
 | {kind:'terminate';operation:string;epoch:string;grantId:string;proof:string}
 | {kind:'begin';operation:string;epoch:string;proof:string}
 | {kind:'resume';operation:string;epoch:string;proof:string};
