// CI-IMPACT-01: development feedback only. Never emits the required CI Result.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {posix} from 'node:path';
import {engineSchedule} from './ci-general.mjs';
import {classifyImpact} from './ci-opt-01-impact.mjs';
import {planExact,domains,parseRawDiff} from './ci-impact-planner.mjs';
import {browserImpact,browserExecution,browserRunners,engineBrowser,publicBrowser} from './ci-impact-browser.mjs';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024});
const ciPaths=new Set(['.github/workflows/ci-general.yml','.github/workflows/ci-periodic-full.yml','.github/workflows/ci-selective.yml','tools/ci-impact-selection.mjs','tools/ci-impact-browser.mjs','tests/ci-impact-planner.test.mjs','tests/ci-general-contract.test.mjs','docs/ci/ci-impact-01.md','.github/workflows/manual-cloudflare-dev-preview.yml','tests/cloudflare-preview-package-workflow.test.mjs']);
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
const runnable=(p,o)=>supportedOwners.has(o)||(o==='browser'&&browserRunners.includes(p))||(o==='engine-browser'&&engineBrowser.includes(p));
const codePath=p=>/\.(?:[cm]?js|[cm]?ts|py|html|css|json|sql|ya?ml|toml|csv|svg|webp|png|jpe?g|ico)$/.test(p)&&!p.split('/').some(v=>v==='..'||v==='.')&&!p.startsWith('/');
export function granularImpact(changes,{owners,consumers,anchors=[]}){
 const selected=new Map(),unresolved=new Set(),visited=new Set(),queue=changes.map(x=>({path:x.path,root:x.path}));
 for(const anchor of anchors){const row=typeof anchor==='string'?{path:anchor,root:'reviewed-area'}:anchor;assert.ok(codePath(row.path)&&typeof row.root==='string');queue.push(row);}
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
// Nonliteral inputs: extract only named, bounded tokens from both exact source blobs.
// These add candidate consumers; absent tokens never prove a closed dependency boundary.
export function dependencyTokens(source){
 assert.equal(typeof source,'string');
 const tokens=new Set();
 const patterns=[
  /\bexport\s+(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]{7,})/g,
  /['"`](\/api\/[a-zA-Z0-9_/-]{6,})['"`]/g,
  /\b(?:CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?|ALTER\s+TABLE\s+|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?|REFERENCES\s+)([a-zA-Z_][\w]{5,})/gi
 ];
 for(const pattern of patterns)for(const match of source.matchAll(pattern))tokens.add(match[1]);
 const sorted=[...tokens].sort();
 return {tokens:sorted.slice(0,32),limited:sorted.length>32};
}
export function scanConsumers(base,head,path,{cwd,extra=[]}={}){
 const name=posix.basename(path);
 const stem=name.replace(/\.[^.]+$/,'');
 const needles=[...new Set([path,name,...(stem.length>=8&&!/^(?:index|manifest|package|README)$/i.test(stem)?[stem]:[])])];
 // Generic index/manifest names only use full path: dynamic references remain unproven.
 if(/^(?:index|manifest|package|README|crest)\./i.test(name)||/\.(?:webp|png|jpe?g|ico)$/.test(name))needles.splice(1);
 for(const token of extra){assert.ok(typeof token==='string'&&token.length>=6&&!/[\r\n\0]/.test(token));if(!needles.includes(token))needles.push(token);}
 const result=new Set();
 for(const ref of [base,head]){
  const scan=spawnSync('git',['grep','-I','-l','-z','-F',...needles.flatMap(n=>['-e',n]),ref,'--'],{cwd,encoding:'utf8',maxBuffer:32*1024*1024});
  if(scan.error||![0,1].includes(scan.status))throw Error('Bilateral consumer scan unavailable');
  for(const row of (scan.stdout||'').split('\0').filter(Boolean)){
   assert.ok(row.startsWith(ref+':'));
   const file=row.slice(ref.length+1);
   if(codePath(file)&&file!==path&&!file.startsWith('tools/ci-')&&(!file.startsWith('tests/ci-')||file==='tests/ci-opt-01-browser-smoke.mjs'||file==='tests/ci-opt-01-browser-cases.mjs')&&!/(?:^|\/)package(?:-lock)?\.json$/.test(file))result.add(file);
  }
 }
 return [...result].sort();
}
function inventoryAt(ref){
 const own=JSON.parse(git('show',ref+':tools/ci-test-ownership.json')).tests;
 const engine=engineSchedule(JSON.parse(git('show',ref+':match-engine/package.json')).scripts.test);
 for(const test of engine)own['match-engine/'+test]='engine';
 for(const file of publicBrowser) {if(own[file]==='support')own[file]='browser';}
 for(const file of engineBrowser){git('cat-file','-e',ref+':'+file);own[file]='engine-browser';}
 for(const [file,owner] of Object.entries(own))if(owner==='browser')assert.ok(browserRunners.includes(file),'Missing explicit browser disposition: '+file);
 return own;
}
export function exactGranular(plan){
 const before=inventoryAt(plan.base),after=inventoryAt(plan.head);
 const ownership={...before,...after};
 for(const file of Object.keys(before))if(after[file]&&after[file]!==before[file])throw Error('Changed test ownership: '+file);
 const tracked=new Set(git('ls-tree','-r','--name-only','-z',plan.head).split('\0'));
 const legacy=classifyImpact(plan.changes.map(x=>x.path));
 const memo=new Map();
 const dynamic=plan.changes.map(row=>({path:row.path,...browserImpact(row.path)}));
 const anchors=legacy.mode==='targeted'?legacy.tests:[];
 const rootRows=new Map(dynamic.map(row=>[row.path,row]));
 const symbols=new Map();
 for(const change of plan.changes){
  if(!/\.(?:[cm]?js|[cm]?ts|sql)$/.test(change.path))continue;
  const tokens=new Set();let limited=false;
  for(const [ref,mode] of [[plan.base,change.oldMode],[plan.head,change.newMode]]){
   if(mode==='000000')continue;
   if(!['100644','100755'].includes(mode)){limited=true;continue;}
   const source=git('show',ref+':'+change.path);
   const report=dependencyTokens(source);
   report.tokens.forEach(token=>tokens.add(token));limited||=report.limited;
  }
  symbols.set(change.path,{tokens:[...tokens].sort().slice(0,32),limited:limited||tokens.size>32});
 }
 const result=granularImpact(plan.changes,{owners:ownership,anchors,consumers:path=>{
  if(!memo.has(path))memo.set(path,[...new Set([...scanConsumers(plan.base,plan.head,path,{extra:symbols.get(path)?.tokens||[]}),...(rootRows.get(path)?.files||[])])]);
  return memo.get(path);
 }});
 for(const row of result.files)if(!tracked.has(row.file)||after[row.file]!==row.owner)result.unresolved.push(row.file);
 result.files=result.files.filter(row=>tracked.has(row.file)&&after[row.file]===row.owner);
 const browserPlan=Object.fromEntries(result.files.filter(row=>['browser','engine-browser'].includes(row.owner)).map(row=>[row.file,browserExecution(row.file,plan.changes)]));
 for(const [file,runner] of Object.entries(browserPlan))if(runner.kind==='deferred')result.unresolved.push(file);
 result.files=result.files.filter(row=>browserPlan[row.file]?.kind!=='deferred');
 result.browserPlan=browserPlan;
 result.dynamic=dynamic;
 result.symbols=Object.fromEntries(symbols);
 for(const [path,report] of symbols)if(report.limited)result.unresolved.push(path+' (symbol budget exceeded)');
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
 const site=group('site-node'),contracts=group('backend-contract'),runtime=group('backend-runtime'),imports=group('backend-import'),migration=group('migration'),engine=group('engine'),operators=group('backend-operator'),browser=group('browser'),engineUI=group('engine-browser');
 if(site.length)node('--test','--test-concurrency=1',...site);
 if(contracts.length||runtime.length||imports.length||operators.length||browser.some(file=>granular.browserPlan[file]?.kind==='lifecycle'))npm('--prefix','backend','ci','--prefer-offline','--no-audit','--no-fund');
 if(contracts.length||imports.length)node('--experimental-strip-types','--test',...contracts,...imports);
 if(operators.length)node('--experimental-strip-types','--test',...operators);
 if(runtime.length)npm('--prefix','backend','test','--',...runtime.map(p=>p.slice('backend/'.length)));
 for(const path of migration)run('python3',['-m','unittest','discover','-s','backend/tests','-p',posix.basename(path),'-v']);
 if(engine.length||engineUI.length)npm('--prefix','match-engine','ci','--prefer-offline','--no-audit','--no-fund');
 if(engine.length)run(process.execPath,['--test',...engine.map(p=>p.slice('match-engine/'.length))],{cwd:'match-engine'});
 for(const file of engineUI)node('--test',file);
 if(browser.length){
  npm('install','--no-save','--no-package-lock','--no-audit','--no-fund','playwright@1.58.2','pixelmatch@7.1.0','pngjs@7.0.0');
  run('npx',['playwright','install','--with-deps','chromium','webkit']);
  const playwright=process.cwd()+'/node_modules/playwright/index.mjs';
  for(const file of browser.filter(p=>granular.browserPlan[p].kind==='account'))for(const engine of ['chromium','webkit']){
   run(process.execPath,['--experimental-strip-types',file],{env:{...process.env,FC_AUTH_BROWSER:engine,FC_ADMIN_ENGINE:engine,FC_ACCOUNT_PLAYWRIGHT:playwright,FC_PLAYER_PLAYWRIGHT:playwright,FC_ADMIN_PLAYWRIGHT:playwright}});
  }
  for(const file of browser.filter(p=>granular.browserPlan[p].kind==='lifecycle')){
   // Disposable local Worker only. Do not allow PR body or environment to opt into the separate audit.
   run(process.execPath,['--experimental-strip-types',file],{env:{...process.env,FC_ADMIN_PLAYWRIGHT:playwright,FC_LOCAL_API_AUDIT:'0',GITHUB_EVENT_NAME:'ci_impact_selective',WRANGLER_SEND_METRICS:'false'}});
  }
  const commands=[];
  for(const file of browser){
   const spec=granular.browserPlan[file];
   if(spec.kind==='area')for(const area of spec.areas)commands.push([file,'chromium',area]);
   if(spec.kind==='preview')for(const engine of spec.engines||['chromium'])commands.push([file,engine,'']);
  }
  if(commands.length)run('bash',['-c',[
    'set -euo pipefail',
    'node tools/dev-standings-preview.mjs > /tmp/ci-impact-preview.log 2>&1 &',
    'pid=$!; trap \'kill "$pid" 2>/dev/null || true\' EXIT',
    'for i in $(seq 1 30); do if curl -fsS http://127.0.0.1:2000/competitions >/dev/null; then break; fi; sleep 1; done',
    'curl -fsS http://127.0.0.1:2000/competitions >/dev/null',
    'while (( $# )); do file="$1"; engine="$2"; area="$3"; shift 3; FC_BROWSER_ENGINE="$engine" FC_TARGET_AREA="$area" node "$file"; done'
  ].join('\n'),'ci-impact-browser',...commands.flat()]);

 }
 return granular.files.map(x=>x.file);
}
export function advisoryDecision(selection,granular,executed){
 if(selection.groups.some(g=>['ci','documentation'].includes(g)))return {status:'ADVISORY_PASS',reasons:[]};
 const reasons=[];
 if(selection.mode==='HOLD'&&!granular.directOnly)reasons.push('Unverified reviewed-domain closure');
 if(granular.limited)reasons.push('Traversal or test budget exceeded');
 if(granular.unresolved.length)reasons.push('Unresolved or deferred dependencies');
 if(!executed.length)reasons.push('No applicable tests executed');
 if(granular.dynamic.some(row=>row.broad))reasons.push('Shared nonliteral inputs require final coverage');
 if(selection.groups.includes('browser')&&!granular.directOnly&&granular.dynamic.some(row=>!row.reviewed))reasons.push('Unreviewed browser boundary');
 return {status:reasons.length?'ADVISORY_HOLD':'ADVISORY_PASS',reasons};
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
 const inventory=inventoryAt(head);
 const excluded=Object.keys(inventory).filter(file=>!planned.includes(file)).sort().map(file=>({file,reason:granular.browserPlan?.[file]?.reason||(inventory[file]==='manual'?'Explicit manual diagnostic; never auto-selected':inventory[file]==='support'?'Support input, not a standalone suite':'Not selected for advisory exact-diff run; retained in applicable final inventories')}));
 const record={...selection,base,head,tree:git('rev-parse','HEAD^{tree}').trim(),granular,planned,excluded,mergeCertification:'NOT_CERTIFIED'};
 console.log('CI_IMPACT_PLAN '+JSON.stringify(record));
 git('diff','--check',base,head);
 const executed=execute(selection,granular);
 const {status,reasons}=advisoryDecision(selection,granular,executed);
 const hold=status==='ADVISORY_HOLD';
 if(summary)appendFileSync(summary,'## Selective CI — '+status+'\n\nDevelopment feedback only; not merge certification.\n\nExecuted files: '+(executed.join(', ')||'none')+'\n\nUnresolved/deferred consumers: '+(granular.unresolved.join(', ')||'none')+'\n\nExhaustive and unreviewed nonliteral/browser coverage remains pre-merge only.\n');
 console.log('CI_IMPACT_EXECUTED '+JSON.stringify({head,base,tree:record.tree,executed,unresolved:granular.unresolved,status,reasons}));
 assert.ok(!hold,'HOLD: dependency closure is incomplete or broad; no automatic FULL');

}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main();
