/** #855 voluntary account deletion. Preserve historical opaque identities;
 * pending invitation cleanup and account removal belong to one batch. */
import type {Database,Statement} from './database.ts';
import {ApiError} from './errors.ts';
import {abortUnless} from './atomic-guard.ts';
import {readWorld} from './world-repository.ts';
import {hashText} from './auth.ts';
const rightsSql=`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM club_license_state WHERE account_id=?)
 AND NOT EXISTS(SELECT 1 FROM club_coach_contracts WHERE coach_id=? AND closed_at IS NULL)`;
type Offer=[string,string,string,string,number,number,string];
export async function prepareAccountRoleDeletion(db:Database,accountId:string,now:number){
 const args=[accountId,accountId];
 if(!Number.isSafeInteger(now)||now<=0)throw new ApiError(409,'account_changed');
 if(!await db.prepare(rightsSql).bind(...args).first())throw new ApiError(409,'account_active_roles');
 const world=await readWorld(db);
 const pending="status='pending' AND (inviter_id=? OR candidate_id=?)";
 const query=`SELECT COALESCE(json_group_array(json_array(id,club_key,inviter_id,candidate_id,created_at,expires_at,generation)),'[]') AS snapshot
 FROM (SELECT id,club_key,inviter_id,candidate_id,created_at,expires_at,generation FROM club_coach_invitations WHERE ${pending} ORDER BY id)`;
 const bytes=(await db.prepare(query).bind(accountId,accountId).first<{snapshot:string}>())?.snapshot;
 if(typeof bytes!=='string')throw new ApiError(409,'account_changed');
 const offers=JSON.parse(bytes) as Offer[];
 // One exact snapshot, one set-based update, immutable terminal events and
 // source-bound notices. Constant statement count even at 256 invitations.
 const guards:Statement[]=[abortUnless(db,rightsSql,args),
 abortUnless(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND season_number=? AND day=? AND phase=?',[world.generation,world.revision,world.seasonNumber,world.day,world.phase]),
 abortUnless(db,'SELECT 1 WHERE ('+query.replace(' AS snapshot','')+')=?',[accountId,accountId,bytes])];
 const effects:Statement[]=[];
 if(!offers.length)return {guards,effects};
 if(offers.length>320||offers.some(row=>now<row[4]))throw new ApiError(409,'account_changed');
 const receipts=await Promise.all(offers.map(async row=>{
  const [invitationId,clubKey,inviter,candidate,created,expires]=row;
  const status=now>=expires?'expired':'cancelled',id='coach-invitation-terminal:'+invitationId;
  return {id,invitationId,clubKey,recipient:inviter===accountId?candidate:inviter,status,
   hash:await hashText(JSON.stringify([invitationId,status,'account_deletion']))};
 }));
 const payload=JSON.stringify(receipts);
 effects.push(
  db.prepare("UPDATE club_coach_invitations SET status=CASE WHEN expires_at<=? THEN 'expired' ELSE 'cancelled' END,resolved_at=? WHERE "+pending).bind(now,now,accountId,accountId),
  db.prepare(`INSERT INTO club_coach_events
   (id,business_key,request_hash,club_key,contract_id,invitation_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
   SELECT json_extract(j.value,'$.id'),json_extract(j.value,'$.id'),json_extract(j.value,'$.hash'),i.club_key,NULL,i.id,?,i.status,?,?,?,?,json_object('reason',CASE i.status WHEN 'expired' THEN 'timeout' ELSE 'account_deletion' END)
   FROM json_each(?) j JOIN club_coach_invitations i ON i.id=json_extract(j.value,'$.invitationId')
   WHERE i.status=json_extract(j.value,'$.status') AND i.club_key=json_extract(j.value,'$.clubKey') AND i.resolved_at=? AND (i.inviter_id=? OR i.candidate_id=?)`)
   .bind(accountId,world.generation,world.seasonNumber,world.day,now,payload,now,accountId,accountId),
  abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
   SELECT 1 FROM club_coach_events e JOIN club_coach_invitations i ON i.id=e.invitation_id
   WHERE e.id=json_extract(j.value,'$.id') AND e.request_hash=json_extract(j.value,'$.hash')
   AND i.id=json_extract(j.value,'$.invitationId') AND i.status=e.kind AND e.kind=json_extract(j.value,'$.status') AND e.actor_id=? AND e.occurred_at=?))`,[payload,accountId,now]),
  db.prepare(`INSERT INTO inbox_messages
   (id,recipient_account_id,sender_kind,sender_ref,kind,category,template_key,payload_json,source_type,source_id,dedupe_key,created_at)
   SELECT lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
    a.id,'system',NULL,'information','club_coach',
    CASE e.kind WHEN 'expired' THEN 'coach.invitation_expired' ELSE 'coach.invitation_cancelled' END,
    json_object('clubKey',i.club_key),'club_coach_event',e.id,e.id||':'||CASE e.kind WHEN 'expired' THEN 'coach.invitation_expired' ELSE 'coach.invitation_cancelled' END,?
   FROM json_each(?) j JOIN club_coach_events e ON e.id=json_extract(j.value,'$.id')
   JOIN club_coach_invitations i ON i.id=e.invitation_id AND i.status=e.kind AND i.club_key=e.club_key
   JOIN player_accounts a ON a.id=json_extract(j.value,'$.recipient') AND (a.id=i.inviter_id OR a.id=i.candidate_id)
   WHERE a.id<>? AND a.status='active' AND a.email_verified_at IS NOT NULL AND e.kind IN ('cancelled','expired')
   AND e.actor_id=? AND e.occurred_at=?
   ON CONFLICT(recipient_account_id,dedupe_key) DO NOTHING`).bind(now,payload,accountId,accountId,now)
 );
 return {guards,effects};
}
