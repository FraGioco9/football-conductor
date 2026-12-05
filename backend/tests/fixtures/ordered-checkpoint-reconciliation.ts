/** Disposable split-publication reconciliation. The reservation and
 * monotonic registry live outside D1, in trusted test-process memory.
 * No external durability, production signing authority or distributed
 * atomicity. A lost reservation or changed scope fails closed. */
import type {Database} from '../../src/database.ts';
import {abortUnless} from '../../src/atomic-guard.ts';
import type {CheckpointScope} from '../../src/ordered-checkpoint-protocol.ts';
import {canonicalHash} from '../../src/catalogue-snapshot.ts';
import type {BaselineManifest} from '../../src/ordered-epoch-baseline.ts';
import {prepareOrderedHistoryContext} from '../../src/ordered-history-review.ts';
import {prepareOrderedPlayerHistoryEvidence} from '../../src/ordered-player-history.ts';
import {buildOrderedPlayerIndex,type PlayerEvidence} from '../../src/ordered-checkpoint-player-index.ts';
import type {ReviewCheckpointPublisher,ReviewCheckpointPublication} from '../../src/ordered-checkpoint-review.ts';
import {recoverDurableCheckpoint,type ReviewTrustTip} from './ordered-checkpoint-durable-review.ts';
import type {createReviewTrustRegistry} from './ordered-checkpoint-trust-registry.ts';
type Registry=Awaited<ReturnType<typeof createReviewTrustRegistry>>;
type Intent=Readonly<{tip:ReviewTrustTip;previousCheckpointDigest:string;expectedRecordDigest:string;scope:CheckpointScope}>;
const invalid=():never=>{throw Error('ordered_checkpoint_reconciliation_invalid')};
export function createReviewReconciler(db:Database,manifestInput:BaselineManifest,registry:Registry,basePublish:ReviewCheckpointPublisher){
 const manifest=structuredClone(manifestInput);
 let pending:Intent|null=null,busy=false;
 const publish:ReviewCheckpointPublisher=async(d,p)=>{
  if(busy)return invalid();busy=true;
  try{
   const candidate=structuredClone(p),c=candidate.artifact.checkpoint,records=registry.read(),prior=records[records.length-1];
   if(prior)await registry.verifyCurrent(records);
   const baselineDigest=await canonicalHash(manifest),expectedRecordDigest=prior?await canonicalHash(prior):baselineDigest;
   const tip:ReviewTrustTip={generation:c.epoch.generation,sequence:c.sequence,digest:candidate.artifact.digest,anchorDigest:candidate.anchorDigest};
   if(tip.generation!==manifest.source.generation||c.epoch.baselineDigest!==baselineDigest||tip.sequence!==records.length+1||c.previousDigest!==(prior?.body.tip.digest??baselineDigest)||await canonicalHash(c)!==tip.digest)return invalid();
   const intent:Intent={tip,previousCheckpointDigest:c.previousDigest,expectedRecordDigest,scope:{...c.scope}};
   if(await db.prepare('SELECT 1 FROM review_cp_abandoned WHERE generation=? AND sequence=? AND digest=?').bind(tip.generation,tip.sequence,tip.digest).first())return invalid();
   if(pending&&await canonicalHash(pending)!==await canonicalHash(intent))return invalid();
   const statements=await basePublish(d,candidate);
   // Reserve only inside trusted producer's publication seam, BEFORE its
   // guard+write batch. This is not a completion receipt or authorization.
   pending=intent;
   // An abandonment tombstone fences delayed prepared publication batches.
   return [abortUnless(d,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM review_cp_abandoned WHERE generation=? AND sequence=? AND digest=?)',[tip.generation,tip.sequence,tip.digest]),...statements];
  }finally{busy=false;}
 };
 const reconcile=async()=>{
  if(busy)return invalid();busy=true;
  try{
   const records=registry.read(),prior=records[records.length-1],history=prior?await registry.verifyCurrent(records):[];
   if(!pending){
    // Idempotent retry of an already acknowledged publication only.
    if(!prior)return invalid();
    await recoverDurableCheckpoint(db,prior.body.tip,history);
    await registry.verifyCurrent(records);return structuredClone(prior);
   }
   const intent=structuredClone(pending),tip=intent.tip;
   if(intent.expectedRecordDigest!==(prior?await canonicalHash(prior):await canonicalHash(manifest))||tip.sequence!==history.length+1)return invalid();
   // An exact independently reserved target is required; never select a
   // newer digest/anchor from SQL to manufacture a trusted intent.
   const recovered=await recoverDurableCheckpoint(db,tip,[...history,tip]),c=recovered.artifact.checkpoint;
   if(c.previousDigest!==intent.previousCheckpointDigest)return invalid();
   // Re-certify the COMPLETE current sporting state at the reserved scope.
   // If the world moved beyond it, reconciliation remains HOLD. No old
   // receipt cache, inferred historical roster or skipped guard.
   const context=await prepareOrderedHistoryContext(db,manifest,{generation:tip.generation,...c.scope});
   const {baseline,prefix,chain,cohort}=context;
   if(cohort.count<1||cohort.count>64||cohort.count!==recovered.proofs.length)return invalid();
   if(await canonicalHash(prefix.headers.map(h=>[h[0],h[1],h[2],h[4],h[5],h[6],h[7],h[3]]))!==await canonicalHash(recovered.headers)||await canonicalHash(chain.cutoffs)!==await canonicalHash(recovered.seals))return invalid();
   const guards=new Set([...baseline.guards,...chain.guards,...cohort.guards]);
   const rows:PlayerEvidence[]=[],terms:unknown[]=[],mandates:unknown[]=[];
   for(const identity of cohort.rows){
    const [id,entry]=identity,{history:projection,evidence,guards:own}=await prepareOrderedPlayerHistoryEvidence(db,prefix,id);
    if(evidence.entrySeason!==entry||entry>c.scope.seasonNumber)return invalid();
    rows.push({playerId:id,identity:[...identity],careerStatus:evidence.careerStatus,termRows:evidence.termRows,mandateRows:evidence.mandateRows,history:projection});
    terms.push([id,evidence.careerStatus,evidence.termRows,projection.current,projection.future,projection.episodeId]);
    mandates.push([id,evidence.careerStatus,evidence.mandateRows,projection.mandate]);
    for(const guard of own)guards.add(guard);
   }
   const roots={population:cohort.digest,terms:await canonicalHash(['contract-checkpoint-term-review-v1',tip.generation,baseline.digest,prefix.digest,terms]),mandates:await canonicalHash(['contract-checkpoint-mandate-review-v1',tip.generation,baseline.digest,prefix.digest,mandates]),authority:manifest.authorityDigest};
   if(await canonicalHash(roots)!==await canonicalHash(c.roots))return invalid();
   const index=await buildOrderedPlayerIndex(c,tip.digest,rows);
   if(index.anchorDigest!==tip.anchorDigest)return invalid();
   await db.batch([...guards]);
   // Recheck stored head/complete chain after source verification. There
   // is no atomic cross-resource transaction; the independent registry CAS
   // is the final authority and later reads must still check agreement.
   await recoverDurableCheckpoint(db,tip,[...history,tip]);
   const result=await registry.advance(intent.expectedRecordDigest,tip,intent.previousCheckpointDigest);
   pending=null;return result;
  }finally{busy=false;}
 };
 // Explicitly abandon ONLY a rolled-back reservation superseded by a
 // monotonic sporting scope advance. No committed head/row may be removed.
 // The tombstone and absence/head predicates share one atomic D1 batch.
 // The test coordinator is the sole registry writer; real fencing and
 // durable external intent storage remain a separate production contract.
 const abandon=async(expectedDigest:string)=>{
  if(busy||!pending||pending.tip.digest!==expectedDigest)return invalid();
  busy=true;
  try{
   const intent=structuredClone(pending),{tip,scope}=intent,g=tip.generation,n=tip.sequence;
   const records=registry.read(),prior=records[records.length-1],history=prior?await registry.verifyCurrent(records):[];
   if(intent.expectedRecordDigest!==(prior?await canonicalHash(prior):await canonicalHash(manifest))||n!==history.length+1||intent.previousCheckpointDigest!==(prior?.body.tip.digest??await canonicalHash(manifest)))return invalid();
   if(prior)await recoverDurableCheckpoint(db,prior.body.tip,history);
   const count='(SELECT COUNT(*) FROM player_contract_clock_operations WHERE generation=w.generation)';
   const absent=['artifact','completion','proof'].map(t=>'NOT EXISTS(SELECT 1 FROM review_cp_'+t+' WHERE generation=? AND sequence>=?)').join(' AND ');
   await db.batch([
    prior?abortUnless(db,'SELECT 1 FROM review_cp_head WHERE generation=? AND sequence=? AND digest=? AND anchor_digest=?',[g,n-1,prior.body.tip.digest,prior.body.tip.anchorDigest]):abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM review_cp_head WHERE generation=?)',[g]),
    abortUnless(db,'SELECT 1 WHERE '+absent,[g,n,g,n,g,n]),
    abortUnless(db,'SELECT 1 FROM world_state w WHERE w.id=1 AND w.generation=? AND w.revision>=? AND '+count+'>=? AND (w.revision>? OR '+count+'>?)',[g,scope.revision,scope.watermark,scope.revision,scope.watermark]),
    db.prepare('INSERT INTO review_cp_abandoned(generation,sequence,digest) VALUES(?,?,?)').bind(g,n,tip.digest)
   ]);
   if(prior)await registry.verifyCurrent(records);
   else if(registry.read().length!==0)return invalid();
   pending=null;return structuredClone(intent);
  }finally{busy=false;}
 };
 return {publish,reconcile,abandon,pending:()=>pending?structuredClone(pending):null};
}
