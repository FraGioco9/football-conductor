import {verifyMatchesDirectory} from './matches-directory-browser.mjs';
import {verifyPlayerMatchesNetwork} from './player-matches-network-browser.mjs';
import {verifyCompetitionPlayerStats} from './competition-player-stats-browser.mjs';
// FE-02: measured viewport geometry in the real loopback app, Chromium/WebKit.
import assert from "node:assert/strict";
import {mkdirSync,writeFileSync} from "node:fs";
import {chromium,webkit} from "playwright";
const engine=process.env.FC_BROWSER_ENGINE||"chromium";
assert.ok(["chromium","webkit"].includes(engine));
const browser=await (engine==="webkit"?webkit:chromium).launch({headless:true});
const profiles=[
 {width:320,height:700,language:"en",theme:"dark"},
 {width:390,height:844,language:"de",theme:"light"},
 {width:621,height:900,language:"fr",theme:"dark"},
 {width:768,height:900,language:"es",theme:"light"},
 {width:1159,height:900,language:"it",theme:"dark"},
 {width:1160,height:900,language:"en",theme:"light"},
 {width:1440,height:900,language:"de",theme:"dark"},
 {width:844,height:390,language:"fr",theme:"light"}
];
const checks=[];
// A managed crest must fit the existing shell, without changing its height.
async function verifyTopbarCrest(page,expectedSize,baselineHeight,expectedFontSize){
 const geometry=await page.locator('[data-shell-context] a').evaluate(link=>{
  const crest=link.querySelector('img,.shell-club-crest-fallback'),bar=link.closest('.fc-shell-topbar');
  const c=crest.getBoundingClientRect(),b=bar.getBoundingClientRect(),style=getComputedStyle(bar);
  return {fontSize:getComputedStyle(link.querySelector('strong')).fontSize,width:c.width,height:c.height,barHeight:b.height,inside:c.top>=b.top+parseFloat(style.paddingTop)-1&&c.bottom<=b.bottom-parseFloat(style.paddingBottom)-parseFloat(style.borderBottomWidth)+1,fit:crest.tagName!=='IMG'||getComputedStyle(crest).objectFit==='contain'};
 });
 assert.deepEqual(geometry,{fontSize:expectedFontSize+'px',width:expectedSize,height:expectedSize,barHeight:baselineHeight,inside:true,fit:true});
}
async function visit(profile,path,verify){
 const context=await browser.newContext({
  viewport:{width:profile.width,height:profile.height},
  hasTouch:profile.width<=390,locale:profile.language,reducedMotion:"reduce"
 });
 await context.addInitScript(data=>{
  localStorage.setItem("football-conductor:theme",data.theme);
  localStorage.setItem("football-conductor:language",data.language);
  // These responsive fixtures deliberately exercise protected sporting data.
  sessionStorage.setItem("football-conductor:debug-enabled","on");
 },profile);
 const page=await context.newPage(),errors=[];
 page.on("pageerror",error=>errors.push(String(error)));
 try{
  const response=await page.goto("http://app.localhost:2000"+path,{waitUntil:"domcontentloaded",timeout:30000});
  assert.equal(response?.status(),200,engine+" "+path);
  if(path.startsWith('/competitions/'))await page.waitForFunction(()=>!!window.fcCompetitionContext?.definition);
  await verify(page);
  const overflow=await page.evaluate(()=>{
   const pane=document.querySelector(".fc-shell-content-scroll");
   const root=document.documentElement.scrollWidth-innerWidth;
   if(!pane)return {root,pane:0,paneShift:0,offenders:[]};
   const full=pane.scrollWidth-pane.clientWidth,original=pane.scrollLeft;
   pane.scrollLeft=10000;
   const shift=pane.scrollLeft-original;
   pane.scrollLeft=original;
   const bounds=pane.getBoundingClientRect();
   const offenders=full>2?Array.from(pane.querySelectorAll("*")).filter(el=>{
    if(el.closest(".app-world-standing-scroll,.app-competition-tabs,.language-menu"))return false;
    const r=el.getBoundingClientRect();
    return r.width>0&&r.right>bounds.right+1;
   }).slice(0,18).map(el=>{
    const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    return {el:el.tagName.toLowerCase()+(el.id?"#"+el.id:"")+
     (typeof el.className==="string"?"."+el.className.trim().split(/\s+/).slice(0,3).join("."):""),
     right:Math.round(r.right),width:Math.round(r.width),minWidth:s.minWidth,
     overflowX:s.overflowX};
   }):[];
   return {root,pane:full,paneShift:shift,
    paneClient:pane.clientWidth,paneRect:bounds.width,
    gutter:getComputedStyle(pane).scrollbarGutter,offenders};
  });
  assert.ok(overflow.root<=2&&Math.abs(overflow.paneShift)<=2,
   "Unintended horizontal scroll "+JSON.stringify({profile,path,overflow}));
  assert.deepEqual(errors,[],engine+" "+path+" "+JSON.stringify(profile));
  checks.push({profile,path,overflow});
 }catch(error){
  mkdirSync("int24-browser-artifacts",{recursive:true});
  await page.screenshot({path:"int24-browser-artifacts/fe-02-"+engine+"-"+profile.width+"-"+path.replace(/[^a-z0-9]+/gi,"-")+".png",fullPage:true}).catch(()=>{});
  throw error;
 }finally{await context.close()}
}
try{
 await visit(profiles[1],'/settings',async page=>{
  await page.locator('.fc-dev-widget-button').click();
  const select=page.locator('[data-dev-control="navigation-preview"]');
  const choose=async mode=>{await page.locator("[data-dev-dropdown=navigation-preview]").click();await page.locator("#fc-dev-navigation-preview-options [role=option]").count();await page.locator("#fc-dev-navigation-preview-options [data-value="+JSON.stringify(mode)+"]").click();await page.waitForFunction(()=>!document.querySelector("[data-dev-dropdown=navigation-preview]").disabled)};
  const names=await select.locator('option').evaluateAll(options=>options.map(option=>option.value));
  assert.deepEqual(names,['Default','Guest','No club','President','Coach','President + Coach']);
  let baseline;
  const baselineHeight=(await page.locator('.fc-shell-topbar').boundingBox()).height;
  for(const mode of names){
   await choose(mode);
   const measured=await page.evaluate(()=>{
    const rect=node=>{const r=node.getBoundingClientRect();return [r.x,r.width]};
    const topbar=document.querySelector('.fc-shell-topbar'),sidebar=document.querySelector('.fc-shell-sidebar'),world=document.querySelector('[aria-labelledby="app-nav-world-title"]'),club=document.querySelector('[data-shell-club-menu]');
    return {search:rect(document.querySelector('.fc-shell-search')),account:rect(document.querySelector('#app-nav-profile')),order:world.nextElementSibling===club,colors:topbar.hasAttribute('data-club-colors'),sidebarColors:sidebar.hasAttribute('data-club-colors'),primary:topbar.style.getPropertyValue('--club-primary'),secondary:topbar.style.getPropertyValue('--club-secondary'),icons:[...club.querySelectorAll('.fc-shell-link svg')].map(e=>e.innerHTML)};
   });
   baseline??={search:measured.search,account:measured.account};
   assert.deepEqual({search:measured.search,account:measured.account},baseline,mode+' stable topbar');
   assert.equal(measured.order,true);assert.equal(measured.colors,/President|Coach/.test(mode));assert.equal(measured.sidebarColors,measured.colors);
   assert.equal(await page.locator('[data-dev-dropdown=navigation-team]').isVisible(),measured.colors);
   assert.equal(await page.locator('[data-shell-context]').textContent(),measured.colors?'Subalpina':'',mode+' club context only');
   assert.equal(await page.locator('[data-shell-context] a').count(),measured.colors?1:0);
   if(measured.colors)await verifyTopbarCrest(page,36,baselineHeight,12);
   const account=page.locator('#app-nav-profile');
   if(mode==='Guest'){assert.equal(await account.getAttribute('data-shell-identity'),'signin');assert.equal(await account.locator('svg circle').count(),0);assert.equal(await account.locator('svg').getAttribute('viewBox'),'0 0 24 24');assert.equal(await account.locator('svg').getAttribute('width'),'18');assert.equal(await account.locator('svg').getAttribute('height'),'18');assert.equal(await account.locator('svg path').getAttribute('d'),"M9 5.5V4.5A2 2 0 0 1 11 2.5H20M9 16.5V17.5A2 2 0 0 0 11 19.5H14M14 5.6Q14 4.7 14.9 4.4L19.6 2.7Q21.5 2 21.5 4V18.5Q21.5 19.5 20.6 19.8L15.6 21.5Q14 22 14 20.3Z M2.5 11H10.5M7.2 7.7 10.5 11 7.2 14.3");assert.equal(await account.locator('svg path').getAttribute('stroke-width'),'1.8');assert.equal(await account.locator('svg path').getAttribute('stroke'),'currentColor')}
   else if(mode!=='Default'){const mail=page.locator('[data-shell-item=inbox] svg');assert.equal(await mail.getAttribute('width'),'18');assert.equal(await mail.getAttribute('height'),'18');assert.equal(await mail.getAttribute('stroke-width'),'1.8');assert.equal(await mail.locator('rect').getAttribute('rx'),'2');assert.equal(await mail.locator('path').getAttribute('d'),'m3.7 6.3 7 6a2 2 0 0 0 2.6 0l7-6');assert.equal(await account.getAttribute('data-shell-identity'),'account');assert.equal(await account.locator('svg circle').count(),2);assert.equal(await account.locator('svg circle').first().getAttribute('r'),'9.5');assert.equal(await account.locator('svg path').getAttribute('d'),'M5.7 18.8a6.5 6.5 0 0 1 12.6 0');assert.equal(await account.locator('svg').getAttribute('stroke-width'),'1.8')}
   if(measured.colors){assert.equal(measured.primary,'#FFFFFF');assert.equal(measured.secondary,'#003953');assert.equal(new Set(measured.icons).size,measured.icons.length)}
   const items=page.locator('[data-shell-club-menu] .fc-shell-link');
   const president=mode.includes('President'),coach=mode.includes('Coach');
   if(president||coach){const cone=page.locator('[data-shell-item=training] svg');assert.equal(await cone.getAttribute('viewBox'),'0 0 24 24');assert.equal(await cone.getAttribute('width'),'18');assert.equal(await cone.getAttribute('height'),'18');assert.equal(await cone.locator('path').getAttribute('d'),"M11.38,2.12L10.87,2.51L10.63,2.94L5.95,18.25L5.87,18.33L4.62,18.37L4.07,18.6L3.64,18.99L3.37,19.46L3.25,19.93L3.29,21.61L3.68,21.96L20.28,21.96L20.55,21.8L20.71,21.49L20.71,19.93L20.59,19.46L20.05,18.72L19.5,18.41L18.02,18.25L13.33,2.94L13.09,2.51L12.59,2.12L12.2,2ZM4.38,20.01L4.54,19.7L4.89,19.46L19.07,19.46L19.54,19.89L19.58,20.79L4.42,20.83ZM7.12,18.21L8.33,14.42L15.63,14.42L16.84,18.29L7.16,18.33ZM9.81,9.46L14.11,9.42L15.32,13.25L8.72,13.29L8.68,13.13ZM11.88,3.13L12.08,3.13L12.27,3.37L13.76,8.17L13.72,8.29L10.2,8.25L11.61,3.6Z");assert.equal(await cone.locator('path').getAttribute('fill-rule'),'evenodd');assert.equal(await cone.locator('path').getAttribute('stroke'),'none')}
   assert.equal(await items.count(),president?5:coach?3:0,mode);
   if(president&&!coach){
    const distinct=page.locator('[data-dev-control="navigation-distinct-coach"]');
    await distinct.check();assert.equal(await items.count(),3);await distinct.uncheck();
   }
  }
  await choose('President + Coach');
  const clubName=page.locator('[data-shell-context] strong');
  assert.equal(await page.locator('[data-shell-context] a').getAttribute('aria-label'),'Subalpina Torino');
  for(const [width,label] of [[481,'Subalpina Torino'],[480,'Subalpina'],[390,'Subalpina']]){
   await page.setViewportSize({width,height:844});
   await page.waitForFunction(label=>document.querySelector('[data-shell-context] strong')?.textContent===label,label);
   assert.equal(await clubName.textContent(),label);
   assert.equal(await page.locator('[data-shell-context] a').getAttribute('aria-label'),'Subalpina Torino');
  }
  const pick=async (id,value)=>{
   await page.locator('[data-dev-dropdown='+id+']').click();
   await page.locator('#fc-dev-'+id+'-options [data-value='+JSON.stringify(value)+']').click();
   await page.waitForFunction(id=>!document.querySelector('[data-dev-dropdown='+id+']').disabled,id);
  };
  assert.equal(await page.locator('[data-dev-control=navigation-country] option').count(),8);
  assert.equal(await page.locator('[data-dev-control=navigation-team] option').count(),40);
  await pick('navigation-country','BR');
  assert.equal(await page.locator('[data-dev-control=navigation-team] option').count(),40);
  await pick('navigation-team','BR-1');
  const palette=await page.evaluate(()=>[...document.querySelectorAll('.fc-shell-topbar,.fc-shell-sidebar')].map(e=>[e.style.getPropertyValue('--club-primary'),e.style.getPropertyValue('--club-secondary'),getComputedStyle(e).backgroundImage]));
  for(const [primary,secondary,bg] of palette){assert.equal(primary,'#9B2E35');assert.equal(secondary,'#181818');assert.match(bg,/linear-gradient/)}
  assert.equal(await page.locator('[data-shell-context] strong').textContent(),'Bixiga');
  assert.equal(await page.locator('[data-shell-item=roster]').getAttribute('href'),'/clubs/br/1/roster');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.fc-dev-widget-button').click();
  assert.equal(await page.locator('[data-dev-control=navigation-team]').inputValue(),'BR-1');
  assert.equal(await page.locator('[data-shell-context] strong').textContent(),'Bixiga');
  await pick('navigation-country','IT');await pick('navigation-team','IT-3');
  // Compare identical idle states, not the last clicked/hovered control against
  // an untouched language selector. The previous exact-head FE-02 failure
  // reported the canonical light hover colour (#EAF2ED) versus white.
  await page.locator('.fc-dev-widget-title').click();
  await page.mouse.move(0,0);
  await page.evaluate(()=>document.activeElement?.blur());
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-dev-dropdown=navigation-preview]')).backgroundColor===getComputedStyle(document.querySelector('#site-language')).backgroundColor);
  const geometry=await page.evaluate(()=>{
   const panel=document.querySelector('.fc-dev-widget-panel'),select=panel.querySelector('[data-dev-dropdown="navigation-preview"]');
   const p=panel.getBoundingClientRect(),s=select.getBoundingClientRect(),style=getComputedStyle(select),canonical=getComputedStyle(document.querySelector('#site-language'));
   return {overflow:panel.scrollWidth-panel.clientWidth,within:s.left>=p.left&&s.right<=p.right,height:s.height,radius:style.borderRadius,canonicalRadius:canonical.borderRadius,background:style.backgroundColor,canonicalBackground:canonical.backgroundColor};
  });
  assert.ok(geometry.overflow<=1&&geometry.within,JSON.stringify(geometry));
  assert.ok(geometry.height>=43.9&&geometry.radius===geometry.canonicalRadius&&geometry.background===geometry.canonicalBackground,JSON.stringify(geometry));
  mkdirSync("int24-browser-artifacts",{recursive:true});
  await page.locator('[data-dev-dropdown=navigation-preview]').click();
  const menu=page.locator('#fc-dev-navigation-preview-options');
  assert.equal(await menu.isVisible(),true);assert.equal(await menu.locator('[aria-selected=true]').getAttribute('data-value'),'President + Coach');
  const menuStyle=await page.evaluate(()=>{const a=document.querySelector('#fc-dev-navigation-preview-options'),b=document.querySelector('#language-options'),r=a.getBoundingClientRect(),x=getComputedStyle(a),y=getComputedStyle(b);return {fits:r.top>=0&&r.bottom<=innerHeight+1,background:x.backgroundColor===y.backgroundColor,radius:x.borderRadius===y.borderRadius,shadow:x.boxShadow===y.boxShadow}});
  assert.deepEqual(menuStyle,{fits:true,background:true,radius:true,shadow:true});
  await page.screenshot({path:"int24-browser-artifacts/debug-settings-"+engine+"-390-light.png"});
  await page.keyboard.press('Escape');assert.equal(await menu.isVisible(),false);assert.equal(await page.locator('.fc-dev-widget-panel').isVisible(),true);
  await page.locator('.fc-dev-widget-close').click();
  await page.locator('.fc-dev-widget-panel').waitFor({state:'hidden'});
  await page.screenshot({path:"int24-browser-artifacts/role-shell-"+engine+"-390-light.png"});
  await page.locator('#shell-menu').click();
  await page.screenshot({path:"int24-browser-artifacts/role-sidebar-"+engine+"-390-light.png"});
  await page.keyboard.press('Escape');
  await page.locator('.fc-dev-widget-button').click();
  await choose('Default');
  assert.equal(await page.locator('[data-future-nav]').count(),0);
 });
 await visit(profiles[6],'/settings',async page=>{
  async function verifySelectedHover(){
   const selected=page.locator('#app-nav-settings');
   assert.equal(await selected.getAttribute('aria-current'),'page');
   const appearance=node=>{const s=getComputedStyle(node);return [s.backgroundColor,s.backgroundImage,s.color,s.borderColor,s.boxShadow]};
   await page.mouse.move(0,0);
   const before=await selected.evaluate(appearance);
   await selected.hover();
   assert.deepEqual(await selected.evaluate(appearance),before,'selected link appearance remains unchanged on hover');
   await page.mouse.move(0,0);
   const other=page.locator('#app-nav-dashboard');
   const idle=await other.evaluate(appearance);
   await other.hover();
   assert.notDeepEqual(await other.evaluate(appearance),idle,'inactive link retains hover feedback');
   await page.mouse.move(0,0);
  }
  await verifySelectedHover();
  await page.locator('.fc-dev-widget-button').click();
  const select=page.locator('[data-dev-control="navigation-preview"]'),distinct=page.locator('[data-dev-control="navigation-distinct-coach"]');
  const choose=async mode=>{await page.locator('[data-dev-dropdown=navigation-preview]').click();await page.locator('#fc-dev-navigation-preview-options [data-value='+JSON.stringify(mode)+']').click();await page.waitForFunction(()=>!document.querySelector('[data-dev-dropdown=navigation-preview]').disabled)};
  assert.equal(await distinct.isVisible(),false);
  const geometryBefore=await page.locator('.fc-shell-search').boundingBox();
  const accountBefore=await page.locator('#app-nav-profile').boundingBox();
  const baselineHeight=(await page.locator('.fc-shell-topbar').boundingBox()).height;
  await choose('President');
  await verifyTopbarCrest(page,42,baselineHeight,16);
  assert.equal(await page.locator('[data-shell-context] strong').textContent(),'Subalpina Torino');
  assert.deepEqual(await page.locator('.fc-shell-search').boundingBox(),geometryBefore);
  assert.deepEqual(await page.locator('#app-nav-profile').boundingBox(),accountBefore);
  assert.equal(await distinct.isVisible(),true);
  await distinct.check();
  await page.locator('.fc-dev-widget-title').click();
  await page.mouse.move(0,0);
  await page.evaluate(()=>document.activeElement?.blur());
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-dev-dropdown=navigation-preview]')).backgroundColor===getComputedStyle(document.querySelector('#site-language')).backgroundColor);
  const style=await page.evaluate(()=>{
   const panel=document.querySelector('.fc-dev-widget-panel'),select=panel.querySelector('[data-dev-dropdown="navigation-preview"]'),canonical=document.querySelector('#site-language');
   const p=panel.getBoundingClientRect(),s=select.getBoundingClientRect(),a=getComputedStyle(select),b=getComputedStyle(canonical);
   return {overflow:panel.scrollWidth-panel.clientWidth,within:s.left>=p.left&&s.right<=p.right,height:s.height,radius:a.borderRadius,canonicalRadius:b.borderRadius,background:a.backgroundColor,canonicalBackground:b.backgroundColor};
  });
  assert.ok(style.overflow<=1&&style.within&&style.height>=43.9&&style.radius===style.canonicalRadius&&style.background===style.canonicalBackground,JSON.stringify(style));
  mkdirSync("int24-browser-artifacts",{recursive:true});
  await page.locator('.fc-dev-widget-close').click();
  await page.locator('.fc-dev-widget-panel').waitFor({state:'hidden'});
  await verifySelectedHover();
  await page.screenshot({path:"int24-browser-artifacts/role-shell-"+engine+"-1440-dark.png"});
  await page.locator('.fc-dev-widget-button').click();
  const trigger=page.locator('[data-dev-dropdown=navigation-preview]');await trigger.focus();await page.keyboard.press('Home');
  assert.equal(await page.locator('#fc-dev-navigation-preview-options').isVisible(),true);
  await page.screenshot({path:"int24-browser-artifacts/debug-settings-"+engine+"-1440-dark.png"});
  await page.keyboard.press('Enter');assert.equal(await select.inputValue(),'Default');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.fc-dev-widget-button').getAttribute('aria-expanded'),'false');
 });
 await verifyMatchesDirectory(browser);
 await verifyPlayerMatchesNetwork(browser,{engine});
 if(engine==='webkit')checks.push({scope:'Competition player Stats',cases:await verifyCompetitionPlayerStats(browser,{engine})});
 for(const profile of profiles){
  await visit(profile,"/clubs",async page=>{
   const trigger=page.locator("#nav01-country-trigger");
   await page.waitForFunction(()=>!document.getElementById("nav01-country-trigger")?.disabled);
   await page.evaluate(()=>{
    const trigger=document.getElementById("nav01-country-trigger"),pane=document.querySelector(".fc-shell-content-scroll");
    pane.scrollTop+=trigger.getBoundingClientRect().bottom-pane.getBoundingClientRect().bottom+25;
   });
   await trigger.click();
   await page.waitForFunction(()=>!document.getElementById("nav01-country-menu").hidden&&
    !!document.getElementById("nav01-country-menu").dataset.menuPlacement);
   // A listbox can scroll its ancestor during open; sample after layout settles.
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const observed=await page.evaluate(()=>{
    const pane=document.querySelector(".fc-shell-content-scroll").getBoundingClientRect();
    const menu=document.getElementById("nav01-country-menu").getBoundingClientRect();
    return {menu:[menu.top,menu.bottom],pane:[pane.top,pane.bottom],
     placement:document.getElementById("nav01-country-menu").dataset.menuPlacement,
     trigger:document.getElementById("nav01-country-trigger").getBoundingClientRect().top,
     appliedHeight:document.getElementById("nav01-country-menu").style.maxHeight,
     computedHeight:getComputedStyle(document.getElementById("nav01-country-menu")).maxHeight};
   });
   assert.ok(observed.menu[0]>=observed.pane[0]-2&&observed.menu[1]<=observed.pane[1]+2,
    "Menu must fit visible scroll pane "+JSON.stringify({profile,observed}));
   if(profile.width<=390){
    await page.keyboard.press('Escape');
    await page.locator('#shell-menu').click();
    const height=await page.locator("#shell-sidebar #app-nav-dashboard").evaluate(e=>e.getBoundingClientRect().height);
    assert.ok(height>=43.9,"Sidebar mobile hit height "+height);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#shell-menu').evaluate(el=>el===document.activeElement),true);
   }
  });
 }
 for(const profile of profiles.filter(p=>p.width<=390)){
  await visit(profile,"/calendar?calendarView=week",async page=>{
   await page.waitForFunction(()=>document.documentElement.dataset.calendarView==="week");
   const sizes=await page.evaluate(()=>["calendar-previous","calendar-next","calendar-week-trigger"].map(id=>{
    const r=document.getElementById(id).getBoundingClientRect();
    return {id,width:r.width,height:r.height,left:r.left,right:r.right};
   }));
   for(const value of sizes)assert.ok(value.height>=43.9,"Calendar touch "+JSON.stringify(value));
   const current=await page.locator("#calendar-current-week").boundingBox();
   if(current)assert.ok(sizes.at(-1).right<=current.x+2,"Week shortcut overlap");
   // Measure the optional shortcut in its reserved slot, even when the current week is selected.
   const weekLayout=await page.evaluate(()=>{
    const button=document.getElementById("calendar-current-week");button.hidden=false;
    const selector=document.getElementById("calendar-week-trigger").getBoundingClientRect();
    const current=button.getBoundingClientRect();
    const prev=document.getElementById("calendar-previous").getBoundingClientRect();
    const next=document.getElementById("calendar-next").getBoundingClientRect();
    const root=document.getElementById("calendar-controls").getBoundingClientRect();
    return {selector:[selector.left,selector.right,selector.top],current:[current.left,current.right,current.top],resetSquare:Math.abs(current.width-current.height)<=1&&current.height>=43.9,prev:[prev.left,prev.right],root:[root.left,root.right],nextRight:next.right,centerError:Math.abs(selector.left+selector.width/2-root.left-root.width/2)};
   });
   assert.ok(weekLayout.resetSquare&&weekLayout.nextRight<=weekLayout.current[0]-2 &&
     Math.abs(weekLayout.selector[2]-weekLayout.current[2])<=2 &&
     weekLayout.prev[0]>=weekLayout.root[0]-1 &&
     weekLayout.current[1]<=weekLayout.root[1]+1 &&
     weekLayout.centerError<=1,
     "Calendar Week selector must stay centered without overlapping Current week: "+JSON.stringify({profile,weekLayout}));
   const columns=async()=>page.evaluate(()=>{
    const row=[...document.querySelectorAll(".calendar-week-row")].find(row=>row.getClientRects().length);
    const tracks=getComputedStyle(row).gridTemplateColumns;
    return tracks.split(/\s+/).filter(Boolean).length;
   });
   assert.equal(await columns(),1,"Week view has one day column");
   await page.locator("#calendar-season").click();
   await page.waitForFunction(()=>document.documentElement.dataset.calendarView==="season");
   assert.equal(await columns(),7,"Season view retains the approved seven day columns");
   await page.locator("#calendar-week").click();
   await page.waitForFunction(()=>document.documentElement.dataset.calendarView==="week");
   assert.equal(await columns(),1,"Returning to Week restores a single column");
  });
  await visit(profile,"/competitions/it-1/standings",async page=>{
   const tab=page.locator("#competition-tab-standings");
   assert.ok((await tab.boundingBox()).height>=43.9,"Competition tab hit area");
  });
  await visit(profile,"/clubs/it/1/overview",async page=>{
   await page.waitForFunction(()=>document.documentElement.dataset.clubReady==="true");
   const tab=page.locator(".club-tabs .app-competition-tab").first();
   assert.ok((await tab.boundingBox()).height>=43.9,"Club tab hit area");
  });
 }
 // #634: portrait/identity remain side-by-side from 391px; at narrower widths the sidebar
 // requires a stacked header that preserves the full portrait and a stable reading order.
 for(const width of [320,375,390,430,620,768,1440]){
  await visit({width,height:844,language:"it",theme:"dark"},"/players/33",async page=>{
   await page.evaluate(async()=>{await document.fonts.ready});
   const before=await page.evaluate(()=>{
    const portrait=document.querySelector('.app-player-detail-portrait');
    const title=document.querySelector('.app-player-detail-identity .app-page-title');
    const role=document.querySelector('.app-player-detail-role');
    const meta=document.querySelector('.app-player-detail-header-meta');
    const subtitle=document.querySelector('.app-player-detail-subtitle');
    const identity=document.querySelector('.app-player-detail-identity');
    if(!portrait||!title||!role||!meta||!subtitle||!identity)return null;
    const rect=n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,cy:(r.top+r.bottom)/2};};
    return {portrait:rect(portrait),title:rect(title),role:rect(role),meta:rect(meta),identity:rect(identity),
     subtitleDisplay:getComputedStyle(subtitle).display,
     headingJustify:getComputedStyle(portrait.parentElement).justifyContent,
     rootOverflow:document.documentElement.scrollWidth-innerWidth};
   });
   assert.ok(before,"Player Detail has all header elements at "+width);
   if(width<=390){
    assert.ok(before.title.top>=before.portrait.bottom+4,
     "compact heading stacks the name below portrait at "+width);
    const portraitCx=(before.portrait.left+before.portrait.right)/2;
    const identityCx=(before.identity.left+before.identity.right)/2;
    assert.ok(Math.abs(identityCx-portraitCx)<=2,
     "stacked header identity stays centered under portrait at "+width);
   }else{
    assert.ok(before.title.left>=before.portrait.right+5,
     "side-by-side heading keeps name to the right at "+width);
   }
   assert.ok(before.title.top<=before.role.top&&before.role.top<=before.meta.top,
    "name, position, nationality and age keep their reading order at "+width);
   if(width<=620){
    const contentCenter=(before.title.top+before.meta.bottom)/2;
    assert.equal(before.subtitleDisplay,'none',"unused public subtitle does not skew mobile header at "+width);
    if(width>390)assert.ok(Math.abs(contentCenter-before.portrait.cy)<=2,
     "visible side-by-side identity rows centered against portrait "+JSON.stringify({width,contentCenter,before}));
   }else{
    assert.notEqual(before.subtitleDisplay,'none',"desktop header retains the original 9411b691 layout at "+width);
   }
   assert.ok(before.rootOverflow<=2,"Player Detail must not produce page overflow "+JSON.stringify({width,before}));
  });
 }


 // Player tab order is already correct in the parser-time shell, not repaired
 // by deferred controllers. Keep styles and inline bootstrap, block external JS.
 for(const width of [390,1024,1440]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
  try{
   const page=await context.newPage();
   await page.route('**/*',route=>route.request().resourceType()==='script'?route.abort():route.continue());
   const expected=['overview','info','contract','stats','matches','progression','history'];
   let baseline;
   for(const view of ['overview','progression','history']){
    const response=await page.goto('http://app.localhost:2000/players/33?view='+view,{waitUntil:'domcontentloaded'});
    assert.equal(response?.status(),200);
    const shell=await page.evaluate(()=>{
     const tabs=[...document.querySelectorAll('.app-player-detail-tabs [data-detail-view]')];
     const panels=[...document.querySelectorAll('[data-detail-panel]')];
     return {
      route:document.documentElement.dataset.playerDetailView,
      order:tabs.map(t=>t.dataset.detailView),
      selected:tabs.filter(t=>t.getAttribute('aria-selected')==='true').map(t=>t.dataset.detailView),
      active:tabs.filter(t=>t.classList.contains('is-active')).map(t=>t.dataset.detailView),
      focusable:tabs.filter(t=>t.tabIndex===0).map(t=>t.dataset.detailView),
      visible:panels.filter(p=>getComputedStyle(p).display!=='none').map(p=>p.dataset.detailPanel),
      geometry:tabs.map(t=>{const r=t.getBoundingClientRect();return [r.left,r.width,r.height];})
     };
    });
    const label=engine+' player first paint '+width+' '+view;
    assert.equal(shell.route,view,label);
    assert.deepEqual(shell.order,expected,label);
    for(const key of ['selected','active','focusable','visible'])assert.deepEqual(shell[key],[view],label+' '+key);
    assert.ok(shell.geometry.every((r,i)=>r[1]>0&&r[2]>0&&(i===0||r[0]>shell.geometry[i-1][0])),label+' visual order');
    baseline??=shell.geometry;
    shell.geometry.forEach((rect,i)=>rect.forEach((v,j)=>assert.ok(Math.abs(v-baseline[i][j])<=1,label+' stable tab geometry')));
   }
  }finally{await context.close();}
 }

 // With scripts enabled, translated labels must keep matching their semantic IDs.
 await visit({width:1024,height:844,language:'it',theme:'dark'},'/players/33?view=progression',async page=>{
  await page.waitForFunction(()=>document.querySelector('[data-detail-view="overview"]')?.textContent==='Panoramica');
  const tabs=await page.locator('.app-player-detail-tabs [data-detail-view]').evaluateAll(nodes=>nodes.map(t=>[t.dataset.detailView,t.textContent]));
  assert.deepEqual(tabs.filter(([id])=>id!=='contract'),[['overview','Panoramica'],['info','Info'],['stats','Statistiche'],['matches','Partite'],['progression','Progressione'],['history','Storia']]);
  assert.equal(await page.locator('[data-detail-view="progression"]').getAttribute('aria-selected'),'true');
  await page.locator('[data-detail-view="progression"]').press('ArrowRight');
  assert.equal(await page.locator('[data-detail-view="history"]').getAttribute('aria-selected'),'true');
  assert.equal(new URL(page.url()).searchParams.get('view'),'history');
 });

 // #720: real browser geometry for Matches crest/skeleton parity at phone and desktop widths.
 // A verified fixture image is used because empty public worlds have no recorded match rows.
 for(const width of [320,390,768,1440]){
  await visit({width,height:844,language:"it",theme:"dark"},"/players/33?view=matches",async page=>{
   await page.evaluate(()=>document.fonts.ready);
   const measured=await page.evaluate(async()=>{
    const table=document.querySelector('.app-player-matches-table');
    if(!table||!table.tBodies[0])throw Error('Matches public table missing');
    const columns=Array.from(table.querySelectorAll('colgroup col'));
    const ratingIndex=columns.findIndex(col=>col.classList.contains('app-player-matches-col-rating'));
    if(ratingIndex<0)throw Error('Matches rating column missing');
    const preloaded=new Image();
    preloaded.src='/assets/clubs/IT/1/crest.svg';
    await preloaded.decode();
    const addText=(parent,text,loading,width)=>{
     const track=document.createElement('span');track.className='app-player-matches-value';
     if(loading){
      const bar=document.createElement('span');bar.className='club-fp-bar';
      bar.style.width=width+'px';bar.style.height='10px';track.append(bar);
     }else track.textContent=text;
     parent.append(track);
    };
    const makeRow=(loading,fallback=false)=>{
     const tr=document.createElement('tr');
     tr.className='app-player-matches-row'+(loading?' app-player-matches-loading':'');
     for(let i=1;i<=columns.length;i++){
      const td=document.createElement(i===1?'th':'td');
      td.className=i===1?'app-player-matches-match':i===4?'app-player-matches-identity':i===2?'app-player-matches-competition':'app-player-matches-number';
      if(i===4){
       const identity=document.createElement('span');identity.className='app-player-matches-club';
       const mark=document.createElement('span');
       mark.className=loading?'app-world-club-crest-placeholder fc-crest-loading app-player-matches-skeleton-crest':'app-players-club-mark app-player-matches-crest';
       if(!loading&&!fallback){
        const img=document.createElement('img');img.className='app-players-club-crest';
        img.alt='';img.src=preloaded.src;mark.append(img);
       }
       identity.append(mark);
       addText(identity,'Subalpina Torino',loading,105);
       td.append(identity);
      }else{
       const value=i===1?'Season 1 · Day 3':i===6?'2–1':i===7?'90':i===ratingIndex+1?'7.4':'—';
       addText(td,value,loading,i===ratingIndex+1?26:i===6?32:90);
      }
      tr.append(td);
     }
     return tr;
    };
    const skeleton=makeRow(true),loaded=makeRow(false),fallback=makeRow(false,true);
    table.tBodies[0].replaceChildren(skeleton,loaded,fallback);
    await loaded.children[3].querySelector('img').decode();
    const rectangle=element=>{
     const r=element.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2};
    };
    const skeletonMark=skeleton.children[3].querySelector('.app-player-matches-skeleton-crest');
    const realMark=loaded.children[3].querySelector('.app-player-matches-crest');
    const image=realMark.querySelector('img'),fallbackMark=fallback.children[3].querySelector('.app-player-matches-crest');
    const sr=rectangle(skeleton),lr=rectangle(loaded);
    return {
     skeleton:rectangle(skeletonMark),real:rectangle(realMark),image:rectangle(image),
     skeletonRow:sr,loadedRow:lr,
     skeletonText:rectangle(skeleton.children[3].querySelector('.app-player-matches-value')),
     loadedText:rectangle(loaded.children[3].querySelector('.app-player-matches-value')),
     actualImageLoaded:image.complete&&image.naturalWidth>0,
     neutralUnderReal:getComputedStyle(realMark,'::before').display,
     neutralFallback:getComputedStyle(fallbackMark,'::before').display,
     minutesDisplay:getComputedStyle(loaded.children[6]).display,
     ratingDisplay:getComputedStyle(loaded.children[ratingIndex]).display,
     ratingText:loaded.children[ratingIndex].textContent,
     mobilePadding:getComputedStyle(loaded).paddingLeft,
     overflow:document.documentElement.scrollWidth-innerWidth,
     activeView:document.documentElement.dataset.playerDetailView
    };
   });
   const expectedSize=width<=620?20:24;
   assert.equal(measured.activeView,'matches','Matches route remains selected at '+width);
   assert.ok(measured.actualImageLoaded,'verified club SVG loaded at '+width);
   assert.equal(measured.neutralUnderReal,'none','neutral shield hidden behind actual SVG at '+width);
   assert.notEqual(measured.neutralFallback,'none','missing crest retains neutral shield at '+width);
   for(const which of ['skeleton','real','image']){
    assert.ok(Math.abs(measured[which].width-expectedSize)<=1,
     which+' crest uses '+expectedSize+'px slot at '+width+': '+JSON.stringify(measured));
   }
   assert.ok(Math.abs(measured.skeleton.cx-measured.real.cx)<=1,
    'skeleton and real crest share x center at '+width+': '+JSON.stringify(measured));
   assert.ok(Math.abs((measured.skeleton.cy-measured.skeletonRow.y)-(measured.real.cy-measured.loadedRow.y))<=1.5,
    'skeleton and real crest share vertical row offset at '+width+': '+JSON.stringify(measured));
   assert.ok(Math.abs(measured.skeletonText.x-measured.loadedText.x)<=1,
    'skeleton and hydrated name share text anchor at '+width+': '+JSON.stringify(measured));
   assert.equal(measured.ratingText,'7.4','Rating retains one decimal at '+width);
   assert.notEqual(measured.ratingDisplay,'none','rating is visible at '+width);
   if(width<=620){
    assert.equal(measured.minutesDisplay,'none','minutes hidden only on mobile');
    assert.equal(measured.mobilePadding,'12px','mobile rows reserve 12px per side');
   }else assert.notEqual(measured.minutesDisplay,'none','desktop minutes remain visible');
   assert.ok(measured.overflow<=2,'Matches does not overflow viewport at '+width);
   await page.locator('.app-player-matches-table').scrollIntoViewIfNeeded();
   mkdirSync('int24-browser-artifacts',{recursive:true});
   await page.screenshot({path:'int24-browser-artifacts/fe-02-'+engine+'-player-matches-'+width+'.png'}); 
  });
 }

 // #527: Players subgroup tabs must behave like Club Roster on mobile.
 // Measure the real scrolling strip at the requested mobile widths, not only a CSS contract.
 for(const width of [320,375,390,430,768,1440]){
  await visit({width,height:844,language:"en",theme:"dark"},"/players?view=attributes&group=technical",async page=>{
   const geometry=await page.evaluate(()=>{
    const toolbar=document.querySelector(".app-players-toolbar");
    const strip=toolbar.querySelector(".app-players-groups");
    const tabs=[...strip.querySelectorAll(".app-players-group")];
    const count=toolbar.querySelector("[data-players-count]");
    const box=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,width:r.width};};
    const bar=box(toolbar),stripBox=box(strip),countBox=box(count),tabBoxes=tabs.map(box);
    const style=getComputedStyle(strip),groupStyle=getComputedStyle(tabs[0]);
    const original=strip.scrollLeft;
    strip.scrollLeft=strip.scrollWidth;
    const shift=strip.scrollLeft-original,atEnd=box(tabs.at(-1));
    strip.scrollLeft=original;
    return {bar,strip:stripBox,count:countBox,tabs:tabBoxes,display:style.display,
     scrollMode:style.overflowX,whiteSpace:groupStyle.whiteSpace,
     canScroll:strip.scrollWidth>strip.clientWidth+30,shift,
     lastVisibleAtEnd:atEnd.left>=stripBox.left-2&&atEnd.right<=stripBox.right+2,
     pageOverflow:document.documentElement.scrollWidth-innerWidth};
   });
   assert.equal(geometry.tabs.length,4,"Players must expose all four attribute subviews");
   assert.ok(geometry.count.left>=geometry.strip.right-1&&geometry.count.right<=geometry.bar.right+1,
    "Players count stays to the right of the subview strip "+JSON.stringify({width,geometry}));
   if(width<=620){
    assert.equal(geometry.display,"flex","mobile groups form one row");
    assert.equal(geometry.scrollMode,"auto","mobile strip scrolls horizontally");
    assert.equal(geometry.whiteSpace,"nowrap","mobile labels remain single-line");
    assert.ok(geometry.tabs.every(tab=>Math.abs(tab.top-geometry.tabs[0].top)<=1&&tab.height>=33.9),
     "all subview buttons share one 34px row "+JSON.stringify({width,geometry}));
    assert.ok(geometry.canScroll&&geometry.shift>20&&geometry.lastVisibleAtEnd,
     "last mobile subview is reachable by horizontal scroll "+JSON.stringify({width,geometry}));
    assert.ok(geometry.strip.bottom<=geometry.bar.bottom+1&&geometry.bar.height<=45,
     "subview strip and count fit the one-row toolbar "+JSON.stringify({width,geometry}));
    await page.waitForFunction(()=>document.querySelector('.app-players-groups')?.dataset.canScrollRight==='true');
    const initial=await page.locator('.app-players-groups').evaluate(el=>({left:el.dataset.canScrollLeft,right:el.dataset.canScrollRight,mask:getComputedStyle(el).maskImage}));
    assert.equal(initial.left,'false','left fade stays off before scrolling at '+width);
    assert.equal(initial.right,'true','right fade is visible while more subviews are hidden at '+width);
    assert.ok(initial.mask.includes('linear-gradient'),'mobile subviews use the conditional CSS fade at '+width);
    await page.locator('.app-players-groups').evaluate(el=>{el.scrollLeft=el.scrollWidth});
    await page.waitForFunction(()=>document.querySelector('.app-players-groups')?.dataset.canScrollRight==='false');
    const end=await page.locator('.app-players-groups').evaluate(el=>({left:el.dataset.canScrollLeft,right:el.dataset.canScrollRight}));
    assert.equal(end.left,'true','left fade appears after scrolling at '+width);
    assert.equal(end.right,'false','right fade disappears at the end at '+width);
   }else{
    assert.equal(geometry.display,"grid","desktop retains four visible subviews");
    assert.ok(geometry.tabs.every(tab=>Math.abs(tab.top-geometry.tabs[0].top)<=1),
     "desktop subviews remain a single row "+JSON.stringify({width,geometry}));
   }
   assert.ok(geometry.pageOverflow<=2,"subview scroll must not cause page overflow "+JSON.stringify({width,geometry}));
  });
 }

 // Same CSS/DOM class structure as live Fixtures; no sporting data mutation.
 for(const width of [621,768,800]){
  await visit({width,height:900,language:"en",theme:"dark"},"/competitions/it-1/fixtures",async page=>{
   await page.waitForFunction(()=>[...document.querySelectorAll('.app-fixture-club>.app-fixture-name.app-world-standing-club-link')].some(node=>node.getClientRects().length>0));
   const realClubs=await page.evaluate(()=>{
    const links=[...document.querySelectorAll(".app-fixture-club>.app-fixture-name.app-world-standing-club-link")].filter(el=>el.getClientRects().length);
    return {count:links.length,offenders:links.flatMap(el=>{
     const name=el.getBoundingClientRect(),club=el.closest(".app-fixture-club").getBoundingClientRect();
     return name.left>=club.left-1&&name.right<=club.right+1?[]:
      [{name:el.textContent?.trim(),nameRight:name.right,clubRight:club.right,nameLeft:name.left,clubLeft:club.left}];
    })};
   });
   assert.ok(realClubs.count>0&&realClubs.offenders.length===0,
    "Fixture team links must shrink inside club tracks: "+JSON.stringify({width,realClubs}));
   const value=await page.evaluate(()=>{
    const el=document.createElement("div");el.className="app-fixture-match";
    el.innerHTML='<div class="app-fixture-club app-fixture-home">Home United</div>'+
     '<div class="app-fixture-result"><div class="app-fixture-score">1 : 2</div>'+
     '<div class="app-fixture-stadium">Stadio Olimpico di Roma</div></div>'+
     '<div class="app-fixture-club">Away Athletic</div>';
    document.querySelector(".app-main").append(el);
    const rect=s=>el.querySelector(s).getBoundingClientRect();
    const stadium=rect(".app-fixture-stadium"),home=rect(".app-fixture-home");
    const away=rect(".app-fixture-club:not(.app-fixture-home)"),container=el.getBoundingClientRect();
    const line=el.querySelector(".app-fixture-stadium");
    const result={below:stadium.top>=Math.max(home.bottom,away.bottom)-1,
     contained:stadium.left>=container.left-1&&stadium.right<=container.right+1,
     singleLine:line.scrollWidth<=line.clientWidth+1};
    el.remove();return result;
   });
   assert.ok(value.below&&value.contained&&value.singleLine,
    "Tablet stadium "+JSON.stringify({width,value}));
  });
 }

 // SAF-01/02/03/04: mobile regressions on real loaded routes.
 for(const width of [320,390]){
  const profile={width,height:844,language:"it",theme:"dark"};
  await visit(profile,"/competitions/it-1/fixtures",async page=>{
   const geometry=await page.evaluate(()=>{
    const pane=document.querySelector(".fc-shell-content-scroll").getBoundingClientRect();
    const controls=[".app-fixtures-navigation","#app-fixtures-previous","#app-fixtures-round","#app-fixtures-next"].map(id=>{
     const r=document.querySelector("#competition-panel-fixtures "+id).getBoundingClientRect();
     return {left:r.left,right:r.right};
    });
    return {pane:{left:pane.left,right:pane.right},controls};
   });
   assert.ok(geometry.controls.every(r=>r.left>=geometry.pane.left-2&&r.right<=geometry.pane.right+2),
    "SAF-01 Fixtures must fit mobile content: "+JSON.stringify({width,geometry}));
   const measureControls=()=>page.evaluate(()=>{
    const current=document.getElementById("app-fixtures-current");
    const toolbar=document.querySelector("#competition-panel-fixtures .app-fixtures-toolbar");
    const navigation=toolbar.querySelector(".app-fixtures-navigation");
    const arrows=[...navigation.querySelectorAll(".app-fixtures-arrow")];
    const selector=navigation.querySelector(".app-fixtures-select");
    const pane=document.querySelector(".fc-shell-content-scroll").getBoundingClientRect();
    const wasHidden=current.hidden;
    const sample=()=>{
     const bar=toolbar.getBoundingClientRect(),nav=navigation.getBoundingClientRect();
     const button=current.getBoundingClientRect();
     return {barCenter:(bar.left+bar.right)/2,navCenter:(nav.left+nav.right)/2,
      navLeft:nav.left,navRight:nav.right,navTop:nav.top,
      buttonLeft:button.left,buttonRight:button.right,buttonTop:button.top,
      arrowWidths:arrows.map(x=>x.getBoundingClientRect().width),
      pickerWidth:selector.getBoundingClientRect().width};
    };
    current.hidden=false;const visible=sample();
    current.hidden=true;const hidden=sample();
    current.hidden=wasHidden;
    return {visible,hidden,pane:[pane.left,pane.right]};
   });
   const checkControls=(layout,label,maxPicker,maxArrow)=>{
    const {visible,hidden,pane}=layout;
    assert.ok(Math.abs(visible.navCenter-visible.barCenter)<=1&&
      Math.abs(hidden.navCenter-hidden.barCenter)<=1&&
      Math.abs(visible.navCenter-hidden.navCenter)<=1,
      "QA-02 V06 selector must stay truly centered with/without Reset: "+JSON.stringify({label,layout}));
    assert.ok(Math.abs(visible.buttonTop-visible.navTop)<=2&&
      visible.navRight<=visible.buttonLeft-2&&
      visible.navLeft>=pane[0]-2&&visible.buttonRight<=pane[1]+2,
      "QA-02 V06 Reset must fit alongside navigation: "+JSON.stringify({label,layout}));
    assert.ok(visible.pickerWidth<=maxPicker+1&&
      visible.arrowWidths.every(size=>size<=maxArrow+1),
      "QA-02 V06 compact picker/arrows: "+JSON.stringify({label,layout}));
   };
   const actionLayout=await measureControls();
   checkControls(actionLayout,width+"px",width<=360?118:132,width<=360?28:30);
   // Test actual browser hit targets, not just z-index source declarations.
   // The 30-option popup must stay within the scrolling pane and cover links.
   await page.waitForFunction(()=>!document.getElementById('app-fixtures-round')?.disabled&&
    !!document.querySelector('#app-fixtures-list .app-fixture-match'));
   await page.locator('#app-fixtures-round').click();
   await page.waitForFunction(()=>!document.getElementById('app-fixtures-picker').hidden);
   const dropdown=await page.evaluate(()=>{
    const menu=document.getElementById('app-fixtures-picker'),pane=document.querySelector('.fc-shell-content-scroll');
    const bounds=menu.getBoundingClientRect(),visible=pane.getBoundingClientRect();
    const x=Math.min(bounds.right-12,bounds.left+20),y=Math.min(bounds.bottom-12,bounds.top+18);
    const hit=document.elementFromPoint(x,y);
    return {placement:menu.dataset.menuPlacement,top:bounds.top,bottom:bounds.bottom,
     paneTop:visible.top,paneBottom:visible.bottom,hit:hit===menu||menu.contains(hit),
     height:bounds.height,expanded:document.getElementById('app-fixtures-round').getAttribute('aria-expanded')};
   });
   assert.ok(['above','below'].includes(dropdown.placement)&&dropdown.height>=30&&
    dropdown.top>=dropdown.paneTop-2&&dropdown.bottom<=dropdown.paneBottom+2&&
    dropdown.hit&&dropdown.expanded==='true',
    'Matchday dropdown must overlay fixture cards inside the viewport: '+JSON.stringify({width,dropdown}));
   await page.locator('#app-fixtures-picker [data-fixture-round-choice="2"]').click();
   await page.waitForFunction(()=>document.getElementById('app-fixtures-round-number')?.textContent?.trim()==='2');
   assert.equal(await page.locator('#app-fixtures-picker').isHidden(),true,'Selecting matchday closes menu');
   await page.locator('#app-fixtures-round').click();
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('#app-fixtures-picker').isHidden(),true,'Escape closes menu');
   if(width===390){
    // Four responsive widths in one browser session, without extra navigation.
    // Stress only DOM text geometry; never create sporting match data.
    for(const phoneWidth of [320,360,375,390]){
     await page.setViewportSize({width:phoneWidth,height:844});
     const sample=await page.evaluate(()=>{
      const row=document.querySelector('#app-fixtures-list .app-fixture-match');
      const club=row.querySelector('.app-fixture-club'),label=club.querySelector('.app-fixture-name');
      const compact=label.querySelector('.app-fixture-name-compact'),full=label.querySelector('.app-fixture-name-full');
      const logo=club.querySelector('.app-world-club-crest-placeholder');
      const old=compact.textContent;compact.textContent='Münchner Freiheit';
      const name=label.getBoundingClientRect(),track=club.getBoundingClientRect(),crest=logo.getBoundingClientRect();
      const lineHeight=parseFloat(getComputedStyle(label).lineHeight);
      const compactVisible=getComputedStyle(compact).display!=='none'&&getComputedStyle(full).display==='none';
      compact.textContent=old;
      const height=row.getBoundingClientRect().height;
      const skeleton=document.getElementById('app-fixtures-skeleton'),prior=skeleton.style.display;
      skeleton.style.display='grid';
      const skeletonRow=skeleton.querySelector('.app-fixture-match');
      const skeletonHeight=skeletonRow.getBoundingClientRect().height;
      const middle=(match)=>{
       const home=match.querySelector('.app-fixture-home').getBoundingClientRect();
       const away=match.querySelector('.app-fixture-club:not(.app-fixture-home)').getBoundingClientRect();
       const score=match.querySelector('.app-fixture-score').getBoundingClientRect();
       const target=(home.top+home.height/2+away.top+away.height/2)/2;
       return {delta:score.top+score.height/2-target,
        x:score.left+score.width/2-match.getBoundingClientRect().left,
        resultDisplay:getComputedStyle(match.querySelector('.app-fixture-result')).display};
      };
      const loadedAlignment=middle(row),skeletonAlignment=middle(skeletonRow);
      skeleton.style.display=prior;
      return {compactVisible,left:name.left,right:name.right,bottom:name.bottom,
       height:name.height,trackRight:track.right,trackBottom:track.bottom,
       crestRight:crest.right,lineHeight,rowHeight:height,skeletonHeight,
       loadedAlignment,skeletonAlignment};
     });
     assert.ok(sample.compactVisible&&sample.left>=sample.crestRight-1&&
      sample.right<=sample.trackRight+1&&sample.bottom<=sample.trackBottom+1&&
      sample.height<=2*sample.lineHeight+3,
      'Canonical long compactName stays in two lines within its club track: '+JSON.stringify({phoneWidth,sample}));
     assert.ok(sample.rowHeight<=124&&sample.skeletonHeight<=124,
      'Compact mobile fixture cards reserve at most 124px in the ordinary two-row case: '+JSON.stringify({phoneWidth,sample}));
     assert.ok(Math.abs(sample.rowHeight-sample.skeletonHeight)<=8,
      'Loading skeleton must reserve the match row height: '+JSON.stringify({phoneWidth,sample}));
     assert.ok(sample.loadedAlignment.resultDisplay==='grid'&&sample.skeletonAlignment.resultDisplay==='grid'&&
      Math.abs(sample.loadedAlignment.delta)<=1.5&&Math.abs(sample.skeletonAlignment.delta)<=1.5&&
      Math.abs(sample.loadedAlignment.x-sample.skeletonAlignment.x)<=1,
      'Loaded score and skeleton score must share the home/away midpoint: '+
       JSON.stringify({phoneWidth,sample}));
    }
    await page.setViewportSize({width,height:844});
   }
   if(width===390){
    for(const desktop of [768,1440]){
     await page.setViewportSize({width:desktop,height:900});
     checkControls(await measureControls(),desktop+"px",168,32);
    }
    await page.setViewportSize({width,height:844});
   }
   // The restoration-complete marker is written only after the delayed
   // two-frame restorer has stopped ignoring user scroll events.
   await page.waitForFunction(()=>{
    const strip=document.querySelector(".app-competition-tabs");
    return document.documentElement.dataset.fcTabsRestored==="true"&&
     strip&&strip.scrollWidth-strip.clientWidth>120;
   });
   await page.locator(".app-competition-tabs").evaluate(el=>{el.scrollLeft=120});
   const storageKey="football-conductor:competition-tabs-scroll:/competitions/it-1";
   await page.waitForFunction(key=>{
    const strip=document.querySelector(".app-competition-tabs");
    return strip?.scrollLeft>65&&Number(sessionStorage.getItem(key))>65;
   },storageKey);
   await page.reload({waitUntil:"domcontentloaded"});
   // Assert persisted real position, not an intermediate first-paint zero.
   await page.waitForFunction(()=>document.querySelector(".app-competition-tabs")?.scrollLeft>65);
   const restored=await page.locator(".app-competition-tabs").evaluate(el=>el.scrollLeft);
   assert.ok(restored>65,"SAF-02 parser-time tab offset "+width+": "+restored);
  });
  await visit(profile,"/clubs/it/1/overview",async page=>{
   await page.waitForFunction(()=>document.documentElement.dataset.clubReady==="true");
   await page.locator(".club-tabs").evaluate(el=>{el.scrollLeft=80});
   await page.locator('.club-tabs a[href*="/fixtures"]').click();
   const offset=await page.locator(".club-tabs").evaluate(el=>el.scrollLeft);
   assert.ok(offset>40,"SAF-04 club tab offset must survive view switch: "+offset);
   assert.equal(await page.locator(".club-header-division").count(),0,"No obsolete league row in the header");
  });
  await visit(profile,"/clubs/it/1/overview",async page=>{
   await page.waitForFunction(()=>document.documentElement.dataset.clubReady==="true");
   const links=page.locator(".club-competition-name a[data-club-division-link]");
   const league=links.and(page.locator('a[href="/competitions/it-1/standings"]'));
   // clubReady marks the identity shell, not the asynchronously hydrated
   // competition summary. Wait for the actual link before testing its count.
   await league.waitFor({state:"visible"});
   assert.equal(await league.count(),1);
   const targets=await links.evaluateAll(nodes=>nodes.map(node=>new URL(node.href).pathname).sort());
   assert.deepEqual(targets,['/competitions/int-1/standings','/competitions/it-1/standings']);
   assert.equal(await links.and(page.locator('a[href="/competitions/int-1/standings"]')).isVisible(),true);
   await league.click();await page.waitForURL("**/competitions/it-1/standings**");
  });
 }

 // 404 regression: real HTTP error and centered app shell on responsive viewports.
 for(const sample of [
  {width:320,height:700,locale:'it',theme:'light'},
  {width:390,height:844,locale:'de',theme:'dark'},
  {width:768,height:900,locale:'fr',theme:'light'},
  {width:1440,height:900,locale:'en',theme:'dark'}
 ]){
  const context=await browser.newContext({viewport:{width:sample.width,height:sample.height}});
  await context.addInitScript(({locale,theme})=>{
   localStorage.setItem('football-conductor:language',locale);
   localStorage.setItem('football-conductor:theme',theme);
  },sample);
  try{
   const page=await context.newPage();
   const response=await page.goto('http://app.localhost:2000/not-a-404-route?lang='+sample.locale,{waitUntil:'domcontentloaded',timeout:30000});
   assert.equal(response?.status(),404,'404 response '+sample.width);
   const result=await page.evaluate(()=>{
    const main=document.querySelector('.fc404-main');
    const parts=['.fc404-code','#fc404-title','#fc404-description','.fc404-action']
      .map(selector=>document.querySelector(selector)?.getBoundingClientRect());
    if(!main||parts.some(rect=>!rect))return null;
    const area=main.getBoundingClientRect();
    const top=Math.min(...parts.map(rect=>rect.top)),bottom=Math.max(...parts.map(rect=>rect.bottom));
    return {locale:document.documentElement.lang,theme:document.documentElement.dataset.theme,
      selected:[...document.querySelectorAll('.fc-shell-nav a[aria-current="page"]')].map(el=>el.id),
      shell:!!document.querySelector('.fc-shell-sidebar')&&!!document.querySelector('.fc-shell-topbar')&&!!document.querySelector('.app-footer'),
      links:[...main.querySelectorAll('a[href]')].map(el=>el.getAttribute('href')),
      x:parts.map(rect=>Math.abs(rect.left+rect.width/2-(area.left+area.width/2))),
      y:Math.abs((top+bottom)/2-(area.top+area.height/2)),
      fits:bottom-top<=area.height,
      overflow:document.documentElement.scrollWidth-innerWidth};
   });
   assert.ok(result,'404 content must exist');
   assert.equal(result.locale,sample.locale);
   assert.equal(result.theme,sample.theme);
   assert.equal(result.shell,true);
   assert.deepEqual(result.links.map(href=>new URL(href,page.url()).pathname),['/dashboard']);
   assert.deepEqual(result.selected,[],'404 must not activate Dashboard in sidebar');
   assert.ok(result.x.every(offset=>offset<5),'404 horizontal centering '+sample.width);
   if(result.fits)assert.ok(result.y<5,'404 vertical centering '+sample.width);
   assert.ok(result.overflow<=2,'404 horizontal overflow '+sample.width);
   checks.push({route:'/not-a-404-route',width:sample.width,status:404,centered:true});
  }finally{await context.close()}
 }
}finally{await browser.close()}
mkdirSync("int24-browser-artifacts",{recursive:true});
writeFileSync("int24-browser-artifacts/fe-02-"+engine+"-geometry.json",JSON.stringify({engine,checks},null,2));
console.log("FE-02 "+engine+" responsive PASS: "+checks.length+" route/viewport cases");
