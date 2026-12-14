// Test-only, exact Git identities. No fetch, deploy or remote database access.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {cpSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
export const root=fileURLToPath(new URL('../../',import.meta.url));
export const R1=Object.freeze({head:'8de8d81875f9cbf1d247cbb710d08c43e041f5f9',tree:'7d4596140e5067de4bb4e9ed74fedd36802c74e3',tag:'r1-rf04-8de8d818',object:'45c57f7795b4b864c84d3c9cd636a6e780e9ab43'});
// The release baseline is not the immutable rollback floor. It includes Reset Contracts.
export const CONTRACTS_BASE=Object.freeze({head:'2f0801db59dd7bcaf9274f75789d4cad0874c030',tree:'7d452dbd83c341c0274386c9db972be6e777cf77'});
export const SPORTING_BASE=Object.freeze({head:'10f5ecd38728da477fc7b9100106ea22ca35589b',tree:'e0c3188b31f16a4bf3f6e2db9e608fc2d6bbf139'});
export const RF05_BASE=Object.freeze({head:'9667c8d7eee9ef81683cfeefea3d2187e35a2792',tree:'e1a4a9e9dbbaf45bf761ddd7c8313c5517f89d57'});
export const router='backend/src/http-admin.ts';
const frozen='const playerReplayCreationFrozen:boolean=true;',active='const playerReplayCreationFrozen:boolean=false;';
export const hash=v=>createHash('sha256').update(v).digest('hex');
export const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const read=(cwd,p)=>readFileSync(join(cwd,p));
export function identity(cwd){return {head:git(cwd,'rev-parse','HEAD'),tree:git(cwd,'rev-parse','HEAD^{tree}')};}
export function requireClean(cwd){assert.equal(git(cwd,'status','--porcelain','--untracked-files=no'),'','Tracked source changed');}
function assertPhase(cwd,expected,other){const s=read(cwd,router).toString();assert.equal(s.split(expected).length,2);assert.ok(!s.includes(other));}
// RF05 release scope only; ordinary regression runs do not consult this allowlist.
export const approvedFiles=new Set([
 'backend/src/http-admin.ts','backend/src/players-generation-command.ts',
 'backend/package.json','backend/tools/rf05-profile-sources.mjs','backend/tools/run-rf05-runtime-profiles.mjs',
 'backend/tools/rf05-native-build-evidence.mts','backend/tools/run-rf05-build-evidence.mjs','backend/tools/rf05-cross-version.mjs',
 'backend/tests/players-generation-runtime.test.ts','backend/tests/rf04-rollback-floor-runtime.test.ts',
 'backend/tests/rf05-native-writer-runtime.test.ts','backend/tests/rf05-profile-contract.test.ts',
 'tools/rf05-browser-replay.mjs','tools/rf05-certification-ledger.mjs',
 '.github/workflows/ci-general.yml','.github/workflows/ci-periodic-full.yml',
 'tools/ci-general-tests.json','tools/ci-test-ownership.json','tests/branding.test.mjs',
 'docs/admin-player-generation.md','docs/ci/README.md'
]);
const newFiles=new Set([
 'backend/tools/rf05-profile-sources.mjs','backend/tools/run-rf05-runtime-profiles.mjs',
 'backend/tools/rf05-native-build-evidence.mts','backend/tools/run-rf05-build-evidence.mjs','backend/tools/rf05-cross-version.mjs',
 'backend/tests/rf05-native-writer-runtime.test.ts','backend/tests/rf05-profile-contract.test.ts',
 'tools/rf05-browser-replay.mjs','tools/rf05-certification-ledger.mjs'
]);
// Reviewed Git blobs for the two exact productive edits, including the complete
// Reset Contracts router delta already present in the new baseline.
const productiveBlobs=Object.freeze({
 [router]:['61962923959988c8434a78d32a40696d35b815f9','fdf5efd4a96f28fdcb0459c2249283f02274c8ee'],
 'backend/src/players-generation-command.ts':['f9ad89e797fe19bf5d982d67e858e8cb2fe096bc','f0ce6fe47fc6c25b3372b7721753c66681c73324']
});
export const resetContractsDelta=Object.freeze({
 'assets/admin-inspection.js':'3bda8c8fb841ab357890f3260139b465c3493183',
 'backend/src/api-route-inventory.mjs':'02d17aa8ebbe38da2554912bdc535c6266940387',
 [router]:'a737ef9473ce0c1fd64a0b3edf4f35950a8e4f32',
 'backend/src/reset-contracts-command.ts':'e7cada4a805b86805a0b8e4a75203e63e386041b',
 'backend/tests/admin-signed-contract-inspection-runtime.test.ts':'5e75bab14ad1107ba9216417a42ff77f0d967b67',
 'backend/tests/auth-boundaries-runtime.test.ts':'1491c2b1cb5f8933eb3569dac9321121ffd340f7',
 'backend/tests/test_player_reset_migration.py':'6513ef9d87c4b49fe74129aa40e9c749d9598abd',
 'tools/ci-general-browser.mjs':'efedc23eaac39b2cfd0916844cfada853cf070f4'
});
export const resetContractsBefore=Object.freeze({
 'assets/admin-inspection.js':'2b7fced6bc33df8ac323c4b6d5b5c2d02946f7c0',
 'backend/src/api-route-inventory.mjs':'3f05bf955bd784f412366c186ebf5f8b6a456b82',
 [router]:'8b349d519decd59b53f1c2a05a401234562c7559',
 'backend/src/reset-contracts-command.ts':'0'.repeat(40),
 'backend/tests/admin-signed-contract-inspection-runtime.test.ts':'007b5db4b17c09c38e1c3d047b6095feb7b311aa',
 'backend/tests/auth-boundaries-runtime.test.ts':'f27b2778caee7d5cfe6bb13f4d9e0fae3e2447ea',
 'backend/tests/test_player_reset_migration.py':'f7eb2f88a679cfc7cd757b3aff16715ee7eefe0e',
 'tools/ci-general-browser.mjs':'ac365e7815d744d32cdb7edb41d5fdbe5cb4e434'
});
// The subsequent #1067 sporting reset delta is reviewed separately; neither
// baseline is part of the one-time RF05 feature delta.
export const sportingResetBefore=Object.freeze({
 [router]:resetContractsDelta[router],
 'backend/src/opening-world-retained.ts':'6a17c3fa2f81dc9e9f51b8a6c329536747bafe66',
 'backend/src/sporting-reset-preview.ts':'029d5d8df52561a4d9825117ebb3d859171123ac',
 'backend/tests/season-zero-entrants-runtime.test.ts':'ed0dc8ecf2c407b31a0a88d0263134d2bb7c822a',
 'tools/ci-general-tests.json':'cedcde83f1b67d07130a057df30839bf02b44dc1'
});
export const sportingResetDelta=Object.freeze({
 [router]:productiveBlobs[router][0],
 'backend/src/opening-world-retained.ts':'bc84cd7c63d7331368592ce534d513581ddb51fb',
 'backend/src/sporting-reset-preview.ts':'127fdc4d2896fbfa72c808e262f458ea9ba82e41',
 'backend/tests/season-zero-entrants-runtime.test.ts':'ba88e10efeacc810a284b655e1d66f61d27c8ddb',
 'tools/ci-general-tests.json':'2cefc2b41228339a681359329d95bf4d4636a6f0'
});
// Independently reviewed CI-OPT V2 baseline; it is not part of the RF05 feature delta.
export const ciOptBefore=Object.freeze({
 '.github/workflows/ci-general.yml':'a823403640a5e4b115a46e73ddd16a9e8c3b48b1',
 'backend/tests/formation-backfill-world.test.mts':'0685b89f3b9ddf9d91479dac40b2bc38c54fed86',
 'backend/tools/run-contracts.mjs':'2c3a3193ecda8b65479582042f15c944b1bfe4a8',
 'docs/ci/README.md':'bd56298f6ce7d125e0a34d6235e7fa2c2d9d7cc6',
 'match-engine/tests/isolated-dribble-touches.test.mjs':'38db6cab50938fcb1a9abb01ed48f69f7c2d4de9',
 'match-engine/tests/solo-carry-native-fixed-lab.test.mjs':'4b82aee70964e3aca056a6dfdca4e7891d07c6ae',
 'tests/admin-page.test.mjs':'b7d16082c23f235ef6e36d4a183016f3ab58b03f',
 'tests/backend-test-discovery.test.mjs':'bb7f5c9fe59684603250faca7384f4002d03f7dd',
 'tests/ci-general-contract.test.mjs':'045466d1101f05e4d5f5c1263e2bd8cf75b62f3a',
 'tests/dev-preview-02d-security.test.mjs':'892d28db3569796c538773c018bb763b02995780',
 'tests/dev-preview-artifact.test.mjs':'492b39e913a3871bbdc7f8d4bb93a6cb3ff6a911',
 'tests/dev-standings-preview.test.mjs':'8a271289a50b3ef99bdf44abd982d74aee8261ef',
 'tests/match-detail.test.mjs':'809549940a1c6e949ebc816f9f4c5064bf0ab8cd',
 'tests/provider-selectors.test.mjs':'88c6cdf2bf560644c5b82e9a22178d06f9bde1f0',
 'tests/publication-gate.test.mjs':'947b8adda5b531c98b8ad2ba6c08ac01bf5b39ba',
 'tools/ci-general.mjs':'77451856eb70411b8130a35937ecdd82340e8f89'
});
export const ciOptDelta=Object.freeze({
 '.github/workflows/ci-general.yml':'56e69d09d71c7f6c8f493d62470ca01b52806c9f',
 'backend/tests/formation-backfill-world.test.mts':'70d1ee9aa6cd2147ac725da71ccf2eafe3c52e47',
 'backend/tools/run-contracts.mjs':'b9224614b6db548269a9d3e957dc0e6e0d8004ea',
 'docs/ci/README.md':'50ace46ffc5b766b7739c1bb20bebce7b8d46769',
 'match-engine/tests/isolated-dribble-touches.test.mjs':'4412f04fce9dc8e01179ce6b330379b5285864d1',
 'match-engine/tests/solo-carry-native-fixed-lab.test.mjs':'5a80d07b06e775f81886146f9cf89d021fe1152c',
 'tests/admin-page.test.mjs':'a1d4319eb88ecb0220eca6af5628e08a9d8064c2',
 'tests/backend-test-discovery.test.mjs':'f88ac2a3f7c17e411f055f9d131ba582afe62e01',
 'tests/ci-general-contract.test.mjs':'daef832c6383f35aac3d148fd6ab30822140f8b9',
 'tests/dev-preview-02d-security.test.mjs':'2b0f655cb7de1d95f0117a2f3ee55f2e61904a89',
 'tests/dev-preview-artifact.test.mjs':'ed6875946433defc950151e56190c5147d8e23b3',
 'tests/dev-standings-preview.test.mjs':'73be5e88d211065df308ce70e561a63d9a83abd4',
 'tests/match-detail.test.mjs':'98439993f23e187234ee962a37cff1510f3aeb92',
 'tests/provider-selectors.test.mjs':'1a2eee53fb5115d682a2a21fa63fac91fb9089de',
 'tests/publication-gate.test.mjs':'197d292dfbe3d13e2d18dee0a933d5f5fb735d8d',
 'tools/ci-general.mjs':'7322dc8abd269ed3a7493ee4783eccc21c6e31d3'
});
const sha=/^[a-f0-9]{40}$/,zero='0'.repeat(40),digest=/^[a-f0-9]{64}$/;
function exactPaths(rows,expected){assert.deepEqual(rows.map(r=>r.path).sort(),[...expected].sort(),'Unexpected, missing or duplicate scope path');}
// Raw NUL-separated diff: no rename detection, no pathname unquoting guesses.
export function readDelta(cwd,base,head){
 assert.ok(sha.test(base)&&sha.test(head));
 const raw=execFileSync('git',['diff','--raw','--no-abbrev','--no-renames','-z',base,head,'--'],{cwd,encoding:'utf8'});
 if(!raw)return [];
 const fields=raw.split('\0');assert.equal(fields.pop(),'');assert.equal(fields.length%2,0);
 const changes=[];
 for(let i=0;i<fields.length;i+=2){
  const match=/^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]{40}) ([a-f0-9]{40}) ([AM])$/.exec(fields[i]);
  assert.ok(match,'Unexpected diff record: '+fields[i]);const [,oldMode,newMode,before,after,status]=match;
  changes.push({path:fields[i+1],status,oldMode,newMode,before,after});
 }
 return changes;
}
function validateChanges(rows,paths,additions){
 exactPaths(rows,paths);
 for(const c of rows){const added=additions.has(c.path);assert.equal(c.status,added?'A':'M');assert.equal(c.oldMode,added?'000000':'100644');assert.equal(c.newMode,'100644');assert.ok(sha.test(c.before)&&sha.test(c.after));assert.notEqual(c.after,zero);assert.equal(c.before===zero,added);assert.notEqual(c.before,c.after);}
}
export function validateScopeReport(report,expectedHead,expectedTree){
 assert.ok(sha.test(expectedHead)&&sha.test(expectedTree));assert.equal(report.version,1);
 assert.equal(report.head,expectedHead);assert.equal(report.tree,expectedTree);
 assert.notEqual(report.head,RF05_BASE.head);assert.notEqual(report.head,R1.head);
 assert.deepEqual(report.base,RF05_BASE);assert.deepEqual(report.sportingBase,SPORTING_BASE);assert.deepEqual(report.contractsBase,CONTRACTS_BASE);assert.deepEqual(report.r1,R1);
 assert.equal(report.sourceOnly,true);assert.equal(report.publicationAuthorized,false);
 assert.ok(digest.test(report.diffSha256));
 validateChanges(report.baselineDelta,Object.keys(resetContractsDelta),new Set(['backend/src/reset-contracts-command.ts']));
 for(const c of report.baselineDelta)assert.deepEqual([c.before,c.after],[resetContractsBefore[c.path],resetContractsDelta[c.path]],'Reset Contracts baseline blob differs: '+c.path);
 validateChanges(report.sportingDelta,Object.keys(sportingResetDelta),new Set());
 for(const c of report.sportingDelta)assert.deepEqual([c.before,c.after],[sportingResetBefore[c.path],sportingResetDelta[c.path]],'Sporting Reset baseline blob differs: '+c.path);
 validateChanges(report.ciOptDelta,Object.keys(ciOptDelta),new Set());
 for(const c of report.ciOptDelta)assert.deepEqual([c.before,c.after],[ciOptBefore[c.path],ciOptDelta[c.path]],'CI-OPT baseline blob differs: '+c.path);
 validateChanges(report.changes,approvedFiles,newFiles);
 for(const c of report.changes)if(Object.hasOwn(ciOptDelta,c.path))assert.equal(c.before,ciOptDelta[c.path],'RF05 must build on the certified CI-OPT blob: '+c.path);
 for(const c of report.changes)if(Object.hasOwn(productiveBlobs,c.path))assert.deepEqual([c.before,c.after],productiveBlobs[c.path],'Productive edit differs: '+c.path);
 const policy=report.changes.find(c=>c.path==='tools/ci-general-tests.json');
 assert.deepEqual([policy.before,policy.after],[sportingResetDelta[policy.path],'f5b09c9a02313941fbbf581e5ce3c4ea9391d19b'],'Sporting Reset General inventory must be preserved exactly');
 return report;
}
// Ordinary regression admission checks actual source and historical identity,
// never a feature-specific changed-path list. Compatibility prerequisites are
// checked only where they are needed (e.g. R1 dependency reuse and shared D1).
export function preflight(){
 const s1=identity(root);requireClean(root);
 if(process.env.EXPECTED_SHA)assert.equal(s1.head,process.env.EXPECTED_SHA);
 assert.notEqual(s1.head,R1.head);assertPhase(root,active,frozen);
 assert.equal(git(root,'rev-parse','refs/tags/'+R1.tag),R1.object);
 assert.equal(git(root,'rev-parse','refs/tags/'+R1.tag+'^{commit}'),R1.head);
 assert.equal(git(root,'rev-parse',R1.head+'^{tree}'),R1.tree);
 git(root,'merge-base','--is-ancestor',R1.head,s1.head);
 return s1;
}
// Mandatory RF05 release gate, separate from ordinary CI. Requires explicit
// exact candidate identity; never selects or suppresses any regression test.
export function certifyRf05Scope(expectedHead,expectedTree){
 assert.ok(sha.test(expectedHead)&&sha.test(expectedTree),'Explicit exact candidate HEAD and tree required');
 const s1=preflight();assert.deepEqual(s1,{head:expectedHead,tree:expectedTree});
 assert.equal(git(root,'status','--porcelain','--untracked-files=normal'),'','Untracked or modified source in release scope checkout');
 assert.equal(git(root,'rev-parse',RF05_BASE.head+'^{tree}'),RF05_BASE.tree);
 assert.equal(git(root,'rev-parse',CONTRACTS_BASE.head+'^{tree}'),CONTRACTS_BASE.tree);
 assert.equal(git(root,'rev-parse',SPORTING_BASE.head+'^{tree}'),SPORTING_BASE.tree);
 git(root,'merge-base','--is-ancestor',R1.head,CONTRACTS_BASE.head);
 git(root,'merge-base','--is-ancestor',CONTRACTS_BASE.head,SPORTING_BASE.head);
 git(root,'merge-base','--is-ancestor',SPORTING_BASE.head,RF05_BASE.head);
 git(root,'merge-base','--is-ancestor',RF05_BASE.head,s1.head);
 const baselineDelta=readDelta(root,R1.head,CONTRACTS_BASE.head),sportingDelta=readDelta(root,CONTRACTS_BASE.head,SPORTING_BASE.head),ciOptDelta=readDelta(root,SPORTING_BASE.head,RF05_BASE.head),changes=readDelta(root,RF05_BASE.head,s1.head);
 const protectedPaths=['backend/migrations','backend/support-migrations','backend/support-recovery-migrations','backend/package-lock.json','backend/wrangler.toml','backend/vitest.config.mts'];
 assert.equal(git(root,'diff','--name-only',RF05_BASE.head,s1.head,'--',...protectedPaths),'');
 const diff=execFileSync('git',['diff','--binary','--no-ext-diff','--no-textconv','--no-renames',RF05_BASE.head,s1.head,'--'],{cwd:root,maxBuffer:64*1024*1024});
 const report=validateScopeReport({version:1,...s1,base:RF05_BASE,sportingBase:SPORTING_BASE,contractsBase:CONTRACTS_BASE,r1:R1,baselineDelta,sportingDelta,ciOptDelta,changes,diffSha256:hash(diff),sourceOnly:true,publicationAuthorized:false},expectedHead,expectedTree);
 assert.equal(git(root,'status','--porcelain','--untracked-files=normal'),'','Source changed during release scope verification');assert.deepEqual(identity(root),s1);return report;
}
// Do not inherit Cloudflare credentials, targets, proxy overrides or arbitrary NODE_OPTIONS.
export function localEnv(head){
 const env={};
 for(const name of ['PATH','Path','HOME','USERPROFILE','SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','TMPDIR','LANG','LC_ALL','CI','PLAYWRIGHT_BROWSERS_PATH'])if(process.env[name]!==undefined)env[name]=process.env[name];
 return {...env,EXPECTED_SHA:head,CI:'true',WRANGLER_SEND_METRICS:'false',NO_PROXY:'127.0.0.1,localhost,app.localhost'};
}
export function run(cwd,args,{head=identity(cwd).head,env={},stdio='inherit'}={}){
 const p=spawnSync(process.execPath,args,{cwd,env:{...localEnv(head),...env},stdio,encoding:'utf8',maxBuffer:64*1024*1024});
 if(p.error)throw p.error;
 if(p.status!==0&&stdio==='pipe'){process.stdout.write(p.stdout??'');process.stderr.write(p.stderr??'');}
 assert.equal(p.status,0,`RF05 child failed (${p.status??p.signal}): ${args[0]}`);return p;
}
export function withR1(fn,{v0=false}={}){
 const s1=preflight(),temp=mkdtempSync(join(tmpdir(),'fc-rf05-sources-')),r1=join(temp,'r1'),copy=join(temp,'v0');
 const dirs=[];
 try{
  const checkout=dir=>{
   git(root,'worktree','add','--detach',dir,R1.head);dirs.push(dir);
   assert.deepEqual(identity(dir),{head:R1.head,tree:R1.tree});requireClean(dir);assertPhase(dir,frozen,active);
   assert.ok(read(dir,'backend/package-lock.json').equals(read(root,'backend/package-lock.json')),'Pinned locks differ');
   assert.ok(existsSync(join(root,'backend/node_modules/vitest/vitest.mjs')),'Install pinned dependencies first');
   cpSync(join(root,'backend/node_modules'),join(dir,'backend/node_modules'),{recursive:true,dereference:false,verbatimSymlinks:true});
  };
  checkout(r1);
  let original,modified;
  if(v0){checkout(copy);original=read(copy,router).toString();modified=original.replace(frozen,active);writeFileSync(join(copy,router),modified);assert.equal(git(copy,'diff','--name-only'),router);assertPhase(copy,active,frozen);}
  const profiles={r1,copy:v0?copy:null,s1,lockSha256:hash(read(r1,'backend/package-lock.json')),v0Patch:v0?{path:router,originalSha256:hash(original),profileSha256:hash(modified),nonDistributable:true}:null};
  const result=fn(profiles);
  // Synchronous callbacks only: async work must be run in a child before teardown.
  assert.ok(!result||typeof result.then!=='function','Async profile callback forbidden');
  requireClean(r1);requireClean(root);assert.deepEqual(identity(root),s1);
  if(v0){assert.equal(git(copy,'diff','--name-only'),router);assert.equal(read(copy,router).toString(),modified);}
  return result;
 }finally{
  // Attempt every removal even if a previous cleanup fails.
  const errors=[];for(const dir of dirs.reverse())try{git(root,'worktree','remove','--force',dir)}catch(e){errors.push(e)}
  try{rmSync(temp,{recursive:true,force:true})}catch(e){errors.push(e)}
  if(errors.length)throw new AggregateError(errors,'RF05 worktree cleanup failed');
 }
}
export function writeEvidence(dir,name,report){
 const path=join(root,dir);mkdirSync(path,{recursive:true});writeFileSync(join(path,name),JSON.stringify(report,null,2)+'\n');
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [command,head,tree,...extra]=process.argv.slice(2);
 assert.equal(command,'--certify-scope');assert.equal(extra.length,0);
 console.log(JSON.stringify(certifyRf05Scope(head,tree),null,2));
}
