#!/usr/bin/env node
// AI-HARNESS-07: Deterministic local backend validation runner, dependency-aware
// test selector, diagnostics formatter, and self-correction circuit breaker.
// Pure Node.js 22, zero external dependencies, Windows 11/PowerShell + Linux compatible.
// Strictly local-only: never touches remote DEV/Production D1 or R2, never replaces
// GitHub Actions FULL certification (`ci-general.yml` / `CI Result`).
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseTestCounts,extractDiagnostics} from './compact-check.mjs';
import {diagnose} from './ci-diagnostics.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const BACKEND_DIR=join(ROOT,'backend');
const OWNERSHIP_PATH=join(ROOT,'tools','ci-test-ownership.json');
const GENERAL_SCOPE_PATH=join(ROOT,'tools','ci-general-scope.json');

export const CHECK_STATUSES=Object.freeze(['PASS','FAIL','PENDING','UNKNOWN']);
export const FAILURE_CAUSES=Object.freeze([
 'assertion',
 'application',
 'environment',
 'configuration',
 'timeout',
 'infrastructure',
 'unknown'
]);

export const MODES=Object.freeze(['plan','quick','affected','full']);
export const SLOW_SUITES=Object.freeze([
 'backend/tests/progression-career.test.ts',
 'backend/tests/lineup-season56-e2e-runtime.test.ts'
]);
export const RF04_POSITIVE_WRITER_SUITES=Object.freeze([
 'backend/tests/players-generation-runtime.test.ts',
 'backend/tests/player-portrait-runtime.test.ts'
]);

const CRITICAL_EXACT=new Set([
 'backend/src/world-repository.ts',
 'backend/src/index.ts',
 'backend/src/http-admin.ts',
 'backend/src/http-player.ts',
 'backend/src/http-contract.ts',
 'backend/src/database.ts',
 'backend/src/atomic-guard.ts',
 'backend/src/command-guards.ts',
 'backend/src/unified-admin-authorization.ts',
 'backend/src/session-repository.ts',
 'backend/src/player-auth.ts',
 'backend/package.json',
 'backend/package-lock.json',
 'backend/tsconfig.json',
 'backend/vitest.config.mts',
 'backend/wrangler.toml',
 'backend/tools/run-contracts.mjs',
 'backend/tools/run-rf04-runtime-profiles.mjs',
 'backend/tools/db-integrity-check.mjs',
 'tools/backend-check.mjs',
 'assets/sporting-contract.js',
 'assets/world-calendar-model.js',
 'assets/rules-registry.js',
 'assets/routes-registry.js',
 'data/clubs.json',
 'data/divisions-registry.csv'
]);

const CRITICAL_PREFIXES=[
 'backend/migrations/',
 'backend/support-migrations/',
 'backend/support-recovery-migrations/',
 'tools/ci-',
 '.github/workflows/'
];

// Non-import domain edges for files whose consumers are indirect (registries,
// API inventories, currency boundaries, schema files).
const DOMAIN_NON_IMPORT_RULES=[
 {
  area:'api-routes',
  match:p=>p==='backend/src/api-route-inventory.mjs'||p==='backend/src/api-route-inventory.d.mts',
  contracts:['backend/tests/api-route-inventory-alignment.test.ts'],
  runtimes:['backend/tests/http-public-runtime.test.ts','backend/tests/auth-boundaries-runtime.test.ts'],
  checks:['routes']
 },
 {
  area:'economy-currency',
  match:p=>p==='assets/cc-denomination.mjs'||p==='assets/cc-amount-format.mjs'||/^backend\/src\/(?:cc-|economic-|payroll-|reward-|player-market-value)/.test(p),
  contracts:['backend/tests/backend-invariants-property.test.ts','backend/tests/payroll-plan.test.mjs'],
  runtimes:['backend/tests/economic-ledger-runtime.test.ts'],
  checks:['invariants']
 },
 {
  area:'player-projection',
  match:p=>p==='backend/src/footballer-public-projection.ts'||/^backend\/src\/(?:players-generator|player-birthplace|player-formation|public-player)/.test(p),
  contracts:['backend/tests/api-route-inventory-alignment.test.ts','backend/tests/backend-invariants-property.test.ts'],
  runtimes:['backend/tests/public-players-directory-runtime.test.ts','backend/tests/public-player-detail-runtime.test.ts'],
  checks:['invariants','routes']
 },
 {
  area:'progression-training',
  match:p=>p.startsWith('backend/src/domain/progression/'),
  contracts:['backend/tests/backend-invariants-property.test.ts','backend/tests/attribute-xp.test.ts','backend/tests/progression-numerical.test.ts','backend/tests/progression-domains.test.ts','backend/tests/natural-development.test.ts','backend/tests/training-foundation.test.ts'],
  runtimes:['backend/tests/private-progression-runtime.test.ts','backend/tests/training-persistence-runtime.test.ts'],
  checks:['invariants']
 },
 {
  area:'competitions-calendar',
  match:p=>p.startsWith('backend/src/domain/calendar/')||p.startsWith('backend/src/domain/qualification/')||/^backend\/src\/(?:league-standings|initial-schedule|knockout-|season-)/.test(p)||p==='assets/world-calendar-model.js'||p==='assets/sporting-contract.js'||p==='data/clubs.json'||p==='data/divisions-registry.csv',
  contracts:['backend/tests/backend-invariants-property.test.ts','backend/tests/world-contract.test.ts','backend/tests/league-partial.test.ts','backend/tests/coefficients.test.ts'],
  runtimes:['backend/tests/league-standings-runtime.test.ts','backend/tests/season-calendar-runtime.test.ts'],
  checks:['invariants','catalogue']
 },
 {
  area:'contracts-lifecycle',
  match:p=>/^backend\/src\/(?:player-club-contracts|player-contract-policy|club-coach-|domain\/lifecycle\/)/.test(p),
  contracts:['backend/tests/backend-invariants-property.test.ts','backend/tests/lifecycle-policy.test.ts'],
  runtimes:['backend/tests/player-club-contracts-runtime.test.ts','backend/tests/player-contract-policy-runtime.test.ts'],
  checks:['invariants']
 },
 {
  area:'migrations-database',
  match:p=>p.startsWith('backend/migrations/')||p.startsWith('backend/support-migrations/')||p.startsWith('backend/support-recovery-migrations/')||p==='backend/tools/db-integrity-check.mjs',
  contracts:['backend/tests/db-integrity-and-migrations.test.ts'],
  runtimes:['backend/tests/d1-integration.test.ts'],
  checks:['integrity']
 },
 {
  area:'support-database',
  match:p=>p.startsWith('backend/src/support-')||p.startsWith('backend/support-migrations/')||p.startsWith('backend/support-recovery-migrations/'),
  contracts:['backend/tests/support-inbound-store.test.ts','backend/tests/support-mail-policy.test.ts','backend/tests/support-mime.test.ts','backend/tests/db-integrity-and-migrations.test.ts'],
  runtimes:['backend/tests/support-admin-runtime.test.ts','backend/tests/support-inbound-runtime.test.ts'],
  checks:['integrity']
 }
];

const posixPath=p=>String(p||'').replace(/\\/g,'/').replace(/^\.\//,'');

export function redactSecrets(text){
 return String(text||'')
  .replace(/(Authorization\s*:\s*Bearer\s+)[^\s'"]+/gi,'$1[REDACTED]')
  .replace(/((?:CLOUDFLARE_[A-Z0-9_]*TOKEN|CHEAPESTIMAGEN_API_KEY|GH_TOKEN|GITHUB_TOKEN|[A-Z0-9_]*API_KEY|[A-Z0-9_]*SECRET|PASSWORD|COOKIE)\s*[=:]\s*)[^\s'",;]+/gi,'$1[REDACTED]')
  .replace(/((?:__Host-)?fc_player(?:_local)?=|session_token=)[^\s'",;]+/gi,'$1[REDACTED]');
}

export function assertLocalIsolation({env=process.env,wranglerTomlPath=join(BACKEND_DIR,'wrangler.toml'),argv=[]}={}){
 const violations=[];
 if(argv.some(a=>/^--remote(?:=|$)/.test(a)||a.includes('wrangler.shared-dev.toml'))){
  violations.push('Remote Wrangler/D1 flag or shared-dev config is prohibited in automated backend validation.');
 }
 if(String(env.FC_ADMIN_API_POOL||'').trim()==='dev-preview'){
  violations.push('FC_ADMIN_API_POOL=dev-preview points to shared remote DEV preview; automated checks must run strictly locally.');
 }
 if(String(env.FC_ADMIN_API_TARGET||'').startsWith('https://')){
  violations.push('FC_ADMIN_API_TARGET points to a remote HTTPS origin; automated checks must remain local-only.');
 }
 if(existsSync(wranglerTomlPath)){
  const toml=readFileSync(wranglerTomlPath,'utf8');
  if(/^\s*remote\s*=\s*true\b/m.test(toml)){
   violations.push('backend/wrangler.toml declares remote = true; refusing to execute automated tests against remote D1/R2.');
  }
 }
 return {ok:violations.length===0,violations};
}

export function loadOwnershipManifest(root=ROOT){
 const ownership=JSON.parse(readFileSync(join(root,'tools','ci-test-ownership.json'),'utf8'));
 const scope=JSON.parse(readFileSync(join(root,'tools','ci-general-scope.json'),'utf8'));
 const byOwner={};
 for(const [file,owner] of Object.entries(ownership.tests||{})){
  (byOwner[owner]??=[]).push(file);
 }
 for(const list of Object.values(byOwner))list.sort();
 return {ownership,scope,byOwner};
}

function regexFallbackImportEdges(root=ROOT){
 const backend=join(root,'backend');
 const ext=/\.(?:[cm]?[jt]s)$/;
 const suffixes=['','.ts','.mts','.cts','.js','.mjs','.cjs','.json','/index.ts','/index.mts','/index.js','/index.mjs'];
 const ignored=new Set(['node_modules','.wrangler','dist','coverage','.git','__pycache__']);
 const gather=dir=>{
  if(!existsSync(dir))return [];
  return readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
   if(ignored.has(e.name))return [];
   const p=join(dir,e.name);
   return e.isDirectory()?gather(p):e.isFile()&&ext.test(e.name)?[p]:[];
  });
 };
 const files=['src','tests','tools','catalogues'].flatMap(part=>gather(join(backend,part)))
  .concat(['vitest.config.mts'].map(f=>join(backend,f)).filter(f=>existsSync(f))).sort();
 const forward=new Map(),reverse=new Map();
 const specRe=/(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
 for(const file of files){
  const fromRel=posixPath(relative(root,file));
  if(!forward.has(fromRel))forward.set(fromRel,new Set());
  const src=readFileSync(file,'utf8');
  for(const m of src.matchAll(specRe)){
   const spec=m[1]||m[2]||m[3];
   if(!spec||!spec.startsWith('.'))continue;
   const targetBase=resolve(dirname(file),spec);
   const target=suffixes.map(s=>targetBase+s).find(p=>existsSync(p)&&statSync(p).isFile());
   if(!target)continue;
   const toRel=posixPath(relative(root,target));
   forward.get(fromRel).add(toRel);
   if(!reverse.has(toRel))reverse.set(toRel,new Set());
   reverse.get(toRel).add(fromRel);
  }
 }
 return {files:files.map(f=>posixPath(relative(root,f))),forward,reverse,engine:'regex-fallback'};
}

export async function buildBackendDependencyGraph(root=ROOT){
 const tsPkg=join(root,'backend','node_modules','typescript','package.json');
 if(existsSync(tsPkg)){
  try{
   const mod=await import(pathToFileURL(join(root,'backend','tools','audit-import-graph.mjs')).href);
   if(typeof mod.collectImportEdges==='function'){
    const g=mod.collectImportEdges(join(root,'backend'));
    return {...g,engine:'typescript-ast'};
   }
  }catch{
   // Fall back safely to regex parser if TS module load fails
  }
 }
 return regexFallbackImportEdges(root);
}

function runGit(args,cwd=ROOT){
 const res=spawnSync('git',args,{cwd,encoding:'utf8',maxBuffer:32*1024*1024});
 if(res.error||res.status!==0)return null;
 return res.stdout;
}

export function resolveGitBase({base=null,cwd=ROOT}={}){
 const head=runGit(['rev-parse','HEAD'],cwd)?.trim()||null;
 if(!head)return {ok:false,baseRef:base,baseSha:null,mergeBase:null,head:null,reason:'git-head-unavailable'};
 const candidates=base?[base]:['origin/main','main'];
 for(const ref of candidates){
  const resolved=runGit(['rev-parse','--verify',ref+'^{commit}'],cwd)?.trim();
  if(resolved){
   const mb=runGit(['merge-base',resolved,'HEAD'],cwd)?.trim()||null;
   if(mb)return {ok:true,baseRef:ref,baseSha:resolved,mergeBase:mb,head,reason:'resolved'};
  }
 }
 return {ok:false,baseRef:base,baseSha:null,mergeBase:null,head,reason:'git-base-unavailable'};
}

function parseNameStatusZ(raw){
 if(!raw)return [];
 const tokens=raw.split('\0');
 const entries=[];
 for(let i=0;i<tokens.length;i++){
  const tok=tokens[i];
  if(!tok)continue;
  const code=tok[0];
  if(code==='R'||code==='C'){
   const oldPath=posixPath(tokens[++i]||'');
   const newPath=posixPath(tokens[++i]||'');
   if(newPath)entries.push({status:code,path:newPath,oldPath});
  }else{
   const path=posixPath(tokens[++i]||'');
   if(path)entries.push({status:code,path,oldPath:null});
  }
 }
 return entries;
}

export function collectChangedFiles({base=null,cwd=ROOT}={}){
 const gitBase=resolveGitBase({base,cwd});
 const byPath=new Map();
 const add=(entry,source)=>{
  const p=posixPath(entry.path);
  if(!p)return;
  const existing=byPath.get(p);
  if(existing){
   existing.sources.add(source);
   if(entry.oldPath&&!existing.oldPath)existing.oldPath=posixPath(entry.oldPath);
   if(entry.status==='D')existing.status='D';
  }else{
   byPath.set(p,{path:p,status:entry.status,oldPath:entry.oldPath?posixPath(entry.oldPath):null,sources:new Set([source])});
  }
 };
 if(gitBase.ok&&gitBase.mergeBase){
  const committed=runGit(['diff','--name-status','--find-renames','-z',gitBase.mergeBase,'HEAD'],cwd);
  if(committed!==null)for(const e of parseNameStatusZ(committed))add(e,'committed');
 }
 const staged=runGit(['diff','--cached','--name-status','--find-renames','-z'],cwd);
 if(staged!==null)for(const e of parseNameStatusZ(staged))add(e,'staged');
 const unstaged=runGit(['diff','--name-status','--find-renames','-z'],cwd);
 if(unstaged!==null)for(const e of parseNameStatusZ(unstaged))add(e,'unstaged');
 const untracked=runGit(['ls-files','--others','--exclude-standard','-z'],cwd);
 if(untracked!==null){
  for(const raw of untracked.split('\0').filter(Boolean))add({status:'?',path:raw,oldPath:null},'untracked');
 }
 const dirty=Boolean((staged&&staged.length)||(unstaged&&unstaged.length)||(untracked&&untracked.length));
 const entries=[...byPath.values()]
  .map(e=>({path:e.path,status:e.status,oldPath:e.oldPath,sources:[...e.sources].sort()}))
  .sort((a,b)=>a.path.localeCompare(b.path));
 return {gitBase,entries,dirty};
}

function isPureDocPath(p){
 return (p.startsWith('docs/')||p==='README.md'||p==='AGENTS.md'||p==='CLAUDE.md'||/\.md$/i.test(p))&&!p.startsWith('backend/');
}

function isFrontendOrEngineOnly(p){
 return (p.startsWith('match-engine/')||p.startsWith('templates/')||p.startsWith('clubs/')||p.startsWith('competitions/')||p.startsWith('matches/')||p.startsWith('players/')||p.startsWith('guide/')||p.startsWith('calendar/')||p.startsWith('.agents/')||p.startsWith('.claude/'))
  &&!CRITICAL_EXACT.has(p);
}

function isCriticalBackendPath(p){
 if(CRITICAL_EXACT.has(p))return true;
 return CRITICAL_PREFIXES.some(prefix=>p.startsWith(prefix));
}

const WORKER_HUBS=new Set([
 'backend/src/index.ts',
 'backend/src/http-admin.ts',
 'backend/src/http-player.ts',
 'backend/src/shared-dev-worker.ts'
]);

function reverseClosure(startFiles,reverseMap){
 const visited=new Set();
 const queue=[...startFiles];
 let reachesWorkerHub=false;
 while(queue.length){
  const cur=queue.shift();
  if(visited.has(cur))continue;
  visited.add(cur);
  if(WORKER_HUBS.has(cur)&&!startFiles.has(cur)){
   reachesWorkerHub=true;
   continue;
  }
  const parents=reverseMap.get(cur);
  if(parents)for(const p of parents)if(!visited.has(p))queue.push(p);
 }
 return {visited,reachesWorkerHub};
}

function matchMigrationTestsForFile(file,allMigrationTests){
 if(!file.startsWith('backend/migrations/'))return [];
 const base=file.slice('backend/migrations/'.length).replace(/\.sql$/,'');
 const slug=base.replace(/^\d+_/,'').toLowerCase();
 const tokens=slug.split('_').filter(t=>t.length>=4);
 return allMigrationTests.filter(t=>{
  const lower=t.toLowerCase();
  if(lower.includes(slug))return true;
  return tokens.length>=2&&tokens.filter(tok=>lower.includes(tok)).length>=2;
 });
}

export function selectBackendValidation({
 mode='affected',
 changedEntries=[],
 gitBase={ok:true,baseRef:'origin/main',mergeBase:'0'.repeat(40),head:'0'.repeat(40),reason:'resolved'},
 manifest=loadOwnershipManifest(ROOT),
 graph={files:[],forward:new Map(),reverse:new Map(),engine:'empty'},
 includeSlow=false,
 integrityOnly=false,
 explicitSuite=null
}={}){
 const allContracts=(manifest.byOwner['backend-contract']||[]).filter(f=>includeSlow||!SLOW_SUITES.includes(f));
 const allRuntimes=(manifest.byOwner['backend-runtime']||[]).filter(f=>includeSlow||!SLOW_SUITES.includes(f));
 const allMigrations=(manifest.byOwner['migration']||[]);
 const allContractsSet=new Set(manifest.byOwner['backend-contract']||[]);
 const allRuntimesSet=new Set(manifest.byOwner['backend-runtime']||[]);
 const allMigrationsSet=new Set(allMigrations);

 const plan={
  mode,
  certificationLevel:mode==='full'?'LOCAL_FULL_NOT_GITHUB_FULL':mode==='quick'?'LOCAL_QUICK_NOT_FULL':mode==='plan'?'LOCAL_PLAN_READ_ONLY':'LOCAL_AFFECTED',
  gitBase,
  changedCount:changedEntries.length,
  changedFiles:changedEntries,
  areas:[],
  conservativeFallback:false,
  fallbackReasons:[],
  reasons:[],
  checks:{
   discovery:false,
   typecheck:false,
   importGraph:false,
   catalogue:false,
   routes:false,
   integrity:false,
   contracts:[],
   runtimes:[],
   migrations:[],
   extraSiteTests:[]
  },
  excludedSlowSuites:includeSlow?[]:[...SLOW_SUITES],
  noBackendChanges:false
 };

 if(integrityOnly){
  plan.areas=['migrations-database'];
  plan.checks.integrity=true;
  plan.reasons.push('Explicit --integrity mode selected.');
  return plan;
 }

 if(explicitSuite){
  const norm=posixPath(explicitSuite);
  plan.reasons.push(`Explicit --suite selector: ${norm}`);
  if(norm==='typecheck'){plan.checks.typecheck=true;plan.areas=['typescript'];return plan;}
  if(norm==='discovery'){plan.checks.discovery=true;plan.areas=['discovery'];return plan;}
  if(norm==='import-graph'){plan.checks.importGraph=true;plan.areas=['import-graph'];return plan;}
  if(norm==='catalogue'){plan.checks.catalogue=true;plan.areas=['competitions-calendar'];return plan;}
  if(norm==='routes'){plan.checks.routes=true;plan.checks.contracts=['backend/tests/api-route-inventory-alignment.test.ts'];plan.areas=['api-routes'];return plan;}
  if(norm==='invariants'){plan.checks.contracts=['backend/tests/backend-invariants-property.test.ts'];plan.areas=['invariants'];return plan;}
  if(norm==='integrity'){plan.checks.integrity=true;plan.checks.contracts=['backend/tests/db-integrity-and-migrations.test.ts'];plan.areas=['migrations-database'];return plan;}
  if(norm==='contracts'){plan.checks.contracts=[...allContracts];plan.areas=['backend-contracts'];return plan;}
  if(norm==='runtime'){plan.checks.runtimes=[...allRuntimes];plan.areas=['backend-runtime'];return plan;}
  if(norm==='migrations'){plan.checks.integrity=true;plan.checks.migrations=[...allMigrations];plan.areas=['migrations-database'];return plan;}
  if(allContractsSet.has(norm)){plan.checks.contracts=[norm];plan.areas=['explicit-contract'];return plan;}
  if(allRuntimesSet.has(norm)){plan.checks.runtimes=[norm];plan.areas=['explicit-runtime'];return plan;}
  if(allMigrationsSet.has(norm)){plan.checks.migrations=[norm];plan.areas=['explicit-migration'];return plan;}
  if(norm.startsWith('tests/')&&norm.endsWith('.test.mjs')){plan.checks.extraSiteTests=[norm];plan.areas=['explicit-site-test'];return plan;}
  if(norm.startsWith('backend/tests/')){
   if(/(?:runtime\.test\.ts|d1-integration\.test\.ts)$/.test(norm))plan.checks.runtimes=[norm];
   else if(/test_.*migration\.py$/.test(norm))plan.checks.migrations=[norm];
   else plan.checks.contracts=[norm];
   plan.areas=['explicit-file'];
   return plan;
  }
  plan.unknownSuite=norm;
  return plan;
 }

 if(mode==='full'){
  plan.areas=['all-backend'];
  plan.checks.discovery=true;
  plan.checks.typecheck=true;
  plan.checks.importGraph=true;
  plan.checks.catalogue=true;
  plan.checks.routes=true;
  plan.checks.integrity=true;
  plan.checks.contracts=[...allContracts];
  plan.checks.runtimes=[...allRuntimes];
  plan.checks.migrations=[...allMigrations];
  plan.reasons.push('LOCAL FULL mode executes all applicable local backend checks (slow multi-minute suites excluded unless --include-slow; does not replace GitHub FULL).');
  return plan;
 }

 if(!gitBase.ok&&changedEntries.length===0){
  plan.conservativeFallback=true;
  plan.fallbackReasons.push(`git-base-unavailable (${gitBase.reason})`);
 }

 const areas=new Set();
 const selectedContracts=new Set();
 const selectedRuntimes=new Set();
 const selectedMigrations=new Set();
 const selectedExtraSite=new Set();
 const impactedSeeds=new Set();
 let hasBackendRelevantChange=false;

 for(const entry of changedEntries){
  const paths=[entry.path,...(entry.oldPath?[entry.oldPath]:[])];
  for(const p of paths){
   if(isPureDocPath(p)||isFrontendOrEngineOnly(p))continue;

   if(isCriticalBackendPath(p)){
    hasBackendRelevantChange=true;
    plan.conservativeFallback=true;
    plan.fallbackReasons.push(`critical-path:${p}`);
    areas.add('critical-shared');
    impactedSeeds.add(p);
    continue;
   }

   if(p.startsWith('backend/')){
    hasBackendRelevantChange=true;
    impactedSeeds.add(p);
    if(p.startsWith('backend/tests/')){
     plan.checks.discovery=true;
     if(allContractsSet.has(p)){selectedContracts.add(p);areas.add('backend-tests');}
     else if(allRuntimesSet.has(p)){selectedRuntimes.add(p);areas.add('backend-tests');}
     else if(allMigrationsSet.has(p)){selectedMigrations.add(p);areas.add('migrations-database');}
     else if(p.endsWith('.test.ts')||p.endsWith('.test.mts')||p.endsWith('.test.mjs')){
      if(/(?:runtime\.test\.ts|d1-integration\.test\.ts)$/.test(p))selectedRuntimes.add(p);
      else selectedContracts.add(p);
      areas.add('backend-tests');
     }else{
      plan.conservativeFallback=true;
      plan.fallbackReasons.push(`unclassified-backend-test:${p}`);
     }
    }else if(p.startsWith('backend/src/')||p.startsWith('backend/tools/')||p.startsWith('backend/catalogues/')){
     areas.add('backend-src');
     if(p.endsWith('.ts')||p.endsWith('.mts')||p.endsWith('.d.mts')||p.endsWith('.d.ts'))plan.checks.typecheck=true;
     plan.checks.importGraph=true;
    }else{
     plan.conservativeFallback=true;
     plan.fallbackReasons.push(`unknown-backend-path:${p}`);
    }
    if(entry.status==='D'){
     plan.checks.discovery=true;
     plan.checks.importGraph=true;
     if(!graph.reverse.has(p)){
      plan.conservativeFallback=true;
      plan.fallbackReasons.push(`deleted-path-unknown-dependents:${p}`);
     }
    }
    continue;
   }

   if(p==='assets/cc-denomination.mjs'||p==='assets/cc-amount-format.mjs'){
    hasBackendRelevantChange=true;
    impactedSeeds.add(p);
    selectedExtraSite.add('tests/cc-denomination.test.mjs');
    areas.add('economy-currency');
    continue;
   }

   if(p.startsWith('tools/')){
    if(p.includes('ci-')||p.includes('backend')||p.includes('compact-check')||p.includes('dev-env')){
     hasBackendRelevantChange=true;
     plan.conservativeFallback=true;
     plan.fallbackReasons.push(`shared-tooling:${p}`);
     areas.add('tooling');
    }
    continue;
   }

   if(p.startsWith('tests/')){
    if(p==='tests/backend-check.test.mjs'||p==='tests/backend-test-discovery.test.mjs'||p==='tests/cc-denomination.test.mjs'){
     hasBackendRelevantChange=true;
     plan.checks.discovery=true;
     selectedExtraSite.add(p);
     areas.add('tooling-tests');
    }
    continue;
   }

   // Unknown root or unrecognized path: fail closed conservatively!
   hasBackendRelevantChange=true;
   plan.conservativeFallback=true;
   plan.fallbackReasons.push(`unknown-path:${p}`);
   areas.add('unknown');
  }
 }

 // Apply domain non-import edges
 for(const p of impactedSeeds){
  for(const rule of DOMAIN_NON_IMPORT_RULES){
   if(rule.match(p)){
    areas.add(rule.area);
    for(const c of rule.contracts)if(allContractsSet.has(c)||existsSync(join(ROOT,c)))selectedContracts.add(c);
    for(const r of rule.runtimes)if(allRuntimesSet.has(r)||existsSync(join(ROOT,r)))selectedRuntimes.add(r);
    if(rule.checks.includes('routes'))plan.checks.routes=true;
    if(rule.checks.includes('integrity'))plan.checks.integrity=true;
    if(rule.checks.includes('catalogue'))plan.checks.catalogue=true;
   }
  }
  for(const m of matchMigrationTestsForFile(p,allMigrations))selectedMigrations.add(m);
 }

 // Apply transitive AST reverse-import closure (stopping fan-out at top-level Worker hubs;
 // direct edits to Worker hubs are already in CRITICAL_EXACT and trigger full fallback).
 if(impactedSeeds.size>0){
  const {visited:closure,reachesWorkerHub}=reverseClosure(impactedSeeds,graph.reverse);
  let matchedAnyDependent=false;
  for(const dep of closure){
   if(allContractsSet.has(dep)){
    if(includeSlow||!SLOW_SUITES.includes(dep))selectedContracts.add(dep);
    matchedAnyDependent=true;
   }else if(allRuntimesSet.has(dep)){
    if(includeSlow||!SLOW_SUITES.includes(dep))selectedRuntimes.add(dep);
    matchedAnyDependent=true;
   }
  }
  if(reachesWorkerHub){
   for(const hubSmoke of ['backend/tests/http-public-runtime.test.ts','backend/tests/worker-runtime.test.ts']){
    if(allRuntimesSet.has(hubSmoke))selectedRuntimes.add(hubSmoke);
   }
   matchedAnyDependent=true;
  }
  // If a backend/src file was changed and neither import closure nor domain rules
  // found any test covering it, widen conservatively rather than returning a false PASS.
  const srcChanges=[...impactedSeeds].filter(p=>p.startsWith('backend/src/'));
  if(srcChanges.length>0&&!matchedAnyDependent&&selectedContracts.size===0&&selectedRuntimes.size===0){
   plan.conservativeFallback=true;
   plan.fallbackReasons.push(`unmapped-backend-source:${srcChanges.join(',')}`);
  }
 }

 if(!hasBackendRelevantChange&&!plan.conservativeFallback){
  plan.noBackendChanges=true;
  plan.reasons.push('No backend-relevant changes detected relative to Git base; no backend suites required.');
  return plan;
 }

 if(plan.conservativeFallback){
  plan.checks.discovery=true;
  plan.checks.typecheck=true;
  plan.checks.importGraph=true;
  plan.checks.routes=true;
  plan.checks.integrity=true;
  if(changedEntries.some(e=>e.path.startsWith('backend/migrations/')||e.path.startsWith('assets/')||e.path.startsWith('data/'))){
   plan.checks.catalogue=true;
  }
  if(mode==='quick'){
   // In --quick mode, conservative fallback still stays fast by running core invariants,
   // route alignment, integrity, typecheck, discovery, and targeted contracts (not all 104 runtimes).
   for(const c of ['backend/tests/api-route-inventory-alignment.test.ts','backend/tests/backend-invariants-property.test.ts','backend/tests/db-integrity-and-migrations.test.ts','backend/tests/world-contract.test.ts','backend/tests/payroll-plan.test.mjs']){
    if(allContractsSet.has(c)||existsSync(join(ROOT,c)))selectedContracts.add(c);
   }
   plan.reasons.push(`Conservative fallback triggered (${plan.fallbackReasons.slice(0,3).join(', ')}); --quick widened to core contracts + typecheck + integrity (run --affected or --full for complete backend coverage).`);
  }else{
   for(const c of allContracts)selectedContracts.add(c);
   for(const r of allRuntimes)selectedRuntimes.add(r);
   if(changedEntries.some(e=>e.path.startsWith('backend/migrations/')||e.path.startsWith('backend/support-migrations/')||e.path==='backend/src/world-repository.ts')||!gitBase.ok){
    for(const m of allMigrations)selectedMigrations.add(m);
   }
   plan.reasons.push(`Conservative fallback triggered (${plan.fallbackReasons.slice(0,4).join(', ')}); widened to full applicable backend suites.`);
  }
 }else{
  plan.reasons.push(`Dependency-aware selection (${graph.engine}) matched ${selectedContracts.size} contract(s), ${selectedRuntimes.size} runtime(s), ${selectedMigrations.size} migration test(s).`);
 }

 if(mode==='quick'){
  // Quick mode excludes heavy Vitest runtimes and Python migration suites for <30s iteration
  plan.checks.runtimes=[];
  plan.checks.migrations=[];
  if(selectedContracts.size===0&&hasBackendRelevantChange){
   for(const c of ['backend/tests/api-route-inventory-alignment.test.ts','backend/tests/backend-invariants-property.test.ts']){
    if(allContractsSet.has(c)||existsSync(join(ROOT,c)))selectedContracts.add(c);
   }
  }
 }else{
  plan.checks.runtimes=[...selectedRuntimes].sort();
  plan.checks.migrations=[...selectedMigrations].sort();
 }

 plan.checks.contracts=[...selectedContracts].filter(f=>includeSlow||!SLOW_SUITES.includes(f)||changedEntries.some(e=>e.path===f)).sort();
 plan.checks.extraSiteTests=[...selectedExtraSite].sort();
 plan.areas=[...areas].sort();
 return plan;
}

export function checkEnvironment({plan,root=ROOT,nodeVersion=process.version}={}){
 const issues=[];
 const major=Number(String(nodeVersion).replace(/^v/,'').split('.')[0]);
 if(!Number.isFinite(major)||major<22){
  issues.push({tool:'node',message:`Node.js 22+ required, found ${nodeVersion}`});
 }
 const needsTsc=Boolean(plan.checks.typecheck);
 const needsVitest=plan.checks.runtimes.length>0;
 const needsBackendModules=needsTsc||needsVitest||plan.checks.importGraph;
 const backendModulesDir=join(root,'backend','node_modules');
 if(needsBackendModules&&!existsSync(backendModulesDir)){
  issues.push({tool:'backend/node_modules',message:'Missing backend/node_modules. Run: npm --prefix backend ci (or node tools/dev-env.mjs setup --profile backend)'});
 }
 if(needsTsc&&!existsSync(join(root,'backend','node_modules','typescript','bin','tsc'))){
  issues.push({tool:'typescript',message:'Missing TypeScript compiler in backend/node_modules/typescript/bin/tsc'});
 }
 if(needsVitest&&!existsSync(join(root,'backend','node_modules','vitest','vitest.mjs'))){
  issues.push({tool:'vitest',message:'Missing Vitest in backend/node_modules/vitest/vitest.mjs'});
 }
 if(plan.checks.migrations.length>0){
  const pyCmd=process.platform==='win32'?'python':'python3';
  const py=spawnSync(pyCmd,['--version'],{encoding:'utf8'});
  if(py.error||py.status!==0){
   const alt=process.platform==='win32'?spawnSync('py',['-3','--version'],{encoding:'utf8'}):null;
   if(!alt||alt.error||alt.status!==0){
    issues.push({tool:'python3',message:'Python 3 is required to run migration unittest suites but was not found on PATH.'});
   }
  }
 }
 return {ok:issues.length===0,issues};
}

export function classifyFailureCause({
 status,
 exitCode,
 signal=null,
 timedOut=false,
 spawnError=null,
 rawOutput='',
 counts=null,
 expectTests=false
}={}){
 if(status==='PASS')return null;
 const text=String(rawOutput||'');
 if(timedOut)return 'timeout';
 if(signal||/SIGKILL|SIGTERM|ENOSPC|ECONNRESET|ENOTFOUND/.test(text))return 'infrastructure';
 if(spawnError||/ERR_MODULE_NOT_FOUND|Cannot find (?:package|module)|ENOENT|EACCES|Missing backend\/node_modules|Python 3 is required/i.test(text))return 'environment';
 if(/Unclassified test|Stale test ownership|Invalid .* ownership|Unknown suite|Zero tests executed/i.test(text))return 'configuration';
 if(expectTests&&exitCode===0&&(!counts||counts.executed===0))return 'configuration';
 if(/\bTS\d{4}:|SyntaxError:|TypeError:|ReferenceError:|SQLITE_|SqliteError|D1_ERROR|RangeError:|FOREIGN KEY constraint failed|UNIQUE constraint failed/.test(text))return 'application';
 if(/AssertionError|AssertionError \[ERR_ASSERTION\]|expect\(|not ok \d+|FAILED \(failures=/.test(text)||(counts&&counts.failed>0))return 'assertion';
 return 'unknown';
}

export function extractFailureDetails(rawOutput,command=[]){
 const text=redactSecrets(rawOutput||'');
 const d=diagnose({text,command,exitCode:1});
 const expected=text.match(/(?:expected|Expected)\s*[:=]\s*([^\r\n]+)/)?.[1]?.trim()??d.expected??null;
 const actual=text.match(/(?:actual|Actual|received|Received)\s*[:=]\s*([^\r\n]+)/)?.[1]?.trim()??d.actual??null;
 const seed=text.match(/\b(?:FC_PROPERTY_SEED|seed)\s*[:=]\s*([A-Za-z0-9_.-]+)/i)?.[1]??null;
 const locMatch=text.match(/((?:backend\/(?:src|tests|tools)|tests|tools|assets)\/[\w./-]+\.(?:[cm]?[jt]s|py)):(\d+)(?::(\d+))?/);
 const file=locMatch?locMatch[1]:(d.file??null);
 const line=locMatch?Number(locMatch[2]):null;
 const reproFromLog=text.match(/reproduce(?:Command)?\s*[:=]\s*([^\r\n]+)/i)?.[1]?.trim()??null;
 const signature=createHash('sha256')
  .update([file||'',line||'',d.scenario||'',expected||'',actual||''].join('|'))
  .digest('hex')
  .slice(0,16);
 return {
  file,
  line,
  expected,
  actual,
  seed,
  scenario:d.scenario||null,
  reproduceCommand:reproFromLog||d.reproduce||null,
  signature
 };
}

/**
 * AI-HARNESS-07 Section 24: 3-identical-failure circuit breaker.
 * Counts consecutive identical failures (same normalized signature + cause without progress).
 * Distinct bugs reset the consecutive counter so productive multi-bug fixing is never halted.
 */
export function evaluateSelfCorrectionLoop(attempts=[]){
 const list=Array.isArray(attempts)?attempts:[];
 if(list.length===0){
  return {action:'CONTINUE',consecutiveIdentical:0,totalFailures:0,distinctSignatures:0,blocked:false,reason:'No failures recorded.'};
 }
 const failures=list.filter(a=>a&&a.status&&a.status!=='PASS');
 if(failures.length===0){
  return {action:'DONE',consecutiveIdentical:0,totalFailures:0,distinctSignatures:0,blocked:false,reason:'All recorded validation attempts passed.'};
 }
 const keyOf=a=>`${String(a.signature||'unknown')}::${String(a.cause||'unknown')}`;
 const last=failures[failures.length-1];
 const lastKey=keyOf(last);
 let consecutive=0;
 for(let i=failures.length-1;i>=0;i--){
  if(keyOf(failures[i])===lastKey)consecutive++;
  else break;
 }
 const distinctSignatures=new Set(failures.map(keyOf)).size;
 if(consecutive>=3){
  return {
   action:'STOP_AND_REPORT_BLOCKER',
   consecutiveIdentical:consecutive,
   totalFailures:failures.length,
   distinctSignatures,
   blocked:true,
   signature:last.signature||null,
   cause:last.cause||'unknown',
   reason:`Stopped after ${consecutive} identical consecutive failures (${lastKey}) without progress. Report blocker and leave PR in Draft.`
  };
 }
 if(consecutive===2){
  return {
   action:'REEXAMINE_HYPOTHESES',
   consecutiveIdentical:2,
   totalFailures:failures.length,
   distinctSignatures,
   blocked:false,
   signature:last.signature||null,
   cause:last.cause||'unknown',
   reason:'Second identical failure: re-examine root cause, check baseline reproducibility in isolation, and verify assumptions before another fix.'
  };
 }
 return {
  action:'DIAGNOSE_AND_FIX',
  consecutiveIdentical:1,
  totalFailures:failures.length,
  distinctSignatures,
  blocked:false,
  signature:last.signature||null,
  cause:last.cause||'unknown',
  reason:'First occurrence of this failure: diagnose root cause and apply targeted fix.'
 };
}

export function formatHandoffSnippet(report){
 const failedSteps=(report.steps||[]).filter(s=>s.status!=='PASS');
 const firstFail=failedSteps[0]||null;
 const lines=[
  '### Local backend validation handoff (AI-HARNESS-05 / AI-HARNESS-07)',
  `- Profile: ${report.mode} (${report.certificationLevel})`,
  `- Verified HEAD: ${report.gitBase?.head||'unknown'} (base: ${report.gitBase?.baseRef||'unavailable'})`,
  `- Overall status: ${report.status}${report.cause?` (cause: ${report.cause})`:''}`,
  `- Executed checks: ${(report.steps||[]).map(s=>`${s.name}:${s.status}`).join(', ')||'none'}`,
  `- Failed checks: ${failedSteps.length?failedSteps.map(s=>`${s.name} [${s.cause||'unknown'}]`).join(', '):'none'}`
 ];
 if(firstFail){
  if(firstFail.details?.seed)lines.push(`- Seed: ${firstFail.details.seed}`);
  if(firstFail.details?.reproduceCommand)lines.push(`- Reproduce: \`${firstFail.details.reproduceCommand}\``);
  if(firstFail.logPath)lines.push(`- Full log (local-only): ${firstFail.logPath}`);
  lines.push(`- Diagnosis: ${firstFail.cause||'unknown'} at ${firstFail.details?.file||'unknown'}${firstFail.details?.line?':'+firstFail.details.line:''}`);
  lines.push(`- Next action: Reproduce failed check locally, fix root cause, and re-run \`node tools/backend-check.mjs --${report.mode}\`.`);
 }else{
  lines.push('- Next action: Local backend validation passed; verify exact-head GitHub Actions CI (`ci-general.yml`) before review.');
 }
 return lines.join('\n');
}

function saveLog(stepName,rawOutput){
 const dir=join(tmpdir(),'fc-backend-check');
 mkdirSync(dir,{recursive:true});
 const safeName=stepName.replace(/[^a-z0-9_-]+/gi,'-').toLowerCase();
 const path=join(dir,`${Date.now()}-${process.pid}-${safeName}.log`);
 writeFileSync(path,redactSecrets(rawOutput),'utf8');
 return path;
}

function buildSteps(plan,{seed=null,testName=null,dirty=false}={}){
 const steps=[];
 const baseEnv={...process.env,WRANGLER_SEND_METRICS:'false'};
 if(seed)baseEnv.FC_PROPERTY_SEED=String(seed);
 const pyCmd=process.platform==='win32'?'python':'python3';

 if(plan.checks.discovery){
  steps.push({
   name:'ci-discovery',
   cmd:process.execPath,
   args:['tools/ci-discovery.mjs','--summary'],
   cwd:ROOT,
   env:baseEnv,
   expectTests:false,
   repro:'node tools/ci-discovery.mjs --summary'
  });
 }
 if(plan.checks.typecheck){
  steps.push({
   name:'typecheck',
   cmd:process.execPath,
   args:[join(BACKEND_DIR,'node_modules','typescript','bin','tsc'),'--noEmit','-p',join(BACKEND_DIR,'tsconfig.json')],
   cwd:ROOT,
   env:baseEnv,
   expectTests:false,
   repro:'npm --prefix backend run typecheck'
  });
 }
 if(plan.checks.importGraph){
  steps.push({
   name:'import-graph',
   cmd:process.execPath,
   args:['--test','--test-reporter=tap','backend/tests/import-graph.test.mjs'],
   cwd:ROOT,
   env:baseEnv,
   expectTests:true,
   repro:'node --test backend/tests/import-graph.test.mjs'
  });
 }
 if(plan.checks.catalogue){
  steps.push({
   name:'catalogue-check',
   cmd:process.execPath,
   args:['--experimental-strip-types','backend/tools/season-one-candidate.mts','--check'],
   cwd:ROOT,
   env:baseEnv,
   expectTests:false,
   repro:'npm --prefix backend run catalogue:check'
  });
 }
 if(plan.checks.integrity){
  steps.push({
   name:'db-integrity',
   cmd:process.execPath,
   args:['backend/tools/db-integrity-check.mjs','--json'],
   cwd:ROOT,
   env:baseEnv,
   expectTests:false,
   repro:'node backend/tools/db-integrity-check.mjs'
  });
 }
 if(plan.checks.contracts.length>0){
  const args=['--experimental-strip-types','--test','--test-reporter=tap'];
  if(testName)args.push('--test-name-pattern='+testName);
  args.push(...plan.checks.contracts);
  steps.push({
   name:`backend-contracts (${plan.checks.contracts.length})`,
   cmd:process.execPath,
   args,
   cwd:ROOT,
   env:baseEnv,
   expectTests:true,
   files:plan.checks.contracts,
   repro:`${seed?`FC_PROPERTY_SEED=${seed} `:''}node --experimental-strip-types --test ${testName?`--test-name-pattern=${JSON.stringify(testName)} `:''}${plan.checks.contracts.join(' ')}`
  });
 }
 if(plan.checks.extraSiteTests.length>0){
  const args=['--test','--test-reporter=tap'];
  if(testName)args.push('--test-name-pattern='+testName);
  args.push(...plan.checks.extraSiteTests);
  steps.push({
   name:`shared-site-contracts (${plan.checks.extraSiteTests.length})`,
   cmd:process.execPath,
   args,
   cwd:ROOT,
   env:baseEnv,
   expectTests:true,
   files:plan.checks.extraSiteTests,
   repro:`node --test ${plan.checks.extraSiteTests.join(' ')}`
  });
 }
 if(plan.checks.migrations.length>0){
  for(const file of plan.checks.migrations){
   const args=['-B','-m','unittest',file];
   if(testName)args.push('-k',testName);
   steps.push({
    name:`migration:${file.split('/').at(-1)}`,
    cmd:pyCmd,
    args,
    cwd:ROOT,
    env:baseEnv,
    expectTests:true,
    files:[file],
    repro:`python3 -B -m unittest ${file}${testName?` -k ${testName}`:''}`
   });
  }
 }
 if(plan.checks.runtimes.length>0){
  const rf04Special=plan.checks.runtimes.filter(f=>RF04_POSITIVE_WRITER_SUITES.includes(f));
  const standardRuntimes=plan.checks.runtimes.filter(f=>!RF04_POSITIVE_WRITER_SUITES.includes(f));
  if(standardRuntimes.length>0){
   const relFiles=standardRuntimes.map(f=>f.replace(/^backend\//,''));
   const args=[join(BACKEND_DIR,'node_modules','vitest','vitest.mjs'),'run',...relFiles];
   if(testName)args.push('-t',testName);
   steps.push({
    name:`backend-runtime (${standardRuntimes.length})`,
    cmd:process.execPath,
    args,
    cwd:BACKEND_DIR,
    env:{...baseEnv,CI:'true'},
    expectTests:true,
    files:standardRuntimes,
    repro:`node backend/node_modules/vitest/vitest.mjs run ${relFiles.join(' ')}${testName?` -t ${JSON.stringify(testName)}`:''}`
   });
  }
  if(rf04Special.length>0){
   const relFiles=rf04Special.map(f=>f.replace(/^backend\//,''));
   if(dirty){
    steps.push({
     name:`backend-runtime-rf04 (${rf04Special.length})`,
     skippedDirtyRf04:true,
     files:rf04Special,
     repro:`node backend/tools/run-rf04-runtime-profiles.mjs ${relFiles.join(' ')}`
    });
   }else{
    const args=['backend/tools/run-rf04-runtime-profiles.mjs',...relFiles];
    if(testName)args.push('-t',testName);
    steps.push({
     name:`backend-runtime-rf04 (${rf04Special.length})`,
     cmd:process.execPath,
     args,
     cwd:ROOT,
     env:{...baseEnv,CI:'true'},
     expectTests:true,
     files:rf04Special,
     repro:`node backend/tools/run-rf04-runtime-profiles.mjs ${relFiles.join(' ')}`
    });
   }
  }
 }
 return steps;
}

export function executeStep(step,{maxLines=40,timeoutMs=0}={}){
 if(step.skippedDirtyRf04){
  return {
   name:step.name,
   status:'PENDING',
   cause:'configuration',
   exitCode:0,
   durationMs:0,
   counts:null,
   logPath:null,
   truncated:false,
   details:{
    scenario:'RF-04 positive-writer runtime suites require a clean tracked working tree (run after committing changes).',
    reproduceCommand:step.repro
   }
  };
 }
 const t0=Date.now();
 const result=spawnSync(step.cmd,step.args,{
  cwd:step.cwd||ROOT,
  env:step.env||process.env,
  encoding:'utf8',
  maxBuffer:32*1024*1024,
  timeout:timeoutMs||undefined
 });
 const durationMs=Date.now()-t0;
 const rawOutput=redactSecrets([result.stdout||'',result.stderr||''].filter(Boolean).join('\n'));
 const timedOut=Boolean(result.error&&result.error.code==='ETIMEDOUT');
 const spawnError=result.error&&!timedOut?result.error.message:null;
 const signal=result.signal||null;
 const counts=parseTestCounts(rawOutput);
 const diag=extractDiagnostics(rawOutput,{maxLines});

 let status='FAIL';
 let exitCode=Number.isInteger(result.status)?result.status:1;
 if(timedOut){
  status='UNKNOWN';
  exitCode=124;
 }else if(spawnError||signal){
  status='UNKNOWN';
  exitCode=exitCode||1;
 }else if(exitCode===0&&(!counts||counts.failed===0)){
  if(step.expectTests&&(!counts||counts.executed===0)){
   status='FAIL';
   exitCode=1;
  }else{
   status='PASS';
  }
 }else{
  status='FAIL';
  if(exitCode===0)exitCode=1;
 }

 const cause=classifyFailureCause({status,exitCode:result.status,signal,timedOut,spawnError,rawOutput,counts,expectTests:step.expectTests});
 const truncated=diag.totalLines>maxLines;
 const needsLog=status!=='PASS'||truncated;
 const logPath=needsLog?saveLog(step.name,rawOutput):null;
 const details=status==='PASS'?null:extractFailureDetails(rawOutput,[step.cmd,...step.args]);
 if(details&&!details.reproduceCommand)details.reproduceCommand=step.repro;
 if(status==='FAIL'&&step.expectTests&&result.status===0&&(!counts||counts.executed===0)){
  details.scenario='Zero tests executed (refusing false PASS). Check test name pattern or test file discovery.';
 }

 return {
  name:step.name,
  status,
  cause,
  exitCode,
  signal,
  timedOut,
  spawnError,
  durationMs,
  counts,
  totalLines:diag.totalLines,
  totalBytes:Buffer.byteLength(rawOutput,'utf8'),
  truncated,
  logPath,
  failingTests:diag.failingTests,
  errorLines:status==='PASS'?[]:(diag.errorLines.length?diag.errorLines:diag.tailLines).slice(0,maxLines),
  repro:step.repro,
  details
 };
}

export function parseCliArgs(argv){
 const opts={
  mode:'affected',
  modeExplicit:false,
  integrity:false,
  suite:null,
  seed:null,
  testName:null,
  base:null,
  files:null,
  json:false,
  verbose:false,
  maxLines:35,
  timeoutMs:0,
  includeSlow:false,
  handoff:false,
  help:false,
  unknownArgs:[]
 };
 for(let i=0;i<argv.length;i++){
  const a=argv[i];
  if(a==='--plan'||a==='--quick'||a==='--affected'||a==='--full'){
   opts.mode=a.slice(2);
   opts.modeExplicit=true;
  }else if(a==='--integrity'){
   opts.integrity=true;
  }else if(a==='--suite'||a==='--repro'){
   opts.suite=argv[++i]||null;
  }else if(a.startsWith('--suite=')){
   opts.suite=a.slice('--suite='.length);
  }else if(a.startsWith('--repro=')){
   opts.suite=a.slice('--repro='.length);
  }else if(a==='--seed'){
   opts.seed=argv[++i]||null;
  }else if(a.startsWith('--seed=')){
   opts.seed=a.slice('--seed='.length);
  }else if(a==='--test-name'||a==='-t'){
   opts.testName=argv[++i]||null;
  }else if(a.startsWith('--test-name=')){
   opts.testName=a.slice('--test-name='.length);
  }else if(a==='--base'){
   opts.base=argv[++i]||null;
  }else if(a.startsWith('--base=')){
   opts.base=a.slice('--base='.length);
  }else if(a==='--files'){
   opts.files=(argv[++i]||'').split(',').map(s=>s.trim()).filter(Boolean);
  }else if(a.startsWith('--files=')){
   opts.files=a.slice('--files='.length).split(',').map(s=>s.trim()).filter(Boolean);
  }else if(a==='--json'){
   opts.json=true;
  }else if(a==='--verbose'){
   opts.verbose=true;
   opts.maxLines=120;
  }else if(a==='--max-lines'){
   opts.maxLines=Math.max(10,Number(argv[++i])||35);
  }else if(a==='--timeout-ms'){
   opts.timeoutMs=Math.max(0,Number(argv[++i])||0);
  }else if(a==='--include-slow'){
   opts.includeSlow=true;
  }else if(a==='--handoff'){
   opts.handoff=true;
  }else if(a==='--help'||a==='-h'){
   opts.help=true;
  }else{
   opts.unknownArgs.push(a);
  }
 }
 return opts;
}

function usage(){
 return [
  'Football Conductor — Backend Validation Runner (AI-HARNESS-07, local-only)',
  '',
  'Usage:',
  '  node tools/backend-check.mjs [--plan | --quick | --affected | --full] [options]',
  '',
  'Modes:',
  '  --plan                 Read-only change analysis & test selection (no execution)',
  '  --quick                Fast iteration checks (typecheck, static, targeted contracts; not full)',
  '  --affected             Default: targeted contracts, runtimes, migrations & integrity',
  '  --full                 LOCAL FULL backend validation (does NOT replace GitHub FULL CI)',
  '',
  'Options:',
  '  --integrity            Run isolated local SQLite DB integrity & migration safety check',
  '  --suite <name|path>    Run a specific suite (typecheck, discovery, import-graph, catalogue,',
  '                         routes, invariants, integrity, contracts, runtime, migrations, or file)',
  '  --repro <file>         Reproduce a single test file (combine with --seed and/or --test-name)',
  '  --seed <value>         Deterministic property-test seed (sets FC_PROPERTY_SEED)',
  '  --test-name <pattern>  Filter test name inside selected suite',
  '  --base <git-ref>       Explicit Git base reference (default: origin/main or main)',
  '  --files <a,b>          Simulate changed files for --plan (no Git diff)',
  '  --include-slow         Include multi-minute suites (progression-career, season56 e2e)',
  '  --timeout-ms <ms>      Per-step timeout in milliseconds',
  '  --json                 Machine-readable JSON output',
  '  --verbose              Extended diagnostic lines',
  '  --handoff              Include AI-HARNESS-05 handoff summary block'
 ].join('\n');
}

function renderHumanReport(report,{verbose=false}={}){
 const out=[];
 out.push(`BACKEND_CHECK | status=${report.status}${report.cause?` | cause=${report.cause}`:''} | mode=${report.mode} | level=${report.certificationLevel} | duration=${(report.durationMs/1000).toFixed(2)}s`);
 out.push(`Git: base=${report.gitBase?.baseRef||'unavailable'} head=${report.gitBase?.head?.slice(0,12)||'unknown'} changed=${report.plan.changedCount} areas=[${report.plan.areas.join(', ')||'none'}] fallback=${report.plan.conservativeFallback}`);
 if(report.plan.reasons.length){
  for(const r of report.plan.reasons)out.push(`Selection: ${r}`);
 }
 if(report.mode==='plan'){
  out.push(`Planned steps (${report.plannedSteps.length}):`);
  for(const s of report.plannedSteps){
   const preview=!verbose&&s.files&&s.files.length>6
    ?`${s.files.slice(0,4).join(', ')}, ... (+${s.files.length-4} more; use --verbose or --json for full list)`
    :s.repro;
   out.push(`  - ${s.name}: ${preview}`);
  }
  if(report.plan.excludedSlowSuites.length){
   out.push(`Excluded slow suites (use --include-slow or GitHub FULL): ${report.plan.excludedSlowSuites.join(', ')}`);
  }
  return out.join('\n');
 }
 if(report.isolation&&!report.isolation.ok){
  out.push('LOCAL ISOLATION VIOLATION:');
  for(const v of report.isolation.violations)out.push(`  - ${v}`);
  return out.join('\n');
 }
 if(report.preflight&&!report.preflight.ok){
  out.push('ENVIRONMENT PREFLIGHT FAILED (refusing false PASS):');
  for(const issue of report.preflight.issues)out.push(`  - [${issue.tool}] ${issue.message}`);
  return out.join('\n');
 }
 for(const step of report.steps){
  const countStr=step.counts?` tests=${step.counts.executed} pass=${step.counts.passed} fail=${step.counts.failed}`:'';
  out.push(`  [${step.status}] ${step.name} (${(step.durationMs/1000).toFixed(2)}s${countStr}${step.cause?` cause=${step.cause}`:''})`);
  if(step.status!=='PASS'){
   if(step.details?.file)out.push(`    Location: ${step.details.file}${step.details.line?':'+step.details.line:''}`);
   if(step.details?.expected)out.push(`    Expected: ${step.details.expected}`);
   if(step.details?.actual)out.push(`    Actual:   ${step.details.actual}`);
   if(step.details?.seed)out.push(`    Seed:     ${step.details.seed}`);
   if(step.details?.reproduceCommand)out.push(`    Repro:    ${step.details.reproduceCommand}`);
   for(const line of (step.errorLines||[]).slice(0,15))out.push(`    | ${line}`);
  }
  if(step.logPath){
   out.push(`    Full log (${step.totalLines} lines, ${step.totalBytes} B${step.truncated?', truncated':''}): ${step.logPath}`);
  }
 }
 if(report.mode==='full'){
  out.push('Note: LOCAL FULL does NOT replace GitHub Actions FULL certification (ci-general.yml / CI Result).');
 }
 if(report.handoff){
  out.push('');
  out.push(report.handoff);
 }
 return out.join('\n');
}

export async function runBackendCheck(argv=process.argv.slice(2),{cwd=ROOT,env=process.env}={}){
 const started=Date.now();
 const opts=parseCliArgs(argv);
 if(opts.help){
  return {status:'PASS',exitCode:0,helpText:usage()};
 }
 const isolation=assertLocalIsolation({env,wranglerTomlPath:join(cwd,'backend','wrangler.toml'),argv});
 if(!isolation.ok){
  const report={
   status:'FAIL',
   cause:'configuration',
   exitCode:2,
   mode:opts.mode,
   certificationLevel:'BLOCKED_REMOTE_GUARD',
   durationMs:Date.now()-started,
   isolation,
   gitBase:{ok:false,baseRef:opts.base,head:null},
   plan:{changedCount:0,areas:[],conservativeFallback:false,reasons:['Blocked by local-only database isolation guard.'],excludedSlowSuites:[]},
   steps:[]
  };
  return report;
 }
 if(opts.unknownArgs.length){
  return {
   status:'FAIL',
   cause:'configuration',
   exitCode:2,
   mode:opts.mode,
   certificationLevel:'INVALID_ARGS',
   durationMs:Date.now()-started,
   isolation,
   gitBase:{ok:false,baseRef:opts.base,head:null},
   plan:{changedCount:0,areas:[],conservativeFallback:false,reasons:[`Unknown arguments: ${opts.unknownArgs.join(', ')}`],excludedSlowSuites:[]},
   steps:[]
  };
 }

 const manifest=loadOwnershipManifest(cwd);
 const graph=await buildBackendDependencyGraph(cwd);
 const changed=opts.files
  ?{gitBase:resolveGitBase({base:opts.base,cwd}),entries:opts.files.map(p=>({path:posixPath(p),status:'M',oldPath:null,sources:['cli']})),dirty:false}
  :collectChangedFiles({base:opts.base,cwd});

 const plan=selectBackendValidation({
  mode:opts.mode,
  changedEntries:changed.entries,
  gitBase:changed.gitBase,
  manifest,
  graph,
  includeSlow:opts.includeSlow,
  integrityOnly:opts.integrity&&!opts.suite&&!opts.modeExplicit,
  explicitSuite:opts.suite
 });
 if(opts.integrity&&!plan.checks.integrity)plan.checks.integrity=true;

 if(plan.unknownSuite){
  return {
   status:'FAIL',
   cause:'configuration',
   exitCode:2,
   mode:opts.mode,
   certificationLevel:'INVALID_SUITE',
   durationMs:Date.now()-started,
   isolation,
   gitBase:changed.gitBase,
   plan,
   steps:[]
  };
 }

 const plannedSteps=buildSteps(plan,{seed:opts.seed,testName:opts.testName,dirty:changed.dirty});

 if(opts.mode==='plan'){
  return {
   status:'PASS',
   cause:null,
   exitCode:0,
   mode:'plan',
   certificationLevel:plan.certificationLevel,
   durationMs:Date.now()-started,
   isolation,
   gitBase:changed.gitBase,
   plan,
   plannedSteps:plannedSteps.map(s=>({name:s.name,repro:s.repro,files:s.files||null})),
   steps:[]
  };
 }

 const preflight=checkEnvironment({plan,root:cwd});
 if(!preflight.ok){
  return {
   status:'UNKNOWN',
   cause:'environment',
   exitCode:2,
   mode:opts.mode,
   certificationLevel:plan.certificationLevel,
   durationMs:Date.now()-started,
   isolation,
   preflight,
   gitBase:changed.gitBase,
   plan,
   steps:[]
  };
 }

 const steps=[];
 for(const step of plannedSteps){
  steps.push(executeStep(step,{maxLines:opts.maxLines,timeoutMs:opts.timeoutMs}));
 }

 let status='PASS';
 let cause=null;
 let exitCode=0;
 const failed=steps.find(s=>s.status==='FAIL');
 const unknown=steps.find(s=>s.status==='UNKNOWN');
 const pending=steps.find(s=>s.status==='PENDING');
 if(unknown){
  status='UNKNOWN';
  cause=unknown.cause||'unknown';
  exitCode=unknown.exitCode||1;
 }else if(failed){
  status='FAIL';
  cause=failed.cause||'unknown';
  exitCode=failed.exitCode||1;
 }else if(pending){
  status='PENDING';
  cause=pending.cause||'configuration';
  exitCode=0;
 }

 const report={
  status,
  cause,
  exitCode,
  mode:opts.mode,
  certificationLevel:plan.certificationLevel,
  durationMs:Date.now()-started,
  isolation,
  preflight,
  gitBase:changed.gitBase,
  plan,
  steps
 };
 if(opts.handoff||status!=='PASS'){
  report.handoff=formatHandoffSnippet(report);
 }
 return report;
}

const isMain=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(isMain){
 const opts=parseCliArgs(process.argv.slice(2));
 const report=await runBackendCheck(process.argv.slice(2));
 if(report.helpText){
  console.log(report.helpText);
  process.exit(0);
 }
 if(opts.json){
  console.log(JSON.stringify(report,null,2));
 }else{
  console.log(renderHumanReport(report,{verbose:opts.verbose}));
 }
 process.exit(report.exitCode);
}
