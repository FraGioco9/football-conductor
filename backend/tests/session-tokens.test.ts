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
