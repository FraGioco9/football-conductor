// RF-04: run real frozen source and positive writer-V0 regressions in distinct local test trees.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {cpSync,existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../../',import.meta.url));
const backend=join(root,'backend');
const path='backend/src/http-admin.ts';
const frozen='const playerReplayCreationFrozen:boolean=true;';
const active='const playerReplayCreationFrozen:boolean=false;';
const positive=new Set(['tests/players-generation-runtime.test.ts','tests/player-portrait-runtime.test.ts']);
const args=process.argv.slice(2),selectors=[],exclusions=[],options=[];
for(let i=0;i<args.length;i++){
 const a=args[i];
 if(a==='--exclude'||a==='-t'||a==='--testNamePattern'){
  const value=args[++i];assert.ok(value&&!value.startsWith('-'),'Missing test selector value');
  if(a==='--exclude')exclusions.push(value);else options.push(a,value);
 }else if(a.startsWith('--exclude='))exclusions.push(a.slice('--exclude='.length));
 else if(a.startsWith('--testNamePattern='))options.push(a);
 else if(a.startsWith('-'))throw Error('Unsupported runtime profile argument: '+a+' (use exact file selectors and optional --exclude/-t)');
 else selectors.push(a);
}
const all=readdirSync(join(backend,'tests')).filter(p=>/(?:runtime\.test\.ts|^d1-integration\.test\.ts)$/.test(p)).map(p=>'tests/'+p).sort();
const normalize=p=>p.replaceAll('\\','/').replace(/^\.\//,'').replace(/^backend\//,'');
for(const p of [...selectors,...exclusions])assert.ok(all.includes(normalize(p)),'Unknown exact runtime file: '+p);
const files=all.filter(p=>(!selectors.length||selectors.map(normalize).includes(p))&&!exclusions.map(normalize).includes(p));
assert.ok(files.length,'Empty runtime inventory');
const real=files.filter(p=>!positive.has(p)),regression=files.filter(p=>positive.has(p));
assert.deepEqual([...real,...regression].sort(),files);
const git=(cwd,...a)=>execFileSync('git',a,{cwd,encoding:'utf8'}).trim();
const head=git(root,'rev-parse','HEAD'),tree=git(root,'rev-parse','HEAD^{tree}');
const original=readFileSync(join(root,path),'utf8');
assert.equal(original.split(frozen).length,2,'R1 source phase must be fixed and unique');
assert.ok(!original.includes(active),'R1 source unexpectedly active');
if(process.env.EXPECTED_SHA)assert.equal(head,process.env.EXPECTED_SHA);
function run(dir,selected,label){
 if(!selected.length)return;
 const cwd=join(dir,'backend');
 console.log('RF04_RUNTIME_PROFILE '+JSON.stringify({profile:label,head,tree,files:selected,localOnly:true,publicationAuthorized:false}));
 const proc=spawnSync(process.execPath,[join(cwd,'node_modules/vitest/vitest.mjs'),'run',...selected,...options],{cwd,stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false',CI:process.env.CI||'true'}});
 if(proc.error)throw proc.error;
 assert.equal(proc.status,0,label+' runtime failed: '+(proc.signal||proc.status));
}
run(root,real,'R1_FROZEN');
if(regression.length){
 assert.equal(git(root,'status','--porcelain','--untracked-files=no'),'','Regression copy requires clean tracked exact source');
 const temp=mkdtempSync(join(tmpdir(),'fc-rf04-runtime-')),copy=join(temp,'source');
 try{
  git(root,'worktree','add','--detach',copy,head);
  assert.equal(git(copy,'rev-parse','HEAD'),head);assert.equal(git(copy,'rev-parse','HEAD^{tree}'),tree);
  assert.equal(readFileSync(join(copy,path),'utf8'),original);
  const modified=original.replace(frozen,active);
  writeFileSync(join(copy,path),modified);
  assert.equal(git(copy,'diff','--name-only'),path);
  assert.equal(readFileSync(join(copy,path),'utf8').replace(active,frozen),original);
  assert.ok(existsSync(join(backend,'node_modules/vitest/vitest.mjs')));
  cpSync(join(backend,'node_modules'),join(copy,'backend/node_modules'),{recursive:true,dereference:false,verbatimSymlinks:true});
  console.log('RF04_REGRESSION_COPY '+JSON.stringify({head,tree,path,originalSha256:createHash('sha256').update(original).digest('hex'),profileSha256:createHash('sha256').update(modified).digest('hex'),onlySourceChange:true,nonDistributable:true}));
  run(copy,regression,'V0_GATED_TEST_ONLY');
  assert.equal(git(copy,'diff','--name-only'),path);
  assert.equal(readFileSync(join(copy,path),'utf8'),modified);
 }finally{
  if(existsSync(copy))git(root,'worktree','remove','--force',copy);
  rmSync(temp,{recursive:true,force:true});
 }
 assert.equal(readFileSync(join(root,path),'utf8'),original);
 assert.equal(git(root,'status','--porcelain','--untracked-files=no'),'');
 console.log('RF04_ISOLATED_REGRESSION_PASS');
}
