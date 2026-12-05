import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildOrderedCheckpoint} from '../src/ordered-checkpoint-protocol.ts';
import {buildOrderedPlayerIndex,verifyOrderedPlayerIndexProof,type PlayerEvidence} from '../src/ordered-checkpoint-player-index.ts';
const h=(s:string)=>s.repeat(64),generation='00000000-0000-4000-8000-000000000001';
const checkpoint=()=>buildOrderedCheckpoint({generation,firstTick:0,baselineRevision:1,baselineDigest:h('a')},h('a'),null,{revision:2,seasonNumber:1,day:1,phase:'active',watermark:0},[],[[0,0,2,1000]],{population:h('b'),terms:h('c'),mandates:h('d'),authority:h('e')});
const player=(id:number):PlayerEvidence=>({playerId:id,identity:[id,0,'batch',1000],careerStatus:'active',termRows:[],mandateRows:[],history:{current:null,future:null,mandate:null,episodeId:null,point:{tick:0,order:0},watermark:0}});
test('deterministic position-bound index and odd-width padding',async()=>{
 const cp=await checkpoint();
 for(const n of [1,3,17,64]){
  const rows=Array.from({length:n},(_,i)=>player(2*i+1)),a=await buildOrderedPlayerIndex(cp.checkpoint,cp.digest,rows),b=await buildOrderedPlayerIndex(cp.checkpoint,cp.digest,rows);
  assert.deepEqual(a.anchor,b.anchor);assert.equal(a.anchorDigest,b.anchorDigest);
  for(const e of rows){const proof=JSON.parse(JSON.stringify(a.proof(e.playerId)));assert.deepEqual(await verifyOrderedPlayerIndexProof(cp.checkpoint,cp.digest,a.anchorDigest,e.playerId,proof),e);}
  assert.throws(()=>a.proof(2));
 }
});
test('rejects forged roots, wrong scope, membership, position and altered evidence',async()=>{
 const cp=await checkpoint(),rows=[player(1),player(3),player(5)],a=await buildOrderedPlayerIndex(cp.checkpoint,cp.digest,rows),proof=a.proof(5);
 const verify=(p:typeof proof,digest=a.anchorDigest)=>verifyOrderedPlayerIndexProof(cp.checkpoint,cp.digest,digest,5,p);
 await assert.rejects(verify({...proof,position:1}));await assert.rejects(verify({...proof,siblings:proof.siblings.slice(1)}));
 await assert.rejects(verify({...proof,evidence:{...proof.evidence,termRows:[[1]]}}));
 await assert.rejects(verify({...proof,anchor:{...proof.anchor,count:4}}));
 await assert.rejects(verify(proof,h('f')));
 const forged=await buildOrderedPlayerIndex(cp.checkpoint,cp.digest,[player(1),player(3),{...player(5),mandateRows:[[1]]}]);
 await assert.rejects(verify(forged.proof(5))); // self-consistent but not trusted
 await assert.rejects(buildOrderedPlayerIndex(cp.checkpoint,cp.digest,[player(3),player(1)]));
 await assert.rejects(buildOrderedPlayerIndex(cp.checkpoint,cp.digest,[player(1),player(1)]));
 await assert.rejects(verifyOrderedPlayerIndexProof({...cp.checkpoint,sequence:2},cp.digest,a.anchorDigest,5,proof));
});
