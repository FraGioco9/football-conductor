/** Review of the photos held by the external photo queue.
 * Never requests a photo, never writes to the database, never returns the key. */
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {flarePortraitRequest} from './player-portrait-flare.mjs';
import {PORTRAIT_SERVICE,type PortraitRequestEnv} from './player-portrait-request.ts';

/** Largest original PNG the review accepts; the API response limit is sized for its Base64 form. */
export const REVIEW_PHOTO_MAX_BYTES=4*1024*1024;

interface QueuePhoto {bytes:number;sha256:string;player_id:number;appearance_fingerprint:string;received_at:string;width:number;height:number}
interface ReviewPlayer {name:string|null;traits:string[]}
interface WaitingPhoto {playerId:number;name:string|null;receivedAt:string;width:number;height:number;bytes:number;sha256:string}
/** The photos to review, oldest first, without their pixels. */
export interface PlayerPhotoList {waiting:boolean;listening:boolean;photos:WaitingPhoto[]}
export interface PlayerPhotoReview {
 photo:WaitingPhoto&{
  /** The photo was made for exactly the appearance stored now. */
  current:boolean;traits:string[];png:string};
}
/** More waiting photos than this means a broken queue, not a review. */
const REVIEW_MAX_PHOTOS=100;

const unavailable=()=>new ApiError(503,'portrait_request_unavailable');
const positive=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;

function queuePhoto(value:unknown):QueuePhoto{
 const photo=value as QueuePhoto;
 if(typeof photo!=='object'||photo===null||!positive(photo.player_id)||!positive(photo.width)||!positive(photo.height)||
    !positive(photo.bytes)||photo.bytes>REVIEW_PHOTO_MAX_BYTES||
    typeof photo.sha256!=='string'||!/^[0-9a-f]{64}$/.test(photo.sha256)||
    typeof photo.appearance_fingerprint!=='string'||
    typeof photo.received_at!=='string'||!Number.isFinite(Date.parse(photo.received_at)))throw unavailable();
 return photo;
}

async function fromQueue(path:string,key:string):Promise<Response>{
 const response=await fetch(PORTRAIT_SERVICE+path,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+key}});
 if(response.status!==200)throw unavailable();
 return response;
}

async function originalPng(photo:QueuePhoto,key:string):Promise<string>{
 const bytes=new Uint8Array(await (await fromQueue('photo?sha256='+photo.sha256,key)).arrayBuffer());
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 // A different digest means another photo replaced this one between the two reads.
 if(bytes.length!==photo.bytes||Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('')!==photo.sha256)throw unavailable();
 let binary='';
 for(let start=0;start<bytes.length;start+=32768)binary+=String.fromCharCode(...bytes.subarray(start,start+32768));
 return btoa(binary);
}

/** The planned appearance is the part of the exact prompt that precedes the pose. */
async function plannedPlayer(db:Database,photo:QueuePhoto):Promise<ReviewPlayer&{current:boolean}>{
 const row=await db.prepare(`SELECT portrait.snapshot_json,
   COALESCE(json_extract(p.payload_json,'$.display_name'),json_extract(p.payload_json,'$.name')) AS name
  FROM player_portrait_profiles portrait JOIN generated_players p ON p.id=portrait.player_id
  WHERE portrait.player_id=?`).bind(photo.player_id).first<{snapshot_json:string;name:string|null}>();
 if(!row)return {name:null,traits:[],current:false};
 try{
  const snapshot=JSON.parse(row.snapshot_json),paragraphs=(await flarePortraitRequest(snapshot)).prompt.split('\n\n');
  const pose=paragraphs.findIndex((text:string)=>text.startsWith('Pose:'));
  return {name:row.name,traits:pose<0?[]:paragraphs.slice(0,pose),
   current:snapshot.player_id===photo.player_id&&snapshot.appearance_fingerprint===photo.appearance_fingerprint};
 }catch{return {name:row.name,traits:[],current:false}}
}

/** A queue that keeps only its latest photo answers `photo`; one that keeps several answers `photos`. */
async function readQueue(key:string):Promise<{waiting:boolean;listening:boolean;photos:QueuePhoto[]}>{
 const status=await (await fromQueue('status',key)).json() as {photo?:unknown;photos?:unknown;waiting?:unknown;listening?:unknown};
 const found=Array.isArray(status.photos)?status.photos:status.photo?[status.photo]:[];
 if(found.length>REVIEW_MAX_PHOTOS)throw unavailable();
 return {waiting:status.waiting===true,listening:status.listening===true,photos:found.map(queuePhoto)};
}
const summary=(photo:QueuePhoto,name:string|null):WaitingPhoto=>({playerId:photo.player_id,name,receivedAt:photo.received_at,
 width:photo.width,height:photo.height,bytes:photo.bytes,sha256:photo.sha256});

/** Without a query: the waiting photos. With `?sha256=`: that exact photo, its planned appearance and its pixels. */
export async function readPlayerPhotoReview(db:Database,env:PortraitRequestEnv,query=''):Promise<PlayerPhotoList|PlayerPhotoReview>{
 if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
 const wanted=query?/^\?sha256=([0-9a-f]{64})$/.exec(query)?.[1]:null;
 if(wanted===undefined)throw new ApiError(422,'invalid_query');
 const key=env.PORTRAIT_REQUEST_KEY;
 if(!key)throw new ApiError(503,'portrait_request_not_configured');
 let queue:Awaited<ReturnType<typeof readQueue>>,photo:QueuePhoto|undefined,png='';
 try{
  queue=await readQueue(key);
  photo=queue.photos.find(item=>item.sha256===wanted);
  if(photo)png=await originalPng(photo,key);
 }catch{throw unavailable()}
 if(wanted){
  if(!photo)throw new ApiError(404,'portrait_not_found');
  const player=await plannedPlayer(db,photo);
  return {photo:{...summary(photo,player.name),current:player.current,traits:player.traits,png}};
 }
 const {results}=await db.prepare(`SELECT id,COALESCE(json_extract(payload_json,'$.display_name'),json_extract(payload_json,'$.name')) AS name
  FROM generated_players WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(queue.photos.map(item=>item.player_id))).all<{id:number;name:string|null}>();
 const names=new Map(results.map(row=>[row.id,row.name]));
 return {waiting:queue.waiting,listening:queue.listening,photos:queue.photos.map(item=>summary(item,names.get(item.player_id)??null))};
}

/** The queued photo an approval refers to, checked again when the approval arrives. */
export async function readQueuedPhoto(db:Database,env:PortraitRequestEnv,sha256:string):Promise<{playerId:number;fingerprint:string;current:boolean}>{
 const key=env.PORTRAIT_REQUEST_KEY;
 if(!key)throw new ApiError(503,'portrait_request_not_configured');
 const queue=await readQueue(key).catch(()=>{throw unavailable()});
 const photo=queue.photos.find(item=>item.sha256===sha256);
 if(!photo)throw new ApiError(404,'portrait_not_found');
 return {playerId:photo.player_id,fingerprint:photo.appearance_fingerprint,current:(await plannedPlayer(db,photo)).current};
}

function queueKey(env:PortraitRequestEnv):string{
 if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
 if(!env.PORTRAIT_REQUEST_KEY)throw new ApiError(503,'portrait_request_not_configured');
 return env.PORTRAIT_REQUEST_KEY;
}

/** A batch needs only the availability of the single generation slot. */
export async function photoQueueStatus(env:PortraitRequestEnv){
 const key=queueKey(env);
 const {waiting}=await readQueue(key).catch(()=>{throw unavailable()});
 return {waiting};
}

async function removePhoto(key:string,sha256:string){
 const response=await fetch(PORTRAIT_SERVICE+'discard',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(5000),
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({sha256})});
 if(!response.ok)throw unavailable();
}

/** Manual discard must succeed even for an obsolete appearance, but only for the exact preview. */
export async function discardReviewPhoto(env:PortraitRequestEnv,input:unknown){
 const key=queueKey(env);
 const {action,playerId,sha256}=(input??{}) as Record<string,unknown>;
 if(action!=='discard'||Object.keys(input as object).length!==3||!positive(playerId)||typeof sha256!=='string'||!/^[0-9a-f]{64}$/.test(sha256))
  throw new ApiError(400,'invalid_photo');
 const queue=await readQueue(key).catch(()=>{throw unavailable()});
 if(!queue.photos.some(item=>item.sha256===sha256&&item.player_id===playerId))throw new ApiError(404,'portrait_not_found');
 await removePhoto(key,sha256).catch(()=>{throw unavailable()});
 return {playerId,state:'discarded'};
}

/** After approval the photo is already saved, so cleanup remains best effort. */
export async function discardQueuedPhoto(env:PortraitRequestEnv,sha256:string):Promise<void>{
 if(env.PORTRAIT_REQUEST_KEY)await removePhoto(env.PORTRAIT_REQUEST_KEY,sha256).catch(()=>{});
}
