import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import { request } from 'node:http';
import { runInNewContext } from 'node:vm';
import { createPreviewServer } from '../tools/dev-standings-preview.mjs';
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
test('canonical navigation has no /app prefix and all app routes load with assets', async () => {
  const server=createPreviewServer(); server.listen(0,'127.0.0.1'); await once(server,'listening');
  const get=path=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:server.address().port,path,headers:{host:'127.0.0.1:2000'}},res=>{
      let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body}));
    });req.on('error',reject);req.end();
  });
  try {
    for(const path of ['/dashboard','/calendar','/settings','/admin','/admin/calendar','/admin/players','/admin/contracts','/admin/licenses','/admin/rewards','/admin/economy','/admin/reset','/admin/monitoring','/admin/matches','/admin/kits','/admin/audit','/competitions','/players','/matches','/history','/transfers','/competitions/it-1/fixtures?season=2']) {
      const page=await get(path);assert.equal(page.status,200,path);
      assert.doesNotMatch(page.body,/<a\b[^>]*href=["']\/app(?:\/|["'])/);
      const base=page.body.match(/<base href="([^"]+)"/)?.[1]||path;
      for(const match of page.body.matchAll(/<(?:script|link|img)\b[^>]*(?:src|href)="([^"]+)"/g)) {
        const url=new URL(match[1],new URL(base,'http://127.0.0.1:2000'));
        if(url.origin==='http://127.0.0.1:2000')assert.equal((await get(url.pathname)).status,200,url.pathname);
      }
    }
    // Reject all retired /app aliases through the same canonical DEV HTTP server.
    // Its successful canonical pages are already checked with asset loading above;
    // only these additional canonical routes were unique to the old second test.
    for(const path of ['/app','/app/','/app/index.html','/app/dashboard',
      '/app/calendar/','/app/settings/index.html','/app/competitions',
      '/app/competitions/it-1'])
      assert.equal((await get(path)).status,404,path);
    for(const path of ['/','/competitions/it-1/standings'])
      assert.equal((await get(path)).status,200,path);
    assert.ok(read('index.html').includes('href="/dashboard"'));
    assert.equal(existsSync(new URL('../app/index.html',import.meta.url)),false);
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test('publication aliases map canonical app URLs to the same allowlisted DEV files', async()=>{
  const {publicRequestFile,isAllowlistedPublicPath}=await import('../tools/publication-guard.mjs');
  const config=JSON.parse(read('vercel.json'));
  const tokens=[[':page(dashboard|calendar|settings|admin|competitions|players|matches|transfers)','(?<page>dashboard|calendar|settings|admin|competitions|players|matches|transfers)'],
    [':division((?:it|eng|es|de|fr|pt|nl|br)-[12])','(?<division>(?:it|eng|es|de|fr|pt|nl|br)-[12])'],
    [':file(index.html|manifest.json|compact.json)','(?<file>index.html|manifest.json|compact.json)'],
    [':section(calendar|players|contracts|licenses|rewards|economy|reset|monitoring|matches|kits|audit)','(?<section>calendar|players|contracts|licenses|rewards|economy|reset|monitoring|matches|kits|audit)']];
  const paths=['/dashboard','/calendar','/settings','/admin','/admin/calendar','/admin/players','/admin/contracts','/admin/licenses','/admin/rewards','/admin/economy','/admin/reset','/admin/monitoring','/admin/matches','/admin/kits','/admin/audit','/competitions','/players','/transfers','/competitions/_shared/manifest.json','/competitions/_shared/compact.json',
    ...['it','eng','es','de','fr','pt','nl','br'].flatMap(country=>[1,2].map(tier=>'/competitions/'+country+'-'+tier))];
  for(const path of paths){
    let target;
    for(const rule of config.rewrites){
      let pattern=rule.source;for(const [token,replacement] of tokens)pattern=pattern.replace(token,replacement);
      const match=path.match(new RegExp('^'+pattern+'$'));
      if(match){target=rule.destination.replace(/:(page|division|file|section)/g,(_,name)=>match.groups[name]);break;}
    }
    assert.equal(target?.slice(1),publicRequestFile(path),path);
    assert.ok(isAllowlistedPublicPath(target.slice(1)),path);
  }
});


test('canonical pages and public artifacts have no physical app directory or legacy aliases', async () => {
  const {planPublicFiles,publicRequestFile,isAllowlistedPublicPath}=await import('../tools/publication-guard.mjs');
  assert.equal(existsSync(new URL('../app/',import.meta.url)),false);
  const files=planPublicFiles();
  assert.ok(files.every(path=>!path.startsWith('app/')));
  for(const path of ['/dashboard','/calendar','/settings','/admin','/admin/calendar','/admin/players','/admin/contracts','/competitions','/players','/transfers','/competitions/it-1']) {
    assert.equal(publicRequestFile(path),path.slice(1)+'/index.html');
    assert.ok(isAllowlistedPublicPath(publicRequestFile(path)));
    assert.equal(isAllowlistedPublicPath(publicRequestFile('/app'+path)),false);
  }
  assert.doesNotMatch(read('vercel.json'),/\/app(?:\/|["'])/);
});

test('404 first paint prefers canonical language and ignores legacy storage',()=>{
 const page=read('404.html');
 const script=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match=>match[1]).find(source=>source.includes('dataset.fc404Lang'));
 assert.ok(script);
 const key='football-conductor:language',legacyKey='football-architect:language';
 const run=({saved,legacy,search='',denyRead=false,denyWrite=false}={})=>{
  const stored=new Map(),writes=[],document={documentElement:{dataset:{}},title:''};
  if(saved!==undefined)stored.set(key,saved);
  if(legacy!==undefined)stored.set(legacyKey,legacy);
  const localStorage={
   getItem(name){if(denyRead)throw Error('storage denied');return stored.get(name)??null;},
   setItem(name,value){if(denyWrite)throw Error('storage denied');writes.push(name);stored.set(name,value);},
   removeItem(name){stored.delete(name);}
  };
  runInNewContext(script,{document,localStorage,location:{search},URLSearchParams});
  assert.equal(document.documentElement.dataset.fc404Lang,document.documentElement.lang);
  assert.ok(writes.every(name=>name===key));
  return {document,stored,writes};
 };
 const canonical=run({saved:'de',legacy:'it'});
 assert.equal(canonical.document.documentElement.lang,'de');
 assert.equal(canonical.document.title,'404 · Seite nicht gefunden — Football Conductor');
 assert.deepEqual(canonical.writes,[]);
 const migrated=run({saved:'invalid',legacy:'fr'});
 assert.equal(migrated.document.documentElement.lang,'en');
 assert.equal(migrated.stored.get(key),'invalid');
 assert.equal(migrated.stored.has(legacyKey),true);
 const carried=run({saved:'de',legacy:'fr',search:'?lang=it'});
 assert.equal(carried.document.documentElement.lang,'it');
 assert.equal(carried.stored.get(key),'it');
 assert.equal(carried.stored.has(legacyKey),true);
 assert.equal(run({saved:'es',search:'?lang=invalid'}).document.documentElement.lang,'es');
 assert.equal(run({}).document.documentElement.lang,'en');
 assert.equal(run({denyRead:true}).document.documentElement.lang,'en');
 const denied=run({legacy:'fr',denyWrite:true});
 assert.equal(denied.document.documentElement.lang,'en');
 assert.equal(denied.stored.get(legacyKey),'fr');
 assert.equal(run({search:'?lang=it',denyRead:true,denyWrite:true}).document.documentElement.lang,'it');
});

test('404: localized error is a real HTTP error, with one Dashboard link and no asset masking',async()=>{
 const page=read('404.html');
 const {isAllowlistedPublicPath,planPublicFiles}=await import('../tools/publication-guard.mjs');
 assert.ok(isAllowlistedPublicPath('404.html'));
 assert.ok(planPublicFiles().includes('404.html'));
 assert.match(page,/<aside class="fc-shell-sidebar"/);
 assert.match(page,/<header class="fc-shell-topbar"/);
 assert.deepEqual([...page.matchAll(/<main\b[\s\S]*?<\/main>/g)].flatMap(m=>[...m[0].matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(a=>a[1])),['/dashboard']);
 for(const lang of ['en','de','es','fr','it'])assert.ok(page.includes('data-fc404-locale="'+lang+'"'));
 assert.ok(page.includes('football-conductor:language'));
 assert.ok(!page.includes('football-architect:language'));
 assert.doesNotMatch(page,new RegExp('f'+'a404(?:[-_:]|[A-Z])'));
 assert.doesNotMatch(page.match(/<main\b[\s\S]*?<\/main>/)?.[0]??'',/<select\b|<button\b|data-theme-choice=|fc404-hint|Check the address/i);
 const server=createPreviewServer({devPreview:false});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const get=(path,method='GET',accept='text/html')=>new Promise((resolve,reject)=>{
  const req=request({host:'127.0.0.1',port:server.address().port,path,method,
   headers:{host:'127.0.0.1:2000',accept}},res=>{
   const parts=[];res.on('data',part=>parts.push(part));
   res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts).toString()}));
  });req.on('error',reject);req.end();
 });
 try{
  for(const path of ['/a-missing-page','/a-missing-page?lang=it',
    '/clubs/it/41/overview','/missing-competition-page','/404.html']){
   const result=await get(path);
   assert.equal(result.status,404,path);
   assert.match(result.headers['content-type'],/^text\/html;/,path);
   assert.match(result.body,/href="\/dashboard"/,path);
   assert.equal([...result.body.match(/<main\b[\s\S]*?<\/main>/)?.[0]?.matchAll(/<a\b[^>]*href="([^"]+)"/g)??[]].length,1);
   assert.match(result.body,/<aside class="fc-shell-sidebar"/);
   assert.match(result.body,/<header class="fc-shell-topbar"/);
   assert.equal(result.headers.location,undefined,'no automatic redirect');
  }
  // S0-05: explicit retired competition pages are hard 404s, never standings aliases.
  for(const id of [...['it','eng','es','de','fr','pt','nl','br'].flatMap(c=>[c+'-1',c+'-2']),'int-1','int-2'])
   for(const view of ['overview','teams'])for(const suffix of ['','/','/index.html']){
    const path='/competitions/'+id+'/'+view+suffix;
    for(const query of ['','?season=1&view=standings']){
     const result=await get(path+query);
     assert.equal(result.status,404,path+query);
     assert.equal(result.headers.location,undefined,path+query);
     assert.match(result.headers['content-type'],/^text\/html;/,path);
     assert.match(result.body,/href="\/dashboard"/,path);
    }
    const head=await get(path,'HEAD');assert.equal(head.status,404,path);assert.equal(head.body,'');
   }
  assert.equal((await get('/competitions/it-1/standings')).status,200);
  assert.equal((await get('/clubs/it/1/overview')).status,200);
  const head=await get('/a-missing-page','HEAD');
  assert.equal(head.status,404);assert.equal(head.body,'');
  const asset=await get('/assets/missing.js','GET','*/*');
  assert.equal(asset.status,404);assert.match(asset.headers['content-type'],/^text\/plain/);
  assert.doesNotMatch(asset.body,/<html/);
  const json=await get('/a-missing-page','GET','application/json');
  assert.equal(json.status,404);assert.match(json.headers['content-type'],/^text\/plain/);
  const unsafe=await get('/assets/a%2fb');
  assert.equal(unsafe.status,403);assert.doesNotMatch(unsafe.body,/Page not found/);
  const method=await get('/a-missing-page','POST');
  assert.equal(method.status,405);assert.doesNotMatch(method.body,/Page not found/);
  assert.equal((await get('/dashboard')).status,200);
 }finally{await new Promise(resolve=>server.close(resolve))}
});

test('404 and Dashboard use the same local DEV sidebar additions and link rewriting',async()=>{
 const server=createPreviewServer({devPreview:true,subdomains:true});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const get=path=>new Promise((resolve,reject)=>{
  const req=request({host:'127.0.0.1',port:server.address().port,path,
   headers:{host:'app.localhost:2000',accept:'text/html'}},res=>{
    const parts=[];res.on('data',part=>parts.push(part));
    res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(parts).toString()}));
  });req.on('error',reject);req.end();
 });
 try{
  const dashboard=await get('/dashboard'),missing=await get('/missing-sidebar-example');
  assert.equal(dashboard.status,200);assert.equal(missing.status,404);
  for(const response of [dashboard,missing]){
   assert.match(response.body,/data-me-dev-link/,'DEV section should be present');
   assert.match(response.body,/data-fc-dev-app-origin|fcDevAppOrigin/,'subdomain origin bootstrap');
   assert.match(response.body,/href="http:\/\/app\.localhost:2000\/dashboard"/);
   assert.match(response.body,/href="http:\/\/localhost:2000\/guide"/);
  }
  const aside=body=>body.match(/<aside\b[\s\S]*?<\/aside>/)?.[0]??'';
  const hrefs=body=>[...aside(body).matchAll(/\bhref="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(hrefs(missing.body),hrefs(dashboard.body),'404 and Dashboard navigation links must agree');
  assert.doesNotMatch(aside(missing.body),/id="app-nav-dashboard"[^>]*aria-current="page"/);
 }finally{await new Promise(resolve=>server.close(resolve))}
});

test('Matches sidebar uses the provided traced SVG before hydration',()=>{
 const pages=[
  '404.html','dashboard/index.html','calendar/index.html','history/index.html','clubs/index.html',
  'players/index.html','matches/index.html','matches/_shared/index.html',
  'competitions/it-1/index.html'
 ];
 const expected=read('assets/matches-ball.svg').trim();
 assert.match(expected,/fill-rule="evenodd"/,'Tracing preserves the original panel cutouts');
 assert.match(expected,/width="18" height="18"/,'Matches icon uses the same 18×18 viewport as Players and Clubs');
 assert.match(expected,/viewBox="-48 -48 608 608"/,'Matches ball has optical padding to match neighboring icons');
 assert.equal(Math.round(18*512/608*10)/10,15.2,'Visible ball diameter matches surrounding sidebar glyphs');
 assert.match(expected,/M197,355 314,355/,'Source uses the new solid-panel football design');
 assert.doesNotMatch(expected,/M200,349 L311,349/,'Previous traced artwork must not remain');
 for(const page of pages){
  const html=read(page),start='<a class="fc-shell-link" href="/matches" data-nav01-matches>',end='<span data-nav01="8">Matches</span>';
  const a=html.indexOf(start),b=html.indexOf(end,a);
  assert.ok(a>=0&&b>a,'Missing Matches sidebar icon: '+page);
  const icon=html.slice(a+start.length,b);
  assert.equal(icon,expected,'Sidebar uses the exact same SVG as the source: '+page);
  assert.doesNotMatch(icon,/m12 7-4\.3 3\.2/,'Previous stylized icon must not remain');
 }
 assert.match(read('tools/render-sidebar.mjs'),/assets\/matches-ball\.svg/,'Generator reuses source SVG');
});
