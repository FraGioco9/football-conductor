import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync('admin/players/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
async function open(browser,permissions,reply){
 const page=await browser.newPage({viewport:{width:1440,height:900}}),requests=[],checks=[];
 await page.route('http://fc.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/admin/players')return route.fulfill({contentType:'text/html',body:html});
  if(/^\/assets\/[a-z-]+\.css$/.test(path))return route.fulfill({contentType:'text/css',body:readFileSync('.'+path,'utf8')});
  if(path==='/api/account/permissions')return route.fulfill({json:{permissions}});
  if(path==='/api/admin/session')return route.fulfill({json:{csrfToken:'synthetic'}});
  const players=[{id:2301,display_name:'Marco Rossi'},{id:2302,display_name:'Luca Bianchi'},{id:2303,display_name:'Ella Rossi'}];
  if(path==='/api/players'){
   const name=new URL(route.request().url()).searchParams.get('name')||'';
   return route.fulfill({json:{players:players.filter(row=>row.display_name.includes(name)),count:3}});
  }
  if(path==='/api/players/2301')return route.fulfill({json:{player:players[0]}});
  if(path==='/api/admin/players/photo'){
   if(route.request().postDataJSON().action==='status'){
    checks.push(requests.length);
    return route.fulfill({json:{open:checks.length===2?40:0}});
   }
   requests.push(route.request().postDataJSON());
   return route.fulfill(reply(requests.length));
  }
  return route.fulfill({status:404,body:''});
 });
 await page.goto('http://fc.test/admin/players');
 for(const path of ['assets/admin-birthplace-catalog.js','assets/admin-player-replay.js','assets/admin-players.js'])await page.addScriptTag({path});
 return {page,requests,checks,input:page.locator('[data-players-dropdown=photos]'),button:page.locator('[data-admin-player-photo-submit]'),
  feedback:page.locator('[data-admin-player-photo-feedback]')};
}

test('Admin photo request sends one player per click and explains every outcome',async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true});
 try{
  const replies=[
   {json:{playerId:2301,state:'sent'}},{json:{playerId:2301,state:'unconfirmed'}},{status:409,json:{error:{code:'portrait_in_progress'}}},
   {status:409,json:{error:{code:'portrait_already_exists'}}},{status:409,json:{error:{code:'portrait_pending_review'}}},
   {status:404,json:{error:{code:'portrait_not_found'}}},{status:503,json:{error:{code:'portrait_request_not_configured'}}},
   {status:503,json:{error:{code:'portrait_request_unavailable'}}},{status:409,json:{error:{code:'portrait_service_no_credits'}}},
   {status:503,json:{error:{code:'portrait_service_key_refused'}}},{status:503,json:{error:{code:'portrait_service_busy'}}},
   {status:409,json:{error:{code:'portrait_service_refused'}}},{status:504,body:'Gateway timeout'}];
  const {page,requests,input,button,feedback}=await open(browser,['admin.access','admin.world.read','admin.world.write'],n=>replies[n-1]);
  assert(await button.isDisabled());
  await input.getByRole('combobox').click();
  await input.getByRole('searchbox').fill('#2301');
  await input.getByRole('option',{name:'Marco Rossi #2301'}).click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('[data-admin-player-photo-submit]').disabled);
  for(const [i,expected] of [/Photo requested for player #2301/,/#2301 not confirmed/,/#2301 is already being made/,/Player #2301 already has a photo\./,/Player #2301 already has a photo waiting in Photo Review/,/does not exist/,/not configured/,/not completed/,/No CheapestImagen credits/,/key was not accepted/,/service is busy/,/refused the request for player #2301/,/#2301 not confirmed/].entries()){
   await button.click();
   await page.waitForFunction(source=>new RegExp(source).test(document.querySelector('[data-admin-player-photo-feedback]').textContent),expected.source);
   assert.equal(requests.length,i+1);
   assert.deepEqual(requests[i],{playerId:2301});
   const code=replies[i].json?.error?.code,message={portrait_in_progress:'La foto del giocatore #2301 è già in preparazione.',portrait_already_exists:'Il giocatore #2301 ha già una foto.',
     portrait_pending_review:'Il giocatore #2301 ha già una foto in attesa in Photo Review.'}[code];
   if(message){
    await page.evaluate(()=>{document.documentElement.lang='it';});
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
  await input.getByRole('combobox').click();
  await input.getByRole('option',{name:'Luca Bianchi #2302'}).click();
  assert.equal(await feedback.textContent(),'');
 }finally{await browser.close();}
});

test('Admin photo request stays disabled without world write permission',async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true});
 try{
  const {page,requests,input,button}=await open(browser,['admin.access','admin.world.read'],()=>({json:{}}));
  assert(await input.getByRole('combobox').isHidden());
  await page.waitForTimeout(300);
  assert(await button.isDisabled());
  assert.equal(requests.length,0);
 }finally{await browser.close();}
});

test('A batch skips a player whose photo already waits for review',async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch();
 try{
  const {page,input,requests,button,feedback}=await open(browser,['admin.access','admin.world.read','admin.world.write'],
   n=>n===1?{status:409,json:{error:{code:'portrait_pending_review'}}}:{json:{state:'sent'}});
  await input.getByRole('combobox').click();
  for(const name of ['Marco Rossi #2301','Luca Bianchi #2302'])await input.getByRole('option',{name}).click();
  await page.keyboard.press('Escape');
  await button.click();
  await page.waitForFunction(()=>/requested for player #2302/.test(document.querySelector('[data-admin-player-photo-feedback]').textContent)&&!document.querySelector('[data-admin-player-photo-submit]').disabled);
  assert.deepEqual(requests,[{playerId:2301},{playerId:2302}]);
  assert.match(await feedback.textContent(),/waiting in Photo Review/);
 }finally{await browser.close();}
});

test('Photo selection survives search and waits for a free slot without duplicate submissions',async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch();
 try{
  const {page,input,requests,checks,button,feedback}=await open(browser,['admin.access','admin.world.read','admin.world.write'],()=>({json:{state:'sent'}}));
  await input.getByRole('combobox').click();
  const pick=name=>input.getByRole('option',{name}).click();
  await pick('Marco Rossi #2301');
  await pick('Ella Rossi #2303');
  await pick('Ella Rossi #2303');
  await input.getByRole('searchbox').fill('Bianchi');
  await pick('Luca Bianchi #2302');
  await page.keyboard.press('Escape');
  await button.click();
  await page.waitForFunction(()=>document.querySelector('[data-admin-player-photo-feedback]').textContent.includes('Keep this page open')&&document.querySelector('[data-admin-player-photo-feedback]').textContent.includes('Photo requested'));
  assert(await button.isDisabled());
  await page.waitForFunction(()=>!document.querySelector('[data-admin-player-photo-submit]').disabled);
  assert.deepEqual(requests,[{playerId:2301},{playerId:2302}]);
  assert.deepEqual(checks,[0,1,1]);
  assert.match(await feedback.textContent(),/Marco Rossi #2301.*requested.*\nLuca Bianchi #2302.*requested/);
 }finally{await browser.close();}
});

test('Photo picker loads the next page once at the bottom, shows progress and keeps selections',async()=>{
 const {chromium}=await import('playwright');
 const browser=await chromium.launch();
 try{
  const {page,input}=await open(browser,['admin.access','admin.world.read','admin.world.write']);
  await page.addScriptTag({path:'assets/sidebar-evolution.js'});
  const offsets=[],initial=Promise.withResolvers(),pending=Promise.withResolvers();
  await page.route('**/api/players?*',async route=>{
   const offset=Number(new URL(route.request().url()).searchParams.get('offset'));
   offsets.push(offset);
   await (offset===0?initial:pending).promise;
   const players=Array.from({length:offset?1:50},(_,i)=>({id:offset+i+1,display_name:'Test Player'}));
   await route.fulfill({json:{players,count:51}});
  });
  await input.getByRole('combobox').click();
  const menu=input.getByRole('listbox'),more=menu.getByRole('button');
  const assertTextOnly=async()=>assert.deepEqual(await more.evaluate(el=>{
   const style=getComputedStyle(el);
   return [style.backgroundColor,style.backgroundImage,style.borderWidth,style.boxShadow];
  }),['rgba(0, 0, 0, 0)','none','0px','none']);
  const loadingStyle=()=>more.evaluate(el=>{
   const style=getComputedStyle(el);
   return [style.textAlign,style.color,style.font,style.padding,style.opacity];
  });
  await menu.getByRole('button',{name:'Loading...'}).waitFor({timeout:4000});
  assert(await more.isDisabled());
  await assertTextOnly();
  const firstStyle=await loadingStyle();
  assert.equal(firstStyle[0],'center');
  await input.locator('.language-menu[data-menu-placement]').waitFor({timeout:3000});
  const height=()=>menu.evaluate(el=>el.offsetHeight);
  const loadingHeight=await height();
  assert.equal(loadingHeight,200);
  initial.resolve();
  await page.waitForFunction(()=>document.querySelector('[data-players-dropdown="photos"] .language-menu').offsetHeight>200,null,{timeout:4000});
  assert(await height()<=420);
  await input.getByRole('option',{name:'Test Player #1',exact:true}).click();
  assert.equal(await more.textContent(),'Load more');
  await assertTextOnly();
  await menu.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await menu.getByRole('button',{name:'Loading...'}).waitFor({timeout:4000});
  assert(await more.isDisabled());
  await assertTextOnly();
  assert.deepEqual(await loadingStyle(),firstStyle);
  await menu.evaluate(el=>el.dispatchEvent(new Event('scroll')));
  pending.resolve();
  await input.getByRole('option',{name:'Test Player #51'}).waitFor();
  assert.deepEqual(offsets,[0,50]);
  assert(await more.isHidden());
  assert.equal(await menu.locator('[aria-selected=true]').textContent(),'Test Player #1');
  assert(await menu.evaluate(el=>el.scrollTop>0));
  await page.setViewportSize({width:390,height:640});
  await input.getByRole('combobox').scrollIntoViewIfNeeded();
  await menu.getByRole('searchbox').fill('#2301');
  await menu.getByRole('option',{name:'Marco Rossi #2301'}).waitFor({timeout:4000});
  await page.waitForFunction(()=>document.querySelector('[data-players-dropdown="photos"] .language-menu').offsetHeight===200,null,{timeout:4000});
  assert(await menu.evaluate(el=>el.getBoundingClientRect().top>=0&&el.getBoundingClientRect().bottom<=innerHeight));
 }finally{await browser.close();}
});
