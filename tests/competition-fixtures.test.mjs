import rulesView from '../assets/competition-rules-view.js';
import routeRegistry from '../assets/routes-registry.js';
import competitionModel from "../assets/competition-model.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createPreviewStandings,createPreviewPostseason} from '../tools/dev-standings-preview-data.mjs';
import rules from '../assets/competition-rules.js';
import calendarModel from '../assets/world-calendar-model.js';
import {loadCompetitionCatalogue} from '../tools/competition-catalogue.mjs';
const definitions=loadCompetitionCatalogue();
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const divisions=JSON.parse(read('competitions/_shared/manifest.json')).divisions;

test('CONFIG-CLOCK: current fixture choices use existing markers without extending the 56-day clock',()=>{
 assert.equal(typeof rules.currentFixtureChoice,'function');
 const calendar=calendarModel.createSeason(1),cup=definitions.find(d=>d.id==='int-1');
 for(const [day,want] of [[1,1],[16,2],[31,'playoffs:1'],[36,'playoffs:2'],[48,'final:1'],[54,null],[56,null]])assert.equal(rules.currentFixtureChoice(cup,calendar,{current:{season:1,day}}),want);
 assert.equal(rules.currentFixtureChoice(cup,calendar,null),null);
 assert.equal(rules.currentFixtureChoice(cup,calendar,{current:{season:2,day:1}}),null);
});

test('CONFIG-PHASES: fixture choices derive domestic and international phase lengths',()=>{
 assert.equal(typeof rules.fixtureChoices,'function');
 assert.deepEqual(rules.fixtureChoices(definitions.find(d=>d.id==='IT-1')).map(c=>c.value),[...Array.from({length:30},(_,i)=>i+1),'playout']);
 assert.equal(rules.fixtureChoices(definitions.find(d=>d.id==='IT-2')).at(-1).value,'playoffs');
 for(const d of definitions.filter(d=>d.category==='international')){
  const choices=rules.fixtureChoices(d);
  assert.deepEqual(choices.map(c=>c.value),[1,2,3,4,5,6,'playoffs:1','playoffs:2','quarterfinals:1','quarterfinals:2','semifinals:1','semifinals:2','final:1']);
  const html=read('competitions/'+d.slug+'/index.html');
  assert.equal((html.match(/data-fixture-round-choice="\d+"/g)||[]).length,6);
  assert.ok(html.includes('data-fixture-round-choice="final:1"'));
  assert.equal((html.match(/data-postseason-config-tie=/g)||[]).length,11);
  assert.ok(!html.includes('data-standing-outcome="promoted"'));
 }
});

test('POSTSEASON: domestic home-leg labels follow seed rank regardless of reference order',()=>{
 const definition=structuredClone(definitions.find(d=>d.id==='IT-1'));
 definition.rules.phases.find(phase=>phase.type==='knockout').ties[0].participants.reverse();
 const html=rulesView.renderPostseason(definition);
 assert.match(html,/data-postseason-position="13"[\s\S]*?postseasonHomeReturn[\s\S]*?data-postseason-position="14"[\s\S]*?postseasonHomeFirst/);
});

test('FIXTURES-01: all sixteen routes contain labeled 1–30 navigation and an honest empty state',()=>{
 for(const d of divisions){
  const html=read('competitions/'+d.id.toLowerCase()+'/index.html');
  assert.ok(html.includes('id="app-fixtures-round"'),d.id);
  assert.ok(html.includes('aria-controls="app-fixtures-picker"'),d.id);
  assert.equal((html.match(/data-fixture-round-choice="\d+"/g)||[]).length,30,d.id);
  assert.ok(html.includes('id="app-fixtures-list"'),d.id);
  assert.ok(html.includes('id="app-fixtures-empty"'),d.id);
  assert.ok(html.includes('aria-live="polite"'),d.id);
  assert.ok(!html.includes('data-fixture-match='),d.id+' has no fabricated public matches');
 }
});

function node(tag='div'){
 const n={tagName:tag,children:[],dataset:{},attrs:{},events:{},textContent:'',value:'1',disabled:true,hidden:false,
  append(...items){for(const item of items)item.__parent=this;this.children.push(...items)},
  appendChild(item){item.__parent=this;this.children.push(item);return item},
  replaceChildren(...items){for(const item of items)item.__parent=this;this.children=[...items]},
  querySelector(selector){
   const cls=selector.startsWith('.')?selector.slice(1):null;
   const seek=parent=>{for(const child of parent.children){
    if(cls&&child.className?.split(' ').includes(cls))return child;
    const nested=seek(child);if(nested)return nested;
   }return null;};
   return seek(this);
  },
  replaceWith(item){const parent=this.__parent,index=parent?.children.indexOf(this)??-1;
   if(index>=0){parent.children[index]=item;item.__parent=parent;}},
  removeAttribute(k){delete this.attrs[k]},setAttribute(k,v){this.attrs[k]=String(v)},
  remove(){if(this.__parent)this.__parent.children=this.__parent.children.filter(item=>item!==this)},
  click(){this.clicked=true},focus(){this.focused=true},contains(){return false},addEventListener(k,fn){this.events[k]=fn},removeEventListener(k,fn){if(this.events[k]===fn)delete this.events[k]},emit(k){this.events[k]?.({target:this})}};
 n.classList={
  add(cls){if(!n.className?.split(' ').includes(cls))n.className=[n.className,cls].filter(Boolean).join(' ')},
  remove(cls){n.className=(n.className||'').split(' ').filter(item=>item!==cls).join(' ')},
  contains(cls){return (n.className||'').split(' ').includes(cls)}
 };
 return n;
}
function setup(d=divisions[0],registry=routeRegistry,{source=null,fetchImpl=null,bracket=null,initialView='fixtures'}={}){
 const definition=definitions.find(item=>item.id===d.id),configured=rules.fixtureChoices(definition);
 const fields=new Map(['toolbar','current','round','previous','next','list','empty','summary','picker','round-number','round-label'].map(id=>['app-fixtures-'+id,node()]));
 fields.set('competition-panel-fixtures',node('section'));
 const choices=rulesView.fixturesDisplayChoices(definition).map(c=>({...node('button'),id:"app-fixtures-round-option-"+c.value,dataset:{fixtureRoundChoice:String(c.value),menuValue:String(c.value)}}));
 fields.get('app-fixtures-picker').querySelectorAll=()=>choices;
 let state={season:'1',view:initialView,matchday:1};const listeners=[];
 const route={get:()=>state,subscribe(fn){listeners.push(fn);return ()=>{const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1)}},defaultMatchday(){},set(patch,options){if(patch.matchday!==undefined&&!configured.some(c=>c.value===patch.matchday))return;state={...state,...patch};listeners.forEach(fn=>fn(state))}};
 const events={},emitted=[],sourceListeners=[],observers=[];let liveSource=source;
 const window={fcRoutesRegistry:registry,fcCompetitionRules:rules,fcCompetitionRulesView:rulesView,fcCompetitionContext:{definition,seasonData:null},fcCompetitionModel:competitionModel,fcCompetitionDivision:definition.category==='domestic'?d:null,fcCompetitionRoute:route,fcAppRenderLanguage(){},dispatchEvent(event){emitted.push(event.type)},addEventListener(k,fn){events[k]=fn},removeEventListener(k,fn){if(events[k]===fn)delete events[k]}};
 if(source){window.fcWorldState={get:()=>liveSource,subscribe(fn){sourceListeners.push(fn);return ()=>{const i=sourceListeners.indexOf(fn);if(i>=0)sourceListeners.splice(i,1);}},emit(){for(const fn of [...sourceListeners])fn(liveSource)}};window.fcCompetitionContext.selectedSeason=1;}
 const document={querySelector:selector=>selector===".app-fixtures-select"?node():null,addEventListener(){},documentElement:{lang:'en',dataset:{fcDevSeasons:'2,3,4'}},getElementById:id=>id==='app-postseason-bracket'?bracket:fields.get(id),createElement:tag=>node(tag)};
 runInNewContext(read('assets/competition-tabs.js'),{window,document});
 runInNewContext(read('assets/competition-fixtures.js'),{window,document,Intl,Date,AbortController,fetch:fetchImpl,Event:class{constructor(type){this.type=type}},MutationObserver:class{constructor(fn){this.fn=fn;observers.push(this)}observe(){}disconnect(){this.disconnected=true}}});
 assert.equal(window.faFixtures,undefined,'Retired Fixtures global must not be installed');
 return {view:window.fcFixtures,fields,route,choices,window,events,emitted,document,observers,listeners,sourceListeners,
  publishSource(next){liveSource=next;for(const callback of [...sourceListeners])callback(next);}};
}
const schedule=(d,played=15)=>createPreviewStandings(d,30).fixtures.map(f=>({...f,kickoff:null,
 homeGoals:f.round<=played?f.homeGoals:null,awayGoals:f.round<=played?f.awayGoals:null}));
const contents=n=>n.textContent+n.children.map(contents).join('');

test('FIXTURES loading distinguishes unresolved state from confirmed empty schedule',()=>{
 const css=read('assets/app.css');
 assert.ok(css.includes('#competition-panel-fixtures[data-fc-content-state="unknown"] .app-fixtures-skeleton{display:grid}'));
 assert.ok(css.includes('#competition-panel-fixtures[data-fc-content-state="unknown"] :is(#app-fixtures-list,#app-fixtures-empty,#app-fixtures-summary){display:none!important}'));
 const r=setup(),panel=r.fields.get('competition-panel-fixtures'),empty=r.fields.get('app-fixtures-empty'),toolbar=r.fields.get('app-fixtures-toolbar');
 assert.equal(panel.dataset.fcContentState,'empty','a static page with no pending provider is genuinely empty');
 assert.equal(empty.hidden,false);
 assert.equal(toolbar.hidden,true);
 r.document.documentElement.dataset.fcStandingsLoading='true';
 r.route.set({matchday:2});
 assert.equal(panel.dataset.fcContentState,'unknown');
 assert.equal(empty.hidden,true,'a pending load never shows a misleading empty banner');
 assert.equal(toolbar.hidden,false,'matchday selector and arrows remain on screen during loading');
 assert.equal(r.fields.get('app-fixtures-round').disabled,true);
 assert.equal(r.fields.get('app-fixtures-previous').disabled,true);
 assert.equal(r.fields.get('app-fixtures-next').disabled,true);
 r.document.documentElement.dataset.fcStandingsLoading='false';
 r.route.set({matchday:2});
 assert.equal(panel.dataset.fcContentState,'empty','a completed static load with no schedule shows an honest empty state');
 assert.equal(empty.hidden,false);
 assert.equal(toolbar.hidden,true);
 r.view.prepare(schedule(divisions[0]))();
 assert.equal(panel.dataset.fcContentState,'available');
 assert.equal(empty.hidden,true);
 assert.equal(toolbar.hidden,false);
 assert.equal(r.fields.get('app-fixtures-round').disabled,false);
 assert.equal(r.fields.get('app-fixtures-next').disabled,false);
 r.window.fcCompetitionContext={...r.window.fcCompetitionContext,selectedSeason:1,revision:2,seasonData:{season:1,fixtures:null}};
 r.view.prepare(null)();
 assert.equal(panel.dataset.fcContentState,'empty','explicitly absent fixtures count as confirmed empty');
 assert.equal(empty.hidden,false);
});

test('FIXTURES refresh: public draw pending after global bootstrap retains controls, then hydrates',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:7,seasonNumber:1,day:2,phase:'active'}};
 const committed=createPreviewStandings(division,30).fixtures.map((f,i)=>({
  matchId:String(i+1),sourceFixtureId:'season:1:IT-1:N'+String(f.round).padStart(2,'0')+':IT-'+f.homeId+':IT-'+f.awayId,
  phaseId:'league',round:f.round,day:13+f.round-1,
  homeClubId:'IT-'+f.homeId,awayClubId:'IT-'+f.awayId,marker:'N'+String(f.round).padStart(2,'0')
 }));
 let release;
 const r=setup(division,routeRegistry,{source,fetchImpl:()=>new Promise(resolve=>{release=resolve})});
 const panel=r.fields.get('competition-panel-fixtures'),toolbar=r.fields.get('app-fixtures-toolbar'),empty=r.fields.get('app-fixtures-empty');
 assert.equal(typeof release,'function','published fixture request must start');
 assert.equal(panel.dataset.fcContentState,'unknown');
 assert.equal(toolbar.hidden,false,'matchday selector stays rendered even without the global loading flag');
 assert.equal(r.fields.get('app-fixtures-round').disabled,true);
 assert.equal(r.fields.get('app-fixtures-previous').disabled,true);
 assert.equal(r.fields.get('app-fixtures-next').disabled,true);
 assert.equal(empty.hidden,true);
 r.document.documentElement.dataset.fcStandingsLoading='false';
 r.route.set({matchday:2});
 assert.equal(toolbar.hidden,false,'matchday selector and arrows survive a completed bootstrap');
 assert.equal(r.fields.get('app-fixtures-round').disabled,true);
 assert.equal(r.fields.get('app-fixtures-next').disabled,true);
 assert.equal(panel.dataset.fcContentState,'unknown');
 assert.equal(empty.hidden,true);
 release({ok:true,status:200,json:async()=>({
  schemaVersion:1,providerId:'authoritative-world',season:1,competitionId:'IT-1',
  status:'published',fixtures:committed,provenance:{kind:'authoritative',sourceKind:'domestic',sourceHash:'a'.repeat(64)}
 })});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(panel.dataset.fcContentState,'available');
 assert.equal(toolbar.hidden,false);
 assert.equal(empty.hidden,true);
 assert.equal(r.fields.get('app-fixtures-list').children.filter(row=>row.dataset.fixtureMatch).length,8);
 assert.equal(r.fields.get('app-fixtures-round').value,'2','requested round from the URL survives hydration');
 assert.equal(r.fields.get('app-fixtures-round').disabled,false);
 assert.equal(r.fields.get('app-fixtures-next').disabled,false);
});

test('FIXTURES refresh: late authoritative world readiness starts draw lookup without navigation',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const source={source:'authoritative',worldStatus:'pending',world:null};
 const committed=createPreviewStandings(division,30).fixtures.map((f,i)=>({
  matchId:String(i+1),sourceFixtureId:'season:1:IT-1:N'+String(f.round).padStart(2,'0')+':IT-'+f.homeId+':IT-'+f.awayId,
  phaseId:'league',round:f.round,day:13+f.round-1,
  homeClubId:'IT-'+f.homeId,awayClubId:'IT-'+f.awayId,marker:'N'+String(f.round).padStart(2,'0')
 }));
 let resolveResponse,requests=0;
 const r=setup(division,routeRegistry,{source,fetchImpl:()=>{
  requests++;return new Promise(resolve=>{resolveResponse=resolve});
 }});
 const panel=r.fields.get('competition-panel-fixtures'),toolbar=r.fields.get('app-fixtures-toolbar'),empty=r.fields.get('app-fixtures-empty');
 assert.equal(requests,0,'no draw lookup before authoritative world readiness');
 assert.equal(panel.dataset.fcContentState,'unknown');
 assert.equal(toolbar.hidden,false,'world-read pending still keeps selector visible');
 assert.equal(empty.hidden,true);
 source.worldStatus='ready';
 source.world={generation:'550e8400-e29b-41d4-a716-446655440000',revision:7,seasonNumber:1,day:2,phase:'active'};
 r.window.fcWorldState.emit();
 assert.equal(requests,1,'world readiness alone launches the published-draw lookup');
 assert.equal(toolbar.hidden,false);
 resolveResponse({ok:true,status:200,json:async()=>({
  schemaVersion:1,providerId:'authoritative-world',season:1,competitionId:'IT-1',
  status:'published',fixtures:committed,provenance:{kind:'authoritative',sourceKind:'domestic',sourceHash:'a'.repeat(64)}
 })});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(panel.dataset.fcContentState,'available');
 assert.equal(empty.hidden,true);
 assert.equal(toolbar.hidden,false);
 assert.equal(r.fields.get('app-fixtures-list').children.filter(row=>row.dataset.fixtureMatch).length,8);
});

test('FIXTURES refresh: confirmed 404 after pending draw restores honest empty state',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:7,seasonNumber:1,day:2,phase:'active'}};
 let release;
 const r=setup(division,routeRegistry,{source,fetchImpl:()=>new Promise(resolve=>{release=resolve})});
 const panel=r.fields.get('competition-panel-fixtures'),toolbar=r.fields.get('app-fixtures-toolbar'),empty=r.fields.get('app-fixtures-empty');
 assert.equal(panel.dataset.fcContentState,'unknown');
 assert.equal(empty.hidden,true);
 assert.equal(toolbar.hidden,false);
 release({ok:false,status:404});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(panel.dataset.fcContentState,'empty');
 assert.equal(empty.hidden,false);
 assert.equal(toolbar.hidden,true);
});

// Catches a missing clock listener, wrong cup projection/season, or clock-derived scores.
test('A06-12 X04: actual Fixtures clock events scope navigation without changing supplied outcomes',()=>{
 for(const [id,finalAvailable] of [['int-1',true],['int-2',false]]){
  const cup=definitions.find(d=>d.id===id),r=setup(cup);
  r.window.fcWorldCalendarModel=calendarModel;
  const participants=Array.from({length:24},(_,i)=>({countryId:['IT','ENG','ES'][Math.floor(i/8)],clubId:i%8+1,primaryName:'Club '+i}));
  const fixtures=[1,2].flatMap(round=>Array.from({length:12},(_,i)=>({phaseId:'league',round,
   homeId:rules.clubKey(participants[i]),awayId:rules.clubKey(participants[round===1?i+12:12+Math.floor(i/4)*4+(i+1)%4]),
   homeGoals:i===0?0:null,awayGoals:i===0?0:null,kickoff:null})));
  const data={participants,fixtures,results:[],statistics:null,status:'partial'};
  r.window.fcCompetitionContext={definition:cup,selectedSeason:1,revision:2,seasonData:data};
  r.events['fc:competition-context-change']();
  const supplied=JSON.stringify(data),rendered=contents(r.fields.get('app-fixtures-list'));
  const current=r.fields.get('app-fixtures-current');
  const emit=(season,day)=>r.events['fc:world-clock-snapshot']({detail:season===null?null:{source:{kind:'dev',reference:'A06-12'},current:{season,day}}});
  assert.equal(r.fields.get('app-fixtures-list').children.length,12);
  assert.ok(rendered.includes('0 – 0'),'positive supplied score must actually render');
  assert.equal(current.hidden,true);
  emit(1,16);
  assert.equal(current.hidden,false,id+' exposes the next league round');
  assert.equal(r.route.get().matchday,1,'clock events do not override explicit browsing');
  assert.equal(contents(r.fields.get('app-fixtures-list')),rendered);
  current.emit('click');
  assert.equal(r.route.get().matchday,2,'current-round action uses the actual event');
  r.route.set({matchday:1});
  emit(1,52);assert.equal(current.hidden,false,id+' exposes its own upcoming final');
  current.emit('click');assert.equal(r.route.get().matchday,'final:1');
  r.route.set({matchday:1});
  emit(1,53);
  assert.equal(current.hidden,!finalAvailable,id+' owns its distinct final day');
  if(finalAvailable){current.emit('click');assert.equal(r.route.get().matchday,'final:1');}
  r.route.set({matchday:1});
  for(const [season,day] of [[null,null],[1,57],[2,16]]){
   emit(1,16);assert.equal(current.hidden,false,'positive control before rejection');
   emit(season,day);assert.equal(current.hidden,true,'unavailable/invalid/wrong-season clock has no current action');
   current.emit('click');assert.equal(r.route.get().matchday,1);
  }
  r.route.set({season:'2'});
  r.window.fcCompetitionContext={...r.window.fcCompetitionContext,selectedSeason:2,revision:3};
  r.events['fc:competition-context-change']();
  emit(1,16);assert.equal(current.hidden,true,'late previous-season event cannot select current navigation');
  emit(2,16);assert.equal(current.hidden,false,'matching new season recovers');
  assert.equal(r.route.get().season,'2');
  assert.equal(JSON.stringify(data),supplied,'clock events never write provider data');
  assert.equal(contents(r.fields.get('app-fixtures-list')),rendered,'scores remain supplied rather than inferred');
 }
});

test('CONFIG-FIXTURES: supplied cup matches keep composite IDs and browsing does not alter context',()=>{
 const cup=definitions.find(d=>d.id==='int-1'),r=setup(cup);
 assert.equal(typeof r.view?.prepare,'function');
 const participants=Array.from({length:24},(_,i)=>({countryId:['IT','ENG','ES'][Math.floor(i/8)],clubId:i%8+1,primaryName:'Club '+i}));
 const fixtures=Array.from({length:12},(_,i)=>({phaseId:'league',round:1,homeId:rules.clubKey(participants[i]),awayId:rules.clubKey(participants[i+12]),homeGoals:null,awayGoals:null,kickoff:null}));
 const context={definition:cup,selectedSeason:1,revision:2,seasonData:{participants,fixtures,results:null,statistics:null,status:'partial'}};
 r.window.fcCompetitionContext=context;r.events['fc:competition-context-change']();
 assert.equal(r.fields.get('app-fixtures-list').children.length,12);
 assert.ok(contents(r.fields.get('app-fixtures-list')).includes('Club 0'));
 r.route.set({matchday:'quarterfinals:2'});
 assert.equal(r.window.fcCompetitionContext,context);
 assert.equal(r.fields.get('app-fixtures-list').children.length,0,'unavailable later fixtures stay empty');
 assert.equal(r.fields.get('app-fixtures-empty').hidden,false,'selected unsupplied choice explains its empty state');
 r.window.fcCompetitionContext={...context,selectedSeason:2,seasonData:null};r.events['fc:competition-context-change']();
 assert.equal(r.fields.get('app-fixtures-list').children.length,0);
 assert.equal(r.fields.get('app-fixtures-toolbar').hidden,true);
});
test('CONFIG-FIXTURES-INVALID: duplicate tie/leg and unresolved or misseeded knockout fixtures fail closed',()=>{
 const cup=definitions.find(d=>d.id==='int-1'),r=setup(cup);
 const participants=Array.from({length:24},(_,i)=>({countryId:['IT','ENG','ES'][Math.floor(i/8)],clubId:i%8+1,primaryName:'Club '+i}));
 const id=i=>rules.clubKey(participants[i]);
 const standings=participants.map(club=>({club,played:6}));
 const game={phaseId:'quarterfinals',tieId:'q1',leg:1,homeId:id(8),awayId:id(0),homeGoals:null,awayGoals:null,kickoff:null};
 const result={id:'p89',winnerId:id(8)};
 const cases=[{fixtures:[game,{...game,homeId:id(9)}],statistics:{standings},results:[result]},
  {fixtures:[game,{...game,round:99}],statistics:{standings},results:[result]},
  {fixtures:[game],statistics:null,results:[]},
  {fixtures:[{...game,homeId:id(0),awayId:id(8)}],statistics:{standings},results:[result]}];
 for(const variant of cases){
  r.window.fcCompetitionContext={definition:cup,selectedSeason:1,seasonData:{participants,...variant}};
  r.events['fc:competition-context-change']();r.route.set({matchday:'quarterfinals:1'});
  assert.equal(r.fields.get('app-fixtures-list').children.length,0);
  assert.equal(r.fields.get('app-fixtures-toolbar').hidden,true);
 }
});
test('SEASON-FIXTURES: accepted historical seeds replace the definition captured at mount',()=>{
 const cup=definitions.find(d=>d.id==='int-1'),r=setup(cup),historical=structuredClone(cup);
 // The current catalogue differs from the stored snapshot's seed pairing.
 historical.rules.phases.find(p=>p.id==='playoffs').ties[0].participants[0].rank=6;
 const participants=Array.from({length:24},(_,i)=>({countryId:['IT','ENG','ES'][Math.floor(i/8)],clubId:i%8+1,primaryName:'Club '+i}));
 const id=i=>rules.clubKey(participants[i]);
 const game={phaseId:'playoffs',tieId:'p512',leg:1,homeId:id(11),awayId:id(5),homeGoals:1,awayGoals:0,kickoff:null};
 r.window.fcCompetitionContext={definition:rules.normalizeCompetition(historical),selectedSeason:1,seasonData:{participants,fixtures:[game],results:[],statistics:{standings:participants.map(club=>({club,played:6}))}}};
 r.events['fc:competition-context-change']();r.route.set({matchday:'playoffs:1'});
 assert.equal(r.fields.get('app-fixtures-toolbar').hidden,false);
 assert.equal(r.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch).length,1);
});

test('SEASON-2 FIXTURES: promoted domestic clubs replace Season 1 membership without stale fixtures',()=>{
 const d=divisions.find(d=>d.id==='IT-1'),second=divisions.find(d=>d.id==='IT-2');
 const promoted=second.clubs.find(c=>c.clubId===17);
 assert.ok(promoted,'A verified second-division club can enter the Season 2 first division');
 const s=setup(d),fixtures=schedule(d,0);
 const replaced=d.clubs.at(-1).clubId;
 const participants=[...d.clubs.slice(0,-1),promoted];
 const later=fixtures.map(f=>({
  ...f,homeId:f.homeId===replaced?promoted.clubId:f.homeId,
  awayId:f.awayId===replaced?promoted.clubId:f.awayId
 }));
 const before=s.fields.get('app-fixtures-list').children;
 const commit=s.view.prepare(later,{participants});
 assert.equal(s.fields.get('app-fixtures-list').children,before,'Preparation does not mutate mounted fixtures');
 s.route.set({season:'2'});
 commit();
 assert.equal(s.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch).length,8);
 assert.match(contents(s.fields.get('app-fixtures-list')),new RegExp(promoted.primaryName),'Season 2 newly promoted identity is visible');
 assert.doesNotMatch(contents(s.fields.get('app-fixtures-list')),new RegExp(d.clubs.at(-1).primaryName),'Dropped inaugural club is absent');
 const restore=s.view.snapshot();
 assert.throws(()=>s.view.prepare([{...later[0],homeId:99}],{participants}),/Incomplete competition schedule|Invalid fixture/);
 assert.equal(s.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch).length,8,'Rejected fixture set cannot corrupt the rendered season');
 restore();
});
test('FIXTURES-02: eight games per round, stable navigation and real score/null distinctions across every division',()=>{
 for(const d of divisions){
  const {view,fields,route}=setup(d),round=fields.get('app-fixtures-round'),list=fields.get('app-fixtures-list');
  assert.equal(fields.get('app-fixtures-empty').hidden,false);
  const fixtures=schedule(d);fixtures.find(f=>f.round===1).homeGoals=0;fixtures.find(f=>f.round===1).awayGoals=0;
  const commit=view.prepare(fixtures);assert.equal(list.children.length,0,'preparation is detached');commit();
  assert.equal(list.children.length,8);assert.equal(round.disabled,false);
  assert.equal(fields.get('app-fixtures-previous').disabled,true);
  assert.ok(contents(list).includes('0 – 0'),'zero is a played score');
  route.set({matchday:16});
  assert.equal(list.children.length,8);assert.ok(list.children.every(x=>x.dataset.fixtureRound==='16'));
  assert.ok(!contents(list).includes(' – '),'future fixtures do not reveal generated future scores');
  fields.get('app-fixtures-next').emit('click');assert.equal(round.value,'17');
  route.set({matchday:30});assert.equal(fields.get('app-fixtures-next').disabled,false);
  fields.get('app-fixtures-next').emit('click');assert.equal(route.get().matchday,d.tier===1?'playout':'playoffs');
   route.set({matchday:30});
  const restore=view.snapshot();view.prepare(null)();assert.equal(list.children.length,0);restore();
  assert.equal(list.children.length,8);assert.equal(round.value,'30');
 }
});

test('FIXTURES-03: invalid and incomplete schedules never replace valid rendered matches',()=>{
 const d=divisions[0],{view,fields,route}=setup(d),fixtures=schedule(d);
 view.prepare(fixtures)();const previous=fields.get('app-fixtures-list').children;
 const bad=[fixtures.slice(1),[...fixtures,fixtures[0]],fixtures.map((f,i)=>i?f:{...f,homeId:40}),
  fixtures.map((f,i)=>i?f:{...f,round:31}),fixtures.map((f,i)=>i?f:{...f,awayGoals:null}),
  fixtures.map((f,i)=>i?f:{...f,homeGoals:-1}),fixtures.map((f,i)=>i?f:{...f,kickoff:'2026-10-20T12:00:00'}),
  fixtures.map((f,i)=>i?f:{...f,kickoff:'2026-99-99T12:00:00Z'}),
  fixtures.map((f,i)=>i?f:{...f,kickoff:'2026-02-30T12:00:00Z'}),
  fixtures.map((f,i)=>i?f:{...f,kickoff:'2026-10-20T24:00:00Z'}),fixtures.map((f,i)=>i?f:{...f,awayId:f.homeId})];
 for(const data of bad){assert.throws(()=>view.prepare(data));assert.equal(fields.get('app-fixtures-list').children,previous);}
});

test('FIXTURES-04: names are plain text, timing stays unknown unless supplied and selected rounds survive updates',()=>{
 const d=structuredClone(divisions[0]);d.clubs[0].primaryName='<img src=x onerror=alert(1)>';
 const {view,fields,route}=setup(d),fixtures=schedule(d),round=fields.get('app-fixtures-round');
 fixtures.find(f=>f.round===1).kickoff='2026-10-20T12:30:00Z';
 view.prepare(fixtures)();assert.ok(contents(fields.get('app-fixtures-list')).includes('<img src=x onerror=alert(1)>'));
 const walk=n=>[n,...n.children.flatMap(walk)];
 assert.equal(walk(fields.get('app-fixtures-list')).filter(n=>n.tagName==='img').length,0);
 assert.equal(walk(fields.get('app-fixtures-list')).filter(n=>n.tagName==='time').length,0);
 route.set({matchday:23});view.prepare(schedule(d,30))();assert.equal(round.value,'23');
 route.set({matchday:NaN});assert.equal(round.value,'23');
});

test('FIXTURES-05: return to supplied current round is conditional, transactional and preserves selected round',()=>{
 const {view,fields,route}=setup(),button=fields.get('app-fixtures-current');
 assert.equal(button.hidden,true);
 view.prepare(schedule(divisions[0]),{currentMatchday:16})();
 assert.equal(button.hidden,false);
 button.emit('click');assert.equal(route.get().matchday,16);assert.equal(button.hidden,true);
 assert.equal(fields.get('app-fixtures-round').focused,true);
 route.set({matchday:12});assert.equal(button.hidden,false);
 const restore=view.snapshot();view.prepare(null)();assert.equal(button.hidden,true);
 restore();button.emit('click');assert.equal(route.get().matchday,16);
 for(const invalid of [0,31,NaN,'16'])assert.throws(()=>view.prepare(schedule(divisions[0]),{currentMatchday:invalid}));
 route.set({season:'5'});assert.equal(button.hidden,true,'unavailable season hides return-to-current-round control');
 route.set({season:'1'});view.prepare(schedule(divisions[0]))();assert.equal(button.hidden,true,'unknown current round is never inferred');
 for(const currentMatchday of [1,30]){
  view.prepare(schedule(divisions[0],currentMatchday===1?0:30),{currentMatchday})();
  button.emit('click');assert.equal(route.get().matchday,currentMatchday);assert.equal(button.hidden,true);
 }
});


test('FIXTURES-06: matchday controls hide only when no loaded schedule is available',()=>{
 const {view,fields,route}=setup(),toolbar=fields.get('app-fixtures-toolbar');
 assert.equal(toolbar.hidden,true,'loaded empty state hides navigation');
 view.prepare(schedule(divisions[0],0))();
 assert.equal(toolbar.hidden,false,'unplayed scheduled rounds still provide navigation');
 route.set({season:'2'});assert.equal(toolbar.hidden,false,'DEV season 2 retains navigation');
 route.set({season:'3'});assert.equal(toolbar.hidden,false,'DEV season 3 retains navigation');
 route.set({season:'4'});assert.equal(toolbar.hidden,false,'DEV season 4 retains navigation');
 route.set({season:'5'});assert.equal(toolbar.hidden,true,'unavailable season');
 route.set({season:'1'});assert.equal(toolbar.hidden,false,'available season restored');
 const restore=view.snapshot();view.prepare(null)();
 assert.equal(toolbar.hidden,true,'removing a schedule hides empty navigation');
 restore();assert.equal(toolbar.hidden,false,'rollback restores navigation');
});



test('FIXTURES unresolved participants follow #732 rank/winner wording and use official mobile names',()=>{
 const division=divisions.find(d=>d.id==='IT-2');
 const r=setup(division),list=r.fields.get('app-fixtures-list');
 r.view.prepare(schedule(division),{postseason:[]})();
 r.route.set({matchday:'playoffs'});
 const rows=()=>list.children.filter(x=>x.dataset.fixtureMatch);
 const label=(row,side)=>row.children[side].children.find(n=>n.className?.split(' ').includes('app-fixture-name'));
 const spans=(row,side)=>label(row,side).children.map(n=>n.textContent);
 assert.equal(rows().length,5,'the two semifinal legs and final remain present');
 assert.deepEqual(spans(rows()[0],0),['Rank 6','Rank 6'],'lower seed hosts the first leg');
 assert.deepEqual(spans(rows()[0],2),['Rank 3','Rank 3']);
 assert.deepEqual(spans(rows()[2],0),['Rank 3','Rank 3'],'the second leg reverses home/away');
 assert.deepEqual(spans(rows()[2],2),['Rank 6','Rank 6']);
 assert.deepEqual(spans(rows()[4],0),['Winner of semifinal 3 vs 6','Winner 3–6']);
 assert.deepEqual(spans(rows()[4],2),['Winner of semifinal 4 vs 5','Winner 4–5']);
 assert.ok(!contents(list).includes('TBD'),'unknown clubs and fixture timing never display TBD');
 r.document.documentElement.lang='it';
 r.route.set({matchday:'playoffs'});
 assert.deepEqual(spans(rows()[4],0),['Vincente semifinale 3 vs 6','Vincente 3–6'],
  'pending rows are rebuilt on language change without inferred results');
 const first=division.clubs[0];
 r.route.set({matchday:1});
 const leagueRow=rows().find(row=>row.dataset.fixtureMatch.split(':').slice(1).some(id=>Number(id)===first.clubId));
 assert.ok(leagueRow,'known clubs remain on the league fixtures');
 const names=[...label(leagueRow,0).children,...label(leagueRow,2).children].map(n=>n.textContent);
 assert.ok(names.includes(first.compactName),'the official compactName is available for mobile');
 assert.ok(!label(leagueRow,0).children.some(n=>n.className==='app-fixture-name-abbr'),'fixture names never expose a third abbreviation variant');
 const css=read('assets/app.css');
 const compactMedia=css.split('\n').find(line=>line.startsWith('@media(max-width:620px){.app-fixture-match{'));
 assert.ok(compactMedia?.includes('.app-fixture-name-compact{display:inline}'),
  'official compactName is visible inside the mobile fixture media rule');
 assert.doesNotMatch(css,/\.app-fixture-name-abbr/,'no abbreviation-only mobile breakpoint');
 assert.match(css,/@media\(max-width:360px\)\{\.app-fixture-club/,'narrow phones retain the compact label');
 assert.match(css,/#competition-panel-fixtures \.app-fixtures-toolbar\{[\s\S]*?z-index:10/,'selector toolbar stacks above linked score cards');
 assert.match(css,/#competition-panel-fixtures \.app-fixtures-list\{position:relative;z-index:0\}/);
 assert.match(css,/#competition-panel-fixtures \.app-fixtures-picker\{z-index:12\}/);
 assert.ok(css.includes('.app-competition-header:has(#app-competition-season-menu:not([hidden])){z-index:20}'),
  'open season menu raises its ancestor above Fixtures navigation');
 assert.ok(css.includes('.app-fixture-club>.app-fixture-name{display:-webkit-box;flex:0 1 auto;'), 'long compactNames may wrap in their mobile track');
 assert.ok(css.includes('grid-template-columns:minmax(0,1fr) 86px;gap:4px 6px;padding:7px 8px'), 'mobile fixture cards use compact rows');
 assert.ok(css.includes('.app-fixture-club{font-size:12px;gap:6px;min-height:42px}'), 'both actual and skeleton club rows reserve the same 42px height');
 assert.ok(css.includes('grid-template-columns:minmax(0,1fr) 78px;gap:4px 5px;padding-inline:7px'), 'small phones dedicate more width to compactName');
 assert.match(css,/\.app-fixture-result\{grid-column:2;grid-row:1\/3;align-self:stretch;display:grid;/,
  'mobile results stretch across both club rows');
 assert.match(css,/grid-template-rows:minmax\(0,1fr\) auto minmax\(0,1fr\);align-items:center;/,
  'score is positioned on the midpoint independent of metadata heights');
 assert.match(css,/\.app-fixture-result>:is\(\.app-fixture-score,\.app-fixture-score-link\)\{align-self:center;justify-self:center\}/,
  'linked and unlinked results share the score anchor');
 assert.ok(read('assets/competition-fixtures.js').includes('fitViewport:Boolean(fixtureScrollBoundary&&typeof picker.getBoundingClientRect'), 'matchday popup follows the scroll viewport');
 for(const width of [36,30,24])assert.ok(css.includes('app-fixtures-skeleton-crest{flex-basis:'+width+'px;width:'+width+'px;height:'+width+'px}'),
  'skeleton and real mobile crest widths match at each breakpoint');
});

test('FIXTURES pending domestic playout follows the documented home-order reversal',()=>{
 const division=divisions.find(d=>d.id==='IT-1'),r=setup(division);
 r.view.prepare(schedule(division),{postseason:[]})();
 r.route.set({matchday:'playout'});
 const rows=r.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch);
 const name=(row,side)=>row.children[side].children.find(n=>n.className?.split(' ').includes('app-fixture-name')).children[0].textContent;
 assert.equal(rows.length,2);
 assert.deepEqual([name(rows[0],0),name(rows[0],2)],['Rank 14','Rank 13']);
 assert.deepEqual([name(rows[1],0),name(rows[1],2)],['Rank 13','Rank 14']);
});

test('FIXTURES-07: result groups show full time or supplied date above the score and the canonical home stadium below',()=>{
 const canonical=JSON.parse(read('data/clubs.json'));
 for(const d of divisions){
  const {view,fields,route}=setup(d),fixtures=schedule(d);
  fixtures.find(f=>f.round===1).kickoff='2026-10-20T12:30:00Z';
  fixtures.find(f=>f.round===16).kickoff='2026-10-20T12:30:00Z';
  view.prepare(fixtures)();
  const check=played=>{
   for(const row of fields.get('app-fixtures-list').children){
    const homeId=Number(row.dataset.fixtureMatch.split(':')[1]);
    const home=canonical.find(c=>c.countryId===d.countryId&&c.clubId===homeId);
    const result=row.children.find(n=>n.className==='app-fixture-result');
    assert.ok(result,'one result group per match');
    const [status,score,stadium]=result.children;
    assert.equal(score.className,'app-fixture-score');
    assert.equal(stadium.className,'app-fixture-stadium');
    assert.equal(stadium.textContent,home.stadiumName);
    if(played){assert.equal(contents(status),'Full time');assert.equal(status.tagName,'span');}
    else if(row===fields.get('app-fixtures-list').children[0]){
     assert.equal(status.tagName,'time');assert.equal(status.dateTime,'2026-10-20T12:30:00Z');
    }else assert.equal(contents(status),'To be confirmed');
   }
  };
  check(true);route.set({matchday:16});check(false);
 }
});


test('FIXTURES-08: played scores have separate home, separator and away cells',()=>{
 const {view,fields}=setup(),fixtures=schedule(divisions[0]);
 for(const [homeGoals,awayGoals] of [[0,0],[1,11],[10,2]]){
  fixtures.filter(f=>f.round===1).forEach(f=>Object.assign(f,{homeGoals,awayGoals}));
  view.prepare(fixtures)();
  const score=fields.get('app-fixtures-list').children[0].children.find(n=>n.className==='app-fixture-result').children[1];
  assert.deepEqual(score.children.map(n=>n.className),['app-fixture-goals','app-fixture-separator','app-fixture-goals']);
  assert.equal(contents(score),homeGoals+' – '+awayGoals);
 }
});

const postseasonSchedule=(d,day)=>{
 const result=createPreviewPostseason(d,day),games=[];
 for(const tie of result.ties)for(const [leg,round] of [[0,31],[1,32]])games.push({
  round,homeId:tie.clubIds[leg===0?1:0],awayId:tie.clubIds[leg===0?0:1],kickoff:null,
  homeGoals:null,awayGoals:null,afterExtraTime:false,penalties:null,...tie.legs[leg]});
 if(result.final)games.push({round:33,kickoff:null,...result.final});
 return games;
};
test('QA-02 V08: unresolved two-leg playoff boxes keep distinct nodes through rerender and hydration',()=>{
 for(const d of [divisions.find(x=>x.id==='IT-2'),divisions.find(x=>x.id==='IT-1')]){
  const {view,fields,route}=setup(d),tierTwo=d.tier===2;
  const phase=definitions.find(x=>x.id===d.id).rules.phases.find(x=>x.type==='knockout');
  const first=phase.ties.filter(t=>t.legs===2).map(t=>t.id);
  const expected=[...first.map(id=>'pending:31:'+id),
   ...first.map(id=>'pending:32:'+id),...(tierTwo?['pending:33:final']:[])];
  view.prepare(schedule(d,30),{postseason:[]})();
  route.set({matchday:tierTwo?'playoffs':'playout'});
  for(let render=0;render<4;render++){
   const rows=fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch);
   assert.equal(rows.length,tierTwo?5:2,d.id+' full unknown fixture slots');
   assert.deepEqual(rows.map(n=>n.dataset.fixtureMatch),expected,d.id+' stable tie-slot keys');
   assert.equal(new Set(rows).size,rows.length,d.id+' distinct DOM nodes');
   assert.equal(new Set(rows.map(n=>n.dataset.fixtureMatch)).size,rows.length,d.id+' distinct identities');
   assert.ok(rows.every(n=>n.dataset.fixtureRound==='31'||n.dataset.fixtureRound==='32'||n.dataset.fixtureRound==='33'));
   route.set({matchday:30});route.set({matchday:tierTwo?'playoffs':'playout'});
  }
  // Once teams are actually known, use the ordinary immutable match identity
  // and keep exactly the same number of stage boxes on subsequent refreshes.
  const published=postseasonSchedule(d,33);
  view.prepare(schedule(d,30),{postseason:published})();
  const real=fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch);
  assert.equal(real.length,published.length,d.id+' hydrated fixture count');
  assert.ok(real.every(n=>!n.dataset.fixtureMatch.startsWith('pending:')));
  assert.equal(new Set(real).size,real.length);
  view.prepare(schedule(d,30),{postseason:[]})();
  assert.deepEqual(fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch)
    .map(n=>n.dataset.fixtureMatch),expected,d.id+' placeholders restored after invalidation');
 }
});

test('FIXTURES-POSTSEASON: stages remain selectable with placeholders before qualification',()=>{
 for(const d of divisions){
  const {view,fields,route}=setup(d),key=d.tier===1?'playout':'playoffs';
  view.prepare(schedule(d,29),{postseason:postseasonSchedule(d,29)})();
  route.set({matchday:30});assert.equal(fields.get('app-fixtures-next').disabled,false);
  for(const day of [30,31,32,33]){
   const games=postseasonSchedule(d,day);
   view.prepare(schedule(d,30),{postseason:games})();route.set({matchday:30});
   assert.equal(fields.get('app-fixtures-next').disabled,false,'qualified post-season follows day 30');
   fields.get('app-fixtures-next').emit('click');assert.equal(route.get().matchday,key);
   assert.equal(fields.get('app-fixtures-round-label').hidden,true);
   assert.equal(fields.get('app-fixtures-next').disabled,true);
   const rows=fields.get('app-fixtures-list').children.filter(n=>n.className==='app-fixture-match');
   assert.equal(rows.length,d.tier===1?2:5);
   assert.deepEqual(rows.slice(0,games.length).map(row=>row.dataset.fixtureMatch),[...games].sort((a,b)=>a.round-b.round).map(g=>g.round+':'+g.homeId+':'+g.awayId));
   const walk=n=>[n,...n.children.flatMap(walk)];
   const scores=walk(fields.get('app-fixtures-list')).filter(n=>n.className==='app-fixture-goals');
   assert.equal(scores.length,games.filter(g=>g.homeGoals!==null).length*2);
   const restore=view.snapshot();view.prepare(schedule(d,29),{postseason:[]})();
   assert.equal(route.get().matchday,key,'rollback preserves the placeholder post-season route');
   restore();route.set({matchday:key});assert.equal(fields.get('app-fixtures-list').children.filter(n=>n.className==='app-fixture-match').length,rows.length);
   fields.get('app-fixtures-previous').emit('click');assert.equal(route.get().matchday,30);
  }
  view.prepare(null)();assert.equal(fields.get('app-fixtures-toolbar').hidden,true);
 }
});
test('FIXTURES-POSTSEASON: invalid extra fixtures fail before mutating the league or playoff view',()=>{
 const d=divisions.find(d=>d.tier===2),{view,fields,route}=setup(d),games=postseasonSchedule(d,33);
 view.prepare(schedule(d,30),{postseason:games})();route.set({matchday:'playoffs'});
 const before=fields.get('app-fixtures-list').children;
 const wrongFinal=games.map(g=>g.round===33?{...g,homeId:games[0].homeId,awayId:games[0].awayId,afterExtraTime:false,penalties:null}:g);
 const unplayedFirst=games.map(g=>g.round===31?{...g,homeGoals:null,awayGoals:null}:g);
 for(const invalid of [games.slice(1),games.map((g,i)=>i?g:{...g,homeId:999}),games.map((g,i)=>i?g:{...g,round:34}),games.map((g,i)=>i?g:{...g,awayGoals:null}),games.map((g,i)=>i?g:{...g,awayId:g.homeId}),wrongFinal,unplayedFirst]){
  assert.throws(()=>view.prepare(schedule(d,30),{postseason:invalid}));assert.equal(fields.get('app-fixtures-list').children,before);
 }
});

// Regression: Debug progress must not detach mounted crest hosts on incremental updates.
test("DEBUG-CREST-01 preserves mounted standings and Fixtures crest hosts",()=>{
 const dev=readFileSync(new URL("../tools/dev-standings-preview-client.mjs",import.meta.url),"utf8");
 const fixtures=readFileSync(new URL("../assets/competition-fixtures.js",import.meta.url),"utf8");
 assert.match(dev,/if\(restorePrevious\?\.refresh[\s\S]*?return restorePrevious;/);
 assert.match(fixtures,/const existing=new Map\(\[\.\.\.fields\.list\.children\]/);
 assert.match(fixtures,/return previous;/);
 assert.match(fixtures,/const next=matches\.map\(item=>\{/);
 assert.match(fixtures,/if\(typeof fields\.list\.insertBefore==="function"\)/);
});

test("STANDINGS-DEBUG-OUTCOME-01 clears stale winner and position bands",()=>{
 const page=read("assets/competition-page.js");
 assert.match(page,/if \(row\.dataset\.standingOutcome\) delete row\.dataset\.standingOutcome;/);
 assert.match(page,/row\.getAttribute\?\.\("aria-describedby"\)\?\.startsWith\("standings-outcome-"\)/);
 assert.match(page,/if \(outcome\) \{\s*row\.dataset\.standingOutcome = outcome;/);
});

test('A03-04E2: fixture identities delegate to the real registry with canonical home/away links',()=>{
 const calls=[],registry=Object.freeze({...routeRegistry,buildRoute(identity){calls.push(identity);return routeRegistry.buildRoute(identity)}});
 const d=divisions[0],r=setup(d,registry),walk=node=>[node,...node.children.flatMap(walk)];
 r.view.prepare(schedule(d))();
 const links=walk(r.fields.get('app-fixtures-list')).filter(n=>n.tagName==='a').map(n=>n.href).sort();
 assert.deepEqual(links,d.clubs.map(club=>'/clubs/it/'+club.clubId+'/overview').sort());
 assert.equal(calls.filter(c=>c.kind==='club').length,16);
});

test('FIXTURES first paint resolves URL/Debug selection and knockout skeleton counts from rules',async()=>{
 const {fixturesShellConfig,resolveFixtureSelection}=await import('../tools/fixtures-static-shell.mjs');
 for(const definition of definitions){
  const config=fixturesShellConfig(definition);
  assert.equal(resolveFixtureSelection(config,{}).value,1);
  const league=resolveFixtureSelection(config,{matchday:'2'});
  assert.equal(league.groups[0].count,definition.capacity/2);
  for(const choice of config.choices){
   assert.equal(resolveFixtureSelection(config,{matchday:String(choice.value)}).value,choice.value);
   assert.ok(choice.groups.every(g=>g.count>0));
  }
 }
 const domestic=fixturesShellConfig(definitions.find(d=>d.id==='IT-1'));
 assert.equal(resolveFixtureSelection(domestic,{currentSeason:3,season:3,matchdays:15}).value,16);
 assert.equal(resolveFixtureSelection(domestic,{matchday:'invalid',currentSeason:3,matchdays:15}).value,1);
 assert.equal(resolveFixtureSelection(domestic,{currentSeason:3,season:3,day:28}).value,17);
 assert.deepEqual(resolveFixtureSelection(domestic,{matchday:'playout'}).groups.map(g=>g.count),[1,1]);
 assert.equal(resolveFixtureSelection(domestic,{matchday:'playout'}).labels.en,'Play-out');
 const promotion=fixturesShellConfig(definitions.find(d=>d.id==='IT-2'));
 assert.deepEqual(resolveFixtureSelection(promotion,{matchday:'playoffs'}).groups.map(g=>g.count),[2,2,1]);
 const cup=fixturesShellConfig(definitions.find(d=>d.id==='int-1'));
 assert.equal(resolveFixtureSelection(cup,{matchday:'final:1'}).groups[0].count,1);
 assert.equal(resolveFixtureSelection(cup,{matchday:'quarterfinals:2'}).groups[0].count,4);
 assert.deepEqual(resolveFixtureSelection(cup,{matchday:'quarterfinals:2'}).groups.map(g=>g.count),[4,4]);
 assert.equal(resolveFixtureSelection(cup,{matchday:'quarterfinals:2'}).value,'quarterfinals:1');
 assert.equal(resolveFixtureSelection(cup,{matchday:'quarterfinals:2'}).labels.en,'Quarter-finals');
  for(const phase of ['playoffs','quarterfinals','semifinals','final']){
   assert.equal(resolveFixtureSelection(cup,{matchday:phase}).value,phase+':1','Phase-only URLs must choose the correct first-paint skeleton');
  }
 assert.equal(resolveFixtureSelection(cup,{currentSeason:1,season:1,day:31}).value,'playoffs:1');
});

test('FIXTURES static toolbar and skeleton are present before dynamic scripts on all 18 routes',()=>{
 for(const d of definitions){
  const html=read('competitions/'+d.slug+'/index.html');
  assert.match(html,/id="app-fixtures-toolbar">/);
  assert.ok(html.includes('id="app-fixtures-skeleton"'));
  assert.ok(html.includes('data-fixtures-first-paint'));
  for(const prefix of ['fa','fc'])assert.ok(!html.includes('data-'+prefix+'-debug-pending="true"] #competition-panel-fixtures'));
 }
});

test('FIXTURES inline bootstrap selects leg-specific skeletons synchronously without API calls',async()=>{
 const {fixturesShellConfig}=await import('../tools/fixtures-static-shell.mjs');
 for(const id of ['IT-1','IT-2','int-1','int-2']){
  const d=definitions.find(d=>d.id===id),config=fixturesShellConfig(d),html=read('competitions/'+d.slug+'/index.html');
  const script=html.match(/<script data-fixtures-first-paint>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  for(const choice of config.choices.filter(c=>c.value===2||typeof c.value==='string'))for(const lang of ['en','de','es','fr','it']){
   const skeleton=node(),number=node(),label=node(),picker=node(),panel=node('section');panel.hidden=true;
   picker.querySelectorAll=()=>[];
   const root={lang,dataset:{competitionView:'fixtures'},removeAttribute(name){this.removed=name;}};
   const fields={'competition-panel-fixtures':panel,'app-fixtures-skeleton':skeleton,'app-fixtures-round-number':number,'app-fixtures-round-label':label,'app-fixtures-picker':picker};
   const window={fcDebugEnabled:false};
   const document={documentElement:root,getElementById:id=>fields[id],querySelector:selector=>({content:{cloneNode:()=>({template:selector})}})};
   runInNewContext(script,{window,document,URLSearchParams,location:{search:'?matchday='+encodeURIComponent(choice.value)},sessionStorage:{getItem:()=>null},fetch(){throw Error('No prepaint API requests')}});
   assert.equal(window.fcFixturesInitialChoice,choice.value);
   assert.equal(number.textContent,typeof choice.value==='number'?String(choice.value):choice.labels[lang]);
   assert.equal(root.removed,'data-fc-competition-prepaint');
   assert.equal(panel.hidden,false,'The Fixtures panel itself must be visible before async hydration');
   assert.equal(label.hidden,typeof choice.value!=='number');
  }
 }
});

test('International Fixtures groups both legs under one phase without changing sporting choices',()=>{
 const cup=definitions.find(d=>d.id==='int-1');
 assert.equal(rules.fixtureChoices(cup).length,13,'Calendar and data contracts retain individual legs');
 assert.deepEqual(rulesView.fixturesDisplayChoices(cup).map(c=>c.value),[1,2,3,4,5,6,'playoffs:1','quarterfinals:1','semifinals:1','final:1']);
 const r=setup(cup);
 assert.equal(r.choices.filter(c=>!/^\d+$/.test(c.dataset.fixtureRoundChoice)).length,4);
 const participants=Array.from({length:24},(_,i)=>({countryId:['IT','ENG','ES'][Math.floor(i/8)],clubId:i%8+1,primaryName:'Club '+i}));
 const home=rules.clubKey(participants[11]),away=rules.clubKey(participants[4]);
 const fixtures=[{phaseId:'playoffs',tieId:'p512',leg:1,homeId:home,awayId:away,homeGoals:1,awayGoals:0,kickoff:null},{phaseId:'playoffs',tieId:'p512',leg:2,homeId:away,awayId:home,homeGoals:null,awayGoals:null,kickoff:null}];
 r.window.fcCompetitionContext={definition:cup,selectedSeason:1,seasonData:{participants,fixtures,results:[],statistics:{standings:participants.map(club=>({club,played:6}))}}};
 r.events['fc:competition-context-change']();r.route.set({matchday:'playoffs:2'});
 assert.equal(r.route.get().matchday,'playoffs:1','A legacy second-leg link selects the grouped phase');
 const items=r.fields.get('app-fixtures-list').children;
 assert.equal(items.filter(n=>n.dataset.fixtureMatch).length,2);
 assert.deepEqual(items.filter(n=>n.className==='app-fixture-stage').map(contents),['First leg','Second leg']);
 assert.equal(contents(r.fields.get('app-fixtures-round-number')),'Playoffs');
});

test('Fixtures navigation is visible while loading and hidden for a loaded empty calendar',()=>{
 const r=setup();
 assert.equal(r.fields.get('app-fixtures-toolbar').hidden,true);
 r.document.documentElement.dataset.fcStandingsLoading='true';r.route.set({matchday:1});
 assert.equal(r.fields.get('app-fixtures-toolbar').hidden,false);
 r.document.documentElement.dataset.fcStandingsLoading='false';r.route.set({matchday:1});
 assert.equal(r.fields.get('app-fixtures-toolbar').hidden,true);
 r.view.prepare(schedule(divisions[0]))();
 assert.equal(r.fields.get('app-fixtures-toolbar').hidden,false);
});


test('Fixtures loading controls stay visible but disabled until actual matches arrive',()=>{
 const r=setup();r.document.documentElement.dataset.fcStandingsLoading='true';r.route.set({matchday:1});
 const {fields,route,view}=r;
 assert.equal(fields.get('app-fixtures-toolbar').hidden,false);
 assert.equal(fields.get('app-fixtures-round').disabled,true);
 assert.equal(fields.get('app-fixtures-previous').disabled,true);
 assert.equal(fields.get('app-fixtures-next').disabled,true);
 fields.get('app-fixtures-next').emit('click');
 fields.get('app-fixtures-previous').emit('click');
 assert.equal(route.get().matchday,1,'disabled arrows do not change rounds');
 r.document.documentElement.dataset.fcStandingsLoading='false';
 view.prepare(schedule(divisions[0]))();
 assert.equal(fields.get('app-fixtures-round').disabled,false);
 assert.equal(fields.get('app-fixtures-next').disabled,false);
 fields.get('app-fixtures-next').emit('click');
 assert.equal(route.get().matchday,2,'navigation activates after matches appear');
});

test('#601 Season 2 domestic draw renders promoted entrants before the separate entrants response',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const manifest=JSON.parse(read('competitions/_shared/manifest.json'));
 const promotion=new Map([[5,17],[10,18],[15,24]]);
 const replace=id=>promotion.get(id)??id;
 const games=createPreviewStandings(division,30).fixtures.map((f,i)=>{
  const h=replace(f.homeId),a=replace(f.awayId),marker='N'+String(f.round).padStart(2,'0');
  return {matchId:String(8165+i),sourceFixtureId:'season:2:IT-1:'+marker+':IT-'+h+':IT-'+a,
   phaseId:'league',round:f.round,day:12+f.round,marker,
   homeClubId:'IT-'+h,awayClubId:'IT-'+a};
 });
 const pending={source:'authoritative',worldStatus:'loading',world:null};
 const ready={source:'authoritative',worldStatus:'ready',world:{
  generation:'550e8400-e29b-41d4-a716-446655440000',
  revision:74,seasonNumber:2,day:3,phase:'active'}};
 let requests=0;
 const r=setup(division,routeRegistry,{source:pending,fetchImpl:async url=>{
  requests++;assert.equal(url,'/api/matches/seasons/2/competitions/IT-1');
  return {ok:true,status:200,json:async()=>({
   schemaVersion:1,providerId:'authoritative-world',status:'published',
   season:2,competitionId:'IT-1',provenance:{kind:'authoritative'},
   fixtures:games
  })};
 }});
 r.route.set({season:'2'});
 r.window.fcCompetitionContext.selectedSeason=2;
 r.window.fcCompetitionManifestPromise=Promise.resolve(manifest);
 r.publishSource(ready);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests,1,'only one official published draw read is needed');
 const list=r.fields.get('app-fixtures-list');
 const panel=r.fields.get('competition-panel-fixtures');
 assert.equal(list.hidden,false,'published league is actually visible, not just mounted in a hidden list');
 assert.equal(r.fields.get('app-fixtures-empty').hidden,true);
 assert.equal(panel.dataset.fcContentState,'available');
 assert.equal(list.children.filter(n=>n.dataset.fixtureMatch).length,8,
  'all eight matchday fixtures display even before entrants-only hydration');
 const visit=n=>[n,...n.children.flatMap(visit)];
 const links=list.children.flatMap(visit).filter(n=>n.className==='app-fixture-score-link');
 assert.equal(links.length,8,'promoted participants retain verified match links');
 assert.ok(links.every(link=>/^\/matches\/[1-9][0-9]*$/.test(link.href)));
 assert.ok([17,18,24].every(id=>games.some(g=>g.round===1&&
  (g.homeClubId==='IT-'+id||g.awayClubId==='IT-'+id))),
  'round 1 includes the real season-two promotion cohort');
 const entrants=manifest.divisions.filter(d=>d.countryId==='IT')
  .flatMap(d=>d.clubs).filter(c=>games.some(g=>
   g.homeClubId===rules.clubKey(c)||g.awayClubId===rules.clubKey(c)));
 r.window.fcCompetitionContext.seasonData={
  season:2,entrantsOnly:true,participants:entrants,
  fixtures:null,postseason:[],currentMatchday:null,
  provenance:{kind:'authoritative'}
 };
 r.events['fc:competition-context-change']();
 assert.equal(list.children.filter(n=>n.dataset.fixtureMatch).length,8,
  'late entrants-only hydration must not erase the published draw');
 assert.equal(list.hidden,false,'entrants-only fixtures:null must not hide the verified published schedule');
 assert.equal(r.fields.get('app-fixtures-empty').hidden,true,'avoid incorrect empty-state message');
 assert.equal(panel.dataset.fcContentState,'available','published matches override entrants-only null');
 assert.equal(requests,1,'confirmed entrants reuse the same draw and revision');
});

test('published domestic Fixtures appear at day 2, before worldwide calendar publication',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:7,seasonNumber:1,day:2,phase:'active'}};
 const committed=createPreviewStandings(division,30).fixtures.map((f,i)=>({
  matchId:String(i+1),sourceFixtureId:'season:1:IT-1:N'+String(f.round).padStart(2,'0')+':IT-'+f.homeId+':IT-'+f.awayId,
  phaseId:'league',round:f.round,day:13+f.round-1,
  homeClubId:'IT-'+f.homeId,awayClubId:'IT-'+f.awayId,marker:'N'+String(f.round).padStart(2,'0')
 }));
 let requests=0;
 const view=setup(division,routeRegistry,{source,fetchImpl:async path=>{
  requests++;assert.equal(path,'/api/matches/seasons/1/competitions/IT-1');
  return {ok:true,status:200,json:async()=>({
   schemaVersion:1,providerId:'authoritative-world',season:1,competitionId:'IT-1',
   status:'published',fixtures:committed,provenance:{kind:'authoritative',sourceKind:'domestic',sourceHash:'a'.repeat(64)}
  })};
 }});
 await new Promise(resolve=>setImmediate(resolve));
 const displayed=view.fields.get('app-fixtures-list').children;
 assert.equal(requests,1);
 assert.equal(displayed.filter(row=>row.dataset.fixtureMatch).length,8);
 assert.equal(view.fields.get('app-fixtures-empty').hidden,true);
 assert.equal(view.fields.get('app-fixtures-toolbar').hidden,false);
 const visit=n=>[n,...n.children.flatMap(visit)];
 const links=displayed.flatMap(visit).filter(n=>n.tagName==='a'&&n.className==='app-fixture-score-link');
 assert.equal(links.length,8,'eight published fixtures show eight stable score links');
 assert.ok(links.every(n=>/^\/matches\/[1-9][0-9]*$/.test(n.href)));
 assert.ok(links.every(n=>n.attrs['aria-label']?.startsWith('Open match: ')));
 const native=displayed.flatMap(visit).filter(n=>n.className==='app-fixture-native-link');
 assert.equal(native.length,8,'each verified match card includes a native new-tab target');
 assert.deepEqual(native.map(n=>n.href),links.map(n=>n.href));
 assert.ok(native.every(n=>n.attrs.tabindex==='-1'&&n.attrs['aria-hidden']==='true'));
 assert.ok(native.every(n=>n.attrs.target===undefined),'normal clicks do not force a new tab');
 assert.ok(displayed.filter(row=>row.dataset.fixtureMatch).every(row=>row.className.includes('is-match-link')));
 const target={closest:selector=>selector.startsWith('a,button')?null:selector==='.app-fixture-match.is-match-link'?displayed[0]:null};
 view.fields.get('app-fixtures-list').events.click({button:0,target,defaultPrevented:false});
 assert.equal(links[0].clicked,true,'the entire card opens its native match anchor');
 links[0].clicked=false;
 const ownLink={closest:selector=>selector.startsWith('a,button')?links[0]:displayed[0]};
 view.fields.get('app-fixtures-list').events.click({button:0,target:ownLink,defaultPrevented:false});
 assert.equal(links[0].clicked,false,'direct club/score anchors are not hijacked');
 const styles=read('assets/app.css');
 assert.match(styles,/html:not\(\[data-fc-fixture-hover-suspended\]\) \.app-fixture-match\.is-match-link:hover[\s\S]*?background:color-mix/);
 assert.doesNotMatch(styles,/\.app-fixture-score-link:is\(:hover,:focus-visible\)/);
 assert.match(styles,/\.app-fixture-native-link\{position:absolute;inset:0;z-index:1;display:block\}/);
 assert.match(styles,/\.app-fixture-match\.is-match-link \.app-fixture-name,[\s\S]*?\.app-fixture-score-link\{position:relative;z-index:2\}/);
});

function publishedCupDraw(manifest,cupId){
 const countries=[...new Set(manifest.divisions.filter(d=>d.tier===1).map(d=>d.countryId))];
 assert.equal(countries.length,8,'official INT24 draws span eight nations');
 const clubsByCountry=new Map(countries.map(id=>[id,manifest.divisions.find(d=>d.tier===1&&d.countryId===id).clubs.slice(0,3)]));
 const committed=[],order=[...countries];
 for(let round=1;round<=6;round++){
  for(let group=0;group<4;group++)for(let slot=0;slot<3;slot++){
   const home=clubsByCountry.get(order[group])[slot],away=clubsByCountry.get(order[7-group])[slot];
   const homeId=rules.clubKey(home),awayId=rules.clubKey(away),marker='I'+String(round).padStart(2,'0');
   committed.push({matchId:String(committed.length+1),sourceFixtureId:'season:1:'+cupId+':'+marker+':'+homeId+':'+awayId,
    phaseId:'league',marker,round,day:round+12,homeClubId:homeId,awayClubId:awayId});
  }
  order.splice(1,0,order.pop());
 }
 return committed;
}
for(const cupId of ['int-1','int-2'])test('#605 official published '+cupId+' draw renders six rounds before the season projection',async()=>{
 const manifest=JSON.parse(read('competitions/_shared/manifest.json'));
 const cup=definitions.find(d=>d.id===cupId);
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:10,seasonNumber:1,day:3,phase:'active'}};
 const committed=publishedCupDraw(manifest,cupId);
 let requests=0;
 const view=setup(cup,routeRegistry,{source,fetchImpl:async path=>{
  requests++;assert.equal(path,'/api/matches/seasons/1/competitions/'+cupId);
  return {ok:true,status:200,json:async()=>({schemaVersion:1,providerId:'authoritative-world',
   status:'published',season:1,competitionId:cupId,provenance:{kind:'authoritative'},
   fixtures:committed})};
 }});
 view.window.fcCompetitionManifestPromise=Promise.resolve(manifest);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests,1);
 assert.equal(view.window.fcCompetitionContext.seasonData,null,'the complete season source is not a prerequisite');
 assert.equal(view.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch).length,12);
 assert.equal(view.fields.get('app-fixtures-empty').hidden,true);
 const visit=n=>[n,...n.children.flatMap(visit)];
 const links=view.fields.get('app-fixtures-list').children.flatMap(visit)
  .filter(n=>n.className==='app-fixture-score-link');
 assert.equal(links.length,12,'every published cup match has its official link');
 assert.ok(links.every(link=>link.href.startsWith('/matches/')&&Number.isSafeInteger(Number(link.href.slice(9)))));
 view.events['fc:competition-context-change']();
 assert.equal(view.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch).length,12,
  'an empty full-season read must not erase an independently published cup draw');
 view.route.set({matchday:6});
 assert.equal(view.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch).length,12,
  'all six published international rounds remain available');
 assert.equal(requests,1,'navigation reuses the authoritative draw');
});

test('#605 scored competition fixtures keep official goals when linked to published IDs',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:9,seasonNumber:1,day:17,phase:'active'}};
 const fixtures=schedule(division,5);
 const collection=fixtures.map((g,i)=>({
  matchId:String(i+1),
  sourceFixtureId:'season:1:IT-1:N'+String(g.round).padStart(2,'0')+':IT-'+g.homeId+':IT-'+g.awayId,
  phaseId:'league',marker:'N'+String(g.round).padStart(2,'0'),day:g.round+12,round:g.round,
  homeClubId:'IT-'+g.homeId,awayClubId:'IT-'+g.awayId
 }));
 let requests=0;
 const testView=setup(division,routeRegistry,{source,fetchImpl:async()=>{
  requests++;return {ok:true,json:async()=>({
   schemaVersion:1,providerId:'authoritative-world',status:'published',season:1,
   competitionId:'IT-1',provenance:{kind:'authoritative'},fixtures:collection})};
 }});
 await new Promise(resolve=>setImmediate(resolve));
 const preHydrationRows=testView.fields.get('app-fixtures-list').children;
 const preHydrationVisit=n=>[n,...n.children.flatMap(preHydrationVisit)];
 const preLinks=preHydrationRows.flatMap(preHydrationVisit).filter(n=>n.className==='app-fixture-score-link');
 assert.equal(requests,1,'official collection is requested before score hydration');
 assert.equal(preLinks.length,8,'published score links exist before score hydration');
 const officialFixtures=fixtures.map(game=>({
  ...game,sourceFixtureId:'season:1:IT-1:N'+String(game.round).padStart(2,'0')+':IT-'+game.homeId+':IT-'+game.awayId,
  marker:'N'+String(game.round).padStart(2,'0'),day:game.round+12
 }));
 testView.window.fcCompetitionContext.seasonData={
  provenance:{kind:'authoritative'},season:1,participants:division.clubs,
  fixtures:officialFixtures,postseason:[],currentMatchday:1
 };
 testView.events['fc:competition-context-change']();
 const visit=n=>[n,...n.children.flatMap(visit)];
 const matches=testView.fields.get('app-fixtures-list').children;
 assert.equal(matches.length,8);
 assert.equal(matches.flatMap(visit).filter(n=>n.className==='app-fixture-score-link').length,8);
 assert.equal(matches.flatMap(visit).filter(n=>n.className==='app-fixture-native-link').length,8,
  'hydrating official scores retains the native new-tab target');
 assert.ok(matches.every(n=>n.className.includes('is-match-link')),
  'the full-card click affordance survives authoritative score hydration');
 assert.equal(requests,1,'same official list is reused when the scored view hydrates');
 assert.ok(matches.some(n=>/\d+/.test(contents(n))),'verified score nodes are still present');
});

test('#605 Fixtures starts public match API when world changes from loading to ready',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const boot={source:'authoritative',worldStatus:'loading',world:null};
 const ready={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:7,seasonNumber:1,day:2,phase:'active'}};
 const committed=createPreviewStandings(division,30).fixtures.map((f,i)=>({
  matchId:String(i+1),sourceFixtureId:'season:1:IT-1:N'+String(f.round).padStart(2,'0')+':IT-'+f.homeId+':IT-'+f.awayId,
  phaseId:'league',round:f.round,day:13+f.round-1,marker:'N'+String(f.round).padStart(2,'0'),
  homeClubId:'IT-'+f.homeId,awayClubId:'IT-'+f.awayId
 }));
 let requests=0;
 const r=setup(division,routeRegistry,{source:boot,fetchImpl:async url=>{
  requests++;assert.equal(url,'/api/matches/seasons/1/competitions/IT-1');
  return {ok:true,status:200,json:async()=>({schemaVersion:1,providerId:'authoritative-world',
   status:'published',season:1,competitionId:'IT-1',provenance:{kind:'authoritative'},fixtures:committed})};
 }});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests,0,'unverified world does not authorize an API request');
 r.publishSource(ready);
 await new Promise(resolve=>setImmediate(resolve));
 const visit=n=>[n,...n.children.flatMap(visit)];
 const scoreLinks=r.fields.get('app-fixtures-list').children.flatMap(visit).filter(n=>n.className==='app-fixture-score-link');
 assert.equal(requests,1,'world-ready transition triggers one published match request');
 assert.equal(scoreLinks.length,8,'verified fixtures become clickable without re-entering the tab');
 r.publishSource(ready);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests,1,'repeated world snapshots reuse the same collection');
 r.publishSource({...ready,source:'dev'});
 assert.equal(r.fields.get('app-fixtures-list').children.flatMap(visit).filter(n=>n.className==='app-fixture-score-link').length,0,
  'DEV source invalidates published link identities');
 assert.equal(r.fields.get('app-fixtures-list').children.flatMap(visit).filter(n=>n.className==='app-fixture-native-link').length,0,
  'DEV source invalidates native card links as well');
});

test('#605 scrolling suppresses stale fixture hover until the mouse genuinely moves',()=>{
 const view=setup(divisions[0],routeRegistry);
 const state=view.document.documentElement.dataset;
 view.events.pointermove({pointerType:'mouse',clientX:200,clientY:120});
 assert.equal(state.fcFixtureHoverSuspended,undefined);
 view.events.scroll();
 assert.equal(state.fcFixtureHoverSuspended,'true','scroll immediately clears visual hover');
 assert.equal(state.faFixtureHoverSuspended,undefined,'retired hover dataset key must not be written');
 view.events.pointermove({pointerType:'mouse',clientX:200,clientY:120});
 assert.equal(state.fcFixtureHoverSuspended,'true','scroll-generated stationary pointermove does not restore hover');
 view.events.pointermove({pointerType:'touch',clientX:210,clientY:120});
 assert.equal(state.fcFixtureHoverSuspended,'true','touch does not fake a mouse re-entry');
 view.events.pointermove({pointerType:'mouse',clientX:203,clientY:120});
 assert.equal(state.fcFixtureHoverSuspended,undefined,'moving the mouse restores hover');
 view.events.scroll();
 assert.equal(state.fcFixtureHoverSuspended,'true');
 view.events.pointermove({pointerType:'mouse',clientX:205,clientY:122});
 assert.equal(state.fcFixtureHoverSuspended,undefined,'a new deliberate move restores hover');
 const css=read('assets/app.css');
 assert.match(css,/\.app-fixture-match\.is-match-link\{cursor:pointer;transition:background-color \.15s ease,border-color \.15s ease\}/,
  'scroll hover dismissal retains the standard fade-out');
 assert.doesNotMatch(css,/html\[data-fc-fixture-hover-suspended\] \.app-fixture-match\.is-match-link\{transition:none\}/);
 assert.match(css,/\.app-fixture-match\.is-match-link:has\(\.app-fixture-score-link:focus-visible\)/,
  'keyboard focus remains visible even when mouse hover is suspended');
});


test('#605 published Postseason bracket gives each leg its own official match link',async()=>{
 const division=divisions.find(d=>d.id==='IT-2');
 const definition=definitions.find(d=>d.id==='IT-2');
 const phases=definition.rules.phases.filter(p=>p.type==='knockout');
 const slots=phases.flatMap(phase=>phase.ties.flatMap(tie=>
  Array.from({length:tie.legs},(_,i)=>({phase,tie,leg:i+1,matchId:String(241+slotsFor(phase,tie,i))}))));
 function slotsFor(phase,tie,leg){
  const preceding=phases.flatMap(p=>p.ties.map(t=>({phase:p,tie:t})));
  let offset=0;
  for(const pair of preceding){
   if(pair.phase===phase&&pair.tie===tie)return offset+leg;
   offset+=pair.tie.legs;
  }
  throw Error('Tie slot missing');
 }
 const bracket=node();
 const cards=phases.flatMap(phase=>phase.ties.map(tie=>{
  const card=node();card.className='fc-bracket-card';card.dataset.bracketTie=tie.id;
  card.querySelectorAll=selector=>selector==='.fc-bracket-match-link'
   ?card.children.filter(child=>child.className==='fc-bracket-match-link'):[];
  return {phase,tie,card};
 }));
 bracket.querySelectorAll=selector=>selector==='[data-bracket-tie]'?cards.map(x=>x.card):[];
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:8,seasonNumber:1,day:2,phase:'active'}};
 const league=createPreviewStandings(division,30).fixtures.map((f,i)=>({
  matchId:String(i+1),sourceFixtureId:'season:1:IT-2:N'+String(f.round).padStart(2,'0')+':IT-'+f.homeId+':IT-'+f.awayId,
  phaseId:'league',round:f.round,day:13+f.round-1,marker:'N'+String(f.round).padStart(2,'0'),
  homeClubId:'IT-'+f.homeId,awayClubId:'IT-'+f.awayId
 }));
 const knockout=slots.map(({phase,tie,leg,matchId})=>({
  matchId,sourceFixtureId:null,phaseId:phase.id,tieId:tie.id,leg,
  marker:'N'+(30+leg),day:51+leg,round:30+leg,homeClubId:null,awayClubId:null
 }));
 let requests=0;
 const r=setup(division,routeRegistry,{source,bracket,fetchImpl:async()=>{
  requests++;return {ok:true,status:200,json:async()=>({
   schemaVersion:1,providerId:'authoritative-world',status:'published',season:1,
   competitionId:'IT-2',provenance:{kind:'authoritative'},fixtures:[...league,...knockout]})};
 }});
 r.route.set({view:'postseason'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests,1,'Postseason reuses the published competition lookup');
 assert.equal(cards.length,3,'two two-leg semifinal cards and the single final');
 const hrefs=cards.flatMap(({card})=>card.querySelectorAll('.fc-bracket-match-link')
  .filter(x=>x.dataset.fcMatchRow==='1').map(x=>x.href));
 assert.deepEqual(hrefs,slots.map(x=>'/matches/'+x.matchId),
  'separate first/second-leg score-column targets and the full final exist without squads');
 // Switching to the normal Fixtures page preserves the reserved match IDs;
 // its TBD rows must open real official pages, never fabricated pairings.
 r.route.set({view:'fixtures',matchday:'playoffs'});
 const visit=n=>[n,...n.children.flatMap(visit)];
 const pendingLinks=r.fields.get('app-fixtures-list').children.flatMap(visit)
  .filter(n=>n.className==='app-fixture-score-link');
 assert.ok(pendingLinks.length>=4,'domestic knockout placeholders have published clickable IDs');
 assert.ok(pendingLinks.every(a=>/^\/matches\/[1-9][0-9]*$/.test(a.href)));
 r.route.set({view:'postseason'});
 assert.ok(cards.every(({card})=>card.classList.contains('is-match-link')));
 assert.ok(cards.every(({card})=>card.dataset.faMatchLegs===undefined&&card.querySelectorAll('.fc-bracket-match-link').every(link=>link.dataset.faMatchLeg===undefined&&link.dataset.faMatchRow===undefined)),'retired knockout dataset markers are never written');
 assert.ok(cards.filter(x=>x.tie.legs===1).every(x=>x.card.dataset.fcMatchLegs==='1'));
 assert.ok(cards.filter(x=>x.tie.legs===2).every(x=>x.card.dataset.fcMatchLegs==='2'));
 assert.ok(cards.every(({card})=>card.querySelectorAll('.fc-bracket-match-link')
   .filter(link=>link.dataset.fcMatchRow==='1')
   .every(link=>/^Open match: /.test(link.attrs['aria-label']))));
 assert.ok(cards.every(({card})=>card.querySelectorAll('.fc-bracket-match-link')
  .every(link=>link.attrs.title===undefined)),
  'leg labels remain accessible without hover title tooltips');
 r.document.documentElement.lang='it';
 r.events['fc:competition-route-change']();
 await Promise.resolve();
 assert.ok(cards.every(({card})=>card.querySelectorAll('.fc-bracket-match-link')
   .filter(link=>link.dataset.fcMatchRow==='1')
   .every(link=>/^Apri partita: /.test(link.attrs['aria-label']))),
  'postseason links update accessible names for the selected locale');
 assert.ok(cards.every(({card})=>card.querySelectorAll('.fc-bracket-match-link')
  .every(link=>link.attrs.title===undefined)),
  'first/second-leg links do not show title tooltips after language updates');
 const final=cards.find(x=>x.tie.legs===1);
 assert.equal(final.card.querySelectorAll('.fc-bracket-match-link').length,2,
  'the single final has two real native score-box links');
 const semis=cards.filter(x=>x.tie.legs===2);
 assert.ok(semis.every(x=>x.card.querySelectorAll('.fc-bracket-match-link').length===4),
  'both legs have two score-box targets each, even with TBD clubs');
 assert.ok(semis.every(x=>x.card.querySelectorAll('.fc-bracket-match-link')
   .filter(a=>a.dataset.fcMatchRow==='1').map(a=>a.dataset.fcMatchLeg).join(',')==='1,2'),'leg identities remain distinct');
 assert.ok(cards.every(({card})=>card.querySelectorAll('.fc-bracket-match-link')
  .filter(link=>link.dataset.fcMatchRow==='2')
  .every(link=>link.attrs.tabindex==='-1'&&link.attrs['aria-hidden']==='true'&&
    link.attrs['aria-label']===undefined)),
  'second row anchors are pointer-only without duplicate keyboard focus');
 assert.ok(cards.every(({card})=>card.querySelectorAll('.fc-bracket-match-link')
  .filter(link=>link.dataset.fcMatchRow==='1')
  .every(link=>link.attrs.tabindex===undefined&&link.attrs['aria-hidden']===undefined)),
  'each leg preserves exactly one accessible keyboard anchor');
 // The current published lookup remains stored while UI hydration is busy;
 // no numeric link or hover/click affordance may be exposed.
 r.document.documentElement.dataset.fcStandingsLoading='true';
 r.events['fc:published-match-links-change']();
 assert.ok(cards.every(({card})=>card.querySelectorAll('.fc-bracket-match-link').length===0),
  'loading removes first/second legs and final native links');
 assert.ok(cards.every(({card})=>!card.classList.contains('is-match-link')),
  'loading removes bracket hover and full-card navigation');
 r.route.set({view:'fixtures',matchday:'playoffs'});
 assert.equal(r.fields.get('app-fixtures-list').children.flatMap(visit)
  .filter(n=>n.className==='app-fixture-score-link'||n.className==='app-fixture-native-link').length,0,
  'loading Fixtures does not expose published match links');
 assert.ok(r.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch)
  .every(n=>!n.className.includes('is-match-link')));
 r.document.documentElement.dataset.fcStandingsLoading='false';
 r.route.set({view:'postseason'});
 r.events['fc:published-match-links-change']();
 assert.deepEqual(cards.flatMap(({card})=>card.querySelectorAll('.fc-bracket-match-link')
  .filter(x=>x.dataset.fcMatchRow==='1').map(x=>x.href)),hrefs,
  'published knockout leg/final links reappear after hydration');
 r.route.set({view:'fixtures',matchday:'playoffs'});
 assert.ok(r.fields.get('app-fixtures-list').children.flatMap(visit)
  .some(n=>n.className==='app-fixture-score-link'),
  'Fixtures score links reappear after hydration');
 r.route.set({view:'postseason'});
 r.publishSource({...source,source:'dev'});
 assert.ok(cards.every(({card})=>card.querySelectorAll('.fc-bracket-match-link').length===0),
  'DEV source removes all published bracket links');
 assert.ok(cards.every(({card})=>!card.classList.contains('is-match-link')));
 const css=read('assets/app.css');
 assert.match(read('assets/competition-fixtures.js'),/attributeFilter:\['lang','data-fc-standings-loading'\]/);
 assert.match(css,/html\[data-fc-standings-loading="true"\] :is\(\.app-fixture-score-link,\.app-fixture-native-link,\.fc-bracket-match-link\)\{pointer-events:none\}/);
 assert.match(css,/\.fc-bracket-tie\{--fc-bracket-score-inset:18px;min-width:0;height:138px;/,
  'outer tie size remains fixed');
 assert.match(css,/\.fc-bracket-card\{--fc-bracket-score-width:26px;box-sizing:border-box;height:120px;/,
  'large cards retain their original 120px height');
 assert.match(css,/\.fc-bracket-score\{box-sizing:border-box;display:grid;place-items:center;inline-size:var\(--fc-bracket-score-width\);block-size:28px;border:1px solid/,
  'fixed result boxes exist before score hydration');
 assert.match(css,/\.fc-bracket-match-link\[data-fc-match-leg="1"\]\{inset-inline-end:calc\(var\(--fc-bracket-score-inset\) \+ var\(--fc-bracket-score-width\) \+ 3px\);width:var\(--fc-bracket-score-width\)\}/,
  'first-leg hit area aligns with the first score column');
 assert.match(css,/\.fc-bracket-card\[data-fc-match-legs="1"\] \.fc-bracket-match-link\[data-fc-match-leg="1"\]\{inset-inline-end:calc\(var\(--fc-bracket-score-inset\) - 1px\);width:var\(--fc-bracket-score-width\)\}/,
  'single-leg hit area aligns with the rightmost score column');
 assert.match(css,/\.fc-bracket-match-link\{position:absolute;z-index:2;display:block;block-size:28px;cursor:pointer;pointer-events:auto\}/,
  'real anchors own score-box hit areas, not Safari-fragile pseudo elements');
 assert.match(css,/\.fc-bracket-match-link\[data-fc-match-row="1"\]\{inset-block-start:calc\(25% - 14px\)\}/);
 assert.match(css,/\.fc-bracket-match-link\[data-fc-match-row="2"\]\{inset-block-start:calc\(75% - 14px\)\}/);
 assert.doesNotMatch(css,/\.fc-bracket-match-link::(?:before|after)/,
  'no pseudo-element-only click targets remain');
 assert.doesNotMatch(css,/\.fc-bracket-card\[data-fc-match-legs="1"\] \.fc-bracket-match-link\[data-fc-match-leg="1"\]\{inset-inline:0;width:auto\}/,
  'single-leg links cannot cover the whole card');
 assert.doesNotMatch(css,/\.fc-bracket-card\[data-fc-match-legs="1"\]\{cursor:pointer\}/,
  'single-leg cards are not whole-card click targets');
 assert.match(css,/\.fc-bracket-card\[data-fc-match-legs="1"\]:has\(\.fc-bracket-match-link\[data-fc-match-leg="1"\]:hover\) \.fc-bracket-row \.fc-bracket-score:nth-child\(2\)/,
  'single-leg hover highlights only the result boxes');
 assert.match(css,/\.fc-bracket-card\[data-fc-match-legs="2"\]:has\(\.fc-bracket-match-link\[data-fc-match-leg="1"\]:hover\) \.fc-bracket-row \.fc-bracket-score:nth-child\(2\)/,
  'first-leg hover highlights the first score column');
 assert.match(css,/\.fc-bracket-card\[data-fc-match-legs="2"\]:has\(\.fc-bracket-match-link\[data-fc-match-leg="2"\]:hover\) \.fc-bracket-row \.fc-bracket-score:nth-child\(3\)/,
  'return-leg hover highlights the second score column');
 assert.doesNotMatch(css,/\.fc-bracket-match-link\[data-fc-match-leg="[12]"\]\{[^}]*width:50%/,
  'half-card hit areas cannot open the wrong score');
 assert.doesNotMatch(css,/\.calendar-match-link/);
 const calendarCode=read('assets/authoritative-calendar.mjs');
 assert.doesNotMatch(calendarCode,/\/matches\/|calendar-match-link/);

});


test('#605 result links: Standings and Fixtures share one exact-world collection',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:15,seasonNumber:1,day:19,phase:'active'}};
 const committed=createPreviewStandings(division,30).fixtures.map((game,i)=>({
  matchId:String(i+1),sourceFixtureId:'season:1:IT-1:N'+String(game.round).padStart(2,'0')+
   ':IT-'+game.homeId+':IT-'+game.awayId,phaseId:'league',round:game.round,
  day:12+game.round,marker:'N'+String(game.round).padStart(2,'0'),
  homeClubId:'IT-'+game.homeId,awayClubId:'IT-'+game.awayId
 }));
 let requests=0;
 const r=setup(division,routeRegistry,{source,initialView:'standings',fetchImpl:async()=>{
  requests++;
  return {ok:true,status:200,json:async()=>({schemaVersion:1,providerId:'authoritative-world',
   status:'published',season:1,competitionId:'IT-1',
   provenance:{kind:'authoritative'},fixtures:committed})};
 }});
 await new Promise(resolve=>setImmediate(resolve));
 const first=committed[0],fixture={phaseId:'league',sourceFixtureId:first.sourceFixtureId,
  round:first.round,marker:first.marker,day:first.day};
 assert.equal(requests,1,'Standings requests the official match list once, not one request per form badge');
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(fixture,1),first.matchId);
 r.document.documentElement.dataset.fcStandingsLoading='true';
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(fixture,1),null,
  'Standings W/D/L cannot expose links while global hydration is in progress');
 r.document.documentElement.dataset.fcStandingsLoading='false';
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(fixture,1),first.matchId,
  'Standings restores the same authoritative link when ready');
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture({...fixture,marker:'N99'},1),null);
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture({...fixture,sourceFixtureId:'fabricated'},1),null);
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(fixture,2),null,'selected season is mandatory');
 assert.ok(r.emitted.includes('fc:published-match-links-change'),'the form presenter is notified');
 r.route.set({view:'fixtures'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests,1,'switching to Fixtures does not duplicate the published request');
 const visit=n=>[n,...n.children.flatMap(visit)];
 assert.equal(r.fields.get('app-fixtures-list').children.flatMap(visit)
  .filter(n=>n.className==='app-fixture-score-link').length,8);
 r.publishSource({...source,world:{...source.world,revision:16}});
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(fixture,1),null,
  'old-world identities are rejected synchronously on world revision changes');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests,2,'the new revision is fetched only once');
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(fixture,1),first.matchId);
 r.publishSource({...source,source:'dev'});
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(fixture,1),null,'DEV cannot reuse public match IDs');
});

test('#605 Safari BFCache Back: retired fetch cannot suppress restored match links',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:18,seasonNumber:1,day:19,phase:'active'}};
 const published=createPreviewStandings(division,30).fixtures.map((game,i)=>({
  matchId:String(i+1),sourceFixtureId:'season:1:IT-1:N'+String(game.round).padStart(2,'0')+
   ':IT-'+game.homeId+':IT-'+game.awayId,phaseId:'league',round:game.round,
  day:12+game.round,marker:'N'+String(game.round).padStart(2,'0'),
  homeClubId:'IT-'+game.homeId,awayClubId:'IT-'+game.awayId
 }));
 const payload={ok:true,status:200,json:async()=>({schemaVersion:1,providerId:'authoritative-world',
  status:'published',season:1,competitionId:'IT-1',
  provenance:{kind:'authoritative'},fixtures:published})};
 const requests=[];
 const r=setup(division,routeRegistry,{source,initialView:'fixtures',
  fetchImpl:(_url,{signal}={})=>new Promise(resolve=>requests.push({signal,resolve}))});
 assert.equal(requests.length,1,'initial published list is in flight');
 // Safari can freeze the page while the published-match request is unresolved.
 r.events.pagehide({persisted:true});
 assert.equal(requests[0].signal.aborted,true,'pagehide cancels the suspended request');
 r.events.pageshow({persisted:true});
 assert.equal(requests.length,2,'restore retries only the unfinished official lookup');
 requests[0].resolve(payload); // Simulate an old transport ignoring abort.
 await new Promise(resolve=>setImmediate(resolve));
 const fixture=published[0];
 const reference={phaseId:'league',sourceFixtureId:fixture.sourceFixtureId,
  round:fixture.round,day:fixture.day,marker:fixture.marker};
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(reference,1),null,
  'the obsolete response must not create a link while the restored read is pending');
 r.route.set({view:'standings'});
 assert.equal(requests.length,2,'old request completion cannot clear the new pending-key guard');
 requests[1].resolve(payload);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(reference,1),fixture.matchId,
  'restored Standings uses the newly verified match ID');
 r.route.set({view:'fixtures'});
 const visit=n=>[n,...n.children.flatMap(visit)];
 assert.equal(r.fields.get('app-fixtures-list').children.flatMap(visit)
  .filter(n=>n.className==='app-fixture-score-link').length,8,
  'Fixtures links become clickable again after Safari Back');
 r.events.pagehide({persisted:true});
 r.events.pageshow({persisted:true});
 assert.equal(requests.length,2,'a completed same-world lookup is reused on subsequent Back');
 assert.equal(r.window.fcCompetitionMatchLinks.forFixture(reference,1),fixture.matchId);
 const page=read('assets/competition-page.js');
 assert.match(page,/lifecycleEpoch\+\+;pendingLoads=0;loader\.cancel\(\)/,
  'restored documents must not inherit an abandoned API loading token');
 assert.match(page,/window\.fcStandingsLoading\?\.set\('api',false\)/,
  'pagehide releases the loading guard while the document is frozen');
});

test('PERF-API-657 published match links restore Season 1 after Season 2 without extra Match API reads',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const world={generation:'550e8400-e29b-41d4-a716-446655440000',
  revision:29,seasonNumber:2,day:15,phase:'active'};
 const source={source:'authoritative',sourceRevision:0,worldStatus:'ready',world};
 const scheduled=createPreviewStandings(division,30).fixtures;
 const collection=season=>scheduled.map((game,index)=>({
  matchId:String((season-1)*1000+index+1),
  sourceFixtureId:'season:'+season+':IT-1:N'+String(game.round).padStart(2,'0')+
   ':IT-'+game.homeId+':IT-'+game.awayId,
  phaseId:'league',round:game.round,marker:'N'+String(game.round).padStart(2,'0'),
  day:12+game.round,homeClubId:'IT-'+game.homeId,awayClubId:'IT-'+game.awayId
 }));
 const calls=[];
 const view=setup(division,routeRegistry,{source,fetchImpl:async path=>{
  calls.push(path);
  const season=Number(path.match(/\/seasons\/(\d+)\//)?.[1]);
  assert.ok([1,2].includes(season));
  return {ok:true,status:200,json:async()=>({
   schemaVersion:1,providerId:'authoritative-world',status:'published',
   season,competitionId:'IT-1',provenance:{kind:'authoritative'},
   fixtures:collection(season)
  })};
 }});
 const visit=n=>[n,...n.children.flatMap(visit)];
 const links=()=>view.fields.get('app-fixtures-list').children
  .flatMap(visit).filter(x=>x.className==='app-fixture-score-link').map(x=>x.href);
 const choose=async (season,seasonData=null)=>{
  view.window.fcCompetitionContext={
   ...view.window.fcCompetitionContext,selectedSeason:season,revision:season+1,seasonData
  };
  view.route.set({season:String(season)});
  view.events['fc:competition-context-change']();
  await new Promise(resolve=>setImmediate(resolve));
 };
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls.length,1,'first season requests its published collection');
 const originalLinks=links();
 assert.equal(originalLinks.length,8);
 await choose(2);
 assert.equal(calls.length,2,'first visit to Season 2 makes one Match API read');
 assert.notDeepEqual(links(),originalLinks,'links must be for Season 2, never stale Season 1 IDs');
 await choose(1,{season:1,entrantsOnly:true,participants:division.clubs,
  fixtures:null,postseason:[],currentMatchday:null,provenance:{kind:'authoritative'}});
 assert.equal(calls.length,2,'return to already-read Season 1 uses verified memory cache');
 assert.deepEqual(links(),originalLinks,'restored Season 1 links retain exactly their public match IDs');
 await choose(2);
 assert.equal(calls.length,2,'back-and-forth selection causes no further Match API reads');
 view.publishSource({...source,world:{...world,revision:30}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls.length,3,'world revision advance invalidates stored official match IDs');
 await choose(1);
 assert.equal(calls.length,4,'prior revision cache cannot be reused after world advance');
 view.publishSource({...source,world:{...world,revision:30},sourceRevision:1});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls.length,5,'source revision rotation invalidates public collections');
});
test('PERF-API-657 confirmed unpublished draw is memoized only inside the same verified world',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const world={generation:'550e8400-e29b-41d4-a716-446655440000',
  revision:31,seasonNumber:2,day:16,phase:'active'};
 const state={source:'authoritative',sourceRevision:0,worldStatus:'ready',world};
 let calls=0;
 const view=setup(division,routeRegistry,{source:state,fetchImpl:async()=>{
  calls++;return {ok:false,status:404};
 }});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);
 const choose=async season=>{
  view.window.fcCompetitionContext={...view.window.fcCompetitionContext,
   selectedSeason:season,revision:season+1,seasonData:null};
  view.route.set({season:String(season)});
  view.events['fc:competition-context-change']();
  await new Promise(resolve=>setImmediate(resolve));
 };
 await choose(2);assert.equal(calls,2);
 await choose(1);assert.equal(calls,2,
  'a confirmed 404 does not cause repeated reads before the world changes');
 view.publishSource({...state,world:{...world,revision:32}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls,3,'new world revision retries unpublished collection');
});


test('FIXTURES-05 current shortcut follows the round selection readiness gate',()=>{
 const r=setup(),button=r.fields.get('app-fixtures-current'),round=r.fields.get('app-fixtures-round');
 r.document.documentElement.dataset.fcStandingsLoading='true';
 r.view.prepare(schedule(divisions[0]),{currentMatchday:8})();
 assert.equal(button.hidden,false,'reserve shortcut geometry when schedule is already available');
 assert.equal(round.disabled,true);
 assert.equal(button.disabled,true,'no enabled-looking shortcut that cannot select');
 button.emit('click');assert.equal(r.route.get().matchday,1);
 r.document.documentElement.dataset.fcStandingsLoading='false';
 r.route.set({matchday:1});
 assert.equal(round.disabled,false);assert.equal(button.disabled,false);
 button.emit('click');assert.equal(r.route.get().matchday,8);assert.equal(button.hidden,true);
});

test('NAV-PERSIST-01 Fixtures disposal aborts pending official reads and fences old controllers',async()=>{
 const division=divisions.find(d=>d.id==='IT-1');
 const source={source:'authoritative',worldStatus:'ready',world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:7,seasonNumber:1,day:19,phase:'active'}};
 const requests=[];const s=setup(division,routeRegistry,{source,fetchImpl:(url,{signal})=>new Promise(resolve=>requests.push({url,signal,resolve}))});
 const dispose=s.window.fcMountCompetitionFixtures(s.document),oldApi=s.view,oldLinks=s.window.fcCompetitionMatchLinks;
 assert.equal(typeof dispose,'function');assert.equal(s.window.fcMountCompetitionFixtures(s.document),dispose);
 assert.equal(requests.length,1);assert.equal(s.listeners.length,1);assert.equal(s.sourceListeners.length,1);
 const staleRoute=s.listeners[0],staleWorld=s.sourceListeners[0],staleContext=s.events['fc:competition-context-change'];
 const staleCommit=oldApi.prepare(null),oldSnapshot=oldApi.snapshot();
 dispose();dispose();assert.equal(requests[0].signal.aborted,true);
 assert.equal(s.listeners.length,0);assert.equal(s.sourceListeners.length,0);assert.equal(s.window.fcFixtures,undefined);assert.equal(s.window.fcCompetitionMatchLinks,undefined);
 assert.equal(s.events['fc:competition-context-change'],undefined);assert.ok(s.observers.every(o=>o.disconnected));
 const fresh=s.window.fcMountCompetitionFixtures(s.document),freshApi=s.window.fcFixtures;assert.notEqual(fresh,dispose);assert.notEqual(freshApi,oldApi);assert.equal(requests.length,2);
 const before=s.emitted.length;staleRoute(s.route.get());staleWorld(source);staleContext();staleCommit();oldSnapshot();oldApi.prepare(null)();
 assert.equal(oldLinks.forFixture({},1),null);assert.equal(requests.length,2);assert.equal(s.emitted.length,before);
 requests[0].resolve({status:404,ok:false});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(s.window.fcFixtures,freshApi);assert.equal(s.emitted.length,before);assert.equal(requests[1].signal.aborted,false);
 fresh();assert.equal(requests[1].signal.aborted,true);assert.equal(s.sourceListeners.length,0);assert.equal(s.listeners.length,0);
});

for(const cupId of ['int-1','int-2'])test('Neutral '+cupId+' final shows a neutral venue, never a club stadium or home/away labels',async()=>{
 const cup=definitions.find(d=>d.id===cupId);
 const visit=n=>[n,...n.children.flatMap(visit)];
 const rows=r=>r.fields.get('app-fixtures-list').children.filter(n=>n.dataset.fixtureMatch);
 const assertNeutral=(row,label)=>{
  const nodes=visit(row),venue=nodes.filter(n=>String(n.className).split(' ').includes('app-fixture-stadium'));
  assert.equal(venue.length,1,label);
  assert.equal(venue[0].textContent,'Neutral venue',label);
  assert.equal(venue[0].dataset.appI18n,'postseasonNeutralVenue',label);
  assert.equal(nodes.some(n=>['fixturesHome','fixturesAway'].includes(n.dataset.appI18n)),false,label);
 };
 const manifest=JSON.parse(read('competitions/_shared/manifest.json')),draw=publishedCupDraw(manifest,cupId);
 // Unknown finalists: the published slot already has a neutral venue.
 const ties=cup.rules.phases.filter(p=>p.type==='knockout').flatMap(phase=>phase.ties.map(tie=>({phase,tie})));
 const final=ties.find(({tie})=>tie.homePolicy==='neutral');
 assert.ok(final,'the competition rules declare a neutral final');
 const source={source:'authoritative',worldStatus:'ready',
  world:{generation:'550e8400-e29b-41d4-a716-446655440000',revision:10,seasonNumber:1,day:3,phase:'active'}};
 const pending=setup(cup,routeRegistry,{source,fetchImpl:async()=>({ok:true,status:200,json:async()=>({
  schemaVersion:1,providerId:'authoritative-world',status:'published',season:1,competitionId:cupId,
  provenance:{kind:'authoritative'},fixtures:[...draw,...ties.flatMap(({phase,tie})=>Array.from({length:tie.legs},(_,i)=>i+1).map(leg=>({phase,tie,leg})))
   .map(({phase,tie,leg},i)=>({matchId:String(draw.length+i+1),sourceFixtureId:null,phaseId:phase.id,tieId:tie.id,leg,
    marker:'K',round:null,day:52,homeClubId:null,awayClubId:null}))]})})});
 pending.window.fcCompetitionManifestPromise=Promise.resolve(manifest);
 await new Promise(resolve=>setImmediate(resolve));
 pending.route.set({matchday:'final:1'});
 assert.equal(rows(pending).length,1);
 assertNeutral(rows(pending)[0],'pending final');
 pending.route.set({matchday:'semifinals:1'});
 assert.ok(rows(pending).length>1);
 assert.ok(rows(pending).every(row=>!contents(row).includes('Neutral venue')),'two-legged ties are not neutral');
 // Known finalists: the first listed club's stadium must not leak in.
 const participants=Array.from({length:24},(_,i)=>({countryId:['IT','ENG','ES'][Math.floor(i/8)],clubId:i%8+1,
  primaryName:'Club '+i,stadiumName:'Stadium '+i}));
 const id=i=>rules.clubKey(participants[i]);
 const known=setup(cup);
 // Resolve the whole bracket with the better-ranked club winning every earlier tie.
 const winners={},seed=ref=>ref.tieId?winners[ref.tieId]:ref.rank-1;
 for(const {tie} of ties)if(tie!==final.tie)winners[tie.id]=Math.min(...tie.participants.map(seed));
 const [home,away]=final.tie.participants.map(seed);
 known.window.fcCompetitionContext={definition:cup,selectedSeason:1,seasonData:{participants,
  fixtures:[{phaseId:final.phase.id,tieId:final.tie.id,leg:1,homeId:id(home),awayId:id(away),homeGoals:null,awayGoals:null,kickoff:null}],
  results:Object.entries(winners).map(([tieId,winner])=>({id:tieId,winnerId:id(winner)})),
  statistics:{standings:participants.map(club=>({club,played:6}))}}};
 known.events['fc:competition-context-change']();known.route.set({matchday:'final:1'});
 assert.equal(rows(known).length,1);
 assert.ok(contents(rows(known)[0]).includes('Club '+home));
 assertNeutral(rows(known)[0],'known final');
});
