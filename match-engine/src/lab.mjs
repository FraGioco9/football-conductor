import {initializeRapier,FIXED_DT,toGroundClearance} from '/__fc_match_engine__/core.mjs';
import {drawPitchMarkings,drawLabBallMarker,LAB_MARKER_RADII_PX} from '/__fc_match_engine__/pitch-markings.mjs';
import {speedToKmh} from '/__fc_match_engine__/numeric-controls.mjs';
import {projectCanonicalLabActions,carryRunwayFinished} from '/__fc_match_engine__/lab-observation.mjs';
import {carryMovementLabIntent,isCarryTurnLab,keeperSingleShotFinished as observedKeeperFinished,carryPaceExerciseFinished,createDuelExerciseEnd} from '/__fc_match_engine__/lab-exercise-policy.mjs';
import {MODERN_LAB_GROUPS,describeModernScenario,describeModernInlineScene,createCanonicalScenarioSession} from '/__fc_match_engine__/canonical-scenario.mjs';
import {isAdmittedModernSession} from '/__fc_match_engine__/canonical-runtime.mjs';
import {SMALL_SIDED_VARIANT_COUNT} from '/__fc_match_engine__/small-sided-lab-scenarios.mjs';

const byId = id => document.getElementById(id);
const pitch = byId('pitch');
const controls = ['play', 'pause', 'step', 'reset',
 'preset-trigger','me-inline-side-trigger','speed-trigger','me-inline-variant-prev','me-inline-variant-next'];
let rapier, history = [], playing = false, lastFrame = 0, accumulator = 0;
let playbackFailure=null;
let physicsTickSnapshot = null;
// The solo carry LAB uses the documented mid-range player attributes.
const CARRY_RATING=50;
let duelEnd=null,activeScene=null,activeLab=null,activeVariantIndex=0;
let lastInlineFootballAction=null;
let performedActionKeys=new Set();
function resetPerformedActions(){
 const filter=byId('me-performed-player'),previous=filter.value;
 const menu=byId('me-performed-player-options');
 const ids=activeScene?.kind==='action'?activeLab.focus:[];
 const fragment=document.createDocumentFragment();
 for(const [id,label] of [['','All players'],...ids.map(id=>[id,humanPlayer(id)])]){
  const option=document.createElement('div');
  option.className='language-option';option.setAttribute('role','option');
  option.tabIndex=-1;option.dataset.value=id;option.textContent=label;
  fragment.append(option);
 }
 menu.replaceChildren(fragment);
 filter.value=ids.includes(previous)?previous:'';
 filter.closest('[data-me-dropdown]').dispatchEvent(new Event('lab:refresh-options'));
 byId('me-performed-player-trigger').disabled=false;
 performedActionKeys=new Set();
 byId('me-performed-rows').replaceChildren();
 updatePerformedFilter();
}
function updatePerformedFilter(){
 const selected=byId('me-performed-player').value;
 let visible=0;
 for(const row of byId('me-performed-rows').rows){
  row.hidden=selected!==''&&row.dataset.player!==selected;
  if(!row.hidden)visible++;
 }
 const empty=byId('me-performed-empty');
 empty.hidden=visible!==0;empty.textContent='No actions yet';
}
function recordPerformedActions(){
 const ids=activeLab.focus,delta=activeLab.canonicalActionJournalLatest();
 const tbody=byId('me-performed-rows'),selected=byId('me-performed-player').value;
 // A revision changes the current projection, not the historical journal.
 // Rebuild only on revision, keeping the ordinary tick path incremental.
 let records=delta;
 if(delta.some(r=>r.kind==='revision')){
  const snapshot=activeLab.canonicalActionJournalSnapshot();
  records=[...snapshot.actions,...snapshot.records.filter(r=>r.kind==='evidence')];
  performedActionKeys.clear();tbody.replaceChildren();
 }
 const events=projectCanonicalLabActions(records,ids);
 for(const event of events){
  if(performedActionKeys.has(event.recordId))continue;
  performedActionKeys.add(event.recordId);
  const eventTick=event.occurrenceTick;
  const row=document.createElement('tr');
  row.dataset.tick=String(eventTick);row.dataset.player=event.id;row.dataset.action=event.kind;
  row.dataset.canonicalId=event.recordId;row.dataset.canonicalType=event.canonicalType??'';
  row.dataset.recordKind=event.recordKind;row.dataset.occurrenceId=event.occurrenceId;
  row.dataset.recognitionTick=String(event.recognitionTick);
  row.hidden=selected!==''&&selected!==event.id;
  for(const value of [(eventTick*FIXED_DT).toFixed(2)+' s',humanPlayer(event.id),event.label]){
   const cell=document.createElement('td');cell.textContent=value;row.append(cell);
  }
  const before=[...tbody.rows].find(prior=>Number(prior.dataset.tick)<eventTick||
   Number(prior.dataset.tick)===eventTick&&prior.dataset.occurrenceId>event.occurrenceId);
  tbody.insertBefore(row,before??null);
  if(!row.hidden)byId('me-performed-empty').hidden=true;
 }
 if(delta.some(r=>r.kind==='revision'))updatePerformedFilter();
}
byId('me-performed-player').addEventListener('change',updatePerformedFilter);
const humanPlayer=id=>id.replace('home-','HOME #').replace('away-','AWAY #');
const inlinePhysics=s=>Object.freeze({
 tick:s.physicsTick??s.tick,
 time:s.timeS??(s.physicsTick??s.tick)*FIXED_DT,
 ball:s.ball
});
function syncScenarioSurface(){
 const inline=activeScene!==null;
 byId('me-inline-side-control').hidden=!inline;
 const variable=activeScene?.kind==='action';
 byId('me-inline-variant-control').hidden=!variable;
 byId('me-inline-variant-display').textContent=
  String(activeVariantIndex+1).padStart(2,'0')+' / '+SMALL_SIDED_VARIANT_COUNT;
 byId('me-observation-details').hidden=!inline;
 byId('me-inline-summary').hidden=!inline;
 byId('me-observation-details').open=false;
}
const say = (message, error = false) => {
  const status=byId('status');
  status.dataset.ready=String(!error&&message.startsWith('Ready'));
  status.textContent = !error&&message.startsWith('Ready')?'Ready':message;
  status.classList.toggle('error', error);
};
const fmt = x => x.toFixed(2);
const fmtKmh = mps => fmt(speedToKmh(mps));
function failModernSession(error){
  playing=false;accumulator=0;
  if(activeLab){activeLab.dispose();activeLab=null;}
  physicsTickSnapshot=null;history=[];
  reportPlaybackFailure(error);
  topDown();
}
function restart() {
  try{return restartScenario();}catch(error){failModernSession(error);throw error;}
}
function restartScenario() {
  if(activeScene){
    const {kind,id}=activeScene,side=byId('me-inline-side').value;
    if(!['home','away'].includes(side))
      throw new TypeError('Original small-sided situation requires HOME/AWAY');
    const next=createCanonicalScenarioSession(rapier,
      describeModernScenario(activeScene.selection,{side,variantIndex:kind==='movement'?0:activeVariantIndex,
       carryRating:activeScene.soloCarryLockedPhase?CARRY_RATING:null}));
    if(!isAdmittedModernSession(next)){
      next?.dispose?.();throw new TypeError('Modern LAB requires original admitted session');
    }
    if(activeLab)activeLab.dispose();
    activeLab=next;
    duelEnd=kind==='action'?createDuelExerciseEnd({fixtureId:id,duelTackleProfile:activeScene.duelTackleProfile,side}):null;
    lastInlineFootballAction=null;
    physicsTickSnapshot=inlinePhysics(next.snapshot());
    history=[physicsTickSnapshot];
    accumulator=0;playing=false;playbackFailure=null;
    syncScenarioSurface();
    resetPerformedActions();
    say('Ready · '+(kind==='action'?next.spec.title:next.scene.spec.title)+
      (activeScene.soloCarryLockedPhase?' · fixed '+
       activeScene.soloCarryLockedPhase.toUpperCase()+
       ' · Carry attributes '+CARRY_RATING:'')+
      ' · '+side.toUpperCase()+(kind==='action'?
       ' · V'+String(activeVariantIndex+1).padStart(2,'0'):'')+
      ' · original Rapier · DEV only');
    render();
    return;
  }
  throw new Error('LAB requires a validated scenario');
}
const keeperSingleShotFinished=frame=>observedKeeperFinished(frame,{fixtureId:activeScene?.id});
const carryExerciseFinished=frame=>activeScene?.kind==='action'&&carryRunwayFinished(frame);
const endedPlayLabel=event=>event?.kind==='goal'?'Goal observed':event?.kind==='offence'?(event.offence?.rule==='offside'?'Offside':'Offence'):event?.disallowedGoal?'No goal':'Ball out';
const carryCompleteMessage=frame=>`${endedPlayLabel(frame.refereeEvidence?.lastEvent)} · Reset for another attempt`;
const duelCompleteMessage=()=>duelEnd.outcome()==='saved'?'Shot saved · Exercise complete · Reset for another attempt':'Ball cleared · Exercise complete · Reset for another attempt';
function advance() {
  if(activeLab){
    if(!isAdmittedModernSession(activeLab))
      throw new Error('Modern tick requires the original live admitted session');
    const old=activeLab.snapshot();
    if(carryExerciseFinished(old)){playing=false;say(carryCompleteMessage(old));return;}
    if(carryPaceExerciseFinished(old,activeScene.carryMovementLab)){playing=false;say('Exercise complete · Reset for another attempt');return;}
    if(activeScene.kind==='action'&&(old.refereeEvidence?.lastEvent||keeperSingleShotFinished(old)||duelEnd?.outcome())){
      playing=false;return;
    }
    const intent=activeScene.carryMovementLab?
     carryMovementLabIntent(activeScene.carryMovementLab,byId('me-inline-side').value,old.physicsTick):null;
    const observed=intent?activeLab.step(intent):activeLab.step();
    if(activeScene.kind==='action'){
      recordPerformedActions();
      duelEnd?.observe(observed,activeLab.canonicalActionJournalLatest());
    }
    if(activeScene.kind==='action'&&observed.action?.appliedByRapier)
      lastInlineFootballAction=Object.freeze({
       team:observed.action.team,action:observed.action.action,
       sourceTick:observed.physicsTick,
       contextual:observed.action.decisionContext?.smallSidedChoice!==undefined
      });
    const snapshot=inlinePhysics(observed);
    physicsTickSnapshot=snapshot;
    history.push(snapshot);
    if(history.length>1400)history.shift();
    if(carryExerciseFinished(observed)){
      playing=false;say(carryCompleteMessage(observed));
    }else if(carryPaceExerciseFinished(observed,activeScene.carryMovementLab)){
      playing=false;say('Exercise complete · Reset for another attempt');
    }else if(keeperSingleShotFinished(observed)){
      playing=false;say('Exercise complete · Reset for another attempt');
    }else if(duelEnd){
      if(duelEnd.outcome()){playing=false;say(duelCompleteMessage());}
    }else if(observed.keeperDive?.catchState?.active&&observed.keeperDive.catchState.confirmedTick!==null){
      playing=false;say('Ball held · Reset for another exercise');
    }
    if(activeScene.kind==='action'&&observed.refereeEvidence?.lastEvent&&!carryExerciseFinished(observed)){
      playing=false;
      say('Observed physical '+observed.refereeEvidence.lastEvent.kind+
        ' · dead ball · Reset for another exercise');
    }
    return;
  }
  throw new Error('No admitted modern session to step');
}
function play() {
  if(playbackFailure){say(playbackFailure,true);return;}
  if(!activeLab){say('Modern LAB requires a validated scenario',true);return;}
  if(carryExerciseFinished(activeLab?.snapshot())){playing=false;say(carryCompleteMessage(activeLab.snapshot()));return;}
  if(activeScene?.kind==='action'&&(activeLab?.snapshot().refereeEvidence?.lastEvent||keeperSingleShotFinished(activeLab?.snapshot())||duelEnd?.outcome())){
    playing=false;say('Exercise complete · Reset to retry');
    return;
  }
  playing = true; say('Running');
}
function pause() { playing = false; say(playbackFailure??'Paused',playbackFailure!==null); }
function reportPlaybackFailure(error){
 playing=false;accumulator=0;
 playbackFailure='Simulation failed: '+(error?.message??String(error))+' · Reset to retry';
 say(playbackFailure,true);
 console.error(error);
}
function drawInlinePlayers(ctx,X,Y){
 const frame=activeLab.snapshot();
 const all=frame.observedMovementPlayers??frame.players;
 // Directional LABs reuse the canonical 22-player mover and real Rapier ball,
 // but display only the observed mover (no invented opponents).
 const focus=activeScene.kind==='action'?new Set(activeLab.focus):
  (['turn','brake'].includes(activeScene.id)?
   new Set([frame.focusId]):null);
 for(const p of all){
  if(focus&&!focus.has(p.id))continue;
  const x=X(p.x),y=Y(p.y);
  ctx.beginPath();ctx.arc(x,y,p.role==='goalkeeper'?LAB_MARKER_RADII_PX.goalkeeper:LAB_MARKER_RADII_PX.player,0,Math.PI*2);
  const gettingUp=(frame.duelTransition?.getUpUntil?.[p.id]??-1)>=frame.physicsTick;
  ctx.fillStyle=p.team==='home'?'#a8dfff':'#ffb39a';
  ctx.fill();ctx.strokeStyle=p.role==='goalkeeper'?'#fbdfaa':'#183f36';
  ctx.lineWidth=1.5;ctx.stroke();
  if(!gettingUp&&Number.isFinite(p.facingRad)){
   ctx.beginPath();ctx.moveTo(x,y);
   ctx.lineTo(x+Math.cos(p.facingRad)*14,y+Math.sin(p.facingRad)*14);
   ctx.strokeStyle='#142e29';ctx.lineWidth=1.6;ctx.stroke();
  }
  ctx.fillStyle='#102d2e';ctx.textAlign='center';
  ctx.textBaseline='middle';ctx.font='bold 11px system-ui';
  ctx.fillText(p.id.split('-')[1],x,y);
 }
}
function topDown() {
  const c = pitch.getContext('2d'), w = pitch.width, h = pitch.height;
  const {X, Y} = drawPitchMarkings(c, w, h);
  if(activeLab)drawInlinePlayers(c,X,Y);
  if (!physicsTickSnapshot||activeLab?.snapshot().ballFree) return;
  c.strokeStyle = '#ffda84'; c.lineWidth = 2.6; c.beginPath();
  history.forEach((s, i) => {
    const p = s.ball.position;
    if (i === 0) c.moveTo(X(p.x), Y(p.y));
    else c.lineTo(X(p.x), Y(p.y));
  });
  c.stroke();
  const p = physicsTickSnapshot.ball.position;
  drawLabBallMarker(c,w,h,p,toGroundClearance(p.z));
}
function render() {
  if (!physicsTickSnapshot) return;
  topDown();
  const s = physicsTickSnapshot, p = s.ball.position, v = s.ball.velocity;
  byId('tick').textContent = 'Tick '+s.tick+' · '+fmt(s.time)+' s';
  byId('height').textContent = fmt(toGroundClearance(p.z)) + ' m';
  byId('ground-speed').textContent = fmtKmh(Math.hypot(v.x,v.y)) + ' km/h';
  if(activeLab){
    const f=activeLab.snapshot();
    renderActiveMetrics(f);
    // Concise, observational summary only. Preserve the full diagnostics above.
    const shot=f.shotSoloAudit, pass=f.passPairAudit, cross=f.crossPairAudit;
    const keeper=f.keeperShotAudit;
    const mixedControl=f.duelTackleProfile==='mixed'&&f.duelTransition?.ballControl;
    const o=f.carryMovementObservation;
    // Observed physical Brake status, never inferred from zero speed alone.
    const sole=activeScene.carryMovementLab==='brake'?
     f.smallSidedMovementDecisions?.find(d=>d.id===f.shotSide+'-10')?.soleBrakeTrial:null;
    const brakeSummary=sole?.status==='rest-observed'?'Brake · Stop confirmed':
     sole?.status==='released-pending'?'Brake · Verifying released rest':
     sole?.status==='fallback'||sole?.status==='withdrawing-failed'?'Brake · Recovery':
     sole?.stage==='brake'&&sole.verticalWitnessTick!==null?'Brake · Sole contact':
     sole?.jointStopWitnessTick!=null?'Brake · Releasing sole':
     sole?.dispatched?'Brake · Preparing sole':null;
    const turn=isCarryTurnLab(activeScene.carryMovementLab)?f.carryTurnEpisode:null;
    const turnSummary=isCarryTurnLab(activeScene.carryMovementLab)?(turn?(turn.firstRedirectTick!==null?'Turn · Redirection observed':turn.firstTouchTick!==null?'Turn · Touch observed':'Turn · Repositioning'):'Turn · Approach'):null;
    const summary=brakeSummary??turnSummary??(activeScene.carryMovementLab?(o?(o.requested.stop?'Stop requested':o.requested.phase[0].toUpperCase()+o.requested.phase.slice(1))+' · '+(o.accepted?'Carry intent':'Reacquiring'):'Waiting for movement'):f.ballFree?(f.readout.stopped?'Stopped':f.readout.intensity):['keeper-high-cross','keeper-high-intercept'].includes(activeScene.id)?(f.highClaimAudit?.punchTick!=null?'Punch observed':f.highClaimAudit?.confirmedTick!==null&&f.highClaimAudit?.confirmedTick!==undefined?'Catch confirmed':f.highClaimAudit?.contactTick!=null?(f.keeperDive?.catchState?.active?'Securing ball':'Hand contact'):f.highClaimAudit?'High claim attempt':f.headerCrossAudit?'Cross in flight':'Waiting for cross'):activeScene.id==='volley-solo'?(f.volleyAudit?'Volley observed':f.headerCrossAudit?'Waiting for volley':'Waiting for cross'):['lofted-pass','lofted-short','lofted-switch'].includes(activeScene.id)?(f.loftedPassAudit?.receiverContact?'Receiver contact':f.loftedPassAudit?'Lofted pass in flight':'Waiting for lofted pass'):activeScene.id==='aerial-duel'?(f.aerialDuelAudit?(f.aerialDuelAudit.kind==='exclusive-header'?(f.aerialDuelAudit.team==='home'?'HOME':'AWAY')+' · Header':f.aerialDuelAudit.kind==='ambiguous-contact'?'Simultaneous contact':'Contested contact'):'Waiting for aerial duel'):f.aerialControlAudit?(f.aerialControlAudit.surface==='chest'?'Chest control':'Aerial foot control'):activeScene.id==='chest-control'?(f.headerCrossAudit?'Waiting for chest control':'Waiting for cross'):activeScene.id==='aerial-foot-control'?'Waiting for aerial foot control':f.headerAudit?'Header · '+f.headerAudit.action:activeScene.id==='header-pair'?(f.headerCrossAudit?'Waiting for header':'Waiting for cross'):f.blockAudit?(f.blockAudit.blocked?'Shot blocked':f.blockAudit.contactTick!==null?'Defender contact':f.blockAudit.phase==='flight'?'Shot in flight':'Waiting for shot'):f.interceptionAudit?({ready:'Waiting for pass',flight:'Pass in flight',intercepted:'Interception contact',collected:'Ball recovered',received:'Pass reached receiver'})[f.interceptionAudit.phase]:keeper?
      (keeper.crossing?(keeper.crossing.kind==='goal'?'Goal observed':'Ball out'):
       f.keeperDive?.catchState?.active&&f.keeperDive.catchState.confirmedTick!==null?'Ball held':
       f.keeperDive?.catchState?.active?'Securing ball':
       keeper.secondShotTick===f.physicsTick?'Rebound shot':keeper.reboundRecoveryTick!==null?'Rebound contact':
       keeper.reboundTick!==null?'Live rebound':keeper.deflection?'Deflection observed':
       keeper.gloveContactTick!==null?'Glove contact':keeper.parryTick!==null?'Parry observed':
       f.keeperDive?.phase==='challenging'?'Keeper challenge':
       f.keeperDive?.phase==='diving'?'Diving':keeper.keeperContactTick!==null?'Keeper contact':
       keeper.shots?'Shot observed':'Waiting for shot'):
      shot?
      (shot.crossing?(shot.crossing.goal?'Goal observed':'Miss observed'):
        shot.attempted?'Shot observed':'Waiting for shot'):
      pass?(pass.receiverTick!=null?'Receiving contact observed':
        pass.attempted?'Pass observed':'Waiting for pass'):
      cross?(cross.arrival?'Arrival observed':
        cross.attempted?'Cross observed':'Waiting for cross'):
      f.collectiveControl?(f.refereeEvidence?.lastEvent?endedPlayLabel(f.refereeEvidence.lastEvent):f.collectiveControl.keeperHold?'Ball held':f.collectiveControl.kind==='controlled'?'Ball controlled':f.collectiveControl.delivery?.kind==='shot'?'Shot in flight':f.collectiveControl.delivery?'Pass in flight':'Loose ball'):
      mixedControl?(mixedControl.kind==='controlled'?'Ball controlled':'Loose ball'):
      f.nativeDribbleAudit&&!f.nativeDribbleAudit.soloCarry?
        (Object.values(f.duelTransition?.getUpUntil??{}).some(until=>until>=f.physicsTick)?'Loose ball':f.duelTransition?.lastShoulder?.tick===f.physicsTick?'Shoulder challenge':f.defensiveSlide?.phase==='slide'?'Sliding tackle':f.defensiveSlide?.phase==='recovery'?'Defender recovery':f.duelTransition?.phase==='counter'?'Counter carry':f.duelTransition?.phase==='recover'?'Loose ball recovery':f.shieldAudit?.shielding?'Shielding':f.nativeDribbleAudit.defenderShoeStarts>0||f.nativeDribbleAudit.nativeBodyBallContactTicks>0?'Physical contest':f.nativeDribbleAudit.appliedCarryActions>0?'Dribbling':'Waiting for touch'):
       f.soloCarryPhase?.phase?'Carry · '+f.soloCarryPhase.phase:
      lastInlineFootballAction?'Last action: '+lastInlineFootballAction.action:
      activeScene.kind==='action'?'Waiting for action':'Movement');
    byId('me-inline-summary').textContent=summary;
  }
}
// Flat observational readout for the active LAB; missing evidence stays a dash.
function renderActiveMetrics(f){
 const n=(value,unit='')=>Number.isFinite(value)?fmt(value)+unit:'—';
 const speed=value=>Number.isFinite(value)?fmtKmh(value)+' km/h':'—';
 const count=value=>Number.isFinite(value)?String(value):'—';
 const shot=f.shotSoloAudit,pass=f.passPairAudit,cross=f.crossPairAudit;
 let entries;
 const keeper=f.keeperShotAudit;
 if(f.ballFree){const m=f.readout;entries=[['Player speed',speed(m.focusSpeedMps)],['Peak speed',speed(m.maxSpeedMps)],['Acceleration',n(m.maxAccelerationMps2,' m/s²')],['Braking',n(m.maxObservedBrakeMps2,' m/s²')],['Distance',n(m.pathM,' m')],['Turn',n(m.totalTurnRad,' rad')]];
  }else if(['keeper-high-cross','keeper-high-intercept'].includes(activeScene.id)){
  const a=f.highClaimAudit;
  entries=[['Cross',f.headerCrossAudit?'Observed':'—'],['High claim',a?'Attempted':'—'],['Hand contact',a?.contactTick!=null?'Observed':'—'],['Grip',a?.punchTick!=null?'Punched away':a?.confirmedTick!=null?'Confirmed':f.keeperDive?.catchState?.active?'Pending':a?.contactTick!=null?'Not secured':'—']];
 }else if(activeScene.id==='volley-solo'){
  const a=f.volleyAudit?.launch;
  entries=[['Strike height',n(a?.origin.z,' m')],['Shot speed',speed(a?Math.hypot(a.after.x,a.after.y,a.after.z):null)],['Action',a?'Volley observed':'—']];
 }else if(['lofted-pass','lofted-short','lofted-switch'].includes(activeScene.id)){
  const a=f.loftedPassAudit;
  entries=[['Distance',n(a?.launch.passTarget.distanceM,' m')],['Peak height',n(a?.peakZM,' m')],['Receiver contact',a?.receiverContact?n((a.receiverContact.tick-a.launch.tick)*FIXED_DT,' s'):'—'],['Result',a?.receiverContact?'Contact observed':a?'Pass launched':'—']];
 }else if(activeScene.id==='aerial-duel'){
  const audit=f.aerialDuelAudit,heads=f.smallSidedNativeBodyGuard?.aerial??[];
  entries=[['Jumping players',String(heads.filter(h=>h.jumping).length)],['Head contacts',String(audit?.contactIds.length??0)],['First contested contact',n(audit?audit.tick*FIXED_DT:null,' s')],['Exclusive header',audit?.actorId?audit.actorId.replace('home-','HOME #').replace('away-','AWAY #'):'—'],['Result',audit?.kind==='ambiguous-contact'?'Ambiguous':audit?.kind==='exclusive-header'?'Header observed':audit?'Contact observed':'—']];
 }else if(activeScene.carryMovementLab){
  const o=f.carryMovementObservation;
  const actor=f.observedMovementPlayers?.find(p=>p.id===f.shotSide+'-10');
  const m=f.carryMovementMeasurements;
  const pair=(a,b,unit)=>Number.isFinite(a)&&Number.isFinite(b)?fmt(a)+' / '+fmt(b)+unit:'—';
  entries=[['Player speed',speed(o?.playerSpeedMps??(actor?Math.hypot(actor.vx,actor.vy):null))],
   ['Ball speed',speed(o?.ballSpeedMps??Math.hypot(f.ball.velocity.x,f.ball.velocity.y))],
   ['Ball gap / peak',pair(o?.gapM,m?.peakGapM,' m')]];
  if(isCarryTurnLab(activeScene.carryMovementLab)){
   const t=f.carryTurnEpisode;
   entries.push(['Body / ball error',pair(t?.facingErrorDeg,t?.ballErrorDeg,'°')],
    ['Entry / minimum speed',Number.isFinite(t?.entryPlayerSpeedMps)&&Number.isFinite(t?.minPlayerSpeedMps)?fmtKmh(t.entryPlayerSpeedMps)+' / '+fmtKmh(t.minPlayerSpeedMps)+' km/h':'—'],
     ['Old-line player drift',n(t?.peakOldLinePlayerM,' m')],
     ['Old-line ball drift',n(t?.peakOldLineBallM,' m')],
    ['First redirection',n(t?.firstRedirectTick!=null?(t.firstRedirectTick-t.requestTick+1)*FIXED_DT:null,' s')]);
  }else if(activeScene.carryMovementLab==='change-pace'){
   const phaseLabel=phase=>phase?phase[0].toUpperCase()+phase.slice(1):'—';
   entries.push(['Requested pace',phaseLabel(o?.requested.phase)],['Accepted pace',phaseLabel(o?.appliedPhase)],
    ['Peak acceleration',n(m?.peakAccelerationMps2,' m/s²')],['Peak braking',n(m?.peakDecelerationMps2,' m/s²')],
    ['Effective touches',count(m?.effectiveTouches)]);
  }else entries.push(['Peak braking',n(m?.peakDecelerationMps2,' m/s²')],
   ['Longest joint rest',n(m?m.longestJointRestTicks*FIXED_DT:null,' s')],
   ['Effective touches',count(m?.effectiveTouches)]);
 }else if(activeScene.id==='carry-solo'){
  // Presentation depends on the exercise, not the physical execution mode.
  const actor=f.observedMovementPlayers?.find(p=>p.id===f.shotSide+'-10');
  const ball=f.ball?.position,m=f.soloCarryMeasurements;
  entries=[['Player speed',speed(actor?Math.hypot(actor.vx,actor.vy):null)],
   ['Ball gap',n(actor&&ball?Math.hypot(ball.x-actor.x,ball.y-actor.y):null,' m')],
   ['Touches',count(m?.effectiveCarryTouches)],['Distance',n(m?.ballForwardM,' m')],
   ['Peak speed',speed(m?.peakBallSpeedMps)],['Mean touch gap',n(m?.meanEffectiveTouchGapS,' s')]];
 }else if(f.collectiveControl){
  const control=f.collectiveControl,c=f.collectiveCounts;
  entries=[['Ball control',control.keeperHold?'Ball held':control.kind==='controlled'?(control.playerId.startsWith('home-')?'HOME #':'AWAY #')+control.playerId.split('-').at(-1):'Loose ball'],
   ['Carry touches',count(f.collectiveEffectiveCarryTouches)],['Passes',count(c.pass)],['Shots',count(c.shot)],['Defensive touches',count(c.tackle+c.interception)],['Keeper saves attempted',count(c.save)]];
 }else if(f.blockAudit){
  const a=f.blockAudit;
  entries=[['Shot',a.shotTick===null?'—':'Observed'],['Launch speed',speed(a.shotSpeedMps)],['Defender contact',a.contactTick===null?'—':n((a.contactTick-a.shotTick)*FIXED_DT,' s')],['Incoming speed',speed(a.incomingSpeedMps)],['Outgoing speed',speed(a.outgoingSpeedMps)],['Result',a.blocked?'Blocked':a.contactTick!==null?'Contact observed':'—']];
 }else if(f.interceptionAudit){
  const a=f.interceptionAudit;
  entries=[['Pass distance',n(a.passDistanceM,' m')],['Pass',a.passTick===null?'—':'Observed'],['Interception',a.interceptionTick===null?'—':n((a.interceptionTick-a.passTick)*FIXED_DT,' s')],['Recovery',a.carryTick===null?'—':n((a.carryTick-a.interceptionTick)*FIXED_DT,' s')],['Receiver contact',a.recipientTick===null?'—':'Observed']];
 }else if(keeper){
  entries=[['Shots',count(keeper.shots)],['Launch speed',speed(keeper.launchSpeedMps)],
   ['Keeper contact',n(keeper.keeperContactTick===null?null:keeper.keeperContactTick*FIXED_DT,' s')],
   ['Deflection',keeper.handParryTick!=null?'Hand parry':keeper.deflection?({reversed:'Reversed',redirected:'Redirected',slowed:'Slowed'})[keeper.deflection.kind]:keeper.parryTick!==null?'Foot parry':'—'],
   ['Rebound',n(keeper.reboundTick===null?null:(keeper.reboundTick-keeper.shotTick)*FIXED_DT,' s')],
   ['Result',keeper.crossing?(keeper.crossing.kind==='goal'?'Goal':'Ball out'):f.keeperDive?.catchState?.active&&f.keeperDive.catchState.confirmedTick!==null?'Ball held':keeper.reboundTick!==null?'Ball in play':'—']];
 }else if(f.nativeDribbleAudit&&!f.nativeDribbleAudit.soloCarry){
  const d=f.nativeDribbleAudit;
  if(f.duelTackleProfile==='mixed'&&f.duelTransition?.ballControl){
   const control=f.duelTransition.ballControl,decision=f.defensiveDecision;
   const decisionLabels={'standing-tackle':'Standing tackle','sliding-tackle':'Sliding tackle','shoulder-challenge':'Shoulder challenge','interception':'Interception','recover':'Recover ball','none':'—'};
   entries=[['Ball control',control.kind==='controlled'?(control.playerId.startsWith('home-')?'HOME #':'AWAY #')+control.playerId.split('-').at(-1):'Loose ball'],
    ['Defensive intent',decisionLabels[decision?.kind]??'—'],['Touches',count(d.appliedCarryActions)],
    ['Defensive touches',count(d.defensiveTackleAttempts+d.defensiveInterceptionAttempts)],
    ['Ball path',n(d.ballPath2DM,' m')],['Peak ball speed',speed(d.peakBallSpeedMps)]];
  }else entries=[['Touches',count(d.appliedCarryActions)],['Forward distance',n(d.ballForwardDistanceM,' m')],
   ['Peak ball speed',speed(d.peakBallSpeedMps)],['Defender contacts',count(d.defenderShoeStarts)],
   ['Closest defender gap',n(d.minimumRealDefenderBallGapM,' m')],['Mean touch gap',n(d.meanAppliedTouchIntervalTicks==null?null:d.meanAppliedTouchIntervalTicks*FIXED_DT,' s')]];
 }else if(shot){
  entries=[['Distance',n(shot.distanceM,' m')],['Launch speed',speed(shot.attempted?shot.launchSpeedMps:null)],
   ['Peak height',n(shot.attempted?shot.peakClearanceM:null,' m')],
   ['Spin',n(shot.attempted?shot.launchSpinRadS:null,' rad/s')],
   ['Flight time',n(shot.crossing?.timeS,' s')],
   ['Result',shot.crossing?(shot.crossing.goal?'Goal':'Miss'):'—']];
 }else if(pass?.movingReceiver){
  entries=[['Receiver run',pass.movingReceiver],['Lead estimate',pass.leadTarget?n(pass.leadTarget.estimatedArrivalS,' s'):'—'],['Receiver at launch',pass.recipientMotion?speed(Math.hypot(pass.recipientMotion.vx,pass.recipientMotion.vy)):'—'],['Closest predicted point gap',n(pass.closestTargetGapM,' m')],['Closest live receiver gap',n(pass.closestLiveReceiverGapM,' m')],['Reception',pass.receiverTick!==null?(pass.receivingContact?.cushion?'Active first touch':'Physical contact'):(pass.attempted?'Not observed':'—')]];
 }else if(pass){
  entries=[['Distance',n(pass.targetDistanceM,' m')],['Launch speed',speed(pass.attempted?pass.launchSpeedMps:null)],
   ['Arrival time',n(pass.receiverTick!=null?pass.flightTimeS:null,' s')],
   ['Receiving speed',speed(pass.receivingContact?.postContactSpeedMps)],
   ['Target gap',n(pass.attempted?pass.closestTargetGapM:null,' m')],
   ['First touch',pass.receivingContact?(pass.receivingContact.cushion?'Oriented':'Passive'):'—']];
 }else if(cross){
  entries=[['Distance',n(cross.targetDistanceM,' m')],['Launch speed',speed(cross.attempted?cross.launchSpeedMps:null)],
   ['Peak height',n(cross.attempted?cross.peakClearanceM:null,' m')],
   ['Arrival time',n(cross.arrival?.timeS,' s')],['Target gap',n(cross.arrival?.targetGapM,' m')],
   ['First touch',cross.receivingCushion?'Oriented':'—']];
 }else{
  const phase=f.soloCarryPhase,m=f.soloCarryMeasurements;
  entries=[['Player speed',speed(phase?.playerSpeedMps)],['Ball gap',n(phase?.ballGapM,' m')],
   ['Touches',count(m?.effectiveCarryTouches)],['Distance',n(m?.ballForwardM,' m')],
   ['Peak speed',speed(m?.peakBallSpeedMps)],['Mean touch gap',n(m?.meanEffectiveTouchGapS,' s')]];
 }
 // Reconcile the active exercise's readout shape, then reuse the
 // same nodes on every physical tick. No fixed six-slot assumption.
 const metrics=byId('me-active-metrics');
 while(metrics.children.length>entries.length)metrics.lastElementChild.remove();
 while(metrics.children.length<entries.length){
  const i=metrics.children.length,slot=document.createElement('div');
  const label=document.createElement('dt'),value=document.createElement('dd');
  label.id='me-metric-label-'+i;value.id='me-metric-value-'+i;
  slot.append(label,value);metrics.append(slot);
 }
 entries.forEach(([label,value],i)=>{
  byId('me-metric-label-'+i).textContent=label;
  byId('me-metric-value-'+i).textContent=value;
 });
}
function frame(now) {
  try {
    if (activeLab && playing) {
      accumulator += Math.min(Math.max(0, now - lastFrame) / 1000, 0.08) * Number(byId('speed').value);
      let iterations = 0;
      while (playing && accumulator >= FIXED_DT && iterations < 24) {
        advance(); accumulator -= FIXED_DT; iterations++;
      }
      if (!playing || iterations === 24) accumulator = 0;
      render();
    }
  } catch(error) {
    // Fail closed on a real simulation exception, but keep the UI's
    // animation loop alive so a successful Reset can recover playback.
    failModernSession(error);
  } finally {
    lastFrame = now;
    requestAnimationFrame(frame);
  }
}
// Use the same language-trigger / language-menu patterns as the site.
// A hidden input preserves the existing engine API and emits the same change event.
function setupDropdowns() {
  const dropdowns = [];
  for (const root of document.querySelectorAll('[data-me-dropdown]')) {
    const input = root.querySelector('input[type="hidden"]');
    const trigger = root.querySelector('.language-trigger');
    const menu = root.querySelector('.language-menu');
    const value = trigger.querySelector('span');
    let options = [...menu.querySelectorAll('[role="option"][data-value]')];
    if (!input || !trigger || !menu || !value || !options.length) throw new Error('Malformed lab dropdown');
    function selectedIndex(){
      return Math.max(0,options.findIndex(option=>option.dataset.value===input.value));
    }
    function update() {
      const selected = options[selectedIndex()];
      value.textContent = selected.textContent;
      for (const option of options) option.setAttribute('aria-selected', String(option === selected));
    }
    function close(restoreFocus = false) {
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      for (const option of options) option.removeAttribute('data-active');
      if (restoreFocus) trigger.focus();
    }
    function focusOption(index) {
      const target = options[(index + options.length) % options.length];
      for (const option of options) {
        if (option === target) option.dataset.active = 'true';
        else delete option.dataset.active;
      }
      target.focus();
    }
    function open(index = selectedIndex()) {
      for (const dropdown of dropdowns) dropdown.close();
      menu.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      focusOption(index);
    }
    function choose(option) {
      if(!options.includes(option))return;
      const chosen=option.dataset.value;
      const changed=input.value!==chosen;
      input.value=chosen;
      update();close(true);
      if(root.dataset.meDropdown==='preset'){launchSelectedScenario(chosen);return;}
      if(changed)input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    trigger.addEventListener('click', () => {
      if (menu.hidden) open();
      else close(true);
    });
    trigger.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' ||
          event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        open(event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 :
          selectedIndex() + (event.key === 'ArrowDown' ? 1 : -1));
      } else if (event.key === 'Escape' && !menu.hidden) {
        event.preventDefault();
        close(true);
      }
    });
    menu.addEventListener('click', event => {
      const option = event.target.closest('[role="option"]');
      if (option) choose(option);
    });
    menu.addEventListener('keydown', event => {
      const index = options.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' ||
          event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        focusOption(event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 :
          (index < 0 ? selectedIndex() : index) + (event.key === 'ArrowDown' ? 1 : -1));
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choose(options[index < 0 ? selectedIndex() : index]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      } else if (event.key === 'Tab') {
        close();
      }
    });
    document.addEventListener('pointerdown', event => {
      if (!root.contains(event.target)) close();
    });
    root.addEventListener('lab:refresh-options',()=>{
      close();
      options=[...menu.querySelectorAll('[role="option"][data-value]')];
      if(!options.length)throw new Error('Empty lab dropdown');
      update();
    });
    update();
    dropdowns.push({close});
  }
}

byId('me-inline-side').addEventListener('change',()=>{
  if(!activeScene||!rapier)return;
  try{restart();}catch(e){playing=false;say(e.message,true);}
});
function changeSmallSidedVariant(direction){
 if(activeScene?.kind!=='action'||!rapier)return;
 const before=activeVariantIndex;
 activeVariantIndex=(before+direction+SMALL_SIDED_VARIANT_COUNT)%SMALL_SIDED_VARIANT_COUNT;
 try{restart();}catch(error){
  activeVariantIndex=before;
  // A failed session requires an explicit Reset.
  playing=false;say('Variation failed: '+error.message,true);
 }
}
byId('me-inline-variant-prev').addEventListener('click',()=>changeSmallSidedVariant(-1));
byId('me-inline-variant-next').addEventListener('click',()=>changeSmallSidedVariant(1));
byId('play').addEventListener('click', play);
byId('pause').addEventListener('click', pause);
byId('step').addEventListener('click', () => {
  playing=false;
  if(playbackFailure){say(playbackFailure,true);return;}
  const before=physicsTickSnapshot?.tick;
  try{advance();render();}catch(error){failModernSession(error);return;}
  if(carryExerciseFinished(activeLab?.snapshot()))say(carryCompleteMessage(activeLab.snapshot()));
  else if(activeScene?.kind==='action'&&activeLab?.snapshot().refereeEvidence?.lastEvent)
    say('Observed real full-ball crossing · dead ball · Reset to retry');
  else if(duelEnd?.outcome())say(duelCompleteMessage());
  else say(physicsTickSnapshot?.tick===before?
    'No additional physical tick · Reset to retry':
    'Paused · advanced one tick');
});
byId('reset').addEventListener('click', () => { try { restart(); } catch (e) { say(e.message, true); } });
// The visible Scenario catalog comes only from the validated modern LAB groups.
function setupScenarioMenu(){
 const menu=byId('preset-options');
 menu.replaceChildren();
 for(const [title,choices] of MODERN_LAB_GROUPS){
  const heading=document.createElement('div');
  heading.className='me-scenario-group-label';
  heading.setAttribute('role','presentation');
  heading.textContent=title;
  menu.append(heading);
  for(const [value,label] of choices){
   describeModernInlineScene(value); // Fail startup on an unknown catalog entry.
   const opt=document.createElement('div');
   opt.className='language-option';
   opt.setAttribute('role','option');
   opt.tabIndex=-1;
   opt.dataset.value=value;
   opt.setAttribute('aria-selected','false');
   opt.textContent=label;
   menu.append(opt);
  }
 }
 const values=[...menu.querySelectorAll('[data-value]')].map(node=>node.dataset.value);
 if(new Set(values).size!==values.length)throw new Error('Duplicate LAB scenario');
}
function launchSelectedScenario(value){
 if(!rapier){
  say('Physics is still loading',true);return;
 }
 let selected;
 try{selected=describeModernInlineScene(value);}
 catch(error){failModernSession(error);return;}
 const {kind,id,soloCarryLockedPhase,carryMovementLab,shotProfile,firstTimeShot,duelTackleProfile,movingGroundReceiver}=selected;
 playing=false;
 // Selecting a new exercise starts at V01. Side change and Reset replay
 // the current variation; Next/Previous are the only variation controls.
 if(!activeScene||activeScene.kind!==kind||activeScene.id!==id||
    activeScene.soloCarryLockedPhase!==soloCarryLockedPhase||activeScene.carryMovementLab!==carryMovementLab||activeScene.shotProfile!==shotProfile||activeScene.firstTimeShot!==firstTimeShot||activeScene.duelTackleProfile!==duelTackleProfile||activeScene.movingGroundReceiver!==movingGroundReceiver){
   activeVariantIndex=0;
  }
 activeScene=selected;
 try{restart();}catch(error){
  say('LAB could not start: '+error.message,true);
 }
}
try {
setupScenarioMenu();
setupDropdowns();
topDown(); // Show the complete static pitch while the WASM physics module loads.
requestAnimationFrame(frame);
  const moduleNamespace = await import('/__fc_match_engine__/rapier.es.js');
  rapier = await initializeRapier(moduleNamespace);
  launchSelectedScenario('action:carry-solo:moderate');
  document.querySelector('.me-main-panel').removeAttribute('data-loading');
  for (const id of controls) byId(id).disabled = false;
} catch (error) {
  document.querySelector('.me-main-panel').removeAttribute('data-loading');
  say('LAB failed to initialize: '+error.message,true);
  console.error(error);
}
