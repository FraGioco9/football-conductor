/// <reference types="vite/client" />
import openingCutover from './fixtures/ordered-opening-cutover.sql?raw';
import {clearTestWorld} from './fixtures/test-world.ts';
import {beforeAll,beforeEach,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {prepareSeason} from '../src/commands.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {initializeAdministrativeEvents} from '../src/admin-calendar-initialize.ts';
import {advanceAdministrativeClockLineupV1 as advanceAdministrativeClock,startAdministrativeClockWithOrderedCutoff,advanceAdministrativeClockWithOrderedCutoff} from '../src/admin-calendar-clock-lineup-v1.ts';
import {stageDomesticCalendar} from '../src/admin-domestic-stage.ts';
import {completeConfirmationEvent} from '../src/admin-calendar-confirm.ts';
import {readWorld} from '../src/world-repository.ts';
import {readAdministrativeCalendar} from '../src/admin-calendar-read.ts';
import {handleAdmin} from '../src/http-admin.ts';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {type AdminSession} from '../src/auth.ts';
import {playerCsrfFor} from '../src/player-auth.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
const bindings=env as any,db=bindings.DB,now=Math.floor(Date.now()/1000),token='f'.repeat(64);
let session:AdminSession,world:Awaited<ReturnType<typeof readWorld>>;
const cmd=()=>({expectedGeneration:world.generation,expectedRevision:world.revision});
beforeAll(async()=>{await applyD1Migrations(db,bindings.TEST_MIGRATIONS)});
beforeEach(async()=>{
 await clearTestWorld(db);
 const csrf=await playerCsrfFor(token);
 session={actor:{id:'clock-operator',email:'clock@example.invalid'},digest:await digestOpaqueToken(token),credentialVersion:1,csrfDigest:await digestOpaqueToken(csrf),unified:{playerId:'clock-player',sessionDigest:await digestOpaqueToken(token),csrfDigest:await digestOpaqueToken(csrf)}};
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(session.actor.id,session.actor.email,'synthetic',now-100).run();
 await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind('clock-player',session.actor.email,'synthetic',1,now-100,'active',now-100,now-100).run();
 await db.prepare('INSERT INTO player_admin_operator_links(player_account_id,legacy_admin_account_id,linked_at) VALUES(?,?,?)').bind('clock-player',session.actor.id,now-100).run();
 await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)').bind(session.digest,'clock-player',1,session.csrfDigest,now-100,now-10,now+1000).run();
 await db.batch(['admin.access','admin.world.read','admin.world.write'].map(permission=>db.prepare('INSERT INTO account_permissions(account_id,permission,granted_at) VALUES(?,?,?)').bind('clock-player',permission,now-100)));
 world=await readWorld(db);
 world=(await prepareSeason(db,session,cmd(),'clock-prepare-synthetic-0001',await loadApprovedSnapshot(),now)).world;
 world=(await initializeAdministrativeEvents(db,session,cmd(),'clock-initialize-synthetic-0001',now)).world;
});
it('activates at day 1 without inventing schedules; confirms both entrants and moves to day 2',async()=>{
 world=(await advanceAdministrativeClock(db,session,'start',cmd(),'clock-start-synthetic-0001',now)).world;
 expect(world).toMatchObject({phase:'active',day:1});
 expect((await db.prepare('SELECT count(*) n FROM season_calendars').first()).n).toBe(0);
 for(const id of ['domestic:entrants','international:entrants']){
  world=(await completeConfirmationEvent(db,session,{...cmd(),eventId:id},'clock-confirm-'+id+'-synthetic',now)).world;
 }
 world=(await advanceAdministrativeClock(db,session,'advance',cmd(),'clock-day2-synthetic-0001',now)).world;
 expect(world.day).toBe(2);
 await expect(advanceAdministrativeClock(db,session,'advance',cmd(),'clock-blocked-day3',now)).rejects.toMatchObject({status:409});
 world=(await stageDomesticCalendar(db,session,cmd(),'clock-explicit-stage',now)).world;
 world=(await advanceAdministrativeClock(db,session,'advance',cmd(),'clock-day3-after-stage',now)).world;
 expect(world.day).toBe(3);
 expect((await db.prepare('SELECT count(*) n FROM season_domestic_stages').first()).n).toBe(1);
 expect((await db.prepare('SELECT count(*) n FROM season_draws').first()).n).toBe(0);
});
it('keeps duplicate start idempotent and refuses stale competing key',async()=>{
 const c=cmd(),r=await advanceAdministrativeClock(db,session,'start',c,'clock-replay-synthetic-0001',now);
 expect(await advanceAdministrativeClock(db,session,'start',c,'clock-replay-synthetic-0001',now)).toEqual(r);
 await expect(advanceAdministrativeClock(db,session,'start',c,'clock-compete-synthetic-0001',now)).rejects.toMatchObject({status:409});
});

it('projects planned and completed milestones for authenticated Admin only',async()=>{
 const planned=await readAdministrativeCalendar(db);
 expect(planned.mode).toBe('administrative');
 expect(planned.events).toHaveLength(8);
 expect(planned.events.find(e=>e.id==='domestic:entrants')).toMatchObject({day:1,status:'scheduled',hasReceipt:false});
 const config={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:'http://localhost:2000'};
 const http=await seedUnifiedAdminHttp(db,session.actor.id,session.actor.email,now,'c'.repeat(64));
 const req=(cookie:string)=>new Request('http://localhost:2000/api/admin/seasons/events',{headers:{Cookie:cookie}});
 expect((await handleAdmin(req(''),config)).status).toBe(401);
 expect((await handleAdmin(req(http.cookie),config)).status).toBe(200);
 world=(await advanceAdministrativeClock(db,session,'start',cmd(),'clock-projection-start-0001',Math.floor(Date.now()/1000))).world;
 world=(await completeConfirmationEvent(db,session,{...cmd(),eventId:'domestic:entrants'},'clock-projection-confirm-0001',Math.floor(Date.now()/1000))).world;
 const after=await readAdministrativeCalendar(db);
 expect(after.events.find(e=>e.id==='domestic:entrants')).toMatchObject({status:'completed',hasReceipt:true,day:1});
 expect(after.events.find(e=>e.id==='international:entrants')).toMatchObject({status:'scheduled',hasReceipt:false});
});

it('commits ordered first cutoff, day entry and receipt as one native D1 batch',async()=>{
 const candidate=openingCutover.split(/(?=^(?:DROP|CREATE) TRIGGER )/m).slice(1);
 expect(candidate).toHaveLength(4);
 await db.batch(candidate.map(sql=>db.prepare(sql)));
 const c=cmd(),digest='a'.repeat(64),key='clock-ordered-cutover-0001';
 const start=()=>startAdministrativeClockWithOrderedCutoff(db,session,c,key,now,digest);
 await db.prepare(`INSERT INTO player_contract_clock_epochs
  (generation,first_tick,baseline_revision,baseline_digest,recorded_at_ms,policy_version)
  VALUES(?,?,?,?,?,'contract-clock-v2')`)
  .bind(world.generation,(world.seasonNumber-1)*56,world.revision,digest,now*1000).run();
 await db.prepare(`CREATE TRIGGER test_ordered_cutoff_failure BEFORE INSERT ON player_contract_day_cutoffs
  BEGIN SELECT RAISE(ABORT,'test seal failure'); END`).run();
 await expect(start()).rejects.toMatchObject({status:503});
 expect(await readWorld(db)).toEqual(world);
 expect(await db.prepare('SELECT id FROM admin_operations WHERE generation=? AND idempotency_key=?').bind(world.generation,key).first()).toBeNull();
 expect(await db.prepare('SELECT tick FROM player_contract_day_cutoffs WHERE generation=?').bind(world.generation).first()).toBeNull();
 await db.prepare('DROP TRIGGER test_ordered_cutoff_failure').run();
 const result=await start();
 expect(result.world).toMatchObject({phase:'active',day:1,revision:c.expectedRevision+1});
 expect(await start()).toEqual(result);
 expect(await db.prepare('SELECT tick,sealed_order,world_revision FROM player_contract_day_cutoffs WHERE generation=?').bind(world.generation).all())
  .toMatchObject({results:[{tick:(world.seasonNumber-1)*56,sealed_order:0,world_revision:result.world.revision}]});
 world=result.world;
 for(const id of ['domestic:entrants','international:entrants']){
  world=(await completeConfirmationEvent(db,session,{...cmd(),eventId:id},'ordered-confirm-'+id,now)).world;
 }
 const day2Source=cmd(),day2Key='clock-ordered-day2-0001';
 const advance=()=>advanceAdministrativeClockWithOrderedCutoff(db,session,day2Source,day2Key,now,digest);
 await db.prepare(`CREATE TRIGGER test_ordered_cutoff_failure BEFORE INSERT ON player_contract_day_cutoffs
  BEGIN SELECT RAISE(ABORT,'test seal failure'); END`).run();
 await expect(advance()).rejects.toMatchObject({status:503});
 expect(await readWorld(db)).toEqual(world);
 expect(await db.prepare('SELECT id FROM admin_operations WHERE generation=? AND idempotency_key=?').bind(world.generation,day2Key).first()).toBeNull();
 await db.prepare('DROP TRIGGER test_ordered_cutoff_failure').run();
 const day2=await advance();
 expect(day2.world).toMatchObject({phase:'active',day:2,revision:day2Source.expectedRevision+1});
 expect(await advance()).toEqual(day2);
 expect(await db.prepare('SELECT tick,sealed_order,world_revision FROM player_contract_day_cutoffs WHERE generation=? ORDER BY tick').bind(world.generation).all())
  .toMatchObject({results:[
   {tick:(world.seasonNumber-1)*56,sealed_order:0,world_revision:result.world.revision},
   {tick:(world.seasonNumber-1)*56+1,sealed_order:0,world_revision:day2.world.revision},
  ]});

});
