import {createNativeFundamentalMask,nativeKeeperDistributionAllowed} from '../src/native-fundamental-mask.mjs';
// #628 ACTIONS-B05 — actual original Rapier 60Hz full-ball goal / line
// exits; provisional referee and same-world dead-ball kickoff.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine,BALL_RADIUS}
 from '../src/core.mjs';
import {PLAYER_PITCH} from '../src/player-movement.mjs';
import {detectFirstFullyOutBallB05,createBasicMatchRefereeB05,nativeRefereeKeeperEvidence,resolveNativeRefereeTouch} from '../src/basic-match-referee-b05.mjs';

test('B05 exact full-ball goal plane, posts, bar, corners and boundary ordering (pure geometry)',()=>{
 assert.equal(BALL_RADIUS,0.11);
 const x=PLAYER_PITCH.lengthM/2+BALL_RADIUS;
 const y=PLAYER_PITCH.widthM/2+BALL_RADIUS;
 const goal=detectFirstFullyOutBallB05(
  {x:51.8,y:0,z:0.11},{x:53,y:0,z:0.11});
 assert.equal(goal.edge,'goal');
 assert.equal(goal.fullBallCrossed,true);
 assert.equal(goal.axis,'x');
 assert.equal(goal.side,1);
 assert.ok(Math.abs(goal.intersection.x-x)<1e-8);
 assert.equal(detectFirstFullyOutBallB05(
  {x:51.8,y:0,z:2.6},{x:53,y:0,z:2.6}).edge,'goal-line');
 assert.equal(detectFirstFullyOutBallB05(
  {x:51.8,y:3.7,z:0.11},{x:53,y:3.7,z:0.11}).edge,'goal-line');
 const throwIn=detectFirstFullyOutBallB05(
  {x:0,y:33.8,z:0.11},{x:0,y:34.4,z:0.11});
 assert.equal(throwIn.edge,'touchline');
 assert.ok(Math.abs(throwIn.intersection.y-y)<1e-8);
 assert.equal(detectFirstFullyOutBallB05(
  {x:52.7,y:0,z:0.11},{x:53,y:0,z:0.11}),null,
  'already out of play cannot score twice');
 assert.equal(detectFirstFullyOutBallB05(
  {x:52.4,y:0,z:0.11},{x:52.59,y:0,z:0.11}),null,
  'entire ball must pass the goal line');
 assert.throws(()=>detectFirstFullyOutBallB05(
  {x:0,y:NaN,z:0.11},{x:53,y:0,z:0.11}),TypeError);
});
test('B05 isolated original core denies external restart authority and source-free inferred touches',
 async()=>{
 const R=await initializeRapier(rapier);
 const regular=createEngine(R,{preset:'roll'});
 try{
  assert.equal(Object.hasOwn(regular,'applyBasicRestartAtBoundary'),false);
 }finally{regular.dispose();}
 assert.throws(()=>createEngine(R,{preset:'roll'},
  {diagnosticBasicRestartEnabled:true}),TypeError);
 assert.throws(()=>createEngine(R,{preset:'roll'},
  {diagnosticBasicRestartEnabled:true,
   diagnosticPlayerFootContactsEnabled:true,
   diagnosticAutonomousFixtureActionEnabled:true}),TypeError);
 const source=createBasicMatchRefereeB05();
 assert.throws(()=>source.acknowledgeRestart({ready:true}),TypeError);
 assert.throws(()=>source.observe({physics:{tick:1}}),TypeError);
});

test('ME-01-QA U-02d2: common keeper last-touch source does not resolve ambiguous starts',()=>{
 const home=Object.freeze({keeperId:'home-1',contact:true,contactStarted:true}),away=Object.freeze({keeperId:'away-1',contact:true,contactStarted:true});
 const idle=Object.freeze({keeperId:'away-1',contact:false,contactStarted:false});
 assert.deepEqual(nativeRefereeKeeperEvidence([]),{keeperDive:null,keeperContactConflict:false});
 assert.deepEqual(nativeRefereeKeeperEvidence([idle]),{keeperDive:null,keeperContactConflict:false});
 for(const s of [home,away]){
  const evidence=nativeRefereeKeeperEvidence([s]);
  assert.equal(evidence.keeperDive,s);
  assert.equal(evidence.keeperContactConflict,false);
  assert.ok(Object.isFrozen(evidence));
 }
 assert.equal(nativeRefereeKeeperEvidence([home,idle]).keeperDive,home);
 for(const states of [[home,away],[away,home]])assert.deepEqual(nativeRefereeKeeperEvidence(states),{keeperDive:null,keeperContactConflict:true});
 assert.throws(()=>nativeRefereeKeeperEvidence(null),/Native keeper states/);
});

test('ME-01-QA U-02d6: referee distinguishes exclusive, ongoing and competing physical surfaces',()=>{
 for(const side of ['home','away']){
  const id=side+'-10',other=(side==='home'?'away':'home')+'-2',keeperId=side+'-1',tick=7;
  const foot={started:[id],active:[id]},empty={started:[],active:[]};
  const base={tick,foot:empty};
  const head={actorId:id,team:side,version:'me-628-native-aerial-head-v1',contact:true,contactStarted:true,actualNativeSolverContact:true,sameOriginalRapierWorld:true};
  const chest={...head,version:'me-628-native-aerial-control-v1',surface:'chest'};
  const glove={keeperId,contact:true,contactStarted:true};
  assert.equal(resolveNativeRefereeTouch(base),undefined);
  assert.equal(resolveNativeRefereeTouch({...base,foot}).nativeExclusiveShoeStart,true);
  assert.equal(resolveNativeRefereeTouch({...base,foot:{started:[],active:[id]}}),undefined);
  assert.equal(resolveNativeRefereeTouch({...base,foot:{...foot,active:[id,other]}}),null);
  assert.equal(resolveNativeRefereeTouch({...base,foot:{...foot,nativePairedFeet:{[id]:{actorId:id,independentColliders:2,exclusivePhysicalStart:false,started:['left','right'],active:['left','right']}}}}),null);
  assert.equal(resolveNativeRefereeTouch({...base,bodyStarts:[id],bodyActive:[id]}).nativeLowerLegContact,true);
  assert.equal(resolveNativeRefereeTouch({...base,bodyActive:[id]}),undefined);
  assert.equal(resolveNativeRefereeTouch({...base,aerialEvidence:[head]}).nativeHeadContact,true);
  assert.equal(resolveNativeRefereeTouch({...base,aerialEvidence:[chest]}).surface,'chest');
  assert.equal(resolveNativeRefereeTouch({...base,aerialEvidence:[{...head,contactStarted:false}]}),undefined);
  assert.equal(resolveNativeRefereeTouch({...base,keeperDive:glove}).nativeGloveContact,true);
  assert.equal(resolveNativeRefereeTouch({...base,keeperDive:{...glove,contactStarted:false}}),undefined);
  for(const patch of [{foot,bodyStarts:[other],bodyActive:[other]},{foot,aerialEvidence:[{...head,actorId:other,team:other.split('-')[0]}]},{foot,keeperDive:glove},{aerialEvidence:[head,chest]},{aerialEvidence:[head],bodyActive:[id]},{aerialEvidence:[head],aerialConflict:true},{keeperDive:glove,bodyActive:[keeperId]},{keeperContactConflict:true}])assert.equal(resolveNativeRefereeTouch({...base,...patch}),null);
  assert.equal(nativeRefereeKeeperEvidence([glove,{keeperId:other,contact:true,contactStarted:false}]).keeperContactConflict,true);
 }
});

test('ME-01-QA U-02d7: authorized keeper release has common provenance and is not passive detachment',()=>{
 for(const team of ['home','away']){
  const keeperId=team+'-1',recipientId=team+'-9',opponent=(team==='home'?'away':'home')+'-9',tick=30;
  const players=[{id:keeperId,team,role:'goalkeeper'},{id:recipientId,team,role:'forward'},{id:opponent,team:opponent.split('-')[0],role:'forward'}],activeIds=players.map(p=>p.id);
  const priorHold={keeperId,confirmedTick:10},ctx={tick,priorHold,players,activeIds},mask=createNativeFundamentalMask(['save','pass','clearance']);
  const d={tick,keeperId,team,kind:'pass',recipientId,confirmedGripTick:10,appliedByRapier:true,actualPhysicsImpulseApplied:true,nativeGripReleased:true};
  assert.equal(nativeKeeperDistributionAllowed(mask,d,ctx),true);
  assert.equal(nativeKeeperDistributionAllowed(mask,{...d,kind:'clearance',recipientId:null},ctx),true);
  for(const patch of [{tick:29},{kind:'shot'},{recipientId:keeperId},{recipientId:opponent},{recipientId:null},{confirmedGripTick:30},{confirmedGripTick:9},{actualPhysicsImpulseApplied:false},{appliedByRapier:false},{nativeGripReleased:false},{kind:'clearance'}])assert.equal(nativeKeeperDistributionAllowed(mask,{...d,...patch},ctx),false);
  for(const m of [[],['pass'],['save'],['save','clearance']])assert.equal(nativeKeeperDistributionAllowed(m,d,ctx),false);
  assert.equal(nativeKeeperDistributionAllowed(mask,d,{...ctx,priorHold:null}),false);
  assert.equal(nativeKeeperDistributionAllowed(mask,d,{...ctx,activeIds:[keeperId]}),false);
  const keeperDive={keeperId,distribution:d,catchState:{active:false,released:true}},foot={started:[],active:[]},base={tick,foot,keeperDive};
  assert.equal(nativeRefereeKeeperEvidence([keeperDive]).keeperDive,keeperDive);
  assert.equal(resolveNativeRefereeTouch({...base,keeperRelease:d}).nativeKeeperDistribution,true);
  assert.equal(resolveNativeRefereeTouch(base),undefined);
  assert.equal(resolveNativeRefereeTouch({...base,keeperRelease:d,foot:{started:[recipientId],active:[recipientId]}}),null);
  const passive={keeperId,boundedRelease:{tick,actualPhysicsImpulseApplied:false},catchState:{active:false,released:true}};
  assert.equal(nativeRefereeKeeperEvidence([passive]).keeperDive,passive);
  assert.equal(resolveNativeRefereeTouch({tick,foot,keeperDive:passive}),undefined);
 }
});

test('ME02-A1 P5: mirrored same-actor native surfaces attribute touch without exclusive action evidence',()=>{
 for(const team of ['home','away']){
  const id=team+'-9',other=(team==='home'?'away':'home')+'-6',mate=team+'-6',tick=876;
  const empty={started:[],active:[]},foot={started:[id],active:[id]};
  const base={tick,foot:empty};
  const chest={tick,actorId:id,team,version:'me-628-native-aerial-control-v1',surface:'chest',
   contact:true,contactStarted:true,actualNativeSolverContact:true,sameOriginalRapierWorld:true};
  const head={...chest,version:'me-628-native-aerial-head-v1',surface:'head'};
  const positive=[
   [{foot:{started:[],active:[id]},bodyStarts:[id],bodyActive:[id]},['lower-leg','shoe'],['lower-leg']],
   [{foot,bodyActive:[id]},['lower-leg','shoe'],['shoe']],
   [{foot,bodyStarts:[id],bodyActive:[id]},['lower-leg','shoe'],['lower-leg','shoe']],
   [{aerialEvidence:[chest],bodyActive:[id],aerialConflict:true},['aerial-chest','lower-leg'],['aerial-chest']],
   [{foot,aerialEvidence:[head]},['head','shoe'],['head','shoe']],
   [{aerialEvidence:[head,chest]},['aerial-chest','head'],['aerial-chest','head']]
  ];
  for(const [patch,surfaces,starts] of positive){
   const touch=resolveNativeRefereeTouch({...base,...patch});
   assert.deepEqual(touch,{tick,playerId:id,team,nativeSameActorMultiSurfaceContact:true,
    nativeContactSurfaces:surfaces,nativeContactStarts:starts});
   assert.ok(Object.isFrozen(touch)&&Object.isFrozen(touch.nativeContactSurfaces)&&Object.isFrozen(touch.nativeContactStarts));
   for(const flag of ['nativeExclusiveShoeStart','nativeHeadContact','nativeAerialControlContact','nativeKeeperDistribution'])
    assert.equal(touch[flag],undefined);
  }
  assert.equal(resolveNativeRefereeTouch({...base,bodyActive:[id],aerialConflict:true,
   aerialEvidence:[{...chest,contactStarted:false}]}),undefined,'ongoing overlap must not invent a fresh touch');
  for(const patch of [
   {aerialEvidence:[chest,{...chest,actorId:other,team:other.split('-')[0],surface:'foot'}]},
   {aerialEvidence:[chest,{...chest,actorId:mate,surface:'foot'}]},
   {foot,bodyActive:[other]}, {foot,bodyActive:[mate]},
   {bodyActive:[id],aerialConflict:true,aerialEvidence:[{...chest,tick:tick-1}]},
   {bodyActive:[id],aerialConflict:true,aerialEvidence:[{...chest,team:other.split('-')[0]}]},
   {bodyActive:[id],aerialConflict:true,aerialEvidence:[{...chest,actualNativeSolverContact:false}]},
   {bodyActive:[id],aerialConflict:true,aerialEvidence:[{...chest,sameOriginalRapierWorld:false}]},
   {bodyActive:[id],aerialConflict:true,aerialEvidence:[{...chest,surface:'unknown'}]},
   {aerialEvidence:[head,head]},
   {foot,aerialEvidence:[head],aerialConflict:true},
   {foot,bodyActive:[id],bodyStarts:[other]},
   {foot:{started:[id],active:[id],nativePairedFeet:{[id]:{actorId:id,independentColliders:2,exclusivePhysicalStart:false,started:['left','right'],active:['left','right']}}},bodyActive:[id]},
   {foot:{started:['unknown'],active:['unknown']},bodyActive:['unknown']},
   {bodyActive:[id],aerialEvidence:[chest],keeperContactConflict:true}
  ])assert.equal(resolveNativeRefereeTouch({...base,...patch}),null);
 }
});

test('ME02-A1 P5: same-keeper contact is not a keeper release or an exclusive glove action',()=>{
 for(const team of ['home','away']){
  const keeperId=team+'-1',tick=20,foot={started:[],active:[]};
  const glove={keeperId,tick,version:'me-628-native-keeper-dive-v1',source:'native-rapier-solver-manifold',
   contact:true,contactStarted:true};
  const base={tick,foot,bodyActive:[keeperId],keeperDive:glove};
  assert.deepEqual(resolveNativeRefereeTouch(base),{tick,playerId:keeperId,team,nativeSameActorMultiSurfaceContact:true,
   nativeContactSurfaces:['glove','lower-leg'],nativeContactStarts:['glove']});
  assert.equal(resolveNativeRefereeTouch({...base,keeperDive:{...glove,contactStarted:false}}),undefined);
  assert.equal(resolveNativeRefereeTouch({...base,keeperDive:{...glove,source:'unknown'}}),null);
  assert.equal(resolveNativeRefereeTouch({...base,keeperRelease:{keeperId,tick,team}}),null);
  assert.equal(resolveNativeRefereeTouch({...base,keeperDive:{...glove,distribution:{tick}}}),null);
 }
});
