import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const records=require('../assets/club-records.js');
const routes=require('../assets/routes-registry.js');
const selected={countryId:'IT',clubId:17,base:'/clubs/it/17',view:'records'};
const {ordinal}=require('../assets/club-model.js');
const membership=(competitionId,position,stats)=>({competitionId,category:competitionId.startsWith('int-')?'international':'domestic',name:competitionId,position,stats});
const team=(won,goalsFor,cleanSheets,goalDifference)=>({played:30,won,drawn:5,lost:30-won-5,goalsFor,goalsAgainst:goalsFor-goalDifference,goalDifference,cleanSheets});
const snapshot={
 source:'authoritative',clubKey:'IT-17',coverage:'complete',world:{seasonNumber:2},
 seasons:[
  {season:1,ongoing:false,memberships:[membership('IT-1',4,team(18,57,0,12)),membership('int-1',null,team(3,9,1,2))]},
  {season:2,ongoing:true,memberships:[membership('IT-1',1,team(22,71,12,42))]}
 ]
};
const render=(extra={})=>records.render({selected,historySnapshot:snapshot,language:'en',recordPeriod:'season',ordinal,...extra});
test('CLUB-RECORDS-01: Club Stats aliases redirect to Records but Competition Stats is unchanged',()=>{
 assert.deepEqual(routes.clubViews,['overview','roster','fixtures','records','history']);
 assert.equal(routes.parseRoute('/clubs/it/17/stats').canonical,'/clubs/it/17/records');
 assert.equal(routes.parseRoute('/clubs/it/17/stats').redirect,true);
 assert.equal(routes.parseRoute('/clubs/it/17/records').redirect,false);
 assert.equal(routes.buildRoute({kind:'club',country:'it',id:17,view:'records'}),'/clubs/it/17/records');
 assert.throws(()=>routes.buildRoute({kind:'club',country:'it',id:17,view:'stats'}));
 assert.equal(routes.parseRoute('/competitions/it-1/stats').view,'stats');
});
const [first,last]=snapshot.seasons;
first.memberships[0].leagueGoalsAgainst=19;
first.matches=[{matchId:15,venue:'away',scored:3,conceded:0,opponent:'IT-2'},{scored:0,conceded:1,opponent:'IT-3'}];
last.matches=[{scored:1,conceded:0,opponent:'IT-4'},{scored:2,conceded:2,opponent:'IT-5'}];
first.players=[{id:1,name:'One',appearances:9,goals:6,assists:2,clean:null}];
last.players=[{id:1,name:'One',appearances:5,goals:1,assists:1,clean:null},
 {id:2,name:'Two',appearances:10,goals:6,assists:3,clean:4}];
const get=(rows,key)=>rows.find(row=>row.key===key);
test('season team records compare seasons and restrict fewest conceded to final league totals',()=>{
 const {records:team}=records.select(snapshot.seasons,'season');
 assert.deepEqual(team.map(r=>r.key),['wins','goals','fewest','clean','gd','streak']);
 assert.deepEqual(team.map(r=>r.value),[22,71,19,12,42,2]);
 assert.deepEqual(get(team,'streak').sources.map(s=>s.season),[2]);
});
test('career team records use final league tier, match margin and cumulative totals',()=>{
 const {records:team}=records.select(snapshot.seasons,'verified');
 assert.deepEqual(team.map(r=>r.value),[4,3,90,43,137,13]);
 assert.equal(get(team,'largest').sources[0].opponent,'IT-2');
 const lower={...last,ongoing:false,memberships:[{...last.memberships[0],competitionId:'IT-2'}]};
 assert.equal(records.select([first,lower],'verified').records[0].value,4);
 const winning=render({recordPeriod:'verified'});
 assert.match(winning,/href="\/matches\/15">3–0<\/a>/);
 assert.match(winning,/@ <a class="app-world-standing-club-link" href="\/clubs\/it\/2\/overview">IT-2<\/a>/);
 const indexed=render({recordPeriod:'verified',index:{clubs:new Map([['IT-2',{abbr:'ABC',primaryName:'Full Club Name'}]]),divisions:new Map()}});
 assert.match(indexed,/href="\/clubs\/it\/2\/overview">ABC<\/a>/);
 assert.doesNotMatch(indexed,/Full Club Name/);
 const tied={...last,matches:[{matchId:28,venue:'home',scored:4,conceded:1,opponent:'IT-3'}]};
 const ties=render({recordPeriod:'verified',historySnapshot:{...snapshot,seasons:[first,tied]}});
 assert.match(ties,/href="\/matches\/28">4–1<\/a>/);
 assert.match(ties,/vs <a class="app-world-standing-club-link" href="\/clubs\/it\/3\/overview">IT-3<\/a>/);
});
test('season leaders retain ties, career leaders combine spells under the frozen player ID',()=>{
 const season=records.select(snapshot.seasons,'season').players;
 assert.deepEqual(season.map(p=>p.value),[10,6,3,9,4,null]);
 assert.deepEqual(get(season,'playerGoals').sources.map(p=>[p.id,p.season]),[[2,2],[1,1]]);
 const career=records.select(snapshot.seasons,'verified').players;
 assert.deepEqual(career.map(p=>p.value),[14,7,3,10,4,null]);
 assert.match(render(),/href="\/players\/2"/);
 assert.match(render(),/aria-haspopup="dialog" data-club-record-detail="playerGoals"[^>]*>\+1<\/button>/);
 assert.match(render(),/data-club-record-portrait="2"/);
 assert.equal(records.playerHolders([{id:1,name:'One',season:1},{id:1,name:'One',season:2}], 'IT-17')[0].clubs.length,2);
});
test('incomplete player and fixture coverage cannot produce a partial historical record',()=>{
 const legacy=[first,{...last,players:null,matches:undefined}];
 assert.ok(records.select(legacy,'verified').players.every(p=>p.value===null));
 assert.equal(get(records.select(legacy,'season').records,'streak').value,null);
 assert.equal(get(records.select(legacy,'verified').records,'largest').value,null);
 const incomplete=[{...first,players:[{...first.players[0],assists:null}]}];
 assert.equal(get(records.select(incomplete,'season').players,'combined').value,null);
 assert.equal(get(records.select(snapshot.seasons,'verified').players,'mvpAwards').value,null,'legacy coverage stays unknown');
 const verified=[{...first,players:first.players.map(p=>({...p,mvpAwards:2,mvpCoveredAppearances:p.appearances}))},
  {...last,players:last.players.map(p=>({...p,mvpAwards:p.id===1?1:3,mvpCoveredAppearances:p.appearances}))}];
 assert.equal(get(records.select(verified,'verified').players,'mvpAwards').value,3);
 assert.equal(get(records.select(verified,'season').players,'mvpAwards').value,3);
 const partial=[...verified,{...last,season:3,players:[{...last.players[0],mvpAwards:null,mvpCoveredAppearances:0}]}];
 assert.equal(get(records.select(partial,'verified').players,'mvpAwards').value,null);
 assert.equal(get(records.select(partial,'season').players,'mvpAwards').value,null);
 const partialWinner=[...verified,{...last,season:3,players:[{...last.players[0],mvpAwards:1,mvpCoveredAppearances:1}]}];
 assert.equal(get(records.select(partialWinner,'verified').players,'mvpAwards').value,null,
  'an award from a partially covered player cannot be an all-time record');
});
test('five locales and first paint reserve official MVP records even for legacy unavailable',()=>{
 for(const language of Object.keys(records.words))for(const recordPeriod of ['season','verified']){
  const html=render({language,recordPeriod});
  assert.equal((html.match(/class="app-competition-stat-card"/g)||[]).length,12);
  assert.doesNotMatch(html,/undefined|club-records-season-nav/);
  assert.match(html,/data-record-label="mvpAwards"/);
 }
 const firstPaint=readFileSync(new URL('../clubs/_shared/index.html',import.meta.url),'utf8');
 assert.equal((firstPaint.match(/class="app-competition-stat-card"/g)||[]).length,0);
 const loading=render({historySnapshot:{source:'loading'}});
 assert.equal((loading.match(/class="app-competition-stat-value"><span class="app-skeleton-bar"/g)||[]).length,0);
 assert.equal((loading.match(/class="app-history-player-name club-record-name-placeholder"/g)||[]).length,0);
 assert.equal((loading.match(/class="fc-dev-stats-player-portrait club-record-portrait-placeholder"/g)||[]).length,0);
 assert.match(render({recordPeriod:'verified',historySnapshot:{source:'loading'}}),/data-record-period="verified"/);
 assert.doesNotMatch(render({historySnapshot:{source:'dev'}}),/club-records-note|Verified club records are unavailable/);
});

test('CLUB-RECORDS-01 linked evidence preserves season, all-time and tie contexts',()=>{
 const season=render();
 assert.match(season,/href="\/clubs\/it\/17\/history#club-history-season-2">Season 2<\/a>/);
 assert.match(season,/href="\/players\/2\?view=stats#player-stats-season-2">Season 2<\/a>/);
 const verified=render({recordPeriod:'verified'});
 assert.match(verified,/href="\/competitions\/it-1\/standings\?season=1">4th<\/a>/);
 assert.match(verified,/href="\/competitions\/it-1\/standings\?season=1">IT-1<\/a>/);
 assert.doesNotMatch(verified,/href="\/clubs\/it\/17\/history">Season 1, 2<\/a>/,'cumulative team totals do not repeat their season list');
 assert.doesNotMatch(verified,/href="\/players\/1\?view=stats">Season 1, 2<\/a>/);
 const goalsCard=verified.match(/<article[^>]*data-club-player-card[^>]*><h5[^>]*><span data-record-label="playerGoals"[\s\S]*?<\/article>/)?.[0];
 assert.ok(goalsCard);
 assert.match(goalsCard,/href="\/players\/1\?view=stats">One<\/a>/);
 assert.doesNotMatch(goalsCard,/app-records-season-link|data-club-record-detail|Season [12]/);
 assert.match(verified,/href="\/matches\/15">3–0<\/a>/);
 const holders=records.playerHolders(records.select(snapshot.seasons,'verified').players[0].sources,'IT-17');
 assert.deepEqual(holders[0].clubs,[{clubId:'IT-17',season:1},{clubId:'IT-17',season:2}]);
 const clubModel=readFileSync(new URL('../assets/club-model.js',import.meta.url),'utf8');
 const clubController=readFileSync(new URL('../assets/club-page.js',import.meta.url),'utf8');
 const playerStats=readFileSync(new URL('../assets/player-stats.mjs',import.meta.url),'utf8');
 const dialog=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 assert.match(clubModel,/id="club-history-season-/);
 assert.match(clubController,/target\.scrollIntoView\(\{block:'center'\}\)/);
 assert.match(playerStats,/summary\.id='player-stats-season-'\+season\.season/);
 assert.match(playerStats,/target\.scrollIntoView\(\{block:'center'\}\)/);
 assert.match(dialog,/seasonHref\(holder\.id,season\)/);
});

test('CLUB-RECORDS-01: Season links share one text-only underline style across records and ties',()=>{
 const season=render(),career=render({recordPeriod:'verified'});
 assert.match(season,/class="app-world-standing-club-link app-history-season app-records-season-link"/);
 assert.match(season,/class="app-history-season app-world-standing-club-link app-records-season-link"/);
 assert.match(career,/class="app-world-standing-club-link app-history-season app-records-season-link" href="\/clubs\/it\/17\/history#club-history-season-1"/);
 assert.doesNotMatch(career,/href="\/clubs\/it\/17\/history">Season/);
 const css=readFileSync(new URL('../assets/club-page.css',import.meta.url),'utf8');
 const dialog=readFileSync(new URL('../assets/competition-history.js',import.meta.url),'utf8');
 assert.match(css,/:is\(\.club-records,\.app-history-player-dialog\) a\.app-records-season-link:is\(:hover,:focus-visible\)/);
 assert.match(css,/text-decoration-thickness:1px;text-underline-offset:3px/);
 assert.match(dialog,/app-world-standing-club-link app-history-season app-records-season-link/);
 for(const locale of Object.keys(records.words))
  assert.doesNotMatch(render({language:locale,historySnapshot:{source:'unavailable'}}),/club-records-note/);
});

test('#983 Club Records paints only neutral scope controls until data is verified',()=>{
 const markup=readFileSync(new URL('../clubs/_shared/index.html',import.meta.url),'utf8');
 for(const recordPeriod of ['season','verified']){
  for(const language of Object.keys(records.words)){
   const pending=render({recordPeriod,language,historySnapshot:{source:'loading'}});
   assert.equal((pending.match(/aria-pressed="false" disabled/g)||[]).length,2);
   assert.doesNotMatch(pending,/app-competition-stat-card|app-skeleton-bar|data-record-placeholder/);
  }
  for(const source of ['unavailable','dev']){
   const noData=render({recordPeriod,historySnapshot:{source}});
   assert.equal((noData.match(/data-record-scope="/g)||[]).length,2);
   assert.equal((noData.match(/aria-pressed="true"/g)||[]).length,1);
   assert.doesNotMatch(noData,/data-record-scope="[^"]+"[^>]* disabled/);
   assert.match(noData,new RegExp('data-record-scope="'+recordPeriod+'" aria-pressed="true"'));
  }
  const settled=render({recordPeriod});
  assert.equal((settled.match(/aria-pressed="true"/g)||[]).length,1);
  assert.equal((settled.match(/class="app-competition-stat-card"/g)||[]).length,12);
 }
 assert.doesNotMatch(markup,/club-record-season-placeholder|club-record-name-placeholder/);
});


test('S0-27: verified inaugural Season scope replaces empty record grids with one status',()=>{
 const empty={...snapshot,coverage:'empty',world:{seasonNumber:0,day:0,phase:'unstarted'},seasons:[]};
 const preparing={...empty,world:{seasonNumber:1,day:0,phase:'preparing'},seasons:[{season:1,ongoing:true,memberships:[]}]};
 const active={...preparing,world:{seasonNumber:1,day:1,phase:'active'},seasons:[{season:1,ongoing:true,memberships:[membership('IT-1',null,{played:0})]}]};
 for(const language of Object.keys(records.words))for(const historySnapshot of [empty,preparing,active]){
  const html=render({language,historySnapshot});
  assert.equal((html.match(/data-record-scope="/g)||[]).length,2);
  assert.match(html,/data-record-scope="season" aria-pressed="true"/);
  assert.equal((html.match(/role="status"/g)||[]).length,1);
  assert.ok(html.includes(records.words[language].noMatches));
  assert.doesNotMatch(html,/app-competition-stat-card|app-history-record-group/);
 }
 for(const historySnapshot of [snapshot,{source:'loading'},{source:'unavailable'},{source:'dev'},
  {...empty,world:{seasonNumber:2,day:1,phase:'active'}},
  {...active,seasons:[{season:1,ongoing:true,memberships:[membership('IT-1',null,{played:1,won:0,goalsFor:0,cleanSheets:0,goalDifference:0})]}]}]){
  assert.equal((render({historySnapshot}).match(/class="app-competition-stat-card"/g)||[]).length,historySnapshot.source==='loading'?0:12);
 }
 // S0-28: local All-time selection shares the verified empty presentation.
 for(const language of Object.keys(records.words))for(const recordPeriod of ['verified']){
  for(const historySnapshot of [empty,preparing,active]){
   const html=render({language,recordPeriod,historySnapshot});
   assert.match(html,/data-record-period="verified"/);
   assert.match(html,/data-record-scope="verified" aria-pressed="true"/);
   assert.equal((html.match(/data-record-scope="/g)||[]).length,2);
   assert.equal((html.match(/role="status"/g)||[]).length,1);
   assert.ok(html.includes(records.words[language].noMatches));
   assert.doesNotMatch(html,/app-competition-stat-card|app-history-record-group/);
  }
  for(const historySnapshot of [snapshot,{source:'loading'},{source:'unavailable'},{source:'dev'},
   {...empty,world:{seasonNumber:2,day:1,phase:'active'}},
   {...active,seasons:[{season:1,ongoing:true,memberships:[membership('IT-1',null,{played:1,won:0,goalsFor:0,cleanSheets:0,goalDifference:0})]}]}]){
   assert.equal((render({historySnapshot,recordPeriod,language}).match(/class="app-competition-stat-card"/g)||[]).length,historySnapshot.source==='loading'?0:12);
  }
 }
});


test('Club Records period switches are local and do not write URL history',()=>{
 const controller=readFileSync(new URL('../assets/club-page.js',import.meta.url),'utf8');
 const model=readFileSync(new URL('../assets/club-model.js',import.meta.url),'utf8');
 const firstPaint=readFileSync(new URL('../assets/club-first-paint.mjs',import.meta.url),'utf8');
 const begin=controller.indexOf("const button=event.target.closest?.('[data-record-scope]')"),end=controller.indexOf('});',begin);
 assert.ok(begin>=0&&end>begin);
 const handler=controller.slice(begin,end);
 assert.match(handler,/recordPeriod=button\.dataset\.recordScope==='verified'\?'verified':'season'/);
 assert.doesNotMatch(handler,/history\.|location\.|searchParams|fetch\(/);
 assert.match(controller,/params\.delete\('scope'\)/);
 assert.match(model,/recordsUI\.render\(\{selected,historySnapshot,language:lang,recordPeriod,ordinal,index\}\)/);
 assert.doesNotMatch(firstPaint,/params\.get\('scope'\)/);
 assert.match(render({search:'?scope=all-time'}),/data-record-period="season"/,'old query no longer drives selection');
});

 test('RECORDS-LATEST-01: club records show the newest tied season without discarding history',()=>{
 const makeSeason=(season,goals,against,playerGoals)=>({...first,season,
  memberships:[{...first.memberships[0],stats:team(18,goals,1,goals-against),leagueGoalsAgainst:against}],
  players:[{...first.players[0],goals:playerGoals}]});
 const seasons=[makeSeason(10,70,10,8),makeSeason(9,70,10,8),makeSeason(11,60,15,7),makeSeason(1,70,10,8)];
 const data=records.select(seasons,'season');
 for(const metric of ['goals','fewest'])assert.deepEqual(get(data.records,metric).sources.map(s=>s.season),[10,9,1]);
 assert.deepEqual(get(data.players,'playerGoals').sources.map(s=>s.season),[10,9,1]);
 const markup=render({historySnapshot:{...snapshot,world:{seasonNumber:11},seasons}});
 const card=key=>markup.split('<article ').find(part=>part.includes('data-record-label="'+key+'"'));
 for(const metric of ['goals','fewest','playerGoals']){
  assert.match(card(metric),/>Season 10<\/a>/);
  assert.doesNotMatch(card(metric),/>Season (?:1|9|11)<\/a>|club-record-ties|data-club-record-detail/);
 }
 const broken=records.select([...seasons,makeSeason(12,75,8,9)],'season');
 assert.equal(get(broken.records,'goals').sources[0].season,12);
 assert.equal(get(broken.records,'fewest').sources[0].season,12);
 assert.equal(get(broken.players,'playerGoals').sources[0].season,12);
 assert.equal(get(records.select([],'season').records,'goals').value,null);
 });

test('RECORDS-LATEST-01: biggest win renders only the most recent equal-margin match, including within a season',()=>{
 const s1={...first,season:1,matches:[{matchId:101,scored:5,conceded:0,opponent:'IT-2'}]};
 const s3={...first,season:3,matches:[{matchId:301,scored:5,conceded:0,opponent:'IT-2'},{matchId:'302',scored:6,conceded:1,opponent:'IT-3'}]};
 const s5={...first,season:5,matches:[{matchId:501,scored:4,conceded:0,opponent:'IT-4'}]};
 const seasons=[s5,s1,s3];
 const result=get(records.select(seasons,'verified').records,'largest');
 assert.equal(result.value,5);assert.deepEqual(result.sources.map(m=>m.matchId),['302',301,101]);
 const markup=render({recordPeriod:'verified',historySnapshot:{...snapshot,world:{seasonNumber:5},seasons}});
 const card=markup.split('<article ').find(part=>part.includes('data-record-label="largest"'));
 assert.match(card,/href="\/matches\/302">6–1<\/a>/);
 assert.match(card,/>Season 3<\/a>/);
 assert.doesNotMatch(card,/href="\/matches\/(?:101|301|501)"|club-record-ties|>Season (?:1|5)<\/a>/);
 const newRecord={...s5,matches:[{...s5.matches[0],scored:7}]};
 assert.equal(get(records.select([s1,s3,newRecord],'verified').records,'largest').sources[0].matchId,501);
 assert.deepEqual(s3.matches.map(m=>m.matchId),[301,'302']);
});

test('CLUB-RECORDS-02: club page hides seasons in all-time player record popups and keeps them for single-season popups',()=>{
 const clubController=readFileSync(new URL('../assets/club-page.js',import.meta.url),'utf8');
 assert.match(clubController,/const allTime=recordPeriod==='verified';/);
 assert.match(clubController,/showSeasons:!allTime/);
 assert.match(clubController,/playerHref:allTime\?id=>'\/players\/'\+id\+'\?view=stats':null/);
});

