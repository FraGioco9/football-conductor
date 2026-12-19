import test from 'node:test';
import assert from 'node:assert/strict';
import {tagDiagnosticOutcome,validateDiagnosticOutcome,MODE} from './diagnostic-feed.mjs';
const fixture={scope:'synthetic-CC-only',id:'f',home:'h',away:'a',mode:'regulation'};
const base={scope:fixture.scope,fixtureId:fixture.id,official:false,kind:'played-outcome-only',regulation:[2,1],score:[2,1],winner:'h',extraTime:null,penalties:null,ordinarySporting:{status:'BLOCKED',reason:'A3 deferred'}};
test('diagnostic league result is nonofficial and has no ordinary XP or minutes',()=>{
 const r=tagDiagnosticOutcome(fixture,base);
 assert.equal(r.diagnosticMode,MODE);assert.equal(r.ordinarySportingXP,'NOT_MODELLED');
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

test('512 fixed existing outcome generator witnesses replay exactly with diagnostic isolation',async()=>{
 await import('../economy-v2-standalone/config.js');
 await import('../economy-v2-standalone/core.js');
 await import('../economy-v2-standalone/domain.js');
 const E=globalThis.ECOV2_EXT;
 let count=0,et=0,pens=0,draws=0;
 const {createHash}=await import('node:crypto');
 for(const seed of [52841542,3943702941,1268400334,1100082976])
  for(const mode of ['regulation','first-leg','second-leg','single-knockout'])
   for(let i=0;i<32;i++){
    const f={scope:'synthetic-CC-only',id:'diagnostic-witness-'+mode+'-'+i,home:'h',away:'a',mode,neutral:i%2===0,
     sealVerified:true,sealDigest:createHash('sha256').update(mode+':'+i).digest('hex'),homeEligible:11,awayEligible:11,
     homeXI:Array.from({length:11},(_,j)=>({id:'h'+j,registered:true,available:true,affiliationVerified:true,strength:60+i%25})),
     awayXI:Array.from({length:11},(_,j)=>({id:'a'+j,registered:true,available:true,affiliationVerified:true,strength:60+(i*3)%25})),
     firstLegHomeGoals:i%3,firstLegAwayGoals:(i+1)%3};
    const result=await E.outcomeOnly(seed,f),tagged=tagDiagnosticOutcome(f,result);
    validateDiagnosticOutcome(f,tagged);
    assert.deepEqual(await E.outcomeOnly(seed,f),result);
    assert.equal(tagged.playedMinutes,null);assert.equal(tagged.individualAppearances,null);
    assert.equal(tagged.ordinarySportingXP,'NOT_MODELLED');
    count++;et+=Number(tagged.extraTime!==null);pens+=Number(tagged.penalties!==null);draws+=Number(tagged.winner===null);
   }
 assert.deepEqual({count,et,pens,draws},{count:512,et:54,pens:27,draws:52});
});
