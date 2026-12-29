// Real Chrome QA on isolated loopback public/DEV servers. No deployment.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import {join,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';
import {embedCanonicalDebugDataset} from '../tools/dev-match-dataset-build.mjs';
import {isAllowlistedPublicPath,publicRequestFile,repositoryRoot} from '../tools/publication-guard.mjs';
import {waitChromePage} from './fixtures/chrome-profile.mjs';

function chrome(){
  const windows=process.platform==='win32'?[
    process.env.ProgramFiles&&join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)']&&join(process.env['PROGRAMFILES(X86)'],'Google/Chrome/Application/chrome.exe'),
    process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe')]:[];
  for(const bin of [process.env.CHROME_BIN,...windows,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean))
    if(spawnSync(bin,['--version'],{stdio:'ignore',timeout:4000}).status===0)return bin;
  throw Error('Chrome required for CAL-IMP-02 browser QA; set CHROME_BIN');
}

test('CAL-IMP-04 isolated Chrome Back Forward restores navigation context',{timeout:150000},async()=>{
  const binary=chrome(); // Fail before opening any server if Chrome is unavailable.
  const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
  const publicServer=createServer(async(req,res)=>{
    try{
      const path=publicRequestFile(new URL(req.url,'http://localhost').pathname);
      if(!isAllowlistedPublicPath(path))throw Error('Not public');
      const bytes=await readFile(new URL('../'+path,import.meta.url));
      res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);
    }catch{res.writeHead(404);res.end('Not found')}
  });
  // Build the protected dataset once before the browser waits start; a cold build outlasts them.
  embedCanonicalDebugDataset(await readFile(join(repositoryRoot,'tools/dev-standings-preview-data.mjs')),repositoryRoot);
  const router=createPreviewServer({fixtureDatasetForTests:true}),devServer=createServer((req,res)=>{req.headers.host='127.0.0.1:2000';router.emit('request',req,res)});
  publicServer.listen(0,'127.0.0.1');devServer.listen(0,'127.0.0.1');
  await Promise.all([once(publicServer,'listening'),once(devServer,'listening')]);
  const origin='http://127.0.0.1:'+publicServer.address().port,devOrigin='http://127.0.0.1:'+devServer.address().port;
  const profile=await mkdtemp(join(tmpdir(),'fc-calendar-browser-'));
  const proc=spawn(binary,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-proxy-server','--disable-background-networking','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let stderr='',socket;proc.stderr.on('data',b=>stderr+=b.toString());
  try{
    let endpoint;
    for(let i=0;i<100&&!endpoint;i++){endpoint=stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1];if(!endpoint)await delay(100)}
    assert.ok(endpoint,'Calendar Chrome DevTools: '+stderr.slice(-500));
    socket=new WebSocket((await waitChromePage(endpoint)).webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})});
    let sequence=0;const pending=new Map();
    socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)});
    const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Calendar CDP timeout: '+method))},12000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}))});
    const run=async expression=>{const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
    async function click(selector){
      const point=await run(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await cmd('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
      await cmd('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
    }
    async function visit(base=origin){
      await cmd('Page.navigate',{url:base+'/calendar'});
      for(let i=0;i<100;i++){if(await run("location.href.startsWith("+JSON.stringify(base)+")&&document.readyState==='complete'&&document.documentElement.dataset.calendarReady==='true'"))return;await delay(100)}
      throw Error('Calendar did not initialize: '+JSON.stringify(await run('({url:location.href,errors:window.__calendarErrors})')));
    }
    const measure=()=>run(`(()=>{const root=document.getElementById('world-calendar'),visible=[...root.querySelectorAll('[data-calendar-day]')].filter(b=>b.getClientRects().length),rows=[...root.querySelectorAll('[data-week]')].filter(r=>r.getClientRects().length);return {view:document.documentElement.dataset.calendarView,selection:window.fcWorldCalendar.getSelection(),rows:rows.length,visible:visible.length,scroll:root.scrollWidth,width:root.clientWidth,body:document.documentElement.scrollWidth,viewport:innerWidth,clipped:[...root.querySelectorAll('button,.calendar-event,.calendar-day-kind,.calendar-note,.calendar-selected')].filter(n=>n.getClientRects().length&&n.scrollWidth>n.clientWidth+1).map(n=>n.className+':'+n.textContent),errors:window.__calendarErrors}})()`);
    await cmd('Page.enable');await cmd('Runtime.enable');
    await cmd('Page.addScriptToEvaluateOnNewDocument',{source:"window.__calendarErrors=[];addEventListener('error',e=>window.__calendarErrors.push(e.message));addEventListener('unhandledrejection',e=>window.__calendarErrors.push(String(e.reason)));"});
    // CAL-IMP-04: deterministic same-document browser Back/Forward history.
    await visit();
    assert.equal(await run("!!window.fcWorldCalendar"),true);
    // The calendar canonicalizes its URL only once the world state has settled.
    for(let i=0;i<100&&await run("window.fcWorldState.get().worldStatus==='pending'");i++)await delay(100);
    assert.notEqual(await run("window.fcWorldState.get().worldStatus"),'pending');
    const routes=['/calendar?season=1&calendarView=season','/calendar?season=1&calendarView=week&week=2','/calendar?season=1&calendarView=season','/calendar?season=1&calendarView=week&week=4'];
    await run("history.replaceState(null,'',"+JSON.stringify(routes[0])+")");
    for(const route of routes.slice(1))await run("history.pushState(null,'',"+JSON.stringify(route)+")");
    await run("dispatchEvent(new PopStateEvent('popstate'))");
    const historyCheck=()=>run("({url:location.pathname+location.search,view:window.fcWorldCalendar?.getSelection?.().view,week:document.documentElement.dataset.calendarWeek,dayParam:new URL(location.href).searchParams.has('day')})");
    for(let i=2;i>=0;i--){
      await run("history.back()");
      for(let n=0;n<100&&(await historyCheck()).url!==routes[i];n++)await delay(30);
      const current=await historyCheck();
      assert.equal(current.url,routes[i]);assert.equal(current.view,i%2?'week':'season');assert.equal(current.dayParam,false);if(i%2)assert.equal(current.week,String(i+1));
    }
    for(let i=1;i<routes.length;i++){
      await run("history.forward()");
      for(let n=0;n<100&&(await historyCheck()).url!==routes[i];n++)await delay(30);
      const current=await historyCheck();
      assert.equal(current.url,routes[i]);assert.equal(current.view,i%2?'week':'season');assert.equal(current.dayParam,false);if(i%2)assert.equal(current.week,String(i+1));
    }
    await run("history.pushState(null,'','/calendar?season=1&calendarView=bad&competition=broken&division=wrong')");
    await run("dispatchEvent(new PopStateEvent('popstate'))");
    assert.equal(await run("new URL(location.href).searchParams.has('competition')"),false);
    assert.equal(await run("new URL(location.href).searchParams.has('division')"),false);
    assert.equal(await run("new URL(location.href).searchParams.has('day')"),false);
    console.log('CAL_IMP_04_HISTORY_BROWSER_PASS|Back/Forward; view; no day selection; malformed URL');
  }finally{
    try{socket?.close()}catch{}proc.kill('SIGTERM');publicServer.close();devServer.close();
    for(let i=0;i<30&&proc.exitCode===null;i++)await delay(100);
    if(proc.exitCode===null)proc.kill('SIGKILL');
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
});
