import { publicRequestFile } from "../tools/publication-guard.mjs";
import {createChromeProfile,waitChromeReadiness} from './fixtures/chrome-profile.mjs';
// UI-THEME #96: true headless Chrome render QA, isolated loopback server; no npm.
import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {spawn,spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join,resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {once} from "node:events";
import {createPreviewStandings,previewSeasonDivision,readDebugCompetitionStatistics} from "../tools/dev-standings-preview-data.mjs";
import {createPreviewServer} from "../tools/dev-standings-preview.mjs";
import {embedCanonicalDebugDataset} from "../tools/dev-match-dataset-build.mjs";
import {setTimeout as delay} from "node:timers/promises";
const root=resolve(fileURLToPath(new URL("../",import.meta.url)));
const mime={".html":"text/html",".css":"text/css",".js":"application/javascript",".mjs":"application/javascript",".json":"application/json",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".ico":"image/x-icon"};
const createPublicServer=()=>createServer(async(req,res)=>{
  try{
    const route=new URL(req.url,"http://localhost").pathname;
    let file=resolve(root,publicRequestFile(decodeURIComponent(route)));
    if(file!==root&&!file.startsWith(root+sep))throw Error("outside root");
    if(!extname(file))file=join(file,"index.html");
    const bytes=await readFile(file);
    res.writeHead(200,{"Content-Type":mime[extname(file)]||"application/octet-stream","Cache-Control":"no-store"});
    res.end(bytes);
  }catch(error){res.writeHead(404,{"Content-Type":"text/plain; charset=utf-8"});res.end("Not found: "+String(error?.code||error?.message||error));}
});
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
const ratio=(a,b)=>{
  const parse=x=>{
    const m=x.match(/rgba?\((\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/);
    if(m)return m.slice(1,4).map(Number);
    const h=x.match(/^#([0-9a-f]{6})$/i)?.[1];
    if(h)return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16));
    throw Error("Unexpected color "+x);
  };
  const light=x=>parse(x).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  const x=light(a),y=light(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
};
test("static QA server returns404 for absent Admin API without writing headers twice",async()=>{
 const server=createPublicServer();
 server.listen(0,"127.0.0.1");await once(server,"listening");
 try{
  const response=await fetch("http://127.0.0.1:"+server.address().port+"/api/admin/session");
  assert.equal(response.status,404);assert.match(await response.text(),/^Not found/);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r))}
});
// Independent browser matrices share ONE outer deadline. Separate profiles,
// loopback servers and mutable delay/barrier state prevent cross-lane leakage.
const THEME_LANES=['crests','history-layout-narrow','fixtures','history-archive','render-desktop','history-layout-wide','render-iPhone','render-mobile','logos'];
const THEME_PNGS=Object.freeze({'crests':17,'history-layout-narrow':8,'render-desktop':18,'history-archive':0,'history-layout-wide':6,'render-iPhone':26,'fixtures':28,'render-mobile':16,'logos':38});
async function runThemeLane(lane,browser,profile,signal){
  const server=createPublicServer();
  let heldCrest=null;
const devRouter=createPreviewServer({fixtureDatasetForTests:true});
let devManifestDelay=0,devFixturesDelay=0,devLegacyGuard=false;
const devServer=createServer((req,res)=>{
 req.headers.host="127.0.0.1:2000";
 if(devLegacyGuard){
  const end=res.end.bind(res);
  res.end=(body,...args)=>{
   if(body&&body.toString().slice(0,200).toLowerCase().includes('<!doctype html'))body=Buffer.from(body.toString().replace(/<style>html\[data-fa-(?:dev-standings|debug)-pending[\s\S]*?<\/style>/g,''));
   return end(body,...args);
  };
 }
 // The slow-image fixture is a response barrier, not a race against a timer.
 const gate=heldCrest;
 if(gate&&req.url.split("?")[0]==="/assets/clubs/DE/1/crest.svg"){
  gate.requests++;
  gate.promise.then(()=>{if(!res.destroyed)devRouter.emit("request",req,res)});
  return;
 }
 const pause=req.url.includes("manifest.json")?devManifestDelay:req.url.startsWith("/assets/competition-fixtures.js")?devFixturesDelay:0;
 if(pause)setTimeout(()=>devRouter.emit("request",req,res),pause);
 else devRouter.emit("request",req,res);
});

  server.listen(0,"127.0.0.1");await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port;
  devServer.listen(0,"127.0.0.1");await once(devServer,"listening");
  const devOrigin="http://127.0.0.1:"+devServer.address().port;
  const dir=await mkdtemp(join(tmpdir(),"fc-theme-browser-"));
  const proc=spawn(browser,["--headless=new","--no-sandbox","--disable-gpu","--disable-dev-shm-usage",
    "--no-proxy-server","--disable-background-networking","--disable-extensions","--disable-sync",
    "--no-first-run","--no-default-browser-check","--remote-debugging-port=0",
    "--user-data-dir="+dir,"about:blank"],{stdio:["ignore","ignore","pipe"]});
  let stderr="";proc.stderr.on("data",x=>stderr+=x.toString());
  let socket;let screenshots=0;
  const pending=new Map();
  const abort=()=>{
   for(const p of pending.values()){clearTimeout(p.timer);p.fail(signal.reason??Error("Theme lane aborted"));}
   pending.clear();try{socket?.close();}catch{}proc.kill("SIGTERM");
   heldCrest?.release();server.closeAllConnections();devServer.closeAllConnections();
  };
  signal.addEventListener("abort",abort,{once:true});
  try{
    signal.throwIfAborted();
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
    let seq=0;
    socket.addEventListener("message",e=>{
      const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;
      clearTimeout(p.timer);pending.delete(m.id);m.error?p.fail(Error(m.error.message)):p.ok(m.result);
    });
    const cmd=(method,params={},timeoutMs=15000)=>profile.measureCDP(method,params,()=>new Promise((ok,fail)=>{
      signal.throwIfAborted();
      const id=++seq,timer=setTimeout(()=>{pending.delete(id);fail(Error("CDP timeout "+method));},timeoutMs);
      pending.set(id,{ok,fail,timer});socket.send(JSON.stringify({id,method,params}));
    }));
    await cmd("Page.addScriptToEvaluateOnNewDocument",{source:`window.__fcRuntimeErrors=[];window.addEventListener('error',e=>window.__fcRuntimeErrors.push(String(e.message||e.error||'window error')));window.addEventListener('unhandledrejection',e=>window.__fcRuntimeErrors.push(String(e.reason?.stack||e.reason||'unhandled rejection')));`});
    // Protected QA opts in explicitly; user sessions still default OFF.
    await cmd('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.origin==="+JSON.stringify(devOrigin)+"&&sessionStorage.getItem('football-conductor:debug-enabled')===null)sessionStorage.setItem('football-conductor:debug-enabled','on')"});
    const run=async (expression,{awaitPromise=true,timeoutMs=15000}={})=>{
      const out=await cmd("Runtime.evaluate",{expression,returnByValue:true,awaitPromise},timeoutMs);
      if(out.exceptionDetails)throw Error(out.exceptionDetails.exception?.description||out.exceptionDetails.text);
      return out.result.value;
    };
    let scriptExecutionDisabled=false;
    const waitUnprofiled=async expr=>{
      // Preserve the same nominal 10-second readiness budget in both script modes.
      signal.throwIfAborted();
      if(await waitChromeReadiness(expr,{evaluate:run,scriptsDisabled:scriptExecutionDisabled,batchMs:400,sleep:ms=>delay(ms,undefined,{signal})})){signal.throwIfAborted();return;}
      signal.throwIfAborted();
      let diagnostic="unavailable";
      try{diagnostic=JSON.stringify(await run(`(()=>({url:location.href,body:document.body?.textContent?.slice(0,180),readyState:document.readyState,route:window.fcCompetitionRoute?.get?.()||null,preview:sessionStorage.getItem('football-conductor:standings-dev-preview'),pending:document.documentElement.dataset.fcDevStandingsPending||null,fixturesApi:typeof window.fcFixtures,prepare:typeof window.fcFixtures?.prepare,fixtureControls:(()=>{const current=document.getElementById('app-fixtures-current'),round=document.getElementById('app-fixtures-round');if(!current||!round)return null;const r=current.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {currentHidden:current.hidden,currentDisabled:current.disabled,roundDisabled:round.disabled,loading:document.documentElement.dataset.fcStandingsLoading||null,hitId:hit?.id||null,hitClass:typeof hit?.className==='string'?hit.className:null,currentHit:hit===current||current.contains(hit)}})(),fixtureRows:[...document.querySelectorAll('[data-fixture-match]')].map(n=>({id:n.dataset.fixtureMatch,score:n.querySelector('.app-fixture-score')?.textContent||null})),empty:(()=>{const e=document.getElementById('app-fixtures-empty');return e?{hidden:e.hidden,display:getComputedStyle(e).display,visibility:getComputedStyle(e).visibility,text:e.textContent}:null})(),errors:window.__fcRuntimeErrors||[]}))()`));}catch(error){diagnostic=String(error)}
      throw Error("Timed out: "+expr+"; browser state: "+diagnostic);
    };
    const wait=expr=>profile.measure('readiness-wait',()=>waitUnprofiled(expr));
    const waitForHistoryArchive=async route=>{
      const target=new URL(route,devOrigin);
      await wait("location.origin==="+JSON.stringify(target.origin)+
        "&&location.pathname==="+JSON.stringify(target.pathname)+
        "&&document.querySelector('#competition-panel-history')?.getAttribute('aria-busy')==='false'"+
        "&&!document.querySelector('#competition-panel-history > [data-competition-skeleton-root]')"+
        "&&[...document.querySelectorAll('.app-history-dev-archive>li')].length===4"+
        "&&[...document.querySelectorAll('.app-history-dev-archive>li')].every(row=>row.querySelector('a.app-history-dev-season-link[href]'))");
    };
    const visit=async(route,condition="true")=>{
      const url=origin+route;await cmd("Page.navigate",{url});
      await wait("location.pathname.replace(/\\/$/,\"\")==="+JSON.stringify(new URL(url).pathname.replace(/\/$/, ""))+"&&document.readyState==='complete'&&("+condition+")");
    };
    // Unconfirmed public pages must not mint entrants. Preserve the existing
    // detailed CSS/theme QA by injecting *explicitly fictional* unknown-stat
    // DEV rows, never interpreting the static manifest as public approval.
    const visitUnknownStandings=async(route,theme,beforeNavigation=null)=>{
      await cmd("Page.navigate",{url:devOrigin+"/settings/"});
      await wait("document.readyState==='complete'&&!!document.getElementById('theme-"+theme+"')");
      await run("document.getElementById('theme-"+theme+"').click()");
      await run("sessionStorage.setItem('football-conductor:debug-enabled','on');"+
        "sessionStorage.setItem('football-conductor:standings-dev-season','1');"+
        "sessionStorage.setItem('football-conductor:standings-dev-matchdays','0')");
      beforeNavigation?.();
      await cmd("Page.navigate",{url:devOrigin+route});
      // Deferred scripts and sporting context must be ready, but the explicit
      // image barrier may keep the document load event pending.
      await wait((beforeNavigation?"document.readyState!=='loading'":"document.readyState==='complete'")+"&&window.fcDebugEnabled===true&&"+
        "!!window.fcCompetitionContext&&!!window.fcCompetitionDivision&&"+
        "!!window.fcStandingsMobile&&document.documentElement.dataset.fcDevStandingsPending===undefined");
      const accepted=await run("(()=>{const c=window.fcCompetitionContext;return window.fcCompetitionContextApi.replaceSeasonData({"+
        "season:c.selectedSeason,rulesVersion:c.definition.rules.version,participants:window.fcCompetitionDivision.clubs,"+
        "fixtures:null,results:[],statistics:null,status:'partial'},c.revision)})()");
      assert.equal(accepted,true,'isolated DEV unknown-stat standings accepted for style QA');
      await wait("document.querySelectorAll('#app-standings-body tr[data-world-club]').length===16");
    };
    const snap=async(label,w,h)=>{
      const out=await cmd("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});
      const png=Buffer.from(out.data,"base64");
      assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a",label);
      assert.equal(png.readUInt32BE(16),w,label+" width");
      assert.equal(png.readUInt32BE(20),h,label+" height");
      assert.ok(png.length>1200,label+" nonempty screenshot");
      // CI renders selected public-only screenshots for human review through job logs.
      if(label.startsWith("CLUB-CRESTS ")||["desktop dark settings","desktop light settings","iPhone dark settings","iPhone light standings","mobile light settings",
          "mobile dark search","mobile light tooltip fixture"].includes(label)||label.startsWith("UX-01A ")||label.startsWith("FIXTURES-MOBILE ")||label.startsWith("STANDINGS-MOBILE ")||label.startsWith("TABS-MOBILE ")||label.startsWith("FIXTURES-DESKTOP ")){
        const preview=await cmd("Page.captureScreenshot",{format:"jpeg",quality:35,captureBeyondViewport:false});
        const chunks=preview.data.match(/.{1,4096}/g)||[];
        chunks.forEach((part,i)=>console.log("FC_VISUAL_FRAME|"+label+"|"+i+"|"+chunks.length+"|"+part));
      }
      screenshots++;
    };
    await cmd("Page.enable");await cmd("Runtime.enable");
    const checks=[];
    if(lane.startsWith('render-')){
     if(lane==='render-desktop'){
    // First paint has four decorative archive rows too. Wait for the real
    // season anchors after DEV History hydration before asserting their links.
    // QA-08: desktop international empty standings have an equivalent mobile
    // message. A blank compact list previously made Standings disappear on iOS.
    for(const [width,height,mobile] of [[390,844,true],[320,700,true],[621,800,false]]){
      await cmd('Emulation.setDeviceMetricsOverride',{
        width,height,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:height});
      await cmd('Page.navigate',{url:devOrigin+'/competitions/int-1/standings?season=1'});
      await wait("!!window.fcStandingsMobile&&document.querySelector('#app-standings-compact-list')!==null");
      const state=await run("(()=>{const c=document.getElementById('app-standings-compact'),f=document.getElementById('app-standings-full');return {compact:!c.hidden&&getComputedStyle(c).display!=='none',full:!f.hidden&&getComputedStyle(f).display!=='none',empty:!!document.querySelector('#app-standings-compact-list .app-world-mobile-empty [data-app-i18n=competitionStandingsEmpty]'),scroll:document.documentElement.scrollWidth,width:innerWidth}})()");
      assert.equal(state.compact,mobile,'QA-08 '+width+' correct compact visibility');
      assert.equal(state.full,!mobile,'QA-08 '+width+' correct desktop table visibility');
      if(mobile){
        // Empty is valid only for genuinely unavailable source data. Exercise
        // the shared mobile presenter with an isolated 24-club test snapshot:
        // the previous QA asserted the empty message but never checked rows.
        const populated=await run(`(()=>{
          const countries=['IT','ENG','ES','DE','FR','PT','NL','BR'];
          const rows=countries.flatMap(countryId=>[1,2,3].map(clubId=>({
            club:{countryId,clubId,primaryName:'QA '+countryId+' '+clubId,abbr:'QA'},
            played:0,won:0,drawn:0,lost:0,gf:0,ga:0,gd:0,pts:0,recent:[]
          })));
          window.fcStandingsMobile.prepare(rows)(true);
          const list=[...document.querySelectorAll('#app-standings-compact-list>li[data-world-club]')];
          // Measure real computed pseudo-element size after revealing the
          // dormant skeleton, otherwise Chromium reports auto for display:none.
          document.querySelector('#competition-panel-standings .app-standings-skeleton').style.display='block';
          const first=document.querySelector('.app-standings-skeleton .app-skeleton-mobile .app-world-mobile-name.app-skeleton-bar');
          const desktop=document.querySelector('.app-standings-skeleton tr[data-skeleton-row]>:nth-child(2)>.app-skeleton-bar');
          return {count:list.length,unique:new Set(list.map(x=>x.dataset.worldClub)).size,
            empty:!!document.querySelector('#app-standings-compact-list .app-world-mobile-empty'),
            first:list[0]?.dataset.worldClub,last:list[23]?.dataset.worldClub,
            skeletonRows:document.querySelectorAll('.app-standings-skeleton [data-skeleton-mobile]').length,
            mobileSlot:first?getComputedStyle(first).height:null,
            mobileCrest:first?getComputedStyle(first,'::before').width:null,
            desktopSlot:desktop?getComputedStyle(desktop).height:null,
            scroll:document.documentElement.scrollWidth};
        })()`);
        assert.equal(populated.count,24,'QA-08 '+width+' published mobile cards');
        assert.equal(populated.unique,24,'QA-08 '+width+' distinct identities');
        assert.equal(populated.empty,false,'QA-08 '+width+' published data replaces empty status');
        assert.equal(populated.first,'IT-1');assert.equal(populated.last,'BR-3');
        assert.equal(populated.skeletonRows,24,'QA-08 '+width+' skeleton reserves 24 rows');
        assert.equal(populated.mobileSlot,'40px','QA-08 '+width+' international uses domestic mobile skeleton slot');
        assert.equal(populated.mobileCrest,'40px','QA-08 '+width+' international reserves domestic crest slot');
        assert.equal(populated.desktopSlot,'48px','QA-08 '+width+' shared desktop skeleton geometry');
        assert.ok(populated.scroll<=width+1,'QA-08 '+width+' 24 mobile cards must not overflow');
      }
      assert.ok(state.scroll<=width+1,'QA-08 '+width+' no page-level overflow');
    }
    // QA-08: the *visible* Form loading bar must have the same position as
    // the published W/D/L glyph, not merely the same grid-area. Compare the
    // real form and both skeleton variants on narrow mobile widths.
    for(const width of [320,390,620]){
      await cmd('Emulation.setDeviceMetricsOverride',{
        width,height:844,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:844});
      for(const id of ['it-1','int-1']){
        await cmd('Page.navigate',{url:devOrigin+'/competitions/'+id+'/standings?season=1'});
        await wait("!!window.fcStandingsMobile&&document.querySelector('.app-standings-skeleton [data-skeleton-mobile]')!==null");
        const position=await run(`(()=>{
          const cup=${JSON.stringify(id)}==='int-1';
          const clubs=cup?['IT','ENG','ES','DE','FR','PT','NL','BR']
            .flatMap(countryId=>[1,2,3].map(clubId=>({countryId,clubId,
              primaryName:'QA '+countryId+' '+clubId,abbr:'QA'}))):
            window.fcCompetitionDivision.clubs;
          const key=club=>cup?club.countryId+'-'+club.clubId:club.clubId;
          const homeId=key(clubs[0]),awayId=key(clubs[1]);
          const rows=clubs.map(club=>({
            club,played:1,won:1,drawn:0,lost:0,gf:1,ga:0,gd:1,pts:3,
            recent:[{result:'W',round:1,homeId,awayId}]
          }));
          window.fcStandingsMobile.prepare(rows)(true);
          const skeleton=document.querySelector('#competition-panel-standings .app-standings-skeleton');
          skeleton.style.display='block'; // measure dormant first-paint layout without changing production
          const placeholder=skeleton.querySelector('.app-skeleton-mobile [data-skeleton-mobile] .app-world-mobile-form');
          const loaded=document.querySelector('#app-standings-compact-list [data-world-club] .app-world-mobile-form');
          const glyph=loaded?.querySelector('.app-world-form-dot');
          if(!placeholder||!loaded||!glyph)return {error:'missing form or skeleton'};
          const sr=placeholder.getBoundingClientRect(),lr=loaded.getBoundingClientRect(),
            gr=glyph.getBoundingClientRect(),box=n=>{
              const r=n.closest('.app-world-mobile-summary').getBoundingClientRect();
              return {x:n.getBoundingClientRect().left-r.left,
                y:n.getBoundingClientRect().top-r.top};
            };
          const a=box(placeholder),b=box(loaded),glyphOffset=box(glyph);
          const style=getComputedStyle(placeholder);
          const pseudo=getComputedStyle(placeholder,'::before');
          return {count:rows.length,display:style.display,alignment:style.alignItems,
            skeletonX:a.x,formX:b.x,glyphX:glyphOffset.x,
            skeletonCenterY:a.y+sr.height/2,
            formCenterY:b.y+lr.height/2,
            glyphCenterY:glyphOffset.y+gr.height/2,
            skeletonHeight:sr.height,glyphHeight:gr.height,
            barHeight:pseudo.height,barWidth:pseudo.width};
        })()`);
        assert.equal(position.error,undefined,`QA-08 ${id} ${width} ${position.error||''}`);
        assert.equal(position.count,id==='int-1'?24:16);
        assert.equal(position.display,'flex',`QA-08 ${id} ${width} skeleton Form must inherit real flex layout`);
        assert.equal(position.alignment,'center');
        assert.equal(position.skeletonHeight,16);
        assert.equal(position.glyphHeight,16);
        assert.equal(position.barHeight,'10px');
        assert.ok(Math.abs(position.skeletonX-position.glyphX)<=1,
          `QA-08 ${id} ${width} Form skeleton X is offset: ${JSON.stringify(position)}`);
        assert.ok(Math.abs(position.skeletonCenterY-position.glyphCenterY)<=1,
          `QA-08 ${id} ${width} Form skeleton Y is offset: ${JSON.stringify(position)}`);
      }
    }
    // QA-08: Domestic and International share identical desktop/tablet
    // skeleton geometry, irrespective of their 16/24 participating clubs.
    // Previous checks covered only mobile, missing the international desktop
    // span's default display:block instead of the domestic flex identity slot.
    for(const width of [621,768,1440]){
      await cmd('Emulation.setDeviceMetricsOverride',{
        width,height:900,deviceScaleFactor:1,mobile:false,screenWidth:width,screenHeight:900});
      const layouts=[];
      for(const [id,expectedRows] of [['it-1',16],['int-1',24]]){
        await cmd('Page.navigate',{url:devOrigin+'/competitions/'+id+'/standings?season=1'});
        await wait("document.readyState==='complete'&&!!document.querySelector('.app-standings-skeleton tr[data-skeleton-row]')");
        const layout=await run(`(()=>{
          const root=document.querySelector('#competition-panel-standings .app-standings-skeleton');
          root.style.display='block'; // computed pseudo-element geometry needs a rendered ancestor
          const bar=root.querySelector('tr[data-skeleton-row]>:nth-child(2)>.app-skeleton-bar');
          const style=getComputedStyle(bar),crest=getComputedStyle(bar,'::before'),name=getComputedStyle(bar,'::after');
          return {
            count:root.querySelectorAll('tr[data-skeleton-row]').length,
            mobileCount:root.querySelectorAll('[data-skeleton-mobile]').length,
            desktopRowsVisible:getComputedStyle(root.querySelector('.app-world-standing-scroll')).display!=='none',
            mobileRowsVisible:getComputedStyle(root.querySelector('.app-skeleton-mobile')).display!=='none',
            identity:{display:style.display,alignItems:style.alignItems,width:style.width,height:style.height,
              marginTop:style.marginTop,marginLeft:style.marginLeft,background:style.backgroundColor,gap:style.columnGap,
              crestWidth:crest.width,crestHeight:crest.height,crestDisplay:crest.display,
              nameHeight:name.height,nameDisplay:name.display},
            scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth
          };
        })()`);
        assert.equal(layout.count,expectedRows,`QA-08 ${id} desktop ${width} row capacity`);
        assert.equal(layout.mobileCount,expectedRows,`QA-08 ${id} mobile skeleton preserved`);
        assert.equal(layout.desktopRowsVisible,true,`QA-08 ${id} desktop shell at ${width}`);
        assert.equal(layout.mobileRowsVisible,false,`QA-08 ${id} mobile shell hidden at ${width}`);
        assert.equal(layout.identity.display,'flex',`QA-08 ${id} desktop identity is flex at ${width}`);
        assert.equal(layout.identity.height,'48px');
        assert.equal(layout.identity.crestWidth,'48px');
        assert.equal(layout.identity.crestHeight,'48px');
        assert.ok(layout.scrollWidth<=width+1,`QA-08 ${id} ${width} no page overflow`);
        layouts.push(layout.identity);
      }
      assert.deepEqual(layouts[1],layouts[0],`QA-08 Domestic/International identical desktop skeleton at ${width}px`);
    }
    }
    for(const [name,w,h,mobile] of [["desktop",1440,900,false],["iPhone",390,844,true],["mobile",320,700,true]].filter(([name])=>lane==='render-'+name)){
      await cmd("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile,screenWidth:w,screenHeight:h});
      for(const theme of ["dark","light"]){
        await visit("/settings/","!!document.getElementById('theme-"+theme+"')");
        const state=await run("(()=>{document.getElementById('theme-"+theme+"').click();const root=getComputedStyle(document.documentElement),b=document.getElementById('theme-"+theme+"').getBoundingClientRect();return {theme:document.documentElement.dataset.theme,stored:localStorage.getItem('football-conductor:theme'),pressed:document.getElementById('theme-"+theme+"').getAttribute('aria-pressed'),fg:root.getPropertyValue('--text').trim(),bg:root.getPropertyValue('--background').trim(),right:b.right,width:innerWidth,scroll:document.documentElement.scrollWidth}})()");
        assert.equal(state.theme,theme);assert.equal(state.stored,theme);assert.equal(state.pressed,"true");
        assert.ok(ratio(state.fg,state.bg)>=4.5,name+" "+theme+" text contrast");
        assert.ok(state.right<=w+1&&state.scroll<=w+1,name+" settings fit");
        await snap(name+" "+theme+" settings",w,h);
        for(const route of ["/","/guide/","/dashboard/","/competitions/"]){
          await visit(route,"document.documentElement.dataset.theme==='"+theme+"'");
          const page=await run("(()=>{const css=getComputedStyle(document.documentElement);return {theme:document.documentElement.dataset.theme,stored:localStorage.getItem('football-conductor:theme'),fg:css.getPropertyValue('--text').trim(),bg:css.getPropertyValue('--background').trim(),scroll:document.documentElement.scrollWidth,logo:document.querySelector('.brand-image-wide, .app-brand-symbol')?.getAttribute('src')}})()");
          assert.equal(page.theme,theme,name+" "+route);assert.equal(page.stored,theme,name+" "+route);
          assert.ok(ratio(page.fg,page.bg)>=4.5,name+" "+route+" contrast");
          assert.ok(page.scroll<=w+1,name+" "+route+" viewport fit");
          assert.ok(page.logo?.endsWith("-"+theme+".svg"),name+" "+route+" logo");
          await snap(name+" "+theme+" "+route,w,h);
        }
        await visit("/dashboard/","!!document.getElementById('app-search-trigger')");
        const search=await run("(()=>{document.getElementById('app-search-trigger').click();const d=document.getElementById('app-search-dialog');return {open:d.open,bg:getComputedStyle(d.querySelector('.app-search-panel')).backgroundColor,rect:(()=>{const b=d.getBoundingClientRect();return [b.left,b.right]})()}})()");
        assert.equal(search.open,true,name+" search opens");
        assert.equal(search.bg,theme==="light"?"rgb(255, 255, 255)":"rgb(20, 43, 46)",name+" search colors");
        assert.ok(search.rect[0]>=-1&&search.rect[1]<=w+1,name+" search fits");
        await snap(name+" "+theme+" search",w,h);
        await visitUnknownStandings("/competitions/it-1/standings",theme);
        const table=await run("(()=>{const t=document.querySelector('.app-world-standing-table');return {rows:document.querySelectorAll('#app-standings-body tr').length,sticky:getComputedStyle(t.querySelector('tbody tr>*:first-child')).position,head:getComputedStyle(t.querySelector('thead th')).backgroundColor,logo:document.querySelector('.app-brand-symbol')?.getAttribute('src')}})()");
        assert.equal(table.rows,16);assert.equal(table.sticky,"sticky");
        assert.equal(table.head,theme==="light"?"rgb(232, 241, 235)":"rgb(23, 45, 48)");
        assert.ok(table.logo?.endsWith("-"+theme+".svg"),name+" async logo");
        await snap(name+" "+theme+" standings",w,h);
        await wait("!!window.fcFixtures&&document.documentElement.dataset.fcStandingsLoading==='false'");
        await run("document.getElementById('competition-tab-fixtures').click()");
        // This QA route uses a DEV season to style the unknown-stat table,
        // so clear its independently generated DEV fixtures before checking
        // the genuinely unscheduled shell. Public Season 0 has no entrants.
        await run("window.fcFixtures.prepare(null)()");
        assert.equal(await run("['round','previous','next'].every(id=>document.getElementById('app-fixtures-'+id).getClientRects().length===0)"),true,"no matchday controls without a schedule");
        const fixtureDivision=JSON.parse(await readFile(join(root,"competitions/_shared/manifest.json"),"utf8")).divisions.find(d=>d.id==="IT-1");
        const fixtureModel=createPreviewStandings(fixtureDivision,30).fixtures.map(game=>({...game,kickoff:null,homeGoals:null,awayGoals:null}));
        await run("window.fcFixtures.prepare("+JSON.stringify(fixtureModel)+")()");
        assert.equal(await run("['round','previous','next'].every(id=>document.getElementById('app-fixtures-'+id).getClientRects().length>0)"),true,"scheduled rounds restore controls even before matches are played");
        let scoreColumns;
        for(const [homeGoals,awayGoals] of [[0,0],[1,11],[10,2]]){
          const scored=fixtureModel.map(game=>({...game,homeGoals,awayGoals}));
          await run("window.fcFixtures.prepare("+JSON.stringify(scored)+")()");
          const columns=await run("(()=>{const s=document.querySelector('.app-fixture-score');return [...s.children].map(e=>{const r=e.getBoundingClientRect();return {center:(r.left+r.right)/2,width:r.width}})})()");
          assert.equal(columns.length,3);
          if(scoreColumns)columns.forEach((c,i)=>{assert.ok(Math.abs(c.center-scoreColumns[i].center)<0.1,"goal and separator centers stay fixed across score values");assert.equal(c.width,scoreColumns[i].width)});
          scoreColumns=columns;
        }
        if(name==='desktop'){
          const stadiumNames=JSON.parse(await readFile(join(root,"competitions/_shared/manifest.json"),"utf8")).divisions.flatMap(d=>d.clubs.map(c=>c.stadiumName));
          for(const viewport of [621,1024,1440]){
            await cmd("Emulation.setDeviceMetricsOverride",{width:viewport,height:h,deviceScaleFactor:1,mobile:false,screenWidth:viewport,screenHeight:h});
            const stadiumFit=await run("(()=>{const s=document.querySelector('.app-fixture-stadium'),original=s.textContent;const fit="+JSON.stringify(stadiumNames)+".every(name=>{s.textContent=name;const r=s.getBoundingClientRect(),style=getComputedStyle(s);return s.scrollWidth<=s.clientWidth+1&&r.height<=parseFloat(style.lineHeight)+1});s.textContent=original;return fit})()");
            assert.equal(stadiumFit,true,"all canonical stadium names fit one full desktop line at "+viewport);
          }
          await snap("FIXTURES-DESKTOP "+theme+" stadium width",1440,h);
          await cmd("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile,screenWidth:w,screenHeight:h});
        }
        await run("window.fcFixtures.prepare(null)()");
        assert.equal(await run("document.getElementById('app-fixtures-round').getClientRects().length"),0,"removing schedule hides controls again");
        await run("document.getElementById('competition-tab-standings').click()");
        // The fixture QA deliberately replaced the DEV schedule. Returning
        // asynchronously to Standings may clear the synthetic style fixture;
        // re-enter the isolated DEV route and install that fixture explicitly.
        // Do not use unconfirmed public entrants as a fallback for visual QA.
        await visitUnknownStandings("/competitions/it-1/standings",theme);
        await wait("document.getElementById('competition-panel-standings')?.hidden===false&&"+
          "document.querySelectorAll('#app-standings-body tr[data-world-club]').length===16&&"+
          "getComputedStyle(document.querySelector('.app-world-standing-table')).visibility==='visible'");
        // UX-01B: desktop-only styling, sticky geometry and both themes.
        if(name==="desktop"){
          for(const width of [621,1024,1159,1160,1440]){
            await cmd("Emulation.setDeviceMetricsOverride",
              {width,height:h,deviceScaleFactor:1,mobile:false,screenWidth:width,screenHeight:h});
            await wait("innerWidth==="+width+"&&getComputedStyle(document.querySelector('.app-world-standing-table')).visibility==='visible'");
            await run("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
            await cmd("Input.dispatchMouseEvent",{type:"mouseMoved",x:2,y:2});
            const desktop=await run("(async()=>{const t=document.querySelector('.app-world-standing-table'),r=t.tBodies[0].rows[0],c=r.cells,style=e=>getComputedStyle(e),head=style(t.tHead.rows[0].cells[0]),club=style(r.querySelector('.app-world-club-name')),crest=style(r.querySelector('.app-world-club-crest-placeholder')),pts=style(c[9]);const input=document.createElement('button');input.type='button';input.textContent='Focus QA';input.setAttribute('aria-label','Focus QA');c[10].append(input);document.getElementById('competition-tab-standings').focus();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));const previouslyFocused=r.matches(':focus-within'),before=style(c[0]).backgroundColor,ptsBefore=pts.backgroundColor;input.focus();await new Promise(resolve=>setTimeout(resolve,220));const focus=style(c[0]).backgroundColor,ptsAfter=style(c[9]).backgroundColor;const focused=document.activeElement===input,rowFocused=r.matches(':focus-within');input.remove();return {rows:t.tBodies[0].rows.length,cells:c.length,minWidth:style(t).minWidth,headHeight:head.height,cellHeight:style(c[0]).height,pos:style(c[0]).width,clubLeft:style(c[1]).left,sticky:style(c[1]).position,clubMin:style(c[1]).minWidth,clubFont:club.fontSize,clubWeight:club.fontWeight,crestWidth:crest.width,crestHeight:crest.height,numeric:style(c[2]).textAlign,pointsAlign:pts.textAlign,pointsSize:pts.fontSize,pointsWeight:pts.fontWeight,pointsText:c[9].textContent,pointsBg:pts.backgroundColor,formAlign:style(c[10]).textAlign,focusChanged:before!==focus,focusColor:focus,beforeColor:before,previouslyFocused,pointsStable:ptsBefore===ptsAfter,focused,rowFocused}})()");
            const wide=width>=1160;
            assert.equal(desktop.rows,16,"UX-01B rows "+width);
            assert.equal(desktop.cells,11,"UX-01B canonical columns "+width);
            assert.equal(desktop.minWidth,wide?"852px":"766px","UX-01B minimum width "+width);
            assert.ok(parseFloat(desktop.headHeight)>=40,"UX-01B heading height "+width);
            assert.ok(parseFloat(desktop.cellHeight)>= 68,"UX-01B row height "+width);
            assert.equal(desktop.pos,wide?"44px":"38px","UX-01B position width "+width);
            assert.equal(desktop.clubLeft,wide?"44px":"38px","UX-01B sticky offset "+width);
            assert.equal(desktop.sticky,"sticky","UX-01B club sticky "+width);
            if(wide)assert.equal(desktop.clubMin,"210px","UX-01B club minimum "+width);
            assert.equal(desktop.clubFont,"13px");assert.equal(desktop.clubWeight,"700","Standings club names and points are bold");
            assert.equal(desktop.crestWidth,"48px");assert.equal(desktop.crestHeight,"48px");
            assert.equal(desktop.numeric,"center");assert.equal(desktop.pointsAlign,"center");
            assert.equal(desktop.pointsSize,"14px");assert.equal(desktop.pointsWeight,"800");
            assert.equal(desktop.formAlign,"center");
            assert.ok(["—","0"].includes(desktop.pointsText),"explicit DEV style fixture may show unplayed zeroes or reserved unknowns");
            assert.equal(desktop.pointsBg,theme==="light"?"rgb(212, 235, 221)":"rgb(38, 71, 62)");
            assert.ok(desktop.focused&&desktop.rowFocused&&!desktop.previouslyFocused&&desktop.focusChanged&&desktop.pointsStable,
              "UX-01B focus "+width+" "+JSON.stringify({focused:desktop.focused,rowFocused:desktop.rowFocused,previouslyFocused:desktop.previouslyFocused,focusChanged:desktop.focusChanged,focusColor:desktop.focusColor,beforeColor:desktop.beforeColor,pointsStable:desktop.pointsStable}));
          }
          await cmd("Emulation.setDeviceMetricsOverride",
            {width:w,height:h,deviceScaleFactor:1,mobile:false,screenWidth:w,screenHeight:h});
        }
        // UX-01A focused real-Chrome responsive acceptance (theme + native disclosure).
        // Do not confuse the public unknown-statistics state with DEV-only fictional results.
        const qaWidths = name==="iPhone" ? [320,360,390,620,621] : [w];
        for(const width of qaWidths){
          await cmd("Emulation.setDeviceMetricsOverride",
            {width,height:h,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:h});
          const compactExpected=width<=620;
          await wait("(()=>{if(innerWidth!=="+width+")return false;const c=document.getElementById('app-standings-compact'),f=document.getElementById('app-standings-full');return !!c&&!!f&&c.hidden==="+(!compactExpected)+"&&f.hidden==="+compactExpected+"})()");
          const state=await run("(()=>{const full=document.getElementById('app-standings-full'),compact=document.getElementById('app-standings-compact'),items=[...document.querySelectorAll('#app-standings-compact-list > li')],table=document.querySelector('.app-world-standing-table'),first=items[0]?.querySelector('details'),summary=first?.querySelector('summary'),points=summary?.querySelector('.app-world-mobile-points'),fg=points?getComputedStyle(points):null;return {inner:innerWidth,scroll:document.documentElement.scrollWidth,compact:compact.hidden,full:full.hidden,compactDisplay:getComputedStyle(compact).display,fullDisplay:getComputedStyle(full).display,rows:document.querySelectorAll('#app-standings-body tr').length,clubs:items.length,idsMatch:items.every((li,i)=>li.dataset.worldClub===document.querySelectorAll('#app-standings-body tr')[i]?.dataset.worldClub),cells:table.querySelector('tbody tr').children.length,stats:first?.querySelectorAll('.app-world-mobile-stat').length,form:summary?.querySelectorAll('.app-world-form-dot').length,points:points?.firstChild?.textContent,color:fg?.color,background:fg?.backgroundColor,summaryTag:summary?.tagName,logo:!!document.querySelector('#app-competition-badge')?.shadowRoot?.querySelector('svg')}})()");
          assert.equal(state.inner,width,"responsive viewport "+width);
          assert.ok(state.scroll<=width+1,"no page-wide overflow at "+width+"px "+theme);
          assert.equal(state.rows,16,"canonical public rows "+width);
          assert.equal(state.clubs,16,"compact public rows "+width);
          assert.ok(state.idsMatch,"canonical identity equality "+width);
          assert.equal(state.cells,11,"full table keeps all 11 columns");
          assert.equal(state.stats,8,"eight statistics retained under disclosure");
          assert.equal(state.form,0,"ordinary public standings have no invented recent form");
          assert.ok(["—","0"].includes(state.points),"DEV style fixture may expose synthetic zeroes; public pre-kickoff QA is separate");
          assert.equal(state.logo,true,"approved IT-1 badge survives shared hydration");
          assert.equal(state.summaryTag,"SUMMARY","native keyboard/touch disclosure");
          assert.equal(state.compact,!compactExpected,"compact visibility at "+width);
          assert.equal(state.full,compactExpected,"full visibility at "+width);
          assert.equal(state.compactDisplay==="none",!compactExpected,"compact computed CSS at "+width);
          assert.equal(state.fullDisplay==="none",compactExpected,"full computed CSS at "+width);
          assert.ok(ratio(state.color,state.background)>=4.5,theme+" compact points contrast "+width);
          if(compactExpected){
            const disclosure=await run("(()=>{const d=document.querySelector('#app-standings-compact-list details'),s=d.querySelector('summary');s.click();const expanded=d.open,shown=getComputedStyle(d.querySelector('.app-world-mobile-panel')).display,stats=d.querySelectorAll('dt, dd').length;s.focus();const focused=document.activeElement===s;s.click();return {expanded,shown,stats,focused,closed:!d.open}})()");
            assert.equal(disclosure.expanded,true,"summary opens at "+width);
            assert.notEqual(disclosure.shown,"none","stats shown at "+width);
            assert.equal(disclosure.stats,16,"eight definition terms and descriptions");
            assert.ok(disclosure.focused,"native summary focus at "+width);
            assert.equal(disclosure.closed,true,"summary closes at "+width);
          }
          if(name==="iPhone"){
            await snap("UX-01A "+theme+" "+width+" standings",width,h);
            console.log("UX01A_BROWSER_QA|"+JSON.stringify({width,theme,rows:state.rows,clubs:state.clubs,cells:state.cells,stats:state.stats,compact:compactExpected,contrast:ratio(state.color,state.background).toFixed(2)}));
          }
        }
        if(name==="iPhone"){
          await cmd("Emulation.setDeviceMetricsOverride",
            {width:w,height:h,deviceScaleFactor:1,mobile,screenWidth:w,screenHeight:h});
          if(w===390){
            for(const [lang,recent,details] of [
              ["en","Recent form","Club statistics"],
              ["de","Letzte Ergebnisse","Vereinsstatistik"],
              ["es","Forma reciente","Estadísticas del club"],
              ["fr","Forme récente","Statistiques du club"],
              ["it","Forma recente","Statistiche del club"]]){
              await run("document.documentElement.lang="+JSON.stringify(lang));
              const selector="'#app-standings-compact-list [data-app-i18n=\"standingsMobileDetails\"]'";
              await wait("document.querySelector("+selector+")?.textContent==="+JSON.stringify(details));
              const local=await run("(()=>{const q=key=>document.querySelector('#app-standings-compact-list [data-app-i18n=\"'+key+'\"]')?.textContent;return {recent:q('standingsMobileRecent'),details:q('standingsMobileDetails')}})()");
              assert.deepEqual(local,{recent,details},"dynamic compact localization "+lang+" "+theme);
            }
            await run("document.documentElement.lang='en'");
          }
        }
        // Normal public standings contain no actual match form: CSS-only diagnostic tooltip fixture.
        const tooltip=await run("(()=>{const t=document.createElement('div');t.className='app-world-form-tooltip';t.style.left=Math.max(12,Math.round((innerWidth-Math.min(350,innerWidth*.8))/2))+'px';t.style.top=Math.round(innerHeight*.38)+'px';t.innerHTML='<div class=\"app-world-form-tooltip-meta\">Matchday 19</div><div class=\"app-world-form-tooltip-scoreline\"><span class=\"app-world-form-tooltip-team\">Sample FC</span><strong class=\"app-world-form-tooltip-score\">2–1</strong><span class=\"app-world-form-tooltip-team\">Example FC</span></div><div class=\"app-world-form-tooltip-context\">Diagnostic match result</div>';document.body.appendChild(t);const s=getComputedStyle(t);return {fg:s.color,bg:s.backgroundColor,width:t.getBoundingClientRect().width}})()");
        assert.ok(tooltip.width>0);assert.ok(ratio(tooltip.fg,tooltip.bg)>=4.5);
        assert.equal(tooltip.bg,theme==="light"?"rgb(255, 255, 255)":"rgb(20, 43, 46)");
        await delay(240); // Wait for the documented 170ms entrance animation before capturing.
        await snap(name+" "+theme+" tooltip fixture",w,h);
        // SCROLLBAR-GUTTER-01: stable reservation on the actual vertical scroll container.
        const standardRoutes=["/","/guide/","/dashboard/","/calendar/",
          "/settings/","/competitions/","/competitions/it-1/standings"];
        const allDivisionRoutes=JSON.parse(await readFile(join(root,"competitions/_shared/manifest.json"),"utf8"))
          .divisions.map(d=>"/competitions/"+d.id.toLowerCase()+"/standings");
        const gutterRoutes=name==="desktop"&&theme==="dark"
          ? [...standardRoutes,...allDivisionRoutes.filter(route=>!standardRoutes.includes(route))]
          : standardRoutes;
        for(const route of gutterRoutes){
          const detail=route.startsWith("/competitions/")&&route!=="/competitions/";
          await visit(route,detail?"!!window.fcCompetitionContext":"true");
          const gutter=await run("(()=>{const scroll=document.querySelector('.fc-shell-content-scroll'),root=scroll||document.documentElement,measure=()=>scroll?scroll.clientWidth:document.body.getBoundingClientRect().width,oldWidth=measure(),probe=document.createElement('div');probe.style.cssText='height:2400px;flex:0 0 2400px;visibility:hidden';(scroll||document.body).appendChild(probe);const width=measure(),overflow=root.scrollHeight>root.clientHeight,mode=getComputedStyle(root).scrollbarGutter;probe.remove();return {mode,oldWidth,width,overflow,pageWidth:document.documentElement.scrollWidth,viewport:innerWidth}})()");
          assert.equal(gutter.mode,"stable","SCROLLBAR-GUTTER-01 "+route+" "+name+"/"+theme);
          assert.equal(gutter.width,gutter.oldWidth,"no horizontal shift "+route+" "+name+"/"+theme);
          assert.ok(gutter.overflow,"vertical probe scrolls "+route+" "+name+"/"+theme);
          assert.ok(gutter.pageWidth<=gutter.viewport+1,"no horizontal overflow "+route+" "+name+"/"+theme);
        }
        checks.push(name+"/"+theme);
      }
    }
    }else if(lane==='logos'){
    await cmd('Emulation.setDeviceMetricsOverride',{width:320,height:700,deviceScaleFactor:1,mobile:true,screenWidth:320,screenHeight:700});
    // DIV-ASSET-07: artwork must render from the HTML with all page scripts disabled.
    // Declarative shadow DOM contains both theme variants, without external fetches.
    const divisions=JSON.parse(await readFile(join(root,"data/divisions.json"),"utf8"));
    const cups=JSON.parse(await readFile(join(root,"data/international-competitions.json"),"utf8"));
    const catalogue=[...["IT","ENG","ES","DE","FR","PT","NL","BR"].flatMap(c=>divisions.filter(d=>d.countryId===c)),...cups];
    const palettes=new Map();
    for(const d of catalogue){
      const svg=await readFile(join(root,"assets/competitions",d.id,"compact.svg"),"utf8");
      const meta=JSON.parse(svg.match(/<metadata>([\s\S]*?)<\/metadata>/)[1]);
      assert.equal(meta.competitionId,d.id);
      palettes.set(d.id,meta.palette);
    }
    await cmd("Emulation.setScriptExecutionDisabled",{value:true});scriptExecutionDisabled=true;
    for(const theme of ["dark","light"]){
      for(const route of ["/competitions/",...catalogue.map(d=>"/competitions/"+d.id.toLowerCase()+"/")]){
        const index=route==="/competitions/";
        await visit(route,"true");
        await run("document.documentElement.dataset.theme='"+theme+"'");
        const logos=await run("(()=>{const attack=document.createElement('style');attack.textContent='[data-division-variant] path,.s0,.s1{fill:magenta!important}';document.head.append(attack);return [...document.querySelectorAll('[data-division-variant]')].map(host=>{const spans=[...host.shadowRoot.querySelectorAll('.fc-logo-light,.fc-logo-dark')],visible=spans.filter(s=>getComputedStyle(s).display!=='none'),svg=visible[0]?.querySelector('svg'),rect=svg?.getBoundingClientRect(),box=svg?.viewBox.baseVal;return {themeCount:spans.length,visibleCount:visible.length,activeTheme:visible[0]?.className,variant:host.dataset.divisionVariant,hidden:host.getAttribute('aria-hidden'),viewBox:svg?.getAttribute('viewBox'),ratio:box?box.width/box.height:null,scaleX:svg?.getScreenCTM().a,scaleY:svg?.getScreenCTM().d,align:svg?.preserveAspectRatio.baseVal.align,meet:svg?.preserveAspectRatio.baseVal.meetOrSlice,width:rect?.width,height:rect?.height,hostWidth:host.getBoundingClientRect().width,hostHeight:host.getBoundingClientRect().height,paint:[...new Set([...svg?.querySelectorAll('path')||[]].map(p=>getComputedStyle(p).fill))],background:getComputedStyle(host).backgroundColor,border:getComputedStyle(host).borderWidth,requests:performance.getEntriesByType('resource').filter(r=>/assets\\/competitions\\//.test(r.name)).length}})})()");
        assert.equal(logos.length,index?18:1,route+" initial logo count");
        const selected=index?catalogue:catalogue.filter(d=>route.includes('/'+d.id.toLowerCase()+'/'));
        for(let i=0;i<logos.length;i++){
          const logo=logos[i],d=selected[i];
          assert.equal(logo.themeCount,2,d.id);
          assert.equal(logo.visibleCount,1,d.id);
          assert.equal(logo.activeTheme,"fc-logo-"+theme,d.id);
          assert.equal(logo.variant,"compact");
          assert.equal(logo.hidden,"true");
          assert.ok(logo.width>0&&logo.height>0&&logo.ratio>0);
          assert.ok(logo.width<=logo.hostWidth+0.1&&logo.height<=logo.hostHeight+0.1,"SVG viewport fits reserved frame");
          assert.ok(Math.abs(logo.scaleX-logo.scaleY)<1e-9,"uniform artwork scaling");
          assert.equal(logo.align,6,"xMidYMid");
          assert.equal(logo.meet,1,"meet: no cropping");
          assert.equal(logo.background,"rgba(0, 0, 0, 0)");
          assert.equal(logo.border,"0px");
          assert.equal(logo.requests,0,"no logo resource fetches");
          const rgb=hex=>"rgb("+[1,3,5].map(n=>parseInt(hex.slice(n,n+2),16)).join(", ")+")";
          const palette=palettes.get(d.id)[theme];
          const colors=[palette.primary,palette.secondary].map(rgb).sort();
          assert.deepEqual([...logo.paint].sort(),colors,d.id+" "+theme+" exact canonical inks are isolated");
        }
        await snap("DIV-ASSET-07 "+theme+" "+route,320,700);
      }
    }
    await cmd("Emulation.setScriptExecutionDisabled",{value:false});scriptExecutionDisabled=false;
    }else if(lane==='fixtures'){
    await cmd('Emulation.setDeviceMetricsOverride',{width:320,height:700,deviceScaleFactor:1,mobile:true,screenWidth:320,screenHeight:700});
    // Exercise the real DEV runtime across season changes, without a refresh.
    const division=JSON.parse(await readFile(join(root,"competitions/_shared/manifest.json"),"utf8")).divisions.find(d=>d.id==="IT-1");
    const signature="JSON.stringify([...document.querySelectorAll('[data-fixture-match]')].map(n=>[n.dataset.fixtureMatch,n.querySelector('.app-fixture-score').textContent]))";
    let currentDebugSeason=2;
    const expectedFixtures=new Map();
    const expected=(season,round,days=season<currentDebugSeason?30:season===currentDebugSeason?7:0)=>{
      if(!expectedFixtures.has(season))expectedFixtures.set(season,createPreviewStandings(division,30,season).fixtures);
      return JSON.stringify(expectedFixtures.get(season)
       .filter(g=>g.round===round).sort((a,b)=>a.homeId-b.homeId||a.awayId-b.awayId)
       .map(g=>[g.round+":"+g.homeId+":"+g.awayId,g.round<=days?g.homeGoals+" – "+g.awayGoals:"—"]));
    };
    const expectSeason=async(season,round)=>{
      await wait("window.fcCompetitionRoute?.get().season==="+JSON.stringify(String(season))+"&&"+signature+"==="+JSON.stringify(expected(season,round)));
      assert.equal(await run(signature),expected(season,round),"Fixtures match the selected season "+season+" round "+round);
    };
    const chooseSeason=async season=>{
      await run("document.getElementById('app-competition-season').click();document.querySelector('#app-competition-season-menu [data-menu-value=\""+season+"\"]').click()");
    };
    await cmd("Page.navigate",{url:devOrigin+"/"});
    await wait("document.readyState==='complete'&&location.origin==="+JSON.stringify(devOrigin));
    await run("sessionStorage.setItem('football-conductor:standings-dev-preview','on');sessionStorage.setItem('football-conductor:standings-dev-matchdays','7')");
    await run("sessionStorage.setItem('football-conductor:standings-dev-season','2')");
    await cmd("Page.navigate",{url:devOrigin+"/competitions/it-1/fixtures?season=1&matchday=1"});
    await expectSeason(1,1);
    for(const season of [2,1,2]){await chooseSeason(season);await expectSeason(season,1);}
    devManifestDelay=150;
    await chooseSeason(1);await chooseSeason(2);await chooseSeason(1);
    await expectSeason(1,1);
    await delay(600);assert.equal(await run(signature),expected(1,1),"delayed season work cannot overwrite the final selection");
    devManifestDelay=0;
    await cmd("Page.reload",{ignoreCache:true});await expectSeason(1,1);
    devFixturesDelay=500;
    await cmd("Page.navigate",{url:devOrigin+"/competitions/it-1/fixtures?season=2&matchday=1"});
    await expectSeason(2,1);
    devFixturesDelay=0;
    // Observe every rendered frame when season 2 auto-enables DEV after refresh.
    const observer=await cmd("Page.addScriptToEvaluateOnNewDocument",{source:`
      window.__fcEmptyFrames=[];window.__fcObserveEmpty=true;
      const sample=()=>{
        const empty=document.getElementById('app-fixtures-empty');
        if(empty&&!empty.hidden&&empty.getClientRects().length&&getComputedStyle(empty).visibility==='visible')window.__fcEmptyFrames.push(location.search);
        if(window.__fcObserveEmpty)requestAnimationFrame(sample);
      };requestAnimationFrame(sample);
    `});
    // Keep DEV enabled across the navigation so this specifically tests restoration
    // during delayed manifest/Fixtures hydration, rather than expecting a removed
    // session flag to enable fictional standings by itself.
    await run("sessionStorage.setItem('football-conductor:standings-dev-preview','on')");
    devManifestDelay=250;devFixturesDelay=500;devLegacyGuard=true;
    await cmd("Page.navigate",{url:devOrigin+"/competitions/it-1/fixtures?season=2&matchday=1"});
    await expectSeason(2,1);
    await run("window.__fcObserveEmpty=false");
    assert.deepEqual(await run("window.__fcEmptyFrames"),[],"no empty Fixtures frame while DEV season 2 is restoring");
    await cmd("Page.removeScriptToEvaluateOnNewDocument",{identifier:observer.identifier});
    devManifestDelay=0;devFixturesDelay=0;devLegacyGuard=false;
    // The public server still exposes its honest empty state.
    await run("sessionStorage.removeItem('football-conductor:standings-dev-preview')");
    await cmd("Page.navigate",{url:origin+"/competitions/it-1/fixtures?season=1&matchday=1"});
    // fcFixtures is created before bootstrap finishes: the public empty state
    // must be checked after the loading controller releases the skeleton.
    await wait("!!window.fcFixtures&&document.documentElement.dataset.fcStandingsLoading==='false'&&!document.documentElement.dataset.fcDevStandingsPending");
    await wait("(()=>{const e=document.getElementById('app-fixtures-empty');return e&&!e.hidden&&e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible'})()");
    assert.equal(await run("document.getElementById('app-fixtures-toolbar').hidden"),true,"Public Fixtures hides the selector when the schedule is unavailable");
    // Mobile Fixtures QA uses CDP touch input rather than programmatic .click().
    const tap=async selector=>{
      const point=await run("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");if(!e)throw Error('Missing touch target');e.scrollIntoView({block:'center',inline:'nearest'});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,width:innerWidth,height:innerHeight}})()");
      assert.ok(point.x>=0&&point.x<point.width&&point.y>=0&&point.y<point.height,selector+" touch target fits viewport");
      await cmd("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:point.x,y:point.y,radiusX:1,radiusY:1,force:1}]});
      await cmd("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    };
    const menuFits=async id=>{
      const box=await run("(()=>{const e=document.getElementById("+JSON.stringify(id)+"),r=e.getBoundingClientRect();return {open:!e.hidden,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight}})()");
      assert.equal(box.open,true,id+" opened by touch");
      assert.ok(box.left>=0&&box.right<=box.width&&box.top>=0&&box.bottom<=box.height,id+" remains inside mobile viewport");
    };
    await cmd("Page.navigate",{url:devOrigin+"/"});
    await wait("document.readyState==='complete'&&location.origin==="+JSON.stringify(devOrigin));
    currentDebugSeason=2;
    for(const [width,height] of [[390,844],[320,700]])for(const theme of ["dark","light"]){
      await cmd("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:height});
      await cmd("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
      await run("localStorage.setItem('football-conductor:theme',"+JSON.stringify(theme)+");sessionStorage.removeItem('football-conductor:competition-tabs-scroll:/competitions/it-1');sessionStorage.setItem('football-conductor:standings-dev-season','2');sessionStorage.setItem('football-conductor:standings-dev-preview','on');sessionStorage.setItem('football-conductor:standings-dev-matchdays','7')");
      await cmd("Page.navigate",{url:devOrigin+"/competitions/it-1/standings?season=2"});
      await wait("!!window.fcFixtures&&!document.documentElement.dataset.fcDevStandingsPending");
      assert.equal(await run("document.documentElement.dataset.theme"),theme);
      const tabState=()=>run("(()=>{const t=document.querySelector('.app-competition-tabs'),b=t.getBoundingClientRect(),a=t.querySelector('[aria-selected=true]').getBoundingClientRect(),third=t.children[2].getBoundingClientRect(),style=getComputedStyle(t);return {left:t.dataset.canScrollLeft,right:t.dataset.canScrollRight,selected:a.left>=b.left-1&&a.right<=b.right+1,peek:third.left<b.right-16&&third.right>b.right,width:t.clientWidth,tabWidth:t.children[0].getBoundingClientRect().width,mask:style.maskImage||style.webkitMaskImage,scroll:t.scrollLeft,page:document.documentElement.scrollWidth,viewport:innerWidth}})()");
      let tabGeometry=await tabState();
      assert.equal(tabGeometry.left,'false');assert.equal(tabGeometry.right,'true');assert.equal(tabGeometry.peek,true,'a readable slice of the next view invites scrolling');assert.equal(tabGeometry.selected,true);assert.notEqual(tabGeometry.mask,'none');assert.ok(tabGeometry.page<=tabGeometry.viewport);
      await snap("TABS-MOBILE "+width+" "+theme+" start",width,height);
      await run("document.querySelector('.app-competition-tabs').scrollLeft=120");
      await wait("document.querySelector('.app-competition-tabs').dataset.canScrollLeft==='true'");
      tabGeometry=await tabState();assert.equal(tabGeometry.right,'true','both edges indicate more views in the middle');
      await snap("TABS-MOBILE "+width+" "+theme+" middle",width,height);
      await run("window.fcCompetitionRoute.set({view:'rewards'})");
      tabGeometry=await tabState();assert.equal(tabGeometry.left,'true');assert.equal(tabGeometry.right,'false');assert.equal(tabGeometry.selected,true,'last view is fully visible and has no right fade');
      await snap("TABS-MOBILE "+width+" "+theme+" end",width,height);
      await run("window.fcCompetitionRoute.set({view:'standings'})");
      tabGeometry=await tabState();assert.equal(tabGeometry.selected,true);assert.equal(tabGeometry.left,'false');
      const expectedStadiums=createPreviewStandings(division,7,2).rows.map(row=>({homeId:row.recent[0].homeId,stadium:previewSeasonDivision(division,2).clubs.find(c=>c.clubId===row.recent[0].homeId).stadiumName}));
      for(const index of [0,1]){
        await tap('#app-standings-compact-list > li:nth-child('+(index+1)+') .app-world-form-dot');
        await wait("(()=>{const t=document.getElementById('fc-dev-form-tooltip');return !t.hidden&&getComputedStyle(t).opacity==='1'})()");
        const details=await run("(()=>{const t=document.getElementById('fc-dev-form-tooltip'),r=t.getBoundingClientRect();return {unique:document.querySelectorAll('#fc-dev-form-tooltip').length===1,retired:!!document.getElementById('fa'+'-dev-form-tooltip'),role:t.getAttribute('role'),linked:document.querySelectorAll('[aria-describedby=\"fc-dev-form-tooltip\"]').length===1,date:t.querySelector('.app-world-form-tooltip-date')?.textContent,stadium:t.querySelector('.app-world-form-tooltip-stadium')?.textContent,fit:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,overflow:t.scrollWidth>t.clientWidth}})()");
        assert.equal(details.unique,true);assert.equal(details.retired,false);assert.equal(details.role,'tooltip');assert.equal(details.linked,true,'one active button references the canonical tooltip');
        assert.equal(details.date,'Date TBD');assert.equal(details.stadium,expectedStadiums[index].stadium,'tooltip always names the home stadium');assert.equal(details.fit,true);assert.equal(details.overflow,false);
        if(index===0)await snap("STANDINGS-MOBILE "+width+" "+theme+" date and stadium",width,height);
      }
      await tap('#competition-tab-fixtures');await expectSeason(2,8);
      const centeredControls=await run("(()=>{const n=document.querySelector('.app-fixtures-navigation').getBoundingClientRect(),p=document.getElementById('competition-panel-fixtures').getBoundingClientRect(),b=document.getElementById('app-fixtures-round').getBoundingClientRect(),controls=['app-fixtures-previous','app-fixtures-round','app-fixtures-next'].map(id=>{const el=document.getElementById(id),r=el.getBoundingClientRect(),hit=getComputedStyle(el,'::before');return {id,width:r.width,height:r.height,hitBefore:parseFloat(hit.top),hitAfter:parseFloat(hit.bottom),hasHit:hit.content!=='none'}});return {center:(n.left+n.right)/2,left:n.left,right:n.right,panelLeft:p.left,panelRight:p.right,width:n.width,height:b.height,controls}})()");
      assert.ok(centeredControls.height===36&&centeredControls.controls.every(c=>c.width>=24&&c.hasHit&&c.height-c.hitBefore-c.hitAfter>=44),
       'QA-02 mobile controls preserve >=24px width and >=44px actual vertical touch area: '+JSON.stringify(centeredControls));
      assert.ok(centeredControls.controls.filter(c=>c.id.includes('previous')||c.id.includes('next')).every(c=>c.width<=(width<=360?28:30)),
       'QA-02 compact arrows retain the approved widths');
      // The left/right tracks are symmetric: navigation must be page-centered.
      // The formerly hard-coded 40px margin incorrectly rejected the approved
      // compact 24px Reset on 320px. The actual Reset overlap is checked below.
      assert.ok(Math.abs(centeredControls.center-(centeredControls.panelLeft+centeredControls.panelRight)/2)<=1&&
       centeredControls.left>=centeredControls.panelLeft-2&&centeredControls.right<=centeredControls.panelRight+2,
       'QA-02 matchday navigation stays page-centered and inside the panel');
      await tap('#app-fixtures-round');await wait("!document.getElementById('app-fixtures-picker').hidden");await menuFits('app-fixtures-picker');
      const pickerGeometry=await run("(()=>{const menu=document.getElementById('app-fixtures-picker'),m=menu.getBoundingClientRect(),trigger=document.getElementById('app-fixtures-round').getBoundingClientRect(),option=menu.querySelector('[role=option]'),r=option.getBoundingClientRect();let overlap=0;const above=[...document.querySelectorAll('[data-fixture-match]')].every(e=>{const b=e.getBoundingClientRect(),l=Math.max(m.left,b.left),t=Math.max(m.top,b.top),right=Math.min(m.right,b.right),bottom=Math.min(m.bottom,b.bottom);if(right<=l||bottom<=t)return true;overlap++;return menu.contains(document.elementFromPoint((l+right)/2,(t+bottom)/2))});return {menuWidth:m.width,triggerWidth:trigger.width,optionHeight:r.height,optionFont:parseFloat(getComputedStyle(option).fontSize),triggerFont:parseFloat(getComputedStyle(document.getElementById('app-fixtures-round')).fontSize),above,overlap}})()");
      assert.ok(Math.abs(pickerGeometry.menuWidth-pickerGeometry.triggerWidth)<1,'matchday menu matches trigger width');
      assert.ok(pickerGeometry.optionHeight>=44&&pickerGeometry.optionFont===pickerGeometry.triggerFont,'FE-02 matchday options preserve trigger font and a 44px hit height');
      assert.ok(pickerGeometry.overlap>0&&pickerGeometry.above,'matchday menu paints above overlapping match cards');
      await snap("FIXTURES-MOBILE "+width+" "+theme+" matchday menu",width,height);
      await tap('#app-fixtures-round-option-1');await expectSeason(2,1);
      const currentLayout=await run("(()=>{const n=document.querySelector('.app-fixtures-navigation').getBoundingClientRect(),p=document.getElementById('competition-panel-fixtures').getBoundingClientRect(),c=document.getElementById('app-fixtures-current').getBoundingClientRect();return {center:(n.left+n.right)/2,right:p.right,currentRight:c.right,currentLeft:c.left,navigationRight:n.right,navigationTop:n.top,navigationBottom:n.bottom,currentTop:c.top}})()");
      assert.ok(Math.abs(currentLayout.center-centeredControls.center)<1,'showing Current matchday never shifts navigation');
      const currentHit=await run("(()=>{const el=document.getElementById('app-fixtures-current'),r=el.getBoundingClientRect(),hit=getComputedStyle(el,'::before');return {visible:!el.hidden,width:r.width,height:r.height,target:r.height-parseFloat(hit.top)-parseFloat(hit.bottom)}})()");
      assert.ok(currentHit.visible&&currentHit.width>=24&&currentHit.target>=44,
       'QA-02 Reset retains a 44px touch area without changing the compact look');
      assert.ok(Math.abs(currentLayout.currentRight-currentLayout.right)<2&&currentLayout.currentLeft>=currentLayout.navigationRight+1&&currentLayout.currentTop>=currentLayout.navigationTop-1&&currentLayout.currentTop<currentLayout.navigationBottom-1,'Current matchday stays aligned on the same mobile row');
      assert.equal(await run("document.getElementById('app-fixtures-picker').hidden"),true);
      await tap('#app-fixtures-round');await tap('#app-fixtures-previous');
      await wait("document.getElementById('app-fixtures-picker').hidden");await expectSeason(2,1);
      const nextHit=await run("(()=>{const e=document.getElementById('app-fixtures-next'),r=e.getBoundingClientRect(),top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return top===e||e.contains(top)})()");
      assert.equal(nextHit,true,'Next round touch point must not be covered by current-round shortcut');
      await tap('#app-fixtures-next');await wait("window.fcCompetitionRoute?.get().matchday===2");await expectSeason(2,2);
      await tap('#app-fixtures-previous');await expectSeason(2,1);
      for(const season of [1,2]){
        await tap('#app-competition-season');await wait("!document.getElementById('app-competition-season-menu').hidden");await menuFits('app-competition-season-menu');
        const stacking=await run("(()=>{const menu=document.getElementById('app-competition-season-menu'),m=menu.getBoundingClientRect(),controls=[...document.querySelectorAll('.app-fixtures-navigation button')];let overlaps=0;const above=controls.every(e=>{const r=e.getBoundingClientRect(),l=Math.max(m.left,r.left),t=Math.max(m.top,r.top),right=Math.min(m.right,r.right),bottom=Math.min(m.bottom,r.bottom);if(right<=l||bottom<=t)return true;overlaps++;return menu.contains(document.elementFromPoint((l+right)/2,(t+bottom)/2))});return {above,overlaps}})()");
        assert.equal(stacking.above,true,'season menu paints above overlapping matchday controls');
        if(season===2){
          console.log("SEASON_MENU_STACK|"+width+"|"+theme+"|overlapping controls="+stacking.overlaps);
          await snap("FIXTURES-MOBILE "+width+" "+theme+" season menu",width,height);
        }
        await tap('#app-competition-season-option-'+season);await expectSeason(season,1);
      }
      for(const lang of ['en','it','de','es','fr']){
        await run("document.documentElement.lang="+JSON.stringify(lang)+";window.fcAppRenderLanguage?.()");
        const layout=await run("(()=>{const rows=[...document.querySelectorAll('[data-fixture-match]')],r=e=>e.getBoundingClientRect(),toolbar=r(document.querySelector('.app-fixtures-toolbar')),n=r(document.querySelector('.app-fixtures-navigation')),c=r(document.getElementById('app-fixtures-current'));return {rows:rows.length,scroll:document.documentElement.scrollWidth,width:innerWidth,fit:rows.every(e=>r(e).left>=0&&r(e).right<=innerWidth),names:rows.every(e=>[...e.querySelectorAll('.app-fixture-name')].every(n=>n.scrollWidth<=n.clientWidth+1)),controls:(!c.width&&!c.height)||((n.right<=c.left+1||c.right<=n.left+1||n.bottom<=c.top+1||c.bottom<=n.top+1)&&c.right<=innerWidth),geometry:{toolbar:{left:toolbar.left,right:toolbar.right,width:toolbar.width},navigation:{left:n.left,right:n.right,width:n.width,center:n.left+n.width/2},current:{left:c.left,right:c.right,width:c.width},lang:document.documentElement.lang}}})()");
        assert.equal(layout.rows,8);assert.ok(layout.scroll<=layout.width,width+" "+theme+" "+lang+" no horizontal page overflow");assert.equal(layout.fit,true);assert.equal(layout.names,true,"club names wrap without clipping");assert.equal(layout.controls,true,"round controls and current shortcut do not overlap; "+JSON.stringify(layout.geometry));
      }
      const matchDetails=await run("(()=>{const clubs="+JSON.stringify(previewSeasonDivision(division,2).clubs)+",r=e=>e.getBoundingClientRect();return [...document.querySelectorAll('[data-fixture-match]')].every(row=>{const home=clubs.find(c=>c.clubId===Number(row.dataset.fixtureMatch.split(':')[1])),status=row.querySelector('.app-fixture-status'),score=row.querySelector('.app-fixture-score'),stadium=row.querySelector('.app-fixture-stadium');return stadium.textContent===home.stadiumName&&r(status).bottom<=r(score).top&&r(score).bottom<=r(stadium).top&&Math.abs(r(stadium).height-2*parseFloat(getComputedStyle(stadium).lineHeight))<=1&&getComputedStyle(stadium).whiteSpace==='normal'&&getComputedStyle(stadium).webkitLineClamp==='2'})})()");
      assert.equal(matchDetails,true,"status above result and home stadium below with exactly two reserved mobile lines");
      const hierarchy=await run("(()=>{const row=document.querySelector('[data-fixture-match]'),result=row.querySelector('.app-fixture-result'),name=row.querySelector('.app-fixture-home'),score=row.querySelector('.app-fixture-score'),status=row.querySelector('.app-fixture-status');return {resultWidth:result.getBoundingClientRect().width,nameWidth:name.getBoundingClientRect().width,scoreSize:parseFloat(getComputedStyle(score).fontSize),statusSize:parseFloat(getComputedStyle(status).fontSize)}})()");
      assert.ok(hierarchy.resultWidth<=100&&hierarchy.nameWidth>0,"mobile keeps a compact result column and a visible team-name column");
      assert.ok(hierarchy.scoreSize>=16&&hierarchy.scoreSize>hierarchy.statusSize,"score leads the card hierarchy");

      await run("document.documentElement.lang='en';window.fcAppRenderLanguage?.();document.getElementById('competition-panel-fixtures').scrollIntoView({block:'start'})");
      await snap("FIXTURES-MOBILE "+width+" "+theme,width,height);
      const frameObserver=await cmd("Page.addScriptToEvaluateOnNewDocument",{source:`window.__fcEmptyFrames=[];window.__fcObserveEmpty=true;const sample=()=>{const e=document.getElementById('app-fixtures-empty');if(e&&!e.hidden&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible')window.__fcEmptyFrames.push(1);if(window.__fcObserveEmpty)requestAnimationFrame(sample)};requestAnimationFrame(sample);`});
      await cmd("Page.reload",{ignoreCache:true});await expectSeason(2,1);
      await run("window.__fcObserveEmpty=false");assert.deepEqual(await run("window.__fcEmptyFrames"),[],"mobile refresh has no empty frame");
      await cmd("Page.removeScriptToEvaluateOnNewDocument",{identifier:frameObserver.identifier});
      await wait("(()=>{const e=document.getElementById('app-fixtures-current');return e&&!e.hidden&&!e.disabled&&!document.getElementById('app-fixtures-round').disabled})()");
      // A loaded row signature alone does not guarantee that the action is enabled.
      // Verify the actual touch point after scroll restoration and layout settle.
      await run("document.getElementById('app-fixtures-current').scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})");
      await wait("(()=>{const e=document.getElementById('app-fixtures-current'),r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !e.hidden&&!e.disabled&&(hit===e||e.contains(hit))})()");
      await tap('#app-fixtures-current');await expectSeason(2,8);
      await tap('#app-fixtures-round');await tap('#app-fixtures-round-option-30');await expectSeason(2,30);
      assert.equal(await run("document.getElementById('app-fixtures-next').disabled"),false);
      await tap('#app-fixtures-next');
       await wait("window.fcCompetitionRoute?.get().matchday==='playout' && document.querySelectorAll('#app-fixtures-list .app-fixture-match').length===2");
       await tap('#app-fixtures-previous');await expectSeason(2,30);
      await run("sessionStorage.setItem('football-conductor:standings-dev-matchdays','0')");
      await cmd("Page.reload",{ignoreCache:true});
      await wait(signature+"==="+JSON.stringify(expected(2,30,0)));
      assert.equal(await run("!document.getElementById('app-fixtures-toolbar').hidden"),true,"zero completed games still has a schedule");
      await run("sessionStorage.removeItem('football-conductor:standings-dev-preview')");
      await cmd("Page.navigate",{url:origin+"/competitions/it-1/fixtures?season=1"});
      // Page.navigate may resolve before the new document and sporting provider
      // finish hydration. Never assert against the previous DEV document.
      await wait("location.origin==="+JSON.stringify(origin)+"&&location.pathname==='/competitions/it-1/fixtures'&&!!window.fcFixtures&&document.documentElement.dataset.fcStandingsLoading==='false'&&!document.documentElement.dataset.fcDevStandingsPending");
      await wait("(()=>{const e=document.getElementById('app-fixtures-empty');return e&&!e.hidden&&e.getClientRects().length>0&&getComputedStyle(e).visibility==='visible'&&document.getElementById('app-fixtures-toolbar').hidden})()");
      assert.equal(await run("document.getElementById('app-fixtures-toolbar').hidden&&!document.getElementById('app-fixtures-empty').hidden"),true,"Public Fixtures hides navigation and shows the empty state");
      await cmd("Page.navigate",{url:devOrigin+"/"});
      await wait("document.readyState==='complete'&&location.origin==="+JSON.stringify(devOrigin));
      console.log("FIXTURES_MOBILE_PASS|"+width+"|"+theme+"|touch menus, arrows, season changes, current round, refresh, empty state, zero completed games, five-language layout");
    }
    }else if(lane==='history-archive'||lane.startsWith('history-layout-')){
    await cmd('Emulation.setDeviceMetricsOverride',{width:320,height:700,deviceScaleFactor:1,mobile:true,screenWidth:320,screenHeight:700});
    await cmd('Page.navigate',{url:devOrigin+'/'});
    await wait("document.readyState==='complete'&&location.origin==="+JSON.stringify(devOrigin));
    await run("localStorage.setItem('football-conductor:theme','light')");
    // History stays silent while loading and links to the shared Standings view.
    const historyManifest=JSON.parse(await readFile(join(root,'competitions/_shared/manifest.json'),'utf8'));
    await run("sessionStorage.setItem('football-conductor:standings-dev-preview','on');sessionStorage.setItem('football-conductor:standings-dev-season','4');sessionStorage.setItem('football-conductor:standings-dev-matchdays','30')");
    if(lane==='history-archive'){
    let expansionChecks=0;
    for(const division of historyManifest.divisions){
      // Same deterministic fixture, computed once per season for all independent record oracles.
      const seasonRows=new Map([1,2,3,4].map(season=>[season,createPreviewStandings(division,30,season).rows]));
      await cmd('Page.navigate',{url:devOrigin+'/competitions/'+division.id.toLowerCase()+'/history'});
      await waitForHistoryArchive('/competitions/'+division.id.toLowerCase()+'/history');
      assert.equal(await run("!!document.querySelector('#app-history-hall,#app-history-final,.app-history-dev-banner,#competition-panel-history>h2')"),false);
      assert.deepEqual(await run("[...document.querySelectorAll('.app-history-dev-archive>li')].map(b=>new URL(b.querySelector('.app-history-dev-season-link').href).searchParams.get('season'))"),['4','3','2','1']);
      assert.equal(await run("[...document.querySelectorAll('.app-history-dev-archive>li')].every(b=>!b.hasAttribute('aria-pressed'))"),true,division.id+' archive has no misleading toggle selection');
      const podiums=[4,3,2,1].map(season=>seasonRows.get(season).slice(0,3).map(row=>row.club.countryId+'-'+row.club.clubId));
      assert.deepEqual(await run("[...document.querySelectorAll('.app-history-dev-archive>li')].map(b=>[...b.querySelectorAll('[data-club-crest]')].map(c=>c.dataset.clubCrest))"),podiums);
      const records={titles:new Map(),podiums:new Map(),streak:new Map(),totalWins:new Map(),totalGoals:new Map(),totalPoints:new Map()};let previous=null,streak=0;
      for(const season of [1,2,3,4]){
        const rows=seasonRows.get(season),id=club=>club.countryId+'-'+club.clubId,winner=id(rows[0].club);
        records.titles.set(winner,(records.titles.get(winner)||0)+1);
        for(const row of rows){
          records.totalWins.set(id(row.club),(records.totalWins.get(id(row.club))||0)+row.won);
          records.totalGoals.set(id(row.club),(records.totalGoals.get(id(row.club))||0)+row.gf);
          records.totalPoints.set(id(row.club),(records.totalPoints.get(id(row.club))||0)+row.pts);
        }
        for(const row of rows.slice(0,3)){const clubId=id(row.club);records.podiums.set(clubId,(records.podiums.get(clubId)||0)+1);}
        streak=winner===previous?streak+1:1;previous=winner;records.streak.set(winner,Math.max(records.streak.get(winner)||0,streak));
      }
      const allTimeCards=await run(`Object.fromEntries(${JSON.stringify(Object.keys(records))}.map(metric=>{const c=document.querySelector('[data-history-record="'+metric+'"]');return [metric,{value:Number(c.querySelector('strong').textContent),clubs:[...c.querySelectorAll('[data-club-crest]')].map(n=>n.dataset.clubCrest).sort()}]}))`);
      for(const [metric,counts] of Object.entries(records)){
        const maximum=Math.max(...counts.values());
        const card=allTimeCards[metric];
        assert.equal(card.value,maximum,division.id+' '+metric);
        assert.deepEqual(card.clubs,[...counts].filter(([,count])=>count===maximum).map(([id])=>id).sort());
      }
      // The card keeps one latest occurrence per tied club, newest first.
      const latestRecordEntries=(entries,value)=>{
        const seen=new Set();
        return entries.filter(entry=>entry.value===value).sort((a,b)=>b.season-a.season).filter(entry=>{
          if(seen.has(entry.club))return false;seen.add(entry.club);return true;
        }).map(({season,club})=>({season,club}));
      };
      for(const [metric,field,extreme] of [['attack','gf',Math.max],['defence','ga',Math.min],['wins','won',Math.max],['points','pts',Math.max],['goalDifference','gd',Math.max]]){
        const entries=[1,2,3,4].flatMap(season=>seasonRows.get(season).map(row=>({season,club:row.club.countryId+'-'+row.club.clubId,value:row[field]})));
        const value=extreme(...entries.map(entry=>entry.value));
        const card=await run("(()=>{const c=document.querySelector('[data-history-record=\""+metric+"\"]');return {value:Number(c.querySelector('strong').textContent),entries:[...c.querySelectorAll('[data-history-record-season]')].map(n=>({season:Number(n.dataset.historyRecordSeason),club:n.querySelector('[data-club-crest]').dataset.clubCrest}))}})()");
        assert.deepEqual(card,{value,entries:latestRecordEntries(entries,value)},division.id+' '+metric);
        assert.equal(await run("Number(document.querySelector('[data-history-record=\""+metric+"\"] [data-history-record-season]:not([hidden])').dataset.historyRecordSeason)"),Math.max(...entries.filter(entry=>entry.value===value).map(entry=>entry.season)),division.id+' latest visible season');
        if(metric==='goalDifference')assert.equal(await run("document.querySelector('[data-history-record=goalDifference] strong').textContent"),value>0?'+'+value:String(value));
      }
      assert.equal(await run("!!document.querySelector('.app-history-dev [data-app-i18n=historyGoalsScored],.app-history-dev [data-app-i18n=historyGoalsConceded]')"),false);
      const margins=[1,2,3,4].map(season=>{const rows=seasonRows.get(season);return {season,club:rows[0].club.countryId+'-'+rows[0].club.clubId,value:rows[0].pts-rows[1].pts}});
      const marginValue=Math.max(...margins.map(item=>item.value));
      const marginCard=await run("(()=>{const c=document.querySelector('[data-history-record=margin]');return {value:Number(c.querySelector('strong').textContent),entries:[...c.querySelectorAll('[data-history-record-season]')].map(n=>({season:Number(n.dataset.historyRecordSeason),club:n.querySelector('[data-club-crest]').dataset.clubCrest}))}})()");
      assert.deepEqual(marginCard,{value:marginValue,entries:latestRecordEntries(margins,marginValue)});
      assert.deepEqual(await run("[...document.querySelectorAll('.app-history-dev [data-history-record]:not([hidden])')].map(c=>c.dataset.historyRecord)"),['attack','defence','wins','points','goalDifference','margin']);
      // HISTORY-UI: both scopes reserve six metrics; unverified player data must remain empty, not shrink the grid.
      assert.equal(await run("document.querySelectorAll('.app-history-dev [data-history-player-record]:not([hidden])') .length"),6,'Six seasonal player record slots');
      await run("document.querySelector('.app-history-dev [data-history-record-scope=\"all-time\"]').click()");
      assert.equal(await run("document.querySelectorAll('.app-history-dev [data-history-player-record]:not([hidden])') .length"),6,'Six all-time player record slots');
      // Debug records are projections of the completed seasons' match ledger, never invented values.
      const playerTotals=new Map();
      for(const season of [1,2,3,4])for(const row of readDebugCompetitionStatistics(season,division.id,{season:4,day:50,matchdays:30}).players){
        const total=playerTotals.get(row.playerId)||{goals:0,assists:0,appearances:0};
        for(const field of Object.keys(total))total[field]+=row[field];
        playerTotals.set(row.playerId,total);
      }
      const playerRecords=await run("Object.fromEntries(['totalGoals','totalAssists','totalAppearances'].map(metric=>[metric,document.querySelector('.app-history-dev [data-history-player-record=\"'+metric+'\"] strong')?.textContent??null]))");
      const best=field=>String(Math.max(...[...playerTotals.values()].map(row=>row[field])));
      assert.deepEqual(playerRecords,{totalGoals:best('goals'),totalAssists:best('assists'),totalAppearances:best('appearances')},division.id+' all-time player records');
      assert.deepEqual(await run("[...document.querySelectorAll('.app-history-dev [data-history-record]:not([hidden])')].map(c=>c.dataset.historyRecord)"),['titles','podiums','streak','totalWins','totalGoals','totalPoints']);
      const tiedExpansion=await run(`(async()=>{
        const button=document.querySelector('.app-history-dev [data-history-record]:not([hidden]) [data-history-record-expand]');
        if(!button)return null;
        const rows=[...button.closest('article').querySelectorAll('.app-history-dev-record-entry')];
        const collapsed=rows.filter(row=>!row.hidden).length===1&&button.textContent==='+'+(rows.length-1);
        button.click();
        const dialog=document.querySelector('.app-history-player-dialog[open]');
        // The popup groups repeated seasons for the same club; it no longer
        // clones one full card row per season. Verify every distinct club and season.
        const expected=[...new Set(rows.map(row=>row.querySelector('[data-club-crest]')?.dataset.clubCrest))];
        const modalRows=[...dialog?.querySelectorAll('.app-history-club-holders>li')||[]];
        const actual=modalRows.map(row=>row.querySelector('[data-club-crest]')?.dataset.clubCrest);
        const seasonCount=rows.filter(row=>row.querySelector('.app-history-dev-season-link')).length;
        const modalSeasons=dialog?.querySelectorAll('.app-history-dialog-club-seasons .app-history-dev-season-link').length||0;
        const opened=!!dialog&&actual.length===expected.length&&expected.every((club,index)=>actual[index]===club)&&modalSeasons===seasonCount;
        if(dialog){
          const closed=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
          dialog.querySelector('button').click();await closed;
        }
        return {collapsed,opened,restored:!dialog?.open&&document.activeElement===button};
      })()`);
      if(tiedExpansion){
        expansionChecks++;
        assert.ok(tiedExpansion.collapsed&&tiedExpansion.opened&&tiedExpansion.restored,division.id+' tied records expand/collapse accessibly '+JSON.stringify(tiedExpansion));
      }
      await run("document.querySelector('.app-history-dev [data-history-record-scope=\"season\"]').click()");
      const standings=seasonRows.get(3).map(row=>[row.club.countryId+'-'+row.club.clubId,row.pts]);
      const standingsState="[...document.querySelectorAll('#app-standings-body tr')].map(row=>[row.dataset.worldClub,Number(row.children[9].textContent)])";
      // The archive link changes the URL synchronously while DEV results hydrate.
      // Observe actual painted frames, not just the final DOM, under a slow fetch.
      if(division.id==='IT-1'){
        devManifestDelay=350;
        const frameCheck="(()=>{const expected="+JSON.stringify(JSON.stringify(standings))+
          ";window.__fcStaleStandingsFrames=[];window.__fcWatchStandingsFrames=true;"+
          "const sample=()=>{if(!window.__fcWatchStandingsFrames)return;"+
          "const state=window.fcCompetitionRoute?.get?.(),panel=document.getElementById('competition-panel-standings');"+
          "if(state?.view==='standings'&&state.season==='3'&&panel&&!panel.hidden&&"+
          "getComputedStyle(panel).visibility==='visible'){const actual=JSON.stringify("+standingsState+");"+
          "if(actual!==expected)window.__fcStaleStandingsFrames.push(actual)}"+
          "requestAnimationFrame(sample)};requestAnimationFrame(sample)})()";
        await run(frameCheck);
      }
      try{
        await run("document.querySelector('.app-history-dev-archive a.app-history-dev-season-link[href$=\"standings?season=3\"]').click()");
        await wait("window.fcCompetitionRoute.get().view==='standings'&&window.fcCompetitionRoute.get().season==='3'&&JSON.stringify("+standingsState+")==="+JSON.stringify(JSON.stringify(standings)));
        if(division.id==='IT-1'){
          await wait("document.documentElement.dataset.fcDevSeasonTransition===undefined");
          await new Promise(resolve=>setTimeout(resolve,50));
          await run("window.__fcWatchStandingsFrames=false");
          assert.deepEqual(await run("window.__fcStaleStandingsFrames"),[],
            'History archive must not reveal one stale Standings frame while changing seasons');
        }
      }finally{
        if(division.id==='IT-1'){
          devManifestDelay=0;
          await run("window.__fcWatchStandingsFrames=false");
        }
      }
      assert.equal(await run("document.activeElement.id"),'competition-tab-standings');
      assert.equal(await run("sessionStorage.getItem('football-conductor:standings-dev-matchdays')"),'30');
      await run("history.back()");
      await wait("window.fcCompetitionRoute.get().view==='history'&&window.fcCompetitionRoute.get().season==='4'&&!document.getElementById('competition-panel-history').hidden");
    }
    assert.ok(expansionChecks>0,'At least one real competition verifies the browser tie expander');
    // Archive -> Standings must never expose the previous season in the first
    // visible frame. Exercise both renderers at desktop/mobile breakpoints.
    const itDivision=historyManifest.divisions.find(item=>item.id==='IT-1');
    const currentSeason3=createPreviewStandings(itDivision,30,3).rows.map(row=>[
      row.club.countryId+'-'+row.club.clubId,row.pts]);
    const oldSeason4=createPreviewStandings(itDivision,30,4).rows.map(row=>[
      row.club.countryId+'-'+row.club.clubId,row.pts]);
    assert.notDeepEqual(currentSeason3,oldSeason4,'The two tested seasons must differ');
    for(const [width,height] of [[1440,900],[621,900],[620,800],[390,844],[320,700]]){
      const mobile=width<=620;
      await cmd('Emulation.setDeviceMetricsOverride',{
        width,height,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:height});
      await cmd('Page.navigate',{url:devOrigin+'/competitions/it-1/history'});
      await wait("document.querySelectorAll('.app-history-dev-archive>li').length===4&&"+
        "window.fcCompetitionRoute.get().view==='history'&&"+
        "document.documentElement.dataset.fcDevStandingsPending===undefined");
      const observer="(()=>{"+
        "const expected="+JSON.stringify(JSON.stringify(currentSeason3))+";"+
        "const mobile="+String(mobile)+";"+
        "window.__fcSeasonFrame={hidden:0,shown:0,unguarded:0,stale:[],wrongLayout:0,guardArmed:0,active:true};"+
        "const guardObserver=new MutationObserver(mutations=>{if(mutations.some(m=>m.attributeName==='data-fc-dev-season-transition'&&m.oldValue===null))window.__fcSeasonFrame.guardArmed++;});"+
        "guardObserver.observe(document.documentElement,{attributes:true,attributeOldValue:true,attributeFilter:['data-fc-dev-season-transition']});"+
        "window.__fcSeasonGuardObserver=guardObserver;"+
        "const probe=()=>{const record=window.__fcSeasonFrame;if(!record.active)return;"+
        "const route=window.fcCompetitionRoute?.get?.(),panel=document.getElementById('competition-panel-standings');"+
        "if(route?.view==='standings'&&route.season==='3'&&panel){"+
        "const target=document.querySelector(mobile?'#app-standings-compact':'#app-standings-full');"+
        "const isVisible=!panel.hidden&&getComputedStyle(panel).visibility==='visible'&&"+
        "getComputedStyle(panel).display!=='none'&&target&&!target.hidden&&"+
        "getComputedStyle(target).display!=='none';"+
        "if(document.documentElement.dataset.fcDevSeasonTransition==='true'&&"+
        "getComputedStyle(panel).visibility!=='hidden')record.unguarded++;"+
        "if(!isVisible)record.hidden++;else {record.shown++;"+
        "const rows=[...document.querySelectorAll(mobile?"+
        "'#app-standings-compact-list .app-world-mobile-item':'#app-standings-body tr')];"+
        "const actual=JSON.stringify(rows.map(row=>[row.dataset.worldClub,mobile?"+
        "Number(row.querySelector('.app-world-mobile-points')?.firstChild?.textContent):"+
        "Number(row.children[9]?.textContent)]));"+
        "if(actual!==expected)record.stale.push(actual);"+
        "if(window.innerWidth!=="+width+")record.wrongLayout++;"+
        "}}requestAnimationFrame(probe)};requestAnimationFrame(probe)})()";
      await run(observer);
      if(width===390){
        // A real archive click begins below the top of the phone scrollport.
        const before=await run("(()=>{const host=document.querySelector('.fc-shell-content-scroll');host.scrollTop=240;return host.scrollTop})()");
        assert.ok(before>0,'History archive scroll test begins below the top at 390px');
      }
      // Manifest is shared per document and already cached on this page.
      // Observe the synchronous route guard instead of relying on a fetch delay.
      try{
        await run("document.querySelector('.app-history-dev-archive a.app-history-dev-season-link[href$=\"standings?season=3\"]').click()");
        await wait("window.fcCompetitionRoute.get().view==='standings'&&"+
          "window.fcCompetitionRoute.get().season==='3'&&"+
          "document.documentElement.dataset.fcDevSeasonTransition===undefined");
        await delay(75); // capture frames immediately after the protected reveal
        const frames=await run("(()=>{window.__fcSeasonFrame.active=false;return window.__fcSeasonFrame})()");
        assert.ok(frames.guardArmed>0,width+' History transition guard was armed, even if loading finishes within one frame');
        assert.ok(frames.shown>0,width+' latest-season Standings became visible');
        assert.equal(frames.unguarded,0,width+' guard must hide Standings on every frame');
        assert.equal(frames.wrongLayout,0,width+' expected viewport is retained');
        assert.deepEqual(frames.stale,[],width+' never reveals old '+(mobile?'mobile':'desktop')+' standings');
        if(width===390){
          const scroll=await run("(()=>({shell:document.querySelector('.fc-shell-content-scroll').scrollTop,page:document.scrollingElement?.scrollTop||0}))()");
          assert.deepEqual(scroll,{shell:0,page:0},'Season archive opens Standings scrolled all the way to top on mobile');
        }
        const expectedRows=await run("(()=>{const mobile="+String(mobile)+";"+
          "return [...document.querySelectorAll(mobile?"+
          "'#app-standings-compact-list .app-world-mobile-item':'#app-standings-body tr')].map(row=>"+
          "[row.dataset.worldClub,mobile?Number(row.querySelector('.app-world-mobile-points')?.firstChild?.textContent):"+
          "Number(row.children[9]?.textContent)])})()");
        assert.deepEqual(expectedRows,currentSeason3,width+' '+(mobile?'mobile':'desktop')+' DOM matches Season 3');
        console.log('HISTORY_FIRST_PAINT_PASS|'+width+'|'+(mobile?'mobile':'desktop')+'|delayed archive to standings');
      }finally{
        await run("window.__fcSeasonGuardObserver?.disconnect();if(window.__fcSeasonFrame)window.__fcSeasonFrame.active=false");
      }
    }
    // A prior archive-click matrix ends on Standings; reload must start from
    // an explicit History URL so we test History hydration rather than its last route.
    await cmd('Page.navigate',{url:devOrigin+'/competitions/it-1/history'});
    await wait("window.fcCompetitionRoute?.get?.().view==='history'&&document.querySelectorAll('.app-history-dev-archive>li').length===4");
    const historyFrameObserver=await cmd('Page.addScriptToEvaluateOnNewDocument',{source:`window.__fcPrematureHistory=[];window.__fcWatchHistory=true;const sampleHistory=()=>{const empty=document.querySelector('[data-history-empty]');if(empty&&!empty.hidden&&empty.getClientRects().length&&getComputedStyle(empty).visibility==='visible'&&sessionStorage.getItem('football-conductor:standings-dev-preview')==='on')window.__fcPrematureHistory.push(1);if(window.__fcWatchHistory)requestAnimationFrame(sampleHistory)};requestAnimationFrame(sampleHistory);`});
    devManifestDelay=300;
    try{
      await cmd('Page.reload',{ignoreCache:true});
      await wait("document.querySelectorAll('.app-history-dev-archive>li').length===4&&!document.documentElement.dataset.fcDevStandingsPending&&!document.documentElement.dataset.fcDebugPending");
      await run('window.__fcWatchHistory=false');
      assert.deepEqual(await run('window.__fcPrematureHistory'),[],'History records never flash in the shorter empty layout during refresh');
    }finally{devManifestDelay=0;await cmd('Page.removeScriptToEvaluateOnNewDocument',{identifier:historyFrameObserver.identifier});}
    }else{
    // The layout matrix has no dependency on the archive traversal. It starts
    // from the same isolated DEV season/matchday and verifies every width/theme.
    for(const width of (lane==='history-layout-wide'?[1440,621,620]:[520,430,390,320]))for(const theme of ['dark','light']){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<621});
      await run("localStorage.setItem('football-conductor:theme',"+JSON.stringify(theme)+")");
      await cmd('Page.navigate',{url:devOrigin+'/competitions/it-1/history'});
      await waitForHistoryArchive('/competitions/it-1/history');
      for(const lang of ['en','de','es','fr','it']){
        await run("document.documentElement.lang="+JSON.stringify(lang));
        // Same ordered observations, one CDP round trip; locale mutation remains a separate evaluation.
        const [layout,boxGeometry,recordScroll,labelFit,cards]=await run('['+[
          "(()=>{const r=document.querySelector('.app-history-dev');return {fit:document.documentElement.scrollWidth<=innerWidth+1,nested:[...r.querySelectorAll('*')].some(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflowX==='auto'),emptyLabels:[...r.querySelectorAll('[data-app-i18n]')].some(e=>!e.textContent.trim())}})()",
          "(()=>{const root=document.querySelector('.app-history-dev'),"+
          "grids=[...root.querySelectorAll('.app-competition-stat-grid')].filter(g=>g.getClientRects().length&&getComputedStyle(g).display!=='none');"+
          "return grids.map(g=>{const r=g.getBoundingClientRect(),cards=[...g.querySelectorAll('.app-competition-stat-card')].filter(c=>c.getClientRects().length);"+
          "return {cols:getComputedStyle(g).gridTemplateColumns.trim().split(/\\s+/).length,"+
          "overflow:g.scrollWidth>g.clientWidth+1,"+
          "fit:cards.every(c=>{const b=c.getBoundingClientRect();return b.left>=r.left-1&&b.right<=r.right+1&&c.scrollWidth<=c.clientWidth+1})}})})()",
          "(()=>{const panel=document.getElementById('competition-panel-history'),"+
          "records=panel.querySelector('#app-history-records'),shell=document.querySelector('.fc-shell-content-scroll');"+
          "const css=getComputedStyle(records),grid=records.querySelector('.app-competition-stat-grid');"+
          "const original=records.scrollLeft;records.scrollLeft=48;const shifted=records.scrollLeft;records.scrollLeft=original;"+
          "const outer=panel.getBoundingClientRect(),inner=records.getBoundingClientRect();"+
          "return {shellOverflow:shell.scrollWidth>shell.clientWidth+1,"+
          "panelOverflow:panel.scrollWidth>panel.clientWidth+1,"+
          "recordsOverflow:records.scrollWidth>records.clientWidth+1,"+
          "scrollShifted:Math.abs(shifted-original)>1,"+
          "overflowX:css.overflowX,touchAction:css.touchAction,"+
          "inBounds:inner.left>=outer.left-1&&inner.right<=outer.right+1,"+
          "gridOverflow:grid.scrollWidth>grid.clientWidth+1,"+
          "overflowing:[...panel.querySelectorAll('*')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().right>outer.right+1).slice(0,8).map(e=>({tag:e.tagName,cls:e.className,width:e.getBoundingClientRect().width}))}})()",
          "(()=>{const cards=[...document.querySelectorAll('.app-history-dev .app-competition-stat-card:not([hidden])')].filter(c=>c.getClientRects().length>0);return cards.every(c=>{const l=c.querySelector('.app-competition-stat-label'),next=l?.nextElementSibling;if(!l||!next)return true;const label=l.getBoundingClientRect(),content=next.getBoundingClientRect();return l.scrollHeight<=l.clientHeight+1&&label.bottom<=content.top+1})})()",
          "[...document.querySelectorAll('.app-history-dev .app-competition-stat-card:not([hidden])')].filter(c=>c.getClientRects().length>0).map(c=>{const s=getComputedStyle(c);return {expected:c.querySelector('.app-competition-stat-value')?160:c.classList.contains('app-history-player-card')?180:128,min:parseFloat(s.minHeight),height:c.getBoundingClientRect().height,overflow:c.scrollHeight>c.clientHeight+1,max:s.maxHeight,align:s.justifyContent}})"
        ].map(expression=>'('+expression+')').join(',')+']');
        assert.equal(layout.fit,true,width+' '+theme+' '+lang+' History fit');assert.equal(layout.nested,false);assert.equal(layout.emptyLabels,false);
        // Only the History RECORD BOX grids must be non-scrolling. Do not change
        // the intentionally scrollable six-view competition tab navigation.
        const expectedColumns=width<=620?1:width<=650?2:3;
        assert.ok(boxGeometry.length>0&&boxGeometry.every(g=>g.cols===expectedColumns&&!g.overflow&&g.fit),
          'History record boxes fit without inner horizontal scroll at '+width+' '+theme+' '+lang+' '+JSON.stringify(boxGeometry));
        // The shell owns vertical scrolling. Unlike document.scrollWidth, it
        // exposes an unintended horizontal scrollport even when HTML stays fixed.
        // Safari's touch-panning must be disabled only in the History records zone.
        if(width<=520){
          assert.equal(recordScroll.scrollShifted,false,
            'History records cannot horizontally scroll at '+width+' '+theme+' '+lang+' '+JSON.stringify(recordScroll));
          assert.equal(recordScroll.overflowX,'clip',
            'History records clip only overflow at '+width+' '+theme+' '+lang);
          assert.equal(recordScroll.touchAction,'pan-y',
            'History records accept vertical-only panning at '+width+' '+theme+' '+lang);
        }
        assert.ok(recordScroll.inBounds&&!recordScroll.gridOverflow&&!recordScroll.panelOverflow,
          'History box area stays within its panel at '+width+' '+theme+' '+lang+' '+JSON.stringify(recordScroll));
        assert.equal(labelFit,true,width+' '+theme+' '+lang+' History labels fit inside their slots');
        assert.ok(cards.every(c=>c.min===c.expected&&c.height>=c.expected-.5&&!c.overflow&&c.max==='none'),width+' '+theme+' '+lang+' History cards keep minimum heights and grow with content '+JSON.stringify(cards));
      }
      const scrollCheck=await run("(()=>{const s=document.querySelector('.fc-shell-content-scroll');s.scrollTop=Math.min(180,s.scrollHeight-s.clientHeight);const top=s.scrollTop;const results=[];for(const scope of ['all-time','season','all-time','season']){document.querySelector('.app-history-dev [data-history-record-scope=\"'+scope+'\"]').click();results.push(s.scrollTop)}return {top,results,period:!!document.querySelector('.app-history-record-period')}})()");
      assert.ok(scrollCheck.results.every(value=>value>=0&&value<=scrollCheck.top),'History scroll remains in range at '+width+' '+theme);
      const spacing=await run("(()=>{const root=document.querySelector('.app-history-dev'),team=root.querySelector('[data-history-team-records]'),players=root.querySelector('[data-history-player-records]');return {gap:Math.round(players.getBoundingClientRect().top-team.getBoundingClientRect().bottom),ordered:!!(team.compareDocumentPosition(players)&Node.DOCUMENT_POSITION_FOLLOWING),sticky:[...root.querySelectorAll('.app-competition-stat-grid')].some(grid=>grid.style.minHeight!=='')}})()");
      assert.ok(spacing.ordered&&spacing.gap>=8&&spacing.gap<=28&&!spacing.sticky,'Player records sit below Team records without a spacer at '+width+' '+theme);
      assert.equal(scrollCheck.period,false,'History omits the overall Seasons 1–4 label');
      await cmd('Page.navigate',{url:origin+'/competitions/it-1/history'});
      await wait("document.querySelector('#competition-panel-history[aria-busy=false] > [data-history-empty]:not([hidden])')?.getClientRects().length > 0");
      await wait("!!document.querySelector('[data-history-empty] [data-history-team-empty]')&&!!document.querySelector('[data-history-empty] [data-history-player-empty]')");
      const emptyHistory=await run("(()=>{const root=document.querySelector('[data-history-empty]'),team=root.querySelector('[data-history-team-records]'),players=root.querySelector('[data-history-player-records]');const message=group=>group.querySelector('[data-history-team-empty]:not([hidden]),[data-history-player-empty]:not([hidden])');return {teamEmpty:!!message(team),playerEmpty:!!message(players),teamGridHidden:team.querySelector('.app-competition-stat-grid').getClientRects().length===0,playerGridHidden:players.querySelector('.app-competition-stat-grid').getClientRects().length===0,noInvented:!root.querySelector('strong,[data-club-crest]'),ordered:team.getBoundingClientRect().bottom<=players.getBoundingClientRect().top}})()");
      assert.ok(emptyHistory.teamEmpty&&emptyHistory.playerEmpty&&emptyHistory.teamGridHidden&&emptyHistory.playerGridHidden&&emptyHistory.noInvented&&emptyHistory.ordered,'Empty History uses one team status and one player status at '+width+' '+theme+' '+JSON.stringify(emptyHistory));
      const emptyRhythm=await run("(()=>{const root=document.querySelector('[data-history-empty]');const signature=(group,selector)=>{const message=group.querySelector(selector),title=group.querySelector('h4'),style=getComputedStyle(message);const outer=getComputedStyle(group);return {margin:style.margin,padding:style.padding,font:style.fontFamily,size:style.fontSize,weight:style.fontWeight,line:style.lineHeight,color:style.color,textAlign:style.textAlign,gap:outer.rowGap,top:Math.round(message.getBoundingClientRect().top-title.getBoundingClientRect().bottom),left:Math.round(message.getBoundingClientRect().left-group.getBoundingClientRect().left)}};return {team:signature(root.querySelector('[data-history-team-records]'),'[data-history-team-empty]'),player:signature(root.querySelector('[data-history-player-records]'),'[data-history-player-empty]')}})()");
      assert.deepEqual(emptyRhythm.team,emptyRhythm.player,'Team/Player empty messages share identical computed spacing at '+width+' '+theme+' '+JSON.stringify(emptyRhythm));
      assert.equal(emptyRhythm.team.padding,'14px 2px','Shared empty message padding is preserved');
      await run("document.querySelector('[data-history-empty] [data-history-record-scope=\"all-time\"]').click()");
      assert.equal(await run("(()=>{const root=document.querySelector('[data-history-empty]');return !!root.querySelector('[data-history-team-empty]:not([hidden])')&&!!root.querySelector('[data-history-player-empty]:not([hidden])')&&root.querySelector('[data-history-team-records] .app-competition-stat-grid').getClientRects().length===0&&root.querySelector('[data-history-player-records] .app-competition-stat-grid').getClientRects().length===0})()"),true,'All-time empty state remains consolidated after switching scope');
      assert.deepEqual(await run('window.__fcRuntimeErrors'),[], 'History has no uncaught runtime errors');
      await cmd('Page.navigate',{url:devOrigin+'/competitions/it-1/history'});
      await waitForHistoryArchive('/competitions/it-1/history');
      await run("document.querySelector('.app-history-dev [data-history-record-scope=\"all-time\"]').click()");
      assert.equal(await run("document.querySelectorAll('.app-history-dev [data-history-record]:not([hidden])').length"),6,'DEV History supports All-time scope');
      assert.equal(await run("document.querySelectorAll('.app-history-dev [data-history-player-record]:not([hidden])') .length"),6,'Six all-time player record slots');
      await run("document.querySelector('.app-history-dev [data-history-record-scope=\"season\"]').click()");
      await snap('HISTORY '+width+' '+theme,width,900);
      const historyLabelGeometry=await run("(()=>{const l=document.querySelector('.app-history-dev [data-history-record=attack]>.app-competition-stat-label'),c=l.parentElement,s=getComputedStyle(l),a=l.getBoundingClientRect(),b=c.getBoundingClientRect();return {family:s.fontFamily,size:s.fontSize,weight:s.fontWeight,line:s.lineHeight,color:s.color,spacing:s.letterSpacing,caps:s.textTransform,top:Math.round((a.top-b.top)*100)/100,left:Math.round((a.left-b.left)*100)/100,slot:getComputedStyle(c).getPropertyValue('--fc-record-heading').trim()}})()");
      await cmd('Page.navigate',{url:devOrigin+'/competitions/it-1/stats?season=3'});
      await wait("location.pathname==='/competitions/it-1/stats'&&document.readyState==='complete'&&document.querySelector('#competition-tab-stats')?.getAttribute('aria-selected')==='true'&&document.querySelector('#competition-panel-stats')?.getAttribute('aria-busy')==='false'&&!document.querySelector('#competition-panel-stats > [data-competition-skeleton-root]')&&document.querySelectorAll('#fc-dev-stats .fc-dev-stats-card').length===3&&[...document.querySelectorAll('#fc-dev-stats .fc-dev-stats-card')].every(card=>card.getBoundingClientRect().height>0)");
      await wait("document.querySelectorAll('#fc-dev-stats [data-stats-view]:enabled').length===3&&!!window.fcCompetitionContext?.seasonData?.statistics?.overview?.matchesPlayed");
       // Preserve the actual DEV fixture; toggling preferences can asynchronously republish data.
       await run("window.__themeStatsFixture=structuredClone(window.fcCompetitionContext.seasonData);window.fcCompetitionContextApi.clearSeasonData()");
       // Diagnostic-only: sample layout after two paint frames without changing the acceptance thresholds.
      // Empty navigation is intentionally inert. Exercise the empty geometry by
      // selecting a view with real supplied data, then withdrawing that data.
      const statsEmptyReady="document.querySelector('#competition-panel-stats')?.getAttribute('aria-busy')==='false'&&document.querySelectorAll('#fc-dev-stats [data-stats-view]:disabled[aria-pressed=\"false\"]').length===3";
      const statsDataReady="document.querySelector('#competition-panel-stats')?.getAttribute('aria-busy')==='false'&&document.querySelectorAll('#fc-dev-stats [data-stats-view]:enabled').length===3";
      const sampleStats=selector=>run("(()=>{const cards=[...document.querySelectorAll("+JSON.stringify(selector)+")],dimensions=cards.map(e=>({height:e.getBoundingClientRect().height,scroll:e.scrollHeight,client:e.clientHeight})),offsets=cards.map(e=>{const m=e.querySelector('.fc-dev-stats-empty');return m?Math.round(m.getBoundingClientRect().top-e.getBoundingClientRect().top):null}),l=cards[0].querySelector('.app-competition-stat-label'),c=l.parentElement,s=getComputedStyle(l),a=l.getBoundingClientRect(),b=c.getBoundingClientRect();return {dimensions,offsets,label:{family:s.fontFamily,size:s.fontSize,weight:s.fontWeight,line:s.lineHeight,color:s.color,spacing:s.letterSpacing,caps:s.textTransform,top:Math.round((a.top-b.top)*100)/100,left:Math.round((a.left-b.left)*100)/100,slot:getComputedStyle(c).getPropertyValue('--fc-record-heading').trim()}}})()");
      const showStats=async view=>{
       assert.equal(await run("window.fcCompetitionContextApi.replaceSeasonData(window.__themeStatsFixture,window.fcCompetitionContext.revision)"),true);
        await wait(statsDataReady);
       await run("document.querySelector('#fc-dev-stats [data-stats-view="+JSON.stringify(view)+"]').click()");
       await wait("document.querySelector('#fc-dev-stats [data-stats-view="+JSON.stringify(view)+"]')?.getAttribute('aria-pressed')==='true'");
      };
      const hideStats=async(selector,count)=>{
       await run("window.fcCompetitionContextApi.clearSeasonData()");
        await wait(statsEmptyReady+"&&document.querySelectorAll("+JSON.stringify(selector)+").length==="+count);
       return sampleStats(selector);
      };
      await wait(statsEmptyReady);
      const overviewStats=await sampleStats('#fc-dev-stats .fc-dev-stats-card');
      await showStats('players');
      // Debug adds the yellow and red card leaderboards to the eight public ones.
      const playerStats=await hideStats('#fc-dev-stats .fc-dev-stats-leader-card',10);
      await showStats('teams');
      const teamStats=await hideStats('#fc-dev-stats .fc-dev-stats-team-card',7);
      const baseline=overviewStats.offsets[0],expected=width<=650?71:57;
      const statsGeometry={overview:overviewStats.dimensions,players:playerStats.dimensions,teams:teamStats.dimensions.length,baseline,expected,overviewOffsets:overviewStats.offsets,playerOffsets:playerStats.offsets,aligned:baseline===expected&&overviewStats.offsets.every(v=>v===baseline)&&playerStats.offsets.every(v=>v===baseline)};
      assert.ok(statsGeometry.overview.length===3&&statsGeometry.players.length===10&&statsGeometry.teams===7&&(statsGeometry.aligned||(statsGeometry.overviewOffsets.every(v=>v===null)&&statsGeometry.playerOffsets.every(v=>v===statsGeometry.expected)))&&[...statsGeometry.overview,...statsGeometry.players].every(c=>c.height>=107.5&&c.scroll<=c.client+1),'Stats Overview/Players use a shared label slot and grow without clipping at '+width+' '+theme+' '+JSON.stringify(statsGeometry));
      const statsLabelGeometry={teams:teamStats.label,players:playerStats.label,overview:overviewStats.label};
      for(const [view,geometry] of Object.entries(statsLabelGeometry))assert.deepEqual(geometry,historyLabelGeometry,'History and Stats '+view+' labels have identical computed typography and placement at '+width+' '+theme);
      assert.ok(Math.abs(parseFloat(historyLabelGeometry.size)-14)<.1,'Shared Stats/History label uses 14px at '+width+' '+theme);
      await showStats('overview');
      await wait("document.querySelectorAll('#fc-dev-stats .app-competition-stat-value').length===3");
      assert.equal(await run("[...document.querySelectorAll('#fc-dev-stats .fc-dev-stats-card')].every(c=>c.getBoundingClientRect().height>=107.5&&c.scrollHeight<=c.clientHeight+1&&!!c.querySelector('.app-competition-stat-value'))"),true,'Populated Stats Overview retains visible values with flexible height at '+width+' '+theme);
      await run("document.querySelectorAll('#fc-dev-stats .fc-dev-stats-nav button')[1].click()");
      const teamsGeometry=await run("(()=>{const cards=[...document.querySelectorAll('#fc-dev-stats .fc-dev-stats-team-card')],rows=[...document.querySelectorAll('#fc-dev-stats .fc-dev-stats-team-card .fc-dev-stats-top>li')];const valid=rows.every(row=>{const [rank,identity,value]=row.children;if(!rank||!identity||!value)return false;const crest=identity.querySelector('.app-world-club-crest-placeholder'),name=identity.querySelector('.fc-dev-stats-team-name');if(!crest||!name)return false;const a=rank.getBoundingClientRect(),b=identity.getBoundingClientRect(),c=value.getBoundingClientRect(),d=crest.getBoundingClientRect();const style=getComputedStyle(name);return a.right<=b.left+1&&b.right<=c.left+1&&Math.abs((d.top+d.bottom)/2-(c.top+c.bottom)/2)<4&&style.whiteSpace==='normal'&&style.textOverflow!=='ellipsis'&&row.scrollWidth<=row.clientWidth+1});const first=rows[0],name=first?.querySelector('.fc-dev-stats-team-name'),before=first?.getBoundingClientRect().height||0;let after=before;if(name){const original=name.textContent;name.textContent='A Very Long Fictional Football Club Name Repeated Across Multiple Words And Regional Identities '.repeat(3).trim();after=first.getBoundingClientRect().height;name.textContent=original;}return {cards:cards.length,rows:rows.length,valid,stable:Math.abs(after-before)<1,overflow:cards.some(c=>c.scrollWidth>c.clientWidth+1),nested:cards.some(c=>getComputedStyle(c).overflowY==='auto')}})()");
      assert.ok(teamsGeometry.cards===7&&teamsGeometry.rows>=28&&teamsGeometry.valid&&teamsGeometry.stable&&!teamsGeometry.overflow&&!teamsGeometry.nested,'Stats Teams aligned with fixed-height rows at '+width+' '+theme+' '+JSON.stringify(teamsGeometry));
      for(const lang of ['en','de','es','fr','it']){
        await run("document.documentElement.lang="+JSON.stringify(lang));
        const labelCheck=await run("(()=>{const root=document.getElementById('fc-dev-stats'),select=[...root.querySelectorAll('.fc-dev-stats-nav button')],cards=[...root.querySelectorAll('.fc-dev-stats-team-card')],label=cards[0].querySelector('[data-app-i18n]');return {lang:document.documentElement.lang,labels:select.map(n=>n.textContent),heading:label.textContent,keys:cards.every(c=>c.querySelector('[data-app-i18n]')?.textContent.trim()),nonEnglish:document.documentElement.lang==='en'||select[0].textContent!=='Overview'}})()");
        assert.ok(labelCheck.nonEnglish&&labelCheck.keys&&labelCheck.labels.every(Boolean),'Stats localized labels at '+width+' '+theme+' '+lang);
      }
      const modalTrigger=await run("document.querySelector('#fc-dev-stats .fc-dev-stats-team-card .fc-dev-stats-expand')?.click();!!document.querySelector('dialog.fc-dev-stats-dialog[open]')");
      if(modalTrigger){
        const dialogI18n=await run("(()=>{const d=document.querySelector('dialog.fc-dev-stats-dialog[open]');return {heading:d.querySelector('[data-app-i18n]')?.textContent,close:d.querySelector('[data-app-aria]')?.getAttribute('aria-label'),labelled:d.getAttribute('aria-labelledby')===d.querySelector('h3')?.id}})()");
        assert.ok(dialogI18n.heading&&dialogI18n.close&&dialogI18n.labelled,'Stats modal translated accessibility');
        await run("document.querySelector('dialog.fc-dev-stats-dialog[open]')?.close()");
      }
    }
    }
    }else if(lane==='crests'){
    // Real uploaded club SVGs must load in both standings presentations.
    // Coverage is canonical data, not a permanent assumption that every league has missing crests.
    const crestManifest=JSON.parse(await readFile(join(root,'competitions/_shared/manifest.json'),'utf8'));
    for(const width of [1440,390]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
      for(const country of ['DE','BR','PT']){
        // The first-paint skeleton has separate canonical crest hosts.
        // Assert both hydrated projections, independently of the decorative skeleton.
        // Public entrants are intentionally unavailable until confirmed by
        // Admin; crest rendering requires explicit fictional DEV identities.
        await visitUnknownStandings('/competitions/'+country.toLowerCase()+'-1/standings','dark');
        const selector='[data-club-crest="'+country+'-1"]';
        const crestDivision=crestManifest.divisions.find(d=>d.id===country+'-1');
        assert.equal(crestDivision?.clubs.length,16,'Canonical first-division crest fixture');
        const expectedCrests=Object.fromEntries(crestDivision.clubs.map(c=>{
          const id=c.countryId+'-'+c.clubId;
          return [id,crestManifest.clubCrests[id]||null];
        }));
        const expectedMissing=Object.values(expectedCrests).filter(path=>path===null).length*2;
        await wait("(()=>{const hosts=[...document.querySelectorAll('.app-world-standings [data-club-crest]')],expected="+JSON.stringify(expectedCrests)+";return hosts.length===32&&hosts.every(h=>Object.hasOwn(expected,h.dataset.clubCrest)&&(!expected[h.dataset.clubCrest]||(h.dataset.clubCrestLoaded==='true'&&h.querySelector('img')?.naturalWidth>0)))})()");
        await wait("(()=>{const hosts=[...document.querySelectorAll("+JSON.stringify('.app-world-standings '+selector)+")];return hosts.length===2&&hosts.every(n=>n.dataset.clubCrestLoaded==='true'&&n.querySelector('img')?.naturalWidth>0)})()");
        // Preserve the strict rendering assertion below, but sample it only
        // after the responsive projection and its loaded SVG are actually visible.
        await wait("(()=>{const hosts=[...document.querySelectorAll("+JSON.stringify('.app-world-standings '+selector)+")].filter(n=>n.getClientRects().length);return hosts.length===1&&hosts.every(n=>{const i=n.querySelector('img');if(!i)return false;const r=i.getBoundingClientRect();return i.complete&&i.naturalWidth>0&&r.width>0&&r.height>0&&getComputedStyle(i).visibility==='visible'})})()");
        const state=await run("(()=>{const hosts=[...document.querySelectorAll("+JSON.stringify('.app-world-standings '+selector)+")],visible=hosts.filter(n=>n.getClientRects().length),all=[...document.querySelectorAll('.app-world-standings [data-club-crest]')],expected="+JSON.stringify(expectedCrests)+",missing=all.filter(n=>Object.hasOwn(expected,n.dataset.clubCrest)&&expected[n.dataset.clubCrest]===null);return {hosts:hosts.length,visible:visible.length,images:visible.every(n=>{const i=n.querySelector('img'),b=i.getBoundingClientRect();return i.complete&&i.naturalWidth>0&&b.width>0&&b.height>0&&getComputedStyle(i).visibility==='visible'}),allHosts:all.length,identity:Object.keys(expected).every(id=>all.filter(h=>h.dataset.clubCrest===id).length===2),known:all.filter(h=>expected[h.dataset.clubCrest]).every(h=>{const i=h.querySelector('img');return h.dataset.clubCrestLoaded==='true'&&i?.naturalWidth>0&&i.getAttribute('src')==='/'+expected[h.dataset.clubCrest]}),missing:missing.length,fallback:missing.every(n=>!n.querySelector('img')&&n.dataset.clubCrestLoaded!=='true')}})()");
        const geometry=await run("(()=>{const h=[...document.querySelectorAll("+JSON.stringify('.app-world-standings '+selector)+")].find(n=>n.getClientRects().length),b=h.getBoundingClientRect(),r=h.closest('tr,summary').getBoundingClientRect();return {width:b.width,height:b.height,row:r.height,overflow:document.documentElement.scrollWidth>innerWidth}})()");
        assert.equal(geometry.width,width<620?40:48,'Crest slot width');
        assert.equal(geometry.height,width<620?40:48,'Crest slot height');
        assert.ok(geometry.row>=(width<620?64:68)&&!geometry.overflow,'Roomy standings without page overflow: '+JSON.stringify(geometry));
        await snap('CLUB-CRESTS '+country+' '+width,width,900);
        assert.ok(state.hosts===2&&state.visible===1&&state.images&&state.allHosts===32&&state.identity&&state.known&&state.missing===expectedMissing&&state.fallback,'Club crest desktop/mobile load and placeholder: '+country+' '+width+' '+JSON.stringify(state));
      }
    }
    // UI-409: known slow SVGs must keep reserved slots blank while pending and after load.
    const loadingObserver=await cmd('Page.addScriptToEvaluateOnNewDocument',{source:`window.__crestLoadingFrames=0;window.__crestPendingLeaks=[];window.__crestLoadedLeaks=[];function loadingFrame(){for(const h of document.querySelectorAll('[data-club-crest="DE-1"]')){if(!h.getClientRects().length||getComputedStyle(h).visibility==='hidden')continue;const shield=getComputedStyle(h,'::before'),border=getComputedStyle(h).borderTopWidth;if(h.dataset.clubCrestLoaded!=='true'){window.__crestLoadingFrames++;if(shield.display!=='none'||border!=='0px')window.__crestPendingLeaks.push(h.dataset.clubCrest);}else if(shield.display!=='none'||border!=='0px')window.__crestLoadedLeaks.push(h.dataset.clubCrest)}requestAnimationFrame(loadingFrame)}requestAnimationFrame(loadingFrame);`});
    const beginSlowCrest=()=>{
      assert.equal(heldCrest,null,'Previous slow SVG request must have been released');
      let release;
      const promise=new Promise(resolve=>{release=resolve});
      heldCrest={promise,release,requests:0};
    };
    const releaseSlowCrest=()=>{
      const gate=heldCrest;
      heldCrest=null;
      gate?.release();
    };
    const observeSlowCrest=async()=>{
      await wait("window.__crestLoadingFrames>0");
      assert.ok(heldCrest?.requests>0,'Slow SVG must reach the held HTTP response');
      assert.deepEqual(await run('window.__crestPendingLeaks'),[],'Known SVG must never show a pending shield');
    };
    const loadedCrests="[...document.querySelectorAll('.app-world-standings [data-club-crest=\"DE-1\"]')].length===2&&[...document.querySelectorAll('.app-world-standings [data-club-crest=\"DE-1\"]')].every(h=>h.dataset.clubCrestLoaded==='true')";
    await cmd('Network.enable');
    await cmd('Network.setCacheDisabled',{cacheDisabled:true});
    try{
      for(const width of [1440,390])for(const theme of ['dark','light']){
        await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
        await run("localStorage.setItem('football-conductor:theme',"+JSON.stringify(theme)+")");
        await visitUnknownStandings('/competitions/de-1/standings',theme,beginSlowCrest);
        for(const refresh of [false,true]){
          if(refresh){
            await run('window.__crestBeforeReload=true');
            beginSlowCrest();
            await cmd('Page.reload',{ignoreCache:false});
            await wait("window.__crestBeforeReload!==true&&document.readyState!=='loading'&&location.pathname==='/competitions/de-1/standings'");
          }
          await observeSlowCrest();
          releaseSlowCrest();
          await wait("document.readyState==='complete'&&("+loadedCrests+")");
          // Sample after paint as well as after load: preserve all original checks.
          await run("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
          assert.ok(await run('window.__crestLoadingFrames>0'),'Slow SVG actually exercised the loading state: '+JSON.stringify({width,theme,refresh}));
          assert.deepEqual(await run('window.__crestPendingLeaks'),[],'Known SVG must never show a pending shield: '+JSON.stringify({width,theme,refresh}));
          assert.deepEqual(await run('window.__crestLoadedLeaks'),[],'Loaded SVG has no shield or border: '+JSON.stringify({width,theme,refresh}));
          assert.equal(await run("getComputedStyle(document.querySelector('.app-world-standings [data-club-crest=\"DE-2\"]'),'::before').display==='none'"),true,'Available DE-2 crest hides its placeholder');
        }
      }
    }finally{
      releaseSlowCrest();
      await cmd('Network.setCacheDisabled',{cacheDisabled:false});
      await cmd('Network.disable');
      await cmd('Page.removeScriptToEvaluateOnNewDocument',{identifier:loadingObserver.identifier});
    }
    console.log('CLUB_CREST_LOADING_PASS|slow SVG; blank reserved slot while pending, no overlay after load; first paint and warm refresh; desktop/mobile; Dark/Light');
    // Refresh must preserve the club/crest association after DEV changes the ranking.
    await cmd('Page.navigate',{url:devOrigin+'/'});
    await wait("document.readyState==='complete'&&location.origin==="+JSON.stringify(devOrigin));
    await run("sessionStorage.setItem('football-conductor:standings-dev-preview','on');sessionStorage.setItem('football-conductor:standings-dev-season','4');sessionStorage.setItem('football-conductor:standings-dev-matchdays','30')");
    const crestFrameObserver=await cmd('Page.addScriptToEvaluateOnNewDocument',{source:`window.__crestLeaks=[];function crestFrame(){if(document.documentElement?.dataset.fcDevStandingsPending==='true'){for(const i of document.querySelectorAll('.app-club-crest-image')){if(i.getClientRects().length&&getComputedStyle(i).visibility==='visible')window.__crestLeaks.push(i.parentElement.dataset.clubCrest)}}requestAnimationFrame(crestFrame)}requestAnimationFrame(crestFrame);`});
    devManifestDelay=250;
    // Promotion and relegation change the members, so names come from the displayed season.
    const seasonFourNames=country=>Object.fromEntries(previewSeasonDivision(crestManifest.divisions.find(d=>d.id===country+'-1'),4).clubs.map(c=>[c.countryId+'-'+c.clubId,c.primaryName]));
    for(const width of [1440,390]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
      for(const country of ['DE','BR','PT','IT']){
        await cmd('Page.navigate',{url:devOrigin+'/competitions/'+country.toLowerCase()+'-1?season=4&view=standings'});
        for(const refresh of [false,true]){
          if(refresh){await run('window.__crestBeforeReload=true');await cmd('Page.reload',{ignoreCache:false});await wait('window.__crestBeforeReload!==true');}
          await wait("document.readyState==='complete'&&location.pathname==='/competitions/"+country.toLowerCase()+"-1/standings'");
          await wait("document.documentElement.dataset.fcDevStandingsPending!=='true'&&document.querySelector('.app-world-standing-table tbody tr td')?.textContent==='1'&&!!window.fcClubCrests&&[...document.querySelectorAll('#competition-panel-standings [data-club-crest]')].filter(h=>Object.hasOwn(window.fcClubCrests,h.dataset.clubCrest)).every(h=>h.dataset.clubCrestLoaded==='true')");
          assert.deepEqual(await run('window.__crestLeaks'),[],'No crest paints while DEV standings are hidden for refresh');
          const association=await run(`(()=>{const clubs=new Map(Object.entries(${JSON.stringify(seasonFourNames(country))}));return [...document.querySelectorAll('#competition-panel-standings [data-world-club]')].map(row=>{const h=row.querySelector('[data-club-crest]'),img=h?.querySelector('img'),name=row.querySelector('.app-world-club-name,.app-world-mobile-club-name')?.textContent,b=h.getBoundingClientRect(),i=img?.getBoundingClientRect(),visible=row.getClientRects().length>0;return {id:row.dataset.worldClub,host:h.dataset.clubCrest,name,expected:clubs.get(row.dataset.worldClub),src:img?.getAttribute('src')||null,expectedSrc:window.fcClubCrests[row.dataset.worldClub]?'/'+window.fcClubCrests[row.dataset.worldClub]:null,inside:!visible||!i||(i.top>=b.top-1&&i.bottom<=b.bottom+1&&i.left>=b.left-1&&i.right<=b.right+1)}})})()`);
          assert.equal(association.length,32,'Both standings projections have all club identities');
          assert.ok(association.every(r=>r.id===r.host&&r.name===r.expected&&r.src===r.expectedSrc&&r.inside),'Crest association after refresh: '+JSON.stringify({country,width,refresh,association}));
          if(refresh)await snap('CLUB-CRESTS REFRESH '+country+' '+width,width,900);
        }
      }
    }
    devManifestDelay=0;
    await cmd('Page.removeScriptToEvaluateOnNewDocument',{identifier:crestFrameObserver.identifier});
    console.log('CLUB_CREST_REFRESH_PASS|DE BR PT IT; desktop/mobile; canonical names, IDs, asset paths and image bounds after warm refresh');
    // PT-1 has a real supplied crest and appears in this deterministic archive.
    await cmd('Page.navigate',{url:devOrigin+'/'});
    await wait('document.readyState===\'complete\'&&location.origin==='+JSON.stringify(devOrigin));
    await run("sessionStorage.setItem('football-conductor:standings-dev-preview','on');sessionStorage.setItem('football-conductor:standings-dev-season','4');sessionStorage.setItem('football-conductor:standings-dev-matchdays','30')");
    await cmd('Page.navigate',{url:devOrigin+'/competitions/pt-1/fixtures?season=4&matchday=1'});
    // An SVG can finish loading before the Fixtures view finishes hydration.
    // The first-paint skeleton reserves sixteen slots while the actual rows
    // remain hidden: naturalWidth alone does not certify visible geometry.
    await wait("location.pathname==='/competitions/pt-1/fixtures'&&!!document.querySelector('#app-fixtures-list [data-club-crest=\"PT-1\"][data-club-crest-loaded=\"true\"] img')?.naturalWidth");
    for(const width of [1440,390,320]){
      await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<620});
      const expected=width<=360?24:width<=420?30:width<=620?36:64;
      await wait("(()=>{const list=document.getElementById('app-fixtures-list');if(!list||getComputedStyle(list).visibility!=='visible')return false;const hosts=[...list.querySelectorAll('[data-club-crest]')];return hosts.length===16&&hosts.every(h=>{const r=h.getBoundingClientRect();return r.width==="+expected+"&&r.height==="+expected+"})})()");
      const sizes=await run("[...document.querySelectorAll('#app-fixtures-list [data-club-crest]')].map(h=>({w:h.getBoundingClientRect().width,h:h.getBoundingClientRect().height}))");
      assert.ok(sizes.length===16&&sizes.every(b=>b.w===expected&&b.h===expected),'Fixture crests match the approved mobile card sizes: '+JSON.stringify({width,expected,sizes}));
      assert.equal(await run("document.documentElement.scrollWidth>innerWidth"),false,'No page overflow from large fixture crests');
      await snap('CLUB-CRESTS FIXTURES '+width,width,900);
    }
    await run("window.fcCompetitionRoute.set({view:'stats'})");
    await wait("document.querySelectorAll('#fc-dev-stats .fc-dev-stats-nav button:enabled').length===3&&document.querySelector('#competition-panel-stats')?.getAttribute('aria-busy')==='false'");
    await run("document.querySelectorAll('#fc-dev-stats .fc-dev-stats-nav button')[1].click()");
    await wait("!!document.querySelector('#fc-dev-stats .fc-dev-stats-expand')");
    await run("document.querySelector('#fc-dev-stats .fc-dev-stats-expand').click()");
    await wait("!!document.querySelector('dialog[open] [data-club-crest=\"PT-1\"][data-club-crest-loaded=\"true\"] img')?.naturalWidth");
    await run("document.querySelector('dialog[open]').close();window.fcCompetitionRoute.set({view:'history'})");
    await wait("!!document.querySelector('#competition-panel-history [data-club-crest=\"PT-1\"][data-club-crest-loaded=\"true\"] img')?.naturalWidth");
    // A failed image returns to the fallback and does not leave a broken-image icon.
    await run("const host=document.querySelector('#competition-panel-history [data-club-crest=\"PT-1\"]');host.querySelector('img').src='/assets/clubs/PT/999/crest.svg'");
    await wait("(()=>{const n=document.querySelector('#competition-panel-history [data-club-crest=\"PT-1\"]');return !n.querySelector('img')&&n.dataset.clubCrestLoaded!=='true'})()");
    console.log('CLUB_CRESTS_BROWSER_PASS|BR-1 DE-1 PT-1; desktop/mobile; fixtures; Stats dialog; History; missing/error fallback');
    }else throw Error('Unknown Theme lane '+lane);
    signal.throwIfAborted();
    return {lane,checks,screenshots};
  }finally{
    signal.removeEventListener("abort",abort);
    abort();
    await Promise.all([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>devServer.close(resolve))]);
    for(let i=0;i<30&&proc.exitCode===null&&proc.signalCode===null;i++)await delay(100);
    if(proc.exitCode===null&&proc.signalCode===null)proc.kill("SIGKILL");
    try{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}catch{}
  }
}
test("UI-THEME Chrome render matrix 1440/390/320 Dark/Light (no deploy)",{timeout:300000},async t=>{
  const profile=createChromeProfile('site-theme-chrome');
  const browser=chrome(),results=[],failures=[];
  let next=0;
  // The first Debug data request builds the whole match corpus synchronously and
  // caches it. Build it here, so no lane spends its 10s readiness budget on it.
  embedCanonicalDebugDataset(await readFile(join(root,"tools/dev-standings-preview-data.mjs")),root);
  // Three independent Chrome sessions at most, within one shared
  // 300s deadline (margin for slow CI runners). Start measured long groups first, with independent viewport partitions; no per-lane
  // timeout reset. The final History marker is gated on both branches and all 157 PNGs.
  const worker=async()=>{
    while(!t.signal.aborted&&next<THEME_LANES.length){
      const lane=THEME_LANES[next++];
      try{results.push(await profile.measure('lane:'+lane,()=>runThemeLane(lane,browser,profile,t.signal)))}
      catch(error){failures.push(new Error('Theme lane '+lane+' failed',{cause:error}));}
    }
  };
  try{
    await Promise.all([worker(),worker(),worker()]);
    t.signal.throwIfAborted();
    if(failures.length)throw new AggregateError(failures,'Theme browser matrix failed');
    assert.deepEqual(results.map(r=>r.lane).sort(),[...THEME_LANES].sort());
    const checks=results.flatMap(r=>r.checks).sort();
    assert.deepEqual(checks,['desktop/dark','desktop/light','iPhone/dark','iPhone/light','mobile/dark','mobile/light'].sort());
    const screenshots=results.reduce((n,r)=>n+r.screenshots,0);
    assert.equal(screenshots,157,'Preserve every baseline PNG screenshot');
    for(const result of results)assert.equal(result.screenshots,THEME_PNGS[result.lane],result.lane+' exact baseline PNG count');
    assert.equal(results.filter(r=>r.lane.startsWith('history-layout-')).reduce((n,r)=>n+r.screenshots,0),14,'All History layout screenshots');
    console.log('HISTORY_BROWSER_PASS|16 divisions; archive and records; 5 viewport widths; Dark/Light; 5 locales; season links to Standings; debug OFF/ON');
    console.log("Browser QA PASS: "+checks.join(", ")+"; "+screenshots+" real Chrome PNG screenshots; theme, contrast, search, standings, tooltip CSS and persistence checked.");
  }finally{
    profile.emit({lanes:results.map(r=>({name:r.lane,pngScreenshots:r.screenshots})),failedLanes:failures.length});
  }
});
