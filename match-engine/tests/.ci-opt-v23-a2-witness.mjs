// Diagnostic branch only; generate observers from the unchanged A1 tests.
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier} from '../src/core.mjs';
import {createControlledActionLab} from '../src/action-labs.mjs';
import {uniformSoloCarryAttributes} from '../src/solo-carry-attribute-calibration.mjs';
import {createHash} from 'node:crypto';
import {serialize,deserialize} from 'node:v8';
import {readFileSync,writeFileSync} from 'node:fs';
function canonical(x,stack=new Set()){
 if(x===null)return ['null'];
 switch(typeof x){
 case 'undefined':return ['undefined'];
 case 'string':return ['string',x];
 case 'boolean':return ['boolean',x];
 case 'number':return ['number',Object.is(x,-0)?'-0':String(x)];
 case 'bigint':return ['bigint',String(x)];
 case 'object':break;
 default:throw Error('Unsupported evidence type: '+typeof x);
 }
 if(stack.has(x))throw Error('Cyclic native snapshot not supported by value comparator');
 const proto=Object.getPrototypeOf(x);
 const kind=Array.isArray(x)?'array':proto===Object.prototype?'object':proto===null?'null-prototype':null;
 assert.ok(kind,'Unexpected native evidence prototype');
 if(kind==='array')assert.equal(proto,Array.prototype);
 stack.add(x);
 const keys=Reflect.ownKeys(x);
 assert.ok(keys.every(k=>typeof k==='string'),'Unsupported symbol key in native evidence');
 const fields=keys.sort().map(k=>{
  const d=Object.getOwnPropertyDescriptor(x,k);
  assert.ok(Object.hasOwn(d,'value'),'Unexpected evidence accessor');
  return [k,d.enumerable,d.writable,d.configurable,canonical(d.value,stack)];
 });
 stack.delete(x);
 return [kind,fields];
}
const sha=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const rawSha=x=>createHash('sha256').update(x).digest('hex');

const source=readFileSync(new URL('./solo-carry-native-fixed-lab.test.mjs',import.meta.url),'utf8');
const labels=['#628 native active-shoe release on full 32-seed paired 10s Rapier matrix','#628 adaptive Sprint pursuit A/B 32 seeded physical source episodes'];
const expectedMarkers=['ME_628_SPRINT_RELEASE_AB_PRE_GATE','ME_628_NATIVE_ACTIVE_RELEASE_FULL_32_AB','ME_628_SPRINT_PURSUIT_AB_PRE_GATE','ME_628_NATIVE_ADAPTIVE_PURSUIT_FULL32_AB'];
const observers=labels.map(label=>{
 const start=source.indexOf("test('"+label+"',");
 assert.ok(start>=0,label);
 const opening=source.indexOf('async()=>{',start)+'async()=>{'.length;
 const end=source.indexOf('\n});',opening);
 assert.ok(end>opening);
 const original=source.slice(opening,end);
 let body=original;
 function once(from,to){
  assert.equal(body.split(from).length,2,label+' extraction '+from);
  body=body.replace(from,to);
 }
 once('const R=await initializeRapier(rapier),rows=[];','const rows=[];');
 const createStart="createControlledActionLab(R,'carry-solo',";
 assert.equal(body.split(createStart).length,2);
 body=body.replace(/createControlledActionLab\(R,'carry-solo',(\{[\s\S]*?\n   \})\)/, '(yield {op:"create",options:$1})');
 assert.ok(!body.includes(createStart));
 once('lab.step()','(yield {op:"step"})');
 once('lab.dispose()','(yield {op:"dispose"})');
 assert.equal(body.split('process.stdout.write(').length,3);
 body=body.replaceAll('process.stdout.write(','emit(');
 assert.equal((body.match(/assert\./g)||[]).length,(original.match(/assert\./g)||[]).length);
 return {original,body,create:new Function('assert','uniformSoloCarryAttributes','emit','return (function*(){'+body+'})();')};
});
const R=await initializeRapier(rapier);
const normalized=o=>({soloSprintPursuitLeadM:0,...o});
const key=o=>[o.shotSide,o.variantIndex,sha(o.soloCarryPlayerAttributes)].join('/');
const common=o=>o.soloSprintActiveFootReleaseM===.06&&(o.soloSprintPursuitLeadM??0)===0;
const state=i=>{
 const markers=[],traces=[];
 const gen=observers[i].create(assert,uniformSoloCarryAttributes,x=>markers.push(x));
 return {i,markers,traces,gen,request:gen.next()};
};
const advance=(s,x)=>{s.request=s.gen.next(x);};
function runWorld(states){
 assert.ok(states.every(s=>s.request.value?.op==='create'));
 const options=states[0].request.value.options;
 const inputs=states.map(s=>s.request.value.options);
 if(states.length===2){
  assert.ok(inputs.every(common));
  assert.deepStrictEqual(normalized(inputs[0]),normalized(inputs[1]));
  assert.equal(Object.hasOwn(inputs[0],'soloSprintPursuitLeadM'),false);
  assert.equal(inputs[1].soloSprintPursuitLeadM,0);
 }
 const lab=createControlledActionLab(R,'carry-solo',options);
 const initial=lab.snapshot(), initialHash=sha(initial),initialRaw=serialize(initial);
 const frames=[],checkpoints=[];
 try{
  const facade=Object.freeze({snapshot:()=>lab.snapshot()});
  for(const s of states){
   advance(s,facade);
   assert.equal(s.request.value.op,'step');
  }
  assert.equal(sha(lab.snapshot()),initialHash);
  let before=initialHash;
  for(let k=1;k<=600;k++){
   assert.ok(states.every(s=>s.request.value?.op==='step'));
   assert.equal(sha(lab.snapshot()),before,'before tick '+k);
   const f=lab.step();
   assert.equal(f.physicsTick,initial.physicsTick+k);
   assert.equal(lab.snapshot(),f,'actual native snapshot identity');
   const after=sha(f);
   frames.push({tick:k,before,after});
   if([120,300,600].includes(k))checkpoints.push({tick:k,hash:after});
   for(const s of states)advance(s,f);
   assert.equal(sha(lab.snapshot()),after,'observer changed frame '+k);
   before=after;
  }
  assert.ok(states.every(s=>s.request.value?.op==='dispose'));
  const finalHash=sha(lab.snapshot());
  assert.equal(finalHash,before);
  states.forEach((s,i)=>s.traces.push({options:inputs[i],initialHash,initialRaw,frames,checkpoints,finalHash}));
 }finally{lab.dispose();}
 for(const s of states)advance(s);
}
function independent(i){
 const s=state(i);
 while(!s.request.done)runWorld([s]);
 assert.equal(s.traces.length,64);
 return s;
}
const oldRelease=independent(0),oldPursuit=independent(1);
const rel=state(0),pur=state(1);
let sharedWorlds=0,uniqueWorlds=0;
for(let n=0;n<32;n++){
 assert.equal(rel.request.value.options.soloSprintActiveFootReleaseM,0);
 runWorld([rel]);uniqueWorlds++;
 assert.equal(key(rel.request.value.options),key(pur.request.value.options));
 runWorld([rel,pur]);sharedWorlds++;
 assert.equal(pur.request.value.options.soloSprintPursuitLeadM,.25);
 runWorld([pur]);uniqueWorlds++;
}
assert.ok(rel.request.done&&pur.request.done);
assert.equal(sharedWorlds,32);assert.equal(uniqueWorlds,64);
let commonTicks=0,fullTraceComparisons=0,initialComparisons=0,checkpointComparisons=0,rawEncodingDifferences=0;
function compare(a,b,normalize=false,count=true){
 assert.deepStrictEqual(normalize?normalized(a.options):a.options,normalize?normalized(b.options):b.options);
 assert.deepStrictEqual(deserialize(a.initialRaw),deserialize(b.initialRaw));
 if(count&&rawSha(a.initialRaw)!==rawSha(b.initialRaw))rawEncodingDifferences++;
 assert.equal(a.initialHash,b.initialHash);if(count)initialComparisons++;
 assert.equal(a.frames.length,600);assert.equal(b.frames.length,600);
 for(let k=0;k<600;k++)assert.deepStrictEqual(a.frames[k],b.frames[k],'native full before/after '+key(a.options)+' tick '+(k+1));
 assert.equal(a.checkpoints.length,3);
 assert.deepStrictEqual(a.checkpoints,b.checkpoints);if(count)checkpointComparisons+=3;
 assert.equal(a.finalHash,b.finalHash);
 if(count)fullTraceComparisons+=600;
}
for(let n=0;n<32;n++){
 const a=oldRelease.traces[2*n+1],b=oldPursuit.traces[2*n];
 assert.ok(common(a.options)&&common(b.options));
 compare(a,b,true);commonTicks+=600;
}
for(const [a,b] of [[oldRelease,rel],[oldPursuit,pur]]){
 assert.equal(b.traces.length,64);
 assert.deepStrictEqual(a.markers,b.markers);
 for(let n=0;n<64;n++)compare(a.traces[n],b.traces[n]);
}
const markers=[...oldRelease.markers,...oldPursuit.markers];
assert.equal(markers.length,4);
assert.deepStrictEqual(markers.map(x=>x.split(' ')[0]),expectedMarkers);
const tap=readFileSync(process.argv[2],'utf8').split(/\r?\n/);
// Node's TAP reporter consumes the real LF and escapes backslashes in stdout.
// Two historical FULL markers deliberately end with literal backslash+n instead.
const actual=tap.filter(x=>expectedMarkers.some(m=>x.startsWith('# '+m+' '))).map(x=>x.slice(2));
const expectedTap=markers.map((m,i)=>{
 const literal=i===1||i===3;
 assert.ok(literal?m.endsWith('\\n'):m.endsWith('\n'),'original marker terminator');
 const payload=m.slice(0,literal?-2:-1);
 assert.ok(Array.isArray(JSON.parse(payload.slice(payload.indexOf(' ')+1))));
 // All four payloads remain byte-exact; only TAP's known framing is reproduced.
 return (literal?m:payload).replaceAll('\\','\\\\');
});
assert.equal(actual.length,4);
for(let i=0;i<4;i++){
 assert.equal(sha(actual[i]),sha(expectedTap[i]),'original uninstrumented TAP marker '+expectedMarkers[i]);
 assert.equal(actual[i],expectedTap[i],'original uninstrumented four markers');
}
assert.throws(()=>assert.equal(expectedTap[0]+'x',actual[0]),{code:'ERR_ASSERTION'});
const a=oldRelease.traces[1];
const wrong={...a,frames:[{...a.frames[0],after:'0'.repeat(64)},...a.frames.slice(1)]};
assert.throws(()=>compare(a,wrong,false,false),{code:'ERR_ASSERTION'});
assert.throws(()=>compare(a,{...a,finalHash:'0'.repeat(64)},false,false),{code:'ERR_ASSERTION'});
assert.equal(commonTicks,19200);
assert.equal(fullTraceComparisons,96000);
assert.equal(initialComparisons,160);assert.equal(checkpointComparisons,480);
const reportState=s=>({markers:s.markers,traces:s.traces.map(({initialRaw,...t})=>({...t,rawInitialHash:rawSha(initialRaw)}))});
const report={baseline:'e942b94a000ca755b94c464aa45072dbca6c188c',commonConfigurations:32,uniqueWorlds,commonTicks,worldsBefore:128,worldsShared:96,ticksBefore:76800,ticksShared:57600,fullTraceComparisons,initialComparisons,checkpointComparisons,rawEncodingDifferences,oldRelease:reportState(oldRelease),oldPursuit:reportState(oldPursuit),sharedRelease:reportState(rel),sharedPursuit:reportState(pur),observers:observers.map(({original,body})=>({original,body,assertions:(original.match(/assert\./g)||[]).length}))};
writeFileSync(process.argv[3],JSON.stringify(report));
console.log('CI_OPT_V23_A2_NATIVE_EQUIVALENCE '+JSON.stringify({baseline:report.baseline,commonConfigurations:32,uniqueWorlds,commonTicks,worldsBefore:128,worldsShared:96,ticksBefore:76800,ticksShared:57600,fullTraceComparisons,initialComparisons,checkpointComparisons,rawEncodingDifferences,markers:4,checkpointsPerCommonConfiguration:3,independentOriginalWorlds:128,negativeChecks:3,assertions:report.observers.map(x=>x.assertions)}));
