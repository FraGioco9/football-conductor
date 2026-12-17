import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {validateGeneral,partitionSite,siteLanes,engineSchedule} from '../tools/ci-general.mjs';
const workflow=readFileSync(new URL('../.github/workflows/ci-general.yml',import.meta.url),'utf8');
test('general lanes are stable, exact source and read-only',()=>{
 assert.match(workflow,/branches: \[main\]/);
 assert.match(workflow,/types: \[opened, synchronize, reopened\]/);
 assert.match(workflow,/cancel-in-progress: true/);
 assert.match(workflow,/permissions:\n  contents: read/);
 assert.equal(workflow.split('persist-credentials: false').length-1,5);
 assert.equal(workflow.split('test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"').length-1,5);
 assert.doesNotMatch(workflow,/pull_request_target|continue-on-error|paths:|\.draft|\.body|wrangler deploy|--remote/);
 assert.match(workflow,/needs: \[source, backend, runtime, engine, browser\]/);
 assert.match(workflow,/if: \$\{\{ always\(\) \}\}/);
});
test('native final gate rejects failed, skipped, cancelled and missing lanes',()=>{
 const script=workflow.split("node --input-type=module <<'NODE'\n")[1]?.split('\n          NODE')[0].replace(/^          /gm,'');
 assert.ok(script);
 const green=Object.fromEntries(['source','backend','runtime','engine','browser'].map(k=>[k,{result:'success'}]));
 const run=needs=>spawnSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,RESULTS:JSON.stringify(needs)}});
 assert.equal(run(green).status,0);
 for(const lane of Object.keys(green)){
  for(const result of ['failure','skipped','cancelled','pending',null])assert.notEqual(run({...green,[lane]:{result}}).status,0,lane+' '+result);
  const missing={...green};delete missing[lane];assert.notEqual(run(missing).status,0,lane);
 }
});
test('general test inventory references canonical owners, not issue changes',()=>{
 const policy=validateGeneral();
 assert.throws(()=>validateGeneral({...policy,site:[]}));
 assert.throws(()=>validateGeneral({...policy,runtime:[...policy.runtime,policy.runtime[0]]}));
 assert.throws(()=>validateGeneral({...policy,site:[policy.runtime[0]]}));
 for(const required of ['auth-boundaries-runtime','http-contract-runtime','economic-ledger-runtime','d1-integration','match-page-first-paint-runtime'])assert.ok(policy.runtime.includes('backend/tests/'+required+'.test.ts'));
 for(const required of ['publication-gate','routes-registry','dev-preview-02d-security','admin-players-preview','dev-admin-api-proxy','shared-nonproduction-proxy','branding','dev-standings-preview','dev-match-simulator','postseason-preview','dev-preview-artifact','match-detail','club-fixtures-hover','published-match-links'])assert.ok(policy.site.includes('tests/'+required+'.test.mjs'));
});

test('General site partition executes every contract once on the five fixed isolated jobs',()=>{
 const policy=validateGeneral(),groups=partitionSite(policy.site);
 assert.deepEqual(Object.keys(groups),siteLanes);
 assert.ok(groups.source.includes('tests/dev-preview-02c-isolation.test.mjs'));
 assert.ok(!groups.backend.includes('tests/dev-preview-02c-isolation.test.mjs'));
 assert.ok(groups.source.includes('tests/dev-match-simulator.test.mjs'));
 assert.ok(groups.runtime.includes('tests/dev-preview-02d-security.test.mjs'));
 assert.ok(groups.engine.includes('tests/match-detail.test.mjs'));
 assert.deepEqual(Object.values(groups).flat().sort(),[...policy.site].sort());
 assert.equal(new Set(Object.values(groups).flat()).size,policy.site.length);
 for(const lane of siteLanes){
  const job=workflow.split('\n  '+lane+':\n')[1]?.split(/\n  [a-z][a-z-]*:\n/)[0];
  assert.ok(job,lane);
  const block=job+'\n'; // split consumes the terminal newline before the next job
  assert.equal((block.match(/run: node tools\/ci-general\.mjs site \w+/g)||[]).length,1,lane);
  const siteStep='run: node tools/ci-general.mjs site '+lane+'\n';
  assert.ok(block.includes(siteStep),lane);
  const install=block.search(/run: npm (?:--prefix \S+ ci|install)\b/);
  if(lane!=='source'||install>=0)assert.ok(install>block.indexOf(siteStep),lane+' must run site tests before npm mutates the source tree');
 }
 assert.equal((workflow.match(/run: node tools\/ci-general\.mjs site \w+/g)||[]).length,siteLanes.length);
 const engine=workflow.split('\n  engine:\n')[1]?.split(/\n  [a-z][a-z-]*:\n/)[0];
 assert.ok(engine);
 assert.equal((engine.match(/run: node tools\/ci-general\.mjs engine\b/g)||[]).length,1);
 assert.ok(engine.indexOf('npm --prefix match-engine ci')<engine.indexOf('node tools/ci-general.mjs engine'));
 assert.doesNotMatch(engine,/npm --prefix match-engine test|--test-concurrency|--test-name-pattern/);
 const script=JSON.parse(readFileSync(new URL('../match-engine/package.json',import.meta.url),'utf8')).scripts.test;
 const canonical=script.trim().split(/\s+/).slice(2);
 const ordered=engineSchedule(script);
 assert.equal(ordered[0],'tests/small-sided-lab.test.mjs');
 assert.deepEqual([...ordered].sort(),[...canonical].sort());
 assert.equal(new Set(ordered).size,canonical.length);
 for(const invalid of ['node --test','node --test --test-only '+canonical.join(' '),script+' '+canonical[0],script.replace('tests/small-sided-lab.test.mjs','tests/other.test.mjs')])assert.throws(()=>engineSchedule(invalid));
 const fresh='tests/new-general-contract.test.mjs';
 assert.ok(partitionSite([...policy.site,fresh]).source.includes(fresh));
 assert.throws(()=>partitionSite([...policy.site,policy.site[0]]));
 assert.throws(()=>partitionSite(policy.site,{backend:[policy.site[0]],runtime:[policy.site[0]]}));
 assert.throws(()=>partitionSite(policy.site,{backend:['tests/missing.test.mjs']}));
 assert.throws(()=>partitionSite(policy.site,{unexpected:[policy.site[0]]}));
 assert.throws(()=>partitionSite(policy.site,{}));
});

test('General pure backend contracts use both deterministic partitions; FULL keeps the unpartitioned runner',()=>{
 for(const lane of ['source','backend']){
  const job=workflow.split('\n  '+lane+':\n')[1]?.split(/\n  [a-z][a-z-]*:\n/)[0];
  assert.ok(job,lane);
  assert.equal((job.match(/npm --prefix backend run test:contracts -- general-(?:source|backend)/g)||[]).length,1);
  assert.ok(job.includes('npm --prefix backend run test:contracts -- general-'+lane));
  assert.ok(job.indexOf('npm --prefix backend ci')<job.indexOf('npm --prefix backend run test:contracts'));
 }
 assert.equal((workflow.match(/npm --prefix backend run test:contracts/g)||[]).length,2);
 const full=readFileSync(new URL('../.github/workflows/ci-periodic-full.yml',import.meta.url),'utf8');
 assert.match(full,/npm --prefix backend run test:contracts(?:\s|$)/);
 assert.doesNotMatch(full,/test:contracts -- general-/);
});

test('diagnostics are opt-in, fixed and exact-head; automatic specialist workflows are retired',()=>{
 const source=readFileSync(new URL('../.github/workflows/ci-diagnostics.yml',import.meta.url),'utf8');
 assert.match(source,/^  workflow_dispatch:$/m);
 assert.doesNotMatch(source,/^  (?:pull_request|pull_request_target|push|schedule|workflow_run):/m);
 assert.match(source,/\$EXPECTED_SHA.*\$GITHUB_SHA/);
 assert.match(source,/GITHUB_ACTOR.*FraGioco9/);
 assert.equal(source.split('needs: verify').length-1,8);
 assert.equal(source.split('persist-credentials: false').length-1,8);
 for(const command of ['players-generation-phase1-qa.mjs','players-generation-audit.mjs','players-suitability-extremes-qa.mjs','audit:regulation-90','audit:natural-concurrent-pairs','audit:expanded-native-pairs','audit:contact-dynamics','audit:secondary-press','audit:role-continuity','tests/daily-progression-full-rehearsal.mts'])assert.ok(source.includes(command),command);
 for(const name of ['players-generation-trial','match-engine-b06b-long','match-engine-m17','match-engine-m18','match-engine-m19','match-engine-m20','d12-f4-progression-scale'])assert.throws(()=>readFileSync(new URL('../.github/workflows/'+name+'.yml',import.meta.url)),{code:'ENOENT'});
 assert.doesNotMatch(source,/continue-on-error|wrangler deploy|--remote/);
});

test('standalone regression aggregate rejects missing or unsuccessful lanes and distinguishes absent parity',()=>{
 const source=readFileSync(new URL('../.github/workflows/ci-periodic-full.yml',import.meta.url),'utf8');
 assert.doesNotMatch(source,/needs\.(?:scope|head-exact)|github\.event\.pull_request|continue-on-error|uses: \.\/\.github\/workflows\//);
 assert.equal(source.split('persist-credentials: false').length-1,8);
 assert.match(source,/git merge-base --is-ancestor "\$PR_BASE_SHA" HEAD/);
 const script=source.split("node --input-type=module <<'NODE'\n")[1]?.split('\n          NODE')[0].replace(/^          /gm,'');
 assert.ok(script);
 const green=Object.fromEntries(['verify','site','backend','ongoing-world','account-browser','operator-final','match-engine','browser'].map(k=>[k,{result:'success'}]));
 const run=(results,base='')=>spawnSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,RESULTS:JSON.stringify(results),BASE_SHA:base}});
 assert.equal(run({...green,parity:{result:'skipped'}}).status,0);
 assert.equal(run({...green,parity:{result:'success'}},'a'.repeat(40)).status,0);
 assert.notEqual(run({...green,parity:{result:'skipped'}},'a'.repeat(40)).status,0);
 assert.notEqual(run({...green,parity:{result:'success'}}).status,0);
 for(const lane of Object.keys(green)){
  for(const result of ['failure','skipped','cancelled'])assert.notEqual(run({...green,[lane]:{result},parity:{result:'skipped'}}).status,0,lane+' '+result);
  const missing={...green};delete missing[lane];assert.notEqual(run({...missing,parity:{result:'skipped'}}).status,0,lane);
 }
});

test('standalone container regression uses Bash for Bash-only scripts',()=>{
 const source=readFileSync(new URL('../.github/workflows/ci-periodic-full.yml',import.meta.url),'utf8');
 for(const name of ['Execute full browser lane','Validate explicit ancestor and execute applicable parity']){
  const step=source.split('      - name: '+name+'\n')[1]?.split('\n      - ')[0];
  assert.ok(step,name);
  assert.match(step,/^        shell: bash$/m,name);
 }
});

test('network baseline waits for local requests and reports transport failures, not global networkidle',async()=>{
 const {createLocalNetworkTracker}=await import('../tools/ci-local-network-tracker.mjs');
 let now=0;
 const tracker=createLocalNetworkTracker('http://app.localhost:2000',()=>now);
 const request=(url,error)=>({url:()=>url,method:()=> 'GET',resourceType:()=> 'fetch',failure:()=>error?{errorText:error}:null});
 const local=request('http://app.localhost:2000/api/world');
 const external=request('https://example.invalid/asset');
 tracker.start(local);tracker.start(external);
 now=1000;assert.equal(tracker.settled(),false);
 tracker.ready();
 now=2000;assert.equal(tracker.settled(),false);
 assert.deepEqual(tracker.snapshot().pending,[{url:local.url(),type:'fetch'}]);
 tracker.finish(local);
 now=2499;assert.equal(tracker.settled(),false);
 now=2500;assert.equal(tracker.settled(),true);
 const failed=request('http://app.localhost:2000/api/account/permissions','net::ERR_CONNECTION_RESET');
 tracker.start(failed);assert.equal(tracker.settled(),false);
 tracker.finish(failed,true);
 now=3000;assert.equal(tracker.settled(),true);
 assert.deepEqual(tracker.snapshot().transportFailures,[{url:failed.url(),type:'fetch',error:'net::ERR_CONNECTION_RESET'}]);
 const baseline=readFileSync(new URL('./clean-ui-03-network-baseline.mjs',import.meta.url),'utf8');
 assert.match(baseline,/tracker\.settled\(\)/);
 assert.match(baseline,/assert\.deepEqual\(tracker\.snapshot\(\)\.transportFailures,\[\]/);
 assert.match(baseline,/assert\.deepEqual\(unexpected,\[\]/);
 assert.match(baseline,/assert\.equal\(response\?\.status\(\),200,route\)/);
 assert.doesNotMatch(baseline,/waitUntil:\s*["']networkidle["']/);
});

test('network tracker accepts only explicitly marked empty unavailable Worker responses',async()=>{
 const {createLocalNetworkTracker}=await import('../tools/ci-local-network-tracker.mjs');
 const origin='http://app.localhost:2000';let now=0;
 const t=createLocalNetworkTracker(origin,()=>now);
 const request=(path,error)=>({url:()=>origin+path,method:()=> 'GET',resourceType:()=> 'fetch',failure:()=>({errorText:error})});
 const headers={'content-length':'0','x-fc-dev-worker-unavailable':'1'};
 const world=request('/api/world','net::ERR_ABORTED');
 t.ready();t.start(world);t.response(world,404,headers);
 now=500;assert.equal(t.settled(),true);
 t.finish(world,true);
 assert.equal(t.snapshot().cancelledEmpty.length,1);assert.deepEqual(t.snapshot().transportFailures,[]);
 for(const [path,status,h] of [['/api/world',404,{'content-length':'0'}],['/api/world',500,headers],['/api/world?unexpected=1',404,headers],['/api/other',404,headers],['/api/world',404,{...headers,'content-length':'1'}]]){
  const r=request(path,'net::ERR_ABORTED');t.start(r);t.response(r,status,h);
  assert.equal(t.snapshot().pending.length,1);t.finish(r,true);
 }
 assert.equal(t.snapshot().transportFailures.length,5);
 const r=request('/api/account/permissions','net::ERR_CONNECTION_RESET');
 t.start(r);t.response(r,404,headers);t.finish(r,true);
 assert.equal(t.snapshot().transportFailures.length,6);
});

test('static app preview returns marked empty 404s only for absent Worker probes',async()=>{
 const {createPreviewServer}=await import('../tools/dev-standings-preview.mjs');
 const {request}=await import('node:http');
 const {once}=await import('node:events');
 assert.ok(!process.env.FC_ADMIN_API_TARGET,'test requires standalone preview');
 const server=createPreviewServer({subdomains:true});server.listen(0,'127.0.0.1');await once(server,'listening');
 const get=(path,host='app.localhost:2000',method='GET')=>new Promise((resolve,reject)=>{
  const req=request({host:'127.0.0.1',port:server.address().port,path,method,headers:{host}},res=>{
   let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));
  });req.on('error',reject);req.end();
 });
 try{
  for(const path of ['/api/world','/api/account/permissions','/api/admin/session']){
   const res=await get(path);assert.equal(res.status,404);assert.equal(res.headers['content-length'],'0');
   assert.equal(res.headers['x-fc-dev-worker-unavailable'],'1');assert.equal(res.body,'');
  }
  for(const [path,host,method] of [['/api/unknown'],['/api/world?unexpected=1'],['/api/world','localhost:2000'],['/api/world','app.localhost:2000','POST']]){
   const res=await get(path,host,method);assert.equal(res.headers['x-fc-dev-worker-unavailable'],undefined);
   assert.equal(res.status,method==='POST'?405:404);
  }
 }finally{await new Promise(resolve=>server.close(resolve))}
});

test('CI-ARCH-02 active workflow inventory is exactly seven; only General runs automatically on PR/push',()=>{
 const root=new URL('../.github/workflows/',import.meta.url);
 const names=readdirSync(root).filter(name=>/\.ya?ml$/.test(name)).sort();
 assert.deepEqual(names,['ci-diagnostics.yml','ci-general.yml','ci-periodic-full.yml','economy-simulation.yml','manual-cloudflare-dev-preview.yml','manual-debug-manifest-hash.yml','manual-public-debug-audit.yml']);
 for(const name of names){
  const source=readFileSync(new URL(name,root),'utf8');
  assert.match(source,/^  workflow_dispatch:$/m,name);
  if(name!=='ci-general.yml')assert.doesNotMatch(source,/^  (?:pull_request|pull_request_target|push|workflow_run|workflow_call|repository_dispatch):/m,name);
  if(name!=='ci-periodic-full.yml')assert.doesNotMatch(source,/^  schedule:/m,name);
  assert.doesNotMatch(source,/uses: \.\/\.github\/workflows\//,name);
 }
 assert.match(workflow,/^  pull_request:$/m);
 assert.match(workflow,/^  push:$/m);
});
test('CI-ARCH-02 actual FULL retains exhaustive local suites, fixed browser engines and explicit parity',()=>{
 const full=readFileSync(new URL('../.github/workflows/ci-periodic-full.yml',import.meta.url),'utf8');
 assert.match(full,/^  schedule:$/m);assert.match(full,/^  workflow_dispatch:$/m);
 assert.doesNotMatch(full,/continue-on-error:\s*true|wrangler deploy|--remote|PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD|ci-full-evidence|ci-active-plan|ci-opt-01-impact/);
 for(const command of ['tools/ci-opt-01-node-runner.mjs','Restore SURNAMES-01 provenance','npm --prefix backend run test:contracts','python3 -m unittest discover','npm --prefix backend run typecheck','backend/tests/import-graph.test.mjs','npm --prefix backend test -- --exclude tests/lineup-season56-e2e-runtime.test.ts','npm --prefix backend test -- tests/lineup-season56-e2e-runtime.test.ts','npm --prefix backend run test:operator','tests/admin-world-lifecycle-runner.mts','tests/admin-settings-browser.mjs','tests/player-safe-return-browser.mjs','tests/account-pages-browser.mjs','tests/account-feedback-browser.mjs','tests/account-usability-browser.mjs','tests/control-focus-browser.mjs','tests/profile-navigation-browser.mjs','tests/account-interaction-browser.mjs','tests/account-layout-browser.mjs','tests/competition-season-zero-club-links-browser.mjs','npm --prefix match-engine test','match-engine/tests/lab-viewport-browser.test.mjs','match-engine/tests/action-labs-browser.test.mjs','npm --prefix match-engine run bench','tests/int24-browser-qa.mjs','tests/fe-02-responsive-browser.mjs','tests/clean-ui-03-network-baseline.mjs','tests/clean-ui-03-webkit-iphone.mjs','tests/match-first-paint-browser.mjs','tests/clean-ui-03-css-parity.mjs','tests/fe-01-visual-parity.mjs','git merge-base --is-ancestor'])assert.ok(full.includes(command),command);
 for(const name of ['account-browser','browser','parity']){
  const block=full.split('\n  '+name+':')[1]?.split(/\n  [a-z][a-z-]*:/)[0];
  assert.ok(block,name);assert.match(block,/image: mcr\.microsoft\.com\/playwright:v1\.58\.2-noble/);
  assert.match(block,/PLAYWRIGHT_BROWSERS_PATH: \/ms-playwright/);
  assert.match(block,/persist-credentials: false/);
  assert.match(block,/git rev-parse HEAD/);
 }
 const site=full.split('\n  site:\n')[1]?.split('\n  backend:\n')[0];
 const backend=full.split('\n  backend:\n')[1]?.split('\n  ongoing-world:\n')[0];
 assert.ok(site&&backend);
 const provision=site.split('      - name: Prepare Chrome for FULL Site browser contracts\n')[1]?.split('\n      - ')[0];
 assert.ok(provision);
 assert.match(provision,/npm install --no-save --no-package-lock --no-bin-links --no-audit --no-fund playwright@1\.58\.2/);
 assert.match(provision,/find node_modules -type l -print -quit/);
 assert.match(provision,/node node_modules\/playwright\/cli\.js install chromium/);
 assert.match(provision,/chromium\.executablePath\(\)/);
 assert.ok(provision.indexOf('npm install')<provision.indexOf('find node_modules')&&provision.indexOf('find node_modules')<provision.indexOf('cli.js install chromium'));
 assert.doesNotMatch(provision,/npx playwright|if \[ -z "\$CHROME" \]/);
 const safety=backend.indexOf('Verify CI optimization safety contracts before dependency installation');
 const install=backend.indexOf('Install pinned Worker toolchain without remote credentials');
 const migration=backend.indexOf('Verify D1-compatible SQLite migration locally');
 assert.ok(safety>=0&&safety<install&&install<migration,'pinned local Wrangler precedes migrations, after safety contracts');
 assert.match(backend,/npm --prefix backend ci --prefer-offline --no-audit --no-fund/);
 assert.match(full,/Full Regression Result/);
});

test('retired workflow source fixtures retain the exact historical Git blobs',()=>{
 const fixtures={
  'admin-world-checks.yml.txt':'28299e0bd47a3b1c77fdaa38ff66ccf553524711',
  'ci-opt-03-full-gate.yml.txt':'08a249541803d0e45fd941abbc628ce4e82f7553',
  'int24-browser-qa.yml.txt':'7ab77a73cf23d6fb469503d85463a30a40b88395',
  'landing-checks.yml.txt':'912774e2638614589ea1de64d5637bbec51d24c4',
  'match-engine-01.yml.txt':'b182ef1137651cd66d34a9c60b3f58f4a49366c2'
 };
 for(const [name,sha] of Object.entries(fixtures)){
  const bytes=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/'+name,import.meta.url));
  assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),sha,name);
 }
});

test('ECON-SIM isolated smoke validates role coverage and aggregation',async()=>{
 const {spawnSync}=await import('node:child_process');
 const {mkdtempSync,rmSync,readFileSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const root=fileURLToPath(new URL('../',import.meta.url));
 const out=mkdtempSync(join(tmpdir(),'economy-smoke-'));
 const run=(args)=>{
  const result=spawnSync('python3',args,{cwd:root,encoding:'utf8',timeout:120000});
  assert.equal(result.status,0,result.error?.message||result.stderr);
 };
 try{
  for(const seed of [20261206,20261207,20261208]){
   run(['scripts/economy/simulate.py','--seed',String(seed),'--seasons','3','--burn','1','--output',join(out,String(seed))]);
   const data=JSON.parse(readFileSync(join(out,String(seed),'result.json'),'utf8'));
   assert.equal(data.annual.length,2);
   for(const a of data.annual){
    assert.equal(a.occupied+a.role_vacancies.reduce((x,y)=>x+y,0),6400);
    assert.ok(a.payroll>=0 && a.occupied<=6400);
   }
  }
  run(['scripts/economy/aggregate.py','--input',out,'--output',join(out,'summary')]);
  const summary=JSON.parse(readFileSync(join(out,'summary','summary.json'),'utf8'));
  assert.equal(summary.observed_seasons,6);
  assert.equal(summary.prices.length,20);
  assert.equal(summary.calibration_approved,false);
  assert.ok(summary.prices.every(p=>!p.sample_gate && p.illustrative_price_eur===null));
 }finally{rmSync(out,{recursive:true,force:true})}
});


test('BR-10C hosted diagnostic is manual, exact-head and anonymous GET only',async()=>{
 const source=readFileSync(new URL('../.github/workflows/ci-diagnostics.yml',import.meta.url),'utf8');
 const lane=source.split('\n  preview-cutover:\n')[1];
 assert.ok(lane);assert.match(lane,/needs: verify/);assert.match(lane,/inputs.diagnostic == 'preview-cutover'/);
 assert.match(lane,/persist-credentials: false/);assert.match(lane,/node tools\/preview-cutover-readonly\.mjs/);
 assert.doesNotMatch(lane,/secrets\.|CLOUDFLARE_API_TOKEN|wrangler|npm ci/);
 const {probePreview}=await import('../tools/preview-cutover-readonly.mjs');
 const origin='https://app.preview.footballconductor.com';
 const cases=[
  ['/api/dev/environment',{'X-FC-Expected-Pool':'dev-preview'},200,{schemaVersion:1,pool:'dev-preview',origin,sharedWorld:true,separateSignIn:true}],
  ['/api/dev/environment',{'X-FA-Expected-Pool':'dev-preview'},503,{error:{code:'environment_unavailable'}}],
  ['/api/dev/environment',{'X-FC-Expected-Pool':'dev-preview','X-FA-Expected-Pool':'dev-preview'},503,{error:{code:'environment_unavailable'}}],
  ['/api/dev/environment',{'X-FC-Expected-Pool':'production'},503,{error:{code:'environment_unavailable'}}],
  ['/api/account/session',{},401,{error:{code:'unauthorized'}}]
 ];
 for(const fault of [null,'status','body','cookie','redirect','network']){
  let calls=0;
  const result=await probePreview(async(url,options)=>{
   const n=calls++, [path,headers,status,body]=cases[n];
   assert.equal(url,origin+path);assert.equal(options.method,'GET');assert.equal(options.redirect,'manual');assert.equal(options.credentials,'omit');
   assert.deepEqual(options.headers,{Accept:'application/json',...headers});
   if(n===0&&fault==='network')throw Error('simulated failure');
   const actual=n===0&&fault==='status'?503:n===0&&fault==='redirect'?302:status;
   return new Response(JSON.stringify(n===0&&fault==='body'?{pool:'production'}:body),{status:actual,headers:{'Content-Type':'application/json',...(n===0&&fault==='cookie'?{'Set-Cookie':'fake=synthetic'}:{})}});
  });
  assert.equal(calls,5);assert.equal(result.passed,fault===null);assert.equal(result.checks.filter(r=>r.passed).length,fault===null?5:4);
 }
});
