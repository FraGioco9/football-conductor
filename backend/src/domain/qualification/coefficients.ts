/** COEF-01–16: pure arithmetic, independent of persistence and sporting consumers.
 * Domestic and international scores use integer thirtieths of a point.
 * The caller must supply verified sporting evidence and explicit inactive zeros.
 */
export const COEFFICIENT_VERSION = 'coef-v1';
export const POINT_SCALE = 30;
const weights = [6,5,4,3,2] as const;
export function domesticUnits(tier:1|2,rank:number):number {
 if((tier!==1&&tier!==2)||!Number.isInteger(rank)||rank<1||rank>16) throw new RangeError('invalid domestic placement');
 return (tier===1?3000:1500)-100*(rank-1);
}
export function internationalUnits(competition:'int-1'|'int-2',wins:number,draws:number,stage:0|1|2|3|4|5,directQuarterfinal:boolean):number {
 if((competition!=='int-1'&&competition!=='int-2')||![wins,draws].every(v=>Number.isSafeInteger(v)&&v>=0)||!Number.isSafeInteger(wins+draws)||!Number.isInteger(stage)||stage<0||stage>5||(directQuarterfinal&&stage<2)) throw new RangeError('invalid international evidence');
 const points=2*wins+draws+[0,1,2,4,8,16][stage]+(directQuarterfinal?4:0);
 const units=points*(competition==='int-1'?30:15);
 if(!Number.isSafeInteger(units)) throw new RangeError('invalid international score');
 return units;
}
export interface Fraction { numerator:bigint; denominator:bigint }
export function clubUnits(domestic:number,international:number):Fraction {
 // Sovereign maximum: 13 wins and 16 champion points, or 11 wins plus
 // 4 direct-quarterfinal points and 16 champion points.
 const internationalMax=42n;
 const domesticMax=100n;
 return {
  numerator:2n*BigInt(domestic)*internationalMax+BigInt(international)*domesticMax,
  denominator:3n*internationalMax,
 };
}
export function countryUnits(participants:readonly number[]):Fraction {
 if(!participants.length||participants.some(v=>!Number.isSafeInteger(v)||v<0)) throw new RangeError('invalid country participants');
 return {numerator:participants.reduce((sum,v)=>sum+BigInt(v),0n),denominator:BigInt(participants.length)};
}
export function weightedUnits(newestFirst:readonly Fraction[]):Fraction {
 if(newestFirst.length<1||newestFirst.length>5) throw new RangeError('invalid season window');
 let numerator=0n,denominator=1n,totalWeight=0n;
 newestFirst.forEach((v,i)=>{
  if(v.numerator<0n||v.denominator<=0n) throw new RangeError('invalid seasonal score');
  const w=BigInt(weights[i]);
  numerator=numerator*v.denominator+v.numerator*w*denominator;
  denominator*=v.denominator;
  totalWeight+=w;
 });
 return {numerator,denominator:denominator*totalWeight};
}
export function compareUnits(a:Fraction,b:Fraction):number {
 const delta=a.numerator*b.denominator-b.numerator*a.denominator;
 return delta>0n?-1:delta<0n?1:0;
}
export function compareRanked(a:{id:string;seasons:readonly Fraction[]},b:{id:string;seasons:readonly Fraction[]}):number {
 if(a.seasons.length!==b.seasons.length) throw new RangeError('inconsistent season windows');
 const total=compareUnits(weightedUnits(a.seasons),weightedUnits(b.seasons));
 if(total)return total;
 for(let i=0;i<a.seasons.length;i++){const c=compareUnits(a.seasons[i],b.seasons[i]);if(c)return c}
 return a.id<b.id?-1:a.id>b.id?1:0;
}
