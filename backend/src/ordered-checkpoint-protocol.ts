/** REVIEW ONLY: deterministic checkpoint-chain protocol. An expected head
 * digest must be obtained from trusted immutable storage, not a client/cache.
 * This validates interval/chronology structure, NOT receipt authenticity,
 * state-root correctness, persistent admission or financial authority.
 */
import {canonicalHash} from './catalogue-snapshot.ts';
export type EpochAnchor=Readonly<{generation:string;firstTick:number;baselineRevision:number;baselineDigest:string}>;
export type Header=readonly [order:number,tick:number,revision:number,kind:string,key:string,requestHash:string,resultDigest:string,recordedAtMs:number];
export type Seal=readonly [tick:number,order:number,revision:number,recordedAtMs:number];
export type CheckpointScope=Readonly<{revision:number;seasonNumber:number;day:number;phase:'active'|'closed';watermark:number}>;
export type StateRoots=Readonly<{population:string;terms:string;mandates:string;authority:string}>;
export type Checkpoint=Readonly<{schema:'contract-checkpoint-v1';epoch:EpochAnchor;sequence:number;previousDigest:string;scope:CheckpointScope;lastSeal:Seal;segmentDigest:string;roots:StateRoots}>;
const bad=():never=>{throw Error('ordered_checkpoint_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const kinds=new Set(['free_agent_sign','renewal','renewal_cancel','transfer','mutual_release','precontract_sign','precontract_dissolve','mandate_acquire','mandate_transfer','season_boundary']);
const keys=(v:unknown,expected:string)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===expected;
function epochOf(e:EpochAnchor):EpochAnchor{
 if(!keys(e,'baselineDigest,baselineRevision,firstTick,generation')||typeof e.generation!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(e.generation)||!whole(e.firstTick)||e.firstTick%56!==0||!whole(e.baselineRevision)||!hex(e.baselineDigest))return bad();
 return {generation:e.generation,firstTick:e.firstTick,baselineRevision:e.baselineRevision,baselineDigest:e.baselineDigest};
}
function scopeOf(s:CheckpointScope):CheckpointScope{
 if(!keys(s,'day,phase,revision,seasonNumber,watermark')||!whole(s.revision)||!whole(s.seasonNumber,1)||s.seasonNumber>1000000000||!whole(s.day,1)||s.day>56||!(s.phase==='active'||s.phase==='closed'&&s.day===56)||!whole(s.watermark))return bad();
 return {revision:s.revision,seasonNumber:s.seasonNumber,day:s.day,phase:s.phase,watermark:s.watermark};
}
const tickOf=(s:CheckpointScope)=>(s.seasonNumber-1)*56+s.day-1;
function rootOf(r:StateRoots):StateRoots{
 if(!keys(r,'authority,mandates,population,terms')||![r.population,r.terms,r.mandates,r.authority].every(hex))return bad();
 return {population:r.population,terms:r.terms,mandates:r.mandates,authority:r.authority};
}
function sealOf(s:Seal):Seal{
 if(!Array.isArray(s)||s.length!==4||!whole(s[0])||!whole(s[1])||!whole(s[2])||!whole(s[3],1))return bad();
 return [s[0],s[1],s[2],s[3]];
}
async function verifyHead(epoch:EpochAnchor,expected:string,previous:Checkpoint|null){
 if(!hex(expected))return bad();
 if(previous===null){if(expected!==epoch.baselineDigest)return bad();return null}
 if(!keys(previous,'epoch,lastSeal,previousDigest,roots,schema,scope,segmentDigest,sequence')||previous.schema!=='contract-checkpoint-v1'||!whole(previous.sequence,1)||!hex(previous.previousDigest)||!hex(previous.segmentDigest))return bad();
 const e=epochOf(previous.epoch),scope=scopeOf(previous.scope),seal=sealOf(previous.lastSeal);rootOf(previous.roots);
 if(await canonicalHash(e)!==await canonicalHash(epoch)||tickOf(scope)<epoch.firstTick||seal[0]!==tickOf(scope)||seal[1]>scope.watermark||seal[2]<=epoch.baselineRevision||seal[2]>scope.revision||previous.sequence===1&&previous.previousDigest!==epoch.baselineDigest||await canonicalHash(previous)!==expected)return bad();
 return {scope,seal,sequence:previous.sequence};
}
/** Caller must independently certify all suffix receipts, exact source rows
 * and roots, then persist candidate + completion in one head-CAS transaction.
 * No caller-supplied digest by itself can authorize skipping earlier checks. */
export async function buildOrderedCheckpoint(epochInput:EpochAnchor,expectedHeadDigest:string,previous:Checkpoint|null,nextInput:CheckpointScope,headers:readonly Header[],seals:readonly Seal[],rootsInput:StateRoots){
 const epoch=epochOf(epochInput),next=scopeOf(nextInput),roots=rootOf(rootsInput),head=await verifyHead(epoch,expectedHeadDigest,previous);
 const startTick=head?.seal[0]??epoch.firstTick-1,startOrder=head?.scope.watermark??0,startRevision=head?.scope.revision??epoch.baselineRevision,lastTick=tickOf(next);
 if(lastTick<epoch.firstTick||lastTick<startTick||next.revision<startRevision||next.watermark<startOrder||!whole((head?.sequence??0)+1,1)||head&&head.scope.phase==='closed'&&lastTick===startTick&&(next.phase!=='closed'||next.watermark!==startOrder)||head&&next.phase!==head.scope.phase&&next.revision===startRevision)return bad();
 if(!Array.isArray(headers)||!Array.isArray(seals)||headers.length!==next.watermark-startOrder||seals.length!==lastTick-startTick||headers.length>128||seals.length>112||head&&lastTick===startTick&&next.revision===startRevision&&next.watermark===startOrder&&next.phase===head.scope.phase)return bad();
 const checkedHeaders:Header[]=[],checkedSeals:Seal[]=[],byTick=new Map<number,Seal>(),operationKeys=new Set<string>(),boundaryTicks=new Set<number>();
 if(head)byTick.set(startTick,head.seal);
 let priorRevision=startRevision,priorOrder=startOrder;
 for(let i=0;i<seals.length;i++){
  const s=sealOf(seals[i]);
  if(s[0]!==startTick+i+1||s[1]<priorOrder||s[1]>next.watermark||s[2]<=priorRevision||s[2]>next.revision)return bad();
  checkedSeals.push(s);byTick.set(s[0],s);priorOrder=s[1];priorRevision=s[2];
 }
 let lastOperationTick=Math.max(epoch.firstTick,startTick),lastOperationRevision=startRevision;
 for(let i=0;i<headers.length;i++){
  const h=headers[i];
  if(!Array.isArray(h)||h.length!==8||h[0]!==startOrder+i+1||!whole(h[1],lastOperationTick)||h[1]>lastTick||!whole(h[2],lastOperationRevision)||h[2]>next.revision||!kinds.has(h[3])||typeof h[4]!=='string'||h[4].length<1||h[4].length>240||operationKeys.has(h[4])||!hex(h[5])||!hex(h[6])||!whole(h[7],1))return bad();
  const seal=byTick.get(h[1]);if(!seal||head?.scope.phase==='closed'&&h[1]===startTick)return bad();
  if(h[3]==='season_boundary'){
   if(h[1]<=epoch.firstTick||h[1]<=startTick||h[1]%56!==0||boundaryTicks.has(h[1])||i>0&&lastOperationTick===h[1]||h[0]>seal[1]||h[2]>=seal[2])return bad();
   boundaryTicks.add(h[1]);
  }else if(h[0]<=seal[1]||h[2]<seal[2])return bad();
  operationKeys.add(h[4]);checkedHeaders.push([h[0],h[1],h[2],h[3],h[4],h[5],h[6],h[7]]);lastOperationTick=h[1];lastOperationRevision=h[2];
 }
 for(const seal of checkedSeals){
  let expected=startOrder;
  for(const h of checkedHeaders){if(h[2]<seal[2]){if(h[1]>seal[0])return bad();expected=h[0]}else break}
  if(seal[1]!==expected)return bad();
  if(seal[0]>epoch.firstTick&&seal[0]%56===0&&!boundaryTicks.has(seal[0]))return bad();
 }
 const lastSeal=checkedSeals[checkedSeals.length-1]??head?.seal;if(!lastSeal)return bad();
 const segmentDigest=await canonicalHash(['contract-checkpoint-segment-v1',epoch,expectedHeadDigest,startTick,startOrder,next,checkedHeaders,checkedSeals]);
 const checkpoint:Checkpoint={schema:'contract-checkpoint-v1',epoch,sequence:(head?.sequence??0)+1,previousDigest:expectedHeadDigest,scope:next,lastSeal,segmentDigest,roots};
 return {checkpoint,digest:await canonicalHash(checkpoint)};
}
