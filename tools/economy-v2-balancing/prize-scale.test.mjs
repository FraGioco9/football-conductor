import test from 'node:test';
import assert from 'node:assert/strict';
import {PRIZES_ROUND,PRIZES_TENS} from './forward-calibration.mjs';

// #1231: prizes are fixed round amounts, so each one must already be on the approved scale.
for(const [name,prizes] of Object.entries({baseline:PRIZES_ROUND,'under test':PRIZES_TENS}))test('every prize is on the $CC scale: '+name,()=>{
 const {d1,d2,cups}=prizes,amounts=[d1.floor,...d1.rank,d2.floor,...d2.rank];
 for(const cup of Object.values(cups))amounts.push(cup.match,cup.match/2n,...cup.band);
 assert.equal(amounts.length,50);
 const total=x=>x.rank.reduce((a,b)=>a+b,0n);
 assert.equal(total(d1),500_000_000n);assert.equal(total(d2),50_000_000n);
 assert.equal(d1.rank.at(-1),d1.floor);assert.equal(d2.rank.at(-1),d2.floor);
 assert.deepEqual(amounts.filter(x=>!globalThis.ECOV2.onScale(x)),[]);
});
