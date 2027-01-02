/** #855: canonical internal role reads and transaction-time capability proofs.
 * No HTTP route or domain writer is enabled by this checkpoint. */
import {ApiError} from './errors.ts';
import type {Database,Statement} from './database.ts';
import type {WorldV1} from './types.ts';
import {readWorld} from './world-repository.ts';
import {loadApprovedSnapshot} from './approved-season-one.ts';
import {loadSeasonSnapshotAuthority} from './season-snapshot-authority.ts';
import {abortUnless} from './atomic-guard.ts';
import {resolveClubAuthority,capabilitiesFor,type ClubCapability,type ClubRoleEvidence} from './club-role-policy.ts';

const unavailable=()=>new ApiError(503,'club_role_authority_unavailable');
const denied=()=>new ApiError(403,'club_role_forbidden');
const validKey=(key:string)=>typeof key==='string'&&/^[A-Z]{2,3}-[1-9][0-9]?$/.test(key);
const worldSql='SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND season_number=? AND day=? AND phase=?';
const worldArgs=(w:WorldV1)=>[w.generation,w.revision,w.seasonNumber,w.day,w.phase];

/** Season 0 uses only the approved opening membership; subsequent seasons use
 * the existing verified season authority, never the static 320-club catalogue. */
/** Same verified active-club authority for a bounded system cohort.
 * Do not substitute static catalogue membership or user-supplied club lists. */
export async function prepareActiveClubSetProof(db:Database,world:WorldV1){
 const source=world.seasonNumber===0
  ?{snapshot:await loadApprovedSnapshot(),guards:[]}
  :await loadSeasonSnapshotAuthority(db,world);
 const clubs=[...new Set(source.snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))].sort();
 if(clubs.some(k=>!validKey(k)))throw unavailable();
 return {clubs,guards:[abortUnless(db,worldSql,worldArgs(world)),...source.guards]};
}
export async function prepareActiveClubProof(db:Database,clubKey:string,world:WorldV1):Promise<Statement[]>{
 if(!validKey(clubKey))throw new ApiError(422,'invalid_club');
 const source=await prepareActiveClubSetProof(db,world);
 if(!source.clubs.includes(clubKey))throw denied();
 return source.guards;
}

const evidenceSql=`SELECT l.account_id AS license_account,l.version AS license_version,
 CASE WHEN p.status='active' AND p.email_verified_at IS NOT NULL THEN 1 ELSE 0 END AS president_eligible,
 c.coach_id AS coach_account,c.id AS contract_id,c.version AS contract_version,
 c.generation AS contract_generation,c.start_season,c.start_day,c.end_season,
 CASE WHEN a.status='active' AND a.email_verified_at IS NOT NULL THEN 1 ELSE 0 END AS coach_eligible,
 g.last_access_at AS coach_last_access,
 CASE WHEN EXISTS(SELECT 1 FROM club_coach_invitations i JOIN club_coach_contracts prior ON prior.id=i.expected_contract_id
 WHERE i.id=c.invitation_id AND i.kind='renewal' AND i.status='accepted' AND prior.close_reason='expired'
 AND prior.coach_id=c.coach_id AND prior.club_key=c.club_key AND prior.generation=c.generation
 AND prior.end_season+1=c.start_season AND prior.closed_at=c.signed_at) THEN 1 ELSE 0 END AS successor_ready
 FROM (SELECT ? AS club_key) k
 LEFT JOIN club_license_state l ON l.club_key=k.club_key
 LEFT JOIN player_accounts p ON p.id=l.account_id
 LEFT JOIN club_coach_contracts c ON c.club_key=k.club_key AND c.closed_at IS NULL
 LEFT JOIN player_accounts a ON a.id=c.coach_id
 LEFT JOIN account_game_activity g ON g.account_id=c.coach_id`;
const evidenceKeys=['license_account','license_version','president_eligible','coach_account','contract_id','contract_version',
 'contract_generation','start_season','start_day','end_season','coach_eligible','coach_last_access','successor_ready'] as const;
function evidenceFrom(rows:unknown[]):ClubRoleEvidence{
 if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||evidenceKeys.some(k=>!Object.hasOwn(rows[0] as object,k)))throw unavailable();
 return rows[0] as ClubRoleEvidence;
}
export const exactEvidenceGuard=(db:Database,clubKey:string,row:ClubRoleEvidence)=>
 abortUnless(db,'SELECT 1 FROM ('+evidenceSql+') e WHERE '+evidenceKeys.map(k=>'e.'+k+' IS ?').join(' AND '),
  [clubKey,...evidenceKeys.map(k=>row[k])]);

export async function readClubAuthority(db:Database,clubKey:string,now:number){
 const world=await readWorld(db),membership=await prepareActiveClubProof(db,clubKey,world);
 let row:ClubRoleEvidence;
 try{
  const result=await db.batch([...membership,db.prepare(evidenceSql).bind(clubKey)]);
  row=evidenceFrom(result[result.length-1].results);
 }catch{throw unavailable()}
 return {clubKey,world,authority:resolveClubAuthority(row,world,now),row,membership};
}

/** A private account projection; other accounts' opaque IDs never leave it.
 * Internal callers supply an already authenticated identity; session bootstrap
 * additionally pins the live session and reservation in its final read batch. */
export async function readAccountClubAuthority(db:Database,accountId:string,now:number,session?:ClubSessionIdentity){
 if(!accountId||session&&session.actor.id!==accountId)throw denied();
 const result=await db.prepare(`SELECT a.id AS account_id,l.club_key
 FROM player_accounts a LEFT JOIN (
 SELECT account_id,club_key FROM club_license_state WHERE account_id IS NOT NULL
 UNION ALL SELECT coach_id AS account_id,club_key FROM club_coach_contracts WHERE closed_at IS NULL
 ) l ON l.account_id=a.id WHERE a.id=? AND a.status='active' AND a.email_verified_at IS NOT NULL`).bind(accountId).all<{account_id:string;club_key:string|null}>();
 if(!result.results.length)throw denied();
 if(result.results.length!==1)throw unavailable();
 const clubKey=result.results[0].club_key;
 if(clubKey===null){
  // A concurrent license assignment or Coach acceptance must not turn a
  // stale absence into an authoritative no-role response.
  if(session)await db.batch([clubSessionGuard(db,session,now),abortUnless(db,`SELECT 1 WHERE
   NOT EXISTS(SELECT 1 FROM club_license_state WHERE account_id=?)
   AND NOT EXISTS(SELECT 1 FROM club_coach_contracts WHERE coach_id=? AND closed_at IS NULL)`,[accountId,accountId])]);
  return {clubKey:null,formalPresident:false,formalCoach:false,effectivePresident:false,effectiveCoach:false,coachStatus:null,capabilities:[]};
 }
 const {authority,row,membership}=await readClubAuthority(db,clubKey,now);
 // Revalidate the exact verified role evidence and credential in one D1 batch
 // immediately before returning a capability-bearing session projection.
 if(session)await db.batch([clubSessionGuard(db,session,now),...membership,exactEvidenceGuard(db,clubKey,row)]);
 const formalPresident=authority.formalPresident===accountId,formalCoach=authority.formalCoach===accountId;
 if(!formalPresident&&!formalCoach)throw unavailable();
 const effectivePresident=authority.presidentAccount===accountId,effectiveCoach=authority.coachAccount===accountId;
 return {clubKey,formalPresident,formalCoach,effectivePresident,effectiveCoach,
  coachStatus:formalCoach?authority.coachStatus:null,capabilities:capabilitiesFor(authority,accountId)};
}

export type ClubSessionIdentity={actor:{id:string};digest:string;csrfDigest:string};
/** HTTP must verify Origin and submitted CSRF token first. These statements
 * independently recheck the authenticated credential/CSRF binding and role
 * evidence inside the exact mutation batch, not merely before awaiting it. */
export function clubSessionGuard(db:Database,session:ClubSessionIdentity,now:number):Statement{
 return abortUnless(db,`SELECT 1 FROM player_sessions s JOIN player_accounts a ON a.id=s.account_id
 WHERE s.token_digest=? AND a.id=? AND s.csrf_digest=? AND a.status='active'
 AND a.email_verified_at IS NOT NULL AND s.credential_version=a.credential_version
 AND s.created_at>0 AND s.created_at<=? AND s.last_seen_at>=s.created_at AND s.last_seen_at<=?
 AND s.last_seen_at>? AND s.expires_at>? AND s.expires_at<=s.created_at+2592000`,
 [session.digest,session.actor.id,session.csrfDigest,now,now,now-604800,now]);
}
export async function prepareClubCapabilityGuard(db:Database,session:ClubSessionIdentity,clubKey:string,capability:ClubCapability,now:number){
 const proof=await readClubAuthority(db,clubKey,now);
 const capabilities=capabilitiesFor(proof.authority,session.actor.id);
 if(!capabilities.includes(capability))throw denied();
 return {world:proof.world,capabilities,licenseVersion:proof.row.license_version,guards:[clubSessionGuard(db,session,now),...proof.membership,
  exactEvidenceGuard(db,clubKey,proof.row)]};
}

/** Session bootstrap must distinguish unavailable authority from no role. */
export async function sessionClubAuthority(db:Database,session:ClubSessionIdentity,now:number){
 try{return {status:'available' as const,...await readAccountClubAuthority(db,session.actor.id,now,session)}}
 catch{return {status:'unavailable' as const,clubKey:null,capabilities:[]}}
}
