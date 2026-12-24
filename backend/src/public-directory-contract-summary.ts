/** #931: optional public directory summary, using the same signed term
 * sources as Player Detail and Roster Contracts. No payroll
 * or internal recipient data crosses the public projection. */
import {ApiError} from './errors.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL} from './effective-player-contracts.mjs';
import {PUBLIC_EFFECTIVE_END_SQL,PUBLIC_EFFECTIVE_SALARY_SQL,PUBLIC_SALARY_CC_SQL,publicRosterContractFacts} from './public-signed-term-read.ts';

const tick='CASE WHEN w.season_number=0 THEN 0 ELSE (w.season_number-1)*56+MAX(w.day,1)-1 END';
const active="json_extract(g.payload_json,'$.career_status')='active'";
// The outer directory still owns the page, filters and authoritative affiliation.
// A future signed term follows the detail resolver but never changes clubKey.
export const DIRECTORY_CONTRACT_SUMMARY_JOIN=` LEFT JOIN (
 SELECT g.id AS player_id,c.id AS term_id,c.start_tick,
 ${PUBLIC_EFFECTIVE_END_SQL} AS end_tick,${PUBLIC_EFFECTIVE_SALARY_SQL} AS salary_raw,
 ${PUBLIC_SALARY_CC_SQL} AS salary_cc,c.policy_version,
 CASE WHEN c.id IS NULL THEN NULL WHEN w.season_number=0 OR w.day=0 OR c.start_tick>(${tick}) THEN 1 ELSE 0 END AS pending
 FROM generated_players g CROSS JOIN world_state w
 LEFT JOIN ${CURRENT_PLAYER_CONTRACTS_SQL} effective ON effective.player_id=g.id
 LEFT JOIN player_signed_contracts c ON c.id=COALESCE(effective.contract_id,(
  SELECT pending.id FROM player_signed_contracts pending WHERE pending.player_id=g.id
  AND pending.world_generation=w.generation AND pending.closed_tick IS NULL
  AND pending.start_tick>(${tick}) AND ${active}
 ))
 WHERE w.id=1
 ) summary ON summary.player_id=p.id`;
export const DIRECTORY_CONTRACT_SUMMARY_SELECT=',summary.player_id AS summary_player_id,summary.term_id AS summary_term_id,summary.start_tick AS summary_start_tick,summary.end_tick AS summary_end_tick,summary.salary_raw AS summary_salary_raw,summary.policy_version AS summary_policy_version,summary.pending AS summary_pending';
export const DIRECTORY_CONTRACT_SORTS=new Map<string,string>([
 ['expiresSeason','CASE WHEN summary.term_id IS NOT NULL THEN (summary.end_tick+55)/56 END'],
 ['currentSeasonalSalaryCc','summary.salary_cc']
]);
export interface DirectoryContractSummaryRow {
 summary_player_id:number;
 summary_term_id:number|null;
 summary_start_tick:number|null;
 summary_end_tick:number|null;
 summary_salary_raw:number|null;
 summary_policy_version:string|null;
 summary_pending:number|null;
}
export function projectDirectoryContractSummary(row:Partial<DirectoryContractSummaryRow>&{id:number},careerStatus:string|undefined){
 if(row.summary_player_id!==row.id)throw new ApiError(503,'players_unavailable');
 const empty={expiresSeason:null,currentSeasonalSalaryBaseCc:null};
 if(careerStatus==='retired')return {status:'retired' as const,...empty};
 if(careerStatus!=='active')return {status:'unavailable' as const,...empty};
 if(row.summary_term_id===null)return {status:'free_agent' as const,...empty};
 if(typeof row.summary_term_id!=='number'||!Number.isSafeInteger(row.summary_term_id)||row.summary_term_id<1||
  (row.summary_pending!==0&&row.summary_pending!==1))throw new ApiError(503,'players_unavailable');
 return {status:row.summary_pending===1?'signed_pending' as const:'under_contract' as const,
  ...publicRosterContractFacts(row.summary_start_tick,row.summary_end_tick,row.summary_salary_raw,row.summary_policy_version)};
}
