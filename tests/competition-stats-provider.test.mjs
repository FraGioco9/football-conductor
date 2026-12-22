import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {aggregatePreviewStats} from '../tools/dev-competition-stats-data.mjs';
import {createPreviewStandings,readPreviewProgress,previewSeasonMatchdays,readDebugCompetitionStatistics,readDebugMatchProgress} from '../tools/dev-standings-preview-data.mjs';
import {loadCompetitionCatalogue} from '../tools/competition-catalogue.mjs';
const manifest=JSON.parse(readFileSync(new URL('../competitions/_shared/manifest.json',import.meta.url)));
function fixture(id='IT-1',duringAggregation=()=>{}){
 const source=readFileSync(new URL('../tools/dev-competition-stats-client.mjs',import.meta.url),'utf8');
 const start=source.indexOf('function createStatsPreviewProvider()'),end=source.indexOf('// Start the protected competition provider');
 assert.ok(start>=0&&end>start,'protected Stats provider must be separate from public presentation');
 const division=manifest.divisions.find(d=>d.id==='IT-1'),definition=loadCompetitionCatalogue().find(d=>d.id===id);
 const results=createPreviewStandings(division,15).fixtures;
 const stored=new Map([['football-conductor:standings-dev-season','1'],['football-conductor:standings-dev-matchdays','15'],['football-conductor:standings-dev-preview','on']]);
 const sessionStorage={getItem:key=>stored.get(key)??null};
 const window={fcDebugEnabled:true,fcCompetitionDivision:division,events:{},fcCompetitionContext:{definition,selectedSeason:1,revision:1,seasonData:{season:1,rulesVersion:definition.rules.version,participants:division.clubs,fixtures:null,results,statistics:{standings:[]},status:'partial'}},
  addEventListener(name,fn){this.events[name]=fn},removeEventListener(name){delete this.events[name]}};
 let publications=0;
 window.fcCompetitionContextApi={replaceSeasonData(data,expected){assert.equal(expected,window.fcCompetitionContext.revision);publications++;window.fcCompetitionContext={...window.fcCompetitionContext,revision:expected+1,seasonData:data};return true}};
 const make=runInNewContext(source.slice(start,end)+';createStatsPreviewProvider',{window,sessionStorage,aggregatePreviewStats,readPreviewProgress,previewSeasonMatchdays,readDebugMatchProgress,
  readDebugCompetitionStatistics:(...args)=>{const statistics=readDebugCompetitionStatistics(...args);duringAggregation();return statistics},document:{documentElement:{dataset:{fcDevCurrentSeason:'1'}}}});
 return {provider:make(),window,stored,publications:()=>publications};
}
test('STATS-PROVIDER: protected domestic adapter publishes actual aggregates and preserves other statistics',async()=>{
 const r=fixture();assert.equal(await r.provider.refresh(),true);
 const data=r.window.fcCompetitionContext.seasonData;
 assert.equal(data.statistics.overview.matchesPlayed,120);assert.equal(data.statistics.teams.length,16);
 assert.equal(data.statistics.teams[0].clubKey.startsWith('IT-'),true);
 assert.deepEqual(Array.from(data.statistics.standings),[]);
 assert.equal(await r.provider.refresh(),false,'own publication must not recurse');assert.equal(r.publications(),1);
});
test('STATS-PROVIDER: late Season 1 aggregation cannot repopulate a newer season or inactive Debug state',async()=>{
 for(const inactive of [false,true]){
  let superseded=0;
  const r=fixture('IT-1',()=>{
   superseded++;
   r.window.fcCompetitionContext={...r.window.fcCompetitionContext,revision:2,selectedSeason:inactive?1:2,seasonData:null};
   if(inactive)r.stored.set('football-conductor:standings-dev-season','0');
  });
  assert.equal(await r.provider.refresh(),false);assert.equal(superseded,1,'aggregation ran before it was superseded');assert.equal(r.window.fcCompetitionContext.seasonData,null);assert.equal(r.publications(),0);
 }
});
test('STATS-PROVIDER: public cups, disabled DEV and unmatched progress never invoke domestic generation',async()=>{
 for(const mode of ['cup','disabled','progress']){
  const r=fixture(mode==='cup'?'int-1':'IT-1');
  if(mode==='disabled')r.stored.set('football-conductor:standings-dev-preview','off');
  if(mode==='progress')r.stored.set('football-conductor:standings-dev-matchdays','16');
  assert.equal(await r.provider.refresh(),false);assert.equal(r.publications(),0);
 }
});
test('STATS-PROVIDER-POINTS: protected aggregation follows configured points without changing scores',()=>{
 const division=manifest.divisions.find(d=>d.id==='IT-1'),definition=structuredClone(loadCompetitionCatalogue().find(d=>d.id===division.id));
 definition.rules.phases[0].points.win=2;
 const stats=aggregatePreviewStats({...division,rules:definition.rules},15);
 for(const team of stats.teams){assert.equal(team.points,2*team.w+team.d);assert.equal(team.ppg,team.points/15)}
});
test('STATS-PROVIDER-SEASONS: Stats consumes the selected shared season for all four DEV seasons',async()=>{
 for(const season of [1,2,3,4]){
  const r=fixture();r.stored.set('football-conductor:standings-dev-season',String(season));
  const context=r.window.fcCompetitionContext;context.selectedSeason=season;context.seasonData.season=season;
  context.seasonData.results=createPreviewStandings(r.window.fcCompetitionDivision,15,season).fixtures;
  assert.equal(await r.provider.refresh(),true);assert.equal(r.window.fcCompetitionContext.seasonData.season,season);
  assert.equal(r.window.fcCompetitionContext.seasonData.statistics.overview.matchesPlayed,120);
 }
});

test('STATS-PROVIDER: protected startup exposes only the canonical FC provider global',async()=>{
 const source=readFileSync(new URL('../tools/dev-competition-stats-client.mjs',import.meta.url),'utf8');
 const startup=source.slice(source.indexOf('// Start the protected competition provider'));
 assert.doesNotMatch(startup,/faDevStatsProvider/);
 for(const club of [false,true]){
  let calls=0;const window={},provider={refresh:async()=>{calls++}};
  await runInNewContext('(async()=>{'+startup+'})()',{window,document:{getElementById:()=>club?{}:null},createStatsPreviewProvider:()=>provider});
  assert.equal(window.fcDevStatsProvider,club?undefined:provider);assert.equal(calls,club?0:1);
 }
});
