// SE-03C: read-only projection of genuine session evidence; no session
// construction, physical mutation, or official result authority.
import {observeSolverCarryTouch,observedCarryPhase,carryPhaseLabel} from './native-carry-contact-events.mjs';
import {SOLO_CARRY_PHASES} from './solo-carry-phases.mjs';
import {LAB_SHOT_LABELS} from './lab-shot-calibration.mjs';
/**
 * Compact read-only view of every actual small-sided field participant.
 * Each row is the canonical mover's SAME-tick chosen destination, not an
 * invented pass, possession, successful carry, or other match outcome.
 */
export function projectActiveLabDecisions(frame,focus){
 const ids=Array.isArray(focus)?focus:null;
 if(!frame||!Number.isSafeInteger(frame.physicsTick)||frame.physicsTick<0||
    !ids||ids.length<1||ids.length>7||
    new Set(ids).size!==ids.length||
    ids.some(id=>typeof id!=='string'||!/^(home|away)-(?:[1-9]|10|11)$/.test(id))||
    !Array.isArray(frame.smallSidedMovementDecisions))
  throw new TypeError('Only the original current small-sided decision source is permitted');
 if(frame.physicsTick===0&&frame.smallSidedMovementDecisions.length===0)
  return Object.freeze([]);
 const byId=new Map();
 for(const decision of frame.smallSidedMovementDecisions){
  if(!ids.includes(decision.id)||byId.has(decision.id)||
     decision.tick!==frame.physicsTick||decision.originalCanonicalMover!==true||
     decision.readOnly!==true||decision.actionConfirmed!==false||
     !['goalkeeping','press-ball','cover-pass','carry-ball','approach-ball','support-run','hold-pass-target','getting-up','shoulder-challenge','intercept-ball','block-shot','aerial-approach'].includes(decision.kind)||
     ![decision.target?.x,decision.target?.y,decision.speedMps].every(Number.isFinite))
   throw new TypeError('Invalid current authoritative mover intent');
  byId.set(decision.id,decision);
 }
 if(byId.size!==ids.length)
  throw new TypeError('Every on-field player must have one real chosen target');
 const action=frame.action?.appliedByRapier===true&&
  frame.action.actualPhysicsImpulseApplied===true&&
  frame.action.tick===frame.physicsTick?frame.action:null;
 return Object.freeze(ids.map(id=>{
  const d=byId.get(id);
  return Object.freeze({
   ...d,actualAction:action?.playerId===id?action.action:null,
   actualActionTick:action?.playerId===id?frame.physicsTick:null,
   contextualChoice:action?.playerId===id?
    action.decisionContext?.smallSidedChoice?.selected??null:null,
   officialResult:false
  });
 }));
}

const performedActionLabels=Object.freeze({
 carry:'Carry',pass:'Pass',cross:'Cross',shot:'Shot',shoot:'Shot',
 clearance:'Clearance',clear:'Clearance',tackle:'Tackle',intercept:'Interception',
 save:'Save',receive:'Reception',control:'Control'
});

// A real solver-only Carry is not a second kick. Require a current intentional
// mover decision and an exclusive new shoe contact with measured pair force.
// Never assign actor-specific impulse from whole-ball velocity changes.


// The Carry runway ends only on the common referee's genuine full-ball
// boundary event. Near-goal player/ball coordinates are never completion.
export function carryRunwayFinished(frame){
 return frame?.scenarioId==='carry-solo'&&!!frame.refereeEvidence?.lastEvent;
}

// Observed attempts and touches that are listed but never counted as actions.
const touchLabels=Object.freeze({left:'Foot',right:'Foot',unspecified:'Foot','lower-leg':'Leg',head:'Head',chest:'Chest',
 foot:'Raised foot','aerial-control':'Body',trunk:'Body'});
const restartLabels=Object.freeze({kickoff:'Kick-off','throw-in':'Throw-in',corner:'Corner','goal-kick':'Goal kick','indirect-free-kick':'Indirect free kick'});
function evidenceRow(r){
 switch(r.source){
  case 'native-sole-brake':return ['brake','Brake · Sole contact'];
  case 'native-slide-start':return ['sliding-tackle-attempt','Sliding tackle attempt'];
  case 'native-aerial-jump':return ['jump','Jump'];
  case 'native-keeper-maneuver':return r.technique==='challenge'?['keeper-challenge','Keeper challenge']:null;
  case 'native-restart-take':return ['restart-'+r.restartType,restartLabels[r.restartType]??'Restart'];
  case 'native-ball-touch':return r.surface==='glove'?['parry','Parry']:['ball-contact','Ball contact · '+(touchLabels[r.surface]??'Body')];
  default:return null;
 }
}

// Presentation-only aliases of the shared engine journal. No inference,
// deduplication by player/tick, or scene-specific classification here.
export function projectCanonicalLabActions(records,ids){
 const labels={carry:'Carry',pass:'Pass',cross:'Cross',reception:'First touch',shot:'Shot',clearance:'Clearance',
  tackle:'Tackle',interception:'Interception',block:'Block','shoulder-challenge':'Shoulder challenge',
  dive:'Dive','high-claim':'High claim',catch:'Catch',punch:'Punch',parry:'Parry','keeper-distribution':'Keeper distribution',feint:'Feint'};
 return Object.freeze(records.filter(r=>ids.includes(r.actorId)&&(r.kind==='action'||r.kind==='evidence'&&evidenceRow(r))).map(r=>{
  // Diagnostic rows are explicitly not counted canonical actions. The
  // journal and all action counters exclude them.
  const evidence=r.kind==='evidence'?evidenceRow(r):null;
  let kind=evidence?.[0]??r.type.toLowerCase().replaceAll('_','-'),label=evidence?.[1]??labels[kind]??kind;
  if(evidence);
  else if(kind==='carry')label=carryPhaseLabel(r.carryPhase);
  else if(r.technique==='header'){label='Header · '+label;kind='header-'+kind;}
  else if(r.technique==='volley'){label='Shot · Volley';kind='volley';}
  // Shot type comes from the recorded profile; an unknown one stays a plain Shot.
  else if(kind==='shot')label=[label,LAB_SHOT_LABELS[r.profile],r.firstTime===true?'First-time':null].filter(Boolean).join(' · ');
  else if(kind==='pass'&&r.deliveryProfile==='lofted'){
   kind='lofted-pass';label=r.loftedProfile==='switch'?'Switch of play':r.loftedProfile==='short'?'Short lofted pass':'Lofted pass';
  }else if(kind==='reception'){
   if(r.technique==='chest'||r.technique==='foot'){
    kind=r.technique+'-control';label=r.technique==='chest'?'Chest control':'Aerial foot control';
   }else kind='receiving-contact';
  }else if(kind==='keeper-distribution'){
   kind=r.releaseKind==='clearance'?'keeper-clearance':'keeper-pass';
   label=r.releaseKind==='clearance'?'Keeper clearance':'Keeper distribution';
  }else if(kind==='tackle'&&r.technique==='sliding-tackle')label='Sliding tackle contact';
  return Object.freeze({id:r.actorId,kind,label,recordId:r.recordId,recordKind:r.kind,canonicalType:r.type??null,
   occurrenceId:r.occurrenceId,occurrenceTick:r.occurrenceTick,recognitionTick:r.recognitionTick});
 }));
}

// Historical diagnostic projection retained for existing research comparators.
// It is not the canonical Actions table or a canonical count authority.
export function projectPerformedLabActions(frame,ids){
 const tick=frame.physicsTick,events=[];
 if(!Number.isSafeInteger(tick)||tick<=0)return Object.freeze([]);
 const action=frame.action;
 if(action?.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&
    action.tick===tick&&ids.includes(action.playerId))
  events.push({id:action.playerId,kind:action.nativeVolley===true?'volley':action.passTarget?.deliveryProfile==='lofted'?'lofted-pass':action.nativeExclusiveHeadStart===true?'header-'+action.action:action.nativeExclusiveAerialControlStart===true?action.surface+'-control':action.action,
   ...(action.action==='carry'?{carryPhase:action.decisionContext?.nativeCarryTouch?.phaseProposal?.phase??action.decisionContext?.nativeCarryTouch?.carryPhase??observedCarryPhase(frame,action.playerId)}:{}),
   label:action.nativeVolley===true?'Volley':action.passTarget?.deliveryProfile==='lofted'?(action.passTarget.loftedProfile==='switch'?'Switch of play':action.passTarget.loftedProfile==='short'?'Short lofted pass':'Lofted pass'):action.nativeExclusiveHeadStart===true?'Header · '+(performedActionLabels[action.action]??action.action):
    action.nativeExclusiveAerialControlStart===true?(action.surface==='chest'?'Chest control':'Aerial foot control'):performedActionLabels[action.action]??action.action});
 // First receiving contacts are actual native observations, not inferred
 // completed passes or successful possession. They have their own actor.
 const dives=frame.nativeKeeperStates?.length?frame.nativeKeeperStates:frame.keeperDive?[frame.keeperDive]:[];
 for(const dive of dives){
 if(dive?.tick===tick&&dive.started)events.push({id:dive.keeperId,kind:dive.plan?.kind==='high-claim'?'high-claim':dive.plan?.kind==='challenge'?'challenge':'dive',label:dive.plan?.kind==='high-claim'?'High claim':dive.plan?.kind==='challenge'?'Challenge':'Dive'});
 if(dive?.tick===tick&&dive.contactStarted)events.push({id:dive.keeperId,kind:'glove-contact',label:'Glove contact'});
 if(dive?.highHandAction?.tick===tick&&['punch','parry'].includes(dive.highHandAction.kind)&&dive.highHandAction.actualPhysicsImpulseApplied===true)events.push({id:dive.keeperId,kind:dive.highHandAction.kind,label:performedActionLabels[dive.highHandAction.kind]});
 if(dive?.catchState?.confirmedTick===tick)events.push({id:dive.keeperId,kind:'catch',label:'Catch'});
 if(dive?.tick===tick&&dive.catchState?.released)events.push({id:dive.keeperId,kind:'grip-lost',label:'Grip lost'});
 const distribution=dive?.distribution;
 if(distribution?.tick===tick&&distribution.appliedByRapier===true&&distribution.actualPhysicsImpulseApplied===true&&distribution.nativeGripReleased===true&&['pass','clearance'].includes(distribution.kind))
  events.push({id:distribution.keeperId,kind:'keeper-'+distribution.kind,label:distribution.kind==='pass'?'Keeper distribution':'Keeper clearance'});
 }
 const keeper=frame.keeperShotAudit;
 if(keeper?.deflection?.tick===tick)events.push({id:keeper.keeperId,kind:'deflection',label:'Deflection'});
 if(keeper?.secondShotTick===tick){
  const shot=events.find(e=>e.id===keeper.shooterId&&e.kind==='shot');
  if(shot)shot.label='Rebound shot';
 }
 if(keeper?.reboundRecoveryTick===tick)events.push({id:keeper.shooterId,kind:'rebound-contact',label:'Rebound contact'});
 // Actual actions are attributed to the acting player, not the starting role.
 if(frame.nativeDribbleAudit&&!frame.nativeDribbleAudit.soloCarry){
  for(const id of ids){
   const observed=events.find(e=>e.id===id&&['tackle','interception','carry'].includes(e.kind));
   if(observed?.kind==='tackle')observed.label=action.defensiveTarget?.intervention==='sliding-tackle'?'Sliding tackle contact':'Standing tackle attempt';
   else if(observed?.kind==='interception')observed.label='Interception contact';
   else if(observed?.kind==='carry')observed.label=carryPhaseLabel(observed.carryPhase);
   // Passive contacts are projected once, for every LAB, below.
  }
  if(frame.defensiveSlide?.started&&frame.defensiveSlide.tick===tick)events.push({id:frame.defensiveSlide.actorId,kind:'sliding-tackle',label:'Sliding tackle attempt'});
  if(frame.duelTransition?.lastShoulder?.tick===tick)events.push({id:frame.duelTransition.lastShoulder.actorId,kind:'shoulder-challenge',label:'Shoulder challenge'});
  if(frame.shieldAudit?.retained)events.push({id:frame.shieldAudit.actorId,kind:'retained-touch',label:'Retained touch'});
  if(action?.tick===tick&&action?.decisionContext?.isolatedDribbleTouch?.shieldingIntent){
   const carry=events.find(e=>e.kind==='carry'&&e.id===action.playerId);if(carry)carry.label='Carry · Shielding';
  }
 }
 const pass=frame.passPairAudit?.receivingContact;
 if(pass?.realRapierShoeStart===true&&pass.contactTick===tick)
  events.push({id:pass.receiverId,kind:'receiving-contact',
   label:pass.cushion?'First touch':'Receiving contact'});
 const cross=frame.crossPairAudit?.firstReceivingShoeStart;
 if(cross?.realRapierShoeStart===true&&cross.tick===tick)
  events.push({id:cross.recipientId,kind:'receiving-contact',
   label:frame.crossPairAudit.receivingCushion?'First touch':'Receiving contact'});
 // Common receiving impulse can exist without frame.action (e.g. collective play).
 const reception=frame.latestOrientedReception;
 if(reception?.tick===tick&&reception.actualPhysicsImpulseApplied===true&&reception.nativeExclusiveShoeStart===true&&!events.some(e=>e.id===reception.actorId&&e.kind==='receiving-contact'))
  events.push({id:reception.actorId,kind:'receiving-contact',label:'First touch'});
 const block=frame.blockAudit;
 if(block?.blocked===true&&block.contactTick===tick&&ids.includes(block.actorId))
  events.push({id:block.actorId,kind:'block',label:'Block'});
 // Rapier paired-foot START is per shoe, including a new foot entering
 // while the actor's other shoe remains active. Never infer a new Carry
 // impulse from movement intent, an active contact, or a speed change.
 // If a named physical action already accounts for the actor's contact,
 // keep its single row. Simultaneous feet otherwise share one tick row.
 for(const id of ids){
  const pair=frame.nativePairedFootEvidence?.[id];
  const shoeStart=pair?pair.started?.length>0:frame.starts?.includes(id);
  const legStart=frame.smallSidedNativeBodyGuard?.lowerLegBallStarts?.includes(id);
  if(!shoeStart&&!legStart)continue;
  const represented=events.some(e=>e.id===id&&(
   (action?.tick===tick&&action.playerId===id&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true)||
   ['receiving-contact','rebound-contact','block','ball-contact'].includes(e.kind)));
  if(!represented){
   const carry=shoeStart&&!legStart?(Array.isArray(frame.nativeCarryContactEvents)?frame.nativeCarryContactEvents.find(e=>e.id===id&&e.tick===tick):observeSolverCarryTouch(frame,id)):null;
   events.push(carry??{id,kind:'ball-contact',label:'Ball contact'});
  }
 }
 for(const touch of frame.nativeCarryContactEvents??[]){
  if(touch.tick===tick&&!events.some(e=>e.id===touch.id&&e.kind===touch.kind))events.push(touch);
 }
 // A delayed solver event retains its original START phase.
 for(let i=0;i<events.length;i++){
  const e=events[i];if(e.kind!=='carry')continue;
  const phase=SOLO_CARRY_PHASES.includes(e.carryPhase)?e.carryPhase:null;
  const shielding=e.label==='Carry · Shielding';
  events[i]={...e,carryPhase:phase,label:carryPhaseLabel(phase)+(shielding?' · Shielding':'')};
 }
 const keys=new Set();
 return Object.freeze(events.filter(event=>{
  if(!ids.includes(event.id)||typeof event.kind!=='string')return false;
  const key=event.id+'|'+event.kind;
  if(keys.has(key))return false;
  keys.add(key);return true;
 }).map(event=>Object.freeze(event)));
}
