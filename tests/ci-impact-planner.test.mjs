import test from 'node:test';
import assert from 'node:assert/strict';
import {domains,planImpact,parseRawDiff,planExact} from '../tools/ci-impact-planner.mjs';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';

const entry=(path,status='M',oldMode=status==='A'?'000000':'100644',newMode='100644')=>({path,status,oldMode,newMode});
const checked={backendBoundaryVerified:true};
const pick=p=>p.selected.map(x=>x.domain);
const excluded=p=>p.excluded.map(x=>x.domain);
function complete(p){
 assert.deepEqual([...pick(p),...excluded(p)].sort(),[...domains].sort());
 assert.equal(new Set([...pick(p),...excluded(p)]).size,domains.length);
 assert.ok([...p.selected,...p.excluded].every(x=>x.reason.length));
}
test('#838 player view changes include generator and protected preview consumers',()=>{
 const files=['assets/player-detail.js','players/_shared/index.html','tests/player-detail.test.mjs','tools/render-player-detail.mjs'].map(p=>entry(p));
 const p=planImpact(files,checked);
 complete(p);
 assert.equal(p.mode,'scoped');
 assert.deepEqual(p.areas,['player-detail']);
 for(const d of ['integrity','site','browser','visual','admin-browser'])assert.ok(pick(p).includes(d));
 for(const d of ['backend-runtime','migration','ongoing-world','engine'])assert.ok(excluded(p).includes(d));
 assert.equal(planImpact(files).mode,'full');
});
test('CSS keeps visual and browser consumers; shared backend sources fail closed',()=>{
 for(const path of ['assets/player-detail.css','assets/app.css','assets/account.css']){
  const p=planImpact([entry(path)],checked);
  complete(p);assert.ok(pick(p).includes('visual'));assert.ok(pick(p).includes('browser'));
 }
 for(const path of ['assets/competition-model.js','assets/match-public-context.mjs','assets/routes-registry.mjs','assets/not-reviewed.css','data/clubs.json']){
  assert.equal(planImpact([entry(path)],checked).mode,'full',path);
 }
});
test('crest projections only narrow after independent semantic verification',()=>{
 const entries=[entry('assets/clubs/IT/5/crest.svg','A'),entry('assets/match-public-context.mjs'),entry('clubs/_shared/identity.json'),entry('clubs/_shared/manifest.json'),entry('competitions/_shared/compact.json'),entry('competitions/_shared/manifest.json'),entry('matches/_shared/index.html')];
 assert.equal(planImpact(entries).mode,'full');
 const p=planImpact(entries,{crestVerified:true});
 complete(p);assert.equal(p.mode,'scoped');assert.ok(pick(p).includes('branding'));assert.ok(excluded(p).includes('ongoing-world'));
 assert.equal(planImpact([...entries,entry('data/clubs.json')],{crestVerified:true}).mode,'full');
});
test('read APIs, economy, migrations and match engine retain ongoing validation until proven isolated',()=>{
 for(const path of ['backend/src/public-player-contract-read.ts','backend/src/index.ts','backend/src/payroll-settlement-command.ts','backend/migrations/0046_player_lifecycle_season_two.sql','match-engine/src/core.mjs']){
  const p=planImpact([entry(path)],checked);complete(p);
  for(const d of ['backend-runtime','migration','ongoing-world'])assert.ok(pick(p).includes(d),path+' '+d);
 }
 const mixed=planImpact(['assets/player-detail.js','backend/src/public-player-contract-read.ts'].map(p=>entry(p)),checked);
 assert.equal(mixed.mode,'full');assert.equal(mixed.excluded.length,0);
});
test('unknown, mixed, malformed, deleted, symlink and CI changes never narrow',()=>{
 for(const entries of [[],[entry('../escape')],[entry('assets/player-detail.js','D','100644','000000')],
 [entry('assets/player-detail.js','M','100644','120000')],[entry('assets/player-detail.js','M','100644','100755')],
 [entry('assets/player-detail.js'),entry('assets/player-detail.js')],[entry('guide/index.html'),entry('assets/player-detail.js')],
 [entry('.github/workflows/admin-world-checks.yml')],[entry('tools/ci-impact-planner.mjs')],[entry('docs/ci/README.md')]]){
  const p=planImpact(entries,checked);complete(p);assert.equal(p.mode,'full');assert.deepEqual(p.excluded,[]);
 }
});
test('raw Git evidence retains modes and rejects truncated and rename-shaped input',()=>{
 const zero='0'.repeat(40),a='a'.repeat(40),b='b'.repeat(40);
 const raw=':100644 100644 '+a+' '+b+' M\0assets/player-detail.js\0:000000 100644 '+zero+' '+b+' A\0assets/clubs/IT/5/crest.svg\0';
 assert.deepEqual(parseRawDiff(raw),[entry('assets/clubs/IT/5/crest.svg','A'),entry('assets/player-detail.js')]);
 assert.throws(()=>parseRawDiff(raw.slice(0,-1)));
 assert.throws(()=>parseRawDiff(':100644 100644 '+a+' '+b+' R100\0old\0new\0'));
 const p=planExact({base:'bad',head:a});complete(p);assert.equal(p.mode,'full');
});

test('exact planner uses actual Git history, checks both consumer boundaries and refuses stale checkout',()=>{
 const old=process.cwd(),dir=mkdtempSync(join(tmpdir(),'fc-impact-planner-'));
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const put=(path,content)=>{const file=join(dir,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,content);};
 const commit=message=>{git('add','-A');git('commit','-m',message);return git('rev-parse','HEAD');};
 try{
  git('init');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');
  git('config','commit.gpgsign','false');git('config','core.autocrlf','false');
  put('assets/player-detail.js','const a=1;\n');put('backend/src/index.ts','export const backend=1;\n');
  const base=commit('base');
  put('assets/player-detail.js','const a=2;\n');
  const head=commit('frontend');
  process.chdir(dir);
  const plan=planExact({base,head});
  complete(plan);assert.equal(plan.mode,'scoped');assert.ok(excluded(plan).includes('ongoing-world'));
  put('backend/src/index.ts',"import '../../assets/player-detail.js';\n");
  const shared=commit('backend consumer');
  assert.equal(planExact({base,head}).mode,'full','stale checkout');
  assert.equal(planExact({base,head,requireCheckout:false}).mode,'scoped','historical only');
  put('assets/player-detail.js','const a=3;\n');
  const changed=commit('shared frontend');
  const unsafe=planExact({base:shared,head:changed});
  assert.equal(unsafe.mode,'full');assert.equal(unsafe.selected[0].reason,'backend-consumer-boundary-unverified');
  git('rm','assets/player-detail.js');const deleted=commit('delete');
  assert.equal(planExact({base:changed,head:deleted}).mode,'full');
 }finally{process.chdir(old);rmSync(dir,{recursive:true,force:true});}
});

test('public inventory screen retains all actual tests and covers shared and direct consumers',async()=>{
 const {candidateInventory}=await import('../tools/ci-public-inventory.mjs');
 const entries=[entry('assets/player-detail.js')];
 const plan=planImpact(entries,checked);
 const anchors=['tests/player-detail.test.mjs','tests/player-history-view.test.mjs','tests/player-matches-view.test.mjs','tests/player-stats-view.test.mjs','tests/player-tables-parity-532.test.mjs'];
 const inventory=[...anchors,'tests/club-roster.test.mjs','tests/competition-stats-view.test.mjs','tests/match-detail.test.mjs','tests/clean-ui-03-page-dependencies.test.mjs','tests/unexpected-consumer.test.mjs','tests/unreviewed.test.mjs'];
 const result=candidateInventory(plan,{inventory,essentialTests:[],inventoryVerified:true,literalConsumers:['tests/unexpected-consumer.test.mjs']});
 assert.equal(result.status,'candidate');assert.equal(result.authority,'shadow-only');
 assert.deepEqual(result.required,[...inventory].sort());
 assert.deepEqual(result.pendingReview.map(x=>x.test),['tests/unreviewed.test.mjs']);
 assert.ok(result.candidate.find(x=>x.test==='tests/unexpected-consumer.test.mjs').reason.includes('literal-consumer'));
 assert.equal(candidateInventory(plan,{inventory,essentialTests:[],inventoryVerified:false}).status,'full');
 assert.equal(candidateInventory(plan,{inventory,essentialTests:[],inventoryVerified:true,literalConsumers:['tests/missing.test.mjs']}).status,'full');
 assert.equal(candidateInventory(plan,{inventory:inventory.slice(1),essentialTests:[],inventoryVerified:true}).status,'full');
});
test('public inventory exact Git scan checks both revisions, including previously referenced paths',async()=>{
 const {exactCandidateInventory}=await import('../tools/ci-public-inventory.mjs');
 const {essential}=await import('../tools/ci-selected.mjs');
 const previous=process.cwd(),dir=mkdtempSync(join(tmpdir(),'fc-public-inventory-'));
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const put=(path,content)=>{const file=join(dir,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,content);};
 const commit=message=>{git('add','-A');git('commit','-m',message);return git('rev-parse','HEAD');};
 try{
  git('init');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','commit.gpgsign','false');
  const inventory=[...new Set([...essential,'tests/player-detail.test.mjs','tests/player-history-view.test.mjs','tests/player-matches-view.test.mjs','tests/player-stats-view.test.mjs','tests/player-tables-parity-532.test.mjs','tests/old-consumer.test.mjs','tests/new-consumer.test.mjs','tests/unreviewed.test.mjs'])];
  for(const path of inventory)put(path,'// fixture');
  put('tests/old-consumer.test.mjs','// assets/player-detail.js');
  put('tools/ci-test-ownership.json',JSON.stringify({tests:Object.fromEntries(inventory.map(p=>[p,'site-node']))}));
  put('assets/player-detail.js','const a=1;');put('backend/src/index.ts','export const backend=1;');
  const base=commit('base');
  put('assets/player-detail.js','const a=2;');put('tests/old-consumer.test.mjs','// no longer references asset');
  put('tests/new-consumer.test.mjs','// player-detail.js');
  const head=commit('head');
  process.chdir(dir);
  // Isolate the inventory scanner from impact classification: the mixed
  // synthetic test changes above are deliberately not an activation proof.
  const plan=planImpact([entry('assets/player-detail.js')],{...checked,base,head});
  const result=exactCandidateInventory(plan);
  assert.equal(result.status,'candidate',result.reason);
  for(const t of ['tests/old-consumer.test.mjs','tests/new-consumer.test.mjs'])assert.ok(result.candidate.find(x=>x.test===t)?.reason.includes('literal-consumer'));
  assert.ok(result.required.includes('tests/unreviewed.test.mjs'));
  put('tests/unowned.test.mjs','// unowned');const mismatch=commit('unowned');
  assert.equal(exactCandidateInventory({...plan,head:mismatch}).status,'unavailable');
 }finally{process.chdir(previous);rmSync(dir,{recursive:true,force:true});}
});

test('reviewed closed unit inputs are bilateral, exact and never remove required tests',async()=>{
 const {reviewedClosedInputs}=await import('../tools/ci-public-inventory.mjs');
 const input={
  'tests/admin-permissions-cache.test.mjs':'d95322af86de6053e80c095bc2c9e5ebdfb11fdb',
  'assets/admin-permissions-cache.js':'22a8f8714dc3a65c401bf4f2dcc318920874b8ff',
  'tests/world-calendar-model.test.mjs':'2b4ab88b84ed4e2babb7183778bef82fa09496bf',
  'assets/world-calendar-model.js':'4ee8b318d654b22a20e9728fe0c332b662d40b68',
  'tests/world-clock-adapter.test.mjs':'73662b353abf4f285f72ad96ae3c953eed33d9ed',
  'assets/world-clock-adapter.js':'c22fb9a28c2d9fccbc9c8bb40e29cfb33cc0d98f'
 };
 const base='a'.repeat(40),head='b'.repeat(40);
 const plan=planImpact([entry('assets/player-detail.js')],{...checked,base,head});
 const required=Object.keys(input).filter(x=>x.startsWith('tests/'));
 const report={authority:'shadow-only',status:'candidate',required,pendingReview:required.map(test=>({test}))};
 const blobAt=(_,p)=>input[p];
 const select=(p=plan,r=report,read=blobAt)=>reviewedClosedInputs(p,r,{blobAt:read}).map(x=>x.test);
 assert.deepEqual(select(),required);
 assert.deepEqual(report.required,required);
 for(const side of [base,head]){
  assert.deepEqual(select(plan,report,(ref,p)=>ref===side&&p==='assets/world-calendar-model.js'?null:input[p]),[required[0]]);
  assert.deepEqual(select(plan,report,(ref,p)=>ref===side&&p==='tests/admin-permissions-cache.test.mjs'?'0'.repeat(40):input[p]),required.slice(1));
 }
 assert.deepEqual(select(plan,report,()=>{throw Error('missing tree')}),[]);
 assert.deepEqual(select({...plan,head:null}),[]);
 assert.deepEqual(select({...plan,changes:[...plan.changes,entry('assets/world-clock-adapter.js')]}),required.slice(0,2));
 assert.deepEqual(select(plan,{...report,pendingReview:[]}),[]);
 assert.deepEqual(select(plan,{...report,status:'full'}),[]);
});

test('pinned historical public replay verifies crest partitions and the real Player FULL veto',async()=>{
 const {historyCases,replayHistory}=await import('../tools/ci-public-history.mjs');
 const {domains}=await import('../tools/ci-impact-planner.mjs');
 for(const [name,c] of Object.entries(historyCases)){
  const blocked=c.mode==='full';
  const plan=opts=>{
   assert.deepEqual(opts,{base:c.base,head:c.head,requireCheckout:false});
   return {base:c.base,head:c.head,mode:c.mode,areas:blocked?[]:[c.area],
    changes:(c.paths??Array.from({length:c.files},(_,i)=>'assets/fixture-'+i+'.js')).map(p=>entry(p)),
    selected:blocked?domains.map(domain=>({domain,reason:'backend-consumer-boundary-unverified'})):[],excluded:[]};
  };
  const required=Array.from({length:c.siteFiles},(_,i)=>'tests/fixture-'+i+'.test.mjs');
  const report={authority:'shadow-only',status:blocked?'full':'candidate',area:blocked?null:c.area,
   reason:blocked?'no-reviewed-public-candidate':'candidate',required,
   candidate:(blocked?required:required.slice(0,-1)).map(test=>({test})),
   pendingReview:blocked?[]:[{test:required.at(-1)}],
   ...(blocked?{}:{reviewedClosedInputs:[{test:required.at(-1)}]})};
  const seen=[];
  const hasPreviewConsumer=ref=>{seen.push(ref);return true;};
  const opts={plan,inventory:()=>report,hasPreviewConsumer};
  const result=replayHistory(name,opts);
  assert.equal(result.authority,'shadow-only');assert.equal(result.mode,c.mode);
  assert.equal(result.inventory.required.length,c.siteFiles);
  assert.deepEqual(seen,blocked?[c.base,c.head]:[]);
  assert.throws(()=>replayHistory(name,{...opts,plan:o=>({...plan(o),head:c.base})}),/boundary unavailable/);
  assert.throws(()=>replayHistory(name,{...opts,inventory:()=>({...report,status:'unavailable'})}),/inventory unavailable/);
  if(blocked){
   assert.equal(result.veto.consumer,'backend/src/preview.ts');
   assert.equal(result.inventory.candidate.length,c.siteFiles);
   assert.deepEqual(result.inventory.reviewedClosedInputs,[]);
   for(const ref of [c.base,c.head])assert.throws(()=>replayHistory(name,{...opts,hasPreviewConsumer:r=>r!==ref}),/boundary unavailable/);
   assert.throws(()=>replayHistory(name,{...opts,plan:o=>({...plan(o),selected:domains.map(domain=>({domain,reason:'exact-input-verification-failed'}))})}),/boundary unavailable/);
   assert.throws(()=>replayHistory(name,{...opts,plan:o=>({...plan(o),changes:plan(o).changes.map((x,i)=>i?x:entry('assets/wrong.js'))})}),/boundary unavailable/);
   assert.throws(()=>replayHistory(name,{...opts,plan:o=>({...plan(o),excluded:[{domain:'ongoing-world'}]})}),/boundary unavailable/);
   assert.throws(()=>replayHistory(name,{...opts,inventory:()=>({...report,candidate:report.candidate.slice(1)})}),/Incomplete historical/);
   assert.throws(()=>replayHistory(name,{...opts,inventory:()=>({...report,reviewedClosedInputs:[{test:required[0]}]})}),/inventory unavailable/);
  }else{
   assert.equal(result.veto,null);
   assert.throws(()=>replayHistory(name,{...opts,inventory:()=>({...report,pendingReview:[]})}),/Incomplete historical/);
   assert.throws(()=>replayHistory(name,{...opts,inventory:()=>({...report,reviewedClosedInputs:[{test:required[0]}]})}),/Incomplete historical/);
  }
 }
 assert.throws(()=>replayHistory('unknown'),/Unknown historical/);
});


test('calendar-rule and Chrome timing shadow reviews pin every direct and read-only source input',async()=>{
 const {reviewedClosedInputs}=await import('../tools/ci-public-inventory.mjs');
 const groups={
  "tests/calendar-rule-boundary.test.mjs": {
    "tests/calendar-rule-boundary.test.mjs": "ccfd1706831a8802b5184a6433b5d97229d1ba1c",
    "assets/world-calendar-model.js": "4ee8b318d654b22a20e9728fe0c332b662d40b68",
    "assets/competition-rules.js": "0ed0deca2b2db393980c598e4102f6376452c895",
    "data/divisions.json": "0bc151cb95c44315a86ad4322f83731c71200971"
  },
  "tests/chrome-profile.test.mjs": {
    "tests/chrome-profile.test.mjs": "283c00c3fb0cf495c402472c1acd9173549ed942",
    "tests/fixtures/chrome-profile.mjs": "d0f5a933e84c1668a8ca35e9cfc15a0f2ebd129a",
    "tests/club-pages-browser.test.mjs": "2797092bc96996ab017865589cee1c81bc9e0297",
    "tests/theme-browser.test.mjs": "b3cc8e8a98d04b236da86ede8eecb956078eeb62"
  }
};
 const required=Object.keys(groups),inputs=Object.assign({},...Object.values(groups));
 const base='a'.repeat(40),head='b'.repeat(40);
 const plan={base,head,mode:'scoped',areas:['crest-projection'],changes:[{path:'assets/clubs/IT/5/crest.svg'}]};
 const report={authority:'shadow-only',status:'candidate',required,pendingReview:required.map(test=>({test}))};
 const select=(p=plan,read=(_,path)=>inputs[path])=>reviewedClosedInputs(p,report,{blobAt:read}).map(x=>x.test);
 assert.deepEqual(select(),required);
 for(const [test,group] of Object.entries(groups)){
  for(const path of Object.keys(group)){
   const remaining=required.filter(x=>x!==test);
   for(const ref of [base,head])assert.deepEqual(select(plan,(r,p)=>r===ref&&p===path?null:inputs[p]),remaining);
   assert.deepEqual(select({...plan,changes:[{path}]}),remaining);
  }
 }
 assert.deepEqual(report.required,required);
});


test('calendar presentation shadow review covers shared inputs and leaves required inventory intact',async()=>{
 const {reviewedClosedInputs}=await import('../tools/ci-public-inventory.mjs');
 const groups={
  "tests/cal-mobile-hover-01.test.mjs": {
    "tests/cal-mobile-hover-01.test.mjs": "c064ecdf381583a1ae1d86a2d4a124f4c308b82a",
    "assets/calendar-simplified.js": "28c9b2ea03a7e763f0521aaab2123048668132e1",
    "assets/app.css": "4b405f7f7e4aedd124f79233179bf978cc66e435"
  },
  "tests/cal-week-init-01.test.mjs": {
    "tests/cal-week-init-01.test.mjs": "b6339c97f6a20fa7489f5ee8674cf06e7e094685",
    "assets/world-calendar.js": "642f2b28ac249aa35a62944a5938727daf0a9d24"
  },
  "tests/calendar-season-link.test.mjs": {
    "tests/calendar-season-link.test.mjs": "f655eb5fd765b788c0d3c1a6bc582c32f8e3a9a3",
    "assets/app.js": "13684ab2b855087ed85de2859c3c590969498d98",
    "assets/routes-registry.js": "2ed48e8df39541b9ac2d622a33c779758b7dac14",
    "assets/calendar-simplified.js": "28c9b2ea03a7e763f0521aaab2123048668132e1",
    "tools/dev-standings-preview.mjs": "41892be9d2d78005aabe1bc04bd6a06c884d55c3",
    "tools/dev-preview-artifact.mjs": "983e3bf3af92b54b978d04c4e11e57ac0f329ce3",
    "assets/competition-tabs.js": "69ba4eca34c84cbe131edc5b278bd33457c73c8c"
  }
};
 const required=Object.keys(groups),inputs=Object.assign({},...Object.values(groups));
 const base='a'.repeat(40),head='b'.repeat(40);
 const plan={base,head,mode:'scoped',areas:['crest-projection'],changes:[{path:'assets/clubs/IT/5/crest.svg'}]};
 const report={authority:'shadow-only',status:'candidate',required,pendingReview:required.map(test=>({test}))};
 const select=(p=plan,read=(_,path)=>inputs[path])=>reviewedClosedInputs(p,report,{blobAt:read}).map(x=>x.test);
 assert.deepEqual(select(),required);
 for(const path of Object.keys(inputs)){
  const remaining=required.filter(test=>!Object.hasOwn(groups[test],path));
  for(const ref of [base,head])assert.deepEqual(select(plan,(r,p)=>r===ref&&p===path?null:inputs[p]),remaining);
  assert.deepEqual(select({...plan,changes:[{path}]}),remaining);
 }
 assert.deepEqual(report.required,required);
});

test('CI-IMPACT-01 selection refuses unknown and broad closures without starting FULL',async()=>{
 const {select}=await import('../tools/ci-impact-selection.mjs');
 const base='a'.repeat(40),head='b'.repeat(40);
 const ids={base,head};
 const make=(path,options={})=>planImpact([entry(path)],{...ids,...options});
 assert.deepEqual(select(make('README.md'),ids).groups,['documentation']);
 assert.deepEqual(select(make('.github/workflows/ci-general.yml'),ids).groups,['ci']);
 assert.deepEqual(select(make('assets/player-detail.js',{backendBoundaryVerified:true}),ids).groups,['site','browser']);
 assert.deepEqual(select(make('backend/src/payroll-settlement-command.ts'),ids).groups,['site','backend','runtime','browser']);
 for(const path of ['assets/unknown.js','match-engine/src/unknown.mjs','tools/unknown.mjs'])assert.equal(select(make(path),ids).mode,'HOLD');
 assert.throws(()=>select(make('README.md'),{base:head,head:base}));
 const bad=make('README.md');bad.excluded.pop();assert.throws(()=>select(bad,ids));
 assert.equal(select(planImpact([entry('README.md','D','100644','000000')],ids),ids).mode,'HOLD');
});

test('CI-IMPACT-01 granular closure follows old and new consumers, retains direct tests and defers unsupported owners',async()=>{
 const {granularImpact}=await import('../tools/ci-impact-selection.mjs');
 const owners={'tests/a.test.mjs':'site-node','tests/b.test.mjs':'site-node','backend/tests/c.test.ts':'backend-runtime','tests/unrelated.test.mjs':'site-node','tests/browse.mjs':'browser'};
 const edges={'assets/a.js':['assets/b.js','tests/a.test.mjs','tests/browse.mjs'],'assets/b.js':['assets/a.js','tests/b.test.mjs','backend/tests/c.test.ts'],'tests/a.test.mjs':['tests/b.test.mjs']};
 const inspect=path=>edges[path]||[];
 const result=granularImpact([{path:'assets/a.js'}],{owners,consumers:inspect});
 assert.deepEqual(result.files.map(x=>x.file),['backend/tests/c.test.ts','tests/a.test.mjs','tests/b.test.mjs']);
 assert.deepEqual(result.unresolved,['tests/browse.mjs']);
 assert.ok(result.files.every(x=>x.reasons.includes('assets/a.js')));
 assert.deepEqual(granularImpact([{path:'tests/unrelated.test.mjs'}],{owners,consumers:inspect}).files.map(x=>x.file),['tests/unrelated.test.mjs']);
 assert.deepEqual(granularImpact([{path:'assets/unknown.js'}],{owners,consumers:inspect}).unresolved,['assets/unknown.js']);
 const many=Object.fromEntries(Array.from({length:101},(_,i)=>['tests/fixture-'+i+'.test.mjs','site-node']));
 const large=granularImpact([{path:'assets/broad.js'}],{owners:many,consumers:p=>p==='assets/broad.js'?Object.keys(many):[]});
 assert.equal(large.limited,true);assert.deepEqual(large.files,[]);
});

 test('CI-IMPACT-01 resolves supported individual browser and operator owners',async()=>{
 const {granularImpact}=await import('../tools/ci-impact-selection.mjs');
 const files={'tests/account-feedback-browser.mjs':'browser','backend/tests/operator-local.test.mts':'backend-operator','tests/unmapped-browser.mjs':'browser'};
 const result=granularImpact([{path:'assets/a.js'}],{owners:files,consumers:p=>p==='assets/a.js'?Object.keys(files):[]});
 assert.deepEqual(result.files.map(x=>x.file),['backend/tests/operator-local.test.mts','tests/account-feedback-browser.mjs']);
 assert.deepEqual(result.unresolved,['tests/unmapped-browser.mjs']);
 });

test('CI-IMPACT-01 all canonical browser owners and supplemental executables are explicitly classified',async()=>{
 const {browserRunners,browserExecution,engineBrowser,publicBrowser}=await import('../tools/ci-impact-browser.mjs');
 const owners=JSON.parse(readFileSync(new URL('../tools/ci-test-ownership.json',import.meta.url),'utf8')).tests;
 const canonical=Object.keys(owners).filter(p=>owners[p]==='browser');
 const support=publicBrowser.filter(p=>owners[p]==='support');
 assert.equal(new Set(browserRunners).size,browserRunners.length);
 assert.deepEqual([...browserRunners].sort(),[...canonical,...support].sort());
 for(const file of [...browserRunners,...engineBrowser])assert.ok(existsSync(new URL('../'+file,import.meta.url)),file);
 for(const file of engineBrowser)assert.equal(browserExecution(file,[]).kind,'engine-browser');
 assert.equal(browserExecution('tests/admin-world-lifecycle-runner.mts',[]).kind,'lifecycle');
 assert.equal(browserExecution('tests/clean-ui-03-network-baseline.mjs',[]).kind,'preview');
 assert.equal(browserExecution('tests/unknown-browser.mjs',[]).kind,'deferred');
});
test('CI-IMPACT-01 dynamic route edges stay per-area and shared inputs remain broad',async()=>{
 const {browserImpact,browserExecution,smoke,cssParity,visualParity}=await import('../tools/ci-impact-browser.mjs');
 const expected=[
  ['calendar/index.html','calendar'],['clubs/it/4/overview/index.html','clubs'],
  ['competitions/int-1/standings/index.html','competitions'],['guide/index.html','guide'],
  ['assets/player-progression-view.mjs','guide'],['admin/calendar/index.html','admin'],
  ['assets/players/portraits/100.webp','guide'],['assets/clubs/IT/4/crest.svg','clubs']
 ];
 for(const [path,area] of expected){
  const row=browserImpact(path);assert.equal(row.reviewed,true,path);assert.equal(row.broad,false,path);
  assert.deepEqual(row.areas,[area],path);assert.ok(row.files.includes(smoke),path);
  assert.deepEqual(browserExecution(smoke,[entry(path)]),{kind:'area',areas:[area]});
  assert.ok(!row.files.includes('tests/account-pages-browser.mjs'),path);
 }
 assert.deepEqual(browserExecution(smoke,[entry('calendar/index.html'),entry('guide/index.html')]),{kind:'area',areas:['calendar','guide']});
 assert.equal(browserExecution(smoke,[entry('backend/src/new-handler.ts')]).kind,'deferred');
 for(const path of ['assets/app.js','assets/app.css','data/clubs.json','match-engine/src/physics.mjs'])assert.equal(browserImpact(path).broad,true,path);
 assert.equal(browserImpact('assets/not-reviewed.js').reviewed,false);
 assert.equal(browserImpact('assets/match-detail.js').areas.length,0);
 assert.ok(browserImpact('assets/match-detail.js').files.includes('tests/match-first-paint-browser.mjs'));
 assert.ok(browserImpact('tests/admin-world-lifecycle-browser.mjs').files.includes('tests/admin-world-lifecycle-runner.mts'));
 assert.equal(browserExecution(cssParity,[entry('assets/club-page.css')]).kind,'deferred');
 assert.equal(browserExecution(cssParity,[entry('assets/app.css')]).kind,'preview');
 assert.equal(browserExecution(visualParity,[entry('assets/club-page.css')]).kind,'preview');
 assert.equal(browserExecution(visualParity,[entry('assets/player-detail.css')]).kind,'deferred');
 assert.deepEqual(browserExecution('tests/fe-02-responsive-browser.mjs',[]).engines,['chromium','webkit']);
});
test('CI-IMPACT-01 extracts bounded named API, export and migration dependencies without declaring absence safe',async()=>{
 const {dependencyTokens}=await import('../tools/ci-impact-selection.mjs');
 const source="export async function publishRoster() {}\nconst endpoint='/api/world/roster';\nCREATE TABLE IF NOT EXISTS roster_entries (id INTEGER);\nALTER TABLE payroll_entries ADD COLUMN new_value INTEGER;";
 assert.deepEqual(dependencyTokens(source),{tokens:['/api/world/roster','payroll_entries','publishRoster','roster_entries'],limited:false});
 assert.deepEqual(dependencyTokens("export function x(){}; const a='/api/x';"),{tokens:[],limited:false});
 const broad=dependencyTokens(Array.from({length:35},(_,i)=>'export const symbol_name_'+i+'=0;').join('\n'));
 assert.equal(broad.limited,true);assert.equal(broad.tokens.length,32);
});
test('CI-IMPACT-01 bilateral real Git consumer scan sees removed/new references, data and symbol-only consumers',async()=>{
 const {scanConsumers,granularImpact}=await import('../tools/ci-impact-selection.mjs');
 const dir=mkdtempSync(join(tmpdir(),'fc-granular-consumers-'));
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const put=(path,body)=>{const file=join(dir,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,body)};
 const commit=message=>{git('add','-A');git('commit','-m',message);return git('rev-parse','HEAD')};
 try{
  git('init');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','commit.gpgsign','false');
  put('assets/roster.mjs','export function publishRoster() {}');
  put('tests/old.test.mjs','// assets/roster.mjs');
  put('data/route.json','{"source":"assets/roster.mjs"}');
  put('tests/extra.test.mjs','// publishRoster');
  put('tests/unrelated.test.mjs','// untouched');
  const base=commit('old');
  git('rm','tests/old.test.mjs');put('tests/new.test.mjs','// assets/roster.mjs');put('assets/roster.mjs','export function publishRoster() {return 1}');
  const head=commit('new');
  const found=scanConsumers(base,head,'assets/roster.mjs',{cwd:dir,extra:['publishRoster']});
  assert.deepEqual(found,['data/route.json','tests/extra.test.mjs','tests/new.test.mjs','tests/old.test.mjs']);
  assert.ok(!found.includes('tests/unrelated.test.mjs'));
  const owners=Object.fromEntries(found.filter(p=>p.startsWith('tests/')).map(p=>[p,'site-node']));
  const graph=granularImpact([{path:'assets/roster.mjs'}],{owners,consumers:p=>p==='assets/roster.mjs'?found:[]});
  assert.deepEqual(graph.files.map(row=>row.file),['tests/extra.test.mjs','tests/new.test.mjs','tests/old.test.mjs']);
  assert.deepEqual(graph.unresolved,['data/route.json']);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('CI-IMPACT-01 exact granular planner resolves actual Git inventories and refuses deleted or unreviewed coverage',async()=>{
 const {exactGranular,advisoryDecision}=await import('../tools/ci-impact-selection.mjs');
 const dir=mkdtempSync(join(tmpdir(),'fc-granular-exact-')),previous=process.cwd();
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const put=(path,body)=>{const file=join(dir,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,body)};
 const commit=message=>{git('add','-A');git('commit','-m',message);return git('rev-parse','HEAD')};
 const owners={'tests/match-first-paint-browser.mjs':'support','tests/fe-02-responsive-browser.mjs':'browser','tests/old.test.mjs':'site-node','tests/new.test.mjs':'site-node'};
 const writeOwners=o=>put('tools/ci-test-ownership.json',JSON.stringify({tests:o}));
 try{
  git('init');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','commit.gpgsign','false');
  writeOwners(owners);
  put('match-engine/package.json',JSON.stringify({scripts:{test:'node --test tests/small-sided-lab.test.mjs'}}));
  for(const path of ['small-sided-lab','lab-viewport-browser','action-labs-browser'])put('match-engine/tests/'+path+'.test.mjs','// fixture');
  put('assets/match-detail.js','export function paintMatchDetail() {}');
  for(const path of Object.keys(owners))put(path,path.includes('/old.')?'// paintMatchDetail':'// fixture');
  const base=commit('old');
  git('rm','tests/old.test.mjs');const after={...owners};delete after['tests/old.test.mjs'];writeOwners(after);
  put('assets/match-detail.js','export function paintMatchDetail() {return 1}');
  put('tests/new.test.mjs','// paintMatchDetail');
  const head=commit('new');
  process.chdir(dir);
  const changes=parseRawDiff(execFileSync('git',['diff','--raw','--no-abbrev','--no-renames','-z',base,head],{encoding:'utf8'}));
  const result=exactGranular({base,head,changes});
  assert.ok(result.files.some(row=>row.file==='tests/match-first-paint-browser.mjs'));
  assert.ok(result.files.some(row=>row.file==='tests/fe-02-responsive-browser.mjs'));
  assert.ok(result.files.some(row=>row.file==='tests/new.test.mjs'));
  assert.ok(!result.files.some(row=>row.file==='tests/old.test.mjs'));
  assert.ok(result.unresolved.includes('tests/old.test.mjs'));
  assert.equal(result.directOnly,false);
  assert.deepEqual(result.browserPlan['tests/fe-02-responsive-browser.mjs'].engines,['chromium','webkit']);
  assert.ok(result.symbols['assets/match-detail.js'].tokens.includes('paintMatchDetail'));
  const executed=result.files.map(row=>row.file);
  assert.equal(advisoryDecision({mode:'SCOPED',groups:['site','browser']},result,executed).status,'ADVISORY_HOLD');
  const known={directOnly:false,limited:false,unresolved:[],dynamic:[{reviewed:true,broad:false}]};
  assert.equal(advisoryDecision({mode:'SCOPED',groups:['browser']},known,['tests/match-first-paint-browser.mjs']).status,'ADVISORY_PASS');
  for(const patch of [{limited:true},{unresolved:['x']},{dynamic:[{reviewed:false,broad:false}]},{dynamic:[{reviewed:true,broad:true}]}])
   assert.equal(advisoryDecision({mode:'SCOPED',groups:['browser']},{...known,...patch},['x']).status,'ADVISORY_HOLD');
 }finally{process.chdir(previous);rmSync(dir,{recursive:true,force:true});}
});
