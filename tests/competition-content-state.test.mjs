import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const module={exports:{}};
runInNewContext(read('assets/standings-loading.js'),{module});
const {confirmedEmpty}=module.exports;
const context={selectedSeason:2,revision:6};
const panel={dataset:{fcContentState:'empty',fcContentSeason:'2',fcContentRevision:'6'}};
test('skip skeleton only for known empty current season/revision',()=>{
 assert.equal(confirmedEmpty(panel,context,{season:'2'}),true);
 assert.equal(confirmedEmpty(panel,context,{season:'3'}),false);
 assert.equal(confirmedEmpty(panel,{...context,revision:7},{season:'2'}),false);
 assert.equal(confirmedEmpty(panel,{...context,selectedSeason:3},{season:'3'}),false);
 assert.equal(confirmedEmpty({...panel,dataset:{...panel.dataset,fcContentState:'unknown'}},context,{season:'2'}),false);
 assert.equal(confirmedEmpty(null,context,{season:'2'}),false);
});
test('Standings table has no hover animation or row hover highlight in either theme',()=>{
 const css=read('assets/app.css');
 assert.doesNotMatch(css,/\.app-world-standing-table tbody tr:hover/,
  'desktop Standings rows do not change background when the pointer passes over them');
 assert.match(css,/\.app-world-standing-table \.app-world-form-control\{transition:none\}/,
  'match-form controls inside Standings do not animate on hover');
 assert.match(css,/\.app-world-standing-table \.app-world-form-control:hover:not\(:focus-visible\)\{background:transparent\}/,
  'badge hover does not animate a colored background');
 assert.match(css,/\.app-world-form-control:focus-visible/,
  'keyboard focus remains visible');
 assert.match(css,/\.app-world-form-tooltip/,
  'match-result tooltip remains available');
});

test('authoritative Standings rebinds links when loading ends after published list',()=>{
 const page=read('assets/competition-page.js');
 const fixtures=read('assets/competition-fixtures.js');
 assert.match(page,/attributeFilter:\['data-fc-standings-loading'\]/,
  'Standings observes the exact global loading state');
 assert.match(page,/if\(typeof MutationObserver==='function'\)observe\(MutationObserver,/,
  'browser-only loading observer cannot block Node/fallback renderers');
 assert.match(page,/fcStandingsLoading!=='true'&&[\s\S]*?provenance\?\.kind==='authoritative'\)[\s\S]*?refresh\(\)/,
  'only settled authoritative standings can rebind native match anchors');
 assert.match(page,/on\(window,'fc:published-match-links-change',refresh\)/,
  'a settled published collection can also rebind result links');
 assert.match(fixtures,/if\(active\(\)&&seq===fetchSequence&&pendingKey===key\)\{[\s\S]*?pendingKey=null;[\s\S]*?render\(\);syncKnockoutLinks\(\);[\s\S]*?notifyPublishedMatchLinks\(\)/,
  'only the current published request clears the pending key and rebinds Standings links');
});

test('presenters require concrete absence instead of missing responses',()=>{
 assert.match(read('assets/competition-fixtures.js'),/data\.fixtures===null/);
 assert.match(read('assets/competition-fixtures.js'),/available&&\(\(international/);
 assert.match(read('assets/competition-stats.js'),/matchesPlayed===0/);
 assert.match(read('assets/competition-awards.js'),/confirmed&&recipients\.every/);
 assert.match(read('assets/app.css'),/data-fc-content-state="empty"/);
});


// PAGE-LOAD-03C2 — Award status may only follow a same-season, explicit
// snapshot. This pure extraction tests the same selector used by the real
// browser presenter, without a mock clock or fabricated winners.
function awardSelector(){
 const source=read('assets/competition-awards.js');
 const begin=source.indexOf('function selectAwardState(context,visible){');
 const end=source.indexOf('function render(context){',begin);
 assert.ok(begin>=0&&end>begin,'award snapshot selector is a dedicated function');
 assert.match(source,/const supplied=awardState\.recipients\[index\]/,
  'rendered award recipients must come from the selected-season snapshot only');
 assert.doesNotMatch(source,/const supplied=context\.seasonData\?\.awards/,
  'do not read old season recipients directly in card render');
 return runInNewContext(source.slice(begin,end)+';selectAwardState',{});
}
const awardState=awardSelector();
const categories=[{id:'champion'},{id:'player'}];
const a=(selectedSeason,season,awards,revision=1)=>({
 selectedSeason,revision,seasonData:season===null?null:{season,awards}
});
const get=(context)=>awardState(context,categories);

test('03C2 Awards: unknown source cannot masquerade as confirmed empty',()=>{
 assert.equal(get(a(1,null)).state,'unknown','bootstrap without source');
 assert.equal(get(a(1,1)).state,'unknown','same-season data without awards snapshot');
 assert.equal(get(a(1,1,{})).state,'unknown','missing awards entries are not empty arrays');
 assert.equal(get(a(1,1,{champion:{recipients:[]}})).state,'unknown',
  'partial awards snapshot is not full confirmation');
 assert.equal(get(a(1,1,{champion:{recipients:null},player:{recipients:[]}})).state,'unknown',
  'missing winner array is not a confirmed empty list');
 assert.equal(get(a(1,1,{champion:{recipients:[{name:''}]},player:{recipients:[]}})).state,'unknown',
  'invalid award recipient cannot certify content');
});
test('03C2 Awards: complete explicit pending and verified winners have distinct states',()=>{
 const pending=get(a(1,1,{champion:{recipients:[]},player:{recipients:[]}}));
 assert.equal(pending.state,'empty','two explicit empty arrays are confirmed pending');
 const winner=get(a(1,1,{champion:{recipients:[{name:'Verified player'}]},player:{recipients:[]}}));
 assert.equal(winner.state,'available','same-season valid winner is available');
 assert.equal(winner.recipients[0][0].name,'Verified player');
 const emptyPanel={dataset:{fcContentState:pending.state,fcContentSeason:'1',fcContentRevision:'7'}};
 assert.equal(confirmedEmpty(emptyPanel,{selectedSeason:1,revision:7},{season:'1'}),true);
 assert.equal(confirmedEmpty(emptyPanel,{selectedSeason:1,revision:8},{season:'1'}),false,
  'a later source revision must return to the pending shell');
});
test('03C2 Awards: stale season cannot leak a prior winner or confirm emptiness',()=>{
 const awards={champion:{recipients:[{name:'OLD SEASON WINNER'}]},player:{recipients:[]}};
 const old=get(a(1,1,awards,3));
 assert.equal(old.state,'available');
 const moved=get(a(2,1,awards,4));
 assert.equal(moved.state,'unknown','selected Season 2 rejects Season 1 source');
 assert.ok(moved.recipients.every(x=>x===undefined),'no stale winners in rendered cards');
 const arrived=get(a(2,2,{champion:{recipients:[]},player:{recipients:[]}},5));
 assert.equal(arrived.state,'empty');
 const oldAgain=get(a(1,2,awards,6));
 assert.equal(oldAgain.state,'unknown','back-navigation also rejects newer season data');
});
test('03C2 Stats and History continue to reject mismatched selected seasons',()=>{
 assert.match(read('assets/competition-stats.js'),/data\.season!==context\.selectedSeason/);
 assert.match(read('assets/competition-stats.js'),/next\.revision<revision/);
 assert.match(read('assets/authoritative-history.mjs'),/data\.season!==context\.selectedSeason/);
 assert.match(read('assets/authoritative-history.mjs'),/history\?\.season!==context\.selectedSeason/);
});


test('03C2 real Awards presenter removes stale winners on season and source refresh',()=>{
 const node=(tag)=>({
  tagName:tag,children:[],dataset:{},className:'',textContent:'',
  classList:{add(){}},
  setAttribute(){},
  append(...children){this.children.push(...children)},
  insertBefore(item,before){const index=this.children.indexOf(before);this.children.splice(index<0?this.children.length:index,0,item)},
  replaceChildren(...children){this.children=children},
  querySelector(selector){
   if(selector===':scope > .fc-awards')return this.children.find(x=>x.className==='fc-awards')??null;
   if(selector==='[data-competition-skeleton-root]')return this.children.find(x=>x.dataset?.competitionSkeletonRoot)??null;
   return null;
  }
 });
 const panel=node('section');
 const document={
  getElementById:id=>id==='competition-panel-awards'?panel:null,
  createElement:node,createElementNS:(_namespace,tag)=>node(tag)
 };
 const listeners={};
 const winnerData={season:1,awards:{champion:{recipients:[{name:'Season 1 champion'}]},player:{recipients:[]}}};
 const definition={id:'IT-1'};
 const initial={definition,selectedSeason:1,revision:1,seasonData:winnerData};
 const window={
  fcCompetitionContext:initial,fcAppRenderLanguage(){},
  fcCompetitionRulesView:{awardIds:()=>['champion','player']},
  fcCompetitionRenderDOM:{sync(current,next){current.replaceChildren(...next.children)}},
  addEventListener:(type,handler)=>{listeners[type]=handler},removeEventListener(type,handler){if(listeners[type]===handler)delete listeners[type]}
 };
 runInNewContext(read('assets/competition-awards.js'),{window,document});
 const chips=()=>{
  const result=[];
  const walk=entry=>{if(entry.className==='fc-awards-chip')result.push(entry.textContent);for(const item of entry.children)walk(item)};
  for(const entry of panel.children)walk(entry);
  return result;
 };
 assert.equal(panel.dataset.fcContentState,'available');
 assert.equal(chips()[0],'Season 1 champion');
 const changed=next=>listeners['fc:competition-context-change']({detail:next});
 const staleShell=()=>({dataset:{competitionSkeletonRoot:'awards'},className:'app-competition-view-skeleton',
  children:[],remove(){panel.children.splice(panel.children.indexOf(this),1)}});
 const first=staleShell();panel.children.push(first);
 changed({...initial,revision:2});
 assert.ok(!panel.children.includes(first),'refresh with unchanged card presentation must remove stale Awards skeleton');
 assert.equal(panel.children.length,1,'exactly one live Awards wrapper remains after initial hydration');
 const second=staleShell();panel.children.push(second);
 changed({...initial,selectedSeason:2,revision:2});
 assert.ok(!panel.children.includes(second),'DOM-sync content updates must also remove the stale skeleton');
 assert.equal(panel.children.length,1,'the mounted Awards panel cannot retain duplicate first-paint cards');
 assert.equal(panel.dataset.fcContentState,'unknown');
 assert.equal(panel.dataset.fcContentSeason,'2');
 assert.equal(panel.dataset.fcContentRevision,'2');
 assert.deepEqual(chips(),['PENDING','PENDING'],'old winner removed, reserved award cards remain');
 changed({...initial,selectedSeason:2,revision:3,seasonData:{season:2,awards:{champion:{recipients:[]},player:{recipients:[]}}}});
 assert.equal(panel.dataset.fcContentState,'empty','only explicit same-season empty lists confirm pending');
 assert.deepEqual(chips(),['PENDING','PENDING']);
 changed({...initial,selectedSeason:2,revision:4,seasonData:null});
 assert.equal(panel.dataset.fcContentState,'unknown','refresh without a source resets certainty');
 assert.deepEqual(chips(),['PENDING','PENDING']);
 // S0-12: the preseason gate must not hide a genuine supplied recipient.
 let world={seasonNumber:0,day:0,phase:'unstarted'};
 window.fcWorldState={get:()=>({source:'authoritative',worldStatus:'ready',world})};
 window.fcWorldClockAdapter={sameWorld:(a,b)=>a===b};
 window.fcCompetitionSeasonReadState={id:'IT-1',season:1,state:'partial'};
 const preseason={...initial,revision:5,seasonData:{...winnerData,provenance:{kind:'authoritative'},world}};
 const placeholders=()=>{
  const result=[];
  const walk=entry=>{if(entry.dataset.awardPreseasonPlaceholder==='true')result.push(entry.textContent);for(const child of entry.children)walk(child)};
  walk(panel);return result;
 };
 window.fcCompetitionContext=preseason;changed(preseason);
 assert.deepEqual(placeholders(),['PENDING'],'a supplied winner is still visible');
 world={seasonNumber:1,day:0,phase:'preparing'};
 const empty={...initial,revision:6,seasonData:null};
 window.fcCompetitionContext=empty;window.fcCompetitionSeasonReadState.state='empty';changed(empty);
 assert.deepEqual(placeholders(),['PENDING','PENDING']);
 window.fcCompetitionSeasonReadState.state='unavailable';listeners['fc:competition-season-read-state']();
 assert.deepEqual(placeholders(),[],'error is not a confirmed preseason');
 window.fcCompetitionSeasonReadState.state='empty';listeners['fc:competition-season-read-state']();
 assert.equal(placeholders().length,2);
 window.fcDebugEnabled=true;listeners['fc:source-change']();assert.equal(placeholders().length,0);
 window.fcDebugEnabled=false;world={seasonNumber:1,day:1,phase:'active'};
 listeners['fc:source-change']();assert.equal(placeholders().length,0);
 // S0-13: the configured XI award stays present while its empty field is omitted.
 window.fcCompetitionRulesView.awardIds=()=>['xi'];
 const descendants=entry=>[entry,...entry.children.flatMap(descendants)];
 const pitches=()=>descendants(panel).filter(entry=>entry.className==='fc-awards-pitch');
 const xiCards=()=>descendants(panel).filter(entry=>entry.dataset.awardId==='xi');
 listeners['fc:source-change']();assert.equal(pitches().length,1);
 world={seasonNumber:0,day:0,phase:'unstarted'};
 listeners['fc:source-change']();
 assert.equal(xiCards().length,1);assert.equal(pitches().length,0);
 const xiRecipient={...preseason,seasonData:{...preseason.seasonData,world,awards:{xi:{recipients:[{name:'Verified recipient'}]}}}};
 window.fcCompetitionSeasonReadState.state='partial';window.fcCompetitionContext=xiRecipient;changed(xiRecipient);
 assert.equal(pitches().length,1);assert.deepEqual(chips(),['Verified recipient']);
 window.fcCompetitionSeasonReadState.state='empty';window.fcCompetitionContext=empty;changed(empty);
 assert.equal(pitches().length,0);
 window.fcCompetitionSeasonReadState.state='unavailable';listeners['fc:competition-season-read-state']();assert.equal(pitches().length,1);
 window.fcCompetitionSeasonReadState.state='empty';world={seasonNumber:1,day:0,phase:'preparing'};listeners['fc:source-change']();assert.equal(pitches().length,0);
 world={seasonNumber:1,day:1,phase:'active'};listeners['fc:source-change']();assert.equal(pitches().length,1);
 window.fcCompetitionRulesView.awardIds=()=>['champion','player'];
 window.fcCompetitionContext=initial;
 const dispose=window.fcMountCompetitionAwards(panel),stale= listeners['fc:competition-context-change'];
 dispose();dispose();assert.equal(listeners['fc:competition-context-change'],undefined);
 const next=window.fcMountCompetitionAwards(panel);assert.notEqual(next,dispose);
 stale({detail:{...initial,revision:99}});assert.equal(panel.dataset.fcContentRevision,'1');
 next();
});


test('QA-05 History shell stays painted when global bootstrap drops before its own content is ready',()=>{
 const skeleton={dataset:{competitionSkeletonRoot:'history-preview',skeletonLastLeagueDay:'50',skeletonLeagueRounds:'30'},
  querySelectorAll:()=>[],querySelector:()=>null,remove(){this.removed=true}};
 const panel={dataset:{},current:skeleton,attributes:{},
  querySelector(selector){return selector==='[data-competition-skeleton-root]'?this.current:null},
  getAttribute(key){return this.attributes[key]??null},setAttribute(key,value){this.attributes[key]=value}};
 const dataset={fcStandingsLoading:'true',fcHistoryLoading:'true'};
 const document={documentElement:{dataset},getElementById:id=>id==='competition-panel-history'?panel:null,querySelector:()=>null};
 const window={document,fcDebugEnabled:false,MutationObserver:class {observe(){}}};
 runInNewContext(read('assets/standings-loading.js'),{window});
 assert.equal(typeof window.fcHistorySetReady,'function');
 window.fcStandingsLoading.set('bootstrap',false);
 assert.equal(dataset.fcStandingsLoading,'false','global bootstrap has ended');
 assert.equal(dataset.fcHistoryLoading,'true','History remains visibly pending');
 assert.equal(skeleton.removed,undefined,'History must not vanish between loading phases');
 const finish=window.fcStandingsLoading.beginView('history');
 assert.equal(dataset.fcHistoryLoading,'true');
 assert.equal(Object.hasOwn(dataset,'faHistoryLoading'),false,'view token must not write retired dataset');
 finish();
 assert.equal(Object.hasOwn(dataset,'faHistoryLoading'),false);
 assert.equal(dataset.fcHistoryLoading,'true','an unrelated view token must not release an unready skeleton');
 assert.equal(skeleton.removed,undefined);
 window.fcHistorySetReady(true);
 assert.equal(dataset.fcHistoryLoading,'false','only committed History releases the pending presentation');
 assert.equal(panel.dataset.fcHistoryContentReady,'true');
 assert.equal(Object.hasOwn(panel.dataset,'faHistoryContentReady'),false);
 assert.equal(skeleton.removed,true,'the skeleton is removed after ready content');
});
test('QA-05 History providers publish completion only after content and DEV cleanup preserves the nested skeleton',()=>{
 const publicSource=read('assets/competition-page.js');
 const dev=read('tools/dev-standings-preview-client.mjs');
 assert.match(publicSource,/const applySeasonReadState=state=>\{if\(!pageActive\(\)\)return;publishSeasonReadState\(state\);if\(state==='unavailable'&&![^;]*\)history\?\.settleUnavailable\(\);else history\?\.render\(\);window\.fcStandingsLoading\?\.set\('api'/);
 assert.doesNotMatch(publicSource,/const applySeasonReadState=state=>\{[^}]*fcHistorySetReady/,'public season loader cannot release or reset History independent loading');
 assert.doesNotMatch(publicSource,/fcHistorySetReady\?\.\(state!=='loading'\)/,'History readiness belongs to its own historical data request');
 assert.match(dev,/panel\.append\(root\);applyPreviewHistoryPlayers\(playerSeasons\);window\.fcSyncHistoryRecords\?\.\(\);window\.fcAppRenderLanguage\?\.\(\);\s*window\.fcHistorySetReady\?\.\(true\)/);
 assert.match(dev,/window\.fcHistorySetReady\?\.\(false\);\s*const finishHistory/);
 assert.doesNotMatch(dev,/panel\.querySelector\(["']\.app-history-dev["']\)\?\.remove\(\)/,
  'DEV preview must not remove the first-paint shell nested inside the skeleton');
 assert.equal((dev.match(/panel\.querySelector\(':scope > \.app-history-dev'\)\?\.remove\(\)/g)||[]).length,2);
 assert.match(dev,/function clearPreviewHistoryRoot\(panel\)\{\s*const preview=panel\.querySelector\(':scope > \.app-history-dev'\);\s*if\(preview\)\{preview\.remove\(\);window\.fcHistoryPlayerRecords\?\.clear\(\);\}/);
});

test('QA-12: History waits for the current-season API after archives are ready',()=>{
 const skeleton={dataset:{competitionSkeletonRoot:'history-preview',skeletonLastLeagueDay:'50',skeletonLeagueRounds:'30'},
  querySelectorAll:()=>[],querySelector:()=>null,remove(){this.removed=true}};
 const panel={dataset:{},querySelector(selector){return selector==='[data-competition-skeleton-root]'?skeleton:null},attributes:{},getAttribute(key){return this.attributes[key]??null},setAttribute(key,value){this.attributes[key]=value}};
 const dataset={fcHistoryLoading:'true'};
 const document={documentElement:{dataset},getElementById:id=>id==='competition-panel-history'?panel:null,querySelector:()=>null};
 const window={document,fcDebugEnabled:false,MutationObserver:class {observe(){}}};
 runInNewContext(read('assets/standings-loading.js'),{window});
 window.fcStandingsLoading.set('api',true);
 assert.equal(dataset.fcStandingsLoading,'true');
 window.fcHistorySetReady(true);
 assert.equal(dataset.fcHistoryLoading,'true');
 assert.notEqual(skeleton.removed,true);
 window.fcStandingsLoading.set('bootstrap',false);
 assert.equal(dataset.fcHistoryLoading,'true');
 window.fcStandingsLoading.set('api',false);
 assert.equal(dataset.fcHistoryLoading,'false');
 assert.equal(skeleton.removed,true);
});


test('STANDINGS-FORM-TOOLTIP: published hover exit animates, re-hover cancels, motion preference and BFCache clear',()=>{
 const page=read('assets/competition-page.js');
 const start=page.indexOf('  function bindPublishedFormTooltips()');
 const end=page.indexOf('  function bindSuppliedPanels(',start);
 assert.ok(start>=0&&end>start,'published Form tooltip runtime exists');
 const bindSource=page.slice(start,end)+';bindPublishedFormTooltips';
 const css=read('assets/app.css');
 assert.match(css,/\.app-world-form-tooltip\.is-closing\{animation:app-world-tooltip-out 130ms ease-in both\}/);
 function mount(reducedMotion=false){
  function node(tag='div'){
   const events={};
   return {
    tagName:tag.toUpperCase(),children:[],dataset:{},style:{},attrs:{},
    className:'',textContent:'',hidden:false,offsetWidth:300,offsetHeight:114,
    append(...items){this.children.push(...items);},
    setAttribute(k,v){this.attrs[k]=String(v);},
    removeAttribute(k){delete this.attrs[k];},
    addEventListener(k,fn){(events[k]??=[]).push(fn);},
    emit(k,event){for(const fn of events[k]??[])fn(event);},
    contains(other){return other===this;},
    getBoundingClientRect(){return {left:200,right:220,top:300,bottom:316,width:20,height:16};}
   };
  }
  const host=node('div'),mark=node('button'),list=node('ul'),body=node('body');
  mark.dataset.publishedForm='verified';
  mark.closest=selector=>selector==='[data-published-form]'?mark:null;
  host.contains=other=>other===mark;
  const winEvents={};
  const window={
   innerWidth:800,innerHeight:700,matchMedia:()=>({matches:reducedMotion}),
   fcAppRenderLanguage(){},
   addEventListener(k,fn){(winEvents[k]??=[]).push(fn);},
   emit(k,event){for(const fn of winEvents[k]??[])fn(event);}
  };
  const document={
   body,documentElement:{lang:'en'},createElement:node,
   querySelector:()=>null,addEventListener(){},
   getElementById:id=>id==='competition-panel-standings'?host:
    id==='app-standings-compact-list'?list:null
  };
  const bind=runInNewContext(bindSource,{document,window,on:(target,type,fn,options)=>target?.addEventListener(type,fn,options),cleanup:()=>{}});
  const tips=bind();
  tips.sync(new Map([['verified',{
   fixture:{homeGoals:2,awayGoals:1,round:4,kickoff:null},
   home:{primaryName:'Home'},away:{primaryName:'Away'},homePerspective:true
  }]]),[],{category:'domestic'},null);
  return {host,mark,tooltip:body.children[0],tips,window};
 }
 const r=mount();
 r.host.emit('pointerover',{target:r.mark,pointerType:'mouse'});
 assert.equal(r.tooltip.hidden,false);
 assert.equal(r.mark.attrs['aria-describedby'],'app-published-form-tooltip');
 r.host.emit('pointerout',{target:r.mark,relatedTarget:r.host,pointerType:'mouse'});
 assert.equal(r.tooltip.hidden,false,'hover exit retains visual until CSS animation ends');
 assert.equal(r.tooltip.className,'app-world-form-tooltip is-closing');
 assert.equal(r.tooltip.attrs['aria-hidden'],'true');
 assert.equal(r.mark.attrs['aria-describedby'],undefined);
 r.host.emit('pointerover',{target:r.mark,pointerType:'mouse'});
 assert.equal(r.tooltip.hidden,false,'re-hover must reopen an exiting tooltip');
 assert.equal(r.tooltip.className,'app-world-form-tooltip');
 r.tooltip.emit('animationend',{target:r.tooltip,animationName:'app-world-tooltip-out'});
 assert.equal(r.tooltip.hidden,false,'stale exit event cannot hide a reopened tooltip');
 r.host.emit('pointerleave',{target:r.mark,pointerType:'mouse'});
 assert.equal(r.tooltip.className,'app-world-form-tooltip is-closing');
 r.tooltip.emit('animationend',{target:r.tooltip,animationName:'app-world-tooltip-out'});
 assert.equal(r.tooltip.hidden,true,'hide only after the exit animation');
 r.host.emit('pointerover',{target:r.mark,pointerType:'mouse'});
 r.tips.clear();
 assert.equal(r.tooltip.hidden,true,'data invalidation must hide obsolete match metadata immediately');
 const cached=mount();
 cached.host.emit('pointerover',{target:cached.mark,pointerType:'mouse'});
 cached.window.emit('pagehide',{persisted:true});
 assert.equal(cached.tooltip.hidden,true,'BFCache must not retain the tooltip');
 const reduced=mount(true);
 reduced.host.emit('pointerover',{target:reduced.mark,pointerType:'mouse'});
 reduced.host.emit('pointerout',{target:reduced.mark,relatedTarget:reduced.host,pointerType:'mouse'});
 assert.equal(reduced.tooltip.hidden,true,'reduced motion hides immediately');
});

test('MATCH-LINKS #605: standings form links use official source identities on both layouts',()=>{
 const page=read('assets/competition-page.js'),start=page.indexOf('  function linkedFormMatchId(');
 const end=page.indexOf('  function bindPublishedFormTooltips()',start);
 assert.ok(start>=0&&end>start,'shared form reference lookup is mounted before tooltip events');
 const invoked=[];
 const resolver=runInNewContext(page.slice(start,end)+';linkedFormMatchId',{
  window:{fcCompetitionMatchLinks:{forFixture(fixture,season){
   invoked.push([fixture,season]);
   return season===1&&fixture.sourceFixtureId==='official-source'?'59':null;
  }}}
 });
 const verified=new Map([['IT-3|7|3|4',{fixture:{sourceFixtureId:'official-source'}}]]);
 assert.equal(resolver(verified,'IT-3|7|3|4',1),'59','official ID is used without constructing a URL from scores');
 assert.equal(resolver(verified,'IT-3|7|3|4',2),null,'other seasons fail closed');
 assert.equal(resolver(verified,'unverified',1),null,'unverified result cannot navigate');
 assert.equal(invoked.length,2,'no lookup for an unverified form');
 assert.match(page,/document\.createElement\(matchId\?'a':isVerified\?'button':'span'\)/,
  'desktop W/D/L uses a native anchor only when published');
 assert.match(page,/document\.createElement\(matchId\?"a":"span"\)/,
  'compact W/D/L upgrades to a native anchor after publication');
 assert.match(page,/if\(node\.tagName==="A"\)\{event\.stopPropagation\(\);touchWasOpen=false;return\}/,
  'native link clicks are not swallowed by tooltip or compact details');
 assert.match(page,/\["BUTTON","A"\]\.includes\(node\.tagName\)/,
  'keyboard Enter on anchors is not intercepted');
 assert.match(page,/fc:published-match-links-change',refresh/,'late publication updates standings');
 const css=read('assets/app.css');
 assert.match(css,/\.app-world-mobile-form a\[data-published-match\]\{cursor:pointer\}/);
});

test('Season 0 and unconfirmed public seasons suppress provisional entrants until Admin approval',()=>{
 const source=read('assets/competition-page.js');
 const start=source.indexOf('  function standingsAbsentMode(');
 const end=source.indexOf('  const STANDINGS_SUBVIEWS=',start);
 assert.ok(start>=0&&end>start,'standings authority gate is available');
 const mode=runInNewContext(source.slice(start,end)+';standingsAbsentMode');
 assert.equal(mode(null,'pending'),'pending','unknown public authority keeps first-paint skeleton');
 assert.equal(mode(null,'empty'),'empty','verified Season 0 absence renders the empty message');
 assert.equal(mode(0,'pending'),'empty','DEV Season 0 cannot show unapproved entrants');
 assert.equal(mode(1,'pending'),'debug-preview','enabled fictional seasons stay available');
 assert.match(source,/if\(standingsAbsentMode\(activeDebugSeason,publicStandingsState\)==='debug-preview'\)/,
   'boot cannot prefill real Season 0 from the static manifest');
 assert.match(source,/publicStandingsState=state==='empty'\?'empty'/,
   'empty public Standings derives from a verified source outcome');
 assert.match(source,/if\(suppliedOwned\|\|wrongShell\|\|wrongMessage\)empty\(true\)/,
   'source reset and confirmed-empty remove stale club identities and reconcile stale copy');
});

test('confirmed pre-kickoff entrants show dash placeholders without real rank, points, highlights or legend',()=>{
 const page=read('assets/competition-page.js');
 const begin=page.indexOf('  function hasPlayedLeagueMatches(');
 const end=page.indexOf('  function readStandingsSubview(',begin);
 assert.ok(begin>=0&&end>begin,'the kickoff gate belongs to the competition presenter');
 const started=runInNewContext(page.slice(begin,end)+';hasPlayedLeagueMatches');
 assert.equal(started(null),false);
 assert.equal(started({statistics:{standings:Array.from({length:16},()=>({played:0}))}}),false);
 assert.equal(started({entrantsOnly:true,statistics:{standings:[{played:0}]}}),false);
 assert.equal(started({statistics:{standings:[{played:0},{played:1}]}}),true,
  'the first played league game activates the sport table for that competition');
 assert.match(page,/const preKickoff=Boolean\(supplied&&!hasPlayedLeagueMatches\(data\)\)/);
 assert.match(page,/const displayReady=Boolean\(supplied&&projected&&!preKickoff&&projected\.some\(row=>row\.played>0\)\)/,
  'unplayed participants cannot receive arbitrary displayed ranks');
 assert.match(page,/displayRows=preKickoff\?\[\.\.\.rows\]\.sort/,
  'pre-kickoff entrants are alphabetic and unranked');
 assert.match(page,/const tr=createStandingsRow\(row\.club\);decorateStanding\(tr,displayReady\?index\+1:null\)/,
  'pre-kickoff desktop displays the canonical unknown-cell dash placeholders');
 assert.doesNotMatch(page,/tr\.dataset\.standingsPrekickoff|cell\.textContent=''/,
  'do not erase the dash values from the desktop standings');
 assert.match(page,/const commitMobile=mobile\.prepare\(displayRows\)/,
  'compact mobile uses the same dash-backed unknown values as the desktop table');
 assert.match(page,/row\.played == null \? "—" : String\(index \+ 1\)/,
  'pre-kickoff mobile rank is the unknown marker');
 assert.match(page,/row\.pts == null \? "—" : String\(row\.pts\)/,
  'pre-kickoff mobile points are shown as unknown, not hidden or zero');
 assert.match(page,/!hasPlayedLeagueMatches\(window\.fcCompetitionContext\?\.seasonData\)/,
  'position outcome legend is withheld until a real game');
 assert.doesNotMatch(read('assets/app.css'),/data-standings-prekickoff/,
  'compact view preserves its original full layout with unknown values');
});

test('confirmed-empty standings centers the translated message vertically in a full-height desktop/mobile empty region',()=>{
 const page=read('assets/competition-page.js'),css=read('assets/app.css');
 assert.match(page,/row\.className='app-standings-empty-row'/,
  'the empty desktop row is distinct from unranked club identities');
 assert.match(css,/#competition-panel-standings #app-standings-body tr\.app-standings-empty-row\{\s*height:clamp\(240px,40vh,360px\)/,
  'a confirmed-empty desktop table reserves vertical room for the message');
 assert.match(css,/#competition-panel-standings #app-standings-body td\.app-competition-empty-row\{[\s\S]*?display:table-cell!important;[\s\S]*?vertical-align:middle;/,
  'the table cell uses native vertical middle alignment instead of display:block');
 assert.match(css,/#competition-panel-standings #app-standings-compact-list \.app-world-mobile-empty\{[\s\S]*?display:flex;[\s\S]*?align-items:center;[\s\S]*?justify-content:center;/,
  'the mobile compact message is vertically centered within the same empty region');
});

test('Season 1 -> 0 DEV source change reconciles live standings even without a new data revision',()=>{
 const page=read('assets/competition-page.js');
 assert.match(page,/if\(season===0\)\{\s*selectSeason\(1\);[\s\S]*?standingsRefresh\?\.\(\);/,
  'DEV Season 0 source transition always flushes stale roster nodes');
 assert.match(page,/const expectedRows=mode==='debug-preview'\?division\.clubs\.length:1;/,
  'only a real DEV season with explicit preview may keep the 16-club provisional list');
});

test('NAV-PERSIST-01 loading scope retires tokens, readiness and observers before remount',()=>{
 let activePanel={dataset:{},attributes:{},getAttribute(key){return this.attributes[key]??null},setAttribute(key,value){this.attributes[key]=value}};const observers=[];
 const dataset={};const document={documentElement:{dataset},getElementById:id=>id==='competition-panel-history'?activePanel:null,querySelector:()=>null};
 const window={document,MutationObserver:class{constructor(fn){this.fn=fn;observers.push(this)}observe(){}disconnect(){this.disconnected=true}}};
 runInNewContext(read('assets/standings-loading.js'),{window});
 const dispose=window.fcMountStandingsLoading(),old=window.fcStandingsLoading,oldReady=window.fcHistorySetReady,finish=old.beginView('history');
 old.set('api',true);dispose();dispose();assert.equal(window.fcStandingsLoading,undefined);assert.equal(window.fcHistorySetReady,undefined);
 assert.ok(observers.every(o=>o.disconnected));assert.equal(dataset.fcStandingsLoading,undefined);
 activePanel={dataset:{},attributes:{},getAttribute(key){return this.attributes[key]??null},setAttribute(key,value){this.attributes[key]=value}};const next=window.fcMountStandingsLoading(),current=window.fcStandingsLoading;
 current.set('bootstrap',false);current.set('api',true);const before=JSON.stringify(dataset);
 finish();old.set('api',false);oldReady(true);observers[0].fn();
 assert.equal(JSON.stringify(dataset),before);assert.equal(activePanel.dataset.fcHistoryContentReady,undefined);assert.equal(dataset.fcStandingsLoading,'true');
 next();assert.equal(dataset.fcStandingsLoading,undefined);
});


test('BRAND-CLEANUP-01 competition content state uses the canonical dataset contract',()=>{
 const oldKey=new RegExp('\\b'+'fa'+'Content(?:State|Season|Revision)\\b');
 for(const source of ['assets/competition-awards.js','assets/competition-fixtures.js','assets/competition-stats.js','assets/standings-loading.js']){
  const body=read(source);
  assert.doesNotMatch(body,oldKey,source+' must not depend on the retired dataset');
  assert.ok(body.includes('.dataset.fcContentState'),source+' must publish/read canonical content state');
 }
 const css=read('assets/app.css');
 assert.ok(!css.includes('data-'+'fa'+'-content-state'));
 assert.match(css,/data-fc-content-state="empty"/);
});


test('B03a mounted Stats and Awards tokens publish only canonical loading markers',()=>{
 const panels=new Map(['standings','stats','history','awards'].map(view=>[view,{dataset:{},attributes:{},getAttribute(key){return this.attributes[key]??null},setAttribute(key,value){this.attributes[key]=value}}]));
 const dataset={},document={documentElement:{dataset},getElementById:id=>panels.get(id.replace('competition-panel-','')),querySelector:()=>null};
 const window={document,MutationObserver:class{observe(){}disconnect(){}}};
 runInNewContext(read('assets/standings-loading.js'),{window});
 const dispose=window.fcMountStandingsLoading(),api=window.fcStandingsLoading;
 api.set('bootstrap',false);
 const stats1=api.beginView('stats'),stats2=api.beginView('stats'),awards=api.beginView('awards');
 const check=(view,busy)=>{
  const suffix=view[0].toUpperCase()+view.slice(1)+'Loading';
  assert.equal(dataset['fc'+suffix],String(busy));
  assert.equal(Object.hasOwn(dataset,'fa'+suffix),false);
  assert.equal(panels.get(view).attributes['aria-busy'],String(busy));
 };
 check('stats',true);check('awards',true);stats1();stats1();check('stats',true);
 stats2();check('stats',false);check('awards',true);awards();check('awards',false);
 const stale=api.beginView('stats');dispose();
 assert.equal(dataset.fcStatsLoading,undefined);assert.equal(dataset.fcAwardsLoading,undefined);
 const nextDispose=window.fcMountStandingsLoading(),next=window.fcStandingsLoading;
 next.set('bootstrap',false);const finish=next.beginView('stats');stale();check('stats',true);finish();check('stats',false);nextDispose();
 assert.equal(dataset.fcStatsLoading,undefined);assert.equal(dataset.fcAwardsLoading,undefined);
});
