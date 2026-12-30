// #1043: numerical progression rules, opt-in and private.
// No event admission, persistence, ruleset migration or production activation.
import {getPositionAttributeProfile} from '../../players-generator-core.mjs';
import {createProgressionRuleset,XP_UNITS_PER_XP} from './attribute-xp.ts';

export const PROGRESSION_RULESET_VERSION='player-progression-v1';
export const NOMINAL_SEASON_XP=10_000;
export const THRESHOLD_VARIATION_BPS=3000;
// Owner-approved compensation for narrower Natural support. Applied to all
// three nominal XP sources once, according to the primary natural role.
export const PROGRESSION_BUDGET_FACTORS=Object.freeze({outfield:.94,goalkeeper:.90});
export const PROGRESSION_ROLE_WEIGHTS=Object.freeze({essential:150,support:100,additional:40,other:40,outfieldKeeper:3});
export const PROGRESSION_SECONDARY_SHARE_BPS=Object.freeze([0,1500,2500,3200,3600,3800]);
const suitabilityKnots=[1,25,45,55,65,75,85] as const;
const aptitudeKnots=[1,25,47,75,99] as const;
const budgets=[
 [3838,4827,5695,6912,8033],
 [4103,5437,6722,8445,9976],
 [3098,4404,7226,12011,23053],
 [2966,4469,7567,12565,23810],
 [2475,4600,7983,13539,25222],
 [1883,5115,9021,16335,36754],
 [1506,7597,15803,36228,136041],
] as const;
function range(value:number,min:number,max:number,label:string){
 if(!Number.isFinite(value)||value<min||value>max)throw Error('invalid '+label);
}
function interpolate(xs:readonly number[],ys:readonly number[],x:number){
 const i=xs.findIndex(v=>v>=x);
 if(i<0)return ys[ys.length-1];
 if(i===0)return ys[0];
 return ys[i-1]+(ys[i]-ys[i-1])*(x-xs[i-1])/(xs[i]-xs[i-1]);
}
// Initial suitability is an immutable career input, not the current match score.
// Aptitude is included in this budget exactly once.
export function personalAnnualXP(initialSuitability:number,aptitude:number,primaryPosition:string){
 getPositionAttributeProfile(primaryPosition);
 range(initialSuitability,1,99,'initial suitability');
 range(aptitude,1,99,'aptitude');
 if(!Number.isInteger(aptitude))throw Error('invalid aptitude');
 return interpolate(suitabilityKnots,budgets.map(row=>interpolate(aptitudeKnots,row,aptitude)),initialSuitability)
  *interpolate([45,65,85],[1.17,1.17,1],initialSuitability)
  *(primaryPosition==='GK'?PROGRESSION_BUDGET_FACTORS.goalkeeper:PROGRESSION_BUDGET_FACTORS.outfield);
}
export const GROWTH_SLOWDOWN_AGES=Object.freeze([26,27,28,29] as const);
export type GrowthSlowdownAge=(typeof GROWTH_SLOWDOWN_AGES)[number];
export const GROWTH_SLOWDOWN_BELL_WEIGHTS=Object.freeze({26:.20,27:.30,28:.30,29:.20} as const);
export const GROWTH_SLOWDOWN_SPAN_YEARS=6;
export const DEFAULT_GROWTH_SLOWDOWN_AGE:GrowthSlowdownAge=27;
export function selectGrowthSlowdownAge(unitDraw:number):GrowthSlowdownAge{
 if(!Number.isFinite(unitDraw)||unitDraw<0||unitDraw>=1)throw Error('invalid growth slowdown draw');
 if(unitDraw<.20)return 26;
 if(unitDraw<.50)return 27;
 if(unitDraw<.80)return 28;
 return 29;
}
function checkSlowdownAge(slowdownAge:number):asserts slowdownAge is GrowthSlowdownAge{
 if(!GROWTH_SLOWDOWN_AGES.includes(slowdownAge as GrowthSlowdownAge))throw Error('invalid growth slowdown age');
}
export function progressionAgeFactor(age:number,slowdownAge:GrowthSlowdownAge=DEFAULT_GROWTH_SLOWDOWN_AGE){
 range(age,16,40,'age');
 if(!Number.isInteger(age))throw Error('invalid age');
 checkSlowdownAge(slowdownAge);
 const z=Math.max(0,Math.min(1,(age-slowdownAge)/GROWTH_SLOWDOWN_SPAN_YEARS));
 return 1.12*Math.exp(-0.04498069916326133*(age-16))*(1-z)**4*(1+4*z+10*z*z);
}
export const PROGRESSION_AGE_MULTIPLIER_SETS:Readonly<Record<GrowthSlowdownAge,readonly number[]>>=Object.freeze({
 26:Object.freeze(Array.from({length:25},(_,i)=>progressionAgeFactor(16+i,26))),
 27:Object.freeze(Array.from({length:25},(_,i)=>progressionAgeFactor(16+i,27))),
 28:Object.freeze(Array.from({length:25},(_,i)=>progressionAgeFactor(16+i,28))),
 29:Object.freeze(Array.from({length:25},(_,i)=>progressionAgeFactor(16+i,29))),
});
const LAST_POINTS_FROM=93,LAST_POINTS_GROWTH=1.2;
const baseThresholdXP=(attribute:number)=>{
 const x=(attribute-1)/97;
 return 1.22*(500+260*x+1000*x**5+8240*x**18)+80000*x**64;
};
export function referenceThresholdXP(attribute:number){
 range(attribute,1,98,'attribute threshold');
 if(!Number.isInteger(attribute))throw Error('invalid attribute threshold');
 // One common curve for every attribute: no role penalty or suitability cap.
 if(attribute<=LAST_POINTS_FROM)return baseThresholdXP(attribute);
 // The last points keep getting harder, each step 1.2 times the previous one, so 98 and 99 stay very rare but reachable.
 const top=baseThresholdXP(LAST_POINTS_FROM),step=top-baseThresholdXP(LAST_POINTS_FROM-1),n=attribute-LAST_POINTS_FROM;
 return top+step*LAST_POINTS_GROWTH*(LAST_POINTS_GROWTH**n-1)/(LAST_POINTS_GROWTH-1);
}
export function createNumericalProgressionRuleset(){
 // Retain the existing backend fixed-point denomination; do not reinterpret
 // stored units or replace existing rulesets. Quantization can differ from
 // standalone simulator (which uses 10,000 internal units per displayed XP).
 const thresholds:number[]=[];
 for(let a=1;a<=98;a++){
  const n=Math.round(referenceThresholdXP(a)*XP_UNITS_PER_XP);
  const i=thresholds.length;
  thresholds.push(i>=2?Math.max(n,2*thresholds[i-1]-thresholds[i-2]):n);
 }
 return createProgressionRuleset(PROGRESSION_RULESET_VERSION,thresholds,THRESHOLD_VARIATION_BPS);
}
export function seasonProgressionBudgets(initialSuitability:number,aptitude:number,age:number,primaryPosition:string,slowdownAge:GrowthSlowdownAge=DEFAULT_GROWTH_SLOWDOWN_AGE){
 const total=Math.round(personalAnnualXP(initialSuitability,aptitude,primaryPosition)*progressionAgeFactor(age,slowdownAge)*XP_UNITS_PER_XP);
 const natural=Math.round(total*.4),training=Math.round(total*.3);
 return Object.freeze({total,natural,training,sporting:total-natural-training});
}
// Calibration reference only. Official rating scale/evidence remains #922/#967.
// This helper does not infer a played role or admit any match.
export function sportingReferenceFactors(player:number,opponent:number,rating:number,minutes:number){
 range(player,1,99,'player suitability');range(opponent,1,99,'opponent suitability');
 range(rating,1,10,'rating');
 if(!Number.isFinite(minutes)||minutes<0)throw Error('invalid minutes');
 const d=rating-6;
 const ratingFactor=d>=0?1+.03*d+.01*d*d:1-.06*Math.abs(d)-.02*d*d;
 const gap=opponent-player;
 const severity=.35+1.45*((player-1)/98)**3;
 const opponentFactor=gap>=0?1+.15*Math.tanh(gap/40):
  1-Math.min(.98,severity*.98*Math.expm1(-gap/60)/Math.expm1(50/60));
 const combined=ratingFactor*opponentFactor;
 return Object.freeze({attendance:.1,appearance:minutes>0?.2*combined:0,minutes:minutes>0?.7*(minutes/88)**.8*combined:0,ratingFactor,opponentFactor});
}
