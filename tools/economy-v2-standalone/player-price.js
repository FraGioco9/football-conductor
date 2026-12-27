/* ECOV2 player price calculator — draft/HOLD, not part of the frozen C1 parameters.
 * Pure and deterministic: public inputs only (age, role suitabilities), no I/O. */
(function(root){
"use strict";
// Draft calibration. Change only here; the page, the forward engine and the tests read it.
const PRICE=Object.freeze({
 version:"player-price-draft-2",
 // Price (CC) of a 16-year-old by best-role suitability: the C1 Academy cost at each
 // tier's middle suitability. Geometric between points and beyond the two ends.
 anchors:Object.freeze([[55,750000],[65,2500000],[73,5000000],[79,10000000],[83.5,20000000]].map(Object.freeze)),
 // Weight of each following season against the previous one.
 seasonWeight:.85,
 // Expected yearly suitability growth from age 16, retirement hazard and versatility
 // weights: same values as backend/src/player-market-value.mjs.
 growth:Object.freeze([.7098,.6808,.651,.6267,.607,.5908,.5618,.5357,.515,.4878,.4666,.4284,.3716,.2786,.1782,.0922,.0403,.0171,.0059,.0023,.0008,.0006,0,0]),
 retirement:Object.freeze({33:.02,34:.05,35:.12,36:.25,37:.45,38:.7,39:.9,40:1}),
 versatility:Object.freeze([.05,.025,.0125,.0075,.005]),versatilityGap:10,
 // Half-width of the range: `young` at 16, down to `adult` from `adultAge` on.
 range:Object.freeze({young:.30,adult:.15,adultAge:25}),
});
const need=(c,msg)=>{if(!c)throw new Error(msg);};
const validAge=a=>need(Number.isInteger(a)&&a>=16&&a<=39,"age 16-39");
const validSkill=s=>need(Number.isFinite(s)&&s>=1&&s<=99,"suitability 1-99");
function anchorPrice(s){
 const a=PRICE.anchors;let i=0;
 while(i<a.length-2&&s>a[i+1][0])i++;
 const [x,p]=a[i],[y,q]=a[i+1];
 return p*(q/p)**((s-x)/(y-x));
}
const grown=(age,s)=>Math.min(99,s+(PRICE.growth[age-16]??0));
// Weighted value of the remaining career: each season counts for the suitability
// expected in it and for the chance of still playing.
function career(age,s){
 let total=0,weight=1;
 for(;age<40;age++){
  total+=weight*anchorPrice(s);s=grown(age,s);
  weight*=PRICE.seasonWeight*(1-(PRICE.retirement[age+1]??0));
 }
 return total;
}
function versatilityBonus(suitabilities){
 const x=[...suitabilities].sort((a,b)=>b-a);
 return PRICE.versatility.reduce((t,w,i)=>i+1<x.length?t+w*Math.max(0,1-(x[0]-x[i+1])/PRICE.versatilityGap):t,0);
}
// Same rule as backend/src/player-market-value-rounding.mjs: up to two significant digits.
function roundPlayerMarketValueBaseCc(raw){
 if(typeof raw!=='number'||!Number.isFinite(raw)||raw<0)return null;
 if(raw===0)return 0;
 if(raw>Number.MAX_SAFE_INTEGER)return null;
 let step=1;
 // Compare magnitudes directly, avoiding log10 at decimal boundaries.
 while(raw>=step*100)step*=10;
 const lower=Math.floor(raw/step)*step;
 // Compare the reconstructed multiple with the input, not a rounded quotient.
 const rounded=lower<raw?lower+step:lower;
 return Number.isSafeInteger(rounded)?rounded:null;
}
// Whole CC first, so floating-point noise never adds a step.
const round=v=>roundPlayerMarketValueBaseCc(Math.round(v));
/** Price of a sale between two limits: the amount on the approved $CC scale nearest to the
 * midpoint; null when it is outside the limits, because then no amount on the scale fits. */
function salePrice(floor,ceiling){
 const lo=Math.ceil(floor),hi=Math.floor(ceiling);if(lo>hi)return null;
 const price=Number(root.ECOV2.roundCc({n:BigInt(lo)+BigInt(hi),d:2n}));
 return price>=lo&&price<=hi?price:null;
}
/** suitabilities: one value per distinct role the player can cover, in any order. */
function playerPrice({age,suitabilities}){
 validAge(age);need(Array.isArray(suitabilities)&&suitabilities.length>0,"suitabilities");suitabilities.forEach(validSkill);
 const skill=Math.max(...suitabilities),bonus=versatilityBonus(suitabilities);
 const value=anchorPrice(skill)*career(age,skill)/career(16,skill)*(1+bonus);
 const r=PRICE.range,width=r.adult+(r.young-r.adult)*Math.max(0,(r.adultAge-age)/(r.adultAge-16));
 return Object.freeze({value:round(value),low:round(value*(1-width)),high:round(value*(1+width)),skill,bonus,width});
}
/** Expected player after some seasons: null once past the last playing age. */
function expectedLater({age,suitabilities},seasons){
 validAge(age);suitabilities.forEach(validSkill);let x=[...suitabilities];
 for(let k=0;k<seasons;k++){x=x.map(s=>grown(age,s));if(++age>39)return null;}
 return {age,suitabilities:x};
}
root.ECOV2_PRICE=Object.freeze({config:PRICE,playerPrice,expectedLater,versatilityBonus,salePrice});
})(globalThis);
