import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {domesticUnits,internationalUnits,countryUnits,weightedUnits,compareUnits,compareRanked} from '../src/domain/qualification/coefficients.ts';
const f=(n:number)=>({numerator:BigInt(n),denominator:1n});
describe('COEF arithmetic',()=>{
 it('uses exact domestic endpoints and equal boundary',()=>{
  assert.deepEqual([domesticUnits(1,1),domesticUnits(1,16),domesticUnits(2,1),domesticUnits(2,16)],[3000,1500,1500,0]);
  assert.equal(domesticUnits(1,2),2900);
  assert.throws(()=>domesticUnits(1,17));
 });
 it('applies cumulative bonuses, direct compensation and competition scale',()=>{
  assert.equal(internationalUnits('int-1',0,0,2,true),180);
  assert.equal(internationalUnits('int-1',2,0,2,false),180);
  assert.equal(internationalUnits('int-2',2,0,2,false),90);
  assert.equal(internationalUnits('int-1',13,0,5,false),1260);
 });
 it('averages all participants exactly',()=>{
  assert.deepEqual(countryUnits([30,15,0]),{numerator:45n,denominator:3n});
  assert.throws(()=>countryUnits([]));
 });
 it('normalizes short windows and decays inactive seasons',()=>{
  assert.equal(compareUnits(weightedUnits([f(60),f(30)]),{numerator:510n,denominator:11n}),0);
  assert.equal(compareUnits(weightedUnits([f(0),f(2400),f(2400),f(2400),f(2400)]),f(1680)),0);
  assert.equal(compareUnits(weightedUnits([f(60)]),f(60)),0);
 });
 it('breaks exact ties by recent results then stable ID',()=>{
  assert.equal(compareRanked({id:'z',seasons:[f(5),f(0)]},{id:'a',seasons:[f(0),f(6)]}),-1);
  assert.equal(compareRanked({id:'a',seasons:[f(5)]},{id:'z',seasons:[f(5)]}),-1);
 });
});
