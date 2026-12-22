// #577 — Real Chromium / WebKit computed first-paint QA on the shared match shell.
// The HTML response uses the production parser-time renderer with a verified
// synthetic match identity; no real-world match data, remote DB or deploy.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {applyPublishedMatchFirstPaint,applyPublishedMatchDocument} from '../tools/match-first-paint.mjs';

const shell=readFileSync(new URL('../matches/_shared/index.html',import.meta.url),'utf8');
const manifestClubs=JSON.parse(readFileSync(new URL('../clubs/_shared/manifest.json',import.meta.url),'utf8')).clubs;
const officialClub=id=>{
 const [countryId,clubId]=id.split('-');return manifestClubs.find(c=>c.countryId===countryId&&c.clubId===Number(clubId));
};
const match={schemaVersion:1,providerId:'authoritative-world',matchId:'123',
 season:1,competitionId:'IT-1',stageId:'league',round:1,day:1,
 provenance:{kind:'authoritative'}};
const decorated=applyPublishedMatchFirstPaint(shell,match,'123');
assert.ok(decorated.includes('data-fc-match-first-paint'));
assert.ok(decorated.indexOf('data-fc-match-first-paint')<decorated.indexOf('</head>'));
assert.ok(!shell.includes('data-fc-match-first-paint'));
const cases=[{width:1440,expectedWidth:254},{width:900,expectedWidth:254},{width:390,expectedWidth:254},{width:320,expectedWidth:204}];
const engines={chromium,webkit};

const matchURL='http://app.localhost:2000/matches/123';
const linkMatrix=[];
const linkGeometry=page=>page.locator('[data-match-home-name], [data-match-away-name]').evaluateAll(nodes=>nodes.map(el=>{
 const rect=node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};};
 const slot=el.parentElement,css=getComputedStyle(el),scoreboard=el.closest('.app-match-scoreboard');
 const matrix=new DOMMatrixReadOnly(getComputedStyle(scoreboard).transform);
 const range=document.createRange();range.selectNodeContents(el);
 const r=range.getBoundingClientRect();
 return {href:new URL(el.href).pathname,target:el.target,rel:el.rel,label:el.getAttribute('aria-label'),
  text:el.textContent,rect:rect(el),slot:rect(slot),logicalSlot:slot.offsetHeight,logicalLink:el.offsetHeight,
  scaleX:matrix.a,scaleY:matrix.d,range:{x:r.x,y:r.y,w:r.width,h:r.height},
  client:el.clientWidth,scroll:el.scrollWidth,overflow:css.overflow,ellipsis:css.textOverflow,clip:css.clipPath,
  line:parseFloat(css.lineHeight),paddingStart:parseFloat(css.paddingBlockStart),paddingEnd:parseFloat(css.paddingBlockEnd),
  decoration:css.textDecorationLine,thickness:css.textDecorationThickness,underlineOffset:css.textUnderlineOffset,
  focus:el.matches(':focus-visible'),outline:css.outlineStyle,outlineWidth:css.outlineWidth,outlineOffset:css.outlineOffset};
}));
const near=(a,b)=>Math.abs(a-b)<=0.5;
const sameRect=(a,b)=>['x','y','w','h'].every(k=>near(a[k],b[k]));
const slotShot=(page,m)=>page.screenshot({clip:{x:Math.floor(m.slot.x),y:Math.floor(m.slot.y),
 width:Math.ceil(m.slot.w),height:Math.ceil(m.slot.h)},animations:'disabled'});
// Decode actual screenshots using the browser's image decoder; no dependency or network access.
async function paintDelta(page,before,after){
 return page.evaluate(async ({before,after})=>{
  const raster=async encoded=>{
   const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
   const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
   const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();
   return {w:canvas.width,h:canvas.height,pixels:ctx.getImageData(0,0,canvas.width,canvas.height).data};
  };
  const a=await raster(before),b=await raster(after);
  if(a.w!==b.w||a.h!==b.h)throw Error('Screenshot dimensions changed');
  const rows=[];let total=0;
  for(let y=0;y<a.h;y++){let changed=0;for(let x=0;x<a.w;x++){
   const k=(y*a.w+x)*4;
   if(Math.abs(a.pixels[k]-b.pixels[k])+Math.abs(a.pixels[k+1]-b.pixels[k+1])+Math.abs(a.pixels[k+2]-b.pixels[k+2])>30)changed++;
  }if(changed){rows.push(y);total+=changed;}}
  return {rows,total,height:a.h};
 },{before:before.toString('base64'),after:after.toString('base64')});
}
async function assertMatchLinkContract(page,ctx,{engine,theme,kind}){
 await page.evaluate(()=>document.fonts.ready);
 await page.mouse.move(1,1);
 const links=page.locator('[data-match-home-name], [data-match-away-name]');
 const before=await linkGeometry(page);
 assert.equal(before.length,2);
 assert.deepEqual(before.map(m=>m.href),['/clubs/it/1/overview','/clubs/it/2/overview']);
 for(let i=0;i<before.length;i++){
  const m=before[i],link=links.nth(i),label=JSON.stringify({engine,theme,kind,index:i,m});
  assert.equal(m.target,'_blank',label);
  assert.ok(m.rel.split(/\s+/).includes('noopener')&&m.rel.split(/\s+/).includes('noreferrer')&&m.label,label);
  assert.ok(m.scaleX>0&&near(m.scaleX,m.scaleY),label);
  assert.equal(m.logicalSlot,48,label);assert.equal(m.logicalLink,32,label);
  assert.ok(near(m.slot.h,48*m.scaleY)&&near(m.rect.h,32*m.scaleY),label);
  assert.equal(m.line,24,label);assert.equal(m.paddingStart,4,label);assert.equal(m.paddingEnd,4,label);
  assert.ok(m.rect.h<m.slot.h&&m.rect.w<m.slot.w&&near(m.rect.y+m.rect.h/2,m.slot.y+m.slot.h/2),label);
  assert.ok(m.rect.x>=m.slot.x&&m.rect.x+m.rect.w<=m.slot.x+m.slot.w&&m.rect.y>=m.slot.y&&m.rect.y+m.rect.h<=m.slot.y+m.slot.h,label);
  assert.ok(near(m.slot.y+m.slot.h-(m.rect.y+m.rect.h),8*m.scaleY),label);
  assert.equal(m.overflow,'hidden',label);assert.equal(m.ellipsis,'ellipsis',label);
  assert.match(m.clip,/^inset\(0(?:px)?(?: 0(?:px)?){0,3}\)$/,label);
  if(kind==='long')assert.ok(m.scroll>m.client&&m.range.w>m.rect.w,label);
  else assert.ok(m.scroll<=m.client+1&&Math.abs(m.range.w-m.rect.w)<=1,label);
  assert.equal(m.decoration,'none',label);
  await page.mouse.move(1,1);
  const a=await slotShot(page,m);
  await link.hover();
  const hover=(await linkGeometry(page))[i];
  assert.equal(hover.decoration,'underline',label);
  assert.ok(hover.thickness==='.1em'||hover.thickness==='0.1em'||Math.abs(parseFloat(hover.thickness)-2.4)<0.15,label);
  assert.equal(hover.underlineOffset,'3px',label);
  assert.ok(sameRect(m.rect,hover.rect)&&sameRect(m.range,hover.range)&&sameRect(m.slot,hover.slot),label);
  const delta=await paintDelta(page,a,await slotShot(page,m));
  assert.ok(delta.total>=8&&delta.rows.length<=5&&delta.rows.every(y=>y>=delta.height*.55&&y<delta.height-1),JSON.stringify({label,delta}));
  // Four mandatory blank margins, including the fractional left-edge witnesses.
  const cx=Math.round(m.rect.x+m.rect.w/2),cy=Math.round(m.rect.y+m.rect.h/2);
  const points=[{x:m.slot.x+1,y:cy},{x:m.slot.x+m.slot.w-1,y:cy},
   {x:cx,y:Math.ceil(m.slot.y)+1},{x:cx,y:Math.floor(m.slot.y+m.slot.h)-1}];
  const strictOutside=point=>point.x<m.rect.x||point.x>m.rect.x+m.rect.w||point.y<m.rect.y||point.y>m.rect.y+m.rect.h;
  assert.ok(points.every(strictOutside),label+' four mandatory blank margin witnesses');
  // The original fixed offset is also tested where it is genuinely outside.
  const oldPoint={x:m.slot.x+3,y:m.slot.y+m.slot.h/2};
  if(strictOutside(oldPoint))points.push(oldPoint);
  for(const point of points){
   await page.mouse.move(point.x,point.y);
   assert.equal((await linkGeometry(page))[i].decoration,'none',label);
   assert.equal(await page.evaluate(({x,y})=>Boolean(document.elementFromPoint(x,y)?.closest('.app-match-team-link')),point),false,label);
   const original=page.url(),pageCount=ctx.pages().length;let opens=0;
   const onPage=()=>opens++;
   ctx.on('page',onPage);
   try{
    await page.mouse.click(point.x,point.y);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(page.url(),original,label);assert.equal(ctx.pages().length,pageCount,label);assert.equal(opens,0,label);
   }finally{ctx.off('page',onPage);}
  }
 }
 await page.mouse.move(1,1);
 const normal=await Promise.all(before.map(m=>slotShot(page,m)));
 await page.locator('[data-match-competition-link]').focus();
 for(let i=0;i<2;i++){
  await page.keyboard.press('Tab');
  const m=(await linkGeometry(page))[i];
  assert.equal(m.focus,true,JSON.stringify({engine,theme,kind,m}));
  assert.equal(m.outline,'solid');assert.equal(m.outlineWidth,'2px');assert.equal(m.outlineOffset,'-2px');
  assert.ok((await paintDelta(page,normal[i],await slotShot(page,m))).total>0,'visible keyboard focus pixels');
 }
}
async function verifyMatchLinkMatrix(browser,engine){
 const scheduled={...match,status:'scheduled',day:16,stageId:'league',round:1,homeParticipant:{clubId:'IT-1'},awayParticipant:{clubId:'IT-2'},result:null};
 const short=applyPublishedMatchDocument(shell,scheduled,'123');
 const boot=/(<script id="fc-match-initial-data" type="application\/json">)(.*?)(<\/script>)/s;
 assert.match(short,boot);
 const long=short.replace(boot,(_,a,b,c)=>{
  const data=JSON.parse(b);
  data.context.clubs.forEach((v,i)=>{v.abbr='';v.primaryName=v.compactName=i?'Associazione Sportiva Lungonome AWAY':'Associazione Sportiva Lungonome HOME';});
  return a+JSON.stringify(data)+c;
 });
 for(const {width} of cases)for(const theme of ['dark','light'])for(const kind of ['short','long']){
  const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
  try{
   await ctx.addInitScript(mode=>localStorage.setItem('football-conductor:theme',mode),theme);
   await ctx.route('**/*',route=>new URL(route.request().url()).origin==='http://app.localhost:2000'?route.continue():route.abort());
   await ctx.route('**/api/**',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
   await ctx.route('**/matches/123',route=>route.fulfill({status:200,contentType:'text/html',body:kind==='long'?long:short}));
   await ctx.route(/\/clubs\/it\/[12]\/overview(?:\?.*)?$/,route=>route.request().isNavigationRequest()
    ?route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Navigation target</title>'}):route.fallback());
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',err=>errors.push(err.message));
   const response=await page.goto(matchURL,{waitUntil:'domcontentloaded'});
   assert.equal(response?.status(),200);
   await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='ready'&&document.querySelector('[data-match-home-name]')?.hasAttribute('href'));
   assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
   assert.equal(await page.locator('.app-match-side').count(),2);
   await assertMatchLinkContract(page,ctx,{engine,theme,kind});
   for(const [index,side] of ['home','away'].entries()){
    const pending=ctx.waitForEvent('page');
    await page.locator('[data-match-'+side+'-name]').click();
    const popup=await pending;
    await popup.waitForURL(url=>url.pathname==='/clubs/it/'+(index+1)+'/overview',{waitUntil:'commit'});
    assert.equal(page.url(),matchURL);
    await popup.close();
   }
   assert.deepEqual(errors,[]);
   linkMatrix.push({engine,width,theme,kind});
  }finally{await ctx.close();}
 }
}

let count=0;
for(const [engine,driver] of Object.entries(engines)){
 const browser=await driver.launch({headless:true});
 try{
  await verifyMatchLinkMatrix(browser,engine);
  // Dedicated statistics may include substitutes and can arrive after the score.
  const lineupScenarios=[
   {width:390,kind:'eleven',shown:true},
   {width:1440,kind:'substitutions',shown:true},
   {width:320,kind:'dismissal',shown:true},
   {width:900,kind:'extra-time',shown:true},
   {width:390,kind:'penalties',shown:true},
   {width:390,kind:'ten-starters',shown:false},
   {width:1440,kind:'twelve-starters',shown:false},
   {width:390,kind:'duplicate-id',shown:false},
   {width:1440,kind:'fallback',shown:false},
   {width:390,kind:'receipt-mismatch',shown:false},
   {width:390,kind:'unavailable',shown:false}
  ];
  for(const scenario of lineupScenarios){
   const ctx=await browser.newContext({viewport:{width:scenario.width,height:900}});
   const page=await ctx.newPage();let release;
   const gate=new Promise(resolve=>release=resolve);
   const result=scenario.kind==='penalties'
    ?{homeGoals:1,awayGoals:1,resolution:'penalties',regulation:{home:1,away:1},extraTime:{home:0,away:0},penalties:{home:4,away:3},winnerClubId:'IT-1'}
    :scenario.kind==='extra-time'
    ?{homeGoals:2,awayGoals:1,resolution:'extra-time',regulation:{home:1,away:1},extraTime:{home:1,away:0},penalties:null,winnerClubId:'IT-1'}
    :{homeGoals:2,awayGoals:1,resolution:'regulation',regulation:{home:2,away:1},extraTime:null,penalties:null,winnerClubId:'IT-1'};
   const played={...match,day:13,status:'completed',homeParticipant:{clubId:'IT-1'},awayParticipant:{clubId:'IT-2'},
    result,provenance:{kind:'authoritative',receiptHash:'a'.repeat(64)}};
   const document=applyPublishedMatchDocument(shell,played,'123');
   try{
    await page.route('**/matches/123',route=>route.fulfill({status:200,contentType:'text/html',body:document}));
    await page.route('**/api/competitions/IT-1/seasons/1',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
    await page.route('**/api/matches/123',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(played)}));
    await page.route('**/api/matches/123/stats',async route=>{
     await gate;
     if(scenario.kind==='unavailable')return route.fulfill({status:503,contentType:'application/json',body:'{}'});
     const people=Array.from({length:11},(_,i)=>({playerId:i+1,name:'Frozen Player '+(i+1),nationality:'ITA',role:i===0?'GK':'CM',started:true,minutes:scenario.kind==='dismissal'&&i===2?67:90,goals:0,assists:null,redCards:null,cleanSheets:i===0?0:null,rating:6.5}));
     if(['substitutions','twelve-starters','duplicate-id'].includes(scenario.kind)){
      people.push(...Array.from({length:3},(_,i)=>({playerId:i+12,name:'Substitute '+(i+12),nationality:'ITA',role:'CM',started:false,minutes:22,goals:0,assists:0,redCards:0,cleanSheets:null,rating:6.1})));
     }
     if(scenario.kind==='ten-starters')people[10].started=false;
     if(scenario.kind==='twelve-starters')people[11].started=true;
     if(scenario.kind==='duplicate-id')people[11].playerId=1;
     return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({schemaVersion:1,providerId:'authoritative-world',matchId:'123',season:1,competitionId:'IT-1',status:'completed',
      provenance:{kind:'authoritative',receiptHash:(scenario.kind==='receipt-mismatch'?'b':'a').repeat(64)},
      statistics:{ratingVersion:'test-rating-v1',home:{kind:scenario.kind==='fallback'?'team_fallback':'real_xi',players:scenario.kind==='fallback'?[]:people},away:{kind:'team_fallback',players:[]}}})});
    });
    await page.goto('http://app.localhost:2000/matches/123',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='ready');
    assert.equal(await page.locator('[data-match-home-score]').textContent(),String(result.homeGoals));
    assert.equal(await page.locator('.app-match-lineup-player').count(),0);
    const response=page.waitForResponse('**/api/matches/123/stats');release();await response;
    if(scenario.shown){
     await page.waitForFunction(()=>document.querySelectorAll('.app-match-lineup-player').length===11);
     assert.equal(await page.locator('.app-match-lineup-player').first().textContent(),'Frozen Player 1');
     assert.equal(await page.locator('.app-match-lineup-player').first().getAttribute('title'),'ITA');
     const names=await page.locator('.app-match-lineup-player').allTextContents();
     assert.equal(names.length,11);
     assert.ok(names.every(name=>name.startsWith('Frozen Player ')),JSON.stringify({engine,scenario,names}));
     assert.equal(await page.locator('[data-match-lineup="home"] .app-match-lineup-rows').getAttribute('aria-hidden'),null);
    }else{
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     assert.equal(await page.locator('.app-match-lineup-player').count(),0,
      'unverified, unavailable or incomplete frozen starting XI stays hidden: '+scenario.kind);
    }
    assert.equal(await page.locator('.app-match-lineup-row').count(),22,'fixed XI geometry');
    assert.equal(await page.locator('[data-match-away-score]').textContent(),String(result.awayGoals));
    assert.equal(await page.locator('[data-match-home-score]').textContent(),String(result.homeGoals));
    if(scenario.kind==='extra-time'||scenario.kind==='penalties'){
     const messages=scenario.kind==='penalties'?
      {en:'Completed · Penalties 4–3',it:'Conclusa · Rigori 4–3',
       de:'Beendet · Elfmeterschießen 4–3',es:'Finalizado · Penaltis 4–3',
       fr:'Terminé · Tirs au but 4–3'}:
      {en:'Completed · After extra time',it:'Conclusa · Dopo i supplementari',
       de:'Beendet · Nach Verlängerung',es:'Finalizado · Tras la prórroga',
       fr:'Terminé · Après prolongation'};
     for(const [locale,expected] of Object.entries(messages)){
      await page.evaluate(code=>document.documentElement.lang=code,locale);
      await page.waitForFunction(expected=>document.querySelector('[data-match-overview="status"]')?.textContent===expected,expected);
     }
     assert.equal(await page.locator('.app-match-score-separator').textContent(),'–');
    }
    count++;
   }finally{release?.();await ctx.close()}
  }
  // Formation order follows frozen starting slots (not IDs); portraits
  // require the one approved portrait key carried by verified Match Stats.
  for(const width of [390,1440]){
   const ctx=await browser.newContext({viewport:{width,height:900}});
   const page=await ctx.newPage();
   const played={...match,day:13,status:'completed',
    homeParticipant:{clubId:'IT-1'},awayParticipant:{clubId:'IT-2'},
    result:{homeGoals:1,awayGoals:0,resolution:'regulation',regulation:{home:1,away:0},
     extraTime:null,penalties:null,winnerClubId:'IT-1'},
    provenance:{kind:'authoritative',receiptHash:'a'.repeat(64)}};
   const wrap=(body)=>({status:200,contentType:'application/json',body:JSON.stringify(body)});
   const roles=['GK','RB','CB','CB','LB','CM','DM','CM','RW','ST','LW'];
   const people=roles.map((role,i)=>({
    playerId:11-i,name:'Frozen Player '+(11-i),nationality:'ITA',role,
    startingRole:role,startingSlot:i+1,started:true,minutes:90,goals:0,rating:6.5,
    portraitApproved:i===0
   })).reverse(); // API order deliberately wrong.
   try{
    await page.route('**/matches/123',route=>route.fulfill({status:200,contentType:'text/html',
     body:applyPublishedMatchDocument(shell,played,'123')}));
    await page.route('**/api/matches/123',route=>route.fulfill(wrap(played)));
    await page.route('**/api/competitions/IT-1/seasons/1',route=>route.fulfill({status:503,body:'{}'}));
    await page.route('**/api/matches/123/stats',route=>route.fulfill(wrap({
     schemaVersion:1,providerId:'authoritative-world',matchId:'123',season:1,competitionId:'IT-1',
     status:'completed',provenance:played.provenance,
     statistics:{ratingVersion:'test-rating-v1',home:{kind:'real_xi',formation:'4-3-3',players:people},
      away:{kind:'team_fallback',formation:null,players:[]}}
    })));
    let playerApiCalls=0;
    await page.route('**/api/players/*',route=>{playerApiCalls++;return route.abort();});
    await page.route('**/assets/players/portraits/11.webp',route=>route.fulfill({
     status:200,contentType:'image/webp',
     body:readFileSync(new URL('../assets/players/portraits/44.webp',import.meta.url))
    }));
    let eventsRequested=0;
    await page.route('**/api/matches/123/events',route=>{eventsRequested++;return route.abort();});
    await page.goto('http://app.localhost:2000/matches/123',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelectorAll('.app-match-lineup-player').length===11&&
     document.querySelector('[data-match-formation="home"]')?.textContent==='4-3-3');
    assert.deepEqual(await page.locator('.app-match-lineup-player').allTextContents(),
     roles.map((_,i)=>'Frozen Player '+(11-i)));
    assert.deepEqual(await page.locator('.app-match-lineup-role').allTextContents(),roles);
    assert.equal(await page.locator('[data-match-formation="away"]').textContent(),'');
    assert.equal(await page.locator('[data-match-events-panel]').count(),0);
    assert.equal(eventsRequested,0);
    assert.equal(playerApiCalls,0,'no one-by-one portrait API calls');
    assert.equal(await page.locator('[data-match-lineup-view="list"]').count(),2);
    assert.equal(await page.locator('[data-match-lineup-view="pitch"]:disabled').count(),2);
    const link=page.locator('.app-match-lineup-player').first();
    assert.equal(await link.evaluate(el=>el.parentElement.className),'app-match-lineup-name');
    assert.equal(await link.getAttribute('href'),'/players/11');
    // Intrinsic dimensions can be available before the image load handler runs.
    // Wait for both the loaded image and the UI's actual ready state.
    await page.waitForFunction(()=>{
     const slot=document.querySelector('.app-match-lineup-avatar[data-match-portrait-id="11"]');
     const img=slot?.querySelector('img');
     return img?.naturalWidth>0&&img.complete&&slot.dataset.photoReady==='true';
    });
    assert.equal(await page.locator('.app-match-lineup-avatar[data-match-portrait-id="11"]').getAttribute('data-photo-ready'),'true');
    assert.equal(playerApiCalls,0);
    assert.equal(await page.locator('.app-match-lineup-avatar img').count(),1,
     'only public V4.2-approved faces may be shown');
    const layout=await page.evaluate(()=>{
     const pitch=document.querySelector('[data-match-pitch]');
     const frame=document.querySelector('.app-match-stage');
     const columns=[...frame.children].map(el=>el.getBoundingClientRect().width);
     return {green:getComputedStyle(pitch).backgroundColor,columns,
      overflow:document.documentElement.scrollWidth-innerWidth};
    });
    assert.equal(layout.green,'rgb(32, 92, 67)');
    if(width>1000)assert.ok(layout.columns[0]>layout.columns[1]*.38,JSON.stringify(layout));
    assert.ok(layout.overflow<=1,JSON.stringify({engine,width,layout}));
    count++;
   }finally{await ctx.close()}
  }
  // Bracket reservations are typed dependencies, not speculative clubs.
  {
   const ctx=await browser.newContext({viewport:{width:390,height:900}});
   const page=await ctx.newPage();
   const reserved={...match,stageId:'playoff',round:null,day:31,status:'awaiting_participants',
    participantA:{kind:'leagueRank',rank:5},participantB:{kind:'tieWinner',tieId:'playoff-sf-1'},
    homeParticipant:null,awayParticipant:null,result:null,venue:null,kickoff:null,
    provenance:{kind:'authoritative',receiptHash:null}};
   const html=applyPublishedMatchDocument(shell,reserved,'123');
   try{
    await page.route('**/matches/123',route=>route.fulfill({status:200,contentType:'text/html',body:html}));
    await page.route('**/api/matches/123',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(reserved)}));
    await page.goto('http://app.localhost:2000/matches/123',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='ready');
    assert.equal(await page.locator('[data-match-home-name]').textContent(),'#5');
    assert.equal(await page.locator('[data-match-home-name]').getAttribute('aria-label'),'League place 5');
    assert.equal(await page.locator('[data-match-away-name]').textContent(),'WIN');
    assert.equal(await page.locator('[data-match-away-name]').getAttribute('aria-label'),'Winner of tie playoff-sf-1');
    assert.equal(await page.locator('[data-match-side-name="home"]').textContent(),'League place 5');
    assert.equal(await page.locator('[data-match-side-name="away"]').textContent(),'Winner of tie playoff-sf-1');
    for(const side of ['home','away']){
     assert.equal(await page.locator('[data-match-'+side+'-name]').getAttribute('href'),null);
     assert.equal(await page.locator('[data-match-side-name="'+side+'"]').getAttribute('href'),null);
     assert.equal(await page.locator('[data-match-'+side+'-score]').textContent(),'');
    }
    await page.evaluate(()=>document.documentElement.lang='it');
    await page.waitForFunction(()=>document.querySelector('[data-match-away-name]')?.textContent==='VIN');
    assert.equal(await page.locator('[data-match-side-name="home"]').textContent(),'Posizione in campionato 5');
    assert.equal(await page.locator('[data-match-side-name="away"]').textContent(),'Vincente incontro playoff-sf-1');
    count++;
   }finally{await ctx.close()}
  }
  // Terminal 404/503 must not leave the initial loading indicators active.
  for(const failure of [{status:404,state:'missing',message:'Match not found or not published.'},
                      {status:503,state:'unavailable',message:'Match information is temporarily unavailable.'}]){
   const ctx=await browser.newContext({viewport:{width:390,height:900}});
   const page=await ctx.newPage();
   try{
    await page.route('**/matches/123',route=>route.fulfill({status:200,contentType:'text/html',body:decorated}));
    await page.route('**/api/matches/123',route=>route.fulfill({status:failure.status,contentType:'application/json',body:'{}'}));
    await page.goto('http://app.localhost:2000/matches/123',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(state=>document.querySelector('[data-match-detail]')?.dataset.matchLoad===state,failure.state);
    assert.equal(await page.locator('[data-match-feedback]').textContent(),failure.message);
    assert.equal(await page.locator('[data-match-feedback]').isVisible(),true);
    assert.equal(await page.locator('.app-match-side-link').first().evaluate(el=>getComputedStyle(el,'::before').content),'none');
    assert.equal(await page.locator('.app-match-team-crest').first().evaluate(el=>getComputedStyle(el).visibility),'hidden');
    count++;
   }finally{await ctx.close()}
  }
  for(const theme of ['dark','light'])for(const device of cases){
   const ctx=await browser.newContext({viewport:{width:device.width,height:844},reducedMotion:'reduce'});
   try{
    await ctx.addInitScript(mode=>{
     localStorage.setItem('football-conductor:theme',mode);
    },theme);
    const page=await ctx.newPage();
    // Keep the real CSS, theme bootstrapping and other shell resources. Prevent
    // match hydration to measure what the browser paints BEFORE asynchronous data.
    await page.route('**/matches/123',route=>route.fulfill({status:200,contentType:'text/html',body:decorated}));
    await page.route('**/assets/match-detail.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:''}));
    const response=await page.goto('http://app.localhost:2000/matches/123',{waitUntil:'domcontentloaded'});
    assert.equal(response?.status(),200);
    const sample=async()=>page.locator('.app-match-scoreboard').evaluate(el=>{
     const image=el.querySelector('.app-match-competition-logo img');
     const tile=el.querySelector('.app-match-competition-logo');
     const rect=el.getBoundingClientRect();
     const box=tile.getBoundingClientRect();
     const art=image?.getBoundingClientRect();
     const css=getComputedStyle(el);
     const bar=getComputedStyle(el.querySelector('.app-match-score-line'));
     const tileStyle=getComputedStyle(tile);
     const separator=el.querySelector('.app-match-score-separator').getBoundingClientRect();
     const mainEl=el.closest('#main-content'),main=mainEl.getBoundingClientRect();
     const mainCss=getComputedStyle(mainEl);
     const mainContentMid=(main.left+parseFloat(mainCss.paddingLeft)+main.right-parseFloat(mainCss.paddingRight))/2;
     const section=el.closest('.app-match-page').getBoundingClientRect();
     return {width:rect.width,height:rect.height,
      sectionFillsMain:Math.abs(section.left-(main.left+parseFloat(mainCss.paddingLeft)))<=0.5&&Math.abs(section.right-(main.right-parseFloat(mainCss.paddingRight)))<=0.5,
      x:rect.x,viewportWidth:innerWidth,
      separatorCenterOffset:(separator.x+separator.width/2)-mainContentMid,
      surface:css.getPropertyValue('--surface').trim(),brand:css.getPropertyValue('--brand').trim(),scale:Number(css.getPropertyValue('--fc-v7-scale').trim()),
      barColour:bar.backgroundColor,
      mode:document.documentElement.dataset.theme,
      badgeTheme:el.dataset.scoreboardTheme,
      tile:{x:box.x,right:box.right,w:box.width,h:box.height,borderColour:tileStyle.borderTopColor,
       dy:box.y+box.height/2-(rect.y+24*Number(css.getPropertyValue('--fc-v7-scale').trim()))},
      badgeToCore:rect.x-box.right,
      barStartsAt:rect.x+parseFloat(bar.left),
      ivoryProjectsBeyondBar:(rect.x+parseFloat(bar.left))-box.x,
      badgeBarOverlap:box.right-(rect.x+parseFloat(bar.left)),
      art:art?{w:art.width,h:art.height,dx:art.x+art.width/2-box.x-box.width/2,
       dy:art.y+art.height/2-box.y-box.height/2}:null};
    });
    const first=await sample();
    assert.equal(first.surface,theme==='light'?'#F5F1E8':'#243039',JSON.stringify({engine,theme,device,first}));
    assert.equal(first.brand,theme==='light'?'#087047':'#54D19A');
    assert.equal(first.mode,theme,JSON.stringify({engine,theme,device,first}));
    assert.ok(Math.abs(first.height-72*first.scale)<=1);
    assert.equal(await page.locator('[data-match-card], .app-match-context, [data-match-visual-title]').count(),0);
    assert.equal(await page.locator('[data-match-view-selector], [data-match-view], [role="tab"], [role="tabpanel"]').count(),0);
    assert.equal(await page.locator('[data-match-overview-panel]').count(),1);
    assert.equal(await page.locator('[data-match-events-panel]').count(),0);
    assert.equal(await page.locator('[data-match-lineup-view="list"]').count(),2);
    assert.equal(await page.locator('[data-match-lineup-view="pitch"]:disabled').count(),2);
    assert.deepEqual(await page.locator('[data-match-formation]').allTextContents(),['','']);
    // Real rendered styles must survive conflict resolution. A missing ')'
    // in the Overview status grid can swallow every following CSS rule.
    const fieldStyles=await page.locator('.app-match-pitch-frame').evaluate(frame=>{
     const field=frame.querySelector('[data-match-pitch]');
     const overview=frame.querySelector('[data-match-overview-panel]');
     const status=frame.querySelector('.app-match-overview-row-status');
     const fieldCss=getComputedStyle(field),overviewCss=getComputedStyle(overview),statusCss=getComputedStyle(status);
     return {fieldColor:fieldCss.backgroundColor,fieldRadius:fieldCss.borderTopLeftRadius,
      overviewDisplay:overviewCss.display,overviewBackground:overviewCss.backgroundColor,
      statusDisplay:statusCss.display,statusColumns:statusCss.gridTemplateColumns.trim().split(' ')};
    });
    assert.equal(fieldStyles.fieldColor,'rgb(32, 92, 67)',JSON.stringify({engine,theme,device,fieldStyles}));
    assert.equal(fieldStyles.fieldRadius,'12px');
    assert.equal(fieldStyles.overviewDisplay,'flex');
    assert.notEqual(fieldStyles.overviewBackground,'rgba(0, 0, 0, 0)');
    assert.equal(fieldStyles.statusDisplay,'grid');
    assert.equal(fieldStyles.statusColumns.length,2,JSON.stringify({engine,theme,device,fieldStyles}));
    const fonts=await page.locator('[data-match-overview-panel]').evaluate(el=>({
     heading:parseFloat(getComputedStyle(el.querySelector('.app-match-overview-heading')).fontSize),
     label:parseFloat(getComputedStyle(el.querySelector('.app-match-info-label')).fontSize),
     value:parseFloat(getComputedStyle(el.querySelector('.app-match-info-value')).fontSize)
    }));
    assert.equal(fonts.heading,device.width<=620?15:18);
    assert.equal(fonts.label,device.width<=620?10:12);
    if(device.width<=620)assert.equal(fonts.value,12);
    else assert.ok(fonts.value>=13&&fonts.value<=17&&fonts.value<fonts.heading);
    const pitchBox=await page.locator('[data-match-pitch]').boundingBox();
    const scoreboardBox=await page.locator('.app-match-scoreboard').boundingBox();
    assert.ok(pitchBox&&scoreboardBox,JSON.stringify({engine,theme,device}));
    assert.ok(pitchBox.y>=scoreboardBox.y+scoreboardBox.height);
    assert.ok(Math.abs(pitchBox.width/pitchBox.height-105/68)<.02);
    const stage=await page.evaluate(()=>{
     const panels=[...document.querySelectorAll('.app-match-side')],pitch=document.querySelector('[data-match-pitch]');
     const positions=panels.map(p=>p.getBoundingClientRect());
     const field=pitch.getBoundingClientRect();
     const frame=document.querySelector('.app-match-stage').getBoundingClientRect();
     const overlay=document.querySelector('.app-match-pitch-overlay').getBoundingClientRect();
     const overview=document.querySelector('[data-match-overview-panel]').getBoundingClientRect();
     const main=document.querySelector('.app-match-page').getBoundingClientRect();
     const facts=panels.map(panel=>[...panel.querySelectorAll('.app-match-side-stats .app-match-side-fact:not([hidden])')].map(n=>n.getBoundingClientRect()));
     return {panels:panels.length,positions:positions.map(p=>({left:p.left,right:p.right,top:p.top,width:p.width,height:p.height})),
      stage:{left:frame.left,right:frame.right,width:frame.width,height:frame.height},
      main:{left:main.left,right:main.right,width:main.width},
      firstPaintNames:panels.map(p=>p.querySelector('.app-match-side-title').textContent),
      firstPaintNameLinks:panels.map(p=>{const a=p.querySelector('.app-match-side-link');return {hasHref:a.hasAttribute('href'),content:a.textContent}}),
      crestSlots:panels.map(p=>p.querySelectorAll('[data-match-side-crest]').length),
      facts: facts.map(pair=>pair.map(x=>({left:x.left,top:x.top,right:x.right}))),
      field:{left:field.left,right:field.right,top:field.top,width:field.width,height:field.height},
      overlay:{top:overlay.top,bottom:overlay.bottom,left:overlay.left,right:overlay.right},
      overview:{top:overview.top,bottom:overview.bottom,left:overview.left,right:overview.right},
      lineupCounts:panels.map(p=>p.querySelectorAll('.app-match-lineup-row').length),
      formCounts:panels.map(p=>p.querySelectorAll('.app-match-form-cell').length),
      formsHidden:panels.every(p=>p.querySelector('[data-match-form-fact]').hidden&&p.querySelector('.app-match-side-stats').dataset.formVisible==='false'),
      blank:panels.every(p=>p.querySelector('.app-match-position').textContent.trim()==='–')};
    });
    assert.equal(stage.panels,2);
    // Match boxes must be genuinely visible and dimensioned before JS hydrates.
    const boxes=await page.locator('.app-match-scoreboard,.app-match-side,.app-match-visual,[data-match-overview-panel],[data-match-pitch]')
      .evaluateAll(elements=>elements.map(el=>({
       display:getComputedStyle(el).display,visibility:getComputedStyle(el).visibility,
       width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height
      })));
    assert.equal(boxes.length,6);
    assert.ok(boxes.every(b=>b.display!=='none'&&b.visibility==='visible'&&b.width>0&&b.height>0),
     JSON.stringify({engine,theme,device,boxes}));
    assert.ok(Math.abs(stage.stage.left-stage.main.left)<=1,JSON.stringify(stage));
    assert.ok(Math.abs(stage.stage.width-stage.main.width)<=1,JSON.stringify(stage));
    assert.deepEqual(stage.crestSlots,[1,1]);
    assert.ok(Math.abs(stage.overlay.top-stage.field.top)<=1&&Math.abs(stage.overlay.bottom-(stage.field.top+stage.field.height))<=1,JSON.stringify(stage));
    assert.ok(stage.overview.top>=stage.field.top-1&&stage.overview.bottom<=stage.field.top+stage.field.height+1,JSON.stringify(stage));
    assert.ok(stage.overview.left>=stage.field.left-1&&stage.overview.right<=stage.field.right+1,JSON.stringify(stage));
    assert.ok(stage.overview.right-stage.overview.left<stage.field.width*.98,JSON.stringify(stage));
    assert.ok(Math.abs((stage.overview.left+stage.overview.right)/2-(stage.field.left+stage.field.right)/2)<=1,JSON.stringify(stage));
    assert.ok(Math.abs((stage.overview.top+stage.overview.bottom)/2-(stage.field.top+stage.field.height/2))<=1,JSON.stringify(stage));
    assert.equal(await page.locator('[data-match-overview="competition"]').getAttribute('href'),null);
    assert.equal(await page.locator('.app-match-overview-row').count(),3);
    assert.equal(await page.locator('.app-match-pitch-frame').evaluate(el=>getComputedStyle(el).position),'relative');
    assert.equal(await page.locator('.app-match-pitch-overlay').evaluate(el=>getComputedStyle(el).position),'absolute');
    assert.deepEqual(await page.locator('[data-match-overview]').evaluateAll(els=>els.map(el=>el.textContent)),['','','','','','','']);
    assert.deepEqual(stage.firstPaintNames,['','']);
    assert.deepEqual(stage.firstPaintNameLinks,[{hasHref:false,content:''},{hasHref:false,content:''}]);
    for(let i=0;i<stage.facts.length;i++){
     const pair=stage.facts[i];
     assert.equal(pair.length,1);
     assert.ok(Math.abs((pair[0].left+pair[0].right)/2-(stage.positions[i].left+stage.positions[i].right)/2)<=1,JSON.stringify(stage));
    }
    assert.deepEqual(stage.lineupCounts,[11,11]);
    assert.deepEqual(stage.formCounts,[0,0]);
    assert.equal(stage.formsHidden,true);
    assert.equal(stage.blank,true);
    if(device.width>1000){
     assert.ok(stage.positions[0].right<=stage.field.left&&stage.field.right<=stage.positions[1].left,JSON.stringify(stage));
     assert.ok(stage.field.width<stage.positions[1].right-stage.positions[0].left);
     assert.ok(Math.abs(stage.positions[0].height-stage.stage.height)<=1,JSON.stringify(stage));
     assert.ok(Math.abs(stage.positions[1].height-stage.stage.height)<=1,JSON.stringify(stage));
    }else{
     assert.ok(stage.positions.every(p=>p.top>=stage.field.top+pitchBox.height));
     assert.ok(Math.abs(stage.positions[0].width-stage.positions[1].width)<1);
    }
    assert.equal(await page.locator('.app-match-scoreboard-meta, [data-match-status], [data-match-extra]').count(),0,
     'no loading or sporting-status captions under the scoreboard');
    assert.equal(first.sectionFillsMain,true,'match section must share the main content width');
    assert.ok(Math.abs(first.separatorCenterOffset)<=0.5,JSON.stringify({engine,theme,device,first}));
    assert.ok(first.x>=-0.5,JSON.stringify({engine,theme,device,first}));
    assert.ok(first.x+first.width<=first.viewportWidth+0.5,JSON.stringify({engine,theme,device,first}));
    for(const selector of ['[data-match-home-score]','[data-match-away-score]'])
     assert.equal(await page.locator(selector).textContent(),'',selector+' must begin blank');
    assert.equal(await page.locator('.app-match-score-separator').textContent(),'–',
     'the centre dash remains visible before hydration');
    // The match section adds no artificial top space in either breakpoint.
    assert.equal(await page.locator('.app-match-page').evaluate(el=>getComputedStyle(el).paddingTop),'0px');
    // Approved V7.2 geometry uses proportional scaling, not narrower tracks.
    assert.ok(Math.abs(first.width-254*first.scale)<=1);
    assert.ok(Math.abs(first.tile.w-60*first.scale)<=1&&Math.abs(first.tile.h-60*first.scale)<=1);
    assert.ok(first.tile.x>=-0.5&&first.tile.right<=first.viewportWidth+0.5);
    assert.ok(Math.abs(first.badgeToCore-4*first.scale)<=0.5);
    assert.ok(Math.abs(first.tile.dy)<=0.5,'larger logo tile stays vertically centred on the 48px main row');
    assert.equal(first.badgeTheme,'competition');
    assert.equal(first.art,null);
    assert.equal(await page.locator('[data-v7-status]').count(),1);
    const geometry=await page.locator('.app-match-score-line').evaluate(row=>({
     columns:getComputedStyle(row).gridTemplateColumns,
     score:getComputedStyle(row.querySelector('[data-v7-score]')).gridTemplateColumns,
     height:row.offsetHeight,
     names:[...row.querySelectorAll('.app-match-team-link')].map(e=>getComputedStyle(e).fontSize)
    }));
    assert.deepEqual(geometry,{columns:'82px 90px 82px',score:'35px 20px 35px',height:48,names:['23px','23px']});
    // Render the real official SVG inside the reserved tile to verify the
    // final 50px artwork has a uniform 5px inset without changing box geometry.
    await page.evaluate(async()=>{
     const slot=document.querySelector('[data-match-competition-logo]');
     const img=document.createElement('img');
     img.width=50;img.height=50;img.alt='';
     img.src='/assets/competitions/IT-1/compact.svg';
     slot.append(img);
     await img.decode();
    });
    const withImage=await sample();
    assert.ok(withImage.art,JSON.stringify({engine,theme,device}));
    assert.ok(Math.abs(withImage.art.w-50*first.scale)<=1);assert.ok(Math.abs(withImage.art.h-50*first.scale)<=1);
    assert.ok(Math.abs((withImage.tile.w-withImage.art.w)/2-5*first.scale)<=0.5);
    assert.ok(Math.abs((withImage.tile.h-withImage.art.h)/2-5*first.scale)<=0.5);
    assert.ok(Math.abs(withImage.art.dx)<=0.5,JSON.stringify({engine,theme,device,withImage}));
    assert.ok(Math.abs(withImage.art.dy)<=0.5,JSON.stringify({engine,theme,device,withImage}));
    // A refresh must begin on the correct competition colour, too.
    await page.reload({waitUntil:'domcontentloaded'});
    const second=await sample();
    assert.equal(second.surface,first.surface);
    assert.equal(second.barColour,first.barColour);
    assert.equal(second.mode,theme);
    assert.equal(second.badgeTheme,'competition');
    assert.equal(second.tile.borderColour,first.tile.borderColour);
    assert.equal(second.tile.w,first.tile.w);assert.equal(second.tile.h,first.tile.h);
    assert.ok(Math.abs(second.badgeToCore-first.badgeToCore)<=0.5);
    count++;
   }finally{await ctx.close()}
  }
  // Exercise the real match controller in a fresh document, not just the
  // first-paint shell. Stale scores supplied for non-completed statuses must
  // never display numbers or the centre dash.
  for(const theme of ['dark','light']){
   const ctx=await browser.newContext({viewport:{width:390,height:844}});
   try{
    await ctx.addInitScript(mode=>localStorage.setItem('football-conductor:theme',mode),theme);
    const page=await ctx.newPage();
    let currentStatus='scheduled';
    await page.route('**/matches/123',route=>route.fulfill({
     status:200,contentType:'text/html',body:decorated
    }));
    await page.route('**/api/matches/123',route=>route.fulfill({
     status:200,contentType:'application/json',
     body:JSON.stringify({...match,status:currentStatus,day:16,stageId:'league',
      homeParticipant:currentStatus==='awaiting_participants'?null:{clubId:'IT-1'},
      awayParticipant:{clubId:'IT-2'},
      // A scheduled match may not reveal stale score data.
      result:currentStatus==='completed'?{homeGoals:12,awayGoals:3}:{homeGoals:9,awayGoals:9},
      kickoff:currentStatus==='postponed'?'2026-11-25T19:30:00+01:00':
       currentStatus==='cancelled'?'not-a-date':null,
      venue:currentStatus==='postponed'?{name:'Stadio Aurora'}:
       currentStatus==='cancelled'?{name:''}:null,
      neutral:currentStatus==='in_progress'})

    }));
    const officialSource='season:1:IT-1:N01:IT-1:IT-7';
    const leagueFixtures=[{"id":officialSource,"round":1,"phaseId":"league","day":1,"homeClubId":"IT-1","awayClubId":"IT-7","competitionId":"IT-1","result":{"homeGoals":2,"awayGoals":0}},{"id":"f2","day":2,"homeClubId":"IT-2","awayClubId":"IT-6","competitionId":"IT-1","result":{"homeGoals":2,"awayGoals":1}},{"id":"f3","day":4,"homeClubId":"IT-4","awayClubId":"IT-1","competitionId":"IT-1","result":{"homeGoals":1,"awayGoals":1}},{"id":"f4","day":5,"homeClubId":"IT-5","awayClubId":"IT-2","competitionId":"IT-1","result":{"homeGoals":3,"awayGoals":2}},{"id":"f5","day":7,"homeClubId":"IT-1","awayClubId":"IT-5","competitionId":"IT-1","result":{"homeGoals":0,"awayGoals":2}},{"id":"f6","day":8,"homeClubId":"IT-2","awayClubId":"IT-6","competitionId":"IT-1","result":{"homeGoals":0,"awayGoals":0}},{"id":"f7","day":11,"homeClubId":"IT-9","awayClubId":"IT-1","competitionId":"IT-1","result":{"homeGoals":0,"awayGoals":1}},{"id":"f8","day":12,"homeClubId":"IT-7","awayClubId":"IT-2","competitionId":"IT-1","result":{"homeGoals":0,"awayGoals":1}},{"id":"f9","day":13,"homeClubId":"IT-1","awayClubId":"IT-10","competitionId":"IT-1","result":{"homeGoals":2,"awayGoals":0}},{"id":"f10","day":14,"homeClubId":"IT-2","awayClubId":"IT-8","competitionId":"IT-1","result":{"homeGoals":2,"awayGoals":3}},{"id":"f11","day":16,"homeClubId":"IT-1","awayClubId":"IT-2","competitionId":"IT-1","result":{"homeGoals":99,"awayGoals":99}},{"id":"f12","day":19,"homeClubId":"IT-1","awayClubId":"IT-4","competitionId":"IT-1","result":{"homeGoals":99,"awayGoals":0}}];
    await page.route('**/api/competitions/IT-1/seasons/1',route=>route.fulfill({
     status:200,contentType:'application/json',
     body:JSON.stringify({
      schemaVersion:1,providerId:'authoritative-world',competitionId:'IT-1',selectedSeason:1,
      status:'partial',provenance:{kind:'authoritative'},
      data:{season:1,seasonState:{day:currentStatus==='completed'?20:14},
       standings:{rows:[{clubId:'IT-1',rank:3,played:5},{clubId:'IT-2',rank:5,played:5}]},
       fixtures:currentStatus==='postponed'?leagueFixtures.filter(f=>f.id===officialSource||f.id==='f3'):
        currentStatus==='cancelled'?[]:leagueFixtures}
     })
    }));
    await page.route('**/api/matches/seasons/1/competitions/IT-1',route=>route.fulfill({
     status:200,contentType:'application/json',body:JSON.stringify({
      schemaVersion:1,providerId:'authoritative-world',status:'published',
      season:1,competitionId:'IT-1',provenance:{kind:'authoritative'},
      fixtures:[{matchId:'901',phaseId:'league',sourceFixtureId:officialSource,
       marker:'N01',day:1,round:1}]
     })
    }));
    // #734 — observed optional Match Detail GETs with intercepted synthetic data.
    const contextWorld={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',
     revision:9,seasonNumber:1,day:14,phase:'active'};
    await page.route('**/api/world',route=>route.fulfill({json:{world:contextWorld}}));
    const featureGets=[];
    page.on('request',request=>{
     const path=new URL(request.url()).pathname;
     if(request.method()==='GET'&&(
       path==='/api/matches/123'||path==='/api/matches/123/stats'||
       path==='/api/matches/123/context'||
       path==='/api/competitions/IT-1/seasons/1'||
       path==='/api/matches/seasons/1/competitions/IT-1'))
      featureGets.push(path);
    });
    await page.route('**/api/matches/123/context?*',route=>route.fulfill({
     status:200,contentType:'application/json',body:JSON.stringify({
      schemaVersion:1,providerId:'authoritative-world',matchId:'123',season:1,
      competitionId:'IT-1',day:16,homeClubId:'IT-1',awayClubId:'IT-2',world:contextWorld,
      projection:{schemaVersion:1,providerId:'authoritative-world',
       competitionId:'IT-1',selectedSeason:1,status:'partial',provenance:{kind:'authoritative'},
       data:{season:1,seasonState:{day:currentStatus==='completed'?20:14,phase:'active'},
        standings:{rows:[{clubId:'IT-1',rank:3,played:5},{clubId:'IT-2',rank:5,played:5}]},
        fixtures:currentStatus==='postponed'?leagueFixtures.filter(f=>f.id===officialSource||f.id==='f3'):
         currentStatus==='cancelled'?[]:leagueFixtures}},
      published:{schemaVersion:1,providerId:'authoritative-world',status:'published',
       season:1,competitionId:'IT-1',provenance:{kind:'authoritative'},
       fixtures:[{matchId:'901',phaseId:'league',sourceFixtureId:officialSource,
        marker:'N01',day:1,round:1}]}
     })
    }));
    for(const status of ['awaiting_participants','scheduled','in_progress','postponed','cancelled','completed']){
     currentStatus=status;
     const featureStart=featureGets.length;
     const response=await page.goto('http://app.localhost:2000/matches/123',{waitUntil:'domcontentloaded'});
     assert.equal(response?.status(),200,engine+' '+theme+' '+status);
     await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='ready');
     if(status!=='awaiting_participants'){
      await page.waitForFunction(name=>document.querySelector('[data-match-side-title="home"]')?.textContent===name,
       officialClub('IT-1').primaryName);
      assert.deepEqual(await page.locator('[data-match-side-title]').allTextContents(),
       [officialClub('IT-1').primaryName,officialClub('IT-2').primaryName]);
      const sideLinks=await page.locator('[data-match-side-name]').evaluateAll(els=>els.map(el=>({
       href:el.hasAttribute('href')?new URL(el.getAttribute('href'),location.href).pathname:null,
       target:el.getAttribute('target'),rel:el.getAttribute('rel'),
       decoration:getComputedStyle(el).textDecorationLine,
       label:el.textContent
      })));
      assert.deepEqual(sideLinks,[
       {href:'/clubs/it/1/overview',target:'_blank',rel:'noopener noreferrer',decoration:'none',label:officialClub('IT-1').primaryName},
       {href:'/clubs/it/2/overview',target:'_blank',rel:'noopener noreferrer',decoration:'none',label:officialClub('IT-2').primaryName}
      ]);
      assert.deepEqual(await page.locator('[data-match-side-crest]').evaluateAll(els=>els.map(el=>el.dataset.clubCrest)),
       ['IT-1','IT-2']);
      await page.waitForFunction(()=>[...document.querySelectorAll('[data-match-side-crest]')].every(
       el=>el.querySelector('.app-club-crest-image')));
      assert.deepEqual(await page.locator('[data-match-side-crest] .app-club-crest-image').evaluateAll(els=>els.map(el=>
       new URL(el.src).pathname)),['/assets/clubs/IT/1/crest.svg','/assets/clubs/IT/2/crest.svg']);
     }
     assert.equal(await page.locator('.app-match-scoreboard-meta, [data-match-status], [data-match-extra]').count(),0,
      'no scheduled/playing/completed/extra-time caption should occupy the former line');
     if(status==='awaiting_participants'){
      assert.equal(await page.locator('[data-match-overview="stadium"]').textContent(),'',
       'Unknown home team cannot imply a home stadium');
      const unresolved=page.locator('[data-match-home-name]');
      assert.equal(await unresolved.getAttribute('href'),null);
      assert.equal(await unresolved.getAttribute('target'),null);
      assert.equal(await unresolved.getAttribute('rel'),null);
      const unresolvedSide=page.locator('[data-match-side-name="home"]');
      assert.equal(await unresolvedSide.getAttribute('href'),null);
      assert.equal(await unresolvedSide.getAttribute('target'),null);
      assert.equal(await unresolvedSide.getAttribute('rel'),null);
     }
     const state=await page.evaluate(()=>{
      const root=document.querySelector('[data-match-detail]');
      const get=selector=>root.querySelector(selector);
      const scores=['home','away'].map(side=>get('[data-match-'+side+'-score]'));
      const dash=get('.app-match-score-separator');
      const main=root.closest('#main-content'),mainRect=main.getBoundingClientRect(),pad=getComputedStyle(main);
      const mainMid=(mainRect.left+parseFloat(pad.paddingLeft)+mainRect.right-parseFloat(pad.paddingRight))/2;
      const sep=dash.getBoundingClientRect();
      return {text:[scores[0].textContent,scores[1].textContent,dash.textContent],
       hidden:scores.map(node=>node.getAttribute('aria-hidden')),
       centreOffset:(sep.left+sep.width/2)-mainMid};
     });
     assert.deepEqual(state.text,status==='completed'?['12','3','–']:['','','–'],
      JSON.stringify({engine,theme,status,state}));
     assert.deepEqual(state.hidden,status==='completed'?['false','false']:['true','true']);
     assert.equal(await page.locator('[data-match-card], .app-match-context, [data-match-visual-title]').count(),0);
     assert.equal(await page.locator('[data-match-pitch] svg').count(),1);
     if(status==='scheduled'){
      await page.waitForFunction(()=>document.querySelector('[data-match-position="home"]')?.textContent==='3rd');
      assert.deepEqual(await page.locator('[data-match-position]').allTextContents(),['3rd','5th']);
      assert.deepEqual(featureGets.slice(featureStart),
       ['/api/matches/123','/api/matches/123/context'],
       engine+' scheduled Match Detail sends exactly 2 feature HTTP GETs');

      const form=await page.locator('[data-match-form]').evaluateAll(els=>els.map(el=>
       [...el.children].map(x=>x.dataset.outcome||'-').join('')
      ));
      assert.deepEqual(form,['wdlww','wldwl']);
      const controls=page.locator('[data-match-form="home"] .app-world-form-control');
      assert.equal(await controls.count(),5);
      const markSizes=await controls.evaluateAll(els=>{
       const css=getComputedStyle(els[0]);
       const glyph=getComputedStyle(els[0].querySelector('.app-world-form-glyph'));
       const first=els[0].getBoundingClientRect(),second=els[1].getBoundingClientRect();
       const strip=getComputedStyle(els[0].parentElement);
       const rect=els[0].querySelector('.app-world-form-glyph').getBoundingClientRect();
       return {control:css.width,glyph:glyph.width,gap:strip.gap,
        centering:{x:Math.abs((first.left+first.right-rect.left-rect.right)/2),
         y:Math.abs((first.top+first.bottom-rect.top-rect.bottom)/2)},
        glyphDisplay:glyph.display,placeItems:glyph.placeItems,
        textAlign:glyph.textAlign,lineHeight:glyph.lineHeight,
        leftMargin:getComputedStyle(els[1]).marginLeft,
        physicalGap:second.left-first.right,
        overflow:els[els.length-1].getBoundingClientRect().right-
         els[0].parentElement.getBoundingClientRect().right};
      });
      assert.equal(markSizes.control,'21px');
      assert.equal(markSizes.glyph,'20px');
      assert.equal(markSizes.gap,'3px');
      assert.ok(markSizes.centering.x<=0.5&&markSizes.centering.y<=0.5,
       JSON.stringify({engine,theme,markSizes}));
      assert.equal(markSizes.glyphDisplay,'grid');
      assert.equal(markSizes.placeItems,'center');
      assert.equal(markSizes.textAlign,'center');
      assert.equal(markSizes.lineHeight,'10px');
      assert.equal(markSizes.leftMargin,'0px');
      assert.ok(markSizes.physicalGap>=2.5&&markSizes.overflow<=1,JSON.stringify({engine,theme,markSizes}));
      await page.waitForFunction(()=>document.querySelector('[data-match-form="home"] a.app-match-form-control')?.getAttribute('href')==='/matches/901');
      const firstForm=page.locator('[data-match-form="home"] a.app-match-form-control').first();
      await firstForm.hover();
      await page.waitForFunction(()=>document.getElementById('app-match-published-form-tooltip')?.hidden===false);
      assert.match(await page.locator('#app-match-published-form-tooltip').textContent(),/IT-1|Frozen|2/);
      const formAlignment=await page.locator('[data-match-side="home"]').evaluate(side=>{
       const pos=side.querySelector('.app-match-position').getBoundingClientRect();
       const form=side.querySelector('.app-match-form').getBoundingClientRect();
       return {top:Math.abs(pos.top-form.top),height:Math.abs(pos.height-form.height)};
      });
      assert.ok(formAlignment.top<=1&&formAlignment.height<=1,JSON.stringify({engine,formAlignment}));
      await page.mouse.move(0,0);

      assert.equal(await page.locator('[data-match-overview="season"]').textContent(),'1');
      assert.equal(await page.locator('[data-match-overview="round"]').textContent(),'1');
      assert.ok((await page.locator('[data-match-overview="competition"]').textContent()).length>0);
      const overviewCompetition=page.locator('[data-match-overview="competition"]');
      assert.equal(new URL(await overviewCompetition.getAttribute('href'),page.url()).pathname,'/competitions/it-1/fixtures');
      assert.equal(await overviewCompetition.getAttribute('target'),'_blank');
      assert.equal(await overviewCompetition.getAttribute('rel'),'noopener noreferrer');
      assert.equal(await overviewCompetition.evaluate(el=>getComputedStyle(el).textDecorationLine),'none');
      assert.equal(await page.locator('[data-match-overview="date"]').textContent(),'');
      assert.equal(await page.locator('[data-match-overview="stadium"]').textContent(),'Stadio dei Navigli');
      assert.equal(await page.locator('[data-match-overview="status"]').textContent(),'Scheduled');
      assert.equal(await page.locator('[data-match-overview-panel]').count(),1);
      assert.equal(await page.locator('[data-match-view-selector], [data-match-view], [data-match-empty]').count(),0);
      // Language changes update glyphs, not recorded results.
      await page.evaluate(()=>document.documentElement.lang='it');
      await page.waitForFunction(()=>document.querySelector('[data-match-label="position"]')?.textContent==='Posizione');
      assert.deepEqual(await page.locator('[data-match-position]').allTextContents(),['3º','5º']);
      assert.deepEqual(await page.locator('[data-match-lineup-view="list"]').allTextContents(),['Elenco','Elenco']);
      assert.deepEqual(await page.locator('[data-match-lineup-view="pitch"]').allTextContents(),['Campo','Campo']);
      assert.equal(await page.locator('[data-match-side-title="home"]').textContent(),officialClub('IT-1').primaryName,
       'Localization never replaces an official club name with a generic Home label');
      assert.deepEqual(await page.locator('[data-match-form="home"] .app-match-form-cell').allTextContents(),['V','N','P','V','V']);
      assert.equal(await page.locator('[data-match-overview="status"]').textContent(),'Programmata');
      assert.equal(await page.locator('[data-match-overview-panel]').getAttribute('aria-label'),'Panoramica');
      await page.evaluate(()=>document.documentElement.lang='en');
     }
     if(status==='in_progress'){
      assert.equal(await page.locator('[data-match-overview="stadium"]').textContent(),'Neutral venue',
       'Neutral matches show the neutral venue label, never a registered home stadium');
     }
     if(status==='postponed'){
      assert.equal(await page.locator('[data-match-overview="date"]').textContent(),'25/11/2026');
      assert.equal(await page.locator('[data-match-overview="stadium"]').textContent(),'Stadio Aurora');
      await page.waitForFunction(()=>document.querySelector('[data-match-form="home"]')?.children.length===2);
      assert.deepEqual(await page.locator('[data-match-form="home"] .app-match-form-cell').evaluateAll(els=>els.map(el=>el.dataset.outcome)),['w','d']);
      assert.equal(await page.locator('[data-match-form-fact="home"]').evaluate(el=>el.hidden),false);
      assert.equal(await page.locator('[data-match-form-fact="away"]').evaluate(el=>el.hidden),true);
      assert.equal(await page.locator('[data-match-form="away"] .app-match-form-cell').count(),0);
     }
     if(status==='cancelled'){
      assert.equal(await page.locator('[data-match-overview="date"]').textContent(),'');
      assert.equal(await page.locator('[data-match-overview="stadium"]').textContent(),'Stadio dei Navigli');
      await page.waitForFunction(()=>document.querySelector('[data-match-position="home"]')?.textContent==='3rd');
      assert.deepEqual(await page.locator('[data-match-form-fact]').evaluateAll(els=>els.map(el=>el.hidden)),[true,true]);
      assert.equal(await page.locator('.app-match-form-cell').count(),0);
     }
     if(status==='completed'){
      await page.waitForFunction(()=>document.querySelector('[data-match-form="home"]')?.children[0]?.dataset.outcome==='w');
      assert.deepEqual(await page.locator('[data-match-position]').allTextContents(),['–','–'],
       'Historical positions cannot be inferred from later standings');
      assert.deepEqual(featureGets.slice(featureStart).slice().sort(),
       ['/api/matches/123','/api/matches/123/context','/api/matches/123/stats'].sort(),
       engine+' completed Match Detail sends exactly 3 feature HTTP GETs');

     }
     assert.ok(Math.abs(state.centreOffset)<=0.5,JSON.stringify({engine,theme,status,state}));
     // Real authorised club IDs link to club pages even before a score
     // exists. Underlining must neither move text nor change on hover.
     if(status==='scheduled'){
      await assertMatchLinkContract(page,ctx,{engine,theme,kind:'short'});
      const home=page.locator('[data-match-home-name]');
      // Each real link must create a new tab without navigating the match.
      // Isolate popup navigation from unrelated destination hydration (WebKit).
      await ctx.route(/\/(?:competitions\/it-1\/fixtures|clubs\/it\/[12]\/overview)(?:\?.*)?$/,route=>route.request().isNavigationRequest()
       ? route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Navigation target</title>'})
       : route.fallback());
      // The competition tile is tested alongside both club labels.
      for(const item of [
       {link:page.locator('[data-match-competition-link]'),path:'/competitions/it-1/fixtures'},
       {link:home,path:'/clubs/it/1/overview'},
       {link:page.locator('[data-match-away-name]'),path:'/clubs/it/2/overview'}
      ]){
       const info=await item.link.evaluate(el=>({target:el.target,rel:el.rel,href:el.getAttribute('href')}));
       assert.equal(info.target,'_blank',JSON.stringify({engine,theme,info}));
       assert.ok(info.rel.split(/\s+/).includes('noopener')&&info.rel.split(/\s+/).includes('noreferrer'),
        JSON.stringify({engine,theme,info}));
       const popupReady=ctx.waitForEvent('page');
       await item.link.click();
       const newTab=await popupReady;
       // The link contract requires the destination URL, not the unrelated
       // destination page's full load event (which can fail internally in WebKit).
       await newTab.waitForURL(url=>url.pathname===item.path,{waitUntil:'commit'});
       assert.equal(new URL(page.url()).pathname,'/matches/123');
       await newTab.close();
      }
     }
    }
   }finally{await ctx.close()}
  }

  // A verified server read must not turn into a second match API call on load.
  // The separate competition snapshot still serves pre-match rank and form.
  const hydrated={...match,status:'scheduled',day:16,
   homeParticipant:{clubId:'IT-1'},awayParticipant:{clubId:'IT-2'},result:null};
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  try{
   const page=await ctx.newPage();
   let withBootstrap=true,matchCalls=0,snapshotCalls=0;
   const catalogRequests=[];
   let divisionIntercepted;
   const divisionRecorded=new Promise(resolve=>{divisionIntercepted=resolve;});
   for(const pattern of ['**/clubs/_shared/manifest.json','**/competitions/_shared/manifest.json','**/data/divisions.json']){
    await page.route(pattern,async route=>{
     const url=route.request().url();
     catalogRequests.push(url);
     await route.abort();
     if(url.endsWith('/data/divisions.json'))divisionIntercepted();
    });
   }
   await page.route('**/matches/123',route=>route.fulfill({status:200,
    contentType:'text/html',body:withBootstrap?
     applyPublishedMatchDocument(shell,hydrated,'123'):decorated}));
   await page.route('**/api/matches/123',route=>{
    matchCalls++;
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(hydrated)});
   });
   await page.route('**/api/competitions/IT-1/seasons/1',route=>{
    snapshotCalls++;
    return route.fulfill({status:503,contentType:'application/json',body:'{}'});
   });
   const snapshotRequest=page.waitForRequest('**/api/competitions/IT-1/seasons/1');
   await page.goto('http://app.localhost:2000/matches/123',{waitUntil:'domcontentloaded'});
   await snapshotRequest;
   await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='ready');
   assert.equal(matchCalls,0,engine+' rehydrating the server match must not issue a duplicate HTTP read');
   assert.equal(snapshotCalls,1,engine+' the rank/form snapshot remains a separate read');
   assert.deepEqual(catalogRequests,[],engine+' no global club/competition/division catalogs on initial match load');
   assert.deepEqual(await page.locator('[data-match-side-title]').allTextContents(),
    [officialClub('IT-1').primaryName,officialClub('IT-2').primaryName]);
   // Normal API fallback remains available for an undecorated HTML response.
   withBootstrap=false;
   await page.reload({waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='ready');
   assert.equal(matchCalls,1,engine+' missing bootstrap must fetch the public match once');
   assert.deepEqual(catalogRequests,[],engine+' fallback reads compact module, not large catalogs');
   // Search must still load the division catalogue on demand, once only.
   const divisionRequest=page.waitForRequest('**/data/divisions.json');
   await page.locator('#app-search-trigger').click();
   await divisionRequest;
   // Playwright's request event can precede the route callback. Observe
   // completion of the intercepted request before inspecting its counter.
   let divisionDeadline;
   try{await Promise.race([divisionRecorded,new Promise((_,reject)=>{divisionDeadline=setTimeout(()=>reject(new Error('Division request route did not complete')),10000);})]);}
   finally{clearTimeout(divisionDeadline);}
   assert.equal(catalogRequests.filter(url=>url.endsWith('/data/divisions.json')).length,1,
    engine+' division search is lazy and single-flight');
  }finally{await ctx.close()}

  // A temporarily unavailable API must leave the paint-ready structure intact.
  {
   const ctx=await browser.newContext({viewport:{width:390,height:844}});
   try{
    const page=await ctx.newPage();
    await page.route('**/matches/123',route=>route.fulfill({status:200,
     contentType:'text/html',body:decorated}));
    await page.route('**/api/matches/123',route=>route.fulfill({status:503,
     contentType:'application/json',body:'{"error":{"code":"match_unavailable"}}'}));
    await page.goto('http://app.localhost:2000/matches/123',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('[data-match-detail]')?.dataset.matchLoad==='unavailable');
    assert.equal(await page.locator('[data-match-feedback]').isVisible(),true);
    assert.deepEqual(await page.locator('[data-match-side-title]').allTextContents(),['','']);
    const boxes=await page.locator('.app-match-scoreboard,.app-match-side,.app-match-visual,[data-match-overview-panel],[data-match-pitch]')
     .evaluateAll(elements=>elements.map(el=>({display:getComputedStyle(el).display,
      visibility:getComputedStyle(el).visibility,
      width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));
    assert.equal(boxes.length,6);
    assert.ok(boxes.every(b=>b.display!=='none'&&b.visibility==='visible'&&b.width>0&&b.height>0),
     JSON.stringify({engine,boxes}));
   }finally{await ctx.close()}
  }
 }finally{await browser.close()}
}
assert.equal(linkMatrix.length,32);
assert.equal(new Set(linkMatrix.map(row=>[row.engine,row.width,row.theme,row.kind].join(':'))).size,32);
console.log('MATCH_FIRST_PAINT_LINK_MATRIX '+JSON.stringify({cases:linkMatrix,passed:32,total:32}));
console.log('MATCH FIRST PAINT PASS: '+count+' Chromium/WebKit × Dark/Light × desktop/mobile direct-load+refresh cases, plus real controller score-state QA');
