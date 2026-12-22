import routeRegistry from '../assets/routes-registry.js';
import competitionModel from "../assets/competition-model.js";
import competitionRules from "../assets/competition-rules.js";
import competitionRulesView from "../assets/competition-rules-view.js";
// LOCAL-SHARED-PAGE-QA-01: exercise the real static renderer with isolated DOM stubs.
// This is deterministic runtime-contract QA, NOT a substitute for visual browser QA.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {createPreviewStandings,createPreviewPostseason,createPreviewCoefficientRankings,createPreviewInternationalCup,createPreviewCupSeasonData} from "../tools/dev-standings-preview-data.mjs";
import {it1Demo} from "./fixtures/it-1-demo.mjs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const source=read("assets/competition-page.js");
// The hook exists only in this Node VM, never in the browser-served code.
const marker="  const handle={dispose,ready:null};";
assert.equal(source.split(marker).length,2);
const demoSource=source.replace(marker,
  "  window.__fcFixtureHooks = { createStandingsRow, attachFormTooltips };\n"+marker);
const manifest=JSON.parse(read("competitions/_shared/manifest.json"));

function compactForVM(manifest){
 // Intentionally allow invalid fixtures in the transport: negative tests
 // must reach the real expansion/validation boundary, not fail at setup.
 const templates=[],bySignature=new Map();
 const definitions=(manifest.competitions||[]).map(original=>{
  const template={rules:original.rules,metrics:original.metrics,capabilities:original.capabilities};
  const signature=JSON.stringify(template);let index=bySignature.get(signature);
  if(index===undefined){index=templates.length;templates.push(template);bySignature.set(signature,index)}
  const row={};for(const [key,value] of Object.entries(original))
   if(!['rules','metrics','capabilities'].includes(key))row[key]=value;
  row.templateIndex=index;return row;
 });
 return {catalogFormat:'competition-catalog-dedup-v1',schemaVersion:manifest.schemaVersion,
  approved:manifest.approved,profile:manifest.profile,clubCrests:manifest.clubCrests,
  divisions:manifest.divisions,templates,competitions:definitions};
}

const root="http://127.0.0.1:2000";
test('SEASON-DEV-BANDS: publishing a historical provider snapshot repairs desktop and mobile bands prepared before publication',async()=>{
 const data=structuredClone(manifest),current=data.competitions.find(d=>d.id==='IT-1');
 current.rules.phases[0].rankOutcomes[0].to=2;current.rules.phases[0].rankOutcomes[1].from=3;
 const r=await simulate({division:divisionsForTest('IT-1'),data,devSeason:1});
 const desktop=r.fields.get('app-standings-body').children;
 desktop.forEach((row,index)=>{row.children[0].textContent=String(index+1);r.window.fcStandingsOutcomes.decorate(row,index+1)});
 r.window.fcStandingsMobile.prepare(createPreviewStandings(divisionsForTest('IT-1'),15).rows)();
 const mobile=r.fields.get('app-standings-compact-list').children;
 assert.equal(desktop[1].dataset.standingOutcome,'champion');
 assert.equal(mobile[1].dataset.standingOutcome,'champion');
 const original=manifest.competitions.find(d=>d.id==='IT-1');
 const payload={season:1,rulesVersion:original.rules.version,rulesSnapshot:original.rules,participants:divisionsForTest('IT-1').clubs,fixtures:null,results:[],statistics:null,status:'partial'};
 assert.equal(r.window.fcCompetitionContextApi.replaceSeasonData(payload,r.window.fcCompetitionContext.revision),true);
 assert.equal(desktop[1].dataset.standingOutcome,'sovereign');
 assert.equal(mobile[1].dataset.standingOutcome,'sovereign');
});
test('SEASON-EARLY-PROVIDER: historical bands repair before later shared scripts finish loading',async()=>{
 const data=structuredClone(manifest),current=data.competitions.find(d=>d.id==='IT-1');
 current.rules.phases[0].rankOutcomes[0].to=2;current.rules.phases[0].rankOutcomes[1].from=3;
 let observed='not reached';
 await simulate({division:divisionsForTest('IT-1'),data,devSeason:1,onLoad(window,asset,fields){
  if(!asset.src.endsWith('/competition-fixtures.js'))return;
  window.fcStandingsMobile.prepare(createPreviewStandings(divisionsForTest('IT-1'),15).rows)();
  const original=manifest.competitions.find(d=>d.id==='IT-1');
  const payload={season:1,rulesVersion:original.rules.version,rulesSnapshot:original.rules,participants:divisionsForTest('IT-1').clubs,fixtures:null,results:[],statistics:null,status:'partial'};
  window.fcCompetitionContextApi.replaceSeasonData(payload,window.fcCompetitionContext.revision);
  observed=fields.get('app-standings-compact-list').children[1].dataset.standingOutcome;
 }});
 assert.equal(observed,'sovereign');
});

test('CONFIG-BANDS: standings styling follows edited rank bands instead of route tier',async()=>{
 const data=structuredClone(manifest),d=data.competitions.find(d=>d.id==='IT-1');
 d.rules.phases[0].rankOutcomes[0].to=2;d.rules.phases[0].rankOutcomes[1].from=3;
 const r=await simulate({division:divisionsForTest('IT-1'),data});
 const row=node('tr');r.window.fcStandingsOutcomes.decorate(row,2);
 assert.equal(row.dataset.standingOutcome,'champion');
});
function divisionsForTest(id){return manifest.divisions.find(d=>d.id===id)||manifest.competitions.find(d=>d.id===id)}
test('CONFIG-SUPPLIED-DOMESTIC: clearing supplied data resets table, mobile and qualified bracket',async()=>{
 const division=divisionsForTest('IT-1'),r=await simulate({division,devSeason:1});
 const rows=createPreviewStandings(division,30).rows;
 const payload={season:1,rulesVersion:r.window.fcCompetitionContext.definition.rules.version,participants:division.clubs,fixtures:null,results:[],statistics:{standings:rows},status:'partial'};
 const api=r.window.fcCompetitionContextApi;
 assert.equal(api.replaceSeasonData(payload,r.window.fcCompetitionContext.revision),true);
 assert.equal(r.fields.get('app-postseason-bracket').dataset.postseasonQualified,'true');
 api.clearSeasonData();api.selectSeason(2);
 assert.equal(r.fields.get('app-standings-body').children[0].children[9].textContent,'—');
 assert.equal(r.fields.get('app-postseason-bracket').dataset.postseasonQualified,'false');
});
test('SEASON-2 DOMESTIC: promoted/relegated members hydrate standings, mobile and Postseason together',async()=>{
 for(const [id,other,index] of [['IT-1','IT-2',12],['IT-2','IT-1',2]]){
  const division=divisionsForTest(id),replacement=divisionsForTest(other).clubs[0];
  const r=await simulate({division,devSeason:2,ending:'/?season=2'});
  const oldClub=createPreviewStandings(division,30,2).rows[index].club;
  const rows=createPreviewStandings(division,30,2).rows.map((row,i)=>({
   ...row,club:i===index?replacement:row.club,
   recent:row.recent.map(game=>({
    ...game,homeId:game.homeId===oldClub.clubId?replacement.clubId:game.homeId,
    awayId:game.awayId===oldClub.clubId?replacement.clubId:game.awayId
   }))
  }));
  const payload={
   season:2,rulesVersion:r.window.fcCompetitionContext.definition.rules.version,
   participants:rows.map(row=>row.club),fixtures:null,results:[],
   statistics:{standings:rows},status:'partial'
  };
  const api=r.window.fcCompetitionContextApi;
  assert.equal(api.replaceSeasonData(payload,r.window.fcCompetitionContext.revision),true,id+' valid published participants');
  const desktop=r.fields.get('app-standings-body').children;
  const mobile=r.fields.get('app-standings-compact-list').children;
  const idOf=club=>club.countryId+'-'+club.clubId;
  assert.equal(desktop.length,16,id+' real Season 2 table rows');
  assert.equal(mobile.length,16,id+' real Season 2 mobile rows');
  assert.equal(desktop[index].dataset.worldClub,idOf(replacement),id+' promoted club replaces Season 1 club');
  assert.equal(mobile[index].dataset.worldClub,idOf(replacement),id+' promoted club visible mobile');
  assert.equal(desktop.some(row=>row.dataset.worldClub===idOf(oldClub)),false,id+' no obsolete entrant');
  assert.equal(r.fields.get('app-postseason-bracket').dataset.postseasonQualified,'true',
   id+' knockout model must not erase a valid Season 2 table');
  // A forged club from another country must still fail before touching the
  // mounted bracket or the active Season 2 participant map.
  const invalid=rows.map(row=>({...row}));
  invalid[index]={...invalid[index],club:{...replacement,countryId:'ENG'}};
  assert.throws(()=>r.window.fcPostseason.prepare(invalid),/Invalid postseason participant/);
  assert.equal(r.fields.get('app-postseason-bracket').dataset.postseasonQualified,'true');
  api.selectSeason(1);
  assert.equal(r.fields.get('app-postseason-bracket').dataset.postseasonQualified,'false');
 }
});

test('CONFIG-SUPPLIED: cup standings use composite identities, unresolved ties and clear across seasons',async()=>{
 const cup=manifest.competitions.find(d=>d.id==='int-1');
 const r=await simulate({division:cup,devSeason:1});
 const participants=Array.from({length:24},(_,i)=>({countryId:['IT','ENG','ES'][Math.floor(i/8)],clubId:i%8+1,primaryName:'Club '+i,abbr:'C'+i}));
 const standings=participants.map(club=>({club,played:6,won:2,drawn:2,lost:2,gf:5,ga:5,gd:0,pts:8,recent:[]}));
 const payload={season:1,rulesVersion:cup.rules.version,participants,fixtures:null,results:[],statistics:{standings},status:'partial'};
 const api=r.window.fcCompetitionContextApi;
 assert.equal(api.replaceSeasonData(payload,r.window.fcCompetitionContext.revision),true);
 const rows=r.fields.get('app-standings-body').children;
 assert.equal(rows.length,24);assert.equal(rows[0].dataset.worldClub,'IT-1');assert.equal(rows[8].dataset.worldClub,'ENG-1');
 assert.equal(rows[0].dataset.standingOutcome,'quarterfinals');assert.equal(rows[4].dataset.standingOutcome,'playoff');
 // Desktop and compact mobile must consume the SAME valid 24-club snapshot;
 // the previously-green browser test checked only the unavailable message.
 const compact=r.fields.get('app-standings-compact-list').children;
 assert.equal(compact.length,24,'Real international standings must populate 24 mobile club cards');
 assert.equal(compact[0].dataset.worldClub,'IT-1');
 assert.equal(compact[8].dataset.worldClub,'ENG-1');
 assert.equal(compact[23].dataset.worldClub,'ES-8');
 assert.equal(compact[0].dataset.standingOutcome,'quarterfinals');
 assert.equal(compact[4].dataset.standingOutcome,'playoff');
 assert.equal(compact[0].children[0].children[0].children[2].textContent,'8','Mobile must display the same supplied points as desktop');
 assert.equal(compact.some(li=>li.className.includes('app-world-mobile-empty')),false,'Never show an empty message over a populated snapshot');
 api.selectSeason(2);
 assert.equal(r.fields.get('app-standings-body').children.length,1,'new season cannot retain old participants');
 const emptyMobile=r.fields.get('app-standings-compact-list').children;
 assert.equal(emptyMobile.length,1,'An unpublished international season keeps a visible mobile empty state');
 assert.equal(emptyMobile[0].className,'app-world-mobile-item app-world-mobile-empty');
 assert.equal(emptyMobile[0].children[0].dataset.appI18n,'competitionStandingsEmpty');
});
const ids=["app-divisions","app-competition-badge","app-competition-flag",
 "app-competition-country","app-competition-tier","app-competition-capacity",
 "app-competition-level","app-standings-body","app-standings-caption",
 "app-standings-compact","app-standings-compact-list","app-standings-full",
 "app-search-dialog","division-detail-name","app-postseason-bracket"];

function node(tag){
 const children=[],attrs={};
 const n={
  tagName:tag,children,attrs,dataset:{},className:"",textContent:"",style:{},
  offsetWidth:300,offsetHeight:124,events:{},
  appendChild(item){children.push(item);return item},
  removeAttribute(name){delete attrs[name]},
  append(...items){children.push(...items)},
  replaceChildren(...items){children.splice(0,children.length,...items)},
  querySelector(selector){
   // Minimal descendant class lookup for the standings empty-state reconciliation.
   if(!/^\.[\w-]+$/.test(selector))return null;
   const name=selector.slice(1);
   for(const child of children){
    if(child.className?.split(/\s+/).includes(name))return child;
    const nested=child.querySelector?.(selector);if(nested)return nested;
   }
   return null;
  },
  setAttribute(name,value){attrs[name]=value},
  addEventListener(name,fn){(this.events[name]??=[]).push(fn)},
  emit(name,event={}){for(const fn of this.events[name]??[])fn(event)},
  getBoundingClientRect(){return this.rect??{left:150,right:166,top:220,bottom:236,width:16,height:16}}
 };
 return n;
}

async function simulate({division,ending="/",data=manifest,shell=null,fetchFailure=false,demo=false,testHooks=false,metadata=undefined,devSeason=null,withoutDevSeasons=false,onLoad=null}){
 const loaded=[],requested=[],fields=new Map(),contexts=[];
 const selected=division?.id??"IT-1";
 shell??=read("competitions/"+selected.toLowerCase()+"/index.html");
 const postseasonSlots=[...shell.matchAll(/data-postseason-position="(\d+)"/g)].map(match=>{const item=node("span");item.dataset.postseasonPosition=match[1];return item});
 const postseasonNodes={};
 for(const kind of ['score','row','finalist','resolution','config-slot']){
  const datasetKey='postseason'+kind.split('-').map(part=>part[0].toUpperCase()+part.slice(1)).join('');
  postseasonNodes[kind]=[...shell.matchAll(new RegExp('data-postseason-'+kind+'="([^"<>]+)"','g'))].map(match=>{const item=node('span');item.dataset[datasetKey]=match[1];return item});
 }
 const path="/competitions/"+selected.toLowerCase()+ending;
 const initial=node("main");
 fields.set("main-content",initial);
 const body=node("body");
 const topbar=node("header");
 topbar.rect={left:0,right:390,top:0,bottom:60,width:390,height:60};
 fields.set("fc-shell-topbar",topbar);
 let bodyMarkup="";
 Object.defineProperty(body,"innerHTML",{
  get(){return bodyMarkup},
  set(value){
   bodyMarkup=value;
   for(const id of ids)fields.set(id,node(id==="app-competition-flag"?"svg":"div"));
   fields.get("app-competition-flag").closest=selector=>selector===".app-world-flag-frame"?node("span"):null;

  }
 });
 // The real browser starts with the complete generated route, including its logo.
 body.innerHTML=shell;
 body.className="app-body";
 for(const id of ids)if(!shell.includes('id="'+id+'"')&&!id.startsWith('app-standings-compact')&&id!=='app-standings-full')fields.delete(id);
 const standings=node("div");
 const standingsShell=shell.slice(shell.indexOf('id="competition-panel-standings"'));
 let standingsMarkup=standingsShell.match(/<div class="app-world-standings">[\s\S]*?<\/table>\s*<\/div>\s*<\/div>/)?.[0];
 Object.defineProperty(standings,"outerHTML",{get(){return standingsMarkup},set(value){standingsMarkup=value;for(const id of ['app-standings-compact','app-standings-compact-list','app-standings-full'])fields.set(id,node('div'));}});
 const document={
  events:{},activeElement:null,
  addEventListener(name,fn){(this.events[name]??=[]).push(fn)},
  emit(name,event){for(const fn of this.events[name]??[])fn(event)},
  documentElement:{dataset:devSeason===null?{}:withoutDevSeasons?{fcDevCurrentSeason:String(devSeason)}:{fcDevSeasons:"1,2,3,4",fcDevCurrentSeason:String(devSeason)}},
  currentScript:{src:root+"/assets/competition-page.js"},
  head:{
   append(...assets){for(const asset of assets)this.appendChild(asset)},
   appendChild(asset){
    if(asset.tagName==="link")return; // Stylesheets are not executable script loads.
    loaded.push(new URL(asset.src).pathname);
    contexts.push(window.fcCompetitionContext);onLoad?.(window,asset,fields);
    // A loaded script is recorded here; it is not executed in this DOM stub.
    asset.onload?.();
   }
  },
  body,
  querySelector(selector){
   if(selector==='meta[name="fc-competition"]')return metadata===null?null:{content:metadata??selected};
   if(selector==='meta[name="fc-division"]')return division?.category==="international"?null:{content:selected};
   if(selector===".fc-shell-topbar")return topbar;
   if(selector==='#app-standings-compact-list .app-world-mobile-empty .app-competition-status')
    return fields.get('app-standings-compact-list')?.querySelector('.app-world-mobile-empty')?.querySelector('.app-competition-status')??null;
   if(selector===".app-world-standings"||selector==="#competition-panel-standings > .app-world-standings")return standingsMarkup?standings:null;
   return null;
  },
  querySelectorAll(selector){
   if(selector==="[data-postseason-position]")return postseasonSlots;
   const kind=selector.match(/^\[data-postseason-(score|row|finalist|resolution|config-slot)\]$/)?.[1];
   return kind?postseasonNodes[kind]:[];
  },
  getElementById(id){return fields.get(id)??null},
  createElement(tag){return node(tag)}
 };
 const address=new URL(root+path);const location={href:address.href,pathname:address.pathname};
 const fakeFetch=async url=>{
  const u=new URL(url);
  requested.push(u.pathname);
  if(fetchFailure)return {ok:false};
  if(u.pathname==="/competitions/_shared/compact.json")
   return {ok:true,json:async()=>compactForVM(data)};
  return {ok:false};
 };
 const window={fcDebugEnabled:devSeason!==null,fcRoutesRegistry:routeRegistry,fcCompetitionModel:competitionModel,fcCompetitionRules:competitionRules,fcCompetitionRulesView:competitionRulesView,location,innerWidth:390,innerHeight:600,events:{},
  addEventListener(name,fn){(this.events[name]??=[]).push(fn)},
  dispatchEvent(event){this.emit(event.type,event)},
  emit(name,event){for(const fn of this.events[name]??[])fn(event)}};
 // Browser production exposes MutationObserver. This isolated VM has no DOM
 // mutation engine, so retain the API shape without inventing mutation events;
 // browser QA exercises the real observer and hydration transitions.
 const MutationObserver=class{constructor(callback){this.callback=callback}observe(){}disconnect(){}};
 runInNewContext(demo||testHooks?demoSource:source,{document,window,URL,fetch:fakeFetch,setTimeout,clearTimeout,MutationObserver,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}}});
 // Flush fetch, DOM filling, and the four sequential script-load promises.
 await new Promise(resolve=>setImmediate(resolve));
 await new Promise(resolve=>setImmediate(resolve));
 if(demo){
  assert.equal(selected,"IT-1");
  assert.ok(window.__fcFixtureHooks,"VM-only hooks must be present");
  const clubs=new Map(division.clubs.map(club=>[club.clubId,club]));
  assert.equal(it1Demo.length,16);
  const rows=it1Demo.map((sample,index)=>
   window.__fcFixtureHooks.createStandingsRow(clubs.get(sample[0]),sample,index+1));
  fields.get("app-standings-body").replaceChildren(...rows);
  window.__fcFixtureHooks.attachFormTooltips(clubs);
  const caption=fields.get("app-standings-caption");
  caption.dataset.appI18n="standingsFilledCaption";
  caption.textContent="League standings and recent form.";
 }
 return {document,fields,loaded,requested,body,window,contexts,postseasonSlots,postseasonNodes};
}

test("SHARED-QA-01: explicit DEV seasons hydrate canonical club identities on every route",async()=>{
 for(const division of manifest.divisions){
  for(const ending of ["","/","/index.html"]){
   const r=await simulate({division,ending,devSeason:1});
   assert.deepEqual(r.requested,[
    "/competitions/_shared/compact.json"
   ],division.id+ending);
   assert.deepEqual(r.loaded,[
    "/assets/world-calendar-model.js","/assets/competition-rules.js","/assets/competition-rules-view.js","/assets/provider-selectors-bootstrap.mjs","/assets/landing.js","/assets/app.js",
    "/assets/app-search.js","/assets/club-crests.js","/assets/competition-tabs.js","/assets/competition-history.js","/assets/competition-fixtures.js","/assets/competition-stats.js","/assets/competition-awards.js"
   ],division.id+ending);
   assert.equal(r.fields.get("division-detail-name").textContent,division.name);
   assert.ok(r.fields.get("app-competition-badge"),"initial logo host is preserved");
   assert.equal(r.fields.get("app-competition-flag").tagName,"svg");
   assert.ok(r.fields.get("app-competition-flag").closest(".app-world-flag-frame"));
   assert.ok(r.body.innerHTML.includes('id="app-competition-flag" aria-hidden="true" focusable="false" width="25" height="20"'));
   assert.equal(r.fields.get("app-competition-country").dataset.worldCountry,division.countryId);
   assert.equal(r.fields.get("app-competition-tier").dataset.appI18n,
    division.tier===1?"divisionTier1":"divisionTier2");
   assert.equal(r.fields.get("app-competition-capacity").textContent,"16");
   assert.equal(r.fields.get("app-competition-level").textContent,String(division.tier));
   const rows=r.fields.get("app-standings-body").children;
   assert.equal(rows.length,16,division.id);
   const mobileRows=r.fields.get("app-standings-compact-list").children;
   assert.equal(mobileRows.length,16,"mobile rows match canonical table");
   assert.deepEqual(mobileRows.map(x=>x.dataset.worldClub),
     rows.map(x=>x.dataset.worldClub));
   assert.ok(!r.body.innerHTML.includes('id="app-standings-layout-switch"'));
   assert.ok(!r.body.innerHTML.includes('id="app-standings-show-full"'));
   for (const [width,isMobile] of [[320,true],[390,true],[620,true],[621,false],[800,false]]) {
     r.window.innerWidth=width;
     r.window.emit("resize");
     assert.equal(r.fields.get("app-standings-compact").hidden,!isMobile,division.id+" "+width);
     assert.equal(r.fields.get("app-standings-full").hidden,isMobile,division.id+" "+width);
   }
   r.window.innerWidth=390;
   r.window.emit("resize");
   assert.equal(mobileRows[0].children[0].tagName,"details");
   assert.equal(mobileRows[0].children[0].children[0].tagName,"summary");
   for(let i=0;i<mobileRows.length;i++){
    const identity=mobileRows[i].children[0].children[0].children[1];
    assert.equal(identity.children[0]?.dataset.clubCrest,division.countryId+'-'+division.clubs[i].clubId,'Mobile identity exposes its crest host');
    assert.equal(identity.children[1]?.textContent,division.clubs[i].primaryName,'Mobile club name remains beside its crest');
    assert.equal(identity.children[0].dataset.clubCrestPending,Object.hasOwn(manifest.clubCrests,division.countryId+'-'+division.clubs[i].clubId)?'true':undefined,'Initial mobile loading state exists before image renderer');
   }
   const detailsPanel=mobileRows[0].children[0].children[1];
   assert.equal(detailsPanel.children.length,1,"mobile expansion includes stats only");
   assert.equal(detailsPanel.children[0].className,"app-world-mobile-stats");
   assert.equal(detailsPanel.children[0].children.length,8);
   assert.equal(mobileRows[0].children[0].children[0].children[2].textContent,"—");
   const preview=false; // ordinary pages never render sample results
   const clubs=preview ? new Map(division.clubs.map(c=>[c.clubId,c])) : null;
   for(let i=0;i<16;i++){
    const row=rows[i],club=preview ? clubs.get(Number(row.dataset.worldClub.split("-")[1])) : division.clubs[i];
    assert.ok(club.primaryName,"Expected an approved primary club name");
    assert.equal(row.dataset.worldClub,club.countryId+"-"+club.clubId);
    assert.equal(row.children.length,11,division.id);
    assert.equal(row.children[1].children.length,1);
    const identity=row.children[1].children[0];
    assert.equal(identity.className,"app-world-club-identity");
    assert.equal(identity.children.length,2);
    const crest=identity.children[0],name=identity.children[1];
    assert.equal(crest.className,"app-world-club-crest-placeholder");
    assert.equal(crest.dataset.clubCrest,club.countryId+"-"+club.clubId);
    assert.equal(crest.dataset.clubCrestPending,Object.hasOwn(manifest.clubCrests,row.dataset.worldClub)?'true':undefined,'Initial desktop loading state exists before image renderer');
    assert.equal(crest.attrs["aria-hidden"],"true");
    assert.equal(name.className,"app-world-club-name app-world-standing-club-link");
    assert.equal(name.href,"/clubs/"+club.countryId.toLowerCase()+"/"+club.clubId+"/overview");
    assert.equal(name.textContent,club.primaryName);
    // Approved primary and full names may legitimately be identical.
    if(preview){
     assert.equal(row.children[0].textContent,String(i+1));
     assert.equal(row.children[2].textContent,"15");
     const numbers=row.children.slice(3,10).map(cell=>Number(cell.textContent));
     const [w,d,l,gf,ga,gd,pts]=numbers;
     assert.equal(w+d+l,15);
     assert.equal(gd,gf-ga);
     assert.equal(row.children[8].className,"app-world-stat-value");
     assert.equal(pts,3*w+d);
     const form=row.children[10].children[0];
     assert.equal(form.className,"app-world-form-strip");
     assert.equal(form.children.length,5);
     if(i===0)assert.deepEqual(
      form.children.map(dot=>dot.className.split(" ").find(cls=>/^app-world-form-[wdl]$/.test(cls)).slice(-1).toUpperCase()),
      it1Demo[0][6].split("").reverse(),"demo order must be newest first");
     for(const [index,dot] of form.children.entries()){
      assert.equal(dot.tagName,"button");
      assert.equal(dot.type,"button");
      assert.ok(dot.events.focus?.length);
      assert.ok(dot.events.click?.length);
      assert.ok(dot.events.pointerenter?.length);
      assert.match(dot.className,/app-world-form-(w|d|l)/);
      assert.ok(dot.dataset.appI18n);
      assert.ok(dot.dataset.appAria);
      assert.equal(dot.className.includes("app-world-form-last"),index===0,
       "only the leftmost form square is the most recent match");
      assert.equal(dot.dataset.appAria.endsWith("Latest"),index===0);
      assert.equal(dot.attrs["aria-label"].includes("latest match"),index===0);
     }
    }else{
     assert.equal(row.children.filter(cell=>cell.textContent==="—").length,10);
    }
   }
   assert.equal(r.fields.get("app-standings-caption").dataset.appI18n,undefined);
   assert.equal(r.body.children.filter(node=>node.attrs.role==="tooltip").length,0);
   assert.equal(r.body.className,"app-body");
   assert.ok(!r.body.children.some(child=>child.attrs.role==="alert"));
  }
 }
});

test("DEMO-IT1: isolated fixture ranking is internally consistent",async()=>{
 const preview=await simulate({division:manifest.divisions.find(d=>d.id==="IT-1"),demo:true});
 const rows=preview.fields.get("app-standings-body").children;
 assert.equal(rows.length,16);
 assert.deepEqual([...rows].map(row=>Number(row.children[0].textContent)),
  Array.from({length:16},(_,i)=>i+1));
 const idsSeen=new Set(rows.map(row=>row.dataset.worldClub));
 assert.equal(idsSeen.size,16);
 let wins=0,losses=0,goalsFor=0,goalsAgainst=0,draws=0;
 let previousPoints=Infinity;
 for(const row of rows){
  const numbers=row.children.slice(3,10).map(cell=>Number(cell.textContent));
  const [w,d,l,gf,ga,gd,points]=numbers;
  wins+=w;draws+=d;losses+=l;goalsFor+=gf;goalsAgainst+=ga;
  assert.ok(points<=previousPoints,"demo is ranked by sample points");
  previousPoints=points;
 }
 assert.equal(wins,losses);
 assert.equal(goalsFor,goalsAgainst);
 assert.equal(draws%2,0);
 assert.ok(!preview.bodyMarkup?.includes("app-standings-demo"));
 const other=await simulate({division:manifest.divisions.find(d=>d.id==="IT-2")});
 assert.equal(other.fields.get("app-standings-caption").dataset.appI18n,undefined);
 assert.ok(other.fields.get("app-standings-body").children.every(
  row=>row.children.filter(cell=>cell.textContent==="—").length===10));
});

test("DEMO-TOOLTIP-01: match context, hover, focus, tap, viewport clipping and dismissal",async()=>{
 const r=await simulate({division:manifest.divisions.find(d=>d.id==="IT-1"),demo:true});
 const tooltip=r.body.children.find(child=>child.attrs.role==="tooltip");
 assert.ok(tooltip,"one tooltip is outside both scrolling containers");
 assert.equal(tooltip.id,"app-world-form-tooltip");
 assert.equal(tooltip.hidden,true);
 const rows=r.fields.get("app-standings-body").children;
 const squares=rows[0].children[10].children[0].children;
 assert.equal(squares.length,5);
 const newest=squares[0],oldest=squares[4];
 const metadata=tooltip.children[0],scoreline=tooltip.children[1],context=tooltip.children[2];
 assert.equal(metadata.children.length,1);
 assert.equal(metadata.children[0].children[0].dataset.appI18n,"standingsTooltipRound");
 assert.equal(context.children.length,2);
 newest.emit("pointerenter",{pointerType:"mouse"});
 assert.equal(tooltip.hidden,false);
 assert.equal(newest.attrs["aria-describedby"],"app-world-form-tooltip");
 // After a mouse click the button can retain focus; pointer exit must still dismiss.
 r.document.activeElement=newest;
 newest.emit("focus");
 newest.emit("click");
 newest.emit("pointerleave",{pointerType:"mouse"});
 assert.equal(newest.attrs["aria-describedby"],undefined);
 assert.equal(tooltip.className,"app-world-form-tooltip is-closing");
 tooltip.emit("animationend",{target:tooltip,animationName:"app-world-tooltip-out"});
 assert.equal(tooltip.hidden,true);
 r.document.activeElement=null;
 newest.emit("pointerenter",{pointerType:"mouse"});
 assert.equal(metadata.children[0].children[1].textContent,"15");
 assert.match(scoreline.children[1].children.map(part=>part.textContent).join(""),/^(?:1 – 2|2 – 1|1 – 1)$/);
 assert.ok(scoreline.children[0].textContent);
 assert.ok(scoreline.children[2].textContent);
 assert.notEqual(scoreline.children[0].textContent,scoreline.children[2].textContent);
 assert.notEqual(context.children[0].hidden,context.children[1].hidden);
 assert.ok(Number.parseInt(tooltip.style.left,10)>=8);
 assert.ok(Number.parseInt(tooltip.style.top,10)>=8);
 // Reselecting the oldest sample updates the round and keeps a single description.
 oldest.emit("focus");
 assert.equal(newest.attrs["aria-describedby"],undefined);
 assert.equal(oldest.attrs["aria-describedby"],"app-world-form-tooltip");
 assert.equal(metadata.children[0].children[1].textContent,"11");
 oldest.emit("blur");
 assert.equal(tooltip.className,"app-world-form-tooltip is-closing");
 assert.equal(tooltip.hidden,false,"closing animation must complete before hiding");
 assert.equal(tooltip.attrs["aria-hidden"],"true");
 tooltip.emit("animationend",{target:tooltip,animationName:"app-world-tooltip-out"});
 assert.equal(tooltip.hidden,true);
 assert.equal(oldest.attrs["aria-describedby"],undefined);
 // A tap opens and a second tap on the same button closes.
 newest.emit("pointerdown",{pointerType:"touch"});
 newest.emit("focus");
 newest.emit("click");
 assert.equal(tooltip.hidden,false);
 newest.emit("pointerdown",{pointerType:"touch"});
 newest.emit("click");
 assert.equal(tooltip.className,"app-world-form-tooltip is-closing");
 tooltip.emit("animationend",{target:tooltip,animationName:"app-world-tooltip-out"});
 assert.equal(tooltip.hidden,true);
 newest.emit("focus");
 let stopped=false;
 r.document.emit("keydown",{key:"Escape",stopPropagation(){stopped=true}});
 assert.ok(stopped);
 assert.equal(tooltip.className,"app-world-form-tooltip is-closing");
 tooltip.emit("animationend",{target:tooltip,animationName:"app-world-tooltip-out"});
 assert.equal(tooltip.hidden,true);
 newest.emit("focus");
 r.document.emit("pointerdown",{target:rows[0]});
 assert.equal(tooltip.className,"app-world-form-tooltip is-closing");
 tooltip.emit("animationend",{target:tooltip,animationName:"app-world-tooltip-out"});
 assert.equal(tooltip.hidden,true);
 // A trigger near the topbar must open below it, never across the header.
 newest.rect={left:375,right:390,top:146,bottom:162,width:15,height:16};
 newest.emit("focus");
 assert.equal(tooltip.style.left,"82px");
 assert.equal(tooltip.style.top,"170px");
 assert.ok(Number.parseInt(tooltip.style.top,10)>=r.fields.get("fc-shell-topbar").rect.bottom+8);
 r.window.emit("resize");
 assert.equal(tooltip.hidden,false);
 // Responsive topbar heights are measured dynamically on each scroll/resize.
 r.fields.get("fc-shell-topbar").rect.bottom=78;
 newest.rect={left:150,right:166,top:220,bottom:236,width:16,height:16};
 r.window.emit("scroll");
 assert.equal(tooltip.style.top,"88px");
 assert.ok(Number.parseInt(tooltip.style.top,10)>=78+8);
 // At the very top, the trigger is occluded by the fixed header.
 newest.rect={left:150,right:166,top:28,bottom:44,width:16,height:16};
 r.window.emit("scroll");
 assert.equal(tooltip.className,"app-world-form-tooltip is-closing");
 tooltip.emit("animationend",{target:tooltip,animationName:"app-world-tooltip-out"});
 assert.equal(tooltip.hidden,true);
 assert.equal(newest.attrs["aria-describedby"],undefined);
 // A short viewport which cannot fit the full fixed-height tooltip fails closed.
 r.window.innerHeight=200;
 newest.rect={left:150,right:166,top:105,bottom:121,width:16,height:16};
 newest.emit("focus");
 assert.equal(tooltip.className,"app-world-form-tooltip is-closing");
 tooltip.emit("animationend",{target:tooltip,animationName:"app-world-tooltip-out"});
 assert.equal(tooltip.hidden,true);
 r.window.innerHeight=600;
 r.fields.get("fc-shell-topbar").rect.bottom=60;
 // At narrow and desktop widths the horizontal position stays within bounds.
 for (const viewport of [320,390,1280]) {
  r.window.innerWidth=viewport;
  newest.rect={left:viewport-15,right:viewport,top:146,bottom:162,width:15,height:16};
  newest.emit("focus");
  assert.equal(tooltip.style.top,"170px");
  assert.ok(Number.parseInt(tooltip.style.left,10)>=8);
  assert.ok(Number.parseInt(tooltip.style.left,10)+tooltip.offsetWidth<=viewport-8);
 }
 newest.rect={left:400,right:416,top:220,bottom:236,width:16,height:16};
 r.window.innerWidth=390;
 r.window.emit("scroll");
 assert.equal(tooltip.className,"app-world-form-tooltip is-closing","off-screen tooltip animates out");
 tooltip.emit("animationend",{target:tooltip,animationName:"app-world-tooltip-out"});
 assert.equal(tooltip.hidden,true,"off-screen tooltip dismissed");
 assert.equal(newest.attrs["aria-describedby"],undefined);
});

test("SHARED-QA-01: invalid, approved or unavailable data fails closed",async()=>{
 const approved=structuredClone(manifest);approved.approved=true;
 const repeated=structuredClone(manifest);repeated.divisions[1].clubs[0]=repeated.divisions[0].clubs[0];
 const short=structuredClone(manifest);short.divisions[0].clubs.pop();
 const badProfile=structuredClone(manifest);badProfile.profile.format.phases.push({id:"final",type:"knockout"});
 const badRules=structuredClone(manifest);badRules.profile.rules.promotion=3;
 const badName=structuredClone(manifest);badName.divisions[0].clubs[0].primaryName=42;
 for(const options of [{data:badProfile},{data:badRules},{data:approved},{data:repeated},{data:short},{data:badName},{fetchFailure:true},
  {shell:"<html><body class=\"app-body\"></body></html>"}]){
  const r=await simulate({division:manifest.divisions[0],...options});
  assert.equal(r.loaded.length,0,"no scripts should execute after a validation error");
  assert.equal(r.body.children.length,0,"preserve the surrounding shell");
  const error=r.fields.get("main-content").children[0];
  assert.equal(error.attrs.role,"alert");
  assert.equal(r.fields.get("main-content").children[1].href,"/competitions","Fatal-error recovery uses canonical competition route");
 }
});


test("STANDINGS-OUTCOMES: all divisions share rank bands across desktop and mobile, unknown ranks stay neutral",async()=>{
 for(const division of manifest.divisions){
  const r=await simulate({division,testHooks:true});
  const expected=division.tier===1
   ?['champion','sovereign','sovereign','federation','federation','federation',...Array(6).fill(''),...Array(2).fill('playout'),...Array(2).fill('relegated')]
   :[...Array(2).fill('promoted'),...Array(4).fill('playoff'),...Array(10).fill('')];
  const desktop=r.fields.get('app-standings-body').children;
  const mobile=r.fields.get('app-standings-compact-list').children;
  assert.ok(desktop.every(row=>!row.dataset.standingOutcome),division.id+' unknown desktop');
  assert.ok(mobile.every(row=>!row.dataset.standingOutcome),division.id+' unknown mobile');
  const ranked=division.clubs.map((club,index)=>({club,position:index+1,played:0,won:0,drawn:0,lost:0,gf:0,ga:0,gd:0,pts:0,recent:[]}));
  r.window.fcStandingsMobile.prepare(ranked)();
  for(let i=0;i<16;i++){
   const row=r.window.__fcFixtureHooks.createStandingsRow(division.clubs[i],it1Demo[0],i+1);
   assert.equal(row.dataset.standingOutcome||'',expected[i],division.id+' desktop '+(i+1));
   const item=r.fields.get('app-standings-compact-list').children[i];
   assert.equal(item.dataset.standingOutcome||'',expected[i],division.id+' mobile '+(i+1));
   if(expected[i]){
    assert.equal(row.attrs['aria-describedby'],'standings-outcome-'+expected[i]);
    assert.equal(item.attrs['aria-describedby'],'standings-outcome-'+expected[i]);
   }
  }
  const html=read('competitions/'+division.id.toLowerCase()+'/index.html');
  for(const outcome of new Set(expected.filter(Boolean)))assert.ok(html.includes('id="standings-outcome-'+outcome+'"'),division.id+' legend '+outcome);
 }
});


test("POSTSEASON: final participants appear only after 30 rounds and reset across seasons",async()=>{
 for(const division of manifest.divisions){
  const r=await simulate({division});
  assert.ok(r.window.fcPostseason,division.id+' API');
  const bracket=r.fields.get('app-postseason-bracket');
  assert.equal(bracket.dataset.postseasonQualified,'false');
  const positions=division.tier===1?[13,14]:[3,6,4,5];
  assert.deepEqual(r.postseasonSlots.map(slot=>Number(slot.dataset.postseasonPosition)),positions);
  const html=read('competitions/'+division.id.toLowerCase()+'/index.html');
  assert.ok(html.indexOf('id="competition-tab-standings"')<html.indexOf('id="competition-tab-postseason"'));
  assert.ok(html.indexOf('id="competition-tab-postseason"')<html.indexOf('id="competition-tab-fixtures"'));
  assert.ok(html.includes('data-app-i18n="'+(division.tier===1?'competitionTabPlayout':'competitionTabPlayoffs')+'"'));
  const panel=html.split('id="competition-panel-postseason"')[1].split('id="competition-panel-fixtures"')[0];
  for(const key of new Set([...panel.matchAll(/data-app-i18n="([A-Za-z0-9]+)"/g)].map(m=>m[1])))
   assert.equal((read('assets/app.js').match(new RegExp('^      '+key+':','gm'))||[]).length,5,key);
  assert.doesNotMatch(panel,/>[0-9]+[–—-][0-9]+</,'no invented score');
  assert.doesNotMatch(panel,/Participants|postseasonPending|postseasonQualified/);
  const rounds=[...panel.matchAll(/data-postseason-round="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(rounds,division.tier===1?['playout']:['semifinals','final']);
  assert.doesNotMatch(panel,/data-postseason-(filter|help|outcome)|postseasonTie/);
  assert.doesNotMatch(panel,/app-knockout-left|app-knockout-right/);
  const before=createPreviewStandings(division,29,1).rows;
  r.window.fcPostseason.prepare(before)();
  assert.ok(r.postseasonSlots.every(slot=>!slot.children.some(c=>c.dataset.clubCrest)));
  const reset=r.window.fcPostseason.snapshot();
  r.window.fcDevPreviewMode=true;
  assert.equal(r.window.fcCompetitionContextApi.setDebugSeason(2),true,'later seasons need DEV authority');
  for(const season of [1,2]){
   // The page selects the season before its participants are prepared.
   r.window.fcCompetitionContextApi.selectSeason(season);
   assert.equal(r.window.fcCompetitionContext.selectedSeason,season);
   const final=createPreviewStandings(division,30,season).rows;
   r.window.fcPostseason.prepare(final)();
   assert.equal(bracket.dataset.postseasonQualified,'true');
   for(const slot of r.postseasonSlots){
    const club=final[Number(slot.dataset.postseasonPosition)-1].club;
    assert.equal(slot.children[0].dataset.clubCrest,club.countryId+'-'+club.clubId);
    assert.equal(slot.children[1].textContent,club.primaryName);
   }
   const invalid=final.map(row=>({...row}));invalid[1].club=invalid[0].club;
   assert.throws(()=>r.window.fcPostseason.prepare(invalid),/Invalid postseason/);
  }
  reset();assert.equal(bracket.dataset.postseasonQualified,'false');
  assert.ok(r.postseasonSlots.every(slot=>!slot.children.some(c=>c.dataset.clubCrest)));
 }
});


test('POSTSEASON-RESULTS: all divisions render staged scores, finalists and winner and clear future results on rollback',async()=>{
 for(const division of manifest.divisions){
  const r=await simulate({division}),api=r.window.fcPostseason;
  for(const day of [30,31,32,33,31,30]){
   const rows=createPreviewStandings(division,Math.min(day,30),1).rows;
   const results=createPreviewPostseason(division,day,1);
   api.prepare(rows,results)();
   const before=r.postseasonNodes.score.map(n=>n.textContent);
   const invalid=JSON.parse(JSON.stringify(results));invalid.divisionId='INVALID';
   assert.throws(()=>api.prepare(rows,invalid),/Invalid postseason/);
   assert.deepEqual(r.postseasonNodes.score.map(n=>n.textContent),before,'Invalid results never partially update the bracket');
   const restore=api.snapshot();api.prepare(null)();restore();
   assert.deepEqual(r.postseasonNodes.score.map(n=>n.textContent),before,'Snapshot restores results with qualified clubs');
   for(const score of r.postseasonNodes.score){
    const [rawId,side,metric]=score.dataset.postseasonScore.split(':');
    const id=rawId.replace(/^postseason-/,'');
    let expected=null;
    assert.ok((id==='final'?['final']:['first','second']).includes(metric));
    if(id==='final')expected=results.final?.[side==='home'?'homeGoals':'awayGoals'];
    else{
     const game=results.ties.find(t=>t.id===id)?.legs[metric==='first'?0:1],clubId=rows[Number(side)-1].club.clubId;
     if(game)expected=game.homeId===clubId?game.homeGoals:game.awayGoals;
    }
    assert.equal(score.textContent,expected==null?'':String(expected),division.id+'/'+day+'/'+score.dataset.postseasonScore);
   }
   for(const slot of r.postseasonNodes.finalist){
    if(results.final)assert.equal(slot.children[0].dataset.clubCrest,division.countryId+'-'+results.final[slot.dataset.postseasonFinalist+'Id']);
    else assert.ok(slot.children.every(child=>!child.dataset.clubCrest));
   }
   for(const row of r.postseasonNodes.row){
    const [rawId,side]=row.dataset.postseasonRow.split(':');
    const id=rawId.replace(/^postseason-/,'');
    const tie=results.ties.find(item=>item.id===id);
    const winnerId=id==='final'?results.final?.winnerId:tie?.winnerId;
    const clubId=id==='final'?results.final?.[side+'Id']:rows[Number(side)-1].club.clubId;
    assert.equal(row.dataset.postseasonWinner,String(Boolean(winnerId&&clubId===winnerId)));
   }
  }
  api.prepare(null)();assert.ok(r.postseasonNodes.score.every(s=>s.textContent===''));
 }
});


// Removing generic initialization or the revision lease must break these cases.
test('CONTEXT: all 18 routes publish their own immutable empty context before any panel script',async()=>{
 for(const definition of manifest.competitions){
  const r=await simulate({division:definition});
  const count=definition.category==='international'?14:13;
  assert.equal(r.loaded.length,count,definition.id);
  assert.equal(new Set(r.loaded).size,count,'one initialization per shared module');
  assert.ok(r.contexts.every(c=>c?.definition.id===definition.id),'context precedes consumers');
  assert.equal(r.window.faCompetitionContext,undefined,'retired context global is not installed');
  assert.equal(r.window.faCompetitionContextApi,undefined,'retired context API global is not installed');
  const c=r.window.fcCompetitionContext;
  assert.equal(c.definition.id,definition.id);assert.equal(c.selectedSeason,1);assert.equal(c.seasonData,null);
  assert.ok(Object.isFrozen(c)&&Object.isFrozen(c.definition.rules.phases));
  if(definition.category==='international'){
   assert.equal(r.window.fcCompetitionDivision,undefined);
   assert.equal(r.window.fcPostseason,undefined);
   assert.ok(r.fields.get('app-standings-body').children.every(n=>!n.dataset.worldClub));
  }
 }
});
test('CONTEXT: invalid metadata and stale manifests never initialize another competition',async()=>{
 const stale=structuredClone(manifest);stale.schemaVersion=1;
 for(const options of [{metadata:null},{metadata:'UNKNOWN'},{metadata:'BR-1'},{ending:'/not-a-view'},{data:stale}]){
  const r=await simulate({division:manifest.divisions.find(d=>d.id==='IT-1'),...options});
  assert.equal(r.loaded.length,0);assert.equal(r.window.fcCompetitionContext,undefined);
 }
});
test('CONTEXT: a changed season invalidates pending provider revisions and clears supplied data',async()=>{
 const r=await simulate({division:manifest.divisions[0],devSeason:3,ending:"/?season=1"});
 const api=r.window.fcCompetitionContextApi;
 assert.ok(api,'shared context lifecycle');
 const seen=[];r.window.addEventListener('fc:competition-context-change',e=>seen.push(e.detail));
 const retired=[];r.window.addEventListener('fa:competition-context-change',e=>retired.push(e.detail));
 const payload={season:1,rulesVersion:'domestic-top-v1',participants:structuredClone(manifest.divisions[0].clubs),fixtures:[],results:[],statistics:null,status:'partial'};
 const old=r.window.fcCompetitionContext.revision;
 assert.equal(api.replaceSeasonData(payload,old),true);
 payload.participants[0]={...payload.participants[0],primaryName:'changed externally'};
 assert.notEqual(r.window.fcCompetitionContext.seasonData.participants[0].primaryName,'changed externally');
 api.selectSeason(2);
 assert.equal(r.window.fcCompetitionContext.selectedSeason,2);assert.equal(r.window.fcCompetitionContext.seasonData,null);
 assert.equal(api.replaceSeasonData({...payload,season:2},old),false,'late work cannot publish');
 assert.ok(seen.length>=2);assert.ok(seen.every(Object.isFrozen));
 assert.deepEqual(retired,[],'retired competition context event is not emitted');
 const revision=r.window.fcCompetitionContext.revision;
 r.document.documentElement.dataset.fcDevCurrentSeason='0';
 r.window.emit('fc:dev-progress-change',{detail:{season:0}});
 assert.equal(r.window.fcCompetitionContext.selectedSeason,1);
 assert.equal(r.window.fcCompetitionContext.seasonData,null);
 assert.ok(r.window.fcCompetitionContext.revision>revision);
 assert.equal(api.replaceSeasonData(payload,r.window.fcCompetitionContext.revision),false,'inactive simulation rejects late data');
});

test('CONTEXT: later domestic seasons accept verified same-country replacement identities',async()=>{
 const division=divisionsForTest('IT-1'),reserve=divisionsForTest('IT-2').clubs.find(c=>c.clubId===17);
 assert.ok(reserve);
 const r=await simulate({division,devSeason:3,ending:'/?season=2'});
 const api=r.window.fcCompetitionContextApi;
 assert.equal(r.window.fcCompetitionContext.selectedSeason,2);
 const participants=[...division.clubs.slice(0,-1),reserve];
 const base={rulesVersion:r.window.fcCompetitionContext.definition.rules.version,participants,fixtures:null,results:[],statistics:null,status:'partial'};
 assert.equal(api.replaceSeasonData({...base,season:2},r.window.fcCompetitionContext.revision),true,
  'Season 2 permits an authenticated provider to supply promoted same-country members');
 api.selectSeason(1);
 assert.equal(api.replaceSeasonData({...base,season:1},r.window.fcCompetitionContext.revision),false,
  'Season 1 retains its exact opening catalogue');
 const foreign={...reserve,countryId:'ENG'};
 api.selectSeason(2);
 assert.equal(api.replaceSeasonData({...base,participants:[...participants.slice(0,-1),foreign],season:2},r.window.fcCompetitionContext.revision),false,
  'A later domestic season cannot enroll a foreign-country identity');
});

test('CONTEXT: Debug/public source handoff restores later-season domestic rows before DEV hydration',async()=>{
 const d=divisionsForTest('IT-1'),r=await simulate({division:d,devSeason:3,ending:'/?season=2'});
 const api=r.window.fcCompetitionContextApi,tbody=r.fields.get('app-standings-body');
 assert.equal(r.window.fcCompetitionContext.selectedSeason,2);
 assert.equal(tbody.children.length,16);
 assert.equal(api.setDebugSeason(null),true,'Switch to public source');
 assert.equal(tbody.children.length,0,'Unverified public entrants stay absent until source confirmation');
 const revision=r.window.fcCompetitionContext.revision;
 assert.equal(api.setDebugSeason(3),true,'Return to DEV Season 3');
 assert.ok(r.window.fcCompetitionContext.revision>revision,'Even an empty source handoff invalidates stale reads');
 assert.equal(tbody.children.length,16,'DEV season hydration gets the full reserved domestic table again');
});

test('CONTEXT: a world-day change with unchanged domestic progress retains supplied season data',async()=>{
 const r=await simulate({division:manifest.divisions[0],devSeason:1,ending:'/?season=1'});
 const api=r.window.fcCompetitionContextApi;
 const data={season:1,rulesVersion:'domestic-top-v1',participants:structuredClone(manifest.divisions[0].clubs),fixtures:[],results:[],statistics:null,status:'partial'};
 assert.equal(api.replaceSeasonData(data,r.window.fcCompetitionContext.revision),true);
 const before=r.window.fcCompetitionContext;
 const client=read('tools/dev-standings-preview-client.mjs');
 const refresh=client.slice(client.indexOf('async function refreshProgress()'),client.indexOf('async function setDebugProgress('));
 r.window.fcCompetitionRoute={setSeasonLimit(){}};
 const run=runInNewContext(refresh+';refreshProgress',{debugEnabled:()=>true,window:r.window,debugSeason:1,matchdays:0,validPath:true,clubPath:false,setPreviewEnabled:async()=>true,refreshSeason:async()=>true,syncHistoryPreview(){},syncDebugControls(){},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}}});
 await run();
 assert.equal(r.window.fcCompetitionContext,before,'no new domestic data or season means no invalidation');
 assert.equal(r.window.fcCompetitionContext.seasonData.season,1);
});

test('A03-04E2: explicit DEV standings render complete links, public unconfirmed source does not',async()=>{
 const walk=node=>[node,...node.children.flatMap(walk)];
 for(const division of manifest.divisions){
  const publicPage=await simulate({division});
  assert.equal(publicPage.fields.get('app-standings-body').children.length,0,
    'Static identities alone do not authorize public entrants');
  assert.equal(publicPage.fields.get('app-standings-compact-list').children.length,0);
  const r=await simulate({division,devSeason:1});
  const expected=division.clubs.map(club=>'/clubs/'+club.countryId.toLowerCase()+'/'+club.clubId+'/overview').sort();
  for(const id of ['app-standings-body','app-standings-compact-list']){
   const links=walk(r.fields.get(id)).filter(n=>n.tagName==='a'&&n.className.includes('app-world-standing-club-link')).map(n=>n.href).sort();
   assert.deepEqual(links,expected,division.id+' '+id);
  }
 }
});

test('PUBLIC-AUTHORITY: untrusted provider application cannot populate public context',async()=>{
 const division=divisionsForTest('IT-1'),r=await simulate({division});
 const payload={season:1,rulesVersion:r.window.fcCompetitionContext.definition.rules.version,participants:division.clubs,fixtures:null,results:[],statistics:null,status:'partial'};
 assert.equal(r.window.fcCompetitionContextApi.replaceSeasonData(payload,r.window.fcCompetitionContext.revision),false);
 assert.equal(r.window.fcCompetitionContext.seasonData,null);
});
test('CONTEXT: a public page cannot authorize Debug through its context API or source event',async()=>{
 const r=await simulate({division:manifest.divisions[0],ending:'/?season=1'});
 const api=r.window.fcCompetitionContextApi;
 assert.equal(api.setDebugSeason(1),false);
 r.window.emit('fc:source-change',{});
 const data={season:1,rulesVersion:'domestic-top-v1',participants:structuredClone(manifest.divisions[0].clubs),fixtures:[],results:[],statistics:null,status:'partial'};
 assert.equal(api.replaceSeasonData(data,r.window.fcCompetitionContext.revision),false);
});



test('POSTSEASON: supplied domestic results populate the same cards and clear on source reset',async()=>{
 for(const id of ['IT-1','IT-2']){
  const division=manifest.divisions.find(item=>item.id===id);
  const r=await simulate({division,devSeason:1}),api=r.window.fcCompetitionContextApi;
  const standings=createPreviewStandings(division,30,1).rows;
  const results=createPreviewPostseason(division,33,1);
  const key=clubId=>clubId==null?null:'IT-'+clubId;
  const legs=games=>games.map(g=>g?{...g,homeId:key(g.homeId),awayId:key(g.awayId)}:null);
  const supplied=results.ties.map(tie=>({
   id:({'semi-one':'semi36','semi-two':'semi45'}[tie.id]||tie.id),winnerId:key(tie.winnerId),legs:legs(tie.legs)
  }));
  if(results.final)supplied.push({id:'final',winnerId:key(results.final.winnerId),legs:legs([results.final])});
  const payload={season:1,rulesVersion:r.window.fcCompetitionContext.definition.rules.version,
   participants:division.clubs,fixtures:null,results:supplied,statistics:{standings},status:'partial'};
  assert.equal(api.replaceSeasonData(payload,r.window.fcCompetitionContext.revision),true);
  assert.ok(r.postseasonNodes.row.some(row=>row.dataset.postseasonWinner==='true'),id);
  assert.ok(r.postseasonNodes.score.some(score=>score.textContent!==''),id);
  api.selectSeason(2);
  assert.ok(r.postseasonNodes.score.every(score=>score.textContent===''),id);
  assert.ok(r.postseasonNodes.row.every(row=>row.dataset.postseasonWinner==='false'),id);
 }
});

test('SEASON-0 rollback: enabled DEV world transitions without optional fcDevSeasons metadata',async()=>{
 const r=await simulate({division:divisionsForTest('IT-1'),devSeason:1,withoutDevSeasons:true});
 const api=r.window.fcCompetitionContextApi,desktop=r.fields.get('app-standings-body'),mobile=r.fields.get('app-standings-compact-list');
 assert.equal(desktop.children.length,16,'explicit DEV Season 1 has its provisional club rows');
 assert.equal(api.setDebugSeason(0),true,'enabled DEV may enter Season 0 without a season-list marker');
 assert.equal(r.window.fcCompetitionContext.seasonData,null);
 assert.equal(desktop.children.length,1,'Season 0 replaces stale 16 clubs with one empty state');
 assert.equal(desktop.children[0].children[0].dataset.appI18n,'competitionStandingsEmpty');
 assert.equal(mobile.children.length,1,'mobile Season 0 has the same empty state');
 assert.equal(mobile.children[0].children[0].dataset.appI18n,'competitionStandingsEmpty');
 assert.equal(api.setDebugSeason(1),true,'DEV Season 1 can be reactivated');
 assert.equal(desktop.children.length,16,'DEV Season 1 can remount its provisional identities');
 assert.equal(mobile.children.length,16);
});

test('NAV-PERSIST-01 Competition page lifetime fences detached callbacks and releases resources in reverse order',()=>{
 const begin=source.indexOf('  function createCompetitionPageLifetime('),end=source.indexOf('  window.fcMountCompetitionPage=',begin);
 const create=runInNewContext(source.slice(begin,end)+';createCompetitionPageLifetime',{console});
 let current=true,seen=[],callback,observed;
 const target={addEventListener(type,fn){callback=fn;},removeEventListener(type,fn){assert.equal(fn,callback);seen.push('listener removed')}};
 class Observer{constructor(fn){observed=fn}observe(){}disconnect(){seen.push('observer disconnected')}}
 const life=create(()=>current);
 const release=life.add(()=>seen.push('released callback must not run'));release();
 life.on(target,'event',()=>seen.push('event'));
 life.observe(Observer,()=>seen.push('observer'),target);
 life.add(()=>seen.push('provider disposed'));
 callback();observed();assert.deepEqual(seen,['event','observer']);
 current=false;callback();observed();assert.deepEqual(seen,['event','observer']);
 life.dispose();life.dispose();assert.equal(life.active(),false);
 assert.deepEqual(seen,['event','observer','provider disposed','observer disconnected','listener removed']);
 current=true;callback();observed();assert.equal(seen.length,5);
 const fresh=create(()=>current);fresh.on(target,'event',()=>seen.push('fresh'));callback();assert.equal(seen.at(-1),'fresh');fresh.dispose();
});

test('NAV-PERSIST-01 Competition page ignores obsolete manifest and dependency completions',async()=>{
 const address='https://example.test',sourceUrl=address+'/assets/competition-page.js';
 const root={isConnected:true},readStates=[],events=[],loads=[];
 let releaseManifest,releaseDependency,validations=0,reads=0;
 const document={currentScript:null,documentElement:{dataset:{}},getElementById:()=>root,
  querySelector(selector){return selector==='meta[name="fc-competition"]'?{content:window.location.pathname.split('/')[2]}:null;}};
 const window={location:new URL(address+'/competitions/int-1/standings?season=1'),
  fcRoutesRegistry:{resolveSeasonQuery:()=>({season:1})},
  fcCompetitionModel:{expandCompactManifest:input=>input,validManifest:()=>{validations++;return true},competitionById:(_manifest,id)=>({id,category:'international'})},
  fcStandingsLoading:{set:(...args)=>readStates.push(args)},dispatchEvent:event=>events.push(event.type)};
 const fetch=()=>{reads++;return new Promise(resolve=>{releaseManifest=resolve;})};
 runInNewContext(source,{window,document,URL,fetch,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}}});
 const dependency=(name)=>{loads.push(name);return new Promise(resolve=>{releaseDependency=resolve;});};
 const first=window.fcMountCompetitionPage({sourceUrl,loadDependency:dependency});
 assert.equal(window.fcMountCompetitionPage({sourceUrl}),first);assert.equal(reads,1);
 first.dispose();first.dispose();window.location=new URL(address+'/clubs');
 const before=JSON.stringify(readStates);releaseManifest({ok:true,json:async()=>({})});await first.ready;
 assert.equal(validations,0);assert.equal(events.length,0);assert.equal(loads.length,0);assert.equal(JSON.stringify(readStates),before);
 assert.equal(window.fcCompetitionContext,undefined);assert.equal(window.fcCompetitionContextApi,undefined);
 window.location=new URL(address+'/competitions/int-2/standings?season=1');
 const second=window.fcMountCompetitionPage({sourceUrl,loadDependency:dependency});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,1,'immutable catalogue is shared');assert.equal(validations,1);
 assert.equal(window.fcCompetitionContext.definition.id,'int-2');assert.deepEqual(loads,['world-calendar-model.js']);
 const stale=window.fcCompetitionContextApi;second.dispose();window.location=new URL(address+'/players');
 const after=JSON.stringify(readStates),count=events.length;
 assert.equal(stale.selectSeason(2),false);assert.equal(stale.replaceSeasonData({},1),false);stale.clearSeasonData();
 releaseDependency();await second.ready;
 assert.equal(events.length,count);assert.equal(JSON.stringify(readStates),after);assert.deepEqual(loads,['world-calendar-model.js']);
 assert.equal(window.fcCompetitionContext,undefined);assert.equal(window.fcStandingsMobile,undefined);
});

test('DEV coefficient preview follows current domestic progress and retains completed seasonal values',()=>{
 assert.equal(createPreviewCoefficientRankings(manifest,{season:0,day:1,matchdays:0}),null);
 const preseason=createPreviewCoefficientRankings(manifest,{season:1,day:12,matchdays:0});
 assert.equal(preseason.clubs.length,256);
 assert.ok(preseason.clubs.every(row=>row.seasonPoints[0].numerator==='0'));
 assert.ok(preseason.countries.every(row=>row.seasonPoints[0].numerator==='0'));
 const first=createPreviewCoefficientRankings(manifest,{season:2,day:13,matchdays:1});
 const later=createPreviewCoefficientRankings(manifest,{season:2,day:16,matchdays:4});
 assert.deepEqual(later.seasons,[2,1]);
 assert.equal(later.countries.length,8);
 assert.equal(later.clubs.length,256);
 const earlier=new Map(first.clubs.map(row=>[row.id,row.seasonPoints]));
 assert.ok(later.clubs.some(row=>row.seasonPoints[0].numerator!==earlier.get(row.id)[0].numerator));
 for(const row of later.clubs)assert.deepEqual(row.seasonPoints[1],earlier.get(row.id)[1]);
});

test('DEV season 6 coefficients use both international cups without changing completed fixtures',()=>{
 const end=createPreviewCoefficientRankings(manifest,{season:6,day:56,matchdays:33});
 const early=createPreviewCoefficientRankings(manifest,{season:6,day:13,matchdays:1});
 assert.deepEqual(end.seasons,[6,5,4,3,2]);
 assert.equal(end.clubs.length,256);
 assert.equal(end.countries.length,8);
 assert.ok(end.countries.every(row=>Number(row.seasonPoints[0].numerator)>0));
 assert.ok(early.countries.every(row=>row.seasonPoints[0].numerator==='0'));
 for(const definition of manifest.competitions.filter(c=>c.category==='international')){
  const entrants=createPreviewCupSeasonData(manifest,definition.id,6,1).participants.map(c=>c.countryId+'-'+c.clubId);
  assert.equal(new Set(entrants).size,24);
  const final=createPreviewInternationalCup(definition,entrants,6,56);
  assert.equal(final.fixtures.length,93);
  assert.equal(final.fixtures.filter(fixture=>fixture.phase==='final').length,1);
  const mid=createPreviewInternationalCup(definition,entrants,6,45);
  assert.deepEqual(mid.fixtures,final.fixtures.filter(fixture=>fixture.day<=45));
 }
});

test('DEV Cup page projects both cups from the same clock, including future fixtures without scores',()=>{
 for(const id of ['int-1','int-2']){
  const early=createPreviewCupSeasonData(manifest,id,6,1);
  const late=createPreviewCupSeasonData(manifest,id,6,56);
  assert.equal(early.participants.length,24);
  assert.equal(early.fixtures.length,72);
  assert.ok(early.fixtures.every(f=>f.homeGoals===null&&f.homeId.split('-')[0]!==f.awayId.split('-')[0]));
  assert.equal(late.statistics.overview.matchesPlayed,93);
  assert.equal(late.statistics.standings.length,24);
  assert.ok(late.statistics.standings.every(row=>row.played===6));
  assert.equal(late.results.filter(row=>row.winnerId).length,11);
 }
});
