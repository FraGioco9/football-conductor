import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verify} from './perf-opt01.mjs';
import {instrument} from './perf-probe.mjs';
const d='a'.repeat(64),sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function proof(extra={}){
 const body={schema:'ecov2-diagnostic-campaign-v1',status:'DIAGNOSTIC_COMPLETE',official:false,certification:'NOT_CERTIFIED',ordinarySportingXP:'NOT_MODELLED',humanShare:0,seed:52841542,revision:'a'.repeat(40),tree:'b'.repeat(40),completedSeasons:1,requestedSeasons:1,annual:[{year:0,stateDigest:d},{year:1,stateDigest:d}],...extra};
 return {...body,reportSha256:sha(body)};
}
function probes(){
 const tuple=(stage,day)=>({stage,season:1,day,revision:day,...Object.fromEntries(['rng','state','clubs','players','fixtures','results','receipts','rights','market','finance','flags','clock'].map(k=>[k,d]))});
 const rows=[tuple('genesis',1),...Array.from({length:55},(_,i)=>tuple('day',i+2)),tuple('settlement',56)];
 const m={rows,reportSha256:proof().reportSha256,wallMs:100,heapPeakObservedBytes:1,maxRssBytes:1};
 return [{...structuredClone(m),mode:'baseline',counters:null},{...structuredClone(m),mode:'profile',counters:Object.fromEntries(['rng','digest','serialize','clone','dispatch','lifecycleInvariant','progression','suitability','aiAlternatives'].map(k=>[k,1]))}];
}
test('identical complete reports and 57 witnesses',()=>assert.equal(verify(proof(),proof(),...probes()).witnesses,57));
test('different report',()=>assert.throws(()=>verify(proof(),proof({seed:3943702941}),...probes())));
test('HOLD rejected',()=>assert.throws(()=>verify(proof({status:'HOLD'}),proof({status:'HOLD'}),...probes())));
test('tampering rejected',()=>assert.throws(()=>verify(proof(),{...proof(),seed:2},...probes())));
test('missing witness rejected',()=>{const [a,b]=probes();b.rows.pop();assert.throws(()=>verify(proof(),proof(),a,b));});
test('RNG difference rejected',()=>{const [a,b]=probes();b.rows[1].rng='b'.repeat(64);assert.throws(()=>verify(proof(),proof(),a,b));});
test('cash/state difference rejected',()=>{const [a,b]=probes();b.rows[1].finance='b'.repeat(64);assert.throws(()=>verify(proof(),proof(),a,b));});
test('missing direct counts rejected',()=>{const [a,b]=probes();b.counters.rng=0;assert.throws(()=>verify(proof(),proof(),a,b));});
test('missing exact source anchor rejected',()=>assert.throws(()=>instrument('core.js','no anchor')));
