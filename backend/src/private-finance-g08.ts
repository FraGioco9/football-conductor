/** G08-A1/A2 isolated candidate. No Worker registration, D1 access, binding,
 * real key provisioning or restore control plane. Only trusted, injected
 * source/fence/key providers. Native source candidate is separate; A3 remains HOLD. */
import {ApiError} from './errors.ts';
import clubs from '../../data/clubs.json' with {type:'json'};
// Static catalogue validates identity only, never active status or authority.
const canonicalClubScopes=new Set(clubs.map(c=>'club:'+c.countryId+'-'+c.clubId));
import {baseToCc,CC_DENOMINATION} from '../../assets/cc-denomination.mjs';

export const G08_PAGE_SIZE=50;
export const G08_TOKEN_AGE=600;
export const G08_TOKEN_MAX=2048;
export const G08_CATEGORIES=['initial-capital','rewards','player-payroll','coach-payroll','coach-dismissal','coach-resignation','other'] as const;
type Category=typeof G08_CATEGORIES[number];
const VERSION='g08v1',LIMIT=1_000_000_000_000;
const HEX=/^[0-9a-f]{64}$/,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,KID=/^[A-Za-z0-9_-]{1,32}$/;
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const bad=()=>new ApiError(422,'invalid_private_finance_query');
const stale=()=>new ApiError(409,'private_finance_restart');
const down=()=>new ApiError(503,'private_finance_unavailable');
const denied=()=>new ApiError(403,'private_finance_forbidden');
const int=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
const str=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const hex=(v:unknown):v is string=>typeof v==='string'&&HEX.test(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&UUID.test(v);
const ascii=(a:string,b:string)=>a<b?-1:a>b?1:0;
const category=(v:unknown):v is Category=>G08_CATEGORIES.includes(v as Category);
function exactKeys(v:object,expected:readonly string[]){
 const keys=Object.keys(v);return keys.length===expected.length&&expected.every(k=>Object.hasOwn(v,k));
}
function clock(now:()=>number){const n=now();if(!int(n,1,Number.MAX_SAFE_INTEGER-G08_TOKEN_AGE))throw down();return n}
function b64(bytes:Uint8Array){
 let s='';for(const b of bytes)s+=String.fromCharCode(b);
 return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function unb64(s:string):Uint8Array<ArrayBuffer>{
 if(!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw bad();
 try{
  const raw=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));
  const result=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)result[i]=raw.charCodeAt(i);
  if(b64(result)!==s)throw bad();return result;
 }catch{throw bad()}
}
async function digest(s:string){
 const bytes=await crypto.subtle.digest('SHA-256',enc.encode(s));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
function cc(n:bigint){
 if(n>BigInt(Number.MAX_SAFE_INTEGER)||n< -BigInt(Number.MAX_SAFE_INTEGER))throw down();
 try{return String(baseToCc(Number(n)))}catch{throw down()}
}

/** Constructed only from trusted authenticated transport, never browser IDs.
 * sessionBinding is an internal server value; neither it nor subject is
 * returned, encrypted as token content, or used as a signing key. */
export type G08Context={environment:string;subject:string;sessionBinding:string;scope:'wallet'|`club:${string}`};
/** Shared internal binding derivation; never a browser-provided authority. */
export const g08ContextBinding=(c:Readonly<G08Context>)=>digest(JSON.stringify(['g08-binding-v1',c.environment,c.scope,c.subject,c.sessionBinding]));
export type G08Query={group:'period'|'unassigned';season:number|null;from:number|null;until:number|null;category:Category|null;direction:'all'|'in'|'out';search:string;sort:'date'|'amount'|'category';order:'asc'|'desc'};
export type G08Grant={id:string;epoch:string;environment:string;binding:string;deadline:number};
export interface G08Fence {
 acquire(environment:string,binding:string):Promise<G08Grant>;
 /** Serialized final check of grant, READY, epoch and deadline; consumes
  * grant. Only this point authorizes returning the assembled private result. */
 finalize(grant:G08Grant):Promise<boolean>;
 /** Called only after our work settles. Must never infer a running
  * operation terminated merely because its deadline elapsed. Idempotent. */
 discard(grant:G08Grant):Promise<void>;
}
export type G08Keyring={activeId:string;keys:ReadonlyMap<string,CryptoKey>;reserveSeal?:(keyId:string)=>Promise<void>};
export type G08Bounds={maxFacts:number;maxBytes:number};
/** Captured own-account facts ONLY. Source must enforce the same authenticated
 * scope and authority in the SAME primary batch as all these facts, verify
 * completeness before returning, and never query unrelated legs. No actual
 * D1 implementation is provided here. Domain proof records are internal,
 * immutable exact evidence, not client-supplied strings or global counts. */
export type G08Leg={id:string;occurredAt:number;generation:string|null;season:number|null;day:number|null;amountBase:number;purpose:string;category:Category;reversalOf:string|null;holdRef:string|null;sourceRef:string;configVersion:string};
export type G08Hold={id:string;amountBase:number;purpose:string;sourceRef:string;configVersion:string;createdAt:number};
export type G08Release={id:string;holdRef:string;amountBase:number;transactionRef:string|null;createdAt:number};
export type G08Snapshot={
 complete:boolean;environment:string;scope:G08Context['scope'];binding:string;authorityProof:string;
 generation:string;currentSeason:number;knownSeasons:readonly number[];genesisProof:string|null;
 balanceBase:number;heldBase:number;
 counts:{legs:number;holds:number;releases:number;proofs:number};
 legs:readonly G08Leg[];holds:readonly G08Hold[];releases:readonly G08Release[];
 proofs:readonly (readonly [string,string])[];
};
export interface G08Source {
 /** Exact stable live authority evidence; null is denied. Capture must
  * independently bind the same evidence in its atomic read. */
 authorize(context:Readonly<G08Context>):Promise<string|null>;
 /** Must recheck authorization and bind the actual scope in the capture.
  * A truncated, invalid or uninitialized capture is never complete. */
 capture(context:Readonly<G08Context>,binding:string,query:Readonly<G08Query>,bounds:Readonly<G08Bounds>):Promise<G08Snapshot>;
}
export type G08Dependencies={fence:G08Fence;source:G08Source;keyring:G08Keyring;bounds:G08Bounds;now:()=>number};
/** SQL revision candidate: a trusted, same-batch source, never client input.
 * The immutable ledger plus atomic revision maintenance and independent A3
 * epoch are prerequisites. No operational authority is wired here. */
export type G08SqlTotal={count:number;incomingCc:string;outgoingCc:string;netCc:string};
export type G08SqlRow=ReturnType<typeof row>;
export type G08SqlCapture={
 environment:string;scope:G08Context['scope'];binding:string;authorityProof:string;
 generation:string;currentSeason:number;selectedSeason:number|null;genesisProof:string|null;
 revision:number;balanceBase:number;heldBase:number;anchorFound:boolean;
 rows:G08SqlRow[];totals:G08SqlTotal;categoryTotals:Array<{category:Category}&G08SqlTotal>;
};
export interface G08SqlSource{
 authorize(context:Readonly<G08Context>):Promise<string|null>;
 capturePage(context:Readonly<G08Context>,binding:string,query:Readonly<G08Query>,anchor:string|null):Promise<G08SqlCapture>;
}
export type G08SqlDependencies=Omit<G08Dependencies,'source'|'bounds'>&{source:G08SqlSource};
export type G08Continuation={checkpoint:string;cursor:string};
type TokenKind='checkpoint'|'cursor';
type Checkpoint=readonly [string,string,string,number,number]; // epoch, query hash, snapshot hash, issued, expiry
type Cursor=readonly [string,string,string,number,number,string,string]; // same claims, exact checkpoint hash, anchor id
function validateContext(c:G08Context){
 if(!c||!str(c.environment,128)||!str(c.subject,160)||!hex(c.sessionBinding)||
    !(c.scope==='wallet'||typeof c.scope==='string'&&canonicalClubScopes.has(c.scope)))throw denied();
 return Object.freeze({environment:c.environment,subject:c.subject,sessionBinding:c.sessionBinding,scope:c.scope});
}
function validateQuery(c:G08Context,q:G08Query){
 if(!q||!exactKeys(q,['group','season','from','until','category','direction','search','sort','order']))throw bad();
 const club=c.scope!=='wallet';
 const day=(n:unknown)=>int(n,-62135596800,253402300800)&&n%86400===0;
 if(!['period','unassigned'].includes(q.group)||(!club&&q.group!=='period')||
    (q.season!==null&&(!club||q.group==='unassigned'||!int(q.season,0,9999999999)))||
    (q.from!==null&&(club||!day(q.from)))||(q.until!==null&&(club||!day(q.until)))||
    (q.from!==null&&q.until!==null&&q.from>=q.until)||
    (q.category!==null&&!category(q.category))||!['all','in','out'].includes(q.direction)||
    typeof q.search!=='string'||q.search.length>80||/[\u0000-\u001f\u007f]/.test(q.search)||q.search!==q.search.trim().toLowerCase()||
    !['date','amount','category'].includes(q.sort)||!['asc','desc'].includes(q.order))throw bad();
 return Object.freeze({...q});
}
function validateBounds(b:G08Bounds){
 // Hard implementation safety ceilings, NOT certified production limits.
 // Actual smaller per-scope caps must be measured and explicitly supplied.
 if(!b||!int(b.maxFacts,1,100000)||!int(b.maxBytes,1,16*1024*1024))throw down();
 return Object.freeze({...b});
}
function keyFor(ring:G08Keyring,id:string){
 const k=ring.keys.get(id);
 if(!k)return null;
 const a=k.algorithm as AesKeyAlgorithm;
 if(k.type!=='secret'||a.name!=='AES-GCM'||a.length!==256||k.extractable||!k.usages.includes('encrypt')||!k.usages.includes('decrypt'))throw down();
 return k;
}
function activeKey(ring:G08Keyring){
 if(!ring||!KID.test(ring.activeId)||!ring.keys||!keyFor(ring,ring.activeId))throw down();
 return ring.activeId;
}
function aad(kind:TokenKind,kid:string,binding:string){
 return enc.encode(JSON.stringify(['football-conductor','d01-m02-g08',VERSION,kind,kid,binding]));
}
async function seal(kind:TokenKind,payload:Checkpoint|Cursor,ring:G08Keyring,binding:string){
 const kid=activeKey(ring),key=keyFor(ring,kid)!;
 try{
  // Managed rings must durably reserve a use before encryption; failed
  // encryption still spends the reservation. Unmanaged rings are fixture-only.
  if(ring.reserveSeal)await ring.reserveSeal(kid);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(kind,kid,binding),tagLength:128},key,enc.encode(JSON.stringify(payload)));
  const token=[VERSION,kid,b64(iv),b64(new Uint8Array(ciphertext))].join('.');
  if(token.length>G08_TOKEN_MAX)throw down();
  return token;
 }catch{throw down()}
}
async function open(kind:TokenKind,token:string,ring:G08Keyring,binding:string,now:number):Promise<Checkpoint|Cursor>{
 if(typeof token!=='string'||token.length>G08_TOKEN_MAX)throw bad();
 const fields=token.split('.');
 if(fields.length!==4||!KID.test(fields[1]))throw bad();
 if(fields[0]!==VERSION)throw stale();
 const iv=unb64(fields[2]),cipher=unb64(fields[3]);
 if(iv.length!==12||cipher.length<17)throw bad();
 const key=keyFor(ring,fields[1]);if(!key)throw stale();
 let payload:unknown;
 try{payload=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(kind,fields[1],binding),tagLength:128},key,cipher)))}
 catch{throw stale()}
 if(!Array.isArray(payload)||payload.length!==(kind==='checkpoint'?5:7)||
    !hex(payload[0])||!hex(payload[1])||!hex(payload[2])||
    !int(payload[3],1,now)||!int(payload[4],1,Number.MAX_SAFE_INTEGER)||
    payload[4]!==payload[3]+G08_TOKEN_AGE||now>=payload[4]||
    (kind==='cursor'&&(!hex(payload[5])||!uuid(payload[6]))))throw stale();
 return payload as unknown as Checkpoint|Cursor;
}
function canonicalSnapshot(s:G08Snapshot,c:G08Context,binding:string,bounds:G08Bounds){
 if(!s||s.complete!==true||s.environment!==c.environment||s.scope!==c.scope||s.binding!==binding||
    !str(s.authorityProof,512)||!uuid(s.generation)||!int(s.currentSeason,0,9999999999)||
    (c.scope==='wallet'?s.genesisProof!==null:!str(s.genesisProof,512))||
    !int(s.balanceBase,0,LIMIT)||!int(s.heldBase,0,s.balanceBase)||
    !Array.isArray(s.legs)||!Array.isArray(s.holds)||!Array.isArray(s.releases)||!Array.isArray(s.proofs)||!Array.isArray(s.knownSeasons)||!s.counts)throw down();
 if(s.counts.legs!==s.legs.length||s.counts.holds!==s.holds.length||s.counts.releases!==s.releases.length||s.counts.proofs!==s.proofs.length||
    s.legs.length+s.holds.length+s.releases.length+s.proofs.length+s.knownSeasons.length>bounds.maxFacts)throw down();
 const known=[...s.knownSeasons].sort((a,b)=>a-b);
 if(known.some(n=>!int(n,0,s.currentSeason))||new Set(known).size!==known.length||(c.scope==='wallet'&&known.length!==0))throw down();
 // Copy validated primitive fields synchronously. A mutable provider object
 // must not change the page after the exact canonical string was captured.
 const legs:G08Leg[]=s.legs.map(r=>{
  if(!r||!uuid(r.id)||!int(r.occurredAt,1,Number.MAX_SAFE_INTEGER)||!int(r.amountBase,-LIMIT,LIMIT)||r.amountBase===0||
     !str(r.purpose,64)||!category(r.category)||!str(r.sourceRef,240)||!str(r.configVersion,160)||
     !(r.reversalOf===null||uuid(r.reversalOf))||!(r.holdRef===null||str(r.holdRef,240))||
     (r.generation===null?(r.season!==null||r.day!==null):!uuid(r.generation)||!int(r.season,0,9999999999)||!int(r.day,0,56)))throw down();
  return {id:r.id,occurredAt:r.occurredAt,generation:r.generation,season:r.season,day:r.day,amountBase:r.amountBase,purpose:r.purpose,category:r.category,reversalOf:r.reversalOf,holdRef:r.holdRef,sourceRef:r.sourceRef,configVersion:r.configVersion};
 }).sort((a,b)=>ascii(a.id,b.id));
 const byId=new Map(legs.map(r=>[r.id,r]));
 if(byId.size!==legs.length||legs.reduce((n,r)=>n+BigInt(r.amountBase),0n)!==BigInt(s.balanceBase))throw down();
 const reversed=new Set<string>();
 for(const r of legs){
  if((r.purpose==='REVERSAL')!==(r.reversalOf!==null))throw down();
  if(r.reversalOf!==null){
   const original=byId.get(r.reversalOf);
   if(!original||original.reversalOf!==null||original.amountBase!==-r.amountBase||original.category!==r.category||reversed.has(original.id))throw down();
   reversed.add(original.id);
  }
 }
 const holds=s.holds.map(h=>{
  if(!h||!str(h.id,240)||!int(h.amountBase,1,LIMIT)||!str(h.purpose,64)||!str(h.sourceRef,240)||!str(h.configVersion,160)||!int(h.createdAt,1,Number.MAX_SAFE_INTEGER))throw down();
  return {id:h.id,amountBase:h.amountBase,purpose:h.purpose,sourceRef:h.sourceRef,configVersion:h.configVersion,createdAt:h.createdAt};
 }).sort((a,b)=>ascii(a.id,b.id));
 const ownHolds=new Map(holds.map(h=>[h.id,h]));
 const consumedByPosting=new Set<string>();
 const remaining=new Map(holds.map(h=>[h.id,BigInt(h.amountBase)]));
 if(remaining.size!==holds.length)throw down();
 const releases=s.releases.map(r=>{
  if(!r||!str(r.id,240)||!str(r.holdRef,240)||!int(r.amountBase,1,LIMIT)||!int(r.createdAt,1,Number.MAX_SAFE_INTEGER)||
     !(r.transactionRef===null||uuid(r.transactionRef)&&byId.has(r.transactionRef)))throw down();
  const prior=remaining.get(r.holdRef);if(prior===undefined||prior<BigInt(r.amountBase))throw down();
  if(r.transactionRef!==null){
   const leg=byId.get(r.transactionRef)!,hold=ownHolds.get(r.holdRef)!;
   // Mirror the canonical ledger's own-account posting/release relationship.
   // The actor proof remains the responsibility of the actual guarded source.
   if(leg.holdRef!==hold.id||leg.amountBase!==-r.amountBase||leg.configVersion!==hold.configVersion||
      r.id!=='post:'+leg.id||r.createdAt!==leg.occurredAt||consumedByPosting.has(leg.id)||
      !(hold.purpose==='REWARD_BUDGET'?leg.purpose==='REWARD':hold.purpose==='COMMITMENT'&&['PAYROLL_AI','PAYROLL_HUMAN','SPORTING_TRANSFER'].includes(leg.purpose)))throw down();
   consumedByPosting.add(leg.id);
  }
  remaining.set(r.holdRef,prior-BigInt(r.amountBase));
  return {id:r.id,holdRef:r.holdRef,amountBase:r.amountBase,transactionRef:r.transactionRef,createdAt:r.createdAt};
 }).sort((a,b)=>ascii(a.id,b.id));
 if(new Set(releases.map(r=>r.id)).size!==releases.length||new Set(releases.filter(r=>r.transactionRef!==null).map(r=>r.transactionRef)).size!==releases.filter(r=>r.transactionRef!==null).length||
    [...remaining.values()].reduce((a,b)=>a+b,0n)!==BigInt(s.heldBase))throw down();
 // Every posting referencing an OWN hold must have its exact automatic
 // release; a credit may reference a foreign hold, which we must not fetch.
 for(const leg of legs)if(leg.holdRef!==null&&ownHolds.has(leg.holdRef)&&!consumedByPosting.has(leg.id))throw down();
 const proofs=s.proofs.map(p=>{
  if(!Array.isArray(p)||p.length!==2||!str(p[0],160)||!str(p[1],512))throw down();
  return [p[0],p[1]] as const;
 }).sort((a,b)=>ascii(a[0],b[0]));
 if(new Set(proofs.map(p=>p[0])).size!==proofs.length)throw down();
 const chunks:string[]=[];let bytes=0;
 const add=(part:string)=>{bytes+=enc.encode(part).byteLength;if(bytes>bounds.maxBytes)throw down();chunks.push(part)};
 const list=<T>(values:readonly T[],tuple:(v:T)=>readonly unknown[])=>{
  add(',[');for(let i=0;i<values.length;i++){if(i)add(',');add(JSON.stringify(tuple(values[i])))}add(']');
 };
 add(JSON.stringify(['g08-snapshot-v1',c.environment,c.scope,binding,s.authorityProof,s.generation,c.scope==='wallet'?null:s.currentSeason,known,s.genesisProof,String(s.balanceBase),String(s.heldBase)]).slice(0,-1));
 list(legs,r=>[r.id,String(r.occurredAt),r.generation,r.season,r.day,String(r.amountBase),r.purpose,r.category,r.reversalOf,r.holdRef,r.sourceRef,r.configVersion]);
 list(holds,h=>[h.id,String(h.amountBase),h.purpose,h.sourceRef,h.configVersion,String(h.createdAt)]);
 list(releases,r=>[r.id,r.holdRef,String(r.amountBase),r.transactionRef,String(r.createdAt)]);
 list(proofs,p=>p);add(']');const canonical=chunks.join('');
 return {canonical,legs,known,generation:s.generation,currentSeason:s.currentSeason,balanceBase:s.balanceBase,heldBase:s.heldBase,authorityProof:s.authorityProof};
}
function matched(r:G08Leg,c:G08Context,q:G08Query,generation:string,season:number|null){
 if(c.scope==='wallet'){
  if(q.from!==null&&r.occurredAt<q.from||q.until!==null&&r.occurredAt>=q.until)return false;
 }else if(q.group==='unassigned'?r.generation!==null:r.generation!==generation||r.season!==season)return false;
 return (q.category===null||r.category===q.category)&&(q.direction==='all'||(q.direction==='in'?r.amountBase>0:r.amountBase<0))&&(!q.search||r.category.includes(q.search));
}
function compare(a:G08Leg,b:G08Leg,q:G08Query){
 const key=(r:G08Leg)=>q.sort==='date'?r.occurredAt:q.sort==='amount'?r.amountBase:G08_CATEGORIES.indexOf(r.category);
 const x=key(a),y=key(b),value=x<y?-1:x>y?1:ascii(a.id,b.id);
 return q.order==='asc'?value:-value;
}
function totals(rows:readonly G08Leg[]){
 let incoming=0n,outgoing=0n;
 for(const r of rows){const n=BigInt(r.amountBase);if(n>0n)incoming+=n;else outgoing+=n}
 return {count:rows.length,incomingCc:cc(incoming),outgoingCc:cc(outgoing),netCc:cc(incoming+outgoing)};
}
function row(r:G08Leg,generation:string){
 return {receiptRef:r.id,occurredAt:r.occurredAt,amountCc:cc(BigInt(r.amountBase)),category:r.category,
  sporting:r.generation===null?null:{season:r.season!,day:r.day!,currentGeneration:r.generation===generation},
  reversalOf:r.reversalOf,balanceAfterCc:null};
}
async function authorized(source:Pick<G08Source,'authorize'>,c:Readonly<G08Context>){
 let proof:string|null;try{proof=await source.authorize(c)}catch{throw down()}
 if(proof===null)throw denied();
 if(!str(proof,512))throw down();return proof;
}
/** A2 reference implementation over a bounded, complete, same-capture
 * snapshot. Keyset uses the exact server-resolved anchor; no offsets. No
 * claim of SQL pushdown, D1 batch, provider fencing or performance proof.
 * Existing internal actual-CC adapter remains unmodified and no caller
 * is wired to this function. */
async function readPage(deps:G08Dependencies|G08SqlDependencies,context:G08Context,query:G08Query,continuation:G08Continuation|null){
 const c=validateContext(context);
 const initialProof=await authorized(deps.source,c);
 const q=validateQuery(c,query);
 if(continuation!==null&&(!continuation||!exactKeys(continuation,['checkpoint','cursor'])))throw bad();
 // Copy browser tokens before awaiting dependencies.
 const tokens=continuation===null?null:{checkpoint:continuation.checkpoint,cursor:continuation.cursor};
 const binding=await g08ContextBinding(c);
 activeKey(deps.keyring);
 const initialNow=clock(deps.now);
 const cp=tokens===null?null:await open('checkpoint',tokens.checkpoint,deps.keyring,binding,initialNow) as Checkpoint;
 const cursor=tokens===null?null:await open('cursor',tokens.cursor,deps.keyring,binding,initialNow) as Cursor;
 if(cp&&cursor&&(cp.some((v,i)=>v!==cursor[i])||cursor[5]!==await digest(tokens!.checkpoint)))throw stale();
 let grant:G08Grant|undefined,finalized=false;
 try{
  const g=await deps.fence.acquire(c.environment,binding);
  grant=Object.freeze({...g});
  if(!hex(grant.id)||!hex(grant.epoch)||grant.environment!==c.environment||grant.binding!==binding||!int(grant.deadline,clock(deps.now)+1,Number.MAX_SAFE_INTEGER))throw down();
  if(cp&&cp[0]!==grant.epoch)throw stale();
  let selected:number|null,snapshotHash:string,queryHash:string,authorityProof:string,balanceBase:number,heldBase:number;
  let page:G08SqlRow[],hasMore:boolean,summary:G08SqlTotal,groups:Array<{category:Category}&G08SqlTotal>;
  if('capturePage' in deps.source){
   const s=await deps.source.capturePage(c,binding,q,cursor?.[6]??null);
   if(!s||s.environment!==c.environment||s.scope!==c.scope||s.binding!==binding||!uuid(s.generation)||
      !str(s.authorityProof,512)||!int(s.revision,0,Number.MAX_SAFE_INTEGER)||!int(s.currentSeason,0,9999999999)||
      !int(s.balanceBase,0,LIMIT)||!int(s.heldBase,0,s.balanceBase)||
      (c.scope==='wallet'?s.genesisProof!==null:!str(s.genesisProof,512)))throw down();
   authorityProof=s.authorityProof;balanceBase=s.balanceBase;heldBase=s.heldBase;
   selected=c.scope==='wallet'||q.group==='unassigned'?null:q.season??s.currentSeason;
   if(s.selectedSeason!==selected||selected!==null&&selected>s.currentSeason)throw down();
   // Separate query/snapshot domain: reference tokens cannot be used as SQL
   // revision tokens, even if they use the same test key and restore epoch.
   queryHash=await digest(JSON.stringify(['g08-sql-query-v1',c.scope,q.group,s.generation,selected,q.from,q.until,q.category,q.direction,q.search,q.sort,q.order]));
   snapshotHash=await digest(JSON.stringify(['g08-sql-revision-v1',c.environment,c.scope,binding,s.authorityProof,s.generation,
    c.scope==='wallet'?null:s.currentSeason,selected,s.genesisProof,s.revision,s.balanceBase,s.heldBase]));
   if(authorityProof!==initialProof||cp&&(cp[1]!==queryHash||cp[2]!==snapshotHash))throw stale();
   if(cursor!==null&&!s.anchorFound)throw stale();
   if(!Array.isArray(s.rows)||s.rows.length>G08_PAGE_SIZE+1||!s.totals||!int(s.totals.count,0,Number.MAX_SAFE_INTEGER)||
      s.rows.length>s.totals.count||!Array.isArray(s.categoryTotals)||s.categoryTotals.length>G08_CATEGORIES.length||
      new Set(s.rows.map(r=>r.receiptRef)).size!==s.rows.length||s.rows.some(r=>!uuid(r.receiptRef)))throw down();
   if(cursor===null&&s.rows.length!==Math.min(G08_PAGE_SIZE+1,s.totals.count))throw down();
   if(cursor!==null&&s.rows.length===0)throw stale();
   page=s.rows.slice(0,G08_PAGE_SIZE);hasMore=s.rows.length>G08_PAGE_SIZE;summary=s.totals;groups=s.categoryTotals;
  }else{
   if(!('bounds' in deps))throw down();
   const captured=await deps.source.capture(c,binding,q,validateBounds(deps.bounds));
   const s=canonicalSnapshot(captured,c,binding,validateBounds(deps.bounds));
   authorityProof=s.authorityProof;balanceBase=s.balanceBase;heldBase=s.heldBase;
   if(authorityProof!==initialProof)throw stale();
   selected=c.scope==='wallet'||q.group==='unassigned'?null:q.season??s.currentSeason;
   if(selected!==null&&selected!==s.currentSeason&&!s.known.includes(selected))throw down();
   queryHash=await digest(JSON.stringify(['g08-query-v1',c.scope,q.group,s.generation,selected,q.from,q.until,q.category,q.direction,q.search,q.sort,q.order]));
   snapshotHash=await digest(s.canonical);
   if(cp&&(cp[1]!==queryHash||cp[2]!==snapshotHash))throw stale();
   const matches=s.legs.filter(r=>matched(r,c,q,s.generation,selected)).sort((a,b)=>compare(a,b,q));
   const anchor=cursor===null?null:matches.find(r=>r.id===cursor[6]);
   if(cursor!==null&&!anchor)throw stale();
   const after=matches.filter(r=>!anchor||compare(r,anchor,q)>0).slice(0,G08_PAGE_SIZE+1);
   if(cursor!==null&&after.length===0)throw stale();
   page=after.slice(0,G08_PAGE_SIZE).map(r=>row(r,s.generation));hasMore=after.length>G08_PAGE_SIZE;
   summary=totals(matches);groups=G08_CATEGORIES.filter(k=>matches.some(r=>r.category===k)).map(k=>({category:k,...totals(matches.filter(r=>r.category===k))}));
  }
  const now=clock(deps.now);
  if(now<initialNow||now>=grant.deadline)throw down();
  const claims:Checkpoint=cp??[grant.epoch,queryHash,snapshotHash,now,now+G08_TOKEN_AGE];
  if(now>=claims[4])throw stale();
  const checkpoint=tokens?.checkpoint??await seal('checkpoint',claims,deps.keyring,binding);
  const nextCursor=hasMore?await seal('cursor',[...claims,await digest(checkpoint),page[page.length-1].receiptRef],deps.keyring,binding):null;
  const result={schemaVersion:1,ccDenomination:CC_DENOMINATION.version,observedAt:now,period:{group:q.group,season:selected,from:q.from,untilExclusive:q.until},
   current:{balanceCc:cc(BigInt(balanceBase)),heldCc:cc(BigInt(heldBase)),availableCc:cc(BigInt(balanceBase-heldBase))},
   rows:page,totals:summary,categoryTotals:groups,
   limit:G08_PAGE_SIZE,hasMore,checkpoint,nextCursor,expiresAt:claims[4],completeSeasonStatement:false};
  if(await authorized(deps.source,c)!==authorityProof)throw stale();
  const finalNow=clock(deps.now);
  if(finalNow>=claims[4])throw stale();
  if(finalNow<now||finalNow>=grant.deadline)throw down();
  if(await deps.fence.finalize(grant)!==true)throw down();
  finalized=true;
  const returnedAt=clock(deps.now);
  if(returnedAt>=claims[4])throw stale();
  if(returnedAt<finalNow||returnedAt>=grant.deadline)throw down();
  return result;
 }catch(e){
  if(e instanceof ApiError&&[403,409,422,503].includes(e.status)&&['private_finance_forbidden','private_finance_restart','invalid_private_finance_query','private_finance_unavailable'].includes(e.code))throw e;
  throw down();
 }finally{
  if(grant&&!finalized){try{await deps.fence.discard(grant)}catch{/* No result can escape; authority remains responsible for drain. */}}
 }
}

/** Normalize even failures before acquiring a lease; never expose storage,
 * crypto, token payload or dependency exception details. */
export async function readG08IsolatedPage(deps:G08Dependencies,context:G08Context,query:G08Query,continuation:G08Continuation|null){
 try{return await readPage(deps,context,query,continuation)}catch(e){
  if(e instanceof ApiError&&[403,409,422,503].includes(e.status)&&['private_finance_forbidden','private_finance_restart','invalid_private_finance_query','private_finance_unavailable'].includes(e.code))throw new ApiError(e.status,e.code);
  throw down();
 }
}

/** Same token, authority and fence lifecycle as the reference reader, but
 * only the bounded SQL page and exact aggregates cross the D1 boundary. */
export async function readG08SqlPage(deps:G08SqlDependencies,context:G08Context,query:G08Query,continuation:G08Continuation|null){
 try{return await readPage(deps,context,query,continuation)}catch(e){
  if(e instanceof ApiError&&[403,409,422,503].includes(e.status)&&['private_finance_forbidden','private_finance_restart','invalid_private_finance_query','private_finance_unavailable'].includes(e.code))throw new ApiError(e.status,e.code);
  throw down();
 }
}
