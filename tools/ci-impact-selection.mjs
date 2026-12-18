// CI-IMPACT-01: development feedback only. Never emits the required CI Result.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {planExact,domains,parseRawDiff} from './ci-impact-planner.mjs';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024});
const ciPaths=new Set(['.github/workflows/ci-general.yml','.github/workflows/ci-periodic-full.yml','.github/workflows/ci-selective.yml','tools/ci-impact-selection.mjs','tests/ci-impact-planner.test.mjs','tests/ci-general-contract.test.mjs','docs/ci/ci-impact-01.md']);
const ciTests=['tests/ci-impact-planner.test.mjs','tests/ci-general-contract.test.mjs'];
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
 return {mode:'SCOPED',groups,files,reason:'Reviewed consumer closure; General groups only, exhaustive regression deferred'};
}
function run(command,args,options={}){
 const r=spawnSync(command,args,{stdio:'inherit',...options});
 if(r.error)throw r.error;
 assert.equal(r.status,0,command+' '+args.join(' ')+' failed');
}
function execute(groups){
 const node=(...args)=>run(process.execPath,args);
 const npm=(...args)=>run('npm',args);
 if(groups.includes('ci')){node('--test','--test-concurrency=1',...ciTests);return;}
 if(groups.includes('documentation'))return;
 node('tools/ci-discovery.mjs');
 if(groups.includes('site')){node('tools/ci-general.mjs','syntax');node('tools/generate-app-pages.mjs','--check');node('tools/ci-general.mjs','site');}
 if(groups.some(g=>['backend','runtime','browser'].includes(g)))npm('--prefix','backend','ci','--prefer-offline','--no-audit','--no-fund');
 if(groups.includes('backend')){
  npm('--prefix','backend','run','typecheck');npm('--prefix','backend','run','test:contracts');
  node('--test','backend/tests/import-graph.test.mjs');
  run('python3',['-m','unittest','discover','-s','backend/tests','-p','test_*migration.py','-v']);
  node('--experimental-strip-types','backend/tools/rf04-floor-evidence.mts');
 }
 if(groups.includes('runtime')){
  node('tools/ci-general.mjs','runtime');
  node('--experimental-strip-types','--test','backend/tests/formation-backfill-world.test.mts');
 }
 if(groups.includes('engine')){npm('--prefix','match-engine','ci','--prefer-offline','--no-audit','--no-fund');node('tools/ci-general.mjs','engine');}
 if(groups.includes('browser')){
  npm('install','--no-save','--no-package-lock','--no-audit','--no-fund','playwright@1.58.2');
  run('npx',['playwright','install','--with-deps','chromium']);
  node('--experimental-strip-types','tools/ci-general-browser.mjs');
 }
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
 const record={...selection,base,head,tree:git('rev-parse','HEAD^{tree}').trim(),selected:plan.selected,excluded:plan.excluded,mergeCertification:'NOT_CERTIFIED'};
 console.log('CI_IMPACT_PLAN '+JSON.stringify(record));
 if(summary)appendFileSync(summary,'## Selective CI — '+selection.mode+'\n\nDevelopment feedback only; not merge certification.\n\n'+selection.reason+'\n\nSelected groups: '+selection.groups.join(', ')+'\n\nExcluded groups: '+['ci','documentation','site','backend','runtime','engine','browser'].filter(x=>!selection.groups.includes(x)).join(', ')+'\n');
 assert.notEqual(selection.mode,'HOLD','Unreviewed impact; no automatic FULL');
 git('diff','--check',base,head);
 execute(selection.groups);
 console.log('CI_IMPACT_EXECUTED '+JSON.stringify({head,base,tree:record.tree,groups:selection.groups,status:'ADVISORY_PASS'}));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main();
