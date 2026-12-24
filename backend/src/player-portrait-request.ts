/** Manual "Generate photo" request: hands one player's immutable appearance to the
 * external photo queue. Never retries, never returns the photo or the key. */
import {startPortraitGeneration,finishPortraitGeneration} from './player-portrait-generations.ts';
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {flarePortraitRequest} from './player-portrait-flare.mjs';
import {PORTRAIT_SERVICE,readQueue,type PortraitRequestEnv} from './player-photo-queue.ts';

export type PortraitRequestState='sent'|'not_listening';

// The queue's image model takes its format from the text: it has no size parameter.
const FORMAT='Image format: vertical portrait, aspect ratio exactly 3:4 (width:height), such as 768 x 1024. Not 2:3.';

/** `replaces` is the digest of the waiting photo that Photo Review discards for a new one. */
function requestedPlayer(body:unknown):{playerId:number;replaces:string|null}{
 const keys=body&&typeof body==='object'&&!Array.isArray(body)?Object.keys(body):[];
 const {playerId,replaces=null}=(body??{}) as {playerId?:unknown;replaces?:unknown};
 if(keys.length!==(replaces===null?1:2)||typeof playerId!=='number'||!Number.isSafeInteger(playerId)||playerId<1||
    replaces!==null&&(typeof replaces!=='string'||!/^[0-9a-f]{64}$/.test(replaces)))throw new ApiError(400,'invalid_player');
 return {playerId,replaces};
}

export async function requestPlayerPortrait(db:Database,env:PortraitRequestEnv,body:unknown):Promise<{playerId:number;state:PortraitRequestState}>{
 if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
 const {playerId,replaces}=requestedPlayer(body);
 if(!env.PORTRAIT_REQUEST_KEY)throw new ApiError(503,'portrait_request_not_configured');
 const row=await db.prepare('SELECT schema_version,prompt_version,snapshot_json,status,asset_key,generation_started_at_ms FROM player_portrait_profiles WHERE player_id=?').bind(playerId).first<{schema_version:string;prompt_version:string;snapshot_json:string;status:string;asset_key:string|null;generation_started_at_ms:number|null}>();
 if(!row)throw new ApiError(404,'portrait_not_found');
 if(row.status==='approved'||row.asset_key!==null)
  throw new ApiError(409,'portrait_already_exists');
 if(row.generation_started_at_ms!==null)throw new ApiError(409,'portrait_in_progress');
 let payload:string;
 try{
  const snapshot=JSON.parse(row.snapshot_json);
  if(snapshot?.player_id!==playerId||snapshot.schema_version!==row.schema_version||snapshot.prompt_version!==row.prompt_version)
   throw new Error('portrait_version_or_identity_mismatch');
  const {prompt}=await flarePortraitRequest(snapshot);
  payload=JSON.stringify({player_id:playerId,appearance_fingerprint:snapshot.appearance_fingerprint,image_prompt:prompt+'\n\n'+FORMAT});
 }catch{throw new ApiError(409,'portrait_unsupported')}
 // Serialize concurrent handoffs. Once accepted, the queue owns the active job
 // and refuses a second generation until it finishes. There is no completion callback.
 const lock=await startPortraitGeneration(db,playerId).catch(error=>{
  if(error.message==='portrait_generation_not_started')throw new ApiError(409,'portrait_in_progress');
  throw error;
 });
 try{
  await assertNoWaitingPhoto(playerId,replaces,env.PORTRAIT_REQUEST_KEY);
  return await sendToQueue(playerId,payload,env.PORTRAIT_REQUEST_KEY);
 }finally{
  await finishPortraitGeneration(db,lock);
 }
}

/** One player never has two photos to review: only Photo Review may replace the exact one it shows.
 * An unreadable queue refuses the request, so an unseen waiting photo is never overwritten. */
async function assertNoWaitingPhoto(playerId:number,replaces:string|null,key:string):Promise<void>{
 const queue=await readQueue(key).catch(()=>{throw new ApiError(503,'portrait_request_unavailable')});
 const waiting=queue.photos.filter(photo=>photo.player_id===playerId);
 if(replaces===null){if(waiting.length)throw new ApiError(409,'portrait_pending_review')}
 else if(!waiting.some(photo=>photo.sha256===replaces))throw new ApiError(404,'portrait_not_found');
}

async function sendToQueue(playerId:number,payload:string,key:string):Promise<{playerId:number;state:PortraitRequestState}>{
 let status:number,answer:{delivered?:unknown;error?:unknown}|null;
 try{
  const response=await fetch(PORTRAIT_SERVICE+'request',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:payload});
  status=response.status;answer=await response.json();
 }catch{throw new ApiError(503,'portrait_request_unavailable')}
 if(status===409&&answer?.error==='photo_in_progress')throw new ApiError(409,'portrait_in_progress');
 if(status!==200&&status!==202)throw new ApiError(503,'portrait_request_unavailable');
 return {playerId,state:answer?.delivered===true?'sent':'not_listening'};
}
