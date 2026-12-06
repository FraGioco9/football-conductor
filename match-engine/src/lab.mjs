import {createEngine, initializeRapier, PRESETS, canonicalSnapshot, FIXED_DT, toGroundClearance} from '/__fc_match_engine__/core.mjs';
import {drawPitchMarkings,pickObservedPlayerAtCanvasPixel,drawLabBallMarker,LAB_MARKER_RADII_PX} from '/__fc_match_engine__/pitch-markings.mjs';
import {createPlayerMovement,currentObservedPlayerAssignments} from '/__fc_match_engine__/player-movement.mjs';
import {measureBounceHistory,FIFA_TURF_QUALITY_PRO_REFERENCE_M} from '/__fc_match_engine__/rebound-metrics.mjs';
import {formatNumericValue,stepNumericValue,speedToKmh,speedFromKmh}
 from '/__fc_match_engine__/numeric-controls.mjs';
import {runPhysicsDiagnostics,BOUNCE_OBSERVATION_SECONDS,ROLL_OBSERVATION_SECONDS,SPIN_OBSERVATION_SECONDS} from '/__fc_match_engine__/physics-diagnostics.mjs';
import {speedDependentDragCd as speedDependentDragCdForPlot} from '/__fc_match_engine__/aerodynamics.mjs';
import {reviewAerodynamicCandidate} from '/__fc_match_engine__/aero-model-review.mjs';
import {runSpinAxisDiagnostics} from '/__fc_match_engine__/spin-axis-qa.mjs';
import {runSpinDecayDiagnostics} from '/__fc_match_engine__/spin-decay-qa.mjs';
import {reviewSpinRetentionEvidence} from '/__fc_match_engine__/spin-retention-evidence.mjs';
import {reviewLiftInputContributions} from '/__fc_match_engine__/lift-input-qa.mjs';
import {runContactImpactDiagnostics} from '/__fc_match_engine__/contact-impact-qa.mjs';
import {mountControlledActionLabs,createControlledActionLab,projectActiveLabDecisions,projectCanonicalLabActions,resolveInlineActionLabOptions,carryRunwayFinished,CARRY_MOVEMENT_LABS,carryMovementLabIntent,isCarryTurnLab} from '/__fc_match_engine__/action-labs.mjs';
import {mountControlledMovementLabs,createControlledMovementLab} from '/__fc_match_engine__/movement-labs.mjs';
import {SMALL_SIDED_VARIANT_COUNT} from '/__fc_match_engine__/small-sided-lab-scenarios.mjs';
import {LAB_SHOT_PROFILES,LAB_SHOT_LABELS} from '/__fc_match_engine__/lab-shot-calibration.mjs';
import {SOLO_CARRY_PHASES} from '/__fc_match_engine__/solo-carry-phases.mjs';
import {RUNNING_LAB_SCENARIOS} from '/__fc_match_engine__/running-capacity.mjs';
import {uniformSoloCarryAttributes}
 from '/__fc_match_engine__/solo-carry-attribute-calibration.mjs';
import {prepareFlightPlaybackPair,sampleFlightPlaybackPair,flightPlaybackWallTime} from '/__fc_match_engine__/flight-playback.mjs';

const byId = id => document.getElementById(id);
const archiveMode=new URLSearchParams(location.search).get('lab')==='archive'||
  ['#actions','#movement'].includes(location.hash);
document.body.classList.toggle('me-modern-lab',!archiveMode);
if(archiveMode){
 // Restore the archived physics surface before starting its original runner.
 byId('preset-value').textContent='LAB-01 · Ball Drop';
 for(const id of ['me-inline-side-control','me-inline-variant-control',
  'me-inline-summary','me-observation-details'])byId(id).hidden=true;
 byId('players-toggle').hidden=false;
 document.querySelector('.me-main-panel').removeAttribute('data-loading');
}
const pitch = byId('pitch'), elevation = byId('elevation');
const fields = ['x', 'y', 'z', 'vx', 'vy', 'vz'];
const controls = ['play', 'pause', 'step', 'reset', 'apply', 'compare', 'measure', 'action-labs-open', 'movement-labs-open',
 'preset-trigger','me-inline-side-trigger','speed-trigger','me-inline-variant-prev','me-inline-variant-next'];
let rapier, engine, history = [], playing = false, lastFrame = 0, accumulator = 0;
let playbackFailure=null;
let physicsTickSnapshot = null;
let playerWorld=createPlayerMovement(),playerSnapshot=playerWorld.snapshot();
let playersShown=false;
let inspectedPlayerId=null;
// All visible scenes use the existing pitch/elevation/transport, never dialogs.
let activeScene=null,activeLab=null,activeVariantIndex=0;
let lastInlineFootballAction=null;
let lastOnFieldAction=new Map(),lastMovementKinds=new Map();
let onFieldDecisionEvents=[];
let performedActionKeys=new Set();
function resetPerformedActions(){
 if(archiveMode)return;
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
 if(archiveMode)return;
 const ids=activeLab.focus,delta=activeLab.canonicalActionJournalLatest();
 const tbody=byId('me-performed-rows'),selected=byId('me-performed-player').value;
 // A revision changes the current projection, not the historical journal.
 // Rebuild only on revision, keeping the ordinary tick path incremental.
 let records=delta;
 if(delta.some(r=>r.kind==='revision')){
  const snapshot=activeLab.canonicalActionJournalSnapshot();
  records=[...snapshot.actions,...snapshot.records.filter(r=>r.kind==='evidence'&&r.source==='native-sole-brake')];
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
const smallSidedDecisionLabels=Object.freeze({
 'carry-ball':'Carry the ball','approach-ball':'Approach the ball',
 'hold-pass-target':'Hold receiving position',
 'support-run':'Support the attack','press-ball':'Close down the ball','cover-pass':'Cover passing lane',
 'goalkeeping':'Protect the goal','getting-up':'—','shoulder-challenge':'Shoulder challenge','intercept-ball':'Intercept ball','block-shot':'Block shot'
});
const humanPlayer=id=>id.replace('home-','HOME #').replace('away-','AWAY #');
function appendDecisionEvent(event){
 onFieldDecisionEvents.push(event);
 if(onFieldDecisionEvents.length>40)onFieldDecisionEvents.shift();
}
function trackOnFieldDecisionChanges(frame){
 const rows=projectActiveLabDecisions(frame,activeLab.focus);
 for(const row of rows){
  const observedPhase=row.carryPhase??null;
  const decisionKey=row.kind+'|'+(observedPhase??'');
  if(lastMovementKinds.get(row.id)!==decisionKey){
   if(row.kind!=='getting-up')appendDecisionEvent({tick:frame.physicsTick,id:row.id,
    label:smallSidedDecisionLabels[row.kind]+
     (observedPhase?' · '+observedPhase.charAt(0).toUpperCase()+
       observedPhase.slice(1):''),physical:false});
   lastMovementKinds.set(row.id,decisionKey);
  }
  if(row.actualAction!==null){
   // Show foot identity ONLY for an exclusive Rapier-confirmed solo action.
   const realSoloFoot=frame.scenarioId==='carry-solo'&&
    frame.soloNativeFeet?.exclusivePhysicalStart&&
    row.actualAction==='carry'?
     frame.soloNativeFeet.started[0]:null;
   lastOnFieldAction.set(row.id,{tick:frame.physicsTick,
    kind:row.actualAction,foot:realSoloFoot});
   appendDecisionEvent({tick:frame.physicsTick,id:row.id,
    label:frame.intentDrivenCarry?
      'Intent '+row.actualAction+' · live proximity · Rapier ball impulse':
      'Real '+row.actualAction+
      (realSoloFoot?' · '+realSoloFoot+' foot':'')+
      ' · Rapier shoe contact',physical:true});
  }
 }
}
function renderOnFieldDecisions(frame){
 const list=byId('me-decisions-players'),events=byId('me-decisions-events');
 const rows=projectActiveLabDecisions(frame,activeLab.focus);
 byId('me-decisions-count').textContent=activeLab.focus.length+' on field';
 const fragment=document.createDocumentFragment();
 for(const id of activeLab.focus){
  const row=rows.find(x=>x.id===id);
  const card=document.createElement('div');
  card.className='me-decision-row';
  const header=document.createElement('strong');
  header.textContent=humanPlayer(id);
  const decision=document.createElement('span');
  decision.textContent=row?
    smallSidedDecisionLabels[row.kind]+
    (row.carryPhase?' · '+row.carryPhase.charAt(0).toUpperCase()+
       row.carryPhase.slice(1):'')+
    ' · '+speedToKmh(row.speedMps).toFixed(1)+' km/h'+
    (row.blockedBy?' · blocked by '+humanPlayer(row.blockedBy):''):
    'Waiting for first movement tick';
  card.append(header,decision);
  if(row){
   const target=document.createElement('small');
   target.textContent='Target: '+row.target.x.toFixed(1)+', '+
    row.target.y.toFixed(1)+' m';
   card.append(target);
  }
  const last=lastOnFieldAction.get(id);
  if(last){
   const action=document.createElement('small');
   action.textContent='Last verified action: '+last.kind+
    (last.foot?' · '+last.foot+' foot':'')+' · tick '+last.tick;
   card.append(action);
  }
  fragment.append(card);
 }
 list.replaceChildren(fragment);
 byId('me-decisions-event-count').textContent=
  onFieldDecisionEvents.length+' changes/actions';
 const history=document.createDocumentFragment();
 for(const event of onFieldDecisionEvents.toReversed()){
  const item=document.createElement('li');
  item.textContent='T'+event.tick+' · '+humanPlayer(event.id)+' · '+event.label;
  if(event.physical)item.className='me-decision-native';
  history.append(item);
 }
 events.replaceChildren(history);
}
const inlinePhysics=s=>Object.freeze({
 tick:s.physicsTick??s.tick,
 time:s.timeS??(s.physicsTick??s.tick)*FIXED_DT,
 ball:s.ball,nearGround:toGroundClearance(s.ball.position.z)<=0.02
});
function syncScenarioSurface(){
 const inline=activeScene!==null;
 byId('me-inline-side-control').hidden=!inline;
 byId('me-inline-rating-control').hidden=
  !archiveMode||activeScene?.id!=='carry-solo'||!activeScene.soloCarryLockedPhase;
 const variable=activeScene?.kind==='action';
 byId('me-inline-variant-control').hidden=!variable;
 byId('me-inline-variant-display').textContent=
  String(activeVariantIndex+1).padStart(2,'0')+' / '+SMALL_SIDED_VARIANT_COUNT;
 byId('me-inline-observation').hidden=!archiveMode||!inline;
 byId('me-observation-details').hidden=!inline;
 byId('me-inline-summary').hidden=!inline;
 byId('me-observation-details').open=false;
 byId('me-decisions-details').open=false;
 const ballFree=activeScene?.kind==='movement'&&RUNNING_LAB_SCENARIOS.some(s=>s.id===activeScene.id);
 const showOnField=activeScene?.kind==='action';
 byId('me-decisions-panel').hidden=!archiveMode||!showOnField;
 byId('me-elevation-panel').hidden=showOnField||ballFree;
 byId('advanced-settings').hidden=inline;
 if(inline)byId('advanced-settings').open=false;
 byId('players-toggle').hidden=inline;
 byId('player-controls').hidden=inline||!playersShown;
}
function disposeInline(){
 if(activeLab){activeLab.dispose();activeLab=null;}
 activeScene=null;
}

const say = (message, error = false) => {
  const status=byId('status');
  status.dataset.ready=String(!error&&message.startsWith('Ready'));
  status.textContent = !archiveMode&&!error&&message.startsWith('Ready')?'Ready':message;
  status.classList.toggle('error', error);
};
const fmt = x => x.toFixed(2);
const fmtKmh = mps => fmt(speedToKmh(mps));
const velocityFields = new Set(['vx','vy','vz']);
const displayNumericStep = (field,value,direction) => {
 if(!velocityFields.has(field))return stepNumericValue(field,value,direction);
 const current=Number(value);
 if(String(value).trim()===''||!Number.isFinite(current)||current<-216||current>216)
  return null;
 const next=current+direction; // 1 km/h per arrow; SI physics remains full precision
 return next < -216 || next > 216 ? null : formatNumericValue(next);
};
// Keep field captions inert: no <label for> activation/focus animation.
// Only the input itself and its two arrow buttons receive pointer/keyboard input.
function refreshNumericArrows(field) {
  const input=byId(field);
  for(const button of document.querySelectorAll('[data-me-spin="'+field+'"]')) {
    const direction=Number(button.dataset.direction);
    button.disabled=displayNumericStep(field,input.value,direction)===null;
  }
}
function normalizeNumericField(field) {
  const input=byId(field);
  const formatted=formatNumericValue(input.value);
  if(formatted!==null) input.value=formatted;
  refreshNumericArrows(field);
}
function applyNumericStep(field,direction) {
  const input=byId(field);
  const next=displayNumericStep(field,input.value,direction);
  if(next===null)return;
  input.value=next;
  input.dispatchEvent(new Event('input',{bubbles:true}));
}
function setupNumericFields() {
  for(const field of fields) {
    const input=byId(field);
    input.addEventListener('input',()=>refreshNumericArrows(field));
    input.addEventListener('blur',()=>normalizeNumericField(field));
    input.addEventListener('change',()=>normalizeNumericField(field));
    input.addEventListener('keydown',event=>{
      if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
      event.preventDefault(); // Never use the browser's native step/grid rounding.
      applyNumericStep(field,event.key==='ArrowUp'?1:-1);
    });
  }
  for(const button of document.querySelectorAll('[data-me-spin]')) {
    const field=button.dataset.meSpin;
    const direction=Number(button.dataset.direction);
    if(!fields.includes(field)||(direction!==1&&direction!==-1))
      throw new TypeError('Invalid numeric control');
    button.addEventListener('click',()=>applyNumericStep(field,direction));
  }
}

function loadPreset() {
  const defaults = PRESETS[byId('preset').value];
  for (const key of fields) {
    byId(key).value = formatNumericValue(velocityFields.has(key)?
      speedToKmh(defaults[key]):defaults[key]);
    refreshNumericArrows(key);
  }
  byId('compare-result').textContent = '';
  byId('compare-result').hidden = true;
}
function currentInput() {
  for(const field of fields)normalizeNumericField(field);
  const data = {preset: byId('preset').value, seed: byId('seed').value};
  for (const key of fields) {
    const element = byId(key);
    if (element.value.trim() === '') throw new RangeError('Empty value: ' + key);
    data[key] = velocityFields.has(key)?
      speedFromKmh(Number(element.value)):Number(element.value);
  }
  return data;
}
function restart() {
  if(activeScene){
    const {kind,id}=activeScene,side=byId('me-inline-side').value;
    if(!['home','away'].includes(side))
      throw new TypeError('Original small-sided situation requires HOME/AWAY');
    const next=kind==='action'?
      createControlledActionLab(rapier,id,{shotSide:side,
       variantIndex:activeVariantIndex,shotProfile:activeScene.shotProfile??'power',firstTimeShot:activeScene.firstTimeShot===true,movingGroundReceiver:activeScene.movingGroundReceiver===true,
       ...resolveInlineActionLabOptions(id,{archiveMode,duelTackleProfile:activeScene.duelTackleProfile??'mixed'}),
       // Current Carry varies only starting state, requested phase and
       // attributes, not research impulse or stride overrides.
       carryRunwayStart:id==='carry-solo',
       bodyRelativeCarryStance:!!activeScene.carryMovementLab,
       nativeSoleBrakeTrial:!archiveMode&&id==='carry-solo'&&activeScene.carryMovementLab==='brake',
       soloCarryLockedPhase:activeScene.soloCarryLockedPhase??null,
       soloCarryPlayerAttributes:activeScene.soloCarryLockedPhase?
        uniformSoloCarryAttributes(Number(byId('me-inline-rating').value)):null}):
      createControlledMovementLab(rapier,id,{side});
    if(activeLab)activeLab.dispose();
    if(engine){engine.dispose();engine=null;}
    activeLab=next;
    lastInlineFootballAction=null;
    lastOnFieldAction=new Map();lastMovementKinds=new Map();
    onFieldDecisionEvents=[];
    physicsTickSnapshot=inlinePhysics(next.snapshot());
    history=[physicsTickSnapshot];
    accumulator=0;playing=false;playbackFailure=null;inspectedPlayerId=null;
    byId('player-inspect-choice').value='';
    syncScenarioSurface();
    resetPerformedActions();
    say('Ready · '+(kind==='action'?next.spec.title:next.scene.spec.title)+
      (activeScene.soloCarryLockedPhase?' · fixed '+
       activeScene.soloCarryLockedPhase.toUpperCase()+
       ' · Carry attributes '+byId('me-inline-rating').value:'')+
      ' · '+side.toUpperCase()+(kind==='action'?
       ' · V'+String(activeVariantIndex+1).padStart(2,'0'):'')+
      ' · original Rapier · DEV only');
    render();
    return;
  }
  if(activeLab){activeLab.dispose();activeLab=null;}
  const next = createEngine(rapier, currentInput());
  if (engine) engine.dispose();
  engine = next;
  history = [engine.snapshot()];
  physicsTickSnapshot = history[0];
  playerWorld=createPlayerMovement();playerSnapshot=playerWorld.snapshot();
  inspectedPlayerId=null;byId('player-inspect-choice').value='';
  accumulator = 0;
  playing = false;playbackFailure=null;
  byId('compare-result').textContent = '';
  byId('compare-result').hidden = true;
  syncScenarioSurface();
  say('Ready · ' + ({drop:'Ball Drop',launch:'Ball Launch',roll:'Ball Roll (Grass)',bounce:'Ball Bounce (2 m)'}[engine.scenario.preset]));
  render();
}
function keeperSingleShotFinished(frame){
 const audit=frame?.keeperShotAudit;
 if(!archiveMode&&frame?.blockAudit?.shotTick!=null)return frame.physicsTick-frame.blockAudit.shotTick>=240;
 if(archiveMode||activeScene?.id!=='keeper-1v1'||!audit)return false;
 if(frame.keeperDive?.catchState?.active&&frame.keeperDive.catchState.confirmedTick!==null)return true;
 return audit.shotTick!==null&&(
  (audit.reboundTick!==null&&frame.physicsTick-audit.reboundTick>=24)||frame.physicsTick-audit.shotTick>=240);
}
const carryExerciseFinished=frame=>!archiveMode&&activeScene?.kind==='action'&&carryRunwayFinished(frame);
const carryCompleteMessage=frame=>frame.refereeEvidence?.lastEvent?.kind==='goal'?'Goal observed · Reset for another attempt':'Ball out · Reset for another attempt';
function advance() {
  if(activeLab){
    const old=activeLab.snapshot();
    if(carryExerciseFinished(old)){playing=false;say(carryCompleteMessage(old));return;}
    if(activeScene.carryMovementLab==='change-pace'&&old.physicsTick>=CARRY_MOVEMENT_LABS.find(s=>s.id==='change-pace').durationTicks){playing=false;say('Exercise complete · Reset for another attempt');return;}
    if(activeScene.kind==='action'&&(old.refereeEvidence?.lastEvent||keeperSingleShotFinished(old))){
      playing=false;return;
    }
    const intent=activeScene.carryMovementLab?
     carryMovementLabIntent(activeScene.carryMovementLab,byId('me-inline-side').value,old.physicsTick):null;
    const observed=intent?activeLab.step(intent):activeLab.step();
    if(activeScene.kind==='action'){
      if(archiveMode)trackOnFieldDecisionChanges(observed);
      else recordPerformedActions();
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
    }else if(activeScene.carryMovementLab==='change-pace'&&observed.physicsTick>=CARRY_MOVEMENT_LABS.find(s=>s.id==='change-pace').durationTicks){
      playing=false;say('Exercise complete · Reset for another attempt');
    }else if(keeperSingleShotFinished(observed)){
      playing=false;say('Exercise complete · Reset for another attempt');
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
  const snapshot = engine.step();
  physicsTickSnapshot = snapshot;
  playerSnapshot=playerWorld.step(snapshot.ball.position);
  history.push(snapshot);
  if (history.length > 1400) history.shift();
}
function play() {
  if(playbackFailure){say(playbackFailure,true);return;}
  if(carryExerciseFinished(activeLab?.snapshot())){playing=false;say(carryCompleteMessage(activeLab.snapshot()));return;}
  if(activeScene?.kind==='action'&&(activeLab?.snapshot().refereeEvidence?.lastEvent||keeperSingleShotFinished(activeLab?.snapshot()))){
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
function drawPlayers(ctx,X,Y){
  for(const p of playerSnapshot.players){
    const x=X(p.x),y=Y(p.y),pressing=Object.values(playerSnapshot.pressers).includes(p.id);
    const supporting=Object.values(playerSnapshot.supports).some(run=>run?.playerId===p.id);
    const balancing=Object.values(playerSnapshot.balances).some(b=>b?.playerId===p.id);
    const keeper=p.role==='goalkeeper';
    ctx.beginPath();ctx.arc(x,y,pressing?LAB_MARKER_RADII_PX.pressing:keeper?LAB_MARKER_RADII_PX.goalkeeper:LAB_MARKER_RADII_PX.player,0,Math.PI*2);
    ctx.fillStyle=p.team==='home'?'#a8dfff':'#ffb39a';
    ctx.fill();ctx.strokeStyle=pressing?'#ffdf71':supporting?'#c0f17a':balancing?'#ddbcff':keeper?'#fbdfaa':'#183f36';
    ctx.lineWidth=pressing?2.6:supporting?2.6:balancing?2.6:1.4;ctx.stroke();
    const pointerX=x+Math.cos(p.facingRad)*15,pointerY=y+Math.sin(p.facingRad)*15;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(pointerX,pointerY);
    ctx.strokeStyle=pressing?'#ffdf71':'#142e29';
    ctx.lineWidth=pressing?2.5:1.8;ctx.stroke();
    ctx.fillStyle='#102d2e';ctx.font='bold 11px system-ui';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(String(p.number),x,y+0.5);
    if(p.id===inspectedPlayerId){
      ctx.beginPath();ctx.arc(x,y,16,0,Math.PI*2);
      ctx.strokeStyle='#ffffff';ctx.lineWidth=2.7;ctx.stroke();
    }
  }
}
function renderPlayerReadout(){
  // Four current facts only: the simulation remains entirely autonomous.
  const label=id=>id?id.replace('home-','Home #').replace('away-','Away #'):'None';
  byId('player-pressing').textContent=label(playerSnapshot.pressers.home)+
    ' · '+label(playerSnapshot.pressers.away);
  const thirds={'home-third':'Home third','middle-third':'Middle third',
    'away-third':'Away third'};
  const lanes={'negative-y':'Left flank','central':'Centre','positive-y':'Right flank'};
  const sector=playerSnapshot.ballSector;
  byId('player-ball-sector').textContent=thirds[sector.third]+' · '+lanes[sector.lane];
  const current=inspectedPlayerId?
    playerSnapshot.players.find(p=>p.id===inspectedPlayerId):null;
  byId('player-inspection').textContent=current?
    (current.team==='home'?'Home #':'Away #')+current.number+
    ' · '+current.role+' · ('+fmt(current.x)+', '+fmt(current.y)+') m'+
    ' · '+fmtKmh(Math.hypot(current.vx,current.vy))+' km/h':'Select a player';
  const duty=current?currentObservedPlayerAssignments(playerSnapshot,current.id):null;
  byId('player-inspection-duty').textContent=duty?
    (duty.assignments.length?duty.assignments.join(' + '):duty.fallback):
    'Select a player';
}

function topDown() {
  const c = pitch.getContext('2d'), w = pitch.width, h = pitch.height;
  const {X, Y} = drawPitchMarkings(c, w, h);
  if(activeLab)drawInlinePlayers(c,X,Y);
  else if(playersShown)drawPlayers(c,X,Y);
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
function sideView() {
  const c = elevation.getContext('2d'), w = elevation.width, h = elevation.height;
  c.fillStyle = '#152a34'; c.fillRect(0, 0, w, h);
  const margin = 34, base = h - margin;
  const maxZ = Math.max(4, ...history.map(s => toGroundClearance(s.ball.position.z))) * 1.15;
  const left = Math.max(0, history[history.length - 1].time - 9);
  const right = left + 9;
  const X = t => margin + (t - left) / 9 * (w - margin - 12);
  const Z = z => base - Math.max(0, z) / maxZ * (h - 2 * margin);
  c.strokeStyle = '#6b8b90'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(margin, 12); c.lineTo(margin, base); c.lineTo(w - 12, base); c.stroke();
  c.fillStyle = '#c5dee2'; c.font = '14px system-ui';
  c.fillText('Z (m)', margin + 4, 21); c.fillText('t (s)', w - 48, base + 22);
  c.fillText(fmt(maxZ), 4, Z(maxZ) + 4); c.fillText('0', 16, base + 4);
  c.strokeStyle = '#ffd47c'; c.lineWidth = 3;
  c.beginPath();
  let started = false;
  for (const snap of history) {
    if (snap.time < left) continue;
    const x = X(snap.time), y = Z(toGroundClearance(snap.ball.position.z));
    if (!started) { c.moveTo(x, y); started = true; }
    else c.lineTo(x, y);
  }
  c.stroke();
  if (physicsTickSnapshot) {
    const p = physicsTickSnapshot;
    c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(X(p.time), Z(toGroundClearance(p.ball.position.z)), 5.5, 0, Math.PI * 2); c.fill();
  }
}
function render() {
  if (!physicsTickSnapshot) return;
  topDown(); sideView();
  if(playersShown&&!activeLab)renderPlayerReadout();
  const s = physicsTickSnapshot, p = s.ball.position, v = s.ball.velocity;
  byId('tick').textContent = activeLab?
    'Tick '+s.tick+' · '+fmt(s.time)+' s':fmt(s.time)+' s';
  byId('height').textContent = fmt(toGroundClearance(p.z)) + ' m';
  byId('position').textContent = [p.x, p.y, toGroundClearance(p.z)].map(fmt).join(', ');
  byId('velocity').textContent = [v.x, v.y, v.z].map(fmtKmh).join(', ');
  byId('ground').textContent = s.nearGround ? 'On ground' : 'Airborne';
  byId('ground-speed').textContent = fmtKmh(Math.hypot(v.x,v.y)) + ' km/h';
  // LAB-05: display measured first rebound only after observing its apex.
  // Do not conflate the measured simulation with FIFA turf certification.
  const bounceResult=byId('bounce-result');
  const firstPeak=!activeLab&&engine.scenario.preset==='bounce'
    ? measureBounceHistory(history).firstReboundHeightM : null;
  bounceResult.hidden=firstPeak===null;
  if(firstPeak!==null) {
    const {min,max}=FIFA_TURF_QUALITY_PRO_REFERENCE_M;
    bounceResult.textContent='1st rebound '+fmt(firstPeak)+' m'+
      (firstPeak>=min&&firstPeak<=max?' · reference range':' · outside reference');
  }
  if(activeLab){
    const f=activeLab.snapshot();
    if(archiveMode&&activeScene.kind==='action')renderOnFieldDecisions(f);
    if(archiveMode){
    const detail=activeScene.kind==='action'?
      '· '+f.genuinePhysicalPlayerCount+' real physical '+(f.genuinePhysicalPlayerCount===1?'player':'players')+
      ' · source events '+f.eventCount+
      (lastInlineFootballAction?' · last '+
       lastInlineFootballAction.team.toUpperCase()+' '+
       lastInlineFootballAction.action.toUpperCase()+
       (f.intentDrivenCarry?' gameplay intent / Rapier ball impulse':
        ' native shoe/impulse')+
       (lastInlineFootballAction.contextual?' · contextual choice':''):'')+
      (f.passPairAudit?
       (f.passPairAudit.movingReceiver?' · moving receiver · '+f.passPairAudit.movingReceiver+' · '+(f.passPairAudit.leadTarget?'predicted meeting point':'no lead estimate'):' · stationary target')+' · distance-calibrated ground pass (DEV)'+
       (f.passPairAudit.attempted?
        ' · distance '+f.passPairAudit.targetDistanceM.toFixed(1)+' m'+
        ' · launch '+fmtKmh(f.passPairAudit.launchSpeedMps)+' km/h'+
        ' · impulse '+f.passPairAudit.appliedImpulseNs.toFixed(2)+' Ns'+
        ' · closest target gap '+f.passPairAudit.closestTargetGapM.toFixed(2)+' m'+
        (f.passPairAudit.receiverTick===null?' · receiving contact not observed':
         ' · real receiving shoe START after '+f.passPairAudit.flightTimeS.toFixed(2)+' s'+
         ' · approach '+fmtKmh(f.passPairAudit.receivingContact.priorSampleSpeedMps)+' km/h'+
         ' · after contact '+fmtKmh(f.passPairAudit.receivingContact.postContactSpeedMps)+' km/h'+
         (f.passPairAudit.receivingContact.cushion?' · oriented first touch':' · passive first touch')+
         (f.passPairAudit.receiverFollowThrough?.atOneSecond?
          ' · oriented travel '+fmt(f.passPairAudit.receiverFollowThrough.atOneSecond.directedTravelM??0)+' m'+
           ' · 1s gap '+f.passPairAudit.receiverFollowThrough.atOneSecond.gapM.toFixed(2)+' m':'') ):
        ' · waiting for native passing shoe START'):'')+
      (!f.passPairAudit&&!f.crossPairAudit&&f.latestOrientedReception?
        ' · oriented first touch '+f.latestOrientedReception.actorId+' · '+fmtKmh(Math.hypot(
         f.latestOrientedReception.realPostBallVelocity.x,f.latestOrientedReception.realPostBallVelocity.y))+' km/h':'')+
       (f.crossPairAudit?
       ' · stationary target · lofted cross (DEV)'+
       (f.crossPairAudit.attempted?
        ' · distance '+fmt(f.crossPairAudit.targetDistanceM)+' m'+
        ' · launch '+fmtKmh(f.crossPairAudit.launchSpeedMps)+' km/h'+
        ' · peak height '+fmt(f.crossPairAudit.peakClearanceM)+' m'+
        (f.crossPairAudit.arrival?
         ' · arrival '+fmt(f.crossPairAudit.arrival.timeS)+' s'+
         ' · target gap '+fmt(f.crossPairAudit.arrival.targetGapM)+' m'+
          (f.crossPairAudit.receivingCushion?
           ' · active low-cross cushion · after contact '+fmtKmh(Math.hypot(
            ...Object.values(f.crossPairAudit.receivingCushion.realPostBallVelocity)))+' km/h':'')+
          (f.crossPairAudit.receiverFollowThrough?.atOneSecond?
           ' · oriented touch '+fmt(f.crossPairAudit.receiverFollowThrough.atOneSecond.directedTravelM)+' m'+
           ' · 1s gap '+fmt(f.crossPairAudit.receiverFollowThrough.atOneSecond.gapM)+' m':''):
         ' · flight observation'):' · waiting for native crossing shoe START'):'')+
      (f.shotSoloAudit?.attempted?
        ' · '+LAB_SHOT_LABELS[f.shotSoloAudit.profile]+(f.shotSoloAudit.firstTimeShot?' · first-time · incoming '+fmtKmh(Math.hypot(...Object.values(f.shotSoloAudit.firstTimeEvidence.priorNativeBallVelocity)))+' km/h':'')+' · empty goal · distance '+fmt(f.shotSoloAudit.distanceM)+' m'+
        ' · aim '+fmt(f.shotSoloAudit.aimY)+' m / '+fmt(f.shotSoloAudit.aimCentreZM)+' m'+
         ' · launch '+fmtKmh(f.shotSoloAudit.launchSpeedMps)+' km/h'+
        ' · peak height '+fmt(f.shotSoloAudit.peakClearanceM)+' m'+
        ' · spin '+fmt(f.shotSoloAudit.launchSpinRadS)+' rad/s'+
        (f.shotSoloAudit.profile==='curled'?' · bend '+fmt(f.shotSoloAudit.maxLateralBendM)+' m':'')+
        (f.shotSoloAudit.crossing?' · '+(f.shotSoloAudit.crossing.goal?'goal':'miss')+
         ' · flight '+fmt(f.shotSoloAudit.crossing.timeS)+' s'+
         ' · lateral error '+fmt(f.shotSoloAudit.crossing.lateralErrorM)+' m':''):'')+
      (f.sharedLockedCarry?' · Shared native Carry · real two-shoe Rapier START required':f.nativeFixedCarryResearch?' · Native Carry · real two-shoe Rapier START required':'')+
      (f.soloSprintActiveFootReleaseM===0.06?
       ' · native active-foot release 6 cm (DEV Sprint only)':'')+
      (f.soloSprintPursuitLeadM===0.25?
       ' · adaptive ball-gap pursuit (DEV Sprint only)':'')+
      (f.intentDrivenCarry?' · Solo Carry intent (no shoe-contact claims)':'')+
      (f.soloCarryLockedPhase?
       ' · phase '+f.soloCarryLockedPhase.toUpperCase()+' (locked)'+
       ' · attributes '+f.soloCarryPlayerAttributes.speed+'/99'+
       ' [speed/agility/dribbling/technique]':'')+
      (f.soloCarryLockedPhase&&f.soloCarryPhase?
       ' · player '+fmtKmh(f.soloCarryPhase.playerSpeedMps)+' km/h'+
       ' · ball '+fmtKmh(f.soloCarryPhase.ballSpeedMps)+' km/h'+
       ' · gap '+f.soloCarryPhase.ballGapM.toFixed(2)+' m'+
       ' · '+(f.nativeFixedCarryResearch||f.sharedLockedCarry?'native shoe-confirmed Rapier impulses ':'genuine Rapier carry impulses ')+f.soloCarryMeasurements.appliedCarryImpulses+
       (f.soloCarryMeasurements?
        ' · ball forward '+f.soloCarryMeasurements.ballForwardM.toFixed(2)+' m'+
        ' · peak player '+fmtKmh(f.soloCarryMeasurements.peakPlayerSpeedMps)+' km/h'+
        ' · peak ball '+fmtKmh(f.soloCarryMeasurements.peakBallSpeedMps)+' km/h'+
        ' · mean gap '+f.soloCarryMeasurements.meanGapM.toFixed(2)+' m'+
        ' · gap >1.5m '+f.soloCarryMeasurements.observedOutOfReachTicks+' ticks'+
        ' · recoveries '+f.soloCarryMeasurements.observedRealRecoveryEpisodes+
       (f.nativeFixedCarryResearch||f.sharedLockedCarry?
         ' · effective touches '+f.soloCarryMeasurements.effectiveCarryTouches+
         ' · solver-only touches '+f.soloCarryMeasurements.solverOnlyCarryTouches+
         ' · native impulses last ≤2s '+f.soloCarryMeasurements.nativeRecent2sImpulseCount+
         ' · mean native impulse gap '+
          (f.soloCarryMeasurements.nativeMeanImpulseGapS===null?'—':
           f.soloCarryMeasurements.nativeMeanImpulseGapS.toFixed(2)+' s')+
         ' · mean added impulse '+
          (f.soloCarryMeasurements.nativeMeanAddedImpulseNs===null?'—':
           f.soloCarryMeasurements.nativeMeanAddedImpulseNs.toFixed(2)+' N·s'):'')+
        (f.soloCarryMeasurements.lateSpeedSampleTicks?
         ' · observed late pace '+fmtKmh(f.soloCarryMeasurements.lateMeanSpeedMps)+' km/h':''):''):'')+
      (f.nativeDribbleAudit?' · real native carries '+
       f.nativeDribbleAudit.appliedCarryActions+
       (f.nativeDribbleAudit.soloCarry?
        ' · shoe contacts '+f.nativeDribbleAudit.nativePhysicalShoeStarts+
        ' · STARTs without Carry '+
         f.nativeDribbleAudit.nativeShoeStartsWithoutCarryImpulse+
        ' · overlap frames '+
         f.nativeDribbleAudit.nativeBothFeetActiveTicks:'')+
       ' · native releases '+f.nativeDribbleAudit.attackerShoeEnds+
       ' · independent recontacts '+f.nativeDribbleAudit.independentRecontacts+
       ' · ball path '+f.nativeDribbleAudit.ballPath2DM.toFixed(2)+' m'+
       ' · peak lift '+(f.nativeDribbleAudit.peakGroundClearanceM*100).toFixed(1)+' cm'+
       (f.nativeDribbleAudit.meanAppliedTouchIntervalTicks===null?'':
        ' · touch gap '+(f.nativeDribbleAudit.meanAppliedTouchIntervalTicks/60).toFixed(2)+' s'): '')+
      (f.smallSidedNativeBodyGuard?.lowerLegBallContacts.length?
       ' · real body–ball '+f.smallSidedNativeBodyGuard.lowerLegBallContacts.length:'')+
      (f.smallSidedNativeBodyGuard?.nativeOpposingTorsoPairs.length?
       ' · opposing body pairs '+f.smallSidedNativeBodyGuard.nativeOpposingTorsoPairs.length:'')+
      (f.refereeEvidence?.lastEvent?' · '+
       f.refereeEvidence.lastEvent.kind.toUpperCase()+' verified crossing':'')+
      (f.matchTimeline?' · provisional '+
       f.matchTimeline.provisionalScore.home+'–'+
       f.matchTimeline.provisionalScore.away:''):
      '· directional movement '+(f.focusId??'')+
      ' · live Rapier ball · tick '+f.tick+
      ' · speed '+fmtKmh(f.readout.focusSpeedMps)+' km/h'+
      ' · turn '+f.readout.totalTurnRad.toFixed(2)+' rad'+
      ' · brake peak '+f.readout.maxObservedBrakeMps2.toFixed(2)+' m/s²'+
      ' · path '+f.readout.pathM.toFixed(2)+' m'+
      (f.readout.witnessed?' · movement witnessed':' · movement pending')+
      ' · no shoe-ball action or possession claimed';
    byId('me-inline-observation').textContent=detail+
      ' · no official result';
    }else renderActiveMetrics(f);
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
      f.collectiveControl?(f.refereeEvidence?.lastEvent?(f.refereeEvidence.lastEvent.kind==='goal'?'Goal observed':'Ball out'):f.collectiveControl.keeperHold?'Ball held':f.collectiveControl.kind==='controlled'?'Ball controlled':f.collectiveControl.delivery?.kind==='shot'?'Shot in flight':f.collectiveControl.delivery?'Pass in flight':'Loose ball'):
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
   ['Deflection',keeper.deflection?({reversed:'Reversed',redirected:'Redirected',slowed:'Slowed'})[keeper.deflection.kind]:keeper.parryTick!==null?'Foot parry':'—'],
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
// ME-PHYS-03 diagnostic simulations are independent of the active lab engine.
function tableRow(tbody,values) {
  const row=document.createElement('tr');
  values.forEach(value=>{
    const cell=document.createElement('td');
    cell.textContent=value;
    row.appendChild(cell);
  });
  tbody.appendChild(row);
}

function drawRollComparison(runs) {
  const canvas=byId('metrics-roll-chart'),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=38,right=w-12,top=37,bottom=h-27;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  const x=t=>left+(right-left)*t/ROLL_OBSERVATION_SECONDS;
  const y=v=>bottom-(bottom-top)*v/6.4;
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.fillStyle='#c5dee2';c.font='12px system-ui';c.textAlign='center';
  for(const t of [0,4,8,12]){
    c.fillText(String(t),x(t),h-9);
  }
  c.textAlign='right';
  for(const v of [0,2,4,6])c.fillText(fmtKmh(v),left-7,y(v)+4);
  const colors=['#93dccc','#ffd47c','#82aaf0'];
  for(const [i,run] of runs.entries()){
    c.strokeStyle=colors[i];c.lineWidth=i===1?3:2;
    c.beginPath();
    run.checkpoints.forEach((p,j)=>{
      if(j===0)c.moveTo(x(p.timeS),y(p.speedMps));
      else c.lineTo(x(p.timeS),y(p.speedMps));
    });
    c.stroke();
    const legendX=left+i*155;
    c.fillStyle=colors[i];c.fillRect(legendX,13,15,3);
    c.font='11px system-ui';c.textAlign='left';
    c.fillText(fmtKmh(run.launchSpeedMps)+' km/h'+(run.launchSpeedMps===4?' · base':''),legendX+20,19);
  }
}

// Compare measured contact-point sliding velocity for identical 14.4 km/h launches.
function drawSpinComparison(trials) {
  const canvas=byId('metrics-spin-chart'),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=38,right=w-12,top=37,bottom=h-27;
  const x=t=>left+(right-left)*t/SPIN_OBSERVATION_SECONDS;
  const y=slip=>bottom-(bottom-top)*slip/4.4;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.fillStyle='#c5dee2';c.font='12px system-ui';c.textAlign='center';
  for(const t of [0,2,4,7])c.fillText(String(t),x(t),h-9);
  c.textAlign='right';
  for(const v of [0,2,4])c.fillText(fmtKmh(v),left-7,y(v)+4);
  const colors=['#93dccc','#ffd47c','#82aaf0'];
  for(const [i,trial] of trials.entries()){
    c.strokeStyle=colors[i];c.lineWidth=trial.spinFraction===0?3:2;
    c.beginPath();
    trial.checkpoints.forEach((p,j)=>{
      if(j===0)c.moveTo(x(p.timeS),y(p.slipMps));
      else c.lineTo(x(p.timeS),y(p.slipMps));
    });
    c.stroke();
    const lx=left+i*155;
    c.fillStyle=colors[i];c.fillRect(lx,13,15,3);
    c.font='11px system-ui';c.textAlign='left';
    c.fillText(fmt(100*trial.spinFraction)+'% spin',lx+20,19);
  }
}

function renderSpinMetrics(trials) {
  const summary=byId('metrics-spin-rows');
  summary.replaceChildren();
  for(const run of trials){
    const one=run.checkpoints.find(p=>p.timeS===1);
    const travel=run.distanceToStopM??run.finalDistanceM;
    tableRow(summary,[
      fmt(run.spinFraction*100)+'%',
      run.transitionTimeS===null?'Not observed':fmt(run.transitionTimeS),
      run.stoppedAtS===null?'Not reached':fmt(run.stoppedAtS),
      fmt(travel),
      fmtKmh(one.speedMps)+' km/h',
      one.energyRetainedFraction===null?'—':fmt(one.energyRetainedFraction*100)+'%'
    ]);
  }
  const checkpointBody=byId('metrics-spin-checkpoints');
  checkpointBody.replaceChildren();
  for(const item of trials[0].checkpoints){
    tableRow(checkpointBody,[
      fmt(item.timeS)+' s',
      ...trials.map(run=>{
        const p=run.checkpoints.find(v=>v.timeS===item.timeS);
        return fmtKmh(p.speedMps)+' / '+fmtKmh(p.slipMps)+' / '+fmt(p.angularSpeedRadS)+' / '+fmt(p.totalKineticJ);
      })
    ]);
  }
  drawSpinComparison(trials);
}

function drawNaturalGrassComparison(trials) {
  const canvas=byId('metrics-grass-chart'),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=38,right=w-12,top=37,bottom=h-27;
  const x=time=>left+(right-left)*time/12;
  const y=speed=>bottom-(bottom-top)*speed/4.4;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.fillStyle='#c5dee2';c.font='12px system-ui';c.textAlign='center';
  for(const t of [0,4,8,12])c.fillText(String(t),x(t),h-9);
  c.textAlign='right';
  for(const speed of [0,2,4])c.fillText(fmtKmh(speed),left-7,y(speed)+4);
  const colors=['#93dccc','#ffd47c','#82aaf0'];
  for(const [i,trial] of trials.entries()){
    c.strokeStyle=colors[i];c.lineWidth=trial.isDefault?3:2;c.beginPath();
    trial.checkpoints.forEach((point,j)=>{
      if(j===0)c.moveTo(x(point.timeS),y(point.speedMps));
      else c.lineTo(x(point.timeS),y(point.speedMps));
    });
    c.stroke();
    const lx=left+i*164;
    c.fillStyle=colors[i];c.fillRect(lx,13,15,3);
    c.font='11px system-ui';c.textAlign='left';
    c.fillText(fmt(trial.configuredDecelerationMps2)+(trial.isDefault?' · default':''),lx+20,19);
  }
}

function renderNaturalGrassMetrics(grass) {
  const tbody=byId('metrics-grass-rows');
  tbody.replaceChildren();
  const base=grass.trials.find(t=>t.isDefault);
  const baseDistance=base.distanceToStopM??base.lastObservedDistanceM;
  for(const trial of grass.trials){
    const distance=trial.distanceToStopM??trial.lastObservedDistanceM;
    const difference=distance-baseDistance;
    tableRow(tbody,[
      fmt(trial.configuredDecelerationMps2)+(trial.isDefault?' · default':''),
      trial.observedDecelerationMps2===null?'Not observed':fmt(trial.observedDecelerationMps2),
      fmtKmh(trial.steadyWindowMaxSlipMps),
      trial.stoppedAtS===null?'Not observed':fmt(trial.stoppedAtS),
      fmt(distance),
      trial.isDefault?'Baseline':(difference>=0?'+':'')+fmt(difference)+' m'
    ]);
  }
  const points=byId('metrics-grass-checkpoints');
  points.replaceChildren();
  for(const first of grass.trials[0].checkpoints){
    tableRow(points,[
      fmt(first.timeS)+' s',
      ...grass.trials.map(trial=>{
        const value=trial.checkpoints.find(p=>p.timeS===first.timeS);
        return fmtKmh(value.speedMps)+' / '+fmt(value.distanceM)+' / '+fmtKmh(value.contactSlipMps);
      })
    ]);
  }
  byId('metrics-grass-note').textContent=
    'Observed speed slope fitted over 0.50–2.00 s, with measured max contact slip in that window. '+
    'The experimental 0.80 m/s² default is retained: the reference range does not '+
    'justify changing the one universal Football Conductor pitch coefficient.';
  drawNaturalGrassComparison(grass.trials);
}

function drawFlightBaseline(report) {
  const canvas=byId('metrics-flight-chart'),c=canvas.getContext('2d');
  const width=canvas.width,height=canvas.height,left=38,right=width-12,top=35,bottom=height-27;
  const x=time=>left+(right-left)*time/2.5;
  const y=metres=>bottom-(bottom-top)*metres/7;
  c.fillStyle='#152a34';c.fillRect(0,0,width,height);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.font='12px system-ui';c.fillStyle='#c5dee2';c.textAlign='center';
  for(const t of [0,1,2])c.fillText(String(t),x(t),height-9);
  c.textAlign='right';
  for(const h of [0,2,4,6])c.fillText(String(h),left-7,y(h)+4);
  for(const [index,key,color] of [[0,'observedClearanceM','#93dccc'],
      [1,'idealClearanceM','#ffd47c']]){
    c.lineWidth=index===0?3:2;c.strokeStyle=color;c.beginPath();
    report.checkpoints.forEach((point,j)=>{
      if(j===0)c.moveTo(x(point.timeS),y(point[key]));
      else c.lineTo(x(point.timeS),y(point[key]));
    });
    c.stroke();
    const legendX=left+index*200;
    c.fillStyle=color;c.fillRect(legendX,13,15,3);
    c.font='11px system-ui';c.textAlign='left';
    c.fillText(index===0?'Rapier':'Ideal (no air forces)',legendX+20,19);
  }
}

function renderFlightMetrics(flight) {
  const tbody=byId('metrics-flight-rows');
  tbody.replaceChildren();
  for(const [label,actual,ideal] of [
    ['First ground contact (s)',flight.observedFirstContactTimeS,flight.idealFirstContactTimeS],
    ['First-flight XY travel (m)',flight.observedFirstContactDistanceM,flight.idealFirstContactDistanceM],
    ['Maximum underside height (m)',flight.observedApex.heightM,flight.idealApex.heightM],
    ['Time of maximum height (s)',flight.observedApex.timeS,flight.idealApex.timeS]
  ])tableRow(tbody,[label,actual===null?'Not observed':fmt(actual),fmt(ideal)]);
  const checkpoints=byId('metrics-flight-checkpoints');
  checkpoints.replaceChildren();
  for(const point of flight.checkpoints)
    tableRow(checkpoints,[
      fmt(point.timeS)+' s',fmt(point.observedClearanceM),
      fmt(point.idealClearanceM),fmt(point.horizontalDifferenceM)
    ]);
  byId('metrics-flight-note').textContent=
    'Maximum airborne deviation from continuous ideal: XY '+
    fmt(flight.maxHorizontalDeviationM)+' m; Z '+fmt(flight.maxVerticalDeviationM)+
    ' m. No drag/Magnus; fixed-step integration differs slightly from ideal calculus.';
  drawFlightBaseline(flight);
}

function drawAirDragComparison(comparison) {
  const canvas=byId('metrics-drag-chart'),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=38,right=w-12,top=37,bottom=h-27;
  const x=t=>left+(right-left)*t/2.5;
  const y=metres=>bottom-(bottom-top)*metres/7;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.fillStyle='#c5dee2';c.font='12px system-ui';c.textAlign='center';
  for(const t of [0,1,2])c.fillText(String(t),x(t),h-9);
  c.textAlign='right';
  for(const v of [0,2,4,6])c.fillText(fmtKmh(v),left-7,y(v)+4);
  for(const [index,flight,label,color] of [
    [0,comparison.baseline,'Cd=0 baseline','#93dccc'],
    [1,comparison.dragOnly,'Cd=0.24 experimental','#ffd47c']
  ]){
    c.strokeStyle=color;c.lineWidth=index===0?3:2;c.beginPath();
    flight.checkpoints.forEach((p,j)=>{
      if(j===0)c.moveTo(x(p.timeS),y(p.observedClearanceM));
      else c.lineTo(x(p.timeS),y(p.observedClearanceM));
    });
    c.stroke();
    const lx=left+index*207;
    c.fillStyle=color;c.fillRect(lx,13,15,3);
    c.font='11px system-ui';c.textAlign='left';c.fillText(label,lx+20,19);
  }
}
function renderAirDragMetrics(comparison) {
  const base=comparison.baseline,drag=comparison.dragOnly;
  const rows=byId('metrics-drag-rows');rows.replaceChildren();
  const data=[
    ['First ground contact (s)',base.observedFirstContactTimeS,drag.observedFirstContactTimeS],
    ['First-flight XY travel (m)',base.observedFirstContactDistanceM,drag.observedFirstContactDistanceM],
    ['Maximum underside height (m)',base.observedApex.heightM,drag.observedApex.heightM],
    ['Apex time (s)',base.observedApex.timeS,drag.observedApex.timeS]
  ];
  for(const [label,a,b] of data)
    tableRow(rows,[label,a===null?'Not observed':fmt(a),b===null?'Not observed':fmt(b)]);
  const points=byId('metrics-drag-checkpoints');points.replaceChildren();
  for(const p of base.checkpoints){
    const d=drag.checkpoints.find(q=>q.timeS===p.timeS);
    tableRow(points,[
      fmt(p.timeS)+' s',
      fmt(p.observedClearanceM)+' / '+fmt(p.horizontalDistanceM),
      d?fmt(d.observedClearanceM)+' / '+fmt(d.horizontalDistanceM):'After contact'
    ]);
  }
  byId('metrics-drag-note').textContent=
    'First-flight distance change: '+
    (comparison.distanceDeltaM===null?'Not observed':
      (comparison.distanceDeltaM>=0?'+':'')+fmt(comparison.distanceDeltaM)+' m')+
    '; apex change: '+(comparison.apexDeltaM>=0?'+':'')+fmt(comparison.apexDeltaM)+
    ' m. Drag-only diagnostic, no Magnus or wind; normal LAB-02 remains Cd=0.';
  drawAirDragComparison(comparison);
}


function drawSpeedDragCurve(report) {
  const canvas=byId('metrics-speed-curve-chart'),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=45,right=w-15,top=35,bottom=h-27;
  const x=v=>left+(right-left)*v/35,y=cd=>bottom-(bottom-top)*cd/0.5;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.fillStyle='#c5dee2';c.font='11px system-ui';c.textAlign='center';
  for(const v of [0,7,12,19,32,35])c.fillText(fmtKmh(v),x(v),h-9);
  c.textAlign='right';
  for(const v of [0,0.2,0.4])c.fillText(v.toFixed(2),left-7,y(v)+4);
  c.strokeStyle='#93dccc';c.lineWidth=2;c.beginPath();
  report.knots.forEach((k,i)=>i?c.lineTo(x(k.speedMps),y(k.cd)):
    c.moveTo(x(k.speedMps),y(k.cd)));c.stroke();
  for(const k of report.knots){
    c.fillStyle=k.evidence.startsWith('Euro')?'#ffd47c':'#93dccc';
    c.beginPath();c.arc(x(k.speedMps),y(k.cd),3.5,0,2*Math.PI);c.fill();
  }
  c.font='11px system-ui';c.fillStyle='#93dccc';c.textAlign='left';
  c.fillText('Hypothesis / interpolated',left+4,17);
  c.fillStyle='#ffd47c';c.fillText('Measured: 68.4 & 115.2 km/h',left+240,17);
}
function drawSpeedDragRange(report) {
  const canvas=byId('metrics-speed-range-chart'),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=40,right=w-16,top=34,bottom=h-27;
  const x=v=>left+(right-left)*(v-7)/(30-7);
  const y=v=>bottom-(bottom-top)*v/70;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.fillStyle='#c5dee2';c.font='11px system-ui';c.textAlign='center';
  for(const v of [7,15,30])c.fillText(fmtKmh(v),x(v),h-9);
  c.textAlign='right';
  for(const v of [0,20,40,60])c.fillText(fmtKmh(v),left-7,y(v)+4);
  for(const [i,key,label,color] of [
    [0,'zero','Cd=0','#93dccc'],
    [1,'fixed','Cd=0.24','#ffd47c'],
    [2,'variable','Cd(v)','#a8a6ff']
  ]){
    c.strokeStyle=color;c.lineWidth=2;c.beginPath();
    report.trials.forEach((t,j)=>{
      const v=t[key].observedFirstContactDistanceM;
      if(v===null)return;
      if(j===0)c.moveTo(x(t.launchVxMps),y(v));
      else c.lineTo(x(t.launchVxMps),y(v));
    });
    c.stroke();
    c.fillStyle=color;c.font='11px system-ui';c.textAlign='left';
    c.fillRect(left+i*145,13,13,3);c.fillText(label,left+i*145+18,18);
  }
}
function renderSpeedDragMetrics(report) {
  const rows=byId('metrics-speed-rows'),points=byId('metrics-speed-checkpoints');
  rows.replaceChildren();points.replaceChildren();
  for(const trial of report.trials){
    for(const [key,label] of [['zero','Cd=0'],['fixed','Cd=0.24'],['variable','Cd(v)']]){
      const run=trial[key];
      tableRow(rows,[
        fmtKmh(trial.launchVxMps),label,fmt(run.initialCd),fmt(run.cdAtOneSecond),
        run.observedFirstContactTimeS===null?'Not observed':fmt(run.observedFirstContactTimeS),
        run.observedFirstContactDistanceM===null?'Not observed':fmt(run.observedFirstContactDistanceM),
        fmt(run.observedApex.heightM),fmt(run.mechanicalEnergyLostAtOneSecondJ)
      ]);
    }
    for(const p of trial.zero.checkpoints){
      const cell=k=>{
        const found=trial[k].checkpoints.find(q=>q.timeS===p.timeS);
        return found?fmt(found.clearanceM)+' / '+fmt(found.distanceM):'Not observed';
      };
      tableRow(points,[fmtKmh(trial.launchVxMps),fmt(p.timeS)+' s',
        cell('zero'),cell('fixed'),cell('variable')]);
    }
  }
  byId('metrics-speed-note').textContent=
    'Experimental continuous Cd(v) sensitivity; only 68.4/115.2 km/h Cd reference values '+
    'and the approximate 43.2 km/h transition are supported by the cited study. '+
    'Low-speed knots and interpolation are hypotheses. Energy lost is measured '+ 
    'mechanical energy change by 1s (includes Rapier numerical effects), not isolated aerodynamic work. '+
    'No wind/Magnus, no active-world mutation, normal LAB-02 remains Cd=0, one universal grass model.';
  drawSpeedDragCurve(report);drawSpeedDragRange(report);
}


function drawMagnusSeries(report, canvasId, keys, metric) {
  const canvas=byId(canvasId),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=40,right=w-13,top=37,bottom=h-28;
  const selected=keys.map(k=>report.runs.find(run=>run.key===k.key));
  const lastTime=Math.max(2,...selected.map(run=>run.trail.at(-1)?.timeS??0));
  const values=selected.flatMap(run=>run.trail.map(p=>
    metric==='lateral'?p.lateralM:p.heightM));
  const bound=Math.max(metric==='lateral'?0.5:2,...values.map(Math.abs))*1.1;
  const x=t=>left+(right-left)*t/lastTime;
  const y=value=>metric==='lateral'?
    bottom-(bottom-top)*(value+bound)/(2*bound):
    bottom-(bottom-top)*value/bound;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  if(metric==='lateral'){
    c.beginPath();c.moveTo(left,y(0));c.lineTo(right,y(0));c.stroke();
  }
  c.fillStyle='#c5dee2';c.font='11px system-ui';c.textAlign='center';
  for(const t of [0,1,2,3]){
    if(t<=lastTime)c.fillText(String(t),x(t),h-9);
  }
  c.textAlign='right';
  for(const v of metric==='lateral'?[-bound,0,bound]:[0,bound/2,bound]){
    c.fillText(v.toFixed(1),left-7,y(v)+4);
  }
  keys.forEach((entry,i)=>{
    const run=selected[i];
    c.strokeStyle=entry.color;c.lineWidth=2;c.beginPath();
    run.trail.forEach((p,j)=>{
      const value=metric==='lateral'?p.lateralM:p.heightM;
      if(j)c.lineTo(x(p.timeS),y(value));
      else c.moveTo(x(p.timeS),y(value));
    });c.stroke();
    c.fillStyle=entry.color;c.fillRect(left+i*154,13,13,3);
    c.textAlign='left';c.fillText(entry.label,left+i*154+18,19);
  });
}

function renderMagnusMetrics(report) {
  const rows=byId('metrics-magnus-rows'),points=byId('metrics-magnus-checkpoints');
  rows.replaceChildren();points.replaceChildren();
  for(const run of report.runs){
    const flight=run.flight;
    tableRow(rows,[
      run.label,fmt(run.initialSpinRps),fmt(run.spinAtOneRps),
      fmt(run.liftClAtOne),fmt(run.lateralAtOneM),
      fmt(flight.observedApex.heightM),
      flight.observedFirstContactDistanceM===null?'Not observed':
        fmt(flight.observedFirstContactDistanceM),
      flight.observedFirstContactTimeS===null?'Not observed':
        fmt(flight.observedFirstContactTimeS),
      fmt(run.translationPotentialEnergyDeltaAtOneJ)
    ]);
    for(const point of run.checkpoints){
      tableRow(points,[run.label,fmt(point.timeS)+' s',
        point.observed?fmt(point.lateralM)+' / '+fmt(point.heightM):'Not observed']);
    }
  }
  byId('metrics-magnus-note').textContent=
    'Side-spin sign symmetry residual at 1 s: '+
    fmt(report.measuredSignSymmetryAtOneM)+' m; baseline Cd='+fmt(report.dragCd)+
    ' is the SAME experimental drag in all five runs. Cl slope and cap are '+
    'hypotheses, not calibrated soccer-ball coefficients. Mechanical energy '+
    'change is translational kinetic + gravitational potential; excludes spin '+
    'energy and includes integration error. No gameplay Magnus, no wind or '+
    'new field profiles; normal LAB-02 remains Cd=0.';
  drawMagnusSeries(report,'metrics-magnus-side-chart',[
    {key:'side-positive',label:'+Side spin',color:'#93dccc'},
    {key:'none',label:'No spin',color:'#c5dee2'},
    {key:'side-negative',label:'−Side spin',color:'#ffd47c'}
  ],'lateral');
  drawMagnusSeries(report,'metrics-magnus-height-chart',[
    {key:'topspin',label:'Topspin',color:'#ffd47c'},
    {key:'none',label:'No spin',color:'#c5dee2'},
    {key:'backspin',label:'Backspin',color:'#a8a6ff'}
  ],'height');
}


function drawCombinedFlightComparison(report, id, lines, measure, maximum) {
  const canvas=byId(id),c=canvas.getContext('2d');
  const width=canvas.width,height=canvas.height,left=42,right=width-14,top=32,bottom=height-26;
  const yLimit=Math.max(1,maximum)*1.2;
  const x=value=>left+(right-left)*(measure==='lateral'?value/2.5:(value-7)/(30-7));
  const y=value=>measure==='lateral'?
    bottom-(bottom-top)*(value+yLimit)/(2*yLimit):
    bottom-(bottom-top)*value/yLimit;
  c.fillStyle='#152a34';c.fillRect(0,0,width,height);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  if(measure==='lateral'){c.beginPath();c.moveTo(left,y(0));c.lineTo(right,y(0));c.stroke();}
  c.fillStyle='#c5dee2';c.font='11px system-ui';c.textAlign='center';
  for(const v of measure==='lateral'?[0,0.5,1,1.5,2,2.5]:[7,15,30])
    c.fillText(String(v),x(v),height-9);
  c.textAlign='right';
  for(const v of measure==='lateral'?[-yLimit,0,yLimit]:[0,yLimit/2,yLimit])
    c.fillText(v.toFixed(1),left-5,y(v)+4);
  lines.forEach((line,index)=>{
    const points=line.values;
    c.strokeStyle=line.color;c.lineWidth=2;c.beginPath();
    points.forEach((p,i)=>i?c.lineTo(x(p[0]),y(p[1])):c.moveTo(x(p[0]),y(p[1])));
    c.stroke();c.fillStyle=line.color;c.fillRect(left+index*124,11,12,3);
    c.font='11px system-ui';c.textAlign='left';c.fillText(line.label,left+index*124+16,17);
  });
}
function renderCombinedFlightMetrics(report) {
  const rows=byId('metrics-combined-rows'),points=byId('metrics-combined-checkpoints');
  rows.replaceChildren();points.replaceChildren();
  const keys=report.modes.map(m=>m.key);
  for(const trial of report.trials){
    for(const mode of report.modes){
      const r=trial[mode.key];
      tableRow(rows,[
        fmtKmh(trial.vxMps),trial.spinLabel+' ('+(trial.spinRps===0?'0':'±'+fmt(trial.spinRps))+')',
        mode.label,fmt(r.cdAtOne),fmt(r.clAtOne),fmt(r.lateralAtOneM),
        fmt(r.apexHeightM),
        r.firstFlightDistanceM===null?'Not observed':fmt(r.firstFlightDistanceM),
        r.firstContactTimeS===null?'Not observed':fmt(r.firstContactTimeS),
        fmt(r.mechanicalEnergyDeltaAtOneJ)
      ]);
    }
    for(const timeS of report.checkpointSeconds){
      const cell=key=>{
        const cp=trial[key].checkpoints.find(p=>p.timeS===timeS);
        return cp?.observed?fmt(cp.lateralM)+' / '+fmt(cp.heightM):'Not observed';
      };
      tableRow(points,[fmtKmh(trial.vxMps),trial.spinLabel,fmt(timeS)+' s',...keys.map(cell)]);
    }
  }
  byId('metrics-combined-note').textContent=
    '36 measured worlds · same initial actual Rapier spin within each matched group. '+
    'No-spin Magnus-only equals no forces; no-spin combined equals Cd(v)-only. '+
    'Instantaneous lift power = F_lift · velocity = 0 (up to numerical rounding). '+
    'Cd(v) and Cl are research hypotheses, not global calibrated ball coefficients. '+
    'Energy is translational plus gravitational, excluding rotational energy; '+
    'discrete solver effects apply. Normal LAB-02 stays Cd=0, zero Magnus, one universal grass.';
  const at=(vx,spin)=>report.trials.find(t=>t.vxMps===vx&&t.spinKey===spin);
  const tracks=[
    {key:'combined',spin:'positive',label:'Both +Z',color:'#93dccc'},
    {key:'combined',spin:'negative',label:'Both −Z',color:'#ffd47c'},
    {key:'drag',spin:'positive',label:'Drag only',color:'#c5dee2'}
  ].map(line=>({
    ...line,values:at(15,line.spin)[line.key].trail
      .filter(p=>p.timeS<=2.5).map(p=>[p.timeS,p.lateralM])
  }));
  const lateralLimit=Math.max(1,...tracks.flatMap(l=>l.values.map(p=>Math.abs(p[1]))));
  drawCombinedFlightComparison(report,'metrics-combined-side-chart',tracks,'lateral',lateralLimit);
  const ranges=[
    {key:'baseline',label:'No forces',color:'#c5dee2'},
    {key:'drag',label:'Cd(v)',color:'#93dccc'},
    {key:'magnus',label:'Magnus',color:'#ffd47c'},
    {key:'combined',label:'Combined',color:'#a8a6ff'}
  ].map(line=>({
    ...line,values:report.launchVxMps.map(v=>[v,at(v,'positive')[line.key].firstFlightDistanceM])
  }));
  const upper=Math.max(20,...ranges.flatMap(line=>line.values.map(point=>point[1]??0)));
  drawCombinedFlightComparison(report,'metrics-combined-distance-chart',ranges,'distance',upper);
}


function drawCalibrationAudit(report,canvasId,kind) {
  const canvas=byId(canvasId),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=46,right=w-16,top=32,bottom=h-27;
  const side=kind==='side',maxX=side?0.4:35,maxY=side?0.35:0.5;
  const x=value=>left+(right-left)*value/maxX;
  const y=value=>bottom-(bottom-top)*value/maxY;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.fillStyle='#c5dee2';c.font='11px system-ui';c.textAlign='center';
  for(const v of side?[0,0.1,0.2,0.3,0.4]:[0,7,12,19,32,35])
    c.fillText(side?v.toFixed(1):String(v),x(v),h-9);
  c.textAlign='right';
  for(const v of side?[0,0.1,0.2,0.3]:[0,0.2,0.4])
    c.fillText(v.toFixed(2),left-7,y(v)+4);
  c.strokeStyle='#93dccc';c.lineWidth=2;c.beginPath();
  const data=side?report.sideAnchors:report.dragAnchors;
  const knots=side?report.currentMagnusSlope:null;
  for(let i=0;i<=140;i++){
    const value=maxX*i/140;
    const coefficient=side?Math.min(report.currentMagnusCap,knots*value):
      // The drag audit uses source-backed values from the shared Cd(v)
      // evaluator at render time, supplied by the physics-diagnostics report.
      speedDependentDragCdForPlot(value);
    i?c.lineTo(x(value),y(coefficient)):c.moveTo(x(value),y(coefficient));
  }
  c.stroke();
  c.fillStyle='#ffd47c';
  for(const point of data){
    const vx=side?point.meanSpinParameter:point.airspeedMps;
    const coeff=side?point.measuredMeanCs:point.measuredCd;
    c.beginPath();c.arc(x(vx),y(coeff),4,0,Math.PI*2);c.fill();
  }
  c.font='11px system-ui';c.textAlign='left';
  c.fillStyle='#93dccc';c.fillText('Existing prototype',left,16);
  c.fillStyle='#ffd47c';c.fillText('Published anchors',left+175,16);
}

function renderCalibrationEvidence(report){
  const drag=byId('metrics-calibration-drag-rows'),
    side=byId('metrics-calibration-side-rows');
  drag.replaceChildren();side.replaceChildren();
  for(const point of report.dragAnchors)
    tableRow(drag,[fmtKmh(point.airspeedMps),fmt(point.measuredCd),
      fmt(point.prototypeCd),fmt(point.signedDifference)]);
  for(const point of report.sideAnchors)
    tableRow(side,[fmt(point.meanSpinParameter),fmt(point.measuredMeanCs),
      fmt(point.currentProxyCl),fmt(point.signedDifference)]);
  byId('metrics-calibration-note').textContent=
    report.stage+' · Mean absolute (indicative, NOT calibrated) Cs vs current Cl '+
    'difference at three published mean-Sp samples = '+
    fmt(report.meanAbsSideDifference)+
    '. Agreement at two Cd anchors is by construction, NOT independent validation. '+
    report.keyFinding+' Reference provenance: '+report.referenceBall+'. Calibration blocked: '+report.blockers.join(' ');
  drawCalibrationAudit(report,'metrics-calibration-cd-chart','drag');
  drawCalibrationAudit(report,'metrics-calibration-cs-chart','side');
}


function drawUniversalBallReadiness(report) {
  const canvas=byId('metrics-universal-range-chart'),c=canvas.getContext('2d');
  const width=canvas.width,height=canvas.height,left=66,right=width-18,top=29,bottom=height-33;
  const min=45,max=55;
  const x=v=>left+(right-left)*(v-min)/(max-min);
  c.fillStyle='#152a34';c.fillRect(0,0,width,height);
  c.strokeStyle='#587079';c.lineWidth=1;c.beginPath();
  c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.font='11px system-ui';c.fillStyle='#c5dee2';c.textAlign='center';
  for(const value of [45,47,49,51,53,55])c.fillText(String(value),x(value),height-13);
  const marks=report.orientationEvidence.orientations;
  const palette=['#93dccc','#ffd47c'];
  marks.forEach((o,i)=>{
    const y=top+28+i*37;
    c.strokeStyle=palette[i];c.lineWidth=3;
    c.beginPath();c.moveTo(x(min),y);c.lineTo(x(o.rangeM),y);c.stroke();
    c.fillStyle=palette[i];c.beginPath();c.arc(x(o.rangeM),y,4,0,2*Math.PI);c.fill();
    c.fillStyle='#c5dee2';c.textAlign='right';c.fillText(o.key,left-9,y+4);
    c.textAlign='left';c.fillText(o.rangeM.toFixed(2)+' m',x(o.rangeM)+9,y+4);
  });
  c.fillStyle='#c5dee2';c.textAlign='center';
  c.fillText('Calculated range (m), NOT measured trajectories',width/2,height-2);
}

function renderUniversalBallReadiness(report) {
  const orientation=byId('metrics-universal-orientation-rows');
  const gates=byId('metrics-universal-gates');
  orientation.replaceChildren();gates.replaceChildren();
  for(const o of report.orientationEvidence.orientations){
    tableRow(orientation,[
      o.key,fmt(o.rangeM),fmt(o.subcriticalMeanCd),
      fmt(o.supercriticalMeanCd),fmt(o.fullRangeMeanCd)
    ]);
  }
  for(const gate of report.gates){
    tableRow(gates,[gate.name,gate.state.toUpperCase(),gate.reason]);
  }
  byId('metrics-universal-range-note').textContent=
    'One physical Trionda specimen, A-90 vs B-90 static orientations at 108 km/h '+
    'and 30°: modeled range difference '+fmt(report.orientationSpanM)+
    ' m ('+fmt(report.orientationSpanPercentOfMean)+'% of the mean). '+
    'Published results are simulations from wind-tunnel Cd(v), NOT observed landings.';
  byId('metrics-universal-readiness').textContent=
    report.stage+' · available '+report.summary.available+
    ' / partial '+report.summary.partial+' / missing '+report.summary.missing+
    '. Gameplay calibration approved: NO. '+report.nextEvidenceRequest+' '+
    report.note;
  drawUniversalBallReadiness(report);
}


function renderCalibrationDatasetIntake(report){
  const rows=byId('metrics-intake-sources');
  rows.replaceChildren();
  for(const source of report.sources){
    tableRow(rows,[
      source.label,source.evidence+' · '+source.access,
      source.calibrationRole.toUpperCase(),source.holdoutRole.toUpperCase()
    ]);
  }
  byId('metrics-intake-status').textContent=report.stage+
    ' · verified matched bundles: '+report.verifiedMatchedBundles+
    '. Gameplay eligibility: NO. '+report.rightsBlocker+' '+report.scope;
}


// ME-PHYS-18 — draw actual, pre-contact Rapier positions, not a parametric
// bend approximation. The TOP view shares one pixel-per-metre scale across
// forward and lateral directions; choosing another speed changes the zoom
// and displays that scale explicitly. The side view labels its own axes.
function drawLiteratureFlightTrajectories(report,vxMps){
  const speed=report.speeds.find(v=>v===vxMps)??30;
  const runs=report.cases.filter(c=>c.vxMps===speed);
  const pick=key=>runs.find(r=>r.spinKey===key);
  if(runs.length!==3)throw new Error('Incomplete literature trajectory A/B');
  const series=[
    {spin:'plus',model:'current',color:'#93dccc',dash:[],label:'Old +Z'},
    {spin:'plus',model:'literature',color:'#ffd47c',dash:[],label:'Candidate +Z'},
    {spin:'minus',model:'current',color:'#93dccc',dash:[6,4],label:'Old −Z'},
    {spin:'minus',model:'literature',color:'#ffd47c',dash:[6,4],label:'Candidate −Z'},
    {spin:'none',model:'literature',color:'#c5dee2',dash:[3,5],label:'No spin'}
  ].map(spec=>({
    ...spec,
    run:pick(spec.spin)[spec.model]
  }));
  const all=series.flatMap(line=>[
    ...line.run.preContactTrail,
    ...(line.run.firstContactPoint?[line.run.firstContactPoint]:[])
  ]);
  const maxForward=Math.max(1,...all.map(p=>p.forwardM));
  const maxSide=Math.max(1,...all.map(p=>Math.abs(p.lateralM)));
  const maxHeight=Math.max(1,...all.map(p=>p.undersideM));
  const sky='#152a34',grid='#526873',text='#c5dee2';
  const draw=(id,view)=>{
    const canvas=byId(id),ctx=canvas.getContext('2d');
    const w=canvas.width,h=canvas.height;
    const l=49,r=w-14,t=31,b=h-33,cy=(t+b)/2;
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    const map=view==='top'?
      // Equal px/m in both axes: no visual exaggeration of the curve.
      (()=>{const scale=Math.min((r-l-8)/(maxForward*1.08),
        (b-t-12)/(2*maxSide*1.12));
        return {scale, x:p=>l+p.forwardM*scale,
          y:p=>cy-p.lateralM*scale,
          topRange:(b-t)/(2*scale)};})():
      (()=>{const xs=(r-l-8)/(maxForward*1.08),zs=(b-t-8)/(maxHeight*1.12);
        return {scale:xs,x:p=>l+p.forwardM*xs,
          y:p=>b-p.undersideM*zs,verticalScale:zs};})();
    ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.setLineDash([]);
    ctx.beginPath();ctx.moveTo(l,t);ctx.lineTo(l,b);
    ctx.lineTo(r,b);if(view==='top'){ctx.moveTo(l,cy);ctx.lineTo(r,cy);}
    ctx.stroke();
    ctx.font='11px system-ui';ctx.fillStyle=text;ctx.textAlign='center';
    const tick=maxForward>30?10:maxForward>14?5:2;
    for(let q=0;q<=maxForward*1.04;q+=tick){
      ctx.fillText(String(q),l+q*map.scale,h-11);
    }
    ctx.textAlign='right';
    const ymax=view==='top'?Math.max(2,Math.floor(map.topRange)):Math.ceil(maxHeight);
    const yTick=view==='top'?(ymax>=8?5:ymax>=4?2:1):(ymax>=6?2:1);
    if(view==='top'){
      for(let v=-ymax;v<=ymax;v+=yTick){
        const yy=cy-v*map.scale;if(yy>=t&&yy<=b)
          ctx.fillText(String(v),l-7,yy+4);
      }
    }else{
      for(let v=0;v<=ymax;v+=yTick)
        ctx.fillText(String(v),l-7,b-v*map.verticalScale+4);
    }
    ctx.fillStyle=text;ctx.textAlign='left';
    ctx.fillText(view==='top'?'Y lateral (m)':'Z underside (m)',l+2,16);
    ctx.textAlign='right';ctx.fillText('X forward (m)',r,16);
    ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();
    for(const line of series){
      const path=[...line.run.preContactTrail];
      if(line.run.firstContactPoint)path.push(line.run.firstContactPoint);
      ctx.strokeStyle=line.color;ctx.lineWidth=line.spin==='none'?1.3:2.3;
      ctx.setLineDash(line.dash);ctx.beginPath();
      path.forEach((p,i)=>i?ctx.lineTo(map.x(p),map.y(p)):
        ctx.moveTo(map.x(p),map.y(p)));
      ctx.stroke();ctx.setLineDash([]);
      if(line.run.oneSecondPoint&&line.spin!=='none'){
        const p=line.run.oneSecondPoint;
        ctx.fillStyle=line.color;ctx.beginPath();
        ctx.arc(map.x(p),map.y(p),3,0,Math.PI*2);ctx.fill();
      }
      if(line.run.firstContactPoint&&line.spin!=='none'){
        const p=line.run.firstContactPoint,x=map.x(p),y=map.y(p);
        ctx.beginPath();ctx.moveTo(x-3,y-3);ctx.lineTo(x+3,y+3);
        ctx.moveTo(x-3,y+3);ctx.lineTo(x+3,y-3);
        ctx.strokeStyle=line.color;ctx.stroke();
      }
    }
    ctx.restore();
    return map.scale;
  };
  const scale=draw('metrics-literature-topdown','top');
  draw('metrics-literature-elevation','side');
  byId('metrics-literature-trajectory-note').textContent=
    fmtKmh(speed)+' km/h (forward X launch), vz=36 km/h, 0/±6 rev/s Z; '+
    'top-down 1:1 axes ('+scale.toFixed(1)+' px per metre, speed-specific zoom). '+
    'Teal = previous, amber = candidate, gray = no spin; solid +Z / dashed −Z; '+
    'dot = 1 s, cross = first ground contact. All paths stop at contact. '+
    'Side view has separately labelled vertical scale. Simulated, NOT measured.';
}


let stopFlightPlayback=()=>{};
let pauseFlightPlayback=()=>{};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseFlightPlayback();});

// Playback has NO Rapier reference and never steps, resets or mutates the LAB.
// The original fixed-step observations are immutable and each model freezes
// at its own recorded first contact. Interpolation only smooths those points.
function drawAnimatedFlightPair(state){
  const pair=state.pair,frame=sampleFlightPlaybackPair(pair,state.timeS);
  const runs=[
    {label:'Previous',run:pair.previous,point:frame.previous,color:'#93dccc'},
    {label:'Candidate',run:pair.candidate,point:frame.candidate,color:'#ffd47c'}
  ];
  const all=runs.flatMap(r=>r.run.points);
  // Fix the visual frame for BOTH spin signs at a given speed, so
  // switching +Z to -Z cannot silently change the displayed zoom.
  const maxX=Math.max(1,...all.map(p=>p.forwardM),state.bounds.maxX);
  const maxY=Math.max(1,...all.map(p=>Math.abs(p.lateralM)),state.bounds.maxY);
  const maxZ=Math.max(1,...all.map(p=>p.undersideM),state.bounds.maxZ);
  const draw=(id,mode)=>{
    const canvas=byId(id),ctx=canvas.getContext('2d');
    const w=canvas.width,h=canvas.height,l=49,r=w-14,t=27,b=h-32,mid=(t+b)/2;
    const scale=mode==='xy'?
      Math.min((r-l-8)/(maxX*1.1),(b-t-12)/(2*maxY*1.12)):
      (r-l-8)/(maxX*1.1);
    const scaleZ=(b-t-8)/(maxZ*1.12);
    const x=p=>l+p.forwardM*scale;
    const y=p=>mode==='xy'?mid-p.lateralM*scale:b-p.undersideM*scaleZ;
    ctx.fillStyle='#152a34';ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='#526873';ctx.lineWidth=1;ctx.setLineDash([]);
    ctx.beginPath();ctx.moveTo(l,t);ctx.lineTo(l,b);ctx.lineTo(r,b);
    if(mode==='xy'){ctx.moveTo(l,mid);ctx.lineTo(r,mid);}ctx.stroke();
    ctx.fillStyle='#c5dee2';ctx.font='11px system-ui';ctx.textAlign='left';
    ctx.fillText(mode==='xy'?'Y lateral (m) · equal XY scale':'Z clearance (m)',l+2,14);
    ctx.textAlign='right';ctx.fillText('X forward (m)',r,14);
    ctx.textAlign='center';
    const step=maxX>30?10:maxX>14?5:2;
    for(let v=0;v<=maxX;v+=step)ctx.fillText(String(v),l+v*scale,h-10);
    ctx.textAlign='right';
    const limit=mode==='xy'?Math.floor((b-t)/(2*scale)):Math.ceil(maxZ);
    const tick=limit>=8?5:limit>=4?2:1;
    if(mode==='xy'){
      for(let v=-limit;v<=limit;v+=tick){
        const pos=mid-v*scale;if(pos>=t&&pos<=b)ctx.fillText(String(v),l-7,pos+4);
      }
    }else{
      for(let v=0;v<=limit;v+=tick){
        const pos=b-v*scaleZ;if(pos>=t&&pos<=b)ctx.fillText(String(v),l-7,pos+4);
      }
    }
    ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();
    for(const line of runs){
      const path=line.run.points;
      const trace=(points)=>{
        ctx.beginPath();
        points.forEach((p,i)=>i?ctx.lineTo(x(p),y(p)):ctx.moveTo(x(p),y(p)));
        ctx.stroke();
      };
      ctx.strokeStyle=line.color;ctx.lineWidth=1;
      ctx.globalAlpha=0.23;trace(path);ctx.globalAlpha=1;
      ctx.lineWidth=2.3;
      const covered=path.filter(p=>p.timeS<=line.point.timeS+1e-9);
      if(!covered.length)covered.push(path[0]);
      if(Math.abs(covered.at(-1).timeS-line.point.timeS)>1e-8)
        covered.push(line.point);
      trace(covered);
      const px=x(line.point),py=y(line.point);
      ctx.beginPath();ctx.arc(px,py,line.label==='Previous'?7:4.5,0,Math.PI*2);
      if(line.label==='Previous'){ctx.strokeStyle=line.color;ctx.lineWidth=2.8;ctx.stroke();}
      else{ctx.fillStyle=line.color;ctx.fill();}
      if(line.point.phase==='contact'){
        ctx.strokeStyle=line.color;ctx.lineWidth=1.5;ctx.beginPath();
        ctx.moveTo(px-7,py-7);ctx.lineTo(px+7,py+7);
        ctx.moveTo(px-7,py+7);ctx.lineTo(px+7,py-7);ctx.stroke();
      }
    }
    ctx.restore();
    return scale;
  };
  const pixelPerMetre=draw('metrics-animation-topdown','xy');
  draw('metrics-animation-elevation','xz');
  const timeOutput=byId('metrics-animation-time');
  timeOutput.textContent=frame.timeS.toFixed(2)+' s';
  byId('metrics-animation-timeline').value=String(Math.round(frame.timeS*100));
  const status=byId('metrics-animation-status');
  const lastPhases=status.dataset.phasePrevious+'/'+status.dataset.phaseCandidate;
  status.dataset.phasePrevious=frame.previous.phase;
  status.dataset.phaseCandidate=frame.candidate.phase;
  status.dataset.timeS=frame.timeS.toFixed(3);
  const p=frame.previous,c=frame.candidate;
  const gapM=Math.hypot(c.forwardM-p.forwardM,c.lateralM-p.lateralM);
  status.dataset.horizontalGapM=gapM.toFixed(3);
  status.dataset.previousLateralM=p.lateralM.toFixed(3);
  status.dataset.candidateLateralM=c.lateralM.toFixed(3);
  status.textContent=
    'Previous: '+p.phase+' (contact '+pair.previous.impactTimeS.toFixed(2)+' s) · '+
    'Candidate: '+c.phase+' (contact '+pair.candidate.impactTimeS.toFixed(2)+' s). '+
    'Lateral Y: '+p.lateralM.toFixed(2)+' / '+c.lateralM.toFixed(2)+' m · '+
    'XY separation: '+gapM.toFixed(2)+' m. '+
    'Top-down 1:1: '+pixelPerMetre.toFixed(1)+' px/m. Simulated only.';
  // Update the screen-reader live region ONLY for actual contact-phase
  // transitions. The frame-by-frame text above must not speak at 60Hz.
  if(lastPhases!==p.phase+'/'+c.phase)
    byId('metrics-animation-announcement').textContent=
      'Previous ball '+p.phase+', candidate ball '+c.phase+
      ', at '+frame.timeS.toFixed(2)+' seconds.';
}
function configureAnimatedFlightPair(report){
  stopFlightPlayback(); // Cancel previous RAF when reopening/recalculating Metrics.
  const speed=byId('metrics-animation-speed');
  const legacySpeed=byId('metrics-literature-speed');
  const spin=byId('metrics-animation-spin');
  const slider=byId('metrics-animation-timeline');
  const play=byId('metrics-animation-play');
  const reset=byId('metrics-animation-reset');
  const state={pair:null,timeS:0,playing:false,startedAtMs:null,
    playOffsetS:0,raf:null,bounds:null};
  const stop=()=>{
    state.playing=false;state.startedAtMs=null;
    if(state.raf!==null)cancelAnimationFrame(state.raf);
    state.raf=null;play.textContent='Play';
  };
  pauseFlightPlayback=stop;
  stopFlightPlayback=()=>{
    stop();state.timeS=0;
    if(state.pair)drawAnimatedFlightPair(state);
  };
  const choose=()=>{
    stop();
    const vx=Number(speed.value);
    const row=report.cases.find(c=>c.vxMps===vx&&c.spinKey===spin.value);
    state.pair=prepareFlightPlaybackPair(row);
    const both=report.cases.filter(c=>c.vxMps===vx&&
      (c.spinKey==='plus'||c.spinKey==='minus')).map(prepareFlightPlaybackPair);
    const all=both.flatMap(entry=>[
      ...entry.previous.points,...entry.candidate.points
    ]);
    state.bounds={
      maxX:Math.max(1,...all.map(p=>p.forwardM)),
      maxY:Math.max(1,...all.map(p=>Math.abs(p.lateralM))),
      maxZ:Math.max(1,...all.map(p=>p.undersideM))
    };
    state.timeS=0;slider.max=String(Math.ceil(state.pair.durationS*100));
    slider.value='0';
    drawAnimatedFlightPair(state);
  };
  const tick=now=>{
    state.raf=null;
    if(!state.playing)return;
    if(!byId('metrics-dialog').open){stop();return;}
    if(state.startedAtMs===null)state.startedAtMs=now;
    state.timeS=flightPlaybackWallTime({
      startedAtMs:state.startedAtMs,nowMs:now,offsetS:state.playOffsetS,
      durationS:state.pair.durationS
    });
    drawAnimatedFlightPair(state);
    if(state.timeS>=state.pair.durationS){stop();return;}
    state.raf=requestAnimationFrame(tick);
  };
  speed.onchange=()=>{
    legacySpeed.value=speed.value;
    drawLiteratureFlightTrajectories(report,Number(speed.value));
    choose();
  };
  legacySpeed.onchange=()=>{
    speed.value=legacySpeed.value;
    drawLiteratureFlightTrajectories(report,Number(speed.value));
    choose();
  };
  spin.onchange=choose;
  slider.oninput=()=>{
    stop();
    state.timeS=Math.min(state.pair.durationS,Number(slider.value)/100);
    drawAnimatedFlightPair(state);
  };
  play.onclick=()=>{
    if(state.playing){stop();return;}
    if(state.timeS>=state.pair.durationS)state.timeS=0;
    state.playing=true;state.startedAtMs=null;
    state.playOffsetS=state.timeS;
    play.textContent='Pause';
    drawAnimatedFlightPair(state);
    state.raf=requestAnimationFrame(tick);
  };
  reset.onclick=()=>{stop();state.timeS=0;drawAnimatedFlightPair(state);};
  speed.value=legacySpeed.value;
  choose(); // Never autoplay; also respects reduced-motion preferences.
}

function renderAerodynamicDecisionReview(){
  // Pure instantaneous snapshots only: no physics stepping, no parameter fit.
  const audit=reviewAerodynamicCandidate();
  const rows=byId('metrics-aero-review-rows');
  rows.replaceChildren();
  for(const point of audit.rows){
    tableRow(rows,[
      fmtKmh(point.speedMps)+' km/h',
      fmt(point.spinRps)+' rev/s',
      point.spinParameter.toFixed(3),
      point.previousCl.toFixed(3)+' / '+point.candidateCl.toFixed(3),
      point.liftRatio===null?'—':point.liftRatio.toFixed(2)+'×',
      point.previousCd.toFixed(3)+' / '+point.candidateCd.toFixed(3)
    ]);
  }
  byId('metrics-aero-review-verdict').textContent=
    audit.decision+' · at 108 km/h and 6 rev/s, lift coefficient '+
    audit.highSpeed.previousCl.toFixed(3)+' (previous) versus '+
    audit.highSpeed.candidateCl.toFixed(3)+' (candidate), '+
    audit.highSpeed.liftRatio.toFixed(2)+'× at the identical instantaneous speed. '+
    audit.limitation+' Gameplay approved: NO.';
}

function renderSpinAxisDiagnostics(report){
  const rows=byId('metrics-spin-axis-rows');
  rows.replaceChildren();
  const paired=(a,b)=>a===null||b===null?'Not observed':fmt(a)+' / '+fmt(b);
  for(const c of report.cases){
    tableRow(rows,[
      c.label,
      paired(c.previous.initialLiftN.y,c.candidate.initialLiftN.y),
      paired(c.previous.initialLiftN.z,c.candidate.initialLiftN.z),
      paired(c.previous.atOne?.lateralM??null,c.candidate.atOne?.lateralM??null),
      paired(c.previous.atOne?.clearanceM??null,c.candidate.atOne?.clearanceM??null),
      paired(c.previous.firstContactTimeS,c.candidate.firstContactTimeS)
    ]);
  }
  const canvas=byId('metrics-spin-axis-elevation'),ctx=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=50,right=w-14,top=30,bottom=h-30;
  const styles=[
    {key:'none',color:'#c5dee2'},
    {key:'topspin',color:'#ffd47c'},
    {key:'backspin',color:'#93dccc'}
  ];
  const chosen=styles.map(style=>({style,data:report.cases.find(c=>c.key===style.key)}));
  const points=chosen.flatMap(o=>['previous','candidate'].flatMap(mode=>
    [...o.data[mode].trajectory,...(o.data[mode].impact?[o.data[mode].impact]:[])]));
  const maxX=Math.max(1,...points.map(p=>p.forwardM))*1.06;
  const maxZ=Math.max(1,...points.map(p=>p.clearanceM))*1.12;
  const sx=x=>left+x/maxX*(right-left),sy=z=>bottom-z/maxZ*(bottom-top);
  ctx.fillStyle='#152a34';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#587079';ctx.lineWidth=1;ctx.setLineDash([]);
  ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left,bottom);ctx.lineTo(right,bottom);ctx.stroke();
  ctx.fillStyle='#c5dee2';ctx.font='11px system-ui';ctx.textAlign='left';
  ctx.fillText('Z clearance (m)',left+4,14);
  ctx.fillText('X (m) — previous dashed / candidate solid',left+132,h-8);
  ctx.textAlign='right';
  for(let n=0;n<=4;n++)ctx.fillText((maxZ*n/4).toFixed(1),left-7,sy(maxZ*n/4)+4);
  ctx.textAlign='center';
  for(let n=0;n<=4;n++)ctx.fillText((maxX*n/4).toFixed(0),sx(maxX*n/4),h-15);
  for(const {style,data} of chosen){
    for(const mode of ['previous','candidate']){
      const trial=data[mode];
      const samples=[...trial.trajectory,...(trial.impact?[trial.impact]:[])];
      ctx.strokeStyle=style.color;ctx.lineWidth=mode==='candidate'?2.5:1.5;
      ctx.setLineDash(mode==='previous'?[5,4]:[]);
      ctx.beginPath();
      samples.forEach((p,i)=>i?ctx.lineTo(sx(p.forwardM),sy(p.clearanceM)):
        ctx.moveTo(sx(p.forwardM),sy(p.clearanceM)));
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);ctx.font='11px system-ui';ctx.textAlign='left';
  ctx.fillStyle='#c5dee2';ctx.fillText('No spin',left+7,top+14);
  ctx.fillStyle='#ffd47c';ctx.fillText('Topspin (+Y)',left+78,top+14);
  ctx.fillStyle='#93dccc';ctx.fillText('Backspin (−Y)',left+200,top+14);
  byId('metrics-spin-axis-note').textContent=
    report.independentWorlds+' isolated 60 Hz Rapier flights; launch X 54 km/h, '+
    'VZ 36 km/h, 6 rev/s or zero. All values are previous / candidate. '+
    report.assumption+' Gameplay approved: NO.';
}

function renderSpinDecayDiagnostics(report){
  const rows=byId('metrics-spin-decay-rows');
  rows.replaceChildren();
  const pair=(a,b)=>a===null||b===null?'Not observed':fmt(a)+' / '+fmt(b);
  for(const trial of report.cases){
    const old=trial.previous,latest=trial.candidate;
    tableRow(rows,[trial.label,
      trial.decayRatePerS.toFixed(2)+' s⁻¹',
      pair(old.atOne?.spinRevS??null,latest.atOne?.spinRevS??null),
      pair(old.atOne?.lateralM??null,latest.atOne?.lateralM??null),
      pair(old.atOne?.undersideM??null,latest.atOne?.undersideM??null),
      pair(old.firstContactTimeS,latest.firstContactTimeS)
    ]);
  }
  const canvas=byId('metrics-spin-decay-chart'),ctx=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=48,right=w-14,top=26,bottom=h-32;
  const curves=[
    {rate:0,color:'#c5dee2',name:'0.00'},
    {rate:0.2,color:'#93dccc',name:'0.20'},
    {rate:0.5,color:'#ffd47c',name:'0.50'}
  ];
  const selected=curves.map(c=>({
    ...c,samples:report.cases.find(r=>r.axis==='side-plus'&&r.decayRatePerS===c.rate)
      .previous.checkpoints.filter(Boolean)
  }));
  const maxT=report.checkpoints.at(-1),sx=t=>left+t/maxT*(right-left);
  const sy=spin=>bottom-spin/6.7*(bottom-top);
  ctx.fillStyle='#152a34';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#587079';ctx.lineWidth=1;ctx.setLineDash([]);
  ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left,bottom);ctx.lineTo(right,bottom);ctx.stroke();
  ctx.fillStyle='#c5dee2';ctx.font='11px system-ui';ctx.textAlign='left';
  ctx.fillText('Actual spin (rev/s)',left+5,14);
  ctx.fillText('Time in flight (s)',right-95,h-7);
  ctx.textAlign='right';
  for(const n of [0,2,4,6])ctx.fillText(String(n),left-8,sy(n)+4);
  ctx.textAlign='center';
  for(const t of [0,0.5,1,1.5])ctx.fillText(t.toFixed(1),sx(t),h-17);
  for(const line of selected){
    ctx.strokeStyle=line.color;ctx.lineWidth=2.4;ctx.beginPath();
    line.samples.forEach((s,i)=>i?ctx.lineTo(sx(s.timeS),sy(s.spinRevS)):
      ctx.moveTo(sx(s.timeS),sy(s.spinRevS)));
    ctx.stroke();
  }
  ctx.font='11px system-ui';ctx.textAlign='left';
  selected.forEach((line,i)=>{
    ctx.fillStyle=line.color;ctx.fillText('λ='+line.name, left+8+i*96,top+15);
  });
  byId('metrics-spin-decay-note').textContent=
    report.independentWorlds+' independent 60 Hz Rapier flights; '+
    'signed 3D spin, air-only rate comparison, true first-contact cutoff. '+
    'All numeric pairs are previous / candidate. '+
    report.disclaimer+' Gameplay approved: NO.';
}

function renderContactImpactDiagnostics(report){
  const rows=byId('metrics-contact-impact-rows');
  rows.replaceChildren();
  for(const item of report.cases){
    const pre=item.pre,post=item.post;
    tableRow(rows,[
      item.label,
      fmtKmh(pre.verticalSpeedMps),
      fmtKmh(post.verticalSpeedMps),
      fmt(item.effectiveStepRestitution),
      item.firstReboundHeightM===null?'Not observed':fmt(item.firstReboundHeightM),
      fmtKmh(pre.contactSlipMps.magnitude),
      fmtKmh(post.contactSlipMps.magnitude),
      fmtKmh(post.velocityMps.x),
      fmt(item.deltaSpinRevS),
      fmt(item.energyRetainedFraction*100)+'%',
      fmt(item.observedEnergyGainJ)
    ]);
  }
  byId('metrics-contact-impact-note').textContent=
    report.independentWorlds+' disposable 60 Hz Rapier impact worlds; '+
    '14.4 km/h forward, 2 m underside drop, 6 rev/s signed spin or zero, '+
    'one fixed grass collider. '+report.limitation+
    ' Calibrated to real turf: NO. Gameplay approved: NO.';
}

function renderLiftInputContributions(report){
  const rows=byId('metrics-lift-input-rows');
  rows.replaceChildren();
  const force=v=>Math.abs(v)<0.005?'0.00':fmt(v);
  for(const r of report.rows){
    tableRow(rows,[
      r.ratePerS.toFixed(2)+' s⁻¹',
      r.model==='previous'?'Previous':'Candidate',
      force(r.initialSideLiftN),
      force(r.observedSideLiftN),
      force(r.velocityContributionN),
      force(r.spinContributionN),
      force(r.totalDeltaN),
      force(r.closureResidualN)
    ]);
  }
  byId('metrics-lift-input-note').textContent=
    report.decision+' · 6 rows, 4 pure force evaluations each, '+
    report.newRapierWorlds+' new Rapier worlds; at '+
    fmt(report.timeS)+' s, all trajectories are airborne. '+
    report.caveat+' Gameplay approved: NO.';
}

function renderSpinRetentionReview(report){
  const rows=byId('metrics-spin-retention-rows');
  rows.replaceChildren();
  for(const trial of report.rows){
    tableRow(rows,[
      trial.ratePerS.toFixed(2)+' s⁻¹',
      fmt(trial.previous.spinRetainedFraction*100)+'% / '+
        fmt(trial.candidate.spinRetainedFraction*100)+'%',
      fmt(trial.previous.spinLostFraction*100)+'% / '+
        fmt(trial.candidate.spinLostFraction*100)+'%',
      fmt(trial.previous.lossRatioToPublished)+'× / '+
        fmt(trial.candidate.lossRatioToPublished)+'×'
    ]);
  }
  const study=report.observation;
  byId('metrics-spin-retention-note').textContent=
    report.decision+' · Published single-trial spin retention '+
    fmt(100*study.spinRetainedFraction)+'% in '+
    fmt(study.source.spinIntervalS)+' s (approximately '+
    fmt(study.source.spinInitialRevS)+' → '+fmt(study.source.spinLaterRevS)+
    ' rev/s). Ball-speed retention '+fmt(100*study.speedRetainedFraction)+
    '% in '+fmt(study.source.speedIntervalS)+' s. '+report.note+
    ' Gameplay approved: NO.';
}

function renderLiteratureCandidate(report){
  const rows=byId('metrics-literature-rows');rows.replaceChildren();
  const pair=(a,b)=>fmt(a)+' / '+fmt(b);
  for(const entry of report.cases){
    tableRow(rows,[
      fmtKmh(entry.vxMps)+' km/h',entry.spinLabel,
      pair(entry.current.cdAtOne,entry.literature.cdAtOne),
      pair(entry.current.clAtOne,entry.literature.clAtOne),
      pair(entry.current.lateralAtOneM,entry.literature.lateralAtOneM),
      pair(entry.current.firstFlightDistanceM,entry.literature.firstFlightDistanceM)
    ]);
  }
  renderAerodynamicDecisionReview();
  const speedSelect=byId('metrics-literature-speed');
  drawLiteratureFlightTrajectories(report,Number(speedSelect.value));
  configureAnimatedFlightPair(report);
  byId('metrics-literature-note').textContent=
    report.label+' · '+report.independentWorlds+
    ' independent 60Hz worlds (same initial spin). '+
    'Model calibrated: NO · Gameplay approved: NO. '+report.note;
  const canvas=byId('metrics-literature-cl-chart'),c=canvas.getContext('2d');
  const w=canvas.width,h=canvas.height,left=49,right=w-16,top=29,bottom=h-28;
  const sx=value=>left+(right-left)*value/8;
  const sy=value=>bottom-(bottom-top)*value/0.3;
  c.fillStyle='#152a34';c.fillRect(0,0,w,h);
  c.strokeStyle='#587079';c.lineWidth=1;
  c.beginPath();c.moveTo(left,top);c.lineTo(left,bottom);c.lineTo(right,bottom);c.stroke();
  c.fillStyle='#c5dee2';c.font='11px system-ui';c.textAlign='center';
  for(const r of [0,2,4,6,8])c.fillText(String(r),sx(r),h-8);
  c.textAlign='right';
  for(const cl of [0,0.1,0.2,0.3])c.fillText(cl.toFixed(2),left-7,sy(cl)+4);
  const lines=[
    {color:'#93dccc',label:'Current: min(0.25, 0.6 × Sp)',get:r=>Math.min(0.25,0.6*0.11*r*2*Math.PI/20)},
    {color:'#ffd47c',label:'Candidate: 0.25(1−exp(−0.5 × rev/s))',get:r=>0.25*(1-Math.exp(-0.5*r))}
  ];
  // Current curve illustration assumes v=20m/s for Sp; the candidate uses
  // perpendicular rev/s. Table coefficients use *actual* Rapier velocities.
  lines.forEach(line=>{
    c.strokeStyle=line.color;c.lineWidth=2;c.beginPath();
    for(let i=0;i<=80;i++){
      const r=i/10;i?c.lineTo(sx(r),sy(line.get(r))):c.moveTo(sx(r),sy(line.get(r)));
    }
    c.stroke();
  });
  c.font='10px system-ui';c.textAlign='left';
  c.fillStyle='#93dccc';c.fillText('Current Cl (72 km/h)',left,15);
  c.fillStyle='#ffd47c';c.fillText('Candidate Cl',left+185,15);
}

function renderPhysicsMetrics(report) {
  const bounceBody=byId('metrics-bounce-rows');
  bounceBody.replaceChildren();
  for(const b of report.bounce.impacts){
    tableRow(bounceBody,[
      '#'+b.number,fmt(b.impactTimeS),
      b.intervalSincePreviousS===null?'—':fmt(b.intervalSincePreviousS),
      b.apexHeightM===null?'Not resolved':fmt(b.apexHeightM),
      b.energyRetainedFraction===null?'—':fmt(100*b.energyRetainedFraction)+'%'
    ]);
  }
  if(!report.bounce.impacts.length)
    tableRow(bounceBody,['—','No impact observed','—','—','—']);
  byId('metrics-bounce-stop').textContent=report.bounce.settledAtS===null
    ?'No sustained rest observed within '+fmt(BOUNCE_OBSERVATION_SECONDS)+' s'
    :'Sustained rest after '+fmt(report.bounce.settledAtS)+' s';
  const rollBody=byId('metrics-roll-rows');
  rollBody.replaceChildren();
  const baseline=report.rolling.find(r=>r.launchSpeedMps===4);
  const baselineDistance=baseline.distanceToStopM??baseline.finalDistanceM;
  for(const run of report.rolling){
    const distance=run.distanceToStopM??run.finalDistanceM;
    const difference=distance-baselineDistance;
    tableRow(rollBody,[
      fmtKmh(run.launchSpeedMps)+' km/h',
      run.stoppedAtS===null?'Not reached':fmt(run.stoppedAtS),
      fmt(distance),
      fmt(run.finalPositionM.x)+', '+fmt(run.finalPositionM.y),
      run.launchSpeedMps===4?'Baseline':(difference>=0?'+':'')+fmt(difference)+' m'
    ]);
  }
  const checkpointBody=byId('metrics-roll-checkpoints');
  checkpointBody.replaceChildren();
  for(const checkpoint of report.rolling[0].checkpoints){
    const values=report.rolling.map(run=>{
      const point=run.checkpoints.find(p=>p.timeS===checkpoint.timeS);
      return fmtKmh(point.speedMps)+' / '+fmt(point.distanceM)+' / '+
        (point.slipMps===null?'—':fmtKmh(point.slipMps));
    });
    tableRow(checkpointBody,[fmt(checkpoint.timeS)+' s',...values]);
  }
  byId('metrics-roll-note').textContent='Distance at stop when observed; otherwise at '+
    fmt(ROLL_OBSERVATION_SECONDS)+' s. All runs share the same grass model.';
  byId('metrics-config').textContent=report.version+' · 60 Hz · fixed reference scenarios';
  drawRollComparison(report.rolling);
  renderSpinMetrics(report.spinTrials);
  renderNaturalGrassMetrics(report.naturalGrass);
  renderFlightMetrics(report.flight);
  renderAirDragMetrics(report.dragComparison);
  renderSpeedDragMetrics(report.speedDragComparison);
  renderMagnusMetrics(report.magnusComparison);
  renderCombinedFlightMetrics(report.combinedFlightComparison);
  renderCalibrationEvidence(report.calibrationEvidence);
  renderUniversalBallReadiness(report.universalBallReadiness);
  renderCalibrationDatasetIntake(report.calibrationDataIntake);
  renderLiteratureCandidate(report.literatureCandidateComparison);
}

function measurePhysics() {
  const button=byId('measure');
  if(!rapier||button.disabled)return;
  button.disabled=true;
  try{
    const before=engine.snapshot();
    const result=runPhysicsDiagnostics(rapier);
    renderPhysicsMetrics(result);
    renderSpinAxisDiagnostics(runSpinAxisDiagnostics(rapier));
    const spinDecay=runSpinDecayDiagnostics(rapier);
    renderSpinDecayDiagnostics(spinDecay);
    renderSpinRetentionReview(reviewSpinRetentionEvidence(spinDecay));
    renderLiftInputContributions(reviewLiftInputContributions(spinDecay));
    renderContactImpactDiagnostics(runContactImpactDiagnostics(rapier));
    if(canonicalSnapshot(before)!==canonicalSnapshot(engine.snapshot()))
      throw new Error('Diagnostics unexpectedly modified the active simulation');
    byId('metrics-dialog').showModal();
  }catch(error){say('Metrics failed: '+error.message,true);}
  finally{button.disabled=false;}
}
byId('metrics-close').addEventListener('click',()=>byId('metrics-dialog').close());
byId('metrics-dialog').addEventListener('close',()=>{stopFlightPlayback();byId('measure').focus();});

function compareReplay() {
  try {
    const ticks = engine.snapshot().tick;
    const repeat = createEngine(rapier, engine.scenario);
    let other = repeat.snapshot();
    for (let n = 0; n < ticks; n += 1) other = repeat.step();
    const equal = canonicalSnapshot(other) === canonicalSnapshot(engine.snapshot());
    repeat.dispose();
    byId('compare-result').textContent = equal
      ? 'PASS · identical canonical physics state after ' + ticks + ' ticks.'
      : 'FAIL · replay state diverged at tick ' + ticks + '.';
    byId('compare-result').hidden = false;
    say(equal ? 'LAB-03 PASS — deterministic repeat' : 'LAB-03 FAIL — investigate divergence', !equal);
  } catch (error) { say(error.message, true); }
}
function frame(now) {
  try {
    if ((engine||activeLab) && playing) {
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
    reportPlaybackFailure(error);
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
      const key=root.dataset.meDropdown==='preset'&&root.dataset.selectedScene?
        root.dataset.selectedScene:input.value;
      return Math.max(0,options.findIndex(option=>option.dataset.value===key));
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
      if(root.dataset.meDropdown==='preset'&&
         /^(action|movement):/.test(chosen)){
        // Keep physical ball preset intact when a selected scenario opens
        // the correct original Action/Movement runner.
        root.dataset.selectedScene=chosen;
        update();close(true);
        launchSelectedScenario(chosen);
        return;
      }
      const wasScene=root.dataset.meDropdown==='preset'&&
        root.dataset.selectedScene!==undefined;
      if(root.dataset.meDropdown==='preset')delete root.dataset.selectedScene;
      const changed=input.value!==chosen||wasScene;
      input.value=chosen;
      update();close(true);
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
    if(root.dataset.meDropdown==='preset')
      root.addEventListener('lab:restore-ball-scenario',()=>{
        delete root.dataset.selectedScene;update();
      });
    update();
    dropdowns.push({close});
  }
}

// Managerial observation only. Players self-organize on each Rapier tick;
// this button changes visibility, never movement or the ball's state.
byId('players-toggle').addEventListener('click',()=>{
  playersShown=!playersShown;
  byId('players-toggle').setAttribute('aria-pressed',String(playersShown));
  byId('player-controls').hidden=!playersShown;
  if(playersShown)renderPlayerReadout();
  topDown();
});

// ME-PLAYER-28: observation-only canvas selection; both mouse and tap use
// CURRENT physical marker positions. Neither writes to the movement engine.
byId('player-inspect-choice').addEventListener('change',()=>{
 inspectedPlayerId=byId('player-inspect-choice').value||null;
 if(playersShown)renderPlayerReadout();
 topDown();
});
pitch.addEventListener('click',event=>{
 if(activeLab||!playersShown||!physicsTickSnapshot)return;
 const rect=pitch.getBoundingClientRect();
 if(rect.width<=0||rect.height<=0||
   event.clientX<rect.left||event.clientX>rect.right||
   event.clientY<rect.top||event.clientY>rect.bottom)return;
 const x=(event.clientX-rect.left)*pitch.width/rect.width;
 const y=(event.clientY-rect.top)*pitch.height/rect.height;
 const radiusPx=(event.pointerType==='touch'?19:14)*pitch.width/rect.width;
 const playerId=pickObservedPlayerAtCanvasPixel(playerSnapshot.players,x,y,
   pitch.width,pitch.height,Math.min(radiusPx,100));
 if(!playerId)return;
 inspectedPlayerId=playerId;
 byId('player-inspect-choice').value=playerId;
 renderPlayerReadout();
 topDown();
});
byId('preset').addEventListener('change', () => {
  disposeInline();loadPreset();
  if (rapier) { try { restart(); } catch (e) { say(e.message, true); } }
});
byId('me-inline-side').addEventListener('change',()=>{
  if(!activeScene||!rapier)return;
  try{restart();}catch(e){playing=false;say(e.message,true);}
});
byId('me-inline-rating').addEventListener('change',()=>{
 if(!activeScene?.soloCarryLockedPhase||!rapier)return;
 try{restart();}catch(e){playing=false;say(e.message,true);}
});
function changeSmallSidedVariant(direction){
 if(activeScene?.kind!=='action'||!rapier)return;
 const before=activeVariantIndex;
 activeVariantIndex=(before+direction+SMALL_SIDED_VARIANT_COUNT)%SMALL_SIDED_VARIANT_COUNT;
 try{restart();}catch(error){
  activeVariantIndex=before;
  try{restart();}catch{}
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
  try{advance();render();}catch(error){reportPlaybackFailure(error);return;}
  if(carryExerciseFinished(activeLab?.snapshot()))say(carryCompleteMessage(activeLab.snapshot()));
  else if(activeScene?.kind==='action'&&activeLab?.snapshot().refereeEvidence?.lastEvent)
    say('Observed real full-ball crossing · dead ball · Reset to retry');
  else say(physicsTickSnapshot?.tick===before?
    'No additional physical tick · Reset to retry':
    'Paused · advanced one tick');
});
byId('reset').addEventListener('click', () => { try { restart(); } catch (e) { say(e.message, true); } });
byId('apply').addEventListener('click', () => { try { restart(); } catch (e) { say(e.message, true); } });
byId('compare').addEventListener('click', compareReplay);
byId('measure').addEventListener('click', measurePhysics);
// The original Scenario dropdown now prioritizes progressive small-sided
// exercises. Old isolated contact/movement fixtures remain executable through
// their original internal catalogs for regression QA, not as basic UI clutter.
function setupUnifiedScenarioMenu(){
 const menu=byId('preset-options');
 // Keep all legacy physical scene definitions for isolated regression QA,
 // but surface only the basic exercises useful for visual development.
 const physics=[...menu.querySelectorAll('[role="option"][data-value]')];
 if(physics.length!==4)throw new Error('Original physics calibration presets missing');
 menu.replaceChildren();
 const heading=title=>{
  const node=document.createElement('div');
  node.className='me-scenario-group-label';
  node.setAttribute('role','presentation');
  node.textContent=title;
  menu.append(node);
 };
 const groups=[
   ...(!archiveMode?[['Movement',RUNNING_LAB_SCENARIOS.map(s=>['movement:'+s.id,'Movement · '+s.title])]]:[]),
  ['Carry phases',[
   ['action:carry-solo:control','Carry · Control'],
   ['action:carry-solo:moderate','Carry · Moderate'],
   ['action:carry-solo:sprint','Carry · Sprint'],
   ...(!archiveMode?CARRY_MOVEMENT_LABS.map(s=>['action:carry-solo:'+s.id,'Carry · '+s.title]):[])
  ]],
  ['Passing',[
   ['action:pass-pair','Pass · Ground'],
   ...(!archiveMode?[['action:pass-pair:moving','Pass · Ground (moving)']]:[]),
    ['action:cross-pair','Cross · Lofted'],
   ...(!archiveMode?[['action:lofted-short','Pass · Lofted short'],['action:lofted-pass','Pass · Lofted long'],['action:lofted-switch','Pass · Switch of play'],['action:chest-control','Control · Chest'],['action:aerial-foot-control','Control · Aerial foot']]:[])
  ]],
  ['Shooting',[
   ...LAB_SHOT_PROFILES.map(profile=>[profile==='power'?'action:shot-solo':'action:shot-solo:'+profile,'Shot · '+LAB_SHOT_LABELS[profile]]),
   ...LAB_SHOT_PROFILES.map(profile=>['action:shot-solo:'+profile+':first-time','First-time · '+LAB_SHOT_LABELS[profile]]),
   ...(!archiveMode?[['action:header-pair','Header · Aerial'],['action:volley-solo','Shot · Volley']]:[])
  ]],
  ...(archiveMode?[['Small-sided situations',[
   ['action:keeper-1v1','1v1 · goalkeeper'],
   ['action:overload-2v1','2v1 · attack and defend'],
   ['action:duel-3v3','3v3 · team decisions']
  ]]]:[['Goalkeeping',[
   ['action:keeper-1v1','1v1 · goalkeeper'],
   ['action:keeper-high-cross','Goalkeeper · High cross'],
   ['action:keeper-high-intercept','Goalkeeper · High interception']
  ]],['Dribbling & defending',[
   ['action:dribble-1v1','1v1 · autonomous duel'],
   ['action:dribble-1v1:standing','Standing tackle'],
   ['action:dribble-1v1:sliding','Sliding tackle'],
   ['action:dribble-1v1:shoulder','Shoulder challenge'],
   ['action:aerial-duel','Aerial duel · 1v1'],
   ['action:pass-pair:interception','Interception'],
   ['action:defender-1v1:block','Block']
  ]],['Collective situations',[
   ['action:defender-1v1','1v1 + goalkeeper · autonomous play'],
   ['action:overload-2v1','2v1 · autonomous play'],
   ['action:duel-2v2','2v2 · autonomous play'],
   ['action:duel-3v3','3v3 · autonomous play']
  ]]])
 ];
 const available=new Set([...byId('action-labs-choice').options].map(x=>x.value));
  const movementAvailable=new Set([...byId('movement-labs-choice').options].map(x=>x.value));
 for(const [title,choices] of groups){
  heading(title);
  for(const [value,label] of choices){
   const parts=value.split(':');
   const [kind,id,lockedPhase=null,shotMode=null]=parts;
   if(kind==='movement'?(archiveMode||parts.length!==2||!movementAvailable.has(id)||!RUNNING_LAB_SCENARIOS.some(s=>s.id===id)):(kind!=='action'||!available.has(id)||parts.length>4||
      (shotMode!==null&&(id!=='shot-solo'||!LAB_SHOT_PROFILES.includes(lockedPhase)||shotMode!=='first-time'))||
      (lockedPhase!==null&&
       !((id==='carry-solo'&&(SOLO_CARRY_PHASES.includes(lockedPhase)||!archiveMode&&CARRY_MOVEMENT_LABS.some(s=>s.id===lockedPhase)))||
         (id==='shot-solo'&&LAB_SHOT_PROFILES.includes(lockedPhase))||
         (!archiveMode&&id==='defender-1v1'&&lockedPhase==='block')||
         (!archiveMode&&id==='pass-pair'&&['interception','moving'].includes(lockedPhase))||
         (!archiveMode&&id==='dribble-1v1'&&['standing','sliding','shoulder'].includes(lockedPhase))))))
    throw new Error('Missing authentic LAB scenario '+value);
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
 if(archiveMode){
  heading('Ball physics');
  for(const node of physics)menu.append(node);
 }else{
  const root=menu.closest('[data-me-dropdown="preset"]');
  root.dataset.selectedScene='action:carry-solo:moderate';
  // Detailed research panels stay in the archive surface.
 }
 // Validate rendered options against the actual catalog, not a stale
 // hard-coded total that prevents startup whenever a new LAB is added.
 const expectedValues=[...groups.flatMap(([,choices])=>choices.map(([value])=>value)),
  ...(archiveMode?physics.map(node=>node.dataset.value):[])];
 const renderedValues=[...menu.querySelectorAll('[role="option"][data-value]')].map(node=>node.dataset.value);
 if(new Set(expectedValues).size!==expectedValues.length||
    renderedValues.length!==expectedValues.length||
    renderedValues.some((value,index)=>value!==expectedValues[index])||
    menu.querySelectorAll('.me-scenario-group-label').length!==groups.length+(archiveMode?1:0))
  throw new Error('Unexpected active or archived LAB catalog');
}
function restoreOriginalScenario(){
 document.querySelector('[data-me-dropdown="preset"]')
  .dispatchEvent(new Event('lab:restore-ball-scenario'));
}
function launchSelectedScenario(value){
 if(!rapier){
  restoreOriginalScenario();say('Physics is still loading',true);return;
 }
 const parts=value.split(':');
 const [kind,id,lockedProfile=null,shotMode=null]=parts;
 const firstTimeShot=shotMode==='first-time';
 const movingGroundReceiver=!archiveMode&&id==='pass-pair'&&lockedProfile==='moving';
 const carryMovementLab=!archiveMode&&id==='carry-solo'&&CARRY_MOVEMENT_LABS.some(s=>s.id===lockedProfile)?lockedProfile:null;
 const soloCarryLockedPhase=id==='carry-solo'&&SOLO_CARRY_PHASES.includes(lockedProfile)?lockedProfile:null;
 const shotProfile=id==='shot-solo'?(lockedProfile??'power'):null;
 const duelTackleProfile=id==='defender-1v1'&&lockedProfile==='block'?'block':id==='pass-pair'&&lockedProfile==='interception'?'interception':id==='dribble-1v1'?(lockedProfile??'mixed'):'mixed';
 if(parts.length<2||parts.length>4||
    (shotMode!==null&&(id!=='shot-solo'||kind!=='action'||!LAB_SHOT_PROFILES.includes(lockedProfile)||!firstTimeShot))||
    !['action','movement'].includes(kind)||!id||
    (lockedProfile!==null&&(kind!=='action'||
      !((id==='carry-solo'&&(SOLO_CARRY_PHASES.includes(lockedProfile)||carryMovementLab!==null))||
        (id==='shot-solo'&&LAB_SHOT_PROFILES.includes(lockedProfile))||
        (!archiveMode&&id==='defender-1v1'&&lockedProfile==='block')||
        (!archiveMode&&id==='pass-pair'&&['interception','moving'].includes(lockedProfile))||
        (!archiveMode&&id==='dribble-1v1'&&['standing','sliding','shoulder'].includes(lockedProfile))))))
  throw new RangeError('Invalid Scenario kind');
 const prefix=kind==='action'?'action-labs':'movement-labs';
 const choice=byId(prefix+'-choice');
 if(![...choice.options].some(x=>x.value===id))
  throw new RangeError('Unknown source LAB scenario');
 // Existing pitch and elevation plus main Play/Pause/Step/Reset.
 // Do NOT open the legacy modal for a visible situation.
 playing=false;
 // Selecting a new exercise starts at V01. Side change and Reset replay
 // the current variation; Next/Previous are the only variation controls.
 if(!activeScene||activeScene.kind!==kind||activeScene.id!==id||
    activeScene.soloCarryLockedPhase!==soloCarryLockedPhase||activeScene.carryMovementLab!==carryMovementLab||activeScene.shotProfile!==shotProfile||activeScene.firstTimeShot!==firstTimeShot||activeScene.duelTackleProfile!==duelTackleProfile||activeScene.movingGroundReceiver!==movingGroundReceiver){
   activeVariantIndex=0;
  }
 activeScene={kind,id,soloCarryLockedPhase,carryMovementLab,shotProfile,firstTimeShot,duelTackleProfile,movingGroundReceiver};
 try{restart();}catch(error){
  disposeInline();restoreOriginalScenario();
  say('LAB could not start: '+error.message,true);
  try{restart();}catch{}
 }
}
try {
setupUnifiedScenarioMenu();
setupDropdowns();
setupNumericFields();
mountControlledActionLabs({
 getRapier:()=>rapier,
 onOpen:()=>{playing=false;disposeInline();if(engine){engine.dispose();engine=null;}},
 onClose:()=>{restoreOriginalScenario();if(rapier)try{restart();}catch(e){say(e.message,true);}}
});
mountControlledMovementLabs({
 getRapier:()=>rapier,
 onOpen:()=>{playing=false;disposeInline();if(engine){engine.dispose();engine=null;}},
 onClose:()=>{restoreOriginalScenario();if(rapier)try{restart();}catch(e){say(e.message,true);}}
});
loadPreset();
topDown(); // Show the complete static pitch while the WASM physics module loads.
requestAnimationFrame(frame);
  const moduleNamespace = await import('/__fc_match_engine__/rapier.es.js');
  rapier = await initializeRapier(moduleNamespace);
  if(archiveMode)restart();
  else launchSelectedScenario('action:carry-solo:moderate');
  document.querySelector('.me-main-panel').removeAttribute('data-loading');
  for (const id of controls) byId(id).disabled = false;
  if(location.hash==='#actions'){
    byId('preset-options').querySelector('[data-value="action:keeper-1v1"]')?.click();
  }
  if(location.hash==='#movement'){
    byId('preset-options').querySelector('[data-value="movement:post-pass"]')?.click();
  }
} catch (error) {
  document.querySelector('.me-main-panel').removeAttribute('data-loading');
  say('LAB failed to initialize: '+error.message,true);
  console.error(error);
}
