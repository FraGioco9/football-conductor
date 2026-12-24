import test from 'node:test';
import assert from 'node:assert/strict';
import * as moduleNamespace from '@dimforge/rapier3d-deterministic-compat';
import {
  initializeRapier, createEngine, canonicalSnapshot, normalizeScenario, FIXED_DT, BALL_RADIUS, GRASS_ROLL_DECELERATION, ROLL_STOP_SPEED, ENGINE_VERSION,
  toCenterHeight, toGroundClearance, BALL_MASS_KG, BALL_INERTIA_KG_M2,
  GROUND_RESTITUTION, BALL_RESTITUTION
} from '../src/core.mjs';

const RAPIER = await initializeRapier(moduleNamespace);
import {measureBounceHistory,BOUNCE_TEST_DROP_HEIGHT_M,FIFA_TURF_QUALITY_PRO_REFERENCE_M} from './fixtures/rebound-metrics.mjs';

test('ME-01 inputs are bounded, versioned, and reject invalid fields', () => {
  assert.equal(normalizeScenario({preset:'drop'}).z, 3);
  assert.equal(normalizeScenario({preset:'launch'}).vx, 11);
  assert.throws(() => normalizeScenario({preset:'made-up'}), /preset/);
  assert.throws(() => normalizeScenario({z:-3}), /z|surface/);
  assert.throws(() => normalizeScenario({vx:Infinity}), /vx/);
  assert.throws(() => normalizeScenario({seed:'bad seed'}), /seed/);
  assert.throws(() => normalizeScenario({clubId:'IT-1'}), /Unknown scenario field/);
  assert.equal(FIXED_DT, 1/60);
});

test('LAB-01 ball falls, contacts ground, and remains finite', () => {
  const e = createEngine(RAPIER, {preset:'drop'});
  try {
    const p0=e.snapshot().ball.position;
    const first=e.step().ball;
    assert.ok(first.position.z < p0.z, 'gravity must decrease height');
    assert.ok(first.velocity.z < 0, 'vertical speed must point down');
    let minZ=100, grounded=false;
    for(let i=0;i<480;i++){
      const s=e.step(), p=s.ball.position, v=s.ball.velocity;
      for(const n of [p.x,p.y,p.z,v.x,v.y,v.z]) assert.ok(Number.isFinite(n));
      minZ=Math.min(minZ,p.z);
      grounded ||= s.nearGround;
    }
    assert.ok(minZ>=BALL_RADIUS-0.04, 'ball must not tunnel through floor');
    assert.ok(grounded, 'ball must make contact');
  } finally {e.dispose();}
});

test('LAB-02 launch moves in XY while Z follows an airborne trajectory', () => {
  const e=createEngine(RAPIER,{preset:'launch'});
  try {
    const initial=e.snapshot(), first=e.step();
    assert.ok(first.ball.position.x>initial.ball.position.x);
    let maxZ=initial.ball.position.z;
    for(let i=0;i<180;i++)maxZ=Math.max(maxZ,e.step().ball.position.z);
    assert.ok(maxZ>initial.ball.position.z+1, 'launch must rise');
  } finally {e.dispose();}
});

test('LAB-03 same engine build/scenario/ticks produces identical canonical snapshots', () => {
  const input={preset:'launch',seed:'fc-replay-01',x:-12,y:3,z:1,vx:14,vy:2,vz:8};
  const a=createEngine(RAPIER,input), b=createEngine(RAPIER,input);
  try{
    for(let i=0;i<900;i++){
      const snapshotA=a.step(),snapshotB=b.step();
      if(i%37===0||i===899)
        assert.equal(canonicalSnapshot(snapshotA),canonicalSnapshot(snapshotB),'tick '+(i+1));
    }
    const reset=a.reset();
    try {
      for(let i=0;i<900;i++)reset.step();
      assert.equal(canonicalSnapshot(reset.snapshot()),canonicalSnapshot(b.snapshot()));
    }finally{reset.dispose();}
    assert.throws(()=>a.step(), /disposed/);
  }finally{a.dispose();b.dispose();}
});

test('scenario changes remain isolated and produce a different physical trajectory', () => {
  const a=createEngine(RAPIER,{preset:'launch',vx:5});
  const b=createEngine(RAPIER,{preset:'launch',vx:13});
  try{
    for(let i=0;i<150;i++){a.step();b.step();}
    assert.notEqual(canonicalSnapshot(a.snapshot()),canonicalSnapshot(b.snapshot()));
  }finally{a.dispose();b.dispose();}
});

test('LAB-04 on grass, a rolling ball slows measurably and reaches rest', () => {
  assert.equal(GRASS_ROLL_DECELERATION,0.8,'documented initial turf deceleration');
  assert.ok(ROLL_STOP_SPEED>0 && ROLL_STOP_SPEED<0.1);
  assert.equal(normalizeScenario({preset:'roll'}).z,0);
  const e=createEngine(RAPIER,{preset:'roll'});
  try {
    const horizontal = s => Math.hypot(s.ball.velocity.x,s.ball.velocity.y);
    const initial=e.snapshot(),v0=horizontal(initial);
    let v1=NaN, stoppedAt=null, maxRollHeight=0;
    for(let i=1;i<=660;i++){
      const s=e.step(),v=horizontal(s);
      maxRollHeight=Math.max(maxRollHeight,s.ball.position.z);
      if(i===60) v1=v;
      if(stoppedAt===null && v<0.06 && s.nearGround)stoppedAt=i;
      if(i>500)assert.ok(v<0.1,'ball must stay at rest near end, tick '+i+' speed '+v);
    }
    const end=e.snapshot();
    assert.ok(v1<v0-0.35,'grass must visibly reduce ball speed after 1s: '+v0+'→'+v1);
    assert.ok(stoppedAt!==null && stoppedAt<=480,'ball must stop within 8s, got '+stoppedAt);
    assert.ok(end.ball.position.x>0.8 && end.ball.position.x<15,
      'rolling travel must be plausible, x='+end.ball.position.x);
    assert.ok(maxRollHeight<0.4,'rolling input should stay near turf: '+maxRollHeight);
  }finally{e.dispose();}
});

test('grass rolling resistance does not erroneously brake an airborne ball', () => {
  const e=createEngine(RAPIER,{preset:'roll',z:5,vx:6,vy:2,vz:0});
  try{
    const start=e.snapshot().ball.velocity;
    const s=e.step();
    assert.ok(s.ball.position.z>4.9,'ball must still be airborne');
    assert.ok(Math.abs(s.ball.velocity.x-start.x)<0.005,'no ground roll brake in air: vx');
    assert.ok(Math.abs(s.ball.velocity.y-start.y)<0.005,'no ground roll brake in air: vy');
  }finally{e.dispose();}
});

test('grass rolling loss preserves deterministic same-tick replay', () => {
  const input={preset:'roll',seed:'grass-rolling-01',vx:5.5,vy:1.25};
  const a=createEngine(RAPIER,input),b=createEngine(RAPIER,input);
  try{
    for(let tick=1;tick<=480;tick++){
      const x=a.step(),y=b.step();
      if(tick===1||tick%60===0)assert.equal(canonicalSnapshot(x),canonicalSnapshot(y),'rolling tick '+tick);
    }
    assert.ok(Math.hypot(a.snapshot().ball.velocity.x,a.snapshot().ball.velocity.y)<0.1,
      'rolling replay should reach rest within 8s');
  }finally{a.dispose();b.dispose();}
});

test('ME-Z-01 scenario Z measures underside clearance; Rapier Z remains center height',()=>{
  assert.equal(ENGINE_VERSION,'me-01-physics-v4','mass and inertia revision must change canonical replay version');
  assert.equal(normalizeScenario({preset:'roll'}).z,0);
  assert.equal(normalizeScenario({preset:'drop'}).z,3);
  assert.equal(toCenterHeight(0),BALL_RADIUS);
  assert.equal(toGroundClearance(BALL_RADIUS),0);
  assert.equal(toGroundClearance(BALL_RADIUS-0.005),0,'contact penetration cannot display negative ground clearance');
  for(const clearance of [0,0.01,0.5,2,3,5]){
    assert.ok(Math.abs(toGroundClearance(toCenterHeight(clearance))-clearance)<1e-10,
      'clearance must round-trip '+clearance);
  }
  assert.throws(()=>normalizeScenario({preset:'roll',z:-0.001}),/below the surface/);
  const rolling=createEngine(RAPIER,{preset:'roll',z:0});
  const airborne=createEngine(RAPIER,{preset:'drop',z:2});
  try{
    const rs=rolling.snapshot(),as=airborne.snapshot();
    assert.ok(Math.abs(rs.ball.position.z-BALL_RADIUS)<1e-5,'grounded center should be at radius');
    assert.equal(toGroundClearance(rs.ball.position.z),0);
    assert.equal(rs.nearGround,true);
    assert.ok(Math.abs(as.ball.position.z-(2+BALL_RADIUS))<1e-5,'airborne center must add radius once');
    assert.ok(Math.abs(toGroundClearance(as.ball.position.z)-2)<1e-5);
    assert.equal(as.nearGround,false);
  }finally{rolling.dispose();airborne.dispose();}
});

test('ME-PHYS-02 physical ball mass and thin-shell moment of inertia are measured in Rapier',()=>{
  assert.equal(ENGINE_VERSION,'me-01-physics-v4','physics mass and inertia revision must invalidate old replay identity');
  assert.ok(BALL_MASS_KG>=0.410&&BALL_MASS_KG<=0.450,'IFAB legal match-ball mass (kg)');
  assert.equal(BALL_MASS_KG,0.43);
  assert.ok(Math.abs(BALL_INERTIA_KG_M2 - (2/3)*BALL_MASS_KG*BALL_RADIUS**2)<1e-12);
  assert.equal(GROUND_RESTITUTION,0.62);
  assert.equal(BALL_RESTITUTION,0.62);
  const oldDensityMassKg=0.4*(4/3)*Math.PI*BALL_RADIUS**3;
  assert.ok(oldDensityMassKg>0.002 && oldDensityMassKg<0.0025,'old density was ~2.23g, not 430g');
  const e=createEngine(RAPIER,{preset:'bounce'});
  try{
    assert.ok(Math.abs(e.ballProperties.massKg-BALL_MASS_KG)<1e-4,
      'verify ACTUAL Rapier body mass, not just the collider description');
    for(const axis of ['x','y','z'])
      assert.ok(Math.abs(e.ballProperties.principalInertiaKgM2[axis]-BALL_INERTIA_KG_M2)<1e-5,
        'actual Rapier principal angular inertia mismatch '+axis);
    assert.equal(e.scenario.z,BOUNCE_TEST_DROP_HEIGHT_M);
    const center=e.snapshot().ball.position.z;
    assert.ok(Math.abs(center-(BOUNCE_TEST_DROP_HEIGHT_M+BALL_RADIUS))<1e-5);
  }finally{e.dispose();}
});

test('LAB-05 2m drop rebound is finite, loses energy and falls in provisional FIFA-turf reference range',()=>{
  const e=createEngine(RAPIER,{preset:'bounce'});
  const history=[e.snapshot()];
  try{
    for(let i=0;i<420;i++){
      const next=e.step();
      history.push(next);
      for(const value of [...Object.values(next.ball.position),...Object.values(next.ball.velocity)])
        assert.ok(Number.isFinite(value),'nonfinite bounce trajectory at tick '+next.tick);
    }
    const metrics=measureBounceHistory(history);
    assert.ok(metrics.impactCount>=1,'2m falling ball must hit the grass and rebound');
    assert.ok(metrics.firstImpactTimeS>0.45&&metrics.firstImpactTimeS<0.8,
      '2m drop should reach ground after ~0.64s: '+JSON.stringify(metrics));
    assert.ok(metrics.firstReboundHeightM!==null,'must observe first rebound apex');
    assert.ok(metrics.firstReboundHeightM<BOUNCE_TEST_DROP_HEIGHT_M,
      'must not rebound higher than release height');
    assert.ok(metrics.firstReboundHeightM>=FIFA_TURF_QUALITY_PRO_REFERENCE_M.min &&
              metrics.firstReboundHeightM<=FIFA_TURF_QUALITY_PRO_REFERENCE_M.max,
      'first apex outside provisional 2024 artificial-turf reference: '+JSON.stringify(metrics));
    assert.ok(history.every(s=>s.ball.position.z>=BALL_RADIUS-0.045),'no ground tunneling');
    process.stdout.write('ME_PHYS02_BOUNCE '+JSON.stringify(metrics)+'\n');
  }finally{e.dispose();}
});

test('LAB-05 bounce and mass/inertia revision remain deterministic across reset',()=>{
  const a=createEngine(RAPIER,{preset:'bounce',seed:'physics-02-bounce'});
  const b=createEngine(RAPIER,{preset:'bounce',seed:'physics-02-bounce'});
  try{
    for(let tick=1;tick<=420;tick++){
      const left=a.step(),right=b.step();
      if(tick===1||tick%30===0)
        assert.equal(canonicalSnapshot(left),canonicalSnapshot(right),'bounce replay mismatch tick '+tick);
    }
    const restarted=a.reset();
    try {
      for(let tick=1;tick<=420;tick++) restarted.step();
      assert.equal(canonicalSnapshot(restarted.snapshot()),canonicalSnapshot(b.snapshot()));
      assert.deepEqual(restarted.ballProperties,b.ballProperties);
    }finally{restarted.dispose();}
  }finally{a.dispose();b.dispose();}
});


// F1-P #1022: synthetic inputs exercise journal semantics only; native
// integration is separately asserted below and in the real pass LAB.
import {createCanonicalActionRecorder,projectCanonicalCurrentActions,BALL_TOUCH_SETTLE_TICKS} from '../src/canonical-action-recorder.mjs';
import {projectCanonicalLabActions} from '../src/lab-observation.mjs';
test('canonical journal separates contacts, intent, delayed execution and repeat evidence',()=>{
 const r=createCanonicalActionRecorder(),actor='home-10';
 const foot={started:[actor],nativePairedFeet:{[actor]:{started:['left']}}};
 r.observe({tick:1,foot,decisions:[{id:actor,tick:1,kind:'carry-ball',carryPhase:'control',originalCanonicalMover:true,readOnly:true}]});
 assert.equal(r.snapshot().actionCount,0);
 assert.ok(r.snapshot().records.some(x=>x.kind==='contact'));
 assert.ok(r.snapshot().records.some(x=>x.kind==='intent'));
 const touch={id:actor,kind:'carry',source:'native-solver-contact',foot:'left',contactStartTick:1,tick:2,additionalImpulseApplied:false,solverImpulseEstimateNs:.1,carryPhase:'control'};
 r.observe({tick:2,carryEvents:[touch]});
 const a=r.snapshot().actions[0];
 assert.equal(a.type,'CARRY');assert.equal(a.occurrenceTick,1);assert.equal(a.recognitionTick,2);
 assert.equal(a.carryPhase,'control');assert.ok(Object.isFrozen(a));
 assert.equal(r.snapshot(1).actionCount,0);
 r.observe({tick:3,carryEvents:[{...touch,tick:3}]});
 assert.equal(r.snapshot().actionCount,1);assert.equal(r.snapshot().actions[0].recordId,a.recordId);
 assert.equal(r.latest().filter(x=>x.kind==='action').length,0);
 assert.throws(()=>r.observe({tick:5}),/consecutive/);
 assert.throws(()=>r.snapshot(4),/outside/);
});

test('ME01-F S5 a goalkeeper parry is journalled once and only with native hand evidence',()=>{
 const keeperId='away-1',hand={tick:1,kind:'parry',actualPhysicsImpulseApplied:true,nativeExclusiveHandStart:true,actualNativeSolverContact:true};
 const types=highHandAction=>{const r=createCanonicalActionRecorder();
  r.observe({tick:1,keepers:[{tick:1,keeperId,started:false,contactStarted:true,highHandAction}]});
  return r.snapshot().actions.map(a=>a.type);};
 assert.deepEqual(types(hand),['PARRY']);
 for(const key of ['actualPhysicsImpulseApplied','nativeExclusiveHandStart','actualNativeSolverContact'])
  assert.deepEqual(types({...hand,[key]:false}),[]);
});

test('canonical journal deduplicates causal execution, preserves distinct same-tick keeper acts and fails closed on conflict',()=>{
 const r=createCanonicalActionRecorder(),actor='home-10',keeperId='away-1';
 const foot={started:[actor],nativePairedFeet:{[actor]:{started:['right']}}};
 const action={tick:1,playerId:actor,action:'pass',appliedByRapier:true,actualPhysicsImpulseApplied:true};
 r.observe({tick:1,foot,action,reception:{tick:1,actorId:actor,nativeExclusiveShoeStart:true,actualPhysicsImpulseApplied:true},
  keepers:[{tick:1,keeperId,started:true,plan:{kind:'shot'},contactStarted:true,
   highHandAction:{tick:1,kind:'punch',actualPhysicsImpulseApplied:true,nativeExclusiveHandStart:true,actualNativeSolverContact:true}}]});
 assert.deepEqual(r.snapshot().actions.map(a=>a.type).sort(),['DIVE','PUNCH']);
 assert.ok(r.snapshot().records.some(x=>x.kind==='unresolved'&&x.reason==='conflicting-execution-evidence'));
 assert.equal(new Set(r.snapshot().actions.map(a=>a.recordId)).size,2);
});

test('canonical journal identities are session-local and deterministic occurrence keys replay independently',()=>{
 const run=()=>{
  const r=createCanonicalActionRecorder();
  r.observe({tick:1,action:{tick:1,playerId:'home-10',action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:true}});
  r.observe({tick:2,action:{tick:2,playerId:'home-10',action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:false}});
  return r.snapshot();
 };
 const a=run(),b=run();
 assert.equal(a.actionCount,1);assert.equal(b.actionCount,1);
 assert.notEqual(a.sessionId,b.sessionId);assert.notEqual(a.actions[0].recordId,b.actions[0].recordId);
 assert.equal(a.actions[0].occurrenceId,b.actions[0].occurrenceId);
});

test('real ball-only core and reset expose isolated journals without invented actions',()=>{
 const e=createEngine(RAPIER,{preset:'drop'});
 try{
  for(let i=0;i<60;i++)e.step();
  const a=e.canonicalActionJournalSnapshot();
  assert.equal(a.asOfTick,60);assert.equal(a.actionCount,0);assert.deepEqual(a.records,[]);
  const reset=e.reset();
  try{
   assert.notEqual(reset.canonicalActionJournalSnapshot().sessionId,a.sessionId);
   assert.equal(reset.canonicalActionJournalSnapshot().asOfTick,0);
   assert.equal(reset.canonicalActionJournalSnapshot().actionCount,0);
  }finally{reset.dispose();}
 }finally{e.dispose();}
});


test('canonical journal links actual receiving action but never grants pass completion',()=>{
 const r=createCanonicalActionRecorder(),actor='home-10',receiver='home-9';
 r.observe({tick:1,action:{tick:1,playerId:actor,action:'pass',passTarget:{recipientId:receiver},appliedByRapier:true,actualPhysicsImpulseApplied:true}});
 const delivery=r.snapshot().actions[0];
 r.observe({tick:2,reception:{tick:2,actorId:receiver,originalPassTick:1,originalPassActorId:actor,nativeExclusiveShoeStart:true,actualPhysicsImpulseApplied:true}});
 const outcome=r.snapshot().records.find(x=>x.kind==='outcome');
 assert.equal(outcome.actionId,delivery.recordId);assert.equal(outcome.outcome,'receiving-action-observed');
 assert.equal(outcome.officialPassCompleted,false);assert.equal(r.snapshot().actionCount,2);
 assert.equal(r.snapshot(1).records.some(x=>x.kind==='outcome'),false);
});

test('missing original native shoe START does not manufacture delayed Carry evidence',()=>{
 const r=createCanonicalActionRecorder();
 r.observe({tick:1});
 r.observe({tick:2,carryEvents:[{id:'home-10',kind:'carry',source:'native-solver-contact',foot:'left',contactStartTick:1,tick:2,additionalImpulseApplied:false,solverImpulseEstimateNs:.1}]});
 assert.equal(r.snapshot().actionCount,0);
 assert.equal(r.snapshot().records.some(x=>x.kind==='contact'),false);
 assert.ok(r.snapshot().records.some(x=>x.reason==='missing-authenticated-shoe-start'));
});

test('read-side revisions preserve original action identity and historical evidence',()=>{
 const r=createCanonicalActionRecorder();
 r.observe({tick:1,action:{tick:1,playerId:'home-10',action:'pass',appliedByRapier:true,actualPhysicsImpulseApplied:true}});
 const a=r.snapshot().actions[0];
 assert.throws(()=>r.revise({actionId:a.recordId,evidenceId:'unknown',reason:'invalid',type:'SHOT'}),/Evidence-backed/);
 // Synthetic immutable revision records exercise read-side behavior only.
 // No current live native source has retraction authority.
 const revision=Object.freeze({kind:'revision',recordId:'revision-1',actionId:a.recordId,previousRevisionId:null,type:'CROSS',recognitionTick:2});
 const retraction=Object.freeze({kind:'revision',recordId:'revision-2',actionId:a.recordId,previousRevisionId:revision.recordId,invalidated:true,recognitionTick:3});
 assert.equal(projectCanonicalCurrentActions([a,revision])[0].recordId,a.recordId);
 assert.equal(projectCanonicalCurrentActions([a,revision])[0].type,'CROSS');
 assert.equal(projectCanonicalCurrentActions([a,revision,retraction]).length,0);
 assert.equal(a.type,'PASS');assert.equal(r.snapshot().actionCount,1);
});

test('every real ball touch is listed once: inside an executed act or as a non-counting touch',()=>{
 const actor='home-10',keeperId='away-1',ids=[actor,keeperId];
 const run=(frames,ticks=BALL_TOUCH_SETTLE_TICKS+4)=>{
  const r=createCanonicalActionRecorder();
  for(let tick=1;tick<=ticks;tick++)r.observe({tick,...frames[tick]});
  const s=r.snapshot();return {count:s.actionCount,rows:projectCanonicalLabActions(s.records,ids).map(x=>[x.id,x.kind,x.label,x.occurrenceTick,x.recognitionTick])};
 };
 const shoe={started:[actor],nativePairedFeet:{[actor]:{started:['left']}}},late=1+BALL_TOUCH_SETTLE_TICKS;
 assert.deepEqual(run({1:{foot:shoe}}),{count:0,rows:[[actor,'ball-contact','Ball contact · Foot',1,late]]});
 assert.deepEqual(run({1:{body:{torsoBallStarts:[actor]}}}),{count:0,rows:[[actor,'ball-contact','Ball contact · Body',1,late]]});
 // One bounce that also brushes the leg stays one touch.
 assert.equal(run({1:{foot:shoe},3:{body:{lowerLegBallStarts:[actor]}}}).rows.length,1);
 // An executed act owns its own contact, with no second row.
 assert.deepEqual(run({1:{foot:shoe,action:{tick:1,playerId:actor,action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:true}}}).rows.map(x=>x[1]),['shot']);
 // A late catch claims its glove contact; without one it is a parry.
 const glove={tick:1,keeperId,contactStarted:true};
 assert.deepEqual(run({1:{keepers:[glove]}}),{count:0,rows:[[keeperId,'parry','Parry',1,late]]});
 assert.deepEqual(run({1:{keepers:[glove]},12:{keepers:[{tick:12,keeperId,catchState:{active:true,heldSince:1,confirmedTick:12}}]}}).rows.map(x=>x[1]),['catch']);
 // Ball in hand: the keeper's own body is not a new touch.
 assert.deepEqual(run({1:{body:{lowerLegBallStarts:[keeperId]},keepers:[{tick:1,keeperId,catchState:{active:true,heldSince:1}}]}}).rows,[]);
});

test('a listed shot names its recorded type and never guesses an unknown one',()=>{
 const label=r=>projectCanonicalLabActions([{kind:'action',type:'SHOT',actorId:'home-10',recordId:'r',...r}],['home-10'])[0].label;
 for(const [profile,name] of Object.entries({power:'Power',low:'Low',placed:'Placed',chip:'Chip',curled:'Curled','tap-in':'Tap-in'})){
  assert.equal(label({profile}),'Shot · '+name);
  assert.equal(label({profile,firstTime:true}),'Shot · '+name+' · First-time');
 }
 assert.equal(label({profile:null}),'Shot');assert.equal(label({profile:'other'}),'Shot');
 assert.equal(label({profile:'volley',technique:'volley'}),'Shot · Volley');
 assert.equal(label({profile:null,technique:'header'}),'Header · Shot');
});

test('slide, jump, keeper challenge and restart starts are listed immediately but never counted',()=>{
 const actor='home-2',keeperId='away-1',r=createCanonicalActionRecorder();
 const slide={tick:1,startTick:1,started:true,actorId:actor};
 r.observe({tick:1,slides:[slide,slide],body:{aerial:[{tick:1,actorId:actor,jumpStarted:true}]},
  keepers:[{tick:1,keeperId,started:true,plan:{kind:'challenge'}}],restartTake:{tick:1,type:'throw-in',actorId:actor,sameOriginalRapierWorld:true,physicalImpulseApplied:true}});
 r.observe({tick:2,slides:[{...slide,tick:2,started:false}]});
 const s=r.snapshot();
 assert.equal(s.actionCount,0);
 assert.deepEqual(projectCanonicalLabActions(s.records,[actor,keeperId]).map(x=>[x.id,x.label,x.recordKind,x.recognitionTick]).sort(),
  [[keeperId,'Keeper challenge','evidence',1],[actor,'Jump','evidence',1],[actor,'Sliding tackle attempt','evidence',1],[actor,'Throw-in','evidence',1]]);
});

test('keeper release is a separate observed outcome, not another action or SAVE',()=>{
 const r=createCanonicalActionRecorder(),keeperId='home-1';
 r.observe({tick:1,keepers:[{tick:1,keeperId,contactStarted:true}]});
 r.observe({tick:2,keepers:[{tick:2,keeperId,catchState:{active:true,heldSince:1,confirmedTick:2}}]});
 const a=r.snapshot().actions[0];
 r.observe({tick:3,keepers:[{tick:3,keeperId,catchState:{released:true},boundedRelease:{tick:3,confirmedGripTick:2}}]});
 assert.equal(a.type,'CATCH');assert.equal(a.occurrenceTick,1);assert.equal(a.recognitionTick,2);
 const outcome=r.snapshot().records.find(x=>x.kind==='outcome');
 assert.equal(outcome.actionId,a.recordId);assert.equal(outcome.releaseReason,'bounded-release');
 assert.equal(outcome.officialSave,false);assert.equal(r.snapshot().actionCount,1);
});


test('canonical shoulder counts authenticated deliberate contact once per continuous pair, irrespective of success',()=>{
 const r=createCanonicalActionRecorder(),actor='home-10',rival='away-2',pair=[actor,rival].sort().join('|');
 const observe=(tick,{contact=true,intent=true,impact=true,successful=false,ambiguous=false}={})=>{
  const decision=id=>({tick,id,kind:'shoulder-challenge',originalCanonicalMover:true,readOnly:true});
  const witness=(actorId,opponentId)=>({tick,actorId,opponentId,source:'native-rapier-solver-manifold',physicalContact:true,ballImpulseCreated:false,successful});
  r.observe({tick,torsoPairs:contact?[pair]:[],decisions:intent?[decision(actor),...(ambiguous?[decision(rival)]:[])]:[],
   shoulderObservations:impact?[witness(actor,rival),...(ambiguous?[witness(rival,actor)]:[])]:[]});
 };
 observe(1,{intent:false});assert.equal(r.snapshot().actionCount,0);
 observe(2,{contact:false});assert.equal(r.snapshot().actionCount,0);
 observe(3);assert.equal(r.snapshot().actionCount,1);
 const a=r.snapshot().actions[0];assert.equal(a.type,'SHOULDER_CHALLENGE');assert.equal(a.targetId,rival);assert.equal(a.occurrenceTick,3);
 observe(4,{intent:false});observe(5,{successful:true});assert.equal(r.snapshot().actionCount,1);
 observe(6,{contact:false,impact:false});observe(7,{successful:true});assert.equal(r.snapshot().actionCount,2);
 observe(8,{contact:false,impact:false});observe(9,{ambiguous:true});assert.equal(r.snapshot().actionCount,2);
 assert.ok(r.latest().some(x=>x.kind==='unresolved'&&x.reason==='conflicting-execution-evidence'));
 assert.equal(r.snapshot(2).actionCount,0);assert.equal(r.snapshot(5).actionCount,1);
});


test('canonical Block requires deliberate native contact and linked shot; unsuccessful act still counts',()=>{
 const r=createCanonicalActionRecorder(),actor='away-2',shooter='home-10';
 const shotAction=tick=>({tick,playerId:shooter,action:'shot',appliedByRapier:true,actualPhysicsImpulseApplied:true});
 r.observe({tick:1,action:shotAction(1)});
 const shot=r.snapshot().actions[0];
 const observe=(tick,intent,blocked,shotTick=1)=>r.observe({tick,body:{lowerLegBallStarts:[actor]},
  decisions:intent?[{id:actor,tick,kind:'block-shot',originalCanonicalMover:true,readOnly:true}]:[],
  blockObservation:{tick,contactTick:tick,actorId:actor,shotActorId:shooter,shotTick,contactSource:'native-leg-solver',blocked}});
 observe(2,false,true);assert.equal(r.snapshot().actionCount,1);
 observe(3,true,true,2);assert.equal(r.snapshot().actionCount,1);
 observe(4,true,false);const block=r.snapshot().actions.find(a=>a.type==='BLOCK');
 assert.equal(block.shotId,shot.recordId);assert.equal(block.blockResponseObserved,false);
 assert.equal(r.snapshot().records.filter(a=>a.kind==='outcome').length,0);
 r.observe({tick:5,action:shotAction(5)});
 observe(6,true,true,5);assert.equal(r.snapshot().records.filter(a=>a.kind==='outcome'&&a.outcome==='shot-trajectory-response-observed').length,1);
});


test('canonical Carry episodes link confirmed acts without changing action count, preserve as-of and close on interruption',()=>{
 const r=createCanonicalActionRecorder(),actor='home-10',rival='away-2';
 const observe=(tick,{carry=false,purpose=null,geometry=false,interrupted=false,decision=true}={})=>r.observe({tick,
  decisions:decision?[{id:actor,tick,kind:'carry-ball',originalCanonicalMover:true,readOnly:true}]:[],
  foot:interrupted?{active:[rival]}:null,
  shieldGeometry:geometry?[{actorId:actor,opponentId:rival}]:[],
  action:carry?{tick,playerId:actor,action:'carry',appliedByRapier:true,actualPhysicsImpulseApplied:true,
   decisionContext:{nativeCarryTouch:{fromLiveOpponent:!!purpose,opponentId:rival,shieldingIntent:purpose==='SHIELDING',bypassSide:purpose==='DRIBBLE'?1:0}}}:null});
 observe(1);assert.equal(r.snapshot().episodes.length,0);
 observe(2,{carry:true,purpose:'DRIBBLE'});assert.equal(r.snapshot().actionCount,1);
 observe(3,{carry:true,purpose:'DRIBBLE'});assert.equal(r.snapshot().actionCount,2);
 const dribble=r.snapshot().episodes.find(e=>e.type==='DRIBBLE');assert.equal(dribble.actionIds.length,2);assert.equal(dribble.counting,false);
 observe(4,{carry:true,purpose:'SHIELDING',geometry:true});assert.equal(r.snapshot().actionCount,3);
 observe(5,{geometry:true});assert.equal(r.snapshot().actionCount,3);
 const shield=r.snapshot().episodes.find(e=>e.type==='SHIELDING');assert.equal(shield.actionIds.length,1);assert.equal(shield.endTick,null);
 observe(6,{interrupted:true});assert.equal(r.snapshot().episodes.find(e=>e.type==='SHIELDING').endTick,6);
 assert.equal(r.snapshot().episodes.find(e=>e.type==='CONDUCTION').actionIds.length,3);
 assert.equal(r.snapshot(3).episodes.find(e=>e.type==='DRIBBLE').endTick,null);
 assert.equal(r.snapshot(3).episodes.some(e=>e.type==='SHIELDING'),false);
 observe(7,{carry:true,purpose:'SHIELDING'});assert.equal(r.snapshot().episodes.filter(e=>e.type==='SHIELDING').length,1);
 assert.equal(r.snapshot().actionCount,4);
});


test('touch-free Shielding requires the actual selected waypoint and physical geometry; no Carry or action is fabricated',()=>{
 const r=createCanonicalActionRecorder(),actor='home-10',rival='away-2';
 const observe=(tick,{selected=true,geometry=true,competing=false,stale=false}={})=>r.observe({tick,
  decisions:[{id:actor,tick,kind:'carry-ball',originalCanonicalMover:true,readOnly:true,...(selected?{shieldingWaypoint:{tick:stale?tick-1:tick,actorId:actor,opponentId:rival,source:'selected-native-shielding-waypoint'}}:{})}],
  shieldGeometry:geometry?[{actorId:actor,opponentId:rival}]:[],foot:competing?{active:[rival]}:null});
 observe(1,{selected:false});observe(2,{geometry:false});observe(3,{competing:true});observe(4,{stale:true});
 assert.equal(r.snapshot().episodes.length,0);
 observe(5);observe(6);assert.equal(r.snapshot().actionCount,0);
 const ep=r.snapshot().episodes[0];assert.equal(ep.type,'SHIELDING');assert.equal(ep.startTick,5);assert.equal(ep.actionIds.length,0);assert.equal(ep.evidenceIds.length,1);assert.equal(ep.endTick,null);
 assert.equal(r.snapshot(4).episodes.length,0);
 observe(7,{geometry:false});assert.equal(r.snapshot().episodes[0].endTick,7);
 observe(8);assert.equal(r.snapshot().episodes.length,2);assert.equal(r.snapshot().actionCount,0);
});
