/** REVIEW ONLY Q2-B: compose bounded player evidence on one captured context.
 * An aggregate is UNACCEPTED, even if all page digests agree. No durable
 * publication, head, signer, candidate context, or partial guard execution.
 * The review certificate checks all shared and player predicates atomically.
 */
import type {Database,Statement} from './database.ts';
import {finishReviewGuardBatch,packReviewGuards} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import type {BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareOrderedHistoryContext} from './ordered-history-review.ts';
import {packOrderedPlayerSourceGuards,prepareOrderedPlayerHistoryPage} from './ordered-player-history.ts';
import {buildOrderedCheckpointPopulationPlan} from './ordered-checkpoint-population-plan.ts';
import type {Header,Seal} from './ordered-checkpoint-protocol.ts';
type Scope=Parameters<typeof prepareOrderedHistoryContext>[2];
type Projection=Awaited<ReturnType<typeof prepareOrderedPlayerHistoryPage>>[number];
type Player=Projection['history']&{playerId:number;entrySeason:number};
type Evidence=Readonly<{identity:BaselineManifest['players'][number];careerStatus:unknown;termRows:unknown;mandateRows:unknown;history:Projection['history']}>;
type PageEvidence=Readonly<{schema:'contract-checkpoint-population-evidence-page-review-v1';planDigest:string;pageDigest:string;ordinal:number;rows:readonly Evidence[];digest:string}>;
const invalid=():never=>{throw Error('ordered_checkpoint_population_evidence_invalid')};
export async function createOrderedCheckpointPopulationEvidenceReview(db:Database,input:BaselineManifest,scope:Scope){
 const {manifest,baseline,prefix,chain,cohort}=await prepareOrderedHistoryContext(db,input,scope);
 const {plan,digest:planDigest}=await buildOrderedCheckpointPopulationPlan({scope:prefix.scope,baselineDigest:baseline.digest,prefixDigest:prefix.digest,cutoffDigest:chain.digest,populationDigest:cohort.digest,rows:cohort.rows,batches:cohort.batches});
 const shared=[...new Set<Statement>([...baseline.guards,...chain.guards,...cohort.guards])];
 // No arbitrary receipts, callback, caller-provided digest or SQL statements.
 // Copies/recovered pages cannot acquire this in-process provenance.
 const issued=new WeakMap<PageEvidence,{page:PageEvidence;guards:Statement[]}>();
 const preparePage=async(ordinal:number):Promise<PageEvidence>=>{
  if(!Number.isSafeInteger(ordinal)||ordinal<0||ordinal>=plan.pages.length)return invalid();
  const page=plan.pages[ordinal],rows:Evidence[]=[],guards=new Set<Statement>();
  const projections=await prepareOrderedPlayerHistoryPage(db,prefix,page.identities.map(([id])=>id));
  for(const [index,identity] of page.identities.entries()){
   const {history,evidence,guards:own}=projections[index];
   if(evidence.entrySeason!==identity[1])return invalid();
   rows.push({identity:[...identity],careerStatus:evidence.careerStatus,termRows:evidence.termRows,mandateRows:evidence.mandateRows,history});
   for(const guard of own)guards.add(guard);
  }
  const body={schema:'contract-checkpoint-population-evidence-page-review-v1' as const,planDigest,pageDigest:page.digest,ordinal,rows};
  const pageEvidence:PageEvidence={...body,digest:await canonicalHash(body)};
  issued.set(pageEvidence,{page:structuredClone(pageEvidence),guards:[...guards]});
  return pageEvidence;
 };
 const assemble=async(inputPages:readonly PageEvidence[])=>{
  if(!Array.isArray(inputPages)||inputPages.length!==plan.pages.length)return invalid();
  const pages=[...inputPages],guards=new Set<Statement>(shared),evidence:Evidence[]=[],pageDigests:string[]=[];
  for(let ordinal=0;ordinal<pages.length;ordinal++){
   const actual=pages[ordinal],saved=issued.get(actual),expected=plan.pages[ordinal];
   if(!saved||saved.page.ordinal!==ordinal||saved.page.pageDigest!==expected.digest||saved.page.planDigest!==planDigest||saved.page.rows.length!==expected.count)return invalid();
   const snapshot=structuredClone(actual),{digest,...body}=snapshot;
   if(digest!==saved.page.digest||await canonicalHash(body)!==saved.page.digest)return invalid();
   for(let j=0;j<expected.count;j++){
    const row=saved.page.rows[j];
    if(JSON.stringify(row.identity)!==JSON.stringify(expected.identities[j]))return invalid();
    evidence.push(row);
   }
   pageDigests.push(saved.page.digest);
   for(const guard of saved.guards)guards.add(guard);
  }
  if(evidence.length!==cohort.count)return invalid();
  const players:Player[]=[],termEvidence:unknown[]=[],mandateEvidence:unknown[]=[];
  const indexEvidence=evidence.map(e=>{
   const [id,entry]=e.identity,h=e.history;
   players.push({playerId:id,entrySeason:entry,...h});
   termEvidence.push([id,e.careerStatus,e.termRows,h.current,h.future,h.episodeId]);
   mandateEvidence.push([id,e.careerStatus,e.mandateRows,h.mandate]);
   return {playerId:id,identity:e.identity,careerStatus:e.careerStatus,termRows:e.termRows,mandateRows:e.mandateRows,history:h};
  });
  const g=prefix.scope.generation;
  // Same ordered canonical commitments as the existing small full oracle.
  const roots={population:cohort.digest,terms:await canonicalHash(['contract-checkpoint-term-review-v1',g,baseline.digest,prefix.digest,termEvidence]),mandates:await canonicalHash(['contract-checkpoint-mandate-review-v1',g,baseline.digest,prefix.digest,mandateEvidence]),authority:manifest.authorityDigest};
  const historyDigest=await canonicalHash(['contract-history-review-v1',baseline.digest,prefix.digest,chain.digest,cohort.digest,{kind:'latest'},players]);
  const headers:Header[]=prefix.headers.map(h=>[h[0],h[1],h[2],h[4],h[5],h[6],h[7],h[3]]),seals:Seal[]=chain.cutoffs.map(c=>[...c]);
  const {generation,...coordinate}=prefix.scope,epoch={generation,...prefix.epoch};
  const digest=await canonicalHash(['contract-checkpoint-population-aggregate-review-v1',planDigest,pageDigests,roots,historyDigest]);
  return {...structuredClone({status:'unaccepted' as const,planDigest,pageDigests,digest,roots,historyDigest,players,indexEvidence,epoch,scope:coordinate,headers,seals,populationCount:cohort.count}),guards:[...guards]};
 };
 const certify=async(pages:readonly PageEvidence[])=>{
  const aggregate=await assemble(pages);
  const guards=packReviewGuards(db,packOrderedPlayerSourceGuards(db,prefix.scope.generation,aggregate.guards,aggregate.populationCount));
  // Review ceilings for the whole guard batch, pending native resource proof.
  const usage=await finishReviewGuardBatch(db,guards,{maxCalls:2,maxBatchStatements:512,maxBatchPayloadBytes:4*1024*1024});
  return {status:'review-certified' as const,digest:aggregate.digest,populationCount:aggregate.populationCount,usage};
 };
 return {plan:structuredClone(plan),planDigest,preparePage,assemble,certify};
}

