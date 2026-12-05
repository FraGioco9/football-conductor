/** REVIEW ONLY: in-memory full-evidence checkpoint producer.
 * Neither a durable trust root, live admission, nor live authority.
 * All full verifier limits remain. Retained mode reuses private normalized
 * prefix evidence only; every historical predicate is rechecked atomically.
 */
import type {Database,Statement} from './database.ts';
import {packReviewGuards} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import type {BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareOrderedHistoryContext} from './ordered-history-review.ts';
import type {OperationPrefix} from './ordered-operation-prefix.ts';
import {prepareOrderedPlayerHistoryEvidence} from './ordered-player-history.ts';
import {buildOrderedCheckpoint,type Header,type Seal} from './ordered-checkpoint-protocol.ts';
import {buildOrderedPlayerIndex,verifyOrderedPlayerIndexProof,type PlayerEvidence,type PlayerIndexProof} from './ordered-checkpoint-player-index.ts';
import {prepareOrderedMixedAdmission,type MixedAdmissionIdentity} from './ordered-mixed-admission.ts';
type Scope=Parameters<typeof prepareOrderedHistoryContext>[2];
type Built=Awaited<ReturnType<typeof buildOrderedCheckpoint>>;
type Player=Awaited<ReturnType<typeof prepareOrderedPlayerHistoryEvidence>>['history']&{playerId:number;entrySeason:number};
type Preview=Built&{players:Player[];historyDigest:string;prefixDigest:string;cutoffDigest:string;populationCount:number};
type Accepted={artifact:Built;headers:Header[];seals:Seal[];prefix:OperationPrefix|undefined;index:Awaited<ReturnType<typeof buildOrderedPlayerIndex>>|null};
type Pending={previous:Accepted|null;next:Accepted;previewDigest:string;guards:Statement[]};
/** Internal disposable test publication seam. Not a request parameter or
 * production storage interface. Implementations are trusted test code.
 * All statements must be consumed in the SAME batch as full evidence guards. */
export type ReviewCheckpointPublication=Readonly<{previous:Built|null;artifact:Built;anchorDigest:string;proofs:PlayerIndexProof[];headers?:Header[];seals?:Seal[]}>;
/** Trusted internal recovery adapter, never a request-supplied digest. */
export type ReviewCheckpointRecovery=Readonly<{artifact:Built;headers:Header[];seals:Seal[];anchorDigest:string;proofs:PlayerIndexProof[]}>;
export type ReviewCheckpointPublisher=(db:Database,publication:ReviewCheckpointPublication)=>Promise<Statement[]>;
const invalid=():never=>{throw Error('ordered_checkpoint_review_invalid')};
// Deliberately bounded by the existing complete review cohort limit.
// Scaling the full oracle and authenticated durable checkpoints is separate.
const MAX_POPULATION=64;
export function createOrderedCheckpointReviewSession(db:Database,input:BaselineManifest,mode:'full'|'retained'|'retained-packed'|'indexed-review'='full',publish?:ReviewCheckpointPublisher){
 if(publish&&mode!=='indexed-review')return invalid();
 if(mode!=='full'&&mode!=='retained'&&mode!=='retained-packed'&&mode!=='indexed-review')return invalid();
 const manifest=structuredClone(input),pending=new WeakMap<Preview,Pending>();
 let head:Accepted|null=null,accepting=false;
 // A restart never imports normalized receipt caches or SQL guard objects.
 // Re-read and certify full history on the next prepare, then compare the
 // recovered immutable header/seal prefix before extending the chain.
 const restore=async(load:()=>Promise<ReviewCheckpointRecovery>)=>{
  if(mode!=='indexed-review'||head||accepting)return invalid();
  accepting=true;
  try{
   const saved=structuredClone(await load()),{artifact,headers,seals,anchorDigest,proofs}=saved,c=artifact.checkpoint;
   if(c.epoch.generation!==manifest.source.generation||c.epoch.baselineDigest!==await canonicalHash(manifest)||await canonicalHash(c)!==artifact.digest||headers.length!==c.scope.watermark||seals.length!==(c.scope.seasonNumber-1)*56+c.scope.day-c.epoch.firstTick||proofs.length<1||proofs.length>MAX_POPULATION)return invalid();
   const evidence:PlayerEvidence[]=[];
   for(const proof of proofs)evidence.push(await verifyOrderedPlayerIndexProof(c,artifact.digest,anchorDigest,proof.evidence.playerId,proof));
   evidence.sort((a,b)=>a.playerId-b.playerId);
   const index=await buildOrderedPlayerIndex(c,artifact.digest,evidence);
   if(index.anchorDigest!==anchorDigest)return invalid();
   head={artifact,headers,seals,prefix:undefined,index};
   return structuredClone(artifact);
  }finally{accepting=false;}
 };
 const prepare=async(scopeInput:Scope):Promise<Preview>=>{
  const previous=head,scope={...scopeInput};
  const context=await prepareOrderedHistoryContext(db,manifest,scope,mode!=='full'?previous?.prefix:undefined);
  const {baseline,prefix,chain,cohort}=context,g=prefix.scope.generation;
  if(cohort.count<1||cohort.count>MAX_POPULATION)return invalid();
  const guards=new Set<Statement>([...baseline.guards,...chain.guards,...cohort.guards]);
  const players:Player[]=[],termEvidence:unknown[]=[],mandateEvidence:unknown[]=[],indexEvidence:PlayerEvidence[]=[];
  for(const identity of cohort.rows){
   const [id,entry]=identity;
   const {history,evidence,guards:own}=await prepareOrderedPlayerHistoryEvidence(db,prefix,id);
   if(evidence.entrySeason!==entry||entry>scope.seasonNumber)return invalid();
   players.push({playerId:id,entrySeason:entry,...history});
   termEvidence.push([id,evidence.careerStatus,evidence.termRows,history.current,history.future,history.episodeId]);
   mandateEvidence.push([id,evidence.careerStatus,evidence.mandateRows,history.mandate]);
   if(mode==='indexed-review')indexEvidence.push({playerId:id,identity:[...identity],careerStatus:evidence.careerStatus,termRows:evidence.termRows,mandateRows:evidence.mandateRows,history});
   for(const guard of own)guards.add(guard);
  }
  // Existing baseline and full receipt guards authenticate immutable
  // economic/signature fields; the independently pinned player snapshots
  // bind complete projection rows and historical signature representation.
  // These are review commitments, not authenticated Merkle inclusion proofs.
  const roots={
   population:cohort.digest,
   terms:await canonicalHash(['contract-checkpoint-term-review-v1',g,baseline.digest,prefix.digest,termEvidence]),
   mandates:await canonicalHash(['contract-checkpoint-mandate-review-v1',g,baseline.digest,prefix.digest,mandateEvidence]),
   // Inherit only the pinned baseline authority digest. This is NOT a
   // certification of current consent, finance, lifecycle or business rules.
   authority:manifest.authorityDigest
  };
  const headers:Header[]=prefix.headers.map(h=>[h[0],h[1],h[2],h[4],h[5],h[6],h[7],h[3]]);
  const seals:Seal[]=chain.cutoffs.map(c=>[...c]);
  const priorHeaders=previous?.headers??[],priorSeals=previous?.seals??[];
  // A prior artifact cannot authorize omitted history. Full mode compares
  // fresh rows; retained mode rechecks all original raw/header/fact guards
  // in accept(), while cutoff coverage is freshly read in both modes.
  if(JSON.stringify(headers.slice(0,priorHeaders.length))!==JSON.stringify(priorHeaders)||
    JSON.stringify(seals.slice(0,priorSeals.length))!==JSON.stringify(priorSeals))return invalid();
  const {generation,...nextScope}=prefix.scope,epoch={generation,...prefix.epoch};
  const artifact=await buildOrderedCheckpoint(epoch,previous?.artifact.digest??baseline.digest,previous?.artifact.checkpoint??null,nextScope,headers.slice(priorHeaders.length),seals.slice(priorSeals.length),roots);
  const historyDigest=await canonicalHash(['contract-history-review-v1',baseline.digest,prefix.digest,chain.digest,cohort.digest,{kind:'latest'},players]);
  const preview:Preview={...structuredClone(artifact),players:structuredClone(players),historyDigest,prefixDigest:prefix.digest,cutoffDigest:chain.digest,populationCount:cohort.count};
  const index=mode==='indexed-review'?await buildOrderedPlayerIndex(artifact.checkpoint,artifact.digest,indexEvidence):null;
  pending.set(preview,{previous,next:{artifact:structuredClone(artifact),headers:structuredClone(headers),seals:structuredClone(seals),prefix,index},previewDigest:await canonicalHash(preview),guards:[...guards]});
  return preview;
 };
 const accept=async(preview:Preview):Promise<Built>=>{
  if(accepting)return invalid();
  const p=pending.get(preview);
  if(!p||p.previous!==head)return invalid();
  accepting=true;
  try{
   if(await canonicalHash(preview)!==p.previewDigest)return invalid();
   const guards=(mode==='retained-packed'||mode==='indexed-review')?packReviewGuards(db,p.guards):p.guards;
   let publication:Statement[]=[];
   if(publish){
    const index=p.next.index;if(!index)return invalid();
    publication=await publish(db,{previous:p.previous?structuredClone(p.previous.artifact):null,artifact:structuredClone(p.next.artifact),anchorDigest:index.anchorDigest,proofs:preview.players.map(player=>index.proof(player.playerId)),headers:structuredClone(p.next.headers.slice(p.previous?.headers.length??0)),seals:structuredClone(p.next.seals.slice(p.previous?.seals.length??0))});
   }
   // Default remains guard-only. Test publisher is never called outside
   // acceptance and cannot advance the local head on a failed transaction.
   await db.batch([...guards,...publication]);
   head=p.next;pending.delete(preview);
   return structuredClone(head.artifact);
  }finally{accepting=false;}
 };
 // Only the accepted, private session head can supply the expected index
 // digest. No public import or arbitrary trusted-head argument.
 const currentIndex=()=>head?.index?{anchor:structuredClone(head.index.anchor),anchorDigest:head.index.anchorDigest}:null;
 const playerProof=(id:number)=>head?.index?head.index.proof(id):invalid();
 const verifyPlayer=async(id:number,proof:PlayerIndexProof)=>{
  const accepted=head;if(!accepted?.index)return invalid();
  const result=await verifyOrderedPlayerIndexProof(accepted.artifact.checkpoint,accepted.artifact.digest,accepted.index.anchorDigest,id,proof);
  if(head!==accepted)return invalid();return result;
 };
 // REVIEW ONLY: structural admission through a locally accepted index.
 // After restore the prefix capability is absent; a full new certification
 // is required before using this path. No durable proof replaces SQL facts.
 const admit=async(scopeInput:Scope,input:MixedAdmissionIdentity,proof:PlayerIndexProof)=>{
  const accepted=head,scope={...scopeInput},identity={...input};
  if(mode!=='indexed-review'||accepting||!accepted?.index||!accepted.prefix||identity.generation!==scope.generation||scope.generation!==accepted.artifact.checkpoint.epoch.generation)return invalid();
  const evidence=await verifyOrderedPlayerIndexProof(accepted.artifact.checkpoint,accepted.artifact.digest,accepted.index.anchorDigest,identity.playerId,proof);
  if(head!==accepted||accepting)return invalid();
  const result=await prepareOrderedMixedAdmission(db,manifest,scope,identity,accepted.prefix);
  // A current-scope membership proof must agree with the fresh projection.
  // For a later scope all player rows are independently re-read/projected;
  // the old proof is only a membership anchor, never the current roster.
  const {generation,...coordinate}=scope;
  if(result.kind==='fresh'&&await canonicalHash(coordinate)===await canonicalHash(accepted.artifact.checkpoint.scope)){
   const player=result.history.players[0],{playerId,entrySeason,...projection}=player;
   if(playerId!==evidence.playerId||entrySeason!==evidence.identity[1]||await canonicalHash(projection)!==await canonicalHash(evidence.history))return invalid();
  }
  if(head!==accepted||accepting)return invalid();
  return result;
 };
 return {prepare,accept,restore,admit,current:()=>head?structuredClone(head.artifact):null,currentIndex,playerProof,verifyPlayer};
}
