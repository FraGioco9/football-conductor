/** #1039: population-only reset. Existing SQL integrity guards remain authoritative. */
import type {Database,Statement} from './database.ts';
import {ApiError} from './errors.ts';

/** Read-only readiness for the same deletion command, never apply migrations here. */
export async function playerResetSchemaBlockers(db:Database):Promise<string[]>{
 const names=(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('player_reset_permit','player_signed_contracts','player_agent_mandates')").all<{name:string}>()).results.map(row=>row.name);
 const blockers:string[]=[];
 if(!names.includes('player_reset_permit'))blockers.push('player_reset_migration_0065_missing');
 if(!names.includes('player_signed_contracts')||!names.includes('player_agent_mandates'))blockers.push('player_reset_contract_schema_missing');
 return blockers;
}

export async function resetPlayers(db:Database,access:readonly Statement[]){
 if(!access.length)throw new ApiError(403,'permission_denied');
 // D1 batch is atomic: protected history or an unexpected FK rolls back all deletes.
 // Do not reset the numeric ID sequence or touch sporting/financial state.
 const tables=[
  'progression_daily_reconciliation_evidence','progression_daily_manifest',
  'player_training_applied_sessions','player_attribute_progression_history',
  'player_progression_event_receipts','player_progression_baselines',
  'player_attribute_xp_state','player_progression_state','player_career_milestones',
  'player_signed_contracts','player_agent_mandates','generated_players'
 ] as const;
 try{
  await db.batch([...access,db.prepare('INSERT INTO player_reset_permit(id) VALUES(1)'),...tables.map(table=>db.prepare('DELETE FROM '+table)),db.prepare('DELETE FROM player_reset_permit WHERE id=1')]);
 }catch(error){
  if(error instanceof ApiError)throw error;
  throw new ApiError(409,'player_reset_blocked');
 }
}
