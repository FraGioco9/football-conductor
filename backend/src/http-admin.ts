import {projectCcEconomySummary,projectCcEconomyPeriods,projectCcEconomyReconciliation,projectCcEconomyClubs,projectCcEconomyLedger,projectCcContractList,projectCcContractQuote,projectCcDraft} from './cc-read-projection.mjs';
import type {Database} from './database.ts';
import {httpJson,httpError,routeMethod,readSessionCookie,readJsonBody} from './http-contract.ts';
import {resolveAccountConfiguration} from './environment-pool.ts';
import {ApiError} from './errors.ts';
import {requireDatabase} from './database.ts';
import {requireMutationOrigin} from './origin-policy.ts';
import type {AdminSession} from './auth.ts';
import {playerCsrfForSession,playerRequireCsrf} from './player-auth.ts';
import {handleAuthorizedSupport,type SupportAdminEnv} from './support-admin-bridge.ts';
import {SUPPORT_ROUTE} from './support-wire.ts';
import {authorizeUnifiedAdmin} from './unified-admin-authorization.ts';
import {readWorld} from './world-repository.ts';
import {parseAuditQuery,readAdminAudit} from './admin-audit.ts';
import {parsePrepareRequest,parseIdempotencyKey} from './command-contract.ts';
import {loadApprovedSnapshot} from './approved-season-one.ts';
import {prepareSeason} from './commands.ts';
import {executeLineupLifecycleV1 as executeLifecycle} from './lineup-lifecycle-command.ts';
import {rescheduleSeasonEvent} from './admin-calendar-command.ts';
import {initializeAdministrativeEvents} from './admin-calendar-initialize.ts';
import {completeConfirmationEvent} from './admin-calendar-confirm.ts';
import {confirmSeasonZeroEntrants} from './season-zero-entrants.ts';
import {advanceAdministrativeClockLineupV1 as advanceAdministrativeClock} from './admin-calendar-clock-lineup-v1.ts';
import {readAdministrativeCalendar} from './admin-calendar-read.ts';
import {readAdminMatches} from './admin-matches.ts';
import {parseMonitoringQuery,readAdminMonitoring} from './admin-monitoring.ts';
import {stageDomesticCalendar} from './admin-domestic-stage.ts';
import {executeInternationalDraw} from './admin-international-draw.ts';
import {publishInternationalCalendarLineupV1 as publishInternationalCalendar} from './admin-calendar-publish-lineup-v1.ts';
import {closeSeasonLineupV1 as closeSeason} from './season-close-command-lineup-v1.ts';
import {archiveSeasonLineupV1 as archiveSeason} from './season-archive-command-lineup-v1.ts';
import {resetPlayers,playerResetSchemaBlockers} from './reset-players-command.ts';
import {prepareSportingReset,executeSportingReset} from './sporting-reset-preview.ts';
import {prepareContractsReset,executeContractsReset} from './reset-contracts-command.ts';
import {resetScopes,parseResetScopes,previewAdminReset,readAdminEconomySummary,readAdminEconomyReconciliation,readAdminEconomyPeriods,parseEconomySummaryQuery,parseEconomyPage,readAdminEconomyClubs,readAdminEconomyLedger} from './admin-inspection.ts';
import {economicAssert,financeSessionGuard} from './economic-ledger.ts';
import {sessionGuard} from './command-guards.ts';
import {readSeasonArchives} from './season-archive-read.ts';
import {readSeasonTwoCandidate} from './season-two-candidate-read.ts';
import {previewPlayerGeneration,readPlayerGenerationDraft,commitPlayerGeneration,listGeneratedPlayers} from './players-generation-command.ts';
import {parseContractListQuery,readPlayerContracts,previewAdminContract,signAdminContract} from './player-club-contracts.ts';
import {readClubLicenses,findLicenseAccounts,changeClubLicense} from './club-licenses.ts';
import {readQualifiedSeasonReview,approveQualifiedSeasonSnapshot} from './qualified-season-authority.ts';
import {prepareSeasonTwo,prepareQualifiedSeason} from './season-two-prepare-command.ts';
import {approveSeasonTwoSnapshot} from './season-two-approval-command.ts';
// CC is the only public monetary unit; query parsers reject unknown keys.
function ccEconomyRead(project:(data:unknown)=>unknown,data:unknown){
 try{return project(data)}catch{throw new ApiError(503,'admin_inspection_unavailable')}
}
export interface AdminEnv extends SupportAdminEnv,PortraitArchiveEnv {DB?:unknown;PLAYER_MODE?:string;PLAYER_ORIGIN?:string;PLAYER_LAN_ORIGIN?:string;PLAYER_TRUSTED_SOURCE?:string}
const json=(status:number,body:unknown,extra:Record<string,string>={})=>httpJson('account',status,body,extra);
import {sessionInboxCount} from './inbox.ts';
import {requestPlayerPortrait} from './player-portrait-request.ts';
import {readKitClubs,readClubKits,saveClubKits} from './club-kits.ts';
import {readPlayerPhotoReview,discardReviewPhoto,photoRequestsStatus} from './player-photo-review.ts';
import {DEV_PHOTO_MAX_BYTES} from './dev-operator-wire.mjs';
import {approvePlayerPhoto,type PortraitArchiveEnv} from './player-portrait-archive.ts';
import {ADMIN_ROUTE_METHODS,staticRouteMethod,requiresGenericAdminQueryGuard} from './api-route-inventory.mjs';
// R1 is a fixed source-only rollback floor. No request or environment can unfreeze it.
const playerReplayCreationFrozen:boolean=true;
export type DevOperatorHandler=(request:Request,db:Database,session:AdminSession,now:number)=>Promise<unknown>;
const DEV_TOOL_METHODS:Readonly<Record<string,string>>=Object.freeze({'/api/dev/club-kits':'GET|POST','/api/dev/player-photo':'GET|POST'});
export async function handleAdmin(request:Request,env:AdminEnv,devOperator?:DevOperatorHandler):Promise<Response>{
 const url=new URL(request.url);
 const expectedPool=request.headers.get('X-FC-Expected-Pool');
 const path=url.pathname,method=staticRouteMethod(ADMIN_ROUTE_METHODS,path)??(devOperator&&path==='/api/dev/operator'?'GET|POST':undefined)??
  // Kit Editor and Photo Review: local or hosted DEV Preview (direct Admin or bridge), never Production.
  (Object.hasOwn(DEV_TOOL_METHODS,path)&&(env.PLAYER_MODE==='local'||
   (env.PLAYER_MODE==='preview'&&(expectedPool===null||expectedPool==='dev-preview')))?DEV_TOOL_METHODS[path]:undefined);
 if(!method)return json(404,{error:{code:'not_found'}});
 const denied=method==='GET|POST'
  ?(['GET','POST'].includes(request.method)?null:json(405,{error:{code:'method_not_allowed'}},{Allow:'GET, POST'}))
  :routeMethod(request,method,'account');
 if(denied)return denied;
 try{
  const config=await resolveAccountConfiguration(request,env,'admin_unavailable'),db=requireDatabase(env.DB),now=Math.floor(Date.now()/1000);
  if(request.method==='POST'||request.headers.has('Origin'))requireMutationOrigin(request.headers.get('Origin'),config.origin);
  const playerCookie=config.cookie;
  const playerToken=readSessionCookie(request,playerCookie);
  if(path===SUPPORT_ROUTE){
   const support=await authorizeUnifiedAdmin(db,playerToken,now,'admin.access');
   await playerRequireCsrf(support.csrfDigest,request.headers.get('X-CSRF-Token'));
   if(url.search)throw new ApiError(422,'invalid_admin_query');
   return handleAuthorizedSupport(request,env,support.actor.id,{db,digest:support.digest,now});
  }
  const isWrite=request.method!=='GET';
  const player=await authorizeUnifiedAdmin(db,playerToken,now,
   isWrite?'admin.world.write':'admin.world.read',
   isWrite?request.headers.get('X-CSRF-Token'):null);
  const legacyId=player.legacyOperatorId;
  const legacy=await db.prepare('SELECT email_normalized AS email,credential_version FROM admin_accounts WHERE id=? AND enabled=1').bind(legacyId).first<{email:string;credential_version:number}>();
  if(!legacy)throw new ApiError(403,'permission_denied');
  const session:AdminSession={actor:{id:legacyId,email:player.actor.email},digest:player.digest,
   credentialVersion:legacy.credential_version,csrfDigest:player.csrfDigest,
   unified:{playerId:player.actor.id,sessionDigest:player.digest,csrfDigest:player.csrfDigest}};
  // Authorization and write CSRF above must run before rejecting malformed queries.
  if(requiresGenericAdminQueryGuard(path)&&url.search)throw new ApiError(422,'invalid_admin_query');
  // Draft has its own existing query error contract; reject before reading a body.
  if(path==='/api/admin/players/draft'&&url.searchParams.size!==0)
   throw new ApiError(422,'invalid_players_generation');
  if(path==='/api/admin/players/preview'||path==='/api/admin/players/draft'){
   if(request.headers.get('X-FC-Player-Replay-Version')!=='1')
    throw new ApiError(409,'players_replay_upgrade_required');
   if(path==='/api/admin/players/preview'&&playerReplayCreationFrozen)
    throw new ApiError(503,'players_replay_temporarily_unavailable');
  }
  if(devOperator&&path==='/api/dev/operator')return json(200,await devOperator(request,db,session,now));
  if(path==='/api/dev/club-kits'){
   if(!isWrite)return json(200,url.search?await readClubKits(db,url.search,env):readKitClubs());
   if(url.search)throw new ApiError(422,'invalid_club_kits');
   return json(200,await saveClubKits(db,session,await readJsonBody(request),now));
  }
  if(path==='/api/dev/player-photo'){
   if(!isWrite)return json(200,await readPlayerPhotoReview(db,env,url.search));
   if(url.search)throw new ApiError(422,'invalid_query');
   const body=await readJsonBody(request,DEV_PHOTO_MAX_BYTES);
   if((body as {action?:unknown})?.action==='discard')return json(200,await discardReviewPhoto(env,body));
   return json(200,await approvePlayerPhoto(db,env,session,body,now));
  }
  if(path==='/api/admin/session')return json(200,{actor:player.actor,csrfToken:await playerCsrfForSession(playerToken,player.csrfDigest),inboxUnreadCount:await sessionInboxCount(db,player.actor.id)});
  if(path==='/api/admin/audit')return json(200,await readAdminAudit(db,{actorId:player.actor.id,legacyId,sessionDigest:player.digest,csrfDigest:player.csrfDigest,now},parseAuditQuery(url.searchParams)));
  if(path==='/api/admin/matches')return json(200,await readAdminMatches(db,url.searchParams,{actorId:player.actor.id,legacyId,sessionDigest:player.digest,csrfDigest:player.csrfDigest,now}));
  if(path==='/api/admin/monitoring'){
   parseMonitoringQuery(url.searchParams);
   return json(200,await readAdminMonitoring(db,env.PLAYER_MODE));
  }
  if(path==='/api/admin/world')return json(200,{world:await readWorld(db)});
  if(path==='/api/admin/inspection/access'){
   if(url.search)throw new ApiError(422,'invalid_inspection_query');
   const write=await db.prepare("SELECT 1 AS allowed FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(player.actor.id).first();
   // A missing local/remote migration is an unavailable economy, not a grant.
   const schema=await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='economic_finance_permissions'").first();
   const finance=schema?await db.prepare("SELECT 1 AS allowed FROM economic_finance_permissions WHERE account_id=? AND capability='read'").bind(player.actor.id).first():null;
   return json(200,{reset:!!write,economy:!!finance,monitoring:true,audit:true});
  }
  if(path==='/api/admin/reset/options'){
   const write=await db.prepare("SELECT 1 AS allowed FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(player.actor.id).first();
   if(!write)throw new ApiError(403,'permission_denied');
   if(url.search)throw new ApiError(422,'invalid_reset_scope');
   const executable=['local','preview'].includes(env.PLAYER_MODE??'');
    return json(200,{scopes:resetScopes,mode:executable?'sporting_and_players':'preview_only',executable});
  }
  if(path==='/api/admin/reset/preview'){
   if(url.search)throw new ApiError(422,'invalid_reset_scope');
   const read=await db.prepare("SELECT 1 AS allowed FROM account_permissions WHERE account_id=? AND permission='admin.world.read'").bind(player.actor.id).first();
   if(!read)throw new ApiError(403,'permission_denied');
   const scopes=parseResetScopes(await readJsonBody(request));
   const access=[sessionGuard(db,session,now),economicAssert(db,"SELECT 1 FROM account_permissions WHERE account_id=? AND permission='admin.world.read'",[player.actor.id])];
    const preview=await previewAdminReset(db,access,scopes);
    if(scopes.includes('players')){
     const blockers:string[]=[];
     if(scopes.length!==1)blockers.push('player_reset_select_players_only');
     if(!['local','preview'].includes(env.PLAYER_MODE??''))blockers.push('player_reset_environment');
     if(scopes.length===1)blockers.push(...await playerResetSchemaBlockers(db));
     if(blockers.length)return json(200,{...preview,blockers});
     return json(200,{...preview,blockers:[],executable:true,confirmation:'RESET PLAYERS'});
    }
    if(scopes.includes('contracts')&&!scopes.includes('economy')){
     if(scopes.length!==1)return json(200,{...preview,blockers:['contract_reset_select_contracts_only']});
     if(!['local','preview'].includes(env.PLAYER_MODE??''))return json(200,{...preview,blockers:['contract_reset_environment']});
     try{return json(200,await prepareContractsReset(db,session,now,preview))}
     catch(error){
      if(error instanceof ApiError&&(error.status===401||error.status===403))throw error;
      return json(200,{...preview,blockers:[error instanceof ApiError&&error.status===409?error.code:'contract_reset_unavailable']});
     }
    }
    if(!['local','preview'].includes(env.PLAYER_MODE??'')||scopes.length!==1||scopes[0]!=='sporting'||preview.blockers.some(b=>!['preview_only','sporting_history_protected'].includes(b)))return json(200,preview);
    try{return json(200,await prepareSportingReset(db,session,now))}
    catch(error){
     if(error instanceof ApiError&&(error.status===401||error.status===403))throw error;
     return json(200,{...preview,blockers:[...preview.blockers,'sporting_reset_unavailable']});
    }
  }
  if(path.startsWith('/api/admin/economy/')){
   const query=url.searchParams;
   if(!['/api/admin/economy/clubs','/api/admin/economy/ledger','/api/admin/economy/summary'].includes(path)&&query.size)throw new ApiError(422,'invalid_economy_query');
   const grant=await db.prepare("SELECT 1 AS allowed FROM economic_finance_permissions WHERE account_id=? AND capability='read'").bind(player.actor.id).first();
   if(!grant)throw new ApiError(403,'permission_denied');
   // Recheck the unified actor, live finance capability and admin read/link in the same D1 batch.
   const access=[financeSessionGuard(db,player.actor.id,player.digest,player.csrfDigest,'read',now),
    economicAssert(db,`SELECT 1 FROM player_admin_operator_links l
     JOIN admin_accounts a ON a.id=l.legacy_admin_account_id JOIN player_accounts p ON p.id=l.player_account_id
     WHERE l.player_account_id=? AND l.legacy_admin_account_id=? AND a.enabled=1 AND a.email_normalized=p.email_normalized
     AND EXISTS(SELECT 1 FROM account_permissions q WHERE q.account_id=p.id AND q.permission='admin.world.read')`,[player.actor.id,legacyId])];
   if(path.endsWith('/clubs')){
    const data=await readAdminEconomyClubs(db,access,parseEconomyPage(query,'clubs'));
    return json(200,ccEconomyRead(projectCcEconomyClubs,data));
   }
   if(path.endsWith('/ledger')){
    const data=await readAdminEconomyLedger(db,access,parseEconomyPage(query,'ledger'));
    return json(200,ccEconomyRead(projectCcEconomyLedger,data));
   }
   if(path.endsWith('/summary')){
    const selection=parseEconomySummaryQuery(query);
    if(selection.periodsOnly&&selection.season!==undefined){
     return json(200,ccEconomyRead(projectCcEconomyPeriods,await readAdminEconomyPeriods(db,access,selection.season)));
    }
    const data=await readAdminEconomySummary(db,access,selection.season);
    return json(200,ccEconomyRead(projectCcEconomySummary,data));
   }
   const data=await readAdminEconomyReconciliation(db,access);
   return json(200,ccEconomyRead(projectCcEconomyReconciliation,data));
  }
  if(path==='/api/admin/players')return json(200,await listGeneratedPlayers(db));
  if(path==='/api/admin/contracts'&&request.method==='GET'){
   const query=parseContractListQuery(url.search),data=await readPlayerContracts(db,query);
   return json(200,projectCcContractList(data));
  }
  if(path==='/api/admin/contracts/preview'){
   if(url.search||env.PLAYER_MODE==='production')throw new ApiError(403,'permission_denied');
   const quote=await previewAdminContract(db,await readJsonBody(request));
   return json(200,projectCcContractQuote(quote));
  }
  if(path==='/api/admin/contracts/sign'){
   if(url.search||!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
   return json(200,await signAdminContract(db,session,await readJsonBody(request),request.headers.get('Idempotency-Key'),now));
  }
  if(path==='/api/admin/club-licenses'&&request.method==='GET'){
   if(url.search)throw new ApiError(422,'invalid_club_license');
   return json(200,{...await readClubLicenses(db),inboxUnreadCount:await sessionInboxCount(db,player.actor.id)});
  }
  if(path==='/api/admin/club-licenses/accounts')
   return json(200,await findLicenseAccounts(db,url.search));
  if(path==='/api/admin/players/draft'){
   const body=await readJsonBody(request);
   if(!body||typeof body!=='object'||Array.isArray(body))
    throw new ApiError(422,'invalid_players_generation');
   const input=body as Record<string,unknown>,keys=Object.keys(input).sort().join(',');
   if(keys!=='draftId'||typeof input.draftId!=='string')throw new ApiError(422,'invalid_players_generation');
   const data=await readPlayerGenerationDraft(db,session,input.draftId,now);
   for(const candidate of data.candidates){
    const value=candidate.marketValueBaseCc;
    if(value!==null&&(typeof value!=='number'||!Number.isSafeInteger(value)||value<0))throw new ApiError(503,'players_preview_unavailable');
   }
   return json(200,projectCcDraft(data));
  }
  if(path==='/api/admin/seasons/next-candidate')return json(200,(await readWorld(db)).seasonNumber<=1?await readSeasonTwoCandidate(db):await readQualifiedSeasonReview(db));
  if(path==='/api/admin/seasons/archives')return json(200,await readSeasonArchives(db));
  if(path==='/api/admin/seasons/events')return json(200,await readAdministrativeCalendar(db));
  // Player previews and explicit approvals have their own strict contracts; an
  // ordinary Admin calendar idempotency key is not accepted as authorization.
  if(path==='/api/admin/players/preview')return json(200,projectCcDraft(await previewPlayerGeneration(db,session,await readJsonBody(request),now)));
  if(path==='/api/admin/players/photo'){
   const body=await readJsonBody(request);
   if((body as {action?:unknown})?.action==='status'&&Object.keys(body as object).length===1)
    return json(200,await photoRequestsStatus(db,env));
   return json(200,await requestPlayerPortrait(db,env,body));
  }
  if(path==='/api/admin/players/commit')return json(200,await commitPlayerGeneration(db,session,await readJsonBody(request),now));
  if(path==='/api/admin/club-licenses'&&request.method==='POST'){
   if(url.search)throw new ApiError(422,'invalid_club_license');
   return json(200,await changeClubLicense(db,session,await readJsonBody(request),now));
  }
  if(path==='/api/admin/contracts/reset'){
   if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
   return json(200,await executeContractsReset(db,session,await readJsonBody(request),now));
  }
  if(path==='/api/admin/players/reset'){
   if(url.search||!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
   const body=await readJsonBody(request);
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).join(',')!=='confirmation'||(body as {confirmation:unknown}).confirmation!=='RESET PLAYERS')throw new ApiError(422,'invalid_reset_scope');
   const blockers=await playerResetSchemaBlockers(db);
   if(blockers.length)throw new ApiError(409,blockers[0]);
   await resetPlayers(db,[sessionGuard(db,session,now)]);
   return json(200,{reset:true});
  }
  const rawCommand=await readJsonBody(request),key=parseIdempotencyKey(request.headers.get('Idempotency-Key'));
  if(path==='/api/admin/seasons/next-prepare'||path==='/api/admin/seasons/next-approve'){
   // Route by the persisted operation for a retry, not the new world season.
   // The selected command still enforces the original actor, hash, generation,
   // revision and live CSRF/session on replay. A foreign key conflicts normally.
   const current=await readWorld(db);
   const saved=await db.prepare('SELECT command FROM admin_operations WHERE generation=? AND idempotency_key=?').bind(current.generation,key).first<{command:string}>();
   const preparing=path.endsWith('next-prepare');
   const legacy=saved? saved.command===(preparing?'prepare-season-two-v2':'approve-season-two-v1'):current.seasonNumber<=1;
   if(preparing)return json(200,await (legacy?prepareSeasonTwo:prepareQualifiedSeason)(db,session,parsePrepareRequest(rawCommand),key,now));
   return json(200,await (legacy?approveSeasonTwoSnapshot:approveQualifiedSeasonSnapshot)(db,session,rawCommand,key,now));
  }
  if(path==='/api/admin/world/reset'){
    if(url.search||!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
    return json(200,await executeSportingReset(db,session,rawCommand,key,now));
   }
  if(path==='/api/admin/seasons/archive')return json(200,await archiveSeason(db,session,parsePrepareRequest(rawCommand),key,now));
  if(path==='/api/admin/seasons/close')return json(200,await closeSeason(db,session,parsePrepareRequest(rawCommand),key,now));
  if(path==='/api/admin/seasons/events/initialize')return json(200,await initializeAdministrativeEvents(db,session,parsePrepareRequest(rawCommand),key,now));
  if(path==='/api/admin/seasons/events/start'||path==='/api/admin/seasons/events/advance')return json(200,await advanceAdministrativeClock(db,session,path.endsWith('/start')?'start':'advance',parsePrepareRequest(rawCommand),key,now));
  if(path==='/api/admin/seasons/events/international-calendar')return json(200,await publishInternationalCalendar(db,session,parsePrepareRequest(rawCommand),key,now));
  if(path==='/api/admin/seasons/events/international-draw')return json(200,await executeInternationalDraw(db,session,parsePrepareRequest(rawCommand),key,now));
  if(path==='/api/admin/seasons/events/domestic-calendar')return json(200,await stageDomesticCalendar(db,session,parsePrepareRequest(rawCommand),key,now));
  if(path==='/api/admin/seasons/events/confirm')return json(200,await completeConfirmationEvent(db,session,rawCommand,key,now));
  if(path==='/api/admin/seasons/season-zero/confirm')return json(200,await confirmSeasonZeroEntrants(db,session,rawCommand,key,now));
  if(path==='/api/admin/seasons/events/reschedule')return json(200,await rescheduleSeasonEvent(db,session,rawCommand,key,now));
  const command=parsePrepareRequest(rawCommand);
  if(path==='/api/admin/seasons/advance')return json(200,await executeLifecycle(db,session,'advance',command,key,now));
  return json(200,await prepareSeason(db,session,command,key,await loadApprovedSnapshot(),now));
 }catch(error){
  return httpError('account',error,'admin_unavailable');
 }
}
