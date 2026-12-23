/** Manual "Generate photo" request: hands one player's immutable appearance to the
 * external photo queue. Never writes D1, never retries, never returns the photo or the key. */
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {flarePortraitRequest} from './player-portrait-flare.mjs';

export interface PortraitRequestEnv {PLAYER_MODE?:string;PORTRAIT_REQUEST_KEY?:string}
export type PortraitRequestState='sent'|'not_listening'|'in_progress';

const ENDPOINT='https://fc-portrait-plus-test.football-conductor.workers.dev/owner/request';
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
 const row=await db.prepare('SELECT snapshot_json FROM player_portrait_profiles WHERE player_id=?').bind(playerId).first<{snapshot_json:string}>();
 if(!row)throw new ApiError(404,'portrait_not_found');
 let payload:string;
 try{
  const snapshot=JSON.parse(row.snapshot_json);
  const {prompt}=await flarePortraitRequest(snapshot);
  payload=JSON.stringify({player_id:playerId,appearance_fingerprint:snapshot.appearance_fingerprint,image_prompt:prompt+'\n\n'+FORMAT});
 }catch{throw new ApiError(409,'portrait_unsupported')}
 let status:number,answer:{delivered?:unknown;error?:unknown}|null;
 try{
  const response=await fetch(ENDPOINT,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+env.PORTRAIT_REQUEST_KEY,'Content-Type':'application/json'},body:payload});
  status=response.status;answer=await response.json();
 }catch{throw new ApiError(503,'portrait_request_unavailable')}
 if(status===409&&answer?.error==='photo_in_progress')return {playerId,state:'in_progress'};
 if(status!==200&&status!==202)throw new ApiError(503,'portrait_request_unavailable');
 return {playerId,state:answer?.delivered===true?'sent':'not_listening'};
}
