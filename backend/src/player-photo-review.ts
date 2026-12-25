/** Review of the photos received from the photo service. Never requests a photo and never approves one. */
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {settlePhotoRequests} from './player-portrait-request.ts';
import {dropWaitingPhoto,portraitBucket,waitingPhoto,waitingPhotos,waitingPixels,
 type OpenRequest,type PortraitArchive,type PortraitArchiveEnv,type WaitingPhoto} from './player-photo-store.ts';
import {playerPhotoPrompt} from './player-portrait-photo-prompt.mjs';

type ListedPhoto=Omit<WaitingPhoto,'fingerprint'>&{name:string|null};
interface ListedRequest {playerId:number;name:string|null;startedAt:string}
/** The photos to review, oldest first, without their pixels, and the requests that have none yet. */
export interface PlayerPhotoList {requests:ListedRequest[];failed:ListedRequest[];photos:ListedPhoto[]}
export interface PlayerPhotoReview {
 photo:ListedPhoto&{
  /** The photo was made for exactly the appearance stored now. */
  current:boolean;traits:readonly string[];webp:string};
}
const unavailable=()=>new ApiError(503,'portrait_archive_unavailable');
const SHA256=/^[0-9a-f]{64}$/;

function reviewBucket(env:PortraitArchiveEnv):PortraitArchive{
 if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
 return portraitBucket(env);
}

function base64(bytes:Uint8Array):string{
 let binary='';
 for(let start=0;start<bytes.length;start+=32768)binary+=String.fromCharCode(...bytes.subarray(start,start+32768));
 return btoa(binary);
}

async function plannedPlayer(db:Database,photo:WaitingPhoto):Promise<{name:string|null;traits:readonly string[];current:boolean}>{
 const row=await db.prepare(`SELECT portrait.snapshot_json,
   COALESCE(json_extract(p.payload_json,'$.display_name'),json_extract(p.payload_json,'$.name')) AS name
  FROM player_portrait_profiles portrait JOIN generated_players p ON p.id=portrait.player_id
  WHERE portrait.player_id=?`).bind(photo.playerId).first<{snapshot_json:string;name:string|null}>();
 if(!row)return {name:null,traits:[],current:false};
 try{
  const snapshot=JSON.parse(row.snapshot_json),{traits}=await playerPhotoPrompt(snapshot);
  return {name:row.name,traits,current:snapshot.player_id===photo.playerId&&snapshot.appearance_fingerprint===photo.fingerprint};
 }catch{return {name:row.name,traits:[],current:false}}
}

const listed=({fingerprint:_,...photo}:WaitingPhoto,name:string|null):ListedPhoto=>({...photo,name});

/** Without a query: the waiting photos. With `?sha256=`: that exact photo, its planned appearance and its pixels. */
export async function readPlayerPhotoReview(db:Database,env:PortraitArchiveEnv,query=''):Promise<PlayerPhotoList|PlayerPhotoReview>{
 const archive=reviewBucket(env),wanted=query?/^\?sha256=([0-9a-f]{64})$/.exec(query)?.[1]:null;
 if(wanted===undefined)throw new ApiError(422,'invalid_query');
 if(wanted){
  const photo=(await waitingPhotos(archive).catch(()=>{throw unavailable()})).find(item=>item.sha256===wanted);
  const pixels=photo&&await waitingPixels(archive,photo).catch(()=>{throw unavailable()});
  if(!photo||!pixels)throw new ApiError(404,'portrait_not_found');
  const {name,traits,current}=await plannedPlayer(db,photo);
  return {photo:{...listed(photo,name),current,traits,webp:base64(pixels)}};
 }
 let requests:Awaited<ReturnType<typeof settlePhotoRequests>>,photos:WaitingPhoto[];
 try{
  requests=await settlePhotoRequests(db,env);
  photos=await waitingPhotos(archive);
 }catch{throw unavailable()}
 const ids=[...requests.open,...requests.failed,...photos].map(item=>item.playerId);
 const {results}=await db.prepare(`SELECT id,COALESCE(json_extract(payload_json,'$.display_name'),json_extract(payload_json,'$.name')) AS name
  FROM generated_players WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all<{id:number;name:string|null}>();
 const names=new Map(results.map(row=>[row.id,row.name])),name=(playerId:number)=>names.get(playerId)??null;
 const request=({playerId,startedAtMs}:OpenRequest)=>({playerId,name:name(playerId),startedAt:new Date(startedAtMs).toISOString()});
 return {requests:requests.open.map(request),failed:requests.failed.map(request),photos:photos.map(photo=>listed(photo,name(photo.playerId)))};
}

/** How many photos are being made now: a batch keeps within what the service accepts together. */
export async function photoRequestsStatus(db:Database,env:PortraitArchiveEnv):Promise<{open:number}>{
 reviewBucket(env);
 return {open:(await settlePhotoRequests(db,env).catch(()=>{throw unavailable()})).open.length};
}

/** The waiting photo an approval refers to, checked again when the approval arrives. */
export async function reviewedPhoto(db:Database,env:PortraitArchiveEnv,playerId:number,sha256:string):Promise<{fingerprint:string;current:boolean}>{
 const photo=await waitingPhoto(reviewBucket(env),playerId).catch(()=>{throw unavailable()});
 if(photo?.sha256!==sha256)throw new ApiError(404,'portrait_not_found');
 return {fingerprint:photo.fingerprint,current:(await plannedPlayer(db,photo)).current};
}

/** Manual discard must succeed even for an obsolete appearance, but only for the exact preview. */
export async function discardReviewPhoto(env:PortraitArchiveEnv,input:unknown){
 const archive=reviewBucket(env),{action,playerId,sha256}=(input??{}) as Record<string,unknown>;
 if(action!=='discard'||Object.keys(input as object).length!==3||typeof playerId!=='number'||!Number.isSafeInteger(playerId)||playerId<1||
    typeof sha256!=='string'||!SHA256.test(sha256))throw new ApiError(400,'invalid_photo');
 const photo=await waitingPhoto(archive,playerId).catch(()=>{throw unavailable()});
 if(photo?.sha256!==sha256)throw new ApiError(404,'portrait_not_found');
 await dropWaitingPhoto(archive,playerId).catch(()=>{throw unavailable()});
 return {playerId,state:'discarded'};
}

/** After approval the photo is already saved, so cleanup remains best effort. */
export async function clearReviewedPhoto(env:PortraitArchiveEnv,playerId:number,sha256:string):Promise<void>{
 try{
  const archive=reviewBucket(env);
  if((await waitingPhoto(archive,playerId))?.sha256===sha256)await dropWaitingPhoto(archive,playerId);
 }catch{/* The photo stays listed; approving it again only clears it. */}
}
