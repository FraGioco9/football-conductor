// SE-03C: historical DEV surface. Explicit compatibility consumer of
// existing adapters; never a dependency of the modern descriptor or tick.
// This preserves historical runner behavior, not a frozen physics version.
import {FIXED_DT} from './core.mjs';
import {createControlledActionLab,resolveInlineActionLabOptions} from './action-labs.mjs';
import {createControlledMovementLab} from './movement-labs.mjs';
import {ACTION_LAB_SCENARIOS} from './action-lab-scenarios.mjs';
import {SMALL_SIDED_LAB_SCENARIOS,AERIAL_LAB_SCENARIOS} from './small-sided-lab-scenarios.mjs';
import {MOVEMENT_LAB_SCENARIOS} from './movement-lab-scenarios.mjs';
import {LAB_SHOT_PROFILES,LAB_SHOT_LABELS} from './lab-shot-calibration.mjs';
import {SOLO_CARRY_PHASES} from './solo-carry-phases.mjs';
import {uniformSoloCarryAttributes} from './solo-carry-attribute-calibration.mjs';
import {drawPitchMarkings} from './pitch-markings.mjs';
export const ARCHIVE_LAB_GROUPS=Object.freeze(([
  ['Carry phases',[
   ['action:carry-solo:control','Carry · Control'],
   ['action:carry-solo:moderate','Carry · Moderate'],
   ['action:carry-solo:sprint','Carry · Sprint']
  ]],
  ['Passing',[
   ['action:pass-pair','Pass · Ground'],
   ['action:cross-pair','Cross · Lofted']
  ]],
  ['Shooting',[
   ...LAB_SHOT_PROFILES.map(profile=>[profile==='power'?'action:shot-solo':'action:shot-solo:'+profile,'Shot · '+LAB_SHOT_LABELS[profile]]),
   ...LAB_SHOT_PROFILES.map(profile=>['action:shot-solo:'+profile+':first-time','First-time · '+LAB_SHOT_LABELS[profile]])
  ]],
  ['Small-sided situations',[
   ['action:keeper-1v1','1v1 · goalkeeper'],
   ['action:overload-2v1','2v1 · attack and defend'],
   ['action:duel-3v3','3v3 · team decisions']
  ]]
 ]).map(([name,entries])=>
 Object.freeze([name,Object.freeze(entries.map(entry=>Object.freeze(entry)))])));
const archiveSelections=new Set(ARCHIVE_LAB_GROUPS.flatMap(([,choices])=>choices.map(([key])=>key)));
const archiveScenes=new WeakSet();
export function describeArchiveInlineScene(selection){
 if(!archiveSelections.has(selection))throw new RangeError('Unknown Archive inline scenario');
 const [kind,id,profile=null,mode=null]=selection.split(':');
 const scene=Object.freeze({kind,id,
  soloCarryLockedPhase:id==='carry-solo'&&SOLO_CARRY_PHASES.includes(profile)?profile:null,
  carryMovementLab:null,shotProfile:id==='shot-solo'?(profile??'power'):null,
  firstTimeShot:mode==='first-time',duelTackleProfile:'mixed',movingGroundReceiver:false,selection});
 archiveScenes.add(scene);
 return scene;
}
export function createArchiveInlineSession(RAPIER,scene,{side='home',variantIndex=0,carryRating=50}={}){
 if(!archiveScenes.has(scene))throw new TypeError('Validated Archive inline scene required');
 const {id}=scene;
 return createControlledActionLab(RAPIER,id,{shotSide:side,variantIndex,
  shotProfile:scene.shotProfile??'power',firstTimeShot:scene.firstTimeShot===true,movingGroundReceiver:false,
  ...resolveInlineActionLabOptions(id,{archiveMode:true,duelTackleProfile:scene.duelTackleProfile}),
  carryRunwayStart:id==='carry-solo',bodyRelativeCarryStance:false,nativeSoleBrakeTrial:false,
  soloCarryLockedPhase:scene.soloCarryLockedPhase,
  soloCarryPlayerAttributes:scene.soloCarryLockedPhase?uniformSoloCarryAttributes(carryRating):null});
}

const label=id=>id.replace('home-','Home #').replace('away-','Away #');
const number=n=>Number(n).toFixed(2);

// The UI is mounted once, no duplicated buttons or AI panels per action.
export function mountControlledActionLabs({getRapier,onOpen,onClose}){
 const by=id=>document.getElementById(id);
 const dialog=by('action-labs-dialog'),select=by('action-labs-choice');
 const shotSide=by('action-labs-shot-side'),
  shotSideLabel=by('action-labs-shot-side-label'),
  shotLaneChoice=by('action-labs-shot-lane'),
  shotLaneLabel=by('action-labs-shot-lane-label'),
  controlSceneChoice=by('action-labs-control-scene'),
  controlSceneLabel=by('action-labs-control-scene-label'),
  challengeSceneChoice=by('action-labs-challenge-scene'),
  challengeSceneLabel=by('action-labs-challenge-scene-label');
 const canvas=by('action-labs-pitch'),status=by('action-labs-status');
 const summary=by('action-labs-readout'),description=by('action-labs-description');
 const go=by('action-labs-play'),pause=by('action-labs-pause');
 const step=by('action-labs-step'),reset=by('action-labs-reset');
 if(!dialog||!select||!shotSide||!shotSideLabel||!shotLaneChoice||
    !shotLaneLabel||!controlSceneChoice||!controlSceneLabel||
    !challengeSceneChoice||!challengeSceneLabel||
    !canvas||!status||!summary||!description||
    !go||!pause||!step||!reset||
    !by('action-labs-open')||!by('action-labs-close'))
  throw new Error('Action LAB controls are missing');
 const all=[...ACTION_LAB_SCENARIOS,...SMALL_SIDED_LAB_SCENARIOS,...AERIAL_LAB_SCENARIOS];
 if(select.options.length!==all.length||
    all.some((s,i)=>select.options[i].value!==s.id))
  throw new Error('Action LAB menu must match the single scenario catalog');
 let session=null,playing=false,lastTime=0,accumulator=0;
 let trail=[];
 function stop(){playing=false;go.disabled=false;pause.disabled=true;}
 function draw(frame){
  const ctx=canvas.getContext('2d');
  const {X,Y}=drawPitchMarkings(ctx,canvas.width,canvas.height);
  ctx.beginPath();
  for(let i=0;i<trail.length;i++){
   const p=trail[i];
   if(!i)ctx.moveTo(X(p.x),Y(p.y));else ctx.lineTo(X(p.x),Y(p.y));
  }
  ctx.lineWidth=2.2;ctx.strokeStyle='#ffdf88';ctx.stroke();
  const selected=new Set(session.focus);
  for(const p of frame.players){
   if(!selected.has(p.id))continue; // keep the controlled scenario compact
   ctx.beginPath();ctx.arc(X(p.x),Y(p.y),8,0,Math.PI*2);
   ctx.fillStyle=p.team==='home'?'#a8dfff':'#ffb39a';
   ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='#173b33';ctx.stroke();
   ctx.fillStyle='#102d2e';ctx.textAlign='center';
   ctx.textBaseline='middle';ctx.font='bold 9px system-ui';
   ctx.fillText(p.id.split('-')[1],X(p.x),Y(p.y));
  }
  const p=frame.ball.position;
  ctx.beginPath();ctx.arc(X(p.x),Y(p.y),7.5,0,Math.PI*2);
  ctx.fillStyle='#ffffff';ctx.fill();ctx.strokeStyle='#142b2a';
  ctx.lineWidth=2;ctx.stroke();
 }
 function render(){
  if(!session)return;
  const snap=session.snapshot();
  const ball=snap.ball.position;
  draw(snap);
  summary.textContent='Tick '+snap.physicsTick+' · '+
   number(snap.timeS)+' s · Ball ('+[ball.x,ball.y,ball.z].map(number).join(', ')+
   ') m · Real shoe STARTs '+snap.starts.length+' · Witnesses '+snap.eventCount+
   (snap.matchTimeline?
    ' · B06 '+snap.matchTimeline.clock.label+
    ' · LAB '+snap.matchTimeline.provisionalScore.home+
    '–'+snap.matchTimeline.provisionalScore.away+
    ' · match events '+snap.matchTimeline.matchEventCount+
    (snap.matchTimeline.outstandingDeadBall?' · dead ball pending':'')+
    ' · unofficial':'')+
   (snap.decisionEvidence.current.kind!=='none'?
    ' · Physical candidate '+snap.decisionEvidence.current.kind:'')+
   (snap.physicalFirstTouch?
    ' · Real first-touch cushion '+number(Math.hypot(
     snap.physicalFirstTouch.impulseNs.x,
     snap.physicalFirstTouch.impulseNs.y))+' Ns'+
    ' · pressure '+number(snap.physicalFirstTouch.measuredNearestOpponentM)+' m':'')+
   (snap.physicalReceiverChoice?
    ' · Native choice '+(snap.physicalReceiverChoice.physicalImpulseAllowed?
     'release existing clearance':'hold / no new impulse')+
    ' · defender '+number(snap.physicalReceiverChoice.nearestRealDefenderM)+' m':'')+
   (snap.postDeferContinuity?.active?
    ' · M28 physical follow-through '+snap.postDeferContinuity.active.observedTicks+
    '/120 ticks · ball gap '+
    number(snap.postDeferContinuity.active.lastActualBallGapM)+' m':
    snap.postDeferContinuity?.latestCompleted?
    ' · M28 measured '+snap.postDeferContinuity.latestCompleted.observedTicks+
    ' native ticks · no official possession':'')+
   (snap.physicalControlEvidence?.active?
    ' · M29 native pair '+snap.physicalControlEvidence.active.realActivePairTicks+
    ' ticks · recontacts '+
    snap.physicalControlEvidence.active.genuineReleaseThenRecontact:
    snap.physicalControlEvidence?.latestCompleted?
    ' · M29 '+snap.physicalControlEvidence.latestCompleted.physicalSequenceClassification+
    ' · official control unconfirmed':'')+
   (snap.realReleaseSequence?.active?
     ' · M30 real shoe release '+(snap.realReleaseSequence.active.genuineNativeReleaseObserved?
       'observed':'pending')+' · recontact '+
       (snap.realReleaseSequence.active.genuineNativeRecontactAfterRelease?'yes':'no'):
     snap.realReleaseSequence?.latestCompleted?
      ' · M30 '+snap.realReleaseSequence.latestCompleted.endReason+
      ' · official control unconfirmed':'')+
   (snap.goalkeeperDiveIntentTicks?
    ' · Keeper lateral dive approach '+snap.goalkeeperDiveIntentTicks+
    ' original 60Hz ticks · no confirmed save':'')+
   (snap.baseFootworkAudit?.trap?
    ' · B04 native TRAP tick '+snap.baseFootworkAudit.trap.tick:
    '')+
   (snap.baseFootworkAudit?.dribbleAttempt?
    ' · B04 physical DRIBBLE push tick '+
     snap.baseFootworkAudit.dribbleAttempt.tick:'')+
   (snap.baseFootworkAudit?.release?
    ' · actual shoe release '+snap.baseFootworkAudit.release.actualShoeEndTick+
    ' and independent recontact '+
     snap.baseFootworkAudit.release.actualShoeRecontactTick:'')+
   (snap.b05bTake?
    ' · B05b '+snap.b05bTake.type.toUpperCase()+
    ' physical attempt by '+snap.b05bTake.actorId+
    ' tick '+snap.b05bTake.tick+
    (snap.b05bTake.originalNativeShoeStart?
     ' · real set-piece native shoe START':
     ' · provisional unmodelled hand release'):'')+
   (snap.b05bOutKick?
    ' · native outbound shoe kick '+snap.b05bOutKick.actorId+
    ' tick '+snap.b05bOutKick.tick:'')+
   (snap.refereeEvidence?.lastEvent?
    ' · B05 '+snap.refereeEvidence.lastEvent.kind.toUpperCase()+
    (snap.refereeEvidence.lastEvent.scoringTeam?
     ' scoring '+snap.refereeEvidence.lastEvent.scoringTeam.toUpperCase():'')+
    ' · '+snap.refereeEvidence.lastEvent.restart.type.toUpperCase()+
    (snap.physicalRestart?' · same Rapier ball physically restarted':
     ' · no invented last touch'):'')+
   (snap.realBallReachM32?.activeTicks?
    ' · M32 real challenger direct-ball pursuit '+
    snap.realBallReachM32.activeTicks+' native ticks':
    '')+
   (snap.realOpponentContest?.active?
    ' · M31 real opponent shoe '+(snap.realOpponentContest.active.opposingShoeContactIsNative?
     'START tick '+snap.realOpponentContest.active.firstOpposingNativeShoeStartTick:
     'not observed')+
    ' · defender-ball '+number(snap.realOpponentContest.active.minimumRealOpponentToBallGapM)+' m':
   snap.realOpponentContest?.latestCompleted?
    ' · M31 '+snap.realOpponentContest.latestCompleted.classification+
    ' · NO official possession':'')+
   (snap.pressureEvidence?.active?
    ' · Live defender '+number(snap.pressureEvidence.active.lastRealOpponentGapM)+
    ' m · ball gap '+number(snap.pressureEvidence.active.finalBallGapM)+
    ' m · genuine recontacts '+
    snap.pressureEvidence.active.genuineSameReceiverRecontacts:
    snap.pressureEvidence?.completed?
    ' · Defended observation '+snap.pressureEvidence.completed.observedTicks+
    ' ticks · closest opponent '+
    number(snap.pressureEvidence.completed.minimumRealOpponentGapM)+' m'+
    ' · genuine recontacts '+
    snap.pressureEvidence.completed.genuineSameReceiverRecontacts+
    (snap.pressureEvidence.completed.subsequentPhysicalAction?
     ' · next action '+snap.pressureEvidence.completed.subsequentPhysicalAction.action:
     ''):'')+
   (snap.contactContinuity.active?
    ' · Post-contact '+snap.contactContinuity.active.observedTicks+
    '/60 actual ticks · ball travel '+
    number(snap.contactContinuity.active.cumulativeBallTravelXYM)+' m':
    snap.contactContinuity.latestCompleted?
    ' · Last post-contact: '+
    snap.contactContinuity.latestCompleted.observedTicks+
    ' measured ticks · no proven control':'')+
   (snap.shotFlight?' · '+(snap.shotFlight.actionType??'shot').toUpperCase()+' '+snap.shotFlight.team.toUpperCase()+
    ' · 3D path '+number(snap.shotFlight.path3DM)+' m'+
    ' · peak centre Z '+number(snap.shotFlight.maxCenterZM)+' m':'')+
   (snap.blockedShotObservation?' · All three SHOT lanes blocked':'')+
   (session.spec.goal==='control'&&snap.priorRealPass?
    ' · Physical PASS tick '+snap.priorRealPass.tick+
    ' → intended '+label(snap.priorRealPass.recipientId):'')+
   (snap.receivingContact?' · Real receiving shoe START tick '+
    snap.receivingContact.tick:'')+
   (snap.firstOpposingShoe?' · Opposing shoe START tick '+
    snap.firstOpposingShoe.tick+' · no verified reception':'')+
   (snap.carryTrace?' · CARRY '+snap.carryTrace.team.toUpperCase()+
    ' · observed ground path '+number(snap.carryTrace.path2DM)+' m':'');
  if(session.spec.mode==='situation'&&snap.refereeEvidence?.lastEvent){
   const event=snap.refereeEvidence.lastEvent;
   status.textContent='Real '+event.kind.toUpperCase()+
    ' from original Rapier ball at tick '+event.tick+
    ' · provisional '+snap.matchTimeline.provisionalScore.home+
    '–'+snap.matchTimeline.provisionalScore.away+
    ' · no official match result or unverified possession.';
  }else if(session.spec.mode==='situation'&&snap.action){
   status.textContent='Observed '+snap.action.team.toUpperCase()+' '+
    snap.action.action.toUpperCase()+' · genuine original Rapier shoe START '+
    'and impulse. No guaranteed pass, tackle, save or goal.';
  }else if(session.spec.mode==='referee'&&snap.b05bTake){
   const t=snap.b05bTake;
   status.textContent=t.originalNativeShoeStart?
    'B05b physical '+t.type.toUpperCase()+
    ' attempt: genuine independent original #9 Rapier shoe START and applied same-ball kick. No official result or possession.':
    'B05b provisional THROW-IN: current original #9 near the verified spot, physical same-ball launch. No native hand collider or legally confirmed throw.';
  }else if(session.spec.mode==='referee'&&snap.refereeEvidence?.lastEvent){
   const e=snap.refereeEvidence.lastEvent;
   status.textContent=e.provisionalGoalScored?
    'Observed genuine full-ball GOAL crossing ('+
      e.scoringTeam.toUpperCase()+
      '); original Rapier ball restarted with KICKOFF. No official match result.':
    e.restart.ready?
    'Observed genuine full-ball '+e.kind+' exit. Physical '+
     e.restart.type+' for '+e.restart.team+
     ' on the same Rapier ball.':
    'Observed genuine full-ball '+e.kind+
     ' exit. Last shoe touch unknown: '+e.restart.type+
     '; do not invent THROW-IN, CORNER or GOAL KICK ownership.';
  }else if(session.spec.id==='trap'&&snap.baseFootworkAudit?.trap){
   status.textContent='Verified '+snap.controlSide.toUpperCase()+' TRAP physical attempt: genuine separate receiving shoe START + Rapier cushioning impulse. No official control or possession.';
  }else if(session.spec.id==='dribble'&&snap.baseFootworkAudit?.release){
   status.textContent='Verified DRIBBLE physical sequence: original trap, second native shoe START with Rapier ball push, shoe END and independent recontact. No completed dribble or possession.';
  }else if(session.spec.id==='dribble'&&snap.baseFootworkAudit?.dribbleAttempt){
   status.textContent='Verified DRIBBLE physical attempt: original receiver cushioning and new native shoe START + real ball push; release/recontact pending. No possession.';
  }else if(snap.realOpponentContest?.latestCompleted?.opposingShoeContactIsNative){
   const e=snap.realOpponentContest.latestCompleted;
   status.textContent='M31: genuine opponent '+e.firstOpposingNativeShoeStartPlayerId+
    ' shoe-ball START tick '+e.firstOpposingNativeShoeStartTick+
    ' verified by native Rapier; NOT a proven tackle/interception/possession.';
  }else if(snap.realReleaseSequence?.latestCompleted?.sourceVerifiedSequence){
   const seq=snap.realReleaseSequence.latestCompleted;
   status.textContent='M30 observed: real shoe END tick '+seq.firstTrueShoeEndTick+
    ' and independent exclusive START tick '+seq.firstTrueSubsequentShoeStartTick+
    '; original action '+(seq.actualActionAfterTap?.action??'none')+
    '. No official dribble, control or possession.';
  }else if(snap.physicalReceiverTap){
   status.textContent='M30: real bounded second-shoe Rapier tap; watch native END/START. No possession awarded.';
  }else if(snap.physicalReceiverChoice){
   status.textContent='Research: genuine second shoe START → '+
    (snap.physicalReceiverChoice.physicalImpulseAllowed?
     'original clearance applied under observed pressure.':
     'clearance deferred without any new impulse.')+
    ' No official control or possession.';
  }else if(snap.physicalFirstTouch){
   status.textContent='Research: real receiving shoe START → bounded physical first-touch impulse; ball control and possession NOT confirmed.';
  }else if(snap.shotFlight?.observed3DFlight){
   status.textContent='Verified '+snap.shotFlight.team.toUpperCase()+
    ' '+(snap.shotFlight.actionType??'shot').toUpperCase()+
    ': exclusive shoe START + real Rapier impulse; observed 3D flight ('+
    snap.shotFlight.samples+' physical samples). '+
    (['tackle','interception'].includes(snap.shotFlight.actionType)?
     'No recovery, tackle win or interception confirmed.':
     'No goal awarded.');
  }else if(snap.carryTrace?.observedGroundMotion){
   status.textContent='Verified '+snap.carryTrace.team.toUpperCase()+
    ' CARRY: exclusive real Rapier shoe START and original ground-touch impulse; observed '+
    number(snap.carryTrace.path2DM)+' m ball motion. Dribble and possession unconfirmed.';
  }else if(snap.blockedShotObservation){
   status.textContent='Observed: genuine '+snap.shotSide.toUpperCase()+
    ' shoe START; original policy finds no open SHOT lane. No shot or goal awarded.';
  }else if(snap.evidence.witnessed){
   const kind=session.spec.goal;
   status.textContent=['tackle','interception'].includes(kind)?
    'Verified: original defender real Rapier shoe START + '+kind.toUpperCase()+
    ' impulse; no possession or recovery confirmed.':
    kind==='save'?
    'Verified: genuine Rapier keeper shoe START + SAVE parry impulse; not a confirmed save.':
    kind==='cross'?
    'Verified: genuine Rapier shoe START + lofted CROSS impulse; no completed cross or goal.':
    kind==='shot'?
    'Verified: genuine Rapier shoe START + SHOT impulse. No goal awarded.':
    kind==='pass'?
     'Verified: genuine Rapier shoe START + PASS impulse. Reception not assumed.':
    kind==='carry'?
     'Verified: genuine Rapier shoe START + CARRY impulse. Dribble unconfirmed.':
    kind==='control'?
     'Observed: separate teammate shoe-ball contact after real pass. No official possession.':
     'Observed: actual '+snap.challengeSide.toUpperCase()+
      ' shoe-ball START; no successful tackle or interception claimed.';
  }else if(session.spec.goal==='control'&&snap.receivingContact){
   status.textContent='Observed: separate teammate shoe-ball contact after real pass. No official possession.';
  }else if(session.spec.goal==='control'&&snap.firstOpposingShoe){
   status.textContent='Observed: genuine '+label(snap.firstOpposingShoe.playerId)+
    ' shoe-ball START before intended '+label(snap.priorRealPass.recipientId)+
    '. No verified reception, tackle or interception.';
  }else if(session.spec.goal==='control'&&snap.priorRealPass){
   status.textContent='Observed: genuine '+label(snap.priorRealPass.playerId)+
    ' PASS; awaiting authentic '+label(snap.priorRealPass.recipientId)+
    ' shoe-ball START. No possession awarded.';
  }else if(snap.eventCount===0&&snap.physicsTick>0){
   status.textContent='No '+session.spec.goal+
    ' witness yet · physical tick '+snap.physicsTick+
    '. No outcome is granted without genuine Rapier evidence.';
  }
 }
 function advance(){
  // A dead-ball state with unknown legal restart owner is NOT live play.
  // Leave the last genuine full-ball crossing on screen; otherwise Rapier
  // continues falling past the finite grass after play has stopped.
  if((session.spec.mode==='referee'||session.spec.mode==='situation')&&
     session.snapshot().refereeEvidence?.lastEvent&&
     !session.snapshot().refereeEvidence?.restartApplied)return;
  const f=session.step();const p=f.ball.position;
  trail.push({x:p.x,y:p.y});
  if(trail.length>450)trail.shift();
  render();
  if((session.spec.mode==='referee'||session.spec.mode==='situation')&&
     f.refereeEvidence?.lastEvent&&!f.refereeEvidence.restartApplied){
   stop();go.disabled=true;step.disabled=true;
  }
 }
 function resetSession(){
  stop();step.disabled=false;if(session)session.dispose();
  shotSideLabel.hidden=!(['shot','cross','save','tackle','interception','trap','dribble','goal','touchline','goal-line-out','throw-in','corner','goal-kick','carry','challenge'].includes(select.value)||
    [...SMALL_SIDED_LAB_SCENARIOS,...AERIAL_LAB_SCENARIOS].some(x=>x.id===select.value));
  shotLaneLabel.hidden=select.value!=='shot';
  controlSceneLabel.hidden=select.value!=='control';
  challengeSceneLabel.hidden=select.value!=='challenge';
  by('action-labs-title').textContent=select.selectedOptions[0].textContent.trim();
  session=createControlledActionLab(getRapier(),select.value,{
   // Hidden original research comparator, not a selectable gameplay LAB.
   archiveObstacleCompatibility:true,
   historicalEvidenceBaseline:![...SMALL_SIDED_LAB_SCENARIOS,...AERIAL_LAB_SCENARIOS].some(x=>x.id===select.value),
   shotSide:(['shot','cross','save','tackle','interception','trap','dribble','goal','touchline','goal-line-out','throw-in','corner','goal-kick'].includes(select.value)||
    [...SMALL_SIDED_LAB_SCENARIOS,...AERIAL_LAB_SCENARIOS].some(x=>x.id===select.value))?shotSide.value:'home',
   shotLane:select.value==='shot'?shotLaneChoice.value:'open',
   carrySide:select.value==='carry'?shotSide.value:'home',
   controlScene:select.value==='control'?controlSceneChoice.value:'receive',
   challengeSide:select.value==='challenge'?shotSide.value:'away',
   challengeScene:select.value==='challenge'?challengeSceneChoice.value:'contact'
  });
  trail=[{x:session.snapshot().ball.position.x,
   y:session.snapshot().ball.position.y}];
  description.textContent=session.spec.mode==='situation'?
   session.spec.description+' Only selected participants have real Rapier shoe colliders; the other canonical identities remain for motion validation. No 11v11 match or official result.':
   ['throw-in','corner','goal-kick'].includes(select.value)?
    'B05b original native outbound shoe START, real full-ball exit and assigned restart. CORNER/GOAL KICK require a second genuine #9 shoe START to kick; THROW-IN uses an explicitly provisional same-ball hand-release proxy without simulated hands. No official result or possession.':
    session.spec.mode==='referee'?
    'B05 native 105×68m field referee: actual consecutive Rapier ball crossing, genuine last-shoe attribution or unresolved ownership; original same-world KICKOFF on a scored goal. No official competition result.':
    ['trap','dribble'].includes(select.value)?
    'B04 basic physical '+select.value.toUpperCase()+
    ': original pass and native receiving shoe cushion'+
    (select.value==='dribble'?
    ', second independent shoe START and real ball tap / physical recontact':
    '')+'. Attempts only, no completed reception, dribble or possession.':
    ['tackle','interception'].includes(select.value)?
    'B03 defensive attempt: the original #7 meets a real nearby opponent and an observed live ball. Only a genuine exclusive Rapier shoe START allows a deflection. No official recovery, possession, completed interception or successful tackle.':
    select.value==='save'?
    'B02 basic goalkeeper approach: the canonical keeper moves laterally from the actual incoming ball velocity; only a real exclusive native shoe START can produce a single Rapier parry impulse. No airborne dive, catch or successful save is assumed.':
    session.shotLane==='blocked'?
   'An opposing defender obstructs all goal-mouth lanes before tick zero. Observe real contact, never a fabricated SHOT.':
   session.controlScene==='receive-challenge'?
    'M32 research: original defender #7 uses the current REAL ball as its pursuit target only after authenticated M30 tap; same canonical 60Hz acceleration, turning, player separation and Rapier shoe collision apply; never infer a tackle or possession.':
    session.controlScene==='receive-contest'?
    'M31 research: original pre-start defender closer to the REAL receiver; native shoe-ball START required to claim a direct challenge. No tackle or possession awarded.':
    session.controlScene==='receive-release'?
    'M30 research: after genuine second shoe START, apply one bounded real Rapier tap and measure physical release/recontact; no dribble or possession awarded.':
    session.controlScene==='receive-pressure-decide'?
   'M27 research: the actual nearby defender affects the original receiver second-touch decision; real clearance or hold only, no automatic possession.':
   session.controlScene==='receive-decide'?
   'M27 research: real second-touch original clearance can be deferred if the original ball remains nearby and no defender is close. No automatic possession.':
   session.controlScene==='receive-pressure'?
   'M26 research: one pre-start real opposing midfielder presses the original receiver. Every shoe START, ball gap, and defender distance is measured from autonomous Rapier play. No fake control or possession.':
   session.controlScene==='receive-cushion'?
   'M25 genuine first-touch: compare original receiving contact with a single bounded Rapier cushioning impulse. Only native shoe START authorizes the attempt; no possession is awarded.':
   session.controlScene==='opponent-first'?
   'A true long PASS targets HOME #9. AWAY #7 approaches only after that physical PASS; observe the opposing shoe first, without awarding an interception, tackle or reception.':
   session.challengeScene==='no-contact'?
   'Ball starts far from all 22 canonical shoes. Observe a physically empty contact timeline; do not manufacture action, interception or possession.':
   session.spec.description;
  status.textContent='Ready · '+session.spec.title+
   ' · Play to observe genuine Rapier events; no result is pre-awarded.';
  accumulator=0;lastTime=0;render();
 }
 function loop(now){
  if(!dialog.open)return;
  if(playing&&session){
   if(lastTime){
    accumulator+=Math.min((now-lastTime)/1000,0.08);
    let iterations=0;
    while(accumulator>=FIXED_DT&&iterations<12){
     advance();accumulator-=FIXED_DT;iterations++;
    }
    if(iterations===12)accumulator=0;
   }
  }
  lastTime=now;requestAnimationFrame(loop);
 }
 const open=by('action-labs-open'),close=by('action-labs-close');
 open.addEventListener('click',()=>{
  if(!getRapier())return;
  onOpen();dialog.showModal();
  try{resetSession();requestAnimationFrame(loop);}
  catch(e){status.textContent='Cannot start: '+e.message;stop();}
 });
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  stop();if(session){session.dispose();session=null;}
  trail=[];onClose();
 });
 shotSide.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 shotLaneChoice.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 controlSceneChoice.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 challengeSceneChoice.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 select.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 go.addEventListener('click',()=>{playing=true;go.disabled=true;pause.disabled=false;});
 pause.addEventListener('click',stop);
 step.addEventListener('click',()=>{stop();try{advance();}
  catch(e){status.textContent=e.message;}});
 reset.addEventListener('click',()=>{try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 stop();
 return Object.freeze({isOpen:()=>dialog.open});
}



const two=n=>n.toFixed(2);
const encounterOrOff=id=>['body-encounter','body-encounter-off',
 'shared-contacts','shared-contacts-off'].includes(id);
const pressureSceneLabel=id=>id==='pressure-support'||id==='pressure-neutral';
const opposingConvergenceLabel=id=>id==='opposing-convergence'||
 id==='opposing-convergence-off';
const opposingFeedbackLabel=id=>id==='opposing-feedback'||
 id==='opposing-feedback-off';

export function mountControlledMovementLabs({getRapier,onOpen,onClose}){
 const by=id=>document.getElementById(id);
 const dialog=by('movement-labs-dialog'),
  open=by('movement-labs-open'),close=by('movement-labs-close'),
  choice=by('movement-labs-choice'),side=by('movement-labs-side'),
  canvas=by('movement-labs-pitch'),status=by('movement-labs-status'),
  readout=by('movement-labs-readout'),description=by('movement-labs-description'),
  play=by('movement-labs-play'),pause=by('movement-labs-pause'),
  step=by('movement-labs-step'),reset=by('movement-labs-reset');
 if([dialog,open,close,choice,side,canvas,status,readout,description,
  play,pause,step,reset].some(x=>!x))
  throw new Error('Movement LAB controls are missing');
 if(choice.options.length!==MOVEMENT_LAB_SCENARIOS.length||
    MOVEMENT_LAB_SCENARIOS.some((s,i)=>choice.options[i].value!==s.id))
  throw new Error('Movement menu must match the source catalog');
 let session=null,playing=false,lastTime=0,accumulator=0;
 function stop(){playing=false;play.disabled=false;pause.disabled=true;}
 function draw(frame){
  const ctx=canvas.getContext('2d');
  const {X,Y}=drawPitchMarkings(ctx,canvas.width,canvas.height);
  for(const p of frame.players){
   const selected=p.id===frame.focusId;
   const actualOpponent=frame.scenarioId==='opponent-contact'&&
    p.id===frame.readout.contestedOpponentId;
   ctx.beginPath();ctx.arc(X(p.x),Y(p.y),selected?8:4,0,2*Math.PI);
   ctx.fillStyle=p.team==='home'?'#a8dfff':'#ffb39a';ctx.fill();
   if(actualOpponent){
    ctx.lineWidth=2;ctx.strokeStyle='#ffffff';ctx.stroke();
    ctx.beginPath();ctx.arc(X(p.x),Y(p.y),11,0,Math.PI*2);
    ctx.strokeStyle='#ffb39a';ctx.stroke();
   }
   if(selected){
    ctx.lineWidth=2;ctx.strokeStyle='#162e29';ctx.stroke();
    const fx=X(p.x)+Math.cos(p.facingRad)*16;
    const fy=Y(p.y)+Math.sin(p.facingRad)*16;
    ctx.beginPath();ctx.moveTo(X(p.x),Y(p.y));ctx.lineTo(fx,fy);
    ctx.lineWidth=2;ctx.strokeStyle='#ffffff';ctx.stroke();
   }
  }
  if(frame.ballFree)return;
  const p=frame.ball.position;
  ctx.beginPath();ctx.arc(X(p.x),Y(p.y),6,0,2*Math.PI);
  ctx.fillStyle='#fff';ctx.fill();ctx.lineWidth=1.5;
  ctx.strokeStyle='#102d2e';ctx.stroke();
 }
 function render(){
  if(!session)return;
  const f=session.snapshot(),m=f.readout;
  draw(f);
  if(f.ballFree){readout.textContent=m.intensity+' · '+two(m.focusSpeedMps)+' m/s · '+two(m.pathM)+' m';status.textContent=m.stopped?'Stopped':'Ball-free movement';return;}
  if(m.naturalSource===true){
   readout.textContent='Tick '+f.tick+' · '+two(f.timeS)+'s'+
    ' · real 22-player Rapier'+
    ' · ball ('+two(f.ball.position.x)+', '+two(f.ball.position.y)+') m'+
    ' · primary press '+(m.primaryPressId??'none')+
    ' · secondary marking '+(m.secondaryPlayerId??'OFF')+
    (m.secondaryOpponentId?' vs '+m.secondaryOpponentId:'')+
    ' · genuine body STARTs '+m.nativeBodyStarts+
    ' · ENDs '+m.nativeBodyEnds+
    ' · active body pairs '+m.activeNativeBodyPairs.length+
    ' · shoe STARTs '+m.nativeShoeStarts+
    ' · applied solver responses '+m.nativeFeedbackResponses+
    ' · minimum canonical spacing '+two(m.minimumCanonicalGapM)+' m';
   status.textContent=m.firstGenuineMultiPair?
    'Verified: '+m.firstGenuineMultiPair.pairs.length+
    ' simultaneous TRUE Rapier body pairs at tick '+
    m.firstGenuineMultiPair.tick+'. Research only — no football outcome.':
    'Live '+(m.feedbackEnabled?'bounded physical feedback':'observation-only')+
    ' · native body pairs at this tick: '+m.activeNativeBodyPairs.length+
    ' · '+(m.secondaryEnabled?
     (m.secondaryPlayerId?'real second defensive marker assigned':'no eligible second marker this tick'):
     'secondary marking OFF')+
    '. Proximity is NOT a verified collision. No official tackle, possession or score.';
   return;
  }
  readout.textContent='Tick '+f.tick+' · '+two(f.timeS)+'s · '+
   f.focusId.replace('-', ' #')+' · speed '+two(m.focusSpeedMps)+' m/s'+
   ' · path '+two(m.pathM)+' m · heading change '+
   two(m.totalTurnRad)+' rad · brake peak '+two(m.maxObservedBrakeMps2)+
   ' m/s² · min 22-body gap '+two(m.minSpacingM)+' m'+
   (f.scenarioId==='post-pass'?' · Physical PASS tick '+
    (m.authenticPassTick??'none')+' · post-pass path '+
    two(m.postPassDistanceM)+' m':'')+
   (f.scenarioId==='recovery-response'?' · goal-side path '+
    two(m.goalSideTravelM)+' m · opponent '+
    (m.observedOpponentId??'none'):'')+
   (f.scenarioId==='opponent-contact'?' · real opponent '+m.contestedOpponentId+
    ' · observed path '+two(m.measuredOpponentPathM)+' m'+
    ' · opponent shoe START '+(m.actualOpposingShoeTick??'none')+
    ' · closest player gap '+two(m.minContestedPlayerGapM)+' m':'')+
   (['support-lane','support-neutral','pressure-support',
      'pressure-neutral'].includes(f.scenarioId)?
    ' · support '+(m.supportPlayerId??'none')+
    ' · lane '+(m.supportLane??'none')+
    ' · observed path '+two(m.supportRunPathM)+' m'+
    ' · target advance '+two(m.supportNetAdvanceM)+' m'+
    ' · observed opponent clearance '+
      (m.supportOppClearanceM===null?'none':two(m.supportOppClearanceM))+' m'+
    ' · teammate clearance '+
      (m.supportTeammateClearanceM===null?'none':two(m.supportTeammateClearanceM))+' m'+
     (pressureSceneLabel(f.scenarioId)?
      ' · real opposing presser '+(m.actualOpposingPresserId??'none')+
      ' · actual presser path '+two(m.actualOpposingPresserPathM)+' m'+
      ' · actual lane clearance '+
      (m.actualSupportLaneOpponentClearanceM===null?'none':
       two(m.actualSupportLaneOpponentClearanceM))+' m':''):'')+
   (['body-world','body-off','body-encounter','body-encounter-off',
     'shared-contacts','shared-contacts-off','pressure-support',
     'pressure-neutral','opposing-convergence',
     'opposing-convergence-off','opposing-feedback',
     'opposing-feedback-off'].includes(f.scenarioId)?
    ' · Rapier native bodies '+m.nativeBodyCount+
    ' · genuine starts '+m.nativeBodyStarts+
    ' · min physical gap '+
     (m.nativeBodyMinPhysicalGapM===null?'none':
      two(m.nativeBodyMinPhysicalGapM))+' m'+
    ' · max mover difference '+
     (m.nativeBodyMaxMoverDriftM===null?'none':
      two(m.nativeBodyMaxMoverDriftM))+' m'+
     (encounterOrOff(f.scenarioId)?
      ' · actual mover responses '+m.nativeBodyAcceptedResponses+
      ' · active native pairs '+m.nativeBodyActivePairs.length:'')+
     (f.scenarioId==='shared-contacts'||f.scenarioId==='shared-contacts-off'||
      pressureSceneLabel(f.scenarioId)||opposingConvergenceLabel(f.scenarioId)||
      opposingFeedbackLabel(f.scenarioId)?
      ' · single native queue '+m.nativeSharedOneQueue+
      ' · genuine shoe STARTs '+m.authenticSharedShoeStarts+
      ' · shared collision events last tick '+m.nativeSharedCollisionEventsLastTick:'')+
     (opposingConvergenceLabel(f.scenarioId)?
      ' · original convergence active '+m.observedOpposingConvergenceActive+
      ' · native opposing STARTs '+m.genuineOpposingConvergenceBodyStarts+
      ' · closest observed opposing pair '+
      (m.minimumNativeOpposingContestGapM===null?'none':
       two(m.minimumNativeOpposingContestGapM))+' m':'')+
     (opposingFeedbackLabel(f.scenarioId)?
      ' · accepted native corrections '+m.nativeBodyAcceptedResponses+
      ' · last mover correction '+(m.originalMoverResponseReason??'none')+
      ' · corrected mover '+m.nativeBodyPositionsFedBack:''):'');
  if(opposingFeedbackLabel(f.scenarioId)){
   status.textContent=f.scenarioId==='opposing-feedback-off'?
    'Negative: same original spontaneous Rapier body contact; no physical solver XY applied to canonical mover.':
    m.witnessed?
     'Verified: source-authenticated unstaged Rapier body START, bounded 22-player solver XY feedback accepted and applied to canonical mover.':
     'Original contact and bounded same-tick physical feedback not both verified yet.';
   status.textContent+=' Native body starts '+m.nativeBodyStarts+
    ', accepted native mover responses '+m.nativeBodyAcceptedResponses+
    '. Research only: no official tackle, possession or pass.';
   return;
  }
  if(opposingConvergenceLabel(f.scenarioId)){
   status.textContent=f.scenarioId==='opposing-convergence-off'?
    'Negative: source-grounded press-to-ball convergence OFF; no invented body contact witness.':
    m.witnessed?
     'Verified: two original opposing pressers converged naturally on actual ball; genuine native Rapier body START recorded.':
     'Original pressers observed; no genuine native Rapier body START proven yet.';
   status.textContent+=' Original 0.98m guard; native body STARTs '+
    m.nativeBodyStarts+', actual opposing STARTs '+
    m.genuineOpposingConvergenceBodyStarts+
    '. Read-only physics: no tackle, official possession or body feedback.';
   return;
  }
  if(pressureSceneLabel(f.scenarioId)){
   status.textContent=m.witnessed?
    'Verified: original unstaged support run with actual moving opposing presser under one native Rapier queue.':
    m.supportPlayerId===null?
    'No original support assignment: no support or pressure witness.':
    'Original unstaged movement under observation; dynamic opponent and support progress not both verified yet.';
   status.textContent+=' Native body STARTs '+m.nativeBodyStarts+
    ', shoe STARTs '+m.authenticSharedShoeStarts+
    '. Neither proximity nor presser motion certifies a tackle, possession or pass.';
   return;
  }
  if(f.scenarioId==='shared-contacts'||f.scenarioId==='shared-contacts-off'){
   status.textContent=m.nativeBodyCount===0?
    'Negative: shared physics OFF; no shoe or body collider witness.':
    m.witnessed?
    'Verified: native body START and canonical feedback in one shared Rapier queue.':
    'Single original Rapier queue active; no verified body response yet.';
   status.textContent+=' Actual shoe-ball START count '+m.authenticSharedShoeStarts+
    ' (independent). No official pass, tackle or possession.';
   return;
  }
  if(encounterOrOff(f.scenarioId)){
   status.textContent=m.nativeBodyCount===0?
    'Negative: the same 22-player approach has native bodies OFF. No physical collision or feedback.':
    m.witnessed?
    'Observed: real original-world Rapier collision START with bounded same-tick XY response accepted by canonical mover.':
    m.nativeBodyStarts>0?
    'Original native collision witnessed but mover feedback rejected by safety gates.':
    'Controlled original 22-body approach; no native collision START witnessed yet.';
   status.textContent+=' Research only: no simultaneous foot contact, official tackle or possession.';
   return;
  }
  if(f.scenarioId==='body-world'||f.scenarioId==='body-off'){
   status.textContent=(m.nativeBodyCount===22?
    (m.nativeBodyStarts>0?
     'Observed: original-world native Rapier body collider START(s).':
     'All 22 native Rapier body colliders active; no actual START witnessed yet.'):
    'Negative control: native body colliders OFF.')+
    ' Physical XY is not reconciled to canonical mover; no tackle, ball contact or possession.';
   return;
  }
  if(f.scenarioId==='support-lane'||f.scenarioId==='support-neutral'){
   status.textContent=(m.witnessed?
    'Observed: real original support-runner progress toward sampled open lane.':
    'No current support movement witness.')+
    ' Position only: playable PASS, reception and possession unverified.';
   return;
  }
  if(f.scenarioId==='opponent-contact'){
   status.textContent=(m.witnessed?
    'Observed: original opposing Rapier shoe-ball START after genuine PASS and actual opponent motion.':
    'No opponent physical shoe witness yet.')+
    ' Body collision, tackle, interception, possession and completed pass NOT verified.';
   return;
  }
  if(f.scenarioId==='post-pass'){
   status.textContent=(m.witnessed?
    'Observed: actual receiver movement after authentic Rapier PASS.':
    'No post-PASS movement witness yet.')+
    ' No official pass completion, possession or goal.';
   return;
  }
  if(f.scenarioId==='recovery-response'){
   status.textContent=(m.witnessed?
    'Observed: real assigned goal-side movement against a currently sampled opponent.':
    'No goal-side recovery witness yet.')+
    ' No certified interception, tackle or possession.';
   return;
  }
  if(f.scenarioId==='recovery-empty'){
   status.textContent='Negative control: no current-opponent recovery witness yet. No tackle or possession.';
   return;
  }
  status.textContent=(m.witnessed?'Observed: ':'No movement witness yet: ')+
   (f.scenarioId==='approach'?'actual player approach':
    f.scenarioId==='brake'?'actual measured deceleration':
    f.scenarioId==='turn'?'actual gradual heading rotation':
    'actual current-opponent recovery assignment')+
   '. Motion-only: no shoe collider, touch, possession or result.';
 }
 function resetSession(){
  stop();session?.dispose();
  if(choice.value==='opponent-contact')side.value='home';
  side.disabled=choice.value==='opponent-contact';
  by('movement-labs-title').textContent=choice.selectedOptions[0].textContent.trim();
  session=createControlledMovementLab(getRapier(),choice.value,{
   side:side.value});
  description.textContent=session.scene.spec.description;
  accumulator=0;lastTime=0;render();
 }
 function advance(){session.step();render();}
 function loop(now){
  if(!dialog.open)return;
  if(playing&&session&&lastTime){
   accumulator+=Math.min((now-lastTime)/1000,0.08);
   let count=0;
   while(accumulator>=FIXED_DT&&count<12){
    advance();accumulator-=FIXED_DT;count++;
   }
   if(count===12)accumulator=0;
  }
  lastTime=now;requestAnimationFrame(loop);
 }
 open.addEventListener('click',()=>{
  if(!getRapier())return;
  onOpen();dialog.showModal();
  try{resetSession();requestAnimationFrame(loop);}
  catch(e){stop();status.textContent='Cannot start: '+e.message;}
 });
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  stop();session?.dispose();session=null;onClose();
 });
 for(const control of [choice,side])
  control.addEventListener('change',()=>{if(dialog.open)try{resetSession();}
   catch(e){stop();status.textContent=e.message;}});
 play.addEventListener('click',()=>{playing=true;play.disabled=true;pause.disabled=false;});
 pause.addEventListener('click',stop);
 step.addEventListener('click',()=>{stop();try{advance();}
  catch(e){status.textContent=e.message;}});
 reset.addEventListener('click',()=>{try{resetSession();}
  catch(e){stop();status.textContent=e.message;}});
 stop();
 return Object.freeze({isOpen:()=>dialog.open});
}
