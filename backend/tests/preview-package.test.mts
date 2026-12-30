import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,copyFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readD1Migrations} from '@cloudflare/vitest-plugin';
import {createHash} from 'node:crypto';
import {preparePreview,verifyPreviewPackage,validatePreviewTarget,patchWranglerReadmeGenerator} from '../tools/prepare-preview.mts';
const repository=fileURLToPath(new URL('../../',import.meta.url));
const target={accountId:'1'.repeat(32),databaseId:'11111111-1111-4111-8111-111111111111',origin:'https://app.preview.footballconductor.com'};
test('Preview target rejects Production/arbitrary origins, local UUIDs and incomplete provenance',()=>{
 assert.doesNotThrow(()=>validatePreviewTarget({...target,sourceSha:'a'.repeat(40)}));
 assert.throws(()=>validatePreviewTarget({...target,origin:'https://preview.football-architect.workers.dev',sourceSha:'a'.repeat(40)}));
 for(const origin of ['https://footballconductor.com','https://app.footballconductor.com','https://preview.footballconductor.com',target.origin+'.evil.invalid',target.origin+':444'])assert.throws(()=>validatePreviewTarget({...target,origin,sourceSha:'a'.repeat(40)}));
 assert.throws(()=>validatePreviewTarget({...target,origin:'https://football-architect-preview.football-architect.workers.dev',sourceSha:'a'.repeat(40)}));
 assert.throws(()=>validatePreviewTarget({...target,origin:'https://football-architect-preview.giocolifrancesco.workers.dev',sourceSha:'a'.repeat(40)}));
 for(const extra of [{origin:'https://preview.football-architect.workers.dev.evil.invalid'},{origin:'https://production.example.com'},{origin:target.origin+'/'},{origin:'http://football-architect-preview.example.workers.dev'},{origin:'https://user:pass@football-architect-preview.example.workers.dev'},{databaseId:'00000000-0000-4000-8000-000000000001'},{accountId:'bad'},{sourceSha:'HEAD'}])assert.throws(()=>validatePreviewTarget({...target,sourceSha:'a'.repeat(40),...extra}));
});
test('pinned README generator patch is scoped, deterministic and fail closed',()=>{
 const sourceSha='a'.repeat(40);
 const sample='const another = new Date().toISOString();\nconst readme = `This folder contains the built output assets for the worker "${name}" generated at ${(/* @__PURE__ */ new Date()).toISOString()}.`;';
 const expected='const another = new Date().toISOString();\nconst readme = `This folder contains the built output assets for the worker "${name}" from source commit '+sourceSha+'.`;';
 assert.equal(patchWranglerReadmeGenerator(sample,sourceSha),expected);
 assert.throws(()=>patchWranglerReadmeGenerator(sample+sample,sourceSha),/exactly one/);
 assert.throws(()=>patchWranglerReadmeGenerator('const unrelated = new Date().toISOString();',sourceSha),/exactly one/);
 assert.throws(()=>patchWranglerReadmeGenerator(sample,'HEAD'),/SHA/);
});
test('offline exact-snapshot preparation compiles a standalone guarded package and detects tampering',{timeout:180000},async()=>{
 const temp=await mkdtemp(join(tmpdir(),'fc-preview-package-')),source=join(temp,'source'),output=join(temp,'package');
 const git=(...args:string[])=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 try{
  await mkdir(source);const archive=join(temp,'source.tar');execFileSync('git',['archive','HEAD','--format=tar','--output',archive],{cwd:repository});execFileSync('tar',['-xf',archive,'-C',source]);
  // Include the current patch for pre-commit RED/GREEN runs; final CI source is
  // already the exact checked-out commit. Nothing changes the real checkout.
  for(const path of ['backend/src/preview.ts','backend/src/preview-admin-html.ts','backend/src/preview-routes.d.ts','backend/src/http-admin.ts','backend/src/index.ts','backend/src/api-route-inventory.mjs','tools/dev-standings-preview.mjs','match-engine/src/sidebar-shell.mjs','assets/account-ui.js','assets/app.js','assets/landing.js'])await copyFile(join(repository,path),join(source,path));
  git('init','-q');git('add','.');git('-c','user.name=Local QA','-c','user.email=qa@example.invalid','commit','-qm','Disposable Preview package fixture');
  const sourceSha=git('rev-parse','HEAD').trim();
  const manifest=await preparePreview({...target,repository:source,sourceSha,output});
  assert.equal(await readFile(join(output,'bundle/README.md'),'utf8'),'This folder contains the built output assets for the worker "preview" from source commit '+sourceSha+'.');
  assert.ok(manifest.files.some(x=>x.path==='bundle/README.md'));
  assert.equal(manifest.sourceSha,sourceSha);assert.ok(manifest.files.some(x=>x.path==='assets/account/login/index.html'));assert.ok(manifest.files.some(x=>/^bundle\/.*\.wasm$/.test(x.path)));
  const config=JSON.parse(await readFile(join(output,'wrangler.json'),'utf8'));assert.equal(config.name,'preview');assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);assert.deepEqual(config.triggers?.crons,['15 * * * *']);assert.equal(config.vars.PLAYER_MODE,'preview');assert.equal(config.vars.PLAYER_ORIGIN,target.origin);assert.equal(config.assets.run_worker_first,true);assert.equal(config.assets.html_handling,'none');assert.equal(config.no_bundle,true);assert.equal(config.d1_databases[0].database_id,target.databaseId);assert.equal(config.d1_databases[0].database_name,'football-conductor-dev');
  for(const path of manifest.files.map(x=>x.path))assert.doesNotMatch(path,/^assets\/(?:backend|tools|tests|\.git|\.wrangler|__f[ac]_(?:dev|match_engine|kit_editor|photo_review)__|dev\/(?:match-engine|kit-editor|photo-review))(?:\/|$)/);
  for(const requiredAdminAsset of [
   'assets/__preview_admin_internal__/dev/match-engine/index.html',
   'assets/__preview_admin_internal__/dev/kit-editor/index.html',
   'assets/__preview_admin_internal__/dev/photo-review/index.html',
   'assets/__preview_admin_internal__/__fc_dev__/debug-settings.mjs',
   'assets/__preview_admin_internal__/__fc_dev__/dev-standings-preview-data.mjs',
   'assets/__preview_admin_internal__/__fc_match_engine__/rapier.es.js',
   'assets/__preview_admin_internal__/__fc_kit_editor__/editor.mjs',
   'assets/__preview_admin_internal__/__fc_photo_review__/photo-review/review.mjs',
   'assets/__preview_admin_internal__/__fc_photo_review__/photo-review/lossless-webp.mjs',
   'assets/__preview_admin_internal__/__fc_photo_review__/photo-review/vendor/webp-encoder.mjs',
   'assets/__preview_admin_internal__/__fc_photo_review__/photo-review/vendor/webp-encoder.wasm'
  ])assert.ok(manifest.files.some(x=>x.path===requiredAdminAsset),'missing '+requiredAdminAsset);
  assert.equal(await readFile(join(output,'assets/account/login/index.html'),'utf8'),await readFile(join(source,'account/login/index.html'),'utf8'));
  assert.doesNotMatch(await readFile(join(output,config.main),'utf8'),/synthetic-operator-password|fixture@example\.invalid|season-one-review-candidate/);
  assert.deepEqual(await verifyPreviewPackage(output),manifest);
  const wrangler=fileURLToPath(new URL('../bin/wrangler.js',import.meta.resolve('wrangler')));
  execFileSync(process.execPath,[wrangler,'deploy','--dry-run','--no-autoconfig','--config',join(output,'wrangler.json'),'--outdir',join(temp,'standalone-check')],{cwd:temp,env:{...process.env,WRANGLER_SEND_METRICS:'false',CI:'true'},stdio:'pipe',timeout:30000});
  assert.deepEqual(await verifyPreviewPackage(output),manifest);
  const runtime=new Miniflare(convertV4MiniflareOptions({modules:manifest.files.filter(x=>x.path===config.main.replace('./','')||x.path.startsWith('bundle/')&&x.path.endsWith('.wasm')).sort((a,b)=>a.path.endsWith('.js')?-1:1).map(x=>({type:x.path.endsWith('.wasm')?'CompiledWasm' as const:'ESModule' as const,path:join(output,x.path)})),modulesRoot:join(output,'bundle'),compatibilityDate:config.compatibility_date,bindings:config.vars,d1Databases:{DB:target.databaseId},r2Buckets:{PORTRAITS:'fc-player-portraits-dev'},assets:{directory:join(output,'assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none',not_found_handling:'none'}}}));
  try{
   const db=await runtime.getD1Database('DB');for(const migration of await readD1Migrations(join(source,'backend/migrations')))await db.batch(migration.queries.map(sql=>db.prepare(sql)));
   const now=Math.floor(Date.now()/1000);
   await db.prepare("INSERT INTO account_environment_pool VALUES(1,'dev-preview',1)").run();
   for(const path of ['/account/login','/calendar','/competitions/it-1/fixtures?season=1','/clubs/it/3/history','/players/44','/players/44?view=info']){
    const r=await runtime.dispatchFetch(target.origin+path);assert.equal(r.status,200,path+(r.status===200?'':' '+(await r.text()).slice(0,1200)));assert.match(r.headers.get('content-type')??'',/html/);assert.match(r.headers.get('cache-control')??'',/no-store/);assert.equal(r.headers.get('x-fc-source-sha'),sourceSha);assert.equal(r.headers.get('x-fa-source-sha'),null);assert.doesNotMatch(await r.text(),/window\.(?:fa|fc)DevPreviewMode=true|data-f[ac]-dev-(?:preview|stats|club-summary)/);
   }
   for(const path of ['/backend/wrangler.toml','/tools/publication-guard.mjs','/__fa_dev__/standings-client.mjs','/__preview_admin_internal__/dev/match-engine/index.html','/players/0','/players/044'])assert.equal((await runtime.dispatchFetch(target.origin+path)).status,404,path);
   // Unauthenticated visitors must receive 404 JSON on all DEV tool routes.
   for(const prefix of ['/__fc_dev__','/__fa_match_engine__','/__fc_match_engine__','/__fc_kit_editor__','/__fc_photo_review__','/dev/match-engine','/dev/kit-editor','/dev/photo-review'])
    for(const suffix of ['', '/', '/index.html','/core.mjs'])
     for(const method of ['GET','HEAD']){
      const path=prefix+suffix;
      const response=await runtime.dispatchFetch(target.origin+path,{method,headers:{Accept:'text/html'}});
      assert.equal(response.status,404,method+' '+path);
      assert.equal(response.headers.get('location'),null,path);
      assert.match(response.headers.get('content-type')??'',/application\/json/,path);
     }
   const headers={'CF-Connecting-IP':'192.0.2.10'};
   const handshake=await runtime.dispatchFetch(target.origin+'/api/dev/environment',{headers});assert.equal(handshake.status,200);assert.equal((await handshake.json() as {pool:string}).pool,'dev-preview');
   assert.equal((await runtime.dispatchFetch(target.origin+'/api/account/session',{headers})).status,401);
   for(const apiPath of ['/api/dev/match-players','/api/dev/club-kits','/api/dev/player-photo'])
    assert.equal((await runtime.dispatchFetch(target.origin+apiPath,{headers})).status,401,apiPath);
   for(const retired of ['/api/environment','/api/player/session'])assert.equal((await runtime.dispatchFetch(target.origin+retired,{headers})).status,404,retired);
   assert.equal((await runtime.dispatchFetch(target.origin+'/api/world')).status,200);

   // Seed an Admin and a regular non-admin Player in D1 and verify compiled Worker gating end-to-end.
   const sha256Hex=(v:string)=>createHash('sha256').update(v,'utf8').digest('hex');
   const csrfDigestOf=(t:string)=>sha256Hex(sha256Hex('fc-player-csrf-v2:'+t));
   const adminToken='a'.repeat(64),playerToken='b'.repeat(64);
   await db.prepare("INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES('pkg-admin','pkg-admin@example.invalid','no-login',?)").bind(now-100).run();
   await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('pkg-admin-p','pkg-admin@example.invalid','no-login',1,?,'active',?,?)").bind(now-100,now-100,now-100).run();
   await db.prepare("INSERT INTO player_admin_operator_links(player_account_id,legacy_admin_account_id,linked_at) VALUES('pkg-admin-p','pkg-admin',?)").bind(now-100).run();
   for(const perm of ['admin.access','admin.world.read','admin.world.write'])
    await db.prepare("INSERT INTO account_permissions(account_id,permission,granted_at) VALUES('pkg-admin-p',?,?)").bind(perm,now-100).run();
   await db.prepare("INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,'pkg-admin-p',1,?,?,?,?)").bind(sha256Hex(adminToken),csrfDigestOf(adminToken),now-100,now-10,now+3600).run();
   await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('pkg-user-p','pkg-user@example.invalid','no-login',1,?,'active',?,?)").bind(now-100,now-100,now-100).run();
   await db.prepare("INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,'pkg-user-p',1,?,?,?,?)").bind(sha256Hex(playerToken),csrfDigestOf(playerToken),now-100,now-10,now+3600).run();

   const userHeaders={...headers,Cookie:'__Host-fc_player='+playerToken};
   const adminHeaders={...headers,Cookie:'__Host-fc_player='+adminToken};
   for(const path of ['/dev/match-engine','/dev/kit-editor','/dev/photo-review','/__fc_dev__/debug-settings.mjs','/__fc_match_engine__/rapier.es.js'])
    assert.equal((await runtime.dispatchFetch(target.origin+path,{headers:userHeaders})).status,404,'non-admin '+path);
   for(const apiPath of ['/api/dev/match-players','/api/dev/club-kits','/api/dev/player-photo'])
    assert.equal((await runtime.dispatchFetch(target.origin+apiPath,{headers:userHeaders})).status,403,'non-admin '+apiPath);
   assert.doesNotMatch(await (await runtime.dispatchFetch(target.origin+'/dashboard',{headers:userHeaders})).text(),/window\.fcDevPreviewMode=true|\/dev\/match-engine/);

   for(const path of ['/dev/match-engine','/dev/kit-editor','/dev/photo-review','/__fc_dev__/debug-settings.mjs','/__fc_dev__/dev-standings-preview-data.mjs','/__fc_match_engine__/rapier.es.js','/__fc_kit_editor__/editor.mjs','/__fc_photo_review__/photo-review/review.mjs']){
    const r=await runtime.dispatchFetch(target.origin+path,{headers:adminHeaders});
    assert.equal(r.status,200,'admin '+path);
    assert.equal(r.headers.get('vary'),'Cookie',path);
   }
   const labHtml=await (await runtime.dispatchFetch(target.origin+'/dev/match-engine',{headers:adminHeaders})).text();
   assert.match(labHtml,/https:\/\/preview\.footballconductor\.com\//);
   assert.doesNotMatch(labHtml,/localhost:2000/);
   const adminDashHtml=await (await runtime.dispatchFetch(target.origin+'/dashboard',{headers:adminHeaders})).text();
   assert.match(adminDashHtml,/window\.fcDevPreviewMode=true/);
   assert.match(adminDashHtml,/href="\/dev\/match-engine"/);
   assert.match(adminDashHtml,/href="\/dev\/kit-editor"/);
   assert.match(adminDashHtml,/href="\/dev\/photo-review"/);
   for(const apiPath of ['/api/dev/match-players','/api/dev/club-kits','/api/dev/player-photo'])
    assert.equal((await runtime.dispatchFetch(target.origin+apiPath,{headers:adminHeaders})).status,200,'admin '+apiPath);
   assert.equal((await runtime.dispatchFetch(target.origin+'/__preview_admin_internal__/dev/match-engine/index.html',{headers:adminHeaders})).status,404);
   assert.equal((await runtime.dispatchFetch('https://preview.footballconductor.com/dev/match-engine',{headers:adminHeaders})).status,404);
  }finally{await runtime.dispose()}

  await assert.rejects(preparePreview({...target,repository:source,sourceSha,output}),/exists|overwrite/);
  await writeFile(join(output,'assets/account/login/index.html'),'tampered');await assert.rejects(verifyPreviewPackage(output),/hash|integrity/);
 }finally{await rm(temp,{recursive:true,force:true})}
});

test('package verification rejects a self-consistent hash list with a Production config',async()=>{
 const output=await mkdtemp(join(tmpdir(),'fc-preview-policy-'));
 try{
  const contents=JSON.stringify({vars:{PLAYER_MODE:'production'}});await writeFile(join(output,'wrangler.json'),contents);
  await writeFile(join(output,'manifest.json'),JSON.stringify({schemaVersion:1,sourceSha:'a'.repeat(40),sourceTree:'b'.repeat(40),pool:'dev-preview',origin:target.origin,target:{accountId:target.accountId,databaseId:target.databaseId},publicationAuthorized:false,files:[{path:'wrangler.json',sha256:createHash('sha256').update(contents).digest('hex'),bytes:Buffer.byteLength(contents)}]}));
  await assert.rejects(verifyPreviewPackage(output),/config|policy|target/);
 }finally{await rm(output,{recursive:true,force:true})}
});
