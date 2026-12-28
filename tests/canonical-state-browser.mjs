// Shared SH-03 acceptance, invoked by both existing Chromium and WebKit FULL runners.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import calendarModel from '../assets/world-calendar-model.js';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';
import {createBrowserTiming} from '../tools/ci-browser-timing.mjs';
import {createSh03NetworkEvidence} from './sh03-network-evidence.mjs';
const world={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:4,seasonNumber:2,day:20,phase:'active'};
const manifest=JSON.parse(readFileSync(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
export function published(competitionId,selectedSeason,currentWorld){
 const def=manifest.competitions.find(c=>c.id===competitionId),ids=manifest.divisions.find(d=>d.id===competitionId).clubs.map(c=>c.countryId+'-'+c.clubId),ring=[...ids],fixtures=[];
 const days=calendarModel.createSeason(selectedSeason).days;
 for(let round=1;round<=15;round++){
  for(let i=0;i<8;i++)for(const [r,h,a] of [[round,ring[i],ring[15-i]],[round+15,ring[15-i],ring[i]]]){
   const marker='N'+String(r).padStart(2,'0'),day=days.find(d=>d.events.some(e=>e.marker===marker)).day;
   fixtures.push({id:`season:${selectedSeason}:${competitionId}:${marker}:${h}:${a}`,competitionId,day,round:r,marker,homeClubId:h,awayClubId:a,phaseId:'league',tieId:null,leg:null,neutral:false,
    result:day<=currentWorld.day?{homeGoals:0,awayGoals:0,resolution:'regulation',extraTime:null,penalties:null,winnerClubId:null}:null});
  }ring.splice(1,0,ring.pop());
 }
 const played=fixtures.filter(f=>f.result).length,clubPlayed=played/8;
 const row=id=>({clubId:id,played:clubPlayed,won:0,drawn:clubPlayed,lost:0,goalsFor:0,goalsAgainst:0,goalDifference:0});
 return {schemaVersion:1,providerId:'authoritative-world',competitionId,selectedSeason,world:currentWorld,status:'partial',reason:null,provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',sourceRef:`world:${currentWorld.generation}:season:${selectedSeason}:`+'a'.repeat(64)},data:{season:selectedSeason,seasonState:{day:currentWorld.day,phase:'active'},rulesVersion:def.rules.version,participants:ids,fixtures,
  standings:{complete:false,rows:ids.map((id,i)=>({...row(id),rank:i+1,points:clubPlayed}))},statistics:{matchesPlayed:played,totalGoals:0,goalsPerMatch:0,teams:ids.map(id=>({...row(id),cleanSheets:clubPlayed})),players:[],playerStatus:'available'},
  calendar:days.map(d=>({day:d.day,fixtureIds:fixtures.filter(f=>f.day===d.day).map(f=>f.id),played:fixtures.filter(f=>f.day===d.day&&f.result).length})),history:null}};
}
export function calendarPublished(season,day,currentWorld){
 const catalog=manifest.divisions.flatMap(d=>d.clubs),competitions=manifest.competitions.map(c=>({id:c.id,rulesVersion:c.rules.version,clubIds:c.category==='domestic'?manifest.divisions.find(d=>d.id===c.id).clubs.map(c=>c.countryId+'-'+c.clubId):catalog.filter(club=>c.id==='int-1'?club.clubId<=3:club.clubId>=4&&club.clubId<=6).map(c=>c.countryId+'-'+c.clubId)}));
 const fixtures=manifest.divisions.flatMap(d=>published(d.id,season,currentWorld).data.fixtures.filter(f=>f.day===day));
 return {schemaVersion:1,providerId:'authoritative-world',scope:'calendar',selectedSeason:season,day,world:currentWorld,status:'partial',reason:null,provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',sourceRef:`world:${currentWorld.generation}:season:${season}:`+'a'.repeat(64)},data:{season,day,seasonState:{day:currentWorld.day,phase:'active'},calendarHash:'a'.repeat(64),rulesHash:'b'.repeat(64),competitions,fixtures}};
}
const routes=['/dashboard','/competitions','/competitions/it-1/standings?season=1','/competitions/int-1/stats?season=1','/calendar?season=1&calendarView=week','/clubs','/clubs/it/1/overview','/settings'];
const unavailable={kind:'none',sourceRef:null,resultAuthority:null};
const json=(route,status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
async function server(devPreview){
 const router=createPreviewServer({devPreview,fixtureDatasetForTests:devPreview});
 const host=createServer((req,res)=>{req.headers.host='127.0.0.1:2000';router.emit('request',req,res)});
 host.listen(0,'127.0.0.1');await once(host,'listening');return host;
}
// WebKit reports a read that starts while its page is being replaced as a page
// error (#1235). Follow the real requests, so a visit ends only once they are
// finished; Playwright's own networkidle never fires on some idle Debug pages.
export function trackReads(page){
 const open=new Set();let last=Date.now();
 page.on('request',request=>{open.add(request);last=Date.now()});
 for(const event of ['requestfinished','requestfailed'])page.on(event,request=>{open.delete(request);last=Date.now()});
 return async(label,{quiet=500,timeout=15000}={})=>{
  await page.waitForLoadState('load');
  const deadline=Date.now()+timeout;last=Date.now();
  while(open.size||Date.now()-last<quiet){
   if(Date.now()>deadline)throw Error('Reads did not settle on '+label+': '+[...open].map(request=>new URL(request.url()).pathname).join(', '));
   await new Promise(resolve=>setTimeout(resolve,50));
  }
 };
}

export async function verifyCanonicalStateBrowser(browser,engine){
 const timing=createBrowserTiming('sh03-canonical-state',engine);
 const publicHost=await server(false),debugHost=await server(true);
 const origin='http://127.0.0.1:'+publicHost.address().port,debugOrigin='http://127.0.0.1:'+debugHost.address().port;
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
 // Retain the strict pageerror assertion; record a bounded, private-safe
 // transport timeline only when an intermittent SH-03 failure needs diagnosis.
 const evidence=createSh03NetworkEvidence({publicOrigin:origin,debugOrigin});
 const errors=[];page.on('pageerror',error=>{errors.push(error.message);evidence.pageError(error.message)});
 page.on('request',request=>evidence.request('started',request));
 page.on('response',response=>evidence.request('response',response.request(),{status:response.status()}));
 page.on('requestfinished',request=>evidence.request('finished',request));
 page.on('requestfailed',request=>evidence.request('failed',request,{failure:request.failure()}));
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())evidence.navigation(frame.url())});
 let offline=false,admin=false,worldCalls=0,holdSeasonOne=null,heldStarted=null,holdNumber='1',populated=false,apiWorld=world;
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;
  evidence.request('intercepted',route.request());
  // This synthetic public world has no coefficient snapshot. Use the actual
  // same-origin public read contract, not the protected fallback 401.
  // Never grant CORS or match any other club, scope, method or origin.
  if(url.origin===origin&&path==='/api/competitions/coefficients'&&
   url.search==='?mode=live&scope=clubs&club=IT-1'&&route.request().method()==='GET'&&
   new URL(route.request().frame().url()).origin===origin){
   const status=offline?503:200;
   evidence.request('synthetic-coefficients',route.request(),{status});
   return json(route,status,offline?{error:{code:'coefficient_evidence_invalid'}}:{data:null});
  }
  if(path==='/api/world'){worldCalls++;return json(route,offline?503:200,offline?{}:{world:apiWorld})}
  if(path==='/api/admin/session'&&admin)return json(route,200,{actor:{id:'read-only-admin',email:'operator@example.invalid'},csrfToken:'a'.repeat(64)});
  if(path==='/api/account/permissions'&&admin)return json(route,200,{permissions:['admin.access','admin.world.read']});
  if(path==='/api/admin/world'&&admin)return json(route,200,{world:apiWorld});
  if(path==='/api/admin/seasons/events'&&admin)return json(route,503,{error:{code:'events-unavailable'}});
  const match=path.match(/^\/api\/competitions\/([^/]+)\/seasons\/(\d+)$/);
  if(match){
   const payload=populated&&match[1]==='IT-1'&&match[2]==='2'?published('IT-1',2,apiWorld):{schemaVersion:1,providerId:'authoritative-world',competitionId:match[1],selectedSeason:Number(match[2]),world:apiWorld,status:'empty',reason:'calendar-unpublished',data:null,provenance:unavailable};
   if(holdSeasonOne&&match[2]===holdNumber){evidence.request('held',route.request());heldStarted();await holdSeasonOne;evidence.request('released',route.request());}
   // Cancellation of the held request is expected when the user changes season.
   try{const value=await json(route,200,payload);evidence.request('fulfilled',route.request(),{status:200});return value}catch(error){evidence.request('fulfill-failed',route.request(),{failure:error.message});if(!/closed|handled|cancel|invalid|intercept/i.test(error.message))throw error;return;}
  }
  // The SH-03 synthetic world has no published numeric match index.
  // Match the Worker's public missing-publication response, not protected-API 401.
  // Keep genuine JS/page errors fatal (including in WebKit).
  if(/^\/api\/matches\/seasons\/[1-9][0-9]*\/competitions\/(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/.test(path)){
   evidence.request('synthetic-404',route.request(),{status:404});
   return json(route,404,{error:{code:'not_found'}});
  }
  const day=path.match(/^\/api\/calendar\/seasons\/(\d+)\/days\/(\d+)$/);
  if(day&&populated&&day[1]==='2'&&day[2]==='13')return json(route,200,calendarPublished(2,13,apiWorld));
  if(day)return json(route,200,{schemaVersion:1,providerId:'authoritative-world',scope:'calendar',selectedSeason:Number(day[1]),day:Number(day[2]),world:apiWorld,status:'empty',reason:'calendar-unpublished',data:null,provenance:unavailable});
  return json(route,401,{error:{code:'unauthorized'}});
 });
 await context.addInitScript(({debugPort})=>{
  let prefs={lang:'en',theme:'dark'};try{prefs=JSON.parse(window.name)||prefs}catch{}
  localStorage.setItem('football-conductor:language',prefs.lang);localStorage.setItem('football-conductor:theme',prefs.theme);
  if(sessionStorage.getItem('football-conductor:standings-dev-season')===null)sessionStorage.setItem('football-conductor:standings-dev-season',location.port===debugPort?'0':'4');
  if(sessionStorage.getItem('football-conductor:calendar-dev-world-day')===null)sessionStorage.setItem('football-conductor:calendar-dev-world-day','1');
 },{debugPort:String(debugHost.address().port)});
 let checks=0;
 const assertClubCoefficientSettled=async failed=>{
  await page.waitForFunction(()=>{
   const slot=document.querySelector('[data-club-coefficient]'),status=slot?.querySelector('[data-coefficient-status]'),table=slot?.querySelector('[data-club-coefficient-table]');
   return table?.hidden===true&&status&&!status.hidden&&!!status.textContent.trim();
  });
  const result=await page.evaluate(async failed=>{
   const copy=(await import('/assets/sporting-coefficients.mjs')).coefficientCopy();
   const slot=document.querySelector('[data-club-coefficient]');
   return {actual:slot.querySelector('[data-coefficient-status]').textContent,expected:failed?copy.error:copy.empty,hidden:slot.querySelector('[data-club-coefficient-table]').hidden};
  },failed);
  assert.equal(result.actual,result.expected,'settled public coefficient response');
  assert.equal(result.hidden,true,'no unconfirmed coefficient ranking');
  await page.waitForLoadState('networkidle');
 };
 const bounded=async(promise,label,ms=15000)=>{
  let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('SH-03 timeout: '+label)),ms)})]);}
  finally{clearTimeout(timer)}
 };
 try{
  evidence.setStage('fixtures-ready');timing.mark('fixtures-ready');
 for(const [i,path] of routes.entries()){
   const width=[320,390,768,1440][i%4],lang=['en','de','es','fr','it'][i%5],theme=i%2?'light':'dark';
   await page.setViewportSize({width,height:844});
   await page.evaluate(({lang,theme})=>window.name=JSON.stringify({lang,theme}),{lang,theme});
   for(const refresh of [false,true]){
    const navStart=timing.now();
    if(refresh){
     // The competition directory now loads theme-specific logo variants.
     // Finish the previous document's eager resource loading before the
     // ordinary reload scenario, rather than tearing down an in-flight
     // WebKit document. No navigation retries or relaxed assertions.
     if(path==='/competitions')await page.waitForLoadState('load');
     await page.reload({waitUntil:'domcontentloaded'});
    }else await page.goto(origin+path,{waitUntil:'domcontentloaded'});
    timing.sample('public-document-domcontentloaded',timing.now()-navStart);
    const readyStart=timing.now();
    // Wait for the *actual public world and localized header*, not 500ms of
    // unrelated quiet network activity on every route/refresh pair.
    await page.waitForFunction(({lang,theme})=>
     window.fcWorldState?.get().world?.seasonNumber===2&&
     document.querySelector('.fc-shell-date-full')?.textContent?.includes('20/56')&&
     document.documentElement.lang===lang&&document.documentElement.dataset.theme===theme,
     {lang,theme});
    timing.sample('public-world-ready',timing.now()-readyStart);
    const state=await page.evaluate(()=>({source:window.fcWorldState.get().source,current:window.fcWorldState.get().current,lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,overflow:document.documentElement.scrollWidth>innerWidth+2,calendar:document.getElementById('app-nav-calendar')?.getAttribute('href'),progress:document.querySelector('.fc-shell-date-full')?.textContent}));
    assert.equal(state.source,'authoritative',path);assert.deepEqual(state.current,{season:2,day:20});assert.ok(state.progress.includes('2')&&state.progress.includes('20/56'),path+' shared header progress');
    assert.equal(state.lang,lang);assert.equal(state.theme,theme);assert.equal(state.overflow,false,path+' overflow');
    assert.equal(new URL(state.calendar,origin).searchParams.has('season'),false,path+' global sidebar must follow the implicit current season');
    if(path.includes('?season=1'))assert.equal(new URL(page.url()).searchParams.get('season'),'1',path+' historical URL');
    // The public-route matrix verifies bootstrap/locale, not navigation
    // with pending match-index reads. The historical standings page starts
    // a separate synthetic 404 lookup after world/header hydration.
    // Settle it before reload/navigation, rather than triggering a
    // WebKit-native access-control diagnostic on document teardown.
    // The deliberate stale-season response race below is unchanged.
    if(path==='/competitions/it-1/standings?season=1')
     await page.waitForLoadState('networkidle');
    if(path==='/clubs/it/1/overview')await assertClubCoefficientSettled(false);
    checks++;
   }
  }
  evidence.setStage('public-route-matrix-complete');timing.mark('public-route-matrix-complete');
  // Read-only Admin uses the same world contract without granting any write capability.
  admin=true;
   // Simulate the real login handler clearing stale tab permissions after sign-in.
   await page.evaluate(()=>sessionStorage.removeItem('fc:admin:permissions:v1'));
   await page.goto(origin+'/admin/calendar',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.querySelector('[data-admin-world]')?.textContent.includes('20'));
  assert.equal(await page.locator('[data-admin-prepare]').isEnabled(),false);checks++;
  apiWorld={...world,generation:'12345678-1234-4123-8123-123456789abc',revision:0,seasonNumber:0,day:0,phase:'unstarted'};
  await page.evaluate(()=>window.dispatchEvent(new Event('fc:world-invalidated')));
  await page.waitForFunction(()=>window.fcWorldState?.get().world?.seasonNumber===0);
  await page.evaluate(()=>new Promise(resolve=>{document.documentElement.lang='it';requestAnimationFrame(resolve)}));
  assert.equal(await page.evaluate(()=>window.fcWorldState.get().world.seasonNumber),0,'cached Admin render cannot undo a public reset');checks++;
  evidence.setStage('admin-world-reset-complete');timing.mark('admin-world-reset-complete');
  admin=false;
  await page.evaluate(()=>window.name=JSON.stringify({lang:'en',theme:'dark'}));
  // S0-16 — exactly one explanation of the authoritative unstarted season.
  await page.goto(origin+'/dashboard',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.fcWorldState?.get().world?.seasonNumber===0&&document.querySelector('[data-dash-note="world"]')?.textContent==='Season 1 has not started.');
  assert.equal(await page.locator('[data-dash-value="phase"]').textContent(),'Not started');
  for(const name of ['recent','next']){
   assert.equal(await page.locator('[data-dash-note="'+name+'"]').textContent(),'');
   assert.equal(await page.locator('[data-dash-list="'+name+'"]').getAttribute('aria-busy'),'false');
  }
  // S0-17 — the three settled empty lists do not reserve match rows.
  for(const width of [390,1440]){
   await page.setViewportSize({width,height:844});
   await page.waitForFunction(()=>document.querySelector('.fc-dashboard-overview')?.dataset.dashInauguralEmpty==='true');
   for(const name of ['recent','next','events']){
    const list=page.locator('[data-dash-list="'+name+'"]');
    assert.equal(await list.evaluate(el=>el.getBoundingClientRect().height),0,'Season 0 '+name+' list has no empty height');
   }
   assert.equal(await page.locator('#dashboard-match-centre-heading').isVisible(),true);
   assert.equal(await page.locator('#dashboard-events-heading').isVisible(),true);
  }
  await page.evaluate(()=>document.documentElement.lang='it');
  await page.waitForFunction(()=>document.querySelector('[data-dash-note="world"]')?.textContent==='La stagione 1 non è ancora iniziata.');
  assert.equal(await page.locator('[data-dash-value="phase"]').textContent(),'Non iniziata');
  await page.evaluate(()=>document.documentElement.lang='en');
  await page.waitForFunction(()=>document.querySelector('[data-dash-note="world"]')?.textContent==='Season 1 has not started.');
  apiWorld=world;
  await page.evaluate(()=>window.dispatchEvent(new Event('fc:world-invalidated')));
  await page.waitForFunction(()=>window.fcWorldState?.get().world?.phase==='active'&&document.querySelector('[data-dash-value="phase"]')?.textContent==='In progress');
  assert.equal(await page.locator('[data-dash-note="world"]').textContent(),'');
  assert.equal(await page.locator('.fc-dashboard-overview').getAttribute('data-dash-inaugural-empty'),null);
  assert.equal(await page.locator('[data-dash-list="recent"]').evaluate(el=>getComputedStyle(el).minHeight),'240px');
  await page.waitForLoadState('networkidle');checks++;
  // Empty public competition refresh must preserve loaded header/crest DOM and open menus.
  await page.goto(origin+'/competitions/it-1/standings?season=1',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.fcCompetitionRoute?.get().season==='1'&&window.fcWorldState?.get().current?.season===2);
  await page.locator('#app-competition-season').click();
  await page.evaluate(()=>{window.sh03Header=document.querySelector('.app-competition-header');window.sh03Picker=document.querySelector('#app-competition-season');window.dispatchEvent(new Event('fc:world-invalidated'))});
  await page.waitForFunction(()=>document.getElementById('app-competition-season-unavailable')?.hidden===true&&
    !document.querySelector('#competition-panel-standings > .app-competition-status'));
  assert.equal(await page.locator('#app-competition-season-unavailable').textContent(),'','Retired notice must not return after translation');
  assert.equal(await page.locator('#app-competition-season').getAttribute('aria-expanded'),'true');
  assert.equal(await page.evaluate(()=>window.sh03Header===document.querySelector('.app-competition-header')&&window.sh03Picker===document.querySelector('#app-competition-season')),true);checks++;
  await page.keyboard.press('Escape');
  await page.evaluate(()=>window.fcCompetitionRoute.set({view:'fixtures',season:'2',matchday:3}));
  await page.waitForURL('**/fixtures?matchday=3');
  await page.goBack();await page.waitForFunction(()=>window.fcCompetitionRoute?.get().view==='standings'&&window.fcCompetitionRoute?.get().season==='1');
  // Back may issue a historical match-index request; finish it before
  // Forward replaces the page. Native WebKit errors remain fatal.
  await page.waitForLoadState('networkidle');
  await page.goForward();await page.waitForFunction(()=>window.fcCompetitionRoute?.get().view==='fixtures'&&window.fcCompetitionRoute?.get().season==='2');checks++;
  let release;holdSeasonOne=new Promise(resolve=>release=resolve);const started=new Promise(resolve=>heldStarted=resolve);
  await page.goto(origin+'/competitions/it-1/standings?season=1',{waitUntil:'domcontentloaded'});await bounded(started,'held Season 1 API request');
  await page.evaluate(()=>window.fcCompetitionRoute.set({season:'2'}));
  await page.waitForFunction(()=>window.fcCompetitionContext?.selectedSeason===2);
  release();holdSeasonOne=null;await page.waitForLoadState('networkidle');
  assert.equal(await page.evaluate(()=>window.fcCompetitionContext.selectedSeason),2);assert.equal(await page.evaluate(()=>window.fcCompetitionContext.seasonData),null);checks++;
  evidence.setStage('historical-season-race-complete');timing.mark('historical-season-race-complete');
  await page.goto(origin+'/calendar?season=1&calendarView=week',{waitUntil:'networkidle'});
  await page.locator('#calendar-season-picker').click();
  const menuWorldCalls=worldCalls;
  await page.evaluate(()=>{
   window.sh03Option=document.querySelector('#calendar-season-menu [role=option]');
   window.dispatchEvent(new Event('focus'));
  });
  await page.waitForLoadState('networkidle');
  assert.equal(worldCalls,menuWorldCalls,'Focusing the Calendar does not reread the world');
  await bounded(page.evaluate(()=>new Promise(resolve=>{
   window.addEventListener('fc:public-calendar-change',resolve,{once:true});
   window.dispatchEvent(new Event('fc:world-invalidated'));
  })),'calendar menu refresh');
  assert.equal(await page.evaluate(()=>window.sh03Option===document.querySelector('#calendar-season-menu [role=option]')),true);
  assert.equal(await page.locator('#calendar-season-picker').getAttribute('aria-expanded'),'true');checks++;
  offline=true;
  await page.goto(origin+'/clubs/it/1/overview',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.fcWorldState?.get().current===null&&document.documentElement.dataset.clubReady==='true');
  assert.ok((await page.locator('.club-header h1').textContent()).length>0);assert.equal(await page.locator('.club-tabs a').count(),5);
  await assertClubCoefficientSettled(true);checks++;
  offline=false;
  // A fresh protected session must use the public world until Debug is explicitly enabled.
  await page.goto(debugOrigin+'/competitions/it-1/standings',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.fcWorldState?.get().source==='authoritative'&&window.fcWorldState.get().current?.season===2);
  assert.equal(await page.locator('[data-dev-control="debug-enabled"]').isChecked(),false);checks++;
  await page.locator('.fc-dev-widget-button').click();
  await page.locator('[data-dev-control="debug-enabled"]').check();
  await page.waitForFunction(()=>window.fcWorldState?.get().source==='dev'&&window.fcWorldState.get().current?.season===0);
  // Protected source ignores API data and retains its own empty Season 0 after reset/reload.
  const callsBefore=worldCalls,readsSettled=trackReads(page);
  for(const path of routes){
   await page.goto(debugOrigin+path,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.fcWorldState?.get().source==='dev'&&
    window.fcWorldState.get().current?.season===0&&window.fcWorldState.get().current?.day===0);
   assert.deepEqual(await page.evaluate(()=>window.fcWorldState.get().current),{season:0,day:0},'protected '+path);checks++;
   await readsSettled(path);
  }
  assert.equal(worldCalls,callsBefore,'Debug pages must not read public world');
  evidence.setStage('debug-route-matrix-complete');timing.mark('debug-route-matrix-complete');
  await page.goto(debugOrigin+'/competitions/it-1/standings',{waitUntil:'networkidle'});
  await page.locator('.fc-dev-widget-button').click();
  await page.locator('[data-dev-control="season-number"]').fill('2');await page.locator('[data-dev-control="season-number"]').dispatchEvent('change');
  await page.waitForFunction(()=>window.fcWorldState?.get().current?.season===2);
  await page.locator('[data-dev-control="reset-global"]').click();
  await page.waitForFunction(()=>window.fcWorldState?.get().current?.season===0);
  await page.reload({waitUntil:'networkidle'});await page.waitForFunction(()=>Boolean(window.fcWorldState?.get().current));
  assert.equal(await page.evaluate(()=>window.fcWorldState.get().current.season),0);checks++;
  await page.locator('.fc-dev-widget-button').click();
  await page.locator('[data-dev-control="season-number"]').fill('2');await page.locator('[data-dev-control="season-number"]').dispatchEvent('change');
  await page.waitForFunction(()=>window.fcWorldState?.get().current?.season===2);
  populated=true;
  const switcher=page.locator('[data-dev-control="debug-enabled"]');
  await switcher.uncheck();await page.waitForFunction(()=>window.fcWorldState?.get().source==='authoritative'&&window.fcWorldState.get().current?.season===2);
  await page.evaluate(()=>window.fcCompetitionRoute.set({season:'2'}));
  await page.waitForFunction(()=>window.fcCompetitionContext?.seasonData?.provenance?.kind==='authoritative');
  // Debug OFF must render the real partial-season table, including recent form.
  await page.waitForFunction(()=>document.querySelector('#app-standings-body tr')?.children[9]?.textContent?.trim()!=='—'&&
    document.querySelector('#app-standings-compact-list .app-world-mobile-position')?.textContent?.trim()!=='—');
  assert.equal(await page.locator('#app-standings-body tr').count(),16);
  assert.equal(await page.locator('#app-standings-compact-list li').count(),16);
  assert.ok(await page.locator('#app-standings-body tr .app-world-form-strip').count()>0,'published recent form');
  const viewportBefore=page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  // A populated compact DOM may exist before the responsive shell is shown.
  // Measure only after the actual loaded mobile row is visible, not a hidden
  // 0px element; retain the exact 84px and 1px layout assertions below.
  await page.waitForFunction(()=>{
    const compact=document.getElementById('app-standings-compact');
    const row=document.querySelector('#app-standings-compact-list .app-world-mobile-summary');
    return !!row&&!compact?.hidden&&row.getClientRects().length>0&&
      getComputedStyle(row).display!=='none';
  },null,{timeout:10000});
  const heights=await page.evaluate(()=>{
    const loaded=document.querySelector('#app-standings-compact-list .app-world-mobile-summary');
    const pending=document.querySelector('.app-standings-skeleton .app-world-mobile-summary');
    const skeleton=pending.closest('.app-standings-skeleton');
    skeleton.style.display='block';
    const result=[loaded.getBoundingClientRect().height,pending.getBoundingClientRect().height];
    skeleton.style.removeProperty('display');return result;
  });
  assert.deepEqual(heights,[84,84],'mobile pending/loaded geometry must match');
  const alignment=await page.evaluate(()=>{
    const loaded=document.querySelector('#app-standings-compact-list .app-world-mobile-summary');
    const pending=document.querySelector('.app-standings-skeleton .app-world-mobile-summary');
    const shell=pending.closest('.app-standings-skeleton');
    shell.style.display='block';
    const measure=(root,selector)=>{
      // Skeleton keeps the known ID identity node in the DOM for resource
      // preloading, but it is hidden to prevent a false league ranking.
      // Compare only the actual displayed placeholder to the loaded row.
      const target=[...root.querySelectorAll(selector)].find(el=>
        el.getClientRects().length>0&&getComputedStyle(el).display!=='none');
      if(!target)throw Error('Missing visible standings item: '+selector);
      const box=target.getBoundingClientRect(),row=root.getBoundingClientRect();
      return {x:Math.round((box.left-row.left)*10)/10,y:Math.round((box.top-row.top)*10)/10};
    };
    const selectors=['.app-world-mobile-position','.app-world-mobile-name','.app-world-mobile-points','.app-world-mobile-form'];
    const delta=selectors.map(selector=>{
      const a=measure(loaded,selector),b=measure(pending,selector);
      return {selector,dx:Math.abs(a.x-b.x),dy:Math.abs(a.y-b.y)};
    });
    shell.style.removeProperty('display');return delta;
  });
  assert.ok(alignment.every(({dx,dy})=>dx<=1&&dy<=1),
    'mobile pending/loaded positions must match: '+JSON.stringify(alignment));
  const worldBeforeFocus=worldCalls;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  assert.equal(worldCalls,worldBeforeFocus,'focus must not poll /api/world');
  // The DEV debug controls were opened earlier for the source transition.
  // The backdrop hides immediately; the panel finishes a 180ms close animation.
  // Wait for BOTH to close so the next widget click opens, rather than re-closes,
  // the panel (especially important for WebKit's fast click scheduling).
  await page.locator('.fc-dev-widget-close').click();
  await page.waitForFunction(()=>document.querySelector('.fc-dev-widget-backdrop')?.hidden===true&&
    document.querySelector('.fc-dev-widget-panel')?.hidden===true);
  // The previous closing timeout can still be pending after animationend.
  // A rapid reopen must remain open after that original deadline expires.
  await page.locator('.fc-dev-widget-button').click();
  await page.waitForFunction(()=>document.querySelector('.fc-dev-widget-panel')?.hidden===false);
  await page.waitForTimeout(220);
  assert.equal(await page.locator('.fc-dev-widget-panel').isVisible(),true,
    'rapidly reopened Debug Settings must survive a previous close timeout');
  await page.locator('.fc-dev-widget-close').click();
  await page.waitForFunction(()=>document.querySelector('.fc-dev-widget-backdrop')?.hidden===true&&
    document.querySelector('.fc-dev-widget-panel')?.hidden===true);
  const worldBeforeTabs=worldCalls;
  await page.locator('#competition-tab-fixtures').click();
  await page.locator('#competition-tab-stats').click();
  await page.locator('#competition-tab-standings').click();
  assert.equal(worldCalls,worldBeforeTabs,'in-page tab switch must not poll /api/world');
  await page.setViewportSize(viewportBefore);
  await page.evaluate(()=>{window.sh03Row=document.querySelector('#app-standings-body tr');window.sh03DocumentToken={};window.dispatchEvent(new Event('fc:world-invalidated'))});
  await page.waitForFunction(()=>document.querySelector('.app-competition-status')?.hidden===true);
  assert.equal(await page.evaluate(()=>window.sh03Row===document.querySelector('#app-standings-body tr')),true,'populated refresh retains rows');
  evidence.setStage('debug-published-geometry-complete');timing.mark('debug-published-geometry-complete');
  holdNumber='2';let releaseOld;holdSeasonOne=new Promise(resolve=>releaseOld=resolve);const oldStarted=new Promise(resolve=>heldStarted=resolve);
  // A same-revision world invalidation no longer refetches the season.
  // Advance world revision deliberately to exercise a genuinely stale in-flight read.
  apiWorld={...world,revision:5,day:21};
  await page.evaluate(()=>window.dispatchEvent(new Event('fc:world-invalidated')));
  await bounded(oldStarted,'season read after world revision advances');
  // Tab/state refreshes may already leave the Debug panel open. The launcher
  // toggles visibility, so blindly clicking it would close an open panel and
  // make the next switch check wait for a hidden control indefinitely.
  const debugPanel=page.locator('.fc-dev-widget-panel');
  if(await debugPanel.getAttribute('hidden')!==null)
   await page.locator('.fc-dev-widget-button').click();
  await debugPanel.waitFor({state:'visible'});
  await switcher.waitFor({state:'visible'});
  await switcher.check();await page.waitForFunction(()=>window.fcWorldState?.get().source==='dev'&&window.fcWorldState.get().current?.season===2);
  assert.notEqual(await page.evaluate(()=>window.fcCompetitionContext?.seasonData?.provenance?.kind),'authoritative','ON clears API sporting data');
  apiWorld={...world,revision:6,day:22};
  await switcher.uncheck();await page.waitForFunction(()=>window.fcWorldState?.get().current?.day===22);
  assert.equal(new URL(page.url()).searchParams.has('season'),false,'OFF leaves current season implicit');
  releaseOld();holdSeasonOne=null;await page.waitForFunction(()=>window.fcCompetitionContext?.seasonData?.world?.revision===6);
  assert.equal(await page.evaluate(()=>!!window.sh03DocumentToken),true,'switches preserve the document');checks++;
  evidence.setStage('stale-world-invalidation-complete');timing.mark('stale-world-invalidation-complete');
  await page.goto(debugOrigin+'/calendar?season=2&calendarView=week',{waitUntil:'networkidle'});
  await page.evaluate(()=>window.fcWorldCalendar.setWeek(2));
  await page.locator('[data-calendar-day="13"]').click();
  const calendarWorldCalls=worldCalls;
  await page.waitForLoadState('networkidle');
  assert.equal(worldCalls,calendarWorldCalls,'Opening a calendar day does not reread the world');
  assert.equal(await page.locator('#calendar-event-dialog .calendar-event-description').textContent(),'Domestic round 1');
  assert.equal(await page.locator('#calendar-event-dialog [data-authoritative-calendar]').count(),0);
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(entry=>new URL(entry.name).pathname.startsWith('/api/calendar/'))),false);checks++;
  await page.screenshot({path:'int24-browser-artifacts/sh03-'+engine+'-calendar-dialog.png',fullPage:true});
  // Cold navigation: one shared global read plus one post-season revision
  // check. The second GET protects against cross-session world resets.
  const coldWorldCalls=worldCalls;
  await page.goto(origin+'/competitions/it-1/standings?season=2',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.fcCompetitionContext?.seasonData?.provenance?.kind==='authoritative');
  assert.equal(worldCalls-coldWorldCalls,2,'two world checks: canonical bootstrap and post-season reset fence');
  const beforeTab=worldCalls;
  await page.locator('#competition-tab-fixtures').click();
  await page.locator('#competition-tab-standings').click();
  assert.equal(worldCalls,beforeTab,'in-page competition tabs must not reload /api/world');
  checks++;
  // #915 S0-01 — public Rewards panels use canonical kickoff, independently
  // of the route's S1 selection. The fixture API remains read-only.
  evidence.setStage('season-zero-rewards');timing.mark('season-zero-rewards');
  const rewardGeneration='12345678-1234-4123-8123-123456789abc';
  for(const [id,width] of [['it-1',1440],['int-1',390]]){
   await page.setViewportSize({width,height:844});
   apiWorld={...world,generation:rewardGeneration,revision:0,seasonNumber:0,day:0,phase:'unstarted'};
   await page.goto(origin+'/competitions/'+id+'/rewards?season=1',{waitUntil:'networkidle'});
   const panel=page.locator('#competition-panel-rewards [data-season-reward-table]');
   const legend=page.locator('#competition-panel-rewards [data-season-reward-legend]');
   await page.waitForFunction(()=>window.fcWorldState?.get().world?.seasonNumber===0&&document.querySelector('[data-season-reward-table]')?.dataset.rewardTableVisible==='false');
   assert.equal(await panel.isVisible(),false,'S0 hides whole club panel');
   assert.equal(await legend.isVisible(),true,'reward distribution remains visible');
   await page.reload({waitUntil:'networkidle'});
   assert.equal(await panel.isVisible(),false,'cold reload remains hidden');
   // #915 S0-04: a confirmed empty public read uses the preseason copy on
   // desktop and mobile, but verified entrant rows never gain a new notice.
   await page.locator('#competition-tab-standings').click();
   await page.waitForFunction(()=>window.fcCompetitionSeasonReadState?.state==='empty'&&
     document.querySelector('#app-standings-body .app-competition-empty-row')?.dataset.appI18n==='competitionStandingsBeforeFirstSeason');
   assert.equal(await page.locator('#app-standings-body .app-competition-empty-row').textContent(),'Season 1 has not started.');
   assert.equal(await page.locator('#app-standings-compact-list .app-world-mobile-empty .app-competition-status').textContent(),'Season 1 has not started.');
   // S0-06 — no schedule in the confirmed inaugural pre-season.
   await page.locator('#competition-tab-fixtures').click();
   await page.waitForFunction(()=>document.getElementById('app-fixtures-empty')?.dataset.appI18n==='competitionFixturesUnpublishedFirstSeason'&&
     document.getElementById('app-fixtures-toolbar')?.hidden===true);
   assert.equal(await page.locator('#app-fixtures-empty').textContent(),'The fixture schedule has not been published yet.');
   // S0-08/S0-09: all three subviews show one message, with navigation preserved.
   await page.locator('#competition-tab-stats').click();
   const compactStats=page.locator('#fc-dev-stats .fc-dev-stats-preseason');
   await compactStats.waitFor({state:'visible'});
   assert.equal(await compactStats.textContent(),'Statistics will be available once matches have been played.');
   assert.equal(await page.locator('#fc-dev-stats [data-stats-view]').count(),3);
   assert.equal(await page.locator('#fc-dev-stats .fc-dev-stats-card').count(),0);
   const statsNav=page.locator('#fc-dev-stats [data-stats-view]');
   assert.equal(await statsNav.evaluateAll(nodes=>nodes.every(n=>n.disabled&&n.getAttribute('aria-pressed')==='false'&&n.tabIndex===-1)),true);
   await statsNav.nth(1).evaluate(n=>n.click());
   await statsNav.nth(2).dispatchEvent('keydown',{key:'End'});
   assert.equal(await compactStats.textContent(),'Statistics will be available once matches have been played.');
   assert.equal(await page.locator('#fc-dev-stats .fc-dev-stats-team-card,#fc-dev-stats .fc-dev-stats-leader-card').count(),0,'no leaderboard cards before kickoff');
   // S0-12/S0-13: retain awards, hide pending chips and omit empty pitch.
   await page.locator('#competition-tab-awards').click();
   const awardCards=page.locator('#competition-panel-awards [data-award-id]');
   const pendingChips=page.locator('#competition-panel-awards [data-app-i18n="awardsPending"]');
   await page.waitForFunction(()=>document.querySelector('[data-award-preseason-placeholder="true"]'));
   const awardCount=await awardCards.count();assert.ok(awardCount>0);
   assert.equal(await pendingChips.count(),awardCount);
   assert.equal(await pendingChips.first().isVisible(),false);
   assert.equal(await page.locator('#competition-panel-awards .fc-awards-pitch').count(),0);
   assert.equal(await page.locator('#competition-panel-awards [data-award-id="xi"]').count(),1);
   await page.locator('#competition-tab-rewards').click();
   apiWorld={...apiWorld,revision:1,seasonNumber:1,phase:'preparing'};
   await page.evaluate(()=>window.dispatchEvent(new Event('fc:world-invalidated')));
   await page.waitForFunction(()=>window.fcWorldState?.get().world?.phase==='preparing');
   assert.equal(await panel.isVisible(),false,'S1 preparation remains hidden');
   await page.locator('#competition-tab-awards').click();
   await page.waitForFunction(()=>document.querySelector('[data-award-preseason-placeholder="true"]'));
   assert.equal(await pendingChips.first().isVisible(),false);
   assert.equal(await awardCards.count(),awardCount);
   await page.locator('#competition-tab-fixtures').click();
   await page.waitForFunction(()=>document.getElementById('app-fixtures-empty')?.dataset.appI18n==='competitionFixturesUnpublishedFirstSeason'&&
     document.getElementById('app-fixtures-toolbar')?.hidden===true);
   await page.locator('#competition-tab-rewards').click();
   apiWorld={...apiWorld,revision:2,day:1,phase:'active'};
   await page.evaluate(()=>window.dispatchEvent(new Event('fc:world-invalidated')));
   await panel.waitFor({state:'visible'});
   assert.equal(await legend.isVisible(),true,'kickoff restores panel without removing distribution');
   await page.locator('#competition-tab-awards').click();
   await pendingChips.first().waitFor({state:'visible'});
   assert.equal(await awardCards.count(),awardCount);
   assert.equal(await page.locator('#competition-panel-awards .fc-awards-pitch').isVisible(),true);
   await page.locator('#competition-tab-standings').click();
   await page.waitForFunction(()=>window.fcCompetitionSeasonReadState?.state==='empty'&&
     document.querySelector('#app-standings-body .app-competition-empty-row')?.dataset.appI18n==='competitionStandingsEmpty');
   assert.equal(await page.locator('#app-standings-body .app-competition-empty-row').textContent(),'No standings available yet.');
   await page.locator('#competition-tab-fixtures').click();
   await page.waitForFunction(()=>document.getElementById('app-fixtures-empty')?.dataset.appI18n==='competitionFixturesEmpty'&&
     !document.getElementById('app-fixtures-empty')?.hidden);
   assert.equal(await page.locator('#app-fixtures-empty').textContent(),'No scheduled matches or results are available.');
   await page.locator('#competition-tab-stats').click();
   await page.locator('#fc-dev-stats .fc-dev-stats-card').first().waitFor({state:'visible'});
   assert.equal(await compactStats.count(),0,'active season uses ordinary statistics presentation');
   assert.equal(await page.locator('#fc-dev-stats .fc-dev-stats-card').count(),3);
   assert.equal(await statsNav.evaluateAll(nodes=>nodes.every(n=>n.disabled&&n.getAttribute('aria-pressed')==='false')),true,'kickoff without statistics does not enable navigation');
   await statsNav.nth(2).evaluate(n=>n.click());
   assert.equal(await page.locator('#fc-dev-stats .fc-dev-stats-leader-card').count(),0);
   await page.locator('#competition-tab-rewards').click();
   offline=true;
   await page.reload({waitUntil:'networkidle'});
   await page.waitForFunction(()=>window.fcWorldState?.get().worldStatus==='unavailable');
   await panel.waitFor({state:'visible'});
   await page.locator('#competition-tab-fixtures').click();
   await page.waitForFunction(()=>document.getElementById('app-fixtures-empty')?.dataset.appI18n==='competitionFixturesEmpty');
   offline=false;checks++;
  }
  assert.deepEqual(errors,[],engine+' SH-03 browser errors');
  evidence.setStage('checks-complete');timing.mark('checks-complete');
  console.log('SH-03 '+engine+' PASS: '+checks+' individual page/state checks');
 }catch(error){
  const snapshot=await page.evaluate(()=>({url:location.href,world:window.fcWorldState?.get?.(),route:window.fcCompetitionRoute?.get?.(),context:{season:window.fcCompetitionContext?.selectedSeason,world:window.fcCompetitionContext?.seasonData?.world},status:document.querySelector('.app-competition-status')?.textContent,admin:document.querySelector('[data-admin-status]')?.textContent})).catch(()=>null);
  console.error('SH-03 failure state: '+JSON.stringify({engine,snapshot,errors,networkEvidence:evidence.snapshot()}));
  await page.screenshot({path:'int24-browser-artifacts/sh03-'+engine+'-failure.png',fullPage:true}).catch(()=>{});throw error;
 }finally{
  try{await context.close();for(const host of [publicHost,debugHost]){host.closeAllConnections();await new Promise(resolve=>host.close(resolve));}}
  finally{evidence.setStage('cleanup-complete');timing.mark('cleanup-complete');timing.report();}
 }
}
