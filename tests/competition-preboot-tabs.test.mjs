import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {bootstrapCompetitionTabs} from '../tools/competition-tab-preboot.mjs';

const views = ['standings', 'postseason', 'fixtures', 'stats', 'history', 'rules', 'awards', 'rewards'];
function simulate(start = '/competitions/it-1/fixtures?season=2&matchday=12') {
  const handlers = {document: {}, window: {}};
  const historyStack = [new URL(start, 'https://fa.test')];
  let position = 0;
  const location = {};
  function sync() {
    for (const key of ['href', 'pathname', 'search', 'hash']) location[key] = historyStack[position][key];
  }
  sync();
  const tabs = views.map((view, index) => ({
    id: 'competition-tab-' + view, attrs: {}, tabIndex: -1,
    classList: {toggle(name, enabled) {this[name] = enabled}},
    setAttribute(k, v) {this.attrs[k] = v},
    focus() {this.focused = true},
    closest() {return this},
    getBoundingClientRect() {return {left: index * 104 - bar.scrollLeft, right: index * 104 + 100 - bar.scrollLeft}}
  }));
  const panels = views.map(view => ({id: 'competition-panel-' + view, hidden: view !== 'standings'}));
  const bar = {
    dataset: {}, scrollLeft: 0, clientWidth: 240, scrollWidth: 730,
    contains(tab) {return tabs.includes(tab)},
    querySelectorAll() {return tabs},
    getBoundingClientRect() {return {left: 0, right: 240}}
  };
  const document = {
    documentElement: {dataset: {competitionView: 'fixtures'}},
    querySelector(selector) {return selector === '#app-divisions > .app-competition-tabs' ? bar : null},
    querySelectorAll(selector) {return selector === '#app-divisions > .app-competition-panel' ? panels : []},
    addEventListener(type, fn) {handlers.document[type] = fn},
    removeEventListener(type, fn) {if (handlers.document[type] === fn) delete handlers.document[type]}
  };
  const window = {
    addEventListener(type, fn) {handlers.window[type] = fn},
    removeEventListener(type, fn) {if (handlers.window[type] === fn) delete handlers.window[type]}
  };
  const history = {
    pushState(_data, _title, url) {
      historyStack.splice(position + 1); historyStack.push(new URL(url, location.href)); position++; sync();
    }
  };
  const saves = [];
  const sessionStorage = {setItem(k, v) {saves.push([k, v])}};
  runInNewContext('(' + bootstrapCompetitionTabs.toString() + ')()', {window, document, location, history, URL, sessionStorage});
  const click = view => handlers.document.click({target: tabs[views.indexOf(view)]});
  const key = (view, name) => {
    let prevented = false;
    handlers.document.keydown({target: tabs[views.indexOf(view)], key: name, preventDefault() {prevented = true}});
    return prevented;
  };
  return {tabs, panels, bar, window, document, location, historyStack, handlers, saves, click, key,
    back() {position--; sync(); handlers.window.popstate()}};
}
test('COMPETITIONS #516: parser-time tabs respond before the manifest and any page JS', () => {
  const s = simulate();
  assert.ok(s.handlers.document.click);
  s.click('history');
  assert.equal(s.location.pathname, '/competitions/it-1/history');
  assert.equal(s.location.search, '?season=2');
  assert.equal(s.document.documentElement.dataset.competitionView, 'history');
  assert.deepEqual(s.panels.filter(p => !p.hidden).map(p => p.id), ['competition-panel-history']);
  assert.equal(s.tabs[4].attrs['aria-selected'], 'true');
  assert.equal(s.tabs[4].tabIndex, 0);
  s.click('stats'); s.click('awards');
  assert.equal(s.location.pathname, '/competitions/it-1/awards');
  s.back();
  assert.equal(s.location.pathname, '/competitions/it-1/stats');
  assert.equal(s.document.documentElement.dataset.competitionView, 'stats');
});
test('COMPETITIONS #516: keyboard, saved matchday and handoff are coherent', () => {
  const s = simulate('/competitions/int-1/fixtures?season=1&matchday=quarterfinals&calendarReturn=%2Fcalendar%3Fseason%3D1');
  assert.equal(s.key('fixtures', 'ArrowRight'), true);
  assert.equal(s.location.pathname, '/competitions/int-1/stats');
  assert.equal(s.tabs[3].focused, true);
  assert.equal(s.key('stats', 'End'), true);
  assert.equal(s.location.pathname, '/competitions/int-1/rewards');
  s.click('fixtures');
  assert.equal(s.location.search, '?calendarReturn=%2Fcalendar%3Fseason%3D1&season=1&matchday=quarterfinals');
  s.click('rules');
  const snapshot = s.window.fcCompetitionPrebootTabs.snapshot();
  assert.equal(snapshot.fixtureRound, 'quarterfinals');
  assert.equal(snapshot.calendarReturn, '/calendar?season=1');
  s.window.fcCompetitionPrebootTabs.dispose();
  assert.equal(s.window.fcCompetitionPrebootTabs, undefined);
  assert.equal(s.handlers.document.click, undefined);
  assert.equal(s.handlers.window.popstate, undefined);
});
test('COMPETITIONS #516: no fabricated season or default round before verified state', () => {
  const s = simulate('/competitions/it-1/history');
  s.click('fixtures');
  assert.equal(s.location.pathname, '/competitions/it-1/fixtures');
  assert.equal(s.location.search, '');
});
const competitionIds = ['it','eng','es','de','fr','pt','nl','br'].flatMap(c => [c + '-1', c + '-2']).concat('int-1', 'int-2');
const root = new URL('../', import.meta.url);
test('COMPETITIONS #516: all 18 generated pages install preboot before deferred scripts', () => {
  for (const id of competitionIds) {
    const html = readFileSync(new URL('competitions/' + id + '/index.html', root), 'utf8');
    const early = html.indexOf('data-fc-competition-preboot');
    assert.ok(early > 0, id + ': parser-time preboot');
    assert.ok(early < html.indexOf('src="/assets/competition-model.js"'), id + ': before deferred dependencies');
    assert.ok(early < html.indexOf('class="app-competition-tabs"'), id + ': document event delegation bound in head');
    assert.equal((html.match(/data-fc-competition-preboot/g)||[]).length, 1, id + ': one preboot');
  }
});

test('NAV-PERSIST-01 warm competition prepaint resolves only canonical detail routes and legal subviews',async()=>{
 const {competitionFirstPaintSelection}=await import('../assets/competition-first-paint.mjs');
 assert.deepEqual(competitionFirstPaintSelection('/competitions/it-1/standings','?season=2&table=second'),{id:'it-1',view:'standings',table:'second',excluded:[]});
 assert.deepEqual(competitionFirstPaintSelection('/competitions/int-2/fixtures','?matchday=final&table=last5'),{id:'int-2',view:'fixtures',table:'overall',excluded:['first','second','last5']});
 assert.equal(competitionFirstPaintSelection('/competitions/it-1/admin',''),null);
 assert.equal(competitionFirstPaintSelection('/competitions',''),null);
 assert.equal(competitionFirstPaintSelection('/competitions/it-3/standings',''),null);
});

test('NAV-PERSIST-01 trusted competition dependency registry rejects arbitrary scripts',async()=>{
 const {isCompetitionDetailDependency,loadCompetitionDetailDependency}=await import('../assets/competition-detail-dependencies.mjs');
 for(const name of ['landing.js','app.js','app-search.js','competition-model.js','competition-page.js','international-cups.js','rewards-ui.mjs'])assert.equal(isCompetitionDetailDependency(name),true,name);
 for(const name of ['https://example.test/script.js','../app.js','admin-world.js','__proto__','constructor'])assert.equal(isCompetitionDetailDependency(name),false,name);
 const shell={fcAppRenderView(){},fcAppRenderLanguage(){}};
 await loadCompetitionDetailDependency('app.js',shell);
 await assert.rejects(loadCompetitionDetailDependency('app.js',{fcAppRenderView(){},faAppRenderLanguage(){}}),/Persistent shell unavailable/,'retired render-language hook must not satisfy the shared shell contract');
 await assert.rejects(loadCompetitionDetailDependency('app.js',{faAppRenderView(){},fcAppRenderLanguage(){}}),/Persistent shell unavailable/,'retired render-view hook must not satisfy the shared shell contract');
 await assert.rejects(loadCompetitionDetailDependency('app.js',{}),/Persistent shell unavailable/);
 await assert.rejects(loadCompetitionDetailDependency('https://example.test/script.js',shell),/Unapproved competition dependency/);
});

test('NAV-PERSIST-01 prepared competition mount is synchronous for atomic navigation commit',async()=>{
 const {mountPreparedCompetitionDetail}=await import('../assets/competition-detail-dependencies.mjs');
 assert.notEqual(mountPreparedCompetitionDetail.constructor.name,'AsyncFunction');
 assert.equal(mountPreparedCompetitionDetail(null,null,{win:{}}),null);
 assert.equal(mountPreparedCompetitionDetail({isConnected:false},{},{win:{}}),null);
});

test('NAV-PERSIST-01 strict competition family, same-ID ownership and document identity',async()=>{
 const {persistentFamily,competitionRouteBase,resolvePersistentTarget,competitionDocumentIdentity}=await import('../assets/persistent-navigation.mjs');
 const origin='https://fa.test',family=persistentFamily('/competitions/it-1/standings'),adapters=new Map([['/dashboard',()=>{}],[family,()=>{}]]);
 for(const country of ['it','eng','es','de','fr','pt','nl','br','int'])for(const tier of [1,2])for(const view of ['standings','postseason','fixtures','stats','history','rules','awards','rewards'])assert.equal(persistentFamily('/competitions/'+country+'-'+tier+'/'+view),family);
 for(const path of ['/competitions/it-1','/competitions/it-1/overview','/competitions/int-3/history','/competitions/IT-1/standings','/competitions/it-1/admin'])assert.equal(competitionRouteBase(path),null);
 assert.equal(resolvePersistentTarget(origin+'/competitions/it-1/standings',origin+'/competitions/it-1/history',adapters),null);
 assert.equal(resolvePersistentTarget(origin+'/competitions/it-1/standings',origin+'/competitions/int-2/fixtures',adapters).pathname,'/competitions/int-2/fixtures');
 const incoming=(id,legacy,base)=>({querySelectorAll:s=>s==='meta[name="fc-competition"]'?[{content:id}]:s==='meta[name="fc-division"]'?(legacy?[{content:legacy}]:[]):[{getAttribute:()=>base}]});
 assert.equal(competitionDocumentIdentity(incoming('IT-1','IT-1','/competitions/it-1/'),'/competitions/it-1/history'),'IT-1');
 assert.equal(competitionDocumentIdentity(incoming('int-2',null,'/competitions/int-2/'),'/competitions/int-2/fixtures'),'int-2');
 const local='http://app.localhost:2000';
 assert.equal(competitionDocumentIdentity(incoming('IT-1','IT-1',local+'/competitions/it-1/'),'/competitions/it-1/standings',local),'IT-1');
 for(const href of ['http://localhost:2000/competitions/it-1/','https://other.test/competitions/it-1/',local+'/competitions/it-2/',local+'/competitions/it-1/?x=1'])assert.throws(()=>competitionDocumentIdentity(incoming('IT-1','IT-1',href),'/competitions/it-1/standings',local),/Wrong competition document identity/);
 assert.throws(()=>competitionDocumentIdentity(incoming('IT-2','IT-2','/competitions/it-2/'),'/competitions/it-1/history'),/Wrong competition document identity/);
 assert.throws(()=>competitionDocumentIdentity(incoming('int-2','IT-2','/competitions/int-2/'),'/competitions/int-2/history'),/Wrong competition document identity/);
});

test('NAV-PERSIST-01 warm competition first-paint has one canonical disposable owner',()=>{
 const source=readFileSync(new URL('../assets/competition-first-paint.mjs',import.meta.url),'utf8');
 const runtime=readFileSync(new URL('../assets/competition-page.js',import.meta.url),'utf8');
 const bar={dataset:{},scrollWidth:0,clientWidth:0,scrollLeft:0,querySelectorAll:()=>[]};
 const host={id:'app-divisions',querySelector:s=>s===':scope > .app-competition-tabs'?bar:null,querySelectorAll:()=>[]};
 const bindings=()=>{const listeners=new Map();return {listeners,addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:(k,v)=>{if(listeners.get(k)===v)listeners.delete(k)}}};
 const document={...bindings(),documentElement:{dataset:{}},getElementById:id=>id==='app-divisions'?host:null};
 const window=bindings();
 const location=new URL('https://fc.test/competitions/it-1/standings');
 const sessionStorage={getItem:()=>null};
 const mount=runInNewContext(source.replace(/^export function /gm,'function ')+'\nmountCompetitionFirstPaint',{document,window,location,URL,URLSearchParams,sessionStorage});
 const config={};
 const dispose=mount(host,config);
 assert.equal(typeof dispose,'function');
 assert.equal(host.fcDisposeCompetitionFirstPaint,dispose);
 assert.equal(host.faDisposeCompetitionFirstPaint,undefined);
 assert.equal(mount(host,config),dispose);
 assert.equal(document.listeners.size,2);
 assert.equal(window.listeners.size,1);
 dispose();dispose();
 assert.equal(host.fcDisposeCompetitionFirstPaint,undefined);
 assert.equal(document.listeners.size,0);
 assert.equal(window.listeners.size,0);
 const fresh=mount(host,config);
 assert.notEqual(fresh,dispose);
 dispose();
 assert.equal(host.fcDisposeCompetitionFirstPaint,fresh);
 fresh();
 assert.equal(host.fcDisposeCompetitionFirstPaint,undefined);
 assert.ok(runtime.includes('cleanup(detailRoot.fcDisposeCompetitionFirstPaint)'));
 assert.doesNotMatch(runtime,/\bfaDisposeCompetitionFirstPaint\b/);
});

test('persistent navigation accepts the canvas of every generated competition logo',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const canvas=read('assets/persistent-navigation.mjs').match(/getAttribute\('viewBox'\)!=='([^']+)'\|\|svg\.getAttribute\('width'\)!=='([^']+)'\|\|svg\.getAttribute\('height'\)!=='([^']+)'/);
 assert.ok(canvas,'the logo validator must keep an explicit canvas');
 const logos=[...read('competitions/index.html').matchAll(/<span class="fc-logo-(?:light|dark)"><svg ([^>]*)>/g)];
 assert.equal(logos.length,36,'eighteen competitions, light and dark');
 const attribute=(tag,name)=>tag.match(new RegExp('(?:^| )'+name+'="([^"]*)"'))?.[1];
 for(const [,tag] of logos)assert.deepEqual(['viewBox','width','height'].map(name=>attribute(tag,name)),canvas.slice(1),tag);
});
