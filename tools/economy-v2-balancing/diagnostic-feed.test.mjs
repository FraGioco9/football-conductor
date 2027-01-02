import test from 'node:test';
import assert from 'node:assert/strict';
import {tagDiagnosticOutcome,validateDiagnosticOutcome,LINEUP_XP_MODE,LINEUP_XP_POLICY} from './diagnostic-feed.mjs';
const fixture={scope:'synthetic-CC-only',id:'f',home:'h',away:'a',mode:'regulation'};
const base={scope:fixture.scope,fixtureId:fixture.id,official:false,kind:'played-outcome-only',regulation:[2,1],score:[2,1],winner:'h',extraTime:null,penalties:null,ordinarySporting:{status:'BLOCKED',reason:'A3 deferred'}};
test('diagnostic league result is nonofficial and has only records the lineup XP policy without match minutes',()=>{
 const r=tagDiagnosticOutcome(fixture,base);
 assert.equal(r.diagnosticMode,LINEUP_XP_MODE);assert.equal(r.ordinarySportingXP,LINEUP_XP_POLICY);
 assert.equal(r.individualAppearances,null);assert.equal(r.playedMinutes,null);
 assert.deepEqual(validateDiagnosticOutcome(fixture,r),{advance:null,doubleElimination:false});
 assert.throws(()=>validateDiagnosticOutcome(fixture,base),/diagnostic isolation/);
 assert.throws(()=>validateDiagnosticOutcome(fixture,{...r,playedMinutes:90}),/diagnostic isolation/);
 assert.throws(()=>tagDiagnosticOutcome(fixture,{...base,official:true}),/authority/);
});
test('diagnostic second leg uses aggregate score, extra time and penalties consistently',()=>{
 const f={...fixture,mode:'second-leg',firstLegHomeGoals:2,firstLegAwayGoals:1};
 const r=tagDiagnosticOutcome(f,{...base,extraTime:[0,0],penalties:[3,4],winner:'a'});
 assert.equal(r.advance,'a');
 assert.throws(()=>tagDiagnosticOutcome(f,{...base,extraTime:[0,0],penalties:null}),/penalties/);
 assert.throws(()=>tagDiagnosticOutcome(f,{...base,extraTime:[1,0],score:[2,1]}),/score reconciliation/);
});
test('regulation and first leg cannot manufacture knockout advancement',()=>{
 const f={...fixture,mode:'first-leg'};
 const r=tagDiagnosticOutcome(f,base);assert.equal(r.advance,null);
 assert.throws(()=>validateDiagnosticOutcome(f,{...r,advance:'h'}),/advance reconciliation/);
 assert.throws(()=>tagDiagnosticOutcome(f,{...base,extraTime:[0,0]}),/unexpected extra time/);
});
