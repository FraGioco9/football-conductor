import { handlePublicCoefficients } from './http-public-coefficients.ts';
import {readSportingCoefficients} from './coefficient-read.ts';
import {projectCcPlayers,projectCcDetail,projectCcRosterContracts,CC_DETAIL_HEADERS} from './cc-read-projection.mjs';
import {readMatchDirectory} from './public-match-directory.ts';
import {readPublicMatchContextV1} from './public-match-context.ts';
import {httpJson,httpError,routeMethod,readSessionCookie} from './http-contract.ts';
import {assertEnvironmentPool,resolveAccountConfiguration} from './environment-pool.ts';
import {handleAdmin,type AdminEnv} from './http-admin.ts';
import {handlePlayer,type PlayerEnv} from './http-player.ts';
import {authorizeUnifiedAdmin} from './unified-admin-authorization.ts';
import {trainingRoute} from './api-route-inventory.mjs';
import {cloudflareEmailDeliveries,type CloudflareDeliveryEnv} from './cloudflare-email-delivery.ts';
import {localInboxDeliveries,handleLocalInbox,type LocalInboxEnv} from './local-dev-inbox.ts';
import { ApiError } from './errors.ts';
import {requireDatabase} from './database.ts';
import {readPublicRosterStats,readPublicSportingSeasonLineupV1 as readPublicSportingSeason,readPublicCalendarDayLineupV1 as readPublicCalendarDay,readPublicClubHistoryLineupV1 as readPublicClubHistory,readPublicClubFixturesLineupV1 as readPublicClubFixtures} from './public-sporting-read-lineup-v1.ts';
import { projectWorld } from './public-projections.ts';
import {readPublicWorldHistory} from './public-world-history.ts';
import {readPublicPlayerNames,readPublicPlayers,readPublicPlayer} from './public-players-read.ts';
import {readPublicUserProfile} from './public-user-profile.ts';
import {readPublicPlayerContractHistory} from './public-player-contract-read.ts';
import {parsePublicProgressionQuery} from './public-progression-contract.ts';
import {readProgressionSnapshot} from './public-progression-snapshot.ts';
import {projectPublicProgression} from './public-progression-projection.ts';
import {readPublicPlayerStatsLineupV1,readPublicPlayerMatchesLineupV1} from './public-sporting-read-lineup-v1.ts';
import {readPublicClubRoster,readPublicClubRosterContracts,readDevMatchPlayerSlots} from './public-club-roster-read.ts';
import {readPublicMatchLineupV1 as readPublicMatch,readPublicMatchStatisticsV1,readPublicMatchEventsV1,readPublishedCompetitionMatchesLineupV1 as readPublishedCompetitionMatches,readPublishedClubFixturesBeforeCalendarLineupV1 as readPublishedClubFixturesBeforeCalendar} from './public-match-read-lineup-v1.ts';
import {parsePublicPlayerQuery} from './public-players-filters.mjs';
import {parseMatchDirectoryQuery,parseMatchContextQuery,parsePlayerMatchesQuery} from './public-match-query.mjs';
import {readPublicPortrait} from './player-portrait-archive.ts';
import {readPublicClubKits} from './club-kits.ts';
import { readWorld, type WorldDatabase } from './world-repository.ts';

export interface Env extends AdminEnv, PlayerEnv, CloudflareDeliveryEnv, LocalInboxEnv {
  DB?: WorldDatabase;
}

const json=(status:number,payload:unknown)=>httpJson('public',status,payload);

/**
 * Anonymous public read and separately configured, server-authorized Admin routes.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // A Dev bridge cannot accidentally dispatch credentials or commands to Production.
    const expected=request.headers.get('X-FC-Expected-Pool');
    // Pool markers are reserved application protocol fields; only the canonical name is authorized.
    let unexpectedPool=false;
    request.headers.forEach((_,name)=>{if(/^x-[a-z0-9]+-expected-pool$/i.test(name)&&name.toLowerCase()!=='x-fc-expected-pool')unexpectedPool=true;});
    if(unexpectedPool||(expected!==null&&(expected!=='dev-preview'||env.PLAYER_MODE!=='preview')))return json(503,{error:{code:'environment_unavailable'}});
    if(url.pathname==='/api/dev/club-kits'||url.pathname==='/api/dev/player-photo')return handleAdmin(request,env);
    if(url.pathname==='/api/dev/inbox')return handleLocalInbox(request,env);
    if(url.pathname==='/api/dev/environment'){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      try{
        if(env.PLAYER_MODE!=='preview'||url.search)throw new ApiError(503,'environment_unavailable');
        const c=await resolveAccountConfiguration(request,env,'environment_unavailable');
        return json(200,{schemaVersion:1,pool:'dev-preview',origin:c.origin,sharedWorld:true,separateSignIn:true});
      }catch{return json(503,{error:{code:'environment_unavailable'}})}
    }
    if(url.pathname==='/api/dev/match-players'){
      const previewMode=env.PLAYER_MODE==='preview';
      const denied=routeMethod(request,'GET',previewMode?'account':'public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{
        if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(503,'environment_unavailable');
        const c=await resolveAccountConfiguration(request,env,'environment_unavailable');
        if(request.headers.get('Origin')&&request.headers.get('Origin')!==c.origin)return json(403,{error:{code:'forbidden'}});
        const simulation=request.headers.get('X-FC-DEV-Simulation-Roster');
        if(simulation!==null&&(simulation!=='1'||env.PLAYER_MODE!=='local'||c.origin!=='http://app.localhost:2000'||request.headers.has('Origin')))
          return json(403,{error:{code:'forbidden'}});
        const db=requireDatabase(env.DB);
        if(previewMode){
          await authorizeUnifiedAdmin(db,readSessionCookie(request,c.cookie),Math.floor(Date.now()/1000),'admin.world.read');
          return httpJson('account',200,await readDevMatchPlayerSlots(db,false),{Vary:'Cookie'});
        }
        return json(200,await readDevMatchPlayerSlots(db,simulation==='1'));
      }catch(error){
        if(previewMode&&error instanceof ApiError&&(error.status===401||error.status===403))
          return httpError('account',error,'roster_unavailable');
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:'stale_world'}});
        return json(503,{error:{code:'roster_unavailable'}});
      }
    }
    // D13 is a club resource, but it is private; dispatch before public reads.
    if(trainingRoute(url.pathname))return handlePlayer(request,env);
    if(url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/api/account/')&&!url.pathname.startsWith('/api/admin/')){
      try{await assertEnvironmentPool(env)}catch{return json(503,{error:{code:'environment_unavailable'}})}
    }
    // #858: public handle only, independently of sporting-world publication.
    const userProfile=url.pathname.match(/^\/api\/profiles\/([A-Za-z0-9_]{3,24})$/);
    if(userProfile){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicUserProfile(requireDatabase(env.DB),userProfile[1]));}
      catch(error){if(error instanceof ApiError&&error.code==='profile_not_found')return json(404,{error:{code:error.code}});
       return json(503,{error:{code:'profile_unavailable'}});}
    }
    // #581: anonymous, archive-verified championship index, never Admin data.
    if(url.pathname==='/api/world/history'){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicWorldHistory(requireDatabase(env.DB)))}
      catch(error){
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:'stale_world'}});
        return json(503,{error:{code:'history_unavailable'}});
      }
    }
    if (url.pathname === '/api/world') {
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try {
        return json(200, { world: projectWorld(await readWorld(env.DB)) });
      } catch (error) {
        if (error instanceof ApiError) return json(error.status, { error: { code: error.code } });
        return json(503, { error: { code: 'world_unavailable' } });
      }
    }
    if(url.pathname==='/api/matches'){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      let query;
      try{query=parseMatchDirectoryQuery(url.search)}catch{return json(422,{error:{code:'invalid_public_request'}})}
      try{return json(200,await readMatchDirectory(requireDatabase(env.DB),query.season,query.day))}
      catch(error){
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:error.code}});
        return json(503,{error:{code:'match_unavailable'}});
      }
    }
    const matchList=url.pathname.match(/^\/api\/matches\/seasons\/([1-9][0-9]*)\/competitions\/((?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12]))$/);
    if(matchList){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublishedCompetitionMatches(requireDatabase(env.DB),Number(matchList[1]),matchList[2]))}
      catch(error){
        if(error instanceof ApiError&&(error.code==='not_found'||error.code==='stale_world'))
         return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'match_unavailable'}});
      }
    }
    const matchStatistics=url.pathname.match(/^\/api\/matches\/([1-9][0-9]*)\/stats$/);
    if(matchStatistics){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicMatchStatisticsV1(requireDatabase(env.DB),matchStatistics[1]))}
      catch(error){
        if(error instanceof ApiError&&(error.code==='not_found'||error.code==='stale_world'))return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'match_unavailable'}});
      }
    }
    // Independent receipt-checked public event timeline. Not a simulated result.
    const matchEvents=url.pathname.match(/^\/api\/matches\/([1-9][0-9]*)\/events$/);
    if(matchEvents){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicMatchEventsV1(requireDatabase(env.DB),matchEvents[1]))}
      catch(error){
        if(error instanceof ApiError&&(error.code==='not_found'||error.code==='stale_world'))
         return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'match_unavailable'}});
      }
    }
    const matchDetail=url.pathname.match(/^\/api\/matches\/([1-9][0-9]*)$/);
    if(matchDetail){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicMatch(requireDatabase(env.DB),matchDetail[1]))}
      catch(error){
        if(error instanceof ApiError&&(error.code==='not_found'||error.code==='stale_world'))
         return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'match_unavailable'}});
      }
    }
    // Separate, compact auxiliary Form/position read. Never blocks scoreboard
    // or the independent frozen /stats response.
    const matchContext=url.pathname.match(/^\/api\/matches\/([1-9][0-9]*)\/context$/);
    if(matchContext){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(!Number.isSafeInteger(Number(matchContext[1])))return json(422,{error:{code:'invalid_public_request'}});
      let query;
      try{query=parseMatchContextQuery(url.search)}catch{return json(422,{error:{code:'invalid_public_request'}})}
      try{return json(200,await readPublicMatchContextV1(requireDatabase(env.DB),matchContext[1],query.season,query.competition))}
      catch(error){
        if(error instanceof ApiError&&['invalid_public_request','not_found','stale_world'].includes(error.code))
         return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'match_context_unavailable'}});
      }
    }
    const playerMatches=url.pathname.match(/^\/api\/players\/([1-9][0-9]*)\/matches$/);
    if(playerMatches){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(!Number.isSafeInteger(Number(playerMatches[1])))
        return json(422,{error:{code:'invalid_public_request'}});
      let query;
      try{query=parsePlayerMatchesQuery(url.search)}catch{return json(422,{error:{code:'invalid_public_request'}})}
      try{return json(200,await readPublicPlayerMatchesLineupV1(requireDatabase(env.DB),Number(playerMatches[1]),query))}
      catch(error){
        if(error instanceof ApiError&&['invalid_public_request','player_not_found','stale_world'].includes(error.code))
          return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'player_matches_unavailable'}});
      }
    }
    // D12: read-only projection of published, verified progression evidence.
    const playerProgression=url.pathname.match(/^\/api\/players\/([^/]+)\/progression$/);
    if(playerProgression){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      const id=Number(playerProgression[1]);
      if(!/^[1-9][0-9]*$/.test(playerProgression[1])||!Number.isSafeInteger(id))
        return json(422,{error:{code:'invalid_public_request'}});
      try{
        const query=parsePublicProgressionQuery(url.searchParams);
        const snapshot=await readProgressionSnapshot(requireDatabase(env.DB),id);
        return json(200,projectPublicProgression(snapshot,query,Date.now()));
      }catch(error){
        if(error instanceof ApiError&&['invalid_public_request','player_not_found','stale_world'].includes(error.code))
          return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'player_progression_unavailable'}});
      }
    }
    const playerStats=url.pathname.match(/^\/api\/players\/([1-9][0-9]*)\/stats$/);
    if(playerStats){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search||!Number.isSafeInteger(Number(playerStats[1])))
        return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicPlayerStatsLineupV1(requireDatabase(env.DB),Number(playerStats[1])))}
      catch(error){
        if(error instanceof ApiError&&['player_not_found','stale_world'].includes(error.code))
          return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'player_stats_unavailable'}});
      }
    }
    const playerContractHistory=url.pathname.match(/^\/api\/players\/([1-9][0-9]*)\/contracts$/);
    if(playerContractHistory){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search||!Number.isSafeInteger(Number(playerContractHistory[1])))return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicPlayerContractHistory(requireDatabase(env.DB),Number(playerContractHistory[1])))}
      catch(error){
        if(error instanceof ApiError&&['player_not_found','stale_world','invalid_public_request'].includes(error.code))
          return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'player_contract_history_unavailable'}});
      }
    }
    const playerDetail=url.pathname.match(/^\/api\/players\/([1-9][0-9]*)$/);
    if(playerDetail){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search||!Number.isSafeInteger(Number(playerDetail[1])))return json(422,{error:{code:'invalid_public_request'}});
      try{const data=await readPublicPlayer(requireDatabase(env.DB),Number(playerDetail[1]));return httpJson('public',200,projectCcDetail(data),CC_DETAIL_HEADERS)}
      catch(error){
        if(error instanceof ApiError&&(error.code==='player_not_found'||error.code==='stale_world'))
          return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'players_unavailable'}});
      }
    }
    if (url.pathname === '/api/competitions/coefficients') {
      return handlePublicCoefficients(request, url.searchParams, mode =>
        readSportingCoefficients(requireDatabase(env.DB), { mode }));
    }
    if(url.pathname==='/api/player-names'){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicPlayerNames(requireDatabase(env.DB)))}
      catch(error){
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:'stale_world'}});
        return json(503,{error:{code:'players_unavailable'}});
      }
    }
    if(url.pathname==='/api/players'){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      let query;
      try{query=parsePublicPlayerQuery(url.search)}
      catch{return json(422,{error:{code:'invalid_public_request'}})}
      try{const data=await readPublicPlayers(requireDatabase(env.DB),query.page,query.filters,'cc2');return json(200,projectCcPlayers(data))}
      catch(error){
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:'stale_world'}});
        return json(503,{error:{code:'players_unavailable'}});
      }
    }
    const portrait=url.pathname.match(/^\/api\/players\/([1-9][0-9]{0,8})\/portrait\.webp$/);
    if(portrait){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return await readPublicPortrait(requireDatabase(env.DB),env,Number(portrait[1]),request)}
      catch{return json(503,{error:{code:'portrait_unavailable'}})}
    }
    const clubKits=url.pathname.match(/^\/api\/clubs\/((?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40))\/kits$/);
    if(clubKits){
     const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
     if(url.search)return json(422,{error:{code:'invalid_public_request'}});
     try{return json(200,await readPublicClubKits(requireDatabase(env.DB),clubKits[1]))}catch{return json(503,{error:{code:'club_kits_unavailable'}})}
    }
    const rosterStats=url.pathname.match(/^\/api\/clubs\/((?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40))\/roster\/stats$/);
    if(rosterStats){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search&&!/^\?season=(0|[1-9][0-9]{0,8})$/.test(url.search))return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicRosterStats(requireDatabase(env.DB),rosterStats[1],url.search?Number(url.searchParams.get('season')):null))}
      catch(error){if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:error.code}});
        return json(503,{error:{code:'roster_unavailable'}});}
    }
    const roster=url.pathname.match(/^\/api\/clubs\/([^/]+)\/roster(\/contracts)?$/);
    if(roster){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{
       const db=requireDatabase(env.DB);
       if(roster[2]){const data=await readPublicClubRosterContracts(db,roster[1]);return json(200,projectCcRosterContracts(data))}
       const data=await readPublicClubRoster(db,roster[1]);return json(200,projectCcPlayers(data));
      }
      catch(error){
        if(error instanceof ApiError&&['club_not_found','stale_world'].includes(error.code))
         return json(error.status,{error:{code:error.code}});
        return json(503,{error:{code:'roster_unavailable'}});
      }
    }
    const sporting=url.pathname.match(/^\/api\/competitions\/((?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12]))\/seasons\/([1-9][0-9]*)$/);
    if(sporting){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search||!Number.isSafeInteger(Number(sporting[2])))return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicSportingSeason(requireDatabase(env.DB),sporting[1],Number(sporting[2])))}
      catch(error){
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:'stale_world'}});
        return json(503,{error:{code:'sporting_data_unavailable'}});
      }
    }
    // One canonical, read-only club-season fixture projection.
    const clubFixtures=url.pathname.match(/^\/api\/clubs\/((?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40))\/seasons\/([1-9][0-9]*)\/fixtures$/);
    if(clubFixtures){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search||!Number.isSafeInteger(Number(clubFixtures[2])))return json(422,{error:{code:'invalid_public_request'}});
      try{
        const db=requireDatabase(env.DB),clubKey=clubFixtures[1],season=Number(clubFixtures[2]);
        const projection=await readPublicClubFixtures(db,clubKey,season);
        if(projection.status==='empty'&&projection.reason==='calendar-unpublished'){
          const draw=await readPublishedClubFixturesBeforeCalendar(db,clubKey,season);
          if(draw.fixtures.length){
            if(draw.world.generation!==projection.world.generation||
               draw.world.revision!==projection.world.revision||
               draw.world.seasonNumber!==projection.world.seasonNumber||
               draw.world.day!==projection.world.day||draw.world.phase!==projection.world.phase)
              throw new ApiError(409,'stale_world');
            return json(200,{...projection,status:'partial',reason:null,
              provenance:{kind:'authoritative',resultAuthority:'published-draw-v1',
                sourceRef:'club-fixtures-draw:'+projection.world.generation+':season:'+season+':'+draw.sourceHash},
              data:{season,seasonState:{day:projection.world.day,phase:projection.world.phase},
                competitions:draw.competitions,fixtures:draw.fixtures}});
          }
        }
        return json(200,projection);
      }
      catch(error){
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:'stale_world'}});
        return json(503,{error:{code:'sporting_data_unavailable'}});
      }
    }
    // All verified seasons for a single club in one anonymous read-only response.
    // Keep source authority on the backend; no client fan-out to competitions.
    const clubHistory=url.pathname.match(/^\/api\/clubs\/((?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40))\/history$/);
    if(clubHistory){
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search)return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicClubHistory(requireDatabase(env.DB),clubHistory[1]))}
      catch(error){
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:'stale_world'}});
        return json(503,{error:{code:'sporting_data_unavailable'}});
      }
    }
    const calendar=url.pathname.match(/^\/api\/calendar\/seasons\/([1-9][0-9]*)\/days\/([1-9][0-9]?)$/);
    if(calendar){
      if(Number(calendar[2])>56)return json(404,{error:{code:'not_found'}});
      const denied=routeMethod(request,'GET','public',false);if(denied)return denied;
      if(url.search||!Number.isSafeInteger(Number(calendar[1])))return json(422,{error:{code:'invalid_public_request'}});
      try{return json(200,await readPublicCalendarDay(requireDatabase(env.DB),Number(calendar[1]),Number(calendar[2])))}
      catch(error){
        if(error instanceof ApiError&&error.code==='stale_world')return json(409,{error:{code:'stale_world'}});
        return json(503,{error:{code:'sporting_data_unavailable'}});
      }
    }
    if (url.pathname === '/api/account' || url.pathname.startsWith('/api/account/')) {
      const delivery=env.PLAYER_MODE==='local'?localInboxDeliveries(env):cloudflareEmailDeliveries(env);
      return handlePlayer(request,{
        ...env,
        PLAYER_VERIFICATION_DELIVERY:env.PLAYER_VERIFICATION_DELIVERY??delivery.verification,
        PLAYER_RESET_DELIVERY:env.PLAYER_RESET_DELIVERY??delivery.reset
      });
    }
    // Admin access requires explicit configuration, durable authorization and CSRF.
    if (url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/'))
      return handleAdmin(request,env);
    return json(404, { error: { code: 'not_found' } });
  },
};
