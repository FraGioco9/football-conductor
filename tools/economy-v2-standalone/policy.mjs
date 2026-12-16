/* Bounded F1 review tied to the synthetic state. No hidden profile is
 * passed into the scoring policy. Full AI/H2H campaign remains HOLD. */
import {getPositionAttributeProfile} from '../../backend/src/players-generator-core.mjs';
import {dispatchSynthetic,prepareAcademyReview,prepareManagementAlternatives} from './runtime.mjs';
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
 const prospective=squad.filter(p=>p.endSeason!==null&&p.endSeason>view.season);
 const facts=matchingFacts(squad),retention=matchingFacts(prospective);
 const eligible=alternatives.filter(a=>typeof a.cost==='bigint'&&a.cost>=0n);
 const minByKind=new Map(),rows=[];
 for(const a of eligible)if(!minByKind.has(a.kind)||a.cost<minByKind.get(a.kind))minByKind.set(a.kind,a.cost);
 for(const a of eligible){
  const p=view.players.find(q=>q.id===a.player);
  if(!p||!p.available)continue;
  const quality=scouting(p,p.primaryRole);
  if(!quality)continue;
  const baseline=a.kind==='renewal'?retention:facts;
  const roster=a.kind==='renewal'?prospective:squad;
  if(roster.some(q=>q.id===p.id))continue;
  const dimension=baseline.first<11?'first':'depth';
  const after=matchingFacts([...roster,p])[dimension],before=baseline[dimension];
  const unmet=[...new Set(baseline.missing)];
  const useful=p.secondaryRoles.filter(role=>unmet.includes(role)&&
   matchingFacts([...roster,{...p,primaryRole:role,secondaryRoles:[]}])[dimension]>before).length;
  const peers=squad.filter(q=>q.id!==p.id&&(q.primaryRole===p.primaryRole||q.secondaryRoles.includes(p.primaryRole)));
  const qualityGain=peers.some(q=>{
   const other=scouting(q,p.primaryRole);
   return other&&quality.numerator*other.denominator>other.numerator*quality.denominator;
  });
  const score=E.exactF1({...quality,before,after,age:p.age,cost:a.cost,minCost:minByKind.get(a.kind),useful,unmet:unmet.length});
  rows.push({id:a.id,guard:true,usefulGain:after>before||qualityGain,
   urgency:legalXI<11&&after>before?2:after>before?1:0,coverageUse:a.coverageUse,score:score.score});
 }
 const selected=E.selectF1(rows);
 return selected?{kind:'PROPOSED',id:selected.id,score:selected.score}:{kind:'NO_OP',reason:'no useful improvement'};
}

export async function reviewAndApply(state,clubId,clock){
 need(clock&&typeof clock==='object'&&!Array.isArray(clock),'authoritative review clock');
 const free=prepareAcademyReview(state,clubId,clock,'free');
 if(free)return {...await dispatchSynthetic(state,free),decision:{kind:'ACADEMY_FREE',tier:free.tier}};
 const {view,alternatives,commands}=prepareManagementAlternatives(state,clubId,clock.at,clock.order);
 const decision=scoreObservableAlternatives(view,alternatives);
 if(decision.kind==='NO_OP'){
  const extra=prepareAcademyReview(state,clubId,clock,'extra');
  return extra?{...await dispatchSynthetic(state,extra),decision:{kind:'ACADEMY_EXTRA',tier:extra.tier}}:
   {status:'NO_OP',state,decision};
 }
 let current=state,result;
 for(const command of commands.get(decision.id)){
  result=await dispatchSynthetic(current,command);
  if(result.status!=='APPLIED')return {status:result.status,state,decision,reason:result.reason};
  current=result.state;
 }
 return {...result,decision};
}
export async function reviewOrder(seed,season,day,clubs){
 need(reviewDays.includes(day),'cadence');
 return (await E.keyedOrder(seed,'management-review',clubs.filter(c=>c.active),c=>c.id,[season,day])).map(c=>c.id);
}
