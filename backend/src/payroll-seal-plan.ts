/** Shared canonical payroll seal row planner. Does not grant authority,
 * validate the entitlement source or post money. The caller must consume
 * all financial, source, arrears and combined Coach guards in one batch.
 * Ordered admission additionally requires the inert 0062 obligation.
 */
import type {Database,Statement} from './database.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {economicAssert,userWalletId} from './economic-ledger.ts';
import {allocateClubPayroll,type PayrollClaim} from './payroll-plan.mjs';
import {ApiError} from './errors.ts';
import {payrollCompletionV1} from './economic-evidence-codec.mjs';
export type PayrollSealRun={id:string;generation:string;season:number;day:28|56;club_key:string;world_revision:number;policy_version:string;source_hash:string};
type AllocationRow=[string,string,number];
const fail=(code:string):never=>{throw new ApiError(409,code)};
export async function preparePayrollSealRows(db:Database,run:PayrollSealRun,currentClaims:PayrollClaim[],oldClaims:PayrollClaim[],cash:number,requiresFull:boolean,ordered=false){
 const all=[...oldClaims,...currentClaims];
 if(all.length>1000)return fail('payroll_club_manifest_too_large');
 const plan=allocateClubPayroll(run.club_key,all,cash,run.season,run.day,run.generation);
 if(requiresFull&&plan.arrearsBaseCc!==0)return fail('coach_payday_insufficient_combined_funds');
 const allocations:AllocationRow[]=await Promise.all(plan.allocations.map(async a=>['payroll-allocation:'+await canonicalHash([run.id,a.id]),a.id,a.paidBaseCc] as AllocationRow));
 allocations.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 const planHash=await canonicalHash({sourceHash:run.source_hash,allocations});
 const claimRows=currentClaims.map(c=>[c.id,run.id,c.contractId,c.mandateId,c.accountId===null?'reserve':userWalletId(c.accountId),c.fromTick,c.toTick,c.annualSalaryBaseCc,c.dueBaseCc]);
 const claimJson=JSON.stringify(claimRows),allocJson=JSON.stringify(allocations);
 if(claimJson.length+allocJson.length>500000)return fail('payroll_club_manifest_too_large');
 const statements:Statement[]=[
  db.prepare('INSERT INTO payroll_runs VALUES(?,?,?,?,?,?,?,?)').bind(run.id,run.generation,run.season,run.day,run.club_key,run.world_revision,run.policy_version,run.source_hash),
  ...(ordered?[db.prepare("INSERT INTO pc_payroll_seal_obligations(run_id,kind) VALUES(?,'sealed')").bind(run.id)]:[]),
  db.prepare(`INSERT INTO payroll_claims SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]'),json_extract(value,'$[8]') FROM json_each(?)`).bind(claimJson),
  db.prepare(`INSERT INTO payroll_allocations SELECT json_extract(value,'$[0]'),?,json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?)`).bind(run.id,allocJson),
  db.prepare("INSERT INTO payroll_run_milestones VALUES(?,'sealed',?)").bind(run.id,planHash)
 ];
 if(ordered){
  const sortedClaims=[...claimRows].sort((a,b)=>String(a[0])<String(b[0])?-1:String(a[0])>String(b[0])?1:0);
  statements.push(
   economicAssert(db,`SELECT 1 WHERE (SELECT COALESCE(json_group_array(json_array(id,run_id,contract_id,mandate_id,recipient_id,from_tick,to_tick,annual_salary_cc,due_cc)),'[]') FROM (SELECT * FROM payroll_claims WHERE run_id=? ORDER BY id))=?`,[run.id,JSON.stringify(sortedClaims)]),
   economicAssert(db,`SELECT 1 WHERE (SELECT COALESCE(json_group_array(json_array(id,claim_id,planned_cc)),'[]') FROM (SELECT * FROM payroll_allocations WHERE run_id=? ORDER BY id))=?`,[run.id,allocJson]),
   economicAssert(db,`SELECT 1 FROM payroll_run_milestones m JOIN pc_payroll_seal_obligations o ON o.run_id=m.run_id AND o.kind=m.kind WHERE m.run_id=? AND m.kind='sealed' AND m.digest=?`,[run.id,planHash])
  );
 }
 return {plan,planHash,claimRows,allocations,statements};
}


/** Exact ordered run and immutable current claims must be rechecked before
 * every inspection, posting batch and completion. The canonical continuation
 * separately checks the allocation digest, payment receipts and ledger. */
export function orderedPayrollResumeGuards(db:Database,run:PayrollSealRun,currentClaims:readonly PayrollClaim[]):Statement[]{
 const claimRows=currentClaims.map(c=>[c.id,run.id,c.contractId,c.mandateId,c.accountId===null?'reserve':userWalletId(c.accountId),c.fromTick,c.toTick,c.annualSalaryBaseCc,c.dueBaseCc])
  .sort((a,b)=>String(a[0])<String(b[0])?-1:String(a[0])>String(b[0])?1:0);
 return [
  economicAssert(db,`SELECT 1 FROM payroll_runs r JOIN pc_payroll_seal_obligations o ON o.run_id=r.id AND o.kind='sealed'
   JOIN payroll_run_milestones m ON m.run_id=r.id AND m.kind='sealed'
   WHERE r.id=? AND r.generation=? AND r.season=? AND r.day=? AND r.club_key=? AND r.world_revision=? AND r.policy_version=? AND r.source_hash=?`,
   [run.id,run.generation,run.season,run.day,run.club_key,run.world_revision,run.policy_version,run.source_hash]),
  economicAssert(db,`SELECT 1 WHERE (SELECT COALESCE(json_group_array(json_array(id,run_id,contract_id,mandate_id,recipient_id,from_tick,to_tick,annual_salary_cc,due_cc)),'[]') FROM (SELECT * FROM payroll_claims WHERE run_id=? ORDER BY id))=?`,[run.id,JSON.stringify(claimRows)]),
  economicAssert(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM payroll_claims c WHERE c.run_id=? AND NOT EXISTS(SELECT 1 FROM payroll_allocations a WHERE a.run_id=c.run_id AND a.claim_id=c.id))`,[run.id])
 ];
}

/** Verify immutable allocation plans and ledger-derived payment projections.
 * This is a pure verifier: an allocation is not treated as a payment receipt. */
export async function verifyPayrollSettlementProjection(input:{
 runId:string;sourceHash:string;seal:string;completed:string|null|undefined;
 allocations:readonly [string,string,number][];
 rows:readonly {id:string;claim_id:string;planned_cc:number;paid_cc:number;reversed:number;outstanding_cc:number}[];
 receipts:readonly {id:string;business_key:string;request_hash:string;allocation_id:string}[];
}){
 const {runId,sourceHash,seal,completed,allocations,rows,receipts}=input;
 if(!runId||!/^[a-f0-9]{64}$/.test(sourceHash)||!/^[a-f0-9]{64}$/.test(seal)||
  new Set(allocations.map(x=>x[0])).size!==allocations.length||
  new Set(allocations.map(x=>x[1])).size!==allocations.length||rows.length!==allocations.length)
  return fail('payroll_receipt_mismatch');
 const sorted=[...allocations].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 if(await canonicalHash({sourceHash,allocations:sorted})!==seal)return fail('payroll_plan_mismatch');
 const byId=new Map(rows.map(r=>[r.id,r]));
 if(byId.size!==rows.length||rows.some(r=>!Number.isSafeInteger(r.planned_cc)||!Number.isSafeInteger(r.paid_cc)||
  !Number.isSafeInteger(r.outstanding_cc)||r.planned_cc<0||r.paid_cc<0||r.paid_cc>r.planned_cc||r.outstanding_cc<0||r.reversed!==0))
  return fail('payroll_receipt_mismatch');
 for(const [id,claimId,planned] of sorted){const r=byId.get(id);if(!r||r.claim_id!==claimId||r.planned_cc!==planned)return fail('payroll_receipt_mismatch');}
 const txIds=new Set<string>(),business=new Set<string>();
 for(const r of receipts){if(!r.id||!r.business_key||!r.request_hash||!r.allocation_id||txIds.has(r.id)||business.has(r.business_key)||!byId.has(r.allocation_id))return fail('payroll_receipt_mismatch');txIds.add(r.id);business.add(r.business_key);}
 const plannedBaseCc=rows.reduce((n,r)=>n+r.planned_cc,0),paidBaseCc=rows.reduce((n,r)=>n+r.paid_cc,0),
  outstandingBaseCc=rows.reduce((n,r)=>n+r.outstanding_cc,0),pendingBaseCc=plannedBaseCc-paidBaseCc,
  arrearsBaseCc=outstandingBaseCc-pendingBaseCc,dueBaseCc=paidBaseCc+outstandingBaseCc;
 if(![plannedBaseCc,paidBaseCc,outstandingBaseCc,pendingBaseCc,arrearsBaseCc,dueBaseCc].every(Number.isSafeInteger)||
  arrearsBaseCc<0||dueBaseCc!==paidBaseCc+arrearsBaseCc+pendingBaseCc)return fail('payroll_total_invalid');
 const receiptHash=await canonicalHash(payrollCompletionV1({runId,seal,plannedCc:plannedBaseCc,paidCc:paidBaseCc,arrearsCc:arrearsBaseCc,
  receipts:[...receipts].sort((a,b)=>a.business_key<b.business_key?-1:a.business_key>b.business_key?1:0)}));
 if(completed!==undefined&&completed!==null&&(completed!==receiptHash||pendingBaseCc!==0))return fail('payroll_completion_mismatch');
 return {plannedBaseCc,paidBaseCc,arrearsBaseCc,pendingBaseCc,dueBaseCc,outstandingBaseCc,receiptHash,
  status:pendingBaseCc===0&&completed!==undefined&&completed!==null?'complete' as const:'pending' as const};
}


/** Durable source seal proposed for the next approved additive migration.
 * The snapshot is canonical and independent of mutable world_state after
 * payday. This planner returns, but deliberately does not append, the SQL
 * statement while 0062 admission remains HOLD. */
export type OrderedPayrollSourceSeal={
 runId:string;generation:string;season:number;day:28|56;worldRevision:number;watermark:number;
 policyVersion:string;sourceHash:string;evidenceDigest:string;claimDigest:string;
};
export async function buildOrderedPayrollSourceSeal(input:OrderedPayrollSourceSeal){
 const {runId,generation,season,day,worldRevision,watermark,policyVersion,sourceHash,evidenceDigest,claimDigest}=input;
 if(!runId||!generation||!Number.isSafeInteger(season)||season<1||![28,56].includes(day)||
  !Number.isSafeInteger(worldRevision)||worldRevision<0||!Number.isSafeInteger(watermark)||watermark<0||
  !policyVersion||![sourceHash,evidenceDigest,claimDigest].every(x=>/^[a-f0-9]{64}$/.test(x)))
  return fail('payroll_source_seal_invalid');
 const snapshot={schema:'ordered-payroll-source-seal-v1',run:{id:runId,generation,season,day,worldRevision,policyVersion},
  watermark,sourceHash,evidenceDigest,claimDigest};
 const snapshotJson=JSON.stringify(snapshot),digest=await canonicalHash(snapshot);
 return {snapshot,snapshotJson,digest,
  insertStatement:`INSERT INTO pc_payroll_source_seals(run_id,generation,season,day,world_revision,operation_watermark,policy_version,source_hash,evidence_digest,claim_digest,snapshot_json,snapshot_digest)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
  insertValues:[runId,generation,season,day,worldRevision,watermark,policyVersion,sourceHash,evidenceDigest,claimDigest,snapshotJson,digest] as const};
}
export async function verifyOrderedPayrollSourceSeal(row:{run_id:string;generation:string;season:number;day:number;world_revision:number;operation_watermark:number;policy_version:string;source_hash:string;evidence_digest:string;claim_digest:string;snapshot_json:string;snapshot_digest:string},expectedRunId:string){
 const parsed:unknown=JSON.parse(row.snapshot_json);
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return fail('payroll_source_seal_invalid');
 const p=parsed as Record<string,unknown>;
 const required={schema:'ordered-payroll-source-seal-v1',run:{id:row.run_id,generation:row.generation,season:row.season,day:row.day,worldRevision:row.world_revision,policyVersion:row.policy_version},
  watermark:row.operation_watermark,sourceHash:row.source_hash,evidenceDigest:row.evidence_digest,claimDigest:row.claim_digest};
 if(row.run_id!==expectedRunId||JSON.stringify(p)!==JSON.stringify(required)||await canonicalHash(required)!==row.snapshot_digest)
  return fail('payroll_source_seal_invalid');
 return {snapshot:required,digest:row.snapshot_digest};
}


/** Load an already sealed source and claim snapshot for stable same-payday
 * resume. No current world/player projection is used to re-price old claims.
 * Exact row and claim snapshots are retained as guards for every later batch. */
export async function prepareOrderedPayrollStoredSeal(db:Database,run:PayrollSealRun){
 const row=await db.prepare('SELECT * FROM pc_payroll_source_seals WHERE run_id=?').bind(run.id).first<{
  run_id:string;generation:string;season:number;day:number;world_revision:number;operation_watermark:number;
  policy_version:string;source_hash:string;evidence_digest:string;claim_digest:string;snapshot_json:string;snapshot_digest:string
 }>();
 if(!row)return fail('payroll_source_seal_missing');
 const verified=await verifyOrderedPayrollSourceSeal(row,run.id);
 if(row.generation!==run.generation||row.season!==run.season||row.day!==run.day||
  row.world_revision!==run.world_revision||row.policy_version!==run.policy_version||row.source_hash!==run.source_hash)
  return fail('payroll_source_seal_invalid');
 const sql=`SELECT COALESCE(json_group_array(json_array(id,run_id,contract_id,mandate_id,recipient_id,from_tick,to_tick,annual_salary_cc,due_cc)),'[]') AS snapshot
  FROM (SELECT * FROM payroll_claims WHERE run_id=? ORDER BY id)`;
 const saved=await db.prepare(sql).bind(run.id).first<{snapshot:string}>();
 if(!saved||typeof saved.snapshot!=='string'||saved.snapshot.length>500000)return fail('payroll_source_claims_invalid');
 const claimRows:unknown=JSON.parse(saved.snapshot);
 if(!Array.isArray(claimRows)||claimRows.some((x)=>!Array.isArray(x)||x.length!==9||
  typeof x[0]!=='string'||x[1]!==run.id||!Number.isSafeInteger(x[2])||
  !(x[3]===null||Number.isSafeInteger(x[3]))||typeof x[4]!=='string'||
  !Number.isSafeInteger(x[5])||!Number.isSafeInteger(x[6])||x[6]<=x[5]||
  !Number.isSafeInteger(x[7])||x[7]<=0||!Number.isSafeInteger(x[8])||x[8]<=0))
  return fail('payroll_source_claims_invalid');
 const claimDigest=await canonicalHash(claimRows);
 if(claimDigest!==row.claim_digest)return fail('payroll_source_claims_invalid');
 const sourceSealSql='SELECT 1 FROM pc_payroll_source_seals WHERE run_id=? AND generation=? AND season=? AND day=? AND world_revision=? AND operation_watermark=? AND policy_version=? AND source_hash=? AND evidence_digest=? AND claim_digest=? AND snapshot_json=? AND snapshot_digest=?';
 const claimGuardSql=`SELECT 1 FROM (${sql}) WHERE snapshot=?`;
 const runGuardSql='SELECT 1 FROM payroll_runs WHERE id=? AND generation=? AND season=? AND day=? AND club_key=? AND world_revision=? AND policy_version=? AND source_hash=?';
 const guards=[
  economicAssert(db,runGuardSql,[run.id,run.generation,run.season,run.day,run.club_key,run.world_revision,run.policy_version,run.source_hash]),
  economicAssert(db,sourceSealSql,[row.run_id,row.generation,row.season,row.day,row.world_revision,row.operation_watermark,row.policy_version,row.source_hash,row.evidence_digest,row.claim_digest,row.snapshot_json,row.snapshot_digest]),
  economicAssert(db,claimGuardSql,[run.id,saved.snapshot])
 ];
 return {row,verified,claimRows:claimRows as unknown[][],claimSnapshot:saved.snapshot,claimDigest,guards};
}
