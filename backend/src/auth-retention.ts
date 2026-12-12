import type {Database} from './database.ts';
export const AUTH_RETENTION_BATCH_LIMIT=64;
export async function pruneExpiredAuth(db:Database,now:number,limit=AUTH_RETENTION_BATCH_LIMIT){
 if(!Number.isSafeInteger(now)||now<=0||!Number.isSafeInteger(limit)||limit<1||limit>64)
  throw new RangeError('invalid_auth_retention_bounds');
 const session=(table:'admin_sessions'|'player_sessions',idle:number)=>db.prepare(
  `DELETE FROM ${table} WHERE (expires_at<=? OR last_seen_at<=?) AND token_digest IN (
   SELECT token_digest FROM ${table} WHERE expires_at<=? OR last_seen_at<=?
   ORDER BY expires_at,token_digest LIMIT ?)`).bind(now,now-idle,now,now-idle,limit);
 const throttle=(table:'auth_throttles'|'player_auth_throttles')=>db.prepare(
  `DELETE FROM ${table} WHERE expires_at<=? AND throttle_key IN (
   SELECT throttle_key FROM ${table} WHERE expires_at<=? ORDER BY expires_at,throttle_key LIMIT ?)`).bind(now,now,limit);
 const results=await db.batch([session('admin_sessions',1800),session('player_sessions',604800),throttle('auth_throttles'),throttle('player_auth_throttles')]);
 return {adminSessions:results[0].meta.changes,playerSessions:results[1].meta.changes,adminThrottles:results[2].meta.changes,playerThrottles:results[3].meta.changes};
}
