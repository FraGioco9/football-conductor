/** Manual "Generate photo" request: one click asks the photo service for one photo of one player.
 * The player stays reserved until that request ends, so the same photo is never paid for twice.
 * Never retries, never uses another service, never returns the prompt or the key. */
import {startPortraitGeneration,finishPortraitGeneration} from './player-portrait-generations.ts';
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {PhotoRefusal,downloadPhoto,readPhotoTasks,startPhoto,type RefusalReason} from './player-photo-service.ts';
import {dropRequest,dropWaitingPhoto,keepWaitingPhoto,portraitBucket,savedRequests,saveRequest,waitingPhoto,
 type OpenRequest,type PortraitArchive,type PortraitArchiveEnv} from './player-photo-store.ts';
import {playerPhotoPrompt} from './player-portrait-photo-prompt.mjs';
import {webpSize} from './webp-size.ts';

/** `unconfirmed`: the service did not answer, so the player stays reserved until the request can only be over. */
export type PortraitRequestState='sent'|'unconfirmed';

const MINUTE=60_000,HOUR=60*MINUTE;
/** The service ends every request within 10 minutes. */
const UNCONFIRMED_MS=12*MINUTE;
/** The service forgets a request after 72 hours. */
const FORGOTTEN_MS=72*HOUR;
const FAILURE_SHOWN_MS=24*HOUR;
/** Photos saved by one reading; the next reading continues. */
const SAVED_PER_READ=6;

const REFUSED:Readonly<Record<Exclude<RefusalReason,'duplicate'>,[number,string]>>={
 key:[503,'portrait_service_key_refused'],account:[503,'portrait_service_key_refused'],
 credits:[409,'portrait_service_no_credits'],busy:[503,'portrait_service_busy'],request:[409,'portrait_service_refused']};

/** `replaces` is the digest of the waiting photo that Photo Review discards for a new one. */
function requestedPlayer(body:unknown):{playerId:number;replaces:string|null}{
 const keys=body&&typeof body==='object'&&!Array.isArray(body)?Object.keys(body):[];
 const {playerId,replaces=null}=(body??{}) as {playerId?:unknown;replaces?:unknown};
 if(keys.length!==(replaces===null?1:2)||typeof playerId!=='number'||!Number.isSafeInteger(playerId)||playerId<1||
    replaces!==null&&(typeof replaces!=='string'||!/^[0-9a-f]{64}$/.test(replaces)))throw new ApiError(400,'invalid_player');
 return {playerId,replaces};
}

export async function requestPlayerPortrait(db:Database,env:PortraitArchiveEnv,body:unknown,now=Date.now()):Promise<{playerId:number;state:PortraitRequestState}>{
 if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
 const {playerId,replaces}=requestedPlayer(body),key=env.CHEAPESTIMAGEN_API_KEY;
 if(!key)throw new ApiError(503,'portrait_request_not_configured');
 const archive=portraitBucket(env);
 // An earlier request may have ended since the last reading.
 await settlePhotoRequests(db,env,{playerId,now});
 const row=await db.prepare('SELECT schema_version,prompt_version,snapshot_json,status,asset_key,generation_started_at_ms FROM player_portrait_profiles WHERE player_id=?').bind(playerId).first<{schema_version:string;prompt_version:string;snapshot_json:string;status:string;asset_key:string|null;generation_started_at_ms:number|null}>();
 if(!row)throw new ApiError(404,'portrait_not_found');
 if(row.status==='approved'||row.asset_key!==null)throw new ApiError(409,'portrait_already_exists');
 if(row.generation_started_at_ms!==null)throw new ApiError(409,'portrait_in_progress');
 let prompt:string,fingerprint:string;
 try{
  const snapshot=JSON.parse(row.snapshot_json);
  if(snapshot?.player_id!==playerId||snapshot.schema_version!==row.schema_version||snapshot.prompt_version!==row.prompt_version)
   throw new Error('portrait_version_or_identity_mismatch');
  fingerprint=snapshot.appearance_fingerprint;
  ({prompt}=await playerPhotoPrompt(snapshot));
 }catch{throw new ApiError(409,'portrait_unsupported')}
 const lock=await startPortraitGeneration(db,playerId,now).catch(error=>{
  if(error.message==='portrait_generation_not_started')throw new ApiError(409,'portrait_in_progress');
  throw error;
 });
 const request:OpenRequest={...lock,fingerprint,taskId:null,failed:false};
 try{
  await assertNoWaitingPhoto(archive,playerId,replaces);
  for(const old of await savedRequests(archive,playerId))await dropRequest(archive,old);
  await saveRequest(archive,request);
 }catch(error){
  // Nothing was asked yet.
  await close(db,archive,request);
  throw error instanceof ApiError?error:new ApiError(503,'portrait_archive_unavailable');
 }
 let taskId:string;
 try{
  taskId=await startPhoto(key,prompt,'player-'+playerId+'-'+now);
 }catch(error){
  if(!(error instanceof PhotoRefusal)||error.reason==='duplicate')return {playerId,state:'unconfirmed'};
  await close(db,archive,request);
  throw new ApiError(...REFUSED[error.reason]);
 }
 try{await saveRequest(archive,{...request,taskId})}catch{return {playerId,state:'unconfirmed'}}
 // If this fails the new photo takes its place anyway.
 if(replaces)await dropWaitingPhoto(archive,playerId).catch(()=>{});
 return {playerId,state:'sent'};
}

/** One player never has two photos to review: only Photo Review may replace the exact one it shows. */
async function assertNoWaitingPhoto(archive:PortraitArchive,playerId:number,replaces:string|null):Promise<void>{
 const waiting=await waitingPhoto(archive,playerId);
 if(replaces===null){if(waiting)throw new ApiError(409,'portrait_pending_review')}
 else if(waiting?.sha256!==replaces)throw new ApiError(404,'portrait_not_found');
}

/** Frees the player first: a record without its reservation is simply removed by the next reading. */
async function close(db:Database,archive:PortraitArchive,request:OpenRequest,failed=false):Promise<void>{
 await finishPortraitGeneration(db,request).catch(error=>{if(error.message!=='portrait_generation_not_found')throw error});
 await (failed?saveRequest(archive,{...request,failed:true}):dropRequest(archive,request));
}

const reservedAt=async(db:Database,playerId:number)=>(await db.prepare('SELECT generation_started_at_ms AS started FROM player_portrait_profiles WHERE player_id=?')
 .bind(playerId).first<{started:number|null}>())?.started??null;

/** Asks how the open requests are going, saves the finished photos and frees the players whose request
 * is over. Returns the requests still open and the recent failures. An unreachable service changes nothing. */
export async function settlePhotoRequests(db:Database,env:PortraitArchiveEnv,{playerId,now=Date.now()}:{playerId?:number;now?:number}={}):Promise<{open:OpenRequest[];failed:OpenRequest[]}>{
 const archive=portraitBucket(env),open:OpenRequest[]=[],failed:OpenRequest[]=[];
 const records=await savedRequests(archive,playerId);
 // Reserved, but stopped before its record was written: nothing was ever asked.
 if(playerId!==undefined&&!records.some(record=>!record.failed)){
  const started=await reservedAt(db,playerId);
  if(started!==null&&now-started>UNCONFIRMED_MS)await finishPortraitGeneration(db,{playerId,startedAtMs:started}).catch(()=>{});
 }
 const running=records.filter(record=>!record.failed);
 const ids=running.flatMap(record=>record.taskId??[]),key=env.CHEAPESTIMAGEN_API_KEY;
 const tasks=key&&ids.length?await readPhotoTasks(key,ids).catch(()=>null):null;
 let saved=0;
 for(const record of records){
  const age=now-record.startedAtMs;
  if(record.failed){
   if(age>FAILURE_SHOWN_MS)await dropRequest(archive,record);else failed.push(record);
   continue;
  }
  const task=record.taskId?tasks?.get(record.taskId):undefined;
  let ended:'saved'|'failed'|null=null;
  if(task?.state==='ready'&&saved<SAVED_PER_READ){saved++;ended=await savePhoto(db,archive,record,task.url,now).catch(()=>null)}
  else if(task?.state==='failed'||task?.state==='unknown')ended='failed';
  if(!ended&&age>(record.taskId?FORGOTTEN_MS:UNCONFIRMED_MS))ended='failed';
  if(!ended){open.push(record);continue}
  await close(db,archive,record,ended==='failed');
  if(ended==='failed')failed.push({...record,failed:true});
 }
 return {open,failed};
}

/** Keeps the original file untouched: Photo Review checks it and prepares the game size. */
async function savePhoto(db:Database,archive:PortraitArchive,{playerId,startedAtMs,fingerprint}:OpenRequest,url:string,now:number):Promise<'saved'|'failed'>{
 const webp=await downloadPhoto(url),size=webp&&webpSize(webp);
 if(!webp||!size)return 'failed';
 // Another reading may have finished this request in the meantime.
 if(await reservedAt(db,playerId)!==startedAtMs)return 'saved';
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',webp));
 await keepWaitingPhoto(archive,webp,{playerId,fingerprint,receivedAt:new Date(now).toISOString(),width:size.width,height:size.height,
  sha256:Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('')});
 return 'saved';
}
