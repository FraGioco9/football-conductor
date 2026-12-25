import test from 'node:test';
import assert from 'node:assert/strict';
import {ATTRIBUTES} from '../backend/src/players-generator-core.mjs';
import {simulateMatchV1,LINEUP_SIMULATOR_VERSION,attachTestRatingsV1} from '../backend/src/temporary-lineup-v1.mjs';
import {sealMatchMvpV1} from '../backend/src/match-mvp-v1.mjs';
import {debugRoster} from '../tools/dev-match-rosters.mjs';
import {planRecordedMatchTimelineV2} from '../backend/src/match-recorded-events-v1.mjs';
import {projectDirectoryEvents} from '../backend/src/match-directory-events.mjs';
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
 const timeline=await planRecordedMatchTimelineV2({result:expected,homeRoster:input.homeRoster,awayRoster:input.awayRoster},'debug');
 const enriched={...expected,...timeline,home:{...expected.home,...timeline.home},away:{...expected.away,...timeline.away},
  playerIdentityVersion:'player-identity-v1',
  playerIdentities:[...input.homeRoster,...input.awayRoster].map(p=>({playerId:p.id,name:p.name??null}))};
 attachTestRatingsV1(enriched);
 sealMatchMvpV1(enriched);
 assert.deepEqual(actual.eventSummary,projectDirectoryEvents(enriched));
 assert.deepEqual(actual.recordedTimeline,timeline.events);
 const {frozenMatchPlayerStatistics}=await import('../backend/src/match-player-statistics.mjs');
 assert.deepEqual(actual.playerStatistics,frozenMatchPlayerStatistics(enriched));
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
test('Debug synthetic participants are stable, isolated and record isolated internal actor slots',async()=>{
 const homeRoster=await debugRoster('IT-1'),awayRoster=await debugRoster('IT-2');
 assert.equal(homeRoster.length,11);assert.equal(awayRoster.length,11);
 assert.ok(homeRoster.every(p=>!awayRoster.some(q=>q.id===p.id)));
 const outcome=await checkParity({...base,homeRoster,awayRoster,context:contexts[0]});
 for(const side of ['home','away']){
  assert.equal(outcome.eventSummary[side].goalsRecorded,true);
  assert.equal(outcome.eventSummary[side].redCardsRecorded,true);
  assert.ok(outcome.eventSummary[side].events.every(e=>e.name&&Number.isSafeInteger(e.playerId)&&e.playerId>=1000000000000));
 }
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
 assert.equal(debugMatchDataset.version,'debug-match-dataset-v4');
 assert.equal(debugMatchDataset.ratingVersion,'test-rating-v1');
 assert.equal(debugMatchDataset.mvpVersion,'match-mvp-v1');
 assert.equal(debugMatchDataset.simulator,LINEUP_SIMULATOR_VERSION);
 assert.equal(debugMatchDataset.rosterMode,'xi_vs_xi');
 assert.equal(Object.keys(debugMatchDataset.outcomes).length,24492);
 assert.equal(Object.keys(debugMatchDataset.profiles).length,2816);
 const counts={comparisons:0,league:0,postseason:0,cup:0,extraTime:0,penalties:0,
  regulation:0,secondLeg:0,singleKnockout:0,neutral:0,draws:0,regulationGoals:0,extraTimeGoals:0,
  domesticCutoffs:0,postseasonCutoffs:0,cupCutoffs:0,coefficientSeasons:0,redCards:0,recordedGoals:0,penaltyGoals:0,ownGoals:0};
 const seasonCounts=Array(6).fill(0);
 const entries=Object.entries(debugMatchDataset.outcomes);
 for(let start=0;start<entries.length;start+=240)await Promise.all(entries.slice(start,start+240).map(async ([key,record])=>{
  const [season,competitionId,fixtureId,homeClubId,awayClubId,context]=JSON.parse(key);
  assert.ok(season>=1&&season<=6);
  counts[competitionId.startsWith('int-')?'cup':fixtureId.startsWith('league:')?'league':'postseason']++;
  const [rh,ra,eh,ea,ph,pa,winner]=record;
  if(eh!==null)counts.extraTime++;
  if(ph!==null)counts.penalties++;
  // Compare directly with the official authority, rather than only repeating the adapter.
  const {matchKey,seed}=debugMatchIdentity({datasetSeed:debugMatchDataset.seed,season,competitionId,
   fixtureId,homeClubId,awayClubId});
  const [homeRoster,awayRoster]=await Promise.all([debugRoster(homeClubId),debugRoster(awayClubId)]);
  const actual=await simulateMatchV1({matchKey,seed,homeClubId,awayClubId,context,homeRoster,awayRoster});
  assert.deepEqual(record.slice(0,7),[actual.regulation.home,actual.regulation.away,actual.extraTime?.home??null,
   actual.extraTime?.away??null,actual.penalties?.home??null,actual.penalties?.away??null,actual.winnerClubId],key);
  assert.equal(actual.homeGoals,rh+(eh??0));assert.equal(actual.awayGoals,ra+(ea??0));
  assert.equal(actual.winnerClubId,winner);assert.equal(actual.penalties?.away??null,pa);
  assert.equal(actual.mode,'xi_vs_xi');
  assert.equal(record.length,10);
  assert.ok(Array.isArray(record[8])&&record[9].every(s=>atob(s).length===99));
  for(const [index,roster] of [homeRoster,awayRoster].entries()){
   const events=record[7][index],opponent=index===0?awayRoster:homeRoster;
   assert.ok(events.every(([minute,name,kind,id],i)=>minute>=1&&minute<=(eh===null?90:120)&&
    (!i||minute>=events[i-1][0])&&(kind==='own_goal'?opponent:roster).some(p=>p.id===id&&p.name===name)&&
    ['goal','penalty','own_goal','direct','second_yellow'].includes(kind)&&debugMatchDataset.profiles[id]?.[0]===name));
   const goals=events.filter(e=>['goal','penalty','own_goal'].includes(e[2])).length;
   counts.penaltyGoals+=events.filter(e=>e[2]==='penalty').length;
   counts.ownGoals+=events.filter(e=>e[2]==='own_goal').length;
   assert.equal(goals,index===0?actual.homeGoals:actual.awayGoals);
   counts.recordedGoals+=goals;counts.redCards+=events.length-goals;
  }
  const offset=context.mode==='second-leg'?context.firstLegAwayGoals-context.firstLegHomeGoals:0;
  const regulationDelta=rh-ra+offset,finalDelta=actual.homeGoals-actual.awayGoals+offset;
  if(context.mode==='regulation'){
   counts.regulation++;
   if(rh===ra)counts.draws++;
   assert.equal(actual.extraTime,null);assert.equal(actual.penalties,null);
   assert.equal(actual.resolution,'regulation');
  }else{
   if(context.mode==='second-leg')counts.secondLeg++;
   else counts.singleKnockout++;
   if(context.neutral)counts.neutral++;
   assert.equal(eh!==null,regulationDelta===0);
   assert.equal(ph!==null,finalDelta===0);
   assert.equal(actual.resolution,ph!==null?'penalties':eh!==null?'extra-time':'regulation');
   assert.ok(winner);
  }
  if(ph!==null)assert.notEqual(ph,pa);
  const delta=ph!==null?ph-pa:finalDelta;
  assert.equal(winner,delta===0?null:delta>0?homeClubId:awayClubId);
  counts.comparisons++;seasonCounts[season-1]++;
  counts.regulationGoals+=rh+ra;counts.extraTimeGoals+=(eh??0)+(ea??0);
 }));
 assert.equal(counts.league,23040);assert.equal(counts.postseason,336);assert.equal(counts.cup,1116);
 assert.ok(counts.extraTime>0&&counts.penalties>0);
 assert.equal(counts.comparisons,24492);
 assert.equal(counts.recordedGoals,counts.regulationGoals+counts.extraTimeGoals);
 assert.ok(counts.redCards>0);
 assert.ok(Math.abs(counts.penaltyGoals/counts.recordedGoals-.15)<.01,JSON.stringify(counts));
 assert.ok(Math.abs(counts.ownGoals/counts.recordedGoals-.03)<.01,JSON.stringify(counts));
 assert.equal(counts.regulation,24168);assert.equal(counts.secondLeg,264);
 assert.equal(counts.singleKnockout,60);assert.equal(counts.neutral,12);
 assert.deepEqual(seasonCounts,Array(6).fill(4082));
 assert.deepEqual(await generateDebugMatchDataset(manifest,1),debugMatchDataset);
 for(let season=1;season<=6;season++){
  for(const division of manifest.divisions){
   const full=createPreviewStandings(division,30,season);
   assert.equal(full.fixtures.length,240);
   for(let day=0;day<=30;day++){
    counts.domesticCutoffs++;
    const view=createPreviewStandings(division,day,season);
    assert.deepEqual(view.fixtures,full.fixtures.filter(game=>game.round<=day));
   }
   const postseason=createPreviewPostseason(division,33,season);
   assert.ok(postseason.winnerId);
   for(let day=0;day<=33;day++){
    counts.postseasonCutoffs++;
    const cut=createPreviewPostseason(division,day,season);
    for(const [index,tie] of cut.ties.entries())for(const [leg,game] of tie.legs.entries())
     if(game)assert.deepEqual(game,postseason.ties[index].legs[leg]);
   }
  }
  for(const id of ['int-1','int-2']){
   const full=createPreviewCupSeasonData(manifest,id,season,56);
   assert.equal(full.fixtures.length,93);
   assert.equal(full.fixtures.filter(game=>game.homeGoals!==null).length,93);
   for(let day=1;day<=56;day++){
    counts.cupCutoffs++;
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
  counts.coefficientSeasons++;
 }
 assert.equal(counts.domesticCutoffs,2976);assert.equal(counts.postseasonCutoffs,3264);
 assert.equal(counts.cupCutoffs,672);assert.equal(counts.coefficientSeasons,6);
 console.log('DEBUG_CANONICAL_DATASET_AUDIT '+JSON.stringify({...counts,seasonCounts,deterministicReplay:true}));
});

test('DS-05: all Debug IDs are contiguous, chronological, reversible and progress-masked',async()=>{
 const {DEBUG_MATCH_COUNT,readDebugMatch,readDebugMatchDay,debugMatchIdForFixture}=await import('../tools/dev-standings-preview-data.mjs');
 assert.equal(DEBUG_MATCH_COUNT,24492);
 const end={season:6,day:56,matchdays:33};
 let previous=null,seen=0,extraTime=0,penalties=0;
 for(let season=1;season<=6;season++)for(let day=1;day<=56;day++){
  const games=readDebugMatchDay(season,day,end);
  for(const game of games){
   seen++;assert.equal(game.matchId,String(seen));
   assert.equal(game.season,season);assert.equal(game.day,day);
   assert.equal(game.status,'completed');assert.deepEqual(readDebugMatch(game.matchId,end),game);
   if(game.result.extraTime)extraTime++;
   if(game.result.penalties)penalties++;
   const cup=game.competitionId.startsWith('int-');
   assert.equal(debugMatchIdForFixture(season,game.competitionId,{round:game.round,marker:game.marker,
    homeId:cup?game.homeClubId:Number(game.homeClubId.split('-')[1]),
    awayId:cup?game.awayClubId:Number(game.awayClubId.split('-')[1])}),game.matchId);
   if(previous)assert.ok(previous.season<season||previous.day<=day);
   const early=readDebugMatch(game.matchId,{season,day:1,matchdays:0});
   assert.equal(early.result,null);assert.equal(early.eventSummary,null);
   assert.equal(early.status,game.phaseId==='league'?'scheduled':'awaiting_participants');
   if(game.phaseId!=='league'){assert.equal(early.homeClubId,null);assert.equal(early.awayClubId,null);}
   assert.equal(readDebugMatch(game.matchId,{season:season-1,day:56,matchdays:33}),null);
   previous=game;
  }
 }
 assert.equal(seen,DEBUG_MATCH_COUNT);
 for(const id of ['0','01','24493','-1','9007199254740992','x'])assert.equal(readDebugMatch(id,end),null);
 assert.deepEqual(readDebugMatchDay(1,13,{season:0,day:1,matchdays:0}),[]);
 assert.ok(extraTime>0&&penalties>0&&penalties<=extraTime);
 console.log('DEBUG_MATCH_ID_AUDIT '+JSON.stringify({ids:seen,first:'1',last:String(seen),seasons:6,chronological:true,masked:true,extraTime,penalties}));
});

test('DS-07: every knockout score slot resolves the same match ID before and after qualification',async()=>{
 const {readDebugMatch,readDebugMatchDay,debugMatchIdForSlot}=await import('../tools/dev-standings-preview-data.mjs');
 let domestic=0,international=0;
 const ids=new Set();
 for(let season=1;season<=6;season++)for(let day=1;day<=56;day++){
  const end={season,day:56,matchdays:33},early={season,day:1,matchdays:0};
  for(const game of readDebugMatchDay(season,day,end).filter(g=>g.phaseId!=='league')){
   const args=[season,game.competitionId,game.phaseId,game.tieId,game.leg];
   const id=debugMatchIdForSlot(...args,end);
   assert.equal(id,game.matchId);assert.ok(!ids.has(id));ids.add(id);
   assert.equal(debugMatchIdForSlot(...args,early),id);
   const before=readDebugMatch(id,early);
   assert.equal(before.status,'awaiting_participants');assert.equal(before.result,null);
   assert.equal(before.homeClubId,null);assert.equal(before.awayClubId,null);
   assert.deepEqual(readDebugMatch(id,end),game);
   assert.equal(debugMatchIdForSlot(...args,{season:season-1,day:56,matchdays:33}),null);
   if(game.competitionId.startsWith('int-'))international++;else domestic++;
  }
 }
 assert.equal(domestic,336);assert.equal(international,252);assert.equal(ids.size,588);
 console.log('DEBUG_KNOCKOUT_LINK_AUDIT '+JSON.stringify({domestic,international,slots:ids.size,masked:true}));
});

test('SB-V7.2: all 24,492 canonical Debug matches bind score, state and knockout context without leaking future results',async()=>{
 const {readDebugMatchDay,readDebugMatch}=await import('../tools/dev-standings-preview-data.mjs');
 const {broadcastEliteState,resolveBroadcastEliteTheme}=await import('../assets/match-scoreboard-themes.mjs');
 const counts={matches:0,FT:0,AET:0,penalties:0,aggregate:0,masked:0};
 const end={season:6,day:56,matchdays:33},identities=new Set();
 for(let season=1;season<=6;season++)for(let day=1;day<=56;day++)for(const match of readDebugMatchDay(season,day,end)){
  const state=broadcastEliteState(match,{debug:true});
  assert.deepEqual(state.score,[match.result.homeGoals,match.result.awayGoals]);
  assert.equal(state.status,match.result.resolution==='penalties'?'FT · PEN':match.result.resolution==='extra-time'?'AET':'FT');
  assert.deepEqual(state.pen,match.result.penalties?[match.result.penalties.home,match.result.penalties.away]:null);
  if(match.leg===2){assert.ok(state.agg);counts.aggregate++;}
  else assert.equal(state.agg,null);
  if(state.status==='FT · PEN')counts.penalties++;else counts[state.status]++;
  identities.add(match.competitionId);
  for(const theme of ['light','dark'])assert.equal(resolveBroadcastEliteTheme(match.competitionId,theme).kind,'competition');
  const before=readDebugMatch(match.matchId,{season,day:1,matchdays:0});
  const masked=broadcastEliteState(before,{debug:true});
  assert.equal(masked.score,null);assert.equal(masked.pen,null);assert.equal(masked.agg,null);
  counts.masked++;counts.matches++;
 }
 assert.equal(counts.matches,24492);assert.equal(counts.masked,24492);assert.equal(counts.aggregate,264);
 assert.equal(counts.FT+counts.AET+counts.penalties,24492);assert.ok(counts.AET>0&&counts.penalties>0);
 assert.equal(identities.size,18);
 console.log('DEBUG_BROADCAST_ELITE_AUDIT '+JSON.stringify({...counts,identities:identities.size}));
});

test('protected Node event hash path is byte-equivalent to WebCrypto across event kinds and seeds',async()=>{
 const [homeRoster,awayRoster]=await Promise.all([debugRoster('IT-1'),debugRoster('IT-2')]);
 let goals=0,penalties=0,ownGoals=0,reds=0;
 for(let i=0;i<80;i++){
  const result=await checkParity({...base,homeRoster,awayRoster,fixtureId:'hash-parity:'+i,context:contexts[i%contexts.length]});
  for(const event of [...result.eventSummary.home.events,...result.eventSummary.away.events]){
   if(event.type==='goal'){goals++;if(event.penalty)penalties++;if(event.ownGoal)ownGoals++;}
   else reds++;
  }
 }
 assert.ok(goals&&penalties&&ownGoals&&reds,JSON.stringify({goals,penalties,ownGoals,reds}));
});

test('DEV directory actors use actual XI identity slots and never leak a synthetic name or ID',async()=>{
 const {debugMatchDataset,readDebugMatchDay,readDevMatchPlayerSlots,projectDebugDirectoryPlayers}=await import('../tools/dev-standings-preview-data.mjs');
 const progress={season:6,day:56,matchdays:33};
 let fixtures=[];
 for(let day=1;day<=56;day++)fixtures.push(...readDebugMatchDay(1,day,progress).filter(f=>f.eventSummary));
 const clubIds=new Set(fixtures.flatMap(f=>[f.homeClubId,f.awayClubId]));
 const snapshot={schemaVersion:1,source:'dev-database',generation:'dev-test-generation',revision:0,slots:{}};
 let id=5000;
 for(const club of clubIds)snapshot.slots[club]=Array.from({length:11},()=>({id:++id,name:'DEV Player '+id}));
 const slots=readDevMatchPlayerSlots(snapshot);assert.ok(slots);
 const projected=projectDebugDirectoryPlayers(fixtures,slots);
 let own=0,penalty=0;
 for(const [index,f] of projected.entries()){
  const raw=fixtures[index];
  assert.deepEqual(f.result,raw.result);
  for(const side of ['home','away']){
   const events=f.eventSummary[side].events;
   for(const [i,e] of events.entries()){
    const source=raw.eventSummary[side].events[i];
    const actorSide=e.ownGoal?(side==='home'?'away':'home'):side;
    const club=f[actorSide+'ClubId'];
    assert.equal(debugMatchDataset.profiles[source.playerId][1],club);
    const expected=slots.get(club)[(source.playerId-1000000000000)%11];
    assert.deepEqual(e,{...source,playerId:expected.id,name:expected.name});
    if(e.ownGoal)own++;if(e.penalty)penalty++;
   }
  }
 }
 assert.ok(own&&penalty);
 for(const f of projectDebugDirectoryPlayers(fixtures.slice(0,20),null))
  for(const side of ['home','away'])assert.ok(f.eventSummary[side].events.every(e=>e.playerId===null&&e.name===null));
 assert.equal(readDevMatchPlayerSlots({...snapshot,source:'official'}),null);
 const invalid=structuredClone(snapshot);const clubs=Object.keys(invalid.slots);
 invalid.slots[clubs[1]][0]=invalid.slots[clubs[0]][0];assert.equal(readDevMatchPlayerSlots(invalid),null);
});

 test('DEBUG-SEASON-02: each country moves exactly three clubs per tier across all five boundaries',async()=>{
 const {debugMatchDataset,createPreviewStandings,createPreviewPostseason}=await import('../tools/dev-standings-preview-data.mjs');
 const {readFile}=await import('node:fs/promises');
 const manifest=JSON.parse(await readFile(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
 for(let season=1;season<6;season++)for(const top of manifest.divisions.filter(d=>d.tier===1)){
  const second=manifest.divisions.find(d=>d.countryId===top.countryId&&d.tier===2);
  const a=createPreviewStandings(top,30,season),b=createPreviewStandings(second,30,season);
  const stay=createPreviewPostseason(top,33,season).winnerId,up=createPreviewPostseason(second,33,season).winnerId;
  const downIds=[...a.rows.slice(14).map(r=>r.club.clubId),...a.rows.slice(12,14).filter(r=>r.club.clubId!==stay).map(r=>r.club.clubId)];
  const upIds=[...b.rows.slice(0,2).map(r=>r.club.clubId),up];
  const next=debugMatchDataset.memberships[season+1];
  const sorted=ids=>[...ids].sort((a,b)=>a-b);
  assert.deepEqual(sorted(next[top.id].map(c=>c.clubId)),sorted([...a.clubs.map(c=>c.clubId).filter(id=>!downIds.includes(id)),...upIds]));
  assert.deepEqual(sorted(next[second.id].map(c=>c.clubId)),sorted([...b.clubs.map(c=>c.clubId).filter(id=>!upIds.includes(id)),...downIds]));
  assert.equal(new Set([...next[top.id],...next[second.id]].map(c=>c.clubId)).size,32);
 }
 });

 test('DEBUG-SEASON-02: calendar links resolve the same masked daily results and participant bindings',async()=>{
 const {readDebugMatchDay,readDebugMatch,readDebugMembership}=await import('../tools/dev-standings-preview-data.mjs');
 for(let season=1;season<=6;season++){
  const progress={season,day:20,matchdays:8};
  const membership=readDebugMembership(season,progress);
  assert.equal(Object.keys(membership).length,256);
  assert.equal(readDebugMembership(season+1,progress),null);
  for(const day of [13,20,54])for(const fixture of readDebugMatchDay(season,day,progress)){
   assert.deepEqual(fixture,readDebugMatch(fixture.matchId,progress));
   if(day>progress.day)assert.equal(fixture.result,null);
   if(!fixture.competitionId.startsWith('int-'))for(const id of [fixture.homeClubId,fixture.awayClubId].filter(Boolean))
    assert.equal(membership[id],fixture.competitionId);
  }
 }
 });

test('DEBUG-SEASON-02: ChampionAwareV1 preserves fixed quotas, opposite-cup swaps and relegated holders',async()=>{
 const {allocateDebugCupEntrants,debugMatchDataset,createPreviewCupSeasonData}=await import('../tools/dev-standings-preview-data.mjs');
 const {readFile}=await import('node:fs/promises');
 const manifest=JSON.parse(await readFile(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
 const base=debugMatchDataset.cupEntrants[1];
 const same=allocateDebugCupEntrants(base,[{competitionId:'int-1',championClubId:'IT-4'},{competitionId:'int-2',championClubId:'IT-1'}]);
 assert.ok(same['int-1'].includes('IT-4')&&same['int-2'].includes('IT-1'));
 const relegated=allocateDebugCupEntrants(base,[{competitionId:'int-1',championClubId:'IT-32'},{competitionId:'int-2',championClubId:'IT-31'}]);
 assert.ok(relegated['int-1'].includes('IT-32')&&relegated['int-2'].includes('IT-31'));
 for(let season=1;season<6;season++)for(const id of ['int-1','int-2']){
  const winner=createPreviewCupSeasonData(manifest,id,season,56).results.find(r=>r.id==='final').winnerId;
  assert.ok(debugMatchDataset.cupEntrants[season+1][id].includes(winner));
  assert.equal(new Set(Object.values(debugMatchDataset.cupEntrants[season+1]).flat()).size,48);
 }
});
test('DEBUG-SEASON-02: protected appearance and event counters reconcile with matches, rankings and player pages',async()=>{
 const {readDebugMatchDay,readDebugCompetitionStatistics,readDebugPlayerStats,readDebugPlayerMatchPage}=await import('../tools/dev-standings-preview-data.mjs');
 const progress={season:1,day:56,matchdays:33};
 let goals=0,assists=0,yellows=0,reds=0,own=0,gameCount=0,actor;
 for(let day=1;day<=56;day++)for(const m of readDebugMatchDay(1,day,progress).filter(m=>m.competitionId==='IT-1'&&m.status==='completed')){
  gameCount++;goals+=m.result.homeGoals+m.result.awayGoals;
  own+=m.recordedTimeline.filter(e=>e.type==='goal'&&e.creation==='own_goal').length;
  assists+=m.recordedTimeline.filter(e=>e.type==='goal'&&e.assistingPlayerId!==null).length;
  yellows+=m.recordedTimeline.filter(e=>e.type==='yellow').length;
  reds+=m.recordedTimeline.filter(e=>e.type==='red').length;
  actor??=m.playerStatistics.home.players[0].playerId;
  assert.equal(m.playerStatistics.home.players.length,11);
 }
 const stats=readDebugCompetitionStatistics(1,'IT-1',progress),sum=k=>stats.players.reduce((n,p)=>n+p[k],0);
 assert.equal(stats.overview.matchesPlayed,gameCount);assert.equal(sum('goals')+own,goals);
 assert.equal(sum('assists'),assists);assert.equal(sum('yellowCards'),yellows);assert.equal(sum('redCards'),reds);
 assert.equal(sum('appearances'),gameCount*22);
 assert.equal(readDebugCompetitionStatistics(1,'IT-1',{season:1,day:1,matchdays:0}).players.length,0);
 assert.equal(readDebugCompetitionStatistics(2,'IT-1',progress).players.length,0);
 const player=readDebugPlayerStats(actor,progress),page=readDebugPlayerMatchPage(actor,progress);
 assert.equal(page.total,player.seasons[0].data.total.appearances);
 assert.ok(page.items.every(m=>m.performance.playerId===actor));
});


test('Database-backed Debug projections retain scores and never expose internal actor identities',async()=>{
 const source=await import('../tools/dev-standings-preview-data.mjs');
 const progress={season:1,day:56,matchdays:33};
 const fixtures=Array.from({length:56},(_,i)=>source.readDebugMatchDay(1,i+1,progress)).flat().filter(f=>f.result);
 const match=fixtures.find(f=>f.competitionId==='IT-1'&&f.playerStatistics);
 assert.ok(match);
 const slots=new Map([match.homeClubId,match.awayClubId].map((club,index)=>[club,Array.from({length:11},(_,i)=>({id:100+index*11+i,name:'Database '+(100+index*11+i),nationality:'ITA',portraitApproved:i===0}))]));
 const projected=source.projectDebugMatchPlayers(match,slots);
 assert.deepEqual(projected.result,match.result);
 for(const side of ['home','away']){
  assert.deepEqual(projected.playerStatistics[side].players.map(p=>p.playerId),slots.get(match[side+'ClubId']).map(p=>p.id));
  assert.equal(projected.playerStatistics[side].players[0].portraitApproved,true);
 }
 assert.ok(projected.recordedTimeline.every(e=>e.playerId<1000000000000));
 const missing=source.projectDebugMatchPlayers(match,null);
 assert.equal(missing.playerStatistics.home,null);
 assert.equal(missing.playerStatistics.away,null);
 assert.deepEqual(missing.result,match.result);
 const stats=source.readDebugCompetitionStatistics(1,'IT-1',progress);
 const realStats=source.projectDebugCompetitionPlayers(stats,slots);
 assert.ok(realStats.players.length>0&&realStats.players.every(p=>p.playerId>=100&&p.playerId<122));
 assert.deepEqual(source.projectDebugCompetitionPlayers(stats,null).players,[]);
 const id=slots.get(match.homeClubId)[0].id;
 const individual=source.readDatabaseDebugPlayerStats(id,progress,slots);
 assert.equal(individual.playerId,id);
 const page=source.readDatabaseDebugPlayerMatchPage(id,progress,{limit:20},slots);
 assert.equal(page.playerId,id);
 assert.ok(page.items.every(item=>item.performance.playerId===id));
 assert.equal(source.readDatabaseDebugPlayerStats(999,progress,slots),null);
});

test('live Debug pool uses database IDs and attributes, and never fills an absent XI with fixtures',async()=>{
 const {databaseDebugRosters}=await import('../tools/dev-match-rosters.mjs');
 const {simulateDebugMatchRequest}=await import('../tools/dev-match-pool.mjs');
 const players=roster(5001,83).map(p=>({...p,name:'Database Player '+p.id,nationality:'ITA'}));
 const snapshot={schemaVersion:1,source:'dev-database',simulationRosterVersion:1,generation:'test',revision:7,slots:{'IT-1':players}};
 const rosters=databaseDebugRosters(snapshot);
 assert.deepEqual(rosters.get('IT-1'),players);
 const request={...base,homeRoster:rosters.get('IT-1'),awayRoster:rosters.get('IT-2')??[],context:contexts[0]};
 const actual=await simulateDebugMatchRequest(request);
 assert.deepEqual(actual,await simulateDebugMatch(request));
 assert.equal(actual.mode,'xi_vs_fallback');
 assert.deepEqual(actual.playerStatistics.home.players.map(p=>p.playerId).sort((a,b)=>a-b),players.map(p=>p.id));
 assert.deepEqual(actual.playerStatistics.away.players,[]);
 const {packOutcome,unpackTimeline,unpackPlayerStatistics,unpackDebugEvents}=await import('../tools/dev-standings-preview-data.mjs');
 const profiles=Object.fromEntries(players.map(p=>[p.id,[p.name,'IT-1',p.primary_position,p.nationality,'Test club',false]]));
 const packed=packOutcome(actual,true);
 assert.deepEqual(unpackTimeline(packed[8],true),actual.recordedTimeline);
 assert.deepEqual(unpackDebugEvents(packed[7],90,actual.homeGoals,actual.awayGoals,'IT-1','IT-2',profiles,packed[9]),actual.eventSummary);
 const decoded=unpackPlayerStatistics(packed,'IT-1','IT-2',profiles);
 assert.deepEqual(decoded.away,actual.playerStatistics.away);
 assert.deepEqual(decoded.home.players.map(p=>p.playerId),players.map(p=>p.id));
 assert.equal(decoded.ratingVersion,'test-rating-v1');
 assert.deepEqual(decoded.mvp,actual.playerStatistics.mvp);
 assert.equal(decoded.mvp.status,'awarded');
 const highestRating=Math.max(...decoded.home.players.map(p=>p.rating));
 assert.equal(decoded.mvp.rating,highestRating);
 assert.deepEqual(decoded.home.players.map(p=>p.rating),actual.playerStatistics.home.players.map(p=>p.rating));
 await assert.rejects(simulateDebugMatchRequest({...request,awayRoster:undefined}),/Both Debug rosters/);
 assert.throws(()=>databaseDebugRosters({...snapshot,simulationRosterVersion:undefined}),/Invalid DEV database roster/);
 assert.throws(()=>databaseDebugRosters({...snapshot,slots:{'IT-1':players.map(p=>({...p,attributes:{}}))}}),/Invalid DEV database footballer/);
});

test('Debug matches record per-player ratings, award MVP to highest rating, and aggregate into stats and club records',async()=>{
 const source=await import('../tools/dev-standings-preview-data.mjs');
 const progress={season:1,day:56,matchdays:33};
 const matches=Array.from({length:56},(_,i)=>source.readDebugMatchDay(1,i+1,progress)).flat().filter(m=>m.competitionId==='IT-1'&&m.playerStatistics);
 assert.ok(matches.length>0);
 for(const match of matches.slice(0,20)){
  const stats=match.playerStatistics;
  assert.equal(stats.ratingVersion,'test-rating-v1');
  assert.equal(stats.mvp.status,'awarded');
  const all=[...stats.home.players,...stats.away.players];
  assert.equal(all.length,22);
  assert.ok(all.every(p=>typeof p.rating==='number'&&p.rating>=4&&p.rating<=10));
  assert.equal(stats.mvp.rating,Math.max(...all.map(p=>p.rating)));
 }
 const compStats=source.readDebugCompetitionStatistics(1,'IT-1',progress);
 assert.ok(compStats.players.every(p=>p.ratedAppearances===p.appearances&&p.averageRating>=4&&p.averageRating<=10&&p.mvpCoveredAppearances===p.appearances));
 assert.equal(compStats.players.reduce((sum,p)=>sum+p.mvpAwards,0),compStats.overview.matchesPlayed);
 const sampleId=compStats.players[0].playerId;
 const playerStats=source.readDebugPlayerStats(sampleId,progress);
 const seasonRow=playerStats.seasons.find(s=>s.season===1)?.data?.total;
 assert.ok(seasonRow&&seasonRow.ratedAppearances===seasonRow.appearances&&seasonRow.averageRating>=4&&seasonRow.averageRating<=10);
 assert.equal(seasonRow.mvpCoveredAppearances,seasonRow.appearances);
 const page=source.readDebugPlayerMatchPage(sampleId,progress,{limit:20});
 assert.ok(page.items.length>0&&page.items.every(item=>typeof item.performance.rating==='number'&&item.performance.ratingVersion==='test-rating-v1'&&typeof item.performance.mvp==='boolean'));
 const rosterStats=source.readDebugClubRosterStats(compStats.players[0].clubKey,1,progress);
 assert.ok(rosterStats.players.every(p=>p.stats.ratedAppearances===p.stats.appearances&&p.stats.mvpCoveredAppearances===p.stats.appearances));
});

