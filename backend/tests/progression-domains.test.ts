import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrivateDraw,type DrawRequest} from '../src/domain/progression/attribute-xp.ts';
import {progressionPreimage,type ProgressionDomain} from '../src/domain/progression/progression-domains.ts';
import {progressionDomainDigest} from '../src/domain/progression/private-progression-context.ts';

// Frozen, explicit preimages: these are compatibility assertions, not defaults.
const oracles:readonly (readonly [ProgressionDomain,string,string])[]=[
 ['draw','fa-progression-draw-v1','fc-progression-draw-v2'],
 ['ruleset','fa-progression-ruleset-v1','fc-progression-ruleset-v2'],
 ['keyCheck','fa-progression-key-check-v1','fc-progression-key-check-v2'],
 ['baseline','fa-progression-baseline-v1','fc-progression-baseline-v2'],
 ['naturalRules','fa-natural-rules-v1','fc-natural-rules-v2'],
 ['admission','fa-daily-admission-v1','fc-daily-admission-v2'],
 ['trainingPlayer','fa-training-player-v1','fc-training-player-v2'],
 ['manifest','fa-daily-manifest-v1','fc-daily-manifest-v2'],
 ['manifestUnit','fa-daily-manifest-unit-v1','fc-daily-manifest-unit-v2'],
 ['reconcilePage','fa-daily-reconcile-page-v1','fc-daily-reconcile-page-v2'],
 ['reconcileUnit','fa-daily-reconcile-unit-v1','fc-daily-reconcile-unit-v2'],
 ['reconcile','fa-daily-reconcile-v1','fc-daily-reconcile-v2'],
 ['reconcileRange','fa-daily-reconcile-range-v1','fc-daily-reconcile-range-v2'],
 ['destinationCandidate','fa-destination-candidate-v2','fc-destination-candidate-v3'],
 ['state','fa-progression-state-v1','fc-progression-state-v2'],
 ['history','fa-daily-history-v1','fc-daily-history-v2'],
 ['projectedDerived','fa-daily-projected-derived-v1','fc-daily-projected-derived-v2'],
 ['staleDerived','fa-daily-stale-derived-v1','fc-daily-stale-derived-v2'],
 ['isolatedJointEvent','fa-isolated-joint-event-v1','fc-isolated-joint-event-v2'],
 ['isolatedNaturalEvent','fa-isolated-natural-event-v1','fc-isolated-natural-event-v2'],
 ['trainingRoster','fa-training-roster-v1','fc-training-roster-v2'],
 ['destinationTrainingCandidate','fa-destination-training-candidate-v1','fc-destination-training-candidate-v2'],
 ['trainingFreeze','fa-training-freeze-v1','fc-training-freeze-v2'],
 ['jointDailyRules','fa-joint-daily-rules-v1','fc-joint-daily-rules-v2'],
];
test('LEG-02 keeps all 24 V1 preimages and separates V2 domains',async()=>{
 const parts=['fixed',17,[1,2],null];
 for(const [name,v1,v2] of oracles){
  assert.deepEqual(progressionPreimage(name,1,parts),[v1,...parts]);
  assert.deepEqual(progressionPreimage(name,2,parts),[v2,...parts]);
  const digest=async(tag:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([tag,...parts])))),b=>b.toString(16).padStart(2,'0')).join('');
  assert.equal(await progressionDomainDigest(name,1,parts),await digest(v1));
  assert.equal(await progressionDomainDigest(name,2,parts),await digest(v2));
 }
 assert.throws(()=>progressionPreimage('draw',3 as 1,parts));
});
test('LEG-02 HMAC draw uses the exact pinned preimage without key rotation',async()=>{
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(19),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const req:DrawRequest={identity:{originGeneration:'00000000-0000-4000-8000-000000000001',playerId:42},rulesetVersion:'oracle-v1',attribute:'pace',kind:'threshold',sequence:3,attempt:0,lane:1};
 const oracle=async(tag:string)=>new DataView(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(JSON.stringify([tag,req.identity.originGeneration,req.identity.playerId,req.rulesetVersion,req.attribute,req.kind,req.sequence,req.attempt,req.lane])))).getUint32(0,false);
 assert.equal(await createPrivateDraw(key)(req),await oracle('fa-progression-draw-v1'));
 assert.equal(await createPrivateDraw(key,2)(req),await oracle('fc-progression-draw-v2'));
 await assert.rejects(createPrivateDraw(key,3 as 1)(req));
});
