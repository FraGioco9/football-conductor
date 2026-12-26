// Fixed desktop smoke, all changes; real authorization belongs to local Worker tests.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdirSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {verifyCrestRendering} from './club-crest-rendering-browser.mjs';
import {verifyCrestUniformity} from './club-crest-uniformity-browser.mjs';
import {verifyScoreboardSB23} from './scoreboard-sb23-browser.mjs';
import {createPreviewServer} from './dev-standings-preview.mjs';
import {areaRoutes,verifyArea} from '../tests/ci-opt-01-browser-cases.mjs';
import {verifyUNI03BrowserSessionRecovery} from '../match-engine/tests/fixtures/uni03-browser-session-recovery.mjs';
const origin='http://app.localhost:2000';
const browser=await chromium.launch({headless:true});
const config={width:1440,theme:'light',language:'en',touch:false};
async function preview(devPreview,fn){
 const server=createPreviewServer({subdomains:true,devPreview,fixtureDatasetForTests:true});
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
// No API interception: actual Chromium -> DEV server/proxy -> local Wrangler -> disposable D1.
async function verifyRealPlayerReset(browser,contractOnly=false){
 const {mkdtemp,rm,realpath}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const {spawn}=await import('node:child_process');
 const {createServer}=await import('node:net');
 const {setTimeout:delay}=await import('node:timers/promises');
 const {openLocalDatabase}=await import('../backend/tools/operator-local.mts');
 const {seedUnifiedAdminHttp}=await import('../backend/tests/fixtures/unified-admin-http.ts');
 const {seedSignedTestTerm}=await import('../backend/tests/fixtures/signed-contracts.ts');
 const state=await mkdtemp(join(await realpath(tmpdir()),contractOnly?'fc-rc-integrated-':'fc-rp-integrated-'));
 const keys=['FC_ADMIN_API_TARGET','FC_ADMIN_API_POOL','FC_DEV_LAN','FC_DEV_OPERATOR_SOURCE'];
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 const token='8'.repeat(64),actor='rp-browser-fixture',email='rp-browser@example.invalid',now=Math.floor(Date.now()/1000);
 const retained=['world_state','player_accounts','admin_accounts','account_permissions','club_license_state','economic_accounts','economic_control','economic_transactions','economic_entries','seasons','season_calendars','player_generation_drafts'];
 const owned=['generated_players','player_signed_contracts','player_portrait_profiles','player_market_values','player_progression_state','player_career_milestones'];
 if(contractOnly)retained.push(...owned.filter(t=>t!=='player_signed_contracts'));
 const snapshot=async(db,tables)=>Object.fromEntries(await Promise.all(tables.map(async name=>[name,(await db.prepare('SELECT * FROM '+name).all()).results.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))])));
 let child,context,logs='',before,serverPort,exited;
 const stop=async()=>{if(child){if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');await exited;child=undefined}};
 try{
  const handle=await openLocalDatabase(state);
  try{
   const db=handle.db;
   await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(actor,email,'fixture-no-login',now-100).run();
   const {playerId}=await seedUnifiedAdminHttp(db,actor,email,now,token);
   const {generation}=await db.prepare('SELECT generation FROM world_state WHERE id=1').first();
   const draft='00000000-0000-4000-8000-000000000029';
   await db.prepare("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(draft,generation,0,playerId,'{}','[]',3,'rp-integrated','committed',now-100,now+100,now-50).run();
   for(const id of [1,2,3]){
    const payload={id,first_name:'First'+id,last_name:'Last'+id,display_name:'First'+id+' Last'+id,career_status:'active',initial_age:18,development_aptitude:70};
    await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,?,?,?)').bind(id,draft,generation,0,JSON.stringify(payload),now-10).run();
   }
   await seedSignedTestTerm(db,generation,1,'IT-1',0,now,'rp-browser-fixture');
   before=await snapshot(db,retained);
   assert.equal((await snapshot(db,owned)).generated_players.length,3);
  }finally{await handle.close()}
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');serverPort=probe.address().port;await new Promise(r=>probe.close(r));
  process.env.FC_ADMIN_API_TARGET='http://127.0.0.1:'+serverPort;
  process.env.FC_ADMIN_API_POOL='';process.env.FC_DEV_LAN='';delete process.env.FC_DEV_OPERATOR_SOURCE;
  child=spawn(process.execPath,[fileURLToPath(new URL('../backend/node_modules/wrangler/bin/wrangler.js',import.meta.url)),'dev','--local','--inspector-port','0','--inspector-ip','127.0.0.1','--ip','127.0.0.1','--port',String(serverPort),'--persist-to',state,'--var','PLAYER_MODE:local','--var','PLAYER_ORIGIN:'+origin,'--var','CHEAPESTIMAGEN_API_KEY:'],{cwd:fileURLToPath(new URL('../backend/',import.meta.url)),env:{...process.env,CHEAPESTIMAGEN_API_KEY:'',CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:'false',WRANGLER_SEND_METRICS:'false'},stdio:['ignore','pipe','pipe']});
  exited=once(child,'close');child.stdout.on('data',x=>{logs=(logs+String(x)).slice(-4000)});child.stderr.on('data',x=>{logs=(logs+String(x)).slice(-4000)});
  let ready=false;
  for(let i=0;i<160;i++){
   if(child.exitCode!==null||child.signalCode!==null)break;
   try{const response=await fetch(process.env.FC_ADMIN_API_TARGET+'/api/world',{signal:AbortSignal.timeout(1000)});if(response.ok){ready=true;break}}catch{}
   await delay(200);
  }
  assert.ok(ready,'Disposable Wrangler Worker did not start: '+logs);
  await preview(true,async()=>{
   context=await browser.newContext({viewport:{width:1440,height:900},locale:'en',serviceWorkers:'block'});
   await context.addCookies([{name:'fc_player_local',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);
   await context.addInitScript(()=>{localStorage.setItem('football-conductor:language','en');localStorage.setItem('football-conductor:theme','light')});
   // Block external network only; never fulfill or rewrite any request.
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   const page=await context.newPage(),mutations=[],errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/admin/'))mutations.push(new URL(request.url()).pathname)});
   await page.goto(origin+'/admin/reset',{waitUntil:'load'});
   const root=page.locator('[data-admin-inspection="reset"]'),players=root.locator('[data-inspection-scope][value="players"]'),contracts=root.locator('[data-inspection-scope][value="contracts"]'),previewButton=root.locator('[data-inspection-preview]'),confirm=root.locator('[data-inspection-copy="confirm"]'),summary=root.locator('[data-inspection-summary]');
   const idle=()=>page.waitForFunction(()=>document.querySelector('[data-admin-inspection="reset"]')?.getAttribute('aria-busy')==='false');
   const inspect=async()=>{
    const result=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/reset/preview'&&r.request().method()==='POST');
    await previewButton.click();const response=await result;assert.equal(response.status(),200);await idle();return response.json();
   };
   await root.waitFor({state:'visible'});await idle();
   if(contractOnly){
    const sporting=root.locator('[data-inspection-scope][value="sporting"]');
    await contracts.check();await sporting.check();
    assert.deepEqual((await inspect()).blockers,['contract_reset_select_contracts_only']);assert.equal(await confirm.isDisabled(),true);
    await sporting.uncheck();let data=await inspect();assert.equal(data.executable,true);assert.equal(data.counts.generated_players,3);assert.equal(data.counts.player_signed_contracts,1);
    assert.equal(await root.locator('[data-inspection-count="contracts"]').textContent(),'1');
    assert.equal(await root.locator('[data-inspection-count="players"]').textContent(),'—');
    let prompt='';page.once('dialog',async d=>{prompt=d.message();await d.dismiss()});await confirm.click();
    assert.match(prompt,/RESET CONTRACTS/);
    page.once('dialog',d=>d.accept('WRONG'));await confirm.click();
    assert.equal(mutations.filter(p=>p==='/api/admin/contracts/reset').length,0);
    const receipt=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/contracts/reset'&&r.request().method()==='POST');
    page.once('dialog',d=>d.accept('RESET CONTRACTS'));await confirm.click();
    const response=await receipt;assert.equal(response.status(),200);assert.deepEqual(await response.json(),{reset:true,deletedContracts:1});
    await summary.filter({hasText:'Test contracts deleted.'}).waitFor();await idle();
    data=await inspect();assert.equal(data.counts.generated_players,3);assert.equal(data.counts.player_signed_contracts,0);
    await page.reload({waitUntil:'load'});await idle();if(!await contracts.isChecked())await contracts.check();
    data=await inspect();assert.equal(data.counts.generated_players,3);assert.equal(data.counts.player_signed_contracts,0);
    assert.equal(mutations.filter(p=>p==='/api/admin/contracts/reset').length,1);
    assert.ok(mutations.every(p=>p==='/api/admin/contracts/reset'||p==='/api/admin/reset/preview'));
    assert.deepEqual(errors,[]);await context.close();context=undefined;return;
   }
   await players.check();await contracts.check();
   assert.deepEqual((await inspect()).blockers,['player_reset_select_players_only']);assert.equal(await confirm.isDisabled(),true);
   assert.match(await summary.textContent(),/Select Players only/);
   await contracts.uncheck();let data=await inspect();assert.equal(data.executable,true);assert.equal(data.counts.generated_players,3);assert.equal(data.counts.player_signed_contracts,1);
   assert.equal(await root.locator('[data-inspection-count="players"]').textContent(),'3');
   assert.equal(await root.locator('[data-inspection-count="contracts"]').textContent(),'1');
   page.once('dialog',d=>d.dismiss());await confirm.click();assert.equal(mutations.filter(p=>p==='/api/admin/players/reset').length,0);
   const receipt=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/players/reset'&&r.request().method()==='POST');
   page.once('dialog',d=>d.accept('RESET PLAYERS'));await confirm.click();
   const response=await receipt;assert.equal(response.status(),200);assert.deepEqual(await response.json(),{reset:true});
   await summary.filter({hasText:'Players deleted.'}).waitFor();await idle();
   data=await inspect();assert.equal(data.counts.generated_players,0);assert.equal(data.counts.player_signed_contracts,0);
   await page.reload({waitUntil:'load'});await idle();if(!await players.isChecked())await players.check();
   data=await inspect();assert.equal(data.counts.generated_players,0);assert.equal(data.counts.player_signed_contracts,0);
   assert.equal(mutations.filter(p=>p==='/api/admin/players/reset').length,1);
   assert.ok(mutations.every(p=>p==='/api/admin/players/reset'||p==='/api/admin/reset/preview'));
   assert.deepEqual(errors,[]);
   await context.close();context=undefined;
  });
  await stop();
  const after=await openLocalDatabase(state,{migrate:false,requireExisting:true});
  try{
   if(contractOnly)assert.deepEqual((await snapshot(after.db,['player_signed_contracts'])).player_signed_contracts,[]);
   else for(const rows of Object.values(await snapshot(after.db,owned)))assert.deepEqual(rows,[]);
   assert.deepEqual(await snapshot(after.db,retained),before);
   assert.deepEqual((await after.db.prepare('SELECT * FROM player_reset_permit').all()).results,[]);
  }finally{await after.close()}
  if(contractOnly)console.log('RC_BROWSER_WORKER_D1 '+JSON.stringify({realBrowser:true,realProxy:true,realWorker:true,disposableD1:true,playersBefore:3,playersAfter:3,contractsBefore:1,contractsAfter:0,retainedTables:retained.length,reloadEmpty:true,resetPosts:1,noGeneration:true}));
  else console.log('RP_BROWSER_WORKER_D1 '+JSON.stringify({realBrowser:true,realProxy:true,realWorker:true,disposableD1:true,playersBefore:3,contractsBefore:1,playersAfter:0,contractsAfter:0,retainedTables:retained.length,reloadEmpty:true,resetPosts:1,noGeneration:true}));
 }finally{
  await context?.close();await stop();
  for(const key of keys){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key]}
  await rm(state,{recursive:true,force:true});
 }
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
    if(path==='/matches'){
     await page.addInitScript(()=>{
      sessionStorage.setItem('football-conductor:standings-dev-season','6');
      sessionStorage.setItem('football-conductor:calendar-dev-world-day','56');
      sessionStorage.setItem('football-conductor:standings-dev-matchdays','33');
     });
     // The general browser lane is deliberately isolated from remote D1.
     // Exercise the real transport/projection with a bounded DEV response.
     let id=500000;
     const slots=Object.fromEntries(['IT','ENG','ES','DE','FR','PT','NL','BR'].flatMap(c=>Array.from({length:40},(_,i)=>[
      c+'-'+(i+1),Array.from({length:11},()=>({id:++id,name:'DEV Player '+id}))
     ])));
     await page.route('**/api/dev/match-players',route=>route.fulfill({json:{schemaVersion:1,source:'dev-database',generation:'dev-test-generation',revision:0,slots}}));
    }
    await navigate(page,path==='/matches'?'/matches?season=1&day=13':path);
    await page.locator('#main-content').waitFor({state:'visible'});
    await page.locator('.app-brand').first().waitFor({state:'visible'});
    if(path==='/matches'){
     const eventLink=page.locator('.md-event-player[href^="/players/"]').first();
     await eventLink.waitFor({state:'visible'});
     assert.equal(await page.locator('#md-title').textContent(),'Matches');
     assert.equal(await page.title(),'Matches — Football Conductor');
     const geometry=await page.locator('.md-row').evaluateAll(rows=>rows.map(row=>{
      const center=node=>{const r=node.getBoundingClientRect();return r.top+r.height/2};
      const score=row.querySelector('.md-score'),box=row.getBoundingClientRect(),style=getComputedStyle(row);
      const padding=[parseFloat(style.paddingTop),parseFloat(style.paddingBottom)];
      const contentTop=box.top+parseFloat(style.borderTopWidth)+padding[0],contentBottom=box.bottom-parseFloat(style.borderBottomWidth)-padding[1];
      return {teamOffsets:[...row.querySelectorAll('.md-side>.md-team')].map(team=>Math.abs(center(team)-center(score))),
       tracks:style.gridTemplateRows.trim().split(/\s+/).length,children:row.children.length,
       hasEvents:Boolean(row.querySelector('.md-events')),centerOffset:Math.abs(center(score)-(contentTop+contentBottom)/2),
       upperOffset:Math.abs(score.getBoundingClientRect().top-contentTop),
       crestSizes:[...row.querySelectorAll('.md-team>.md-logo')].map(crest=>[crest.offsetWidth,crest.offsetHeight]),
       height:box.height,padding,minHeight:parseFloat(style.minHeight),balanced:['0 – 0','—'].includes(score.textContent),compactHeight:30+padding[0]+padding[1]+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth)};
     }));
     assert.ok(geometry.length>0&&geometry.every(g=>g.teamOffsets.length===2&&g.teamOffsets.every(y=>y<1.5)),'MATCHES-02 team and score top-line alignment');
     assert.ok(geometry.every(g=>g.tracks===1&&g.children===3&&g.crestSizes.length===2&&g.crestSizes.every(s=>s.every(v=>v===30))),'MATCHES-02 one track and 30px crests');
     assert.ok(geometry.some(g=>!g.hasEvents)&&geometry.some(g=>g.hasEvents),'MATCHES-02 mixed event-free and eventful fixtures');
     assert.ok(geometry.every(g=>g.hasEvents?g.upperOffset<1.5:g.centerOffset<1.5&&Math.abs(g.height-g.compactHeight)<1.5),'MATCHES-02 compact center within padded content or eventful top line');
     assert.ok(geometry.every(g=>(g.balanced?g.padding[0]===10&&g.padding[1]===10:g.padding[0]===8&&g.padding[1]===12)&&g.minHeight===51&&g.height>=g.minHeight-.1),'MATCHES-02 desktop 51px minimum with balanced 0–0/scheduled padding');
     const eventMarkOffsets=await page.locator('.md-event').evaluateAll(events=>events.map(event=>{
      const svg=event.querySelector('.md-event-mark>svg'),shape=svg.firstElementChild,b=shape.getBBox(),matrix=shape.getScreenCTM();
      const paintedCenter=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(matrix).y;
      const labels=[...event.querySelectorAll('.md-event-player,.md-event-minute')];
      const textCenters=labels.map(e=>{const probe=document.createElement('span');probe.style.cssText='display:inline-block;width:0;height:1cap';e.append(probe);const r=probe.getBoundingClientRect();probe.remove();return (r.top+r.bottom)/2});
      const side=event.closest('.md-side'),home=side.classList.contains('md-side-home'),crest=side.querySelector('.md-team>.md-logo').getBoundingClientRect(),mark=svg.getBoundingClientRect();
      const inset=home?crest.right-mark.right:mark.left-crest.left;
      return {count:labels.length,offset:Math.max(...textCenters.map(y=>Math.abs(y-paintedCenter))),inset};
     }));
     assert.ok(eventMarkOffsets.length>0&&eventMarkOffsets.every(e=>e.count===2&&e.offset<.75&&Math.abs(e.inset-12)<1),'MATCHES-02 centre actual painted marks on the event text and inset events');
     const ballPath=readFileSync(new URL('../assets/matches-ball.svg',import.meta.url),'utf8').match(/<path[^>]*\sd="([^"]+)"/)[1];
     const goalPaths=await page.locator('.md-event-goal svg path').evaluateAll(paths=>paths.map(p=>p.getAttribute('d')));
     assert.ok(goalPaths.length>0&&goalPaths.every(d=>d===ballPath),'MATCHES-02 goal uses canonical Matches artwork');
     const dimensions=await page.locator('.md-event-mark').evaluateAll(nodes=>nodes.map(n=>{const svg=n.querySelector('svg'),r=svg.getBoundingClientRect();return [n.offsetWidth,n.offsetHeight,r.width,r.height,svg.getBBox().width]}));
     assert.ok(dimensions.length>0&&dimensions.every(([w,h,sw,sh,paint])=>w===12&&h===12&&sw===12&&sh===12&&paint>0),'MATCHES-02 actually painted 12px vector marks');
     for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.waitForFunction(theme=>{const imgs=[...document.querySelectorAll('#md-list h2>.md-logo img')];
       return imgs.length>0&&imgs.every(img=>img.getAttribute('src').endsWith(theme==='dark'?'/compact-dark.svg':'/compact.svg'));},theme);
     }
     // Both international competitions use the same canonical brand catalogue,
     // rather than the neutral scoreboard fallback.
     const intDay=await page.evaluate(async()=>{
      const source=await window.fcDevMatchLoader(),progress=source.readDebugMatchProgress(sessionStorage);
      for(let day=1;day<=56;day++){
       const ids=new Set(source.readDebugMatchDay(1,day,progress).map(f=>f.competitionId));
       if(ids.has('int-1')&&ids.has('int-2'))return day;
      }
      return null;
     });
     assert.ok(intDay);
     await navigate(page,'/matches?season=1&day='+intDay+'&country=int');
     for(const id of ['int-1','int-2']){
      await page.locator('#md-list h2>.md-logo img[src*="/assets/competitions/'+id+'/compact"]').first().waitFor({state:'visible'});
     }
     await navigate(page,'/matches?season=1&day=13');
     await eventLink.waitFor({state:'visible'});
     const href=await eventLink.getAttribute('href');
     const id=/\/players\/(\d+)$/.exec(href)?.[1];
     assert.ok(id&&Number(id)>=500001&&Number(id)<504000);
     const name=await eventLink.locator('.fc-player-full-name').textContent();
     assert.equal(name,'DEV Player '+id);
     const profile={id:Number(id),display_name:name,first_name:'DEV',last_name:'Player '+id,nationality:'ITA',
      age:21,primary_position:'CM',secondary_positions:[],height_cm:180,preferred_foot:'right',attributes:{},career_status:'active',market_value_cc:10000};
     const contract={status:'under_contract',clubKey:'IT-1',signedAt:'2026-12-01T10:00:00Z',startTick:0,endTick:56,durationSeasons:1,remainingDays:56,salaryPerSeasonCc:1000,paidThisSeasonCc:0};
     let reads=0;
     await page.route('**/api/players/'+id,route=>{reads++;return route.fulfill({status:200,headers:{'X-FC-CC-Denomination':'cc-denomination-v2'},json:{player:profile,contract}})});
     await eventLink.click();
     await page.waitForURL(url=>url.pathname==='/players/'+id&&!url.searchParams.has('debugPlayer'));
     await page.waitForFunction(name=>document.querySelector('[data-detail-name]')?.textContent===name,name);
     await page.reload({waitUntil:'domcontentloaded'});
     await page.waitForFunction(name=>document.querySelector('[data-detail-name]')?.textContent===name,name);
     assert.ok(reads>0,'normal DEV player profile route served the verified ID');
     console.log('MATCHES_02_DEV_DATABASE_PROFILE_TOP_LINE_AND_ICONS PASS');
     console.log('MATCHES_02_SINGLE_TRACK_COMPACT_ROWS_30PX_CRESTS_12PX_MARKS PASS');
     console.log('MATCHES_02_51PX_MINIMUM_8_12_PADDING_EVENT_TEXT_CENTER_ALIGNMENT PASS');
     console.log('MATCHES_02_ACTUAL_PAINTED_ICON_INSET_BALANCED_PADDING PASS');
    }
   });
  }
 });
 await preview(false,async()=>{
  for(const [name,secondary] of [['single',null],['dual','NED']]){
   await scenario('player-info-first-paint-'+name,{},async page=>{
    let release;const gate=new Promise(resolve=>{release=resolve});
    const profile={id:123,display_name:'Synthetic Player',first_name:'Synthetic',last_name:'Player',nationality:'COD',secondary_nationality:secondary,birthplace:{city:'San Cristobal de la Laguna',region:'Canarias',country:'ESP'},formationClubId:'IT-1',age:21,primary_position:'CM',secondary_positions:[],height_cm:180,preferred_foot:'right',attributes:{},career_status:'active',market_value_cc:10000};
    const contract={status:'under_contract',clubKey:'IT-1',signedAt:'2026-12-01T10:00:00Z',startTick:0,endTick:56,durationSeasons:1,remainingDays:56,salaryPerSeasonCc:1000,paidThisSeasonCc:0};
    await page.route('**/api/players/123',async route=>{
     await gate;await route.fulfill({status:200,headers:{'X-FC-CC-Denomination':'cc-denomination-v2'},json:{player:profile,contract}});
    });
    const dimensions=()=>page.locator('.app-player-detail-info-view [data-detail-value],.app-player-detail-info-view [data-career-row]:not([hidden]) [data-career-value]').evaluateAll(nodes=>nodes.map(node=>{
     const row=node.closest('.app-player-detail-info-line'),rect=row.getBoundingClientRect(),list=row.parentElement.getBoundingClientRect();
     return {key:node.dataset.detailValue||node.dataset.careerValue,height:rect.height,offset:rect.top-list.top};
    }));
    try{
     await navigate(page,'/players/123?view=info');
     await page.locator('.app-player-detail-info-view').waitFor({state:'visible'});
     await page.locator('[data-detail-value="formationClubId"] .app-skeleton-bar').waitFor({state:'visible'});
     const titleGap=locator=>locator.evaluate(panel=>panel.querySelector('dl').getBoundingClientRect().top-panel.querySelector('h2').getBoundingClientRect().bottom);
     const panelInsets=locator=>locator.evaluate(panel=>{
      const style=getComputedStyle(panel),box=panel.getBoundingClientRect();
      const heading=panel.querySelector('h2').getBoundingClientRect(),list=panel.querySelector('dl').getBoundingClientRect();
      const rows=[...panel.querySelectorAll('.app-player-detail-info-line')].filter(row=>!row.hidden&&row.getClientRects().length);
      const last=rows.at(-1).getBoundingClientRect();
      const round=n=>Math.round(n*100)/100;
      return {padding:['Top','Right','Bottom','Left'].map(side=>parseFloat(style['padding'+side])),
       edges:[heading.top-box.top-parseFloat(style.borderTopWidth),box.right-list.right-parseFloat(style.borderRightWidth),box.bottom-last.bottom-parseFloat(style.borderBottomWidth),list.left-box.left-parseFloat(style.borderLeftWidth)].map(round),
       lastRowHeight:last.height};
     });
     const infoPanel=page.locator('.app-player-detail-info-view');
     const expectedInsets={padding:[24,24,12,24],edges:[24,24,12,24],lastRowHeight:48};
     const beforeInsets=await panelInsets(infoPanel);
     assert.deepEqual(beforeInsets,expectedInsets,'approved panel insets on first paint');
     const beforeGap=await titleGap(infoPanel);
     assert.equal(beforeGap,8);
     const before=await dimensions();
     assert.equal(before.length,7);
     assert.ok(before.every(row=>row.height===48),JSON.stringify(before));
     release();
     await page.locator('[data-detail-value="nationality"] .app-player-detail-country').first().waitFor({state:'visible'});
     await page.locator('[data-detail-value="formationClubId"] a').waitFor({state:'visible'});
     await page.locator('.app-player-detail-info-view img').evaluateAll(async images=>{await Promise.all(images.map(img=>img.decode()));});
     const after=await dimensions();
     assert.equal(await titleGap(infoPanel),beforeGap,'Info heading gap must survive loading');
     assert.deepEqual(await panelInsets(infoPanel),beforeInsets,'Info panel bottom and side insets must survive loading');
     assert.deepEqual(after,before,'Info row heights and relative offsets must survive loading');
     assert.equal(await page.locator('[data-detail-value="nationality"] .app-player-detail-country').count(),secondary?2:1);
     assert.match(await page.locator('[data-detail-value="birthplace"]').textContent(),/San Cristobal de la Laguna/);
     const crestSize=locator=>locator.evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}));
     const youthCrest=page.locator('[data-detail-value="formationClubId"] .app-player-contract-crest');
     const youthSize=await crestSize(youthCrest);
     assert.deepEqual(youthSize,{width:24,height:24});
     await page.locator('[data-detail-view="contract"]').click();
     const contractCrest=page.locator('[data-contract-value="club"] .app-player-contract-crest');
     await contractCrest.waitFor({state:'visible'});
     const contractSize=await crestSize(contractCrest);
     const contractPanels=page.locator('.app-player-contract-grid>.app-panel');
     assert.equal(await contractPanels.count(),2);
     const contractInsets=[];
     for(const contractPanel of await contractPanels.all()){
      const insets=await panelInsets(contractPanel);
      assert.equal(await page.locator('[data-contract-value="agent"]').count(),0);
      assert.deepEqual(insets,beforeInsets,'Contract and Salary panels must match all Info insets');
      contractInsets.push(insets);
     }
     const contractGap=await titleGap(contractPanels.first());
     assert.equal(contractGap,beforeGap,'Info and Contract title-to-table gap must match');
     const contractHeight=await page.locator('[data-contract-value="club"]').evaluate(el=>el.closest('.app-player-detail-info-line').getBoundingClientRect().height);
     assert.deepEqual(youthSize,contractSize);
     assert.ok(after.every(row=>row.height===contractHeight),JSON.stringify({after,contractHeight}));
     console.log('PLAYER_INFO_FIRST_PAINT '+JSON.stringify({name,before,after,contractHeight,youthSize,contractSize,beforeGap,contractGap,beforeInsets,contractInsets}));
    }finally{release()}
   });
  }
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
  await scenario('reset-players-desktop',{authenticated:true},async page=>{
   const csrf='a'.repeat(64),actor={id:'synthetic-admin',email:'synthetic@example.invalid'};
   const world={schemaVersion:1,generation:'00000000-0000-4000-8000-000000000001',revision:0,seasonNumber:0,day:0,phase:'unstarted'};
   let players=3,contracts=1,posts=0,blocked=true,enabled=true,otherPosts=0;
   await page.route('**/api/account/permissions',r=>r.fulfill({json:{permissions:['admin.access','admin.world.read','admin.world.write']}}));
   await page.route('**/api/admin/inspection/access',r=>r.fulfill({json:{reset:true,monitoring:true,audit:true,economy:true}}));
   await page.route('**/api/admin/session',r=>r.fulfill({json:{actor,csrfToken:csrf}}));
   await page.route('**/api/admin/world',r=>r.fulfill({json:{world}}));
   await page.route('**/api/world',r=>r.fulfill({json:{world}}));
   await page.route('**/api/admin/reset/options',r=>r.fulfill({json:{scopes:['sporting','players','contracts','economy'],mode:'sporting_and_players',executable:true}}));
   await page.route('**/api/admin/reset/preview',r=>{
    assert.equal(r.request().method(),'POST');assert.equal(r.request().headers()['x-csrf-token'],csrf);
    const {scopes}=r.request().postDataJSON(),executable=enabled&&scopes.length===1&&scopes[0]==='players';
    return r.fulfill({json:{world,scopes,counts:{generated_players:players,player_portrait_profiles:0,player_market_values:players,player_generation_drafts:1,player_signed_contracts:contracts},executable,confirmation:executable?'RESET PLAYERS':null,blockers:executable?[]:[scopes.length!==1?'player_reset_select_players_only':'player_reset_migration_0065_missing']}});
   });
   await page.route('**/api/admin/world/reset',r=>{otherPosts++;return r.fulfill({status:403,json:{}})});
   await page.route('**/api/admin/players/reset',r=>{
    posts++;assert.equal(r.request().method(),'POST');assert.equal(r.request().headers()['x-csrf-token'],csrf);
    assert.deepEqual(r.request().postDataJSON(),{confirmation:'RESET PLAYERS'});
    if(blocked)return r.fulfill({status:409,json:{error:{code:'player_reset_blocked'}}});
    players=0;contracts=0;return r.fulfill({json:{reset:true}});
   });
   await navigate(page,'/admin/reset');
   const root=page.locator('[data-admin-inspection="reset"]'),select=page.locator('[data-inspection-scope][value="players"]'),sporting=page.locator('[data-inspection-scope][value="sporting"]'),preview=page.locator('[data-inspection-preview]'),confirm=page.locator('[data-inspection-copy="confirm"]'),summary=page.locator('[data-inspection-summary]');
   const idle=()=>page.waitForFunction(()=>document.querySelector('[data-admin-inspection="reset"]')?.getAttribute('aria-busy')==='false');
   const inspect=async()=>{await preview.click();await idle()};
   await root.waitFor({state:'visible'});await idle();
   assert.equal(await confirm.isDisabled(),true);assert.equal(await preview.isDisabled(),true);
   await select.check();await sporting.check();await inspect();assert.equal(await confirm.isDisabled(),true);
   assert.match(await summary.textContent(),/Select Players only/);
   await sporting.uncheck();enabled=false;await inspect();assert.equal(await confirm.isDisabled(),true);
   assert.match(await summary.textContent(),/migration 0065 is missing/);
   enabled=true;await inspect();assert.equal(await confirm.isEnabled(),true);
   assert.equal(await page.locator('[data-inspection-count="players"]').textContent(),'3');
   assert.equal(await page.locator('[data-inspection-count="contracts"]').textContent(),'1');
   let prompt='';
   page.once('dialog',async d=>{prompt=d.message();await d.dismiss()});await confirm.click();
   assert.match(prompt,/Players: 3 · Contracts: 1/);assert.match(prompt,/RESET PLAYERS/);assert.equal(posts,0);
   page.once('dialog',d=>d.accept('WRONG'));await confirm.click();assert.equal(posts,0);
   page.once('dialog',d=>d.accept('RESET PLAYERS'));await confirm.click();
   await summary.filter({hasText:'Player reset blocked by protected records.'}).waitFor();await idle();
   assert.equal(posts,1);assert.equal(players,3);assert.equal(contracts,1);assert.equal(await confirm.isDisabled(),true);
   blocked=false;await inspect();
   await page.evaluate(()=>{window.__rpInvalidations=0;window.addEventListener('fc:world-invalidated',()=>window.__rpInvalidations++)});
   page.once('dialog',d=>d.accept('RESET PLAYERS'));await confirm.click();
   await summary.filter({hasText:'Players deleted.'}).waitFor();await idle();
   assert.equal(posts,2);assert.equal(otherPosts,0);assert.equal(await confirm.isDisabled(),true);
   assert.ok(await page.evaluate(()=>window.__rpInvalidations>=1));
   await inspect();
   page.once('dialog',async d=>{prompt=d.message();await d.dismiss()});await confirm.click();
   assert.match(prompt,/Players: 0 · Contracts: 0/);assert.equal(posts,2);
   console.log('RP_DESKTOP_RESET '+JSON.stringify({viewport:1440,mixedScopeBlocked:true,previewOnlyBlocked:true,cancel:true,wrongConfirmation:true,protected409:true,success:true,emptyPreview:true,resetPosts:posts,sportingPosts:otherPosts,syntheticApi:true}));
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
  // Real desktop Chromium, exclusively synthetic routed Support responses.
  for(const mode of ['no-grant','approve','revoke','session-change','stale-version','expire','cancel','navigate','invalidate','hidden','inflight','byte-overflow','byte-collection']){
   await scenario('support-export-'+mode,{authenticated:true},async page=>{
    const id='00000000-0000-4000-8000-000000000011',otherId='00000000-0000-4000-8000-000000000012',evidence='00000000-0000-4000-8000-000000000013',csrf='a'.repeat(64),actor={id:'synthetic-admin',email:'synthetic@example.invalid'};
    const item={id,correspondent:'sender@example.invalid',subject:'Synthetic review',status:'OPEN',latest_at:1796500000,version:4,read_revision:0,unread:1},other={...item,id:otherId,subject:'Other synthetic case'};
    let prepares=0,executes=0,deny=false,release,started=false;
    const pending=new Promise(resolve=>{release=resolve});
    const marker='<script>synthetic review literal</script>';
    const row={direction:'INBOUND',state:'RECEIVED',subject:'Synthetic',body:mode==='byte-collection'?marker+'é'.repeat(65500):marker,eventAt:item.latest_at,omittedAttachmentCount:1};
    const twoPages=['approve','revoke','session-change','stale-version','inflight'].includes(mode);
    await page.route('**/api/account/permissions',r=>r.fulfill({json:{permissions:['admin.access','admin.world.read']}}));
    await page.route('**/api/admin/inspection/access',r=>r.fulfill({json:{monitoring:true,audit:true}}));
    await page.route('**/api/admin/session',r=>r.fulfill({json:{actor,csrfToken:csrf}}));
    await page.route('**/api/admin/support',async r=>{
     const request=r.request();assert.equal(request.method(),'POST');assert.equal(request.headers()['x-csrf-token'],csrf);
     const p=request.postDataJSON();
     if(p.op==='access')return r.fulfill({json:{available:true,canManage:true}});
     if(p.op==='list')return r.fulfill({json:{items:[item,other],nextCursor:null}});
     if(p.op==='detail')return r.fulfill({json:{conversation:p.id===otherId?other:item,messages:[],nextBefore:null,reply:{canReply:false,state:null},privacy:{canExport:mode!=='no-grant'}}});
     assert.ok(['sensitive_prepare','sensitive_execute'].includes(p.op),'No delivery or unrelated operation');
     assert.deepEqual(p.command,{operation:'EXPORT_PAGE',id,version:4,evidenceRef:evidence,offset:p.command.offset});
     assert.ok(mode==='byte-collection'?Number.isSafeInteger(p.command.offset)&&p.command.offset>=0&&p.command.offset<=63&&p.command.offset%3===0:[0,3].includes(p.command.offset));
     if(p.op==='sensitive_prepare'){
      prepares++;
      if(deny)return r.fulfill({status:403,json:{}});
      return r.fulfill({json:{confirmationId:evidence,expiresAt:Math.floor(Date.now()/1000)+300,remainingSeconds:mode==='expire'?5:300,reviewScope:(mode==='session-change'&&prepares>1?'b':'a').repeat(64)}});
     }
     executes++;
     if(mode==='stale-version'&&executes===2)return r.fulfill({status:409,json:{}});
     if(mode==='inflight'&&executes===2){started=true;await pending;try{return await r.fulfill({json:{}})}catch{return}}
     assert.equal(p.confirmationId,evidence);
     const offset=p.command.offset,more=mode==='byte-collection'||twoPages&&offset===0;
     return r.fulfill({json:{ok:true,reviewRequired:true,conversationId:id,version:4,conversation:{correspondent:item.correspondent,subject:item.subject,status:item.status},offset,items:more?[row,row,row]:[row],nextOffset:more?offset+3:null,scopeLimitReached:false}});
    });
    try{
     await navigate(page,'/admin');await page.locator('[data-support-open]').click();await page.locator('[data-support-conversation="'+id+'"]').click();
     const open=page.getByRole('button',{name:'Export conversation',exact:true});
     await page.locator('[data-support-detail] h3').waitFor();
     if(mode==='no-grant'){assert.equal(await open.count(),0);assert.equal(prepares,0);return}
     await open.click();
     const panel=page.locator('[data-support-export-review]'),text=panel.locator('#support-export-text'),next=panel.getByRole('button',{name:'Prepare next page',exact:true}),approve=panel.getByRole('button',{name:'Confirm review',exact:true});
     await panel.waitFor();assert.equal(await next.isDisabled(),true);
     await panel.locator('#support-export-evidence').fill(evidence);await panel.locator('input[type=checkbox]').first().check();
     page.once('dialog',d=>mode==='cancel'?d.dismiss():d.accept());
     await next.click();
     if(mode==='cancel'){await panel.waitFor({state:'detached'});assert.equal(executes,0);return}
     await page.waitForFunction(()=>document.querySelector('#support-export-text')?.value.includes('synthetic review literal'));
     await page.waitForFunction(()=>document.querySelector('[data-support-workspace]')?.getAttribute('aria-busy')==='false');
     const handle=await text.elementHandle();assert.ok(handle);
     assert.equal(await panel.locator('script').count(),0);
     assert.equal(await approve.isDisabled(),true);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
     if(mode==='expire'){await panel.waitFor({state:'detached',timeout:8000});assert.equal(await handle.evaluate(e=>e.value),'');return}
     if(mode==='navigate'){await page.locator('[data-support-conversation="'+otherId+'"]').click();await panel.waitFor({state:'detached'});assert.equal(await handle.evaluate(e=>e.value),'');return}
     if(mode==='invalidate'){await page.evaluate(()=>dispatchEvent(new Event('fc:inbox-session-invalidated')));await panel.waitFor({state:'detached'});assert.equal(await handle.evaluate(e=>e.value),'');return}
     if(mode==='hidden'){
      await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});
      await panel.waitFor({state:'detached'});assert.equal(await handle.evaluate(e=>e.value),'');return
     }
     if(mode==='byte-collection'){
      // 21 accepted synthetic pages fit; page 22 exceeds the aggregate cap.
      for(let i=1;i<22;i++){
       assert.equal(await next.isEnabled(),true);
       page.once('dialog',d=>d.accept());await next.click();
       await page.waitForFunction(()=>document.querySelector('[data-support-workspace]')?.getAttribute('aria-busy')==='false');
      }
      assert.equal(executes,22);assert.equal(await approve.isDisabled(),true);assert.equal(await next.isDisabled(),true);
      assert.match(await panel.innerText(),/8 MiB/);
      const bytes=await text.evaluate(e=>new TextEncoder().encode(e.value).length);
      assert.ok(bytes>8*1024*1024-3*131072&&bytes<=8*1024*1024,'The oversized last page is not retained');
      return
     }
     if(mode==='byte-overflow'){
      await text.evaluate(e=>{e.value='é'.repeat(4*1024*1024+1);e.dispatchEvent(new Event('input',{bubbles:true}))});
      assert.equal(await text.inputValue(),'');assert.equal(await approve.isDisabled(),true);assert.equal(await next.isDisabled(),true);
      assert.match(await panel.innerText(),/8 MiB/);return
     }
     if(mode==='revoke')deny=true;
     if(['approve','stale-version','inflight'].includes(mode))page.once('dialog',d=>d.accept());
     await next.click();
     if(mode==='inflight'){
      // Invalidate while the mocked response is still pending.
      for(let i=0;i<100&&!started;i++)await page.waitForTimeout(20);
      assert.equal(started,true);await page.evaluate(()=>dispatchEvent(new Event('fc:inbox-session-invalidated')));release();
     }
     if(mode!=='approve'){
      await panel.waitFor({state:'detached'});assert.equal(await handle.evaluate(e=>e.value),'');
      assert.equal(executes,['stale-version','inflight'].includes(mode)?2:1);return
     }
     await page.waitForFunction(()=>{const e=document.querySelector('#support-export-text');return e&&!e.readOnly});
     await page.waitForFunction(()=>document.querySelector('[data-support-workspace]')?.getAttribute('aria-busy')==='false');
     assert.equal(executes,2);assert.equal(await approve.isDisabled(),true);
     await text.fill('Redacted synthetic text');
     await panel.locator('input[type=checkbox]').last().check();assert.equal(await approve.isEnabled(),true);
     await text.fill('Reviewed synthetic text');assert.equal(await approve.isDisabled(),true);
     await panel.locator('input[type=checkbox]').last().check();await approve.click();
     await panel.getByText('Review complete in memory; delivery is disabled.',{exact:true}).waitFor();
     assert.equal(prepares,3);assert.equal(executes,2);assert.equal(await text.inputValue(),'Reviewed synthetic text');assert.equal(await text.evaluate(e=>e.readOnly),true);
     assert.equal(await panel.locator('a[download]').count(),0);
     const stored=await page.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage),location.href]));
     assert.ok(!stored.includes('Reviewed synthetic text')&&!stored.includes('synthetic review literal')&&!stored.includes(evidence));
     await panel.getByRole('button',{name:'Close review',exact:true}).click();
     await panel.waitFor({state:'detached'});assert.equal(await handle.evaluate(e=>e.value),'');
    }finally{release()}
   });
  }
  // RF-03: C1 against old V0 responses and reader-compatible responses, without
  // a real Worker mutation. Actual DOM/history/permission/CSRF paths are exercised.
  await scenario('RF03_BROWSER_REPLAY_HISTORY',{authenticated:true},async page=>{
   const csrf='fixture-csrf',idFor=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
   let id=idFor(0);
   const candidate={preview_id:'trial-0001',display_name:'Luca Rossi',nationality:'ITA',age:18,initial_age:18,primary_position:'ST',secondary_positions:[],preferred_foot:'right',height_cm:180,attributes:{shooting:70},market_value_cc:1000};
   let mode='old',committed=false,previewCalls=[],draftReads=0,commitCalls=0,seedCounter=0;
   let options={count:1,primaryNationality:'ITA',seed:'historical-seed',birthplaceEnabled:true};
   const effectiveSeed=()=>options.seed;
   const pending=()=>{const {seed,birthplaceEnabled,...replayOptions}=options;return {version:1,seedMode:'undetermined',replayOptions,seedCandidate:seed};};
   await page.route('**/api/account/permissions',r=>r.fulfill({json:{permissions:['admin.access','admin.world.read','admin.world.write']}}));
   await page.route('**/api/admin/session',r=>r.fulfill({json:{actor:{id:'fixture-admin'},csrfToken:csrf}}));
   await page.route('**/api/admin/players/preview',async r=>{
    assert.equal(r.request().method(),'POST');
    assert.equal(r.request().headers()['x-fc-player-replay-version'],'1');
    assert.equal(r.request().headers()['x-csrf-token'],csrf);
    const payload=r.request().postDataJSON();assert.deepEqual(Object.keys(payload),['options']);
    const requested=payload.options;previewCalls.push(requested);
    for(const key of ['_fcReplay','birthplaceEnabled','replay','seedMode','seedCandidate','replayOptions'])assert.equal(Object.hasOwn(requested,key),false,key);
    if(mode==='upgrade-preview')return r.fulfill({status:409,json:{error:{code:'players_replay_upgrade_required'}}});
    if(mode==='freeze-preview')return r.fulfill({status:503,json:{error:{code:'players_replay_temporarily_unavailable'}}});
    id=idFor(previewCalls.length);
    options={...requested,birthplaceEnabled:true,seed:requested.seed??'fresh-'+(++seedCounter)};committed=false;
    const result={draftId:id,summary:{count:1,seed:effectiveSeed(),countries:{ITA:1}},candidates:[candidate]};
    if(mode==='reader')result.replay={version:1,seedMode:Object.hasOwn(requested,'seed')?'manual':'automatic',replayOptions:requested};
    return r.fulfill({headers:{'x-rf03-fixture-draft-id':result.draftId},json:result});
   });
   await page.route('**/api/admin/players/draft',async r=>{
    assert.equal(r.request().method(),'POST');
    draftReads++;
    assert.equal(r.request().headers()['x-fc-player-replay-version'],'1');
    assert.equal(r.request().headers()['x-csrf-token'],csrf);
    assert.deepEqual(r.request().postDataJSON(),{draftId:id});
    if(mode==='upgrade-draft')return r.fulfill({status:409,json:{error:{code:'players_replay_upgrade_required'}}});
    const result={ccDenomination:'cc-denomination-v2',draftId:id,status:committed?'committed':'preview',summary:{count:1,seed:effectiveSeed(),countries:{ITA:1}},options,candidates:[candidate]};
    if(mode==='reader')result.replay=pending();
    if(mode==='known-auto')result.replay={version:1,seedMode:'automatic',replayOptions:pending().replayOptions};
    if(mode==='blocked')result.replay={version:99,seedMode:'manual',replayOptions:{count:1,seed:effectiveSeed()}};
    if(mode==='raw-metadata')result.options={...options,_fcReplay:{version:1,seedMode:'manual'}};
    return r.fulfill({json:result});
   });
   await page.route('**/api/admin/players/commit',r=>{
    assert.equal(r.request().headers()['x-fc-player-replay-version'],undefined);
    assert.equal(r.request().headers()['x-csrf-token'],csrf);
    assert.deepEqual(r.request().postDataJSON(),{draftId:id,confirmation:'GENERATE PLAYERS'});
    commitCalls++;committed=true;return r.fulfill({json:{batchId:id,count:1,alreadyCommitted:false}});
   });
   const generator='/admin/players',previewPath=()=>generator+'/preview?draftId='+id;
   const previewButton=page.locator('[data-admin-players-preview]'),regen=page.locator('[data-admin-preview-regenerate]'),seedField=page.locator('[data-players-option="seed"]');
   const choiceButton=page.locator('[data-admin-replay-choose]'),dialog=page.locator('[data-player-replay-choice]');
   const waitGenerator=async()=>{await page.waitForURL(u=>u.pathname===generator);await seedField.waitFor({state:'visible'});};
   const waitPreview=async()=>{await page.waitForURL(u=>u.pathname===generator+'/preview'&&u.searchParams.get('draftId')===id);await page.locator('[data-admin-preview-rows] tr:not(.app-players-loading-row) a').first().waitFor({state:'visible'});};
   // Observe the actual HTTP response and the new server-issued draft ID, not
   // arbitrary navigation events (including same-document history changes).
   const regenerateAndWait=async action=>{
    const previous=id,expected=idFor(previewCalls.length+1),previousReads=draftReads;
    // Chromium can discard a response body as soon as the consuming page navigates.
    // Verify the HTTP status and fixture ID header, then independently require the
    // browser to use the JSON draftId in its new URL and actual detail POST.
    const [response,detailRequest]=await Promise.all([
     page.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/players/preview'&&r.request().method()==='POST'),
     page.waitForRequest(r=>new URL(r.url()).pathname==='/api/admin/players/draft'&&r.method()==='POST'&&r.postDataJSON()?.draftId===expected),
     action()
    ]);
    assert.equal(response.status(),200);assert.equal(response.headers()['x-rf03-fixture-draft-id'],expected);
    assert.deepEqual(detailRequest.postDataJSON(),{draftId:expected});
    assert.notEqual(expected,previous);assert.equal(id,expected);
    await waitPreview();assert.ok(draftReads>previousReads);
   };
   const waitEnabled=async selector=>page.waitForFunction(s=>{const el=document.querySelector(s);return el&&!el.disabled;},selector);
   await navigate(page,generator);await waitGenerator();
   await page.locator('[data-players-option="count"]').fill('1');await seedField.fill('manual-first');
   await page.evaluate(()=>history.replaceState({...history.state,rf03Unrelated:{page:3}},''));
   await previewButton.click();await waitPreview();
   assert.equal(previewCalls.length,1);assert.equal(previewCalls[0].seed,'manual-first');
   // Normal browser history return restores the known local request intent.
   await page.goBack();await waitGenerator();await waitEnabled('[data-admin-players-preview]');
   assert.equal(await seedField.inputValue(),'manual-first');
   assert.equal(await page.evaluate(()=>history.state?.rf03Unrelated?.page),3);
   assert.equal(await page.evaluate(()=>Object.hasOwn(history.state||{},'fcAdminGeneratorReplay')),false);
   assert.equal(previewCalls.length,1);
   // Direct entry has no trusted request intent. The old server row is ambiguous.
   await navigate(page,previewPath());await waitPreview();
   await page.evaluate(()=>history.replaceState({...history.state,rf03Unrelated:{page:4}},''));
   await page.locator('[data-admin-preview-back]').click();await waitGenerator();await choiceButton.waitFor({state:'visible'});
   assert.equal(await previewButton.isDisabled(),true);
   assert.equal(await seedField.inputValue(),'manual-first');
   assert.equal(await page.evaluate(()=>history.state?.fcAdminGeneratorReplay?.seedMode),'undetermined');
   assert.equal(await page.evaluate(()=>history.state?.rf03Unrelated?.page),4);
   assert.equal(previewCalls.length,1);
   await page.reload();await waitGenerator();await choiceButton.waitFor({state:'visible'});
   assert.equal(await previewButton.isDisabled(),true);
   await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
   await waitEnabled('[data-admin-replay-choose]');
   assert.equal(await previewButton.isDisabled(),true);assert.equal(previewCalls.length,1);
   await choiceButton.click();await dialog.waitFor();
   assert.equal(await dialog.locator('input').inputValue(),'manual-first');
   await dialog.locator('[data-player-replay-mode="cancel"]').click();await dialog.waitFor({state:'detached'});
   assert.equal(await previewButton.isDisabled(),true);assert.equal(previewCalls.length,1);
   assert.equal(await page.evaluate(()=>history.state?.fcAdminGeneratorReplay?.seedMode),'undetermined');
   await choiceButton.click();await dialog.waitFor();
   await dialog.locator('input').fill('  auto  ');
   await dialog.locator('[data-player-replay-mode="manual"]').click();await dialog.waitFor({state:'detached'});
   await waitEnabled('[data-admin-players-preview]');assert.equal(await seedField.inputValue(),'  auto  ');
   assert.equal(await page.evaluate(()=>Object.hasOwn(history.state||{},'fcAdminGeneratorReplay')),false);
   assert.equal(await page.evaluate(()=>history.state?.rf03Unrelated?.page),4);
   assert.equal(previewCalls.length,1);
   mode='reader';await previewButton.click();await waitPreview();assert.equal(previewCalls.length,2);
   assert.equal(previewCalls[1].seed,'  auto  ');
   // Regenerate from a V0 draft must also obtain explicit intent, and Cancel is inert.
   await regen.click();await dialog.waitFor();
   assert.equal(await dialog.locator('input').inputValue(),'  auto  ');
   await dialog.locator('[data-player-replay-mode="cancel"]').click();await dialog.waitFor({state:'detached'});
   assert.equal(previewCalls.length,2);
   await regen.click();await dialog.waitFor();
   await regenerateAndWait(()=>dialog.locator('[data-player-replay-mode="automatic"]').click());
   assert.equal(previewCalls.length,3);assert.equal(Object.hasOwn(previewCalls[2],'seed'),false);
   // Reader-first response is accepted, known auto never pins the effective seed.
   mode='known-auto';await page.reload();await waitPreview();
   await regenerateAndWait(()=>regen.click());
   assert.equal(previewCalls.length,4);assert.equal(Object.hasOwn(previewCalls[3],'seed'),false);
   assert.equal(await dialog.count(),0);
   // Unknown V1 (even alongside valid V0 options) blocks replay, not valid commit.
   mode='blocked';await page.reload();await waitPreview();
   assert.equal(await regen.isDisabled(),true);assert.equal(await page.locator('[data-admin-players-commit]').isEnabled(),true);
   await page.locator('[data-admin-players-commit]').click();
   await page.locator('[data-admin-players-confirmation]').fill('GENERATE PLAYERS');
   await page.locator('[data-admin-preview-confirm-action]').click();
   await page.locator('[data-admin-players-commit-status]').waitFor({state:'visible'});
   assert.equal(commitCalls,1);assert.equal(previewCalls.length,4);
   mode='raw-metadata';await page.reload();await waitPreview();assert.equal(await regen.isDisabled(),true);
   mode='upgrade-draft';await page.reload();
   await page.getByText('Update required. Reload this page before generating again.',{exact:true}).waitFor();
   assert.equal(await regen.isDisabled(),true);assert.equal(previewCalls.length,4);
   // A gated response on Preview is never retried; form and explicit choice remain intact.
   mode='upgrade-preview';await navigate(page,generator);await waitGenerator();
   await page.locator('[data-players-option="count"]').fill('1');await seedField.fill('upgrade-seed');await previewButton.click();
   await page.getByText('Update required. Reload this page before generating again.',{exact:true}).waitFor();
   assert.equal(await previewButton.isDisabled(),true);assert.equal(await seedField.inputValue(),'upgrade-seed');assert.equal(previewCalls.length,5);
   assert.ok(draftReads>=5);
   console.log('RF03_BROWSER_HISTORY_MIXED PASS');
   // RF-04: actual C1 UI, synthetic R1 wire response. The real server is tested separately.
   mode='freeze-preview';await navigate(page,generator);await waitGenerator();
   await page.locator('[data-players-option="count"]').fill('1');await seedField.fill('freeze-seed');
   const beforeFreeze=previewCalls.length;await previewButton.click();
   await page.getByText('Generation is temporarily unavailable. Reload when service is restored.',{exact:true}).waitFor();
   assert.equal(await previewButton.isDisabled(),true);assert.equal(await seedField.inputValue(),'freeze-seed');
   assert.equal(previewCalls.length,beforeFreeze+1);
   await page.reload();await waitGenerator();await waitEnabled('[data-admin-players-preview]');
   assert.equal(await seedField.inputValue(),'freeze-seed');assert.equal(previewCalls.length,beforeFreeze+1);
   // New isolated fixture draft, distinct from the committed RF-03 example.
   id=idFor(900);committed=false;options={count:1,seed:'historical-freeze-seed',birthplaceEnabled:true};
   await navigate(page,previewPath());await waitPreview();await regen.click();await dialog.waitFor();
   await dialog.locator('[data-player-replay-mode="cancel"]').click();await dialog.waitFor({state:'detached'});
   assert.equal(previewCalls.length,beforeFreeze+1);
   await regen.click();await dialog.waitFor();await dialog.locator('input').fill('  replay-freeze  ');
   await dialog.locator('[data-player-replay-mode="manual"]').click();await dialog.waitFor({state:'detached'});
   await page.getByText('Generation is temporarily unavailable. Reload when service is restored.',{exact:true}).waitFor();
   assert.equal(await regen.isDisabled(),true);assert.equal(previewCalls.length,beforeFreeze+2);
   assert.equal(previewCalls.at(-1).seed,'  replay-freeze  ');
   assert.equal(await page.evaluate(()=>history.state?.fcAdminGeneratorReplay?.replayOptions?.seed),'  replay-freeze  ');
   assert.equal(await page.locator('[data-admin-players-commit]').isEnabled(),true);
   await page.reload();await waitPreview();assert.equal(previewCalls.length,beforeFreeze+2);
   await page.locator('[data-admin-players-commit]').click();
   await page.locator('[data-admin-players-confirmation]').fill('GENERATE PLAYERS');
   await page.locator('[data-admin-preview-confirm-action]').click();
   await page.locator('[data-admin-players-commit-status]').waitFor({state:'visible'});
   assert.equal(commitCalls,2);assert.equal(previewCalls.length,beforeFreeze+2);
   console.log('RF04_BROWSER_FREEZE PASS');
  });
  await scenario('account-authenticated',{authenticated:true},async page=>{
   await navigate(page,'/account');await page.locator('#protected[aria-busy=false]').waitFor({state:'visible'});
   assert.equal(await page.locator('#identity').textContent(),'synthetic@example.invalid');
  });
 });
 // Real local DEV route; use the same fail-closed witness as the historical
 // Chrome suite, without adding a browser suite to the engine schedule.
 await preview(true,async()=>{
  await scenario('uni03-session-recovery',{},async page=>{
   const modern=await page.goto(origin+'/dev/match-engine',{waitUntil:'domcontentloaded'});
   assert.equal(modern?.status(),200);
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Ready'&&
    document.querySelectorAll('#preset-options [role=option][data-value]').length===50&&
    !document.querySelector('.me-main-panel').hasAttribute('data-loading'));
   const recovery=await verifyUNI03BrowserSessionRecovery(expression=>page.evaluate(expression));
   // The retired Archive URL has no separate mode: it is the same LAB.
   const retired=await page.goto(origin+'/dev/match-engine?lab=archive',{waitUntil:'domcontentloaded'});
   assert.equal(retired?.status(),200);
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Ready'&&
    document.querySelectorAll('#preset-options [role=option][data-value]').length===50);
   console.log('UNI03_BROWSER_SESSION_RECOVERY '+JSON.stringify(recovery));
  });
 });
 await verifyRealPlayerReset(browser);
 await verifyRealPlayerReset(browser,true);
 await verifyCrestRendering(browser);
 await verifyCrestUniformity(browser);
 await verifyScoreboardSB23(browser);
}finally{await browser.close();}
