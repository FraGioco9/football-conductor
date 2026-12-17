/** #788 RESET-02: disposable, pre-activation AI test terms only.
 * Reuse the certified 0065 transaction-local permit; do not delete mandates,
 * players, finance, signing receipts, or alter the world clock/ID sequences.
 */
import type {Database} from './database.ts';
import type {AdminSession} from './auth.ts';
import {ApiError} from './errors.ts';
import {abortUnless,sessionGuard} from './command-guards.ts';
import {previewAdminReset} from './admin-inspection.ts';
import {playerResetSchemaBlockers} from './reset-players-command.ts';

// Known SQL FK (payroll claims) and logical dependencies (opening journal,
// signature replay, progression manifests) must not survive as stale evidence.
const evidenceTables=['opening_world_runs','economic_control','economic_transactions','economic_holds','economic_hold_releases',
 'payroll_runs','payroll_claims','payroll_allocations','payroll_run_milestones','payroll_payment_receipts',
 'seasons','season_archives','season_archive_summaries','match_lineup_result_receipts','season_lineup_day_outcomes',
 'progression_daily_events','progression_daily_manifest','player_progression_event_receipts','player_training_applied_sessions'] as const;
const stateSql=`SELECT generation,revision,
 (SELECT COUNT(*) FROM player_signed_contracts) AS contracts,
 (SELECT json_group_array(id) FROM (SELECT id FROM player_signed_contracts ORDER BY id)) AS ids,
 COALESCE((SELECT seq FROM sqlite_sequence WHERE name='player_signed_contracts'),0) AS highWater,
 CASE
 WHEN season_number<>0 OR day<>0 OR phase<>'unstarted' THEN 'contract_reset_world'
 WHEN EXISTS(SELECT 1 FROM player_reset_permit) OR EXISTS(SELECT 1 FROM world_reset_permits) THEN 'reset_in_progress'
 WHEN ${evidenceTables.map(t=>'EXISTS(SELECT 1 FROM '+t+')').join(' OR ')}
  OR EXISTS(SELECT 1 FROM economic_policy_versions WHERE json_extract(rules_json,'$.genesisGeneration') IS NOT NULL)
  OR EXISTS(SELECT 1 FROM admin_operations WHERE command IN ('sign-initial-ai-contract-v1','sign-opening-slot-v1') OR json_type(outcome_json,'$.contract')='object')
  THEN 'contract_reset_evidence'
 WHEN EXISTS(SELECT 1 FROM player_signed_contracts c WHERE c.world_generation<>world_state.generation
  OR c.start_tick<>0 OR c.closed_tick IS NOT NULL OR c.signed_mandate_id IS NOT NULL
  OR c.signing_key LIKE 'initial:%'
  OR EXISTS(SELECT 1 FROM player_agent_mandates m WHERE m.player_id=c.player_id)
  OR EXISTS(SELECT 1 FROM club_license_state l WHERE l.club_key=c.club_key AND l.account_id IS NOT NULL))
  THEN 'contract_history_protected'
 ELSE NULL END AS blocker FROM world_state WHERE id=1`;
interface ResetState{generation:string;revision:number;contracts:number;ids:string;highWater:number;blocker:string|null}
function readGuard(db:Database,session:AdminSession){
 if(!session.unified)throw new ApiError(403,'permission_denied');
 return abortUnless(db,"SELECT 1 FROM account_permissions WHERE account_id=? AND permission='admin.world.read'",[session.unified.playerId]);
}
async function inspect(db:Database){
 const schema=await playerResetSchemaBlockers(db);
 if(schema.length)throw new ApiError(409,schema[0]);
 const state=await db.prepare(stateSql).first<ResetState>();
 if(!state||!Number.isSafeInteger(state.revision)||!Number.isSafeInteger(state.contracts)||!Number.isSafeInteger(state.highWater)||typeof state.ids!=='string'||state.ids.length>64000)throw new ApiError(503,'contract_reset_unavailable');
 return state;
}
async function sign(session:AdminSession,state:ResetState,expiresAt:number){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(session.digest),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 // Terms are immutable except closure (blocked above). All normal inserts use
 // monotonically increasing IDs and signed operations; the permit only allows
 // atomic whole-table deletion. Ordered IDs + count + high-water + world CAS bind this set.
 const payload=JSON.stringify(['reset-contracts-v1',state.generation,state.revision,state.contracts,state.ids,state.highWater,expiresAt]);
 const bytes=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function prepareContractsReset(db:Database,session:AdminSession,now:number,base:Awaited<ReturnType<typeof previewAdminReset>>){
 const state=await inspect(db);
 if(state.generation!==base.world.generation||state.revision!==base.world.revision||state.contracts!==base.counts.player_signed_contracts)
  return {...base,blockers:['stale_reset_preview']};
 if(state.blocker)return {...base,blockers:[state.blocker]};
 // This preview grants only an exact, short-lived, session-bound delete.
 const expiresAt=now+300;
 return {...base,blockers:[],executable:true,confirmation:'RESET CONTRACTS',expiresAt,previewToken:await sign(session,state,expiresAt)};
}
export async function executeContractsReset(db:Database,session:AdminSession,input:unknown,now:number){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!=='confirmation,expectedGeneration,expectedRevision,expiresAt,previewToken')
  throw new ApiError(422,'reset_confirmation_required');
 const v=input as {confirmation:unknown;expectedGeneration:unknown;expectedRevision:unknown;expiresAt:number;previewToken:unknown};
 if(v.confirmation!=='RESET CONTRACTS'||typeof v.previewToken!=='string'||!Number.isSafeInteger(v.expiresAt)||v.expiresAt<now||v.expiresAt>now+300)
  throw new ApiError(409,'stale_reset_preview');
 if(!session.unified||!await db.prepare("SELECT 1 FROM account_permissions WHERE account_id=? AND permission='admin.world.read'").bind(session.unified.playerId).first())
  throw new ApiError(403,'permission_denied');
 const state=await inspect(db);
 if(state.blocker)throw new ApiError(409,state.blocker);
 if(v.expectedGeneration!==state.generation||v.expectedRevision!==state.revision||v.previewToken!==await sign(session,state,v.expiresAt))
  throw new ApiError(409,'stale_reset_preview');
 try{
  await db.batch([sessionGuard(db,session,now),readGuard(db,session),
   abortUnless(db,'SELECT 1 FROM ('+stateSql+') WHERE blocker IS NULL AND generation=? AND revision=? AND contracts=? AND ids=? AND highWater=?',
    [state.generation,state.revision,state.contracts,state.ids,state.highWater]),
   db.prepare('INSERT INTO player_reset_permit(id) VALUES(1)'),
   db.prepare('DELETE FROM player_signed_contracts'),
   db.prepare('DELETE FROM player_reset_permit WHERE id=1')]);
 }catch(error){
  if(error instanceof ApiError)throw error;
  throw new ApiError(409,'contract_reset_blocked');
 }
 return {reset:true,deletedContracts:state.contracts};
}
