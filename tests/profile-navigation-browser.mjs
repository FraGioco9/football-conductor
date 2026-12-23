import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';
const playwright=await import(process.env.FC_ACCOUNT_PLAYWRIGHT||'playwright');
const browser=await playwright[process.env.FC_AUTH_BROWSER||'chromium'].launch({headless:true,...(process.env.FC_ACCOUNT_CHROME&&process.env.FC_AUTH_BROWSER!=='webkit'?{executablePath:process.env.FC_ACCOUNT_CHROME,args:['--no-sandbox']}: {})});
const preview=createPreviewServer({subdomains:true,devPreview:false});
let checks=0;
// A document navigation may detach the source execution context before the
// held destination responds (Chromium/WebKit). Capture source state in the
// real click task, after the production handler, and again at pagehide.
// Preserve the held HTTP request and independently assert the destination.
async function recordNavigationSource(page,selector,key){
 await page.evaluate(({selector,key})=>{
  const target=document.querySelector(selector);
  if(!target)throw Error('Missing source target '+selector);
  const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};
  const capture=()=>{
   const account=document.getElementById('app-nav-profile'),drawer=document.getElementById('shell-sidebar');
   return {identity:account.dataset.shellIdentity,busy:account.getAttribute('aria-busy'),svg:account.querySelector('svg').innerHTML,
    position:rect(account),search:rect(document.querySelector('.fc-shell-search')),
    drawerOpen:drawer.hasAttribute('data-open'),workspaceInert:document.querySelector('.fc-shell-workspace').inert};
  };
  const frames=[];
  const save=()=>sessionStorage.setItem(key,JSON.stringify(frames));
  target.addEventListener('click',()=>{
   frames.push(capture());
   window.dispatchEvent(new Event('fc:navigation-change'));
   frames.push(capture());save();
  },{once:true});
  window.addEventListener('pagehide',()=>{if(frames.length){frames.push(capture());save()}},{once:true});
 },{selector,key});
}
async function navigationSourceFrames(page,key){
 const frames=await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)||'[]'),key);
 assert.ok(frames.length>=2,'Source click and navigation-change snapshots required');
 return frames;
}
try{
 preview.listen(2000,'127.0.0.1');await once(preview,'listening');
 const labels={en:'Profile',de:'Profil',es:'Perfil',fr:'Profil',it:'Profilo'};
 for(const language of Object.keys(labels))for(const width of [320,390,1440])for(const authenticated of [false,true]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   await context.addInitScript(lang=>localStorage.setItem('football-conductor:language',lang),language);
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   let permissionReads=0;
   await page.route('**/api/account/permissions',r=>{permissionReads++;return r.fulfill({status:authenticated?200:401,json:authenticated?{permissions:[]}:{}})});
   let sessions=0, sessionLists=0;const sessionOrigins=[];
   const delayProfile=authenticated&&language==='en'&&width===1440;
   let releaseProfile;
   const profileGate=new Promise(resolve=>{releaseProfile=resolve;});
   await page.route('**/api/account/session',async r=>{
    sessions++;sessionOrigins.push(new URL(r.request().frame().url()).pathname);
    if(delayProfile&&sessions===1)await profileGate;
    await r.fulfill({status:authenticated?200:401,contentType:'application/json',body:authenticated?JSON.stringify({authenticated:true,actor:{id:'synthetic-player',email:'synthetic@example.invalid'},csrfToken:'a'.repeat(64),permissions:[],profile:width===1440?{username:null,nationality:null,city:null}:{username:'synthetic_player',nationality:'IT',city:'Rome'}}):'{}'});
   });
   await page.route('**/api/account/sessions',r=>{
    sessionLists++;
    return r.fulfill({status:200,contentType:'application/json',body:'{"sessions":[]}'});
   });
   await page.goto('http://app.localhost:2000/dashboard');
   const profile=page.locator('#app-nav-profile');await profile.waitFor();
   if(!authenticated)await page.waitForFunction(()=>document.querySelector('#app-nav-profile')?.dataset.shellIdentity==='signin');
   assert.equal(await profile.evaluate(el=>el.closest('header')!==null),true);
   assert.equal(new URL(await page.locator('.app-brand').getAttribute('href'),page.url()).pathname,'/dashboard');
   if(language==='en')assert.equal(new URL(await profile.getAttribute('href'),page.url()).searchParams.has('lang'),false);
   assert.equal(await page.locator('.fc-shell-nav #app-nav-profile').count(),0);
   assert.equal(sessions,0,'Public page load does not probe player session');
   await page.waitForFunction(()=>performance.getEntriesByName(location.origin+'/api/account/permissions').length===1);
   assert.equal(permissionReads,1,'One permission read on the public page');
   await profile.click();
   if(authenticated){
    await page.waitForURL(url=>url.pathname==='/account');
    if(delayProfile){
     try{
      const loading=page.locator('#protected[aria-busy=true][inert]');
      await loading.locator('#profile-panel .app-skeleton-bar').first().waitFor();
      assert.equal(await loading.locator('#profile-panel .app-skeleton-bar:visible').count(),4);
      assert.equal(await page.getByText('Checking your session').count(),0);
     }finally{releaseProfile();}
    }
    await page.locator('#protected[aria-busy=false]').waitFor();
    assert.equal(sessions,1,'Account performs one authoritative session GET');
    const accountIcon=page.locator('#app-nav-profile svg');
    assert.equal(await accountIcon.locator('circle').count(),2);
    assert.equal(await accountIcon.locator('circle').first().getAttribute('r'),'9.5');
    assert.equal(await accountIcon.getAttribute('width'),'18');
    assert.equal(await accountIcon.getAttribute('height'),'18');
    assert.deepEqual(sessionOrigins,['/account']);
    await page.locator('#app-nav-profile').click();
    assert.equal(sessions,1,'clicking current Account does not reload or probe');
    assert.equal(permissionReads,1,'Account must not duplicate the public permission read');
    assert.equal(await page.locator('#protected .app-skeleton-bar').count(),0);
    assert.equal(await page.locator('.fc-shell-topbar').isVisible(),true);
    assert.equal(await page.locator('#fc-skip-link').getAttribute('href'),'#main-content');
    assert.equal(await page.locator('.fc-shell-topbar #app-nav-profile[aria-current="page"]').getAttribute('id'),'app-nav-profile');
    assert.equal(await page.locator('h1').textContent(),labels[language]);
    assert.equal(await page.locator('#identity').textContent(),'synthetic@example.invalid');
    assert.equal(await page.locator('#username-row').isVisible(),true);
    assert.equal(await page.locator('#nationality-row').isVisible(),true);
    assert.equal(await page.locator('#city-row').isVisible(),true);
    if(width!==1440){
     assert.equal(await page.locator('#username-value').textContent(),'synthetic_player');
     const country=new Intl.DisplayNames([language],{type:'region'}).of('IT');
     assert.equal(await page.locator('#nationality-value').textContent(),country);
     assert.equal(await page.locator('#city-value').textContent(),'Rome');
    }
    const table=await page.locator('#profile-panel .app-profile-table').boundingBox();
    const layout=await page.locator('.app-profile').boundingBox();
    const title=await page.locator('#title').boundingBox();
    const signOut=await page.locator('#logout-button').boundingBox();
    assert.ok(Math.abs((table.x+table.width/2)-(layout.x+layout.width/2))<1,'Table is centered');
    assert.ok(Math.abs(title.x-layout.x)<1,'Title stays at the start of the page');
    assert.ok(Math.abs((signOut.x+signOut.width)-(table.x+table.width))<1,'Sign out aligns with the table edge');
    assert.equal(await page.locator('#change-form').isVisible(),false);
    assert.equal(await page.locator('#profile-tab').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('[data-profile-edit]').count(),3);
    assert.equal(await page.locator('#edit-profile-form').isVisible(),false);
    await page.locator('[data-profile-edit="city"]').click();
    const cancel=await page.locator('#cancel-profile-button').boundingBox();
    const save=await page.locator('#save-profile-button').boundingBox();
    assert.ok(Math.abs(cancel.y-save.y)<1&&save.x-(cancel.x+cancel.width)>=12);
    assert.ok(Math.abs(cancel.width-save.width)<1&&Math.abs(cancel.height-save.height)<1);
    if(language==='en'){
     assert.equal(await page.locator('#cancel-profile-button').textContent(),'Cancel');
     assert.equal(await page.locator('#save-profile-button').textContent(),'Save');
    }
    await page.locator('#cancel-profile-button').click();
    await page.locator('#profile-tab').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#security-tab').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('#profile-panel .app-profile-table').isVisible(),false);
    const securityTable=page.locator('#security-panel .app-profile-table');
    assert.deepEqual(await securityTable.locator('th').evaluateAll(cells=>cells.map(cell=>cell.id)),
     ['security-email-label','security-password-label']);
    assert.equal(await page.locator('#security-email-value').textContent(),'synthetic@example.invalid');
    assert.equal(await page.locator('#security-password-mask').textContent(),'********');
    const securityBounds=await securityTable.boundingBox();
    assert.ok(Math.abs(securityBounds.x-table.x)<1&&Math.abs(securityBounds.width-table.width)<1);
    assert.equal(await page.locator('#change-email-form').isVisible(),false);
    assert.equal(await page.locator('#change-email-title').isVisible(),true);
    await page.locator('#change-title').click();
    assert.equal(await page.locator('#change-form').isVisible(),true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#change-form').isVisible(),false);
    assert.equal(await page.locator('#change-title').getAttribute('aria-expanded'),'false');
    if(language==='en'&&width===390){
     await page.route('**/api/account/change-email',async route=>{
      assert.equal(route.request().headers()['x-csrf-token'],'a'.repeat(64));
      assert.deepEqual(route.request().postDataJSON(),{email:'updated@example.invalid',currentPassword:'current-password-2026'});
      await route.fulfill({status:202,json:{accepted:true,verificationRequired:true}});
     });
     await page.locator('#change-email-title').click();
     await page.locator('#change-email-form [name=email]').fill('updated@example.invalid');
     await page.locator('#change-email-form [name=currentPassword]').fill('current-password-2026');
     await page.locator('#change-email-button').click();
     await page.locator('#status[data-kind=success]').filter({hasText:'both addresses'}).waitFor();
     await page.locator('#profile-tab').click();
     assert.equal(await page.locator('#identity').textContent(),'synthetic@example.invalid');
     let current={username:'synthetic_player',nationality:'IT',city:'Rome'};
     for(const [field,value,display] of [['username','renamed_player','renamed_player'],['city','Milan','Milan'],['nationality','FR','France']]){
      const expected={...current,[field]:value};
      await page.route('**/api/account/profile',async route=>{
       assert.deepEqual(route.request().postDataJSON(),{[field]:value});
       await route.fulfill({status:200,json:{profile:expected}});
      },{times:1});
      const pencil=page.locator(`[data-profile-edit="${field}"]`);
      await pencil.click();
      const form=page.locator(`#${field}-row #edit-profile-form`);
      assert.equal(await form.locator('input:visible, [role=combobox]:visible').count(),1);
      const input=form.locator(`[name="${field}"]`);
      if(field==='nationality'){
       const dropdown=form.getByRole('combobox');
       assert.equal(await input.isVisible(),false);
       await dropdown.click();
       const list=form.getByRole('listbox');
       await list.waitFor();
       await page.keyboard.press('Escape');
       assert.equal(await list.isVisible(),false);
       assert.equal(await form.isVisible(),true);
       await dropdown.click();
       await list.locator('[data-menu-value="'+value+'"]').click();
       assert.equal(await dropdown.getAttribute('aria-expanded'),'false');
      }else await input.fill(value);
      await form.locator('#save-profile-button').click();
      await page.locator(`#${field}-value`).filter({hasText:display}).waitFor();
      assert.equal(await pencil.getAttribute('aria-expanded'),'false');
      current=expected;
     }
     await page.locator('[data-profile-edit="city"]').click();
     await page.locator('#edit-profile-form [name=city]').fill('Uncommitted');
     await page.locator('#cancel-profile-button').click();
     assert.equal(await page.locator('#city-value').textContent(),'Milan');
    }
    assert.equal(await page.locator('#security, #delete-form, #revoke-button').count(),0);
    assert.equal(sessionLists,0,'Profile does not request the session list');
   }else{
    await page.waitForURL(url=>url.pathname==='/account/login');
    assert.ok(sessions<=1,'anonymous path never duplicates session GET');
    assert.ok(sessionOrigins.every(path=>path==='/account'||path==='/account/login'),'no source session GET');
    assert.equal(new URL(page.url()).searchParams.get('next'),null);
    await page.route('**/api/account/login',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
    await page.locator('[name=email]').fill('synthetic@example.invalid');
    await page.locator('[name=password]').fill('synthetic-password-123');
    await page.locator('#submit').click();await page.waitForURL(url=>url.pathname==='/dashboard');
   }
   assert.equal(new URL(page.url()).hostname,'app.localhost');
   assert.equal(await page.locator('html').getAttribute('lang'),language);
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close();}
 }
 const journey=await browser.newContext();
 try{
  const page=await journey.newPage();let attempts=0;
  await page.route('**/api/account/session',r=>r.fulfill({status:401,contentType:'application/json',body:'{}'}));
  await page.route('**/api/account/login',r=>r.fulfill({status:++attempts===1?401:200,contentType:'application/json',body:'{}'}));
  await page.goto('http://app.localhost:2000/calendar?season=1&week=3');
  const previous=page.url();await page.locator('#app-nav-profile').click();
  await page.waitForURL(url=>url.pathname==='/account/login');
  assert.equal(new URL(page.url()).searchParams.has('next'),false);
  await page.locator('#register-link').click();await page.locator('#login-link').click();
  await page.reload();
  for(let attempt=0;attempt<2;attempt++){
   await page.locator('[name=email]').fill('synthetic@example.invalid');
   await page.locator('[name=password]').fill('synthetic-password-123');
   await page.locator('#submit').click();
   if(attempt===0){await page.locator('#message[data-kind="error"]').filter({hasText:/credentials/i}).waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem('football-conductor:login-return')),new URL(previous).pathname+new URL(previous).search);}
  }
  await page.waitForURL(previous);checks++;
 }finally{await journey.close()}
 const tabs=await browser.newContext();
 try{
  await tabs.route('**/api/account/session',r=>r.fulfill({status:401,contentType:'application/json',body:'{}'}));
  await tabs.route('**/api/admin/**',r=>r.fulfill({status:401,contentType:'application/json',body:'{}'}));
  await tabs.route('**/api/account/login',r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
  const pages=[];
  for(const route of ['/calendar?season=1&week=3','/clubs?q=Rome','/admin']){
   const page=await tabs.newPage();await page.goto('http://app.localhost:2000'+route);const previous=page.url();
   await page.locator('#app-nav-profile').click();
   await page.waitForURL(url=>/^\/account\/login\/?$/.test(url.pathname));
   assert.equal(new URL(page.url()).searchParams.has('next'),false);pages.push([page,previous]);
  }
  for(const [page,previous] of pages){
   await page.locator('[name=email]').fill('synthetic@example.invalid');
   await page.locator('[name=password]').fill('synthetic-password-123');await page.locator('#submit').click();
   await page.waitForURL(previous);checks++;
  }
 }finally{await tabs.close()}
 const fallback=await browser.newContext();
 try{
  const page=await fallback.newPage(),visited=[],origins=[];
  await page.route('**/api/account/permissions',r=>r.fulfill({status:503,json:{}}));
  page.on('request',r=>{if(r.isNavigationRequest())visited.push(new URL(r.url()).pathname)});
  await page.route('**/api/account/session',r=>{origins.push(new URL(r.request().frame().url()).pathname);return r.fulfill({status:404,contentType:'application/json',body:'{}'})});
  await page.goto('http://app.localhost:2000/dashboard');await page.locator('#app-nav-profile').click();
  await page.waitForURL(url=>url.pathname==='/account');await page.locator('#login-link').waitFor();
  assert.deepEqual(origins,['/account']);assert.deepEqual(visited,['/dashboard','/account']);assert.equal(await page.locator('#protected').isVisible(),false);checks++;
 }finally{await fallback.close()}
 // A session that expires after the permission hint was obtained must not
 // trigger another session request on Login or lose the original return path.
 const expired=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const page=await expired.newPage(),origins=[],visited=[];
  await page.route('**/api/account/permissions',r=>r.fulfill({status:200,json:{permissions:[]}}));
  await page.route('**/api/account/session',r=>{origins.push(new URL(r.request().frame().url()).pathname);return r.fulfill({status:401,json:{}})});
  page.on('request',r=>{if(r.isNavigationRequest())visited.push(new URL(r.url()).pathname)});
  await page.goto('http://app.localhost:2000/calendar?season=1&week=3');
  const source=new URL(page.url());
  const account=page.locator('#app-nav-profile');
  assert.equal(await account.getAttribute('data-shell-identity'),'account');
  await account.click();
  await page.waitForURL(url=>url.pathname==='/account/login');
  await page.waitForFunction(()=>document.readyState==='complete');
  assert.deepEqual(origins,['/account'],'expired Account has one authoritative GET; Login skips duplicate');
  assert.deepEqual(visited,['/calendar','/account','/account/login']);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('football-conductor:login-return')),source.pathname+source.search);
  assert.equal(await page.locator('#app-nav-profile').getAttribute('data-shell-identity'),'signin');checks++;
 }finally{await expired.close()}
 // Confirmed guest: hold the destination response and inspect the source page
 // during the transition. No interim Account label, icon or extra navigation.
 const guest=await browser.newContext({viewport:{width:390,height:844}});
 try{
  await guest.addInitScript(()=>sessionStorage.setItem('fc:player:anonymous:v1','1'));
  const page=await guest.newPage(),visited=[];let sessionProbes=0,releaseLogin,loginRequested;
  const gate=new Promise(resolve=>{releaseLogin=resolve}),requested=new Promise(resolve=>{loginRequested=resolve});
  await page.route('**/api/account/permissions',r=>r.fulfill({status:401,json:{}}));
  await page.route('**/api/account/session',r=>{sessionProbes++;return r.fulfill({status:401,json:{}})});
  await page.route('**/account/login',async r=>{loginRequested();await gate;await r.continue()});
  page.on('request',r=>{if(r.isNavigationRequest())visited.push(new URL(r.url()).pathname)});
  await page.goto('http://app.localhost:2000/dashboard');
  const link=page.locator('#app-nav-profile');await link.waitFor();
  assert.equal(await link.getAttribute('data-shell-identity'),'signin');
  const before=await link.boundingBox(),search=await page.locator('.fc-shell-search').boundingBox();
  await recordNavigationSource(page,'#app-nav-profile','qa:guest-source');
  const click=link.click();
  try{await Promise.race([requested,click.then(()=>requested)]);}finally{releaseLogin()}
  await click;await page.waitForURL(url=>url.pathname==='/account/login');
  for(const frame of await navigationSourceFrames(page,'qa:guest-source')){
   assert.equal(frame.identity,'signin');assert.equal(frame.busy,'true');
   assert.deepEqual(frame.position,before);assert.deepEqual(frame.search,search);
  }
  assert.equal(await page.locator('#app-nav-profile').getAttribute('data-shell-identity'),'signin');
  // Login consumes the skip-probe marker synchronously in its own deferred
  // controller. Unrelated world requests need not become globally idle.
  await page.waitForFunction(()=>document.readyState==='complete'&&
   document.documentElement.dataset.accountReady==='true'&&
   sessionStorage.getItem('fc:player:skip-login-session-probe:v1')===null);
  assert.equal(sessionProbes,0,'Confirmed guest must not reissue the session GET on Login');
  await page.locator('#app-nav-profile').click();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(sessionProbes,0,'Clicking Sign in on Login must not probe or reload');
  assert.deepEqual(visited,['/dashboard','/account/login']);checks++;
 }finally{await guest.close()}
 // A visible Sign in with an unconfirmed session (local Guest preview or
 // storage unavailable) must not issue a session request on the source page.
 // Login remains responsible for a single real restore check.
 const unknownGuest=await browser.newContext({viewport:{width:390,height:844}});
 try{
  await unknownGuest.addInitScript(()=>{window.fcNavigationPreview={current:()=>({signedIn:false,president:false,coach:false,club:null})}});
  const page=await unknownGuest.newPage(),api=[],visited=[];
  let releaseLogin,loginRequested;
  const gate=new Promise(resolve=>{releaseLogin=resolve}),requested=new Promise(resolve=>{loginRequested=resolve});
  await page.route('**/api/account/permissions',r=>r.fulfill({status:503,json:{}}));
  await page.route('**/api/account/session',r=>{api.push(new URL(r.request().frame().url()).pathname);return r.fulfill({status:401,json:{}})});
  await page.route('**/account/login',async r=>{loginRequested();await gate;await r.continue()});
  page.on('request',r=>{if(r.isNavigationRequest())visited.push(new URL(r.url()).pathname)});
  await page.goto('http://app.localhost:2000/dashboard');
  const link=page.locator('#app-nav-profile');
  assert.equal(await link.getAttribute('data-shell-identity'),'signin');
  const svg=await link.locator('svg').innerHTML();
  assert.match(svg,/M9 5\.5V4\.5/);
  assert.equal(await link.locator('svg path').getAttribute('stroke-width'),'1.8');
  const position=await link.boundingBox();
  await recordNavigationSource(page,'#app-nav-profile','qa:unknown-guest-source');
  const click=link.click();
  try{
   await Promise.race([requested,click.then(()=>requested)]);
   assert.deepEqual(api,[],'Sign in has no source session GET');
  }finally{releaseLogin()}
  await click;await page.waitForURL(url=>url.pathname==='/account/login');
  for(const frame of await navigationSourceFrames(page,'qa:unknown-guest-source')){
   assert.equal(frame.svg,svg);assert.deepEqual(frame.position,position);
  }
  await page.waitForFunction(()=>document.readyState==='complete');
  await page.waitForFunction(()=>performance.getEntriesByName(location.origin+'/api/account/session').length===1);
  assert.deepEqual(api,['/account/login'],'one destination restore GET');
  assert.deepEqual(visited,['/dashboard','/account/login']);checks++;
 }finally{await unknownGuest.close()}
 // Club-colored sidebar: hover must remain visible for both themes and
 // even the extreme and identical palettes; selected links must not change.
 const clubHover=await browser.newContext({viewport:{width:1440,height:900}});
 try{
  const page=await clubHover.newPage();
  await page.route('**/api/account/permissions',r=>r.fulfill({status:401,json:{}}));
  await page.goto('http://app.localhost:2000/dashboard');
  const sidebar=page.locator('#shell-sidebar'),inactive=sidebar.locator('#app-nav-settings'),active=sidebar.locator('#app-nav-dashboard');
  const appearance=el=>el.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.backgroundImage,s.boxShadow,s.color]});
  for(const theme of ['dark','light'])for(const colors of [['#FFFFFF','#FFFFFF'],['#000000','#000000'],['#182B2D','#182B2D'],['#B51B35','#F0C433']]){
   await page.evaluate(({theme,colors})=>{
    document.documentElement.dataset.theme=theme;
    const sidebar=document.getElementById('shell-sidebar');
    sidebar.setAttribute('data-club-colors','');
    sidebar.style.setProperty('--club-primary',colors[0]);
    sidebar.style.setProperty('--club-secondary',colors[1]);
   },{theme,colors});
   await page.mouse.move(0,0);
   const idle=await appearance(inactive),selected=await appearance(active);
   await inactive.hover();
   assert.notDeepEqual(await appearance(inactive),idle,'Inactive hover must differ from idle: '+theme+' '+colors.join('/'));
   assert.notEqual((await appearance(inactive))[2],'none','Hover must show a visible inset outline');
   await active.hover();
   assert.deepEqual(await appearance(active),selected,'Selected link must not change on hover');
   checks++;
  }
 }finally{await clubHover.close()}
 // Touch drawer: no pointer highlight, including programmatic focus transfer,
 // mobile scrolling and club-themed links. Keyboard focus remains visible.
 const touchDrawer=await browser.newContext({viewport:{width:390,height:360},hasTouch:true,isMobile:true});
 try{
  const page=await touchDrawer.newPage();
  await page.goto('http://app.localhost:2000/dashboard');
  await page.emulateMedia({reducedMotion:'reduce'});
  const drawer=page.locator('#shell-sidebar'),menu=page.locator('#shell-menu'),close=drawer.locator('.shell-close');
  const inactive=drawer.locator('[data-nav01-clubs]'),selected=drawer.locator('#app-nav-dashboard');
  const appearance=el=>el.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.backgroundImage,s.boxShadow,s.color,s.outlineStyle]});
  const noBox=async el=>{
   const style=await el.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.boxShadow,s.outlineStyle,s.webkitTapHighlightColor]});
   assert.deepEqual(style.slice(0,3),['rgba(0, 0, 0, 0)','none','none']);
   assert.equal(style[3],'rgba(0, 0, 0, 0)');
  };
  await menu.tap();await drawer.waitFor({state:'visible'});
  await noBox(close);
  for(const theme of ['dark','light'])for(const club of [false,true]){
   await page.evaluate(({theme,club})=>{
    document.documentElement.dataset.theme=theme;
    const sidebar=document.getElementById('shell-sidebar');
    sidebar.toggleAttribute('data-club-colors',club);
    sidebar.style.setProperty('--club-primary','#B51B35');
    sidebar.style.setProperty('--club-secondary','#F0C433');
   },{theme,club});
   const idle=await appearance(inactive),active=await appearance(selected);
   await inactive.hover();
   assert.deepEqual(await appearance(inactive),idle,'Mobile links must not show hover');
   await drawer.locator('.fc-shell-nav').evaluate(n=>{n.scrollTop=n.scrollHeight});
   assert.ok(await drawer.locator('.fc-shell-nav').evaluate(n=>n.scrollTop>0),'Drawer must be scrollable');
   assert.deepEqual(await appearance(inactive),idle,'Scrolling must not highlight a link');
   assert.deepEqual(await appearance(selected),active,'Scrolling preserves the current route');
   await drawer.locator('.fc-shell-nav').evaluate(n=>{n.scrollTop=0});
   await page.mouse.move(380,0);
   checks++;
  }
  await close.tap();await drawer.waitFor({state:'hidden'});await noBox(menu);
  await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');
  assert.equal(await menu.evaluate(n=>document.activeElement===n),true);
  assert.notEqual(await menu.evaluate(n=>getComputedStyle(n).outlineStyle),'none','Keyboard focus must remain visible');
  await page.keyboard.press('Enter');await drawer.waitFor({state:'visible'});
  // Visibility may precede post-paint focus recovery in WebKit. Require
  // real focus on Close, never a synthetic focus() in the test itself.
  const visibleKeyboardRing=async selector=>{
   try{
    // One coherent observation must remain true past the 600ms keyboard
    // recovery window. A transient ring followed by lost focus is a failure,
    // not a successful wait plus a second, timing-dependent DOM read.
    // waitForFunction polls synchronously: an async predicate is a truthy
    // Promise even when it eventually resolves false. Explicitly await and
    // assert a boolean from a bounded in-page observation instead.
    const stable=await page.evaluate(selector=>new Promise(resolve=>{
     const visibleRing=()=>{
      const el=document.querySelector(selector);
      if(!el||document.activeElement!==el||
         el.getAttribute('data-shell-keyboard-ring')!==''||
         !document.documentElement.hasAttribute('data-shell-keyboard-focus')||
         document.documentElement.hasAttribute('data-shell-pointer-focus'))return false;
      const style=getComputedStyle(el);
      return style.outlineStyle!=='none'&&parseFloat(style.outlineWidth)>=2;
     };
     let stableSince=null,frame=0;
     const finish=value=>{
      cancelAnimationFrame(frame);clearTimeout(timeout);resolve(value);
     };
     const sample=now=>{
      if(visibleRing()){
       if(stableSince===null)stableSince=now;
       if(now-stableSince>=700){finish(true);return;}
      }else stableSince=null;
      frame=requestAnimationFrame(sample);
     };
     const timeout=setTimeout(()=>finish(false),30000);
     frame=requestAnimationFrame(sample);
    }),selector);
    assert.equal(stable,true,'Actual keyboard focus and ring must persist for 700ms');
   }catch(error){
    const state=await page.evaluate(selector=>{
     const el=document.querySelector(selector),style=getComputedStyle(el),sidebar=document.getElementById('shell-sidebar');
     return {active:document.activeElement?.outerHTML.slice(0,400),target:el.outerHTML,outline:style.outline,
      keyboard:document.documentElement.hasAttribute('data-shell-keyboard-focus'),pointer:document.documentElement.hasAttribute('data-shell-pointer-focus'),
      open:sidebar.hasAttribute('data-open'),entered:sidebar.hasAttribute('data-drawer-entered'),inert:sidebar.inert};
    },selector);
    throw new Error('Keyboard ring '+selector+': '+JSON.stringify(state),{cause:error});
   }
  };
  await visibleKeyboardRing('#shell-sidebar .shell-close');
  await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
  await visibleKeyboardRing('#shell-menu');
  // Space must retain native button activation and keyboard focus.
  for(let cycle=0;cycle<3;cycle++){
   await page.keyboard.press('Space');await drawer.waitFor({state:'visible'});
   await visibleKeyboardRing('#shell-sidebar .shell-close');
   // Keep the real press/release semantics and require the drawer to stay
   // open while Space is held. Capture a useful diagnostic on failure.
   await page.keyboard.down('Space');
   assert.equal(await drawer.isVisible(),true,'Space activates on release, not keydown');
   await page.keyboard.up('Space');
   try{await drawer.waitFor({state:'hidden'});}
   catch(error){
   const state=await page.evaluate(()=>({active:document.activeElement?.outerHTML.slice(0,300),open:document.getElementById('shell-sidebar').hasAttribute('data-open'),keyboard:document.documentElement.hasAttribute('data-shell-keyboard-focus')}));
   throw new Error('Space close cycle '+cycle+': '+JSON.stringify(state),{cause:error});
   }
   await visibleKeyboardRing('#shell-menu');
  }
  // A real tap switches modality back, with no keyboard ring or tap box.
  await menu.tap();await drawer.waitFor({state:'visible'});await noBox(close);
  assert.equal(await close.getAttribute('data-shell-keyboard-ring'),null);
  await close.tap();await drawer.waitFor({state:'hidden'});await noBox(menu);
 }finally{await touchDrawer.close()}
 // Mobile cross-page navigation retains the drawer while the new document
 // is pending; same-page clicks do not reload the document.
 const drawerNavigation=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'no-preference'});
 try{
  const page=await drawerNavigation.newPage();
  let unblock,requestSeen;
  const gate=new Promise(r=>unblock=r),seen=new Promise(r=>requestSeen=r);
  await page.route('**/settings',async route=>{requestSeen();await gate;await route.continue()});
  await page.goto('http://app.localhost:2000/dashboard');
  const drawer=page.locator('#shell-sidebar'),menu=page.locator('#shell-menu');
  assert.equal(await drawer.evaluate(n=>getComputedStyle(n).visibility),'hidden');
  // Arm the sampler before the tap. A CSS declaration alone does not prove
  // that the drawer actually travels through intermediate positions.
  const armMotion=opening=>page.evaluate(opening=>{
   const drawer=document.getElementById('shell-sidebar'),backdrop=drawer.nextElementSibling;
   window.__drawerMotion=new Promise(resolve=>{
    const observer=new MutationObserver(()=>{
     if(drawer.hasAttribute('data-open')!==opening)return;
     observer.disconnect();
     const started=performance.now(),frames=[];
     function sample(now){
      const rect=drawer.getBoundingClientRect();
      frames.push({fraction:-rect.left/rect.width,opacity:Number(getComputedStyle(backdrop).opacity)});
      if(now-started<650)requestAnimationFrame(sample);else resolve(frames);
     }
     requestAnimationFrame(sample);
    });
    observer.observe(drawer,{attributes:true,attributeFilter:['data-open']});
   });
  },opening);
  const assertMotion=async opening=>{
   const frames=await page.evaluate(()=>window.__drawerMotion);
   assert.ok(frames.some(f=>f.fraction>0.02&&f.fraction<0.98),'Drawer must visibly travel: '+JSON.stringify(frames));
   assert.ok(frames.some(f=>f.opacity>0.02&&f.opacity<0.98),'Backdrop must fade');
   assert.ok(Math.abs(frames.at(-1).fraction-(opening?0:1))<0.01,'Drawer reaches its final position');
  };
  await page.waitForFunction(()=>document.getElementById('shell-sidebar').hasAttribute('data-drawer-motion-ready'));
  await armMotion(true);await menu.tap();await assertMotion(true);
  assert.equal(await drawer.getAttribute('data-drawer-entered'),'');
  assert.equal(await drawer.locator('[data-nav01-clubs]').evaluate(n=>getComputedStyle(n).fontSize),'13px');
  assert.equal(await drawer.getAttribute('aria-modal'),'true');
  await armMotion(false);await page.keyboard.press('Escape');await assertMotion(false);
  assert.equal(await drawer.getAttribute('data-drawer-entered'),null);
  await drawer.waitFor({state:'hidden'});
  assert.equal(await menu.evaluate(n=>document.activeElement===n),true);
  await menu.click();
  const guide=drawer.locator('[data-nav01-guide]');
  assert.equal(await guide.getAttribute('target'),'_blank');
  assert.match(await guide.getAttribute('rel'),/noopener/);
  const popupPromise=page.waitForEvent('popup');
  await guide.click();
  const popup=await popupPromise;
  try{await popup.waitForURL(url=>url.pathname==='/guide');assert.equal(new URL(page.url()).pathname,'/dashboard')}finally{await popup.close()}
  await recordNavigationSource(page,'#app-nav-settings','qa:drawer-source');
  const click=page.locator('#app-nav-settings').click();
  try{await Promise.race([seen,click.then(()=>seen)]);}finally{unblock()}
  await click;await page.waitForURL('**/settings');
  for(const frame of await navigationSourceFrames(page,'qa:drawer-source')){
   assert.equal(frame.drawerOpen,true);assert.equal(frame.workspaceInert,true);
  }
  await page.locator('#shell-menu').click();
  await page.locator('#app-nav-settings').click();
  assert.equal(await page.locator('#shell-sidebar').getAttribute('data-open'),null);
  await drawer.waitFor({state:'hidden'});
  // Exercise cancellation before the scheduled entrance and reversal while
  // closing. Assert the real drawer and workspace state, not only attributes.
  await page.evaluate(()=>{
   const menu=document.getElementById('shell-menu'),close=document.querySelector('.shell-close');
   menu.click();close.click();menu.click();close.click();
  });
  await drawer.waitFor({state:'hidden'});
  assert.equal(await drawer.getAttribute('data-drawer-entered'),null);
  assert.equal(await drawer.evaluate(n=>n.inert),true);
  assert.equal(await page.locator('.fc-shell-workspace').evaluate(n=>n.inert),false);
  await page.evaluate(async()=>{
   const menu=document.getElementById('shell-menu'),close=document.querySelector('.shell-close');
   menu.click();
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   close.click();menu.click();
  });
  await page.waitForFunction(()=>{const n=document.getElementById('shell-sidebar');return n.hasAttribute('data-drawer-entered')&&Math.abs(n.getBoundingClientRect().left)<0.1});
  assert.equal(await menu.getAttribute('aria-expanded'),'true');
  assert.equal(await drawer.evaluate(n=>n.inert),false);
  assert.equal(await page.locator('.fc-shell-workspace').evaluate(n=>n.inert),true);
  await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
  checks++;
  await page.emulateMedia({reducedMotion:'reduce'});
  await menu.click();
  assert.equal(await drawer.evaluate(n=>getComputedStyle(n).transitionDuration),'0s');
  assert.equal(await drawer.evaluate(n=>getComputedStyle(n).animationName),'none');
  await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
  checks++;
 }finally{await drawerNavigation.close()}
 // Hold public directory requests while checking the complete first paint.
 const firstPaint=await browser.newContext({viewport:{width:1440,height:900}});
 try{
  const page=await firstPaint.newPage();
  const world={schemaVersion:1,generation:'11111111-1111-4111-8111-111111111111',revision:1,seasonNumber:2,day:15,phase:'active'};
  let hold=false,unblock,requestSeen,worldReads=0,playerReads=0,clubReads=0;
  let gate,seen;
  const wait=async()=>{if(hold){requestSeen();await gate}};
  await page.route('**/api/world',async route=>{worldReads++;await wait();await route.fulfill({json:{world}})});
  await page.route('**/api/account/permissions',r=>r.fulfill({status:401,json:{}}));
  await page.route('**/api/players?*',async route=>{playerReads++;await wait();await route.fulfill({status:503,json:{}})});
  await page.route('**/clubs/_shared/identity.json',async route=>{clubReads++;await wait();await route.continue()});
  await page.goto('http://app.localhost:2000/dashboard');
  await page.waitForFunction(()=>document.querySelector('.fc-shell-date-full')?.textContent.includes('15/56'));
  await page.waitForFunction(()=>document.documentElement.dataset.persistentNavigation==='ready');
  const clock=await page.locator('.fc-shell-date-full').textContent();
  assert.equal(worldReads,1,'One World read on cold Dashboard');
  await page.evaluate(()=>{
   window.__firstPaintShell=[...document.querySelectorAll('#shell-sidebar,.fc-shell-topbar,.app-brand-symbol,.fc-shell-date-full,#app-nav-profile')];
  });
  const shellUnchanged=()=>page.evaluate(()=>window.__firstPaintShell?.every(node=>node.isConnected)&&
    [...document.querySelectorAll('#shell-sidebar,.fc-shell-topbar,.app-brand-symbol,.fc-shell-date-full,#app-nav-profile')].every((node,i)=>node===window.__firstPaintShell[i]));
  for(const [selector,path] of [['[data-nav01-players]','/players'],['[data-nav01-clubs]','/clubs']]){
   const before=worldReads;
   gate=new Promise(r=>unblock=r);seen=new Promise(r=>requestSeen=r);hold=true;
   try{
    await page.locator(selector).click({noWaitAfter:true});await seen;
    await page.waitForURL(url=>url.pathname===path);
    await page.locator('.fc-shell-date-full').waitFor();
    assert.equal(await shellUnchanged(),true,'First paint retains the same clock, logo, Account and shell nodes');
    assert.equal(await page.locator('.fc-shell-date-full').textContent(),clock,'Clock must not reset while requests are pending');
    assert.equal(worldReads,before,'No World read while the new directory is pending');
    assert.equal(await page.locator(selector).getAttribute('aria-current'),'page');
    assert.equal(await page.locator('#app-nav-profile').getAttribute('data-shell-identity'),'signin');
   }finally{hold=false;unblock()}
   await page.waitForFunction(()=>window.fcWorldState?.get().worldStatus==='ready');
   assert.equal(worldReads,before,'Same-document navigation must not repeat the canonical World read');
   assert.equal(await shellUnchanged(),true,'First paint shell survives directory hydration');
  }
  assert.equal(playerReads,1);assert.equal(clubReads,1);checks++;
 }finally{await firstPaint.close()}
 // Sidebar selection is exact for the directory and scoped to the managed
 // club for Roster, independently of the page used to reach it.
 const clubSelection=await browser.newContext({viewport:{width:1440,height:900}});
 try{
  await clubSelection.addInitScript(()=>{window.fcNavigationPreview={current:()=>({signedIn:true,coach:true,president:false,club:{id:'IT-3',path:'/clubs/it/3',name:'Test club',primaryColor:'#000000',secondaryColor:'#FFFFFF'}})}});
  const page=await clubSelection.newPage();
  const active=()=>page.locator('#shell-sidebar .fc-shell-link[aria-current="page"]').evaluateAll(els=>els.map(el=>el.hasAttribute('data-nav01-clubs')?'clubs':el.dataset.shellItem||el.id));
  await page.goto('http://app.localhost:2000/clubs');
  await page.waitForFunction(()=>document.documentElement.dataset.persistentNavigation==='ready');
  assert.deepEqual(await active(),['clubs']);
  const retainedSidebar=await page.locator('#shell-sidebar').elementHandle();
  await page.locator('[data-shell-item="roster"]').click();
  await page.waitForURL('**/clubs/it/3/roster');
  await page.waitForFunction(()=>document.documentElement.dataset.persistentRoute==='/clubs/it/3/roster');
  assert.equal(await retainedSidebar.evaluate(node=>node===document.getElementById('shell-sidebar')),true,'managed Roster retains sidebar');
  assert.deepEqual(await active(),['roster']);
  assert.equal(await page.locator('[data-nav01-clubs]').evaluate(node=>node.classList.contains('is-active')),false);
  await page.goBack({waitUntil:'commit'});
  await page.waitForFunction(()=>document.documentElement.dataset.persistentRoute==='/clubs');
  assert.deepEqual(await active(),['clubs']);
  await page.goForward({waitUntil:'commit'});
  await page.waitForFunction(()=>document.documentElement.dataset.persistentRoute==='/clubs/it/3/roster');
  assert.deepEqual(await active(),['roster']);
  assert.equal(await retainedSidebar.evaluate(node=>node===document.getElementById('shell-sidebar')),true,'managed Roster history retains sidebar');
  await page.reload();assert.deepEqual(await active(),['roster']);
  await page.goto('http://app.localhost:2000/clubs/it/3/overview');
  assert.deepEqual(await active(),[]);
  await page.goto('http://app.localhost:2000/clubs/it/5/roster');
  assert.deepEqual(await active(),[]);
  // Simulate an in-document club tab route change, then its history reversal.
  await page.goto('http://app.localhost:2000/clubs/it/3/roster');
  await page.evaluate(()=>{history.pushState(null,'','/clubs/it/3/overview');window.dispatchEvent(new Event('fc:club-route-change'))});
  assert.deepEqual(await active(),[]);
  await page.goBack();await page.waitForFunction(()=>document.querySelector('[data-shell-item="roster"]')?.getAttribute('aria-current')==='page');
  assert.deepEqual(await active(),['roster']);checks++;
 }finally{await clubSelection.close()}
 for(const language of Object.keys(labels)){
 const publicProfiles=await browser.newContext({viewport:{width:390,height:844}});
 try{
  await publicProfiles.addInitScript(lang=>localStorage.setItem('football-conductor:language',lang),language);
   const page=await publicProfiles.newPage(),requests=[];
   let current='Agent01';
   const missing={en:'Profile not found',it:'Profilo non trovato',de:'Profil nicht gefunden',es:'Perfil no encontrado',fr:'Profil introuvable'}[language];
  page.on('request',r=>requests.push(new URL(r.url()).pathname));
  await page.route('**/api/profiles/*',r=>r.fulfill(new URL(r.request().url()).pathname.toLowerCase()==='/api/profiles/'+current.toLowerCase()?{status:200,json:{username:current}}:{status:404,json:{error:{code:'profile_not_found'}}}));
  await page.goto('http://app.localhost:2000/profile/agent01');
  await page.locator('[data-user-profile][aria-busy=false]').waitFor();
  assert.equal(await page.locator('#user-profile-name').textContent(),'Agent01');
  assert.equal(new URL(page.url()).pathname,'/profile/Agent01');
  assert.equal(await page.locator('#protected,#identity,#security-panel').count(),0);
  assert.equal(requests.includes('/api/account/career'),false);
  // A directly loaded Profile must also own the persistent Settings controls,
  // rather than only supporting warm arrival from Dashboard.
  if(language==='en'){
   await page.waitForFunction(()=>document.documentElement.dataset.persistentNavigation==='ready');
   await page.evaluate(()=>{window.__profileColdNodes=['#shell-sidebar','.fc-shell-topbar','.app-brand-symbol','#app-nav-profile','#main-content','#app-settings'].map(s=>[s,document.querySelector(s)]);});
   const documentRequests=[];
   const observe=r=>{if(r.isNavigationRequest()&&r.frame()===page.mainFrame())documentRequests.push(new URL(r.url()).pathname)};
   page.on('request',observe);
   try{
    await page.locator('#shell-menu').click();
    await page.locator('#app-nav-settings').click();
    await page.waitForFunction(()=>location.pathname==='/settings'&&document.documentElement.dataset.persistentRoute==='/settings');
    await page.locator('#site-language').click();
    await page.locator('#language-options').waitFor({state:'visible'});
    await page.locator('#site-language').press('Escape');
    await page.goBack({waitUntil:'commit',timeout:30000});
    await page.waitForFunction(()=>location.pathname==='/profile/Agent01'&&document.documentElement.dataset.persistentRoute==='/profile/Agent01');
    await page.locator('[data-user-profile][aria-busy=false]').waitFor();
    assert.equal(await page.locator('#user-profile-name').textContent(),'Agent01');
    assert.equal(await page.evaluate(()=>window.__profileColdNodes?.every(([s,n])=>n?.isConnected&&document.querySelector(s)===n)),true);
    assert.deepEqual(documentRequests,[]);
    assert.equal(await page.locator('meta[name="referrer"]').getAttribute('content'),'no-referrer');
   }finally{page.off('request',observe)}
  }
  await page.reload();await page.locator('[data-user-profile][aria-busy=false]').waitFor();
  assert.equal(await page.locator('#user-profile-name').textContent(),'Agent01');
  current='Renamed01';
   await page.goto('http://app.localhost:2000/profile/renamed01');
   await page.locator('[data-user-profile][aria-busy=false]').waitFor();
   assert.equal(await page.locator('#user-profile-name').textContent(),'Renamed01');
   await page.goBack();
   await page.locator('#user-profile-status').filter({hasText:missing}).waitFor();
   assert.equal(new URL(page.url()).pathname,'/profile/Agent01');
   assert.equal(await page.locator('#user-profile-name').textContent(),labels[language]);
   await page.goForward();
   await page.locator('#user-profile-name').filter({hasText:'Renamed01'}).waitFor();
   await page.goto('http://app.localhost:2000/profile/Unknown');
   await page.locator('[data-user-profile][aria-busy=false]').waitFor();
   assert.equal(await page.locator('#user-profile-status').textContent(),missing);checks++;
 }finally{await publicProfiles.close();}
 }
 // #588: real Inbox page, deterministic isolated HTTP fixtures only.
 for(const [language,theme,width] of [['en','dark',1440],['de','light',390],['es','dark',320],['fr','light',1440],['it','dark',390]]){
  const context=await browser.newContext({viewport:{width,height:844}});
  try{
   await context.addInitScript(({language,theme})=>{localStorage.setItem('football-conductor:language',language);localStorage.setItem('football-conductor:theme',theme)},{language,theme});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const origin='http://app.localhost:2000',id='00000000-0000-4000-8000-000000000001',csrf='a'.repeat(64);
   const item={id,sender:{kind:'system'},kind:'information',category:'club_license',templateKey:'license.assigned',payload:{clubKey:'IT-1'},createdAt:1700000000,readAt:null};
   let signedIn=true,permissionReads=0,sessionReads=0,listReads=0,writeCount=0,release,seen,progressive=false,failExtra=true,extraRequests=0,extraRelease,extraEntered;
   const extraGate=new Promise(r=>extraRelease=r),extraSeen=new Promise(r=>extraEntered=r);
   const allRows=[{...item},...Array.from({length:53},(_,index)=>({...item,id:'00000000-0000-4000-8000-'+String(index+2).padStart(12,'0'),createdAt:item.createdAt-index-1,readAt:1700000001}))];
   const cursor1='1699999976.'+allRows[24].id,cursor2='1699999952.'+allRows[48].id;
   let hold=false;const gate=new Promise(r=>release=r),entered=new Promise(r=>seen=r);
   const count=()=>item.readAt===null?1:0;
   await page.route('**/api/account/permissions',r=>{permissionReads++;return r.fulfill(signedIn?{json:{permissions:[],inboxUnreadCount:count()}}:{status:401,json:{}})});
   await page.route('**/api/account/session',r=>{sessionReads++;return r.fulfill(signedIn?{json:{authenticated:true,actor:{id:'isolated-inbox-fixture'},csrfToken:csrf,permissions:[],inboxUnreadCount:count()}}:{status:401,json:{}})});
   await page.route('**/api/account/inbox**',async r=>{
    if(!signedIn)return r.fulfill({status:401,json:{}});
    const url=new URL(r.request().url()),path=url.pathname;
    if(path==='/api/account/inbox'){
     listReads++;if(hold){seen();await gate}
     if(progressive&&url.searchParams.get('filter')==='all'){
      const cursor=url.searchParams.get('cursor');
      if(!cursor)return r.fulfill({json:{messages:allRows.slice(0,25),unreadCount:count(),nextCursor:cursor1}});
      if(cursor===cursor1){extraRequests++;if(failExtra){failExtra=false;return r.fulfill({status:503,json:{error:{code:'inbox_unavailable'}}})}extraEntered();await extraGate;return r.fulfill({json:{messages:allRows.slice(24,49),unreadCount:count(),nextCursor:cursor2}});}
      if(cursor===cursor2){extraRequests++;return r.fulfill({json:{messages:allRows.slice(49),unreadCount:count(),nextCursor:null}});}
      throw Error('Unexpected cursor '+cursor);
     }
     const messages=url.searchParams.get('filter')==='unread'&&!count()?[]:[{...item}];
     return r.fulfill({json:{messages,unreadCount:count(),nextCursor:null}});
    }
    if(path==='/api/account/inbox/'+id)return r.fulfill({json:{message:{...item}}});
    if(path==='/api/account/inbox/'+id+'/read'){
     assert.equal(r.request().method(),'POST');assert.equal(r.request().headers()['x-csrf-token'],csrf);
     const read=r.request().postDataJSON().read;assert.equal(typeof read,'boolean');writeCount++;
     item.readAt=read?1700000001:null;return r.fulfill({json:{message:{...item},unreadCount:count()}});
    }
    return r.fulfill({status:404,json:{}});
   });
   await page.goto(origin+'/dashboard');
   const link=page.locator('#app-nav-inbox'),badge=link.locator('.inbox-nav-count');
   await page.waitForFunction(()=>document.querySelector('#app-nav-inbox .inbox-nav-count')?.textContent==='1');
   assert.equal(permissionReads,1);assert.equal(sessionReads,0);
   assert.equal(new URL(await link.getAttribute('href')).pathname,'/inbox');
   hold=true;
   try{
    await page.goto(origin+'/inbox?lang='+language);await entered;
    assert.equal(await page.locator('#inbox-layout').getAttribute('aria-busy'),'true');
    assert.equal(await page.locator('#inbox-list .inbox-placeholder').count(),0,'Unknown inbox rows are not constructed');
    assert.equal(await page.locator('#inbox-detail .inbox-detail-placeholder').count(),0,'No speculative message detail');
    assert.equal(await page.locator('[data-inbox-page] .app-panel').count(),1);
    assert.equal(await page.locator('#inbox-status').isVisible(),false);
    assert.equal(await page.locator('#inbox-more').isVisible(),false);
    assert.equal(await page.locator('#inbox-list .inbox-entry').count(),0);
   }finally{hold=false;release()}
   await page.locator('#inbox-layout[aria-busy=false]').waitFor();
   assert.equal(permissionReads,1,'Inbox reuses destination session, not a second permission request');
   assert.equal(sessionReads,1);assert.equal(listReads,1);
   assert.equal(await page.locator('#inbox-page-number').count(),0);
   const geometry=await page.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const main=document.querySelector('#main-content'),pad=parseFloat(getComputedStyle(main).paddingBottom);
    const panel=box('#inbox-layout'),list=box('#inbox-list'),shell=box('.fc-shell-content-scroll');
    return {panelHeight:panel.height,mainGap:Math.abs(box('#main-content').bottom-pad-panel.bottom),listGap:Math.abs(list.bottom-panel.bottom),listHeight:list.height,shellBottom:shell.bottom,panelBottom:panel.bottom};
   });
   assert.ok(geometry.panelHeight>420,'Inbox fills remaining vertical space');
   assert.ok(geometry.mainGap<2,'Panel ends at the shared main content padding');
   assert.ok(geometry.listGap<=2,'List uses space to the bottom of panel');
   assert.ok(geometry.listHeight>300&&geometry.panelBottom<=geometry.shellBottom,'List expands within the viewport');
   assert.equal(await page.locator('#inbox-status').isVisible(),false);
   assert.ok(await page.locator('#inbox-list .inbox-entry').evaluate(el=>el.getBoundingClientRect().height<=60),'Compact aligned message row');
   if(width>720){const left=await page.locator('.inbox-list-panel').boundingBox(),right=await page.locator('.inbox-detail-panel').boundingBox();assert.ok(Math.abs(left.y-right.y)<1&&Math.abs(left.height-right.height)<1,'One aligned desktop workspace');}
   assert.equal(await link.getAttribute('aria-current'),'page');
   await page.locator('#inbox-list .inbox-entry').click();
   await page.waitForFunction(()=>document.querySelector('#inbox-layout')?.getAttribute('aria-busy')==='false'&&document.querySelector('#inbox-detail p')?.textContent.includes('IT-1')&&document.querySelector('#inbox-read')?.hidden===false);
   assert.equal(writeCount,1);assert.equal(new URL(page.url()).searchParams.get('message'),id);
   assert.equal(await badge.getAttribute('hidden'),'');
   assert.equal(await page.locator('#inbox-detail p').textContent().then(s=>s.includes('IT-1')),true);
   if(width<=720){assert.equal(await page.locator('.inbox-list-panel').isVisible(),false);assert.equal(await page.locator('#inbox-back').isVisible(),true)}
   await page.locator('#inbox-read').click();
   await page.waitForFunction(()=>document.querySelector('#app-nav-inbox .inbox-nav-count')?.textContent==='1'&&document.querySelector('#inbox-layout')?.getAttribute('aria-busy')==='false');
   assert.equal(writeCount,2);
   if(width<=720)await page.locator('#inbox-back').click();
   else await page.goto(origin+'/inbox?lang='+language);
   await page.locator('#inbox-layout[aria-busy=false]').waitFor();
   const trigger=page.locator('#inbox-filter-trigger'),menu=page.locator('#inbox-filter-menu');
   assert.equal(await page.locator('#inbox-filter').isVisible(),false);
   assert.equal(await trigger.getAttribute('class'),'language-trigger');
   const priorListReads=listReads;
   await trigger.click();
   assert.equal(await trigger.getAttribute('aria-expanded'),'true');
   await menu.waitFor();
   assert.equal(await menu.locator('[aria-selected=true]').getAttribute('data-menu-value'),'all');
   await trigger.press('Escape');
   assert.equal(await trigger.getAttribute('aria-expanded'),'false');
   assert.equal(listReads,priorListReads);
   await trigger.click();
   await menu.locator('[data-menu-value=unread]').click();
   await page.locator('#inbox-layout[aria-busy=false]').waitFor();
   assert.equal(await page.locator('#inbox-list .inbox-entry').count(),1);
   assert.equal(listReads,priorListReads+1,'One list request for filter change');
   assert.equal(await trigger.getAttribute('aria-expanded'),'false');
   assert.equal(await menu.locator('[aria-selected=true]').getAttribute('data-menu-value'),'unread');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Inbox has no document horizontal overflow');
   // Progressive scroll: held cursor response, one failed request/retry, duplicate ID and final exhaustion.
   progressive=true;
   await trigger.click();
   await menu.locator('[data-menu-value=all]').click();
   await page.waitForFunction(()=>document.querySelectorAll('#inbox-list .inbox-entry').length===25&&document.querySelector('#inbox-layout').getAttribute('aria-busy')==='false');
   assert.equal(extraRequests,0,'No next batch before reaching the bottom');
   const scrollEnd=()=>page.locator('#inbox-list').evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
   await scrollEnd();
   await page.locator('#inbox-retry-more').waitFor();
   assert.equal(extraRequests,1);
   assert.equal(await page.locator('#inbox-list .inbox-entry').count(),25);
   await scrollEnd();await page.locator('#inbox-retry-more').click();await extraSeen;
   try{
    await scrollEnd();await scrollEnd();
    await page.locator('#inbox-more .inbox-more-skeleton').waitFor();
    assert.equal(extraRequests,2,'Only one retry in flight');
    assert.equal(await page.locator('#inbox-list .inbox-entry').count(),25);
   }finally{extraRelease()}
   await page.waitForFunction(()=>document.querySelectorAll('#inbox-list .inbox-entry').length===49);
   assert.equal(await page.locator('#inbox-list .inbox-entry').first().getAttribute('data-message-id'),id);
   assert.equal(await page.locator('#inbox-list .inbox-entry').last().getAttribute('data-message-id'),allRows[48].id);
   assert.ok(await page.locator('#inbox-list').evaluate(el=>el.scrollTop>0&&el.scrollHeight-el.clientHeight-el.scrollTop>112),'Append retains scroll position and does not jump to the end');
   await scrollEnd();
   await page.waitForFunction(()=>document.querySelectorAll('#inbox-list .inbox-entry').length===54&&document.querySelector('#inbox-more').hidden);
   assert.equal(extraRequests,3);
   await scrollEnd();
   assert.equal(await page.locator('#inbox-list .inbox-entry').last().getAttribute('data-message-id'),allRows[53].id);
   assert.equal(await page.locator('#inbox-prev,#inbox-next,#inbox-page-number').count(),0);
   signedIn=false;
   if(language==='en'){
    // A real storage event from a second canonical document must clear private rows and reauthenticate.
    const oldTab=await context.newPage();
    try{
     await oldTab.route('**/inbox-namespace-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated canonical storage fixture</title>'}));
     await oldTab.goto(origin+'/inbox-namespace-fixture');
     const priorSessions=sessionReads;
     await oldTab.evaluate(()=>localStorage.setItem('fc:inbox:session-epoch:v1','canonical-session-switch'));
     await page.locator('#inbox-login').waitFor();
     assert.equal(sessionReads,priorSessions+1,'Canonical epoch change must trigger one fresh session check');
     assert.equal(await page.locator('#inbox-list .inbox-entry').count(),0);
     assert.equal(await page.locator('#app-nav-inbox').count(),0);
    }finally{await oldTab.close()}
   }else{await page.reload();await page.locator('#inbox-login').waitFor();}
   assert.equal(await page.locator('#inbox-list .inbox-entry').count(),0);
   assert.equal(await page.locator('#app-nav-inbox').count(),0);
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }

 // D13 Group route uses only a server response, and group edits stay local.
 const trainingContext=await browser.newContext({viewport:{width:1440,height:900}});
 try{
  const page=await trainingContext.newPage();let reads=0,writes=0,mode='write',version='a'.repeat(64),postMode='ok',lastKey='',lastBody='';
  let releasePost;const pendingPost=new Promise(resolve=>{releasePost=resolve});
  const ids=['goalkeepers','defenders','midfielders','forwards'];
  const names=['Goalkeepers','Defenders','Midfielders','Forwards'];
  const programs=['General Training','Goalkeeping','Defending','Midfield Play','Attacking','Ball Control','Passing','Crossing','Finishing','Aerial Play','Defensive Duels','Tactical Awareness','Decision Making','Playing Under Pressure','Defensive Organisation','Speed Training','Strength Training','Endurance Training','Agility Training','Shot Stopping','Handling','Goalkeeping Positioning','Aerial Command'].map((id,i)=>({id,category:i===0?'general':i<5?'department':i<11?'technical':i<15?'mental_tactical':i<19?'physical':'goalkeeping',targetType:i===0?'natural_position':'attributes',attributes:i===0?[]:['passing']}));
  const configuration={status:'ready',groups:ids.map((id,i)=>({id,name:names[i],program:programs[i+1].id,permanent:true})),assignments:[{playerId:42,groupId:'forwards',individual:{mode:'Position',position:'ST'}}]};
  await page.route('**/api/account/permissions',r=>r.fulfill({json:{permissions:[],clubAuthority:{status:'available',clubKey:'IT-1',capabilities:['roster','training']}}}));
  const trainingProjection=()=>({clubKey:'IT-1',authority:{canRead:true,canEdit:mode==='write'},version:{token:version,worldEpoch:'b'.repeat(64)},session:{status:'available',nextSession:{season:1,day:8},changesApplyFrom:{season:1,day:8}},configuration,roster:[{id:42,displayName:'Alessandro Massimiliano Castellammare',nationality:'ITA',age:20,primaryPosition:'ST',secondaryPositions:['RW'],affiliationToken:'fixture-episode',attributes:{passing:99,technique:50,dribbling:50,shooting:84,crossing:50,tackling:50,marking:50,heading:50,vision:50,positioning:50,decisions:50,composure:50,speed:50,strength:50,stamina:50,agility:50,gk_reflexes:50,gk_handling:50,gk_positioning:50,gk_aerial:50}}],catalog:{programs}});
  await page.route('**/api/clubs/*/training',r=>{
   if(r.request().method()==='POST'){writes++;assert.equal(r.request().headers()['x-csrf-token'],'fixture-csrf');const body=r.request().postData();const key=r.request().headers()['idempotency-key'];if(postMode==='network'){lastKey=key;lastBody=body;return pendingPost.then(()=>r.abort())}if(postMode==='conflict'){version='c'.repeat(64);configuration.assignments[0].groupId='midfielders';return r.fulfill({status:409,json:{error:{code:'training_version_conflict'}}})}if(lastKey){assert.equal(key,lastKey);assert.equal(body,lastBody);lastKey=''}const input=JSON.parse(body);assert.equal(input.expectedVersion,version);configuration.groups=input.configuration.groups.map(g=>({...g,permanent:ids.includes(g.id)}));configuration.assignments=input.configuration.assignments;version='d'.repeat(64);return r.fulfill({json:{save:{status:'saved',replayed:false},training:trainingProjection()}})}
   reads++;assert.equal(r.request().method(),'GET');return mode==='denied'?r.fulfill({status:403,json:{error:{code:'training_access_denied'}}}):mode==='unavailable'?r.fulfill({status:503,json:{error:{code:'training_unavailable'}}}):r.fulfill({headers:mode==='write'?{'X-CSRF-Token':'fixture-csrf'}:{},json:mode==='reconcile'?{...trainingProjection(),configuration:{status:'reconciliation_required'}}:trainingProjection()})});
  // Actual cold first paint -> pending GET -> hydrated headers, measured
  // in the same page. Isolated fixture only, no private reads or writes.
  const prepaint=await trainingContext.newPage();
  try{
   await prepaint.route('**/api/account/permissions',r=>r.fulfill({json:{permissions:[],clubAuthority:{status:'available',clubKey:'IT-1',capabilities:['roster','training']}}}));
   let releaseGet,arriveGet,holdGet,arrivedGet,canEdit=true;
   let releaseModule,holdModule;
   await prepaint.route('**/assets/training-page.mjs',async r=>{if(holdModule)await holdModule;await r.continue()});
   await prepaint.route('**/api/clubs/*/training',async r=>{
    assert.equal(r.request().method(),'GET');arriveGet();await holdGet;
    const value=trainingProjection();value.authority.canEdit=canEdit;
    await r.fulfill({headers:canEdit?{'X-CSRF-Token':'fixture-csrf'}:{},json:value});
   });
   const geometry=()=>prepaint.evaluate(()=>{
    const tables=[...document.querySelectorAll('#training-page .training-table')].filter(n=>n.getClientRects().length);
    return tables.map(table=>{
     const t=table.getBoundingClientRect(),age=table.querySelector('th.training-age-col'),cell=age.getBoundingClientRect();
     const label=age.querySelector('.training-heading-text'),range=document.createRange();range.selectNodeContents(label);
     const text=range.getBoundingClientRect();
     const headingGlyphs=[...table.querySelectorAll('thead .training-heading-text')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==='visible').map(n=>{
      const th=n.closest('th'),c=th.getBoundingClientRect(),walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),glyphs=[];
      const flag=th.classList.contains('training-name-col')&&th.previousElementSibling?.classList.contains('training-flag-col')&&th.previousElementSibling.getClientRects().length?th.previousElementSibling:null;
      const left=flag?flag.getBoundingClientRect().left:c.left;
      while(walker.nextNode()){
       const node=walker.currentNode;if(!node.textContent.trim())continue;
       const r=document.createRange();r.selectNodeContents(node);
       for(const b of r.getClientRects())if(b.width&&b.height){
        if(b.left<left-1||b.right>c.right+1||b.top<c.top-1||b.bottom>c.bottom+1)throw Error('Training header outside cell: '+n.innerText+' at '+innerWidth+' / '+document.documentElement.lang);
        glyphs.push(b.left-c.left,b.top-c.top,b.width,b.height);
       }
      }
      return glyphs;
     });
     const visible=[...table.tHead.rows[0].cells].filter(c=>c.getClientRects().length&&c.getBoundingClientRect().width>0);
     const corners=visible.map(c=>{const style=getComputedStyle(c);return [parseFloat(style.borderStartStartRadius),parseFloat(style.borderStartEndRadius)]});
     if(corners[0][0]!==6||corners.at(-1)[1]!==6||corners.slice(1).some(c=>c[0]!==0)||corners.slice(0,-1).some(c=>c[1]!==0))throw Error('Incorrect Training header corner radii '+JSON.stringify(corners));
     return {table:[t.left,t.width],columns:[...table.tHead.rows[0].cells].map(c=>{const r=c.getBoundingClientRect();return [r.left-t.left,r.width]}),age:[text.left-cell.left,text.top-cell.top,text.width,text.height],corners,headingGlyphs};
    });
   });
   const compare=(before,after,label,{glyphs=true}={})=>{
    assert.equal(after.length,before.length,label+' table count');
    for(let i=0;i<before.length;i++){
     const a=before[i],b=after[i];
     assert.equal(a.columns.length,b.columns.length,label+' column count');
     const pairs=[['table',a.table,b.table],['columns',a.columns.flat(),b.columns.flat()],['Header corners',a.corners.flat(),b.corners.flat()]];
     if(glyphs)pairs.push(['Age glyph',a.age,b.age],['Header glyphs',a.headingGlyphs.flat(),b.headingGlyphs.flat()]);
     for(const [key,expected,actual] of pairs)
      assert.ok(expected.length===actual.length&&expected.every((v,k)=>Math.abs(v-actual[k])<=1),label+' '+key+' moved: '+JSON.stringify([expected,actual]));
    }
   };
   const sessionPaint=()=>prepaint.evaluate(()=>{
    const line=document.querySelector('#training-page .training-topline').getBoundingClientRect();
    const label=document.querySelector('[data-training-label="next"]').getBoundingClientRect();
    const value=document.querySelector('[data-training-session]');
    const bar=value.querySelector('.training-placeholder');
    const range=document.createRange();range.selectNodeContents(value);
    const rect=bar?bar.getBoundingClientRect():range.getBoundingClientRect();
    return {x:rect.left-line.left,y:rect.top+rect.height/2-line.top,labelX:label.left-line.left,labelY:label.top+label.height/2-line.top,width:rect.width,pending:!!bar};
   });
   const cases=[...([320,375,480,481,720,721,1024,1440].map(width=>({language:'en',width}))),...['it','de','es','fr'].flatMap(language=>[375,1024].map(width=>({language,width})))];
   for(const {language,width} of cases){
    await prepaint.setViewportSize({width,height:900});
    for(const view of ['group','individual']){
     for(const editable of (language==='en'&&view==='group'&&width===375?[true,false]:[true])){
      canEdit=editable;holdGet=new Promise(resolve=>{releaseGet=resolve});arrivedGet=new Promise(resolve=>{arriveGet=resolve});
      const url='http://app.localhost:2000/clubs/it/1/training?view='+view;
      const cold=language==='en'&&[375,1024].includes(width);
      holdModule=cold?new Promise(resolve=>{releaseModule=resolve}):null;
      // The first navigation has the default English locale. Subsequent
      // navigations set the stored language before loading the new document.
      if(prepaint.url().startsWith('http'))await prepaint.evaluate(lang=>localStorage.setItem('football-conductor:language',lang),language);
      try{
       await prepaint.goto(url,{waitUntil:cold?'commit':'domcontentloaded'});
       let staticPaint=null;
       if(cold){
        await prepaint.waitForFunction(view=>{
         const host=document.getElementById('training-page');
         if(!host||host.querySelector('[data-training-view="'+view+'"]')?.getAttribute('aria-current')!=='page')return false;
         if(view==='group')return getComputedStyle(host.querySelector('[data-training-grid]')).display==='none';
         return [...host.querySelectorAll('.training-table')].some(n=>n.getClientRects().length&&getComputedStyle(n).tableLayout==='fixed');
        },view);
        staticPaint=await geometry();
        releaseModule();
       }
       await arrivedGet;
       await prepaint.locator('#training-page[data-training-phase=loading]').waitFor();
       const beforeFonts=await geometry();
       await prepaint.evaluate(()=>document.fonts.ready);
       assert.equal(await prepaint.locator('[data-training-view="'+view+'"]').getAttribute('aria-current'),'page');
       const before=await geometry();
       const pendingSession=await sessionPaint();
       assert.ok(pendingSession.pending&&pendingSession.width>0,'Session bar is visible during the held GET');
       compare(beforeFonts,before,view+' '+language+' '+width+' font load',{glyphs:false});
       if(staticPaint)compare(staticPaint,before,view+' '+width+' static first paint',{glyphs:false});
       assert.equal(before.length,view==='group'?0:1,'Only guaranteed tables may paint during a read');
       assert.equal(await prepaint.locator('[data-training-grid]').isVisible(),false);
       assert.equal(await prepaint.locator('[data-training-grid] > *').count(),0,'No speculative Group cards in DOM');
       assert.equal(await prepaint.locator('[data-training-toolbar] > *').count(),0,'No speculative create-group control in DOM');
       assert.equal(await prepaint.locator('[data-training-toolbar]').isVisible(),false);
       assert.equal(await prepaint.locator('[data-training-individual] tbody').isVisible(),false);
       assert.equal(await prepaint.locator('[data-training-status]').evaluate(el=>el.getBoundingClientRect().width<=1),true,'pending status is visually clipped');
       for(const table of before){const flag=table.columns[view==='group'?1:0];assert.equal(flag[1]===0,width<=480,'Flag visibility at first paint '+view+' '+width);}
       releaseGet();
       await prepaint.locator('#training-page[data-training-phase=ready]').waitFor();
       await prepaint.locator(view==='group'?'[data-player-id="42"]':'[data-individual-player="42"]').waitFor();
       const ready=await geometry();
       const readySession=await sessionPaint();
       assert.ok(!readySession.pending&&readySession.width>0,'Session text replaces the bar');
       for(const key of ['x','labelX','labelY'])assert.ok(Math.abs(pendingSession[key]-readySession[key])<=1,'Session '+key+' moved '+view+' '+language+' '+width+' '+JSON.stringify([pendingSession,readySession]));
       assert.ok(Math.abs(pendingSession.y-readySession.y)<=2,'Session bar/text line center differs '+view+' '+language+' '+width+' '+JSON.stringify([pendingSession,readySession]));
       if(view==='individual')compare(before,ready,view+' '+language+' '+width+' editable='+editable);
       else {
        assert.equal(ready.length,4,'Four verified groups appear only after the read');
        compare(ready,await geometry(),view+' '+language+' '+width+' ready geometry');
        for(const table of ready){assert.ok(table.table[1]>0);assert.equal(table.columns[1][1]===0,width<=480,'Flag visibility after group hydration');}
       }
       if(view==='individual'){
        const ageSort=prepaint.locator('[data-individual-sort="age"]');
        const assertAgeChevron=async(order)=>{
         const bounds=await ageSort.evaluate(n=>{
          const label=n.querySelector('.training-heading-text'),arrow=n.querySelector('.training-sort-chevron'),range=document.createRange();
          range.selectNodeContents(label);
          const text=range.getBoundingClientRect(),icon=arrow.getBoundingClientRect(),cell=n.closest('th').getBoundingClientRect();
          return {textRight:text.right,iconLeft:icon.left,iconRight:icon.right,cellRight:cell.right,dy:Math.abs((text.top+text.bottom-icon.top-icon.bottom)/2),visible:getComputedStyle(arrow).visibility==='visible',lines:[...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>Math.round(r.top))};
         });
         assert.equal(bounds.visible,order!=='none','Age sort visibility '+width);
         assert.ok(new Set(bounds.lines).size===1,'Age stays on one line '+width);
         assert.ok(bounds.iconLeft>=bounds.textRight+1&&bounds.iconRight<=bounds.cellRight+1,'Age chevron sits beside label '+width+' '+JSON.stringify(bounds));
         assert.ok(bounds.dy<=2,'Age chevron stays on same baseline row '+width+' '+JSON.stringify(bounds));
        };
        await assertAgeChevron('none');
        for(const order of ['descending','ascending','none']){
         await ageSort.click();assert.equal(await ageSort.locator('..').getAttribute('aria-sort'),order);compare(ready,await geometry(),'Age '+width+' '+order);
         await assertAgeChevron(order);
        }
       }
      }finally{releaseModule?.();holdModule=null;releaseGet()}
     }
    }
   }
   await prepaint.evaluate(()=>localStorage.setItem('football-conductor:language','en'));
  }finally{await prepaint.close()}
  await page.goto('http://app.localhost:2000/dashboard');
  const nav=page.locator('[data-training-authority-link]');await nav.waitFor();
  assert.match(await nav.getAttribute('href'),/\/clubs\/it\/1\/training\?view=group/);
  await nav.click();await page.locator('[data-training-group="forwards"] [data-player-id="42"]').waitFor();
  assert.equal(reads,1);
  assert.equal(await page.locator('[data-training-group]').count(),4);
  const forwardCard=page.locator('[data-training-group="forwards"]');
  const movePlayer=forwardCard.getByRole('combobox',{name:'Move Alessandro Massimiliano Castellammare'});
  assert.equal(await movePlayer.locator('svg[aria-hidden=true]').count(),1);
  assert.ok((await movePlayer.boundingBox()).width<=40);
  const titleBox=await forwardCard.locator('h2').boundingBox();
  const countBox=await forwardCard.locator('.training-group-count').boundingBox();
  assert.ok(Math.abs(countBox.x-titleBox.x-titleBox.width)<=10);
  assert.equal(await forwardCard.locator('.training-group-count').innerText(),'(1)');
  await movePlayer.focus();await movePlayer.press('Enter');
  assert.equal(await movePlayer.getAttribute('aria-expanded'),'true');
  await movePlayer.press('Escape');
  assert.equal(await movePlayer.getAttribute('aria-expanded'),'false');
  const chooseTraining=async(selector,key)=>{const trigger=page.locator(selector);await trigger.click();const id=await trigger.getAttribute('aria-controls');assert.ok(id);const menu=page.locator('[id="'+id+'"]');await menu.waitFor();await menu.locator('[data-menu-value="'+key+'"]').click()};
  assert.equal(await page.locator('[data-training-group] [data-training-program]').count(),0);
  assert.equal(await forwardCard.locator('.training-program-value').innerText(),'Attacking');
  assert.equal(await forwardCard.locator('[title],[data-move-hint]').count(),0);
  await page.locator('[data-training-new-group]').click();
  await page.locator('[data-training-name-input]').fill('Custom session');
  await page.locator('[data-training-name-submit]').click();
  assert.equal(await page.locator('.training-save-count').innerText(),'1 unsaved change');
  const bar=page.locator('[data-training-draft-status]');
  const barGeometry=()=>bar.evaluate(node=>[node.offsetWidth,node.offsetHeight,node.querySelector('.training-save-actions').offsetLeft]);
  const singleChangeGeometry=await barGeometry();
  const renameAction=page.getByRole('button',{name:'Rename',exact:true}),deleteAction=page.getByRole('button',{name:'Delete',exact:true});
  assert.equal(await renameAction.locator('svg').count(),1);assert.equal(await deleteAction.locator('svg').count(),1);
  assert.equal(await renameAction.innerText(),'');assert.equal(await deleteAction.innerText(),'');
  await renameAction.hover();await deleteAction.focus();
  assert.equal(await page.locator('.training-action-tooltip').count(),0);
  assert.equal(await renameAction.getAttribute('title'),null);assert.equal(await deleteAction.getAttribute('title'),null);
  const groupProgram=page.locator('[data-training-program]').first();
  assert.equal(await groupProgram.getAttribute('role'),'combobox');
  await groupProgram.focus();await groupProgram.press('Enter');assert.equal(await groupProgram.getAttribute('aria-expanded'),'true');await groupProgram.press('Escape');assert.equal(await groupProgram.getAttribute('aria-expanded'),'false');
  await groupProgram.click();const programMenu=page.locator('[id="'+await groupProgram.getAttribute('aria-controls')+'"]');
  assert.equal(await programMenu.getAttribute('data-training-menu-motion'),'');
  await groupProgram.press('Escape');assert.equal(await groupProgram.getAttribute('aria-expanded'),'false');
  if(await programMenu.isVisible())assert.equal(await programMenu.evaluate(n=>n.inert),true);
  await groupProgram.click();assert.equal(await groupProgram.getAttribute('aria-expanded'),'true');assert.equal(await programMenu.evaluate(n=>n.inert),false);
  const motionControls=page.locator('#training-page :is([data-training-discard],[data-training-info],[data-training-new-group],[data-training-save],[data-training-program])');
  assert.ok(await motionControls.evaluateAll(nodes=>nodes.length>=5&&nodes.every(n=>getComputedStyle(n).transitionDuration.split(',').some(v=>parseFloat(v)>0))),'Desktop controls have animated state feedback');
  assert.deepEqual(await programMenu.getByRole('group').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['General','Department','Technical','Mental','Physical','Goalkeeping']);
  const separators=programMenu.locator('.training-choice-group+.training-choice-group');
  assert.equal(await separators.count(),5);assert.ok(await separators.evaluateAll(nodes=>nodes.every(n=>parseFloat(getComputedStyle(n).borderTopWidth)>0)));
  const programBounds=await programMenu.boundingBox(),triggerBounds=await groupProgram.boundingBox();
  assert.ok(programBounds&&triggerBounds&&Math.abs(programBounds.width-triggerBounds.width)<=1,'Program dropdown matches trigger width');
  await groupProgram.press('Escape');
  await chooseTraining('[data-training-program]','Finishing');assert.match(await groupProgram.innerText(),/Finishing/);
  assert.equal(await page.locator('#training-page select').count(),0);
  // Same control geometry in the narrow shell; popup stays inside content
  // and opening it does not change the row height.
  await page.setViewportSize({width:390,height:844});
  const mobileMove=page.locator('[data-training-move="42"]'),mobileRow=page.locator('[data-player-id="42"]');
  const mobileHeight=await mobileRow.evaluate(el=>el.getBoundingClientRect().height);
  await mobileMove.click();const moveMenu=page.locator('[id="'+await mobileMove.getAttribute('aria-controls')+'"]');
  const bounds=await moveMenu.boundingBox(),pane=await page.locator('.fc-shell-content-scroll').boundingBox();
  assert.ok(bounds&&pane&&bounds.x>=pane.x-1&&bounds.x+bounds.width<=pane.x+pane.width+1,'Move menu fits narrow content');
  assert.equal(await mobileRow.evaluate(el=>el.getBoundingClientRect().height),mobileHeight);
  await mobileMove.press('Escape');await page.setViewportSize({width:1440,height:900});
  await chooseTraining('[data-training-move="42"]','defenders');
  await page.locator('[data-training-group="defenders"] [data-player-id="42"]').waitFor();
  assert.equal(await forwardCard.locator('.training-group-count').innerText(),'(0)');
  assert.equal(await page.locator('.training-save-count').innerText(),'2 unsaved changes');
  assert.deepEqual(await barGeometry(),singleChangeGeometry,'Counter singular/plural keeps the floating menu and actions fixed');
  assert.equal(reads,1,'Group moves never call the API');
  await page.locator('[data-training-view="individual"]').click();
  const target=page.locator('[data-individual-trigger="42"]');await target.waitFor();assert.match(await target.innerText(),/Position - ST/);
  const row=page.locator('[data-individual-player="42"]'),height=await row.evaluate(el=>el.getBoundingClientRect().height);
  await target.click();assert.equal(await page.locator('[data-menu-value="Focus:passing"]').getAttribute('aria-disabled'),'true');assert.equal(await page.locator('[data-menu-value="Position:CB"]').count(),0);
  const individualMenu=page.locator('[id="'+await target.getAttribute('aria-controls')+'"]'),capped=individualMenu.locator('[data-menu-value="Focus:passing"]');
  await capped.hover();assert.equal(await capped.getAttribute('data-active'),null);
  assert.equal(await capped.evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
  await individualMenu.evaluate(n=>{n.scrollTop=n.scrollHeight;n.dispatchEvent(new Event('scroll'))});
  assert.equal(await individualMenu.locator('[data-active=true]').count(),0);
  await individualMenu.evaluate(n=>{n.scrollTop=0;n.dispatchEvent(new Event('scroll'))});
  await page.locator('[data-menu-value="Focus:passing"]').dispatchEvent('click');assert.match(await target.innerText(),/Position - ST/);
  await page.locator('[data-menu-value="Focus:shooting"]').click();assert.match(await target.innerText(),/Shooting \(84\)/);assert.equal(await row.evaluate(el=>el.getBoundingClientRect().height),height);
  assert.equal(await page.locator('.training-save-count').innerText(),'3 unsaved changes');
  assert.deepEqual(await barGeometry(),singleChangeGeometry,'Shared Group/Individual counter keeps the same menu size');
  assert.equal(await page.locator('[data-training-individual-filter],.training-individual-toolbar').count(),0);
  assert.equal(await row.count(),1,'Changing target keeps the player visible without a filter');assert.equal(reads,1);
  const sort=page.locator('[data-individual-sort="age"]');await sort.click();assert.equal(await sort.locator('..').getAttribute('aria-sort'),'descending');await sort.click();assert.equal(await sort.locator('..').getAttribute('aria-sort'),'ascending');await sort.click();assert.equal(await sort.locator('..').getAttribute('aria-sort'),'none');
  await target.focus();await target.press('Enter');assert.equal(await target.getAttribute('aria-expanded'),'true');await target.press('Escape');assert.equal(await target.getAttribute('aria-expanded'),'false');
  await page.locator('[data-training-view="group"]').click();
  await page.locator('[data-training-group="defenders"] [data-player-id="42"]').waitFor();
  await page.locator('[data-training-view="individual"]').click();await target.waitFor();assert.match(await target.innerText(),/Shooting \(84\)/);
  await page.locator('[data-training-view="group"]').click();
  assert.equal(reads,1,'Subview switches keep the shared in-memory draft');
  await page.locator('[data-player-id="42"] a').click();await page.getByRole('dialog',{name:'You have unsaved changes'}).waitFor();await page.getByRole('button',{name:'Stay',exact:true}).click();await page.locator('[data-training-dialog]').waitFor({state:'detached'});assert.match(page.url(),/\/training/);assert.equal(await page.locator('[data-training-save]').isVisible(),true);
  // A full-document reload must show the native warning. Dismissing it
  // retains the exact draft; it must not invoke Save or fetch a new projection.
  const reloadWarning=page.waitForEvent('dialog',{timeout:10000});
  await page.evaluate(()=>{setTimeout(()=>location.reload(),0)});
  const cancelledReload=await reloadWarning;
  try{assert.equal(cancelledReload.type(),'beforeunload')}finally{await cancelledReload.dismiss()}
  assert.equal(await page.locator('.training-save-count').innerText(),'3 unsaved changes');
  assert.equal(reads,1);assert.equal(writes,0);
  assert.deepEqual(await barGeometry(),singleChangeGeometry);
  const unexpectedDialogs=[];
  const onUnexpectedDialog=async dialog=>{unexpectedDialogs.push(dialog.type());await dialog.dismiss()};
  page.on('dialog',onUnexpectedDialog);
  const editedRow=await page.locator('[data-player-id="42"]').elementHandle();
  postMode='network';const saveAction=page.locator('[data-training-save]'),discardAction=page.locator('[data-training-discard]');
  const background=node=>getComputedStyle(node).backgroundColor;
  assert.notEqual(await saveAction.evaluate(background),await discardAction.evaluate(background));
  const dimensions=node=>[node.offsetWidth,node.offsetHeight];
  const idleSize=await saveAction.evaluate(dimensions);
  assert.ok(idleSize[1]<=36,'Compact Save/Discard control height');
  assert.deepEqual(await discardAction.evaluate(dimensions),idleSize);
  await saveAction.click();
  try{
   assert.equal(await saveAction.innerText(),'Saving…');
   assert.deepEqual(await barGeometry(),singleChangeGeometry,'Saving preserves the complete floating menu geometry');
   assert.deepEqual(await saveAction.evaluate(dimensions),idleSize);
   assert.deepEqual(await discardAction.evaluate(dimensions),idleSize);
   assert.equal(await saveAction.getAttribute('aria-busy'),'true');
   assert.ok(await saveAction.isDisabled()&&await discardAction.isDisabled());
  }finally{releasePost()}
  await page.locator('[data-training-save]').filter({hasText:'Retry same Save'}).waitFor();assert.equal(writes,1);postMode='ok';await page.locator('[data-training-save]').click();
  const savedAction=page.locator('[data-training-saved]');await savedAction.waitFor();assert.equal(await savedAction.innerText(),'Saved');assert.equal(await savedAction.locator('svg').count(),1);assert.equal(await savedAction.isDisabled(),true);
  assert.deepEqual(await barGeometry(),singleChangeGeometry,'Saved retains Saving menu geometry');
  assert.equal(await page.locator('.training-save-count').innerText(),'3 changes saved');
  assert.deepEqual(await savedAction.evaluate(dimensions),idleSize);
  await page.locator('[data-training-draft-status]').waitFor({state:'hidden'});assert.equal(writes,2);assert.equal(reads,1);assert.equal(await editedRow.evaluate(node=>node.isConnected),true);
  await chooseTraining('[data-training-move="42"]','goalkeepers');postMode='conflict';await page.locator('[data-training-save]').click();await page.locator('[data-training-review]').waitFor();assert.equal(reads,2);await page.locator('[data-training-review]').click();await chooseTraining('[data-training-conflict="member:42"]','local');await page.locator('[data-training-review-done]').click();await page.locator('[data-training-group="goalkeepers"] [data-player-id="42"]').waitFor();assert.equal(writes,3);postMode='ok';await page.locator('[data-training-discard]').click();assert.equal(await page.locator('[data-training-dialog]').count(),0);await page.locator('[data-training-group="midfielders"] [data-player-id="42"]').waitFor();assert.equal(reads,2);
  configuration.assignments[0]={playerId:42,groupId:'forwards',individual:{mode:'Position',position:'ST'}};
  const trainingUrl=page.url();
  await chooseTraining('[data-training-move="42"]','defenders');
  await page.route('**/players/42',route=>route.fulfill({contentType:'text/html',body:'<title>Player</title>'}));
  await page.locator('[data-player-id="42"] a').click();
  await page.locator('[data-training-leave]').click();await page.waitForURL('**/players/42');
  assert.equal(writes,3,'Leaving with a draft does not save it');
  mode='read';await page.goto(trainingUrl);await page.locator('[data-training-group="forwards"] [data-player-id="42"]').waitFor();
  assert.equal(await page.locator('[data-training-readonly]').isVisible(),true);
  assert.equal(await page.locator('[data-training-grid] select,[data-training-grid] .language-trigger').count(),0);
  assert.equal(await page.locator('.training-grip').count(),0);
  assert.equal(await forwardCard.locator('.training-grip-col,.training-move-col').count(),0);
  assert.equal(await forwardCard.locator('thead th').count(),6,'Read-only keeps the same six physical columns as the skeleton');
  assert.equal(await forwardCard.locator('thead th.training-grip-reserve[aria-hidden=true],thead th.training-move-reserve[aria-hidden=true]').count(),2);
  assert.equal(await forwardCard.locator('thead th:not([aria-hidden=true])').count(),4,'Only four semantic headers in read-only Group');
  assert.equal(await forwardCard.locator('.training-grip-reserve :is(button,a,[role=combobox]),.training-move-reserve :is(button,a,[role=combobox])').count(),0,'Neutral slots expose no actions');
  await page.locator('[data-training-view="individual"]').click();await page.locator('[data-individual-player="42"]').waitFor();assert.equal(await page.locator('[data-individual-trigger]').count(),0);assert.match(await page.locator('[data-individual-player="42"]').innerText(),/Position - ST/);
  mode='denied';await page.reload();await page.locator('[data-training-status]').filter({hasText:'Access denied'}).waitFor();
  assert.equal(await page.locator('[data-player-id="42"],[data-individual-player="42"]').count(),0);
  assert.equal(await page.locator('[data-training-authority-link]').count(),0);
  const failure=page.locator('[data-training-status].training-failure');
  const assertFailure=async title=>{
   await failure.getByRole('heading',{name:title,exact:true}).waitFor();
   assert.equal(await page.locator('[data-training-tabs]').isVisible(),false);
   assert.equal(await page.locator('.training-topline').isVisible(),false);
   assert.equal(await page.locator('[data-player-id],[data-individual-player],[data-training-group]').count(),0);
   assert.equal(await bar.isVisible(),false);
  };
  await assertFailure('Access denied');assert.equal(await failure.getByRole('link',{name:'Back to dashboard'}).getAttribute('href'),'/dashboard');
  mode='unavailable';await page.reload();await assertFailure('Training unavailable');
  mode='reconcile';await failure.getByRole('button',{name:'Try again'}).click();await assertFailure('Requires reconciliation');
  mode='write';await failure.getByRole('button',{name:'Try again'}).click();await page.locator('[data-individual-player="42"]').waitFor();assert.equal(await failure.count(),0);assert.equal(await page.locator('[data-training-tabs]').isVisible(),true);
  assert.deepEqual(unexpectedDialogs,[],'Confirmed internal Leave and clean reload must not show a native warning');
  page.off('dialog',onUnexpectedDialog);
  // Accepting the native warning discards only the unsaved in-memory draft.
  mode='write';await page.goto(trainingUrl);
  await page.locator('[data-training-group="forwards"] [data-player-id="42"]').waitFor();
  await chooseTraining('[data-training-move="42"]','defenders');
  const readsBeforeReload=reads,writesBeforeReload=writes;
  const acceptedWarning=page.waitForEvent('dialog',{timeout:10000});
  const reloaded=page.waitForNavigation({waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{setTimeout(()=>location.reload(),0)});
  const acceptedReload=await acceptedWarning;
  try{assert.equal(acceptedReload.type(),'beforeunload')}finally{await acceptedReload.accept()}
  await reloaded;
  await page.locator('[data-training-group="forwards"] [data-player-id="42"]').waitFor();
  assert.equal(await bar.isVisible(),false);
  assert.equal(reads,readsBeforeReload+1);assert.equal(writes,writesBeforeReload);
  checks++;
 }finally{await trainingContext.close()}
 // Local-only Training Debug exercises the same UI with zero Training API
 // calls, even when Save is clicked. OFF returns to the real protected flow.
 preview.closeAllConnections();await new Promise(r=>preview.close(r));
 const localDebug=createPreviewServer({subdomains:true,devPreview:true});
 localDebug.listen(2000,'127.0.0.1');await once(localDebug,'listening');
 const debugContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 try{
  // Simulate an insecure LAN preview on a phone: getRandomValues is available, randomUUID is not.
  await debugContext.addInitScript(()=>{Object.defineProperty(Crypto.prototype,'randomUUID',{configurable:true,value:undefined})});
  const page=await debugContext.newPage();let reads=0,writes=0;const trainingPageErrors=[];page.on('pageerror',error=>trainingPageErrors.push(error.message));
  await page.route('**/api/clubs/*/training',r=>{if(r.request().method()==='POST')writes++;else reads++;return r.fulfill({status:403,json:{error:{code:'training_access_denied'}}})});
  // Explicit disposable database-shaped roster for the isolated browser test.
  const roles=['GK','GK','GK','RB','CB','CB','LB','RWB','LWB','DM','CM','CM','AM','RM','LM','RW','LW','ST','ST','ST','CB','CM','LW','RB','ST'];
  const attrs='passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure speed strength stamina agility gk_reflexes gk_handling gk_positioning gk_aerial'.split(' ');
  const roster=roles.map((primary_position,i)=>({id:900000001+i,display_name:'Debug Player '+String(i+1).padStart(2,'0'),nationality:['ITA','ENG','ESP','GER','FRA','POR','NED','BRA'][i%8],age:16+i%20,primary_position,secondary_positions:primary_position==='GK'?[]:primary_position==='ST'?['RW']:primary_position==='CB'?['DM']:['CM'].filter(p=>p!==primary_position),attributes:Object.fromEntries(attrs.map((key,j)=>[key,i===0&&j===0?99:35+(i*7+j*3)%60]))}));
  await page.route('**/api/clubs/IT-1/roster',r=>{assert.equal(r.request().method(),'GET');return r.fulfill({json:{clubKey:'IT-1',count:roster.length,players:roster}})});
  await page.goto('http://app.localhost:2000/clubs/it/1/training');
  await page.locator('[data-training-status]').filter({hasText:'Access denied'}).waitFor();
  assert.equal(reads,1);assert.equal(await page.locator('[data-training-debug-notice]').count(),0);
  await page.getByRole('button',{name:'Debug Settings',exact:true}).click();
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('[data-dev-control="debug-enabled"]').click()]);
  await page.locator('#training-page[data-training-simulation="true"]').waitFor();await page.locator('[data-player-id]').first().waitFor();assert.equal(await page.locator('[data-training-debug-notice]').count(),0);
  assert.equal(await page.locator('[data-player-id]').count(),25);
  assert.equal(await page.locator('[data-player-id] a').count(),0);
  await page.locator('[data-training-view="individual"]').tap();await page.locator('[data-individual-player]').first().waitFor();
  await page.reload();await page.locator('[data-individual-player]').first().waitFor();
  assert.equal(await page.locator('#training-page').getAttribute('data-training-phase'),'ready');
  assert.equal(await page.locator('[data-training-grid]').isVisible(),false);
  assert.deepEqual(trainingPageErrors,[],'Mobile direct reload must initialize without JS errors');
  await page.locator('[data-training-view="group"]').tap();await page.locator('[data-player-id]').first().waitFor();
  const tableGeometry=async kind=>page.evaluate(kind=>{
   const tables=[...document.querySelectorAll(kind==='group'?'[data-training-grid] .training-table':'[data-training-individual] .training-table')];
   return tables.map(table=>({width:table.getBoundingClientRect().width,headers:[...table.tHead.rows[0].cells].map(c=>c.getBoundingClientRect().width),
    rows:[...table.tBodies[0].rows].filter(r=>r.hasAttribute('data-player-id')||r.hasAttribute('data-individual-player')).map(row=>{
     const flag=row.querySelector('.app-players-nationality-flag'),cell=flag?.closest('td'),f=flag?.getBoundingClientRect(),c=cell?.getBoundingClientRect(),r=row.getBoundingClientRect(),name=row.querySelector('.training-player-name');
     return {height:r.height,cols:[...row.cells].map(c=>c.getBoundingClientRect().width),flag:f?{w:f.width,h:f.height,dx:Math.abs(f.left+f.width/2-c.left-c.width/2),dy:Math.abs(f.top+f.height/2-r.top-r.height/2),loaded:flag.complete&&flag.naturalWidth>0}:null,nameWidth:name?.getBoundingClientRect().width};
    }),overflow:table.scrollWidth>table.clientWidth+1}));
  },kind);
  // Check real line boxes, including a descender sample using the same
  // production name/label styles. Horizontal ellipsis is allowed; vertical
  // clipping is not. Keep the fixture roster and layout unchanged afterwards.
  const assertTrainingText=async(label)=>page.evaluate(label=>{
   const selectors='.training-player-name,.training-heading-text,.training-target-label,.training-positions-text,.fc-positions-visible,.training-readonly-target';
   const nodes=[...document.querySelectorAll('#training-page .training-table :is('+selectors+')')].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().width>0&&getComputedStyle(n).visibility==='visible'&&n.innerText.trim());
   if(!nodes.length)throw Error(label+' missing visible text');
   for(const node of nodes){
    const box=node.getBoundingClientRect(),style=getComputedStyle(node);
    const range=document.createRange();range.selectNodeContents(node);
    for(const rect of range.getClientRects()){
     if(!rect.width||!rect.height)continue;
     if(rect.top<box.top-1||rect.bottom>box.bottom+1)throw Error(label+' vertical text clipping: '+node.innerText);
    }
    if(parseFloat(style.paddingBottom)<2)throw Error(label+' missing descender clearance: '+node.className);
   }
   const name=nodes.find(n=>n.classList.contains('training-player-name'));
   if(name){
    const probe=name.cloneNode(false);probe.textContent='g p q j y';probe.style.position='absolute';probe.style.visibility='hidden';name.parentElement.append(probe);
    try{const b=probe.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(probe);const r=range.getBoundingClientRect();if(r.top<b.top-1||r.bottom>b.bottom+1)throw Error(label+' descender sample clipped');}
    finally{probe.remove()}
   }
  },label);
  // Headings must fit in their cells, not merely avoid document overflow.
  // Check visible text fragments against the actual content box and sort slot.
  const assertTrainingHeadings=async(label,singleLine)=>page.evaluate(({label,singleLine})=>{
   const headings=[...document.querySelectorAll('#training-page .training-table thead .training-heading-text')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==='visible'&&n.innerText.trim());
   if(!headings.length)throw Error(label+' missing headings');
   for(const node of headings){
    const box=node.getBoundingClientRect(),th=node.closest('th'),cell=th.getBoundingClientRect();
    const range=document.createRange();range.selectNodeContents(node);
    const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
    if(!rects.length)throw Error(label+' empty heading '+node.innerText);
    for(const rect of rects){
     // Player alone may extend into the immediately preceding flag header.
     const borrowed=th.classList.contains('training-name-col')&&th.previousElementSibling?.classList.contains('training-flag-col')&&th.previousElementSibling.getClientRects().length>0;
     const leftLimit=borrowed?th.previousElementSibling.getBoundingClientRect().left:cell.left;
     if(rect.left<Math.max(box.left,leftLimit)-1||rect.right>Math.min(box.right,cell.right)+1||rect.top<cell.top-1||rect.bottom>cell.bottom+1)throw Error(label+' clipped heading '+node.innerText);
     if(borrowed){
      const flagSort=th.previousElementSibling.querySelector('.training-sort');
      if(flagSort)if(rect.left<flagSort.getBoundingClientRect().right-1)throw Error(label+' Player overlaps nationality sort');
     }
     const arrow=th.querySelector('.training-sort-chevron');
     if(arrow&&getComputedStyle(arrow).visibility==='visible'){
      const a=arrow.getBoundingClientRect();
      if(rect.left<a.right-1&&rect.right>a.left+1&&rect.top<a.bottom-1&&rect.bottom>a.top+1)throw Error(label+' heading overlaps sort arrow: '+node.innerText);
     }
    }
    if(singleLine&&th.classList.contains('training-positions-col')&&node.innerText.trim()==='Positions'&&new Set(rects.map(r=>Math.round(r.top))).size!==1)throw Error(label+' Positions wraps unnecessarily');
   }
  },{label,singleLine});
  const assertTrainingWidth=async(label)=>page.evaluate(label=>{
   const pane=document.querySelector('.fc-shell-content-scroll'),page=document.querySelector('#training-page');
   const failures=[['shell',pane],['Training',page],['tabs',page.querySelector('[data-training-tabs]')]].filter(([,n])=>n.scrollWidth>n.clientWidth+1).map(([name,n])=>name+': '+n.scrollWidth+' > '+n.clientWidth);
   if(document.documentElement.scrollWidth>innerWidth+1)failures.push('document');
   if(failures.length)throw Error(label+' horizontal overflow: '+failures.join(', '));
  },label);
  for(const width of [320,374,375,376,390,420,421,479,480,481,719,720,721,768,1023,1024,1025,1280,1440,1920]){
   await page.setViewportSize({width,height:900});
   await page.waitForFunction(()=>[...document.querySelectorAll('[data-player-id] img')].every(i=>i.complete&&i.naturalWidth>0));
   await assertTrainingWidth('Group '+width);await assertTrainingText('Group '+width);await assertTrainingHeadings('Group '+width,width>=374);
   const spacing=await page.locator('.training-topline').evaluate(n=>{const s=getComputedStyle(n);return [s.marginTop,s.marginBottom]});
   assert.equal(spacing[0],spacing[1],'Equal topline spacing '+width);
   const cards=await tableGeometry('group');assert.equal(cards.length,4);
   const edgeInfo=page.locator('[data-training-info]').last();
   await edgeInfo.click();const edgePopup=page.locator('[id="'+await edgeInfo.getAttribute('aria-controls')+'"]');await edgePopup.waitFor();
   await assertTrainingWidth('Group tooltip '+width);
   const edgeBounds=await edgePopup.boundingBox(),pageBounds=await page.locator('#training-page').boundingBox();
   assert.ok(edgeBounds.x>=pageBounds.x-1&&edgeBounds.x+edgeBounds.width<=pageBounds.x+pageBounds.width+1,'Tooltip fits Training content '+width);
   await edgeInfo.press('Escape');await edgePopup.waitFor({state:'hidden'});
   for(const table of cards){assert.equal(table.overflow,false,'Group table overflow '+width);assert.ok(table.headers[2]>=58,'Group player column '+width+': '+table.headers[2]);for(const row of table.rows){assert.equal(row.height,36);if(width<=480){assert.equal(table.headers[1],0,'Group flag header hidden '+width);assert.equal(row.cols[1],0,'Group flag cell hidden '+width);assert.equal(row.flag?.w,0);assert.equal(row.flag?.h,0)}else{assert.ok(row.flag?.loaded);assert.equal(row.flag.w,20);assert.equal(row.flag.h,15);assert.ok(row.flag.dx<=1&&row.flag.dy<=1);}assert.ok(row.cols.every((v,i)=>Math.abs(v-table.headers[i])<=1));}}
   assert.ok(cards.every(t=>t.headers.every((v,i)=>Math.abs(v-cards[0].headers[i])<=1)),'Group columns consistent '+width);
   await page.locator('[data-training-view="individual"]').click();await page.locator('[data-individual-player]').first().waitFor();
   await page.waitForFunction(()=>[...document.querySelectorAll('[data-individual-player] img')].every(i=>i.complete&&i.naturalWidth>0));
   await assertTrainingWidth('Individual '+width);await assertTrainingText('Individual '+width);await assertTrainingHeadings('Individual '+width,width>=374);
   assert.equal(await page.locator('[data-individual-sort="nationality"]').isVisible(),width>480,'Nationality sort follows flag column '+width);
   if(width===375){
    const posSort=page.locator('[data-individual-sort="positions"]');
    for(const order of ['descending','ascending','none']){await posSort.click();assert.equal(await posSort.locator('..').getAttribute('aria-sort'),order);await assertTrainingHeadings('Individual 375 '+order,true);}
   }
   const [individual]=await tableGeometry('individual');assert.equal(individual.overflow,false,'Individual table overflow '+width);
   const edgeTarget=page.locator('[data-individual-trigger]').first();await edgeTarget.click();
   const edgeMenu=page.locator('[id="'+await edgeTarget.getAttribute('aria-controls')+'"]');await edgeMenu.waitFor();
   await assertTrainingWidth('Individual dropdown '+width);
   const targetBox=await edgeTarget.boundingBox(),menuBox=await edgeMenu.boundingBox();
   assert.ok(Math.abs(targetBox.x+targetBox.width-menuBox.x-menuBox.width)<=2,'Individual menu aligned to generator right edge '+width);
   if(width>=1024)assert.ok(Math.abs(targetBox.width-menuBox.width)<=1,'Desktop menu and generator equal width '+width);
   else assert.ok(Math.abs(menuBox.width-targetBox.width)<=1,'Mobile menu matches generator width '+width);
   assert.equal(await page.locator('[data-training-individual-filter],.training-individual-toolbar').count(),0);
   await edgeTarget.press('Escape');await edgeMenu.waitFor({state:'hidden'});
   assert.equal(individual.headers.length,6,'Individual includes a spacer before its target');assert.ok(individual.headers[1]>=48,'Individual player column '+width);
   const identityWidths=await page.locator('.training-individual-table').evaluate(table=>{
    const ref=document.createElement('table');ref.className='app-players-table';ref.dataset.playersPublic='';ref.dataset.playersTableMode='overview';ref.hidden=true;document.body.append(ref);
    const s=getComputedStyle(ref),expected=['flag','name','positions','age'].map(key=>parseFloat(s.getPropertyValue('--app-players-'+key+'-width')));ref.remove();
    return {expected,content:table.parentElement.clientWidth};
   });
   const exact=identityWidths.content>=900;
   if(width>=1440)assert.ok(individual.headers[4]>0,'Wide Individual layout uses elastic spacer');
   if(exact)assert.ok(individual.headers.slice(0,4).every((v,i)=>Math.abs(v-identityWidths.expected[i])<=1),'Individual columns match Players '+width+': '+individual.headers.slice(0,4)+' vs '+identityWidths.expected);
   for(const row of individual.rows){assert.equal(row.height,36);if(width<=480){assert.equal(individual.headers[0],0,'Individual flag header hidden '+width);assert.equal(row.cols[0],0,'Individual flag cell hidden '+width);assert.equal(row.flag?.w,0);assert.equal(row.flag?.h,0)}else{assert.ok(row.flag?.loaded&&row.flag.w===20&&row.flag.h===15&&row.flag.dx<=1&&row.flag.dy<=1);}assert.ok(row.cols.every((v,i)=>Math.abs(v-individual.headers[i])<=1));}
   await page.locator('[data-training-view="group"]').click();await page.locator('[data-player-id]').first().waitFor();
  }
  // Geometry-only sweep across the full supported desktop/phone range.
  // Keep the expensive interaction matrix above; here step by 16px plus
  // every pixel around responsive viewport cutoffs to catch narrow gaps.
  const sweepWidths=[...new Set([...Array.from({length:101},(_,i)=>320+i*16),...Array.from({length:17},(_,i)=>472+i),...Array.from({length:17},(_,i)=>712+i),...Array.from({length:17},(_,i)=>1016+i)])].sort((a,b)=>a-b);
  for(const view of ['group','individual']){
   await page.locator('[data-training-view="'+view+'"]').click();
   await page.locator(view==='group'?'[data-player-id]':'[data-individual-player]').first().waitFor();
   for(const width of sweepWidths){
    await page.setViewportSize({width,height:900});
    // ResizeObserver fits even invisible help popups to the new pane and
    // schedules mobile presentation on the next animation frame. Measure the
    // settled layout, not the previous viewport's tooltip offsets in WebKit.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
    await page.evaluate(({view,width})=>{
     const root=document.querySelector('#training-page'),pane=document.querySelector('.fc-shell-content-scroll');
     const fail=reason=>{throw Error('Training sweep '+view+' '+width+': '+reason)};
     const overflow=[['document',document.documentElement,innerWidth],['Training',root,root.clientWidth],['shell',pane,pane.clientWidth]].filter(([,n,limit])=>n.scrollWidth>limit+1);
     if(overflow.length){
      const bounds=root.getBoundingClientRect();
      const offenders=[...root.querySelectorAll('*')].filter(n=>{const r=n.getBoundingClientRect();return r.width>0&&(r.right>bounds.right+1||r.left<bounds.left-1)}).slice(0,12).map(n=>n.tagName+'.'+String(n.getAttribute('class')??''));
      fail('horizontal overflow: '+overflow.map(([name,n,limit])=>name+' '+n.scrollWidth+' > '+limit).join(', ')+'; outside Training: '+offenders.join(', '));
     }
     for(const table of root.querySelectorAll('.training-table')){
      if(!table.getClientRects().length)continue;
      if(table.scrollWidth>table.clientWidth+1)fail('table overflow');
      const cells=[...table.tHead.rows[0].cells],name=table.querySelector('th.training-name-col'),age=table.querySelector('th.training-age-col'),flag=table.querySelector('th.training-flag-col');
      if(name.getBoundingClientRect().width<(view==='group'?58:48)-1)fail('player column too narrow');
      if(age.getBoundingClientRect().width<(view==='individual'?54:36)-1)fail('Age column too narrow');
      if((flag.getBoundingClientRect().width===0)!==(width<=480))fail('flag breakpoint mismatch');
      for(const row of table.tBodies[0].rows){
       if(row.classList.contains('training-empty-row')){
        const visible=[...row.cells].filter(c=>c.getClientRects().length&&c.getBoundingClientRect().width>0);
        const headers=cells.filter(c=>getComputedStyle(c).display!=='none');
        if(visible.length!==1||visible[0].colSpan!==headers.length||Math.abs(visible[0].getBoundingClientRect().width-table.getBoundingClientRect().width)>1)fail('empty row must span exactly the visible columns');
        continue;
       }
       if(row.cells.length!==cells.length)continue;
       for(let i=0;i<cells.length;i++)if(Math.abs(row.cells[i].getBoundingClientRect().width-cells[i].getBoundingClientRect().width)>1)fail('header/body column mismatch');
      }
     }
    },{view,width});
   }
  }
  await page.locator('[data-training-view="group"]').click();await page.locator('[data-player-id]').first().waitFor();
  await page.setViewportSize({width:390,height:844});
  // Real mouse path (Chromium/WebKit), including cancellation and local-only drop.
  await page.setViewportSize({width:1440,height:1000});
  const grip=page.locator('[data-training-drag="900000001"]'),destination=page.locator('[data-training-group="defenders"] .training-group-head');
  await grip.scrollIntoViewIfNeeded();
  const from=await grip.boundingBox(),to=await destination.boundingBox();assert.ok(from&&to);
  const x=from.x+from.width/2,y=from.y+from.height/2,tx=to.x+to.width/2,ty=to.y+to.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(tx,ty,{steps:10});
  await page.locator('.training-drag-ghost').waitFor();await page.locator('[data-training-group="defenders"].is-drop-target').waitFor();
  await page.keyboard.press('Escape');await page.mouse.up();assert.equal(await page.locator('.training-drag-ghost,.is-drop-target').count(),0);
  assert.equal(await page.locator('[data-training-group="goalkeepers"] [data-player-id="900000001"]').count(),1);
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(tx,ty,{steps:10});await page.mouse.up();
  await page.locator('[data-training-group="defenders"] [data-player-id="900000001"]').waitFor();
  assert.equal(await page.locator('.training-drag-ghost,.is-drop-target').count(),0);assert.equal(reads,1);assert.equal(writes,0);
  // Touch pointer lifecycle in both engines; actual device gestures remain manual QA.
  const touch=page.locator('[data-training-drag="900000001"]'),touchTarget=page.locator('[data-training-group="goalkeepers"] .training-group-head');
  await touch.scrollIntoViewIfNeeded();
  const tf=await touch.boundingBox(),tt=await touchTarget.boundingBox();assert.ok(tf&&tt);
  await page.evaluate(({x,y,tx,ty})=>{
   const node=document.querySelector('[data-training-drag="900000001"]'),options={bubbles:true,cancelable:true,pointerId:77,pointerType:'touch',isPrimary:true,button:0};
   node.dispatchEvent(new PointerEvent('pointerdown',{...options,clientX:x,clientY:y}));
   window.dispatchEvent(new PointerEvent('pointermove',{...options,clientX:tx,clientY:ty}));
   window.dispatchEvent(new PointerEvent('pointerup',{...options,clientX:tx,clientY:ty}));
  },{x:tf.x+tf.width/2,y:tf.y+tf.height/2,tx:tt.x+tt.width/2,ty:tt.y+tt.height/2});
  await page.locator('[data-training-group="goalkeepers"] [data-player-id="900000001"]').waitFor();
  assert.equal(await page.locator('.training-drag-ghost,.is-drop-target').count(),0);
  const info=page.locator('[data-training-info="goalkeepers"]');await info.click();assert.equal(await info.locator('svg').count(),1);await page.locator('#training-program-help-goalkeepers').waitFor();await info.press('Escape');await page.locator('#training-program-help-goalkeepers').waitFor({state:'hidden'});
  await page.setViewportSize({width:390,height:844});
  // Flags remain passive at every width: hidden on phones, visible and
  // noninteractive above the 480px cutoff. Exercise both states in both views.
  const assertPassiveFlags=async()=>{
   const flags=page.locator('#training-page .app-players-nationality-flag');
   assert.ok(await flags.count()>0);
   assert.equal(await flags.evaluateAll(nodes=>nodes.every(n=>n.alt&&n.tabIndex===-1&&!n.hasAttribute('data-player-country')&&!n.hasAttribute('title')&&!n.hasAttribute('aria-describedby'))),true);
   for(const width of [390,480,481,1440]){
    await page.setViewportSize({width,height:844});
    const flag=flags.first();
    if(width<=480){
     await flag.waitFor({state:'hidden'});
     assert.equal(await flags.evaluateAll(nodes=>nodes.every(n=>n.getClientRects().length===0)),true);
    }else{
     await flag.waitFor({state:'visible'});await flag.hover();
     assert.equal(await flag.getAttribute('aria-describedby'),null);
    }
    assert.equal(await page.locator('#app-players-nationality-tooltip:not([hidden])').count(),0);
   }
   await page.setViewportSize({width:390,height:844});
  };
  await assertPassiveFlags();await page.locator('[data-training-view="individual"]').click();await page.locator('[data-individual-player]').first().waitFor();
  await assertPassiveFlags();
  // WebKit can append a layout-generated newline to a table header.
  // Compare the exact visible copy, ignoring only outer whitespace.
  const individualHeading=page.locator('.training-individual-table th.training-target-col');
  assert.equal((await individualHeading.innerText()).trim(),'Individual');
  assert.equal(await individualHeading.locator('.training-mobile-label').isVisible(),true);
  assert.equal(await individualHeading.locator('.training-full-label').isHidden(),true);
  assert.ok(await page.locator('[data-individual-player] .training-player-name .training-mobile-label').first().isVisible());
  assert.ok(await page.locator('[data-individual-player] .training-player-name .training-full-label').first().isHidden());
  const mobileTarget=page.locator('[data-individual-trigger]').first();assert.doesNotMatch(await mobileTarget.innerText(),/Position - /);
  await mobileTarget.tap();const mobileList=page.locator('[id="'+await mobileTarget.getAttribute('aria-controls')+'"]');await mobileList.waitFor();
  await mobileTarget.tap();assert.equal(await mobileTarget.getAttribute('aria-expanded'),'false');
  if(await page.evaluate(()=>matchMedia('(hover:none) and (pointer:coarse)').matches)){assert.equal(await mobileList.getAttribute('data-training-menu-closing'),'');assert.equal(await mobileList.evaluate(n=>n.inert),true)}
  await mobileTarget.tap();await mobileList.waitFor();assert.equal(await mobileTarget.getAttribute('aria-expanded'),'true');
  assert.equal(await mobileList.evaluate(n=>n.inert),false);await page.waitForFunction(id=>{const n=document.getElementById(id);return n&&!n.hidden&&n.getAnimations().every(a=>a.playState!=='running')},await mobileList.getAttribute('id'));
  const mobileChoice=mobileList.locator('[data-menu-value^="Focus:"]:not([aria-disabled=true])').first();
  // Menu option and trigger can have different layout-generated trailing
  // newlines in WebKit. Preserve exact semantic text and the no-count check.
  const choiceName=(await mobileChoice.innerText()).trim();
  assert.ok(choiceName);assert.doesNotMatch(choiceName,/\(\d+\)/);
  await mobileChoice.tap();
  assert.equal((await mobileTarget.locator('.training-target-label').innerText()).trim(),choiceName);
  await page.locator('[data-training-view="group"]').click();await page.locator('[data-player-id]').first().waitFor();

  // Observe real animation calls without depending on test-runner timing.
  await page.evaluate(()=>{
   const native=Element.prototype.animate;window.__trainingInfoMotion=[];
   Element.prototype.animate=function(frames,options){if(this.classList.contains('training-help-popup'))window.__trainingInfoMotion.push({id:this.id,to:frames.at(-1).opacity,duration:options.duration});return native.call(this,frames,options)};
  });
  async function checkMobileInfo(control){
   await control.scrollIntoViewIfNeeded();
   const id=await control.getAttribute('aria-controls'),tip=page.locator('[id="'+id+'"]');
   await control.tap();assert.equal(await control.getAttribute('aria-expanded'),'true');
   await tip.waitFor();await page.waitForFunction(id=>{const n=document.getElementById(id);return n&&getComputedStyle(n).opacity==='1'},id);
   await control.tap();assert.equal(await tip.getAttribute('aria-hidden'),'true');
   await tip.waitFor({state:'hidden'});
   const trace=await page.evaluate(id=>window.__trainingInfoMotion.filter(e=>e.id===id).slice(-2),id);
   assert.deepEqual(trace,[{id,to:1,duration:160},{id,to:0,duration:140}],'Info uses full motion lifecycle: '+id);
   const appearance=await control.evaluate(n=>({transition:getComputedStyle(n).transitionDuration,expanded:n.getAttribute('aria-expanded')}));
   assert.ok(appearance.transition.split(',').some(v=>parseFloat(v)>0));assert.equal(appearance.expanded,'false');
  }
  const mobileInfos=page.locator('[data-training-info]');
  assert.equal(await mobileInfos.count(),4);
  for(let i=0;i<await mobileInfos.count();i++)await checkMobileInfo(mobileInfos.nth(i));
  const mobileInfo=mobileInfos.first(),mobileTip=page.locator('[id="'+await mobileInfo.getAttribute('aria-controls')+'"]');
  await mobileInfo.tap();await mobileInfo.tap();assert.equal(await mobileTip.getAttribute('aria-hidden'),'true');await mobileInfo.tap();assert.equal(await mobileTip.getAttribute('aria-hidden'),'false');
  await page.waitForFunction(id=>{const n=document.getElementById(id);return n&&getComputedStyle(n).opacity==='1'},await mobileTip.getAttribute('id'));
  await mobileInfo.tap();await mobileTip.waitFor({state:'hidden'});
  const add=page.locator('[data-training-new-group]'),dialog=page.locator('[data-training-dialog]'),name=page.locator('[data-training-name-input]');
  await add.scrollIntoViewIfNeeded();const gridBefore=await page.locator('[data-training-grid]').evaluate(el=>el.offsetTop);await add.click();await dialog.waitFor();
  assert.equal(await dialog.evaluate(el=>el.open),true);assert.equal(await name.evaluate(el=>document.activeElement===el),true);
  const cancelCreate=dialog.locator('[data-training-dialog-cancel]'),create=dialog.locator('[data-training-name-submit]');
  assert.deepEqual(await cancelCreate.evaluate(n=>[n.offsetWidth,n.offsetHeight]),await create.evaluate(n=>[n.offsetWidth,n.offsetHeight]));
  assert.notEqual(await cancelCreate.evaluate(n=>getComputedStyle(n).backgroundColor),await create.evaluate(n=>getComputedStyle(n).backgroundColor));
  assert.ok(['app-search-in','training-touch-in'].includes(await dialog.locator('.training-dialog-panel').evaluate(el=>getComputedStyle(el).animationName)));
  const gridDuring=await page.locator('[data-training-grid]').evaluate(el=>el.offsetTop);assert.equal(gridBefore,gridDuring);
  await name.press('Escape');await dialog.waitFor({state:'detached'});assert.equal(await add.evaluate(el=>document.activeElement===el),true);
  await add.tap();await name.fill('');await page.locator('[data-training-name-submit]').tap();
  await dialog.locator('[role="alert"]').waitFor();assert.equal((await dialog.locator('[role="alert"]').innerText()).trim(),'Enter a valid group name');
  await name.fill('Goalkeepers');await page.locator('[data-training-name-submit]').tap();await dialog.locator('[role="alert"]').waitFor();assert.equal(await dialog.evaluate(el=>el.open),true);
  assert.equal((await dialog.locator('.training-name-footer>[role="alert"]').innerText()).trim(),'A group with this name already exists.');
  await name.fill('Debug extra group');await page.locator('[data-training-name-submit]').tap();await dialog.waitFor({state:'detached'});assert.equal(await page.locator('[data-training-group]').count(),5);
  const custom=page.locator('[data-training-group]').filter({has:page.getByRole('heading',{name:'Debug extra group',exact:true})});
  await checkMobileInfo(custom.locator('[data-training-info]'));
  await custom.locator('[data-training-delete]').tap();await dialog.getByRole('heading',{name:'Delete group?'}).waitFor();
  assert.equal((await dialog.locator('.training-delete-name').innerText()).trim(),'Debug extra group');
  assert.equal(await dialog.locator('.training-dialog-message').count(),0,'Empty group confirmation has no redundant question');
  await dialog.locator('[data-training-dialog-cancel]').tap();await dialog.waitFor({state:'detached'});
  assert.equal(await custom.count(),1);
  await custom.locator('[data-training-rename]').click();await name.fill('Debug renamed group');await page.locator('[data-training-name-submit]').click();await dialog.waitFor({state:'detached'});await page.getByRole('heading',{name:'Debug renamed group',exact:true}).waitFor();
  assert.equal(writes,0);assert.equal(reads,1);
  const program=page.locator('[data-training-program]');
  for(const width of [320,390,768,1024,1440,1920]){
   await page.setViewportSize({width,height:900});
   const programHeights=await page.locator('.training-program:has([data-training-program])').evaluateAll(rows=>rows.map(row=>[row.querySelector('[data-training-program]').getBoundingClientRect().height,row.querySelector('[data-training-info]').getBoundingClientRect().height]));
   assert.ok(programHeights.length>0&&programHeights.every(([program,info])=>Math.abs(program-info)<=1&&info===28),'Program and info controls share the same height '+width);
   await program.click();
   const programList=page.locator('[id="'+await program.getAttribute('aria-controls')+'"]');
   const options=programList.locator('[role=option]');
   assert.ok(await options.count()>0&&await options.evaluateAll(nodes=>nodes.every(n=>parseFloat(getComputedStyle(n).minHeight)===28&&n.getBoundingClientRect().height>=27)),'Program option compact height '+width);
   await programList.evaluate(n=>{n.scrollTop=n.scrollHeight;n.dispatchEvent(new Event('scroll'))});
   assert.equal(await programList.locator('[data-active=true]').count(),0);
   assert.equal(await programList.getAttribute('data-pointer-scrolling'),'');
   await program.press('Escape');
  }
  await page.setViewportSize({width:390,height:844});
  await program.click();await page.locator('[id="'+await program.getAttribute('aria-controls')+'"]').locator('[data-menu-value="Finishing"]').click();
  // A real click must work at the default mobile widget position.
  // Wait for the entry animation/observer to reconcile the obstacle.
  await page.waitForFunction(()=>{
   const widget=document.querySelector('.fc-dev-widget'),bar=document.querySelector('[data-training-draft-status]');
   if(!widget||!bar||bar.hidden)return false;
   const a=widget.getBoundingClientRect(),b=bar.getBoundingClientRect();
   return a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom;
  });
  assert.equal(await page.locator('.fc-dev-widget').isVisible(),true);
  const mobileBar=page.locator('[data-training-draft-status]');
  const sameLine=await mobileBar.evaluate(n=>{const a=n.querySelector('.training-save-label').getBoundingClientRect(),b=n.querySelector('.training-save-actions').getBoundingClientRect();return a.top<b.bottom&&b.top<a.bottom});assert.ok(sameLine,'Mobile count and actions share a row');
  await page.locator('[data-training-save]').tap();await page.locator('[data-training-draft-status]').waitFor({state:'hidden'});assert.deepEqual(trainingPageErrors,[],'Mobile Save and New group must work without randomUUID');
  assert.equal(reads,1);assert.equal(writes,0);assert.match(await program.innerText(),/Finishing/);
  const occupied=page.locator('[data-training-group]').filter({has:page.getByRole('heading',{name:'Debug renamed group',exact:true})});
  const groupId=await occupied.getAttribute('data-training-group');
  const moveToCustom=page.locator('[data-training-move="900000001"]');
  await moveToCustom.click();await page.locator('[id="'+await moveToCustom.getAttribute('aria-controls')+'"]').locator('[data-menu-value="'+groupId+'"]').click();
  await occupied.locator('[data-player-id="900000001"]').waitFor();
  await occupied.locator('[data-training-rename]').scrollIntoViewIfNeeded();
  const scrollPane=page.locator('.fc-shell-content-scroll'),beforeRename=await scrollPane.evaluate(n=>n.scrollTop);
  assert.ok(beforeRename>0,'Exercise an actually scrolled view');
  await occupied.locator('[data-training-rename]').click();
  const renameLabel=dialog.locator('.training-dialog-label');assert.equal(await name.getAttribute('aria-labelledby'),await renameLabel.getAttribute('id'));
  // Older WebKit exposes only the prefixed computed CSS property.
  assert.equal(await renameLabel.evaluate(n=>{
   const style=getComputedStyle(n);
   return style.getPropertyValue('user-select')||style.getPropertyValue('-webkit-user-select');
  }),'none');
  await dialog.locator('[data-training-dialog-cancel]').focus();await renameLabel.click();
  assert.equal(await name.evaluate(n=>document.activeElement===n),false,'Clicking the label does not focus input');
  await name.fill('Occupied renamed');await page.locator('[data-training-name-submit]').click();await dialog.waitFor({state:'detached'});
  const renamed=page.locator('[data-training-group="'+groupId+'"]');
  assert.equal((await renamed.locator('h2').innerText()).trim(),'Occupied renamed');assert.equal(await renamed.locator('[data-player-id="900000001"]').count(),1);
  assert.ok(Math.abs(await scrollPane.evaluate(n=>n.scrollTop)-beforeRename)<=1,'Rename retains scroll position');
  await renamed.locator('[data-training-delete]').click();await dialog.getByRole('heading',{name:'Delete group?'}).waitFor();
  assert.match(await dialog.innerText(),/Players will return to their default groups/);
  await dialog.locator('[data-training-dialog-cancel]').click();await dialog.waitFor({state:'detached'});assert.equal(await renamed.locator('[data-player-id="900000001"]').count(),1);
  await renamed.locator('[data-training-delete]').click();await dialog.locator('[data-training-delete-confirm]').click();await dialog.waitFor({state:'detached'});
  assert.equal(await renamed.count(),0);await page.locator('[data-training-group="goalkeepers"] [data-player-id="900000001"]').waitFor();
  assert.equal(await page.locator('[data-player-id]').count(),25);assert.equal(reads,1);assert.equal(writes,0);
  await page.locator('[data-training-save]').click();await page.locator('[data-training-draft-status]').waitFor({state:'hidden'});
  await page.locator('[data-training-view="individual"]').click();await page.locator('[data-individual-player]').first().waitFor();
  assert.equal(await page.locator('[data-individual-player]').count(),25);
  await page.getByRole('button',{name:'Debug Settings',exact:true}).click();
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('[data-dev-control="debug-enabled"]').click()]);
  await page.locator('[data-training-status]').filter({hasText:'Access denied'}).waitFor();
  assert.equal(reads,2);assert.equal(writes,0);assert.equal(await page.locator('[data-training-debug-notice],[data-individual-player],[data-player-id]').count(),0);checks++;
 }finally{await debugContext.close();localDebug.closeAllConnections();await new Promise(r=>localDebug.close(r))}
 console.log('Profile sidebar browser matrix PASS: '+checks+' cases');
}finally{preview.closeAllConnections();await new Promise(r=>preview.close(r));await browser.close();}
