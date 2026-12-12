// Isolated diagnostic only. Original observer bodies extracted from baseline, with only scene lifecycle/step yields and marker capture substituted.
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier} from '../src/core.mjs';
import {createControlledActionLab} from '../src/action-labs.mjs';
import {INITIAL_PLAYERS} from '../src/player-movement.mjs';
import {smallSidedSetup} from '../src/small-sided-lab-scenarios.mjs';
import {planLooseDuelApproaches,observeDuelBallControl,chooseIsolatedDribbleTouch,chooseDirectedDribbleTouch,planNativeCarryTouch,directedDribbleApproachTarget,planDribbleShield,observeDribbleShield,createDribbleShieldObserver,planDribbleDefender,chooseDribbleDefensiveTouch,createDribbleTransitionObserver,chooseDribbleRecoveryTouch,planDribbleTransitionTarget,planDribbleContactRelease,dribbleReleaseApproach,chooseSharedDuelTouch,resolveDuelActors,planDefensiveBallRelease,planDuelRecoveryApproach,routeDuelAroundOpponent,planDuelPostContactAlignment,observeEffectiveDuelIntervention,SLIDING_TACKLE_MAX_IMPULSE_NS,SLIDING_TACKLE_TARGET_SPEED_MPS,STANDING_TACKLE_TARGET_SPEED_MPS,isDuelGettingUp,SLIDING_GET_UP_TACKLER_TICKS,SLIDING_GET_UP_RIVAL_TICKS,planDuelShoulderApproach,observeNativeShoulderChallenge,planShoulderBalanceRecovery,isShoulderCollecting,SHOULDER_DISPLACE_TICKS,SHOULDER_COLLECTION_TICKS,planDuelInterception,chooseDuelInterceptionTouch,isSlideCollecting} from '../src/isolated-dribble-touches.mjs';
import {advanceD01LiveShoeGait,soloCarryTwoFootPositions}
 from '../src/rapier-foot-contact-bridge.mjs';
import {advanceSoloCarryPhase,soloCarryPhaseConfiguration}
 from '../src/solo-carry-phases.mjs';

function assertCurrentNativeCarry(frame,action){
 const d=action.decisionContext.nativeCarryTouch;
 assert.equal(d?.version,'me-628-native-carry-geometry-v1');
 assert.equal(d.tick,frame.physicsTick);assert.equal(d.actorId,action.playerId);
 assert.equal(d.genuineRapierShoeStartRequired,true);
 assert.deepEqual(frame.starts,[action.playerId]);
 assert.equal(action.appliedByRapier,true);assert.equal(action.actualPhysicsImpulseApplied,true);
 assert.equal(action.officialMatchAction,false);assert.equal(action.impulseNs.z,0);
 const magnitude=Math.hypot(action.impulseNs.x,action.impulseNs.y);
 assert.ok(Math.abs(magnitude-d.magnitudeNs)<1e-8);
 if(d.phaseProposal){
  assert.ok(d.phaseProposal.impulseNs);
  assert.ok(Math.abs(action.impulseNs.x-d.phaseProposal.impulseNs.x)<1e-8);
  assert.ok(Math.abs(action.impulseNs.y-d.phaseProposal.impulseNs.y)<1e-8);
 }else assert.ok(magnitude<=(d.shieldingIntent?.18:d.fromLiveOpponent?.30:.42)+1e-8);
 return d;
}


function* d05(emitMarker){
  
  for(const side of ['home','away']){
   let attempts=0,contacts=0;
   const defender=(side==='home'?'away':'home')+'-2';
   for(let variantIndex=0;variantIndex<30;variantIndex++){
    const scene=yield {op:'create',options:{shotSide:side,variantIndex,bodyGuardEnabled:true,directedDribble:true}};
    try{
     for(let tick=0;tick<420;tick++){
      const f=(yield {op:'step'}),a=f.action;
      if(f.starts.includes(defender))contacts++;
      if(a?.playerId===defender){
       assert.ok(['tackle','interception','carry'].includes(a.action));
       assert.deepEqual(f.starts,[defender]);assert.equal(a.appliedByRapier,true);
       assert.equal(a.actualPhysicsImpulseApplied,true);assert.equal(a.impulseNs.z,0);
       const cap=a.defensiveTarget?.intervention==='sliding-tackle'?SLIDING_TACKLE_MAX_IMPULSE_NS:1.25;
       if(a.action==='carry')assertCurrentNativeCarry(f,a);
       else{assert.ok(Math.hypot(a.impulseNs.x,a.impulseNs.y)<=cap+1e-8);assert.equal(a.defensiveTarget.officialPossession,false);attempts++;}
      }
      if(f.refereeEvidence?.lastEvent)break;
     }
    }finally{(yield {op:'dispose'});}
   }
   emitMarker('ME_628_D05_DEFENSE '+JSON.stringify({side,contacts,attempts})+'\n');
   assert.ok(attempts>0,'each side needs a genuine executed defensive attempt');
  }
}
function* d07(emitMarker){
  
  const results=[];
  for(const side of ['home','away'])for(let variantIndex=0;variantIndex<30;variantIndex++){
   const scene=yield {op:'create',options:{shotSide:side,variantIndex,bodyGuardEnabled:true,directedDribble:true}};
   let stagnant=0,maxStagnant=0,blocked=0,blockedRun=0,maxBlockedRun=0,ballPath=0,prior=scene.snapshot().ball.position;
   let anchor=prior,anchorTick=0,maxCloseBallStall=0,slideStarts=0,slideContacts=0,recoveryTicks=0,peakSlideSpeed=0;
   let previousControl=scene.snapshot().duelTransition.ballControl;
   let pending=null,defensiveTouches=0,available=0,recoveredCarry=0,rivalCarry=0,expired=0,censored=0,alignmentTicks=0,detourTicks=0;
   const strikeSamples=[],releaseSamples=[];let strike=null,effectiveContacts=0;
   const finish=(reason)=>{if(!pending)return;if(pending.available)available++;if(reason==='carry')recoveredCarry++;else if(reason==='rival')rivalCarry++;else if(reason==='expired')expired++;else censored++;pending=null;};
   try{
    for(let k=0;k<600;k++){
     const f=(yield {op:'step'}),b=f.ball.position,v=f.ball.velocity;
     if(f.defensiveSlide?.started){slideStarts++;assert.equal(f.defensiveDecision.kind,'sliding-tackle');}
     if(f.defensiveDecision){assert.equal(f.defensiveDecision.decisionOnly,true);assert.equal(f.defensiveDecision.officialPossession,false);assert.ok(['standing-tackle','sliding-tackle','shoulder-challenge','interception','recover','none'].includes(f.defensiveDecision.kind));}
     if(scene.focus.some(id=>isDuelGettingUp(f.duelTransition,id,f.physicsTick))&&f.duelTransition.lastIntervention?.tick!==f.physicsTick){
      for(const id of scene.focus)if(isDuelGettingUp(f.duelTransition,id,f.physicsTick))assert.notEqual(f.action?.playerId,id,'mixed slide bilateral lock');
     }
     if(f.defensiveSlide?.phase==='recovery'){
      recoveryTicks++;
      assert.notEqual(f.action?.playerId,f.defensiveSlide.actorId,'recovering defender cannot execute a ball action');
     }
     if(f.action?.defensiveTarget?.intervention==='sliding-tackle'){
      slideContacts++;assert.equal(f.defensiveSlide?.phase,'slide');
      assert.deepEqual(f.starts,[f.defensiveSlide.actorId]);
      assert.equal(f.action.appliedByRapier,true);assert.equal(f.action.actualPhysicsImpulseApplied,true);
     }
     const a=f.observedMovementPlayers.find(p=>p.id===side+'-10'),d=f.observedMovementPlayers.find(p=>p.id===(side==='home'?'away':'home')+'-2');
     if(f.defensiveSlide?.phase==='slide'){
      const slider=f.defensiveSlide.actorId===a.id?a:d;
      peakSlideSpeed=Math.max(peakSlideSpeed,Math.hypot(slider.vx,slider.vy));
     }
     assert.ok(Math.hypot(d.vx,d.vy)<=7+1e-5);
     const action=f.action,control=f.duelTransition.ballControl;
     assert.equal(control.officialPossession,false);
     if(control.kind==='controlled'){
      const actor=[a,d].find(p=>p.id===control.playerId);
      assert.ok(actor,'control belongs to an actual participant');
      assert.ok(Math.hypot(actor.x-b.x,actor.y-b.y)<=1.15+1e-5);
      if(previousControl.playerId!==control.playerId||previousControl.sourceTick!==control.sourceTick){
       assert.equal(action?.action,'carry');assert.equal(action.playerId,control.playerId);
       assert.equal(action.actualPhysicsImpulseApplied,true);assert.deepEqual(f.starts,[control.playerId]);
       assert.equal(control.sourceTick,f.physicsTick);
      }
     }else{assert.equal(control.kind,'loose');assert.equal(control.playerId,null);assert.equal(control.sourceTick,null);}
     previousControl=control;
     if(strike&&f.physicsTick===strike.tick+12){releaseSamples.push({kind:strike.kind,travelM:Math.hypot(b.x-strike.x,b.y-strike.y)});strike=null;}
     if(action&&['tackle','interception'].includes(action.action)){
      const kind=action.defensiveTarget?.intervention??action.action;
      strikeSamples.push({kind,speedMps:Math.hypot(v.x,v.y),impulseNs:Math.hypot(action.impulseNs.x,action.impulseNs.y)});
      if(f.duelTransition.lastIntervention?.effective)effectiveContacts++;
      strike={kind,tick:f.physicsTick,x:b.x,y:b.y};
     }else if(action)strike=null;
     if(f.smallSidedMovementDecisions?.some(p=>p.postContactAlignment))alignmentTicks++;
     if(f.smallSidedMovementDecisions?.some(p=>p.alignmentDetour))detourTicks++;
     if(pending&&f.physicsTick>pending.tick){
      const tackler=pending.id===a.id?a:d, rival=tackler===a?d:a;
      const dg=Math.hypot(tackler.x-b.x,tackler.y-b.y),ag=Math.hypot(rival.x-b.x,rival.y-b.y);
      if(Math.hypot(b.x-pending.x,b.y-pending.y)>=0.35&&dg<=1.25&&ag-dg>=0.20)pending.available=true;
      if(action?.action==='carry')finish(action.playerId===pending.id?'carry':'rival');
      else if(f.physicsTick-pending.tick>=90)finish('expired');
     }
     if(action&&['tackle','interception'].includes(action.action)){
      if(pending)finish('interrupted');
      defensiveTouches++;pending={id:action.playerId,tick:f.physicsTick,x:b.x,y:b.y,available:false};
     }
     const near=Math.hypot(a.x-d.x,a.y-d.y)<1.6&&Math.max(Math.hypot(a.x-b.x,a.y-b.y),Math.hypot(d.x-b.x,d.y-b.y))<1.8;
     const slow=Math.max(Math.hypot(a.vx,a.vy),Math.hypot(d.vx,d.vy))<0.30&&Math.hypot(v.x,v.y)<0.40;
     if(near&&slow)stagnant++;else stagnant=0;
     if(a.blockedBy===d.id&&d.blockedBy===a.id){blocked++;blockedRun++;}else blockedRun=0;
     maxBlockedRun=Math.max(maxBlockedRun,blockedRun);
     if(!near||Math.hypot(b.x-anchor.x,b.y-anchor.y)>0.30){anchor=b;anchorTick=k;}
     else maxCloseBallStall=Math.max(maxCloseBallStall,k-anchorTick);
     maxStagnant=Math.max(maxStagnant,stagnant);
     ballPath+=Math.hypot(b.x-prior.x,b.y-prior.y);prior=b;
     assert.ok(f.nativeDribbleAudit.minimumCanonicalSeparationM>=0.98-1e-5);
     if(f.refereeEvidence?.lastEvent)break;
    }
    finish('end');
    const f=scene.snapshot();
    results.push({side,variant:variantIndex+1,maxStagnant,blocked,maxBlockedRun,maxCloseBallStall,ballPath,slideStarts,slideContacts,recoveryTicks,peakSlideSpeed,defensiveTouches,available,recoveredCarry,rivalCarry,expired,censored,alignmentTicks,detourTicks,effectiveContacts,strikeSamples,releaseSamples,attackerTouches:f.nativeDribbleAudit.appliedCarryActions,
     defenderAttempts:f.nativeDribbleAudit.defensiveTackleAttempts+f.nativeDribbleAudit.defensiveInterceptionAttempts,
     recoveryTouches:f.nativeDribbleAudit.defensiveRecoveryTouches,actionsByPlayer:f.nativeDribbleAudit.actionsByPlayer,roleChanges:f.duelTransition.changes});
   }finally{(yield {op:'dispose'});}
  }
  emitMarker('ME_628_D07_LIVENESS '+JSON.stringify(results)+'\n');
  const totals=Object.fromEntries(['defensiveTouches','available','recoveredCarry','rivalCarry','expired','censored'].map(key=>[key,results.reduce((sum,x)=>sum+x[key],0)]));
  emitMarker('ME_628_D09_RELEASE '+JSON.stringify(totals)+'\n');
  const strikes=results.flatMap(x=>x.strikeSamples),releases=results.flatMap(x=>x.releaseSamples);
  const report=['standing-tackle','sliding-tackle'].map(kind=>{
   const s=strikes.filter(x=>x.kind===kind),r=releases.filter(x=>x.kind===kind);
   return {kind,count:s.length,meanSpeedMps:s.length?s.reduce((sum,x)=>sum+x.speedMps,0)/s.length:null,
    meanImpulseNs:s.length?s.reduce((sum,x)=>sum+x.impulseNs,0)/s.length:null,
    observed12TickSamples:r.length,meanTravelM:r.length?r.reduce((sum,x)=>sum+x.travelM,0)/r.length:null};
  });
  emitMarker('ME_628_D09_REACTION '+JSON.stringify({effectiveContacts:results.reduce((s,x)=>s+x.effectiveContacts,0),report})+'\n');
  assert.ok(report[1].count>0,'must exercise actual sliding strike');
  assert.ok(totals.defensiveTouches>0&&totals.available>0,'must observe actual post-contact recovery opportunities');
  assert.ok(totals.recoveredCarry>0,'must observe real post-contact carry by the tackler');
  assert.ok(results.some(x=>x.alignmentTicks>0),'observe live post-contact alignment');
  for(const side of ['home','away']){
   const cases=results.filter(x=>x.side===side),original=side+'-10',other=(side==='home'?'away':'home')+'-2';
   assert.ok(cases.some(x=>x.slideStarts>0),'each side must attempt a real sliding movement');
   // Outcome frequency is diagnostic, not a required role swap.
   assert.ok(cases.some(x=>x.actionsByPlayer[original].carry+x.actionsByPlayer[other].carry>0),'each side must exercise real carry');
  }
  assert.ok(results.every(x=>x.maxStagnant<150),'no continuous stationary close duel lasting 2.5 seconds');
  assert.ok(results.every(x=>x.maxBlockedRun<120),'no mutual movement rejection lasting two seconds');
  assert.ok(results.every(x=>x.maxCloseBallStall<180),'no close contest with net ball displacement under 0.30m lasting three seconds');
}

import {createHash} from 'node:crypto';
import {serialize,deserialize} from 'node:v8';
import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
// Compare values rather than V8's noncanonical internal numeric/reference encoding.
// Every own field, array length, type, special number and descriptor is included;
// no field whitelist, rounding, numeric tolerance or referee normalization.
function canonical(x,stack=new Set()){
 if(x===null)return ['null'];
 switch(typeof x){
 case 'undefined':return ['undefined'];
 case 'string':return ['string',x];
 case 'boolean':return ['boolean',x];
 case 'number':return ['number',Object.is(x,-0)?'-0':String(x)];
 case 'bigint':return ['bigint',String(x)];
 case 'object':break;
 default:throw Error('Unsupported evidence type: '+typeof x);
 }
 if(stack.has(x))throw Error('Cyclic native snapshot not supported by value comparator');
 const proto=Object.getPrototypeOf(x);
 const kind=Array.isArray(x)?'array':proto===Object.prototype?'object':proto===null?'null-prototype':null;
 assert.ok(kind,'Unexpected native evidence prototype');
 if(kind==='array')assert.equal(proto,Array.prototype);
 stack.add(x);
 const keys=Reflect.ownKeys(x);
 assert.ok(keys.every(k=>typeof k==='string'),'Unsupported symbol key in native evidence');
 const fields=keys.sort().map(k=>{
  const d=Object.getOwnPropertyDescriptor(x,k);
  assert.ok(Object.hasOwn(d,'value'),'Unexpected evidence accessor');
  return [k,d.enumerable,d.writable,d.configurable,canonical(d.value,stack)];
 });
 stack.delete(x);
 return [kind,fields];
}
const sha=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const rawSha=x=>createHash('sha256').update(x).digest('hex');
const labels=['D05','D07'];
const nameOf=opts=>opts.shotSide+'/'+opts.variantIndex;
const runners=[d05,d07];
const limits=[420,600];
async function trial(indices){
 const start=performance.now(),R=await initializeRapier(rapier);
 const states=indices.map(i=>{
  const markers=[],traces=[],rawInitials=[];
  const gen=runners[i](x=>markers.push(x));
  return {i,gen,request:gen.next(),markers,traces,rawInitials};
 });
 let worlds=0,ticks=0;
 while(states.some(x=>!x.request.done)){
  assert.ok(states.every(x=>!x.request.done&&x.request.value.op==='create'));
  const opts=states[0].request.value.options;
  for(const x of states)assert.deepEqual(x.request.value.options,opts);
  const scene=createControlledActionLab(R,'dribble-1v1',opts);
  worlds++;
  try{
   const initial=scene.snapshot(),initialHash=sha(initial);
   const facade=Object.freeze({focus:scene.focus,snapshot:()=>scene.snapshot()});
   for(const x of states){
    x.rawInitials.push(serialize(initial));
    x.trace={options:opts,focusHash:sha(scene.focus),initialHash,frames:[]};
    x.request=x.gen.next(facade);
    assert.equal(x.request.value.op,'step');
   }
   for(let k=1;states.some(x=>x.request.value?.op==='step');k++){
    assert.ok(k<=600);
    const f=scene.step();ticks++;
    assert.equal(f.physicsTick,initial.physicsTick+k);
    const frameHash=sha(f);
    const event=f.refereeEvidence?.lastEvent;
    const witness={tick:f.physicsTick,frameHash,refereeHash:event?sha(event):null};
    for(const x of states){
     if(x.request.value.op!=='step')continue;
     x.trace.frames.push(witness);
     x.request=x.gen.next(f);
     assert.equal(sha(f),frameHash,'observer mutated actual native frame');
     assert.ok(['step','dispose'].includes(x.request.value.op));
     const stop=!!event||k===limits[x.i];
     assert.equal(x.request.value.op==='dispose',stop,labels[x.i]+' terminal mismatch '+nameOf(opts)+'/'+k);
     if(stop){
      x.trace.finalHash=sha(scene.snapshot());
      x.trace.reason=event?'referee':'limit';
      x.trace.terminalTick=f.physicsTick;
      x.traces.push(x.trace);
     }
    }
   }
   assert.ok(states.every(x=>x.request.value.op==='dispose'));
  }finally{scene.dispose();}
  for(const x of states)x.request=x.gen.next();
 }
 assert.equal(worlds,60);
 for(const x of states)assert.equal(x.traces.length,60);
 return {worlds,ticks,ms:performance.now()-start,cases:states.map(({i,markers,traces})=>({label:labels[i],markers,traces})),rawInitials:states.map(x=>x.rawInitials)};
}
const old05=await trial([0]),old07=await trial([1]),shared=await trial([0,1]);
let comparisons=0,rawEncodingDifferences=0;
function compareInitial(a,b,label){
 assert.deepStrictEqual(deserialize(a),deserialize(b),label+' actual initial values differ');
 if(rawSha(a)!==rawSha(b))rawEncodingDifferences++;
}
for(let i=0;i<60;i++){
 const a=old05.cases[0].traces[i],b=old07.cases[0].traces[i];
 assert.deepEqual(a.options,b.options);
 assert.equal(a.focusHash,b.focusHash);
 compareInitial(old05.rawInitials[0][i],old07.rawInitials[0][i],nameOf(a.options));
 assert.equal(a.initialHash,b.initialHash,'complete canonical initial state '+nameOf(a.options));
 assert.ok(a.frames.length<=b.frames.length);
 for(let k=0;k<a.frames.length;k++)assert.deepEqual(a.frames[k],b.frames[k],'independent native prefix '+nameOf(a.options)+' tick '+(k+1));
 comparisons+=a.frames.length;
 if(a.reason==='referee'){
  assert.equal(b.reason,'referee');
  assert.equal(a.terminalTick,b.terminalTick);
  assert.equal(a.finalHash,b.finalHash);
 }
}
for(const [i,old] of [old05,old07].entries()){
 assert.deepEqual(shared.cases[i].markers,old.cases[0].markers,labels[i]+' original markers');
 for(let n=0;n<60;n++){
  const a=old.cases[0].traces[n],b=shared.cases[i].traces[n];
  compareInitial(old.rawInitials[0][n],shared.rawInitials[i][n],labels[i]+' '+nameOf(a.options));
  assert.deepEqual({...a,frames:[]},{...b,frames:[]},labels[i]+' initial/terminal '+nameOf(a.options));
  assert.equal(a.frames.length,b.frames.length);
  for(let k=0;k<a.frames.length;k++)assert.deepEqual(a.frames[k],b.frames[k],labels[i]+' shared trace '+nameOf(a.options)+' tick '+(k+1));
 }
}
// Validate sensitivity of comparator to a corrupted frame and corrupted terminal reason.
const good=shared.cases[0].traces[0];
assert.throws(()=>assert.deepEqual({...good,frames:[{...good.frames[0],frameHash:'0'.repeat(64)},...good.frames.slice(1)]},good),{code:'ERR_ASSERTION'});
assert.throws(()=>assert.deepEqual({...good,reason:good.reason==='limit'?'referee':'limit'},good),{code:'ERR_ASSERTION'});
const uninstrumented=readFileSync(process.argv[2],'utf8').split(/\r?\n/).filter(x=>/^# ME_628_D0(?:5_DEFENSE|7_LIVENESS|9_RELEASE|9_REACTION) /.test(x)).map(x=>x.slice(2)+'\n');
const oldMarkers=[...old05.cases[0].markers,...old07.cases[0].markers];
assert.equal(oldMarkers.length,5);
assert.deepEqual(uninstrumented,oldMarkers,'actual uninstrumented marker mismatch');
const proofRecord=x=>({...x,rawInitials:x.rawInitials.map(row=>row.map(rawSha))});
const report={rawEncodingDifferences,baseline:'76745b5f5cd0bbc0ee5e6b0473082e485309f5b8',configurations:60,prefixComparisons:comparisons,old05:proofRecord(old05),old07:proofRecord(old07),shared:proofRecord(shared)};
writeFileSync(process.argv[3],JSON.stringify(report));
const summary={configurations:60,worldsBefore:120,worldsShared:60,ticksBefore:old05.ticks+old07.ticks,ticksShared:shared.ticks,prefixComparisons:comparisons,fullTraceComparisons:old05.ticks+old07.ticks,refereeD05:old05.cases[0].traces.filter(x=>x.reason==='referee').length,refereeD07:old07.cases[0].traces.filter(x=>x.reason==='referee').length,markers:oldMarkers.map(x=>({name:x.split(' ')[0],hash:sha(x)})),negativeChecks:2,rawEncodingDifferences,initialDirectValueComparisons:180,instrumentedTimingsMs:[old05.ms,old07.ms,shared.ms]};
console.log('CI_OPT_V23_A1_NATIVE_EQUIVALENCE '+JSON.stringify(summary));
