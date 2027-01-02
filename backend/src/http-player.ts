import {acceptMarketLoan,confirmMarketLoan,proposeMarketLoan} from './player-market-loan-negotiation.ts';
import {previewMarketOffer} from './player-market-preview.ts';
import {projectCcContractQuote} from './cc-read-projection.mjs';
import {previewPresidentRenewal,signPresidentRenewal} from './player-contract-renewals.ts';
import {requestPlayerEmailChange} from './player-email-change.ts';
import {httpJson,httpError,routeMethod,readSessionCookie,readJsonBody} from './http-contract.ts';
import {resolveAccountConfiguration} from './environment-pool.ts';
import {ApiError} from './errors.ts';
import {changePlayerPassword,revokeOtherSessions,deletePlayerAccount,updatePlayerProfile,ensureObject} from './player-account-management.ts';
import {requestPasswordReset,completePasswordReset} from './player-password-reset.ts';
import {registerPlayer,verifyPlayerEmail,type VerificationDelivery} from './player-registration.ts';
import {readAccountPermissions} from './account-permissions.ts';
import {sessionClubAuthority} from './club-role-authority.ts';
import {readClubRoleAccount} from './club-role-account-read.ts';
import {digestOpaqueToken} from './session-tokens.ts';
import {recordInteractiveCoachAccess,disableCoachRenewal} from './club-coach-non-economic-commands.ts';
import {readCoachInvitation,sendCoachInvitation,resolveCoachInvitationWithoutPayment} from './club-coach-invitation-commands.ts';
import {executeCoachNewTermAcceptance} from './club-coach-invitation-plans.ts';
import {executeCoachFinancialExit} from './club-coach-exit-plans.ts';
import {accountClubRoleMethod,coachNonEconomicRoute,coachInvitationRoute,coachFinancialExitRoute} from './account-club-role-routes.mjs';
import {ACCOUNT_ROUTE_METHODS,staticRouteMethod,isPublicAccountCommand,trainingRoute} from './api-route-inventory.mjs';
import {readPrivateTraining,trainingReadError} from './domain/progression/training-read-api.ts';
import {savePrivateTraining,trainingWriteError} from './domain/progression/training-save-api.ts';
import {parseTrainingSaveRequest,TRAINING_SAVE_MAX_BYTES} from './domain/progression/training-save-request.ts';
import {requireDatabase} from './database.ts';
import {requireMutationOrigin} from './origin-policy.ts';
import {playerLogin,playerAuthenticate,playerRequireCsrf,playerCsrfForSession} from './player-auth.ts';
import {inboxRoute,listInbox,getInboxMessage,setInboxRead,sessionInboxCount,inboxSchemaMissing} from './inbox.ts';
import {readAccountRecentSearches,recordAccountRecentSearch,removeAccountRecentSearch,recentSearchesSchemaMissing} from './account-recent-searches.ts';
export interface PlayerEnv {DB?:unknown;PLAYER_MODE?:string;PLAYER_ORIGIN?:string;PLAYER_LAN_ORIGIN?:string;PLAYER_TRUSTED_SOURCE?:string;PLAYER_MARKET_CLOCK?:string;PLAYER_VERIFICATION_DELIVERY?:VerificationDelivery;PLAYER_RESET_DELIVERY?:VerificationDelivery}
const json=(status:number,body:unknown,extra:Record<string,string>={})=>httpJson('account',status,body,extra);
export async function handlePlayer(request:Request,env:PlayerEnv):Promise<Response>{
 const url=new URL(request.url);
 const path=url.pathname;
 const inbox=inboxRoute(path);
 const coach=coachNonEconomicRoute(path);
 const invitation=coachInvitationRoute(path);
 const financialExit=coachFinancialExitRoute(path);
 const training=trainingRoute(path);
 if(training&&!['GET','POST'].includes(request.method))return json(405,{error:{code:'method_not_allowed'}},{Allow:'GET, POST'});
 const method=(training?request.method:undefined)??inbox?.method??accountClubRoleMethod(path)??staticRouteMethod(ACCOUNT_ROUTE_METHODS,path);if(!method)return json(404,{error:{code:'not_found'}});
 const denied=routeMethod(request,method,'account');if(denied)return denied;
 try{
  const c=await resolveAccountConfiguration(request,env,'player_unavailable'),db=requireDatabase(env.DB),now=Math.floor(Date.now()/1000);
  if(method==='POST'||request.headers.has('Origin'))requireMutationOrigin(request.headers.get('Origin'),c.origin);
  const cookieName=c.cookie,token=readSessionCookie(request,cookieName);
  const unexpectedQuery=!!url.search;
  if(unexpectedQuery&&isPublicAccountCommand(path))throw new ApiError(422,'invalid_account_request');
  const set=(value:string,clear=false)=>`${cookieName}=${value}; ${c.flags}; Max-Age=${clear?0:2592000}`;
  if(path==='/api/account/password-reset/request'){
   if(typeof env.PLAYER_RESET_DELIVERY!=='function')throw new ApiError(503,'reset_unavailable');
   return json(202,await requestPasswordReset(db,await readJsonBody(request),c.source,now,env.PLAYER_RESET_DELIVERY,request.headers.get('Accept-Language')??'en'));
  }
  if(path==='/api/account/password-reset/complete')return json(200,await completePasswordReset(db,await readJsonBody(request),now));
  if(path==='/api/account/register'){
   if(typeof env.PLAYER_VERIFICATION_DELIVERY!=='function')throw new ApiError(503,'verification_unavailable');
   return json(202,await registerPlayer(db,await readJsonBody(request),c.source,now,env.PLAYER_VERIFICATION_DELIVERY,request.headers.get('Accept-Language')??'en'));
  }
  if(path==='/api/account/verify-email')return json(200,await verifyPlayerEmail(db,await readJsonBody(request),now));
  if(path==='/api/account/login'){
   const result=await playerLogin(db,await readJsonBody(request),c.source,now,token);
   // A successful explicit sign-in is interactive access; session GET and
   // permission polling never refresh durable Coach activity.
   let activityStatus:'recorded'|'unavailable'|null=null;
   try{
    if(await db.prepare('SELECT 1 FROM club_coach_contracts WHERE coach_id=? AND closed_at IS NULL').bind(result.actor.id).first()){
     await recordInteractiveCoachAccess(db,{actor:result.actor,digest:await digestOpaqueToken(result.token),csrfDigest:await digestOpaqueToken(result.csrfToken)},now);
     activityStatus='recorded';
    }
   }catch{activityStatus='unavailable'}
   return json(200,{actor:result.actor,csrfToken:result.csrfToken,expiresAt:result.expiresAt,...(activityStatus?{clubActivityStatus:activityStatus}:{})},{'Set-Cookie':set(result.token)});
  }
  if(path==='/api/account/logout'){
   await readJsonBody(request);
   const session=await playerAuthenticate(db,token,now);
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   if(unexpectedQuery)throw new ApiError(422,'invalid_account_request');
   const removed=await db.prepare(`DELETE FROM player_sessions WHERE token_digest=? AND account_id=? AND csrf_digest=? AND expires_at>? AND last_seen_at>? AND EXISTS(SELECT 1 FROM player_accounts WHERE id=player_sessions.account_id AND credential_version=player_sessions.credential_version AND status='active' AND email_verified_at IS NOT NULL)`).bind(session.digest,session.actor.id,session.csrfDigest,now,now-604800).run();
   if(removed.meta.changes!==1)throw new ApiError(401,'unauthorized');
   return json(200,{signedOut:true},{'Set-Cookie':set('',true)});
  }
  const session=await playerAuthenticate(db,token,now);
  // Club Roles has no query selectors. Preserve session and CSRF precedence
  // for malformed requests; never dispatch a command with an ignored query.
  if(unexpectedQuery&&(accountClubRoleMethod(path)||staticRouteMethod(ACCOUNT_ROUTE_METHODS,path))){
   if(request.method==='POST')await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   throw new ApiError(422,accountClubRoleMethod(path)?'invalid_club_role_request':'invalid_account_request');
  }
  if(training){
   if(method==='GET'){
    if(unexpectedQuery)throw new ApiError(400,'invalid_training_request');
    const trainingView=await readPrivateTraining(db,session,training[1],now);
    // Same authenticated, no-store response; no redundant session GET.
    return json(200,trainingView,trainingView.authority.canEdit?{'X-CSRF-Token':await playerCsrfForSession(token,session.csrfDigest)}:{});
   }
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   if(unexpectedQuery)throw new ApiError(400,'invalid_training_request');
   const input=parseTrainingSaveRequest(await readJsonBody(request,TRAINING_SAVE_MAX_BYTES),request.headers.get('Idempotency-Key'));
   return json(200,await savePrivateTraining(db,session,training[1],now,input));
  }
  if(path==='/api/account/player-market/preview'){
   if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   return json(200,await previewMarketOffer(db,session,await readJsonBody(request),now,env.PLAYER_MARKET_CLOCK));
  }
  if(path==='/api/account/player-market/loan/propose'||path==='/api/account/player-market/loan/accept'||path==='/api/account/player-market/loan/confirm'){
   if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   const raw=await readJsonBody(request);
   if(path==='/api/account/player-market/loan/propose')
    return json(200,await proposeMarketLoan(db,session,raw,request.headers.get('Idempotency-Key'),now,env.PLAYER_MARKET_CLOCK));
   if(path==='/api/account/player-market/loan/accept')
    return json(200,await acceptMarketLoan(db,session,raw,now,env.PLAYER_MARKET_CLOCK));
   return json(200,await confirmMarketLoan(db,session,raw,now,env.PLAYER_MARKET_CLOCK));
  }
  if(path==='/api/account/player-renewals/preview'||path==='/api/account/player-renewals/sign'){
   if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   const raw=await readJsonBody(request);
   if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new ApiError(422,'invalid_player_contract');
   const body=raw as Record<string,unknown>;
   if(path==='/api/account/player-renewals/preview')
    return json(200,projectCcContractQuote(await previewPresidentRenewal(db,session,body,now)));
   return json(200,await signPresidentRenewal(db,session,body,request.headers.get('Idempotency-Key'),now));
  }
  if(path==='/api/account/club-roles')return json(200,await readClubRoleAccount(db,session,now));
  if(invitation){
   if(invitation.action==='detail')return json(200,await readCoachInvitation(db,session,invitation.id,now));
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   const key=request.headers.get('Idempotency-Key')??'';
   if(invitation.action==='invite'){
    const raw=await readJsonBody(request);
    const explicitIntent=!!raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.hasOwn(raw,'intent');
    const body=ensureObject(raw,explicitIntent?['clubKey','username','terms','intent']:['clubKey','username','terms']);
    const intent=explicitIntent?body.intent:'appointment';
    if(typeof body.clubKey!=='string'||(intent!=='appointment'&&intent!=='renewal'))throw new ApiError(422,'invalid_coach_invitation');
    return json(200,await sendCoachInvitation(db,session,body.clubKey,body.username,body.terms,key,now,intent));
   }
   ensureObject(await readJsonBody(request),[]);
   if(invitation.action==='accept')return json(200,await executeCoachNewTermAcceptance(db,session,invitation.id,key,now));
   return json(200,await resolveCoachInvitationWithoutPayment(db,session,invitation.id,invitation.action,key,now));
  }
  if(financialExit){
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   const body=ensureObject(await readJsonBody(request),['expectedVersion','confirmed']);
   if(!Number.isSafeInteger(body.expectedVersion)||Number(body.expectedVersion)<1||body.confirmed!==true)throw new ApiError(422,'invalid_coach_exit');
   return json(200,await executeCoachFinancialExit(db,session,{contractId:financialExit.contractId,action:financialExit.action==='resign'?'resigned':'dismissed',expectedVersion:Number(body.expectedVersion),confirmed:true,requestKey:request.headers.get('Idempotency-Key')??''},now));
  }
  if(coach){
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   if(coach.kind==='activity'){
    ensureObject(await readJsonBody(request),[]);
    return json(200,await recordInteractiveCoachAccess(db,session,now));
   }
   const body=ensureObject(await readJsonBody(request),['expectedVersion']);
   if(!Number.isSafeInteger(body.expectedVersion)||Number(body.expectedVersion)<1)throw new ApiError(422,'invalid_coach_contract');
   return json(200,await disableCoachRenewal(db,session,coach.contractId,Number(body.expectedVersion),now));
  }
  if(inbox){
   if(inbox.write&&inbox.id){
    await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
    return json(200,await setInboxRead(db,session,inbox.id,url,await readJsonBody(request),now));
   }
   return json(200,inbox.id?await getInboxMessage(db,session.actor.id,inbox.id,url):await listInbox(db,session.actor.id,url));
  }
  if(path==='/api/account/profile'||path==='/api/account/change-email'){
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   const payload=await readJsonBody(request);
   if(path==='/api/account/profile')return json(200,await updatePlayerProfile(db,session,payload,now));
   if(typeof env.PLAYER_VERIFICATION_DELIVERY!=='function')throw new ApiError(503,'verification_unavailable');
   return json(202,await requestPlayerEmailChange(db,session,ensureObject(payload,['email','currentPassword']),
    c.source,now,env.PLAYER_VERIFICATION_DELIVERY,request.headers.get('Accept-Language')??'en'));
  }
  if(path==='/api/account/change-password'||path==='/api/account/revoke-other-sessions'||path==='/api/account/delete'){
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   const payload=await readJsonBody(request);
   if(path==='/api/account/change-password')return json(200,await changePlayerPassword(db,session,payload,now),{'Set-Cookie':set('',true)});
   if(path==='/api/account/revoke-other-sessions')return json(200,await revokeOtherSessions(db,session,now));
   return json(200,await deletePlayerAccount(db,session,payload,now),{'Set-Cookie':set('',true)});
  }
  if(path==='/api/account/sessions'){
   const rows=await db.prepare('SELECT token_digest,created_at,last_seen_at,expires_at FROM player_sessions WHERE account_id=? AND credential_version=(SELECT credential_version FROM player_accounts WHERE id=?) AND created_at>0 AND created_at<=? AND last_seen_at>=created_at AND last_seen_at<=? AND last_seen_at>? AND expires_at>? AND expires_at<=created_at+2592000 ORDER BY created_at DESC LIMIT 100').bind(session.actor.id,session.actor.id,now,now,now-604800,now).all<{token_digest:string;created_at:number;last_seen_at:number;expires_at:number}>();
   return json(200,{sessions:rows.results.map(row=>({current:row.token_digest===session.digest,createdAt:row.created_at,lastSeenAt:row.last_seen_at,expiresAt:row.expires_at}))});
  }
  if(path==='/api/account/permissions')return json(200,{permissions:await readAccountPermissions(db,session.actor.id),inboxUnreadCount:await sessionInboxCount(db,session.actor.id),clubAuthority:await sessionClubAuthority(db,session,now)});
  if(path==='/api/account/recent-searches'){
   const csrfToken=await playerCsrfForSession(token,session.csrfDigest);
   return json(200,{...(await readAccountRecentSearches(db,session.actor.id)),csrfToken},{'X-CSRF-Token':csrfToken});
  }
  if(path==='/api/account/recent-searches/record'||path==='/api/account/recent-searches/remove'){
   await playerRequireCsrf(session.csrfDigest,request.headers.get('X-CSRF-Token'));
   const payload=await readJsonBody(request);
   if(path==='/api/account/recent-searches/record')return json(200,await recordAccountRecentSearch(db,session.actor.id,payload,Date.now()));
   return json(200,await removeAccountRecentSearch(db,session.actor.id,payload));
  }
  return json(200,{actor:session.actor,profile:session.profile,authenticated:true,csrfToken:await playerCsrfForSession(token,session.csrfDigest),permissions:await readAccountPermissions(db,session.actor.id),inboxUnreadCount:await sessionInboxCount(db,session.actor.id),clubAuthority:await sessionClubAuthority(db,session,now)});
 }catch(error){
  if(training)return httpError('account',method==='POST'?trainingWriteError(error):trainingReadError(error),'training_unavailable');
  if(inbox&&inboxSchemaMissing(error))return json(503,{error:{code:'inbox_schema_unavailable'}});
  if(path.startsWith('/api/account/recent-searches')&&recentSearchesSchemaMissing(error))return json(503,{error:{code:'recent_searches_unavailable'}});
  return httpError('account',error,inbox?'inbox_unavailable':'player_unavailable');
 }
}
