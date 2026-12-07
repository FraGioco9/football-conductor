import {expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {
 createG08DurableFenceClient,
 type G08RestoreTarget,
 type RecoveryCommand
} from '../../src/private-finance-restore-do.ts';
import {g08OperatorSignedBytes} from '../../src/private-finance-operator-verifier.ts';
import {g08KeyFingerprint} from '../../src/private-finance-managed-keys.ts';

const environment='g08-a4-workerd';
const target:G08RestoreTarget={environment,databaseIdentity:'local-disposable-do-only',configurationIdentity:'g08-a4-workerd-v1'};
const bindings=env as unknown as {
 G08_AUTHORITY:any;
 G08_VERIFIER:any;
 G08_KEY_BUDGET:any;
};
const stub=(namespace:any,name:string)=>namespace.get(namespace.idFromName(name));
const post=(service:{fetch(request:Request):Promise<Response>},path:string,value:unknown)=>service.fetch(new Request('https://g08.internal'+path,{
 method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)
}));
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
const base64url=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const now=()=>Math.floor(Date.now()/1000);

async function fixture(label:string){
 const authority=stub(bindings.G08_AUTHORITY,'authority-'+label);
 const verifier=stub(bindings.G08_VERIFIER,'g08-a4-workerd-verifier');
 const keyBudget=stub(bindings.G08_KEY_BUDGET,'key-budget-'+label);
 const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const keyId='operator-'+label,proofs={bootstrap:token(),begin:token(),resume:token(),terminate:token()};
 const registration=await post(verifier,'/_test/register',{
  keyId,publicJwk:await crypto.subtle.exportKey('jwk',pair.publicKey),
  allowed:['bootstrap','inspect','fence','begin','resume','terminate'],
  notBefore:now()-60,notAfter:now()+3600,proofs
 });
 expect(registration.status).toBe(200);
 const sign=async(command:RecoveryCommand)=>{
  const claims={keyId,nonce:token(),issuedAt:now(),expiresAt:now()+30};
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,g08OperatorSignedBytes(target,command,claims));
  return 'g08op1.'+base64url(new TextEncoder().encode(JSON.stringify(claims)))+'.'+base64url(new Uint8Array(signature));
 };
 const admin=async(command:RecoveryCommand,attestation?:string)=>{
  const signed=attestation??await sign(command);
  return post(authority,'/operator',{command,attestation:signed});
 };
 return {authority,verifier,keyBudget,pair,keyId,proofs,sign,admin};
}

it('runs the actual G08 authority, ECDSA verifier, anti-replay and fencing on isolated SQLite Durable Objects',async()=>{
 const f=await fixture('fence');
 const boot:RecoveryCommand={kind:'bootstrap',proof:f.proofs.bootstrap};
 const bootstrap=await f.admin(boot);if(bootstrap.status!==200)throw new Error('bootstrap response '+bootstrap.status+' '+await bootstrap.clone().text());
 const read=createG08DurableFenceClient(f.authority,environment);
 const binding=token();
 const lease=await read.acquire(environment,binding);
 expect(lease.environment).toBe(environment);
 const before=await f.admin({kind:'inspect'});expect(before.status).toBe(200);
 const priorEpoch=(await before.json() as {epoch:string}).epoch;
 const operation=token();
 expect((await post(f.verifier,'/_test/authorize-fence',{operation})).status).toBe(200);
 const command:RecoveryCommand={kind:'fence',operation,epoch:priorEpoch};
 const fenced=await f.admin(command);expect(fenced.status).toBe(200);
 const fenceState=await fenced.json() as {status:string;epoch:string;activeGrants:number};
 expect(fenceState).toMatchObject({status:'FENCED',activeGrants:1});
 expect(await read.finalize(lease)).toBe(false);
 const begin:RecoveryCommand={kind:'begin',operation,epoch:fenceState.epoch,proof:f.proofs.begin};
 expect((await f.admin(begin)).status).toBe(200);
 const resume:RecoveryCommand={kind:'resume',operation,epoch:fenceState.epoch,proof:f.proofs.resume};
 expect((await f.admin(resume)).status).toBe(200);
 const current=await f.admin({kind:'inspect'});const currentState=await current.json() as {status:string;epoch:string};
 expect(currentState.status).toBe('READY');expect(currentState.epoch).not.toBe(priorEpoch);
 const fresh=await read.acquire(environment,binding);expect(fresh.epoch).toBe(currentState.epoch);
 expect(await read.finalize(fresh)).toBe(true);
 // One-use nonce and canonical command binding are enforced by the actual
 // production ECDSA verifier backed by a second, independent DO SQLite DB.
 const inspect:RecoveryCommand={kind:'inspect'},signed=await f.sign(inspect);
 expect((await f.admin(inspect,signed)).status).toBe(200);
 expect((await f.admin(inspect,signed)).status).toBe(403);
 const altered=await f.sign(inspect);
 expect((await f.admin({kind:'begin',operation,epoch:currentState.epoch,proof:f.proofs.begin},altered)).status).toBe(403);
 const rollback=await post(f.verifier,'/_test/rollback',{});
 expect(rollback.status).toBe(200);expect(await rollback.json()).toMatchObject({threw:true,unchanged:true});
});

it('serializes eight concurrent real Durable Object leases and finalizations',async()=>{
 const f=await fixture('concurrency'),boot=await f.admin({kind:'bootstrap',proof:f.proofs.bootstrap});if(boot.status!==200)throw new Error('concurrency bootstrap '+boot.status+' '+await boot.clone().text());
 const read=createG08DurableFenceClient(f.authority,environment);
 const grants=await Promise.all(Array.from({length:8},()=>read.acquire(environment,token())));
 expect(new Set(grants.map(x=>x.id)).size).toBe(8);
 expect(grants.every(x=>x.epoch===grants[0].epoch)).toBe(true);
 const results=await Promise.all(grants.map(g=>read.finalize(g)));
 expect(results.every(Boolean)).toBe(true);
 const inspect=await f.admin({kind:'inspect'});expect(inspect.status).toBe(200);
 expect((await inspect.json() as {activeGrants:number}).activeGrants).toBe(0);
});

it('enforces exact lifetime key-use budget, AES-GCM roundtrip and key retirement in a separate real DO',async()=>{
 const f=await fixture('keys'),raw=crypto.getRandomValues(new Uint8Array(32)),rawHex=Array.from(raw,x=>x.toString(16).padStart(2,'0')).join('');
 const t=now(),policy={keyId:'aes-'+token().slice(0,16),environment,fingerprint:await g08KeyFingerprint(raw),notBefore:t-10,sealUntil:t+300,openUntil:t+900,maxUses:5};
 expect((await post(f.keyBudget,'/_test/register',{policy})).status).toBe(200);
 const roundtrip=await post(f.keyBudget,'/_test/roundtrip',{policy,rawHex});
 expect(roundtrip.status).toBe(200);expect(await roundtrip.json()).toMatchObject({reserved:true,roundtrip:true});
 const attempts=await Promise.all(Array.from({length:8},()=>post(f.keyBudget,'/_test/reserve',{policy,rawHex})));
 expect(attempts.filter(x=>x.status===200)).toHaveLength(4);
 expect(attempts.filter(x=>x.status===429)).toHaveLength(4);
 expect((await post(f.keyBudget,'/_test/retire',{policy,rawHex})).status).toBe(200);
 expect((await post(f.keyBudget,'/_test/reserve',{policy,rawHex})).status).toBe(429);
 expect(raw.every(x=>x!==undefined)).toBe(true);
});
