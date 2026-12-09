import {beforeAll,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {readWorld} from '../src/world-repository.ts';
import {loadApprovedSnapshot} from '../src/approved-season-one.ts';
import {PROGRESSION_ATTRIBUTES,createProgressionRuleset} from '../src/domain/progression/attribute-xp.ts';
import {createPrivateProgressionContext} from '../src/domain/progression/private-progression-context.ts';
import {initializePrivateProgression,readPrivateProgression} from '../src/domain/progression/private-progression-repository.ts';
import {createNaturalAllocationRules} from '../src/domain/progression/position-allocation.ts';
import {createNaturalNumericalRules} from '../src/domain/progression/natural-development.ts';
import {readClubTrainingConfiguration,reconcileClubTrainingConfiguration,saveClubTrainingConfiguration,freezeIsolatedClubTraining,reconcileTrainingLifecycleClubs,reconcileTrainingLifecyclePage} from '../src/domain/progression/training-configuration-repository.ts';
import {TRAINING_ROSTER_SQL} from '../src/domain/progression/training-authority.ts';
import {readPrivateTraining,projectTrainingSession,trainingReadError} from '../src/domain/progression/training-read-api.ts';
import worker from '../src/index.ts';
import {savePrivateTraining} from '../src/domain/progression/training-save-api.ts';
import {parseTrainingSaveRequest} from '../src/domain/progression/training-save-request.ts';
import {createOpaqueToken,digestOpaqueToken} from '../src/session-tokens.ts';
import {playerCsrfFor} from '../src/player-auth.ts';
import {reconcileTrainingConfiguration} from '../src/domain/progression/training-configuration.ts';
import {commitIsolatedJointEvent,commitIsolatedNaturalEvent,readAttributeProgressionHistory} from '../src/domain/progression/natural-event-repository.ts';
const bindings=env as any,db=bindings.DB as Database;
const core=createProgressionRuleset('isolated-f3-core',Array.from({length:98},(_,i)=>100+(i+1)**2),0);
const weights=createNaturalAllocationRules({essential:150,support:100,additional:65,other:30,outfieldKeeper:3},[0,1500,2500,3200,3600,3800]);
const n=createNaturalNumericalRules({version:'isolated-f3-natural',mode:'isolated-test-only',baseDailyUnits:100000,allocation:weights,aptitudeScale:40,youthDecay:.025,collapseRate:.55});
const t={version:'isolated-f3-training',mode:'isolated-test-only' as const,baseDailyUnits:100000};
const now=Math.floor(Date.now()/1000);
let fixtureSequence=0;
beforeAll(async()=>{await applyD1Migrations(db,bindings.TEST_MIGRATIONS);});
async function fixture(){
 const world=await readWorld(db),snapshot=await loadApprovedSnapshot(),seq=++fixtureSequence;
 const clubs=[...new Set(snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))];
 const club=clubs[seq-1],id=10000+seq*2,freeId=id+1;
 if(!club)throw Error('fixture club unavailable');
 const batch=crypto.randomUUID(),actor='f3-president-'+seq,digest=seq.toString(16).padStart(64,'a'),csrfDigest='b'.repeat(64);
 const session={actor:{id:actor},digest,csrfDigest};
 await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind(actor,actor+'@example.invalid','fixture',1,now-100,'active',now-100,now-100).run();
 await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)').bind(digest,actor,1,csrfDigest,now-100,now-10,now+3600).run();
 await db.prepare('INSERT INTO club_license_state(club_key,account_id,version,updated_at,updated_by) VALUES(?,?,1,?,?)').bind(club,actor,now,actor).run();
 const payload={first_name:'Test',last_name:'Player',nationality:'ITA',primary_position:'ST',secondary_positions:['RW'],height_cm:180,preferred_foot:'right',age:18,initial_age:18,development_aptitude:60,retirement_age:38,career_status:'active',attributes:Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,60]))};
 await db.prepare(`INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at)
 VALUES(?,?,0,'f3-fixture','{}','[]',2,'fixture','committed',1,3,2)`).bind(batch,world.generation).run();
 for(const playerId of [id,freeId])await db.prepare('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,2)').bind(playerId,batch,world.generation,JSON.stringify(payload)).run();
 await db.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
 VALUES(?,?,?,?,0,1,56,125,40,100,200,'contract-draft-v1',125,?)`).bind(id,world.generation,club,now*1000,'f3-term-'+seq).run();
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(19),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const ctx=await createPrivateProgressionContext(core,'isolated-f3-key',key);
 await initializePrivateProgression(db,id,world,ctx,Date.now());
 await initializePrivateProgression(db,freeId,world,ctx,Date.now());
 await db.prepare('INSERT OR IGNORE INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)').bind(world.generation,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now).run();
 await db.prepare("UPDATE world_state SET season_number=1,day=8,phase='active',revision=revision+1 WHERE id=1").run();
 const boundary={generation:world.generation,revision:world.revision+1,season:1,day:8};
 return {club,id,freeId,session,ctx,boundary,payload,snapshot};
}
async function raw(id:number){return (await db.prepare('SELECT payload_json FROM generated_players WHERE id=?').bind(id).first<{payload_json:string}>())!.payload_json;}
async function count(table:string,f:Awaited<ReturnType<typeof fixture>>){
 const clubScoped=table==='club_training_revisions'||table==='club_training_frozen_sessions'||table==='club_training_save_receipts';
 return (await db.prepare('SELECT COUNT(*) n FROM '+table+(clubScoped?' WHERE club_key=?':' WHERE player_id IN (?,?)')).bind(...(clubScoped?[f.club]:[f.id,f.freeId])).first<{n:number}>())!.n;
}
it('persists defaults and whole-config saves with effective President-as-Coach authority, stale and unauthorized rejection',async()=>{
 const f=await fixture(),initial=await reconcileClubTrainingConfiguration(db,f.club);
 expect(initial.configuration.assignments.map(a=>a.playerId)).toEqual([f.id]);
 const read=await readClubTrainingConfiguration(db,f.session,f.club,now);
 expect(read.needsReconciliation).toBe(false);expect(read.configuration).toEqual(initial.configuration);
 const draft={...read.configuration,groups:[...read.configuration.groups,{id:'custom-finishing',name:'Extra',program:'Finishing' as const}]};
 const saved=await saveClubTrainingConfiguration(db,f.session,f.club,now,read,draft);
 expect(saved.configuration.revision).toBe(1);expect(await count('club_training_revisions',f)).toBe(2);
 await expect(saveClubTrainingConfiguration(db,f.session,f.club,now,read,draft)).rejects.toThrow();
 await expect(saveClubTrainingConfiguration(db,{...f.session,actor:{id:'unknown'}},f.club,now,saved,saved.configuration)).rejects.toThrow();
 expect(await count('club_training_revisions',f)).toBe(2);
 await expect(db.prepare('UPDATE club_training_revisions SET config_json=config_json WHERE club_key=?').bind(f.club).run()).rejects.toThrow();
});
it('frozen config stays unchanged after prospective Save, combined receipt has true source labels and replay',async()=>{
 const f=await fixture(),initial=await reconcileClubTrainingConfiguration(db,f.club);
 const focused={...initial.configuration,groups:[...initial.configuration.groups,{id:'custom-finishing',name:'Extra',program:'Finishing' as const}],assignments:initial.configuration.assignments.map(a=>({...a,groupId:'custom-finishing',individual:{mode:'Focus' as const,attribute:'shooting'}}))};
 const saved=await saveClubTrainingConfiguration(db,f.session,f.club,now,initial,focused);
 const freeze=await freezeIsolatedClubTraining(db,f.club,f.boundary);
 expect(freeze.configRevision).toBe(saved.configuration.revision);
 const later={...saved.configuration,assignments:saved.configuration.assignments.map(a=>({...a,individual:{mode:'Focus' as const,attribute:'speed'}}))};
 await saveClubTrainingConfiguration(db,f.session,f.club,now,saved,later);
 expect(await freezeIsolatedClubTraining(db,f.club,f.boundary)).toEqual(freeze);
 await expect(commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,n)).rejects.toThrow();
 const result=await commitIsolatedJointEvent(db,f.id,f.boundary,f.ctx,n,t,f.club);
 const h=await readAttributeProgressionHistory(db,f.id);
 expect(h.changes.find(c=>c.attribute==='shooting')?.sources).toEqual(['Natural Development','Group Training','Individual Training']);
 expect(h.changes.every(c=>c.committedAtMs===result.committedAtMs)).toBe(true);
 expect(await count('player_progression_event_receipts',f)).toBe(1);
 expect(await count('player_training_applied_sessions',f)).toBe(1);
 const payload=await raw(f.id);
 expect(await commitIsolatedJointEvent(db,f.id,f.boundary,f.ctx,n,t,f.club)).toEqual(result);
 expect(await raw(f.id)).toBe(payload);
 await expect(commitIsolatedJointEvent(db,f.id,f.boundary,f.ctx,n,{...t,baseDailyUnits:t.baseDailyUnits+1},f.club)).rejects.toThrow(/conflicting/);
 expect(JSON.stringify(h)).not.toMatch(/freeze_hash|config_revision|payloadHash|development_aptitude|threshold/);
});
it('free agent cannot receive frozen Training; Natural-only remains available, no duplicate daily grant',async()=>{
 const f=await fixture();
 await expect(commitIsolatedNaturalEvent(db,f.id,f.boundary,f.ctx,n)).rejects.toThrow();
 await freezeIsolatedClubTraining(db,f.club,f.boundary);
 await expect(commitIsolatedJointEvent(db,f.freeId,f.boundary,f.ctx,n,t,f.club)).rejects.toThrow(/frozen training roster/);
 await commitIsolatedNaturalEvent(db,f.freeId,f.boundary,f.ctx,n);
 expect(await count('player_training_applied_sessions',f)).toBe(0);
 expect(await count('player_progression_event_receipts',f)).toBe(1);
});
it('stale roster or authority invalidates a draft; departures reconcile without changing private XP',async()=>{
 const f=await fixture(),initial=await reconcileClubTrainingConfiguration(db,f.club);
 const xp=await readPrivateProgression(db,f.id,f.boundary,f.ctx);
 await db.prepare("UPDATE player_signed_contracts SET closed_tick=7,close_reason='release' WHERE player_id=?").bind(f.id).run();
 await expect(saveClubTrainingConfiguration(db,f.session,f.club,now,initial,initial.configuration)).rejects.toThrow(/stale/);
 const reconciled=await reconcileClubTrainingConfiguration(db,f.club);
 expect(reconciled.configuration.assignments).toEqual([]);
 expect(await readPrivateProgression(db,f.id,f.boundary,f.ctx)).toEqual(xp);
 await db.prepare('UPDATE club_license_state SET account_id=NULL,version=2 WHERE club_key=?').bind(f.club).run();
 await expect(saveClubTrainingConfiguration(db,f.session,f.club,now,reconciled,reconciled.configuration)).rejects.toThrow();
});
it('late joint batch failure rolls back history, XP, attributes, index and applied-session link',async()=>{
 const f=await fixture();await freezeIsolatedClubTraining(db,f.club,f.boundary);
 const payload=await raw(f.id),xp=await readPrivateProgression(db,f.id,f.boundary,f.ctx);
 const idx=await db.prepare('SELECT * FROM player_market_values WHERE player_id=?').bind(f.id).first();
 const failing:Database={prepare:s=>db.prepare(s),batch:statements=>db.batch([...statements,db.prepare('INSERT INTO world_state(id,generation) VALUES(2,?)').bind(f.boundary.generation)])};
 await expect(commitIsolatedJointEvent(failing,f.id,f.boundary,f.ctx,n,t,f.club)).rejects.toThrow();
 expect(await raw(f.id)).toBe(payload);expect(await readPrivateProgression(db,f.id,f.boundary,f.ctx)).toEqual(xp);
 expect(await db.prepare('SELECT * FROM player_market_values WHERE player_id=?').bind(f.id).first()).toEqual(idx);
 expect(await count('player_progression_baselines',f)).toBe(2); // both initialized players retain their introduction baseline
 for(const table of ['player_progression_event_receipts','player_attribute_progression_history','player_training_applied_sessions'])expect(await count(table,f)).toBe(0);
});
it('cutoff rejects wrong date and stale player snapshot; immutable freeze prevents retroactive change',async()=>{
 const f=await fixture();
 await expect(freezeIsolatedClubTraining(db,f.club,{...f.boundary,day:7})).rejects.toThrow();
 await expect(freezeIsolatedClubTraining(db,f.club,{...f.boundary,revision:f.boundary.revision+1})).rejects.toThrow();
 await freezeIsolatedClubTraining(db,f.club,f.boundary);
 await expect(db.prepare('DELETE FROM club_training_frozen_sessions WHERE club_key=?').bind(f.club).run()).rejects.toThrow();
 await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.attributes.speed',61) WHERE id=?").bind(f.id).run();
 await expect(commitIsolatedJointEvent(db,f.id,f.boundary,f.ctx,n,t,f.club)).rejects.toThrow();
 expect(await count('player_progression_event_receipts',f)).toBe(0);
});

it('distinct effective Coach alone can save; President reads and an Agent cannot read or save',async()=>{
 const f=await fixture(),initial=await reconcileClubTrainingConfiguration(db,f.club);
 async function account(id:string,digit:string){
  const digest=digit.repeat(64),csrfDigest='c'.repeat(64);
  await db.prepare("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,'fixture',1,?,'active',?,?)").bind(id,id+'@example.invalid',now-100,now-100,now-100).run();
  await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,1,?,?,?,?)').bind(digest,id,csrfDigest,now-100,now-10,now+3600).run();
  return {actor:{id},digest,csrfDigest};
 }
 const coach=await account('f3-coach','d'),agent=await account('f3-agent','e');
 const invitation=crypto.randomUUID(),id=crypto.randomUUID();
 await db.batch([
  db.prepare(`INSERT INTO club_coach_invitations(id,club_key,inviter_id,candidate_id,license_version,generation,kind,initial_seasons,annual_salary_base,auto_renew,created_at,expires_at)
  VALUES(?,?,?,?,1,?,'appointment',1,0,0,?,?)`).bind(invitation,f.club,f.session.actor.id,coach.actor.id,f.boundary.generation,now-1,now-1+604800),
  db.prepare("UPDATE club_coach_invitations SET status='accepted',resolved_at=? WHERE id=?").bind(now,invitation),
  db.prepare(`INSERT INTO club_coach_contracts(id,club_key,coach_id,invitation_id,generation,signed_at,start_season,start_day,first_payday_tick,initial_seasons,end_season,annual_salary_base,auto_renew)
  VALUES(?,?,?,?,?,?,1,8,28,1,1,0,0)`).bind(id,f.club,coach.actor.id,invitation,f.boundary.generation,now),
  db.prepare('INSERT INTO account_game_activity(account_id,last_access_at) VALUES(?,?)').bind(coach.actor.id,now),
  db.prepare("INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(?,?,?,0,?,?)").bind(f.freeId,f.boundary.generation,agent.actor.id,now*1000,'f3-agent-mandate-'+f.freeId)
 ]);
 expect((await readClubTrainingConfiguration(db,f.session,f.club,now)).configuration).toEqual(initial.configuration);
 expect((await readPrivateTraining(db,f.session,f.club,now)).authority).toEqual({canRead:true,canEdit:false,role:'president_read_only'});
 expect((await readPrivateTraining(db,coach,f.club,now)).authority).toEqual({canRead:true,canEdit:true,role:'effective_coach'});
 await expect(readPrivateTraining(db,agent,f.club,now)).rejects.toMatchObject({status:403});
 await expect(saveClubTrainingConfiguration(db,f.session,f.club,now,initial,initial.configuration)).rejects.toThrow();
 await expect(readClubTrainingConfiguration(db,agent,f.club,now)).rejects.toThrow();
 await expect(saveClubTrainingConfiguration(db,agent,f.club,now,initial,initial.configuration)).rejects.toThrow();
 expect((await saveClubTrainingConfiguration(db,coach,f.club,now,initial,initial.configuration)).configuration.revision).toBe(initial.configuration.revision);
 expect(await count('club_training_revisions',f)).toBe(1);
});
it('same-club re-entry after release resets membership rather than restoring old individual choices',async()=>{
 const f=await fixture(),initial=await reconcileClubTrainingConfiguration(db,f.club);
 const focused={...initial.configuration,assignments:initial.configuration.assignments.map(a=>({...a,groupId:'midfielders',individual:{mode:'Focus' as const,attribute:'shooting'}}))};
 const saved=await saveClubTrainingConfiguration(db,f.session,f.club,now,initial,focused);
 await db.prepare("UPDATE player_signed_contracts SET closed_tick=7,close_reason='release' WHERE player_id=?").bind(f.id).run();
 await db.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
 VALUES(?,?,?,?,7,1,56,125,40,100,200,'contract-draft-v1',125,?)`).bind(f.id,f.boundary.generation,f.club,now*1000+1,'f3-reentry-'+f.id).run();
 const next=await reconcileClubTrainingConfiguration(db,f.club);
 expect(next.configuration.assignments[0].affiliationEpisode).not.toBe(saved.configuration.assignments[0].affiliationEpisode);
 expect(next.configuration.assignments[0].groupId).toBe('forwards');
 expect(next.configuration.assignments[0].individual).toEqual({mode:'Position',position:'ST'});
});

it('contiguous signed expiry renewal keeps the canonical affiliation episode and selected training',async()=>{
 const f=await fixture(),initial=await reconcileClubTrainingConfiguration(db,f.club);
 const focused={...initial.configuration,assignments:initial.configuration.assignments.map(a=>({...a,groupId:'midfielders',individual:{mode:'Focus' as const,attribute:'shooting'}}))};
 const saved=await saveClubTrainingConfiguration(db,f.session,f.club,now,initial,focused);
 const first=(await db.prepare(TRAINING_ROSTER_SQL).bind(f.club).all<{player_id:number;contract_id:number;episode_id:number}>()).results[0];
 // Narrow projection-only native lifecycle fixture. No fake season-two authority:
 // actual S1->S2 SQL transition, then canonical roster and pure reconciliation.
 await db.prepare("UPDATE world_state SET day=56,phase='closed',revision=revision+1 WHERE id=1").run();
 await db.batch([
  db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(2,?,?,?,?,?)').bind(f.boundary.generation,f.snapshot.participantsHash,f.snapshot.rulesHash,JSON.stringify(f.snapshot),now),
  db.prepare("UPDATE world_state SET season_number=2,day=0,phase='preparing',revision=revision+1 WHERE id=1")
 ]);
 expect(await db.prepare('SELECT closed_tick,close_reason FROM player_signed_contracts WHERE id=?').bind(first.contract_id).first()).toEqual({closed_tick:56,close_reason:'expiry'});
 await db.prepare(`INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key)
 VALUES(?,?,?,?,56,1,112,125,40,100,200,'contract-draft-v1',125,?)`).bind(f.id,f.boundary.generation,f.club,now*1000+1,'f3-renewal-'+f.id).run();
 const rows=(await db.prepare(TRAINING_ROSTER_SQL).bind(f.club).all<{player_id:number;contract_id:number;episode_id:number;payload_json:string}>()).results;
 expect(rows).toHaveLength(1);expect(rows[0].contract_id).not.toBe(first.contract_id);expect(rows[0].episode_id).toBe(first.episode_id);
 const payload=JSON.parse(rows[0].payload_json);
 const reconciled=reconcileTrainingConfiguration(saved.configuration,[{playerId:f.id,affiliationEpisode:JSON.stringify([f.boundary.generation,f.club,rows[0].episode_id]),primaryPosition:payload.primary_position,secondaryPositions:payload.secondary_positions,attributes:payload.attributes}]);
 expect(reconciled).toEqual(saved.configuration);
});

it('D13 private read: exact public allowlist, deterministic tokens, no Training mutation, current authority and HTTP privacy',async()=>{
 const f=await fixture(),token=createOpaqueToken(),digest=await digestOpaqueToken(token),csrfDigest=await digestOpaqueToken(await playerCsrfFor(token));
 await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,1,?,?,?,?)')
  .bind(digest,f.session.actor.id,csrfDigest,now-100,now-10,now+3600).run();
 const session={...f.session,digest,csrfDigest};
 const pending=await readPrivateTraining(db,session,f.club,now);
 expect(pending.configuration).toEqual({status:'reconciliation_required'});
 expect(await count('club_training_revisions',f)).toBe(0);
 await reconcileClubTrainingConfiguration(db,f.club);
 const first=await readPrivateTraining(db,session,f.club,now);
 expect(first.authority).toEqual({canRead:true,canEdit:true,role:'effective_coach'});
 expect(first.configuration.status).toBe('ready');
 expect(first.version.token).not.toBe(pending.version.token);
 expect(first.version.worldEpoch).toBe(pending.version.worldEpoch);
 expect(first.roster.map(p=>p.id)).toEqual([f.id]);
 expect(first.roster[0].attributes).toEqual(f.payload.attributes);
 expect(Object.keys(first.roster[0]).sort()).toEqual(['id','displayName','nationality','age','affiliationToken','primaryPosition','secondaryPositions','attributes'].sort());
 expect(first.catalog.programs).toHaveLength(23);
 expect(first.catalog.programs.find(p=>p.id==='Defending')).toEqual({id:'Defending',category:'department',targetType:'attributes',attributes:['tackling','marking','positioning','heading','strength','decisions']});
 expect(JSON.stringify(first)).not.toMatch(/development_aptitude|retirement_age|affiliationEpisode|contractId|rosterHash|worldRevision|threshold|freeze_hash|weights|actor_id/);
 expect(await readPrivateTraining(db,session,f.club,now)).toEqual(first);
 expect(await count('club_training_revisions',f)).toBe(1);
 const origin='http://localhost:2000',url=origin+'/api/clubs/'+f.club+'/training';
 const config={...bindings,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
 const get=(cookie?:string,path=url)=>worker.fetch(new Request(path,{headers:{Origin:origin,...(cookie?{Cookie:cookie}:{})}}),config);
 const anonymous=await get();
 expect(anonymous.status).toBe(401);expect(await anonymous.json()).toEqual({error:{code:'authentication_required'}});
 const response=await get('fc_player_local='+token);
 expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toContain('private, no-store');
 expect(await response.json()).toEqual(first);
 expect(response.headers.get('X-CSRF-Token')).toBe(await playerCsrfFor(token));
 const {hashText}=await import('../src/auth.ts');
 const nextToken=createOpaqueToken(),nextDigest=await digestOpaqueToken(nextToken),nextCsrf=await hashText('fc-player-csrf-v2:'+nextToken);
 await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,1,?,?,?,?)')
  .bind(nextDigest,f.session.actor.id,await digestOpaqueToken(nextCsrf),now-100,now-10,now+3600).run();
 const next=await get('fc_player_local='+nextToken);
 expect(next.status).toBe(200);expect(next.headers.get('X-CSRF-Token')).toBe(nextCsrf);
 expect((await get('fc_player_local='+token+'; fc_player_local='+nextToken)).status).toBe(401);
 expect(anonymous.headers.get('X-CSRF-Token')).toBeNull();
 const wrong=await get('fc_player_local='+token,origin+'/api/clubs/INVALID/training');
 expect(wrong.status).toBe(400);expect(await wrong.json()).toEqual({error:{code:'invalid_club_key'}});
 const extraQuery=await get('fc_player_local='+token,url+'?unexpected=1');
 expect(extraQuery.status).toBe(400);expect(await extraQuery.json()).toEqual({error:{code:'invalid_training_request'}});
 const retired=await get('fc_player_local='+token,origin+'/api/player/clubs/'+f.club+'/training');expect(retired.status).toBe(404);
 const wrongMethod=await worker.fetch(new Request(url,{method:'DELETE'}),config);expect(wrongMethod.status).toBe(405);expect(wrongMethod.headers.get('Allow')).toBe('GET, POST');
 await db.prepare('UPDATE club_license_state SET account_id=NULL,version=2 WHERE club_key=?').bind(f.club).run();
 const denied=await get('fc_player_local='+token);
 expect(denied.status).toBe(403);expect(denied.headers.get('Cache-Control')).toContain('no-store');
 expect(await denied.json()).toEqual({error:{code:'training_access_denied'}});
 expect(await count('club_training_revisions',f)).toBe(1);
});
it('D13 session projection distinguishes canonical breaks, durable cutoff and unknown evidence',async()=>{
 const w=await readWorld(db);
 const source={...w,seasonNumber:1,day:7,phase:'active' as const};
 expect(projectTrainingSession(source,[])).toEqual({status:'available',nextSession:{season:1,day:8},changesApplyFrom:{season:1,day:8}});
 const h={day:8,source_revision:source.revision,phase:'Frozen'};
 expect(projectTrainingSession(source,[h])).toEqual({status:'frozen',nextSession:{season:1,day:8},changesApplyFrom:{season:1,day:9}});
 expect(projectTrainingSession(source,[{...h,phase:'Pending'}])).toMatchObject({status:'unavailable',changesApplyFrom:null});
 expect(projectTrainingSession(source,[{...h,source_revision:source.revision+1}])).toMatchObject({status:'unavailable',nextSession:null,changesApplyFrom:null});
 expect(projectTrainingSession({...source,day:31},[])).toEqual({status:'break',nextSession:{season:1,day:34},changesApplyFrom:{season:1,day:34}});
 expect(projectTrainingSession({...source,day:54},[])).toEqual({status:'pending_next_season',nextSession:null,changesApplyFrom:null});
 expect(projectTrainingSession({...source,seasonNumber:0,day:0,phase:'unstarted'},[])).toEqual({status:'not_scheduled',nextSession:null,changesApplyFrom:null});
});

it('D13 private read fails closed when authority changes between prepared evidence and final projection',async()=>{
 const f=await fixture();await reconcileClubTrainingConfiguration(db,f.club);
 let batches=0;
 const racing:Database={prepare:sql=>db.prepare(sql),batch:async statements=>{
  if(++batches===3)await db.prepare('UPDATE club_license_state SET account_id=NULL,version=2 WHERE club_key=?').bind(f.club).run();
  return db.batch(statements);
 }};
 await expect(readPrivateTraining(racing,f.session,f.club,now)).rejects.toThrow();
 expect(batches).toBe(3);
 expect(await count('club_training_revisions',f)).toBe(1);
 expect(trainingReadError(Error('D1_ERROR: CHECK constraint failed: id = 1: SQLITE_CONSTRAINT')).status).toBe(409);
 expect(trainingReadError(Error('D1_ERROR: database unavailable')).status).toBe(503);
});

function saveInput(view:Awaited<ReturnType<typeof readPrivateTraining>>,key:string,program?:string){
 if(view.configuration.status!=='ready')throw Error('fixture not ready');
 const groups=view.configuration.groups!.map(({id,name,program})=>({id,name,program}));
 const customId='custom-finishing';
 const nextGroups=program?[...groups.filter(g=>g.id!==customId),{id:customId,name:'Extra',program}]:groups;
 return parseTrainingSaveRequest({expectedVersion:view.version.token,configuration:{
  groups:nextGroups,
  assignments:view.configuration.assignments!
 }},key);
}
it('D13 Save atomic receipt, replay, changed key conflict, no-op, current projection and revocation',async()=>{
 const f=await fixture();await reconcileClubTrainingConfiguration(db,f.club);
 const before=await readPrivateTraining(db,f.session,f.club,now),key=crypto.randomUUID(),input=saveInput(before,key,'Passing');
 const invalid={...input,configuration:{...input.configuration,groups:input.configuration.groups.map(g=>g.id==='forwards'?{...g,program:'Passing' as const}:g)}};
 await expect(savePrivateTraining(db,f.session,f.club,now,invalid)).rejects.toMatchObject({status:422});
 expect(await count('club_training_save_receipts',f)).toBe(0);
 const saved=await savePrivateTraining(db,f.session,f.club,now,input);
 expect(saved.save).toEqual({status:'saved',replayed:false});
 expect(await count('club_training_revisions',f)).toBe(2);expect(await count('club_training_save_receipts',f)).toBe(1);
 expect((await savePrivateTraining(db,f.session,f.club,now,input)).save).toEqual({status:'saved',replayed:true});
 await expect(savePrivateTraining(db,f.session,f.club,now,saveInput(before,key,'Finishing'))).rejects.toMatchObject({code:'idempotency_conflict'});
 await expect(savePrivateTraining(db,f.session,f.club,now,saveInput(before,crypto.randomUUID(),'Finishing'))).rejects.toMatchObject({code:'training_version_conflict'});
 const noOp=saveInput(saved.training,crypto.randomUUID());
 expect((await savePrivateTraining(db,f.session,f.club,now,noOp)).save).toEqual({status:'unchanged',replayed:false});
 expect((await savePrivateTraining(db,f.session,f.club,now,noOp)).save).toEqual({status:'unchanged',replayed:true});
 expect(await count('club_training_revisions',f)).toBe(2);expect(await count('club_training_save_receipts',f)).toBe(2);
 const later=await savePrivateTraining(db,f.session,f.club,now,saveInput(saved.training,crypto.randomUUID(),'Finishing'));
 expect((await savePrivateTraining(db,f.session,f.club,now,input)).training).toEqual(later.training);
 expect(await count('club_training_revisions',f)).toBe(3);expect(await count('club_training_save_receipts',f)).toBe(3);
 await db.prepare('UPDATE club_license_state SET account_id=NULL,version=2 WHERE club_key=?').bind(f.club).run();
 await expect(savePrivateTraining(db,f.session,f.club,now,input)).rejects.toMatchObject({status:403});
 expect(await count('club_training_save_receipts',f)).toBe(3);
});
it('D13 Save simultaneous duplicate has one revision and receipt, late failure rolls both back',async()=>{
 const f=await fixture();await reconcileClubTrainingConfiguration(db,f.club);
 const before=await readPrivateTraining(db,f.session,f.club,now),input=saveInput(before,crypto.randomUUID(),'Passing');
 const failing:Database={prepare:sql=>db.prepare(sql),batch:statements=>{
  // The actual write batch is the fourth after initial authority, roster and
  // projection reads. Fail only a batch containing the committed write.
  if(++batches===4)return db.batch([...statements,db.prepare('INSERT INTO world_state(id,generation) VALUES(2,?)').bind(f.boundary.generation)]);
  return db.batch(statements);
 }};
 let batches=0;
 await expect(savePrivateTraining(failing,f.session,f.club,now,input)).rejects.toThrow();
 expect(await count('club_training_revisions',f)).toBe(1);expect(await count('club_training_save_receipts',f)).toBe(0);
 const outcomes=await Promise.all([savePrivateTraining(db,f.session,f.club,now,input),savePrivateTraining(db,f.session,f.club,now,input)]);
 expect(outcomes.map(x=>x.save.replayed).sort()).toEqual([false,true]);
 expect(await count('club_training_revisions',f)).toBe(2);expect(await count('club_training_save_receipts',f)).toBe(1);
});
it('D13 POST HTTP requires same origin, CSRF, strict JSON and key; no-store on success and errors',async()=>{
 const f=await fixture();await reconcileClubTrainingConfiguration(db,f.club);
 const token=createOpaqueToken(),digest=await digestOpaqueToken(token),csrf=await playerCsrfFor(token),csrfDigest=await digestOpaqueToken(csrf);
 await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,1,?,?,?,?)')
  .bind(digest,f.session.actor.id,csrfDigest,now-100,now-10,now+3600).run();
 const session={actor:f.session.actor,digest,csrfDigest},before=await readPrivateTraining(db,session,f.club,now);
 const key=crypto.randomUUID(),input=saveInput(before,key,'Passing'),body={expectedVersion:input.expectedVersion,configuration:input.configuration};
 const origin='http://localhost:2000',url=origin+'/api/clubs/'+f.club+'/training',config={...bindings,PLAYER_MODE:'local',PLAYER_ORIGIN:origin};
 const post=(overrides:Record<string,string>={},payload=JSON.stringify(body))=>worker.fetch(new Request(url,{method:'POST',
  headers:{Origin:origin,Cookie:'fc_player_local='+token,'Content-Type':'application/json','X-CSRF-Token':csrf,'Idempotency-Key':key,...overrides},body:payload}),config);
 for(const [headers,status] of [[{'X-CSRF-Token':'bad'},403],[{Origin:'https://other.invalid'},403],[{'Idempotency-Key':'bad'},400],[{'Content-Type':'text/plain'},415]] as const){
  const res=await post(headers);expect(res.status).toBe(status);expect(res.headers.get('Cache-Control')).toContain('no-store');
 }
 expect((await post({},' '.repeat(256*1024+1))).status).toBe(413);
 expect(await count('club_training_revisions',f)).toBe(1);expect(await count('club_training_save_receipts',f)).toBe(0);
 const res=await post();expect(res.status).toBe(200);expect(res.headers.get('Cache-Control')).toContain('private, no-store');
 expect((await res.json() as any).save).toEqual({status:'saved',replayed:false});
 const replay=await post();expect(replay.status).toBe(200);expect((await replay.json() as any).save.replayed).toBe(true);
 expect(await count('club_training_revisions',f)).toBe(2);expect(await count('club_training_save_receipts',f)).toBe(1);
});

it('D13 Save preserves current generation, rejects a competing changed payload, and receipts cannot be replaced',async()=>{
 const f=await fixture();await reconcileClubTrainingConfiguration(db,f.club);
 const before=await readPrivateTraining(db,f.session,f.club,now);
 const a=saveInput(before,crypto.randomUUID(),'Passing'),b=saveInput(before,crypto.randomUUID(),'Finishing');
 const results=await Promise.allSettled([savePrivateTraining(db,f.session,f.club,now,a),savePrivateTraining(db,f.session,f.club,now,b)]);
 expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);
 expect(await count('club_training_revisions',f)).toBe(2);expect(await count('club_training_save_receipts',f)).toBe(1);
 const receipt=await db.prepare('SELECT * FROM club_training_save_receipts WHERE club_key=?').bind(f.club).first();
 expect(receipt).not.toBeNull();
 await expect(db.prepare('INSERT OR REPLACE INTO club_training_save_receipts SELECT * FROM club_training_save_receipts WHERE club_key=?').bind(f.club).run()).rejects.toThrow();
 await expect(db.prepare('UPDATE club_training_save_receipts SET request_hash=request_hash WHERE club_key=?').bind(f.club).run()).rejects.toThrow();
 await expect(db.prepare('DELETE FROM club_training_save_receipts WHERE club_key=?').bind(f.club).run()).rejects.toThrow();
 expect(await db.prepare('SELECT * FROM club_training_save_receipts WHERE club_key=?').bind(f.club).first()).toEqual(receipt);
});

it('D13 lifecycle affected clubs and bounded recovery initialize passive clubs, replay without a revision and reject stale scope',async()=>{
 const f=await fixture(),world=await readWorld(db);
 const clubs=[...new Set(f.snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))].sort();
 expect(clubs).toHaveLength(256);
 const result=await reconcileTrainingLifecycleClubs(db,world,[f.club]);
 expect(result).toEqual([{clubKey:f.club,revision:0,changed:true,members:1}]);
 const page=await reconcileTrainingLifecyclePage(db,world,null,4);
 expect(page.totalClubs).toBe(256);expect(page.clubs.map(c=>c.clubKey)).toEqual(clubs.slice(0,4));expect(page.nextClubKey).toBe(clubs[3]);
 const again=await reconcileTrainingLifecyclePage(db,world,null,4);
 expect(again.clubs.every(c=>!c.changed)).toBe(true);
 expect((await reconcileTrainingLifecycleClubs(db,world,[f.club]))[0].changed).toBe(false);
 const last=await reconcileTrainingLifecyclePage(db,world,clubs[254],4);
 expect(last.clubs.map(c=>c.clubKey)).toEqual([clubs[255]]);expect(last.nextClubKey).toBeNull();
 await expect(reconcileTrainingLifecyclePage(db,{...world,revision:world.revision+1})).rejects.toThrow(/stale/);
 await expect(reconcileTrainingLifecyclePage(db,world,'INVALID')).rejects.toThrow(/cursor/);
 await expect(reconcileTrainingLifecyclePage(db,world,null,5)).rejects.toThrow(/size/);
 await expect(reconcileTrainingLifecycleClubs(db,world,['INVALID'])).rejects.toThrow(/inactive/);
 expect(await readWorld(db)).toEqual(world);
});
it('D13 lifecycle recovery removes departures, preserves frozen input and is idempotent across retries',async()=>{
 const f=await fixture(),world=await readWorld(db);
 await reconcileTrainingLifecycleClubs(db,world,[f.club]);
 const initial=await readClubTrainingConfiguration(db,f.session,f.club,now);
 const focus={...initial.configuration,groups:[...initial.configuration.groups,{id:'custom-finishing',name:'Extra',program:'Finishing' as const}],assignments:initial.configuration.assignments.map(a=>({...a,groupId:'custom-finishing',individual:{mode:'Focus' as const,attribute:'shooting'}}))};
 await saveClubTrainingConfiguration(db,f.session,f.club,now,initial,focus);
 const frozen=await freezeIsolatedClubTraining(db,f.club,f.boundary);
 await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.attributes.shooting',99) WHERE id=?").bind(f.id).run();
 expect((await readClubTrainingConfiguration(db,f.session,f.club,now)).needsReconciliation).toBe(true);
 const cap=await reconcileTrainingLifecycleClubs(db,world,[f.club]);expect(cap[0].changed).toBe(true);
 const after=await readClubTrainingConfiguration(db,f.session,f.club,now);expect(after.configuration.assignments[0].individual).toEqual({mode:'Position',position:'ST'});
 expect(await freezeIsolatedClubTraining(db,f.club,f.boundary)).toEqual(frozen);
 expect((await reconcileTrainingLifecycleClubs(db,world,[f.club]))[0].changed).toBe(false);
 await db.prepare("UPDATE player_signed_contracts SET closed_tick=7,close_reason='release' WHERE player_id=?").bind(f.id).run();
 expect((await reconcileTrainingLifecycleClubs(db,world,[f.club]))[0].members).toBe(0);
 expect((await readClubTrainingConfiguration(db,f.session,f.club,now)).configuration.assignments).toEqual([]);
 expect(await freezeIsolatedClubTraining(db,f.club,f.boundary)).toEqual(frozen);
 expect(await count('player_progression_event_receipts',f)).toBe(0);
});
it('D13 lifecycle page rolls back every revision if its final guarded batch fails',async()=>{
 const f=await fixture(),world=await readWorld(db);
 const clubs=[...new Set(f.snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))].sort();
 const target=clubs.slice(0,2);
 const before=await db.prepare('SELECT COUNT(*) n FROM club_training_revisions WHERE generation=? AND club_key IN (?,?)').bind(world.generation,...target).first<{n:number}>();
 let batches=0;
 const failing:Database={prepare:sql=>db.prepare(sql),batch:statements=>{
  if(++batches===target.length+1)return db.batch([...statements,db.prepare('INSERT INTO world_state(id,generation) VALUES(2,?)').bind(world.generation)]);
  return db.batch(statements);
 }};
 await expect(reconcileTrainingLifecycleClubs(failing,world,target)).rejects.toThrow();
 expect(batches).toBe(target.length+1);
 expect(await db.prepare('SELECT COUNT(*) n FROM club_training_revisions WHERE generation=? AND club_key IN (?,?)').bind(world.generation,...target).first()).toEqual(before);
 expect(await readWorld(db)).toEqual(world);
});
