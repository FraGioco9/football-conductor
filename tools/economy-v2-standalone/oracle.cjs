// Independent arithmetic reference, NOT imported by the production core.
"use strict";
function rounded(n,d){if(n<0n||d<=0n)throw Error("domain");let q=n/d;return q+(n%d>=((d+1n)/2n)?1n:0n);}
function reserve(c,h,a,b,g,j){let r=0n;for(const x of [a-g,a+b-g-j])if(x>r)r=x;return {r,spend:c-h-r>0n?c-h-r:0n};}
function payroll(w,days,share){return {numerator:w*BigInt(days)*BigInt(share),denominator:1100n};}
function positionWeights(){let r=[];for(let p=1;p<=16;p++){let w=1n;for(let t=0;t<6;t++)w*=BigInt(17-p);r.push(w);}return r;}
function cumulative(budget,day){return budget*BigInt(day)/55n;}
module.exports={rounded,reserve,payroll,positionWeights,cumulative};

// Independent expected expressions for connected state-transition fixtures.
function exactWageShares(w,shares){return shares.map(k=>w*BigInt(k));}
function ownershipEnd(start,term){return start+term-1;}
function secondLegForfeit(firstWinnerGoals,firstLoserGoals){return firstLoserGoals>=firstWinnerGoals+3?firstLoserGoals-firstWinnerGoals+1:3;}
function wallet(before,issued,sinks){return before+issued-sinks;}
function bidBefore(a,b){const x=(a.offer-a.minimum)*b.minimum,y=(b.offer-b.minimum)*a.minimum;return x>y||x===y&&a.priority<b.priority;}
module.exports.exactWageShares=exactWageShares;
module.exports.ownershipEnd=ownershipEnd;
module.exports.secondLegForfeit=secondLegForfeit;
module.exports.wallet=wallet;
module.exports.bidBefore=bidBefore;

// Read the lowest unprotected cash balance reached in each ordered season.
function forecastCash(cash,held,seasons){
 let balance=cash-held;
 return seasons.map(flows=>{
  let lowest=balance;
  for(const delta of flows){
   balance+=delta;
   if(balance<lowest)lowest=balance;
  }
  return lowest;
 });
}
module.exports.forecastCash=forecastCash;

// Independent cubic rank apportionment, including integer residual ordering.
function positionRewards(pool){
 const weights=Array.from({length:16},(_,i)=>BigInt(16-i)**3n);
 const den=weights.reduce((a,b)=>a+b,0n);
 const out=weights.map(w=>pool*w/den),rem=weights.map(w=>pool*w%den);
 const order=weights.map((_,i)=>i).sort((a,b)=>rem[a]===rem[b]?a-b:rem[a]>rem[b]?-1:1);
 const missing=pool-out.reduce((a,b)=>a+b,0n);
 for(let i=0;i<Number(missing);i++)out[order[i]]++;
 return out;
}
module.exports.positionRewards=positionRewards;
