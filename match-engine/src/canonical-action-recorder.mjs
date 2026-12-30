// #1022 F1-P: engine-owned, session-local diagnostic journal. No physics or sporting authority.
// Immutable evidence and confirmed actions. Outcomes describe only proven native observations.
let nextSession=0;
// A ball touch is attributed to an executed act by the same player within
// 0.1 s. Longer than the slowest confirmation (12-tick keeper grip), the
// settling delay keeps a touch pending until no act can still claim it.
export const BALL_TOUCH_CLAIM_TICKS=6;
export const BALL_TOUCH_SETTLE_TICKS=14;
const BALL_CONTACT_SOURCES=new Set(['native-shoe-start','native-body-ball-start','native-keeper-glove']);
const BALL_CLAIM_EVIDENCE=new Set(['native-sole-brake','native-restart-take']);
const OFF_BALL_ACTIONS=new Set(['SHOULDER_CHALLENGE','DIVE','HIGH_CLAIM']);
export function createCanonicalActionRecorder(){
 const sessionId=`action-session-${++nextSession}`;
 const types=new Set(['CARRY','PASS','CROSS','RECEPTION','SHOT','CLEARANCE','TACKLE','INTERCEPTION','BLOCK','SHOULDER_CHALLENGE','DIVE','HIGH_CLAIM','CATCH','PUNCH','PARRY','KEEPER_DISTRIBUTION','FEINT']);
 const journal=[],seen=new Set(),byId=new Map(),confirmed=new Map(),lastIntents=new Map();
 const currentActions=new Map(),deliveryIndex=new Map(),gripIndex=new Map(),revisions=new Map();
 // A continuous native torso contact pair permits at most one challenge.
 // Separation (not loss of intent for a tick) closes the contact episode.
 const observedShoulderPairs=new Set(),shotIndex=new Map(),openEpisodes=new Map();
 let pendingTouches=[],touchClaims=[];
 let tick=0,latest=Object.freeze([]);
 const validTick=n=>Number.isSafeInteger(n)&&n>0;
 const validActor=x=>typeof x==='string'&&x.length>0;
 const key=(...parts)=>JSON.stringify(parts);
 const freezeList=xs=>Object.freeze([...xs]);
 function append(kind,source,occurrenceTick,actorId,sourceKey,details={}){
  if(!validTick(occurrenceTick)||occurrenceTick>tick||!validActor(actorId))return null;
  const occurrenceId=key(kind,sourceKey);
  const recordId=key(sessionId,occurrenceId);
  if(seen.has(recordId))return recordId;
  const record=Object.freeze({version:1,sessionId,recordId,occurrenceId,kind,source,actorId,occurrenceTick,recognitionTick:tick,...details});
  seen.add(recordId);byId.set(recordId,record);journal.push(record);return recordId;
 }
 function observe({tick:nextTick,foot=null,body=null,action=null,carryEvents=[],reception=null,keepers=[],decisions=[],shoulderObservations=[],torsoPairs=[],blockObservation=null,shieldGeometry=[],slides=[],restarting=false,restartTake=null}){
  if(!validTick(nextTick)||nextTick!==tick+1)throw new TypeError('Canonical action recorder requires consecutive physical ticks');
  tick=nextTick;const first=journal.length,candidates=new Map();
  const shoeKey=(actor,t,side)=>key('shoe-start',actor,t,side);
  function sourceFoot(actor){
   const pair=foot?.nativePairedFeet?.[actor];
   return pair?(pair.started?.length===1?pair.started[0]:null):foot?.started?.includes(actor)?'unspecified':null;
  }
  function contact(actor,t,side){
   return append('contact','native-shoe-start',t,actor,shoeKey(actor,t,side),{surface:side});
  }
  for(const [actor,pair] of Object.entries(foot?.nativePairedFeet??{})){
   for(const side of pair.started??[])contact(actor,tick,side);
  }
  for(const actor of foot?.started??[]){
   if(!foot?.nativePairedFeet?.[actor]?.started?.length)contact(actor,tick,'unspecified');
  }
  for(const [surface,ids] of [['lower-leg',body?.lowerLegBallStarts],['head',body?.headBallStarts],['aerial-control',body?.aerialControlStarts],['trunk',body?.torsoBallStarts]]){
   for(const actor of ids??[])append('contact','native-body-ball-start',tick,actor,key(surface,actor,tick),{surface});
  }
  // Executed attempts are evidence of a movement, never of a won ball.
  for(const slide of slides??[]){
   if(slide?.tick===tick&&slide.started===true&&slide.startTick===tick&&validActor(slide.actorId))
    append('evidence','native-slide-start',tick,slide.actorId,key('slide-start',slide.actorId,tick),{technique:'sliding-tackle',opponentId:slide.opponentId??null});
  }
  for(const sample of body?.aerial??[]){
   if(sample?.tick===tick&&sample.jumpStarted===true&&validActor(sample.actorId))
    append('evidence','native-aerial-jump',tick,sample.actorId,key('aerial-jump',sample.actorId,tick),{technique:'jump'});
  }
  for(const decision of decisions??[]){
   if(decision?.tick!==tick||decision.originalCanonicalMover!==true||decision.readOnly!==true||!validActor(decision.id)||typeof decision.kind!=='string')continue;
   const signature=key(decision.kind,decision.carryPhase??null);
   if(lastIntents.get(decision.id)===signature)continue;
   lastIntents.set(decision.id,signature);
   append('intent','canonical-mover-decision',tick,decision.id,key(decision.id,tick,signature),{intent:decision.kind,carryPhase:decision.carryPhase??null});
  }
  function candidate(type,actor,occurrence,anchor,source,sourceKey,details={}){
   if(!validActor(actor)||!validTick(occurrence)||occurrence>tick)return;
   const evidenceId=append('evidence',source,occurrence,actor,sourceKey,{proposedType:type,executionAnchor:anchor,...details});
   if(!types.has(type)){
    append('unresolved',source,occurrence,actor,key(anchor,'unsupported'),{reason:'unsupported-executed-type',relatedIds:freezeList([evidenceId])});return;
   }
   const list=candidates.get(anchor)??[];
   list.push({type,actor,occurrence,anchor,source,details,evidenceId});candidates.set(anchor,list);
  }
  const liveTorsoPairs=new Set(torsoPairs);
  for(const pair of observedShoulderPairs)if(!liveTorsoPairs.has(pair))observedShoulderPairs.delete(pair);
  const shoulderGroups=new Map();
  for(const impact of shoulderObservations){
   if(impact?.tick!==tick||impact.source!=='native-rapier-solver-manifold'||impact.physicalContact!==true||
      impact.ballImpulseCreated!==false||!validActor(impact.actorId)||!validActor(impact.opponentId)||impact.actorId===impact.opponentId||
      !decisions.some(d=>d.id===impact.actorId&&d.tick===tick&&d.kind==='shoulder-challenge'&&d.originalCanonicalMover===true&&d.readOnly===true))continue;
   const pair=[impact.actorId,impact.opponentId].sort().join('|');
   if(!liveTorsoPairs.has(pair)||observedShoulderPairs.has(pair))continue;
   const group=shoulderGroups.get(pair)??new Map();group.set(impact.actorId,impact);shoulderGroups.set(pair,group);
  }
  for(const [pair,group] of shoulderGroups){
   observedShoulderPairs.add(pair);
   const anchor=key('shoulder-contact-episode',pair,tick);
   for(const impact of group.values()){
    const actor=impact.actorId;
    const contactId=append('contact','native-opposing-torso-manifold',tick,actor,key(anchor,actor),{surface:'torso',opponentId:impact.opponentId});
    candidate('SHOULDER_CHALLENGE',actor,tick,anchor,'native-shoulder-challenge',key(anchor,actor),{targetId:impact.opponentId,contactId});
   }
  }
  const block=blockObservation;
  if(block?.tick===tick&&block.contactTick===tick&&validActor(block.actorId)&&validActor(block.shotActorId)&&
     decisions.some(d=>d.id===block.actorId&&d.tick===tick&&d.kind==='block-shot'&&d.originalCanonicalMover===true&&d.readOnly===true)){
   const shotId=shotIndex.get(key(block.shotActorId,block.shotTick));
   const shot=currentActions.get(shotId),actor=block.actorId,side=sourceFoot(actor);
   const leg=block.contactSource==='native-leg-solver'&&body?.lowerLegBallStarts?.includes(actor);
   const shoe=block.contactSource==='native-shoe-start'&&side;
   if(shot?.type==='SHOT'&&shot.occurrenceTick<tick&&(leg||shoe)){
    const anchor=leg?key('lower-leg',actor,tick):shoeKey(actor,tick,side);
    const contactId=leg?key(sessionId,key('contact',anchor)):contact(actor,tick,side);
    candidate('BLOCK',actor,tick,anchor,'native-shot-block',key('block',anchor),{contactId,shotId,blockResponseObserved:block.blocked===true});
   }
  }
  if(action?.tick===tick&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&validActor(action.playerId)){
   const actor=action.playerId,side=sourceFoot(actor);
   const aerial=action.nativeExclusiveHeadStart===true||action.nativeExclusiveAerialControlStart===true;
   const anchor=side&&!aerial?shoeKey(actor,tick,side):key('executor',actor,tick);
   const type=({
    'aerial-control':'RECEPTION','standing-tackle':'TACKLE','sliding-tackle':'TACKLE'
   })[action.action]??String(action.action).toUpperCase();
   const carryPlan=action.action==='carry'?(action.decisionContext?.nativeCarryTouch??action.decisionContext?.isolatedDribbleTouch):null;
   const opposed=carryPlan?.fromLiveOpponent===true&&validActor(carryPlan.opponentId)&&carryPlan.opponentId!==actor;
   const carryPurpose=opposed?(carryPlan.shieldingIntent===true?'SHIELDING':[-1,1].includes(carryPlan.bypassSide)?'DRIBBLE':null):null;
   candidate(type,actor,tick,anchor,'native-executor',key('executor',actor,tick),{
    technique:action.nativeVolley===true?'volley':action.nativeExclusiveHeadStart===true?'header':action.defensiveTarget?.intervention??action.surface??null,
    profile:action.labShotCalibration?.profile??action.shotProfile??null,
    deliveryProfile:action.passTarget?.deliveryProfile??action.crossTarget?.deliveryProfile??null,
    loftedProfile:action.passTarget?.loftedProfile??null,
    firstTime:action.firstTimeShotEvidence?true:null,
    targetId:action.passTarget?.recipientId??action.crossTarget?.recipientId??action.recipientId??null,
    carryPhase:action.action==='carry'?(action.decisionContext?.nativeCarryTouch?.phaseProposal?.phase??action.decisionContext?.nativeCarryTouch?.carryPhase??decisions.find(d=>d.id===actor&&d.tick===tick&&d.kind==='carry-ball'&&d.originalCanonicalMover===true&&d.readOnly===true)?.carryPhase??null):null,
    carryPurpose,opponentId:opposed?carryPlan.opponentId:null,
    contactId:side&&!aerial?contact(actor,tick,side):null
   });
  }
  for(const touch of carryEvents??[]){
   if(touch?.tick!==tick||touch.source!=='native-solver-contact'||touch.additionalImpulseApplied!==false||
      !validTick(touch.contactStartTick)||touch.contactStartTick>tick||!validActor(touch.id)||
      !['left','right'].includes(touch.foot)||
      !(Number.isFinite(touch.solverImpulseEstimateNs)&&touch.solverImpulseEstimateNs>0||Number.isFinite(touch.manifoldNormalImpulseSumNs)&&touch.manifoldNormalImpulseSumNs>0))continue;
   const anchor=shoeKey(touch.id,touch.contactStartTick,touch.foot);
   const contactId=key(sessionId,key('contact',anchor));
   if(!byId.has(contactId)){
    append('unresolved','native-carry-solver',touch.contactStartTick,touch.id,key(anchor,'missing-start'),{reason:'missing-authenticated-shoe-start'});continue;
   }
   const details={carryPhase:touch.carryPhase??null,contactId,technique:touch.kind==='brake'?'sole-brake':null};
   if(touch.kind==='carry')candidate('CARRY',touch.id,touch.contactStartTick,anchor,'native-carry-solver',key(anchor,'carry-confirmation'),details);
   else if(touch.kind==='brake')append('evidence','native-sole-brake',touch.contactStartTick,touch.id,key(anchor,'brake'),details);
  }
  if(reception?.tick===tick&&reception.actualPhysicsImpulseApplied===true&&reception.nativeExclusiveShoeStart===true&&validActor(reception.actorId)){
   const actor=reception.actorId,side=sourceFoot(actor);
   candidate('RECEPTION',actor,tick,side?shoeKey(actor,tick,side):key('receiving-cushion',actor,tick),
    'native-receiving-cushion',key('receiving-cushion',actor,tick),{technique:'oriented-cushion',contactId:side?contact(actor,tick,side):null,deliveryTick:reception.originalPassTick??reception.originalCrossTick??null,deliveryActorId:reception.originalPassActorId??reception.originalCrossActorId??null});
  }
  for(const keeper of keepers??[]){
   const actor=keeper?.keeperId;
   if(keeper?.tick!==tick||!validActor(actor))continue;
   if(keeper.contactStarted)append('contact','native-keeper-glove',tick,actor,key('glove',actor,tick),{surface:'glove'});
   if(keeper.started){
    const type=keeper.plan?.kind==='shot'?'DIVE':keeper.plan?.kind==='high-claim'?'HIGH_CLAIM':null;
    candidate(type,actor,tick,key('keeper-maneuver',actor,tick),'native-keeper-maneuver',key('keeper-maneuver',actor,tick),{technique:keeper.plan?.kind??null});
   }
   const hand=keeper.highHandAction,handType={punch:'PUNCH',parry:'PARRY'}[hand?.kind];
   if(hand?.tick===tick&&handType&&hand.actualPhysicsImpulseApplied===true&&hand.nativeExclusiveHandStart===true&&hand.actualNativeSolverContact===true)
    candidate(handType,actor,tick,key('keeper-hand-act',actor,tick),'native-keeper-'+hand.kind,key('keeper-'+hand.kind,actor,tick));
   const grip=keeper.catchState;
   if(grip?.confirmedTick===tick&&validTick(grip.heldSince)&&grip.active===true)
    candidate('CATCH',actor,grip.heldSince,key('keeper-grip',actor,grip.heldSince),'native-keeper-confirmed-grip',key('keeper-grip-confirmation',actor,grip.heldSince));
   const distribution=keeper.distribution;
   if(distribution?.tick===tick&&distribution.keeperId===actor&&distribution.appliedByRapier===true&&distribution.actualPhysicsImpulseApplied===true&&distribution.nativeGripReleased===true&&validTick(distribution.confirmedGripTick))
    candidate('KEEPER_DISTRIBUTION',actor,tick,key('keeper-release',actor,tick),'native-keeper-release',key('keeper-release',actor,tick),{targetId:distribution.recipientId??null,releaseKind:distribution.kind??null,confirmedGripTick:distribution.confirmedGripTick});
  }
  for(const [anchor,group] of candidates){
   const first=group[0],prior=confirmed.get(anchor);
   const relatedIds=freezeList([...new Set(group.map(x=>x.evidenceId))]);
   if(group.some(x=>x.type!==first.type||x.actor!==first.actor||x.occurrence!==first.occurrence)||prior&&prior.type!==first.type){
    append('unresolved','canonical-correlation',first.occurrence,first.actor,key(anchor,'conflict',tick),{reason:'conflicting-execution-evidence',relatedIds});continue;
   }
   if(prior)continue;
   const actionId=append('action',first.source,first.occurrence,first.actor,anchor,{type:first.type,executionAnchor:anchor,...first.details,relatedIds});
   if(actionId){
    confirmed.set(anchor,{type:first.type,actionId});currentActions.set(actionId,byId.get(actionId));
    if(['PASS','CROSS','KEEPER_DISTRIBUTION'].includes(first.type))deliveryIndex.set(key(first.actor,first.occurrence),actionId);
    if(first.type==='CATCH')gripIndex.set(first.actor,actionId);
    if(first.type==='SHOT')shotIndex.set(key(first.actor,first.occurrence),actionId);
   }
  }
  // Episodes are non-counting, append-only groupings of authenticated acts.
  // The continuity rule is deliberately conservative: no inferred control.
  const newActions=journal.slice(first).filter(r=>r.kind==='action');
  const carryDecision=id=>decisions.some(d=>d.id===id&&d.tick===tick&&d.kind==='carry-ball'&&d.originalCanonicalMover===true&&d.readOnly===true);
  const activeContacts=[...(foot?.active??[]),...(foot?.started??[]),...(body?.lowerLegBallContacts??[]),...(body?.lowerLegBallStarts??[]),...(body?.headBallContacts??[]),...(body?.headBallStarts??[]),...(body?.aerialControlContacts??[]),...(body?.aerialControlStarts??[]),...keepers.filter(k=>k.contact||k.contactStarted||k.catchState?.active).map(k=>k.keeperId)];
  const shieldObserved=(actor,opponent)=>shieldGeometry.some(g=>g.actorId===actor&&g.opponentId===opponent);
  const selectedShield=(actor,opponent)=>decisions.some(d=>d.id===actor&&d.tick===tick&&d.kind==='carry-ball'&&d.originalCanonicalMover===true&&d.readOnly===true&&d.shieldingWaypoint?.tick===tick&&d.shieldingWaypoint.source==='selected-native-shielding-waypoint'&&d.shieldingWaypoint.actorId===actor&&d.shieldingWaypoint.opponentId===opponent);
  const interrupted=actor=>restarting||activeContacts.some(id=>id!==actor)||newActions.some(a=>a.type!=='SHOULDER_CHALLENGE'&&a.type!=='DIVE'&&a.type!=='HIGH_CLAIM'&&(a.actorId!==actor||a.type!=='CARRY'));
  function closeEpisode(ep,reason){
   append('episode-end','canonical-carry-grouping',tick,ep.actorId,key(ep.id,'end'),{episodeId:ep.id,episodeType:ep.type,reason});
   openEpisodes.delete(key(ep.actorId,ep.type));
  }
  function linkEpisode(type,a,opponentId=null){
   const slot=key(a.actorId,type);let ep=openEpisodes.get(slot);
   if(ep&&(ep.opponentId!==opponentId||a.occurrenceTick<ep.startTick)){closeEpisode(ep,'changed-context');ep=null;}
   if(!ep){
    const id=append('episode-start','canonical-carry-grouping',a.occurrenceTick,a.actorId,key(type,a.occurrenceId),{episodeType:type,opponentId,counting:false});
    ep={id,type,actorId:a.actorId,opponentId,startTick:a.occurrenceTick};openEpisodes.set(slot,ep);
   }
   append('episode-link','canonical-carry-grouping',a.occurrenceTick,a.actorId,key(ep.id,a.recordId),{episodeId:ep.id,episodeType:type,actionId:a.recordId});
  }
  for(const ep of [...openEpisodes.values()]){
   const nextCarry=newActions.find(a=>a.type==='CARRY'&&a.actorId===ep.actorId);
   if(interrupted(ep.actorId)||!carryDecision(ep.actorId)||ep.type==='SHIELDING'&&!shieldObserved(ep.actorId,ep.opponentId)||ep.type!=='CONDUCTION'&&nextCarry&&(nextCarry.carryPurpose!==ep.type||nextCarry.opponentId!==ep.opponentId))closeEpisode(ep,'continuity-not-evidenced');
  }
  for(const a of newActions.filter(a=>a.type==='CARRY')){
   // Delayed confirmation does not fabricate earlier continuity. A new
   // episode can be recognized late but is immediately closed if interrupted.
   linkEpisode('CONDUCTION',a);
   if(a.carryPurpose==='DRIBBLE')linkEpisode('DRIBBLE',a,a.opponentId);
   if(a.carryPurpose==='SHIELDING'&&shieldObserved(a.actorId,a.opponentId))linkEpisode('SHIELDING',a,a.opponentId);
   for(const ep of [...openEpisodes.values()])if(ep.actorId===a.actorId&&(interrupted(a.actorId)||!carryDecision(a.actorId)))closeEpisode(ep,'continuity-not-evidenced');
  }
  // A selected shared mover shielding waypoint plus actual observed
  // body-between-ball-and-opponent geometry proves a protective movement
  // episode even without a ball touch. No action or possession is created.
  for(const g of shieldGeometry){
   const actor=g.actorId,opponent=g.opponentId;
   if(!validActor(actor)||!validActor(opponent)||actor===opponent||!selectedShield(actor,opponent)||interrupted(actor))continue;
   const slot=key(actor,'SHIELDING');let ep=openEpisodes.get(slot);
   if(ep&&ep.opponentId!==opponent){closeEpisode(ep,'changed-context');ep=null;}
   if(ep)continue;
   const evidenceId=append('evidence','native-shielding-movement',tick,actor,key('shielding-movement',actor,opponent,tick),{opponentId:opponent,selectedWaypoint:true,bodyBetweenObserved:true,officialPossession:false});
   const id=append('episode-start','canonical-carry-grouping',tick,actor,key('SHIELDING',actor,opponent,tick,'movement'),{episodeType:'SHIELDING',opponentId:opponent,counting:false,evidenceId});
   openEpisodes.set(slot,{id,type:'SHIELDING',actorId:actor,opponentId:opponent,startTick:tick});
  }
  // An authenticated receiving execution proves an observed receiving act,
  // not sustained control, pass completion or an official statistic.
  for(const record of journal.slice(first)){
   if(record.kind==='action'&&record.type==='BLOCK'&&record.blockResponseObserved===true)
    append('outcome','native-shot-block',record.occurrenceTick,record.actorId,key(record.recordId,'response'),{actionId:record.recordId,outcome:'shot-trajectory-response-observed',relatedIds:freezeList([record.shotId]),officialSave:false});
   if(record.kind!=='action'||record.type!=='RECEPTION'||!validTick(record.deliveryTick))continue;
   const deliveryId=deliveryIndex.get(key(record.deliveryActorId,record.deliveryTick));
   const delivery=currentActions.get(deliveryId);
   if(delivery&&delivery.targetId===record.actorId&&delivery.occurrenceTick<record.occurrenceTick)
    append('outcome','native-receiving-cushion',record.occurrenceTick,delivery.actorId,key(deliveryId,record.recordId,'receipt'),{outcome:'receiving-action-observed',actionId:deliveryId,relatedIds:freezeList([record.recordId]),officialPassCompleted:false});
  }
  for(const keeper of keepers??[]){
   if(keeper?.tick!==tick||!keeper.catchState?.released)continue;
   const actionId=gripIndex.get(keeper.keeperId),grip=currentActions.get(actionId);
   if(!grip)continue;
   const distribution=keeper.distribution,bounded=keeper.boundedRelease;
   const reason=distribution?.tick===tick&&distribution.confirmedGripTick===grip.recognitionTick?'distribution':bounded?.tick===tick&&bounded.confirmedGripTick===grip.recognitionTick?'bounded-release':'release-observed';
   append('outcome','native-keeper-grip',tick,keeper.keeperId,key(actionId,'release'),{actionId,outcome:'grip-released',releaseReason:reason,officialSave:false});gripIndex.delete(keeper.keeperId);
  }
  // A native restart receipt is real evidence, but restart purpose is not
  // yet an approved base action mapping. Preserve it without inventing PASS.
  if(restartTake?.tick===tick&&restartTake.sameOriginalRapierWorld===true&&restartTake.physicalImpulseApplied===true)
   append('evidence','native-restart-take',tick,restartTake.actorId,key('restart-take',restartTake.actorId,tick),{restartType:restartTake.type,sourceEventTick:restartTake.sourceEventTick??null});
  settleBallTouches(journal.slice(first),{body,keepers});
  latest=freezeList(journal.slice(first));return latest;
 }
 // Every authenticated ball contact ends up either inside an executed act or
 // as one explicit, non-counting touch. Nothing is inferred from trajectories.
 function settleBallTouches(records,{body,keepers}){
  for(const r of records){
   if(r.kind==='action'&&!OFF_BALL_ACTIONS.has(r.type)||r.kind==='evidence'&&BALL_CLAIM_EVIDENCE.has(r.source))
    touchClaims.push({actorId:r.actorId,tick:r.occurrenceTick});
   if(r.kind!=='contact'||!BALL_CONTACT_SOURCES.has(r.source))continue;
   // A keeper's own body against the ball already in hand is not a new touch.
   const grip=(keepers??[]).find(k=>k?.keeperId===r.actorId)?.catchState;
   if(grip?.active===true&&(r.surface!=='glove'||validTick(grip.confirmedTick)&&grip.confirmedTick<tick))continue;
   const part=r.surface==='aerial-control'?(body?.aerial??[]).find(s=>s.actorId===r.actorId&&s.contactStarted===true&&s.surface!=='head')?.surface??null:null;
   pendingTouches.push({contactId:r.recordId,actorId:r.actorId,tick:r.occurrenceTick,surface:part??r.surface});
  }
  const waiting=[];
  for(const touch of pendingTouches){
   if(touchClaims.some(c=>c.actorId===touch.actorId&&Math.abs(c.tick-touch.tick)<=BALL_TOUCH_CLAIM_TICKS))continue;
   if(tick-touch.tick<BALL_TOUCH_SETTLE_TICKS){waiting.push(touch);continue;}
   append('evidence','native-ball-touch',touch.tick,touch.actorId,key('ball-touch',touch.contactId),{contactId:touch.contactId,surface:touch.surface});
   touchClaims.push({actorId:touch.actorId,tick:touch.tick});
  }
  pendingTouches=waiting;
  const oldest=Math.min(tick-BALL_TOUCH_SETTLE_TICKS,...waiting.map(t=>t.tick))-BALL_TOUCH_CLAIM_TICKS;
  touchClaims=touchClaims.filter(c=>c.tick>=oldest);
 }
 function snapshot(asOfTick=tick){
  if(!Number.isSafeInteger(asOfTick)||asOfTick<0||asOfTick>tick)throw new RangeError('Canonical action snapshot outside observed ticks');
  const records=freezeList(journal.filter(r=>r.recognitionTick<=asOfTick));
  const actions=projectCanonicalCurrentActions(records);
  return Object.freeze({version:1,sessionId,asOfTick,records,actions,actionCount:actions.length,episodes:projectCanonicalEpisodes(records,actions),officialMatchAuthority:false});
 }
 // Internal only: no core/LAB mutation endpoint. A revision requires a
 // distinct stored native execution evidence record for the same anchor.
 // Conflict alone is not retraction; no live source is authorized to retract yet.
 function revise({actionId,evidenceId,reason,type}){
  const original=byId.get(actionId),evidence=byId.get(evidenceId),prior=currentActions.get(actionId);
  if(original?.kind!=='action'||!prior||evidence?.kind!=='evidence'||evidence.executionAnchor!==original.executionAnchor||
   evidence.actorId!==original.actorId||evidence.occurrenceTick!==original.occurrenceTick||!types.has(type)||evidence.proposedType!==type||
   typeof reason!=='string'||!reason.trim()||type===prior.type)throw new TypeError('Evidence-backed canonical reclassification required');
  const previousRevisionId=revisions.get(actionId)??null;
  const id=append('revision','canonical-evidence-review',original.occurrenceTick,original.actorId,key(actionId,previousRevisionId,evidenceId,type),{actionId,previousRevisionId,type,reason:reason.trim(),relatedIds:freezeList([evidenceId])});
  revisions.set(actionId,id);currentActions.set(actionId,Object.freeze({...prior,type}));
  latest=freezeList([...latest,byId.get(id)]);return byId.get(id);
 }
 return Object.freeze({observe,snapshot,latest:()=>latest,revise,
  canonicalFutureStateSnapshot:()=>structuredClone({sessionId,tick,latest,journal,seen:[...seen],byId:[...byId],
   confirmed:[...confirmed],lastIntents:[...lastIntents],currentActions:[...currentActions],deliveryIndex:[...deliveryIndex],
   gripIndex:[...gripIndex],revisions:[...revisions],observedShoulderPairs:[...observedShoulderPairs],shotIndex:[...shotIndex],openEpisodes:[...openEpisodes],pendingTouches,touchClaims})});
}

// Pure read-side projection: logical revisions never remove original history.
// Invalidation is supported by the projection, but no current native producer
// has authority to issue retractions. No public engine/LAB correction method.
export function projectCanonicalCurrentActions(records){
 const actions=new Map(),revisionHeads=new Map();
 for(const r of records){
  if(r.kind==='action'){actions.set(r.recordId,r);continue;}
  if(r.kind!=='revision'||!actions.has(r.actionId)||r.previousRevisionId!==(revisionHeads.get(r.actionId)??null))continue;
  const prior=actions.get(r.actionId);
  revisionHeads.set(r.actionId,r.recordId);
  if(r.invalidated===true){actions.delete(r.actionId);continue;}
  actions.set(r.actionId,Object.freeze({...prior,type:r.type,revisionId:r.recordId,revisionRecognitionTick:r.recognitionTick}));
 }
 return Object.freeze([...actions.values()].sort((a,b)=>a.occurrenceTick-b.occurrenceTick||(a.occurrenceId<b.occurrenceId?-1:a.occurrenceId>b.occurrenceId?1:0)));
}


// Current valid Carry links only; historical records remain immutable.
export function projectCanonicalEpisodes(records,actions=projectCanonicalCurrentActions(records)){
 const valid=new Set(actions.filter(a=>a.type==='CARRY').map(a=>a.recordId)),episodes=new Map();
 for(const r of records){
  if(r.kind==='episode-start')episodes.set(r.recordId,{episodeId:r.recordId,type:r.episodeType,actorId:r.actorId,opponentId:r.opponentId,startTick:r.occurrenceTick,recognitionTick:r.recognitionTick,endTick:null,actionIds:[],evidenceIds:r.evidenceId?[r.evidenceId]:[]});
  const ep=episodes.get(r.episodeId);if(!ep)continue;
  if(r.kind==='episode-link'&&valid.has(r.actionId)&&!ep.actionIds.includes(r.actionId))ep.actionIds.push(r.actionId);
  if(r.kind==='episode-end')ep.endTick=r.occurrenceTick;
 }
 return Object.freeze([...episodes.values()].filter(e=>e.actionIds.length||e.evidenceIds.length).map(e=>Object.freeze({...e,actionIds:Object.freeze(e.actionIds),evidenceIds:Object.freeze(e.evidenceIds),counting:false})));
}
