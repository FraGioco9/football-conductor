// SB-23 / #956: permanent offline desktop regression of the competition scoreboard.
// Run against current checked-out source and canonical assets; optional SHA-256 pin for a design review.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const source=new URL('../docs/matches/scoreboard-pilot-v1.html',import.meta.url);
const registrySource=new URL('../data/competition-identities.json',import.meta.url);
const assetsRoot=new URL('../assets/competitions/',import.meta.url);
const expectedIds=['int-1','int-2','IT-1','IT-2','ENG-1','ENG-2','ES-1','ES-2','DE-1','DE-2','FR-1','FR-2','PT-1','PT-2','NL-1','NL-2','BR-1','BR-2'];
const requiredScenarios=['pending','scheduled','prematch','first','firstAdded','ht','live','liveAgg','partial','added','end90','et1','etHT','et2','endET','pen','ft','agg','aet','ftpen','postponed','cancelled','suspended','unavailable','kitTwo','kitThree','kitStripes','kitContrast','stress'];
const svgPrefix='data:image/svg+xml;charset=utf-8,';
const gitBlob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
function canonicalCollection(bytes){
 const registry=JSON.parse(readFileSync(registrySource,'utf8')).competitions;
 assert.deepEqual(registry.map(p=>p.id).sort(),[...expectedIds].sort(),'canonical competition coverage');
 // The offline gallery embeds its collection as JSON; no execution of source is needed here.
 const match=bytes.toString('utf8').match(/^const PILOTS=(.+);$/m);
 assert.ok(match,'standalone collection JSON missing');
 const rows=JSON.parse(match[1]);
 assert.deepEqual(rows.map(p=>p.id).sort(),[...expectedIds].sort(),'embedded identity coverage');
 const expected=[];
 for(const p of rows){
  const c=registry.find(x=>x.id===p.id);
  assert.equal(p.name,c.name,p.id+' name');
  assert.equal(p.light,c.primaryLight,p.id+' light palette');
  assert.equal(p.dark,c.primaryDark,p.id+' dark palette');
  for(const theme of ['light','dark']){
   const asset=p.logos[theme],filename='compact'+(theme==='dark'?'-dark':'')+'.svg';
   const canonical=readFileSync(new URL(p.id+'/'+filename,assetsRoot));
   assert.ok(asset.uri.startsWith(svgPrefix),p.id+' '+theme+' SVG URI');
   assert.deepEqual(Buffer.from(decodeURIComponent(asset.uri.slice(svgPrefix.length)),'utf8'),canonical,p.id+' '+theme+' canonical SVG bytes');
   assert.equal(asset.sha,gitBlob(canonical),p.id+' '+theme+' Git blob');
   expected.push({id:p.id,name:p.name,theme,color:p[theme],uri:asset.uri});
  }
 }
 return expected;
}
const dir='general-browser-artifacts/sb23';
const near=(a,b,t=.8)=>Math.abs(a-b)<=t;
async function snapshot(page){
 return page.evaluate(()=>{
  const rect=n=>{if(!n)return null;const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
  const fits=n=>!n||n.scrollWidth<=n.clientWidth+1;
  // The added-time badge is an intentional absolute sibling-like extension.
  // scrollWidth on its parent includes that extension, not just clock text.
  const clockTextRect=n=>{const range=document.createRange(),text=[...n.childNodes].find(x=>x.nodeType===Node.TEXT_NODE);if(!text)return null;range.selectNodeContents(text);const r=range.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
  return [...document.querySelectorAll('.scoreboard')].map(b=>{
   const row=b.querySelector('.main-row'),logo=b.querySelector('.logo img'),clock=b.querySelector('.status'),score=b.querySelector('.score'),context=b.querySelector('.context'),banner=b.querySelector('.event-banner');
   const team=t=>{const ab=t.querySelector('.abbr'),subs=t.querySelector('.subs'),stripe=t.querySelector('.kit-stripe'),css=stripe&&getComputedStyle(stripe);return {r:rect(t),abbr:rect(ab),labelFits:fits(ab),marks:[...subs.children].map(rect),used:subs.querySelectorAll('.sub.used').length,stripe:rect(stripe),borderless:!css||(css.borderTopWidth==='0px'&&css.outlineWidth==='0px'&&css.boxShadow==='none'&&css.borderTopLeftRadius==='2px'),arrows:subs.querySelectorAll('svg').length,hasSubs:t.classList.contains('has-subs')};};
   return {id:b.getAttribute('aria-label'),row:rect(row),stage:rect(b.closest('.stage')),logo:rect(logo),decoded:logo.complete&&logo.naturalWidth===100&&logo.naturalHeight===100&&logo.src.startsWith('data:image/svg+xml'),clock:rect(clock),clockText:clockTextRect(clock),added:rect(clock.querySelector('.added-time')),addedFits:fits(clock.querySelector('.added-time')),score:rect(score),digits:[...score.children].map(n=>({r:rect(n),fits:fits(n),text:n.textContent})),context:rect(context),visible:context.classList.contains('visible'),home:team(row.children[0]),away:team(row.children[2]),redHome:[...b.querySelectorAll('.cards-home .red')].map(rect),redAway:[...b.querySelectorAll('.cards-away .red')].map(rect),banner:rect(banner),bannerClass:banner?.className,bannerFits:!banner||banner.scrollHeight<=banner.clientHeight+1,playerFits:fits(banner?.querySelector('.event-player')),lines:banner?[...banner.querySelectorAll('.event-line')].map(n=>({r:rect(n),icon:rect(n.querySelector('svg')),name:rect(n.querySelector('.event-name')),fits:fits(n.querySelector('.event-name'))})):[]};
  });
 });
}
async function set(page,id,value){
 await page.evaluate(([id,value])=>{const n=document.getElementById(id);n.value=value;n.dispatchEvent(new Event('change',{bubbles:true}));},[id,value]);
}
async function ready(page){await page.evaluate(async()=>{await Promise.all([...document.querySelectorAll('.logo img')].map(i=>i.decode()));await document.fonts.ready;});}
export async function verifyScoreboardSB23(browser){
 const bytes=readFileSync(source),hash=createHash('sha256').update(bytes).digest('hex'),blob=gitBlob(bytes);
 const pin=process.env.SB23_EXPECTED_HTML_SHA256;
 if(pin!==undefined){
  assert.match(pin,/^[a-f0-9]{64}$/,'optional SB-23 SHA-256 pin format');
  assert.equal(hash,pin,'explicit design-review SHA-256');
 }
 const expected=canonicalCollection(bytes);
 mkdirSync(dir,{recursive:true});
 const report={head:process.env.EXPECTED_SHA||null,htmlSha256:hash,expectedHtmlSha256:pin??null,gitBlob:blob,bytes:bytes.length,canonicalAssets:expected.length,browser:browser.version(),desktopCases:0,eventCases:0,filterCases:0,checks:0,failures:[],screenshots:[]};
 const check=(ok,label,details={})=>{report.checks++;if(!ok)report.failures.push({label,...details});};
 async function shot(page,name,locator){
  const path=join(dir,name+'.png');const png=locator?await locator.screenshot({path,animations:'disabled'}):await page.screenshot({path,fullPage:true,animations:'disabled'});
  report.screenshots.push(path);return png;
 }
 // Encode a few actual rendered screenshots in CI logs for readback without changing
 // the global workflow or its existing failure-only artifact policy.
 function logImage(name,png){const s=png.toString('base64');for(let i=0;i<s.length;i+=6000)console.log('SB23_IMAGE '+name+' '+(i/6000)+' '+s.slice(i,i+6000));}
 function verify(b,tag,long){
  const d={case:tag,id:b.id},s=b.row.w/254;
  check(b.decoded,'official SVG decoded',d);
  check(near(b.row.h,48*s)&&near(b.score.w,90*s)&&near(b.home.r.w,82*s)&&near(b.away.r.w,82*s),'core geometry',d);
  check(near(b.logo.w,44*s)&&near(b.logo.h,44*s),'logo size',d);
  check(near(b.clock.w,112*s)&&near(b.clock.h,24*s),'clock geometry',d);
  check(!!b.clockText&&b.clockText.x>=b.clock.x+9*s-.8&&b.clockText.right<=b.clock.right-9*s+.8&&b.clockText.y>=b.clock.y-.8&&b.clockText.bottom<=b.clock.bottom+.8,'clock text fit',d);
  const addedExpected=tag.includes('/firstAdded/')||tag.includes('/added/');
  check(!!b.added===addedExpected,'announced time presence',d);
  if(b.added){
   check(near(b.added.x-b.clock.right,3*s)&&near(b.added.y,b.clock.y)&&near(b.added.h,b.clock.h)&&b.added.w>=30*s-.8,'announced time independent geometry',d);
   check(b.addedFits&&b.added.right<=b.stage.right+.8,'announced time fit',d);
  }
  check(near(b.score.x+b.score.w/2,b.clock.x+b.clock.w/2),'clock centered',d);
  check(b.logo.x>=b.stage.x-.8&&b.row.right<=b.stage.right+.8,'stage containment',d);
  if(b.visible)check(b.context.right<=b.stage.right+.8&&b.context.x>=b.row.right,'context containment',d);
  for(const [side,t] of [['home',b.home],['away',b.away]]){
   const q={...d,side};
   check(t.arrows===0,'no permanent arrows',q);
   check(near(t.abbr.y+t.abbr.h/2,t.r.y+t.r.h/2-(t.hasSubs?3*s:0)),'dynamic vertical alignment C',q);
   if(!long)check(t.labelFits,'normal abbreviation fits',q);
   if(t.stripe){
    check(near(t.stripe.w,8*s)&&near(t.stripe.h,38*s),'kit size',q);
    check(near(t.stripe.y-t.r.y,5*s)&&near(t.r.bottom-t.stripe.bottom,5*s),'kit vertical inset',q);
    check(near(side==='home'?t.stripe.x-t.r.x:t.r.right-t.stripe.right,5*s),'kit lateral inset',q);
    check(t.borderless,'kit borderless',q);
    check(side==='home'?t.abbr.x>=t.stripe.right-.8:t.abbr.right<=t.stripe.x+.8,'label clear of kit',q);
   }
   for(const mark of t.marks){
    check(near(mark.w,8*s)&&near(mark.h,3*s),'substitution segment geometry',q);
    check(mark.x>=t.r.x-.8&&mark.right<=t.r.right+.8,'segment fits team',q);
    if(t.stripe)check(side==='home'?mark.x>=t.stripe.right-.8:mark.right<=t.stripe.x+.8,'segment clear of kit',q);
   }
  }
  for(const card of [...b.redHome,...b.redAway])check(near(card.w,12*s)&&near(card.h,20*s)&&near(b.row.y-card.y,13*s),'rear-layer card',d);
  check(b.digits.every(x=>x.fits),'score glyph fits',d);
 }
 try{
  for(const width of [1440,1024]){
   const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage(),errors=[],remote=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('request',req=>{if(/^https?:/i.test(req.url()))remote.push(req.url());});
   await context.route(/^https?:\/\//,r=>r.abort());
   try{
    await page.goto(source.href,{waitUntil:'load'});await ready(page);
    const ids=await page.locator('#competition option').evaluateAll(ns=>ns.map(n=>n.value)),scenarios=await page.locator('#scenario option').evaluateAll(ns=>ns.map(n=>n.value));
    check(ids[0]==='all'&&ids.length===expectedIds.length+1&&JSON.stringify(ids.slice(1).sort())===JSON.stringify([...expectedIds].sort()),'identity coverage',{width});
    check(new Set(scenarios).size===scenarios.length&&requiredScenarios.every(s=>scenarios.includes(s)),'required scenario coverage (additional scenarios allowed)',{width});
    const painted=await page.locator('.scoreboard').evaluateAll(ns=>ns.map(n=>({label:n.getAttribute('aria-label'),color:n.style.getPropertyValue('--brand'),uri:n.querySelector('.logo img').getAttribute('src')})));
    check(painted.length===expected.length&&expected.every(e=>painted.some(b=>b.label===e.name+' fictional scoreboard, '+e.theme+' theme'&&b.color===e.color&&b.uri===e.uri)),'rendered canonical assets and palettes',{width});
    for(const long of [false,true]){
     await set(page,'names',long?'long':'short');
     for(const scenario of scenarios){
      await set(page,'scenario',scenario);await ready(page);const boards=await snapshot(page);
      check(boards.length===expected.length,'full collection',{width,scenario,long});
      for(const b of boards){report.desktopCases++;verify(b,width+'/'+scenario+'/'+(long?'long':'short'),long);}
     }
    }
    for(const id of ids.slice(1))for(const theme of ['light','dark','both']){
     await set(page,'competition',id);await set(page,'theme',theme);report.filterCases++;
     check(await page.locator('.scoreboard').count()===(theme==='both'?2:1),'filtered board count',{width,id,theme});
     check(await page.locator('.theme-line').evaluateAll((ns,id)=>ns.every(n=>n.textContent.includes(id)),id),'filtered identity',{width,id,theme});
    }
    await set(page,'competition','all');await set(page,'theme','both');await set(page,'names','short');
    for(const scenario of ['live','stress','kitThree','kitContrast','firstAdded','added']){
     await set(page,'scenario',scenario);await ready(page);
     await shot(page,width+'-'+scenario);
    }
    await set(page,'scenario','live');await page.evaluate(()=>window.__sb23boards=[...document.querySelectorAll('.scoreboard')]);
    for(const event of ['goal','red','sub']){
     await page.locator('#demo-'+event).click();const bs=await snapshot(page);
     check(await page.evaluate(()=>[...document.querySelectorAll('.scoreboard')].every((b,i)=>b===window.__sb23boards[i])),'stable nodes',{width,event});
     for(const b of bs){
      report.eventCases++;const tag={width,event,id:b.id},s=b.row.w/254;
      check(!!b.banner,'event rendered',tag);if(!b.banner)continue;
      check(near(b.banner.w,180*s)&&near(b.banner.h,44*s),'banner geometry',tag);
      check(near(b.banner.y-b.clock.bottom,6*s),'banner clock gap',tag);
      check(event==='red'?near(b.banner.right,b.row.right):near(b.banner.x,b.row.x),'team anchor',tag);
      check(b.banner.bottom<=b.stage.bottom+.8&&b.bannerFits&&b.playerFits,'banner content fit',tag);
      if(event==='sub'){
       check(b.lines.length===2,'two sub lines',tag);
       if(b.lines.length===2){const [a,z]=b.lines;check(near(a.icon.x,z.icon.x)&&near(a.name.x,z.name.x),'matching columns',tag);check(near(a.icon.y+a.icon.h/2,a.r.y+a.r.h/2)&&near(z.icon.y+z.icon.h/2,z.r.y+z.r.h/2),'centered arrows',tag);check(a.fits&&z.fits,'names fit',tag);}
      }else check(b.lines.length===0,'no arrows in other events',tag);
     }
     await shot(page,width+'-event-'+event);
     if(width===1440){const png=await shot(page,'sample-'+event,page.locator('.stage').first());logImage(event,png);}
    }
    check(errors.length===0,'no JS exceptions',{width,errors});check(remote.length===0,'no external requests',{width,remote});
    if(width===1440){
     await set(page,'competition','DE-2');await set(page,'theme','light');await set(page,'scenario','stress');await ready(page);
     logImage('stress-DE-2',await shot(page,'sample-stress-DE-2',page.locator('.stage').first()));
     for(const scenario of ['firstAdded','added']){await set(page,'scenario',scenario);await ready(page);logImage(scenario,await shot(page,'sample-'+scenario,page.locator('.stage').first()));}
    }
   }finally{await context.close();}
  }
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'no-preference',serviceWorkers:'block'}),page=await context.newPage();
  try{
   await page.goto(source.href,{waitUntil:'load'});await set(page,'competition','int-1');await set(page,'theme','both');await ready(page);
   for(const kind of ['goal','red','sub']){
    await page.locator('#demo-'+kind).click();await page.locator('.event-banner').first().waitFor({state:'attached'});
    check(await page.locator('.event-banner').count()===2,'animated event present',{kind});
    await page.waitForFunction(()=>document.querySelectorAll('.event-banner').length===0,null,{timeout:5000});
    check(await page.locator('.event-banner').count()===0,'animated banner removed',{kind});
   }
  }finally{await context.close();}
 }catch(error){report.failures.push({label:'execution error',message:String(error),stack:error.stack});}
 finally{
  report.passed=report.failures.length===0;
  writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log('SB23_REPORT '+JSON.stringify({...report,failures:report.failures.slice(0,20),failureCount:report.failures.length,failureGroups:Object.fromEntries([...new Set(report.failures.map(x=>x.label))].map(label=>[label,report.failures.filter(x=>x.label===label).length]))}));
 }
 assert.equal(report.passed,true,'SB-23 dedicated desktop audit; see report and artifacts');
 return report;
}
