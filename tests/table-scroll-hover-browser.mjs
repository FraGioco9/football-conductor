// While a table scrolls under a still mouse it shows no underline, row highlight
// or tooltip. Synthetic intercepted API only: never touches D1 or user data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPreviewStandings} from '../tools/dev-standings-preview-data.mjs';

const denomination='cc-denomination-v2';
const players=Array.from({length:50},(_,i)=>({id:i+1,display_name:'Player '+(i+1),nationality:'ITA',
 primary_position:'CM',secondary_positions:[],age:22,height_cm:180,preferred_foot:'right',attributes:{passing:50},
 market_value_cc:1000,contract:null,clubKey:'IT-1',clubName:'Example Club'}));
// hover: column whose content reacts; tooltip: the open tooltip expected from it.
const surfaces=[
 {name:'players club link',path:'/players',hover:'.app-player-club-link',underline:true},
 {name:'players nationality',path:'/players',hover:'.app-players-nationality-flag',tooltip:'#app-players-nationality-tooltip'},
 {name:'standings club link',path:'/competitions/it-1/standings?season=1',hover:'#app-standings-body .app-world-standing-club-link',underline:true},
 {name:'standings form',path:'/competitions/it-1/standings?season=1',hover:'#app-standings-body .app-world-form-dot',tooltip:'.app-world-form-tooltip',keyboard:true},
 // No styled effect here: the flag has a native tooltip, which needs a hovered cell.
 {name:'club roster',path:'/clubs/it/1/roster',hover:'.club-roster-table tbody .app-players-nationality-flag'},
 {name:'admin licenses',path:'/admin/licenses',hover:'.admin-licenses-table tbody a',underline:true}
];

// Season 0 has no scores: show five synthetic finished rounds, in this page only.
async function showStandings(page){
 const division=JSON.parse(readFileSync(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'))
  .divisions.find(item=>item.id==='IT-1');
 const played=createPreviewStandings(division,5);
 const fixtures=createPreviewStandings(division,30).fixtures.map(({round,homeId,awayId,homeGoals,awayGoals})=>{
  const marker='N'+String(round).padStart(2,'0'),done=round<=5;
  return {sourceFixtureId:'season:1:IT-1:'+marker+':IT-'+homeId+':IT-'+awayId,phaseId:'league',marker,day:12+round,round,
   homeId,awayId,neutral:false,tieId:null,leg:null,homeGoals:done?homeGoals:null,awayGoals:done?awayGoals:null,
   kickoff:null,afterExtraTime:false,penalties:null};
 });
 const standings=played.rows.map(({club,played,won,drawn,lost,gf,ga,gd,pts,recent})=>({
  club,played,won,drawn,lost,gf,ga,gd,pts,
  recent:recent.map(({result,round,homeId,awayId})=>({result,round,homeId,awayId}))}));
 await page.waitForFunction(()=>window.fcCompetitionContext?.selectedSeason===1&&window.fcCompetitionContextApi&&
  window.fcFixtures);
 // Suspends the ordinary season reader, which would clear the synthetic rows.
 assert.equal(await page.evaluate(()=>window.fcCompetitionContextApi.setDebugSeason(1)),true);
 await page.evaluate(({clubs,fixtures,standings})=>{
  const snapshot={source:'authoritative',worldStatus:'ready',world:{generation:'550e8400-e29b-41d4-a716-446655440000',
   revision:47,seasonNumber:1,day:17,phase:'active'}};
  window.fcWorldState={get:()=>snapshot};
  window.fcCompetitionContext={...window.fcCompetitionContext,seasonData:{season:1,participants:clubs,fixtures,
   postseason:[],results:[],statistics:{standings},provenance:{kind:'authoritative'},status:'partial',currentMatchday:6}};
  window.dispatchEvent(new CustomEvent('fc:competition-context-change',{detail:window.fcCompetitionContext}));
 },{clubs:division.clubs,fixtures,standings});
}

async function mock(context){
 const json=(url,body)=>context.route(url,route=>route.fulfill({json:body,headers:{'X-FC-CC-Denomination':denomination}}));
 await json('**/api/account/permissions',{permissions:['admin.access','admin.world.read','admin.world.write']});
 await json('**/api/players?*',{ccDenomination:denomination,players,count:50,page:1,pageSize:50,totalPages:1});
 await json('**/api/clubs/IT-1/roster',{schemaVersion:1,ccDenomination:denomination,clubKey:'IT-1',count:30,
  players:players.slice(0,30).map(({clubKey,clubName,contract,market_value_cc,...player})=>player)});
 await json('**/api/admin/club-licenses**',{history:[],clubs:Array.from({length:320},(_,i)=>({
  clubKey:['IT','ENG','ES','DE','FR','PT','NL','BR'][Math.floor(i/40)]+'-'+(i%40+1),name:'Example Club '+i,
  accountId:null,accountEmail:null,updatedAt:null,version:0}))});
}

export async function verifyTableScrollHover(browser,{base='http://app.localhost:2000',themes=['dark'],only=''}={}){
 let checks=0;
 for(const theme of themes)for(const surface of surfaces.filter(item=>item.name.includes(only))){
  const label=surface.name+' '+theme;
  const context=await browser.newContext({viewport:{width:1440,height:420}});
  try{
   await context.addInitScript(value=>localStorage.setItem('football-conductor:theme',value),theme);
   await mock(context);
   const page=await context.newPage();
   await page.goto(base+surface.path,{waitUntil:'domcontentloaded'});
   if(surface.path.startsWith('/competitions/'))await showStandings(page);
   const target=page.locator(surface.hover).nth(2);
   await target.waitFor({timeout:15000});
   await target.scrollIntoViewIfNeeded();
   await page.waitForTimeout(400);
   await page.evaluate(({underline,tooltip,hover})=>{
    const lined=node=>[node,...node.querySelectorAll('*')].some(item=>
     [null,'::before'].some(part=>getComputedStyle(item,part).textDecorationLine.includes('underline')));
    window.tableHoverEffect=()=>{
     const hovered=[...document.querySelectorAll(hover+':hover')];
     if(underline)return hovered.some(lined);
     if(!tooltip)return hovered.length>0&&!document.documentElement.hasAttribute('data-table-hover-paused');
     const tip=document.querySelector(tooltip);
     return !!tip&&!tip.hidden&&getComputedStyle(tip).visibility==='visible';
    };
   },surface);
   const effect=()=>page.evaluate(()=>window.tableHoverEffect());
   const point=async()=>{const box=await target.boundingBox();return [box.x+box.width/2,box.y+box.height/2];};
   const [x,y]=await point();
   await page.mouse.move(x,y);
   await page.waitForTimeout(250);
   assert.equal(await effect(),true,label+' reacts to the mouse at rest');

   // Sample each painted frame while the wheel moves the rows.
   await page.evaluate(()=>{
    const state=window.tableScroll={frames:[],moved:0,running:true};
    document.addEventListener('scroll',()=>{state.moved++;},{capture:true,passive:true});
    const sample=()=>{
     if(!state.running)return;
     if(state.moved)state.frames.push(window.tableHoverEffect());
     requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
   });
   // A smooth scroll, then a real wheel: separate notches that also nudge the mouse.
   for(let step=0;step<20;step++){await page.mouse.wheel(0,step<10?17:-17);await page.waitForTimeout(30);}
   for(let step=0;step<6;step++){
    await page.mouse.wheel(0,step<3?60:-60);
    await page.mouse.move(x+step%2,y);
    await page.waitForTimeout(260);
   }
   const {frames,moved}=await page.evaluate(()=>{window.tableScroll.running=false;return window.tableScroll;});
   assert.ok(moved>5,label+' really scrolls: '+moved);
   assert.ok(frames.length>15,label+' samples frames: '+frames.length);
   assert.deepEqual(frames.filter(Boolean),[],label+' shows nothing while scrolling: '+frames.map(Number).join(''));

   await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-table-scrolling'));
   assert.equal(await page.evaluate(([x,y])=>!!document.elementFromPoint(x,y)?.closest('tr,[role="row"]'),[x,y]),true,
    label+' accepts a click under a still mouse');
   assert.equal(await effect(),false,label+' stays quiet until the mouse moves');
   const [x2,y2]=await point();
   // Stay inside the short window: moves outside it are never delivered.
   await page.mouse.move(x2+40,y2+(y2>210?-90:90));
   await page.mouse.move(x2,y2);
   await page.waitForTimeout(250);
   assert.equal(await effect(),true,label+' reacts again after the scroll');

   if(surface.keyboard){
    await page.mouse.move(1,1);
    await page.waitForTimeout(250);
    await target.focus();
    assert.equal(await effect(),true,label+' opens from the keyboard');
    await page.evaluate(()=>document.querySelector('.fc-shell-content-scroll').scrollBy(0,20));
    await page.waitForTimeout(80);
    assert.equal(await effect(),true,label+' stays open for the keyboard');
   }
   checks++;
  }finally{await context.close();}
 }
 return checks;
}
