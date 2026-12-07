/** PC-F1 finance F2 — source-only, full-population sealed accrual evidence.
 * No posting authority, legacy conversion or runtime routing. All returned
 * predicates must be consumed atomically with the future canonical writer.
 * Same-season post-baseline entrants are intentionally rejected until their
 * exact entry-day evidence is certified. Never infer absence as zero wages.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless,packReviewGuards} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import type {BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareOrderedHistoryContext} from './ordered-history-review.ts';
import {packOrderedPlayerSourceGuards,prepareOrderedPlayerPayrollPage} from './ordered-player-history.ts';
import {payrollAnnualSalarySql} from './player-contract-policy.ts';
import {planSealedPlayerClaims,type PayrollClaim} from './payroll-plan.mjs';
type Scope=Parameters<typeof prepareOrderedHistoryContext>[2];
const invalid=():never=>{throw Error('ordered_payroll_evidence_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const PAGE=64;
const preparedEvidenceObjects=new WeakSet<object>();
export type OrderedPaydayEvidence={readonly scope:Scope;readonly population:number;readonly earningDays:number;readonly claims:readonly PayrollClaim[];readonly clubs:readonly (readonly [string,number])[];readonly totalDueBaseCc:number;readonly digest:string;readonly guards:readonly Statement[]};
export function isPreparedOrderedPaydayEvidence(value:unknown):value is OrderedPaydayEvidence {
 return value!==null&&typeof value==='object'&&preparedEvidenceObjects.has(value as object);
}
export async function prepareOrderedPaydayEvidence(db:Database,manifest:BaselineManifest,input:Scope){
 const scope={...input};
 if(scope.phase!=='active'||(scope.day!==28&&scope.day!==56)||!whole(scope.seasonNumber,1))return invalid();
 const day=scope.day,season=scope.seasonNumber,g=scope.generation,first=(season-1)*56;
 const context=await prepareOrderedHistoryContext(db,manifest,scope);
 const {baseline,prefix,chain,cohort}=context;
 if(baseline.firstTick>first)return invalid();
 const cutoffs=chain.cutoffs.filter(c=>c[0]>=first);
 if(cutoffs.length!==day||cutoffs.some((c,i)=>c[0]!==first+i))return invalid();
 const points=cutoffs.map(c=>({tick:c[0],order:c[1]})),original=new Set(context.manifest.players.map(r=>r[0]));
 const eligible=cohort.rows.filter(r=>r[1]<=season);
 if(eligible.some(r=>!original.has(r[0])&&r[1]===season))return invalid();
 const guards=new Set<Statement>([...baseline.guards,...chain.guards,...cohort.guards]);
 // Existing promotion authority is a derived view of approved season
 // membership. Pin exact signed salary and its effective season-specific
 // projection, not the current market value or a caller-provided wage.
 // Legacy end fields are never used to decide earning-day membership.
 // The view still needs independent qualified-snapshot verification and
 // ordered promotion-end parity before any live financial cutover.
 const salarySql=`SELECT COALESCE(json_group_array(json(row_json)),'[]') AS snapshot FROM (
 SELECT json_array(id,player_id,club_key,annual_salary_cc,${payrollAnnualSalarySql(season)}) AS row_json
 FROM player_signed_contracts WHERE world_generation=? AND player_id IN (SELECT value FROM json_each(?))
 ORDER BY id)`;
 const claims:PayrollClaim[]=[],clubTotals=new Map<string,number>(),salaryPins:unknown[][]=[];
 let earningDays=0;
 for(let offset=0;offset<eligible.length;offset+=PAGE){
  const identities=eligible.slice(offset,offset+PAGE),ids=identities.map(r=>r[0]),args=[g,JSON.stringify(ids)];
  const saved=await db.prepare(salarySql).bind(...args).first<{snapshot:string}>();
  if(!saved||typeof saved.snapshot!=='string'||saved.snapshot.length>1000000)return invalid();
  const raw:unknown=JSON.parse(saved.snapshot);
  if(!Array.isArray(raw))return invalid();
  const salaries=new Map<number,{playerId:number;clubKey:string;effective:number}>(),matched=new Set<number>();
  const members=new Set(ids);
  for(const r of raw){
   if(!Array.isArray(r)||r.length!==5||!whole(r[0],1)||salaries.has(r[0])||!members.has(r[1])||
    typeof r[2]!=='string'||!whole(r[3],1)||!whole(r[4],r[3])||r[4]>1e12||
    (r[4]!==r[3]&&r[4]!==40))return invalid();
   salaries.set(r[0],{playerId:r[1],clubKey:r[2],effective:r[4]});
   salaryPins.push(r);
  }
  guards.add(abortUnless(db,`SELECT 1 FROM (${salarySql}) WHERE snapshot=?`,[...args,saved.snapshot]));
  const pages=await prepareOrderedPlayerPayrollPage(db,prefix,ids,points);
  for(let i=0;i<ids.length;i++){
   const playerId=ids[i],{evidence,payroll,guards:own}=pages[i];
   if(evidence.entrySeason!==identities[i][1]||payroll.length!==day)return invalid();
   for(const guard of own)guards.add(guard);
   // Salary snapshot must cover every historical term, even canceled or
   // currently invisible terms, and match the same identity/club facts.
   for(const row of evidence.termRows){
    if(!Array.isArray(row))return invalid();
    const salary=salaries.get(row[0]);
    if(!salary||salary.playerId!==playerId||salary.clubKey!==row[3])return invalid();
    if(matched.has(row[0]))return invalid();matched.add(row[0]);
   }
   const rows=payroll.map(p=>{
    if(!p.contract)return {...p,contract:null};
    const rate=salaries.get(p.contract.id);
    if(!rate||rate.playerId!==playerId||rate.clubKey!==p.contract.clubKey)return invalid();
    if(p.tick>=first+day-28)earningDays++;
    return {...p,contract:{...p.contract,annualSalaryBaseCc:rate.effective}};
   });
   for(const claim of planSealedPlayerClaims(g,playerId,season,day,rows)){
    claims.push(claim);
    const total=(clubTotals.get(claim.clubKey)??0)+claim.dueBaseCc;
    if(!whole(total))return invalid();clubTotals.set(claim.clubKey,total);
   }
  }
  if(salaries.size!==matched.size)return invalid();
 }
 claims.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 if(new Set(claims.map(c=>c.id)).size!==claims.length)return invalid();
 const clubs=[...clubTotals].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 const totalDueBaseCc=clubs.reduce((sum,r)=>sum+r[1],0);
 if(!whole(totalDueBaseCc))return invalid();
 const digest=await canonicalHash(['ordered-payday-evidence-review-v1',scope,baseline.digest,prefix.digest,chain.digest,cohort.digest,salaryPins,claims,clubs,earningDays]);
 const prepared=Object.freeze({
  scope:Object.freeze({...scope}),population:eligible.length,earningDays,
  claims:Object.freeze(claims.map(c=>Object.freeze({...c}))),
  clubs:Object.freeze(clubs.map(([club,total])=>Object.freeze([club,total]) as readonly [string,number])),
  totalDueBaseCc,digest,guards:Object.freeze(packReviewGuards(db,packOrderedPlayerSourceGuards(db,g,[...guards],eligible.length)))
 });
 preparedEvidenceObjects.add(prepared);
 return prepared;
}
