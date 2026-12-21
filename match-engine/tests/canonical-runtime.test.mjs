import {createSmallSidedMovementSession} from '../src/small-sided-lab-scenarios.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from '../src/native-fundamental-mask.mjs';
import {createUNI01ScenarioSession} from './fixtures/canonical-behavior-uni01.mjs';
import {isDeepStrictEqual} from 'node:util';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine,CANONICAL_PHYSICS_PROFILE} from '../src/core.mjs';
import {createB73ScenarioSession} from './fixtures/canonical-physics-b73.mjs';
import {advanceFreePlayerKinematics,advancePlayerOrientation,observeActiveMovementParticipants} from '../src/individual-kinematics.mjs';
import {observeNativeDeliveryMovement} from '../src/native-delivery-movement.mjs';
import {referenceRunningLimits,runningLabIntent} from '../src/running-capacity.mjs';
import {carryMovementLabIntent} from '../src/lab-exercise-policy.mjs';
import {createPlayerMovement,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,PLAYER_MIN_SEPARATION_M,PLAYER_MAX_SPEED_MPS} from '../src/player-movement.mjs';
import {smallSidedSetup,SMALL_SIDED_VARIANT_COUNT,resolveLabMovementPolicy} from '../src/small-sided-lab-scenarios.mjs';
import {B06_HALF_TICKS} from '../src/basic-match-clock-score-b06.mjs';
import {createCanonicalRuntime} from '../src/canonical-runtime.mjs';
import {createNativeFullFieldSession} from '../src/full-field-session.mjs';
import {createNativeFullFieldSession as compatibilityFullField,createControlledActionLab} from '../src/action-labs.mjs';
import {MODERN_LAB_SELECTIONS,describeModernScenario,createCanonicalScenarioSession} from '../src/canonical-scenario.mjs';

test('SE-03D one construction owner and one private full-field lifecycle implementation',()=>{
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 const runtime=read('canonical-runtime.mjs'),action=read('action-labs.mjs'),full=read('full-field-session.mjs'),movement=read('movement-labs.mjs');
 assert.equal(compatibilityFullField,createNativeFullFieldSession);
 assert.equal([...runtime.matchAll(/\bcreateEngine\(/g)].length,1);
 assert.equal([...runtime.matchAll(/\bcreatePlayerMovement\(/g)].length,1);
 for(const source of [action,full,movement.slice(movement.indexOf('function createBallFreeMovementLab'))]){
  assert.match(source,/createCanonicalRuntime\(/);
  assert.doesNotMatch(source,/\b(?:createEngine|createPlayerMovement)\(/);
  assert.doesNotMatch(source,/\b(?:engine|mover)\.step\(/);
 }
 assert.match(read('canonical-scenario.mjs'),/import \{createNativeFullFieldSession\} from '\.\/full-field-session\.mjs'/);
 assert.doesNotMatch(full,/from ['"]\.\/action-labs\.mjs/);
 assert.doesNotMatch(runtime,/\.applyImpulse\(|\.setTranslation\(|\.setLinvel\(|new .*World/);
});

test('SE-03D independent worlds, original 60Hz step, and idempotent runtime disposal',async()=>{
 const R=await initializeRapier(rapier),scene={preset:'roll',seed:'se03d-runtime',x:0,y:0,z:0,vx:0,vy:0,vz:0};
 assert.throws(()=>createCanonicalRuntime(R,scene,{},null),TypeError);
 assert.throws(()=>createCanonicalRuntime(R,scene,{},()=>{throw new Error('resolver failure');}),/resolver failure/);
 const a=createCanonicalRuntime(R,scene,{},()=>({})),b=createCanonicalRuntime(R,scene,{},()=>({}));
 try{
  assert.notEqual(a.engine,b.engine);assert.notEqual(a.mover,b.mover);
  assert.notEqual(a.engine.canonicalActionJournalSnapshot().sessionId,b.engine.canonicalActionJournalSnapshot().sessionId);
  const step=a.step(a.engine.snapshot(),{physicalFrame:false});
  assert.equal(step.physics.tick,1);assert.equal(step.frame.tick,1);
  assert.equal(b.engine.snapshot().tick,0);
  a.dispose();a.dispose();
  assert.throws(()=>a.step(step.physics,{physicalFrame:false}),/runtime disposed/);
  assert.equal(b.step(b.engine.snapshot(),{physicalFrame:false}).physics.tick,1);
 }finally{a.dispose();b.dispose();}
});

// Independent pre-SE-03D constructor and direct mover/core/feedback order.
// Keep the original options explicit; do not compare two calls to the new
// factory alone. The 60 cases cover every existing full-field geometry.
function previousRuntime(R,side,variantIndex,canonicalPhysicalProfile=null,canonicalBehaviorProfile=null){
 const id='full-field-native',fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
 const engine=createEngine(R,fixture.ball,{
  canonicalPhysicalProfile,canonicalBehaviorProfile,
  diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:variantIndex,
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,
  diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticGroundLeadEnabled:false,
  diagnosticGroundControlMode:'legacy',diagnosticNativeHalfTicks:B06_HALF_TICKS,
  diagnosticNativeOpeningRequired:false,diagnosticPeriodAuthority:null
 });
 try{
  const options={researchSmallSidedSituation:id,researchSmallSidedSide:side,
   researchSmallSidedVariantIndex:variantIndex,researchSmallSidedBodyFeedback:true,researchCollectiveApproaches:true,
   researchNativeFundamentals:engine.nativeFundamentalsSnapshot()};
  const mover=createPlayerMovement(options,canonicalBehaviorProfile===null?undefined:
   createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,canonicalBehaviorProfile));
  return {engine,mover,fixture,step(){
   const prior=engine.snapshot(),control=engine.collectiveControlSnapshot();
   const frame=mover.step(prior.ball.position,null,null,prior.ball.velocity,null,false,false,null,null,null,
    control,null,engine.nativeAttackPolaritySnapshot(),null,null,null,engine.groundLeadDeliverySnapshot());
   engine.step(frame);
   mover.reconcileSmallSidedNativeBodyResponse(engine.smallSidedBodyGuardSnapshot());
   engine.acknowledgeSmallSidedBodyFeedback(mover.snapshot());
  }};
 }catch(error){engine.dispose();throw error;}
}
async function verifyFullFieldPairs(launch,profile,marker,behavior=null){
 const R=await initializeRapier(rapier),failures=[];let passed=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<SMALL_SIDED_VARIANT_COUNT;variantIndex++){
  let previous,current;
  try{
   previous=previousRuntime(R,side,variantIndex,profile,behavior);
   current=launch(R,describeModernScenario('full-field-native',{side,variantIndex}));
   const {engine,mover,fixture}=previous;
   for(let tick=0;tick<=3;tick++){
    const s=current.snapshot(),p=engine.snapshot(),m=mover.snapshot(),foot=engine.footContactSnapshot(),raw=engine.uniformAutonomousActionSnapshot();
    assert.equal(s.tick,tick);assert.equal(s.playedTicks,tick);assert.equal(s.clock.originalPhysicsSourceTick,tick);
    assert.deepEqual(s.activeIds,fixture.activeIds);assert.equal(s.activeIds.length,22);
    assert.deepEqual(s.ball,p.ball);assert.deepEqual(s.players,m.players);
    assert.deepEqual(s.starts,foot.started);
    assert.deepEqual(s.action,raw?.tick===tick&&tick>0?raw:null);
    assert.deepEqual(s.body,engine.smallSidedBodyGuardSnapshot());
    assert.deepEqual(s.control,engine.collectiveControlSnapshot());
    assert.deepEqual(s.keepers,engine.nativeKeeperSnapshots());
    assert.deepEqual(s.reception,engine.latestLabReceptionSnapshot());
    assert.deepEqual(s.nativeCarryContactEvents,engine.nativeCarryContactEventsSnapshot());
    assert.deepEqual(s.decisions,m.smallSidedMovementDecisions);
    assert.deepEqual(s.allowedFundamentals,engine.nativeFundamentalsSnapshot());
    assert.equal(s.attackPolarity,engine.nativeAttackPolaritySnapshot());
    assert.equal(s.matchAuthority,false);assert.equal(s.officialMatchResult,null);assert.equal(s.officialPossession,false);
    if(tick>0)assert.deepEqual(s.contactEvidence,{foot,solver:engine.footContactSolverSnapshot()});
    if(tick<3){current.step();previous.step();}
   }
   passed++;console.log(marker+'_PAIR '+JSON.stringify({side,variantIndex,ticks:4,status:'PASS'}));
  }catch(error){const row={side,variantIndex,error:String(error.message).slice(0,1600)};failures.push(row);console.log(marker+'_PAIR '+JSON.stringify({...row,status:'FAIL'}));}
  finally{current?.dispose();previous?.engine.dispose();}
 }
 console.log(marker+'_TOTALS '+JSON.stringify({expected:60,passed,failed:failures.length}));
 assert.deepEqual(failures,[]);assert.equal(passed,60);
}
test('SE-03D all 60 B.73 full-field side/variant pairs match the independent original native runtime',()=>verifyFullFieldPairs(createB73ScenarioSession,null,'SE_03D_FULL_FIELD'));
test('UNI-01 all 60 modern full-field side/variant pairs match independent canonical native runtime',()=>verifyFullFieldPairs(createUNI01ScenarioSession,CANONICAL_PHYSICS_PROFILE,'UNI_01_FULL_FIELD'));
test('UNI-02 all 60 modern full-field side/variant pairs match independent canonical native runtime',()=>verifyFullFieldPairs(createCanonicalScenarioSession,CANONICAL_PHYSICS_PROFILE,'UNI_02_FULL_FIELD',CANONICAL_BEHAVIOR_PROFILE));

test('SE-03D full-field lifecycle keeps authenticated opening and restart gates outside the runtime',async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away']){
  const session=createNativeFullFieldSession(R,{side,researchHalfTicks:120,nativeOpeningRequired:true});
  try{
   assert.equal(session.snapshot().phase,'opening-awaiting-native-placement');
   assert.throws(()=>session.step(),/live play paused/);
   assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
   assert.throws(()=>session.advanceRestart(),/placed ready ticket/);
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   const placed=session.placeOpening();
   assert.equal(placed.tick,0);assert.equal(placed.playedTicks,0);
   assert.equal(placed.phase,'dead-ball-placed-awaiting-native-take');
   assert.throws(()=>session.step(),/live play paused/);
   assert.throws(()=>session.placeOpening(),/original tick zero/);
   const first=session.advanceRestart();
   assert.equal(first.tick,1);assert.equal(first.playedTicks,0);
   assert.equal(first.matchAuthority,false);
   assert.equal(first.officialMatchResult,null);
  }finally{session.dispose();}
 }
});


// Native observed frames, not two copies of a pure helper. Different
// contexts are permitted different targets, contacts and accepted intents;
// compare the same law at their actual pre-step state, and retain all
// physical separation assertions even when the intent is not ordinary running.
async function verifyLocomotion(launch,marker){
 const R=await initializeRapier(rapier),failures=[],counts={movement:0,reduced:0,fullField:0},intensities=new Set();
 const near=(a,b,label)=>assert.ok(Math.abs(a-b)<=1e-7,label+': '+a+' vs '+b);
 const frames=s=>s.observedMovementPlayers??s.players;
 const touched=(s,id)=>{
  const body=s.smallSidedNativeBodyGuard??s.body;
  return !!body&&(body.lowerLegBallContacts?.includes(id)||body.nativeOpposingTorsoPairs?.some(pair=>pair.split('|').includes(id)));
 };
 let passed=0;
 for(const key of [...MODERN_LAB_SELECTIONS,'full-field-native'])for(const side of ['home','away']){
  let session;
  const isMovement=key.startsWith('movement:'),fullField=key==='full-field-native';
  const family=isMovement?'movement':fullField?'fullField':'reduced';
  let ticks=0,lawSamples=0;
  try{
   const variantIndex=isMovement?0:side==='home'?0:1;
   const d=describeModernScenario(key,{side,variantIndex});
   session=launch(R,d);
   let prior=session.snapshot();
   const active=new Set(isMovement?[prior.focusId]:fullField?prior.activeIds:prior.smallSidedParticipants);
   assert.ok(active.size>0);
   if(fullField)assert.equal(active.size,22);
   for(let n=0;n<60;n++){
    if(fullField&&!['first-half','second-half'].includes(prior.phase))break;
    const intent=d.intent.carryMovement===null?null:carryMovementLabIntent(d.intent.carryMovement,side,n);
    const current=intent?session.step(intent):session.step();
    const previousPlayers=frames(prior),players=frames(current),actors=players.filter(p=>active.has(p.id));
    assert.equal(actors.length,active.size);
    assert.equal(current.physicsTick??current.tick,n+1);
    for(const p of players){
     const old=previousPlayers.find(q=>q.id===p.id);
     assert.ok(old);
     if(!active.has(p.id)){
      for(const field of ['x','y','vx','vy','facingRad'])assert.equal(p[field],old[field],key+' inactive '+p.id+' '+field);
      continue;
     }
     assert.ok([p.x,p.y,p.vx,p.vy,p.facingRad].every(Number.isFinite));
     assert.ok(Math.hypot(p.vx,p.vy)<=PLAYER_MAX_SPEED_MPS+1e-5);
     assert.ok(p.blockedBy==null||active.has(p.blockedBy),key+' phantom blocker '+p.blockedBy);
     for(const q of actors)if(q.id>p.id)
      assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>=PLAYER_MIN_SEPARATION_M-1e-5,key+' active pair '+p.id+' '+q.id);
     const decision=(current.smallSidedMovementDecisions??current.decisions??[]).find(q=>q.id===p.id);
     const running=isMovement?runningLabIntent(d.fixtureId,side,n):
      decision?.runningIntensity&&!decision.goalMouthBodyLimitM?{intensity:decision.runningIntensity,target:decision.target}:null;
     // Shoe/solver correction is legitimate, but is NOT free locomotion.
     if(!running||p.blockedBy!=null||touched(prior,p.id)||touched(current,p.id))continue;
     const limits=referenceRunningLimits(running.intensity,PLAYER_KINEMATIC_LIMITS);
     const expected=advanceFreePlayerKinematics(old,running.target,limits);
     for(const field of ['x','y','vx','vy'])near(p[field],expected[field],key+' '+side+' '+p.id+' tick '+(n+1)+' '+field);
     if(isMovement)near(p.facingRad,advancePlayerOrientation(old.facingRad,expected.vx,expected.vy,limits),key+' facing');
     else assert.ok(Math.abs(Math.atan2(Math.sin(p.facingRad-old.facingRad),Math.cos(p.facingRad-old.facingRad)))<=limits.turnRate*limits.dt+1e-7);
     counts[family]++;lawSamples++;intensities.add(running.intensity);
    }
    ticks++;prior=current;
   }
   assert.ok(ticks>0);
   passed++;
   console.log(marker+'_PAIR '+JSON.stringify({key,side,ticks,lawSamples,active:active.size,status:'PASS'}));
  }catch(error){
   const row={key,side,ticks,lawSamples,error:String(error.message).slice(0,1000)};failures.push(row);
   console.log(marker+'_PAIR '+JSON.stringify({...row,status:'FAIL'}));
  }finally{session?.dispose();}
 }
 console.log(marker+'_TOTALS '+JSON.stringify({expected:102,passed,failed:failures.length,counts,intensities:[...intensities].sort()}));
 assert.deepEqual(failures,[]);assert.equal(passed,102);
 for(const family of Object.keys(counts))assert.ok(counts[family]>0,'Actual ordinary locomotion witness required for '+family);
 assert.deepEqual([...intensities].sort(),['moderate','slow','sprint']);
}
test('SE-04A B.73 native active separation and ordinary locomotion law',{timeout:240000},()=>verifyLocomotion(createB73ScenarioSession,'SE_04A_NATIVE'));
test('UNI-01 modern native active separation and ordinary locomotion law',{timeout:240000},()=>verifyLocomotion(createUNI01ScenarioSession,'UNI_01_LOCOMOTION'));

// Replay original, read-only native observations through the actual shared
// delivery planner on different active-roster projections. No fabricated
// delivery, impulse, player placement, or equivalence claim for physics.
test('SE-04B.7 original native ground and named aerial delivery intents are roster-invariant under matched observations and permissions',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier),sizes=[2,4,6,22],totals={ground:0,aerial:0,negative:0},rows=[];
 const cases=[...['home','away'].flatMap(side=>[{id:'pass-pair',side,kind:'ground',collective:false},{id:'header-pair',side,kind:'aerial',collective:true}]),
  {id:'overload-2v1',side:'away',kind:'ground',collective:true}];
 for(const {id,side,kind,collective} of cases){
  const moving=id==='pass-pair';
  const lab=createControlledActionLab(R,id,{shotSide:side,variantIndex:0,movingGroundReceiver:moving,
   bodyGuardEnabled:collective,collectiveApproaches:collective,groundLeadEnabled:kind==='ground'});
  try{
   const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{movingGroundReceiver:moving});
   const counts={native:0,ground:0,aerial:0,negative:0,bySize:Object.fromEntries(sizes.map(n=>[n,0]))};
   const actualIds=new Set(fixture.activeIds);
   let prior=lab.snapshot();
   for(let i=0;i<520;i++){
    const players=prior.observedMovementPlayers;
    const groundReceipt=lab.groundLeadDeliverySnapshot();
    const control=prior.collectiveControl??null;
    const delivery=kind==='ground'?groundReceipt:control?.delivery;
    const sourceId=kind==='ground'?delivery?.actorId:delivery?.playerId;
    const recipientId=delivery?.recipientId;
    const {defensiveMask,aerialSurfaces,crossSurface}=resolveLabMovementPolicy(fixture,{boundNativeFundamentals:prior.allowedFundamentals,collective});
    const bp=prior.ball.position;
    const input={collective,collectiveControl:control,priorGroundLeadDelivery:groundReceipt,tick:prior.physicsTick,
     ball:{x:Math.max(-52.5,Math.min(52.5,bp.x)),y:Math.max(-34,Math.min(34,bp.y))},
     ballPosition:bp,realBallVelocity:prior.ball.velocity,defensiveMask,aerialSurfaces,crossSurface,attackPolarity:1,limits:PLAYER_KINEMATIC_LIMITS};
    const original=observeNativeDeliveryMovement({...input,perception:observeActiveMovementParticipants(players,actualIds)});
    const next=lab.step();
    const observed=next.smallSidedMovementDecisions?.find(d=>d.id===recipientId);
    const plan=original.plans[recipientId];
    const expectedKind=kind==='ground'?'ground-receive-approach':'aerial-approach';
    const namedAerial=kind==='aerial'&&control?.kind==='loose'&&delivery?.kind==='cross'&&plan?.plan?.etaS===undefined;
    if(sourceId&&recipientId&&sourceId!==recipientId&&actualIds.has(sourceId)&&actualIds.has(recipientId)&&
       (kind==='ground'&&groundReceipt?.actualPhysicsImpulseApplied===true||namedAerial)&&
       plan?.kind===expectedKind&&observed?.kind===expectedKind&&
       plan.plan.target.x===observed.target.x&&plan.plan.target.y===observed.target.y){
     assert.equal(next.physicsTick,prior.physicsTick+1);
     if(kind==='ground')assert.deepEqual(observed.groundLeadApproach,plan.plan);
     const required=[sourceId,recipientId];
     const extras=players.map(p=>p.id).filter(k=>!required.includes(k));
     // These are alternative projections of the actual canonical slot
     // observations, not claims that inactive bodies were physically live.
     for(const size of sizes){
      const ids=new Set([...required,...extras.slice(0,size-2)]);
      assert.equal(ids.size,size);
      const replay=observeNativeDeliveryMovement({...input,perception:observeActiveMovementParticipants(players,ids)});
      assert.deepEqual(replay.plans[recipientId],plan,id+' '+side+' '+size+' '+prior.physicsTick);
      if(kind==='ground')assert.deepEqual(replay.facing.get(recipientId),original.facing.get(recipientId));
      counts[kind]++;counts.bySize[size]++;
     }
     if(kind==='ground'){
      const excluded=observeNativeDeliveryMovement({...input,perception:observeActiveMovementParticipants(players,new Set([recipientId]))});
      assert.notEqual(excluded.plans[recipientId]?.kind,'ground-receive-approach');
      assert.equal(excluded.facing.has(recipientId),false);counts.negative++;
     }else{
      const excluded=observeNativeDeliveryMovement({...input,perception:observeActiveMovementParticipants(players,new Set([sourceId]))});
      assert.equal(excluded.plans[recipientId],undefined);counts.negative++;
     }
     counts.native++;
    }
    prior=next;
    if(next.refereeEvidence?.lastEvent)break;
   }
   assert.ok(counts.native>0,id+' '+side+' requires observed live selected intent');
   assert.ok(sizes.every(n=>counts.bySize[n]===counts.native));
   rows.push({id,side,kind,...counts,status:'PASS'});
   for(const k of Object.keys(totals))totals[k]+=counts[k];
   console.log('SE_04B_NATIVE_ROSTER_PAIR '+JSON.stringify(rows.at(-1)));
  }finally{lab.dispose();}
 }
 assert.equal(rows.length,5);assert.ok(totals.ground>0&&totals.aerial>0&&totals.negative>0);
 console.log('SE_04B_NATIVE_ROSTER_TOTALS '+JSON.stringify({pairs:rows.length,...totals,sizes,status:'PASS'}));
});

 
test('SE-04B.8 native aerial movement has one fixture-free geometry owner',()=>{
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 const aerial=read('native-aerial-movement.mjs'),delivery=read('native-delivery-movement.mjs'),lab=read('small-sided-lab-scenarios.mjs');
 for(const name of ['planNativeAerialContest','planNativePermittedAerialContest','planNativeDescendingDeliveryTarget']){
  assert.ok(aerial.includes('export function '+name+'('));
  assert.ok(!lab.includes('function '+name+'('));
 }
 assert.ok(delivery.includes("from './native-aerial-movement.mjs'"));
 assert.ok(!delivery.includes('small-sided-lab-scenarios.mjs'));
 assert.ok(!aerial.includes('small-sided-lab-scenarios.mjs'));
});

// Two independently constructed, simultaneously live worlds per comparison.
// Use only each world's own pre-step ball, provenance, active bodies and mask.
// This checks the same proposal law at native observations, not equality
// of trajectories when physical inputs differ. Unmatched observations and
// missing witness categories remain explicit; no injected receipt or pose.
test('SE-04B.8 independent native delivery contexts preserve their own observed proposal law',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 const specs=[
  {id:'pass-pair',side:'away',kind:'ground',collective:false,required:true},
  {id:'overload-2v1',side:'away',kind:'ground',collective:true,required:true},
  {id:'header-pair',side:'home',kind:'aerial',collective:true,required:true},
  {id:'keeper-high-cross',side:'home',kind:'aerial',collective:true,required:false}
 ];
 const contexts=[];
 try{
  for(const spec of specs){
   const moving=spec.id==='pass-pair';
   const fixture=smallSidedSetup(spec.id,spec.side,INITIAL_PLAYERS,{movingGroundReceiver:moving});
   const lab=createControlledActionLab(R,spec.id,{shotSide:spec.side,variantIndex:0,movingGroundReceiver:moving,
    bodyGuardEnabled:spec.collective,collectiveApproaches:spec.collective,groundLeadEnabled:spec.kind==='ground'});
   contexts.push({...spec,lab,fixture,active:new Set(fixture.activeIds),prior:lab.snapshot(),ticks:0,witnesses:0,negative:0,done:false});
  }
  assert.equal(new Set(contexts.map(c=>c.lab)).size,4);
  assert.notEqual(contexts[0].active.size,contexts[1].active.size);
  assert.notEqual(contexts[2].active.size,contexts[3].active.size);
  const seen=new Map(),matches={ground:0,aerial:0};
  for(let n=0;n<520;n++)for(const c of contexts){
   if(c.done)continue;
   const {prior,lab,fixture,active,collective,kind}=c,players=prior.observedMovementPlayers;
   const ground=lab.groundLeadDeliverySnapshot(),control=prior.collectiveControl??null;
   const receipt=kind==='ground'?ground:control?.delivery;
   const actor=kind==='ground'?receipt?.actorId:receipt?.playerId,recipient=receipt?.recipientId;
   const bp=prior.ball.position,v=prior.ball.velocity;
   const policy=resolveLabMovementPolicy(fixture,{boundNativeFundamentals:prior.allowedFundamentals,collective});
   const input={collective,collectiveControl:control,priorGroundLeadDelivery:ground,tick:prior.physicsTick,
    ball:{x:Math.max(-52.5,Math.min(52.5,bp.x)),y:Math.max(-34,Math.min(34,bp.y))},
    ballPosition:bp,realBallVelocity:v,...policy,attackPolarity:1,limits:PLAYER_KINEMATIC_LIMITS};
   const perception=observeActiveMovementParticipants(players,active);
   const plans=observeNativeDeliveryMovement({...input,perception});
   const next=lab.step();
   assert.equal(next.physicsTick,prior.physicsTick+1);
   c.ticks++;c.prior=next;c.done=!!next.refereeEvidence?.lastEvent;
   const decision=next.smallSidedMovementDecisions?.find(d=>d.id===recipient);
   const selected=plans.plans[recipient];
   const expectedKind=kind==='ground'?'ground-receive-approach':'aerial-approach';
   if(!actor||!recipient||actor===recipient||!active.has(actor)||!active.has(recipient)||
      !(kind==='ground'?ground?.actualPhysicsImpulseApplied===true:control?.kind==='loose'&&receipt?.kind==='cross'&&selected?.plan?.etaS===undefined)||
      selected?.kind!==expectedKind||decision?.kind!==expectedKind)continue;
   assert.deepEqual(decision.target,selected.plan.target);
   if(kind==='ground')assert.deepEqual(decision.groundLeadApproach,selected.plan);
   c.witnesses++;
   const excluded=observeNativeDeliveryMovement({...input,perception:observeActiveMovementParticipants(players,new Set([kind==='ground'?recipient:actor]))});
   assert.notEqual(excluded.plans[recipient]?.kind,expectedKind);
   c.negative++;
   // Match only the inputs consumed by the selected named proposal,
   // AFTER the real-world permission, recovery and recipient gates pass.
   // Free aerial contests and defensive competition are not included.
   // The ground observer's source is an identity/team gate; its recipient
   // state and authenticated delivery are actual planner inputs.
   const key=JSON.stringify(kind==='ground'?
    {kind,delivery:ground,tick:prior.physicsTick,ball:bp,velocity:v,receiver:perception.find(recipient,receipt.team),limits:PLAYER_KINEMATIC_LIMITS}:
    {kind,ball:input.ball,z:bp.z,velocity:v,mask:policy.defensiveMask,surfaces:policy.aerialSurfaces,crossSurface:policy.crossSurface});
   const priorWitness=seen.get(key);
   if(priorWitness&&priorWitness.id!==c.id){
    assert.deepEqual(selected,priorWitness.selected);matches[kind]++;
   }else if(!priorWitness)seen.set(key,{id:c.id,selected});
  }
  const rows=contexts.map(({id,side,kind,active,ticks,witnesses,negative,required})=>({id,side,kind,active:active.size,ticks,witnesses,negative,required,status:'PASS'}));
  for(const row of rows){
   assert.ok(row.ticks>0);
   if(row.required)assert.ok(row.witnesses>0,row.id+' requires genuine native selected delivery');
   assert.equal(row.negative,row.witnesses);
   console.log('SE_04B_INDEPENDENT_CONTEXT '+JSON.stringify(row));
  }
  console.log('SE_04B_INDEPENDENT_TOTALS '+JSON.stringify({worlds:rows.length,ground:rows.filter(r=>r.kind==='ground').reduce((n,r)=>n+r.witnesses,0),aerial:rows.filter(r=>r.kind==='aerial').reduce((n,r)=>n+r.witnesses,0),negative:rows.reduce((n,r)=>n+r.negative,0),matchedInputs:matches,status:'PASS'}));
 }finally{for(const c of contexts)c.lab.dispose();}
});


// SE-04B.9: independent native collective/full-field discovery.
// The 11v11 variant mapping is the existing full-field setup's 3v3 seed,
// NOT a new fixture, placement override or restriction of its live policy.
// Separate worlds may legitimately choose different actions and routes.
// Compare only actual, matched inputs and explicitly count missing evidence.
const crossBatchDeliveryWitnesses=[];
const projectedDeliveryWitnesses=[];
async function auditIndependentLargeContexts(seeds,receiptPrefix,{certifiedBaseline=false,certifiedExtended=false,fullVariants=null}={}){
 const R=await initializeRapier(rapier),rows=[],seenDelivery=new Map(),seenMotion=new Map();
 const matches={ground:0,namedAerial:0,freeAerial:0,motion:0};
 const matchPairs=new Map();
 const observedReplay={ground:0,namedAerial:0,freeAerial:0};
 const near=(a,b,label)=>assert.ok(Math.abs(a-b)<=1e-7,label+': '+a+' vs '+b);
 const touched=(frame,id)=>{
  const body=frame.smallSidedNativeBodyGuard??frame.body;
  return !!body&&(body.lowerLegBallContacts?.includes(id)||body.nativeOpposingTorsoPairs?.some(pair=>pair.split('|').includes(id)));
 };
 const recordMatch=(map,key,candidate,kind,compare)=>{
  const old=map.get(key);
  if(!old){map.set(key,candidate);return false;}
  if(old.family===candidate.family)return false;
  compare(old.value,candidate.value);
  matches[kind]++;
  const pair=[old.family,candidate.family].sort().join('/')+' '+kind;
  matchPairs.set(pair,(matchPairs.get(pair)??0)+1);
  return true;
 };
 for(const side of ['home','away'])for(const seed of seeds){
  const fullVariant=fullVariants?fullVariants[seed-10]:2+3*seed;
  const specs=[{id:'duel-2v2',family:'2v2',variantIndex:seed},{id:'duel-3v3',family:'3v3',variantIndex:seed},{id:'full-field-native',family:'11v11',variantIndex:fullVariant}];
  const contexts=[];
  try{
   for(const spec of specs){
    const {id,family,variantIndex}=spec,full=family==='11v11';
    const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
    const lab=full?createNativeFullFieldSession(R,{side,variantIndex,groundLeadEnabled:true}):
     createControlledActionLab(R,id,{shotSide:side,variantIndex,bodyGuardEnabled:true,collectiveApproaches:true,groundLeadEnabled:true});
    const prior=lab.snapshot(),active=new Set(full?prior.activeIds:prior.smallSidedParticipants);
    assert.deepEqual([...active].sort(),[...fixture.activeIds].sort());
    assert.equal(active.size,full?22:family==='3v3'?7:5);
    contexts.push({...spec,full,fixture,lab,prior,active,done:false,ticks:0,actions:0,passes:0,crosses:0,ground:0,namedAerial:0,freeAerial:0,negative:0,nonSelected:0,otherAerial:0,motion:0,matched:0});
   }
   assert.equal(new Set(contexts.map(c=>c.lab)).size,3);
   // Observe the actual independently constructed local states at tick zero.
   // Shared fixture geometry does not imply shared subsequent physics.
   const reduced=contexts[1],larger=contexts[2];
   const p0=reduced.prior.observedMovementPlayers,p1=larger.prior.players;
   const state=p=>[p.x,p.y,p.vx,p.vy,p.facingRad];
   const equalInitial=[...reduced.active].filter(id=>JSON.stringify(state(p0.find(p=>p.id===id)))===JSON.stringify(state(p1.find(p=>p.id===id)))).length;
   const ballInitial=JSON.stringify([reduced.prior.ball.position,reduced.prior.ball.velocity])===JSON.stringify([larger.prior.ball.position,larger.prior.ball.velocity]);
   if(!fullVariants){assert.equal(equalInitial,reduced.active.size);assert.equal(ballInitial,true);}
   console.log(receiptPrefix+(fullVariants?'_INITIAL_GEOMETRY ':'_SHARED_GEOMETRY ')+JSON.stringify({side,seed,reducedVariant:seed,fullVariant,commonActors:reduced.active.size,equalInitial,ballInitial}));
   for(let n=0;n<600;n++)for(const c of contexts){
    if(c.done)continue;
    const {prior,full,lab,fixture,active,family}=c;
    const tick=full?prior.tick:prior.physicsTick;
    const players=full?prior.players:prior.observedMovementPlayers;
    const ground=lab.groundLeadDeliverySnapshot(),control=full?prior.control:prior.collectiveControl;
    const bp=prior.ball.position,v=prior.ball.velocity;
    const policy=resolveLabMovementPolicy(fixture,{boundNativeFundamentals:prior.allowedFundamentals,collective:true});
    const perception=observeActiveMovementParticipants(players,active);
    const input={collective:true,collectiveControl:control,priorGroundLeadDelivery:ground,tick,
     ball:{x:Math.max(-52.5,Math.min(52.5,bp.x)),y:Math.max(-34,Math.min(34,bp.y))},
     ballPosition:bp,realBallVelocity:v,...policy,attackPolarity:full?prior.attackPolarity:1,limits:PLAYER_KINEMATIC_LIMITS};
    const proposed=observeNativeDeliveryMovement({...input,perception});
    const next=lab.step(),current=full?next.players:next.observedMovementPlayers;
    const decisions=(full?next.decisions:next.smallSidedMovementDecisions)??[];
    assert.equal(full?next.tick:next.physicsTick,tick+1);
    assert.equal(full?next.officialPossession:next.officialMatchPossession,false);
    const action=next.action;
    if(action?.tick===tick+1&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true){
     c.actions++;if(action.action==='pass')c.passes++;if(action.action==='cross')c.crosses++;
    }
    for(const d of decisions){
     assert.ok(active.has(d.id),'decision for inactive participant');
     const p=players.find(p=>p.id===d.id),q=current.find(p=>p.id===d.id);
     assert.ok(p&&q);
     const proposal=proposed.plans[d.id];
     const beforeNegative=c.negative,beforeGround=c.ground,beforeNamed=c.namedAerial;
     if(d.kind==='ground-receive-approach'){
      assert.equal(proposal?.kind,'ground-receive-approach');
      assert.deepEqual(d.groundLeadApproach,proposal.plan);
      assert.deepEqual(d.target,proposal.plan.target);
      assert.equal(ground?.actualPhysicsImpulseApplied,true);
      assert.ok(active.has(ground.actorId)&&ground.recipientId===d.id);
      const negative=observeNativeDeliveryMovement({...input,perception:observeActiveMovementParticipants(players,new Set([...active].filter(id=>id!==ground.actorId)))});
      assert.notEqual(negative.plans[d.id]?.kind,'ground-receive-approach');
      c.ground++;c.negative++;
      const key=JSON.stringify({kind:'ground',delivery:ground,tick,ball:bp,velocity:v,receiver:perception.find(d.id,ground.team),limits:PLAYER_KINEMATIC_LIMITS});
      crossBatchDeliveryWitnesses.push({batch:receiptPrefix,family,kind:'ground',key,value:proposal});
      if(recordMatch(seenDelivery,key,{family,value:proposal},'ground',assert.deepEqual))c.matched++;
     }else if(d.kind==='aerial-approach'&&proposal?.kind==='aerial-approach'){
      // An earlier native recovery/duel destination can override a label.
      // Do not call that an equivalent selected target.
      if(d.target.x!==proposal.plan.target.x||d.target.y!==proposal.plan.target.y)c.otherAerial++;
      else{
       const delivery=control?.delivery;
       const named=control?.kind==='loose'&&delivery?.recipientId===d.id&&(delivery.kind==='cross'||delivery.lofted===true)&&proposal.plan.etaS===undefined;
       const kind=named?'namedAerial':'freeAerial';
       const negative=observeNativeDeliveryMovement({...input,perception:observeActiveMovementParticipants(players,new Set([...active].filter(id=>id!==d.id)))});
       assert.equal(negative.plans[d.id],undefined);
       c[kind]++;c.negative++;
       const key=JSON.stringify(named?
        {kind,ball:input.ball,z:bp.z,velocity:v,mask:policy.defensiveMask,surfaces:policy.aerialSurfaces,crossSurface:policy.crossSurface,deliveryKind:delivery.kind,lofted:delivery.lofted===true}:
        {kind,id:d.id,ball:bp,velocity:v,surfaces:policy.aerialSurfaces,control,players:perception.active});
       crossBatchDeliveryWitnesses.push({batch:receiptPrefix,family,kind,key,value:proposal});
       if(recordMatch(seenDelivery,key,{family,value:proposal},kind,assert.deepEqual))c.matched++;
      }
     }else if(proposal?.kind==='ground-receive-approach'||proposal?.kind==='aerial-approach')c.nonSelected++;
     // Counterfactual observation projection, never a new physical world.
     // Preserve the selected actor and all active authenticated delivery
     // participants; no new actors, geometry, impulses or contacts.
     if(c.negative>beforeNegative){
      const kind=c.ground>beforeGround?'ground':c.namedAerial>beforeNamed?'namedAerial':'freeAerial';
      const keep=new Set([d.id,ground?.actorId,ground?.recipientId,control?.delivery?.playerId,control?.delivery?.recipientId].filter(id=>active.has(id)));
      const projected=observeNativeDeliveryMovement({...input,perception:observeActiveMovementParticipants(players,keep)}).plans[d.id];
      // A projection may remove a relevant rival or source. Report any
      // changed proposal separately rather than assert false equivalence.
      projectedDeliveryWitnesses.push({family,kind,removed:active.size-keep.size,equal:JSON.stringify(projected)===JSON.stringify(proposal)});
     }
     // Replay only actual selected native delivery inputs from B.11 worlds.
     // Compacting the same active actor observations is not a second physical world.
     if(fullVariants&&c.negative>beforeNegative){
      const compact=observeActiveMovementParticipants(perception.active,active);
      assert.deepEqual(observeNativeDeliveryMovement({...input,perception:compact}),proposed);
      observedReplay[c.ground>beforeGround?'ground':c.namedAerial>beforeNamed?'namedAerial':'freeAerial']++;
     }
     // Independent local locomotion witness, not a delivery witness.
     // Compare only unblocked ordinary running on identical observed
     // actor state, target and capacity, excluding solver/body corrections.
     if(!d.runningIntensity||d.goalMouthBodyLimitM||q.blockedBy!=null||touched(prior,d.id)||touched(next,d.id))continue;
     const limits=referenceRunningLimits(d.runningIntensity,PLAYER_KINEMATIC_LIMITS);
     const expected=advanceFreePlayerKinematics(p,d.target,limits);
     for(const field of ['x','y','vx','vy'])near(q[field],expected[field],family+' '+side+' '+tick+' '+d.id+' '+field);
     c.motion++;
     const key=JSON.stringify({side,seed,tick,id:d.id,state:state(p),target:d.target,intensity:d.runningIntensity});
     const value=[q.x,q.y,q.vx,q.vy];
     if(recordMatch(seenMotion,key,{family,value},'motion',(a,b)=>a.forEach((v,i)=>near(v,b[i],'matched independent ordinary motion'))))c.matched++;
    }
    c.ticks++;c.prior=next;c.done=full?next.phase!=='first-half':!!next.refereeEvidence?.lastEvent;
   }
   for(const {id,family,variantIndex,active,ticks,actions,passes,crosses,ground,namedAerial,freeAerial,negative,nonSelected,otherAerial,motion,matched} of contexts){
    assert.ok(ticks>0);assert.equal(negative,ground+namedAerial+freeAerial);
    const row={id,family,side,seed,variantIndex,active:active.size,ticks,actions,passes,crosses,ground,namedAerial,freeAerial,negative,nonSelected,otherAerial,motion,matched,status:'PASS'};
    rows.push(row);console.log(receiptPrefix+'_LARGE_CONTEXT '+JSON.stringify(row));
   }
  }finally{for(const c of contexts)c.lab.dispose();}
 }
 assert.equal(rows.length,seeds.length*6);
 for(const family of ['2v2','3v3','11v11'])assert.ok(rows.some(r=>r.family===family&&r.motion>0),'native ordinary movement witness required: '+family);
 const totals=Object.fromEntries(['ticks','actions','passes','crosses','ground','namedAerial','freeAerial','negative','nonSelected','otherAerial','motion'].map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]));
 const byFamily=Object.fromEntries(['2v2','3v3','11v11'].map(f=>[f,Object.fromEntries(['ground','namedAerial','freeAerial','motion'].map(k=>[k,rows.filter(r=>r.family===f).reduce((n,r)=>n+r[k],0)]))]));
 if(certifiedBaseline){
  assert.equal(matches.ground,28,'preserve certified independent ground matches');
  assert.equal(matches.motion,4259,'preserve certified independent motion matches');
 }
 if(certifiedExtended){
  assert.equal(matches.motion,8337,'preserve certified B.10 independent motion matches');
  assert.equal(matches.ground,0);assert.equal(matches.namedAerial,0);assert.equal(matches.freeAerial,0);
  assert.equal(totals.motion,115776);assert.equal(totals.negative,363);
 }
 if(fullVariants){
  assert.deepEqual(observedReplay,{ground:totals.ground,namedAerial:totals.namedAerial,freeAerial:totals.freeAerial});
  console.log('SE_04B12_OBSERVED_REPLAY '+JSON.stringify({source:receiptPrefix,...observedReplay,independentWorldMatches:0,status:'PASS'}));
 }
 console.log(receiptPrefix+'_LARGE_TOTALS '+JSON.stringify({worlds:rows.length,...totals,byFamily,matchedInputs:matches,matchedPairs:Object.fromEntries(matchPairs),status:'PASS'}));
}

test('SE-04B.9 independent 2v2 3v3 and 11v11 native delivery and matched locomotion discovery',{timeout:240000},async()=>{
 await auditIndependentLargeContexts([0,1,2],'SE_04B',{certifiedBaseline:true});
});
test('SE-04B.10 remaining existing 2v2 3v3 and 11v11 shared-seed geometries',{timeout:240000},async()=>{
 await auditIndependentLargeContexts([3,4,5,6,7,8,9],'SE_04B10',{certifiedExtended:true});
});
test('SE-04B.10 live team and collective goalkeeper geometry has no fixture dependency',async()=>{
 const native=await import('../src/native-team-movement.mjs');
 const compatibility=await import('../src/small-sided-lab-scenarios.mjs');
 for(const name of ['planNativeSupport','planNativeDefense','planNativeFootballMovement','planCollectiveSupport','planCollectiveDefense','planCollectiveApproaches','planNativeKeeperHighIntercept','planNativeKeeperCloseDown','NATIVE_HIGH_HAND_MAX_Z'])
  assert.equal(compatibility[name],native[name]);
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 const leaf=read('native-team-movement.mjs'),mover=read('player-movement.mjs'),lab=read('small-sided-lab-scenarios.mjs');
 assert.ok(!leaf.includes('small-sided-lab-scenarios.mjs'));
 assert.ok(!leaf.includes('fixture.')&&!leaf.includes('fixture?.'));
 for(const name of ['planNativeSupport','planNativeDefense','planNativeFootballMovement','planNativeKeeperHighIntercept','planNativeKeeperCloseDown']){
  assert.ok(leaf.includes('export function '+name+'('));
  assert.ok(!lab.includes('function '+name+'('));
 }
 assert.ok(mover.includes("import {planNativeFootballMovement,resolveNativeCollectiveKeeperIntent} from './native-team-movement.mjs'"));
 console.log('SE_04B10_NATIVE_TEAM_BOUNDARY '+JSON.stringify({geometryOwners:5,collectiveKeeperOwner:1,compatibilityExports:9,status:'PASS'}));
});


// All remaining existing native fixture variants. These geometries are
// intentionally NOT claimed to be shared; match only actually identical
// consumed inputs. No new placement or altered live policy is introduced.
const remainingFullVariants=[0,1,3,4,6,7,9,10,12,13,15,16,18,19,21,22,24,25,27,28];
test('SE-04B.11 remaining native variants 10–19 across independent families',{timeout:240000},async()=>{
 await auditIndependentLargeContexts(Array.from({length:10},(_,i)=>10+i),'SE_04B11A',{fullVariants:remainingFullVariants});
});
test('SE-04B.11 remaining native variants 20–29 across independent families',{timeout:240000},async()=>{
 await auditIndependentLargeContexts(Array.from({length:10},(_,i)=>20+i),'SE_04B11B',{fullVariants:remainingFullVariants});
});
test('SE-04B.11 native receipt priority and carry metadata are independent of fixture labels',async()=>{
 const {selectNativeMovementReceiptKind,resolveNativeCarryReceiptPhase}=await import('../src/native-movement-receipts.mjs');
 const target=Object.freeze({x:1,y:2}),copy=Object.freeze({...target});
 const categories=[null,'block','interception','aerial-approach','ground-receive-approach','other'];
 let receipts=0,carry=0;
 for(const role of ['goalkeeper','forward'])for(const collective of [null,{}, {p:{kind:'support-run'}}])
 for(const gettingUp of [false,true])for(const shoulder of [null,{}])for(const slide of [null,{phase:'slide'},{phase:'recovery'}])
 for(const category of categories)for(const chosen of [target,copy])for(const openCarry of [null,{phase:'approach'}])for(const opposedCarry of [null,{phase:'opposed'}]){
  const player={id:'p',role},delivery=category?{kind:category,plan:{target}}:null;
  const expected=(collective&&player.role==='goalkeeper'?'goalkeeping':null)??(collective?.[player.id]&&(gettingUp?'getting-up':shoulder?'shoulder-challenge':slide?.phase==='slide'?'press-ball':null)||null)??(delivery?.kind==='block'?'block-shot':delivery?.kind==='interception'?'intercept-ball':delivery?.kind==='aerial-approach'?'aerial-approach':delivery?.kind==='ground-receive-approach'&&chosen===delivery.plan.target?'ground-receive-approach':null)??(openCarry||opposedCarry?'carry-ball':null)??collective?.[player.id]?.kind??null;
  assert.equal(selectNativeMovementReceiptKind({player,collective,gettingUp,shoulder,slide,delivery,target:chosen,openCarry,opposedCarry}),expected);receipts++;
 }
 for(const openCarry of [null,{}, {phase:'approach'}, {phase:'carry',carryIntent:{}}])
 for(const opposedCarry of [null,{}, {phase:'opposed'}]){
  assert.deepEqual(resolveNativeCarryReceiptPhase({openCarry,opposedCarry}),openCarry?{carryPhase:openCarry.phase}:opposedCarry?{carryPhase:opposedCarry.phase}:{});carry++;
 }
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 assert.ok(!read('native-movement-receipts.mjs').includes('small-sided-lab-scenarios.mjs'));
 assert.ok(read('player-movement.mjs').includes("import {selectNativeMovementReceiptKind,resolveNativeCarryReceiptPhase} from './native-movement-receipts.mjs'"));
 console.log('SE_04B11_NATIVE_RECEIPT_BOUNDARY '+JSON.stringify({receipts,carry,status:'PASS'}));
});

// SE-04B.12: the mover keeps native selection, while legacy fallback
// classification and fixture keeper geometry are session-owned callbacks.
test('SE-04B.12 legacy fallback callbacks are bound to an authenticated movement session',async()=>{
 const compatibility=await import('../src/small-sided-lab-scenarios.mjs');
 const {createSmallSidedMovementSession,resolveNativeKeeperDestinationIntent,resolveLabMovementReceiptKind,resolveLabCarryReceiptPhase}=compatibility;
 let bindings=0,receipts=0,carry=0,keepers=0;
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29])for(const id of ['keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo']){
  const options={researchSmallSidedSituation:id,researchSmallSidedSide:side,researchSmallSidedVariantIndex:variantIndex};
  const binding=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
  const fixture=binding.fixture,players=fixture.staged;
  assert.ok(Object.isFrozen(binding));bindings++;
  for(const p of players.filter(p=>fixture.activeIds.includes(p.id))){
   for(const carrying of [false,true])for(const receivingApproach of [false,true]){
    const context={carrying,receivingApproach};
    assert.equal(binding.receiptKind(p,context),resolveLabMovementReceiptKind(fixture,p,context));receipts++;
   }
   const context={collective:false,players,ball:fixture.ball,ballPosition:fixture.ball,velocity:{x:0,y:0,z:0},baseline:()=>({x:0,y:0}),closeDown:false};
   assert.deepEqual(binding.keeperDestination(p,context),resolveNativeKeeperDestinationIntent(p,{...context,fixture}));keepers++;
  }
  for(const openCarry of [null,{phase:'approach'},{phase:'carry',carryIntent:{}}])for(const opposedCarry of [null,{phase:'opposed'}]){
   const context={collective:false,openCarry,opposedCarry,soloPhase:'approach',observeDribblePhase:()=>null};
   assert.deepEqual(binding.carryReceiptPhase(context),resolveLabCarryReceiptPhase(fixture,context));carry++;
  }
 }
 assert.equal(bindings,64);assert.equal(carry,384);assert.ok(receipts>0&&keepers>0);
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 for(const name of ['resolveNativeKeeperDestinationIntent','resolveLabMovementReceiptKind','resolveLabCarryReceiptPhase'])assert.ok(!source.includes(name));
 for(const name of ['keeperDestination','receiptKind','carryReceiptPhase'])assert.ok(source.includes('movementSession.'+name+'('));
 console.log('SE_04B12_SESSION_FALLBACK_BOUNDARY '+JSON.stringify({bindings,receipts,carry,keepers,status:'PASS'}));
});

// SE-04B.13: search across previously separate independent-world audit
// batches without relaxing the original exact consumed-input keys.
test('SE-04B.13 cross-batch independent delivery matching and native policy boundary',()=>{
 const byKind={ground:0,namedAerial:0,freeAerial:0},matched={ground:0,namedAerial:0,freeAerial:0};
 const pairs=new Map(),seen=new Map();
 for(const row of crossBatchDeliveryWitnesses){
  byKind[row.kind]++;
  const old=seen.get(row.key)??[];
  const other=old.find(w=>w.batch!==row.batch&&w.family!==row.family);
  if(other){
   assert.deepEqual(row.value,other.value);matched[row.kind]++;
   const pair=[row.family,other.family].sort().join('/')+' '+row.kind;
   pairs.set(pair,(pairs.get(pair)??0)+1);
  }
  if(!old.some(w=>w.batch===row.batch&&w.family===row.family))old.push(row);
  seen.set(row.key,old);
 }
 assert.deepEqual(byKind,{ground:557,namedAerial:710,freeAerial:207});
 assert.equal(crossBatchDeliveryWitnesses.length,1474);
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 const mover=read('player-movement.mjs'),mask=read('native-fundamental-mask.mjs');
 assert.ok(!mover.includes('resolveLabMovementPolicy'));
 assert.ok(mover.includes('movementSession.movementPolicy('));
 assert.ok(mover.includes('resolveNativeMovementPolicy('));
 assert.ok(!mask.includes('small-sided-lab-scenarios.mjs'));
 console.log('SE_04B13_CROSS_BATCH_DELIVERY '+JSON.stringify({observations:crossBatchDeliveryWitnesses.length,byKind,matched,pairs:Object.fromEntries(pairs),status:'PASS'}));
});

// SE-04B.14: explicit legacy configuration boundary, not a change to
// the existing mover's admitted option set or native numerical laws.
test('SE-04B.14 fixture option gate stays at the compatibility boundary',async()=>{
 const {hasInvalidSmallSidedMovementOptions}=await import('../src/small-sided-lab-scenarios.mjs');
 const {SOLO_CARRY_PHASES}=await import('../src/solo-carry-phases.mjs');
 let accepted=0,rejected=0;
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const base=(id,extra={})=>({researchSmallSidedSituation:id,researchSmallSidedSide:side,researchSmallSidedVariantIndex:variantIndex,...extra});
  const cases=[
   [base('pass-pair'),false],
   [base('pass-pair',{researchMovingGroundReceiver:true}),false],
   [base('shot-solo',{researchFirstTimeShot:true}),false],
   [base('duel-2v2',{researchCollectiveApproaches:true,researchSmallSidedBodyFeedback:true}),false],
   [base('carry-solo',{researchCarryRunwayStart:true}),false],
   [base('dribble-1v1',{researchShoulderStart:true,researchSmallSidedBodyFeedback:true}),false],
   [base('pass-pair',{researchMovingGroundReceiver:false}),true],
   [base('cross-pair',{researchMovingGroundReceiver:true}),true],
   [base('pass-pair',{researchInterceptionStart:true,researchMovingGroundReceiver:true}),true],
   [base('duel-2v2',{researchCollectiveApproaches:true}),true],
   [base('shot-solo',{researchCollectiveApproaches:true,researchSmallSidedBodyFeedback:true}),true],
   [base('pass-pair',{researchShoulderStart:true,researchSmallSidedBodyFeedback:true}),true],
   [base('pass-pair',{researchNativeFixedCarry:true}),true],
   [base('carry-solo',{researchNativeSoleBrakeTrial:true}),true],
   [base('shot-solo',{researchSoloCarryLockedPhase:'sprint'}),true],
   [{researchSmallSidedSide:side},true],
   [{researchSmallSidedSituation:'pass-pair'},true],
   [base('pass-pair',{researchArchiveObstacleCompatibility:false}),true],
   [base('carry-solo',{researchSoloSprintPursuitLeadM:0.3}),true],
   [base('pass-pair',{researchSmallSidedBodyFeedback:false}),true]
  ];
  for(const [options,invalid] of cases){
   assert.equal(hasInvalidSmallSidedMovementOptions(options,SOLO_CARRY_PHASES),invalid);
   if(invalid){assert.throws(()=>createPlayerMovement(options),TypeError);rejected++;}
   else{assert.ok(createPlayerMovement(options).snapshot());accepted++;}
  }
 }
 assert.equal(accepted,48);assert.equal(rejected,112);
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(!source.includes('supportsNativeOpenPlay'));
 assert.ok(source.includes('hasInvalidSmallSidedMovementOptions(options,SOLO_CARRY_PHASES,sessionBinding)'));
 console.log('SE_04B14_FIXTURE_OPTION_BOUNDARY '+JSON.stringify({accepted,rejected,status:'PASS'}));
});
test('SE-04B.14 observed native actor projection distinguishes stable and changed proposals',()=>{
 const totals={observations:0,reduced:0,stable:0,changed:0,unreduced:0};
 const byKind=Object.fromEntries(['ground','namedAerial','freeAerial'].map(k=>[k,{observations:0,reduced:0,stable:0,changed:0,unreduced:0}]));
 const byFamily=Object.fromEntries(['2v2','3v3','11v11'].map(k=>[k,{observations:0,reduced:0,stable:0,changed:0,unreduced:0}]));
 for(const row of projectedDeliveryWitnesses){
  for(const counts of [totals,byKind[row.kind],byFamily[row.family]]){
   counts.observations++;
   if(row.removed>0){counts.reduced++;counts[row.equal?'stable':'changed']++;}
   else{counts.unreduced++;assert.ok(row.equal);}
  }
 }
 assert.equal(totals.observations,1474);
 assert.equal(totals.reduced+totals.unreduced,totals.observations);
 assert.equal(totals.stable+totals.changed,totals.reduced);
 assert.deepEqual(Object.fromEntries(Object.entries(byKind).map(([k,v])=>[k,v.observations])),{ground:557,namedAerial:710,freeAerial:207});
 console.log('SE_04B14_OBSERVED_ACTOR_PROJECTION '+JSON.stringify({...totals,byKind,byFamily,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.15: explicit phase and identity translation, no invented physical
// witness. The second test consumes real prior-tick Rapier observations.
test('SE-04B.15 contested delivery request stays at the bound fixture boundary',async()=>{
 const {createSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 let accepted=0,closed=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<SMALL_SIDED_VARIANT_COUNT;variantIndex++){
  for(const block of [false,true]){
   const id=block?'defender-1v1':'pass-pair',key=block?'researchBlockStart':'researchInterceptionStart';
   const binding=createSmallSidedMovementSession({researchSmallSidedSituation:id,researchSmallSidedSide:side,
    researchSmallSidedVariantIndex:variantIndex,[key]:true},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
   const fixture=binding.fixture,players=fixture.staged,ballPosition=fixture.ball,ballVelocity={x:fixture.ball.vx,y:fixture.ball.vy,z:fixture.ball.vz};
   const allowedFundamentals=binding.movementPolicy({}).defensiveMask;
   for(const phase of block?[null,'ready','flight','blocked']:[null,'ready','flight','intercepted','collected','received']){
    const state=phase===null?null:{phase};
    const input={players,interceptionState:block?null:state,blockState:block?state:null,
     ballPosition,ballVelocity,attackPolarity:1,allowedFundamentals};
    const request=binding.defensiveDeliveryRequest(input);
    if(phase!=='flight'){assert.equal(request,null);closed++;continue;}
    const defender=players.find(p=>p.id===fixture.opponent+'-2'),attacker=players.find(p=>p.id===side+'-10'),
     recipient=players.find(p=>p.id===side+'-9');
    assert.deepEqual(request,{attacker,recipient,defender,ballPosition,ballVelocity,
     context:block?'shot':'pass',attackPolarity:1,allowedFundamentals});
    assert.equal(request.defender,defender);assert.equal(request.attacker,attacker);assert.equal(request.recipient,recipient);
    assert.equal(request.ballPosition,ballPosition);assert.equal(request.ballVelocity,ballVelocity);
    assert.equal(request.allowedFundamentals,allowedFundamentals);
    accepted++;
   }
  }
 }
 assert.equal(accepted,120);assert.equal(closed,480);
 const plain=createSmallSidedMovementSession({researchSmallSidedSituation:'pass-pair',researchSmallSidedSide:'home'},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
 assert.equal(plain.defensiveDeliveryRequest({interceptionState:{phase:'flight'},blockState:{phase:'flight'}}),null);
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(source.includes('movementSession?.defensiveDeliveryRequest('));
 assert.ok(source.includes('planNativeDefensiveIntervention(defensiveDeliveryRequest)'));
 console.log('SE_04B15_DEFENSIVE_REQUEST_BOUNDARY '+JSON.stringify({accepted,closed,ordinaryFixtureClosed:true,fixtureFree:true,status:'PASS'}));
});

test('SE-04B.15 real contested flight proposals use the same native selector',async()=>{
 const R=await initializeRapier(rapier);
 const {createSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 const {planNativeDefensiveIntervention}=await import('../src/isolated-dribble-touches.mjs');
 const byKind={pass:{worlds:0,flights:0,matched:0,selected:0},shot:{worlds:0,flights:0,matched:0,selected:0}};
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29])for(const block of [false,true]){
  const id=block?'defender-1v1':'pass-pair',profile=block?'block':'interception',key=block?'researchBlockStart':'researchInterceptionStart';
  const binding=createSmallSidedMovementSession({researchSmallSidedSituation:id,researchSmallSidedSide:side,
   researchSmallSidedVariantIndex:variantIndex,[key]:true},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
  const counts=byKind[block?'shot':'pass'],lab=createControlledActionLab(R,id,{shotSide:side,variantIndex,
   bodyGuardEnabled:block,duelTackleProfile:profile});
  counts.worlds++;
  try{
   let prior=lab.snapshot();
   for(let n=0;n<240;n++){
    const players=prior.observedMovementPlayers,ballPosition=prior.ball.position,ballVelocity=prior.ball.velocity;
    const allowedFundamentals=binding.movementPolicy({boundNativeFundamentals:prior.allowedFundamentals}).defensiveMask;
    const request=binding.defensiveDeliveryRequest({players,interceptionState:prior.interceptionAudit??null,
     blockState:prior.blockAudit??null,ballPosition,ballVelocity,attackPolarity:1,allowedFundamentals});
    const next=lab.step();assert.equal(next.physicsTick,prior.physicsTick+1);
    if(request!==null){
     counts.flights++;
     const plan=planNativeDefensiveIntervention(request);
     assert.deepEqual(next.defensiveDecision??null,plan?.decision??null);
     if(block)assert.deepEqual(next.blockApproach??null,plan?.decision?.kind==='block'?plan.block:null);
     else assert.deepEqual(next.interceptionApproach??null,plan?.decision?.kind==='interception'?plan.interception:null);
     counts.matched++;
     if(plan?.decision?.kind===(block?'block':'interception'))counts.selected++;
    }
    prior=next;
    const phase=(block?prior.blockAudit:prior.interceptionAudit)?.phase;
    if(phase!=='ready'&&phase!=='flight')break;
   }
  }finally{lab.dispose();}
 }
 for(const counts of Object.values(byKind)){assert.equal(counts.worlds,8);assert.ok(counts.flights>0);assert.equal(counts.matched,counts.flights);}
 console.log('SE_04B15_OBSERVED_DEFENSIVE_DELIVERY '+JSON.stringify({byKind,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.16: preserve the old fixture duty predicates exactly, without
// moving numerical kinematics or claiming independent-world equivalence.
test('SE-04B.16 legacy kinematic duty classification stays in the bound session',async()=>{
 const {createSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 let bindings=0,comparisons=0;
 const selected={recoveringDribbleBall:0,isolatedCarry:0,isolatedDuel:0,interceptionChase:0};
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const fixtures=[
   ...['keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo'].map(id=>[id,{}]),
   ['pass-pair',{researchInterceptionStart:true}],
   ['defender-1v1',{researchBlockStart:true,researchSmallSidedBodyFeedback:true}]
  ];
  for(const [id,extra] of fixtures){
   const binding=createSmallSidedMovementSession({researchSmallSidedSituation:id,researchSmallSidedSide:side,
    researchSmallSidedVariantIndex:variantIndex,...extra},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
   const fixture=binding.fixture,active=new Set(fixture.activeIds);
   assert.ok(Object.isFrozen(binding));assert.equal(fixture.staged.length,22);bindings++;
   for(const p of fixture.staged)for(const collective of [null,{}])
    for(const duelActors of [null,{attacker:{id:fixture.opponent+'-2'}}])
     for(const distance of [0.5,2]){
      const ball={x:p.x+distance,y:p.y};
      const expected={
       recoveringDribbleBall:!collective&&(fixture.id==='dribble-1v1'||fixture.id==='carry-solo')&&
        (duelActors?p.id===duelActors.attacker.id:p.id===fixture.side+'-10')&&Math.hypot(ball.x-p.x,ball.y-p.y)>1.5,
       isolatedCarry:!collective&&fixture.id==='carry-solo'&&active.has(p.id),
       isolatedDuel:!collective&&fixture.id==='dribble-1v1'&&active.has(p.id),
       interceptionChase:fixture.interceptionStart&&p.id===fixture.opponent+'-2'
      };
      const actual=binding.kinematicDuty(p,{collective,duelActors,ball});
      assert.deepEqual(actual,expected);comparisons++;
      for(const key of Object.keys(selected))if(actual[key])selected[key]++;
     }
  }
 }
 assert.equal(bindings,80);assert.equal(comparisons,14080);
 for(const count of Object.values(selected))assert.ok(count>0);
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(source.includes('movementSession?.kinematicDuty('));
 assert.ok(!source.includes("smallSided?.interceptionStart&&p.id===smallSided.opponent+'-2'"));
 assert.ok(!source.includes("const isolatedCarry=!collectiveApproaches"));
 assert.ok(!source.includes("const isolatedDuel=!collectiveApproaches"));
 console.log('SE_04B16_KINEMATIC_DUTY_BOUNDARY '+JSON.stringify({bindings,comparisons,selected,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.17: keep the two original keeper-facing fixture predicates
// separate; collective native role/active checks and turn caps stay owned by the mover.
test('SE-04B.17 legacy keeper facing and feedback duties stay separate in the bound session',async()=>{
 const {createSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 let bindings=0,comparisons=0;
 const selected={movement:0,feedback:0,blockMovementOnly:0};
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const fixtures=[
   ...['keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo'].map(id=>[id,{}]),
   ['pass-pair',{researchInterceptionStart:true}],
   ['defender-1v1',{researchBlockStart:true,researchSmallSidedBodyFeedback:true}]
  ];
  for(const [id,extra] of fixtures){
   const binding=createSmallSidedMovementSession({researchSmallSidedSituation:id,researchSmallSidedSide:side,
    researchSmallSidedVariantIndex:variantIndex,...extra},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
   const fixture=binding.fixture;
   assert.ok(Object.isFrozen(binding));assert.equal(fixture.staged.length,22);bindings++;
   for(const p of fixture.staged){
    const movement=(fixture.id==='keeper-1v1'||fixture.blockStart)&&p.id===fixture.opponent+'-1';
    const feedback=fixture.id==='keeper-1v1'&&p.id===fixture.opponent+'-1';
    assert.equal(binding.keeperFacingDuty(p),movement);comparisons++;
    assert.equal(binding.keeperFeedbackFacingDuty(p),feedback);comparisons++;
    if(movement)selected.movement++;
    if(feedback)selected.feedback++;
    if(movement&&!feedback){assert.equal(fixture.blockStart,true);selected.blockMovementOnly++;}
   }
  }
 }
 assert.equal(bindings,80);assert.equal(comparisons,3520);
 assert.deepEqual(selected,{movement:16,feedback:8,blockMovementOnly:8});
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(source.includes("collectiveApproaches?p.role==='goalkeeper'&&smallActive.has(p.id)"));
 assert.ok(source.includes("options.researchCollectiveApproaches===true&&p.role==='goalkeeper'"));
 assert.ok(source.includes('movementSession?.keeperFacingDuty(p)'));
 assert.ok(source.includes('movementSession?.keeperFeedbackFacingDuty(p)'));
 assert.ok(!source.includes("(smallSided?.id==='keeper-1v1'||smallSided?.blockStart)&&p.id===smallSided.opponent+'-1'"));
 assert.ok(!source.includes("smallSided.id==='keeper-1v1'&&p.id===smallSided.opponent+'-1'"));
 console.log('SE_04B17_KEEPER_FACING_BOUNDARY '+JSON.stringify({bindings,comparisons,selected,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.18: bind the original solo exercise actor without transferring
// movement/contact authority to the current ball controller.
test('SE-04B.18 solo carry identity belongs to the authenticated movement session',async()=>{
 const {createSmallSidedMovementSession,resolveSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 let bindings=0,comparisons=0,selected=0,closed=0;
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const fixtures=[
   ...['keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo'].map(id=>[id,{}]),
   ['pass-pair',{researchInterceptionStart:true}],
   ['defender-1v1',{researchBlockStart:true,researchSmallSidedBodyFeedback:true}]
  ];
  for(const [id,extra] of fixtures){
   const options={researchSmallSidedSituation:id,researchSmallSidedSide:side,
    researchSmallSidedVariantIndex:variantIndex,...extra};
   const binding=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
   const fixture=binding.fixture;
   assert.ok(Object.isFrozen(binding));assert.equal(fixture.staged.length,22);bindings++;
   assert.equal(resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),binding);
   assert.throws(()=>resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,{...binding}),/Matching canonical movement session binding required/);
   assert.throws(()=>resolveSmallSidedMovementSession({...options,researchSmallSidedSide:side==='home'?'away':'home'},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),/Matching canonical movement session binding required/);
   const expected=fixture.id==='carry-solo'?fixture.side+'-10':null;
   assert.equal(binding.soloCarryActorId,expected);
   if(expected===null)closed++;
   else assert.ok(fixture.activeIds.includes(expected));
   for(const p of fixture.staged){
    const legacySelected=fixture.id==='carry-solo'&&p.id===fixture.side+'-10';
    assert.equal(p.id===binding.soloCarryActorId,legacySelected);comparisons++;
    if(legacySelected)selected++;
   }
  }
 }
 assert.equal(bindings,80);assert.equal(comparisons,1760);assert.equal(selected,8);assert.equal(closed,72);
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(source.includes('const soloCarryActorId=movementSession?.soloCarryActorId??null;'));
 assert.match(source,/const explicitCarryActorId=modernBehavior\?resolveNativeCarryIntentActor\(\{intent:requestedCarry,\s*activeIds:smallSided\.activeIds,control:collectiveControl,players,allowedFundamentals:boundNativeFundamentals\}\):\s*requestedCarry\?soloCarryActorId:null;/);
 const {resolveNativeCarryIntentActor}=await import('../src/solo-carry-phases.mjs');
 const actor=INITIAL_PLAYERS.find(p=>p.id==='home-10'),rival=INITIAL_PLAYERS.find(p=>p.id==='away-2');
 const intent={phase:'control',heading:{x:1,y:0},stop:true};
 const args={intent,activeIds:[actor.id,rival.id],players:[actor,rival],allowedFundamentals:['carry'],
  control:{kind:'controlled',playerId:actor.id,officialPossession:false}};
 assert.equal(resolveNativeCarryIntentActor(args),actor.id);
 assert.throws(()=>resolveNativeCarryIntentActor({...args,control:{kind:'loose',officialPossession:false}}),TypeError);
 assert.ok(source.includes('const sprintPursuitRunner=soloCarryActorId!==null?'));
 assert.ok(source.includes('if(soloCarryActorId!==null){'));
 assert.ok(!source.includes("const explicitCarryActorId=requestedCarry?smallSided.side+'-10'"));
 assert.ok(!source.includes("const sprintPursuitRunner=smallSided?.id==='carry-solo'"));
 console.log('SE_04B18_SOLO_CARRY_ACTOR_BOUNDARY '+JSON.stringify({bindings,comparisons,selected,closed,forgedBindingsRejected:bindings,wrongSideBindingsRejected:bindings,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.19: fixture eligibility is not physical authority; keep the
// original live-ball and phase guards in the native mover.
test('SE-04B.19 fixture exercise eligibility belongs to the authenticated session',async()=>{
 const {createSmallSidedMovementSession,resolveSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 let bindings=0,comparisons=0,closed=0;
 const selected={block:0,interception:0,directedDribble:0,keeperDuel:0};
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const fixtures=[
   ...['keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo'].map(id=>[id,{}]),
   ['pass-pair',{researchInterceptionStart:true}],
   ['defender-1v1',{researchBlockStart:true,researchSmallSidedBodyFeedback:true}]
  ];
  for(const [id,extra] of fixtures){
   const options={researchSmallSidedSituation:id,researchSmallSidedSide:side,
    researchSmallSidedVariantIndex:variantIndex,...extra};
   const binding=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
   const fixture=binding.fixture,actual=binding.exerciseCapabilities;
   assert.ok(Object.isFrozen(binding));assert.ok(Object.isFrozen(actual));bindings++;
   assert.equal(resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),binding);
   assert.throws(()=>resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,{...binding,exerciseCapabilities:{block:true,interception:true,directedDribble:true,keeperDuel:true}}),/Matching canonical movement session binding required/);
   const expected={block:!!fixture.blockStart,interception:!!fixture.interceptionStart,
    directedDribble:fixture.id==='dribble-1v1',keeperDuel:fixture.id==='keeper-1v1'};
   for(const key of Object.keys(expected)){
    assert.equal(actual[key],expected[key]);comparisons++;
    if(actual[key])selected[key]++;else closed++;
   }
  }
 }
 assert.equal(bindings,80);assert.equal(comparisons,320);assert.equal(closed,288);
 assert.deepEqual(selected,{block:8,interception:8,directedDribble:8,keeperDuel:8});
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(source.includes("!exerciseCapabilities?.block||!realBallVelocity||!['ready','flight','blocked'].includes(blockState.phase)"));
 assert.ok(source.includes("!exerciseCapabilities?.interception||!realBallVelocity||!['ready','flight','intercepted','collected','received'].includes(interceptionState.phase)"));
 assert.ok(source.includes('directedDribble&&(!exerciseCapabilities?.directedDribble||'));
 assert.ok(source.includes('keeperCloseDown&&(!exerciseCapabilities?.keeperDuel||'));
 assert.ok(source.includes('priorKeeperRebound!==null&&(!exerciseCapabilities?.keeperDuel||'));
 assert.ok(source.includes('priorKeeperRebound.tick!==tick||priorKeeperRebound.reboundTick==null||'));
 assert.ok(!source.includes('blockState!==null&&(!smallSided?.blockStart||'));
 assert.ok(!source.includes('interceptionState!==null&&(!smallSided?.interceptionStart||'));
 console.log('SE_04B19_EXERCISE_CAPABILITY_BOUNDARY '+JSON.stringify({bindings,comparisons,selected,closed,forgedBindingsRejected:bindings,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.20: retain the original directed exercise inputs and keeper runner
// identity without giving a session authority over live movement or ownership.
test('SE-04B.20 directed exercise context belongs to the authenticated session',async()=>{
 const {createSmallSidedMovementSession,resolveSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 let bindings=0,comparisons=0,closed=0,forgedBindingsRejected=0,wrongSideBindingsRejected=0;
 const selected={directedDuel:0,keeperRunner:0};
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const fixtures=[
   ...['keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo'].map(id=>[id,{}]),
   ['pass-pair',{researchInterceptionStart:true}],
   ['defender-1v1',{researchBlockStart:true,researchSmallSidedBodyFeedback:true}]
  ];
  for(const [id,extra] of fixtures){
   const options={researchSmallSidedSituation:id,researchSmallSidedSide:side,
    researchSmallSidedVariantIndex:variantIndex,...extra};
   const binding=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
   const fixture=binding.fixture,context=binding.directedDuelContext;
   const directed=fixture.id==='dribble-1v1',keeper=fixture.id==='keeper-1v1';
   bindings++;
   assert.equal(resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),binding);
   assert.equal(context?.side??null,directed?fixture.side:null);comparisons++;
   assert.deepEqual(context?.activeIds??null,directed?fixture.activeIds:null);comparisons++;
   assert.equal(context?.variantIndex??null,directed?fixture.variantIndex:null);comparisons++;
   assert.equal(binding.keeperDuelRunnerId,keeper?fixture.side+'-10':null);comparisons++;
   if(directed){assert.ok(Object.isFrozen(context));assert.ok(Object.isFrozen(context.activeIds));selected.directedDuel++;}
   else{assert.equal(context,null);closed++;}
   if(keeper)selected.keeperRunner++;else closed++;
   assert.throws(()=>resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,{...binding,directedDuelContext:{side,activeIds:[],variantIndex},keeperDuelRunnerId:side+'-10'}),/Matching canonical movement session binding required/);forgedBindingsRejected++;
   assert.throws(()=>resolveSmallSidedMovementSession({...options,researchSmallSidedSide:side==='home'?'away':'home'},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),/Matching canonical movement session binding required/);wrongSideBindingsRejected++;
  }
 }
 assert.equal(bindings,80);assert.equal(comparisons,320);assert.equal(closed,144);
 assert.deepEqual(selected,{directedDuel:8,keeperRunner:8});
 assert.equal(forgedBindingsRejected,80);assert.equal(wrongSideBindingsRejected,80);
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(source.includes('resolveDuelActors(players,directedDuelContext.side,duelTransition,ball)'));
 for(const name of ['isDuelGettingUp','isShoulderCollecting','isSlideCollecting'])assert.ok(source.includes('directedDuelContext.activeIds.some(id=>'+name+'(duelTransition,id,tick+1))'));
 assert.ok(source.includes("phase:'attack',variantIndex:directedDuelContext.variantIndex"));
 assert.ok(source.includes('const runner=players.find(p=>p.id===keeperDuelRunnerId)'));
 assert.ok(source.includes('if(keeperCloseDown&&realBallVelocity&&!priorKeeperRebound&&!restartPlacement)'));
 assert.ok(!source.includes('resolveDuelActors(players,smallSided.side,duelTransition,ball)'));
 console.log('SE_04B20_DIRECTED_EXERCISE_CONTEXT_BOUNDARY '+JSON.stringify({bindings,comparisons,selected,closed,forgedBindingsRejected,wrongSideBindingsRejected,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.21: preserve world shape and solo compatibility independently of
// the original fixture identity, with all native restart guards retained.
test('SE-04B.21 world shape capabilities belong to the authenticated session',async()=>{
 const {createSmallSidedMovementSession,resolveSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 let bindings=0,comparisons=0,closed=0,forgedBindingsRejected=0,wrongSideBindingsRejected=0;
 let fullFieldGuardRejected=0,fullFieldSnapshots=0,soloSnapshots=0;
 const selected={fullField:0,soloCarry:0};
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const fixtures=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo'].map(id=>[id,{}]),
   ['pass-pair',{researchInterceptionStart:true}],
   ['defender-1v1',{researchBlockStart:true,researchSmallSidedBodyFeedback:true}]
  ];
  for(const [id,extra] of fixtures){
   const options={researchSmallSidedSituation:id,researchSmallSidedSide:side,
    researchSmallSidedVariantIndex:variantIndex,...extra};
   const binding=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
   const fixture=binding.fixture,actual=binding.worldCapabilities;
   const expected={fullField:!!fixture.fullField,soloCarry:fixture.id==='carry-solo'};
   assert.ok(Object.isFrozen(actual));bindings++;
   assert.equal(resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),binding);
   for(const key of Object.keys(expected)){
    assert.equal(actual[key],expected[key]);comparisons++;
    if(actual[key])selected[key]++;else closed++;
   }
   assert.throws(()=>resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,{...binding,worldCapabilities:{fullField:true,soloCarry:true}}),/Matching canonical movement session binding required/);forgedBindingsRejected++;
   assert.throws(()=>resolveSmallSidedMovementSession({...options,researchSmallSidedSide:side==='home'?'away':'home'},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),/Matching canonical movement session binding required/);wrongSideBindingsRejected++;
   if(expected.fullField){
    assert.throws(()=>createPlayerMovement(options,binding),/Full field requires native open play movement/);fullFieldGuardRejected++;
    const snap=createPlayerMovement({...options,researchCollectiveApproaches:true,researchSmallSidedBodyFeedback:true},binding).snapshot();
    assert.equal(snap.attackPolarity,1);assert.ok(Object.hasOwn(snap,'nativeHalfFormationPhase'));
    assert.ok(!Object.hasOwn(snap,'soloCarryPhase'));fullFieldSnapshots++;
   }
   if(expected.soloCarry){
    const snap=createPlayerMovement(options,binding).snapshot();
    assert.ok(Object.hasOwn(snap,'soloCarryPhase'));assert.ok(!Object.hasOwn(snap,'attackPolarity'));soloSnapshots++;
   }
  }
 }
 assert.equal(bindings,88);assert.equal(comparisons,176);assert.equal(closed,160);
 assert.deepEqual(selected,{fullField:8,soloCarry:8});
 assert.equal(forgedBindingsRejected,88);assert.equal(wrongSideBindingsRejected,88);
 assert.equal(fullFieldGuardRejected,8);assert.equal(fullFieldSnapshots,8);assert.equal(soloSnapshots,8);
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 const ordinary=createPlayerMovement().snapshot();
 assert.ok(!Object.hasOwn(ordinary,'soloCarryPhase'));assert.ok(!Object.hasOwn(ordinary,'attackPolarity'));
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(source.includes('smallActive&&(!archiveObstacleCompatibility||worldCapabilities?.soloCarry)?smallActive:null'));
 assert.ok(source.includes('attackPolarity!==1&&(!worldCapabilities?.fullField||options.researchCollectiveApproaches!==true||'));
 assert.ok(source.includes('restartPlacement!==null&&(!worldCapabilities?.fullField||options.researchCollectiveApproaches!==true||'));
 assert.ok(!source.includes('smallSided?.fullField'));
 console.log('SE_04B21_WORLD_CAPABILITY_BOUNDARY '+JSON.stringify({bindings,comparisons,selected,closed,forgedBindingsRejected,wrongSideBindingsRejected,fullFieldGuardRejected,fullFieldSnapshots,soloSnapshots,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.22: the mover receives only the authenticated original roster and
// staging, not a fixture descriptor. Physical feedback gates remain intact.
test('SE-04B.22 participant context belongs to the authenticated session',async()=>{
 const {createSmallSidedMovementSession,resolveSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 let bindings=0,rosterComparisons=0,stagingComparisons=0,snapshotComparisons=0;
 let forgedBindingsRejected=0,wrongSideBindingsRejected=0,wrongVariantBindingsRejected=0;
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const fixtures=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo'].map(id=>[id,{}]),
   ['pass-pair',{researchInterceptionStart:true}],
   ['defender-1v1',{researchBlockStart:true,researchSmallSidedBodyFeedback:true}]
  ];
  for(const [id,extra] of fixtures){
   const options={researchSmallSidedSituation:id,researchSmallSidedSide:side,
    researchSmallSidedVariantIndex:variantIndex,...extra};
   const binding=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
   const fixture=binding.fixture,context=binding.participantContext;
   assert.ok(Object.isFrozen(context));assert.ok(Object.isFrozen(context.activeIds));
   assert.ok(Object.isFrozen(context.staged));bindings++;
   assert.deepEqual(Object.keys(context),['activeIds','staged']);
   assert.equal(context.activeIds,fixture.activeIds);rosterComparisons++;
   assert.equal(context.staged,fixture.staged);stagingComparisons++;
   assert.equal(resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),binding);
   const moverOptions=fixture.fullField?{...options,researchCollectiveApproaches:true,researchSmallSidedBodyFeedback:true}:options;
   const snapshot=createPlayerMovement(moverOptions,binding).snapshot();
   assert.deepEqual(snapshot.players.map(p=>[p.id,p.x,p.y]),fixture.staged.map(p=>[p.id,p.x,p.y]));
   snapshotComparisons++;
   assert.throws(()=>resolveSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,{...binding,participantContext:{activeIds:[...context.activeIds].reverse(),staged:context.staged}}),/Matching canonical movement session binding required/);forgedBindingsRejected++;
   assert.throws(()=>resolveSmallSidedMovementSession({...options,researchSmallSidedSide:side==='home'?'away':'home'},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),/Matching canonical movement session binding required/);wrongSideBindingsRejected++;
   assert.throws(()=>resolveSmallSidedMovementSession({...options,researchSmallSidedVariantIndex:(variantIndex+1)%30},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,binding),/Matching canonical movement session binding required/);wrongVariantBindingsRejected++;
  }
 }
 assert.equal(bindings,88);assert.equal(rosterComparisons,88);assert.equal(stagingComparisons,88);assert.equal(snapshotComparisons,88);
 assert.equal(forgedBindingsRejected,88);assert.equal(wrongSideBindingsRejected,88);assert.equal(wrongVariantBindingsRejected,88);
 assert.equal(createSmallSidedMovementSession({},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS),null);
 assert.ok(!Object.hasOwn(createPlayerMovement().snapshot(),'smallSidedMovementDecisions'));
 const source=readFileSync(new URL('../src/player-movement.mjs',import.meta.url),'utf8');
 assert.ok(source.includes('const smallSided=movementSession?.participantContext??null;'));
 assert.ok(!source.includes('movementSession?.fixture'));
 console.log('SE_04B22_PARTICIPANT_CONTEXT_BOUNDARY '+JSON.stringify({bindings,rosterComparisons,stagingComparisons,snapshotComparisons,forgedBindingsRejected,wrongSideBindingsRejected,wrongVariantBindingsRejected,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.23: compare the physical construction policy to the original core
// expressions across grounded/aerial fixtures and ordinary unbound input.
// Configuration comparisons are not independent physical-world matches.
test('SE-04B.23 physical action policy is translated at the LAB boundary',async()=>{
 const {smallSidedSetup,resolveLabPhysicalActionPolicy,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const {nativeLabFundamentalMask,nativeLabAerialSequence,nativePermittedAerialSurfaces}=await import('../src/native-fundamental-mask.mjs');
 const fixtures=[null];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1'].map(id=>[id,{}]),
   ['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],
   ...AERIAL_LAB_SCENARIOS.map(d=>[d.id,{}])
  ];
  for(const [id,extra] of specs)fixtures.push(smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra}));
 }
 const policies=[{}, {collective:true}, {keeperSingleShot:true},
  ...['mixed','standing','sliding','shoulder','interception'].map(duelTackleProfile=>({directedDribble:true,duelTackleProfile}))];
 let configurations=0,comparisons=0,ordinaryConfigurations=0;
 for(const fixture of fixtures)for(const policy of policies){
  const {collective=false,keeperSingleShot=false,directedDribble=false,duelTackleProfile='mixed'}=policy;
  const mask=nativeLabFundamentalMask({id:fixture?.id,collective,interceptionStart:fixture?.interceptionStart,
   blockStart:fixture?.blockStart,keeperSingleShot,directedDribble,duelTackleProfile});
  const sequence=nativeLabAerialSequence(fixture??{});
  const restriction=fixture?.aerialSurface??'all';
  const surfaces=nativePermittedAerialSurfaces(mask,restriction,collective);
  const expected={nativeFundamentals:mask,aerialSequence:sequence,aerialRestriction:restriction,
   aerialSurfaces:surfaces,nativeAerialEnabled:surfaces.length>0,keeperSequence:sequence?.surface==='glove'?sequence:null};
  const actual=resolveLabPhysicalActionPolicy(fixture,policy);
  assert.ok(Object.isFrozen(actual));assert.ok(Object.isFrozen(actual.nativeFundamentals));assert.ok(Object.isFrozen(actual.aerialSurfaces));
  if(actual.aerialSequence!==null)assert.ok(Object.isFrozen(actual.aerialSequence));
  assert.deepEqual(Object.keys(actual),Object.keys(expected));
  for(const key of Object.keys(expected)){assert.deepEqual(actual[key],expected[key]);comparisons++;}
  configurations++;if(fixture===null)ordinaryConfigurations++;
 }
 assert.equal(fixtures.length,177);assert.equal(configurations,1416);assert.equal(comparisons,8496);assert.equal(ordinaryConfigurations,8);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('resolveLabPhysicalActionPolicy(smallSided,{'));
 assert.ok(core.includes('aerialEnabled:nativeAerialEnabled,aerialSurface:aerialRestriction,allowedFundamentals:nativeFundamentals'));
 for(const name of ['nativeLabFundamentalMask','nativeLabAerialSequence','nativePermittedAerialSurfaces'])assert.ok(!core.includes(name));
 console.log('SE_04B23_PHYSICAL_ACTION_POLICY_BOUNDARY '+JSON.stringify({fixtures:fixtures.length-1,configurations,comparisons,ordinaryConfigurations,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.24: preserve the entire original isolated executor configuration,
// including absence of optional fields and the original ordered identities.
test('SE-04B.24 isolated executor context is translated at the LAB boundary',async()=>{
 const {smallSidedSetup,resolveLabExecutorContext,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const fixtures=[null];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1'].map(id=>[id,{}]),
   ['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],
   ...AERIAL_LAB_SCENARIOS.map(d=>[d.id,{}])
  ];
  for(const [id,extra] of specs)fixtures.push(smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra}));
 }
 let configurations=0,comparisons=0,ordinaryConfigurations=0;
 for(const fixture of fixtures){
  const policies=[{}, {collective:true}, {autonomousCarry:true}, {directedDribble:true},
   {keeperSingleShot:fixture?.id==='keeper-1v1'}, {isolatedShotProfile:'tap-in'}, {firstTimeShot:true},
   {collective:true,autonomousCarry:true,directedDribble:true}];
  for(const policy of policies){
   const {keeperSingleShot=false,autonomousCarry=false,collective=false,directedDribble=false,
    isolatedShotProfile='power',firstTimeShot=false}=policy;
   const isolatedCarry=!collective&&(fixture?.id==='dribble-1v1'||fixture?.id==='carry-solo');
   const expected={
    keeperSingleShotSide:keeperSingleShot?fixture.side:null,blockShotSide:fixture?.blockStart?fixture.side:null,
    allowPhysicalCarry:autonomousCarry||isolatedCarry||collective||keeperSingleShot||
     (fixture?.variantIndex>0&&!['pass-pair','cross-pair','shot-solo'].includes(fixture.id)),
    ...(fixture?.id==='pass-pair'?(fixture.interceptionStart?{interceptionPassSide:fixture.side}:{isolatedPassSide:fixture.side}):{}),
    ...(fixture?.id==='cross-pair'?{isolatedCrossSide:fixture.side}:{}),
    ...(fixture?.id==='shot-solo'?{isolatedShotSide:fixture.side,isolatedShotProfile,firstTimeShot}:{}),
    ...(fixture?{activePlayerIds:fixture.activeIds}:{}),
    ...(isolatedCarry?{isolatedDribbleContext:{situationId:fixture.id,attackingSide:fixture.side,variantIndex:fixture.variantIndex,...(directedDribble?{directed:true}:{})}}:{}),
    ...(!collective&&fixture?.variantIndex>0&&!fixture.blockStart&&!['pass-pair','cross-pair','shot-solo'].includes(fixture.id)?{
     smallSidedDecisionContext:{situationId:fixture.id,variantIndex:fixture.variantIndex,attackingSide:fixture.side}}:{})
   };
   const actual=resolveLabExecutorContext(fixture,{...policy,isolatedCarry});
   assert.ok(Object.isFrozen(actual));
   assert.deepEqual(actual,expected);comparisons++;
   assert.deepEqual(Object.keys(actual),Object.keys(expected));comparisons++;
   assert.equal(actual.activePlayerIds,expected.activePlayerIds);comparisons++;
   assert.equal(actual.allowPhysicalCarry,expected.allowPhysicalCarry);comparisons++;
   for(const key of ['isolatedDribbleContext','smallSidedDecisionContext'])if(Object.hasOwn(actual,key))assert.ok(Object.isFrozen(actual[key]));
   configurations++;if(fixture===null)ordinaryConfigurations++;
  }
 }
 assert.equal(fixtures.length,177);assert.equal(configurations,1416);assert.equal(comparisons,5664);assert.equal(ordinaryConfigurations,8);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('...resolveLabExecutorContext(smallSided,{'));
 for(const key of ['keeperSingleShotSide:diagnosticKeeperSingleShot','allowPhysicalCarry:diagnosticAutonomousCarryEnabled','isolatedDribbleContext:Object.freeze','smallSidedDecisionContext:Object.freeze'])assert.ok(!core.includes(key));
 console.log('SE_04B24_EXECUTOR_CONTEXT_BOUNDARY '+JSON.stringify({fixtures:fixtures.length-1,configurations,comparisons,ordinaryConfigurations,independentWorldMatches:0,status:'PASS'}));
});

 // SE-04B.25: compare the original physical keeper construction roster and
 // per-controller scope, without treating construction as a contact witness.
test('SE-04B.25 keeper construction context is translated at the LAB boundary',async()=>{
 const {smallSidedSetup,resolveLabKeeperConstructionContext,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const fixtures=[null];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1'].map(id=>[id,{}]),
   ['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],
   ...AERIAL_LAB_SCENARIOS.map(d=>[d.id,{}])
  ];
  for(const [id,extra] of specs)fixtures.push(smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra}));
 }
 let configurations=0,comparisons=0,ordinaryConfigurations=0;
 for(const fixture of fixtures)for(const stagedPlayers of [INITIAL_PLAYERS,[...INITIAL_PLAYERS].reverse(),[]]){
  for(const bodyGuardEnabled of [false,true])for(const collective of [false,true]){
   if(!fixture&&bodyGuardEnabled)continue;
   const expected=bodyGuardEnabled?(collective?
    stagedPlayers.filter(p=>fixture.activeIds.includes(p.id)&&p.role==='goalkeeper'):
    (fixture?.id==='keeper-1v1'||fixture?.blockStart)?
     stagedPlayers.filter(p=>p.id===fixture.opponent+'-1'):[]):[];
   const expectedScope=expected.length&&collective?fixture.activeIds:null;
   const actual=resolveLabKeeperConstructionContext(fixture,stagedPlayers,{bodyGuardEnabled,collective});
   assert.ok(Object.isFrozen(actual));
   assert.deepEqual(actual.nativeKeeperActors,expected);comparisons++;
   assert.equal(actual.nativeKeeperActors.length,expected.length);comparisons++;
   assert.ok(actual.nativeKeeperActors.every((actor,index)=>actor===expected[index]));comparisons++;
   assert.equal(actual.nativeOpenPlayIds,expectedScope);comparisons++;
   configurations++;if(fixture===null)ordinaryConfigurations++;
  }
 }
 assert.equal(fixtures.length,177);assert.equal(configurations,2118);assert.equal(comparisons,8472);assert.equal(ordinaryConfigurations,6);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('resolveLabKeeperConstructionContext('));
 assert.ok(!core.includes('const nativeKeeperActors=smallBodyGuard?'));
 console.log('SE_04B25_KEEPER_CONSTRUCTION_BOUNDARY '+JSON.stringify({fixtures:fixtures.length-1,configurations,comparisons,ordinaryConfigurations,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.26: preserve observer construction arguments and disabled branches.
// These comparisons do not represent independent physical observations.
test('SE-04B.26 observer construction context is translated at the LAB boundary',async()=>{
 const {smallSidedSetup,resolveLabObserverConstructionContext,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const fixtures=[null];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1'].map(id=>[id,{}]),
   ['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],
   ...AERIAL_LAB_SCENARIOS.map(d=>[d.id,{}])
  ];
  for(const [id,extra] of specs)fixtures.push(smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra}));
 }
 let configurations=0,comparisons=0,ordinaryConfigurations=0;
 for(const fixture of fixtures)for(const stagedPlayers of [INITIAL_PLAYERS,[...INITIAL_PLAYERS].reverse(),[]]){
  for(const collective of [false,true])for(const directedDribble of [false,true]){
   if(!fixture&&(collective||directedDribble))continue;
   const expectedActive=collective?fixture.activeIds:undefined;
   const expectedOutfield=collective?stagedPlayers.filter(p=>fixture.activeIds.includes(p.id)&&p.role!=='goalkeeper').map(p=>p.id):undefined;
   const expectedSide=directedDribble?fixture.side:null;
   const expected={collectiveContext:collective?{activeIds:expectedActive,outfieldIds:expectedOutfield}:null,directedDuelSide:expectedSide};
   const actual=resolveLabObserverConstructionContext(fixture,stagedPlayers,{collective,directedDribble});
   assert.ok(Object.isFrozen(actual));
   if(actual.collectiveContext)assert.ok(Object.isFrozen(actual.collectiveContext));
   assert.deepEqual(actual,expected);comparisons++;
   assert.equal(actual.collectiveContext?.activeIds,expectedActive);comparisons++;
   assert.deepEqual(actual.collectiveContext?.outfieldIds,expectedOutfield);comparisons++;
   assert.equal(actual.directedDuelSide,expectedSide);comparisons++;
   configurations++;if(fixture===null)ordinaryConfigurations++;
  }
 }
 assert.throws(()=>resolveLabObserverConstructionContext(null,INITIAL_PLAYERS,{collective:true}),TypeError);
 assert.throws(()=>resolveLabObserverConstructionContext(null,INITIAL_PLAYERS,{directedDribble:true}),TypeError);
 assert.equal(fixtures.length,177);assert.equal(configurations,2115);assert.equal(comparisons,8460);assert.equal(ordinaryConfigurations,3);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('resolveLabObserverConstructionContext(smallSided,stagedShoes'));
 assert.ok(!core.includes('createNativeBallControlObserver(smallSided.activeIds'));
 assert.ok(!core.includes('createDribbleTransitionObserver(smallSided.side'));
 console.log('SE_04B26_OBSERVER_CONSTRUCTION_BOUNDARY '+JSON.stringify({fixtures:fixtures.length-1,configurations,comparisons,ordinaryConfigurations,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.27: compare the previous body guard constructor scope, not physics.
test('SE-04B.27 body guard construction scope is translated at the LAB boundary',async()=>{
 const {smallSidedSetup,resolveLabBodyGuardConstructionContext,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const fixtures=[null];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1'].map(id=>[id,{}]),
   ['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],
   ...AERIAL_LAB_SCENARIOS.map(d=>[d.id,{}])
  ];
  for(const [id,extra] of specs)fixtures.push(smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra}));
 }
 let configurations=0,comparisons=0,ordinaryConfigurations=0;
 for(const fixture of fixtures)for(const bodyGuardEnabled of [false,true]){
  if(!fixture&&bodyGuardEnabled)continue;
  const expected=bodyGuardEnabled?{activeIds:fixture.activeIds,fullFieldNative:fixture.fullField===true}:null;
  const actual=resolveLabBodyGuardConstructionContext(fixture,{bodyGuardEnabled});
  assert.deepEqual(actual,expected);comparisons++;
  assert.equal(actual?.activeIds,expected?.activeIds);comparisons++;
  assert.equal(actual?.fullFieldNative,expected?.fullFieldNative);comparisons++;
  if(actual)assert.ok(Object.isFrozen(actual));
  configurations++;if(fixture===null)ordinaryConfigurations++;
 }
 assert.throws(()=>resolveLabBodyGuardConstructionContext(null,{bodyGuardEnabled:true}),TypeError);
 assert.equal(fixtures.length,177);assert.equal(configurations,353);assert.equal(comparisons,1059);assert.equal(ordinaryConfigurations,1);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('resolveLabBodyGuardConstructionContext(smallSided,'));
 assert.ok(core.includes('stagedShoes,bodyGuardContext.activeIds,{'));
 assert.ok(core.includes('fullFieldNative:bodyGuardContext.fullFieldNative'));
 assert.ok(!core.includes('stagedShoes,smallSided.activeIds,{'));
 console.log('SE_04B27_BODY_GUARD_CONSTRUCTION_BOUNDARY '+JSON.stringify({fixtures:fixtures.length-1,configurations,comparisons,ordinaryConfigurations,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.28: compare the previous shoe constructor arguments, not physics.
test('SE-04B.28 shoe construction options are translated at the LAB boundary',async()=>{
 const {smallSidedSetup,resolveLabShoeConstructionContext,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const fixtures=[null];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1'].map(id=>[id,{}]),
   ['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],
   ...AERIAL_LAB_SCENARIOS.map(d=>[d.id,{}])
  ];
  for(const [id,extra] of specs)fixtures.push(smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra}));
 }
 const soloTuning={soloShoeWidthScale:1.1,soloShoeLengthScale:1.2,soloRecoveryStepScale:0.9,
  soloSprintCadenceScale:1.3,soloSprintLateralTrackScale:0.8,soloSprintActiveFootReleaseM:0.12};
 let configurations=0,comparisons=0,ordinaryConfigurations=0;
 for(const fixture of fixtures)for(const pairedShoeBridge of [false,true])for(const isolatedCarry of [false,true])
 for(const firstTimeShot of [false,true])for(const isolatedShotProfile of ['power','tap-in'])for(const directedDribble of [false,true]){
  const ballRadius=0.11,historicalCarryPhysics=directedDribble,intentDrivenSoloCarry=firstTimeShot;
  const options={pairedShoeBridge,isolatedCarry,firstTimeShot,isolatedShotProfile,directedDribble,
   ballRadius,historicalCarryPhysics,soloTuning,intentDrivenSoloCarry};
  if(!fixture&&(pairedShoeBridge||isolatedCarry||(firstTimeShot&&isolatedShotProfile!=='tap-in'))){
   assert.throws(()=>resolveLabShoeConstructionContext(fixture,options),TypeError);continue;
  }
  const expected={
   ...(pairedShoeBridge&&fixture.id==='carry-solo'?{pairedCarryReadoutId:fixture.side+'-10',
    soloShoeWidthScale:soloTuning.soloShoeWidthScale,soloShoeLengthScale:soloTuning.soloShoeLengthScale,
    soloRecoveryStepScale:soloTuning.soloRecoveryStepScale,soloSprintCadenceScale:soloTuning.soloSprintCadenceScale,
    soloSprintLateralTrackScale:soloTuning.soloSprintLateralTrackScale,soloSprintActiveFootReleaseM:soloTuning.soloSprintActiveFootReleaseM}:{}),
   ...(fixture?{activePlayerIds:fixture.activeIds,fullFieldNative:fixture.fullField===true}:{}),
   ...(firstTimeShot&&isolatedShotProfile!=='tap-in'?{firstTimeShotReleaseId:fixture.side+'-10'}:{}),
   ...(isolatedCarry&&!pairedShoeBridge?{
    isolatedGroundDribbleBallCentreZ:ballRadius,historicalCarryMaterial:historicalCarryPhysics,
    dribbleAttackerId:fixture.side+'-10',...(directedDribble?{sharedDuelStride:true}:{}),soloCarry:fixture.id==='carry-solo',
    ...(fixture.id==='carry-solo'?{soloShoeWidthScale:soloTuning.soloShoeWidthScale,soloShoeLengthScale:soloTuning.soloShoeLengthScale,
     soloRecoveryStepScale:soloTuning.soloRecoveryStepScale,soloSprintCadenceScale:soloTuning.soloSprintCadenceScale,
     soloSprintLateralTrackScale:soloTuning.soloSprintLateralTrackScale,soloSprintActiveFootReleaseM:soloTuning.soloSprintActiveFootReleaseM,
     intentDrivenSoloCarry}:{})}:{} )};
  const actual=resolveLabShoeConstructionContext(fixture,options);
  assert.deepEqual(actual,expected);comparisons++;
  assert.equal(actual.activePlayerIds,expected.activePlayerIds);comparisons++;
  assert.deepEqual(Object.keys(actual),Object.keys(expected));comparisons++;
  assert.ok(Object.isFrozen(actual));comparisons++;
  configurations++;if(fixture===null)ordinaryConfigurations++;
 }
 assert.equal(fixtures.length,177);assert.equal(configurations,5638);assert.equal(comparisons,22552);assert.equal(ordinaryConfigurations,6);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('...resolveLabShoeConstructionContext(smallSided,{'));
 assert.ok(core.includes('const shoeBridge=diagnosticPlayerFootContactsEnabled?'));
 assert.ok(!core.includes('pairedCarryReadoutId:smallSided.side'));
 assert.ok(!core.includes('firstTimeShotReleaseId:smallSided.side'));
 assert.ok(!core.includes('dribbleAttackerId:smallSided.side'));
 console.log('SE_04B28_SHOE_CONSTRUCTION_BOUNDARY '+JSON.stringify({fixtures:fixtures.length-1,configurations,comparisons,ordinaryConfigurations,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.29: previous runtime scope expressions, not new physical equivalences.
test('SE-04B.29 runtime fixture scope is translated at the LAB boundary',async()=>{
 const {smallSidedSetup,resolveLabRuntimeContext,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const fixtures=[null];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1'].map(id=>[id,{}]),
   ['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],
   ...AERIAL_LAB_SCENARIOS.map(d=>[d.id,{}])
  ];
  for(const [id,extra] of specs)fixtures.push(smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra}));
 }
 let configurations=0,comparisons=0,ordinaryConfigurations=0;
 for(const fixture of fixtures)for(const collective of [false,true])for(const keeperSingleShot of [false,true]){
  if(!fixture&&keeperSingleShot){assert.throws(()=>resolveLabRuntimeContext(fixture,{collective,keeperSingleShot}),TypeError);continue;}
  const actual=resolveLabRuntimeContext(fixture,{collective,keeperSingleShot});
  assert.equal(actual.refereeEnabled,Boolean(fixture?.fullField&&collective));comparisons++;
  assert.equal(actual.crossGroundContactEnabled,fixture?.id==='cross-pair');comparisons++;
  assert.equal(actual.keeperSingleShotActorId,keeperSingleShot?fixture.side+'-10':null);comparisons++;
  assert.equal(actual.shieldParticipantIds,fixture?fixture.activeIds:null);comparisons++;
  assert.ok(Object.isFrozen(actual));comparisons++;
  configurations++;if(fixture===null)ordinaryConfigurations++;
 }
 assert.equal(fixtures.length,177);assert.equal(configurations,706);assert.equal(comparisons,3530);assert.equal(ordinaryConfigurations,2);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('resolveLabRuntimeContext(smallSided,{'));
 assert.ok(core.includes('labRuntimeContext.refereeEnabled?createBasicMatchRefereeB05'));
 assert.ok(core.includes('if(disposed||!labRuntimeContext.crossGroundContactEnabled)'));
 assert.ok(core.includes('labRuntimeContext.crossGroundContactEnabled?{crossGroundContactSnapshot}'));
 assert.ok(core.includes('shot.playerId===labRuntimeContext.keeperSingleShotActorId'));
 assert.ok(core.includes('started.includes(labRuntimeContext.keeperSingleShotActorId)'));
 assert.ok(core.includes('labRuntimeContext.shieldParticipantIds.includes(p.id)'));
 assert.ok(!core.includes('smallSided.side+\'-10\''));
 assert.ok(!core.includes('smallSided?.id===\'cross-pair\''));
 console.log('SE_04B29_RUNTIME_SCOPE_BOUNDARY '+JSON.stringify({fixtures:fixtures.length-1,configurations,comparisons,ordinaryConfigurations,independentWorldMatches:0,status:'PASS'}));
});

// SE-04B.30: prior construction scope and diagnostic presence, not physical equivalences.
test('SE-04B.30 initial fixture scope is translated at the LAB boundary',async()=>{
 const {smallSidedSetup,resolveLabInitialContext,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const fixtures=[null];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[
   ...['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1'].map(id=>[id,{}]),
   ['pass-pair',{interceptionStart:true}],['defender-1v1',{blockStart:true}],
   ...AERIAL_LAB_SCENARIOS.map(d=>[d.id,{}])
  ];
  for(const [id,extra] of specs)fixtures.push(smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex,...extra}));
 }
 let configurations=0,comparisons=0,ordinaryConfigurations=0;
 for(const fixture of fixtures)for(const collective of [false,true]){
  const actual=resolveLabInitialContext(fixture,{collective});
  assert.equal(actual.fixturePresent,Boolean(fixture));comparisons++;
  assert.equal(actual.isolatedCarry,!collective&&(fixture?.id==='dribble-1v1'||fixture?.id==='carry-solo'));comparisons++;
  assert.equal(actual.activePlayerIds,fixture?.activeIds);comparisons++;
  assert.equal(actual.stagedPlayers,fixture?fixture.staged:null);comparisons++;
  assert.ok(Object.isFrozen(actual));comparisons++;
  configurations++;if(fixture===null)ordinaryConfigurations++;
 }
 assert.equal(fixtures.length,177);assert.equal(configurations,354);assert.equal(comparisons,1770);assert.equal(ordinaryConfigurations,2);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('resolveLabInitialContext(smallSided,{collective:diagnosticCollectiveActions})'));
 assert.ok(core.includes('const isolatedCarry=labInitialContext.isolatedCarry'));
 assert.ok(core.includes('usesNativePairedShoeBridge({activePlayerIds:labInitialContext.activePlayerIds,legacyGroundCarry:historicalCarryPhysics})'));
 assert.ok(core.includes('const stagedShoes=labInitialContext.fixturePresent?labInitialContext.stagedPlayers:'));
 assert.ok(core.includes('...(labInitialContext.fixturePresent?{'));
 assert.ok(!core.includes('smallSided?.activeIds'));
 assert.ok(!core.includes('smallSided.staged'));
 assert.ok(!core.includes('smallSided?.id'));
 console.log('SE_04B30_INITIAL_SCOPE_BOUNDARY '+JSON.stringify({fixtures:fixtures.length-1,configurations,comparisons,ordinaryConfigurations,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.31: diagnostic request option mapping only; no physical equivalence claim.
test('SE-04B.31 LAB setup option mapping preserves both original fixture constructions',async()=>{
 const {smallSidedSetup,resolveLabSetupOptions,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const legacy=(id,o)=>({variantIndex:o.variantIndex,carryRunwayStart:o.carryRunwayStart,
  rotatedCarryDuel:o.bodyRelativeCarryStance&&id==='dribble-1v1',tapInStart:o.isolatedShotProfile==='tap-in',
  firstTimeShot:o.firstTimeShot,shoulderStart:o.duelTackleProfile==='shoulder',
  interceptionStart:o.duelTackleProfile==='interception',blockStart:o.duelTackleProfile==='block',movingGroundReceiver:o.movingGroundReceiver});
 let configurations=0,comparisons=0,fixtureComparisons=0;
 for(const id of situations)for(const variantIndex of [0,9,19,29])
 for(const carryRunwayStart of [false,true])for(const bodyRelativeCarryStance of [false,true])
 for(const isolatedShotProfile of ['power','tap-in'])for(const firstTimeShot of [false,true])
 for(const duelTackleProfile of ['mixed','standing','sliding','shoulder','interception','block'])
 for(const movingGroundReceiver of [false,true]){
  const o={variantIndex,carryRunwayStart,bodyRelativeCarryStance,isolatedShotProfile,firstTimeShot,duelTackleProfile,movingGroundReceiver};
  const actual=resolveLabSetupOptions(id,o),expected=legacy(id,o);
  assert.deepEqual(Object.keys(actual),Object.keys(expected));
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  configurations++;
 }
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[...situations.map(id=>[id,'mixed']),['pass-pair','interception'],['defender-1v1','block']];
  for(const [id,duelTackleProfile] of specs){
   const o={variantIndex,carryRunwayStart:false,bodyRelativeCarryStance:false,isolatedShotProfile:'power',firstTimeShot:false,duelTackleProfile,movingGroundReceiver:false};
   assert.deepEqual(smallSidedSetup(id,side,INITIAL_PLAYERS,resolveLabSetupOptions(id,o)),
    smallSidedSetup(id,side,INITIAL_PLAYERS,legacy(id,o)));
   fixtureComparisons++;
  }
 }
 assert.equal(situations.length,20);assert.equal(configurations,15360);
 assert.equal(comparisons,138240);assert.equal(fixtureComparisons,176);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 // B.34 moves the same two mapping calls behind a single fixture adapter.
 const lab=readFileSync(new URL('../src/small-sided-lab-scenarios.mjs',import.meta.url),'utf8');
 assert.equal(core.split('resolveLabFixture(diagnosticSmallSidedSituation,').length-1,2);
 assert.ok(lab.includes('smallSidedSetup(situation,side,canonicalPlayers,resolveLabSetupOptions(situation,options))'));
 assert.ok(core.includes('if(diagnosticSmallSidedSituation!==null){'));
 assert.ok(core.includes('const smallSided=resolveLabFixture(diagnosticSmallSidedSituation,'));
 assert.ok(lab.includes('return situation===null?null:smallSidedSetup('));
 assert.ok(!core.includes('rotatedCarryDuel:diagnosticBodyRelativeCarryStance'));
 console.log('SE_04B31_SETUP_OPTIONS_BOUNDARY '+JSON.stringify({situations:situations.length,configurations,comparisons,fixtureComparisons,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.32: classification only, with unchanged admission errors before world construction.
test('SE-04B.32 admission scope isolates exercise classification without granting authority',async()=>{
 const {resolveLabAdmissionScope,supportsNativeOpenPlay,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const inputs=[...situations,null,undefined,'','forged-fixture',0,{}];
 let comparisons=0;
 for(const id of inputs){
  const actual=resolveLabAdmissionScope(id);
  assert.equal(actual.bodyGuardEligible,!(id===null||['pass-pair','cross-pair','shot-solo'].includes(id)));comparisons++;
  assert.equal(actual.collectiveEligible,supportsNativeOpenPlay(id));comparisons++;
  assert.equal(actual.fullField,id==='full-field-native');comparisons++;
  assert.equal(actual.directedDribble,id==='dribble-1v1');comparisons++;
  assert.equal(actual.block,id==='defender-1v1');comparisons++;
  assert.equal(actual.interception,id==='pass-pair');comparisons++;
  assert.equal(actual.keeperSingleShot,id==='keeper-1v1');comparisons++;
  assert.ok(Object.isFrozen(actual));comparisons++;
 }
 const cases=[
  [{diagnosticSmallSidedSituation:'pass-pair',diagnosticSmallSidedSide:'home',diagnosticSmallSidedBodyGuardEnabled:true,diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true},'LAB body collision requires a small-sided exercise with actual shoe source'],
  [{diagnosticSmallSidedSituation:'pass-pair',diagnosticSmallSidedSide:'home',diagnosticCollectiveActions:true},'Native open play requires guarded participants without isolated overrides'],
  [{diagnosticNativeHalfTicks:120},'Native match half requires guarded full-field physical clock'],
  [{diagnosticDirectedDribble:true},'Directed dribble requires original guarded 1v1'],
  [{diagnosticDuelTackleProfile:'block'},'Tackle profile requires original guarded directed duel'],
  [{diagnosticDuelTackleProfile:'interception'},'Tackle profile requires original guarded directed duel'],
  [{diagnosticKeeperSingleShot:true},'Single-shot exercise requires the native keeper duel'],
  [{diagnosticSmallSidedSituation:'full-field-native',diagnosticSmallSidedSide:'home'},'Full field requires guarded native open play']
 ];
 let worldConstructions=0,guardRejections=0;
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 for(const [options,message] of cases){
  assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;
 }
 assert.equal(situations.length,20);assert.equal(inputs.length,26);assert.equal(comparisons,208);
 assert.equal(guardRejections,8);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.ok(core.includes('resolveLabAdmissionScope(diagnosticSmallSidedSituation)'));
 for(const key of ['bodyGuardEligible','collectiveEligible','fullField','directedDribble','block','interception','keeperSingleShot'])assert.ok(core.includes('labAdmissionScope.'+key));
 assert.ok(!core.includes('supportsNativeOpenPlay(diagnosticSmallSidedSituation)'));
 console.log('SE_04B32_ADMISSION_SCOPE_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:inputs.length,comparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.33: early research admission classification; no native authority.
test('SE-04B.33 early research scope preserves strict predicates and pre-world error order',async()=>{
 const {resolveLabResearchAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const inputs=[...situations,null,undefined,'','forged-fixture',0,{}];
 let comparisons=0;
 for(const id of inputs){
  const actual=resolveLabResearchAdmissionScope(id);
  assert.equal(actual.ordinary,id===null);comparisons++;
  assert.equal(actual.isolatedShot,id==='shot-solo');comparisons++;
  assert.equal(actual.passPair,id==='pass-pair');comparisons++;
  assert.equal(actual.soloCarry,id==='carry-solo');comparisons++;
  assert.equal(actual.dribbleDuel,id==='dribble-1v1');comparisons++;
  assert.ok(Object.isFrozen(actual));comparisons++;
 }
 const native={diagnosticLatestLabDynamics:true,diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true};
 const cases=[
  [{diagnosticFirstTimeShot:true,diagnosticIsolatedShotProfile:'tap-in'},'First-time shot requires canonical rolling-ball isolated shooter'],
  [{...native,diagnosticIsolatedShotProfile:'tap-in'},'Shot profile is available only in current isolated shot LAB'],
  [{...native,diagnosticGroundLeadEnabled:true},'Ground lead requires current native pass or collective session'],
  [{diagnosticMovingGroundReceiver:true},'Moving ground receiver requires original native pass pair'],
  [{diagnosticSmallSidedSituation:'carry-solo',diagnosticCarryRunwayStart:true},'Small-sided situation and attacking side must be paired'],
  [{diagnosticCarryRunwayStart:true},'Pre-kickoff runway only for solo native/intent research'],
  [{diagnosticBodyRelativeCarryStance:true},'Body-relative stance requires current native Carry movement'],
  [{diagnosticSmallSidedVariantIndex:1},'Small-sided variant requires a paired physical exercise'],
  [{diagnosticSoloSprintActiveFootReleaseM:0.06},'Active-foot release only in isolated genuine Sprint experiment'],
  [{diagnosticNativeFixedSprintLongStrideEnabled:true},'Long-stride trial requires isolated fixed native Carry'],
  [{diagnosticNativeFixedCarryResearchEnabled:true},'Native fixed Carry only in interior isolated DEV research'],
  [{diagnosticIntentDrivenSoloCarryEnabled:true},'Intent SOLO gameplay is DEV-only and cannot alter native modes'],
  [{diagnosticSoloShoeWidthScale:0.9},'Only isolated solo Carry counterfactual shoe widths 0.9/1/1.1'],
  [{diagnosticSoloShoeLengthScale:0.9},'Longitudinal solo shoe experiments require guarded native Carry'],
  [{diagnosticSoloSprintCadenceScale:0.9},'Sprint gait research requires original guarded solo Carry']
 ];
 let worldConstructions=0,guardRejections=0;
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 for(const [options,message] of cases){
  assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;
 }
 assert.equal(situations.length,20);assert.equal(inputs.length,26);assert.equal(comparisons,156);
 assert.equal(guardRejections,15);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const start=core.indexOf('const labResearchAdmissionScope=resolveLabResearchAdmissionScope(diagnosticSmallSidedSituation)');
 const end=core.indexOf('const labAdmissionScope=resolveLabAdmissionScope(diagnosticSmallSidedSituation)');
 assert.ok(start>=0&&end>start);
 const early=core.slice(start,end);
 for(const key of ['ordinary','isolatedShot','passPair','soloCarry','dribbleDuel'])assert.ok(early.includes('labResearchAdmissionScope.'+key));
 assert.ok(!/diagnosticSmallSidedSituation\s*(?:===|!==)/.test(early));
 console.log('SE_04B33_RESEARCH_ADMISSION_SCOPE_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:inputs.length,comparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.34: equivalent fixture construction and shot start, not native world matches.
test('SE-04B.34 fixture construction adapters preserve both phases and exact shot start',async()=>{
 const {smallSidedSetup,resolveLabFixture,resolveLabShotStart,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const defaults={variantIndex:0,carryRunwayStart:false,bodyRelativeCarryStance:false,isolatedShotProfile:'power',firstTimeShot:false,duelTackleProfile:'mixed',movingGroundReceiver:false};
 const legacy=(id,side,players,o)=>id===null?null:smallSidedSetup(id,side,players,{variantIndex:o.variantIndex,carryRunwayStart:o.carryRunwayStart,rotatedCarryDuel:o.bodyRelativeCarryStance&&id==='dribble-1v1',tapInStart:o.isolatedShotProfile==='tap-in',firstTimeShot:o.firstTimeShot,shoulderStart:o.duelTackleProfile==='shoulder',interceptionStart:o.duelTackleProfile==='interception',blockStart:o.duelTackleProfile==='block',movingGroundReceiver:o.movingGroundReceiver});
 let fixtures=0,fixtureComparisons=0,shotComparisons=0,ordinaryConfigurations=0,rejections=0;
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[...situations.map(id=>[id,'mixed']),['pass-pair','interception'],['defender-1v1','block']];
  for(const [id,duelTackleProfile] of specs){
   const o={...defaults,variantIndex,duelTackleProfile};
   const expected=legacy(id,side,INITIAL_PLAYERS,o);
   const admission=resolveLabFixture(id,side,INITIAL_PLAYERS,o);
   const construction=resolveLabFixture(id,side,INITIAL_PLAYERS,o);
   assert.deepEqual(admission,expected);fixtureComparisons++;
   assert.deepEqual(construction,expected);fixtureComparisons++;
   assert.notEqual(admission,construction);
   fixtures++;
  }
 }
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const [isolatedShotProfile,firstTimeShot] of [['tap-in',false],['power',true],['tap-in',true]]){
  assert.deepEqual(resolveLabShotStart(side,INITIAL_PLAYERS,{variantIndex,isolatedShotProfile,firstTimeShot}),
   smallSidedSetup('shot-solo',side,INITIAL_PLAYERS,{variantIndex,tapInStart:isolatedShotProfile==='tap-in',firstTimeShot}).ball);
  shotComparisons++;
 }
 for(const side of [null,'home']){
  assert.equal(resolveLabFixture(null,side,null,null),null);ordinaryConfigurations++;
 }
 const cases=[
  ['forged-fixture','home',INITIAL_PLAYERS,defaults],
  [undefined,'home',INITIAL_PLAYERS,defaults],
  ['pass-pair','other',INITIAL_PLAYERS,defaults],
  ['pass-pair','home',[],defaults],
  ['pass-pair','home',INITIAL_PLAYERS,{...defaults,variantIndex:30}],
  ['keeper-1v1','home',INITIAL_PLAYERS,{...defaults,movingGroundReceiver:true}]
 ];
 for(const args of cases){
  let expected;
  try{legacy(...args);}catch(e){expected={name:e.name,message:e.message};}
  assert.ok(expected);assert.throws(()=>resolveLabFixture(...args),expected);rejections++;
 }
 assert.equal(fixtures,176);assert.equal(fixtureComparisons,352);assert.equal(shotComparisons,180);
 assert.equal(ordinaryConfigurations,2);assert.equal(rejections,6);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.equal(core.split('resolveLabFixture(diagnosticSmallSidedSituation,').length-1,2);
 assert.equal(core.split('resolveLabShotStart(diagnosticSmallSidedSide,').length-1,1);
 assert.ok(!core.includes('smallSidedSetup('));assert.ok(!core.includes('resolveLabSetupOptions('));
 assert.ok(core.includes('normalizeScenarioWithinBounds(input,{...BOUNDS,x:52.5-BALL_RADIUS})'));
 assert.ok(core.includes("['preset','seed',...FIELDS].some(key=>candidate[key]!==expected[key])"));
 console.log('SE_04B34_FIXTURE_CONSTRUCTION_BOUNDARY '+JSON.stringify({fixtures,fixtureComparisons,shotComparisons,ordinaryConfigurations,rejections,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.35: exhaustive source compatibility, exact rejection precedence.
test('SE-04B.35 exclusive fixture source preserves original guards and fails before Rapier construction',async()=>{
 const {labFixtureExclusiveSourceAllowed}=await import('../src/small-sided-lab-scenarios.mjs');
 const fields=[["feet","diagnosticPlayerFootContactsEnabled",true,false],["actions","diagnosticAutonomousFixtureActionEnabled",true,false],["bodyColliders","diagnosticPlayerBodyCollidersEnabled",false,true],["sharedContact","diagnosticSharedContactEventsEnabled",false,true],["halftimeTick","diagnosticB06bHalftimeTick",null,120],["nativeShotSide","diagnosticB06bNativeShotSide",null,"home"],["openingKickoff","diagnosticB06bOpeningKickoffEnabled",false,true],["goalRestart","diagnosticB06bGoalRestartEnabled",false,true],["basicRestart","diagnosticBasicRestartEnabled",false,true],["basicRestartSource","diagnosticBasicRestartSource",null,"throw-in"],["researchShotAttacker","diagnosticResearchShotAttacker",null,"home"],["researchDefensiveSide","diagnosticResearchDefensiveSide",null,"home"],["researchControlReceiver","diagnosticResearchControlReceiver",false,true],["researchCarrySide","diagnosticResearchCarrySide",null,"home"],["researchKeeperSide","diagnosticResearchGoalkeeperSaveSide",null,"home"]];
 const baseline=Object.fromEntries(fields.map(([key,,good])=>[key,good]));
 const legacy=o=>!(!o.feet||!o.actions||o.bodyColliders||o.sharedContact||
  o.halftimeTick!==null||o.nativeShotSide!==null||o.openingKickoff||o.goalRestart||
  o.basicRestart||o.basicRestartSource!==null||o.researchShotAttacker!==null||
  o.researchDefensiveSide!==null||o.researchControlReceiver||o.researchCarrySide!==null||
  o.researchKeeperSide!==null);
 let configurations=0,comparisons=0,allowed=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(let mask=0;mask<2**fields.length;mask++){
  const o=Object.fromEntries(fields.map(([key,,good,bad],i)=>[key,mask&(1<<i)?bad:good]));
  const actual=labFixtureExclusiveSourceAllowed(o);
  assert.equal(actual,legacy(o));comparisons++;
  assert.equal(actual,mask===0);comparisons++;
  configurations++;if(actual)allowed++;
 }
 for(const [key] of fields)for(const value of [undefined,null,0,'',false,true,'unexpected']){
  const o={...baseline,[key]:value};
  assert.equal(labFixtureExclusiveSourceAllowed(o),legacy(o));edgeComparisons++;
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const opts={diagnosticSmallSidedSituation:'pass-pair',diagnosticSmallSidedSide:'home',
  ...Object.fromEntries(fields.map(([,diag,good])=>[diag,good]))};
 for(const [key,diag,,bad] of fields){
  const message=key==='bodyColliders'||key==='sharedContact'?
   'Shared contact events require both native bridges without football action authority':
   'Small-sided exercise exclusively requires original Rapier feet and uniform AI';
  assert.throws(()=>createEngine(R,{}, {...opts,[diag]:bad}),{name:'TypeError',message});guardRejections++;
 }
 assert.throws(()=>createEngine(R,{}, {...opts,diagnosticSmallSidedVariantIndex:30,diagnosticAutonomousFixtureActionEnabled:false}),
  {name:'RangeError',message:'Small-sided variant index must be 0–29'});guardRejections++;
 assert.equal(fields.length,15);assert.equal(configurations,32768);assert.equal(comparisons,65536);
 assert.equal(allowed,1);assert.equal(edgeComparisons,105);assert.equal(guardRejections,16);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const start=core.indexOf('if(diagnosticSmallSidedSituation!==null){');
 const end=core.indexOf("throw new TypeError('Small-sided exercise exclusively requires original Rapier feet and uniform AI')",start);
 const block=core.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.ok(block.indexOf('resolveLabFixture(')>=0&&block.indexOf('resolveLabFixture(')<block.indexOf('labFixtureExclusiveSourceAllowed('));
 for(const [key,diag] of fields)assert.ok(block.includes(key+':'+diag));
 console.log('SE_04B35_EXCLUSIVE_SOURCE_BOUNDARY '+JSON.stringify({fields:fields.length,configurations,comparisons,allowed,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.36: shared request binding, not cached fixtures or native world matches.
test('SE-04B.36 one immutable LAB request preserves independent fixture construction and exact shot start',async()=>{
 const {bindLabFixtureRequest,resolveLabFixture,resolveLabShotStart,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const defaults={variantIndex:0,carryRunwayStart:false,bodyRelativeCarryStance:false,isolatedShotProfile:'power',firstTimeShot:false,duelTackleProfile:'mixed',movingGroundReceiver:false};
 let configurations=0,comparisons=0,edgeComparisons=0,fixtureComparisons=0,shotComparisons=0;
 for(const variantIndex of [0,9,19,29])
 for(const carryRunwayStart of [false,true])for(const bodyRelativeCarryStance of [false,true])
 for(const isolatedShotProfile of ['power','tap-in'])for(const firstTimeShot of [false,true])
 for(const duelTackleProfile of ['mixed','standing','sliding','shoulder','interception','block'])
 for(const movingGroundReceiver of [false,true]){
  const o={variantIndex,carryRunwayStart,bodyRelativeCarryStance,isolatedShotProfile,firstTimeShot,duelTackleProfile,movingGroundReceiver};
  const bound=bindLabFixtureRequest(o);
  assert.deepEqual(bound.options,o);comparisons++;
  assert.equal(bound.requiresExactShotStart,isolatedShotProfile==='tap-in'||firstTimeShot);comparisons++;
  assert.ok(Object.isFrozen(bound));comparisons++;
  assert.ok(Object.isFrozen(bound.options));comparisons++;
  assert.notEqual(bound.options,o);comparisons++;
  configurations++;
 }
 for(const key of Object.keys(defaults))for(const value of [undefined,null,0,'',false,true,'unexpected']){
  const o={...defaults,[key]:value},bound=bindLabFixtureRequest(o);
  assert.deepEqual(bound.options,o);edgeComparisons++;
  assert.equal(bound.requiresExactShotStart,o.isolatedShotProfile==='tap-in'||o.firstTimeShot);edgeComparisons++;
 }
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[...situations.map(id=>[id,'mixed']),['pass-pair','interception'],['defender-1v1','block']];
  for(const [id,duelTackleProfile] of specs){
   const o={...defaults,variantIndex,duelTackleProfile},bound=bindLabFixtureRequest(o);
   const admission=resolveLabFixture(id,side,INITIAL_PLAYERS,bound.options);
   const construction=resolveLabFixture(id,side,INITIAL_PLAYERS,bound.options);
   const expected=resolveLabFixture(id,side,INITIAL_PLAYERS,o);
   assert.deepEqual(admission,expected);fixtureComparisons++;
   assert.deepEqual(construction,expected);fixtureComparisons++;
   assert.notEqual(admission,construction);
  }
 }
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++)
 for(const [isolatedShotProfile,firstTimeShot] of [['tap-in',false],['power',true],['tap-in',true]]){
  const o={...defaults,variantIndex,isolatedShotProfile,firstTimeShot},bound=bindLabFixtureRequest(o);
  assert.equal(bound.requiresExactShotStart,true);
  assert.deepEqual(resolveLabShotStart(side,INITIAL_PLAYERS,bound.options),resolveLabShotStart(side,INITIAL_PLAYERS,o));shotComparisons++;
 }
 assert.equal(configurations,768);assert.equal(comparisons,3840);assert.equal(edgeComparisons,98);
 assert.equal(fixtureComparisons,352);assert.equal(shotComparisons,180);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const start=core.indexOf('const labFixtureRequest=bindLabFixtureRequest(');
 const admission=core.indexOf('resolveLabFixture(diagnosticSmallSidedSituation,',start);
 const exclusive=core.indexOf('labFixtureExclusiveSourceAllowed(',admission);
 const shot=core.indexOf('resolveLabShotStart(diagnosticSmallSidedSide,INITIAL_PLAYERS,labFixtureRequest.options)',exclusive);
 const construction=core.indexOf('const smallSided=resolveLabFixture(diagnosticSmallSidedSituation,',shot);
 assert.ok(start>=0&&admission>start&&exclusive>admission&&shot>exclusive&&construction>shot);
 assert.equal(core.split('bindLabFixtureRequest(').length-1,1);
 assert.equal(core.split('INITIAL_PLAYERS,labFixtureRequest.options)').length-1,3);
 assert.ok(core.includes('if(labFixtureRequest.requiresExactShotStart){'));
 const binding=core.slice(start,admission);
 for(const [key,diagnostic] of [['variantIndex','SmallSidedVariantIndex'],['carryRunwayStart','CarryRunwayStart'],['bodyRelativeCarryStance','BodyRelativeCarryStance'],['isolatedShotProfile','IsolatedShotProfile'],['firstTimeShot','FirstTimeShot'],['duelTackleProfile','DuelTackleProfile'],['movingGroundReceiver','MovingGroundReceiver']]){
  assert.ok(binding.includes(key+':diagnostic'+diagnostic));
 }
 console.log('SE_04B36_FIXTURE_REQUEST_BOUNDARY '+JSON.stringify({configurations,comparisons,edgeComparisons,fixtureComparisons,shotComparisons,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.37: isolate only legacy Carry material admission and selection.
test('SE-04B.37 legacy Carry material request preserves native admission and material mode',async()=>{
 const {resolveLabCarryMaterialRequest,resolveLabInitialContext,resolveLabFixture,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const {nativeBallGroundContactProfile}=await import('../src/core.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const defaults={variantIndex:0,carryRunwayStart:false,bodyRelativeCarryStance:false,isolatedShotProfile:'power',firstTimeShot:false,duelTackleProfile:'mixed',movingGroundReceiver:false};
 const fixtures=[];
 for(const side of ['home','away'])for(const variantIndex of [0,9,19,29]){
  const specs=[...situations.map(id=>[id,'mixed']),['pass-pair','interception'],['defender-1v1','block']];
  for(const [id,duelTackleProfile] of specs)fixtures.push(resolveLabFixture(id,side,INITIAL_PLAYERS,{...defaults,variantIndex,duelTackleProfile}));
 }
 const legacyInvalid=(isolated,o)=>typeof o.historicalCarryPhysics!=='boolean'||o.historicalCarryPhysics&&!isolated;
 const legacyMode=(isolated,o)=>isolated&&(o.historicalCarryPhysics||o.intentDrivenSoloCarry);
 let configurations=0,comparisons=0,materialComparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const fixture of [...fixtures,null])for(const collective of [false,true])
 for(const historicalCarryPhysics of [false,true])for(const intentDrivenSoloCarry of [false,true]){
  const isolated=resolveLabInitialContext(fixture,{collective}).isolatedCarry;
  const o={historicalCarryPhysics,intentDrivenSoloCarry};
  const actual=resolveLabCarryMaterialRequest(isolated,o);
  assert.equal(actual.invalidHistoricalRequest,legacyInvalid(isolated,o));comparisons++;
  assert.equal(actual.historicalCarryPhysics,legacyMode(isolated,o));comparisons++;
  assert.ok(Object.isFrozen(actual));comparisons++;
  if(!actual.invalidHistoricalRequest){
   assert.deepEqual(nativeBallGroundContactProfile(actual.historicalCarryPhysics),nativeBallGroundContactProfile(legacyMode(isolated,o)));materialComparisons++;
  }
  configurations++;
 }
 for(const isolated of [false,true])for(const key of ['historicalCarryPhysics','intentDrivenSoloCarry'])
 for(const value of [undefined,null,0,'',false,true,'unexpected']){
  const o={historicalCarryPhysics:false,intentDrivenSoloCarry:false,[key]:value};
  const actual=resolveLabCarryMaterialRequest(isolated,o);
  assert.equal(actual.invalidHistoricalRequest,legacyInvalid(isolated,o));edgeComparisons++;
  assert.equal(actual.historicalCarryPhysics,legacyMode(isolated,o));edgeComparisons++;
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const pass={diagnosticSmallSidedSituation:'pass-pair',diagnosticSmallSidedSide:'home',
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true};
 for(const options of [{},pass])for(const value of [true,null,0,'unexpected']){
  assert.throws(()=>createEngine(R,{}, {...options,diagnosticHistoricalCarryPhysics:value}),
   {name:'TypeError',message:'Historical carry materials require isolated carry research'});guardRejections++;
 }
 assert.throws(()=>createEngine(R,{}, {...pass,diagnosticSmallSidedVariantIndex:30,diagnosticHistoricalCarryPhysics:true}),
  {name:'RangeError',message:'Small-sided variant index must be 0–29'});guardRejections++;
 assert.equal(fixtures.length,176);assert.equal(configurations,1416);assert.equal(comparisons,4248);
 assert.equal(edgeComparisons,56);assert.equal(guardRejections,9);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const binding=core.indexOf('const labCarryMaterialRequest=resolveLabCarryMaterialRequest(isolatedCarry,');
 const guard=core.indexOf("if(labCarryMaterialRequest.invalidHistoricalRequest)throw new TypeError('Historical carry materials require isolated carry research')",binding);
 const mode=core.indexOf('const historicalCarryPhysics=labCarryMaterialRequest.historicalCarryPhysics;',guard);
 const material=core.indexOf('const contactMaterial=nativeBallGroundContactProfile(historicalCarryPhysics)',mode);
 const bridge=core.indexOf('const pairedShoeBridge=usesNativePairedShoeBridge(',material);
 const world=core.indexOf('const world = new RAPIER.World(',bridge);
 assert.ok(binding>=0&&guard>binding&&mode>guard&&material>mode&&bridge>material&&world>bridge);
 assert.equal(core.split('resolveLabCarryMaterialRequest(').length-1,1);
 console.log('SE_04B37_CARRY_MATERIAL_REQUEST_BOUNDARY '+JSON.stringify({fixtures:fixtures.length,configurations,comparisons,materialComparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.38: separate only the legacy tackle profile admission predicate.
test('SE-04B.38 tackle profile admission preserves exact legacy predicate and guard order',async()=>{
 const {labTackleProfileInvalid,resolveLabAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const profiles=['mixed','standing','sliding','shoulder','interception','block',null,undefined,'',0,{},'forged'];
 const legacy=(id,profile,bodyGuard,directedDribble)=>!['mixed','standing','sliding','shoulder','interception','block'].includes(profile)||
  (profile==='block'?(id!=='defender-1v1'||!bodyGuard||directedDribble):
   profile==='interception'?(id!=='pass-pair'||directedDribble):profile!=='mixed'&&!directedDribble);
 let configurations=0,comparisons=0,allowed=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(const profile of profiles)for(const bodyGuard of [false,true])for(const directedDribble of [false,true]){
  const actual=labTackleProfileInvalid(resolveLabAdmissionScope(id),{profile,bodyGuard,directedDribble});
  assert.equal(actual,legacy(id,profile,bodyGuard,directedDribble));comparisons++;
  if(!actual)allowed++;
  configurations++;
 }
 for(const id of ['defender-1v1','pass-pair','dribble-1v1',null])
 for(const profile of ['mixed','standing','sliding','shoulder','interception','block'])
 for(const bodyGuard of [undefined,null,0,1,'','truthy'])
 for(const directedDribble of [undefined,null,0,1,'','truthy']){
  assert.equal(labTackleProfileInvalid(resolveLabAdmissionScope(id),{profile,bodyGuard,directedDribble}),
   legacy(id,profile,bodyGuard,directedDribble));edgeComparisons++;
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const paired=id=>({diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:'home',
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true});
 const directed={...paired('dribble-1v1'),diagnosticSmallSidedBodyGuardEnabled:true,diagnosticDirectedDribble:true};
 const error='Tackle profile requires original guarded directed duel';
 const cases=[
  [{diagnosticDuelTackleProfile:'standing'},error],
  [{diagnosticDuelTackleProfile:'forged'},error],
  [{...directed,diagnosticDuelTackleProfile:'block'},error],
  [{...directed,diagnosticDuelTackleProfile:'interception'},error],
  [{...paired('dribble-1v1'),diagnosticDuelTackleProfile:'shoulder'},error],
  [{...paired('defender-1v1'),diagnosticDuelTackleProfile:'block'},error],
  [{...paired('cross-pair'),diagnosticDuelTackleProfile:'interception'},error],
  [{...paired('pass-pair'),diagnosticDuelTackleProfile:'block',diagnosticSmallSidedVariantIndex:30},error],
  [{diagnosticDuelTackleProfile:'block',diagnosticKeeperSingleShot:true},error],
  [{...paired('dribble-1v1'),diagnosticDirectedDribble:true,diagnosticDuelTackleProfile:'block'},'Directed dribble requires original guarded 1v1']
 ];
 for(const [options,message] of cases){
  assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;
 }
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,1248);
 assert.equal(comparisons,1248);assert.equal(allowed,263);assert.equal(edgeComparisons,864);
 assert.equal(guardRejections,10);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const earlier=core.indexOf("throw new TypeError('Directed dribble requires original guarded 1v1')");
 const predicate=core.indexOf('if(labTackleProfileInvalid({block:labAdmissionScope.block,interception:labAdmissionScope.interception}',earlier);
 const rejection=core.indexOf("throw new TypeError('Tackle profile requires original guarded directed duel')",predicate);
 const later=core.indexOf("throw new TypeError('Single-shot exercise requires the native keeper duel')",rejection);
 const fixture=core.indexOf('resolveLabFixture(diagnosticSmallSidedSituation,',later);
 const world=core.indexOf('const world = new RAPIER.World(',fixture);
 assert.ok(earlier>=0&&predicate>earlier&&rejection>predicate&&later>rejection&&fixture>later&&world>fixture);
 assert.equal(core.split('labTackleProfileInvalid(').length-1,1);
 console.log('SE_04B38_TACKLE_PROFILE_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,allowed,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.39: ground lead, graded control and moving-receiver admission only.
test('SE-04B.39 ground delivery admission preserves legacy predicates and pre-world rejection order',async()=>{
 const {resolveLabGroundDeliveryAdmission,resolveLabResearchAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidLead:typeof o.lead!=='boolean'||(o.lead&&(!o.latest||!o.feet||(!o.collective||id===null)&&id!=='pass-pair')),
  invalidControl:!['legacy','motion','cushion'].includes(o.control)||o.control!=='legacy'&&!o.lead,
  invalidMoving:typeof o.moving!=='boolean'||o.moving&&(!o.lead||id!=='pass-pair'||o.tackle!=='mixed'||o.collective)
 });
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(const latest of [false,true])for(const feet of [false,true])
 for(const collective of [false,true])for(const lead of [false,true])for(const moving of [false,true])
 for(const control of ['legacy','motion','cushion'])for(const tackle of ['mixed','standing']){
  const o={latest,feet,collective,lead,control,moving,tackle};
  const actual=resolveLabGroundDeliveryAdmission(resolveLabResearchAdmissionScope(id),o);
  const expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;
  configurations++;
 }
 const base={latest:true,feet:true,collective:false,lead:true,control:'motion',moving:true,tackle:'mixed'};
 for(const id of ['pass-pair','duel-2v2',null,'forged-fixture'])for(const key of Object.keys(base))
 for(const value of [undefined,null,0,1,'',false,'truthy']){
  const o={...base,[key]:value};
  const actual=resolveLabGroundDeliveryAdmission(resolveLabResearchAdmissionScope(id),o);
  const expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const native={diagnosticLatestLabDynamics:true,diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true};
 const pair={...native,diagnosticSmallSidedSituation:'pass-pair',diagnosticSmallSidedSide:'home'};
 const lead={...pair,diagnosticGroundLeadEnabled:true};
 const leadError='Ground lead requires current native pass or collective session';
 const controlError='Graded ground control requires current native ground lead';
 const movingError='Moving ground receiver requires original native pass pair';
 const cases=[
  [{...native,diagnosticGroundLeadEnabled:true},leadError],
  [{...pair,diagnosticGroundLeadEnabled:null},leadError],
  [{...lead,diagnosticLatestLabDynamics:false},leadError],
  [{...lead,diagnosticPlayerFootContactsEnabled:false},leadError],
  [{...native,diagnosticCollectiveActions:true,diagnosticGroundLeadEnabled:true},leadError],
  [{...pair,diagnosticGroundControlMode:'motion'},controlError],
  [{...lead,diagnosticGroundControlMode:'forged'},controlError],
  [{...pair,diagnosticMovingGroundReceiver:true},movingError],
  [{...lead,diagnosticMovingGroundReceiver:null},movingError],
  [{...lead,diagnosticMovingGroundReceiver:true,diagnosticDuelTackleProfile:'standing'},movingError],
  [{...lead,diagnosticMovingGroundReceiver:true,diagnosticCollectiveActions:true},movingError],
  [{...pair,diagnosticGroundLeadEnabled:null,diagnosticGroundControlMode:'forged',diagnosticMovingGroundReceiver:true},leadError],
  [{...lead,diagnosticGroundControlMode:'forged',diagnosticMovingGroundReceiver:null},controlError],
  [{...lead,diagnosticAutonomousFixtureActionEnabled:false,diagnosticGroundControlMode:'forged'},'Current LAB dynamics require original native action authority'],
  [{...lead,diagnosticFirstTimeShot:true,diagnosticGroundControlMode:'forged'},'First-time shot requires canonical rolling-ball isolated shooter']
 ];
 for(const [options,message] of cases){
  assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;
 }
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,4992);
 assert.equal(comparisons,19968);assert.equal(edgeComparisons,588);
 assert.equal(guardRejections,15);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const earlier=core.indexOf("throw new TypeError('Current LAB dynamics require original native action authority')");
 const binding=core.indexOf('const labGroundDeliveryAdmission=resolveLabGroundDeliveryAdmission({',earlier);
 const a=core.indexOf('if(labGroundDeliveryAdmission.invalidLead)',binding);
 const b=core.indexOf('if(labGroundDeliveryAdmission.invalidControl)',a);
 const c=core.indexOf('if(labGroundDeliveryAdmission.invalidMoving)',b);
 const later=core.indexOf("throw new TypeError('Boolean opt-in required for private shoe physics')",c);
 const world=core.indexOf('const world = new RAPIER.World(',later);
 assert.ok(earlier>=0&&binding>earlier&&a>binding&&b>a&&c>b&&later>c&&world>later);
 assert.equal(core.split('resolveLabGroundDeliveryAdmission(').length-1,1);
 console.log('SE_04B39_GROUND_DELIVERY_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.40: isolated directed and keeper admission only.
test('SE-04B.40 isolated exercise admission preserves independent predicates and rejection order',async()=>{
 const {resolveLabIsolatedExerciseAdmission,resolveLabAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({invalidDirected:typeof o.directed!=='boolean'||(o.directed&&(id!=='dribble-1v1'||!o.bodyGuard)),invalidKeeper:typeof o.keeper!=='boolean'||(o.keeper&&(id!=='keeper-1v1'||!o.bodyGuard))});
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(const directed of [false,true])for(const keeper of [false,true])for(const bodyGuard of [false,true]){
  const o={directed,keeper,bodyGuard};const actual=resolveLabIsolatedExerciseAdmission(resolveLabAdmissionScope(id),o);const expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 for(const id of ['dribble-1v1','keeper-1v1',null,'forged-fixture'])for(const key of ['directed','keeper','bodyGuard'])for(const value of [undefined,null,0,1,'',false,'truthy']){
  const o={directed:true,keeper:true,bodyGuard:true,[key]:value};const actual=resolveLabIsolatedExerciseAdmission(resolveLabAdmissionScope(id),o);const expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const directedError='Directed dribble requires original guarded 1v1';
 const tackleError='Tackle profile requires original guarded directed duel';
 const keeperError='Single-shot exercise requires the native keeper duel';
 const cases=[
  [{diagnosticDirectedDribble:true},directedError],
  [{diagnosticDirectedDribble:null},directedError],
  [{diagnosticSmallSidedSituation:'dribble-1v1',diagnosticSmallSidedSide:'home',diagnosticDirectedDribble:true},directedError],
  [{diagnosticKeeperSingleShot:true},keeperError],
  [{diagnosticKeeperSingleShot:null},keeperError],
  [{diagnosticSmallSidedSituation:'keeper-1v1',diagnosticSmallSidedSide:'away',diagnosticKeeperSingleShot:true},keeperError],
  [{diagnosticDirectedDribble:true,diagnosticDuelTackleProfile:'block',diagnosticKeeperSingleShot:true},directedError],
  [{diagnosticDuelTackleProfile:'block',diagnosticKeeperSingleShot:true},tackleError],
  [{diagnosticCollectiveActions:true,diagnosticDirectedDribble:true,diagnosticKeeperSingleShot:true},'Native open play requires guarded participants without isolated overrides'],
  [{diagnosticSmallSidedSituation:'full-field-native',diagnosticSmallSidedSide:'home',diagnosticKeeperSingleShot:true},keeperError]
 ];
 for(const [options,message] of cases){assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;}
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,208);assert.equal(comparisons,624);assert.equal(edgeComparisons,168);assert.equal(guardRejections,10);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const before=core.indexOf("throw new TypeError('A3 diagnostic authority requires original native opening')");
 const bind=core.indexOf('const labIsolatedExerciseAdmission=resolveLabIsolatedExerciseAdmission({',before);
 const directed=core.indexOf('if(labIsolatedExerciseAdmission.invalidDirected)',bind);
 const tackle=core.indexOf('if(labTackleProfileInvalid(',directed);
 const keeper=core.indexOf('if(labIsolatedExerciseAdmission.invalidKeeper)',tackle);
 const after=core.indexOf("throw new TypeError('Full field requires guarded native open play')",keeper);
 const world=core.indexOf('const world = new RAPIER.World(',after);
 assert.ok(before>=0&&bind>before&&directed>bind&&tackle>directed&&keeper>tackle&&after>keeper&&world>after);
 assert.equal(core.split('resolveLabIsolatedExerciseAdmission(').length-1,1);
 console.log('SE_04B40_ISOLATED_EXERCISE_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.41: isolated LAB body guard and feedback admission only.
test('SE-04B.41 body admission preserves legacy predicates and pre-world error priority',async()=>{
 const {resolveLabBodyAdmission,resolveLabAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidFeedback:typeof o.feedback!=='boolean'||(o.feedback&&o.guard!==true),
  invalidGuard:typeof o.guard!=='boolean'||(o.guard&&(id===null||['pass-pair','cross-pair','shot-solo'].includes(id)||!o.feet||!o.actions||o.bodyColliders||o.sharedContact))
 });
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(const feedback of [false,true])for(const guard of [false,true])for(const feet of [false,true])
 for(const actions of [false,true])for(const bodyColliders of [false,true])for(const sharedContact of [false,true]){
  const o={feedback,guard,feet,actions,bodyColliders,sharedContact};
  const actual=resolveLabBodyAdmission(resolveLabAdmissionScope(id),o),expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 const base={feedback:true,guard:true,feet:true,actions:true,bodyColliders:false,sharedContact:false};
 for(const id of ['dribble-1v1','pass-pair',null,'forged-fixture'])for(const key of Object.keys(base))for(const value of [undefined,null,0,1,'',false,'truthy']){
  const o={...base,[key]:value},actual=resolveLabBodyAdmission(resolveLabAdmissionScope(id),o),expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const feedbackError='Small-sided feedback needs selected physical bodies',guardError='LAB body collision requires a small-sided exercise with actual shoe source';
 const pair={diagnosticSmallSidedSituation:'dribble-1v1',diagnosticSmallSidedSide:'home'};
 const native={diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true};
 const cases=[
  [{diagnosticSmallSidedBodyFeedbackEnabled:null},feedbackError],
  [{diagnosticSmallSidedBodyFeedbackEnabled:true},feedbackError],
  [{diagnosticSmallSidedBodyFeedbackEnabled:true,diagnosticSmallSidedBodyGuardEnabled:1},feedbackError],
  [{diagnosticSmallSidedBodyGuardEnabled:null},guardError],
  [{...native,diagnosticSmallSidedBodyGuardEnabled:true},guardError],
  [{...native,diagnosticSmallSidedSituation:'pass-pair',diagnosticSmallSidedSide:'home',diagnosticSmallSidedBodyGuardEnabled:true},guardError],
  [{...pair,diagnosticSmallSidedBodyGuardEnabled:true,diagnosticAutonomousFixtureActionEnabled:true},guardError],
  [{...pair,diagnosticSmallSidedBodyGuardEnabled:true,diagnosticPlayerFootContactsEnabled:true},guardError],
  [{...pair,diagnosticSmallSidedBodyGuardEnabled:null,diagnosticSmallSidedBodyFeedbackEnabled:true,diagnosticCollectiveActions:true},feedbackError],
  [{...pair,...native,diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:null,diagnosticPlayerBodyCollidersEnabled:true},'Shared contact events require both native bridges without football action authority'],
  [{...pair,diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,diagnosticCollectiveActions:true},guardError]
 ];
 for(const [options,message] of cases){assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;}
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,1664);
 assert.equal(comparisons,4992);assert.equal(edgeComparisons,336);assert.equal(guardRejections,11);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const before=core.indexOf("throw new TypeError('Sprint gait research requires original guarded solo Carry')");
 const bind=core.indexOf('const labBodyAdmission=resolveLabBodyAdmission({',before);
 const feedback=core.indexOf('if(labBodyAdmission.invalidFeedback)',bind);
 const guard=core.indexOf('if(labBodyAdmission.invalidGuard)',feedback);
 const after=core.indexOf("throw new TypeError('Native open play requires guarded participants without isolated overrides')",guard);
 const world=core.indexOf('const world = new RAPIER.World(',after);
 assert.ok(before>=0&&bind>before&&feedback>bind&&guard>feedback&&after>guard&&world>after);
 assert.equal(core.split('resolveLabBodyAdmission(').length-1,1);
 console.log('SE_04B41_BODY_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.42: collective and aerial admission only, not physical authority.
test('SE-04B.42 collective admission preserves legacy predicates and pre-world error priority',async()=>{
 const {resolveLabCollectiveAdmission,resolveLabAdmissionScope,supportsNativeOpenPlay,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidCollective:typeof o.collective!=='boolean'||(o.collective&&(!supportsNativeOpenPlay(id)||!o.guard||!o.feedback||o.keeper||o.directed||o.tackle!=='mixed')),
  invalidAerial:typeof o.aerial!=='boolean'||o.aerial&&(!o.collective||!o.feedback)
 });
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(const collective of [false,true])for(const aerial of [false,true])for(const guard of [false,true])
 for(const feedback of [false,true])for(const keeper of [false,true])for(const directed of [false,true])
 for(const tackle of ['mixed','shoulder','block','interception']){
  const o={collective,aerial,guard,feedback,keeper,directed,tackle};
  const actual=resolveLabCollectiveAdmission(resolveLabAdmissionScope(id),o),expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 const base={collective:true,aerial:true,guard:true,feedback:true,keeper:false,directed:false,tackle:'mixed'};
 for(const id of ['dribble-1v1','pass-pair',null,'forged-fixture'])for(const key of Object.keys(base))for(const value of [undefined,null,0,1,'',false,'truthy']){
  const o={...base,[key]:value},actual=resolveLabCollectiveAdmission(resolveLabAdmissionScope(id),o),expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const collectiveError='Native open play requires guarded participants without isolated overrides',aerialError='Native aerial research requires guarded collective action source';
 const guarded={diagnosticSmallSidedSituation:'dribble-1v1',diagnosticSmallSidedSide:'home',diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true};
 const cases=[
  [{diagnosticCollectiveActions:null},collectiveError],
  [{diagnosticCollectiveActions:true},collectiveError],
  [{diagnosticNativeAerialEnabled:null},aerialError],
  [{diagnosticNativeAerialEnabled:true},aerialError],
  [{...guarded,diagnosticCollectiveActions:true,diagnosticKeeperSingleShot:true},collectiveError],
  [{...guarded,diagnosticCollectiveActions:true,diagnosticDirectedDribble:true},collectiveError],
  [{...guarded,diagnosticCollectiveActions:true,diagnosticDuelTackleProfile:'shoulder'},collectiveError],
  [{...guarded,diagnosticCollectiveActions:true,diagnosticSmallSidedBodyFeedbackEnabled:false},collectiveError],
  [{...guarded,diagnosticCollectiveActions:false,diagnosticNativeAerialEnabled:true},aerialError],
  [{...guarded,diagnosticCollectiveActions:null,diagnosticNativeAerialEnabled:null},collectiveError],
  [{...guarded,diagnosticCollectiveActions:true,diagnosticNativeAerialEnabled:null,diagnosticNativeHalfTicks:120},aerialError],
  [{...guarded,diagnosticCollectiveActions:true,diagnosticSmallSidedBodyGuardEnabled:false},'Small-sided feedback needs selected physical bodies'],
  [{...guarded,diagnosticCollectiveActions:true,diagnosticNativeAerialEnabled:true,diagnosticNativeHalfTicks:120},'Native match half requires guarded full-field physical clock']
 ];
 for(const [options,message] of cases){assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;}
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,6656);
 assert.equal(comparisons,19968);assert.equal(edgeComparisons,392);assert.equal(guardRejections,13);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const before=core.indexOf("throw new TypeError('LAB body collision requires a small-sided exercise with actual shoe source')");
 const bind=core.indexOf('const labCollectiveAdmission=resolveLabCollectiveAdmission({',before);
 const collective=core.indexOf('if(labCollectiveAdmission.invalidCollective)',bind);
 const aerial=core.indexOf('if(labCollectiveAdmission.invalidAerial)',collective);
 const after=core.indexOf("throw new TypeError('Native match half requires guarded full-field physical clock')",aerial);
 const world=core.indexOf('const world = new RAPIER.World(',after);
 assert.ok(before>=0&&bind>before&&collective>bind&&aerial>collective&&after>aerial&&world>after);
 assert.equal(core.split('resolveLabCollectiveAdmission(').length-1,1);
 console.log('SE_04B42_COLLECTIVE_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.43: native period admission metadata only, not clock authority.
test('SE-04B.43 period admission preserves legacy predicates and pre-world error priority',async()=>{
 const {resolveLabPeriodAdmission,resolveLabAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidHalf:o.halfTicks!==null&&(!Number.isSafeInteger(o.halfTicks)||o.halfTicks<120||o.halfTicks>162000||id!=='full-field-native'||!o.collective),
  invalidOpening:typeof o.opening!=='boolean'||o.opening&&o.halfTicks===null,
  invalidAuthority:o.authority!==null&&(typeof o.authority!=='function'||!o.opening)
 });
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0,authorityCalls=0;
 const authoritySpy=()=>{authorityCalls++;throw new Error('unexpected authority invocation');};
 for(const id of ids)for(const halfTicks of [null,119,120,121,161999,162000,162001,120.5,NaN,'120'])
 for(const collective of [false,true])for(const opening of [false,true])for(const authority of [null,authoritySpy,{}]){
  const o={halfTicks,collective,opening,authority};
  const actual=resolveLabPeriodAdmission(resolveLabAdmissionScope(id),o),expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 const base={halfTicks:120,collective:true,opening:true,authority:authoritySpy};
 for(const id of ['full-field-native','dribble-1v1',null,'forged-fixture'])for(const key of Object.keys(base))
 for(const value of [undefined,null,0,1,'',false,'truthy',Infinity]){
  const o={...base,[key]:value},actual=resolveLabPeriodAdmission(resolveLabAdmissionScope(id),o),expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const halfError='Native match half requires guarded full-field physical clock',openingError='Native opening requires guarded full-field period clock',authorityError='A3 diagnostic authority requires original native opening';
 const guarded={diagnosticSmallSidedSituation:'full-field-native',diagnosticSmallSidedSide:'home',diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,diagnosticCollectiveActions:true};
 const cases=[
  [{diagnosticNativeHalfTicks:120},halfError],
  [{...guarded,diagnosticNativeHalfTicks:119},halfError],
  [{...guarded,diagnosticNativeHalfTicks:162001},halfError],
  [{...guarded,diagnosticNativeHalfTicks:120.5},halfError],
  [{...guarded,diagnosticNativeHalfTicks:'120'},halfError],
  [{...guarded,diagnosticCollectiveActions:false,diagnosticNativeHalfTicks:120},halfError],
  [{...guarded,diagnosticNativeOpeningRequired:true},openingError],
  [{...guarded,diagnosticNativeHalfTicks:120,diagnosticNativeOpeningRequired:null},openingError],
  [{...guarded,diagnosticNativeHalfTicks:120,diagnosticPeriodAuthority:authoritySpy},authorityError],
  [{...guarded,diagnosticNativeHalfTicks:162000,diagnosticNativeOpeningRequired:true,diagnosticPeriodAuthority:{}},authorityError],
  [{...guarded,diagnosticNativeHalfTicks:119,diagnosticNativeOpeningRequired:null,diagnosticPeriodAuthority:{}},halfError],
  [{...guarded,diagnosticNativeHalfTicks:120,diagnosticNativeOpeningRequired:null,diagnosticPeriodAuthority:{}},openingError],
  [{...guarded,diagnosticNativeAerialEnabled:null,diagnosticNativeHalfTicks:119},'Native aerial research requires guarded collective action source'],
  [{...guarded,diagnosticNativeHalfTicks:120,diagnosticNativeOpeningRequired:true,diagnosticPeriodAuthority:authoritySpy,diagnosticDirectedDribble:null},'Directed dribble requires original guarded 1v1']
 ];
 for(const [options,message] of cases){
  assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});
  guardRejections++;
 }
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,3120);
 assert.equal(comparisons,12480);assert.equal(edgeComparisons,384);assert.equal(guardRejections,14);assert.equal(worldConstructions,0);assert.equal(authorityCalls,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const before=core.indexOf("throw new TypeError('Native aerial research requires guarded collective action source')");
 const bind=core.indexOf('const labPeriodAdmission=resolveLabPeriodAdmission({',before);
 const half=core.indexOf('if(labPeriodAdmission.invalidHalf)',bind);
 const opening=core.indexOf('if(labPeriodAdmission.invalidOpening)',half);
 const authority=core.indexOf('if(labPeriodAdmission.invalidAuthority)',opening);
 const after=core.indexOf('const labIsolatedExerciseAdmission=resolveLabIsolatedExerciseAdmission(',authority);
 const world=core.indexOf('const world = new RAPIER.World(',after);
 assert.ok(before>=0&&bind>before&&half>bind&&opening>half&&authority>opening&&after>authority&&world>after);
 assert.equal(core.split('resolveLabPeriodAdmission(').length-1,1);
 console.log('SE_04B43_PERIOD_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,authorityCalls,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.44: isolate the two early shot research admission predicates only.
test('SE-04B.44 shot admission preserves exact profiles, rolling fraction and pre-world error priority',async()=>{
 const {resolveLabShotAdmission,resolveLabResearchAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const {LAB_SHOT_PROFILES}=await import('../src/lab-shot-calibration.mjs');
 const profiles=['power','low','placed','chip','curled','tap-in'];
 assert.deepEqual(LAB_SHOT_PROFILES,profiles);
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidFirstTime:typeof o.firstTime!=='boolean'||(o.firstTime&&(!o.latest||id!=='shot-solo'||o.rollFraction!==1)),
  invalidProfile:!profiles.includes(o.profile)||(o.profile!=='power'&&(!o.latest||id!=='shot-solo'))
 });
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(const firstTime of [false,true,null])for(const latest of [false,true,null])
 for(const profile of [...profiles,'forged-profile',null])for(const rollFraction of [0,1,'1']){
  const o={firstTime,latest,profile,rollFraction};
  const actual=resolveLabShotAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 const base={firstTime:true,latest:true,profile:'tap-in',rollFraction:1};
 for(const id of ['shot-solo','dribble-1v1',null,'forged-fixture'])for(const key of Object.keys(base))
 for(const value of [undefined,null,0,1,'',false,'truthy',Infinity]){
  const o={...base,[key]:value},actual=resolveLabShotAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const firstError='First-time shot requires canonical rolling-ball isolated shooter',profileError='Shot profile is available only in current isolated shot LAB',dynamicsError='Current LAB dynamics require original native action authority';
 const shot={diagnosticSmallSidedSituation:'shot-solo',diagnosticSmallSidedSide:'home',diagnosticLatestLabDynamics:true,diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true};
 const cases=[
  [{diagnosticFirstTimeShot:true},firstError],
  [{diagnosticFirstTimeShot:null,diagnosticIsolatedShotProfile:'forged-profile'},firstError],
  [{diagnosticFirstTimeShot:true,diagnosticLatestLabDynamics:true,diagnosticInitialRollFraction:1},firstError],
  [{...shot,diagnosticFirstTimeShot:true,diagnosticInitialRollFraction:0},firstError],
  [{...shot,diagnosticFirstTimeShot:true,diagnosticInitialRollFraction:'1'},firstError],
  [{diagnosticIsolatedShotProfile:'forged-profile'},profileError],
  [{diagnosticIsolatedShotProfile:null},profileError],
  [{...shot,diagnosticLatestLabDynamics:false,diagnosticIsolatedShotProfile:'low'},profileError],
  [{diagnosticLatestLabDynamics:true,diagnosticIsolatedShotProfile:'low'},profileError],
  [{diagnosticLatestLabDynamics:null},dynamicsError],
  [{diagnosticLatestLabDynamics:true},dynamicsError],
  [{...shot,diagnosticAutonomousFixtureActionEnabled:false,diagnosticIsolatedShotProfile:'low'},dynamicsError],
  [{...shot,diagnosticFirstTimeShot:true,diagnosticInitialRollFraction:1,diagnosticGroundLeadEnabled:true},'Ground lead requires current native pass or collective session']
 ];
 for(const [options,message] of cases){
  assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;
 }
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,5616);
 assert.equal(comparisons,16848);assert.equal(edgeComparisons,256);assert.equal(guardRejections,13);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const start=core.indexOf('const labResearchAdmissionScope=resolveLabResearchAdmissionScope(diagnosticSmallSidedSituation)');
 const binding=core.indexOf('const labShotAdmission=resolveLabShotAdmission({',start);
 const first=core.indexOf('if(labShotAdmission.invalidFirstTime)',binding);
 const profile=core.indexOf('if(labShotAdmission.invalidProfile)',first);
 const authority=core.indexOf("throw new TypeError('Current LAB dynamics require original native action authority')",profile);
 const ground=core.indexOf('const labGroundDeliveryAdmission=resolveLabGroundDeliveryAdmission(',authority);
 const world=core.indexOf('const world = new RAPIER.World(',ground);
 assert.ok(start>=0&&binding>start&&first>binding&&profile>first&&authority>profile&&ground>authority&&world>ground);
 assert.equal(core.split('resolveLabShotAdmission(').length-1,1);
 console.log('SE_04B44_SHOT_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.45: separate only pairing and Carry staging admission metadata.
test('SE-04B.45 Carry staging admission preserves raw legacy predicates and pre-world error priority',async()=>{
 const {resolveLabCarryStagingAdmission,resolveLabResearchAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidPair:(id===null)!==(o.side===null),
  invalidRunway:typeof o.runway!=='boolean'||(o.runway&&id!=='carry-solo'),
  invalidStance:typeof o.stance!=='boolean'||o.stance&&
   (!(id==='carry-solo'&&o.runway||id==='dribble-1v1'&&o.collective&&o.guard&&!o.directed)||
    !o.feet||!o.actions||o.historical||o.intent||o.fixed),
  invalidVariant:id===null&&o.variant!==0
 });
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 const flags=['runway','stance','collective','guard','directed','feet','actions','historical','intent','fixed'];
 for(const id of ids)for(const side of [null,'home'])for(const variant of [0,1])for(let mask=0;mask<2**flags.length;mask++){
  const o={side,variant};
  flags.forEach((key,i)=>{o[key]=Boolean(mask&(1<<i));});
  const actual=resolveLabCarryStagingAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 const base={side:'home',variant:0,runway:true,stance:true,collective:true,guard:true,directed:false,feet:true,actions:true,historical:false,intent:false,fixed:false};
 for(const id of ['carry-solo','dribble-1v1',null,'forged-fixture'])for(const key of Object.keys(base))
 for(const value of [undefined,null,0,1,'',false,'truthy',Infinity]){
  const o={...base,[key]:value},actual=resolveLabCarryStagingAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const pairError='Small-sided situation and attacking side must be paired',runwayError='Pre-kickoff runway only for solo native/intent research',stanceError='Body-relative stance requires current native Carry movement',variantError='Small-sided variant requires a paired physical exercise';
 const carry={diagnosticSmallSidedSituation:'carry-solo',diagnosticSmallSidedSide:'home',diagnosticCarryRunwayStart:true,diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true};
 const cases=[
  [{diagnosticSmallSidedSide:'home'},pairError],
  [{diagnosticSmallSidedSituation:'carry-solo',diagnosticCarryRunwayStart:null},pairError],
  [{diagnosticCarryRunwayStart:null,diagnosticBodyRelativeCarryStance:null},runwayError],
  [{diagnosticCarryRunwayStart:true},runwayError],
  [{diagnosticSmallSidedSituation:'dribble-1v1',diagnosticSmallSidedSide:'home',diagnosticCarryRunwayStart:true},runwayError],
  [{diagnosticBodyRelativeCarryStance:null,diagnosticSmallSidedVariantIndex:1},stanceError],
  [{diagnosticBodyRelativeCarryStance:true},stanceError],
  [{...carry,diagnosticBodyRelativeCarryStance:true,diagnosticPlayerFootContactsEnabled:false},stanceError],
  [{...carry,diagnosticBodyRelativeCarryStance:true,diagnosticHistoricalCarryPhysics:true},stanceError],
  [{...carry,diagnosticBodyRelativeCarryStance:true,diagnosticNativeFixedCarryResearchEnabled:true},stanceError],
  [{diagnosticSmallSidedVariantIndex:1,diagnosticSoloSprintActiveFootReleaseM:1},variantError],
  [{diagnosticSmallSidedVariantIndex:'0'},variantError],
  [{...carry,diagnosticBodyRelativeCarryStance:true,diagnosticSoloSprintActiveFootReleaseM:1},'Active-foot release only in isolated genuine Sprint experiment'],
  [{diagnosticPlayerBodyCollidersEnabled:true,diagnosticPlayerFootContactsEnabled:true,diagnosticSmallSidedSide:'home'},'Shared contact events require both native bridges without football action authority']
 ];
 for(const [options,message] of cases){assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;}
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,106496);
 assert.equal(comparisons,532480);assert.equal(edgeComparisons,1536);assert.equal(guardRejections,14);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const before=core.indexOf("throw new TypeError('Shared contact events require both native bridges without football action authority')");
 const bind=core.indexOf('const labCarryStagingAdmission=resolveLabCarryStagingAdmission({',before);
 const pair=core.indexOf('if(labCarryStagingAdmission.invalidPair)',bind);
 const runway=core.indexOf('if(labCarryStagingAdmission.invalidRunway)',pair);
 const stance=core.indexOf('if(labCarryStagingAdmission.invalidStance)',runway);
 const variant=core.indexOf('if(labCarryStagingAdmission.invalidVariant)',stance);
 const after=core.indexOf("throw new TypeError('Active-foot release only in isolated genuine Sprint experiment')",variant);
 const world=core.indexOf('const world = new RAPIER.World(',after);
 assert.ok(before>=0&&bind>before&&pair>bind&&runway>pair&&stance>runway&&variant>stance&&after>variant&&world>after);
 assert.equal(core.split('resolveLabCarryStagingAdmission(').length-1,1);
 console.log('SE_04B45_CARRY_STAGING_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.46: separate only isolated Sprint experiment admission metadata.
test('SE-04B.46 Sprint research admission preserves exact values and pre-world error priority',async()=>{
 const {resolveLabSprintResearchAdmission,resolveLabResearchAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidRelease:![0,0.06,0.1].includes(o.release)||(o.release!==0&&(
   !o.fixed||o.longStride||id!=='carry-solo'||o.cadence!==1||o.lateral!==1||o.guard)),
  invalidLongStride:typeof o.longStride!=='boolean'||(o.longStride&&(
   !o.fixed||id!=='carry-solo'||o.cadence!==0.9||o.lateral!==1||o.guard))
 });
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(const release of [0,0.06,0.1,1])for(const longStride of [false,true])
 for(const fixed of [false,true])for(const cadence of [1,0.9,1.1])
 for(const lateral of [1,0.9])for(const guard of [false,true]){
  const o={release,longStride,fixed,cadence,lateral,guard};
  const actual=resolveLabSprintResearchAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 const base={release:0.06,longStride:false,fixed:true,cadence:1,lateral:1,guard:false};
 for(const id of ['carry-solo','dribble-1v1',null,'forged-fixture'])for(const key of Object.keys(base))
 for(const value of [undefined,null,0,1,'',false,'truthy',Infinity]){
  const o={...base,[key]:value},actual=resolveLabSprintResearchAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const releaseError='Active-foot release only in isolated genuine Sprint experiment',strideError='Long-stride trial requires isolated fixed native Carry';
 const carry={diagnosticSmallSidedSituation:'carry-solo',diagnosticSmallSidedSide:'home',diagnosticNativeFixedCarryResearchEnabled:true};
 const cases=[
  [{diagnosticSoloSprintActiveFootReleaseM:1},releaseError],
  [{diagnosticSoloSprintActiveFootReleaseM:0.06},releaseError],
  [{...carry,diagnosticNativeFixedSprintLongStrideEnabled:true,diagnosticSoloSprintActiveFootReleaseM:0.06},releaseError],
  [{...carry,diagnosticSoloSprintActiveFootReleaseM:0.1,diagnosticSoloSprintCadenceScale:0.9},releaseError],
  [{...carry,diagnosticSoloSprintActiveFootReleaseM:0.1,diagnosticSoloSprintLateralTrackScale:0.9},releaseError],
  [{...carry,diagnosticSoloSprintActiveFootReleaseM:0.1,diagnosticSmallSidedBodyGuardEnabled:true},releaseError],
  [{diagnosticNativeFixedSprintLongStrideEnabled:null},strideError],
  [{diagnosticNativeFixedSprintLongStrideEnabled:true},strideError],
  [{...carry,diagnosticNativeFixedSprintLongStrideEnabled:true},strideError],
  [{...carry,diagnosticNativeFixedSprintLongStrideEnabled:true,diagnosticSoloSprintCadenceScale:0.9,diagnosticSoloSprintLateralTrackScale:0.9},strideError],
  [{...carry,diagnosticNativeFixedSprintLongStrideEnabled:true,diagnosticSoloSprintCadenceScale:0.9,diagnosticSmallSidedBodyGuardEnabled:true},strideError],
  [{...carry,diagnosticNativeFixedSprintLongStrideEnabled:true,diagnosticSoloSprintCadenceScale:0.9},'Native fixed Carry only in interior isolated DEV research'],
  [{diagnosticSmallSidedVariantIndex:1,diagnosticSoloSprintActiveFootReleaseM:1},'Small-sided variant requires a paired physical exercise'],
  [{diagnosticSmallSidedSide:'home',diagnosticSoloSprintActiveFootReleaseM:1},'Small-sided situation and attacking side must be paired']
 ];
 for(const [options,message] of cases){assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;}
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,4992);
 assert.equal(comparisons,14976);assert.equal(edgeComparisons,384);assert.equal(guardRejections,14);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const before=core.indexOf("throw new TypeError('Small-sided variant requires a paired physical exercise')");
 const bind=core.indexOf('const labSprintResearchAdmission=resolveLabSprintResearchAdmission({',before);
 const release=core.indexOf('if(labSprintResearchAdmission.invalidRelease)',bind);
 const stride=core.indexOf('if(labSprintResearchAdmission.invalidLongStride)',release);
 const after=core.indexOf("throw new TypeError('Native fixed Carry only in interior isolated DEV research')",stride);
 const world=core.indexOf('const world = new RAPIER.World(',after);
 assert.ok(before>=0&&bind>before&&release>bind&&stride>release&&after>stride&&world>after);
 assert.equal(core.split('resolveLabSprintResearchAdmission(').length-1,1);
 console.log('SE_04B46_SPRINT_RESEARCH_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.47: isolate fixed Carry and intent SOLO admission, not execution.
test('SE-04B.47 solo Carry research admission preserves exact opt-ins and pre-world error priority',async()=>{
 const {resolveLabSoloCarryResearchAdmission,resolveLabResearchAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidFixed:typeof o.fixed!=='boolean'||(o.fixed&&(
   id!=='carry-solo'||!o.runway||o.intent||!o.feet||!o.actions||o.guard)),
  invalidIntent:typeof o.intent!=='boolean'||(o.intent&&(
   id!=='carry-solo'||!o.feet||!o.actions||o.guard||
   o.width!==1||o.length!==1||o.recovery!==1||o.cadence!==1||o.lateral!==1))
 });
 const flags=['fixed','runway','intent','feet','actions','guard'];
 const scales=['width','length','recovery','cadence','lateral'];
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(let mask=0;mask<2**flags.length;mask++)for(let sm=0;sm<2**scales.length;sm++){
  const o={};
  flags.forEach((key,i)=>{o[key]=Boolean(mask&(1<<i));});
  scales.forEach((key,i)=>{o[key]=sm&(1<<i)?0.9:1;});
  const actual=resolveLabSoloCarryResearchAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 const base={fixed:false,runway:true,intent:true,feet:true,actions:true,guard:false,width:1,length:1,recovery:1,cadence:1,lateral:1};
 for(const id of ['carry-solo','dribble-1v1',null,'forged-fixture'])for(const key of Object.keys(base))
 for(const value of [undefined,null,0,1,'',false,'truthy',Infinity]){
  const o={...base,[key]:value},actual=resolveLabSoloCarryResearchAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const fixedError='Native fixed Carry only in interior isolated DEV research',intentError='Intent SOLO gameplay is DEV-only and cannot alter native modes';
 const carry={diagnosticSmallSidedSituation:'carry-solo',diagnosticSmallSidedSide:'home'};
 const fixed={...carry,diagnosticNativeFixedCarryResearchEnabled:true,diagnosticCarryRunwayStart:true,diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true};
 const intent={...carry,diagnosticIntentDrivenSoloCarryEnabled:true,diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true};
 const cases=[
  [{diagnosticNativeFixedCarryResearchEnabled:null},fixedError],
  [{diagnosticNativeFixedCarryResearchEnabled:true},fixedError],
  [{...fixed,diagnosticCarryRunwayStart:false},fixedError],
  [{...fixed,diagnosticIntentDrivenSoloCarryEnabled:true},fixedError],
  [{...fixed,diagnosticPlayerFootContactsEnabled:false},fixedError],
  [{...fixed,diagnosticAutonomousFixtureActionEnabled:false},fixedError],
  [{...fixed,diagnosticSmallSidedBodyGuardEnabled:true},fixedError],
  [{diagnosticIntentDrivenSoloCarryEnabled:null},intentError],
  [{diagnosticIntentDrivenSoloCarryEnabled:true},intentError],
  [{...intent,diagnosticPlayerFootContactsEnabled:false},intentError],
  [{...intent,diagnosticAutonomousFixtureActionEnabled:false},intentError],
  [{...intent,diagnosticSmallSidedBodyGuardEnabled:true},intentError],
  ...['diagnosticSoloShoeWidthScale','diagnosticSoloShoeLengthScale','diagnosticSoloRecoveryStepScale','diagnosticSoloSprintCadenceScale','diagnosticSoloSprintLateralTrackScale'].map(key=>[{...intent,[key]:0.9},intentError]),
  [{diagnosticNativeFixedCarryResearchEnabled:null,diagnosticNativeFixedSprintLongStrideEnabled:null},'Long-stride trial requires isolated fixed native Carry'],
  [{diagnosticSoloShoeWidthScale:0.9},'Only isolated solo Carry counterfactual shoe widths 0.9/1/1.1']
 ];
 for(const [options,message] of cases){assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;}
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,53248);
 assert.equal(comparisons,159744);assert.equal(edgeComparisons,704);assert.equal(guardRejections,19);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const before=core.indexOf("throw new TypeError('Long-stride trial requires isolated fixed native Carry')");
 const bind=core.indexOf('const labSoloCarryResearchAdmission=resolveLabSoloCarryResearchAdmission({',before);
 const fixedGuard=core.indexOf('if(labSoloCarryResearchAdmission.invalidFixed)',bind);
 const intentGuard=core.indexOf('if(labSoloCarryResearchAdmission.invalidIntent)',fixedGuard);
 const after=core.indexOf("throw new TypeError('Only isolated solo Carry counterfactual shoe widths 0.9/1/1.1')",intentGuard);
 const world=core.indexOf('const world = new RAPIER.World(',after);
 assert.ok(before>=0&&bind>before&&fixedGuard>bind&&intentGuard>fixedGuard&&after>intentGuard&&world>after);
 assert.equal(core.split('resolveLabSoloCarryResearchAdmission(').length-1,1);
 console.log('SE_04B47_SOLO_CARRY_RESEARCH_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.48: admission of the original solo scale counterfactuals only.
test('SE-04B.48 solo scale admission preserves exact sets, Sprint exception and pre-world error priority',async()=>{
 const {resolveLabSoloScaleAdmission,resolveLabResearchAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const legacy=(id,o)=>({
  invalidWidth:![0.9,1,1.1].includes(o.width)||(o.width!==1&&(id!=='carry-solo'||!o.feet||!o.actions||!o.guard)),
  invalidLongitudinal:![0.9,1,1.05,1.075,1.1].includes(o.length)||![0.85,0.925,1,1.15].includes(o.recovery)||
   ((o.length!==1||o.recovery!==1)&&(id!=='carry-solo'||!o.feet||!o.actions||!o.guard)),
  invalidGait:![0.9,1,1.1].includes(o.cadence)||![0.9,1,1.1].includes(o.lateral)||
   ((o.cadence!==1||o.lateral!==1)&&(id!=='carry-solo'||!o.feet||!o.actions||!(o.guard||(o.longStride&&o.cadence===0.9&&o.lateral===1))))
 });
 const flags=['feet','actions','guard','longStride'];
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 for(const id of ids)for(let mask=0;mask<16;mask++)
 for(const width of [1,0.9,0.8])for(const length of [1,1.075,0.8])for(const recovery of [1,0.925,0.8])
 for(const cadence of [1,0.9,0.8])for(const lateral of [1,0.9,0.8]){
  const o={width,length,recovery,cadence,lateral};flags.forEach((key,i)=>{o[key]=Boolean(mask&(1<<i));});
  const actual=resolveLabSoloScaleAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  assert.ok(Object.isFrozen(actual));comparisons++;configurations++;
 }
 for(const id of ['carry-solo','dribble-1v1',null,'forged-fixture'])for(const guard of [true,false]){
  const base={width:1,length:1,recovery:1,cadence:0.9,lateral:1,feet:true,actions:true,guard,longStride:true};
  for(const key of Object.keys(base))for(const value of [undefined,null,0,1,'',false,true,'truthy',Infinity,0.9,1.075,0.925,1.15,1.1,0.85,1.05,NaN]){
   const o={...base,[key]:value},actual=resolveLabSoloScaleAdmission(resolveLabResearchAdmissionScope(id),o),expected=legacy(id,o);
   for(const field of Object.keys(expected)){assert.equal(actual[field],expected[field]);edgeComparisons++;}
  }
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const widthError='Only isolated solo Carry counterfactual shoe widths 0.9/1/1.1',lengthError='Longitudinal solo shoe experiments require guarded native Carry',gaitError='Sprint gait research requires original guarded solo Carry';
 const carry={diagnosticSmallSidedSituation:'carry-solo',diagnosticSmallSidedSide:'home',diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,diagnosticSmallSidedBodyGuardEnabled:true};
 const cases=[
  [{diagnosticSoloShoeWidthScale:0.9},widthError],
  [{diagnosticSoloShoeWidthScale:null},widthError],
  [{...carry,diagnosticSoloShoeWidthScale:0.8,diagnosticSoloShoeLengthScale:0.8},widthError],
  [{...carry,diagnosticSoloShoeWidthScale:1.1,diagnosticSoloShoeLengthScale:0.8},lengthError],
  [{diagnosticSoloShoeLengthScale:1.05},lengthError],
  [{...carry,diagnosticSoloRecoveryStepScale:0.9},lengthError],
  [{...carry,diagnosticSoloShoeLengthScale:0.8,diagnosticSoloSprintCadenceScale:0.8},lengthError],
  [{diagnosticSoloSprintCadenceScale:0.9},gaitError],
  [{...carry,diagnosticSoloSprintCadenceScale:0.8},gaitError],
  [{...carry,diagnosticSoloSprintLateralTrackScale:null},gaitError],
  [{diagnosticNativeFixedCarryResearchEnabled:null,diagnosticSoloShoeWidthScale:0.8},'Native fixed Carry only in interior isolated DEV research'],
  [{diagnosticNativeFixedSprintLongStrideEnabled:true,diagnosticSoloSprintCadenceScale:0.8},'Long-stride trial requires isolated fixed native Carry']
 ];
 for(const [options,message] of cases){assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;}
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,101088);
 assert.equal(comparisons,404352);assert.equal(edgeComparisons,3672);assert.equal(guardRejections,12);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const before=core.indexOf('if(labSoloCarryResearchAdmission.invalidIntent)');
 const bind=core.indexOf('const labSoloScaleAdmission=resolveLabSoloScaleAdmission({',before);
 const width=core.indexOf('if(labSoloScaleAdmission.invalidWidth)',bind);
 const longitudinal=core.indexOf('if(labSoloScaleAdmission.invalidLongitudinal)',width);
 const gait=core.indexOf('if(labSoloScaleAdmission.invalidGait)',longitudinal);
 const after=core.indexOf('const labAdmissionScope=resolveLabAdmissionScope',gait);
 const world=core.indexOf('const world = new RAPIER.World(',after);
 assert.ok(before>=0&&bind>before&&width>bind&&longitudinal>width&&gait>longitudinal&&after>gait&&world>after);
 assert.equal(core.split('resolveLabSoloScaleAdmission(').length-1,1);
 console.log('SE_04B48_SOLO_SCALE_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.49: isolate the remaining dynamics/full-field admission predicates.
test('SE-04B.49 LAB dynamics and full-field admission preserve raw source gates and error priority',async()=>{
 const {labLatestDynamicsInvalid,labFullFieldCollectiveInvalid,resolveLabAdmissionScope,AERIAL_LAB_SCENARIOS}=await import('../src/small-sided-lab-scenarios.mjs');
 const situations=[...new Set(['full-field-native','keeper-1v1','duel-2v2','duel-3v3','carry-solo','dribble-1v1','pass-pair','cross-pair','shot-solo','defender-1v1',...AERIAL_LAB_SCENARIOS.map(d=>d.id)])];
 const ids=[...situations,null,undefined,'','forged-fixture',0,{}];
 const keys=['latest','actions','collective'];
 let configurations=0,comparisons=0,edgeComparisons=0,guardRejections=0,worldConstructions=0;
 const check=(id,o)=>{
  assert.equal(labLatestDynamicsInvalid(o),typeof o.latest!=='boolean'||(o.latest&&!o.actions));
  assert.equal(labFullFieldCollectiveInvalid(resolveLabAdmissionScope(id),o),id==='full-field-native'&&!o.collective);
 };
 for(const id of ids)for(let mask=0;mask<8;mask++){
  const o={};keys.forEach((key,i)=>{o[key]=Boolean(mask&(1<<i));});
  check(id,o);configurations++;comparisons+=2;
 }
 for(const id of ['full-field-native','carry-solo',null,'forged-fixture'])
 for(const key of keys)for(const value of [undefined,null,0,1,'',false,true,'truthy',Infinity,{}]){
  check(id,{latest:true,actions:true,collective:true,[key]:value});edgeComparisons+=2;
 }
 const R={World:function(){worldConstructions++;throw new Error('unexpected world construction');}};
 const dynamicsError='Current LAB dynamics require original native action authority',fullFieldError='Full field requires guarded native open play';
 const full={diagnosticSmallSidedSituation:'full-field-native',diagnosticSmallSidedSide:'home'};
 const cases=[
  [{diagnosticLatestLabDynamics:null},dynamicsError],
  [{diagnosticLatestLabDynamics:true},dynamicsError],
  [{diagnosticLatestLabDynamics:true,diagnosticGroundControlMode:'forged'},dynamicsError],
  [{diagnosticLatestLabDynamics:null,diagnosticIsolatedShotProfile:'forged'},'Shot profile is available only in current isolated shot LAB'],
  [full,fullFieldError],
  [{...full,diagnosticLatestLabDynamics:true},dynamicsError],
  [{...full,diagnosticCollectiveActions:null},'Native open play requires guarded participants without isolated overrides'],
  [{...full,diagnosticKeeperSingleShot:true},'Single-shot exercise requires the native keeper duel']
 ];
 for(const [options,message] of cases){assert.throws(()=>createEngine(R,{},options),{name:'TypeError',message});guardRejections++;}
 assert.equal(situations.length,20);assert.equal(ids.length,26);assert.equal(configurations,208);
 assert.equal(comparisons,416);assert.equal(edgeComparisons,240);assert.equal(guardRejections,8);assert.equal(worldConstructions,0);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const shot=core.indexOf('if(labShotAdmission.invalidProfile)');
 const dynamics=core.indexOf('if(labLatestDynamicsInvalid(',shot);
 const ground=core.indexOf('const labGroundDeliveryAdmission=',dynamics);
 const keeper=core.indexOf('if(labIsolatedExerciseAdmission.invalidKeeper)',ground);
 const fullField=core.indexOf('if(labFullFieldCollectiveInvalid(',keeper);
 const fixture=core.indexOf('const labFixtureRequest=',fullField);
 const world=core.indexOf('const world = new RAPIER.World(',fixture);
 assert.ok(shot>=0&&dynamics>shot&&ground>dynamics&&keeper>ground&&fullField>keeper&&fixture>fullField&&world>fixture);
 assert.equal(core.split('labLatestDynamicsInvalid(').length-1,1);
 assert.equal(core.split('labFullFieldCollectiveInvalid(').length-1,1);
 console.log('SE_04B49_DYNAMICS_FULL_FIELD_ADMISSION_BOUNDARY '+JSON.stringify({situations:situations.length,inputs:ids.length,configurations,comparisons,edgeComparisons,guardRejections,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.50: separate the LAB surface selection from native ground geometry.
// Observe the actual first Rapier cuboid constructor for both accepted modes.
test('SE-04B.50 native ground surface retains legacy and extended physical extents',async()=>{
 const {nativeBallGroundSurfaceHalfExtents}=await import('../src/core.mjs');
 const {resolveLabGroundSurfaceMode}=await import('../src/small-sided-lab-scenarios.mjs');
 let modeComparisons=0,geometryComparisons=0,worldConstructions=0;
 for(const latest of [false,true]){
  const expected=latest?[53.5,35,0.2]:[52.5,34,0.2];
  const mode=resolveLabGroundSurfaceMode(latest);
  assert.equal(mode,latest?'extended':'legacy');modeComparisons++;
  const actual=nativeBallGroundSurfaceHalfExtents(mode);
  assert.deepEqual(actual,expected);assert.ok(Object.isFrozen(actual));geometryComparisons++;
 }
 assert.throws(()=>nativeBallGroundSurfaceHalfExtents('forged'),{name:'TypeError',message:'Unknown native ground surface mode'});
 const R=await initializeRapier(rapier);
 const cases=[{latest:false,input:{preset:'roll'},options:{}}];
 for(const side of ['home','away']){
  const id='full-field-native',fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex:0});
  cases.push({latest:true,input:fixture.ball,options:{
   diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:0,
   diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
   diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,
   diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticGroundLeadEnabled:false,
   diagnosticGroundControlMode:'legacy',diagnosticNativeHalfTicks:B06_HALF_TICKS,
   diagnosticNativeOpeningRequired:false,diagnosticPeriodAuthority:null
  }});
 }
 for(const {latest,input,options} of cases){
  const calls=[];
  class ObservedColliderDesc extends R.ColliderDesc{
   static cuboid(...args){calls.push(args);return R.ColliderDesc.cuboid(...args);}
  }
  const engine=createEngine({...R,ColliderDesc:ObservedColliderDesc},input,options);
  worldConstructions++;
  try{
   assert.deepEqual(calls[0],latest?[53.5,35,0.2]:[52.5,34,0.2]);
   geometryComparisons++;
   assert.equal(engine.snapshot().tick,0);
  }finally{engine.dispose();}
 }
 assert.equal(worldConstructions,3);assert.equal(modeComparisons,2);assert.equal(geometryComparisons,5);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const gate=core.indexOf('if(labLatestDynamicsInvalid(');
 const world=core.indexOf('const world = new RAPIER.World(',gate);
 const mode=core.indexOf('const groundSurfaceMode=resolveLabGroundSurfaceMode(diagnosticLatestLabDynamics||canonicalPhysics)',world);
 const cuboid=core.indexOf('RAPIER.ColliderDesc.cuboid(...nativeBallGroundSurfaceHalfExtents(groundSurfaceMode))',mode);
 assert.ok(gate>=0&&world>gate&&mode>world&&cuboid>mode);
 assert.equal(core.split('resolveLabGroundSurfaceMode(').length-1,1);
 console.log('SE_04B50_NATIVE_GROUND_SURFACE_BOUNDARY '+JSON.stringify({modes:2,modeComparisons,geometryComparisons,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.51: keeper receipt exposure is compatibility metadata, not physics.
// Check the actual engine API on ordinary, isolated and collective worlds.
test('SE-04B.51 keeper receipt modes preserve isolated and collective native readouts',async()=>{
 const {resolveLabKeeperReceiptMode}=await import('../src/small-sided-lab-scenarios.mjs');
 let modeComparisons=0,apiComparisons=0,readoutComparisons=0,worldConstructions=0;
 for(const collective of [false,true]){
  assert.equal(resolveLabKeeperReceiptMode(collective),collective?'collective':'isolated');modeComparisons++;
 }
 const R=await initializeRapier(rapier);
 const cases=[{kind:'ordinary',input:{preset:'roll'},options:{}}];
 for(const side of ['home','away'])for(const kind of ['isolated','collective']){
  const id=kind==='collective'?'full-field-native':'keeper-1v1';
  const fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex:0});
  cases.push({kind,input:fixture.ball,options:{
   diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:0,
   diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
   diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,
   ...(kind==='collective'?{diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,
    diagnosticGroundLeadEnabled:false,diagnosticGroundControlMode:'legacy',diagnosticNativeHalfTicks:B06_HALF_TICKS,
    diagnosticNativeOpeningRequired:false,diagnosticPeriodAuthority:null}:{diagnosticKeeperSingleShot:true})
  }});
 }
 for(const {kind,input,options} of cases){
  const engine=createEngine(R,input,options);worldConstructions++;
  try{
   assert.equal(Object.hasOwn(engine,'keeperDiveSnapshot'),kind==='isolated');apiComparisons++;
   assert.equal(Object.hasOwn(engine,'nativeKeeperSnapshots'),kind==='collective');apiComparisons++;
   if(kind==='isolated'){
    const receipt=engine.keeperDiveSnapshot();assert.ok(receipt&&typeof receipt==='object');readoutComparisons++;
   }
   if(kind==='collective'){
    const receipts=engine.nativeKeeperSnapshots();assert.ok(Object.isFrozen(receipts));
    assert.equal(receipts.length,2);readoutComparisons++;
   }
   assert.equal(engine.snapshot().tick,0);
  }finally{engine.dispose();}
 }
 assert.equal(modeComparisons,2);assert.equal(apiComparisons,10);assert.equal(readoutComparisons,4);assert.equal(worldConstructions,5);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.equal(core.split('resolveLabKeeperReceiptMode(').length-1,1);
 assert.ok(core.includes("const keeperDive=keeperReceiptMode==='isolated'?(keeperDives[0]??null):null;"));
 assert.ok(core.includes("...(keeperReceiptMode==='collective'?{nativeKeeperSnapshots:keeperSnapshots}:{}),"));
 console.log('SE_04B51_KEEPER_RECEIPT_BOUNDARY '+JSON.stringify({modes:2,modeComparisons,apiComparisons,readoutComparisons,worldConstructions,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.52: isolate the compatibility selector from native block provenance.
// These predicate comparisons are not independent physical-world matches.
test('SE-04B.52 native deliberate block witness retains collective and isolated provenance gates',async()=>{
 const {resolveLabBlockWitnessMode}=await import('../src/small-sided-lab-scenarios.mjs');
 const {nativeDeliberateBlockWitness}=await import('../src/core.mjs');
 const decisions=[undefined,null,false,Object.freeze({kind:'block-shot',originalCanonicalMover:true,readOnly:true})];
 const frames=[undefined,null,{},
  {defensiveDecision:{kind:'intercept'},blockApproach:{actorId:'home-2'}},
  {defensiveDecision:{kind:'block'}},
  {defensiveDecision:{kind:'block'},blockApproach:{actorId:'home-2'}},
  {defensiveDecision:{kind:'block'},blockApproach:{actorId:'away-2'}}];
 let modeComparisons=0,witnessComparisons=0;
 for(const collective of [false,true]){
  const mode=resolveLabBlockWitnessMode(collective);
  assert.equal(mode,collective?'collective':'isolated');modeComparisons++;
  for(const decision of decisions)for(const playerFrame of frames)for(const actor of ['home-2','away-2']){
   const expected=decision&&(collective||playerFrame?.defensiveDecision?.kind==='block'&&playerFrame.blockApproach?.actorId===actor);
   assert.equal(nativeDeliberateBlockWitness(decision,mode,playerFrame,actor),expected);witnessComparisons++;
  }
 }
 assert.equal(modeComparisons,2);assert.equal(witnessComparisons,112);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const mode=core.indexOf('const blockWitnessMode=resolveLabBlockWitnessMode(diagnosticCollectiveActions)');
 const source=core.indexOf("const decision=playerFrame?.smallSidedMovementDecisions?.find(d=>d.id===actor&&d.tick===tick&&d.kind==='block-shot'&&d.originalCanonicalMover===true&&d.readOnly===true)");
 const deliberate=core.indexOf('const deliberate=nativeDeliberateBlockWitness(decision,blockWitnessMode,playerFrame,actor)',source);
 const contact=core.indexOf('if(deliberate&&(blockLegs.length?blockActiveLegs[0]===actor:blockActive[0]===actor&&hasExclusiveNativeShoeStart(recorderFoot,actor)))',deliberate);
 const observe=core.indexOf('const observed=observeNativeShotBlock(',contact);
 assert.ok(mode>=0&&source>mode&&deliberate>source&&contact>deliberate&&observe>contact);
 assert.equal(core.split('resolveLabBlockWitnessMode(').length-1,1);
 console.log('SE_04B52_BLOCK_WITNESS_BOUNDARY '+JSON.stringify({modes:2,modeComparisons,witnessComparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.53: preserve the executor's original option translation exactly.
// This is an argument comparison, not an independent physical-world match.
test('SE-04B.53 LAB delivery and receiving executor options preserve raw values and disabled nulls',async()=>{
 const {resolveLabExecutorDeliveryContext}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 for(const lead of [false,true])for(const cushion of [false,true])
 for(const decision of [false,true])for(const tap of [false,true])
 for(const side of [null,'home','away'])for(const deceleration of [0,0.8,1.5,undefined])
 for(const control of ['legacy','graded',undefined]){
  const expected={groundLeadDecelerationMps2:lead?deceleration:null,groundControlMode:control,
   researchReceivingCushionSide:cushion?side:null,researchReceivingDecisionSide:decision?side:null,
   researchReceiverTapSide:tap?side:null};
  const actual=resolveLabExecutorDeliveryContext({lead,deceleration,control,cushion,decision,tap,side});
  assert.ok(Object.isFrozen(actual));assert.deepEqual(Object.keys(actual),Object.keys(expected));
  for(const key of Object.keys(expected)){assert.equal(actual[key],expected[key]);comparisons++;}
  configurations++;
 }
 assert.equal(configurations,576);assert.equal(comparisons,2880);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const admission=core.indexOf('const labGroundDeliveryAdmission=resolveLabGroundDeliveryAdmission(');
 const executor=core.indexOf('const actionExecutor=diagnosticAutonomousFixtureActionEnabled?',admission);
 const context=core.indexOf('...resolveLabExecutorDeliveryContext({',executor);
 assert.ok(admission>=0&&executor>admission&&context>executor);
 assert.equal(core.split('resolveLabExecutorDeliveryContext(').length-1,1);
 for(const key of ['groundLeadDecelerationMps2:diagnosticGroundLeadEnabled','researchReceivingCushionSide:diagnosticResearchReceivingCushionEnabled','researchReceivingDecisionSide:diagnosticResearchReceivingDecisionEnabled','researchReceiverTapSide:diagnosticResearchReceiverTapEnabled'])assert.ok(!core.includes(key));
 console.log('SE_04B53_EXECUTOR_DELIVERY_CONTEXT_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.54: evidence admission only, not a physical-world comparison.
test('SE-04B.54 LAB runtime delivery evidence flags preserve original native snapshot gates',async()=>{
 const {resolveLabRuntimeDeliveryEvidenceContext}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 for(const firstTimeShot of [false,true])
 for(const shotProfile of ['power','low','placed','chip','curled','tap-in',null,undefined])
 for(const groundControlMode of ['legacy','graded',undefined]){
  const flags=resolveLabRuntimeDeliveryEvidenceContext({firstTimeShot,shotProfile,groundControlMode});
  assert.ok(Object.isFrozen(flags));
  assert.equal(flags.previousStrike,firstTimeShot&&shotProfile!=='tap-in');comparisons++;
  assert.equal(flags.priorVelocity,firstTimeShot);comparisons++;
  assert.equal(flags.reception,groundControlMode!=='legacy');comparisons++;
  for(const restarting of [false,true])for(const pairedShoeBridge of [false,true]){
   assert.equal(!restarting&&pairedShoeBridge&&flags.reception,!restarting&&pairedShoeBridge&&groundControlMode!=='legacy');comparisons++;
  }
  configurations++;
 }
 assert.equal(configurations,48);assert.equal(comparisons,336);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const admission=core.indexOf('const labGroundDeliveryAdmission=resolveLabGroundDeliveryAdmission(');
 const binding=core.indexOf('const labRuntimeDeliveryEvidence=resolveLabRuntimeDeliveryEvidenceContext(');
 const step=core.indexOf('function step(playerFrame,restartPlacement=null)');
 assert.ok(admission>=0&&binding>admission&&step>binding);
 assert.equal(core.split('resolveLabRuntimeDeliveryEvidenceContext(').length-1,1);
 assert.ok(core.includes('const previousStrike=labRuntimeDeliveryEvidence.previousStrike?'));
 assert.ok(core.includes('const previousReception=!restarting&&pairedShoeBridge&&labRuntimeDeliveryEvidence.reception?'));
 assert.ok(core.includes('...(labRuntimeDeliveryEvidence.priorVelocity?{priorNativeBallVelocity:preStepBall.velocity}:{})'));
 assert.ok(core.includes('...(labRuntimeDeliveryEvidence.reception?{reception:actionExecutor?.latestReceptionSnapshot()??null}:{})'));
 console.log('SE_04B54_RUNTIME_DELIVERY_EVIDENCE_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.55: exercise lifecycle predicates, not independent physics worlds.
test('SE-04B.55 isolated keeper single-shot phase preserves original native witness gates',async()=>{
 const {resolveLabKeeperSingleShotPhase}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 for(const enabled of [false,true])for(const recordedTick of [null,0,1,42]){
  const phase=resolveLabKeeperSingleShotPhase(enabled,recordedTick);
  assert.equal(phase==='pending',enabled&&recordedTick===null);comparisons++;
  assert.equal(phase==='recorded',enabled&&recordedTick!==null);comparisons++;
  for(const starts of [[],['away-10'],['home-10']]){
   assert.equal(phase==='recorded'&&starts.includes('home-10'),enabled&&recordedTick!==null&&starts.includes('home-10'));comparisons++;
  }
  configurations++;
 }
 assert.equal(configurations,8);assert.equal(comparisons,40);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const admission=core.indexOf('const labIsolatedExerciseAdmission=resolveLabIsolatedExerciseAdmission(');
 const step=core.indexOf('function step(playerFrame,restartPlacement=null)');
 const binding=core.indexOf('const labKeeperSingleShotPhase=resolveLabKeeperSingleShotPhase(');
 const apply=core.indexOf('if(actionExecutor)actionExecutor.apply(',binding);
 const witness=core.indexOf("if(labKeeperSingleShotPhase==='pending'){",apply);
 assert.ok(admission>=0&&step>admission&&binding>step&&apply>binding&&witness>apply);
 assert.equal(core.split('resolveLabKeeperSingleShotPhase(').length-1,1);
 assert.ok(core.includes("(labKeeperSingleShotPhase==='recorded'&&"));
 assert.ok(core.includes('shoeBridge.snapshot().started.includes(labRuntimeContext.keeperSingleShotActorId)'));
 assert.ok(core.includes("shot?.tick===tick&&shot.action==='shot'&&shot.playerId===labRuntimeContext.keeperSingleShotActorId&&"));
 assert.ok(core.includes('shot.appliedByRapier===true&&shot.actualPhysicsImpulseApplied===true)keeperSingleShotTick=tick;'));
 console.log('SE_04B55_KEEPER_SINGLE_SHOT_PHASE_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.56: legacy interruption predicate, not independent physics worlds.
test('SE-04B.56 B06b exercise interruption preserves original action suppression',async()=>{
 const {labB06bOriginalActionSuppressed}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 for(const side of [null,'home','away'])
  for(const pending of [null,{}])for(const half of [null,{}])for(const kickoff of [null,{}]){
   const original=side!==null&&(pending!==null||(half!==null&&kickoff===null));
   const actual=labB06bOriginalActionSuppressed(side,pending,half,kickoff);
   assert.equal(actual,original);comparisons++;
   for(const restarting of [false,true])for(const soleBrake of [false,true]){
    assert.equal(restarting||soleBrake||actual,restarting||soleBrake||original);comparisons++;
   }
   configurations++;
  }
 assert.equal(configurations,24);assert.equal(comparisons,120);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const step=core.indexOf('function step(playerFrame,restartPlacement=null)');
 const apply=core.indexOf('if(actionExecutor)actionExecutor.apply(',step);
 const suppression=core.indexOf('suppressOriginalAction:restarting||playerFrame.smallSidedMovementDecisions?.some(d=>d.soleBrakeTrial?.dispatched===true&&',apply);
 assert.match(core.slice(suppression,suppression+500),/canonicalBehaviorProfile!==CANONICAL_BEHAVIOR_PROFILE\|\|shoeBridge\.snapshot\(\)\.started\.includes\(d\.id\)\)\)===true\|\|labB06bOriginalActionSuppressed\(diagnosticB06bNativeShotSide,b06bGoalPending,b06bHalftimePlacement,b06bKickoff\)\|\|/);
 const keeper=core.indexOf("(labKeeperSingleShotPhase==='recorded'&&",suppression);
 const body=core.indexOf('suppressPhysicalBodyContact:',keeper);
 assert.ok(step>=0&&apply>step&&suppression>apply&&keeper>suppression&&body>keeper);
 assert.equal(core.split('labB06bOriginalActionSuppressed(').length-1,1);
 assert.ok(core.includes('shoeBridge.snapshot().started.includes(labRuntimeContext.keeperSingleShotActorId)'));
 console.log('SE_04B56_B06B_ACTION_SUPPRESSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.57: immutable exercise admission, not independent physics worlds.
test('SE-04B.57 curled-shot flight admission preserves force and native witness gates',async()=>{
 const {labCurledShotFlightEnabled}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 for(const profile of ['power','low','placed','chip','curled','tap-in',null,undefined])
  for(const cd of [0,0.4])for(const drag of ['fixed','speed-dependent'])
   for(const aero of ['none','literature-2011'])for(const magnus of [false,true]){
    const enabled=labCurledShotFlightEnabled(profile);
    assert.equal(enabled,profile==='curled');comparisons++;
    assert.equal(cd>0||drag==='speed-dependent'||aero!=='none'||magnus||enabled,
     cd>0||drag==='speed-dependent'||aero!=='none'||magnus||profile==='curled');comparisons++;
    configurations++;
   }
 assert.equal(configurations,128);assert.equal(comparisons,256);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const binding=core.indexOf('const labCurledShotFlight=labCurledShotFlightEnabled(diagnosticIsolatedShotProfile);');
 const step=core.indexOf('function step(playerFrame,restartPlacement=null)');
 const force=core.indexOf("diagnosticAerodynamicProfile!=='none' || magnusSpin || labCurledShotFlight){",step);
 const reset=core.indexOf('body.resetForces(false);',force);
 const lift=core.indexOf('if((magnusSpin || curledShotFlight) && diagnosticMagnusLiftEnabled){',reset);
 const apply=core.indexOf('if(actionExecutor)actionExecutor.apply(',lift);
 const witness=core.indexOf('if(labCurledShotFlight){',apply);
 assert.ok(binding>=0&&step>binding&&force>step&&reset>force&&lift>reset&&apply>lift&&witness>apply);
 assert.equal(core.split('labCurledShotFlightEnabled(').length-1,1);
 assert.ok(core.includes('if(shoeBridge.snapshot().started.length)curledShotFlight=false;'));
 assert.ok(core.includes("if(shot?.labShotCalibration?.profile==='curled'&&shot.labShotSpin?.nativeContactOnly)curledShotFlight=true;"));
 console.log('SE_04B57_CURLED_SHOT_FLIGHT_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.58: compare the original coupled admission independently of native world construction.
test('SE-04B.58 B06b private native shot admission preserves exact original guard',async()=>{
 const {labB06bNativeShotAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 for(const nativeShotSide of [null,'home','away','invalid',undefined])
  for(const halftimeTick of [null,119,120,162000,162001,undefined])
   for(const shotAttacker of [null,'home','away','invalid',undefined])
    for(const goalRestart of [false,true])for(const openingKickoff of [false,true])
     for(const actions of [false,true])for(const carry of [false,true])
      for(const blockedLane of [false,true])for(const wideCross of [false,true]){
       const original=nativeShotSide!==null&&(
        !['home','away'].includes(nativeShotSide)||halftimeTick===null||halftimeTick===162000||
        !goalRestart||openingKickoff||!actions||carry||shotAttacker!==nativeShotSide||blockedLane||wideCross);
       const actual=labB06bNativeShotAdmissionInvalid({nativeShotSide,halftimeTick,goalRestart,
        openingKickoff,actions,carry,shotAttacker,blockedLane,wideCross});
       assert.equal(actual,original);comparisons++;configurations++;
      }
 assert.equal(configurations,9600);assert.equal(comparisons,9600);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const opening=core.indexOf("throw new TypeError('B06b opening requires original private regulation opt-in');");
 const restart=core.indexOf("throw new TypeError('B06b goal restart needs isolated non-opening regulation source');");
 const admission=core.indexOf('if(labB06bNativeShotAdmissionInvalid({');
 const shotError=core.indexOf("throw new TypeError('B06b native shot must use isolated original mini-match Rapier action source');");
 const halftime=core.indexOf('if(diagnosticB06bHalftimeTick!==null&&(',shotError);
 const scenario=core.indexOf('let scenario;',halftime);
 assert.ok(opening>=0&&restart>opening&&admission>restart&&shotError>admission&&halftime>shotError&&scenario>halftime);
 assert.equal(core.split('labB06bNativeShotAdmissionInvalid(').length-1,1);
 assert.ok(core.includes('nativeShotSide:diagnosticB06bNativeShotSide,halftimeTick:diagnosticB06bHalftimeTick,'));
 assert.ok(core.includes('wideCross:diagnosticResearchShotWideCross}))'));
 console.log('SE_04B58_B06B_NATIVE_SHOT_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.59: compare original opening and goal-restart guards without constructing worlds.
test('SE-04B.59 B06b opening and goal restart admission preserve original ordered guards',async()=>{
 const {labB06bOpeningAdmissionInvalid,labB06bGoalRestartAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const flags=[false,true,null,undefined,0,1,'true'];
 for(const openingKickoff of flags)for(const goalRestart of flags)
  for(const halftimeTick of [null,undefined,0,119,120,162000,162001]){
   const originalOpening=typeof openingKickoff!=='boolean'||(openingKickoff&&halftimeTick===null);
   const originalRestart=typeof goalRestart!=='boolean'||(goalRestart&&(halftimeTick===null||openingKickoff));
   assert.equal(labB06bOpeningAdmissionInvalid(openingKickoff,halftimeTick),originalOpening);comparisons++;
   assert.equal(labB06bGoalRestartAdmissionInvalid(goalRestart,halftimeTick,openingKickoff),originalRestart);comparisons++;
   configurations++;
  }
 assert.equal(configurations,343);assert.equal(comparisons,686);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const opening=core.indexOf('if(labB06bOpeningAdmissionInvalid(diagnosticB06bOpeningKickoffEnabled,diagnosticB06bHalftimeTick))');
 const openingError=core.indexOf("throw new TypeError('B06b opening requires original private regulation opt-in');");
 const restart=core.indexOf('if(labB06bGoalRestartAdmissionInvalid(diagnosticB06bGoalRestartEnabled,diagnosticB06bHalftimeTick,diagnosticB06bOpeningKickoffEnabled))');
 const restartError=core.indexOf("throw new TypeError('B06b goal restart needs isolated non-opening regulation source');");
 const shot=core.indexOf('if(labB06bNativeShotAdmissionInvalid({');
 assert.ok(opening>=0&&openingError>opening&&restart>openingError&&restartError>restart&&shot>restartError);
 assert.equal(core.split('labB06bOpeningAdmissionInvalid(').length-1,1);
 assert.equal(core.split('labB06bGoalRestartAdmissionInvalid(').length-1,1);
 console.log('SE_04B59_B06B_RESTART_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.60: original B06b private halftime admission, no world construction.
test('SE-04B.60 B06b private halftime admission preserves original ordered guard',async()=>{
 const {labB06bHalftimeAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const ticks=[null,undefined,0,119,120,121,161999,162000,162001,120.5,NaN,'120'];
 const sides=[null,'home','away',undefined];
 for(const halftimeTick of ticks)for(let mask=0;mask<128;mask++){
  const [feet,actions,carry,basicRestart,bodies,shared,controlReceiver]=Array.from({length:7},(_,i)=>Boolean(mask&(1<<i)));
  for(const nativeShotSide of sides)for(const shotAttacker of sides)
   for(const defensiveSide of [null,'home'])for(const keeperSide of [null,'away']){
    const original=halftimeTick!==null&&(
    !Number.isSafeInteger(halftimeTick)||
    halftimeTick<120||
    halftimeTick>162000||
    !feet||
    (actions&&
     nativeShotSide===null)||
    carry||
    basicRestart||
    bodies||
    shared||
    (shotAttacker!==null&&
     shotAttacker!==nativeShotSide)||
    controlReceiver||
    defensiveSide!==null||
    keeperSide!==null);
    assert.equal(halftimeTick!==null&&(labB06bHalftimeAdmissionInvalid({halftimeTick,feet,actions,nativeShotSide,carry,basicRestart,bodies,shared,shotAttacker,controlReceiver,defensiveSide,keeperSide})),original);
    configurations++;comparisons++;
   }
 }
 assert.equal(configurations,98304);assert.equal(comparisons,98304);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const shot=core.indexOf('if(labB06bNativeShotAdmissionInvalid({');
 const shotError=core.indexOf("throw new TypeError('B06b native shot must use isolated original mini-match Rapier action source');");
 const halftime=core.indexOf('if(diagnosticB06bHalftimeTick!==null&&(labB06bHalftimeAdmissionInvalid({halftimeTick:diagnosticB06bHalftimeTick,feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled,nativeShotSide:diagnosticB06bNativeShotSide,carry:diagnosticAutonomousCarryEnabled,basicRestart:diagnosticBasicRestartEnabled,bodies:diagnosticPlayerBodyCollidersEnabled,shared:diagnosticSharedContactEventsEnabled,shotAttacker:diagnosticResearchShotAttacker,controlReceiver:diagnosticResearchControlReceiver,defensiveSide:diagnosticResearchDefensiveSide,keeperSide:diagnosticResearchGoalkeeperSaveSide})))');
 const halftimeError=core.indexOf("throw new TypeError('B06b isolated source-only native 60Hz halftime required');");
 const scenario=core.indexOf('let scenario;',halftimeError);
 assert.ok(shot>=0&&shotError>shot&&halftime>shotError&&halftimeError>halftime&&scenario>halftimeError);
 assert.equal(core.split('labB06bHalftimeAdmissionInvalid(').length-1,1);
 console.log('SE_04B60_B06B_HALFTIME_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.61: compare B05b private restart-source option admission without worlds.
test('SE-04B.61 B05b private restart source admission preserves exact original guard',async()=>{
 const {labB05bRestartSourceAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 for(const source of [null,undefined,'throw-in','corner','goal-kick','free-kick',false])
  for(const attackSide of [null,undefined,'home','away','neutral',false,0])
   for(const enabled of [true,false,null,undefined,0,1,'true']){
    const original=(source===null)!==
     (attackSide===null)||
     (source!==null&&(
      !enabled||
      !['throw-in','corner','goal-kick'].includes(source)||
      !['home','away'].includes(attackSide)));
    assert.equal(labB05bRestartSourceAdmissionInvalid(source,attackSide,enabled),original);
    configurations++;comparisons++;
   }
 assert.equal(configurations,343);assert.equal(comparisons,343);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const basicError=core.indexOf("throw new TypeError('B05 restart may only use isolated source-bound DEV ball/feet without kick authority');");
 const guard=core.indexOf('if(labB05bRestartSourceAdmissionInvalid(diagnosticBasicRestartSource,diagnosticBasicRestartAttackSide,diagnosticBasicRestartEnabled))');
 const error=core.indexOf("throw new TypeError('B05b authentic source must be tied to bounded DEV restart');");
 const opening=core.indexOf('if(labB06bOpeningAdmissionInvalid(');
 assert.ok(basicError>=0&&guard>basicError&&error>guard&&opening>error);
 assert.equal(core.split('labB05bRestartSourceAdmissionInvalid(').length-1,1);
 console.log('SE_04B61_B05B_RESTART_SOURCE_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.62: compare B05 private restart option admission without worlds.
test('SE-04B.62 B05 private restart admission preserves exact original guard',async()=>{
 const {labB05RestartAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const sides=[null,'home','away',undefined];
 for(const enabled of [false,true,null,undefined,0,1,'true'])for(let mask=0;mask<32;mask++){
  const [feet,actions,bodies,shared,controlReceiver]=Array.from({length:5},(_,i)=>Boolean(mask&(1<<i)));
  for(const shotAttacker of sides)for(const carrySide of sides)
   for(const defensiveSide of sides)for(const keeperSide of sides){
    const original=typeof enabled!=='boolean'||
     (enabled&&(
       !feet||
       actions||
       bodies||
       shared||
       shotAttacker!==null||
       controlReceiver||
       carrySide!==null||
       defensiveSide!==null||
       keeperSide!==null));
    assert.equal(labB05RestartAdmissionInvalid({enabled,feet,actions,bodies,shared,shotAttacker,controlReceiver,carrySide,defensiveSide,keeperSide}),original);
    configurations++;comparisons++;
   }
 }
 assert.equal(configurations,57344);assert.equal(comparisons,57344);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const physicalError=core.indexOf("throw new TypeError('Physical actions require explicit genuine shoe-source opt-in');");
 const guard=core.indexOf('if(labB05RestartAdmissionInvalid({enabled:diagnosticBasicRestartEnabled,feet:diagnosticPlayerFootContactsEnabled,actions:diagnosticAutonomousFixtureActionEnabled,bodies:diagnosticPlayerBodyCollidersEnabled,shared:diagnosticSharedContactEventsEnabled,shotAttacker:diagnosticResearchShotAttacker,controlReceiver:diagnosticResearchControlReceiver,carrySide:diagnosticResearchCarrySide,defensiveSide:diagnosticResearchDefensiveSide,keeperSide:diagnosticResearchGoalkeeperSaveSide}))');
 const error=core.indexOf("throw new TypeError('B05 restart may only use isolated source-bound DEV ball/feet without kick authority');");
 const source=core.indexOf('if(labB05bRestartSourceAdmissionInvalid(');
 assert.ok(physicalError>=0&&guard>physicalError&&error>guard&&source>error);
 assert.equal(core.split('labB05RestartAdmissionInvalid(').length-1,1);
 console.log('SE_04B62_B05_RESTART_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.63: compare private physical-action option admission without worlds.
test('SE-04B.63 private physical action admission preserves exact original guard',async()=>{
 const {labPhysicalActionAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const values=[false,true,null,undefined,0,1,'true'];
 for(const actions of values)for(const carry of values)for(const feet of values){
    const original=typeof actions!=='boolean'||
     typeof carry!=='boolean'||
     (actions&&!feet)||
     (carry&&!actions);
    assert.equal(labPhysicalActionAdmissionInvalid(actions,carry,feet),original);
    configurations++;comparisons++;
 }
 assert.equal(configurations,343);assert.equal(comparisons,343);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const fixtureError=core.indexOf("throw new TypeError('Small-sided exercise exclusively requires original Rapier feet and uniform AI');");
 const guard=core.indexOf('if(labPhysicalActionAdmissionInvalid(diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticPlayerFootContactsEnabled))');
 const error=core.indexOf("throw new TypeError('Physical actions require explicit genuine shoe-source opt-in');");
 const restart=core.indexOf('if(labB05RestartAdmissionInvalid(');
 assert.ok(fixtureError>=0&&guard>fixtureError&&error>guard&&restart>error);
 assert.equal(core.split('labPhysicalActionAdmissionInvalid(').length-1,1);
 console.log('SE_04B63_PHYSICAL_ACTION_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.64: compare private M8 body-encounter admission without worlds.
test('SE-04B.64 private M8 body encounter admission preserves exact original guard',async()=>{
 const {labM8BodyEncounterAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const values=[false,true,null,undefined,0,1,'true'];
 for(const encounter of values)for(const bodies of values)for(const feet of values)for(const shared of values)for(const actions of values){
    const original=typeof encounter!=='boolean'||
     (encounter&&
      (!bodies||
       (feet&&
        !shared)||
       actions));
    assert.equal(labM8BodyEncounterAdmissionInvalid(encounter,bodies,feet,shared,actions),original);
    configurations++;comparisons++;
 }
 assert.equal(configurations,16807);assert.equal(comparisons,16807);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const normalize=core.indexOf('}else scenario=normalizeScenario(input);');
 const guard=core.indexOf('if(labM8BodyEncounterAdmissionInvalid(diagnosticResearchBodyEncounter,diagnosticPlayerBodyCollidersEnabled,diagnosticPlayerFootContactsEnabled,diagnosticSharedContactEventsEnabled,diagnosticAutonomousFixtureActionEnabled))');
 const error=core.indexOf("throw new TypeError('M8 encounter needs body-only same-world opt-in');");
 const m13=core.indexOf('if(labM13UnstagedBodyFeedbackAdmissionInvalid(');
 assert.ok(normalize>=0&&guard>normalize&&error>guard&&m13>error);
 assert.equal(core.split('labM8BodyEncounterAdmissionInvalid(').length-1,1);
 console.log('SE_04B64_M8_BODY_ENCOUNTER_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.65: compare private M13 unstaged feedback admission without worlds.
test('SE-04B.65 private M13 unstaged body feedback admission preserves exact original guard',async()=>{
 const {labM13UnstagedBodyFeedbackAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const values=[false,true,null];
 const compare=(args)=>{
  const [feedback,bodies,feet,shared,encounter,actions,carry,shot,receiver,carrySide]=args;
  const original=typeof feedback!=='boolean'||
    (feedback&&(
     !bodies||
     !feet||
     !shared||
     encounter||
     actions||
     carry||
     shot!==null||
     receiver||
     carrySide!==null));
  assert.equal(labM13UnstagedBodyFeedbackAdmissionInvalid(...args),original);
  configurations++;comparisons++;
 };
 const visit=(args)=>{
  if(args.length===10){compare(args);return;}
  for(const value of values)visit([...args,value]);
 };
 visit([]);
 // Two distinct canonical contexts; vary each axis with values outside the cube.
 for(const base of [[true,true,true,true,false,false,false,null,false,null],[false,false,false,false,true,true,true,true,true,true]]){
  for(let i=0;i<base.length;i++)for(const value of [undefined,0,1,'true']){
   const args=[...base];args[i]=value;compare(args);
  }
 }
 assert.equal(configurations,59129);assert.equal(comparisons,59129);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const m8=core.indexOf("throw new TypeError('M8 encounter needs body-only same-world opt-in');");
 const guard=core.indexOf('if(labM13UnstagedBodyFeedbackAdmissionInvalid(diagnosticUnstagedBodyFeedbackEnabled,diagnosticPlayerBodyCollidersEnabled,diagnosticPlayerFootContactsEnabled,diagnosticSharedContactEventsEnabled,diagnosticResearchBodyEncounter,diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticResearchShotAttacker,diagnosticResearchControlReceiver,diagnosticResearchCarrySide))');
 const error=core.indexOf("throw new TypeError('M13 feedback requires unstaged shared Rapier without gameplay authority');");
 const shot=core.indexOf('if(labResearchShotAdmissionInvalid(',error);
 assert.ok(m8>=0&&guard>m8&&error>guard&&shot>error);
 assert.equal(core.split('labM13UnstagedBodyFeedbackAdmissionInvalid(').length-1,1);
 console.log('SE_04B65_M13_UNSTAGED_BODY_FEEDBACK_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.66: compare private research shot admission without worlds.
test('SE-04B.66 private research shot admission preserves exact original guard',async()=>{
 const {labResearchShotAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const values=[false,true,null,undefined,0,1,'true','home','away'];
 for(const shot of values)for(const feet of values)for(const actions of values)for(const carry of values){
  const original=shot!==null&&(
    !['home','away'].includes(shot)||
    !feet||
    !actions||
    carry);
  assert.equal(labResearchShotAdmissionInvalid(shot,feet,actions,carry),original);
  configurations++;comparisons++;
 }
 assert.equal(configurations,6561);assert.equal(comparisons,6561);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const m13=core.indexOf("throw new TypeError('M13 feedback requires unstaged shared Rapier without gameplay authority');");
 const guard=core.indexOf('if(labResearchShotAdmissionInvalid(diagnosticResearchShotAttacker,diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled))');
 const error=core.indexOf("throw new TypeError('Research shot needs genuine private source/action opt-in');");
 const blocked=core.indexOf('if(labResearchShotBlockedLaneAdmissionInvalid(',error);
 assert.ok(m13>=0&&guard>m13&&error>guard&&blocked>error);
 assert.equal(core.split('labResearchShotAdmissionInvalid(').length-1,1);
 console.log('SE_04B66_RESEARCH_SHOT_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.67: compare private research shot blocked-lane admission without worlds.
test('SE-04B.67 private research shot blocked-lane admission preserves exact original guard',async()=>{
 const {labResearchShotBlockedLaneAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const values=[false,true,null,undefined,0,1,'true','home','away'];
 for(const blocked of values)for(const shot of values){
  const original=typeof blocked!=='boolean'||
    (blocked&&shot===null);
  assert.equal(labResearchShotBlockedLaneAdmissionInvalid(blocked,shot),original);
  configurations++;comparisons++;
 }
 assert.equal(configurations,81);assert.equal(comparisons,81);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const shot=core.indexOf("throw new TypeError('Research shot needs genuine private source/action opt-in');");
 const guard=core.indexOf('if(labResearchShotBlockedLaneAdmissionInvalid(diagnosticResearchShotBlockedLane,diagnosticResearchShotAttacker))');
 const error=core.indexOf("throw new TypeError('Blocked lane requires genuine bounded research shot');");
 const wide=core.indexOf('if(labResearchShotWideCrossAdmissionInvalid(',error);
 assert.ok(shot>=0&&guard>shot&&error>guard&&wide>error);
 assert.equal(core.split('labResearchShotBlockedLaneAdmissionInvalid(').length-1,1);
 console.log('SE_04B67_RESEARCH_SHOT_BLOCKED_LANE_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.68: compare private research shot wide-cross admission without worlds.
test('SE-04B.68 private research shot wide-cross admission preserves exact original guard',async()=>{
 const {labResearchShotWideCrossAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const values=[false,true,null,undefined,0,1,'true','home','away'];
 for(const wide of values)for(const shot of values)for(const blocked of values)for(const feet of values)for(const actions of values){
  const original=typeof wide!=='boolean'||
    (wide&&(
     shot===null||
     blocked||
     !feet||
     !actions));
  assert.equal(labResearchShotWideCrossAdmissionInvalid(wide,shot,blocked,feet,actions),original);
  configurations++;comparisons++;
 }
 assert.equal(configurations,59049);assert.equal(comparisons,59049);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const blocked=core.indexOf("throw new TypeError('Blocked lane requires genuine bounded research shot');");
 const guard=core.indexOf('if(labResearchShotWideCrossAdmissionInvalid(diagnosticResearchShotWideCross,diagnosticResearchShotAttacker,diagnosticResearchShotBlockedLane,diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled))');
 const error=core.indexOf("throw new TypeError('Wide CROSS requires original exclusive Rapier shoe action');");
 const defensive=core.indexOf('if(labResearchDefensiveAdmissionInvalid(',error);
 assert.ok(blocked>=0&&guard>blocked&&error>guard&&defensive>error);
 assert.equal(core.split('labResearchShotWideCrossAdmissionInvalid(').length-1,1);
 console.log('SE_04B68_RESEARCH_SHOT_WIDE_CROSS_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.69: compare private B03 defensive admission without worlds.
test('SE-04B.69 private B03 defensive admission preserves exact original guard',async()=>{
 const {labResearchDefensiveAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const sides=[null,undefined,'home','away','other'];
 const kinds=[null,undefined,'tackle','interception','other'];
 const flags=[false,true,'truthy'];
 const sources=[null,undefined,'home'];
 for(const side of sides)for(const kind of kinds)for(const feet of flags)for(const actions of flags)for(const carry of flags)for(const shot of sources)for(const save of sources)for(const receiver of flags)for(const carrySide of sources){
  const original=side!==null&&(
    !['home','away'].includes(side)||
    !['tackle','interception'].includes(kind)||
    !feet||
    !actions||
    carry||
    shot!==null||
    save!==null||
    receiver||
    carrySide!==null);
  assert.equal(labResearchDefensiveAdmissionInvalid(side,kind,feet,actions,carry,shot,save,receiver,carrySide),original);
  configurations++;comparisons++;
 }
 assert.equal(configurations,54675);assert.equal(comparisons,54675);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const wide=core.indexOf("throw new TypeError('Wide CROSS requires original exclusive Rapier shoe action');");
 const guard=core.indexOf('if(labResearchDefensiveAdmissionInvalid(diagnosticResearchDefensiveSide,diagnosticResearchDefensiveKind,diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticResearchShotAttacker,diagnosticResearchGoalkeeperSaveSide,diagnosticResearchControlReceiver,diagnosticResearchCarrySide))');
 const error=core.indexOf("throw new TypeError('B03 defensive actions require exclusive original Rapier source');");
 const kind=core.indexOf('if(labResearchDefensiveKindAdmissionInvalid(',error);
 assert.ok(wide>=0&&guard>wide&&error>guard&&kind>error);
 assert.equal(core.split('labResearchDefensiveAdmissionInvalid(').length-1,1);
 console.log('SE_04B69_B03_DEFENSIVE_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.70: compare private B03 orphan kind admission without worlds.
test('SE-04B.70 private B03 orphan kind admission preserves exact original guard',async()=>{
 const {labResearchDefensiveKindAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const sides=[null,undefined,'home','away','other',false,0];
 const kinds=[null,undefined,'tackle','interception','other',false,0];
 for(const side of sides)for(const kind of kinds){
  const original=side===null&&kind!==null;
  assert.equal(labResearchDefensiveKindAdmissionInvalid(side,kind),original);
  configurations++;comparisons++;
 }
 assert.equal(configurations,49);assert.equal(comparisons,49);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const defensive=core.indexOf("throw new TypeError('B03 defensive actions require exclusive original Rapier source');");
 const guard=core.indexOf('if(labResearchDefensiveKindAdmissionInvalid(diagnosticResearchDefensiveSide,diagnosticResearchDefensiveKind))');
 const error=core.indexOf("throw new TypeError('B03 kind requires real defender research side');");
 const save=core.indexOf('if(labResearchGoalkeeperSaveAdmissionInvalid(',error);
 assert.ok(defensive>=0&&guard>defensive&&error>guard&&save>error);
 assert.equal(core.split('labResearchDefensiveKindAdmissionInvalid(').length-1,1);
 console.log('SE_04B70_B03_ORPHAN_KIND_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.71: compare private goalkeeper SAVE admission without worlds.
test('SE-04B.71 private goalkeeper SAVE admission preserves exact original guard',async()=>{
 const {labResearchGoalkeeperSaveAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const sides=[null,undefined,'home','away','other'];
 const flags=[false,true,'truthy'];
 const sources=[null,undefined,'home'];
 for(const side of sides)for(const feet of flags)for(const actions of flags)for(const carry of flags)for(const shot of sources)for(const receiver of flags)for(const carrySide of sources){
  const original=side!==null&&(
    !['home','away'].includes(side)||
    !feet||
    !actions||
    carry||
    shot!==null||
    receiver||
    carrySide!==null);
  assert.equal(labResearchGoalkeeperSaveAdmissionInvalid(side,feet,actions,carry,shot,receiver,carrySide),original);
  configurations++;comparisons++;
 }
 assert.equal(configurations,3645);assert.equal(comparisons,3645);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const orphan=core.indexOf("throw new TypeError('B03 kind requires real defender research side');");
 const guard=core.indexOf('if(labResearchGoalkeeperSaveAdmissionInvalid(diagnosticResearchGoalkeeperSaveSide,diagnosticPlayerFootContactsEnabled,diagnosticAutonomousFixtureActionEnabled,diagnosticAutonomousCarryEnabled,diagnosticResearchShotAttacker,diagnosticResearchControlReceiver,diagnosticResearchCarrySide))');
 const error=core.indexOf("throw new TypeError('Goalkeeper SAVE requires isolated original Rapier shoe action');");
 const control=core.indexOf('if(labResearchControlSideAdmissionInvalid(',error);
 assert.ok(orphan>=0&&guard>orphan&&error>guard&&control>error);
 assert.equal(core.split('labResearchGoalkeeperSaveAdmissionInvalid(').length-1,1);
 console.log('SE_04B71_GOALKEEPER_SAVE_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.72: compare private CONTROL side admission without worlds.
test('SE-04B.72 private CONTROL side admission preserves exact original guard',async()=>{
 const {labResearchControlSideAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const sides=[null,undefined,'home','away','other',false,0];
 const flags=[null,undefined,false,true,0,1,'truthy'];
 for(const side of sides)for(const receiver of flags)for(const opponentFirst of flags){
  const original=!['home','away'].includes(side)||
    (side==='away'&&
     (!receiver||
      opponentFirst));
  assert.equal(labResearchControlSideAdmissionInvalid(side,receiver,opponentFirst),original);
  configurations++;comparisons++;
 }
 assert.equal(configurations,343);assert.equal(comparisons,343);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const save=core.indexOf("throw new TypeError('Goalkeeper SAVE requires isolated original Rapier shoe action');");
 const guard=core.indexOf('if(labResearchControlSideAdmissionInvalid(diagnosticResearchControlSide,diagnosticResearchControlReceiver,diagnosticResearchControlOpponentFirst))');
 const error=core.indexOf("throw new TypeError('AWAY CONTROL requires the genuine receiver fixture');");
 const opponent=core.indexOf('if(labResearchControlOpponentAdmissionInvalid(',error);
 assert.ok(save>=0&&guard>save&&error>guard&&opponent>error);
 assert.equal(core.split('labResearchControlSideAdmissionInvalid(').length-1,1);
 console.log('SE_04B72_CONTROL_SIDE_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// SE-04B.73: compare private bounded CONTROL opponent admission without worlds.
test('SE-04B.73 private bounded CONTROL opponent admission preserves exact original guard',async()=>{
 const {labResearchControlOpponentAdmissionInvalid}=await import('../src/small-sided-lab-scenarios.mjs');
 let configurations=0,comparisons=0;
 const flags=[null,undefined,false,true,0,1,'truthy'];
 for(const opponentFirst of flags)for(const receiver of flags){
  const original=typeof opponentFirst!=='boolean'||
    (opponentFirst&&
     !receiver);
  assert.equal(labResearchControlOpponentAdmissionInvalid(opponentFirst,receiver),original);
  configurations++;comparisons++;
 }
 assert.equal(configurations,49);assert.equal(comparisons,49);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 const side=core.indexOf("throw new TypeError('AWAY CONTROL requires the genuine receiver fixture');");
 const guard=core.indexOf('if(labResearchControlOpponentAdmissionInvalid(diagnosticResearchControlOpponentFirst,diagnosticResearchControlReceiver))');
 const error=core.indexOf("throw new TypeError('Bounded CONTROL opponent requires genuine receiver scene');");
 const m27=core.indexOf("if(typeof diagnosticResearchReceivingDecisionEnabled!=='boolean'||",error);
 assert.ok(side>=0&&guard>side&&error>guard&&m27>error);
 assert.equal(core.split('labResearchControlOpponentAdmissionInvalid(').length-1,1);
 console.log('SE_04B73_CONTROL_OPPONENT_ADMISSION_BOUNDARY '+JSON.stringify({configurations,comparisons,worldConstructions:0,independentWorldMatches:0,status:'PASS'}));
});


// UNI-01: modern ball physics is driven by native state, not the chosen LAB.
test('UNI-01 canonical physical profile uses the original bounded lift law and fixed surface',async()=>{
 const {CANONICAL_PHYSICS_PROFILE,canonicalNativeBallLift,BALL_RADIUS,AIR_DENSITY_KG_M3,BALL_FRONTAL_AREA_M2}=await import('../src/core.mjs');
 const {magnusLift}=await import('../src/magnus.mjs');
 assert.ok(Object.isFrozen(CANONICAL_PHYSICS_PROFILE));
 const zero={x:0,y:0,z:0},v={x:11,y:2,z:5};
 let cases=0;
 for(const z of [BALL_RADIUS,BALL_RADIUS+0.02,BALL_RADIUS+0.021,1,3])
  for(const velocity of [zero,v,{x:-11,y:-2,z:5}])
   for(const spin of [zero,{x:0,y:0,z:20},{x:0,y:15,z:0},{x:11,y:2,z:5}]){
    const force=canonicalNativeBallLift({x:0,y:0,z},velocity,spin);
    const expected=z<=BALL_RADIUS+0.02?zero:magnusLift(velocity,spin,{
     radiusM:BALL_RADIUS,densityKgM3:AIR_DENSITY_KG_M3,areaM2:BALL_FRONTAL_AREA_M2
    }).force;
    assert.deepEqual(force,expected);cases++;
   }
 assert.equal(cases,60);
 assert.throws(()=>canonicalNativeBallLift({z:NaN},v,zero),TypeError);
 const R=await initializeRapier(rapier),scene={preset:'roll',seed:'uni01-ball',x:0,y:0,z:0,vx:4,vy:0,vz:0};
 assert.throws(()=>createEngine(R,scene,{canonicalPhysicalProfile:{...CANONICAL_PHYSICS_PROFILE}}),/Original canonical physical profile/);
 assert.throws(()=>createEngine(R,scene,{canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,diagnosticGrassRollDecelerationMps2:1}),/Canonical physics rejects/);
 const opts={canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,diagnosticInitialRollFraction:1};
 const a=createEngine(R,scene,opts),b=createEngine(R,scene,opts);
 try{
  for(let i=0;i<60;i++)assert.deepEqual(a.step().ball,b.step().ball);
 }finally{a.dispose();b.dispose();}
 const source=readFileSync(new URL('../src/canonical-scenario.mjs',import.meta.url),'utf8');
 assert.equal(source.split('canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE').length-1,3);
 const core=readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8');
 assert.match(core,/canonicalNativeBallLift\(body\.translation\(\),body\.linvel\(\),body\.angvel\(\)\)/);
 assert.ok(core.includes('canonicalPhysicalProfile,\n    diagnosticInitialRollFraction,'));
});


async function verifyNativeTopology(launch,marker){
 const R=await initializeRapier(rapier);
 const {nativeBallGroundContactProfile}=await import('../src/core.mjs');
 const {nativeShoeContactProfile}=await import('../src/rapier-foot-contact-bridge.mjs');
 let sessions=0,participants=0,feedbackTicks=0;
 for(const key of [...MODERN_LAB_SELECTIONS,'full-field-native'])for(const side of ['home','away']){
  const movement=key.startsWith('movement:'),fullField=key==='full-field-native';
  const descriptor=describeModernScenario(key,{side,variantIndex:movement?0:side==='home'?0:1});
  const session=launch(R,descriptor);
  try{
   const first=session.snapshot(),topology=session.canonicalPhysicalTopologySnapshot();
   assert.equal(topology.profile,CANONICAL_PHYSICS_PROFILE.version);
   assert.equal(topology.groundMode,'extended');
   assert.deepEqual(topology.ballMaterial,nativeBallGroundContactProfile(false));
   const active=movement?[]:fullField?first.activeIds:first.smallSidedParticipants;
   assert.deepEqual([...topology.shoeIds].sort(),[...active].sort());
   assert.equal(topology.shoeColliderCount,2*active.length);
   assert.deepEqual(topology.shoeMaterial,movement?null:nativeShoeContactProfile());
   assert.deepEqual(topology.bodies.map(b=>b.id).sort(),[...active].sort());
   for(const body of topology.bodies){
    const player=INITIAL_PLAYERS.find(p=>p.id===body.id);
    assert.ok(player&&body.torso&&body.lowerLeg);
    assert.deepEqual(body.aerialSurfaces,player.role==='goalkeeper'?[]:['head','chest','foot']);
    participants++;
   }
   for(let n=0;n<4;n++){
    if(fullField&&!['first-half','second-half'].includes(session.snapshot().phase))break;
    const intent=descriptor.intent.carryMovement===null?null:carryMovementLabIntent(descriptor.intent.carryMovement,side,n);
    const current=intent?session.step(intent):session.step();
    assert.equal(current.physicsTick??current.tick,n+1);
    if(!movement){
     const body=fullField?current.body:current.smallSidedNativeBodyGuard;
     assert.ok(body);
     assert.equal(body.tick,n+1);
     assert.deepEqual([...body.selectedColliderIds].sort(),[...active].sort());
     if(!fullField)assert.equal(current.smallSidedPhysicalFeedback.tick,n+1);
     const allowed=current.permittedAerialSurfaces??[];
     for(const sample of body.aerial??[])assert.ok(allowed.includes(sample.surface));
     feedbackTicks++;
    }
   }
   sessions++;
  }finally{session.dispose();}
 }
 assert.equal(sessions,102);
 assert.ok(participants>0&&feedbackTicks>0);
 console.log(marker+' '+JSON.stringify({sessions,participants,feedbackTicks,status:'PASS'}));
}
test('UNI-01 all modern physical participants share native topology and current feedback',{timeout:240000},()=>verifyNativeTopology(createUNI01ScenarioSession,'UNI_01_NATIVE_TOPOLOGY'));
test('UNI-02 all modern physical participants retain native topology and current feedback',{timeout:240000},()=>verifyNativeTopology(createCanonicalScenarioSession,'UNI_02_NATIVE_TOPOLOGY'));


// Identical original ball samples, independently constructed real worlds.
// Different rosters are not presumed to have equal football decisions.
// Require that no player/surface has contacted the ball before comparing
// every free-flight and free-roll sample and actual angular velocity.
test('UNI-01 native free ball law is invariant across active rosters at matched physical state',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier);
 const contexts=[['shot-solo',false],['pass-pair',false],['duel-2v2',true],['duel-3v3',true],['full-field-native',true]];
 let independentWorlds=0,comparisons=0;
 for(const side of ['home','away']){
  const fixtures=contexts.map(([id,collective])=>({id,collective,fixture:smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex:0})}));
  const actors=fixtures.flatMap(({fixture})=>fixture.staged.filter(p=>fixture.activeIds.includes(p.id)));
  const points=[];
  for(const x of [-36,-24,-12,0,12,24,36])for(const y of [-29,-22,-14,0,14,22,29])
   points.push({x,y,gap:Math.min(...actors.map(p=>Math.hypot(p.x-x,p.y-y)))});
  points.sort((a,b)=>b.gap-a.gap);
  const remote=points[0];
  assert.ok(remote.gap>4,'Matched ground sample needs verified initially clear space in all worlds');
  for(const mode of ['airborne','rolling']){
   const scene=mode==='airborne'?{preset:'launch',seed:'uni01-free-flight',x:0,y:0,z:10,vx:2,vy:1,vz:0}:
    {preset:'roll',seed:'uni01-free-roll',x:remote.x,y:remote.y,z:0,vx:2,vy:0,vz:0};
   const physical={canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,diagnosticInitialRollFraction:mode==='rolling'?1:0};
   const reference=createEngine(R,scene,physical),worlds=[];
   try{
    independentWorlds++;
    for(const {id,collective} of fixtures){
     const runtime=createCanonicalRuntime(R,scene,{
      ...physical,diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,
      diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
      diagnosticLatestLabDynamics:true,diagnosticCollectiveActions:collective,
      diagnosticSmallSidedBodyGuardEnabled:collective,diagnosticSmallSidedBodyFeedbackEnabled:collective,
      ...(id==='full-field-native'?{diagnosticNativeHalfTicks:120}:{})
     },engine=>({researchSmallSidedSituation:id,researchSmallSidedSide:side,
      researchSmallSidedBodyFeedback:true,researchNativeFundamentals:engine.nativeFundamentalsSnapshot(),
      ...(collective?{researchCollectiveApproaches:true}:{})}));
     worlds.push({id,runtime});independentWorlds++;
    }
    for(let i=0;i<20;i++){
     const expected=reference.step();
     for(const {id,runtime} of worlds){
      const {engine}=runtime;
      const sample=runtime.step(engine.snapshot(),{context:{collectiveControl:engine.collectiveControlSnapshot?.()??null}}).physics;
      const foot=engine.footContactSnapshot(),body=engine.smallSidedBodyGuardSnapshot();
      assert.equal(sample.tick,expected.tick,id+' native clock');
      assert.deepEqual(foot.active,[],id+' independent free-ball sample shoe contact');
      assert.deepEqual(body.lowerLegBallContacts,[],id+' independent free-ball sample leg contact');
      assert.deepEqual(body.headBallContacts??[],[],id+' independent free-ball sample head contact');
      assert.deepEqual(body.aerialControlContacts??[],[],id+' independent free-ball sample aerial control contact');
      assert.ok((engine.nativeKeeperSnapshots?.()??[]).every(k=>!k.contact&&!k.catchState?.active),id+' independent free-ball sample glove contact');
      assert.equal(engine.uniformAutonomousActionSnapshot(),null,id+' no deliberate action');
      assert.deepEqual(sample.ball,expected.ball,id+' matched free-ball state '+mode+' '+side+' '+i);
      assert.deepEqual(engine.angularVelocity(),reference.angularVelocity(),id+' matched real angular velocity '+mode+' '+side+' '+i);
      comparisons++;
     }
    }
   }finally{for(const {runtime} of worlds)runtime.dispose();reference.dispose();}
  }
 }
 assert.equal(independentWorlds,24);
 assert.equal(comparisons,400);
 console.log('UNI_01_NATIVE_FREE_BALL '+JSON.stringify({independentWorlds,comparisons,status:'PASS'}));
});

// UNI-02 diagnostic: the 3v3 AWAY sample delta must be explained by
// actual actor/tick eligibility, not by normalizing the historical count.
// The main locomotion test still independently checks every admitted sample.
async function auditUNI02ReducedLocomotion(){
 const R=await initializeRapier(rapier),side='away',variantIndex=1;
 const descriptor=describeModernScenario('action:duel-3v3',{side,variantIndex});
 let baseline,modern;
 const frames=s=>s.observedMovementPlayers??s.players;
 const touched=(s,id)=>{
  const body=s.smallSidedNativeBodyGuard??s.body;
  return !!body&&(body.lowerLegBallContacts?.includes(id)||body.nativeOpposingTorsoPairs?.some(pair=>pair.split('|').includes(id)));
 };
 const row=(prior,current,p)=>{
  const decision=(current.smallSidedMovementDecisions??current.decisions??[]).find(q=>q.id===p.id);
  const old=frames(prior).find(q=>q.id===p.id);
  const running=decision?.runningIntensity&&!decision.goalMouthBodyLimitM?{intensity:decision.runningIntensity,target:decision.target}:null;
  const blocked=p.blockedBy??null,priorTouch=touched(prior,p.id),currentTouch=touched(current,p.id);
  return {eligible:!!running&&blocked===null&&!priorTouch&&!currentTouch,
   running,kind:decision?.kind??null,goalMouthBodyLimitM:decision?.goalMouthBodyLimitM??null,
   blocked,priorTouch:!!priorTouch,currentTouch:!!currentTouch,
   prior:{x:old.x,y:old.y,vx:old.vx,vy:old.vy},current:{x:p.x,y:p.y,vx:p.vx,vy:p.vy}};
 };
 const context=s=>({ball:s.ball,action:s.action??null,starts:s.starts,
  control:s.collectiveControl??s.control??null});
 const counts={baseline:0,modern:0},differences=[],firstDifference={};
 try{
  baseline=createUNI01ScenarioSession(R,descriptor);
  modern=createCanonicalScenarioSession(R,descriptor);
  assert.notEqual(baseline.canonicalActionJournalSnapshot().sessionId,modern.canonicalActionJournalSnapshot().sessionId);
  let x=baseline.snapshot(),y=modern.snapshot();
  const active=new Set(x.smallSidedParticipants);
  assert.deepEqual([...active].sort(),[...y.smallSidedParticipants].sort());
  assert.equal(active.size,7);
  for(let n=0;n<60;n++){
   const a=baseline.step(),b=modern.step();
   assert.equal(a.physicsTick??a.tick,n+1);assert.equal(b.physicsTick??b.tick,n+1);
   const fields={ball:[a.ball,b.ball],action:[a.action,b.action],starts:[a.starts,b.starts],
    control:[a.collectiveControl??null,b.collectiveControl??null]};
   for(const [key,[old,next]] of Object.entries(fields))
    if(!Object.hasOwn(firstDifference,key)&&!isDeepStrictEqual(old,next))
     firstDifference[key]={tick:n+1,baseline:old,modern:next};
   for(const id of active){
    const p=frames(a).find(q=>q.id===id),q=frames(b).find(q=>q.id===id);
    assert.ok(p&&q);
    const old=row(x,a,p),next=row(y,b,q);
    if(old.eligible)counts.baseline++;
    if(next.eligible)counts.modern++;
    if(!Object.hasOwn(firstDifference,'movement')&&!isDeepStrictEqual(old,next))
     firstDifference.movement={tick:n+1,id,baseline:old,modern:next};
    if(old.eligible!==next.eligible)differences.push({tick:n+1,id,baseline:old,modern:next,
     prior:{baseline:context(x),modern:context(y)},current:{baseline:context(a),modern:context(b)}});
   }
   x=a;y=b;
  }
  const added=differences.filter(d=>d.modern.eligible).length,removed=differences.filter(d=>d.baseline.eligible).length;
  assert.equal(counts.modern-counts.baseline,added-removed);
  // Preserve the observed and owner-approved trace, not just its net count.
  assert.deepEqual(counts,{baseline:261,modern:272});
  assert.equal(added,11);assert.equal(removed,0);
  assert.deepEqual(differences.map(d=>[d.tick,d.id,d.baseline.kind,d.modern.kind,d.modern.running?.intensity]),
   Array.from({length:11},(_,i)=>[50+i,'home-2','approach-ball','press-ball','slow']));
  console.log('UNI02_TRACE_AUDIT_LOCOMOTION '+JSON.stringify({side,variantIndex,counts,added,removed,differences,firstDifference,
   independentWorldMatches:0}));
 }finally{baseline?.dispose();modern?.dispose();}
}
test('UNI-02 modern delivery route preserves native locomotion law',{timeout:240000},async()=>{
 await verifyLocomotion(createCanonicalScenarioSession,'UNI_02_NATIVE_LOCOMOTION');
 await auditUNI02ReducedLocomotion();
});


test('UNI-02 modern bounded keeper position uses the same native live geometry independently of staging variant',async()=>{
 const {resolveNativeCollectiveKeeperIntent}=await import('../src/native-team-movement.mjs');
 const {createSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 for(const side of ['home','away']){
  const sign=side==='home'?1:-1,opponent=side==='home'?'away':'home';
  const player={id:opponent+'-1',team:opponent,role:'goalkeeper',x:sign*45,y:0,vx:0,vy:0};
  const attacker={id:side+'-10',team:side,role:'forward',x:sign*39.6,y:0};
  const ball={x:sign*40,y:0,z:.11},velocity={x:0,y:0,z:0};
  const activeIds=new Set([player.id,attacker.id]);
  const context={control:null,players:[player,attacker],activeIds,ball,ballPosition:ball,
   velocity,attackPolarity:1,baseline:()=>Object.freeze({x:sign*50,y:0})};
  const close=resolveNativeCollectiveKeeperIntent(player,context);
  assert.ok(close.target.x!==sign*50);
  for(const variantIndex of [0,1,29]){
   const binding=createSmallSidedMovementSession({researchSmallSidedSituation:'keeper-1v1',
    researchSmallSidedSide:side,researchSmallSidedVariantIndex:variantIndex},INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,CANONICAL_BEHAVIOR_PROFILE);
   // The same native geometry is selected by capabilities, never the exercise's observer flags.
   for(const collective of [false,true])for(const closeDown of [false,true]){
    assert.deepEqual(binding.keeperDestination(player,{...context,collective,closeDown,allowedFundamentals:['carry','save']}),close);
    assert.deepEqual(binding.keeperDestination(player,{...context,collective,closeDown,allowedFundamentals:['shot','save','block']}),
     resolveNativeCollectiveKeeperIntent(player,{...context,closeDownAllowed:false}));
   }
   assert.equal(binding.keeperDestination(attacker,{...context,closeDown:true}),null);
  }
  assert.deepEqual(resolveNativeCollectiveKeeperIntent(player,{...context,control:{keeperHold:{keeperId:player.id}}}),
   {kind:'hold-current'});
  assert.throws(()=>resolveNativeCollectiveKeeperIntent(player,{...context,closeDownAllowed:1}),TypeError);
 }
});


test('UNI-02 common explicit delivery movement request is independent of fixture labels',async()=>{
 const {createNativeDeliveryRequestProvider}=await import('../src/native-delivery-movement.mjs');
 for(const side of ['home','away']){
  const actorId=side+'-10',defenderId=(side==='home'?'away':'home')+'-2';
  const startTarget=Object.freeze({x:1,y:2}),liveTarget=Object.freeze({x:3,y:4});
  const provider=createNativeDeliveryRequestProvider({mode:'uncontested',actorId,startTarget,liveGroundReception:true});
  assert.equal(provider({id:actorId}).target,startTarget);
  assert.equal(provider({id:side+'-9'},{liveDelivery:{kind:'ground-receive-approach',plan:{target:liveTarget}}}).target,liveTarget);
  const contested=createNativeDeliveryRequestProvider({mode:'contested-shot',actorId,defenderId,startTarget});
  assert.equal(contested({id:defenderId},{blockPhase:'flight',defensiveKind:'block',blockTarget:liveTarget}).target,liveTarget);
  assert.equal(contested({id:side+'-1'},{blockPhase:'ready'}),null);
  assert.throws(()=>createNativeDeliveryRequestProvider({mode:'unknown',actorId,startTarget}),TypeError);
 }
});


test('UNI-02 explicit ball pursuit and bounded movement duties have no fixture or variant dependency',async()=>{
 const {planNativeBallPursuit,createNativeMovementDutyProvider}=await import('../src/native-team-movement.mjs');
 for(const side of ['home','away']){
  const sign=side==='home'?1:-1,actorId=side+'-10',rival=(side==='home'?'away':'home')+'-2';
  const player={id:actorId,team:side,x:sign*30,y:0},ball={x:sign*31,y:1},velocity={x:sign*2,y:1};
  assert.deepEqual(planNativeBallPursuit({player,ball}),{x:sign*32.35,y:1});
  assert.equal(planNativeBallPursuit({player,ball,velocity,rebound:true}).x*sign>31,true);
  const scope=createNativeMovementDutyProvider({activeIds:[actorId,rival],duelActorId:actorId});
  assert.deepEqual(scope(player,{collective:false,duelActors:null,ball:{x:sign*34,y:0}}),
   {recoveringDribbleBall:true,isolatedCarry:false,isolatedDuel:true,interceptionChase:false});
  assert.equal(scope(player,{collective:true,duelActors:null,ball}).isolatedDuel,false);
  assert.throws(()=>createNativeMovementDutyProvider({activeIds:[actorId],duelActorId:rival}),TypeError);
 }
});

test('UNI-02 directed pair movement consumes common actual ownership; recovery candidate is not possession',async()=>{
 const {resolveNativeDuelActors}=await import('../src/isolated-dribble-touches.mjs');
 for(const side of ['home','away']){
  const a={id:side+'-10',team:side,x:0,y:0},b={id:(side==='home'?'away':'home')+'-2',team:side==='home'?'away':'home',x:2,y:0};
  const players=[a,b],ids=players.map(p=>p.id),ball={x:.2,y:0};
  const loose={kind:'loose',playerId:null,officialPossession:false};
  const recovering=resolveNativeDuelActors(players,ids,loose,{candidateId:b.id},ball);
  assert.equal(recovering.carrierId,null);assert.equal(recovering.attacker.id,b.id);
  const controlled=resolveNativeDuelActors(players,ids,{kind:'controlled',playerId:a.id,officialPossession:false},{candidateId:b.id},ball);
  assert.equal(controlled.carrierId,a.id);assert.equal(controlled.attacker.id,a.id);
  assert.throws(()=>resolveNativeDuelActors(players,ids,{kind:'controlled',playerId:'inactive',officialPossession:false},null,ball),TypeError);
  assert.throws(()=>resolveNativeDuelActors(players,ids,{...loose,officialPossession:true},null,ball),TypeError);
 }
});


test('UNI-02 common defensive delivery request rejects stale or unmatched control provenance',async()=>{
 const {createNativeDefensiveDeliveryRequestProvider}=await import('../src/native-delivery-movement.mjs');
 for(const side of ['home','away']){
  const actorId=side+'-10',recipientId=side+'-9',defenderId=(side==='home'?'away':'home')+'-2';
  const players=[{id:actorId},{id:recipientId},{id:defenderId}],provider=createNativeDefensiveDeliveryRequestProvider({kind:'pass',actorId,recipientId,defenderId,modern:true});
  const input={players,interceptionState:{phase:'flight'},ballPosition:{x:0,y:0,z:.11},ballVelocity:{x:2,y:0,z:0},attackPolarity:1,allowedFundamentals:['interception'],observationTick:4};
  assert.equal(provider(input),null);
  const control={tick:4,kind:'loose',delivery:{tick:3,kind:'pass',playerId:actorId,recipientId}};
  assert.equal(provider({...input,control}).attacker,players[0]);
  assert.equal(provider({...input,control:{...control,tick:3}}),null);
  assert.equal(provider({...input,control:{...control,delivery:{...control.delivery,tick:5}}}),null);
  assert.equal(provider({...input,control:{...control,delivery:{...control.delivery,recipientId:'other'}}}),null);
  assert.equal(provider({...input,control:{...control,kind:'controlled'}}),null);
  assert.equal(provider({...input,control,interceptionState:{phase:'ready'}}),null);
 }
});

test('UNI-02 canonical runtime uses the original common control and rejects substituted receipts',async()=>{
 const R=await initializeRapier(rapier),fixture=smallSidedSetup('pass-pair','home',INITIAL_PLAYERS,{variantIndex:0});
 const runtime=createCanonicalRuntime(R,fixture.ball,{canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,
  canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE,diagnosticSmallSidedSituation:'pass-pair',diagnosticSmallSidedSide:'home',
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,diagnosticLatestLabDynamics:true},
  engine=>({researchSmallSidedSituation:'pass-pair',researchSmallSidedSide:'home',researchSmallSidedBodyFeedback:true,
   researchNativeFundamentals:engine.nativeFundamentalsSnapshot()}));
 try{
  const prior=runtime.engine.snapshot(),control=runtime.engine.nativeControlSnapshot();
  assert.throws(()=>runtime.step(prior,{context:{collectiveControl:{...control}}}),/substituted control receipt/);
  assert.equal(runtime.engine.snapshot().tick,0);
  const next=runtime.step(prior,{context:{collectiveControl:control},reconcileBody:true});
  assert.equal(next.physics.tick,1);assert.equal(runtime.engine.nativeControlSnapshot().tick,1);
 }finally{runtime.dispose();}
});
