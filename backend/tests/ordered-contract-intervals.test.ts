import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveOrderedContractFacts as resolve,resolveOrderedTrainingAffiliation,type OrderedTerm,type OrderedMandate,type OrderedTrainingTerm} from '../src/ordered-contract-intervals.ts';
type Scope=Parameters<typeof resolve>[0];
const generation='00000000-0000-4000-8000-000000000001';
const at=(tick:number,order=0)=>({tick,order});
const scope=(tick:number,order=0,watermark=order,firstTick=0)=>({generation,playerId:1,firstTick,point:at(tick,order),watermark});
const close=(tick:number,order:number,eventOrder:number,kind:string)=>({at:at(tick,order),eventOrder,kind});
const term=(id:number,extra:Partial<OrderedTerm>={}):OrderedTerm=>({id,playerId:1,generation,start:at(0),signedOrder:0,legacyEndTick:null,end:null,clubKey:'IT-1',scheduledEndTick:56,override:null,...extra});
const mandate=(id:number,extra:Partial<OrderedMandate>={}):OrderedMandate=>({id,playerId:1,generation,start:at(0),signedOrder:0,legacyEndTick:null,end:null,accountId:'agent-a',...extra});
const ids=(result:ReturnType<typeof resolve>)=>[result.current?.id??null,result.future?.id??null,result.mandate?.id??null];
const check=(s:Scope,t:OrderedTerm[],m:OrderedMandate[],want:(number|null)[])=>assert.deepEqual(ids(resolve(s,t,m)),want);
const reject=(s:Scope,t:OrderedTerm[],m:OrderedMandate[])=>assert.throws(()=>resolve(s,t,m),/invalid_ordered_contract_evidence/);
test('baseline and half-open expiry',()=>{check(scope(0),[term(1)],[mandate(1)],[1,null,1]);check(scope(56),[term(1)],[mandate(1)],[null,null,1])});
test('legacy closure is effective at order zero',()=>{check(scope(5),[term(1,{legacyEndTick:5})],[mandate(1,{legacyEndTick:5})],[null,null,null])});
test('same-day transfer and mandate transfer: cutoff remains old, current becomes new',()=>{const t=[term(1,{end:close(4,1,1,'transfer')}),term(2,{clubKey:'IT-2',start:at(4,1),signedOrder:1})];const m=[mandate(1,{end:close(4,2,2,'transfer')}),mandate(2,{start:at(4,2),signedOrder:2,accountId:'agent-b'})];check(scope(4),t,m,[1,null,1]);check(scope(4,1),t,m,[2,null,1]);check(scope(4,2),t,m,[2,null,2]);check(scope(5,0,2),t,m,[2,null,2])});
test('release after cutoff retains term at cutoff',()=>{const t=[term(1,{end:close(5,1,1,'release')})];check(scope(5),t,[],[1,null,null]);check(scope(5,1),t,[],[null,null,null])});
test('next-day renewal retains binding successor and old cutoff',()=>{const t=[term(1,{end:close(5,0,1,'renewal')}),term(2,{start:at(5),signedOrder:1,scheduledEndTick:112})];check(scope(4),t,[],[1,null,null]);check(scope(4,1),t,[],[1,2,null]);check(scope(5,0,1),t,[],[2,null,null])});
test('earlier closure override is invisible before its own receipt',()=>{const t=[term(1,{end:close(5,0,1,'renewal'),override:close(4,2,2,'release')}),term(2,{start:at(5),signedOrder:1,scheduledEndTick:112})];check(scope(4,1),t,[],[1,2,null]);check(scope(4,2),t,[],[null,2,null]);check(scope(5,0,2),t,[],[2,null,null])});
test('precontract cancellation visible only after its receipt',()=>{const t=[term(1),term(2,{start:at(56),signedOrder:1,scheduledEndTick:112,end:close(40,2,2,'future_dissolution')})];check(scope(39,1),t,[],[1,2,null]);check(scope(40,2),t,[],[1,null,null])});
test('retirement at future start produces empty interval',()=>{const t=[term(2,{start:at(56),signedOrder:1,scheduledEndTick:112,end:close(56,0,2,'future_retirement')})];check(scope(56,0,2),t,[],[null,null,null])});
test('free player can retain a mandate',()=>{check(scope(4),[],[mandate(1)],[null,null,1]);check(scope(4),[],[],[null,null,null])});
test('reject pre-epoch lookup, invalid watermark and unsafe integers',()=>{reject(scope(55,0,0,56),[],[]);reject(scope(4,2,1),[],[]);reject(scope(Number.MAX_SAFE_INTEGER+1),[],[])});
test('reject duplicate, cross generation and wrong player facts',()=>{reject(scope(4),[term(1),term(1)],[]);reject(scope(4),[term(1,{generation:'other'})],[]);reject(scope(4),[],[mandate(1,{playerId:2})])});
test('reject overlapping and multiple disjoint future commitments',()=>{reject(scope(4),[term(1),term(2)],[]);reject(scope(4,2),[term(1),term(2,{start:at(56),signedOrder:1,scheduledEndTick:112}),term(3,{start:at(112),signedOrder:2,scheduledEndTick:168})],[]);reject(scope(4),[],[mandate(1),mandate(2)])});
test('reject closure metadata, nonterminal override and missing recipient',()=>{reject(scope(4,1),[term(1,{end:close(4,0,1,'transfer')})],[]);reject(scope(4,1),[term(1,{override:close(4,1,1,'release')})],[]);reject(scope(4),[],[mandate(1,{accountId:''})])});
test('projection never exposes a closure beyond its watermark',()=>{const t=term(1,{end:close(4,1,1,'transfer')}),m=mandate(1,{end:close(4,2,2,'transfer')});const old=resolve(scope(4),[t],[m]);assert.deepEqual(old.current,{id:1,clubKey:'IT-1',start:at(0),end:at(56)});assert.deepEqual(old.mandate,{id:1,accountId:'agent-a',start:at(0),end:null})});
test('later epoch admits certified baseline facts without fabricating a prior cutoff',()=>{check(scope(56,0,0,56),[term(1,{scheduledEndTick:112})],[mandate(1)],[1,null,1]);reject(scope(55,0,0,56),[term(1,{scheduledEndTick:112})],[mandate(1)])});

const trainingTerm=(id:number,extra:Partial<OrderedTrainingTerm>={}):OrderedTrainingTerm=>({...term(id),legacyCloseReason:null,...extra});
const training=(tick:number,watermark:number,terms:OrderedTrainingTerm[])=>resolveOrderedTrainingAffiliation(scope(tick,0,watermark),terms);
const affiliation=(contractId:number,clubKey:string,episodeId:number)=>({contractId,clubKey,episodeId});
test('R3 frozen training pin survives later transfer and release, independent of live affiliation',()=>{
 const t=[trainingTerm(1,{end:close(7,1,1,'transfer')}),trainingTerm(2,{clubKey:'IT-2',start:at(7,1),signedOrder:1,end:close(7,2,2,'release')})];
 assert.deepEqual(training(8,0,t),affiliation(1,'IT-1',1));
 assert.deepEqual(training(8,1,t),affiliation(2,'IT-2',2));
 assert.equal(training(8,2,t),null);
});
test('R3 same-club renewal visible at pin retains original training episode',()=>{
 const t=[trainingTerm(1,{end:close(8,0,1,'renewal')}),trainingTerm(2,{start:at(8),signedOrder:1,scheduledEndTick:112})];
 assert.deepEqual(training(8,0,t),affiliation(1,'IT-1',1));
 assert.deepEqual(training(8,1,t),affiliation(2,'IT-1',1));
});
test('R3 release override breaks continuity only after its order',()=>{
 const t=[trainingTerm(1,{end:close(8,0,1,'renewal'),override:close(7,2,2,'release')}),trainingTerm(2,{start:at(8),signedOrder:1,scheduledEndTick:112})];
 assert.deepEqual(training(8,1,t),affiliation(2,'IT-1',1));
 assert.deepEqual(training(8,2,t),affiliation(2,'IT-1',2));
});
test('R3 legacy expiry retains continuity, legacy release and real gaps break it',()=>{
 const next=trainingTerm(2,{start:at(56),scheduledEndTick:112});
 assert.deepEqual(training(56,0,[next,trainingTerm(1,{legacyEndTick:56,legacyCloseReason:'expiry'})]),affiliation(2,'IT-1',1));
 assert.deepEqual(training(56,0,[next,trainingTerm(1,{legacyEndTick:56,legacyCloseReason:'release'})]),affiliation(2,'IT-1',2));
 assert.deepEqual(training(56,0,[next,trainingTerm(1,{legacyEndTick:55,legacyCloseReason:'release'})]),affiliation(2,'IT-1',2));
});
test('R3 same-day return to original club starts a new episode',()=>{
 const t=[trainingTerm(1,{end:close(7,1,1,'transfer')}),trainingTerm(2,{clubKey:'IT-2',start:at(7,1),signedOrder:1,end:close(7,2,2,'transfer')}),trainingTerm(3,{start:at(7,2),signedOrder:2})];
 assert.deepEqual(training(8,0,t),affiliation(1,'IT-1',1));
 assert.deepEqual(training(8,2,t),affiliation(3,'IT-1',3));
});
test('R3 future precontract cancellation cannot rewrite the original training pin',()=>{
 const t=[trainingTerm(1,{legacyEndTick:56,legacyCloseReason:'expiry'}),trainingTerm(2,{clubKey:'IT-2',start:at(56),signedOrder:1,scheduledEndTick:112,end:close(40,2,2,'future_dissolution')})];
 assert.deepEqual(training(56,1,t),affiliation(2,'IT-2',2));
 assert.equal(training(56,2,t),null);
});
test('R3 fail closed on invalid pin, missing legacy reason and overlapping facts',()=>{
 assert.throws(()=>resolveOrderedTrainingAffiliation(scope(8,1),[trainingTerm(1)]),/invalid_ordered_contract_evidence/);
 assert.throws(()=>training(8,0,[trainingTerm(1,{legacyEndTick:7})]),/invalid_ordered_contract_evidence/);
 assert.throws(()=>training(8,0,[trainingTerm(1,{legacyEndTick:7,legacyCloseReason:'expiry'})]),/invalid_ordered_contract_evidence/);
 assert.throws(()=>training(8,0,[trainingTerm(1),trainingTerm(2)]),/invalid_ordered_contract_evidence/);
});
