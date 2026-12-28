// Club home page: the current kits drawn in the real page by the shared renderer, on a synthetic photo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';
import {defaultKits,toRender} from '../kit-editor/kit-model.mjs';

const portrait=readFileSync(new URL('./fixtures/synthetic-portrait.webp',import.meta.url));
const club=JSON.parse(readFileSync(new URL('../data/clubs.json',import.meta.url),'utf8')).find(row=>row.countryId==='IT'&&row.clubId===1);
const kits=Object.fromEntries(Object.entries(defaultKits(club)).filter(([,kit])=>kit).map(([slot,kit])=>[slot,toRender(kit)]));
const reply=changes=>({clubKey:'IT-1',league:'IT-1',kits,wearers:[7,8],...changes});

test('Club home page shows the current kits',{timeout:120000},async t=>{
 const {chromium}=await import('playwright');
 // The preview answers only on its own address: any free port is presented as that one.
 const site=createPreviewServer({devPreview:true}),preview=createServer((request,response)=>{request.headers.host='127.0.0.1:2000';site.emit('request',request,response);});
 preview.listen(0,'127.0.0.1');await once(preview,'listening');
 const base='http://127.0.0.1:'+preview.address().port,browser=await chromium.launch({headless:true});
 // One visit: the kits reply, optional browser settings, and the box once it is ready or refused.
 async function visit({answer=reply(),status=200,worker=true,width=1440}={}){
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(worker=>{if(!worker)delete window.Worker;},worker);
  await page.route('**/api/clubs/IT-1/kits',route=>route.fulfill({status,json:answer}));
  await page.route('**/assets/players/portraits/*.webp',route=>route.request().url().endsWith('/7.webp')?route.fulfill({status:404,body:''}):route.fulfill({contentType:'image/webp',body:portrait}));
  await page.goto(base+'/clubs/it/1/overview');
  const box=page.locator('.club-kits');
  return {context,page,box,errors,tab:slot=>box.locator(`[data-club-kit="${slot}"]`),
   ready:()=>box.locator('.club-kits-stage[aria-busy="false"]:not(.is-empty)').waitFor({timeout:30000}),
   // A stable summary of the drawn pixels.
   pixels:()=>box.locator('img').evaluate(image=>{const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const context=canvas.getContext('2d');context.drawImage(image,0,0);const {data}=context.getImageData(0,0,canvas.width,canvas.height);let sum=0,seen=0;for(let i=0;i<data.length;i+=4){sum=(sum*31+data[i]*65536+data[i+1]*256+data[i+2])%2147483647;seen+=data[i+3]>0;}return {sum,seen};})};
 }
 try{
  await t.test('one figure and a button for each kit the club has',async()=>{
   const {context,box,errors,tab,ready,pixels}=await visit();
   await ready();
   assert.deepEqual(await box.locator('[data-club-kit]').allTextContents(),['Home','Away','Goalkeeper']);
   assert.equal(await tab('home').getAttribute('aria-pressed'),'true');
   // The player without a photo is skipped. An ordinary image scrolls with the page; a canvas gets its own layer.
   assert.equal(await box.locator('img').count(),1);
   assert.equal(await box.locator('canvas').count(),0);
   assert.equal(await box.locator('.club-kits-stage').textContent(),'');
   assert.equal(await box.locator(':scope>p:not([class])').isVisible(),false);
   const home=await pixels();assert.ok(home.seen>1000);
   await tab('away').click();await ready();
   const away=await pixels();assert.notEqual(away.sum,home.sum);
   assert.match(await box.locator('img').getAttribute('alt'),/^Away — [^—]+$/);
   await tab('home').click();await ready();
   assert.deepEqual(await pixels(),home);
   assert.deepEqual(errors,[]);
   await context.close();
  });
  await t.test('the saved sponsor and its colour appear on the club kit',async()=>{
   const sums=[];
   for(const change of [{sponsorId:'none'},{sponsorId:'football-conductor',sponsorColor:'#FFFFFF'},{sponsorId:'football-conductor',sponsorColor:'#000000'},{sponsorId:'veerland',sponsorColor:'#FFFFFF'}]){
    const answer=reply({kits:{...kits,home:{...kits.home,...change}}});
    const {context,ready,pixels,errors}=await visit({answer});
    await ready(); sums.push((await pixels()).sum); assert.deepEqual(errors,[]); await context.close();
   }
   assert.equal(new Set(sums).size,4,'Sponsor choice and colours change the public portrait');
  });
  await t.test('a third kit is offered and the box fits a phone',async()=>{
   const {context,box,ready}=await visit({answer:reply({kits:{...kits,third:kits.away},wearers:[9]}),width:390});
   await ready();
   assert.deepEqual(await box.locator('[data-club-kit]').allTextContents(),['Home','Away','Goalkeeper','Third']);
   assert.equal(await box.evaluate(node=>node.scrollWidth>node.clientWidth),false);
   await context.close();
  });
  await t.test('the choice survives a language change',async()=>{
   const {context,page,box,tab,ready}=await visit();
   await ready();await tab('away').click();await ready();
   await page.evaluate(()=>{document.documentElement.lang='it';});
   await box.getByText('Trasferta').waitFor();
   assert.equal(await tab('away').getAttribute('aria-pressed'),'true');
   assert.equal(await box.locator('img').count(),1);
   await context.close();
  });
  await t.test('without workers the page draws the same kits',async()=>{
   const {context,ready,pixels}=await visit({worker:false});
   await ready();assert.ok((await pixels()).seen>1000);
   await context.close();
  });
  await t.test('when nothing can be shown the usual text stays',async()=>{
   for(const options of [{status:503,answer:{error:{code:'club_kits_unavailable'}}},{answer:reply({wearers:[]})}]){
    const {context,box,errors}=await visit(options),text=box.locator(':scope>p:not([class])');
    await text.waitFor({timeout:30000});
    assert.ok((await text.textContent()).trim());
    assert.equal(await box.locator('[data-club-kit]').count(),0);
    assert.deepEqual(errors,[]);
    await context.close();
   }
  });
  await t.test('leaving stops the kits read and coming back repeats it',async()=>{
   const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[],stopped=[];
   let reads=0;
   page.on('pageerror',error=>errors.push(error.message));
   page.on('requestfailed',request=>{if(request.url().endsWith('/kits'))stopped.push(request.failure().errorText);});
   // The first read never gets a reply: only leaving the page can end it.
   await page.route('**/api/clubs/IT-1/kits',route=>{if(++reads>1)return route.fulfill({json:reply({wearers:[8]})});});
   await page.route('**/assets/players/portraits/*.webp',route=>route.fulfill({contentType:'image/webp',body:portrait}));
   const first=page.waitForRequest('**/api/clubs/IT-1/kits');
   await page.goto(base+'/clubs/it/1/overview',{waitUntil:'domcontentloaded'});await first;
   const stop=page.waitForEvent('requestfailed',request=>request.url().endsWith('/kits'));
   await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));await stop;
   assert.deepEqual(stopped,['net::ERR_ABORTED']);assert.equal(reads,1);
   await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
   await page.locator('.club-kits .club-kits-stage[aria-busy="false"]:not(.is-empty)').waitFor({timeout:30000});
   assert.equal(reads,2);assert.equal(await page.locator('.club-kits img').count(),1);
   assert.deepEqual(errors,[]);
   await context.close();
  });
 }finally{await browser.close();preview.closeAllConnections();preview.close();}
});
