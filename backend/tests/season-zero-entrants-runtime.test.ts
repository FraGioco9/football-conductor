import {beforeAll,beforeEach,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {seedUnifiedOperator} from './fixtures/unified-operator.ts';
import {clearTestWorld} from './fixtures/test-world.ts';
import {confirmSeasonZeroEntrants,readSeasonZeroAuthority} from '../src/season-zero-entrants.ts';
import {readAdministrativeCalendar} from '../src/admin-calendar-read.ts';
import {readPublicSportingSeasonLineupV1,readPublicClubHistoryLineupV1} from '../src/public-sporting-read-lineup-v1.ts';
import {readWorld} from '../src/world-repository.ts';
import {prepareSeason} from '../src/commands.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {initializeAdministrativeEvents} from '../src/admin-calendar-initialize.ts';
import {advanceAdministrativeClockLineupV1} from '../src/admin-calendar-clock-lineup-v1.ts';
import {resetWorld} from '../src/reset-world-command.ts';
import {handleAdmin} from '../src/http-admin.ts';
import {playerCsrfFor} from '../src/player-auth.ts';
import {previewPlayerGeneration,commitPlayerGeneration} from '../src/players-generation-command.ts';
import {verifyRetainedOpeningEvidence} from '../src/opening-world-retained.ts';
import {changeClubLicense} from '../src/club-licenses.ts';
import {seedSignedTestTerm} from './fixtures/signed-contracts.ts';
import {completeConfirmationEvent} from '../src/admin-calendar-confirm.ts';
import type {AdminSession} from '../src/auth.ts';

const context=env as any,db=context.DB,now=Math.floor(Date.now()/1000);
let world:Awaited<ReturnType<typeof readWorld>>,session:AdminSession,hash:string;
const meta=()=>({expectedGeneration:world.generation,expectedRevision:world.revision});
const body=(scope:'domestic'|'international')=>({...meta(),scope,snapshotHash:hash});
const approve=async (scope:'domestic'|'international',key:string)=>{
 const outcome=await confirmSeasonZeroEntrants(db,session,body(scope),key,now);
 world=outcome.world;return outcome;
};
beforeAll(async()=>applyD1Migrations(db,context.TEST_MIGRATIONS));
beforeEach(async()=>{
 await clearTestWorld(db);
 session=(await seedUnifiedOperator(db,'zero-test-operator','zero-test-operator@example.invalid',now,'a'.repeat(64))).session;
 world=await readWorld(db);
 hash=(await readSeasonZeroAuthority(db,world)).snapshotHash;
});
it('holds both scopes private until independent authenticated receipt and shows no staged sporting information',async()=>{
 expect((await readPublicSportingSeasonLineupV1(db,'IT-1',1)).status).toBe('empty');
 expect((await readPublicSportingSeasonLineupV1(db,'int-1',1)).status).toBe('empty');
 const club=(await loadApprovedSnapshot()).bindings.find(b=>b.competitionId==='IT-1')!.clubIds[0]!;
 expect(((await readPublicClubHistoryLineupV1(db,club)) as any).data.inaugural).toMatchObject({
  status:'empty',reason:'season-not-prepared',data:null
 });
 expect((await readAdministrativeCalendar(db)).mode).toBe('season-zero');
 expect((await readAdministrativeCalendar(db)).events).toHaveLength(2);
 const domestic=await approve('domestic','zero-approve-domestic-0001');
 const fresh=await readWorld(db);
 expect(fresh).toEqual(domestic.world);
 expect(fresh).toMatchObject({seasonNumber:0,day:0,phase:'unstarted',revision:1});
 const national=await readPublicSportingSeasonLineupV1(db,'IT-1',1) as any;
 expect(national).toMatchObject({status:'partial',reason:null,
  provenance:{kind:'authoritative',resultAuthority:'confirmed-entrants-v1'},
  data:{entrantsOnly:true,season:1,seasonState:{phase:'unstarted',day:0}}});
 expect(national.data.participants).toHaveLength(16);
 expect(Object.keys(national.data).sort()).toEqual(['entrantsOnly','participants','rulesVersion','season','seasonState']);
 expect(national.data.fixtures).toBeUndefined();
 const confirmedClub=((await readPublicClubHistoryLineupV1(db,club)) as any).data.inaugural;
 expect(confirmedClub).toMatchObject({status:'partial',data:{entrantsOnly:true,
  memberships:[{competitionId:'IT-1',category:'domestic',position:null,points:0,nextMatch:null}]
 }});
 expect(confirmedClub.data.memberships).toHaveLength(1);
 expect((await readPublicSportingSeasonLineupV1(db,'int-1',1)).status).toBe('empty');
 const midway=await readAdministrativeCalendar(db);
 expect(midway.events.find(e=>e.scope==='domestic')?.status).toBe('completed');
 expect(midway.events.find(e=>e.scope==='international')?.status).toBe('scheduled');
 await approve('international','zero-approve-international-0001');
 const international=await readPublicSportingSeasonLineupV1(db,'int-1',1) as any;
 expect(international.status).toBe('partial');
 expect(international.data.participants).toHaveLength(24);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM seasons').first())?.n).toBe(0);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM season_calendars').first())?.n).toBe(0);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM season_draws').first())?.n).toBe(0);
});
it('enforces CAS, idempotent replay, hash binding, immutable receipts and stale authority',async()=>{
 await expect(confirmSeasonZeroEntrants(db,session,{...body('domestic'),snapshotHash:'c'.repeat(64)},'zero-wrong-hash-0001',now)).rejects.toMatchObject({status:409});
 const input=body('domestic'),key='zero-idempotent-domestic-0001';
 const first=await confirmSeasonZeroEntrants(db,session,input,key,now);
 world=first.world;
 expect(await confirmSeasonZeroEntrants(db,session,input,key,now)).toEqual(first);
 expect((await readWorld(db)).revision).toBe(1);
 await expect(confirmSeasonZeroEntrants(db,session,input,'zero-second-domestic-0001',now)).rejects.toMatchObject({status:409});
 await expect(confirmSeasonZeroEntrants(db,session,{...input,scope:'international'},'zero-stale-international-0001',now)).rejects.toMatchObject({status:409});
 await expect(confirmSeasonZeroEntrants(db,session,{...input,scope:'international'},key,now)).rejects.toMatchObject({status:409});
 await expect(db.prepare("UPDATE season_zero_approvals SET receipt_hash=? WHERE scope='domestic'").bind('f'.repeat(64)).run()).rejects.toThrow();
 await expect(db.prepare("DELETE FROM season_zero_approvals WHERE scope='domestic'").run()).rejects.toThrow();
 const rows=(await db.prepare('SELECT scope,approved_by,approved_revision FROM season_zero_approvals').all()).results;
 expect(rows).toMatchObject([{scope:'domestic',approved_by:session.actor.id,approved_revision:1}]);
});
it('hands off confirmed scopes into Season 1 official receipts without duplicate confirmation',async()=>{
 await approve('domestic','zero-handoff-domestic-0001');
 const prepared=await prepareSeason(db,session,meta(),'zero-handoff-prepare-0001',await loadApprovedSnapshot(),now);
 world=prepared.world;
 expect((await readPublicSportingSeasonLineupV1(db,'IT-1',1)).status).toBe('empty');
 world=(await initializeAdministrativeEvents(db,session,meta(),'zero-handoff-initialize-0001',now)).world;
 const calendar=await readAdministrativeCalendar(db);
 expect(calendar.mode).toBe('administrative');
 expect(calendar.events.find(e=>e.id==='domestic:entrants')?.status).toBe('completed');
 expect(calendar.events.find(e=>e.id==='domestic:entrants')?.hasReceipt).toBe(true);
 expect(calendar.events.find(e=>e.id==='international:entrants')?.status).toBe('scheduled');
 world=(await advanceAdministrativeClockLineupV1(db,session,'start',meta(),'zero-handoff-start-0001',now)).world;
 expect((await readPublicSportingSeasonLineupV1(db,'IT-1',1)).status).toBe('partial');
 const club=(await loadApprovedSnapshot()).bindings.find(b=>b.competitionId==='IT-1')!.clubIds[0]!;
 const handoffClub=((await readPublicClubHistoryLineupV1(db,club)) as any).data.overviews[0];
 expect(handoffClub).toMatchObject({status:'partial',data:{entrantsOnly:true,
  memberships:[{competitionId:'IT-1',category:'domestic',position:null,points:0,nextMatch:null}]
 }});
 expect((await readPublicSportingSeasonLineupV1(db,'int-1',1)).status).toBe('empty');
 await expect(completeConfirmationEvent(db,session,{...meta(),eventId:'domestic:entrants'},'zero-handoff-repeat-0001',now)).rejects.toMatchObject({status:409});
 world=(await completeConfirmationEvent(db,session,{...meta(),eventId:'international:entrants'},'zero-handoff-international-0001',now)).world;
 expect((await readPublicSportingSeasonLineupV1(db,'int-1',1)).status).toBe('partial');
 world=(await advanceAdministrativeClockLineupV1(db,session,'advance',meta(),'zero-handoff-advance-0001',now)).world;
 expect(world.day).toBe(2);
});
it('rejects forged pre-start completed milestones without a corresponding Season 0 approval',async()=>{
 world=(await prepareSeason(db,session,meta(),'zero-no-approval-prepare-0001',await loadApprovedSnapshot(),now)).world;
 world=(await initializeAdministrativeEvents(db,session,meta(),'zero-no-approval-initialize-0001',now)).world;
 await db.prepare("UPDATE season_admin_events SET status='completed',completed_at=?,receipt_hash=? WHERE season_number=1 AND event_id='domestic:entrants'")
  .bind(now,'f'.repeat(64)).run();
 await expect(advanceAdministrativeClockLineupV1(db,session,'start',meta(),
  'zero-forged-prestart-0001',now)).rejects.toMatchObject({status:422});
 expect((await readWorld(db)).phase).toBe('preparing');
});
it('resets approved but unstarted Season 0 and rotates generation, without leaking old receipts',async()=>{
 const prior=world.generation;
 await approve('international','zero-reset-international-0001');
 world=(await resetWorld(db,session,{...meta(),confirmation:'RESET SEASON 0'},'zero-reset-only-0001',now)).world;
 expect(world).toMatchObject({seasonNumber:0,day:0,phase:'unstarted',revision:0});
 expect(world.generation).not.toBe(prior);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM season_zero_approvals').first())?.n).toBe(0);
 expect((await readPublicSportingSeasonLineupV1(db,'int-1',1)).status).toBe('empty');
 await expect(confirmSeasonZeroEntrants(db,session,{expectedGeneration:prior,expectedRevision:1,scope:'international',snapshotHash:hash},'zero-old-generation-0001',now)).rejects.toMatchObject({status:409});
 await approve('domestic','zero-new-generation-0001');
 expect((await readPublicSportingSeasonLineupV1(db,'IT-1',1)).status).toBe('partial');
});

// All mutations in this scenario are confined to the disposable test Worker/D1.
it('RS03_S0_GUARDED_RESET: approval-only S0 HTTP reset retains population and all unrelated rows',async()=>{
 const origin='http://app.localhost:2000',token='a'.repeat(64),csrf=await playerCsrfFor(token);
 // HTTP authentication refreshes last_seen_at using the actual clock. Direct
 // fixture calls must never pass the earlier suite-level timestamp afterwards.
 const rsNow=()=>Math.floor(Date.now()/1000);
 const approveLive=async(scope:'domestic'|'international',key:string)=>{
  const result=await confirmSeasonZeroEntrants(db,session,body(scope),key,rsNow());
  world=result.world;return result;
 };
 const post=async(path:string,payload:unknown,key?:string,mode='local',csrfValue=csrf)=>{
  const res=await handleAdmin(new Request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:'fc_player_local='+token,'Content-Type':'application/json','X-CSRF-Token':csrfValue,...(key?{'Idempotency-Key':key}:{})},body:JSON.stringify(payload)}),{DB:db,PLAYER_MODE:mode,PLAYER_ORIGIN:origin});
  return {status:res.status,data:await res.json() as any};
 };
 const preview=async()=>{const r=await post('/api/admin/reset/preview',{scopes:['sporting']});expect(r.status).toBe(200);return r.data};
 const input=(p:any)=>({confirmation:p.confirmation,expectedGeneration:p.world.generation,expectedRevision:p.world.revision,expiresAt:p.expiresAt,previewToken:p.previewToken});
 const reset=(p:any,key:string,mode='local',csrfValue=csrf)=>post('/api/admin/world/reset',input(p),key,mode,csrfValue);
 expect(await preview()).toMatchObject({executable:false,blockers:expect.arrayContaining(['reset_prerequisites'])});
 await approveLive('international','rs03-approve-int-00001');
 const draft=await previewPlayerGeneration(db,session,{options:{count:2,seed:'rs03-retained-s0',primaryNationality:'ITA',primaryPosition:'ST'}},rsNow());
 expect(await preview()).toMatchObject({executable:false});
 await commitPlayerGeneration(db,session,{draftId:draft.draftId,confirmation:'GENERATE PLAYERS'},rsNow());
 await changeClubLicense(db,session,{clubKey:'IT-1',accountId:session.unified!.playerId,expectedAccountId:null,expectedVersion:0},rsNow());
 const one=await preview();expect(one).toMatchObject({executable:true,confirmation:'RESET SEASON 0',counts:{season_zero_approvals:1,generated_players:2}});
 await approveLive('domestic','rs03-approve-dom-00001');
 expect((await reset(one,'rs03-stale-approval-00001')).status).toBe(409);
 const two=await preview();expect(two).toMatchObject({executable:true,counts:{season_zero_approvals:2,generated_players:2}});
 expect(Object.keys(two.retainedEvidence.seasonZeroApprovals).sort()).toEqual(['domestic','international']);
 expect((await reset(two,'rs03-production-00001','production')).status).toBeGreaterThanOrEqual(400);
 expect((await reset(two,'rs03-bad-csrf-00001','local','wrong')).status).toBeGreaterThanOrEqual(400);
 const players=(await db.prepare('SELECT id FROM generated_players ORDER BY id').all()).results;
 await seedSignedTestTerm(db,world.generation,players[0].id,'IT-2',0,rsNow(),'rs03-test-term');
 const signed=(await db.prepare('SELECT * FROM player_signed_contracts').all()).results;
 expect(await preview()).toMatchObject({executable:false,blockers:expect.arrayContaining(['contract_generation_guard'])});
 expect((await reset(two,'rs03-contract-block-00001')).status).toBe(409);
 expect((await db.prepare('SELECT * FROM player_signed_contracts').all()).results).toEqual(signed);
 // Remove only the synthetic term using the existing disposable fixture permit.
 await db.batch([db.prepare('INSERT INTO player_reset_permit VALUES(1)'),db.prepare('DELETE FROM player_signed_contracts'),db.prepare('DELETE FROM player_reset_permit')]);
 const current=await preview();
 const tables=(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all()).results.map((r:any)=>r.name as string);
 const dump=async(names:string[])=>Object.fromEntries(await Promise.all(names.map(async n=>{
  const rows=(await db.prepare('SELECT * FROM "'+n+'"').all()).results;
  return [n,(n==='player_sessions'?rows.map((r:any)=>({...r,last_seen_at:0})):rows).sort((a:any,b:any)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))];
 })));
 const retained=tables.filter((t:string)=>!['world_state','season_zero_approvals','admin_operations'].includes(t));
 const allBefore=await dump(tables),kept=await dump(retained),seq=(await db.prepare('SELECT * FROM sqlite_sequence ORDER BY name').all()).results;
 await db.prepare("CREATE TRIGGER rs03_late_abort BEFORE INSERT ON admin_operations WHEN NEW.command='reset-world-v1' BEGIN SELECT RAISE(ABORT,'synthetic late audit failure'); END").run();
 try{expect((await reset(current,'rs03-late-rollback-00001')).status).toBe(503);expect(await dump(tables)).toEqual(allBefore)}finally{await db.prepare('DROP TRIGGER rs03_late_abort').run()}
 expect((await db.prepare('SELECT * FROM sqlite_sequence ORDER BY name').all()).results).toEqual(seq);
 const result=await reset(current,'rs03-success-reset-00001');expect(result.status).toBe(200);
 expect(result.data.world).toMatchObject({seasonNumber:0,day:0,revision:0,phase:'unstarted'});expect(result.data.world.generation).not.toBe(world.generation);
 // The additive LEG-02 pin is the only permitted change inside the retained
 // tables. Assert the exact new row independently of the reset implementation.
 expect(allBefore.player_progression_state).toEqual([]);
 const oldPins=allBefore.deterministic_generation_domains;
 expect(oldPins.filter((r:any)=>r.generation===world.generation)).toHaveLength(1);
 expect(oldPins.some((r:any)=>r.generation===result.data.world.generation)).toBe(false);
 const expectedPins=[...oldPins,{generation:result.data.world.generation,match_slot_version:2,progression_version:2}]
  .sort((a:any,b:any)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 expect(await dump(retained)).toEqual({...kept,deterministic_generation_domains:expectedPins});
 expect((await db.prepare('SELECT * FROM sqlite_sequence ORDER BY name').all()).results).toEqual(seq);
 expect((await db.prepare('SELECT * FROM season_zero_approvals').all()).results).toEqual([]);
 const audit=(await db.prepare('SELECT * FROM admin_operations ORDER BY id').all()).results;
 expect(audit).toHaveLength(allBefore.admin_operations.length+1);
 for(const row of allBefore.admin_operations)expect(audit).toContainEqual(row);
 expect(await verifyRetainedOpeningEvidence(db,current.retainedEvidence,result.data.operationId)).toMatchObject({preservedPlayers:2,metadataRebased:false});
 expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
 const beforeReplay=await dump(tables);
 expect((await reset(current,'rs03-replay-reset-00001')).status).toBe(409);
 expect(await dump(tables)).toEqual(beforeReplay);
 expect(await preview()).toMatchObject({executable:false});
 expect((await readPublicSportingSeasonLineupV1(db,'int-1',1)).status).toBe('empty');
 // New approval plus a real generation-bound coach invitation: preserve the
 // invitation and refuse rotation even without an economic transaction.
 world=result.data.world;await approveLive('domestic','rs03-new-approval-00001');
 const coachPreview=await preview();expect(coachPreview.executable).toBe(true);
 const coachNow=rsNow();
 await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('rs03-coach','rs03-coach@example.invalid','synthetic',1,?,'active',?,?)").bind(coachNow,coachNow,coachNow).run();
 await db.prepare("INSERT INTO club_coach_invitations(id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at) VALUES(?,'IT-1',?,'rs03-coach',1,?,'appointment',1,0,1,?,?)").bind(crypto.randomUUID(),session.unified!.playerId,world.generation,coachNow,coachNow+604800).run();
 const blocked=await dump(tables);
 expect(await preview()).toMatchObject({executable:false});expect((await reset(coachPreview,'rs03-coach-block-00001')).status).toBe(409);
 expect(await dump(tables)).toEqual(blocked);
 console.log('RS03_S0_GUARDED_RESET '+JSON.stringify({approvals:2,playersPreserved:2,retainedTables:retained.length,auditPreserved:true,sequencePreserved:true,rollback:true,staleApproval:true,pendingDraftBlocked:true,emptyS0Blocked:true,contractBlocked:true,coachInvitationBlocked:true,productionBlocked:true,csrfBlocked:true,localOnly:true}));
},120000);
