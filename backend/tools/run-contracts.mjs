// Keep pure Node contracts separate from real Worker/D1 and operator suites.
import {readdirSync,readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {basename} from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const testRoot=new URL('../tests/',import.meta.url);
export function discoverContracts(root=testRoot){
 const files=readdirSync(root).filter(name=>(name.endsWith('.test.ts')||name==='admin-end-season-policy.test.mts'||name==='payroll-plan.test.mjs')&&!name.endsWith('runtime.test.ts')&&name!=='d1-integration.test.ts').sort();
 if(!files.length)throw Error('No backend Node contracts found');
 for(const file of files){
  const source=readFileSync(new URL(file,root),'utf8');
  if(!/from\s*['"]node:test['"]/.test(source)||/from\s*['"](?:vitest|cloudflare:)/.test(source))throw Error('Unclassified backend test: '+file);
 }
 return files.map(file=>fileURLToPath(new URL(file,root)));
}
// General only: the expensive deterministic career matrix runs on source.
// FULL and local commands still use the complete discovered inventory by default.
export function partitionGeneralContracts(files){
 assert.ok(files.length>0&&new Set(files).size===files.length,'Invalid backend contract inventory');
 const source=files.filter(file=>basename(file)==='progression-career.test.ts');
 const backend=files.filter(file=>basename(file)!=='progression-career.test.ts');
 assert.equal(source.length,1,'Missing or duplicate career contract');
 assert.ok(backend.length>0,'Missing remaining backend contracts');
 assert.deepEqual([...source,...backend].sort(),[...files].sort());
 return {source,backend};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const discovered=discoverContracts();
 const lane=process.argv[2];
 assert.ok(process.argv.length<=3&&(lane===undefined||lane==='general-source'||lane==='general-backend'),'Unknown contract selection');
 const files=lane===undefined?discovered:partitionGeneralContracts(discovered)[lane.slice('general-'.length)];
 console.log(`Backend Node contract inventory: ${files.length} files`);
 if(lane)console.log('GENERAL_BACKEND_PARTITION '+JSON.stringify({lane,files:files.map(file=>basename(file))}));
 const result=spawnSync(process.execPath,['--experimental-strip-types','--test',...files],{stdio:'inherit'});
 if(result.error)throw result.error;
 process.exitCode=result.status??1;
}
