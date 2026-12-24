/** Shared public signed-term projection for #822/#823. SQL fragments are static and use aliases c and w. */
import {ApiError} from './errors.ts';
import {CONTRACT_POLICY} from './player-contract-policy.ts';
export const PUBLIC_EFFECTIVE_SALARY_SQL = `CASE WHEN w.season_number>=2 THEN COALESCE(
 (SELECT annual_salary_cc FROM player_contract_promotion_salary WHERE contract_id=c.id),c.annual_salary_cc)
 ELSE c.annual_salary_cc END`;
export const PUBLIC_EFFECTIVE_END_SQL = 'MIN(c.scheduled_end_tick,COALESCE(c.closed_tick,c.scheduled_end_tick))';
/** #1159: provisional opening terms store the salary as whole public CC, not base
 * units. Only this exact policy is read that way; signing, payroll and the ledger
 * never use this helper, and every other policy keeps the canonical base unit. */
export const PROVISIONAL_CC_POLICY='C1-genesis-provisional';
/** Salary in public CC for unit-consistent ordering across policies. */
export const PUBLIC_SALARY_CC_SQL=`(${PUBLIC_EFFECTIVE_SALARY_SQL})*CASE c.policy_version WHEN '${PROVISIONAL_CC_POLICY}' THEN 1 ELSE 1000 END`;
/** Name the unit in the key: the CC projection scales BaseCc and passes ProvisionalCc unchanged. */
export function publicSalaryFact<K extends string>(name:K,salary:number,policy:unknown){
 return (policy===PROVISIONAL_CC_POLICY?{[name+'ProvisionalCc']:salary}:{[name+'BaseCc']:salary}) as {[P in `${K}BaseCc`|`${K}ProvisionalCc`]?:number};
}
export function publicRosterContractFacts(startTick:unknown,endTick:unknown,salary:unknown,policy:unknown){
 if(typeof startTick!=='number'||!Number.isSafeInteger(startTick)||startTick<0||
  typeof endTick!=='number'||!Number.isSafeInteger(endTick)||endTick<=startTick||
  typeof salary!=='number'||!Number.isSafeInteger(salary)||salary<1||salary>1_000_000_000_000)
  throw new ApiError(503,'roster_unavailable');
 return {expiresSeason:Math.ceil(endTick/CONTRACT_POLICY.earningDays),...publicSalaryFact('currentSeasonalSalary',salary,policy)};
}
