import test from 'node:test';
import assert from 'node:assert/strict';
import {bindTrainingSnapshot,trainingSnapshotScopeInput,pinnedTrainingRevision,type TrainingSnapshotRow} from '../src/ordered-training-snapshot-scope.ts';
const generation='00000000-0000-4000-8000-000000000001';
const b={generation,season:1,day:8,sourceRevision:7};
const row:TrainingSnapshotRow={event_id:JSON.stringify(['progression-daily-v1',generation,1,8]),generation,destination_tick:7,source_revision:7,operation_watermark:13,training_revisions_json:'{"ENG-2":0,"IT-1":4}',policy_version:'daily-training-snapshot-v2'};
const h='a'.repeat(64);
const digest=async (v:unknown)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))).toString('hex');
test('canonical persisted snapshot binds all scope bytes',async()=>{
 const p=bindTrainingSnapshot(b,row);assert.deepEqual(p.revisions,[['ENG-2',0],['IT-1',4]]);assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.revisions)&&Object.isFrozen(p.revisions[0]));
 const input=trainingSnapshotScopeInput(h,b,row);assert.deepEqual(input,['fa-daily-admission-v2',h,row.event_id,generation,7,7,13,row.policy_version,p.revisions]);
 assert.equal(await digest(input),await digest(trainingSnapshotScopeInput(h,b,{...row})));assert.notEqual(await digest(input),await digest(['fa-daily-admission-v1',h]));
});
test('each later operation/config revision changes a fresh scope but not the saved scope',async()=>{
 const original=await digest(trainingSnapshotScopeInput(h,b,row));
 for(const change of [{operation_watermark:14},{training_revisions_json:'{"ENG-2":1,"IT-1":4}'},{training_revisions_json:'{"ENG-2":0,"IT-1":4,"PT-1":0}'}])assert.notEqual(original,await digest(trainingSnapshotScopeInput(h,b,{...row,...change})));
 assert.equal(original,await digest(trainingSnapshotScopeInput(h,b,row)));assert.notEqual(original,await digest(trainingSnapshotScopeInput('b'.repeat(64),b,row)));
});
test('missing config at cutoff means absent, not current revision',()=>{
 assert.equal(pinnedTrainingRevision(b,row,'ENG-2'),0);assert.equal(pinnedTrainingRevision(b,row,'IT-1'),4);assert.equal(pinnedTrainingRevision(b,row,'PT-1'),null);assert.throws(()=>pinnedTrainingRevision(b,row,'IT-41'));
 assert.equal(pinnedTrainingRevision(b,{...row,training_revisions_json:'{}'},'IT-1'),null);
});
test('reject mismatched event identity, epoch generation, coordinates, revision, version and order',()=>{
 for(const patch of [{event_id:'wrong'},{generation:'wrong'},{destination_tick:8},{source_revision:8},{operation_watermark:-1},{operation_watermark:1.5},{operation_watermark:Number.MAX_SAFE_INTEGER+1},{policy_version:'legacy'}])assert.throws(()=>bindTrainingSnapshot(b,{...row,...patch}),/invalid_daily_training_snapshot/);
 for(const patch of [{day:0},{day:57},{season:0},{season:Number.MAX_SAFE_INTEGER},{sourceRevision:Number.MAX_SAFE_INTEGER}])assert.throws(()=>bindTrainingSnapshot({...b,...patch},row));
 assert.throws(()=>trainingSnapshotScopeInput('bad',b,row));
});
test('reject duplicate keys, unsorted/noncanonical JSON, unknown clubs and invalid revisions',()=>{
 for(const bad of ['{"IT-1":1,"IT-1":2}','{"IT-1":4,"ENG-2":0}','{ "IT-1":4}','{"IT-1":4.0}','{"IT-1":1e2}','{"IT-1":-0}','{"IT-41":0}','{"IT-01":0}','{"IT-1":-1}','{"IT-1":1.5}','{"IT-1":"4"}','{"IT-1":9007199254740992}','{"__proto__":1}','[]','null','invalid'])assert.throws(()=>bindTrainingSnapshot(b,{...row,training_revisions_json:bad}),/invalid_daily_training_snapshot/);
});
test('destination coordinates cover all 56 sporting days, including D1 and D56',()=>{
 for(let season=1;season<=10;season++)for(let day=1;day<=56;day++){
  const boundary={...b,season,day},r={...row,event_id:JSON.stringify(['progression-daily-v1',generation,season,day]),destination_tick:(season-1)*56+day-1};assert.equal(bindTrainingSnapshot(boundary,r).destinationTick,r.destination_tick);
 }
});
test('canonical map for all 320 clubs is bounded and retains revisions',()=>{
 const entries=['IT','ENG','ES','DE','FR','PT','NL','BR'].flatMap(c=>Array.from({length:40},(_,i)=>[`${c}-${i+1}`,i] as const)).sort(([a],[b])=>a<b?-1:a>b?1:0);
 const r={...row,training_revisions_json:JSON.stringify(Object.fromEntries(entries))};assert.equal(bindTrainingSnapshot(b,r).revisions.length,320);assert.equal(pinnedTrainingRevision(b,r,'BR-40'),39);
});
