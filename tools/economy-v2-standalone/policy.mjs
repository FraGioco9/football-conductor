/* Bounded F1 review tied to the synthetic state. No hidden profile is
 * passed into the scoring policy. Full AI/H2H campaign remains HOLD. */
import {getPositionAttributeProfile} from '../../backend/src/players-generator-core.mjs';
import {dispatchSynthetic,drainDueSynthetic,prepareAcademyReview,prepareBilateralReview,prepareExitReview,prepareManagementAlternatives,prepareRegistrationReview,preferredContractTerms} from './runtime.mjs';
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
 need(reviewDays.includes(view.day),'review cadence');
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
  const baseline=a.kind==='renewal'?retention:facts;
  const roster=a.kind==='renewal'?prospective:planned;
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
 const eligible=candidates.filter(row=>row.sellerBenefit>0n&&departureIsCovered(seller,row.player,row.kind!=='loan'&&row.kind!=='loan-option'));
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

export async function reviewAndApply(state,clubId,clock){
 need(clock&&typeof clock==='object'&&!Array.isArray(clock),'authoritative review clock');
 const free=prepareAcademyReview(state,clubId,clock,'free');
 if(free)return {...await dispatchSynthetic(state,free),commands:[free],decision:{kind:'ACADEMY_FREE',tier:free.tier}};
 const registration=await reviewRegistrationAndApply(state,clubId,clock);
 if(registration.status!=='NO_OP')return registration;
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
