/** Internal exit plans and authenticated financial command. NEVER commit these effects separately from the required
 * ledger, payday, invitation/Inbox and (for acquisition) custody fulfillment.
 * This module does not grant custody or authorize a commercial transaction. */
import {ApiError} from './errors.ts';
import {hashText} from './auth.ts';
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {readClubAuthority,clubSessionGuard,type ClubSessionIdentity} from './club-role-authority.ts';
import {authorizeCoachExit,type CoachExit} from './club-coach-exit-policy.ts';
import {prepareTerminationEvidence,prepareTerminationPosting} from './club-coach-termination-plans.ts';
import {economicReconciliationGuard,postFreshCoachSettlement} from './economic-ledger.ts';
import type {coachJournalDraft} from './club-coach-posting-policy.ts';
import type {WorldV1} from './types.ts';
import type {InvitationEvidence} from './club-coach-invitation-policy.ts';
import {coachContractInboxStatements,coachInvitationCancelledInboxStatements} from './inbox.ts';
type Term={id:string;club_key:string;coach_id:string;generation:string;version:number;annual_salary_base:number;start_season:number;start_day:number;first_payday_tick:number;end_season:number;signed_at:number};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields='id,club_key,coach_id,generation,version,annual_salary_base,start_season,start_day,first_payday_tick,end_season,signed_at';
const keys=fields.split(',') as (keyof Term)[];
const stale=()=>new ApiError(409,'stale_coach_contract');

type FinancialExit='resigned'|'dismissed';
/** Immutable end-state proof: a matching exit event alone is not a successful
 * request. Require the exact verified settlement and its actual closure. */
function financialExitProof(db:Database,eventId:string,contractId:string,action:FinancialExit,actorId:string,expectedVersion:number){
 return db.prepare(`SELECT v.id AS receiptId,v.transaction_id AS transactionId,r.amount_base AS amountBase
 FROM club_coach_verified_terminations v
 JOIN club_coach_settlements r ON r.id=v.id
 JOIN club_coach_events e ON e.id=v.event_id
 JOIN club_coach_exit_obligations o ON o.receipt_id=v.id AND o.contract_id=v.contract_id
 JOIN club_coach_contracts c ON c.id=o.contract_id AND c.closed_at=o.closed_at AND c.close_reason=o.close_reason
 WHERE v.id=? AND v.event_id=? AND v.contract_id=? AND e.kind=? AND e.actor_id=?
 AND json_extract(e.payload_json,'$.contractVersion')=? AND c.version=?
 AND c.close_reason=e.kind AND c.closed_at=e.occurred_at
 AND (r.amount_base=0 OR EXISTS(SELECT 1 FROM club_coach_journal_obligations j
 WHERE j.receipt_id=v.id AND j.transaction_id=v.transaction_id))`)
 .bind('coach-termination:'+contractId,eventId,contractId,action,actorId,expectedVersion,expectedVersion+1);
}
/** Internal fresh-only financial closure composer. Not an HTTP command or a
 * commercial custody fulfillment. The caller must supply the prepared exact
 * authorization, cutoff and balance guards and all domain side effects,
 * including pending-invitation cleanup and notices, in the same batch.
 * A subsequent command must not expose this before those effects are wired. */
export async function commitCoachFinancialExit(db:Database,input:{
 action:FinancialExit;contractId:string;eventId:string;actorId:string;expectedVersion:number;
 access:readonly Statement[];preconditions:readonly Statement[];
 beforePosting:readonly Statement[];afterPosting:readonly Statement[];
 posting:(ReturnType<typeof coachJournalDraft>&{configVersion:string})|null;
},now:number){
 const {action,contractId,eventId,actorId,expectedVersion,posting}=input;
 if(!['resigned','dismissed'].includes(action)||!uuid.test(contractId)||!actorId||!eventId||
 !Number.isSafeInteger(expectedVersion)||expectedVersion<1||!Number.isSafeInteger(expectedVersion+1)||
 !Number.isSafeInteger(now)||now<=0||!input.access.length||!input.preconditions.length||
 !input.beforePosting.length||!input.afterPosting.length)throw stale();
 if(posting&&(posting.contractId!==contractId||posting.eventId!==eventId||
 posting.purpose!==(action==='resigned'?'COACH_RESIGNATION':'COACH_DISMISSAL')))throw stale();
 const proofSql=`SELECT 1 FROM club_coach_verified_terminations v
 JOIN club_coach_settlements r ON r.id=v.id
 JOIN club_coach_events e ON e.id=v.event_id
 JOIN club_coach_exit_obligations o ON o.receipt_id=v.id AND o.contract_id=v.contract_id
 JOIN club_coach_contracts c ON c.id=o.contract_id AND c.closed_at=o.closed_at AND c.close_reason=o.close_reason
 WHERE v.id=? AND v.event_id=? AND v.contract_id=? AND e.kind=? AND e.actor_id=?
 AND json_extract(e.payload_json,'$.contractVersion')=? AND c.version=?
 AND c.close_reason=e.kind AND c.closed_at=e.occurred_at AND c.closed_at=?
 AND r.amount_base=? AND (r.transaction_id IS NULL)=?
 AND (r.amount_base=0 OR EXISTS(SELECT 1 FROM club_coach_journal_obligations j
 WHERE j.receipt_id=v.id AND j.transaction_id=v.transaction_id))`;
 const proof=abortUnless(db,proofSql,['coach-termination:'+contractId,eventId,contractId,action,actorId,
  expectedVersion,expectedVersion+1,now,posting?.amountBase??0,posting===null?1:0]);
 const effects=[...input.afterPosting,proof,economicReconciliationGuard(db)];
 if(posting)return postFreshCoachSettlement(db,posting,{actorId,configVersion:posting.configVersion},
  {access:input.access,preconditions:input.preconditions,beforePosting:input.beforePosting,afterPosting:effects},now);
 await db.batch([...input.access,...input.preconditions,...input.beforePosting,...effects]);
 return {transactionId:null,receiptId:'coach-termination:'+contractId};
}


/** A closed incumbent invalidates outstanding proposals for that club.
 * Guard the exact pending snapshot (including absence); expiry takes priority.
 * These effects are only for a financial exit, never acceptance/replacement. */
export async function prepareFinancialExitNotices(db:Database,input:{
 clubKey:string;contractId:string;eventId:string;actorId:string;action:FinancialExit;
 world:Pick<WorldV1,'generation'|'seasonNumber'|'day'>;now:number;
}){
 const {clubKey,contractId,eventId,actorId,action,world,now}=input;
 const pendingFields='id,club_key,inviter_id,candidate_id,license_version,generation,kind,expected_contract_id,expected_contract_version,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at,status,resolved_at';
 const pendingKeys=pendingFields.split(',') as (keyof InvitationEvidence)[];
 const pendingSql="SELECT "+pendingFields+" FROM club_coach_invitations WHERE club_key=? AND status='pending'";
 const pending=await db.prepare(pendingSql).bind(clubKey).first<InvitationEvidence>();
 const guards:Statement[]=[],effects:Statement[]=[];
 if(pending){
  if(now<pending.created_at)throw stale();
  const status=now>=pending.expires_at?'expired':'cancelled';
  const terminalId='coach-invitation-terminal:'+pending.id;
  guards.push(abortUnless(db,'SELECT 1 FROM club_coach_invitations WHERE '+pendingKeys.map(k=>k+' IS ?').join(' AND '),pendingKeys.map(k=>pending[k])));
  effects.push(db.prepare("UPDATE club_coach_invitations SET status=?,resolved_at=? WHERE id=? AND status='pending'").bind(status,now,pending.id),
   db.prepare(`INSERT INTO club_coach_events
   (id,business_key,request_hash,club_key,contract_id,invitation_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
   VALUES(?,?,?,?,NULL,?,?,?,?,?,?,?,?)`).bind(terminalId,terminalId,await hashText(JSON.stringify([pending.id,status,eventId])),clubKey,
    pending.id,actorId,status,world.generation,world.seasonNumber,world.day,now,JSON.stringify({reason:status==='expired'?'timeout':'stale_authority',exitEventId:eventId})),
   ...coachInvitationCancelledInboxStatements(db,{id:terminalId,invitationId:pending.id,clubKey,now,status,recipients:[pending.inviter_id,pending.candidate_id]}));
 }else guards.push(abortUnless(db,'SELECT 1 WHERE NOT EXISTS('+pendingSql+')',[clubKey]));
 // The notices are not authority. Require a verified closed source first.
 effects.unshift(abortUnless(db,`SELECT 1 FROM club_coach_verified_terminations v
 JOIN club_coach_events e ON e.id=v.event_id JOIN club_coach_contracts c ON c.id=v.contract_id
 WHERE e.id=? AND c.id=? AND c.club_key=? AND e.kind=? AND e.actor_id=?
 AND e.occurred_at=? AND c.closed_at=e.occurred_at AND c.close_reason=e.kind`,
 [eventId,contractId,clubKey,action,actorId,now]));
 effects.push(...coachContractInboxStatements(db,contractId,clubKey,[{id:eventId,kind:action,occurredAt:now}],now),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS('+pendingSql+')',[clubKey]));
 return {guards,effects};
}


type ExitInput={contractId:string;expectedVersion:number;action:CoachExit;requestKey:string;confirmed:boolean};
function validateExitInput(input:ExitInput,now:number){
 if(!input||typeof input.contractId!=='string'||typeof input.requestKey!=='string'||
 !uuid.test(input.contractId)||!uuid.test(input.requestKey)||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<1||
 !Number.isSafeInteger(input.expectedVersion+1)||!Number.isSafeInteger(now)||now<=0||
 typeof input.confirmed!=='boolean'||!['resigned','dismissed','license_acquired'].includes(input.action))throw new ApiError(422,'invalid_coach_exit');
}
async function exitIdentity(actor:string,input:ExitInput){
 return {eventId:'coach-exit:'+await hashText(JSON.stringify([actor,input.requestKey.toLowerCase()])),
 hash:await hashText(JSON.stringify([input.contractId,input.expectedVersion,input.action,input.confirmed]))};
}
async function readExitReplay(db:Database,session:ClubSessionIdentity,input:ExitInput,now:number,eventId:string,hash:string){
 const actor=session.actor.id;
 const prior=await db.batch([clubSessionGuard(db,session,now),db.prepare('SELECT actor_id,request_hash,contract_id,kind FROM club_coach_events WHERE id=?').bind(eventId)]);
 if(prior[1].results.length){
  const row=prior[1].results[0];
  if(row.actor_id!==actor||row.request_hash!==hash||row.contract_id!==input.contractId||row.kind!==input.action)throw new ApiError(409,'coach_request_conflict');
  // Acquisition has no canonical coupled custody-fulfillment receipt yet.
  // Neither an isolated exit event nor a closed term proves a fulfilled
  // commercial right. Do not report replay success until #781 supplies
  // immutable, linked fulfillment evidence and its authenticated verifier.
  if(input.action==='license_acquired')throw new ApiError(409,'coach_termination_evidence_invalid');
  const evidence=await db.batch([clubSessionGuard(db,session,now),
   financialExitProof(db,eventId,input.contractId,input.action,actor,input.expectedVersion)]);
  if(evidence[1].results.length!==1)throw new ApiError(409,'coach_termination_evidence_invalid');
  return true;
 }
 return false;
}

export async function prepareCoachExit(db:Database,session:ClubSessionIdentity,input:ExitInput,now:number){
 validateExitInput(input,now);
 const actor=session.actor.id;
 const {eventId,hash}=await exitIdentity(actor,input);
 if(await readExitReplay(db,session,input,now,eventId,hash))return {replay:true,eventId} as const;
 const term=await db.prepare('SELECT '+fields+' FROM club_coach_contracts WHERE id=? AND closed_at IS NULL').bind(input.contractId).first<Term>();
 if(!term||term.version!==input.expectedVersion)throw stale();
 const {world,row,authority,membership}=await readClubAuthority(db,term.club_key,now);
 if(row.contract_id!==term.id||row.contract_version!==term.version||row.coach_account!==term.coach_id||term.generation!==world.generation||now<term.signed_at)throw stale();
 const policy=authorizeCoachExit({action:input.action,actorId:actor,coachId:term.coach_id,presidentId:authority.presidentAccount,confirmed:input.confirmed});
 const guards:Statement[]=[clubSessionGuard(db,session,now),...membership,
 abortUnless(db,'SELECT 1 FROM club_coach_contracts WHERE closed_at IS NULL AND '+keys.map(k=>k+' IS ?').join(' AND '),keys.map(k=>term[k])),
 abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM club_coach_events WHERE id=?)',[eventId])];
 if(input.action==='dismissed')guards.push(abortUnless(db,`SELECT 1 FROM club_license_state l JOIN player_accounts a ON a.id=l.account_id
 WHERE l.club_key=? AND l.account_id=? AND l.version=? AND a.status='active' AND a.email_verified_at IS NOT NULL`,[term.club_key,actor,row.license_version]));
 if(input.action==='license_acquired'){
  // Future fulfillment must use these exact expected custody values and the
  // same buyer/session/contract; a stale offer may not close a different term.
  guards.push(abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM club_license_state WHERE account_id=?)
   AND COALESCE((SELECT version FROM club_license_state WHERE club_key=?),0)=?
   AND (SELECT account_id FROM club_license_state WHERE club_key=?) IS ?`,[actor,term.club_key,row.license_version??0,term.club_key,row.license_account]));
 }
 const evidence=await prepareTerminationEvidence(db,world,term);
 guards.push(...evidence.guards);
 const amountBase=input.action==='resigned'?evidence.amounts.resignationBase:input.action==='dismissed'?evidence.amounts.dismissalBase:0;
 const settlement=policy.requiresSettlement?await prepareTerminationPosting(db,world,term,eventId,input.action==='resigned'?'resignation':'dismissal',amountBase,now):null;
 if(settlement)guards.push(...settlement.guards);
 const beforePosting=[
  db.prepare(`INSERT INTO club_coach_events
   (id,business_key,request_hash,club_key,contract_id,invitation_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
   VALUES(?,?,?,?,?,NULL,?,?,?,?,?,?,?)`).bind(eventId,eventId,hash,term.club_key,term.id,actor,input.action,world.generation,world.seasonNumber,world.day,now,JSON.stringify({contractVersion:term.version,amountBase,nextUnsettledTick:evidence.amounts.nextUnsettledTick,paydayCutoff:evidence.cutoff}))
 ];
 const afterPosting=[
  ...(settlement?.receiptEffects??[]),
  db.prepare('UPDATE club_coach_contracts SET version=version+1,closed_at=?,close_reason=? WHERE id=? AND version=? AND closed_at IS NULL').bind(now,policy.reason,term.id,term.version)
 ];
 if(input.action!=='license_acquired'){
  const notices=await prepareFinancialExitNotices(db,{clubKey:term.club_key,contractId:term.id,eventId,actorId:actor,action:input.action,world,now});
  guards.push(...notices.guards);
  afterPosting.push(...notices.effects);
 }
 // Positive postings must be inserted between the event and receipt. Do not
 // expose a combined effects array to an unwired financial caller.
 return {replay:false,eventId,world,term,guards,beforePosting,afterPosting,requiresSettlement:policy.requiresSettlement,
  resignationPenaltyBase:input.action==='resigned'?amountBase:null,
  dismissalBase:input.action==='dismissed'?amountBase:null,posting:settlement?.posting??null,requiresCustodyFulfillment:input.action==='license_acquired',
  expectedLicenseVersion:row.license_version??0,expectedLicenseAccount:row.license_account} as const;
}

/** Trusted application command. An eventual HTTP adapter must first enforce
 * Origin, submitted CSRF, session authentication and explicit request parsing.
 * The command accepts no arbitrary statements or amount from the caller.
 * Acquisition remains outside this adapter. No public route calls it yet. */
export async function executeCoachFinancialExit(db:Database,session:ClubSessionIdentity,input:Omit<ExitInput,'action'>&{action:FinancialExit},now:number){
 validateExitInput(input,now);
 if(!['resigned','dismissed'].includes(input.action))throw new ApiError(422,'invalid_coach_exit');
 const result={contractId:input.contractId,kind:input.action,version:input.expectedVersion+1};
 const {eventId,hash}=await exitIdentity(session.actor.id,input);
 try{
  const plan=await prepareCoachExit(db,session,input,now);
  if(plan.replay)return result;
  if(!plan.requiresSettlement||plan.requiresCustodyFulfillment)throw stale();
  await commitCoachFinancialExit(db,{action:input.action,contractId:plan.term.id,eventId:plan.eventId,
   actorId:session.actor.id,expectedVersion:plan.term.version,access:[clubSessionGuard(db,session,now)],
   preconditions:plan.guards,beforePosting:plan.beforePosting,afterPosting:plan.afterPosting,posting:plan.posting},now);
  return result;
 }catch(error){
  // A concurrent identical request or a lost commit response may have
  // completed already. Reauthenticate and verify the exact immutable source;
  // never rerun the writer or infer success from a closed contract alone.
  if(await readExitReplay(db,session,input,now,eventId,hash))return result;
  throw error;
 }
}
