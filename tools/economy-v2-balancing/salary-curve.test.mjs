import test from 'node:test';
import assert from 'node:assert/strict';
import '../economy-v2-standalone/config.js';
import '../economy-v2-standalone/core.js';

const C=globalThis.ECOV2;
const annual=(suitability,rest={})=>C.salaryRequest({suitability:String(suitability),factor:'1',term:1,kind:'free',age:25,...rest});

test('one-season salary requests match the approved anchors',()=>{
 const anchors=[[30,17750],[45,17750],[50,20000],[60,25000],[70,76000],[80,730000],[85,2050000],[90,5300000],[95,12750000],[99,25000000]];
 for(const [ability,amount] of anchors)assert.equal(annual(ability),BigInt(amount),String(ability));
});

test('every thousandth of a point from 45 to 99 increases the base and never lowers the rounded request',()=>{
 let last={n:0n,d:1n},rounded=0n;
 for(let i=45_000;i<=99_000;i++){
  const s=(i/1000).toFixed(3),x=C.salaryBase(s),q=annual(s);
  assert.ok(x.n*last.d>last.n*x.d,'exact value rises at '+s);
  assert.ok(q>=rounded&&C.onScale(q),'rounded value at '+s);
  last=x;rounded=q;
 }
});

test('approved salary modifiers apply before rounding and honor the renewal floor',()=>{
 assert.equal(annual(50,{factor:'1.15',term:3,kind:'genesis'}),25500n);
 assert.equal(annual(50,{term:3,kind:'academy'}),13250n);
 assert.equal(annual(50,{kind:'renewal',previous:123456n}),123456n);
 assert.equal(annual(50,{kind:'transfer',previous:123456n}),123456n);
});
