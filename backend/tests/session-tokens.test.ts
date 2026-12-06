import assert from 'node:assert/strict';
import test from 'node:test';
import {createOpaqueToken,digestOpaqueToken,getSessionDeadlines} from '../src/session-tokens.ts';

test('cryptographic session tokens are 256-bit and independently random',()=>{
  const tokens=Array.from({length:100},()=>createOpaqueToken());
  assert.equal(new Set(tokens).size,tokens.length);
  for(const token of tokens) assert.match(token,/^[0-9a-f]{64}$/);
});
test('storage digests are deterministic and never equal plaintext tokens',async()=>{
  const token=createOpaqueToken();
  const digest=await digestOpaqueToken(token);
  assert.match(digest,/^[0-9a-f]{64}$/);
  assert.notEqual(digest,token);
  assert.equal(await digestOpaqueToken(token),digest);
  assert.notEqual(await digestOpaqueToken(createOpaqueToken()),digest);
  for(const malformed of ['','ABC','f'.repeat(63),'z'.repeat(64),'f'.repeat(65)])
    await assert.rejects(digestOpaqueToken(malformed),/invalid_token/);
});
test('session expiry policy is bounded to eight hours absolute and 30 minutes idle',()=>{
  const t=1700000000;
  assert.deepEqual(getSessionDeadlines(t),{absoluteExpiresAt:t+28800,idleExpiresAt:t+1800});
  assert.throws(()=>getSessionDeadlines(-1));
  assert.throws(()=>getSessionDeadlines(1.5));
});


// G08-A1/A2: pure contracts only, no Worker, Cloudflare account or DB.
import {readG08IsolatedPage,G08_CATEGORIES,G08_PAGE_SIZE,G08_TOKEN_AGE,type G08Context,type G08Query,type G08Snapshot,type G08Leg,type G08Dependencies,type G08Grant,type G08Continuation} from '../src/private-finance-g08.ts';
import gClubs from '../../data/clubs.json' with {type:'json'};
const gNow=1770000000;
const gGeneration='11111111-1111-4111-8111-111111111111';
const gId=(i:number)=>'22222222-2222-4222-8222-'+i.toString(16).padStart(12,'0');
const gContext:G08Context={environment:'fake-preview',subject:'fixture-user',sessionBinding:'a'.repeat(64),scope:'wallet'};
const gQuery:G08Query={group:'period',season:null,from:null,until:null,category:null,direction:'all',search:'',sort:'date',order:'desc'};
function gLeg(i:number,overrides:Partial<G08Leg>={}):G08Leg{
 return {id:gId(i),occurredAt:gNow+Math.floor(i/17),generation:null,season:null,day:null,amountBase:1+i%11,purpose:'PAYROLL_HUMAN',category:'player-payroll',reversalOf:null,holdRef:null,sourceRef:'fixture-source-'+i,configVersion:'fixture-v1',...overrides};
}
function gHistory(n:number):G08Leg[]{
 // Positive opening/credit plus signed, same-second legs. Net stock remains
 // positive; categories and directions deliberately repeat.
 return Array.from({length:n},(_,i)=>gLeg(i+1,{amountBase:i===0?10000:i%2===0?-(1+i%11):1+i%11,category:G08_CATEGORIES[i%G08_CATEGORIES.length],purpose:'fixture-purpose'}));
}
async function gFixture(n=101){
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(17),'AES-GCM',false,['encrypt','decrypt']);
 const keys=new Map<string,CryptoKey>([['test-key',key]]);
 let now=gNow,epoch='b'.repeat(64),state:'READY'|'FENCED'='READY',allowed=true,proof='authority-v1',serial=0;
 let captureHook:(()=>void)|undefined,finalizeHook:(()=>void)|undefined,authHook:(()=>void)|undefined;
 let legs=gHistory(n),holds:G08Snapshot['holds']=[],releases:G08Snapshot['releases']=[],proofs:G08Snapshot['proofs']=[['domain','v1']];
 let snapshotOverride:Partial<G08Snapshot>={},expectedContext={...gContext};
 const grants=new Map<string,G08Grant>();
 const counters={captures:0,finalizations:0,discards:0};
 const deps:G08Dependencies={
  now:()=>now,bounds:{maxFacts:5000,maxBytes:4*1024*1024},keyring:{activeId:'test-key',keys},
  fence:{
   async acquire(environment,binding){if(state!=='READY'||environment!==expectedContext.environment)throw Error('fake fence closed');
    const grant={id:(++serial).toString(16).padStart(64,'0'),epoch,environment,binding,deadline:now+60};grants.set(grant.id,grant);return grant},
   async finalize(grant){finalizeHook?.();counters.finalizations++;const valid=state==='READY'&&grant.epoch===epoch&&grants.has(grant.id)&&now<grant.deadline;grants.delete(grant.id);return valid},
   async discard(grant){counters.discards++;grants.delete(grant.id)}
  },
  source:{
   async authorize(c){authHook?.();return allowed&&JSON.stringify(c)===JSON.stringify(expectedContext)?proof:null},
   async capture(c,binding){counters.captures++;if(!allowed||JSON.stringify(c)!==JSON.stringify(expectedContext))throw Error('fake source denied');
    const s:G08Snapshot={complete:true,environment:c.environment,scope:c.scope,binding,authorityProof:proof,
     generation:gGeneration,currentSeason:2,knownSeasons:c.scope==='wallet'?[]:[0,1,2],genesisProof:c.scope==='wallet'?null:'completed-genesis-v1',
     balanceBase:legs.reduce((a,r)=>a+r.amountBase,0),heldBase:holds.reduce((a,r)=>a+r.amountBase,0)-releases.reduce((a,r)=>a+r.amountBase,0),
     counts:{legs:legs.length,holds:holds.length,releases:releases.length,proofs:proofs.length},legs,holds,releases,proofs,...snapshotOverride};
    captureHook?.();return s;
   }
  }
 };
 return {deps,keys,counters,grants,get legs(){return legs},setLegs(v:G08Leg[]){legs=v},setNow(v:number){now=v},setEpoch(v:string){epoch=v},setState(v:'READY'|'FENCED'){state=v},
  setAllowed(v:boolean){allowed=v},setProof(v:string){proof=v},setContext(v:G08Context){expectedContext={...v}},setHolds(v:G08Snapshot['holds'],r:G08Snapshot['releases']){holds=v;releases=r},
  setProofs(v:G08Snapshot['proofs']){proofs=v},override(v:Partial<G08Snapshot>){snapshotOverride=v},onCapture(v:()=>void){captureHook=v},onFinalize(v:()=>void){finalizeHook=v},onAuthorize(v:()=>void){authHook=v},
  read(q:G08Query=gQuery,continuation:G08Continuation|null=null,c:G08Context=gContext){return readG08IsolatedPage(deps,c,q,continuation)}};
}
type GPage=Awaited<ReturnType<typeof readG08IsolatedPage>>;
function gContinue(p:GPage):G08Continuation{assert.ok(p.nextCursor);return {checkpoint:p.checkpoint,cursor:p.nextCursor}}
const gError=(status:number,code:string)=>({status,code});
const gStale=gError(409,'private_finance_restart'),gDown=gError(503,'private_finance_unavailable'),gDenied=gError(403,'private_finance_forbidden'),gBad=gError(422,'invalid_private_finance_query');
test('G08: exact authenticated opaque checkpoint and cursor, no internal identity or source data',async()=>{
 const f=await gFixture();
 const p=await f.read(),p2=await f.read();
 assert.equal(p.rows.length,G08_PAGE_SIZE);assert.equal(p.hasMore,true);assert.ok(p.nextCursor);
 assert.notEqual(p.checkpoint,p2.checkpoint);assert.notEqual(p.nextCursor,p2.nextCursor);
 assert.equal(p.expiresAt,gNow+G08_TOKEN_AGE);assert.ok(p.checkpoint.length<=2048);assert.ok(p.nextCursor.length<=2048);
 assert.equal(p.ccDenomination,'cc-denomination-v2');assert.equal(p.completeSeasonStatement,false);
 const text=JSON.stringify(p);
 for(const privateValue of [gContext.subject,gContext.sessionBinding,'fixture-source-','fixture-v1','authority-v1','fake-preview','snapshotHash','balanceBase','heldBase'])assert.equal(text.includes(privateValue),false);
 assert.equal(f.grants.size,0);assert.equal(f.counters.finalizations,2);
 const second=await f.read(gQuery,gContinue(p));
 assert.equal(second.checkpoint,p.checkpoint);assert.equal(second.expiresAt,p.expiresAt);
 assert.ok(second.rows.every(r=>!p.rows.some(v=>v.receiptRef===r.receiptRef)));
 assert.ok(second.rows.every(r=>r.balanceAfterCc===null));
});
test('G08: 126 bounded complete history cases, all sorts/orders and direction filters, exact signed totals',async()=>{
 for(const size of [0,1,49,50,51,101,1000]){
  const f=await gFixture(size);
  for(const sort of ['date','amount','category'] as const)for(const order of ['asc','desc'] as const)for(const direction of ['all','in','out'] as const){
   const q={...gQuery,sort,order,direction};
   const field=(r:G08Leg)=>sort==='date'?r.occurredAt:sort==='amount'?r.amountBase:G08_CATEGORIES.indexOf(r.category);
   const expected=f.legs.filter(r=>direction==='all'||(direction==='in'?r.amountBase>0:r.amountBase<0)).sort((a,b)=>{
    const x=field(a),y=field(b),cmp=x<y?-1:x>y?1:a.id<b.id?-1:a.id>b.id?1:0;return order==='asc'?cmp:-cmp
   });
   let p=await f.read(q),seen:string[]=[],passes=0;
   const checkpoint=p.checkpoint,expiry=p.expiresAt;
   do{
    assert.equal(p.checkpoint,checkpoint);assert.equal(p.expiresAt,expiry);
    assert.ok(p.rows.length<=50);assert.equal(p.totals.count,expected.length);
    assert.equal(p.totals.netCc,String(expected.reduce((a,r)=>a+r.amountBase,0)*1000));
    assert.equal(p.categoryTotals.reduce((a,r)=>a+BigInt(r.netCc),0n),BigInt(p.totals.netCc));
    seen.push(...p.rows.map(r=>r.receiptRef));
    if(!p.hasMore){assert.equal(p.nextCursor,null);break}
    assert.ok(++passes<=21);p=await f.read(q,gContinue(p));
   }while(true);
   assert.equal(new Set(seen).size,seen.length);assert.deepEqual(seen,expected.map(r=>r.id));
  }
  assert.equal(f.grants.size,0);
 }
});
test('G08: malformed/tampered tokens, token kind, mismatched checkpoint, query and identity fail closed',async()=>{
 const f=await gFixture(),p=await f.read(),p2=await f.read(),pair=gContinue(p);
 for(const continuation of [{...pair,cursor:'x'.repeat(2049)},{...pair,cursor:'bad'},{...pair,cursor:pair.cursor+'='}]){
  await assert.rejects(f.read(gQuery,continuation),gBad)
 }
 const parts=pair.cursor.split('.');parts[3]=(parts[3][0]==='A'?'B':'A')+parts[3].slice(1);
 await assert.rejects(f.read(gQuery,{...pair,cursor:parts.join('.')}),gStale);
 await assert.rejects(f.read(gQuery,{checkpoint:pair.cursor,cursor:pair.checkpoint}),gStale);
 await assert.rejects(f.read(gQuery,{checkpoint:p2.checkpoint,cursor:pair.cursor}),gStale);
 for(const q of [{...gQuery,sort:'amount' as const},{...gQuery,direction:'in' as const},{...gQuery,search:'payroll'},{...gQuery,from:1769990400}]){
  await assert.rejects(f.read(q,pair),gStale)
 }
 await assert.rejects(f.read({...gQuery,search:'UPPER'},pair),gBad);
 const originalCaptures=f.counters.captures;
 for(const c of [{...gContext,subject:'another-user'},{...gContext,sessionBinding:'c'.repeat(64)},{...gContext,environment:'fake-production'},{...gContext,scope:'club:IT-1' as const}]){
  f.setContext(c);await assert.rejects(f.read(gQuery,pair,c),gStale)
 }
 assert.equal(f.counters.captures,originalCaptures);
 f.setContext(gContext);f.setAllowed(false);
 await assert.rejects(f.read(gQuery,{checkpoint:'malformed',cursor:'malformed'}),gDenied);
});
test('G08: no expiry extension, key rotation and retired/absent key behavior',async()=>{
 const f=await gFixture(),p=await f.read(),pair=gContinue(p);
 f.setNow(gNow+300);const next=await f.read(gQuery,pair);assert.equal(next.expiresAt,gNow+600);
 const other=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(29),'AES-GCM',false,['encrypt','decrypt']);
 f.keys.set('new-key',other);f.deps.keyring.activeId='new-key';
 const rotated=await f.read(gQuery,pair);assert.equal(rotated.checkpoint,p.checkpoint);assert.match(rotated.nextCursor!,/^g08v1\.new-key\./);
 f.keys.delete('test-key');await assert.rejects(f.read(gQuery,pair),gStale);
 f.keys.set('test-key',await crypto.subtle.importKey('raw',new Uint8Array(32).fill(17),'AES-GCM',false,['encrypt','decrypt']));
 f.setNow(gNow+600);await assert.rejects(f.read(gQuery,pair),gStale);
 f.keys.delete('new-key');await assert.rejects(f.read(),gDown);
});
test('G08: changes of journal, holds/releases at unchanged balance, domain facts, role proof and epoch invalidate',async()=>{
 for(const change of ['append','reversal','hold-release','source','authority','restore'] as const){
  const f=await gFixture(),pair=gContinue(await f.read());
  if(change==='append')f.setLegs([...f.legs,gLeg(999)]);
  if(change==='reversal'){
   const original=f.legs[0];f.setLegs([...f.legs,gLeg(998,{purpose:'REVERSAL',amountBase:-original.amountBase,category:original.category,reversalOf:original.id}),gLeg(999,{amountBase:original.amountBase})]);
  }
  if(change==='hold-release')f.setHolds([{id:'hold-new',amountBase:1,purpose:'fixture',sourceRef:'source',configVersion:'v1',createdAt:gNow}],[{id:'release-new',holdRef:'hold-new',amountBase:1,transactionRef:null,createdAt:gNow}]);
  if(change==='source')f.setProofs([['domain','v2']]);
  if(change==='authority')f.setProof('authority-v2');
  if(change==='restore')f.setEpoch('c'.repeat(64)); // identical image, new independent epoch
  await assert.rejects(f.read(gQuery,pair),gStale);assert.equal(f.grants.size,0)
 }
});
test('G08: incomplete, duplicate, inconsistent or excessive snapshot fails closed, no partial result',async()=>{
 for(const broken of ['incomplete','count','duplicate','balance','held','release','scope','facts','bytes'] as const){
  const f=await gFixture();
  if(broken==='incomplete')f.override({complete:false});
  if(broken==='count')f.override({counts:{legs:100,holds:0,releases:0,proofs:1}});
  if(broken==='duplicate')f.setLegs([...f.legs,f.legs[0]]);
  if(broken==='balance')f.override({balanceBase:1});
  if(broken==='held')f.override({heldBase:1});
  if(broken==='release')f.setHolds([],[{id:'release-orphan',holdRef:'missing',amountBase:1,transactionRef:null,createdAt:gNow}]);
  if(broken==='scope')f.override({scope:'club:IT-1'});
  if(broken==='facts')f.deps.bounds.maxFacts=20;
  if(broken==='bytes')f.deps.bounds.maxBytes=100;
  await assert.rejects(f.read(),gDown);assert.equal(f.counters.finalizations,0);assert.equal(f.grants.size,0);
 }
});
test('G08: fence unavailable, concurrent restore and revoked authority before finalization never return rows',async()=>{
 const blocked=await gFixture();blocked.setState('FENCED');await assert.rejects(blocked.read(),gDown);assert.equal(blocked.counters.captures,0);
 const restoring=await gFixture();restoring.onFinalize(()=>{restoring.setEpoch('d'.repeat(64));restoring.setState('FENCED')});
 await assert.rejects(restoring.read(),gDown);assert.equal(restoring.grants.size,0);
 const revoked=await gFixture();revoked.onCapture(()=>revoked.setAllowed(false));await assert.rejects(revoked.read(),gDenied);assert.equal(revoked.counters.finalizations,0);
 const changed=await gFixture();changed.onCapture(()=>changed.setProof('authority-v2'));await assert.rejects(changed.read(),gStale);
 const expired=await gFixture();expired.onFinalize(()=>expired.setNow(gNow+601));await assert.rejects(expired.read(),gDown);assert.equal(expired.grants.size,0);
});
test('G08: club selected season and unassigned history separated; default season resolved from same capture',async()=>{
 const f=await gFixture(0),club:G08Context={...gContext,scope:'club:IT-1'};f.setContext(club);
 f.setLegs([gLeg(1,{amountBase:2000,category:'initial-capital'}),...Array.from({length:51},(_,i)=>gLeg(i+2,{generation:gGeneration,season:2,day:28,category:'rewards'})),gLeg(100,{generation:gGeneration,season:1,day:56,category:'rewards'})]);
 const q={...gQuery},current=await f.read(q,null,club);
 assert.equal(current.period.season,2);assert.equal(current.totals.count,51);assert.equal(current.rows.length,50);assert.equal(current.hasMore,true);
 const older=await f.read({...q,season:1},null,club);assert.equal(older.totals.count,1);assert.equal(older.current.balanceCc,current.current.balanceCc);
 const unassigned=await f.read({...q,group:'unassigned'},null,club);assert.equal(unassigned.totals.count,1);assert.equal(unassigned.rows[0].sporting,null);assert.equal(unassigned.rows[0].category,'initial-capital');
 f.override({currentSeason:3,knownSeasons:[0,1,2,3]});await assert.rejects(f.read(q,gContinue(current),club),gStale);
});

test('G08: exact canonical facts independent of input order; same-count/same-balance replacement invalidates',async()=>{
 const f=await gFixture(),first=await f.read(),pair=gContinue(first);
 f.setLegs(f.legs.slice().reverse());
 const next=await f.read(gQuery,pair);assert.equal(next.checkpoint,first.checkpoint);
 f.setLegs(f.legs.map((r,i)=>i===0?{...r,id:gId(98765)}:r));
 await assert.rejects(f.read(gQuery,pair),gStale);
});
test('G08: UTC half-open filter, category/search and exact sign on reversal',async()=>{
 const f=await gFixture(0),start=1769990400,end=start+86400;
 const original=gLeg(1,{occurredAt:start,amountBase:100,category:'player-payroll'});
 f.setLegs([gLeg(2,{occurredAt:start-1,amountBase:1000,category:'other'}),original,
  gLeg(3,{occurredAt:end-1,amountBase:-100,purpose:'REVERSAL',category:original.category,reversalOf:original.id}),
  gLeg(4,{occurredAt:end,amountBase:200,category:'player-payroll'})]);
 const q={...gQuery,from:start,until:end,category:'player-payroll' as const,search:'payroll',order:'asc' as const};
 const p=await f.read(q);
 assert.deepEqual(p.rows.map(r=>[r.receiptRef,r.amountCc,r.reversalOf]),[[gId(1),'100000',null],[gId(3),'-100000',gId(1)]]);
 assert.deepEqual(p.totals,{count:2,incomingCc:'100000',outgoingCc:'-100000',netCc:'0'});
 assert.equal(p.current.balanceCc,'1200000');assert.equal(p.nextCursor,null);
});
test('G08: sealed but nonexistent anchor rejected; malformed/inconsistent reversal or release rejected',async()=>{
 const f=await gFixture(),pair=gContinue(await f.read());
 // Test-only key intentionally known. This is not a browser capability.
 const key=f.keys.get('test-key')!;
 const encode=(v:Uint8Array)=>Buffer.from(v).toString('base64url');
 const decode=(v:string)=>new Uint8Array(Buffer.from(v,'base64url'));
 const te=new TextEncoder(),td=new TextDecoder();
 const binding=Buffer.from(await crypto.subtle.digest('SHA-256',te.encode(JSON.stringify(['g08-binding-v1',gContext.environment,gContext.scope,gContext.subject,gContext.sessionBinding])))).toString('hex');
 const aad=te.encode(JSON.stringify(['football-conductor','d01-m02-g08','g08v1','cursor','test-key',binding]));
 const fields=pair.cursor.split('.');
 const clear=JSON.parse(td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(fields[2]),additionalData:aad,tagLength:128},key,decode(fields[3]))));
 clear[6]=gId(987654);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,te.encode(JSON.stringify(clear)));
 await assert.rejects(f.read(gQuery,{...pair,cursor:['g08v1','test-key',encode(iv),encode(new Uint8Array(cipher))].join('.')}),gStale);
 const broken=await gFixture();
 broken.setLegs([...broken.legs,gLeg(999,{purpose:'REVERSAL',amountBase:1,reversalOf:gId(123456)})]);
 await assert.rejects(broken.read(),gDown);
 const badRelease=await gFixture();
 badRelease.setHolds([{id:'h',amountBase:1,purpose:'fixture',sourceRef:'source',configVersion:'v1',createdAt:gNow}],
  [{id:'r',holdRef:'h',amountBase:2,transactionRef:null,createdAt:gNow}]);
 await assert.rejects(badRelease.read(),gDown);
});
test('G08: malformed or wrong-environment grant, source exception and invalid key fail closed',async()=>{
 const wrong=await gFixture();const acquire=wrong.deps.fence.acquire;
 wrong.deps.fence.acquire=async(e,b)=>({...await acquire(e,b),environment:'wrong-pool'});
 await assert.rejects(wrong.read(),gDown);assert.equal(wrong.grants.size,0);
 const failure=await gFixture();failure.deps.source.capture=async()=>{throw Error('internal fixture storage error')};
 await assert.rejects(failure.read(),gDown);assert.equal(failure.grants.size,0);
 const insecure=await gFixture();insecure.keys.set('test-key',await crypto.subtle.importKey('raw',new Uint8Array(32),'AES-GCM',true,['encrypt','decrypt']));
 await assert.rejects(insecure.read(),gDown);
});

test('G08: all 320 canonical club identities supported, membership still requires live authority',async()=>{
 const f=await gFixture(0),catalogue=new Set(gClubs.map(c=>'club:'+c.countryId+'-'+c.clubId));
 assert.equal(catalogue.size,320);
 for(const scope of catalogue){
  const c:G08Context={...gContext,scope:scope as G08Context['scope']};f.setContext(c);
  const p=await f.read(gQuery,null,c);assert.equal(p.rows.length,0);
 }
 // Catalogue membership is not permission, even for an otherwise valid ID.
 const inactive:G08Context={...gContext,scope:'club:IT-40'};
 f.setContext(inactive);f.setAllowed(false);
 const before=f.counters.captures;await assert.rejects(f.read(gQuery,null,inactive),gDenied);assert.equal(f.counters.captures,before);
 f.setAllowed(true);
 for(const scope of ['club:IT-41','club:XX-1','club:IT-01','club:IT-0']){
  const c:G08Context={...gContext,scope:scope as G08Context['scope']};f.setContext(c);await assert.rejects(f.read(gQuery,null,c),gDenied);
 }
 assert.equal(f.grants.size,0);
});

test('G08: exact own hold consumption, foreign credit and manual release reconciliation',async()=>{
 const hold={id:'own-commitment',amountBase:100,purpose:'COMMITMENT',sourceRef:'fixture',configVersion:'fixture-v1',createdAt:gNow};
 const debit=gLeg(2,{amountBase:-30,holdRef:hold.id,purpose:'PAYROLL_HUMAN'});
 const release={id:'post:'+debit.id,holdRef:hold.id,amountBase:30,transactionRef:debit.id,createdAt:debit.occurredAt};
 const manual={id:'manual-release',holdRef:hold.id,amountBase:10,transactionRef:null,createdAt:gNow};
 const credit=gLeg(3,{amountBase:20,holdRef:'foreign-hold'});
 const opening=gLeg(1,{amountBase:1000,category:'other'});
 const setup=async()=>{const f=await gFixture(0);f.setLegs([opening,debit,credit]);f.setHolds([hold],[release,manual]);return f};
 const valid=await setup(),p=await valid.read();
 assert.deepEqual(p.current,{balanceCc:'990000',heldCc:'60000',availableCc:'930000'});
 assert.equal(valid.grants.size,0);
 assert.equal(p.rows.find(r=>r.receiptRef===credit.id)?.amountCc,'20000');
 for(const defect of ['wrong-amount','wrong-hold','credit-release','missing-release','wrong-config','wrong-purpose','wrong-time','wrong-id','duplicate-release'] as const){
  const f=await setup();
  if(defect==='wrong-amount')f.setHolds([hold],[{...release,amountBase:29},manual]);
  if(defect==='wrong-hold')f.setLegs([opening,{...debit,holdRef:'different-hold'},credit]);
  if(defect==='credit-release')f.setLegs([opening,{...debit,amountBase:30},credit]);
  if(defect==='missing-release')f.setHolds([hold],[manual]);
  if(defect==='wrong-config')f.setLegs([opening,{...debit,configVersion:'other-v1'},credit]);
  if(defect==='wrong-purpose')f.setLegs([opening,{...debit,purpose:'COACH_PAYROLL'},credit]);
  if(defect==='wrong-time')f.setHolds([hold],[{...release,createdAt:gNow+1},manual]);
  if(defect==='wrong-id')f.setHolds([hold],[{...release,id:'not-post'},manual]);
  if(defect==='duplicate-release')f.setHolds([hold],[release,release,manual]);
  await assert.rejects(f.read(),gDown);assert.equal(f.counters.finalizations,0);assert.equal(f.grants.size,0);
 }
 const reward=await gFixture(0),budget={...hold,id:'reward-budget',purpose:'REWARD_BUDGET'};
 const paid={...debit,holdRef:budget.id,purpose:'REWARD'};
 reward.setLegs([opening,paid]);reward.setHolds([budget],[{...release,holdRef:budget.id}]);
 assert.equal((await reward.read()).current.heldCc,'70000');
});


// D01-M02 checkpoint 22: pure typed intent and DTO contracts; no HTTP registration.
import {parsePrivateFinanceIntent,validatePrivateFinanceDto,validatePrivateFinanceBalance,privateFinanceTransportResponse,PRIVATE_FINANCE_CATEGORIES} from '../src/private-finance-contract.ts';
import {ApiError as FinanceContractError} from '../src/errors.ts';
const fWallet={kind:'wallet'} as const;
const fClub={kind:'club',clubKey:'IT-1'} as const;
const fBase=(scope:typeof fWallet|typeof fClub)=>({schemaVersion:1,ccDenomination:'cc-denomination-v2',scope,observedAt:gNow,checkpoint:null,checkpointStatus:'unavailable'});
const fCurrent=()=>({status:'available',balance:{balanceCc:'12000',heldCc:'2000',availableCc:'10000'},outstandingCc:null,restrictedCc:null,netFinancialPositionCc:null});
const fTotal=(count=1,incomingCc='3000',outgoingCc='0',netCc='3000')=>({count,incomingCc,outgoingCc,netCc,coverage:'matched-posted-legs'});
const fRow=()=>({receiptRef:gId(1),occurredAt:gNow,sporting:null,category:'player-payroll',amountCc:'3000',reversalOf:null,balanceAfterCc:null});
const fIntent=(target:string,method='GET')=>{
 const i=parsePrivateFinanceIntent(method,target);assert.ok(i);return i;
};
const fStatus=(status:number)=>(e:unknown)=>e instanceof FinanceContractError&&e.status===status;
function fHistory(){
 return {...fBase(fWallet),period:{from:null,untilExclusive:null},current:fCurrent(),openingBalanceCc:null,closingBalanceCc:null,completeSeasonStatement:false,classificationCoverage:'journal-purpose-only',unassignedClubMovements:null,unassignedClubTransactions:null,transactions:{status:'available',rows:[fRow()],totals:fTotal(),categoryTotals:[{category:'player-payroll',...fTotal()}],limit:50,hasMore:false,nextCursor:null,continuationStatus:'unavailable'}};
}
test('D01 typed intent recognizes all canonical club identities, not active authority, and exact wallet paths',()=>{
 assert.equal(gClubs.length,320);
 for(const c of gClubs){
  const key=c.countryId+'-'+c.clubId;
  assert.deepEqual(fIntent('/api/clubs/'+key+'/finances/overview').scope,{kind:'club',clubKey:key});
  assert.equal(fIntent('/api/clubs/'+key+'/finances/transactions?season=0').operation,'transactions');
  assert.equal(fIntent('/api/clubs/'+key+'/finances/transactions/'+gId(1)).operation,'receipt');
 }
 assert.deepEqual(fIntent('/api/account/wallet/overview').scope,fWallet);
 assert.equal(fIntent('/api/account/wallet/cc/transactions').operation,'transactions');
 assert.equal(fIntent('/api/account/wallet/cc/transactions/'+gId(1)).operation,'receipt');
 for(const path of ['/api/clubs/IT-41/finances/overview','/api/clubs/XX-1/finances/overview','/api/clubs/it-1/finances/overview','/api/clubs/IT-01/finances/overview','/api/clubs/IT-1/finances/overview/','/api/clubs/IT-1/finances/commitments','/api/account/wallet/eur/transactions','/api/account/wallet/cc/transactions/invalid','/api/account/wallet/overview/'+gId(1),'/api/account/wallet/cc%2ftransactions','/api/account/wallet/../wallet/overview','/api/account/wallet/cc/transactions/'+gId(1).toUpperCase().replace(/2/g,'A')]){
  assert.equal(parsePrivateFinanceIntent('GET',path),null,path);
 }
});
test('D01 typed intent enforces method, operation-specific selectors and raw encoding bounds',()=>{
 const base='/api/account/wallet/cc/transactions';
 for(const method of ['POST','HEAD','OPTIONS','PUT','DELETE'])assert.throws(()=>fIntent(base,method),fStatus(405));
 for(const q of ['?','?q','?q=x&','?q=x&&sort=date','?q=x&q=y','?%71=x','?q=%','?q=%FF','?q=%C0%AF','?q=%00','?q=x#frag','?q=x y','?q=x\\y','?q='+ 'x'.repeat(81),'?q='+ '%20'.repeat(700),'?accountId=secret','?actor=x','?cursor=abc','?checkpoint=abc','?season=1','?from=2026-02-29','?from=2026-12-06&to=2026-12-05','?direction=side','?sort=raw','?order=DESC','?category=unknown']){
  assert.throws(()=>fIntent(base+q),fStatus(422),q.slice(0,100));
 }
 for(const path of ['/api/account/wallet/overview?category=other','/api/clubs/IT-1/finances/overview?q=x','/api/clubs/IT-1/finances/transactions?from=2026-01-01','/api/clubs/IT-1/finances/overview?season=01',base+'/'+gId(1)+'?q=x'])assert.throws(()=>fIntent(path),fStatus(422));
 const i=fIntent(base+'?from=2024-02-29&to=2024-02-29&q=Player%2Dpayroll&order=asc');
 assert.ok(i.operation==='transactions');assert.equal(i.query.search,'player-payroll');assert.equal(i.query.until!-i.query.from!,86400);
 const o=fIntent('/api/clubs/IT-1/finances/overview?season=0');
 assert.ok(o.operation==='overview');assert.equal(o.query.season,0);
 assert.deepEqual(PRIVATE_FINANCE_CATEGORIES,G08_CATEGORIES);
});
test('D01 DTO boundary preserves exact display CC, separates current from period and rejects extra fields',()=>{
 const i=fIntent('/api/account/wallet/cc/transactions');
 const d=fHistory();assert.deepEqual(validatePrivateFinanceDto(i,d),d);
 assert.deepEqual(validatePrivateFinanceBalance(fWallet,{...fBase(fWallet),current:fCurrent()}),{...fBase(fWallet),current:fCurrent()});
 for(const mutate of [
  (x:any)=>x.actorId='private',
  (x:any)=>x.scope.ownerId='private',
  (x:any)=>x.ccDenomination='cc-base-v1',
  (x:any)=>x.current.balance.balanceCc=12000,
  (x:any)=>x.current.balance.balanceCc='12',
  (x:any)=>x.current.balance.availableCc='11000',
  (x:any)=>x.current.balance.heldCc='-2000',
  (x:any)=>x.current.balance.balanceCc='9007199254741000',
  (x:any)=>x.current.outstandingCc='0',
  (x:any)=>x.openingBalanceCc='0',
  (x:any)=>x.completeSeasonStatement=true,
  (x:any)=>x.transactions.nextCursor='fake',
  (x:any)=>x.transactions.hasMore=true,
  (x:any)=>x.transactions.rows[0].accountId='private',
  (x:any)=>x.transactions.rows[0].balanceAfterCc='0',
  (x:any)=>x.transactions.rows[0].amountCc='0',
  (x:any)=>x.transactions.rows[0].reversalOf=x.transactions.rows[0].receiptRef,
  (x:any)=>x.transactions.categoryTotals[0].netCc='4000',
  (x:any)=>x.transactions.categoryTotals.push(x.transactions.categoryTotals[0]),
  (x:any)=>x.unassignedClubMovements=fTotal()
 ]){
  const copy=structuredClone(d);mutate(copy);assert.throws(()=>validatePrivateFinanceDto(i,copy),fStatus(503));
 }
 assert.throws(()=>validatePrivateFinanceDto(fIntent('/api/account/wallet/overview?from=2026-01-01'),d),fStatus(503));
 assert.throws(()=>validatePrivateFinanceDto(fIntent('/api/account/wallet/cc/transactions?direction=out'),d),fStatus(503));
 assert.throws(()=>validatePrivateFinanceDto(fIntent('/api/clubs/IT-1/finances/overview'),d),fStatus(503));
});
test('D01 DTO distinguishes certified empty/zero from missing/unavailable and binds receipt shape',()=>{
 const i=fIntent('/api/account/wallet/cc/transactions');
 const empty=fHistory();empty.current.balance={balanceCc:'0',heldCc:'0',availableCc:'0'};
 empty.transactions={...empty.transactions,status:'empty',rows:[],totals:fTotal(0,'0','0','0'),categoryTotals:[]};
 assert.deepEqual(validatePrivateFinanceDto(i,empty),empty);
 for(const status of ['uninitialized','unavailable']){
  const missing={...fHistory(),current:{...fCurrent(),status,balance:null},transactions:{status,rows:[],totals:null,categoryTotals:null,limit:50,hasMore:null,nextCursor:null,continuationStatus:'unavailable'}};
  assert.deepEqual(validatePrivateFinanceDto(i,missing),missing);
  assert.throws(()=>validatePrivateFinanceDto(i,{...missing,current:{...missing.current,balance:empty.current.balance}}),fStatus(503));
 }
 const receipt={...fBase(fWallet),receipt:fRow()},detail=fIntent('/api/account/wallet/cc/transactions/'+gId(1));
 assert.deepEqual(validatePrivateFinanceDto(detail,receipt),receipt);
 assert.throws(()=>validatePrivateFinanceDto(fIntent('/api/account/wallet/cc/transactions/'+gId(2)),receipt),fStatus(503));
 assert.throws(()=>validatePrivateFinanceDto(detail,{...receipt,receipt:{...receipt.receipt,sourceRef:'private'}}),fStatus(503));
 // Shape validation is NOT a native same-account receipt authorization test.
});
test('D01 DTO club period and unassigned groups remain distinct',()=>{
 const i=fIntent('/api/clubs/IT-1/finances/transactions?season=0');
 const d={...fHistory(),...fBase(fClub),period:{season:0},transactions:{...fHistory().transactions,rows:[{...fRow(),sporting:{season:0,day:1,currentGeneration:true}}]},unassignedClubMovements:fTotal(0,'0','0','0'),unassignedClubTransactions:{rows:[],limit:50,hasMore:false,nextCursor:null,continuationStatus:'unavailable'}};
 assert.deepEqual(validatePrivateFinanceDto(i,d),d);
 assert.throws(()=>validatePrivateFinanceDto(i,{...d,period:{season:1}}),fStatus(503));
 assert.throws(()=>validatePrivateFinanceDto(i,{...d,transactions:{...d.transactions,rows:[fRow()]}}),fStatus(503));
 assert.throws(()=>validatePrivateFinanceDto(i,{...d,unassignedClubTransactions:{...d.unassignedClubTransactions,hasMore:true}}),fStatus(503));
});

test('D01 finance intents remain unpublished through both DEV proxy modes',async()=>{
 // @ts-expect-error The Node-only DEV proxy has no TypeScript declaration.
 const {proxyAdminApi}=await import('../../tools/dev-admin-api-proxy.mjs');
 const wallet='/api/account/wallet/cc/transactions';
 const club='/api/clubs/IT-1/finances/overview';
 const targets=[
  {target:'http://127.0.0.1:8787',pool:'local'},
  {target:'https://preview.example.invalid',pool:'dev-preview'}
 ];
 const cases=[
  {path:wallet,method:'GET',host:'app.localhost:2000',remoteAddress:'127.0.0.1',status:404},
  {path:club,method:'GET',host:'app.localhost:2000',remoteAddress:'127.0.0.1',status:404},
  {path:wallet,method:'POST',host:'app.localhost:2000',remoteAddress:'127.0.0.1',status:404},
  {path:club+'?season=1',method:'GET',host:'app.localhost:2000',remoteAddress:'127.0.0.1',status:403},
  {path:club,method:'GET',host:'192.168.1.10:2000',remoteAddress:'192.168.1.20',status:403}
 ];
 for(const target of targets){
  for(const entry of cases){
   const req={url:entry.path,method:entry.method,headers:{host:entry.host},socket:{remoteAddress:entry.remoteAddress}};
   const headersWritten:number[]=[];
   const res={
    writeHead(status:number,headers:Record<string,string>){
     headersWritten.push(status);
     assert.equal(headers['Cache-Control'],'no-store');
    },
    end(body:string){assert.equal(typeof JSON.parse(body).error.code,'string')}
   };
   const unexpectedUpstream=()=>assert.fail('Unpublished finance request reached an upstream');
   assert.equal(await proxyAdminApi(req,res,{
    ...target,lanEnabled:true,lanHosts:['192.168.1.10'],
    requestUpstream:unexpectedUpstream,send:unexpectedUpstream
   }),true);
   assert.deepEqual(headersWritten,[entry.status]);
  }
 }
});

test('D01 Request URL normalization loses the original path before intent parsing',()=>{
 const path='/api/account/wallet/overview';
 const original='/api/account/wallet/./overview';
 const request=new Request('https://preview.example.invalid'+original);
 const parsed=new URL(request.url);
 assert.equal(parsePrivateFinanceIntent('GET',original),null);
 assert.equal(parsed.pathname,path);
 assert.equal(parsePrivateFinanceIntent(request.method,parsed.pathname)?.operation,'overview');
});

test('D01 Shared Preview bridge preserves finance DTO bytes with an injected upstream',async()=>{
 // @ts-expect-error The Node-only Shared Preview bridge has no TypeScript declaration.
 const {proxySharedNonproduction}=await import('../../tools/shared-nonproduction-proxy.mjs');
 const target='https://preview.example.invalid';
 const host='app.localhost:2000';
 const path='/api/account/wallet/cc/transactions';
 const intent=fIntent(path);
 const token='a'.repeat(64);
 const marker='cc-denomination-v2';
 const data=fHistory();
 const content=Buffer.from(JSON.stringify(data));
 const environment={schemaVersion:1,pool:'dev-preview',origin:target,sharedWorld:true,separateSignIn:true};
 const cases=[
  {name:'valid finance payload',origin:'http://'+host,pool:'dev-preview',upstreamStatus:200,status:200,calls:2},
  {name:'foreign origin',origin:'http://localhost:2000',pool:'dev-preview',upstreamStatus:200,status:403,calls:0},
  {name:'wrong Preview pool',origin:'http://'+host,pool:'other',upstreamStatus:200,status:503,calls:1},
  {name:'upstream redirect',origin:'http://'+host,pool:'dev-preview',upstreamStatus:302,status:503,calls:2},
 ];
 for(const item of cases){
  for(const withPolicy of [false,true]){
  const calls:string[]=[];
  const request={method:'GET',headers:{host,origin:item.origin,cookie:'fc_player_local='+token}};
  const response={
   status:0,headers:{} as Record<string,string>,body:Buffer.alloc(0),
   writeHead(status:number,headers:Record<string,string>){this.status=status;this.headers=headers},
   end(body:Buffer|string){this.body=Buffer.from(body)}
  };
  const send=async(url:URL,options:{method?:string;headers:Record<string,string>;body?:Buffer})=>{
   assert.equal(url.origin,target);
   calls.push(url.pathname);
   if(url.pathname==='/api/dev/environment'){
    assert.equal(options.headers.cookie,undefined);
    return {status:200,body:Buffer.from(JSON.stringify({...environment,pool:item.pool})),headers:{}};
   }
   assert.equal(url.pathname,path);
   assert.equal(options.method,'GET');
   assert.equal(options.body?.length,0);
   assert.equal(options.headers.origin,target);
   assert.equal(options.headers.cookie,'__Host-fc_player='+token);
   return {status:item.upstreamStatus,body:content,headers:{'x-fc-cc-denomination':marker}};
  };
  assert.equal(await proxySharedNonproduction(request,response,{
   target,path,body:Buffer.alloc(0),publicRead:false,send,
   privateResponse:withPolicy?(status:number,denomination:string|null,payload:unknown)=>
    privateFinanceTransportResponse(intent,status,denomination,payload):undefined
  }),true);
  assert.equal(response.status,item.status,item.name);
  assert.deepEqual(calls,['/api/dev/environment',path].slice(0,item.calls),item.name);
  if(withPolicy){
   assert.equal(response.headers['cache-control'],'private, no-store, max-age=0',item.name);
   assert.equal(response.headers.vary,'Cookie',item.name);
   assert.equal(response.headers['x-fc-cc-denomination'],item.status===200?marker:undefined,item.name);
   if(item.status===200)assert.deepEqual(response.body,content);
   else assert.deepEqual(JSON.parse(response.body.toString('utf8')),{error:{
    code:item.status===403?'forbidden':'private_finance_unavailable'
   }});
   continue;
  }
  assert.equal(response.headers['Cache-Control'],'no-store',item.name);
  if(item.status===200){
   assert.deepEqual(response.body,content);
   const payload=JSON.parse(response.body.toString('utf8'));
   assert.deepEqual(validatePrivateFinanceDto(intent,payload),data);
   assert.equal(payload.ccDenomination,marker);
   assert.equal(payload.transactions.rows[0].amountCc,data.transactions.rows[0].amountCc);
  }else{
   const payload=JSON.parse(response.body.toString('utf8'));
   assert.deepEqual(Object.keys(payload),['error'],item.name);
  }
  // Existing Shared Preview does not yet apply finance-specific wire headers.
  assert.equal(response.headers.Vary,undefined,item.name);
  assert.equal(response.headers['X-FC-CC-Denomination'],undefined,item.name);
  // Apply the finance contract to what the bridge actually emitted.
  const financeResponse=privateFinanceTransportResponse(
   intent,response.status,response.headers['X-FC-CC-Denomination']??null,
   JSON.parse(response.body.toString('utf8'))
  );
  assert.equal(financeResponse.status,item.status===200?503:item.status,item.name);
  assert.equal(financeResponse.headers.get('Vary'),'Cookie',item.name);
  assert.equal(financeResponse.headers.get('Cache-Control'),'private, no-store, max-age=0',item.name);
  assert.deepEqual(await financeResponse.json(),{error:{
   code:item.status===403?'forbidden':'private_finance_unavailable'
  }},item.name);
 }
 }
});

test('D01 isolated finance transport validates the marker and applies the private response policy',async()=>{
 const intent=fIntent('/api/account/wallet/cc/transactions');
 const dto=fHistory();
 const marker=dto.ccDenomination;
 const cases=[
  {status:200,denomination:marker,body:dto,expectedStatus:200},
  {status:200,denomination:null,body:dto,expectedStatus:503},
  {status:200,denomination:marker+', '+marker,body:dto,expectedStatus:503},
  {status:200,denomination:marker,body:{...dto,ccDenomination:'wrong'},expectedStatus:503},
  {status:200,denomination:marker,body:{...dto,privateDetail:'internal'},expectedStatus:503},
  ...[401,403,404,405,422,503,302].map(status=>({
   status,denomination:marker,body:{error:{code:'internal',detail:'private'}},expectedStatus:status===302?503:status
  }))
 ];
 for(const item of cases){
  const response=privateFinanceTransportResponse(intent,item.status,item.denomination,item.body);
  assert.equal(response.status,item.expectedStatus);
  assert.equal(response.headers.get('Cache-Control'),'private, no-store, max-age=0');
  assert.equal(response.headers.get('Pragma'),'no-cache');
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
  assert.equal(response.headers.get('X-Robots-Tag'),'noindex, nofollow');
  assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
  assert.equal(response.headers.get('Vary'),'Cookie');
  assert.equal(response.headers.get('X-FC-CC-Denomination'),item.expectedStatus===200?marker:null);
  assert.equal(response.headers.get('Allow'),item.expectedStatus===405?'GET':null);
  const body=await response.text();
  if(item.expectedStatus===200)assert.equal(body,JSON.stringify(dto));
  else assert.match(body,/^\{"error":\{"code":"[a-z_]+"\}\}$/);
 }
});

test('D01 admitted finance ingress is GET-only, loopback-only, bounded and private in both isolated transports',async()=>{
 // @ts-expect-error The Node-only DEV proxy has no TypeScript declaration.
 const {proxyAdminApi}=await import('../../tools/dev-admin-api-proxy.mjs');
 const {Readable}=await import('node:stream');
 const {EventEmitter}=await import('node:events');
 const host='app.localhost:2000',origin='http://'+host,path='/api/account/wallet/cc/transactions';
 const target='https://preview.example.invalid',token='a'.repeat(64),marker='cc-denomination-v2';
 const data=fHistory();
 const content=Buffer.from(JSON.stringify(data));
 const environment={schemaVersion:1,pool:'dev-preview',origin:target,sharedWorld:true,separateSignIn:true};
 const cases=[
  {name:'success',status:200,forward:true},
  {name:'query',path:path+'?order=desc',status:200,forward:true},
  {name:'method',method:'POST',status:405},
  {name:'dot segment',path:'/api/account/wallet/./overview',status:404},
  {name:'unknown query',path:path+'?cursor=x',status:422},
  {name:'duplicate query',path:path+'?sort=date&sort=date',status:422},
  {name:'foreign host',host:'localhost:2000',status:403},
  {name:'LAN',address:'192.168.1.20',status:403},
  {name:'foreign origin',origin:'http://localhost:2000',status:403},
  {name:'body',body:'x',status:422},
  {name:'ambiguous cookie',cookie:'fc_player_local='+token+'; fc_player_local='+token,status:403},
  {name:'authentication denial',upstream:401,status:401,forward:true},
  {name:'authority denial',upstream:403,status:403,forward:true},
  {name:'missing receipt',upstream:404,status:404,forward:true},
  {name:'missing denomination',missingMarker:true,status:503,forward:true},
  {name:'wrong denomination',marker:'wrong',status:503,forward:true},
  {name:'malformed body',invalid:true,status:503,forward:true},
  {name:'oversize',oversize:true,status:503,forward:true},
  {name:'redirect',upstream:302,status:503,forward:true},
  {name:'transport error',fail:true,status:503,forward:true},
 ] as const;
 for(const shared of [false,true])for(const entry of cases){
  const item: {name:string;status:number;forward?:boolean;path?:string;method?:string;host?:string;address?:string;origin?:string;body?:string;cookie?:string;upstream?:number;missingMarker?:boolean;marker?:string;invalid?:boolean;oversize?:boolean;fail?:boolean}=entry;
  const raw=item.path??path,calls:string[]=[];
  const request=Object.assign(Readable.from(item.body?[Buffer.from(item.body)]:[]),{
   url:raw,method:item.method??'GET',headers:{host:item.host??host,origin:item.origin??origin,cookie:item.cookie??'fc_player_local='+token},
   socket:{remoteAddress:item.address??'127.0.0.1'}
  });
  const response={status:0,headers:{} as Record<string,string>,body:Buffer.alloc(0),
   writeHead(status:number,headers:Record<string,string>){this.status=status;this.headers=headers},
   end(body:Buffer|string){this.body=Buffer.from(body)}
  };
  const wire={status:item.upstream??200,body:item.invalid?Buffer.from('{'):item.oversize?Buffer.alloc(65537):content,
   headers:item.missingMarker?{}:{'x-fc-cc-denomination':item.marker??marker}};
  const send=async(url:URL,options:{method?:string;headers:Record<string,string>;body?:Buffer})=>{
   assert.equal(url.origin,target);calls.push(url.pathname+url.search);
   if(url.pathname==='/api/dev/environment'){
    assert.equal(options.headers.cookie,undefined);
    return {status:200,body:Buffer.from(JSON.stringify(environment)),headers:{}};
   }
   assert.equal(url.pathname+url.search,raw);assert.equal(options.method,'GET');
   assert.equal(options.headers.cookie,'__Host-fc_player='+token);
   assert.equal(options.headers.origin,target);assert.equal(options.body?.length,0);
   if(item.fail)throw Error('fixture upstream failure');
   return wire;
  };
  const requestUpstream=(options:{path:string;method:string;headers:Record<string,string>},callback:(r:unknown)=>void)=>{
   calls.push(options.path);assert.equal(options.path,raw);assert.equal(options.method,'GET');
   assert.equal(options.headers.host,host);assert.equal(options.headers.origin,origin);
   assert.equal(options.headers.cookie,'fc_player_local='+token);
   const upstream=Object.assign(new EventEmitter(),{
    destroy(){},end(body:Buffer){
     assert.equal(body.length,0);
     if(item.fail){upstream.emit('error',Error('fixture upstream failure'));return}
     const incoming=Object.assign(new EventEmitter(),{statusCode:wire.status,headers:wire.headers,complete:true});
     callback(incoming);incoming.emit('data',wire.body);incoming.emit('end');
    }
   });
   return upstream;
  };
  assert.equal(await proxyAdminApi(request,response,{
   target:shared?target:'http://127.0.0.1:8787',pool:shared?'dev-preview':'local',
   financeLocalEnabled:!shared,financePreviewFixture:shared,send,requestUpstream,lanEnabled:true
  }),true,item.name);
  assert.equal(response.status,item.status,item.name);
  assert.deepEqual(calls,item.forward?(shared?['/api/dev/environment',raw]:[raw]):[],item.name);
  assert.equal(response.headers['cache-control'],'private, no-store, max-age=0',item.name);
  assert.equal(response.headers.vary,'Cookie',item.name);
  assert.equal(response.headers['x-fc-cc-denomination'],item.status===200?marker:undefined,item.name);
  if(item.status===200)assert.deepEqual(JSON.parse(response.body.toString()),data,item.name);
  else assert.deepEqual(Object.keys(JSON.parse(response.body.toString())),['error'],item.name);
  if(item.status===405)assert.equal(response.headers.allow,'GET');
 }
});


// G08-A3: transactionally serialized disposable storage, no DO binding.
import {createG08RestoreAuthority,initializeFreshG08Authority,type G08AuthorityStorage,type G08AuthorityTransaction} from '../src/private-finance-restore-authority.ts';
function restoreFixture(){
 let state:unknown,tail:Promise<unknown>=Promise.resolve(),time=gNow,failCommit=false;
 const store:G08AuthorityStorage={transaction<T>(callback:(tx:G08AuthorityTransaction)=>Promise<T>):Promise<T>{
  const operation=tail.then(async()=>{
   let pending=structuredClone(state);
   const result=await callback({
    async get<T>(){return structuredClone(pending) as T|undefined},
    async put<T>(_key:string,value:T){pending=structuredClone(value)}
   });
   if(failCommit)throw Error('fixture commit failed');
   state=pending;return result;
  });
  tail=operation.catch(()=>undefined);return operation;
 }};
 const target={environment:gContext.environment,databaseIdentity:'fixture-db',configurationIdentity:'fixture-config'};
 const authority=()=>createG08RestoreAuthority(store,target,()=>time);
 return {store,target,authority,setTime(v:number){time=v},setFail(v:boolean){failCommit=v},
  corrupt(){state={version:0}},bootstrap:()=>initializeFreshG08Authority(store,target,'a'.repeat(64))};
}
test('G08-A3: absent/corrupt/mismatched authority fails closed, bootstrap is explicit and one-time',async()=>{
 const f=restoreFixture(),a=f.authority(),binding='b'.repeat(64);
 await assert.rejects(a.readFence.acquire(f.target.environment,binding),gDown);
 const epoch=await f.bootstrap();assert.match(epoch,/^[a-f0-9]{64}$/);
 await assert.rejects(f.bootstrap(),gStale);
 const wrong=createG08RestoreAuthority(f.store,{...f.target,databaseIdentity:'other-db'},()=>gNow);
 await assert.rejects(wrong.readFence.acquire(f.target.environment,binding),gDown);
 await assert.rejects(a.readFence.acquire('other-pool',binding),gDown);
 const g=await a.readFence.acquire(f.target.environment,binding);
 assert.equal(g.epoch,epoch);assert.equal(await a.readFence.finalize({...g,binding:'c'.repeat(64)}),false);
 assert.equal((await a.recovery.inspect()).activeGrants,1);
 assert.equal(await a.readFence.finalize(g),true);assert.equal(await a.readFence.finalize(g),false);
 f.corrupt();await assert.rejects(a.readFence.acquire(f.target.environment,binding),gDown);
 await assert.rejects(f.bootstrap(),gStale);
});
test('G08-A3: fenced leases persist on restart and expiry never proves termination',async()=>{
 const f=restoreFixture(),epoch=await f.bootstrap(),a=f.authority(),binding='b'.repeat(64),operation='c'.repeat(64);
 const [one,two]=await Promise.all([a.readFence.acquire(f.target.environment,binding),a.readFence.acquire(f.target.environment,binding)]);
 assert.notEqual(one.id,two.id);
 const fenced=await a.recovery.fence(operation,epoch);
 assert.notEqual(fenced.epoch,epoch);assert.equal(fenced.activeGrants,2);
 assert.deepEqual(await a.recovery.fence(operation,epoch),fenced);
 const restarted=f.authority();f.setTime(gNow+3600);
 await assert.rejects(restarted.readFence.acquire(f.target.environment,binding),gDown);
 await assert.rejects(restarted.recovery.beginReconciliation(operation,fenced.epoch,'d'.repeat(64)),gStale);
 assert.equal((await restarted.recovery.inspect()).activeGrants,2);
 assert.equal(await restarted.readFence.finalize(one),false);
 await assert.rejects(restarted.recovery.beginReconciliation(operation,fenced.epoch,'d'.repeat(64)),gStale);
 assert.equal(await restarted.recovery.attestTerminated(operation,fenced.epoch,two.id,'e'.repeat(64)),true);
 assert.equal(await restarted.recovery.beginReconciliation(operation,fenced.epoch,'d'.repeat(64)),true);
 assert.equal(await restarted.recovery.beginReconciliation(operation,fenced.epoch,'d'.repeat(64)),true);
 await assert.rejects(restarted.readFence.acquire(f.target.environment,binding),gDown);
 const fresh=await restarted.recovery.resume(operation,fenced.epoch,'f'.repeat(64));
 assert.notEqual(fresh,epoch);assert.notEqual(fresh,fenced.epoch);
 assert.equal((await f.authority().recovery.inspect()).status,'READY');
 await assert.rejects(restarted.recovery.fence(operation,epoch),gStale);
});
test('G08-A3: commit failure never returns a grant or READY transition; exact scope retained',async()=>{
 const f=restoreFixture(),epoch=await f.bootstrap(),a=f.authority(),binding='b'.repeat(64),operation='c'.repeat(64);
 f.setFail(true);await assert.rejects(a.readFence.acquire(f.target.environment,binding),gDown);
 f.setFail(false);assert.equal((await a.recovery.inspect()).activeGrants,0);
 const fenced=await a.recovery.fence(operation,epoch);
 await a.recovery.beginReconciliation(operation,fenced.epoch,'d'.repeat(64));
 f.setFail(true);await assert.rejects(a.recovery.resume(operation,fenced.epoch,'f'.repeat(64)),gDown);
 f.setFail(false);assert.equal((await f.authority().recovery.inspect()).status,'RECONCILING');
 await assert.rejects(a.readFence.acquire(f.target.environment,binding),gDown);
});
test('G08-A3: identical ledger after controlled restore rejects old sealed cursor',async()=>{
 const f=restoreFixture(),epoch=await f.bootstrap(),a=f.authority(),g=await gFixture();
 g.deps.fence=a.readFence;
 const first=await g.read(),pair=gContinue(first),operation='c'.repeat(64);
 const fenced=await a.recovery.fence(operation,epoch);
 await assert.rejects(g.read(gQuery,pair),gDown);
 await a.recovery.beginReconciliation(operation,fenced.epoch,'d'.repeat(64));
 await a.recovery.resume(operation,fenced.epoch,'f'.repeat(64));
 g.deps.fence=f.authority().readFence;
 await assert.rejects(g.read(gQuery,pair),gStale);
 const fresh=await g.read();assert.deepEqual(fresh.rows,first.rows);
 assert.equal((await a.recovery.inspect()).activeGrants,0);
});
test('G08-A3: serialized fence during capture prevents result escape',async()=>{
 const f=restoreFixture(),epoch=await f.bootstrap(),a=f.authority(),g=await gFixture();
 g.deps.fence=a.readFence;
 const capture=g.deps.source.capture.bind(g.deps.source),operation='c'.repeat(64);
 g.deps.source.capture=async(...args)=>{
  const facts=await capture(...args);
  await a.recovery.fence(operation,epoch);
  return facts;
 };
 await assert.rejects(g.read(),gDown);
 const state=await a.recovery.inspect();assert.equal(state.status,'FENCED');assert.equal(state.activeGrants,0);
});


// G08-A3 DO transport: actual adapter interfaces with disposable storage/stubs.
// No Cloudflare namespace, real service binding or public ingress.
import {createG08DurableEndpoint,createG08DurableFenceClient,PrivateFinanceRestoreDurableObject} from '../src/private-finance-restore-do.ts';
const doRequest=(path:string,body:unknown)=>new Request('https://g08-authority.internal'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('G08-A3 transport: read client cannot bootstrap, operator verifier mandatory and target-bound',async()=>{
 const f=restoreFixture(),binding='b'.repeat(64),proof='a'.repeat(64);
 const closed=createG08DurableEndpoint(f.store,f.target,()=>gNow);
 const client=createG08DurableFenceClient(closed,f.target.environment);
 assert.deepEqual(Object.keys(client).sort(),['acquire','discard','finalize']);
 await assert.rejects(client.acquire(f.target.environment,binding),gDown);
 assert.equal((await closed.fetch(doRequest('/operator',{command:{kind:'bootstrap',proof},attestation:'fixture'}))).status,403);
 assert.equal((await closed.fetch(doRequest('/other',{}))).status,404);
 let verified=0;
 const endpoint=createG08DurableEndpoint(f.store,f.target,()=>gNow,async(target,input)=>{
  verified++;assert.deepEqual(target,f.target);
  return input.attestation==='fixture-approved'&&input.command.kind==='bootstrap'&&input.command.proof===proof;
 });
 assert.equal((await endpoint.fetch(doRequest('/operator',{command:{kind:'bootstrap',proof},attestation:'wrong'}))).status,403);
 const bootstrap=await endpoint.fetch(doRequest('/operator',{command:{kind:'bootstrap',proof},attestation:'fixture-approved'}));
 assert.equal(bootstrap.status,200);assert.equal(verified,2);
 const epoch=(await bootstrap.json() as {epoch:string}).epoch;
 const read=createG08DurableFenceClient(endpoint,f.target.environment);
 const g=await read.acquire(f.target.environment,binding);assert.equal(g.epoch,epoch);
 assert.equal(await read.finalize(g),true);assert.equal(await read.finalize(g),false);
 await assert.rejects(read.acquire('foreign',binding),gDown);
 const next=await read.acquire(f.target.environment,binding);await read.discard(next);await read.discard(next);
 assert.equal((await f.authority().recovery.inspect()).activeGrants,0);
});
test('G08-A3 transport: rejects malformed wire inputs and invalid provider replies',async()=>{
 const f=restoreFixture();await f.bootstrap();
 const endpoint=createG08DurableEndpoint(f.store,f.target,()=>gNow);
 const b='b'.repeat(64);
 for(const body of [{environment:f.target.environment,binding:b,actor:'foreign'},{environment:'foreign',binding:b},{environment:f.target.environment,binding:'x'}])
  assert.equal((await endpoint.fetch(doRequest('/acquire',body))).status,403);
 const oversized=new Request('https://g08-authority.internal/acquire',{method:'POST',headers:{'Content-Type':'application/json'},body:'x'.repeat(8193)});
 assert.equal((await endpoint.fetch(oversized)).status,503);
 assert.equal((await endpoint.fetch(new Request('https://g08-authority.internal/acquire'))).status,404);
 const client=createG08DurableFenceClient({async fetch(){return new Response(JSON.stringify({id:b,epoch:b,environment:'foreign',binding:b,deadline:gNow+60}),{headers:{'Content-Type':'application/json'}})}},f.target.environment);
 await assert.rejects(client.acquire(f.target.environment,b),gDown);
 assert.equal((await f.authority().recovery.inspect()).activeGrants,0);
});
test('G08-A3 concrete DO candidate: separate verifier service, no public dispatch or implicit bootstrap',async()=>{
 const f=restoreFixture(),proof='a'.repeat(64),operation='c'.repeat(64);
 let calls=0;
 const instance=new PrivateFinanceRestoreDurableObject({storage:f.store},{G08_AUTHORITY_TARGET:f.target,G08_OPERATOR_VERIFIER:{
  async fetch(request){calls++;assert.equal(request.url,'https://g08-operator-verifier.internal/verify');
   const body=await request.json() as {target:unknown;attestation:string};
   assert.deepEqual(body.target,f.target);
   return new Response(JSON.stringify({verified:body.attestation==='approved-fixture'}),{headers:{'Content-Type':'application/json'}})}
 }});
 const admin=(command:unknown,attestation='approved-fixture')=>instance.fetch(doRequest('/operator',{command,attestation}));
 const bootstrap=await admin({kind:'bootstrap',proof});assert.equal(bootstrap.status,200);
 const epoch=(await bootstrap.json() as {epoch:string}).epoch;
 const read=createG08DurableFenceClient(instance,f.target.environment);
 const grant=await read.acquire(f.target.environment,'b'.repeat(64));
 assert.equal((await admin({kind:'fence',operation,epoch},'denied')).status,403);
 const fenced=await admin({kind:'fence',operation,epoch});assert.equal(fenced.status,200);
 const next=(await fenced.json() as {epoch:string}).epoch;
 assert.equal(await read.finalize(grant),false);
 assert.equal((await admin({kind:'begin',operation,epoch:next,proof})).status,200);
 assert.equal((await admin({kind:'resume',operation,epoch:next,proof})).status,200);
 assert.equal(calls,5);
 assert.equal((await f.authority().recovery.inspect()).status,'READY');
});

// G08-A3 dedicated trust roots and key budgets: disposable fixtures only.
import {createG08OperatorVerifier,g08OperatorSignedBytes} from '../src/private-finance-operator-verifier.ts';
import {createG08ManagedKeyring,g08KeyFingerprint,registerG08KeyBudget,retireG08KeyBudget} from '../src/private-finance-managed-keys.ts';
import type {RecoveryCommand} from '../src/private-finance-restore-do.ts';
function independentMapStore():G08AuthorityStorage{
 let state=new Map<string,unknown>(),tail:Promise<unknown>=Promise.resolve();
 return {transaction<T>(callback:(tx:G08AuthorityTransaction)=>Promise<T>):Promise<T>{
  const op=tail.then(async()=>{const copy=structuredClone(state);
   const result=await callback({async get<V>(key:string){return copy.get(key) as V|undefined},async put<V>(key:string,value:V){copy.set(key,structuredClone(value))}});
   state=copy;return result});
  tail=op.catch(()=>undefined);return op;
 }};
}
test('G08-A3 verifier: exact signed target/command, one-use nonce, expiry and independent evidence',async()=>{
 const f=restoreFixture(),store=independentMapStore(),pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 let time=gNow,allowed=true;
 const trust=new Map([['operator-fixture',{publicKey:pair.publicKey,allowed:['bootstrap','fence'] as const,notBefore:gNow-100,notAfter:gNow+1000}]]);
 const service=createG08OperatorVerifier(f.target,trust,store,()=>time,async()=>allowed);
 const b64=(b:Uint8Array)=>Buffer.from(b).toString('base64url');
 const command:RecoveryCommand={kind:'bootstrap',proof:'a'.repeat(64)};
 const sign=async(c:RecoveryCommand,nonce:string,issuedAt=gNow,expiresAt=gNow+30)=>{
  const claims={keyId:'operator-fixture',nonce,issuedAt,expiresAt};
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,g08OperatorSignedBytes(f.target,c,claims));
  return 'g08op1.'+b64(new TextEncoder().encode(JSON.stringify(claims)))+'.'+b64(new Uint8Array(sig));
 };
 const call=(attestation:string,c:RecoveryCommand=command,target=f.target)=>service.fetch(new Request('https://g08-operator-verifier.internal/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({target,command:c,attestation})}));
 const signed=await sign(command,'b'.repeat(64));
 assert.equal((await call(signed,{kind:'bootstrap',proof:'c'.repeat(64)})).status,403);
 assert.equal((await call(signed,command,{...f.target,databaseIdentity:'wrong'})).status,403);
 allowed=false;assert.equal((await call(signed)).status,403);allowed=true;
 const statuses=await Promise.all([call(signed),call(signed)]);assert.deepEqual(statuses.map(r=>r.status).sort(),[200,403]);
 const restarted=createG08OperatorVerifier(f.target,trust,store,()=>time,async()=>true);
 assert.equal((await restarted.fetch(new Request('https://g08-operator-verifier.internal/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({target:f.target,command,attestation:signed})}))).status,403);
 const expired=await sign(command,'d'.repeat(64));time=gNow+30;assert.equal((await call(expired)).status,403);
 time=gNow;const inspect:RecoveryCommand={kind:'inspect'};
 assert.equal((await call(await sign(inspect,'e'.repeat(64)),inspect)).status,403);
 assert.equal((await call(await sign(command,'f'.repeat(64),gNow,gNow+61))).status,403);
});
test('G08-A3 managed keys: durable seal budget, nonextractable material, rotation and retirement',async()=>{
 const store=independentMapStore(),environment=gContext.environment,raw=new Uint8Array(32).fill(41),raw2=new Uint8Array(32).fill(42);
 let time=gNow;
 const policy={keyId:'managed-one',environment,fingerprint:await g08KeyFingerprint(raw),notBefore:gNow-100,sealUntil:gNow+300,openUntil:gNow+900,maxUses:2};
 const p2={...policy,keyId:'managed-two',fingerprint:await g08KeyFingerprint(raw2),sealUntil:gNow+600,openUntil:gNow+1200,maxUses:10};
 const material={policy,raw},material2={policy:p2,raw:raw2};
 const load=()=>createG08ManagedKeyring(store,environment,policy.keyId,[material],()=>time);
 await assert.rejects(load(),gDown);
 await registerG08KeyBudget(store,policy);await assert.rejects(registerG08KeyBudget(store,policy),gDown);
 await assert.rejects(registerG08KeyBudget(store,{...policy,keyId:'renamed'}),gDown);
 const ring=await load();assert.equal(ring.keys.get(policy.keyId)!.extractable,false);
 const f=await gFixture();f.deps.keyring=ring;
 const first=await f.read(),continuation=gContinue(first);
 f.deps.keyring=await load();await assert.rejects(f.read(),gDown); // budget persisted across ring recreation
 await registerG08KeyBudget(store,p2);
 f.deps.keyring=await createG08ManagedKeyring(store,environment,p2.keyId,[material,material2],()=>time);
 const next=await f.read(gQuery,continuation);assert.equal(next.checkpoint,first.checkpoint);
 await retireG08KeyBudget(store,policy);
 f.deps.keyring=await createG08ManagedKeyring(store,environment,p2.keyId,[material,material2],()=>time);
 await assert.rejects(f.read(gQuery,continuation),gStale);
 await assert.rejects(createG08ManagedKeyring(store,environment,p2.keyId,[{policy:p2,raw}],()=>time),gDown);
 time=gNow+600;await assert.rejects(createG08ManagedKeyring(store,environment,p2.keyId,[material2],()=>time),gDown);
});
test('G08-A3 managed keys: concurrent reservations cannot exceed one lifetime budget',async()=>{
 const store=independentMapStore(),raw=new Uint8Array(32).fill(43),policy={keyId:'one-use',environment:gContext.environment,fingerprint:await g08KeyFingerprint(raw),notBefore:gNow-1,sealUntil:gNow+60,openUntil:gNow+660,maxUses:1};
 await registerG08KeyBudget(store,policy);
 const load=()=>createG08ManagedKeyring(store,policy.environment,policy.keyId,[{policy,raw}],()=>gNow);
 const [a,b]=await Promise.all([load(),load()]);
 const results=await Promise.allSettled([a.reserveSeal!(policy.keyId),b.reserveSeal!(policy.keyId)]);
 assert.deepEqual(results.map(r=>r.status).sort(),['fulfilled','rejected']);
});
