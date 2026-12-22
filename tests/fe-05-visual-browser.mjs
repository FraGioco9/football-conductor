// FE-05: same-SHA screenshot and layout invariants, not PR-base golden approval.
// Do not commit a new golden from this output: #367 rendering changes must merge first.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import pixelmatch from 'pixelmatch';
import {PNG} from 'pngjs';
import {visualProfiles,visualOrigins,frameDrift,screenshotBudget} from './fe-05-visual-fixtures.mjs';

const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.match(head,/^[a-f\d]{40}$/);
const output='int24-browser-artifacts',results=[];
const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})});
const originFor=p=>p.site?visualOrigins.site:visualOrigins.app;
const nextFrame=async(page,selector)=>page.locator(selector).first().evaluate(el=>{
 const r=el.getBoundingClientRect(),s=getComputedStyle(el);
 return {x:r.x,y:r.y,width:r.width,height:r.height,display:s.display,visibility:s.visibility,
  fontSize:s.fontSize,fontWeight:s.fontWeight,backgroundColor:s.backgroundColor,color:s.color,borderRadius:s.borderRadius};
});
const settled=async(page,config)=>{
 await page.locator(config.ready).first().waitFor({state:'visible',timeout:12000});
 if(config.id==='international-postseason'){
  // Postseason bracket geometry changes while the official world/season read
  // is in flight. Compare loaded-to-loaded frames, never pre-hydration to
  // post-hydration. Preserve the strict frame and pixel assertions below.
  await page.waitForFunction(()=>window.fcCompetitionContext?.definition?.category==='international'&&
   !!window.fcFixtures,null,{timeout:15000});
  // Wait for the explicit standings loader state below.
  await page.waitForFunction(()=>document.documentElement.dataset.fcStandingsLoading!=='true',
   null,{timeout:15000});
 }
 if(config.path.startsWith('/account/'))await page.waitForFunction(()=>document.documentElement.dataset.accountReady==='true');
 if(config.path.startsWith('/clubs/it/'))await page.waitForFunction(()=>document.documentElement.dataset.clubReady==='true');
 await page.evaluate(async()=>{
  await document.fonts?.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 });
};
const capture=async(page,config)=>{
 await settled(page,config);
 const frame=await nextFrame(page,config.frame);
 assert.ok(frame.width>0&&frame.height>0,config.id+' frame must occupy space');
 const pixels=await page.locator(config.frame).first().screenshot({animations:'disabled',caret:'hide',scale:'css',timeout:12000});
 return {frame,pixels};
};
function checkPixels(before,after){
 const a=PNG.sync.read(before),b=PNG.sync.read(after);
 assert.deepEqual([a.width,a.height],[b.width,b.height],'Pixel dimensions changed');
 const changed=pixelmatch(a.data,b.data,null,a.width,a.height,{threshold:0.1,includeAA:false});
 const allowed=screenshotBudget(a.width,a.height);
 return {changed,allowed,width:a.width,height:a.height};
}
async function fixtureContext(config){
 const ctx=await browser.newContext({viewport:{width:config.width,height:config.height},deviceScaleFactor:1,
  colorScheme:config.theme,reducedMotion:'reduce',locale:config.language,hasTouch:config.width<=390});
 await ctx.addInitScript(({language,theme})=>{
  localStorage.setItem('football-conductor:language',language);
  localStorage.setItem('football-conductor:theme',theme);
 },config);
 // An account session is explicitly anonymous. No real credentials or remote service are used.
 await ctx.route('**/api/account/session',route=>route.fulfill({status:401,contentType:'application/json',body:'{}'}));
 await ctx.route('**/api/admin/**',route=>route.fulfill({status:401,contentType:'application/json',body:'{"error":{"code":"unauthorized"}}'}));
 await ctx.route('**/api/account/permissions',route=>route.fulfill({status:401,contentType:'application/json',body:'{}'}));
 return ctx;
}
try{
 // Mutation proof for the real PNG/pixelmatch comparator, independent of layout CSS.
 const clean=new PNG({width:10,height:10});clean.data.fill(255);
 const damaged=new PNG({width:10,height:10});damaged.data.set(clean.data);damaged.data[0]=0;damaged.data[4]=0;
 const mutation=checkPixels(PNG.sync.write(clean),PNG.sync.write(damaged));
 assert.ok(mutation.changed>mutation.allowed,'A two-pixel regression must exceed the one-pixel budget');
 for(const config of visualProfiles){
  const context=await fixtureContext(config),page=await context.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const started=performance.now(),identity={head,scenario:config.id,path:config.path,viewport:config.width+'x'+config.height,language:config.language,theme:config.theme,engine:'chromium'};
  let before;
  try{
   const response=await page.goto(originFor(config)+config.path,{waitUntil:'load',timeout:30000});
   assert.equal(response?.status(),200,JSON.stringify(identity));
   before=await capture(page,config);
   if(config.tabs===8)assert.equal(await page.locator('.app-competition-tabs [role="tab"]').count(),8,config.id+' duplicate tabs');
   if(config.tabs===5)assert.equal(await page.locator('.club-tabs a').count(),5,config.id+' duplicate club views');
   if(config.path.includes('/competitions/')){
    assert.equal(await page.locator('#app-competition-season').count(),1,config.id+' duplicate season selector');
    assert.equal(new URL(page.url()).searchParams.get('season'),'1',config.id+' incorrect viewed season');
   }
   await page.reload({waitUntil:'load',timeout:30000});
   const after=await capture(page,config),drift=frameDrift(before.frame,after.frame),diff=checkPixels(before.pixels,after.pixels);
   assert.deepEqual(drift,[],JSON.stringify({...identity,drift}));
   assert.ok(diff.changed<=diff.allowed,JSON.stringify({...identity,diff}));
   assert.deepEqual(errors,[],JSON.stringify(identity));
   results.push({...identity,status:'PASS',diff,elapsedMs:Math.round(performance.now()-started)});
  }catch(error){
   mkdirSync(output,{recursive:true});
   const name=output+'/fe-05-'+config.id;
   if(before)writeFileSync(name+'-before.png',before.pixels);
   await page.screenshot({path:name+'-failure.png',fullPage:true,animations:'disabled'}).catch(()=>{});
   const evidence={...identity,status:'FAIL',message:String(error),url:page.url()};
   writeFileSync(name+'-failure.json',JSON.stringify(evidence,null,2));
   throw new Error('FE-05 '+JSON.stringify(evidence),{cause:error});
  }finally{await context.close()}
 }
 // Hold the deferred competition controller, proving structural DOM exists before hydration.
 // The prepaint visibility guard is intentional: assert structure, not a false visible paint.
 const cold=visualProfiles.find(v=>v.id==='standings');
 const firstContext=await fixtureContext(cold),firstPage=await firstContext.newPage();
 let unblock;const held=new Promise(resolve=>{unblock=resolve});
 let requestSeen;const blocked=new Promise(resolve=>{requestSeen=resolve});
 try{
  await firstContext.route('**/assets/competition-page.js',async route=>{
   requestSeen();await held;await route.continue();
  });
  await firstPage.goto(originFor(cold)+cold.path,{waitUntil:'commit',timeout:30000});
  await blocked;
  await firstPage.locator('#competition-tab-standings').waitFor({state:'attached',timeout:12000});
  const pre=await firstPage.evaluate(()=>({tabs:document.querySelectorAll('.app-competition-tabs [role="tab"]').length,
   season:document.querySelectorAll('#app-competition-season').length,headers:document.querySelectorAll('.app-competition-header').length}));
  assert.deepEqual(pre,{tabs:8,season:1,headers:1},'First-paint structure must precede controller hydration');
  unblock();await firstPage.waitForLoadState('load',{timeout:30000});await settled(firstPage,cold);
  assert.equal(await firstPage.locator('.app-competition-tabs [role="tab"]').count(),pre.tabs);
  assert.equal(await firstPage.locator('.app-competition-header').count(),pre.headers);
  results.push({head,scenario:'static-competition-pre-hydration',status:'PASS',path:cold.path,engine:'chromium'});
 }finally{unblock();await firstContext.close()}
 // QA-05: the real History panel must be visibly painted before the deferred
 // competition controller can hydrate it. Holding the script rules out a
 // JS-driven skeleton appearing only after loading.
 {
  const historyConfig={...cold,path:'/competitions/it-1/history?season=1',width:390,height:844};
  const historyContext=await fixtureContext(historyConfig),historyPage=await historyContext.newPage();
  let release;const stalled=new Promise(resolve=>{release=resolve});
  let seen;const intercepted=new Promise(resolve=>{seen=resolve});
  try{
   await historyContext.route('**/assets/competition-page.js',async route=>{
    seen();await stalled;await route.continue();
   });
   await historyPage.goto(originFor(historyConfig)+historyConfig.path,{waitUntil:'commit',timeout:30000});
   await intercepted;
   await historyPage.locator('#competition-panel-history>.app-competition-view-skeleton').waitFor({state:'visible',timeout:12000});
   const pre=await historyPage.evaluate(()=>{
    const panel=document.querySelector('#competition-panel-history');
    const skeleton=panel?.querySelector('.app-competition-view-skeleton');
    const rect=skeleton?.getBoundingClientRect();
    return {body:getComputedStyle(document.body).visibility,view:document.documentElement.dataset.competitionView,
     panelHidden:panel?.hidden,header:document.querySelector('.app-competition-header')?.getBoundingClientRect().height||0,
     tabs:document.querySelectorAll('.app-competition-tabs [role="tab"]').length,
     skeletonWidth:rect?.width||0,skeletonHeight:rect?.height||0,temporary:document.querySelectorAll('#app-history-first-paint').length};
   });
   assert.equal(pre.body,'visible','History is not hidden behind whole-body prepaint');
   assert.equal(pre.view,'history');
   assert.equal(pre.panelHidden,false,'real History panel unhidden at parser time');
   assert.equal(pre.tabs,8,'History tabs exist before hydration');
   assert.equal(pre.temporary,0,'History never uses a short-lived duplicate shell');
   assert.ok(pre.header>0&&pre.skeletonWidth>0&&pre.skeletonHeight>0,
    'Header and History skeleton occupy visible space before controller hydration');
   // Reproduce the reported flash: global bootstrap finishes while History
   // is still unresolved. The actual skeleton must stay painted for two frames.
   // The skeleton paints while parsing; the deferred loader may not have run yet.
   await historyPage.waitForFunction(()=>Boolean(window.fcStandingsLoading),null,{timeout:12000});
   await historyPage.evaluate(async()=>{
    window.fcStandingsLoading.set('bootstrap',false);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   });
   const intermediate=await historyPage.evaluate(()=>{
    const host=document.querySelector('#competition-panel-history>.app-competition-view-skeleton');
    const box=host?.getBoundingClientRect(),style=host&&getComputedStyle(host);
    return {global:document.documentElement.dataset.fcStandingsLoading,
     history:document.documentElement.dataset.fcHistoryLoading,
     width:box?.width||0,height:box?.height||0,display:style?.display,visibility:style?.visibility};
   });
   // Other pending source tokens may legitimately keep global loading true.
   // Independent History readiness and uninterrupted visible geometry are the contract.
   assert.equal(intermediate.history,'true','History remains pending until its presenter resolves');
   assert.equal(intermediate.display,'block');
   assert.equal(intermediate.visibility,'visible');
   assert.ok(intermediate.width>0&&intermediate.height>0,'History shell remains painted after global loading drops');
   release();await historyPage.waitForLoadState('load',{timeout:30000});
   results.push({head,scenario:'qa-05-history-visible-before-hydration',status:'PASS',path:historyConfig.path,engine:'chromium'});
  }finally{release();await historyContext.close();}
 }
 // QA-05 V08: page scroll remains vertical, while History cards and archives
 // shrink inside the visible content area (no global overflow clipping).
 for(const width of [320,390,520,620]){
  const config={...cold,path:'/competitions/it-1/history?season=1',width,height:844};
  const context=await fixtureContext(config),page=await context.newPage();
  try{
   await page.goto(originFor(config)+config.path,{waitUntil:'load',timeout:30000});
   await page.waitForFunction(()=>window.fcCompetitionContext?.definition?.id==='IT-1'&&
    document.documentElement.dataset.fcHistoryLoading!=='true',null,{timeout:15000});
   const m=await page.evaluate(()=>{
    const host=document.querySelector('.fc-shell-content-scroll');
    const panel=document.querySelector('#competition-panel-history');
    const limit=panel?.getBoundingClientRect(),cards=[...(panel?.querySelectorAll('.app-competition-stat-card')||[])]
     .filter(card=>{const s=getComputedStyle(card);return s.display!=='none'&&s.visibility!=='hidden'&&card.getBoundingClientRect().width>0})
     .map(card=>{const r=card.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width}});
    const boundary=host?.getBoundingClientRect(),overflowers=[...(host?.querySelectorAll('*')||[])]
     .map(el=>({el,rect:el.getBoundingClientRect()}))
     .filter(({el,rect})=>rect.width>0&&rect.right>(boundary?.right||0)+1&&getComputedStyle(el).display!=='none')
     .sort((a,b)=>b.rect.right-a.rect.right).slice(0,12)
     .map(({el,rect})=>({tag:el.tagName,id:el.id,cls:String(el.className).slice(0,110),
       left:Math.round(rect.left),right:Math.round(rect.right),width:Math.round(rect.width)}));
    return {scrollWidth:host?.scrollWidth,clientWidth:host?.clientWidth,
      panelLeft:limit?.left,panelRight:limit?.right,overflowers,cards};
   });
   assert.ok(m.scrollWidth<=m.clientWidth+1,'History document must not scroll horizontally: '+JSON.stringify({width,m}));
   assert.ok(m.cards.every(r=>r.left>=m.panelLeft-1&&r.right<=m.panelRight+1),
    'History cards must fit their panel at '+width+': '+JSON.stringify(m));
   results.push({head,scenario:'qa-05-history-mobile-no-overflow',status:'PASS',width});
  }finally{await context.close();}
 }
 // QA-05 V06: separate one cold document from cumulative navigation requests.
 {
  const config={...cold,path:'/competitions/it-1/history?season=1',width:390,height:844};
  const context=await fixtureContext(config),page=await context.newPage();
  const reads=[];
  page.on('request',request=>{
   const path=new URL(request.url()).pathname;
   if(path==='/competitions/_shared/compact.json'||path==='/api/world')reads.push(path);
  });
  try{
   const response=await page.goto(originFor(config)+config.path,{waitUntil:'load',timeout:30000});
   assert.equal(response?.status(),200);
   await page.waitForFunction(()=>window.fcCompetitionContext?.definition?.id==='IT-1'&&
    document.documentElement.dataset.fcStandingsLoading!=='true',null,{timeout:15000});
   const compactReads=reads.filter(path=>path==='/competitions/_shared/compact.json').length;
   const worldReads=reads.filter(path=>path==='/api/world').length;
   assert.equal(compactReads,1,'one validated compact catalogue request per cold History document');
   assert.ok(worldReads<=2,'cold world reads respect the two-read reset fence');
   const before=reads.length;
   for(const view of ['stats','standings','history']){
    await page.locator('#competition-tab-'+view).click();
    await page.waitForURL(url=>url.pathname.endsWith('/'+view)&&url.searchParams.get('season')==='1');
   }
   await page.waitForFunction(()=>window.fcCompetitionRoute?.get()?.view==='history');
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.deepEqual(reads.slice(before),[],'view-only tabs must not refetch the compact catalogue or world');
   results.push({head,scenario:'qa-05-history-network-per-document',status:'PASS',compactReads,worldReads});
  }finally{await context.close();}
 }
 // One focused visual navigation test; existing SH-03/INT24 suites own season, source and stale-response semantics.
 const config=visualProfiles.find(v=>v.id==='standings'),ctx=await fixtureContext(config),page=await ctx.newPage();
 try{
  await page.goto(originFor(config)+config.path,{waitUntil:'load'});await settled(page,config);
  const tabs=page.locator('.app-competition-tabs'),initial=await nextFrame(page,config.frame);
  await page.locator('#competition-tab-fixtures').click();
  await page.waitForURL(url=>url.pathname.endsWith('/fixtures')&&url.searchParams.get('season')==='1');
  assert.equal(await page.locator('#competition-tab-fixtures').getAttribute('aria-selected'),'true');
  await page.goBack();await page.waitForURL(url=>url.pathname.endsWith('/standings')&&url.searchParams.get('season')==='1');
  assert.equal(await page.locator('#competition-tab-standings').getAttribute('aria-selected'),'true');
  await page.goForward();await page.waitForURL(url=>url.pathname.endsWith('/fixtures')&&url.searchParams.get('season')==='1');
  assert.equal(await page.locator('#competition-tab-fixtures').getAttribute('aria-selected'),'true');
  assert.equal(await tabs.count(),1,'Tabs must not be remounted twice');
  assert.ok((await nextFrame(page,config.frame)).width>=initial.width-1.5,'Tabs geometry changed after history navigation');
  results.push({head,scenario:'competition-history-navigation',status:'PASS',path:page.url(),engine:'chromium'});
 }finally{await ctx.close()}
 mkdirSync(output,{recursive:true});
 writeFileSync(output+'/fe-05-visual-results.json',JSON.stringify({head,results},null,2));
 console.log('FE-05 Chromium visual stability PASS: '+results.length+' scenarios, head '+head);
}finally{await browser.close()}

// Always exercise the match scoreboard's parser-time palette and badge geometry
// in the existing FULL browser lane, without modifying the workflow definition.
await import('./match-first-paint-browser.mjs');
