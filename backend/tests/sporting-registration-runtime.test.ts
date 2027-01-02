import {expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {initializePrivateProgression} from '../src/domain/progression/private-progression-repository.ts';
import {readDailyAdmissionPage} from '../src/domain/progression/daily-event-admission.ts';
import {appendIsolatedDestinationPage,commitIsolatedDestinationMember} from '../src/domain/progression/natural-event-repository.ts';
import {openIsolatedDailyManifest,beginIsolatedDailyProcessing} from '../src/domain/progression/daily-event-manifest-repository.ts';
import {setupDailyProgressionFixture} from './fixtures/daily-progression.ts';

it('freezes and applies daily Training at the registered club while keeping the signed term',async()=>{
 const bindings=env as any,db=bindings.DB as Database;
 await applyD1Migrations(db,bindings.TEST_MIGRATIONS);
 const {world,club,context,rules,training}=await setupDailyProgressionFixture(db);
 const {bindings:competitions}=await loadApprovedSnapshot();
 const receiver=competitions.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds).find(k=>k!==club)!;
 const term=await db.prepare("SELECT id,club_key,annual_salary_cc FROM player_signed_contracts WHERE player_id=1").first<{id:number;club_key:string;annual_salary_cc:number}>();
 expect(term?.club_key).toBe(club);
 await db.prepare('INSERT INTO player_sporting_registrations(id,contract_id,club_key,start_tick,end_tick) VALUES(1,?,?,7,9)')
  .bind(term!.id,receiver).run();

 const admission=await readDailyAdmissionPage(db,world,context,0,1);
 expect(admission.members[0]).toMatchObject({playerId:1,contractId:term!.id,clubKey:receiver,trainingClub:receiver});
 for(const playerId of [2,3,6])await initializePrivateProgression(db,playerId,world,context,1800000000000);
 const {eventId}=await openIsolatedDailyManifest(db,world,context);
 await appendIsolatedDestinationPage(db,world,context,rules,training);
 expect(await db.prepare('SELECT contract_id,club_key,training_club,affiliation_episode FROM progression_daily_manifest WHERE event_id=? AND player_id=1')
  .bind(eventId).first()).toEqual({contract_id:term!.id,club_key:receiver,training_club:receiver,
   affiliation_episode:JSON.stringify([world.generation,receiver,'registration:1'])});
 await beginIsolatedDailyProcessing(db,world,context,rules,training);
 expect(await commitIsolatedDestinationMember(db,1,world,context,rules,training)).toMatchObject({eventId});
 expect(await db.prepare('SELECT id,club_key,annual_salary_cc FROM player_signed_contracts WHERE player_id=1').first()).toEqual(term);
});
