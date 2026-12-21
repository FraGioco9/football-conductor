import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stepCanonicalTick} from '../src/canonical-tick.mjs';

function spy(){
 const calls=[],prior={tick:8,ball:{position:{x:1,y:2,z:0.11},velocity:{x:3,y:4,z:0}}};
 const frame={tick:9,players:[]},reconciled={...frame,ack:true},physics={tick:9,ball:prior.ball},body={tick:9};
 const mover={
  step(...args){calls.push(['move',...args]);return frame;},
  reconcileSmallSidedNativeBodyResponse(source){calls.push(['reconcile',source]);},
  snapshot(){calls.push(['snapshot']);return reconciled;}
 };
 const engine={
  step(...args){calls.push(['physics',...args]);return physics;},
  smallSidedBodyGuardSnapshot(){calls.push(['body']);return body;},
  acknowledgeSmallSidedBodyFeedback(value){calls.push(['ack',value]);}
 };
 return {calls,prior,frame,reconciled,physics,body,mover,engine};
}
test('SE-03B named tick context preserves every original positional input and solver/feedback order',()=>{
 const s=spy(),keys=[
  'priorRealPass','priorRealTap','realBallVelocity','priorKeeperRebound',
  'keeperCloseDown','directedDribble','duelTransition','interceptionState','blockState',
  'collectiveControl','restartPlacement','attackPolarity','priorNativeAction',
  'carryMovementIntent','priorSoleBrakeObservation','priorGroundLeadDelivery','runningDestinationIntent'
 ];
 const context=Object.fromEntries(keys.map((key,i)=>[key,{i}]));
 const result=stepCanonicalTick(s.engine,s.mover,s.prior,{context,reconcileBody:true});
 assert.deepEqual(s.calls,[
  ['move',s.prior.ball.position,...keys.map(k=>context[k])],
  ['physics',s.frame,context.restartPlacement],['body'],['reconcile',s.body],
  ['snapshot'],['ack',s.reconciled]
 ]);
 assert.equal(result.physics,s.physics);assert.equal(result.frame,s.reconciled);
 assert.ok(Object.isFrozen(result));
});
test('SE-03B ball-free, guarded live and unguarded live tick preserve original call arity and exactly one step',()=>{
 for(const [physicalFrame,reconcileBody] of [[false,false],[true,false],[true,true]]){
  const s=spy();
  const result=stepCanonicalTick(s.engine,s.mover,s.prior,{physicalFrame,reconcileBody});
  assert.deepEqual(s.calls[0],['move',s.prior.ball.position,null,null,null,null,false,false,null,null,null,null,null,1,null,null,null,null]);
  assert.deepEqual(s.calls[1],physicalFrame?['physics',s.frame]:['physics']);
  assert.equal(s.calls.filter(c=>c[0]==='physics').length,1);
  assert.equal(s.calls.filter(c=>c[0]==='ack').length,reconcileBody?1:0);
  assert.equal(result.frame,reconcileBody?s.reconciled:s.frame);
 }
});
test('SE-03B invalid contexts fail closed and mismatched native ticks are not accepted',()=>{
 for(const options of [{context:{labId:'ground'}},{context:{groundControlMode:'motion'}},
  {physicalFrame:false,reconcileBody:true},{physicalFrame:false,context:{restartPlacement:{}}}]){
  const s=spy();
  assert.throws(()=>stepCanonicalTick(s.engine,s.mover,s.prior,options),TypeError);
  assert.deepEqual(s.calls,[]);
 }
 const s=spy();s.physics.tick=10;
 assert.throws(()=>stepCanonicalTick(s.engine,s.mover,s.prior),/consecutive physical 60Hz ticks/);
 assert.equal(s.calls.filter(c=>c[0]==='physics').length,1);
});
test('SE-03B modern action, full-field live/restart and ball-free movement use the same tick owner',()=>{
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 const action=read('action-labs.mjs'),movement=read('movement-labs.mjs'),tick=read('canonical-tick.mjs');
 const full=read('full-field-session.mjs'),runtime=read('canonical-runtime.mjs');
 assert.equal([...action.matchAll(/runtime\.step\(prior,/g)].length,1);
 assert.equal([...full.matchAll(/runtime\.step\(prior,/g)].length,2);
 assert.match(runtime,/return stepCanonicalTick\(engine,mover,prior,options\)/);
 assert.doesNotMatch(full,/\b(?:engine|mover)\.step\(/);
 assert.doesNotMatch(action,/\b(?:engine|mover)\.step\(/);
 const ballFree=movement.slice(movement.indexOf('function createBallFreeMovementLab'));
 assert.match(ballFree,/runtime\.step\(prior,\{physicalFrame:false,context:\{runningDestinationIntent:request\}\}\)/);
 assert.doesNotMatch(ballFree,/\b(?:engine|mover)\.step\(/);
 assert.doesNotMatch(tick,/\.applyImpulse\(|\.setTranslation\(|\.setLinvel\(|new .*World/);
});
