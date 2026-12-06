/** #780 revision backfill and reconciliation gate. Trusted internal audit
 * only, never player HTTP. No repairs, freeze, DDL or operations performed.
 * Exact equality is required for certified canonical writer history. */
import type {Database,Statement} from './database.ts';
import {ApiError} from './errors.ts';
const unavailable=()=>new ApiError(503,'private_finance_unavailable');
const count=(v:unknown):number=>{
 if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)throw unavailable();
 return v;
};
/** The caller must supply independently authenticated, replay-safe operator
 * authority guards. Like other ledger audits, this is a single guarded
 * primary batch, not a cursor or a global snapshot claim. */
export async function auditEconomicAccountRevisions(db:Database,access:readonly Statement[]){
 if(!access.length)throw unavailable();
 try{
  const result=await db.batch([...access,db.prepare(`WITH expected AS (
   SELECT a.id,(SELECT COUNT(*) FROM economic_entries e WHERE e.account_id=a.id)+
    (SELECT COUNT(*) FROM economic_holds h WHERE h.account_id=a.id)+
    (SELECT COUNT(*) FROM economic_holds h JOIN economic_hold_releases r ON r.hold_id=h.id WHERE h.account_id=a.id) AS revision
   FROM economic_accounts a
  ) SELECT COUNT(*) AS accounts,
   COALESCE(SUM(CASE WHEN r.account_id IS NULL THEN 1 ELSE 0 END),0) AS missing,
   COALESCE(SUM(CASE WHEN r.account_id IS NOT NULL AND (typeof(r.revision)<>'integer' OR r.revision<>e.revision) THEN 1 ELSE 0 END),0) AS mismatched,
   (SELECT COUNT(*) FROM economic_account_revisions r LEFT JOIN economic_accounts a ON a.id=r.account_id WHERE a.id IS NULL) AS orphaned
   FROM expected e LEFT JOIN economic_account_revisions r ON r.account_id=e.id`)]);
  const rows=result[result.length-1]?.results;
  if(result.length!==access.length+1||rows?.length!==1)throw unavailable();
  const r=rows[0],accounts=count(r.accounts),missing=count(r.missing),mismatched=count(r.mismatched),orphaned=count(r.orphaned);
  return {ok:missing===0&&mismatched===0&&orphaned===0,accounts,missing,mismatched,orphaned};
 }catch{throw unavailable()}
}
