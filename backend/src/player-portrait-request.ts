/** Manual "Generate photo" request: hands one player's immutable appearance to the
 * external photo queue. Never retries, never returns the photo or the key. */
import {approvedDevPortraitSha256} from '../../tools/approved-dev-portraits.mjs';
import {startPortraitGeneration,finishPortraitGeneration} from './player-portrait-generations.ts';
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {flarePortraitRequest} from './player-portrait-flare.mjs';

export interface PortraitRequestEnv {PLAYER_MODE?:string;PORTRAIT_REQUEST_KEY?:string}
export type PortraitRequestState='sent'|'not_listening';

export const PORTRAIT_SERVICE='https://fc-portrait-plus-test.football-conductor.workers.dev/owner/';
// The queue's image model takes its format from the text: it has no size parameter.
const FORMAT='Image format: vertical portrait, aspect ratio exactly 3:4 (width:height), such as 768 x 1024. Not 2:3.';

function requestedPlayer(body:unknown):number{
 const keys=body&&typeof body==='object'&&!Array.isArray(body)?Object.keys(body):[];
 const id=(body as {playerId?:unknown}|null)?.playerId;
 if(keys.length!==1||typeof id!=='number'||!Number.isSafeInteger(id)||id<1)throw new ApiError(400,'invalid_player');
 return id;
}

export async function requestPlayerPortrait(db:Database,env:PortraitRequestEnv,body:unknown):Promise<{playerId:number;state:PortraitRequestState}>{
 if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
 const playerId=requestedPlayer(body);
 if(!env.PORTRAIT_REQUEST_KEY)throw new ApiError(503,'portrait_request_not_configured');
 const row=await db.prepare('SELECT schema_version,prompt_version,snapshot_json,status,asset_key,generation_started_at_ms FROM player_portrait_profiles WHERE player_id=?').bind(playerId).first<{schema_version:string;prompt_version:string;snapshot_json:string;status:string;asset_key:string|null;generation_started_at_ms:number|null}>();
 if(!row)throw new ApiError(404,'portrait_not_found');
 if(row.status==='approved'||row.asset_key!==null||Object.hasOwn(approvedDevPortraitSha256,String(playerId)))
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
  return await sendToQueue(playerId,payload,env.PORTRAIT_REQUEST_KEY);
 }finally{
  await finishPortraitGeneration(db,lock);
 }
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
