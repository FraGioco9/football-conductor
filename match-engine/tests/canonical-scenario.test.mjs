import {createUNI01ScenarioSession} from './fixtures/canonical-behavior-uni01.mjs';
import {createExclusiveModernSession,createCanonicalRuntime,isAdmittedModernSession,assertFreshModernAdmission} from '../src/canonical-runtime.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from '../src/native-fundamental-mask.mjs';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {createPlayerMovement,readCanonicalMovementFutureState,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS} from '../src/player-movement.mjs';
import {smallSidedSetup,resolveLabMovementPolicy,SMALL_SIDED_VARIANT_COUNT} from '../src/small-sided-lab-scenarios.mjs';
import {observeActiveMovementParticipants} from '../src/individual-kinematics.mjs';
import {observeNativeDeliveryMovement} from '../src/native-delivery-movement.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,CANONICAL_PHYSICS_PROFILE} from '../src/core.mjs';
import {createB73ScenarioSession} from './fixtures/canonical-physics-b73.mjs';
import {MODERN_LAB_GROUPS,MODERN_LAB_SELECTIONS,SCENARIO_DESCRIPTOR_VERSION,
 describeModernScenario,createCanonicalScenarioSession,createModernSessionFromSelection,constructAdmittedModernAdapter,isValidatedModernScenario} from '../src/canonical-scenario.mjs';
import {createControlledActionLab,createNativeFullFieldSession,resolveInlineActionLabOptions,carryMovementLabIntent} from '../src/action-labs.mjs';
import {createControlledMovementLab} from '../src/movement-labs.mjs';
import {uniformSoloCarryAttributes} from '../src/solo-carry-attribute-calibration.mjs';

test('SE-03A exact modern catalog and immutable validated inputs; no physics switches',()=>{
 assert.deepEqual(MODERN_LAB_GROUPS.map(([name,items])=>[name,items.length]),[
  ['Movement',6],['Carry phases',8],['Passing',8],['Shooting',14],
  ['Goalkeeping',3],['Dribbling & defending',7],['Collective situations',4]
 ]);
 assert.equal(MODERN_LAB_SELECTIONS.length,50);
 assert.equal(new Set(MODERN_LAB_SELECTIONS).size,50);
 assert.ok(Object.isFrozen(MODERN_LAB_GROUPS)&&Object.isFrozen(MODERN_LAB_GROUPS[0][1][0]));
 for(const key of [...MODERN_LAB_SELECTIONS,'full-field-native']){
  const d=describeModernScenario(key);
  assert.equal(d.schema,SCENARIO_DESCRIPTOR_VERSION,key);
  assert.ok(Object.isFrozen(d)&&Object.isFrozen(d.intent),key);
  assert.equal(d.side,'home');
  assert.equal(d.variantIndex,0);
  assert.ok(!Object.hasOwn(d,'selection')&&!Object.hasOwn(d,'archiveMode'));
 }
 const d=describeModernScenario('action:carry-solo:sprint',{side:'away',variantIndex:29,carryRating:90});
 assert.equal(d.intent.carryPhase,'sprint');
 assert.deepEqual(d.attributes,uniformSoloCarryAttributes(90));
 assert.ok(Object.isFrozen(d.attributes));
 assert.deepEqual(describeModernScenario('action:pass-pair:moving').intent,
  {carryPhase:null,carryMovement:null,shotProfile:null,firstTime:false,movingReceiver:true,defensiveProfile:'mixed'});
 assert.equal(describeModernScenario('action:shot-solo:curled:first-time').intent.firstTime,true);
 assert.equal(describeModernScenario('action:pass-pair:interception').intent.defensiveProfile,'interception');
 assert.equal(describeModernScenario('full-field-native').kind,'full-field');
 for(const key of ['action:control','action:carry-solo','action:shot-solo:power','action:pass-pair:fake','archive','full-field-native:legacy'])
  assert.throws(()=>describeModernScenario(key),RangeError,key);
 for(const key of ['groundLeadEnabled','groundControlMode','historicalCarryPhysics','bodyGuardEnabled','diagnosticGrassRollDecelerationMps2','title','archiveMode','modelVersion'])
  assert.throws(()=>describeModernScenario('action:pass-pair',{[key]:true}),TypeError,key);
 for(const input of [{side:'neutral'},{variantIndex:-1},{variantIndex:30},{variantIndex:1.5},{carryRating:90}])
  assert.throws(()=>describeModernScenario('action:pass-pair',input),RangeError);
 assert.throws(()=>describeModernScenario('movement:running-jog',{variantIndex:1}),RangeError);
 assert.throws(()=>createCanonicalScenarioSession(null,{...d}),TypeError);
});

test('SE-03A visible catalog and launch use the shared descriptor boundary, not the research route',()=>{
 const ui=readFileSync(new URL('../src/lab.mjs',import.meta.url),'utf8');
 assert.ok(ui.includes('MODERN_LAB_GROUPS'));
 assert.doesNotMatch(ui,/archive/i);
 assert.ok(ui.includes('const next=createCanonicalScenarioSession(rapier,'));
 assert.ok(ui.includes('describeModernScenario(activeScene.selection,'));
 const descriptor=readFileSync(new URL('../src/canonical-scenario.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(descriptor,/\.applyImpulse\(|\.setTranslation\(|\.setLinvel\(|\.step\(|createEngine\(/);
});

// The recorder deliberately allocates unique session IDs. Only replace
// that exact identity, including in its JSON-encoded composite keys and
// references. Preserve the full graph, ordering, counts and numeric data.
function normalizedJournal(journal){
 const id=journal.sessionId;
 assert.match(id,/^action-session-\d+$/);
 function normalize(value){
  if(value===id)return 'action-session-parity';
  if(typeof value==='string'&&value.startsWith('[')){
   let parts;
   try{parts=JSON.parse(value);}catch{return value;}
   if(Array.isArray(parts)){
    const next=parts.map(normalize);
    if(next.some((part,i)=>part!==parts[i]))return JSON.stringify(next);
   }
   return value;
  }
  if(Array.isArray(value))return value.map(normalize);
  if(value!==null&&typeof value==='object')return Object.fromEntries(
   Object.entries(value).map(([key,v])=>[key,normalize(v)]));
  return value;
 }
 return normalize(journal);
}
test('SE-03A journal parity normalization preserves evidence links and detects genuine differences',()=>{
 const make=(sessionId,tick)=>({
  sessionId,asOfTick:tick,records:[{sessionId,recordId:JSON.stringify([sessionId,'occurrence']),occurrenceTick:tick}],
  episodes:[{episodeId:JSON.stringify([sessionId,'episode']),actionId:JSON.stringify([sessionId,'occurrence']),
   occurrenceId:JSON.stringify([JSON.stringify([sessionId,'episode']),JSON.stringify([sessionId,'occurrence'])])}]
 });
 const a=make('action-session-1',3),b=make('action-session-2',3);
 assert.deepEqual(normalizedJournal(a),normalizedJournal(b));
 assert.notDeepEqual(normalizedJournal(a),normalizedJournal(make('action-session-2',4)));
 b.episodes[0].actionId=JSON.stringify(['action-session-2','wrong-occurrence']);
 assert.notDeepEqual(normalizedJournal(a),normalizedJournal(b));
 assert.equal(a.sessionId,'action-session-1');
});

// Independent baseline of the existing inline options, intentionally not
// generated from the new descriptor. This is construction migration parity,
// not cross-fixture physics equivalence.
function previousInline(R,key,side,variantIndex,carryRating,canonicalPhysicalProfile=null,canonicalBehaviorProfile=null){
 if(key==='full-field-native')return createNativeFullFieldSession(R,{side,variantIndex,canonicalPhysicalProfile,canonicalBehaviorProfile});
 const [kind,id,profile=null,mode=null]=key.split(':');
 if(kind==='movement')return createControlledMovementLab(R,id,{side,canonicalPhysicalProfile});
 const locked=id==='carry-solo'&&['control','moderate','sprint'].includes(profile)?profile:null;
 const exercise=id==='carry-solo'&&['brake','turn','turn-moderate','turn-sprint','change-pace'].includes(profile)?profile:null;
 const defense=id==='defender-1v1'&&profile==='block'?'block':
  id==='pass-pair'&&profile==='interception'?'interception':
  id==='dribble-1v1'?(profile??'mixed'):'mixed';
 return createControlledActionLab(R,id,{
  canonicalPhysicalProfile,canonicalBehaviorProfile,shotSide:side,variantIndex,shotProfile:id==='shot-solo'?(profile??'power'):'power',
  firstTimeShot:mode==='first-time',movingGroundReceiver:id==='pass-pair'&&profile==='moving',
  ...resolveInlineActionLabOptions(id,{duelTackleProfile:defense}),
  carryRunwayStart:id==='carry-solo',bodyRelativeCarryStance:exercise!==null,soloCarryLockedPhase:locked,
  soloCarryPlayerAttributes:locked?uniformSoloCarryAttributes(carryRating??50):null
 });
}
async function verifyScenarioPairs(launch,profile,marker,behavior=null){
 const R=await initializeRapier(rapier);
 let count=0;
 const failures=[];
 for(const key of [...MODERN_LAB_SELECTIONS,'full-field-native']){
  for(const side of ['home','away']){
   const variantIndex=key.startsWith('movement:')?0:side==='home'?0:1;
   const locked=/^action:carry-solo:(control|moderate|sprint)$/.test(key);
   const carryRating=locked?(side==='home'?50:90):null;
   const d=describeModernScenario(key,{side,variantIndex,carryRating});
   let old,current;
   try{
    old=previousInline(R,key,side,variantIndex,carryRating,profile,behavior);
    current=launch(R,d);
    assert.notEqual(current.canonicalActionJournalSnapshot().sessionId,old.canonicalActionJournalSnapshot().sessionId,'Independent worlds must retain distinct journal identities');
    for(let tick=0;tick<=3;tick++){
     assert.deepEqual(current.snapshot(),old.snapshot(),key+' '+side+' tick '+tick);
     assert.deepEqual(normalizedJournal(current.canonicalActionJournalSnapshot()),normalizedJournal(old.canonicalActionJournalSnapshot()),key+' '+side+' journal '+tick);
     if(tick<3){
      const intent=d.intent.carryMovement===null?null:carryMovementLabIntent(d.intent.carryMovement,side,tick);
      if(intent){current.step(intent);old.step(intent);}
      else{current.step();old.step();}
     }
    }
    count++;
    console.log(marker+'_PAIR '+JSON.stringify({key,side,variantIndex,ticks:4,status:'PASS'}));
   }catch(error){
    const failure={key,side,variantIndex,error:String(error.message).slice(0,2000)};
    failures.push(failure);
    console.log(marker+'_PAIR '+JSON.stringify({...failure,status:'FAIL'}));
   }finally{current?.dispose();old?.dispose();}
  }
 }
 console.log(marker+'_TOTALS '+JSON.stringify({expected:102,passed:count,failed:failures.length}));
 assert.deepEqual(failures,[]);
 assert.equal(count,102);
}
test('SE-03A B.73 all 50 entries and 11v11 preserve original native construction and short traces',()=>verifyScenarioPairs(createB73ScenarioSession,null,'SE_03A'));
test('UNI-01 all 50 modern entries and 11v11 preserve exact same-profile construction and short traces',()=>verifyScenarioPairs(createUNI01ScenarioSession,CANONICAL_PHYSICS_PROFILE,'UNI_01_ROUTE'));

// Actual independent native worlds, not a second invocation of a geometry
// helper. Compare matched state and permissions within each adapter pair.
// Different active rosters are not claimed to have identical live states.
async function verifyIntentPairs(launch,profile,marker,behavior=null){
 const R=await initializeRapier(rapier);
 const keys=['action:pass-pair:moving','action:header-pair','action:aerial-foot-control','action:overload-2v1','action:duel-2v2','action:duel-3v3','full-field-native'];
 let pairs=0,states=0,ground=0,aerial=0;
 for(const key of keys)for(const side of ['home','away']){
  const variantIndex=key==='full-field-native'?5:0;
  let a,b;
  try{
   a=previousInline(R,key,side,variantIndex,null,profile,behavior);
   b=launch(R,describeModernScenario(key,{side,variantIndex}));
   const counts={states:0,ground:0,aerial:0};
   assert.notEqual(a.canonicalActionJournalSnapshot().sessionId,b.canonicalActionJournalSnapshot().sessionId);
   for(let i=0;i<360;i++){
    const x=a.snapshot(),y=b.snapshot();
    assert.deepEqual(x.ball,y.ball);
    assert.deepEqual(x.observedMovementPlayers??x.players,y.observedMovementPlayers??y.players);
    assert.deepEqual(x.allowedFundamentals,y.allowedFundamentals);
    assert.deepEqual(x.permittedAerialSurfaces,y.permittedAerialSurfaces);
    const dx=x.smallSidedMovementDecisions??x.decisions??[],dy=y.smallSidedMovementDecisions??y.decisions??[];
    assert.deepEqual(dx,dy,key+' '+side+' live intent '+i);
    assert.deepEqual(x.action,y.action);
    assert.deepEqual(x.starts,y.starts);
    counts.states++;
    for(const d of dx){
     if(d.kind==='ground-receive-approach'){assert.ok(d.groundLeadApproach);counts.ground++;}
     if(d.kind==='aerial-approach')counts.aerial++;
    }
    if(key==='full-field-native'&&!['first-half','second-half'].includes(x.phase))break;
    const ax=a.step(),by=b.step();
    assert.equal(ax.physicsTick??ax.tick,by.physicsTick??by.tick);
    if((ax.physicsTick??ax.tick)===(x.physicsTick??x.tick))break;
   }
   assert.ok(counts.states>1);
   pairs++;states+=counts.states;ground+=counts.ground;aerial+=counts.aerial;
   console.log(marker+'_PAIR '+JSON.stringify({key,side,variantIndex,...counts,status:'PASS'}));
  }finally{a?.dispose();b?.dispose();}
 }
 console.log(marker+'_TOTALS '+JSON.stringify({pairs,states,ground,aerial,status:ground>0&&aerial>0?'PASS':'FAIL'}));
 assert.equal(pairs,14);assert.ok(ground>0,'actual native ground intent witness required');assert.ok(aerial>0,'actual native aerial intent witness required');
}
test('SE-04B.6 B.73 matched native adapter intent traces across isolated and collective contexts',{timeout:240000},()=>verifyIntentPairs(createB73ScenarioSession,null,'SE_04B_NATIVE_INTENT'));
test('UNI-01 matched modern native adapter intent traces across isolated and collective contexts',{timeout:240000},()=>verifyIntentPairs(createUNI01ScenarioSession,CANONICAL_PHYSICS_PROFILE,'UNI_01_NATIVE_INTENT'));

test('UNI-02 modern delivery route parity in all 50 LABs and 11v11',()=>verifyScenarioPairs(createCanonicalScenarioSession,CANONICAL_PHYSICS_PROFILE,'UNI_02_DELIVERY_ROUTE',CANONICAL_BEHAVIOR_PROFILE));
// UNI-02 diagnostic only: separate the actual full-field witness family
// from the aggregate LAB witness count. Compare independent native worlds
// at identical initial conditions, not forced deliveries or invented contacts.
// These observations are not additional historical equivalences.
async function auditUNI02FullFieldAerial(){
 const R=await initializeRapier(rapier),coverage=[];
 const physicalAction=a=>a?{tick:a.tick,action:a.action,actor:a.playerId,recipient:a.recipientId??null,
  impulse:a.impulseNs??null,applied:a.actualPhysicsImpulseApplied===true,
  rule:a.decisionContext?.rule??null,passTarget:a.passTarget??null,crossTarget:a.crossTarget??null}:null;
 const project=s=>({ball:s.ball,starts:s.starts,action:physicalAction(s.action),
  owner:{kind:s.control.kind,playerId:s.control.playerId,sourceTick:s.control.sourceTick},
  delivery:s.control.delivery,recovery:s.control.getUpUntil,reception:s.reception,
  players:s.players.map(({id,x,y,vx,vy,facingRad,blockedBy})=>({id,x,y,vx,vy,facingRad,blockedBy})),
  decisions:s.decisions.map(({id,kind,target,runningIntensity,groundLeadApproach})=>({id,kind,target,runningIntensity,groundLeadApproach})),
  bodyContacts:{lower:s.body.lowerLegBallContacts,head:s.body.headBallContacts,aerial:s.body.aerialControlContacts},
  phase:s.phase});
 const firstArrayDifference=(a,b,index)=>{
  if(!Array.isArray(a)||!Array.isArray(b))return {baseline:a,modern:b};
  const i=index??Array.from({length:Math.max(a.length,b.length)},(_,i)=>i).find(i=>!isDeepStrictEqual(a[i],b[i]));
  return {index:i,baseline:a[i]??null,modern:b[i]??null};
 };
 for(const side of ['home','away']){
  const descriptor=describeModernScenario('full-field-native',{side,variantIndex:26});
  let baseline,modern;
  const fixture=smallSidedSetup('full-field-native',side,INITIAL_PLAYERS,{variantIndex:26});
  const counts=Object.fromEntries(['baseline','modern'].map(name=>[name,{states:0,aerial:0,
   proposedAerial:0,selectedAerial:0,nonSelectedAerial:0,unmatchedReceipts:0,
   firstAerial:null,firstSelected:null,maxZ:null,actions:[]}])) ;
  const priorPlans={baseline:null,modern:null},firstDifference={};let previous=null;
  const observePlans=(session,prior,sharedControl)=>{
   const bp=prior.ball.position,policy=resolveLabMovementPolicy(fixture,{boundNativeFundamentals:prior.allowedFundamentals,collective:true});
   return observeNativeDeliveryMovement({perception:observeActiveMovementParticipants(prior.players,new Set(prior.activeIds)),
    collective:true,sharedControl,collectiveControl:prior.control,priorGroundLeadDelivery:session.groundLeadDeliverySnapshot(),tick:prior.tick,
    ball:{x:Math.max(-52.5,Math.min(52.5,bp.x)),y:Math.max(-34,Math.min(34,bp.y))},
    ballPosition:bp,realBallVelocity:prior.ball.velocity,...policy,attackPolarity:prior.attackPolarity,limits:PLAYER_KINEMATIC_LIMITS}).plans;
  };
  try{
   baseline=createUNI01ScenarioSession(R,descriptor);
   modern=createCanonicalScenarioSession(R,descriptor);
   assert.notEqual(baseline.canonicalActionJournalSnapshot().sessionId,modern.canonicalActionJournalSnapshot().sessionId);
   let liveBaseline=true,liveModern=true;
   for(let i=0;i<360&&(liveBaseline||liveModern);i++){
    const x=liveBaseline?baseline.snapshot():null,y=liveModern?modern.snapshot():null;
    for(const [name,s] of [['baseline',x],['modern',y]]){
     if(!s)continue;
     const c=counts[name],aerial=s.decisions.filter(d=>d.kind==='aerial-approach');
     c.states++;c.aerial+=aerial.length;
     // A receipt label is not sufficient: replay the planner on the real
     // previous frame and compare its target with the actual next decision.
     if(priorPlans[name]!==null){
      const plans=priorPlans[name],proposed=Object.entries(plans).filter(([,p])=>p.kind==='aerial-approach');
      c.proposedAerial+=proposed.length;
      for(const [id,p] of proposed){
       const observed=aerial.find(d=>d.id===id);
       if(observed&&observed.target.x===p.plan.target.x&&observed.target.y===p.plan.target.y){
        c.selectedAerial++;
        if(c.firstSelected===null)c.firstSelected={tick:s.tick,id,target:observed.target,proposal:p};
       }else c.nonSelectedAerial++;
      }
      c.unmatchedReceipts+=aerial.filter(d=>plans[d.id]?.kind!=='aerial-approach').length;
     }
     c.maxZ=c.maxZ===null?s.ball.position.z:Math.max(c.maxZ,s.ball.position.z);
     if(aerial.length&&c.firstAerial===null)c.firstAerial={tick:s.tick,actors:aerial.map(d=>d.id),ball:s.ball,delivery:s.control.delivery};
     if(s.action)c.actions.push(physicalAction(s.action));
    }
    if(x&&y){
     assert.equal(x.tick,y.tick);
     const old=project(x),next=project(y);
     for(const key of Object.keys(old)){
      if(!Object.hasOwn(firstDifference,key)&&!isDeepStrictEqual(old[key],next[key])){
       const current=firstArrayDifference(old[key],next[key]);
       const before=previous?firstArrayDifference(previous.baseline[key],previous.modern[key],current.index):null;
       firstDifference[key]={tick:x.tick,before,current};
      }
     }
     previous={baseline:old,modern:next};
    }
    liveBaseline=!!x&&['first-half','second-half'].includes(x.phase);
    liveModern=!!y&&['first-half','second-half'].includes(y.phase);
    if(i<359){
     if(liveBaseline){priorPlans.baseline=observePlans(baseline,x,false);baseline.step();}
     if(liveModern){priorPlans.modern=observePlans(modern,y,true);modern.step();}
    }
   }
   console.log('UNI02_TRACE_AUDIT_FULL_FIELD '+JSON.stringify({side,variantIndex:26,counts,firstDifference,
    independentWorldMatches:0}));
   coverage.push({side,baseline:counts.baseline.aerial,baselineSelected:counts.baseline.selectedAerial,
    baselineProposed:counts.baseline.proposedAerial,baselineFirstTick:counts.baseline.firstSelected?.tick,
    modern:counts.modern.aerial,selected:counts.modern.selectedAerial,
    firstBallDifference:firstDifference.ball?.tick});
  }finally{baseline?.dispose();modern?.dispose();}
 }
 // Preserve the certified UNI-01 actual selected witnesses.
 // ME01-F step 2 (#1112): moved from variant 5, whose first pass is now
 // controlled on the ground, to variant 26, which has them on both sides.
 // Owner-approved contextual Motion legitimately changes the modern
 // trajectory; absence here is reported, not converted into a witness.
 // Modern positive coverage is independently mandatory over all variants.
 assert.equal(coverage.length,2);
 for(const row of coverage){
  assert.ok(row.baseline>0,row.side+' historical full-field aerial witness required');
  const expected=row.side==='home'?101:141;
  assert.equal(row.baseline,expected,row.side+' preserve historical aerial receipts');
  assert.equal(row.baselineProposed,expected,row.side+' preserve historical aerial proposals');
  assert.equal(row.baselineSelected,expected,row.side+' preserve historical selected targets');
  assert.equal(row.baselineFirstTick,row.side==='home'?103:76);
  // #963: the staged pass of the very first tick is now weighted for the grass,
  // so the modern ball differs from it onwards (before: ticks 38 and 41).
  assert.equal(row.firstBallDifference,1,row.side+' weighted first pass divergence');
 }
 console.log('UNI02_VARIANT26_DISPOSITION '+JSON.stringify({coverage,historicalSelected:242,
  modernCoverageRequiredIn:'UNI02_FULL_FIELD_AERIAL_MATRIX',independentWorldMatches:0}));
}

// Full-field modern reachability: every existing starting geometry, both
// sides, independently constructed same-profile worlds. Fixed 1200-live-tick
// ceiling; stop at genuine native pause. It was 600 until #963 (2026-12-29):
// players now settle the ball first, so long balls are rarer in the first ten
// seconds. Every check is unchanged and simply covers twice the football.
// No variant search, restart injection, forced delivery, changed coefficients
// or synthetic player/ball state. An aerial receipt alone is not a witness.
async function auditUNI02FullFieldAerialMatrix(){
 const R=await initializeRapier(rapier),rows=[],failures=[];
 const horizon=1200;
 const sideTotals=Object.fromEntries(['home','away'].map(side=>[side,{
  pairs:0,states:0,proposed:0,selected:0,named:0,free:0,bodyDrop:0,dropFollow:0,nonSelected:0,unmatched:0,mismatched:0,positiveVariants:0
 }]));
 assert.equal(SMALL_SIDED_VARIANT_COUNT,30,'preserve approved variant matrix');
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<SMALL_SIDED_VARIANT_COUNT;variantIndex++){
  const label=side+' variant '+variantIndex,descriptor=describeModernScenario('full-field-native',{side,variantIndex});
  const fixture=smallSidedSetup('full-field-native',side,INITIAL_PLAYERS,{variantIndex});
  let alias,session;
  const c={states:0,steps:0,proposed:0,selected:0,named:0,free:0,bodyDrop:0,dropFollow:0,nonSelected:0,receipts:0,unmatched:0,mismatched:0,
   negativeActorProjections:0,maxZ:null,loftedPasses:0,crosses:0,firstSelected:null,lastSelected:null};
  const sourceActions=new Map(),witnesses=[];
  let stopPhase=null;
  try{
   alias=previousInline(R,'full-field-native',side,variantIndex,null,CANONICAL_PHYSICS_PROFILE,CANONICAL_BEHAVIOR_PROFILE);
   session=createCanonicalScenarioSession(R,descriptor);
   assert.notEqual(alias,session);
   assert.notEqual(alias.canonicalActionJournalSnapshot().sessionId,session.canonicalActionJournalSnapshot().sessionId);
   let prior=session.snapshot(),other=alias.snapshot();
   const active=new Set(prior.activeIds);
   assert.equal(active.size,22);
   assert.deepEqual(prior.activeIds,fixture.activeIds);
   for(let n=0;n<=horizon;n++){
    assert.deepEqual(prior,other,label+' same-profile native state tick '+n);
    assert.equal(prior.tick,n);assert.equal(prior.playedTicks,n);
    assert.equal(prior.control.tick,n);
    assert.equal(prior.officialPossession,false);assert.equal(prior.matchAuthority,false);
    assert.equal(prior.officialMatchResult,null);
    assert.deepEqual(prior.activeIds,fixture.activeIds);
    assert.equal(prior.players.filter(p=>active.has(p.id)).length,22);
    const bp=prior.ball.position,v=prior.ball.velocity;
    assert.ok([bp.x,bp.y,bp.z,v.x,v.y,v.z].every(Number.isFinite),label+' finite original ball');
    c.states++;c.maxZ=c.maxZ===null?bp.z:Math.max(c.maxZ,bp.z);
    const action=prior.action;
    if(action&&action.tick===n&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true){
     assert.ok(active.has(action.playerId));
     sourceActions.set(n,action);
     if(action.action==='pass'&&action.passTarget?.deliveryProfile==='lofted')c.loftedPasses++;
     if(action.action==='cross')c.crosses++;
    }
    stopPhase=prior.phase;
    if(n===horizon||!['first-half','second-half'].includes(prior.phase))break;
    const perception=observeActiveMovementParticipants(prior.players,active);
    const policy=resolveLabMovementPolicy(fixture,{boundNativeFundamentals:prior.allowedFundamentals,collective:true});
    assert.deepEqual(policy.aerialSurfaces,prior.permittedAerialSurfaces);
    const input={perception,collective:true,sharedControl:true,collectiveControl:prior.control,
     priorGroundLeadDelivery:session.groundLeadDeliverySnapshot(),tick:n,
     ball:{x:Math.max(-52.5,Math.min(52.5,bp.x)),y:Math.max(-34,Math.min(34,bp.y))},
     ballPosition:bp,realBallVelocity:v,...policy,attackPolarity:prior.attackPolarity,limits:PLAYER_KINEMATIC_LIMITS};
    const proposed=observeNativeDeliveryMovement(input).plans;
    const next=session.step(),nextOther=alias.step();
    assert.equal(next.tick,n+1);assert.equal(nextOther.tick,n+1);
    c.steps++;
    const receipts=next.decisions.filter(d=>d.kind==='aerial-approach');
    assert.equal(new Set(receipts.map(d=>d.id)).size,receipts.length);
    c.receipts+=receipts.length;
    const aerialPlans=Object.entries(proposed).filter(([,p])=>p.kind==='aerial-approach');
    c.proposed+=aerialPlans.length;
    const matched=(d,p)=>!!d&&d.target.x===p.plan.target.x&&d.target.y===p.plan.target.y;
    for(const d of receipts){
     const p=proposed[d.id];
     if(p?.kind!=='aerial-approach')c.unmatched++;
     else if(!matched(d,p))c.mismatched++;
    }
    for(const [id,p] of aerialPlans){
     const d=receipts.find(q=>q.id===id);
     if(!matched(d,p)){c.nonSelected++;continue;}
     const player=perception.active.find(q=>q.id===id);
     assert.ok(player&&active.has(id)&&player.role!=='goalkeeper',label+' real active outfielder');
     assert.equal(d.tick,n+1);assert.equal(d.team,player.team);
     assert.ok([d.target.x,d.target.y].every(Number.isFinite));
     assert.equal(prior.control.kind,'loose');
     const delivery=prior.control.delivery;
     let kind,source=null,surface=null;
     if(p.plan.bodyDrop===true){
      // Letting a controlled ball fall belongs only to the player whose real
      // reception or aerial control is the latest one, with no delivery live.
      assert.equal(delivery,null,label+' body drop has no live delivery');
      assert.equal(prior.control.lastReception?.playerId,id,label+' body drop follows own real control');
      const controlTick=prior.control.lastReception.tick;
      assert.ok(Number.isSafeInteger(controlTick)&&controlTick>0&&controlTick<=n,label+' body drop control tick');
      assert.equal(p.plan.etaS,undefined);
      assert.ok(Math.hypot(bp.x-player.x,bp.y-player.y)<.70&&bp.z>=1.05&&bp.z<=1.85,label+' body drop ball on upper body');
      kind='body-drop';c.bodyDrop++;
     }else if(p.plan.dropFollow===true){
      // Following a controlled ball down has the same authority: only the
      // player whose own real control is the latest one, no live delivery, and
      // a nearby airborne ball already travelling the way that player faces.
      assert.equal(delivery,null,label+' drop follow has no live delivery');
      assert.equal(prior.control.lastReception?.playerId,id,label+' drop follow follows own real control');
      const controlTick=prior.control.lastReception.tick;
      assert.ok(Number.isSafeInteger(controlTick)&&controlTick>0&&controlTick<=n,label+' drop follow control tick');
      assert.equal(p.plan.etaS,undefined);
      assert.ok(Math.hypot(bp.x-player.x,bp.y-player.y)<=1.35&&bp.z>.12&&bp.z<=1.60,label+' drop follow ball airborne and near');
      const heading=p.plan.facingDirection;
      assert.ok(Math.abs(Math.hypot(heading.x,heading.y)-1)<1e-9);
      assert.ok(input.realBallVelocity.x*heading.x+input.realBallVelocity.y*heading.y>0,label+' drop follow ball runs ahead');
      kind='drop-follow';c.dropFollow++;
     }else if(p.plan.etaS===undefined){
      // A named delivery requires the authentic earlier source action.
      assert.ok(delivery&&['pass','cross'].includes(delivery.kind)&&
       (delivery.kind==='cross'||delivery.lofted===true),label+' aerial delivery provenance');
      assert.equal(delivery.recipientId,id);assert.equal(delivery.team,player.team);
      assert.ok(active.has(delivery.playerId)&&delivery.playerId!==id);
      assert.ok(Number.isSafeInteger(delivery.tick)&&delivery.tick>0&&delivery.tick<=n&&n-delivery.tick<180);
      const original=sourceActions.get(delivery.tick);
      assert.ok(original,label+' observed physical delivery required');
      assert.equal(original.playerId,delivery.playerId);assert.equal(original.team,delivery.team);
      assert.equal(original.action,delivery.kind);assert.equal(original.recipientId,id);
      assert.equal(original.appliedByRapier,true);assert.equal(original.actualPhysicsImpulseApplied,true);
      if(delivery.kind==='pass')assert.equal(original.passTarget?.deliveryProfile,'lofted');
      kind='named';source=original;c.named++;
     }else{
      // Free aerial contests derive from the measured original ball and
      // permitted physical surface, not a fictional pass or reception.
      assert.ok(policy.aerialSurfaces.includes(p.plan.surface),label+' allowed aerial surface');
      assert.ok(Number.isFinite(p.plan.etaS)&&p.plan.etaS>0);
      assert.ok(Number.isFinite(p.plan.height)&&bp.z>=p.plan.height);
      kind='free';surface=p.plan.surface;c.free++;
     }
     // Removing an actor from a read-only perception projection must
     // remove that actor's proposal. This is NOT a native world/equivalence.
     const negative=observeNativeDeliveryMovement({...input,
      perception:observeActiveMovementParticipants(prior.players,new Set([...active].filter(q=>q!==id)))}).plans;
     assert.equal(negative[id],undefined,label+' no inactive aerial destination');
     c.negativeActorProjections++;
     c.selected++;
     const witness={tick:n+1,priorTick:n,id,team:player.team,kind,target:d.target,
      sourceTick:source?.tick??null,sourceActor:source?.playerId??null,sourceKind:source?.action??null,surface};
     witnesses.push(witness);
     if(c.firstSelected===null)c.firstSelected={...witness,ball:prior.ball,control:prior.control,
      proposal:p,decision:d,sourceAction:source};
     c.lastSelected=witness;
    }
    prior=next;other=nextOther;
   }
   assert.deepEqual(normalizedJournal(session.canonicalActionJournalSnapshot()),normalizedJournal(alias.canonicalActionJournalSnapshot()),label+' native journal');
   assert.ok(c.steps>0);
   assert.equal(c.states,c.steps+1);
   assert.equal(c.proposed,c.selected+c.nonSelected);
   assert.equal(c.receipts,c.selected+c.unmatched+c.mismatched);
   assert.equal(c.selected,c.named+c.free+c.bodyDrop+c.dropFollow);
   assert.equal(c.negativeActorProjections,c.selected);
   assert.equal(witnesses.length,c.selected);
   const digest=createHash('sha256').update(JSON.stringify(witnesses)).digest('hex');
   // Bounded chunks preserve all selected actor/tick/target identities and
   // allow the diagnostic log to be reconstructed without long log lines.
   for(let offset=0;offset<witnesses.length;offset+=25)
    console.log('UNI02_FULL_FIELD_AERIAL_WITNESSES '+JSON.stringify({side,variantIndex,offset,witnesses:witnesses.slice(offset,offset+25)}));
   const row={side,variantIndex,...c,stopPhase,witnessSha256:digest,status:'PASS'};
   rows.push(row);
   console.log('UNI02_FULL_FIELD_AERIAL_PAIR '+JSON.stringify(row));
   const total=sideTotals[side];
   total.pairs++;for(const key of ['states','proposed','selected','named','free','bodyDrop','dropFollow','nonSelected','unmatched','mismatched'])total[key]+=c[key];
   if(c.named+c.free>0)total.positiveVariants++;
  }catch(error){
   const failure={side,variantIndex,steps:c.steps,error:String(error.message).slice(0,1600)};
   failures.push(failure);console.log('UNI02_FULL_FIELD_AERIAL_PAIR '+JSON.stringify({...failure,status:'FAIL'}));
  }finally{session?.dispose();alias?.dispose();}
 }
 const expected=2*SMALL_SIDED_VARIANT_COUNT;
 const actualKeys=rows.map(r=>r.side+':'+r.variantIndex).sort();
 const expectedKeys=['home','away'].flatMap(side=>Array.from({length:SMALL_SIDED_VARIANT_COUNT},(_,i)=>side+':'+i)).sort();
 const coverage=Object.values(sideTotals).every(s=>s.pairs===SMALL_SIDED_VARIANT_COUNT&&s.selected>0);
 console.log('UNI02_FULL_FIELD_AERIAL_MATRIX '+JSON.stringify({expected,passed:rows.length,failed:failures.length,
  horizon,sideTotals,independentWorldMatches:0,status:coverage&&failures.length===0?'PASS':'FAIL'}));
 assert.deepEqual(failures,[]);
 assert.equal(rows.length,expected);
 assert.deepEqual(actualKeys,expectedKeys);
 for(const side of ['home','away']){
  const total=sideTotals[side];
  assert.equal(total.pairs,SMALL_SIDED_VARIANT_COUNT);
  assert.ok(total.proposed>0,side+' real modern full-field aerial proposal required');
  assert.ok(total.named+total.free>0,side+' actual selected full-field aerial target required');
  assert.ok(total.positiveVariants>0,side+' at least one existing variant with selected native aerial target required');
 }
}
test('UNI-02 modern native delivery and movement intent witnesses',{timeout:240000},async()=>{
 await verifyIntentPairs(createCanonicalScenarioSession,CANONICAL_PHYSICS_PROFILE,'UNI_02_DELIVERY_INTENT',CANONICAL_BEHAVIOR_PROFILE);
 await auditUNI02FullFieldAerial();
 await auditUNI02FullFieldAerialMatrix();
});

test('UNI-03 modern admission rejects forged, absent, reused and wrong-context construction',()=>{
 let worlds=0;
 const R={World:class{constructor(){worlds++;}}};
 const descriptor=describeModernScenario('action:pass-pair'),forged=Object.freeze({...descriptor});
 assert.ok(isValidatedModernScenario(descriptor)&&!isValidatedModernScenario(forged));
 assert.throws(()=>createCanonicalRuntime(R,{}, {},()=>({}),Object.freeze({})),/Fresh canonical runtime admission/);
 assert.throws(()=>createExclusiveModernSession(R,forged),/Validated modern scenario descriptor/);
 assert.throws(()=>createExclusiveModernSession(R,'archive'),/Validated modern scenario descriptor/);
 for(const token of [null,undefined,Object.freeze({}),descriptor,forged]){
  assert.throws(()=>assertFreshModernAdmission(token,descriptor),/Fresh canonical runtime admission/);
  assert.throws(()=>constructAdmittedModernAdapter(R,descriptor,token),/Fresh canonical runtime admission/);
 }
 let read=false;
 assert.throws(()=>describeModernScenario('action:pass-pair',{get side(){read=true;return 'home';}}),TypeError);
 assert.equal(read,false);
 assert.equal(worlds,0);
 // No own property, hidden property, symbol or prototype method exposes
 // evidence. Only the exact original mover and runtime capability can read.
 const authority=Object.freeze({}),mover=createPlayerMovement({},undefined,authority);
 assert.deepEqual(Reflect.ownKeys(mover).sort(),['reset','snapshot','step']);
 assert.equal('canonicalFutureStateSnapshot' in mover,false);
 assert.throws(()=>readCanonicalMovementFutureState(mover,Object.freeze({})),/Original canonical movement evidence authority/);
 assert.throws(()=>readCanonicalMovementFutureState(Object.freeze({...mover}),authority),/Original canonical movement evidence authority/);
 const initial=readCanonicalMovementFutureState(mover,authority),copy=readCanonicalMovementFutureState(mover,authority);
 copy.players[0].x+=100;
 assert.deepEqual(readCanonicalMovementFutureState(mover,authority),initial);
 mover.step({x:0,y:0});
 assert.equal(readCanonicalMovementFutureState(mover,authority).tick,initial.tick+1);
 const reset=mover.reset();
 assert.deepEqual(Reflect.ownKeys(reset).sort(),['reset','snapshot','step']);
 assert.deepEqual(reset.snapshot(),createPlayerMovement().snapshot());
 assert.throws(()=>readCanonicalMovementFutureState(reset,authority),/Original canonical movement evidence authority/);
});

test('UNI-03 independently admitted all modern routes preserve native evidence and replay',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier);
 let pairs=0,samples=0;
 const counts=new Set();
 for(const key of [...MODERN_LAB_SELECTIONS,'full-field-native'])for(const side of ['home','away']){
  const variantIndex=key.startsWith('movement:')?0:side==='home'?0:5;
  const carryRating=/^action:carry-solo:(control|moderate|sprint)$/.test(key)?(side==='home'?25:75):null;
  const make=()=>describeModernScenario(key,{side,variantIndex,carryRating});
  const first=make(),second=make();
  assert.notEqual(first,second);
  let a,b;
  try{
   a=createCanonicalScenarioSession(R,first);
   // Independent direct compatibility adapter with identical canonical inputs,
   // not another invocation of the same high-level launcher.
   b=previousInline(R,key,side,variantIndex,carryRating,CANONICAL_PHYSICS_PROFILE,CANONICAL_BEHAVIOR_PROFILE);
   assert.equal(isAdmittedModernSession(a),true);
   assert.equal(isAdmittedModernSession(b),false);
   assert.equal(isAdmittedModernSession({...a}),false);
   assert.notEqual(a.canonicalActionJournalSnapshot().sessionId,b.canonicalActionJournalSnapshot().sessionId);
   const bodies=a.canonicalPhysicalTopologySnapshot().bodies;
   if(first.kind==='movement'){
    const movement=a.canonicalRuntimeEvidenceSnapshot().futureMovement;
    assert.deepEqual(movement.activeIds,[side+'-10']);
    assert.deepEqual(a.snapshot().players.map(p=>p.id),movement.activeIds);
    assert.equal(bodies.length,0);
    counts.add(movement.activeIds.length);
   }else{
    assert.deepEqual(a.canonicalRuntimeEvidenceSnapshot().futureMovement.activeIds,bodies.map(p=>p.id));
    counts.add(bodies.length);
   }
   for(let tick=0;tick<=12;tick++){
    const label=key+' '+side+' tick '+tick;
    assert.deepEqual(a.snapshot(),b.snapshot(),label+' observation');
    const left=a.canonicalRuntimeEvidenceSnapshot(),right=b.canonicalRuntimeEvidenceSnapshot();
    assert.ok(left.futureCore.worldBytes instanceof Uint8Array&&left.futureCore.worldBytes.length>0,label+' native world serialization');
    assert.deepEqual(left,right,label+' future-relevant native evidence');
    assert.deepEqual(normalizedJournal(a.canonicalRuntimeRecorderEvidenceSnapshot()),normalizedJournal(b.canonicalRuntimeRecorderEvidenceSnapshot()),label+' recorder internal state');
    assert.deepEqual(normalizedJournal(a.canonicalActionJournalSnapshot()),normalizedJournal(b.canonicalActionJournalSnapshot()),label+' journal');
    assert.equal(left.physics.tick,tick,label+' single tick');
    if(tick===0){
     const detached=a.canonicalRuntimeEvidenceSnapshot();
     detached.futureCore.worldBytes[0]^=255;
     detached.futureMovement.players[0].x+=100;
     if(detached.futureMovement.originalFixture!==null)detached.futureMovement.originalFixture.activeIds.pop();
     assert.deepEqual(a.canonicalRuntimeEvidenceSnapshot(),left,label+' detached read-only evidence');
    }
    samples++;
    if(tick<12){
     const intent=first.intent.carryMovement===null?null:carryMovementLabIntent(first.intent.carryMovement,side,tick);
     if(intent){a.step(intent);b.step(intent);}else{a.step();b.step();}
    }
   }
   pairs++;
   console.log('UNI03_ADMITTED_PAIR '+JSON.stringify({key,side,variantIndex,ticks:13,status:'PASS'}));
  }finally{a?.dispose();b?.dispose();}
 }
 assert.equal(pairs,102);assert.equal(samples,1326);
 for(const count of [1,2,3,4,5,7,22])assert.ok(counts.has(count),'native active count '+count);
 console.log('UNI03_ADMITTED_TOTALS '+JSON.stringify({pairs,samples,counts:[...counts].sort((a,b)=>a-b),status:'PASS'}));
});

test('UNI-03 canonical direct full-field entry and legacy same-profile comparator retain complete state across all variants',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier);
 let pairs=0,samples=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<SMALL_SIDED_VARIANT_COUNT;variantIndex++){
  let a,b;
  try{
   a=createModernSessionFromSelection(R,'full-field-native',{side,variantIndex});
   b=previousInline(R,'full-field-native',side,variantIndex,null,CANONICAL_PHYSICS_PROFILE,CANONICAL_BEHAVIOR_PROFILE);
   assert.ok(isAdmittedModernSession(a)&&!isAdmittedModernSession(b));
   assert.notEqual(a.canonicalActionJournalSnapshot().sessionId,b.canonicalActionJournalSnapshot().sessionId);
   for(let tick=0;tick<=12;tick++){
    const label='full-field '+side+' V'+variantIndex+' tick '+tick;
    assert.deepEqual(a.snapshot(),b.snapshot(),label+' observed state');
    assert.deepEqual(a.canonicalRuntimeEvidenceSnapshot(),b.canonicalRuntimeEvidenceSnapshot(),label+' native future state');
    assert.deepEqual(normalizedJournal(a.canonicalRuntimeRecorderEvidenceSnapshot()),normalizedJournal(b.canonicalRuntimeRecorderEvidenceSnapshot()),label+' recorder state');
    assert.equal(a.snapshot().tick,tick,label+' single physical tick');
    samples++;
    if(tick<12){a.step();b.step();}
   }
   pairs++;
   console.log('UNI03_FULL_FIELD_STATE_PAIR '+JSON.stringify({side,variantIndex,ticks:13,status:'PASS'}));
  }finally{a?.dispose();b?.dispose();}
 }
 assert.equal(pairs,60);assert.equal(samples,780);
 console.log('UNI03_FULL_FIELD_STATE_TOTALS '+JSON.stringify({pairs,samples,status:'PASS'}));
});

test('UNI-03 original modern session identity and direct validated entry are non-substitutable',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier);
 const selection='action:pass-pair:moving',input={side:'away',variantIndex:5};
 assert.throws(()=>createModernSessionFromSelection(R,selection,{...input,groundControlMode:'legacy'}),TypeError);
 assert.throws(()=>createModernSessionFromSelection(R,'action:control'),RangeError);
 const a=createCanonicalScenarioSession(R,describeModernScenario(selection,input)),b=createModernSessionFromSelection(R,selection,input);
 const trace=[];
 try{
  assert.ok(isAdmittedModernSession(a)&&isAdmittedModernSession(b));
  assert.equal(isAdmittedModernSession(Object.freeze({...a})),false);
  for(let n=0;n<60;n++){
   const left=a.canonicalRuntimeEvidenceSnapshot();
   assert.deepEqual(left,b.canonicalRuntimeEvidenceSnapshot(),'direct alias tick '+n);
   trace.push({state:left,journal:normalizedJournal(a.canonicalRuntimeRecorderEvidenceSnapshot())});
   assert.deepEqual(normalizedJournal(a.canonicalRuntimeRecorderEvidenceSnapshot()),normalizedJournal(b.canonicalRuntimeRecorderEvidenceSnapshot()));
   assert.deepEqual(a.step(),b.step());
  }
 }finally{a.dispose();b.dispose();}
 assert.throws(()=>a.canonicalRuntimeEvidenceSnapshot(),/disposed/);
 assert.throws(()=>a.canonicalRuntimeRecorderEvidenceSnapshot(),/disposed/);
 assert.equal(isAdmittedModernSession(a),false);
 assert.equal(isAdmittedModernSession(b),false);
 const replay=createModernSessionFromSelection(R,selection,input);
 try{
  assert.ok(isAdmittedModernSession(replay));
  for(let n=0;n<trace.length;n++){
   assert.deepEqual(replay.canonicalRuntimeEvidenceSnapshot(),trace[n].state,'fresh reset/replay tick '+n);
   assert.deepEqual(normalizedJournal(replay.canonicalRuntimeRecorderEvidenceSnapshot()),trace[n].journal);
   replay.step();
  }
 }finally{replay.dispose();}
 assert.equal(isAdmittedModernSession(replay),false);
 console.log('UNI03_ALIAS_REPLAY '+JSON.stringify({aliasTicks:60,replayTicks:60,status:'PASS'}));
});

test('UNI-05 canonical stop authority is independent of roster size and refuses foreign actors',async()=>{
 const {resolveNativeCarryIntentActor,validateCarryMovementIntent}=await import('../src/solo-carry-phases.mjs');
 const intent=validateCarryMovementIntent({phase:'moderate',heading:{x:1,y:0},stop:true});
 for(const n of [1,2,3,7,22]){
  const carrier=INITIAL_PLAYERS.find(p=>p.id==='home-10');
  const rest=INITIAL_PLAYERS.filter(p=>p.id!==carrier.id).slice(0,n-1);
  const roster=[carrier,...rest],activeIds=roster.map(p=>p.id);
  const context={intent,activeIds,players:roster,allowedFundamentals:['carry'],
   control:{kind:'controlled',playerId:carrier.id,officialPossession:false}};
  assert.equal(resolveNativeCarryIntentActor(context),carrier.id);
  assert.throws(()=>resolveNativeCarryIntentActor({...context,allowedFundamentals:['pass']}),TypeError);
  if(n>1){
   assert.throws(()=>resolveNativeCarryIntentActor({...context,control:{kind:'loose',officialPossession:false}}),TypeError);
   assert.throws(()=>resolveNativeCarryIntentActor({...context,control:{...context.control,playerId:'foreign-99'}}),TypeError);
   assert.throws(()=>resolveNativeCarryIntentActor({...context,intent:{...intent,stop:false}}),TypeError);
  }
 }
});
test('UNI-05 native Brake retains paired shoe behavior without the dedicated LAB flag',{timeout:120000},async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away']){
  const a=createModernSessionFromSelection(R,'action:carry-solo:brake',{side});
  const b=createControlledActionLab(R,'carry-solo',{canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,
   canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE,shotSide:side,carryRunwayStart:true,
   bodyRelativeCarryStance:true,...resolveInlineActionLabOptions('carry-solo')});
  try{
   assert.equal(Object.hasOwn(a.canonicalRuntimeEvidenceSnapshot().futureMovement.configuration,'researchNativeSoleBrakeTrial'),false);
   assert.equal(Object.hasOwn(b.canonicalRuntimeEvidenceSnapshot().futureMovement.configuration,'researchNativeSoleBrakeTrial'),false);
   let dispatches=0;
   for(let i=0;i<540;i++){
    const intent=carryMovementLabIntent('brake',side,i);
    const x=a.step(intent),y=b.step(intent);
    assert.deepEqual(x,y,side+' tick '+i);
    dispatches+=Number(x.smallSidedMovementDecisions.some(d=>d.soleBrakeTrial?.dispatched===true));
   }
   assert.ok(dispatches>0,side+' real native dispatch evidence required');
  }finally{a.dispose();b.dispose();}
 }
});
test('UNI-05 private multi-player paths reject a stop request without witnessed control',async()=>{
 const R=await initializeRapier(rapier),intent=carryMovementLabIntent('brake','home',180);
 for(const key of ['action:duel-2v2','full-field-native']){
  const session=createModernSessionFromSelection(R,key);
  try{
   const before=session.canonicalRuntimeEvidenceSnapshot();
   assert.equal(before.nativeControlSnapshot.kind,'loose');
   assert.throws(()=>session.step(intent),/Canonical Carry requires the current permitted outfield actor/);
   assert.deepEqual(session.canonicalRuntimeEvidenceSnapshot(),before);
  }finally{session.dispose();}
 }
});

test('UNI-05 explicit running destination preserves the historical reference trace across every pace transition',()=>{
 return import('../src/running-capacity.mjs').then(({runningLabIntent,RUNNING_LAB_SCENARIOS})=>{
  for(const {id} of RUNNING_LAB_SCENARIOS)for(const side of ['home','away']){
   const options={researchRunningScenario:id,researchRunningSide:side};
   const a=createPlayerMovement(options),b=createPlayerMovement(options),actorId=side+'-10';
   for(let tick=0;tick<=540;tick++){
    const request={actorId,...runningLabIntent(id,side,tick)};
    const legacy=a.step({x:0,y:0});
    const actual=b.step({x:0,y:0},...Array(16).fill(undefined),request);
    assert.deepEqual(actual,legacy,id+' '+side+' '+tick);
   }
   const before=b.snapshot();
   assert.throws(()=>b.step({x:0,y:0},...Array(16).fill(undefined),{actorId:'foreign-99',intensity:'slow',target:{x:1,y:0}}),TypeError);
   assert.deepEqual(b.snapshot(),before);
  }
 });
});

test('UNI-05 witnessed reduced and 22-player carrier requests traverse the same native tick',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier);
 const {selectNativeOpenCarryPhase,nearestNativeCarryOpponent,hasNativeOpenCarrySpace}=await import('../src/solo-carry-phases.mjs');
 for(const key of ['action:duel-2v2','full-field-native'])for(const side of ['home','away']){
  let witness=null;
  const counts={variants:0,ticks:0,controlled:0,controlledOutfield:0,priorCarryCycle:0,opposed:0,open:0,requests:0,selected:0};
  const variants=[0,9,1,5,10,15,20,25,...Array.from({length:SMALL_SIDED_VARIANT_COUNT},(_,i)=>i).filter(i=>![0,9,1,5,10,15,20,25].includes(i))];
  for(const variantIndex of variants){
   if(witness)break;
   counts.variants++;
   const a=createModernSessionFromSelection(R,key,{side,variantIndex});
   const b=createModernSessionFromSelection(R,key,{side,variantIndex});
   try{
    for(let i=0;i<600;i++){
     const state=a.snapshot(),control=state.nativeControl??state.control;
     if(key==='full-field-native'&&!['first-half','second-half'].includes(state.phase))break;
     counts.ticks++;
     const decisions=state.smallSidedMovementDecisions??state.decisions;
     const players=state.observedMovementPlayers??state.players;
     const activeIds=key==='full-field-native'?state.activeIds:a.focus;
     const carrier=players.find(p=>p.id===control?.playerId);
     if(control?.kind==='controlled')counts.controlled++;
     if(control?.kind==='controlled'&&control.officialPossession===false&&carrier&&carrier.role!=='goalkeeper'&&activeIds.includes(carrier.id)){
      counts.controlledOutfield++;
      // The control receipt is post-solver, whereas the prior movement
      // receipt was selected before that contact. Opposed Carry has no
      // open-space carryCycle. Neither is required to request a body stop.
      const prior=decisions?.find(d=>d.id===carrier.id&&d.kind==='carry-ball');
      if(prior?.carryCycle)counts.priorCarryCycle++;
      const ball=state.ball.position,velocity=state.ball.velocity;
      const opponent=nearestNativeCarryOpponent(carrier,ball,players.filter(p=>activeIds.includes(p.id)));
      const open=hasNativeOpenCarrySpace(ball,opponent);
      counts[open?'open':'opposed']++;
      const phase=prior?.carryPhase??selectNativeOpenCarryPhase({
       playerSpeedMps:Math.hypot(carrier.vx,carrier.vy),
       ballSpeedMps:Math.hypot(velocity.x,velocity.y),ballGapM:Math.hypot(carrier.x-ball.x,carrier.y-ball.y)});
      const intent={phase,heading:{x:Math.cos(carrier.facingRad),y:Math.sin(carrier.facingRad)},stop:true};
      const left=a.canonicalRuntimeEvidenceSnapshot(),right=b.canonicalRuntimeEvidenceSnapshot();
      for(const field of ['physics','movement','nativeControlSnapshot','footContactSnapshot','uniformAutonomousActionSnapshot'])
       assert.deepEqual(left[field],right[field]);
      assert.deepEqual(left.futureCore.worldBytes,right.futureCore.worldBytes);
      counts.requests++;
      const x=a.step(intent),y=b.step(intent);
      assert.deepEqual(x,y);
      const next=(x.smallSidedMovementDecisions??x.decisions).find(d=>d.id===carrier.id);
      if(next?.carryIntent?.stop===true){
       assert.equal(next.originalCanonicalMover,true);
       assert.equal(next.kind,'carry-ball');
       assert.deepEqual(next.carryIntent,intent);
       const priorTick=state.physicsTick??state.tick,nextTick=x.physicsTick??x.tick;
       assert.equal(next.tick,priorTick+1);
       assert.equal(nextTick,priorTick+1);
       assert.equal((x.nativeControl??x.control).officialPossession,false);
       assert.ok((x.smallSidedMovementDecisions??x.decisions).every(d=>d.id===carrier.id||d.carryIntent?.stop!==true));
       if(!open&&!next.carryCycle){
        // Under pressure: a movement-only stop at the current centre,
        // never an open-space strike cycle or a fabricated shoe contact.
        assert.deepEqual(next.target,{x:carrier.x,y:carrier.y});
        assert.equal(next.soleBrakeTrial,undefined);
       }
       counts.selected++;
       witness={key,side,variantIndex,tick:nextTick,actorId:carrier.id,phase:intent.phase,
        previousOpenCycle:!!prior?.carryCycle,opposed:!open,soleTrialDispatched:next.soleBrakeTrial?.dispatched===true};
       break;
      }
     }else{
      a.step();b.step();
     }
    }
   }finally{a.dispose();b.dispose();}
  }
  console.log('UNI05_NATIVE_STOP_SEARCH '+JSON.stringify({key,side,...counts,witness}));
  assert.ok(witness,key+' '+side+' actual controlled native stop selection required: '+JSON.stringify(counts));
  console.log('UNI05_NATIVE_STOP '+JSON.stringify(witness));
 }
});

test('UNI-05 restricted duel permissions and keeper challenge eligibility depend on capabilities',async()=>{
 const {nativeLabFundamentalMask,createNativeDuelFundamentalMask,nativeKeeperCloseChallengeAllowed}=await import('../src/native-fundamental-mask.mjs');
 const {hasInvalidSmallSidedMovementOptions,createSmallSidedMovementSession}=await import('../src/small-sided-lab-scenarios.mjs');
 const {SOLO_CARRY_PHASES}=await import('../src/solo-carry-phases.mjs');
 const {planNativeOpposedCarryMotion,planNativeCarryTouch}=await import('../src/isolated-dribble-touches.mjs');
 for(const side of ['home','away']){
  const options={researchSmallSidedSituation:'dribble-1v1',researchSmallSidedSide:side,
   researchCollectiveApproaches:true,researchShoulderStart:true,researchSmallSidedBodyFeedback:true,
   researchNativeFundamentals:createNativeDuelFundamentalMask('shoulder')};
  const modern=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,CANONICAL_BEHAVIOR_PROFILE);
  const legacy=createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS);
  assert.equal(hasInvalidSmallSidedMovementOptions(options,SOLO_CARRY_PHASES,modern),false);
  for(const binding of [undefined,legacy,{...modern}])
   assert.equal(hasInvalidSmallSidedMovementOptions(options,SOLO_CARRY_PHASES,binding),true);
  assert.equal(hasInvalidSmallSidedMovementOptions({...options,researchNativeFundamentals:createNativeDuelFundamentalMask('mixed')},SOLO_CARRY_PHASES,modern),true);
  assert.equal(hasInvalidSmallSidedMovementOptions({...options,researchSmallSidedBodyFeedback:undefined},SOLO_CARRY_PHASES,modern),true);
  assert.equal(hasInvalidSmallSidedMovementOptions({...options,researchInterceptionStart:true},SOLO_CARRY_PHASES,modern),true);
  assert.throws(()=>createPlayerMovement(options),TypeError);
  const dir=side==='home'?1:-1,player={id:side+'-10',team:side,role:'forward',x:0,y:0,vx:dir*2,vy:0};
  const opponent={id:(side==='home'?'away':'home')+'-2',team:side==='home'?'away':'home',x:dir*2,y:0};
  const ball={x:dir*.5,y:0},velocity={x:dir*2,y:0};
  const request={phase:'moderate',heading:{x:dir,y:0},stop:true};
  const motion=planNativeOpposedCarryMotion({player,ball,velocity,opponent,carryIntent:request});
  assert.deepEqual(motion,{phase:request.phase,target:{x:player.x,y:player.y},carryIntent:request});
  assert.equal(planNativeCarryTouch({attacker:player,attackingSide:side,defender:opponent,ballPosition:ball,ballVelocity:velocity,carryIntent:request}),null);
  const ordinary=planNativeOpposedCarryMotion({player,ball,velocity,opponent});
  assert.equal(ordinary.carryIntent,undefined);
  assert.notDeepEqual(ordinary.target,motion.target);
 }
 for(const profile of ['standing','sliding','shoulder']){
  for(const directedDribble of [false,true]){
   assert.deepEqual(nativeLabFundamentalMask({id:'dribble-1v1',collective:true,directedDribble,duelTackleProfile:profile,commonRestrictedDuel:true}),createNativeDuelFundamentalMask(profile));
  }
 }
 for(const [mask,expected] of [[['carry','save'],true],[['carry','shot','save'],true],[['save','shot','block'],false],[['save','cross'],false],[['carry'],false], [[],false]])
  assert.equal(nativeKeeperCloseChallengeAllowed(mask),expected);
});

test('UNI-05 restricted defensive LAB observers do not select a separate live movement or physical action path',{timeout:240000},async()=>{
 const R=await initializeRapier(rapier);
 const {createNativeDuelFundamentalMask}=await import('../src/native-fundamental-mask.mjs');
 for(const profile of ['standing','sliding','shoulder'])for(const side of ['home','away']){
  const a=createModernSessionFromSelection(R,'action:dribble-1v1:'+profile,{side,variantIndex:0});
  const b=createControlledActionLab(R,'dribble-1v1',{shotSide:side,variantIndex:0,bodyGuardEnabled:true,collectiveApproaches:true,
   directedDribble:false,duelTackleProfile:profile,canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE});
  try{
   for(let i=0;i<=180;i++){
    const left=a.canonicalRuntimeEvidenceSnapshot(),right=b.canonicalRuntimeEvidenceSnapshot();
    assert.equal(left.futureMovement.configuration.researchCollectiveApproaches,true);
    assert.deepEqual(left.nativeFundamentalsSnapshot,createNativeDuelFundamentalMask(profile));
    assert.deepEqual(left.nativeFundamentalsSnapshot,right.nativeFundamentalsSnapshot);
    assert.deepEqual(left.physics,right.physics);
    assert.deepEqual(left.movement,right.movement);
    assert.deepEqual(left.nativeControlSnapshot,right.nativeControlSnapshot);
    assert.deepEqual(left.footContactSnapshot,right.footContactSnapshot);
    assert.deepEqual(left.uniformAutonomousActionSnapshot,right.uniformAutonomousActionSnapshot);
    assert.deepEqual(left.futureCore.worldBytes,right.futureCore.worldBytes);
    if(i<180){a.step();b.step();}
   }
   console.log('UNI05_DUEL_COMMON '+JSON.stringify({profile,side,samples:181,status:'PASS'}));
  }finally{a.dispose();b.dispose();}
 }
});
