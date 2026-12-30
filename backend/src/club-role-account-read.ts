/** #855 private Account projection. All contract/invitation rows are
 * constrained to the authenticated party; no email, account ID or wallet. */
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {abortUnless} from './atomic-guard.ts';
import {readAccountClubAuthority,readClubAuthority,exactEvidenceGuard,clubSessionGuard,type ClubSessionIdentity} from './club-role-authority.ts';
import {capabilitiesFor} from './club-role-policy.ts';
type Contract={id:string;version:number;annual_salary_base:number;start_season:number;end_season:number;auto_renew:number;renewal_disabled_at:number|null};
type Offer={id:string;candidate_username:string|null;initial_seasons:number;annual_salary_base:number;auto_renew:number;expires_at:number;license_version:number;generation:string;expected_contract_id:string|null;expected_contract_version:number|null};
const fail=()=>new ApiError(503,'club_role_authority_unavailable');
export async function readClubRoleAccount(db:Database,session:ClubSessionIdentity,now:number){
 const actor=session.actor.id;
 const projection=await readAccountClubAuthority(db,actor,now);
 if(projection.clubKey===null){
  const read=await db.batch([clubSessionGuard(db,session,now),abortUnless(db,`SELECT 1 WHERE
   NOT EXISTS(SELECT 1 FROM club_license_state WHERE account_id=?)
   AND NOT EXISTS(SELECT 1 FROM club_coach_contracts WHERE coach_id=? AND closed_at IS NULL)`,[actor,actor])]);
  return {authority:projection,contract:null,outgoingInvitation:null,canInvite:false};
 }
 const clubKey=projection.clubKey;
 const {authority,world,row,membership}=await readClubAuthority(db,clubKey,now);
 const formalPresident=authority.formalPresident===actor,formalCoach=authority.formalCoach===actor;
 if(!formalPresident&&!formalCoach)throw fail();
 const effectivePresident=authority.presidentAccount===actor,effectiveCoach=authority.coachAccount===actor;
 const resolved={clubKey,formalPresident,formalCoach,effectivePresident,effectiveCoach,coachStatus:formalCoach?authority.coachStatus:null,capabilities:capabilitiesFor(authority,actor)};
 const guards=[clubSessionGuard(db,session,now),...membership,exactEvidenceGuard(db,clubKey,row)];
 const results=await db.batch([...guards,
  db.prepare(`SELECT c.id,c.version,c.annual_salary_base,c.start_season,c.end_season,c.auto_renew,c.renewal_disabled_at
   FROM club_coach_contracts c WHERE c.club_key=? AND c.closed_at IS NULL AND (c.coach_id=? OR EXISTS(
   SELECT 1 FROM club_license_state l WHERE l.club_key=c.club_key AND l.account_id=?))`).bind(clubKey,actor,actor),
  db.prepare(`SELECT i.id,a.username AS candidate_username,i.initial_seasons,i.annual_salary_base,i.auto_renew,i.expires_at,i.license_version,
   i.generation,i.expected_contract_id,i.expected_contract_version FROM club_coach_invitations i
   LEFT JOIN player_accounts a ON a.id=i.candidate_id WHERE i.club_key=? AND i.inviter_id=? AND i.status='pending'`).bind(clubKey,actor)]);
 const contracts=results.at(-2)!.results as unknown as Contract[],offers=results.at(-1)!.results as unknown as Offer[];
 if(contracts.length>1||offers.length>1)throw fail();
 const c=contracts[0],i=offers[0];
 if((c?.id??null)!==row.contract_id||c&&c.version!==row.contract_version)throw fail();
 const liveOffer=!!i&&i.expires_at>now&&i.generation===world.generation&&i.license_version===row.license_version&&
  i.expected_contract_id===row.contract_id&&i.expected_contract_version===row.contract_version&&effectivePresident;
 const contract=c?{id:c.id,version:c.version,annualSalaryBase:c.annual_salary_base,startSeason:c.start_season,endSeason:c.end_season,
  autoRenew:c.auto_renew===1,renewalDisabledAt:c.renewal_disabled_at,
  canDisableRenewal:(formalCoach||effectivePresident)&&c.auto_renew===1&&c.renewal_disabled_at===null}:null;
 const outgoingInvitation=i?{id:i.id,candidateUsername:i.candidate_username,initialSeasons:i.initial_seasons,annualSalaryBase:i.annual_salary_base,
  autoRenew:i.auto_renew===1,expiresAt:i.expires_at,status:liveOffer?'pending':i.expires_at<=now?'expired':'stale',canCancel:liveOffer}:null;
 return {authority:resolved,contract,outgoingInvitation,canInvite:effectivePresident&&!liveOffer};
}
