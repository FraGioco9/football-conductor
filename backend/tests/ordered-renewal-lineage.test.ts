import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveRenewalLineage as resolve,type LineageTerm,type LineageEvent} from '../src/ordered-renewal-lineage.ts';
const generation='00000000-0000-4000-8000-000000000001';
const term=(id:number,start:number,signedOrder:number,scheduledEndTick=112,clubKey='IT-1',startOrder=0):LineageTerm=>({id,playerId:1,generation,clubKey,start:{tick:start,order:startOrder},signedOrder,scheduledEndTick,legacyEnd:null});
const old=term(1,0,0,56),renewed=term(2,11,1),again=term(3,12,3,168);
const renewal:LineageEvent={kind:'renewal',oldId:1,newId:2,tick:10,order:1};
const cancel:LineageEvent={kind:'cancel_renewal',oldId:1,newId:2,renewalOrder:1,tick:10,order:2};
const renewal2:LineageEvent={kind:'renewal',oldId:1,newId:3,tick:11,order:3};
const r=(tick:number,watermark:number,terms:readonly LineageTerm[]=[old,renewed],events:readonly LineageEvent[]=[renewal,cancel],order=0)=>resolve({generation,playerId:1,firstTick:0,point:{tick,order},watermark},terms,events);
const ids=(x:ReturnType<typeof r>)=>[x.current?.id??null,x.future?.id??null,x.episodeId];
test('original expiry before any signature',()=>{assert.deepEqual(ids(r(10,0)),[1,null,1]);assert.equal(r(10,0).current?.end.tick,56)});
test('visible renewal shortens old term and starts successor at next day',()=>{assert.deepEqual(ids(r(10,1)),[1,2,1]);assert.equal(r(10,1).current?.end.tick,11);assert.deepEqual(ids(r(11,1)),[2,null,1])});
test('cancellation restores original expiry and excludes signed successor',()=>{assert.deepEqual(ids(r(11,2)),[1,null,1]);assert.equal(r(55,2).current?.end.tick,56);assert.deepEqual(ids(r(56,2)),[null,null,null])});
test('fixed watermark preserves original training episode after later cancellation',()=>{assert.deepEqual(r(11,1),r(11,1,[old,renewed],[renewal]));assert.notDeepEqual(r(11,1),r(11,2))});
test('same sporting tick before/after order keeps live original term but changes future',()=>{assert.deepEqual(ids(r(10,1,[old,renewed],[renewal,cancel],1)),[1,2,1]);assert.deepEqual(ids(r(10,2,[old,renewed],[renewal,cancel],2)),[1,null,1])});
test('repeat renewal then cancellation retracts only exact latest edge',()=>{const terms=[old,renewed,again],events=[renewal,cancel,renewal2];assert.deepEqual(ids(r(12,3,terms,events)),[3,null,1]);const c2:LineageEvent={kind:'cancel_renewal',oldId:1,newId:3,renewalOrder:3,tick:11,order:4};assert.deepEqual(ids(r(12,4,terms,[...events,c2])),[1,null,1]);assert.equal(r(12,4,terms,[...events,c2]).current?.end.tick,56)});
test('repeat renewal in same tick keeps distinct canceled signature',()=>{const t=term(4,11,3,168);assert.deepEqual(ids(r(11,3,[old,renewed,t],[renewal,cancel,{kind:'renewal',oldId:1,newId:4,tick:10,order:3}])),[4,null,1])});
test('later independent release after cancellation does not resurrect old term',()=>{const events:LineageEvent[]=[renewal,cancel,{kind:'close',termId:1,reason:'release',tick:12,order:3}];assert.deepEqual(ids(r(12,3,[old,renewed],events,3)),[null,null,null]);assert.deepEqual(ids(r(12,2,[old,renewed],events)),[1,null,1])});
test('later transfer creates new club and episode',()=>{const t=term(4,12,3,112,'IT-2',3);const events:LineageEvent[]=[renewal,cancel,{kind:'close',termId:1,reason:'transfer',tick:12,order:3}];assert.deepEqual(ids(r(12,3,[old,renewed,t],events,3)),[4,null,4])});
test('wrong predecessor, successor or renewal reference rejected',()=>{for(const c of [{...cancel,oldId:2},{...cancel,newId:3},{...cancel,renewalOrder:2}])assert.throws(()=>r(11,2,[old,renewed],[renewal,c] as LineageEvent[]))});
test('cannot cancel at or after effective start',()=>{for(const tick of [11,12])assert.throws(()=>r(12,2,[old,renewed],[renewal,{...cancel,tick}]))});
test('cannot restore after independent release',()=>{assert.throws(()=>r(11,3,[old,renewed],[renewal,{kind:'close',termId:1,reason:'release',tick:10,order:2},{...cancel,order:3}]))});
test('cannot restore after successor retirement',()=>{assert.throws(()=>r(11,3,[old,renewed],[renewal,{kind:'close',termId:2,reason:'future_retirement',tick:10,order:2},{...cancel,order:3}]))});
test('cannot use precontract dissolution to cancel renewal alone',()=>{assert.throws(()=>r(11,2,[old,renewed],[renewal,{kind:'close',termId:2,reason:'future_dissolution',tick:10,order:2}]))});
test('second cancellation of already canceled edge fails',()=>{assert.throws(()=>r(11,3,[old,renewed],[renewal,cancel,{...cancel,order:3}]))});
test('stale cancellation cannot retract a subsequent renewal',()=>{assert.throws(()=>r(12,4,[old,renewed,again],[renewal,cancel,renewal2,{...cancel,tick:11,order:4}]))});
test('renewal requires same club, next tick and longer expiry',()=>{for(const t of [term(2,11,1,112,'IT-2'),term(2,12,1),term(2,11,1,56)])assert.throws(()=>r(11,1,[old,t],[renewal]))});
test('renewal cannot coexist with an unrelated future agreement',()=>{assert.throws(()=>r(11,1,[old,renewed,term(4,56,0,112)],[renewal]))});
test('generation/player mismatch, duplicate term and unordered events rejected',()=>{for(const t of [{...renewed,generation:'different'},{...renewed,playerId:2},{...renewed,id:1}])assert.throws(()=>r(11,1,[old,t],[renewal]));assert.throws(()=>r(11,2,[old,renewed],[cancel,renewal]))});
test('missing renewal edge cannot create overlapping visible term',()=>{assert.throws(()=>r(11,1,[old,renewed],[]))});
test('day 56 boundary renewal canceled before next season retains original expiry',()=>{const t=term(2,56,1,112),e:LineageEvent={...renewal,tick:55},c:LineageEvent={...cancel,tick:55};assert.deepEqual(ids(r(56,1,[old,t],[e,c])),[2,null,1]);assert.deepEqual(ids(r(56,2,[old,t],[e,c])),[null,null,null])});
test('reads never mutate the original term or event facts',()=>{const terms=JSON.stringify([old,renewed]),events=JSON.stringify([renewal,cancel]);r(11,2);assert.equal(JSON.stringify([old,renewed]),terms);assert.equal(JSON.stringify([renewal,cancel]),events)});

test('one certified boundary closes current and future terms atomically',()=>{
 const current=term(1,0,0,112),future=term(2,112,1,168);
 const retirement:LineageEvent={kind:'close',termId:1,reason:'retirement',tick:56,order:2};
 const futureRetirement:LineageEvent={kind:'close',termId:2,reason:'future_retirement',tick:56,order:2};
 const terms=[current,future],events=[retirement,futureRetirement];
 assert.deepEqual(ids(r(56,1,terms,events)),[1,2,1]);
 assert.deepEqual(ids(r(56,2,terms,events)),[null,null,null]);
 assert.deepEqual(r(56,2,terms,events),r(56,2,terms,[futureRetirement,retirement]));
});
test('same-order group rejects duplicate term, mixed tick and ordinary event',()=>{
 const terms=[term(1,0,0,112),term(2,112,1,168)];
 const e:LineageEvent={kind:'close',termId:1,reason:'retirement',tick:56,order:2};
 const f:LineageEvent={kind:'close',termId:2,reason:'future_retirement',tick:56,order:2};
 for(const events of [[e,e],[e,{...f,tick:57}],[e,{...f,reason:'future_dissolution'}],[{...e,reason:'release'},f]] as LineageEvent[][])
  assert.throws(()=>r(56,2,terms,events),/invalid_ordered_renewal_lineage/);
 assert.throws(()=>r(11,1,[old,renewed],[renewal,{...cancel,order:1}]));
});

test('deep renewal chain with canceled child preserves one episode and immutable historical seals',()=>{
 const t1=term(1,0,0,56),t2=term(2,11,1,112),t3=term(3,12,2,168),t4=term(4,12,4,168),t5=term(5,56,5,224);
 const events:LineageEvent[]=[{kind:'renewal',oldId:1,newId:2,tick:10,order:1},{kind:'renewal',oldId:2,newId:3,tick:11,order:2},{kind:'cancel_renewal',oldId:2,newId:3,renewalOrder:2,tick:11,order:3},{kind:'renewal',oldId:2,newId:4,tick:11,order:4},{kind:'renewal',oldId:4,newId:5,tick:55,order:5}];
 const terms=[t1,t2,t3,t4,t5],original=JSON.stringify([terms,events]);
 assert.deepEqual(ids(r(10,1,terms,events,1)),[1,2,1]);assert.deepEqual(ids(r(11,2,terms,events,2)),[2,3,1]);
 assert.deepEqual(ids(r(11,3,terms,events,3)),[2,null,1]);assert.equal(r(11,3,terms,events,3).current?.end.tick,112);
 assert.deepEqual(ids(r(12,4,terms,events)),[4,null,1]);assert.deepEqual(ids(r(56,5,terms,events)),[5,null,1]);
 const close:LineageEvent={kind:'close',termId:5,reason:'release',tick:57,order:6};
 assert.deepEqual(ids(r(57,6,terms,[...events,close],6)),[null,null,null]);
 const transfer:LineageEvent={kind:'close',termId:5,reason:'transfer',tick:57,order:6},newTerm=term(6,57,6,168,'IT-2',6);
 assert.deepEqual(ids(r(57,6,[...terms,newTerm],[...events,transfer],6)),[6,null,6]);
 assert.deepEqual(ids(r(11,4,terms,[...events,close],4)),[2,4,1]);assert.equal(JSON.stringify([terms,events]),original);
 assert.throws(()=>r(56,5,terms,[...events.slice(0,4),{...events[4],oldId:1}] as LineageEvent[]));
 assert.throws(()=>r(56,5,terms,[...events.slice(0,4),{...events[4],oldId:3}] as LineageEvent[]));
});
