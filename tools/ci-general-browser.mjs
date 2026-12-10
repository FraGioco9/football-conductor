// Fixed desktop smoke, all changes; real authorization belongs to local Worker tests.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {verifyCrestRendering} from './club-crest-rendering-browser.mjs';
import {verifyScoreboardSB23} from './scoreboard-sb23-browser.mjs';
import {createPreviewServer} from './dev-standings-preview.mjs';
import {areaRoutes,verifyArea} from '../tests/ci-opt-01-browser-cases.mjs';
const origin='http://app.localhost:2000';
const browser=await chromium.launch({headless:true});
const config={width:1440,theme:'light',language:'en',touch:false};
async function preview(devPreview,fn){
 const server=createPreviewServer({subdomains:true,devPreview});
 try{server.listen(2000,'127.0.0.1');await once(server,'listening');await fn();}
 finally{await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
}
async function scenario(name,{debug=false,authenticated=false}={},fn){
 const context=await browser.newContext({viewport:{width:config.width,height:900},locale:'en',reducedMotion:'reduce',serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   return ['localhost','app.localhost','127.0.0.1'].includes(url.hostname)&&url.port==='2000'?route.continue():route.abort();
  });
  await context.addInitScript(({debug})=>{
   localStorage.setItem('football-conductor:language','en');
   localStorage.setItem('football-conductor:theme','light');
   if(debug)sessionStorage.setItem('football-conductor:debug-enabled','on');
  },{debug});
  await context.route('**/api/account/permissions',r=>r.fulfill({status:authenticated?200:401,json:authenticated?{permissions:[]}:{}}));
  await context.route('**/api/account/session',r=>r.fulfill({status:authenticated?200:401,json:authenticated?{authenticated:true,actor:{id:'synthetic-player',email:'synthetic@example.invalid'},csrfToken:'a'.repeat(64),permissions:[],profile:{username:'synthetic_player',nationality:'IT',city:'Rome'}}:{}}));
  await context.route('**/api/account/sessions',r=>r.fulfill({status:200,json:{sessions:[]}}));
  await fn(page);
  assert.deepEqual(errors,[],name+' page errors');
  console.log('PASS '+name);
 }catch(error){
  mkdirSync('general-browser-artifacts',{recursive:true});
  await page.screenshot({path:'general-browser-artifacts/'+name+'.png',fullPage:true}).catch(()=>{});
  throw error;
 }finally{await context.close();}
}
async function verifyMatchLogoGeometry(page){
 const image=page.locator('[data-match-competition-logo] img');
 await image.waitFor({state:'visible'});
 await image.evaluate(img=>img.decode());
 const result=await page.locator('.app-match-scoreboard').evaluate(board=>{
  const core=board.querySelector('.app-match-score-line'),tile=board.querySelector('.app-match-competition-logo'),
   art=tile.querySelector('img'),separator=board.querySelector('.app-match-score-separator');
  const c=core.getBoundingClientRect(),t=tile.getBoundingClientRect(),a=art.getBoundingClientRect(),d=separator.getBoundingClientRect();
  const rounded=n=>Math.round(n*100)/100;
  const scale=Number(getComputedStyle(board).getPropertyValue('--fc-v7-scale').trim());
  return {scale,coreWidth:core.offsetWidth,coreHeight:core.offsetHeight,tileWidth:tile.offsetWidth,tileHeight:tile.offsetHeight,
   imageWidth:art.offsetWidth,imageHeight:art.offsetHeight,
   gap:rounded((c.left-t.right)/scale),
   alignment:rounded((t.top+t.height/2-c.top-c.height/2)/scale),
   insets:[a.left-t.left,t.right-a.right,a.top-t.top,t.bottom-a.bottom].map(n=>rounded(n/scale)),
   scoreAxis:rounded((d.left+d.width/2-c.left-c.width/2)/scale),
   inside:t.left>=-0.5&&c.right<=innerWidth+0.5};
 });
 assert.equal(result.coreWidth,254);assert.equal(result.coreHeight,48);
 assert.equal(result.tileWidth,60);assert.equal(result.tileHeight,60);
 assert.equal(result.imageWidth,50);assert.equal(result.imageHeight,50);
 assert.ok(Math.abs(result.gap-4)<=0.5,JSON.stringify(result));
 assert.ok(Math.abs(result.alignment)<=0.5,JSON.stringify(result));
 assert.ok(result.insets.every(n=>Math.abs(n-5)<=0.5),JSON.stringify(result));
 assert.ok(Math.abs(result.scoreAxis)<=0.5&&result.inside,JSON.stringify(result));
 console.log('MATCH_LOGO_GEOMETRY '+JSON.stringify(result));
}
async function navigate(page,path){
 const response=await page.goto(origin+path,{waitUntil:'domcontentloaded'});
 assert.equal(response?.status(),200,path);
 await page.locator('#main-content').waitFor({state:'attached'});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),path+' horizontal overflow');
}
try{
 await preview(true,async()=>{
  for(const [area,path] of Object.entries(areaRoutes)){
   if(area==='admin')continue;
   await scenario(area,{debug:true},async page=>{await navigate(page,path);await verifyArea(page,area,config);});
  }
  await scenario('scoreboard-v72-debug',{debug:true},async page=>{
   await page.addInitScript(()=>{
    sessionStorage.setItem('football-conductor:standings-dev-season','6');
    sessionStorage.setItem('football-conductor:calendar-dev-world-day','56');
    sessionStorage.setItem('football-conductor:standings-dev-matchdays','33');
   });
   await navigate(page,'/matches/1');
   await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='ready');
   const expected=await page.evaluate(async()=>{
    const source=await window.fcDevMatchLoader();
    const progress=source.readDebugMatchProgress(sessionStorage);
    return source.readDebugMatch('1',progress);
   });
   assert.equal(await page.locator('[data-scoreboard-version]').getAttribute('data-scoreboard-version'),'v7.2');
   assert.equal(await page.locator('[data-v7-status]').textContent(),'FT');
   assert.equal(await page.locator('[data-match-home-score]').textContent(),String(expected.result.homeGoals));
   assert.equal(await page.locator('[data-match-away-score]').textContent(),String(expected.result.awayGoals));
   const first=await page.locator('.app-match-scoreboard').evaluate(el=>({width:el.offsetWidth,height:el.offsetHeight,columns:getComputedStyle(el.querySelector('.app-match-score-line')).gridTemplateColumns,score:getComputedStyle(el.querySelector('[data-v7-score]')).backgroundColor}));
   assert.deepEqual(first,{width:254,height:72,columns:'82px 90px 82px',score:'rgb(8, 112, 71)'});
   await verifyMatchLogoGeometry(page);
   assert.match(await page.locator('[data-match-competition-logo] img').getAttribute('src'),/IT-1\/compact\.svg$/);
   await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
   await page.waitForFunction(()=>document.querySelector('[data-match-competition-logo] img')?.getAttribute('src')?.endsWith('/compact-dark.svg'));
   assert.equal(await page.locator('[data-v7-score]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(84, 209, 154)');
   await verifyMatchLogoGeometry(page);
  });
  for(const path of ['/dashboard','/players','/clubs','/competitions','/matches','/settings']){
   await scenario('route-'+path.slice(1),{debug:true},async page=>{
    await navigate(page,path);await page.locator('#main-content').waitFor({state:'visible'});
    await page.locator('.app-brand').first().waitFor({state:'visible'});
   });
  }
 });
 await preview(false,async()=>{
  await scenario('scoreboard-v72-official',{},async page=>{
   const match={schemaVersion:1,providerId:'authoritative-world',matchId:'123',competitionId:'int-1',season:1,day:54,
    status:'completed',stageId:'final',homeParticipant:{clubId:'IT-1'},awayParticipant:{clubId:'ENG-1'},
    result:{homeGoals:1,awayGoals:1,regulation:{home:1,away:1},extraTime:{home:0,away:0},penalties:{home:5,away:4},resolution:'penalties'},
    provenance:{kind:'authoritative',receiptHash:'a'.repeat(64)}};
   await page.route('**/api/matches/123',route=>route.fulfill({status:200,json:match}));
   await page.route('**/api/matches/123/stats',route=>route.fulfill({status:404,json:{}}));
   await page.route('**/api/matches/123/context?*',route=>route.fulfill({status:404,json:{}}));
   await navigate(page,'/matches/123');
   await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='ready');
   assert.equal(await page.locator('[data-v7-status]').textContent(),'FT · PEN');
   assert.equal(await page.locator('[data-v7-penalties-value]').textContent(),'5–4');
   assert.equal(await page.locator('[data-v7-penalties]').isVisible(),true);
   assert.equal(await page.locator('[data-v7-aggregate]').isVisible(),false);
   assert.equal(await page.locator('[data-v7-score]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(128, 90, 21)');
   assert.match(await page.locator('[data-match-competition-logo] img').getAttribute('src'),/int-1\/compact\.svg$/);
   await verifyMatchLogoGeometry(page);
   await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
   await page.waitForFunction(()=>document.querySelector('[data-match-competition-logo] img')?.getAttribute('src')?.endsWith('/compact-dark.svg'));
   assert.equal(await page.locator('[data-v7-score]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(229, 185, 79)');
   await verifyMatchLogoGeometry(page);
  });
  await scenario('admin-denied',{},async page=>{
   await navigate(page,'/admin');await verifyArea(page,'admin',config);
  });
  await scenario('account-authenticated',{authenticated:true},async page=>{
   await navigate(page,'/account');await page.locator('#protected[aria-busy=false]').waitFor({state:'visible'});
   assert.equal(await page.locator('#identity').textContent(),'synthetic@example.invalid');
  });
 });
 await verifyCrestRendering(browser);
 await verifyScoreboardSB23(browser);
}finally{await browser.close();}
