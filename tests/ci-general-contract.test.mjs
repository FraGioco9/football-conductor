import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {validateGeneral,engineSchedule,partitionSite,siteGroups,siteSelection} from '../tools/ci-general.mjs';
const workflow=readFileSync(new URL('../.github/workflows/ci-general.yml',import.meta.url),'utf8');
const economyPolicySource=workflow.split('  ECOV2_POLICY_SOURCE: |\n')[1]?.split('\njobs:')[0].replace(/^    /gm,'');
const economyPolicy=()=>import('data:text/javascript;base64,'+Buffer.from(economyPolicySource).toString('base64'));
const economyRepo='FraGioco9/football-conductor',economyHead='b536a0c14b70193c8602261a874c1568d0069a37',economyTree='44bc29a8f8fb4150fc00fbfa242782cd280c387b';
const retiredEconomyHead='494051241d22dda7f3e2ab269db244eeba2eb0a7',retiredEconomyTree='d338e5a7f6a62b728e09447784542a31f4fd6029';
const sha=c=>c.repeat(40),digest=c=>c.repeat(64);
function prFixture(pr=1027,revision=economyHead,headRepo=economyRepo){
 return {env:{EXPECTED_SHA:revision,GITHUB_REPOSITORY:economyRepo,GITHUB_EVENT_NAME:'pull_request',GITHUB_REF:'refs/pull/'+pr+'/merge'},event:{repository:{full_name:economyRepo},number:pr,action:'synchronize',pull_request:{number:pr,base:{ref:'main',sha:sha('a'),repo:{full_name:economyRepo}},head:{sha:revision,repo:{full_name:headRepo}}}}};
}
function replayFixture(inv){
 const key={revision:inv.revision,tree:inv.tree};
 return {suite:{...key,totals:{tests:104,passed:104,failed:0,cancelled:0,skipped:0,todo:0},certification:'NOT_CERTIFIED',matrixRows:38,traceSummary:{matrixMapped:38}},replay:{...key,status:'PASS',networkRequests:0,wrongRevisionRejected:true,receipts:1,htmlSha256:digest('a'),exportSha256:digest('b'),reportDigest:digest('c')},closure:{...key,htmlSha256:digest('a'),evidenceDigest:digest('d')}};
}
test('general lanes are stable, exact source and read-only',()=>{
 assert.match(workflow,/branches: \[main\]/);
 assert.match(workflow,/types: \[opened, synchronize, reopened, ready_for_review\]/);
 assert.match(workflow,/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' && github\.event\.action != 'ready_for_review' \}\}/);
 assert.match(workflow,/permissions:\n  contents: read\n  actions: read\n  pull-requests: read/);
 assert.equal(workflow.split('persist-credentials: false').length-1,6);
 assert.equal(workflow.split('test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"').length-1,5);
 assert.doesNotMatch(workflow,/pull_request_target|continue-on-error|\.body|wrangler deploy|--remote/);
 assert.match(workflow,/needs: \[changes, source, backend, runtime, engine, browser\]/);
 assert.match(workflow,/if: \$\{\{ always\(\) \}\}/);
 assert.match(workflow,/name: Detect changes/);
});
test('native final gate validates selected lanes and exact Economy V2 receipts',async()=>{
 const script=workflow.split("node --input-type=module <<'NODE'\n")[1]?.split('\n          NODE')[0].replace(/^          /gm,'');
 assert.ok(script);
 const policy=await economyPolicy(),fixture=prFixture(1027,sha('a')),id=policy.identity(fixture.env,fixture.event);
 const inv={revision:id.revision,tree:sha('b'),module:sha('c')};
 const pass=policy.receipt(id,inv,replayFixture(inv));
 const allTrue={site:'true',backend:'true',engine:'true',browser:'true',docs_only:'false'};
 const changes=(overrides={},scope={baselineModule:null,workflowChanged:true})=>({
  result:'success',outputs:{...allTrue,economy:String(policy.replayRequired(id,fixture.event,inv,scope.baselineModule,scope.workflowChanged)),ecov2_inventory:JSON.stringify(inv),ecov2_scope:JSON.stringify(scope),...overrides}
 });
 const unchanged={baselineModule:inv.module,workflowChanged:false};
 const green={changes:changes(),source:{result:'success'},backend:{result:'success'},runtime:{result:'success'},engine:{result:'success'},browser:{result:'success',outputs:{ecov2_receipt:JSON.stringify(pass)}}};
 const dir=mkdtempSync(join(tmpdir(),'ecov2-general-gate-'));
 try{
  const path=join(dir,'event.json');writeFileSync(path,JSON.stringify(fixture.event));
  const run=needs=>spawnSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,...fixture.env,GITHUB_EVENT_PATH:path,ECOV2_POLICY_SOURCE:economyPolicySource,RESULTS:JSON.stringify(needs)}});
  assert.equal(run(green).status,0,'all lanes and exact receipt must pass');
  for(const lane of Object.keys(green)){
   for(const result of ['failure','skipped','cancelled','pending',null])assert.notEqual(run({...green,[lane]:{result}}).status,0,lane+' '+result);
   const missing={...green};delete missing[lane];assert.notEqual(run(missing).status,0,lane);
  }
  for(const bad of [null,{}, {...pass,status:'LEGACY_NOT_APPLICABLE'}, {...pass,revision:sha('e')}, {...pass,tree:sha('e')}, {...pass,reason:'skip'}, {...pass,pr:1072}]){
   assert.notEqual(run({...green,browser:{result:'success',outputs:{ecov2_receipt:JSON.stringify(bad)}}}).status,0);
  }
  assert.notEqual(run({...green,browser:{result:'success',outputs:{}}}).status,0);
  assert.notEqual(run({...green,changes:changes({economy:'false'})}).status,0,'impact cannot be falsely skipped');
  assert.notEqual(run({...green,changes:changes({ecov2_inventory:''})}).status,0,'missing inventory');
  assert.notEqual(run({...green,changes:changes({ecov2_scope:''})}).status,0,'missing scope');
  const docsOnly={changes:changes({site:'false',backend:'false',engine:'false',browser:'false',docs_only:'true'},unchanged),source:{result:'skipped'},backend:{result:'skipped'},runtime:{result:'skipped'},engine:{result:'skipped'},browser:{result:'skipped'}};
  assert.equal(run(docsOnly).status,0,'unrelated docs-only should skip all test lanes');
  const backendOnly={changes:changes({site:'false',engine:'false',browser:'false'},unchanged),source:{result:'skipped'},backend:{result:'success'},runtime:{result:'success'},engine:{result:'skipped'},browser:{result:'skipped'}};
  assert.equal(run(backendOnly).status,0,'unrelated backend-only should preserve targeted lanes');
  assert.notEqual(run({...backendOnly,backend:{result:'failure'}}).status,0,'backend failure must reject');
  assert.notEqual(run({...docsOnly,browser:{result:'success',outputs:{ecov2_receipt:JSON.stringify(pass)}}}).status,0,'no receipt fabricated for skipped impact');
  const economyOnly={...backendOnly,changes:changes({site:'false',engine:'false',browser:'false'}),browser:green.browser};
  assert.equal(run(economyOnly).status,0,'relevant economy dependency adds just the required browser evidence');
  assert.notEqual(run({...economyOnly,browser:{result:'skipped'}}).status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('a non-draft PR with code changes proves every lane; drafts stay path-aware and docs-only stays empty',()=>{
 assert.equal((workflow.match(/\.draft\b/g)||[]).length,1,'draft state may only widen the lane selection');
 const step=workflow.split('      - name: Detect changed paths\n')[1]?.split('\n      - name: ')[0];
 assert.ok(step);
 const loop='while IFS='+step.split('while IFS=')[1].split('echo "site=$SITE"')[0];
 const select=(file,draft)=>{
  const script='set -eu\nCHANGED='+JSON.stringify(file)+'\nSITE=false; BACKEND=false; ENGINE=false; BROWSER=false; DOCS_ONLY=true\n'
   +loop.replace('${{ github.event.pull_request.draft }}',draft)+'\necho "$SITE $BACKEND $ENGINE $BROWSER $DOCS_ONLY"';
  const result=spawnSync('bash',['-c',script],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  return result.stdout.trim();
 };
 for(const file of ['assets/app.js','backend/src/index.ts','match-engine/src/x.mjs','index.html'])
  assert.equal(select(file,'false'),'true true true true false',file);
 assert.equal(select('match-engine/src/x.mjs','true'),'false false true false false');
 assert.equal(select('backend/src/index.ts','true'),'false true false false false');
 for(const draft of ['true','false'])assert.equal(select('docs/ci/README.md',draft),'false false false false true');
});
test('general test inventory references canonical owners, not issue changes',()=>{
 const policy=validateGeneral();
 assert.throws(()=>validateGeneral({...policy,site:[]}));
 assert.throws(()=>validateGeneral({...policy,runtime:[...policy.runtime,policy.runtime[0]]}));
 assert.throws(()=>validateGeneral({...policy,site:[policy.runtime[0]]}));
 for(const required of ['auth-boundaries-runtime','http-contract-runtime','economic-ledger-runtime','d1-integration','match-page-first-paint-runtime'])assert.ok(policy.runtime.includes('backend/tests/'+required+'.test.ts'));
 for(const required of ['publication-gate','routes-registry','dev-preview-02d-security','admin-players-preview','dev-admin-api-proxy','shared-nonproduction-proxy','branding','dev-standings-preview','dev-match-simulator','postseason-preview','dev-preview-artifact','match-detail','club-fixtures-hover','published-match-links'])assert.ok(policy.site.includes('tests/'+required+'.test.mjs'));
});

test('General site tests run in exhaustive, disjoint and deterministic matrix groups',()=>{
 const policy=validateGeneral();
 const groups=Array.from({length:siteGroups},(_,index)=>siteSelection(policy.site,(index+1)+'/'+siteGroups));
 assert.deepEqual(groups.flat().sort(),[...policy.site].sort());
 for(const group of groups)assert.ok(group.length>0,'a site group must not be empty');
 assert.deepEqual(partitionSite([...policy.site].reverse()),groups,'partition must not depend on inventory order');
 assert.deepEqual(siteSelection(policy.site,undefined),policy.site,'the local command runs everything');
 assert.ok(partitionSite([...policy.site,'tests/new.test.mjs']).flat().includes('tests/new.test.mjs'));
 for(const bad of ['0/4','5/4','1/3','all','1',''])assert.throws(()=>siteSelection(policy.site,bad),/Unknown site group/);
 assert.throws(()=>partitionSite([...policy.site,policy.site[0]]),/Invalid site inventory/);
 const source=workflow.split('\n  source:\n')[1]?.split(/\n  [a-z][a-z-]*:\n/)[0];
 assert.ok(source);
 const matrix=JSON.parse(source.match(/^        group: (\[.*\])$/m)?.[1]||'[]');
 assert.deepEqual(matrix,groups.map((_,index)=>index+1),'every site group needs its own runner');
 assert.match(source,/^      fail-fast: false$/m);
 assert.equal((source.match(/run: node tools\/ci-general\.mjs site \$\{\{ matrix\.group \}\}\/4$/gm)||[]).length,1);
 for(const command of ['fetch-depth: 0','Restore SURNAMES-01 provenance','playwright@1.58.2','CHROME_BIN='])assert.ok(source.includes(command),command);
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
});

test('General backend contracts run unpartitioned in a single backend lane, not repeated by the nightly run',()=>{
 const backend=workflow.split('\n  backend:\n')[1]?.split(/\n  [a-z][a-z-]*:\n/)[0];
 assert.ok(backend);
 assert.equal((backend.match(/npm --prefix backend run test:contracts/g)||[]).length,1);
 assert.doesNotMatch(backend,/test:contracts -- general-/,'backend lane must not partition contracts');
 assert.ok(backend.indexOf('npm --prefix backend ci')<backend.indexOf('npm --prefix backend run test:contracts'));
 const full=readFileSync(new URL('../.github/workflows/ci-periodic-full.yml',import.meta.url),'utf8');
 assert.doesNotMatch(full,/test:contracts/,'every pull request already runs these contracts (#1235)');
});

test('diagnostics are opt-in, fixed and exact-head; automatic specialist workflows are retired',()=>{
 const source=readFileSync(new URL('../.github/workflows/ci-diagnostics.yml',import.meta.url),'utf8');
 assert.match(source,/^  workflow_dispatch:$/m);
 assert.doesNotMatch(source,/^  (?:pull_request|pull_request_target|push|schedule|workflow_run):/m);
 assert.match(source,/\$EXPECTED_SHA.*\$GITHUB_SHA/);
 assert.match(source,/GITHUB_ACTOR.*FraGioco9/);
 assert.equal(source.split('needs: verify').length-1,3);
 assert.equal(source.split('persist-credentials: false').length-1,3);
 for(const command of ['players-generation-phase1-qa.mjs','players-generation-audit.mjs','players-suitability-extremes-qa.mjs','tests/daily-progression-full-rehearsal.mts'])assert.ok(source.includes(command),command);
 for(const name of ['players-generation-trial','match-engine-b06b-long','match-engine-m17','match-engine-m18','match-engine-m19','match-engine-m20','d12-f4-progression-scale'])assert.throws(()=>readFileSync(new URL('../.github/workflows/'+name+'.yml',import.meta.url)),{code:'ENOENT'});
 assert.doesNotMatch(source,/continue-on-error|wrangler deploy|--remote/);
});

test('standalone regression aggregate rejects missing or unsuccessful lanes and distinguishes absent parity',()=>{
 const source=readFileSync(new URL('../.github/workflows/ci-periodic-full.yml',import.meta.url),'utf8');
 assert.doesNotMatch(source,/needs\.(?:scope|head-exact)|github\.event\.pull_request|continue-on-error|uses: \.\/\.github\/workflows\//);
 assert.equal(source.split('persist-credentials: false').length-1,6);
 assert.match(source,/git merge-base --is-ancestor "\$PR_BASE_SHA" HEAD/);
 const script=source.split("node --input-type=module <<'NODE'\n")[1]?.split('\n          NODE')[0].replace(/^          /gm,'');
 assert.ok(script);
 const green=Object.fromEntries(['verify','ongoing-world','account-browser','operator-final','match-engine','browser'].map(k=>[k,{result:'success'}]));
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
test('CI-ARCH-02 nightly FULL retains its unique suites, fixed browser engines and explicit parity; General owns the rest',()=>{
 const full=readFileSync(new URL('../.github/workflows/ci-periodic-full.yml',import.meta.url),'utf8');
 assert.match(full,/^  schedule:$/m);assert.match(full,/^  workflow_dispatch:$/m);
 assert.doesNotMatch(full,/continue-on-error:\s*true|wrangler deploy|--remote|PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD|ci-full-evidence|ci-active-plan|ci-opt-01-impact/);
 for(const command of ['npm --prefix backend test -- tests/lineup-season56-e2e-runtime.test.ts','npm --prefix backend run test:operator','tests/admin-world-lifecycle-runner.mts','tests/admin-settings-browser.mjs','tests/player-safe-return-browser.mjs','tests/account-pages-browser.mjs','tests/account-feedback-browser.mjs','tests/account-usability-browser.mjs','tests/control-focus-browser.mjs','tests/profile-navigation-browser.mjs','tests/account-interaction-browser.mjs','tests/account-layout-browser.mjs','tests/competition-season-zero-club-links-browser.mjs','npm --prefix match-engine test','match-engine/tests/lab-viewport-browser.test.mjs','match-engine/tests/action-labs-browser.test.mjs','npm --prefix match-engine run bench','tests/int24-browser-qa.mjs','tests/fe-02-responsive-browser.mjs','tests/clean-ui-03-network-baseline.mjs','tests/clean-ui-03-webkit-iphone.mjs','tests/match-first-paint-browser.mjs','tests/clean-ui-03-css-parity.mjs','tests/fe-01-visual-parity.mjs','git merge-base --is-ancestor'])assert.ok(full.includes(command),command);
 for(const name of ['account-browser','browser','parity']){
  const block=full.split('\n  '+name+':')[1]?.split(/\n  [a-z][a-z-]*:/)[0];
  assert.ok(block,name);assert.match(block,/image: mcr\.microsoft\.com\/playwright:v1\.58\.2-noble/);
  assert.match(block,/PLAYWRIGHT_BROWSERS_PATH: \/ms-playwright/);
  assert.match(block,/persist-credentials: false/);
  assert.match(block,/git rev-parse HEAD/);
 }
 // Removed from the nightly run because every pull request already executes them (#1235).
 const lane=name=>workflow.split('\n  '+name+':\n')[1]?.split(/\n  [a-z][a-z-]*:\n/)[0];
 for(const [name,commands] of Object.entries({
  source:['node tools/ci-discovery.mjs','node tools/ci-general.mjs syntax','node tools/generate-app-pages.mjs --check','Restore SURNAMES-01 provenance','node tools/ci-general.mjs site'],
  backend:['npm --prefix backend run typecheck','npm --prefix backend run test:contracts','backend/tests/import-graph.test.mjs','python3 -m unittest discover'],
  runtime:['node tools/ci-general.mjs runtime']
 }))for(const command of commands)assert.ok(lane(name)?.includes(command),name+' '+command);
 const site=lane('source'),backend=lane('backend');
 const provision=site.split('      - name: Prepare Chrome for Site browser contracts\n')[1]?.split('\n      - ')[0];
 assert.ok(provision);
 assert.match(provision,/npm install --no-save --no-package-lock --no-bin-links --no-audit --no-fund playwright@1\.58\.2/);
 assert.match(provision,/find node_modules -type l -print -quit/);
 assert.match(provision,/node node_modules\/playwright\/cli\.js install chromium/);
 assert.match(provision,/chromium\.executablePath\(\)/);
 assert.ok(provision.indexOf('npm install')<provision.indexOf('find node_modules')&&provision.indexOf('find node_modules')<provision.indexOf('cli.js install chromium'));
 assert.doesNotMatch(provision,/npx playwright|if \[ -z "\$CHROME" \]/);
 const install=backend.indexOf('npm --prefix backend ci'),migration=backend.indexOf('python3 -m unittest discover');
 assert.ok(install>=0&&install<migration,'pinned local Wrangler precedes migrations');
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

test('Economy V2 General policy has exactly one reviewed legacy exception and rejects absent or partial required inputs',async()=>{
 const p=await economyPolicy(),f=prFixture(),id=p.identity(f.env,f.event);
 const absent=p.inventory(id,economyHead,economyTree,'');
 assert.equal(p.applicability(id,absent),'LEGACY_NOT_APPLICABLE');
 assert.equal(p.receipt(id,absent,null).evidence,null);
 const accepted=p.receipt(id,absent,null);
 p.gate(id,absent,accepted);
 // Rotation is exclusive, not additive. Reject the retired pair and both
 // mixed pairs at applicability, receipt creation and the aggregate gate.
 for(const [revision,tree] of [[retiredEconomyHead,retiredEconomyTree],[retiredEconomyHead,economyTree],[economyHead,retiredEconomyTree]]){
  const retired=prFixture(1027,revision),retiredId=p.identity(retired.env,retired.event);
  const retiredInv=p.inventory(retiredId,revision,tree,'');
  const staleRecord={...accepted,...retiredId,...retiredInv};
  assert.throws(()=>p.applicability(retiredId,retiredInv),'retired or mixed exact tuple must fail');
  assert.throws(()=>p.receipt(retiredId,retiredInv,null));
  assert.throws(()=>p.gate(retiredId,retiredInv,staleRecord));
  const present={...retiredInv,module:sha('c')};
  assert.equal(p.applicability(retiredId,present),'REQUIRED');
  assert.throws(()=>p.receipt(retiredId,present,null));
  const required=p.receipt(retiredId,present,replayFixture(present));
  assert.equal(required.status,'REQUIRED_PASS');
  p.gate(retiredId,present,required);
 }
 assert.throws(()=>p.gate(id,absent,{...accepted,revision:retiredEconomyHead,tree:retiredEconomyTree}));
 for(const other of [prFixture(1072),prFixture(1077),prFixture(2000),prFixture(1027,sha('a')),prFixture(1027,economyHead,'fork/football-conductor')]){
  const otherId=p.identity(other.env,other.event);
  assert.throws(()=>p.applicability(otherId,{...absent,revision:otherId.revision}));
  assert.equal(p.applicability(otherId,{...absent,revision:otherId.revision,module:sha('c')}),'REQUIRED');
 }
 assert.throws(()=>p.applicability(id,{...absent,tree:sha('a')}));
 assert.throws(()=>p.inventory(id,sha('a'),economyTree,''));
 assert.throws(()=>p.inventory(id,economyHead,'bad',''));
 for(const listing of ['bad','100644 blob '+sha('a')+'\ttools/economy-v2-standalone\0','040000 tree '+sha('a')+'\ttools/economy-v2-standalone\n']){
  assert.throws(()=>p.inventory(id,economyHead,economyTree,listing));
 }
 for(const changed of [{...f.event,number:1072},{...f.event,action:'edited'},{...f.event,repository:{full_name:'wrong/repo'}},{...f.event,pull_request:{...f.event.pull_request,base:{...f.event.pull_request.base,ref:'dev'}}}]){
  assert.throws(()=>p.identity(f.env,changed));
 }
 assert.throws(()=>p.identity({...f.env,GITHUB_EVENT_NAME:'schedule'},f.event));
 assert.throws(()=>p.identity({...f.env,EXPECTED_SHA:'bad'},f.event));
 for(const eventName of ['push','workflow_dispatch']){
  const env={...f.env,GITHUB_EVENT_NAME:eventName,GITHUB_SHA:economyHead,GITHUB_REF:'refs/heads/main'};
  const event={repository:{full_name:economyRepo},ref:env.GITHUB_REF,after:economyHead};
  const nonPR=p.identity(env,event);
  assert.throws(()=>p.applicability(nonPR,absent));
  assert.equal(p.applicability(nonPR,{...absent,module:sha('c')}),'REQUIRED');
 }
 const tree=p.inventory(id,economyHead,economyTree,'040000 tree '+sha('c')+'\ttools/economy-v2-standalone\0');
 assert.equal(p.applicability(id,tree),'REQUIRED');
 const lines=p.requiredFiles.map(file=>'100644 blob '+sha('d')+'\ttools/economy-v2-standalone/'+file+'\0');
 assert.equal(p.trackedFiles(lines.join('')).size,p.requiredFiles.length);
 assert.throws(()=>p.trackedFiles(lines.slice(1).join('')));
 assert.throws(()=>p.trackedFiles(lines.join('').replace('100644','120000')));
 assert.throws(()=>p.trackedFiles(lines.join('')+lines[0]));
 assert.throws(()=>p.receipt(id,tree,null));
});
test('Economy V2 required receipt rejects incomplete, wrong-revision and fabricated replay evidence',async()=>{
 const p=await economyPolicy(),f=prFixture(2000,sha('a')),id=p.identity(f.env,f.event);
 const inv={revision:id.revision,tree:sha('b'),module:sha('c')},proof=replayFixture(inv);
 const log='ECOV2_STANDALONE_SUITE '+JSON.stringify(proof.suite)+'\nECOV2_DESKTOP_FILE_REPLAY '+JSON.stringify(proof.replay)+'\nECOV2_DEPENDENCY_CLOSURE '+JSON.stringify(proof.closure)+'\n';
 const parsed=p.replayEvidence(inv,log),record=p.receipt(id,inv,parsed);
 assert.equal(record.status,'REQUIRED_PASS');p.gate(id,inv,record);
 for(const bad of ['',log+log,log.replace('ECOV2_DESKTOP_FILE_REPLAY','ABSENT'),log.replace('"wrongRevisionRejected":true','"wrongRevisionRejected":false'),log.replace('"networkRequests":0','"networkRequests":1'),log.replace('"tests":104','"tests":103')])assert.throws(()=>p.replayEvidence(inv,bad));
 for(const mutate of [
  x=>{x.suite.revision=sha('c')},x=>{x.suite.tree=sha('c')},x=>{x.suite.totals.passed=103},
  x=>{x.suite.totals.failed=1},x=>{x.suite.totals.skipped=1},x=>{x.suite.totals.cancelled=1},x=>{x.suite.totals.todo=1},
  x=>{x.suite.certification='CERTIFIED'},x=>{x.suite.traceSummary.matrixMapped=37},
  x=>{x.replay.status='FAIL'},x=>{x.replay.exportSha256='bad'},x=>{x.closure.htmlSha256=digest('f')}
 ]){const bad=structuredClone(proof);mutate(bad);assert.throws(()=>p.receipt(id,inv,bad));}
 assert.throws(()=>p.gate(id,inv,{...record,status:'LEGACY_NOT_APPLICABLE'}));
 assert.throws(()=>p.gate(id,inv,{...record,version:'unknown'}));
});
test('Economy V2 exact pins and impact preserve path-aware selective CI',async()=>{
 const p=await economyPolicy(),f=prFixture(1027,sha('a')),id=p.identity(f.env,f.event);
 const inv={revision:id.revision,tree:sha('b'),module:sha('c')};
 const pins=Array.from({length:226},(_,i)=>({path:'canonical/file-'+i,type:'blob',gitObject:sha('d')}));
 const listing=pins.map(x=>'100644 blob '+x.gitObject+'\t'+x.path+'\0').join('');
 assert.equal(p.verifyPins({pins},listing),226);
 assert.throws(()=>p.verifyPins({pins:pins.slice(1)},listing));
 assert.throws(()=>p.verifyPins({pins:[...pins,pins[0]]},listing));
 assert.throws(()=>p.verifyPins({pins},listing.replace(sha('d'),sha('e'))));
 assert.throws(()=>p.verifyPins({pins},listing.replace('100644','120000')));
 assert.throws(()=>p.verifyPins({pins},listing.slice(0,-1)));
 assert.equal(p.replayRequired(id,f.event,inv,inv.module,false),false);
 assert.equal(p.replayRequired(id,f.event,inv,sha('e'),false),true);
 assert.equal(p.replayRequired(id,f.event,inv,inv.module,true),true);
 const ready={...f.event,action:'ready_for_review'};
 assert.equal(p.replayRequired(p.identity(f.env,ready),ready,inv,inv.module,false),true);
 assert.throws(()=>p.replayRequired(id,f.event,inv,'bad',false));
 assert.throws(()=>p.replayRequired(id,f.event,inv,inv.module,'false'));
 for(const eventName of ['push','workflow_dispatch']){
  const env={...f.env,GITHUB_EVENT_NAME:eventName,GITHUB_SHA:id.revision,GITHUB_REF:'refs/heads/main'};
  const event={repository:{full_name:economyRepo},ref:env.GITHUB_REF,after:id.revision};
  assert.equal(p.replayRequired(p.identity(env,event),event,inv,inv.module,false),true);
 }
});
test('Economy V2 General wiring keeps exact-head execution and strict selective receipts',()=>{
 assert.ok(economyPolicySource);
 assert.equal((economyPolicySource.match(/pr:1027/g)||[]).length,1);
 assert.doesNotMatch(economyPolicySource,/pr:1072|pr:1077/);
 assert.ok(economyPolicySource.includes("revision:'"+economyHead+"',tree:'"+economyTree+"'"));
 assert.ok(!economyPolicySource.includes(retiredEconomyHead));
 assert.ok(!economyPolicySource.includes(retiredEconomyTree));
 const changes=workflow.split('\n  changes:\n')[1].split('\n  source:\n')[0];
 const browser=workflow.split('\n  browser:\n')[1].split('\n  result:\n')[0];
 const result=workflow.split('\n  result:\n')[1];
 assert.match(changes,/ecov2_inventory: \$\{\{ steps\.ecov2_inventory\.outputs\.inventory \}\}/);
 assert.match(changes,/policy\.verifyPins\(manifest,/);
 assert.match(changes,/policy\.replayRequired\(id,event,inv,baselineModule,workflowChanged\)/);
 assert.match(browser,/ecov2_receipt: \$\{\{ steps\.ecov2_replay\.outputs\.receipt \}\}/);
 const step=browser.split('      - name: Economy V2 standalone offline replay\n')[1].split('\n      - ')[0];
 assert.match(step,/if: needs\.changes\.outputs\.economy == 'true'/);
 assert.match(step,/spawnSync\(process\.execPath,\['tools\/economy-v2-standalone\/verify-offline-browser\.mjs',id\.revision\]/);
 assert.match(step,/assert\.equal\(result\.status,0/);
 assert.match(step,/if\(result\.error\)throw result\.error/);
 assert.match(step,/policy\.replayEvidence\(inv,result\.stdout\)/);
 assert.match(result,/policy\.gate\(id,inv,record\)/);
 assert.match(result,/NOT_RUN_UNCHANGED_DEPENDENCIES/);
 assert.ok(browser.indexOf('npm --prefix match-engine ci')<browser.indexOf('tools/ci-general-browser.mjs'));
 // The intentionally retired #1077-specific structural dispatches stay retired.
 assert.doesNotMatch(workflow,/github\.event\.pull_request\.number == 1077/);
});
