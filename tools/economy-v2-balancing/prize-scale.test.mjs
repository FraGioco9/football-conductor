import test from 'node:test';
import assert from 'node:assert/strict';
import '../economy-v2-standalone/config.js';
import '../economy-v2-standalone/core.js';

const C=globalThis.ECOV2;
test('approved prizes are on the CC scale and account for annual issuance',()=>{
 const {domestic,cups,annualEmissionMax}=C.config.economy;
 for(const rows of Object.values(domestic))assert.ok(rows.every(n=>C.onScale(BigInt(n))));
 for(const {match,bands} of Object.values(cups)){
  assert.ok([match,match/2,...bands].every(n=>C.onScale(BigInt(n))));
 }
 const leagues=Object.values(domestic).flat().reduce((a,b)=>a+b,0);
 assert.equal(8*leagues+Object.values(cups).reduce((sum,cup)=>sum+cup.pool,0),annualEmissionMax);
 assert.equal(annualEmissionMax,4_880_000_000);
});
