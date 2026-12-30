import {describe,expect,it} from 'vitest';
import {rawDestinationSalaryReferenceBaseCc,rawPlayerMarketValueBaseCc} from '../src/player-market-value.mjs';
import {ATTRIBUTES} from '../src/players-generator-core.mjs';
import {salaryBounds,validAnnualSalary,contractEnd,accruedSalary,earnedBetween,promotionSalary,
 canAffordNextPayday,clubMayRecruit,offerExpiresAt} from '../src/player-contract-policy.ts';
describe('#777 contract policy (inert)',()=>{
 it('applies division floor, 200% ceiling and exact 125% AI demand',()=>{
  expect(salaryBounds(1,0)).toEqual({minimum:40,reference:40,maximum:80,aiDemand:50});
  const b=salaryBounds(2,100.01);
  expect(b).toEqual({minimum:20,reference:101,maximum:202,aiDemand:127});
  for(const v of [19,20,101,126,128,202,203,20.5,NaN])expect(validAnnualSalary(v,b)).toBe(false);
  expect(validAnnualSalary(127,b)).toBe(true);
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
  expect(promotionSalary(20,1)).toBe(40);
  expect(promotionSalary(250,2)).toBe(250);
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
 const raw=rawDestinationSalaryReferenceBaseCc(player,10000)!;
 expect(raw).toBeGreaterThan(0);
 expect(rawDestinationSalaryReferenceBaseCc(player,40000)).toBeCloseTo(raw*2,10);
 expect(rawDestinationSalaryReferenceBaseCc(player,2500)).toBeCloseTo(raw/2,10);
 expect(rawPlayerMarketValueBaseCc(player)).not.toBe(raw);
 expect(rawDestinationSalaryReferenceBaseCc({...player,career_status:'retired'},10000)).toBeNull();
 expect(rawDestinationSalaryReferenceBaseCc(player,0)).toBeNull();
 expect(rawDestinationSalaryReferenceBaseCc(player,NaN)).toBeNull();
 expect(salaryBounds(1,raw).aiDemand).toBe(Math.ceil(Math.max(40,Math.ceil(raw))*1.25));
});
