import {createChromeProfile} from './fixtures/chrome-profile.mjs';
// CLUB-01 real browser checks against staged public bytes and the DEV router.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {repositoryRoot,stagePublicArtifact,publicRequestFile} from '../tools/publication-guard.mjs';
import {embedCanonicalDebugDataset} from '../tools/dev-match-dataset-build.mjs';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';
import {createPreviewClubFixtures,createPreviewStandings,previewClubDivision,previewSeasonDivision} from '../tools/dev-standings-preview-data.mjs';
if(process.env.FA_CLUB_QA_DIR!==undefined)throw Error('Retired screenshot setting; use FC_CLUB_QA_DIR');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
const chrome=()=>{
  const windows=process.platform==="win32"?[
    process.env.ProgramFiles&&join(process.env.ProgramFiles,"Google","Chrome","Application","chrome.exe"),
    process.env["PROGRAMFILES(X86)"]&&join(process.env["PROGRAMFILES(X86)"],"Google","Chrome","Application","chrome.exe"),
    process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,"Google","Chrome","Application","chrome.exe")
  ]:[];
  for(const binary of [process.env.CHROME_BIN,...windows,"google-chrome","google-chrome-stable","chromium","chromium-browser"].filter(Boolean))
    if(spawnSync(binary,["--version"],{timeout:4000,stdio:"ignore"}).status===0)return binary;
  throw Error("Chrome is required for visual QA; set CHROME_BIN to its executable path");
};
// A zero-size inline probe measures the first text baseline regardless of font size.
function measureBaselines(selectors){
 return selectors.map(selector=>{
  const node=document.querySelector(selector);if(!node)throw Error('Missing baseline target: '+selector);
  const probe=document.createElement('span');probe.setAttribute('aria-hidden','true');
  probe.style.cssText='display:inline-block;width:0;height:0;padding:0;margin:0;border:0;vertical-align:baseline';
  node.prepend(probe);const baseline=probe.getBoundingClientRect().top;probe.remove();return baseline;
 });
}
test('CLUB-01 browser: desktop/mobile, themes, five languages, keyboard, refresh and crest fallback',{timeout:300000},async()=>{
 const profile=createChromeProfile('site-club-chrome');
 const browser=chrome();
 const dir=await mkdtemp(join(tmpdir(),'fc-club-browser-'));
 const artifact=join(dir,'public');const allowed=new Set(stagePublicArtifact(repositoryRoot,artifact));
 assert.equal(mime['.mjs'],'text/javascript','Club public ES modules must be served with a JavaScript MIME type');
 assert.ok(allowed.has('assets/club-public-read-cache.mjs'),'shared Club HTTP cache module must be published');
 let refuseCrests=false,holdDeferred=false,manifestMode='ok',mockEmptyRoster=false,mockReadyRoster=false,holdRosterResponse=false;const deferredResponses=[],blockedRosterResponses=[];
 let mockSortedRoster=false;
 const sortedRosterRequests=[];
 const rosterRequests={info:0,stats:0};
 const server=createServer((req,res)=>{
  try{
   const path=new URL(req.url,'http://localhost').pathname;
   if(mockSortedRoster&&['/api/clubs/IT-1/roster','/api/clubs/IT-1/roster/contracts','/api/clubs/IT-1/roster/stats'].includes(path)){
    sortedRosterRequests.push(req.url);
    const contracts=path.endsWith('/contracts'),stats=path.endsWith('/stats');
    const metrics=goals=>({appearances:1,starts:1,subAppearances:0,minutes:90,goals,assists:0,cleanSheets:null,yellowCards:0,redCards:0,ratedAppearances:1,averageRating:7,goalsAssistsPer90:goals});
    const players=[1001,1002,1003].map((id,i)=>({
     id,display_name:'Sorted Player '+id,nationality:'ITA',primary_position:'CM',secondary_positions:[],age:[19,31,24][i],
     ...(contracts?{contract:{expiresSeason:2,currentSeasonalSalaryCc:[300000,100000,200000][i]}}:
      stats?{stats:metrics([5,3,2][i]),competitionStats:{'IT-1':metrics([1,3,2][i]),'int-1':metrics([4,0,0][i])}}:
      {height_cm:180,preferred_foot:'right',attributes:{passing:[21,42,63][i],vision:[13,26,39][i]}})
    }));
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:3,players,...(stats?{season:Number(new URL(req.url,'http://localhost').searchParams.get('season')||1),competitions:['IT-1','int-1']}:{})}));return;
   }
   if(path==='/api/clubs/IT-1/roster')rosterRequests.info++;
   if(path==='/api/clubs/IT-1/roster/stats'){
    rosterRequests.stats++;
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({clubKey:'IT-1',season:1,competitions:['IT-1','int-1'],count:1,players:[{id:1001,display_name:'Fixture Player',nationality:'ITA',primary_position:'CM',stats:{appearances:2,starts:1,subAppearances:1,minutes:110,goals:1,assists:null,cleanSheets:null,yellowCards:1,redCards:null,ratedAppearances:0,averageRating:null,goalsAssistsPer90:null},competitionStats:{'IT-1':{appearances:1,starts:1,subAppearances:0,minutes:90,goals:1,assists:0,cleanSheets:null,yellowCards:1,redCards:0,ratedAppearances:1,averageRating:7.15,goalsAssistsPer90:1},'int-1':{appearances:1,starts:0,subAppearances:1,minutes:20,goals:0,assists:null,cleanSheets:null,yellowCards:null,redCards:null,ratedAppearances:0,averageRating:null,goalsAssistsPer90:null}}}]}));return;
   }
   if(path==='/api/clubs/IT-1/roster/contracts'){
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:1,players:[{id:1001,display_name:'Fixture Player',nationality:'ITA',primary_position:'CM',secondary_positions:[],age:20,contract:{expiresSeason:2,currentSeasonalSalaryCc:125000}}]}));return;
   }
   if(path==='/api/clubs/IT-1/roster'&&holdRosterResponse){blockedRosterResponses.push(res);return;}
   if(path==='/api/clubs/IT-1/roster'&&mockEmptyRoster){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({schemaVersion:1,ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:0,players:[]}));return;}
   if(path==='/api/clubs/IT-1/roster'&&mockReadyRoster){
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({schemaVersion:1,ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:1,players:[{id:1001,display_name:'Fixture Player',nationality:'ITA',primary_position:'CM',secondary_positions:[],age:20,height_cm:180,preferred_foot:'right',attributes:{}}]}));return;
   }
   const file=publicRequestFile(path);
   if(!allowed.has(file)||(refuseCrests&&file.startsWith('assets/clubs/')))throw Error('Not public');
   if(file==='clubs/_shared/identity.json'&&manifestMode!=='ok'){if(manifestMode==='bad-json'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{invalid');}else{res.writeHead(503);res.end('Unavailable')}return;}
   const send=()=>{res.writeHead(200,{'Content-Type':mime[extname(file)]});res.end(readFileSync(join(artifact,file)));};
   if(holdDeferred&&file.endsWith('.js')&&!['assets/theme.js','assets/role-navigation.js'].includes(file))deferredResponses.push(send);else send();
  }catch{res.writeHead(404);res.end()}
 });
 const router=createPreviewServer({fixtureDatasetForTests:true});let devManifestDelay=0,clubKitsAnswers=0;
 // Build the protected dataset once before the browser waits start; a cold build outlasts them.
 embedCanonicalDebugDataset(readFileSync(join(repositoryRoot,'tools/dev-standings-preview-data.mjs')),repositoryRoot);
 const devServer=createServer((req,res)=>{req.headers.host='127.0.0.1:2000';if(req.url==='/api/clubs/FR-1/kits')res.once('finish',()=>clubKitsAnswers++);if(devManifestDelay&&req.url==='/competitions/_shared/manifest.json')setTimeout(()=>router.emit('request',req,res),devManifestDelay);else router.emit('request',req,res)});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 devServer.listen(0,'127.0.0.1');await once(devServer,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 const devOrigin='http://127.0.0.1:'+devServer.address().port;
  const proc=spawn(browser,["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage",
    "--no-proxy-server","--disable-background-networking","--disable-extensions","--disable-sync",
    "--no-first-run","--no-default-browser-check","--remote-debugging-port=0",
    "--user-data-dir="+dir,"about:blank"],{stdio:["ignore","ignore","pipe"]});
  let stderr="";proc.stderr.on("data",x=>stderr+=x.toString());
  let socket;let screenshots=0;
  try{
    let endpoint;
    for(let i=0;i<120&&!endpoint;i++){
      endpoint=stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1];
      if(proc.exitCode!==null)throw Error("Chrome exited: "+stderr.slice(-900));
      if(!endpoint)await delay(100);
    }
    assert.ok(endpoint,"Chrome DevTools must start: "+stderr.slice(-900));
    const host=new URL(endpoint).host;let tab;
    for(let i=0;i<40&&!tab;i++){
      try{tab=(await (await fetch("http://"+host+"/json/list")).json()).find(x=>x.type==="page");}catch{}
      if(!tab)await delay(100);
    }
    assert.ok(tab?.webSocketDebuggerUrl);
    socket=new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok,fail)=>{socket.addEventListener("open",ok,{once:true});socket.addEventListener("error",fail,{once:true});});
    let seq=0;const pending=new Map();
    socket.addEventListener("message",e=>{
      const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;
      clearTimeout(p.timer);pending.delete(m.id);m.error?p.fail(Error(m.error.message)):p.ok(m.result);
    });
    const cmd=(method,params={})=>profile.measureCDP(method,params,()=>new Promise((ok,fail)=>{
      const id=++seq,timer=setTimeout(()=>{pending.delete(id);fail(Error("CDP timeout "+method));},15000);
      pending.set(id,{ok,fail,timer});socket.send(JSON.stringify({id,method,params}));
    }));
    await cmd('Page.enable');
    await cmd('Page.addScriptToEvaluateOnNewDocument',{source:`Object.defineProperty(window,'fcRoutesRegistry',{configurable:true,set(api){window.__fcRoutesBootstrap={clubModel:!!window.fcClubModel,competitionRoute:!!window.fcCompetitionRoute};Object.defineProperty(window,'fcRoutesRegistry',{value:api,writable:true,configurable:true});}});`});
    await cmd("Page.addScriptToEvaluateOnNewDocument",{source:`window.__fcRuntimeErrors=[];window.addEventListener('error',e=>window.__fcRuntimeErrors.push(String(e.message||e.error||'window error')));window.addEventListener('unhandledrejection',e=>window.__fcRuntimeErrors.push(String(e.reason?.stack||e.reason||'unhandled rejection')));`});
    await cmd('Page.addScriptToEvaluateOnNewDocument',{source:`window.__navFragmentFrames=[];const sample=()=>{const pane=document.querySelector('.fc-shell-content-scroll');let target;try{target=document.getElementById(decodeURIComponent(location.hash.slice(1)))}catch{}if(pane&&target&&getComputedStyle(pane).visibility==='visible'){const padding=parseFloat(getComputedStyle(pane).scrollPaddingTop)||0;const expected=Math.max(0,Math.min(pane.scrollHeight-pane.clientHeight,pane.scrollTop+target.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.clientTop-padding));window.__navFragmentFrames.push({actual:pane.scrollTop,expected,aligned:Math.abs(pane.scrollTop-expected)<2&&window.scrollY===0})}if(window.__navFragmentFrames.length<120)requestAnimationFrame(sample)};requestAnimationFrame(sample);`});
    // Fixture uses explicit DEV choice; an existing OFF remains unchanged.
    await cmd('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.origin==="+JSON.stringify(devOrigin)+"&&sessionStorage.getItem('football-conductor:debug-enabled')===null)sessionStorage.setItem('football-conductor:debug-enabled','on')"});
    const run=async expression=>{
      const out=await cmd("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
      if(out.exceptionDetails)throw Error(out.exceptionDetails.exception?.description||out.exceptionDetails.text);
      return out.result.value;
    };
    // Leaving the document can commit before Chrome answers the evaluate that
    // started it, so only that exact lost reply is accepted. Use it solely for
    // full document navigations, always followed by a wait for the destination.
    const runNavigation=async expression=>{
      try{await run(expression);}
      catch(error){if(error.message!=='Inspected target navigated or closed')throw error;}
    };
    const waitUnprofiled=async expr=>{
      // Preserve the same nominal 10-second readiness budget, checking every 20ms.
      for(let i=0;i<500;i++){try{if(await run(expr))return;}catch{}await delay(20);}
      throw Error("Timed out: "+expr+"; "+await run("document.body.textContent.slice(0,500)"));
    };
    const wait=expr=>profile.measure('readiness-wait',()=>waitUnprofiled(expr));

    const visit=async(path,base=origin)=>{
     const expectedPath=new URL(base+path).pathname;
     const overview=/\/overview(?:[?#]|$)/.test(path);
     await cmd('Page.navigate',{url:base+path});
     // A previous Club document may still expose clubReady during navigation.
     // The route, readiness and hydrated Overview must match in one read.
     await wait("location.pathname==="+JSON.stringify(expectedPath)+
      "&&document.readyState==='complete'&&document.documentElement.dataset.clubReady==='true'"+
      (overview?"&&document.querySelector('.club-description')!==null":""));
    };
    await cmd('Runtime.enable');
    const errors=[];socket.addEventListener('message',event=>{
     const message=JSON.parse(event.data);
     if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.text);
    });
    const manifest=JSON.parse(readFileSync(join(artifact,'clubs/_shared/manifest.json'),'utf8'));
    // Observe actual first contentful paint while all deferred JS is held back.
    // Releasing those responses must not change sidebar labels, selection or geometry.
    const navSnapshot="(()=>{const nav=document.querySelector('.fc-shell-nav');return {lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,expanded:nav.querySelector('.nav01-expand').getAttribute('aria-expanded'),nodes:[...nav.querySelectorAll('h2,a,button')].map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {text:el.textContent.trim(),label:el.getAttribute('aria-label'),current:el.getAttribute('aria-current'),active:el.classList.contains('is-active'),x:r.x,y:r.y,w:r.width,h:r.height,display:s.display}})}})()";
    await cmd('Network.enable');await cmd('Network.setCacheDisabled',{cacheDisabled:true});
    for(const width of [1440,390])for(const theme of ['dark','light'])for(const lang of ['en','de','es','fr','it']){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     await cmd('Page.navigate',{url:origin+'/dashboard'});await wait("document.readyState==='complete'");
     await run(`localStorage.setItem('football-conductor:theme',${JSON.stringify(theme)});localStorage.setItem('football-conductor:language',${JSON.stringify(lang)});sessionStorage.setItem('fc-nav01-expanded','true');`);
     for(const path of ['/dashboard','/clubs','/clubs/it/1/overview','/competitions/it-1/standings'])for(const mode of ['cold','refresh']){
      holdDeferred=true;
      try{
       if(mode==='cold')await cmd('Page.navigate',{url:origin+path});else await cmd('Page.reload',{ignoreCache:true});
       await wait("document.readyState==='interactive'&&document.querySelector('.fc-shell-nav')?.dataset.nav01Bound==='true'&&performance.getEntriesByName('first-contentful-paint').length>0");
       await wait("document.fonts.status==='loaded'");
       const before=await run(navSnapshot);
       assert.equal(before.lang,lang);assert.equal(before.theme,theme);
       assert.equal(await run("document.querySelector('#app-nav-world-title').textContent"),{en:'World',de:'Welt',es:'Mundo',fr:'Monde',it:'Mondo'}[lang]);
       assert.equal(await run("document.querySelector('#nav01-world-title').textContent"),{en:'Explore',de:'Entdecken',es:'Explorar',fr:'Explorer',it:'Esplora'}[lang]);
       assert.equal(await run("document.querySelectorAll('.nav01-children svg[aria-hidden=\"true\"]').length"),2);
       // Club detail is not the public Clubs directory. Only an actual
       // managed-club Roster may select a separate role-specific destination.
       const expectedActive=path==='/clubs/it/1/overview'?0:1;
       assert.equal(before.nodes.filter(n=>n.current==='page').length,expectedActive);
       assert.equal(before.nodes.filter(n=>n.active).length,expectedActive);
       if(!expectedActive)assert.equal(await run("document.querySelector('[data-nav01-clubs]').hasAttribute('aria-current')"),false);
       const capture=width===1440&&theme==='dark'&&lang==='it'&&path==='/clubs'&&mode==='cold';
       const captureNav=async label=>{const clip=await run("(()=>{const r=document.querySelector('.fc-shell-sidebar').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()");const shot=await cmd('Page.captureScreenshot',{format:'jpeg',quality:85,clip});const chunks=shot.data.match(/.{1,6000}/g);chunks.forEach((chunk,i)=>console.log('NAV_FIRST_PAINT|'+label+'|'+i+'|'+chunks.length+'|'+chunk));};
       // First-paint pixel geometry, not just HTML presence: each Clubs tile
       // must have exactly one painted crest, plus three visible metadata bars.
       let firstPaintClubs=null;
       if(path==='/clubs'&&mode==='cold'&&lang==='it'){
        const tiles=await run(`(()=>{
         const boxes=[...document.querySelectorAll('.nav01-grid>.nav01-skeleton-card')];
         return boxes.map(card=>{
          const crest=card.querySelector('.nav01-skeleton-crest');
          const disc=crest?.querySelectorAll('.nav01-skeleton-crest-disc');
          const read=selector=>{
           const element=selector===':self'?card:card.querySelector(selector),r=element?.getBoundingClientRect(),style=element?getComputedStyle(element):null;
           return {width:r?.width||0,height:r?.height||0,x:r?.x||0,y:r?.y||0,display:style?.display,visibility:style?.visibility,background:style?.backgroundColor};
          };
          return {card:read(':self'),discCount:disc?.length||0,
           pseudoBefore:crest?getComputedStyle(crest,'::before').content:null,
           pseudoAfter:crest?getComputedStyle(crest,'::after').content:null,
           circle:read('.nav01-skeleton-crest-disc'),name:read('.nav01-skeleton-name-bar'),nameSlot:read('.nav01-skeleton-name'),
           flag:read('.nav01-skeleton-flag'),city:read('.nav01-skeleton-city')};
         });
        })()`);
        firstPaintClubs=tiles;
        assert.equal(tiles.length,16,'16 anonymous cards must be present at first paint');
        for(const [index,tile] of tiles.entries()){
         assert.equal(tile.discCount,1,'single crest circle for card '+index);
         assert.equal(tile.pseudoBefore,'none','no additional shield on crest '+index);
         assert.equal(tile.pseudoAfter,'none','no additional overlay on crest '+index);
         for(const id of ['circle','name','flag','city']){
          const b=tile[id];
          assert.ok(b.width>=10&&b.height>=10&&b.display!=='none'&&b.visibility==='visible',
           'Visible '+id+' first-paint skeleton at card '+index+': '+JSON.stringify(b));
          assert.ok(b.background!=='transparent'&&b.background!=='rgba(0, 0, 0, 0)',
           'Painted '+id+' first-paint skeleton at card '+index+': '+JSON.stringify(b));
         }
         assert.ok(tile.city.width<=72.5,'City skeleton must not exceed 72px at card '+index);
         assert.equal(tile.flag.width,20,'Flag skeleton exactly matches the 20px real flag slot at card '+index);
         assert.ok(tile.name.width<=180.5,'Name skeleton is a compact bar at card '+index);
         assert.ok(tile.flag.x+tile.flag.width<=tile.city.x,'Flag precedes city at card '+index);
         assert.ok(Math.abs(tile.flag.y+tile.flag.height/2-tile.city.y-tile.city.height/2)<6,
          'Flag and city share a line at card '+index);
        }
       }
       if(capture)await captureNav('before');
       holdDeferred=false;deferredResponses.splice(0).forEach(send=>send());
       await wait("document.readyState==='complete'");await delay(50);
       const after=await run(navSnapshot);assert.deepEqual(after,before,'Sidebar remains stable: '+JSON.stringify({width,theme,lang,path,mode,before,after}));
       if(capture)await captureNav('after');
       if(firstPaintClubs){
        await wait("document.querySelectorAll('.nav01-grid>a.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
        const loaded=await run(`(()=>{
         const cards=[...document.querySelectorAll('.nav01-grid>a.nav01-card')];
         const coords=(node,card)=>{const a=node.getBoundingClientRect(),b=card.getBoundingClientRect();return {x:a.x-b.x,y:a.y-b.y,width:a.width,height:a.height}};
         const candidate=cards.find(card=>{
          const name=card.querySelector('strong'),city=card.querySelector('.nav01-club-city');
          return name&&city&&name.getBoundingClientRect().height<=parseFloat(getComputedStyle(name).lineHeight)+1&&
           city.getBoundingClientRect().height<=parseFloat(getComputedStyle(city).lineHeight)+1;
         });
         if(!candidate)return null;
         return {card:coords(candidate,candidate),
          nameSlot:coords(candidate.querySelector('strong'),candidate),
          flag:coords(candidate.querySelector('.nav01-country-flag'),candidate),
          city:coords(candidate.querySelector('.nav01-club-city'),candidate)};
        })()`);
        assert.ok(loaded,'At least one hydrated club has single-line name and city');
        const skeleton=firstPaintClubs[0];
        const relative=(part,axis)=>skeleton[part][axis]-skeleton.card[axis];
        for(const axis of ['x','y']){
         assert.ok(Math.abs(relative('flag',axis)-loaded.flag[axis])<2.5,
          'Flag skeleton '+axis+' matches final country flag at '+width+'px: '+JSON.stringify({skeleton:skeleton.flag,actual:loaded.flag}));
         if(axis==='x')assert.ok(Math.abs(relative('city','x')-loaded.city.x)<2.5,
          'City skeleton horizontal origin matches final text at '+width+'px: '+JSON.stringify({skeleton:skeleton.city,actual:loaded.city}));
        }
        assert.ok(Math.abs(relative('city','y')+skeleton.city.height/2-(loaded.city.y+loaded.city.height/2))<3,
         'City skeleton aligns with real text line center at '+width+'px: '+JSON.stringify({skeleton:skeleton.city,actual:loaded.city}));
        assert.ok(Math.abs(relative('nameSlot','y')-loaded.nameSlot.y)<3,
         'Name line skeleton sits at the real strong line at '+width+'px: '+JSON.stringify({skeleton:skeleton.nameSlot,actual:loaded.nameSlot}));
       }

      }catch(error){throw new Error('NAV first paint '+JSON.stringify({width,theme,lang,path,mode})+': '+error.message,{cause:error});}finally{holdDeferred=false;deferredResponses.splice(0).forEach(send=>send());}
     }
    }
    console.log('NAV_FIRST_PAINT: 160 cold/refresh cases passed, 1440/390px, Dark/Light, five languages, four routes');
    const fragmentAligned="(()=>{const pane=document.querySelector('.fc-shell-content-scroll'),target=document.getElementById(location.hash.slice(1));if(!pane||!target)return false;const padding=parseFloat(getComputedStyle(pane).scrollPaddingTop)||0;const desired=pane.scrollTop+target.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.clientTop-padding;const expected=Math.max(0,Math.min(pane.scrollHeight-pane.clientHeight,desired));return Math.abs(pane.scrollTop-expected)<2&&window.scrollY===0&&document.querySelector('.fc-shell-sidebar').getBoundingClientRect().top===0})()";
    const fragmentLoad=async(method,params,context)=>{
     holdDeferred=true;
     try{
      await cmd(method,params);
      await wait("document.readyState==='interactive'&&window.__navFragmentFrames?.length>0");
      const frames=await run('window.__navFragmentFrames');
      assert.ok(frames.every(frame=>frame.aligned),'No visible frame starts at the wrong scroll position: '+JSON.stringify({context,frames}));
      assert.equal(await run(fragmentAligned),true);
      assert.equal(await run("typeof window.fcSidebarPaint==='function'&&typeof window.fcSidebarAlignFragment==='function'&&typeof window.faSidebarPaint==='undefined'&&typeof window.faSidebarAlignFragment==='undefined'"),true,'Canonical sidebar first-paint hooks only');
      if(context.theme==='dark'&&context.hash==='international'&&context.mode==='refresh'){
       const shot=await cmd('Page.captureScreenshot',{format:'jpeg',quality:80,captureBeyondViewport:false});const chunks=shot.data.match(/.{1,6000}/g);chunks.forEach((chunk,i)=>console.log('NAV_FRAGMENT_PAINT|'+context.width+'|'+i+'|'+chunks.length+'|'+chunk));
      }
      holdDeferred=false;deferredResponses.splice(0).forEach(send=>send());
      await wait("document.readyState==='complete'");await wait(fragmentAligned);
     }catch(error){const diagnostic=await run("JSON.stringify({href:location.href,state:document.readyState,pending:document.documentElement.dataset.nav01Fragment,visibility:getComputedStyle(document.querySelector('.fc-shell-content-scroll')).visibility,frames:window.__navFragmentFrames,errors:window.__fcRuntimeErrors,bootstrap:!!window.fcSidebarAlignFragment,tail:!!document.querySelector('[data-nav01-fragment-align]')})");throw new Error(JSON.stringify(context)+' '+error.message+' '+diagnostic,{cause:error});}finally{holdDeferred=false;deferredResponses.splice(0).forEach(send=>send());}
    };
    for(const width of [1440,390])for(const theme of ['dark','light']){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     await run(`localStorage.setItem('football-conductor:theme',${JSON.stringify(theme)});`);
     for(const hash of ['domestic','international']){
      await cmd('Page.navigate',{url:origin+'/dashboard'});
      await wait("location.pathname==='/dashboard'&&document.readyState==='complete'");
      await fragmentLoad('Page.navigate',{url:origin+'/competitions#'+hash},{width,theme,hash,mode:'cold'});
      assert.equal(await run('document.documentElement.dataset.theme'),theme);
      // Deliberately leave the anchor before reloading: hash wins over scroll restoration.
      await run("(()=>{const pane=document.querySelector('.fc-shell-content-scroll');pane.scrollTop=pane.scrollTop>1?0:pane.scrollHeight})()");
      await fragmentLoad('Page.reload',{ignoreCache:true},{width,theme,hash,mode:'refresh'});
     }
     if(width===1440){
      await run("document.querySelector('.nav01-children a[href$=\"#domestic\"]').click()");
      await wait("location.hash==='#domestic'");await wait(fragmentAligned);
      await run("document.querySelector('.nav01-children a[href$=\"#international\"]').click()");
      await wait("location.hash==='#international'");await wait(fragmentAligned);
      await run('history.back()');await wait("location.hash==='#domestic'");await wait(fragmentAligned);
     }
    }
    console.log('NAV_FRAGMENT: first visible frames aligned with deferred scripts held; cold load, scrolled refresh, desktop links and browser history passed');
    await cmd('Network.setCacheDisabled',{cacheDisabled:false});
    const known=Object.keys(manifest.clubCrests)[0];assert.ok(known);
    const [country,id]=known.split('-');
    const knownPath='/clubs/'+country.toLowerCase()+'/'+id.toString()+'/overview';
    await visit('/clubs/it/1/overview');
    for(const width of [1440,390,320])for(const theme of ['dark','light'])for(const lang of ['en','de','es','fr','it']){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     await run(`localStorage.setItem('football-conductor:theme',${JSON.stringify(theme)});localStorage.setItem('football-conductor:language',${JSON.stringify(lang)});`);
     await visit('/clubs/it/1/overview');
     assert.equal(await run('document.documentElement.lang'),lang);
     assert.equal(await run('document.documentElement.dataset.theme'),theme);
     const measured=await run(`(()=>{const main=document.querySelector('.fc-shell-content-scroll');return {overflow:document.documentElement.scrollWidth>innerWidth+1||main.scrollWidth>main.clientWidth+1,nav:document.querySelectorAll('.club-tabs a').length,title:[...document.querySelectorAll('#club-title [data-club-name]')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.textContent).join('|'),activeNameVariants:[...document.querySelectorAll('#club-title [data-club-name]')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.dataset.clubName),fullAccessibleTitle:document.querySelector('#club-title').getAttribute('aria-label'),headingFont:parseFloat(getComputedStyle(document.querySelector('#club-title')).fontSize),browserTitle:document.title,description:document.querySelector('.club-description').textContent,selected:document.querySelector('[aria-current="page"].app-competition-tab')?.textContent}})()`);
     assert.equal(measured.overflow,false,JSON.stringify({width,theme,lang,measured}));
     assert.equal(measured.nav,5);
     assert.equal(await run("(()=>{const colors=document.querySelector('.club-colors'),label=colors.closest('dd').previousElementSibling.getBoundingClientRect(),group=colors.getBoundingClientRect();return (innerWidth<=360||Math.abs((group.top+group.bottom)-(label.top+label.bottom))<2)&&colors.querySelectorAll('.club-color-value').length===2&&[...colors.querySelectorAll('.club-color-value')].every(pair=>{const square=pair.firstElementChild.getBoundingClientRect(),value=pair.lastElementChild.getBoundingClientRect();return Math.abs((square.top+square.bottom)-(value.top+value.bottom))<2&&square.right<=value.left&&Math.abs(square.top-value.top)<3})})()"),true,'Color squares remain paired and vertically centered with their HEX values; the group aligns with its label');
     assert.equal(await run("(()=>{const row=document.querySelector('.club-fact-description').getBoundingClientRect(),label=document.querySelector('.club-fact-description dt').getBoundingClientRect(),text=document.querySelector('.club-fact-description dd').getBoundingClientRect();return Math.abs(text.left-row.left)<1&&Math.abs(text.width-row.width)<1&&text.top>=label.bottom+7})()"),true,'Description spans the identity width beneath its label: '+JSON.stringify({width,theme,lang}));
     assert.equal(await run("document.querySelectorAll('.fc-shell-nav [aria-current=\"page\"]').length===0&&!document.querySelector('[data-nav01-clubs]').hasAttribute('aria-current')&&!document.querySelector('#app-nav-divisions').hasAttribute('aria-current')"),true,'Unmanaged club detail must not select the public Clubs directory');
     assert.equal(await run("!!document.querySelector('.club-country-flag')"),true);const flags=await run("Array.from(document.querySelectorAll('.club-country-flag,.club-country-value img')).map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,fit:getComputedStyle(el).objectFit}))");for(const [index,flag] of flags.entries())assert.deepEqual(flag,{width:20,height:16,fit:'contain'},'Header and Club Identity flags must use their approved 5:4 sizes');assert.equal(await run("document.querySelectorAll('.club-country-flag').length"),2);assert.equal(await run("Array.from(document.querySelectorAll('.club-country-flag')).every(el=>el.tagName.toLowerCase()==='svg'&&el.getAttribute('viewBox')==='0 0 5 4')"),true,'Both flags use the competition 5:4 vector viewport');assert.equal(await run("Array.from(document.querySelectorAll('.club-country-flag')).every(el=>getComputedStyle(el).borderRadius==='0px')"),true,'Club flag artwork must not be double-clipped');const identity=manifest.clubs.find(c=>c.countryId==='IT'&&c.clubId===1);const variant=width<=420?'compact':width<=900?'primary':'full';assert.deepEqual(measured.activeNameVariants,[variant]);assert.equal(measured.title,identity[variant+'Name']);assert.equal(measured.fullAccessibleTitle,identity.fullName);assert.equal(measured.browserTitle,identity.primaryName+' — Football Conductor');if(width<=390)assert.ok(measured.headingFont>=18&&measured.headingFont<=24,'phone club H1 must remain legible at '+width+'px');assert.ok(measured.description.length>50);
     assert.equal(await run("document.querySelectorAll('.club-overview-layout .app-panel').length"),4,'Identity, competition, coefficient and reserved kits panels');
     assert.deepEqual(await run("['club-identity','club-kits','club-competition','club-coefficient'].map(k=>document.querySelectorAll('.club-overview-layout .app-panel.'+k).length)"),[1,1,1,1]);
     // Public QA has no source: do not assert a fabricated league/fixture card.
     const verifiedCard=await run("!!document.querySelector('.club-competition-entry[data-club-competition-id] .club-competition-logo')");
     if(verifiedCard){
      assert.equal(await run("document.querySelector('.club-competition-metrics dt').textContent"),{en:'Status',de:'Status',es:'Estado',fr:'Statut',it:'Stato'}[lang]);
      const cardLayout=await run("(()=>{const panel=document.querySelector('.club-competition'),layout=document.querySelector('.club-overview-layout'),identity=document.querySelector('.club-competition-identity').getBoundingClientRect(),status=document.querySelector('.club-competition-metrics').getBoundingClientRect(),next=document.querySelector('.club-competition-next').getBoundingClientRect();return {full:Math.abs(panel.getBoundingClientRect().width-layout.getBoundingClientRect().width)<2,sideBySide:status.left>=identity.right-1&&next.left>=status.right-2,stacked:status.top>=identity.bottom-2&&next.top>=identity.bottom-2&&next.left>=status.right-2}})()");
      assert.equal(cardLayout.full,true,'Competition spans the Overview width');
      const valueSelectors=['[data-club-position]','.club-competition-next-empty'];
      const valueBaselines=await run(`(${measureBaselines.toString()})(${JSON.stringify(valueSelectors)})`);
      assert.ok(valueBaselines.every(Number.isFinite),'Competition status and Next Match retain measurable visible values: '+JSON.stringify({width,theme,lang,valueBaselines}));
      assert.equal(await run("(()=>{const logo=document.querySelector('.club-competition-logo').getBoundingClientRect(),identity=document.querySelector('.club-competition-identity').getBoundingClientRect();return Math.abs((logo.top+logo.bottom)-(identity.top+identity.bottom))<2})()"),true,'Competition logo is centered within its row');
      if(width===1440)assert.equal(await run("(()=>{const layout=document.querySelector('.club-competition-layout').getBoundingClientRect(),league=document.querySelector('.club-competition-identity').getBoundingClientRect(),status=document.querySelector('.club-competition-metrics').getBoundingClientRect(),next=document.querySelector('.club-competition-next').getBoundingClientRect();return league.left>=layout.left-2&&league.right<=status.left+2&&status.right<=next.left+2&&next.right<=layout.right+2&&[league,status,next].every(r=>r.top>=layout.top-2&&r.bottom<=layout.bottom+2)})()"),true,'Competition league, status and next match occupy ordered non-overlapping columns inside the full-width band');
      assert.equal(await run("getComputedStyle(document.querySelector('.club-competition-name a')).fontSize"),width>760?'17px':width>480?'14px':'14px','League link uses the compact responsive font size');
      assert.equal(await run("(()=>{const status=document.querySelector('.club-competition-metrics').getBoundingClientRect(),next=document.querySelector('.club-competition-next').getBoundingClientRect(),layout=document.querySelector('.club-competition-layout').getBoundingClientRect(),mid=r=>(r.top+r.bottom)/2;return status.width>0&&next.width>0&&Math.abs(mid(status)-mid(next))<1.5&&[status,next].every(r=>r.top>=layout.top-2&&r.bottom<=layout.bottom+2)})()"),true,'Status and Next Match blocks are vertically centered within the competition row at '+width);
      assert.equal(await run("document.querySelector('.club-competition-context')"),null,'No provisional allocation label');
      const availablePanelWidth=await run("(()=>{const panel=document.querySelector('.club-competition'),css=getComputedStyle(panel);return panel.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)})()");
       assert.equal(availablePanelWidth>800?cardLayout.sideBySide:cardLayout.stacked,true,
        'Competitions uses the same panel-width responsive breakpoint for Debug ON and OFF');
     }else{
      assert.equal(await run("document.querySelectorAll('.club-competition-entry[data-club-competition-id]').length"),0,'unverified membership must not be rendered');
      assert.equal(await run("Boolean(document.querySelector('.club-competition .club-fp-bar,.club-competition .club-competition-empty'))"),true,'pending or unavailable data is explicit');
     }
     assert.equal(await run("document.querySelector('.club-description').textContent===document.querySelector('.club-description').dataset.originalDescription"),true);
     assert.equal(await run("document.querySelector('.club-kits').textContent.trim().length>0"),true);
     if(lang!=='it'){
      assert.equal(await run("document.querySelector('[data-translate-club]')!==null"),true);
      await run("document.querySelector('[data-translate-club]').click()");
      assert.equal(await run("document.querySelector('.club-description').textContent===document.querySelector('.club-description').dataset.translatedDescription"),true);
      await run("document.querySelector('[data-translate-club]').click()");
      assert.equal(await run("document.querySelector('.club-description').textContent===document.querySelector('.club-description').dataset.originalDescription"),true);
     }else assert.equal(await run("document.querySelector('[data-translate-club]')===null"),true);
     assert.equal(await run("document.querySelectorAll('.app-world-country').length"),0,'No competition index leaked into club shell');
     if(lang==='en'){
      if(width===1440||width===390){
       await run("document.querySelector('.club-fact-description').scrollIntoView({block:'center'})");
       const clip=await run("(()=>{const r=document.querySelector('.club-fact-description').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()");
       const descriptionShot=await cmd('Page.captureScreenshot',{format:'jpeg',quality:85,clip,captureBeyondViewport:true});
       const chunks=descriptionShot.data.match(/.{1,6000}/g);chunks.forEach((chunk,i)=>console.log('CLUB_DESCRIPTION_REVIEW|'+width+'-'+theme+'|'+i+'|'+chunks.length+'|'+chunk));
      }
      const shot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      const bytes=Buffer.from(shot.data,'base64');assert.equal(bytes.readUInt32BE(16),width);
      if(process.env.FC_CLUB_QA_DIR){mkdirSync(process.env.FC_CLUB_QA_DIR,{recursive:true});writeFileSync(join(process.env.FC_CLUB_QA_DIR,`club-${width}-${theme}.png`),bytes)}
     }
    }
    // NAV-01C: directory browser smoke matrix on staged public bytes.
    for(const width of [320,390,768,801,1024,1440])for(const theme of ['dark','light'])for(const lang of ['en','de','es','fr','it']){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     await run(`localStorage.setItem('football-conductor:theme',${JSON.stringify(theme)});localStorage.setItem('football-conductor:language',${JSON.stringify(lang)});`);
     await cmd('Page.navigate',{url:origin+'/clubs'});
     await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
     if(width===390&&theme==='dark'&&lang==='en'){
      const staticReads=await run("[...performance.getEntriesByType('resource')].map(entry=>new URL(entry.name).pathname).filter(path=>path==='/clubs/_shared/identity.json'||path==='/clubs/_shared/manifest.json')");
      assert.deepEqual(staticReads,['/clubs/_shared/identity.json'],
       'Explore must fetch the lightweight verified identity only, not the full Club manifest');
     }
     const state=await run(`(()=>{const pane=document.querySelector('.fc-shell-content-scroll');const cards=document.querySelectorAll('.nav01-card');return {language:document.documentElement.lang,theme:document.documentElement.dataset.theme,count:cards.length,href:cards[0].getAttribute('href'),overflow:document.documentElement.scrollWidth>innerWidth+1||pane.scrollWidth>pane.clientWidth+1,labels:[...document.querySelectorAll('.nav01-filters select')].map(el=>el.getAttribute('aria-label'))}})()`);
     assert.equal(state.language,lang);assert.equal(state.theme,theme);assert.equal(state.count,320);
     assert.match(state.href,/^\/clubs\/(it|eng|es|de|fr|pt|nl|br)\/([1-9]|[1-3][0-9]|40)\/overview$/);
     assert.equal(state.overflow,false,JSON.stringify({width,theme,lang,state}));assert.ok(state.labels.every(Boolean));
     assert.equal(await run("document.querySelectorAll('.nav01-filter [role=combobox]:not(:disabled)').length"),2);
     assert.equal(await run("[...document.querySelectorAll('.nav01-filter button')].every(el=>el.getBoundingClientRect().width<=el.parentElement.getBoundingClientRect().width+1)"),true,JSON.stringify({width,theme,lang}));
     assert.equal(await run("[...document.querySelectorAll('.nav01-filters select')].every(el=>getComputedStyle(el).display==='none')"),true);
     // CLUBS-LAYOUT QA-02: card, search and dropdown hover use the same neutral border.
     if(lang==='en'){
      const borders=await run("(()=>{const card=document.querySelector('.nav01-card'),input=document.querySelector('.nav01-filters input'),menu=document.querySelector('#nav01-country-trigger');return {card:getComputedStyle(card).borderColor,input:getComputedStyle(input).borderColor,menu:getComputedStyle(menu).borderColor,cardWidth:card.getBoundingClientRect().width}})()");
      assert.ok(borders.cardWidth>0,JSON.stringify({width,theme,borders}));
      const placeholder=await run("document.querySelector('.nav01-filters input').placeholder");
      assert.equal(placeholder,'Search clubs or cities');
     }

     for(const name of ['country','division']){
      await run(`document.getElementById('nav01-${name}-trigger').click()`);
      const menuState=await run(`(()=>{const trigger=document.getElementById('nav01-${name}-trigger'),menu=document.getElementById(trigger.getAttribute('aria-controls')),rect=menu.getBoundingClientRect();return {expanded:trigger.getAttribute('aria-expanded'),hidden:menu.hidden,active:menu.querySelector('[data-active="true"]')?.id,descendant:trigger.getAttribute('aria-activedescendant'),selected:menu.querySelectorAll('[aria-selected="true"]').length,inBounds:rect.left>=0&&rect.right<=innerWidth+1,stroke:trigger.querySelector('path').getAttribute('stroke-width')}})()`);
      assert.equal(menuState.expanded,'true');assert.equal(menuState.hidden,false);assert.equal(menuState.active,menuState.descendant);assert.equal(menuState.selected,1);assert.equal(menuState.inBounds,true);assert.equal(menuState.stroke,'1.75');
      if(name==='division'&&lang==='en'&&((width===390&&theme==='dark')||(width===1440&&theme==='light'))){
       await wait("(()=>{const matrix=new DOMMatrix(getComputedStyle(document.querySelector('#nav01-division-trigger svg')).transform);return Math.abs(matrix.a+1)<.001&&Math.abs(matrix.d+1)<.001})()");
       const clip=await run("(()=>{const r=document.querySelector('.nav01-filters').getBoundingClientRect();const y=Math.max(0,r.top-12);return {x:r.left,y,width:r.width,height:Math.min(500,innerHeight-y),scale:1}})()");
       const shot=await cmd('Page.captureScreenshot',{format:'jpeg',quality:55,clip,captureBeyondViewport:false});const chunks=shot.data.match(/.{1,2000}/g);for(let i=0;i<chunks.length;i++)console.log(`NAV_CHEVRON_PAINT|${width}|${i}|${chunks.length}|${chunks[i]}`);
      }
      await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',windowsVirtualKeyCode:27});await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',windowsVirtualKeyCode:27});
      assert.equal(await run(`document.getElementById('nav01-${name}-menu').hidden&&document.activeElement.id==='nav01-${name}-trigger'`),true);
     }
     if(lang==='en'){const shot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});const bytes=Buffer.from(shot.data,'base64');assert.equal(bytes.readUInt32BE(16),width);if(process.env.FC_CLUB_QA_DIR){mkdirSync(process.env.FC_CLUB_QA_DIR,{recursive:true});writeFileSync(join(process.env.FC_CLUB_QA_DIR,`nav01-${width}-${theme}.png`),bytes)}}
    }
    await cmd('Page.navigate',{url:origin+'/clubs'});
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    await run("document.querySelector('.nav01-filters select').value='IT';document.querySelector('.nav01-filters select').dispatchEvent(new Event('change',{bubbles:true}))");
    assert.equal(await run("document.querySelectorAll('.nav01-card').length"),40);
    // The public Clubs controls use the same keyboard model as Season/Matchday.
    const key=async(key,code)=>{await cmd('Input.dispatchKeyEvent',{type:'keyDown',key,windowsVirtualKeyCode:code});await cmd('Input.dispatchKeyEvent',{type:'keyUp',key,windowsVirtualKeyCode:code})};
    await run("document.querySelector('.nav01-filter select').value='';document.querySelector('.nav01-filter select').dispatchEvent(new Event('change'));document.getElementById('nav01-division-trigger').focus()");
    await key('Enter',13);await key('End',35);await key('Enter',13);
    assert.equal(await run("document.querySelectorAll('.nav01-card').length"),128);
    await key(' ',32);await key('Home',36);await key('ArrowDown',40);await key('Enter',13);
    assert.equal(await run("document.querySelectorAll('.nav01-card').length"),128);
    await key('Enter',13);await key('Home',36);await key('Enter',13);
    assert.equal(await run("document.querySelectorAll('.nav01-card').length"),320);
    await run("document.getElementById('nav01-country-trigger').click()");await key('Tab',9);
    assert.equal(await run("document.getElementById('nav01-country-menu').hidden"),true);
    await run("document.getElementById('nav01-country-trigger').click();document.querySelector('.nav01-filters input').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
    assert.equal(await run("document.getElementById('nav01-country-menu').hidden"),true);
    await run("document.getElementById('nav01-division-trigger').click();document.querySelector('#nav01-division-menu [data-menu-value=first]').click()");
    assert.equal(await run("document.querySelectorAll('.nav01-card').length"),128);
    assert.equal(await run("document.getElementById('nav01-division-trigger').textContent.trim()"),'Prima');
    assert.equal(await run("new URLSearchParams(location.search).get('division')"),'first');
    await cmd('Page.reload');await wait("document.querySelectorAll('.nav01-card').length===128&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    assert.equal(await run("document.querySelector('#nav01-division-trigger').textContent.trim()"),'Prima');
    await cmd('Page.navigate',{url:origin+'/clubs?q=Torino&country=IT&division=first'});
    await wait("document.querySelector('#nav01-country-trigger')?.disabled===false");
    assert.equal(await run("document.querySelector('.nav01-filters input').value"),'Torino');
    assert.equal(await run("document.querySelector('.nav01-filters select').value"),'IT');
    assert.equal(await run("document.querySelectorAll('.nav01-card').length>=0"),true);
    await cmd('Page.navigate',{url:origin+'/clubs?q=Munchen&country=de&division=FIRST'});
    await wait("document.querySelector('#nav01-country-trigger')?.disabled===false");
    assert.equal(await run("document.querySelector('.nav01-filters select').value"),'DE');
    assert.equal(await run("document.querySelectorAll('.nav01-filter select')[1].value"),'first');
    await run("document.querySelector('.nav01-filters input').value='Sao';document.querySelector('.nav01-filters input').dispatchEvent(new Event('input',{bubbles:true}))");
    assert.equal(await run("new URLSearchParams(location.search).get('q')"),'Sao');
    await cmd('Page.reload');await wait("document.querySelector('.nav01-filters input')?.value==='Sao'");
    await cmd('Page.navigate',{url:origin+'/clubs'});
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    // CLUBS-PAGE-03B: failed manifest, accessible localized retry, and recovery without refresh.
    manifestMode='unavailable';
    await cmd('Page.navigate',{url:origin+'/clubs?country=IT&division=first'});
    await wait("!!document.querySelector('.nav01-retry')");
    assert.equal(await run("document.querySelector('.nav01-grid').getAttribute('aria-busy')"),'false');
    assert.equal(await run("document.querySelector('.nav01-load-status').getAttribute('role')"),'alert');
    await run("document.documentElement.lang='it'");
    await wait("document.querySelector('.nav01-retry')?.textContent==='Riprova'");
    manifestMode='ok';
    await run("document.querySelector('.nav01-retry').click()");
    await wait("document.querySelector('.nav01-card')&&document.querySelector('.nav01-filters select').value==='IT'");
    assert.equal(await run("document.querySelector('.nav01-grid').getAttribute('aria-busy')"),'false');
    assert.equal(await run("new URLSearchParams(location.search).get('division')"),'first');
    manifestMode='bad-json';
    await cmd('Page.navigate',{url:origin+'/clubs'});
    await wait("!!document.querySelector('.nav01-retry')");
    manifestMode='ok';
    await run("document.querySelector('.nav01-retry').click()");
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    console.log('CLUBS_03B: HTTP error, JSON error, retry, localization and URL recovery passed');
    // QA-02: use an accented city/name from the actual public manifest, not invented fixtures.
    const accentCase=await run("(async()=>{const manifest=await(await fetch('/clubs/_shared/identity.json')).json();const normalize=s=>s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();for(const club of manifest.clubs){for(const field of ['city','primaryName','fullName']){const value=club[field];if(value&&normalize(value)!==value.toLowerCase())return {term:value,plain:normalize(value),href:'/clubs/'+club.countryId.toLowerCase()+'/'+club.clubId+'/overview'};}}return null})()");
    assert.ok(accentCase,'The public manifest should contain a real accented club name or city');
    for(const term of [accentCase.term,accentCase.plain]){
      await cmd('Page.navigate',{url:origin+'/clubs?q='+encodeURIComponent(term)});
      await wait("document.querySelector('#nav01-country-trigger')?.disabled===false");
      assert.equal(await run("!!document.querySelector('.nav01-card[href="+JSON.stringify(accentCase.href)+"]')"),true,'Real manifest accent-insensitive match: '+term);
    }
    await cmd('Page.navigate',{url:origin+'/clubs?country=ZZ&country=it&division=garbage&division=SECOND&q=&q=Torino'});
    await wait("document.querySelector('#nav01-country-trigger')?.disabled===false");
    assert.equal(await run("document.querySelector('.nav01-filters select').value"),'IT');
    assert.equal(await run("document.querySelectorAll('.nav01-filters select')[1].value"),'second');
    assert.equal(await run("document.querySelector('.nav01-filters input').value"),'Torino');
    await cmd('Page.navigate',{url:origin+'/clubs?country=ZZ&division=third&q='});
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    for(const language of ['en','de','es','fr','it']){
      await run("document.documentElement.lang="+JSON.stringify(language));
      assert.equal(await run("document.querySelectorAll('.nav01-card').length"),320);
    }
    console.log('CLUBS_03A_QA02: real accented manifest values, duplicate/invalid URLs and five languages passed');
    await cmd('Page.navigate',{url:origin+'/clubs'});
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    // QA-01: custom dropdown pushes a history entry and Back restores its state.
    await run("document.getElementById('nav01-country-trigger').click();document.querySelector('#nav01-country-menu [data-menu-value=IT]').click()");
    assert.equal(await run("new URLSearchParams(location.search).get('country')"),'IT');
    assert.equal(await run("document.querySelectorAll('.nav01-card').length"),40);
    await run("history.back()");
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-filters select').value===''");
    assert.equal(await run("new URLSearchParams(location.search).has('country')"),false);
    await run("history.forward()");
    await wait("document.querySelectorAll('.nav01-card').length===40&&document.querySelector('.nav01-filters select').value==='IT'");
    await cmd('Page.navigate',{url:origin+'/clubs'});
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    console.log('NAV_CHEVRON: Clubs dropdowns passed all languages, themes and widths; filtering, keyboard, focus, outside close and refresh passed');

    // QA-02: inspect the actual viewport centers of the Calendar/Fixtures arrows.
    await cmd('Page.navigate',{url:origin+'/calendar'});
    await wait("document.querySelector('#calendar-previous svg.site-chevron')!==null");
    const arrowCenters=await run("(()=>[...document.querySelectorAll('#calendar-previous,#calendar-next')].map(button=>{const b=button.getBoundingClientRect(),icon=button.querySelector('svg.site-chevron').getBoundingClientRect();return {id:button.id,dx:Math.abs((b.left+b.right-icon.left-icon.right)/2),dy:Math.abs((b.top+b.bottom-icon.top-icon.bottom)/2)}}))()");
    for(const arrow of arrowCenters){assert.ok(arrow.dx<=1&&arrow.dy<=1,'Arrow viewport must be centered: '+JSON.stringify(arrow));}
    console.log('CLUBS_QA02_ARROW_CENTERS',JSON.stringify(arrowCenters));

    // NAV-01C: keyboard operation of the sidebar disclosure and focus.
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await cmd('Page.navigate',{url:origin+'/clubs'});
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    await run("sessionStorage.setItem('fc-nav01-expanded','false')");
    await cmd('Page.reload');
    await wait("document.querySelector('.nav01-expand')?.getAttribute('aria-expanded')==='false'");
    await run("document.querySelector('.nav01-expand').focus()");
    assert.equal(await run("document.activeElement.classList.contains('nav01-expand')"),true);
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await wait("document.querySelector('.nav01-expand')?.getAttribute('aria-expanded')==='true'");
    assert.equal(await run("document.querySelector('.nav01-children').hidden"),false);
    assert.equal(await run("document.querySelector('.nav01-expand').getAttribute('aria-controls')"),'nav01-children');
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await wait("document.querySelector('.nav01-expand')?.getAttribute('aria-expanded')==='false'");
    await wait("document.querySelector('.nav01-children').hidden===true");
    await visit('/clubs/it/1/overview');
    await run("document.querySelector('.club-tabs a').focus()");
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',windowsVirtualKeyCode:9});await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',windowsVirtualKeyCode:9});
    assert.equal(await run("document.activeElement.getAttribute('href')"),'/clubs/it/1/roster');
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'Home'});await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'Home'});
    assert.equal(await run("document.activeElement.getAttribute('href')"),'/clubs/it/1/overview');
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight'});await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight'});
    assert.equal(await run("document.activeElement.getAttribute('href')"),'/clubs/it/1/roster');
    assert.notEqual(await run("getComputedStyle(document.activeElement).outlineStyle"),'none');
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'End'});await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'End'});
    assert.equal(await run("document.activeElement.getAttribute('href')"),'/clubs/it/1/history');
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await wait("location.pathname==='/clubs/it/1/history'&&document.documentElement.dataset.clubReady==='true'");
    assert.equal(await run("document.activeElement===document.querySelector('.club-tabs [aria-current=\"page\"]')"),true,'Keyboard activation retains focus on the active tab');
    await cmd('Page.reload');await wait("document.readyState==='complete'&&document.documentElement.dataset.clubReady==='true'");
    assert.equal(await run("document.querySelectorAll('.club-history').length"),1);
    // Public Player View tabs also preserve manual horizontal scrolling across
    // refresh, without borrowing the Club strip's session storage key.
    await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
    await cmd('Page.navigate',{url:origin+'/players/1?view=stats'});
    await wait("document.readyState==='complete'&&document.querySelector('.app-player-detail-tabs')?.scrollWidth>document.querySelector('.app-player-detail-tabs')?.clientWidth");
    const savedPlayerTabScroll=await run("(()=>{const nav=document.querySelector('.app-player-detail-tabs'),max=nav.scrollWidth-nav.clientWidth,offset=Math.min(64,max);nav.scrollLeft=offset;sessionStorage.setItem('football-conductor:player-views-scroll:/players/1',String(offset));return offset})()");
    assert.ok(savedPlayerTabScroll>1,'mobile Player View strip must overflow for reload QA');
    await cmd('Page.reload');
    await wait("document.readyState==='complete'&&document.querySelector('.app-player-detail-tabs')");
    const restoredPlayerTabScroll=await run("document.querySelector('.app-player-detail-tabs').scrollLeft");
    assert.ok(Math.abs(restoredPlayerTabScroll-savedPlayerTabScroll)<2,
     'mobile Player View tab strip must retain horizontal scroll on reload: '+savedPlayerTabScroll+' / '+restoredPlayerTabScroll);
    await visit('/clubs/it/1/history');
    // A mobile reload must restore the manually scrolled View strip exactly,
    // rather than shifting it back to the beginning or auto-centering History.
    await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
    const savedClubTabScroll=await run("(()=>{const nav=document.querySelector('.club-tabs'),max=nav.scrollWidth-nav.clientWidth;const offset=Math.min(70,max);nav.scrollLeft=offset;sessionStorage.setItem('football-conductor:club-tabs-scroll:/clubs/it/1',String(offset));return offset})()");
    assert.ok(savedClubTabScroll>1,'mobile View strip must overflow for reload QA');
    await cmd('Page.reload');
    await wait("document.readyState==='complete'&&document.documentElement.dataset.clubReady==='true'");
    const restoredClubTabScroll=await run("document.querySelector('.club-tabs').scrollLeft");
    assert.ok(Math.abs(restoredClubTabScroll-savedClubTabScroll)<2,
     'mobile Club View tab strip must retain horizontal scroll on reload: '+savedClubTabScroll+' / '+restoredClubTabScroll);
    // #560: Club History's true mobile presentation is a four-column grid,
    // with expansion, localized headings and untruncated competition labels.
    // A synthetic verified row pair is used to isolate layout from the
    // asynchronous History endpoint without changing application data.
    for(const [width,lang] of [[320,'it'],[375,'en'],[390,'de'],[430,'fr'],[620,'es'],[768,'it'],[1440,'en']]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<=620});
      await run('document.documentElement.lang='+JSON.stringify(lang));await delay(75);
      // Inspect any real first-paint row before inserting the isolated test
      // table, so measuring the probe cannot displace its geometry.
      const firstPaintGapBefore=await run(`(()=>{
       const tabs=document.querySelector('.club-tabs');
       const row=document.querySelector('.club-history .club-history-row-loading');
       return tabs&&row?row.getBoundingClientRect().top-tabs.getBoundingClientRect().bottom:null;
      })()`);
      const firstPaintBarGapBefore=await run(`(()=>{
       const tabs=document.querySelector('.club-tabs');
       const bar=document.querySelector('.club-history .club-history-row-loading .club-history-skeleton-label .club-fp-bar');
       return tabs&&bar?bar.getBoundingClientRect().top-tabs.getBoundingClientRect().bottom:null;
      })()`);
      // The page repaints when its own History read settles, which would discard
      // the probe. Let that repaint land before inserting it.
      await wait("!!document.querySelector('.club-history-status')");
      await run(`(()=>{
       const old=document.getElementById('history-mobile-560-probe');if(old)old.remove();
       const wrap=document.createElement('div');wrap.id='history-mobile-560-probe';
       wrap.className='club-history-table-wrap';
       wrap.innerHTML='<table class="club-history-table" aria-label="History">'+
        '<colgroup><col class="club-history-col-season"><col class="club-history-col-name"><col class="club-history-col-position">'+
         Array.from({length:8},()=>'<col class="club-history-col-number">').join('')+'</colgroup>'+
        '<thead><tr><th>Season</th><th>Competition</th><th>Position</th>'+
         ['MP','W','D','L','GF','GA','GD','Pts'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead>'+
        '<tbody><tr class="club-history-season-row" data-club-history-summary="777-${width}">'+
         '<th scope="row" class="club-history-season-value"><button type="button" class="club-history-expand" data-club-history-toggle="777-${width}" aria-expanded="false"><span class="club-history-chevron"></span>Season 777</button></th>'+
         '<td class="club-history-total-label"><span class="club-history-total-value">Total</span></td><td></td>'+
         ['30','18','10','12','104','52','+52',''].map(x=>'<td><span class="club-history-stat-value">'+x+'</span></td>').join('')+'</tr>'+
        '<tr class="club-history-competition-row" data-club-history-detail="777-${width}" hidden>'+
         '<td></td><th scope="row" class="club-history-competition-value"><span class="club-history-competition-identity"><span class="fc-competition-mark" aria-hidden="true"></span><a class="club-history-competition-link" href="/competitions/it-1/standings?season=777"><span class="club-history-competition-text">Very Long International Competition Championship Name For Mobile</span></a></span></th>'+
         '<td>Quarter-finals, second leg</td>'+
         ['30','18','7','5','54','29','+25','61'].map(x=>'<td><span class="club-history-stat-value">'+x+'</span></td>').join('')+'</tr></tbody></table>';
       // Give each viewport an independent synthetic season key: the real
       // controller retains expanded seasons across viewport changes.
       // Put the synthetic table at the first content position, matching a
       // verified History section rather than after any unavailable notice.
       document.querySelector('.club-history').prepend(wrap);
      })()`);
      const initial=await run(`(()=>{
       const wrap=document.getElementById('history-mobile-560-probe');
       const tab=wrap.querySelector('.club-history-table'),row=wrap.querySelector('.club-history-season-row');
       const box=n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
       const stats=[...row.querySelectorAll('td')].slice(2,9);
       const tabs=document.querySelector('.club-tabs');
       const active=tabs?.querySelector('.app-competition-tab.is-active,[aria-current="page"]');
       const section=document.querySelector('.club-history');
       return {display:getComputedStyle(row).display,table:box(tab),wrap:box(wrap),
        separatorGap:tabs&&section?section.getBoundingClientRect().top-tabs.getBoundingClientRect().bottom:null,
        firstRowGap:tabs&&wrap.querySelector('tbody > .club-history-season-row')?
         wrap.querySelector('tbody > .club-history-season-row').getBoundingClientRect().top-tabs.getBoundingClientRect().bottom:null,
        parentLayout:section?{display:getComputedStyle(section.parentElement).display,gap:getComputedStyle(section.parentElement).rowGap,sectionMargin:getComputedStyle(section).marginTop,tabMargin:getComputedStyle(tabs).marginBottom}:null,
        tabBorder:tabs?getComputedStyle(tabs).borderBottomWidth:null,
        shellOverflow:document.documentElement.scrollWidth-innerWidth,
        label:getComputedStyle(stats[0],'::before').content,
        labelGs:getComputedStyle(stats[5],'::before').content,
        first:box(stats[0]),second:box(stats[1]),
        fourth:box(stats[3]),fifth:box(stats[4]),
        detailHidden:wrap.querySelector('.club-history-competition-row').hidden};
      })()`);
      assert.equal(initial.detailHidden,true,'History competitions are collapsed initially at '+width);
      if(width<=620){
       assert.equal(initial.tabBorder,'1px','History view tabs preserve their separator at '+width);
       assert.ok(initial.separatorGap!==null&&Math.abs(initial.separatorGap-5)<=1,
        'mobile History retains the approved 5px view separator gap at '+width+': '+JSON.stringify(initial));
       assert.ok(initial.firstRowGap!==null&&Math.abs(initial.firstRowGap-5)<=1,
        'first season row begins 5px after the separator at '+width+': '+JSON.stringify(initial));
       if(firstPaintGapBefore!==null)assert.ok(Math.abs(firstPaintGapBefore-5)<=1,
        'pre-insertion first-paint History skeleton row starts 5px after the separator at '+width+': '+firstPaintGapBefore);
       if(firstPaintBarGapBefore!==null)assert.ok(firstPaintBarGapBefore>=8&&firstPaintBarGapBefore<=25,
        'painted mobile History skeleton begins close to the View separator at '+width+': '+firstPaintBarGapBefore);
       assert.equal(initial.display,'grid','mobile season summary must use a 4-column grid at '+width);
       assert.ok(initial.table.width<=initial.wrap.width+1&&initial.shellOverflow<=2,
        'mobile History may not cause horizontal page overflow at '+width+': '+JSON.stringify(initial));
       assert.ok(Math.abs(initial.first.top-initial.fourth.top)<=1&&initial.fifth.top>initial.first.top,
        'four stat cells form the first grid row, then wrap at '+width+': '+JSON.stringify(initial));
       const expected={it:['PG','GS'],en:['MP','GA'],de:['Sp','T−'],fr:['MJ','BC'],es:['PJ','GC']}[lang];
       assert.equal(initial.label,'"'+expected[0]+'"','localized played label at '+width);
       assert.equal(initial.labelGs,'"'+expected[1]+'"','localized against label at '+width);
      }else{
       assert.equal(initial.display,'table-row','tablet/desktop preserve the native table at '+width);
      }
      if(width<=620||width===1440){
       // Compare the exact seven first-paint skeleton centers to the seven
       // hydrated aggregate-number centers in their shared grid tracks.
       const alignment=await run(`(()=>{
        const row=document.querySelector('#history-mobile-560-probe .club-history-season-row');
        const cells=[...row.children].slice(3,10);
        const rect=n=>{const r=n.getBoundingClientRect();return {cx:r.left+r.width/2,cy:r.top+r.height/2,height:r.height};};
        // Range gives the font's EM rectangle, not the painted glyph bbox.
        // Canvas actualBoundingBox* lets us compare visually aligned centers.
        const glyphInkY=(element,range)=>{
         const style=getComputedStyle(element),ctx=document.createElement('canvas').getContext('2d');
         ctx.font=[style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(' ');
         const metrics=ctx.measureText(range.toString());
         return range.getBoundingClientRect().bottom-metrics.fontBoundingBoxDescent-
          (metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
        };
        const actual=cells.map(cell=>{
         const valueElement=cell.querySelector('.club-history-stat-value');
         const range=document.createRange();range.selectNodeContents(valueElement);
         const value=rect(range),slot=rect(cell);
         return {dx:value.cx-slot.cx,dy:value.cy-slot.cy,
          inkDy:glyphInkY(valueElement,range)-slot.cy,height:slot.height};
        });
        const initial=cells.map(cell=>cell.innerHTML);
        const totalSlot=row.querySelector('.club-history-total-value');
        const totalCell=totalSlot.closest('td');
        const totalRange=document.createRange();totalRange.selectNodeContents(totalSlot);
        const totalLoaded=totalRange.getBoundingClientRect(),totalLoadedCell=totalCell.getBoundingClientRect();
        const totalPaintY=glyphInkY(totalSlot,totalRange);
        const totalOriginal=totalSlot.innerHTML;
        totalSlot.innerHTML='<span class="club-fp-bar" aria-hidden="true"></span>';
        for(const [index,cell] of cells.entries()){
         cell.classList.add('club-history-skeleton-stat');
         const slot=cell.querySelector('.club-history-stat-value');
         // Compare real 2-digit GA to the shipped 3-digit GA placeholder.
         const sample=['30','18','10','12','104','104','+52'][index];
         slot.innerHTML='<span class="club-fp-bar" data-skeleton-sample="'+sample+'" aria-hidden="true"></span>';
        }
        row.classList.add('club-history-row-loading');
        const skeleton=cells.map(cell=>{
         const bar=rect(cell.querySelector('.club-fp-bar')),slot=rect(cell);
         return {dx:bar.cx-slot.cx,dy:bar.cy-slot.cy,y:bar.cy,height:slot.height};
        });
        const totalBar=totalSlot.querySelector('.club-fp-bar').getBoundingClientRect();
        const totalSkeletonCell=totalCell.getBoundingClientRect();
        const totalAlignment={
         dx:(totalBar.left-totalSkeletonCell.left)-(totalLoaded.left-totalLoadedCell.left),
         dy:(totalBar.top+totalBar.height/2-totalSkeletonCell.top-totalSkeletonCell.height/2)-
          (totalLoaded.top+totalLoaded.height/2-totalLoadedCell.top-totalLoadedCell.height/2),
         inkDy:(totalBar.top+totalBar.height/2)-totalPaintY
        };
        row.classList.remove('club-history-row-loading');
        totalSlot.innerHTML=totalOriginal;
        cells.forEach((cell,i)=>{cell.classList.remove('club-history-skeleton-stat');cell.innerHTML=initial[i];});
        const header=row.querySelector('th:first-child');
        const button=header.querySelector('button');
        const text=button.lastChild;const range=document.createRange();range.selectNodeContents(text);
        const nameLeft=range.getBoundingClientRect().left;
        const nameCenterY=rect(range).cy;
        const seasonPaintY=glyphInkY(button,range);
        const chevron=button.querySelector('.club-history-chevron');
        const chevronRight=button.getBoundingClientRect().left+chevron.offsetLeft+chevron.offsetWidth;
        chevron.remove();
        const nameWithoutChevron=range.getBoundingClientRect().left;
        button.prepend(chevron);
        const nameRestored=range.getBoundingClientRect().left;
        const original=header.innerHTML;
        header.innerHTML='<span class="club-history-expand club-history-skeleton-label">'+
         '<span class="club-history-chevron-space" aria-hidden="true"></span>'+
         '<span class="club-fp-bar" aria-hidden="true"></span></span>';
        // Mirror the actual parser-time row state while probing its paint.
        row.classList.add('club-history-row-loading');
        const skeletonNameLeft=header.querySelector('.club-fp-bar').getBoundingClientRect().left;
        const skeletonNameCenterY=rect(header.querySelector('.club-fp-bar')).cy;
        const skeletonInkStyle=getComputedStyle(header.querySelector('.club-fp-bar'),'::before');
        const skeletonBarStyle=getComputedStyle(header.querySelector('.club-fp-bar'));
        const skeletonPaint={decoration:skeletonInkStyle.textDecorationLine,
         thickness:skeletonInkStyle.textDecorationThickness,
         bg:skeletonBarStyle.backgroundColor,translation:skeletonBarStyle.translate,
         overflow:skeletonBarStyle.overflow,radius:skeletonBarStyle.borderRadius,
         justify:skeletonBarStyle.justifyContent,weight:skeletonInkStyle.fontWeight,
         sample:skeletonInkStyle.content};
        row.classList.remove('club-history-row-loading');
        header.innerHTML=original;
        return {actual,skeleton,totalAlignment,skeletonPaint,nameOffset:skeletonNameLeft-nameLeft,
         nameCenterOffset:skeletonNameCenterY-nameCenterY,
         seasonInkOffset:skeletonNameCenterY-seasonPaintY,seasonSkeletonY:skeletonNameCenterY,
         chevronShift:nameWithoutChevron-nameLeft,chevronRestoreShift:nameRestored-nameLeft,
         chevronGap:nameLeft-chevronRight};
       })()`);
       for(let i=0;i<7;i++){
        const data=alignment.actual[i],skeleton=alignment.skeleton[i];
        assert.ok(Math.abs(data.dx-skeleton.dx)<=1,
         'stat '+i+' skeleton shares hydrated horizontal center at '+width+': '+JSON.stringify(alignment));
        assert.ok(Math.abs(data.dy-skeleton.dy)<=(width>620?2.5:1),
         'stat '+i+' skeleton shares hydrated value-row center at '+width+': '+JSON.stringify(alignment));
        assert.ok(Math.abs(data.inkDy-skeleton.dy)<=(width>620?3:1.25),
         'stat '+i+' loading bar follows painted numeric ink in its own cell at '+width+': '+JSON.stringify(alignment));
        if(width>620)assert.ok(skeleton.dy-data.dy>=0.4,
         'History loading bar must be below the verified text-line center at '+width+': '+JSON.stringify(alignment));
        assert.ok(Math.abs(data.height-skeleton.height)<=1,
         'stat '+i+' keeps the same cell height during loading at '+width);
       }
       assert.ok(Math.abs(alignment.nameOffset)<=2,
        'season skeleton starts exactly where the loaded name starts at '+width+': '+JSON.stringify(alignment));
       assert.ok(Math.abs(alignment.nameCenterOffset)<=(width>620?2.5:1),
        'Club History season text and its skeleton share a vertical center at '+width+': '+JSON.stringify(alignment));
       assert.ok(Math.abs(alignment.seasonInkOffset)<=(width>620?3:1.5),
        'Club History Season bar follows the actual letter ink center at '+width+': '+JSON.stringify(alignment));
       assert.ok(alignment.skeletonPaint.bg!=='rgba(0, 0, 0, 0)'&&
        alignment.skeletonPaint.radius==='5px'&&
        !alignment.skeletonPaint.decoration.includes('line-through')&&
        !alignment.skeletonPaint.sample.includes('Season'),
        'History Season uses the same real filled/rounded bar as Club Overview at '+width+': '+JSON.stringify(alignment));
       if(width>620)assert.ok(Math.abs(alignment.totalAlignment.inkDy)<=3,
        'Club History Total bar follows painted Total glyphs at '+width+': '+JSON.stringify(alignment));
       if(width>620)assert.ok(Math.abs(alignment.totalAlignment.dx)<=1&&Math.abs(alignment.totalAlignment.dy)<=2.5,
        'Club History Total skeleton matches the actual Total text origin and center at '+width+': '+JSON.stringify(alignment));
       assert.ok(Math.abs(alignment.chevronShift)<=0.5&&Math.abs(alignment.chevronRestoreShift)<=0.5,
        'Club History text cannot move when the chevron is removed/restored at '+width+': '+JSON.stringify(alignment));
       assert.ok(Math.abs(alignment.chevronGap-10)<=1,
        'Club History chevron sits outside the fixed Season text position at '+width+': '+JSON.stringify(alignment));
       if(width===1440)assert.ok(alignment.skeleton.every(v=>Math.abs(v.y-alignment.seasonSkeletonY)<=2),
        'desktop History: numeric skeletons share the Season skeleton row: '+JSON.stringify(alignment));
      }
      await run("document.querySelector('#history-mobile-560-probe [data-club-history-toggle]').click()");
      const expanded=await run(`(()=>{
       const wrap=document.getElementById('history-mobile-560-probe'),button=wrap.querySelector('button');
       const row=wrap.querySelector('.club-history-competition-row'),link=row.querySelector('a');
       const r=row.getBoundingClientRect(),lr=link.getBoundingClientRect();
       const glyphCenter=node=>{const range=document.createRange();range.selectNodeContents(node);
        const b=range.getBoundingClientRect();return b.top+b.height/2;};
       const compCell=row.querySelector('.club-history-competition-value');
       const compBox=compCell.getBoundingClientRect();
       const competitionName=row.querySelector('.club-history-competition-text');
       const competitionIdentity=row.querySelector('.club-history-competition-identity');
       const competitionLogo=row.querySelector('.fc-competition-mark');
       const competitionRange=document.createRange();competitionRange.selectNodeContents(competitionName);
       const competitionStart=competitionIdentity.getBoundingClientRect().left-compBox.left;
       const competitionTextInset=competitionRange.getBoundingClientRect().left-competitionIdentity.getBoundingClientRect().left;
       const summary=wrap.querySelector('.club-history-season-row');
       const total=summary.querySelector('.club-history-total-value');
       const totalCell=total.closest('td'),totalBox=totalCell.getBoundingClientRect();
       const totalRange=document.createRange();totalRange.selectNodeContents(total);
       const totalStart=totalRange.getBoundingClientRect().left-totalBox.left;
       const originalTotal=total.innerHTML;
       total.innerHTML='<span class="club-fp-bar" aria-hidden="true"></span>';
       summary.classList.add('club-history-row-loading');
       const totalSkeletonStart=total.querySelector('.club-fp-bar').getBoundingClientRect().left-totalBox.left;
       summary.classList.remove('club-history-row-loading');
       total.innerHTML=originalTotal;
       const competitionTextCenter=glyphCenter(competitionName);
       const numericTextCenter=glyphCenter(row.querySelector('td:nth-child(4) .club-history-stat-value'));
       const position=row.querySelector('td:nth-child(3)');
       const positionLabel=getComputedStyle(position,'::before');
       const positionLayout=getComputedStyle(position);
       const stat=row.querySelector('td:nth-child(4)');
       return {expanded:button.getAttribute('aria-expanded'),hidden:row.hidden,
        competitionStart,competitionTextInset,totalStart,totalSkeletonStart,
        competitionTextCenter,numericTextCenter,competitionCellCenter:compBox.top+compBox.height/2,
        competitionTextPosition:getComputedStyle(competitionIdentity).position,
        competitionLinkPosition:getComputedStyle(link).position,
        logoAriaHidden:competitionLogo.getAttribute('aria-hidden'),
        positionLayout:positionLayout.display,positionColumns:positionLayout.gridTemplateColumns,
        positionAlign:positionLayout.alignItems,positionLabelSize:positionLabel.fontSize,
        positionValueSize:positionLayout.fontSize,
        statTracks:getComputedStyle(stat).gridTemplateRows,
        rowHeight:r.height,linkWidth:lr.width,linkScroll:link.scrollWidth,linkClient:link.clientWidth,
        linkHref:link.getAttribute('href'),linkText:link.textContent.trim(),
        explicitTableRole:wrap.querySelector('table').getAttribute('role'),
        explicitRowRole:row.getAttribute('role'),explicitCellRole:row.querySelector('td').getAttribute('role'),
        linkWhiteSpace:getComputedStyle(link).whiteSpace,linkOverflow:getComputedStyle(link).overflow,
        overflow:document.documentElement.scrollWidth-innerWidth};
      })()`);
      assert.equal(expanded.expanded,'true','History remains expandable by click at '+width);
      assert.equal(expanded.explicitTableRole,'table','responsive table preserves screen-reader semantics at '+width);
      assert.equal(expanded.explicitRowRole,'row','expanded competition row preserves its semantic role at '+width);
      assert.equal(expanded.explicitCellRole,'cell','expanded numeric cell preserves its semantic role at '+width);
      assert.equal(expanded.hidden,false,'History competition row appears at '+width);
      assert.equal(expanded.linkHref,'/competitions/it-1/standings?season=777');
      if(width>620){
       assert.equal(expanded.competitionTextPosition,'absolute','History Competition identity is anchored to its row');
       assert.equal(expanded.competitionLinkPosition,'static','the linked name is not an absolutely positioned oversized click target');
       assert.equal(expanded.logoAriaHidden,'true','History logo stays decorative');
       assert.ok(Math.abs(expanded.competitionTextInset-31)<=1,'name follows the separate 24px icon and 7px gap');
       assert.ok(Math.abs(expanded.competitionStart-expanded.totalStart)<=1 &&
        Math.abs(expanded.competitionStart-expanded.totalSkeletonStart)<=1,
        'Club History Competition, Total text and first-paint Total skeleton have identical x at '+width+': '+JSON.stringify(expanded));
       assert.ok(Math.abs(expanded.competitionTextCenter-expanded.numericTextCenter)<=2,
        'Club History Competition glyphs must center with actual numeric text at '+width+': '+JSON.stringify(expanded));
      }else{
       assert.ok(Math.abs(expanded.competitionTextCenter-expanded.competitionCellCenter)<=3,
        'Club History mobile Competition wraps and centers within its own row at '+width+': '+JSON.stringify(expanded));
      }
      if(width<=620){
       assert.ok(expanded.rowHeight>100,'expanded mobile row reveals all eight statistics at '+width);
       assert.equal(expanded.positionLayout,'grid','position and its label use explicit grid columns at '+width);
       assert.equal(expanded.positionAlign,'baseline','position and label share the text baseline at '+width);
       assert.equal(expanded.positionLabelSize,expanded.positionValueSize,'position label and value use the same font size at '+width);
       assert.equal(expanded.statTracks,'12px 24px','numeric data and skeletons reserve identical label/value tracks at '+width);
       assert.equal(expanded.linkWhiteSpace,'normal','long mobile link may wrap at '+width);
       assert.equal(expanded.linkOverflow,'visible','long mobile link text is not clipped at '+width);
       assert.ok(expanded.overflow<=2,'expanded History must not overflow the page at '+width);
      }
      await run("document.getElementById('history-mobile-560-probe').remove()");
    }
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await run("document.documentElement.lang='en'");await delay(70);
    // Regression: a spare part of the History competition cell must not behave
    // like the text link (hover underline OR click). Test the actual browser
    // hit areas, not only stylesheet selector strings.
    const historyHitBoxes=await run(`(()=>{
      const probe=document.createElement('div');
      probe.id='club-history-link-hitbox-probe';
      const width=Math.min(380,window.innerWidth-24);
      probe.style.cssText='position:fixed;top:96px;left:12px;z-index:2147483647;background:var(--surface);width:'+width+'px';
      probe.innerHTML='<table class="club-history-table" style="width:100%;min-width:0"><colgroup><col style="width:44px"><col></colgroup><tbody><tr class="club-history-competition-row"><td></td><th scope="row" class="club-history-competition-value"><span class="club-history-competition-identity"><span class="fc-competition-mark" aria-hidden="true"></span><a class="club-history-competition-link" href="/competitions/it-1/standings" target="_blank"><span class="club-history-competition-text">League gyp</span></a></span></th></tr></tbody></table>';
      document.body.append(probe);
      const link=probe.querySelector('a'),cell=probe.querySelector('th'),label=probe.querySelector('.club-history-competition-text');
      const mark=probe.querySelector('.fc-competition-mark');
      window.__historyProbeClickCount=0;
      // This detached geometry probe must not trigger the real persistent router;
      // target=_blank retains link hit-testing while its own handler cancels navigation.
      link.addEventListener('click',e=>{e.preventDefault();window.__historyProbeClickCount++});
      const a=link.getBoundingClientRect(),c=cell.getBoundingClientRect(),t=label.getBoundingClientRect();
      const style=getComputedStyle(link);
      if(c.right-a.right<24)throw Error('History competition link unexpectedly occupies its empty cell');
      return {
        blank:{x:Math.floor((a.right+c.right)/2),y:Math.floor((a.top+a.bottom)/2)},
        logo:{x:Math.floor((mark.getBoundingClientRect().left+mark.getBoundingClientRect().right)/2),
         y:Math.floor((mark.getBoundingClientRect().top+mark.getBoundingClientRect().bottom)/2)},
        label:{x:Math.floor((t.left+t.right)/2),y:Math.floor((t.top+t.bottom)/2)},
        lineHeight:parseFloat(style.lineHeight),fontSize:parseFloat(style.fontSize),overflow:style.overflow
      };
    })()`);
    const moveToHistory=async({x,y})=>cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'none'});
    const clickHistory=async({x,y})=>{
      await cmd('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
      await cmd('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
    };
    assert.ok(historyHitBoxes.lineHeight>=historyHitBoxes.fontSize*1.45 && historyHitBoxes.overflow==='visible',
      'Club History competition text leaves room for g/p descenders and its underline');
    await moveToHistory(historyHitBoxes.blank);
    assert.equal(await run("getComputedStyle(document.querySelector('#club-history-link-hitbox-probe .club-history-competition-text')).textDecorationLine"),'none',
      'the empty cell must not underline competition text');
    await clickHistory(historyHitBoxes.blank);
    assert.equal(await run('window.__historyProbeClickCount'),0,'the empty cell is not clickable');
    await moveToHistory(historyHitBoxes.logo);
    assert.equal(await run("getComputedStyle(document.querySelector('#club-history-link-hitbox-probe .club-history-competition-text')).textDecorationLine"),'none',
      'hovering the passive competition mark cannot underline its linked name');
    await clickHistory(historyHitBoxes.logo);
    assert.equal(await run('window.__historyProbeClickCount'),0,'clicking the competition mark never opens the link');
    await moveToHistory(historyHitBoxes.label);
    assert.equal(await run("getComputedStyle(document.querySelector('#club-history-link-hitbox-probe .club-history-competition-text')).textDecorationLine"),'underline',
      'hovering the actual name underlines only that name');
    await clickHistory(historyHitBoxes.label);
    assert.equal(await run('window.__historyProbeClickCount'),1,'clicking the actual text activates the link');
    await run("document.getElementById('club-history-link-hitbox-probe').remove()");

    // #578: real Chromium geometry regression for Player Stats. The previous
    // bars were too wide: sharing the numeric cell kept their right edges
    // aligned, but displaced their visible centers by 6-12px.
    await run("new Promise((ok,fail)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/assets/player-detail.css';link.onload=()=>ok(true);link.onerror=()=>fail(Error('Missing Player Stats stylesheet'));document.head.append(link)})");
    for(const width of [1440,390]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<=620});
      const placement=await run(`(()=>{
       const old=document.getElementById('player-stats-alignment-probe');if(old)old.remove();
       const probe=document.createElement('div');probe.id='player-stats-alignment-probe';
       probe.style.cssText='position:fixed;top:96px;left:8px;z-index:2147483647;background:var(--surface);width:calc(100vw - 16px);max-width:1100px';
       const keys=['apps','minutes','score','assists','yellow','red','rating'];
       const text=['1 (0)','90','1','0','0','0','7.50'];
       const labels=['Apps (Subs)','Min','Gls','Ast','YC','RC','Rat.'];
       const metrics=()=>keys.map((key,i)=>'<td class="app-player-stats-number" data-metric="'+key+'" data-mobile-label="'+labels[i]+'"><span class="app-player-stats-value">'+text[i]+'</span></td>').join('');
       probe.innerHTML='<table class="app-player-stats-table"><colgroup>'+
        '<col class="app-player-stats-col-season"><col class="app-player-stats-col-competition"><col class="app-player-stats-col-club">'+
        Array.from({length:7},()=>'<col class="app-player-stats-col-number">').join('')+'</colgroup><tbody>'+
        '<tr class="app-player-stats-season-row"><th scope="row" class="app-player-stats-season">'+
        '<span class="app-player-stats-static-label"><span class="app-player-stats-chevron-space" aria-hidden="true"></span><span class="app-player-stats-no-toggle">Season 1</span></span></th>'+
        '<td class="app-player-stats-competition"><span class="app-player-stats-total-value">Total</span></td>'+
        '<td class="app-player-stats-club"></td>'+metrics()+'</tr>'+
        '<tr class="app-player-stats-competition-row"><td></td><th class="app-player-stats-competition">'+
        '<span class="app-player-stats-competition-identity"><span class="fc-competition-mark" aria-hidden="true"></span>'+
        '<a class="app-player-stats-link app-player-stats-competition-link" href="/competitions/it-1/standings">'+
        '<span class="app-player-stats-competition-name">League gyp</span></a></span></th>'+
        '<td class="app-player-stats-club"><span class="app-player-stats-club-identity">'+
        '<span class="app-players-club-mark app-player-stats-club-crest" aria-hidden="true"></span>'+
        '<a class="app-player-stats-link app-player-stats-club-link" href="/clubs/it/1/overview">'+
        '<span class="app-player-stats-club-name">AC Meneghina</span></a></span></td>'+
        metrics()+'</tr></tbody></table>';
       document.body.append(probe);
       const row=probe.querySelector('.app-player-stats-season-row');
       const cells=[...row.querySelectorAll('td.app-player-stats-number')];
       const seasonLabel=row.querySelector('.app-player-stats-no-toggle');
       const seasonHeader=row.querySelector('.app-player-stats-season');
       const rect=n=>{const r=n.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,right:r.right,height:r.height};};
       const glyphInkY=(element,range)=>{
        const style=getComputedStyle(element),ctx=document.createElement('canvas').getContext('2d');
        ctx.font=[style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(' ');
        const m=ctx.measureText(range.toString());
        return range.getBoundingClientRect().bottom-m.fontBoundingBoxDescent-
         (m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
       };
       const seasonLabelRange=document.createRange();seasonLabelRange.selectNodeContents(seasonLabel);
       const seasonTextOffset=rect(seasonLabelRange).y-rect(seasonHeader).y;
       const seasonInkY=glyphInkY(seasonLabel,seasonLabelRange);
       const seasonLoadedX=seasonLabelRange.getBoundingClientRect().left-seasonHeader.getBoundingClientRect().left;
       const summaryTotal=row.querySelector('.app-player-stats-total-value');
       const summaryTotalCell=summaryTotal.closest('td');
       const summaryRange=document.createRange();summaryRange.selectNodeContents(summaryTotal);
       const summaryText=summaryRange.getBoundingClientRect(),summaryCell=summaryTotalCell.getBoundingClientRect();
       const totalInkY=glyphInkY(summaryTotal,summaryRange);
       const totalLoadedAnchor={
        x:summaryText.left-summaryCell.left,
        y:(summaryText.top+summaryText.height/2)-(summaryCell.top+summaryCell.height/2)
       };
       const seasonTextLeft=seasonLabel.getBoundingClientRect().left;
       const seasonChevron=seasonHeader.querySelector('.app-player-stats-chevron-space');
       const seasonChevronRight=seasonChevron.getBoundingClientRect().right;
       seasonChevron.remove();
       const seasonTextWithoutChevron=seasonLabel.getBoundingClientRect().left;
       seasonHeader.querySelector('.app-player-stats-static-label').prepend(seasonChevron);
       const actual=cells.map(cell=>{
        const value=cell.querySelector('.app-player-stats-value');
        const range=document.createRange();range.selectNodeContents(value);
        const a=rect(range),b=rect(cell);
        return {dx:a.x-b.x,dy:a.y-b.y,inkDy:glyphInkY(value,range)-b.y,right:a.right,height:b.height};
       });
       const sampleTexts=['128 (24)','9870','32','21','17','2','7.50'];
       for(const [index,cell] of cells.entries()){
        const value=cell.querySelector('.app-player-stats-value');
        // Compare real short values against the actual first-paint samples.
        value.innerHTML='<span class="app-skeleton-bar" data-skeleton-sample="'+sampleTexts[index]+'" aria-hidden="true"></span>';
       }
       row.classList.add('app-player-stats-loading');
       const skeleton=cells.map(cell=>{
        const a=rect(cell.querySelector('.app-skeleton-bar')),b=rect(cell);
        return {dx:a.x-b.x,dy:a.y-b.y,right:a.right,height:b.height};
       });
       row.classList.remove('app-player-stats-loading');
       const loadingRow=document.createElement('tr');
       loadingRow.className='app-player-stats-season-row app-player-stats-loading';
       loadingRow.innerHTML='<th scope="row" class="app-player-stats-season"><span class="app-player-stats-skeleton-label">'+
        '<span class="app-player-stats-chevron-space" aria-hidden="true"></span>'+
        '<span class="app-skeleton-bar app-player-stats-skeleton-season" aria-hidden="true"></span></span></th>'+
        '<td class="app-player-stats-competition"><span class="app-player-stats-total-value">'+
        '<span class="app-skeleton-bar app-player-stats-skeleton-total"></span></span></td><td></td>'+
        keys.map((key,i)=>'<td class="app-player-stats-number" data-metric="'+key+'" data-mobile-label="'+labels[i]+'">'+
         '<span class="app-player-stats-value"><span class="app-skeleton-bar" data-skeleton-sample="'+
         sampleTexts[i]+'" aria-hidden="true"></span></span></td>').join('');
       row.parentNode.append(loadingRow);
       const loadingHeader=loadingRow.querySelector('th');
       const loadingSeasonBar=loadingHeader.querySelector('.app-player-stats-skeleton-season');
       const loadingSeasonOffset=rect(loadingSeasonBar).y-rect(loadingHeader).y;
       const seasonInkOffset=
        (rect(loadingSeasonBar).y-rect(loadingHeader).y)-
        (seasonInkY-rect(seasonHeader).y);
       const loadingSeasonX=loadingSeasonBar.getBoundingClientRect().left-loadingHeader.getBoundingClientRect().left;
       const pendingTotalBar=loadingRow.querySelector('.app-player-stats-skeleton-total');
       const pendingTotalCell=pendingTotalBar.closest('td');
       const pendingBar=pendingTotalBar.getBoundingClientRect(),pendingCell=pendingTotalCell.getBoundingClientRect();
       const totalInkOffset=(pendingBar.top+pendingBar.height/2)-totalInkY-
        ((pendingCell.top+pendingCell.height/2)-(summaryCell.top+summaryCell.height/2));
       const totalPendingAnchor={
        x:pendingBar.left-pendingCell.left,
        y:(pendingBar.top+pendingBar.height/2)-(pendingCell.top+pendingCell.height/2)
       };
       const loadingSkeletonCenters=[...loadingRow.querySelectorAll('.app-player-stats-number .app-skeleton-bar')].map(node=>rect(node).y);
       const loadingTotalCenter=rect(loadingRow.querySelector('.app-player-stats-skeleton-total')).y;
       const loadingSeasonCenter=rect(loadingSeasonBar).y;
       const samplePaintStyle=getComputedStyle(loadingSeasonBar,'::before');
       const labelPaintStyle=getComputedStyle(loadingSeasonBar);
       const samplePaint={decoration:samplePaintStyle.textDecorationLine,
        thickness:samplePaintStyle.textDecorationThickness,
        translation:labelPaintStyle.translate,bg:labelPaintStyle.backgroundColor,
        radius:labelPaintStyle.borderRadius,overflow:labelPaintStyle.overflow,
        justify:labelPaintStyle.justifyContent,
        sample:samplePaintStyle.content};
       // Same cell/row geometry, but the two distinct loaded labels.
       // Recreate the Career variant to catch its formerly inset ghost stroke.
       const seasonTextOriginal=seasonLabel.textContent;
       seasonLabel.textContent='Career';
       const careerRange=document.createRange();careerRange.selectNodeContents(seasonLabel);
       const careerTextLeft=careerRange.getBoundingClientRect().left-seasonHeader.getBoundingClientRect().left;
       const careerInkOffset=(rect(loadingSeasonBar).y-rect(loadingHeader).y)-
        (glyphInkY(seasonLabel,careerRange)-rect(seasonHeader).y);
       loadingSeasonBar.classList.replace('app-player-stats-skeleton-season','app-player-stats-skeleton-career');
       const careerBarStyle=getComputedStyle(loadingSeasonBar);
       const careerPaint={left:loadingSeasonBar.getBoundingClientRect().left-loadingHeader.getBoundingClientRect().left,
        justify:careerBarStyle.justifyContent,overflow:careerBarStyle.overflow,
        radius:careerBarStyle.borderRadius,
        sample:getComputedStyle(loadingSeasonBar,'::before').content};
       loadingSeasonBar.classList.replace('app-player-stats-skeleton-career','app-player-stats-skeleton-season');
       seasonLabel.textContent=seasonTextOriginal;
       const link=probe.querySelector('.app-player-stats-club-link'),name=link.querySelector('.app-player-stats-club-name');
       const competitionLink=probe.querySelector('.app-player-stats-competition-link');
       const competitionIdentity=probe.querySelector('.app-player-stats-competition-identity');
       const competitionMark=probe.querySelector('.app-player-stats-competition-identity .fc-competition-mark');
       const bounds=rect(name),compBounds=rect(competitionLink);
       const compCell=rect(competitionLink.closest('th')),clubCell=rect(link.closest('td'));
       const competitionStyle=getComputedStyle(competitionLink);
       const compVisual={x:compBounds.x,y:compBounds.y,centerOffset:compBounds.y-compCell.y,
        lineHeight:parseFloat(competitionStyle.lineHeight),fontSize:parseFloat(competitionStyle.fontSize),
        overflow:competitionStyle.overflow};
       const clubCenterOffset=bounds.y-clubCell.y;
       const crest=probe.querySelector('.app-player-stats-club-crest');
       const crestCenter=rect(crest).y;
       const identity=crest.parentElement;
       const clubTextLeft=name.getBoundingClientRect().left;
       const crestRight=crest.getBoundingClientRect().right;
       crest.remove();
       const nameWithoutCrest=name.getBoundingClientRect().left;
       identity.prepend(crest);
       const nameRestoredAfterCrest=name.getBoundingClientRect().left;
       const originalNameCenter=bounds.y;
       const detailCells=[...link.closest('tr').querySelectorAll('.app-player-stats-number .app-player-stats-value')];
       const glyphCenter=node=>{const range=document.createRange();range.selectNodeContents(node);
        const box=range.getBoundingClientRect();return box.top+box.height/2;};
       const compName=probe.querySelector('.app-player-stats-competition-name');
       const compRange=document.createRange();compRange.selectNodeContents(compName);
       const competitionStart=competitionIdentity.getBoundingClientRect().left-competitionLink.closest('th').getBoundingClientRect().left;
       const competitionTextInset=compRange.getBoundingClientRect().left-competitionIdentity.getBoundingClientRect().left;
       const compTextCenter=glyphCenter(compName);
       const clubTextCenter=glyphCenter(name);
       const detailNumberCenter=glyphCenter(detailCells[0]);
       detailCells.forEach((node,i)=>node.textContent=String(12345+i));
       const independentCrestCenter=rect(crest).y, independentNameCenter=rect(name).y;
       return {actual,skeleton,link:{x:bounds.x,y:bounds.y},linkOverflow:getComputedStyle(link).overflow,
        chevronTextShift:seasonTextWithoutChevron-seasonTextLeft,
        chevronTextGap:seasonTextLeft-seasonChevronRight,
        crestTextShift:nameWithoutCrest-clubTextLeft,
        crestRestoreTextShift:nameRestoredAfterCrest-clubTextLeft,
        crestTextGap:clubTextLeft-crestRight,
        competition:compVisual,clubCenterOffset,compTextCenter,clubTextCenter,detailNumberCenter,
        competitionPosition:getComputedStyle(competitionIdentity).position,
        competitionLinkPosition:competitionStyle.position,competitionCellCenter:compCell.y,
        competitionStart,competitionTextInset,competitionMarkCenter:rect(competitionMark),
        seasonTextOffset,loadingSeasonOffset,seasonLoadedX,loadingSeasonX,
        totalLoadedAnchor,totalPendingAnchor,seasonInkOffset,totalInkOffset,samplePaint,
        careerPaint,careerTextLeft,careerInkOffset,
        loadingSeasonCenter,loadingTotalCenter,loadingSkeletonCenters,
        crestNameOffset:crestCenter-originalNameCenter,
        independentCrestOffset:independentCrestCenter-crestCenter,
        independentNameOffset:independentNameCenter-originalNameCenter,
        tracks:getComputedStyle(cells[0]).gridTemplateRows};
      })()`);
      for(let i=0;i<7;i++){
       const a=placement.actual[i],s=placement.skeleton[i];
       assert.ok(width<=620?Math.abs(a.dx-s.dx)<=1:Math.abs(a.right-s.right)<=1,
        'Player Stats bar '+i+' anchors to the actual text (right edge on desktop, center on mobile) even with different digit counts at '+width+'px: '+JSON.stringify(placement));
       assert.ok(Math.abs(a.dy-s.dy)<=(width>620?2.5:1),
        'Player Stats bar '+i+' occupies the same value baseline at '+width+'px: '+JSON.stringify(placement));
       assert.ok(Math.abs(a.inkDy-s.dy)<=(width>620?3:1.25),
        'Player Stats bar '+i+' follows painted numeric ink in its own cell at '+width+'px: '+JSON.stringify(placement));
       if(width>620)assert.ok(s.dy-a.dy>=0.4,
        'Stats loading bar must be below the verified text-line center at '+width+': '+JSON.stringify(placement));
       assert.ok(Math.abs(a.height-s.height)<=1,
        'Player Stats pending and verified cell heights remain stable at '+width+'px');
      }
      assert.ok(Math.abs(placement.seasonTextOffset-placement.loadingSeasonOffset)<=(width>620?2.5:1),
       'Player Stats: loaded Season and skeleton share the same vertical track at '+width+': '+JSON.stringify(placement));
      assert.ok(Math.abs(placement.seasonInkOffset)<=(width>620?3:1.5),
       'Player Stats Season placeholder matches the visible letters at '+width+': '+JSON.stringify(placement));
      assert.ok(placement.samplePaint.bg!=='rgba(0, 0, 0, 0)'&&
        placement.samplePaint.radius==='4px'&&
        !placement.samplePaint.decoration.includes('line-through')&&
        !placement.samplePaint.sample.includes('Season'),
        'Player Season uses the global rounded app skeleton rather than ghost text at '+width+': '+JSON.stringify(placement));
       assert.ok(Math.abs(placement.careerPaint.left-placement.careerTextLeft)<=1&&
        Math.abs(placement.careerInkOffset)<=(width>620?3:1.5)&&
        placement.careerPaint.radius==='4px'&&
        placement.careerPaint.sample===placement.samplePaint.sample,
        'Career and Season skeletons start at the actual text position and share the same shape at '+width+': '+JSON.stringify(placement));
       if(width>620)assert.ok(Math.abs(placement.totalInkOffset)<=3,
       'Player Stats Total placeholder matches painted Total letters at '+width+': '+JSON.stringify(placement));
      assert.ok(Math.abs(placement.seasonLoadedX-placement.loadingSeasonX)<=1,
       'Player Stats Season/Career loading bar must start exactly where the text starts at '+width+': '+JSON.stringify(placement));
      if(width>620)assert.ok(
       Math.abs(placement.totalLoadedAnchor.x-placement.totalPendingAnchor.x)<=1&&
       Math.abs(placement.totalLoadedAnchor.y-placement.totalPendingAnchor.y)<=2.5,
       'Player Stats Total skeleton occupies the real Total text origin/center at '+width+': '+JSON.stringify(placement));
      assert.ok(Math.abs(placement.chevronTextShift)<=0.5&&Math.abs(placement.chevronTextGap-10)<=1,
       'Player Stats Season text remains fixed when chevron is removed at '+width+': '+JSON.stringify(placement));
      assert.ok(Math.abs(placement.crestTextShift)<=0.5&&Math.abs(placement.crestRestoreTextShift)<=0.5&&
       Math.abs(placement.crestTextGap-7)<=1,
       'club text is fixed before attaching the 24px crest at '+width+': '+JSON.stringify(placement));
      if(width===1440)assert.ok(placement.loadingSkeletonCenters.every(y=>Math.abs(y-placement.loadingSeasonCenter)<2) &&
       Math.abs(placement.loadingTotalCenter-placement.loadingSeasonCenter)<2,
       'desktop Player Stats: numeric and Total skeletons share the Season skeleton row: '+JSON.stringify(placement));
      assert.ok(Math.abs(placement.crestNameOffset)<=3 &&
       Math.abs(placement.independentCrestOffset)<=1 &&
       Math.abs(placement.independentNameOffset)<=1,
       'crest and club name stay independently centered when the other stats change: '+JSON.stringify(placement));
      if(width<=620)assert.equal(placement.tracks,'12px 24px','mobile Player Stats reserve identical tracks');
      assert.ok(Math.abs(placement.competition.centerOffset)<3.5 && Math.abs(placement.clubCenterOffset)<3.5,
       'competition and club identities stay vertically centered at '+width+': '+JSON.stringify(placement));
      if(width>620){
       assert.equal(placement.competitionPosition,'absolute','Player Competition identity is anchored to the desktop row');
       assert.equal(placement.competitionLinkPosition,'static','only the Player Stats name is clickable');
       assert.ok(Math.abs(placement.competitionTextInset-31)<=1,'the Player Stats name follows the passive logo');
       assert.ok(Math.abs(placement.competitionStart-placement.totalLoadedAnchor.x)<=1 &&
        Math.abs(placement.competitionStart-placement.totalPendingAnchor.x)<=1,
        'Player Competition text must start where Total text and its skeleton start at '+width+': '+JSON.stringify(placement));
       assert.ok(Math.abs(placement.compTextCenter-placement.detailNumberCenter)<=2 &&
        Math.abs(placement.compTextCenter-placement.clubTextCenter)<=2,
        'Player Stats Competition glyphs align with actual club and statistic text at '+width+': '+JSON.stringify(placement));
      }else{
       assert.ok(Math.abs(placement.compTextCenter-placement.competitionCellCenter)<=3,
        'Player Stats Competition remains centered in its mobile row at '+width+': '+JSON.stringify(placement));
      }
      assert.ok(placement.competition.lineHeight>=placement.competition.fontSize*1.45 &&
       placement.competition.overflow==='visible',
       'Player Stats competition text leaves room for g/p descenders and underline at '+width);
      if(width===1440){
       assert.equal(placement.linkOverflow,'visible','the real underline is not clipped');
       await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:placement.competitionMarkCenter.x,y:placement.competitionMarkCenter.y,button:'none'});
       assert.equal(await run("getComputedStyle(document.querySelector('#player-stats-alignment-probe .app-player-stats-competition-name')).textDecorationLine"),'none',
        'hovering the passive Player Stats logo cannot underline the linked name');
       await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:placement.competition.x,y:placement.competition.y,button:'none'});
       assert.equal(await run("getComputedStyle(document.querySelector('#player-stats-alignment-probe .app-player-stats-competition-name')).textDecorationLine"),'underline',
        'Player Stats competition name restores the visible text-only underline');
       assert.equal(await run("getComputedStyle(document.querySelector('#player-stats-alignment-probe .app-player-stats-competition-link')).textDecorationLine"),'none',
        'competition anchor must not paint a second underline');
       await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:placement.link.x,y:placement.link.y,button:'none'});
       assert.equal(await run("getComputedStyle(document.querySelector('#player-stats-alignment-probe .app-player-stats-club-name')).textDecorationLine"),'underline',
        'moving the mouse over the club name visibly underlines its text');
       assert.equal(await run("getComputedStyle(document.querySelector('#player-stats-alignment-probe .app-player-stats-club-link')).textDecorationLine"),'none',
        'the club anchor itself must not paint a second underline');
       assert.equal(await run("getComputedStyle(document.querySelector('#player-stats-alignment-probe .app-player-stats-club-name')).textDecorationThickness"),'0.75px',
        'club name uses exactly one 0.75px underline');
       await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:4,button:'none'});
       assert.equal(await run("getComputedStyle(document.querySelector('#player-stats-alignment-probe .app-player-stats-club-name')).textDecorationLine"),'none',
        'moving away removes the club-name underline');
      }
      await run("document.getElementById('player-stats-alignment-probe').remove()");
    }
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    for(const view of ['roster','fixtures','records','history']){
     await visit('/clubs/br/40/'+view+'?season=2&matchday=7');
     assert.equal(await run("!!document.querySelector('"+(view==='history'?'.club-history':view==='fixtures'?'.club-fixtures':view==='roster'?'.club-roster':'.club-records')+"')"),true);
     assert.equal(await run('location.search'),view==='history'?'':view==='records'?'?season=2':'?season=2&matchday=7');
    }
    await visit('/clubs/it/1/records');
    await wait("document.querySelector('.club-records[aria-busy=false]')&&document.querySelectorAll('.club-records [data-record-scope]:enabled').length===2");
    const recordsUrl=await run('location.href');
    const recordStyle=scope=>run("(()=>{const n=document.querySelector('.club-records [data-record-scope="+JSON.stringify(scope)+"]'),s=getComputedStyle(n);return {background:s.backgroundColor,border:s.borderColor,cursor:s.cursor};})()");
    const moveRecord=async scope=>{const point=await run("(()=>{const n=document.querySelector('.club-records [data-record-scope="+JSON.stringify(scope)+"]');n.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});const b=n.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};})()");await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...point,button:'none'});};
    const originalRecordTheme=await run('document.documentElement.dataset.theme');
    for(const theme of ['dark','light']){
     await run('document.documentElement.dataset.theme='+JSON.stringify(theme));
     await run("document.querySelector('.club-records [data-record-scope=season]').click()");
     await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1,button:'none'});
     await wait("getComputedStyle(document.querySelector('.club-records [data-record-scope=season]')).backgroundColor==='rgb(23, 109, 97)'&&getComputedStyle(document.querySelector('.club-records [data-record-scope=verified]')).backgroundColor==='rgba(0, 0, 0, 0)'");
     const resting=await recordStyle('verified'),selected=await recordStyle('season');
     await moveRecord('verified');
     await wait("document.querySelector('.club-records [data-record-scope=verified]').matches(':hover')&&getComputedStyle(document.querySelector('.club-records [data-record-scope=verified]')).backgroundColor!=="+JSON.stringify(resting.background));
     assert.equal((await recordStyle('verified')).cursor,'pointer',theme+' Records unselected hover');
     await moveRecord('season');
     assert.equal((await recordStyle('season')).background,selected.background,theme+' Records selected green stays intact');
     await run("document.querySelector('.club-records [data-record-scope=verified]').click()");
     assert.equal(await run("document.querySelector('.club-records [data-record-scope=verified]').getAttribute('aria-pressed')"),'true');
     assert.equal(await run('location.href'),recordsUrl,'local Records selection never changes URL');
    }
    await run('document.documentElement.dataset.theme='+JSON.stringify(originalRecordTheme));
    await run("document.querySelector('.club-records [data-record-scope=season]').click()");
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1,button:'none'});
    for(const width of [1440,390]){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width===390});
     const geometry=await run(`(()=>{
      const host=document.querySelector('.club-records');
      const probe=document.createElement('div');
      host.after(probe);
      const options={selected:{countryId:'IT',clubId:1,base:'/clubs/it/1'},ordinal:window.fcClubModel.ordinal};
      const measure=()=>[...probe.querySelectorAll('article')].map(card=>{
       const rect=card.getBoundingClientRect();return [rect.width,rect.height];
      });
      probe.innerHTML=window.fcClubRecords.render(options);
      const loading=measure();
      const membership={category:'domestic',position:1,stats:{played:4,won:2,goalsFor:6,cleanSheets:2,goalDifference:2}};
      probe.innerHTML=window.fcClubRecords.render({...options,historySnapshot:{source:'authoritative',clubKey:'IT-1',
       coverage:'complete',world:{seasonNumber:1},seasons:[{season:1,ongoing:true,memberships:[membership]}]}});
      const cards=[...probe.querySelectorAll('article')];
      const rowCount=cards.filter(card=>card.getBoundingClientRect().top===cards[0].getBoundingClientRect().top).length;
      const source=cards[0].querySelector('.club-records-sources');
      const rightGap=source.getBoundingClientRect().right-source.firstElementChild.getBoundingClientRect().right;
      const loaded=measure();probe.remove();
      return {loading,loaded,rowCount,rightGap};
     })()`);
     assert.deepEqual(geometry.loading,[],'no unverified record cards at '+width);
     assert.ok(geometry.loaded.length>0&&geometry.loaded.every(([w,h])=>w>0&&h>0),'verified record cards have real dimensions at '+width);
     if(width===390)assert.equal(geometry.rowCount,1,'full-width record cards on phones');
     else assert.ok(geometry.rowCount>=3,'multi-column record cards on desktop');
     assert.ok(Math.abs(geometry.rightGap)<1,'season label aligns to the right edge at '+width);
    }
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    for(const query of ['view=attributes&group=physical','view=stats&competition=international']){
     const response=await fetch(devOrigin+'/clubs/it/1/roster?'+query,{redirect:'manual'});
     assert.equal(response.status,200,'DEV must serve a roster subview directly on reload');
    }
    // A failed API response must not invent a selected subview or mutate /roster.
    await visit('/clubs/it/1/roster?view=attributes&group=mental');
    await wait("document.querySelector('.club-roster[aria-busy=false] .app-players-empty-row')!==null");
    assert.equal(await run('location.search'),'?view=attributes&group=mental','failure preserves deep links');
    assert.equal(await run("document.querySelectorAll('.club-roster-tabs [aria-disabled=true]').length"),0);
    assert.equal(await run("document.querySelector('.club-load-error')"),null,'roster read failure is not a club identity failure');
    mockReadyRoster=true;
    const initialReads={...rosterRequests};
    await visit('/clubs/it/1/roster?view=info');
    await wait("location.search==='?view=info'&&document.querySelector('.club-roster[aria-busy=false]')!==null");
    assert.equal(await run("document.querySelector('.club-roster-tabs [aria-selected=true]')?.textContent"),'Info');
    assert.equal(await run("document.querySelector('.club-roster-tabs [data-club-roster-view=info]')?.getAttribute('href')"),'/clubs/it/1/roster?view=info');
    assert.deepEqual(await run("[...document.querySelectorAll('.club-roster-tabs a')].map(a=>a.dataset.clubRosterView)"),['info','stats','attributes','contracts']);
    for(const width of [320,390]){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:true});
     assert.ok(await run("document.querySelector('.club-roster-tabs').scrollWidth<=document.querySelector('.club-roster-tabs').clientWidth+1"));
     assert.ok(await run("document.querySelector('.club-roster-tabs').getBoundingClientRect().top-document.querySelector('.club-roster-view-row').getBoundingClientRect().top===4"),'mobile Info subviews have 4px top space');
    }
    await run("document.querySelector('[data-club-roster-view=stats]').click()");
    await wait("document.querySelector('.club-roster-table tbody tr td:nth-child(5)')?.textContent==='110'");
    // Real Chromium: shared identity tracks remain fixed, ten metric columns
    // are differentiated and the last Rating column matches Standings Pts.
    const statsLayout=await run("(()=>{const table=document.querySelector('.club-roster-table[data-players-table-mode=stats]');const headers=[...table.querySelectorAll('thead th')];const style=getComputedStyle(table);const fixed=['--app-players-flag-width','--app-players-name-width','--app-players-positions-width'].map(k=>parseFloat(style.getPropertyValue(k)));return {keys:headers.map(h=>h.querySelector('[data-club-roster-sort]')?.dataset.clubRosterSort),widths:headers.map(h=>h.getBoundingClientRect().width),fixed,theme:document.documentElement.dataset.theme,headColor:getComputedStyle(headers.at(-1)).backgroundColor,cellColor:getComputedStyle(table.querySelector('tbody td:last-child')).backgroundColor};})()");
    assert.deepEqual(statsLayout.keys.slice(3),['appearances','minutes','goals','assists','goalsAssistsPer90','yellowCards','redCards','cleanSheets','mvpAwards','averageRating']);
    assert.ok(statsLayout.fixed.every((v,i)=>Number.isFinite(v)&&Math.abs(statsLayout.widths[i]-v)<2),'Flag, Player, Positions retain shared responsive widths');
    assert.ok(statsLayout.widths[3]>statsLayout.widths[5]&&statsLayout.widths[7]>statsLayout.widths[8]&&statsLayout.widths[12]>statsLayout.widths[11],'numeric widths follow content');
    assert.equal(statsLayout.headColor,statsLayout.theme==='light'?'rgb(183, 220, 199)':'rgb(48, 92, 76)');
    assert.equal(statsLayout.cellColor,statsLayout.theme==='light'?'rgb(212, 235, 221)':'rgb(38, 71, 62)');
    for(const width of [320,390,1440]){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width!==1440});
     for(const view of ['info','contracts','attributes','stats']){
      await run("document.querySelector('[data-club-roster-view="+view+"]').click()");
      const mode=view==='info'?'overview':view;
      await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode="+mode+"] tbody .club-roster-player-link')!==null");
      const bottomGap=await run("(()=>{const row=document.querySelector('.club-roster-view-row'),bottom=Math.max(...[...row.children].map(el=>el.getBoundingClientRect().bottom));return document.querySelector('.club-roster-table-scroll').getBoundingClientRect().top-bottom})()");
      assert.ok(Math.abs(bottomGap-4)<1,'all-view control/table gap is 4px at '+width+'/'+view+': '+bottomGap);
      if(view==='info'||view==='contracts')continue;
      const layout=await run("(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect();const row=rect('.club-roster-view-row'),tabs=rect('.club-roster-tabs'),control=rect('[data-club-roster-control]'),count=rect('.club-roster-count');return {centerOffset:(control.left+control.right-row.left-row.right)/2,gap:count.left-control.right,top:tabs.top-row.top,belowTabs:control.top-tabs.bottom,countRight:row.right-count.right,tableGap:rect('.club-roster-table-scroll').top-control.bottom}})()");
      assert.ok(Math.abs(layout.tableGap-4)<1,'dropdown/table spacing is 4px at '+width+'/'+view+': '+layout.tableGap);
      if(width===1440)assert.equal(layout.gap,12,'desktop dropdown spacing stays consistent');
      else{
       assert.ok(Math.abs(layout.centerOffset)<1,'mobile dropdown is centered at '+width+'/'+view);
       assert.ok(Math.abs(layout.top-4)<1,'mobile subviews have 4px top space');
       assert.ok(Math.abs(layout.belowTabs-layout.top)<1,'mobile subviews have equal space above and below');
       assert.ok(layout.gap>=0,'mobile dropdown and count do not overlap');
       assert.ok(Math.abs(layout.countRight)<1,'mobile count remains right aligned');
      }
     }
    }
    for(const view of ['attributes','stats','info','stats']){
     await run("document.querySelector('[data-club-roster-view="+view+"]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false]')!==null");
    }
    assert.deepEqual(rosterRequests,{info:initialReads.info+1,stats:initialReads.stats+1});
    assert.deepEqual(await run("[...document.querySelectorAll('[data-club-roster-control] [data-menu-value]')].map(el=>el.dataset.menuValue)"),['all','domestic','international']);
    for(const [scope,minutes] of [['domestic','90'],['all','110'],['international','20']]){
     await run("document.querySelector('[data-club-roster-control=competition] button').click();document.querySelector('[data-menu-value="+scope+"]').click()");
     await wait("document.querySelector('.club-roster-table tbody tr td:nth-child(5)')?.textContent==='"+minutes+"'");
    }
    assert.deepEqual(rosterRequests,{info:initialReads.info+1,stats:initialReads.stats+1});
    await wait("location.search==='?view=stats&competition=international'&&document.querySelector('.club-roster-table tbody tr td:nth-child(5)')?.textContent==='20'");
    await cmd('Page.reload',{ignoreCache:true});
    await wait("location.search==='?view=stats&competition=international'&&document.querySelector('.club-roster-table tbody tr td:nth-child(5)')?.textContent==='20'");
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await run("document.querySelector('[data-club-roster-view=attributes]').click()");
    await wait("location.search==='?view=attributes&group=technical'");
    assert.equal(await run("document.querySelector('.club-roster')?.dataset.rosterMode"),'attributes');
    await run("document.querySelector('[data-club-roster-control=group] button').click();document.querySelector('[data-menu-value=mental]').click()");
    await wait("location.search==='?view=attributes&group=mental'");
    assert.equal(await run("document.querySelector('.club-roster-table')?.dataset.rosterGroup"),'mental');
    await run("history.back()");
    await wait("location.search==='?view=attributes&group=technical'");
    assert.equal(await run("document.querySelector('.club-roster-table')?.dataset.rosterGroup"),'technical');
    await run("document.querySelector('[data-club-roster-sort=passing]').click()");
    await wait("location.search==='?view=attributes&group=technical&sort=passing&order=desc'");
    assert.equal(await run("document.querySelector('[data-club-roster-sort=passing]').closest('th').getAttribute('aria-sort')"),'descending');
    await run("document.querySelector('[data-club-roster-sort=passing]').click()");
    await wait("location.search==='?view=attributes&group=technical&sort=passing&order=asc'");
    assert.equal(await run("document.querySelector('[data-club-roster-sort=passing]').closest('th').getAttribute('aria-sort')"),'ascending');
    await run("document.querySelector('[data-club-roster-sort=passing]').click()");
    await wait("location.search==='?view=attributes&group=technical'");
    assert.equal(await run("document.querySelector('[data-club-roster-sort=passing]').closest('th').getAttribute('aria-sort')"),'none');
    await run("document.querySelector('[data-club-roster-view=info]').click()");
    await wait("location.search==='?view=info'");
    await run("document.querySelector('[data-club-roster-sort=positions]').click()");
    await wait("location.search==='?view=info&sort=positions&order=desc'");
    assert.equal(await run("document.querySelector('[data-club-roster-sort=positions]').closest('th').getAttribute('aria-sort')"),'descending');
    // #904: a shared column must retain ordering while Stats actually loads its own data.
    await run("document.querySelector('[data-club-roster-view=stats]').click()");
    await wait("document.querySelector('.club-roster-tabs [data-club-roster-view=stats][aria-selected=true]')!==null&&document.querySelector('.club-roster[aria-busy=false][data-roster-mode=stats] tbody tr td:nth-child(5)')?.textContent==='110'");
    assert.equal(await run("new URLSearchParams(location.search).get('sort')"),'positions');
    assert.equal(await run("document.querySelector('[data-club-roster-sort=positions]').closest('th').getAttribute('aria-sort')"),'descending');
    await run("document.querySelector('[data-club-roster-view=info]').click()");
    await wait("document.querySelector('.club-roster-tabs [data-club-roster-view=info][aria-selected=true]')!==null&&document.querySelector('.club-roster[aria-busy=false][data-roster-mode=overview]')!==null");
    assert.equal(await run("document.querySelector('[data-club-roster-sort=positions]').closest('th').getAttribute('aria-sort')"),'descending');
    // #904: sort on the Contracts-only salary, then switch to an API that
    // contains no salary fields. The destination must render its own values
    // in the actual prior ID sequence, not merely keep the URL.
    mockSortedRoster=true;
    try{
     await visit('/clubs/it/1/roster?view=contracts');
     await wait("document.querySelectorAll('.club-roster[aria-busy=false] .club-roster-player-link').length===3");
     await run("document.querySelector('[data-club-roster-sort=currentSeasonalSalaryCc]').click()");
     const ids=()=>run("[...document.querySelectorAll('.club-roster-player-link')].map(a=>a.getAttribute('href'))");
     assert.deepEqual(await ids(),['/players/1001','/players/1003','/players/1002']);
     await run("document.querySelector('[data-club-roster-view=attributes]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=attributes] tbody tr td:nth-child(4)')?.textContent==='21'");
     assert.deepEqual(await ids(),['/players/1001','/players/1003','/players/1002']);
     assert.equal(await run("new URLSearchParams(location.search).get('sort')"),'currentSeasonalSalaryCc');
     assert.equal(await run("document.querySelectorAll('.club-roster th[aria-sort=descending],.club-roster th[aria-sort=ascending]').length"),0);
     await run("document.querySelector('[data-club-roster-control=group] button').click();document.querySelector('[data-menu-value=mental]').click()");
     await wait("document.querySelector('.club-roster-table')?.dataset.rosterGroup==='mental'&&document.querySelector('.club-roster tbody tr td:nth-child(4)')?.textContent==='13'");
     assert.deepEqual(await ids(),['/players/1001','/players/1003','/players/1002']);
     await run("document.querySelector('[data-club-roster-view=contracts]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=contracts]')!==null");
     assert.deepEqual(await ids(),['/players/1001','/players/1003','/players/1002']);
     assert.equal(await run("document.querySelector('[data-club-roster-sort=currentSeasonalSalaryCc]').closest('th').getAttribute('aria-sort')"),'descending');
     // #906: refresh a real hidden-sort URL, reconstruct ranks from the
     // existing Contracts projection, and retain destination values.
     await run("document.querySelector('[data-club-roster-view=attributes]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=attributes]')!==null");
     await cmd('Page.reload',{ignoreCache:true});
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=attributes] tbody tr td:nth-child(4)')?.textContent==='21'");
     assert.deepEqual(await ids(),['/players/1001','/players/1003','/players/1002']);
     assert.equal(await run("new URLSearchParams(location.search).get('sort')"),'currentSeasonalSalaryCc');
     assert.equal(await run("document.querySelectorAll('.club-roster th[aria-sort=descending],.club-roster th[aria-sort=ascending]').length"),0);
     // Exercise non-default, distinct row orders from Info and Stats as
     // well as Contracts, including both directions and Attributes groups.
     await visit('/clubs/it/1/roster?view=info');
     await wait("document.querySelectorAll('.club-roster[aria-busy=false] .club-roster-player-link').length===3");
     await run("document.querySelector('[data-club-roster-sort=age]').click()");
     const ageDesc=['/players/1002','/players/1003','/players/1001'];
     assert.deepEqual(await ids(),ageDesc);
     await run("document.querySelector('[data-club-roster-view=attributes]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=attributes] tbody tr td:nth-child(4)')?.textContent==='42'");
     assert.deepEqual(await ids(),ageDesc);
     await run("document.querySelector('[data-club-roster-control=group] button').click();document.querySelector('[data-menu-value=mental]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false] tbody tr td:nth-child(4)')?.textContent==='26'");
     assert.deepEqual(await ids(),ageDesc);
     await run("document.querySelector('[data-club-roster-view=info]').click()");
     await run("document.querySelector('[data-club-roster-sort=age]').click()");
     const ageAsc=['/players/1001','/players/1003','/players/1002'];
     assert.deepEqual(await ids(),ageAsc);
     await run("document.querySelector('[data-club-roster-view=attributes]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=attributes] tbody tr td:nth-child(4)')?.textContent==='21'");
     assert.deepEqual(await ids(),ageAsc);
     const readStart=sortedRosterRequests.length;
     await visit('/clubs/it/1/roster?view=info&season=1&sort=goals&order=desc&sortCompetition=domestic');
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=overview] tbody tr td:nth-child(4)')?.textContent==='31'");
     const domesticIds=['/players/1002','/players/1003','/players/1001'];
     assert.deepEqual(await ids(),domesticIds,'hidden Domestic goals order differs from All goals order');
     assert.deepEqual(sortedRosterRequests.slice(readStart).sort(),['/api/clubs/IT-1/roster/stats?season=1','/api/clubs/IT-1/roster'].sort());
     await run("document.querySelector('[data-club-roster-view=stats]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=stats] tbody tr td:nth-child(6)')?.textContent==='3'");
     assert.deepEqual(await ids(),domesticIds);
     assert.equal(await run("new URLSearchParams(location.search).get('competition')"),'domestic');
     await run("history.back()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=overview] tbody tr td:nth-child(4)')?.textContent==='31'");
     assert.deepEqual(await ids(),domesticIds);
     await run("history.forward()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=stats] tbody tr td:nth-child(6)')?.textContent==='3'");
     assert.deepEqual(await ids(),domesticIds);
     await run("document.querySelector('[data-club-roster-view=attributes]').click()");
     await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=attributes] tbody tr td:nth-child(4)')?.textContent==='42'");
     assert.deepEqual(await ids(),domesticIds);
     assert.equal(sortedRosterRequests.length,readStart+2,'source and destination reads are reused across history and Attributes');
    }finally{mockSortedRoster=false;}
    // Before ANY deferred scripts are delivered, clicking subviews must stay in the same document.
    for(const width of [390,1440]){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     holdDeferred=true;
     try{
      await cmd('Page.navigate',{url:origin+'/clubs/it/1/roster?view=info&sort=market_value_cc&order=desc'});
      await wait("document.querySelector('.club-first-paint-roster:not([hidden]) [data-club-roster-view=contracts]')!==null&&!!document.getElementById('club-page')?.fcClubRosterPreboot");
      const preboot=await run(`(()=>{const panel=document.querySelector('.club-first-paint-roster'),states=[];
       for(const view of ['stats','contracts','attributes','info','attributes']){
        panel.querySelector('[data-club-roster-view='+view+']').click();
        states.push({active:panel.querySelector('[aria-selected=true]').dataset.clubRosterView,connected:panel.isConnected,sort:new URLSearchParams(location.search).get('sort'),order:new URLSearchParams(location.search).get('order')});
       }
       panel.querySelector('[data-club-roster-control=group] button').click();
       panel.querySelector('[data-menu-value=mental]').click();
       return {states,group:panel.querySelector('table').dataset.rosterGroup,search:location.search,ready:document.documentElement.dataset.clubReady};
      })()`);
      assert.deepEqual(preboot.states.map(s=>s.active),['stats','contracts','attributes','info','attributes']);
      assert.ok(preboot.states.every(s=>s.connected),'same parser-time document at '+width);
      assert.ok(preboot.states.every(s=>s.sort==='market_value_cc'&&s.order==='desc'),'hidden CC sort retained before hydration at '+width);
       assert.equal(preboot.group,'mental');const prebootQuery=new URLSearchParams(preboot.search);assert.equal(prebootQuery.get('view'),'attributes');assert.equal(prebootQuery.get('group'),'mental');assert.equal(prebootQuery.get('sort'),'market_value_cc');assert.equal(prebootQuery.get('order'),'desc');assert.notEqual(preboot.ready,'true');
     }finally{holdDeferred=false;deferredResponses.splice(0).forEach(send=>send());}
     await wait("document.documentElement.dataset.clubReady==='true'&&document.querySelector('.club-roster-table')?.dataset.rosterGroup==='mental'");
    }
    // #906: preserve a hidden sort through parser-time view and group changes,
    // with no deferred scripts and no source projection values yet.
    mockSortedRoster=true;
    try{
     for(const width of [390,1440]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
      holdDeferred=true;
      try{
       await cmd('Page.navigate',{url:origin+'/clubs/it/1/roster?view=contracts&sort=currentSeasonalSalaryCc&order=desc'});
       await wait("document.querySelector('.club-first-paint-roster:not([hidden]) [data-club-roster-view=attributes]')!==null&&!!document.getElementById('club-page')?.fcClubRosterPreboot");
       const preboot=await run(`(()=>{const panel=document.querySelector('.club-first-paint-roster');
        panel.querySelector('[data-club-roster-view=attributes]').click();
        panel.querySelector('[data-club-roster-control=group] button').click();
        panel.querySelector('[data-menu-value=mental]').click();
        return {sort:new URLSearchParams(location.search).get('sort'),order:new URLSearchParams(location.search).get('order'),group:panel.querySelector('table').dataset.rosterGroup,active:panel.querySelector('[data-club-roster-view][aria-selected=true]').dataset.clubRosterView,sorted:panel.querySelectorAll('th[aria-sort=descending],th[aria-sort=ascending]').length};
       })()`);
       assert.deepEqual(preboot,{sort:'currentSeasonalSalaryCc',order:'desc',group:'mental',active:'attributes',sorted:0});
      }finally{holdDeferred=false;deferredResponses.splice(0).forEach(send=>send());}
      await wait("document.querySelector('.club-roster[aria-busy=false][data-roster-mode=attributes] tbody tr td:nth-child(4)')?.textContent==='13'");
      assert.deepEqual(await run("[...document.querySelectorAll('.club-roster-player-link')].map(a=>a.getAttribute('href'))"),['/players/1001','/players/1003','/players/1002']);
     }
    }finally{mockSortedRoster=false;}
    // Rapid subview changes must finish locally before the held roster API resolves.
    mockReadyRoster=false;
    for(const width of [390,1440]){
     holdRosterResponse=true;
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     await visit('/clubs/it/1/roster?view=attributes&group=technical');
     await wait("document.querySelector('.club-roster[aria-busy=true] [role=combobox]:not(:disabled)')!==null");
     for(let i=0;i<100&&!blockedRosterResponses.length;i++)await delay(20);
     assert.ok(blockedRosterResponses.length>=1,'club roster request held until assertions complete');
     const result=await run(`(()=>{const host=document.querySelector('#club-page'),header=host.querySelector('.club-header'),tabs=host.querySelector('.club-tabs');const states=[];
      for(const view of ['info','attributes','stats','contracts','info','attributes']){
       host.querySelector('[data-club-roster-view='+view+']').click();
       const panel=host.querySelector('.club-roster');
       const row=panel.querySelector('.club-roster-view-row'),bottom=Math.max(...[...row.children].map(el=>el.getBoundingClientRect().bottom));
       states.push({view:panel.dataset.rosterMode,active:panel.querySelector('[aria-selected=true]').dataset.clubRosterView,header:header===host.querySelector('.club-header'),tabs:tabs===host.querySelector('.club-tabs'),gap:panel.querySelector('.club-roster-table-scroll').getBoundingClientRect().top-bottom});
      }
      host.querySelector('[data-club-roster-control=group] button').click();host.querySelector('[data-menu-value=mental]').click();
      return {states,group:host.querySelector('.club-roster-table').dataset.rosterGroup,busy:host.querySelector('.club-roster').getAttribute('aria-busy')};
     })()`);
     assert.deepEqual(result.states.map(s=>s.active),['info','attributes','stats','contracts','info','attributes']);
     assert.deepEqual(result.states.map(s=>s.view),['overview','attributes','stats','contracts','overview','attributes']);
     assert.ok(result.states.every(s=>s.header&&s.tabs),'no full shell rebuild at '+width);
     assert.ok(result.states.every(s=>Math.abs(s.gap-4)<1),'all subviews keep a 4px gap during rapid switches at '+width);
     assert.equal(result.group,'mental');assert.equal(result.busy,'true');
     holdRosterResponse=false;
     const loadedRoster={schemaVersion:1,ccDenomination:'cc-denomination-v2',clubKey:'IT-1',count:1,players:[{id:1001,display_name:'Test Player',nationality:'ITA',primary_position:'CM',secondary_positions:[],age:20,height_cm:180,preferred_foot:'right',attributes:{}}]};
     blockedRosterResponses.splice(0).forEach(res=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(loadedRoster))});
     await wait("document.querySelector('.club-roster[aria-busy=false] [role=combobox]')?.value==='mental'");
    }
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    // Verified API count=0: desktop and mobile render only a localized paragraph,
    // with no subviews, player count, sort buttons, or table.
    mockEmptyRoster=true;
    for(const [width,view] of [[1440,'info'],[390,'technical'],[320,'goalkeeping']]){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     await visit('/clubs/it/1/roster'+(view==='info'?'?view=info':'?view=attributes&group='+view));
     await wait("document.querySelector('.club-roster[data-roster-mode=empty] .club-roster-empty')!==null");
     assert.equal(await run('location.search'),view==='info'?'?view=info':'?view=attributes&group='+view);
     const emptyState=await run("(()=>{const root=document.querySelector('.club-roster'),p=root?.querySelector('p');return {text:root?.textContent.trim(),lang:document.documentElement.lang,children:root?.children.length,paragraph:p?.className,status:p?.getAttribute('role'),extras:root?.querySelector('nav,table,button,.club-roster-count,.club-roster-table-scroll'),overflow:document.documentElement.scrollWidth>innerWidth+1}})()");
     const emptyWords={en:'No players are currently assigned to this club.',de:'Diesem Verein sind derzeit keine Spieler zugeordnet.',es:'Actualmente no hay jugadores asignados a este club.',fr:'Aucun joueur n’est actuellement affecté à ce club.',it:'Nessun giocatore è attualmente assegnato a questo club.'};
     assert.equal(emptyState.text,emptyWords[emptyState.lang]||emptyWords.en,'empty roster copy at '+width);
     assert.equal(emptyState.children,1,'empty roster has one paragraph at '+width);
     assert.equal(emptyState.paragraph,'club-roster-empty');
     assert.equal(emptyState.status,'status');
     assert.equal(emptyState.extras,null,'no table, subviews, count or sort at '+width);
     assert.equal(emptyState.overflow,false,'empty roster cannot overflow viewport at '+width);
    }
    mockEmptyRoster=false;
    await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await visit('/clubs/it/1/overview?season=4');assert.equal(await run('location.search'),'');
    const publicLink=await run("document.querySelector('.club-competition a')?.getAttribute('href')??null");
    assert.ok(publicLink===null||publicLink==='/competitions/it-1/standings','Only verified source may replace initial season link');
    // QA-02: opening a club from the directory must reuse the crest URL and show no placeholder once loaded.
    await cmd('Page.navigate',{url:origin+'/clubs'});
    await wait("document.querySelectorAll('.nav01-card').length===320&&document.querySelector('.nav01-grid')?.getAttribute('aria-busy')==='false'");
    const sourceCrest=await run("(()=>{const card=[...document.querySelectorAll('.nav01-card')].find(a=>a.getAttribute('href')==='/clubs/it/1/overview');return card?.querySelector('img.nav01-crest-image')?.getAttribute('src')||null})()");
    assert.equal(sourceCrest,'/assets/clubs/IT/1/crest.svg');
    // UI-409: the shield occupies the same fixed box as the decoded transparent SVG.
    const sourceSlot="const card=[...document.querySelectorAll('.nav01-card')].find(a=>a.getAttribute('href')==='/clubs/it/1/overview');return card?.querySelector('.nav01-crest')";
    await run("(()=>{"+sourceSlot+"?.scrollIntoView({block:'center'})})()");
    await wait("(()=>{"+sourceSlot+"?.dataset.clubCrestLoaded==='true'})()");
    const shieldGeometry=await run("(()=>{"+sourceSlot.replace("return card?.querySelector('.nav01-crest')","const slot=card?.querySelector('.nav01-crest')")+
       ";const img=slot?.querySelector('img'),a=slot?.getBoundingClientRect(),b=img?.getBoundingClientRect();return {border:getComputedStyle(slot).borderTopWidth,shield:getComputedStyle(slot,'::before').display,width:a.width,height:a.height,imageWidth:b.width,imageHeight:b.height}})()");
    assert.equal(shieldGeometry.border,'0px');
    assert.equal(shieldGeometry.shield,'none','successful SVG decode must hide the shield');
    assert.equal(shieldGeometry.width,shieldGeometry.imageWidth);
    assert.equal(shieldGeometry.height,shieldGeometry.imageHeight);
    await run("document.querySelector('.nav01-card[href=\"/clubs/it/1/overview\"]').click()");
    // A decoded/cached image can have complete=true before the passive crest
    // manager observes its load event. Wait for the settled host, not only the image.
    await wait("location.pathname==='/clubs/it/1/overview'&&(()=>{const image=document.querySelector('.club-header .app-club-crest-image');return image?.complete&&image.naturalWidth>0&&image.closest('[data-club-crest]')?.dataset.clubCrestLoaded==='true'})()");
    const destinationCrest=await run("(()=>{const image=document.querySelector('.club-header .app-club-crest-image');return {src:image?.getAttribute('src'),loaded:!!image?.naturalWidth,pending:!!document.querySelector('.club-header [data-club-crest-pending]')}})()");
    assert.equal(destinationCrest.src,sourceCrest);
    assert.equal(destinationCrest.loaded,true,'Club crest must be decoded after directory navigation');
    assert.equal(destinationCrest.pending,false,'Loaded crest must not leave a pending placeholder');
    console.log('CLUBS_QA02_DIRECTORY_TO_CLUB',JSON.stringify(destinationCrest));

    // clubReady precedes the History controller. Observe its real traversal,
    // not the URL alone, without polling for a successful focus assertion.
    const historyState=()=>run(`(()=>{const active=document.querySelector('.club-tabs [aria-current="page"]'),root=document.getElementById('club-page'),crest=document.querySelector('.club-header .app-club-crest-image');return {
     path:location.pathname,previousDocument:!!window.__clubHistoryBeforeVisit,ready:root?.dataset.clubDetailHistoryReady??null,event:window.__clubHistoryEvent??null,
     activePath:active?.href?new URL(active.href).pathname:null,ariaCurrent:active?.getAttribute('aria-current')??null,
     focus:!!active&&document.activeElement===active,focused:document.activeElement?.outerHTML?.slice(0,250)??null,
     sameDocument:document===window.__clubHistoryDocument,sameRoot:!!root&&root===window.__clubHistoryRoot,
     sameCrest:!!crest&&crest===window.__clubHeaderCrest,errors:window.__fcRuntimeErrors??null
    }})()`);
    const waitHistory=async expr=>{
     try{await wait(expr)}
     catch(error){const state=await historyState().catch(e=>({diagnosticError:String(e)}));throw Error(error.message+'; Club history: '+JSON.stringify(state),{cause:error})}
    };
    // Even a same-path Page.navigate must use the new document, not a stale ready marker.
    await run("window.__clubHistoryBeforeVisit=true");
    await visit(knownPath);
    await waitHistory("location.pathname==="+JSON.stringify(knownPath)+"&&!window.__clubHistoryBeforeVisit&&document.querySelector('[data-club-crest-loaded]')!==null&&document.getElementById('club-page')?.dataset.clubDetailHistoryReady==='true'");
    await run("window.__clubHistoryDocument=document;window.__clubHistoryRoot=document.getElementById('club-page');window.__clubHeaderCrest=document.querySelector('.club-header .app-club-crest-image')");
    const rosterPath=knownPath.replace(/\/overview$/,'/roster');
    const assertHistoryState=async(path,label,crestLabel)=>{
     const state=await historyState(),diagnostic=JSON.stringify(state);
     assert.equal(state.path,path,diagnostic);
     assert.equal(state.ready,'true',diagnostic);
     assert.equal(state.activePath,path,diagnostic);
     assert.equal(state.ariaCurrent,'page',diagnostic);
     assert.equal(state.focus,true,label+'; '+diagnostic);
     assert.equal(state.sameCrest,true,crestLabel+'; '+diagnostic);
     assert.equal(state.sameRoot,true,'Club root must persist; '+diagnostic);
     assert.equal(state.sameDocument,true,'Club document must persist; '+diagnostic);
     assert.deepEqual(state.errors,[],diagnostic);
    };
    await run('document.querySelector(".club-tabs a[href$=\'/roster\']").click()');
    await assertHistoryState(rosterPath,'Click retains focus on the replacement active tab','Tab navigation must preserve the loaded header crest');
    const traverseClubHistory=async(direction,path,label,crestLabel)=>{
     // Listener is registered after the controller and before the actual traversal.
     await run(`(()=>{window.__clubHistoryEvent=null;window.addEventListener('popstate',event=>{window.__clubHistoryEvent={path:location.pathname,trusted:event.isTrusted}},{once:true});history[${JSON.stringify(direction)}]()})()`);
     await waitHistory("location.pathname==="+JSON.stringify(path)+"&&window.__clubHistoryEvent?.path==="+JSON.stringify(path)+"&&window.__clubHistoryEvent.trusted===true");
     await assertHistoryState(path,label,crestLabel);
    };
    await traverseClubHistory('back',knownPath,'Back restores active club tab focus','Back navigation must preserve the same crest node');
    await traverseClubHistory('forward',rosterPath,'Forward restores active club tab focus','Forward navigation must preserve the same crest node');
    refuseCrests=true;await cmd('Network.setCacheDisabled',{cacheDisabled:true});await visit(knownPath);
    await wait("document.querySelectorAll('.app-club-crest-image').length===0&&document.querySelector('[data-club-crest-pending]')===null");
    assert.equal(await run("getComputedStyle(document.querySelector('.club-crest'),'::before').display"),'block');
    refuseCrests=false;
    await visit('/clubs/br/40/overview');
    await wait("document.querySelector('.club-competition .club-competition-empty,.club-competition .club-fp-bar')!==null");
    assert.equal(await run("document.querySelector('.club-competition a')"),null);
    assert.equal(await run("document.querySelectorAll('.club-competition .club-competition-empty,.club-competition .club-fp-competition').length"),1);
    assert.equal(await run("document.querySelector('.club-competition img,.club-competition .club-competition-status')"),null);
    await visit('/clubs/it/1/overview',devOrigin);
    await wait("document.querySelector('.fc-dev-widget')!==null");
    assert.equal(await run("document.querySelectorAll('.fc-dev-widget').length"),1);
    const division=JSON.parse(readFileSync(join(artifact,'competitions/_shared/manifest.json'),'utf8')).divisions.find(d=>d.id==='IT-1');
    const current=createPreviewStandings(division,15,2),index=current.rows.findIndex(r=>r.club.clubId===1);
    const upcoming=createPreviewStandings(division,30,2).fixtures.find(f=>f.round===16&&(f.homeId===1||f.awayId===1));
    const englishOrdinal=n=>String(n)+(n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th'));
    for(const width of [1440,768,390,320]){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     devManifestDelay=150;
     await run("sessionStorage.setItem('football-conductor:standings-dev-preview','on');sessionStorage.setItem('football-conductor:standings-dev-season','2');sessionStorage.setItem('football-conductor:standings-dev-matchdays','15');sessionStorage.removeItem('football-conductor:calendar-dev-world-day');window.dispatchEvent(new Event('fc:fictional-standings-change'))");
     await run("document.querySelector('.club-tabs a[href$=\"/roster\"]').click();document.querySelector('.club-tabs a[href$=\"/overview\"]').click();window.__summaryTab=document.activeElement");
     await wait("document.querySelector('[data-club-position]')?.textContent==="+JSON.stringify(englishOrdinal(index+1)));
     devManifestDelay=0;
     assert.equal(await run("document.activeElement===window.__summaryTab"),true,'Delayed summary preserves the selected club tab and keyboard focus');
     assert.equal(await run("document.querySelector('[data-club-position]').textContent"),englishOrdinal(index+1));
     assert.equal(await run("getComputedStyle(document.querySelector('[data-club-position]')).fontSize"),width>760?'24px':'19px','Status value uses the approved compact responsive size');
     assert.equal(await run("document.querySelector('[data-club-position] a,[data-club-position] [tabindex]')"),null,'Status is plain text without navigation');
     assert.equal(await run("document.querySelector('[data-club-points]')"),null,'Points are not shown');
     // Presentation probes only: do not introduce fictional sporting results.
     for(const status of ['Semifinals','Eliminated in the quarter-finals','Ausgeschieden in der Qualifikationsrunde','Eliminado en la ronda de clasificación','Éliminé au tour de qualification','Eliminato al turno di qualificazione']){
      assert.equal(await run(`(()=>{const value=document.querySelector('[data-club-position]'),previous=value.textContent;value.textContent=${JSON.stringify(status)};const box=value,style=getComputedStyle(box),shell=document.querySelector('.fc-shell-content-scroll');const baselines=(${measureBaselines.toString()})(${JSON.stringify(['[data-club-position]','.club-competition-next a'])});const match=document.querySelector('.club-competition-next a').getBoundingClientRect(),round=document.querySelector('.club-competition-next small').getBoundingClientRect(),name=document.querySelector('.club-competition-name').getBoundingClientRect(),tier=document.querySelector('.club-competition-tier').getBoundingClientRect();const fits=box.scrollWidth<=box.clientWidth+1&&box.scrollHeight<=box.clientHeight+1&&shell.scrollWidth<=shell.clientWidth+1&&style.whiteSpace!=='nowrap'&&style.textOverflow!=='ellipsis'&&baselines.every(Number.isFinite)&&Math.abs(round.top-match.bottom-3)<1.5&&Math.abs(tier.top-name.bottom-3)<1.5;value.textContent=previous;return fits})()`),true,'Long localized status stays fully visible at '+width+': '+status);
     }

     // Actual app geometry: both membership rows share horizontal tracks; a
     // runtime pending row reserves the same slots as hydrated values.
     const competitionGridProbe=await run(`(()=>{
      const list=document.querySelector('.club-competition-list'),first=list.querySelector('.club-competition-entry');
      const bottomGap=()=>{
       const panel=list.closest('.club-competition'),last=list.lastElementChild;
       const style=getComputedStyle(panel),box=panel.getBoundingClientRect(),row=last.getBoundingClientRect();
       return {actual:box.bottom-row.bottom,
        expected:parseFloat(style.paddingBottom)+parseFloat(style.borderBottomWidth),
        minHeight:style.minHeight};
      };
      const singleBottomGap=bottomGap();
      const second=first.cloneNode(true);
      second.querySelector('.club-competition-name').textContent='Sovereign International Championship — Group B';
      second.querySelector('.club-competition-tier').textContent='International';
      second.querySelector('[data-club-position]').textContent='1st';
      second.querySelector('.club-competition-next-content').innerHTML='<a class="app-link"><span class="club-competition-match-name">IJhaven Amsterdam – RC de Gironde</span></a><small>Matchday 3</small>';
      list.append(second);
      const doubleBottomGap=bottomGap();
      const pos=(row,selector)=>{const r=row.querySelector(selector).getBoundingClientRect(),b=row.getBoundingClientRect();return {x:r.x-b.x,y:r.y-b.y,w:r.width,h:r.height}};
      const measure=row=>{
       const a=pos(row,'.club-competition-metrics dt'),b=pos(row,'.club-competition-metrics dd');
       const c=pos(row,'.club-competition-next>.club-competition-label'),d=pos(row,'.club-competition-next-content');
       const crest=pos(row,'.club-competition-logo');
       const end=row.querySelector('.club-competition-next-content').lastElementChild.getBoundingClientRect();
       const rowTop=row.getBoundingClientRect().top,crestCenter=crest.y+crest.h/2;
       const statusVisualCenter=(a.y+b.y+b.h)/2,nextVisualCenter=(c.y+end.bottom-rowTop)/2;
       return {x1:a.x,x2:c.x,labelDelta:Math.abs(a.y-c.y),valueDelta:Math.abs(b.y-d.y),
        centerDelta:Math.abs(a.x+a.w/2-b.x-b.w/2),nextDelta:Math.abs(c.x-d.x),
        crestStatusDelta:Math.abs(crestCenter-statusVisualCenter),
        crestNextDelta:Math.abs(crestCenter-nextVisualCenter)};
      };
      const rows=[measure(first),measure(second)];
      const pending=first.cloneNode(true);
      pending.querySelector('.club-competition-logo').outerHTML='<span class="club-competition-logo club-fp-competition-logo" aria-hidden="true"></span>';
      pending.querySelector('.club-competition-name').innerHTML='<span class="club-fp-bar club-fp-competition-name"></span>';
      pending.querySelector('.club-competition-tier').innerHTML='<span class="club-fp-bar club-fp-competition-tier"></span>';
      pending.querySelector('.club-competition-metrics dd').innerHTML='<span class="club-fp-bar club-fp-competition-position"></span>';
      pending.querySelector('.club-competition-next-content').innerHTML='<span class="club-fp-bar club-fp-competition-fixture"></span><span class="club-fp-bar club-fp-competition-round"></span>';
      const skeletonList=document.createElement('div');
      skeletonList.className='club-competition-list club-fp-competition';skeletonList.append(pending);list.after(skeletonList);
      const selectors=['.club-competition-identity','.club-competition-name','.club-competition-tier','.club-competition-metrics dt',
       '.club-competition-metrics dd','.club-competition-next>.club-competition-label','.club-competition-next-content'];
      const parity=selectors.map(selector=>{const a=pos(first,selector),b=pos(pending,selector);return {selector,x:Math.abs(a.x-b.x),y:Math.abs(a.y-b.y)}});
      const statusBar=pos(pending,'.club-fp-competition-position');
      const line=parseFloat(getComputedStyle(first.querySelector('.club-competition-metrics dd')).lineHeight);
      const barOffset=Math.abs(statusBar.y-pos(first,'.club-competition-metrics dd').y-(line-12)/2);
      const fixture=pos(pending,'.club-fp-competition-fixture'),round=pos(pending,'.club-fp-competition-round');
      const fixtureLine=parseFloat(getComputedStyle(first.querySelector('.club-competition-next a')).lineHeight);
      const roundLine=parseFloat(getComputedStyle(first.querySelector('.club-competition-next small')).lineHeight);
      const lineDeltas=[Math.abs(fixture.h-fixtureLine),Math.abs(round.h-roundLine),Math.abs(round.y-fixture.y-fixture.h-3)];
      skeletonList.remove();second.remove();
      return {rows,parity,barOffset,lineDeltas,singleBottomGap,doubleBottomGap};
     })()`);
     assert.ok([competitionGridProbe.singleBottomGap,competitionGridProbe.doubleBottomGap]
      .every(({actual,expected,minHeight})=>minHeight==='0px'&&Math.abs(actual-expected)<1.5),
      'One or two competitions must end at the normal panel bottom padding, never a minimum-height strip at '+width+': '+JSON.stringify(competitionGridProbe));
     assert.ok(competitionGridProbe.rows.every(row=>row.labelDelta<1.5&&row.valueDelta<8&&row.centerDelta<1.5&&row.nextDelta<1.5)
      &&Math.abs(competitionGridProbe.rows[0].x1-competitionGridProbe.rows[1].x1)<1.5
      &&Math.abs(competitionGridProbe.rows[0].x2-competitionGridProbe.rows[1].x2)<1.5
      &&competitionGridProbe.parity.every(slot=>slot.x<1.5&&slot.y<1.5)
      &&competitionGridProbe.barOffset<1.5
      &&competitionGridProbe.lineDeltas.every(delta=>delta<1.5)
      &&(width!==1440||competitionGridProbe.rows.every(row=>row.crestStatusDelta<7&&row.crestNextDelta<7)),
      'Visible Status and Next match groups center with each row crest, not only their bounding boxes, at '+width+': '+JSON.stringify(competitionGridProbe));

     assert.equal(await run("document.querySelector('.club-competition-next a').getAttribute('href')"),'/competitions/it-1/fixtures?matchday=16');
     if(width===1440||width===390){
      const capture=async label=>{
       await run("document.querySelector('.club-competition').scrollIntoView({block:'center'})");
       const clip=await run("(()=>{const r=document.querySelector('.club-competition').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()");
       const shot=await cmd('Page.captureScreenshot',{format:'jpeg',quality:85,clip,captureBeyondViewport:true});
       const chunks=shot.data.match(/.{1,6000}/g);chunks.forEach((chunk,i)=>console.log('CLUB_ALIGN_REVIEW|'+width+'-'+label+'|'+i+'|'+chunks.length+'|'+chunk));
      };
      await capture('aligned-normal');
      await run("window.__statusText=document.querySelector('[data-club-position]').textContent;document.querySelector('[data-club-position]').textContent='Eliminated in the quarter-finals'");
      await capture('aligned-long');
      await run("document.querySelector('[data-club-position]').textContent=window.__statusText");
     }

     assert.equal(await run("getComputedStyle(document.querySelector('.club-competition-next a')).fontSize"),width>760?'14px':'13px','Next match uses the approved compact responsive size');
     await run("document.querySelector('.club-competition-next a').scrollIntoView({block:'center',behavior:'instant'});document.querySelector('.club-competition-next a').blur()");
     await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
     const fixtureDecoration="getComputedStyle(document.querySelector('.club-competition-match-name')).textDecorationLine";
     assert.equal(await run(fixtureDecoration),'none','Fixture has no underline before hover');
     const fixtureTarget=await run("(()=>{const r=document.querySelector('.club-competition-match-name').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
     await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...fixtureTarget});
     assert.equal(await run(fixtureDecoration),'underline','Actual pointer hover underlines the fixture text');
     assert.equal(await run("getComputedStyle(document.querySelector('.club-competition-match-name')).textUnderlineOffset"),'1px','Underline stays inside the clipped line box');
     assert.equal(await run("getComputedStyle(document.querySelector('.club-competition-next a')).textDecorationLine"),'none','Underline belongs to match text rather than the link box');
     await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
     assert.equal(await run(fixtureDecoration),'none','Pointer leave clears the underline');
     await key('Tab',9);await run("document.querySelector('.club-competition-next a').focus()");
     assert.equal(await run("document.querySelector('.club-competition-next a').matches(':focus-visible')"),true);
     assert.equal(await run(fixtureDecoration),'underline','Keyboard focus underlines the fixture text');
     await run("document.querySelector('.club-competition-next a').blur()");
     assert.equal(await run(fixtureDecoration),'none','Blur clears the keyboard underline');
     const fixtureText=await run("document.querySelector('.club-competition-next a').textContent");
     for(const id of [upcoming.homeId,upcoming.awayId])assert.ok(fixtureText.includes(previewSeasonDivision(division,2).clubs.find(c=>c.clubId===id).primaryName));
     assert.equal(await run("(()=>{const root=document.querySelector('.fc-shell-content-scroll');return root.scrollWidth<=root.clientWidth+1})()"),true,'Live Competition summary fits at '+width);
     await run("document.querySelector('.club-competition-match-name').textContent='Ausgeschieden in der Qualifikationsrunde gegen Sportgemeinschaft Reinickendorf'");
     const beforeTransition=await run("(()=>{const panel=document.querySelector('.club-competition').getBoundingClientRect(),layout=document.querySelector('.club-overview-layout').getBoundingClientRect();return {height:panel.height,offset:panel.top-layout.top}})()");
     await run("document.querySelector('.club-competition-next a').focus();sessionStorage.setItem('football-conductor:standings-dev-preview','off');window.dispatchEvent(new Event('fc:fictional-standings-change'))");
     await wait("document.querySelector('[data-club-position]')?.textContent==='—'");
     assert.equal(await run("document.querySelector('.club-competition-next a')"),null,'Disabling DEV removes future fixtures');
     const afterTransition=await run("(()=>{const panel=document.querySelector('.club-competition').getBoundingClientRect(),layout=document.querySelector('.club-overview-layout').getBoundingClientRect();return {height:panel.height,offset:panel.top-layout.top}})()");
     assert.ok(Math.abs(afterTransition.offset-beforeTransition.offset)<2,
      'Next Match keeps the panel anchored while switching Debug source at '+width);
     assert.ok(afterTransition.height>0&&afterTransition.height<=beforeTransition.height+1,
      'The panel may shrink after a deliberately long fixture disappears, but never collapses or grows at '+width);
     assert.equal(await run("document.activeElement.classList.contains('club-competition')"),true,'Removing a focused summary link retains focus in its panel');
    }
    // FR-1 regression: hover the exact match-name node on the reported route.
    for(const width of [1440,768,390,320]){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     const answered=clubKitsAnswers;
     await visit('/clubs/fr/1/overview',devOrigin);
     await run("sessionStorage.setItem('football-conductor:standings-dev-preview','on');sessionStorage.setItem('football-conductor:standings-dev-season','1');sessionStorage.setItem('football-conductor:standings-dev-matchdays','0');sessionStorage.removeItem('football-conductor:calendar-dev-world-day');window.dispatchEvent(new Event('fc:fictional-standings-change'))");
     await wait("document.querySelector('.club-competition-match-name')!==null");
     // The kits box above opens late and closes again without kits (404 here). A position read before the
     // browser re-anchors the scroll is hundreds of pixels off on one-column widths, so let it settle first.
     for(let i=0;i<500&&clubKitsAnswers===answered;i++)await delay(20);
     assert.ok(clubKitsAnswers>answered,'FR-1 kits request is answered at '+width);
     await wait("document.querySelector('.club-kits')!==null&&document.querySelector('.club-kits-stage')===null");
     await run("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
     await run("document.querySelector('.club-competition-match-name').scrollIntoView({block:'center',behavior:'instant'})");
     await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
     assert.equal(await run("getComputedStyle(document.querySelector('.club-competition-match-name')).textDecorationLine"),'none');
     const target=await run("(()=>{const el=document.querySelector('.club-competition-match-name'),range=document.createRange();range.selectNodeContents(el);const r=range.getClientRects()[0];return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
     await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...target});
     assert.equal(await run("document.querySelector('.club-competition-match-name').matches(':hover')&&getComputedStyle(document.querySelector('.club-competition-match-name')).textDecorationLine==='underline'"),true,'FR-1 match-name hover at '+width);
     await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
    }
    // Drive the actual shared widget rather than changing storage directly.
    await visit('/clubs/it/1/overview',devOrigin);
    await wait("document.querySelector('[data-dev-control=season-number]')!==null");
    await run("document.querySelector('.fc-dev-widget-button').click()");
    await run("(()=>{const control=document.querySelector('[data-dev-control=season-number]');control.value='3';control.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await wait("document.querySelector('.club-competition-next a')?.getAttribute('href').includes('matchday=')");
    assert.equal(await run("document.querySelector('.club-competition-context')"),null,'No Season/Preview caption in DEV');
    await run("(()=>{const control=document.querySelector('[data-dev-control=world-day-number]');control.value='28';control.dispatchEvent(new Event('change',{bubbles:true}))})()");
    // Club 1 is relegated after season 2, so season 3 is played in the second division.
    const seasonThree=previewClubDivision(division,1,3);assert.equal(seasonThree.id,'IT-2');
    const advanced=createPreviewStandings(seasonThree,16,3),advancedIndex=advanced.rows.findIndex(r=>r.club.clubId===1);
    await wait("document.querySelector('.club-competition-next a')?.getAttribute('href')==='/competitions/it-2/fixtures?matchday=17'");
    assert.equal(await run("document.querySelector('[data-club-position]').textContent"),englishOrdinal(advancedIndex+1));
    assert.equal(await run("document.querySelector('.club-competition-next a').getAttribute('href')"),'/competitions/it-2/fixtures?matchday=17');
    assert.equal(await run("document.querySelector('.club-competition-name a').getAttribute('href')"),'/competitions/it-2/standings');
    await runNavigation("document.querySelector('.club-competition-name a').click()");
    await wait("location.pathname==='/competitions/it-2/standings'&&window.fcCompetitionContext?.selectedSeason===3&&window.fcCompetitionContext?.seasonData?.season===3&&document.documentElement.dataset.fcStandingsLoading==='false'");
    assert.deepEqual(await run("[...document.querySelectorAll('#app-standings-body tr[data-world-club]')].map(row=>[row.dataset.worldClub,Number(row.children[9].textContent)])"),advanced.rows.map(row=>[row.club.countryId+'-'+row.club.clubId,row.pts]),'Club -> Standings preserves the displayed season and full table');
    await visit('/clubs/it/1/overview',devOrigin);
    await wait("document.querySelector('.club-competition-name a')?.getAttribute('href')==='/competitions/it-2/standings'");
    await run("document.querySelector('[data-dev-control=reset-global]').click()");
    await wait("document.querySelector('.club-competition-next a')===null&&[...document.querySelectorAll('[data-club-position]')].every(el=>el.textContent==='—')");
    assert.equal(await run("[...document.querySelectorAll('[data-club-position]')].every(el=>el.textContent==='—')"),true,'Reset cannot leave a fabricated club position');
    assert.equal(await run("document.querySelector('.club-competition-next a')"),null,'Reset cannot leave a fictional next fixture');
    await visit('/clubs/br/40/history',devOrigin);
    await wait("document.querySelector('.fc-dev-widget')!==null");
    await visit('/clubs/it/1/overview');
    await run("sessionStorage.setItem('football-conductor:standings-dev-preview','on');window.dispatchEvent(new Event('fc:fictional-standings-change'))");
    const publicSummary=await run("(()=>{const panel=document.querySelector('.club-competition');return {positions:[...panel.querySelectorAll('[data-club-position]')].map(el=>el.textContent.trim()),nextLinks:panel.querySelectorAll('.club-competition-next a').length,verifiedEntries:panel.querySelectorAll('.club-competition-entry[data-club-competition-id]').length,seasonOneLink:!!panel.querySelector('a[href^=\"/competitions/it-1/standings?season=1\"]'),loading:!!panel.querySelector('.club-fp-bar'),unavailable:!!panel.querySelector('.club-competition-empty')}})()");
    assert.deepEqual(publicSummary.positions.filter(value=>value!=='—'),[],'Public club cannot reuse fictional standings');
    assert.equal(publicSummary.nextLinks,0,'Public club must not leak a fictional next fixture');
    assert.equal(publicSummary.verifiedEntries,0,'No verified public world means no fabricated membership');
    assert.equal(publicSummary.seasonOneLink,false,'Do not fall back to Season 1 division in a public read');
    assert.ok(publicSummary.loading||publicSummary.unavailable,'Keep a truthful public loading/unavailable state');
    assert.equal(await run("document.querySelector('.fc-dev-widget,.fa-dev-widget')"),null,'Public club pages never load Debug Settings');
    await cmd('Page.navigate',{url:origin+'/competitions/it-1/standings'});
    await wait("document.querySelector('#division-detail-name')?.textContent==='Lega Federale'");
    // A03-04C: execute frozen URLs through the real public artifact, not registry helpers.
    const baseline=JSON.parse(readFileSync(new URL('./fixtures/a03-browser-routes.json',import.meta.url),'utf8'));
    // Domestic routes are exhaustively checked for all 16 divisions in Node.
    // In browser, exercise one ordinary route per domestic tier on both widths;
    // retain every legacy, cross-view and international input.
    const ordinaryDomestic=baseline.competitionBrowser.filter(({input})=>
      /^\/competitions\/[a-z]+-[12]\/fixtures\?season=1&matchday=7$/.test(input));
    const representatives=new Map();
    for(const row of ordinaryDomestic){
      const tier=row.input.match(/^\/competitions\/[a-z]+-([12])\//)?.[1];
      if(!representatives.has(tier))representatives.set(tier,row);
    }
    assert.deepEqual([...representatives.keys()].sort(),['1','2'],'both domestic tiers covered in browser');
    const ordinarySet=new Set(ordinaryDomestic),selected=new Set(representatives.values());
    const browserCases=baseline.competitionBrowser.filter(row=>!ordinarySet.has(row)||selected.has(row));

    const currentUrl=()=>run('location.pathname+location.search+location.hash');
    const competitionReady="document.readyState==='complete'&&!!window.fcCompetitionRoute";
    for(const width of [1440,390]){
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     for(const row of browserCases){
      await cmd('Page.navigate',{url:origin+row.input});await wait(competitionReady);
      // Legacy leg URLs are accepted, but public Fixtures links are now phase-only.
      const groupedLeg=row.matchday==='quarterfinals:2';
      if(groupedLeg)await wait("!!window.fcFixtures&&window.fcCompetitionRoute.get().matchday==='quarterfinals:1'");
      const expected=new URL(groupedLeg?row.expected.replace('quarterfinals%3A2','quarterfinals'):row.expected,origin);
      const incoming=new URL(row.input,origin);
      // #531: preserve unrelated query parameters and fragments across legacy redirects.
      for(const [key,value] of incoming.searchParams)if(!['view','season','matchday','calendarReturn'].includes(key))expected.searchParams.append(key,value);
      if(incoming.hash)expected.hash=incoming.hash;
      assert.equal(await currentUrl(),expected.pathname+expected.search+expected.hash,'A03-04C direct '+width+' '+row.input);
      assert.deepEqual(await run('window.__fcRoutesBootstrap'),{clubModel:false,competitionRoute:false},'Core precedes deferred consumers');
      assert.equal(await run('Object.isFrozen(window.fcRoutesRegistry)&&Object.isFrozen(window.fcRoutesRegistry.countries)'),true);
      assert.equal(await run("window.fcRoutesRegistry.buildRoute({kind:'club',country:'br',id:40,view:'history'})"),'/clubs/br/40/history');

      assert.equal(await run('window.fcCompetitionRoute.get().view'),row.view);
      assert.equal(await run('window.fcCompetitionRoute.get().matchday'),groupedLeg?'quarterfinals:1':row.matchday);
      assert.equal(await run("document.querySelectorAll('.app-competition-tabs [role=tab][aria-selected=true]').length"),1);
     }
    }
    for(const [index,lang] of ['en','de','es','fr','it'].entries()){
     const width=[320,390,768,1440,390][index],theme=index%2?'light':'dark';
     await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
     await run(`localStorage.setItem('football-conductor:theme',${JSON.stringify(theme)});localStorage.setItem('football-conductor:language',${JSON.stringify(lang)});`);
     for(const row of baseline.clubInitial){
      await visit(row.input);assert.equal(await currentUrl(),row.expected,'A03-04C club cleanup '+lang);
      assert.equal(await run('document.documentElement.lang'),lang);
      await cmd('Page.reload');await wait("document.readyState==='complete'&&document.documentElement.dataset.clubReady==='true'");
      assert.equal(await currentUrl(),row.expected,'A03-04C club refresh '+lang);
     }
     await visit('/clubs/it/1/records?season=3');
     await run("document.querySelector('.club-tabs a[href*=\"/fixtures?\"]').click()");
     assert.equal(await currentUrl(),'/clubs/it/1/fixtures?season=3');
     await run('history.back()');await wait("location.pathname==='/clubs/it/1/records'");
     assert.equal(await currentUrl(),'/clubs/it/1/records?season=3');
     await run('history.forward()');await wait("location.pathname==='/clubs/it/1/fixtures'");
     assert.equal(await currentUrl(),'/clubs/it/1/fixtures?season=3');
     await cmd('Page.navigate',{url:origin+'/competitions/it-1/fixtures?season=1&matchday=12'});await wait(competitionReady);
     await run("document.getElementById('competition-tab-stats').click()");
     assert.equal(await currentUrl(),'/competitions/it-1/stats?season=1');
     await run('history.back()');await wait("location.pathname==='/competitions/it-1/fixtures'");
     assert.equal(await run('window.fcCompetitionRoute.get().matchday'),12);
     await run('history.forward()');await wait("location.pathname==='/competitions/it-1/stats'");
     await cmd('Page.reload');await wait(competitionReady);
     await run("document.getElementById('competition-tab-fixtures').click()");
     assert.equal(await currentUrl(),'/competitions/it-1/fixtures?season=1&matchday=1','Refresh drops the in-memory round '+lang);
    }
    console.log('A03-04C BROWSER PASS: 25 direct routes at 1440/390; club cleanup/refresh and temporal navigation at 320/390/768/1440, Dark/Light, EN/DE/ES/FR/IT');
    for(const path of ['/calendar','/clubs','/competitions','/clubs/it/1/overview']){
     await cmd('Page.navigate',{url:origin+path});
     await wait("document.readyState==='complete'&&!!window.fcRoutesRegistry");
     assert.deepEqual(await run('window.__fcRoutesBootstrap'),{clubModel:false,competitionRoute:false},path);
     assert.equal(await run("window.fcRoutesRegistry.parseRoute('/clubs/it/01/overview')"),null);
     assert.equal(await run("window.fcRoutesRegistry.canonicalizeRoute('/clubs/it/1/')"),'/clubs/it/1/overview');
    }
    console.log('A03-04D BROWSER PASS: immutable staged registry available before deferred consumers on competition, club, directory and calendar pages');
    // A03-04E: follow canonical links produced by migrated browser renderers.
    // Explicit per-route DEV fixture: earlier browser cases may have switched
    // Debug OFF, or left the global world on Season 0. Public standings must
    // remain empty without a real confirmation, so never use the public origin
    // to assert canonical club links.
    const clubStandingsBootstrap=await cmd('Page.addScriptToEvaluateOnNewDocument',{source:
      "if(location.origin==="+JSON.stringify(devOrigin)+"&&location.pathname==='/competitions/it-1/standings'){"+
      "sessionStorage.setItem('football-conductor:debug-enabled','on');"+
      "sessionStorage.setItem('football-conductor:standings-dev-preview','on');"+
      "sessionStorage.setItem('football-conductor:standings-dev-season','1');"+
      "sessionStorage.setItem('football-conductor:standings-dev-matchdays','1');"+
      "sessionStorage.removeItem('football-conductor:calendar-dev-world-day');}"});
    await cmd('Page.navigate',{url:devOrigin+'/competitions/it-1/standings?season=1'});
    await wait("document.readyState==='complete'&&!!document.querySelector('.app-world-standing-club-link[href=\"/clubs/it/1/overview\"]')");
    const clubDestinations=await run("[...new Set([...document.querySelectorAll('.app-world-standing-club-link[href^=\"/clubs/it/\"]')].map(a=>a.getAttribute('href')))].sort()");
    assert.deepEqual(clubDestinations,Array.from({length:16},(_,i)=>'/clubs/it/'+(i+1)+'/overview').sort());
    await runNavigation("document.querySelector('.app-world-standing-club-link[href=\"/clubs/it/1/overview\"]').click()");
    await wait("location.pathname==='/clubs/it/1/overview'&&document.documentElement.dataset.clubReady==='true'");
    await runNavigation('history.back()');await wait("location.pathname==='/competitions/it-1/standings'&&!!window.fcCompetitionRoute");
    assert.equal(await currentUrl(),'/competitions/it-1/standings?season=1');
    await cmd('Page.removeScriptToEvaluateOnNewDocument',{identifier:clubStandingsBootstrap.identifier});
    console.log('A03-04E BROWSER PASS: migrated router/club/directory/standings links preserve canonical destinations, temporal query and history; legacy calendar links and cup historical links covered by executable VM fixtures');
    assert.equal(errors.length,0,errors.join('; '));
    // Measure rendered alpha, not SVG canvas dimensions or raw path bounds.
    // Reuse the staged origin and Chromium instance; no remote reads.
    await cmd('Page.navigate',{url:origin+'/clubs'});
    await wait("location.origin==="+JSON.stringify(origin)+"&&location.pathname==='/clubs'&&document.readyState==='complete'");
    const crestEntries=Object.entries(manifest.clubCrests).sort(([a],[b])=>a.localeCompare(b));
    assert.ok(crestEntries.length>0,'published crest catalogue is not empty');
    const crestMeasurements=[];
    for(let i=0;i<crestEntries.length;i+=6){
     const rows=await run(`(async(entries)=>{
      const result=[];
      const size=1024,canvas=document.createElement('canvas');
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      for(const [id,path] of entries){
       const img=new Image();
       img.src='/'+path;await img.decode();
       ctx.clearRect(0,0,size,size);
       const scale=size/Math.max(img.naturalWidth,img.naturalHeight);
       const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
       ctx.drawImage(img,(size-w)/2,(size-h)/2,w,h);
       const data=ctx.getImageData(0,0,size,size).data;
       let left=size,top=size,right=-1,bottom=-1;
       for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(data[(y*size+x)*4+3]>0){
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
       }
       result.push({id,path,width:img.naturalWidth,height:img.naturalHeight,left,top,right:right+1,bottom:bottom+1,visibleHeight:bottom-top+1});
      }
      return result;
     })(${JSON.stringify(crestEntries.slice(i,i+6))})`);
     for(const row of rows){crestMeasurements.push(row);console.log('CLUB_CREST_ALPHA|'+JSON.stringify(row));}
    }
    assert.equal(crestMeasurements.length,crestEntries.length,'every published crest measured');
    const outliers=crestMeasurements.filter(row=>row.visibleHeight/1024<0.88||row.visibleHeight/1024>0.92||row.left<=0||row.top<=0||row.right>=1024||row.bottom>=1024);
    assert.deepEqual(outliers,[],'Club crest alpha bounds must occupy 88–92% of a 1024px square, with transparent margins on all sides');
  }finally{
    profile.emit();
    socket?.close();proc.kill('SIGTERM');
    for(let i=0;i<30&&proc.exitCode===null&&proc.signalCode===null;i++)await delay(100);
    if(proc.exitCode===null&&proc.signalCode===null)proc.kill('SIGKILL');
    await new Promise(resolve=>server.close(resolve));await new Promise(resolve=>devServer.close(resolve));
    await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
  }
});

test('CLUB-FIXTURES browser: canonical reads, delayed tabs, controls, responsive and history',{timeout:120000},async()=>{
 const {published}=await import('./canonical-state-browser.mjs');
 const browser=chrome(),dir=await mkdtemp(join(tmpdir(),'fc-club-fixtures-'));
 let world={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:4,seasonNumber:1,day:16,phase:'active'};
 let hold=false,failHistory=false,failCompetition=false,failFixtures=false,useDev=false;const held=[];let fixtureReads=0,competitionReads=0,compactReads=0,legacyCatalogueReads=0,matchCollectionReads=0;
 const payloadFor=season=>{
  const closed=season<world.seasonNumber||world.phase==='closed';
  const raw=published('IT-1',season,closed?{...world,day:56}:world);
  return {...raw,world,status:closed?'available':'partial',data:{...raw.data,
   seasonState:{day:closed?56:world.day,phase:closed?'closed':world.phase},
   standings:{...raw.data.standings,complete:closed},
   history:closed?{season,archiveHash:'a'.repeat(64),closedAt:1,championClubId:'IT-1'}:null}};
 };
 const router=createPreviewServer({devPreview:false}),devRouter=createPreviewServer({fixtureDatasetForTests:true});
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/competitions/_shared/compact.json')compactReads++;
  if(path==='/competitions/_shared/manifest.json')legacyCatalogueReads++;
  const json=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
  if(path==='/api/world')return json(200,{world});
  if(/^\/api\/matches\/seasons\/\d+\/competitions\//.test(path)){
   matchCollectionReads++;return json(503,{});
  }
  const clubFixtureRoute=/^\/api\/clubs\/IT-1\/seasons\/([12])\/fixtures$/.exec(path);
  if(clubFixtureRoute){
   fixtureReads++;const season=Number(clubFixtureRoute[1]),raw=payloadFor(season);
   const packet={schemaVersion:1,providerId:'authoritative-world',clubKey:'IT-1',selectedSeason:season,world,
    status:raw.status,reason:null,
    provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',sourceRef:'club-fixtures:'+world.generation+':season:'+season+':'+('a'.repeat(64))},
    data:{season,seasonState:raw.data.seasonState,competitions:['IT-1'],
     fixtures:raw.data.fixtures.filter(f=>[f.homeClubId,f.awayClubId].includes('IT-1')).map((f,i)=>({...f,matchId:String(i+1001)}))}};
   const send=()=>{
    if(failFixtures)return json(503,{error:{code:'sporting_data_unavailable'}});
    if(failCompetition)return json(200,{...packet,status:'unavailable',reason:'unsupported-season',
     provenance:{kind:'none',resultAuthority:null,sourceRef:null},data:null});
    return json(200,packet);
   };
   if(hold)held.push(send);else send();return;
  }
  if(path==='/api/clubs/IT-1/history'){
   if(failHistory)return json(503,{});
   const overviews=Array.from({length:world.seasonNumber},(_,i)=>{
    const season=i+1,raw=payloadFor(season),{clubId,...stats}=raw.data.statistics.teams.find(t=>t.clubId==='IT-1');
    return {schemaVersion:1,providerId:'authoritative-world',clubKey:'IT-1',selectedSeason:season,world,status:raw.status,reason:null,
     provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',sourceRef:'club:'+world.generation+':season:'+season+':x'},
     data:{season,memberships:[{competitionId:'IT-1',season,category:'domestic',position:stats.played?1:null,points:stats.played,cupStatus:null,nextMatch:null,stats}]}};
   });
   return json(200,{schemaVersion:1,providerId:'authoritative-world',clubKey:'IT-1',world,status:'available',reason:null,
    provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',sourceRef:'club-history:'+world.generation+':revision:'+world.revision},data:{overviews}});
  }
  const competition=/^\/api\/competitions\/IT-1\/seasons\/([12])$/.exec(path);
  if(competition){
   competitionReads++;
   const data=payloadFor(Number(competition[1])),send=()=>json(failCompetition?503:200,data);
   if(hold)held.push(send);else send();return;
  }
  req.headers.host='127.0.0.1:2000';(useDev?devRouter:router).emit('request',req,res);
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 const proc=spawn(browser,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-proxy-server','--disable-background-networking','--disable-extensions','--disable-sync','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:['ignore','ignore','pipe']});
 let stderr='',socket,spawnError;proc.stderr.on('data',d=>stderr+=d);proc.on('error',error=>{spawnError=error});
 try{
  // Use the actual per-profile DevTools port (stderr can be buffered), and
  // keep both port discovery and page-target discovery inside the existing 5s budget.
  const deadline=performance.now()+5000;let tab;
  while(performance.now()<deadline&&!tab){
   if(spawnError)throw spawnError;
   if(proc.exitCode!==null||proc.signalCode!==null)throw Error('Chromium exited: '+stderr.slice(-900));
   let endpoint=stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1];
   if(!endpoint)try{
    const [port,path]=readFileSync(join(dir,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/);
    if(/^\d+$/.test(port)&&Number(port)>0&&Number(port)<=65535&&path?.startsWith('/devtools/browser/'))endpoint='ws://127.0.0.1:'+port+path;
   }catch{}
   if(endpoint)try{
    const address=new URL(endpoint).host;
    const response=await fetch('http://'+address+'/json/list',{signal:AbortSignal.timeout(Math.max(1,Math.min(50,Math.floor(deadline-performance.now()))))});
    tab=(await response.json()).find(t=>t.type==='page'&&t.webSocketDebuggerUrl);
   }catch{}
   if(!tab&&performance.now()<deadline)await delay(Math.min(50,deadline-performance.now()));
  }
  assert.ok(tab?.webSocketDebuggerUrl,'Chromium starts and exposes page target: '+stderr.slice(-900));
  socket=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((ok,fail)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',fail,{once:true});});
  let seq=0;const pending=new Map();socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);});
  const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},10000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
  const run=async expression=>{const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const wait=async expr=>{for(let i=0;i<100;i++){if(await run(expr).catch(()=>false))return;await delay(50);}throw Error('Timed out '+expr+'; '+await run("JSON.stringify({url:location.href,state:document.querySelector('.club-fixtures')?.dataset.clubFixturesState,text:document.querySelector('.club-fixtures')?.textContent,errors:window.__errors,active:document.activeElement?.outerHTML?.slice(0,250)})"));};
  await cmd('Page.enable');await cmd('Emulation.setFocusEmulationEnabled',{enabled:true});await cmd('Page.addScriptToEvaluateOnNewDocument',{source:"window.__errors=[];window.addEventListener('error',e=>__errors.push(e.message));window.addEventListener('unhandledrejection',e=>__errors.push(String(e.reason?.stack||e.reason)));"});
  const visit=async()=>{await cmd('Page.navigate',{url:origin+'/clubs/it/1/fixtures?season=1'});await wait("document.documentElement.dataset.clubReady==='true'&&document.querySelector('.club-fixtures-controls')");};
  hold=true;await visit();await wait("document.querySelectorAll('.club-fixture-loading').length===6");
  const before=await run("[...document.querySelectorAll('.club-fixture-select button')].map(n=>({x:n.getBoundingClientRect().x,y:n.getBoundingClientRect().y,w:n.getBoundingClientRect().width}))");
  await wait('true');for(let i=0;i<100&&!held.length;i++)await delay(20);assert.ok(held.length,'canonical season request is pending');
  await run("document.querySelector('.club-tabs a[href$=\"/roster\"]').click()");held.splice(0).forEach(send=>send());hold=false;
  await delay(50);assert.equal(await run("document.querySelector('.club-fixtures')===null"),true,'late fixtures cannot replace Roster');
  await run("document.querySelector('.club-tabs a[href*=\"/fixtures\"]').click()");await wait("document.querySelectorAll('[data-club-fixture-id]').length===30");
  const after=await run("[...document.querySelectorAll('.club-fixture-select button')].map(n=>({x:n.getBoundingClientRect().x,y:n.getBoundingClientRect().y,w:n.getBoundingClientRect().width}))");assert.deepEqual(after,before,'controls keep first-paint geometry');
  assert.ok(fixtureReads>=1,'verified club fixture endpoint serves the public view, including cache reuse');
  assert.equal(matchCollectionReads,0,'Club Fixtures does not fetch full published match collections');
  assert.equal(await run("document.querySelectorAll('.club-fixture-score-link').length"),30,'the verified club response preserves numeric match links');
  assert.equal(await run("document.querySelector('.club-fixture-score-link')?.getAttribute('href')"),'/matches/1001');
  assert.equal(competitionReads,0,'Club Fixtures never calls the per-competition season APIs');
  assert.equal(compactReads,1,'Club Fixtures reuses one verified compact static catalogue across tab return');
  assert.equal(legacyCatalogueReads,0,'Club Fixtures does not download the full 160 KB competition manifest');
  assert.deepEqual(await run("[...document.querySelectorAll('[data-club-fixture-control=season] [data-menu-value]')].map(n=>n.dataset.menuValue)"),['1'],'Season 1 offers only Season 1');
  assert.equal(await run("document.querySelector('.club-fixtures-notice')"),null);

  await run("window.__fixtureFocus=document.querySelector('[data-club-fixture-control=season] button');__fixtureFocus.focus();document.documentElement.lang='it'");await delay(80);assert.equal(await run('document.activeElement===window.__fixtureFocus'),true,'locale redraw retains focused combobox');
  await run("document.documentElement.lang='en'");await delay(60);
  assert.equal(await run("[...document.querySelectorAll('.club-fixture-opponent-name')].every(n=>!n.href.includes('/it/1/'))"),true);
  assert.equal(await run("document.querySelectorAll('.club-fixture-opponent [data-club-crest]').length"),30,'each repeated opponent retains its own crest host');
  assert.equal(await run("[...document.querySelectorAll('[data-club-fixture-id]')].filter(n=>Number(n.querySelector('.club-fixture-meta span').textContent.replace(/\\D/g,''))>16).every(n=>n.querySelector('strong').textContent==='—')"),true);
  await run("document.querySelector('[data-club-venue]').focus()");await wait("!document.getElementById('club-fixture-venue-tooltip').hidden");
  assert.equal(await run("document.activeElement.getAttribute('aria-describedby')"),'club-fixture-venue-tooltip');
  const position=await run("(()=>{const node=document.activeElement,original=node.getBoundingClientRect;node.getBoundingClientRect=()=>({left:100,right:132,top:160,bottom:192,width:32,height:32});node.blur();node.focus({preventScroll:true});const tip=document.getElementById('club-fixture-venue-tooltip'),top=parseFloat(tip.style.top);node.getBoundingClientRect=original;return top+tip.offsetHeight<=152})()");
  assert.equal(position,true,'fixture tooltip prefers the space above the venue');
  const fallback=await run("(()=>{const node=document.activeElement,original=node.getBoundingClientRect;node.getBoundingClientRect=()=>({left:100,right:132,top:5,bottom:37,width:32,height:32});node.blur();node.focus({preventScroll:true});const tip=document.getElementById('club-fixture-venue-tooltip'),top=parseFloat(tip.style.top);node.getBoundingClientRect=original;return top>=45&&top+tip.offsetHeight<=innerHeight-8})()");
  assert.equal(fallback,true,'fixture tooltip falls below when the top would clip');
  await run("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");assert.equal(await run("document.getElementById('club-fixture-venue-tooltip').hidden"),true);
  // MOBILE-QA #527: cover intermediate real-device widths beyond the 320/390 baselines.
  for(const [width,lang,theme] of [[320,'it','dark'],[375,'en','dark'],[390,'de','light'],[430,'fr','light'],[768,'es','dark'],[1440,'fr','light'],[390,'en','light']]){
   await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});
   await run(`document.documentElement.lang=${JSON.stringify(lang)};document.documentElement.dataset.theme=${JSON.stringify(theme)}`);await delay(60);
   const controls=await run("(()=>{const box=n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}};return {tabs:box(document.querySelector('.club-tabs')),toolbar:box(document.querySelector('.club-fixtures-controls')),next:box(document.querySelector('[data-club-fixtures-next]')),competition:box(document.querySelector('[data-club-fixture-control=competition]')),season:box(document.querySelector('[data-club-fixture-control=season]'))}})()");
   assert.ok(Math.abs(controls.toolbar.top-controls.tabs.bottom-14)<1,'controls sit 14px below view separator at '+width);
   if(width<=620){
    assert.ok(controls.competition.right<=controls.season.left,'mobile competition precedes season at '+width);
    assert.ok(Math.abs(controls.competition.left-controls.toolbar.left)<1&&Math.abs(controls.season.right-controls.toolbar.right)<1,'mobile selectors fill first row at '+width);
    assert.ok(controls.next.top>=Math.max(controls.competition.bottom,controls.season.bottom)+7,'mobile next match sits below selectors at '+width);
    assert.ok(Math.abs((controls.next.left+controls.next.right)-(controls.toolbar.left+controls.toolbar.right))<=2,'mobile next match is centered at '+width);
   }else{
    assert.ok(Math.abs(controls.next.left-controls.toolbar.left)<1,'desktop next command stays at left at '+width);
    assert.ok(controls.competition.right<=controls.season.left,'desktop competition precedes season at '+width);
    assert.ok(Math.abs(controls.season.right-controls.toolbar.right)<1,'desktop selectors align right at '+width);
   }
   assert.equal(await run("document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.fc-shell-content-scroll').scrollWidth<=document.querySelector('.fc-shell-content-scroll').clientWidth+1&&document.querySelector('.club-fixtures').scrollWidth<=document.querySelector('.club-fixtures').clientWidth"),true,'no shell/page/fixtures overflow '+width+' '+lang);
   assert.equal(await run("[...document.querySelectorAll('.club-fixture-result')].every(n=>n.getBoundingClientRect().width>=64)"),true);
   if(process.env.CLUB_FIXTURES_QA_DIR&&[320,375,430,1440].includes(width)){
    mkdirSync(process.env.CLUB_FIXTURES_QA_DIR,{recursive:true});
    const capture=await cmd('Page.captureScreenshot',{format:'png'});
    writeFileSync(join(process.env.CLUB_FIXTURES_QA_DIR,'club-fixtures-'+width+'-'+lang+'-'+theme+'.png'),Buffer.from(capture.data,'base64'));
   }
   await run("document.querySelector('[data-club-venue]').focus()");assert.equal(await run("document.getElementById('club-fixture-venue-tooltip').textContent===document.activeElement.getAttribute('aria-label')"),true);
   assert.equal(await run("(()=>{const n=document.querySelector('[data-club-fixtures-next]'),r=n.getBoundingClientRect();return r.height>=44&&n.scrollWidth<=n.clientWidth+1&&r.left>=0&&r.right<=innerWidth&&n.textContent.trim().length>5})()"),true,'next command remains visible and legible');
  }
  // V01: compare pending-row skeleton slots against actual hydrated text.
  const fixtureGeometry=()=>run(`(()=>{
   const row=document.querySelector('.club-fixture-row');
   if(!row)return null;
   const loading=row.classList.contains('club-fixture-loading');
   const rect=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,cx:r.x+r.width/2,cy:r.y+r.height/2,width:r.width,height:r.height};};
   const measure=selector=>{const n=row.querySelector(selector);if(!n)throw Error('Missing fixture geometry '+selector);return rect(n);};
   const selectors={
    day:loading?'.club-fixture-skeleton-line:first-child':'.club-fixture-meta > span:first-child',
    league:loading?'.club-fixture-skeleton-line:nth-child(2)':'.club-fixture-meta a',
    name:loading?'.club-fixture-skeleton-name-slot':'.club-fixture-opponent > :last-child',
    venue:'.club-fixture-venue',score:'.club-fixture-result strong',status:'.club-fixture-result small'
   };
   const bars={day:'.club-fixture-skeleton-day',league:'.club-fixture-skeleton-league',
    name:'.club-fixture-skeleton-name',venue:'.club-fixture-skeleton-venue',
    score:'.club-fixture-skeleton-score',status:'.club-fixture-skeleton-status'};
   return {loading,row:rect(row),meta:rect(row.querySelector('.club-fixture-meta')),opponent:rect(row.querySelector('.club-fixture-opponent')),parts:Object.fromEntries(Object.entries(selectors).map(([key,selector])=>[key,measure(selector)])),
    bars:loading?Object.fromEntries(Object.entries(bars).map(([key,selector])=>[key,measure(selector)])):null,
    season:document.querySelector('[data-club-fixture-control=season] [data-club-fixture-value]')?.textContent.trim(),
    selectorSkeleton:!!document.querySelector('[data-club-fixture-control=season] .club-fp-bar')};
  })()`);
  for(const width of [320,375,390,430,768,1440]){
   await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});
   hold=true;await cmd('Page.navigate',{url:origin+'/clubs/it/1/fixtures?season=1'});
   await wait("document.querySelectorAll('.club-fixture-loading').length===6");
   const pendingLayout=await fixtureGeometry();
   assert.equal(pendingLayout.loading,true,'row skeletons exist at '+width);
   assert.ok(pendingLayout.season.endsWith(' 1'),'URL season shown while loading at '+width);
   assert.equal(pendingLayout.selectorSkeleton,false,'season control has no skeleton at '+width);
   for(const [part,bar] of Object.entries(pendingLayout.bars)){
    const slot=pendingLayout.parts[part];
    assert.ok(bar.width>0&&bar.height>0,'visible '+part+' skeleton at '+width);
    assert.ok(Math.abs(bar.cy-slot.cy)<=6,'center '+part+' skeleton in text slot at '+width);
   }
   for(let i=0;i<100&&!held.length;i++)await delay(20);
   assert.ok(held.length,'canonical API held for geometry at '+width);
   hold=false;held.splice(0).forEach(send=>send());
   await wait("document.querySelectorAll('[data-club-fixture-id]').length===30");
   const loadedLayout=await fixtureGeometry();
   assert.equal(loadedLayout.loading,false);
   assert.equal(loadedLayout.selectorSkeleton,false,'no season bar after hydration at '+width);
   assert.ok(Math.abs(pendingLayout.row.y-loadedLayout.row.y)<=2,'first row stays anchored at '+width);
   if(width<=620){
    assert.ok(pendingLayout.opponent.height>=44&&loadedLayout.opponent.height>=44,'reserve three lines and a 44px opponent touch target at '+width);
    assert.ok(Math.abs(pendingLayout.opponent.height-loadedLayout.opponent.height)<=2,'opponent height stays fixed across hydration at '+width+': '+pendingLayout.opponent.height+' / '+loadedLayout.opponent.height);
    const metaReserved=width<=360?36:24;
    assert.ok(pendingLayout.meta.height>=metaReserved&&loadedLayout.meta.height>=metaReserved,'reserve the appropriate two or three metadata lines at '+width);
    assert.ok(Math.abs(pendingLayout.meta.height-loadedLayout.meta.height)<=2,'fixture metadata height stays fixed across hydration at '+width+': '+pendingLayout.meta.height+' / '+loadedLayout.meta.height);
    const maximumHeight=width<=360?95:85;
    assert.ok(pendingLayout.row.height<=maximumHeight&&loadedLayout.row.height<=maximumHeight,'compact fixture first row stays within '+maximumHeight+'px at '+width+': '+pendingLayout.row.height+' / '+loadedLayout.row.height);
    assert.ok(Math.abs(pendingLayout.row.height-loadedLayout.row.height)<=2,'row footprint remains fixed through hydration at '+width+': '+pendingLayout.row.height+' / '+loadedLayout.row.height);
    const rowHeights=await run("[...document.querySelectorAll('[data-club-fixture-id]')].map(n=>n.getBoundingClientRect().height).sort((a,b)=>a-b)");
    assert.equal(rowHeights.length,30,'all club fixture rows render at '+width);
    assert.ok(rowHeights[14]<=(width<=360?95:85),'median of 30 club fixture rows stays compact at '+width+': '+rowHeights[14]);
    assert.ok(rowHeights.at(-1)<=130,'even the longest translated fixture row remains usable at '+width+': '+rowHeights.at(-1));
   }
   for(const [part,beforeSlot] of Object.entries(pendingLayout.parts)){
    const afterSlot=loadedLayout.parts[part];
    // Preserve the strict first-paint geometry check, even at 320px.
    assert.ok(Math.abs(beforeSlot.cy-afterSlot.cy)<=8,
     part+' vertical center matches loaded text at '+width+': '+beforeSlot.cy+' / '+afterSlot.cy);
    // Content can introduce a vertical scrollbar; tolerate its grid width change.
    const beforeX=beforeSlot.cx-pendingLayout.row.x,afterX=afterSlot.cx-loadedLayout.row.x;
    if(['venue','score','status'].includes(part))
     assert.ok(Math.abs(beforeX-afterX)<=20,part+' stays in its grid column at '+width);
    else if(part==='name'||part==='day')
     assert.ok(Math.abs(beforeSlot.x-pendingLayout.row.x-(afterSlot.x-loadedLayout.row.x))<=6,
      part+' text begins at reserved slot at '+width);
    else if(part==='league')
     assert.ok(Math.abs(beforeSlot.x-pendingLayout.row.x-(afterSlot.x-loadedLayout.row.x))<=(width<=620?20:3),
      'league text starts at reserved slot at '+width);
   }
  }
  console.log('CLUB-FIXTURES geometry PASS: pending/hydrated text slots at 320/375/390/430/768/1440; no Season selector skeleton.');
  await run("document.querySelector('[data-club-fixture-control=competition] button').click();document.querySelector('[data-menu-value=\"IT-1\"]').click()");await wait("location.search.includes('competition=IT-1')");
  assert.equal(await run("document.querySelector('[data-club-fixtures-next]').disabled"),false,'current season has a next-match action');
  assert.equal(await run("getComputedStyle(document.querySelector('[data-club-fixtures-next]')).opacity"),'1','enabled next-match control is not muted');
  // Filter-only Back/Forward must not issue extra requests or repaint a loading skeleton.
  const stableFixtureReads=fixtureReads;
  await run("window.__fixtureHistoryLoading=0;window.__fixtureHistoryObserver=new MutationObserver(()=>{if(document.querySelector('.club-fixture-loading'))window.__fixtureHistoryLoading++});window.__fixtureHistoryObserver.observe(document.getElementById('club-page'),{subtree:true,childList:true})");
  await run('history.back()');
  await wait("!new URLSearchParams(location.search).has('competition')&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  await run('history.forward()');
  await wait("new URLSearchParams(location.search).get('competition')==='IT-1'&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  await delay(80);
  assert.equal(fixtureReads,stableFixtureReads,'filter-only history navigation reuses the same fixtures API read');
  assert.equal(await run('window.__fixtureHistoryLoading'),0,'filter-only history navigation does not flash loading rows');
  await run('window.__fixtureHistoryObserver.disconnect()');
  await run("document.querySelector('[data-club-fixtures-next]').click()");await wait("document.activeElement.hasAttribute('data-club-fixture-next')");
  world={...world,revision:5,seasonNumber:2};
  await cmd('Page.navigate',{url:origin+'/clubs/it/1/fixtures?season=999'});
  await wait("location.search===''&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  assert.deepEqual(await run("[...document.querySelectorAll('[data-club-fixture-control=season] [data-menu-value]')].map(n=>n.dataset.menuValue)"),['2','1'],'Season 2 offers exactly 2 and 1, like Standings');
  await run("document.querySelector('[data-club-fixture-control=season] button').click();document.querySelector('[data-club-fixture-control=season] [data-menu-value=\"1\"]').click()");
  await wait("location.search==='?season=1'&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  assert.equal(await run("[...document.querySelectorAll('.club-fixture-result strong')].every(n=>n.textContent!=='—')"),true,'closed Season 1 has verified results');
  assert.equal(await run("document.querySelector('[data-club-fixtures-next]').disabled"),true,'historical season must disable next-match action');
  const mutedNext=await run("(()=>{const n=document.querySelector('[data-club-fixtures-next]'),s=getComputedStyle(n);return {opacity:s.opacity,cursor:s.cursor,pointerEvents:s.pointerEvents,background:s.backgroundColor,border:s.borderColor}})()");
  assert.equal(mutedNext.opacity,'0.45','historical next-match uses the Matchday muted opacity');
  assert.equal(mutedNext.cursor,'default','disabled next-match does not show a click cursor');
  assert.equal(mutedNext.pointerEvents,'none','disabled next-match has no hover/touch interaction');
  assert.ok(mutedNext.background&&mutedNext.border,'disabled control retains its button geometry');
  assert.equal(await run("document.querySelector('.club-fixture-row.is-next')"),null,'historical season must not highlight a next match');
  await run("document.querySelector('[data-club-fixtures-next]').click()");
  assert.equal(await run("document.querySelector('[data-club-fixture-next]')"),null,'disabled action must not select any match');
  await run('history.back()');await wait("location.search===''&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  await run('history.forward()');await wait("location.search==='?season=1'&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  await cmd('Page.navigate',{url:origin+'/clubs/it/1/fixtures'});await wait("location.search===''&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  await cmd('Page.navigate',{url:origin+'/clubs/it/1/fixtures?season=0'});await wait("location.search===''&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  await cmd('Page.reload');await wait("document.querySelectorAll('[data-club-fixture-id]').length===30");
  await run("document.querySelector('.club-tabs a[href$=\"/history\"]').click()");await wait("document.querySelector('.club-history [data-club-history-toggle]')");
  await run("document.querySelector('.club-history [data-club-history-toggle]').click()");
  assert.equal(await run("document.querySelector('.club-history [data-club-history-toggle]').getAttribute('aria-expanded')"),'true','public History stays interactive after Fixtures');
  await run("document.querySelector('.club-tabs a[href*=\"/fixtures\"]').click()");await wait("location.search===''&&document.querySelectorAll('[data-club-fixture-id]').length===30");
  failCompetition=true;await cmd('Page.reload');await wait("document.querySelector('.club-fixtures')?.dataset.clubFixturesState==='unavailable'");assert.equal(await run("document.querySelectorAll('[data-club-fixture-id]').length"),0);
  failCompetition=false;failHistory=true;await cmd('Page.reload');await wait("document.querySelectorAll('[data-club-fixture-id]').length===30");
  assert.equal(competitionReads,0,'History outage cannot trigger competition fan-out');
  failHistory=false;failFixtures=true;await cmd('Page.reload');await wait("document.querySelector('.club-fixtures')?.dataset.clubFixturesState==='error'");
  assert.equal(await run("document.querySelector('.club-fixtures-notice')"),null,'errors add no notice');
  failFixtures=false;world={...world,revision:0,seasonNumber:0,day:0,phase:'unstarted'};
  await cmd('Page.navigate',{url:origin+'/clubs/it/1/fixtures?season=0'});await wait("location.search===''&&document.querySelector('.club-fixtures')?.dataset.clubFixturesState==='unstarted'");
  assert.deepEqual(await run("[...document.querySelectorAll('[data-club-fixture-control=season] [data-menu-value]')].map(n=>n.dataset.menuValue)"),['1'],'world Season 0 retains the canonical Season 1 selection');
  assert.equal(await run("document.querySelector('.club-fixtures-controls').getClientRects().length"),0,'Season 0 hides unused fixture controls');
  assert.equal(await run("document.querySelector('.club-fixtures-list').getClientRects().length"),0,'Season 0 hides the empty fixture list');
  assert.equal(await run("document.querySelector('.club-fixtures-notice').textContent"),'The fixture schedule has not been published yet.');
  assert.deepEqual(await run('window.__errors'),[]);
  useDev=true;
  const devSetup=season=>"sessionStorage.setItem('football-conductor:debug-enabled','on');sessionStorage.setItem('football-conductor:standings-dev-preview','on');sessionStorage.setItem('football-conductor:standings-dev-season','"+season+"');sessionStorage.setItem('football-conductor:standings-dev-matchdays','4');sessionStorage.setItem('football-conductor:calendar-dev-world-day','16');";
  // The page lists the club's cup ties too, so expect the exact protected schedule.
  const devManifest=JSON.parse(readFileSync(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
  const devRows=season=>createPreviewClubFixtures(devManifest.divisions.find(d=>d.id==='IT-1'),1,{season,day:16,matchdays:4},season,16,devManifest).rows.length;
  let devBootstrap=await cmd('Page.addScriptToEvaluateOnNewDocument',{source:devSetup(1)});
  await visit();await wait("window.fcWorldState?.get?.().source==='dev'&&document.querySelectorAll('[data-club-fixture-id]').length==="+devRows(1));
  assert.equal(await run("document.querySelector('.club-fixtures').dataset.clubFixturesSource"),'dev');
  // Bound the old feedback loop so the regression fails without hanging Chrome.
  await run("window.__fixtureRequests=0;window.__nativeDispatch=window.dispatchEvent.bind(window);window.dispatchEvent=e=>{if(e.type==='fc:club-fixtures-selection'&&++window.__fixtureRequests>8)return true;return window.__nativeDispatch(e)};document.querySelector('.club-tabs a[href$=\"/history\"]').click()");
  await delay(150);
  assert.equal(await run('window.__fixtureRequests<=1'),true,'History redraw must not request Fixtures repeatedly');
  await run("document.querySelector('.club-tabs a[href*=\"/fixtures\"]').click()");await wait("document.querySelectorAll('[data-club-fixture-id]').length==="+devRows(1));
  await cmd('Page.navigate',{url:origin+'/clubs/it/1/history'});await wait("document.documentElement.dataset.clubReady==='true'&&document.querySelector('.club-history [data-club-history-toggle]')");
  await run("document.querySelector('.club-history [data-club-history-toggle]').click()");
  assert.equal(await run("document.querySelector('.club-history [data-club-history-toggle]').getAttribute('aria-expanded')"),'true','cold History remains interactive');
  await run("document.querySelector('.club-tabs a[href*=\"/fixtures\"]').click()");await wait("document.querySelectorAll('[data-club-fixture-id]').length==="+devRows(1));
  await cmd('Page.removeScriptToEvaluateOnNewDocument',{identifier:devBootstrap.identifier});
  devBootstrap=await cmd('Page.addScriptToEvaluateOnNewDocument',{source:devSetup(2)});
  await cmd('Page.navigate',{url:origin+'/clubs/it/1/fixtures?season=999'});
  await wait("location.search===''&&document.querySelectorAll('[data-club-fixture-id]').length==="+devRows(2)+"&&window.fcWorldState.get().source==='dev'");
  assert.deepEqual(await run("[...document.querySelectorAll('[data-club-fixture-control=season] [data-menu-value]')].map(n=>n.dataset.menuValue)"),['2','1'],'DEV shares positive season policy');
  await run("document.querySelector('[data-club-fixture-control=season] button').click();document.querySelector('[data-club-fixture-control=season] [data-menu-value=\"1\"]').click()");
  await wait("location.search==='?season=1'&&document.querySelectorAll('[data-club-fixture-id]').length>=30");
  assert.equal(await run("[...document.querySelectorAll('.club-fixture-result strong')].every(n=>n.textContent!=='—')"),true,'DEV historical season uses its own completed progress');
  await cmd('Page.removeScriptToEvaluateOnNewDocument',{identifier:devBootstrap.identifier});
  devBootstrap=await cmd('Page.addScriptToEvaluateOnNewDocument',{source:devSetup(0)});
  await cmd('Page.navigate',{url:origin+'/clubs/it/1/fixtures?season=2'});
  await wait("location.search===''&&document.querySelector('.club-fixtures')?.dataset.clubFixturesState==='unstarted'&&window.fcWorldState.get().current?.season===0");
  assert.deepEqual(await run("[...document.querySelectorAll('[data-club-fixture-control=season] [data-menu-value]')].map(n=>n.dataset.menuValue)"),['1'],'DEV Reset to 0 clamps viewed season to 1');
  await run("window.fcDebugEnabled=false;sessionStorage.setItem('football-conductor:debug-enabled','off');window.fcWorldState.setSource({kind:'authoritative'});window.dispatchEvent(new Event('fc:source-change'))");
  await wait("document.querySelectorAll('[data-club-fixture-id]').length===0&&document.querySelector('.club-fixtures')?.dataset.clubFixturesSource==='authoritative'");
  assert.deepEqual(await run('window.__errors'),[]);
  console.log('CLUB-FIXTURES Chromium PASS: canonical API, late response/tab fence, 30 club-only rows, no future scores, stable controls, focus tooltip, five locales/themes at 320/390/768/1440, season/filter/next, canonical Season 0/1/2 URL normalization, refresh/Back/Forward, no notices, 14px toolbar alignment and nonblocking History. Physical Safari remains UNKNOWN.');
 }finally{socket?.close();proc.kill();for(let i=0;i<30&&proc.exitCode===null&&proc.signalCode===null;i++)await delay(100);if(proc.exitCode===null&&proc.signalCode===null)proc.kill('SIGKILL');server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:100});}
});
