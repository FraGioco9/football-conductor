import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRequire} from 'node:module';
import {renderSidebar} from '../tools/render-sidebar.mjs';
test('shared sidebar renders Profile directly below Settings',()=>{
 const template=readFileSync(new URL('../templates/app-page.html',import.meta.url),'utf8').replace('@@FC_LINE_044@@','<a id="app-nav-settings" href="/settings">').replace('@@FC_WORLD_LINK@@','<a id="app-nav-divisions" href="/competitions">');
 const html=renderSidebar(template),settings=html.indexOf('id="app-nav-settings"'),profile=html.indexOf('id="app-nav-profile"');
 assert.ok(profile>settings);
 assert.match(html.slice(settings,profile),/Settings<\/span>\s*<\/a>\s*<a class="fc-shell-link" $/);
 assert.equal((html.match(/id="app-nav-profile"/g)||[]).length,1);
 assert.match(html,/id="app-nav-profile" href="\/account"/);
});

test('account uses the shared app shell with a profile table and a collapsed password form',()=>{
 const html=readFileSync(new URL('../account/index.html',import.meta.url),'utf8');
 assert.match(html,/<header class="fc-shell-topbar">/);
 assert.match(html,/<nav class="fc-shell-nav" data-nav01-static/);
 assert.match(html,/<h1[^>]*>Profile<\/h1>/);
 assert.match(html,/id="protected" aria-busy="true" inert/);
 assert.doesNotMatch(html,/Checking your session/);
 assert.equal((html.match(/class="app-skeleton-bar" aria-hidden="true"/g)||[]).length,5);
 assert.match(html,/<table class="app-profile-table"[\s\S]*?<th scope="row" id="username-label">[\s\S]*?id="identity"[\s\S]*?<tr id="nationality-row"[\s\S]*?id="city-row">/);
 for(const field of ['username','nationality','city']){
  assert.match(html,new RegExp(`data-profile-edit="${field}" aria-labelledby="profile-edit-label ${field}-label"`));
 }
 assert.match(html,/id="profile-tab" role="tab" aria-selected="true"/);
 assert.match(html,/id="security-panel" role="tabpanel" aria-labelledby="security-tab" hidden/);
 assert.match(html,/id="edit-profile-form"[\s\S]*?id="security-panel"[\s\S]*?id="change-email-form"/);
 assert.match(html,/<symbol id="profile-pencil-icon" viewBox="0 0 24 24">/);
 assert.match(html,/<table class="app-profile-table" aria-labelledby="security-tab">[\s\S]*?id="security-email-label"[\s\S]*?id="change-email-form" hidden[\s\S]*?id="security-password-label"[\s\S]*?id="security-password-mask" aria-hidden="true">\*{8}<\/span>[\s\S]*?id="change-form" hidden/);
 assert.equal((html.match(/<use href="#profile-pencil-icon"/g)||[]).length,5);
 assert.match(html,/src="\/assets\/competition-tabs.js" defer/);
 assert.match(html,/id="profile-nationality-control" data-account-select-control hidden[\s\S]*?id="profile-nationality-trigger" role="combobox"[\s\S]*?id="profile-nationality-menu" role="listbox"/);
 assert.doesNotMatch(html,/id="(?:security|sessions-summary|revoke-button|delete-form)"/);
 assert.match(html,/<button[^>]*id="logout-button"/);
});

test('profile can load the shared dropdown binder without the competition model',()=>{
 const script=readFileSync(new URL('../assets/competition-tabs.js',import.meta.url),'utf8');
 const window={};
 runInNewContext(script,{window,document:{querySelector:()=>({})}});
 assert.equal(typeof window.fcBindCompetitionMenu,'function');
});

test('public pages reuse the Admin permission snapshot across full route navigations, not a second 401',()=>{
 const require=createRequire(import.meta.url);
 const {publicPermissionsCache}=require('../assets/profile-navigation.js');
 const data=new Map();
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 const page=type=>({sessionStorage:storage,performance:{getEntriesByType:()=>[{type}]}});
 const first=publicPermissionsCache(page('navigate'));
 assert.equal(first.read(),null);
 first.write([]);
 assert.deepEqual(publicPermissionsCache(page('navigate')).read(),[]);
 first.write(['admin.access','admin.world.read']);
 assert.deepEqual(publicPermissionsCache(page('navigate')).read(),['admin.access','admin.world.read']);
 assert.equal(publicPermissionsCache(page('reload')).read(),null);
});
test('public sidebar cannot treat malformed cached values as Admin authorization',()=>{
 const require=createRequire(import.meta.url);
 const {publicPermissionsCache}=require('../assets/profile-navigation.js');
 const data=new Map([['fc:admin:permissions:v1',JSON.stringify({version:1,permissions:['<script>']})]]);
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 const cache=publicPermissionsCache({sessionStorage:storage,performance:{getEntriesByType:()=>[{type:'navigate'}]}});
 assert.equal(cache.read(),null);
 assert.equal(data.has('fc:admin:permissions:v1'),false);
 const nav=readFileSync(new URL('../assets/profile-navigation.js',import.meta.url),'utf8');
 // BFCache may refresh Training authority, but only for a non-anonymous tab that needs a fresh proof.
 const restore=nav.split('\n').filter(line=>line.includes('pageshow')&&line.includes('check()'));
 assert.equal(restore.length,1);
 assert.match(restore[0],/event\.persisted&&!anonymousHint\(\)&&win\.fcClubTrainingNavigation\?\.needsProbe\(\)/);
 assert.match(nav,/if\(cached!==null\)\{show\(canAccessAdmin\(cached\)\);if\(anonymousHint\(\)\|\|!win\.fcClubTrainingNavigation\?\.needsProbe\(\)\)return\}/);
});

test('anonymous Profile navigation avoids redundant 401 requests on Login',()=>{
 const nav=readFileSync(new URL('../assets/profile-navigation.js',import.meta.url),'utf8');
 const login=readFileSync(new URL('../assets/account-login.js',import.meta.url),'utf8');
 const profile=readFileSync(new URL('../assets/account-settings.js',import.meta.url),'utf8');
 assert.match(nav,/else if\(accountPage\)[\s\S]*?const cached=permissionsCache\.read\(\);[\s\S]*?if\(cached!==null\)show\(canAccessAdmin\(cached\)\);else paint\(\)/);
 assert.match(nav,/fc:player:anonymous:v1/);
 assert.match(nav,/fc:player:skip-login-session-probe:v1/);
 assert.match(login,/const skip=window\.sessionStorage\.getItem\(key\)==='1'/);
 assert.match(login,/if\(skip\)return/);
 assert.match(login,/fc:player:anonymous:v1/);
 assert.match(profile,/window\.sessionStorage\.setItem\('fc:player:skip-login-session-probe:v1','1'\)/);
});

test('public permissions navigation releases unused 401/503 response bodies without changing authorization',async()=>{
 const require=createRequire(import.meta.url);
 const {mount,publicPermissionsCache}=require('../assets/profile-navigation.js');
 for(const status of [401,503]){
  const entries=new Map(),calls=[],cleaned=[],events=[],listeners=new Map();
  const storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value),removeItem:key=>entries.delete(key)};
  const win={
   document:{getElementById:id=>id==='app-nav-settings'?{href:'http://app.localhost:2000/settings'}:null},
   location:{pathname:'/dashboard'},
   sessionStorage:storage,performance:{getEntriesByType:()=>[{type:'navigate'}]},
   AbortController,setTimeout,clearTimeout,
   addEventListener:(type,listener)=>listeners.set(type,listener),
   dispatchEvent:event=>events.push(event.type),
   fetch:async path=>{
    calls.push(path);
    return {ok:false,status,body:{cancel:async()=>{cleaned.push(status)}}};
   }
  };
  mount(win);
  assert.equal(typeof listeners.get('fc:inbox-session-invalidated'),'function');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['/api/account/permissions'],'one authorization lookup only');
  assert.deepEqual(cleaned,[status],'failed response body is released promptly');
  assert.deepEqual(events,status===401?['fc:navigation-change']:[],'Only a changed anonymous hint notifies the canonical role shell');
  const cached=publicPermissionsCache({...win,performance:{getEntriesByType:()=>[{type:'navigate'}]}}).read();
  assert.deepEqual(cached,status===401?[]:null,
   '401 is cached as anonymous; unavailable permissions remain uncached');
 }
});

test('Admin first-paint UI hint is separate from API authorization',()=>{
 const boot=readFileSync(new URL('../assets/sidebar-first-paint.js',import.meta.url),'utf8');
 const nav=readFileSync(new URL('../assets/profile-navigation.js',import.meta.url),'utf8');
 const license=readFileSync(new URL('../assets/admin-licenses.js',import.meta.url),'utf8');
 const players=readFileSync(new URL('../assets/admin-players.js',import.meta.url),'utf8');
 const calendar=readFileSync(new URL('../assets/admin-settings.js',import.meta.url),'utf8');
 assert.match(boot,/prepaintAdmin\(\)/);
 assert.match(boot,/fc:admin:nav-visible:v1/);
 assert.match(boot,/p\.includes\('admin\.access'\).*p\.includes\('admin\.world\.read'\)/s);
 assert.match(nav,/doc\.getElementById\(item\.id\)/);
 assert.match(nav,/'app-nav-admin'/);assert.match(nav,/'app-nav-kits'/);assert.match(boot,/app-nav-kits/);
 assert.doesNotMatch(nav,/const ticket=\+\+request;show\(false\)/);
 assert.match(nav,/Transient API errors do not change sidebar geometry/);
 assert.match(license,/announceAccess\(true\)/);
 assert.match(license,/announceAccess\(false\)/);
 assert.match(players,/paint\(false,false,false\)/);
 assert.match(calendar,/signedIn','signedOut','forbidden/);
});

test('Preview player details publish only verified Admin authorization to the sidebar',()=>{
 const source=readFileSync(new URL('../assets/player-detail.js',import.meta.url),'utf8');
 assert.match(source,/if\(preview&&\(state==='ready'\|\|state==='denied'\)\)/);
 assert.match(source,/window\.dispatchEvent\(new CustomEvent\('fc:admin-access'/);
});

test('public Profile owns its request and BFCache lifetime without publishing stale identities',async()=>{
 const source=readFileSync(new URL('../assets/public-user-profile.js',import.meta.url),'utf8');
 const listeners=new Map(),reads=[],observers=[],events=[];
 const node=()=>({textContent:'',attrs:new Map(),setAttribute(k,v){this.attrs.set(k,v)},replaceChildren(){this.textContent=''}});
 function root(){
  const heading=node(),status=node();
  return {...node(),isConnected:true,heading,status,matches:s=>s==='[data-user-profile]',querySelector:s=>s==='#user-profile-name'?heading:s==='#user-profile-status'?status:null};
 }
 let host=root();
 const location=new URL('https://app.example.test/profile/agent01?lang=it#record');
 const document={title:'',documentElement:{lang:'it'},querySelector:()=>host,createElement:node};
 const history={state:{keep:true},replaceState(state,_title,url){assert.equal(state,this.state);location.href=url.href}};
 const window={addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type)},dispatchEvent:e=>events.push(e.type)};
 class Observer{constructor(fn){this.fn=fn;observers.push(this)}observe(){}disconnect(){this.closed=true}}
 const fetch=(path,options)=>new Promise(resolve=>reads.push({path,options,resolve}));
 runInNewContext(source,{window,document,location,history,URL,AbortController,Event:class{constructor(type){this.type=type}},MutationObserver:Observer,fetch});
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
 const response=username=>({ok:true,status:200,json:async()=>({username})});
 const old=host,dispose=window.fcMountPublicProfile(old);
 assert.equal(window.fcMountPublicProfile(old),dispose);
 assert.equal(reads.length,1);
 assert.equal(reads[0].options.credentials,'omit');
 assert.equal(reads[0].options.cache,'no-store');
 assert.equal(reads[0].options.referrerPolicy,'no-referrer');
 const obsoleteHide=listeners.get('pagehide'),obsoleteShow=listeners.get('pageshow');
 location.pathname='/profile/second02';
 observers[0].fn();obsoleteHide();obsoleteShow({persisted:true});
 assert.equal(reads.length,1);
 dispose();dispose();
 assert.equal(reads[0].options.signal.aborted,true);
 assert.equal(observers[0].closed,true);
 assert.equal(listeners.size,0);
 old.isConnected=false;host=root();
 const disposeNext=window.fcMountPublicProfile(host);
 assert.equal(reads[1].path,'/api/profiles/second02');
 reads[1].resolve(response('Second02'));await flush();
 assert.equal(host.heading.textContent,'Second02');
 assert.equal(location.pathname,'/profile/Second02');
 assert.equal(location.search,'?lang=it');
 assert.equal(location.hash,'#record');
 assert.equal(events.join(','),'fc:profile-route-change');
 assert.equal(events.includes('fa:profile-route-change'),false);
 reads[0].resolve(response('Agent01'));await flush();
 assert.equal(document.title,'Second02 — Football Conductor');
 assert.equal(old.heading.textContent,'');
 assert.equal(reads.length,2);
 listeners.get('pagehide')();
 assert.equal(host.heading.textContent,'');
 assert.equal(host.attrs.get('aria-busy'),'true');
 listeners.get('pageshow')({persisted:true});
 assert.equal(reads[2].path,'/api/profiles/Second02');
 reads[2].resolve({ok:false,status:404});await flush();
 assert.equal(host.status.textContent,'Profilo non trovato');
 assert.equal(host.heading.textContent,'Profilo');
 assert.equal(host.attrs.get('aria-busy'),'false');
 document.documentElement.lang='de';observers[1].fn();
 assert.equal(host.status.textContent,'Profil nicht gefunden');
 disposeNext();
 location.pathname='/account';host=root();
 assert.equal(window.fcMountPublicProfile(host),undefined);
 assert.equal(reads.length,3);
});

test('public Profile generator retains only canonical public Settings controls',()=>{
 const profile=readFileSync(new URL('../profile/_shared/index.html',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const dashboard=readFileSync(new URL('../dashboard/index.html',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const section=html=>html.match(/^        <section id="app-settings"[\s\S]*?^        <\/section>\n/m)?.[0];
 assert.ok(section(profile));assert.equal(section(profile),section(dashboard));
 assert.match(profile,/<section id="app-public-profile" class="app-view app-user-profile" data-user-profile/);
 assert.doesNotMatch(profile,/id="(?:protected|identity|security-panel)"|src="\/assets\/(?:account-ui|account-settings)\.js"/);
 assert.match(profile,/<meta name="referrer" content="no-referrer">/);
 assert.match(profile,/<meta name="robots" content="noindex,nofollow">/);
});

test('shared role navigation uses one event name across profile, Admin and persistent route producers',()=>{
 const nav=readFileSync(new URL('../assets/profile-navigation.js',import.meta.url),'utf8');
 const players=readFileSync(new URL('../assets/admin-players.js',import.meta.url),'utf8');
 const role=readFileSync(new URL('../assets/role-navigation.js',import.meta.url),'utf8');
 assert.match(nav,/addEventListener\('fc:navigation-change',paint\)/);
 assert.match(nav,/previousAnonymous!==anonymousHint\(\).*new Event\('fc:navigation-change'\)/);
 assert.match(nav,/pageshow[^\n]*new Event\('fc:navigation-change'\)/);
 assert.match(players,/if\(changed\)win\.dispatchEvent\(new Event\('fc:navigation-change'\)\)/);
 assert.match(role,/addEventListener\('fc:navigation-change',paint\)/);
 const persistent=readFileSync(new URL('../assets/persistent-navigation.mjs',import.meta.url),'utf8');
 assert.match(persistent,/win\.dispatchEvent\(new Event\('fc:navigation-change'\)\)/);
 for(const source of [nav,players,role,persistent])assert.doesNotMatch(source,/['"]fa:navigation-change['"]/);
});

test('public Profile route event uses the canonical namespace at both runtime endpoints',()=>{
 const producer=readFileSync(new URL('../assets/public-user-profile.js',import.meta.url),'utf8');
 const consumer=readFileSync(new URL('../assets/persistent-navigation.mjs',import.meta.url),'utf8');
 assert.match(producer,/dispatchEvent\(new Event\('fc:profile-route-change'\)\)/);
 assert.match(consumer,/addEventListener\('fc:profile-route-change',recordProfileRoute\)/);
 for(const source of [producer,consumer])assert.doesNotMatch(source,/['"]fa:profile-route-change['"]/);
});
