import {createHash} from 'node:crypto';
import {join,relative,resolve,sep} from 'node:path';
import {mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {run} from 'node:test';
import {verifyEvidenceCheckout} from './verify-evidence-checkout.mjs';

const [revision,browserManifestPath,...extra]=process.argv.slice(2);
if(!/^[a-f0-9]{40}$/.test(revision??'')||extra.length)throw Error('Usage: node run-d07-evidence.mjs <full-commit-sha> [offline-build-manifest]');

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
const directory=await mkdtemp(join(tmpdir(),'ecov2-d07-'));
const traceVariable='ECOV2_D07_TRACE_DIR';
const previous=process.env[traceVariable];
const loaded=new Set();
try{
 await writeFile(join(directory,'allowed.json'),JSON.stringify([...sources.keys()]));
 process.env[traceVariable]=directory;
 for await(const event of run({files:files.map(path=>resolve(workspace,path)),execArgv:['--import',new URL('./trace-node-loads.mjs',import.meta.url).href]})){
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
 for(const file of (await readdir(directory)).filter(name=>name.endsWith('.jsonl'))){
  const paths=(await readFile(join(directory,file),'utf8')).trim().split('\n');
  for(const path of paths)loaded.add(JSON.parse(path));
 }
}finally{
 if(previous===undefined)delete process.env[traceVariable];
 else process.env[traceVariable]=previous;
 await rm(directory,{force:true,recursive:true});
}
if(successful&&files.some(path=>!loaded.has(path)))throw Error('D07 loader trace missing a test entry');

if(!totals)throw Error('Standalone suite produced no final summary');
let missing=false;
const trace=[...decisions.values()].map(({id,source,approval,matrix38,status,tests})=>{
 const cases=tests.map(({path,name})=>({path,name,result:results.get(identity(path,name))??'NOT RUN'}));
 if(cases.some(row=>row.result!=='PASS'&&row.result!=='FAIL'))missing=true;
 const evidence=cases.some(row=>row.result==='FAIL')?'FAIL':
  cases.some(row=>row.result==='PASS')?'PARTIAL':status==='BLOCKED'?'BLOCKED':'NOT RUN';
 return {id,source,approval,matrix38:matrix38===true,evidence,limit:limits[id]??null,cases};
});
// Traceability is deliberately not synonymous with certification. Enforce
// complete mapping of the behavioral matrix while exposing all other gaps.
const traceSummary={rows:trace.length,mapped:trace.filter(row=>row.cases.length>0).length,
 matrixRows:trace.filter(row=>row.matrix38).length,matrixMapped:trace.filter(row=>row.matrix38&&row.cases.length>0).length,
 byEvidence:Object.fromEntries(['PARTIAL','FAIL','BLOCKED','NOT RUN'].map(status=>[status,trace.filter(row=>row.evidence===status).length])),
 unmapped:trace.filter(row=>!row.cases.length).map(row=>row.id),
 outsideStandalone:trace.filter(row=>/^D08[A-H]$/.test(row.id)).map(row=>row.id),deferred:['G0-R-A3']};
 if(traceSummary.matrixRows!==38||traceSummary.matrixMapped!==38)throw Error('Behavioral matrix fixture mapping incomplete');
const fileEvidence=async path=>({
 path,gitObject:sources.get(path),
 sha256:createHash('sha256').update(await readFile(resolve(workspace,path))).digest('hex'),
});
const nodeInputs=await Promise.all([...loaded].sort().map(fileEvidence));
let browser=null;
if(browserManifestPath){
 const candidate=JSON.parse(await readFile(resolve(browserManifestPath),'utf8'));
 if(candidate.schema!=='ecov2-offline-build-v1'||candidate.revision!==revision||candidate.tree!==tree||
  candidate.scope!==manifest.scope||!Array.isArray(candidate.sources)||candidate.sources.length===0||
  ![candidate.htmlSha256,candidate.scriptSha256].every(value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))||
  new Set(candidate.sources.map(row=>row.path)).size!==candidate.sources.length)
  throw Error('Offline manifest identity mismatch');
 for(const expected of candidate.sources){
  if(!sources.has(expected.path)||sources.get(expected.path)!==expected.gitObject||
   (await fileEvidence(expected.path)).sha256!==expected.sha256)throw Error('Offline input mismatch '+expected.path);
 }
 browser={bundler:candidate.bundler,htmlSha256:candidate.htmlSha256,scriptSha256:candidate.scriptSha256,
  commonInputs:candidate.sources.filter(row=>loaded.has(row.path)).length,sources:candidate.sources};
}
const body={schema:'ecov2-d07-fixtures-v1',scope:manifest.scope,revision,tree,node:process.version,
 certification:'NOT_CERTIFIED',suite:{status:successful&&!missing?'PASS':'FAIL',totals},
 verifiedSources:sources.size,dependencies:{nodeInputs,browser},traceSummary,trace};
const evidenceDigest=createHash('sha256').update(JSON.stringify(body)).digest('hex');
process.stdout.write(JSON.stringify({...body,evidenceDigest},null,2)+'\n');
if(!successful||missing)process.exitCode=2;
