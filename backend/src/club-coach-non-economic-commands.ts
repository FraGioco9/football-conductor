/** Non-economic authenticated Coach commands. No grant, payment or appointment
 * execution here. An explicit interactive bootstrap POST is distinct from
 * session polling/heartbeat. All mutations and notices commit atomically. */
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {abortUnless} from './atomic-guard.ts';
import {prepareCoachActivityObservation} from './club-coach-activity-plans.ts';
import {prepareCoachRenewalOptOut} from './club-coach-renewal-opt-out.ts';
import {sessionClubAuthority,type ClubSessionIdentity} from './club-role-authority.ts';
import {coachContractInboxStatements} from './inbox.ts';
export {coachNonEconomicRoute} from './account-club-role-routes.mjs';
export async function recordInteractiveCoachAccess(db:Database,session:ClubSessionIdentity,now:number){
 const plan=await prepareCoachActivityObservation(db,session.actor.id,now,session);
 const notices=plan.contractId!==null&&plan.clubKey?coachContractInboxStatements(db,plan.contractId,plan.clubKey,plan.events,now):[];
 await db.batch([...plan.guards,...plan.effects,...notices]);
 return {clubAuthority:await sessionClubAuthority(db,session,now)};
}
export async function disableCoachRenewal(db:Database,session:ClubSessionIdentity,contractId:string,version:number,now:number){
 const plan=await prepareCoachRenewalOptOut(db,session,contractId,version,now);
 // Do not change contract terms/version while an immutable due seal awaits
 // settlement. Existing reduced or zero receipts remain valid.
 const cutoff=abortUnless(db,`SELECT 1 WHERE NOT EXISTS(
 SELECT 1 FROM club_coach_events e WHERE e.contract_id=? AND e.kind='payday_sealed'
 AND NOT EXISTS(SELECT 1 FROM club_coach_verified_paydays p WHERE p.event_id=e.id))`,[contractId]);
 await db.batch([...plan.guards,...(plan.effects.length?[cutoff]:[]),...plan.effects,
 ...coachContractInboxStatements(db,contractId,plan.clubKey,plan.events,now)]);
 return {disabledAt:plan.disabledAt};
}
