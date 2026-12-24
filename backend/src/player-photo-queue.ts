/** The external photo queue: its address, its access and the photos waiting for review. */
import {ApiError} from './errors.ts';

export interface PortraitRequestEnv {PLAYER_MODE?:string;PORTRAIT_REQUEST_KEY?:string}
export const PORTRAIT_SERVICE='https://fc-portrait-plus-test.football-conductor.workers.dev/owner/';

/** Largest original PNG the review accepts; the API response limit is sized for its Base64 form. */
export const REVIEW_PHOTO_MAX_BYTES=4*1024*1024;
/** More waiting photos than this means a broken queue, not a review. */
const REVIEW_MAX_PHOTOS=100;

export interface QueuePhoto {bytes:number;sha256:string;player_id:number;appearance_fingerprint:string;received_at:string;width:number;height:number}
export const unavailable=()=>new ApiError(503,'portrait_request_unavailable');
export const positive=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;

function queuePhoto(value:unknown):QueuePhoto{
 const photo=value as QueuePhoto;
 if(typeof photo!=='object'||photo===null||!positive(photo.player_id)||!positive(photo.width)||!positive(photo.height)||
    !positive(photo.bytes)||photo.bytes>REVIEW_PHOTO_MAX_BYTES||
    typeof photo.sha256!=='string'||!/^[0-9a-f]{64}$/.test(photo.sha256)||
    typeof photo.appearance_fingerprint!=='string'||
    typeof photo.received_at!=='string'||!Number.isFinite(Date.parse(photo.received_at)))throw unavailable();
 return photo;
}

export async function fromQueue(path:string,key:string):Promise<Response>{
 const response=await fetch(PORTRAIT_SERVICE+path,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+key}});
 if(response.status!==200)throw unavailable();
 return response;
}

/** A queue that keeps only its latest photo answers `photo`; one that keeps several answers `photos`. */
export async function readQueue(key:string):Promise<{waiting:boolean;listening:boolean;photos:QueuePhoto[]}>{
 const status=await (await fromQueue('status',key)).json() as {photo?:unknown;photos?:unknown;waiting?:unknown;listening?:unknown};
 const found=Array.isArray(status.photos)?status.photos:status.photo?[status.photo]:[];
 if(found.length>REVIEW_MAX_PHOTOS)throw unavailable();
 return {waiting:status.waiting===true,listening:status.listening===true,photos:found.map(queuePhoto)};
}
