// #643: isolated presentation fixtures, no remote DB or sporting writes.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {createBrowserTiming} from '../tools/ci-browser-timing.mjs';

export async function verifyCompetitionPlayerStats(browser,{engine='chromium'}={}){
 const timing=createBrowserTiming('competition-player-stats',engine);
 try{
 let checks=0;
 for(const id of ['it-1','int-1','int-2'])for(const width of [390,1440]){
  const scenarioStart=timing.now();
  const contextStart=timing.now();
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[],playerRequests=[];
  timing.sample('context-page-ready',timing.now()-contextStart);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/players'))playerRequests.push(request.url())});
  try{
   let phaseStart=timing.now();
   await page.addInitScript(width=>{
    localStorage.setItem('football-conductor:language',width===390?'it':'en');
    localStorage.setItem('football-conductor:theme',width===390?'light':'dark');
   },width);
   // The public world is explicitly unavailable; fixtures below are supplied
   // only to the presentation API after its asynchronous reader is suspended.
   await page.route('**/api/**',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.goto('http://app.localhost:2000/competitions/'+id+'/stats?season=1',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.fcCompetitionContextApi&&window.fcCompetitionContext?.selectedSeason===1&&window.fcCompetitionStats);
   timing.sample('public-bootstrap-ready',timing.now()-phaseStart);
   phaseStart=timing.now();
   assert.equal(await page.evaluate(()=>{window.fcDevPreviewMode=true;return window.fcCompetitionContextApi.setDebugSeason(1)}),true);
   await page.evaluate(()=>{
    const c=window.fcCompetitionContext,capacity=c.definition.capacity,countries=['IT','ENG','ES','DE','FR','PT','NL','BR'];
    const participants=Array.from({length:capacity},(_,i)=>({countryId:capacity===16?'IT':countries[Math.floor(i/3)],clubId:capacity===16?i+1:i%3+1,primaryName:'QA Club '+(i+1)}));
    const teams=participants.map(club=>({clubKey:club.countryId+'-'+club.clubId,clubName:club.primaryName,mp:1,gf:1,ga:1,w:0,cs:0,ppg:1,gd:0,unbeatenStreak:1}));
    const data={season:1,rulesVersion:c.definition.rules.version,participants,fixtures:[],results:[],status:'partial',provenance:{kind:'authoritative',sourceRef:'isolated-browser-fixture'},statistics:{standings:[],overview:{matchesPlayed:8,totalGoals:16,goalsPerMatch:2},teams,players:[]}};
    window.__stats643Data=data;
    window.__stats643Supply=mode=>{
     const next=structuredClone(data);
     next.statistics.players=mode==='fallback'?[]:Array.from({length:mode==='mixed'?11:22},(_,i)=>({playerId:i+1,name:i===0?null:'QA Player '+String(i+1).padStart(2,'0'),clubKey:mode==='mixed'||i<11?'IT-1':'IT-2',appearances:1,starts:1,minutes:i===0?75:90,goals:i===1?2:i<8?1:0}));
     if(mode==='no-games'){next.statistics.players=[];next.statistics.overview={matchesPlayed:0,totalGoals:0,goalsPerMatch:0};}
     if(mode==='archive'){next.seasonState={day:56,phase:'closed'};next.status='available';next.statistics.players=[{playerId:58,name:'Archived Player',clubKey:'IT-1',appearances:30,starts:30,minutes:2700,goals:2,averageRating:6.75,ratedAppearances:20,cleanSheets:10}];}
     if(!window.fcCompetitionContextApi.replaceSeasonData(next,window.fcCompetitionContext.revision))throw Error('Stats fixture rejected');
    };
    window.__stats643Supply('real');
   });
   timing.sample('isolated-fixture-ready',timing.now()-phaseStart);
   phaseStart=timing.now();
   const cardSizes=async selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));
   await page.locator('#fc-dev-stats [data-stats-view="overview"]').click();
   // Real pointer movement: enabled controls highlight, disabled controls
   // remain neutral, and the active green selection stays green on hover.
   if(width===1440){
    const nav=page.locator('#fc-dev-stats [data-stats-view]');
    const style=el=>el.evaluate(n=>{const s=getComputedStyle(n);return {background:s.backgroundColor,border:s.borderColor,pointer:s.pointerEvents,cursor:s.cursor};});
    const move=async el=>{await el.scrollIntoViewIfNeeded();const b=await el.boundingBox();assert.ok(b);await page.mouse.move(b.x+b.width/2,b.y+b.height/2);};
    // Observe the actual settled state, not a transient computed style
    // immediately following a data revision or theme change (WebKit).
    const waitReady=()=>page.waitForFunction(()=>{
     const panel=document.getElementById('competition-panel-stats');
     const buttons=[...panel.querySelectorAll('#fc-dev-stats [data-stats-view]')];
     return panel.getAttribute('aria-busy')==='false'&&buttons.length===3&&
      buttons.every((b,i)=>!b.disabled&&b.getAttribute('aria-pressed')===String(i===0))&&
      getComputedStyle(buttons[0]).backgroundColor==='rgb(23, 109, 97)'&&
      getComputedStyle(buttons[1]).backgroundColor==='rgba(0, 0, 0, 0)';
    });
    const waitNeutral=()=>page.waitForFunction(()=>{
     const panel=document.getElementById('competition-panel-stats');
     const buttons=[...panel.querySelectorAll('#fc-dev-stats [data-stats-view]')];
     return panel.getAttribute('aria-busy')==='false'&&buttons.length===3&&buttons.every(b=>{
      const s=getComputedStyle(b);
      return b.disabled&&b.getAttribute('aria-pressed')==='false'&&s.pointerEvents==='none'&&
       s.cursor==='default'&&s.backgroundColor==='rgba(0, 0, 0, 0)';
     });
    });
    for(const theme of ['dark','light']){
     await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
     await page.mouse.move(1,1);
     await waitReady();
     const inactive=await style(nav.nth(1)),active=await style(nav.nth(0));
     assert.equal(active.background,'rgb(23, 109, 97)',theme+' selected Stats is green at rest');
     assert.equal(inactive.background,'rgba(0, 0, 0, 0)',theme+' unselected Stats is neutral at rest');
     await nav.nth(1).hover();
     await page.waitForFunction(()=>{
      const b=document.querySelector('#fc-dev-stats [data-stats-view=teams]');
      const token=getComputedStyle(b).getPropertyValue('--fc-field-hover-bg').trim();
      const rgb=token.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
      const expected=rgb?'rgb('+rgb.slice(1).map(hex=>parseInt(hex,16)).join(', ')+')':token;
      return b.matches(':hover')&&getComputedStyle(b).backgroundColor===expected;
     });
     assert.notEqual((await style(nav.nth(1))).background,inactive.background,theme+' enabled Stats hover');
     await nav.nth(0).hover();
     await page.waitForFunction(()=>{const b=document.querySelector('#fc-dev-stats [data-stats-view=overview]');return b.matches(':hover')&&b.getAttribute('aria-pressed')==='true'&&getComputedStyle(b).backgroundColor==='rgb(23, 109, 97)';});
     assert.equal((await style(nav.nth(0))).background,active.background,theme+' selected Stats retains highlight');
     await page.evaluate(()=>window.__stats643Supply('no-games'));
     await page.mouse.move(1,1);
     await waitNeutral();
     const disabled=await style(nav.nth(0));assert.equal(disabled.pointer,'none');assert.equal(disabled.cursor,'default');
     for(let i=0;i<3;i++){await move(nav.nth(i));assert.deepEqual(await style(nav.nth(i)),disabled,theme+' disabled Stats stays neutral');}
     await page.mouse.move(1,1);
     await page.evaluate(()=>window.__stats643Supply('real'));
     await waitReady();
    }
    await page.evaluate(()=>document.documentElement.dataset.theme='dark');await page.mouse.move(1,1);
   }
   const overviewFilled=await cardSizes('#fc-dev-stats .fc-dev-stats-card');
   assert.deepEqual(await page.locator('#fc-dev-stats .fc-dev-stats-card strong').allTextContents(),
    ['8','16',width===390?'2,00':'2.00'],'Overview formats its three values in the selected language');
   // Test the actual pending-shell selector, while retaining the isolated
   // latent geometry oracle below for previously accepted card geometry.
   const pendingVisibility=await page.evaluate(()=>{
    const panel=document.getElementById('competition-panel-stats');
    return ['overview','teams','players'].map(view=>{
     const shell=document.createElement('div');shell.className='app-competition-view-skeleton';
     shell.dataset.competitionSkeletonRoot='stats-'+view;
     shell.style.display='block';shell.innerHTML=window.fcCompetitionStats.renderPendingNavigation(view);
     panel.append(shell);
     try{return {view,nav:shell.querySelector('.fc-dev-stats-nav').getClientRects().length>0,
      visibleCards:[...shell.querySelectorAll('.app-competition-stat-card')].filter(n=>n.getClientRects().length).length};}
     finally{shell.remove();}
    });
   });
   assert.deepEqual(pendingVisibility,['overview','teams','players'].map(view=>({view,nav:true,visibleCards:0})));
   const overviewShell=await page.evaluate(()=>{
    const live=document.getElementById('fc-dev-stats');
    const shell=document.createElement('div');
    shell.className='app-competition-view-skeleton';
    shell.style.cssText='display:block;position:absolute;visibility:hidden;pointer-events:none;left:0;top:0;width:'+live.getBoundingClientRect().width+'px';
    shell.innerHTML=window.fcCompetitionStats.renderSkeleton('overview');
    live.parentElement.append(shell);
    try{
     const bounds=n=>({width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height});
     const slots=host=>[...host.querySelectorAll('.fc-dev-stats-card')].map(card=>{
      const r=card.getBoundingClientRect(),value=card.querySelector('.app-competition-stat-value').getBoundingClientRect();
      return {height:value.height,offset:value.top-r.top};
     });
     return {cards:[...shell.querySelectorAll('.fc-dev-stats-card')].map(bounds),
      skeletonSlots:slots(shell),liveSlots:slots(live)};
    }finally{shell.remove()}
   });
   assert.deepEqual(overviewShell.cards,overviewFilled,'Overview latent card dimensions match populated boxes');
   assert.deepEqual(overviewShell.skeletonSlots,overviewShell.liveSlots,'Overview number slots align with the skeletons');
   assert.ok(overviewShell.liveSlots.every(slot=>slot.height===50),'every Overview value has one 50px track');
   await page.evaluate(()=>{document.documentElement.lang='de'});
   await page.waitForFunction(()=>document.querySelector('#fc-dev-stats .fc-dev-stats-card:nth-child(3) strong')?.textContent==='2,00');
   await page.evaluate(lang=>{document.documentElement.lang=lang},width===390?'it':'en');
   await page.waitForFunction(expected=>document.querySelector('#fc-dev-stats .fc-dev-stats-card:nth-child(3) strong')?.textContent===expected,width===390?'2,00':'2.00');
   timing.sample('overview-layout-and-locale',timing.now()-phaseStart);
   phaseStart=timing.now();
   await page.locator('#fc-dev-stats [data-stats-view="teams"]').click();
   const teamsFilled=await cardSizes('#fc-dev-stats .fc-dev-stats-team-card');
   await page.locator('#fc-dev-stats [data-stats-view="players"]').click();
   const cards=page.locator('#fc-dev-stats .fc-dev-stats-leader-card');
   const goals=cards.filter({has:page.locator('[data-app-i18n="statsDevGoals"]')});
   assert.equal(await cards.count(),8);
   assert.deepEqual(await cards.locator('h4').evaluateAll(nodes=>nodes.map(n=>n.dataset.appI18n)),['statsDevAverageRating','statsDevMvpAwards','statsDevGoals','statsDevAssists','statsDevGoalsAssists90','statsDevCleanSheets','statsDevStartsSubstitutes','statsDevMinutes']);
   assert.equal(await goals.locator('li strong').first().textContent(),'2');
   assert.equal(await goals.locator('li strong').nth(1).textContent(),'1');
   assert.equal(await cards.filter({has:page.locator('[data-app-i18n="statsDevAssists"]')}).locator('.fc-dev-stats-empty').textContent(),width===390?'Nessun giocatore':'No players');
   assert.equal(await goals.locator('li .fc-dev-stats-team-name[href="/players/2"]').count(),1);
   assert.equal(await goals.locator('a.fc-dev-stats-club-link[href="/clubs/it/1/overview"]').first().textContent(),'QA Club 1');
   const before=await goals.boundingBox();
   const filledSizes=await cards.evaluateAll(nodes=>nodes.map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));
   assert.ok(filledSizes.every(size=>size.height===filledSizes[0].height),'all nine player cards reserve equal height');

   // Off-screen first-paint oracle: all pending player cards/rows must occupy
   // the same slots as the hydrated presentation at this viewport.
   const loadingGeometry=await page.evaluate(()=>{
    const live=document.getElementById('fc-dev-stats');
    const shell=document.createElement('div');
    shell.className='app-competition-view-skeleton';
    shell.style.cssText='display:block;position:absolute;visibility:hidden;pointer-events:none;left:0;top:0;width:'+live.getBoundingClientRect().width+'px';
    shell.innerHTML=window.fcCompetitionStats.renderSkeleton('players');
    live.parentElement.append(shell);
    try{
     const pending=[...shell.querySelectorAll('.fc-dev-stats-leader-card')];
     const actual=[...live.querySelectorAll('.fc-dev-stats-leader-card')];
     const rows=[...shell.querySelectorAll('.fc-dev-stats-top li')];
     const bounds=node=>({width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height});
     const sample=rows[0];
     const portrait=sample.querySelector('.app-view-skeleton-crest-slot');
     const bars=[...sample.querySelectorAll('.fc-dev-stats-player-label .app-skeleton-bar')];
     return {cards:pending.map(bounds),liveCards:actual.map(bounds),
      rows:rows.every(row=>Math.abs(bounds(row).height-bounds(sample).height)<.1),
      rowHeight:bounds(sample).height,portrait:bounds(portrait),
      nameWidth:bounds(bars[0]).width,clubWidth:bounds(bars[1]).width,
      clubWidths:rows.map(row=>bounds(row.querySelector('.fc-dev-stats-club-link>.app-skeleton-bar')).width),
      teamClubWidths:(()=>{
       const teamShell=document.createElement('div');
       teamShell.className='app-competition-view-skeleton';
       teamShell.style.cssText=shell.style.cssText;
       teamShell.innerHTML=window.fcCompetitionStats.renderSkeleton('teams');
       live.parentElement.append(teamShell);
       try{return [...teamShell.querySelectorAll('.fc-dev-stats-team-card .fc-dev-stats-team-name>.app-skeleton-bar')].map(node=>bounds(node).width)}
       finally{teamShell.remove()}
      })(),
      valueWidths:pending.map(card=>bounds(card.querySelector('li>strong>.app-skeleton-bar')).width),
      noTooltip:!live.querySelector('.fc-dev-stats-player-label [title]')};
    }finally{shell.remove()}
   });
   assert.deepEqual(loadingGeometry.cards,filledSizes,'latent player card geometry matches hydrated dimensions');
   assert.equal(loadingGeometry.rows,true,'all 40 pending player rows have the same height');
   assert.equal(loadingGeometry.rowHeight,width===390?52:60);
   assert.equal(loadingGeometry.portrait.width,width===390?40:48);
   assert.equal(loadingGeometry.portrait.height,loadingGeometry.portrait.width);
   assert.ok(loadingGeometry.nameWidth>loadingGeometry.clubWidth*0.7&&loadingGeometry.clubWidth>0,'name and club bars are text-sized');
   assert.equal(loadingGeometry.clubWidths.length,40);
   const clubPattern=loadingGeometry.clubWidths.slice(0,5);
   assert.equal(new Set(clubPattern.map(Math.round)).size,5,'club placeholders have realistic, distinct lengths within a card');
   for(let card=0;card<8;card++)for(let rank=0;rank<5;rank++)
    assert.ok(Math.abs(loadingGeometry.clubWidths[card*5+rank]-clubPattern[rank])<.1,'club widths repeat deterministically at the same rank in every player card');
   assert.equal(loadingGeometry.teamClubWidths.length,35,'seven Teams cards reserve five club names each');
   const teamClubPattern=loadingGeometry.teamClubWidths.slice(0,5);
   assert.equal(new Set(teamClubPattern.map(Math.round)).size,5,'Teams club bars vary by rank too');
   for(let card=0;card<7;card++)for(let rank=0;rank<5;rank++)
    assert.ok(Math.abs(loadingGeometry.teamClubWidths[card*5+rank]-teamClubPattern[rank])<.1,'Teams skeleton repeats its club-width pattern at each rank');
   assert.ok(loadingGeometry.valueWidths[0]>loadingGeometry.valueWidths[2]*1.5,'Rating includes coverage, unlike Goals');
   assert.ok(loadingGeometry.valueWidths[5]>loadingGeometry.valueWidths[2]*1.3,'Clean sheets include appearances');
   assert.equal(loadingGeometry.noTooltip,true,'no native hover tooltip on player names or clubs');
   timing.sample('team-player-skeleton-and-leaders',timing.now()-phaseStart);
   phaseStart=timing.now();
   const expand=goals.locator('.fc-dev-stats-expand');await expand.click();
   const dialog=page.locator('dialog[open]');
   assert.equal(await dialog.locator('li').count(),8);
   assert.equal(await dialog.locator('.fc-dev-stats-team-name[href="/players/1"]').textContent(),'#1');
   assert.equal(await dialog.locator('a.fc-dev-stats-club-link[href="/clubs/it/1/overview"]').count(),8,'Show all links each player to their recorded club');
   await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
   timing.sample('expand-dialog-and-keyboard-close',timing.now()-phaseStart);
   phaseStart=timing.now();
   for(const mode of ['mixed','fallback','no-games','archive']){
    await page.evaluate(mode=>window.__stats643Supply(mode),mode);
    assert.equal(await cards.count(),8);
    if(mode==='mixed'){
     await goals.locator('.fc-dev-stats-expand').click();
     assert.equal(await page.locator('dialog[open] li').count(),8);
     await page.keyboard.press('Escape');
    }else if(mode==='fallback'||mode==='no-games'){
     assert.equal(await cards.locator('li').count(),0);
     assert.equal(await goals.locator('.fc-dev-stats-empty').textContent(),width===390?'Nessun giocatore':'No players');
     const emptySizes=await cards.evaluateAll(nodes=>nodes.map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));
     assert.deepEqual(emptySizes,filledSizes,'every card must keep exactly the same dimensions without players');
     assert.equal((await goals.boundingBox()).height,before.height,'empty leaderboard keeps its populated height');
     if(mode==='no-games'){
      const nav=page.locator('#fc-dev-stats [data-stats-view]');
      assert.equal(await nav.evaluateAll(nodes=>nodes.every(n=>n.disabled&&n.getAttribute('aria-pressed')==='false')),true);
      await nav.nth(0).evaluate(n=>n.click());
      assert.equal(await cards.count(),8,'empty navigation must not change the stored Players view');
      for(const [view,selector,filled] of [['overview','#fc-dev-stats .fc-dev-stats-card',overviewFilled],['teams','#fc-dev-stats .fc-dev-stats-team-card',teamsFilled]]){
       await page.evaluate(()=>window.__stats643Supply('real'));
       await page.locator('#fc-dev-stats [data-stats-view="'+view+'"]').click();
       await page.evaluate(()=>window.__stats643Supply('no-games'));
       assert.equal(await nav.evaluateAll(nodes=>nodes.every(n=>n.disabled)),true);
       assert.deepEqual(await cardSizes(selector),filled,view+' box dimensions must match with and without data');
      }
      await page.evaluate(()=>window.__stats643Supply('real'));
      await nav.nth(2).click();
      await page.evaluate(()=>window.__stats643Supply('no-games'));
     }
    }
    else {
     assert.equal(await cards.locator('.fc-dev-stats-team-name[href="/players/58"]').count(),5);
     const portrait=goals.locator('.fc-dev-stats-player-portrait');
     await portrait.locator('img').waitFor({state:'visible'});
     const crop=await portrait.evaluate(el=>({radius:getComputedStyle(el).borderRadius,overflow:getComputedStyle(el).overflow,width:el.clientWidth,height:el.clientHeight,imageWidth:el.querySelector('img').getBoundingClientRect().width,state:el.dataset.portraitState}));
     assert.equal(await portrait.evaluate(el=>el.tagName),'SPAN');
     assert.equal(await goals.locator('li a').count(),2,'player name and club name have independent links');
     assert.equal(await goals.locator('li a.fc-dev-stats-club-link[href="/clubs/it/1/overview"]').count(),1);
     assert.equal(crop.radius,'50%');assert.equal(crop.overflow,'hidden');assert.equal(crop.width,crop.height);assert.equal(crop.state,'ready');assert.ok(Math.abs(crop.imageWidth-crop.width*2.65)<1,'The shared round crop is 265% of the avatar');
     mkdirSync('int24-browser-artifacts',{recursive:true});
     await page.screenshot({path:`int24-browser-artifacts/stats-643-face-${engine}-${id}-${width}.png`,fullPage:true});
    }
   }
   timing.sample('fixture-modes-and-portrait-screenshot',timing.now()-phaseStart);
   phaseStart=timing.now();
   await page.evaluate(()=>window.__stats643Supply('real'));
   const after=await goals.boundingBox();
   assert.deepEqual({width:after.width,height:after.height},{width:before.width,height:before.height},'stable repeated hydration dimensions independent of scroll position');
   const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
   assert.ok(dimensions.scroll<=dimensions.width+2,JSON.stringify(dimensions));
   assert.deepEqual(playerRequests,[],'identity enrichment needs no per-player API');
   assert.deepEqual(errors,[]);
   mkdirSync('int24-browser-artifacts',{recursive:true});
   await page.screenshot({path:`int24-browser-artifacts/stats-643-${engine}-${id}-${width}.png`,fullPage:true});
   // A season change must clear the previous player identities immediately.
   await page.evaluate(()=>{window.fcCompetitionContextApi.setDebugSeason(2);window.fcCompetitionContextApi.selectSeason(2)});
   assert.equal(await cards.locator('a[href^="/players/"]').count(),0);
   timing.sample('restore-screenshot-and-season-invalidation',timing.now()-phaseStart);
   checks++;
  }finally{
   const closeStart=timing.now();
   try{await context.close()}finally{
    timing.sample('context-close',timing.now()-closeStart);
    timing.sample('scenario-total',timing.now()-scenarioStart);
   }
  }
 }
 return checks;
 }finally{timing.mark('suite-complete');timing.report();}
}
