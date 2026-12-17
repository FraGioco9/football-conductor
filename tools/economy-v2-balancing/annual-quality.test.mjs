import test from 'node:test';
import assert from 'node:assert/strict';
import {ATTRIBUTES} from '../../backend/src/players-generator-core.mjs';
import {summarizeAnnualRosters,captureAnnualQuality} from './annual-quality.mjs';
function fixture(){
 const clubs=Array.from({length:320},(_,i)=>({id:'c'+i,active:i<256,status:i%5,division:i<128?1:2,management:'AI'}));
 const player=(id,club,score,age,registered=true,available=true)=>({id,active:true,sportingClub:club,owner:club,age,primaryRole:'ST',registered,available,attributes:Object.fromEntries(ATTRIBUTES.map(k=>[k,score]))});
 const players=Array.from({length:12},(_,i)=>player('p'+i,'c0',60+i,16+i));
 players[0].owner='c1'; // loan recipient remains the physical roster.
 players.push(player('short','c1',91,40,true,false),player('free',null,70,19,false),player('inactive','c300',70,22,false),{id:'retired',active:false,sportingClub:null});
 return {clubs,players};
}
test('annual quality uses sporting affiliation, variable roster sizes and honest top11 denominators',()=>{
 const f=fixture(),before=structuredClone(f),q=summarizeAnnualRosters(f);
 assert.deepEqual(f,before);
 assert.equal(q.total.players,13);assert.equal(q.total.clubs,256);
 assert.equal(q.total.emptyRosters,254);assert.equal(q.total.below11,255);
 assert.equal(q.total.top11Players,12);assert.equal(q.total.top11SumMicros,817000000);
 assert.equal(q.total.suitabilitySumMicros,877000000);
 assert.equal(q.total.eligible,12);assert.equal(q.total.registered,13);
 assert.equal(q.total.ageBands[5].players,1);
 assert.equal(q.byStatus[0].players,12);assert.equal(q.byStatus[1].players,1);
 assert.equal(q.byStatus[2].players,0);assert.equal(q.byStatus[2].minMicros,null);
 assert.equal(q.unattached,1);assert.equal(q.inactiveAffiliation,1);assert.equal(q.retired,1);
 assert.equal(JSON.stringify(q).includes('"id":"p0"'),false);
});
test('annual quality rejects missing or invalid affiliation and duplicate IDs',()=>{
 const f=fixture();f.players[0].sportingClub='missing';
 assert.throws(()=>summarizeAnnualRosters(f),/unknown affiliation/);
 const g=fixture();g.players[1].id=g.players[0].id;
 assert.throws(()=>summarizeAnnualRosters(g),/player inventory/);
});
test('annual snapshot requires completed boundary and verification, not fabricated year',async()=>{
 const state={...fixture(),scope:'synthetic-CC-only',version:'ECOV2-CC-SYN-v2-C1',seed:52841542,season:40,day:56,revision:123,accountingClosed:true,resultsComplete:true,rewardsComplete:true};
 const deps={verifyState:()=>true,digest:async()=> 'a'.repeat(64)}; // shape-only fixture
 assert.equal((await captureAnnualQuality(state,deps)).year,40);
 await assert.rejects(captureAnnualQuality({...state,resultsComplete:false},deps),/completed annual close/);
 await assert.rejects(captureAnnualQuality({...state,day:55},deps),/completed annual close/);
 await assert.rejects(captureAnnualQuality({...state,fixtureKind:'ledger-only'},deps),/campaign scope/);
 await assert.rejects(captureAnnualQuality({...state,season:51},deps),/year range/);
});
