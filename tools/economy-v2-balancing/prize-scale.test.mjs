import test from 'node:test';
import assert from 'node:assert/strict';
import {PRIZES_ROUND} from './forward-calibration.mjs';

// #1231: prizes are fixed round amounts, so each one must already be on the approved scale.
test('every baseline prize is on the $CC scale',()=>{
 const {d1,d2,cups}=PRIZES_ROUND,amounts=[d1.floor,...d1.rank,d2.floor,...d2.rank];
 for(const cup of Object.values(cups))amounts.push(cup.match,cup.match/2n,...cup.band);
 assert.equal(amounts.length,50);
 assert.deepEqual(amounts.filter(x=>!globalThis.ECOV2.onScale(x)),[]);
});
