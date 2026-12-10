// Fixed desktop smoke, all changes; real authorization belongs to local Worker tests.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {verifyCrestRendering} from './club-crest-rendering-browser.mjs';
import {verifyCrestUniformity} from './club-crest-uniformity-browser.mjs';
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
  for(const path of ['/dashboard','/players','/clubs','/competitions','/matches','/settings']){
   await scenario('route-'+path.slice(1),{debug:true},async page=>{
    await navigate(page,path);await page.locator('#main-content').waitFor({state:'visible'});
    await page.locator('.app-brand').first().waitFor({state:'visible'});
   });
  }
 });
 await preview(false,async()=>{
  await scenario('admin-denied',{},async page=>{
   await navigate(page,'/admin');await verifyArea(page,'admin',config);
  });
  await scenario('account-authenticated',{authenticated:true},async page=>{
   await navigate(page,'/account');await page.locator('#protected[aria-busy=false]').waitFor({state:'visible'});
   assert.equal(await page.locator('#identity').textContent(),'synthetic@example.invalid');
  });
 });
 await verifyCrestRendering(browser);
 await verifyCrestUniformity(browser);
 await verifyScoreboardSB23(browser);
}finally{await browser.close();}
