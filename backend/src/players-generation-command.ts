import {BIRTHPLACE_CATALOG,resolveClubGeography} from './player-birthplace-catalog.mjs';
import {projectFootballerBirthplace} from './footballer-birthplace-projection.ts';
import {isFormationClubId} from './player-formation-club.mjs';
// Admin-only two-phase player generation: server-owned preview, explicit atomic D1 commit.
// All data belongs to the configured Worker DB pool, never browser storage or public account tables.
import {ApiError} from './errors.ts';
import type {Database} from './database.ts';
import type {AdminSession} from './auth.ts';
import {readWorld} from './world-repository.ts';
import {sessionGuard} from './command-guards.ts';
import {expiredPlayerPreviewDelete} from './player-preview-retention.ts';
import {abortUnless} from './atomic-guard.ts';
import {COUNTRIES,ATTRIBUTES,GENERATED_ATTRIBUTE_MAX,MAX_GENERATION_AGE,generateTrialWithCatalog,summarize} from './players-generator-core.mjs';
import {applyGenerationProgression} from './player-generation-progression.ts';
import {loadRuntimePlayerCatalog} from './players-catalog.mjs';
import {buildV44PortraitSnapshotForPlayer} from './player-portrait-v44.mjs';
import {resolveCatalogueNameOrigins} from './player-portrait-name-origins.mjs';
import {calculatePlayerMarketValueBaseCc,type MarketValueInput} from './player-market-value.mjs';
import {marketValueIndexVersion,marketValueIndexUpdate,marketValueIndexWrite} from './player-market-value-index.ts';

const nationalityCodes=new Set(COUNTRIES.map((c:{code:string})=>c.code));
const roles=new Set('GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' '));
const fields=new Set('count seed firstName lastName primaryNationality secondaryNationality age height preferredFoot primaryPosition allowedPositions secondaryCount secondaryPositions allowedSecondaries secondaryPositionPolicy attributeDispersion goalkeeperSuitability positionRelationship developmentAptitude primarySuitability attributes club birthplaceCountry birthplaceRegion birthplaceCity'.split(' '));
const pattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY=86400;
type Data=Record<string,unknown>;
type Draft={id:string;world_generation:string;season_number:number;account_id:string;count:number;seed:string;status:string;expires_at:number;candidates_json:string};
const invalid=()=>new ApiError(422,'invalid_players_generation');
function validateRange(x:unknown,min:number,max:number){
 if(Number.isSafeInteger(x))return (x as number)>=min&&(x as number)<=max;
 return Array.isArray(x)&&x.length===2&&x.every(Number.isSafeInteger)&&x[0]>=min&&x[1]<=max&&x[0]<=x[1];
}
// Committed history remains readable; pending previews must obey the new cap.
function validGeneratedAttributes(candidate:unknown){
 if(!candidate||typeof candidate!=='object'||!isFormationClubId((candidate as Data).formationClubId))return false;
 const attributes=(candidate as Data).attributes;
 if(!attributes||typeof attributes!=='object'||Array.isArray(attributes))return false;
 const {initial_age:age,growth_slowdown_age:slowdown}=candidate as Data;
 if(!Number.isSafeInteger(age)||Number(age)<16||Number(age)>MAX_GENERATION_AGE)return false;
 const older=Number(age)>16;
 if(older&&(!Number.isSafeInteger(slowdown)||Number(slowdown)<26||Number(slowdown)>29))return false;
 const cap=older?99:GENERATED_ATTRIBUTE_MAX;
 const values=attributes as Data;
 return Object.keys(values).length===ATTRIBUTES.length&&ATTRIBUTES.every(key=>Number.isSafeInteger(values[key])&&Number(values[key])>=1&&Number(values[key])<=cap);
}
function normalizeOptions(value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
 const src=value as Data;
 if(Object.keys(src).some(k=>!fields.has(k)))throw invalid();
 const options:Data={};
 for(const [k,v] of Object.entries(src)){
  if(k==='count'){if(!Number.isInteger(v)||Number(v)<1||Number(v)>1000)throw invalid();}
  else if(k==='club'){
   if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='clubId,countryId')throw invalid();
   const c=v as Data;
   if(typeof c.countryId!=='string'||!Number.isSafeInteger(c.clubId))throw invalid();
   try{resolveClubGeography(c.countryId,c.clubId as number);}catch{throw invalid();}
  }
  else if(k==='birthplaceCountry'){if(typeof v!=='string'||(v!=='auto'&&!BIRTHPLACE_CATALOG.some(b=>b.code===v)))throw invalid();}
  else if(k==='birthplaceRegion'){if(typeof v!=='string'||!v.length)throw invalid();}
  else if(k==='birthplaceCity'){if(v!=='auto'&&(!Number.isSafeInteger(v)||Number(v)<1))throw invalid();}
  else if(k==='seed'){if(typeof v!=='string'||v.length<1||v.length>64||/[\r\n]/.test(v))throw invalid();}
  else if(['firstName','lastName'].includes(k)){if(typeof v!=='string'||!v.trim()||v.length>100||/[\u0000-\u001f]/.test(v)||v!==v.normalize('NFC'))throw invalid();}
  else if(k==='primaryNationality'){if(typeof v!=='string'||!nationalityCodes.has(v))throw invalid();}
  else if(k==='secondaryNationality'){if(v!=='none'&&v!=='automatic'&&!(typeof v==='string'&&nationalityCodes.has(v))&&!(Array.isArray(v)&&v.length>0&&v.length<=50&&new Set(v).size===v.length&&v.every(code=>nationalityCodes.has(code))))throw invalid();}
  else if(k==='preferredFoot'){if(v!=='left'&&v!=='right'&&!(v==='both'&&src.secondaryPositionPolicy==='c01'))throw invalid();}
  else if(k==='positionRelationship'){if(v!=='c01')throw invalid();}
  else if(k==='goalkeeperSuitability'){if(v!=='70-30')throw invalid();}
  else if(k==='attributeDispersion'){if(v!=='marked')throw invalid();}
  else if(k==='secondaryPositionPolicy'){if(v!=='c01')throw invalid();}
  else if(k==='primaryPosition'){if(typeof v!=='string'||!roles.has(v))throw invalid();}
  else if(['allowedPositions','secondaryPositions','allowedSecondaries'].includes(k)){
   if(!Array.isArray(v)||!v.length||v.length>(k==='secondaryPositions'?5:14)||v.some(role=>!roles.has(role))||new Set(v).size!==v.length)throw invalid();
  }
  else if(k==='secondaryCount'){if(!Number.isSafeInteger(v)||Number(v)<0||Number(v)>5)throw invalid();}
  else if(k==='attributes'){
   if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(a=>!ATTRIBUTES.includes(a)))throw invalid();
   for(const val of Object.values(v))if(!validateRange(val,1,GENERATED_ATTRIBUTE_MAX))throw invalid();
  }
  else if(['age','height','developmentAptitude','primarySuitability'].includes(k)){
   const bounds=k==='age'?[16,MAX_GENERATION_AGE]:k==='height'?[160,205]:k==='primarySuitability'?[1,90]:[1,99];
   if(!validateRange(v,bounds[0],bounds[1]))throw invalid();
  }
  options[k]=v;
 }
 if(options.primaryNationality&&typeof options.secondaryNationality==='string'&&options.secondaryNationality===options.primaryNationality)throw invalid();
 if(Array.isArray(options.secondaryNationality)&&options.secondaryNationality.includes(options.primaryNationality))throw invalid();
 const country=options.birthplaceCountry??'auto',region=options.birthplaceRegion??'auto',city=options.birthplaceCity??'auto';
 if(country==='auto'){
  if(region!=='auto'||city!=='auto')throw invalid();
 }else{
  const bank=BIRTHPLACE_CATALOG.find(b=>b.code===country);
  if(!bank||!bank.cities.some(c=>(region==='auto'||c.region_id===region)&&(city==='auto'||c.id===city)))throw invalid();
 }
 return options;
}
export function playerRecord(candidate:any){
 // Preview has no permanent player ID: D1 allocates it only at approval.
 return {
  first_name:candidate.first_name,last_name:candidate.last_name,display_name:candidate.display_name,
  nationality:candidate.nationality,secondary_nationality:candidate.secondary_nationality,
  birthplace:projectFootballerBirthplace(candidate.birthplace),
  formationClubId:candidate.formationClubId,
  career_status:candidate.career_status,initial_age:candidate.initial_age,age:candidate.initial_age,
  height_cm:candidate.height_cm,preferred_foot:candidate.preferred_foot,primary_position:candidate.primary_position,
  secondary_positions:candidate.secondary_positions,development_aptitude:candidate.development_aptitude,attributes:candidate.attributes
 };
}
let catalog:ReturnType<typeof loadRuntimePlayerCatalog>|null=null;
export function safePlayerOptions(input:unknown){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||!Object.prototype.hasOwnProperty.call(input,'options'))throw invalid();
 return normalizeOptions((input as Data).options);
}
type ReplayBlockedReason='unsupported_storage_version'|'invalid_replay_metadata'|'invalid_replay_options';
type PlayerReplay=
 | {version:1;seedMode:'automatic'|'manual';replayOptions:Data}
 | {version:1;seedMode:'undetermined';replayOptions:Data;seedCandidate:string}
 | {version:1;status:'blocked';reason:ReplayBlockedReason};
const blockedReplay=(reason:ReplayBlockedReason):PlayerReplay=>({version:1,status:'blocked',reason});
function objectRecord(value:unknown):value is Data{
 return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
// The preview response knows the current request's intent; this is NOT persisted
// provenance. A subsequent read of the unchanged V0 row must remain conservative.
function requestedReplay(requested:Data):PlayerReplay{
 return {version:1,seedMode:Object.hasOwn(requested,'seed')?'manual':'automatic',replayOptions:requested};
}
// Strip only the private storage metadata from effective options. Reuse the
// request validator for replay instead of maintaining a second field allowlist.
function projectStoredReplay(stored:unknown,effectiveSeed:string):{options:unknown;replay:PlayerReplay}{
 if(!objectRecord(stored))return {options:stored,replay:blockedReplay('invalid_replay_options')};
 const {_fcReplay:metadata,...options}=stored;
 const blocked=(reason:ReplayBlockedReason)=>({options,replay:blockedReplay(reason)});
 const hasMetadata=Object.hasOwn(stored,'_fcReplay');
 let mode:'automatic'|'manual'|'undetermined';
 if(hasMetadata){
  if(!objectRecord(metadata))return blocked('invalid_replay_metadata');
  if(Number.isInteger(metadata.version)&&metadata.version!==1)return blocked('unsupported_storage_version');
  if(Object.keys(metadata).sort().join(',')!=='seedMode,version'||metadata.version!==1||
     (metadata.seedMode!=='automatic'&&metadata.seedMode!=='manual'))return blocked('invalid_replay_metadata');
  mode=metadata.seedMode;
 }else mode=Object.hasOwn(options,'seed')?'undetermined':'automatic';
 // Opening World and any other internal/unknown option keys fail the same
 // allowlist validation. The storage-only birthplace flag is never replayed.
 const {birthplaceEnabled,...candidate}=options;
 if(Object.hasOwn(options,'birthplaceEnabled')&&birthplaceEnabled!==true)return blocked('invalid_replay_options');
 let validated:Data;
 try{validated=safePlayerOptions({options:candidate});}catch{return blocked('invalid_replay_options');}
 const hasSeed=Object.hasOwn(validated,'seed');
 if((hasMetadata&&!hasSeed)||(hasSeed&&validated.seed!==effectiveSeed))return blocked('invalid_replay_options');
 if(mode==='manual')return {options,replay:{version:1,seedMode:mode,replayOptions:validated}};
 const {seed,...replayOptions}=validated;
 if(mode==='undetermined'){
  if(typeof seed!=='string')return blocked('invalid_replay_options');
  return {options,replay:{version:1,seedMode:mode,replayOptions,seedCandidate:seed}};
 }
 return {options,replay:{version:1,seedMode:'automatic',replayOptions}};
}
export async function previewPlayerGeneration(db:Database,session:AdminSession,input:unknown,now:number){
 const requested=safePlayerOptions(input);
 // Auto is a fresh cryptographically random seed per preview, not the CLI's fixed
 // reproducibility fixture. A manually provided seed remains fully deterministic.
 const options={...requested,birthplaceEnabled:true,seed:requested.seed??'fc-auto-'+crypto.randomUUID()};
 const world=await readWorld(db);
 let trial:ReturnType<typeof generateTrialWithCatalog>;
 try{trial=generateTrialWithCatalog(options,catalog??(catalog=loadRuntimePlayerCatalog()));}
 catch{throw invalid();}
 const progressed=await applyGenerationProgression(trial);
 const candidates=progressed.map(({candidate,growthSlowdownAge})=>({
  ...playerRecord(candidate),...(growthSlowdownAge===undefined?{}:{growth_slowdown_age:growthSlowdownAge})
 }));
 const snapshot=JSON.stringify(candidates);
 if(snapshot.length>1700000)throw new ApiError(422,'players_generation_too_large');
 const batchId=crypto.randomUUID(),expiresAt=now+3600;
 try{
  await db.batch([
   sessionGuard(db,session,now),
   abortUnless(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=? AND season_number=?',[world.generation,world.seasonNumber]),
   // Atomic, bounded cleanup only after authenticating and checking the world.
   expiredPlayerPreviewDelete(db,now),
   db.prepare('INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(batchId,world.generation,world.seasonNumber,session.unified!.playerId,JSON.stringify(options),snapshot,trial.count,trial.seed,now,expiresAt)
  ]);
 }catch{throw new ApiError(503,'players_preview_unavailable');}
 return {draftId:batchId,worldGeneration:world.generation,seasonNumber:world.seasonNumber,
  expiresAt,summary:summarize(trial),replay:requestedReplay(requested),candidates:candidates.map(projectDraftCandidate)};
}

function projectDraftCandidate(player:Data,index:number){
 const {growth_slowdown_age,...preview}=player;
 return {...preview,marketValueBaseCc:calculatePlayerMarketValueBaseCc(preview as unknown as MarketValueInput),preview_id:'trial-'+String(index+1).padStart(4,'0')};
}

/** Reload a server-owned preview for its original Admin actor. No public access or permanent IDs. */
export async function readPlayerGenerationDraft(db:Database,session:AdminSession,draftId:string,now:number){
 if(typeof draftId!=='string'||!pattern.test(draftId))throw invalid();
 const draft=await db.prepare('SELECT id,world_generation,season_number,account_id,count,seed,status,expires_at,candidates_json,options_json FROM player_generation_drafts WHERE id=? AND account_id=?')
  .bind(draftId,session.unified!.playerId).first<Draft & {options_json:string}>();
 if(!draft)throw new ApiError(404,'players_preview_not_found');
 // Committed drafts remain readable by their original Admin until expiry.
 if((draft.status!=='preview'&&draft.status!=='committed')||draft.expires_at<=now)throw new ApiError(409,'players_preview_expired');
 const world=await readWorld(db);
 if(world.generation!==draft.world_generation||world.seasonNumber!==draft.season_number)
  throw new ApiError(409,'stale_players_preview');
 const stored=JSON.parse(draft.candidates_json) as Data[];
 if(!Array.isArray(stored)||stored.length!==draft.count)throw new ApiError(503,'players_preview_unavailable');
 if(draft.status==='preview'&&!stored.every(validGeneratedAttributes))throw new ApiError(409,'stale_players_preview');
 // Snapshot intentionally omits ephemeral ids. Reconstruct them for authorized reads.
 const candidates:Data[]=stored.map(projectDraftCandidate);
 const countries:Record<string,number>={};
 for(const item of candidates){const code=String(item.nationality??'');countries[code]=(countries[code]??0)+1;}
 return {draftId:draft.id,worldGeneration:draft.world_generation,seasonNumber:draft.season_number,
  expiresAt:draft.expires_at,status:draft.status,summary:{count:draft.count,seed:draft.seed,countries},
  ...projectStoredReplay(JSON.parse(draft.options_json),draft.seed),candidates};
}

function parseApproval(input:unknown){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new ApiError(422,'players_approval_required');
 const data=input as Data;
 if(Object.keys(data).sort().join(',')!=='confirmation,draftId'||data.confirmation!=='GENERATE PLAYERS'||typeof data.draftId!=='string'||!pattern.test(data.draftId))throw new ApiError(422,'players_approval_required');
 return data.draftId;
}
/** An idempotent replay succeeds only when ALL players have their own profile, of any
 * version: older batches keep V4.2 or were recreated later. The table itself admits
 * only valid version pairs. */
async function completePortraitBatch(db:Database,batchId:string,generation:string,expected:number){
 const result=await db.prepare(`SELECT
  (SELECT COUNT(*) FROM generated_players WHERE batch_id=? AND world_generation=?) AS players,
  (SELECT COUNT(*) FROM generated_players AS g
   JOIN player_portrait_profiles AS p ON p.player_id=g.id
   WHERE g.batch_id=? AND g.world_generation=?
     AND json_extract(p.snapshot_json,'$.player_id')=g.id) AS profiles`)
  .bind(batchId,generation,batchId,generation)
  .first<{players:number;profiles:number}>();
 return result?.players===expected&&result.profiles===expected;
}
export async function commitPlayerGeneration(db:Database,session:AdminSession,input:unknown,now:number){
 const id=parseApproval(input);
 const draft=await db.prepare('SELECT id,world_generation,season_number,account_id,count,seed,status,expires_at,candidates_json FROM player_generation_drafts WHERE id=? AND account_id=?')
  .bind(id,session.unified!.playerId).first<Draft>();
 if(!draft)throw new ApiError(404,'players_preview_not_found');
 const world=await readWorld(db);
 if(world.generation!==draft.world_generation||world.seasonNumber!==draft.season_number)
  throw new ApiError(409,'stale_players_preview');
 if(draft.status==='committed'){
  if(!(await completePortraitBatch(db,id,world.generation,draft.count)))
   throw new ApiError(503,'players_commit_unavailable');
  // Fail closed if an older committed batch lost its portraits during cutover.
  return {batchId:id,count:draft.count,alreadyCommitted:true,worldGeneration:world.generation};
 }
 if(draft.status!=='preview'||draft.expires_at<=now)throw new ApiError(409,'players_preview_expired');

 if(world.phase==='closed')throw new ApiError(409,'players_season_closed');
 const pending=JSON.parse(draft.candidates_json) as unknown;
 if(!Array.isArray(pending)||pending.length!==draft.count||!pending.every(validGeneratedAttributes))throw new ApiError(409,'stale_players_preview');

 // Permanent IDs are assigned from SQLite AUTOINCREMENT high-water (not MAX(id));
 // explicit allocation lets us generate ID-dependent faces BEFORE the atomic batch.
 // A transaction-scoped sqlite_sequence guard aborts if another batch got the IDs.
 let lastId=0,snapshots:Awaited<ReturnType<typeof buildV44PortraitSnapshotForPlayer>>[]=[];
 let indexVersion='',valueUpdates:ReturnType<typeof marketValueIndexUpdate>[]=[];
 try{
  const row=await db.prepare("SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name='generated_players'),0) AS last_id").first<{last_id:number}>();
  lastId=row?.last_id??0;
  const candidates=JSON.parse(draft.candidates_json) as any[];
  if(!Number.isSafeInteger(lastId)||lastId<0||!Array.isArray(candidates)||
     candidates.length!==draft.count||!Number.isSafeInteger(lastId+draft.count))
   throw Error('Corrupt player preview or ID high-water');
  indexVersion=await marketValueIndexVersion();
  valueUpdates=candidates.map((candidate,i)=>marketValueIndexUpdate(lastId+i+1,0,null,candidate));
  for(let i=0;i<candidates.length;i++)
   snapshots.push(await buildV44PortraitSnapshotForPlayer({
    ...candidates[i],id:lastId+i+1,
    name_origins:resolveCatalogueNameOrigins(candidates[i])
   }));
 }catch{throw new ApiError(503,'players_commit_unavailable');}
 try{
  // All-or-nothing D1 batch: authorization + current world + uncommitted draft +
  // unchanged AUTOINCREMENT sequence + approved players + immutable portraits.
  // If a profile insert fails no permanent player is created either.
  await db.batch([
   sessionGuard(db,session,now),
   abortUnless(db,"SELECT 1 FROM world_state WHERE id=1 AND generation=? AND season_number=? AND phase<>'closed'",[world.generation,world.seasonNumber]),
   abortUnless(db,"SELECT 1 FROM player_generation_drafts WHERE id=? AND account_id=? AND status='preview' AND expires_at>? AND world_generation=? AND season_number=? AND candidates_json=?",
    [id,session.unified!.playerId,now,world.generation,world.seasonNumber,draft.candidates_json]),
   abortUnless(db,"SELECT 1 WHERE COALESCE((SELECT seq FROM sqlite_sequence WHERE name='generated_players'),0)=?",[lastId]),
   db.prepare(`INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at)
    SELECT ?+CAST(j.key AS INTEGER)+1, ?,?,?,
     (SELECT json_group_object(field,json(raw_value)) FROM (
       SELECT e.key AS field,j.value -> e.fullkey AS raw_value,e.id*3 AS sort_order
       FROM json_each(j.value) AS e WHERE e.key NOT IN ('id','preview_id','retirement_seed','retirement_age','growth_slowdown_age')
       UNION ALL
       SELECT 'growth_slowdown_age',CAST(COALESCE(json_extract(j.value,'$.growth_slowdown_age'),CASE abs(random()) % 10
       WHEN 0 THEN 26 WHEN 1 THEN 26
       WHEN 2 THEN 27 WHEN 3 THEN 27 WHEN 4 THEN 27
       WHEN 5 THEN 28 WHEN 6 THEN 28 WHEN 7 THEN 28
       ELSE 29 END) AS TEXT),e.id*3+1
       FROM json_each(j.value) AS e WHERE e.key='age'
       UNION ALL
       SELECT 'retirement_age',CAST(MAX(e.value+1,CASE
       WHEN abs(random()) % 100 < 2 THEN 33
       WHEN abs(random()) % 100 < 5 THEN 34
       WHEN abs(random()) % 100 < 12 THEN 35
       WHEN abs(random()) % 100 < 25 THEN 36
       WHEN abs(random()) % 100 < 45 THEN 37
       WHEN abs(random()) % 100 < 70 THEN 38
       WHEN abs(random()) % 100 < 90 THEN 39
       ELSE 40 END) AS TEXT),e.id*3+2
       FROM json_each(j.value) AS e WHERE e.key='age'
       UNION ALL SELECT 'id',CAST(?+CAST(j.key AS INTEGER)+1 AS TEXT),-1
       ORDER BY sort_order)),?
    FROM json_each((SELECT candidates_json FROM player_generation_drafts WHERE id=?)) AS j
    ORDER BY CAST(j.key AS INTEGER)`)
    .bind(lastId,id,world.generation,world.seasonNumber,lastId,now,id),
   db.prepare(`INSERT INTO player_portrait_profiles(player_id,schema_version,prompt_version,snapshot_json,status,asset_key,created_at)
    SELECT CAST(json_extract(j.value,'$.player_id') AS INTEGER),
     json_extract(j.value,'$.schema_version'),json_extract(j.value,'$.prompt_version'),
     j.value,'pending',NULL,?
    FROM json_each(?) AS j ORDER BY CAST(j.key AS INTEGER)`)
    .bind(now,JSON.stringify(snapshots)),
   marketValueIndexWrite(db,indexVersion,valueUpdates),
   // All insert counts must match INSIDE the transaction. An unexpected
   // short insert fails the batch before the approval becomes permanent.
   abortUnless(db,`SELECT 1 WHERE
    (SELECT COUNT(*) FROM generated_players WHERE batch_id=? AND world_generation=?)=?
    AND (SELECT COUNT(*) FROM player_portrait_profiles
     WHERE player_id IN (SELECT id FROM generated_players WHERE batch_id=? AND world_generation=?))=?
    AND (SELECT COUNT(*) FROM player_market_values v JOIN generated_players p ON p.id=v.player_id
     WHERE p.batch_id=? AND p.world_generation=? AND v.config_version=?)=?`,
    [id,world.generation,draft.count,id,world.generation,draft.count,id,world.generation,indexVersion,draft.count]),
   db.prepare("UPDATE player_generation_drafts SET status='committed',committed_at=? WHERE id=? AND account_id=? AND status='preview'")
    .bind(now,id,session.unified!.playerId),
   abortUnless(db,"SELECT 1 FROM player_generation_drafts WHERE id=? AND account_id=? AND status='committed' AND committed_at=?",
    [id,session.unified!.playerId,now])
  ]);
  // D1 meta.changes may include trigger effects. All durable row counts and
  // the committed draft state are checked before the batch commits; never
  // throw after successful commit merely because trigger counts differ.
  return {batchId:id,count:draft.count,alreadyCommitted:false,worldGeneration:world.generation};
 }catch{
  // A racing retry may already have committed. Never write a partial batch.
  const row=await db.prepare('SELECT status FROM player_generation_drafts WHERE id=? AND account_id=?').bind(id,session.unified!.playerId).first<{status:string}>();
  if(row?.status==='committed'){
   if(await completePortraitBatch(db,id,world.generation,draft.count))
    return {batchId:id,count:draft.count,alreadyCommitted:true,worldGeneration:world.generation};
  }
  const current=await readWorld(db);
  if(current.generation!==world.generation||current.seasonNumber!==world.seasonNumber)throw new ApiError(409,'stale_players_preview');
  if(current.phase==='closed')throw new ApiError(409,'players_season_closed');
  throw new ApiError(503,'players_commit_unavailable');
 }
}
export async function listGeneratedPlayers(db:Database){
 const world=await readWorld(db);
 // The committed player catalogue spans sporting world generations.
 const rows=await db.prepare('SELECT id,batch_id,entry_season,payload_json FROM generated_players ORDER BY created_at DESC,id LIMIT 100').all<{id:number;batch_id:string;entry_season:number;payload_json:string}>();
 const count=await db.prepare('SELECT COUNT(*) AS n FROM generated_players').first<{n:number}>();
 const after=await readWorld(db);
 if(after.generation!==world.generation)throw new ApiError(409,'stale_world');
 return {count:count?.n??0,worldGeneration:world.generation,players:rows.results.map(row=>{
  const player=JSON.parse(row.payload_json) as Data;
  delete player.retirement_age;
  delete player.growth_slowdown_age;
  delete player.retirement_seed; // legacy records during migration cutover
  return player;
 })};
}
