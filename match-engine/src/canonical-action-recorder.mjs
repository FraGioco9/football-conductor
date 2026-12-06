// #1022 F1-P: engine-owned, session-local diagnostic journal. No physics or sporting authority.
// First integration slice: immutable evidence and confirmed-action capture. Corrections, outcome attribution and UI cutover follow on this Draft.
let nextSession=0;
export function createCanonicalActionRecorder(){
 const sessionId=`action-session-${++nextSession}`;
 const types=new Set(['CARRY','PASS','CROSS','RECEPTION','SHOT','CLEARANCE','TACKLE','INTERCEPTION','BLOCK','SHOULDER_CHALLENGE','DIVE','HIGH_CLAIM','CATCH','PUNCH','PARRY','KEEPER_DISTRIBUTION','FEINT']);
 const journal=[],seen=new Set(),confirmed=new Map(),lastIntents=new Map();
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
  seen.add(recordId);journal.push(record);return recordId;
 }
 function observe({tick:nextTick,foot=null,body=null,action=null,carryEvents=[],reception=null,keepers=[],decisions=[]}){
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
  for(const [surface,ids] of [['lower-leg',body?.lowerLegBallStarts],['head',body?.headBallStarts],['aerial-control',body?.aerialControlStarts]]){
   for(const actor of ids??[])append('contact','native-body-ball-start',tick,actor,key(surface,actor,tick),{surface});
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
   const evidenceId=append('evidence',source,occurrence,actor,sourceKey,{proposedType:type,...details});
   if(!types.has(type)){
    append('unresolved',source,occurrence,actor,key(anchor,'unsupported'),{reason:'unsupported-executed-type',relatedIds:freezeList([evidenceId])});return;
   }
   const list=candidates.get(anchor)??[];
   list.push({type,actor,occurrence,anchor,source,details,evidenceId});candidates.set(anchor,list);
  }
  if(action?.tick===tick&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&validActor(action.playerId)){
   const actor=action.playerId,side=sourceFoot(actor);
   const aerial=action.nativeExclusiveHeadStart===true||action.nativeExclusiveAerialControlStart===true;
   const anchor=side&&!aerial?shoeKey(actor,tick,side):key('executor',actor,tick);
   const type=({
    'aerial-control':'RECEPTION','standing-tackle':'TACKLE','sliding-tackle':'TACKLE'
   })[action.action]??String(action.action).toUpperCase();
   candidate(type,actor,tick,anchor,'native-executor',key('executor',actor,tick),{
    technique:action.nativeVolley===true?'volley':action.nativeExclusiveHeadStart===true?'header':action.defensiveTarget?.intervention??action.surface??null,
    profile:action.labShotCalibration?.profile??action.shotProfile??null,
    deliveryProfile:action.passTarget?.deliveryProfile??action.crossTarget?.deliveryProfile??null,
    loftedProfile:action.passTarget?.loftedProfile??null,
    firstTime:action.firstTimeShotEvidence?true:null,
    targetId:action.passTarget?.recipientId??action.crossTarget?.recipientId??action.recipientId??null,
    carryPhase:action.action==='carry'?(action.decisionContext?.nativeCarryTouch?.phaseProposal?.phase??action.decisionContext?.nativeCarryTouch?.carryPhase??decisions.find(d=>d.id===actor&&d.tick===tick&&d.kind==='carry-ball'&&d.originalCanonicalMover===true&&d.readOnly===true)?.carryPhase??null):null,
    contactId:side&&!aerial?contact(actor,tick,side):null
   });
  }
  for(const touch of carryEvents??[]){
   if(touch?.tick!==tick||touch.source!=='native-solver-contact'||touch.additionalImpulseApplied!==false||
      !validTick(touch.contactStartTick)||touch.contactStartTick>tick||!validActor(touch.id)||
      !['left','right'].includes(touch.foot)||
      !(touch.solverImpulseEstimateNs>0||touch.manifoldNormalImpulseSumNs>0))continue;
   const anchor=shoeKey(touch.id,touch.contactStartTick,touch.foot);
   const details={carryPhase:touch.carryPhase??null,contactId:contact(touch.id,touch.contactStartTick,touch.foot),technique:touch.kind==='brake'?'sole-brake':null};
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
   const punch=keeper.highHandAction;
   if(punch?.tick===tick&&punch.kind==='punch'&&punch.actualPhysicsImpulseApplied===true)
    candidate('PUNCH',actor,tick,key('keeper-hand-act',actor,tick),'native-keeper-punch',key('keeper-punch',actor,tick));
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
   const actionId=append('action',first.source,first.occurrence,first.actor,anchor,{type:first.type,...first.details,relatedIds});
   if(actionId)confirmed.set(anchor,{type:first.type,actionId});
  }
  latest=freezeList(journal.slice(first));return latest;
 }
 function snapshot(asOfTick=tick){
  if(!Number.isSafeInteger(asOfTick)||asOfTick<0||asOfTick>tick)throw new RangeError('Canonical action snapshot outside observed ticks');
  const records=freezeList(journal.filter(r=>r.recognitionTick<=asOfTick));
  const actions=freezeList(records.filter(r=>r.kind==='action').sort((a,b)=>a.occurrenceTick-b.occurrenceTick||(a.occurrenceId<b.occurrenceId?-1:a.occurrenceId>b.occurrenceId?1:0)));
  return Object.freeze({version:1,sessionId,asOfTick,records,actions,actionCount:actions.length,officialMatchAuthority:false});
 }
 return Object.freeze({observe,snapshot,latest:()=>latest});
}
