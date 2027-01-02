import {createNativeFundamentalMask,nativeKeeperDistributionAllowed} from './native-fundamental-mask.mjs';
import {hasExclusiveNativeShoeStart} from './rapier-foot-contact-bridge.mjs';
import {exclusiveNativeAerialStart} from './small-sided-native-body-guard.mjs';
// #628 ACTIONS-B05: original 60Hz Rapier ball crossing and minimal referee
// restarts. DEV read-only source auditor; never fabricates an action, possession,
// a touch, or a result in the world competitions database.
import {BALL_RADIUS,FIXED_DT} from './core.mjs';
import {PLAYER_PITCH,INITIAL_PLAYERS} from './player-movement.mjs';
import {FOOT_SOLVER_EVIDENCE_VERSION} from './player-foot-contact-solver.mjs';
import {isOffsideOffence,judgeOffside,offsideExemptRestart} from './offside.mjs';
import {validateAttackPolarity,teamAttackingEnd,oppositeTeam} from './match-directions.mjs';
import {UNDECIDED_TOUCH_SOURCE,advanceBackPass,advanceKeeperHands,advanceRestartPhase,beginRestartPhase,directGoalCounts,indirectFreeKick,isSecondTouch,undecidedTouchTeam} from './rules-of-play.mjs';
// Both referee callers consume the same native keeper evidence; no
// keeper identity is inferred when more than one new glove contact exists.
export function nativeRefereeKeeperEvidence(states){
 if(!Array.isArray(states))throw new TypeError('Native keeper states required');
 const contacts=states.filter(k=>k?.contact===true||k?.contactStarted===true||k?.catchState?.active===true||k?.distribution!=null||k?.boundedRelease!=null);
 return Object.freeze({keeperDive:contacts.length===1?contacts[0]:null,keeperContactConflict:contacts.length>1});
}
// Undefined preserves prior evidence; null clears ambiguous attribution.
export function resolveNativeRefereeTouch({tick,foot,aerialEvidence=[],aerialConflict=false,bodyStarts=[],bodyActive=[],keeperDive=null,keeperContactConflict=false,keeperRelease=null}={}){
 const aerial=(aerialEvidence??[]).filter(s=>s.contact);
 const glove=keeperDive?.contact===true||keeperDive?.contactStarted===true||keeperDive?.catchState?.active===true||keeperDive?.distribution!=null||keeperDive?.boundedRelease!=null;
 const sources=Number(foot.active.length>0||foot.started.length>0)+Number(aerial.length>0)+Number(bodyActive.length>0)+Number(glove);
 if(keeperContactConflict||bodyActive.length>1||foot.active.length>1||foot.started.length>1)return null;
 // Attribution is not action authorization. A verified new contact can
 // identify one player across surfaces without claiming an exclusive kick,
 // header, control or keeper distribution. The callers' aerialConflict
 // also describes lower-leg/keeper overlap, not necessarily another actor.
 if(sources>1||aerial.length>1){
  if(keeperRelease||aerialConflict&&!(bodyActive.length||glove))return null;
  if(foot.started.some(id=>!foot.active.includes(id))||bodyStarts.length>1||
     bodyStarts.some(id=>!bodyActive.includes(id)))return null;
  const ids=new Set([...foot.active,...foot.started,...bodyActive,...bodyStarts,
   ...aerial.map(s=>s.actorId),...(glove?[keeperDive.keeperId]:[])]);
  if(ids.size!==1)return null;
  const [playerId]=ids,team=playerId?.split('-')[0];
  if(!knownIds.has(playerId)||!['home','away'].includes(team))return null;
  if(aerial.some(s=>s.tick!==tick||s.team!==team||s.actualNativeSolverContact!==true||
     s.sameOriginalRapierWorld!==true||typeof s.contactStarted!=='boolean'||
     !['me-628-native-aerial-head-v1','me-628-native-aerial-control-v1'].includes(s.version)||
     s.version==='me-628-native-aerial-control-v1'&&!['chest','foot'].includes(s.surface)))return null;
  if(glove&&(keeperDive.tick!==tick||keeperDive.version!=='me-628-native-keeper-dive-v1'||
     keeperDive.source!=='native-rapier-solver-manifold'||playerId!==team+'-1'||
     keeperDive.distribution!=null||keeperDive.boundedRelease!=null||
     keeperDive.contactStarted===true&&keeperDive.contact!==true))return null;
  if(foot.started.length&&!hasExclusiveNativeShoeStart(foot,playerId))return null;
  const surfaces=[],starts=[];
  function add(surface,started){surfaces.push(surface);if(started)starts.push(surface);}
  if(foot.active.length)add('shoe',foot.started.length===1);
  if(bodyActive.length)add('lower-leg',bodyStarts.length===1);
  for(const s of aerial)add(s.version==='me-628-native-aerial-head-v1'?'head':'aerial-'+s.surface,s.contactStarted);
  if(glove)add('glove',keeperDive.contactStarted===true);
  if(new Set(surfaces).size!==surfaces.length)return null;
  if(!starts.length)return undefined;
  return Object.freeze({tick,playerId,team,nativeSameActorMultiSurfaceContact:true,
   nativeContactSurfaces:Object.freeze(surfaces.sort()),nativeContactStarts:Object.freeze(starts.sort())});
 }
 if(aerial.length){
  const hit=exclusiveNativeAerialStart(aerialEvidence,foot.started,foot.active,aerialConflict);
  if(hit)return Object.freeze({tick,playerId:hit.actorId,team:hit.team,...(hit.version==='me-628-native-aerial-head-v1'?{nativeHeadContact:true}:{nativeAerialControlContact:true,surface:hit.surface})});
  return aerialConflict||aerial.some(s=>s.contactStarted)?null:undefined;
 }
 if(keeperRelease)return Object.freeze({tick,playerId:keeperRelease.keeperId,team:keeperRelease.team,nativeKeeperDistribution:true});
 if(glove)return keeperDive.contactStarted===true?Object.freeze({tick,playerId:keeperDive.keeperId,team:keeperDive.keeperId.split('-')[0],nativeGloveContact:true}):undefined;
 if(bodyActive.length)return bodyStarts.length===1&&bodyStarts[0]===bodyActive[0]?Object.freeze({tick,playerId:bodyStarts[0],team:bodyStarts[0].split('-')[0],nativeLowerLegContact:true}):bodyStarts.length?null:undefined;
 if(foot.started.length)return hasExclusiveNativeShoeStart(foot,foot.started[0])?Object.freeze({tick,playerId:foot.started[0],team:foot.started[0].split('-')[0],nativeExclusiveShoeStart:true}):null;
 return undefined;
}
// Several players on the ball leave no single verified toucher, but the team
// can still be certain: either only one team is on the ball (also once the
// others have left it), or only one team began a new contact while the others
// were already on it. Opposing contacts that begin and end together stay
// undecidable. Undefined preserves prior evidence; null clears it.
export function resolveNativeSharedContactTeam({tick,foot,aerialEvidence=[],bodyStarts=[],bodyActive=[],keeperDive=null,keeperContactConflict=false}={}){
 if(keeperContactConflict)return null;
 const aerial=(aerialEvidence??[]).filter(s=>s.contact);
 const glove=keeperDive?.contact===true||keeperDive?.contactStarted===true||keeperDive?.catchState?.active===true;
 const release=keeperDive?.distribution!=null||keeperDive?.boundedRelease!=null;
 const touching=new Set([...foot.active,...foot.started,...bodyActive,...bodyStarts,...aerial.map(s=>s.actorId),
  ...(glove||release?[keeperDive.keeperId]:[])]);
 const started=new Set([...foot.started,...bodyStarts,...aerial.filter(s=>s.contactStarted).map(s=>s.actorId),
  ...(keeperDive?.contactStarted===true?[keeperDive.keeperId]:[])]);
 if([...touching].some(id=>!knownIds.has(id)))return null;
 if(!touching.size)return undefined;
 if(release&&touching.size===1)return null;
 const receipt=(team,basis)=>Object.freeze({tick,team,basis,
  touchingIds:Object.freeze([...touching].sort()),startedIds:Object.freeze([...started].sort())});
 const teams=new Set([...touching].map(teamOf));
 if(teams.size===1)return receipt([...teams][0],'one-team-on-ball');
 if(release)return null;
 if(!started.size)return undefined;
 const starters=new Set([...started].map(teamOf));
 return starters.size===1?receipt([...starters][0],'single-team-new-contact'):null;
}
// Re-derives the team from the receipt itself; null for any other shape.
export function verifiedSharedContactTeam(receipt,eventTick){
 const {tick,team,basis,touchingIds,startedIds}=receipt??{};
 if(!Number.isSafeInteger(tick)||tick>eventTick||!Array.isArray(touchingIds)||!Array.isArray(startedIds)||
    new Set(touchingIds).size<(basis==='single-team-new-contact'?2:1)||touchingIds.some(id=>!knownIds.has(id))||startedIds.some(id=>!touchingIds.includes(id)))return null;
 const only=ids=>{const teams=new Set(ids.map(teamOf));return teams.size===1?[...teams][0]:null;};
 const expected=basis==='one-team-on-ball'?only(touchingIds):basis==='single-team-new-contact'?only(startedIds):null;
 return expected!==null&&expected===team?team:null;
}
export const B05_REFEREE_VERSION='actions-b05-native-boundary-referee-v1';
export const B05_GOAL_WIDTH_M=7.32;
export const B05_GOAL_HEIGHT_M=2.44;
const freeze=Object.freeze,finite=Number.isFinite;
const knownIds=new Set(INITIAL_PLAYERS.map(p=>p.id));
const teamOf=id=>id.split('-')[0];
const keeperIdOf=team=>INITIAL_PLAYERS.find(p=>p.team===team&&p.role==='goalkeeper').id;
const halfX=PLAYER_PITCH.lengthM/2,halfY=PLAYER_PITCH.widthM/2;
const inside=(n,min,max)=>Math.max(min,Math.min(max,n));
export function resolveB05BoundaryRestart({edge,side,intersection,lastTouchTeam,attackPolarity=1}){
 validateAttackPolarity(attackPolarity);
 if(!['goal','goal-line','touchline'].includes(edge)||![1,-1].includes(side)||
    !['x','y','z'].every(k=>finite(intersection?.[k]))||
    ![null,'home','away'].includes(lastTouchTeam))throw new TypeError('Original boundary geometry and last-touch identity required');
 const scoringTeam=edge==='goal'?teamAttackingEnd(side,attackPolarity):null;
 if(edge==='goal'){
  const team=oppositeTeam(scoringTeam);
  return freeze({type:'kickoff',team,spot:freeze({x:0,y:0,z:BALL_RADIUS}),
   ready:true,source:'verified-real-goal-line-crossing',
   sameBallRapierRestart:true});
 }
 if(edge==='touchline'){
  const team=lastTouchTeam===null?null:
   lastTouchTeam==='home'?'away':'home';
  return freeze({type:team?'throw-in':'unresolved-throw-in',
   team,spot:freeze({x:inside(intersection.x,-halfX+BALL_RADIUS,halfX-BALL_RADIUS),
    y:side*(halfY-BALL_RADIUS),z:BALL_RADIUS}),
   ready:team!==null,source:team?'native-sole-shoe-last-touch':'no-verified-last-touch',
   sameBallRapierRestart:team!==null});
 }
 const attacking=teamAttackingEnd(side,attackPolarity);
 const defending=oppositeTeam(attacking);
 if(lastTouchTeam===null)
  return freeze({type:'unresolved-goal-line',team:null,spot:null,
   ready:false,candidates:freeze(['corner','goal-kick']),
   source:'no-verified-last-touch',sameBallRapierRestart:false});
 if(lastTouchTeam===defending){
  return freeze({type:'corner',team:attacking,
   spot:freeze({x:side*(halfX-0.46),
    y:(intersection.y>=0?1:-1)*(halfY-0.55),z:BALL_RADIUS}),
   ready:true,source:'native-sole-shoe-last-touch',
   sameBallRapierRestart:true});
 }
 return freeze({type:'goal-kick',team:defending,
  spot:freeze({x:side*(halfX-5.5),y:(intersection.y>=0?1:-1)*5.5,z:BALL_RADIUS}),
  ready:true,source:'native-sole-shoe-last-touch',
  sameBallRapierRestart:true});
}
export function detectFirstFullyOutBallB05(previous,current){
 if(!previous||!current||
  !['x','y','z'].every(k=>finite(previous[k])&&finite(current[k])))
  throw new TypeError('B05 needs original consecutive finite Rapier ball centres');
 const candidates=[];
 for(const [axis,limit] of [['x',halfX+BALL_RADIUS],['y',halfY+BALL_RADIUS]]){
  for(const sign of [-1,1]){
   const before=sign*previous[axis],after=sign*current[axis];
   if(before<=limit&&after>limit&&after>before){
    const t=(limit-before)/(after-before);
    if(t>=0&&t<1){
     candidates.push({axis,sign,t,point:freeze({
      x:previous.x+(current.x-previous.x)*t,
      y:previous.y+(current.y-previous.y)*t,
      z:previous.z+(current.z-previous.z)*t
     })});
    }
   }
  }
 }
 candidates.sort((a,b)=>a.t-b.t||a.axis.localeCompare(b.axis));
 const first=candidates[0];
 if(!first)return null;
 const goal=first.axis==='x'&&
  Math.abs(first.point.y)<=B05_GOAL_WIDTH_M/2-BALL_RADIUS+1e-8&&
  first.point.z>=BALL_RADIUS-0.02&&
  first.point.z<=B05_GOAL_HEIGHT_M-BALL_RADIUS+1e-8;
 return freeze({axis:first.axis,side:first.sign,
  segmentFraction:first.t,intersection:first.point,
  edge:goal?'goal':first.axis==='x'?'goal-line':'touchline',
  goal,fullBallCrossed:true,source:'real-consecutive-rapier-centres'});
}
const NOBODY=Object.freeze([]);
export function createBasicMatchRefereeB05({attackPolarity=1,allowedFundamentals=null,diagnosticPeriodAuthority=null,sharedContactEvidence=false,offsideRule=false}={}){
 if(typeof sharedContactEvidence!=='boolean')throw new TypeError('B05 shared contact evidence must be explicit');
 if(typeof offsideRule!=='boolean'||offsideRule&&!sharedContactEvidence)throw new TypeError('B05 offside requires the rules of play');
 if(diagnosticPeriodAuthority!==null&&typeof diagnosticPeriodAuthority!=='function')throw new TypeError('B05 A3 diagnostic authority requires private view');
 validateAttackPolarity(attackPolarity);
 const mask=createNativeFundamentalMask(allowedFundamentals);
 let priorKeeperHold=null;
 let openingPlaced=false,periodSwitched=false,tick=-1,last=null,previous=null,lastTouch=null,sharedContact=null,restartPhase=null,backPass=null,keeperHands=null,offside=null,scene=null,
  event=null,restarted=false,cancelledEventTick=null,score={home:0,away:0};
 function snapshot(){
  return freeze({version:B05_REFEREE_VERSION,tick,
   lastVerifiedTouch:lastTouch,lastEvent:event,
   restartApplied:restarted,provisionalGoals:freeze({...score}),
   ...(cancelledEventTick!==null?{periodEndCancelledEventTick:cancelledEventTick}:{}),
   ...(attackPolarity!==1?{attackPolarity}:{}),
   original22Source:true,readOnlyObservation:true,
   matchAuthority:false,officialMatchResult:null,
   officialPossession:false});
 }
 function observe({physics,playerFrame,foot,solver,action=null,keeperDive=null,keeperContactConflict=false,aerialEvidence=null,aerialConflict=false,bodyEvidence=null}={}){
  const next=physics?.tick,ball=physics?.ball;
  if(!Number.isSafeInteger(next)||next!==tick+1||next<0||
    playerFrame?.tick!==next||foot?.tick!==next||
    !Array.isArray(playerFrame?.players)||playerFrame.players.length!==22||
    !INITIAL_PLAYERS.every((p,i)=>{
      const q=playerFrame.players[i];
      return q?.id===p.id&&q.team===p.team&&q.role===p.role&&
       [q.x,q.y,q.vx,q.vy].every(finite);
    })||
    !['x','y','z'].every(k=>
      finite(ball?.position?.[k])&&finite(ball?.velocity?.[k]))||
    !Array.isArray(foot.started)||!Array.isArray(foot.active)||
    new Set(foot.started).size!==foot.started.length||
    foot.started.some(id=>!knownIds.has(id))||
    foot.active.some(id=>!knownIds.has(id)))
   throw new TypeError('B05 requires consecutive original 22-player Rapier ball and shoe samples');
  if(next===0){
   if(solver!==null||action!==null||foot.started.length||
      foot.active.length||Math.abs(ball.position.x)>halfX||
      Math.abs(ball.position.y)>halfY)
    throw new TypeError('B05 cannot start outside field or from synthetic foot events');
  }else if(solver?.version!==FOOT_SOLVER_EVIDENCE_VERSION||
    solver.tick!==next||!Array.isArray(solver.pairs)||
    foot.started.some(id=>!solver.pairs.some(pair=>
      pair.id===id&&pair.beganThisTick&&pair.collisionActive&&
      pair.manifolds.some(m=>m.geometricContacts>0))))
   throw new TypeError('B05 native Rapier solver and collision queue must agree');
  if(aerialEvidence!==null&&(!Array.isArray(aerialEvidence)||typeof aerialConflict!=='boolean'||
     aerialEvidence.some(s=>!['me-628-native-aerial-head-v1','me-628-native-aerial-control-v1'].includes(s.version)||s.tick!==next||
      s.sameOriginalRapierWorld!==true||s.actualNativeSolverContact!==s.contact||
      s.contactStarted&&!s.contact||!playerFrame.players.some(p=>p.id===s.actorId&&p.team===s.team&&p.role!=='goalkeeper'))))
   throw new TypeError('B05 head touch requires current original native evidence');
  if(bodyEvidence!==null&&(bodyEvidence.tick!==next||bodyEvidence.oneOriginalRapierWorld!==true||bodyEvidence.evidenceSource!=='native-rapier-solver-manifold'||
     !Array.isArray(bodyEvidence.lowerLegBallStarts)||!Array.isArray(bodyEvidence.lowerLegBallContacts)||
     bodyEvidence.lowerLegBallStarts.some(id=>!bodyEvidence.lowerLegBallContacts.includes(id))||
     bodyEvidence.lowerLegBallContacts.some(id=>!knownIds.has(id))))
   throw new TypeError('B05 lower-leg touch requires current original native evidence');
  const bodyStarts=bodyEvidence?.lowerLegBallStarts??[],bodyActive=bodyEvidence?.lowerLegBallContacts??[];
  const headStart=exclusiveNativeAerialStart(aerialEvidence,foot.started,foot.active,aerialConflict);
  const headerAction=action?.nativeExclusiveHeadStart===true&&headStart?.version==='me-628-native-aerial-head-v1'&&action.actualNativeSolverContact===true&&headStart?.actorId===action.playerId;
  const aerialControlAction=action?.nativeExclusiveAerialControlStart===true&&headStart?.version==='me-628-native-aerial-control-v1'&&action.surface===headStart.surface&&action.actualNativeSolverContact===true&&headStart.actorId===action.playerId;
  const aerialAction=action?.nativeExclusiveHeadStart===true||action?.nativeExclusiveAerialControlStart===true;
  if(action!==null&&(
    action.tick!==next||action.appliedByRapier!==true||
    action.actualPhysicsImpulseApplied!==true||
    action.officialMatchAction!==false||
    (aerialAction?(!headerAction&&!aerialControlAction):!hasExclusiveNativeShoeStart(foot,action.playerId))))
   throw new TypeError('B05 last touch requires authenticated original action');
  // A native sole START is touch evidence even without a uniform kick.
  // Simultaneous STARTs cannot be assigned to either team.
  if(typeof keeperContactConflict!=='boolean'||keeperContactConflict&&keeperDive!==null)throw new TypeError('Unambiguous native keeper evidence required');
  const gloveStart=keeperDive?.contactStarted===true;
  if(gloveStart&&(keeperDive.version!=='me-628-native-keeper-dive-v1'||keeperDive.tick!==next||
     keeperDive.contact!==true||keeperDive.source!=='native-rapier-solver-manifold'||
     !playerFrame.players.some(p=>p.id===keeperDive.keeperId&&p.role==='goalkeeper')))
   throw new TypeError('B05 keeper glove touch requires same-tick native evidence');
  const d=keeperDive?.distribution;
  const canonicalKeeper=keeperDive?.tick===next&&keeperDive.version==='me-628-native-keeper-dive-v1'&&keeperDive.source==='native-rapier-solver-manifold'&&playerFrame.players.some(p=>p.id===keeperDive.keeperId&&p.role==='goalkeeper');
  const keeperDistribution=canonicalKeeper&&d?.keeperId===keeperDive.keeperId&&keeperDive.catchState?.active===false&&keeperDive.catchState.released===true&&nativeKeeperDistributionAllowed(mask,d,{tick:next,priorHold:priorKeeperHold,players:playerFrame.players,activeIds:playerFrame.players.map(p=>p.id)})?d:null;
  const touch=resolveNativeRefereeTouch({tick:next,foot,aerialEvidence,aerialConflict,bodyStarts,bodyActive,keeperDive,keeperContactConflict,keeperRelease:keeperDistribution});
  priorKeeperHold=!keeperContactConflict&&canonicalKeeper&&keeperDive.catchState?.active===true&&Number.isSafeInteger(keeperDive.catchState.confirmedTick)&&keeperDive.catchState.confirmedTick<=next?{keeperId:keeperDive.keeperId,confirmedTick:keeperDive.catchState.confirmedTick}:null;
  if(touch!==undefined)lastTouch=touch;
  if(sharedContactEvidence){
   const shared=lastTouch?null:resolveNativeSharedContactTeam({tick:next,foot,aerialEvidence,bodyStarts,bodyActive,keeperDive,keeperContactConflict});
   if(shared!==undefined)sharedContact=shared;
  }
  // A source-verified, physically restarted dead ball can begin a NEW
  // independent phase. Unresolved dead balls cannot create repeated
  // phantom exits or goals.
  const live=!event||restarted||cancelledEventTick===event.tick;
  const offence=sharedContactEvidence&&live?observeRulesOfPlay({next,ball,touch,action,playerFrame,foot,bodyStarts,bodyActive,aerialEvidence,keeperDive,gloveStart,keeperContactConflict}):null;
  if(previous&&live){
   const crossing=offence?null:detectFirstFullyOutBallB05(previous,ball.position);
   if(offence||crossing){
    restarted=false;
    const phase=restartPhase;restartPhase=null;backPass=null;keeperHands=null;offside=null;
    const goalEnd=crossing?.edge==='goal'?teamAttackingEnd(crossing.side,attackPolarity):null;
    const disallowed=goalEnd!==null&&phase!==null&&!directGoalCounts(phase,goalEnd);
    const scoringTeam=disallowed?null:goalEnd;
    const touchTeam=lastTouch?.team??sharedContact?.team??null;
    const undecided=sharedContactEvidence&&crossing!==null&&crossing.edge!=='goal'&&touchTeam===null;
    const kind=offence?'offence':disallowed?'goal-line':crossing.edge;
    const awarded=offence?indirectFreeKick(ball.position,offence.team,attackPolarity):
     resolveB05BoundaryRestart({edge:kind,side:crossing.side,intersection:crossing.intersection,
      lastTouchTeam:disallowed?phase.team:undecided?undecidedTouchTeam(crossing,attackPolarity):touchTeam,attackPolarity});
    const restart=undecided?freeze({...awarded,source:UNDECIDED_TOUCH_SOURCE}):awarded;
    if(scoringTeam)score={...score,[scoringTeam]:score[scoringTeam]+1};
    event=freeze({
     tick:next,gameClockS:next*FIXED_DT,kind,
     crossing,scoringTeam,
     lastVerifiedTouch:lastTouch,...(!lastTouch&&sharedContact?{sharedContact}:{}),
     ...(offence?{offence}:{}),...(disallowed?{disallowedGoal:phase}:{}),...(undecided?{undecidedLastTouch:true}:{}),restart,
     provisionalGoalScored:scoringTeam!==null,
     goalCountedOnlyInDevLab:scoringTeam!==null,
     officialResult:false,officialMatchPossession:false,
     originalRapierSource:true
    });
   }
  }
  previous=freeze({...ball.position});last=freeze({...ball});
  tick=next;return snapshot();
 }
 // Second touch by the taker, or hands on a ball a team-mate sent on purpose.
 function observeRulesOfPlay({next,ball,touch,action,playerFrame,foot,bodyStarts,bodyActive,aerialEvidence,keeperDive,gloveStart,keeperContactConflict}){
  const touchingIds=[...foot.started,...foot.active,...bodyStarts,...bodyActive,
   ...(aerialEvidence??[]).filter(s=>s.contact||s.contactStarted).map(s=>s.actorId),
   ...(keeperDive?.contact===true||keeperDive?.contactStarted===true?[keeperDive.keeperId]:[])];
  if(restartPhase){
   const taker=playerFrame.players.find(p=>p.id===restartPhase.takerId);
   restartPhase=advanceRestartPhase(restartPhase,{touchingIds,takerDistanceM:Math.hypot(taker.x-ball.position.x,taker.y-ball.position.y)});
   if(isSecondTouch(restartPhase,touch))
    return freeze({rule:'second-touch',playerId:touch.playerId,team:touch.team,restartTakeTick:restartPhase.takeTick});
  }
  const passer=action?.recipientId?playerFrame.players.find(p=>p.id===action.playerId):null;
  const sent=passer&&passer.id!==action.recipientId&&action.recipientId===keeperIdOf(passer.team)&&action.nativeExclusiveHeadStart!==true?
   {tick:next,passerId:passer.id,keeperId:action.recipientId}:null;
  backPass=advanceBackPass(backPass,{sent,touchingIds});
  if(backPass&&backPass.tick<next&&gloveStart&&touch?.playerId===backPass.keeperId)
   return freeze({rule:'keeper-handled-back-pass',playerId:touch.playerId,team:touch.team,passerId:backPass.passerId,passTick:backPass.tick});
  if(keeperHands&&keeperHands.releaseTick!==null&&gloveStart&&touch?.playerId===keeperHands.keeperId)
   return freeze({rule:'keeper-second-handling',playerId:touch.playerId,team:touch.team,releaseTick:keeperHands.releaseTick});
  keeperHands=advanceKeeperHands(keeperHands,{tick:next,holderId:priorKeeperHold?.keeperId??(keeperContactConflict?undefined:null),touchingIds});
  return offsideRule?observeOffside({next,ball,touch,action,playerFrame}):null;
 }
 // An offence needs a touch by somebody judged offside when the ball was last
 // played by a team-mate. A deflection or a save by an opponent changes nothing;
 // an opponent who plays the ball on purpose, or a keeper who holds it, does.
 function observeOffside({next,ball,touch,action,playerFrame}){
  scene={ball:ball.position,players:playerFrame.players,attackPolarity};
  if(isOffsideOffence(offside,touch))
   return freeze({rule:'offside',playerId:touch.playerId,team:touch.team,passerId:offside.passerId,passTick:offside.tick});
  if(offside&&(priorKeeperHold||action&&!action.playerId.startsWith(offside.team+'-')))offside=null;
  if(touch&&(!offside||touch.team===offside.team)&&!(restartPhase&&offsideExemptRestart(restartPhase.kind)&&touch.playerId===restartPhase.takerId))
   offside=judgeOffside(touch.playerId,touch.team,next,scene);
  return null;
 }
 // The physical take opens the phase in which its taker may not touch again.
 function recordRestartTake(take){
  if(!sharedContactEvidence||take?.tick!==tick||!knownIds.has(take.actorId)||!take.actorId.startsWith(take.team+'-')||
     typeof take.type!=='string'||take.physicalImpulseApplied!==true)
   throw new TypeError('B05 requires the current original restart take');
  restartPhase=beginRestartPhase(take);
  backPass=take.type==='throw-in'?freeze({tick,passerId:take.actorId,keeperId:keeperIdOf(take.team)}):backPass?.tick===tick?backPass:null;
  if(offsideRule)offside=scene===null||offsideExemptRestart(take.type)?null:judgeOffside(take.actorId,take.team,tick,scene);
  return snapshot();
 }
 function acknowledgeRestart(ticket){
  if(!event||restarted||cancelledEventTick===event.tick||ticket!==event.restart||!ticket.ready||
    !ticket.sameBallRapierRestart)
   throw new TypeError('B05 cannot restart without original scored/out event and verified restart team');
  restarted=true;
  // Previous-phase last touch cannot be reused for a new throw/corner.
  lastTouch=null;sharedContact=null;priorKeeperHold=null;restartPhase=null;backPass=null;keeperHands=null;offside=null;
  return snapshot();
 }
 // A period-end cancellation preserves the original boundary and score.
 // It is not a placement, touch, impulse, or authenticated take.
 function cancelForDiagnosticPeriodEnd(receipt,currentTick,{validateOnly=false}={}){
  if(!diagnosticPeriodAuthority||diagnosticPeriodAuthority().endReceipt!==receipt||receipt?.tick!==tick||receipt?.boundaryEvent!==event||!event||currentTick!==tick||cancelledEventTick===event.tick||event.restart.type==='penalty')
   throw new TypeError('B05 requires exact original ordinary boundary for cancellation');
  if(!validateOnly){cancelledEventTick=event.tick;lastTouch=null;sharedContact=null;priorKeeperHold=null;restartPhase=null;backPass=null;keeperHands=null;offside=null;}
  return snapshot();
 }
 // Tick-zero placement rebases the original ball centre without inventing a crossing.
 function clearTouchForOpening(currentTick,centre){
  if(currentTick!==0||tick!==0||openingPlaced||event||periodSwitched||attackPolarity!==1||
     !centre||!['x','y','z'].every(k=>finite(centre[k]))||
     Math.hypot(centre.x,centre.y)>1e-8||Math.abs(centre.z-BALL_RADIUS)>1e-6)
   throw new TypeError('B05 opening reset requires original tick-zero centre placement');
  openingPlaced=true;lastTouch=null;sharedContact=null;priorKeeperHold=null;restartPhase=null;backPass=null;keeperHands=null;offside=null;previous=freeze({...centre});
  return snapshot();
 }
 function clearTouchForPeriod(currentTick,nextPolarity,centre){
  if(currentTick!==tick||tick<1||event&&!restarted&&cancelledEventTick!==event.tick||periodSwitched||attackPolarity!==1||
     nextPolarity!==-1||!centre||Math.hypot(centre.x,centre.y)>1e-8||Math.abs(centre.z-BALL_RADIUS)>1e-6)
   throw new TypeError('B05 period reset requires current resolved boundary and original centre placement');
  lastTouch=null;sharedContact=null;priorKeeperHold=null;restartPhase=null;backPass=null;keeperHands=null;offside=null;previous=freeze({...centre});attackPolarity=nextPolarity;periodSwitched=true;
  return snapshot();
 }
 function recordNativeThrowIn(take){
  if(!restarted||event?.restart?.type!=='throw-in'||cancelledEventTick===event.tick||take?.sourceEventTick!==event.tick||
     take.tick!==tick||take.team!==event.restart.team||!knownIds.has(take.actorId)||
     !take.actorId.startsWith(take.team+'-')||take.originalNativeHandContact!==true||
     take.nativeTwoHandSolverContact!==true||take.nativeGripReleased!==true||
     take.physicalImpulseApplied!==true||take.legalThrowConfirmed!==false)
   throw new TypeError('B05 requires authenticated current native throw release');
  sharedContact=null;lastTouch=freeze({tick,playerId:take.actorId,team:take.team,nativeHandRelease:true});
  return snapshot();
 }
 return freeze({observe,snapshot,acknowledgeRestart,recordNativeThrowIn,recordRestartTake,clearTouchForOpening,clearTouchForPeriod,
  // Who may not play the ball now; null when the rule is not in force.
  // Goalkeepers whose hands would be an offence on the ball as it is now.
  handsBarredIds:()=>freeze([...new Set([backPass?.keeperId,keeperHands?.releaseTick!==null?keeperHands?.keeperId:null].filter(Boolean))]),
  offsideIds:()=>offsideRule?offside?.ids??NOBODY:null,
  canonicalFutureStateSnapshot:()=>structuredClone({attackPolarity,priorKeeperHold,openingPlaced,periodSwitched,tick,last,previous,lastTouch,...(sharedContactEvidence?{sharedContact,restartPhase,backPass,keeperHands}:{}),...(offsideRule?{offside}:{}),
   event,restarted,cancelledEventTick,score}),...(diagnosticPeriodAuthority?{cancelForDiagnosticPeriodEnd}:{})});
}
