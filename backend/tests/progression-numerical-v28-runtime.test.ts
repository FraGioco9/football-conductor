import {expect,it} from 'vitest';
import {XP_UNITS_PER_XP} from '../src/domain/progression/attribute-xp.ts';
import {createV28Ruleset,v28PersonalAnnualXP,v28AgeFactor,v28SeasonBudgets,v28SportingReferenceFactors,v28ThresholdXP,V28_VERSION} from '../src/domain/progression/numerical-v28.ts';

it('keeps the approved global convex thresholds and explicit 30% variation',()=>{
 const r=createV28Ruleset();
 expect(r.version).toBe(V28_VERSION);
 expect(r.variationBps).toBe(3000);
 expect(r.referenceThresholds).toHaveLength(98);
 expect(r.referenceThresholds[0]).toBe(500*XP_UNITS_PER_XP);
 expect(r.referenceThresholds[97]).toBe(10000*XP_UNITS_PER_XP);
 for(let i=2;i<98;i++)expect(r.referenceThresholds[i]-r.referenceThresholds[i-1]).toBeGreaterThanOrEqual(r.referenceThresholds[i-1]-r.referenceThresholds[i-2]);
 expect(()=>v28ThresholdXP(99)).toThrow();
});
it('interpolates the personal budget and applies age only once',()=>{
 expect(v28PersonalAnnualXP(65,47)).toBeCloseTo(9340.11,8);
 expect(v28PersonalAnnualXP(85,99)).toBe(136041);
 expect(v28PersonalAnnualXP(99,99)).toBe(136041);
 expect(v28PersonalAnnualXP(70,47)).toBeCloseTo((7983+9021)/2*1.1275,8);
 expect(v28AgeFactor(16)).toBe(1.12);
 expect(v28AgeFactor(32)).toBeGreaterThan(0);
 expect(v28AgeFactor(35)).toBe(0);
 expect(v28AgeFactor(40)).toBe(0);
 for(let age=16;age<=40;age++){
  const b=v28SeasonBudgets(85,99,age);
  expect(b.natural+b.training+b.sporting).toBe(b.total);
  expect(Number.isSafeInteger(b.total)).toBe(true);
  if(age>16)expect(b.total).toBeLessThanOrEqual(v28SeasonBudgets(85,99,age-1).total);
 }
 expect(v28SeasonBudgets(65,47,35)).toEqual({total:0,natural:0,training:0,sporting:0});
 expect(()=>v28PersonalAnnualXP(65,47.5)).toThrow();
});
it('preserves the neutral sporting split and separates bench attendance from play',()=>{
 const neutral=v28SportingReferenceFactors(65,65,6,88);
 expect([neutral.attendance,neutral.appearance,neutral.minutes]).toEqual([.1,.2,.7]);
 const bench=v28SportingReferenceFactors(85,45,4,0);
 expect([bench.attendance,bench.appearance,bench.minutes]).toEqual([.1,0,0]);
 const weak=v28SportingReferenceFactors(85,45,4,88);
 expect(weak.attendance).toBe(.1);
 expect(weak.appearance+weak.minutes).toBeLessThan(.9);
 const short=v28SportingReferenceFactors(65,65,6,10);
 expect(short.minutes).toBeLessThan(neutral.minutes);
 expect(v28SportingReferenceFactors(65,65,6,120).minutes).toBeGreaterThan(neutral.minutes);
 expect(()=>v28SportingReferenceFactors(65,65,6,-1)).toThrow();
});
