import {attackDirection,validateAttackPolarity,goalwardCarryUnit,nativeOpenCarryUnit,nativeCarryPursuitTarget} from './match-directions.mjs';
import {validateCarryMovementIntent,directionalCarryContactBearing,selectNativeOpenCarryPhase,planNativeCarryPhaseImpulse,hasNativeOpenCarrySpace,nativeReferenceCarryKinematics} from './solo-carry-phases.mjs';
import {planOpenCarryCycle} from './native-open-carry-cycle.mjs';
import {isRestingGroundBall,bodyScreensBall,nativeLooseBallYieldTarget} from './native-team-movement.mjs';
// #628 research: proposal only; actual ball impulse needs authentic Rapier START.
import {selectDefensiveIntervention,planNativeShotBlock,observeNativeShotBlock,selectPermittedDefensiveTouch} from './defensive-intervention-selection.mjs';
import {createNativeFundamentalMask,createNativeDuelFundamentalMask,nativeDefensiveInterventionAllowed,nativePhysicalActionAllowed,nativeObservedActionAllowed,nativeKeeperDistributionAllowed} from './native-fundamental-mask.mjs';
export const ISOLATED_DRIBBLE_TOUCH_VERSION='me-628-dribble-grounded-pressure-paced-v3';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const opposite=side=>side==='home'?'away':'home';
export function isOpposingDuelPair(side,actor,opponent){
 return ['home','away'].includes(side)&&typeof actor?.id==='string'&&
  typeof opponent?.id==='string'&&actor.id.startsWith(side+'-')&&opponent.id.startsWith(opposite(side)+'-')&&
  (actor.team===undefined||actor.team===side)&&(opponent.team===undefined||opponent.team===opposite(side));
}
// A fast ball is still under control while it really travels with its
// runner: small relative speed and still within reach a moment later. A
// heavy touch that leaves the player behind stays loose at any speed, and
// so does a fast ball that a rival is closer to than its runner.
export function nativeBallMovesWithPlayer(player,b,v,rivals=[]){
 return rivals.every(p=>p.team===player?.team||Math.hypot(p.x-b.x,p.y-b.y)>=Math.hypot(player.x-b.x,player.y-b.y))&&
  [player?.vx,player?.vy].every(Number.isFinite)&&Math.hypot(v.x-player.vx,v.y-player.vy)<=2.5&&
  Math.hypot(b.x-player.x+(v.x-player.vx)*.20,b.y-player.y+(v.y-player.vy)*.20)<=1.15;
}
// Provisional control requires a genuine carry witness and live ball geometry.
export function observeNativeBallControl({players,ball,carryWitness,tick,activePlayers=players,attackPolarity=1}={}){
 const player=players?.find(p=>p.id===carryWitness?.playerId);
 const b=ball?.position,v=ball?.velocity;
 // Preserve the ordinary 5m/s bound. Only an already authenticated
 // Sprint action may justify retaining control above it, up to that
 // action's calibrated phase ceiling, in forward reachable open space.
 // A low-speed first touch can establish Sprint intent; later native
 // solver contacts may accelerate the ball without a new applied impulse.
 const speed=Math.hypot(v?.x,v?.y);
 const sprint=carryWitness?.sprintTargetMps;
 const dir=player&&Number.isFinite(sprint)?attackDirection(player.team,attackPolarity):null;
 const reachHorizonS=.20;
 const sprintReachable=dir!==null&&[player.vx,player.vy,b?.x,b?.y,v?.x,v?.y].every(Number.isFinite)&&
  (b.x-player.x)*dir>=0&&Math.abs(b.y-player.y)<=.40&&v.x*dir>0&&
  speed<=sprint&&Math.hypot(b.x-player.x+(v.x-player.vx)*reachHorizonS,
   b.y-player.y+(v.y-player.vy)*reachHorizonS)<=1.15&&
  Array.isArray(activePlayers)&&activePlayers.every(p=>p.team===player.team||
   (Number.isFinite(p.x)&&Number.isFinite(p.y)&&hasNativeOpenCarrySpace(b,p)));
 const near=player&&b&&v&&[player.x,player.y,b.x,b.y,b.z,v.x,v.y].every(Number.isFinite)&&
  Math.abs(b.x)<52.39&&Math.abs(b.y)<33.89&&Math.hypot(player.x-b.x,player.y-b.y)<=1.15&&
  b.z>=0.095&&b.z<=0.23&&(speed<=5||sprintReachable||nativeBallMovesWithPlayer(player,b,v,activePlayers));
 const controlled=!!near&&Number.isSafeInteger(carryWitness.tick)&&carryWitness.tick<=tick;
 return Object.freeze({kind:controlled?'controlled':'loose',playerId:controlled?player.id:null,
  sourceTick:controlled?carryWitness.tick:null,officialPossession:false});
}
// Historical name retained for source compatibility, not a separate policy.
export const observeDuelBallControl=observeNativeBallControl;
// UME-01: one native control lifecycle, parameterised only by physical
// participants. No LAB identity, formation, shirt number or attacker side.
// A release, conflicting contact or witnessed successful physical challenge
// invalidates the witness, never assigns it to another player.
const nativeControlObserverBindings=new WeakMap();
// Same limits as the ordinary ground carry: above them it cannot start yet.
const ballStillBouncing=ball=>ball.position.z>.23||Math.abs(ball.velocity?.z??0)>.8;
export function createNativeBallControlObserver(activeIds,outfieldIds,allowedFundamentals=null,{commonRecovery=false}={}){
 if(typeof commonRecovery!=='boolean')throw new TypeError('Native recovery evidence policy required');
 const mask=createNativeFundamentalMask(allowedFundamentals);
 if(!Array.isArray(activeIds)||!Array.isArray(outfieldIds)||
    new Set(activeIds).size!==activeIds.length||new Set(outfieldIds).size!==outfieldIds.length||
    !outfieldIds.every(id=>activeIds.includes(id)))throw new TypeError('Active physical participants required');
 let lastReception=null,witness=null,delivery=null,getUpUntil={},shoulderByPlayer={},lastInterventions={},lastBlock=null,blockCount=0,latest=Object.freeze({tick:0,...observeDuelBallControl(),delivery:null,getUpUntil:Object.freeze({}),shoulderByPlayer:Object.freeze({}),lastInterventions:Object.freeze({}),lastBlock:null,blockCount:0,keeperHold:null,keeperDistribution:null,lastReception:null});
 function observe({tick,players,ball,starts,active,bodyStarts=[],bodyActive=[],action,reception=null,physicalChallengeReleased=false,shoulderPlans=[],torsoPairs=[],bodies=[],beforeBallVelocity=null,afterSolverVelocity=null,keeperStates=[],attackPolarity=1,headStarts=[],headActive=[],aerialControlStarts=[],aerialControlActive=[],otherSurfaceContact=false,exclusiveShoeStart=true,nativeCarryContactEvents=[],nativePairedFeet=null}){
  validateAttackPolarity(attackPolarity);
  if(attackPolarity!==1&&activeIds.length!==22)throw new TypeError('Reversed control observation requires full-field native participants');
  if(tick!==latest.tick+1)throw new TypeError('Consecutive native control ticks required');
  const participants=players.filter(p=>outfieldIds.includes(p.id));
  const touching=[...new Set([...active,...bodyActive])].filter(id=>activeIds.includes(id));
  const started=[...new Set([...starts,...bodyStarts])].filter(id=>activeIds.includes(id));
  const header=!otherSurfaceContact&&action?.nativeExclusiveHeadStart===true&&action.actualNativeSolverContact===true&&
   headStarts.length===1&&headStarts[0]===action.playerId&&headActive.length===1&&headActive[0]===action.playerId&&
   starts.length===0&&active.length===0&&aerialControlActive.length===0&&aerialControlStarts.length===0;
  const aerialControl=!otherSurfaceContact&&action?.nativeExclusiveAerialControlStart===true&&action.actualNativeSolverContact===true&&aerialControlStarts.length===1&&aerialControlStarts[0]===action.playerId&&aerialControlActive.length===1&&aerialControlActive[0]===action.playerId&&!headActive.length&&!starts.length&&!active.length;
  const ground=!otherSurfaceContact&&bodyActive.length===0&&bodyStarts.length===0&&headActive.length===0&&aerialControlActive.length===0&&exclusiveShoeStart&&action?.nativeExclusiveHeadStart!==true&&action?.nativeExclusiveAerialControlStart!==true&&starts.length===1&&starts[0]===action?.playerId&&active.length===1&&active[0]===action?.playerId;
  const physical=action?.tick===tick&&activeIds.includes(action.playerId)&&
   (header||aerialControl||ground)&&
   touching.length===1&&touching[0]===action.playerId&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true;
  const real=physical&&nativeObservedActionAllowed(mask,action);
  if(witness&&(otherSurfaceContact||headActive.length||aerialControlActive.length||started.some(id=>id!==witness.playerId)||touching.some(id=>id!==witness.playerId)||physical&&(!real||action.action!=='carry')))witness=null;
  const block=nativeDefensiveInterventionAllowed(mask,'block')?observeNativeShotBlock({tick,delivery,players:participants,starts,bodyStarts,before:beforeBallVelocity,after:afterSolverVelocity,attackPolarity}):null;
  if(block){lastBlock=block;if(block.blocked)blockCount++;}
  if(delivery&&(tick-delivery.tick>180||otherSurfaceContact||headActive.length||aerialControlActive.length||started.length>0||touching.some(id=>id!==delivery.playerId)||physical&&!real))delivery=null;
  if(real){
   const source=players.find(p=>p.id===action.playerId);
   const receiver=['pass','cross'].includes(action.action)?players.find(p=>p.id===action.recipientId&&p.team===source?.team&&p.id!==source.id&&activeIds.includes(p.id)):null;
   delivery=['pass','cross','shot'].includes(action.action)?Object.freeze({tick,playerId:action.playerId,team:source?.team,kind:action.action,
    ...(receiver?{recipientId:receiver.id}:{}),...(action.passTarget?.deliveryProfile==='lofted'?{lofted:true}:{})}):null;
   if(action.action==='carry'&&outfieldIds.includes(action.playerId)){
    const phase=action.decisionContext?.nativeCarryTouch?.phaseProposal;
    // This metadata comes from the applied canonical action, not the
    // LAB requested phase. No witness can be created by movement alone.
    const sprintTargetMps=phase?.phase==='sprint'&&Number.isFinite(phase.controlledTargetSpeedMps)&&
     Number.isFinite(phase.calibratedTargetSpeedMps)&&phase.controlledTargetSpeedMps<=phase.calibratedTargetSpeedMps&&
     phase.controlledTargetSpeedMps>0&&phase.calibratedTargetSpeedMps>5?phase.calibratedTargetSpeedMps:null;
    witness={playerId:action.playerId,tick,...(sprintTargetMps!==null?{sprintTargetMps}:{})};
   }
  }
  // An actual graded first touch may seed the existing provisional Carry
  // lifecycle, but only when the original delivery, exclusive contact and
  // current ball motion all agree. It is not a new Carry event or impulse.
  let received=real&&aerialControl&&action.action==='aerial-control'&&outfieldIds.includes(action.playerId)?action.playerId:null;
  if(!witness&&!real&&action?.tick!==tick&&!latest.keeperHold&&
     mask.includes('carry')&&mask.includes('reception')&&
     !otherSurfaceContact&&!bodyStarts.length&&!bodyActive.length&&
     !headStarts.length&&!headActive.length&&!aerialControlStarts.length&&!aerialControlActive.length&&
     exclusiveShoeStart&&starts.length===1&&active.length===1&&starts[0]===active[0]&&
     reception?.tick===tick&&reception.actorId===starts[0]&&
     reception.nativeExclusiveShoeStart===true&&reception.originalRapierBallBody===true&&
     reception.actualPhysicsImpulseApplied===true&&reception.officialPossession===false&&
     reception.deliveryKind==='pass'&&reception.groundReceivingQuality?.quality>0&&
     ['motion','cushion','oriented'].includes(reception.groundControlMode)&&
     latest.delivery?.kind==='pass'&&!latest.delivery.lofted&&
     latest.delivery.tick===reception.originalPassTick&&
     latest.delivery.playerId===reception.originalPassActorId&&
     latest.delivery.recipientId===reception.actorId&&latest.delivery.team===reception.team){
   const actor=participants.find(p=>p.id===reception.actorId&&p.team===reception.team);
   const b=ball?.position,v=ball?.velocity,post=reception.realPostBallVelocity;
   if(actor&&[actor.x,actor.y,actor.vx,actor.vy,b?.x,b?.y,b?.z,v?.x,v?.y,v?.z,
      post?.x,post?.y,post?.z].every(Number.isFinite)&&
      Math.hypot(v.x-post.x,v.y-post.y,v.z-post.z)<=1e-6&&
      Math.hypot(v.x-actor.vx,v.y-actor.vy)<=2.5&&
      Math.hypot(b.x-actor.x+(v.x-actor.vx)*.20,b.y-actor.y+(v.y-actor.vy)*.20)<=1.15){
    // observeNativeBallControl below still applies its actual ball height,
    // speed and gap gates. Subsequent touches use the ordinary Carry path.
    witness={playerId:actor.id,tick};received=actor.id;
   }
  }
  // The first clean shoe contact on a ball nobody is delivering is a real
  // touch too: its author may now collect the ball instead of running into it.
  if(received===null&&!real&&!witness&&!delivery&&!latest.delivery&&!latest.keeperHold&&!otherSurfaceContact&&
     exclusiveShoeStart&&starts.length===1&&active.length===1&&starts[0]===active[0]&&outfieldIds.includes(starts[0])&&
     [...started,...touching].every(id=>id===starts[0])&&
     ![...headStarts,...headActive,...aerialControlStarts,...aerialControlActive].length)received=starts[0];
  // A confirmed uninterrupted native shoe episode can establish the same
  // provisional control as an applied Carry. A verified sole Brake also
  // retains physical control evidence without being a forward carry touch.
  // Restrict new solver-only acquisition to the player nearest the ball,
  // ahead of every opponent; retain existing
  // witnesses, delivery/reception priority and ordinary live geometry.
  if(!witness&&!real&&!latest.delivery&&!delivery&&!latest.keeperHold&&mask.includes('carry')&&
     !otherSurfaceContact&&!bodyStarts.length&&!bodyActive.length&&!headStarts.length&&!headActive.length&&
     !aerialControlStarts.length&&!aerialControlActive.length&&!(action?.tick===tick)&&nativeCarryContactEvents.length===1){
   const event=nativeCarryContactEvents[0],actor=participants.find(p=>p.id===event.id),pair=nativePairedFeet?.[event.id];
   if(actor&&['carry','brake'].includes(event.kind)&&event.source==='native-solver-contact'&&event.additionalImpulseApplied===false&&
      event.tick===tick&&Number.isSafeInteger(event.contactStartTick)&&event.contactStartTick>0&&event.contactStartTick<=tick&&
      (Number.isFinite(event.solverImpulseEstimateNs)&&event.solverImpulseEstimateNs>0||
       Number.isFinite(event.manifoldNormalImpulseSumNs)&&event.manifoldNormalImpulseSumNs>0)&&
      active.length===1&&active[0]===actor.id&&touching.length===1&&touching[0]===actor.id&&
      ['left','right'].includes(event.foot)&&pair?.active?.length===1&&pair.active[0]===event.foot&&
      starts.every(id=>id===actor.id)&&
      players.filter(p=>activeIds.includes(p.id)&&p.team!==actor.team).every(p=>Math.hypot(p.x-ball.position.x,p.y-ball.position.y)>Math.hypot(actor.x-ball.position.x,actor.y-ball.position.y))){
    witness={playerId:actor.id,tick};
   }
  }
  getUpUntil=Object.fromEntries(Object.entries(getUpUntil).filter(([,until])=>until>=tick));
  shoulderByPlayer=Object.fromEntries(Object.entries(shoulderByPlayer).filter(([,impact])=>impact.balance.until>=tick));
  lastInterventions=Object.fromEntries(Object.entries(lastInterventions).filter(([,impact])=>tick-impact.tick<=120));
  if(real&&nativePhysicalActionAllowed(mask,action)&&(action.action==='tackle'&&action.defensiveTarget?.intervention==='sliding-tackle'||commonRecovery&&['tackle','interception'].includes(action.action))){
   const actor=participants.find(p=>p.id===action.playerId),rival=participants.find(p=>p.id===action.defensiveTarget?.opponentId&&p.team!==actor?.team);
   if(actor&&rival){
    const impact=Object.freeze({tick,actorId:actor.id,opponentId:rival.id,intervention:commonRecovery?(action.defensiveTarget?.intervention??action.action):'sliding-tackle',effective:observeEffectiveDuelIntervention(actor,rival,ball.position,ball.velocity)});
    lastInterventions[actor.id]=impact;
    getUpUntil=applyNativeSlideRecovery(getUpUntil,impact);
   }
  }
  let shoulderReleased=false;
  for(const plan of shoulderPlans){
   if(!nativeDefensiveInterventionAllowed(mask,'shoulder-challenge'))continue;
   if(!outfieldIds.includes(plan.actorId)||!outfieldIds.includes(plan.opponentId)||shoulderByPlayer[plan.opponentId])continue;
   const impact=observeNativeShoulderChallenge({tick,plan,players:participants,ball:ball.position,torsoPairs,bodies});
   if(impact?.successful){shoulderByPlayer[impact.opponentId]=impact;shoulderReleased=true;}
  }
  if(physicalChallengeReleased===true||shoulderReleased){witness=null;delivery=null;}
  // Hand releases are a separate native physical source, never shoe evidence.
  const currentKeepers=keeperStates.filter(k=>k.tick===tick&&activeIds.includes(k.keeperId)&&players.some(p=>p.id===k.keeperId&&p.role==='goalkeeper'));
  const holding=(mask.includes('save')?currentKeepers:[]).filter(k=>k.catchState?.active&&Number.isSafeInteger(k.catchState.confirmedTick)&&k.catchState.confirmedTick<=tick);
  const keeperHold=holding.length===1?Object.freeze({keeperId:holding[0].keeperId,confirmedTick:holding[0].catchState.confirmedTick}):null;
  const released=currentKeepers.filter(k=>k.distribution?.keeperId===k.keeperId&&k.catchState?.active===false&&k.catchState.released===true);
  // The releasing glove itself may be in the combined body readout, but
  // no other hand, shoe or aerial surface can certify a distribution.
  const competingReleaseContact=id=>starts.length>0||active.length>0||headActive.length>0||aerialControlActive.length>0||bodyActive.some(actorId=>actorId!==id)||bodyStarts.some(actorId=>actorId!==id)||currentKeepers.some(k=>k.keeperId!==id&&(k.contact||k.catchState?.active||k.distribution?.tick===tick));
  const candidate=released.length===1?released[0].distribution:null;
  const keeperDistribution=!real&&candidate!==null&&!competingReleaseContact(candidate.keeperId)&&nativeKeeperDistributionAllowed(mask,candidate,{tick,priorHold:latest.keeperHold,players,activeIds})?candidate:null;
  if(keeperHold){witness=null;delivery=null;}
  if(keeperDistribution){witness=null;delivery=keeperDistribution.kind==='pass'?Object.freeze({tick,playerId:keeperDistribution.keeperId,team:keeperDistribution.team,kind:'pass',recipientId:keeperDistribution.recipientId,source:'native-keeper-grip-release'}):null;}
  // Remember who has just received the ball for real: an applied aerial
  // control or an authenticated ground reception. It ends once ordinary
  // Carry starts (a push on a ball that still bounces is not yet one),
  // anybody else or an unidentified surface touches the ball
  // (the receiver's own leg does not count), the ball is played away, or a
  // challenge, keeper or restart takes over. Evidence only, not possession.
  if(lastReception&&(otherSurfaceContact&&!touching.length||delivery||keeperHold||keeperDistribution||physicalChallengeReleased===true||shoulderReleased||
     real&&action.action!=='aerial-control'&&!(action.action==='carry'&&ballStillBouncing(ball))||
     [...started,...touching,...headStarts,...headActive,...aerialControlStarts,...aerialControlActive].some(id=>id!==lastReception.playerId)))lastReception=null;
  if(received!==null&&lastReception?.playerId!==received)lastReception=Object.freeze({playerId:received,tick});
  // The one early push is spent: until the ball settles it is only followed.
  if(lastReception&&!lastReception.pushed&&real&&action.action==='carry')lastReception=Object.freeze({...lastReception,pushed:true});
  const control=observeNativeBallControl({players:participants,ball,carryWitness:witness,tick,activePlayers:players.filter(p=>activeIds.includes(p.id)),attackPolarity});
  if(control.kind==='loose')witness=null;
  latest=Object.freeze({tick,...control,delivery,getUpUntil:Object.freeze({...getUpUntil}),shoulderByPlayer:Object.freeze({...shoulderByPlayer}),lastInterventions:Object.freeze({...lastInterventions}),lastBlock,blockCount,keeperHold,keeperDistribution,lastReception});
  return latest;
 }
 function clearForDeadBall(tick){
  if(tick!==latest.tick||tick<1)throw new TypeError('Current native control tick required for dead ball');
  lastReception=null;witness=null;delivery=null;getUpUntil={};shoulderByPlayer={};lastInterventions={};
  latest=Object.freeze({...latest,...observeDuelBallControl(),tick,delivery:null,
   getUpUntil:Object.freeze({}),shoulderByPlayer:Object.freeze({}),lastInterventions:Object.freeze({}),
   keeperHold:null,keeperDistribution:null,lastReception:null});
  return latest;
 }
 const observer=Object.freeze({snapshot:()=>latest,observe,clearForDeadBall,
  canonicalFutureStateSnapshot:()=>structuredClone({lastReception,witness,delivery,getUpUntil,shoulderByPlayer,lastInterventions,lastBlock,blockCount,latest})});
 nativeControlObserverBindings.set(observer,{activeIds:[...activeIds],outfieldIds:[...outfieldIds],mask});
 return observer;
}
// Compatibility export for existing tests and callers; the factory is identical.
export const createCollectiveBallControlObserver=createNativeBallControlObserver;
// Initial IDs select fixture participants, not action capabilities.
export function resolveDuelActors(players,initialSide,state=null,ball=null){
 const ids=[initialSide+'-10',opposite(initialSide)+'-2'];
 const live=state?.profile==='mixed'&&state.ballControl&&ball;
 const carrierId=live?state.ballControl.playerId:ids.includes(state?.carrierId)?state.carrierId:ids[0];
 const candidateId=ids.includes(state?.candidateId)&&state.candidateId!==carrierId?state.candidateId:null;
 // Nearest-ball approach is a movement plan, not assigned possession.
 const nearest=live&&carrierId===null?players.filter(p=>ids.includes(p.id)).sort((p,q)=>
  Math.hypot(p.x-ball.x,p.y-ball.y)-Math.hypot(q.x-ball.x,q.y-ball.y))[0]?.id:null;
 const primaryId=live?(carrierId??nearest):(candidateId??carrierId);
 const attacker=players.find(p=>p.id===primaryId),defender=players.find(p=>ids.includes(p.id)&&p.id!==primaryId);
 if(!attacker||!defender)throw new TypeError('Original two physical duel actors required');
 return {attacker,defender,attackingSide:attacker.team,carrierId,candidateId};
}
function fraction(variantIndex,tick){
 let state=2166136261;
 for(const c of 'dribble-1v1|'+variantIndex+'|'+tick)
  state=Math.imul(state^c.charCodeAt(0),16777619)>>>0;
 return state/4294967296;
}
export function chooseIsolatedDribbleTouch({variantIndex,tick,attackingSide,ballPosition,ballVelocity,defender=null,solo=false}={}){
 if(!Number.isSafeInteger(variantIndex)||variantIndex<0||variantIndex>29||
    !Number.isSafeInteger(tick)||tick<1||!['home','away'].includes(attackingSide)||
    !ballPosition||!ballVelocity||typeof solo!=='boolean'||
    (!solo&&(!defender||defender.team!==(attackingSide==='home'?'away':'home')))||
    (solo&&defender!==null)||
    ![ballPosition.x,ballPosition.y,ballVelocity.x,ballVelocity.y,
      ...(solo?[]:[defender.x,defender.y])].every(Number.isFinite))
  throw new TypeError('Original isolated 1v1 defender/ball source required');
 const attack=attackingSide==='home'?1:-1,f=fraction(variantIndex,tick);
 const distance=solo?Infinity:Math.hypot(ballPosition.x-defender.x,ballPosition.y-defender.y);
 // Stable seed-specific tendency, with small per-touch corrections, avoids
 // jagged random redirection on consecutive real 60Hz shoe contacts.
 const bias=(fraction(variantIndex,0)-0.5)*0.20;
 const lateralPressure=clamp((4-distance)/3,0,1);
 const awayFromDefender=solo?0:clamp((ballPosition.y-defender.y)*0.10,-0.24,0.24);
 const lateral=variantIndex===0?0:
  clamp(bias+awayFromDefender*lateralPressure+(f-0.5)*0.08,-0.34,0.34);
 // Speed-aware SMALL impulse: a rolling ball needs less added acceleration.
 // Never brakes by directly mutating ball velocity and never awards possession.
 const forwardSpeed=Math.max(0,attack*ballVelocity.x);
 const assistance=clamp((3.4-forwardSpeed)/1.8,0,1);
 const originalMagnitudeNs=variantIndex===0?0.12:
  0.095+f*0.075*(0.60+0.40*assistance);
 // Solo has no opponent-induced pressure and a closer genuine pursuit target.
 // Reduce actual native shoe-triggered impulse, not ball speed after the fact.
 // Original D-01 two-person measured physics stays byte-identical.
 // Two independently moving real shoes now provide more real contacts.
 // Soften the NATIVE START-only solo impulse (no post-step ball clamp).
 const magnitudeNs=solo?originalMagnitudeNs*0.44:originalMagnitudeNs;
 return Object.freeze({version:ISOLATED_DRIBBLE_TOUCH_VERSION,variantIndex,tick,
  dx:attack*8,dy:8*lateral,magnitudeNs,lateralRatio:lateral,
  fromLiveOpponent:!solo,soloCarry:solo,fromLiveBallVelocity:true,
  genuineRapierShoeStartRequired:true,decisionOnly:true,
  verifiedSecondTouch:false,verifiedDribble:false,
  officialPossession:false,officialMatchAction:false});
}

// D-02 active 1v1 only. Use live obstacle geometry rather than per-touch
// random direction. Carry toward a reachable opening; after passing the
// defender straighten toward goal. No success or possession guarantee.
export function chooseDirectedDribbleTouch({attackingSide,ballPosition:b,ballVelocity:v,defender,variantIndex,tick,attacker=null}={}){
 if(!['home','away'].includes(attackingSide)||!defender||
    defender.team==attackingSide||![b?.x,b?.y,v?.x,v?.y,defender.x,defender.y].every(Number.isFinite)||
    !Number.isSafeInteger(variantIndex)||variantIndex<0||variantIndex>29||!Number.isSafeInteger(tick)||tick<1)
  throw new TypeError('Directed dribble requires live ball and opposing defender');
 const live=planNativeCarryTouch({attacker,attackingSide,defender,ballPosition:b,ballVelocity:v});
 return Object.freeze({...live,version:'me-628-directed-dribble-v1',variantIndex,tick});
}
// Bearing of an opposed carry: around a threatening opponent, otherwise
// toward goal. One geometry for the runner's approach and for the touch.
// `evade` belongs to a runner whose objective is to beat this opponent: he
// commits earlier and wider to the free side, then heads for goal.
const EVADE=Object.freeze({offsetM:1.9,minForwardM:1.2,maxAngleRad:1,startM:4.5,passedM:-.3,leanS:.25,burstM:1.2});
function nativeEvadeBearing(b,dir,defender,ahead,lateral,goal){
 const threatening=ahead>=EVADE.passedM&&ahead<=EVADE.startM&&Math.abs(lateral)<EVADE.offsetM;
 // The free side is where the opponent is not, nor already moving to.
 const lean=lateral+(defender?.vy??0)*EVADE.leanS;
 const side=Math.abs(lean)>0.12?-Math.sign(lean):b.y>0?-1:1;
 const targetY=threatening?clamp(defender.y+side*EVADE.offsetM,-32,32):0;
 const angle=threatening?clamp(Math.atan2(targetY-b.y,Math.max(EVADE.minForwardM,ahead)),-EVADE.maxAngleRad,EVADE.maxAngleRad):Math.atan2(goal.y,dir*goal.x);
 return {threatening,side,targetY,angle};
}
export function nativeOpposedCarryBearing(b,attackingSide,defender=null,attackPolarity=1,{evade=false}={}){
 const dir=attackDirection(attackingSide,attackPolarity);
 const ahead=defender?dir*(defender.x-b.x):Infinity,lateral=defender?defender.y-b.y:0;
 const pressure=clamp((5-Math.hypot(ahead,lateral))/3.5,0,1);
 if(evade&&defender)return Object.freeze({ahead,pressure,...nativeEvadeBearing(b,dir,defender,ahead,lateral,goalwardCarryUnit(b,attackingSide,attackPolarity))});
 const threatening=ahead>=-0.65&&ahead<=5&&Math.abs(lateral)<2.2;
 // Tie-break only a head-on geometry; do not vary the side with time.
 const side=Math.abs(lateral)>0.12?-Math.sign(lateral):b.y>0?-1:1;
 const targetY=threatening?clamp(defender.y+side*1.35,-32,32):0;
 const goal=goalwardCarryUnit(b,attackingSide,attackPolarity);
 const angle=threatening?clamp(Math.atan2(targetY-b.y,Math.max(1.5,ahead+1.0)),-0.70,0.70):Math.atan2(goal.y,dir*goal.x);
 return Object.freeze({ahead,pressure,threatening,side,targetY,angle});
}
// An opponent close to the ball calls for close control; otherwise the
// ordinary live pace selection applies.
function selectNativeOpposedCarryPhase({attacker,ball,velocity,pressure,ahead=null,evade=false,previousPhase=null,previousCycle=null}){
 // Beating an opponent needs a change of pace, not a slow walk into him.
 if(evade&&pressure>0)return ahead>EVADE.burstM?'moderate':'sprint';
 return pressure>0?'control':selectNativeOpenCarryPhase({previousPhase,previousCycle,playerSpeedMps:Math.hypot(attacker.vx,attacker.vy),
  ballSpeedMps:Math.hypot(velocity.x,velocity.y),ballGapM:Math.hypot(attacker.x-ball.x,attacker.y-ball.y)});
}
// One live carry geometry for free play and locked duels. Physical
// strength and tie-break come from live state, never a fixture seed.
// Retain the accepted opposed-dribble ceiling and open-space ceiling.
export function planNativeCarryTouch({attacker=null,attackingSide,defender=null,ballPosition:b,ballVelocity:v,attackPolarity=1,phase=null,playerAttributes=undefined,nativeFixedSprintLongStride=false,historicalFixedCarry=false,compactCarry=false,carryIntent=null,contactShoe=null,evade=false}={}){
 const requested=validateCarryMovementIntent(carryIntent);
 if(requested&&(historicalFixedCarry||compactCarry||nativeFixedSprintLongStride))
  throw new TypeError('Explicit Carry movement requires current rolling contact');
 validateAttackPolarity(attackPolarity);
 if(!['home','away'].includes(attackingSide)||![b?.x,b?.y,v?.x,v?.y].every(Number.isFinite)||
    (defender!==null&&(defender.team===attackingSide||![defender.x,defender.y].every(Number.isFinite))))throw new TypeError('Live native carry geometry required');
 // A truly unopposed canonical actor uses the same named pace response as
 // the locked exercise. Opposed geometry remains U-01A, unchanged.
 if(hasNativeOpenCarrySpace(b,defender)&&attacker?.team===attackingSide&&[attacker.x,attacker.y,attacker.vx,attacker.vy].every(Number.isFinite)){
  const selected=requested?.phase??phase??selectNativeOpenCarryPhase({playerSpeedMps:Math.hypot(attacker.vx,attacker.vy),
   ballSpeedMps:Math.hypot(v.x,v.y),ballGapM:Math.hypot(attacker.x-b.x,attacker.y-b.y)});
  const dir=attackDirection(attackingSide,attackPolarity);
  const unit=requested?.heading??(defender===null?(historicalFixedCarry||compactCarry?{x:dir,y:0}:nativeOpenCarryUnit(b,attackingSide,attackPolarity)):goalwardCarryUnit(b,attackingSide,attackPolarity));
  // Face the real rolling contact approach, not the final outgoing
  // bearing. Exclusive START and the separating impulse gate are unchanged.
  const contactBearing=requested&&!requested.stop?directionalCarryContactBearing(unit,v):unit;
  if(requested&&!requested.stop&&(!Number.isFinite(attacker.facingRad)||
     Math.cos(attacker.facingRad)*contactBearing.x+Math.sin(attacker.facingRad)*contactBearing.y<Math.SQRT1_2))return null;
  const straight=planNativeCarryPhaseImpulse({phase:selected,player:attacker,attackingSide,ballVelocity:v,ballPosition:b,attackPolarity,playerAttributes,nativeFixedSprintLongStride,historicalFixedCarry,compactCarry,unit,carryIntent:requested,contactShoe});
  // Archived/compact comparison retains its original scalar impulse and
  // rotation; current open carry consumes the actual bounded vector.
  const proposal=(historicalFixedCarry||compactCarry)&&unit.y!==0?Object.freeze({...straight,impulseNs:straight.impulseNs===null?null:Object.freeze({x:unit.x*Math.abs(straight.impulseNs.x),y:unit.y*Math.abs(straight.impulseNs.x),z:0})}):straight;
  const magnitude=Math.hypot(proposal.impulseNs?.x??0,proposal.impulseNs?.y??0);
  return Object.freeze({version:'me-628-native-carry-geometry-v1',dx:proposal.impulseNs?.x??0,dy:proposal.impulseNs?.y??0,
   magnitudeNs:magnitude,desiredVelocity:Object.freeze(requested&&!requested.stop?
    {x:v.x+(proposal.impulseNs?.x??0)/.43,y:v.y+(proposal.impulseNs?.y??0)/.43}:
    {x:unit.x*proposal.controlledTargetSpeedMps,y:unit.y*proposal.controlledTargetSpeedMps}),
   targetY:defender===null?b.y:0,bypassSide:0,defenderAheadM:null,pressure:0,shieldingIntent:false,fromLiveOpponent:false,
   soloCarry:false,fromLiveBallVelocity:true,genuineRapierShoeStartRequired:true,decisionOnly:true,officialPossession:false,officialMatchAction:false,
   carryPhase:selected,phaseProposal:proposal,...(requested?{carryIntent:requested}:{}),...(!historicalFixedCarry&&!compactCarry?{rollingContact:true}:{})});
 }
 // Do not bypass the existing opposed-carry policy with an open-space intent.
 if(requested)return null;
 const maxImpulseNs=defender===null?0.42:0.30;
 const dir=attackDirection(attackingSide,attackPolarity);
 const {ahead,pressure,threatening,side,targetY,angle}=nativeOpposedCarryBearing(b,attackingSide,defender,attackPolarity,{evade});
 const shield=evade?null:planDribbleShield(attacker,defender,b,v,attackingSide,attackPolarity);
 // Outside shielding, an opposed carrier uses the same rolling-touch law as
 // an unopposed one: the push is relative to the runner and has to be
 // recoverable. Only the bearing (around the opponent) is different.
 if(!shield&&!historicalFixedCarry&&!compactCarry&&defender!==null&&attacker?.team===attackingSide&&
    [attacker.x,attacker.y,attacker.vx,attacker.vy].every(Number.isFinite)){
  const unit={x:dir*Math.cos(angle),y:Math.sin(angle)};
  const selected=phase??selectNativeOpposedCarryPhase({attacker,ball:b,velocity:v,pressure,ahead,evade});
  const proposal=planNativeCarryPhaseImpulse({phase:selected,player:attacker,attackingSide,ballVelocity:v,ballPosition:b,attackPolarity,playerAttributes,unit,contactShoe,opposed:true});
  const dx=proposal.impulseNs?.x??0,dy=proposal.impulseNs?.y??0;
  return Object.freeze({version:'me-628-native-carry-geometry-v1',dx,dy,magnitudeNs:Math.hypot(dx,dy),
   desiredVelocity:Object.freeze({x:unit.x*proposal.controlledTargetSpeedMps,y:unit.y*proposal.controlledTargetSpeedMps}),targetY,
   bypassSide:threatening?side:0,defenderAheadM:ahead,pressure,shieldingIntent:false,
   fromLiveOpponent:true,opponentId:defender.id??null,soloCarry:false,fromLiveBallVelocity:true,
   genuineRapierShoeStartRequired:true,decisionOnly:true,officialPossession:false,officialMatchAction:false,
   carryPhase:selected,phaseProposal:proposal,rollingContact:true});
 }
 const speed=threatening?2.5-0.5*pressure:3.0;
 const desired=shield?{x:dir*Math.max(.30,.85*shield.away.x*dir+.30),y:.85*shield.away.y}:
  {x:dir*speed*Math.cos(angle),y:speed*Math.sin(angle)};
 const dx=desired.x-v.x,dy=desired.y-v.y,delta=Math.hypot(dx,dy);
 // Limit actual corrective impulse, including braking. Never set velocity.
 const magnitudeNs=Math.min(shield?0.18:maxImpulseNs,0.43*delta);
 return Object.freeze({version:'me-628-native-carry-geometry-v1',
  dx,dy,magnitudeNs,desiredVelocity:Object.freeze(desired),targetY,
  bypassSide:threatening?side:0,defenderAheadM:defender?ahead:null,pressure,shieldingIntent:shield!==null,
  fromLiveOpponent:defender!==null,opponentId:defender?.id??null,soloCarry:false,fromLiveBallVelocity:true,
  genuineRapierShoeStartRequired:true,decisionOnly:true,officialPossession:false,officialMatchAction:false});
}
// Keep the original mover aligned with the real rolling ball so the next
// authentic shoe contact can follow a lateral touch; do not chase a fixed
// world-X offset after an evasion.
// Diagnostic identity of the actual selected shielding waypoint. Keep the
// target shape and all movement calculations unchanged.
const shieldingWaypoints=new WeakMap();
export const nativeShieldingWaypointWitness=target=>shieldingWaypoints.get(target)??null;
export function directedDribbleApproachTarget(attacker,b,v,attackingSide,defender=null,attackPolarity=1){
 const shield=planDribbleShield(attacker,defender,b,v,attackingSide,attackPolarity);
 if(shield){
  shieldingWaypoints.set(shield.target,Object.freeze({actorId:attacker.id,opponentId:defender.id}));
  return shield.target;
 }
 const dir=attackDirection(attackingSide,attackPolarity);
 const gap=Math.hypot(b.x-attacker.x,b.y-attacker.y);
 const lead=clamp(gap/12,0,0.20);
 const speed=Math.hypot(v.x,v.y);
 const goal=goalwardCarryUnit(b,attackingSide,attackPolarity);
 const ux=speed>0.35&&v.x*dir>0.15?v.x/speed:goal.x;
 const uy=speed>0.35&&v.x*dir>0.15?v.y/speed:goal.y;
 return Object.freeze({x:clamp(b.x+v.x*lead-0.30*ux,-51.99,51.99),
  y:clamp(b.y+v.y*lead-0.30*uy,-33.49,33.49)});
}

// Ball-to-opponent distance that leaves room for the holder's body.
const SHIELD_ROOM_M=1.3;
// Closer than this the ball is under the body, out of reach of either boot; a
// step to this distance puts it back in front of them.
const UNDER_BODY_M=0.20,BOOT_CLEARANCE_M=0.36;
// Waiting beside a resting ball protects nothing. Already between it and the
// opponent, play it away from him; with no room to get in between, the nearer
// player goes for the ball and the farther one eases back. Movement only.
function planRestingBallTarget({player,opponent,ball}){
 const px=player.x-ball.x,py=player.y-ball.y,ballGap=Math.hypot(px,py);
 const ox=opponent.x-ball.x,oy=opponent.y-ball.y,pressureGap=Math.hypot(ox,oy);
 if(ballGap>0.9||pressureGap<0.15)return null;
 const away={x:-ox/pressureGap,y:-oy/pressureGap};
 const steppingOff=px*(player.vx??0)+py*(player.vy??0)>0;
 if(ballGap<UNDER_BODY_M||ballGap<BOOT_CLEARANCE_M&&steppingOff){
  const side=-px*away.y+py*away.x>=0?1:-1;
  return {x:ball.x-away.y*side*0.5,y:ball.y+away.x*side*0.5};
 }
 if(bodyScreensBall(player,opponent,ball))return {x:ball.x+away.x*0.25,y:ball.y+away.y*0.25};
 if(pressureGap>=SHIELD_ROOM_M)return null;
 return nativeLooseBallYieldTarget(player,opponent,ball)??
  {x:ball.x-px/ballGap*0.25,y:ball.y-py/ballGap*0.25};
}
// Current opposed carry shares directed dribble approach and shielding.
// No new possession or contact permission.
export function planNativeOpposedCarryMotion({player,ball,velocity,opponent,attackPolarity=1,carryIntent=null,previousPhase=null,previousCycle=null,witnessTick=null,playerAttributes=undefined,contestRestingBall=false,evade=false}={}){
 if(!player||!opponent||opponent.team===player.team||hasNativeOpenCarrySpace(ball,opponent))return null;
 const requested=validateCarryMovementIntent(carryIntent);
 // A current controlled carrier may stop the body under pressure. The
 // canonical mover decelerates toward its current centre; this supplies
 // no contact, open-space cycle, or impulse authority. The physical
 // opposed carry selector still rejects explicit open-space impulses.
 if(requested?.stop===true)return Object.freeze({phase:requested.phase,
  target:Object.freeze({x:player.x,y:player.y}),carryIntent:requested});
 const {pressure,angle,ahead}=nativeOpposedCarryBearing(ball,player.team,opponent,attackPolarity,{evade});
 const phase=selectNativeOpposedCarryPhase({attacker:player,ball,velocity,pressure,ahead,evade,previousPhase,previousCycle});
 const shield=planDribbleShield(player,opponent,ball,velocity,player.team,attackPolarity);
 if(shield&&contestRestingBall&&isRestingGroundBall(ball,velocity)){
  const target=planRestingBallTarget({player,opponent,ball});
  if(target)return Object.freeze({phase,faceBall:true,target:Object.freeze({x:clamp(target.x,-51.99,51.99),y:clamp(target.y,-33.49,33.49)})});
 }
 if(shield&&!evade)
  return Object.freeze({phase,target:directedDribbleApproachTarget(player,ball,velocity,player.team,opponent,attackPolarity)});
 // The same paced approach, strike, release and interception of the rolling
 // ball as open carry. An unpaced full-speed chase hits the ball away.
 const unit={x:attackDirection(player.team,attackPolarity)*Math.cos(angle),y:Math.sin(angle)};
 const configuration=nativeReferenceCarryKinematics(phase,playerAttributes);
 const cycle=planOpenCarryCycle({phase,configuration,player,ball,velocity,unit,previous:previousCycle,witnessTick,opposed:true});
 return Object.freeze({phase,configuration,cycle,
  target:nativeCarryPursuitTarget({target:cycle.target,player,ball,unit,team:player.team,polarity:attackPolarity})});
}

// D-03: protect a reachable ball from close side/rear pressure. The
// target is only intent; the existing mover and Rapier contacts decide
// whether the player can actually get his body between opponent and ball.
export function planDribbleShield(attacker,defender,b,v,attackingSide,attackPolarity=1){
 validateAttackPolarity(attackPolarity);
 if(!['home','away'].includes(attackingSide)||!attacker||!defender||
    ![attacker.x,attacker.y,defender.x,defender.y,b?.x,b?.y,v?.x,v?.y].every(Number.isFinite))return null;
 const dir=attackDirection(attackingSide,attackPolarity);
 const dx=defender.x-b.x,dy=defender.y-b.y,pressureGap=Math.hypot(dx,dy);
 const ballGap=Math.hypot(attacker.x-b.x,attacker.y-b.y);
 // Do not turn an open forward lane or a lost ball into shielding.
 if(pressureGap<0.15||pressureGap>1.8||ballGap>0.9||
    dir*dx>0.65||Math.hypot(v.x,v.y)>3.5)return null;
 const ux=dx/pressureGap,uy=dy/pressureGap;
 return Object.freeze({target:Object.freeze({x:clamp(b.x+0.36*ux,-51.99,51.99),y:clamp(b.y+0.36*uy,-33.49,33.49)}),
  away:Object.freeze({x:-ux,y:-uy}),pressureGap,ballGap});
}
// Observe actual body-between-ball geometry, not successful possession.
export function observeDribbleShield(attacker,defender,b){
 const dx=defender.x-b.x,dy=defender.y-b.y,gap=Math.hypot(dx,dy);
 if(gap<0.15||gap>1.8)return false;
 const ax=attacker.x-b.x,ay=attacker.y-b.y;
 const along=(ax*dx+ay*dy)/gap,across=Math.abs(ax*dy-ay*dx)/gap;
 return along>=0.12&&along<=Math.min(0.85,gap-0.12)&&across<=0.30&&Math.hypot(ax,ay)<=0.85;
}
// A retained touch must follow an actual shielding sample and actual
// pressure, with no intervening defender ball contact. No inferred win.
export function createDribbleShieldObserver(side){
 const ids=[side+'-10',opposite(side)+'-2'];
 let samples=0,retainedTouches=0,priorShieldTick=null,latest=null,lastCarrier=null;
 return Object.freeze({canonicalFutureStateSnapshot:()=>structuredClone({samples,retainedTouches,priorShieldTick,latest,lastCarrier}),
  observe({tick,players,ball,starts,bodyStarts,action,carrierId=ids[0]}){
  const attackerId=ids.includes(carrierId)?carrierId:ids[0],defenderId=ids.find(id=>id!==attackerId);
  if(lastCarrier!==attackerId)priorShieldTick=null;
  lastCarrier=attackerId;
  const attacker=players.find(p=>p.id===attackerId),defender=players.find(p=>p.id===defenderId);
  const shielding=observeDribbleShield(attacker,defender,ball.position);
  const opponentContact=starts.includes(defenderId)||bodyStarts.includes(defenderId);
  if(opponentContact||priorShieldTick!==null&&tick-priorShieldTick>60)priorShieldTick=null;
  let retained=false;
  if(priorShieldTick!==null&&tick>priorShieldTick&&!opponentContact&&
     starts.length===1&&starts[0]===attackerId&&action?.tick===tick&&
     action.playerId===attackerId&&action.action==='carry'&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true){
   retained=true;retainedTouches++;priorShieldTick=null;
  }
  if(shielding){samples++;if(!opponentContact&&!retained)priorShieldTick=tick;}
  latest=Object.freeze({tick,actorId:attackerId,shielding,samples,retained,retainedTouches,opponentContact,officialPossession:false,shieldingOutcomeProven:false});
  return latest;
 }});
}

// D-04: defensive movement in the active 1v1 only. Read the current
// carrier/ball separation and rolling trajectory, contain a controlled
// ball from the goal side, close a loose ball, recover when bypassed.
// These are movement intents, not tackles or possession decisions.
export function planDribbleDefender({attackingSide,attacker,defender,ballPosition:b,ballVelocity:v}={}){
 if(!isOpposingDuelPair(attackingSide,attacker,defender)||
    ![attacker.x,attacker.y,defender.x,defender.y,b?.x,b?.y,v?.x,v?.y].every(Number.isFinite))
  throw new TypeError('Original 1v1 actors and live ball required');
 const dir=attackingSide==='home'?1:-1;
 const gap=Math.hypot(defender.x-b.x,defender.y-b.y);
 const carrierGap=Math.hypot(attacker.x-b.x,attacker.y-b.y);
 const goalSide=dir*(defender.x-b.x);
 const lead=clamp(gap/12,0,0.35);
 const bx=clamp(b.x+v.x*lead,-51.99,51.99),by=clamp(b.y+v.y*lead,-33.49,33.49);
 const exposed=carrierGap<=1.15&&gap<=1.8&&goalSide>=-0.55&&
  !observeDribbleShield(attacker,defender,b)&&Math.hypot(v.x,v.y)<=3.5;
 const mode=carrierGap>1.15||exposed?'press':goalSide< -0.55?'recover':gap>3.2?'press':'contain';
 // In a controlled duel, block the goal-facing route instead of chasing
 // an arbitrary side. A loose ball may be attacked directly.
 const goalDx=dir*52.5-bx,goalDy=-by,goalDistance=Math.max(0.01,Math.hypot(goalDx,goalDy));
 const standOff=mode==='recover'?1.35:mode==='contain'?1.15:carrierGap>1.15||exposed?0.22:0.85;
 const target=Object.freeze({x:clamp(bx+standOff*goalDx/goalDistance,-51.99,51.99),
  y:clamp(by+standOff*goalDy/goalDistance,-33.49,33.49)});
 return Object.freeze({mode,target,carrierGapM:carrierGap,defenderGapM:gap,goalSideM:goalSide,
  decisionOnly:true,officialPossession:false});
}

// D-09a: choose a short open ball route beside the tackler, rather
// than kicking straight through the old carrier or into the tackler's body.
// Score only current geometry. The actual impulse is still native and
// bounded, and either player can reach the real ball afterwards.
export const STANDING_TACKLE_TARGET_SPEED_MPS=2.8;
export const SLIDING_TACKLE_TARGET_SPEED_MPS=6.5;
export const SLIDING_TACKLE_MAX_IMPULSE_NS=3.2;
export function planDefensiveBallRelease(attacker,defender,b,attackingSide,{sliding=false,attackPolarity=1}={}){
 const dir=attackDirection(attackingSide,attackPolarity);
 const da=Math.hypot(defender.x-attacker.x,defender.y-attacker.y);
 if(da<0.15)return null;
 const ax=(defender.x-attacker.x)/da,ay=(defender.y-attacker.y)/da;
 const tx=-dir*ay,ty=dir*ax;
 const candidates=[];
 const distance=sliding?2.4:1.05;
 for(const sign of [1,-1])for(const along of [0,0.28,0.35,0.50,-0.20]){
  const norm=Math.hypot(along,1),ux=(ax*along+tx*sign)/norm,uy=(ay*along+ty*sign)/norm;
  const end={x:b.x+ux*distance,y:b.y+uy*distance};
  if(Math.abs(end.x)>51.95||Math.abs(end.y)>33.35)continue;
  const gap=(p,x,y)=>Math.hypot(p.x-x,p.y-y);
  const d=gap(defender,end.x,end.y),a=gap(attacker,end.x,end.y);
  const startD=gap(defender,b.x,b.y),startA=gap(attacker,b.x,b.y);
  let clearance=Infinity;
  // Reject a route that first travels deeper into either player.
  for(const t of [0.10,0.25,0.50,0.75,1]){
   const x=b.x+ux*distance*t,y=b.y+uy*distance*t;
   clearance=Math.min(clearance,gap(defender,x,y)-Math.min(startD,0.58),
    gap(attacker,x,y)-Math.min(startA,0.58));
  }
  // Do not select a direction that drives the ball deeper into a body.
  if(clearance< -0.03)continue;
  const advance=(a-startA);
  const score=2.5*(a-d)+1.8*clearance+0.5*advance-0.9*Math.abs(d-(sliding?2.1:0.95));
  candidates.push({ux,uy,end,d,a,clearance,score});
 }
 if(!candidates.length)return null;
 candidates.sort((a,b)=>b.score-a.score);
 const best=candidates[0];
 return Object.freeze({target:Object.freeze(best.end),ux:best.ux,uy:best.uy,
  projectedTacklerGapM:best.d,projectedOpponentGapM:best.a,
  pathClearanceGainM:best.clearance,decisionOnly:true});
}

// Pursue the released ball from the player's actual approach side.
// Do not aim a recovery runner behind the opponent's body just because
// that is the normal attacking direction.
export function planDuelRecoveryApproach(player,b,v){
 const gap=Math.hypot(b.x-player.x,b.y-player.y),lead=clamp(gap/7,0.08,0.28);
 const x=b.x+v.x*lead,y=b.y+v.y*lead;
 const dx=x-player.x,dy=y-player.y,d=Math.hypot(dx,dy);
 return Object.freeze({x:clamp(x-(d>0.05?dx/d:0)*0.20,-51.99,51.99),
  y:clamp(y-(d>0.05?dy/d:0)*0.20,-33.49,33.49)});
}

// D-09b: avoid steering through a real opponent after the ball changes side.
// Only a waypoint is returned; the canonical mover owns collision rejection.
const duelBound=(x,y)=>Object.freeze({x:clamp(x,-51.99,51.99),y:clamp(y,-33.49,33.49)});
function segmentGap(start,end,other){
 const dx=end.x-start.x,dy=end.y-start.y,den=dx*dx+dy*dy;
 const t=den>1e-10?clamp(((other.x-start.x)*dx+(other.y-start.y)*dy)/den,0,1):0;
 return Math.hypot(start.x+dx*t-other.x,start.y+dy*t-other.y);
}
export function routeDuelAroundOpponent(player,opponent,target){
 const gap=Math.hypot(player.x-opponent.x,player.y-opponent.y);
 const travel=Math.hypot(target.x-player.x,target.y-player.y);
 const originalClearance=segmentGap(player,target,opponent);
 if(gap<0.05||travel<0.10||originalClearance>=Math.min(gap,1.05)-0.02)
  return Object.freeze({target,detour:false,clearanceM:originalClearance});
 const ux=(player.x-opponent.x)/gap,uy=(player.y-opponent.y)/gap;
 const choices=[1,-1].map(sign=>{
  const waypoint=duelBound(opponent.x+1.12*ux-0.80*sign*uy,opponent.y+1.12*uy+0.80*sign*ux);
  const clearance=segmentGap(player,waypoint,opponent);
  return {waypoint,clearance,score:Math.hypot(waypoint.x-target.x,waypoint.y-target.y)
   +0.25*Math.hypot(waypoint.x-player.x,waypoint.y-player.y)};
 }).filter(x=>x.clearance>=Math.min(gap,1.05)-0.02&&Math.hypot(x.waypoint.x-player.x,x.waypoint.y-player.y)>0.10);
 choices.sort((a,b)=>a.score-b.score);
 const best=choices[0];
 return best?Object.freeze({target:best.waypoint,detour:true,clearanceM:best.clearance}):
  Object.freeze({target,detour:false,clearanceM:originalClearance});
}

// D-17: the two participants pursue the same physically loose ball.
// Neither prior contact nor a candidate flag reserves its collection.
// Independent approach directions use the existing collision-safe router.
export function planLooseDuelApproaches(players,b,v){
 if(players?.length!==2||players[0].team===players[1].team||
    !players.every(p=>typeof p.id==='string'&&Number.isFinite(p.x)&&Number.isFinite(p.y))||
    ![b?.x,b?.y,v?.x,v?.y].every(Number.isFinite))throw new TypeError('Two opposing players and live ball required');
 return Object.freeze(Object.fromEntries(players.map(p=>{
  const rival=players.find(q=>q.id!==p.id);
  return [p.id,routeDuelAroundOpponent(p,rival,planDuelRecoveryApproach(p,b,v))];
 })));
}

// Separate approach lanes after a contact. If the recovering actor can
// reach the ball at least as soon as his rival, the rival takes a distinct
// pressing/containment stance instead of aiming at the same foot space.
// A rival with a better route remains free to contest the actual ball.
export function planDuelPostContactAlignment({attacker,defender,attackingSide,candidateId,ballPosition:b,ballVelocity:v}){
 const first=candidateId===attacker.id?planDuelRecoveryApproach(attacker,b,v):
  directedDribbleApproachTarget(attacker,b,v,attackingSide,defender);
 const defense=planDribbleDefender({attackingSide,attacker,defender,ballPosition:b,ballVelocity:v});
 let second=defense.target;
 const ag=Math.hypot(attacker.x-b.x,attacker.y-b.y),dg=Math.hypot(defender.x-b.x,defender.y-b.y);
 if(dg>=ag-0.20&&Math.hypot(first.x-second.x,first.y-second.y)<1.12){
  const dx=defender.x-first.x,dy=defender.y-first.y,d=Math.hypot(dx,dy);
  const ux=d>0.05?dx/d:attackingSide==='home'?1:-1,uy=d>0.05?dy/d:0;
  second=duelBound(first.x+ux*1.12,first.y+uy*1.12);
 }
 const a=routeDuelAroundOpponent(attacker,defender,first);
 const d=routeDuelAroundOpponent(defender,attacker,second);
 return Object.freeze({[attacker.id]:a,[defender.id]:d});
}

// D-05: grounded defensive intent, authorized only by the existing
// exclusive native shoe START gate. No automatic turnover.
export function chooseDribbleDefensiveTouch({attackingSide,attacker,defender,ballPosition:b,ballVelocity:v,sliding=false,attackPolarity=1}={}){
 validateAttackPolarity(attackPolarity);
 if(!isOpposingDuelPair(attackingSide,attacker,defender)||
    ![attacker.x,attacker.y,defender.x,defender.y,b?.x,b?.y,b?.z,v?.x,v?.y,v?.z].every(Number.isFinite))return null;
 const dir=attackDirection(attackingSide,attackPolarity);
 const gap=Math.hypot(defender.x-b.x,defender.y-b.y),carrierGap=Math.hypot(attacker.x-b.x,attacker.y-b.y);
 const speed=Math.hypot(v.x,v.y);
 if(gap>0.85||b.z<0.095||b.z>0.23||speed>8||observeDribbleShield(attacker,defender,b))return null;
 const incoming=dir*v.x>0.7&&(defender.x-b.x)*v.x+(defender.y-b.y)*v.y>=-0.10;
 const kind=carrierGap>1.15&&incoming?'interception':carrierGap<=1.15?'tackle':null;
 if(!kind)return null;
 const slidingStrike=sliding&&kind==='tackle';
 const release=planDefensiveBallRelease(attacker,defender,b,attackingSide,{sliding:slidingStrike,attackPolarity});
 if(!release)return null;
 const desiredSpeed=kind==='interception'?2.4:slidingStrike?SLIDING_TACKLE_TARGET_SPEED_MPS:STANDING_TACKLE_TARGET_SPEED_MPS;
 const desiredVelocity=Object.freeze({x:release.ux*desiredSpeed,y:release.uy*desiredSpeed});
 const touch=planNativeDefensiveGroundTouch({kind,attackingSide,attacker,defender,ballPosition:b,ballVelocity:v,desiredVelocity,maxImpulseNs:slidingStrike?SLIDING_TACKLE_MAX_IMPULSE_NS:1.25});
 return touch?Object.freeze({...touch,version:'me-628-duel-defensive-touch-v1',release,slidingStrike,tackleWon:false}):null;
}

// Observe the post-impulse Rapier trajectory, not a promised success.
// A useful deflection opens an attainable lane away from the opponent.
export function observeEffectiveDuelIntervention(actor,rival,b,v){
 if(!actor||!rival||![actor.x,actor.y,rival.x,rival.y,b?.x,b?.y,v?.x,v?.y].every(Number.isFinite))return false;
 const speed=Math.hypot(v.x,v.y),dt=0.22;
 if(speed<0.65||speed>9)return false;
 const x=b.x+dt*v.x,y=b.y+dt*v.y;
 if(Math.abs(x)>52.39||Math.abs(y)>33.89)return false;
 const a=Math.hypot(x-actor.x,y-actor.y),r=Math.hypot(x-rival.x,y-rival.y);
 return a<=2.35&&a<=r+0.15&&r-Math.hypot(b.x-rival.x,b.y-rival.y)>=0.10;
}

// A contact can nominate a recovery candidate; only an authenticated
// carry changes the carrier used for tactical decisions, never official possession.
// D-11: enter the carrier's lateral running lane, not his back.
// This is only a movement proposal. Actual torso contact is reported
// separately by the original Rapier solver, without a ball impulse.
export function planDuelShoulderApproach({attacker,defender,attackingSide,ballPosition:b,ballVelocity:v,attackPolarity=1}){
 validateAttackPolarity(attackPolarity);
 if(!isOpposingDuelPair(attackingSide,attacker,defender)||
    ![attacker.x,attacker.y,defender.x,defender.y,b?.x,b?.y,v?.x,v?.y].every(Number.isFinite))return null;
 if(Math.hypot(attacker.x-b.x,attacker.y-b.y)>1.35)return null;
 const dir=attackDirection(attackingSide,attackPolarity);
 const speed=Math.hypot(attacker.vx??0,attacker.vy??0);
 const ux=speed>0.55?attacker.vx/speed:dir,uy=speed>0.55?attacker.vy/speed:0;
 const rx=defender.x-attacker.x,ry=defender.y-attacker.y;
 const along=rx*ux+ry*uy,across=-rx*uy+ry*ux;
 const side=Math.abs(across)>0.10?Math.sign(across):b.y>0?-1:1;
 const gap=Math.hypot(rx,ry);
 // Do not abandon normal defending in order to manufacture an overlap.
 // Only maintain an already adjacent running lane; otherwise fall back
 // to the ordinary goal-side/loose-ball positioning.
 if(Math.abs(along)>0.80||Math.abs(across)<0.70||gap>1.50)return null;
 const defenderSpeed=Math.hypot(defender.vx??0,defender.vy??0);
 const parallel=defenderSpeed>0.25&&((defender.vx??0)*ux+(defender.vy??0)*uy)/defenderSpeed>=0.55;
 const sideOn=speed>=0.55&&parallel&&Math.abs(along)<=0.55&&Math.abs(across)>=0.78&&gap<=1.28;
 // Close on a shoulder-width lateral waypoint and then run alongside.
 // A finite predicted point follows the carrier instead of aiming through him.
 // Once side by side the defender leans in: the waypoint lies just inside
 // body contact, and the real bodies decide how much gives way. Nobody is
 // in the way of that lean, so it needs no route around the opponent.
 const offset=sideOn?0.92:1.05,lead=clamp(0.32+speed*0.18,0.32,0.85);
 const target=duelBound(attacker.x+ux*lead-uy*side*offset,
  attacker.y+uy*lead+ux*side*offset);
 const route=sideOn?{detour:false,target}:routeDuelAroundOpponent(defender,attacker,target);
 if(route.detour)return null;
 return Object.freeze({actorId:defender.id,opponentId:attacker.id,target:route.target,
  sideOn,parallel,forward:Object.freeze({x:ux,y:uy}),away:Object.freeze({x:uy*side,y:-ux*side}),
  detour:route.detour,alongM:along,acrossM:across,decisionOnly:true});
}
// A challenge is observed only from an actual native opposing torso
// solver pair and a playable-ball, side-on approach. No invented impact.
export const SHOULDER_DISPLACE_TICKS=12;
export const SHOULDER_BALANCE_TICKS=30;
export const SHOULDER_COLLECTION_TICKS=60;
// A brush barely unsettles a runner; a full shoulder costs him most of his
// pace. The measured sideways response of the real bodies sets the difference.
const SHOULDER_FULL_RESPONSE_MPS=0.35;
export function observeNativeShoulderChallenge({tick,plan,players,ball,torsoPairs,bodies=[]}){
 if(!plan||!Array.isArray(torsoPairs)||!torsoPairs.includes([plan.actorId,plan.opponentId].sort().join('|')))return null;
 const actor=players.find(p=>p.id===plan.actorId),rival=players.find(p=>p.id===plan.opponentId);
 if(!actor||!rival||!plan.sideOn||Math.hypot(rival.x-ball.x,rival.y-ball.y)>1.35||
    Math.hypot(actor.x-ball.x,actor.y-ball.y)>1.9)return null;
 const body=bodies.find(p=>p.id===rival.id);
 const {forward,away}=plan;
 const before=forward&&Number.isFinite(rival.vx)&&Number.isFinite(rival.vy)?
  rival.vx*forward.x+rival.vy*forward.y:0;
 const dvx=(body?.velocity?.x??rival.vx)-rival.vx,dvy=(body?.velocity?.y??rival.vy)-rival.vy;
 const lateralResponseMps=away&&Number.isFinite(dvx)&&Number.isFinite(dvy)?dvx*away.x+dvy*away.y:0;
 const forwardLossMps=forward&&Number.isFinite(dvx)&&Number.isFinite(dvy)?-(dvx*forward.x+dvy*forward.y):0;
 // Only measurable native lateral response qualifies for a short
 // balance reaction. A manifold by itself does not win a challenge.
 const successful=before>=0.45&&lateralResponseMps>=0.045;
 const balance=successful?Object.freeze({until:tick+SHOULDER_BALANCE_TICKS,
  forward,away,forwardSpeedMps:before,paceKept:0.80-0.40*Math.min(1,lateralResponseMps/SHOULDER_FULL_RESPONSE_MPS),
  lateralSpeedMps:clamp(0.80+2*lateralResponseMps,0.90,1.85)}):null;
 return Object.freeze({tick,actorId:actor.id,opponentId:rival.id,
  source:'native-rapier-solver-manifold',physicalContact:true,ballImpulseCreated:false,
  lateralResponseMps,forwardLossMps,successful,balance,
  officialPossession:false,challengeWon:false});
}
// A bounded response to a confirmed physical shoulder impact. A movement
// target and speed cap only; the original mover and body guard decide XY.
// Nobody stops dead after a shoulder: the player keeps running, is carried
// off his line, and loses pace step by step until he has his balance back.
export function planShoulderBalanceRecovery(player,state,tick){
 const impact=state?.lastShoulder,b=impact?.balance;
 if(!b||impact.opponentId!==player.id||tick<=impact.tick||tick>b.until)return null;
 const elapsed=tick-impact.tick,displacing=elapsed<=SHOULDER_DISPLACE_TICKS;
 const kept=1-(1-b.paceKept)*elapsed/SHOULDER_BALANCE_TICKS;
 const forward=b.forwardSpeedMps*kept;
 // The sideways push fades out while the feet come back under the body.
 const lateral=b.lateralSpeedMps*(displacing?1:1-(elapsed-SHOULDER_DISPLACE_TICKS)/(SHOULDER_BALANCE_TICKS-SHOULDER_DISPLACE_TICKS));
 const dt=0.22;
 return Object.freeze({target:duelBound(player.x+dt*(b.forward.x*forward+b.away.x*lateral),
  player.y+dt*(b.forward.y*forward+b.away.y*lateral)),
  maxSpeed:Math.max(0.01,Math.hypot(forward,lateral)),phase:displacing?'displace':'regain',movementOnly:true});
}
// A successful shoulder impact opens a real collection opportunity, not a
// possession grant. It ends on the first authenticated carry or deadline.
export function isShoulderCollecting(state,id,tick){
 const impact=state?.lastShoulder;
 return impact?.successful===true&&impact.actorId===id&&state.candidateId===id&&
  tick>impact.tick&&tick<=impact.tick+SHOULDER_COLLECTION_TICKS;
}
// D-12: read the live rolling trajectory, not an opponent contact.
// The predicted point is a movement decision; only an actual exclusive
// shoe START can authorize the interception touch.
// A loose dribble retains its original forward-direction constraint.
// An authenticated pass may travel in any direction. Both use the same
// bounded rolling trajectory and reachable approach geometry.
export function planDuelInterception(source){
 return planNativeRollingInterception(source,false);
}
export function planNativePassInterception({passer,recipient,defender,ballPosition,ballVelocity,attackPolarity=1}={}){
 if(!passer||!recipient||recipient.id===passer.id||recipient.team!==passer.team||
    ![recipient.x,recipient.y].every(Number.isFinite))return null;
 return planNativeRollingInterception({attackingSide:passer.team,attacker:passer,defender,ballPosition,ballVelocity,attackPolarity},true);
}
function planNativeRollingInterception({attackingSide,attacker,defender,ballPosition:b,ballVelocity:v,attackPolarity=1}={},witnessedPass){
 validateAttackPolarity(attackPolarity);
 if(!isOpposingDuelPair(attackingSide,attacker,defender)||
    ![attacker.x,attacker.y,defender.x,defender.y,b?.x,b?.y,v?.x,v?.y].every(Number.isFinite))return null;
 const speed=Math.hypot(v.x,v.y),dir=attackDirection(attackingSide,attackPolarity);
 if(speed<0.70||speed>14||(!witnessedPass&&v.x*dir<0.45)||Math.hypot(attacker.x-b.x,attacker.y-b.y)<=1.15)return null;
 const ux=v.x/speed,uy=v.y/speed;
 if((defender.x-b.x)*ux+(defender.y-b.y)*uy< -0.65)return null;
 let best=null;
 for(let i=1;i<=10;i++){
  const eta=i*0.08,travel=Math.max(0,speed*eta-0.45*eta*eta);
  const point=duelBound(b.x+ux*travel,b.y+uy*travel);
  const dx=point.x-defender.x,dy=point.y-defender.y,d=Math.hypot(dx,dy);
  const approach=Math.max(0,d>0.05?((defender.vx??0)*dx+(defender.vy??0)*dy)/d:0);
  const reachable=0.48+Math.min(6.5*eta,approach*eta+4.5*eta*eta);
  const target=duelBound(point.x-(d>0.05?dx/d:0)*0.24,point.y-(d>0.05?dy/d:0)*0.24);
  const rivalGap=Math.hypot(point.x-attacker.x,point.y-attacker.y);
  const candidate={actorId:defender.id,opponentId:attacker.id,target,point,etaS:eta,
   reachable:d<=reachable&&rivalGap>=d+0.20,decisionOnly:true};
  if(candidate.reachable)return Object.freeze(candidate);
  const score=Math.max(0,d-reachable)+eta*0.30;
  if(!best||score<best.score)best={candidate,score};
 }
 return best?Object.freeze(best.candidate):null;
}
// UME-05K: one bounded defensive ground correction for all native
// standing, sliding and interception attempts. The action policy supplies
// eligibility, target and ceiling. No contact or outcome is created here.
export function planNativeDefensiveGroundTouch({kind,attackingSide,attacker,defender,ballPosition:b,ballVelocity:v,desiredVelocity,maxImpulseNs}={}){
 if(!['tackle','interception'].includes(kind))return null;
 if(!isOpposingDuelPair(attackingSide,attacker,defender)||
    ![attacker.x,attacker.y,defender.x,defender.y,b?.x,b?.y,b?.z,v?.x,v?.y,desiredVelocity?.x,desiredVelocity?.y,maxImpulseNs].every(Number.isFinite)||
    maxImpulseNs<=0||maxImpulseNs>5.8||Math.hypot(defender.x-b.x,defender.y-b.y)>0.85||
    (kind==='interception'?Math.hypot(attacker.x-b.x,attacker.y-b.y)<1.15:Math.hypot(attacker.x-b.x,attacker.y-b.y)>1.15))return null;
 const dx=desiredVelocity.x-v.x,dy=desiredVelocity.y-v.y;
 const magnitudeNs=Math.min(maxImpulseNs,0.43*Math.hypot(dx,dy));
 if(magnitudeNs<0.025)return null;
 return Object.freeze({kind,actorId:defender.id,opponentId:attacker.id,
  dx,dy,magnitudeNs,desiredVelocity:Object.freeze({...desiredVelocity}),
  carrierGapM:Math.hypot(attacker.x-b.x,attacker.y-b.y),defenderGapM:Math.hypot(defender.x-b.x,defender.y-b.y),
  nativeExclusiveShoeRequired:true,physicalAttemptOnly:true,interceptionConfirmed:false,officialPossession:false});
}
// Existing callers keep their narrower interception contract.
export function planNativeInterceptionCushion(source={}){
 return planNativeDefensiveGroundTouch({...source,kind:'interception'});
}
// UME-05L: the same live pass-arrival decision in isolated and open play.
// A witnessed pass can travel sideways or backwards. The actual passer
// and intended receiver must both be separated from the ball. Keep the
// previously tested pass cushion and ceiling; final calibration is last.
export function chooseNativePassInterceptionTouch({passer,recipient,defender,ballPosition:b,ballVelocity:v,ballRadiusM=0.11,attackPolarity=1}={}){
 validateAttackPolarity(attackPolarity);
 if(!isOpposingDuelPair(passer?.team,passer,defender)||
    !recipient||recipient.id===passer.id||recipient.team!==passer.team||
    ![passer.x,passer.y,recipient.x,recipient.y,defender.x,defender.y,b?.x,b?.y,b?.z,v?.x,v?.y,ballRadiusM].every(Number.isFinite)||
    ballRadiusM<0.05||ballRadiusM>0.2||b.z<ballRadiusM-0.015||b.z>ballRadiusM+0.12||
    Math.hypot(passer.x-b.x,passer.y-b.y)<1.15||Math.hypot(recipient.x-b.x,recipient.y-b.y)<1.15)return null;
 const speed=Math.hypot(v.x,v.y);
 if(speed>14)return null;
 const ux=attackDirection(defender.team,attackPolarity),uy=(defender.y-b.y>=0?1:-1)*0.40;
 const norm=Math.hypot(ux,uy),desiredVelocity=Object.freeze({x:ux*1.3/norm,y:uy*1.3/norm});
 const touch=planNativeInterceptionCushion({attackingSide:passer.team,attacker:passer,defender,ballPosition:b,ballVelocity:v,desiredVelocity,maxImpulseNs:5.8});
 return touch?Object.freeze({...touch,version:'me-628-interception-pass-cushion-v1',incomingSpeedMps:speed}):null;
}
export function chooseDuelInterceptionTouch({attackingSide,attacker,defender,ballPosition:b,ballVelocity:v}){
 if(!isOpposingDuelPair(attackingSide,attacker,defender)||
    ![attacker.x,attacker.y,defender.x,defender.y,b?.x,b?.y,b?.z,v?.x,v?.y].every(Number.isFinite))return null;
 const speed=Math.hypot(v.x,v.y),dir=attackingSide==='home'?1:-1;
 const gap=Math.hypot(defender.x-b.x,defender.y-b.y),rivalGap=Math.hypot(attacker.x-b.x,attacker.y-b.y);
 if(gap>0.85||rivalGap<=1.15||b.z<0.095||b.z>0.23||speed<0.70||speed>8||v.x*dir<0.45||
    ((defender.x-b.x)*v.x+(defender.y-b.y)*v.y)/speed< -0.55)return null;
 const release=planDefensiveBallRelease(attacker,defender,b,attackingSide);
 if(!release)return null;
 const desiredVelocity=Object.freeze({x:release.ux*1.6,y:release.uy*1.6});
 const touch=planNativeInterceptionCushion({attackingSide,attacker,defender,ballPosition:b,ballVelocity:v,desiredVelocity,maxImpulseNs:2.2});
 return touch?Object.freeze({...touch,version:'me-628-interception-cushion-v1',release}):null;
}
// UME-04: prepare and rank defensive candidates from live opposing geometry.
// The caller supplies the existing slide plan and any genuine recovery lock.
// No LAB identity or player formation role determines the decision.
export function planNativeDefensiveIntervention({attacker,recipient=null,defender,ballPosition,ballVelocity,
 unavailable=false,recovering=false,looseRun=false,activeSlide=false,sliding=null,available=true,
 context='duel',allowShoulder=true,allowStanding=true,allowInterception=true,attackPolarity=1,allowedFundamentals=null}={}){
 const mask=createNativeFundamentalMask(allowedFundamentals),permits=kind=>nativeDefensiveInterventionAllowed(mask,kind);
 validateAttackPolarity(attackPolarity);
 if(!defender||defender.role==='goalkeeper')return null;
 const source={attackingSide:attacker?.team,attacker,defender,ballPosition,ballVelocity,attackPolarity};
 const eligible=available&&!unavailable&&!recovering;
 // A ball briefly out of control stays contestable by shoulder while the
 // rival is the one within playing distance (checked by the same planner).
 const shoulder=(eligible||looseRun&&!unavailable)&&context==='duel'&&allowShoulder&&permits('shoulder-challenge')?planDuelShoulderApproach(source):null;
 const standing=eligible&&context==='duel'&&allowStanding&&(permits('standing-tackle')||permits('interception'))?chooseDribbleDefensiveTouch(source):null;
 const interception=eligible&&context!=='shot'&&allowInterception&&permits('interception')?
  context==='pass'?planNativePassInterception({passer:attacker,recipient,defender,ballPosition,ballVelocity,attackPolarity}):planDuelInterception(source):null;
 const block=eligible&&context==='shot'&&permits('block')?planNativeShotBlock({player:defender,ball:ballPosition,velocity:ballVelocity,attackPolarity}):null;
 const decision=selectDefensiveIntervention({actorId:defender.id,context,unavailable,recovering,looseRun,activeSlide,allowedFundamentals:mask,
  shoulder,standing,sliding:eligible?sliding:null,interception:context==='pass'?(interception?.reachable?interception:null):interception,block,
  ballGapM:Math.hypot(defender.x-ballPosition.x,defender.y-ballPosition.y)});
 return Object.freeze({decision,shoulder,standing,interception,block});
}
// COL-05: the same standing/interception geometry for any outfield
// participant, independent of formation role. An interception of a
// loose pass needs a witnessed opposing release, not guessed ownership.
export function chooseCollectiveDefensiveTouch({player,players,ballPosition,ballVelocity,control,tick,slide=null,ballRadiusM=0.11,attackPolarity=1,allowedFundamentals=null}){
 const mask=createNativeFundamentalMask(allowedFundamentals);
 validateAttackPolarity(attackPolarity);
 if(!player||player.role==='goalkeeper'||!Array.isArray(players)||!control)return null;
 const owner=control.kind==='controlled'?players.find(p=>p.id===control.playerId):null;
 if(slide?.phase==='slide'&&slide.actorId===player.id){
  if(!nativeDefensiveInterventionAllowed(mask,'sliding-tackle'))return null;
  const rival=players.find(p=>p.id===slide.opponentId&&p.team!==player.team);
  return rival?selectPermittedDefensiveTouch(chooseDribbleDefensiveTouch({attackingSide:rival.team,attacker:rival,defender:player,ballPosition,ballVelocity,sliding:true,attackPolarity}),mask,{sliding:true}):null;
 }
 if(owner&&owner.team!==player.team&&Math.hypot(owner.x-ballPosition.x,owner.y-ballPosition.y)<=1.15){
  const plan=planNativeDefensiveIntervention({attacker:owner,defender:player,ballPosition,ballVelocity,allowShoulder:false,allowInterception:false,attackPolarity,allowedFundamentals:mask});
  return plan?.decision?.kind==='standing-tackle'||plan?.decision?.kind==='interception'?selectPermittedDefensiveTouch(plan.standing,mask):null;
 }
 const delivery=control.delivery;
 if(control.kind!=='loose'||delivery?.kind!=='pass'||delivery.team===player.team||
    !Number.isSafeInteger(delivery.tick)||tick-delivery.tick<1||tick-delivery.tick>180)return null;
 const passer=players.find(p=>p.id===delivery.playerId&&p.team===delivery.team);
 const recipient=players.find(p=>p.id===delivery.recipientId&&p.team===delivery.team);
 if(!passer||!recipient)return null;
 const touch=chooseNativePassInterceptionTouch({passer,recipient,defender:player,ballPosition,ballVelocity,ballRadiusM,attackPolarity});
 const decision=selectDefensiveIntervention({actorId:player.id,context:'pass',interception:touch,allowedFundamentals:mask});
 return decision.kind==='interception'?selectPermittedDefensiveTouch(touch,mask):null;
}
export const DUEL_TACKLE_PROFILES=Object.freeze(['mixed','standing','sliding','shoulder','interception']);
export const SLIDING_GET_UP_TACKLER_TICKS=30;
export const SLIDING_GET_UP_RIVAL_TICKS=36;
// One pair-scoped recovery rule, reused by duel and shared runtime.
export function applyNativeSlideRecovery(previous,impact){
 if(!impact||impact.intervention!=='sliding-tackle'||!Number.isSafeInteger(impact.tick)||!impact.actorId||!impact.opponentId||impact.actorId===impact.opponentId)return previous;
 return Object.freeze({...previous,[impact.actorId]:Math.max(previous[impact.actorId]??0,impact.tick+SLIDING_GET_UP_TACKLER_TICKS),[impact.opponentId]:Math.max(previous[impact.opponentId]??0,impact.tick+SLIDING_GET_UP_RIVAL_TICKS)});
}
export function isNativeRecoveryLocked(control,id,tick){
 return isDuelGettingUp(control,id,tick)||Boolean(control?.shoulderByPlayer?.[id]?.balance?.until>=tick);
}
export function isSlideCollecting(state,id,tick){
 const impact=state?.lastIntervention;
 return impact?.effective===true&&impact.intervention==='sliding-tackle'&&impact.actorId===id&&state.candidateId===id&&
  tick>impact.tick&&tick<=impact.tick+SLIDING_GET_UP_RIVAL_TICKS+60;
}
export function isDuelGettingUp(state,id,tick){
 return Number.isSafeInteger(state?.getUpUntil?.[id])&&tick<=state.getUpUntil[id];
}
export function createDribbleTransitionObserver(side,profile='mixed',sharedControlObserver=null){
 if(!['home','away'].includes(side)||!DUEL_TACKLE_PROFILES.includes(profile))throw new TypeError('Original duel side and tackle profile required');
 const first=side+'-10',second=opposite(side)+'-2',ids=[first,second];
 let carrierId=first,candidateId=null,candidateTick=null,sourceTick=null,lastIntervention=null,recoveries=0,regains=0,changes=0;
 let getUpUntil=Object.freeze({}),lastShoulder=null,shoulderContacts=0,priorShoulderPair=null;
 const mask=createNativeDuelFundamentalMask(profile);
 const source=sharedControlObserver===null?null:nativeControlObserverBindings.get(sharedControlObserver);
 if(sharedControlObserver!==null&&(!source||source.activeIds.length!==ids.length||
    source.outfieldIds.length!==ids.length||!ids.every(id=>source.activeIds.includes(id)&&source.outfieldIds.includes(id))||
    source.mask.length!==mask.length||!mask.every(kind=>source.mask.includes(kind))))
  throw new TypeError('Matching original native duel control observer required');
 const controlObserver=sharedControlObserver??createNativeBallControlObserver(ids,ids,mask);
 let latest=Object.freeze({tick:0,profile,phase:'attack',carrierId,candidateId,sourceTick,lastIntervention,getUpUntil,lastShoulder,shoulderContacts,recoveries,regains,changes,recovered:false,regained:false,ballControl:observeDuelBallControl(),officialPossession:false});
 function observe({tick,starts,active,bodyStarts,bodyActive,action,ball,players=[],shoulderPlan=null,torsoPairs=[],bodies=[],exclusiveShoeStart=true}){
  if(tick!==latest.tick+1)throw new TypeError('Same original physics tick required');
  const sharedNativeControl=sharedControlObserver===null?null:controlObserver.snapshot();
  if(sharedNativeControl!==null&&(sharedNativeControl.tick!==tick||sharedNativeControl.officialPossession!==false||
     (sharedNativeControl.kind==='controlled'&&!ids.includes(sharedNativeControl.playerId))))
   throw new TypeError('Same-tick original shared native duel control required');
  let recovered=false,regained=false;
  const touching=ids.filter(id=>active.includes(id)||bodyActive.includes(id));
  const started=ids.filter(id=>starts.includes(id)||bodyStarts.includes(id));
  const inField=Math.abs(ball.position.x)<52.39&&Math.abs(ball.position.y)<33.89;
  const real=exclusiveShoeStart===true&&bodyStarts.length===0&&bodyActive.length===0&&action?.tick===tick&&ids.includes(action.playerId)&&nativeObservedActionAllowed(mask,action)&&
    starts.length===1&&starts[0]===action.playerId&&active.length===1&&active[0]===action.playerId&&
    action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&touching.length===1;
  if(!inField||candidateId!==null&&tick-candidateTick>120){
   candidateId=null;candidateTick=null;
  }
  if(inField&&real&&nativePhysicalActionAllowed(mask,action)&&['tackle','interception'].includes(action.action)){
   const actor=players.find(p=>p.id===action.playerId),rival=players.find(p=>ids.includes(p.id)&&p.id!==action.playerId);
   const commonImpact=sharedNativeControl?.lastInterventions?.[action.playerId];
   if(sharedNativeControl===null||commonImpact?.tick===tick){
    const effective=sharedNativeControl===null?observeEffectiveDuelIntervention(actor,rival,ball.position,ball.velocity):commonImpact.effective;
    lastIntervention=Object.freeze({tick,actorId:action.playerId,intervention:action.defensiveTarget?.intervention??action.action,effective});
   }
   // Both the dedicated and mixed LABs use the same contested-slide recovery.
   // Trigger exclusively from the actual native strike, not slide intent.
   // This is a temporary movement/action lock, not an inferred foul or injury.
   if(sharedControlObserver===null&&(profile==='sliding'||profile==='mixed')&&lastIntervention?.intervention==='sliding-tackle'){
    const other=ids.find(id=>id!==action.playerId);
    getUpUntil=applyNativeSlideRecovery(getUpUntil,{...lastIntervention,opponentId:other});
   }
   if(action.playerId!==carrierId){candidateId=action.playerId;candidateTick=tick;}
  }
  // Historical duel recovery diagnostics are separate from control.
  if(inField&&real&&action.action==='carry'){
   if(action.playerId!==carrierId){
    carrierId=action.playerId;changes++;sourceTick=tick;
    recovered=carrierId===second;regained=carrierId===first;
    if(recovered)recoveries++;if(regained)regains++;
   }
   candidateId=null;candidateTick=null;
  }else if(inField&&touching.length===1&&started.includes(touching[0])){
   if(touching[0]!==carrierId){candidateId=touching[0];candidateTick=tick;}
   else if(!(lastIntervention?.effective&&lastIntervention.actorId===candidateId&&tick-lastIntervention.tick<=(lastIntervention.intervention==='sliding-tackle'?SLIDING_GET_UP_RIVAL_TICKS+60:24))&&
     !(lastShoulder?.successful&&lastShoulder.actorId===candidateId&&tick-lastShoulder.tick<=SHOULDER_COLLECTION_TICKS)){
    candidateId=null;candidateTick=null;
   }
  }
  const measuredShoulder=nativeDefensiveInterventionAllowed(mask,'shoulder-challenge')&&inField?observeNativeShoulderChallenge({tick,plan:shoulderPlan,players,ball:ball.position,torsoPairs,bodies}):null;
  const commonShoulder=sharedNativeControl?.shoulderByPlayer?.[shoulderPlan?.opponentId];
  const shoulder=sharedNativeControl===null?measuredShoulder:
   commonShoulder?.tick===tick&&commonShoulder.actorId===shoulderPlan?.actorId?commonShoulder:
   measuredShoulder?.successful===false?measuredShoulder:null;
  const shoulderPair=shoulder?[shoulder.actorId,shoulder.opponentId].sort().join('|'):null;
  const shoulderWindow=lastShoulder?.successful&&tick<=lastShoulder.tick+SHOULDER_COLLECTION_TICKS;
  if(shoulder&&shoulderPair!==priorShoulderPair){
   shoulderContacts++;
   if(!shoulderWindow)lastShoulder=shoulder;
  }else if(shoulder?.successful&&!lastShoulder?.successful&&shoulderPair===priorShoulderPair&&!shoulderWindow){lastShoulder=shoulder;}
  if(lastShoulder?.tick===tick&&lastShoulder.successful&&lastShoulder.actorId!==carrierId){
   candidateId=lastShoulder.actorId;candidateTick=tick;
  }
  if(lastShoulder?.successful&&candidateId===lastShoulder.actorId&&tick-lastShoulder.tick>SHOULDER_COLLECTION_TICKS){candidateId=null;candidateTick=null;}
  priorShoulderPair=shoulderPair;
  const phase=candidateId!==null?'recover':carrierId===first?'attack':'counter';
  const nativeControl=sharedControlObserver===null?controlObserver.observe({tick,players,ball,starts,active,bodyStarts,bodyActive,action,
   exclusiveShoeStart,physicalChallengeReleased:lastShoulder?.tick===tick&&lastShoulder.successful===true}):sharedNativeControl;
  if(sharedControlObserver!==null)getUpUntil=nativeControl.getUpUntil;
  const ballControl=Object.freeze({kind:nativeControl.kind,playerId:nativeControl.playerId,sourceTick:nativeControl.sourceTick,officialPossession:false});
  // Historical phase/carrier/counters remain diagnostic compatibility only.
  latest=Object.freeze({tick,profile,phase,carrierId,candidateId,sourceTick,lastIntervention,getUpUntil,lastShoulder,shoulderContacts,recoveries,regains,changes,recovered,regained,ballControl,officialPossession:false});
  return latest;
 }
 return Object.freeze({observe,snapshot:()=>latest,
  canonicalFutureStateSnapshot:()=>structuredClone({carrierId,candidateId,candidateTick,sourceTick,lastIntervention,recoveries,regains,
   changes,getUpUntil,lastShoulder,shoulderContacts,priorShoulderPair,latest,
   control:controlObserver.canonicalFutureStateSnapshot()})});
}
// Same contact decision for both actors. Loose ball may be collected.
export function chooseSharedDuelTouch({player,opponent,ballPosition:b,ballVelocity:v,transition,slide,defensiveDecision=null,variantIndex,tick,allowedFundamentals=null,pairedPhysicalSource=false,nativeCarryProposal=null}){
 if(nativeCarryProposal!==null&&(!pairedPhysicalSource||typeof nativeCarryProposal!=='function'))
  throw new TypeError('Shared Carry proposal requires original paired source');
 const mask=allowedFundamentals===null?createNativeDuelFundamentalMask(transition?.profile??'mixed'):createNativeFundamentalMask(allowedFundamentals);
 if(!isOpposingDuelPair(player?.team,player,opponent))throw new TypeError('Opposing physical actors required');
 if(slide?.phase==='recovery'||isNativeRecoveryLocked(transition,player.id,tick)||planShoulderBalanceRecovery(player,transition,tick))return null;
 const opponentGap=Math.hypot(opponent.x-b.x,opponent.y-b.y);
 const shielded=observeDribbleShield(opponent,player,b);
 const live=(pairedPhysicalSource||transition?.profile==='mixed')&&transition?.ballControl;
 const current=(live?live.playerId:transition?.carrierId)===player.id;
 const collecting=transition?.candidateId===player.id;
 const collectingRelease=collecting&&transition?.lastIntervention?.actorId===player.id&&transition.lastIntervention.effective&&tick-transition.lastIntervention.tick<=90;
 const shoulderCollection=isShoulderCollecting(transition,player.id,tick);
 const slideCollection=isSlideCollecting(transition,player.id,tick);
 const canCarry=!shielded&&Math.hypot(v.x,v.y)<=(collectingRelease||shoulderCollection||slideCollection?7.5:5);
 const defensive=(sliding=false)=>selectPermittedDefensiveTouch(chooseDribbleDefensiveTouch({attackingSide:opponent.team,attacker:opponent,defender:player,ballPosition:b,ballVelocity:v,sliding}),mask,{sliding});
 const carry=()=>nativeCarryProposal!==null?nativeCarryProposal():pairedPhysicalSource?planNativeCarryTouch({attackingSide:player.team,attacker:player,defender:opponent,ballPosition:b,ballVelocity:v}):chooseDirectedDribbleTouch({attackingSide:player.team,attacker:player,defender:opponent,
  ballPosition:b,ballVelocity:v,variantIndex,tick});
 // D-16: the current control witness determines which contact actions
 // are eligible. A blocked carry never falls through to a defensive kick.
 if(live&&current)return canCarry&&slide?.phase!=='slide'?{defensive:null,carry:carry()}:null;
 if(slide?.phase==='slide'){const touch=defensive(true);return touch?{defensive:touch,carry:null}:null;}
 if(live){
  // Recheck separation at the actual contact, because movement happened
  // after the prior control snapshot. No ownership transfer is inferred.
  if(live.kind==='loose'||opponentGap>1.15){
   const touch=defensive();
   if(touch?.kind==='interception'&&!collectingRelease&&!shoulderCollection&&!slideCollection)return {defensive:touch,carry:null};
   return canCarry?{defensive:null,carry:carry()}:null;
  }
  // An opponent controls a reachable ball: choose a feasible defensive
  // action, never offensive carry through a stale recovery candidate.
  const touch=defensive();
  const shoulder=defensiveDecision?.kind==='shoulder-challenge'?planDuelShoulderApproach({attackingSide:opponent.team,attacker:opponent,defender:player,ballPosition:b,ballVelocity:v}):null;
  const chosen=selectDefensiveIntervention({actorId:player.id,shoulder,standing:touch,ballGapM:Math.hypot(player.x-b.x,player.y-b.y),allowedFundamentals:mask});
  return touch&&['standing-tackle','interception'].includes(chosen.kind)?{defensive:touch,carry:null}:null;
 }
 // Legacy isolated fixture behavior remains unchanged.
 if(transition?.profile==='interception'&&!current){
  const previous=transition.lastIntervention;
  if(!(collecting&&previous?.actorId===player.id&&previous.intervention==='interception'&&tick-previous.tick<=90)){
   const touch=selectPermittedDefensiveTouch(chooseDuelInterceptionTouch({attackingSide:opponent.team,attacker:opponent,defender:player,ballPosition:b,ballVelocity:v}),mask);
   if(touch)return {defensive:touch,carry:null};
  }
 }
 if(transition?.profile==='mixed'&&collecting&&!current&&!collectingRelease&&!slideCollection&&opponentGap<=1.15){
  const touch=defensive();if(touch)return {defensive:touch,carry:null};
 }
 if((current||collecting)&&canCarry)return {defensive:null,carry:carry()};
 const touch=['sliding','shoulder','interception'].includes(transition?.profile)?null:defensive();
 if(touch)return {defensive:touch,carry:null};
 if(opponentGap>1.15&&canCarry)return {defensive:null,carry:carry()};
 return null;
}
export function chooseDribbleRecoveryTouch({attackingSide,attacker,defender,ballPosition:b,ballVelocity:v}={}){
 if(!isOpposingDuelPair(attackingSide,attacker,defender)||
    ![attacker.x,attacker.y,defender.x,defender.y,b?.x,b?.y,b?.z,v?.x,v?.y,v?.z].every(Number.isFinite))return null;
 if(Math.hypot(defender.x-b.x,defender.y-b.y)>0.85||b.z<0.095||b.z>0.23||Math.hypot(v.x,v.y)>5||
    observeDribbleShield(attacker,defender,b))return null;
 const dir=attackingSide==='home'?-1:1;
 const dx=dir*2.2-v.x,dy=clamp((b.y-attacker.y)*0.6,-0.7,0.7)-v.y;
 const magnitudeNs=Math.min(0.30,0.43*Math.hypot(dx,dy));
 if(magnitudeNs<0.025)return null;
 return Object.freeze({version:'me-628-duel-recovery-touch-v1',kind:'carry',dx,dy,magnitudeNs,
  actorId:defender.id,opponentId:attacker.id,physicalAttemptOnly:true,officialPossession:false});
}
export function planDribbleTransitionTarget(player,opponent,b,v,originalAttackingSide,phase){
 const defenderSide=originalAttackingSide==='home'?'away':'home';
 if(!['recover','counter'].includes(phase))return null;
 if(player.id===defenderSide+'-2')
  return directedDribbleApproachTarget(player,b,v,defenderSide,opponent);
 const dir=originalAttackingSide==='home'?1:-1;
 const lead=clamp(Math.hypot(player.x-b.x,player.y-b.y)/12,0,0.30);
 const offset=phase==='counter'?0.75:0.22;
 return Object.freeze({x:clamp(b.x+v.x*lead-dir*offset,-51.99,51.99),
  y:clamp(b.y+v.y*lead,-33.49,33.49)});
}

// D-07: finite movement-only release from an observed stationary duel.
// The challenger gives space while the closer/last-touch-side actor
// approaches the rolling ball from an offset. No displacement or kick.
export function planDribbleContactRelease({attackingSide,attacker,defender,ball,phase='attack',variantIndex=0}={}){
 if(!['home','away'].includes(attackingSide)||!attacker||!defender||
    ![attacker.x,attacker.y,defender.x,defender.y,ball?.x,ball?.y].every(Number.isFinite))
  throw new TypeError('Original duel geometry required');
 const dir=attackingSide==='home'?1:-1;
 const ag=Math.hypot(attacker.x-ball.x,attacker.y-ball.y),dg=Math.hypot(defender.x-ball.x,defender.y-ball.y);
 const defenderFirst=phase==='counter'||(phase==='recover'&&dg<=ag+0.2)||dg+0.4<ag;
 const primary=defenderFirst?defender:attacker,other=defenderFirst?attacker:defender;
 const forward=defenderFirst?-dir:dir;
 const dx=other.x-primary.x,dy=other.y-primary.y,gap=Math.max(0.01,Math.hypot(dx,dy));
 // Choose an outward route based on actual relative position, stable
 // for the entire release. At a touchline favour the inside.
 const side=Math.abs(ball.y)>30?-Math.sign(ball.y):Math.abs(dy)>0.12?-Math.sign(dy):variantIndex%2===0?1:-1;
 const bound=(x,y)=>Object.freeze({x:clamp(x,-51.99,51.99),y:clamp(y,-33.49,33.49)});
 // First both back out along their actual separation axis. The player
 // pursuing the ball then gets a distinct re-approach; the challenger
 // waits outside the immediate contact corridor for this brief manoeuvre.
 const primaryTarget=bound(primary.x-0.65*dx/gap,primary.y-0.65*dy/gap+side*0.35);
 const otherTarget=bound(other.x+1.35*dx/gap,other.y+1.35*dy/gap-side*0.55);
 return Object.freeze({primaryId:primary.id,otherId:other.id,forward,side,
  targets:Object.freeze({[primary.id]:primaryTarget,[other.id]:otherTarget}),movementOnly:true});
}

// Re-approach the current ball after the release, never an obsolete fixed
// point beside it. Keep the foot within reach from the actual free side.
export function dribbleReleaseApproach(player,ball,release){
 const dx=ball.x-player.x,dy=ball.y-player.y,gap=Math.hypot(dx,dy);
 const ux=gap>0.05?dx/gap:release.forward,uy=gap>0.05?dy/gap:0;
 return Object.freeze({x:clamp(ball.x-0.20*ux,-51.99,51.99),
  y:clamp(ball.y-0.20*uy,-33.49,33.49)});
}

// SE-04B.3: destination-only priority for observed duel interventions.
// The old directed and collective callers differ in balance precedence;
// preserve that explicit ordering, without depending on fixture identity.
export function resolveNativeDuelPriorityIntent({gettingUp=false,balance=null,balanceFirst=false,collect=null,release=null,slide=null,shoulder=null}={}){
 const hold=()=>Object.freeze({kind:'hold-current'});
 const destination=target=>Object.freeze({kind:'destination',target});
 if(balanceFirst&&balance)return destination(balance.target);
 if(gettingUp)return hold();
 if(balance)return destination(balance.target);
 if(collect)return destination(collect());
 if(release)return destination(release());
 if(slide?.phase==='slide')return destination(slide.plan.target);
 if(slide?.phase==='recovery'&&!slide.canPursueDuringRecovery)return hold();
 if(shoulder)return destination(shoulder.target);
 return null;
}
// Lower-priority pursuit uses the original live recovery, shielding and
// defending geometry. Preserve selected target identity for witnesses.
export function resolveNativeDuelChaseIntent(player,{actors,shoulder,interception,alignment,looseApproaches,ball,velocity}={}){
 if(!actors)return null;
 const destination=target=>Object.freeze({kind:'destination',target});
 if(shoulder?.actorId===player.id)return destination(shoulder.target);
 if(interception?.actorId===player.id)return destination(interception.target);
 if(alignment)return destination(alignment[player.id].target);
 if(looseApproaches)return destination(looseApproaches[player.id].target);
 const {attacker,defender,attackingSide}=actors;
 return destination(player.id===attacker.id?
  (actors.candidateId===player.id?planDuelRecoveryApproach(player,ball,velocity):
   directedDribbleApproachTarget(player,ball,velocity,attackingSide,defender)):
  planDribbleDefender({attackingSide,attacker,defender,ballPosition:ball,ballVelocity:velocity}).target);
}


// A directed request names a physical pair; control is exclusively the
// native observer's actual witness. A recovery candidate may prioritize a
// loose-ball movement request but is never published as the owner.
export function resolveNativeDuelActors(players,pairIds,control,transition,ball){
 if(!Array.isArray(pairIds)||pairIds.length!==2||new Set(pairIds).size!==2||
    !control||!['controlled','loose'].includes(control.kind)||control.officialPossession!==false||
    ![ball?.x,ball?.y].every(Number.isFinite))
  throw new TypeError('Actual native duel participants and control required');
 const pair=pairIds.map(id=>players.find(p=>p.id===id));
 if(pair.some(p=>!p||![p.x,p.y].every(Number.isFinite))||pair[0].team===pair[1].team||
    control.kind==='controlled'&&!pairIds.includes(control.playerId))
  throw new TypeError('Opposing native duel participants required');
 const carrierId=control.kind==='controlled'?control.playerId:null;
 const candidateId=pairIds.includes(transition?.candidateId)&&transition.candidateId!==carrierId?transition.candidateId:null;
 const nearest=[...pair].sort((a,b)=>Math.hypot(a.x-ball.x,a.y-ball.y)-Math.hypot(b.x-ball.x,b.y-ball.y)||a.id.localeCompare(b.id))[0];
 const attacker=pair.find(p=>p.id===(carrierId??candidateId??nearest.id));
 const defender=pair.find(p=>p.id!==attacker.id);
 return {attacker,defender,attackingSide:attacker.team,carrierId,candidateId};
}
