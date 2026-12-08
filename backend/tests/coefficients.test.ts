import {describe,it,expect} from 'vitest';
import {domesticUnits,internationalUnits,countryUnits,weightedUnits,compareUnits,compareRanked} from '../src/domain/qualification/coefficients.ts';
const f=(n:number)=>({numerator:BigInt(n),denominator:1n});
describe('COEF arithmetic',()=>{
 it('uses exact domestic endpoints and equal boundary',()=>{
  expect([domesticUnits(1,1),domesticUnits(1,16),domesticUnits(2,1),domesticUnits(2,16)]).toEqual([3000,1500,1500,0]);
  expect(domesticUnits(1,2)).toBe(2900);
  expect(()=>domesticUnits(1,17)).toThrow();
 });
 it('applies cumulative bonuses, direct compensation and competition scale',()=>{
  expect(internationalUnits('int-1',0,0,2,true)).toBe(180);
  expect(internationalUnits('int-1',2,0,2,false)).toBe(180);
  expect(internationalUnits('int-2',2,0,2,false)).toBe(90);
  expect(internationalUnits('int-1',13,0,5,false)).toBe(1260);
 });
 it('averages all participants exactly',()=>{
  expect(countryUnits([30,15,0])).toEqual({numerator:45n,denominator:3n});
  expect(()=>countryUnits([])).toThrow();
 });
 it('normalizes short windows and decays inactive seasons',()=>{
  expect(compareUnits(weightedUnits([f(60),f(30)]),{numerator:510n,denominator:11n})).toBe(0);
  expect(compareUnits(weightedUnits([f(0),f(2400),f(2400),f(2400),f(2400)]),f(1680))).toBe(0);
  expect(compareUnits(weightedUnits([f(60)]),f(60))).toBe(0);
 });
 it('breaks exact ties by recent results then stable ID',()=>{
  expect(compareRanked({id:'z',seasons:[f(5),f(0)]},{id:'a',seasons:[f(0),f(6)]})).toBe(-1);
  expect(compareRanked({id:'a',seasons:[f(5)]},{id:'z',seasons:[f(5)]})).toBe(-1);
 });
});
