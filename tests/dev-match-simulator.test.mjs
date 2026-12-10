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

test('DS-02/03: all six seasons share one canonical corpus and every projection reuses it',async()=>{
 const {readFile}=await import('node:fs/promises');
 const manifest=JSON.parse(await readFile(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
 const {debugMatchDataset,generateDebugMatchDataset,createPreviewStandings,createPreviewPostseason,
  createPreviewCupSeasonData,createPreviewCoefficientRankings}=await import('../tools/dev-standings-preview-data.mjs');
 assert.equal(debugMatchDataset.version,'debug-match-dataset-v1');
 assert.equal(debugMatchDataset.simulator,LINEUP_SIMULATOR_VERSION);
 assert.equal(debugMatchDataset.rosterMode,'fallback_vs_fallback');
 assert.equal(Object.keys(debugMatchDataset.outcomes).length,24492);
 const counts={league:0,postseason:0,cup:0,extraTime:0,penalties:0};
 const entries=Object.entries(debugMatchDataset.outcomes);
 for(let start=0;start<entries.length;start+=240)await Promise.all(entries.slice(start,start+240).map(async ([key,record])=>{
  const [season,competitionId,fixtureId,homeClubId,awayClubId,context]=JSON.parse(key);
  assert.ok(season>=1&&season<=6);
  counts[competitionId.startsWith('int-')?'cup':fixtureId.startsWith('league:')?'league':'postseason']++;
  const [rh,ra,eh,ea,ph,pa,winner]=record;
  if(eh!==null)counts.extraTime++;
  if(ph!==null)counts.penalties++;
  // Re-run the exact authority for every outcome, including aggregate and neutral cases.
  const actual=await simulateDebugMatch({datasetSeed:debugMatchDataset.seed,season,competitionId,
   fixtureId,homeClubId,awayClubId,context,homeRoster:[],awayRoster:[]});
  assert.deepEqual(record,[actual.regulation.home,actual.regulation.away,actual.extraTime?.home??null,
   actual.extraTime?.away??null,actual.penalties?.homeGoals??null,actual.penalties?.awayGoals??null,actual.winnerClubId],key);
  assert.equal(actual.homeGoals,rh+(eh??0));assert.equal(actual.awayGoals,ra+(ea??0));
  assert.equal(actual.winnerClubId,winner);assert.equal(actual.penalties?.awayGoals??null,pa);
 }));
 assert.equal(counts.league,23040);assert.equal(counts.postseason,336);assert.equal(counts.cup,1116);
 assert.ok(counts.extraTime>0&&counts.penalties>0);
 assert.deepEqual(await generateDebugMatchDataset(manifest),debugMatchDataset);
 for(let season=1;season<=6;season++){
  for(const division of manifest.divisions){
   const full=createPreviewStandings(division,30,season);
   assert.equal(full.fixtures.length,240);
   for(const day of [0,1,15,29,30]){
    const view=createPreviewStandings(division,day,season);
    assert.deepEqual(view.fixtures,full.fixtures.filter(game=>game.round<=day));
   }
   const postseason=createPreviewPostseason(division,33,season);
   assert.ok(postseason.winnerId);
   for(const day of [30,31,32]){
    const cut=createPreviewPostseason(division,day,season);
    for(const [index,tie] of cut.ties.entries())for(const [leg,game] of tie.legs.entries())
     if(game)assert.deepEqual(game,postseason.ties[index].legs[leg]);
   }
  }
  for(const id of ['int-1','int-2']){
   const full=createPreviewCupSeasonData(manifest,id,season,56);
   assert.equal(full.fixtures.length,93);
   assert.equal(full.fixtures.filter(game=>game.homeGoals!==null).length,93);
   for(const day of [1,15,28,40,55,56]){
    const view=createPreviewCupSeasonData(manifest,id,season,day);
    for(const game of view.fixtures){
     if(game.day>day)assert.equal(game.homeGoals,null);
     else{
      const corresponding=full.fixtures.find(g=>g.marker===game.marker&&g.homeId===game.homeId&&g.awayId===game.awayId);
      assert.deepEqual(game,corresponding);
     }
    }
   }
  }
  const ranks=createPreviewCoefficientRankings(manifest,{season,day:56,matchdays:33});
  assert.equal(ranks.clubs.length,256);assert.equal(ranks.countries.length,8);
 }
 console.log('DEBUG_CANONICAL_DATASET_AUDIT '+JSON.stringify(counts));
});
