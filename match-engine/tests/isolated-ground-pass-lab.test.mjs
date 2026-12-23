import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier} from '../src/core.mjs';
import {createControlledActionLab,createNativeFullFieldSession} from '../src/action-labs.mjs';
import {INITIAL_PLAYERS} from '../src/player-movement.mjs';
import {FOOT_CONTACT_FORWARD_OFFSET_M,FOOT_CONTACT_HALF_LENGTH_M,FOOT_CONTACT_HALF_WIDTH_M,FOOT_CONTACT_HALF_HEIGHT_M,FOOT_CONTACT_ROUNDING_M} from '../src/player-foot-contact.mjs';
import {smallSidedSetup} from '../src/small-sided-lab-scenarios.mjs';
import {createNativeBallControlObserver} from '../src/isolated-dribble-touches.mjs';
import {nativeGroundReceivingShoeWithdrawal} from '../src/rapier-foot-contact-bridge.mjs';
import {footProxyTransform} from '../src/player-foot-contact.mjs';
import {CURRENT_LAB_DYNAMICS_VERSION,inspectGroundReceivingOrientation,calculateGroundReceivingQuality,calculateOrientedReceivingCushion,calculateNativeDeliveryFirstTouch,M25_CROSS_CUSHION_MAX_IMPULSE_NS} from '../src/physical-receiving-cushion-m25.mjs';

test('Ground reception orientation uses actual facing, mirrored geometry and rejects rear contact',()=>{
 for(const sign of [1,-1]){
  const p={x:0,y:0,facingRad:sign===1?0:Math.PI};
  assert.equal(inspectGroundReceivingOrientation(p,{x:sign,y:0}).allowed,true);
  assert.equal(inspectGroundReceivingOrientation(p,{x:0,y:sign}).allowed,true);
  assert.equal(inspectGroundReceivingOrientation(p,{x:-sign,y:0}).allowed,false);
  assert.equal(inspectGroundReceivingOrientation(p,{x:-sign,y:0.1}).allowed,false);
  assert.equal(inspectGroundReceivingOrientation({...p,facingRad:p.facingRad+Math.PI},{x:-sign,y:0}).allowed,true);
 }
 assert.equal(inspectGroundReceivingOrientation({x:0,y:0},{x:1,y:0}),null);
 assert.equal(inspectGroundReceivingOrientation({x:0,y:0,facingRad:0},{x:0,y:0}),null);
});

test('F1-B15 ground receiving quality is continuous, mirrored and relative-speed limited',()=>{
 const receiver={x:0,y:0,facingRad:0};
 const q=(degrees,speed)=>calculateGroundReceivingQuality({receiver,
  ball:{x:Math.cos(degrees*Math.PI/180),y:Math.sin(degrees*Math.PI/180)},relativeSpeedMps:speed});
 assert.equal(q(0,4).quality,1);
 assert.equal(q(45,4).quality,1);
 assert.ok(q(60,4).quality>q(90,4).quality);
 assert.ok(q(90,4).quality>q(119,4).quality);
 assert.ok(q(119,4).quality>0);
 assert.equal(q(121,4).quality,0);
 assert.equal(q(180,4).quality,0);
 assert.ok(Math.abs(q(44.999,4).quality-q(45.001,4).quality)<1e-6);
 assert.ok(q(119.999,4).quality<1e-6);
 assert.ok(q(0,8).quality>q(0,14).quality);
 assert.equal(q(0,18).quality,0.55);
 const mirrored=calculateGroundReceivingQuality({receiver:{x:0,y:0,facingRad:Math.PI},
  ball:{x:-0.5,y:Math.sqrt(3)/2},relativeSpeedMps:8});
 assert.ok(Math.abs(mirrored.quality-q(60,8).quality)<1e-10);
 assert.equal(q(0,-1),null);
});
test('F1-B15 shared oriented cushion respects intent, motion, separation and impulse bounds',()=>{
 for(const sign of [1,-1]){
  const args={ballVelocity:{x:-sign*4,y:0,z:0},playerVelocity:{x:0,y:0.7},
   ballCentreZ:0.11,ballRadiusM:0.11,realBallPlayerGapM:0.35,ballMassKg:0.43,
   ballPosition:{x:sign*0.35,y:0},receiverPosition:{x:0,y:0,facingRad:sign===1?0:Math.PI},
   shoePosition:{x:sign*0.19,y:0},attackingSide:sign===1?'home':'away',deliveryKind:'pass'};
  const intent={direction:{x:sign,y:1},relativeSpeedMps:0.7};
  const baseline=calculateOrientedReceivingCushion(args);
  const c=calculateOrientedReceivingCushion({...args,groundControlIntent:intent});
  assert.ok(baseline&&c);
  assert.equal(baseline.groundReceivingQuality,undefined);
  assert.equal(c.groundReceivingQuality.quality,1);
  assert.ok(c.controlDirection.y>0&&sign*c.controlDirection.x>0);
  assert.ok(c.bodyProjection>=0.15&&c.shoeProjection>=0.15);
  assert.ok(c.targetVelocity.y>args.playerVelocity.y);
  assert.ok(Math.hypot(c.impulseNs.x,c.impulseNs.y,c.impulseNs.z)<=M25_CROSS_CUSHION_MAX_IMPULSE_NS);
  assert.equal(c.officialPossession,false);
  assert.ok(Math.abs(c.projectedPostImpulseVelocity.y-c.targetVelocity.y)<1e-10);
  const stop=calculateOrientedReceivingCushion({...args,groundControlIntent:{direction:null,relativeSpeedMps:0}});
  assert.equal(stop.targetVelocity.y,args.playerVelocity.y);
  const rear=calculateOrientedReceivingCushion({...args,receiverPosition:{...args.receiverPosition,
   facingRad:args.receiverPosition.facingRad+Math.PI},groundControlIntent:intent});
  assert.equal(rear,null);
  assert.equal(calculateOrientedReceivingCushion({...args,groundControlIntent:{direction:{x:-sign,y:0},relativeSpeedMps:0.7}}),null);
  const fast=calculateOrientedReceivingCushion({...args,ballVelocity:{x:-sign*14,y:0,z:0},groundControlIntent:intent});
  assert.ok(fast&&fast.groundReceivingQuality.quality<c.groundReceivingQuality.quality);
  assert.ok(Math.abs(fast.projectedPostImpulseVelocity.x-fast.targetVelocity.x)>0.1);
  assert.throws(()=>calculateOrientedReceivingCushion({...args,groundControlIntent:{direction:{x:0,y:0},relativeSpeedMps:0.7}}),TypeError);
  assert.throws(()=>calculateOrientedReceivingCushion({...args,deliveryKind:'cross',groundControlIntent:intent}),TypeError);
 }
});

test('F1-B16 graded native reception enters ordinary control lifecycle only with matched delivery and reachable live ball',()=>{
 const passer={id:'home-10',team:'home',x:0,y:0,vx:0,vy:0};
 const receiver={id:'home-9',team:'home',x:5,y:0,vx:1,vy:0};
 const players=[passer,receiver],ids=players.map(p=>p.id);
 const run=({receiptPatch={},velocity={x:1.5,y:0,z:0},competing=false,expired=false}={})=>{
  const observer=createNativeBallControlObserver(ids,ids);
  observer.observe({tick:1,players,ball:{position:{x:.4,y:0,z:.11},velocity:{x:4,y:0,z:0}},
   starts:[passer.id],active:[passer.id],action:{tick:1,playerId:passer.id,team:'home',action:'pass',
    recipientId:receiver.id,appliedByRapier:true,actualPhysicsImpulseApplied:true}});
  const receipt={tick:expired?1:2,actorId:receiver.id,team:'home',originalPassTick:1,originalPassActorId:passer.id,
   nativeExclusiveShoeStart:true,originalRapierBallBody:true,actualPhysicsImpulseApplied:true,
   officialPossession:false,deliveryKind:'pass',groundControlMode:'motion',groundReceivingQuality:{quality:.9},
   realPostBallVelocity:velocity,...receiptPatch};
  const sample=observer.observe({tick:2,players,ball:{position:{x:5.35,y:0,z:.11},velocity},
   starts:[receiver.id],active:[receiver.id],bodyActive:competing?[passer.id]:[],action:null,reception:receipt});
  const lost=observer.observe({tick:3,players,ball:{position:{x:8,y:0,z:.11},velocity},
   starts:[],active:[],action:null,reception:receipt});
  return {sample,lost};
 };
 const {sample,lost}=run();
 assert.equal(sample.kind,'controlled');
 assert.equal(sample.playerId,receiver.id);
 assert.equal(sample.sourceTick,2);
 assert.equal(sample.officialPossession,false);
 assert.equal(lost.kind,'loose');
 for(const options of [{receiptPatch:{originalPassTick:0}},{receiptPatch:{originalPassActorId:'other'}},
  {receiptPatch:{nativeExclusiveShoeStart:false}},{receiptPatch:{actualPhysicsImpulseApplied:false}},
  {receiptPatch:{groundReceivingQuality:{quality:0}}},{receiptPatch:{realPostBallVelocity:{x:0,y:0,z:0}}},
  {velocity:{x:4,y:0,z:0}},{competing:true},{expired:true}])
  assert.equal(run(options).sample.kind,'loose',JSON.stringify(options));
});
test('F1-B16 opt-in moving ground pass applies graded shared cushion on real shoe START',{timeout:90000},async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away']){
  const lab=createControlledActionLab(R,'pass-pair',{shotSide:side,variantIndex:0,movingGroundReceiver:true,groundControlMode:'motion'});
  try{
   let pass=null,receipt=null;
   for(let i=1;i<=180;i++){
    const f=lab.step();
    if(f.action?.action==='pass'&&f.action.actualPhysicsImpulseApplied)pass=f.action;
    if(f.latestOrientedReception?.tick===i){receipt=f.latestOrientedReception;break;}
   }
   assert.ok(pass&&receipt,side);
   assert.equal(receipt.actorId,side+'-9');
   assert.equal(receipt.originalPassTick,pass.tick);
   assert.equal(receipt.nativeExclusiveShoeStart,true);
   assert.equal(receipt.originalRapierBallBody,true);
   assert.equal(receipt.actualPhysicsImpulseApplied,true);
   assert.equal(receipt.officialPossession,false);
   assert.equal(receipt.groundControlMode,'motion');
   assert.ok(receipt.groundReceivingQuality.quality>0&&receipt.groundReceivingQuality.quality<=1);
   // Observe the canonical occurrence, not a synthetic event.
   const actions=lab.canonicalActionJournalLatest().filter(r=>r.kind==='action');
   assert.equal(actions.filter(r=>r.type==='RECEPTION'&&r.actorId===receipt.actorId&&r.occurrenceTick===receipt.tick).length,1);
   assert.equal(actions.filter(r=>r.type==='CARRY'&&r.occurrenceTick===receipt.tick).length,0);
  }finally{lab.dispose();}
 }
});
test('PASS-01 two teammates, 6/12/20m, faster distance-calibrated native ground impulse and bounded first-touch reception',
 {timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 assert.throws(()=>createControlledActionLab(R,'pass-pair',{bodyGuardEnabled:true}),TypeError);
 for(const side of ['home','away'])for(const variantIndex of [0,1,2,9,10,11,27,28,29]){
  const lab=createControlledActionLab(R,'pass-pair',{shotSide:side,variantIndex});
  try{
   const setup=smallSidedSetup('pass-pair',side,INITIAL_PLAYERS,{variantIndex});
   const receiver=setup.staged.find(p=>p.id===side+'-9');
   assert.equal(lab.snapshot().genuinePhysicalPlayerCount,2);
   assert.deepEqual(lab.focus,[side+'-9',side+'-10']);
   const distance=Math.hypot(receiver.x-setup.ball.x,receiver.y-setup.ball.y);
   assert.ok(Math.abs(distance-[6,12,20][variantIndex%3])<1e-8);
   let count=0,frame=lab.snapshot();
   for(let tick=1;tick<=660;tick++){
    if(tick>600&&frame.passPairAudit.receiverTick===null)break;
    const previous=frame;
    frame=lab.step();
    assert.equal(frame.physicsTick,tick);
    assert.ok(frame.starts.every(id=>lab.focus.includes(id)));
    assert.equal(frame.officialMatchPossession,false);
    assert.equal(frame.officialMatchResult,null);
    const observed=frame.observedMovementPlayers.find(p=>p.id===receiver.id);
    assert.ok(Math.hypot(observed.x-receiver.x,observed.y-receiver.y)<1e-7);
    if(frame.action){
     count++;
     assert.equal(frame.action.action,'pass');
     assert.equal(frame.action.playerId,side+'-10');
     assert.equal(frame.action.passTarget.recipientId,side+'-9');
     assert.deepEqual(frame.starts,[side+'-10']);
     assert.equal(frame.action.actualPhysicsImpulseApplied,true);
     assert.equal(frame.action.impulseNs.z,0);
     const calibration=frame.action.isolatedGroundPassCalibration;
     assert.equal(calibration.source,'isolated-ground-pass-distance-candidate-v3');
     assert.ok(calibration.scale>=1.25&&calibration.scale<=3.30);
     assert.equal(calibration.officialMatchAction,false);
     assert.equal(frame.action.impulseNs.x,calibration.originalImpulseNs.x*calibration.scale);
     assert.equal(frame.action.impulseNs.y,calibration.originalImpulseNs.y*calibration.scale);
     assert.ok(Math.abs(Math.hypot(calibration.originalImpulseNs.x,calibration.originalImpulseNs.y)-2.4)<1e-8);
     assert.ok(Math.abs(calibration.scale-[1.85,2.45,3.25][variantIndex%3])<0.02);
    }
    assert.equal(frame.passPairAudit.officialPassCompleted,false);
    assert.equal(frame.passPairAudit.officialReception,false);
    const audit=frame.passPairAudit;
    if(audit.receiverTick===tick){
     const contact=audit.receivingContact;
     assert.equal(contact.receiverId,receiver.id);
     assert.equal(contact.priorSampleTick,tick-1);
     assert.equal(contact.contactTick,tick);
     assert.equal(contact.priorSampleSpeedMps,Math.hypot(
      previous.ball.velocity.x,previous.ball.velocity.y));
     assert.equal(contact.postContactSpeedMps,Math.hypot(
      frame.ball.velocity.x,frame.ball.velocity.y));
     const cushion=contact.cushion;
     if(cushion){
      assert.equal(contact.mode,'active-cushion');
      assert.equal(cushion.actorId,receiver.id);
      assert.equal(cushion.tick,tick);
      assert.equal(cushion.originalPassTick,audit.passTick);
      assert.equal(cushion.nativeExclusiveShoeStart,true);
      assert.equal(cushion.actualPhysicsImpulseApplied,true);
      assert.equal(cushion.officialPossession,false);
      assert.equal(cushion.noActiveOpponents,true);
      assert.equal(cushion.measuredNearestOpponentM,null);
      assert.equal(cushion.version,CURRENT_LAB_DYNAMICS_VERSION);
      assert.equal(cushion.deliveryKind,'pass');
      assert.ok(Math.hypot(...Object.values(cushion.impulseNs))<=6.5+1e-9);
      assert.ok(cushion.bodyProjection>=0.15&&cushion.shoeProjection>=0.15);
      assert.ok(cushion.targetSpeedMps>0&&cushion.targetSpeedMps<=1.25);
      assert.equal(contact.postSolverSpeedMps,Math.hypot(
       cushion.realPreBallVelocity.x,cushion.realPreBallVelocity.y));
      assert.ok(contact.postContactSpeedMps<=contact.postSolverSpeedMps+1e-5);
      assert.ok(cushion.realPostBallVelocity.x*cushion.controlDirection.x+
       cushion.realPostBallVelocity.y*cushion.controlDirection.y>0);
      assert.equal(contact.postContactSpeedMps,Math.hypot(
       cushion.realPostBallVelocity.x,cushion.realPostBallVelocity.y));
     }else{
      assert.equal(contact.mode,'passive-contact');
      assert.equal(contact.postSolverSpeedMps,contact.postContactSpeedMps);
     }
     assert.equal(contact.realRapierShoeStart,true);
     assert.equal(contact.officialReception,false);
     assert.ok(Object.isFrozen(contact));
    }
    if(audit.receiverFollowThrough?.completed){
     assert.equal(tick,audit.receiverTick+120);
     assert.equal(audit.receiverFollowThrough.samples,121);
     assert.equal(audit.receiverFollowThrough.atHalfSecond.tick,audit.receiverTick+30);
     assert.equal(audit.receiverFollowThrough.atOneSecond.tick,audit.receiverTick+60);
     assert.equal(audit.receiverFollowThrough.atTwoSeconds.tick,tick);
     assert.equal(audit.receiverFollowThrough.atTwoSeconds.speedMps,
      Math.hypot(frame.ball.velocity.x,frame.ball.velocity.y));
     assert.equal(audit.receiverFollowThrough.atTwoSeconds.gapM,
      Math.hypot(frame.ball.position.x-receiver.x,frame.ball.position.y-receiver.y));
     assert.equal(audit.receiverFollowThrough.officialReception,false);
     break;
    }
   }
   assert.equal(count,1,'one native pass '+side+' '+variantIndex);
   const audit=frame.passPairAudit;
   // Every existing mirrored 6/12/20m physical regression must agree
   // with the shared recorder, including passive versus executed control.
   const journal=lab.canonicalActionJournalSnapshot();
   const passes=journal.actions.filter(a=>a.type==='PASS'),receives=journal.actions.filter(a=>a.type==='RECEPTION');
   assert.equal(passes.length,1);assert.equal(passes[0].actorId,side+'-10');assert.equal(passes[0].targetId,receiver.id);assert.equal(passes[0].occurrenceTick,audit.passTick);
   if(audit.receivingContact?.cushion){
    assert.equal(receives.length,1);assert.equal(receives[0].actorId,receiver.id);assert.equal(receives[0].occurrenceTick,audit.receiverTick);
    assert.ok(journal.records.some(r=>r.kind==='outcome'&&r.actionId===passes[0].recordId&&r.outcome==='receiving-action-observed'&&r.relatedIds.includes(receives[0].recordId)&&r.officialPassCompleted===false));
   }else assert.equal(receives.length,0,'passive receiving contact must not count as executed RECEPTION');
   assert.equal(journal.actionCount,1+receives.length);assert.equal(journal.officialMatchAuthority,false);
   assert.ok(audit.launchSpeedMps>0);
   assert.ok(Number.isFinite(audit.closestTargetGapM));
   rows.push({side,variantIndex,distanceM:distance,...audit});
   if(audit.receiverTick!==null){
    assert.ok(audit.receiverTick>audit.passTick);
    assert.equal(frame.decisionEvidence.firstPossibleReception.playerId,receiver.id);
    assert.equal(frame.decisionEvidence.firstPossibleReception.realRapierShoeStart,true);
   }
  }finally{lab.dispose();}
 }
 process.stdout.write('ME_628_GROUND_PASS_PAIR '+JSON.stringify(rows)+'\n');
 // Report the complete matrix even if an experimental candidate misses.
 // Contact is not controlled reception; no official outcome is inferred.
 assert.equal(rows.length,18);
 for(const row of rows){
  assert.notEqual(row.receiverTick,null,
   'Missing authentic receiver START: '+JSON.stringify(row));
  assert.ok(row.flightTimeS>0&&row.flightTimeS<=10);
  assert.ok(row.receivingContact.priorSampleSpeedMps>0);
  assert.ok(Number.isFinite(row.receivingContact.postSolverSpeedMps));
  assert.equal(row.receiverFollowThrough.completed,true);
  // Provisional physical control envelope, not official possession.
  assert.ok(row.receiverFollowThrough.maxGapM<=2.0,JSON.stringify(row));
  assert.ok(row.receiverFollowThrough.atTwoSeconds.speedMps<=0.30,JSON.stringify(row));
  if(row.receivingContact.cushion){
   assert.ok(row.receiverFollowThrough.atOneSecond.directedTravelM>0.10,JSON.stringify(row));
   assert.ok(row.receiverFollowThrough.maxCrossTrackM<=0.40,JSON.stringify(row));
   assert.ok(row.receiverFollowThrough.minDirectedTravelM>=-0.10,JSON.stringify(row));
  }
  assert.ok(row.peakGroundClearanceM<0.10,JSON.stringify(row));
  // Owner visual QA: all three distances must be meaningfully faster,
  // including 6m. The existing control/ground envelope above is retained.
  const maxTime=row.distanceM<7?1.0:row.distanceM<13?1.6:2.3;
  assert.ok(row.flightTimeS<=maxTime,JSON.stringify(row));
  const minLaunch=row.distanceM<7?9:row.distanceM<13?12:16;
  assert.ok(row.launchSpeedMps>=minLaunch,JSON.stringify(row));
  if(row.receivingContact.postSolverSpeedMps>1.15)
   assert.equal(row.receivingContact.mode,'active-cushion',JSON.stringify(row));
 }
 assert.ok(rows.some(row=>row.receivingContact.mode==='active-cushion'),
  'Harder passes must exercise the authentic M25 first-touch path');
});


test('#1022 F1-P real isolated ground pass uses shared canonical execution journal',{timeout:30000},async()=>{
 const R=await initializeRapier(rapier),lab=createControlledActionLab(R,'pass-pair',{shotSide:'home',variantIndex:0});
 try{
  assert.equal(lab.canonicalActionJournalSnapshot().actionCount,0);
  let executions=0,receptions=0;
  for(let i=1;i<=240;i++){
   const frame=lab.step(),records=lab.canonicalActionJournalLatest(),actions=records.filter(r=>r.kind==='action');
   assert.ok(records.every(r=>r.recognitionTick===i&&r.occurrenceTick<=i));
   if(frame.action?.action==='pass'&&frame.action.actualPhysicsImpulseApplied===true){
    executions++;
    assert.equal(actions.filter(r=>r.type==='PASS'&&r.actorId===frame.action.playerId&&r.occurrenceTick===i).length,1);
   }
   if(frame.latestOrientedReception?.tick===i&&frame.latestOrientedReception.actualPhysicsImpulseApplied===true){
    receptions++;
    assert.equal(actions.filter(r=>r.type==='RECEPTION'&&r.actorId===frame.latestOrientedReception.actorId).length,1);
   }
  }
  const journal=lab.canonicalActionJournalSnapshot();
  assert.equal(executions,1);
  assert.equal(journal.actions.filter(r=>r.type==='PASS').length,executions);
  assert.equal(journal.actions.filter(r=>r.type==='RECEPTION').length,receptions);
  assert.ok(journal.records.some(r=>r.kind==='contact'));
  assert.ok(journal.actions.every(r=>lab.focus.includes(r.actorId)));
  assert.equal(journal.officialMatchAuthority,false);
 }finally{lab.dispose();}
});

// The recorder deliberately namespaces record IDs and links by session.
// Compare the whole graph after replacing only the verified session token,
// including nested serialized occurrence IDs. Preserve all other data.
function normalizeMovingReplayJournal(value,sessionId){
 assert.match(sessionId,/^action-session-\d+$/);
 const namespace=new RegExp(sessionId+'(?![0-9])','g');
 const visit=v=>typeof v==='string'?v.replace(namespace,'action-session-REPLAY'):
  Array.isArray(v)?v.map(visit):
  v!==null&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,visit(x)])):v;
 return visit(value);
}

test('F1-B4 moving receiver LAB uses original native pair and reports real launch, lead and live movement evidence',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 for(const side of ['home','away'])for(const variantIndex of [0,1,2,3,4,5,6,7,8]){
  const setup=smallSidedSetup('pass-pair',side,INITIAL_PLAYERS,{variantIndex,movingGroundReceiver:true});
  const options={shotSide:side,variantIndex,movingGroundReceiver:true};
  const lab=createControlledActionLab(R,'pass-pair',options);
  const replay=variantIndex<3?createControlledActionLab(R,'pass-pair',options):null;
  try{
   assert.equal(setup.movingGroundReceiver.kind,['forward','lateral','diagonal'][variantIndex%3]);
   const original=setup.staged.find(p=>p.id===side+'-9');
   const distanceM=Math.hypot(original.x-setup.ball.x,original.y-setup.ball.y);
   assert.ok(Math.abs(distanceM-[6,8,10][Math.floor(variantIndex/3)])<1e-8);
   const sessionId=lab.canonicalActionJournalSnapshot().sessionId;
   const replaySessionId=replay?.canonicalActionJournalSnapshot().sessionId;
   if(replay)assert.notEqual(replaySessionId,sessionId,'independent recorder namespaces');
   let frame=lab.snapshot(),launch=null,approaches=0,maxTravel=0,contact=null,facingTicks=0,improvingFacingTicks=0;
   for(let i=0;i<360;i++){
    const prior=frame;
    frame=lab.step();
    const p=frame.observedMovementPlayers.find(p=>p.id===original.id);
    maxTravel=Math.max(maxTravel,Math.hypot(p.x-original.x,p.y-original.y));
    assert.equal(frame.officialMatchPossession,false);
    if(frame.action?.action==='pass'){
     assert.equal(launch,null);launch=frame.action;
     assert.equal(launch.appliedByRapier,true);assert.equal(launch.actualPhysicsImpulseApplied,true);
     assert.equal(launch.recipientId,original.id);
    }
    const d=frame.smallSidedMovementDecisions?.find(d=>d.id===original.id&&d.kind==='ground-receive-approach');
    if(d){approaches++;assert.equal(d.groundLeadApproach.recipientId,original.id);assert.equal(d.groundLeadApproach.observationTick,frame.physicsTick-1);assert.equal(d.groundLeadApproach.estimatedOnly,true);}
    const facing=frame.smallSidedMovementDecisions?.find(d=>d.id===original.id)?.groundReceivingFacing;
    if(facing){
     facingTicks++;
     assert.equal(facing.recipientId,original.id);
     assert.equal(facing.deliveryTick,launch?.tick);
     assert.equal(facing.observationTick,frame.physicsTick-1);
     const previous=prior.observedMovementPlayers.find(q=>q.id===original.id);
     const goal=Math.atan2(facing.ball.y-p.y,facing.ball.x-p.x);
     const angle=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
     assert.ok(angle(p.facingRad,previous.facingRad)<=0.100001,'receiver cannot snap turn');
     if(angle(p.facingRad,goal)+1e-6<angle(previous.facingRad,goal))improvingFacingTicks++;
    }
    if(frame.passPairAudit.receiverTick===frame.physicsTick){
     const foot=frame.nativePairedFootEvidence?.[original.id];
     contact={preVelocity:prior.ball.velocity,postVelocity:frame.ball.velocity,ballPosition:frame.ball.position,
      receiver:{x:p.x,y:p.y,vx:p.vx,vy:p.vy,facingRad:p.facingRad},starts:frame.starts,
      shoePosition:foot?.exclusiveFootPosition??null,shoeStarts:foot?.started??null,
      rejection:frame.physicalRejectionAudit??null};
    }
    if(replay){
     const repeat=replay.step();
     assert.deepEqual(repeat.ball,frame.ball,'same native seed ball');
     assert.deepEqual(repeat.starts,frame.starts);
     assert.deepEqual(repeat.action,frame.action);
     assert.deepEqual(repeat.smallSidedMovementDecisions,frame.smallSidedMovementDecisions);
     const actual=lab.canonicalActionJournalLatest(),again=replay.canonicalActionJournalLatest();
     for(const [records,id] of [[actual,sessionId],[again,replaySessionId]])for(const record of records){
      assert.equal(record.sessionId,id);
      assert.equal(record.recordId,JSON.stringify([id,record.occurrenceId]));
     }
     assert.deepEqual(normalizeMovingReplayJournal(again,replaySessionId),normalizeMovingReplayJournal(actual,sessionId));
    }
   }
   const audit=frame.passPairAudit,journal=lab.canonicalActionJournalSnapshot();
   const row={side,variantIndex,distanceM,lead:!!launch?.passTarget?.leadTarget,approaches,maxTravel,facingTicks,improvingFacingTicks,receiverTick:audit.receiverTick,liveGap:audit.closestLiveReceiverGapM,launchTick:launch?.tick??null,recipientMotion:launch?.passTarget?.recipientMotion??null,leadTarget:launch?.passTarget?.leadTarget??null,contactMode:audit.receivingContact?.mode??null,priorSampleSpeedMps:audit.receivingContact?.priorSampleSpeedMps??null,postSolverSpeedMps:audit.receivingContact?.postSolverSpeedMps??null,followThrough:audit.receiverFollowThrough??null,contact,passCount:journal.actions.filter(a=>a.type==='PASS').length,receptionCount:journal.actions.filter(a=>a.type==='RECEPTION').length,replayed:!!replay};
   console.log('F1_B_MOVING_NATIVE_CASE '+JSON.stringify(row));
   assert.ok(maxTravel>0.1,'actual receiver run required');
   assert.ok(launch,'one actual native pass required');
   assert.equal(row.passCount,1);
   assert.equal(row.receptionCount,audit.receivingContact?.cushion?.actualPhysicsImpulseApplied===true?1:0);
   assert.equal(audit.officialPassCompleted,false);assert.equal(audit.officialReception,false);
   if(audit.receivingContact)assert.equal(audit.receivingContact.realRapierShoeStart,true);
   if(replay)assert.deepEqual(normalizeMovingReplayJournal(replay.canonicalActionJournalSnapshot(),replaySessionId),normalizeMovingReplayJournal(journal,sessionId));
   rows.push(row);
  }finally{lab.dispose();replay?.dispose();}
 }
 console.log('F1_B_MOVING_NATIVE_MATRIX '+JSON.stringify(rows.map(({contact,followThrough,...r})=>r)));
 assert.equal(rows.length,18);
 // Freeze all 18 measured positive lead/contact witnesses.
 for(const row of rows){
  assert.equal(row.lead,true,JSON.stringify(row));
  assert.ok(row.approaches>0,JSON.stringify(row));
  assert.ok(row.receiverTick>row.launchTick,JSON.stringify(row));
  // Rotating toward the incoming ball exposes the forward shoe rather than
  // a rear/side contact. Validate the real collider envelope instead of the
  // obsolete body-centre-only 0.35m witness from the old trajectory.
  const shoeReach= Math.hypot(FOOT_CONTACT_HALF_LENGTH_M,FOOT_CONTACT_HALF_WIDTH_M,FOOT_CONTACT_HALF_HEIGHT_M)+FOOT_CONTACT_ROUNDING_M+0.11;
  assert.ok(row.liveGap<=FOOT_CONTACT_FORWARD_OFFSET_M+shoeReach+0.005,JSON.stringify(row));
  assert.deepEqual(row.contact.starts,[row.side+'-9']);
  assert.equal(row.contact.shoeStarts.length,1,JSON.stringify(row));
  const {shoePosition:shoe,ballPosition:ball,receiver}=row.contact;
  assert.ok(shoe,JSON.stringify(row));
  assert.ok(Math.abs(Math.hypot(shoe.x-receiver.x,shoe.y-receiver.y)-FOOT_CONTACT_FORWARD_OFFSET_M)<0.001,JSON.stringify(row));
  assert.ok(Math.hypot(shoe.x-ball.x,shoe.y-ball.y,shoe.z-ball.z)<=shoeReach+0.005,JSON.stringify(row));
  assert.ok(row.facingTicks>0&&row.improvingFacingTicks>0,JSON.stringify(row));
  if(row.contact.shoeStarts?.length===2){
   assert.deepEqual([...row.contact.shoeStarts].sort(),['left','right']);
   assert.equal(row.contact.rejection.noActionReason,'native-paired-foot-contact-not-exclusive');
   assert.equal(row.receptionCount,0,'ambiguous double shoe contact cannot execute a reception');
  }else{
   const measured=inspectGroundReceivingOrientation(row.contact.receiver,row.contact.ballPosition);
   assert.ok(measured,JSON.stringify(row));
   const evidence=row.contact.rejection.groundReceivingOrientation;
   assert.ok(evidence,JSON.stringify(row));
   assert.ok(Math.abs(evidence.frontDot-measured.frontDot)<1e-6,JSON.stringify(row));
   assert.equal(row.contact.rejection.groundReceivingOrientationRejected,!measured.allowed);
   assert.equal(measured.allowed,true,JSON.stringify(row));
   assert.ok(measured.angleRad<=Math.PI/12,JSON.stringify(row));
   assert.equal(row.receptionCount,1,JSON.stringify(row));
   assert.equal(row.contactMode,'active-cushion');
  }
 }
 assert.ok(rows.some(r=>r.improvingFacingTicks>0),'live receiver must actually turn toward the ball');
 // The separate geometric rear-sector test stays mandatory even when early
 // turning prevents the old moving fixtures from reaching the rear sector.
 assert.ok(rows.some(r=>r.receptionCount===1),'native eligible orientation must still support active reception');
 for(const row of rows.filter(r=>r.variantIndex<3)){
  assert.equal(row.lead,true,JSON.stringify(row));
  assert.ok(row.approaches>0,JSON.stringify(row));
  assert.ok(row.receiverTick>row.launchTick,JSON.stringify(row));
  assert.equal(row.replayed,true);
  if(row.receptionCount===1)assert.equal(row.contact.rejection.groundReceivingOrientation?.allowed,true,JSON.stringify(row));
 }
 for(const variantIndex of [0,1,2]){
  const home=rows.find(r=>r.side==='home'&&r.variantIndex===variantIndex);
  const away=rows.find(r=>r.side==='away'&&r.variantIndex===variantIndex);
  assert.ok(Math.abs(home.receiverTick-away.receiverTick)<=1,'mirrored reception timing');
  assert.equal(home.receptionCount,away.receptionCount,'mirrored control recognition');
  assert.ok(Math.abs(home.liveGap-away.liveGap)<0.01,'mirrored measured gap');
 }
});

test('F1-B5 guarded collective and full-field opt-in use authentic shared delivery and canonical journal',{timeout:180000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 const cases=[
  ...[['overload-2v1',0],['duel-2v2',0],['duel-3v3',0],['duel-3v3',9]].map(([id,variantIndex])=>({id,variantIndex})),
  ...[0,2,3].map(variantIndex=>({id:'full-field-native',variantIndex}))
 ];
 for(const side of ['home','away'])for(const {id,variantIndex} of cases){
  const full=id==='full-field-native';
  const lab=full?createNativeFullFieldSession(R,{side,variantIndex,groundLeadEnabled:true}):
   createControlledActionLab(R,id,{shotSide:side,variantIndex,bodyGuardEnabled:true,collectiveApproaches:true,groundLeadEnabled:true});
  try{
   const deliveries=new Map(),leads=[],approaches=[],receptions=[];
   let ticks=0;
   for(let i=1;i<=(full?600:360);i++){
    const f=lab.step();ticks=i;
    const tick=full?f.tick:f.physicsTick,players=full?f.players:f.observedMovementPlayers;
    const active=full?f.activeIds:lab.focus;
    const decisions=full?f.decisions:f.smallSidedMovementDecisions;
    const receipt=full?f.reception:f.latestOrientedReception;
    const records=lab.canonicalActionJournalLatest().filter(r=>r.kind==='action');
    assert.equal(tick,i);
    assert.equal(f.officialMatchResult,null);
    assert.equal(full?f.officialPossession:f.officialMatchPossession,false);
    for(const d of decisions??[])if(d.kind==='ground-receive-approach'){
     const p=d.groundLeadApproach,delivery=deliveries.get(p.deliveryTick);
     assert.ok(delivery,'live approach requires an earlier actual lead launch');
     assert.equal(p.recipientId,d.id);assert.equal(p.actorId,delivery.playerId);
     assert.equal(p.recipientId,delivery.recipientId);assert.equal(p.observationTick,tick-1);
     assert.equal(p.estimatedOnly,true);assert.ok(active.includes(d.id));
     approaches.push({tick,recipientId:d.id,deliveryTick:p.deliveryTick});
    }
    const a=f.action;
    if(a?.action==='pass'&&a.actualPhysicsImpulseApplied===true){
     assert.equal(records.filter(r=>r.type==='PASS'&&r.actorId===a.playerId&&r.occurrenceTick===tick).length,1);
     if(a.passTarget?.leadTarget){
      const target=a.passTarget.leadTarget;
      const passer=players.find(p=>p.id===a.playerId),receiver=players.find(p=>p.id===a.recipientId);
      assert.ok(active.includes(a.playerId)&&active.includes(a.recipientId));
      assert.equal(passer.team,receiver.team);assert.equal(a.passTarget.deliveryProfile==='lofted',false);
      assert.equal(a.appliedByRapier,true);assert.equal(target.estimatedOnly,true);
      assert.ok(Math.hypot(a.passTarget.recipientMotion.vx,a.passTarget.recipientMotion.vy)>0.05);
      deliveries.set(tick,a);leads.push({tick,actor:a.playerId,recipient:a.recipientId,target});
     }
    }
    if(receipt?.tick===tick&&receipt.actualPhysicsImpulseApplied===true){
     assert.equal(records.filter(r=>r.type==='RECEPTION'&&r.actorId===receipt.actorId).length,1);
     receptions.push({tick,actor:receipt.actorId});
    }
    if(full?f.phase!=='first-half':!!f.refereeEvidence?.lastEvent)break;
   }
   const journal=lab.canonicalActionJournalSnapshot();
   assert.equal(journal.officialMatchAuthority,false);
   const row={id,side,variantIndex,ticks,passes:journal.actions.filter(a=>a.type==='PASS').length,leads,approaches,receptions};
   console.log('F1_B_COLLECTIVE_NATIVE_CASE '+JSON.stringify(row));
   rows.push({id,side,variantIndex,ticks,passes:row.passes,leads:leads.length,approaches:approaches.length,receptions:receptions.length});
  }finally{lab.dispose();}
 }
 console.log('F1_B_COLLECTIVE_NATIVE_MATRIX '+JSON.stringify(rows));
 assert.equal(rows.length,14);
 // This discovery matrix must observe actual native passes in each adapter.
 // Positive moving-lead coverage is promoted to gates only after measurement.
 for(const full of [false,true])assert.ok(rows.some(r=>(r.id==='full-field-native')===full&&r.passes>0),'native adapter pass witness required');
});


test('F1-B6 bounded native geometry discovery for collective and full-field moving ground leads',
 {timeout:240000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 const candidates=[
  ...['overload-2v1','duel-3v3'].flatMap(id=>
   [1,2,3,4,5].map(variantIndex=>({id,variantIndex,full:false}))),
  ...[1,2,3,4,5,6].map(variantIndex=>({id:'full-field-native',variantIndex,full:true}))
 ];
 for(const side of ['home','away'])for(const candidate of candidates){
  const {id,variantIndex,full}=candidate;
  const lab=full?
   createNativeFullFieldSession(R,{side,variantIndex,groundLeadEnabled:true}):
   createControlledActionLab(R,id,{shotSide:side,variantIndex,bodyGuardEnabled:true,
    collectiveApproaches:true,groundLeadEnabled:true});
  try{
   const deliveries=new Map(),leads=[],approaches=[],receptions=[];
   const limit=full?600:360;
   let ticks=0;
   for(let i=1;i<=limit;i++){
    const f=lab.step();ticks=i;
    const tick=full?f.tick:f.physicsTick;
    const players=full?f.players:f.observedMovementPlayers;
    const active=full?f.activeIds:lab.focus;
    const decisions=full?f.decisions:f.smallSidedMovementDecisions;
    const receipt=full?f.reception:f.latestOrientedReception;
    const records=lab.canonicalActionJournalLatest().filter(r=>r.kind==='action');
    assert.equal(tick,i);
    assert.equal(f.officialMatchResult,null);
    assert.equal(full?f.officialPossession:f.officialMatchPossession,false);
    for(const d of decisions??[])if(d.kind==='ground-receive-approach'){
     const p=d.groundLeadApproach,delivery=deliveries.get(p.deliveryTick);
     assert.ok(delivery,'approach must reference an earlier real lead pass: '+JSON.stringify({id,side,variantIndex,tick,p}));
     assert.equal(p.recipientId,d.id);
     assert.equal(p.actorId,delivery.playerId);
     assert.equal(p.recipientId,delivery.recipientId);
     assert.equal(p.observationTick,tick-1);
     assert.equal(p.estimatedOnly,true);
     assert.ok(active.includes(d.id));
     approaches.push({tick,recipientId:d.id,deliveryTick:p.deliveryTick});
    }
    const a=f.action;
    if(a?.action==='pass'&&a.actualPhysicsImpulseApplied===true){
     assert.equal(records.filter(r=>r.type==='PASS'&&r.actorId===a.playerId&&r.occurrenceTick===tick).length,1);
     if(a.passTarget?.leadTarget){
      const passer=players.find(p=>p.id===a.playerId);
      const receiver=players.find(p=>p.id===a.recipientId);
      assert.ok(active.includes(a.playerId)&&active.includes(a.recipientId));
      assert.ok(passer&&receiver);
      assert.equal(passer.team,receiver.team);
      assert.equal(a.passTarget.deliveryProfile==='lofted',false);
      assert.equal(a.appliedByRapier,true);
      assert.equal(a.passTarget.leadTarget.estimatedOnly,true);
      assert.ok(Math.hypot(a.passTarget.recipientMotion.vx,a.passTarget.recipientMotion.vy)>0.05);
      deliveries.set(tick,a);
      leads.push({tick,actor:a.playerId,recipient:a.recipientId});
     }
    }
    if(receipt?.tick===tick&&receipt.actualPhysicsImpulseApplied===true){
     assert.equal(records.filter(r=>r.type==='RECEPTION'&&r.actorId===receipt.actorId).length,1);
     receptions.push({tick,actor:receipt.actorId});
    }
    if(full?f.phase!=='first-half':!!f.refereeEvidence?.lastEvent)break;
   }
   const journal=lab.canonicalActionJournalSnapshot();
   assert.equal(journal.officialMatchAuthority,false);
   const row={id,side,variantIndex,full,ticks,
    passes:journal.actions.filter(a=>a.type==='PASS').length,
    leads:leads.length,approaches:approaches.length,receptions:receptions.length,
    leadCases:leads};
   rows.push(row);
   console.log('F1_B_COLLECTIVE_DISCOVERY_CASE '+JSON.stringify(row));
  }finally{lab.dispose();}
 }
 console.log('F1_B_COLLECTIVE_DISCOVERY_MATRIX '+JSON.stringify(rows));
 assert.equal(rows.length,candidates.length*2);
});


test('F1-B7 collective and full-field lead candidates preserve exact original delivery through native reception',
 {timeout:120000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 const cases=[
  // ME01-F step 2 (#1112): real tackles moved the natural lead passes; these
  // are the ones the unmodified policy plays now.
  {id:'duel-3v3',side:'away',variantIndex:15,full:false,expected:[{tick:89,actor:'away-9',recipient:'away-11'}]},
  // Step 5: goalkeepers parry the opening shots, so the full-field games
  // changed (away V16 before). Here a first lead goes unreceived and the
  // second one is completed: every lead is listed, only the last is received.
  {id:'full-field-native',side:'home',variantIndex:13,full:true,expected:[
   {tick:228,actor:'away-4',recipient:'away-11'},{tick:308,actor:'away-5',recipient:'away-10'}]}
 ];
 for(const {id,side,variantIndex,full,expected} of cases){
  const lab=full?
   createNativeFullFieldSession(R,{side,variantIndex,groundLeadEnabled:true}):
   createControlledActionLab(R,id,{shotSide:side,variantIndex,bodyGuardEnabled:true,
    collectiveApproaches:true,groundLeadEnabled:true});
  try{
   const deliveries=new Map(),leads=[],approaches=[],receptions=[];
   const limit=full?600:360;
   let ticks=0;
   for(let i=1;i<=limit;i++){
    const f=lab.step();ticks=i;
    const tick=full?f.tick:f.physicsTick;
    const players=full?f.players:f.observedMovementPlayers;
    const active=full?f.activeIds:lab.focus;
    const decisions=full?f.decisions:f.smallSidedMovementDecisions;
    const receipt=full?f.reception:f.latestOrientedReception;
    const records=lab.canonicalActionJournalLatest().filter(r=>r.kind==='action');
    assert.equal(tick,i);
    assert.equal(f.officialMatchResult,null);
    assert.equal(full?f.officialPossession:f.officialMatchPossession,false);
    for(const d of decisions??[])if(d.kind==='ground-receive-approach'){
     const p=d.groundLeadApproach,delivery=deliveries.get(p.deliveryTick);
     assert.ok(delivery,'receiver approach must trace to an earlier native lead pass');
     assert.equal(p.recipientId,d.id);
     assert.equal(p.actorId,delivery.playerId);
     assert.equal(p.recipientId,delivery.recipientId);
     assert.equal(p.observationTick,tick-1);
     assert.equal(p.estimatedOnly,true);
     assert.ok(active.includes(d.id));
     approaches.push({tick,deliveryTick:p.deliveryTick,actor:p.actorId,recipient:p.recipientId});
    }
    const a=f.action;
    if(a?.action==='pass'&&a.actualPhysicsImpulseApplied===true){
     assert.equal(records.filter(r=>r.type==='PASS'&&r.actorId===a.playerId&&r.occurrenceTick===tick).length,1);
     if(a.passTarget?.leadTarget){
      const passer=players.find(p=>p.id===a.playerId);
      const receiver=players.find(p=>p.id===a.recipientId);
      assert.ok(active.includes(a.playerId)&&active.includes(a.recipientId));
      assert.ok(passer&&receiver);
      assert.equal(passer.team,receiver.team);
      assert.equal(a.appliedByRapier,true);
      assert.equal(a.passTarget.leadTarget.estimatedOnly,true);
      assert.ok(Math.hypot(a.passTarget.recipientMotion.vx,a.passTarget.recipientMotion.vy)>0.05);
      deliveries.set(tick,a);
      leads.push({tick,actor:a.playerId,recipient:a.recipientId});
     }
    }
    if(receipt?.tick===tick&&receipt.actualPhysicsImpulseApplied===true){
     assert.equal(records.filter(r=>r.type==='RECEPTION'&&r.actorId===receipt.actorId&&r.occurrenceTick===tick).length,1);
     const source=deliveries.get(receipt.originalPassTick);
     const matchesLead=!!source&&source.playerId===receipt.originalPassActorId&&
      source.recipientId===receipt.actorId;
     receptions.push({tick,actor:receipt.actorId,originalPassTick:receipt.originalPassTick,
      originalPassActorId:receipt.originalPassActorId,matchesLead,
      nativeExclusiveShoeStart:receipt.nativeExclusiveShoeStart,
      originalRapierBallBody:receipt.originalRapierBallBody,
      officialMatchAction:receipt.officialMatchAction,
      officialPossession:receipt.officialPossession});
    }
    if(full?f.phase!=='first-half':!!f.refereeEvidence?.lastEvent)break;
   }
   const journal=lab.canonicalActionJournalSnapshot();
   assert.equal(journal.officialMatchAuthority,false);
   const linked=receptions.filter(r=>r.matchesLead);
   const row={id,side,variantIndex,full,ticks,leads,approachCount:approaches.length,
    firstApproach:approaches[0]??null,receptions,leadReceptionCount:linked.length};
   console.log('F1_B_COLLECTIVE_LEAD_PROVENANCE '+JSON.stringify(row));
   rows.push(row);
   assert.deepEqual(leads,expected,JSON.stringify(row));
   const lead=leads.at(-1);
   assert.ok(approaches.length>=1,JSON.stringify(row));
   assert.ok(approaches.every(p=>leads.some(l=>p.deliveryTick===l.tick&&
    p.actor===l.actor&&p.recipient===l.recipient)),JSON.stringify(row));
   assert.ok(approaches.some(p=>p.deliveryTick===lead.tick),JSON.stringify(row));
   assert.equal(linked.length,1,JSON.stringify(row));
   const reception=linked[0];
   assert.ok(reception.tick>lead.tick);
   assert.equal(reception.originalPassTick,lead.tick);
   assert.equal(reception.originalPassActorId,lead.actor);
   assert.equal(reception.actor,lead.recipient);
   assert.equal(reception.nativeExclusiveShoeStart,true);
   assert.equal(reception.originalRapierBallBody,true);
   assert.equal(reception.officialMatchAction,false);
   assert.equal(reception.officialPossession,false);
   assert.equal(journal.actions.filter(a=>a.type==='PASS'&&a.actorId===lead.actor&&
    a.occurrenceTick===lead.tick).length,1);
   assert.equal(journal.actions.filter(a=>a.type==='RECEPTION'&&a.actorId===reception.actor&&
    a.occurrenceTick===reception.tick).length,1);
  }finally{lab.dispose();}
 }
 assert.equal(rows.length,2);
});


// Discovery gate: never force Carry or an uninterrupted outcome. A
// reception receipt, an observed provisional control, a movement decision
// and a later physical CARRY are deliberately four distinct observations.
test('F1-B18 original receiving shoe withdraws in mirrored geometry without reorienting or exceeding native caps',()=>{
 for(const sign of [1,-1])for(const offset of [0,.08,-.08]){
  const p={x:sign*5,y:2,facingRad:sign===1?0:Math.PI};
  const before=footProxyTransform(p);
  const ball={position:{x:before.x+sign*.16,y:before.y+offset,z:.11}};
  const next=nativeGroundReceivingShoeWithdrawal(p,ball);
  const after=footProxyTransform(next),dx=after.x-before.x,dy=after.y-before.y;
  assert.equal(next.facingRad,p.facingRad);
  assert.equal(after.z,before.z);
  assert.ok(Math.hypot(dx,dy)<=7/60);
  assert.ok(Math.abs(-dx*Math.sin(p.facingRad)+dy*Math.cos(p.facingRad))<=1.6/60+1e-9);
  assert.ok(Math.hypot(after.x-ball.position.x,after.y-ball.position.y)>
   Math.hypot(before.x-ball.position.x,before.y-ball.position.y));
  assert.ok(sign*dx<0);
 }
});
test('F1-B17 native graded receiving to Carry continuity across collective and full-field sessions',
 {timeout:240000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 const cases=[{id:'duel-3v3',variantIndex:1,full:false},
  {id:'overload-2v1',variantIndex:0,full:false},
  {id:'full-field-native',variantIndex:5,full:true}];
 for(const side of ['home','away'])for(const {id,variantIndex,full} of cases)
 for(const mode of ['motion','cushion']){
  const lab=full?
   createNativeFullFieldSession(R,{side,variantIndex,groundLeadEnabled:true,groundControlMode:mode}):
   createControlledActionLab(R,id,{shotSide:side,variantIndex,bodyGuardEnabled:true,
    collectiveApproaches:true,groundLeadEnabled:true,groundControlMode:mode});
  try{
   const deliveries=new Map(),episodes=[],carryEvidence=new Map();
   let ticks=0;
   for(let i=1;i<=600;i++){
    const f=lab.step();ticks=i;
    const tick=full?f.tick:f.physicsTick,control=full?f.control:f.collectiveControl;
    const receipt=full?f.reception:f.latestOrientedReception;
    const decisions=(full?f.decisions:f.smallSidedMovementDecisions)??[];
    const players=full?f.players:f.observedMovementPlayers;
    const records=lab.canonicalActionJournalLatest().filter(r=>r.kind==='action');
    const a=f.action;
    assert.equal(tick,i);
    assert.equal(full?f.officialPossession:f.officialMatchPossession,false);
    assert.equal(control.officialPossession,false);
    if(a?.action==='pass'&&a.actualPhysicsImpulseApplied===true&&
       a.passTarget?.deliveryProfile!=='lofted')
     deliveries.set(tick,{actor:a.playerId,recipient:a.recipientId,lead:!!a.passTarget?.leadTarget});
    if(a?.action==='carry'&&a.appliedByRapier===true&&a.actualPhysicsImpulseApplied===true&&a.tick===tick)
     carryEvidence.set(a.playerId+'|'+tick,'executor');
    for(const ev of f.nativeCarryContactEvents??[]){
     if(ev.kind==='carry'&&ev.source==='native-solver-contact'&&ev.additionalImpulseApplied===false&&
        ev.tick===tick&&(ev.solverImpulseEstimateNs>0||ev.manifoldNormalImpulseSumNs>0))
      carryEvidence.set(ev.id+'|'+ev.contactStartTick,'solver');
    }
    for(const ep of episodes){
     if(ep.end||tick<=ep.receptionTick)continue;
     const actor=players.find(p=>p.id===ep.actor);
     assert.ok(actor,'canonical receiver remains in the physical frame');
     ep.maxGapM=Math.max(ep.maxGapM,Math.hypot(f.ball.position.x-actor.x,f.ball.position.y-actor.y));
     if(decisions.some(d=>d.id===ep.actor&&d.kind==='carry-ball'))ep.carryMovementTicks++;
     const carried=records.find(r=>r.type==='CARRY'&&r.actorId===ep.actor&&r.occurrenceTick>ep.receptionTick);
     const foot=f.contactEvidence?.foot;
     const body=full?f.body:f.smallSidedNativeBodyGuard;
     const keepers=full?f.keepers:f.nativeKeeperStates;
     const starts=f.starts??[],active=foot?.active??[];
     const leg=body?.lowerLegBallContacts??[],legStarts=body?.lowerLegBallStarts??[];
     const head=body?.headBallContacts??[],aerial=body?.aerialControlContacts??[];
     const competing=[...starts,...active,...leg,...legStarts,...head,...aerial].some(id=>id!==ep.actor);
     const released=a?.tick===tick&&a.playerId===ep.actor&&a.action!=='carry'&&
      a.appliedByRapier===true&&a.actualPhysicsImpulseApplied===true;
     const lost=control.kind!=='controlled'||control.playerId!==ep.actor;
     const recordLoss=()=>{
      const b=f.ball.position,v=f.ball.velocity;
      return {actor:{x:actor.x,y:actor.y,vx:actor.vx,vy:actor.vy,facingRad:actor.facingRad},
       ball:{position:b,velocity:v},horizontalSpeedMps:Math.hypot(v.x,v.y),
       relativeSpeedMps:Math.hypot(v.x-actor.vx,v.y-actor.vy),
       gapM:Math.hypot(b.x-actor.x,b.y-actor.y),
       starts,active,shoe:foot?.nativePairedFeet?.[ep.actor]??null,
       lowerLegStarts:legStarts,lowerLegContacts:leg,headContacts:head,aerialContacts:aerial,
       torsoPairs:body?.nativeOpposingTorsoPairs??[],keeperContacts:(keepers??[]).filter(k=>k.contact||k.catchState?.active||k.distribution?.tick===tick||k.boundedRelease?.tick===tick).map(k=>k.keeperId),
       action:a?{kind:a.action,actor:a.playerId,tick:a.tick,applied:a.actualPhysicsImpulseApplied}:null,
       control:{kind:control.kind,playerId:control.playerId,sourceTick:control.sourceTick,
        shoulderByPlayer:control.shoulderByPlayer,keeperHold:control.keeperHold,delivery:control.delivery},
       movement:decisions.find(d=>d.id===ep.actor)??null,
       rejection:full?null:f.physicalRejectionAudit?.noActionReason??null};
     };
     // A real release naturally clears the witness; do not mislabel it as
     // a failed trap. Competing surfaces still take priority.
     if(competing||released||lost){
      ep.end=competing?'competing-contact':released?'other-action:'+a.action:'control-lost';
      ep.endTick=tick;ep.endEvidence=recordLoss();
     }else if(carried){
      const witness=carryEvidence.get(ep.actor+'|'+carried.occurrenceTick);
      assert.ok(witness,'CARRY must have a distinct later physical impulse or solver episode');
      ep.carry={tick:carried.occurrenceTick,recognitionTick:tick,source:witness};
      ep.end='continuous-carry';ep.endTick=tick;
     // ME01-F step 2 (#1112): with real defenders home-11 keeps the ball for
     // 184 ticks before its next touch, still controlled all along.
     }else if(tick-ep.receptionTick>=200){
      ep.end='observation-limit';ep.endTick=tick;
     }
    }
    if(receipt?.tick===tick&&receipt.groundControlMode===mode){
     const pass=deliveries.get(receipt.originalPassTick);
     assert.ok(pass&&pass.actor===receipt.originalPassActorId&&pass.recipient===receipt.actorId,
      'graded receipt must link the actual prior ground pass');
     assert.ok(receipt.originalPassTick<tick);
     assert.equal(receipt.nativeExclusiveShoeStart,true);
     assert.equal(receipt.originalRapierBallBody,true);
     assert.equal(receipt.actualPhysicsImpulseApplied,true);
     assert.equal(receipt.officialPossession,false);
     assert.equal(records.filter(r=>r.type==='RECEPTION'&&r.actorId===receipt.actorId&&r.occurrenceTick===tick).length,1);
     assert.equal(records.filter(r=>r.type==='CARRY'&&r.occurrenceTick===tick).length,0);
     const actor=players.find(p=>p.id===receipt.actorId);
     assert.ok(actor);
     const gap=Math.hypot(f.ball.position.x-actor.x,f.ball.position.y-actor.y);
     const handed=control.kind==='controlled'&&control.playerId===receipt.actorId&&control.sourceTick===tick;
     const ep={actor:receipt.actorId,passTick:receipt.originalPassTick,lead:pass.lead,
      receptionTick:tick,quality:receipt.groundReceivingQuality.quality,
      usedSafeFallback:receipt.usedSafeFallback,relativeExitMps:Math.hypot(f.ball.velocity.x-actor.vx,f.ball.velocity.y-actor.vy),
      gapM:gap,maxGapM:gap,handed,carryMovementTicks:0,carry:null,
      end:handed?null:'no-handoff',endTick:handed?null:tick};
     assert.ok(ep.quality>0&&ep.quality<=1);
     if(handed)assert.ok(ep.relativeExitMps<=2.5+1e-6);
     episodes.push(ep);
    }
    if(full?f.phase!=='first-half':!!f.refereeEvidence?.lastEvent)break;
   }
   for(const ep of episodes)if(!ep.end){ep.end='session-ended';ep.endTick=ticks;}
   const journal=lab.canonicalActionJournalSnapshot();
   assert.equal(journal.officialMatchAuthority,false);
   for(const ep of episodes.filter(e=>e.carry)){
    assert.equal(journal.actions.filter(a=>a.type==='CARRY'&&a.actorId===ep.actor&&a.occurrenceTick===ep.carry.tick).length,1);
    assert.ok(ep.carry.tick>ep.receptionTick&&ep.receptionTick>ep.passTick);
    assert.ok(ep.carryMovementTicks>0);
   }
   const row={id,side,variantIndex,full,mode,ticks,groundPasses:deliveries.size,episodes};
   rows.push(row);
   console.log('F1_B17_NATIVE_HANDOFF_CASE '+JSON.stringify(row));
  }finally{lab.dispose();}
 }
 const totals={cases:rows.length,receptions:rows.reduce((n,r)=>n+r.episodes.length,0),
  handoffs:rows.reduce((n,r)=>n+r.episodes.filter(e=>e.handed).length,0),
  continuousCarry:rows.reduce((n,r)=>n+r.episodes.filter(e=>e.carry).length,0)};
 console.log('F1_B17_NATIVE_HANDOFF_TOTALS '+JSON.stringify(totals));
 assert.equal(totals.cases,12);
 assert.ok(totals.receptions>0,'native graded reception must be observed');
 assert.ok(totals.handoffs>0,'provisional handoff must be physically witnessed');
 assert.ok(totals.continuousCarry>=8,'retain the eight native uninterrupted Carry sequences observed after withdrawal');
 for(const side of ['home','away'])for(const id of ['duel-3v3','full-field-native'])
  for(const mode of ['motion','cushion']){
   const row=rows.find(r=>r.side===side&&r.id===id&&r.mode===mode);
   assert.ok(row?.episodes.some(e=>e.carry),'preserve native Carry on both sides and modes: '+JSON.stringify({side,id,mode,row}));
  }
 for(const row of rows)for(const ep of row.episodes){
  if(row.side==='away'&&['duel-3v3','full-field-native'].includes(row.id)&&
     ep.end==='control-lost'&&ep.endTick===ep.receptionTick+1){
   const e=ep.endEvidence;
   assert.ok(!(e.active.includes(ep.actor)&&!e.action&&e.horizontalSpeedMps>5),
    'F1-B18 same receiving boot must not immediately accelerate the ball beyond the control ceiling: '+JSON.stringify({id:row.id,mode:row.mode,ep}));
  }
  if(ep.end==='control-lost'||ep.end==='competing-contact'||ep.end.startsWith('other-action:'))
   assert.ok(ep.endEvidence,'each interrupted handoff needs original physical evidence');
 }
});

// F1-B19: natural lead-pass discovery in the original shared action
// policy. A valid subsequent pass or shot is not a failed control, and
// no action mask, player pose, ball velocity or seed is rewritten.
test('F1-B19 moving lead to subsequent native Carry discovery with unmodified collective policy',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier),rows=[];
 const cases=[
  // ME01-F step 2 (#1112): V28 shows the moving-lead receptions now.
  ...[0,1,28].map(variantIndex=>({id:'overload-2v1',variantIndex})),
  ...[0,1,2,3].map(variantIndex=>({id:'duel-2v2',variantIndex})),
  ...[0,1,2,28].map(variantIndex=>({id:'duel-3v3',variantIndex})),
  ...[1,5,6].map(variantIndex=>({id:'full-field-native',variantIndex}))
 ];
 for(const side of ['home','away'])for(const {id,variantIndex} of cases){
  const full=id==='full-field-native';
  for(const mode of id==='overload-2v1'&&variantIndex===0?['motion','cushion']:['motion']){
   const lab=full?createNativeFullFieldSession(R,{side,variantIndex,groundLeadEnabled:true,groundControlMode:mode}):
    createControlledActionLab(R,id,{shotSide:side,variantIndex,bodyGuardEnabled:true,collectiveApproaches:true,groundLeadEnabled:true,groundControlMode:mode});
   try{
    const leads=new Map(),episodes=[],carryEvidence=new Map();
    let ticks=0;
    for(let i=1;i<=600;i++){
     const f=lab.step();ticks=i;
     const tick=full?f.tick:f.physicsTick,control=full?f.control:f.collectiveControl;
     const receipt=full?f.reception:f.latestOrientedReception;
     const records=lab.canonicalActionJournalLatest().filter(r=>r.kind==='action');
     const decisions=(full?f.decisions:f.smallSidedMovementDecisions)??[];
     const a=f.action;
     assert.equal(tick,i);
     assert.equal(full?f.officialPossession:f.officialMatchPossession,false);
     if(a?.tick===tick&&a.action==='pass'&&a.appliedByRapier===true&&a.actualPhysicsImpulseApplied===true&&
        a.passTarget?.leadTarget&&a.passTarget.deliveryProfile!=='lofted'){
      const m=a.passTarget.recipientMotion;
      const speed=Math.hypot(m?.vx??0,m?.vy??0);
      if(speed>.05)leads.set(tick,{actor:a.playerId,recipient:a.recipientId,launchReceiverSpeedMps:speed});
     }
     if(a?.tick===tick&&a.action==='carry'&&a.appliedByRapier===true&&a.actualPhysicsImpulseApplied===true)
      carryEvidence.set(a.playerId+'|'+tick,'executor');
     for(const e of f.nativeCarryContactEvents??[])if(e.kind==='carry'&&e.tick===tick&&e.source==='native-solver-contact'&&
      e.additionalImpulseApplied===false&&(e.solverImpulseEstimateNs>0||e.manifoldNormalImpulseSumNs>0))
      carryEvidence.set(e.id+'|'+e.contactStartTick,'solver');
     for(const ep of episodes){
      if(ep.end||tick<=ep.receptionTick)continue;
      if(decisions.some(d=>d.id===ep.actor&&d.kind==='carry-ball'))ep.carryMovementTicks++;
      const body=full?f.body:f.smallSidedNativeBodyGuard,foot=f.contactEvidence?.foot;
      const competing=[...(f.starts??[]),...(foot?.active??[]),...(body?.lowerLegBallContacts??[]),
       ...(body?.headBallContacts??[]),...(body?.aerialControlContacts??[])].some(id=>id!==ep.actor);
      const released=a?.tick===tick&&a.playerId===ep.actor&&a.action!=='carry'&&a.appliedByRapier===true&&a.actualPhysicsImpulseApplied===true;
      const carried=records.find(r=>r.type==='CARRY'&&r.actorId===ep.actor&&r.occurrenceTick>ep.receptionTick);
      if(competing)ep.end='competing-contact';
      else if(released)ep.end='other-action:'+a.action;
      else if(control.kind!=='controlled'||control.playerId!==ep.actor)ep.end='control-lost';
      else if(carried){
       const witness=carryEvidence.get(ep.actor+'|'+carried.occurrenceTick);
       assert.ok(witness,'distinct later physical Carry required');
       ep.carry={tick:carried.occurrenceTick,source:witness};
       ep.end='continuous-carry';
      }else if(tick-ep.receptionTick>=120)ep.end='observation-limit';
      if(ep.end)ep.endTick=tick;
     }
     if(receipt?.tick===tick&&receipt.groundControlMode===mode){
      const pass=leads.get(receipt.originalPassTick);
      if(pass){
       assert.equal(pass.actor,receipt.originalPassActorId);
       assert.equal(pass.recipient,receipt.actorId);
       assert.ok(receipt.originalPassTick<tick);
       assert.equal(receipt.nativeExclusiveShoeStart,true);
       assert.equal(receipt.originalRapierBallBody,true);
       assert.equal(receipt.actualPhysicsImpulseApplied,true);
       assert.equal(receipt.officialPossession,false);
       assert.equal(records.filter(r=>r.type==='RECEPTION'&&r.actorId===receipt.actorId&&r.occurrenceTick===tick).length,1);
       assert.equal(records.filter(r=>r.type==='CARRY'&&r.occurrenceTick===tick).length,0);
       const actor=(full?f.players:f.observedMovementPlayers).find(p=>p.id===receipt.actorId);
       assert.ok(actor);
       const handed=control.kind==='controlled'&&control.playerId===receipt.actorId&&control.sourceTick===tick;
       episodes.push({actor:receipt.actorId,passTick:receipt.originalPassTick,receptionTick:tick,
        launchReceiverSpeedMps:pass.launchReceiverSpeedMps,receiptReceiverSpeedMps:Math.hypot(actor.vx,actor.vy),
        quality:receipt.groundReceivingQuality.quality,handed,carryMovementTicks:0,carry:null,
        end:handed?null:'no-handoff',endTick:handed?null:tick});
      }
     }
     if(full?f.phase!=='first-half':!!f.refereeEvidence?.lastEvent)break;
    }
    const journal=lab.canonicalActionJournalSnapshot();
    assert.equal(journal.officialMatchAuthority,false);
    for(const ep of episodes){
     if(!ep.end){ep.end='session-ended';ep.endTick=ticks;}
     if(ep.carry){
      assert.ok(ep.carry.tick>ep.receptionTick&&ep.carryMovementTicks>0);
      assert.equal(journal.actions.filter(a=>a.type==='CARRY'&&a.actorId===ep.actor&&a.occurrenceTick===ep.carry.tick).length,1);
     }
    }
    const row={id,side,variantIndex,mode,ticks,leads:[...leads.entries()],episodes};
    rows.push(row);
    console.log('F1_B19_MOVING_LEAD_CASE '+JSON.stringify(row));
   }finally{lab.dispose();}
  }
 }
 const totals={cases:rows.length,leads:rows.reduce((n,r)=>n+r.leads.length,0),
  receptions:rows.reduce((n,r)=>n+r.episodes.length,0),
  handoffs:rows.reduce((n,r)=>n+r.episodes.filter(e=>e.handed).length,0),
  continuousCarry:rows.reduce((n,r)=>n+r.episodes.filter(e=>e.carry).length,0)};
 console.log('F1_B19_MOVING_LEAD_TOTALS '+JSON.stringify(totals));
 assert.equal(totals.cases,30);
 assert.ok(totals.receptions>=2,'retain known genuine moving lead receptions');
 // Discovery is not a forced action acceptance gate. A zero Carry count
 // leaves moving-lead continuity unverified; inspect the real outcomes.
});

test('F1-B14 AWAY moving lead recipient controls frontal delivery then shoots on distinct native shoe START',
 {timeout:90000},async()=>{
 const R=await initializeRapier(rapier),side='away',id='duel-2v2',variantIndex=5;
 const lab=createControlledActionLab(R,id,{shotSide:side,variantIndex,
  bodyGuardEnabled:true,collectiveApproaches:true,groundLeadEnabled:true});
 try{
  const actorId='away-9',recipientId='away-10';
  const deliveries=new Map(),leads=[],approaches=[],samples=[],linkedReceptions=[],rejections=[];
  let minGap=Infinity,lastTick=0,stopReason='tick-limit';
  for(let i=1;i<=520;i++){
   const f=lab.step();lastTick=i;
   const tick=f.physicsTick,players=f.observedMovementPlayers;
   const receiver=players.find(p=>p.id===recipientId);
   assert.ok(receiver,'canonical AWAY recipient remains in frame');
   assert.equal(f.officialMatchPossession,false);
   assert.equal(f.officialMatchResult,null);
   const decisions=f.smallSidedMovementDecisions??[];
   for(const d of decisions)if(d.id===recipientId&&d.kind==='ground-receive-approach'){
    const p=d.groundLeadApproach,delivery=deliveries.get(p.deliveryTick);
    assert.ok(delivery,'AWAY movement must reference an earlier real lead pass');
    assert.equal(p.actorId,actorId);
    assert.equal(p.recipientId,recipientId);
    assert.equal(delivery.playerId,actorId);
    assert.equal(delivery.recipientId,recipientId);
    assert.equal(p.observationTick,tick-1);
    assert.equal(p.estimatedOnly,true);
    approaches.push({tick,deliveryTick:p.deliveryTick,target:p.target});
   }
   const a=f.action;
   if(a?.action==='pass'&&a.actualPhysicsImpulseApplied===true&&
      a.passTarget?.leadTarget){
    assert.equal(a.appliedByRapier,true);
    assert.equal(a.playerId,actorId);
    assert.equal(a.recipientId,recipientId);
    deliveries.set(tick,a);
    leads.push({tick,actor:a.playerId,recipient:a.recipientId,
     target:a.passTarget.leadTarget,
     recipientMotion:a.passTarget.recipientMotion});
   }
   const ball=f.ball, gap=Math.hypot(ball.position.x-receiver.x,ball.position.y-receiver.y);
   minGap=Math.min(minGap,gap);
   const foot=f.nativePairedFootEvidence?.[recipientId]??null;
   const starts=f.starts??[];
   const receipt=f.latestOrientedReception;
   if(receipt?.tick===tick&&receipt.actualPhysicsImpulseApplied===true){
    const source=deliveries.get(receipt.originalPassTick);
    const matchesLead=!!source&&source.playerId===receipt.originalPassActorId&&
     source.recipientId===receipt.actorId;
    linkedReceptions.push({tick,actor:receipt.actorId,
     originalPassTick:receipt.originalPassTick,
     originalPassActorId:receipt.originalPassActorId,matchesLead,
     nativeExclusiveShoeStart:receipt.nativeExclusiveShoeStart,
     originalRapierBallBody:receipt.originalRapierBallBody,
     officialMatchAction:receipt.officialMatchAction,
     officialPossession:receipt.officialPossession});
   }
   if(starts.includes(recipientId)){
    rejections.push({tick,starts,started:foot?.started??null,
     exclusiveFootPosition:foot?.exclusiveFootPosition??null,
     shoeEvidence:foot,
     noActionReason:f.physicalRejectionAudit?.noActionReason??null,
     rejectionAudit:f.physicalRejectionAudit??null,
     action:f.action??null,
     reception:receipt?.tick===tick?receipt:null,
     receiver:{x:receiver.x,y:receiver.y,vx:receiver.vx,vy:receiver.vy,
      facingRad:receiver.facingRad},
     ball:{position:ball.position,velocity:ball.velocity},
     canonicalActions:lab.canonicalActionJournalLatest().filter(r=>
      r.kind==='action'&&r.occurrenceTick===tick)});
   }
   if(leads.length&& (tick%15===0||gap<2||starts.includes(recipientId))){
    samples.push({tick,gapM:gap,
     ball:{position:ball.position,velocity:ball.velocity},
     receiver:{x:receiver.x,y:receiver.y,vx:receiver.vx,vy:receiver.vy,
      facingRad:receiver.facingRad},
     movement:decisions.find(d=>d.id===recipientId&&
      d.kind==='ground-receive-approach')?.groundLeadApproach??null,
     shoe:{started:foot?.started??null,
      exclusiveFootPosition:foot?.exclusiveFootPosition??null},
     starts});
   }
   if(f.refereeEvidence?.lastEvent){stopReason='referee-event';break;}
  }
  const journal=lab.canonicalActionJournalSnapshot();
  assert.equal(journal.officialMatchAuthority,false);
  const row={id,side,variantIndex,lastTick,stopReason,leads,
   approachCount:approaches.length,firstApproach:approaches[0]??null,
   lastApproach:approaches.at(-1)??null,minGapM:minGap,
   linkedReceptions,samples,rejections,
   passActions:journal.actions.filter(a=>a.type==='PASS').length,
   receptionActions:journal.actions.filter(a=>a.type==='RECEPTION').length};
  console.log('F1_B_AWAY_EXTENDED_NATIVE_TRACE '+JSON.stringify(row));
  assert.equal(leads.length,1,JSON.stringify(row));
  assert.deepEqual({tick:leads[0].tick,actor:leads[0].actor,recipient:leads[0].recipient},
   {tick:250,actor:actorId,recipient:recipientId});
  assert.ok(approaches.length>=22,JSON.stringify(row));
  assert.ok(lastTick>360,'observe the original delivery beyond the earlier 360-tick cap');
  // ME01-F step 2 (#1112): an earlier short pass is also really received
  // (tick 43); the observed lead keeps exactly one linked reception.
  const leadReceptions=linkedReceptions.filter(x=>x.matchesLead);
  assert.equal(leadReceptions.length,1,JSON.stringify(row));
  const linked=leadReceptions[0];
  assert.equal(linked.tick,280);
  assert.equal(linked.actor,recipientId);
  assert.equal(linked.originalPassTick,250);
  assert.equal(linked.originalPassActorId,actorId);
  assert.equal(linked.matchesLead,true);
  assert.equal(linked.nativeExclusiveShoeStart,true);
  assert.equal(linked.originalRapierBallBody,true);
  assert.equal(linked.officialMatchAction,false);
  assert.equal(linked.officialPossession,false);
  const control=rejections.find(x=>x.tick===linked.tick);
  assert.ok(control,JSON.stringify(row));
  assert.deepEqual(control.starts,[recipientId]);
  assert.deepEqual(control.started,['right']);
  assert.equal(control.action,null);
  assert.equal(control.reception.actualPhysicsImpulseApplied,true);
  assert.equal(control.reception.groundReceivingOrientation.allowed,true);
  assert.ok(control.reception.groundReceivingOrientation.angleRad<Math.PI/12);
  assert.equal(control.canonicalActions.length,1);
  assert.equal(control.canonicalActions[0].type,'RECEPTION');
  assert.equal(control.canonicalActions[0].actorId,recipientId);
  assert.equal(control.canonicalActions[0].occurrenceTick,linked.tick);
  const contact=rejections.find(x=>x.tick===290);
  assert.ok(contact&&contact.tick>control.tick,JSON.stringify(row));
  assert.deepEqual(contact.starts,[recipientId]);
  assert.deepEqual(contact.started,['left']);
  assert.equal(contact.action?.action,'shot');
  assert.equal(contact.action.playerId,recipientId);
  assert.equal(contact.action.team,side);
  assert.equal(contact.action.physicalTrigger,'same-tick-real-rapier-shoe-start');
  assert.equal(contact.action.appliedByRapier,true);
  assert.equal(contact.action.actualPhysicsImpulseApplied,true);
  assert.equal(contact.action.physicalPrerequisites.exclusiveShoeStart,true);
  assert.equal(contact.action.physicalPrerequisites.originalPhysicalGuardsPassed,true);
  assert.equal(contact.action.officialMatchAction,false);
  assert.equal(contact.action.officialMatchPossession,false);
  assert.equal(contact.action.officialGoalEvidence,false);
  assert.equal(contact.action.shotTarget.attemptOnly,true);
  assert.equal(contact.action.shotTarget.goalScored,null);
  assert.equal(contact.action.decisionContext.rule,'unblocked-near-post-lane');
  assert.equal(contact.action.decisionContext.smallSidedChoice.selected,'shot');
  assert.equal(contact.action.decisionContext.smallSidedChoice.context.canShoot,true);
  // Defenders now close the pass, so the shot is the only open choice.
  assert.equal(contact.action.decisionContext.smallSidedChoice.context.canPass,false);
  assert.equal(contact.reception,null);
  assert.equal(contact.rejectionAudit.firstFailedGate,null);
  assert.equal(contact.rejectionAudit.passedInputGates,true);
  assert.equal(contact.rejectionAudit.actionSelected,true);
  assert.equal(contact.canonicalActions.length,1);
  assert.equal(contact.canonicalActions[0].type,'SHOT');
  assert.equal(contact.canonicalActions[0].actorId,recipientId);
  assert.equal(contact.canonicalActions[0].occurrenceTick,290);
  assert.equal(row.receptionActions,2);
  assert.equal(row.linkedReceptions.length,2);
  assert.equal(journal.officialMatchAuthority,false);
 }finally{lab.dispose();}
});

test('UNI-02 contextual delivery preserves legacy requests and selects first touch from measured motion',()=>{
 for(const side of ['home','away'])for(const moving of [false,true]){
  const sign=side==='home'?1:-1;
  const measured={ballPosition:{x:sign*.4,y:0},ballVelocity:{x:sign*4,y:0,z:0},ballCentreZ:.11,ballRadiusM:.11,ballMassKg:.43,
   receiverPosition:{x:0,y:0,facingRad:sign===1?0:Math.PI},shoePosition:{x:sign*.16,y:0},playerVelocity:{x:moving?sign:0,y:0},realBallPlayerGapM:.4,attackingSide:side,opponents:[],deliveryKind:'pass'};
  assert.deepEqual(calculateNativeDeliveryFirstTouch(measured,{groundPass:true}),calculateOrientedReceivingCushion(measured));
  const modern=calculateNativeDeliveryFirstTouch(measured,{groundPass:true,mode:'contextual'});
  assert.ok(modern);assert.equal(modern.groundControlMode,moving?'motion':'cushion');
  assert.equal(modern.requestedRelativeSpeedMps,moving?1.10:0);
  assert.equal(modern.officialPossession,false);
  assert.equal(calculateNativeDeliveryFirstTouch({...measured,receiverPosition:{...measured.receiverPosition,facingRad:measured.receiverPosition.facingRad+Math.PI}},{groundPass:true,mode:'contextual'}),null);
 }
});
