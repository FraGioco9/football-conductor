import test from 'node:test';
import assert from 'node:assert/strict';
import {ATTRIBUTES} from '../backend/src/players-generator-core.mjs';
import {simulateMatchV1,LINEUP_SIMULATOR_VERSION} from '../backend/src/temporary-lineup-v1.mjs';
import {simulateDebugMatch,debugMatchIdentity} from '../tools/dev-match-simulator.mjs';

const base={datasetSeed:'debug-isolated-test-seed-v1',season:1,competitionId:'IT-1',
 fixtureId:'league:1:1',homeClubId:'IT-1',awayClubId:'IT-2',homeRoster:[],awayRoster:[]};
const contexts=[{mode:'regulation'},{mode:'single-knockout'},
 {mode:'single-knockout',neutral:true},{mode:'second-leg',firstLegHomeGoals:2,firstLegAwayGoals:1}];
const roster=(start,attribute)=>['GK','RB','CB','CB','LB','CM','DM','CM','RW','ST','LW'].map((role,i)=>({
 id:start+i,career_status:'active',primary_position:role,secondary_positions:[],
 attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,attribute]))
}));

async function checkParity(input){
 const actual=await simulateDebugMatch(input);
 const {matchKey,seed}=debugMatchIdentity(input);
 const expected=await simulateMatchV1({matchKey,seed,homeClubId:input.homeClubId,awayClubId:input.awayClubId,
  homeRoster:input.homeRoster,awayRoster:input.awayRoster,context:input.context});
 assert.equal(actual.source,'debug');
 assert.equal(actual.simulatorVersion,LINEUP_SIMULATOR_VERSION);
 for(const key of ['mode','context','neutral','homeGoals','awayGoals','regulation','extraTime','resolution','winnerClubId','sourceSeedHash'])
  assert.deepEqual(actual[key],expected[key],key);
 assert.equal(actual.afterExtraTime,expected.extraTime!==null);
 assert.deepEqual(actual.penalties,expected.penalties?{
  homeId:input.homeClubId,awayId:input.awayClubId,
  homeGoals:expected.penalties.home,awayGoals:expected.penalties.away
 }:null);
 assert.deepEqual(await simulateDebugMatch(input),actual);
 assert.equal(Object.hasOwn(actual,'events'),false);
 return actual;
}

test('Debug calls the active simulator for every match context',async()=>{
 for(const context of contexts)await checkParity({...base,context});
});
test('Debug uses supplied lineups and the canonical fallback when a roster is absent',async()=>{
 const homeRoster=roster(1,80),awayRoster=roster(101,50);
 assert.equal((await checkParity({...base,homeRoster,awayRoster,context:contexts[0]})).mode,'xi_vs_xi');
 assert.equal((await checkParity({...base,homeRoster,context:contexts[0]})).mode,'xi_vs_fallback');
 assert.equal((await checkParity({...base,awayRoster,context:contexts[0]})).mode,'fallback_vs_xi');
 assert.equal((await checkParity({...base,context:contexts[0]})).mode,'fallback_vs_fallback');
});
test('Debug identity separates seasons, competitions and fixtures and rejects missing inputs',async()=>{
 const identity=debugMatchIdentity(base);
 for(const other of [{season:2},{competitionId:'int-1'},{fixtureId:'league:2:1'},{homeClubId:'IT-3'}])
  assert.notEqual(debugMatchIdentity({...base,...other}).matchKey,identity.matchKey);
 assert.notEqual(debugMatchIdentity({...base,datasetSeed:'another-debug-test-seed'}).seed,identity.seed);
 await assert.rejects(simulateDebugMatch({...base,homeRoster:undefined,context:contexts[0]}),/explicit roster/);
 await assert.rejects(simulateDebugMatch({...base,season:0,context:contexts[0]}),/identity/);
 await assert.rejects(simulateDebugMatch({...base,context:{mode:'unknown'}}),/match context/);
});
test('Debug preserves actual extra time and penalty scores and excludes shootout goals',async()=>{
 let extra=false,penalties=false;
 for(let i=0;i<96&&!(extra&&penalties);i++){
  const result=await checkParity({...base,fixtureId:'final:'+i,context:contexts[2]});
  if(result.afterExtraTime){
   extra=true;
   assert.equal(result.homeGoals,result.regulation.home+result.extraTime.home);
   assert.equal(result.awayGoals,result.regulation.away+result.extraTime.away);
  }
  if(result.penalties){
   penalties=true;
   assert.equal(result.homeGoals,result.awayGoals);
   assert.notEqual(result.penalties.homeGoals,result.penalties.awayGoals);
  }
 }
 assert.ok(extra&&penalties,'deterministic sample must cover both paths');
});
