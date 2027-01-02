/** #855: separate disposable D1 fixture from the populated migration replay.
 * No shared fixture, remote binding, state reset or bypass of genesis guards. */
import {expect,it} from 'vitest';
import {env} from 'cloudflare:workers';
import type {Database} from '../src/database.ts';
import {applyD1Migrations} from 'cloudflare:test';
import {fundOpeningFixture} from './fixtures/opening-funding.ts';
import {provisionWallet,economicAssert,reconcileEconomy,postEconomicOperation,postFreshEconomicBatch,reserveEconomicFunds} from '../src/economic-ledger.ts';
import {createOpaqueToken,digestOpaqueToken} from '../src/session-tokens.ts';
import {executeCoachFinancialExit,prepareCoachExit} from '../src/club-coach-exit-plans.ts';
import {executeCoachNewTermAcceptance} from '../src/club-coach-invitation-plans.ts';
import {handlePlayer} from '../src/http-player.ts';
import {playerCsrfFor} from '../src/player-auth.ts';
import {prepareExistingCoachCommitments,verifyOpeningCoachCommitments} from '../src/club-coach-funding.ts';
import {readWorld} from '../src/world-repository.ts';
import {seedUnifiedOperator} from './fixtures/unified-operator.ts';
import {changeClubLicense} from '../src/club-licenses.ts';
import {readClubAuthority,readAccountClubAuthority,prepareClubCapabilityGuard,sessionClubAuthority} from '../src/club-role-authority.ts';
import {prepareAccountRoleDeletion} from '../src/club-role-account-deletion.ts';
import type {ClubCapability} from '../src/club-role-policy.ts';
import {hashPassword} from '../src/passwords.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {sendCoachInvitation,resolveCoachInvitationWithoutPayment} from '../src/club-coach-invitation-commands.ts';

it('executes authenticated financial exits in a genuinely funded opening world',async()=>{
 const binding=env as any,db=binding.DB as Database;
 await applyD1Migrations(db,binding.TEST_MIGRATIONS);
 const q=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args);
 const now=Math.floor(Date.now()/1000)-60;
 // Explicitly prove the test starts before any funding or world progression.
 expect(await q('SELECT season_number,day,revision,phase FROM world_state WHERE id=1').first())
  .toEqual({season_number:0,day:0,revision:0,phase:'unstarted'});
 for(const table of ['economic_control','economic_transactions','economic_holds','club_coach_contracts']){
  expect(await q('SELECT COUNT(*) AS n FROM '+table).first()).toEqual({n:0});
 }
 await fundOpeningFixture(db,now);
 const generation=(await q('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
 const session=async(id:string)=>{
  const token=createOpaqueToken(),csrfToken=await playerCsrfFor(token);
  const digest=await digestOpaqueToken(token),csrfDigest=await digestOpaqueToken(csrfToken);
  await db.batch([
   q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?, 'synthetic',1,?,'active',?,?)",id,id+'@example.invalid',now,now,now),
   q("INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,1,?,?,?,?)",digest,id,csrfDigest,now,now,now+3600)
  ]);
  return {actor:{id},digest,csrfDigest,token,csrfToken};
 };
 const president=await session('exit-president'),coach=await session('exit-coach'),outsider=await session('exit-outsider');
 await q("INSERT INTO club_license_state VALUES('IT-1','exit-president',1,?,'admin')",now).run();
 await provisionWallet(db,coach.actor.id,now,[economicAssert(db,'SELECT 1')]);
 const appoint=async(salary:number,at:number)=>{
  const id=crypto.randomUUID(),invitation=crypto.randomUUID();
  await db.batch([
   q(`INSERT INTO club_coach_invitations
    (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
    VALUES(?,'IT-1','exit-president','exit-coach',1,?,'appointment',1,?,0,?,?)`,invitation,generation,salary,at-1,at-1+604800),
   q("UPDATE club_coach_invitations SET status='accepted',resolved_at=? WHERE id=?",at,invitation),
   q(`INSERT INTO club_coach_contracts
    (id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
    VALUES(?,'IT-1','exit-coach',?,?,?,1,1,28,1,1,?,0)`,id,invitation,generation,at,salary),
   q("INSERT INTO account_game_activity(account_id,last_access_at) VALUES('exit-coach',?) ON CONFLICT(account_id) DO UPDATE SET last_access_at=excluded.last_access_at",at)
  ]);
  return id;
 };
 const snapshot=async()=>Promise.all([
  'SELECT * FROM club_coach_contracts ORDER BY id','SELECT * FROM club_coach_events ORDER BY id',
  'SELECT * FROM club_coach_settlements ORDER BY id','SELECT * FROM inbox_messages ORDER BY id',
  'SELECT * FROM club_coach_invitations ORDER BY id',
  'SELECT * FROM economic_transactions ORDER BY id','SELECT * FROM economic_available_balances ORDER BY id'
 ].map(async sql=>(await q(sql).all()).results));
 const balance=async(id:string)=>(await q('SELECT balance_cc FROM economic_available_balances WHERE id=?',id).first<{balance_cc:number}>())!.balance_cc;
 // CRA-04: independent expected sets, never derive the oracle from the
 // production capability constants. This verifies the actual guarded batch,
 // not just a UI hint or authorization by name.
 const presidentCapabilities=['license','finances','club-contracts','academy','coach-appointment','roster'] as const;
 const coachCapabilities=['lineup','tactics','training','roster'] as const;
 const allCapabilities:readonly ClubCapability[]=[...presidentCapabilities,'lineup','tactics','training'];
 const checkCapabilities=async(who:typeof president,club:string,at:number,allowed:readonly ClubCapability[])=>{
  for(const capability of allCapabilities){
   if(allowed.includes(capability)){
    const proof=await prepareClubCapabilityGuard(db,who,club,capability,at);
    expect(proof.capabilities).toEqual(allowed);
    await db.batch(proof.guards);
   }else await expect(prepareClubCapabilityGuard(db,who,club,capability,at)).rejects.toMatchObject({code:'club_role_forbidden'});
  }
 };
 const term=await appoint(2,now+2),initial=await snapshot(),at=now+3;
 const dismissal={contractId:term,expectedVersion:1,action:'dismissed' as const,requestKey:crypto.randomUUID(),confirmed:true};
 await expect(executeCoachFinancialExit(db,outsider,dismissal,at)).rejects.toMatchObject({code:'club_role_forbidden'});
 await expect(executeCoachFinancialExit(db,coach,{...dismissal,action:'resigned'},at)).rejects.toMatchObject({code:'coach_insufficient_settlement_funds'});
 await expect(executeCoachFinancialExit(db,president,{...dismissal,expectedVersion:2},at)).rejects.toThrow();
 expect(await snapshot()).toEqual(initial);
 const wallet=await balance('user:exit-coach'),cash=await balance('club:IT-1');
 const result=await executeCoachFinancialExit(db,president,dismissal,at);
 expect(result).toEqual({contractId:term,kind:'dismissed',version:2});
 expect(await balance('user:exit-coach')).toBe(wallet+2);
 expect(await balance('club:IT-1')).toBe(cash-2);
 const settled=await snapshot();
 expect(await executeCoachFinancialExit(db,president,dismissal,at+1)).toEqual(result);
 await expect(executeCoachFinancialExit(db,president,{...dismissal,confirmed:false},at+1)).rejects.toMatchObject({code:'coach_request_conflict'});
 await expect(executeCoachFinancialExit(db,president,{...dismissal,requestKey:crypto.randomUUID()},at+1)).rejects.toThrow();
 expect(await snapshot()).toEqual(settled);
 const second=await appoint(2,now+5);
 const resign={contractId:second,expectedVersion:1,action:'resigned' as const,requestKey:crypto.randomUUID(),confirmed:true};
 expect(await executeCoachFinancialExit(db,coach,resign,now+6)).toEqual({contractId:second,kind:'resigned',version:2});
 expect(await balance('user:exit-coach')).toBe(wallet+1);
 expect(await balance('club:IT-1')).toBe(cash-1);
 const third=await appoint(0,now+7);
 const zero={...resign,contractId:third,requestKey:crypto.randomUUID()};
 const journalCount=(await q('SELECT COUNT(*) AS n FROM economic_transactions').first<{n:number}>())!.n;
 expect(await executeCoachFinancialExit(db,coach,zero,now+8)).toEqual({contractId:third,kind:'resigned',version:2});
 expect(await q('SELECT amount_base,transaction_id FROM club_coach_settlements WHERE contract_id=?',third).first()).toEqual({amount_base:0,transaction_id:null});
 expect((await q('SELECT COUNT(*) AS n FROM economic_transactions').first<{n:number}>())!.n).toBe(journalCount);
 const final=await snapshot();
 await q('DELETE FROM player_sessions WHERE token_digest=?',coach.digest).run();
 await expect(executeCoachFinancialExit(db,coach,zero,now+9)).rejects.toThrow();
 expect(await snapshot()).toEqual(final);
 expect((await reconcileEconomy(db,[economicAssert(db,'SELECT 1')])).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // Exercise a new genuine appointment through existing invitation creation,
 // real membership/funding evidence and the new acceptance command.
 await q("UPDATE player_accounts SET username='exit_outsider' WHERE id='exit-outsider'").run();
 const offer=async(salary:number,at:number)=>sendCoachInvitation(db,president,'IT-1','exit_outsider',
  {initialSeasons:1,annualSalaryBase:salary,autoRenew:false},crypto.randomUUID(),at);
 const tooExpensive=await offer(1000000000000,now+10),expensiveKey=crypto.randomUUID();
 const beforeExpensive=await snapshot();
 await expect(executeCoachNewTermAcceptance(db,outsider,tooExpensive.invitationId,expensiveKey,now+11)).rejects.toMatchObject({code:'coach_insufficient_funding_proof'});
 expect(await snapshot()).toEqual(beforeExpensive);
 await resolveCoachInvitationWithoutPayment(db,president,tooExpensive.invitationId,'cancel',crypto.randomUUID(),now+12);
 const offered=await offer(2,now+13),acceptKey=crypto.randomUUID(),beforeAcceptance=await snapshot();
 await expect(executeCoachNewTermAcceptance(db,president,offered.invitationId,acceptKey,now+14)).rejects.toMatchObject({code:'coach_invitation_not_found'});
 expect(await snapshot()).toEqual(beforeAcceptance);
 // A late private-notice failure must also roll back wallet creation.
 await q("CREATE TRIGGER fail_coach_accept_notice BEFORE INSERT ON inbox_messages WHEN NEW.template_key='coach.appointment_accepted' BEGIN SELECT RAISE(ABORT,'fixture acceptance rollback'); END").run();
 try{await expect(executeCoachNewTermAcceptance(db,outsider,offered.invitationId,acceptKey,now+14)).rejects.toThrow()}
 finally{await q('DROP TRIGGER fail_coach_accept_notice').run()}
 expect(await snapshot()).toEqual(beforeAcceptance);
 expect(await q("SELECT id FROM economic_accounts WHERE id='user:exit-outsider'").first()).toBeNull();
 const accepted=await executeCoachNewTermAcceptance(db,outsider,offered.invitationId,acceptKey,now+14);
 expect(await balance('user:exit-outsider')).toBe(0);
 expect(accepted).toMatchObject({invitationId:offered.invitationId,kind:'accepted'});
 expect(await q('SELECT coach_id,annual_salary_base,version,closed_at FROM club_coach_contracts WHERE id=?',accepted.contractId).first())
  .toEqual({coach_id:'exit-outsider',annual_salary_base:2,version:1,closed_at:null});
 const messages=(await q("SELECT recipient_account_id,payload_json FROM inbox_messages WHERE template_key='coach.appointment_accepted' ORDER BY recipient_account_id").all()).results;
 expect(messages).toEqual([{recipient_account_id:'exit-outsider',payload_json:'{"clubKey":"IT-1"}'},{recipient_account_id:'exit-president',payload_json:'{"clubKey":"IT-1"}'}]);
 const afterAcceptance=await snapshot();
 expect(await executeCoachNewTermAcceptance(db,outsider,offered.invitationId,acceptKey,now+15)).toEqual(accepted);
 await expect(executeCoachNewTermAcceptance(db,outsider,offered.invitationId,crypto.randomUUID(),now+15)).rejects.toThrow();
 expect(await snapshot()).toEqual(afterAcceptance);
 expect((await q('SELECT COUNT(*) AS n FROM economic_transactions').first<{n:number}>())!.n).toBe(journalCount);
 expect((await reconcileEconomy(db,[economicAssert(db,'SELECT 1')])).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // Replace the funded incumbent whose wallet was provisioned atomically.
 // A late replacement failure must roll back the old term and journal.
 const next=await session('exit-next');
 await q("UPDATE player_accounts SET username='exit_next' WHERE id='exit-next'").run();
 const replacement=await sendCoachInvitation(db,president,'IT-1','exit_next',
  {initialSeasons:1,annualSalaryBase:0,autoRenew:false},crypto.randomUUID(),now+16);
 const replaceKey=crypto.randomUUID(),beforeReplacement=await snapshot();
 await q("CREATE TRIGGER fail_coach_replacement_term BEFORE INSERT ON club_coach_contracts WHEN NEW.coach_id='exit-next' BEGIN SELECT RAISE(ABORT,'fixture replacement rollback'); END").run();
 try{await expect(executeCoachNewTermAcceptance(db,next,replacement.invitationId,replaceKey,now+17)).rejects.toThrow()}
 finally{await q('DROP TRIGGER fail_coach_replacement_term').run()}
 expect(await snapshot()).toEqual(beforeReplacement);
 const replacementCash=await balance('club:IT-1'),oldWallet=await balance('user:exit-outsider');
 const replaced=await executeCoachNewTermAcceptance(db,next,replacement.invitationId,replaceKey,now+18);
 expect(replaced).toMatchObject({invitationId:replacement.invitationId,kind:'accepted'});
 expect(await q('SELECT closed_at,close_reason,version FROM club_coach_contracts WHERE id=?',accepted.contractId).first())
  .toEqual({closed_at:now+18,close_reason:'replaced',version:2});
 expect(await q('SELECT coach_id,annual_salary_base,closed_at FROM club_coach_contracts WHERE id=?',replaced.contractId).first())
  .toEqual({coach_id:'exit-next',annual_salary_base:0,closed_at:null});
 expect(await balance('club:IT-1')).toBe(replacementCash-2);
 expect(await balance('user:exit-outsider')).toBe(oldWallet+2);
 expect(await q("SELECT amount_base,kind FROM club_coach_settlements WHERE contract_id=?",accepted.contractId).first())
  .toEqual({amount_base:2,kind:'dismissal'});
 expect((await q("SELECT recipient_account_id,payload_json FROM inbox_messages WHERE template_key='coach.replaced' ORDER BY recipient_account_id").all()).results)
  .toEqual([{recipient_account_id:'exit-outsider',payload_json:'{"clubKey":"IT-1"}'},{recipient_account_id:'exit-president',payload_json:'{"clubKey":"IT-1"}'}]);
 const afterReplacement=await snapshot();
 expect(await executeCoachNewTermAcceptance(db,next,replacement.invitationId,replaceKey,now+19)).toEqual(replaced);
 expect(await executeCoachNewTermAcceptance(db,outsider,offered.invitationId,acceptKey,now+19)).toEqual(accepted);
 expect(await snapshot()).toEqual(afterReplacement);
 // Zero compensation still requires a genuine closed receipt. The previous
 // Coach may accept a new invitation, but not reopen the historical contract.
 const zeroReplacement=await offer(0,now+20),zeroReplaceKey=crypto.randomUUID();
 const countBeforeZero=(await q('SELECT COUNT(*) AS n FROM economic_transactions').first<{n:number}>())!.n;
 const replacedZero=await executeCoachNewTermAcceptance(db,outsider,zeroReplacement.invitationId,zeroReplaceKey,now+21);
 expect(await q('SELECT amount_base,transaction_id FROM club_coach_settlements WHERE contract_id=?',replaced.contractId).first())
  .toEqual({amount_base:0,transaction_id:null});
 expect(await q('SELECT coach_id,closed_at FROM club_coach_contracts WHERE id=?',replacedZero.contractId).first())
  .toEqual({coach_id:'exit-outsider',closed_at:null});
 expect((await q('SELECT COUNT(*) AS n FROM economic_transactions').first<{n:number}>())!.n).toBe(countBeforeZero);
 expect(await executeCoachNewTermAcceptance(db,next,replacement.invitationId,replaceKey,now+22)).toEqual(replaced);
 expect((await reconcileEconomy(db,[economicAssert(db,'SELECT 1')])).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // Exercise actual HTTP security boundary using the same funded world.
 const origin='http://localhost:2000',httpEnv={DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
 // Keep the reviewed local transport name explicit and shared by all fixture requests.
 const fixtureCookie=(token:string)=>'fc_player_local='+token;
 const post=(path:string,who:typeof president,body:unknown,key:string,csrf=who.csrfToken,requestOrigin=origin)=>
  handlePlayer(new Request(origin+'/api/account/club-roles/'+path,{method:'POST',headers:{Cookie:fixtureCookie(who.token),Origin:requestOrigin,'Content-Type':'application/json','X-CSRF-Token':csrf,'Idempotency-Key':key},body:JSON.stringify(body)}),httpEnv);
 const get=(path:string,who:typeof president)=>handlePlayer(new Request(origin+'/api/account/club-roles/'+path,{headers:{Cookie:fixtureCookie(who.token)}}),httpEnv);
 const exitPath='contracts/'+replacedZero.contractId+'/dismiss',exitKey=crypto.randomUUID(),body={expectedVersion:1,confirmed:true};
 const beforeHttp=await snapshot();
 expect((await get(exitPath,president)).status).toBe(405);
 expect((await post(exitPath,president,body,exitKey,'invalid')).status).toBe(403);
 expect((await post(exitPath+'?extra=1',president,body,exitKey,'invalid')).status).toBe(403);
 const extraQuery=await post(exitPath+'?extra=1',president,body,exitKey);
 expect(extraQuery.status).toBe(422);
 expect(await extraQuery.json()).toEqual({error:{code:'invalid_club_role_request'}});
 expect((await post(exitPath,president,body,exitKey,president.csrfToken,'https://foreign.invalid')).status).toBe(403);
 expect((await post(exitPath,president,{...body,amountBase:0},exitKey)).status).toBe(422);
 expect((await post(exitPath,president,{...body,confirmed:false},exitKey)).status).toBe(422);
 expect((await post(exitPath,outsider,body,exitKey)).status).toBe(403);
 expect(await snapshot()).toEqual(beforeHttp);
 const closed=await post(exitPath,president,body,exitKey);
 expect(closed.status).toBe(200);
 expect(await closed.json()).toEqual({contractId:replacedZero.contractId,kind:'dismissed',version:2});
 const afterHttp=await snapshot();
 expect(await (await post(exitPath,president,body,exitKey)).json()).toEqual({contractId:replacedZero.contractId,kind:'dismissed',version:2});
 expect(await snapshot()).toEqual(afterHttp);
 // With no distinct Coach, the President has both capability sets. The
 // candidate has no sporting authority until actual acceptance.
 const fallbackAt=Math.floor(Date.now()/1000);
 await checkCapabilities(president,'IT-1',fallbackAt,allCapabilities);
 await checkCapabilities(next,'IT-1',fallbackAt,[]);
 const fallbackProof=await prepareClubCapabilityGuard(db,president,'IT-1','tactics',fallbackAt);
 expect(await snapshot()).toEqual(afterHttp);
 const offerBody={clubKey:'IT-1',username:'exit_next',terms:{initialSeasons:1,annualSalaryBase:2,autoRenew:false}};
 expect((await post('invitations',president,{...offerBody,intent:'amendment'},crypto.randomUUID())).status).toBe(422);
 expect((await post('invitations',president,{...offerBody,amountBase:3},crypto.randomUUID())).status).toBe(422);
 const response=await post('invitations',president,offerBody,crypto.randomUUID());
 expect(response.status).toBe(200);
 const newOffer=await response.json() as {invitationId:string};
 const acceptPath='invitations/'+newOffer.invitationId+'/accept',httpKey=crypto.randomUUID();
 const detail=await get('invitations/'+newOffer.invitationId,next);
 expect(detail.status).toBe(200);
 expect((await get('invitations/'+newOffer.invitationId+'?extra=1',next)).status).toBe(422);
 expect((await detail.json() as {actions:string[]}).actions).toContain('accept');
 // CRA-04: invitation detail is party-scoped, not club-roster-scoped.
 // A former Coach and an unrelated verified account cannot read its terms.
 const inviterDetail=await get('invitations/'+newOffer.invitationId,president);
 expect(inviterDetail.status).toBe(200);
 expect(await inviterDetail.json()).toMatchObject({id:newOffer.invitationId,actions:['cancel']});
 for(const nonParty of [outsider]){
  const denied=await get('invitations/'+newOffer.invitationId,nonParty);
  expect(denied.status).toBe(404);
  expect(await denied.json()).toEqual({error:{code:'coach_invitation_not_found'}});
  expect(denied.headers.get('Cache-Control')).toContain('private');
 }
 const pendingHttp=await snapshot();
 expect((await get(acceptPath,next)).status).toBe(405);
 expect((await post(acceptPath,next,{},httpKey,'invalid')).status).toBe(403);
 expect((await post(acceptPath,president,{},httpKey)).status).toBe(404);
 expect((await post(acceptPath,next,{annualSalaryBase:3},httpKey)).status).toBe(422);
 expect(await snapshot()).toEqual(pendingHttp);
 const signedHttp=await post(acceptPath,next,{},httpKey);
 expect(signedHttp.status).toBe(200);
 expect(signedHttp.headers.get('Cache-Control')).toContain('private');
 const acceptedHttp=await signedHttp.json() as {contractId:string;kind:string};
 expect(acceptedHttp.kind).toBe('accepted');
 expect(await q('SELECT annual_salary_base,coach_id,closed_at FROM club_coach_contracts WHERE id=?',acceptedHttp.contractId).first())
  .toEqual({annual_salary_base:2,coach_id:'exit-next',closed_at:null});
 const afterSigned=await snapshot();
 expect(await (await post(acceptPath,next,{},httpKey)).json()).toEqual(acceptedHttp);
 expect(await snapshot()).toEqual(afterSigned);
 // The accepted distinct Coach takes the sporting capabilities, not the
 // President-only functions. The old fallback proof is no longer usable.
 const splitAt=Math.floor(Date.now()/1000);
 await expect(db.batch(fallbackProof.guards)).rejects.toThrow();
 await checkCapabilities(president,'IT-1',splitAt,presidentCapabilities);
 await checkCapabilities(next,'IT-1',splitAt,coachCapabilities);
 await checkCapabilities(outsider,'IT-1',splitAt,[]);
 await checkCapabilities(president,'IT-2',splitAt,[]);
 await checkCapabilities(next,'IT-2',splitAt,[]);
 // Inspect the existing private Profile projection, not a new domain route.
 const privateRoles=async(who:typeof president)=>{
  const response=await handlePlayer(new Request(origin+'/api/account/club-roles',{headers:{Cookie:fixtureCookie(who.token)}}),httpEnv);
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toContain('private');
  return response.json();
 };
 expect(await privateRoles(president)).toMatchObject({authority:{clubKey:'IT-1',effectivePresident:true,effectiveCoach:false,capabilities:presidentCapabilities},contract:{id:acceptedHttp.contractId}});
 expect(await privateRoles(next)).toMatchObject({authority:{clubKey:'IT-1',effectivePresident:false,effectiveCoach:true,capabilities:coachCapabilities},contract:{id:acceptedHttp.contractId},outgoingInvitation:null,canInvite:false});
 expect(await privateRoles(outsider)).toMatchObject({authority:{clubKey:null,capabilities:[]},contract:null,outgoingInvitation:null,canInvite:false});
 expect(await snapshot()).toEqual(afterSigned);
 expect((await reconcileEconomy(db,[economicAssert(db,'SELECT 1')])).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // All generic spending paths must leave the entire signed Coach wage funded.
 const configVersion=(await q('SELECT active_version FROM economic_control WHERE id=1').first<{active_version:string}>())!.active_version;
 const access={access:[economicAssert(db,'SELECT 1')],preconditions:[economicAssert(db,'SELECT 1')]};
 const cashBefore=await balance('club:IT-1'),transfer=(key:string,amountCc:number)=>({businessKey:key,requestKey:key,purpose:'SPORTING_TRANSFER' as const,actorKind:'system' as const,actorId:'fixture',configVersion,sourceId:key,lines:[{accountId:'club:IT-1',amountCc:-amountCc},{accountId:'club:IT-2',amountCc}]});
 const protectedState=await snapshot();
 const opening=await readWorld(db),approved=await loadApprovedSnapshot();
 const clubs=[...new Set(approved.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))];
 const cohortGuard=await verifyOpeningCoachCommitments(db,opening,clubs);
 await db.batch(cohortGuard);
 const proposal={startTick:0,endTick:56,annualSalaryBase:40};
 await db.batch(await prepareExistingCoachCommitments(db,'IT-1',0,proposal,opening));
 await expect(prepareExistingCoachCommitments(db,'IT-1',0,{...proposal,annualSalaryBase:cashBefore},opening)).rejects.toMatchObject({code:'coach_insufficient_funding_proof'});
 expect(await snapshot()).toEqual(protectedState);
 await expect(postEconomicOperation(db,transfer('coach-debit-too-large',cashBefore-1),access,now+23)).rejects.toMatchObject({code:'coach_insufficient_funding_proof'});
 await expect(postFreshEconomicBatch(db,[transfer('coach-batch-one',cashBefore-2),transfer('coach-batch-two',1)],access,now+23)).rejects.toThrow();
 const hold={id:'coach-hold-too-large',accountId:'club:IT-1',purpose:'COMMITMENT' as const,sourceId:'fixture',configVersion,amountCc:cashBefore-1,actorId:'fixture'};
 await expect(reserveEconomicFunds(db,hold,access,now+23)).rejects.toThrow();
 expect(await snapshot()).toEqual(protectedState);
 expect(await q('SELECT COUNT(*) AS n FROM economic_holds WHERE id=?',hold.id).first()).toEqual({n:0});
 await postEconomicOperation(db,transfer('coach-debit-safe',1),access,now+23);
 // Held cash proved Coach cover when it was reserved; spending it must not be counted again.
 const safeHold={...hold,id:'coach-hold-safe',sourceId:'coach-debit-held',amountCc:cashBefore-3};
 await reserveEconomicFunds(db,safeHold,access,now+23);
 await postEconomicOperation(db,{...transfer('coach-debit-held',cashBefore-3),holdId:safeHold.id},access,now+23);
 expect(await balance('club:IT-1')).toBe(2);
 await expect(prepareExistingCoachCommitments(db,'IT-1',0,proposal,opening)).rejects.toMatchObject({code:'coach_insufficient_funding_proof'});
 // The proof acquired before the outgoing journal must not authorize a
 // later publication on its own: the caller also pins ledger cardinality.
 await db.batch(await verifyOpeningCoachCommitments(db,opening,clubs));
 expect(await q('SELECT annual_salary_base FROM club_coach_contracts WHERE id=?',acceptedHttp.contractId).first()).toEqual({annual_salary_base:2});
 expect((await reconcileEconomy(db,access.access)).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // Verify the live custody writer, not a second role store. Same-club
 // acquisition needs separate consent, never implicit Admin custody.
 const roleNow=Math.floor(Date.now()/1000);
 const admin=(await seedUnifiedOperator(db,'coach-role-transition','coach-role-transition@example.invalid',roleNow,createOpaqueToken())).session;
 const replacementPresident=await session('exit-president-next');
 const coachId=next.actor.id,clubKey='IT-1';
 const incumbent=await q('SELECT * FROM club_coach_contracts WHERE id=?',acceptedHttp.contractId).first();
 const roleBefore=await snapshot();
 const custody=(accountId:string|null,expectedAccountId:string|null,expectedVersion:number,club=clubKey)=>
  changeClubLicense(db,admin,{clubKey:club,accountId,expectedAccountId,expectedVersion},roleNow);
 await expect(custody(coachId,president.actor.id,1)).rejects.toMatchObject({code:'coach_license_consent_required'});
 await expect(custody(coachId,null,0,'IT-2')).rejects.toMatchObject({code:'club_role_conflict'});
 await expect(custody(president.actor.id,null,0,'IT-2')).rejects.toMatchObject({code:'club_role_conflict'});
 await expect(prepareAccountRoleDeletion(db,coachId,roleNow)).rejects.toMatchObject({code:'account_active_roles'});
 await expect(prepareAccountRoleDeletion(db,president.actor.id,roleNow)).rejects.toMatchObject({code:'account_active_roles'});
 expect(await snapshot()).toEqual(roleBefore);
 expect((await readClubAuthority(db,clubKey,roleNow)).authority).toMatchObject({presidentAccount:president.actor.id,coachAccount:coachId});
 // CRA-01: an earlier capability proof is not an entitlement to a later batch.
 const presidentProof=await prepareClubCapabilityGuard(db,president,clubKey,'club-contracts',roleNow);
 const coachProof=await prepareClubCapabilityGuard(db,next,clubKey,'training',roleNow);
 await db.batch(presidentProof.guards);
 await db.batch(coachProof.guards);
 await expect(prepareClubCapabilityGuard(db,president,clubKey,'training',roleNow)).rejects.toMatchObject({code:'club_role_forbidden'});
 await expect(prepareClubCapabilityGuard(db,next,clubKey,'club-contracts',roleNow)).rejects.toMatchObject({code:'club_role_forbidden'});
 await expect(prepareClubCapabilityGuard(db,outsider,clubKey,'roster',roleNow)).rejects.toMatchObject({code:'club_role_forbidden'});
 const wrongCredential=await prepareClubCapabilityGuard(db,{...next,digest:president.digest},clubKey,'training',roleNow);
 await expect(db.batch(wrongCredential.guards)).rejects.toThrow();
 // CRA-03: consent must come from the incumbent and pin the exact term,
 // session and custody. A positive plan is not a fulfilled acquisition.
 const acquisition={contractId:acceptedHttp.contractId,expectedVersion:1,action:'license_acquired' as const,requestKey:crypto.randomUUID(),confirmed:true};
 await expect(prepareCoachExit(db,next,{...acquisition,confirmed:false},roleNow)).rejects.toMatchObject({code:'coach_license_consent_required'});
 await expect(prepareCoachExit(db,president,acquisition,roleNow)).rejects.toMatchObject({code:'club_role_forbidden'});
 await expect(prepareCoachExit(db,outsider,acquisition,roleNow)).rejects.toMatchObject({code:'club_role_forbidden'});
 await expect(prepareCoachExit(db,next,{...acquisition,expectedVersion:2},roleNow)).rejects.toMatchObject({code:'stale_coach_contract'});
 const acquisitionPlan=await prepareCoachExit(db,next,acquisition,roleNow);
 if(acquisitionPlan.replay)throw new Error('unexpected acquisition replay');
 expect(acquisitionPlan).toMatchObject({requiresSettlement:false,requiresCustodyFulfillment:true,posting:null,resignationPenaltyBase:null,dismissalBase:null,expectedLicenseVersion:1,expectedLicenseAccount:president.actor.id});
 await db.batch(acquisitionPlan.guards);
 // No actual custody fulfillment is wired. A deliberately aborted batch must
 // leave even the event and proposed closure unapplied.
 await expect(db.batch([...acquisitionPlan.guards,...acquisitionPlan.beforePosting,...acquisitionPlan.afterPosting,economicAssert(db,'SELECT 1 WHERE 0')])).rejects.toThrow();
 expect(await snapshot()).toEqual(roleBefore);
 // CRA-03: a real outgoing replacement proposal must become terminal in
 // the same custody batch, without releasing the incumbent or any wages.
 const custodyOffer=await sendCoachInvitation(db,president,clubKey,'exit_outsider',
  {initialSeasons:1,annualSalaryBase:2,autoRenew:false},crypto.randomUUID(),roleNow);
 const beforeCustody=await snapshot();
 const custodyState=async()=>Promise.all([
  q('SELECT * FROM club_license_state WHERE club_key=?',clubKey).first(),
  q('SELECT * FROM club_license_events WHERE club_key=? ORDER BY version',clubKey).all().then(r=>r.results)
 ]);
 const beforeCustodyState=await custodyState();
 await q("CREATE TRIGGER fail_cra03_custody_notice BEFORE INSERT ON inbox_messages WHEN NEW.template_key='coach.invitation_cancelled' BEGIN SELECT RAISE(ABORT,'fixture custody rollback'); END").run();
 try{await expect(custody(null,president.actor.id,1)).rejects.toMatchObject({code:'club_license_unavailable'})}
 finally{await q('DROP TRIGGER fail_cra03_custody_notice').run()}
 expect(await snapshot()).toEqual(beforeCustody);
 expect(await custodyState()).toEqual(beforeCustodyState);
 await custody(null,president.actor.id,1);
 const afterRevocation=await snapshot();
 expect(await q('SELECT status,resolved_at FROM club_coach_invitations WHERE id=?',custodyOffer.invitationId).first()).toEqual({status:'cancelled',resolved_at:roleNow});
 const terminalId='coach-invitation-terminal:'+custodyOffer.invitationId;
 const licenseReceipt=await q('SELECT id FROM club_license_events WHERE club_key=? AND version=2',clubKey).first<{id:string}>();
 expect(licenseReceipt).not.toBeNull();
 expect(await q("SELECT kind,actor_id,json_extract(payload_json,'$.reason') AS reason,json_extract(payload_json,'$.licenseEventId') AS licenseEventId FROM club_coach_events WHERE id=?",terminalId).first()).toEqual({kind:'cancelled',actor_id:admin.unified!.playerId,reason:'license_changed',licenseEventId:licenseReceipt!.id});
 expect(await q("SELECT recipient_account_id,template_key FROM inbox_messages WHERE source_type='club_coach_event' AND source_id=? ORDER BY recipient_account_id",terminalId).all().then(r=>r.results)).toEqual([
  {recipient_account_id:outsider.actor.id,template_key:'coach.invitation_cancelled'},
  {recipient_account_id:president.actor.id,template_key:'coach.invitation_cancelled'}
 ]);
 expect(await q('SELECT * FROM club_coach_contracts WHERE id=?',acceptedHttp.contractId).first()).toEqual(incumbent);
 expect(afterRevocation[2]).toEqual(beforeCustody[2]); // settlement receipts
 expect(afterRevocation.slice(5)).toEqual(beforeCustody.slice(5)); // journal and available balances
 await expect(custody(null,president.actor.id,1)).rejects.toMatchObject({code:'stale_club_license'});
 await expect(executeCoachNewTermAcceptance(db,outsider,custodyOffer.invitationId,crypto.randomUUID(),roleNow)).rejects.toThrow();
 expect(await snapshot()).toEqual(afterRevocation);
 await expect(db.batch([...acquisitionPlan.guards,...acquisitionPlan.beforePosting,...acquisitionPlan.afterPosting])).rejects.toThrow();
 expect(await snapshot()).toEqual(afterRevocation);
 await expect(db.batch(presidentProof.guards)).rejects.toThrow();
 await expect(db.batch(coachProof.guards)).rejects.toThrow(); // custody evidence changed, even for the retained Coach
 await expect(prepareClubCapabilityGuard(db,president,clubKey,'club-contracts',roleNow)).rejects.toMatchObject({code:'club_role_forbidden'});
 await db.batch((await prepareClubCapabilityGuard(db,next,clubKey,'training',roleNow)).guards);
 expect((await readClubAuthority(db,clubKey,roleNow)).authority).toMatchObject({formalPresident:null,presidentAccount:null,formalCoach:coachId,coachAccount:coachId});
 await checkCapabilities(president,clubKey,roleNow,[]);
 await checkCapabilities(next,clubKey,roleNow,coachCapabilities);
 expect(await privateRoles(president)).toMatchObject({authority:{clubKey:null,capabilities:[]},contract:null,outgoingInvitation:null,canInvite:false});
 expect(await snapshot()).toEqual(afterRevocation);
 await custody(replacementPresident.actor.id,null,2);
 expect((await readClubAuthority(db,clubKey,roleNow)).authority).toMatchObject({formalPresident:replacementPresident.actor.id,presidentAccount:replacementPresident.actor.id,formalCoach:coachId,coachAccount:coachId});
 expect(await q('SELECT * FROM club_coach_contracts WHERE id=?',acceptedHttp.contractId).first()).toEqual(incumbent);
 await checkCapabilities(replacementPresident,clubKey,roleNow,presidentCapabilities);
 await checkCapabilities(next,clubKey,roleNow,coachCapabilities);
 expect((await readAccountClubAuthority(db,president.actor.id,roleNow)).clubKey).toBeNull();
 await expect(db.batch(presidentProof.guards)).rejects.toThrow();
 await db.batch((await prepareClubCapabilityGuard(db,replacementPresident,clubKey,'club-contracts',roleNow)).guards);
 await db.batch((await prepareClubCapabilityGuard(db,next,clubKey,'training',roleNow)).guards);
 // A deletion plan that saw no pending offer cannot remove an account
 // after a concurrent invitation. Retain the immutable historical evidence.
 const candidate=await session('exit-delete-candidate');
 await q("UPDATE player_accounts SET username='exit_delete_candidate' WHERE id=?",candidate.actor.id).run();
 const staleDelete=await prepareAccountRoleDeletion(db,candidate.actor.id,roleNow);
 const pending=await sendCoachInvitation(db,replacementPresident,clubKey,'exit_delete_candidate',
  {initialSeasons:1,annualSalaryBase:2,autoRenew:false},crypto.randomUUID(),roleNow);
 const pendingState=await snapshot();
 await expect(db.batch([...staleDelete.guards,...staleDelete.effects,q('DELETE FROM player_accounts WHERE id=?',candidate.actor.id)])).rejects.toThrow();
 expect(await snapshot()).toEqual(pendingState);
 const deletion=await prepareAccountRoleDeletion(db,candidate.actor.id,roleNow);
 await expect(db.batch([...deletion.guards,...deletion.effects,q('DELETE FROM player_accounts WHERE id=?',candidate.actor.id),economicAssert(db,'SELECT 1 WHERE 0')])).rejects.toThrow();
 expect(await snapshot()).toEqual(pendingState);
 expect(await q('SELECT id FROM player_accounts WHERE id=?',candidate.actor.id).first()).toEqual({id:candidate.actor.id});
 await db.batch([...deletion.guards,...deletion.effects,q('DELETE FROM player_accounts WHERE id=?',candidate.actor.id)]);
 expect(await q('SELECT id FROM player_accounts WHERE id=?',candidate.actor.id).first()).toBeNull();
 expect(await q('SELECT status,candidate_id FROM club_coach_invitations WHERE id=?',pending.invitationId).first()).toEqual({status:'cancelled',candidate_id:candidate.actor.id});
 expect(await q("SELECT kind,actor_id FROM club_coach_events WHERE invitation_id=? AND kind='cancelled'",pending.invitationId).first()).toEqual({kind:'cancelled',actor_id:candidate.actor.id});
 expect(await q("SELECT recipient_account_id FROM inbox_messages WHERE source_id=?",'coach-invitation-terminal:'+pending.invitationId).first()).toEqual({recipient_account_id:replacementPresident.actor.id});
 expect(await q('SELECT * FROM club_coach_contracts WHERE id=?',acceptedHttp.contractId).first()).toEqual(incumbent);
 expect((await reconcileEconomy(db,access.access)).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // High-cardinality candidate, real password-confirmed HTTP deletion.
 // Old per-invitation batches required four statements per offer.
 const many=await session('exit-many-offers');
 const password='Disposable Coach Fixture Password 855';
 await q('UPDATE player_accounts SET password_verifier=? WHERE id=?',await hashPassword(password),many.actor.id).run();
 const manyIds:string[]=[];
 for(const [index,club] of clubs.filter(k=>k!==clubKey).slice(0,32).entries()){
  const owner='exit-many-president-'+index,invitation=crypto.randomUUID();
  await db.batch([
   q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?, 'synthetic',1,?,'active',?,?)",owner,owner+'@example.invalid',roleNow-605000,roleNow-605000,roleNow-605000),
   q("INSERT INTO club_license_state VALUES(?,?,1,?,'admin')",club,owner,roleNow-605000),
   q(`INSERT INTO club_coach_invitations(id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
    VALUES(?,?,?,?,1,?,'appointment',1,0,0,?,?)`,invitation,club,owner,many.actor.id,generation,index%2===0?roleNow-604801:roleNow-10,index%2===0?roleNow-1:roleNow+604790)
  ]);
  manyIds.push(invitation);
 }
 const bounded=await prepareAccountRoleDeletion(db,many.actor.id,roleNow);
 expect(bounded.guards.length+bounded.effects.length).toBe(7);
 const deleteHttp=(pwd:string,csrf=many.csrfToken)=>handlePlayer(new Request(origin+'/api/account/delete',{method:'POST',
  headers:{Cookie:fixtureCookie(many.token),Origin:origin,'Content-Type':'application/json','X-CSRF-Token':csrf},
  body:JSON.stringify({password:pwd,confirmation:'DELETE MY ACCOUNT'})}),httpEnv);
 const manyBefore=await snapshot();
 expect((await deleteHttp('Wrong Disposable Fixture Password')).status).toBe(401);
 expect((await deleteHttp(password,'bad')).status).toBe(403);
 expect(await snapshot()).toEqual(manyBefore);
 const removed=await deleteHttp(password);
 expect(removed.status).toBe(200);expect(await removed.json()).toEqual({deleted:true});
 expect(await q('SELECT id FROM player_accounts WHERE id=?',many.actor.id).first()).toBeNull();
 expect(await q("SELECT status,COUNT(*) AS n FROM club_coach_invitations WHERE candidate_id=? GROUP BY status ORDER BY status",many.actor.id).all().then(r=>r.results)).toEqual([{status:'cancelled',n:16},{status:'expired',n:16}]);
 expect(await q("SELECT COUNT(*) AS n FROM club_coach_events WHERE actor_id=? AND kind IN ('cancelled','expired')",many.actor.id).first()).toEqual({n:32});
 expect(await q("SELECT COUNT(*) AS n FROM inbox_messages m JOIN club_coach_events e ON e.id=m.source_id JOIN club_coach_invitations i ON i.id=e.invitation_id WHERE i.candidate_id=? AND m.recipient_account_id=i.inviter_id",many.actor.id).first()).toEqual({n:32});
 expect(await q("SELECT COUNT(*) AS n FROM club_coach_invitations WHERE id IN (SELECT value FROM json_each(?))",JSON.stringify(manyIds)).first()).toEqual({n:32});
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // Multiple pending proposals reserve no job. Two live acceptance attempts
 // for the same verified candidate must linearize to one contract and wallet.
 const raceCandidate=await session('exit-race-candidate');
 await q("UPDATE player_accounts SET username='exit_race_candidate' WHERE id=?",raceCandidate.actor.id).run();
 const freeClubs=(await q("SELECT value AS club FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM club_license_state l WHERE l.club_key=j.value) AND NOT EXISTS(SELECT 1 FROM club_coach_contracts c WHERE c.club_key=j.value AND c.closed_at IS NULL) ORDER BY value LIMIT 2",JSON.stringify(clubs)).all<{club:string}>()).results;
 expect(freeClubs).toHaveLength(2);
 const raceAt=Math.floor(Date.now()/1000);
 const competing:{clubKey:string;invitationId:string;key:string}[]=[];
 for(const [index,entry] of freeClubs.entries()){
  const owner=await session('exit-race-president-'+index);
  await q("INSERT INTO club_license_state VALUES(?,?,1,?,'admin')",entry.club,owner.actor.id,raceAt).run();
  const proposal=await sendCoachInvitation(db,owner,entry.club,'exit_race_candidate',{initialSeasons:1,annualSalaryBase:2,autoRenew:false},crypto.randomUUID(),raceAt);
  competing.push({clubKey:entry.club,invitationId:proposal.invitationId,key:crypto.randomUUID()});
 }
 const journalBeforeRace=await q('SELECT COUNT(*) AS n FROM economic_transactions').first();
 const results=await Promise.allSettled(competing.map(p=>executeCoachNewTermAcceptance(db,raceCandidate,p.invitationId,p.key,raceAt)));
 const winning=results.flatMap((result,index)=>result.status==='fulfilled'?[{result:result.value,proposal:competing[index]}]:[]);
 expect(winning).toHaveLength(1);
 expect(results.filter(result=>result.status==='rejected')).toHaveLength(1);
 const [{result:win,proposal:winningProposal}]=winning;
 expect(win.invitationId).toBe(winningProposal.invitationId);
 expect(await q('SELECT id,club_key,annual_salary_base,version FROM club_coach_contracts WHERE coach_id=? AND closed_at IS NULL',raceCandidate.actor.id).all().then(r=>r.results)).toEqual([{id:win.contractId,club_key:winningProposal.clubKey,annual_salary_base:2,version:1}]);
 expect(await q("SELECT COUNT(*) AS n FROM economic_accounts WHERE kind='USER_WALLET' AND owner_id=?",raceCandidate.actor.id).first()).toEqual({n:1});
 expect(await balance('user:'+raceCandidate.actor.id)).toBe(0);
 expect(await q("SELECT status,COUNT(*) AS n FROM club_coach_invitations WHERE candidate_id=? GROUP BY status ORDER BY status",raceCandidate.actor.id).all().then(r=>r.results)).toEqual([{status:'accepted',n:1},{status:'pending',n:1}]);
 expect(await q("SELECT COUNT(*) AS n FROM club_coach_events WHERE actor_id=? AND kind='accepted'",raceCandidate.actor.id).first()).toEqual({n:1});
 expect(await q("SELECT COUNT(*) AS n FROM inbox_messages m JOIN club_coach_events e ON e.id=m.source_id WHERE e.actor_id=? AND e.kind='accepted'",raceCandidate.actor.id).first()).toEqual({n:2});
 expect(await q('SELECT COUNT(*) AS n FROM economic_transactions').first()).toEqual(journalBeforeRace);
 const afterRace=await snapshot();
 const replayed=await Promise.all([0,1].map(()=>executeCoachNewTermAcceptance(db,raceCandidate,winningProposal.invitationId,winningProposal.key,raceAt)));
 expect(replayed).toEqual([win,win]);expect(await snapshot()).toEqual(afterRace);
 // CRA-01: credential/session invalidation must fail at the guarded batch,
 // independently of the still-reserved sporting job. All identities and
 // clocks below belong to this disposable migrated D1 fixture.
 const winnerClub=winningProposal.clubKey;
 const sessionAt=async(version:number,expiresAt:number)=>{
  const digest=await digestOpaqueToken(createOpaqueToken()),csrfDigest=await digestOpaqueToken(createOpaqueToken());
  await q('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)',
   digest,raceCandidate.actor.id,version,csrfDigest,raceAt,raceAt,expiresAt).run();
  return {actor:raceCandidate.actor,digest,csrfDigest};
 };
 const expiring=await sessionAt(1,raceAt+1);
 await db.batch((await prepareClubCapabilityGuard(db,expiring,winnerClub,'training',raceAt)).guards);
 const expired=await prepareClubCapabilityGuard(db,expiring,winnerClub,'training',raceAt+1);
 await expect(db.batch(expired.guards)).rejects.toThrow();
 const revoked=await prepareClubCapabilityGuard(db,raceCandidate,winnerClub,'training',raceAt);
 expect(await sessionClubAuthority(db,raceCandidate,raceAt)).toMatchObject({status:'available',clubKey:winnerClub,formalCoach:true,effectiveCoach:true,capabilities:['lineup','tactics','training','roster']});
 await db.batch(revoked.guards);
 await q('DELETE FROM player_sessions WHERE token_digest=?',raceCandidate.digest).run();
 expect(await sessionClubAuthority(db,raceCandidate,raceAt)).toEqual({status:'unavailable',clubKey:null,capabilities:[]});
 await expect(db.batch(revoked.guards)).rejects.toThrow();
 expect((await readClubAuthority(db,winnerClub,raceAt)).authority.coachAccount).toBe(raceCandidate.actor.id);
 const staleCredential=await sessionAt(1,raceAt+3600);
 const oldCredentialProof=await prepareClubCapabilityGuard(db,staleCredential,winnerClub,'training',raceAt);
 await db.batch(oldCredentialProof.guards);
 await q('UPDATE player_accounts SET credential_version=2 WHERE id=?',raceCandidate.actor.id).run();
 await expect(db.batch(oldCredentialProof.guards)).rejects.toThrow();
 const replacementCredential=await sessionAt(2,raceAt+3600);
 const beforeDisable=await prepareClubCapabilityGuard(db,replacementCredential,winnerClub,'training',raceAt);
 await db.batch(beforeDisable.guards);
 await q("UPDATE player_accounts SET status='disabled' WHERE id=?",raceCandidate.actor.id).run();
 await expect(db.batch(beforeDisable.guards)).rejects.toThrow();
 await expect(prepareClubCapabilityGuard(db,replacementCredential,winnerClub,'training',raceAt)).rejects.toMatchObject({code:'club_role_forbidden'});
 const disabledRole=(await readClubAuthority(db,winnerClub,raceAt)).authority;
 expect(disabledRole).toMatchObject({formalCoach:raceCandidate.actor.id,coachAccount:null,coachStatus:'ineligible'});
 expect(disabledRole.presidentAccount).not.toBeNull();
 expect(await snapshot()).toEqual(afterRace);

 // CRA-02: seed two historical signed terms in the disposable funded world.
 // Use real wall-clock HTTP requests against fresh sessions, not client time
 // or fake timers. Seed old timestamps to avoid a seven-day test wait.
 const activityPassword='Disposable Activity Fixture Password 855';
 const activityVerifier=await hashPassword(activityPassword);
 const activityClubs=(await q("SELECT value AS club FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM club_license_state l WHERE l.club_key=j.value) AND NOT EXISTS(SELECT 1 FROM club_coach_contracts c WHERE c.club_key=j.value AND c.closed_at IS NULL) ORDER BY value LIMIT 2",JSON.stringify(clubs)).all<{club:string}>()).results;
 expect(activityClubs).toHaveLength(2);
 for(const [index,entry] of activityClubs.entries()){
  const club=entry.club,ownerId='activity-president-'+index,coachId='activity-coach-'+index;
  const wallNow=Math.floor(Date.now()/1000),signedAt=wallNow-604830,threshold=signedAt+604800;
  const invitation=crypto.randomUUID(),term=crypto.randomUUID();
  const seedIdentity=async(id:string)=>{
   const token=createOpaqueToken(),csrfToken=await playerCsrfFor(token),digest=await digestOpaqueToken(token),csrfDigest=await digestOpaqueToken(csrfToken);
   await db.batch([
    q("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",id,id+'@example.invalid',activityVerifier,signedAt-10,signedAt-10,signedAt-10),
    q("INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,1,?,?,?,?)",digest,id,csrfDigest,wallNow,wallNow,wallNow+3600)
   ]);
   return {actor:{id},digest,csrfDigest,token,csrfToken};
  };
  const owner=await seedIdentity(ownerId),historicalCoach=await seedIdentity(coachId);
  await q('INSERT INTO club_license_state VALUES(?,?,1,?,?)',club,ownerId,signedAt-2,'admin').run();
  await provisionWallet(db,coachId,wallNow,[economicAssert(db,'SELECT 1')]);
  await db.batch([
   q(`INSERT INTO club_coach_invitations
     (id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
     VALUES(?,?,?,?,1,?,'appointment',1,0,1,?,?)`,invitation,club,ownerId,coachId,generation,signedAt-1,signedAt-1+604800),
   q("UPDATE club_coach_invitations SET status='accepted',resolved_at=? WHERE id=?",signedAt,invitation),
   q(`INSERT INTO club_coach_contracts
     (id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
     VALUES(?,?,?,?,?,?,1,1,28,1,1,0,1)`,term,club,coachId,invitation,generation,signedAt),
   q('INSERT INTO account_game_activity(account_id,last_access_at) VALUES(?,?)',coachId,signedAt)
  ]);
  expect((await readClubAuthority(db,club,threshold-1)).authority).toMatchObject({formalCoach:coachId,coachAccount:coachId,coachStatus:'active'});
  expect((await readClubAuthority(db,club,threshold)).authority).toMatchObject({formalCoach:coachId,coachAccount:null,coachStatus:'inactive',presidentAccount:ownerId});
  const readActivity=()=>q('SELECT last_access_at FROM account_game_activity WHERE account_id=?',coachId).first();
  const readTerm=()=>q('SELECT version,auto_renew,renewal_disabled_at,renewal_disabled_reason,closed_at,annual_salary_base FROM club_coach_contracts WHERE id=?',term).first();
  const readAccount=(path:string,who:typeof owner)=>handlePlayer(new Request(origin+'/api/account/'+path,{headers:{Cookie:fixtureCookie(who.token)}}),httpEnv);
  const inactive={status:'available',clubKey:club,formalCoach:true,effectiveCoach:false,coachStatus:'inactive',capabilities:[]};
  const untouched=await snapshot(),termBefore=await readTerm();
  // Inactivity reserves the formal Coach job: no fallback sporting grant.
  await checkCapabilities(historicalCoach,club,wallNow,[]);
  await checkCapabilities(owner,club,wallNow,presidentCapabilities);
  for(const path of ['session','permissions']){
   const response=await readAccount(path,historicalCoach);
   expect(response.status).toBe(200);
   expect(await response.json()).toMatchObject({clubAuthority:inactive});
  }
  const roleDetail=await readAccount('club-roles',historicalCoach);
  expect(roleDetail.status).toBe(200);
  expect(await roleDetail.json()).toMatchObject({authority:{clubKey:club,formalCoach:true,effectiveCoach:false,coachStatus:'inactive',capabilities:[]}});
  const ownerPermissions=await readAccount('permissions',owner);
  expect(ownerPermissions.status).toBe(200);
  expect(await ownerPermissions.json()).toMatchObject({clubAuthority:{status:'available',clubKey:club,effectivePresident:true,effectiveCoach:false,capabilities:['license','finances','club-contracts','academy','coach-appointment','roster']}});
  expect((await get('activity',historicalCoach)).status).toBe(405);
  expect((await post('activity',historicalCoach,{},crypto.randomUUID(),'invalid')).status).toBe(403);
  expect((await post('activity',historicalCoach,{now:signedAt},crypto.randomUUID())).status).toBe(422);
  expect(await readActivity()).toEqual({last_access_at:signedAt});
  expect(await readTerm()).toEqual(termBefore);
  expect(await snapshot()).toEqual(untouched);

  // A failure in a source-bound notification must roll back the entire
  // reactivation, including irreversible opt-out and activity time.
  await q("CREATE TRIGGER fail_cra02_activity_notice BEFORE INSERT ON inbox_messages WHEN NEW.template_key='coach.reactivated' BEGIN SELECT RAISE(ABORT,'fixture activity rollback'); END").run();
  try{
   expect((await post('activity',historicalCoach,{},crypto.randomUUID())).ok).toBe(false);
  }finally{await q('DROP TRIGGER fail_cra02_activity_notice').run()}
  expect(await readActivity()).toEqual({last_access_at:signedAt});
  expect(await readTerm()).toEqual(termBefore);
  expect(await snapshot()).toEqual(untouched);

  const reactivationStart=Math.floor(Date.now()/1000);
  if(index===0){
   const response=await post('activity',historicalCoach,{},crypto.randomUUID());
   expect(response.status).toBe(200);
   expect(await response.json()).toMatchObject({clubAuthority:{status:'available',clubKey:club,formalCoach:true,effectiveCoach:true,coachStatus:'active',capabilities:['lineup','tactics','training','roster']}});
  }else{
   const response=await handlePlayer(new Request(origin+'/api/account/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:coachId+'@example.invalid',password:activityPassword})}),httpEnv);
   expect(response.status).toBe(200);
   expect(await response.json()).toMatchObject({actor:{id:coachId},clubActivityStatus:'recorded'});
  }
  const reactivationEnd=Math.floor(Date.now()/1000);
  const activity=(await q('SELECT last_access_at FROM account_game_activity WHERE account_id=?',coachId).first<{last_access_at:number}>())!.last_access_at;
  expect(activity).toBeGreaterThanOrEqual(reactivationStart);expect(activity).toBeLessThanOrEqual(reactivationEnd);
  expect(await readTerm()).toEqual({version:2,auto_renew:1,renewal_disabled_at:threshold,renewal_disabled_reason:'inactivity',closed_at:null,annual_salary_base:0});
  expect((await readClubAuthority(db,club,reactivationEnd)).authority).toMatchObject({formalCoach:coachId,coachAccount:coachId,coachStatus:'active',presidentAccount:ownerId});
  await checkCapabilities(historicalCoach,club,reactivationEnd,coachCapabilities);
  await checkCapabilities(owner,club,reactivationEnd,presidentCapabilities);
  const events=(await q('SELECT id,kind,occurred_at FROM club_coach_events WHERE contract_id=? ORDER BY kind',term).all<{id:string;kind:string;occurred_at:number}>()).results;
  expect(events.map(e=>({kind:e.kind,occurred_at:e.occurred_at}))).toEqual([{kind:'inactive',occurred_at:threshold},{kind:'reactivated',occurred_at:activity},{kind:'renewal_disabled',occurred_at:threshold}]);
  for(const e of events){
   const deliveries=(await q("SELECT recipient_account_id,template_key FROM inbox_messages WHERE source_type='club_coach_event' AND source_id=? ORDER BY recipient_account_id",e.id).all()).results;
   expect(deliveries).toEqual([{recipient_account_id:coachId,template_key:'coach.'+e.kind},{recipient_account_id:ownerId,template_key:'coach.'+e.kind}].sort((a,b)=>a.recipient_account_id.localeCompare(b.recipient_account_id)));
  }
  const reacted=await snapshot();
  const repeated=await post('activity',historicalCoach,{},crypto.randomUUID());
  expect(repeated.status).toBe(200);
  expect(await snapshot()).toEqual(reacted); // time can refresh, never repeat events/notices or restore renewal
  expect(await readTerm()).toEqual({version:2,auto_renew:1,renewal_disabled_at:threshold,renewal_disabled_reason:'inactivity',closed_at:null,annual_salary_base:0});
 }

 expect((await reconcileEconomy(db,access.access)).ok).toBe(true);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);

 // CRA-03 negative fixture, last by design: simulate incomplete historical
 // evidence in disposable D1, never a production fulfillment command.
 const acquisitionAt=Math.floor(Date.now()/1000);
 const freshAcquisition=await prepareCoachExit(db,next,acquisition,acquisitionAt);
 if(freshAcquisition.replay)throw new Error('unexpected acquisition replay');
 expect(freshAcquisition).toMatchObject({requiresSettlement:false,requiresCustodyFulfillment:true,posting:null,expectedLicenseVersion:3,expectedLicenseAccount:replacementPresident.actor.id});
 const custodyBeforeIncomplete=await q('SELECT * FROM club_license_state WHERE club_key=?',clubKey).first();
 const beforeIncomplete=await snapshot();
 await db.batch([...freshAcquisition.guards,...freshAcquisition.beforePosting]);
 const eventOnly=await snapshot();
 expect(await q('SELECT kind,actor_id,contract_id FROM club_coach_events WHERE id=?',freshAcquisition.eventId).first()).toEqual({kind:'license_acquired',actor_id:next.actor.id,contract_id:acquisition.contractId});
 expect(await q('SELECT closed_at FROM club_coach_contracts WHERE id=?',acquisition.contractId).first()).toEqual({closed_at:null});
 await expect(prepareCoachExit(db,next,acquisition,acquisitionAt)).rejects.toMatchObject({code:'coach_termination_evidence_invalid'});
 await expect(prepareCoachExit(db,next,{...acquisition,confirmed:false},acquisitionAt)).rejects.toMatchObject({code:'coach_request_conflict'});
 expect(await snapshot()).toEqual(eventOnly);
 // Even a matching closed term is insufficient without linked custody proof.
 await db.batch(freshAcquisition.afterPosting);
 const incompleteClosure=await snapshot();
 expect(await q('SELECT version,closed_at,close_reason FROM club_coach_contracts WHERE id=?',acquisition.contractId).first()).toEqual({version:2,closed_at:acquisitionAt,close_reason:'license_acquired'});
 await expect(prepareCoachExit(db,next,acquisition,acquisitionAt)).rejects.toMatchObject({code:'coach_termination_evidence_invalid'});
 expect(await snapshot()).toEqual(incompleteClosure);
 expect(incompleteClosure.slice(2)).toEqual(beforeIncomplete.slice(2)); // settlements, Inbox, invitations, journal, balances
 expect(await q('SELECT * FROM club_license_state WHERE club_key=?',clubKey).first()).toEqual(custodyBeforeIncomplete);
 expect((await q('PRAGMA foreign_key_check').all()).results).toEqual([]);
},120_000);
