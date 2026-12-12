import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditorState,demoKits,previewWarnings} from '../tools/kit-maker-dev/state.mjs';
import {languages,translate} from '../tools/kit-maker-dev/labels.mjs';
import {createKitDevServer} from '../tools/kit-maker-dev/server.mjs';
const club={countryId:'IT',clubId:1,primaryColor:'#245991',secondaryColor:'#B62D3A'};
test('slot drafts isolated, selected reset and discard restore baseline',()=>{
 const s=createEditorState(club);assert.equal(s.current().shirt.primary,'#245991');assert.equal(s.dirty(),false);
 s.change('shirt','primary','#000000');s.select('away');s.change('socks','primary','#808080');
 s.select('home');assert.equal(s.current().shirt.primary,'#000000');s.reset();assert.equal(s.current().shirt.primary,'#245991');assert.equal(s.dirty(),true);
 s.discard();assert.equal(s.dirty(),false);s.select('away');assert.equal(s.current().socks.primary,'#B62D3A');
});
test('Third optional; create/remove/reset and session-only checkpoint',()=>{
 const s=createEditorState(club);s.select('third');assert.equal(s.current(),null);s.createThird();assert.equal(s.dirty(),true);s.reset();assert.equal(s.current(),null);
 s.createThird();s.saveSession();assert.equal(s.dirty(),false);s.removeThird();assert.equal(s.current(),null);s.discard();assert.equal(s.current().shirt.primary,'#245991');
 assert.equal(createEditorState(club).snapshot().third,null);
});
test('validation failure leaves draft unchanged, snapshots detached',()=>{
 const s=createEditorState(club),snapshot=s.snapshot();assert.throws(()=>s.change('shirt','primary','#123456'),RangeError);
 assert.equal(JSON.stringify(s.snapshot()),JSON.stringify(snapshot));snapshot.home.shirt.primary='#000000';assert.equal(s.current().shirt.primary,'#245991');
 assert.throws(()=>s.select('invalid'),RangeError);assert.throws(()=>s.change('shirt','unknown',true),RangeError);
});
test('provisional non-blocking warnings for identical colors',()=>{
 const k=demoKits(club);assert.equal(previewWarnings(k,'third').length,0);
 k.away.shirt.primary=k.home.shirt.primary;k.home.details.color=k.home.shirt.primary;
 const warnings=previewWarnings(k,'home');assert.ok(warnings.includes('similar'));assert.ok(warnings.includes('contrast'));
});
test('five locales cover every editor key used by controls',()=>{
 assert.equal(languages.length,5);
 for(const lang of languages)for(const key of ['notice','home','away','third','goalkeeper','pattern','width','hemColor','outlineColor','create','remove','save','discard','reset','similar','contrast','absent','error'])assert.notEqual(translate(lang,key),key);
});
test('standalone loopback server allows only editor, canonical context and exact assets',async()=>{
 const server=await createKitDevServer();await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  const page=await fetch(origin);assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  const markup=await page.text();assert.ok(!markup.includes('<select'));assert.match(markup,/id="language-host"/);assert.match(markup,/\/tools\/kit-maker-dev\/editor\.mjs/);
  assert.match(markup,/href="\/assets\/landing\.css"/);assert.match(markup,/href="\/assets\/app\.css"/);
  assert.match(markup,/class="app-competition-tab is-active"/);assert.match(markup,/class="preview app-panel"/);assert.match(markup,/class="app-link app-link-primary"/);
  for(const path of ['/assets/landing.css','/assets/app.css']){const response=await fetch(origin+path);assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/text\/css/);}
  const source=await (await fetch(origin+'/tools/kit-maker-dev/editor.mjs')).text();
  for(const token of ["class:'language-trigger'","class:'language-menu'","class:'language-option'","role:'combobox'","role:'listbox'","class:'kit-color-choice'","kitAllowedColors(club)","aria-activedescendant"])assert.ok(source.includes(token),token);
  assert.ok(!source.includes("element('select'"));
  const context=await (await fetch(origin+'/context.json')).json();assert.equal(context.club.countryId,'IT');assert.equal(context.club.clubId,1);
  for(const path of ['/tools/kit-maker-dev/editor.mjs','/tools/kit-maker-dev/state.mjs','/tools/kit-maker-dev/labels.mjs','/assets/kit-renderer.mjs','/assets/kit-geometry.mjs'])assert.equal((await fetch(origin+path)).status,200);
  for(const path of ['/AGENTS.md','/data/clubs.json','/api/players','/tools/kit-maker-dev/server.mjs','/backend/wrangler.toml','/assets/kit-renderer.mjs?x=1'])assert.equal((await fetch(origin+path)).status,404);
  assert.equal((await fetch(origin+'/context.json',{method:'POST'})).status,405);
  const wrong=await import('node:http').then(http=>new Promise((ok,fail)=>{const req=http.get(origin,{headers:{Host:'example.invalid'}},res=>{res.resume();ok(res.statusCode);});req.on('error',fail);}));
  assert.equal(wrong,403);
 }finally{await new Promise(ok=>server.close(ok));}
});
