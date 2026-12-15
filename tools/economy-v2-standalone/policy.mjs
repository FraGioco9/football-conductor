/* Bounded F1 review tied to the synthetic state. No hidden profile is
 * passed into the scoring policy. Full AI/H2H campaign remains HOLD. */
import {getPositionAttributeProfile} from '../../backend/src/players-generator-core.mjs';
import {dispatchSynthetic} from './runtime.mjs';
import './domain.js';
import './lifecycle.js';
const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT,W=globalThis.ECOV2_WORLD;
const need=(v,m)=>{if(!v)throw Error(m);};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const reviewDays=Object.freeze([1,8,15,22,29,36,43,50]);
function matchingFacts(players){
 const roles=players.map(p=>({id:p.id,roles:[p.primaryRole,...p.secondaryRoles]})),xi=C.matching(roles);
 if(xi.count<11)return {count:xi.count,remaining:roles,missing:C.config.formation.filter((_,k)=>!xi.assignments.some(a=>a.slot===k))};
 const used=new Set(xi.assignments.map(x=>x.player)),rest=roles.filter(p=>!used.has(p.id)),second=C.matching(rest);
 return {count:second.count,remaining:rest,missing:C.config.formation.filter((_,k)=>!second.assignments.some(a=>a.slot===k))};
}
export function scoreObservableAlternatives(view,alternatives){
 need(reviewDays.includes(view.day),'review cadence');
 const squad=view.players.filter(p=>p.sportingClub===view.club.id&&p.available),facts=matchingFacts(squad);
 const eligible=alternatives.filter(a=>a.guard===true&&a.cost>=0n);
 if(!eligible.length)return {kind:'NO_OP',reason:'no lawful alternatives'};
 const minCost=eligible.reduce((n,a)=>a.cost<n?a.cost:n,eligible[0].cost),rows=[];
 for(const a of eligible){
  const p=view.players.find(q=>q.id===a.player);need(p,'public player');
  const role=a.role;need([p.primaryRole,...p.secondaryRoles].includes(role),'declared role');
  const groups=getPositionAttributeProfile(role);
  const after=C.matching([...facts.remaining.filter(q=>q.id!==a.removed),{id:p.id,roles:[p.primaryRole,...p.secondaryRoles]}]).count;
  const unmet=[...new Set(facts.missing)],useful=p.secondaryRoles.filter(r=>unmet.includes(r)&&C.matching([...facts.remaining.filter(q=>q.id!==a.removed),{id:p.id,roles:[r]}]).count>facts.count).length;
  const score=E.exactF1({core:groups.essential.map(k=>p.attributes[k]),support:groups.support.map(k=>p.attributes[k]),before:facts.count,after,age:p.age,cost:a.cost,minCost,useful,unmet:unmet.length});
  rows.push({id:a.id,guard:true,usefulGain:after>facts.count||a.independentPublicQualityGain===true,urgency:a.urgency,coverageUse:a.coverageUse,score:score.score,action:a.action});
 }
 const selected=E.selectF1(rows);
 return selected?{kind:'PROPOSED',action:selected.action,score:selected.score}:{kind:'NO_OP',reason:'no useful improvement'};
}
// Only explicit approved authority-supplied same-context alternatives.
// Do not generate speculative requests or use private suitability/factors.
export async function reviewAndApply(state,clubId,alternatives){
 const view=W.publicView(state,clubId),decision=scoreObservableAlternatives(view,alternatives);
 if(decision.kind==='NO_OP')return {status:'NO_OP',state,decision};
 const event=decision.action;
 need(event.club===clubId&&event.seed===state.seed&&event.expectedRevision===state.revision,'review command context');
 const r=await dispatchSynthetic(state,event);return {...r,decision};
}
export async function reviewOrder(seed,season,day,clubs){
 need(reviewDays.includes(day),'cadence');
 return (await E.keyedOrder(seed,'management-review',clubs.filter(c=>c.active),c=>c.id,[season,day])).map(c=>c.id);
}
