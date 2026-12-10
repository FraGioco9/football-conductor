import assert from 'node:assert/strict';

// #734: browser-observed HTTP GETs against intercepted, synthetic public payloads.
// This verifies frontend transport, not a live D1/production latency benchmark.
export async function verifyPlayerMatchesNetwork(browser,{engine='chromium'}={}){
 const world={schemaVersion:1,generation:'550e8400-e29b-41d4-a716-446655440000',revision:15,seasonNumber:2,day:13,phase:'active'};
 const measurements=[];
 for(const total of [73,103,503]){
  const context=await browser.newContext({locale:'en',viewport:{width:390,height:844}});
  const page=await context.newPage(),urls=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const items=Array.from({length:total},(_,i)=>({
   matchId:String(i+1),season:i<51?2:1,day:(i%56)+1,competitionId:'IT-1',
   clubId:'IT-1',opponentId:'IT-2',side:'home',venue:'home',
   result:{homeGoals:1,awayGoals:0},performance:{minutes:90,goals:0,assists:0,yellowCards:0,redCards:0,cleanSheets:null,rating:7.2}
  }));
  let releaseInitial;
  const initialGate=new Promise(resolve=>{releaseInitial=resolve;});
  try{
   await page.route('**/api/world',route=>route.fulfill({json:{world}}));
   await page.route('**/api/players/7',route=>route.fulfill({headers:{'X-FC-CC-Denomination':'cc-denomination-v2'},json:{player:{id:7,display_name:'Synthetic QA Player',first_name:'Synthetic',last_name:'Player',nationality:'ITA',age:24,primary_position:'ST',secondary_positions:[],attributes:{}}}}));
   await page.route('**/api/players/7/matches?*',async route=>{
    const url=new URL(route.request().url()),query=url.searchParams;
    assert.equal(query.get('limit'),'20','the real frontend requests only one visible batch');
    const season=query.get('season'),competition=query.get('competition');
    assert.ok(season===null||season==='1');
    assert.equal(competition,null);
    const cursor=query.get('cursor'),offset=cursor===null?0:Number(cursor.split('-')[1]);
    assert.ok(Number.isSafeInteger(offset)&&offset>=0&&offset%20===0);
    const selected=items.filter(item=>season===null||item.season===Number(season));
    urls.push(url.pathname+url.search);
    if(urls.length===1)await initialGate;
    return route.fulfill({json:{schemaVersion:1,providerId:'authoritative-world',playerId:7,
     status:selected.length?'available':'empty',world,total:selected.length,filters:{seasons:[2,1],competitions:['IT-1']},
     items:selected.slice(offset,offset+20),nextCursor:offset+20<selected.length?'after-'+(offset+20):null}});
   });
   const [,response]=await Promise.all([
    page.waitForRequest(request=>new URL(request.url()).pathname==='/api/players/7/matches',{timeout:15000}),
    page.goto('http://app.localhost:2000/players/7?view=matches',{waitUntil:'domcontentloaded'})
   ]);
   assert.equal(response?.status(),200);
   await page.locator('[data-detail-matches][aria-busy="true"]').waitFor({state:'visible',timeout:15000});
   assert.equal(await page.locator('[data-player-matches-rows] tr').count(),0,'no speculative matches before evidence');
   assert.equal(await page.locator('[data-player-matches-note]').isVisible(),false);
   releaseInitial();
   await page.locator('[data-player-matches-rows] [data-player-match-id]').first().waitFor({state:'attached',timeout:15000});
   await page.waitForFunction(()=>document.querySelector('[data-detail-matches]')?.getAttribute('aria-busy')==='false');
   assert.equal(urls.length,1,'first render requests only one page for '+total+' appearances');
   assert.equal(await page.locator('[data-player-matches-rows] [data-player-match-id]').count(),20);
   const more=page.locator('[data-player-matches-more]');
   const rows=page.locator('[data-player-matches-rows] [data-player-match-id]');
   const waitReady=()=>page.waitForFunction(()=>document.querySelector('[data-detail-matches]')?.getAttribute('aria-busy')==='false');
   // Exercise three pages for long histories and the terminal short page for 73.
   const clicks=total===73?3:2;
   for(let click=1;click<=clicks;click++){
    await more.click();
    await waitReady();
    assert.equal(urls.length,click+1,'each Load more requests exactly one server page');
    assert.equal(new URL(urls.at(-1),'https://example.invalid').searchParams.get('cursor'),'after-'+(click*20));
    assert.equal(await rows.count(),Math.min((click+1)*20,total));
    assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(node=>node.dataset.playerMatchId)),items.slice(0,Math.min((click+1)*20,total)).map(item=>item.matchId));
   }
   if(total===73)assert.equal(await more.isVisible(),false,'terminal short page hides Load more');
   else assert.equal(await more.isVisible(),true,'remaining history keeps Load more');
   const beforeFilter=urls.length;
   await page.locator('[data-player-matches-season-control] .language-trigger').click();
   await page.locator('[data-player-matches-season-control] [data-menu-value="1"]').click();
   await page.waitForFunction(()=>document.querySelector('[data-detail-matches]')?.getAttribute('aria-busy')==='false');
   assert.equal(urls.length,beforeFilter+1,'season filter requests exactly one bounded server page');
   assert.match(urls.at(-1),/season=1/);
   assert.equal(new URL(urls.at(-1),'https://example.invalid').searchParams.get('cursor'),null,'filter resets pagination');
   const filtered=items.filter(item=>item.season===1);
   assert.equal(await rows.count(),Math.min(20,filtered.length));
   assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(node=>node.dataset.playerMatchId)),filtered.slice(0,20).map(item=>item.matchId));
   await more.click();
   await waitReady();
   assert.equal(urls.length,beforeFilter+2,'filtered Load more requests exactly one page');
   assert.equal(new URL(urls.at(-1),'https://example.invalid').searchParams.get('cursor'),'after-20');
   assert.match(urls.at(-1),/season=1/);
   assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(node=>node.dataset.playerMatchId)),filtered.slice(0,40).map(item=>item.matchId));
   if(filtered.length<=40)assert.equal(await more.isVisible(),false);
   assert.deepEqual(errors,[],'no unhandled browser errors');
   measurements.push({appearances:total,httpGetCount:urls.length,distinctApiRoutes:new Set(urls.map(url=>url.split('?')[0])).size});
  }finally{releaseInitial();await context.close()}
 }
 // S0-32/33/34: compare actual settled empty messages at identical viewport widths.
 // Intercept the public APIs only; no season preparation or database operations.
 for(const width of [390,1440]){
  const context=await browser.newContext({locale:'en',viewport:{width,height:900}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const zero={...world,revision:0,seasonNumber:0,day:0,phase:'unstarted'};
  try{
   await page.route('**/api/world',route=>route.fulfill({json:{world:zero}}));
   await page.route('**/api/players/7',route=>route.fulfill({headers:{'X-FC-CC-Denomination':'cc-denomination-v2'},json:{player:{id:7,display_name:'Synthetic QA Player',first_name:'Synthetic',last_name:'Player',nationality:'ITA',age:24,primary_position:'ST',secondary_positions:[],attributes:{}}}}));
   await page.route('**/api/players/7/stats',route=>route.fulfill({json:{schemaVersion:1,providerId:'authoritative-world',playerId:7,world:zero,status:'empty',reason:'season-zero',seasons:[]}}));
   await page.route('**/api/players/7/matches?*',route=>route.fulfill({json:{schemaVersion:1,providerId:'authoritative-world',playerId:7,world:zero,status:'empty',reason:'season-zero',total:0,filters:{seasons:[],competitions:[]},items:[],nextCursor:null}}));
   await page.route('**/api/players/7/contracts',route=>route.fulfill({json:{schemaVersion:1,playerId:7,status:'empty',contracts:[]}}));
   const positions=[];
   for(const view of ['stats','matches','history']){
    const response=await page.goto('http://app.localhost:2000/players/7?view='+view,{waitUntil:'domcontentloaded'});
    assert.equal(response?.status(),200);
    const panel=page.locator('[data-detail-'+view+'][data-player-'+view+'-empty="true"]');
    await panel.waitFor({state:'visible',timeout:15000});
    const note=panel.locator('[role="status"]');
    await note.waitFor({state:'visible',timeout:15000});
    await page.evaluate(async()=>{await document.fonts.ready});
    assert.ok((await note.textContent()).trim(),view+' empty message');
    if(view==='history')assert.equal(await note.textContent(),'No signed contracts recorded yet.');
    assert.equal(await panel.locator({stats:'.app-player-stats-table-wrap',matches:'.app-player-matches-scroll',history:'.app-player-history-scroll'}[view]).isVisible(),false);
    positions.push(await note.evaluate(el=>{
     const panel=el.closest('[data-detail-panel]'),tabs=document.querySelector('.app-player-detail-tabs');
     const bounds=el.getBoundingClientRect(),style=getComputedStyle(el);
     const range=document.createRange();range.selectNodeContents(el);
     const firstLine=range.getClientRects()[0];
     return {panelOffset:bounds.top-panel.getBoundingClientRect().top,
      textOffset:firstLine.top-tabs.getBoundingClientRect().bottom,fontSize:style.fontSize,lineHeight:style.lineHeight,
      center:bounds.left+bounds.width/2};
    }));
   }
   for(const position of positions.slice(1)){
    for(const key of ['panelOffset','textOffset','center'])
     assert.ok(Math.abs(positions[0][key]-position[key])<=1,width+'px empty message '+key+': '+JSON.stringify(positions));
    assert.equal(positions[0].fontSize,position.fontSize);
    assert.equal(positions[0].lineHeight,position.lineHeight);
   }
   assert.deepEqual(errors,[],'no unhandled empty-view errors');
  }finally{await context.close()}
 }
 console.log('PERF-API-02 '+engine+' Player Matches browser HTTP evidence: '+JSON.stringify({mode:'synthetic intercepted API, no remote D1',measurements}));
 return measurements;
}
