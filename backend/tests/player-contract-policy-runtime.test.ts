import {describe,expect,it} from 'vitest';
import {rawDestinationSalaryReferenceBaseCc,rawPlayerMarketValueBaseCc} from '../src/player-market-value.mjs';
import {ATTRIBUTES} from '../src/players-generator-core.mjs';
import {salaryBounds,validAnnualSalary,contractEnd,accruedSalary,earnedBetween,promotionSalary,
 canAffordNextPayday,clubMayRecruit,offerExpiresAt} from '../src/player-contract-policy.ts';
describe('#777 contract policy (inert)',()=>{
 it('applies division floor, 200% ceiling and exact 125% AI demand',()=>{
  expect(salaryBounds(1,0)).toEqual({minimum:40000,reference:40000,maximum:80000,aiDemand:50000});
  const b=salaryBounds(2,100010);
  expect(b).toEqual({minimum:20000,reference:101000,maximum:202000,aiDemand:127000});
  for(const v of [19,20,101,126,128,202,203,20.5,NaN])expect(validAnnualSalary(v,b)).toBe(false);
  expect(validAnnualSalary(127000,b)).toBe(true);
  expect(()=>salaryBounds(1,NaN)).toThrow();
  expect(()=>salaryBounds(2,-1)).toThrow();
 });
 it('uses the current partial season as first, and reconciles cumulative rounding',()=>{
  expect(contractEnd({season:2,day:29},3)).toEqual({season:4,day:56});
  expect(()=>contractEnd({season:2,day:57},1)).toThrow();
  expect(()=>contractEnd({season:2,day:1},4)).toThrow();
  expect(accruedSalary(101,28)).toBe(50);
  expect(earnedBetween(101,0,28)+earnedBetween(101,28,56)).toBe(101);
  expect(earnedBetween(101,0,12)+earnedBetween(101,12,28)+earnedBetween(101,28,56)).toBe(101);
  expect(()=>earnedBetween(101,28,12)).toThrow();
  expect(promotionSalary(20000,1)).toBe(40000);
  expect(promotionSalary(250000,2)).toBe(250000);
 });
 it('requires next-payday affordability and no arrears',()=>{
  const f={uncommittedCash:100,uncreditedGuaranteedParticipation:200,committedUncoveredWages:250,arrears:0,newDue:50};
  expect(canAffordNextPayday(f)).toBe(true);
  expect(canAffordNextPayday({...f,newDue:51})).toBe(false);
  expect(canAffordNextPayday({...f,arrears:1})).toBe(false);
  expect(()=>canAffordNextPayday({...f,uncommittedCash:-1})).toThrow();
 });
 it('blocks AI external recruitment',()=>{
  expect(clubMayRecruit('free-agent','ai')).toBe(false);
  expect(clubMayRecruit('transfer','ai')).toBe(false);
  expect(clubMayRecruit('renewal','ai')).toBe(true);
  expect(clubMayRecruit('own-academy','ai')).toBe(true);
  expect(clubMayRecruit('free-agent','human')).toBe(true);
  expect(offerExpiresAt(1000)).toBe(604801000);
 });
});

it('computes destination annual salary without substituting career value or rounding the raw reference',()=>{
 const player={age:18,career_status:'active',primary_position:'CM',secondary_positions:[],attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,60]))};
 const raw=rawDestinationSalaryReferenceBaseCc(player,10000000)!;
 expect(raw).toBeGreaterThan(0);
 expect(rawDestinationSalaryReferenceBaseCc(player,40000000)).toBeCloseTo(raw*2,10);
 expect(rawDestinationSalaryReferenceBaseCc(player,2500000)).toBeCloseTo(raw/2,10);
 expect(rawPlayerMarketValueBaseCc(player)).not.toBe(raw);
 expect(rawDestinationSalaryReferenceBaseCc({...player,career_status:'retired'},10000000)).toBeNull();
 expect(rawDestinationSalaryReferenceBaseCc(player,0)).toBeNull();
 expect(rawDestinationSalaryReferenceBaseCc(player,NaN)).toBeNull();
 expect(salaryBounds(1,raw).aiDemand).toBe(75000);
});
