import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const root=new URL('../',import.meta.url);
const source=readFileSync(new URL('assets/club-fixtures.js',root),'utf8');
const window={fcRoutesRegistry:{withSeason:path=>path}};
runInNewContext(source,{window});
const fixtures=window.fcClubFixtures;

const snapshot={
 coverage:'complete',day:0,
 competitions:[{id:'IT-1',name:'Italy First'}],
 rows:[{id:'fixture-1',opponentId:'IT-2',competitionId:'IT-1',day:1,round:1,phaseId:'league',goalsFor:null,venue:'away'}]
};
const club={countryId:'IT',clubId:'2',primaryName:'Opponent FC'};
const render=clubs=>fixtures.render({manifest:{clubs,clubCrests:{'IT-2':'assets/opponent.svg'}},lang:'en',season:1,currentSeason:1,seasons:[1],snapshot});

test('Club Fixtures links and underlines only the opponent name, not the crest',()=>{
 const html=render([club]);
 assert.match(html,/<span class="club-fixture-opponent"><span class="app-world-club-crest-placeholder[^"]*"[^>]*data-club-crest="IT-2"/);
 assert.match(html,/<\/span><a class="club-fixture-opponent-name" href="\/clubs\/it\/2\/overview">Opponent FC<\/a><\/span>/);
 assert.doesNotMatch(html,/<a class="club-fixture-opponent"/);
 const css=readFileSync(new URL('assets/club-page.css',root),'utf8');
 assert.match(css,/\.club-fixture-opponent-name:is\(:hover,:focus-visible\)\{text-decoration:underline/);
 assert.doesNotMatch(css,/a\.club-fixture-opponent:is\(:hover,:focus-visible\)/);
});

test('Club Fixtures keeps unknown opponents as plain text and restores focus to name links',()=>{
 const html=render([]);
 assert.match(html,/<span class="club-fixture-opponent"><span class="app-world-club-crest-placeholder[^"]*"[^>]*aria-hidden="true">[\s\S]*?<\/span><span>Opponent TBD<\/span><\/span>/);
 assert.doesNotMatch(html,/class="club-fixture-opponent-name"/);
 const controller=readFileSync(new URL('assets/club-fixtures-controller.mjs',root),'utf8');
 assert.match(controller,/focused\?\.matches\('\.club-fixture-opponent-name'\)/);
});

test('Club Fixtures only link official numeric draw scores, not crest or DEV rows',()=>{
 const official={...snapshot,source:'authoritative',coverage:'partial',rows:[{...snapshot.rows[0],id:'123',matchId:'123'}]};
 const output=value=>fixtures.render({manifest:{clubs:[club],clubCrests:{'IT-2':'assets/opponent.svg'}},lang:'en',season:1,currentSeason:1,seasons:[1],snapshot:value});
 const linked=output(official);
 assert.match(linked,/<li class="club-fixture-row(?: is-next)? is-match-link"[^>]*data-club-fixture-id="123"/);
 assert.match(linked,/<a class="club-fixture-score-link" href="\/matches\/123" aria-label="Open match: Opponent FC"><strong/);
 assert.match(linked,/<a class="club-fixture-native-link" href="\/matches\/123" tabindex="-1" aria-hidden="true"><\/a>/,
  'browser native context menu and modifier/middle click are available on the whole row');
 assert.doesNotMatch(linked,/target="_blank"/,'left click remains in the same tab');
 assert.doesNotMatch(output({...official,coverage:'loading'}),/\/matches\/|is-match-link|club-fixture-native-link/,
  'loading Club Fixtures must not expose previously verified match IDs');
 const css=readFileSync(new URL('assets/club-page.css',root),'utf8');
 assert.match(css,/\.club-fixture-native-link\{position:absolute;inset:0;z-index:1;display:block\}/);
 assert.match(css,/\.club-fixture-row\.is-match-link :is\(\.club-fixture-meta a,\.club-fixture-opponent-name,\.club-fixture-score-link,\.club-fixture-venue\)\{position:relative;z-index:2\}/);
 assert.match(css,/html:not\(\[data-fc-fixture-hover-suspended\]\) \.club-fixture-row\.is-match-link:hover[\s\S]*?background:color-mix/);
 assert.doesNotMatch(css,/\.club-fixture-score-link:is\(:hover,:focus-visible\) strong/);
 const controller=readFileSync(new URL('assets/club-fixtures-controller.mjs',root),'utf8');
 assert.match(controller,/card\?\.querySelector\('\.club-fixture-score-link'\)\?\.click\(\)/);
 for(const invalid of [
  {...official,coverage:'complete'},{...official,source:'dev'},
  {...official,rows:[{...official.rows[0],matchId:'00123'}]},
  {...official,rows:[{...official.rows[0],matchId:'124'}]},
  {...official,rows:[{...official.rows[0],id:'9007199254740992',matchId:'9007199254740992'}]}
 ]){
  assert.doesNotMatch(output(invalid),/class="club-fixture-score-link"/);
  assert.doesNotMatch(output(invalid),/class="club-fixture-native-link"/);
  assert.doesNotMatch(output(invalid),/class="club-fixture-row(?: is-next)? is-match-link"/);
 }
});

test('Complete verified club fixtures need the canonical club response authority',()=>{
 const complete={...snapshot,source:'authoritative',coverage:'complete',
  rows:[{...snapshot.rows[0],id:'source-fixture',matchId:'785'}]};
 const html=s=>fixtures.render({manifest:{clubs:[club]},lang:'en',season:1,currentSeason:1,seasons:[1],snapshot:s});
 assert.doesNotMatch(html(complete),/club-fixture-score-link/);
 assert.doesNotMatch(html({...complete,linkAuthority:'published-match-index-v1'}),/club-fixture-score-link/);
 const verified={...complete,linkAuthority:'club-fixtures-v1'};
 assert.match(html(verified),/href="\/matches\/785"/);
 assert.match(html(verified),/class="club-fixture-native-link" href="\/matches\/785"/);
 for(const matchId of [null,undefined,'00785','0','9007199254740992']){
  assert.doesNotMatch(html({...verified,rows:[{...verified.rows[0],matchId}]}),/club-fixture-score-link|club-fixture-native-link/);
 }
});

test('Club Fixtures scroll dismisses pointer hover without hiding keyboard focus',()=>{
 const css=readFileSync(new URL('assets/club-page.css',root),'utf8');
 const controller=readFileSync(new URL('assets/club-fixtures-controller.mjs',root),'utf8');
 assert.match(css,/\.club-fixture-row\.is-match-link\{cursor:pointer;transition:background-color \.15s ease\}/,
  'the hover fade-out is preserved during scrolling');
 assert.doesNotMatch(css,/html\[data-fc-fixture-hover-suspended\] \.club-fixture-row\.is-match-link\{transition:none\}/);
 assert.match(css,/\.club-fixture-row\.is-match-link:has\(\.club-fixture-score-link:focus-visible\)/);
 assert.match(controller,/window\.addEventListener\('scroll',[\s\S]*?fcFixtureHoverSuspended='true'/);
 assert.match(controller,/window\.addEventListener\('pointermove',[\s\S]*?event\.pointerType!=='mouse'/);
 assert.match(controller,/delete document\.documentElement\.dataset\.fcFixtureHoverSuspended/);
});

test('Club Fixtures selectors remain inert through first paint and hydration',()=>{
 const loading=fixtures.render({manifest:{clubs:[]},lang:'en',season:1,currentSeason:1,seasons:[1],snapshot:{coverage:'loading',rows:[],competitions:[]}});
 assert.match(loading,/data-club-fixtures-state="loading"/,'static shell has the loading state');
 assert.match(loading,/class="club-fixtures-toolbar"/,'toolbar reserves space during loading');
 assert.match(loading,/data-club-fixtures-next disabled>/,'next-match action stays disabled while loading');
 const css=readFileSync(new URL('assets/club-page.css',root),'utf8');
 assert.match(css,/\.club-fixtures\[data-club-fixtures-state="loading"\] \.club-fixture-select \.language-trigger/,'static pending comboboxes cannot receive pointer events');
 const controller=readFileSync(new URL('assets/club-fixtures-controller.mjs',root),'utf8');
 assert.match(controller,/control\.querySelector\('button'\)\.disabled=snapshot\.coverage==='loading'/,'mounted combobox buttons are natively disabled during loading');
 assert.match(controller,/trigger\.disabled=incomingTrigger\.disabled/,'retained comboboxes restore enabled state after loading');
 assert.match(controller,/if\(snapshot\.coverage==='loading'\)return/,'stale pending menu selections cannot navigate');
 const hydrated=render([club]);
 assert.match(hydrated,/data-club-fixtures-state="complete"/,'loaded fixtures exit the first-paint loading gate');
 assert.doesNotMatch(hydrated,/data-club-fixtures-next disabled>/,'eligible next match remains available when resolved');
});


test('NAV-PERSIST-01 Club Fixtures owns its world subscription, cache, menus and tooltip lifetime',()=>{
 const controller=readFileSync(new URL('assets/club-fixtures-controller.mjs',root),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
 const events=[],listeners=new Set(),tooltips=[],clears=[],dataset={};
 const location={pathname:'/clubs/it/1/overview',search:'',href:'https://app.example.test/clubs/it/1/overview'};
 const state={get:()=>({source:'authoritative',worldStatus:'loading'}),subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}};
 const window={fcClubFixtures:{resolveSeason:()=>({confirmed:false,season:null})},fcWorldState:state,
  fcClubModel:{route:path=>{const p=path.split('/');return p.length===5&&p[1]==='clubs'?{base:p.slice(0,4).join('/'),view:p[4]}:null}},
  addEventListener:(name,fn,opts)=>events.push({name,fn,opts})};
 const document={documentElement:{lang:'en',dataset},body:{append:node=>tooltips.push(node)},
  createElement:()=>({hidden:false,remove(){this.removed=true}})};
 const mount=runInNewContext(controller+'\nmountClubFixtures',{window,document,location,URL,URLSearchParams,AbortController,
  createClubPublicReadCache:()=>({clear:()=>clears.push(true),read(){throw Error('unexpected read')}})});
 const first=mount({host:{},manifest:{}});first.mount();
 assert.equal(listeners.size,1);assert.equal(tooltips.length,1);assert.equal(tooltips[0].hidden,true);
 assert.ok(events.length>=9);assert.ok(events.every(e=>e.opts.signal&&!e.opts.signal.aborted));
 const stale=[...listeners][0];location.pathname='/clubs/it/2/fixtures';
 stale();first.mount();assert.equal(clears.length,0);
 dataset.fcFixtureHoverSuspended='true';first.dispose();first.dispose();
 assert.equal(listeners.size,0);assert.equal(clears.length,1);assert.equal(tooltips[0].removed,true);
 assert.equal(dataset.fcFixtureHoverSuspended,undefined);assert.ok(events.every(e=>e.opts.signal.aborted));
 stale();first.mount();assert.equal(clears.length,1);
});

test('DS-05: Club Fixtures links only provenance-bound Debug IDs while Debug is ON',()=>{
 const debug={...snapshot,source:'dev',coverage:'partial',linkAuthority:'debug-match-dataset-v1',
  provenance:{kind:'fictional',approved:false},rows:[{...snapshot.rows[0],id:'dev:1:IT-1:1:1:2',matchId:'1'}]};
 const html=s=>fixtures.render({manifest:{clubs:[club]},lang:'en',season:1,currentSeason:1,seasons:[1],snapshot:s});
 try{
  globalThis.fcDevPreviewMode=true;globalThis.fcDebugEnabled=true;
  assert.match(html(debug),/class="club-fixture-native-link" href="\/matches\/1"/);
  assert.doesNotMatch(html({...debug,linkAuthority:null}),/club-fixture-native-link/);
  globalThis.fcDebugEnabled=false;
  assert.doesNotMatch(html(debug),/club-fixture-native-link/);
 }finally{delete globalThis.fcDevPreviewMode;delete globalThis.fcDebugEnabled;}
});
