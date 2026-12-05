import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildOrderedCheckpoint as build,type EpochAnchor,type Header,type Seal,type CheckpointScope,type StateRoots} from '../src/ordered-checkpoint-protocol.ts';
const hash=(v:string)=>v.repeat(64);
const epoch:EpochAnchor={generation:'00000000-0000-4000-8000-000000000001',firstTick:0,baselineRevision:1,baselineDigest:hash('a')};
const roots:StateRoots={population:hash('b'),terms:hash('c'),mandates:hash('d'),authority:hash('e')};
const scope=(day:number,revision:number,watermark=0,seasonNumber=1,phase:'active'|'closed'='active'):CheckpointScope=>({day,revision,watermark,seasonNumber,phase});
const op=(order:number,tick:number,revision:number,kind='renewal'):Header=>[order,tick,revision,kind,'operation-'+order,hash('1'),hash('2'),1000+order];
const initial=()=>build(epoch,epoch.baselineDigest,null,scope(1,2),[],[[0,0,2,1000]],roots);
test('checkpoint is deterministic and binds every state root and receipt digest',async()=>{
 const a=await initial(),b=await initial();assert.deepEqual(a,b);assert.equal(a.checkpoint.sequence,1);assert.equal(a.checkpoint.previousDigest,epoch.baselineDigest);
 const args=[epoch,a.digest,a.checkpoint,scope(1,2,1),[op(1,0,2)],[]] as const;
 const c=await build(...args,roots);assert.equal(c.checkpoint.sequence,2);assert.equal(c.checkpoint.previousDigest,a.digest);assert.deepEqual(c.checkpoint.lastSeal,a.checkpoint.lastSeal);
 assert.notEqual((await build(...args,{...roots,terms:hash('f')})).digest,c.digest);
 assert.notEqual((await build(epoch,a.digest,a.checkpoint,scope(1,2,1),[[1,0,2,'renewal','operation-1',hash('3'),hash('2'),1001]],[],roots)).digest,c.digest);
});
test('incremental segments extend beyond old 128-operation review limit',async()=>{
 let a=await initial();for(let i=0;i<3;i++){
  const headers=Array.from({length:100},(_,j)=>op(i*100+j+1,0,2));
  a=await build(epoch,a.digest,a.checkpoint,scope(1,2,(i+1)*100),headers,[],roots);
 }
 assert.equal(a.checkpoint.scope.watermark,300);assert.equal(a.checkpoint.sequence,4);
 const next=await build(epoch,a.digest,a.checkpoint,scope(2,3,300),[],[[1,300,3,2000]],roots);
 assert.deepEqual(next.checkpoint.lastSeal,[1,300,3,2000]);
});
test('requires complete operation and seal intervals, with monotonic revisions',async()=>{
 const a=await initial(),b=(s:CheckpointScope,ops:Header[],seals:Seal[])=>build(epoch,a.digest,a.checkpoint,s,ops,seals,roots);
 await assert.rejects(b(scope(1,2,2),[op(2,0,2)],[]));await assert.rejects(b(scope(1,2,1),[op(2,0,2)],[]));
 await assert.rejects(b(scope(3,4),[],[[2,0,4,1002]]));await assert.rejects(b(scope(2,3),[],[[1,0,2,1001]]));
 await assert.rejects(b(scope(1,1,1),[op(1,0,1)],[]));await assert.rejects(b(scope(1,2),[],[]));
 await assert.rejects(b(scope(2,3,1),[op(1,1,2)],[[1,0,3,1001]]));
 await assert.rejects(b(scope(2,3,1),[op(1,0,2)],[[1,0,3,1001]]));
 await assert.rejects(b(scope(2,3,1),[op(1,1,3)],[[1,1,3,1001]]));
 await b(scope(2,3,1),[op(1,0,2)],[[1,1,3,1001]]);
});
test('requires every crossed season boundary before the first new sporting seal',async()=>{
 const seals:Seal[]=Array.from({length:56},(_,i)=>[i,0,i+2,1000+i]);
 const a=await build(epoch,epoch.baselineDigest,null,scope(56,58,0,1,'closed'),[],seals,roots);
 const next=scope(1,59,1,2),b=(ops:Header[],s:Seal[])=>build(epoch,a.digest,a.checkpoint,next,ops,s,roots);
 await assert.rejects(b([op(1,56,59,'season_boundary')],[[56,1,59,2000]]));
 await assert.rejects(b([op(1,56,58,'season_boundary')],[[56,0,59,2000]]));
 await assert.rejects(b([op(1,55,58)],[[56,1,59,2000]]));
 await assert.rejects(b([op(1,56,59)],[[56,0,59,2000]]));
 const c=await b([op(1,56,58,'season_boundary')],[[56,1,59,2000]]);assert.equal(c.checkpoint.scope.seasonNumber,2);
 await assert.rejects(build(epoch,c.digest,c.checkpoint,scope(1,59,2,2),[op(2,56,59,'season_boundary')],[],roots));
});
test('rejects altered, foreign, unknown or stale predecessor anchors',async()=>{
 const a=await initial(),s=scope(2,3),seal:Seal[]=[[1,0,3,1001]];
 await assert.rejects(build(epoch,hash('f'),a.checkpoint,s,[],seal,roots));
 await assert.rejects(build(epoch,a.digest,{...a.checkpoint,roots:{...roots,terms:hash('f')}},s,[],seal,roots));
 await assert.rejects(build({...epoch,generation:'00000000-0000-4000-8000-000000000002'},a.digest,a.checkpoint,s,[],seal,roots));
 await assert.rejects(build(epoch,a.digest,{...a.checkpoint,schema:'future'} as never,s,[],seal,roots));
 await assert.rejects(build(epoch,a.digest,null,s,[],seal,roots));
 await assert.rejects(build(epoch,epoch.baselineDigest,null,s,[],seal,roots));
});
test('nonzero epoch never invents pre-epoch seals or boundary receipts',async()=>{
 const e={...epoch,firstTick:56,baselineRevision:6500},s=scope(1,6501,0,2);
 const a=await build(e,e.baselineDigest,null,s,[],[[56,0,6501,1000]],roots);assert.equal(a.checkpoint.lastSeal[0],56);
 await assert.rejects(build(e,e.baselineDigest,null,s,[],[[55,0,6501,1000]],roots));
 await assert.rejects(build(e,e.baselineDigest,null,scope(1,6501,1,2),[op(1,56,6500,'season_boundary')],[[56,1,6501,1000]],roots));
});
