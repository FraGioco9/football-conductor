import test from 'node:test';
import assert from 'node:assert/strict';
import {recalibratedBase,requestOn} from './forward-calibration.mjs';

const C=globalThis.ECOV2;
const annual=(suitability,rest={})=>requestOn(recalibratedBase,{suitability:String(suitability),factor:'1',term:1,kind:'free',age:25,...rest});

test('the fixed points hold and 45 asks less than 50',()=>{
 assert.equal(annual(45),17_750n);assert.equal(annual(30),17_750n);assert.equal(annual(50),20_000n);assert.equal(annual(99),25_000_000n);
});

test('every thousandth of a point from 45 to 99 has a request: on the scale, never falling, never above C1',()=>{
 let last={n:0n,d:1n},rounded=0n;
 for(let i=45_000;i<=99_000;i++){
  const s=(i/1000).toFixed(3),x=recalibratedBase(s),q=annual(s);
  assert.ok(i===45_000||x.n*last.d>last.n*x.d,'exact value rises at '+s);
  assert.ok(q>=rounded&&C.onScale(q)&&q<=C.salaryRequest({suitability:s,factor:'1',term:1,kind:'free',age:25}),'rounded value at '+s);
  last=x;rounded=q;
 }
});

test('on the C1 base the request is the C1 request, for every kind, term and factor',()=>{
 for(const kind of ['academy','renewal','transfer','free','genesis'])for(const term of kind==='academy'?[3]:kind==='genesis'?[1,2,3]:[1,2,3,4,5])
  for(const factor of ['0.85','1','1.037','1.15'])for(const suitability of ['38.2','45','50','61.337','74.9','88.123','99'])for(const previous of [0n,123_456n,9_000_001n]){
   const request={suitability,factor,term,kind,previous,age:25};
   assert.equal(requestOn(C.salaryBase,request),C.salaryRequest(request));
  }
});
