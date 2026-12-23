import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync('admin/players/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
async function open(browser,permissions,reply){
 const page=await browser.newPage({viewport:{width:1440,height:900}}),requests=[];
 await page.route('http://fc.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/admin/players')return route.fulfill({contentType:'text/html',body:html});
  if(/^\/assets\/[a-z-]+\.css$/.test(path))return route.fulfill({contentType:'text/css',body:readFileSync('.'+path,'utf8')});
  if(path==='/api/account/permissions')return route.fulfill({json:{permissions}});
  if(path==='/api/admin/session')return route.fulfill({json:{csrfToken:'synthetic'}});
  if(path==='/api/admin/players/photo'){
   requests.push(route.request().postDataJSON());
   return route.fulfill(reply(requests.length));
  }
  return route.fulfill({status:404,body:''});
 });
 await page.goto('http://fc.test/admin/players');
 for(const path of ['assets/admin-birthplace-catalog.js','assets/admin-player-replay.js','assets/admin-players.js'])await page.addScriptTag({path});
 return {page,requests,input:page.locator('[data-admin-player-photo-id]'),button:page.locator('[data-admin-player-photo-submit]'),
  feedback:page.locator('[data-admin-player-photo-feedback]')};
}

test('Admin photo request sends one player per click and explains every outcome',async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true});
 try{
  const replies=[
   {json:{playerId:2301,state:'sent'}},{json:{playerId:2301,state:'not_listening'}},{status:409,json:{error:{code:'portrait_in_progress'}}},
   {status:409,json:{error:{code:'portrait_already_exists'}}},
   {status:404,json:{error:{code:'portrait_not_found'}}},{status:503,json:{error:{code:'portrait_request_not_configured'}}},
   {status:503,json:{error:{code:'portrait_request_unavailable'}}}];
  const {page,requests,input,button,feedback}=await open(browser,['admin.access','admin.world.read','admin.world.write'],n=>replies[n-1]);
  assert(await button.isDisabled());
  for(const invalid of ['0','abc','12.5','-3']){await input.fill(invalid);assert(await button.isDisabled(),invalid);}
  await input.fill('2301');
  await page.waitForFunction(()=>!document.querySelector('[data-admin-player-photo-submit]').disabled);
  for(const [i,expected] of [/sent to ChatGPT for player #2301/,/not connected/,/already in progress/,/Player #2301 already has a photo/,/does not exist/,/not configured/,/not completed/].entries()){
   await button.click();
   await page.waitForFunction(source=>new RegExp(source).test(document.querySelector('[data-admin-player-photo-feedback]').textContent),expected.source);
   assert.equal(requests.length,i+1);
   assert.deepEqual(requests[i],{playerId:2301});
   const code=replies[i].json.error?.code;
   if(replies[i].status===409){
    await page.evaluate(()=>{document.documentElement.lang='it';});
    const message=code==='portrait_in_progress'?'La generazione di una foto è già in corso.':'Il giocatore #2301 ha già una foto.';
    await page.waitForFunction(text=>document.querySelector('[data-admin-player-photo-feedback]').textContent===text,message);
    await page.evaluate(()=>{document.documentElement.lang='en';});
    await page.waitForFunction(()=>document.querySelector('[data-admin-player-photo-submit]').textContent==='Generate photo');
   }
  }
  for(const [language,label] of [['it','Genera foto'],['de','Foto generieren'],['es','Generar foto'],['fr','Générer la photo'],['en','Generate photo']]){
   await page.evaluate(value=>{document.documentElement.lang=value;},language);
   await page.waitForFunction(value=>document.querySelector('[data-admin-player-photo-submit]').textContent===value,label);
   assert.notEqual(await feedback.textContent(),'');
  }
  await input.fill('2302');
  assert.equal(await feedback.textContent(),'');
 }finally{await browser.close();}
});

test('Admin photo request stays disabled without world write permission',async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true});
 try{
  const {page,requests,input,button}=await open(browser,['admin.access','admin.world.read'],()=>({json:{}}));
  await input.fill('2301',{force:true}).catch(()=>{});
  await page.waitForTimeout(300);
  assert(await button.isDisabled());
  assert.equal(requests.length,0);
 }finally{await browser.close();}
});
