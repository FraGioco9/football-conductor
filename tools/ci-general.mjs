// Stable general CI inventory: no changed-file or PR-metadata classification.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url),'utf8'));
// Spread the existing site inventory across the five isolated General runners.
// New/unlisted site tests default to source; no diff, issue or PR metadata selects coverage.
export const siteLanes=['source','backend','runtime','engine','browser'];
const sitePlacement={
 "backend": [
  "tests/publication-gate.test.mjs",
  "tests/dev-preview-02c-isolation.test.mjs",
  "tests/admin-page.test.mjs"
 ],
 "runtime": [
  "tests/dev-preview-02d-security.test.mjs",
  "tests/branding.test.mjs",
  "tests/players-generator-runtime-parity.test.mjs"
 ],
 "engine": [
  "tests/match-detail.test.mjs"
 ],
 "browser": [
  "tests/dev-preview-artifact.test.mjs"
 ]
};
export function partitionSite(files,placement=sitePlacement){
 assert.ok(Array.isArray(files)&&files.length>0&&new Set(files).size===files.length,'Invalid site inventory');
 const groups=Object.fromEntries(siteLanes.map(lane=>[lane,[]]));
 const assigned=new Map();
 for(const [lane,entries] of Object.entries(placement)){
  assert.ok(siteLanes.includes(lane)&&lane!=='source'&&Array.isArray(entries),'Invalid site lane: '+lane);
  for(const file of entries){
   assert.ok(files.includes(file)&&!assigned.has(file),'Invalid/duplicate site placement: '+file);
   assigned.set(file,lane);
  }
 }
 for(const file of files)groups[assigned.get(file)||'source'].push(file);
 assert.ok(Object.values(groups).every(group=>group.length>0),'Empty General site lane');
 assert.deepEqual(Object.values(groups).flat().sort(),[...files].sort(),'Incomplete site partition');
 return groups;
}
export function validateGeneral(policy=read('tools/ci-general-tests.json'),inventory=read('tools/ci-test-ownership.json')){
 assert.equal(policy.version,1);
 for(const [lane,owner] of [['site','site-node'],['runtime','backend-runtime']]){
  const files=policy[lane];
  assert.ok(Array.isArray(files)&&files.length>0,lane);
  assert.equal(new Set(files).size,files.length,lane+' duplicate');
  for(const file of files){
   assert.equal(inventory.tests[file],owner,'Invalid ownership: '+file);
   assert.ok(existsSync(new URL('../'+file,import.meta.url)),'Missing '+file);
  }
 }
 partitionSite(policy.site);
 return policy;
}
function run(command,args){
 const result=spawnSync(command,args,{stdio:'inherit'});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error(command+' failed: '+(result.signal||result.status));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const lane=process.argv[2],policy=validateGeneral();
 if(lane==='site'){
  const group=process.argv[3];
  assert.ok(process.argv.length<=4,'Unexpected site arguments');
  assert.ok(group===undefined||siteLanes.includes(group),'Unknown site lane: '+group);
  const files=group===undefined?policy.site:partitionSite(policy.site)[group];
  console.log('GENERAL_SITE_PARTITION '+JSON.stringify({lane:group||'all',files}));
  run(process.execPath,['--test','--test-concurrency=1',...files]);
 }
 else if(lane==='runtime')run('npm',['--prefix','backend','test','--',...policy.runtime.map(p=>p.slice('backend/'.length))]);
 else if(lane==='syntax'){
  const paths=execFileSync('git',['ls-files','-z','--','assets','tools'],{encoding:'utf8'}).split('\0').filter(p=>/\.(?:mjs|cjs|js)$/.test(p));
  assert.ok(paths.length>0,'Missing frontend sources');
  for(const file of paths)run(process.execPath,['--check',file]);
  console.log('Syntax checked: '+paths.length+' tracked files');
 }else throw Error('Unknown general CI lane: '+lane);
}
