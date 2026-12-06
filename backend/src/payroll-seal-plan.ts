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
