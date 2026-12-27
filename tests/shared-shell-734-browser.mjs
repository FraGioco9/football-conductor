// PERF-API-02 (#734): shared-shell browser HTTP transport, synthetic API only.
// This audits browser request starts, NOT real Worker/D1 bytes, latency or compression.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const origin='http://app.localhost:2000';
const siteOrigin='http://localhost:2000';
const world={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',
 revision:4,seasonNumber:1,day:20,phase:'active'};
const worldPayload={world};
const grants={permissions:['admin.access','admin.world.read']};
const denial={error:{code:'unauthorized'}};
const bytes=value=>Buffer.byteLength(JSON.stringify(value));

export async function verifySharedShellNetwork(browser,{engine='chromium',expectNavigationPreview=true}={}){
 const observations=[];
 for(const authorized of [false,true]){
  const context=await browser.newContext({viewport:{width:390,height:844},
   locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
  const page=await context.newPage(),requests=[],errors=[];
  let stage='setup';
  const fallbackEvidence=[],documentRequests=[];
  page.on('pageerror',error=>errors.push(String(error.message)));
  page.on('console',message=>{
   if(message.text().startsWith('[NAV-PERSIST-01] fallback'))fallbackEvidence.push(message.text());
  });
  page.on('request',request=>{
   if(stage==='persistent-pilot'&&request.isNavigationRequest()&&request.frame()===page.mainFrame())
    documentRequests.push(new URL(request.url()).pathname);
  });
  page.on('request',request=>{
   const u=new URL(request.url());
   if([origin,siteOrigin].includes(u.origin)&&(u.pathname.startsWith('/api/')||
    u.pathname==='/data/divisions.json'||u.pathname==='/clubs/_shared/identity.json'||u.pathname.startsWith('/clubs/_profiles/')))
    requests.push({stage,method:request.method(),path:u.pathname,search:u.search,status:null});
  });
  await context.addInitScript(()=>{
   sessionStorage.setItem('football-conductor:debug-enabled','off');
   window.__fcShellPageshow=[];
   window.addEventListener('pageshow',event=>window.__fcShellPageshow.push(event.persisted));
  });
  await page.route('**/api/**',route=>{
   const url=new URL(route.request().url()),path=url.pathname;
   if(/^\/api\/profiles\/(agent01|Agent01|Unknown)$/.test(path)&&stage==='persistent-pilot'){
    assert.equal(route.request().headers()['referer'],undefined,'public handle read omits referrer');
    return route.fulfill(path.endsWith('/Unknown')?{status:404,json:{error:{code:'profile_not_found'}}}:{status:200,json:{username:'Agent01'}});
   }
   if(/^\/api\/matches\/(42|43)$/.test(path)&&stage==='persistent-pilot')return route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({error:{code:'not_found'}})});
   const detail=/^\/api\/players\/(42|43)(?:\/(stats|matches|contracts))?$/.exec(path);
   if(detail&&stage==='persistent-pilot'){
    const id=Number(detail[1]),view=detail[2];
    const value=view==='stats'?{playerId:id,status:'empty',seasons:[]}:view==='contracts'?{schemaVersion:1,playerId:id,status:'empty',contracts:[]}:
     view==='matches'?{playerId:id,providerId:'authoritative-world',world,status:'available',filters:{seasons:[1],competitions:['IT-1']},total:1,nextCursor:null,
      items:[{matchId:'42',season:1,day:20,competitionId:'IT-1',side:'home',venue:'home',clubId:'IT-1',opponentId:'IT-2',result:{homeGoals:1,awayGoals:0},performance:{minutes:90,rating:7.2}}]}:
     {player:{id,display_name:'QA Player '+id,nationality:'ITA',primary_position:'ST',secondary_positions:[],age:23,clubKey:null,portraitApproved:false},contract:{status:'free_agent'}};
    return route.fulfill({status:200,contentType:'application/json',headers:{'X-FC-CC-Denomination':'cc-denomination-v2'},body:JSON.stringify(value)});
   }
   const preview=path==='/api/matches';
   const players=path==='/api/players'&&stage==='persistent-pilot'&&url.searchParams.has('offset');
   const history=path==='/api/world/history'&&stage==='persistent-pilot';
   const roster=/^\/api\/clubs\/(IT-[12])\/roster$/.exec(path);
   if(roster&&stage==='persistent-pilot')return route.fulfill({status:200,json:{ccDenomination:'cc-denomination-v2',clubKey:roster[1],count:0,players:[]}});
   const body=history?{schemaVersion:1,providerId:'authoritative-world-history',provenance:{kind:'authoritative',source:'closed-season-archive'},status:'empty',world,seasons:[]}:players?{ccDenomination:'cc-denomination-v2',page:1,pageSize:50,count:0,totalPages:1,players:[]}:preview?{schemaVersion:1,providerId:'authoritative-world',world,
    selectedSeason:world.seasonNumber,day:Number(url.searchParams.get('day')),
    publication:'published',fixtures:[]}:path==='/api/world'?worldPayload:
    path==='/api/account/permissions'?(authorized?grants:denial):
    path==='/api/account/session'?denial:null;
   return route.fulfill({status:history||players||preview||path==='/api/world'||(authorized&&path==='/api/account/permissions')?200:401,
    contentType:'application/json',body:JSON.stringify(body??denial)});
  });
  const count=(when,path)=>requests.filter(r=>r.stage===when&&r.method==='GET'&&r.path===path).length;
  const apiCount=when=>requests.filter(r=>r.stage===when&&r.path.startsWith('/api/')).length;
  const waitWorld=()=>page.waitForResponse(r=>new URL(r.url()).pathname==='/api/world'&&r.status()===200,{timeout:15000});
  const waitPermission=()=>page.waitForResponse(r=>new URL(r.url()).pathname==='/api/account/permissions'&&
   r.status()===(authorized?200:401),{timeout:15000});
  const ready=async()=>page.waitForFunction(()=>window.fcWorldState?.get?.().worldStatus==='ready',
   null,{timeout:15000});
  // Use the common header/content origin, not glyph bounds: crest-bearing
  // detail headers retain their approved internal alignment.
  const assertPageInset=async label=>{
   const layout=await page.locator('#main-content').evaluate(main=>{
    const style=getComputedStyle(main),pane=main.closest('.fc-shell-content-scroll');
    const topbar=document.querySelector('.fc-shell-topbar');
    return {padding:parseFloat(style.paddingTop),token:style.getPropertyValue('--app-page-pad-top').trim(),
     origin:main.getBoundingClientRect().top+pane.scrollTop-pane.getBoundingClientRect().top-pane.clientTop,
     shellGap:pane.getBoundingClientRect().top-topbar.getBoundingClientRect().bottom};
   });
   assert.equal(layout.token,'18px',label+' global top inset token');
   assert.equal(layout.padding,18,label+' actual main top padding');
   assert.ok(Math.abs(layout.origin)<1,label+' main starts at scroll pane origin: '+JSON.stringify(layout));
   assert.ok(Math.abs(layout.shellGap)<1,label+' no extra topbar gap: '+JSON.stringify(layout));
  };
  const document=async(path,name,permissionExpected)=>{
   stage=name;
   const pendingWorld=waitWorld();
   const pendingPermission=permissionExpected?waitPermission():null;
   const response=await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:30000});
   assert.equal(response?.status(),200,name+' document');
   await assertPageInset(name+' initial document');
   await pendingWorld;
   if(pendingPermission)await pendingPermission;
   await ready();
   await page.waitForTimeout(130);
   await assertPageInset(name+' hydrated');
   assert.equal(count(name,'/api/world'),1,name+' world read');
   assert.equal(count(name,'/api/account/permissions'),permissionExpected?1:0,name+' permission read');
   const previews=requests.filter(r=>r.stage===name&&r.path==='/api/matches');
   const expectedPreviews=path==='/dashboard'?4:0;
   assert.equal(previews.length,expectedPreviews,name+' bounded published match previews');
   for(const item of previews){
    const params=new URLSearchParams(item.search);
    assert.deepEqual([...params.keys()].sort(),['day','season'],name+' scoped preview query');
    assert.equal(params.get('season'),String(world.seasonNumber),name+' current season');
    const day=Number(params.get('day'));
    assert.ok(Number.isSafeInteger(day)&&day>=1&&day<=56&&
      params.get('day')===String(day),name+' canonical sporting day');
    assert.equal(item.method,'GET',name+' read-only preview');
   }
   assert.equal(new Set(previews.map(item=>item.search)).size,previews.length,name+' distinct days');
   assert.equal(apiCount(name),1+(permissionExpected?1:0)+expectedPreviews,name+' total API reads');
   observations.push({case:name,worldGets:count(name,'/api/world'),
    permissionGets:count(name,'/api/account/permissions'),matchPreviewGets:previews.length,
    totalApiGets:apiCount(name),distinctApiPaths:1+(permissionExpected?1:0)+(expectedPreviews?1:0)});
  };
  try{
   if(!authorized){
    for(const [path,name] of [['/','landing'],['/guide','guide']]){
     stage=name;
     const result=await page.goto(siteOrigin+path,{waitUntil:'domcontentloaded',timeout:30000});
     assert.equal(result?.status(),200,name+' document');
     await page.waitForTimeout(180);
     assert.equal(apiCount(name),0,name+' has no API GET: '+
      JSON.stringify(requests.filter(r=>r.stage===name)));
     observations.push({case:name,totalApiGets:0,distinctApiPaths:0});
    }
   }
   await document('/dashboard','dashboard-cold',1);
   if(authorized)
    await page.locator('#app-nav-admin').waitFor({state:'attached',timeout:10000});
   else
    await page.waitForFunction(()=>sessionStorage.getItem('fc:player:anonymous:v1')==='1');

   // NAV-PERSIST-01: actual same-document navigation; never substitute a new
   // document just because the logo resource is cached.
   stage='persistent-pilot';
   if(authorized)await page.setViewportSize({width:1280,height:800});
   await page.waitForFunction(()=>document.documentElement.dataset.persistentNavigation==='ready');
   // The loopback DEV lane must exercise the managed-club branch, not
   // silently skip it when the navigation preview global is missing.
   const previewContract=await page.evaluate(()=>({canonical:typeof window.fcNavigationPreview!=='undefined',retired:typeof window.faNavigationPreview!=='undefined'}));
   assert.deepEqual(previewContract,{canonical:expectNavigationPreview,retired:false},'navigation preview matches the expected DEV/public mode');
   const managedPath=expectNavigationPreview?await page.evaluate(()=>{
    const preview=window.fcNavigationPreview;
    preview.controls.find(control=>control.id==='navigation-preview').onChange('President');
    preview.controls.find(control=>control.id==='navigation-team').onChange('IT-1');
    return preview.current()?.club?.path??null;
   }):null;
   const localClub=managedPath!==null;
   let managedRosterVisited=false;
   if(expectNavigationPreview){
    assert.equal(managedPath,'/clubs/it/1','explicitly choose a managed club visited below');
    await page.waitForFunction(path=>document.querySelector('[data-shell-context] a')?.getAttribute('href')===path+'/overview'&&
     document.querySelector('[data-shell-item="roster"]')?.getAttribute('href')===path+'/roster',managedPath);
   }else{
    assert.equal(await page.locator('[data-shell-context] a,[data-shell-item="roster"]').count(),0,'public shell has no DEV managed-club fixture');
   }
   await page.evaluate(()=>{
    const selectors=['#shell-sidebar','.fc-shell-topbar','.app-brand-symbol',
     '#app-search-trigger','#app-nav-calendar','#app-nav-profile','#main-content'];
    window.__persistentNodes=selectors.map(selector=>[selector,document.querySelector(selector)]);
    window.__persistentNodes.push(['[data-shell-context]',document.querySelector('[data-shell-context]')]);
    const club=document.querySelector('[data-shell-context] a');
    if(club){
     window.__persistentNodes.push(['[data-shell-context] a',club]);
     const crest=club.querySelector('img');
     if(crest)window.__persistentNodes.push(['[data-shell-context] a img',crest]);
    }
   });
   const assertPersistent=async path=>{
    await page.waitForFunction(path=>location.pathname===path&&
      document.documentElement.dataset.persistentRoute===path&&
      !!document.querySelector(path.startsWith('/profile/')?'[data-user-profile]:not([hidden])':path.startsWith('/competitions/')?'#app-divisions:not([hidden]) > .app-competition-tabs':({ '/dashboard':'.fc-dashboard-overview','/transfers':'#app-transfers:not([hidden])','/clubs':'#app-divisions:not([hidden]) #nav01-clubs','/clubs/it/1/overview':'#app-divisions:not([hidden]) #club-page','/clubs/it/1/roster':'#app-divisions:not([hidden]) #club-page','/clubs/it/1/fixtures':'#app-divisions:not([hidden]) #club-page','/clubs/it/2/overview':'#app-divisions:not([hidden]) #club-page','/clubs/it/2/roster':'#app-divisions:not([hidden]) #club-page','/clubs/it/2/fixtures':'#app-divisions:not([hidden]) #club-page','/clubs/it/2/history':'#app-divisions:not([hidden]) #club-page','/competitions':'#app-divisions.app-world-view:not([hidden])','/players':'#app-divisions:not([hidden]) .app-players-table','/players/42':'[data-player-detail-mode="public"]:not([hidden])','/players/43':'[data-player-detail-mode="public"]:not([hidden])','/matches':'.matches-directory:not([hidden])','/matches/42':'[data-match-detail]:not([hidden])','/matches/43':'[data-match-detail]:not([hidden])','/history':'#world-history:not([hidden])','/settings':'#app-settings:not([hidden])','/calendar':'#app-calendar:not([hidden]) #world-calendar' })[path]),path);
    const identity=await page.evaluate(()=>window.__persistentNodes?.every(([selector,node])=>
      !!node&&node.isConnected&&document.querySelector(selector)===node));
    assert.equal(identity,true,'same shell, logo, controls and main '+path+
      '; '+JSON.stringify({engine,authorized,fallbackEvidence,documentRequests,errors}));
    assert.deepEqual(fallbackEvidence,[],'No native fallback during supported route navigation');
    assert.deepEqual(documentRequests,[],'No full-document request during supported route navigation');
    const active=path.startsWith('/competitions/')?'#app-nav-divisions':({ '/dashboard':'#app-nav-dashboard','/transfers':'[data-shell-word="transfers"]','/clubs':'[data-nav01-clubs]','/competitions':'#app-nav-divisions','/players':'[data-nav01-players]','/players/42':'[data-nav01-players]','/players/43':'[data-nav01-players]','/matches':'[data-nav01-matches]','/matches/42':'[data-nav01-matches]','/matches/43':'[data-nav01-matches]','/history':'[data-nav01-history]','/settings':'#app-nav-settings','/calendar':'#app-nav-calendar' })[path];
    if(path.startsWith('/profile/')){
      assert.equal(await page.locator('#shell-sidebar .fc-shell-link[aria-current="page"]').count(),0,'public Profile is not Account or Dashboard');
    }else if(path.startsWith('/clubs/')){
      const selection=await page.evaluate(path=>{
        const managed=window.fcNavigationPreview?.current?.()?.club?.path??null;
        const expected=managed&&path===managed+'/roster'?['roster']:[];
        const actual=[...document.querySelectorAll('#shell-sidebar .fc-shell-link[aria-current="page"]')].map(el=>el.dataset.shellItem||el.id||'directory');
        const clubs=document.querySelector('[data-nav01-clubs]');
        return {managed,expected,actual,clubsActive:clubs.classList.contains('is-active')||clubs.hasAttribute('aria-current')};
      },path);
      assert.equal(selection.managed,managedPath,'managed club survives navigation '+path);
      assert.deepEqual(selection.actual,selection.expected,'exact managed Roster selection '+path);
      if(managedPath&&path===managedPath+'/roster'){
       assert.deepEqual(selection.actual,['roster'],'managed-club Roster must actually be selected');
       managedRosterVisited=true;
      }
      assert.equal(selection.clubsActive,false,'Club detail does not select Clubs directory '+path);
    }else{
      assert.equal(await page.locator(active).getAttribute('aria-current'),'page','correct selected route '+path);
    }
    await assertPageInset(path+' committed');
    assert.equal(await page.locator('#shell-sidebar').getAttribute('data-open'),null,'drawer closed on commit');
    assert.equal(await page.locator('.app-brand-symbol').evaluate(node=>node.complete&&node.naturalWidth>0),true,'brand image loaded');
   };
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('[data-shell-word="transfers"]').click();
   await assertPersistent('/transfers');
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/dashboard');
   await page.goForward({waitUntil:'commit',timeout:30000});
   await assertPersistent('/transfers');
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/dashboard');
   // Directory lifecycle: load canonical identities, search, leave and return.
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('[data-nav01-clubs]').click();
   await assertPersistent('/clubs');
   await page.locator('#nav01-clubs .nav01-card').first().waitFor({state:'attached'});
   const clubSearch=page.locator('#nav01-clubs input').first();
   await clubSearch.fill('Torino');
   await page.waitForFunction(()=>new URLSearchParams(location.search).get('q')==='Torino');
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('[data-shell-word="transfers"]').click();
   await assertPersistent('/transfers');
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/clubs');
   await page.waitForFunction(()=>document.querySelector('#nav01-clubs input')?.value==='Torino');
   // Canonical static Club identity/profile and real intra-club tabs.
   const openClub=async path=>{
    await page.evaluate(path=>{
     const link=document.createElement('a');link.id='qa-club-link';link.href=path;link.textContent='Club';document.querySelector('#app-divisions').append(link);
    },path);
    await page.locator('#qa-club-link').click();await assertPersistent(path);
    await page.waitForFunction(()=>document.querySelector('#club-page')?.dataset.clubDetailHistoryReady==='true');
   };
   await openClub('/clubs/it/1/overview');
   const clubRoot=await page.locator('#club-page').elementHandle();
   await page.locator('#club-page .club-tabs a[href$="/clubs/it/1/roster"]').click();
   await assertPersistent('/clubs/it/1/roster');
   assert.equal(await clubRoot.evaluate(node=>node===document.querySelector('#club-page')),true,'intra-club tab retains controller root');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/clubs/it/1/overview');
   await page.waitForFunction(()=>document.querySelector('#club-page .club-tabs [aria-current="page"]')?.href.endsWith('/clubs/it/1/overview'));
   assert.equal(await clubRoot.evaluate(node=>node===document.querySelector('#club-page')),true,'intra-club Back preserves controller root');
   await page.goForward({waitUntil:'commit',timeout:30000});await assertPersistent('/clubs/it/1/roster');
   await page.waitForFunction(()=>document.querySelector('#club-page .club-tabs [aria-current="page"]')?.href.endsWith('/clubs/it/1/roster'));
   assert.equal(await clubRoot.evaluate(node=>node===document.querySelector('#club-page')),true,'intra-club Forward preserves controller root');
   await openClub('/clubs/it/2/history');
   assert.equal(await clubRoot.evaluate(node=>node.isConnected),false,'cross-club route releases old root');
   const liteRoot=await page.locator('#club-page').elementHandle();
   const liteHeader=await page.locator('#club-page .club-header').elementHandle();
   const liteCrest=await page.locator('#club-page .club-header .club-crest').elementHandle();
   await page.waitForFunction(()=>{const img=document.querySelector('#club-page .club-header .app-club-crest-image');return img?.complete&&img.naturalWidth>0});
   const liteImage=await page.locator('#club-page .club-header .app-club-crest-image').elementHandle();
   await page.evaluate(()=>{
    const header=document.querySelector('#club-page .club-header');
    const title=header.querySelector('#club-title');
    const image=header.querySelector('.app-club-crest-image');
    window.__qaClubIdentity={header,title,image,names:[...title.querySelectorAll('[data-club-name]')],text:title.textContent,changes:[]};
    const state=window.__qaClubIdentity;
    state.observer=new MutationObserver(records=>state.changes.push(...records.map(r=>r.type+':'+(r.attributeName||r.target.nodeName))));
    state.observer.observe(header,{subtree:true,attributes:true,childList:true,characterData:true});
   });
   const assertClubIdentity=async label=>{
    const state=await page.evaluate(()=>{
     const s=window.__qaClubIdentity,header=document.querySelector('#club-page .club-header');
     const title=header?.querySelector('#club-title');
     return {sameHeader:header===s.header,sameTitle:title===s.title,sameImage:header?.querySelector('.app-club-crest-image')===s.image&&s.image.complete&&s.image.naturalWidth>0,
      sameNames:s.names.every((node,i)=>node===title?.querySelectorAll('[data-club-name]')[i]),sameText:title?.textContent===s.text,
      changes:s.changes};
    });
    assert.deepEqual(state,{sameHeader:true,sameTitle:true,sameImage:true,sameNames:true,sameText:true,changes:[]},label+' unchanged club header and name');
   };
   const identities=count(stage,'/clubs/_shared/identity.json'),profiles=count(stage,'/clubs/_profiles/IT-2.json');
   assert.equal(profiles,0,'lightweight History has not fetched the biography');
   await page.locator('#club-page .club-tabs a[href$="/clubs/it/2/overview"]').click();
   await assertPersistent('/clubs/it/2/overview');
   await page.locator('#club-page .club-description').waitFor({state:'visible'});
   await page.waitForFunction(()=>!document.querySelector('#club-page .club-competition .club-fp-competition'));
   assert.equal(count(stage,'/clubs/_profiles/IT-2.json'),profiles+1,'first Overview fetches only its missing static profile');
   assert.equal(count(stage,'/clubs/_shared/identity.json'),identities,'reuse canonical identity');
   assert.equal(await liteRoot.evaluate(node=>node===document.querySelector('#club-page')),true);
   assert.equal(await liteHeader.evaluate(node=>node===document.querySelector('#club-page .club-header')),true);
   assert.equal(await liteCrest.evaluate(node=>node===document.querySelector('#club-page .club-header .club-crest')),true);
   await assertClubIdentity('first lazy Overview');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/clubs/it/2/history');
   // The History/Overview readers have now both settled for the same world.
   await page.waitForFunction(()=>document.querySelector('#club-page .club-history')?.getAttribute('aria-busy')==='false');
   const reads=apiCount(stage);
   await page.goForward({waitUntil:'commit',timeout:30000});await assertPersistent('/clubs/it/2/overview');
   await page.locator('#club-page .club-description').waitFor({state:'visible'});
   assert.equal(count(stage,'/clubs/_profiles/IT-2.json'),profiles+1,'no repeat static profile GET');
   assert.equal(count(stage,'/clubs/_shared/identity.json'),identities,'no repeat identity GET');
   assert.equal(apiCount(stage),reads,'no additional API GET returning to completed Overview');
   assert.equal(await liteCrest.evaluate(node=>node===document.querySelector('#club-page .club-header .club-crest')),true);
   // Exercise actual tab clicks from Roster and Fixtures; after their own
   // reads settle, returning to cached Overview must issue no API/static GET.
   for(const view of ['roster','fixtures']){
    await page.locator('#club-page .club-tabs a[href$="/clubs/it/2/'+view+'"]').click();
    await assertPersistent('/clubs/it/2/'+view);
    if(view==='roster')await page.waitForFunction(()=>document.querySelector('#club-page .club-roster')?.getAttribute('aria-busy')==='false');
    else await page.waitForFunction(()=>!!document.querySelector('#club-page .club-fixtures')&&!document.querySelector('#club-page .club-fixture-loading'));
    const beforeOverview=apiCount(stage);
    if(view==='roster'){
     // Use the canonical queryless link outside the Club tabs too (the same
     // route contract used by the managed-club name/crest in the top bar).
     await page.evaluate(()=>{const link=document.createElement('a');link.id='qa-overview-return';link.href='/clubs/it/2/overview';link.textContent='Overview';document.querySelector('#club-page').append(link)});
     await page.locator('#qa-overview-return').click();
    }else await page.locator('#club-page .club-tabs a[href$="/clubs/it/2/overview"]').click();
    await assertPersistent('/clubs/it/2/overview');
    await page.locator('#club-page .club-description').waitFor({state:'visible'});
    assert.equal(apiCount(stage),beforeOverview,'cached Overview from '+view+' starts no API reads');
    assert.equal(count(stage,'/clubs/_profiles/IT-2.json'),profiles+1,'same club biography reused');
    assert.equal(count(stage,'/clubs/_shared/identity.json'),identities,'same club identity reused');
    assert.equal(await liteHeader.evaluate(node=>node===document.querySelector('#club-page .club-header')),true);
    assert.equal(await liteImage.evaluate(node=>node===document.querySelector('#club-page .club-header .app-club-crest-image')&&node.complete&&node.naturalWidth>0),true,'exact loaded club image retained');
    await assertClubIdentity('return from '+view);
    await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/clubs/it/2/'+view);
    await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/clubs/it/2/overview');
   }
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/clubs/it/2/history');
   await assertClubIdentity('same-club Back/Forward');
   await page.evaluate(()=>{window.__qaClubIdentity.observer.disconnect();delete window.__qaClubIdentity;});
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/clubs/it/1/roster');
   await page.waitForFunction(()=>document.querySelector('#club-page')?.dataset.clubDetailHistoryReady==='true');
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('#app-nav-dashboard').click();
   await assertPersistent('/dashboard');
   // NAV-PERSIST-01: an explicit query deep link must use the same inert document
   // and retain its view/scope on history traversal, without executing the head.
   await page.evaluate(()=>{
    const link=document.createElement('a');
    link.id='qa-coefficient-deep-link';
    link.href='/competitions?view=country-coefficients';
    link.textContent='Coefficient rankings';
    document.querySelector('#app-dashboard').prepend(link);
   });
   await page.locator('#qa-coefficient-deep-link').click();
   await assertPersistent('/competitions');
   const assertCoefficientScope=async scope=>page.waitForFunction(scope=>
    document.documentElement.dataset.coefficientView==='coefficients'&&
    document.documentElement.dataset.coefficientScope===scope&&
    !document.getElementById('coefficient-rankings').hidden&&
    document.getElementById('competition-catalogue').hidden,scope);
   await assertCoefficientScope('countries');
   assert.equal(new URL(page.url()).searchParams.get('view'),'country-coefficients');
   await page.locator('[data-coefficient-scope="clubs"]').click();
   await assertCoefficientScope('clubs');
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertCoefficientScope('countries');
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/dashboard');
   await page.goForward({waitUntil:'commit',timeout:30000});
   await assertPersistent('/competitions');
   await assertCoefficientScope('countries');
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/dashboard');
   // All eighteen canonical competition logos (16 domestic + 2 international)
   // must mount before commit and remain present on a Back/Forward return.
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('#app-nav-divisions').click();
   await assertPersistent('/competitions');
   const assertDivisionLogos=async()=>{
    const logos=page.locator('#app-divisions .app-competition-logo-approved[data-division-variant="compact"]');
    assert.equal(await logos.count(),18,'all canonical competition logo hosts');
    assert.equal(await logos.evaluateAll(nodes=>
      nodes.filter(node=>node.shadowRoot?.querySelector('.fc-logo-light svg path')&&
        node.shadowRoot?.querySelector('.fc-logo-dark svg path')).length),18,'all canonical competition shadow logos in both themes');
    assert.equal(await page.locator('#app-divisions [data-reward-amount]').count(),18,'canonical reward labels');
    assert.equal(await page.locator('#international-cups-heading').textContent(),'International Cups');
   };
   await assertDivisionLogos();
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/dashboard');
   await page.goForward({waitUntil:'commit',timeout:30000});
   await assertPersistent('/competitions');
   await assertDivisionLogos();
   const bootstrapGuards=await page.evaluate(async()=>{
    const {stripCompetitionDirectoryBootstrap}=await import('/assets/persistent-navigation.mjs');
    const html=await (await fetch('/competitions')).text();
    const make=()=>{const template=document.createElement('template');template.innerHTML=html;return template.content;};
    const section=root=>root.querySelector('#app-divisions');
    const first=root=>root.querySelector('script[data-coefficient-first-paint]');
    const module=root=>root.querySelector('script[src="/assets/competition-coefficient-views.mjs"]');
    const good=make();stripCompetitionDirectoryBootstrap(good,section(good));
    const rejected=[];
    for(const mutate of [
     root=>first(root).textContent+='/* altered */',
     root=>module(root).setAttribute('src','/assets/unreviewed.mjs'),
     root=>first(root).setAttribute('onload','void 0'),
     root=>module(root).setAttribute('type','text/javascript'),
     root=>module(root).textContent='/* altered */',
     root=>section(root).append(document.createElement('script')),
     root=>first(root).remove(),
     root=>module(root).remove(),
     root=>root.append(first(root).cloneNode(true)),
     root=>root.append(module(root).cloneNode(true)),
     root=>section(root).append(first(root)),
     root=>root.append(module(root))
    ]){
     const root=make();mutate(root);
     try{stripCompetitionDirectoryBootstrap(root,section(root));rejected.push(false);}catch{rejected.push(true);}
    }
    return {remaining:good.querySelectorAll('script[data-coefficient-first-paint],script[src="/assets/competition-coefficient-views.mjs"]').length,rejected};
   });
   assert.deepEqual(bootstrapGuards,{remaining:0,rejected:Array(12).fill(true)},'Only the exact canonical directory bootstraps may be stripped');
   await page.locator('#coefficient-views [data-coefficient-view="coefficients"]').click();
   await page.waitForFunction(()=>document.documentElement.dataset.coefficientView==='coefficients'&&!document.getElementById('coefficient-rankings').hidden&&document.getElementById('competition-catalogue').hidden);
   await page.locator('#coefficient-views [data-coefficient-view="competitions"]').click();
   await page.waitForFunction(()=>document.documentElement.dataset.coefficientView==='competitions'&&document.getElementById('coefficient-rankings').hidden&&!document.getElementById('competition-catalogue').hidden);
   await assertPersistent('/competitions');
   await assertDivisionLogos();
   await page.locator('#app-divisions a[href*="/competitions/it-1/standings"]').first().click();
   await assertPersistent('/competitions/it-1/standings');
   await page.waitForFunction(()=>window.fcCompetitionContext?.definition.id==='IT-1'&&!!window.fcCompetitionRoute);
   const compRoot=await page.locator('#app-divisions').elementHandle();
   assert.equal(await page.locator('#app-competition-badge').evaluate(node=>!!node.shadowRoot?.querySelector('svg path')),true);
   for(const view of ['fixtures','stats','history','rewards']){
    await page.locator('#competition-tab-'+view).click();
    await assertPersistent('/competitions/it-1/'+view);
    await page.waitForFunction(view=>window.fcCompetitionRoute?.get().view===view,view);
    assert.equal(await compRoot.evaluate(node=>node===document.getElementById('app-divisions')),true,'same competition root '+view);
   }
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/competitions/it-1/history');
   await page.goForward({waitUntil:'commit',timeout:30000});await assertPersistent('/competitions/it-1/rewards');
   await page.evaluate(()=>{const a=document.createElement('a');a.id='qa-comp-link';a.href='/competitions/int-1/fixtures?season=1&matchday=quarterfinals';a.textContent='Cup';document.querySelector('#competition-panel-rewards').prepend(a);});
   await page.locator('#qa-comp-link').click();await assertPersistent('/competitions/int-1/fixtures');
   await page.waitForFunction(()=>window.fcCompetitionContext?.definition.id==='int-1'&&window.fcCompetitionRoute?.get().view==='fixtures');
   assert.equal(await compRoot.evaluate(node=>node.isConnected),false,'cross-competition disposes old root');
   assert.equal(await page.locator('[data-standings-subview="last5"]').evaluate(node=>node.hidden),true);
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/competitions/it-1/rewards');
   await page.waitForFunction(()=>window.fcCompetitionContext?.definition.id==='IT-1');
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('#app-nav-dashboard').click();await assertPersistent('/dashboard');
   assert.equal(await page.evaluate(()=>!window.fcCompetitionRoute&&!window.fcCompetitionContextApi&&!window.fcStandingsLoading&&!document.querySelector('base[href^="/competitions/"]')),true,'competition globals and metadata retired');
   // The directory mount reproduces URL-dependent view/group skeleton and
   // closes its own popover when departing, without changing shared nodes.
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('[data-nav01-players]').click();
   await assertPersistent('/players');
   await page.locator('[data-players-view="attributes"]').click();
   await page.locator('[data-players-group="mental"]').click();
   await page.waitForFunction(()=>document.documentElement.dataset.playersView==='attributes'&&
     document.documentElement.dataset.playersGroup==='mental');
   await page.locator('[data-players-filter-open]').click();
   await page.locator('#players-filter-dialog').waitFor({state:'visible'});
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('[data-shell-word="transfers"]').click();
   await assertPersistent('/transfers');
   assert.equal(await page.locator('#players-filter-dialog').count(),0,'departed drawer removed');
   assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-players-view')),false,'departed view metadata cleared');
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/players');
   await page.waitForFunction(()=>document.documentElement.dataset.playersView==='attributes'&&
     document.documentElement.dataset.playersGroup==='mental');
   assert.equal(await page.locator('#players-filter-dialog').evaluate(node=>node.matches(':popover-open')),false);
   // Public Player Detail: actual canonical shell, synthetic read-only identity and subviews.
   const openPlayer=async(id,suffix='')=>{
    await page.evaluate(({id,suffix})=>{
     const link=document.createElement('a');link.id='qa-player-link';link.href='/players/'+id+suffix;link.textContent='Player '+id;document.querySelector('#app-divisions').append(link);
    },{id,suffix});
    await page.locator('#qa-player-link').click();await assertPersistent('/players/'+id);
    await page.waitForFunction(id=>document.title==='QA Player '+id+' — Football Conductor',id);
   };
   await page.evaluate(()=>sessionStorage.setItem('football-conductor:player-views-scroll:/players/42','100'));
   await openPlayer(42,'?view=history');
   await page.waitForFunction(()=>document.querySelector('[data-detail-history]')?.getAttribute('aria-busy')==='false');
   await page.waitForFunction(()=>{const t=document.querySelector('.app-player-detail-tabs');return Math.abs(t.scrollLeft-Math.min(100,Math.max(0,t.scrollWidth-t.clientWidth)))<=1;});
   for(const view of ['overview','info','contract','stats','matches']){
    await page.locator('[data-detail-view="'+view+'"]').click();
    await page.waitForFunction(view=>document.documentElement.dataset.playerDetailView===view,view);
   }
   await page.locator('[data-player-match-id="42"]').waitFor({state:'visible'});
   await page.locator('[data-player-match-id="42"]').focus();
   await page.locator('[data-player-match-id="42"]').press('Enter');
   await assertPersistent('/matches/42');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/players/42');
   await page.waitForFunction(()=>document.documentElement.dataset.playerDetailView==='matches'&&document.title==='QA Player 42 — Football Conductor');
   await openPlayer(43);
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/players/42');
   await page.waitForFunction(()=>document.documentElement.dataset.playerDetailView==='matches'&&document.title==='QA Player 42 — Football Conductor');
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('#app-nav-dashboard').click();
   await assertPersistent('/dashboard');
   // Matches and History use their real directory controllers with isolated
   // synthetic HTTP packets; Settings keeps the already bound controls.
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('[data-nav01-matches]').click();
   await assertPersistent('/matches');
   await page.locator('#md-list[aria-busy="false"]').waitFor({state:'attached'});
   await page.locator('#md-next').click();
   await page.waitForFunction(()=>new URLSearchParams(location.search).get('day')==='21');
   // Empty synthetic directory: add only a link to exercise the real capture
   // listener and the canonical server rewrite, not a direct router call.
   const openMatch=async id=>{
    await page.evaluate(id=>{const link=document.createElement('a');link.id='qa-match-link';link.href='/matches/'+id;link.textContent='Match '+id;document.querySelector('#app-divisions').append(link);},id);
    await page.locator('#qa-match-link').click();
    await assertPersistent('/matches/'+id);
    await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='missing');
    assert.equal(await page.evaluate(()=>window.fcClubCrestRendererReady),true);
   };
   await openMatch(42);await openMatch(43);
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/matches/42');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/matches');
   assert.equal(await page.evaluate(()=>new URLSearchParams(location.search).get('day')),'21');
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('[data-nav01-history]').click();
   await assertPersistent('/history');
   await page.locator('#world-history-archive[aria-busy="false"]').waitFor({state:'attached'});
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/matches');
   assert.equal(await page.evaluate(()=>new URLSearchParams(location.search).get('day')),'21');
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('#app-nav-settings').click();
   await assertPersistent('/settings');
   await page.locator('#site-language').click();
   await page.locator('#language-options').waitFor({state:'visible'});
   await page.locator('#site-language').press('Escape');
   await page.locator('#theme-light').click();
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');
   await page.locator('#theme-dark').click();
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/matches');
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('#app-nav-dashboard').click();
   await assertPersistent('/dashboard');
   // Calendar owns two page controllers and body-mounted overlays.
   // Preserve the clock link itself and restore explicit week on history.
   await page.locator('#app-nav-calendar').click();
   await assertPersistent('/calendar');
   await page.waitForFunction(()=>document.documentElement.dataset.calendarUiReady==='true');
   assert.equal(await page.locator('#world-calendar [data-calendar-day]').count(),56);
   await page.evaluate(()=>window.fcWorldCalendar.setWeek(4));
   await page.waitForFunction(()=>document.documentElement.dataset.calendarWeek==='4');
   await page.locator('#world-calendar [data-calendar-day="22"]').click();
   await page.locator('#calendar-event-dialog').waitFor({state:'visible'});
   await page.locator('.calendar-event-close').click();
   await page.locator('#calendar-event-dialog').waitFor({state:'hidden'});
   // Native dialog close dispatch can occur after open becomes false.
   // Observe its real focus handoff before exercising the next drawer click.
   await page.waitForFunction(()=>!document.getElementById('calendar-event-dialog')?.open&&
     document.activeElement?.closest?.('[data-calendar-day="22"]'));
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('#app-nav-dashboard').click();
   await assertPersistent('/dashboard');
   assert.equal(await page.locator('#calendar-event-dialog,.calendar-marker-tooltip').count(),0,'calendar overlays disposed');
   assert.equal(await page.evaluate(()=>typeof window.fcWorldCalendar),'undefined','calendar controller disposed');
   await page.goBack({waitUntil:'commit',timeout:30000});
   await assertPersistent('/calendar');
   await page.waitForFunction(()=>document.documentElement.dataset.calendarUiReady==='true'&&
     document.documentElement.dataset.calendarWeek==='4');
   assert.equal(await page.locator('#calendar-event-dialog').count(),1,'one calendar dialog after remount');
   if(!authorized)await page.locator('#shell-menu').click();
   await page.locator('#app-nav-dashboard').click();
   await assertPersistent('/dashboard');
   // Public username profile is distinct from authenticated Account.
   const openProfile=async handle=>{
    await page.evaluate(handle=>{const link=document.createElement('a');link.id='qa-public-profile-link';link.href='/profile/'+handle;link.textContent=handle;document.querySelector('#main-content > section:not([hidden])').append(link);},handle);
    await page.locator('#qa-public-profile-link').click();
    await page.waitForFunction(handle=>location.pathname.toLowerCase()===('/profile/'+handle).toLowerCase()&&document.querySelector('[data-user-profile]')?.getAttribute('aria-busy')==='false',handle);
   };
   await page.evaluate(()=>{window.__profileSettings=document.getElementById('app-settings');});
   await openProfile('agent01');await assertPersistent('/profile/Agent01');
   assert.equal(await page.locator('#user-profile-name').textContent(),'Agent01');
   assert.equal(await page.locator('meta[name="referrer"]').getAttribute('content'),'no-referrer');
   assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'),'noindex,nofollow');
   assert.equal(await page.locator('#protected,#identity,#security-panel').count(),0);
   await openProfile('Unknown');await assertPersistent('/profile/Unknown');
   assert.equal(await page.locator('#user-profile-status').textContent(),'Profile not found');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/profile/Agent01');
   await page.locator('[data-user-profile][aria-busy="false"]').waitFor({state:'attached'});
   assert.equal(await page.locator('#user-profile-name').textContent(),'Agent01');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/dashboard');
   assert.equal(await page.evaluate(()=>window.__profileSettings===document.getElementById('app-settings')),true);
   assert.equal(await page.locator('[data-user-profile]').count(),0);
   assert.equal(count(stage,'/api/account/career'),0);
   // Global search must use the final canonical competition URL, including
   // keyboard activation, without relying on a server redirect.
   await page.locator('#app-search-trigger').click();
   await page.locator('#app-search-input').fill('it-1');
   const searchResult=page.locator('#app-search-results a.app-search-result').first();
   await searchResult.waitFor({state:'visible'});
   await page.waitForFunction(()=>new URL(document.querySelector('#app-search-results a.app-search-result').href,location.href).pathname==='/competitions/it-1/standings');
   await page.locator('#app-search-input').press('Enter');
   await assertPersistent('/competitions/it-1/standings');
   assert.equal(await page.locator('#app-search-dialog').evaluate(node=>node.open),false);
   await page.waitForFunction(()=>window.fcCompetitionRoute?.get().view==='standings');
   const searchCompetitionRoot=await page.locator('#app-divisions').elementHandle();
   await page.locator('#competition-tab-fixtures').click();await assertPersistent('/competitions/it-1/fixtures');
   await page.locator('#app-search-trigger').click();
   await page.locator('#app-search-input').fill('it-1');
   await page.waitForFunction(()=>new URL(document.querySelector('#app-search-results a.app-search-result').href,location.href).pathname==='/competitions/it-1/standings');
   await page.locator('#app-search-input').press('Enter');
   await assertPersistent('/competitions/it-1/standings');
   assert.equal(await searchCompetitionRoot.evaluate(node=>node===document.getElementById('app-divisions')),true,'same competition Search keeps controller root');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/competitions/it-1/fixtures');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/competitions/it-1/standings');
   await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/dashboard');
   // A slow first document read must not overwrite the next completed route.
   let releaseSlow,markSlowDone;
   const slowGate=new Promise(resolve=>{releaseSlow=resolve});
   const slowDone=new Promise(resolve=>{markSlowDone=resolve});
   const holdTransfer=async route=>{
    if(route.request().isNavigationRequest())return route.continue();
    try{await slowGate;await route.abort()}catch{}finally{markSlowDone()}
   };
   await page.route('**/transfers',holdTransfer);
   try{
    await page.evaluate(()=>{
     for(const [id,path] of [['qa-slow-route','/transfers'],['qa-fast-route','/settings']]){
      const a=document.createElement('a');a.id=id;a.href=path;a.textContent=id;document.querySelector('#app-dashboard').prepend(a);
     }
    });
    const slowRead=page.waitForRequest(request=>new URL(request.url()).pathname==='/transfers'&&!request.isNavigationRequest(),{timeout:15000});
    await page.locator('#qa-slow-route').click();await slowRead;
    assert.equal(new URL(page.url()).pathname,'/dashboard');
    await page.locator('#qa-fast-route').click();await assertPersistent('/settings');
    releaseSlow();await slowDone;
    await assertPersistent('/settings');
    await page.goBack({waitUntil:'commit',timeout:30000});await assertPersistent('/dashboard');
   }finally{releaseSlow();await page.unroute('**/transfers',holdTransfer)}
   assert.equal(count(stage,'/api/world'),0,'persistent navigation does not remount world clock');
   assert.equal(count(stage,'/api/account/permissions'),0,'persistent navigation does not remount account/admin shell');
   assert.equal(managedRosterVisited,expectNavigationPreview,'managed-club Roster branch exercised in DEV only');
   observations.push({case:'persistent-pilot',viewport:authorized?'desktop':'mobile',sameShellNodes:true,history:true,localClub,managedRosterVisited});
   if(localClub){
     await page.evaluate(()=>window.fcNavigationPreview.reset());
     await page.waitForFunction(()=>window.fcNavigationPreview.current()===null&&
      !document.querySelector('[data-shell-context] a,[data-shell-item="roster"]'));
    }
   // A deliberately failed public document GET must fall back exactly once
   // to the native document, not leave a half-mounted shell or stale page.
   stage='persistent-fallback';
   const failTransfer=route=>route.request().isNavigationRequest()?route.continue():route.fulfill({status:503,contentType:'text/html',body:'Unavailable'});
   await page.route('**/transfers',failTransfer);
   try{
    const nativeRead=page.waitForRequest(request=>request.isNavigationRequest()&&request.frame()===page.mainFrame()&&new URL(request.url()).pathname==='/transfers',{timeout:15000});
    await page.evaluate(()=>{const a=document.createElement('a');a.id='qa-fallback-route';a.href='/transfers';a.textContent='Transfers';document.querySelector('#app-dashboard').prepend(a)});
    // Transfers also lists players: let that read start here, or a slow run counts it in the next stage.
    const playersRead=page.waitForRequest(request=>new URL(request.url()).pathname==='/api/players',{timeout:15000});
    await page.locator('#qa-fallback-route').click();await nativeRead;await playersRead;
    await page.waitForFunction(()=>location.pathname==='/transfers'&&!!document.querySelector('.fc-transfers')&&!window.__persistentNodes);
    assert.equal(fallbackEvidence.length,1,'one bounded native fallback');
    assert.match(fallbackEvidence[0],/\/dashboard \/transfers push prepare:document/);
    await ready();
    observations.push({case:'persistent-fallback',viewport:authorized?'desktop':'mobile',nativeDocument:true});
   }finally{await page.unroute('**/transfers',failTransfer)}
   if(authorized)await page.setViewportSize({width:390,height:844});
   await document('/settings','settings-same-tab',0);
   if(!authorized){
    stage='settings-local-actions';
    await page.locator('#theme-light').click();
    await page.locator('#site-language').click();
    await page.locator('#language-it').click();
    await page.waitForFunction(()=>document.documentElement.lang==='it');
    assert.equal(apiCount(stage),0,'theme/language changes use no API');
    observations.push({case:stage,totalApiGets:0,distinctApiPaths:0});

    stage='search-first';
    const catalogue=page.waitForResponse(r=>
     new URL(r.url()).pathname==='/data/divisions.json'&&r.status()===200,{timeout:15000});
    await page.locator('#app-search-trigger').click();
    await catalogue;
    assert.equal(count(stage,'/data/divisions.json'),1,'one static search catalogue');
    assert.equal(apiCount(stage),0,'search has zero API GETs');
    await page.locator('#app-search-close').click();
    await page.waitForFunction(()=>document.querySelector('#app-search-dialog')?.open===false);
    stage='search-reopen';
    await page.locator('#app-search-trigger').click();
    await page.waitForTimeout(220);
    assert.equal(count(stage,'/data/divisions.json'),0,'reopening search reuses catalogue');
    assert.equal(apiCount(stage),0,'reopened search has no API GET');
    observations.push({case:'search',initialStaticGets:1,reopenStaticGets:0,totalApiGets:0,
     distinctApiPaths:0});

    stage='world-invalidation';
    const worldRead=waitWorld();
    await page.evaluate(()=>window.dispatchEvent(new Event('fc:world-invalidated')));
    await worldRead;await ready();
    assert.equal(count(stage,'/api/world'),1,'explicit invalidation reloads world');
    assert.equal(apiCount(stage),1,'invalidation does not refetch permission hint');
    observations.push({case:stage,totalApiGets:1,distinctApiPaths:1});

    stage='settings-reload';
    const worldReadReload=waitWorld(),permissionReload=waitPermission();
    const reload=await page.reload({waitUntil:'domcontentloaded',timeout:30000});
    assert.equal(reload?.status(),200,'settings reload document');
    await worldReadReload;await permissionReload;await ready();
    assert.equal(count(stage,'/api/world'),1,'reload world');
    assert.equal(count(stage,'/api/account/permissions'),1,'reload rechecks permission');
    assert.equal(apiCount(stage),2,'reload API count');
    observations.push({case:stage,totalApiGets:2,distinctApiPaths:2});
   }
   await document('/competitions','competitions-directory',0);
   await document('/dashboard','dashboard-return-cold',0);
   stage='back';
   const worldBack=waitWorld();
   await page.goBack({waitUntil:'commit',timeout:30000});
   await page.waitForURL(url=>url.pathname==='/competitions');
   await worldBack;await ready();
   await page.waitForTimeout(200);
   const bfcache=await page.evaluate(()=>
    (window.__fcShellPageshow||[]).includes(true));
   assert.equal(count(stage,'/api/world'),1,'Back revalidates canonical world');
   assert.equal(count(stage,'/api/account/permissions'),0,'Back reuses validated UI hint');
   assert.equal(apiCount(stage),1,'Back API count');
   observations.push({case:'back',bfcacheHit:bfcache,totalApiGets:1,distinctApiPaths:1});
   if(!authorized){
    await document('/settings','settings-return',0);
    stage='profile-activation';
    const loginWorld=waitWorld();
    await page.locator('#app-nav-profile').click();
    await page.waitForURL(url=>url.pathname==='/account/login',{timeout:15000});
    await loginWorld;await ready();
    await page.waitForTimeout(150);
    assert.equal(count(stage,'/api/account/session'),0,'confirmed anonymous skips redundant session');
    assert.equal(count(stage,'/api/world'),1,'Login shell revalidates canonical public world');
    assert.equal(count(stage,'/api/account/permissions'),0,'Login does not repeat Admin hint');
    assert.equal(apiCount(stage),1,'anonymous Profile click loads Login shell world only');
    observations.push({case:stage,totalApiGets:1,distinctApiPaths:1,
     loginShellWorldGets:1,sessionGets:0});
   }
   // A direct document load is a separate control, outside the warm navigation ledger.
   stage='coefficient-directory-cold';
   const direct=await page.goto(origin+'/competitions?view=club-coefficients',{waitUntil:'domcontentloaded',timeout:30000});
   assert.equal(direct?.status(),200,'direct coefficient document');
   await page.waitForFunction(()=>document.documentElement.dataset.coefficientView==='coefficients'&&
    document.documentElement.dataset.coefficientScope==='clubs'&&
    !document.getElementById('coefficient-rankings').hidden&&document.getElementById('competition-catalogue').hidden);
   assert.equal(new URL(page.url()).searchParams.get('view'),'club-coefficients');
   observations.push({case:stage,scope:'clubs',directDocument:true});
   assert.deepEqual(errors,[],'shared-shell JS errors '+engine+' '+(authorized?'authorized':'anonymous'));
  }finally{await context.close()}
 }
 const size={world:bytes(worldPayload),permissionGranted:bytes(grants),
  permissionDenied:bytes(denial)};
 mkdirSync('int24-browser-artifacts',{recursive:true});
 writeFileSync('int24-browser-artifacts/shared-shell-734-'+engine+'.json',
  JSON.stringify({scope:'browser network, intercepted synthetic auth/world responses; no real D1',
   syntheticResponseBytes:size,observations},null,2)+'\n');
 console.log('PERF-API-02 '+engine+' shared-shell HTTP evidence: '+
  JSON.stringify({syntheticResponseBytes:size,observations}));
 return observations.length;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {webkit}=await import('playwright');
 const browser=await webkit.launch({headless:true});
 try{await verifySharedShellNetwork(browser,{engine:'webkit'})}
 finally{await browser.close()}
}
