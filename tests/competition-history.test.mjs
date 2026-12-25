import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createPreviewStandings} from '../tools/dev-standings-preview-data.mjs';
import * as previewData from '../tools/dev-standings-preview-data.mjs';
const client=readFileSync(new URL('../tools/dev-standings-preview-client.mjs',import.meta.url),'utf8');
const manifest=JSON.parse(readFileSync(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
const plain=value=>JSON.parse(JSON.stringify(value));
function records(seasons,played=seasons){
 const start=client.indexOf('function historyRecords('),end=client.indexOf('\nfunction historyNode',start);
 assert.ok(start>=0&&end>start,'History record calculator exists');
 return plain(runInNewContext(client.slice(start,end)+';historyRecords(seasons,played)',{seasons,played}));
}
const club=id=>({countryId:'IT',clubId:id,primaryName:'Club '+id});
const table=(season,ids)=>({season,rows:ids.map(id=>({club:club(id)}))});
test('History progress excludes every unplayed match and completes only prior seasons',()=>{
 assert.equal(typeof previewData.createPreviewHistory,'function');
 for(const division of manifest.divisions){
  for(const [season,days,completed,count] of [[1,0,[],0],[1,15,[],120],[2,13,[1],344],[2,0,[1],240],[2,30,[1,2],480],[4,30,[1,2,3,4],960]]){
   const model=previewData.createPreviewHistory(division,season,days);
   assert.deepEqual(model.completed.map(s=>s.season),completed);
   assert.equal(model.played.reduce((n,s)=>n+s.fixtures.length,0),count);
   assert.ok(model.played.every(s=>s.season<=season&&s.rows.every(r=>r.played===(s.season<season?30:days))));
  }
 }
});
test('Fixtures has a current matchday only for an in-progress season',()=>{
 const cases=[
  [1,0,1,1],[1,15,1,16],[1,29,1,30],[1,30,1,null],
  [2,0,1,null],[2,13,1,null],[2,13,2,14],[2,30,2,null],
  [3,0,1,null],[3,0,2,null],[3,0,3,1],[3,0,4,null]
 ];
 for(const [progressSeason,matchdays,viewed,expected] of cases){
  assert.equal(previewData.previewCurrentMatchday(viewed,{season:progressSeason,matchdays}),expected,
   `progress S${progressSeason}/M${matchdays}, viewed S${viewed}`);
 }
});
test('A partial first season shows the completed-seasons empty state inside Season archive',()=>{
 const start=client.indexOf('  const archive=section("historySeasonArchive"'),end=client.indexOf('  for(const item of [...seasons].reverse()){',start);
 assert.ok(start>=0&&end>start,'Archive layout is isolated for regression testing');
 function create(tag,className=''){
  return {tag,className,children:[],dataset:{},append(...nodes){this.children.push(...nodes)},setAttribute(){}};
 }
 const build=runInNewContext('(seasons)=>{'+client.slice(start,end)+';return archive}',{
  historyNode:create,historyLabel:key=>({...create('span'),dataset:{appI18n:key}}),
  section:(key,id)=>create('section',id)
 });
 const empty=build([]),emptyTable=empty.children[0];
 assert.equal(emptyTable.className,'app-world-standings');
 assert.equal(emptyTable.children.length,1,'No podium header is shown before the first title');
 assert.equal(emptyTable.children[0].dataset.appI18n,'competitionHistoryEmpty');
 assert.equal(emptyTable.children[0].className,'app-competition-empty-row');
 const completed=build([{season:1}]),table=completed.children[0];
 assert.equal(table.children.length,2,'Completed seasons restore the archive header and list');
 assert.equal(table.children[1].className,'app-history-dev-archive');
});
test('Season archive links retain native navigation and guard in-page Standings changes',()=>{
 const start=client.indexOf('  for(const item of [...seasons].reverse()){');
 const end=client.indexOf('  const records=section(null,"app-history-records"',start);
 const helpers=client.slice(client.indexOf('function historyIdentity('),client.indexOf('function historyExpandableHolders('));
 const node=(tag,className='',textContent='')=>({tag,className,textContent,children:[],dataset:{},attributes:{},events:{},
  append(...items){this.children.push(...items)},setAttribute(key,value){this.attributes[key]=value},
  addEventListener(kind,fn){this.events[kind]=fn}});
 const shell={scrollTop:350},page={scrollTop:180};
 const list=node('ol'),changes=[],document={documentElement:{dataset:{}},scrollingElement:page,
  querySelector:selector=>selector==='.fc-shell-content-scroll'?shell:null,
  createTextNode:text=>node('#text','',text)};
 const window={fcCompetitionRoute:{get:()=>({season:'1',view:'history'}),set:(...args)=>changes.push(args)}};
 runInNewContext(helpers+client.slice(start,end),{
  historyNode:node,historyLabel:key=>node('span','',key),document,window,list,
  seasons:[table(1,[1,2,3]),table(2,[4,5,6])],division:{id:'IT-1'}
 });
 assert.equal(list.children.length,2);
 const row=list.children[0].children[0],link=row.children[0];
 assert.equal(row.tag,'div','The whole row must not be a clickable button');
 assert.deepEqual(Object.keys(row.events),[]);
 assert.equal(link.tag,'a');
 assert.equal(link.href,'/competitions/it-1/standings?season=2');
 assert.equal(row.children.length,4,'Keep all three podium identities next to the season link');
 assert.ok(row.children.slice(1).every(rank=>rank.children[1].children[1].tag==='a'));
 assert.equal(link.attributes['aria-pressed'],undefined);
 assert.equal(typeof link.events.click,'function','Primary activation uses the guarded competition router');
 let prevented=0;
 const click={button:0,preventDefault(){prevented++}};
 link.events.click(click);
 assert.equal(prevented,1);
 assert.equal(document.documentElement.dataset.fcDevSeasonTransition,'true');
 assert.deepEqual(plain(changes),[[{season:'2',view:'standings'},{focus:true}]]);
 assert.equal(shell.scrollTop,0,'Archive click resets the application scroll shell');
 assert.equal(page.scrollTop,0,'Archive click resets the document scroll');
 for(const modifiers of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{defaultPrevented:true}])
  link.events.click({...click,...modifiers});
 assert.equal(prevented,1,'Modified clicks retain native new-tab/window behavior');
 assert.equal(changes.length,1);
 const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/app-history-dev-season-button\[aria-pressed=/);
});
test('Shared record ties keep +N adjacent to the club name without adding a card row',()=>{
 const start=client.indexOf('function historyExpandableHolders(');
 const end=client.indexOf('\nasync function renderHistoryPreview()',start);
 assert.ok(start>=0&&end>start);
 function node(tag,className='',textContent=''){
  const item={tag,className,textContent,children:[],parent:null,dataset:{},attributes:{},hidden:false,events:{},
   append(...children){for(const child of children){child.parent=this;this.children.push(child)}},
   replaceWith(next){const i=this.parent.children.indexOf(this);this.parent.children.splice(i,1,next);next.parent=this.parent;this.parent=null},
   querySelector(selector){const name=selector.slice(1);return this.children.find(c=>c.className?.split(' ').includes(name))||
    this.children.map(c=>c.querySelector?.(selector)).find(Boolean)||null},
   addEventListener(kind,fn){this.events[kind]=fn},
   setAttribute(key,value){this.attributes[key]=value},
   getAttribute(key){return this.attributes[key]??null}};
  return item;
 }
 const fn=runInNewContext(client.slice(start,end)+';historyExpandableHolders',{historyNode:node});
 for(const count of [0,1,5]){
  const card=node('article'),holders=node('div');
  for(let i=0;i<count;i++){
   const entry=node('div'),identity=node('span','app-world-club-identity');
   identity.append(node('span','app-world-club-name'));entry.append(identity);holders.append(entry);
  }
  fn(card,holders,'points');
  assert.equal(card.children.length,0,'An expander must never become another card grid item');
  assert.deepEqual(holders.children.map(row=>row.hidden),count===5?[false,true,true,true,true]:holders.children.map(()=>false));
  if(count<2)continue;
  const line=holders.children[0].querySelector('.app-history-tied-club');
  assert.ok(line,'The holder name and +N share an inline wrapper');
  assert.equal(line.children[0].className,'app-world-club-name');
  const trigger=line.children[1];
  assert.equal(trigger.dataset.historyRecordExpand,'points');
  assert.equal(trigger.textContent,'+4');
  assert.equal(trigger.getAttribute('aria-haspopup'),'dialog');
 }
 assert.match(client.slice(start,end),/fcHistoryDialog\.openClubs\(/,
  'DEV club +N must open the shared club dialog');
});
test('Browsing seasons resolves prior/current/future days independently of Debug progress',()=>{
 assert.equal(typeof previewData.previewSeasonMatchdays,'function');
 const stored=new Map([['football-conductor:standings-dev-season','2'],['football-conductor:standings-dev-matchdays','13']]);
 const storage={getItem:key=>stored.get(key)??null};
 const before=[...stored];
 for(const [viewed,days] of [[1,30],[2,13],[3,0],[4,0]]){
  const progress=previewData.readPreviewProgress(storage);
  assert.deepEqual(progress,{season:2,matchdays:13});
  assert.equal(previewData.previewSeasonMatchdays(viewed,progress),days);
 }
 assert.deepEqual([...stored],before,'Browsing never rewrites Debug settings');
 assert.deepEqual(previewData.readPreviewProgress({getItem(){throw Error('blocked')}}),{season:1,matchdays:0});
});
test('History totals include the current partial season and recognize a new attack record before awarding a title',()=>{
 const completed=[{season:1,rows:[{club:club(1),won:20,gf:70,pts:65},{club:club(2),won:18,gf:60,pts:60}]}];
 const partial={season:2,rows:[{club:club(2),won:10,gf:99,pts:33},{club:club(1),won:5,gf:20,pts:18}]};
 const actual=records(completed,[...completed,partial]);
 assert.deepEqual(actual.titles,{value:1,clubs:[club(1)]});
 assert.deepEqual(actual.attack,{value:99,entries:[{club:club(2),season:2}]});
 assert.deepEqual(actual.totalWins,{value:28,clubs:[club(2)]});
 assert.deepEqual(actual.totalGoals,{value:159,clubs:[club(2)]});
 assert.deepEqual(actual.totalPoints,{value:93,clubs:[club(2)]});
});
test('Season 1 Matchday 0 has no historical statistics, holders or champions',()=>{
 const actual=records([]);
 for(const metric of Object.values(actual)){
  assert.equal(metric.value,null);
  assert.deepEqual(metric.clubs??metric.entries,[]);
 }
});
test('Every History route offers exactly six seasonal and six all-time player records without invented data',()=>{
 const routes=['_shared',...manifest.divisions.map(d=>d.id.toLowerCase())];
 for(const route of routes){
  const html=readFileSync(new URL('../competitions/'+route+'/index.html',import.meta.url),'utf8');
  const section=html.match(/<section[^>]*data-history-player-records[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(section,route+' has player records');
  const cards=[...section.matchAll(/<article([^>]*)>([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length,12,route);
  assert.equal(cards.filter(c=>c[1].includes('data-history-scope="season"')).length,6);
  assert.equal(cards.filter(c=>c[1].includes('data-history-scope="all-time"')&&c[1].includes(' hidden')).length,6);
  assert.equal(new Set(cards.map(c=>c[1].match(/data-history-player-record="([^"]+)"/)[1])).size,12);
  assert.ok(cards.every(c=>c[2].includes('data-app-i18n="historyPlayerNoData"')&&!/<strong|data-club-crest/.test(c[2])));
 }
});
test('History goal difference displays positive and negative signs without signing other records',()=>{
 const start=client.indexOf('function historyRecordValue('),end=client.indexOf('\nfunction historyNode',start);
 assert.ok(start>=0&&end>start);
 const format=runInNewContext(client.slice(start,end)+';historyRecordValue');
 assert.equal(format('goalDifference',12),'+12');
 assert.equal(format('goalDifference',-12),'−12');
 assert.equal(format('goalDifference',0),'0');
 assert.equal(format('points',12),'12');
});
test('Points, goal difference and champion margin records preserve seasonal ties and cumulative points',()=>{
 const seasons=[
  {season:2,rows:[{club:club(2),pts:80,gd:40},{club:club(1),pts:70,gd:30},{club:club(3),pts:20,gd:-20}]},
  {season:1,rows:[{club:club(1),pts:80,gd:40},{club:club(2),pts:70,gd:35},{club:club(3),pts:10,gd:-30}]}
 ];
 const result=records(seasons),tied=[{club:club(2),season:2},{club:club(1),season:1}];
 assert.deepEqual(result.points,{value:80,entries:tied});
 assert.deepEqual(result.goalDifference,{value:40,entries:tied});
 assert.deepEqual(result.margin,{value:10,entries:tied});
 assert.deepEqual(result.totalPoints,{value:150,clubs:[club(1),club(2)]});
 assert.deepEqual(records([{season:1,rows:[{club:club(1),pts:50,gd:-2},{club:club(2),pts:50,gd:-3}]}]).margin,{value:0,entries:[{club:club(1),season:1}]});
 assert.equal(records([{season:1,rows:[{club:club(1),gd:-2},{club:club(2),gd:-3}]}]).goalDifference.value,-2);
 assert.deepEqual(records([table(1,[1])]).margin,{value:null,entries:[]});
});
test('Seasonal wins and all-time wins and goals keep distinct winners and tied identities',()=>{
 const result=records([
  {season:1,rows:[{club:club(1),won:25,gf:90},{club:club(2),won:20,gf:80},{club:club(3),won:20,gf:80}]},
  {season:2,rows:[{club:club(1),won:10,gf:10},{club:club(2),won:20,gf:80},{club:club(3),won:20,gf:80}]}
 ]);
 assert.deepEqual(result.wins,{value:25,entries:[{club:club(1),season:1}]});
 assert.deepEqual(result.totalWins,{value:40,clubs:[club(2),club(3)]});
 assert.deepEqual(result.totalGoals,{value:160,clubs:[club(2),club(3)]});
});
test('History player records resolve archived club names across seasons and countries',()=>{
 const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const start=source.indexOf('  const archivedClubNames=new Map();');
 const end=source.indexOf('  function seasonLink(',start);
 assert.ok(start>=0&&end>start,'Historical club lookup exists');
 const window={
  fcCompetitionContext:{
   definition:{category:'international'},
   seasonData:{participants:[{countryId:'IT',clubId:1,primaryName:'Current entrant'}]}
  },
  fcRoutesRegistry:{buildRoute:({country,id})=>'/clubs/'+country+'/'+id+'/overview'}
 };
 const helpers=runInNewContext('(()=>{'+source.slice(start,end)+
  ';return {indexHistoricalClubs,clubName,clubLink};})()',{
  window,locale:()=>({unknown:'Club unavailable'}),
  element:(tag,className,textContent)=>({tag,className,textContent,href:null})
 });
 const archived={countryId:'DE',clubId:1,primaryName:'FC Münchner Freiheit'};
 helpers.indexHistoricalClubs([
  {season:1,teams:[{club:archived}]},
  {season:2,teams:[{club:{countryId:'FR',clubId:3,primaryName:'Historic French club'}}]}
 ]);
 assert.equal(helpers.clubName('DE-1'),'FC Münchner Freiheit');
 assert.equal(helpers.clubLink('DE-1').textContent,'FC Münchner Freiheit');
 assert.equal(helpers.clubLink('DE-1').href,'/clubs/de/1/overview');
 assert.equal(helpers.clubName('FR-3'),'Historic French club');
 assert.equal(helpers.clubName('IT-1'),'Current entrant','Current-season entrants remain a fallback');
 assert.equal(helpers.clubLink('ENG-33').textContent,'Club unavailable','Never expose a raw club ID');
 helpers.indexHistoricalClubs([]);
 assert.equal(helpers.clubName('DE-1'),null,'Old archive names are cleared when the history source changes');
 assert.match(source,/\[\.\.\.archivedClubNames\]/,'Archive identity updates invalidate render caching');
 assert.match(source,/applyRecordSeasons\(seasons\)\{\s*if\(disposed\)return;\s*indexHistoricalClubs\(seasons\)/);
 assert.match(source,/clear\(\)\{if\(disposed\)return;archivedClubNames\.clear\(\)/);
});
test('Public History shows a single empty message only for scopes without verified records',()=>{
 const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const start=source.indexOf('// History record scope'),end=source.indexOf('/* HISTORY-UI-11',start);
 const group=(scopeWithValue,which)=>{
  const grid={hidden:false},empty={hidden:false},selector=which==='team'?'[data-history-team-empty]':'[data-history-player-empty]';
  const cards=['season','all-time'].map(scope=>({dataset:{historyScope:scope},hidden:false,
   querySelector:key=>key==='.app-competition-stat-value'&&scope===scopeWithValue?{}:null}));
  return {grid,empty,cards,querySelector:key=>key==='.app-competition-stat-grid'?grid:key===selector?empty:null,
   querySelectorAll:key=>key==='[data-history-scope]'?cards:[]};
 };
 const team=group('season','team'),players=group('all-time','player');
 const controls=['season','all-time'].map(scope=>({dataset:{historyRecordScope:scope},attrs:{},getAttribute(k){return this.attrs[k]??null},setAttribute(k,v){this.attrs[k]=v}}));
 const events={};
 const panel={dataset:{},getAttribute:()=>null,querySelectorAll:key=>
  key==='[data-history-team-records]'?[team]:
  key==='[data-history-player-records]'?[players]:
  key==='[data-history-record-scope]'?controls:
  key==='[data-history-scope]'?[...team.cards,...players.cards]:[],
  addEventListener:(event,callback)=>{events[event]=callback},contains:()=>true};
 const window={};runInNewContext(source.slice(start,end),{window,document:{getElementById:()=>panel,documentElement:{dataset:{}}}});
 assert.deepEqual([team.grid.hidden,team.empty.hidden,players.grid.hidden,players.empty.hidden],[false,true,true,false],
  'Season shows verified team rows and one player empty message');
 events.click({target:{closest:()=>controls[1]}});
 assert.deepEqual([team.grid.hidden,team.empty.hidden,players.grid.hidden,players.empty.hidden],[true,false,false,true],
  'All-time shows one team empty message and verified player rows');
 events.click({target:{closest:()=>controls[0]}});
 assert.deepEqual([team.grid.hidden,team.empty.hidden,players.grid.hidden,players.empty.hidden],[false,true,true,false],
  'Changing scope never leaves an empty grid visible');
});
test('History scope switch updates all matching controls and cards without changing the route',()=>{
 const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const start=source.indexOf('// History record scope');assert.ok(start>=0);
 const controls=['season','all-time','season','all-time'].map(scope=>({dataset:{historyRecordScope:scope},attrs:{},getAttribute(k){return this.attrs[k]??null},setAttribute(k,v){this.attrs[k]=v}}));
 const cards=['season','all-time','season','all-time'].map(scope=>({dataset:{historyScope:scope},hidden:false}));
 let busy=false;const events={};const panel={dataset:{},getAttribute:k=>k==='aria-busy'?String(busy):null,querySelectorAll:s=>s==='[data-history-record-scope]'?controls:s==='[data-history-scope]'?cards:[],addEventListener:(key,fn)=>events[key]=fn,contains:()=>true};
 const window={};runInNewContext(source.slice(start,source.indexOf('/* HISTORY-UI-11',start)),{document:{getElementById:()=>panel,documentElement:{dataset:{}}},window});
 assert.equal(panel.dataset.historyRecordScope,'season');
 assert.deepEqual(cards.map(c=>c.hidden),[false,true,false,true]);
 busy=true;window.fcSyncHistoryRecords();
 assert.ok(controls.every(c=>c.disabled&&c.attrs['aria-pressed']==='false'));
 events.click({target:{closest:()=>controls[1]}});
 assert.equal(panel.dataset.historyRecordScope,'season','pending scope is inert');
 busy=false;window.fcSyncHistoryRecords();
 assert.ok(controls.every(c=>!c.disabled));
 events.click({target:{closest:()=>controls[1]}});
 assert.equal(panel.dataset.historyRecordScope,'all-time');
 assert.deepEqual(controls.map(c=>c.attrs['aria-pressed']),['false','true','false','true']);
 assert.deepEqual(cards.map(c=>c.hidden),[true,false,true,false]);
 const added={dataset:{historyScope:'season'},hidden:false};cards.push(added);
 window.fcSyncHistoryRecords();assert.equal(added.hidden,true,'A refreshed preview retains the chosen scope');
 events.click({target:{closest:()=>controls[0]}});assert.equal(added.hidden,false);
});
test('History scope does not retain the previous grid height and preserves available scroll',()=>{
  const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
  const start=source.indexOf('// History record scope');
  const scroller={scrollTop:250,scrollLeft:3};
  const grid={style:{},getBoundingClientRect:()=>({height:400})};
  const controls=['season','all-time'].map(scope=>({dataset:{historyRecordScope:scope},attrs:{},getAttribute(k){return this.attrs[k]??null},setAttribute(k,v){this.attrs[k]=v}}));
  let armed=false;
  const cards=['season','all-time'].map(scope=>({dataset:{historyScope:scope},
    get hidden(){return this.value},set hidden(value){this.value=value;if(armed&&value)scroller.scrollTop=0}}));
  const events={};const panel={dataset:{},getAttribute:()=>null,closest:()=>scroller,querySelectorAll:s=>
    s==='[data-history-record-scope]'?controls:s==='[data-history-scope]'?cards:[grid],
    addEventListener:(key,fn)=>events[key]=fn,contains:()=>true};
  runInNewContext(source.slice(start,source.indexOf('/* HISTORY-UI-11',start)),
    {document:{getElementById:()=>panel,documentElement:{dataset:{}}},window:{}});
  armed=true;
  for(const index of [1,0,1,0]){
    events.click({target:{closest:()=>controls[index]}});
    assert.equal(scroller.scrollTop,250);
    assert.equal(scroller.scrollLeft,3);
    assert.equal(grid.style.minHeight,undefined,'No retained minimum height');
  }
});
test('Stats and History use a shared card with uniform bold labels and empty messages',()=>{
 const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 assert.match(css,/\.app-competition-stat-card\{[^}]*display:grid;grid-template-rows:minmax\(var\(--fc-record-heading\),max-content\) auto/);
 assert.match(css,/\.app-competition-stat-label\{[^}]*font-size:\.875rem;font-weight:700/);
 assert.match(css,/\.app-competition-stat-label\{[^}]*font-weight:700/);
 assert.match(css,/\.app-competition-stat-card>\.app-competition-empty,\.app-competition-stat-card>\.fc-dev-stats-empty\{/);
 assert.match(css,/\.app-competition-stat-card\{--fc-record-heading:42px;[^}]*padding:10px 12px/);
 assert.match(css,/\.app-history-record-group \.app-competition-stat-card\{box-sizing:border-box;height:180px;min-height:180px/);
 assert.doesNotMatch(css,/\.app-history-record-group \.app-competition-stat-card\{--fc-record-heading:/);
 assert.match(css,/\.app-history-record-group \.app-competition-stat-card:has\(\.app-competition-stat-value\)\{min-height:160px/);
 assert.match(css,/@media\(max-width:650px\)\{[\s\S]*--fc-record-heading:56px/);
 assert.match(css,/\.app-history-player-card\[data-history-filled="true"\]\{[^}]*min-height:160px/);
 assert.doesNotMatch(css,/\.app-history-player-card\{[^}]*overflow:hidden/);
 assert.doesNotMatch(css,/\.fc-dev-stats-leader-card\{[^}]*height:/);
});
test('Stats and History align label slots while their filled cards grow',()=>{
 const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 const dev=css;
 assert.match(css,/\.app-competition-stat-card--compact\{[^}]*grid-template-rows:minmax\(var\(--fc-record-heading\),max-content\) minmax\(0,1fr\);height:auto;min-height:108px;max-height:none/);
 assert.match(css,/\.app-competition-stat-card--fluid\{[^}]*grid-template-rows:minmax\(var\(--fc-record-heading\),max-content\) auto;[^}]*height:auto;min-height:108px;max-height:none/);
 assert.match(dev,/\.fc-dev-stats-card\.app-competition-stat-card--compact\{[^}]*grid-template-rows:minmax\(var\(--fc-record-heading\),max-content\)/);
 assert.match(dev,/\.fc-dev-stats-leader-card\{[^}]*padding:10px 12px/);
 assert.doesNotMatch(dev,/\.fc-dev-stats-leader-title\{/);
 assert.doesNotMatch(dev,/\.fc-dev-stats-card span\.app-competition-stat-label\{/);
 assert.match(css,/\.app-competition-stat-card>\.app-competition-stat-label\{align-self:start;justify-self:stretch\}/);
});
test('History improved layout preserves archive navigation, confirmed records and single empty statuses',()=>{
 const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 const page=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const app=readFileSync(new URL('../assets/app.js',import.meta.url),'utf8');
 assert.match(client,/app-history-dev-archive-champion/);
 assert.match(client,/seasonLink\.href="\/competitions\/"/);
 assert.match(client,/if\(result\.value===null\)continue/);
 assert.match(client,/const holders=historyNode\("div","app-history-record-holders"\)/);
 assert.doesNotMatch(client,/historyProvisional|app-history-provisional/);
 assert.doesNotMatch(css,/app-history-provisional/);
 assert.match(page,/empty\.className='app-competition-status app-history-record-empty-state'/);
 assert.match(page,/empty=element\('p','app-competition-status app-history-record-empty-state'/);
 assert.match(css,/\.app-history-record-group>\.app-history-record-empty-state\{[^}]*margin:0;padding:14px 2px;[^}]*font-size:\.85rem/);
 assert.doesNotMatch(css,/\.app-history-player-empty-state|\.app-history-team-empty-state/);
 assert.match(page,/data-history-team-empty/);
 assert.match(page,/data-history-player-empty/);
 assert.match(page,/grid\.hidden=!filled;empty\.hidden=filled/);
 assert.match(css,/\.app-history-dev-archive-champion\{opacity:1;font-weight:750\}/);
 assert.match(css,/@media\(max-width:360px\)/);
 for(const lang of ['en','de','es','fr','it']){
  const start=app.indexOf('    '+lang+': {'),end=app.indexOf('\n    }',start);
  assert.ok(start>=0&&end>start);
  assert.doesNotMatch(app.slice(start,end),/historyProvisional:/);
  for(const key of ['historyShowAll','historyShowLess'])
   assert.equal((app.slice(start,end).match(new RegExp('\\b'+key+':','g'))||[]).length,1,lang+' '+key);
 }
});
test('Stats Teams rows align rank, crest, wrapping name and numeric value without fixed card height',()=>{
 const source=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 assert.match(source,/\.fc-dev-stats-top li\{[^}]*grid-template-columns:24px minmax\(0,1fr\) minmax\(3\.5ch,auto\)/);
 assert.match(source,/\.fc-dev-stats-top li>strong\{[^}]*justify-self:end;[^}]*text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums/);
 assert.match(source,/\.fc-dev-stats-top \.fc-dev-stats-team-name\{[^}]*white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere/);
 assert.match(source,/\.fc-dev-stats-top \.app-world-club-identity\{[^}]*align-items:center;min-width:0/);
 assert.match(source,/\.fc-dev-stats-top \.app-world-club-crest-placeholder\{flex-shrink:0\}/);
 assert.doesNotMatch(source,/\.fc-dev-stats-top \.app-world-club-identity>span:last-child\{overflow:hidden/);
 assert.doesNotMatch(source,/\.fc-dev-stats-top\{[^}]*overflow-y:auto/);
});
test('DEV Stats labels and messages use the five-language app dictionary',()=>{
 const app=readFileSync(new URL('../assets/app.js',import.meta.url),'utf8');
 const dev=readFileSync(new URL('../assets/competition-stats.js',import.meta.url),'utf8');
 const names=['en','de','es','fr','it'];
 const keys=['statsDevOverview','statsDevTeams','statsDevPlayers','statsDevGoals',
 'statsDevAssists','statsDevAverageRating','statsDevCleanSheets','statsDevMatchesPlayed',
 'statsDevTotalGoals','statsDevGoalsPerMatch','statsDevGoalsScored','statsDevFewestConceded',
 'statsDevWins','statsDevPointsPerMatch','statsDevGoalDifference','statsDevUnbeatenStreak',
 'statsDevNoData','statsDevNoPlayerData','statsDevShowAll','statsDevClose','statsDevUnavailable'];
 for(const lang of names){
  const start=app.indexOf('    '+lang+': {'),end=app.indexOf('\n    }',start);
  assert.ok(start>=0&&end>start,'Language block '+lang);
  const segment=app.slice(start,end);
  for(const key of keys)assert.equal((segment.match(new RegExp('\\b'+key+':','g'))||[]).length,1,lang+' '+key);
 }
 assert.match(dev,/node\.dataset\.appI18n=key/);
 assert.match(dev,/window\.fcAppRenderLanguage\?\.\(\)/);
 assert.match(dev,/close\.dataset\.appAria='statsDevClose'/);
 assert.match(dev,/current\.setAttribute\('aria-labelledby',title\.id\)/);
 assert.doesNotMatch(dev,/aria-label",label\+" leaderboard"/);
});
test('Stats DEV switches language through the shared live translation renderer',()=>{
 const source=readFileSync(new URL('../assets/app.js',import.meta.url),'utf8');
 const begin=source.indexOf('  const copies = {'),end=source.indexOf('  const worldCountryNames',begin);
 const rendererStart=source.indexOf('  function language() {'),rendererEnd=source.indexOf('  function renderView() {',rendererStart);
 assert.ok(begin>=0&&end>begin&&rendererStart>0&&rendererEnd>rendererStart);
 const code=source.slice(begin,end)+
   '\n const worldCountryNames={};'+
   '\n const words=()=>document.querySelectorAll("[data-app-i18n]");'+
   '\n const accessible=()=>document.querySelectorAll("[data-app-aria]");'+
   source.slice(rendererStart,rendererEnd)+'\n;({renderLanguage,copies})';
 const labels=['statsDevOverview','statsDevTeams','statsDevPlayers','statsDevGoals','statsDevNoData','statsDevShowAll']
   .map(key=>({dataset:{appI18n:key},textContent:'English fallback'}));
 const close={dataset:{appAria:'statsDevClose'},setAttribute(key,value){this[key]=value}};
 const document={documentElement:{lang:'en'},title:'',
   querySelectorAll(selector){return selector==='[data-app-i18n]'?labels:selector==='[data-app-aria]'?[close]:[]},
   getElementById(){return null}};
 const api=runInNewContext(code,{document,window:{location:{pathname:'/competitions/it-1'}}});
 for(const lang of ['en','de','es','fr','it']){
   document.documentElement.lang=lang;
   api.renderLanguage();
   assert.equal(document.title,api.copies[lang].navCompetitions+' — Football Conductor');
   for(const node of labels)assert.equal(node.textContent,api.copies[lang][node.dataset.appI18n]);
   assert.equal(close['aria-label'],api.copies[lang].statsDevClose);
 }
 assert.notEqual(api.copies.de.statsDevOverview,api.copies.en.statsDevOverview);
 assert.notEqual(api.copies.it.statsDevTeams,api.copies.en.statsDevTeams);
});
test('Seasonal attack and defence records retain every tied club and season, including zero conceded',()=>{
 const seasons=[
  {season:2,rows:[{club:club(1),gf:90,ga:0},{club:club(2),gf:70,ga:20}]},
  {season:1,rows:[{club:club(1),gf:90,ga:10},{club:club(2),gf:90,ga:0}]}
 ];
 const result=records(seasons);
 assert.deepEqual(result.attack,{value:90,entries:[{club:club(1),season:2},{club:club(1),season:1},{club:club(2),season:1}]});
 assert.deepEqual(result.defence,{value:0,entries:[{club:club(1),season:2},{club:club(2),season:1}]});
 assert.deepEqual(records([]).attack,{value:null,entries:[]});
 assert.deepEqual(records([table(1,[1,2,3])]).defence,{value:null,entries:[]});
});
test('History records count titles, podium ties and consecutive seasons by club identity',()=>{
 const result=records([table(1,[1,2,3,4]),table(2,[1,3,2,4]),table(3,[2,1,4,3]),table(4,[2,4,3,1])]);
 assert.deepEqual(result.titles,{value:2,clubs:[club(1),club(2)]});
 assert.deepEqual(result.podiums,{value:4,clubs:[club(2)]});
 assert.deepEqual(records([table(1,[1,2,3]),table(2,[3,1,2])]).podiums,{value:2,clubs:[club(1),club(2),club(3)]});
 assert.deepEqual(result.streak,{value:2,clubs:[club(1),club(2)]});
});
test('History record streaks break across missing seasons and club names do not merge identities',()=>{
 const seasons=[table(1,[1,2,3]),table(3,[1,2,3])];
 seasons.forEach(s=>s.rows.forEach(r=>r.club.primaryName='Same name'));
 const result=records(seasons);
 assert.equal(result.streak.value,1);
 assert.equal(result.titles.clubs.length,1);
 assert.equal(result.podiums.clubs.length,3);
});
test('History totals reconcile with all 16 deterministic four-season final tables',()=>{
 for(const division of manifest.divisions){
  const seasons=[1,2,3,4].map(season=>({season,rows:createPreviewStandings(division,30,season).rows}));
  const actual=records(seasons);
  for(const [metric,field,extreme] of [['attack','gf',Math.max],['defence','ga',Math.min],['wins','won',Math.max],['points','pts',Math.max],['goalDifference','gd',Math.max]]){
   const value=extreme(...seasons.flatMap(s=>s.rows.map(row=>row[field])));
   assert.equal(actual[metric].value,value,division.id+' '+metric);
   assert.deepEqual(actual[metric].entries,seasons.flatMap(s=>s.rows.filter(row=>row[field]===value).map(row=>({club:row.club,season:s.season}))).sort((a,b)=>b.season-a.season));
  }
  const margin=Math.max(...seasons.map(s=>s.rows[0].pts-s.rows[1].pts));
  assert.deepEqual(actual.margin,{value:margin,entries:seasons.filter(s=>s.rows[0].pts-s.rows[1].pts===margin).map(s=>({club:s.rows[0].club,season:s.season})).sort((a,b)=>b.season-a.season)});
  for(const [metric,field] of [['totalWins','won'],['totalGoals','gf'],['totalPoints','pts']]){
   const totals=new Map();for(const {rows} of seasons)for(const row of rows)totals.set(row.club.clubId,(totals.get(row.club.clubId)||0)+row[field]);
   const value=Math.max(...totals.values());assert.equal(actual[metric].value,value);
   assert.deepEqual(actual[metric].clubs.map(c=>c.clubId),[...totals].filter(([,n])=>n===value).map(([id])=>id));
  }
  const titles=new Map(),podiums=new Map();
  for(const {rows} of seasons){
   assert.equal(rows.length,16);assert.ok(rows.every(r=>r.played===30));
   titles.set(rows[0].club.clubId,(titles.get(rows[0].club.clubId)||0)+1);
   for(const row of rows.slice(0,3))podiums.set(row.club.clubId,(podiums.get(row.club.clubId)||0)+1);
  }
  for(const [key,counts] of [['titles',titles],['podiums',podiums]]){
   const max=Math.max(...counts.values());assert.equal(actual[key].value,max,division.id);
   assert.deepEqual(actual[key].clubs.map(c=>c.clubId).sort((a,b)=>a-b),[...counts].filter(([,n])=>n===max).map(([id])=>id).sort((a,b)=>a-b));
  }
 }
});
test('DEV selected season preserves deep links and router selections for seasons 1 through 6',()=>{
 const start=client.indexOf('function availablePreviewSeasons('),end=client.indexOf('\nasync function setMatchdays',start);
 assert.ok(start>=0,'Shared season availability reader exists');
 for(const season of [1,2,3,4,5,6]){
  const context={DEBUG_MAX_SEASON:6,document:{documentElement:{dataset:{fcDevSeasons:'1,2,3,4,5,6'}}},window:{location:{href:'http://app.localhost:2000/competitions/it-1?season='+season},fcCompetitionRoute:{get:()=>({season:'1'})}},URL,routeSeasonOverride:null};
  assert.equal(runInNewContext(client.slice(start,end)+';selectedSeason()',context),season);
  context.routeSeasonOverride=season;context.window.location.href='http://app.localhost:2000/competitions/it-1?season=1';
  assert.equal(runInNewContext(client.slice(start,end)+';selectedSeason()',context),season);
 }
});
test('History discards a pending render after debug is disabled and restores the localized empty state',async()=>{
 const start=client.indexOf('let historyRenderVersion=0;'),end=client.indexOf('\nlet transition=',start);
 let resolveFetch,enabled=true,renders=0,generated=0;
 const status={dataset:{appI18n:'competitionHistoryEmpty'},hidden:false,setAttribute(){}};
 const error={hidden:true};
 const panel={querySelector(selector){return selector==='[data-history-empty]'?status:selector==='[data-history-error]'?error:null}};
 const context={
  window:{fcCompetitionRoute:{get:()=>({view:'history',season:'4'})},fcAppRenderLanguage(){renders++}},
  document:{getElementById:()=>panel,createElement(){generated++;throw Error('Stale render constructed DOM')}},
  debugSeason:4,matchdays:15,isPreviewEnabled:()=>enabled,fetch:()=>new Promise(resolve=>{resolveFetch=resolve}),console
 };
 const api=runInNewContext(client.slice(start,end)+';({renderHistoryPreview,clearHistoryPreview})',context);
 const pending=api.renderHistoryPreview();
 assert.equal(status.hidden,true,'History stays silent while data is loading');
 assert.equal(status.dataset.appI18n,'competitionHistoryEmpty');
 enabled=false;api.clearHistoryPreview();
 assert.equal(status.dataset.appI18n,'competitionHistoryEmpty');assert.equal(status.hidden,false);assert.ok(renders>=1);
 resolveFetch({ok:true,json:async()=>manifest});await pending;
 assert.equal(generated,0,'Disabled preview must not construct or commit a stale result');
});

test('Selecting a History season guards Safari first paint before revealing Standings',()=>{
 const start=client.indexOf('function openHistorySeason('),end=client.indexOf('\nasync function renderHistoryPreview',start);
 assert.ok(start>=0&&end>start,'History season navigation exists');
 for(const season of [1,2,3,4]){
  const calls=[],shell={scrollTop:280},page={scrollTop:140};
  const document={documentElement:{dataset:{}},scrollingElement:page,querySelector:selector=>selector===".fc-shell-content-scroll"?shell:null};
  const window={fcCompetitionRoute:{
   get:()=>({season:'4',view:'history'}),
   set:(patch,options)=>{
    if(season!==4)assert.equal(document.documentElement.dataset.fcDevSeasonTransition,'true',
      'The guard must exist before the router makes old Standings visible');
    calls.push([plain(patch),plain(options)]);
   }
  }};
  runInNewContext(client.slice(start,end)+';openHistorySeason(season)',{window,document,season});
  assert.deepEqual(calls,[[{season:String(season),view:'standings'},{focus:true}]]);
  assert.equal(shell.scrollTop,0,'Archive season opens Standings at the shell top');
  assert.equal(page.scrollTop,0,'Archive season clears document scroll without changing history routing');
  assert.equal(document.documentElement.dataset.fcDevSeasonTransition,season===4?undefined:'true');
 }
});

test('Restoring debug waits for History before completing the first-paint release',async()=>{
 const start=client.indexOf('let transition=Promise.resolve();'),end=client.indexOf('\n// World History consumes',start);
 assert.ok(start>=0&&end>start,'Extract only the preview transition, not independent route bootstraps');
 let finishHistory,settled=false;
 const historyReady=new Promise(resolve=>{finishHistory=resolve});
 const context={previewState:'OFF',activePreview:null,historyPath:false,validPath:['/competitions/it-1','it-1'],
  boot:async()=>()=>{},widgetRoot:{syncVisibility(){}},syncHistoryPreview:()=>historyReady,
  FLAG:'preview',sessionStorage:{setItem(){}},window:{dispatchEvent(){}},CustomEvent:class{},console};
 const toggle=runInNewContext(client.slice(start,end)+';setPreviewEnabled',context);
 const pending=toggle(true).then(value=>{settled=true;return value});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(settled,false,'The preview must not reveal the shorter empty History before its populated layout is ready');
 finishHistory();assert.equal(await pending,true);
});


test('loaded DEV History mounts record groups before Season archive without affecting season links',()=>{
 const makeArchive=client.indexOf('  const archive=section("historySeasonArchive"');
 const makeRecords=client.indexOf('  const records=section(null,"app-history-records"',makeArchive);
 const reappend=client.indexOf('root.append(archive);',makeRecords);
 const commit=client.indexOf('panel.append(root);',makeRecords);
 assert.ok(makeArchive>0&&makeRecords>makeArchive&&reappend>makeRecords&&commit>reappend,
  'the archive is moved below the completed records just before committing the preview DOM');
});

test('Optional +N stays beside the name while player and club lines match the skeleton',()=>{
 const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 const assertRule=(selector,parts)=>{
  const start=css.lastIndexOf('\n'+selector+'{');
  assert.ok(start>=0,'Missing rule: '+selector);
  const declaration=css.slice(start+selector.length+2,css.indexOf('}',start));
  for(const part of parts)assert.ok(declaration.includes(part),selector+' must include '+part);
 };
 // Team records use the same three rows for tied/untied values and skeletons.
 assertRule('#competition-panel-history .app-history-dev-record',[
  'grid-template-rows:minmax(var(--fc-record-heading),max-content) auto minmax(0,1fr)'
 ]);
 assertRule('#competition-panel-history .app-history-dev-record>.app-history-record-holders',[
  'grid-column:1/-1','grid-row:3','align-self:end'
 ]);
 assertRule('.app-history-tied-club',[
  'grid-column:2','grid-row:1','display:inline-flex','gap:5px','width:max-content'
 ]);
 // Both player rows are compact; the +N cannot stretch the name column.
 assertRule('#competition-panel-history .app-history-player-labels',['row-gap:2px']);
 assertRule('#competition-panel-history .app-history-player-name-row',[
  'display:flex','justify-content:flex-start','height:calc(1.35 * var(--history-name-size, .875rem))'
 ]);
 assertRule('#competition-panel-history .app-history-player-name-row>.app-history-player-name',[
  'text-overflow:ellipsis','white-space:nowrap'
 ]);
 assertRule('#competition-panel-history .app-history-player-name-row>.app-history-player-detail',[
  'flex:0 0 auto','white-space:nowrap'
 ]);
 const markup=readFileSync(new URL('../tools/competition-view-skeletons.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(markup,/app-history-player-name-row|app-history-player-context/);
 const presenter=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const name=presenter.indexOf('element("div","app-history-player-name-row")');
 const context=presenter.indexOf('element("div","app-history-player-context")',name);
 assert.ok(name>=0&&context>name,'verified record retains name then context');
});


test('Player record dialog uses compact centered rows and keeps +N hover without underline',()=>{
 const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 const declaration=selector=>{
  const start=css.lastIndexOf('\n'+selector+'{');
  assert.ok(start>=0,'Missing CSS rule '+selector);
  return css.slice(start+selector.length+2,css.indexOf('}',start));
 };
 assert.ok(source.includes('const info=element("div","app-history-dialog-player-info");'));
 assert.ok(source.includes('info.append(playerLabel(holder,"strong","",playerHref));'));
 assert.ok(source.includes('info.append(clubs);')&&source.includes('identity.append(portrait(holder.id),info);')&&source.includes('li.append(identity);list.append(li);'));
 assert.match(declaration('.app-history-player-holders'),/gap:0/);
 assert.match(declaration('.app-history-player-holders>li'),/padding:6px 0/);
 assert.match(declaration('.app-history-dialog-player-info,.app-history-dialog-club-info'),/align-content:center/);
 assert.match(declaration('.app-history-player-clubs'),/margin:0/);
 assert.match(declaration('#competition-panel-history .app-history-player-detail:hover'),/text-decoration:none/);
});

test('DEV club record ties use the shared popup and retain all-time and seasonal entries',()=>{
 const source=client.slice(client.indexOf('function historyExpandableHolders('),
  client.indexOf('\nasync function renderHistoryPreview()'));
 assert.match(source,/fcHistoryDialog\.openClubs\(/);
 assert.match(source,/entries:result\.entries\|\|result\.clubs\.map\(club=>\(\{club\}\)\)/);
 assert.match(client,/historyExpandableHolders\(card,holders,metric,result\)/);
 assert.match(source,/identity:historyIdentity/);
 const shared=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 assert.match(shared,/function openClubDialog\(/);
 assert.match(shared,/app-history-player-dialog app-history-club-dialog/);
 assert.match(shared,/app-history-player-dialog-value/);
 assert.match(shared,/app-history-player-holders app-history-club-holders/);
 assert.match(shared,/grouped=new Map\(\)/);
 assert.match(shared,/historyClubSingular/);
 assert.match(shared,/seasonLink\(season\)/);
 assert.match(shared,/trigger\?\.focus\?\.\(\{preventScroll:true\}\)/);
 const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 assert.match(css,/\.app-history-dialog-player,\.app-history-dialog-club\{display:flex;align-items:center;gap:8px/);
 assert.match(css,/\.app-history-dialog-player-info,\.app-history-dialog-club-info\{display:grid;align-content:center;gap:2px/);
 const app=readFileSync(new URL('../assets/app.js',import.meta.url),'utf8');
 assert.equal((app.match(/historyClubSingular:/g)||[]).length,5);
});


test('Player club subtitles sit 4px lower without moving the player names or first-paint layout',()=>{
 const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 const declaration=selector=>{
  const match=css.lastIndexOf(selector+'{');
  assert.ok(match>=0,'Missing rule: '+selector);
  return css.slice(match+selector.length+1,css.indexOf('}',match));
 };
 assert.match(declaration('#competition-panel-history .app-history-player-labels>.app-history-player-context'),/position:relative;top:4px/);
 assert.doesNotMatch(css,/\.app-history-dialog-player-info>\.app-history-player-clubs\{[^}]*top:4px/);
 assert.ok(declaration('#competition-panel-history .app-history-player-name-row').includes('height:calc(1.35 * var(--history-name-size, .875rem))'));
 assert.match(declaration('.app-history-dialog-player-info,.app-history-dialog-club-info'),/align-content:center;gap:2px/);
 const markup=readFileSync(new URL('../tools/competition-view-skeletons.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(markup,/app-history-player-context/);
 assert.match(readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8'),/app-history-player-context/);
});


test('NAV-PERSIST-01 Club record dialog has a disposable scope and releases scroll without stale focus',()=>{
 const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const portal=[],scroll={style:{overflow:'auto'}},deferred=[],focused=[];
 const element=tag=>({tag,children:[],dataset:{},attrs:{},events:{},open:false,textContent:'',style:{},
  setAttribute(k,v){this.attrs[k]=v},append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},
  addEventListener(name,fn){this.events[name]=fn},querySelector(){return null},focus(){focused.push(this)},
  showModal(){this.open=true},close(){this.open=false;const fn=this.events.close;if(fn)deferred.push(fn)},
  remove(){this.removed=true},hasChildNodes(){return this.children.length>0}});
 const document={documentElement:{lang:'en'},getElementById:()=>null,querySelector:s=>s==='.fc-shell-content-scroll'?scroll:null,
  createElement:element,createTextNode:text=>({textContent:text}),body:{append:node=>portal.push(node)}};
 const window={fcRoutesRegistry:{buildRoute:({id})=>'/players/'+id}};
 runInNewContext(source,{window,document});
 assert.equal(window.fcHistoryPlayerUI,undefined,'import without Club is inert');
 assert.equal(window.fcMountClubHistoryUi({id:'other'}),null);
 const host={id:'club-page'},dispose=window.fcMountClubHistoryUi(host);
 assert.equal(window.fcMountClubHistoryUi(host),dispose);
 const api=window.fcHistoryPlayerUI,trigger={closest:()=>({querySelector:()=>({textContent:'Goals'})}),focus(){focused.push(this)}};
 const record={value:7,holders:[{id:42,name:'Player Test',clubs:[{clubId:'IT-1',season:1}]}]};
 api.openPlayers(record,trigger,{showClub:false,seasonHref:(id,season)=>'/players/'+id+'?view=stats#player-stats-season-'+season});
 assert.equal(portal.length,1);assert.equal(portal[0].open,true);assert.equal(scroll.style.overflow,'hidden');
 dispose();dispose();assert.equal(scroll.style.overflow,'auto');assert.equal(portal[0].open,false);assert.equal(portal[0].removed,true);
 assert.equal(window.fcHistoryPlayerUI,undefined);assert.equal(window.fcHistoryDialog,undefined);
 const count=focused.length;
 const next=window.fcMountClubHistoryUi({id:'club-page'});window.fcHistoryPlayerUI.openPlayers(record,trigger,{showClub:false});
 assert.equal(scroll.style.overflow,'hidden');for(const fn of deferred.splice(0))fn();
 assert.equal(scroll.style.overflow,'hidden','obsolete close cannot unlock a later dialog');
 assert.equal(focused.includes(trigger),false);assert.equal(focused.length,count+1);
 api.openPlayers(record,trigger,{showClub:false});assert.equal(portal.length,2,'disposed API cannot reopen a dialog');
 next();assert.equal(scroll.style.overflow,'auto');
});

test('NAV-PERSIST-01 Competition History disposal releases dialogs, listeners and stale APIs',()=>{
 const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const portal=[],scroll={style:{overflow:'auto'}},deferred=[],focused=[],listeners=new Set();
 const element=tag=>({tag,children:[],dataset:{},attrs:{},events:{},open:false,textContent:'',style:{},
  setAttribute(k,v){this.attrs[k]=v},append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},
  addEventListener(name,fn){this.events[name]=fn},querySelector(){return null},focus(){focused.push(this)},
  showModal(){this.open=true},close(){this.open=false;const fn=this.events.close;if(fn)deferred.push(fn)},
  remove(){this.removed=true},hasChildNodes(){return this.children.length>0}});
 const panel={id:'competition-panel-history',dataset:{},getAttribute:()=>null,querySelectorAll:()=>[],contains:()=>true,
  addEventListener(type,fn){listeners.add(fn)},removeEventListener(type,fn){listeners.delete(fn)}};
 const document={documentElement:{lang:'en',dataset:{}},getElementById:id=>id===panel.id?panel:null,
  querySelector:s=>s==='.fc-shell-content-scroll'?scroll:null,createElement:element,
  createTextNode:text=>({textContent:text}),body:{append:node=>portal.push(node)}};
 const window={fcRoutesRegistry:{buildRoute:({id})=>'/players/'+id},fcCompetitionContext:{definition:{id:'IT-1'}}};
 runInNewContext(source,{window,document});
 const dispose=window.fcMountCompetitionHistoryUi(panel),api=window.fcHistoryPlayerUI,records=window.fcHistoryPlayerRecords,sync=window.fcSyncHistoryRecords;
 assert.equal(window.faHistoryPlayerUI,undefined);assert.equal(window.faHistoryPlayerRecords,undefined);
 assert.equal(window.fcMountCompetitionHistoryUi(panel),dispose);assert.equal(listeners.size,2);
 const staleListeners=[...listeners],trigger={closest:()=>({querySelector:()=>({textContent:'Goals'})}),focus(){focused.push(this)}};
 const record={value:7,holders:[{id:42,name:'Player Test',clubs:[]}]};
 api.openPlayers(record,trigger);
 assert.equal(portal.length,1);assert.equal(scroll.style.overflow,'hidden');
 dispose();dispose();assert.equal(scroll.style.overflow,'auto');assert.equal(portal[0].removed,true);
 assert.equal(listeners.size,0);assert.equal(window.fcHistoryPlayerRecords,undefined);assert.equal(window.fcSyncHistoryRecords,undefined);
 const next=window.fcMountCompetitionHistoryUi(panel);assert.notEqual(next,dispose);assert.equal(listeners.size,2);
 window.fcHistoryPlayerUI.openPlayers(record,trigger);const count=focused.length;
 for(const fn of deferred.splice(0))fn();for(const fn of staleListeners)fn({target:{closest(){throw Error('stale listener')}}});
 records.clear();records.applyRecordSeasons([]);sync();api.openPlayers(record,trigger);
 assert.equal(portal.length,2);assert.equal(scroll.style.overflow,'hidden');assert.equal(focused.length,count);
 next();assert.equal(scroll.style.overflow,'auto');assert.equal(listeners.size,0);
});

 test('DEBUG-SEASON-02: Competition History restores both record groups and the archive',()=>{
  const css=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
  assert.doesNotMatch(css,/#competition-panel-history #app-history-records,\s*#competition-panel-history \.app-history-dev-section:has\(>\.app-history-record-controls\)\{display:none!important\}/);
  assert.match(client,/appendHistoryRecordSections\(records,panel,historyRecords\(seasons,played\),division.id\)/);
  assert.match(client,/appendHistoryRecordSections\(records,panel,historyRecords\(completed,played,\{international:true\}\),cupPath\[1\]\)/);
  assert.match(client,/root.append\(records,archive\)/);
 });

 test('DEBUG-SEASON-02: domestic standings publish the same progress and player statistics atomically',()=>{
  const start=client.indexOf('const statistics=readDebugCompetitionStatistics(season,definition.id,');
  assert.ok(start>=0);
  const end=client.indexOf('},contextRevision);',start);
  assert.ok(end>start);
  const publisher=client.slice(start,end);
  assert.match(publisher,/\.\.\.progress/);
  assert.match(publisher,/participants:division\.clubs,fixtures:fixtureData/);
  assert.match(publisher,/statistics,status:"partial"/);
  assert.doesNotMatch(publisher,/statistics:null/);
 });

test('DEBUG-SEASON-02: historical player rows are projections of the real progress-masked ledger',()=>{
 const progress={season:2,day:56,matchdays:33};
 const start=client.indexOf('function applyPreviewHistoryPlayers('),end=client.indexOf('function clearPreviewHistoryRoot(',start);
 assert.ok(start>=0&&end>start);
 let applied;
 const window={fcHistoryPlayerRecords:{applyRecordSeasons:items=>{applied=items}}};
 const apply=runInNewContext(client.slice(start,end)+';applyPreviewHistoryPlayers',{window});
 for(const id of ['IT-1','int-1','int-2']){
  const statistics=previewData.readDebugCompetitionStatistics(1,id,progress);
  assert.ok(statistics.overview.matchesPlayed>0&&statistics.players.length>0);
  apply([{season:1,teams:[],statistics}]);
  assert.equal(applied[0].playerCoverage,true);
  assert.equal(applied[0].players.length,statistics.players.length);
  for(const row of applied[0].players){
   const original=statistics.players.find(p=>p.playerId===row.playerId);
   assert.equal(row.archivedName,original.name);
   for(const field of ['goals','assists','yellowCards','redCards','appearances','minutes','mvpAwards'])assert.equal(row[field],original[field]);
  }
 }
});

test('DEBUG-SEASON-02: cup records preserve final winners and do not invent podiums or league-title margins',()=>{
 const start=client.indexOf('function historyRecords('),end=client.indexOf('\nfunction historyNode',start);
 const build=runInNewContext(client.slice(start,end)+';historyRecords',{});
 const a={countryId:'IT',clubId:1,primaryName:'Winner'},b={countryId:'IT',clubId:2,primaryName:'Runner'};
 const completed=[{season:1,rows:[{club:a,won:4,gf:8,ga:2,gd:6,pts:8},{club:b,won:5,gf:10,ga:3,gd:7,pts:15}]}];
 const records=build(completed,completed,{international:true});
 assert.equal(records.titles.value,1);assert.equal(records.titles.clubs[0].clubId,1);
 assert.equal(records.podiums.value,null);assert.equal(records.margin.value,null);
 assert.equal(records.attack.value,10);assert.equal(records.totalGoals.value,10);
});

test('RECORDS-LATEST-01: DEV seasonal extremes prioritize the latest tied occurrence, not the latest season overall',()=>{
 const seasons=[{season:9,rows:[{club:club(1),gf:80,ga:10}]},{season:11,rows:[{club:club(2),gf:79,ga:11}]},{season:10,rows:[{club:club(3),gf:80,ga:10}]}];
 const result=records(seasons);
 assert.deepEqual(result.attack.entries.map(e=>e.season),[10,9]);
 assert.deepEqual(result.defence.entries.map(e=>e.season),[10,9]);
 assert.equal(records([...seasons,{season:12,rows:[{club:club(1),gf:81,ga:9}]}]).attack.entries[0].season,12);
});
test('RECORDS-LATEST-01: player record display consolidates identities and puts the latest tied season first',()=>{
 const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const start=source.indexOf('  function recordHolders('),end=source.indexOf('  function compute(',start);
 assert.ok(start>=0&&end>start);
 const group=runInNewContext(source.slice(start,end)+';recordHolders',{compare:(a,b)=>a.name.localeCompare(b.name)});
 const rows=[{id:1,name:'Alpha',clubs:[{clubId:'IT-1',season:9}]},{id:2,name:'Beta',clubs:[{clubId:'IT-2',season:1}]},{id:1,name:'Alpha',clubs:[{clubId:'IT-3',season:10}]}];
 const result=plain(group(rows));
 assert.deepEqual(result.map(h=>h.id),[1,2]);
 assert.deepEqual(result[0].clubs.map(c=>c.season),[10,9]);
 assert.equal(result[0].clubs[0].clubId,'IT-3');
 assert.equal(rows[0].clubs[0].season,9);
 assert.deepEqual(plain(group([])),[]);
 assert.equal(group([...rows,{id:3,name:'Gamma',clubs:[{clubId:'IT-4',season:11}]}])[0].id,3);
});

test('CLUB-RECORDS-02: all-time club record popup hides season lists and links to player stats while season popups keep season links',()=>{
 const source=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 const portal=[],scroll={style:{overflow:'auto'}};
 const element=tag=>({tag,className:'',children:[],dataset:{},attrs:{},events:{},open:false,textContent:'',href:'',style:{},
  setAttribute(k,v){this.attrs[k]=v},append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},
  addEventListener(name,fn){this.events[name]=fn},querySelector(){return null},focus(){},
  showModal(){this.open=true},close(){this.open=false;this.events.close?.()},
  remove(){this.removed=true},hasChildNodes(){return this.children.length>0}});
 const walk=(node,list=[])=>{if(!node||typeof node!=='object')return list;list.push(node);for(const c of node.children||[])walk(c,list);return list;};
 const document={documentElement:{lang:'en'},getElementById:()=>null,querySelector:s=>s==='.fc-shell-content-scroll'?scroll:null,
  createElement:element,createTextNode:text=>({textContent:text}),body:{append:node=>portal.push(node)}};
 const window={fcRoutesRegistry:{buildRoute:({id})=>'/players/'+id}};
 runInNewContext(source,{window,document});
 const dispose=window.fcMountClubHistoryUi({id:'club-page'});
 const trigger={closest:()=>({querySelector:()=>({textContent:'Most appearances'})}),focus(){}};
 const record={value:40,holders:[
  {id:11,name:'Alpha One',clubs:[{clubId:'IT-1',season:1},{clubId:'IT-1',season:2},{clubId:'IT-1',season:3}]},
  {id:22,name:'Beta Two',clubs:[{clubId:'IT-1',season:2},{clubId:'IT-1',season:3}]}
 ]};
 window.fcHistoryPlayerUI.openPlayers(record,trigger,{
  showClub:false,showSeasons:false,seasonHref:null,playerHref:id=>'/players/'+id+'?view=stats'
 });
 const allTimeNodes=walk(portal[0]);
 assert.equal(allTimeNodes.some(n=>n.className==='app-history-player-clubs'),false,'all-time popup omits season list');
 assert.equal(allTimeNodes.some(n=>/Season \d/.test(n.textContent||'')),false,'all-time popup renders no season text');
 const allTimeLinks=allTimeNodes.filter(n=>n.tag==='a').map(n=>n.href);
 assert.deepEqual(allTimeLinks,['/players/11?view=stats','/players/22?view=stats']);

 window.fcHistoryPlayerUI.openPlayers(record,trigger,{
  showClub:false,showSeasons:true,seasonHref:(id,season)=>'/players/'+id+'?view=stats#player-stats-season-'+season
 });
 const seasonNodes=walk(portal[0]);
 assert.equal(seasonNodes.some(n=>n.className==='app-history-player-clubs'),true,'season popup keeps season list');
 const seasonLinks=seasonNodes.filter(n=>n.tag==='a').map(n=>n.href);
 assert.ok(seasonLinks.includes('/players/11?view=stats#player-stats-season-1'));
 assert.ok(seasonLinks.includes('/players/22?view=stats#player-stats-season-3'));
 assert.match(source,/const allTime=card\.dataset\.historyScope==='all-time';/);
 assert.match(source,/if\(item&&!allTime\)\{/);
 assert.match(source,/const allTime=trigger\.closest\("\[data-history-player-record\]"\)\?\.dataset\.historyScope==="all-time";/);
 assert.match(source,/openPlayers\(results\?\.\[trigger\.dataset\.historyDetail\],trigger,\{showSeasons:!allTime\}\);/);
 dispose();
});

