import test from 'node:test';
import assert from 'node:assert/strict';
import type {WorldV1} from '../src/types.ts';
import {nextDailyBoundary,dailyDependencyOrder,beginDailyManifest,appendDailyManifestPage,completeDailyManifest,classifyDailyUnit,reconcileDailyManifestPage,proposeDailyCompletion,type FrozenDailyUnit,type ObservedUnit} from '../src/domain/progression/daily-event-policy.ts';
const world:WorldV1={schemaVersion:1,generation:'00000000-0000-4000-8000-000000000001',revision:7,seasonNumber:1,day:7,phase:'active'};
const h=(n:number)=>n.toString(16).padStart(64,'0');
const unit=(id:number,training=false):FrozenDailyUnit=>({playerId:id,requestHash:h(id+100),beforeHash:h(id+200),afterHash:h(id+300),historyHash:h(id+400),derivedHash:h(id+500),changeCount:2,trainingFreezeHash:training?h(900):null});
const event=nextDailyBoundary(world);
const done=(u:FrozenDailyUnit):ObservedUnit=>({playerId:u.playerId,stateHash:u.afterHash,historyHash:u.historyHash,derivedHash:u.derivedHash,receipt:{eventId:event.eventId,playerId:u.playerId,requestHash:u.requestHash,beforeHash:u.beforeHash,afterHash:u.afterHash,changeCount:u.changeCount,committedAtMs:1800000000000,trainingFreezeHash:u.trainingFreezeHash}});
test('destination boundary matches next-match clock; no day zero or transition XP',()=>{
 const first=nextDailyBoundary({...world,day:0,phase:'preparing'});
 assert.equal(first.target.day,1);assert.equal(first.training,false);
 assert.equal(event.target.day,8);assert.equal(event.training,true);
 assert.equal(nextDailyBoundary({...world,day:55}).target.day,56);
 assert.throws(()=>nextDailyBoundary({...world,day:56}));
 assert.throws(()=>nextDailyBoundary({...world,day:56,phase:'closed'}));
 assert.throws(()=>nextDailyBoundary({...world,seasonNumber:0,day:0,phase:'unstarted'}));
 assert.throws(()=>nextDailyBoundary({...world,revision:Number.MAX_SAFE_INTEGER}));
 const days=Array.from({length:56},(_,i)=>nextDailyBoundary({...world,day:i,phase:i===0?'preparing':'active'}));
 assert.equal(new Set(days.map(d=>d.eventId)).size,56);assert.equal(days.filter(d=>d.training).length,45);
});
test('daily barrier precedes fixture consumers; awards and paydays preserve order',()=>{
 for(let day=1;day<=56;day++){
  const order=dailyDependencyOrder(day);
  assert.ok(order.indexOf('daily-barrier')<order.indexOf('fixture-consumers'));
  assert.equal(order.includes('awards'),day===55);
  assert.equal(order.includes('rewards'),day===28||day===56);
  if(order.includes('rewards'))assert.ok(order.indexOf('rewards')<order.indexOf('payroll'));
  if(day===56)assert.ok(order.indexOf('payroll')<order.indexOf('archive')&&order.indexOf('archive')<order.indexOf('close'));
 }
 assert.throws(()=>dailyDependencyOrder(0));
});
test('streaming manifest root is stable across page sizes and bound to source and expected membership',async()=>{
 const p=await beginDailyManifest(event,h(1),3),rows=[unit(3),unit(8,true),unit(9)];
 const a=await appendDailyManifestPage(p,0,rows);
 const b=await appendDailyManifestPage(await appendDailyManifestPage(p,0,rows.slice(0,1)),3,rows.slice(1));
 assert.equal(completeDailyManifest(a).root,completeDailyManifest(b).root);
 assert.notEqual(a.root,(await appendDailyManifestPage(p,0,[rows[0],{...rows[1],requestHash:h(99)},rows[2]])).root);
 assert.notEqual(p.root,(await beginDailyManifest(nextDailyBoundary({...world,revision:8}),h(1),3)).root);
});
test('manifest rejects repeated, unordered, oversized and missing pages',async()=>{
 const p=await beginDailyManifest(event,h(1),2);
 assert.throws(()=>completeDailyManifest(p));
 await assert.rejects(appendDailyManifestPage(p,0,[unit(2),unit(2)]));
 await assert.rejects(appendDailyManifestPage(p,0,[unit(2),unit(1)]));
 await assert.rejects(appendDailyManifestPage(p,1,[unit(2)]));
 await assert.rejects(appendDailyManifestPage(p,0,[unit(1),unit(2),unit(3)]));
 const page=await appendDailyManifestPage(p,0,[unit(1)]);
 assert.throws(()=>completeDailyManifest(page));
});
test('receipt-first recovery distinguishes missing units, derived repair and already committed units',()=>{
 const u=unit(4,true),o=done(u);
 assert.equal(classifyDailyUnit(event.eventId,u,o),'complete');
 assert.equal(classifyDailyUnit(event.eventId,u,{...o,derivedHash:h(888)}),'reconcile');
 assert.equal(classifyDailyUnit(event.eventId,u,{...o,stateHash:u.beforeHash,receipt:null}),'missing');
 assert.throws(()=>classifyDailyUnit(event.eventId,u,{...o,receipt:null}));
 assert.throws(()=>classifyDailyUnit(event.eventId,u,{...o,stateHash:h(777)}));
 assert.throws(()=>classifyDailyUnit(event.eventId,u,{...o,historyHash:h(777)}));
 for(const patch of [{requestHash:h(0)},{beforeHash:h(0)},{afterHash:h(0)},{committedAtMs:0},{trainingFreezeHash:null},{eventId:'other'},{changeCount:0}]){
  assert.throws(()=>classifyDailyUnit(event.eventId,u,{...o,receipt:{...o.receipt!,...patch}}));
 }
});
test('completion requires exact bounded coverage and no pending grants or repairs',async()=>{
 const units=[unit(1),unit(3,true),unit(6)],m=await appendDailyManifestPage(await beginDailyManifest(event,h(1),3),0,units);
 const a=await reconcileDailyManifestPage(event.eventId,0,units.slice(0,1),[done(units[0])]);
 const b=await reconcileDailyManifestPage(event.eventId,1,units.slice(1),units.slice(1).map(done));
 const proof=await proposeDailyCompletion(m,[a,b]);
 assert.equal(proof.count,3);assert.equal(proof.manifestRoot,m.root);
 await assert.rejects(proposeDailyCompletion(m,[a]));
 await assert.rejects(proposeDailyCompletion(m,[b,a]));
 await assert.rejects(reconcileDailyManifestPage(event.eventId,0,units,units.slice(1).map(done)));
 await assert.rejects(reconcileDailyManifestPage(event.eventId,0,units,[done(units[1]),done(units[0]),done(units[2])]));
 const needs=await reconcileDailyManifestPage(event.eventId,1,units.slice(1),[done(units[1]),{...done(units[2]),derivedHash:h(1)}]);
 assert.deepEqual(needs.reconcile,[6]);await assert.rejects(proposeDailyCompletion(m,[a,needs]));
 const empty=await beginDailyManifest(event,h(1),0);assert.equal((await proposeDailyCompletion(empty,[])).count,0);
});

test('LEG-02 domain pin separates roots and rejects mixed reconciliation proofs',async()=>{
 const rows=[unit(1),unit(2,true)];
 const v1=await beginDailyManifest(event,h(1),2,1),v2=await beginDailyManifest(event,h(1),2,2);
 const oracle=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['fa-daily-manifest-v1',event.eventId,world.revision,h(1),2])));
 assert.equal(v1.root,Array.from(new Uint8Array(oracle),b=>b.toString(16).padStart(2,'0')).join(''));
 assert.equal(v1.root,(await beginDailyManifest(event,h(1),2)).root);
 assert.notEqual(v1.root,v2.root);
 const m=await appendDailyManifestPage(v2,0,rows);
 const a=await reconcileDailyManifestPage(event.eventId,0,rows,rows.map(done),1);
 const b=await reconcileDailyManifestPage(event.eventId,0,rows,rows.map(done),2);
 assert.notEqual(a.receiptRoot,b.receiptRoot);
 await assert.rejects(proposeDailyCompletion(m,[a]));
 assert.equal((await proposeDailyCompletion(m,[b])).count,2);
 await assert.rejects(beginDailyManifest(event,h(1),2,3 as 1));
});
