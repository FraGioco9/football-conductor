// Explicit ownership manifest. Changes require an intentional inventory review.
import {readdirSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const manifestUrl=new URL('./ci-test-ownership.json',import.meta.url);

// Explicit selection policy: omissions are never inferred from the complement
// at runtime. FULL-only here means outside the General Site/Worker selectors;
// it does not change FULL, diagnostics or other independently executed checks.
const generalUrl=new URL('./ci-general-tests.json',import.meta.url);
const scopeUrl=new URL('./ci-general-scope.json',import.meta.url);
const readJson=url=>JSON.parse(readFileSync(url,'utf8'));
export function validateGeneralScope({
 general=readJson(generalUrl),scope=readJson(scopeUrl),manifest=readJson(manifestUrl)
}={}){
 for(const [name,policy] of [['General',general],['FULL-only',scope]]){
  assert.ok(policy&&typeof policy==='object'&&!Array.isArray(policy),name+' policy must be an object');
  assert.deepEqual(Object.keys(policy).sort(),['runtime','site','version'],name+' policy keys');
  assert.equal(policy.version,1,name+' policy version');
 }
 assert.ok(manifest?.tests&&typeof manifest.tests==='object'&&!Array.isArray(manifest.tests),'Missing canonical test ownership');
 const summary={};
 for(const [lane,owner] of [['site','site-node'],['runtime','backend-runtime']]){
  const expected=Object.keys(manifest.tests).filter(file=>manifest.tests[file]===owner).sort();
  const classified=new Map();
  for(const [name,files] of [['General',general[lane]],['FULL-only',scope[lane]]]){
   assert.ok(Array.isArray(files),lane+' '+name+' must be an array');
   if(name==='General')assert.ok(files.length>0,lane+' General selection must not be empty');
   for(const file of files){
    assert.ok(typeof file==='string'&&file.length>0,lane+' '+name+' invalid test path');
    assert.ok(Object.hasOwn(manifest.tests,file),lane+' stale or unknown test: '+file);
    assert.equal(manifest.tests[file],owner,lane+' wrong owner: '+file);
    assert.ok(!classified.has(file),lane+' duplicate or overlapping classification: '+file);
    classified.set(file,name);
   }
  }
  const missing=expected.filter(file=>!classified.has(file));
  assert.equal(missing.length,0,lane+' unclassified owned test(s): '+missing.join(', ')+'; explicitly select General or FULL-only');
  assert.equal(classified.size,expected.length,lane+' incomplete classification');
  summary[lane]={total:expected.length,general:general[lane].length,fullOnly:scope[lane].length};
 }
 return summary;
}

function scan(root,prefix){return readdirSync(root,{withFileTypes:true}).flatMap(e=>e.isDirectory()?scan(new URL(e.name+'/',root),prefix+e.name+'/'):[prefix+e.name]);}
export function auditDiscovery({extra=[],manifest=JSON.parse(readFileSync(manifestUrl,'utf8'))}={}){
 const files=[...scan(new URL('../tests/',import.meta.url),'tests/'),...scan(new URL('../backend/tests/',import.meta.url),'backend/tests/'),...extra].filter(p=>!p.includes('/__pycache__/')).sort();
 const actual=new Set(files),known=new Set(Object.keys(manifest.tests));
 for(const file of actual)if(!known.has(file))throw Error('Unclassified test: '+file+'. Assign a canonical owner in tools/ci-test-ownership.json; reproduce: node tools/ci-discovery.mjs');
 for(const file of known)if(!actual.has(file))throw Error('Stale test ownership: '+file);
 const owners={};
 const scripts=JSON.parse(readFileSync(new URL('../backend/package.json',import.meta.url),'utf8')).scripts;
 const contracts=contractRunnerSource();
 function contractRunnerSource(){return readFileSync(new URL('../backend/tools/run-contracts.mjs',import.meta.url),'utf8')}

 for(const file of actual){
  const owner=manifest.tests[file];
  if(!Object.hasOwn(manifest.owners,owner))throw Error('Unknown owner '+owner+' for '+file);
  if(owner==='backend-operator'&&!scripts['test:operator'].includes(file.replace(/^backend\//,'')))throw Error('Unexecuted operator test: '+file);
  if(owner==='backend-import'&&file!=='backend/tests/import-graph.test.mjs')throw Error('Unexecuted backend import test: '+file);
  if(owner==='browser'){
   const workflows=['ci-periodic-full.yml'].map(f=>readFileSync(new URL('../.github/workflows/'+f,import.meta.url),'utf8')).join('\n');
   if(!workflows.includes(file))throw Error('Unexecuted browser test: '+file);
  }
  if(owner==='migration'&&!/^backend\/tests\/test_.*migration\.py$/.test(file))throw Error('Migration runner cannot discover: '+file);
  if(owner==='site-node'&&!/^tests\/[^/]+\.test\.mjs$/.test(file))throw Error('Site runner cannot discover: '+file);
  if(['support','manual','browser'].includes(owner)&&/\.test\.[a-z]+$/.test(file))throw Error('Executable test cannot be support: '+file);
  if(owner==='backend-runtime'&&!/(?:runtime\.test\.ts|d1-integration\.test\.ts)$/.test(file))throw Error('Vitest cannot discover: '+file);
  if(owner==='backend-contract'&&!file.endsWith('.test.ts')&&!contracts.includes(file.split('/').at(-1)))throw Error('Contract runner cannot discover: '+file);
  const source=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  if(owner==='backend-runtime'&&!/from\s*['"](?:vitest|cloudflare:)/.test(source))throw Error('Invalid runtime ownership: '+file);
  if(owner==='backend-contract'&&(!/from\s*['"]node:test['"]/.test(source)||/from\s*['"](?:vitest|cloudflare:)/.test(source)))throw Error('Invalid Node ownership: '+file);
  (owners[owner]??=[]).push(file);
 }
 return {total:actual.size,owners};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=auditDiscovery(),scope=validateGeneralScope();
 if(process.argv.includes('--summary')){
  const owners=Object.fromEntries(Object.entries(result.owners).map(([k,v])=>[k,v.length]));
  console.log(JSON.stringify({status:'PASS',total:result.total,owners,generalScope:scope}));
 }else{
  console.log(JSON.stringify(result,null,process.argv.includes('--json')?2:0));
 }
}
