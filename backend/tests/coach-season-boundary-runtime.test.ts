/** #855 focused local native-D1 boundary rehearsal. The actual genesis and
 * Coach journal writer are used. Synthetic Season 1 clock/cohort, deliberately
 * no completed Rewards evidence despite annual genesis enrollment.
 * No remote D1, reset, trigger bypass or fabricated reward completion. */
import {expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {fundOpeningFixture} from './fixtures/opening-funding.ts';
import {seedUnifiedOperator} from './fixtures/unified-operator.ts';
import {createOpaqueToken} from '../src/session-tokens.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {readWorld} from '../src/world-repository.ts';
import {hashText} from '../src/auth.ts';
import {economicAssert,provisionWallet,postFreshCoachSettlement,reconcileEconomy} from '../src/economic-ledger.ts';
import {coachPaydayIdentity,createCoachPaydaySeal} from '../src/club-coach-payday-policy.ts';
import {coachJournalDraft} from '../src/club-coach-posting-policy.ts';
import {executeCoachSeasonBoundary,prepareCoachBoundariesForArchive} from '../src/club-coach-boundary-plans.ts';
import {prepareCoachPaydayCalendarGuards,prepareCoachSeasonBoundaryGuards} from '../src/club-coach-calendar-guards.ts';
import {prepareRenewalFunding} from '../src/club-coach-renewal-funding.ts';

it('blocks incomplete Coach and Rewards evidence and independently rejects an unfunded fixed-wage extension',async()=>{
 const bindings=env as any,db=bindings.DB as Database;
 await applyD1Migrations(db,bindings.TEST_MIGRATIONS);
 const q=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args);
 const now=1000000,opened=now-605000,signed=opened+10;
 const initial=await readWorld(db);
 expect(initial).toMatchObject({seasonNumber:0,day:0,revision:0,phase:'unstarted'});
 expect(await q('SELECT COUNT(*) AS n FROM economic_transactions').first()).toEqual({n:0});
 await fundOpeningFixture(db,opened);
 const {generation}=initial,approved=await loadApprovedSnapshot();
 const clubs=[...new Set(approved.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))].sort().slice(0,6);
 expect(clubs).toHaveLength(6);
 const admin=(await seedUnifiedOperator(db,'coach-boundary','coach-boundary@example.invalid',now-5,createOpaqueToken())).session;
 const access=()=>[economicAssert(db,'SELECT 1')]; // fixture-only setup, not command access
 const config=(await q('SELECT active_version FROM economic_control WHERE id=1').first<{active_version:string}>())!.active_version;
 const account=async(id:string)=>{
  await q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?, 'synthetic',1,?,'active',?,?)",id,id+'@example.invalid',opened,opened,opened).run();
 };
 await account('boundary-alternate');
 type BoundaryTerm={id:string;clubKey:string;coachId:string;presidentId:string;salary:number;autoRenew:number;lastAccess:number;pending:string|null};
 const terms:BoundaryTerm[]=[];
 for(let index=0;index<clubs.length;index++){
  const clubKey=clubs[index],coachId='boundary-coach-'+index,presidentId='boundary-president-'+index;
  const id=crypto.randomUUID(),invitation=crypto.randomUUID(),salary=index===4?60000000:2;
  const autoRenew=index!==2&&index!==5?1:0,lastAccess=index===3?now-604800:now-10;
  await account(coachId);await account(presidentId);
  await provisionWallet(db,coachId,opened,access());
  await db.batch([
   q("INSERT INTO club_license_state VALUES(?,?,1,?,'admin')",clubKey,presidentId,opened),
   q(`INSERT INTO club_coach_invitations
    (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
    VALUES(?,?,?,?,1,?,'appointment',1,?,?,?,?)`,invitation,clubKey,presidentId,coachId,generation,salary,autoRenew,signed-1,signed-1+604800),
   q("UPDATE club_coach_invitations SET status='accepted',resolved_at=? WHERE id=?",signed,invitation),
   q(`INSERT INTO club_coach_contracts
    (id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
    VALUES(?,?,?,?,?,?,1,1,28,1,1,?,?)`,id,clubKey,coachId,invitation,generation,signed,salary,autoRenew),
   q('INSERT INTO account_game_activity VALUES(?,?)',coachId,lastAccess)
  ]);
  let pending:string|null=null;
  if(index<2){
   pending=crypto.randomUUID();const created=index===0?now-20:now-604801;
   await q(`INSERT INTO club_coach_invitations
    (id,club_key,inviter_id,candidate_id,license_version,generation,kind,expected_contract_id,expected_contract_version,
     initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
    VALUES(?,?,?,'boundary-alternate',1,?,'replacement',?,1,1,2,0,?,?)`,pending,clubKey,presidentId,generation,id,created,created+604800).run();
  }
  terms.push({id,clubKey,coachId,presidentId,salary,autoRenew,lastAccess,pending});
 }
 // Synthetic sporting clock only. Genesis already enrolled the annual
 // Rewards hold; intentionally leave actual reward completion absent.
 await db.batch([
  q('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)',generation,approved.participantsHash,approved.rulesHash,JSON.stringify(approved),signed),
  q("UPDATE world_state SET season_number=1,day=28,phase='active',revision=1 WHERE id=1")
 ]);
 const settle=async(term:BoundaryTerm,day:28|56,at:number)=>{
  const identity=coachPaydayIdentity(term.id,generation,{season:1,day});
  const seal=createCoachPaydaySeal({version:1,lastAccessAt:term.lastAccess,cutoffAt:at,annualSalaryBase:term.salary,day});
  const payload=JSON.stringify(seal);
  const event=q(`INSERT INTO club_coach_events
   (id,business_key,request_hash,club_key,contract_id,invitation_id,actor_id,kind,generation,season,day,occurred_at,payload_json)
   VALUES(?,?,?,?,?,NULL,'system:coach-payroll','payday_sealed',?,1,?,?,?)`,
   identity.sealId,identity.sealId,await hashText(JSON.stringify([identity.sealId,at,payload])),term.clubKey,term.id,generation,day,at,payload);
  const receipt=q(`INSERT INTO club_coach_settlements
   (id,contract_id,event_id,kind,generation,season,day,recipient_account_id,amount_base,activity_cutoff_at,inactive,transaction_id,occurred_at)
   VALUES(?,?,?,'payday',?,1,?,?,?,?,?,${seal.amountBase===0?'NULL':'(SELECT id FROM economic_transactions WHERE business_key=?)'},?)`,
   identity.receiptId,term.id,identity.sealId,generation,day,term.coachId,seal.amountBase,at,seal.inactive,...(seal.amountBase===0?[]:[identity.businessKey]),at);
  const pre=economicAssert(db,"SELECT 1 FROM world_state WHERE id=1 AND generation=? AND season_number=1 AND day=? AND phase='active'",[generation,day]);
  const proof=economicAssert(db,'SELECT 1 FROM club_coach_verified_paydays WHERE id=? AND event_id=?',[identity.receiptId,identity.sealId]);
  if(seal.amountBase===0)await db.batch([...access(),pre,event,receipt,proof]);
  else await postFreshCoachSettlement(db,coachJournalDraft({kind:'payday',contractId:term.id,eventId:identity.sealId,clubKey:term.clubKey,coachId:term.coachId,amountBase:seal.amountBase,generation,season:1,day}),
   {actorId:'system:coach-payroll',configVersion:config},{access:access(),preconditions:[pre],beforePosting:[event],afterPosting:[receipt,proof]},at);
 };
 for(const term of terms)await settle(term,28,now-2);
 await q("UPDATE world_state SET day=56,revision=2 WHERE id=1").run();
 const world=await readWorld(db),input=(id:string)=>({contractId:id,generation,season:1,revision:world.revision});
 const state=async()=>Promise.all(['club_coach_contracts','club_coach_events','club_coach_invitations','club_coach_settlements','inbox_messages','economic_transactions','economic_available_balances','payroll_runs','payroll_run_milestones'].map(async name=>(await q('SELECT * FROM '+name+' ORDER BY 1').all()).results));
 for(const term of terms.slice(0,4))await settle(term,56,now);
 const incomplete=await state();
 await expect(prepareCoachPaydayCalendarGuards(db,world,56)).rejects.toMatchObject({code:'coach_payday_pending'});
 await expect(prepareCoachBoundariesForArchive(db,admin,world,now)).rejects.toMatchObject({code:'reward_calendar_pending'});
 expect(await state()).toEqual(incomplete);
 await settle(terms[4],56,now);
 await settle(terms[5],56,now);
 expect(await q('SELECT COUNT(*) AS n FROM club_coach_verified_paydays').first()).toEqual({n:12});
 await db.batch(await prepareCoachPaydayCalendarGuards(db,world,56));
 const before=await state();
 await expect(executeCoachSeasonBoundary(db,admin,{...input(terms[0].id),revision:world.revision-1},now)).rejects.toThrow();
 await expect(prepareCoachBoundariesForArchive(db,admin,world,now)).rejects.toMatchObject({code:'reward_calendar_pending'});
 await expect(prepareCoachSeasonBoundaryGuards(db,world)).rejects.toMatchObject({code:'coach_season_boundary_pending'});
 // The separate trusted renewal funding planner must reject an exact 60m CC
 // annual extension when only 40m CC cash remains. Do not waive the caller's
 // independent Rewards/overall payroll requirements to exercise this branch.
 expect(await q('SELECT available_cc FROM economic_available_balances WHERE id=?','club:'+terms[4].clubKey).first()).toEqual({available_cc:40000000});
 await expect(prepareRenewalFunding(db,world,terms[4].clubKey,terms[4].id,1,terms[4].salary)).rejects.toMatchObject({code:'coach_renewal_funding_unproven'});
 await db.batch(await prepareRenewalFunding(db,world,terms[0].clubKey,terms[0].id,1,2));
 expect(await state()).toEqual(before);
 expect(await readWorld(db)).toEqual(world);
 expect(await q('SELECT COUNT(*) AS n FROM season_archives').first()).toEqual({n:0});
 expect((await reconcileEconomy(db,access())).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);
},120_000);
