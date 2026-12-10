import assert from 'node:assert/strict';
import {PROGRESSION_KEYS} from '../assets/player-progression-model.mjs';

// D12: real browser interactions using explicitly intercepted synthetic
// public responses. Native D1 correctness and performance have separate gates.
export async function verifyPlayerProgression(browser,{engine='chromium'}={}){
 const world={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:7,seasonNumber:1,day:7,phase:'active'};
 const {schemaVersion,...wireWorld}=world;
 const vector=v=>Object.fromEntries(PROGRESSION_KEYS.map(k=>[k,v]));
 const end={...vector(60),passing:61,technique:62,dribbling:64};
 const deltas=Object.fromEntries(PROGRESSION_KEYS.map(k=>[k,end[k]-60]));
 const day=d=>({season:1,day:d});
 const stamp='2026-12-03T14:32:18.000Z';
 const event={eventRef:'p1',season:1,day:3,committedAt:stamp,changes:['passing','technique','dribbling'].map(attribute=>({attribute,before:60,after:end[attribute],delta:deltas[attribute],sources:['natural_development']}))};
 let count=0;
 for(const {width,theme,language} of [{width:1440,theme:'dark',language:'en'},{width:390,theme:'light',language:'it'}]){
  const context=await browser.newContext({viewport:{width,height:844},locale:language,hasTouch:width<500,reducedMotion:'reduce'});
  const page=await context.newPage(),requests=[],errors=[];let forceConflict=false,releaseInitial,profileReads=0;
  const initialGate=new Promise(resolve=>{releaseInitial=resolve;});
  page.on('pageerror',e=>errors.push(e.message));
  try{
   await context.addInitScript(({theme,language})=>{
    localStorage.setItem('football-conductor:language',language);localStorage.setItem('football-conductor:theme',theme);
    sessionStorage.removeItem('football-conductor:debug-enabled');
   },{theme,language});
   await page.route('**/api/world',r=>r.fulfill({json:{world}}));
   // Intercept the canonical profile URL only; the response denomination marker remains required.
   await page.route('**/api/players/7',r=>{profileReads++;return r.fulfill({headers:{'X-FC-CC-Denomination':'cc-denomination-v2'},json:{player:{id:7,display_name:'Synthetic Progression QA',first_name:'Synthetic',last_name:'QA',nationality:'ITA',age:24,primary_position:'ST',secondary_positions:[],attributes:end}}});});
   await page.route('**/api/players/7/progression*',async r=>{
    const u=new URL(r.request().url()),q=u.searchParams,view=q.get('view')??'chart',kind=view==='overview'?'last_28':q.get('period')??'season';
    assert.equal(r.request().method(),'GET');assert.equal(q.has('attributes'),false);requests.push(u.search);
    if(requests.length===1)await initialGate;
    if(forceConflict&&kind==='all_time')return r.fulfill({status:409,json:{error:{code:'stale_world'}}});
    const first=kind==='season'?0:1;
    const base={playerId:7,world:wireWorld,asOfUtc:stamp,interval:{kind,season:kind==='season'?1:null,firstDay:day(first),lastDay:day(7),fromUtc:null,toUtc:null},
     coverage:{status:'available',reason:null,start:{...day(first),atUtc:null,edge:'before_events'},end:{...day(7),atUtc:null,edge:'after_events'}}};
    return r.fulfill({json:view==='overview'?{...base,view,endAttributes:end,deltas}:{...base,view,availableSeasons:[0,1],startAttributes:vector(60),endAttributes:end,events:[event]}});
   });
   const initialRead=page.waitForRequest(r=>{const u=new URL(r.url());return u.pathname==='/api/players/7/progression'&&u.search==='?period=last_28'&&r.method()==='GET';});
   const response=await page.goto('http://app.localhost:2000/players/7?view=progression&period=last_28&attributes=passing',{waitUntil:'domcontentloaded'});
   // Prove the fixture actually reached the held HTTP read before checking loading.
   await initialRead;
   assert.equal(response?.status(),200);
   const panel=page.locator('[data-detail-progression]'),plot=panel.locator('.app-progression-plot');
   const table=panel.locator('.app-progression-attributes-panel');
   // The intercepted request is held open: wait for the actual mounted
   // loading view, not a transient pre-hydration shell.
   await page.waitForFunction(()=>document.querySelector('[data-detail-progression] .app-progression-legend[tabindex="0"]')!==null);
   assert.equal(await table.locator('.app-progression-attribute[aria-pressed="true"]').count(),0);
   assert.equal(await table.locator('.app-progression-group-toggle[aria-pressed="true"],.app-progression-group-toggle[aria-pressed="mixed"]').count(),0);
   assert.equal(await table.locator('.app-progression-attribute:disabled').count(),20);
   assert.equal(await panel.locator('.app-progression-legend-item').count(),0);
   assert.equal(await table.locator('.app-progression-attribute-metric').count(),0);
   assert.equal(await panel.getAttribute('aria-busy'),'true');
   assert.equal(await panel.locator('.app-progression-frame').isVisible(),true,'Keep the chart footprint during a read');
   assert.equal(await plot.locator('svg').count(),0,'No chart data before coverage is verified');
   const pendingChart=await panel.locator('.app-progression-frame').boundingBox();
   assert.ok(pendingChart&&pendingChart.height>200);
   assert.equal(await panel.locator('.app-progression-message').isVisible(),false,'No visible loading message');
   assert.equal(await table.getAttribute('data-loading'),'true');
   assert.equal(await table.locator('.app-progression-attribute-name').count(),20);
   assert.equal(await table.locator('.app-progression-attribute-arrow .app-skeleton-bar').count(),20);
   assert.equal(await table.locator('[data-progression-end]').count(),0);
   assert.equal(await table.locator('.app-progression-attribute-arrow svg').count(),0);
   const loadingHeights=await table.locator('.app-progression-attribute').evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().height));
   const loadingTableHeight=(await table.boundingBox()).height;
   releaseInitial();
   await plot.locator('.app-progression-series').first().waitFor({state:'visible',timeout:15000});
   assert.equal(await table.getAttribute('data-loading'),'false');
   const readyChart=await panel.locator('.app-progression-frame').boundingBox();
   assert.ok(readyChart&&['x','y','width','height'].every(key=>Math.abs(pendingChart[key]-readyChart[key])<=1),'Chart footprint stays fixed on hydration');
   assert.deepEqual(await table.locator('.app-progression-attribute').evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().height)),loadingHeights);
   assert.ok(Math.abs((await table.boundingBox()).height-loadingTableHeight)<=1);
   assert.equal(await table.locator('.app-progression-attribute-skeleton').count(),0);
   assert.equal(await plot.locator('.app-progression-series').count(),1);
   const attributeLayout=await panel.locator('.app-progression-attributes-panel').evaluate(e=>{
    const groups=e.querySelector('.app-progression-groups'),first=groups.firstElementChild,rows=[...first.querySelectorAll('.app-progression-attribute')].map(n=>n.getBoundingClientRect());
    const others=[...groups.children].slice(1).map(g=>g.querySelector('.app-progression-attribute').getBoundingClientRect());
    const width=e.clientWidth-parseFloat(getComputedStyle(e).paddingLeft)-parseFloat(getComputedStyle(e).paddingRight);
    return {width,height:e.getBoundingClientRect().height,rows:rows.map(r=>({x:r.x,y:r.y,h:r.height})),otherY:others.map(r=>r.y),columns:getComputedStyle(groups).gridTemplateColumns.split(' ').length,count:e.querySelectorAll('.app-progression-attribute').length};
   });
   assert.equal(attributeLayout.count,20);
   const passingRow=panel.locator('[data-progression-attribute="passing"]');
   assert.equal(await passingRow.locator('[data-progression-end]').innerText(),'61');
   assert.equal(await passingRow.locator('[data-progression-gain]').innerText(),'(+1)');
   assert.equal(await passingRow.locator('.app-progression-attribute-arrow').getAttribute('data-band'),'low');
   assert.equal(await panel.locator('.app-progression-attribute-metric').count(),1);
   assert.equal(await panel.locator('.app-progression-attribute-arrow svg').count(),3);
   assert.equal(await panel.locator('[data-progression-attribute="technique"] .app-progression-attribute-arrow').getAttribute('data-band'),'medium');
   assert.equal(await panel.locator('[data-progression-attribute="dribbling"] .app-progression-attribute-arrow').getAttribute('data-band'),'high');
   assert.equal(await panel.locator('[data-progression-attribute="dribbling"] [data-progression-end]').count(),0);
   for(const selector of ['.app-progression-frame','.app-progression-attributes-panel']){
    const padding=await panel.locator(selector).evaluate(e=>{const s=getComputedStyle(e);return [s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft];});
    assert.deepEqual(padding,['12px','12px','12px','12px'],selector+' equal panel padding');
   }
   if(attributeLayout.width>=800){
    assert.equal(attributeLayout.columns,5);
    assert.ok(attributeLayout.height<=260,JSON.stringify(attributeLayout));
    assert.ok(Math.abs(attributeLayout.rows[0].y-attributeLayout.rows[4].y)<=1);
    assert.ok(attributeLayout.rows[4].x>attributeLayout.rows[0].x);
    assert.ok(attributeLayout.otherY.every(y=>Math.abs(y-attributeLayout.rows[0].y)<=1));
   }
   assert.deepEqual(await plot.locator('.app-progression-grid-x + text').allTextContents(),['1','2','3','4','5','6','7']);
   const path=await plot.locator('[data-progression-series="passing"]').getAttribute('d');
   assert.equal((path.match(/[ML]/g)||[]).length,3,'baseline, after-event value, final boundary — no step vertex');
   assert.deepEqual(requests,['?period=last_28']);
   const bounds=await plot.boundingBox();assert.ok(bounds&&bounds.height>200);
   const initialPlotOffset=await plot.evaluate(e=>e.getBoundingClientRect().top-e.closest('[data-detail-progression]').getBoundingClientRect().top);
   await panel.locator('[data-progression-attribute="technique"]').click();
   await page.waitForFunction(()=>document.querySelectorAll('.app-progression-series').length===2);
   assert.equal(requests.length,1,'local selection must not read API');
   assert.equal(await plot.locator('.is-muted').count(),0,'initial selection does not dim other attributes');
   const techniqueRow=panel.locator('[data-progression-attribute="technique"]');
   assert.equal(await techniqueRow.locator('[data-progression-end]').innerText(),'62');
   assert.equal(await techniqueRow.locator('[data-progression-gain]').innerText(),'(+2)');
   assert.equal(await techniqueRow.locator('.app-progression-attribute-arrow').getAttribute('data-band'),'medium');
   if(width>=500){
    // The click replaced the DOM row. Real mouse movement within that same
    // logical button (including its child nodes) must not restart inspection.
    const row=await techniqueRow.boundingBox();assert.ok(row);
    await page.mouse.move(row.x+row.width/2+1,row.y+row.height/2);
    assert.equal(await plot.locator('.is-muted,.is-highlighted').count(),0,'one-pixel move after selection stays neutral');
    await page.mouse.move(row.x+12,row.y+row.height/2);
    assert.equal(await plot.locator('.is-muted,.is-highlighted').count(),0,'moving across row children stays neutral');
    await passingRow.hover();
    await page.waitForFunction(()=>document.querySelector('[data-progression-series="technique"]')?.classList.contains('is-muted'));
    await techniqueRow.hover();
    await page.waitForFunction(()=>document.querySelector('[data-progression-series="passing"]')?.classList.contains('is-muted'));
    assert.equal(await plot.locator('[data-progression-series="technique"].is-highlighted').count(),1,'re-entry restores hover');
    await techniqueRow.locator('xpath=..').locator('.app-progression-group-toggle').hover();
    assert.equal(await plot.locator('.is-muted,.is-highlighted').count(),0,'exit clears inspection');
   }
   const chip=panel.locator('[data-progression-legend-key="passing"]');
   const techniqueSeries=plot.locator('[data-progression-series="technique"]');
   const expectMuted=async muted=>{
    await page.waitForFunction(expected=>document.querySelector('[data-detail-progression] [data-progression-series="technique"]')?.classList.contains('is-muted')===expected,muted);
    assert.equal(await techniqueSeries.evaluate(e=>e.classList.contains('is-muted')),muted);
   };
   await chip.focus();
   await expectMuted(true);
   assert.equal(await chip.evaluate(e=>document.activeElement===e),true);
   // A layout-only pointer exit from a different selected row must not
   // cancel the focused legend inspection.
   await techniqueRow.dispatchEvent('pointerleave',{pointerType:'mouse'});
   await expectMuted(true);
   // Exercise actual ResizeObserver redraws, not just class toggles on
   // existing SVG nodes. Keyboard inspection must survive both redraws.
   const resizePlot=async width=>{
    const previous=await plot.locator('.app-progression-svg').elementHandle();
    try{
     await plot.evaluate((e,value)=>{e.style.width=value;},width);
     await page.waitForFunction(svg=>!svg.isConnected,previous);
     await expectMuted(true);
     assert.equal(await chip.evaluate(e=>document.activeElement===e),true);
    }finally{await previous.dispose();}
   };
   await resizePlot('calc(100% - 16px)');
   await resizePlot('');
   await chip.blur();await expectMuted(false);
   assert.equal(new URL(page.url()).searchParams.get('attributes'),'passing,technique');
   assert.equal(await plot.locator('[data-progression-point="start"]').count(),2);
   assert.equal(await plot.locator('[data-progression-point="end"]').count(),2);
   await plot.focus();await plot.press('Home');await plot.press('Enter');
   const tip=panel.locator('.app-progression-tooltip');
   await tip.waitFor({state:'visible'});
   assert.equal(await tip.getAttribute('data-open'),'true');
   const coincidentTitles=await tip.locator('.app-progression-tip-title').allTextContents();
   assert.equal(coincidentTitles.length,2);
   assert.ok(coincidentTitles.every(title=>/: 60$/.test(title)));
   assert.equal(await panel.locator('.app-progression-tooltip').count(),1);
   assert.equal(await plot.locator('.is-inspected[data-progression-point="start"]').count(),2);
   assert.equal(await tip.locator('.app-progression-tip-time').first().isVisible(),false);
   assert.equal(await tip.locator('.app-progression-tip-date').count(),0);
   // Keyboard inspection replaces the tooltip entries. Wait for the new
   // visible, accessible entry and the corresponding inspected SVG point,
   // not the old card or an intermediate paint of the replacement.
   const expectInspectedTitle=async(key,kind,title)=>{
    const inspected=plot.locator('[data-progression-point="'+kind+'"][data-progression-attribute-key="'+key+'"].is-inspected');
    const entry=tip.locator('.app-progression-tip-title').filter({hasText:title});
    await inspected.waitFor({state:'visible'});
    await entry.waitFor({state:'visible'});
    await page.waitForFunction(({source,flags})=>{
     const card=document.querySelector('[data-detail-progression] .app-progression-tooltip');
     return card?.dataset.open==='true'&&card.getAttribute('aria-hidden')==='false'&&
      [...card.querySelectorAll('.app-progression-tip-title')].some(el=>getComputedStyle(el).visibility==='visible'&&new RegExp(source,flags).test(el.innerText));
    },{source:title.source,flags:title.flags});
    assert.equal(await tip.getAttribute('aria-hidden'),'false');
    assert.match(await entry.innerText(),title);
   };
   await plot.press('ArrowRight');
   await expectInspectedTitle('passing','event',/61 \(\+1\)/);
   assert.match(await tip.locator('.app-progression-tip-time').innerText(),/^03\/12\/2026, \d{2}:\d{2}:\d{2}$/);
   assert.ok(await tip.locator('.app-progression-tip-sources').innerText());
   const card=await tip.boundingBox(),chartFrame=await panel.locator('.app-progression-frame').boundingBox();
   assert.ok(card&&chartFrame&&card.width<=229&&card.x>=0&&card.x+card.width<=width+2);
   assert.ok(card.x>=chartFrame.x&&card.x+card.width<=chartFrame.x+chartFrame.width+1&&card.y>=chartFrame.y&&card.y+card.height<=chartFrame.y+chartFrame.height+1,'tooltip overlays chart in foreground');
   assert.equal(await tip.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
   const paint=await tip.evaluate(e=>{
    const frame=e.closest('.app-progression-frame'),plot=frame.querySelector('.app-progression-plot'),style=getComputedStyle(e);
    const background=style.backgroundColor,frameBackground=getComputedStyle(frame).backgroundColor;
    const rect=e.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
    let above=null;
    // Temporarily enable hit testing only to verify actual paint ordering.
    // The production card remains passive.
    if(x>=0&&x<innerWidth&&y>=0&&y<innerHeight){
     const old=e.style.pointerEvents;
     try{e.style.pointerEvents='auto';const stack=document.elementsFromPoint(x,y);above=stack.includes(e)&&stack.includes(plot)&&stack.indexOf(e)<stack.indexOf(plot);}
     finally{e.style.pointerEvents=old;}
    }
    return {background,frameBackground,opacity:style.opacity,tipZ:Number(style.zIndex),plotZ:Number(getComputedStyle(plot).zIndex),above};
   });
   assert.equal(paint.background,paint.frameBackground,'opaque site surface, not transparent');
   assert.match(paint.background,/^rgb\(\d+,\s*\d+,\s*\d+\)$/);
   assert.equal(paint.opacity,'1');assert.ok(paint.tipZ>paint.plotZ);
   if(paint.above!==null)assert.equal(paint.above,true,'actual paint order above whole plot');
   const tipPlot=await plot.boundingBox();assert.ok(tipPlot&&Math.abs(tipPlot.height-bounds.height)<=1,'tooltip does not resize plot');
   assert.equal(await tip.locator('button').count(),0);
   await plot.press('ArrowRight');await expectInspectedTitle('technique','event',/62 \(\+2\)/);
   await plot.press('End');await expectInspectedTitle('technique','end',/: 62$/);
   await plot.press('Escape');
   await tip.waitFor({state:'hidden'});
   assert.equal(await tip.getAttribute('aria-hidden'),'true');
   // The topmost of two coincident hit targets exposes both observations.
   const sharedHit=plot.locator('[data-progression-hit="start"]').last();
   if(width<500)await sharedHit.tap();else await sharedHit.click();
   await tip.waitFor({state:'visible'});
   assert.deepEqual(await tip.locator('.app-progression-tip-title').allTextContents(),coincidentTitles);
   if(width<500)await sharedHit.tap();else await sharedHit.click();
   await tip.waitFor({state:'hidden'});
   await page.emulateMedia({reducedMotion:'no-preference'});
   await plot.press('Home');
   assert.ok(await tip.evaluate(e=>getComputedStyle(e).transitionDuration.split(',').some(s=>parseFloat(s)>0)),'normal motion uses tooltip transition');
   await plot.press('Escape');await tip.waitFor({state:'hidden'});
   await page.emulateMedia({reducedMotion:'reduce'});
   const periodPicker=panel.locator('[data-progression-filter="period"]'),seasonPicker=panel.locator('[data-progression-filter="season"]');
   const trigger=periodPicker.getByRole('combobox'),menu=periodPicker.locator('[role="listbox"]');
   const choosePeriod=async value=>{await trigger.click();await menu.locator('[data-menu-value="'+value+'"]').click();};
   assert.equal(await panel.locator('.app-progression-controls select').count(),0);
   assert.equal(await seasonPicker.locator('.language-trigger').isDisabled(),true);
   assert.equal(await seasonPicker.isVisible(),false);
   const singleWidth=(await trigger.boundingBox()).width;
   const controlSize=await trigger.boundingBox();assert.ok(controlSize&&Math.abs(controlSize.height-44)<=1);
   await trigger.focus();await trigger.press('ArrowDown');await menu.waitFor({state:'visible'});
   assert.equal(await trigger.getAttribute('aria-expanded'),'true');
   assert.equal(await menu.locator('[aria-selected="true"]').getAttribute('data-menu-value'),'last_28');
   const selectedPeriod=menu.locator('[aria-selected="true"]');
   // Inspect the actual focused option, with a stable identity across
   // focus transfer. Require a painted inset outline, not only its offset.
   const expectOptionFocus=async option=>{
    await page.waitForFunction(value=>{
     const el=document.querySelector('[data-progression-filter="period"] [data-menu-value="'+value+'"]');
     if(!el||document.activeElement!==el)return false;
     const s=getComputedStyle(el);
     return s.outlineOffset==='-2px'&&s.outlineStyle==='solid'&&s.outlineWidth==='2px'&&
      s.outlineColor!=='transparent'&&s.outlineColor!=='rgba(0, 0, 0, 0)';
    },await option.getAttribute('data-menu-value'));
    assert.equal(await option.evaluate(e=>document.activeElement===e),true);
    assert.equal(await option.evaluate(e=>getComputedStyle(e).outlineOffset),'-2px');
   };
   await expectOptionFocus(selectedPeriod);
   await page.keyboard.press('ArrowDown');
   assert.equal(await selectedPeriod.getAttribute('aria-selected'),'true','keyboard navigation does not change committed selection');
   const activeOption=menu.locator('[data-menu-value="last_24h"]');
   assert.equal(await activeOption.getAttribute('aria-selected'),'false');
   await expectOptionFocus(activeOption);
   await activeOption.press('Escape');
   assert.equal(await trigger.getAttribute('aria-expanded'),'false');
   assert.equal(await menu.isVisible(),false);
   assert.equal(await trigger.evaluate(e=>document.activeElement===e),true);
   if(width<500){
    await trigger.tap();await menu.waitFor({state:'visible'});
    await trigger.tap();await menu.waitFor({state:'hidden'});
    await trigger.tap();await menu.waitFor({state:'visible'});
    await panel.locator('.app-progression-actions strong').tap();await menu.waitFor({state:'hidden'});
    assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    await trigger.tap();await menu.waitFor({state:'visible'});
    await selectedPeriod.tap();await menu.waitFor({state:'hidden'});
    assert.equal(requests.length,1,'dismissal and same-value tap do not read');
   }
   await plot.press('Home');
   await choosePeriod('last_7');
   await page.waitForFunction(()=>document.querySelector('[data-detail-progression]')?.getAttribute('aria-busy')==='false');
   await plot.locator('[data-progression-hit]').first().dispatchEvent('pointerenter',{pointerType:'mouse'});
   assert.equal(await tip.getAttribute('data-open'),'false','layout-driven pointerenter must not reopen tooltip');
   assert.equal(await tip.isVisible(),false);
   if(width>=500){
    const hit=plot.locator('[data-progression-hit="event"][data-progression-attribute-key="passing"]').first();
    await hit.hover();await tip.waitFor({state:'visible'});
    await page.waitForTimeout(220);
    assert.equal(await tip.getAttribute('data-open'),'true','stationary hover remains open');
    await trigger.hover();await tip.waitFor({state:'hidden'});
   }
   assert.deepEqual(requests,['?period=last_28','?period=last_7']);
   await page.goBack();
   await page.waitForFunction(()=>document.querySelector('[data-detail-progression]')?.getAttribute('aria-busy')==='false'&&new URLSearchParams(location.search).get('period')==='last_28');
   assert.equal(requests.length,2,'Back reuses matching world cache');
   assert.equal(await plot.locator('.app-progression-series').count(),2);
   const nextBounds=await plot.boundingBox();assert.ok(Math.abs(nextBounds.height-bounds.height)<=1);
   await page.locator('[data-detail-view="overview"]').click();
   const arrow=page.locator('[data-progression-arrow="dribbling"] button');
   await arrow.waitFor({state:'visible',timeout:15000});
   assert.equal(await arrow.getAttribute('data-band'),'high');
   assert.equal(await page.locator('[data-progression-arrow="passing"] button').getAttribute('data-band'),'low');
   assert.equal(await page.locator('[data-progression-arrow="technique"] button').getAttribute('data-band'),'medium');
   assert.equal(await page.locator('[data-progression-arrow="vision"] button').count(),0);
   assert.equal(requests.length,2,'verified Last 28 chart should supply Overview without another progression request');
   assert.equal(profileReads,1,'Progression to Overview must reuse the existing public player profile');
   await arrow.dispatchEvent('pointerenter',{pointerType:'mouse'});
   assert.equal(await page.locator('#player-progression-overview-tooltip').getAttribute('data-open'),'false');
   if(width>=500){await arrow.hover();await page.locator('#player-progression-overview-tooltip').waitFor({state:'visible'});await page.waitForTimeout(220);assert.equal(await page.locator('#player-progression-overview-tooltip').innerText(),'+4');}
   await arrow.click();assert.match(await arrow.getAttribute('aria-label'),/60 → 64 \(\+4\)/);
   const overviewTip=page.locator('#player-progression-overview-tooltip');
   await overviewTip.waitFor({state:'visible'});
   assert.equal(await overviewTip.innerText(),'+4');
   assert.equal(await overviewTip.evaluate(e=>getComputedStyle(e).fontSize),'16px');
   // Reproduce a delayed geometry notification after click/focus.
   await page.evaluate(()=>{
    document.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
   });
   assert.equal(await overviewTip.getAttribute('data-open'),'true');
   assert.equal(await overviewTip.getAttribute('aria-hidden'),'false');
   assert.equal(await arrow.getAttribute('aria-describedby'),'player-progression-overview-tooltip');
   await arrow.press('Escape');await overviewTip.waitFor({state:'hidden'});
   assert.equal(await overviewTip.getAttribute('aria-hidden'),'true');
   assert.equal(await arrow.getAttribute('aria-describedby'),null);
   const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
   assert.ok(geometry.scroll<=geometry.width+2,JSON.stringify(geometry));
   await page.locator('[data-detail-view="progression"]').click();
   await plot.locator('.app-progression-series').first().waitFor({state:'visible',timeout:15000});
   assert.equal(new URL(page.url()).searchParams.get('attributes'),'passing,technique');
   forceConflict=true;
   const beforeConflict=requests.length;
   await choosePeriod('all_time');
   const retry=panel.locator('.app-progression-message button');
   await retry.waitFor({state:'visible',timeout:15000});
   assert.deepEqual(requests.slice(beforeConflict),['?period=all_time','?period=all_time'],'one bounded retry after 409');
   forceConflict=false;await retry.click();
   await plot.locator('.app-progression-series').first().waitFor({state:'visible',timeout:15000});
   assert.equal(requests.length,beforeConflict+3,'explicit retry only');
   await choosePeriod('season');
   await page.waitForFunction(()=>document.querySelector('[data-detail-progression]')?.getAttribute('aria-busy')==='false');
   const seasonTrigger=seasonPicker.getByRole('combobox');await seasonTrigger.waitFor({state:'visible'});
   const seasonBounds=await seasonTrigger.boundingBox(),periodBounds=await trigger.boundingBox(),finalPlot=await plot.boundingBox();
   assert.ok(seasonBounds&&periodBounds&&finalPlot);
   assert.ok(Math.abs(seasonBounds.y-periodBounds.y)<=1&&Math.abs(seasonBounds.height-periodBounds.height)<=1);
   assert.ok(Math.abs(singleWidth-(seasonBounds.width+periodBounds.width+8))<=2,'equal combined time-control width');
   const finalPlotOffset=await plot.evaluate(e=>e.getBoundingClientRect().top-e.closest('[data-detail-progression]').getBoundingClientRect().top);
   assert.ok(Math.abs(finalPlotOffset-initialPlotOffset)<=2&&Math.abs(finalPlot.height-bounds.height)<=1,'period changes preserve chart geometry');
   await seasonTrigger.click();const seasonMenu=seasonPicker.getByRole('listbox');await seasonMenu.waitFor({state:'visible'});
   const menuBounds=await seasonMenu.boundingBox();assert.ok(menuBounds&&menuBounds.x>=0&&menuBounds.x+menuBounds.width<=width+2,'dropdown stays in viewport');
   assert.equal(await seasonMenu.locator('[data-menu-value=""]').count(),0);
   assert.equal(await seasonMenu.locator('[data-menu-value="0"]').count(),0);
   assert.equal(await seasonMenu.locator('[data-menu-value="1"]').innerText(),'1');
   assert.equal(await seasonMenu.locator('[data-menu-value="1"]').getAttribute('aria-selected'),'true');
   assert.equal((await seasonTrigger.locator('[data-progression-value]').innerText()).trim(),'1');
   const alignment=await seasonTrigger.evaluate(el=>{const s=el.querySelector('[data-progression-value]'),icon=el.querySelector('.language-chevron'),a=s.getBoundingClientRect(),b=icon.getBoundingClientRect();return {text:getComputedStyle(s).textAlign,vertical:Math.abs(a.top+a.height/2-b.top-b.height/2)};});
   assert.equal(alignment.text,'center');assert.ok(alignment.vertical<=1);
   const centers=await seasonPicker.evaluate(el=>{
    const trigger=el.querySelector('[data-progression-value]'),option=el.querySelector('[data-menu-value="1"]');
    const center=node=>{const r=document.createRange();r.selectNodeContents(node);const b=r.getBoundingClientRect();return b.left+b.width/2;};
    return {delta:Math.abs(center(trigger)-center(option)),triggerFont:getComputedStyle(trigger).fontSize,optionFont:getComputedStyle(option).fontSize};
   });
   assert.ok(centers.delta<=1.5,JSON.stringify(centers));
   assert.equal(centers.triggerFont,centers.optionFont);
   const highlightGeometry=await seasonMenu.evaluate(menu=>{
    const option=menu.querySelector('[aria-selected="true"]'),m=menu.getBoundingClientRect(),o=option.getBoundingClientRect(),s=getComputedStyle(option);
    return {left:o.left-m.left,right:m.right-o.right,top:o.top-m.top,radius:parseFloat(s.borderTopLeftRadius),bg:s.backgroundColor,padding:getComputedStyle(menu).paddingInlineStart};
   });
   assert.equal(highlightGeometry.padding,'5px');
   assert.ok(highlightGeometry.left>=5&&highlightGeometry.right>=5&&highlightGeometry.top>=5,JSON.stringify(highlightGeometry));
   assert.ok(highlightGeometry.radius>0);
   assert.notEqual(highlightGeometry.bg,'rgba(0, 0, 0, 0)');
   const beforeDefault=requests.length;
   if(width<500){
    await seasonTrigger.tap();await seasonMenu.waitFor({state:'hidden'});
    await seasonTrigger.tap();await seasonMenu.waitFor({state:'visible'});
    await trigger.tap();await seasonMenu.waitFor({state:'hidden'});await menu.waitFor({state:'visible'});
    await trigger.tap();await menu.waitFor({state:'hidden'});
    await seasonTrigger.tap();await seasonMenu.waitFor({state:'visible'});
    await seasonMenu.locator('[data-menu-value="1"]').tap();
   }else await seasonMenu.locator('[data-menu-value="1"]').click();
   assert.equal(new URL(page.url()).searchParams.has('season'),false);
   assert.equal(requests.length,beforeDefault,'selecting visible default does not read again');
   const selectAll=panel.locator('[data-progression-action="all"]'),clearAll=panel.locator('[data-progression-action="clear"]');
   assert.equal(await selectAll.isEnabled(),true);
   assert.equal(await clearAll.isVisible(),false);
   const actionHeadingSize=()=>panel.locator('.app-progression-actions strong').evaluate(heading=>{
    const probe=document.createElement('span');probe.style.fontSize='var(--fc-text-panel-heading)';heading.append(probe);
    const actual=getComputedStyle(heading).fontSize,expected=getComputedStyle(probe).fontSize;probe.remove();
    return {actual,expected};
   });
   const headingSize=await actionHeadingSize();assert.equal(headingSize.actual,headingSize.expected,'standard panel heading size');
   const actionRowGeometry=()=>panel.locator('.app-progression-actions').evaluate(bar=>{
    const nodes=[bar.querySelector('strong'),...bar.querySelectorAll('[data-progression-action="key"],[data-progression-action="supporting"]'),bar.querySelector('.app-progression-bulk')];
    const rects=nodes.map(n=>n.getBoundingClientRect()),bounds=bar.getBoundingClientRect();
    return {singleRow:rects.every(r=>Math.abs((r.top+r.bottom)/2-(rects[0].top+rects[0].bottom)/2)<=1),fits:rects.every((r,i)=>r.left>=bounds.left-1&&r.right<=bounds.right+1&&(!i||r.left>=rects[i-1].right-1)),nowrap:getComputedStyle(bar).flexWrap==='nowrap'};
   });
   assert.deepEqual(await actionRowGeometry(),{singleRow:true,fits:true,nowrap:true});
   if(width<500){
    const viewport=page.viewportSize();
    await page.setViewportSize({...viewport,width:320});
    const narrowHeading=await actionHeadingSize();assert.equal(narrowHeading.actual,narrowHeading.expected,'mobile heading retains standard size');
    assert.deepEqual(await actionRowGeometry(),{singleRow:true,fits:true,nowrap:true});
    await page.setViewportSize(viewport);
   }
   const bulkRect=await selectAll.boundingBox();
   const actionStyle=await selectAll.evaluate(e=>{const s=getComputedStyle(e);return {border:s.borderTopWidth,background:s.backgroundColor};});
   assert.equal(actionStyle.border,'0px');assert.match(actionStyle.background,/^(?:transparent|rgba\(0, 0, 0, 0\))$/);
   const keyFilter=panel.locator('[data-progression-action="key"]'),supportFilter=panel.locator('[data-progression-action="supporting"]');
   const selectedAttributes=()=>panel.locator('.app-progression-attribute[aria-pressed="true"]').evaluateAll(rows=>rows.map(r=>r.dataset.progressionAttribute).sort());
   const beforeTiers=requests.length;
   assert.deepEqual(await selectedAttributes(),['passing','technique']);
   assert.equal(await supportFilter.getAttribute('aria-pressed'),'mixed');
   await keyFilter.click();
   assert.deepEqual(await selectedAttributes(),['composure','heading','passing','positioning','shooting','technique']);
   assert.equal(await keyFilter.getAttribute('aria-pressed'),'true');
   await supportFilter.click();
   const combined=['agility','composure','heading','passing','positioning','shooting','speed','strength','technique'];
   assert.deepEqual(await selectedAttributes(),combined);
   assert.equal(await keyFilter.getAttribute('aria-pressed'),'true');
   assert.equal(await supportFilter.getAttribute('aria-pressed'),'true');
   assert.equal(await plot.locator('.app-progression-series').count(),combined.length);
   assert.deepEqual(new URL(page.url()).searchParams.get('attributes').split(',').sort(),combined);
   await keyFilter.click();
   assert.deepEqual(await selectedAttributes(),['agility','passing','speed','strength','technique']);
   assert.equal(await keyFilter.getAttribute('aria-pressed'),'false');
   assert.equal(await supportFilter.getAttribute('aria-pressed'),'true');
   await supportFilter.click();
   assert.deepEqual(await selectedAttributes(),['passing']);
   assert.equal(await supportFilter.getAttribute('aria-pressed'),'false');
   assert.equal(requests.length,beforeTiers,'tier toggles are presentation-only');
   await selectAll.click();
   await clearAll.waitFor({state:'visible'});
   await selectAll.waitFor({state:'hidden'});
   assert.equal(await panel.locator('.app-progression-attribute[aria-pressed="true"]').count(),20);
   assert.equal(await selectAll.evaluate(e=>e.hidden&&getComputedStyle(e).display==='none'),true);
   assert.equal(await clearAll.isEnabled(),true);
   const clearRect=await clearAll.boundingBox();assert.ok(Math.abs(clearRect.width-bulkRect.width)<=1);
   assert.deepEqual(await actionRowGeometry(),{singleRow:true,fits:true,nowrap:true});
   await clearAll.click();
   await selectAll.waitFor({state:'visible'});
   await clearAll.waitFor({state:'hidden'});
   assert.equal(await clearAll.evaluate(e=>e.hidden&&getComputedStyle(e).display==='none'),true);
   assert.equal(await panel.locator('.app-progression-attribute[aria-pressed="true"]').count(),0);
   await selectAll.click();
   await clearAll.waitFor({state:'visible'});
   assert.equal(await panel.locator('.app-progression-attribute[aria-pressed="true"]').count(),20);
   assert.equal(await panel.locator('.app-progression-attribute-metric').count(),20);
   const visionRow=panel.locator('[data-progression-attribute="vision"]');
   assert.equal(await visionRow.locator('[data-progression-gain]').innerText(),'(0)');
   assert.equal(await visionRow.locator('.app-progression-attribute-arrow svg').count(),0);
   assert.equal(await panel.locator('[data-progression-attribute="dribbling"] .app-progression-attribute-arrow').getAttribute('data-band'),'high');
   const legend=panel.locator('.app-progression-legend'),legendWrap=panel.locator('.app-progression-legend-wrap');
   assert.equal(await panel.locator('.app-progression-legend-scroll').count(),0);
   assert.equal(await legend.evaluate(e=>getComputedStyle(e).scrollbarWidth),'none');
   await legend.focus();await legend.press('Home');
   assert.equal(await legendWrap.getAttribute('data-fade-left'),'false');
   assert.equal(await legendWrap.getAttribute('data-fade-right'),'true');
   await legend.press('End');
   assert.equal(await legendWrap.getAttribute('data-fade-left'),'true');
   assert.equal(await legendWrap.getAttribute('data-fade-right'),'false');
   assert.equal(await panel.locator('.app-progression-attribute[title]').count(),0,'no native attribute tooltip');
   const stableScroll=await panel.evaluate(host=>{
    const legend=host.querySelector('.app-progression-legend'),row=host.querySelector('[data-progression-attribute="passing"]');
    row.scrollIntoView({block:'center',inline:'nearest'});
    const ancestors=[];for(let el=host.parentElement;el;el=el.parentElement)if(el.scrollHeight>el.clientHeight)ancestors.push(el);
    if(!ancestors.includes(document.scrollingElement))ancestors.push(document.scrollingElement);
    const top=()=>ancestors.map(el=>el.scrollTop);
    legend.scrollLeft=Math.floor((legend.scrollWidth-legend.clientWidth)/2);
    row.focus({preventScroll:true});
    const before=top(),offset=legend.scrollLeft;
    row.click();
    const after=top(),next=host.querySelector('[data-progression-attribute="passing"]');
    const deselected=next.getAttribute('aria-pressed')==='false',focused=document.activeElement===next;
    const expected=Math.min(offset,Math.max(0,legend.scrollWidth-legend.clientWidth)),afterOffset=legend.scrollLeft;
    next.click();
    return {before,after,restored:top(),offset,expected,afterOffset,finalOffset:legend.scrollLeft,deselected,focused,selected:host.querySelector('[data-progression-attribute="passing"]').getAttribute('aria-pressed')==='true'};
   });
   assert.deepEqual(stableScroll.after,stableScroll.before);
   assert.deepEqual(stableScroll.restored,stableScroll.before);
   assert.ok(stableScroll.offset>0);
   assert.ok(Math.abs(stableScroll.afterOffset-stableScroll.expected)<=1);
   assert.ok(Math.abs(stableScroll.finalOffset-stableScroll.afterOffset)<=1);
   assert.ok(stableScroll.deselected&&stableScroll.focused&&stableScroll.selected);
   const finalGeometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
   assert.ok(finalGeometry.scroll<=finalGeometry.width+2,JSON.stringify(finalGeometry));
   // Exercise actual renderer lifetime without disturbing the live controller.
   const lifecycle=await page.evaluate(async({event,end,stamp})=>{
    const {createProgressionChartView}=await import('/assets/player-progression-view.mjs');
    const {PROGRESSION_KEYS}=await import('/assets/player-progression-model.mjs');
    const host=document.createElement('section');host.style.cssText='position:fixed;left:0;top:0;width:300px;z-index:2000';
    const controls=document.querySelector('[data-detail-progression] .app-progression-controls').cloneNode(true);
    for(const node of controls.querySelectorAll('[id]'))node.id='lifetime-test-'+node.id;
    host.append(controls);document.body.append(host);
    const view=createProgressionChartView({host});
    try{
     const day=n=>({season:1,day:n}),state={period:'season',season:null,selection:['passing']};
     const snapshot={status:'ready',state,availableSeasons:[1],worldSeason:1,keyAttributes:['passing'],response:{view:'chart',interval:{kind:'season',season:1,firstDay:day(0),lastDay:day(7)},coverage:{status:'available',start:{...day(0),atUtc:null},end:{...day(7),atUtc:null}},startAttributes:Object.fromEntries(PROGRESSION_KEYS.map(k=>[k,60])),endAttributes:end,events:[event]}};
     view.render(snapshot);
     const plot=host.querySelector('.app-progression-plot'),tip=host.querySelector('.app-progression-tooltip'),svg=plot.firstElementChild;
     plot.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));
     const opened=tip.dataset.open==='true';
     view.render({...JSON.parse(JSON.stringify(snapshot)),response:{...snapshot.response,asOfUtc:stamp}});
     const retained=tip.dataset.open==='true'&&plot.firstElementChild===svg;
     const neutral=()=>host.querySelectorAll('.app-progression-attribute[aria-pressed="true"],.app-progression-legend-item,.app-progression-attribute-metric').length===0&&host.querySelectorAll('.app-progression-attribute:disabled').length===20;
     view.render({status:'loading',response:null});
     const manualLoading=neutral(),hidden=tip.hidden&&tip.dataset.open==='false';
     view.render({state:{...state,selection:null},keyAttributes:['shooting','positioning','composure','heading'],status:'loading',response:null});
     const defaultLoading=neutral();
     view.render({status:'ready',response:snapshot.response});
     const restored=host.querySelectorAll('.app-progression-attribute[aria-pressed="true"]').length===4&&host.querySelectorAll('.app-progression-series').length===4;
     return {opened,retained,hidden,manualLoading,defaultLoading,restored};
    }finally{view.dispose();host.remove();}
   },{event,end,stamp});
   assert.deepEqual(lifecycle,{opened:true,retained:true,hidden:true,manualLoading:true,defaultLoading:true,restored:true});
   // A reload ignores previously selected filters but a direct deep link
   // remains supported (the initial fixture above exercises that link).
   const reload=await page.reload({waitUntil:'domcontentloaded'});
   assert.equal(reload?.status(),200);
   const defaultPlot=page.locator('[data-detail-progression] .app-progression-plot');
   await page.waitForFunction(()=>document.querySelectorAll('[data-detail-progression] .app-progression-series').length===4);
   const defaultKeys=await defaultPlot.locator('[data-progression-series]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-progression-series')).sort());
   assert.deepEqual(defaultKeys,['composure','heading','positioning','shooting']);
   const reloadURL=new URL(page.url());
   for(const key of ['period','season','attributes'])assert.equal(reloadURL.searchParams.has(key),false);
   if(width<500&&await page.evaluate(()=>window.fcDevPlayerProgression===true)){
    const launcher=page.locator('.fc-dev-widget-button');await launcher.waitFor({state:'visible'});
    const rect=await launcher.boundingBox();assert.ok(rect&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width+1&&rect.y+rect.height<=844+1);
    await launcher.tap();const settings=page.locator('.fc-dev-widget-panel');await settings.waitFor({state:'visible'});
    const enabled=settings.locator('[data-dev-control="debug-enabled"]');
    await enabled.check();const simulated=page.locator('[data-local-progression-debug]');
    await simulated.waitFor({state:'visible'});
    await page.waitForFunction(()=>document.querySelectorAll('[data-local-progression-debug] .app-progression-series').length===4);
    assert.deepEqual(await simulated.locator('[data-progression-series]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-progression-series')).sort()),defaultKeys);
   }
   // A cold Info deep link must acquire the same world lease as Progression.
   const beforeInfo=profileReads;
   await page.goto('http://app.localhost:2000/players/7?view=info',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.title==='Synthetic Progression QA — Football Conductor');
   assert.equal(profileReads,beforeInfo+1);
   await page.locator('[data-detail-view="overview"]').click();
   await page.locator('[data-progression-arrow="dribbling"] button').waitFor({state:'visible',timeout:15000});
   assert.equal(profileReads,beforeInfo+1,'cold Info to Overview reuses the initial GET');
   await page.locator('[data-detail-view="info"]').click();
   await page.locator('[data-detail-view="overview"]').click();
   await page.locator('[data-progression-arrow="dribbling"] button').waitFor({state:'visible',timeout:15000});
   assert.equal(profileReads,beforeInfo+1,'repeated same-player view changes never fetch the profile again');
   assert.deepEqual(errors,[],engine+' D12 '+width+' JS errors');
   count++;
  }finally{releaseInitial();await context.close();}
 }
 return count;
}
