// Dedicated Admin page browser acceptance: no retired Admin password form.
// Real Worker/D1 authorization and rollback are covered by backend Vitest suites.
import assert from 'node:assert/strict';
import {createBrowserTiming} from '../tools/ci-browser-timing.mjs';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';
import {checkKitEditor} from './kit-editor-browser.mjs';
import {checkPhotoReview} from './photo-review-browser.mjs';
const require=createRequire(new URL('../backend/package.json',import.meta.url));
const playwright=await import(process.env.FC_ADMIN_PLAYWRIGHT||require.resolve('playwright'));
const timing=createBrowserTiming('admin-settings',process.env.FC_ADMIN_ENGINE||'chromium');
const browser=await playwright[process.env.FC_ADMIN_ENGINE||'chromium'].launch({headless:true,...(process.env.FC_ADMIN_CHROME?{executablePath:process.env.FC_ADMIN_CHROME,args:['--no-sandbox']}: {})});
timing.mark('browser-ready');
const preview=createPreviewServer({subdomains:true,devPreview:false});
let checks=0;
try{
 preview.listen(2000,'127.0.0.1');await once(preview,'listening');timing.mark('preview-ready');
 for(const language of ['en','de','es','fr','it'])for(const theme of ['dark','light'])for(const width of [320,390,768,1440]){
  const contextStart=timing.now();
  const context=await browser.newContext({viewport:{width,height:900},locale:language});
  try{
   await context.addInitScript(({language,theme})=>{
    localStorage.setItem('football-conductor:language',language);
    localStorage.setItem('football-conductor:theme',theme);
   },{language,theme});
   const page=await context.newPage(),errors=[];
   timing.sample('context-page-ready',timing.now()-contextStart);
   page.on('pageerror',e=>errors.push(e.message));
   let adminCalls=0;
   await page.route('**/api/admin/**',async route=>{adminCalls++;return route.fulfill({status:401,contentType:'application/json',body:'{"error":{"code":"unauthorized"}}'});});
   await page.route('**/api/account/permissions',route=>route.fulfill({status:401,contentType:'application/json',body:'{"error":{"code":"unauthorized"}}'}));
   await page.route('**/api/world',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":{"code":"world_unavailable"}}'}));
   const routeStart=timing.now();
   await page.goto('http://localhost:2000/settings');
   assert.deepEqual(await page.locator('.app-settings-grid h2').allTextContents(),await page.locator('#app-language-heading,#app-theme-heading').allTextContents());
   assert.equal(await page.locator('.app-settings-grid h2').count(),2);
   assert.equal(await page.locator('[data-admin-settings]').count(),0);
   assert.equal(adminCalls,0);
   await page.goto('http://localhost:2000/settings?view=admin');
   assert.equal(await page.locator('.app-settings-grid').isVisible(),true);
   assert.equal(await page.locator('[data-admin-settings]').count(),0);
   assert.equal(adminCalls,0,'The retired Settings query never mounts Admin');
   await page.goto('http://app.localhost:2000/admin/calendar');
   assert.equal(await page.locator('#app-settings').count(),0);
   assert.equal(await page.locator('#app-nav-dashboard.is-active,#app-nav-settings.is-active').count(),0);
   await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
   timing.sample('denied-route-sequence-ready',timing.now()-routeStart);
   assert.equal(await page.locator('#app-admin').isVisible(),false);
   assert.equal(await page.locator('#main-content').innerText(),'');
   assert.equal(await page.locator('[data-admin-signin-link] a').isVisible(),false);
   assert.equal(await page.locator('[data-admin-no-permission]').isVisible(),false);
   assert.equal(await page.locator('#app-nav-admin').count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.deepEqual(errors,[]);
   assert.equal(adminCalls>0,true,'Admin session is checked but never assumed');
   checks++;
  }finally{await context.close();}
 }

 timing.mark('denied-matrix-complete');
  // Permission-gated discoverability and direct access, using synthetic HTTP
 // responses only. No live administrative write is performed by this suite.
 for(const grant of ['denied','read','write','revoked-write','unavailable']){
  const context=await browser.newContext({viewport:{width:390,height:844}});
  try{
   let permissions=grant==='denied'?['admin.access']:['admin.access','admin.world.read',...(['write','revoked-write'].includes(grant)?['admin.world.write']:[])];
   let revoked=false,writes=0,permissionReads=0,writeDenied=false,releasePrepare;
   const preparePending=new Promise(resolve=>releasePrepare=resolve);
   let world={schemaVersion:1,generation:'11111111-1111-4111-8111-111111111111',revision:0,seasonNumber:0,day:0,phase:'unstarted'};
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/api/account/permissions',route=>{
    permissionReads++;
    return route.fulfill({status:revoked?401:grant==='unavailable'?503:200,contentType:'application/json',body:JSON.stringify({permissions:revoked?[]:permissions})});
   });
   await page.route('**/api/world',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.route('**/api/admin/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(revoked)return route.fulfill({status:401,contentType:'application/json',body:'{}'});
    let data;
    if(path==='/api/admin/inspection/access')data={reset:permissions.includes('admin.world.write'),economy:false,monitoring:true,audit:true};
    else if(path==='/api/admin/session')data={actor:{id:'synthetic-admin',email:'admin@example.invalid'},csrfToken:'a'.repeat(64)};
    else if(path==='/api/admin/world')data={world};
    else if(path==='/api/admin/seasons/events')data={world,mode:world.seasonNumber===0?'uninitialized':'legacy',events:[],calendarReady:false};
    else if(path==='/api/admin/seasons/prepare'){
     writes++;assert.ok(['write','revoked-write'].includes(grant));
     if(writeDenied)return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({error:{code:'permission_denied'}})});
     assert.equal(route.request().headers()['x-csrf-token'],'a'.repeat(64));
     assert.deepEqual(route.request().postDataJSON(),{expectedGeneration:world.generation,expectedRevision:world.revision});
     if(grant==='write')await preparePending;
     world={...world,revision:1,seasonNumber:1,phase:'preparing'};data={world};
    }else throw Error('Unexpected Admin request '+path);
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
   });
   await page.goto('http://app.localhost:2000/settings');
   await page.waitForLoadState('networkidle');
   const allowed=['read','write','revoked-write'].includes(grant);
   assert.equal(await page.locator('#app-nav-admin').count(),allowed?1:0);
   assert.equal(permissionReads,1,'One fresh permission read per public document');
   if(allowed){
    if(await page.locator('#shell-menu').isVisible())await page.locator('#shell-menu').click();
    await page.locator('#app-nav-admin').click();await page.waitForURL('**/admin');
    await page.locator('#app-admin[data-admin-access="granted"]').waitFor({state:'visible'});
    await page.locator('[data-admin-card="calendar"]').click();
    await page.waitForURL('**/admin/calendar');
   }else await page.goto('http://app.localhost:2000/admin/calendar');
   await page.waitForLoadState('networkidle');
   assert.equal(await page.locator('[data-admin-signed-in]').isVisible(),allowed);
   assert.equal(await page.locator('#app-admin').isVisible(),allowed);
   if(!allowed)assert.equal(await page.locator('#main-content').innerText(),'');
   assert.equal(await page.locator('#app-nav-admin[aria-current="page"]').count(),allowed?1:0);
   assert.equal(await page.locator('[data-admin-prepare]').isEnabled(),['write','revoked-write'].includes(grant));
   assert.equal(await page.locator('[data-admin-players]').count(),0,'Calendar page contains no Players form');
   assert.equal(writes,0,'Navigation and hydration never mutate the world');
   if(grant==='revoked-write'){
    writeDenied=true;await page.locator('[data-admin-prepare]').click();
    await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
    assert.equal(await page.locator('#main-content').innerText(),'');
    assert.equal(await page.locator('[data-admin-signed-in]').isVisible(),false);
    assert.equal(await page.locator('#app-nav-admin').count(),0);
    assert.equal(await page.locator('[data-admin-prepare]').isEnabled(),false);
    assert.equal(writes,1);
   }
   if(grant==='write'){
    assert.equal(await page.locator('[data-admin-operations] button:visible').count(),0);
    assert.equal(await page.locator('[data-admin-reset-link]').isVisible(),false);
    assert.equal(await page.locator('[data-admin-details]').count(),0);
    await page.locator('[data-admin-prepare]').click();
    try{
     await page.locator('.admin-summary-actions [data-admin-working]').waitFor({state:'visible'});
     assert.equal(await page.locator('[data-admin-status]').isVisible(),false,'Busy feedback does not replace the top message');
    }finally{releasePrepare()}
    await page.waitForFunction(()=>document.querySelector('[data-admin-world]').textContent.includes('Season 1'));
    assert.equal(writes,1);
    assert.equal(await page.locator('[data-admin-command="initialize"]').isEnabled(),true);
    assert.equal(await page.locator('[data-admin-operations] button:visible').count(),1,'Show only the action available now');
    assert.equal(await page.locator('[data-admin-prepare]').isVisible(),false);
    assert.equal(await page.locator('[data-admin-reset-link]').isVisible(),true,'Calendar links to the dedicated reset page');
    assert.equal(await page.locator('[data-admin-reset-section]>summary').count(),0);
    assert.equal(await page.locator('[data-admin-working]').isVisible(),false);
    assert.equal(await page.locator('[data-admin-reset-link]').getAttribute('href'),'/admin/reset');
    assert.equal(await page.locator('[data-admin-reset-confirm],[data-admin-reset]').count(),0);
   }
   if(allowed&&grant!=='revoked-write'){
    assert.equal(permissionReads,1,'Settings, Admin directory and Calendar reuse one per-tab permissions check');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await page.locator('[data-admin-world]').isVisible(),true);
    revoked=true;
    await page.locator('[data-admin-refresh]').click();
    await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
    assert.equal(await page.locator('#main-content').innerText(),'');
    assert.equal(await page.locator('[data-admin-signed-in]').isVisible(),false);
    assert.equal(await page.locator('#app-nav-admin').count(),0,'Revocation removes the Admin link');
    assert.equal(await page.locator('[data-admin-prepare]').isEnabled(),false);
   }
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close();}
 }

 timing.mark('permissions-matrix-complete');
  // Admin directory and Players are permission checked but do not call the World Admin API.
 for(const permissionSet of [[],['admin.access','admin.world.read'],['admin.access','admin.world.read','admin.world.write']]){
  const context=await browser.newContext({viewport:{width:390,height:844}});
  try{
   const page=await context.newPage(),errors=[];let adminCalls=0,permissionReads=0,previewCalls=0,commitCalls=0,sessionReads=0;
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/api/account/permissions',route=>{permissionReads++;return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({permissions:permissionSet})})});
   await page.route('**/api/admin/**',route=>{adminCalls++;return route.fulfill({status:503,body:'not allowed'})});
   // An isolated API fixture; the real Worker/D1 transactions are tested separately.
   await page.route('**/api/admin/inspection/access',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({reset:permissionSet.includes('admin.world.write'),economy:false,monitoring:true,audit:true})}));
   await page.route('**/api/admin/session',route=>{sessionReads++;return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({actor:{id:'admin'},csrfToken:'fixture-csrf'})})});
   let currentOptions=null,draftCommitted=false,restoredGrants=0;
   await page.exposeFunction('recordReplayRestore',e=>{restoredGrants++;console.log('RF03_ADMIN_HISTORY_OBSERVATION '+JSON.stringify(e));});
   await page.addInitScript(()=>addEventListener('pageshow',event=>{
    if(event.isTrusted&&((event.persisted&&['/admin/players','/admin/players/preview'].includes(location.pathname))||(!event.persisted&&performance.getEntriesByType('navigation')[0]?.type==='back_forward'&&['/admin/players','/admin/players/preview','/admin/players/preview/player'].includes(location.pathname))))void window.recordReplayRestore({path:location.pathname,persisted:event.persisted,navigationType:performance.getEntriesByType('navigation')[0]?.type});
   }));
   await page.route('**/api/admin/players/preview',route=>{
    previewCalls++;
    assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');
    assert.equal(route.request().headers()['x-fc-player-replay-version'],'1');
    const {options}=route.request().postDataJSON();
    currentOptions=options;draftCommitted=false;
    assert.equal(options.count,2);
    assert.equal(options.seed,'admin-trial','Explicit generator seed stays unchanged after saving');
    assert.equal(options.primaryNationality,'ITA');assert.equal(options.primaryPosition,'ST');
    assert.deepEqual(options.attributes.shooting,[65,80]);assert.equal(options.age,18);
    const candidates=[0,1].map(i=>({preview_id:'trial-000'+(i+1),
     display_name:'Luca '+(i?'Bianchi':'Rossi'),nationality:'ITA',age:18,initial_age:18,
     primary_position:'ST',secondary_positions:i?['RW']:[],preferred_foot:'right',height_cm:180,
     attributes:{speed:60,strength:60,stamina:60,agility:60,passing:60,technique:60,dribbling:60,
      shooting:70,crossing:60,tackling:60,marking:60,heading:60,vision:60,positioning:60,
      decisions:60,composure:60,gk_reflexes:60,gk_handling:60,gk_positioning:60,gk_aerial:60}}));
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({draftId:'11111111-1111-4111-8111-111111111111',
     summary:{count:2,seed:options.seed,countries:{ITA:2}},candidates})});
   });
   await page.route('**/api/admin/players/draft',route=>{
    assert.equal(route.request().method(),'POST','Admin draft read must be CSRF-protected');
    assert.equal(route.request().headers()['x-fc-player-replay-version'],'1');
    assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');
    assert.deepEqual(route.request().postDataJSON(),{draftId:'11111111-1111-4111-8111-111111111111'});
    assert.ok(currentOptions,'Preview must have been generated before it can be read');
    const candidates=[0,1].map(i=>({preview_id:'trial-000'+(i+1),
     display_name:'Luca '+(i?'Bianchi':'Rossi'),nationality:'ITA',age:18,initial_age:18,
     primary_position:'ST',secondary_positions:i?['RW']:[],preferred_foot:'right',height_cm:180,
     attributes:{speed:60,strength:60,stamina:60,agility:60,passing:60,technique:60,dribbling:60,
      shooting:70,crossing:60,tackling:60,marking:60,heading:60,vision:60,positioning:60,
      decisions:60,composure:60,gk_reflexes:60,gk_handling:60,gk_positioning:60,gk_aerial:60}}));
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
     ccDenomination:'cc-denomination-v2',draftId:'11111111-1111-4111-8111-111111111111',status:draftCommitted?'committed':'preview',summary:{count:2,seed:currentOptions.seed,countries:{ITA:2}},
     options:currentOptions,candidates})});
   });
   await page.route('**/api/admin/players/commit',route=>{
    commitCalls++;draftCommitted=true;assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');
    assert.equal(route.request().headers()['x-fc-player-replay-version'],undefined);
    assert.deepEqual(route.request().postDataJSON(),{draftId:'11111111-1111-4111-8111-111111111111',confirmation:'GENERATE PLAYERS'});
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({batchId:'11111111-1111-4111-8111-111111111111',count:2,alreadyCommitted:false})});
   });
   await page.goto('http://app.localhost:2000/admin');
   await page.locator('#app-admin[data-admin-access="'+(permissionSet.includes('admin.world.read')?'granted':'denied')+'"]').waitFor({state:'attached'});
   if(permissionSet.includes('admin.world.read')){
    const widths=await page.evaluate(()=>{const main=document.querySelector('#main-content'),view=document.querySelector('#app-admin'),css=getComputedStyle(main);
     return {available:main.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight),actual:view.getBoundingClientRect().width}});
    assert.ok(Math.abs(widths.available-widths.actual)<=2,JSON.stringify(widths));
   }
   const writer=permissionSet.includes('admin.world.write');
   if(permissionSet.length===0)assert.equal(await page.locator('#main-content').innerText(),'');
   else{
    assert.deepEqual(await page.locator('.admin-directory-card').evaluateAll(nodes=>nodes.map(node=>node.dataset.adminPanel)), ["calendar","players","contracts","licenses","support","rewards","economy","reset","matches","monitoring","audit"]);
    assert.equal(await page.locator('[data-admin-card="calendar"].app-link').isVisible(),true);
    assert.equal(await page.locator('[data-admin-card="players"].app-link').isVisible(),writer);
    assert.equal(await page.locator('[data-admin-card="contracts"].app-link').isVisible(),true);
     assert.equal(await page.locator('[data-admin-card="licenses"].app-link').isVisible(),writer);
    assert.equal(await page.locator('[data-admin-card="rewards"].app-link').isVisible(),true);
    await page.locator('[data-admin-card="reset"]').waitFor({state:writer?'visible':'hidden'});
    assert.equal(await page.locator('[data-admin-card="economy"]').isVisible(),false);
    assert.equal(await page.locator('[data-admin-card="monitoring"]').isVisible(),true);
    assert.equal(await page.locator('[data-admin-card="matches"].app-link').isVisible(),true);
    assert.equal(await page.locator('[data-admin-panel="players"]').isVisible(),writer);
    assert.equal(await page.locator('#app-nav-dashboard.is-active,#app-nav-divisions.is-active').count(),0);
   }
   await page.goto('http://app.localhost:2000/admin/players');
   await page.locator('#app-admin[data-admin-access="'+(writer?'granted':'denied')+'"]').waitFor({state:'attached'});
   if(writer){
    assert.equal(await page.locator('#app-nav-dashboard.is-active,#app-nav-divisions.is-active').count(),0);
    const formWidth=await page.evaluate(()=>{const form=document.querySelector('[data-admin-players-form]'),panel=document.querySelector('[data-admin-players] .app-settings-panel-content');
     const styles=getComputedStyle(panel);return {available:panel.clientWidth-parseFloat(styles.paddingLeft)-parseFloat(styles.paddingRight),actual:form.getBoundingClientRect().width}});
    assert.ok(Math.abs(formWidth.available-formWidth.actual)<=2,JSON.stringify(formWidth));
    const panelWidth=await page.evaluate(()=>{const view=document.getElementById('app-admin'),panel=document.querySelector('[data-admin-players]');
     return {view:view.getBoundingClientRect().width,panel:panel.getBoundingClientRect().width}});
    assert.ok(Math.abs(panelWidth.view-panelWidth.panel)<=2,'Players panel must span full width: '+JSON.stringify(panelWidth));
    // Compare the rendered Admin title against the site's direct-child page title.
    const titleTypography=await page.evaluate(()=>{
     const current=document.getElementById('admin-title');
     const reference=document.createElement('section');reference.className='app-view';
     const title=document.createElement('h1');title.className='app-page-title';title.textContent='Reference';
     reference.append(title);document.body.append(reference);
     const sample=node=>{const css=getComputedStyle(node);return {fontSize:css.fontSize,fontWeight:css.fontWeight,letterSpacing:css.letterSpacing,lineHeight:css.lineHeight,color:css.color,textAlign:css.textAlign}};
     const result={actual:sample(current),expected:sample(title)};reference.remove();return result;
    });
    assert.deepEqual(titleTypography.actual,titleTypography.expected,'Players h1 must exactly match the standard page title');
    const back=page.locator('[data-admin-back]');
    assert.equal(await back.getAttribute('href'),'/admin');
    assert.ok((await back.getAttribute('class')).includes('app-link'));
    assert.equal(await page.locator('[data-admin-players-label="intro"],[data-players-seed-help]').count(),0,'Removed intro and seed note stay absent');
    const label=page.locator('[data-players-option="age"]').locator('xpath=..');
    const readLabel=()=>label.evaluate(node=>{
     const span=node.querySelector('[data-admin-players-label]'),css=getComputedStyle(node),caption=getComputedStyle(span);
     return {bg:css.backgroundColor,outline:css.outlineStyle,shadow:css.boxShadow,tap:css.webkitTapHighlightColor,
      textColor:caption.color,textBackground:caption.backgroundColor,textOutline:caption.outlineStyle,textShadow:caption.boxShadow};
    });
    const beforeFocus=await readLabel();
    const age=page.locator('[data-players-option="age"]');
    await page.mouse.move(0,0); // Establish an unhovered field baseline.
    await page.waitForTimeout(220);
    const inputBeforeHover=await age.evaluate(node=>({bg:getComputedStyle(node).backgroundColor,border:getComputedStyle(node).borderColor}));
    // Captions deliberately ignore pointer events; hover() would wait for a hit target forever.
    const captionBox=await page.locator('[data-admin-players-label="age"]').boundingBox();
    assert.ok(captionBox,'The age caption must be laid out');
    await page.mouse.move(captionBox.x+captionBox.width/2,captionBox.y+captionBox.height/2);
    await page.waitForTimeout(220);
    assert.deepEqual(await readLabel(),beforeFocus,'Hover on field caption must not highlight the label');
    const inputAfterCaption=await age.evaluate(node=>({bg:getComputedStyle(node).backgroundColor,border:getComputedStyle(node).borderColor}));
    assert.deepEqual(inputAfterCaption,inputBeforeHover,'Hover on the caption must not highlight the input box either');
    // Native HTML <label> can forward :hover to its associated input.
    // The visible highlight belongs to the field box, never the caption.
    await age.hover();
    await page.waitForTimeout(220);
    assert.deepEqual(await readLabel(),beforeFocus,'Hover on input box must leave label unchanged');
    const inputAfterHover=await age.evaluate(node=>({bg:getComputedStyle(node).backgroundColor,border:getComputedStyle(node).borderColor}));
    assert.notDeepEqual(inputAfterHover,inputBeforeHover,'Only the editable field box should highlight on hover');

    await page.locator('[data-players-option="age"]').focus();
    const afterFocus=await readLabel();
    assert.deepEqual(afterFocus,beforeFocus,'Label and label text must remain unchanged on input focus');
    const focused=await page.locator('[data-players-option="age"]').evaluate(node=>({border:getComputedStyle(node).borderColor,shadow:getComputedStyle(node).boxShadow}));
    assert.notEqual(focused.shadow,'none','Focus highlight must remain visible on the input box');
    assert.equal(await page.locator('[data-players-option="count"]').inputValue(),'');
    assert.equal(await page.locator('[data-players-option="seed"]').inputValue(),'');
    assert.equal(await page.locator('[data-players-option="primarySuitabilityMin"]').inputValue(),'');
    assert.equal(await page.locator('[data-players-option="primarySuitabilityMax"]').inputValue(),'');
    assert.equal(await page.locator('[data-admin-players-copy],[data-admin-players-command]').count(),0,'No legacy CLI-only form controls');
    assert.equal(await page.locator('[data-admin-players-result],[data-admin-players-commit]').count(),0,'The generator must not embed preview or approval');
    assert.equal(await page.locator('[data-players-dropdown="primaryNationality"] .language-trigger').getAttribute('aria-expanded'),'false');
    await page.locator('[data-players-dropdown="primaryNationality"] .language-trigger').click();
    assert.equal(await page.locator('[data-players-dropdown="primaryNationality"] .language-trigger').getAttribute('aria-expanded'),'true');
    await page.locator('[data-players-dropdown="primaryNationality"] .admin-players-dropdown-search').fill('Italy');
    await page.locator('[data-players-dropdown="primaryNationality"] .language-option[data-menu-value="ITA"]').click();
    assert.equal(await page.locator('[data-players-option="primaryNationality"]').inputValue(),'ITA');
    await page.locator('[data-players-dropdown="primaryPosition"] .language-trigger').click();
    await page.locator('[data-players-dropdown="primaryPosition"] .language-option[data-menu-value="ST"]').click();
    await page.locator('[data-players-option="count"]').fill('2');
    await page.locator('[data-players-option="seed"]').fill('admin-trial');
    await page.locator('[data-players-option="age"]').fill('18');
    await page.locator('[data-players-option="attribute.shooting"]').fill('65:80');
    assert.equal(await page.locator('[data-admin-players-preview]').isEnabled(),true);
    await page.locator('[data-admin-players-preview]').click();
    await page.waitForURL(url=>new URL(url).pathname==='/admin/players/preview');
    await page.locator('[data-admin-players-preview-page]').waitFor({state:'visible'});
    await page.locator('[data-admin-preview-rows] tr:not(.app-players-loading-row)').first().waitFor({state:'visible'});
    assert.equal(await page.locator('[data-admin-preview-rows] tr').count(),2);
    assert.match(await page.locator('[data-admin-preview-count]').innerText(),/2/);
    assert.equal(await page.locator('.app-players-preview-page .app-panel,.app-players-preview-page .admin-players-approval').count(),0);
    assert.equal(await page.locator('.app-players-preview-actions > :is(button,a)').count(),3);
    assert.equal(await page.locator('.app-players-preview-actions [data-admin-players-feedback]').count(),1);
    assert.equal(await page.locator('.app-players-preview-actions [data-admin-players-commit-status]').count(),1);
    assert.equal(await page.locator('[data-admin-players-commit]').isEnabled(),true,'Generate opens confirmation rather than saving immediately');
    assert.equal(await page.locator('[data-admin-players-form]').count(),0,'The dedicated preview contains no generator form');
    assert.equal(await page.locator('[data-admin-preview-rows] a').count(),2,'Each preview candidate has a protected temporary detail link');
    assert.match(await page.locator('[data-admin-preview-rows] a').first().getAttribute('href'),/^\/admin\/players\/preview\/player\?draftId=.*&index=1(?:&|$)/);

    // A draft candidate opens a real protected detail, never a public ID.
    await page.locator('[data-admin-preview-view="attributes"]').click();
    await page.locator('[data-admin-preview-group="mental"]').click();
    await page.locator('[data-admin-preview-rows] a').first().click();
    await page.waitForURL(url=>new URL(url).pathname==='/admin/players/preview/player');
    await page.locator('[data-player-detail-mode="preview"]').waitFor({state:'visible'});
    assert.equal(await page.locator('[data-detail-name]').innerText(),'Luca Rossi');
    assert.equal(await page.locator('[data-detail-back]').getAttribute('href').then(href=>new URL(href,'http://app.localhost:2000').pathname),'/admin/players/preview');
    assert.equal(await page.locator('[data-player-detail-mode="preview"] .app-panel').count(),3,'Two Overview panels plus dedicated Info view');
    assert.equal(await page.locator('[data-detail-panel="overview"] .app-panel').count(),2,'Overview has Positions and Attributes side by side');
    assert.equal(await page.locator('[data-detail-positions] > h2').innerText(),'Positions');
    assert.equal(await page.locator('[data-detail-positions] .app-player-detail-pitch').count(),1);
    assert.equal(await page.locator('[data-detail-positions] dl').count(),0,'No textual position list in the pitch panel');
    assert.equal(await page.locator('[data-detail-status]').isVisible(),false,'No loading caption when the profile resolves');
    const detailMetrics=await page.evaluate(()=>{
     const panel=document.querySelector('[data-detail-positions]').getBoundingClientRect();
     const attrs=document.querySelector('.app-player-detail-attributes').getBoundingClientRect();
     const pitch=document.querySelector('.app-player-detail-pitch-holder').getBoundingClientRect();
     const label=document.querySelector('.app-player-detail-attributes h2');
     const rows=[...document.querySelectorAll('[data-detail-attribute-group="technical"] .app-player-detail-attribute-line')];
     return {panelWidth:panel.width,pitchWidth:pitch.width,pitchCenter:(pitch.left+pitch.right)/2,
      panelCenter:(panel.left+panel.right)/2,topDifference:Math.abs(panel.top-attrs.top),
      panelBottom:panel.bottom,attributesTop:attrs.top,
      headingFontSize:getComputedStyle(label).fontSize,
      firstDivider:getComputedStyle(rows[0]).borderBottomWidth,lastDivider:getComputedStyle(rows.at(-1)).borderBottomWidth};
    });
    assert.ok(detailMetrics.pitchWidth>0&&detailMetrics.pitchWidth<=330,'Pitch fits reserved responsive width');
    assert.ok(detailMetrics.pitchWidth<=detailMetrics.panelWidth,'Pitch cannot overflow its panel');
    assert.ok(Math.abs(detailMetrics.pitchCenter-detailMetrics.panelCenter)<3,'Pitch centered horizontally');
    // This fixture uses a 390px viewport: mobile Overview panels stack vertically.
    assert.ok(detailMetrics.attributesTop>=detailMetrics.panelBottom-2,
      'Mobile Positions and Attributes stack without overlap');
    await page.setViewportSize({width:1280,height:900});
    const desktopTopDifference=await page.evaluate(()=>{
     const positions=document.querySelector('[data-detail-positions]').getBoundingClientRect();
     const attributes=document.querySelector('.app-player-detail-attributes').getBoundingClientRect();
     return Math.abs(positions.top-attributes.top);
    });
    assert.ok(desktopTopDifference<2,'Desktop Positions and Attributes share their top row');
    await page.setViewportSize({width:390,height:844});
    assert.equal(detailMetrics.headingFontSize,'22px');
    assert.equal(detailMetrics.firstDivider,'1px');
    assert.equal(detailMetrics.lastDivider,'0px');
    assert.deepEqual(await page.locator('[data-detail-value]').evaluateAll(nodes=>nodes.map(node=>node.dataset.detailValue)), ["nationality","birthplace","age","height_cm","preferred_foot","formationClubId"]);
    assert.equal(await page.locator('[data-detail-attr-value]').count(),20,'Attributes contains 20 numeric skills');
    assert.equal(await page.locator('[data-detail-attribute-group]').count(),4,'Four skill columns');
    assert.equal(await page.locator('[data-detail-pitch-markers] .app-player-detail-pitch-marker').count(),1,'Primary position is marked');
    assert.equal(await page.locator('[data-detail-view="overview"]').getAttribute('aria-selected'),'true');
    for(const name of ['stats','history','progression'])assert.equal(await page.locator('[data-detail-view="'+name+'"]').isDisabled(),true);
    assert.match(await page.locator('[data-detail-attr-value="shooting"]').innerText(),/^(?:[0-9]{1,2}|—)$/);
    await page.locator('[data-detail-view="info"]').click();
    assert.equal(await page.locator('[data-detail-panel="info"]').isVisible(),true);
    assert.equal(await page.locator('[data-detail-panel="overview"]').isVisible(),false);
    assert.equal(new URL(page.url()).searchParams.get('view'),'info');
    assert.equal((await page.locator('[data-detail-value="nationality"]').innerText()).trim(),'Italy','Nationality presents its full localized name, not the code');
    await page.goBack();
    assert.equal(await page.locator('[data-detail-panel="overview"]').isVisible(),true,'Browser Back restores Overview');
    assert.equal(await page.locator('[data-detail-view="overview"]').getAttribute('aria-selected'),'true');
    await page.locator('[data-detail-back]').click();
    await page.waitForURL(url=>new URL(url).pathname==='/admin/players/preview');
    await page.locator('[data-admin-preview-rows] tr:not(.app-players-loading-row)').first().waitFor({state:'visible'});
    assert.equal(await page.locator('[data-admin-preview-view="attributes"]').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('[data-admin-preview-group="mental"]').getAttribute('aria-selected'),'true');
    await page.locator('[data-admin-preview-view="overview"]').click();

    // Pairwise responsive/i18n checks in the existing Chromium + WebKit Admin
    // browser suite. Preview data is already loaded: no additional API reads.
    const previewCases=[
     {lang:'en',width:320,theme:'dark',generate:'Generate',overview:'Overview',attributes:'Attributes'},
     {lang:'it',width:390,theme:'light',generate:'Genera',overview:'Panoramica',attributes:'Attributi'},
     {lang:'de',width:430,theme:'dark',generate:'Generieren',overview:'Übersicht',attributes:'Attribute'},
     {lang:'es',width:768,theme:'light',generate:'Generar',overview:'Resumen',attributes:'Atributos'},
     {lang:'fr',width:1440,theme:'dark',generate:'Générer',overview:'Vue d’ensemble',attributes:'Attributs'}
    ];
    for(const variant of previewCases){
     await page.setViewportSize({width:variant.width,height:844});
     await page.evaluate(({lang,theme})=>{
      document.documentElement.lang=lang;document.documentElement.dataset.theme=theme;
     },variant);
     await page.waitForFunction(expected=>document.querySelector('[data-admin-players-commit]')?.textContent===expected,variant.generate);
     assert.equal(await page.locator('[data-admin-preview-view="overview"]').innerText(),variant.overview);
     assert.equal(await page.locator('[data-admin-preview-view="attributes"]').innerText(),variant.attributes);
     const layout=await page.evaluate(()=>{
      const root=document.querySelector('[data-admin-players-preview-page]');
      const bar=root.querySelector('.app-players-preview-actions');
      const scroll=root.querySelector('.app-players-table-scroll');
      const nav=root.querySelector('[data-admin-preview-pagination]');
      // The fixture has two players: expose the shared pager only to measure
      // actual CSS geometry, then restore its original hidden state.
      const originallyHidden=nav.hidden;nav.hidden=false;
      const left=nav.querySelector('[data-admin-preview-prev]').getBoundingClientRect();
      const right=nav.querySelector('[data-admin-preview-next]').getBoundingClientRect();
      const widths={previous:left.width,next:right.width,heightPrev:left.height,heightNext:right.height};
      nav.hidden=originallyHidden;
      return {
       viewport:innerWidth,document:document.documentElement.scrollWidth,
       actions:[...bar.querySelectorAll(':scope > button,:scope > a')].map(node=>({
        text:node.textContent.trim(),visible:node.getBoundingClientRect().width>0,
        right:node.getBoundingClientRect().right
       })),
       tableViewport:scroll.getBoundingClientRect().width,
       widths
      };
     });
     assert.ok(layout.document<=layout.viewport+1,variant.lang+' '+variant.width+' page overflow: '+JSON.stringify(layout));
     assert.equal(layout.actions.length,3,'Only Generate, Regenerate and Back may appear');
     assert.ok(layout.actions.every(x=>x.visible&&x.right<=layout.viewport+1),'Visible actions must fit the viewport: '+JSON.stringify(layout));
     assert.ok(layout.tableViewport>0&&layout.tableViewport<=layout.viewport+1,'Only the table may scroll horizontally');
     assert.ok(Math.abs(layout.widths.previous-layout.widths.next)<.5,'Previous/Next widths must match');
     assert.ok(Math.abs(layout.widths.heightPrev-layout.widths.heightNext)<.5,'Previous/Next heights must match');
     assert.equal(layout.widths.previous,variant.width<=420?88:112,'Shared pager width at this breakpoint');
    }
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>{document.documentElement.lang='en';document.documentElement.dataset.theme='dark'});
    await page.waitForFunction(()=>document.querySelector('[data-admin-players-commit]')?.textContent==='Generate');
    await page.locator('[data-admin-preview-rows] .app-players-nationality-flag').first().hover();
    await page.locator('#app-players-nationality-tooltip').waitFor({state:'visible'});
    assert.match(await page.locator('#app-players-nationality-tooltip').innerText(),/Italy/);
    assert.equal(await page.locator('#app-players-nationality-tooltip').getAttribute('data-placement'),'above');
    assert.equal(await page.locator('#app-players-nationality-tooltip').evaluate(node=>getComputedStyle(node).animationName),'app-world-tooltip-in');
    await page.mouse.move(0,0);
    await page.locator('[data-admin-preview-rows] .app-players-nationality-flag').first().focus();
    await page.locator('#app-players-nationality-tooltip').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await page.locator('#app-players-nationality-tooltip').waitFor({state:'hidden'});
    await page.locator('[data-admin-preview-view="attributes"]').click();
    await page.locator('[data-admin-preview-group="technical"]').click();
    assert.equal(await page.locator('[data-admin-preview-group="technical"]').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('[data-admin-preview-rows] tr').count(),2);
    assert.equal(await page.locator('[data-admin-preview-rows] tr:first-child td').count(),11,'Technical has 8 attributes plus flag/name/positions');
    await page.locator('[data-admin-preview-view="overview"]').click();
    await page.locator('[data-admin-preview-back]').click();
    await page.waitForURL(url=>new URL(url).pathname==='/admin/players');
    await page.locator('[data-players-option="age"]').waitFor({state:'visible'});
    if(await page.locator('[data-admin-replay-choose]').isVisible()&&await page.locator('[data-admin-players-preview]').isDisabled()){
     await page.locator('[data-admin-replay-choose]').click();
     const choice=page.locator('[data-player-replay-choice]');await choice.waitFor();
     assert.equal(await choice.locator('input').inputValue(),'admin-trial');
     await choice.locator('[data-player-replay-mode="manual"]').click();
     await choice.waitFor({state:'detached'});
    }
    assert.equal(await page.locator('[data-players-option="count"]').inputValue(),'2','Back restores all generator options');
    assert.equal(await page.locator('[data-players-option="seed"]').inputValue(),'admin-trial');
    assert.equal(await page.locator('[data-players-option="primaryNationality"]').inputValue(),'ITA');
    assert.equal(await page.locator('[data-players-option="primaryPosition"]').inputValue(),'ST');
    assert.equal(await page.locator('[data-players-option="attribute.shooting"]').inputValue(),'65:80');
    await page.locator('[data-players-option="age"]').fill('20');
    assert.equal(await page.locator('[data-admin-players-preview]').isEnabled(),false,'Invalid generation options cannot be previewed');
    await page.locator('[data-players-option="age"]').fill('18');
    await page.locator('[data-admin-players-preview]').click();
    await page.waitForURL(url=>new URL(url).pathname==='/admin/players/preview');
    await page.locator('[data-admin-preview-rows] tr:not(.app-players-loading-row)').first().waitFor({state:'visible'});
    await page.locator('[data-admin-players-commit]').click();
    await page.locator('[data-admin-preview-confirm-dialog]').waitFor({state:'visible'});
    assert.equal(commitCalls,0,'Opening confirmation never saves players');
    await page.keyboard.press('Escape');
    await page.locator('[data-admin-preview-confirm-dialog]').waitFor({state:'hidden'});
    assert.equal(commitCalls,0,'Closing the confirmation cannot save a player');
    await page.locator('[data-admin-players-commit]').click();
    await page.locator('[data-admin-preview-confirm-dialog]').waitFor({state:'visible'});
    assert.equal(await page.locator('[data-admin-preview-confirm-action]').isEnabled(),false);
    await page.locator('[data-admin-players-confirmation]').fill('GENERATE PLAYERS');
    assert.equal(await page.locator('[data-admin-preview-confirm-action]').isEnabled(),true);
    await page.locator('[data-admin-preview-confirm-action]').click();
    await page.locator('[data-admin-players-commit-status]').waitFor({state:'visible'});
    assert.match(await page.locator('[data-admin-players-commit-status]').innerText(),/2/);
    assert.equal(await page.locator('[data-admin-players-commit]').isEnabled(),false,'Approved preview cannot be committed twice');
    assert.equal(await page.locator('[data-admin-preview-confirm-dialog]').isVisible(),false,'Committed draft must close the confirmation');
    await page.locator('[data-admin-preview-back]').click();
    await page.waitForURL(url=>new URL(url).pathname==='/admin/players');
    await page.locator('[data-players-option="count"]').waitFor({state:'visible'});
    assert.equal(await page.locator('[data-players-option="count"]').inputValue(),'2','Saving does not erase the prior generator settings');
    assert.equal(await page.locator('[data-players-option="primaryNationality"]').inputValue(),'ITA');
    assert.equal(await page.locator('[data-players-option="seed"]').inputValue(),'admin-trial','Manually selected seed remains unchanged after saving');
    assert.equal(await page.locator('[data-admin-players-preview]').isEnabled(),true,'Next cohort is immediately previewable');
    await page.locator('[data-admin-players-preview]').click();
    await page.waitForURL(url=>new URL(url).pathname==='/admin/players/preview');
    await page.locator('[data-admin-preview-rows] tr:not(.app-players-loading-row)').first().waitFor({state:'visible'});
    assert.equal(previewCalls,3);assert.equal(commitCalls,1);
    assert.ok(sessionReads>=7,'All preview/draft/commit requests use signed Admin session+CSRF');
   }else assert.equal(await page.locator('#main-content').innerText(),'');
   assert.equal(permissionReads,(writer?2:1)+restoredGrants,'Each actual BFCache or reconstructed History return adds exactly one live permission check');
   assert.equal(adminCalls,0,'Directory and Players cannot invoke World Admin endpoints');
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }
 timing.mark('directory-players-complete');
  // Destination-day preview updates after the simulated command's authoritative
 // response. This is an isolated HTTP fixture, never a remote world mutation.
 {
  const context=await browser.newContext();
  try{
   let world={schemaVersion:1,generation:'11111111-1111-4111-8111-111111111111',revision:20,seasonNumber:1,day:15,phase:'active'},stale=false,writes=0,pendingActions=[];
   const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/api/account/permissions',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({permissions:['admin.access','admin.world.read','admin.world.write']})}));
   await page.route('**/api/world',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.route('**/api/admin/**',async route=>{
    const path=new URL(route.request().url()).pathname;let payload;
    if(path==='/api/admin/session')payload={actor:{id:'preview-admin',email:'preview@example.invalid'},csrfToken:'a'.repeat(64)};
    else if(path==='/api/admin/world')payload={world};
    else if(path==='/api/admin/seasons/events')payload={world:stale?{...world,revision:world.revision-1}:world,mode:'sporting',events:pendingActions,calendarReady:true};
    else if(path==='/api/admin/seasons/advance'){
     assert.deepEqual(route.request().postDataJSON(),{expectedGeneration:world.generation,expectedRevision:world.revision});
     writes++;world={...world,day:world.day+1,revision:world.revision+1};payload={world};
    }else throw Error('Unexpected preview request '+path);
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(payload)});
   });
   await page.goto('http://app.localhost:2000/admin/calendar');
   const preview=page.locator('[data-admin-next-day]');await preview.waitFor({state:'visible'});
   assert.ok((await preview.innerText()).includes('day 16: I-1 · D-4'));
   assert.equal(await page.locator('[data-admin-details],[data-admin-reschedule-section]').count(),0);
   assert.equal(writes,0);
   pendingActions=[{id:'pending-today',kind:'draw-international',status:'scheduled',day:15,order:1}];
   await page.locator('[data-admin-refresh]').click();await preview.waitFor({state:'hidden'});
   assert.equal(await page.locator('[data-admin-command="advance"]').isEnabled(),false);
   assert.equal(writes,0);
   pendingActions=[];await page.locator('[data-admin-refresh]').click();await preview.waitFor({state:'visible'});
   await page.locator('[data-admin-command="advance"]').click();
   await page.waitForFunction(()=>document.querySelector('[data-admin-next-day]').textContent.includes('day 17: D-5'));
   assert.equal(writes,1);
   world={...world,day:31,revision:world.revision+1};await page.locator('[data-admin-refresh]').click();
   await page.waitForFunction(()=>document.querySelector('[data-admin-next-day]').textContent.includes('day 32: No matches'));
   stale=true;await page.locator('[data-admin-refresh]').click();await preview.waitFor({state:'hidden'});
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }
 const context=await browser.newContext();
 try{
  const page=await context.newPage();let adminCalls=0;const pending=new Set();
  page.on('request',request=>pending.add(request.url()));page.on('requestfinished',request=>pending.delete(request.url()));page.on('requestfailed',request=>pending.delete(request.url()));
  await page.route('**/api/admin/**',route=>{adminCalls++;return route.fulfill({status:503,contentType:'application/json',body:'{"error":{"code":"admin_unavailable"}}'});});
  await page.route('**/api/world',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":{"code":"world_unavailable"}}'}));
  const unavailableWorld=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/world'&&response.status()===503);
  await page.goto('http://localhost:2000/dashboard',{waitUntil:'domcontentloaded'});
  await unavailableWorld;
  await page.waitForFunction(()=>document.readyState==='complete'&&window.fcWorldState?.get().current===null);
  assert.equal(adminCalls,0,'Anonymous public browsing must not invoke Admin APIs');
  assert.equal(await page.evaluate(()=>window.fcWorldState?.get().current),null,'Unavailable world data must not fabricate current progress');
  checks++;
 }finally{await context.close();}
 // Anonymous Profile entry must not cause two or more redundant 401s:
 // one negative permission lookup on the public page is enough until refresh.
 {
  const context=await browser.newContext({viewport:{width:390,height:844}});
  try{
   const page=await context.newPage();
   let permissionReads=0,sessionReads=0;
   const unauthorized={status:401,contentType:'application/json',body:'{"error":{"code":"unauthorized"}}'};
   await page.route('**/api/account/permissions',route=>{permissionReads++;return route.fulfill(unauthorized)});
   await page.route('**/api/account/session',route=>{sessionReads++;return route.fulfill(unauthorized)});
   await page.route('**/api/world',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.goto('http://app.localhost:2000/dashboard',{waitUntil:'networkidle'});
   assert.equal(permissionReads,1,'First public page checks Admin link visibility once');
   await page.locator('#app-nav-profile').click();
   await page.waitForURL('**/account/login');
   await page.waitForLoadState('networkidle');
   assert.equal(permissionReads,1,'Profile/Login do not recheck Admin sidebar permissions');
   assert.equal(sessionReads,0,'The known 401 is reused for navigation to Login');
   await page.reload({waitUntil:'networkidle'});
   assert.equal(sessionReads,1,'An explicit Login refresh checks session again');
   await page.goto('http://app.localhost:2000/account',{waitUntil:'domcontentloaded'});
   await page.waitForURL('**/account/login');
   await page.waitForLoadState('networkidle');
   assert.equal(sessionReads,2,'Direct Profile verifies session once, not again on redirect');
   assert.equal(permissionReads,1,'Account pages do not send anonymous Admin checks');
   checks++;
  }finally{await context.close();}
 }
 timing.mark('anonymous-profile-complete');
 // #777: protected read-only Contracts, stable first paint, authorized pagination.
 {
  const context=await browser.newContext({viewport:{width:390,height:844}});
  let releaseInitial=()=>{},releasePage=()=>{};
  try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const generation='11111111-1111-4111-8111-111111111111';
   let initial=true,hold=false,permissionReads=0,writes=0;
   const initialGate=new Promise(resolve=>releaseInitial=resolve),pageGate=new Promise(resolve=>releasePage=resolve);
   await page.route('**/api/world',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.route('**/api/account/permissions',r=>{permissionReads++;return r.fulfill({status:200,contentType:'application/json',
    body:JSON.stringify({permissions:['admin.access','admin.world.read']})})});
   await page.route('**/api/admin/contracts*',async r=>{
    if(r.request().method()!=='GET'){writes++;return r.fulfill({status:405,contentType:'application/json',body:'{}'})}
    const query=new URL(r.request().url()).searchParams;assert.equal(query.get('denomination'),null);
     const n=Number(query.get('page'));
    if(initial){initial=false;await initialGate}
    if(n===2&&hold){hold=false;await pageGate}
    const ids=n===1?[1,2,3,4]:[51];
    const players=ids.map(id=>({id,name:'Test Player '+id,nationality:'ITA',clubKey:id===1?'IT-1':null,
     contract:id===1?{id:7,annualSalaryCc:125000,durationSeasons:2,startTick:0,endTick:112,signedAt:'2026-11-24T12:00:00.000Z'}:null}));
    await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ccDenomination:'cc-denomination-v2',count:51,page:n,pageSize:50,totalPages:2,
     worldGeneration:generation,worldRevision:0,players,clubs:[{clubKey:'IT-1',name:'Test Italian Club'}]})}).catch(()=>{});
   });
   await page.goto('http://app.localhost:2000/admin/contracts',{waitUntil:'domcontentloaded'});
   await page.locator('[data-contracts-rows][aria-busy="true"]').waitFor({state:'attached'});
   await page.locator('#app-admin[data-admin-access="granted"]').waitFor();
   assert.equal(await page.locator('[data-contract-draft]').isVisible(),false);
   const geometry=()=>page.evaluate(()=>{const head=document.querySelector('.admin-contracts-table thead');
    return {y:head.getBoundingClientRect().y,widths:[...head.querySelectorAll('th')].map(th=>th.getBoundingClientRect().width)}});
   const before=await geometry();
   assert.equal(await page.locator('[data-contracts-rows] tr').count(),0);
   assert.equal(await page.locator('[data-contracts-message]').textContent(),'');
   assert.equal(await page.locator('[data-contracts-save],[data-contracts-trigger],[data-contracts-check]').count(),0);
   releaseInitial();
   await page.locator('[data-contracts-player="1"]').waitFor({state:'visible'});
   const after=await geometry();
   assert.ok(Math.abs(after.y-before.y)<1);
   assert.ok(after.widths.every((w,i)=>Math.abs(w-before.widths[i])<1));
   const signed=page.locator('[data-contracts-player="1"]');
   assert.match(await signed.innerText(),/Test Italian Club/);
   const contractClub=signed.locator('a.app-world-standing-club-link');
   assert.equal(await contractClub.getAttribute('href'),'/clubs/it/1/overview');
   assert.equal(await contractClub.getAttribute('title'),null);
   await contractClub.hover();
   assert.equal(await contractClub.evaluate(node=>getComputedStyle(node).textDecorationLine),'underline');
   assert.equal(await page.locator('[data-contracts-player="2"] a').count(),0,'Free agents stay plain text');
   assert.match(await signed.innerText(),/125K \$CC/);
   assert.match(await signed.innerText(),/S2 · D56/);
   assert.match(await page.locator('[data-contracts-player="2"]').innerText(),/Free Agent/);
   const flag=signed.locator('.app-players-nationality-flag');
   assert.equal(await flag.getAttribute('data-player-country'),'ITA');
   await flag.focus();
   await page.locator('#app-players-nationality-tooltip').waitFor({state:'visible'});
   await flag.press('Escape');
   await page.locator('#app-players-nationality-tooltip').waitFor({state:'hidden'});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.locator('[data-contracts-next]').click();
   await page.locator('[data-contracts-player="51"]').waitFor();
   await page.locator('[data-contracts-prev]').click();
   await page.locator('[data-contracts-player="1"]').waitFor();
   hold=true;
   const pending=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/admin/contracts'&&new URL(r.url()).searchParams.get('page')==='2');
   const abort=page.waitForEvent('requestfailed',{predicate:r=>new URL(r.url()).pathname==='/api/admin/contracts'&&new URL(r.url()).searchParams.get('page')==='2'});
   await page.locator('[data-contracts-next]').click();await pending;
   assert.equal(await page.locator('[data-contracts-rows] tr').count(),0,'pending page clears previous page without fake rows');
   await page.locator('[data-contracts-prev]').click();await abort;releasePage();
   await page.locator('[data-contracts-player="1"]').waitFor();
   assert.equal(await page.locator('[data-contracts-player="51"]').count(),0);
   assert.equal(writes,0);assert.ok(permissionReads<=2);
   assert.deepEqual(errors,[]);checks++;
  }finally{releaseInitial();releasePage();await context.close()}
 }

 // #777 writer-only contract preparation; preview does not create a signed term.
 {
  const context=await browser.newContext({viewport:{width:390,height:844}});
  let releasePermissions=()=>{},releaseList=()=>{},releasePreview=()=>{};
  try{
   const permissionGate=new Promise(resolve=>releasePermissions=resolve),listGate=new Promise(resolve=>releaseList=resolve),previewGate=new Promise(resolve=>releasePreview=resolve);
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const generation='11111111-1111-4111-8111-111111111111';
   let previews=0,previewFailure='',listFailure=false,signable=false,signed=false,signCalls=0,signKey='';
   const quoteHash='a'.repeat(64);
   await page.route('**/api/world',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.route('**/api/account/permissions',async r=>{await permissionGate;return r.fulfill({json:{permissions:['admin.access','admin.world.read','admin.world.write']}})});
   await page.route('**/api/admin/session',r=>r.fulfill({json:{csrfToken:'test-csrf'}}));
   await page.route(/\/api\/admin\/contracts(?:\/(?:preview|sign)|\?[^#]*)?$/,async r=>{
    const request=r.request();
    if(new URL(request.url()).pathname.endsWith('/sign')){
     signCalls++;assert.equal(request.method(),'POST');assert.equal(request.headers()['x-csrf-token'],'test-csrf');
     const key=request.headers()['idempotency-key'];assert.match(key,/^[a-f0-9-]{36}$/);
     if(signKey)assert.equal(key,signKey);else signKey=key;
     assert.deepEqual(request.postDataJSON(),{playerId:2,clubKey:'IT-1',durationSeasons:2,expectedGeneration:generation,expectedRevision:0,quoteHash});
     if(signCalls===1){await r.abort();return}
     signed=true;return r.fulfill({json:{operationId:'22222222-2222-4222-8222-222222222222',world:{generation,revision:1}}});
    }
    if(new URL(request.url()).pathname.endsWith('/preview')){
     previews++;assert.equal(request.method(),'POST');
     assert.equal(request.headers()['x-csrf-token'],'test-csrf');
     assert.deepEqual(request.postDataJSON(),{playerId:2,clubKey:'IT-1',durationSeasons:2,expectedGeneration:generation,expectedRevision:0});
     await previewGate;
     if(previewFailure)return r.fulfill({status:previewFailure==='contract_club_ineligible'?422:409,json:{error:{code:previewFailure}}});
     return r.fulfill({json:{ccDenomination:'cc-denomination-v2',playerId:2,clubKey:'IT-1',durationSeasons:2,startTick:0,endTick:112,minimumCc:40000,annualSalaryCc:signable?125000:null,signable,...(signable?{quoteHash}:{})}})
    }
    assert.equal(request.method(),'GET');assert.equal(new URL(request.url()).searchParams.get('denomination'),null);
     await listGate;
    if(listFailure)return r.fulfill({status:503,json:{error:{code:'admin_unavailable'}}});
    return r.fulfill({json:{ccDenomination:'cc-denomination-v2',count:2,page:1,pageSize:50,totalPages:1,worldGeneration:generation,worldRevision:signed?1:0,
     players:[{id:1,name:'Signed Player',clubKey:'IT-1',canPrepareContract:false,contract:{id:7,annualSalaryCc:125000,durationSeasons:1,startTick:0,endTick:56,signedAt:'2026-11-24T12:00:00.000Z'}},{id:2,name:'Free Player',clubKey:signed?'IT-1':null,canPrepareContract:!signed,contract:signed?{id:8,annualSalaryCc:125000,durationSeasons:2,startTick:0,endTick:112,signedAt:'2026-11-24T12:00:00.000Z'}:null}],
     clubs:[{clubKey:'IT-1',name:'Test Italian Club'}]}});
   });
   await page.goto('http://app.localhost:2000/admin/contracts',{waitUntil:'domcontentloaded'});
   const form=page.locator('[data-contract-draft]');
   await form.waitFor({state:'visible'});
   await form.locator('.language-trigger').first().waitFor();
   const geometry=()=>page.evaluate(()=>{const base=document.querySelector('#app-admin').getBoundingClientRect();return ['[data-contract-draft]','.admin-contract-draft-fields','.admin-contract-draft-terms','[data-contract-draft-message]','.admin-contracts-table thead'].map(sel=>{const b=document.querySelector(sel).getBoundingClientRect();return [b.x-base.x,b.y-base.y,b.width,b.height]})});
   const same=(a,b)=>a.forEach((rect,i)=>rect.forEach((v,j)=>assert.ok(Math.abs(v-b[i][j])<1,'geometry drift '+i+':'+j+' '+v+' vs '+b[i][j])));
   const first=await geometry();
   assert.equal(await page.locator('[data-contracts-rows] tr').count(),0);
   assert.equal(await page.locator('[data-contracts-rows]').getAttribute('aria-busy'),'true');
   assert.equal(await form.getAttribute('data-draft-state'),'loading');
   assert.equal(await form.locator('.language-trigger').first().isDisabled(),true);
   releasePermissions();await page.locator('#app-admin[data-admin-access="granted"]').waitFor();
   same(first,await geometry());
   releaseList();await page.locator('[data-contracts-player="2"]').waitFor();
   same(first,await geometry());
   assert.equal(await form.isVisible(),true);
   assert.equal(await form.locator('[data-contract-draft-player] option').count(),2);
   const selectFromMenu=async(id,label,searchText)=>{
    const trigger=form.locator('#admin-contract-draft-dropdown-'+id).locator('..').locator('.language-trigger');
    await trigger.click();
    const menu=form.locator('#admin-contract-draft-dropdown-'+id);
    if(searchText)await menu.locator('input[type="search"]').fill(searchText);
    const option=menu.getByRole('option',{name:label,exact:true});
    await option.waitFor({state:'visible'});
    await option.click();
    await menu.waitFor({state:'hidden'});
    assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    assert.equal(await trigger.locator('.admin-licenses-dropdown-value').textContent(),label);
   };
   assert.equal(await form.locator('.admin-licenses-dropdown .language-trigger').count(),3);
   await selectFromMenu(0,'Free Player','free');
   await selectFromMenu(1,'Test Italian Club','italian');
   await selectFromMenu(2,'2');
   assert.equal(await form.locator('[data-contract-draft-player]').inputValue(),'2');
   assert.equal(await form.locator('[data-contract-draft-club]').inputValue(),'IT-1');
   await form.locator('[data-contract-draft-preview]').click();
   await page.locator('[data-contract-draft][data-draft-state="preview"]').waitFor();
   same(first,await geometry());releasePreview();
   await form.locator('[data-contract-draft-start]').filter({hasText:'S1 · D1'}).waitFor();
   same(first,await geometry());
   assert.match(await form.locator('[data-contract-draft-end]').innerText(),/S2 · D56/);
   assert.equal(await form.locator('[data-contract-draft-agent]').count(),0);
   assert.equal(await form.locator('[data-contract-draft-sign]').isDisabled(),true);
   assert.match(await form.locator('[data-contract-draft-message]').innerText(),/Signing unavailable/);
   assert.equal(await form.locator('[data-contract-draft-salary]').innerText(),'—');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const message=form.locator('[data-contract-draft-message]');
   assert.equal(await message.evaluate(el=>el.parentElement.classList.contains('admin-licenses-actions')),true);
   assert.equal(await form.evaluate(el=>{const a=el.querySelector('[data-contract-draft-preview]').getBoundingClientRect(),b=el.querySelector('[data-contract-draft-sign]').getBoundingClientRect(),m=el.querySelector('[data-contract-draft-message]').getBoundingClientRect();return Math.abs(a.top-b.top)<1&&b.left>=a.right&&m.top>=Math.max(a.bottom,b.bottom)}),true);
   previewFailure='contract_club_ineligible';
   await form.locator('[data-contract-draft-preview]').click();
   await message.filter({hasText:'Club is not eligible.'}).waitFor();
   same(first,await geometry());
   assert.equal(await form.locator('[data-contract-draft-start]').innerText(),'—');
   assert.equal(await message.evaluate(el=>el.scrollHeight<=el.clientHeight+1),true);
   previewFailure='';await form.locator('[data-contract-draft-preview]').click();
   await message.filter({hasText:'Signing unavailable'}).waitFor();same(first,await geometry());
   await page.setViewportSize({width:1280,height:900});
   const desktop=await geometry();
   const actionGeometry=()=>page.evaluate(()=>{const form=document.querySelector('[data-contract-draft]');const rect=s=>form.querySelector(s).getBoundingClientRect();const preview=rect('[data-contract-draft-preview]'),sign=rect('[data-contract-draft-sign]'),msg=rect('[data-contract-draft-message]');return {sameRow:Math.abs((preview.top+preview.bottom)/2-(msg.top+msg.bottom)/2)<1&&Math.abs((sign.top+sign.bottom)/2-(msg.top+msg.bottom)/2)<1,beside:msg.left>=sign.right,buttonsSideBySide:sign.left>=preview.right}});
   assert.deepEqual(await actionGeometry(),{sameRow:true,beside:true,buttonsSideBySide:true});
   await form.locator('[data-contract-draft-duration]').evaluate(el=>{el.value='1';el.dispatchEvent(new Event('change',{bubbles:true}))});
   same(desktop,await geometry());
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(previews,3);
   await form.locator('[data-contract-draft-duration]').evaluate(el=>{el.value='2';el.dispatchEvent(new Event('change',{bubbles:true}))});
   signable=true;await form.locator('[data-contract-draft-preview]').click();
   await message.filter({hasText:'Quote ready.'}).waitFor();
   assert.equal(await form.locator('[data-contract-draft-salary]').innerText(),'125,000 $CC');
   const signButton=form.locator('[data-contract-draft-sign]');
   assert.equal(await signButton.isEnabled(),true);
   same(desktop,await geometry());
   await signButton.click();await message.filter({hasText:'Signing failed. Retry.'}).waitFor();
   assert.equal(await signButton.isEnabled(),true);
   await signButton.click();await message.filter({hasText:'Contract signed.'}).waitFor();
   assert.equal(signCalls,2);assert.equal(previews,4);
   assert.match(await page.locator('[data-contracts-player="2"]').innerText(),/Test Italian Club/);
   assert.equal(await signButton.isDisabled(),true);same(desktop,await geometry());
   listFailure=true;await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('[data-contracts-state="error"]').waitFor();
   await message.filter({hasText:'Contracts unavailable. Refresh the page.'}).waitFor();
   same(desktop,await geometry());
   assert.equal(await form.locator('[data-contract-draft-preview]').isDisabled(),true);
   assert.equal(await page.locator('.admin-contracts-skeleton').count(),0);
   assert.match(await page.locator('.admin-contracts-empty-message').innerText(),/Contracts unavailable/);
   assert.equal(await message.evaluate(el=>el.scrollHeight<=el.clientHeight+1),true);
   assert.deepEqual(errors,[]);checks++;
  }finally{releasePermissions();releaseList();releasePreview();await context.close()}
 }
 timing.mark('contracts-inspection-complete');

 // Rewards: same Admin controls and table geometry, read-only fixture access.
 for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/api/world',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.route('**/api/account/permissions',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({permissions:['admin.access','admin.world.read']})}));
   await page.route('**/api/admin/world',r=>{
    assert.equal(r.request().method(),'GET');
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({world:{seasonNumber:3}})});
   });
   await page.goto('http://app.localhost:2000/admin/rewards');
   await page.locator('[data-admin-rewards-content]').waitFor({state:'visible'});
   const trigger=page.locator('[data-admin-rewards-trigger]'),menu=page.locator('#admin-reward-season-options');
   assert.equal(await page.locator('[data-admin-rewards-value]').textContent(),'3');
   assert.equal(await page.locator('.admin-rewards-distribution tbody tr').count(),18);
   assert.equal(await page.locator('.admin-rewards-distribution tfoot tr').count(),1);
   await page.locator('#admin-reward-season-label').click({force:true});
   assert.equal(await trigger.getAttribute('aria-expanded'),'false');
   await trigger.focus();await trigger.press('Enter');await menu.waitFor({state:'visible'});
   await trigger.press('Home');await trigger.press('Enter');
   assert.equal(await page.locator('[data-admin-rewards-season]').inputValue(),'1');
   assert.equal(await page.locator('[data-reward-state="rewardEvidenceHistory"]').isVisible(),true);
   assert.equal(await page.locator('.admin-rewards-pool [data-reward-amount]').textContent(),'—');
   await trigger.click();await menu.getByRole('option',{name:'3',exact:true}).click();
   assert.equal(await page.locator('[data-admin-rewards-season]').inputValue(),'3');
   assert.match(await page.locator('.admin-rewards-pool [data-reward-amount]').textContent(),/2\.4B \$CC/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.ok(await page.locator('.admin-rewards-distribution tbody tr').first().evaluate(el=>{const h=el.getBoundingClientRect().height;return h>=40&&h<=48}));
   if(width===390)assert.equal(await page.locator('.admin-rewards-distribution').evaluate(el=>el.parentElement.scrollWidth>el.parentElement.clientWidth),true);
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }
 // CLUB-LICENSES-01: control geometry, overflow, listboxes and filtered selection.
 // Synthetic API responses only; no remote Admin mutations or shared-world writes.
 for(const width of [320,390,768,1440]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   const clubs=Array.from({length:320},(_,i)=>({
    clubKey:'FC-'+(i+1),name:'Club '+(i+1),accountId:i===0?'fixture-account':null,
    accountEmail:i===0?'holder@example.invalid':null,updatedAt:null,version:0
   }));
   await page.route('**/api/world',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.route('**/api/account/permissions',r=>r.fulfill({status:200,contentType:'application/json',
    body:JSON.stringify({permissions:['admin.access','admin.world.read','admin.world.write']})}));
   await page.route('**/api/admin/club-licenses**',route=>{
    const url=new URL(route.request().url());
    assert.equal(route.request().method(),'GET','Layout QA must never assign or revoke licenses');
    return route.fulfill({status:200,contentType:'application/json',
     body:JSON.stringify(url.pathname.endsWith('/accounts')
      ?{accounts:[{id:'fixture-target',email:'qa@example.invalid'}]}
      :{clubs,history:[]})});
   });
   await page.goto('http://app.localhost:2000/admin/licenses');
   await page.waitForFunction(()=>document.querySelector('[data-licenses-count]')?.textContent==='320 clubs');
   assert.equal(await page.locator('.admin-licenses-dropdown').count(),3);
   assert.equal(await page.locator('[data-licenses-rows] tr').count(),320);
   const geometry=await page.evaluate(()=>{
    const editor=document.querySelector('.admin-licenses-editor');
    const grid=document.querySelector('.admin-licenses-fields');
    const field=document.querySelector('[data-licenses-query]');
    const select=document.querySelector('.admin-licenses-fields .language-trigger');
    const table=document.querySelector('.admin-licenses-table-wrap');
    const row=document.querySelector('[data-licenses-rows] tr');
    const columns=getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
    return {
     pageOverflows:document.documentElement.scrollWidth>innerWidth,
     editorWidth:editor.getBoundingClientRect().width,
     availableWidth:document.querySelector('[data-admin-licenses]').getBoundingClientRect().width,
     columns,fieldHeight:field.getBoundingClientRect().height,
     dropdownHeight:select.getBoundingClientRect().height,
     rowHeight:row.getBoundingClientRect().height,
     tableScrollable:table.scrollWidth>table.clientWidth
    };
   });
   assert.equal(geometry.pageOverflows,false,'No page-level horizontal overflow: '+JSON.stringify({width,geometry}));
   assert.ok(Math.abs(geometry.editorWidth-geometry.availableWidth)<=2,'The panel fills its assigned column');
   assert.equal(geometry.columns,width<=760?1:2,'Form stacks on mobile');
   assert.ok(Math.abs(geometry.fieldHeight-geometry.dropdownHeight)<=2,'Text inputs and dropdowns share height');
   assert.ok(geometry.rowHeight>=40&&geometry.rowHeight<=48,'Compact table row spacing');
   if(width<=390)assert.equal(geometry.tableScrollable,true,'Tables scroll inside their own border on mobile');
   const clubDropdown=page.locator('.admin-licenses-field').first();
   // Caption hover/click is inert: no dropdown activation or text-field focus.
   const caption=clubDropdown.locator('.admin-licenses-caption'),captionRect=await caption.boundingBox();
   assert.ok(captionRect,'Club caption geometry');
   const trigger=clubDropdown.locator('.language-trigger');
   const triggerAppearance=()=>trigger.evaluate(node=>{
    const s=getComputedStyle(node);
    return {background:s.backgroundColor,border:s.borderColor,expanded:node.getAttribute('aria-expanded')};
   });
   await page.mouse.move(0,0);await page.waitForTimeout(180);
   const idle=await triggerAppearance();
   await page.mouse.move(captionRect.x+captionRect.width/2,captionRect.y+captionRect.height/2);
   await page.waitForTimeout(180);
   assert.deepEqual(await triggerAppearance(),idle,'Caption hover must not highlight dropdown');
   await page.mouse.click(captionRect.x+captionRect.width/2,captionRect.y+captionRect.height/2);
   assert.deepEqual(await triggerAppearance(),idle,'Caption click must not open dropdown');
   const searchCaption=await page.locator('#licenses-search-caption').boundingBox();
   assert.ok(searchCaption,'Account-search caption geometry');
   await page.mouse.click(searchCaption.x+searchCaption.width/2,searchCaption.y+searchCaption.height/2);
   assert.equal(await page.locator('[data-licenses-query]').evaluate(node=>document.activeElement===node),false,
    'Caption click must not focus text field');
   await clubDropdown.locator('.language-trigger').click();
   await clubDropdown.locator('.admin-licenses-dropdown-search').fill('Club 320');
   assert.equal(await clubDropdown.locator('.language-option').count(),1,'Club search narrows the menu');
   await clubDropdown.locator('.admin-licenses-dropdown-search').press('Enter');
   assert.equal(await page.locator('[data-licenses-club]').inputValue(),'FC-320');
   await page.locator('[data-licenses-query]').fill('qa@example.invalid');
   const lookupResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/club-licenses/accounts');
   await page.locator('[data-licenses-find]').click();
   const lookup=await lookupResponse;
   assert.equal(lookup.status(),200,'Verified account lookup must use the mock');
   assert.deepEqual(await lookup.json(),{accounts:[{id:'fixture-target',email:'qa@example.invalid'}]});
   const accountDropdown=page.locator('.admin-licenses-field').nth(2);
   await page.waitForFunction(()=>document.querySelector('[data-licenses-account]').options.length===2);
   assert.equal(await accountDropdown.locator('.language-trigger').isEnabled(),true,'Successful lookup enables Account');
   await accountDropdown.locator('.language-trigger').click();
   await accountDropdown.locator('.language-option').filter({hasText:'qa@example.invalid'}).click();
   assert.equal(await page.locator('[data-licenses-assign]').isEnabled(),true);
   await page.locator('.admin-licenses-filters .language-trigger').click();
   await page.locator('.admin-licenses-filters .language-option').filter({hasText:'Licensed'}).click();
   assert.equal(await page.locator('[data-licenses-count]').textContent(),'1 clubs');
   // The Admin directory card is informational: only its link is interactive.
   await page.goto('http://app.localhost:2000/admin');
   await page.locator('.admin-directory-card').first().waitFor({state:'visible'});
   const directoryGap=await page.locator('.admin-directory').evaluate(node=>parseFloat(getComputedStyle(node).gap));
   const pageGap=await page.locator('#app-admin').evaluate(node=>parseFloat(getComputedStyle(node).rowGap));
   assert.ok(Math.abs(directoryGap-pageGap)<=0.5,'Directory cards share the page section gap');
   const card=page.locator('.admin-directory-card').first();
   const titleRect=await card.locator('h2').boundingBox();
   assert.ok(titleRect,'Card title geometry');
   const cardStyle=()=>card.evaluate(node=>{
    const s=getComputedStyle(node);return {background:s.backgroundColor,border:s.borderColor};
   });
   await page.mouse.move(0,0);await page.waitForTimeout(180);
   const unhovered=await cardStyle();
   await page.mouse.move(titleRect.x+titleRect.width/2,titleRect.y+titleRect.height/2);
   await page.waitForTimeout(180);
   assert.deepEqual(await cardStyle(),unhovered,'Card title hover must not activate panel');
   await page.mouse.click(titleRect.x+titleRect.width/2,titleRect.y+titleRect.height/2);
   assert.equal(new URL(page.url()).pathname,'/admin','Card title click must not navigate');
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }

 // NAV-ADMIN: stable first paint on navigation, refresh and revocation.
 {
  const context=await browser.newContext({viewport:{width:390,height:844}});
  let release=()=>{};
  try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   let authorized=true,hold=false,permissionReads=0,authGate=null;
   const clubs=Array.from({length:320},(_,i)=>({clubKey:'FC-'+(i+1),name:'Club '+(i+1),
    accountId:null,accountEmail:null,updatedAt:null,version:0}));
   await page.route('**/api/world',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
   await page.route('**/api/account/permissions',async r=>{
    permissionReads++;
    if(hold&&authGate)await authGate;
    return r.fulfill({status:authorized?200:401,contentType:'application/json',
     body:authorized?JSON.stringify({permissions:['admin.access','admin.world.read','admin.world.write']}):'{}'});
   });
   await page.route('**/api/admin/club-licenses**',r=>{
    assert.equal(r.request().method(),'GET','Sidebar QA must not mutate licenses');
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({clubs,history:[]})});
   });
   await page.goto('http://app.localhost:2000/dashboard');
   await page.locator('#shell-menu').click();
   await page.locator('#app-nav-admin').waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('fc:admin:nav-visible:v1')),'1');
   for(const path of ['/clubs','/players','/matches','/account/login']){
    await page.goto('http://app.localhost:2000'+path,{waitUntil:'domcontentloaded'});
    await page.locator('#shell-menu').click();
    assert.equal(await page.locator('#app-nav-admin').isVisible(),true,path+' Admin visible before deferred checks');
   }
   await page.goto('http://app.localhost:2000/admin/licenses');
   await page.waitForFunction(()=>document.querySelector('[data-licenses-count]')?.textContent==='320 clubs');
   assert.equal(await page.locator('#app-nav-admin[aria-current="page"]').count(),1);
   await page.goto('http://app.localhost:2000/dashboard');
   await page.locator('#shell-menu').click();
   await page.locator('#app-nav-admin').waitFor({state:'visible'});
   authorized=false;hold=true;authGate=new Promise(resolve=>{release=resolve});
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#shell-menu').click();
   assert.equal(await page.locator('#app-nav-admin').isVisible(),true,'Pending fresh check must not flash away Admin');
   hold=false;release();
   await page.waitForFunction(()=>!document.getElementById('app-nav-admin'));
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('fc:admin:nav-visible:v1')),null);
   await page.goto('http://app.localhost:2000/settings');
   assert.equal(await page.locator('#app-nav-admin').count(),0,'Revoked menu stays absent');
   assert.ok(permissionReads>=2);
   assert.deepEqual(errors,[]);checks++;
  }finally{release();await context.close()}
 }


 // #788/#792: synthetic permission and geometry checks in both browser engines.
 for(const width of [320,1440]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   let base=true,finance=false,write=false,funded=false,previewCalls=0,financeReads=0,holdAccess=false,accessGate=null,releaseAccess=()=>{},accessEntered=false,previewFails=false;
   let world={schemaVersion:1,generation:'11111111-1111-4111-8111-111111111111',revision:0,seasonNumber:0,day:0,phase:'unstarted'};const paydayRequests=[],listRequests=[];let ledgerFailure=false,ledgerStale=false;
   const cursor='1770000000:11111111-1111-4111-8111-111111111111';
   const ok=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   await page.route('**/api/account/permissions',route=>ok(route,{permissions:base?['admin.access','admin.world.read',...(write?['admin.world.write']:[])]:[]}));
   await page.route('**/api/world',route=>ok(route,{},503));
   await page.route('**/api/admin/**',route=>{
    const p=new URL(route.request().url()).pathname;
    if(p==='/api/admin/inspection/access'){if(holdAccess){accessEntered=true;return accessGate.then(()=>ok(route,{reset:write,economy:finance,monitoring:base,audit:base},base?200:403))}return ok(route,{reset:write,economy:finance,monitoring:base,audit:base},base?200:403)}
    if(p==='/api/admin/world')return ok(route,{world});
    if(p==='/api/admin/reset/options')return ok(route,{scopes:['sporting','players','contracts','economy'],executable:false},write?200:403);
    if(p==='/api/admin/session')return ok(route,{actor:{id:'fixture'},csrfToken:'fixture-csrf'});
    if(p==='/api/admin/reset/preview'){previewCalls++;assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');return ok(route,{world,scopes:['sporting'],counts:{seasons:1},blockers:['preview_only','economic_generation_guard','contract_generation_guard','sporting_history_protected','reset_prerequisites'],executable:false},write?(previewFails?503:200):403)}
    if(p.startsWith('/api/admin/economy/')){
     financeReads++;if(!finance)return ok(route,{},403);
      assert.equal(new URL(route.request().url()).searchParams.get('denomination'),null);
     const q=new URL(route.request().url()).searchParams;
     const checkpoint=String(world.revision).padStart(63,'0')+(funded?'1':'0'),domainCheckpoint='b'.repeat(64);
     if(p.endsWith('/summary')){
      const first=Number(q.get('season')??Math.max(1,world.seasonNumber-1));
      paydayRequests.push(first);
      const periods={ccDenomination:'cc-denomination-v2',world,checkpoint,domainCheckpoint,
       rewards:{rows:[first,first+1].flatMap(season=>[28,56].map(day=>({season,day,forecastCc:day===28?'676800000':'1723200000',creditedCc:funded?(day===28?'676800000':'1723200000'):null,status:funded?'recorded':'uninitialized'})))},
       payroll:{rows:[first,first+1].flatMap(season=>[28,56].map(day=>({season,day,earnedCc:funded?'1000000':null,paidCc:funded?'800000':null,humanPaidCc:funded?'600000':null,aiPaidCc:funded?'200000':null,outstandingCc:funded?'200000':null,arrearsCc:funded?'200000':null,pendingCc:funded?'0':null,sealedClubs:funded?320:null,completedClubs:funded?320:null,status:funded?'recorded':'uninitialized'})))}};
      if(q.has('season'))assert.equal(q.get('view'),'periods');
      if(q.get('view')==='periods')return ok(route,periods);
      return ok(route,{...periods,status:funded?'active':'uninitialized',policyVersion:funded?'fixture':null,transactionCount:funded?1:0,nextPayday:null,
       genesis:{status:funded?'funded':'uninitialized',fundedClubs:funded?320:null,plannedCc:funded?'6000000000':null,issuedCc:funded?'6000000000':null,clubCapitalCc:funded?'1200000000':null,plannedFreeReserveCc:funded?'2400000000':null},
       accounts:['PLATFORM_RESERVE','CLUB_TREASURY','USER_WALLET','ISSUANCE_CONTROL'].map(kind=>({kind,count:funded?1:0,balanceCc:funded?(kind==='ISSUANCE_CONTROL'?'-370370367036000':'123456789012000'):null,heldCc:funded?'0':null,availableCc:funded?'123456789012000':null}))});
     }
     if(p.endsWith('/reconciliation'))return ok(route,{ccDenomination:'cc-denomination-v2',checkpoint,domainCheckpoint,status:funded?'core_checked':'uninitialized',report:{ok:true,stockCc:funded?'370370367036000':null,accountCount:funded?4:0,invalidTransactions:0,invalidBalances:0,invalidHolds:0},domainStatus:funded?'domain_verified':'unavailable'});
     if(p.endsWith('/ledger')){
      assert.equal(q.get('checkpoint'),checkpoint);listRequests.push({kind:'ledger',cursor:q.get('cursor'),day:q.get('day')});
      if(ledgerStale)return ok(route,{error:{code:'stale_economy_snapshot'}},409);
      if(ledgerFailure&&q.has('cursor'))return ok(route,{},503);
      const later=q.has('cursor');if(later)assert.equal(q.get('cursor'),cursor);
      return ok(route,{ccDenomination:'cc-denomination-v2',checkpoint,nextCursor:funded&&!later?cursor:null,rows:funded?[{season:2,day:56,occurredAt:1770000000,purpose:'REWARD',debit:'PLATFORM_RESERVE',credit:'CLUB_TREASURY',reversalOf:null,reversedBy:later?'22222222-2222-4222-8222-222222222222':null,amountCc:later?'200000':'100000'}]:[]});
     }
     if(p.endsWith('/clubs')){
      assert.equal(q.get('checkpoint'),checkpoint);
      const pageNumber=Number(q.get('page')??1),country=q.get('country');
      listRequests.push({kind:'clubs',page:pageNumber,country});
      const name=country==='IT'?'Fixture Italy':pageNumber===2?'Fixture club 51':'Fixture club 1';
      return ok(route,{ccDenomination:'cc-denomination-v2',checkpoint,page:pageNumber,pages:country?1:2,total:country?1:51,rows:[{name,status:'ready',balanceCc:'100000',heldCc:'0',availableCc:'100000'}]});
     }
    }
    return ok(route,{},404);
   });
   await page.goto('http://app.localhost:2000/admin/economy');await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
   assert.equal(await page.locator('#app-admin').isVisible(),false);assert.equal(financeReads,0);
   await page.goto('http://app.localhost:2000/admin/reset');await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
   assert.equal(await page.locator('#app-admin').isVisible(),false);
   finance=true;write=true;
   await page.goto('http://app.localhost:2000/admin');await page.locator('[data-admin-card="economy"]').waitFor({state:'visible'});await page.locator('[data-admin-card="reset"]').waitFor({state:'visible'});
   await page.locator('[data-admin-card="monitoring"]').waitFor({state:'visible'});
   await page.locator('[data-admin-card="audit"]').waitFor({state:'visible'});
   const descriptions=page.locator('.admin-directory-card p');
   assert.deepEqual(await descriptions.evaluateAll(nodes=>nodes.map(n=>n.parentElement.dataset.adminPanel)), ["calendar","players","contracts","licenses","support","rewards","economy","reset","matches","monitoring","audit"],'Every Admin directory card retains its description');
   assert.deepEqual(await page.locator('.admin-directory-card:visible p:visible').evaluateAll(nodes=>nodes.map(n=>n.parentElement.dataset.adminPanel)), ["calendar","players","contracts","licenses","support","rewards","economy","reset","matches","monitoring","audit"],'All eleven fully granted directory descriptions are visible');
   assert.ok(await descriptions.evaluateAll(nodes=>nodes.every(n=>n.textContent.trim()&&n.scrollHeight<=n.clientHeight+1&&n.getBoundingClientRect().bottom<=n.parentElement.querySelector('a.app-link,button.app-link').getBoundingClientRect().top+1)),'Descriptions must fit above navigation buttons');
   const cardSizes=await page.locator('.admin-directory-card:visible').evaluateAll(nodes=>nodes.map(n=>Math.round(n.getBoundingClientRect().height)));
   assert.equal(new Set(cardSizes).size,1,'All Admin cards have equal height');
   // Delay the capability response during a real refresh; no partial directory may paint.
   const directoryGeometry=()=>page.locator('.admin-directory-card:visible').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]}));
   const beforeRefresh=await directoryGeometry();
   holdAccess=true;accessGate=new Promise(resolve=>{releaseAccess=resolve});
   try{
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('#app-admin[data-admin-access="pending"]').waitFor({state:'attached'});
    assert.equal(await page.locator('.admin-directory-card:visible').count(),0,'No partial directory before all grants resolve');
   }finally{holdAccess=false;releaseAccess()}
   await page.locator('[data-admin-card="reset"]').waitFor({state:'visible'});
   assert.deepEqual(await directoryGeometry(),beforeRefresh,'All directory cards keep their geometry after refresh');
   // WebKit can return from click before the destination DOM is installed.
   // Require the canonical route, granted access and completed loading, not just a transient DOM state.
   const inspectionReady=mode=>page.locator('#app-admin[data-admin-access="granted"] [data-admin-inspection="'+mode+'"][aria-busy="false"]');
   await Promise.all([page.waitForURL('**/admin/economy'),page.locator('[data-admin-card="economy"]').click()]);
   await inspectionReady('economy').waitFor({state:'visible'});
   const reserve=page.locator('[data-inspection-value="reserveBalance"]');
   assert.equal(await page.locator('#inspection-panel-overview .app-competition-stat-card').count(),4);
   assert.equal(await page.locator('[data-inspection-tab="overview"].is-active').count(),1);
   await page.locator('[data-inspection-tab="rewards"]').click();
   assert.equal(await page.locator('.inspection-rehearsal-rewards tbody tr').count(),4);
   assert.equal(await page.locator('[data-inspection-value="rewards-1-28-creditedCc"]').textContent(),'—');
   assert.notEqual(await page.locator('[data-inspection-value="rewards-1-28-forecastCc"]').textContent(),'—');
   await page.locator('[data-inspection-tab="payroll"]').click();
   assert.equal(await page.locator('.inspection-rehearsal-payroll tbody tr').count(),4);
   assert.equal(await page.locator('[data-inspection-value="payroll-2-56-earnedCc"]').textContent(),'—');
   await page.locator('[data-inspection-tab="overview"]').click();
   assert.equal(await page.locator('[data-admin-inspection="economy"] h2').count(),0,'Economy has no redundant headings');
   assert.equal(await page.locator('[data-inspection-summary]').isVisible(),true);
   assert.equal(await page.locator('[data-inspection-policy]').isVisible(),true);
   await page.locator('[data-inspection-tab="wallets"]').click();
   assert.equal(await page.locator('[data-inspection-tab="wallets"].is-active[aria-selected="true"]').count(),1);
   await page.locator('[data-inspection-tab="overview"]').click();
   assert.equal(await reserve.textContent(),'—');
   const geometry=()=>page.locator('#inspection-panel-overview .inspection-metric').evaluateAll(nodes=>nodes.map(n=>({w:Math.round(n.getBoundingClientRect().width),h:Math.round(n.getBoundingClientRect().height)})));
   const empty=await geometry();assert.equal(empty.length,4,'Overview must contain all four metrics');
   const initialWorld=world;funded=true;world={...world,seasonNumber:2,day:56,phase:'active',revision:1};await page.locator('[data-inspection-refresh]').click();await inspectionReady('economy').waitFor({state:'visible'});
   assert.equal((await reserve.textContent()).replace(/\D/g,''),'123456789012000','Populated reserve must be rendered before geometry comparison');
   assert.deepEqual(await geometry(),empty,'Economy cards must not resize when populated');
   assert.match(await page.locator('[data-inspection-value="fundedClubs"]').textContent(),/320 \/ 320/);
   await page.locator('[data-inspection-tab="rewards"]').click();
   assert.equal(await page.locator('[data-inspection-value="rewards-2-56-forecastCc"]').textContent(),await page.locator('[data-inspection-value="rewards-2-56-creditedCc"]').textContent());
   await page.locator('[data-inspection-tab="payroll"]').click();
   assert.match(await page.locator('[data-inspection-value="payroll-2-56-arrearsCc"]').textContent(),/200,000 \$CC/);
   assert.match(await page.locator('[data-inspection-value="payroll-2-56-pendingCc"]').textContent(),/0 \$CC/);
   assert.match(await page.locator('[data-inspection-value="payroll-2-56-humanPaidCc"]').textContent(),/600,000 \$CC/);
   assert.match(await page.locator('[data-inspection-value="payroll-2-56-aiPaidCc"]').textContent(),/200,000 \$CC/);
   assert.ok(await page.locator('.inspection-rehearsal-payroll').evaluate(n=>n.scrollWidth>=n.clientWidth&&n.getBoundingClientRect().right<=document.documentElement.clientWidth+1),'Payroll scroll remains inside viewport');
   await page.locator('[data-inspection-tab="overview"]').click();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   // Synthetic future season read controls: fixed four slots, one request per window.
   world={...world,seasonNumber:50,day:28,phase:'active',revision:99};
   await page.locator('[data-inspection-refresh]').click();await inspectionReady('economy').waitFor({state:'visible'});
   await page.locator('[data-inspection-tab="rewards"]').click();
   const rewardRows=page.locator('.inspection-rehearsal-rewards tbody tr');
   const rewardSeasons=()=>rewardRows.locator('td:first-child').allTextContents();
   assert.deepEqual(await rewardSeasons(),['49','49','50','50']);
   const pager=page.locator('#inspection-panel-rewards .inspection-pagination');
   assert.equal(await pager.isVisible(),true);assert.equal(await pager.locator('button').last().isDisabled(),true);
   const nRequests=paydayRequests.length;
   await pager.locator('button').first().click();await inspectionReady('economy').waitFor({state:'visible'});
   assert.deepEqual(await rewardSeasons(),['47','47','48','48']);assert.deepEqual(paydayRequests.slice(nRequests),[47]);
   assert.equal((await reserve.textContent()).replace(/\D/g,''),'123456789012000','Period-only response must not replace the summary');
   await page.locator('[data-inspection-refresh]').click();await inspectionReady('economy').waitFor({state:'visible'});
   assert.deepEqual(await rewardSeasons(),['47','47','48','48'],'Historical selection survives refresh');
   await page.locator('[data-inspection-tab="payroll"]').click();
   assert.deepEqual(await page.locator('.inspection-rehearsal-payroll tbody tr td:first-child').allTextContents(),['47','47','48','48']);
   await page.locator('#inspection-panel-payroll .inspection-pagination button').last().click();await inspectionReady('economy').waitFor({state:'visible'});
   assert.deepEqual(await rewardSeasons(),['49','49','50','50']);assert.equal(paydayRequests.at(-1),49);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   // Cross-tab pagination, filtered first pages, failed cursor retry and stale checkpoint recovery.
   const readyEconomy=()=>inspectionReady('economy').waitFor({state:'visible'});
   const clubRows=page.locator('[data-inspection-list="clubs"]');
   const ledgerRows=page.locator('[data-inspection-list="ledger"]');
   await page.locator('[data-inspection-tab="clubs"]').click();await readyEconomy();
   assert.match(await clubRows.textContent(),/Fixture club 1/);
   const countryControl=page.locator('.admin-licenses-field').filter({has:page.locator('select[data-inspection-filter="country"]')});
   await countryControl.getByRole('combobox').click();await countryControl.getByRole('option',{name:'Italy',exact:true}).click();
   await page.locator('[data-inspection-apply="clubs"]').click();await readyEconomy();
   assert.match(await clubRows.textContent(),/Fixture Italy/);assert.equal(listRequests.at(-1).country,'IT');
   await page.locator('[data-inspection-refresh]').click();await readyEconomy();await page.waitForFunction(()=>document.querySelector('[data-inspection-list="clubs"]')?.textContent.includes('Fixture Italy'));
   assert.equal(listRequests.at(-1).country,'IT');
   await page.locator('[data-inspection-clear="clubs"]').click();await readyEconomy();
   await page.locator('[data-inspection-next="clubs"]').click();await readyEconomy();
   assert.match(await clubRows.textContent(),/Fixture club 51/);
   await page.locator('[data-inspection-tab="ledger"]').click();await readyEconomy();
   assert.match(await ledgerRows.textContent(),/100,000/);
   await page.locator('[data-inspection-filter="day"]').fill('56');
   await page.locator('[data-inspection-apply="ledger"]').click();await readyEconomy();assert.equal(listRequests.at(-1).day,'56');
   ledgerFailure=true;await page.locator('[data-inspection-next="ledger"]').click();await readyEconomy();
   assert.match(await ledgerRows.textContent(),/100,000/);assert.equal(await page.locator('[data-inspection-prev="ledger"]').isDisabled(),true);
   ledgerFailure=false;await page.locator('[data-inspection-next="ledger"]').click();await readyEconomy();
   assert.match(await ledgerRows.textContent(),/200,000/);assert.equal(listRequests.at(-1).cursor,cursor);
   await page.locator('[data-inspection-tab="clubs"]').click();
   assert.equal(await page.locator('[data-inspection-prev="clubs"]').isEnabled(),true,'Other list requests must not permanently disable cached pagination');
   await page.locator('[data-inspection-prev="clubs"]').click();await readyEconomy();assert.match(await clubRows.textContent(),/Fixture club 1/);
   await page.locator('[data-inspection-tab="rewards"]').click();await pager.locator('button').first().click();await readyEconomy();
   await page.locator('[data-inspection-tab="ledger"]').click();
   assert.equal(await page.locator('[data-inspection-prev="ledger"]').isEnabled(),true,'Period requests must restore cached list controls');
   ledgerStale=true;await page.locator('[data-inspection-prev="ledger"]').click();await readyEconomy();
   assert.equal(await page.locator('[data-inspection-summary]').getAttribute('data-inspection-state'),'stale');
   assert.equal(await page.locator('[data-inspection-apply="ledger"]').isDisabled(),true);
   assert.doesNotMatch(await ledgerRows.textContent(),/200,000/);
   ledgerStale=false;await page.locator('[data-inspection-refresh]').click();await readyEconomy();
   await page.waitForFunction(()=>document.querySelector('[data-inspection-list="ledger"]')?.textContent.includes('100,000'));
   assert.equal(await page.locator('[data-inspection-filter="day"]').inputValue(),'56');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   world=initialWorld;
   finance=false;await page.locator('[data-inspection-refresh]').click();await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
   assert.equal(await page.locator('#app-admin').isVisible(),false);
   assert.equal(await page.locator('[data-inspection-value="reserveBalance"]').textContent(),'—');
   await page.goto('http://app.localhost:2000/admin/reset');await inspectionReady('reset').waitFor({state:'visible'});
   const scopes=page.locator('[data-inspection-scope]');assert.equal(await scopes.count(),4);assert.equal(await page.locator('[data-inspection-scope]:checked').count(),0);
   // The shell, not window, scrolls when Playwright brings the preview controls
   // into view. Compare content-space coordinates, preserving checks of both
   // layout positions and dimensions rather than comparing viewport offsets.
   const resetGeometry=()=>page.locator('[data-admin-inspection="reset"],.inspection-result,.inspection-preview-table,.inspection-summary-label,[data-inspection-show-blockers],[data-inspection-copy="confirm"]').evaluateAll(nodes=>{
    const scroller=nodes[0].closest('.fc-shell-content-scroll');
    if(!scroller)throw Error('Canonical shell scroll container missing');
    const origin=scroller.getBoundingClientRect();
    return nodes.map(n=>{const r=n.getBoundingClientRect();return [Math.round(r.x-origin.x+scroller.scrollLeft),Math.round(r.y-origin.y+scroller.scrollTop),Math.round(r.width),Math.round(r.height)]});
   });
   const resetTable=page.locator('table.inspection-preview-table');
   const checkResetTable=async()=>{assert.equal(await resetTable.locator('tbody tr').count(),4);assert.ok(await resetTable.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.scrollHeight<=n.clientHeight+1&&!n.closest('.app-players-table-scroll')),'All reset table rows fit without a scroll container')};
   await checkResetTable();
   const summary=page.locator('[data-inspection-summary]');
   assert.equal(await summary.count(),1,'Access and world status share a single live region');
   assert.equal(await summary.isVisible(),true);
   assert.equal(await summary.getAttribute('data-inspection-state'),'world',await summary.textContent());
   assert.equal(await summary.textContent(),'Season 0 · Day 0');
   const resetEmpty=await resetGeometry();
   // Exercise a real scroll independently of any preview response.
   const shellScroll=page.locator('.fc-shell-content-scroll');
   const scrollTop=await shellScroll.evaluate(n=>n.scrollTop);
   await shellScroll.evaluate(n=>{n.scrollTop=n.scrollHeight});
   assert.deepEqual(await resetGeometry(),resetEmpty,'Scrolling must not change content-space geometry');
   await shellScroll.evaluate((n,top)=>{n.scrollTop=top},scrollTop);
   await scopes.first().check();await page.locator('[data-inspection-preview]').click();await inspectionReady('reset').waitFor({state:'visible'});
   assert.equal(previewCalls,1);assert.equal(await page.locator('[data-inspection-copy="confirm"]').isEnabled(),false);
   await checkResetTable();
   assert.deepEqual(await resetGeometry(),resetEmpty,'Preview results must not resize or reposition the Reset components');
   await page.locator('[data-inspection-show-blockers]').click();
   await page.locator('[data-inspection-blockers-dialog][open]').waitFor({state:'visible'});
   assert.equal(await page.locator('[data-inspection-blockers] li:visible').count(),5);
   await page.locator('[data-inspection-blockers-dialog] button[data-inspection-copy="close"]').click();
   await page.locator('[data-inspection-blockers-dialog]').waitFor({state:'hidden'});
   assert.deepEqual(await resetGeometry(),resetEmpty,'Preview blockers must not resize the Reset panel');
   previewFails=true;await page.locator('[data-inspection-preview]').click();await inspectionReady('reset').waitFor({state:'visible'});
   assert.equal(previewCalls,2);assert.equal(await summary.getAttribute('data-inspection-state'),'failed');assert.equal(await summary.textContent(),'Unable to load data.');assert.equal(await summary.isVisible(),true);
   assert.deepEqual(await resetGeometry(),resetEmpty,'Preview error must not resize the Reset panel');
   write=false;await page.locator('[data-inspection-refresh]').click();await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
   assert.equal(await page.locator('#app-admin').isVisible(),false);assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }

 // #591: synthetic transport only; canonical D13 results are covered by Worker D1.
 for(const width of [320,1440]){
  const context=await browser.newContext({viewport:{width,height:900},locale:'en'});
  try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   let denied=false,held=false,release=()=>{},requests=[];
   const world={schemaVersion:1,generation:'11111111-1111-4111-8111-111111111111',revision:90,seasonNumber:3,day:28,phase:'active'};
   const ok=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   await page.route('**/api/account/permissions',r=>ok(r,{permissions:['admin.access','admin.world.read']}));
   await page.route('**/api/world',r=>ok(r,{},503));
   await page.route('**/api/admin/matches?*',async r=>{
    assert.equal(r.request().method(),'GET');
    const q=new URL(r.request().url()).searchParams;
    requests.push(Object.fromEntries(q));
    if(held)await new Promise(resolve=>{release=resolve});
    if(denied)return ok(r,{},403);
    const season=Number(q.get('season')??3),competition=q.get('competition')??'all',status=q.get('status')??'all',second=q.has('cursor');
    const rows=status==='awaiting_participants'?[]:[{matchId:second?'99':'101',day:13,competitionId:'IT-1',phaseId:'league',round:1,leg:null,homeClubId:'IT-1',awayClubId:'IT-2',status:'completed',result:{homeGoals:2,awayGoals:1,resolution:'regulation',extraTime:null,penalties:null},simulationVersion:'temporary-lineup-v1',recordedAt:1770000000}];
    return ok(r,{world,selectedSeason:season,competition,status,seasonRange:{first:1,last:3},rows,nextCursor:second||!rows.length?null:'fixture.cursor',emptyReason:rows.length?null:'no_matches'});
   });
   let releaseModule=()=>{};
   const moduleGate=new Promise(resolve=>{releaseModule=resolve});
   await page.route('**/assets/admin-matches.mjs',async route=>{await moduleGate;await route.continue()},{times:1});
   held=true;await page.goto('http://app.localhost:2000/admin/matches',{waitUntil:'commit'});
   await page.locator('[data-matches-dropdown-placeholder] .language-chevron').first().waitFor({state:'visible'});
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-matches-dropdown-placeholder] .language-chevron')).position==='absolute');
   const chevrons=()=>page.locator('[data-admin-matches] :is(.language-chevron,.site-chevron)').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect(),b=n.closest('button').getBoundingClientRect();return [Math.round(r.x-b.x),Math.round(r.y-b.y),Math.round(r.width),Math.round(r.height)]}));
   const firstChevrons=await chevrons();
   assert.equal(firstChevrons.length,4);
   assert.equal(await page.locator('[data-matches-filter="competition"]').isVisible(),false);
   assert.equal(await page.locator('[data-matches-filter="status"]').isVisible(),false);
   releaseModule();
   await page.locator('[data-matches-dropdown-placeholder]').first().waitFor({state:'detached'});
   assert.deepEqual(await chevrons(),firstChevrons,'Dropdown and season arrow geometry must survive hydration');
   const panel=page.locator('[data-admin-matches]'),table=page.locator('[data-matches-scroll]');
   await panel.waitFor({state:'visible'});
   assert.equal(await panel.getAttribute('aria-busy'),'true');
   assert.equal(await page.locator('[data-matches-rows] .inspection-skeleton').count(),0,'No speculative fixture rows during read');
   assert.equal(await page.locator('[data-matches-message]').textContent(),'');
   const geometry=()=>table.evaluate(n=>{const r=n.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]});
   const before=await geometry();
   await page.waitForFunction(()=>document.querySelector('[data-admin-matches]')?.getAttribute('aria-busy')==='true');
   for(let tries=0;!requests.length&&tries<100;tries++)await new Promise(resolve=>setTimeout(resolve,10));
   assert.ok(requests.length);held=false;release();
   await page.locator('#app-admin[data-admin-access="granted"] [data-admin-matches][aria-busy="false"]').waitFor({state:'visible'});
   assert.deepEqual(await geometry(),before);assert.equal(await page.locator('[data-matches-filter="season"]').inputValue(),'3');
   assert.equal(await page.locator('[data-matches-rows] a').first().getAttribute('href'),'/matches/101');
   assert.equal(await page.locator('[data-matches-rows] .admin-matches-time').count(),1);
   assert.equal(await page.locator('[data-admin-matches] .admin-licenses-dropdown-trigger').count(),2);
   assert.equal(await page.locator('[data-matches-season-next]').isDisabled(),true);
   await page.locator('[data-matches-season-prev]').click();await page.locator('[data-admin-matches][aria-busy="false"]').waitFor({state:'visible'});
   assert.equal(requests.at(-1).season,'2');assert.equal(await page.locator('[data-matches-filter="season"]').inputValue(),'2');
   await page.locator('[data-matches-season-next]').click();await page.locator('[data-admin-matches][aria-busy="false"]').waitFor({state:'visible'});
   assert.equal(requests.at(-1).season,'3');assert.equal(await page.locator('[data-matches-season-next]').isDisabled(),true);
   await page.locator('[data-matches-next]').click();await page.locator('[data-matches-rows] a[href="/matches/99"]').waitFor({state:'attached'});
   await page.locator('[data-matches-prev]').click();await page.locator('[data-matches-rows] a[href="/matches/101"]').waitFor({state:'attached'});
   await page.getByRole('combobox',{name:'Competition',exact:true}).click();
   await page.getByRole('option',{name:"Lega Federale",exact:true}).click();
   await page.locator('[data-matches-rows] a[href="/matches/101"]').waitFor({state:'attached'});
   await page.getByRole('combobox',{name:'Status',exact:true}).click();
   await page.getByRole('option',{name:'Awaiting participants',exact:true}).click();
   await page.locator('[data-admin-matches][aria-busy="false"]').waitFor({state:'visible'});
   assert.equal(await page.locator('[data-matches-rows] a').count(),0);
   assert.equal(requests.at(-1).competition,'IT-1');assert.equal(requests.at(-1).status,'awaiting_participants');
   assert.equal(await page.locator('[data-matches-message]').textContent(),'No matching fixtures.');
   assert.equal(await page.locator('.admin-matches-empty td').textContent(),'No matching fixtures.');
   assert.deepEqual(await geometry(),before);
   await page.locator('[data-matches-refresh]').click();await page.locator('[data-admin-matches][aria-busy="false"]').waitFor({state:'visible'});
   assert.equal(requests.at(-1).status,'awaiting_participants');assert.equal(requests.at(-1).cursor,undefined);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const afterRefresh=requests.length;
   await page.locator('[data-matches-refresh]').evaluate(n=>{for(let i=0;i<20;i++)n.click()});
   assert.equal(requests.length,afterRefresh,'Repeated refresh clicks must not issue new API requests during cooldown');
   // A previous build may have recorded the throttle in the old namespace.
   const legacyStamp=await page.evaluate(()=>{sessionStorage.removeItem('fc:admin:matches:last-request:v1');const stamp=String(Date.now());sessionStorage.setItem('fa:admin:matches:last-request:v1',stamp);return stamp});
   // Rapid browser reloads must collapse before the authorized request starts.
   for(let i=0;i<3;i++){await page.reload({waitUntil:'commit'});assert.equal(requests.length,afterRefresh)}
   await page.locator('[data-admin-matches][aria-busy="false"]').waitFor({state:'visible'});
   assert.equal(requests.length,afterRefresh+1,'Only the settled reload fetches a fresh authorized page');
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('fa:admin:matches:last-request:v1')),legacyStamp,'Legacy stamp must remain untouched and ignored');
   assert.ok(Number(await page.evaluate(()=>sessionStorage.getItem('fc:admin:matches:last-request:v1')))>0);
   denied=true;await page.locator('[data-matches-refresh]').click();await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
   assert.equal(await page.locator('#app-admin').isVisible(),false);assert.equal(await page.locator('[data-matches-rows] a').count(),0);
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }

 // #884: browser-only synthetic future qualification, no live write.
 {
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'en'});
  try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   let world={schemaVersion:1,generation:'11111111-1111-4111-8111-111111111111',revision:90,seasonNumber:49,day:56,phase:'closed'},approved=false,ready=false,writes=0;
   const hash='a'.repeat(64),ok=(r,data,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   await page.route('**/api/account/permissions',r=>ok(r,{permissions:['admin.access','admin.world.read','admin.world.write']}));
   await page.route('**/api/world',r=>ok(r,{},503));
   await page.route('**/api/admin/**',r=>{
    const p=new URL(r.request().url()).pathname;
    if(p.endsWith('/session'))return ok(r,{actor:{id:'fixture',email:'fixture@example.invalid'},csrfToken:hash});
    if(p.endsWith('/inspection/access'))return ok(r,{reset:true,economy:true,monitoring:true,audit:true});
    if(p.endsWith('/world'))return ok(r,{world});
    if(p.endsWith('/events'))return ok(r,{world,mode:world.phase==='closed'?'sporting':'legacy',calendarReady:world.phase==='closed',closure:{archived:true,days:56,ties:54},events:world.phase==='closed'?[{id:'season:close',status:'completed',day:56,order:8001},{id:'season:next-prepare',kind:'prepare-next-season',status:'scheduled',day:56,order:8002}]:[]});
    if(p.endsWith('/next-candidate'))return ok(r,{world,activation:{targetSeason:50,ready:approved&&ready,blockingReasons:approved?(ready?[]:['reward_budget_invalid']):['next-season-owner-approval-required']},approval:approved?{snapshotHash:hash}:null,snapshot:{season:50,snapshotHash:hash,status:'awaiting-season-snapshot-approval',readyForActivation:false},candidate:{season:50,status:'provisional-results-derived',bindings:[]},review:{sourceSeason:49,targetSeason:50,status:'requires-owner-approval',readyForActivation:false,blockingReasons:['next-season-snapshot-not-approved']},holderReview:[]});
    if(p.endsWith('/next-approve')||p.endsWith('/next-prepare')){
     writes++;assert.equal(r.request().headers()['x-csrf-token'],hash);
     if(p.endsWith('/next-approve')){assert.deepEqual(r.request().postDataJSON(),{expectedGeneration:world.generation,expectedRevision:world.revision,snapshotHash:hash});approved=true;world={...world,revision:world.revision+1};}
     else{assert.equal(approved&&ready,true);assert.deepEqual(r.request().postDataJSON(),{expectedGeneration:world.generation,expectedRevision:world.revision});world={...world,revision:world.revision+1,seasonNumber:50,day:0,phase:'preparing'};}
     return ok(r,{world});
    }
    return ok(r,{},404);
   });
   await page.goto('http://app.localhost:2000/admin/calendar');
   const approve=page.locator('[data-admin-next-season-approve]'),input=page.locator('[data-admin-next-season-confirm]'),prepare=page.locator('[data-admin-command="nextPrepare"]');
   await input.waitFor({state:'visible'});
   await page.waitForFunction(()=>!document.querySelector('[data-admin-next-season-confirm]').disabled);
   assert.match(await approve.textContent(),/50/);
   await input.fill('APPROVE SEASON 2');assert.equal(await approve.isDisabled(),true);
   await input.fill('APPROVE SEASON 50');assert.equal(await approve.isEnabled(),true);
   await approve.click();
   await page.waitForFunction(()=>document.querySelector('[data-admin-next-season-summary]').textContent.includes('approved'));
   assert.equal(writes,1);assert.equal(await prepare.isVisible(),false);
   ready=true;await page.locator('[data-admin-refresh]').click();await prepare.waitFor({state:'visible'});
   assert.match(await prepare.textContent(),/50/);await prepare.click();
   await page.locator('[data-admin-command="initialize"]').waitFor({state:'visible'});
   assert.equal(writes,2);assert.equal(await prepare.isVisible(),false);assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }
 // Monitoring: disposable HTTP fixtures, one bounded read per refresh.
 for(const language of ['en','de','es','fr','it'])for(const theme of ['dark','light']){
  const width=theme==='dark'?320:1440;
  const context=await browser.newContext({viewport:{width,height:900},locale:language});
  try{
   await context.addInitScript(({language,theme})=>{
    localStorage.setItem('football-conductor:language',language);
    localStorage.setItem('football-conductor:theme',theme);
   },{language,theme});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const ok=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   let release,gate=new Promise(resolve=>{release=resolve}),calls=0,status=200;
   const fixture={checkedAt:1770000000,services:{environment:'local',databasePool:'unmarked',apiResponse:'received',databaseAccess:'read_verified'},world:{seasonNumber:0,day:0,phase:'unstarted',revision:0,calendarPublished:false,sportingDaysProcessed:null,lastSportingRecordedAt:null},processing:{mode:'season-zero',completed:0,remaining:2,nextEvent:null,blocked:false,lastCompleted:null}};
   await page.route('**/api/account/permissions',r=>ok(r,{permissions:['admin.access','admin.world.read']}));
   await page.route('**/api/world',r=>ok(r,{},503));
   await page.route('**/api/admin/monitoring',async r=>{assert.equal(r.request().method(),'GET');calls++;if(gate)await gate;return ok(r,status===200?fixture:{error:{code:'fixture'}},status)});
   await page.goto('http://app.localhost:2000/admin/monitoring',{waitUntil:'domcontentloaded'});
   const panel=page.locator('[data-admin-monitoring]'),refresh=page.locator('[data-monitoring-refresh]'),value=key=>page.locator('[data-monitoring-value="'+key+'"]');
   await value('season').waitFor({state:'visible'});
   assert.equal(await panel.getAttribute('aria-busy'),'true');
   assert.equal(await refresh.isDisabled(),true);
   const geometry=()=>page.locator('[data-admin-monitoring] .monitoring-section,[data-admin-monitoring] .monitoring-row,[data-admin-monitoring] .inspection-metric').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]}));
   const before=await geometry();
   release();gate=null;
   await page.locator('[data-admin-monitoring][aria-busy="false"]').waitFor({state:'visible'});
   assert.equal(await value('season').textContent(),'0');assert.equal(await value('remaining').textContent(),'2');assert.equal(calls,1);
   assert.deepEqual(await geometry(),before,'Monitoring must preserve first-paint geometry');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const label=await page.locator('#admin-title').textContent();assert.ok(label&&label!=='—');
   if(language==='it')assert.equal(label,'Monitoraggio');
   if(language==='fr')assert.equal(label,'Surveillance');
   status=503;await refresh.click();await page.locator('#app-admin[data-admin-access="unavailable"]').waitFor({state:'attached'});
   await page.locator('[data-admin-monitoring][aria-busy="false"]').waitFor({state:'visible'});
   assert.equal(await value('season').textContent(),'—');assert.equal(await value('db').textContent(),'—');assert.equal(calls,2);
   status=403;await refresh.click();await page.locator('#app-admin[data-admin-access="denied"]').waitFor({state:'attached'});
   await page.locator('[data-admin-monitoring][aria-busy="false"]').waitFor({state:'visible'});
   assert.equal(await value('remaining').textContent(),'—');assert.equal(calls,3);
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }
 // #589: shared Audit dropdowns, passive labels and safe operation inspection.
 for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},locale:'en'});
  let release=()=>{};
  try{
   const page=await context.newPage(),errors=[],reads=[];let denied=false,hold=true,gate=new Promise(resolve=>{release=resolve});
   page.on('pageerror',e=>errors.push(e.message));
   const ok=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   await page.route('**/api/account/permissions',r=>ok(r,{permissions:['admin.access','admin.world.read']}));
   await page.route('**/api/world',r=>ok(r,{},503));
   await page.route('**/api/admin/audit*',async r=>{
    assert.equal(r.request().method(),'GET');
    const q=new URL(r.request().url()).searchParams;reads.push(q.toString());if(hold)await gate;
    if(denied)return ok(r,{error:{code:'permission_denied'}},403);
    return ok(r,{finance:false,total:2,nextCursor:null,rows:[{source:'operation',id:'audit-row-001',occurredAt:1770172800,category:'calendar',operation:'advance-admin-calendar-v1',outcome:'completed',player:null},{source:'operation',id:'audit-row-002',occurredAt:1769999999,category:'players',operation:'sign-opening-slot-v1',outcome:'completed',player:{id:59001,name:'Luca Rossi'}}]});
   });
   await page.goto('http://app.localhost:2000/admin/audit',{waitUntil:'domcontentloaded'});
   const root=page.locator('[data-admin-audit]'),category=page.locator('[aria-controls="admin-audit-dropdown-0"]'),operation=page.locator('[aria-controls="admin-audit-dropdown-1"]');
   await page.locator('[data-admin-audit][aria-busy="true"]').waitFor({state:'visible'});
   for(let tries=0;!reads.length&&tries<100;tries++)await new Promise(resolve=>setTimeout(resolve,10));
   assert.ok(reads.length,'Held audit request reached the provider');
   const geometry=()=>root.evaluate(n=>{
    const rect=s=>{const r=n.querySelector(s).getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]};
    const table=n.querySelector('.audit-table');return {table:rect('.audit-table'),pagination:rect('[data-audit-pagination]'),filters:rect('[data-audit-filters]'),category:rect('[aria-controls="admin-audit-dropdown-0"]'),operation:rect('[aria-controls="admin-audit-dropdown-1"]'),categoryChevron:rect('[aria-controls="admin-audit-dropdown-0"] .language-chevron'),operationChevron:rect('[aria-controls="admin-audit-dropdown-1"] .language-chevron'),reset:rect('[data-audit-reset]'),apply:rect('[data-audit-apply]'),verticalOverflow:table.scrollHeight-table.clientHeight};
   });
   assert.equal(await root.locator('.inspection-skeleton:visible').count(),0,'No speculative Audit rows');
   const initial=await geometry();assert.ok(initial.verticalOverflow<=1);
   hold=false;release();
   await page.locator('#app-admin[data-admin-access="granted"] [data-admin-audit][aria-busy="false"]').waitFor();
   const settledGeometry=await geometry();
   const fixedGeometry=g=>({filters:g.filters,category:g.category,operation:g.operation,categoryChevron:g.categoryChevron,operationChevron:g.operationChevron,reset:g.reset,apply:g.apply,tableWidth:g.table[2]});
   assert.deepEqual(fixedGeometry(settledGeometry),fixedGeometry(initial),'Fixed Audit controls retain their geometry');
   assert.ok(settledGeometry.verticalOverflow<=1&&settledGeometry.table[3]>=initial.table[3]);
   assert.equal(await category.isEnabled(),true);
   assert.equal(await category.getAttribute('aria-label'),'Category');
   assert.equal(await root.locator('[data-audit-rows] tr').count(),10);assert.equal(await root.locator('.audit-blank').count(),8);assert.equal(await root.locator('[data-audit-page]').innerText(),'Page 1 of 1');
   assert.match(await root.locator('[data-audit-rows]').innerText(),/Calendar advancement/);
   assert.equal(await root.locator('[data-audit-rows] button').count(),2,'One ID control per recorded row');
   const caption=page.locator('#audit-category-caption'),rect=await caption.boundingBox();
   assert.ok(rect);assert.equal(await caption.evaluate(n=>getComputedStyle(n).pointerEvents),'none');
   await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
   assert.equal(await category.getAttribute('aria-expanded'),'false');assert.equal(reads.length,1);
   await category.click();await page.locator('#admin-audit-dropdown-0 [role="option"]').filter({hasText:/^Calendar$/}).click();
   await operation.click();await page.locator('#admin-audit-dropdown-1 [role="option"]').filter({hasText:/^Calendar advancement$/}).click();
   await root.locator('[data-audit-apply]').click();
   await page.waitForFunction(()=>!document.querySelector('[data-audit-apply]').disabled);
   assert.equal(reads.at(-1),'category=calendar&operation=advance-admin-calendar-v1');
   const beforeRefresh=await geometry();hold=true;gate=new Promise(resolve=>{release=resolve});
   await root.locator('[data-audit-refresh]').click();
   await page.locator('[data-admin-audit][aria-busy="true"]').waitFor({state:'visible'});
   assert.equal(await root.locator('.inspection-skeleton:visible').count(),0,'No speculative Audit rows');
   assert.deepEqual(fixedGeometry(await geometry()),fixedGeometry(beforeRefresh),'Refresh preserves fixed controls and table width');
   hold=false;release();
   await page.waitForFunction(()=>!document.querySelector('[data-audit-apply]').disabled);
   assert.deepEqual(await geometry(),beforeRefresh);
   assert.equal(reads.at(-1),'category=calendar&operation=advance-admin-calendar-v1');
   // WebKit may append a layout-generated newline to a block inside a table cell.
   assert.equal((await root.locator('[data-audit-rows] tr').first().locator('td:nth-child(3)').innerText()).trim(),'Calendar advancement');
   assert.equal(await root.locator('[data-audit-rows] [title]').count(),0);
   const playerLink=root.locator('.audit-player-link');assert.equal(await playerLink.count(),1);assert.equal(await playerLink.innerText(),'Luca Rossi');assert.equal(await playerLink.getAttribute('href'),'/players/59001');
   assert.equal(await playerLink.evaluate(a=>getComputedStyle(a).display),'inline');
   assert.equal(await playerLink.evaluate(a=>a.getBoundingClientRect().width<a.closest('td').getBoundingClientRect().width),true);
   await root.locator('[data-audit-rows] tr').first().locator('td:nth-child(3)').click();
   assert.equal(await root.locator('[data-audit-dialog]').isVisible(),false);
   await root.locator('[data-audit-id]').first().click();await root.locator('[data-audit-dialog]').waitFor();
   assert.equal(await root.locator('[data-audit-full-id]').innerText(),'audit-row-001');
   await root.locator('[data-audit-close]').click();
   assert.equal(await root.locator('[data-audit-dialog]').isVisible(),false);
   await root.locator('[name="id"]').fill('unapplied-id');
   await root.locator('[data-audit-reset]').click();
   await page.waitForFunction(()=>!document.querySelector('[data-audit-apply]').disabled);
   assert.equal(reads.at(-1),'');assert.equal(new URL(page.url()).search,'');
   for(const name of ['category','operation','from','to','id'])assert.equal(await root.locator('[name="'+name+'"]').inputValue(),'');
   assert.equal(await root.locator('[data-audit-page]').innerText(),'Page 1 of 1');
   for(const language of ['it','de','es','fr','en']){
    await page.evaluate(value=>{document.documentElement.lang=value},language);
    const expected='04/02/2026';
    assert.equal(await root.locator('[data-audit-rows] tr').first().locator('td:first-child span').first().innerText(),expected);
   }
   denied=true;await root.locator('[data-audit-refresh]').click();
   await page.locator('#app-admin[data-admin-access="denied"] [data-admin-audit][aria-busy="false"]').waitFor({state:'attached'});
   assert.equal(await root.locator('[data-audit-id]').count(),0);
   assert.equal(await category.isDisabled(),true);
   assert.deepEqual(errors,[]);checks++;
  }finally{release();await context.close()}
 }
 timing.mark('audit-controls-complete');
 // The local-only Kit Editor needs the development server on the same port, after this one.
 preview.closeAllConnections();await new Promise(resolve=>preview.close(resolve));
 await checkKitEditor(browser);checks++;timing.mark('kit-editor-complete');
 await checkPhotoReview(browser);checks++;timing.mark('photo-review-complete');
 timing.mark('cases-complete');
  console.log('Dedicated Admin page browser contracts PASS: '+checks+' cases');
}finally{
 preview.closeAllConnections();await new Promise(resolve=>preview.close(resolve));
 await browser.close();
  timing.mark('cleanup-complete');timing.report();
}
