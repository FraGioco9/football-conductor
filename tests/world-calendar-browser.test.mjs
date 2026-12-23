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

function chrome(){
  const windows=process.platform==='win32'?[
    process.env.ProgramFiles&&join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)']&&join(process.env['PROGRAMFILES(X86)'],'Google/Chrome/Application/chrome.exe'),
    process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'Google/Chrome/Application/chrome.exe')]:[];
  for(const bin of [process.env.CHROME_BIN,...windows,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean))
    if(spawnSync(bin,['--version'],{stdio:'ignore',timeout:4000}).status===0)return bin;
  throw Error('Chrome required for CAL-IMP-02 browser QA; set CHROME_BIN');
}

// Endpoint discovery does not imply a page target exists. Both phases share
// one monotonic startup deadline; a late target cannot renew that budget.
async function waitCalendarChromePage({readStderr,hasExited,clock=()=>performance.now(),sleep=delay,fetchPage=fetch}){
  const deadline=clock()+10000;
  let last='DevTools endpoint not announced';
  const checkExit=()=>{if(hasExited())throw Error('Calendar Chrome exited during page discovery: '+readStderr().slice(-500))};
  while(clock()<deadline){
    checkExit();
    const endpoint=readStderr().match(/DevTools listening on (ws:\/\/\S+)/)?.[1];
    if(endpoint){
      try{
        const host=new URL(endpoint).host;
        const remaining=Math.floor(deadline-clock());
        if(remaining<=0)break;
        const response=await fetchPage('http://'+host+'/json/list',{signal:AbortSignal.timeout(remaining)});
        if(!response.ok)last='DevTools target list HTTP '+response.status;
        else{
          const tabs=await response.json();
          last='No valid page target';
          for(const tab of Array.isArray(tabs)?tabs:[]){
            if(tab?.type!=='page'||typeof tab.webSocketDebuggerUrl!=='string')continue;
            let target;
            try{target=new URL(tab.webSocketDebuggerUrl)}catch{continue}
            if(!['ws:','wss:'].includes(target.protocol)||target.host!==host||target.username||target.password||
               !/^\/devtools\/page\/[^/]+$/.test(target.pathname))continue;
            if(clock()<deadline){
              // Check again after asynchronous endpoint/target discovery.
              if(hasExited())break;
              return target.href;
            }
            last='Page target arrived after the startup deadline';
          }
        }
      }catch(error){last=String(error)}
    }
    checkExit();
    const left=deadline-clock();
    if(left>0)await sleep(Math.min(100,left));
  }
  checkExit();
  throw Error('Calendar Chrome page target not ready within 10000ms: '+last+'; '+readStderr().slice(-500));
}

test('CAL-IMP-02 real browser: Season/Week, 5 languages, Dark/Light, 320/390/844/1440, restoration and keyboard',{timeout:150000},async()=>{
  const binary=chrome(); // Fail before opening any server if Chrome is unavailable.
  const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
  const world={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:26,seasonNumber:2,day:26,phase:'active'};
  let worldReads=0,calendarReads=0,holdWorld=false,releaseWorld;
  const publicServer=createServer(async(req,res)=>{
    try{
      const pathname=new URL(req.url,'http://localhost').pathname;
      if(pathname==='/api/world'){
        worldReads++;
        if(holdWorld)await new Promise(resolve=>{releaseWorld=resolve});
        res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({world}));return;
      }
      if(pathname.startsWith('/api/calendar/'))calendarReads++;
      const path=publicRequestFile(pathname);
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
    const pageSocket=await waitCalendarChromePage({readStderr:()=>stderr,hasExited:()=>proc.exitCode!==null||proc.signalCode!==null});
    socket=new WebSocket(pageSocket);
    await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})});
    let sequence=0;const pending=new Map();
    socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)});
    const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Calendar CDP timeout: '+method))},12000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}))});
    const run=async expression=>{const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
    async function click(selector){
      const point=await run(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+(b.matches('[data-calendar-day]')?Math.min(9,r.height/5):r.height/2)}})()`);
      await cmd('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
      await cmd('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
    }
    async function visit(base=origin){
      await cmd('Page.navigate',{url:base+'/calendar'});
      for(let i=0;i<100;i++){if(await run("location.href.startsWith("+JSON.stringify(base)+")&&document.readyState==='complete'&&document.documentElement.dataset.calendarReady==='true'&&Boolean(document.getElementById('calendar-season-value').textContent)"))return;await delay(100)}
      throw Error('Calendar did not initialize: '+JSON.stringify(await run('({url:location.href,errors:window.__calendarErrors})')));
    }
    const measure=()=>run(`(()=>{const root=document.getElementById('world-calendar'),visible=[...root.querySelectorAll('[data-calendar-day]')].filter(b=>b.getClientRects().length),rows=[...root.querySelectorAll('[data-week]')].filter(r=>r.getClientRects().length);return {view:document.documentElement.dataset.calendarView,selection:window.fcWorldCalendar.getSelection(),rows:rows.length,visible:visible.length,scroll:root.scrollWidth,width:root.clientWidth,body:document.documentElement.scrollWidth,viewport:innerWidth,clipped:[...root.querySelectorAll('button,.calendar-event,.calendar-day-kind,.calendar-note,.calendar-selected')].filter(n=>n.getClientRects().length&&n.scrollWidth>n.clientWidth+1).map(n=>n.className+':'+n.textContent),errors:window.__calendarErrors}})()`);
    await cmd('Page.enable');await cmd('Runtime.enable');
    await cmd('Page.addScriptToEvaluateOnNewDocument',{source:"window.__calendarErrors=[];addEventListener('error',e=>window.__calendarErrors.push(e.message));addEventListener('unhandledrejection',e=>window.__calendarErrors.push(String(e.reason)));"});
    await cmd('Page.addScriptToEvaluateOnNewDocument',{source:"window.__calendarNamespaceEvents=[];for(const name of ['fc:calendar-selection-change','fc:calendar-ui-ready','fc:public-calendar-change','fa:calendar-selection-change','fa:calendar-ui-ready','fa:public-calendar-change'])addEventListener(name,()=>window.__calendarNamespaceEvents.push(name));"});
    // The protected Calendar scenario deliberately opts into its DEV world.
    await cmd('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.origin==="+JSON.stringify(devOrigin)+"&&sessionStorage.getItem('football-conductor:debug-enabled')===null)sessionStorage.setItem('football-conductor:debug-enabled','on')"});
    const runValue=expr=>run(expr);
    holdWorld=true;
    await cmd('Page.navigate',{url:origin+'/calendar?calendarView=week'});
    for(let i=0;i<100&&!releaseWorld;i++)await delay(30);
    assert.ok(releaseWorld,'Calendar requests the canonical world');
    assert.equal(await run("document.querySelector('#calendar-week-value').textContent"),'Week','Keep the Week selector in place while its authoritative value is pending');
    assert.equal(await run("getComputedStyle(document.querySelector('#calendar-controls')).display"),'flex');
    assert.equal(await run("document.querySelector('#calendar-season-value').textContent"),'','No provisional season in the picker');
    assert.equal(await run("new URL(location.href).searchParams.has('season')"),false,'No provisional season in the URL');
    const visibleWeekNumbers=()=>run(`[...document.querySelectorAll('#calendar-days .calendar-day-number')]
      .filter(node=>node.getClientRects().length).map(node=>node.textContent)`);
    assert.deepEqual(await visibleWeekNumbers(),Array(7).fill(''));
    for(const field of ['number','kind'])assert.equal(await run(`[...document.querySelectorAll('.calendar-week-preview .app-skeleton-bar.calendar-day-${field}')]
      .filter(node=>node.getClientRects().length).length`),7);
    const pendingHeight=await run("document.getElementById('calendar-days').getBoundingClientRect().height");
    holdWorld=false;releaseWorld();
    for(let i=0;i<100&&await run("document.querySelector('#calendar-week-value').textContent")!=='Week 4';i++)await delay(30);
    assert.equal(await run("document.querySelector('#calendar-week-value').textContent"),'Week 4');
    assert.equal(await run("document.querySelector('#calendar-season-value').textContent"),'2');
    assert.equal(await run("new URL(location.href).searchParams.has('season')"),false,'Current public season remains implicit');
    assert.deepEqual(await visibleWeekNumbers(),['22','23','24','25','26','27','28']);
    assert.equal(await run("new URL(location.href).searchParams.get('week')"),'4');
    assert.equal(await run("document.getElementById('calendar-days').getBoundingClientRect().height"),pendingHeight);
    const calendarEvents=await run('window.__calendarNamespaceEvents.slice()');
    for(const name of ['fc:calendar-selection-change','fc:calendar-ui-ready','fc:public-calendar-change'])assert.ok(calendarEvents.includes(name),name+' dispatched');
    assert.ok(calendarEvents.every(name=>name.startsWith('fc:')),'Retired calendar events are not dispatched');
    await run("document.querySelector('#calendar-season').click();document.querySelector('#calendar-week').click();document.querySelector('#calendar-next').click();window.dispatchEvent(new Event('focus'))");
    await delay(150);
    assert.equal(worldReads,1,'Cold load and view changes reuse one canonical world request');
    assert.equal(calendarReads,0,'Week navigation does not load daily fixtures');
    assert.equal(await run("new URL(location.href).searchParams.get('week')"),'5');
    for(const width of [320,390]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});
      const geometry=()=>run(`(()=>{
        const box=id=>document.getElementById(id).getBoundingClientRect();
        const row=box('calendar-controls'),trigger=box('calendar-week-trigger'),reset=box('calendar-current-week');
        return {centerError:Math.abs(trigger.left+trigger.width/2-row.left-row.width/2),left:trigger.left,
          resetGap:reset.left-box('calendar-next').right,resetWidth:reset.width,resetHeight:reset.height,
          resetHidden:document.getElementById('calendar-current-week').hidden};
      })()`);
      const away=await geometry();
      assert.ok(away.centerError<=1&&away.resetGap>=2&&away.resetWidth===44&&away.resetHeight===44&&!away.resetHidden,JSON.stringify({width,away}));
      await run("document.getElementById('calendar-current-week').click()");
      const current=await geometry();
      assert.equal(await run("new URL(location.href).searchParams.get('week')"),'4');
      assert.ok(current.centerError<=1&&current.resetHidden&&Math.abs(current.left-away.left)<=1,JSON.stringify({width,current,away}));
      await run("document.getElementById('calendar-next').click()");
    }
    await cmd('Emulation.clearDeviceMetricsOverride');
    await cmd('Page.navigate',{url:origin+'/calendar?season=2&calendarView=week&week=8'});
    for(let i=0;i<100&&await run("document.querySelector('#calendar-week-value')?.textContent")!=='Week 8';i++)await delay(30);
    assert.deepEqual(await visibleWeekNumbers(),['50','51','52','53','54','55','56']);
    assert.equal(await run("document.querySelector('#calendar-week-value').textContent"),'Week 8');
    await visit();
    // Public rendering must ignore a leftover fictional DEV world day.
    await runValue("sessionStorage.setItem('football-conductor:calendar-dev-world-day','26');sessionStorage.setItem('football-architect:calendar-selection',JSON.stringify({version:1,view:'week'}))");
    await visit();
    assert.equal(await runValue("new URL(document.getElementById('app-nav-calendar').href).searchParams.has('season')"),false,'Public Calendar link remains seasonless and ignores DEV storage');
    assert.equal(await runValue("document.documentElement.dataset.calendarView"),'season','Cached Week must not override the device default');
    assert.equal(await runValue("new URL(location.href).searchParams.get('calendarView')"),'season','Default view is canonicalized in the URL');
    assert.equal(await runValue("document.documentElement.dataset.calendarWeek"),'1','Public bootstrap must not import DEV day');
    await runValue("sessionStorage.removeItem('football-conductor:calendar-dev-world-day');sessionStorage.removeItem('football-architect:calendar-selection')");
    await visit();
    assert.equal(await runValue("document.querySelectorAll('.calendar-day[data-calendar-day]').length"),56);
    assert.equal(await runValue("document.querySelector('.calendar-key')===null"),true);
    assert.equal(await runValue("getComputedStyle(document.querySelector('.calendar-clock')).display"),'none');
    assert.equal(await runValue("document.querySelector('.calendar-filterbar')===null"),true);
    assert.equal(await runValue("getComputedStyle(document.querySelector('.world-calendar')).maxWidth"),'none');
    assert.equal(await runValue("getComputedStyle(document.querySelector('.world-calendar')).borderTopWidth"),'0px');
    assert.equal(await runValue("document.querySelector('#calendar-season-picker').getAttribute('role')"),'combobox');
    assert.equal(await runValue("document.querySelector('#calendar-season-value').textContent"),'2');
    assert.equal(await runValue("document.querySelector('.calendar-event').hasAttribute('title')"),false);
    const fineHover=await runValue("matchMedia('(hover: hover) and (pointer: fine)').matches");
    await runValue("document.querySelector('[data-calendar-marker=\\\"N04\\\"]').dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}))");
    assert.equal(await runValue("document.querySelector('.calendar-marker-tooltip').hidden"),!fineHover);
    if(fineHover)assert.equal(await runValue("document.querySelector('.calendar-marker-tooltip').textContent"),'Domestic round 4');
    await runValue("document.querySelector('[data-calendar-marker=\\\"N04\\\"]').dispatchEvent(new PointerEvent('pointerleave'))");
    assert.equal(await runValue("document.querySelector('.calendar-marker-tooltip').hidden"),true);
    await runValue("document.querySelector('[data-calendar-marker=\\\"N04\\\"]').dispatchEvent(new FocusEvent('focusin',{bubbles:true}))");
    assert.equal(await runValue("document.querySelector('.calendar-marker-tooltip').hidden"),!fineHover,'Tooltip visibility follows hover capability');
    await runValue("document.querySelector('[data-calendar-marker=\\\"N04\\\"]').dispatchEvent(new FocusEvent('focusout',{bubbles:true}))");
    assert.equal(await runValue("document.querySelector('.calendar-marker-tooltip').hidden"),true);
    assert.equal(await runValue("document.querySelector('[data-calendar-marker=\\\"N31\\\"]').textContent"),'P01');
    assert.equal(await runValue("document.querySelector('[data-calendar-marker=\\\"N32\\\"]').textContent"),'P02');
    await runValue("document.querySelector('#calendar-day-16').click()");
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog').open"),true);
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog-title').textContent"),'Day 16');
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog-details .calendar-event-code').textContent"),'I01');
    assert.equal(await runValue("document.querySelectorAll('#calendar-event-dialog-details .calendar-event-code').length"),2);
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog-details .calendar-event-description').textContent"),'International round 1');
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog-subtitle').hidden"),true);
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog-details').textContent.includes('Pending')"),false);
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog-details').textContent.includes('competitions:')"),false);
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog-details .calendar-event-code').dataset.eventType"),'international');
    await delay(150);
    assert.equal(calendarReads,0,'Opening a day never requests daily matches or results');
    assert.equal(await runValue("document.querySelector('[data-authoritative-calendar]')===null"),true);
    await runValue("document.querySelector('#calendar-event-dialog').close()");
    assert.equal(await runValue("document.querySelector('#calendar-day-16').getAttribute('aria-pressed')"),'false');
    assert.equal(await runValue("new URL(location.href).searchParams.has('day')"),false);
    await runValue("document.querySelector('#calendar-season-picker').click()");
    assert.equal(await runValue("document.querySelector('#calendar-season-menu').hidden"),false);
    await runValue("document.querySelector('#calendar-season-picker').click()");
    assert.equal(await runValue("document.querySelector('#calendar-season-menu').hidden"),true);
    let cases=0;
    for(const width of [320,390,844,1440]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<900});
      for(const lang of ['en','de','es','fr','it'])for(const theme of ['dark','light']){
        await runValue("localStorage.setItem('football-conductor:language',"+JSON.stringify(lang)+");localStorage.setItem('football-conductor:theme',"+JSON.stringify(theme)+")");
        await visit();
        assert.equal(await runValue("document.documentElement.scrollWidth<=innerWidth"),true,JSON.stringify({width,lang,theme}));
        assert.equal(await runValue("document.querySelectorAll('.calendar-day[aria-pressed=true]').length"),0);
        cases++;
      }
    }
    await cmd('Emulation.clearDeviceMetricsOverride');
    await visit(devOrigin);
    for(let i=0;i<50&&!await runValue("!!document.querySelector('[data-dev-control=world-day]')");i++)await delay(100);
    assert.equal(await runValue("document.querySelector('[data-dev-control=world-day]').max"),'56');
    assert.equal(await runValue("document.querySelector('[data-dev-control=season]').max"),'6');
    assert.equal(await runValue("document.querySelectorAll('.fc-dev-widget-section').length"),1);
    await runValue("(()=>{const input=document.querySelector('[data-dev-control=world-day]');input.value='26';input.dispatchEvent(new Event('change',{bubbles:true}))})()");
    for(let i=0;i<20&&!await runValue("sessionStorage.getItem('football-conductor:calendar-dev-world-day')==='26'");i++)await delay(50);
    assert.equal(await runValue("sessionStorage.getItem('football-conductor:calendar-dev-world-day')"),'26');
    assert.equal(await runValue("document.querySelectorAll('.calendar-day[data-dev-current-day=true]').length"),1);
    assert.equal(await runValue("document.getElementById('calendar-day-26').dataset.devCurrentDay"),'true');
    assert.equal(await runValue("document.querySelectorAll('.calendar-day[aria-pressed=true]').length"),0);
    assert.equal(await runValue("new URL(location.href).searchParams.has('day')"),false);
    await runValue("document.getElementById('calendar-week').click()");
    await cmd('Page.navigate',{url:devOrigin+'/calendar?calendarView=week'});
    for(let i=0;i<100&&!await runValue("document.readyState==='complete'&&document.documentElement.dataset.calendarReady==='true'");i++)await delay(50);
    assert.equal(await runValue("document.documentElement.dataset.calendarView"),'week');
    assert.equal(await runValue("document.documentElement.dataset.calendarWeek"),'4','Week opens on the DEV current day at first paint');
    assert.equal(await runValue("document.getElementById('calendar-current-week').hidden"),true);
    await runValue("window.fcWorldCalendar.setWeek(5)");
    await delay(50);
    assert.equal(await runValue("document.getElementById('calendar-current-week').hidden"),false);
    await runValue("document.getElementById('calendar-current-week').click()");
    await delay(50);
    assert.equal(await runValue("document.documentElement.dataset.calendarWeek"),'4');
    assert.equal(await runValue("document.getElementById('calendar-current-week').hidden"),true);
    await runValue("(()=>{const input=document.querySelector('[data-dev-control=season]');input.value='3';input.dispatchEvent(new Event('change',{bubbles:true}))})()");
    for(let i=0;i<20&&!await runValue("document.querySelectorAll('#calendar-season-menu .language-option').length===3");i++)await delay(50);
    assert.equal(await runValue("document.querySelector('#calendar-season-value').textContent"),'3','Implicit season follows current Debug progress');
    assert.equal(await runValue("document.querySelectorAll('#calendar-season-menu .language-option').length"),3);
    assert.deepEqual(await runValue("[...document.querySelectorAll('#calendar-season-menu .language-option')].map(e=>e.textContent)"),['3','2','1']);
    await runValue("document.getElementById('calendar-season').click()");
    assert.equal(await runValue("(()=>{const tiles=['1','13','16','26','53'].map(n=>document.querySelector('#calendar-day-'+n));return new Set(tiles.map(e=>e.getBoundingClientRect().height)).size})()"),1);

    // CAL-UX-10: explicit historical season URLs open on the DEV current week without a late jump.
    await cmd('Page.navigate',{url:devOrigin+'/calendar?season=3&calendarView=week'});
    for(let i=0;i<100&&!await runValue("document.readyState==='complete'&&document.documentElement.dataset.calendarUiReady==='true'");i++)await delay(50);
    assert.equal(await runValue("document.documentElement.dataset.calendarWeek"),'4');
    assert.equal(await runValue("document.getElementById('calendar-season-value').textContent"),'3');
    assert.equal(await runValue("document.documentElement.dataset.calendarUiReady"),'true');
    assert.equal(await runValue("document.getElementById('calendar-previous').disabled"),false);
    assert.equal(await runValue("document.getElementById('calendar-next').disabled"),false);
    assert.equal(await runValue("document.querySelector('#calendar-event-dialog')?.classList.contains('app-search-dialog')"),true);
    await cmd('Page.navigate',{url:devOrigin+'/calendar?calendarView=week'});
    for(let i=0;i<100&&!await runValue("document.readyState==='complete'&&document.documentElement.dataset.calendarUiReady==='true'");i++)await delay(50);
    assert.equal(await runValue("document.querySelector('#calendar-season-value').textContent"),'3','Absent season resolves to current DEV season');
    assert.equal(await runValue("new URL(location.href).searchParams.has('season')"),false,'Current Debug season remains implicit in URL');
    assert.equal(await runValue("document.documentElement.dataset.calendarWeek"),'4','Default current season opens current week');
    assert.equal(await runValue("getComputedStyle(document.querySelector('#calendar-week-trigger')).borderTopWidth"),'1px');
    await cmd('Page.navigate',{url:devOrigin+'/calendar'});
    for(let i=0;i<100&&!await runValue("document.readyState==='complete'&&document.documentElement.dataset.calendarReady==='true'");i++)await delay(50);
    assert.equal(await runValue("new URL(location.href).searchParams.has('calendarView')"),true);
    assert.equal(await runValue("new URL(location.href).searchParams.has('calendarView')"),true,'Navigating without a view canonicalizes it');
    assert.equal(await runValue("new URL(location.href).searchParams.has('season')"),false,'Seasonless current URL is canonical');
    assert.equal(await runValue("[...new URL(location.href).searchParams.keys()].join(',')"),'calendarView');
    // Pre-render contract: the Season picker exists in the source HTML, not after deferred JS.
    assert.equal(await runValue("!!document.querySelector('#app-calendar > .calendar-season-picker')"),true);
    assert.equal(await runValue("document.querySelectorAll('#calendar-season-picker').length"),1);
    assert.equal(await runValue("document.getElementById('calendar-controls').previousElementSibling?.classList.contains('calendar-toolbar')"),true,'Week controls remain after toolbar');
    assert.equal(await runValue("document.querySelectorAll('#calendar-day-26').length"),1);
    assert.equal(await runValue("new URL(location.href).searchParams.has('season')"),false);
    assert.equal(await runValue("document.querySelectorAll('#world-calendar .calendar-event--final').length"),2,'Both cup finals have gold marker class');
    assert.equal(await runValue("[...document.querySelectorAll('#world-calendar .calendar-event--final')].every(e=>e.textContent==='F')"),true,'Both cup final grid markers show F');
    assert.equal(await runValue("[...document.querySelectorAll('#world-calendar .calendar-event--final')].map(e=>e.dataset.calendarMarker).sort().join(',')"),'FEDERATION-FINAL,SOVEREIGN-FINAL','Underlying final event IDs stay unchanged');
    const finalDay=await runValue("window.fcWorldCalendarModel.createSeason(1).days.find(d=>d.events.some(e=>e.phase==='final'))?.day");
    assert.ok(finalDay,'The model includes a final day');
    await runValue("window.fcWorldCalendar.setWeek("+Math.ceil(finalDay/7)+")");
    await runValue("document.querySelector('#calendar-day-"+finalDay+"').click()");
    assert.equal(await runValue("document.querySelectorAll('#calendar-event-dialog-details .calendar-event-code[data-event-type=final]').length>0"),true);
    assert.equal(await runValue("[...document.querySelectorAll('#calendar-event-dialog-details .calendar-event-code[data-event-type=final]')].every(e=>e.textContent==='F')"),true);
    assert.equal(await runValue("[...document.querySelectorAll('#calendar-event-dialog-details .calendar-event-description')].some(e=>e.textContent.includes('Cup final'))"),true);
    await runValue("document.querySelector('#calendar-event-dialog').close()");
    console.log('CAL_SIMPLE_BROWSER_PASS|'+cases+' responsive cases, tooltip, dialog, season dropdown, global debug, no persistent selection');
  }finally{
    releaseWorld?.();
    try{socket?.close()}catch{}proc.kill('SIGTERM');publicServer.close();devServer.close();
    for(let i=0;i<30&&proc.exitCode===null;i++)await delay(100);
    if(proc.exitCode===null)proc.kill('SIGKILL');
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
});

// Deterministic discovery regressions: fake clock, status, sleep and HTTP only.
function calendarDiscoveryFixture({endpointAt=0,exitAt=Infinity,replies=[]}={}){
  let time=0;
  const calls=[],sleeps=[];
  const endpoint='ws://127.0.0.1:9222/devtools/browser/fixture';
  const options={
    clock:()=>time,
    sleep:async ms=>{sleeps.push(ms);time+=ms},
    readStderr:()=>time>=endpointAt?'DevTools listening on '+endpoint:'',
    hasExited:()=>time>=exitAt,
    fetchPage:async(url,{signal})=>{
      const reply=replies[Math.min(calls.length,replies.length-1)]??{};
      calls.push({url,time,signal});
      time+=reply.elapsed??0;
      return {ok:reply.ok??true,status:reply.status??200,json:async()=>{
        if(reply.malformed)throw SyntaxError('Malformed target list');
        return reply.tabs??[];
      }};
    }
  };
  return {options,calls,sleeps,clock:()=>time};
}

test('CAL-IMP-02 startup waits for a delayed page within one endpoint-and-page deadline',async()=>{
  const page='ws://127.0.0.1:9222/devtools/page/fixture';
  const f=calendarDiscoveryFixture({endpointAt:9700,replies:[{tabs:[]},{tabs:[{type:'page',webSocketDebuggerUrl:page}]}]});
  assert.equal(await waitCalendarChromePage(f.options),page);
  assert.deepEqual(f.calls.map(c=>c.time),[9700,9800]);
  assert.ok(f.calls.every(c=>c.url==='http://127.0.0.1:9222/json/list'&&c.signal instanceof AbortSignal));
  assert.ok(f.sleeps.every(ms=>ms>0&&ms<=100));
  assert.equal(f.clock(),9800);
});

test('CAL-IMP-02 startup rejects invalid target lists and accepts only a valid page on the endpoint',async()=>{
  const page='ws://127.0.0.1:9222/devtools/page/fixture';
  const invalid=[
    null,{type:'browser',webSocketDebuggerUrl:page},{type:'page'},
    {type:'page',webSocketDebuggerUrl:'not a URL'},
    {type:'page',webSocketDebuggerUrl:'http://127.0.0.1:9222/devtools/page/fixture'},
    {type:'page',webSocketDebuggerUrl:'ws://127.0.0.1:9223/devtools/page/fixture'},
    {type:'page',webSocketDebuggerUrl:'ws://127.0.0.1:9222/devtools/browser/fixture'}
  ];
  const f=calendarDiscoveryFixture({replies:[
    {ok:false,status:503},{malformed:true},{tabs:{}},{tabs:invalid},
    {tabs:[...invalid,{type:'page',webSocketDebuggerUrl:page}]}
  ]});
  assert.equal(await waitCalendarChromePage(f.options),page);
  assert.deepEqual(f.calls.map(c=>c.time),[0,100,200,300,400]);
  const missing=calendarDiscoveryFixture({replies:[{tabs:invalid}]});
  await assert.rejects(waitCalendarChromePage(missing.options),/not ready within 10000ms: No valid page target/);
  assert.equal(missing.clock(),10000);
});

test('CAL-IMP-02 startup missing endpoint or page fails at the original 10-second deadline',async()=>{
  const noEndpoint=calendarDiscoveryFixture({endpointAt:Infinity});
  await assert.rejects(waitCalendarChromePage(noEndpoint.options),/within 10000ms: DevTools endpoint not announced/);
  assert.equal(noEndpoint.calls.length,0);
  assert.equal(noEndpoint.clock(),10000);
  const noPage=calendarDiscoveryFixture({endpointAt:9900});
  await assert.rejects(waitCalendarChromePage(noPage.options),/within 10000ms: No valid page target/);
  assert.deepEqual(noPage.calls.map(c=>c.time),[9900]);
  assert.equal(noPage.clock(),10000);
});

test('CAL-IMP-02 startup rejects a valid page that arrives at or after the absolute deadline',async()=>{
  const page='ws://127.0.0.1:9222/devtools/page/fixture';
  for(const elapsed of [100,101]){
    const f=calendarDiscoveryFixture({endpointAt:9900,replies:[{elapsed,tabs:[{type:'page',webSocketDebuggerUrl:page}]}]});
    await assert.rejects(waitCalendarChromePage(f.options),/Page target arrived after the startup deadline/);
    assert.deepEqual(f.calls.map(c=>c.time),[9900]);
    assert.equal(f.clock(),9900+elapsed);
  }
});

test('CAL-IMP-02 startup fails closed if Chrome exits before or during page discovery',async()=>{
  const exited=calendarDiscoveryFixture({endpointAt:200,exitAt:100});
  await assert.rejects(waitCalendarChromePage(exited.options),/Chrome exited during page discovery/);
  assert.equal(exited.calls.length,0);
  const f=calendarDiscoveryFixture({exitAt:100,replies:[{elapsed:100,tabs:[{type:'page',webSocketDebuggerUrl:'ws://127.0.0.1:9222/devtools/page/fixture'}]}]});
  await assert.rejects(waitCalendarChromePage(f.options),/Chrome exited during page discovery/);
  assert.equal(f.calls.length,1);
});
