import test from 'node:test';
import assert from 'node:assert/strict';
import {messageText,messageHref,selectedMessage} from '../assets/inbox-page.mjs';
const id='00000000-0000-4000-8000-000000000001';
const row={id,sender:{kind:'system'},kind:'information',category:'club_license',templateKey:'license.assigned',payload:{clubKey:'IT-1'},readAt:null};
test('real license templates have complete five-language copy and reject unsupported data',()=>{
 for(const lang of ['en','de','es','fr','it']){
  for(const templateKey of ['license.assigned','license.revoked']){
   const content=messageText({...row,templateKey},lang);
   assert.ok(content.body.includes('IT-1'));
   assert.ok(content.subject&&content.sender&&content.category&&content.state);
   assert.ok(!content.body.includes('{club}'));
  }
 }
 assert.throws(()=>messageText({...row,templateKey:'offer.fake'},'en'));
 assert.throws(()=>messageText({...row,sender:{kind:'user'}},'en'));
});
test('message URL preserves language and does not accept arbitrary identifiers',()=>{
 const url=new URL('https://app.example/inbox?lang=it');
 assert.equal(messageHref(url,id),'/inbox?lang=it&message='+id);
 const detail=new URL('https://app.example'+messageHref(url,id));
 assert.equal(selectedMessage(detail),id);
 assert.equal(messageHref(detail,null),'/inbox?lang=it');
 assert.equal(selectedMessage(new URL('https://app.example/inbox?message=invalid')),null);
});

import {readFileSync} from 'node:fs';
import {renderInboxPage} from '../tools/render-inbox-page.mjs';
test('checked-in Inbox is derived byte-for-byte from the account shell',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const html=renderInboxPage(read('account/index.html'),read('templates/inbox-content.html'));
 assert.equal(html,read('inbox/index.html'));
 assert.ok(html.includes('name="robots" content="noindex,nofollow"'));
 assert.ok(!html.includes('/assets/account-settings.js'));
 assert.ok(html.includes('/assets/inbox-page.mjs'));
 assert.ok(!html.includes('fixture-account'));
});

import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {inboxHint}=require('../assets/profile-navigation.js');
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)}};
test('Inbox tab hint persists only count; cross-tab account change invalidates prior hint',()=>{
 const localStorage=storage(),win={localStorage,sessionStorage:storage(),crypto:{randomUUID:()=> 'new-epoch'}};
 const a=inboxHint(win),b=inboxHint({...win,sessionStorage:storage()});
 assert.equal(a.read(),null);a.write(15);b.write(2);assert.equal(a.read().count,15);assert.equal(b.read().count,2);
 a.invalidate();assert.equal(a.read(),null);assert.equal(b.read(),null);
 a.write(null);assert.equal(a.read().count,null);a.clear();assert.equal(a.read(),null);
});

import {inboxFailureKind} from '../assets/inbox-page.mjs';
test('Inbox errors distinguish missing schema, missing list API and authorization without inventing an empty inbox',()=>{
 assert.equal(inboxFailureKind({status:503,code:'inbox_schema_unavailable'}),'schema');
 assert.equal(inboxFailureKind({status:404,path:'/api/account/inbox'}),'api');
 assert.equal(inboxFailureKind({status:401}),'auth');
 assert.equal(inboxFailureKind({status:503,code:'inbox_unavailable'}),'error');
 assert.equal(inboxFailureKind({status:404,path:'/api/account/inbox/00000000-0000-4000-8000-000000000001'}),'error');
});
test('Inbox uses site-native panel and control classes',()=>{
 const html=readFileSync(new URL('../templates/inbox-content.html',import.meta.url),'utf8');
 for(const cls of ['app-panel inbox-layout','app-players-toolbar inbox-toolbar','app-players-page-button','app-link app-link-secondary'])assert.ok(html.includes(cls),cls);
});

import {inboxNotice} from '../assets/inbox-page.mjs';
test('Inbox uses skeleton-only loading with no separate status row; errors remain localized',()=>{
 for(const lang of ['en','de','es','fr','it']){
  assert.equal(inboxNotice('loading','loading',lang),'');
  assert.equal(inboxNotice('ready','select',lang),'');
  assert.ok(inboxNotice('schema','select',lang));
  assert.ok(inboxNotice('auth','select',lang));
  assert.ok(inboxNotice('ready','missing',lang));
 }
 const html=readFileSync(new URL('../templates/inbox-content.html',import.meta.url),'utf8');
 assert.ok(html.includes('id="inbox-status" role="status" aria-live="polite" hidden'));
 assert.ok(html.indexOf('id="inbox-status"')>html.indexOf('id="inbox-layout"'));
});

test('Inbox has a single workspace with compact aligned rows, progressive list and skeletons',()=>{
 const html=readFileSync(new URL('../templates/inbox-content.html',import.meta.url),'utf8');
 const css=readFileSync(new URL('../assets/inbox-page.css',import.meta.url),'utf8');
 assert.equal((html.match(/class="app-panel /g)||[]).length,1);
 assert.equal((html.match(/class="inbox-placeholder"/g)||[]).length,0);
 assert.equal((html.match(/class="app-skeleton-bar inbox-skeleton-date"/g)||[]).length,0);
 assert.equal((html.match(/class="app-skeleton-bar inbox-skeleton-time"/g)||[]).length,0);
 assert.equal((html.match(/class="app-players-page-button"/g)||[]).length,2);
 assert.ok(css.includes('.inbox-placeholder,.inbox-entry{display:grid;'));
 assert.ok(css.includes('min-height:56px;'));
 assert.ok(html.includes('id="inbox-more" hidden'));
 assert.ok(!html.includes('id="inbox-page-number"'));
});

test('Inbox stretches inside the shared viewport and keeps its toolbar fixed',()=>{
 const css=readFileSync(new URL('../assets/inbox-page.css',import.meta.url),'utf8');
 assert.ok(css.includes('.app-main:has(>[data-inbox-page]){display:flex;flex:1 1 0;min-height:0;'));
 assert.ok(css.includes('.inbox-layout.app-panel{display:grid;flex:1 1 0;'));
 assert.ok(css.includes('grid-template-rows:minmax(0,1fr)'));
 assert.ok(css.includes('#inbox-list{min-height:0;flex:1 1 0;overflow-y:auto;'));
 assert.ok(css.includes('min-height:52px;flex-shrink:0;'));
 assert.ok(css.includes('.inbox-detail-panel{min-width:0;min-height:0;'));
 assert.ok(!css.includes('min-height:224px'));
});

test('Inbox filter reuses the shared menu binding and has final trigger and chevron at first paint',()=>{
 const html=readFileSync(new URL('../templates/inbox-content.html',import.meta.url),'utf8');
 const page=readFileSync(new URL('../assets/inbox-page.mjs',import.meta.url),'utf8');
 const generated=readFileSync(new URL('../inbox/index.html',import.meta.url),'utf8');
 assert.ok(html.includes('class="language-trigger" id="inbox-filter-trigger" role="combobox"'));
 assert.ok(html.includes('class="language-menu" id="inbox-filter-menu" role="listbox"'));
 assert.ok(html.includes('class="language-chevron"'));
 assert.ok(html.includes('id="inbox-filter" disabled hidden tabindex="-1" aria-hidden="true"'));
 assert.ok(page.includes('win.fcBindCompetitionMenu('));
 assert.ok(page.includes('if(filter.disabled||value===filter.value)return;'));
 assert.ok(generated.includes('/assets/competition-tabs.js'));
});

import {appendInboxRows,canLoadInboxMore} from '../assets/inbox-page.mjs';
test('Inbox progressive batches append in order, ignore duplicates and never trigger concurrently',()=>{
 const a={id:'a'},b={id:'b'},c={id:'c'};
 assert.deepEqual(appendInboxRows([a,b],[b,c,c]),[a,b,c]);
 const ready={cursor:'next',busy:false,pending:false,failed:false,visible:true,remaining:112};
 assert.equal(canLoadInboxMore(ready),true);
 for(const [key,value] of [['cursor',null],['busy',true],['pending',true],['failed',true],['visible',false],['remaining',113]])assert.equal(canLoadInboxMore({...ready,[key]:value}),false);
});

test('Inbox progressive loading retains scroll and exposes only a retry on failure',()=>{
 const page=readFileSync(new URL('../assets/inbox-page.mjs',import.meta.url),'utf8');
 const html=readFileSync(new URL('../templates/inbox-content.html',import.meta.url),'utf8');
 assert.ok(page.includes('consumed.has(candidate)'));
 assert.ok(page.includes('moreController===extra'));
 assert.ok(page.includes('list.scrollTop=scrollBeforeAppend'));
 assert.ok(page.includes("on(list,'scroll'"));
 assert.ok(page.includes('moreError&&!retry'));
 assert.ok(html.includes('id="inbox-retry-more"'));
 for(const id of ['inbox-prev','inbox-next','inbox-page-number'])assert.ok(!html.includes('id="'+id+'"'));
});

test('Inbox navigation and session invalidation use the canonical FC document namespace',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const nav=read('assets/profile-navigation.js'),page=read('assets/inbox-page.mjs'),login=read('assets/account-login.js'),settings=read('assets/account-settings.js');
 assert.ok(nav.includes("win.fcInboxNavigation={accept,clear,invalidate}"));
 assert.ok(nav.includes("win.addEventListener('fc:inbox-count'"));
 assert.ok(page.includes("new win.CustomEvent('fc:inbox-count',{detail:{unreadCount:n}})"));
 assert.ok(page.includes("new win.CustomEvent('fc:inbox-count',{detail:{unreadCount:null}})"));
 assert.ok(nav.includes("new win.CustomEvent('fc:inbox-session-invalidated')"));
 assert.ok(nav.includes("win.addEventListener('fc:inbox-session-invalidated',()=>{permissionsCache.clear();void check()})"));
 assert.ok(page.includes("on(win,'fc:inbox-session-invalidated',()=>{controller?.abort();epoch++;clearPrivate();if(!suspended){void load({authenticate:true,mark:false})}})"));
 assert.ok(login.includes('window.fcInboxNavigation?.invalidate()'));
 assert.ok(settings.includes('window.fcInboxNavigation?.invalidate()'));
 assert.ok(settings.includes('window.fcInboxNavigation?.accept(value)'));
 assert.ok(page.includes('win.fcInboxNavigation?.accept(value)'));
 for(const name of ['admin-contracts','admin-inspection','admin-licenses','admin-players-preview','admin-players','admin-settings']){
  const source=read('assets/'+name+'.js');
  assert.ok(source.includes('fcInboxNavigation?.accept('),name);
  assert.ok(source.includes('fcInboxNavigation?.clear()'),name);
  assert.doesNotMatch(source,/faInboxNavigation/,name);
 }
 for(const source of [nav,page,login,settings])assert.doesNotMatch(source,/faInboxNavigation|fa:inbox-(?:count|session-invalidated)/);
});

test('FC Inbox storage rejects pre-cutover hints and invalidates across tabs',()=>{
 const key='fc:inbox:hint:v1',epoch='fc:inbox:session-epoch:v1';
 const localStorage=storage(),sessionStorage=storage();
 sessionStorage.setItem(key,JSON.stringify({epoch:JSON.stringify(['','old-account']),count:42}));
 const win={localStorage,sessionStorage,crypto:{randomUUID:()=> 'new-account'}};
 const a=inboxHint(win),b=inboxHint({...win,sessionStorage:storage()});
 assert.equal(a.hasStored(),true);assert.equal(a.read(),null);
 a.write(3);assert.equal(a.read().count,3);
 b.write(7);a.invalidate();
 assert.equal(localStorage.getItem(epoch),'new-account');
 assert.equal(a.hasStored(),false);assert.equal(b.read(),null);
 assert.equal(b.epochChanged(epoch),true);assert.equal(b.epochChanged(epoch),false);
 assert.equal(b.epochChanged('unrelated'),false);assert.equal(b.epochChanged(null),true);
});
test('FC Inbox storage fails closed for unreadable epochs and clears local hints on failed writes',()=>{
 const local=storage(),session=storage();
 const win={localStorage:local,sessionStorage:session,crypto:{randomUUID:()=> 'new'}};
 const healthy=inboxHint(win);healthy.write(2);assert.equal(healthy.read().count,2);
 const denied=inboxHint({...win,localStorage:{getItem(){throw Error('blocked')}}});assert.equal(denied.read(),null);
 const blocked=inboxHint({...win,localStorage:{...local,setItem(){throw Error('blocked')}}});
 blocked.invalidate();assert.equal(healthy.read(),null);
 const noWrite=inboxHint({...win,sessionStorage:{...session,setItem(){throw Error('blocked')}}});
 noWrite.write(7);assert.equal(noWrite.read(),null);
});
