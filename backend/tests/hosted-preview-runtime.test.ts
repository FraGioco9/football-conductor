import {it,expect} from 'vitest';
import preview,{type PreviewEnv} from '../src/preview.ts';
const origin='https://app.preview.footballconductor.com';
const seen:Request[]=[];
const config:PreviewEnv={PLAYER_MODE:'preview',PLAYER_ORIGIN:origin,PLAYER_TRUSTED_SOURCE:'cloudflare',ASSETS:{fetch:async(input)=>{const request=new Request(input);seen.push(request);return new Response('<!doctype html><title>Fixture</title>',{headers:{'Content-Type':'text/html','Set-Cookie':'unsafe=1','Cache-Control':'public'}})}}};
const call=(path:string,options:RequestInit={},configuration=config)=>preview.fetch(new Request(origin+path,options),configuration);
it('match navigation returns the neutral shell before any D1 read',async()=>{
 let poolReads=0;
 // A pending pool query would block HTML navigation if it were awaited.
 const blockedDB={prepare:()=>{poolReads++;return {first:()=>new Promise(()=>{})}}};
 const template='<!doctype html><html><head><title>Match</title></head><body><section data-match-detail data-match-load="loading"></section></body></html>';
 const fetched:string[]=[];
 const env:PreviewEnv={...config,DB:blockedDB as unknown as PreviewEnv['DB'],ASSETS:{fetch:async input=>{
  fetched.push(new URL(new Request(input).url).pathname);
  return new Response(template,{headers:{'Content-Type':'text/html','Set-Cookie':'should-not-forward=1'}});
 }}};
 const response=await call('/matches/123',{},env);
 expect(response.status).toBe(200);
 expect(fetched).toEqual(['/matches/_shared/index.html']);
 expect(await response.text()).toBe(template);
 expect(response.headers.get('set-cookie')).toBeNull();
 expect(response.headers.get('cache-control')).toContain('no-store');
 expect(poolReads).toBe(0);
});
it('routes canonical pages to shared physical HTML without forwarding credentials, tokens or source headers',async()=>{
 for(const [path,file] of [['/account/login?token=secret','/account/login/index.html'],['/competitions/it-1/fixtures?season=2','/competitions/it-1/index.html'],['/competitions/int-1/rules','/competitions/int-1/index.html'],['/clubs/it/3/fixtures?season=2','/clubs/_shared/index.html'],['/clubs/it/3/roster?view=stats&competition=international','/clubs/_shared/index.html'],['/clubs/it/3/roster?view=attributes&group=mental','/clubs/_shared/index.html'],['/calendar?season=1&calendarView=week','/calendar/index.html'],['/players/44','/players/_shared/index.html'],['/players/44?view=info','/players/_shared/index.html']]){
  const r=await call(path,{headers:{Cookie:'private=secret',Authorization:'secret','CF-Connecting-IP':'192.0.2.1','X-CSRF-Token':'secret'}});expect(r.status).toBe(200);
  const asset=seen.at(-1)!;expect(new URL(asset.url).pathname).toBe(file);expect(new URL(asset.url).search).toBe('');
  for(const key of ['cookie','authorization','cf-connecting-ip','x-csrf-token'])expect(asset.headers.get(key)).toBeNull();
  expect(r.headers.get('set-cookie')).toBeNull();expect(r.headers.get('cache-control')).toContain('no-store');expect(r.headers.get('referrer-policy')).toBe('no-referrer');
 }
});
it('emits only configured canonical build provenance on static and fallback responses',async()=>{
 const sha='a'.repeat(40);
 for(const configured of [sha,undefined,'bad-sha']){
  const env:PreviewEnv={...config,PREVIEW_SOURCE_SHA:configured,ASSETS:{fetch:async input=>{
   const request=new Request(input);seen.push(request);
   const path=new URL(request.url).pathname;
   return new Response('fixture',{status:path==='/missing/index.html'?404:200,headers:{
    'Content-Type':'text/html','X-FC-Source-SHA':'b'.repeat(40),'X-FA-Source-SHA':'c'.repeat(40),'X-Future-Source-SHA':'f'.repeat(40)
   }});
  }}};
  for(const [path,status] of [['/account/login',200],['/missing',404]] as const)for(const method of ['GET','HEAD']){
   const response=await call(path,{method,headers:{'X-FC-Source-SHA':'d'.repeat(40),'X-FA-Source-SHA':'e'.repeat(40)}},env);
   expect(response.status).toBe(status);
   expect(response.headers.get('X-FC-Source-SHA')).toBe(configured===sha?sha:null);
   expect(response.headers.get('X-FA-Source-SHA')).toBeNull();
    expect(response.headers.get('X-Future-Source-SHA')).toBeNull();
   expect(seen.at(-1)?.headers.get('X-FC-Source-SHA')).toBeNull();
   expect(seen.at(-1)?.headers.get('X-FA-Source-SHA')).toBeNull();
   if(method==='HEAD')expect(await response.text()).toBe('');
  }
 }
});
it('canonical redirects preserve approved season/query state and remove legacy view/matchday aliases',async()=>{
 for(const [path,target] of [['/account/login/','/account/login'],['/account/register/index.html?lang=it','/account/register?lang=it'],['/competitions/it-1?view=history&season=2&matchday=7','/competitions/it-1/history?season=2'],['/clubs/it/3?view=history&season=2&matchday=7','/clubs/it/3/history'],['/competitions/int-1','/competitions/int-1/standings'],['/competitions/it-1/fixtures/?season=2','/competitions/it-1/fixtures?season=2'],['/players/44/','/players/44'],['/players/44/index.html','/players/44']]){
  const r=await call(path);expect(r.status).toBe(308);expect(r.headers.get('location')).toBe(target);
 }
});
it('S0-05: retired competition Overview and Teams paths return the real 404 without redirects',async()=>{
 const lookedUp:string[]=[];
 const env:PreviewEnv={...config,ASSETS:{fetch:async input=>{
  const path=new URL(new Request(input).url).pathname;lookedUp.push(path);
  return new Response(path==='/404.html'?'<!doctype html><a href="/dashboard">Go to Dashboard</a>':'unexpected competition shell',{status:200,headers:{'Content-Type':'text/html'}});
 }}};
 for(const id of [...['it','eng','es','de','fr','pt','nl','br'].flatMap(c=>[c+'-1',c+'-2']),'int-1','int-2'])
  for(const view of ['overview','teams'])for(const suffix of ['','/','/index.html']){
   const path='/competitions/'+id+'/'+view+suffix+'?season=1&view=standings';
   const page=await call(path,{headers:{Accept:'text/html'}},env);
   expect(page.status,path).toBe(404);expect(page.headers.get('location'),path).toBeNull();
   expect(await page.text()).toContain('href="/dashboard"');expect(lookedUp.at(-1)).toBe('/404.html');
   const head=await call(path,{method:'HEAD',headers:{Accept:'text/html'}},env);
   expect(head.status,path).toBe(404);expect(await head.text()).toBe('');
  }
 const before=lookedUp.length;expect((await call('/competitions/it-1/overview',{headers:{Accept:'application/json'}},env)).status).toBe(404);expect(lookedUp.length).toBe(before);
 const root=await call('/competitions/it-1?season=1');expect(root.status).toBe(308);expect(root.headers.get('location')).toBe('/competitions/it-1/standings?season=1');
});
it('API requests never fall through to assets, even for browser navigation',async()=>{
 const before=seen.length;const r=await call('/api/account/session',{headers:{'Sec-Fetch-Mode':'navigate'}});expect(r.status).toBe(503);expect(seen.length).toBe(before);
 expect((await call('/api/unknown')).status).toBe(503);expect(seen.length).toBe(before);
});
it('rejects unsafe paths, non-Preview host/config and writes; supports HEAD without an HTML body',async()=>{
 expect((await call('/assets/%2e%2e/backend')).status).toBe(404); // Request normalizes encoded dot segments before dispatch.
 for(const path of ['//evil.invalid','/assets/a%2fb'])expect((await call(path)).status).toBe(403);
 expect((await call('/account/login',{method:'POST'})).status).toBe(405);
 expect((await call('/account/login',{}, {...config,PLAYER_MODE:'production'})).status).toBe(503);
 expect((await call('/account/login',{}, {...config,PLAYER_ORIGIN:'https://other.invalid'})).status).toBe(503);
 expect(await (await call('/account/login',{method:'HEAD'})).text()).toBe('');
});

it('404: real HTML only for missing documents and HEAD, never for assets or APIs',async()=>{
 const lookedUp:string[]=[];
 const env:PreviewEnv={...config,ASSETS:{fetch:async input=>{
  const path=new URL(new Request(input).url).pathname;
  lookedUp.push(path);
  if(path==='/404.html')return new Response('<!doctype html><a href="/dashboard">Go to Dashboard</a>',
   {status:200,headers:{'Content-Type':'text/html','Set-Cookie':'untrusted=1'}});
  return new Response('Not Found',{status:404,headers:{'Content-Type':'text/plain'}});
 }}};
 const page=await call('/does-not-exist?lang=it',{headers:{Accept:'text/html'}},env);
 expect(page.status).toBe(404);
 expect(page.headers.get('content-type')).toContain('text/html');
 expect(page.headers.get('cache-control')).toContain('no-store');
 expect(page.headers.get('set-cookie')).toBeNull();
 expect(page.headers.get('location')).toBeNull();
 expect(await page.text()).toContain('href="/dashboard"');
 expect(lookedUp.slice(-2)).toEqual(['/does-not-exist/index.html','/404.html']);
 const head=await call('/does-not-exist',{method:'HEAD',headers:{Accept:'text/html'}},env);
 expect(head.status).toBe(404);expect(await head.text()).toBe('');
 expect(lookedUp.slice(-2)).toEqual(['/does-not-exist/index.html','/404.html']);
 const direct=await call('/404.html',{headers:{Accept:'text/html'}},env);
 expect(direct.status).toBe(404);
 expect(await direct.text()).toContain('href="/dashboard"');
 const asset=await call('/assets/missing.js',{headers:{Accept:'*/*'}},env);
 expect(asset.status).toBe(404);
 expect(asset.headers.get('content-type')).toContain('text/plain');
 expect(await asset.text()).toBe('Not Found');
 expect(lookedUp.at(-1)).toBe('/assets/missing.js');
 const json=await call('/does-not-exist',{headers:{Accept:'application/json'}},env);
 expect(json.status).toBe(404);expect(json.headers.get('content-type')).toContain('text/plain');
 expect(lookedUp.at(-1)).toBe('/does-not-exist/index.html');
 expect((await call('/assets/a%2fb',{headers:{Accept:'text/html'}},env)).status).toBe(403);
 expect((await call('/does-not-exist',{method:'POST'},env)).status).toBe(405);
});

it('#858 hosted Preview resolves a profile to the neutral public shell',async()=>{
 const lookedUp:string[]=[];
 const env:PreviewEnv={...config,ASSETS:{fetch:async input=>{lookedUp.push(new URL(new Request(input).url).pathname);return new Response('<!doctype html><title>Profile</title>',{headers:{'Content-Type':'text/html'}})}}};
 const result=await call('/profile/Agent01',{},env);
 expect(result.status).toBe(200);expect(lookedUp).toEqual(['/profile/_shared/index.html']);
 expect(result.headers.get('x-robots-tag')).toMatch(/noindex/);
});

it('custom Preview keeps a single configured origin and rejects cross-host requests',async()=>{
 const custom='https://app.preview.footballconductor.com',env={...config,PLAYER_ORIGIN:custom};
 expect((await preview.fetch(new Request(custom+'/account/login'),env)).status).toBe(200);
 expect((await preview.fetch(new Request(custom+'/account/login/'),env)).headers.get('location')).toBe('/account/login');
 for(const host of ['https://preview.football-architect.workers.dev','https://app.footballconductor.com',custom+'.evil.invalid']){
  expect((await preview.fetch(new Request(host+'/account/login'),env)).status).toBe(503);
  expect((await preview.fetch(new Request(host+'/api/account/session',{method:'POST'}),env)).status).toBe(503);
 }
});
it('retention cron accepts only the approved app origin and the dev-preview pool',async()=>{
 for(const approved of ['https://app.preview.footballconductor.com']){
  let writes=0;
  const db={prepare:(sql:string)=>sql.includes('SELECT pool')?{first:async()=>({pool:'dev-preview'})}:{bind:()=>({run:async()=>{writes++;return {meta:{changes:0}}}})},batch:async()=>[]};
  const env={...config,PLAYER_ORIGIN:approved,DB:db as unknown as PreviewEnv['DB']};
  await preview.scheduled({cron:'15 * * * *'},env);
  expect(writes).toBe(1);
  for(const bad of ['https://preview.football-architect.workers.dev','https://preview.footballconductor.com','https://app.footballconductor.com',approved+'.evil.invalid',approved+'/']){
   await expect(preview.scheduled({cron:'15 * * * *'},{...env,PLAYER_ORIGIN:bad})).rejects.toThrow('preview_retention_unavailable');
  }
  await expect(preview.scheduled({cron:'* * * * *'},env)).rejects.toThrow('preview_retention_unavailable');
  await expect(preview.scheduled({cron:'15 * * * *'},{...env,PLAYER_MODE:'production'})).rejects.toThrow('preview_retention_unavailable');
  expect(writes).toBe(1);
 }
});

it('split Preview isolates the public site from application and API authority',async()=>{
 const app='https://app.preview.footballconductor.com',site='https://preview.footballconductor.com',env={...config,PLAYER_ORIGIN:app};
 const request=(origin:string,path:string,options:RequestInit={})=>preview.fetch(new Request(origin+path,options),env);
 for(const path of ['/','/guide','/assets/landing.css','/favicon.svg']){
  const r=await request(site,path,{headers:{Cookie:'private=secret',Authorization:'secret'}});
  expect(r.status).toBe(200);expect(seen.at(-1)?.headers.get('cookie')).toBeNull();expect(seen.at(-1)?.headers.get('authorization')).toBeNull();
 }
 const before=seen.length;
 for(const method of ['GET','HEAD','POST','OPTIONS'])expect((await request(site,'/api/account/session',{method})).status).toBe(404);
 expect((await request(site,'/account/login',{method:'POST'})).status).toBe(405);
 expect((await request(site,'/backend/wrangler.toml')).status).toBe(404);
 expect((await request(site,'/unknown')).status).toBe(404);
 expect((await request(site,'/players/44?token=secret')).headers.get('location')).toBe(app+'/players/44');
 expect((await request(site,'/account/verify-email?token=secret')).headers.get('location')).toBe(app+'/account/verify-email');
 expect((await request(app,'/?lang=it')).headers.get('location')).toBe(app+'/dashboard?lang=it');
 expect((await request(app,'/guide?lang=it')).headers.get('location')).toBe(site+'/guide?lang=it');
 expect(seen.length).toBe(before);
 expect((await request(app,'/account/login')).status).toBe(200);
 expect((await request('https://app.preview.footballconductor.com.evil.invalid','/')).status).toBe(503);
 expect((await request('https://app.footballconductor.com','/')).status).toBe(503);
 expect((await request(site,'//evil.invalid')).status).toBe(403);
});

it('rejects legacy and arbitrary configured origins even when the request matches them',async()=>{
 for(const legacy of ['https://preview.football-architect.workers.dev','https://football-architect-preview.example.workers.dev','https://preview.footballconductor.com','https://app.footballconductor.com']){
  const env={...config,PLAYER_ORIGIN:legacy};
  expect((await preview.fetch(new Request(legacy+'/account/login'),env)).status).toBe(503);
  expect((await preview.fetch(new Request(legacy+'/api/account/session'),env)).status).toBe(503);
 }
});

it('rejects both retired and canonical private DEV paths before touching the hosted asset binding',async()=>{
 const before=seen.length;
 for(const prefix of ['/__fa_dev__','/__fc_dev__'])for(const suffix of ['', '/','/debug-settings.mjs','/artifact-manifest.json','/unknown.html'])for(const method of ['GET','HEAD']){
  const response=await call(prefix+suffix,{method,headers:{Accept:'text/html'}});
  expect(response.status).toBe(404);
 }
 expect(seen.length).toBe(before);
});

it('C03-R: denies both private LAB namespaces and the local LAB document on both hosted origins before any asset lookup for guests',async()=>{
 const before=seen.length;
 const prefixes=['/__fa_match_engine__','/__fc_match_engine__','/dev/match-engine','/dev/kit-editor','/dev/photo-review','/__fc_kit_editor__','/__fc_photo_review__','/__preview_admin_internal__'];
 for(const host of [origin,'https://preview.footballconductor.com'])
  for(const prefix of prefixes)
   for(const suffix of ['', '/', '/index.html','/core.mjs','/rapier.es.js','/unknown.html'])
    for(const method of ['GET','HEAD']){
     const path=prefix+suffix+'?source=lab';
     const response=await preview.fetch(new Request(host+path,{method,headers:{Accept:'text/html'}}),config);
     expect(response.status,method+' '+host+path).toBe(404);
     expect(response.headers.get('location')).toBeNull();
     expect(response.headers.get('content-type')).toContain('application/json');
     if(method==='GET')expect(await response.json()).toEqual({error:{code:'not_found'}});
     expect(seen.length).toBe(before);
    }
});

it('DEV-PREVIEW-01: enables Match Engine, Kit Editor, Photo Review and Debug Settings strictly for authenticated Admins on app.preview',async()=>{
 const {env:workerEnv}=await import('cloudflare:workers');
 const {applyD1Migrations}=await import('cloudflare:test');
 const {clearTestWorld}=await import('./fixtures/test-world.ts');
 const {seedUnifiedAdminHttp}=await import('./fixtures/unified-admin-http.ts');
 const {digestOpaqueToken}=await import('../src/session-tokens.ts');
 const {playerCsrfFor}=await import('../src/player-auth.ts');
 const db=(workerEnv as any).DB;
 await applyD1Migrations(db,(workerEnv as any).TEST_MIGRATIONS);
 await clearTestWorld(db);
 const now=Math.floor(Date.now()/1000);
 await db.prepare("INSERT OR IGNORE INTO account_environment_pool(id,pool,initialized_at) VALUES(1,'dev-preview',?)").bind(now).run();
 const adminToken='a'.repeat(64),playerToken='b'.repeat(64);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)')
  .bind('preview-admin-1','preview-admin@example.invalid','fixture-no-login',now-100).run();
 await seedUnifiedAdminHttp(db,'preview-admin-1','preview-admin@example.invalid',now,adminToken);
 const regularId='preview-player-1',regularCsrf=await playerCsrfFor(playerToken);
 await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .bind(regularId,'player@example.invalid','fixture-no-login',1,now-100,'active',now-100,now-100).run();
 await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)')
  .bind(await digestOpaqueToken(playerToken),regularId,1,await digestOpaqueToken(regularCsrf),now-100,now-10,now+3600).run();

 const appShell='<!doctype html><html><head><title>Dashboard</title></head><body><aside class="fc-shell-sidebar"><nav class="fc-shell-nav"><section class="fc-shell-nav-group fc-shell-nav-secondary"></section></nav></aside></body></html>';
 const internalAssets:Record<string,[string,string]>={
  '/__preview_admin_internal__/dev/match-engine/index.html':['<!doctype html><title>Match Engine</title>','text/html; charset=utf-8'],
  '/__preview_admin_internal__/dev/kit-editor/index.html':['<!doctype html><title>Kit Editor</title>','text/html; charset=utf-8'],
  '/__preview_admin_internal__/dev/photo-review/index.html':['<!doctype html><title>Photo Review</title>','text/html; charset=utf-8'],
  '/__preview_admin_internal__/__fc_dev__/debug-settings.mjs':['import "./standings-client.mjs";','text/javascript; charset=utf-8'],
  '/__preview_admin_internal__/__fc_match_engine__/rapier.es.js':['export default {};','text/javascript; charset=utf-8'],
  '/__preview_admin_internal__/__fc_kit_editor__/editor.mjs':['export {};','text/javascript; charset=utf-8'],
  '/__preview_admin_internal__/__fc_photo_review__/photo-review/review.mjs':['export {};','text/javascript; charset=utf-8']
 };
 const fetched:string[]=[];
 const env:PreviewEnv={
  ...config,DB:db,PORTRAITS:(workerEnv as any).PORTRAITS,
  ASSETS:{fetch:async input=>{
   const p=new URL(new Request(input).url).pathname;
   fetched.push(p);
   if(Object.hasOwn(internalAssets,p)){
    const [body,type]=internalAssets[p]!;
    return new Response(body,{status:200,headers:{'Content-Type':type}});
   }
   if(p==='/dashboard/index.html'||p==='/matches/_shared/index.html'||p==='/404.html')
    return new Response(appShell,{status:200,headers:{'Content-Type':'text/html; charset=utf-8'}});
   return new Response('Not Found',{status:404,headers:{'Content-Type':'text/plain'}});
  }}
 };
 const adminHeaders={Cookie:'__Host-fc_player='+adminToken,'CF-Connecting-IP':'192.0.2.10'};
 const playerHeaders={Cookie:'__Host-fc_player='+playerToken,'CF-Connecting-IP':'192.0.2.10'};
 const guestHeaders={'CF-Connecting-IP':'192.0.2.10'};

 // 1. Non-admin player and guest are blocked from all DEV tool routes and receive unmodified HTML.
 for(const headers of [guestHeaders,playerHeaders]){
  const before=fetched.length;
  for(const path of ['/dev/match-engine','/dev/kit-editor','/dev/photo-review','/__fc_dev__/debug-settings.mjs','/__fc_match_engine__/rapier.es.js','/__fc_kit_editor__/editor.mjs','/__fc_photo_review__/photo-review/review.mjs','/__preview_admin_internal__/dev/match-engine/index.html']){
   const r=await preview.fetch(new Request(origin+path,{headers}),env);
   expect(r.status,path).toBe(404);
  }
  expect(fetched.length).toBe(before);
  const dash=await preview.fetch(new Request(origin+'/dashboard',{headers}),env);
  expect(dash.status).toBe(200);
  const dashHtml=await dash.text();
  expect(dashHtml).toBe(appShell);
  expect(dashHtml).not.toContain('__fc_dev__');
  expect(dashHtml).not.toContain('/dev/match-engine');
  expect(dashHtml).not.toContain('/dev/kit-editor');
  expect(dashHtml).not.toContain('/dev/photo-review');
 }

 // 2. Authenticated Admin receives all 4 DEV tools and enhanced HTML with Development sidebar + Debug Settings.
 for(const [path,expectedCsp] of [
  ['/dev/match-engine',/wasm-unsafe-eval/],
  ['/dev/kit-editor',/worker-src 'self'/],
  ['/dev/photo-review',/worker-src 'self'/],
  ['/__fc_dev__/debug-settings.mjs',null],
  ['/__fc_match_engine__/rapier.es.js',/wasm-unsafe-eval/],
  ['/__fc_kit_editor__/editor.mjs',/worker-src 'self'/],
  ['/__fc_photo_review__/photo-review/review.mjs',/worker-src 'self'/]
 ] as const){
  const r=await preview.fetch(new Request(origin+path,{headers:adminHeaders}),env);
  expect(r.status,path).toBe(200);
  expect(r.headers.get('cache-control')).toContain('private, no-store');
  expect(r.headers.get('vary')).toBe('Cookie');
  if(expectedCsp)expect(r.headers.get('content-security-policy')).toMatch(expectedCsp);
 }
 // Direct internal asset prefix is never reachable, even for Admins.
 expect((await preview.fetch(new Request(origin+'/__preview_admin_internal__/dev/match-engine/index.html',{headers:adminHeaders}),env)).status).toBe(404);
 // Retired __fa_* namespaces stay 404 even for Admins.
 expect((await preview.fetch(new Request(origin+'/__fa_dev__/debug-settings.mjs',{headers:adminHeaders}),env)).status).toBe(404);
 // Public host never exposes DEV tools even with an Admin cookie.
 for(const path of ['/dev/match-engine','/dev/kit-editor','/dev/photo-review','/__fc_dev__/debug-settings.mjs','/api/dev/match-players']){
  expect((await preview.fetch(new Request('https://preview.footballconductor.com'+path,{headers:adminHeaders}),env)).status,path).toBe(404);
 }
 // Dashboard and Match HTML include Development sidebar and Debug Settings for Admin.
 const adminDash=await preview.fetch(new Request(origin+'/dashboard',{headers:adminHeaders}),env);
 expect(adminDash.status).toBe(200);
 expect(adminDash.headers.get('vary')).toBe('Cookie');
 const adminDashHtml=await adminDash.text();
 expect(adminDashHtml).toContain('href="/dev/match-engine"');
 expect(adminDashHtml).toContain('href="/dev/kit-editor"');
 expect(adminDashHtml).toContain('href="/dev/photo-review"');
 expect(adminDashHtml).toContain('/__fc_dev__/debug-settings.mjs');
 expect(adminDashHtml).toContain('/__fc_dev__/navigation-preview.js');

 const adminMatch=await preview.fetch(new Request(origin+'/matches/123',{headers:adminHeaders}),env);
 expect(adminMatch.status).toBe(200);
 const adminMatchHtml=await adminMatch.text();
 expect(adminMatchHtml).toContain('fetch("/api/dev/match-players",{credentials:"same-origin"');

 // 3. /api/dev/match-players on Preview requires Admin (401 guest, 403 non-admin, 200 Admin).
 expect((await preview.fetch(new Request(origin+'/api/dev/match-players',{headers:guestHeaders}),env)).status).toBe(401);
 expect((await preview.fetch(new Request(origin+'/api/dev/match-players',{headers:playerHeaders}),env)).status).toBe(403);
 const adminRoster=await preview.fetch(new Request(origin+'/api/dev/match-players',{headers:adminHeaders}),env);
 expect(adminRoster.status).toBe(200);
 expect(adminRoster.headers.get('cache-control')).toContain('private, no-store');
 expect(adminRoster.headers.get('vary')).toBe('Cookie');
});
