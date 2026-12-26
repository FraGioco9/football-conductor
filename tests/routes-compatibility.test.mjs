import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolveSubpage,competitionSubpage,clubSubpage} from "../assets/subpage-routes.mjs";
import * as routes from "../assets/routes-registry.mjs";
const {countries,competitionViews,clubViews}=routes;
test("A03-02: legacy ROUTE-02 API and identity coverage unchanged",()=>{
 for(const c of countries)for(const tier of [1,2])for(const view of competitionViews){
 const id=c+"-"+tier,path="/competitions/"+id+"/"+view;
 assert.deepEqual(resolveSubpage(path),{kind:"competition",base:"/competitions/"+id,view,canonical:path,redirect:false});
 assert.equal(competitionSubpage(id,view),path);
 }
 for(const c of countries)for(let n=1;n<=40;n++)for(const view of clubViews){
 const path="/clubs/"+c+"/"+n+"/"+view;
 assert.deepEqual(resolveSubpage(path),{kind:"club",base:"/clubs/"+c+"/"+n,view,canonical:path,redirect:false});
 assert.equal(clubSubpage(c,String(n),view),path);
 }
});

test("A03-04B: generated domestic cards retain canonical hrefs",()=>{
 const source=readFileSync(new URL("../competitions/index.html",import.meta.url),"utf8");
 for(const c of countries)for(const tier of [1,2]){
  const id=c+"-"+tier;
  assert.ok(source.includes('href="'+routes.buildRoute({kind:"competition",id,view:"standings"})+'?season=1"'),id);
 }
});

import {readdirSync} from 'node:fs';
test('A03-04D: generated route bootstrap loads once before every deferred consumer',()=>{
 const expected=['calendar/index.html','players/index.html','clubs/index.html','clubs/_shared/index.html','competitions/index.html','competitions/_shared/index.html',...readdirSync(new URL('../competitions/',import.meta.url)).filter(p=>/^(?:(?:it|eng|es|de|fr|pt|nl|br)-[12]|int-[12])$/.test(p)).map(p=>'competitions/'+p+'/index.html')];
 assert.equal(expected.length,24);
 for(const path of expected){
  const html=readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const deferred=[...html.matchAll(/<script\b[^>]*\bdefer\b[^>]*>/g)].map(m=>m[0]);
  assert.equal(deferred[0],'<script src="/assets/routes-registry.js" defer>',path);
  assert.equal(html.split('src="/assets/routes-registry.js"').length-1,1,path);
 }
 for(const path of ['dashboard/index.html','settings/index.html'])assert.ok(!readFileSync(new URL('../'+path,import.meta.url),'utf8').includes('/assets/routes-registry.js'),path);
});

test('#858 user profile handles are separate from footballer IDs and private account paths',()=>{
 assert.equal(routes.buildRoute({kind:'user-profile',id:'Agent01'}),'/profile/Agent01');
 assert.equal(routes.parseRoute('/profile/Agent01/').canonical,'/profile/Agent01');
 for(const path of ['/profile/ab','/profile/Agent%30','/profile/a/b','/profile/Agent-01'])assert.equal(routes.parseRoute(path),null);
 assert.equal(routes.parseRoute('/players/42').kind,'player');
 assert.throws(()=>routes.buildRoute({kind:'user-profile',id:'../account'}));
});
