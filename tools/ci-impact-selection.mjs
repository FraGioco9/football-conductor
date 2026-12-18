// CI-IMPACT-01: development feedback only. Never emits the required CI Result.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {posix} from 'node:path';
import {engineSchedule} from './ci-general.mjs';
import {classifyImpact} from './ci-opt-01-impact.mjs';
import {planExact,domains,parseRawDiff} from './ci-impact-planner.mjs';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024});
const ciPaths=new Set(['.github/workflows/ci-general.yml','.github/workflows/ci-periodic-full.yml','.github/workflows/ci-selective.yml','tools/ci-impact-selection.mjs','tests/ci-impact-planner.test.mjs','tests/ci-general-contract.test.mjs','docs/ci/ci-impact-01.md','.github/workflows/manual-cloudflare-dev-preview.yml','tests/cloudflare-preview-package-workflow.test.mjs']);
const ciTests=['tests/ci-impact-planner.test.mjs','tests/ci-general-contract.test.mjs','tests/cloudflare-preview-package-workflow.test.mjs'];
// The reviewed domain graph is reused rather than inferring safety from basename matches.
export function select(plan,{base,head}){
 assert.ok(sha(base)&&sha(head)&&base!==head,'Invalid exact revision pair');
 assert.equal(plan.base,base);assert.equal(plan.head,head);
 const changes=plan.changes;
 assert.ok(Array.isArray(changes)&&changes.length,'Missing exact diff');
 const all=[...plan.selected,...plan.excluded];
 assert.deepEqual(all.map(x=>x.domain).sort(),[...domains].sort(),'Invalid domain partition');
 assert.ok(all.every(x=>typeof x.reason==='string'&&x.reason.length));
 const files=changes.map(x=>x.path);
 const reviewedCi=changes.every(x=>ciPaths.has(x.path)&&['A','M'].includes(x.status)&&x.newMode==='100644'&&(x.status==='A'?x.oldMode==='000000':x.oldMode===x.newMode));
 if(reviewedCi)return {mode:'CI_CONTRACTS',groups:['ci'],files,reason:'CI policy changed: contract checks only; FULL deferred to pre-merge'};
 if(plan.mode!=='scoped')return {mode:'HOLD',groups:[],files,reason:plan.selected[0]?.reason||'Unreviewed impact'};
 if(plan.areas.length===1&&plan.areas[0]==='documentation')return {mode:'SCOPED',groups:['documentation'],files,reason:'Reviewed documentation only'};
 const picked=new Set(plan.selected.map(x=>x.domain));
 const groups=[];
 if(picked.has('site')||picked.has('branding'))groups.push('site');
 if(picked.has('backend-contract')||picked.has('migration'))groups.push('backend');
 if(picked.has('backend-runtime')||picked.has('ongoing-world')||picked.has('backend-operator'))groups.push('runtime');
 if(picked.has('engine'))groups.push('engine');
 if(picked.has('browser')||picked.has('admin-browser')||picked.has('visual'))groups.push('browser');
 if(groups.length===0||groups.length>=5)return {mode:'HOLD',groups:[],files,reason:'Impact cannot be narrowed to a strict subset of General groups'};
 return {mode:'SCOPED',groups,files,reason:'Reviewed consumer closure; per-file runner selection, exhaustive regression deferred'};
}
function run(command,args,options={}){
 const r=spawnSync(command,args,{stdio:'inherit',...options});
 if(r.error)throw r.error;
 assert.equal(r.status,0,command+' '+args.join(' ')+' failed');
}
// Per-file selection is advisory. Literal references are evidence of impact, never proof of absence.
const supportedOwners=new Set(['site-node','backend-contract','backend-runtime','backend-import','backend-operator','migration','engine']);
const accountBrowser=new Set(['player-safe-return','account-pages','account-feedback','account-usability','control-focus','profile-navigation','account-interaction','account-layout','competition-season-zero-club-links'].map(name=>'tests/'+name+'-browser.mjs'));
const publicBrowser=new Set(['tests/int24-browser-qa.mjs','tests/page-load-02-club-browser.mjs','tests/fe-05-visual-browser.mjs','tests/fe-02-responsive-browser.mjs','tests/clean-ui-03-webkit-iphone.mjs','tests/club-api-bfcache-browser.mjs','tests/competition-published-734-browser.mjs','tests/match-first-paint-browser.mjs']);
const browserSupported=p=>accountBrowser.has(p)||publicBrowser.has(p)||p==='tests/admin-settings-browser.mjs';
const runnable=(p,o)=>supportedOwners.has(o)||(o==='browser'&&browserSupported(p));
const codePath=p=>/\.(?:[cm]?js|[cm]?ts|py|html|css|json|sql|ya?ml)$/.test(p)&&!p.includes('..');
export function granularImpact(changes,{owners,consumers,anchors=[]}){
 const selected=new Map(),unresolved=new Set(),visited=new Set(),queue=changes.map(x=>({path:x.path,root:x.path}));
 for(const path of anchors)queue.push({path,root:'reviewed-area'});
 let limited=false;
 while(queue.length){
  const {path,root}=queue.shift();
  const key=root+'\0'+path;
  if(visited.has(key))continue;
  if(visited.size>=600){limited=true;break;}
  visited.add(key);
  const owner=owners[path];
  if(runnable(path,owner)){
   if(!selected.has(path))selected.set(path,{file:path,owner,reasons:new Set()});
   selected.get(path).reasons.add(root);
   // Test files can be fixtures for other tests; inspect both revisions too.
  }else if(owner&&owner!=='support')unresolved.add(path);
  if(!codePath(path)){unresolved.add(path);continue;}
  const hits=consumers(path);
  assert.ok(Array.isArray(hits)&&hits.every(codePath),'Malformed consumer inventory');
  if(!hits.length&&!owner)unresolved.add(path);
  for(const hit of hits)if(hit!==path&&(!runnable(path,owner)||/(?:^|\/)tests\//.test(hit)))queue.push({path:hit,root});
 }
 const files=[...selected.values()].map(row=>({...row,reasons:[...row.reasons].sort()})).sort((a,b)=>a.file.localeCompare(b.file));
 // A large closure is never converted into a complete automatic run.
 if(files.length>100)limited=true;
 return {files:limited?[]:files,unresolved:[...unresolved].sort(),limited};
}
function scanConsumers(base,head,path){
 const name=posix.basename(path);
 const stem=name.replace(/\.[^.]+$/,'');
 const needles=[...new Set([path,name,...(stem.length>=8&&!/^(?:index|manifest|package|README)$/i.test(stem)?[stem]:[])])];
 // Generic index/manifest names only use full path: dynamic references remain unproven.
 if(/^(?:index|manifest|package|README)\./i.test(name))needles.splice(1);
 const result=new Set();
 for(const ref of [base,head]){
  const scan=spawnSync('git',['grep','-I','-l','-z','-F',...needles.flatMap(n=>['-e',n]),ref,'--','assets','backend','match-engine','tests','tools','scripts','templates','account','admin','calendar','clubs','competitions','dashboard','guide','history','inbox','matches','players','profile','settings','transfers'],{encoding:'utf8',maxBuffer:32*1024*1024});
  if(scan.error||![0,1].includes(scan.status))throw Error('Bilateral consumer scan unavailable');
  for(const row of (scan.stdout||'').split('\0').filter(Boolean)){
   assert.ok(row.startsWith(ref+':'));
   const file=row.slice(ref.length+1);
   if(codePath(file)&&file!==path&&!file.startsWith('tools/ci-')&&!file.startsWith('tests/ci-')&&!/(?:^|\/)package(?:-lock)?\.json$/.test(file))result.add(file);
  }
 }
 return [...result].sort();
}
function inventoryAt(ref){
 const own=JSON.parse(git('show',ref+':tools/ci-test-ownership.json')).tests;
 const engine=engineSchedule(JSON.parse(git('show',ref+':match-engine/package.json')).scripts.test);
 for(const test of engine)own['match-engine/'+test]='engine';
 for(const file of publicBrowser) {if(own[file]==='support')own[file]='browser';}
 return own;
}
function exactGranular(plan){
 const before=inventoryAt(plan.base),after=inventoryAt(plan.head);
 const ownership={...before,...after};
 for(const file of Object.keys(before))if(after[file]&&after[file]!==before[file])throw Error('Changed test ownership: '+file);
 const tracked=new Set(git('ls-tree','-r','--name-only','-z',plan.head).split('\0'));
 const legacy=classifyImpact(plan.changes.map(x=>x.path));
 const memo=new Map();
 const result=granularImpact(plan.changes,{owners:ownership,anchors:legacy.mode==='targeted'?legacy.tests:[],consumers:path=>{
  if(!memo.has(path))memo.set(path,scanConsumers(plan.base,plan.head,path));
  return memo.get(path);
 }});
 for(const row of result.files)if(!tracked.has(row.file)||after[row.file]!==row.owner)result.unresolved.push(row.file);
 result.files=result.files.filter(row=>tracked.has(row.file)&&after[row.file]===row.owner);
 result.unresolved=[...new Set(result.unresolved)].sort();
 result.directOnly=plan.changes.every(c=>c.status==='M'&&c.oldMode==='100644'&&c.newMode==='100644'&&runnable(c.path,before[c.path])&&before[c.path]===after[c.path]);
 return result;
}
function execute(selection,granular){
 const node=(...args)=>run(process.execPath,args);
 const npm=(...args)=>run('npm',args);
 if(selection.groups.includes('ci')){node('--test','--test-concurrency=1',...ciTests);return ciTests;}
 if(selection.groups.includes('documentation'))return [];
 const group=owner=>granular.files.filter(x=>x.owner===owner).map(x=>x.file);
 const site=group('site-node'),contracts=group('backend-contract'),runtime=group('backend-runtime'),imports=group('backend-import'),migration=group('migration'),engine=group('engine'),operators=group('backend-operator'),browser=group('browser');
 if(site.length)node('--test','--test-concurrency=1',...site);
 if(contracts.length||runtime.length||imports.length||operators.length)npm('--prefix','backend','ci','--prefer-offline','--no-audit','--no-fund');
 if(contracts.length||imports.length)node('--experimental-strip-types','--test',...contracts,...imports);
 if(operators.length)node('--experimental-strip-types','--test',...operators);
 if(runtime.length)npm('--prefix','backend','test','--',...runtime.map(p=>p.slice('backend/'.length)));
 for(const path of migration)run('python3',['-m','unittest','discover','-s','backend/tests','-p',posix.basename(path),'-v']);
 if(engine.length){npm('--prefix','match-engine','ci','--prefer-offline','--no-audit','--no-fund');run(process.execPath,['--test',...engine.map(p=>p.slice('match-engine/'.length))],{cwd:'match-engine'});}
 if(browser.length){
  npm('install','--no-save','--no-package-lock','--no-audit','--no-fund','playwright@1.58.2','pixelmatch@7.1.0','pngjs@7.0.0');
  run('npx',['playwright','install','--with-deps','chromium','webkit']);
  const playwright=process.cwd()+'/node_modules/playwright/index.mjs';
  for(const file of browser.filter(p=>accountBrowser.has(p)||p==='tests/admin-settings-browser.mjs'))for(const engine of ['chromium','webkit']){
   run(process.execPath,['--experimental-strip-types',file],{env:{...process.env,FC_AUTH_BROWSER:engine,FC_ADMIN_ENGINE:engine,FC_ACCOUNT_PLAYWRIGHT:playwright,FC_PLAYER_PLAYWRIGHT:playwright,FC_ADMIN_PLAYWRIGHT:playwright}});
  }
  const files=browser.filter(p=>publicBrowser.has(p));
  if(files.length)run('bash',['-c',[
    'set -euo pipefail',
    'node tools/dev-standings-preview.mjs > /tmp/ci-impact-preview.log 2>&1 &',
    'pid=$!; trap \'kill "$pid" 2>/dev/null || true\' EXIT',
    'for i in $(seq 1 30); do if curl -fsS http://127.0.0.1:2000/competitions >/dev/null; then break; fi; sleep 1; done',
    'curl -fsS http://127.0.0.1:2000/competitions >/dev/null',
    'for file in "$@"; do case "$file" in',
    'tests/fe-02-responsive-browser.mjs) FC_BROWSER_ENGINE=chromium node "$file"; FC_BROWSER_ENGINE=webkit node "$file";;',
    'tests/club-api-bfcache-browser.mjs|tests/competition-published-734-browser.mjs) FC_BROWSER_ENGINE=webkit node "$file";;',
    '*) node "$file";; esac; done'
  ].join('\n'),'ci-impact-browser',...files]);
 }
 return granular.files.map(x=>x.file);
}
export function main(){
 const {PR_BASE_SHA:base,PR_HEAD_SHA:head,GITHUB_STEP_SUMMARY:summary}=process.env;
 assert.ok(sha(base)&&sha(head)&&base!==head);
 assert.equal(git('rev-parse','HEAD').trim(),head);
 // Diff only a verified ancestor pair; stale/diverged PRs must realign first.
 assert.equal(git('merge-base',base,head).trim(),base);
 const changes=parseRawDiff(git('diff','--raw','--no-abbrev','--no-renames','-z',base,head));
 const plan=planExact({base,head});
 assert.deepEqual(plan.changes,changes,'Planner diff does not match exact Git inventory');
 const selection=select(plan,{base,head});
 const special=selection.groups.some(g=>['ci','documentation'].includes(g));
 const granular=special?{files:[],unresolved:[],limited:false}:exactGranular(plan);
 const planned=selection.groups.includes('ci')?ciTests:granular.files.map(x=>x.file);
 const excluded=Object.keys(inventoryAt(head)).filter(file=>!planned.includes(file)).sort().map(file=>({file,reason:'Not selected for advisory exact-diff run; retained in applicable final inventories'}));
 const record={...selection,base,head,tree:git('rev-parse','HEAD^{tree}').trim(),granular,planned,excluded,mergeCertification:'NOT_CERTIFIED'};
 console.log('CI_IMPACT_PLAN '+JSON.stringify(record));
 git('diff','--check',base,head);
 const executed=execute(selection,granular);
 const hold=!special&&((selection.mode==='HOLD'&&!granular.directOnly)||granular.limited||granular.unresolved.length>0||!executed.length||selection.groups.includes('browser'));
 const status=hold?'ADVISORY_HOLD':'ADVISORY_PASS';
 if(summary)appendFileSync(summary,'## Selective CI — '+status+'\n\nDevelopment feedback only; not merge certification.\n\nExecuted files: '+(executed.join(', ')||'none')+'\n\nUnresolved/deferred consumers: '+(granular.unresolved.join(', ')||'none')+'\n\nExhaustive and unreviewed nonliteral/browser coverage remains pre-merge only.\n');
 console.log('CI_IMPACT_EXECUTED '+JSON.stringify({head,base,tree:record.tree,executed,unresolved:granular.unresolved,status}));
 assert.ok(!hold,'HOLD: dependency closure is incomplete or broad; no automatic FULL');

}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main();
