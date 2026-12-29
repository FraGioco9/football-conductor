import {verifyCompetitionPlayerStats} from './competition-player-stats-browser.mjs';
import {verifySharedShellNetwork} from './shared-shell-734-browser.mjs';
import {verifyCanonicalStateBrowser} from './canonical-state-browser.mjs';
import {createPreviewStandings,createPreviewCupSeasonData,debugMatchIdForSlot,readDebugMatch,readDebugMatchProgress} from '../tools/dev-standings-preview-data.mjs';
import {readFileSync} from 'node:fs';
import competitionModel from '../assets/competition-model.js';
import {chromium} from "playwright";
import {verifyFe04AccessibilityBrowser} from "./fe-04-accessibility-browser.mjs";
import {verifyPlayersScrollBrowser} from './players-scroll-browser-532.mjs';
import {verifyTableScrollHover} from './table-scroll-hover-browser.mjs';
import {verifyCompetitionCompactNetwork} from './competition-compact-network-browser.mjs';
import {runIndependentCupMatrix} from '../tools/ci-opt-06-cup-matrix.mjs';
import {mkdirSync} from "node:fs";
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";

// Match the canonical app origin used by generated <base> URLs and DEV modules.
const base="http://app.localhost:2000";
const out="int24-browser-artifacts";
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})});
const widths=[1440,768,390,320];
const cups=["int-1","int-2"];
const views=["standings","postseason","fixtures","stats","history","rules","awards","rewards"];
const canonicalCupManifest=JSON.parse(readFileSync(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
async function assertCanonicalDebugCup(page,cup){
 await page.waitForFunction(id=>window.fcCompetitionContext?.definition?.id===id&&
  window.fcCompetitionContext?.selectedSeason===1&&window.fcDebugEnabled===true&&
  window.fcWorldState?.get()?.source==='dev'&&window.fcDevWorldClockSnapshot?.current?.season===1&&
  window.fcCompetitionContext?.seasonData?.provenance?.kind==='fictional',cup);
 const actual=await page.evaluate(()=>({day:window.fcDevWorldClockSnapshot.current.day,data:window.fcCompetitionContext.seasonData}));
 assert.ok(Number.isInteger(actual.day)&&actual.day>=1&&actual.day<=56);
 assert.deepEqual(actual.data,JSON.parse(JSON.stringify(createPreviewCupSeasonData(canonicalCupManifest,cup,1,actual.day))),'Exact protected canonical cup projection '+cup);
}
// Independently reconstruct the configured protected reservation identities.
async function assertReservedCupSlots(page,cup,phaseId,legs){
 const phase=canonicalCupManifest.competitions.find(c=>c.id===cup).rules.phases.find(p=>p.id===phaseId);
 assert.ok(phase&&phase.ties.length===4&&phase.ties.every(t=>t.legs===2));
 const storage=await page.evaluate(()=>Object.fromEntries(['football-conductor:standings-dev-season','football-conductor:standings-dev-matchdays','football-conductor:calendar-dev-world-day'].map(k=>[k,sessionStorage.getItem(k)])));
 const progress=readDebugMatchProgress({getItem:key=>storage[key]??null});
 assert.deepEqual(progress,{season:1,matchdays:0,day:1});
 const expected=[];
 for(const leg of legs){
  expected.push({heading:leg===1?'postseasonFirstLeg':'postseasonSecondLeg'});
  for(const tie of phase.ties){
   const id=debugMatchIdForSlot(1,cup,phaseId,tie.id,leg,progress);
   assert.match(id,/^[1-9][0-9]*$/);
   const match=readDebugMatch(id,progress);
   assert.deepEqual({season:match.season,competitionId:match.competitionId,phaseId:match.phaseId,tieId:match.tieId,leg:match.leg,status:match.status,home:match.homeParticipant,away:match.awayParticipant,result:match.result},
    {season:1,competitionId:cup,phaseId,tieId:tie.id,leg,status:'awaiting_participants',home:null,away:null,result:null});
   expected.push({key:'pending:'+phaseId+':'+leg+':'+tie.id,round:phaseId+':'+leg,score:'—',status:'fixturesTimingUnknown',pending:2,crests:0,goals:0,clubLinks:0,matchLink:'/matches/'+id,nativeLink:'/matches/'+id});
  }
 }
 const actual=await page.locator('#app-fixtures-list > li').evaluateAll(nodes=>nodes.map(row=>row.classList.contains('app-fixture-stage')
  ?{heading:row.querySelector('h3 [data-app-i18n]')?.dataset.appI18n}
  :{key:row.dataset.fixtureMatch,round:row.dataset.fixtureRound,score:row.querySelector('.app-fixture-score')?.textContent,
   status:row.querySelector('.app-fixture-status')?.dataset.appI18n,pending:row.querySelectorAll('.app-fixture-club-pending').length,
   crests:row.querySelectorAll('[data-club-crest]').length,goals:row.querySelectorAll('.app-fixture-goals').length,
   clubLinks:row.querySelectorAll('a.app-world-standing-club-link').length,matchLink:row.querySelector('.app-fixture-score-link')?.getAttribute('href'),
   nativeLink:row.querySelector('.app-fixture-native-link')?.getAttribute('href')}));
 assert.deepEqual(actual,expected,'Exact configured unresolved '+cup+' '+phaseId+' reservations');
 assert.equal(new Set(expected.filter(r=>r.key).map(r=>r.matchLink)).size,4*legs.length);
}
async function setMatrixDebugSeason(page,season){
 const trigger=page.locator('.fc-dev-widget-button'),panel=page.locator('#fc-dev-widget-panel');
 await trigger.click();
 await page.waitForFunction(()=>document.querySelector('.fc-dev-widget-button')?.getAttribute('aria-expanded')==='true'&&!document.getElementById('fc-dev-widget-panel')?.hidden);
 const input=page.locator('[data-dev-control="season-number"]');
 await input.fill(String(season));await input.dispatchEvent('change');
 await page.waitForFunction(n=>window.fcDebugEnabled===true&&Number(document.documentElement.dataset.fcDevCurrentSeason)===n,season);
 const width=page.viewportSize()?.width;
 // The mobile bottom sheet intentionally occludes the floating opener.
 // Exercise the real accessible close control at 390px and keyboard Escape
 // at 320px, with desktop retaining the original toggle interaction.
 if(width<=600){
  if(width<=320)await page.keyboard.press('Escape');
  else await panel.getByRole('button',{name:'Close Debug Settings',exact:true}).click();
 }else await trigger.click();
 await page.waitForFunction(n=>document.querySelector('.fc-dev-widget-button')?.getAttribute('aria-expanded')==='false'&&document.getElementById('fc-dev-widget-panel')?.hidden===true&&document.querySelector('.fc-dev-widget-backdrop')?.hidden===true&&window.fcDebugEnabled===true&&Number(document.documentElement.dataset.fcDevCurrentSeason)===n,season);
 assert.equal(await panel.isVisible(),false,'Debug panel is dismissed');
 assert.equal(await trigger.getAttribute('aria-expanded'),'false');
 assert.equal(await trigger.evaluate(button=>document.activeElement===button),true,'Debug dismissal restores focus to its opener');
 console.log('INT24_DEBUG_DISMISS_PASS|'+width+'|'+(width<=320?'escape':width<=600?'close-button':'toggle')+'|season='+season);
}
const languages={en:"Standings",de:"Tabelle",es:"Clasificación",fr:"Classement",it:"Classifica"};
let checks=0;
let screenshots=0;
const started=performance.now();
let previous=started;
const checkpoint=(phase)=>{
 const now=performance.now();
 console.log('INT24_PHASE|'+JSON.stringify({
  phase,segmentMs:Math.round(now-previous),elapsedMs:Math.round(now-started),
  checks,screenshots
 }));
 previous=now;
};
const screenshot=async(page,name)=>{
 await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity).map(animation=>animation.finished.catch(()=>{})))});
 await page.screenshot({path:out+'/'+name,fullPage:true});screenshots++;
};
try {
 // B03a: exercise the mounted production script and real CSS without a network or DEV world.
 {
  const loadingPage=await browser.newPage();
  try{
   await loadingPage.setContent(`<section id="competition-panel-standings"></section><section id="competition-panel-history"></section>${['stats','awards'].map(view=>`<section id="competition-panel-${view}"><div data-live>Live</div></section><template data-competition-skeleton="${view==='stats'?'stats-overview':view}"><div class="app-competition-view-skeleton" data-competition-skeleton-root="${view==='stats'?'stats-overview':view}">Loading</div></template>`).join('')}`);
   await loadingPage.addStyleTag({content:readFileSync(new URL('../assets/app.css',import.meta.url),'utf8')});
   await loadingPage.addScriptTag({content:readFileSync(new URL('../assets/standings-loading.js',import.meta.url),'utf8')});
   const states=await loadingPage.evaluate(()=>{
    const state=document.documentElement.dataset,api=window.fcStandingsLoading,dispose=window.fcMountStandingsLoading();
    const capture=()=>['stats','awards'].map(view=>{
     const suffix=view[0].toUpperCase()+view.slice(1)+'Loading',panel=document.getElementById('competition-panel-'+view),skeleton=panel.querySelector('[data-competition-skeleton-root]');
     return [state['fc'+suffix]??null,Object.hasOwn(state,'fa'+suffix),panel.getAttribute('aria-busy'),skeleton?getComputedStyle(skeleton).display:null,getComputedStyle(panel.querySelector('[data-live]')).visibility];
    });
    api.set('bootstrap',false);
    const idle=capture(),stats1=api.beginView('stats'),stats2=api.beginView('stats'),awards=api.beginView('awards'),busy=capture();
    stats1();const overlapping=capture();stats1();stats2();const statsDone=capture();awards();const settled=capture();
    const stale=api.beginView('awards');dispose();const disposed=[state.fcStatsLoading??null,state.fcAwardsLoading??null];
    const nextDispose=window.fcMountStandingsLoading(),next=window.fcStandingsLoading;next.set('bootstrap',false);const finish=next.beginView('awards');stale();const remounted=capture();finish();nextDispose();
    return {idle,busy,overlapping,statsDone,settled,disposed,remounted};
   });
   const idle=[null,false,'false',null,'visible'],busy=['true',false,'true','block','hidden'],done=['false',false,'false',null,'visible'];
   assert.deepEqual(states,{idle:[idle,idle],busy:[busy,busy],overlapping:[busy,busy],statsDone:[done,busy],settled:[done,done],disposed:[null,null],remounted:[idle,busy]});checks++;
  }finally{await loadingPage.close();}
 }
 // #657: capture network/refresh before the inherited #656 match-link checks.
 checks+=await verifyCompetitionCompactNetwork(browser,{engine:'chromium'});
 checkpoint('compact-network');
 checks+=await verifyCompetitionPlayerStats(browser,{engine:'chromium'});
 checkpoint('player-stats');
 checks+=await verifySharedShellNetwork(browser,{engine:'chromium'});
 checkpoint('shared-shell-navigation');
 checks+=await verifyPlayersScrollBrowser(browser);
 checkpoint('players-scroll');
 checks+=await verifyTableScrollHover(browser);
 checkpoint('table-scroll-hover');
 // #605 / #656 — actual browser navigation for official Standings forms.
 // Fixture data is isolated to this page and intercepted locally: never
 // publish fake results or mutate shared DEV/Preview D1.
 {
  const manifest=JSON.parse(readFileSync(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
  const division=manifest.divisions.find(item=>item.id==='IT-1');
  const full=createPreviewStandings(division,30),played=createPreviewStandings(division,1);
  const fixtures=full.fixtures.map((game,index)=>{
   const marker='N'+String(game.round).padStart(2,'0');
   return {sourceFixtureId:'season:1:IT-1:'+marker+':IT-'+game.homeId+':IT-'+game.awayId,
    phaseId:'league',marker,day:12+game.round,round:game.round,
    homeId:game.homeId,awayId:game.awayId,neutral:false,tieId:null,leg:null,
    homeGoals:game.round===1?game.homeGoals:null,
    awayGoals:game.round===1?game.awayGoals:null,kickoff:null,
    afterExtraTime:false,penalties:null};
  });
  const publicFixtures=fixtures.map((game,index)=>({
   matchId:String(index+1),sourceFixtureId:game.sourceFixtureId,
   phaseId:'league',marker:game.marker,day:game.day,round:game.round,
   homeClubId:'IT-'+game.homeId,awayClubId:'IT-'+game.awayId
  }));
  const standings=played.rows.map(row=>({
   club:row.club,played:row.played,won:row.won,drawn:row.drawn,lost:row.lost,
   gf:row.gf,ga:row.ga,gd:row.gd,pts:row.pts,
   recent:row.recent.map(game=>({result:game.result,round:game.round,
    homeId:game.homeId,awayId:game.awayId}))
  }));
  const snapshot={source:'authoritative',worldStatus:'ready',
   world:{generation:'550e8400-e29b-41d4-a716-446655440000',
    revision:47,seasonNumber:1,day:13,phase:'active'}};
  const seasonData={season:1,participants:division.clubs,fixtures,
   postseason:[],results:[],statistics:{standings},
   provenance:{kind:'authoritative'},status:'partial',currentMatchday:2};
  let officialReads=0;
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  try{
   await page.route('**/api/matches/seasons/1/competitions/IT-1',async route=>{
    officialReads++;
    await route.fulfill({status:200,contentType:'application/json',
     body:JSON.stringify({schemaVersion:1,providerId:'authoritative-world',
      status:'published',season:1,competitionId:'IT-1',
      provenance:{kind:'authoritative'},fixtures:publicFixtures})});
   });
   await page.goto(base+'/competitions/it-1/standings?season=1',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.fcFixtures&&window.fcCompetitionRoute&&
    window.fcCompetitionContext?.selectedSeason===1&&
    document.documentElement.dataset.fcStandingsLoading!=='true');
   // Cancel the ordinary asynchronous season reader before installing
   // an isolated authoritative presentation. Without this fence the
   // reader clears the fixture model during the test and hides all results.
   const isolated=await page.evaluate(()=>window.fcCompetitionContextApi.setDebugSeason(1));
   assert.equal(isolated,true,'isolated browser QA can suspend the season loader');
   await page.evaluate(({snapshot,seasonData})=>{
    window.fcWorldState={get:()=>snapshot};
    window.fcCompetitionContext={...window.fcCompetitionContext,seasonData};
    window.dispatchEvent(new CustomEvent('fc:competition-context-change',
     {detail:window.fcCompetitionContext}));
   },{snapshot,seasonData});
   try{
    await page.waitForFunction(()=>
     document.querySelectorAll('#app-standings-body a[data-published-match]').length===16,
     null,{timeout:10000});
   }catch(error){
    const observed=await page.evaluate(()=>({
     route:window.fcCompetitionRoute?.get?.(),
     context:{season:window.fcCompetitionContext?.selectedSeason,
      provenance:window.fcCompetitionContext?.seasonData?.provenance?.kind,
      fixtures:window.fcCompetitionContext?.seasonData?.fixtures?.length,
      standings:window.fcCompetitionContext?.seasonData?.statistics?.standings?.length},
     world:window.fcWorldState?.get?.(),
     linkResolver:typeof window.fcCompetitionMatchLinks?.forFixture,
     firstFixtureMatchId:window.fcCompetitionMatchLinks?.forFixture(
       window.fcCompetitionContext?.seasonData?.fixtures?.[0],1),
     formDots:document.querySelectorAll('#app-standings-body .app-world-form-dot').length,
     formLinks:document.querySelectorAll('#app-standings-body a[data-published-match]').length,
     loading:document.documentElement.dataset.fcStandingsLoading
    }));
    throw new Error('Official form anchors missing: '+JSON.stringify({observed,officialReads}),{cause:error});
   }
   assert.equal(await page.locator('#app-standings-body a[data-published-match]').count(),16,
    'real scored desktop form badges must be native official match links');
   const first=await page.locator('#app-standings-body a[data-published-match]').first().getAttribute('href');
   assert.match(first,new RegExp('^/matches/[1-9][0-9]*$'));
   await page.evaluate(()=>window.fcCompetitionRoute.set({view:'fixtures',matchday:1}));
   await page.waitForFunction(()=>
    document.querySelectorAll('#app-fixtures-list a.app-fixture-score-link').length===8);
   assert.equal(await page.locator('#app-fixtures-list a.app-fixture-native-link').count(),8,
    'the same authoritative collection retains native full-card Fixtures links');
   await page.evaluate(()=>window.fcCompetitionRoute.set({view:'standings'}));
   await page.setViewportSize({width:390,height:844});
   await page.waitForFunction(()=>
    document.querySelectorAll('#app-standings-compact-list a[data-published-match]').length===16);
   const mobile=page.locator('#app-standings-compact-list a[data-published-match]').first();
   const target=await mobile.getAttribute('href');
   assert.match(target,new RegExp('^/matches/[1-9][0-9]*$'));
   // Responsive breakpoint visibility is applied by a resize listener.
   // The anchor exists before that listener has updated the compact shell;
   // wait for actual user-visible interactivity, not just its DOM insertion.
   await mobile.waitFor({state:'visible',timeout:10000});
   assert.equal(officialReads,1,'Standings to Fixtures navigation reuses a single public collection');
   await mobile.click();
   await page.waitForURL(url=>url.pathname===target);
   checks+=4;
  }finally{await page.close()}
  // Exercise the actual public /api/competitions consumer, not just a
  // manually injected window.fcCompetitionContext. The published collection
  // is a distinct endpoint, so both responses must be consumed together.
  const world={schemaVersion:1,...snapshot.world};
  const sportingFixtures=fixtures.map(game=>{
   const homeClubId='IT-'+game.homeId,awayClubId='IT-'+game.awayId;
   const result=game.homeGoals===null?null:{
    homeGoals:game.homeGoals,awayGoals:game.awayGoals,resolution:'regulation',
    extraTime:null,penalties:null,
    winnerClubId:game.homeGoals===game.awayGoals?null:
     game.homeGoals>game.awayGoals?homeClubId:awayClubId
   };
   return {id:game.sourceFixtureId,competitionId:'IT-1',day:game.day,
    round:game.round,marker:game.marker,homeClubId,awayClubId,
    phaseId:'league',tieId:null,leg:null,neutral:false,result};
  });
  const table=played.rows.map((r,i)=>({
   clubId:r.club.countryId+'-'+r.club.clubId,rank:i+1,played:r.played,
   won:r.won,drawn:r.drawn,lost:r.lost,goalsFor:r.gf,goalsAgainst:r.ga,
   goalDifference:r.gd,points:r.pts
  }));
  const teams=played.rows.map(row=>{
   const game=fixtures.find(f=>f.round===1&&
    [f.homeId,f.awayId].includes(row.club.clubId));
   assert.ok(game,'synthetic fixture has one game per participating club');
   const cleanSheets=Number(game.homeId===row.club.clubId?
    game.awayGoals===0:game.homeGoals===0);
   return {clubId:row.club.countryId+'-'+row.club.clubId,
    played:row.played,won:row.won,drawn:row.drawn,lost:row.lost,
    goalsFor:row.gf,goalsAgainst:row.ga,goalDifference:row.gd,cleanSheets};
  });
  const totalGoals=fixtures.filter(f=>f.round===1)
   .reduce((n,f)=>n+f.homeGoals+f.awayGoals,0);
  const realSeason={
   schemaVersion:1,providerId:'authoritative-world',competitionId:'IT-1',
   selectedSeason:1,world,status:'partial',reason:null,
   provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',
    sourceRef:'world:'+world.generation+':season:1:'+'a'.repeat(64)},
   data:{season:1,seasonState:{day:13,phase:'active'},
    rulesVersion:manifest.competitions.find(c=>c.id==='IT-1').rules.version,
    participants:division.clubs.map(c=>c.countryId+'-'+c.clubId),
    fixtures:sportingFixtures,standings:{complete:false,rows:table},
    statistics:{matchesPlayed:8,totalGoals,goalsPerMatch:totalGoals/8,
     teams,players:Array.from({length:11},(_,i)=>({
      playerId:100+i,clubId:'IT-'+fixtures[0].homeId,
      appearances:1,starts:1,minutes:i===0?75:90,goals:0
     })),
     playerStatus:'available'},
    calendar:Array.from({length:56},(_,i)=>({
     day:i+1,fixtureIds:sportingFixtures.filter(f=>f.day===i+1).map(f=>f.id),
     played:sportingFixtures.filter(f=>f.day===i+1&&f.result!==null).length
    })),history:null}
  };
  const realPage=await browser.newPage({viewport:{width:1440,height:900}});
  let sportingReads=0,publishedReads=0;
  try{
   await realPage.route('**/api/world',route=>route.fulfill({
    status:200,contentType:'application/json',body:JSON.stringify({world})
   }));
   await realPage.route('**/api/competitions/IT-1/seasons/1',route=>{
    sportingReads++;
    return route.fulfill({status:200,contentType:'application/json',
     body:JSON.stringify(realSeason)});
   });
   await realPage.route('**/api/matches/seasons/1/competitions/IT-1',route=>{
    publishedReads++;
    return route.fulfill({status:200,contentType:'application/json',
     body:JSON.stringify({schemaVersion:1,providerId:'authoritative-world',
      status:'published',season:1,competitionId:'IT-1',
      provenance:{kind:'authoritative',sourceKind:'domestic',sourceHash:'a'.repeat(64)},
      fixtures:publicFixtures})});
   });
   await realPage.goto(base+'/competitions/it-1/standings?season=1',
    {waitUntil:'domcontentloaded'});
   await realPage.waitForFunction(()=>
    window.fcCompetitionContext?.seasonData?.provenance?.kind==='authoritative'&&
    document.querySelectorAll('#app-standings-body a[data-published-match]').length===16,
    null,{timeout:15000});
   assert.ok(sportingReads>0,'competition page actually read public sporting API');
   assert.equal(await realPage.evaluate(()=>
    window.fcCompetitionContext.seasonData.fixtures.filter(f=>f.homeGoals!==null).length),
    8,'a valid 75-minute player appearance cannot discard scored fixtures');
   await realPage.evaluate(()=>window.fcCompetitionRoute.set({view:'fixtures',matchday:1}));
   await realPage.waitForFunction(()=>
    document.querySelectorAll('#app-fixtures-list .app-fixture-goals').length===16);
   assert.equal(await realPage.locator('#app-fixtures-list a.app-fixture-score-link').count(),8,
    'scored Fixtures cards preserve official numeric links');
   assert.equal(publishedReads,1,'renderers share the same published match collection');
   checks+=3;
  }finally{await realPage.close()}
  // A first failed public season read must not strand Standings/Fixtures in
  // an empty shell. The world listener retries once for the same revision.
  const recovery=await browser.newPage({viewport:{width:1440,height:900}});
  let attempts=0;
  try{
   await recovery.route('**/api/world',route=>route.fulfill({
    status:200,contentType:'application/json',body:JSON.stringify({world})
   }));
   await recovery.route('**/api/competitions/IT-1/seasons/1',route=>{
    attempts++;
    return route.fulfill({status:attempts===1?503:200,contentType:'application/json',
     body:JSON.stringify(attempts===1?{error:{code:'sporting_data_unavailable'}}:realSeason)});
   });
   await recovery.route('**/api/matches/seasons/1/competitions/IT-1',route=>
    route.fulfill({status:200,contentType:'application/json',
     body:JSON.stringify({schemaVersion:1,providerId:'authoritative-world',
      status:'published',season:1,competitionId:'IT-1',
      provenance:{kind:'authoritative'},fixtures:publicFixtures})}));
   await recovery.goto(base+'/competitions/it-1/standings?season=1',
    {waitUntil:'domcontentloaded'});
   await recovery.waitForFunction(()=>
    window.fcCompetitionContext?.seasonData?.provenance?.kind==='authoritative'&&
    document.querySelectorAll('#app-standings-body a[data-published-match]').length===16,
    null,{timeout:15000});
   assert.equal(attempts,2,'a first failed public read retries once at the same world revision');
   await recovery.evaluate(()=>window.fcCompetitionRoute.set({view:'fixtures',matchday:1}));
   await recovery.waitForFunction(()=>
    document.querySelectorAll('#app-fixtures-list .app-fixture-goals').length===16);
   assert.equal(attempts,2,'Fixtures retains recovered data without further API reads');
   checks+=2;
  }finally{await recovery.close()}
 }

 await verifyCanonicalStateBrowser(browser,'chromium');
 checkpoint('initial-navigation-canonical-state');
 // Task 8: every canonical competition route initializes one shared, empty context.
 const allRoutes=["it","eng","es","de","fr","pt","nl","br"].flatMap(country=>[1,2].map(tier=>country+"-"+tier)).concat(cups);
 const routePage=await browser.newPage({viewport:{width:390,height:900}});
 try{
  for(const slug of allRoutes){
   const response=await routePage.goto(base+"/competitions/"+slug+"/stats",{waitUntil:"domcontentloaded"});
   assert.equal(response?.status(),200,"shared route "+slug);
   // Avoid unrelated background polling/network requests blocking the navigation gate.
   // Assert the actual competition context and statistics content instead.
   await routePage.waitForFunction(slug=>{
    const context=window.fcCompetitionContext;
    return context?.definition?.id?.toLowerCase()===slug&&
     context.selectedSeason===1&&
     document.querySelectorAll('#fc-dev-stats .fc-dev-stats-card').length===3;
   },slug);
   await routePage.waitForSelector('#competition-tab-stats[aria-selected="true"]');
   // The static tabs may be visible before their route controller is installed.
   // Wait for the canonical router, not merely first-paint panel state.
   await routePage.waitForFunction(()=>window.fcCompetitionRoute?.get?.()?.view==="stats");
   const actual=await routePage.evaluate(()=>({
    id:window.fcCompetitionContext?.definition?.id?.toLowerCase(),
    season:window.fcCompetitionContext?.selectedSeason,
    tabs:document.querySelectorAll(".app-competition-tabs [role=tab]").length,
    stats:document.querySelectorAll("#fc-dev-stats .fc-dev-stats-card").length
   }));
   assert.deepEqual(actual,{id:slug,season:1,tabs:8,stats:3},"shared route "+slug);
   // SH-02: activate Standings once before snapshotting its hydrated
   // crest host. The first transition from Stats may still mount data;
   // later navigation must preserve the stable DOM identity.
   await routePage.locator("#competition-tab-standings").click();
   await routePage.waitForFunction(()=>{
    const active=document.querySelector("#competition-tab-standings[aria-selected='true']");
    const panel=document.querySelector("#competition-panel-standings");
    return !!active&&!!panel&&!panel.hidden;
   });
   await routePage.evaluate(()=>{
    window.__sh02Tabs=[...document.querySelectorAll(".app-competition-tabs [role=tab]")];
    window.__sh02Panels=window.__sh02Tabs.map(tab=>document.getElementById(tab.getAttribute("aria-controls")));
    // Standings may reorder after authoritative hydration: track each club, not row zero.
    window.__sh02Crests=new Map([...document.querySelectorAll("#app-standings-body [data-club-crest]")]
      .map(host=>[host.dataset.clubCrest,host]));
   });
   for(const view of views){
    await routePage.locator("#competition-tab-"+view).click();
    await routePage.waitForFunction(view=>window.fcCompetitionRoute?.get?.()?.view===view,view);
    const observed=await routePage.evaluate(view=>{
     const tab=document.getElementById("competition-tab-"+view);
     const panel=document.getElementById("competition-panel-"+view);
     const index=window.__sh02Tabs.indexOf(tab);
     return {route:window.fcCompetitionRoute?.get()?.view,selected:tab?.getAttribute("aria-selected"),
      panelHidden:panel?.hidden,tabStable:index>=0,
      panelStable:index>=0&&window.__sh02Panels[index]===panel,
      // A loading standings table can mount fewer hosts than the full capacity.
      // Only assert identity for hosts already present at the captured baseline.
      crestStable:[...window.__sh02Crests].every(([clubId,host])=>host.isConnected&&
       document.querySelector(`#app-standings-body [data-club-crest="${clubId}"]`)===host)};
    },view);
    // When a crest host is unexpectedly replaced, report the exact club,
    // connectedness and hydration state without weakening the assertion.
    const crestDiagnostics=observed.crestStable?[]:await routePage.evaluate(()=>
     [...window.__sh02Crests].flatMap(([clubId,host])=>{
      const present=document.querySelector('#app-standings-body [data-club-crest="'+clubId+'"]');
      return host.isConnected&&present===host?[]:[{
       clubId,connected:host.isConnected,present:!!present,sameNode:host===present,
       loading:document.documentElement.dataset.fcStandingsLoading??null,
       pending:document.documentElement.dataset.fcDevStandingsPending??null,
       seasonTransition:document.documentElement.dataset.fcDevSeasonTransition??null,
       revision:window.fcCompetitionContext?.revision??null
      }];
     }));
    assert.deepEqual(observed,{route:view,selected:"true",panelHidden:false,tabStable:true,panelStable:true,crestStable:true},
     slug+"/"+view+" crest diagnostics: "+JSON.stringify(crestDiagnostics));
    assert.equal(await routePage.locator("#competition-panel-"+view).isVisible(),true,slug+"/"+view+" mounted view visible");
    checks++;
   }
  }
 }finally{await routePage.close()}

 // PAGE-LOAD-03B: independent cold pre-provider evidence for domestic P04/P05.
 for(const [slug,view,width,lang,season='1'] of [
  ['it-1','standings',320,'en'],['it-1','standings',390,'it'],
  ['it-1','standings',390,'it','2'],['it-2','fixtures',320,'en'],
  ['eng-1','fixtures',768,'de'],['de-1','standings',1440,'fr'],
  ['es-1','fixtures',390,'es']
 ]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(lang=>localStorage.setItem('football-conductor:language',lang),lang);
  let release;const gate=new Promise(resolve=>release=resolve);
  const blocked=async route=>{await gate;try{await route.continue()}catch{}};
  await page.route('**/competitions/_shared/compact.json',blocked);
  const route='/competitions/'+slug+'/'+view+'?season='+season+(view==='fixtures'?'&matchday=12':'');
  try{
   const response=await page.goto(base+route,{waitUntil:'domcontentloaded'});
   assert.equal(response?.status(),200,route);
   await page.waitForFunction(()=>document.documentElement.dataset.fcStandingsLoading==='true');
   const pending=await page.evaluate(view=>{
    const visible=n=>!!n&&!n.hidden&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden'&&getComputedStyle(n).display!=='none';
    const header=document.querySelector('.app-competition-header'),tabs=document.querySelector('.app-competition-tabs');
    const panel=document.getElementById('competition-panel-'+view),season=document.getElementById('app-competition-season');
    window.__fc03bNodes={header,tabs,panel,season};
    return {
     header:visible(header),title:document.getElementById('division-detail-name')?.textContent?.trim(),
     tabs:tabs.querySelectorAll('[role=tab]').length,
     selected:[...tabs.querySelectorAll('[aria-selected="true"]')].map(n=>n.id),
     panel:visible(panel),season:!!season,
     rows:document.querySelectorAll('#app-standings-body tr[data-world-club]').length,
     fixtureSlots:document.querySelectorAll('#app-fixtures-skeleton [data-skeleton-fixture]').length,
     round:document.getElementById('app-fixtures-round-number')?.textContent?.trim(),
     falseEmpty:view==='fixtures'&&visible(document.getElementById('app-fixtures-empty')),
     visibleNames:[...document.querySelectorAll(innerWidth<=620?
      '.app-standings-skeleton .app-skeleton-mobile [data-skeleton-identity] .app-world-mobile-club-name':
      '.app-standings-skeleton [data-skeleton-row] [data-skeleton-identity] .app-world-club-name')].filter(visible).length,
     visiblePlaceholders:[...document.querySelectorAll(innerWidth<=620?
      '.app-standings-skeleton .app-skeleton-mobile [data-skeleton-mobile] .app-world-mobile-name.app-skeleton-bar':
      '.app-standings-skeleton [data-skeleton-row] > th .app-skeleton-bar')].filter(visible).length,
     staticIdentity:document.documentElement.dataset.fcStandingsKnownIdentity,
     sportVisible:visible(document.querySelector('#competition-panel-standings > .app-world-standings #app-standings-body tr td:nth-child(10)')),
     firstNameLeft:(()=>{const n=document.querySelector(innerWidth<=620?
      '.app-standings-skeleton .app-skeleton-mobile [data-skeleton-mobile] .app-world-mobile-name.app-skeleton-bar':
      '.app-standings-skeleton [data-skeleton-row] > th .app-skeleton-bar');
      return n?n.getBoundingClientRect().left+(innerWidth<=620?47:55):null})(),
     firstNameWeight:(()=>{const n=document.querySelector(innerWidth<=620?
      '.app-standings-skeleton .app-skeleton-mobile [data-skeleton-identity] .app-world-mobile-club-name':
      '.app-standings-skeleton [data-skeleton-row] [data-skeleton-identity] .app-world-club-name');return n?getComputedStyle(n).fontWeight:null})(),
     crestProbe:(()=>{
      const host=document.querySelector('.app-standings-skeleton [data-club-crest-pending="true"]');
      if(!host)return null;
      const icon=host.querySelector('img.app-club-crest-image');
      return {src:icon?.getAttribute('src'),shield:getComputedStyle(host,'::before').display,visible:icon&&getComputedStyle(icon).visibility};
     })(),
     contextReady:!!window.fcCompetitionContext,
     bodyVisible:getComputedStyle(document.body).visibility!=='hidden'
    };
   },view);
   assert.ok(pending.title,'static competition identity '+route);
   assert.equal(pending.header,true,'visible title header '+route);
   assert.equal(pending.bodyVisible,true,'visible body before manifest '+route);
   assert.equal(pending.tabs,8,'eight native tabs '+route);
   assert.deepEqual(pending.selected,['competition-tab-'+view],'correct active view '+route);
   assert.equal(pending.panel,true,'selected panel shown before manifest '+route);
   assert.equal(pending.season,true,'season control from first paint '+route);
   assert.equal(pending.rows,0,'no club identity row before manifest '+route);
   assert.equal(pending.fixtureSlots,8,'eight reserved fixture slots '+route);
   assert.equal(pending.contextReady,false,'manifest genuinely held '+route);
   if(view==='standings'){
    assert.equal(pending.staticIdentity,undefined,'no Season 1 identity fast-path before manifest '+route);
    assert.equal(pending.visibleNames,0,'ID-ordered identities must not paint before ranking '+route);
    assert.equal(pending.visiblePlaceholders,16,'16 neutral reserved club slots '+route);
    assert.equal(pending.sportVisible,false,'no premature sporting values '+route);
    assert.ok(pending.firstNameLeft>0,'reserve loaded club text X '+route);
    assert.equal(pending.crestProbe,null,'no club crest URL before manifest '+route);
   }
   if(view==='fixtures'){
    assert.equal(pending.round,'12','selected matchday at first paint '+route);
    assert.equal(pending.falseEmpty,false,'pending fixtures cannot show confirmed-empty '+route);
   }
   console.log('PAGE-LOAD-03B KNOWN-IDENTITY PREPAINT '+JSON.stringify({slug,view,width,lang,season,visibleNames:pending.visibleNames}));
   release();
   await page.waitForFunction(id=>window.fcCompetitionContext?.definition?.id?.toLowerCase()===id&&!!window.fcCompetitionRoute?.get,slug);
   const after=await page.evaluate(()=>({
    header:window.__fc03bNodes.header===document.querySelector('.app-competition-header'),
    tabs:window.__fc03bNodes.tabs===document.querySelector('.app-competition-tabs'),
    season:window.__fc03bNodes.season===document.getElementById('app-competition-season'),
    panel:window.__fc03bNodes.panel===document.getElementById('competition-panel-'+window.fcCompetitionRoute.get().view)
   }));
   assert.deepEqual(after,{header:true,tabs:true,season:true,panel:true},'stable DOM after hydration '+route);
   if(view==='standings'&&season==='1'&&await page.evaluate(()=>
      !!document.querySelector(innerWidth<=620?
        '#app-standings-compact-list .app-world-mobile-club-name':
        '#app-standings-body .app-world-club-name'))){
    // Before a verified Admin confirmation, the static club catalogue must
    // not be used to satisfy a loaded-name requirement.
    const loadedLeft=await page.evaluate(()=>{
     const n=document.querySelector(innerWidth<=620?
      '#app-standings-compact-list .app-world-mobile-club-name':
      '#app-standings-body .app-world-club-name');
     return n?.getBoundingClientRect().left??null;
    });
    assert.ok(loadedLeft!==null&&Math.abs(loadedLeft-pending.firstNameLeft)<=2,
      'neutral slot and loaded club name aligned within 2px '+route+
      ': first='+pending.firstNameLeft+', loaded='+loadedLeft);
    const loadedWeight=await page.evaluate(()=>{
     const n=document.querySelector(innerWidth<=620?
      '#app-standings-compact-list .app-world-mobile-club-name':
      '#app-standings-body .app-world-club-name');
     return n?getComputedStyle(n).fontWeight:null;
    });
    assert.equal(loadedWeight,'700','loaded team names remain bold '+route);
   }
   if(view==='standings'&&slug==='it-1'&&season==='1'&&width===390){
    assert.equal(await page.evaluate(()=>!!document.querySelector('#app-standings-body [data-standing-rank]')),false,
      'unconfirmed participants cannot create a public league ranking');
    // Public URL navigation can reject a future season when the QA world is in Season 1.
    // Exercise the same canonical coordinator transition without inventing availability.
    assert.equal(await page.evaluate(()=>window.fcCompetitionContextApi.selectSeason(2)),true);
    await page.waitForFunction(()=>window.fcCompetitionContext?.selectedSeason===2);
    await page.evaluate(()=>window.fcStandingsLoading.set('page-load-03b-transition',true));
    const stale=await page.evaluate(()=>{
     const candidate=document.querySelector('.app-standings-skeleton .app-skeleton-mobile [data-skeleton-identity] .app-world-mobile-club-name');
     const shown=!!candidate&&candidate.getClientRects().length>0&&getComputedStyle(candidate).visibility!=='hidden';
     const results=document.querySelector('#competition-panel-standings>.app-world-standings');
     return {season:document.documentElement.dataset.fcStandingsKnownIdentity,oldNameShown:shown,sportShown:getComputedStyle(results).visibility!=='hidden'};
    });
    assert.deepEqual(stale,{season:'false',oldNameShown:false,sportShown:false},'no Season 1 identity/sport leakage in Season 2 pending frame');
    await page.evaluate(()=>window.fcStandingsLoading.set('page-load-03b-transition',false));
   }
   assert.deepEqual(errors,[],'no page exceptions '+route);
   checks++;
  }finally{release();await page.unroute('**/competitions/_shared/compact.json',blocked);await page.close()}
 }

 checkpoint('standings-transitions');
 // PERF-API-657: verify a direct page and hard refresh request only the
 // compact shared catalogue, keeping the public first-paint shell stable.
 for(const path of ['/competitions/it-1/fixtures?season=1&matchday=12',
                    '/competitions/int-1/postseason?season=1']){
  const page=await browser.newPage({viewport:{width:390,height:900}});
  const requests={compact:0,legacy:0};
  const compactRoute=async route=>{requests.compact++;await route.continue()};
  const legacyRoute=async route=>{requests.legacy++;await route.abort()};
  await page.route('**/competitions/_shared/compact.json',compactRoute);
  await page.route('**/competitions/_shared/manifest.json',legacyRoute);
  try{
   for(const mode of ['direct','refresh']){
    if(mode==='direct')await page.goto(base+path,{waitUntil:'domcontentloaded'});
    else await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.fcCompetitionContext?.definition?.id==='IT-1'||
      window.fcCompetitionContext?.definition?.id==='int-1');
    const valid=await page.evaluate(async()=>window.fcCompetitionModel.validManifest(
      await window.fcCompetitionManifestPromise));
    assert.equal(valid,true,'verified full rules after compact hydrate '+mode+' '+path);
    assert.equal(await page.locator('.app-competition-tabs [role=tab]').count(),8);
    assert.equal(await page.locator('[data-competition-load-error]').count(),0);
   }
   assert.equal(requests.compact,2,'one compact fetch per document including hard refresh '+path);
   assert.equal(requests.legacy,0,'never fetch heavy manifest '+path);
  }finally{await page.unroute('**/competitions/_shared/compact.json',compactRoute);
   await page.unroute('**/competitions/_shared/manifest.json',legacyRoute);await page.close()}
  checks++;
 }
 // PAGE-LOAD-03C: cold Rules and deferred-view shells before the shared manifest.
 // These are focused P06-P13 subchecks, not complete six-axis acceptance.
 for(const [slug,view,width,lang] of [
  ['it-1','rules',390,'it'],['it-2','awards',320,'en'],
  ['de-1','stats',1440,'de'],['nl-2','history',390,'fr'],
  ['int-1','rules',768,'es'],['int-2','awards',390,'it'],
  ['int-1','history',320,'en']
 ]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(language=>localStorage.setItem('football-conductor:language',language),lang);
  let release;const gate=new Promise(resolve=>release=resolve);
  const intercepted=async route=>{await gate;try{await route.continue()}catch{}};
  await page.route('**/competitions/_shared/compact.json',intercepted);
  const path='/competitions/'+slug+'/'+view+'?season=1';
  try{
   const response=await page.goto(base+path,{waitUntil:'domcontentloaded'});
   assert.equal(response?.status(),200,path);
   await page.waitForFunction(()=>document.documentElement.dataset.fcStandingsLoading==='true');
   const initial=await page.evaluate(view=>{
    const visible=node=>!!node&&!node.hidden&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden'&&getComputedStyle(node).display!=='none';
    const header=document.querySelector('.app-competition-header'),tabs=document.querySelector('.app-competition-tabs');
    const season=document.getElementById('app-competition-season'),panel=document.getElementById('competition-panel-'+view);
    window.__fc03cNodes={header,tabs,season,panel};
    const shell=panel?.querySelector('[data-competition-skeleton-root]'),rules=panel?.querySelector('.app-rules-content');
    return {title:document.getElementById('division-detail-name')?.textContent?.trim(),
      header:visible(header),tabs:tabs?.querySelectorAll('[role=tab]').length,
      active:[...tabs.querySelectorAll('[aria-selected="true"]')].map(n=>n.id),
      panel:visible(panel),season:!!season,context:!!window.fcCompetitionContext,
      rules:!!rules&&rules.querySelectorAll('.app-rules-section').length>0,
      skeleton:!!shell&&(view==='awards'||visible(shell)),
      pendingBars:shell?.querySelectorAll('.app-skeleton-bar').length??0,
      speculativeCards:!!shell&&[...shell.querySelectorAll('.app-competition-stat-card,.fc-awards-card')].some(visible),
      historyControls: shell?[...shell.querySelectorAll('.app-history-record-controls button')].filter(visible).map(b=>({disabled:b.disabled,pressed:b.getAttribute('aria-pressed')==='true'})):[],
      historyContent:!!shell&&[...shell.querySelectorAll('.app-history-record-group,.app-history-dev-archive-head,[data-skeleton-archive-row]')].some(visible),
      route:document.documentElement.dataset.competitionView===view};
   },view);
   assert.ok(initial.title,'known competition title before manifest '+path);
   assert.equal(initial.header,true,'static header '+path);
   assert.equal(initial.tabs,8,'eight native tabs '+path);
   assert.deepEqual(initial.active,['competition-tab-'+view],'correct parser-time selection '+path);
   assert.equal(initial.panel,true,'visible selected panel '+path);
   assert.equal(initial.season,true,'permanent season selector '+path);
   assert.equal(initial.context,false,'manifest truly intercepted '+path);
   assert.equal(initial.route,true,'route view set before provider '+path);
   if(view==='rules')assert.equal(initial.rules,true,'full static Rules before manifest '+path);
   else {
    assert.equal(initial.skeleton,true,'Permanent controls retain their shell '+path);
    assert.equal(initial.pendingBars,0,'No speculative bars in generated shell '+path);
    assert.equal(initial.speculativeCards,false,'No speculative cards during manifest read '+path);
    if(view==='awards')assert.equal(initial.panel,true,'Awards panel stays mounted with no speculative content '+path);
    if(view==='history'){
     assert.deepEqual(initial.historyControls,[{disabled:true,pressed:false},{disabled:true,pressed:false}],'Both scope controls are visible, neutral and disabled before data '+path);
     assert.equal(initial.historyContent,false,'No speculative record headings or archive rows '+path);
    }
   }
   release();
   await page.waitForFunction(slug=>window.fcCompetitionContext?.definition?.id?.toLowerCase()===slug&&!!window.fcCompetitionRoute?.get,slug);
   const hydrated=await page.evaluate(view=>({
    header:window.__fc03cNodes.header===document.querySelector('.app-competition-header'),
    tabs:window.__fc03cNodes.tabs===document.querySelector('.app-competition-tabs'),
    season:window.__fc03cNodes.season===document.getElementById('app-competition-season'),
    panel:window.__fc03cNodes.panel===document.getElementById('competition-panel-'+view),
    selected:document.getElementById('competition-tab-'+view)?.getAttribute('aria-selected'),
    rules:view!=='rules'||document.querySelector('#competition-panel-rules [data-rule-definition]')!==null
   }),view);
   assert.deepEqual(hydrated,{header:true,tabs:true,season:true,panel:true,selected:'true',rules:true},'permanent DOM survives hydration '+path);
   assert.deepEqual(errors,[],'no first-paint exceptions '+path);
   console.log('PAGE-LOAD-03C PREPAINT '+JSON.stringify({slug,view,width,lang,fullStaticRules:initial.rules,reservedView:initial.skeleton}));
   checks++;
  }finally{release();await page.unroute('**/competitions/_shared/compact.json',intercepted);await page.close()}
 }
 // PAGE-LOAD-03C2: synchronous Season 1 -> Season 2 source invalidation.
 // A transition must preserve the static shell and must not show old-season
 // Stats, History or Awards while the new season has no confirmed source.
 for(const [slug,view,width,lang] of [
  ['it-1','stats',390,'it'],
  ['it-2','history',1440,'en'],
  ['int-1','awards',320,'de']
 ]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(language=>localStorage.setItem('football-conductor:language',language),lang);
  const path='/competitions/'+slug+'/'+view+'?season=1';
  try{
   const response=await page.goto(base+path,{waitUntil:"domcontentloaded"});
   assert.equal(response?.status(),200,path);
   await page.waitForFunction(id=>window.fcCompetitionContext?.definition?.id?.toLowerCase()===id&&
    !!window.fcCompetitionContextApi?.selectSeason,slug);
   // Wait for semantic Stats/Awards state after initial hydration, not network idle.
   if(view==='stats'||view==='awards')await page.waitForFunction(view=>
    !!document.getElementById('competition-panel-'+view)?.dataset.fcContentState,view);
   const state=await page.evaluate(view=>{
    const header=document.querySelector('.app-competition-header');
    const tabs=document.querySelector('.app-competition-tabs');
    const seasonControl=document.getElementById('app-competition-season');
    const panel=document.getElementById('competition-panel-'+view);
    const before=window.fcCompetitionContext;
    const accepted=window.fcCompetitionContextApi.selectSeason(2);
    const after=window.fcCompetitionContext;
    return {accepted,season:after?.selectedSeason,revisionAdvanced:after?.revision>before.revision,
     data:after?.seasonData??null,
     headerStable:header===document.querySelector('.app-competition-header'),
     tabsStable:tabs===document.querySelector('.app-competition-tabs'),
     controlStable:seasonControl===document.getElementById('app-competition-season'),
     panelStable:panel===document.getElementById('competition-panel-'+view),
     selected:document.getElementById('competition-tab-'+view)?.getAttribute('aria-selected'),
     statsState:view==='stats'?panel.dataset.fcContentState:null,
     statsValues:view==='stats'?panel.querySelectorAll('#fc-dev-stats .app-competition-stat-value').length:null,
     awardsState:view==='awards'?panel.dataset.fcContentState:null,
     oldAwards:view==='awards'?[...panel.querySelectorAll('.fc-awards-card[data-award-status="available"]')].length:null,
     authoritativeHistory:view==='history'?!!panel.querySelector('[data-authoritative-history]:not([hidden])'):null};
   },view);
   assert.equal(state.accepted,true,'canonical season transition accepted '+path);
   assert.equal(state.season,2,'new selected season '+path);
   assert.equal(state.revisionAdvanced,true,'source revision advanced '+path);
   assert.equal(state.data,null,'new season starts without stale data '+path);
   for(const key of ['headerStable','tabsStable','controlStable','panelStable'])assert.equal(state[key],true,key+' '+path);
   assert.equal(state.selected,'true','active view remains selected '+path);
   if(view==='stats'){
    assert.equal(state.statsState,'unknown','unresolved Stats are not confirmed empty '+path);
    assert.equal(state.statsValues,0,'prior stats values removed '+path);
   }
   if(view==='awards'){
    assert.equal(state.awardsState,'unknown','unresolved Awards not confirmed empty '+path);
    assert.equal(state.oldAwards,0,'no old season award recipient '+path);
   }
   if(view==='history')assert.equal(state.authoritativeHistory,false,'no prior authoritative History '+path);
   assert.deepEqual(errors,[],'no transition errors '+path);
   console.log('PAGE-LOAD-03C2 SOURCE TRANSITION '+JSON.stringify({slug,view,width,lang,season:state.season}));
   checks++;
  }finally{await page.close()}
 }

 // Confirmed failure may show a localized error, not destroy Rules or tabs.
 for(const view of ['rules','history']){
  const page=await browser.newPage({viewport:{width:390,height:900}});
  const failure=route=>route.fulfill({status:503,contentType:'application/json',body:'{}'});
  await page.route('**/competitions/_shared/compact.json',failure);
  const path='/competitions/it-1/'+view+'?season=1';
  try{
   await page.goto(base+path,{waitUntil:'domcontentloaded'});
   await page.locator('[data-competition-load-error] [role=alert]').waitFor();
   assert.equal(await page.locator('.app-competition-tabs [role=tab]').count(),8,'failed manifest retains eight tabs '+path);
   assert.equal(await page.locator('#competition-tab-'+view).getAttribute('aria-selected'),'true','failed manifest retains active tab '+path);
   assert.equal(await page.locator('#competition-panel-'+view).count(),1,'failed manifest retains selected panel '+path);
   if(view==='rules')assert.ok(await page.locator('#competition-panel-rules [data-rule-definition]').count()>0,'canonical Rules survive manifest failure');
   await page.unroute('**/competitions/_shared/compact.json',failure);
   await page.reload({waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>window.fcCompetitionContext?.definition?.id==='IT-1');
   assert.equal(await page.locator('[data-competition-load-error]').count(),0,'hard refresh recovers '+path);
   checks++;
  }finally{await page.unroute('**/competitions/_shared/compact.json',failure);await page.close()}
 }

 // Manifest 503 and invalid JSON must retain permanent identity/navigation and
 // display an honest confirmed error; a hard refresh with a valid manifest recovers.
 for(const [kind,status,body] of [['503',503,'{}'],['invalid-json',200,'invalid json']]){
  const page=await browser.newPage({viewport:{width:390,height:900}});
  const broken=route=>route.fulfill({status,contentType:'application/json',body});
  await page.route('**/competitions/_shared/compact.json',broken);
  try{
   await page.goto(base+'/competitions/it-1/fixtures?season=1&matchday=12',{waitUntil:"domcontentloaded"});
   await page.locator('[data-competition-load-error] [role=alert]').waitFor();
   const state=await page.evaluate(()=>({
    shell:!!document.getElementById('app-divisions'),
    title:!!document.getElementById('division-detail-name')?.textContent?.trim(),
    tabs:document.querySelectorAll('.app-competition-tabs [role=tab]').length,
    rows:document.querySelectorAll('#app-standings-body tr[data-world-club]').length,
    falseEmpty:!document.getElementById('app-fixtures-empty')?.hidden
   }));
   assert.deepEqual(state,{shell:true,title:true,tabs:8,rows:0,falseEmpty:false},'confirmed failure leaves anonymous standings until catalog recovers: '+kind);
   await page.unroute('**/competitions/_shared/compact.json',broken);
   await page.reload({waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>window.fcCompetitionContext?.definition?.id==='IT-1');
   assert.equal(await page.locator('[data-competition-load-error]').count(),0,'recover on hard refresh '+kind);
   checks++;
  }finally{await page.unroute('**/competitions/_shared/compact.json',broken);await page.close()}
 }
 const firstPaint=await browser.newPage({viewport:{width:1440,height:900}});
 await firstPaint.route('**/assets/competition-page.js',route=>route.abort());
 await firstPaint.goto(base+'/competitions/int-1/postseason',{waitUntil:'domcontentloaded'});
 assert.equal(await firstPaint.evaluate(()=>Boolean(window.fcCompetitionContext)),false);
 assert.ok(await firstPaint.locator('#competition-panel-postseason').isVisible());
 assert.ok(await firstPaint.locator('.fc-bracket-links:visible').count()>0);
 assert.ok(await firstPaint.locator('[data-postseason-config-slot]').evaluateAll(nodes=>nodes.length===22&&nodes.every(node=>{
  const crest=getComputedStyle(node,'::before'),name=getComputedStyle(node,'::after');
  return crest.width==='28px'&&crest.height==='28px'&&name.width==='112px'&&name.height==='13px';
 })),
  'First paint reserves the club crest and name');
 const misplacedLinks=await firstPaint.locator('.fc-bracket-links:visible [data-bracket-link]').evaluateAll(paths=>paths.filter(path=>{
  const [sourceId,targetId]=path.dataset.bracketLink.split(':');
  const source=document.querySelector('[data-bracket-tie="'+sourceId+'"]').getBoundingClientRect();
  const target=document.querySelector('[data-bracket-tie="'+targetId+'"]').getBoundingClientRect();
  const origin=path.ownerSVGElement.getBoundingClientRect();
  const start=path.getPointAtLength(0),end=path.getPointAtLength(path.getTotalLength());
  return Math.abs(origin.left+start.x-source.right)>1||Math.abs(origin.top+start.y-source.top-source.height/2)>1||
    Math.abs(origin.left+end.x-target.left)>1||Math.abs(origin.top+end.y-target.top-target.height/2)>1;
 }).map(path=>path.dataset.bracketLink));
 assert.deepEqual(misplacedLinks,[],'Static links touch the center edges of the correct cards');
 for(const width of [320,390,620,768,1440]){
  await firstPaint.setViewportSize({width,height:900});
  const connectors=await firstPaint.evaluate(()=>{
   const cards=new Map([...document.querySelectorAll('[data-bracket-tie]')].map(node=>[node.dataset.bracketTie,node]));
   const all=[...document.querySelectorAll('[data-bracket-link]')];
   const visible=all.filter(path=>getComputedStyle(path.ownerSVGElement).display!=='none');
   const expected=[...new Set(all.map(path=>path.dataset.bracketLink))].filter(link=>{
    const [source,target]=link.split(':');
    const a=cards.get(source)?.closest('.fc-bracket-round')?.getBoundingClientRect();
    const b=cards.get(target)?.closest('.fc-bracket-round')?.getBoundingClientRect();
    return a&&b&&Math.abs(a.top-b.top)<=1&&b.left>a.left;
   });
   const missing=expected.filter(link=>!visible.some(path=>path.dataset.bracketLink===link));
   const unexpected=visible.filter(path=>!expected.includes(path.dataset.bracketLink)).map(path=>path.dataset.bracketLink);
   const misplaced=visible.filter(path=>{
    const [sourceId,targetId]=path.dataset.bracketLink.split(':');
    const source=cards.get(sourceId).getBoundingClientRect();
    const target=cards.get(targetId).getBoundingClientRect();
    const origin=path.ownerSVGElement.getBoundingClientRect();
    const start=path.getPointAtLength(0),end=path.getPointAtLength(path.getTotalLength());
    return Math.abs(origin.left+start.x-source.right)>1||Math.abs(origin.top+start.y-source.top-source.height/2)>1||
      Math.abs(origin.left+end.x-target.left)>1||Math.abs(origin.top+end.y-target.top-target.height/2)>1;
   }).map(path=>path.dataset.bracketLink);
   return {total:visible.length,expected:expected.length,missing,unexpected,misplaced};
  });
  // At 620px the drawer frees enough content width for two adjacent rounds.
  const expectedLinks=width<=390?0:width===1440?10:6;
  assert.deepEqual(connectors,{total:expectedLinks,expected:expectedLinks,missing:[],unexpected:[],misplaced:[]},
   'First-paint connections match exactly the same-row round pairs at '+width+'px');
 }
 await firstPaint.close();
 // Each cup has its own isolated Playwright page/context and distinct artifacts.
 // Keep widths and the eight direct routes serial *inside* each cup; allow
 // at most two independent cups in flight to shorten this FULL critical path.
 const matrixStarted=performance.now();
 await runIndependentCupMatrix(cups,widths,async(cup,width)=>{
  const cupWidthStarted=performance.now();
  const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  // The empty matrix is an explicitly unstarted protected source; Season 1
  // now publishes canonical fictional entrants. Keep the empty assertions.
  await page.addInitScript(()=>{
   if(sessionStorage.getItem('football-conductor:debug-enabled')===null)sessionStorage.setItem('football-conductor:debug-enabled','on');
   if(sessionStorage.getItem('football-conductor:standings-dev-season')===null){
    sessionStorage.setItem('football-conductor:standings-dev-season','0');
    sessionStorage.setItem('football-conductor:calendar-dev-world-day','1');
    sessionStorage.setItem('football-conductor:standings-dev-matchdays','0');
   }
  });
  for(const view of views){
   const url=base+"/competitions/"+cup+"/"+view;
   const response=await page.goto(url,{waitUntil:"domcontentloaded"});
   assert.equal(response?.status(),200,url);
   await page.waitForSelector('#competition-tab-'+view+'[aria-selected="true"]');
   await page.waitForFunction(id=>window.fcCompetitionContext?.definition?.id===id&&
    window.fcCompetitionContext?.selectedSeason===1&&window.fcDebugEnabled===true&&
    document.documentElement.dataset.fcDevCurrentSeason==='0'&&window.fcCompetitionContext?.seasonData===null,cup);
   // DOMContentLoaded exposes the permanent tabs before each view's dynamic
   // content is ready. Confirm the view's own semantic state, not network idle.
   await page.waitForFunction(view=>{
    const panel=document.getElementById('competition-panel-'+view);
    if(!panel||panel.hidden)return false;
    if(view==='fixtures'){
     const toolbar=document.getElementById('app-fixtures-toolbar');
     return !!panel.dataset.fcContentState&&!!toolbar&&!toolbar.getClientRects().length;
    }
    if(view==='stats'){
     const live=panel.querySelector('#fc-dev-stats');
     // A mounted live root is not necessarily interactive while the parser
     // navigation still owns the pending view. Require the reconciled DOM.
     return !!live&&panel.getAttribute('aria-busy')==='false'&&
      !panel.querySelector('[data-competition-skeleton-root]')&&
      live.querySelectorAll('.fc-dev-stats-card').length===3&&
      panel.querySelectorAll('[data-stats-view]').length===3&&
      [...live.querySelectorAll('[data-stats-view]')].every(button=>button.getClientRects().length>0&&getComputedStyle(button).visibility==='visible');
    }
    if(view==='awards'){
     // Live cards can mount before the first-paint skeleton is retired.
     // Readiness is the fully reconciled panel, not just 11 live cards.
     const live=panel.querySelectorAll(':scope > .fc-awards .fc-awards-card').length;
     const total=panel.querySelectorAll('.fc-awards-card').length;
     return !!panel.dataset.fcContentState&&live===11&&total===11&&
      !panel.querySelector('[data-competition-skeleton-root]');
    }
    if(view==='postseason')return panel.querySelectorAll('[data-bracket-tie]').length===11;
    return true;
   },view);
   const visible=await page.locator("#competition-panel-"+view).isVisible();
   if(!visible){
    const probe=await page.evaluate(view=>({
     url:location.href,view,route:window.fcCompetitionRoute?.get?.(),
     context:window.fcCompetitionContext?.definition?.id,
     season:window.fcCompetitionContext?.selectedSeason,
     panelHidden:document.getElementById('competition-panel-'+view)?.hidden,
     panelDisplay:getComputedStyle(document.getElementById('competition-panel-'+view)).display,
     bodyVisibility:getComputedStyle(document.body).visibility,
     prepaint:document.documentElement.dataset.fcCompetitionPrepaint,
     seasonUnavailable:document.documentElement.dataset.competitionSeasonUnavailable,
     loading:document.documentElement.dataset.fcStandingsLoading,
     bootstrap:!!window.fcCompetitionContextApi,domCore:!!window.fcCompetitionRenderDOM
    }),view);
    throw new Error('Competition panel invisible: '+JSON.stringify(probe)+' pageerrors='+JSON.stringify(errors));
   }
   assert.equal(await page.locator(".app-competition-header").count(),1);
   assert.equal(await page.locator("#division-detail-name").innerText(),cup==="int-1"?"Sovereign Cup":"Federation Cup");
   assert.equal(await page.locator(".app-competition-tabs [role=tab]").count(),8);
   assert.equal(await page.locator("#app-competition-season").isVisible(),true);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
   assert.equal(overflow,false,"horizontal overflow "+cup+" "+width+" "+view);
   const context=await page.evaluate(()=>({id:window.fcCompetitionContext?.definition.id,season:window.fcCompetitionContext?.selectedSeason,data:window.fcCompetitionContext?.seasonData,domestic:!!window.fcCompetitionDivision,frozen:Object.isFrozen(window.fcCompetitionContext?.definition.rules)}));
   assert.deepEqual(context,{id:cup,season:1,data:null,domestic:false,frozen:true});
   if(view==="rules"){
    assert.equal(await page.locator('[data-rule-metric="league.matches"]').innerText(),'72');
    assert.equal(await page.locator('[data-rule-metric="totalMatches"]').innerText(),'93');
    assert.equal(await page.locator('[data-rule-kind="relegated"]').count(),0);
    assert.equal(await page.locator('[data-rule-kind="promoted"]').count(),0);
   }
   if(view==="awards"){
    assert.equal(await page.locator('#competition-panel-awards > .fc-awards .fc-awards-card').count(),11,
      'Rendered awards must be mounted directly, never trapped in the aria-hidden skeleton');
    assert.equal(await page.locator('#competition-panel-awards .fc-awards-card').count(),11,
      'Only the 11 live awards cards may remain inside the mounted Awards panel');
    assert.equal(await page.locator('#competition-panel-awards [data-competition-skeleton-root]').count(),0,
      'The mounted Awards panel must discard its first-paint skeleton');
    assert.equal(await page.locator('.fc-awards-card-promotion,.fc-awards-card-playoff').count(),0);
    assert.equal(await page.locator('[data-award-status="available"]').count(),0);
   }
   if(view==='fixtures'){
    assert.equal(await page.locator('[data-fixture-round-choice]').count(),10); // 6 league rounds + 4 knockout phases; legs share one selector
    assert.equal(await page.locator('[data-fixture-round-choice="30"]').count(),0);
    assert.equal(await page.locator('#app-fixtures-toolbar').isVisible(),false);
   }
   if(view==='postseason'){
    assert.equal(await page.locator('[data-postseason-config-tie]').count(),11);
    const cards=page.locator('[data-bracket-tie]');
    assert.equal(await cards.count(),11);
    assert.equal(await page.locator('[data-postseason-help],[data-postseason-filter],[data-postseason-outcome]').count(),0);
    const cardLayout=await cards.evaluateAll(nodes=>nodes.map(card=>({
     id:card.dataset.bracketTie,width:card.offsetWidth,height:card.offsetHeight,rows:card.children.length,
     scores:card.querySelectorAll('[data-postseason-score]').length
    })));
    const geometry=await page.locator('.fc-bracket-board').evaluate(board=>{
     const rounds=[...board.querySelectorAll('.fc-bracket-round')].map(node=>node.getBoundingClientRect());
     return {trackWidths:rounds.map(rect=>rect.width),
      columnCount:new Set(rounds.map(rect=>Math.round(rect.left))).size};
    });
    const expectedColumns=width<=390?1:width===768?2:4;
    assert.equal(geometry.columnCount,expectedColumns,'responsive columns '+cup+' '+width);
    for(const {id,...card} of cardLayout)assert.deepEqual(card,{
     width:Math.round(geometry.trackWidths[0]),height:120,rows:2,scores:id==='final'?2:4
    },cup+' '+width+'px '+id+' fluid card geometry and scores');
    if(width===1440)assert.notEqual(geometry.trackWidths[0],320,'desktop cards adapt to available width');
    if(expectedColumns>1)assert.ok(geometry.trackWidths.every(cardWidth=>cardWidth>=260),
      'multi-column cards keep at least 260px for crest, name and scores at '+width+'px');
    const links=page.locator('.fc-bracket-links:visible [data-bracket-link]');
    assert.equal(await links.count(),width<=390?0:width===1440?10:6,'Only same-row connections visible');
    // Postseason shell mounts before the asynchronous API source finishes.
    // Preserve the first-paint skeleton but assert its release only after loading settles.
    await page.waitForFunction(()=>document.documentElement.dataset.fcStandingsLoading==='false',null,{timeout:10000});
    assert.equal(await page.locator('[data-postseason-config-slot]').first().evaluate(node=>getComputedStyle(node,'::before').content),'none','Unassigned slots become readable when loading settles');
    if(width===1440||width===768)assert.ok(await links.count()>0,'Adjacent rounds show connectors');
    if(width<=390)assert.equal(await links.count(),0,'Single-column rounds have no connector');
    const rounds=page.locator('[data-postseason-round]:visible');
    assert.deepEqual(await rounds.evaluateAll(nodes=>nodes.map(node=>node.dataset.postseasonRound)),['playoffs','quarterfinals','semifinals','final']);
    const columns=await rounds.evaluateAll(nodes=>nodes.map(node=>{
      const box=node.getBoundingClientRect();
      return {left:box.left,top:box.top,width:box.width};
    }));
    if(width===1440)assert.ok(columns.every((column,i)=>i===0||column.left>columns[i-1].left&&Math.abs(column.top-columns[0].top)<=1),'Desktop displays one column per round');
    if(width<=390)assert.ok(columns.every(column=>Math.abs(column.left-columns[0].left)<=1),'Small screens stack all rounds');
    if(width===768)assert.ok(Math.abs(columns[0].top-columns[1].top)<=1&&columns[2].top>columns[0].top&&Math.abs(columns[0].left-columns[2].left)<=1,'Two columns preserve round order at '+width);
    const brokenRanks=await page.locator('[data-postseason-position] strong').evaluateAll(nodes=>nodes.filter(node=>node.getBoundingClientRect().height>parseFloat(getComputedStyle(node).lineHeight)*1.2).map(node=>node.textContent));
    assert.deepEqual(brokenRanks,[],'seed rank digits must stay on one line at '+width+'px');
   }
   if(view==='stats'){
    await page.waitForFunction(()=>Boolean(window.fcCompetitionStats));
    assert.equal(await page.locator('#fc-dev-stats .fc-dev-stats-card').count(),3);
    assert.equal(await page.locator('#fc-dev-stats .app-competition-stat-value').count(),0);
    assert.equal(await page.locator('#competition-panel-stats [data-stats-view]').count(),3,'one settled Stats navigation');
    const emptyNav=page.locator('#competition-panel-stats [data-stats-view]');
    assert.equal(await emptyNav.evaluateAll(nodes=>nodes.every(n=>n.disabled&&n.getAttribute('aria-pressed')==='false'&&n.tabIndex===-1)),true);
    await emptyNav.nth(1).evaluate(n=>n.click());
    await emptyNav.nth(2).dispatchEvent('keydown',{key:'Home'});
    assert.equal(await page.locator('.fc-dev-stats-card').count(),3);
    assert.equal(await page.locator('.fc-dev-stats-team-card,.fc-dev-stats-leader-card').count(),0);
    assert.equal(await page.locator('.fc-dev-stats-expand').count(),0);
    await screenshot(page,cup+'-'+width+'-empty-stats.png');
    checks++;
   }
   checks++;
  }
  await page.goto(base+"/competitions/"+cup,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(id=>window.fcCompetitionContext?.definition?.id===id,cup);
  await page.waitForFunction(()=>Boolean(window.fcCompetitionStats)&&
   document.querySelectorAll('#fc-dev-stats [data-stats-view]').length===3);
  for(const [lang,label] of Object.entries(languages)){
   await page.evaluate(lang=>{document.documentElement.lang=lang},lang);
   await page.waitForFunction(expected=>document.querySelector("#competition-tab-standings")?.textContent===expected,label);
   const headings={en:"Competition format",de:"Wettbewerbsformat",es:"Formato de competición",fr:"Format de la compétition",it:"Formula della competizione"};
   await page.waitForFunction(expected=>document.querySelector('#rules-format')?.textContent===expected,headings[lang]);
   assert.equal(await page.locator('[data-rule-metric="league.matches"]').textContent(),'72');
   const statsLabels={en:['Overview','Teams','Players'],de:['Übersicht','Teams','Spieler'],es:['Resumen','Equipos','Jugadores'],fr:['Vue d’ensemble','Équipes','Joueurs'],it:['Panoramica','Squadre','Giocatori']};
   assert.deepEqual(await page.locator('#fc-dev-stats [data-stats-view]').allTextContents(),statsLabels[lang]);
   checks++;
  }
  for(const theme of ["dark","light"]){
   await page.evaluate(value=>localStorage.setItem("football-conductor:theme",value),theme);
   await page.reload({waitUntil:"domcontentloaded"});
   assert.equal(await page.locator("html").getAttribute("data-theme"),theme);
   await page.waitForFunction(id=>window.fcCompetitionContext?.definition?.id===id,cup);
   await page.locator('#competition-tab-postseason').click();
   await page.waitForFunction(()=>document.querySelectorAll('#competition-panel-postseason [data-bracket-tie]').length===11);
   await screenshot(page,cup+"-"+width+"-"+theme+".png");
   checks++;
  }
  // Explicitly start the protected Season 1, then verify the exact canonical
  // cup projection before replacing it with the synthetic renderer fixture.
  await setMatrixDebugSeason(page,1);
  await assertCanonicalDebugCup(page,cup);
  // The stats and bracket can mount before asynchronous source selection
  // has finished. Do not inject a fixture while bootstrap is still pending.
  await page.waitForFunction(()=>document.documentElement.dataset.fcStandingsLoading==='false'&&window.fcCompetitionSeasonReadState?.state==='debug');
  // Require the live supplied-data bootstrap as well as the existing readiness gate.
  await page.waitForFunction(id=>window.fcCompetitionContext?.definition?.id===id&&
   window.fcCompetitionContext?.selectedSeason===1&&window.fcDebugEnabled===true&&
   Number(document.documentElement.dataset.fcDevCurrentSeason)>=1&&
   document.querySelectorAll('#fc-dev-stats [data-stats-view]').length===3,cup);
  // This deliberately synthetic renderer fixture is fictional, never public.
  // Its provenance keeps it distinct from authoritative data.
  await page.evaluate(()=>{
   const countries=['IT','ENG','ES','DE','FR','PT','NL','BR'];
   const participants=Array.from({length:24},(_,i)=>({countryId:countries[Math.floor(i/3)],clubId:i%3+1,primaryName:'QA Club '+(i+1),abbr:'Q'+(i+1)}));
   const id=i=>participants[i].countryId+'-'+participants[i].clubId;
   const fixtures=Array.from({length:12},(_,i)=>({phaseId:'league',round:1,homeId:id(i),awayId:id(i+12),homeGoals:null,awayGoals:null,kickoff:null}));
   const standings=participants.map(club=>({club,played:6,won:2,drawn:2,lost:2,gf:5,ga:5,gd:0,pts:8,recent:[]}));
   const teams=participants.map(club=>({clubKey:club.countryId+'-'+club.clubId,clubName:club.primaryName,mp:6,gf:5,ga:5,w:2,cs:1,ppg:8/6,gd:0,unbeatenStreak:2}));
   const data={season:1,rulesVersion:window.fcCompetitionContext.definition.rules.version,participants,fixtures,results:[{id:'p89',winnerId:id(8)},{id:'q1',winnerId:id(0),legs:[{homeId:id(8),awayId:id(0),homeGoals:1,awayGoals:0},{homeId:id(0),awayId:id(8),homeGoals:2,awayGoals:0,afterExtraTime:true}]}],statistics:{standings,overview:{matchesPlayed:12,totalGoals:36,goalsPerMatch:3},teams,players:[]},status:'partial',provenance:{kind:'fictional',sourceRef:'qa-supplied-cup',approved:false}};
   if(!window.fcCompetitionContextApi.replaceSeasonData(data,window.fcCompetitionContext.revision))throw Error('QA supplied data rejected');
  });
  try{
   await page.waitForFunction(()=>window.fcCompetitionContext?.seasonData?.participants?.length===24&&
    document.querySelectorAll('#app-standings-body tr[data-world-club]').length===24&&
    [...document.querySelectorAll('#app-standings-body tr[data-world-club]')].every(row=>row.textContent.includes('QA Club ')));
  }catch(error){
   const state=await page.evaluate(()=>({url:location.href,debug:window.fcDebugEnabled,debugSeason:document.documentElement.dataset.fcDevCurrentSeason,revision:window.fcCompetitionContext?.revision,participants:window.fcCompetitionContext?.seasonData?.participants?.length,rows:document.querySelectorAll('#app-standings-body tr').length,empty:document.querySelector('#app-standings-body .app-competition-empty-row')?.textContent}));
   throw new Error('Supplied INT24 standings did not render: '+JSON.stringify(state)+' pageerrors='+JSON.stringify(errors),{cause:error});
  }
  assert.equal(await page.locator('#app-standings-body tr').count(),24);
  assert.equal(await page.locator('[data-postseason-config-slot="q1:0"]').innerText(),'QA Club 1');
  assert.equal(await page.locator('[data-postseason-config-slot="q1:1"]').innerText(),'QA Club 9');
  assert.equal(await page.locator('[data-postseason-score="q1:0:first"]').innerText(),'0');
  assert.equal(await page.locator('[data-postseason-score="q1:0:second"]').innerText(),'2');
  assert.equal(await page.locator('[data-postseason-score="q1:1:first"]').innerText(),'1');
  assert.equal(await page.locator('[data-postseason-score="q1:1:second"]').innerText(),'0');
  assert.ok(await page.locator('[data-postseason-resolution="q1"]').isVisible());
  // Score glyphs are now centered in fixed-size boxes. Test the box edges,
  // not the text glyph's right edge, to assert real layout alignment.
  const alignment=await page.locator('[data-bracket-tie="q1"]').evaluate(card=>{
   const rect=selector=>card.querySelector(selector).closest('.fc-bracket-score').getBoundingClientRect();
   const first=rect('[data-postseason-score="q1:0:first"]');
   const second=rect('[data-postseason-score="q1:0:second"]');
   const note=card.nextElementSibling.getBoundingClientRect().right;
   const edge=card.getBoundingClientRect().right;
   const round=value=>Math.round(value);
   return {gap:round(second.right-first.right),inset:round(edge-second.right),
    noteOffset:round(note-second.right),firstWidth:round(first.width),secondWidth:round(second.width)};
  });
  assert.deepEqual(alignment,{gap:30,inset:18,noteOffset:0,firstWidth:26,secondWidth:26},
   'Both fixed-width leg boxes and the resolution share the correct right edge');
  await screenshot(page,cup+'-'+width+'-supplied-knockouts.png');
  await page.locator('#competition-tab-stats').click();
  // The live Stats root can coexist with the interactive first-paint shell
  // until the loading controller reconciles the selected panel.
  await page.waitForFunction(()=>{
   const panel=document.getElementById('competition-panel-stats');
   const root=panel?.querySelector('#fc-dev-stats');
   return !!panel&&!panel.hidden&&panel.dataset.fcContentState==='available'&&
    !panel.querySelector('[data-competition-skeleton-root]')&&
    root?.querySelectorAll('.app-competition-stat-value').length===3&&
    panel.getAttribute('aria-busy')==='false'&&panel.querySelectorAll('[data-stats-view="overview"]').length===1&&
    [...root.querySelectorAll('[data-stats-view]')].every(button=>!button.disabled);
  });
  await page.locator('[data-stats-view="overview"]').click();
  assert.deepEqual(await page.locator('#competition-panel-stats .app-competition-stat-value').allTextContents(),['12','36','3.00']);
  await page.locator('[data-stats-view="overview"]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('.fc-dev-stats-team-card').count(),7);
  assert.equal(await page.locator('.fc-dev-stats-expand').count(),7);
  await screenshot(page,cup+'-'+width+'-supplied-stats-teams.png');
  const expand=page.locator('.fc-dev-stats-expand').first();
  await expand.focus();await page.keyboard.press('Enter');
  await page.waitForSelector('dialog.fc-dev-stats-dialog[open]');
  assert.equal(await page.locator('dialog .fc-dev-stats-top>li').count(),24);
  assert.equal(await page.locator('dialog .fc-dev-stats-rank').evaluateAll(nodes=>nodes.every(node=>node.textContent==='1')),true);
  await screenshot(page,cup+'-'+width+'-stats-dialog.png');
  await page.keyboard.press('Escape');await page.waitForSelector('dialog.fc-dev-stats-dialog',{state:'detached'});
  assert.equal(await expand.evaluate(el=>document.activeElement===el),true);
  await expand.click();await page.waitForSelector('dialog[open]');await page.mouse.click(2,2);
  await page.waitForSelector('dialog.fc-dev-stats-dialog',{state:'detached'});
  await expand.click();await page.locator('.fc-dev-stats-dialog-close').click();
  await page.waitForSelector('dialog.fc-dev-stats-dialog',{state:'detached'});
  checks+=3;
  await page.evaluate(()=>window.fcCompetitionRoute.set({view:'fixtures',matchday:1}));
  assert.equal(await page.locator('#app-fixtures-list [data-fixture-match]').count(),12);
  const before=await page.evaluate(()=>({revision:window.fcCompetitionContext.revision,clock:window.fcDevWorldClockSnapshot.current,data:window.fcCompetitionContext.seasonData}));
  await page.evaluate(()=>window.fcCompetitionRoute.set({matchday:'quarterfinals:2'}));
  await assertReservedCupSlots(page,cup,'quarterfinals',[1,2]);
  assert.deepEqual(await page.evaluate(()=>({revision:window.fcCompetitionContext.revision,clock:window.fcDevWorldClockSnapshot.current,data:window.fcCompetitionContext.seasonData})),before,'fixture browsing must not change simulation/data progress');
  assert.equal(await page.evaluate(()=>{window.fcCompetitionContextApi.clearSeasonData();return window.fcCompetitionContext.seasonData}),null,'clear must immediately withdraw supplied data');
  // An active canonical Debug publisher may repopulate after clear. Withdraw
  // the source explicitly to verify the same stable empty DOM.
  await setMatrixDebugSeason(page,0);
  await page.waitForFunction(()=>window.fcCompetitionContext?.seasonData===null&&
   document.querySelectorAll('#app-standings-body tr').length===1);
  assert.equal(await page.locator('#app-standings-body tr').count(),1);
  assert.equal(await page.locator('#app-fixtures-toolbar').isVisible(),false);
  assert.equal(await page.locator('#app-fixtures-list [data-fixture-match]').count(),0,'Unstarted source exposes no reservations');
  checks+=3;
  const tabs=page.locator(".app-competition-tabs [role=tab]");
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForURL("**/postseason?season=1");
  assert.equal(await tabs.nth(1).evaluate(el=>document.activeElement===el),true);
  await page.keyboard.press("End");
  await page.waitForURL("**/rewards?season=1");
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator("#competition-panel-rewards").waitFor({state:"visible"});
  const pointsToggle=page.locator('[data-reward-disclosure="points"]'),placementToggle=page.locator('[data-reward-disclosure="placement"]');
  const pointsDetails=page.locator('[data-reward-detail="points"]'),placementDetails=page.locator('[data-reward-detail="placement"]');
  assert.equal(await pointsToggle.getAttribute('aria-expanded'),'false');
  assert.equal(await placementToggle.getAttribute('aria-expanded'),'false');
  await pointsToggle.focus();await page.keyboard.press('Enter');
  assert.equal(await pointsToggle.getAttribute('aria-expanded'),'true');
  assert.equal(await pointsDetails.isVisible(),true);
  assert.equal(await placementDetails.first().isVisible(),false);
  await placementToggle.click();
  assert.equal(await placementDetails.first().isVisible(),true);
  assert.equal(await pointsDetails.isVisible(),true);
  await pointsToggle.click();
  assert.equal(await pointsDetails.isVisible(),false);
  assert.equal(await placementDetails.first().isVisible(),true);
  await placementToggle.focus();await page.keyboard.press('Space');
  assert.equal(await placementToggle.getAttribute('aria-expanded'),'false');
  assert.equal(await placementDetails.first().isVisible(),false);
  checks+=8;
  await page.goBack({waitUntil:"domcontentloaded"});
  await page.locator("#competition-panel-postseason").waitFor({state:"visible"});
  checks++;
  assert.deepEqual(errors,[],"JS errors "+cup+" "+width);
  await page.close();
  console.log('INT24_MATRIX|'+JSON.stringify({cup,width,elapsedMs:Math.round(performance.now()-cupWidthStarted)}));
 });
 console.log('INT24_MATRIX|'+JSON.stringify({phase:'all-cup-widths',elapsedMs:Math.round(performance.now()-matrixStarted)}));
 // Season 0 is a DEV-only inactive state shared by cups, domestic divisions,
 // Calendar and Club; it never creates a simulated season 0.
 const page=await browser.newPage({viewport:{width:390,height:900}});
 // Season 0 scenarios explicitly opt into Debug before the first protected paint.
 await page.addInitScript(()=>{if(sessionStorage.getItem('football-conductor:debug-enabled')===null)sessionStorage.setItem('football-conductor:debug-enabled','on')});
 const zeroErrors=[];page.on("pageerror",error=>zeroErrors.push(error.message));
 page.on("console",message=>{if(message.type()==="error"){
  console.log("DEV browser console: "+message.text());
  if(message.text().includes("DEV initial hydration failed"))zeroErrors.push(message.text());
 }});
 page.on("response",response=>{if(response.status()>=400)console.log("DEV HTTP "+response.status()+" "+response.url())});
 for(const route of ["/competitions/int-1/standings","/competitions/int-2/fixtures","/competitions/int-1/stats","/competitions/it-1/standings","/competitions/it-1/stats","/calendar","/clubs/it/1/overview"]){
  console.log("Season 0 QA route: "+route);
  await page.goto(base+route,{waitUntil:"domcontentloaded"});
  // The DEV widget can mount before the competition router finishes its
  // asynchronous manifest/bootstrap handoff. Season 0 must operate on the
  // actual ready competition, never assume an early widget means it exists.
  const waitForCompetitionRuntime=async()=>{
   if(!route.startsWith('/competitions/'))return;
   const [,root,id,view]=route.split('/');
   await page.waitForFunction(({id,view})=>{
    const context=window.fcCompetitionContext,router=window.fcCompetitionRoute?.get?.();
    return context?.definition?.id?.toLowerCase()===id &&
     context.selectedSeason===1 && router?.season==='1'&&router.view===view;
   },{id,view});
  };
  await waitForCompetitionRuntime();
  try{await page.waitForSelector('.fc-dev-widget-button')}catch(error){console.log("DEV state: "+JSON.stringify(await page.evaluate(()=>({url:location.href,dataset:{...document.documentElement.dataset},widgets:document.querySelectorAll('.fc-dev-widget').length}))));console.log("DEV JS errors: "+JSON.stringify(zeroErrors));throw error}
  await page.locator('.fc-dev-widget-button').click();
  const season=page.locator('[data-dev-control="season-number"]');
  assert.equal(await season.getAttribute('min'),'0');
  // Unapproved Season 0 must remove previously mounted DEV participants.
  // Switching back to Season 1 restores the same canonical club identities,
  // not the old DOM nodes: retaining those nodes would leak unconfirmed entrants.
  const assertSeasonOneCrests=async(label)=>{
   await page.waitForFunction(()=>window.fcCompetitionContext?.seasonData?.season===1 &&
    document.querySelectorAll('#app-standings-body [data-club-crest]').length===16);
   const actual=await page.locator('#app-standings-body [data-club-crest]').evaluateAll(hosts=>
    hosts.map(host=>host.dataset.clubCrest).sort());
   const expected=Array.from({length:16},(_,i)=>'IT-'+(i+1)).sort();
   assert.deepEqual(actual,expected,label+' must render the canonical 16 approved DEV identities');
  };
  const assertSeasonZeroUnconfirmed=async(label)=>{
   try{
    await page.waitForFunction(()=>window.fcCompetitionContext?.seasonData===null &&
     document.documentElement.dataset.fcStandingsLoading==='false' &&
     document.querySelectorAll('#app-standings-body [data-club-crest]').length===0 &&
     !!document.querySelector('#app-standings-body .app-competition-empty-row') &&
     !!document.querySelector('#app-standings-compact-list .app-world-mobile-empty'));
   }catch(error){
    // A source handoff regression must report what remained mounted, not
    // merely a 30-second timeout on an anonymous readiness predicate.
    console.error('SEASON_ZERO_DEBUG_DIAGNOSTIC '+JSON.stringify(await page.evaluate(()=>({
     enabled:window.fcDebugEnabled,devSeason:document.documentElement.dataset.fcDevCurrentSeason,
     devSeasons:document.documentElement.dataset.fcDevSeasons??null,
     contextSeason:window.fcCompetitionContext?.selectedSeason,
     contextData:window.fcCompetitionContext?.seasonData?.season??null,
     loading:document.documentElement.dataset.fcStandingsLoading,
     desktopRows:document.querySelectorAll('#app-standings-body tr').length,
     crests:document.querySelectorAll('#app-standings-body [data-club-crest]').length,
     emptyDesktop:!!document.querySelector('#app-standings-body .app-competition-empty-row'),
     emptyMobile:!!document.querySelector('#app-standings-compact-list .app-world-mobile-empty')
    }))));
    throw error;
   }
   assert.equal(await page.locator('#app-standings-body [data-world-club],#app-standings-compact-list [data-world-club]').count(),0,
    label+' must not leak any unconfirmed identities');
  };
  if(route==='/competitions/it-1/standings')await assertSeasonOneCrests('Initial DEV Season 1');
  await season.fill('0');await season.dispatchEvent('change');
  await page.waitForFunction(()=>document.querySelector('[data-dev-control="world-day"]')?.disabled===true);
  assert.equal(await page.locator('[data-dev-control="world-day-number"]').isDisabled(),true);
  assert.equal(await page.locator('[data-dev-control-row="world-day"] button:disabled').count(),2);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('football-conductor:standings-dev-season')),'0');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('football-conductor:standings-dev-matchdays')),'0');
  if(route.startsWith('/competitions/')){
   assert.equal(await page.locator('#app-competition-season').isDisabled(),false);
   assert.equal(await page.locator('#app-competition-season-value').innerText(),'1');
   assert.equal(await page.locator('#app-competition-season-unavailable').isVisible(),false);
   assert.equal(await page.locator('#competition-panel-'+route.split('/').at(-1)).isVisible(),true);
   assert.equal(await page.evaluate(()=>window.fcCompetitionRoute.get().season),'1');
   assert.deepEqual(await page.evaluate(()=>({season:window.fcCompetitionContext?.selectedSeason,data:window.fcCompetitionContext?.seasonData})),{season:1,data:null});
   if(route==='/competitions/it-1/standings')
    await assertSeasonZeroUnconfirmed('Season 1 -> 0 DEV rollback');
   if(route.endsWith('/stats')){assert.equal(await page.locator('#fc-dev-stats .fc-dev-stats-card').count(),3);assert.equal(await page.locator('#fc-dev-stats .app-competition-stat-value').count(),0)}
  }
  if(route==='/calendar'){
   assert.equal(await page.locator('#calendar-season-picker').isDisabled(),false);
   assert.equal(await page.locator('#calendar-season-value').innerText(),'1');
  }
  await page.reload({waitUntil:"domcontentloaded"});
  await waitForCompetitionRuntime();
  await page.waitForSelector('.fc-dev-widget-button');
  if(route==='/competitions/it-1/standings')
   await assertSeasonZeroUnconfirmed('Season 0 hard refresh');
  assert.equal(await page.locator('[data-dev-control="world-day"]').isDisabled(),true);
  if(route.startsWith('/competitions/')){
   assert.equal(await page.locator('#app-competition-season-value').innerText(),'1');
   assert.equal(await page.locator('#app-competition-season-unavailable').isVisible(),false);
   assert.equal(await page.locator('#competition-panel-'+route.split('/').at(-1)).isVisible(),true);
   if(route.endsWith('/stats'))assert.equal(await page.locator('#fc-dev-stats .app-competition-stat-value').count(),0);
   await page.locator('#app-competition-season').click();
   assert.deepEqual(await page.locator('#app-competition-season-menu [role=option]').allTextContents(),['1']);
   await page.locator('#app-competition-season').click();
  }
  if(route==='/calendar'){
   assert.equal(await page.locator('#calendar-season-value').innerText(),'1');
   await page.locator('#calendar-season-picker').click();
   assert.deepEqual(await page.locator('#calendar-season-menu [role=option]').allTextContents(),['1']);
   await page.locator('#calendar-season-picker').click();
  }
  await page.locator('.fc-dev-widget-button').click();
  await page.locator('[data-dev-control="season-number"]').fill('1');
  await page.locator('[data-dev-control="season-number"]').dispatchEvent('change');
  await page.waitForFunction(()=>document.querySelector('[data-dev-control="world-day"]')?.disabled===false&&window.fcDevWorldClockSnapshot?.current?.season===1);
  assert.equal(await page.evaluate(()=>window.fcDevWorldClockSnapshot?.current?.season),1);
  if(route.startsWith('/competitions/')){
   await page.waitForFunction(()=>document.querySelector('#app-competition-season')?.disabled===false);
   assert.equal(await page.evaluate(()=>window.fcCompetitionContext?.selectedSeason),1);
   if(/\/competitions\/int-[12]\//.test(route))await assertCanonicalDebugCup(page,route.split('/')[2]);
   else await page.waitForFunction(()=>window.fcCompetitionContext?.seasonData?.season===1);
   if(route==='/competitions/it-1/standings'){
    await assertSeasonOneCrests('Season 0 -> 1 DEV activation');
    await page.waitForFunction(()=>document.documentElement.dataset.fcStandingsLoading==='false');
   }
  }
  checks++;
 }
 assert.deepEqual(zeroErrors,[],"Season 0 JS errors");await page.close();
 // A changed current catalogue must not reinterpret an explicitly supplied
 // historical rules snapshot, scores or table. Interception is test-only.
 for(const id of ['IT-1','int-1','int-2']){
  const historyPage=await browser.newPage({viewport:{width:390,height:900}});
  await historyPage.addInitScript(()=>{
   if(sessionStorage.getItem('football-conductor:debug-enabled')===null)sessionStorage.setItem('football-conductor:debug-enabled','on');
   if(sessionStorage.getItem('football-conductor:standings-dev-season')===null){
    sessionStorage.setItem('football-conductor:standings-dev-season','0');
    sessionStorage.setItem('football-conductor:calendar-dev-world-day','1');
    sessionStorage.setItem('football-conductor:standings-dev-matchdays','0');
   }
  });
  await historyPage.route('**/competitions/_shared/compact.json',async route=>{
   const response=await route.fetch(),compact=await response.json();
   const json=competitionModel.expandCompactManifest(compact);
   const definition=json.competitions.find(definition=>definition.id===id);definition.rules.phases[0].points.win=2;
   if(id==='IT-1'){definition.rules.phases[0].rankOutcomes[0].to=2;definition.rules.phases[0].rankOutcomes[1].from=3;}
   else{
    const phase=definition.rules.phases.find(p=>p.id==='playoffs');phase.id='current-playoffs';
    phase.ties[0].participants[0].rank=6;phase.ties[1].participants[0].rank=5;
    definition.rules.phases[0].rankOutcomes.find(o=>o.targetPhaseId==='playoffs').targetPhaseId=phase.id;
    definition.metrics.phases[phase.id]=definition.metrics.phases.playoffs;delete definition.metrics.phases.playoffs;
    definition.capabilities.phaseIds=definition.rules.phases.map(p=>p.id);
   }
   await route.fulfill({response,json:competitionModel.packCompactManifest(json)});
  });
  await historyPage.goto(base+'/competitions/'+id.toLowerCase()+'/rules',{waitUntil:"domcontentloaded"});
  await historyPage.waitForFunction(()=>document.querySelector('[data-rule-metric="points.win"]')?.textContent==='2'&&window.fcCompetitionContext?.seasonData===null&&document.documentElement.dataset.fcDevCurrentSeason==='0');
  await setMatrixDebugSeason(historyPage,1);
  // The rules can render before the domestic DEV standings publisher finishes.
  // Establish the baseline before injecting a historical snapshot so a pending
  // initial publisher cannot repopulate the context after clearSeasonData().
  if(id==='IT-1')await historyPage.waitForFunction(()=>
   document.documentElement.dataset.fcDevStandingsPending===undefined &&
   window.fcCompetitionContext?.seasonData?.season===1);
  else await assertCanonicalDebugCup(historyPage,id);
  if(id==='IT-1')assert.equal(await historyPage.evaluate(()=>Object.hasOwn(document.documentElement.dataset,'fa'+'DevStandingsPending')),false,'retired DEV pending marker must not be published');
   const historical=await historyPage.evaluate(()=>{
   const context=window.fcCompetitionContext,definition=context.currentDefinition;
   const snapshot=JSON.parse(JSON.stringify(definition.rules));snapshot.phases[0].points.win=3;
   if(definition.category==='domestic'){snapshot.phases[0].rankOutcomes[0].to=1;snapshot.phases[0].rankOutcomes[1].from=2;}
   else{const phase=snapshot.phases.find(p=>p.id==='current-playoffs');phase.id='playoffs';phase.ties[0].participants[0].rank=5;phase.ties[1].participants[0].rank=6;snapshot.phases[0].rankOutcomes.find(o=>o.targetPhaseId==='current-playoffs').targetPhaseId='playoffs';}
   const participants=definition.category==='domestic'?window.fcCompetitionDivision.clubs:Array.from({length:24},(_,i)=>({countryId:['IT','ENG','ES','DE','FR','PT','NL','BR'][Math.floor(i/3)],clubId:i%3+1,primaryName:'History Club '+i}));
   const key=i=>participants[i].countryId+'-'+participants[i].clubId;
   const data={season:1,rulesVersion:snapshot.version,rulesSnapshot:snapshot,participants,fixtures:definition.category==='international'?[{phaseId:'playoffs',tieId:'p512',leg:1,homeId:key(11),awayId:key(4),homeGoals:2,awayGoals:1,kickoff:null}]:null,results:[],statistics:definition.category==='international'?{standings:participants.map(club=>({club,played:6,won:0,drawn:6,lost:0,gf:0,ga:0,gd:0,pts:6,recent:[]}))}:null,status:'partial',provenance:{kind:'fictional',sourceRef:'qa-historical-rules',approved:false}};
   if(!window.fcCompetitionContextApi.replaceSeasonData(data,context.revision))throw Error('Historical snapshot rejected');
   return JSON.stringify(data);
  });
  await historyPage.waitForFunction(()=>document.querySelector('[data-rule-metric="points.win"]')?.textContent==='3');
  assert.equal(await historyPage.evaluate(()=>JSON.stringify(window.fcCompetitionContext.seasonData)),historical);
  await screenshot(historyPage,id.toLowerCase()+'-historical-rules.png');
  if(id.startsWith('int-')){
   assert.equal(await historyPage.locator('[data-postseason-config-slot="p512:0"] [data-club-crest]').getAttribute('data-club-crest'),'ENG-2');
   assert.equal(await historyPage.locator('[data-fixture-round-choice="playoffs:1"]').count(),1);
   assert.equal(await historyPage.locator('[data-fixture-round-choice="current-playoffs:1"]').count(),0);
   await historyPage.evaluate(()=>window.fcCompetitionRoute.set({view:'fixtures',matchday:'playoffs:1'}));
   const historicalRows=historyPage.locator('#app-fixtures-list [data-fixture-match]');
   assert.deepEqual(await historicalRows.evaluateAll(rows=>rows.map(r=>r.dataset.fixtureMatch)),['playoffs:1:DE-3:ENG-2',...['p512','p611','p710','p89'].map(tie=>'pending:playoffs:2:'+tie)]);
   assert.equal(await historicalRows.locator('.app-fixture-goals').count(),2,'Only the explicitly supplied historical first leg is scored');
   assert.deepEqual(await historyPage.locator('#app-fixtures-list .app-fixture-goals').allTextContents(),['2','1']);
   assert.equal(await historicalRows.filter({has:historyPage.locator('.app-fixture-pending')}).count(),4,'All remaining reserved legs remain unresolved');
   assert.deepEqual(await historyPage.locator('#app-fixtures-list [data-fixture-match^="pending:"] .app-fixture-score').allTextContents(),['—','—','—','—']);
   // Open the real History tab and settle the actual DEV source before
   // installing the explicitly approved synthetic player-record QA fixture.
   await historyPage.locator('#competition-tab-history').click();
   const historyPanel=historyPage.locator('#competition-panel-history');
   await historyPage.waitForFunction(()=>window.fcCompetitionRoute?.get?.().view==='history'&&document.querySelector('#competition-tab-history')?.getAttribute('aria-selected')==='true'&&document.getElementById('competition-panel-history')?.getAttribute('aria-busy')==='false'&&document.documentElement.dataset.fcHistoryLoading==='false'&&!document.querySelector('#competition-panel-history > [data-competition-skeleton-root]'));
   assert.equal(await historyPanel.isVisible(),true,'Cup History panel is visible after real navigation');
   const seasonScope=historyPanel.locator('[data-history-empty] [data-history-record-scope="season"]');
   await seasonScope.click();
   assert.equal(await seasonScope.getAttribute('aria-pressed'),'true');
   await historyPage.evaluate(()=>{
    const context=window.fcCompetitionContext,row=(playerId,playerName,countryId,goals)=>({playerId,playerName,countryId,clubId:1,goals,assists:0,appearances:1,cleanSheets:0});
    window.fcHistoryPlayerRecords.applyCanonicalHistory({source:'canonical',competitionId:context.definition.id,coverage:'complete',provenance:{approved:true},seasons:[{seasonId:1,status:'completed',dataStatus:'approved',playerStatsComplete:true,rulesVersion:context.definition.rules.version,rulesSnapshot:context.definition.rules,playerStats:[row('p1','First Player','IT',3),row('p1','First Player','ENG',3),row('p2','Second Player','ENG',6)]}]});
   });
   const detail=historyPanel.locator('[data-history-player-record="seasonGoals"] [data-history-detail]');
   await detail.waitFor({state:'visible'});
   assert.equal(await detail.count(),1,'One visible canonical seasonal record detail');
   assert.equal(await detail.textContent(),'+1','Two tied record holders');
   await detail.click();
   await historyPage.waitForSelector('.app-history-player-dialog[open]');
   assert.equal(await historyPage.locator('dialog a[href="/clubs/it/1/overview"]').count(),1);
   assert.equal(await historyPage.locator('dialog a[href="/clubs/eng/1/overview"]').count(),2);
   await screenshot(historyPage,id+'-historical-player-dialog.png');
   await historyPage.keyboard.press('Escape');await historyPage.waitForSelector('.app-history-player-dialog[open]',{state:'detached'});
   await historyPage.waitForFunction(()=>document.activeElement?.matches('[data-history-player-record="seasonGoals"] [data-history-detail]'));
   assert.equal(await detail.evaluate(button=>document.activeElement===button),true,'Historical dialog restores focus');
   console.log('INT24_HISTORICAL_PLAYER_DIALOG_PASS|'+id+'|390|seasonGoals');
  }
  assert.equal(await historyPage.evaluate(()=>{window.fcCompetitionContextApi.clearSeasonData();return window.fcCompetitionContext.seasonData}),null);
  await setMatrixDebugSeason(historyPage,0);
  await historyPage.waitForFunction(()=>document.querySelector('[data-rule-metric="points.win"]')?.textContent==='2'&&window.fcCompetitionContext?.seasonData===null);
  assert.equal(await historyPage.evaluate(()=>window.fcCompetitionContext.seasonData),null);
  if(id==='IT-1'){
   await setMatrixDebugSeason(historyPage,2);
   // #531: an implicit season follows the new current Debug season. Pin the
   // historical Season 1 explicitly before asserting its archived rule snapshot.
   await historyPage.waitForFunction(()=>window.fcCompetitionContext?.selectedSeason===2);
   await historyPage.evaluate(()=>window.fcCompetitionRoute.set({season:'1'}));
   await historyPage.waitForFunction(()=>window.fcCompetitionContext?.selectedSeason===1&&window.fcCompetitionContext?.seasonData?.rulesSnapshot?.phases[0].points.win===3);
   assert.equal(new URL(historyPage.url()).searchParams.get('season'),'1');
   assert.notEqual(await historyPage.locator('#app-standings-body tr').nth(1).getAttribute('data-standing-outcome'),'champion');
   assert.notEqual(await historyPage.locator('#app-standings-compact-list>li').nth(1).getAttribute('data-standing-outcome'),'champion');
   await historyPage.evaluate(()=>window.fcCompetitionRoute.set({view:'standings'}));
   await screenshot(historyPage,'it-1-historical-dev-standings.png');checks++;
  }
  await historyPage.close();checks++;
 }
 checkpoint('competition-matrix-and-history');
 // PR 318: shared domestic qualification bands, localized legends and centered form letters.
 const formPage=await browser.newPage({viewport:{width:1440,height:900}});
 await formPage.addInitScript(()=>{if(sessionStorage.getItem('football-conductor:debug-enabled')===null)sessionStorage.setItem('football-conductor:debug-enabled','on')});
 await formPage.goto(base+'/competitions/it-1/standings',{waitUntil:"domcontentloaded"});
 await formPage.evaluate(()=>{
  sessionStorage.setItem('football-conductor:standings-dev-preview','on');
  sessionStorage.setItem('football-conductor:standings-dev-season','2');
  sessionStorage.setItem('football-conductor:standings-dev-matchdays','15');
  sessionStorage.removeItem('football-conductor:calendar-dev-world-day');
  window.dispatchEvent(new Event('fc:fictional-standings-change'));
 });
 await formPage.reload({waitUntil:"domcontentloaded"});
 await formPage.waitForSelector('.app-world-form-glyph');
 for(const width of widths)for(const theme of ['dark','light'])for(const lang of Object.keys(languages)){
  await formPage.setViewportSize({width,height:900});
  await formPage.evaluate(({theme,lang})=>{document.documentElement.dataset.theme=theme;document.documentElement.lang=lang},{theme,lang});
  await formPage.waitForFunction(label=>document.querySelector('#competition-tab-standings')?.textContent===label,languages[lang]);
  const actual=await formPage.evaluate(()=>{
   const glyphs=[...document.querySelectorAll('.app-world-form-dot')].filter(el=>el.getBoundingClientRect().width>0).map(el=>el.querySelector('.app-world-form-glyph')||el);
   return {
    bands:[...document.querySelectorAll('#app-standings-body tr')].slice(0,7).map(el=>el.dataset.standingOutcome||''),
    centered:glyphs.length>0&&glyphs.every(el=>{const range=document.createRange();range.selectNodeContents(el);const text=range.getBoundingClientRect(),box=el.getBoundingClientRect();return Math.abs((text.left+text.right)-(box.left+box.right))<=2&&Math.abs((text.top+text.bottom)-(box.top+box.bottom))<=3}),
    labels:['sovereign','federation'].every(kind=>document.querySelector('#standings-outcome-'+kind+' [data-competition-outcome]').textContent===window.fcCompetitionRulesView.legendLabel(window.fcCompetitionContext.definition,{kind},document.documentElement.lang)),
    colors:['sovereign','federation'].map(kind=>getComputedStyle(document.querySelector('[data-standing-outcome="'+kind+'"]')).getPropertyValue('--standing-outcome-color').trim())
   };
  });
  assert.deepEqual(actual.bands,['champion','sovereign','sovereign','federation','federation','federation','']);
  assert.equal(actual.centered,true,'Form letter centering '+JSON.stringify({width,theme,lang}));
  assert.equal(actual.labels,true,'Localized qualification legend '+lang);
  assert.deepEqual(actual.colors,['#6B8FE3','#8D72C8']);checks++;
 }
 await formPage.close();
 checkpoint('form-layout');
 checks+=await verifyFe04AccessibilityBrowser(browser);
 checkpoint('accessibility');
 console.log("INT24 Chromium QA PASS: "+checks+" checks; "+screenshots+" screenshots");
}finally{await browser.close()}
