import {createHash} from 'node:crypto';
import {relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {run} from 'node:test';
import {verifyEvidenceCheckout} from './verify-evidence-checkout.mjs';

const [revision,...extra]=process.argv.slice(2);
if(!/^[a-f0-9]{40}$/.test(revision??'')||extra.length)throw Error('Usage: node run-d07-evidence.mjs <full-commit-sha>');

const {manifest,tree,sources}=await verifyEvidenceCheckout(revision);
const {fixtures,limits}=await import('./d07-fixture-map.mjs');
const workspace=fileURLToPath(new URL('../../',import.meta.url));
const standalone='tools/economy-v2-standalone/';
const byPath=new Map();
const decisions=new Map(manifest.trace.map(row=>[row.id,{...row,tests:[]}]));
const identity=(path,name)=>JSON.stringify([path,name]);
for(const [file,cases] of fixtures){
 const path=standalone+file;
 if(!sources.has(path)||byPath.has(path))throw Error('Invalid fixture file '+file);
 byPath.set(path,cases);
 for(const [name,ids] of cases){
  if(ids.length===0||new Set(ids).size!==ids.length||cases.filter(row=>row[0]===name).length!==1)
   throw Error('Invalid fixture mapping '+name);
  for(const id of ids){
   if(!decisions.has(id))throw Error('Unknown evidence decision '+id);
   decisions.get(id).tests.push({path,name});
  }
 }
}
if(decisions.size!==68||[...decisions.values()].filter(row=>row.matrix38===true).length!==38)
 throw Error('D07 trace inventory mismatch');

const files=[...sources.keys()].filter(path=>path.startsWith(standalone)&&/\.test\.(?:cjs|mjs)$/.test(path));
const results=new Map();
let totals,successful;
for await(const event of run({files:files.map(path=>resolve(workspace,path)),execArgv:[]})){
 const {data,type}=event;
 if(type==='test:summary'&&!data.file){
  totals=data.counts;
  successful=data.success;
 }
 if((type==='test:pass'||type==='test:fail')&&data.file){
  const path=relative(workspace,data.file).split(sep).join('/');
  const id=identity(path,data.name);
  if(results.has(id))throw Error('Duplicate fixture result '+id);
  results.set(id,data.skip?'SKIP':data.todo?'TODO':type==='test:pass'?'PASS':'FAIL');
 }
}
if(!totals)throw Error('Standalone suite produced no final summary');
let missing=false;
const trace=[...decisions.values()].map(({id,source,approval,matrix38,status,tests})=>{
 const cases=tests.map(({path,name})=>({path,name,result:results.get(identity(path,name))??'NOT RUN'}));
 if(cases.some(row=>row.result!=='PASS'&&row.result!=='FAIL'))missing=true;
 const evidence=cases.some(row=>row.result==='FAIL')?'FAIL':
  cases.some(row=>row.result==='PASS')?'PARTIAL':status==='BLOCKED'?'BLOCKED':'NOT RUN';
 return {id,source,approval,matrix38:matrix38===true,evidence,limit:limits[id]??null,cases};
});
const body={schema:'ecov2-d07-fixtures-v1',scope:manifest.scope,revision,tree,node:process.version,
 certification:'NOT_CERTIFIED',suite:{status:successful&&!missing?'PASS':'FAIL',totals},
 verifiedSources:sources.size,trace};
const evidenceDigest=createHash('sha256').update(JSON.stringify(body)).digest('hex');
process.stdout.write(JSON.stringify({...body,evidenceDigest},null,2)+'\n');
if(!successful||missing)process.exitCode=2;
