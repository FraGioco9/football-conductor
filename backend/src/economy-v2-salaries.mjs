import {calculatePositionSuitability, seededRandom} from './players-generator-core.mjs';

export const ECONOMY_V2_SALARY_POLICY = 'contract-economy-v2-v1';
const scales = [[25000n,250n],[50000n,500n],[100000n,1000n],[250000n,2500n],
 [500000n,5000n],[1000000n,10000n],[5000000n,50000n],[10000000n,100000n],
 [25000000n,250000n],[50000000n,500000n],[1000000000n,1000000n]];

/** Phase C salary curve, with the term and seasonal factor before half-up rounding. */
export function economyV2SalaryRequest(suitability, term, factorPpm, effectivePreviousSalary=null) {
 if (!Number.isFinite(suitability) || suitability < 1 || suitability > 99 ||
     !(effectivePreviousSalary===null?[1,2,3]:[1,2,3,4,5]).includes(term) || !Number.isSafeInteger(factorPpm) ||
     factorPpm < 850000 || factorPpm > 1150000 || (effectivePreviousSalary!==null &&
      (!Number.isSafeInteger(effectivePreviousSalary) || effectivePreviousSalary<1))) throw new RangeError('invalid_economy_v2_salary');
 const [whole, fraction=''] = String(suitability).split('.');
 const unit = 10n ** BigInt(fraction.length);
 const rating = BigInt(whole + fraction);
 const above = baseline => rating > BigInt(baseline)*unit ? rating-BigInt(baseline)*unit : 0n;
 const x = above(45), width = 54n*unit, widthPower = width**8n;
 const base = 20000n*widthPower + 27000n*x*width**7n + 24953000n*x**8n;
 const adjustment = (49n*unit)**8n;
 let amount = base*(8n*adjustment + above(50)**8n)*BigInt(factorPpm)*BigInt([100,105,110,120,130][term-1]);
 let denominator = widthPower*9n*adjustment*1000000n*100n;
 if(effectivePreviousSalary!==null){
  amount*=9n;
  denominator*=10n;
 }
 const step = scales.find(([upper]) => amount < upper*denominator)?.[1] ?? 10000000n;
 const rounded=Number(((2n*amount + denominator*step)/(2n*denominator*step))*step);
 return Math.max(effectivePreviousSalary??0,rounded);
}

function playerSalary(player,term,seed,previousSalary=null) {
 const suitability = calculatePositionSuitability(player.attributes, player.primary_position, '70-30');
 const factorPpm = 850000 + Math.floor(seededRandom(seed)()*300001);
 return economyV2SalaryRequest(suitability,term,factorPpm,previousSalary);
}

export function economyV2OpeningSalary(player,term,runKey,playerId) {
 return playerSalary(player,term,'opening-salary:'+runKey+':'+playerId);
}

export function economyV2RenewalSalary(player,term,generation,season,playerId,previousSalary) {
 return playerSalary(player,term,'renewal-salary:'+generation+':'+season+':'+playerId,previousSalary);
}
