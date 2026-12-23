import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {historyViewModel,historyAggregate,mountAuthoritativeHistory,closedHistorySeasonNumbers} from '../assets/authoritative-history.mjs';
const club={countryId:'IT',clubId:1,primaryName:'Test club'};
const row={club,played:30,won:20,drawn:5,lost:5,gf:60,ga:20,gd:40,pts:65,recent:[]};
const context=()=>({selectedSeason:1,definition:{id:'IT-1',category:'domestic'},seasonData:{season:1,provenance:{kind:'authoritative'},world:{phase:'closed'},participants:[club],history:{season:1,championClubId:'IT-1',archiveHash:'a'.repeat(64),closedAt:100},statistics:{standings:[row]}}});
test('exposes champion and records without a History final table after sealed selected-season closure',()=>{
 const model=historyViewModel(context());assert.equal(model.champion.primaryName,'Test club');assert.equal(Object.hasOwn(model,'table'),false,'History data must not expose a final standings table');assert.equal(model.records.historyBestAttack.value,60);
 for(const alter of [c=>{c.seasonData.world.phase='active'},c=>{c.selectedSeason=2},c=>{c.seasonData.history=null},c=>{c.seasonData.provenance.kind='fictional'}]){const c=context();alter(c);assert.equal(historyViewModel(c),null)}
});
test('refuses unknown historical champion and preserves unavailable player/all-time records',()=>{
 const c=context();c.seasonData.history.championClubId='FR-1';assert.equal(historyViewModel(c),null);
 const data=historyViewModel(context());assert.equal(data.players,null);assert.equal(data.allTime,null);
});
test('keeps selected Season1 history when actual world advances into active Season2',()=>{
 const c=context();c.seasonData.world={phase:'active',seasonNumber:2,day:1};c.seasonData.seasonState={phase:'closed',day:56};assert.equal(historyViewModel(c).season,1);
});

test('verified History populates records without mounting a Hall or hiding Season archive',()=>{
 const source=readFileSync(new URL('../assets/authoritative-history.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source,/historyHallOfChampions|authoritativeHistory|placeholder\.hidden|section\.append\(/);
 assert.match(source,/panel\.querySelectorAll\('\[data-history-team-records\] \[data-history-scope="season"\]'\)/);
 assert.match(source,/refreshRecords\(\)/);

});


test('PAGE-LOAD-04 B02: History enumerates every closed season without truncating after two',()=>{
 assert.deepEqual(closedHistorySeasonNumbers({seasonNumber:0,phase:'active'}),[]);
 assert.deepEqual(closedHistorySeasonNumbers({seasonNumber:1,phase:'active'}),[]);
 assert.deepEqual(closedHistorySeasonNumbers({seasonNumber:1,phase:'closed'}),[1]);
 assert.deepEqual(closedHistorySeasonNumbers({seasonNumber:4,phase:'active'}),[1,2,3]);
 assert.deepEqual(closedHistorySeasonNumbers({seasonNumber:4,phase:'closed'}),[1,2,3,4]);
 assert.deepEqual(closedHistorySeasonNumbers({seasonNumber:NaN,phase:'active'}),[]);
});
test('QA-12: an active Season 2 has a completed Season 1 archive instead of treating active Season 2 as empty history',()=>{
 const previous=context(),closed=historyViewModel(previous);
 const current=context();current.selectedSeason=2;current.seasonData={season:2,provenance:{kind:'authoritative'},world:{generation:'g',seasonNumber:2,phase:'active',day:4},history:null};
 assert.equal(historyViewModel(current),null,'active Season 2 is not awarded a false champion');
 const compiled=historyAggregate([closed]);
 assert.equal(compiled.season.historyBestAttack.value,60);
 assert.equal(compiled['all-time'].historyMostTitles.value,1);
 assert.equal(compiled['all-time'].historyMostTotalWins.value,20);
 assert.equal(closed.podium[0].primaryName,'Test club');
});
test('QA-12: closed seasonal archives produce cumulative all-time records without double-counting',()=>{
 const season1=historyViewModel(context()),season2={...season1,season:2};
 const results=historyAggregate([season1,season2]);
 assert.equal(results['all-time'].historyMostTitles.value,2);
 assert.equal(results['all-time'].historyLongestTitleStreak.value,2);
 assert.equal(results['all-time'].historyMostTotalWins.value,40);
 assert.equal(results['all-time'].historyMostTotalGoals.value,120);
 assert.equal(results['all-time'].historyMostTotalPoints.value,130);
 assert.equal(results.season.historyBestAttack.entries.length,2,'ties preserve source season for the record links');
});
test('QA-12: international History distinguishes verified final winner and runner-up from the league phase',()=>{
 const a={countryId:'IT',clubId:1,primaryName:'Cup A'},b={countryId:'ENG',clubId:1,primaryName:'Cup B'};
 const eliminated=[{countryId:'PT',clubId:1,primaryName:'Cup C'},{countryId:'DE',clubId:1,primaryName:'Cup D'}];
 const semiLegs=[
  {phaseId:'semifinals',tieId:'s1',homeId:'IT-1',awayId:'PT-1'},
  {phaseId:'semifinals',tieId:'s1',homeId:'PT-1',awayId:'IT-1'},
  {phaseId:'semifinals',tieId:'s2',homeId:'DE-1',awayId:'ENG-1'},
  {phaseId:'semifinals',tieId:'s2',homeId:'ENG-1',awayId:'DE-1'}
 ];
 const c={selectedSeason:1,definition:{id:'int-1',category:'international'},seasonData:{
  season:1,provenance:{kind:'authoritative'},seasonState:{phase:'closed',day:56},world:{phase:'closed',seasonNumber:1},
  participants:[a,b,...eliminated],fixtures:[...semiLegs,{phaseId:'final',homeId:'IT-1',awayId:'ENG-1'}],
  history:{season:1,championClubId:'ENG-1',archiveHash:'a'.repeat(64),closedAt:123},
  statistics:{standings:[
   {club:a,won:3,gf:5,ga:3,gd:2,pts:9},
   {club:b,won:2,gf:4,ga:4,gd:0,pts:6},
   ...eliminated.map(club=>({club,won:1,gf:3,ga:4,gd:-1,pts:3}))
  ],teams:[
   {clubKey:'IT-1',w:4,gf:6,ga:5,gd:1},
   {clubKey:'ENG-1',w:5,gf:12,ga:6,gd:6},
   ...eliminated.map(club=>({clubKey:club.countryId+'-'+club.clubId,w:1,gf:3,ga:4,gd:-1}))
  ]}
 }};
 const model=historyViewModel(c);
 assert.equal(model.champion.primaryName,'Cup B');
 assert.equal(model.podium[0].primaryName,'Cup B');
 assert.equal(model.podium[1].primaryName,'Cup A');
 assert.deepEqual(model.semifinalLosers,eliminated,'both semifinal losers share the archive third-place cell');
 assert.equal(model.records.historyBestAttack.value,12,'cup season records include verified knockout goals');
 assert.equal(model.records.historyBestAttack.clubs[0].primaryName,'Cup B');
 assert.equal(model.records.historyMostSeasonWins.value,5,'cup wins include knockout victories');
 assert.equal(model.records.historyMostSeasonPoints.value,9,'points remain the verified league-phase value');
 assert.equal(historyAggregate([model])['all-time'].historyMostTotalGoals.value,12);
 assert.equal(model.players,null,'player records do not yet have an approved source');
 assert.equal(model.records.historyLargestTitleMargin,undefined);
 assert.equal(historyAggregate([model])['all-time'].historyMostPodiums,undefined);
 c.seasonData.fixtures=c.seasonData.fixtures.filter(f=>f.tieId!=='s2');
 assert.deepEqual(historyViewModel(c).semifinalLosers,[],'an incomplete bracket does not assign a shared third place');
});
test('QA-12: shared public History reads sealed prior seasons through anonymous competition projections, not Admin endpoints',()=>{
 const history=readFileSync(new URL('../assets/authoritative-history.mjs',import.meta.url),'utf8');
 const page=readFileSync(new URL('../assets/competition-page.js',import.meta.url),'utf8');
 assert.match(history,/\/api\/competitions\//);
 assert.match(history,/validateAuthoritativeSeason\(input,target,manifest\)/);
 assert.match(history,/adaptAuthoritativeSeason\(checked,target,manifest\)/);
 assert.match(history,/const completed=closedHistorySeasonNumbers\(world\)/);
 assert.match(history,/credentials:'omit'/);
 assert.doesNotMatch(history,/\/api\/admin\//);
 assert.match(page,/manifest,isDev:\(\)=>activeDebugSeason!==null/);
 assert.match(page,/fc:competition-route-change',history\.render/);
});

test('QA-12: History fetches previous closed season from the canonical world even while the selected current season has no payload',async()=>{
 const before=globalThis.window,requests=[],readiness=[];
 let listener;
 const clock={generation:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',seasonNumber:2,phase:'active',revision:2};
 globalThis.window={
  fcWorldState:{get:()=>({source:'authoritative',sourceRevision:0,world:clock}),
   subscribe(fn){listener=fn;return ()=>{listener=null}}},
  fcCompetitionRoute:{get:()=>({view:'history',season:'2'})},
  fcStandingsLoading:{beginView:()=>()=>{}},
  fcHistorySetReady(value){readiness.push(value)}
 };
 try{
  const panel={querySelectorAll:()=>[],querySelector:()=>null};
  const mounted=mountAuthoritativeHistory(panel,{
   getContext:()=>({definition:{id:'IT-1',category:'domestic'},currentDefinition:{id:'IT-1'},selectedSeason:2,seasonData:null}),
   manifest:{},document:{},
   fetchJson:async path=>{requests.push(path);throw Error('Deliberate request failure after observing attempted closed-season read')}
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,['/api/competitions/IT-1/seasons/1'],'missing Season2 data must not block the closed Season1 history request');
  assert.ok(readiness.includes(false),'History remains pending until its own provider settles');
  assert.equal(readiness.at(-1),true,'a failed verified read ends in an explicit provider error rather than pretending no season completed');
  assert.equal(typeof listener,'function','History listens to the canonical world clock directly');
  mounted.destroy();assert.equal(listener,null);
 }finally{if(before===undefined)delete globalThis.window;else globalThis.window=before}
});

test('QA-12: History settles a missing public world without claiming zero completed seasons',()=>{
 const before=globalThis.window,readiness=[];
 globalThis.window={
  fcWorldState:{get:()=>({source:'authoritative',world:null}),subscribe:()=>()=>{}},
  fcCompetitionRoute:{get:()=>({view:'history'})},
  fcHistorySetReady(value){readiness.push(value)}
 };
 try{
  const mounted=mountAuthoritativeHistory({querySelectorAll:()=>[],querySelector:()=>null},{
   getContext:()=>({definition:{id:'IT-1'},selectedSeason:2,seasonData:null}),
   manifest:{},document:{}
  });
  assert.equal(readiness.at(-1),false,'missing world initially holds the History loading shell');
  mounted.settleUnavailable();
  assert.equal(readiness.at(-1),true,'terminal source unavailability releases the loading shell');
  mounted.destroy();
 }finally{if(before===undefined)delete globalThis.window;else globalThis.window=before}
});

test('QA-12: canonical world unavailability releases History only on a confirmed terminal source failure',()=>{
 const original=globalThis.window,readiness=[];
 let worldStatus='pending',subscriber;
 globalThis.window={
  fcWorldState:{get:()=>({source:'authoritative',world:null,worldStatus}),subscribe(fn){subscriber=fn;return()=>{subscriber=null}}},
  fcCompetitionRoute:{get:()=>({view:'history',season:'2'})},
  fcHistorySetReady:ready=>readiness.push(ready)
 };
 try{
  const component=mountAuthoritativeHistory({querySelectorAll:()=>[],querySelector:()=>null},{
   getContext:()=>({definition:{id:'IT-1'},selectedSeason:2,seasonData:null}),
   manifest:{},document:{}
  });
  assert.equal(readiness.at(-1),false,'before the public clock responds, History remains in its first-paint skeleton');
  worldStatus='unavailable';subscriber();
  assert.equal(readiness.at(-1),true,'a verified terminal unavailable clock releases the shell');
  component.destroy();
 }finally{if(original===undefined)delete globalThis.window;else globalThis.window=original}
});

test('QA-12: a changed current-world revision restarts the prior-season record request, not a stale error',async()=>{
 const before=globalThis.window,requests=[],controllers=[];
 const world={generation:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',seasonNumber:2,phase:'active',revision:4};
 let listener;
 globalThis.window={
  fcWorldState:{get:()=>({source:'authoritative',world}),subscribe(fn){listener=fn;return()=>{listener=null}}},
  fcCompetitionRoute:{get:()=>({view:'history',season:'2'})},
  fcHistorySetReady(){},
  fcStandingsLoading:{beginView:()=>()=>{}}
 };
 try{
  const mounted=mountAuthoritativeHistory({querySelectorAll:()=>[],querySelector:()=>null,dataset:{}},{
   getContext:()=>({definition:{id:'IT-1',category:'domestic'},currentDefinition:{id:'IT-1'},selectedSeason:2,seasonData:null}),
   manifest:{},document:{},
   fetchJson:async (url,{signal})=>{requests.push({url,signal});return new Promise(()=>{})}
  });
  assert.equal(requests.length,1,'Season1 history read starts on canonical world revision 4');
  const staleListener=listener;
  world.revision=5;listener();
  assert.equal(requests.length,2,'a new world revision starts a separate historical read');
  assert.equal(requests[0].signal.aborted,true,'stale History read is explicitly aborted');
  assert.equal(requests[1].signal.aborted,false);
  mounted.destroy();
  assert.equal(requests[1].signal.aborted,true);
  world.revision=6;staleListener();mounted.render();mounted.settleUnavailable();mounted.destroy();
  assert.equal(requests.length,2,'retired History callbacks cannot restart public reads');
 }finally{if(before===undefined)delete globalThis.window;else globalThis.window=before}
});

test('a verified active season breaks a record of two and contributes once at closure',()=>{
 const previous=context();
 previous.seasonData.statistics.standings=[{...row,gf:2}];
 const archived=historyViewModel(previous);
 const current=context();
 current.selectedSeason=current.seasonData.season=2;
 Object.assign(current.seasonData,{history:null,world:{seasonNumber:2,phase:'active'},seasonState:{phase:'active'},playerCoverage:true});
 Object.assign(current.seasonData.statistics,{standings:[{...row,gf:3}],teams:[{mp:1}],players:[{playerId:8,goals:3}]});
 const live=historyViewModel(current);
 assert.equal(live.players[0].goals,3);
 assert.deepEqual(live.podium,[]);
 const summary=historyAggregate([archived,live]);
 assert.equal(summary.season.historyBestAttack.value,3);
 assert.equal(summary['all-time'].historyMostTotalGoals.value,5);
 current.seasonData.seasonState.phase='closed';
 current.seasonData.history={...previous.seasonData.history,season:2};
 assert.equal(historyAggregate([archived,historyViewModel(current)])['all-time'].historyMostTotalGoals.value,5);
});

test('Public authoritative History uses the same club popup as Debug and Players',()=>{
 const source=readFileSync(new URL('../assets/authoritative-history.mjs',import.meta.url),'utf8');
 assert.match(source,/window\.fcHistoryDialog\.openClubs\(/);
 assert.match(source,/entries:record\.entries/);
 assert.match(source,/trigger,identity,seasonLink/);
 assert.match(source,/aria-haspopup','dialog/);
 assert.doesNotMatch(source,/dialog\.append\(line\)/);
});


test('PERF-API-02: History avoids a duplicate HTTP season GET only for a verified warm season, invalidates on revision',async()=>{
 const previous=globalThis.window;
 const currentWorld={schemaVersion:1,generation:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  seasonNumber:2,revision:4,day:7,phase:'active'};
 const cached={...context().seasonData,world:{...currentWorld},
  seasonState:{day:56,phase:'closed'}};
 let revisionListener;
 const requests=[],cacheReads=[],readiness=[];
 const snapshot=()=>({source:'authoritative',sourceRevision:0,worldStatus:'ready',world:currentWorld});
 globalThis.window={
  fcWorldState:{get:snapshot,subscribe(fn){revisionListener=fn;return ()=>{revisionListener=null}}},
  fcCompetitionRoute:{get:()=>({view:'history',season:'2'})},
  fcStandingsLoading:{beginView:()=>()=>{}},
  fcHistorySetReady(ready){readiness.push(ready)}
 };
 const mount=(findCached)=>mountAuthoritativeHistory(
  {querySelectorAll:()=>[],querySelector:()=>null,dataset:{}},{
   getContext:()=>({selectedSeason:2,definition:{id:'IT-1',category:'domestic'},
    currentDefinition:{id:'IT-1',category:'domestic'},seasonData:null}),
   manifest:{},document:{},
   readCachedSeason:findCached,
   fetchJson:async path=>{requests.push(path);throw Error('Intentional network trace boundary')}
  });
 try{
  // Cold baseline: the historical reader starts exactly one genuine API GET.
  const cold=mount(()=>null);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,['/api/competitions/IT-1/seasons/1']);
  cold.destroy();requests.length=0;
  // Standings previously selected and verified Season 1 under the same world.
  const warm=mount(args=>{cacheReads.push(args);return {data:cached}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(cacheReads.length,1);
  assert.equal(cacheReads[0].snapshot.world.revision,4);
  assert.deepEqual(requests,[],'warm History uses 0 feature GETs for the already verified Season 1');
  assert.equal(readiness.at(-1),true);
  // An advancing world must not reuse the previous revision or old archive.
  currentWorld.revision=5;
  revisionListener();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,['/api/competitions/IT-1/seasons/1'],
   'revision mismatch causes the canonical public HTTP read to run again');
  assert.equal(readiness.at(-1),true,'failed fresh read settles without leaking old records');
  warm.destroy();
 }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous}
});

test('PERF-API-02: History source integration preserves canonical cache keys and validation fallback',()=>{
 const source=readFileSync(new URL('../assets/authoritative-history.mjs',import.meta.url),'utf8');
 const page=readFileSync(new URL('../assets/competition-page.js',import.meta.url),'utf8');
 assert.match(page,/readCachedSeason:\(\{competitionId,season,snapshot\}\)=>seasonReadCache\.find/);
 assert.match(source,/validateAuthoritativeSeason\(input,target,manifest\)/);
 assert.match(source,/adaptAuthoritativeSeason\(checked,target,manifest\)/);
 assert.match(source,/clock\.sourceRevision/);
 assert.match(source,/world\.revision,world\.seasonNumber,world\.day,world\.phase/);
});

test('RECORDS-LATEST-01: verified extremes retain the newest tied season and preserve all results',()=>{
 const make=(season,gf,ga)=>{const model=historyViewModel(context());return {...model,season,records:{...model.records,historyBestAttack:{value:gf,clubs:[club]},historyBestDefence:{value:ga,clubs:[club]}}}};
 const seasons=[make(9,60,10),make(11,59,11),make(10,60,10)];
 const result=historyAggregate(seasons).season;
 assert.deepEqual(result.historyBestAttack.entries.map(e=>e.season),[10,9]);
 assert.deepEqual(result.historyBestDefence.entries.map(e=>e.season),[10,9]);
 const next=historyAggregate([...seasons,make(12,61,9)]).season;
 assert.equal(next.historyBestAttack.entries[0].season,12);
 assert.equal(next.historyBestDefence.entries[0].season,12);
 assert.deepEqual(seasons.map(s=>s.season),[9,11,10]);
 assert.deepEqual(historyAggregate([]).season,{});
});
