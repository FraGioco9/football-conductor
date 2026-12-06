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
  await scenario('support-admin-desktop',{authenticated:true},async page=>{
   const id='00000000-0000-4000-8000-000000000001',csrf='a'.repeat(64),actor={id:'synthetic-admin',email:'synthetic@example.invalid'};
   const item={id,correspondent:'sender@example.invalid',subject:'Support test',status:'OPEN',latest_at:1796500000,version:1,read_revision:0,unread:1};
   let deny=false,reads=0,sends=0,replyState=null;
   await page.route('**/api/account/permissions',r=>r.fulfill({json:{permissions:['admin.access','admin.world.read']}}));
   await page.route('**/api/admin/inspection/access',r=>r.fulfill({json:{monitoring:true,audit:true}}));
   await page.route('**/api/admin/session',r=>r.fulfill({json:{actor,csrfToken:csrf}}));
   await page.route('**/api/admin/support',async r=>{
    const request=r.request();assert.equal(request.method(),'POST');assert.equal(request.headers()['x-csrf-token'],csrf);
    const p=request.postDataJSON();if(deny)return r.fulfill({status:403,json:{error:{code:'permission_denied'}}});
    if(p.op==='access')return r.fulfill({json:{available:true,canManage:true}});
    if(p.op==='list')return r.fulfill({json:{items:[item],nextCursor:null}});
    if(p.op==='detail')return r.fulfill({json:{conversation:item,messages:[{id,sequence:1,received_at:item.latest_at,subject:item.subject,body:'<script>literal text</script>',omitted_attachment_count:1,direction:'INBOUND'},...(sends?[{id:'00000000-0000-4000-8000-000000000002',sequence:2,received_at:item.latest_at,subject:'Re: Support test',body:'Synthetic reply',omitted_attachment_count:0,direction:'OUTBOUND'}]:[])],nextBefore:null,reply:{canReply:replyState!=='UNKNOWN',state:replyState}}});
    if(p.op==='reply'){assert.equal(p.recipient,item.correspondent);assert.equal(p.body,'Synthetic reply');sends++;replyState=sends===1?'ACCEPTED':'UNKNOWN';item.version++;return r.fulfill({json:{receiptId:p.requestId,state:replyState}})}
    if(p.op==='read'){reads++;item.unread=0;item.read_revision++;return r.fulfill({json:{ok:true,readRevision:item.read_revision}})}
    return r.fulfill({status:422,json:{}});
   });
   await navigate(page,'/admin');await page.locator('[data-support-open]').click();await page.locator('[data-support-conversation]').click();
   assert.equal(await page.locator('.support-body').textContent(),'<script>literal text</script>');
   assert.equal(await page.locator('.support-body script').count(),0);assert.equal(reads,0);
   page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Mark as read',exact:true}).click();
   await page.getByRole('button',{name:'Mark as unread',exact:true}).waitFor();assert.equal(reads,1);
   await page.locator('#support-reply-body').fill('Synthetic reply');page.once('dialog',d=>d.accept());await page.locator('[data-support-send]').click();
   await page.getByText('Accepted by provider (delivery not confirmed)',{exact:true}).waitFor();assert.equal(sends,1);
   await page.locator('#support-reply-body').fill('Synthetic reply');page.once('dialog',d=>d.accept());await page.locator('[data-support-send]').click();
   await page.locator('.support-feedback').filter({hasText:'Send pending or unconfirmed. Further replies blocked.'}).waitFor();assert.equal(sends,2);assert.equal(await page.locator('[data-support-send]').count(),0);
   deny=true;await page.locator('[data-support-refresh]').click();await page.getByText('Access denied.',{exact:true}).waitFor();assert.equal(await page.locator('.support-body').count(),0);
  });
  await scenario('account-authenticated',{authenticated:true},async page=>{
   await navigate(page,'/account');await page.locator('#protected[aria-busy=false]').waitFor({state:'visible'});
   assert.equal(await page.locator('#identity').textContent(),'synthetic@example.invalid');
  });
 });
 await verifyCrestRendering(browser);
 await verifyScoreboardSB23(browser);
}finally{await browser.close();}
