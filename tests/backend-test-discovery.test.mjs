import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {discoverContracts,partitionGeneralContracts} from '../backend/tools/run-contracts.mjs';
import {validateGeneralScope} from '../tools/ci-discovery.mjs';
test('backend contract command discovers every pure test including new season policies',()=>{
 const actual=discoverContracts().map(file=>basename(file));
 const expected=readdirSync(new URL('../backend/tests/',import.meta.url)).filter(file=>(file.endsWith('.test.ts')||file==='admin-end-season-policy.test.mts'||file==='payroll-plan.test.mjs')&&/from ['"]node:test['"]/.test(readFileSync(new URL('../backend/tests/'+file,import.meta.url),'utf8'))).sort();
 assert.deepEqual(actual,expected);
 assert.ok(actual.includes('payroll-plan.test.mjs'));
 for(const name of ['cloudflare-email-delivery','international-holder-allocation-proposal','league-partial','season-calendar-multi-season','season-qualification-pots','season-two-snapshot'])assert.ok(actual.includes(name+'.test.ts'),name);
});
test('General backend partition preserves every discovered contract exactly once',()=>{
 const files=discoverContracts(),groups=partitionGeneralContracts(files);
 assert.deepEqual(groups.source.map(file=>basename(file)),['progression-career.test.ts']);
 assert.deepEqual([...groups.source,...groups.backend].sort(),[...files].sort());
 assert.equal(new Set([...groups.source,...groups.backend]).size,files.length);
 assert.throws(()=>partitionGeneralContracts(files.filter(file=>!groups.source.includes(file))));
 assert.throws(()=>partitionGeneralContracts([...files,groups.source[0]]));
});
test('contract discovery fails closed on empty or unclassified suites and excludes runtime/operator files',()=>{
 const folder=mkdtempSync(join(tmpdir(),'fc-contract-inventory-')),url=pathToFileURL(folder+'/');
 try{
  assert.throws(()=>discoverContracts(url),/No backend/);
  writeFileSync(join(folder,'contract.test.ts'),"import test from 'node:test';");
  writeFileSync(join(folder,'worker-runtime.test.ts'),"import {it} from 'vitest';");
  writeFileSync(join(folder,'d1-integration.test.ts'),"import {it} from 'vitest';");
  writeFileSync(join(folder,'operator.test.mts'),"import test from 'node:test';");
  assert.deepEqual(discoverContracts(url).map(file=>basename(file)),['contract.test.ts']);
  writeFileSync(join(folder,'unknown.test.ts'),'// not classified');
  assert.throws(()=>discoverContracts(url),/Unclassified backend test/);
 }finally{rmSync(folder,{recursive:true,force:true})}
});

test('valid compact Node imports are classified without imposing formatting, while compact runtime imports stay excluded',()=>{
 const folder=mkdtempSync(join(tmpdir(),'fc-contract-spacing-')),url=pathToFileURL(folder+'/');
 try{
  writeFileSync(join(folder,'account-http.test.ts'),"import{test}from'node:test';test('contract',()=>{});");
  assert.deepEqual(discoverContracts(url).map(file=>basename(file)),['account-http.test.ts']);
  writeFileSync(join(folder,'mixed.test.ts'),"import{test}from'node:test';import{it}from'vitest';");
  assert.throws(()=>discoverContracts(url),/Unclassified backend test/);
 }finally{rmSync(folder,{recursive:true,force:true})}
});

test('General coverage classifies the exact canonical Site and Worker inventories',()=>{
 const summary=validateGeneralScope();
 const read=name=>JSON.parse(readFileSync(new URL('../tools/'+name,import.meta.url),'utf8'));
 const manifest=read('ci-test-ownership.json'),general=read('ci-general-tests.json'),scope=read('ci-general-scope.json');
 for(const [lane,owner] of [['site','site-node'],['runtime','backend-runtime']]){
  const expected=Object.keys(manifest.tests).filter(file=>manifest.tests[file]===owner).sort();
  const all=[...general[lane],...scope[lane]];
  assert.deepEqual(all.sort(),expected);
  assert.equal(new Set(all).size,expected.length);
  assert.deepEqual(summary[lane],{total:expected.length,general:general[lane].length,fullOnly:scope[lane].length});
 }
 console.log('CI_COVERAGE_01 '+JSON.stringify(summary));
});

test('General coverage rejects omissions, duplicates, overlaps, stale paths and wrong owners in both lanes',()=>{
 const fixture=()=>({
  general:{version:1,site:['tests/a.test.mjs','tests/b.test.mjs'],runtime:['backend/tests/a-runtime.test.ts','backend/tests/b-runtime.test.ts']},
  scope:{version:1,site:['tests/c.test.mjs'],runtime:['backend/tests/c-runtime.test.ts']},
  manifest:{tests:{'tests/a.test.mjs':'site-node','tests/b.test.mjs':'site-node','tests/c.test.mjs':'site-node','backend/tests/a-runtime.test.ts':'backend-runtime','backend/tests/b-runtime.test.ts':'backend-runtime','backend/tests/c-runtime.test.ts':'backend-runtime','tests/manual.mjs':'manual'}}
 });
 assert.deepEqual(validateGeneralScope(fixture()),{site:{total:3,general:2,fullOnly:1},runtime:{total:3,general:2,fullOnly:1}});
 for(const [lane,owner,newFile,other] of [
  ['site','site-node','tests/new.test.mjs','runtime'],
  ['runtime','backend-runtime','backend/tests/new-runtime.test.ts','site']
 ]){
  const reject=(mutate,pattern)=>{const f=fixture();mutate(f);assert.throws(()=>validateGeneralScope(f),pattern,lane);};
  reject(f=>f.general[lane].pop(),/unclassified owned test/);
  reject(f=>f.scope[lane].pop(),/unclassified owned test/);
  reject(f=>{f.manifest.tests[newFile]=owner;},/unclassified owned test/);
  reject(f=>f.general[lane].push(f.general[lane][0]),/duplicate or overlapping/);
  reject(f=>f.scope[lane].push(f.scope[lane][0]),/duplicate or overlapping/);
  reject(f=>f.scope[lane].push(f.general[lane][0]),/duplicate or overlapping/);
  reject(f=>f.general[lane].push(newFile),/stale or unknown/);
  reject(f=>f.scope[lane].push(newFile),/stale or unknown/);
  reject(f=>{delete f.manifest.tests[f.scope[lane][0]];},/stale or unknown/);
  reject(f=>f.general[lane].push(f.general[other][0]),/wrong owner/);
  reject(f=>f.scope[lane].push(f.scope[other][0]),/wrong owner/);
  reject(f=>f.scope[lane].push('tests/manual.mjs'),/wrong owner/);
  reject(f=>{f.general[lane]=[];},/must not be empty/);
  reject(f=>{f.scope[lane]=null;},/must be an array/);
  reject(f=>{f.scope[lane].push(42);},/invalid test path/);
  const added=fixture();added.manifest.tests[newFile]=owner;added.scope[lane].push(newFile);
  assert.equal(validateGeneralScope(added)[lane].total,4);
  const selected=fixture();selected.manifest.tests[newFile]=owner;selected.general[lane].push(newFile);
  assert.equal(validateGeneralScope(selected)[lane].general,3);
  const explicit=fixture();explicit.scope[lane].push(explicit.general[lane].pop());
  assert.deepEqual(validateGeneralScope(explicit)[lane],{total:3,general:1,fullOnly:2});
 }
 const badVersion=fixture();badVersion.scope.version=2;
 assert.throws(()=>validateGeneralScope(badVersion),/policy version/);
 const unknownKey=fixture();unknownKey.scope.unreviewed=[];
 assert.throws(()=>validateGeneralScope(unknownKey),/policy keys/);
});
