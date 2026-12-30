/** PLAN-01 PRG-02: shared private role allocation and one-pass saturation.
 * Integer XP units. Product rules are fixed; numerical profile/share coefficients
 * must be explicitly supplied by a versioned provisional calibration.
 * No database, event or public projection authority. */
import {getPositionAttributeProfile} from '../../players-generator-core.mjs';
import {PROGRESSION_ATTRIBUTES} from './attribute-xp.ts';
type Attributes=Readonly<Record<string,number>>;
export type PositionWeights=Readonly<{essential:number;support:number;additional:number;other:number;outfieldKeeper:number}>;
export type NaturalAllocationRules=Readonly<{weights:PositionWeights;secondaryShareBps:readonly number[]}>;
export type Allocation=Readonly<Record<string,number>>;
type ExactWeights=Readonly<Record<string,bigint>>;
const safe=(n:number,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const own=(o:object,a:string)=>Object.prototype.hasOwnProperty.call(o,a);
const zeros=()=>Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,0]));
export function validateProgressionAttributes(attributes:Attributes){
 check(Object.keys(attributes).length===PROGRESSION_ATTRIBUTES.length&&PROGRESSION_ATTRIBUTES.every(a=>own(attributes,a)&&safe(attributes[a],1,99)),'invalid canonical progression attributes');
}
function validateWeights(w:PositionWeights){
 check([w.essential,w.support,w.additional,w.other,w.outfieldKeeper].every(n=>safe(n,1,1_000_000))&&w.essential>w.support&&w.support>w.additional&&w.additional>=w.other&&w.other>w.outfieldKeeper,'invalid positional weight hierarchy');
}
export function createNaturalAllocationRules(weights:PositionWeights,secondaryShareBps:readonly number[]):NaturalAllocationRules{
 validateWeights(weights);
 check(secondaryShareBps.length===6&&secondaryShareBps[0]===0&&secondaryShareBps.every(n=>safe(n,0,4999)),'invalid secondary shares');
 for(let i=1;i<6;i++){
  const step=secondaryShareBps[i]-secondaryShareBps[i-1];
  check(step>0&&(i===1||step<secondaryShareBps[i-1]-secondaryShareBps[i-2]),'secondary shares must increase with diminishing marginal returns');
 }
 return Object.freeze({weights:Object.freeze({...weights}),secondaryShareBps:Object.freeze([...secondaryShareBps])});
}
/** Reuse the canonical role membership, not the 65/25/10 suitability weights.
 * GK ordinary skills remain positive; outfield GK skills receive strictly
 * smaller positive weight than any ordinary non-priority attribute. */
export function roleAllocationWeights(position:string,w:PositionWeights):Allocation{
 validateWeights(w);
 const p=getPositionAttributeProfile(position);
 const tiers=[...p.essential,...p.support,...p.additional];
 check(tiers.length===12&&new Set(tiers).size===12&&tiers.every(a=>PROGRESSION_ATTRIBUTES.includes(a)),'invalid canonical role profile');
 return Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,
  position!=='GK'&&a.startsWith('gk_')?w.outfieldKeeper:
  p.essential.includes(a)?w.essential:p.support.includes(a)?w.support:p.additional.includes(a)?w.additional:w.other
 ])));
}
const total=(w:Allocation)=>Object.values(w).reduce((a,b)=>a+BigInt(b),0n);
/** Exact rational mixture; each role is normalized independently, then weighted.
 * Equal secondary shares; sort for stable ordering; no duplicated budget. */
function mixture(primary:string,secondaries:readonly string[],rules:NaturalAllocationRules):ExactWeights{
 const valid=createNaturalAllocationRules(rules.weights,rules.secondaryShareBps);
 check(Array.isArray(secondaries)&&secondaries.length<=5&&!secondaries.includes(primary)&&new Set(secondaries).size===secondaries.length,'invalid natural positions');
 const roles=[primary,...[...secondaries].sort()];
 const n=secondaries.length,secondary=valid.secondaryShareBps[n];
 const weights=roles.map(role=>roleAllocationWeights(role,valid.weights));
 const totals=weights.map(total),denom=totals.reduce((a,b)=>a*b,1n);
 return Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,weights.reduce((sum,w,i)=>{
  const share=BigInt(i===0?(10000-secondary)*Math.max(1,n):secondary);
  return sum+share*BigInt(w[a])*(denom/totals[i]);
 },0n)]));
}
/** Largest remainder with canonical attribute order as the deterministic tie
 * breaker. Exact conservation, including small budgets and zero allocations. */
function apportion(units:number,weights:ExactWeights):Record<string,number>{
 check(safe(units),'invalid gross XP units');
 const denominator=PROGRESSION_ATTRIBUTES.reduce((sum,a)=>sum+(weights[a]??0n),0n);
 const out=zeros();
 if(denominator===0n){check(units===0,'no eligible allocation weight');return out;}
 let remainder=BigInt(units);
 const fractions=PROGRESSION_ATTRIBUTES.map((a,i)=>{
  const numerator=BigInt(units)*(weights[a]??0n);
  const quotient=numerator/denominator;
  out[a]=Number(quotient);remainder-=quotient;
  return {a,i,f:numerator%denominator};
 }).sort((a,b)=>a.f===b.f?a.i-b.i:a.f>b.f?-1:1);
 for(let i=0;i<Number(remainder);i++)out[fractions[i].a]++;
 return out;
}
export type SaturationAllocation=Readonly<{allocated:Allocation;grossUnits:number;initiallySaturatedUnits:number;recoveredUnits:number;discardedUnits:number}>;
/** Reusable for Group/Position/Sporting components: supply original positive
 * support only, and use the common pre-event attributes. Individual Focus is
 * deliberately not routed through this 50% recovery rule. */
function recover(grossUnits:number,weights:ExactWeights,attributes:Attributes):SaturationAllocation{
 validateProgressionAttributes(attributes);
 const initial=apportion(grossUnits,weights);
 const saturated=PROGRESSION_ATTRIBUTES.filter(a=>attributes[a]===99);
 const loss=saturated.reduce((sum,a)=>sum+initial[a],0);
 const support=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,attributes[a]===99?0n:weights[a]??0n]));
 const canRecover=Object.values(support).some(n=>n>0n);
 // Half an indivisible XP unit cannot be stored; floor that remainder once.
 const recovered=canRecover?Math.floor(loss/2):0;
 const redistribution=apportion(recovered,support);
 for(const a of PROGRESSION_ATTRIBUTES)initial[a]=attributes[a]===99?0:initial[a]+redistribution[a];
 return Object.freeze({allocated:Object.freeze(initial),grossUnits,initiallySaturatedUnits:loss,recoveredUnits:recovered,discardedUnits:loss-recovered});
}
/** Natural mix is the same normalized role profile used by later components. */
export function allocateNaturalExperience(grossUnits:number,attributes:Attributes,primary:string,secondaries:readonly string[],rules:NaturalAllocationRules):SaturationAllocation{
 return recover(grossUnits,mixture(primary,secondaries,rules),attributes);
}
/** Natural Development: the role mix, limited to the attributes that develop
 * naturally. Outfield players never gain goalkeeper skills; goalkeepers gain
 * only the attributes of their role. Recovery stays inside the same support. */
export function allocateNaturalDevelopment(grossUnits:number,attributes:Attributes,primary:string,secondaries:readonly string[],rules:NaturalAllocationRules):SaturationAllocation{
 const mix=mixture(primary,secondaries,rules),p=getPositionAttributeProfile(primary);
 const keeper=[...p.essential,...p.support,...p.additional];
 const develops=(a:string)=>primary==='GK'?keeper.includes(a):!a.startsWith('gk_');
 return recover(grossUnits,Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,develops(a)?mix[a]:0n])),attributes);
}
export function allocatePositionExperience(grossUnits:number,attributes:Attributes,position:string,w:PositionWeights):SaturationAllocation{
 return recover(grossUnits,Object.fromEntries(Object.entries(roleAllocationWeights(position,w)).map(([a,n])=>[a,BigInt(n)])),attributes);
}

/** Specific drills use only their approved positive attribute support. */
export function allocateSpecificExperience(grossUnits:number,attributes:Attributes,weights:Allocation):SaturationAllocation{
 const entries=Object.entries(weights);
 check(entries.length>0&&entries.every(([a,n])=>PROGRESSION_ATTRIBUTES.includes(a)&&safe(n,1,1_000_000)),'invalid specific drill support');
 return recover(grossUnits,Object.fromEntries(entries.map(([a,n])=>[a,BigInt(n)])),attributes);
}
