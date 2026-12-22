// Bounded file-process concurrency. Every unreviewed or changed test stays serial.
import {readdirSync,readFileSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {availableParallelism,totalmem} from 'node:os';
import {pathToFileURL} from 'node:url';
import review from './ci-opt-01-node-review.json' with {type:'json'};

// Fingerprints cover every reviewed executable and read-only input. A
// stale group falls back independently; no test can disappear from FULL.
const validPath=p=>typeof p==='string'&&/^[a-zA-Z0-9_.\/-]+$/.test(p)&&!p.split('/').some(x=>!x||x==='.'||x==='..');
function regularRead(path){
 if(!lstatSync(path).isFile())throw Error('not a regular file');
 return readFileSync(path);
}
export function blobFingerprint(bytes){
 const data=Buffer.from(bytes);
 return createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
}
export function buildPlan({read=regularRead,list=readdirSync,policy=review}={}){
 const files=list('tests').filter(x=>x.endsWith('.test.mjs')).sort().map(x=>'tests/'+x);
 if(!files.length)throw Error('No Node test files discovered; refusing a false FULL pass');
 const invalidFingerprints=[],parallel=[],cache=new Map();
 const validPolicy=policy?.version===2&&policy.algorithm==='git-blob-sha1'&&
  policy.suites&&typeof policy.suites==='object'&&!Array.isArray(policy.suites);
 if(!validPolicy)invalidFingerprints.push({path:'tools/ci-opt-01-node-review.json',reason:'invalid-review',test:null});
 else for(const [test,inputs] of Object.entries(policy.suites)){
  if(!files.includes(test)||!inputs||typeof inputs!=='object'||Array.isArray(inputs)||
     !Object.hasOwn(inputs,test)||!Object.entries(inputs).every(([p,h])=>validPath(p)&&typeof h==='string'&&/^[a-f0-9]{40}$/.test(h))){
   invalidFingerprints.push({path:test,reason:'invalid-review',test});continue;
  }
  let valid=true;
  for(const [path,hash] of Object.entries(inputs)){
   if(!cache.has(path)){
    try{cache.set(path,blobFingerprint(read(path)));}catch{cache.set(path,null);}
   }
   const actual=cache.get(path);
   if(actual!==hash){valid=false;invalidFingerprints.push({path,reason:actual===null?'unavailable':'content-changed',test});}
  }
  if(valid)parallel.push(test);
 }
 return {total:files.length,parallel:parallel.sort(),serial:files.filter(x=>!parallel.includes(x)),reviewValid:invalidFingerprints.length===0,invalidFingerprints};
}

// The heavy pair has a separate exact-tree guard; it never shares a lane
// with ordinary tests. Diagnostic runs remain explicitly opt-in.
const heavyFiles=['tests/club-pages-browser.test.mjs','tests/theme-browser.test.mjs'];
const heavySuites=['site-club-chrome','site-theme-chrome'];
export function parseHeavyTrial(tap){
 const count=label=>{
  const matches=[...tap.matchAll(new RegExp('^# '+label+' (\\d+)$','gm'))];
  if(matches.length!==1)throw Error('Missing or ambiguous heavy TAP '+label);
  return Number(matches[0][1]);
 };
 if(count('tests')!==4||count('pass')!==4||
    ['fail','cancelled','skipped','todo'].some(label=>count(label)!==0))
  throw Error('Incomplete heavy browser coverage');
 const profiles=[...tap.matchAll(/^# CHROME_PROFILE\|(.+)$/gm)].map(m=>JSON.parse(m[1]));
 if(profiles.length!==heavySuites.length||
    heavySuites.some(s=>profiles.filter(p=>p?.suite===s).length!==1)||
    profiles.some(p=>!Number.isFinite(p?.wallMs)||p.wallMs<=0))
  throw Error('Missing or invalid heavy Chrome profiles');
 return {tests:4,profiles:profiles.sort((a,b)=>a.suite.localeCompare(b.suite))};
}
// Paired diagnostic on PR head be2df98 (run 46329607651).
// The four CI policy/evidence files below may record its result. All other
// tracked paths, modes and blobs must match, including dynamic inputs.
const heavyTreePin='9c074e82ea3e4f21691ad2dbfae4fa9aef624ead';
const heavyPolicyFiles=new Set(['tools/ci-opt-01-node-runner.mjs','tools/ci-opt-01-node-review.json',
 'tests/ci-opt-01-node-runner.test.mjs','docs/ci/README.md']);
// External operator controls are reserved by purpose, regardless of namespace.
const forbiddenHeavyEnv=/^(?:[A-Z][A-Z0-9]*_(?:ADMIN_API_TARGET|ADMIN_API_POOL|DEV_LAN|DEV_LAN_HOST|DEV_OPERATOR_SOURCE|CLUB_QA_DIR)|CLUB_FIXTURES_QA_DIR)$/;
export const hasHeavyEnv=(env,eligibility=false)=>Object.keys(env).some(key=>Boolean(env[key])&&(forbiddenHeavyEnv.test(key)||(eligibility&&key!=='FC_CI_SERIAL_CHROME'&&/^[A-Z][A-Z0-9]*_CI_SERIAL_CHROME$/.test(key))));
export function heavyTreeFingerprint(tree){
 const rows=tree.split('\0').filter(Boolean);
 const seen=new Set(),kept=[];
 for(const row of rows){
  const m=/^(100644|100755|120000|160000) (blob|commit) ([a-f0-9]{40})\t([^\r\n\t]+)$/.exec(row);
  if(!m||seen.has(m[4]))throw Error('Invalid tracked tree inventory');
  seen.add(m[4]);
  if(heavyPolicyFiles.has(m[4])){
   if(m[1]!=='100644'||m[2]!=='blob')throw Error('Invalid policy file mode');
  }else kept.push(row);
 }
 if(!kept.length||[...heavyPolicyFiles].some(p=>!seen.has(p)))throw Error('Incomplete tracked tree inventory');
 return blobFingerprint(Buffer.from(kept.sort().join('\n')+'\n'));
}
export function heavyEligibility({treePin,clean,env={},platform,node,chrome,cpu,memory}={}){
 if(treePin!==heavyTreePin||clean!==true)return 'unreviewed-or-dirty-tree';
 if(env.GITHUB_ACTIONS!=='true'||hasHeavyEnv(env,true))return 'unreviewed-or-external-environment';
 if(platform!=='linux'||node!=='v22.23.5'||chrome!=='Google Chrome 158.0.8127.36')return 'unreviewed-runtime';
 if(!Number.isFinite(cpu)||cpu<4||!Number.isFinite(memory)||memory<15*1024**3)return 'insufficient-runner-capacity';
 return 'reviewed-heavy-pair';
}
function heavyGit(...args){
 const r=spawnSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024,timeout:30000});
 if(r.error||r.status!==0)throw Error('Git verification failed');
 return r.stdout;
}
function currentHeavyEligibility(){
 try{
  const clean=heavyGit('status','--porcelain','--untracked-files=all')==='';
  const treePin=heavyTreeFingerprint(heavyGit('ls-tree','-r','-z','--full-tree','HEAD'));
  const chrome=process.env.CHROME_BIN?spawnSync(process.env.CHROME_BIN,['--version'],{encoding:'utf8',timeout:4000}):null;
  return heavyEligibility({treePin,clean,env:process.env,platform:process.platform,node:process.version,
   chrome:chrome?.status===0&&!chrome.error?chrome.stdout.trim():null,cpu:availableParallelism(),memory:totalmem()});
 }catch{return 'unavailable-heavy-proof';}
}
export function selectHeavyLane(plan,reason){
 const eligible=reason==='reviewed-heavy-pair'&&heavyFiles.every(f=>plan.serial.includes(f)&&!plan.parallel.includes(f));
 const heavy=eligible?[...heavyFiles]:[];
 return {heavy,serial:plan.serial.filter(f=>!heavy.includes(f)),reason:eligible?reason:reason==='reviewed-heavy-pair'?'incomplete-heavy-pair':reason};
}

function heavyBenchmark(){
 if(hasHeavyEnv(process.env))throw Error('Heavy benchmark requires isolated local preview and no shared screenshot output');
 const git=(...args)=>{
  const result=spawnSync('git',args,{encoding:'utf8'});
  if(result.error||result.status!==0)throw Error('Git verification failed');
  return result.stdout.trim();
 };
 const head=git('rev-parse','HEAD');
 if(!/^[a-f0-9]{40}$/.test(head)||git('status','--porcelain','--untracked-files=all'))
  throw Error('Heavy benchmark requires a clean exact checkout');
 if(!process.env.CHROME_BIN)throw Error('Set CHROME_BIN to the exact browser executable');
 const chrome=spawnSync(process.env.CHROME_BIN,['--version'],{encoding:'utf8',timeout:4000});
 if(chrome.error||chrome.status!==0||!chrome.stdout.trim())throw Error('Cannot verify Chrome version');
 const order=process.argv.includes('--parallel-first')?[2,1]:[1,2],pair={};
 for(const n of order){
  pair[n]=run(heavyFiles,n,{capture:true,heavy:true});
  if(git('rev-parse','HEAD')!==head||git('status','--porcelain','--untracked-files=all'))
   throw Error('Benchmark checkout changed during execution');
 }
 console.log('CI_OPT_06_HEAVY_TRIAL|'+JSON.stringify({head,chrome:chrome.stdout.trim(),node:process.version,platform:process.platform,order,serial:pair[1],parallel:pair[2]}));
}

function run(files,concurrency,{capture=false,heavy=false}={}){
 if(!files.length)return {milliseconds:0,tests:0};
 const start=performance.now();
 const result=spawnSync(process.execPath,['--test','--test-reporter=tap','--test-concurrency='+concurrency,...files],{
  stdio:capture?'pipe':'inherit',encoding:'utf8',maxBuffer:heavy?64*1024*1024:32*1024*1024,...(heavy?{timeout:15*60*1000}:{})
 });
 if(result.error||result.status!==0){
  if(capture)process.stderr.write((result.stdout||'')+(result.stderr||''));
  throw Error('Node lane failed: '+(result.error?.message||result.status));
 }
 if(heavy){
  try{const proof=parseHeavyTrial(result.stdout);process.stdout.write(result.stdout);return {milliseconds:Math.round(performance.now()-start),...proof};}
  catch(error){process.stderr.write((result.stdout||'')+(result.stderr||''));throw error;}
 }
 const tests=capture?Number(result.stdout.match(/^# tests (\d+)$/m)?.[1]):null;
 if(capture&&(!tests||!/^# fail 0$/m.test(result.stdout)))throw Error('Missing complete passing TAP summary');
 return {milliseconds:Math.round(performance.now()-start),tests};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const plan=buildPlan();
 console.log('Node partition: '+JSON.stringify(plan));
 if(process.argv.includes('--benchmark-heavy')){
  heavyBenchmark();
 }else if(process.argv.includes('--benchmark')){
  if(!plan.reviewValid||!plan.parallel.length)throw Error('Audit fingerprints changed; re-audit before a controlled parallel trial');
  const trials=[];
  for(let i=0;i<3;i++){
   // Alternate order to reduce warm-cache bias; never run overlapping lanes.
   const pair={};
   for(const n of (i%2?[2,1]:[1,2]))pair[n]=run(plan.parallel,n,{capture:true});
   if(pair[1].tests!==pair[2].tests)throw Error('Serial/parallel coverage mismatch');
   trials.push({serial:pair[1],parallel:pair[2]});
  }
  console.log('CI-OPT-01 controlled trials: '+JSON.stringify(trials));
 }else{
  const selected=selectHeavyLane(plan,currentHeavyEligibility());
  console.log('CI_OPT_06_HEAVY_PLAN|'+JSON.stringify({files:selected.heavy,reason:selected.reason}));
  if(selected.heavy.length){
   const before=heavyGit('rev-parse','HEAD');
   const result=run(selected.heavy,2,{capture:true,heavy:true});
   if(heavyGit('rev-parse','HEAD')!==before||heavyGit('status','--porcelain','--untracked-files=all')!=='')
    throw Error('Heavy lane changed the exact checkout');
   console.log('CI_OPT_06_SITE_LANE|'+JSON.stringify({lane:'heavy-parallel',files:selected.heavy.length,elapsedMs:result.milliseconds,tests:result.tests}));
  }
  const audited=run(plan.parallel,2);
  console.log('CI_OPT_06_SITE_LANE|'+JSON.stringify({lane:'audited-parallel',files:plan.parallel.length,elapsedMs:audited.milliseconds,reviewValid:plan.reviewValid}));
  const conservative=run(selected.serial,1);
  console.log('CI_OPT_06_SITE_LANE|'+JSON.stringify({lane:'conservative-serial',files:selected.serial.length,elapsedMs:conservative.milliseconds,reviewValid:plan.reviewValid}));
  console.log('FULL Node partition PASS: '+plan.total+' files; no files excluded.');
 }
}
