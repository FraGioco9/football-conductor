// Stable general CI inventory: no changed-file or PR-metadata classification.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {run as runTests} from 'node:test';
import {tap} from 'node:test/reporters';
import {pipeline} from 'node:stream/promises';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url),'utf8'));
// The complete Site inventory is split over isolated runners. Tests inside a
// group stay strictly serial because several bind ports or build artifacts.
// Weights are approximate seconds and only balance the groups: a new or
// unlisted test weighs 1 and is still assigned to exactly one group.
export const siteGroups=4;
const siteWeights={
 "tests/club-pages-browser.test.mjs":200,
 "tests/dev-preview-artifact.test.mjs":149,
 "tests/theme-browser.test.mjs":148,
 "tests/publication-gate.test.mjs":134,
 "tests/dev-match-simulator.test.mjs":91,
 "tests/dev-preview-02d-security.test.mjs":68,
 "tests/players-birthplace-generation.test.mjs":66,
 "tests/a04-provider-baseline-evidence.test.mjs":65,
 "tests/dev-standings-preview.test.mjs":61,
 "tests/dev-preview-02c-isolation.test.mjs":59,
 "tests/g10-public-02-content.test.mjs":40,
 "tests/world-calendar-browser.test.mjs":31,
 "tests/players-generator-runtime-parity.test.mjs":25,
 "tests/g10-public-02-browser.test.mjs":22,
 "tests/club-pages.test.mjs":19,
 "tests/competition-rewards.test.mjs":14,
 "tests/admin-page.test.mjs":14,
 "tests/world-calendar-history-browser.test.mjs":13,
 "tests/cal-world-56a.test.mjs":11,
 "tests/app-canonical-routes.test.mjs":9,
 "tests/match-detail.test.mjs":9,
 "tests/world-calendar-ui.test.mjs":9,
 "tests/player-detail.test.mjs":7,
 "tests/postseason-preview.test.mjs":7,
 "tests/arch-clean-02-security.test.mjs":7,
 "tests/players-secondary-frequency-audit.test.mjs":7,
 "tests/world-bootstrap-791-planner.test.mjs":5,
 "tests/a04-11-isolation-boundary.test.mjs":5,
 "tests/verified-history-provider.test.mjs":5,
 "tests/players-name-pools.test.mjs":5,
 "tests/a05-11-dev-publication-boundaries.test.mjs":5
};
export function partitionSite(files,count=siteGroups,weights=siteWeights){
 assert.ok(Number.isSafeInteger(count)&&count>0,'Invalid site group count');
 assert.ok(Array.isArray(files)&&files.length>=count&&new Set(files).size===files.length,'Invalid site inventory');
 const weight=file=>weights[file]??1;
 for(const [file,value] of Object.entries(weights))assert.ok(value>0,'Invalid site weight: '+file);
 const groups=Array.from({length:count},()=>({files:[],load:0}));
 for(const file of [...files].sort((a,b)=>weight(b)-weight(a)||(a<b?-1:1))){
  const target=groups.reduce((best,group)=>group.load<best.load?group:best);
  target.files.push(file);target.load+=weight(file);
 }
 const result=groups.map(group=>group.files.sort());
 assert.deepEqual(result.flat().sort(),[...files].sort(),'Incomplete site partition');
 return result;
}
export function siteSelection(files,selector){
 if(selector===undefined)return files;
 const match=/^([1-9]\d*)\/([1-9]\d*)$/.exec(selector);
 assert.ok(match&&Number(match[2])===siteGroups&&Number(match[1])<=siteGroups,'Unknown site group: '+selector);
 return partitionSite(files)[Number(match[1])-1];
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
 for(const file of Object.keys(siteWeights))assert.ok(policy.site.includes(file),'Stale site weight: '+file);
 partitionSite(policy.site);
 return policy;
}
// General only: Node CLI glob expansion sorts file arguments alphabetically.
 // Use the canonical explicit npm inventory, prioritizing the measured long
 // native suite. Node's default CLI concurrency is true (available CPUs - 1);
 // process isolation, test bodies, child flags and FULL/local npm stay unchanged.
export function engineSchedule(script=read('match-engine/package.json').scripts.test){
 assert.equal(typeof script,'string');
 const tokens=script.trim().split(/\s+/);
 assert.deepEqual(tokens.splice(0,2),['node','--test'],'Unexpected canonical engine command');
 assert.ok(tokens.length>0&&new Set(tokens).size===tokens.length,'Duplicate or empty engine inventory');
 assert.ok(tokens.every(file=>/^tests\/[a-z0-9-]+\.test\.mjs$/.test(file)),'Unexpected engine argument');
 const priority='tests/small-sided-lab.test.mjs';
 assert.ok(tokens.includes(priority),'Missing critical engine suite');
 return [priority,...tokens.filter(file=>file!==priority).sort()];
}
async function runGeneralEngine(){
 const root=fileURLToPath(new URL('../match-engine/',import.meta.url));
 const files=engineSchedule();
 for(const file of files)assert.ok(existsSync(resolve(root,file)),'Missing engine file: '+file);
 process.chdir(root);
 console.log('GENERAL_ENGINE_SCHEDULE '+JSON.stringify({files,concurrency:true,isolation:'process',node:process.version}));
 const summaries=[],aggregate=[];
 const stream=runTests({files,concurrency:true,isolation:'process'});
 stream.on('test:summary',data=>{if(data.file)summaries.push(data);else aggregate.push(data);});
 await pipeline(stream.compose(tap),process.stdout,{end:false});
 assert.deepEqual(summaries.map(data=>resolve(data.file)).sort(),files.map(file=>resolve(file)).sort(),'Incomplete/duplicate engine execution');
 assert.ok(summaries.every(data=>data.success===true),'Engine suite failed');
 assert.equal(aggregate.length,1,'Missing aggregate engine summary');
 assert.equal(aggregate[0].success,true,'Engine aggregate failed');
 console.log('GENERAL_ENGINE_EXECUTED '+JSON.stringify({files:summaries.map(data=>({file:files.find(file=>resolve(file)===resolve(data.file)),counts:data.counts})),counts:aggregate[0].counts}));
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
  const files=siteSelection(policy.site,group);
  console.log('GENERAL_SITE_PARTITION '+JSON.stringify({group:group||'all',files}));
  run(process.execPath,['--test','--test-concurrency=1',...files]);
 }
 else if(lane==='engine'){
  assert.equal(process.argv.length,3,'Unexpected engine arguments');
  await runGeneralEngine();
 }
 else if(lane==='runtime')run('npm',['--prefix','backend','test','--',...policy.runtime.map(p=>p.slice('backend/'.length))]);
 else if(lane==='syntax'){
  const paths=execFileSync('git',['ls-files','-z','--','assets','tools'],{encoding:'utf8'}).split('\0').filter(p=>/\.(?:mjs|cjs|js)$/.test(p));
  assert.ok(paths.length>0,'Missing frontend sources');
  for(const file of paths)run(process.execPath,['--check',file]);
  console.log('Syntax checked: '+paths.length+' tracked files');
 }else throw Error('Unknown general CI lane: '+lane);
}
