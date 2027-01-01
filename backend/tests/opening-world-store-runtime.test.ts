import {beforeAll,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {seedUnifiedAdminHttp} from './fixtures/unified-admin-http.ts';
import {digestOpaqueToken} from '../src/session-tokens.ts';
import {generateOpeningCandidateWithCatalog} from '../src/players-generator-core.mjs';
import {loadRuntimePlayerCatalog} from '../src/players-catalog.mjs';
import {previewPlayerGeneration,commitPlayerGeneration} from '../src/players-generation-command.ts';
import {handleAdmin} from '../src/http-admin.ts';
import {openingDigest,readOpeningObservation,beginLocalOpeningRun,commitLocalOpeningBatch,readLocalOpeningJournal} from '../src/opening-world-store.ts';
import {buildOpeningManifest,createOpeningRehearsal,type OpeningPrivatePlan} from '../src/opening-world-operator.ts';
import {economyV2OpeningSalary} from '../src/economy-v2-salaries.mjs';
import {readLocalOpeningInventory} from '../src/opening-world-inventory.ts';
import {reserveRetainedFirst} from '../../tools/world-bootstrap-791/planner.mjs';
import {fundOpeningFixture} from './fixtures/opening-funding.ts';
import {buildV44PortraitSnapshotForPlayer,V44_PROMPT_VERSION,V44_SCHEMA_VERSION} from '../src/player-portrait-v44.mjs';
import {resolveCatalogueNameOrigins} from '../src/player-portrait-name-origins.mjs';
import {readPublicPlayers} from '../src/public-players-read.ts';
import {readPublicClubRoster} from '../src/public-club-roster-read.ts';
import {signStagedOpeningContract} from '../src/player-club-contracts.ts';
import type {Database} from '../src/database.ts';
import type {AdminSession} from '../src/auth.ts';
const bindings=env as any,db=bindings.DB as Database;
beforeAll(async()=>{await applyD1Migrations(db,bindings.TEST_MIGRATIONS)});
it('derives opening funding from the same complete, deterministic contract roster that will be signed',async()=>{
 const seed='d6-opening-funding',source='a'.repeat(64);
 let plan:OpeningPrivatePlan|undefined;
 const runner=createOpeningRehearsal(db,{read:async()=>plan!,save:async value=>{plan=value}},
  (world,inputSeed)=>buildOpeningManifest(world,inputSeed,source));
 await runner.prepare(seed);
 const before=await readOpeningObservation(db);
 const preview=await runner.previewEconomyV2OpeningCapital();
 await db.batch(preview.guards);
 const manifest=reserveRetainedFirst(await buildOpeningManifest(before.world,seed,source),plan!.inventory);
 const catalogue=loadRuntimePlayerCatalog();
 const club='IT-1';
 let wages=0;
 for(const [index,slot] of manifest.slots.entries())if(slot.clubKey===club)
  wages+=economyV2OpeningSalary(generateOpeningCandidateWithCatalog(slot,catalogue),
   slot.intendedTermSeasons,preview.openingContracts.runKey,before.idHighWater+index+1);
 expect(preview.capital.find(row=>row.clubKey===club)?.amountBaseCc).toBe(wages+30_000_000-7_000_000);
 expect(preview.capital.filter(row=>row.amountBaseCc>0)).toHaveLength(256);
 expect(await readOpeningObservation(db)).toEqual(before);
},120000);
it('local opening journal preserves existing player, atomically rolls back and retries one mixed batch',async()=>{
 const now=Math.floor(Date.now()/1000),actor='opening-fixture',email='opening@example.invalid',token='b'.repeat(64);
 await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(actor,email,'fixture',now-100).run();
 const {csrf,playerId}=await seedUnifiedAdminHttp(db,actor,email,now,token);
 const session:AdminSession={actor:{id:actor,email},digest:'fixture',csrfDigest:await digestOpaqueToken(csrf),credentialVersion:1,unified:{playerId,sessionDigest:await digestOpaqueToken(token),csrfDigest:await digestOpaqueToken(csrf)}};
 const preview=await previewPlayerGeneration(db,session,{options:{count:1,seed:'reuse-fixture',age:18,primaryNationality:'ITA',primaryPosition:'ST'}},now);
 await commitPlayerGeneration(db,session,{draftId:preview.draftId,confirmation:'GENERATE PLAYERS'},now);
 const initial=await readOpeningObservation(db);
 expect(initial.rows).toHaveLength(1);
 // The historical 13-field fingerprint is positional, independent of the
 // internal row alias. Read the physical SQL column directly as a parity oracle.
 const original=initial.rawRows[0];
 const persistedValue=await db.prepare('SELECT market_value_cc FROM player_market_values WHERE player_id=?').bind(original.id).first<{market_value_cc:number|null}>();
 expect(persistedValue).not.toBeNull();
 expect(original.market_value_cc).toBe(persistedValue!.market_value_cc);
 expect(initial.rows[0].fingerprint).toBe(await openingDigest([original.id,original.batch_id,original.world_generation,original.entry_season,original.payload_json,original.schema_version,original.prompt_version,original.snapshot_json,original.status,original.asset_key,original.input_revision,original.config_version,persistedValue!.market_value_cc]));
 const certified=await readLocalOpeningInventory(db);
 expect(certified.players).toHaveLength(1);
 expect(certified.players[0]).toMatchObject({id:initial.rows[0].id,age:18,primaryNationality:'ITA',primaryPosition:'ST',clubKey:null,representation:'ai',hasSignedContract:false,hasSportingHistory:false,readyForReuse:true,fingerprint:initial.rows[0].fingerprint});
 expect(certified.snapshotId).toMatch(/^[0-9a-f]{64}$/);
 expect(await readLocalOpeningInventory(db)).toEqual(certified);
 expect(certified.players[0]).not.toHaveProperty('retirement_age');
 expect(certified.players[0]).not.toHaveProperty('attributes');
 expect(certified.players[0]).not.toHaveProperty('development_aptitude');
 const intents:Parameters<typeof commitLocalOpeningBatch>[5]=[{slotKey:'IT-1/001',kind:'reuse',playerId:initial.rows[0].id},
  ...Array.from({length:24},(_,i)=>{const slotKey='IT-1/'+String(i+2).padStart(3,'0');return {slotKey,kind:'generate' as const,slot:{slotKey,age:39,primaryNationality:'ITA',primaryPosition:'ST',primarySuitabilityTarget:65,generatorSeed:'opening-test-'+i},privateRetirementAge:40}})];
 const intentHash=await openingDigest(intents);
 // Only one synthetic batch is committed in this fixture. Remaining commitments are deliberately unusable.
 const identity={schema:'opening-persistence-v2',worldGeneration:initial.world.generation,worldRevision:0,manifestHash:'a'.repeat(64),inventoryHash:'b'.repeat(64),assignmentHash:'c'.repeat(64),batchSize:25,slotCount:6400,initialHighWater:initial.idHighWater,batchIntentHashes:[intentHash,...Array(255).fill('0'.repeat(64))],contractClubs:['IT-1',...Array.from({length:255},(_,i)=>'fixture-'+i)],contractTerms:Array(6400).fill(1)};
 const root={...identity,runKey:await openingDigest(identity),baseline:initial.rows};
 await expect(beginLocalOpeningRun(db,session,root,now)).rejects.toThrow();
 await fundOpeningFixture(db,now);
 await beginLocalOpeningRun(db,session,root,now);
 await expect(readPublicPlayers(db,1)).rejects.toMatchObject({code:'opening_world_unavailable'});
 await expect(readPublicClubRoster(db,'IT-1')).rejects.toMatchObject({code:'opening_world_unavailable'});
 await expect(signStagedOpeningContract(db,session,{expectedGeneration:initial.world.generation,expectedRevision:0,clubKey:'IT-1',playerId:initial.rows[0].id,durationSeasons:1},'fixture-opening-signing',now,root.runKey)).rejects.toMatchObject({code:'contract_opening_staged'});
 await expect(beginLocalOpeningRun(db,session,root,now)).rejects.toThrow();
 await expect(readLocalOpeningInventory(db)).rejects.toThrow('opening inventory already frozen');
 const ordinary=await previewPlayerGeneration(db,session,{options:{count:1,seed:'locked-fixture'}},now);
 await expect(commitPlayerGeneration(db,session,{draftId:ordinary.draftId,confirmation:'GENERATE PLAYERS'},now)).rejects.toThrow();
 await expect(db.prepare("UPDATE world_state SET generation=? WHERE id=1").bind(crypto.randomUUID()).run()).rejects.toThrow();
 await expect(db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',19) WHERE id=?").bind(initial.rows[0].id).run()).rejects.toThrow();
 await expect(db.prepare('DELETE FROM generated_players WHERE id=?').bind(initial.rows[0].id).run()).rejects.toThrow();
 expect((await readOpeningObservation(db)).rows).toEqual(initial.rows);
 const descriptor=intents.map(e=>e.kind==='reuse'?{slotKey:e.slotKey,kind:e.kind,playerId:e.playerId}:{slotKey:e.slotKey,kind:e.kind});
 const hash=await openingDigest({runKey:root.runKey,index:0,entries:descriptor});
 const altered=intents.map((e,i)=>i===1&&e.kind==='generate'?{...e,slot:{...e.slot,age:38}}:e);
 await expect(commitLocalOpeningBatch(db,session,root.runKey,0,hash,altered,now)).rejects.toThrow('opening batch parameters differ');
 expect((await readOpeningObservation(db)).rows).toEqual(initial.rows);
 await db.prepare("CREATE TRIGGER opening_fixture_rollback BEFORE INSERT ON opening_world_runs WHEN NEW.batch_index>=0 BEGIN SELECT RAISE(ABORT,'forced receipt failure'); END").run();
 await expect(commitLocalOpeningBatch(db,session,root.runKey,0,hash,intents,now)).rejects.toThrow();
 expect((await readOpeningObservation(db)).rows).toEqual(initial.rows);
 expect((await readLocalOpeningJournal(db,root.runKey)).receipts).toHaveLength(0);
 await db.prepare('DROP TRIGGER opening_fixture_rollback').run();
 const result=await commitLocalOpeningBatch(db,session,root.runKey,0,hash,intents,now);
 expect(result.alreadyCommitted).toBe(false);
 expect(result.receipt.entries).toHaveLength(25);
 const after=await readOpeningObservation(db);
 expect(after.rows).toHaveLength(25);
 expect(after.rows[0]).toEqual(initial.rows[0]);
 expect(JSON.parse(after.rawRows[0].payload_json).formationClubId).toBe(JSON.parse(original.payload_json).formationClubId);
 for(const id of [initial.rows[0].id,after.rows[1].id]){
  await expect(db.prepare("UPDATE player_portrait_profiles SET status='rejected' WHERE player_id=?").bind(id).run()).rejects.toThrow();
  await expect(db.prepare('DELETE FROM player_portrait_profiles WHERE player_id=?').bind(id).run()).rejects.toThrow();
  await expect(db.prepare("UPDATE player_market_values SET config_version=NULL,market_value_cc=NULL WHERE player_id=?").bind(id).run()).rejects.toThrow();
  await expect(db.prepare('DELETE FROM player_market_values WHERE player_id=?').bind(id).run()).rejects.toThrow();
 }
 expect((await readOpeningObservation(db)).rows).toEqual(after.rows);
 expect(after.idHighWater).toBe(initial.idHighWater+24);
 // Opening players get the current V4.4 appearance, built from their own record.
 for(const row of after.rawRows.slice(1)){
  const player=JSON.parse(row.payload_json);
  expect([row.schema_version,row.prompt_version]).toEqual([V44_SCHEMA_VERSION,V44_PROMPT_VERSION]);
  expect(JSON.parse(row.snapshot_json)).toEqual(await buildV44PortraitSnapshotForPlayer({...player,name_origins:resolveCatalogueNameOrigins(player)}));
 }
 const adults=after.rawRows.slice(1).map(r=>JSON.parse(r.payload_json));
 expect(adults.every(p=>p.age===39&&p.retirement_age===40)).toBe(true);
 expect(adults.every(p=>[26,27,28,29].includes(p.growth_slowdown_age))).toBe(true);
 expect(new Set(adults.map(p=>p.growth_slowdown_age)).size).toBeGreaterThan(1);
 expect(Object.keys(adults[0]).slice(0,2)).toEqual(['id','first_name']);
 // GEN-03: persist the actual new generator vectors without rewriting the retained row.
 const catalog=loadRuntimePlayerCatalog();
 for(let i=0;i<adults.length;i++){
  const intent=intents[i+1];
  if(intent.kind!=='generate')throw Error('expected fresh opening slot');
  const generated=generateOpeningCandidateWithCatalog(intent.slot,catalog);
  expect(adults[i].attributes).toEqual(generated.attributes);
  expect(adults[i].formationClubId).toBe('IT-1');
  expect(adults[i].formationClubId).toBe(generated.formationClubId);
  expect(adults[i].development_aptitude).toBe(generated.development_aptitude);
  expect(Object.values(adults[i].attributes).every(v=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=95)).toBe(true);
 }
 console.log('GEN03_OPENING_LOCAL_BATCH '+JSON.stringify({retained:1,generated:adults.length,attributes:adults.length*20,forbidden:0,retainedFingerprintUnchanged:true}));
 const replay=await commitLocalOpeningBatch(db,session,root.runKey,0,hash,intents,now);
 expect(replay).toEqual({receipt:result.receipt,alreadyCommitted:true});
 await expect(commitLocalOpeningBatch(db,session,root.runKey,0,hash,altered,now)).rejects.toThrow('opening batch parameters differ');
 expect((await readOpeningObservation(db)).rows).toEqual(after.rows);
 expect((await readLocalOpeningJournal(db,root.runKey)).receipts).toEqual([result.receipt]);
 await expect(db.prepare('DELETE FROM opening_world_runs').run()).rejects.toThrow();
 const privateDraft=await db.prepare("SELECT id,options_json,candidates_json,status,seed FROM player_generation_drafts WHERE seed='opening-0'").first<{id:string;options_json:string;candidates_json:string;status:string;seed:string}>();
 expect(JSON.parse(privateDraft!.candidates_json).every((p:any)=>!Object.hasOwn(p,'retirement_age')&&!Object.hasOwn(p,'growth_slowdown_age'))).toBe(true);
 expect(privateDraft!.status).toBe('committed');
 const origin='http://app.localhost:2000';
 const response=await handleAdmin(new Request(origin+'/api/admin/players/draft',{method:'POST',headers:{Origin:origin,Cookie:'fc_player_local='+token,'X-CSRF-Token':csrf,'Content-Type':'application/json','X-FC-Player-Replay-Version':'1'},body:JSON.stringify({draftId:privateDraft!.id})}),{DB:db,PLAYER_MODE:'local',PLAYER_ORIGIN:origin});
 expect(response.status).toBe(200);
 expect(await response.json()).toMatchObject({status:'committed',summary:{seed:'opening-0'},replay:{version:1,status:'blocked',reason:'invalid_replay_options'}});
 expect(await db.prepare("SELECT id,options_json,candidates_json,status,seed FROM player_generation_drafts WHERE seed='opening-0'").first()).toEqual(privateDraft);
 console.log('RF04_OPENING_WORLD_NON_REPLAYABLE PASS');
},180000);

