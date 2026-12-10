import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine} from '../src/core.mjs';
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
function previousRuntime(R,side,variantIndex){
 const id='full-field-native',fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
 const engine=createEngine(R,fixture.ball,{
  diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:variantIndex,
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,
  diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticGroundLeadEnabled:false,
  diagnosticGroundControlMode:'legacy',diagnosticNativeHalfTicks:B06_HALF_TICKS,
  diagnosticNativeOpeningRequired:false,diagnosticPeriodAuthority:null
 });
 try{
  const mover=createPlayerMovement({researchSmallSidedSituation:id,researchSmallSidedSide:side,
   researchSmallSidedVariantIndex:variantIndex,researchSmallSidedBodyFeedback:true,researchCollectiveApproaches:true,
   researchNativeFundamentals:engine.nativeFundamentalsSnapshot()});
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
test('SE-03D all 60 full-field side/variant pairs match the independent original native runtime',async()=>{
 const R=await initializeRapier(rapier),failures=[];let passed=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<SMALL_SIDED_VARIANT_COUNT;variantIndex++){
  let previous,current;
  try{
   previous=previousRuntime(R,side,variantIndex);
   current=createCanonicalScenarioSession(R,describeModernScenario('full-field-native',{side,variantIndex}));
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
   passed++;console.log('SE_03D_FULL_FIELD_PAIR '+JSON.stringify({side,variantIndex,ticks:4,status:'PASS'}));
  }catch(error){const row={side,variantIndex,error:String(error.message).slice(0,1600)};failures.push(row);console.log('SE_03D_FULL_FIELD_PAIR '+JSON.stringify({...row,status:'FAIL'}));}
  finally{current?.dispose();previous?.engine.dispose();}
 }
 console.log('SE_03D_FULL_FIELD_TOTALS '+JSON.stringify({expected:60,passed,failed:failures.length}));
 assert.deepEqual(failures,[]);assert.equal(passed,60);
});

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
test('SE-04A native modern and full-field active separation and ordinary locomotion law',{timeout:240000},async()=>{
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
   session=createCanonicalScenarioSession(R,d);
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
   console.log('SE_04A_NATIVE_PAIR '+JSON.stringify({key,side,ticks,lawSamples,active:active.size,status:'PASS'}));
  }catch(error){
   const row={key,side,ticks,lawSamples,error:String(error.message).slice(0,1000)};failures.push(row);
   console.log('SE_04A_NATIVE_PAIR '+JSON.stringify({...row,status:'FAIL'}));
  }finally{session?.dispose();}
 }
 console.log('SE_04A_NATIVE_TOTALS '+JSON.stringify({expected:102,passed,failed:failures.length,counts,intensities:[...intensities].sort()}));
 assert.deepEqual(failures,[]);assert.equal(passed,102);
 for(const family of Object.keys(counts))assert.ok(counts[family]>0,'Actual ordinary locomotion witness required for '+family);
 assert.deepEqual([...intensities].sort(),['moderate','slow','sprint']);
});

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
