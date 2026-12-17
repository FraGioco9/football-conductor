/* Bounded F1 review tied to the synthetic state. No hidden profile is
 * passed into the scoring policy. Full AI/H2H campaign remains HOLD. */
import {getPositionAttributeProfile} from '../../backend/src/players-generator-core.mjs';
import {advanceManagedDay,dispatchSynthetic,drainDueSynthetic,recordManagedFixtures,runManagedTransition,prepareAcademyReview,prepareBilateralReview,prepareExitReview,prepareManagementAlternatives,prepareOptionReview,prepareRegistrationReview,preferredContractTerms} from './runtime.mjs';
import './domain.js';
import './lifecycle.js';
const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT;
const need=(v,m)=>{if(!v)throw Error(m);};
const reviewDays=Object.freeze([1,8,15,22,29,36,43,50]);
function matchingFacts(players){
 const roles=players.map(p=>({id:p.id,roles:[p.primaryRole,...p.secondaryRoles]}));
 const formation=C.config.formation;
 const match=C.matching(roles,[...formation,...formation]);
 const first=match.assignments.filter(row=>row.slot<11).length;
 const depth=match.count-first;
 const slots=first===11?match.assignments.filter(row=>row.slot>=11).map(row=>row.slot-11):
  match.assignments.filter(row=>row.slot<11).map(row=>row.slot);
 return {first,depth,missing:formation.filter((_,k)=>!slots.includes(k))};
}
function scouting(player,role){
 const groups=getPositionAttributeProfile(role);
 const values=keys=>keys.map(key=>player.attributes?.[key]);
 const core=values(groups.essential),support=values(groups.support);
 if(![...core,...support].every(n=>Number.isInteger(n)&&n>=1&&n<=99))return null;
 const sum=rows=>rows.reduce((n,x)=>n+x,0);
 return {core,support,numerator:sum(core)*support.length+sum(support)*core.length,
  denominator:core.length*support.length};
}
export function scoreObservableAlternatives(view,alternatives){
 need(reviewDays.includes(view.day)||view.deadlineReview===true&&alternatives.every(a=>['academy','option'].includes(a.kind)),'review cadence');
 const squad=view.players.filter(p=>p.sportingClub===view.club.id&&p.available);
 const legalXI=squad.filter(p=>p.registered).length;
 const prospective=view.prospectivePlayers??squad.filter(p=>p.endSeason!==null&&p.endSeason>view.season);
 const planned=view.plannedPlayers??squad;
 const facts=matchingFacts(planned),retention=matchingFacts(prospective);
 const eligible=alternatives.map(a=>({...a,comparison:a.comparableCost??a.cost}))
  .filter(a=>typeof a.comparison==='bigint'&&a.comparison>=0n);
 const minByKind=new Map(),groups=new Map();
 for(const a of eligible)if(!minByKind.has(a.kind)||a.comparison<minByKind.get(a.kind))minByKind.set(a.kind,a.comparison);
 for(const a of eligible){
  const p=view.players.find(q=>q.id===a.player);
  if(!p||!p.available)continue;
  const quality=scouting(p,p.primaryRole);
  if(!quality)continue;
  const forward=['renewal','option'].includes(a.kind);
  const baseline=forward?retention:facts;
  const roster=forward?prospective:planned;
  if(roster.some(q=>q.id===p.id))continue;
  const dimension=baseline.first<11?'first':'depth';
  const after=matchingFacts([...roster,p])[dimension],before=baseline[dimension];
  const unmet=[...new Set(baseline.missing)];
  const useful=p.secondaryRoles.filter(role=>unmet.includes(role)&&
   matchingFacts([...roster,{...p,primaryRole:role,secondaryRoles:[]}])[dimension]>before).length;
  const peers=roster.filter(q=>q.id!==p.id&&(q.primaryRole===p.primaryRole||q.secondaryRoles.includes(p.primaryRole)));
  const qualityGain=peers.some(q=>{
   const other=scouting(q,p.primaryRole);
   return other&&quality.numerator*other.denominator>other.numerator*quality.denominator;
  });
  // P4 is a flexible acquisition target, not a legal roster cap. A 24th
  // place is useful only for documented replacement of an older or weaker
  // expiring player. Human proxy retains the ordinary legal guards.
  if(view.club.management==='AI'&&a.kind!=='renewal'&&view.rosterPhysical>=23){
   const replacement=peers.some(q=>q.age>=37||q.endSeason===view.season&&(()=>{
    const other=scouting(q,p.primaryRole);return other&&quality.numerator*other.denominator>other.numerator*quality.denominator;
   })());
   if(view.rosterPhysical>=24||!replacement)continue;
  }
  const score=E.exactF1({...quality,before,after,age:p.age,cost:a.comparison,minCost:minByKind.get(a.kind),useful,unmet:unmet.length});
  const key=JSON.stringify([a.player,a.kind]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({id:a.id,guard:true,usefulGain:after>before||qualityGain,
   preferred:preferredContractTerms(p.age).includes(a.term),
   urgency:legalXI<11&&after>before?2:after>before?1:0,coverageUse:a.coverageUse,score:score.score});
 }
 const finalists=[];
 for(const rows of groups.values()){
  const best=E.selectF1(rows);
  if(!best)continue;
  const preferred=best.preferred?best:E.selectF1(rows.filter(row=>row.preferred));
  const equivalent=preferred&&preferred.urgency===best.urgency&&
   E.compare(preferred.score,best.score)===0&&preferred.coverageUse===best.coverageUse;
  finalists.push(equivalent?preferred:best);
 }
 const selected=E.selectF1(finalists);
 return selected?{kind:'PROPOSED',id:selected.id,score:selected.score}:{kind:'NO_OP',reason:'no useful improvement'};
}

// Loss of a player must preserve the seller's legal XI and existing
// positional depth. Positive proceeds alone do not authorize a departure.
export function departureIsCovered(view,playerId,permanent=true){
 const squad=view.players.filter(p=>p.sportingClub===view.club.id&&p.available);
 const leaving=squad.find(p=>p.id===playerId);
 if(!leaving)return false;
 const rest=squad.filter(p=>p.id!==playerId);
 const registered=squad.filter(p=>p.registered);
 const retained=registered.filter(p=>p.id!==playerId);
 if(retained.length<Math.min(11,registered.length))return false;
 if(leaving.registered&&matchingFacts(retained).first<matchingFacts(registered).first)return false;
 const before=matchingFacts(squad),after=matchingFacts(rest);
 if(after.first!==before.first||after.depth<before.depth)return false;
 const future=view.prospectivePlayers;
 if(permanent&&future?.some(p=>p.id===playerId)){
  const retained=matchingFacts(future.filter(p=>p.id!==playerId)),projected=matchingFacts(future);
  if(retained.first<projected.first||retained.depth<projected.depth)return false;
 }
 return true;
}
export function selectBilateralAlternative(buyer,seller,candidates){
 const eligible=candidates.filter(row=>row.sellerBenefit>0n&&departureIsCovered(seller,row.player,!['loan','loan-option','loan-return'].includes(row.kind)));
 return scoreObservableAlternatives(buyer,eligible);
}

export function selectExitAlternative(view,rows){
 const squad=view.players.filter(p=>p.sportingClub===view.club.id&&p.available);
 const eligible=rows.filter(row=>{
  if(row.savings<=0n||!departureIsCovered(view,row.player))return false;
  const outgoing=squad.find(p=>p.id===row.player);
  const old=scouting(outgoing,outgoing.primaryRole);
  if(!old)return false;
  return squad.some(p=>{
   if(p.id===outgoing.id||!p.registered||
    !(p.primaryRole===outgoing.primaryRole||p.secondaryRoles.includes(outgoing.primaryRole)))return false;
   const replacement=scouting(p,outgoing.primaryRole);
   return replacement&&replacement.numerator*old.denominator>old.numerator*replacement.denominator;
  });
 });
 eligible.sort((a,b)=>a.savings>b.savings?-1:a.savings<b.savings?1:a.id<b.id?-1:a.id>b.id?1:0);
 return eligible[0]??null;
}
// Prioritize a missing legal XI, then distinct positional coverage. Do not
// reserve an extra slot merely because another player exists; the reducer
// remains the sole authority for windows and exceptions.
export function selectRegistrationAlternative(planned,rows){
 const before=matchingFacts(planned),ranked=[];
 for(const p of rows){
  const quality=scouting(p,p.primaryRole);
  if(!quality)continue;
  const after=matchingFacts([...planned,p]);
  if(planned.length>=11&&after.first===before.first&&after.depth===before.depth)continue;
  ranked.push({p,first:after.first,depth:after.depth,quality});
 }
 ranked.sort((a,b)=>b.first-a.first||b.depth-a.depth||
  b.quality.numerator*a.quality.denominator-a.quality.numerator*b.quality.denominator||
  (a.p.id<b.p.id?-1:a.p.id>b.p.id?1:0));
 return ranked[0]?.p??null;
}
export async function reviewRegistrationAndApply(state,clubId,clock){
 const {planned,rows,commands}=prepareRegistrationReview(state,clubId,clock);
 const player=selectRegistrationAlternative(planned,rows);
 if(!player)return {status:'NO_OP',state,decision:{kind:'NO_OP',reason:'no lawful registration improvement'}};
 return applyReviewCommands(state,[commands.get(player.id)],{kind:'REGISTER',id:player.id});
}
async function applyReviewCommands(state,commands,decision){
 let current=state,result;
 for(const command of commands){
  result=await dispatchSynthetic(current,command);
  if(result.status!=='APPLIED')return {status:result.status,state,decision,reason:result.reason};
  current=result.state;
 }
 return {...result,decision,commands};
}

export async function reviewBilateralAndApply(state,buyerId,sellerId,clock,kind){
 const {buyerView,sellerView,candidates,commands}=prepareBilateralReview(state,buyerId,sellerId,clock,kind);
 const decision=selectBilateralAlternative(buyerView,sellerView,candidates);
 if(decision.kind==='NO_OP')return {status:'NO_OP',state,decision};
 return applyReviewCommands(state,commands.get(decision.id),decision);
}

export async function reviewOptionAndApply(state,clubId,clock){
 const {view,alternatives,commands}=prepareOptionReview(state,clubId,clock);
 const decision=scoreObservableAlternatives(view,alternatives);
 if(decision.kind==='NO_OP')return {status:'NO_OP',state,decision};
 return applyReviewCommands(state,commands.get(decision.id),decision);
}
export async function reviewAndApply(state,clubId,clock){
 need(clock&&typeof clock==='object'&&!Array.isArray(clock),'authoritative review clock');
 const free=prepareAcademyReview(state,clubId,clock,'free');
 if(free)return {...await dispatchSynthetic(state,free),commands:[free],decision:{kind:'ACADEMY_FREE',tier:free.tier}};
 const registration=await reviewRegistrationAndApply(state,clubId,clock);
 if(registration.status!=='NO_OP')return registration;
 if(state.clubs.find(c=>c.id===clubId).management==='HUMAN'&&state.players.some(p=>p.loan?.receiver===clubId&&p.loan.option&&!p.loan.option.exercised)){
  const option=await reviewOptionAndApply(state,clubId,clock);
  if(option.status!=='NO_OP')return option;
 }
 const {view,alternatives,commands}=prepareManagementAlternatives(state,clubId,clock.at,clock.order);
 // The free Academy signing has priority only when lawful and useful.
 // It never bypasses financial or individual guards, and is not compulsory.
 const academy=scoreObservableAlternatives(view,alternatives.filter(row=>row.freeAcademy));
 const decision=academy.kind==='PROPOSED'?academy:scoreObservableAlternatives(view,alternatives);
 if(decision.kind==='NO_OP'){
  const exits=prepareExitReview(state,clubId,clock);
  const exit=selectExitAlternative(exits.view,exits.rows);
  if(exit)return applyReviewCommands(state,[exits.commands.get(exit.id)],{kind:'TERMINATE',id:exit.id});
  const extra=prepareAcademyReview(state,clubId,clock,'extra');
  return extra?{...await dispatchSynthetic(state,extra),commands:[extra],decision:{kind:'ACADEMY_EXTRA',tier:extra.tier}}:
   {status:'NO_OP',state,decision};
 }
 return applyReviewCommands(state,commands.get(decision.id),decision);
}
export async function reviewOrder(seed,season,day,clubs){
 need(reviewDays.includes(day),'cadence');
 return (await E.keyedOrder(seed,'management-review',clubs.filter(c=>c.active),c=>c.id,[season,day])).map(c=>c.id);
}

// One replayable visit per active club and approved review day. All costs
// accrue against that visit's opening budget; the reducer owns every receipt.
// H2H pairing remains an explicit separate proxy operation, not a new market
// frequency assumption. Interrupted visits resume from their actual receipts.
export async function runManagementCycle(initial,at){
 need(reviewDays.includes(initial.day),'review cadence');
 const drained=await drainDueSynthetic(initial,at);
 let state=drained.state;const commands=[...drained.commands],visits=[];
 if(drained.status!=='DRAINED')return {...drained,visits};
 const order=await reviewOrder(state.seed,state.season,state.day,state.clubs);
 const event=(club,stage)=>({id:'management-review:'+state.season+':'+state.day+':'+club+':'+stage,
  kind:stage==='begin'?'BEGIN_MANAGEMENT_REVIEW':'COMPLETE_MANAGEMENT_REVIEW',scope:state.scope,seed:state.seed,
  actor:'SYSTEM',club,at,order:state.lastOrder+1,expectedRevision:state.revision});
 async function mark(command){
  const result=await dispatchSynthetic(state,command);
  need(result.status==='APPLIED','management marker blocked');
  state=result.state;commands.push(command);
 }
 for(const club of order){
  if(Object.hasOwn(state.receipts,event(club,'complete').id))continue;
  if(!Object.hasOwn(state.receipts,event(club,'begin').id))await mark(event(club,'begin'));
  const decisions=[];
  // Every applied decision consumes a distinct reservation, registration,
  // renewal, termination, or Academy counter. This is a fail-closed safety
  // bound derived from the finite input inventory, not a tuning parameter.
  const bound=4*state.players.length+40;
  let done=false;
  for(let i=0;i<bound;i++){
   const result=await reviewAndApply(state,club,{at,order:state.lastOrder+1});
   if(result.status==='NO_OP'){done=true;break;}
   if(result.status!=='APPLIED')return {status:result.status,state,commands,visits,reason:result.reason};
   need(result.state.revision>state.revision&&result.commands?.length,'review receipt progress');
   state=result.state;commands.push(...result.commands);decisions.push(result.decision);
  }
  if(!done)return {status:'BLOCKED',state,commands,visits,reason:'management review did not converge'};
  await mark(event(club,'complete'));visits.push({club,decisions});
 }
 return {status:'COMPLETE',state,commands,visits,order};
}

// Mandatory expiry handling is separate from the weekly voluntary market.
export async function runUrgentManagement(initial,at){
 const drained=await drainDueSynthetic(initial,at);let state=drained.state;const commands=[...drained.commands];
 if(drained.status!=='DRAINED')return drained;
 const clubs=await E.keyedOrder(state.seed,'management-review',state.clubs.filter(c=>c.active),c=>c.id,[state.season,state.day]);
 for(const club of clubs){
  const clock=()=>({at,order:state.lastOrder+1});
  if(state.players.some(p=>p.active&&p.available&&!p.registered&&p.sportingClub===club.id))for(let i=0;i<25;i++){
   const result=await reviewRegistrationAndApply(state,club.id,clock());
   if(result.status==='NO_OP')break;
   if(result.status!=='APPLIED')return {status:result.status,state,commands,reason:result.reason};
   state=result.state;commands.push(...result.commands);
  }
  if(state.day===55&&club.management==='HUMAN')for(;;){
   const result=await reviewOptionAndApply(state,club.id,clock());
   if(result.status==='NO_OP')break;
   if(result.status!=='APPLIED')return {status:result.status,state,commands,reason:result.reason};
   state=result.state;commands.push(...result.commands);
  }
  if(!state.players.some(p=>p.active&&p.owner===null&&p.academy?.originClub===club.id&&p.academy.exclusiveUntil===C.sportIndex(state.season,state.day)+1))continue;
  for(;;){
   const {view,alternatives,commands:paths}=prepareManagementAlternatives(state,club.id,at,state.lastOrder+1,'exclusive-deadline');
   const decision=scoreObservableAlternatives(view,alternatives);
   if(decision.kind==='NO_OP')break;
   const result=await applyReviewCommands(state,paths.get(decision.id),decision);
   if(result.status!=='APPLIED')return {status:result.status,state,commands,reason:result.reason};
   state=result.state;commands.push(...result.commands);
  }
 }
 return {status:'COMPLETE',state,commands};
}

// Explicit predeclared bilateral inputs: no invented market frequency.
export async function runBilateralCycle(initial,at,pairs){
 need(reviewDays.includes(initial.day)&&Array.isArray(pairs),'bilateral cycle authority');
 const clubs=new Map(initial.clubs.map(c=>[c.id,c]));
 const key=p=>JSON.stringify([p.buyer,p.seller,p.kind]);
 need(new Set(pairs.map(key)).size===pairs.length&&pairs.every(p=>p.buyer!==p.seller&&['transfer','loan','loan-option','loan-return'].includes(p.kind)&&
  [p.buyer,p.seller].every(id=>clubs.get(id)?.active&&clubs.get(id)?.management==='HUMAN')),'bilateral plan authority');
 const drained=await drainDueSynthetic(initial,at);let state=drained.state;const commands=[...drained.commands];
 if(drained.status!=='DRAINED')return drained;
 const ordered=await E.keyedOrder(state.seed,'management-review',pairs,key,[state.season,state.day,'bilateral']);
 const decisions=[];
 for(const p of ordered){
  const id='bilateral-review:'+state.season+':'+state.day+':'+p.buyer+':'+p.seller+':'+p.kind;
  if(Object.hasOwn(state.receipts,id))continue;
  const result=await reviewBilateralAndApply(state,p.buyer,p.seller,{at,order:state.lastOrder+1},p.kind);
  if(!['APPLIED','NO_OP'].includes(result.status))return {status:result.status,state,commands,decisions,reason:result.reason};
  const tentative=result.state;
  const event={id,scope:state.scope,seed:state.seed,actor:'SYSTEM',kind:'COMPLETE_BILATERAL_REVIEW',club:p.buyer,seller:p.seller,operation:p.kind,at,order:tentative.lastOrder+1,expectedRevision:tentative.revision};
  const marker=await dispatchSynthetic(tentative,event);
  if(marker.status!=='APPLIED')return {status:marker.status,state,commands,decisions,reason:marker.reason};
  state=marker.state;commands.push(...(result.commands??[]),event);decisions.push({...p,decision:result.decision});
 }
 return {status:'COMPLETE',state,commands,decisions};
}

export async function runManagedDay(initial,{reviewAt,resultAt,bilateral=[]}){
 need(Number.isSafeInteger(reviewAt)&&Number.isSafeInteger(resultAt)&&reviewAt<=resultAt,'managed day clock');
 if(!initial.coverageByDay?.some(row=>row.day===initial.day))return {status:'BLOCKED',state:initial,commands:[],reason:'calendar marker authority missing'};
 let state=initial;const commands=[];
 const stages=[s=>reviewDays.includes(s.day)?runManagementCycle(s,reviewAt):runUrgentManagement(s,reviewAt)];
 if(bilateral.length)stages.push(s=>runBilateralCycle(s,reviewAt,bilateral));
 stages.push(s=>recordManagedFixtures(s,resultAt),s=>advanceManagedDay(s));
 for(const stage of stages){
  const result=await stage(state);state=result.state;commands.push(...result.commands??[]);
  if(!['COMPLETE','APPLIED'].includes(result.status))return {status:result.status,state,commands,reason:result.reason};
 }
 return {status:'COMPLETE',state,commands};
}

// Ordered finite day/transition plan, not an automatically authorized
// campaign. Each step consumes the existing canonical dispatcher and stops
// at the first missing authority. No schedule or sporting result is invented.
export async function runManagedSequence(initial,steps){
 need(Array.isArray(steps)&&steps.length>0,'explicit managed sequence plan');
 let season=initial.season,day=initial.day;
 for(const step of steps){
  need(step.season===season&&step.day===day,'managed sequence continuity');
  if(day===56){need(step.reviewAt===undefined&&step.resultAt===undefined&&!step.bilateral?.length,'transition has no voluntary plan');season++;day=1;}
  else{
   need(Number.isSafeInteger(step.reviewAt)&&Number.isSafeInteger(step.resultAt)&&step.reviewAt>=C.instant(season,day)&&
    step.resultAt>=step.reviewAt&&step.resultAt<C.instant(season,day+1),'managed sequence receipt clock');day++;
  }
 }
 let state=initial;const commands=[],completed=[];
 for(const step of steps){
  const result=step.day===56?await runManagedTransition(state):await runManagedDay(state,step);
  state=result.state;commands.push(...result.commands??[]);
  if(result.status!=='COMPLETE')return {status:result.status,state,commands,completed,blockedAt:{season:step.season,day:step.day},reason:result.reason};
  completed.push({season:step.season,day:step.day});
 }
 return {status:'COMPLETE',state,commands,completed};
}
