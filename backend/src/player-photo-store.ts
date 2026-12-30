/** Private side of the portrait bucket: photos waiting for review and the requests still open.
 * Nothing here is public: only the approved photos under `assets/` have a public address. */
import {ApiError} from './errors.ts';

interface ArchiveCondition {etagMatches?:string;etagDoesNotMatch?:string}
export interface ArchivedPhoto {key:string;size:number;etag:string;httpEtag:string;uploaded:Date;customMetadata?:Record<string,string>}
/** The part of an R2 bucket used here. */
export interface PortraitArchive {
 head(key:string):Promise<ArchivedPhoto|null>;
 get(key:string,options?:{onlyIf?:Headers}):Promise<(ArchivedPhoto&{body?:ReadableStream})|null>;
 put(key:string,value:Uint8Array,options:{onlyIf?:ArchiveCondition;httpMetadata?:{contentType:string};customMetadata:Record<string,string>}):Promise<ArchivedPhoto|null>;
 delete(key:string):Promise<void>;
 list(options:{prefix:string;cursor?:string;include?:string[]}):Promise<{objects:ArchivedPhoto[];truncated:boolean;cursor?:string}>;
}
export interface PortraitArchiveEnv {PLAYER_MODE?:string;CHEAPESTIMAGEN_API_KEY?:string;PORTRAITS?:unknown}

/** Everything that is not a public asset. */
export const PRIVATE_PREFIX='private/player-photos/';
const WAITING=PRIVATE_PREFIX+'waiting/',TASKS=PRIVATE_PREFIX+'tasks/';

export function portraitBucket(env:PortraitArchiveEnv):PortraitArchive{
 if(!env.PORTRAITS)throw new ApiError(503,'portrait_archive_not_configured');
 return env.PORTRAITS as PortraitArchive;
}
export async function* listObjects(archive:PortraitArchive,prefix:string):AsyncGenerator<ArchivedPhoto>{
 let cursor:string|undefined;
 do{
  const page=await archive.list({prefix,cursor,include:['customMetadata']});
  yield* page.objects;
  cursor=page.truncated?page.cursor:undefined;
 }while(cursor);
}

/** One original per player, exactly as received; a newer photo of the same player takes its place. */
export interface WaitingPhoto {playerId:number;sha256:string;fingerprint:string;receivedAt:string;width:number;height:number;bytes:number}
const waitingKey=(playerId:number)=>WAITING+playerId+'.webp';
function waitingFrom({key,size,customMetadata:data={}}:ArchivedPhoto):WaitingPhoto{
 return {playerId:Number(key.slice(WAITING.length,-'.webp'.length)),sha256:data.sha256??'',fingerprint:data.fingerprint??'',
  receivedAt:data.receivedAt??'',width:Number(data.width),height:Number(data.height),bytes:size};
}
export async function waitingPhotos(archive:PortraitArchive):Promise<WaitingPhoto[]>{
 const photos:WaitingPhoto[]=[];
 for await(const object of listObjects(archive,WAITING))photos.push(waitingFrom(object));
 return photos.sort((a,b)=>a.receivedAt<b.receivedAt?-1:a.receivedAt>b.receivedAt?1:a.playerId-b.playerId);
}
export async function waitingPhoto(archive:PortraitArchive,playerId:number):Promise<WaitingPhoto|null>{
 const object=await archive.head(waitingKey(playerId));
 return object&&waitingFrom(object);
}
/** The pixels of exactly that photo: null when another one has taken its place. */
export async function waitingPixels(archive:PortraitArchive,photo:WaitingPhoto):Promise<Uint8Array|null>{
 const object=await archive.get(waitingKey(photo.playerId));
 return object?.body&&object.customMetadata?.sha256===photo.sha256?new Uint8Array(await new Response(object.body).arrayBuffer()):null;
}
export async function keepWaitingPhoto(archive:PortraitArchive,webp:Uint8Array,photo:Omit<WaitingPhoto,'bytes'>):Promise<void>{
 const {playerId,sha256,fingerprint,receivedAt,width,height}=photo;
 await archive.put(waitingKey(playerId),webp,{httpMetadata:{contentType:'image/webp'},
  customMetadata:{sha256,fingerprint,receivedAt,width:String(width),height:String(height)}});
}
export const dropWaitingPhoto=(archive:PortraitArchive,playerId:number)=>archive.delete(waitingKey(playerId));

/** An open request. `taskId` is null until the service confirms it; `failed` stays visible for a while. */
export interface OpenRequest {playerId:number;startedAtMs:number;fingerprint:string;taskId:string|null;failed:boolean}
const requestKey=({playerId,startedAtMs}:Pick<OpenRequest,'playerId'|'startedAtMs'>)=>TASKS+playerId+'-'+startedAtMs;
export async function saveRequest(archive:PortraitArchive,request:OpenRequest):Promise<void>{
 await archive.put(requestKey(request),new Uint8Array(),{customMetadata:{fingerprint:request.fingerprint,
  ...(request.taskId?{taskId:request.taskId}:{}),...(request.failed?{failed:'1'}:{})}});
}
export const dropRequest=(archive:PortraitArchive,request:Pick<OpenRequest,'playerId'|'startedAtMs'>)=>archive.delete(requestKey(request));
/** The recorded requests of everyone, or of one player. */
export async function savedRequests(archive:PortraitArchive,playerId?:number):Promise<OpenRequest[]>{
 const requests:OpenRequest[]=[];
 for await(const {key,customMetadata:data={}} of listObjects(archive,TASKS+(playerId===undefined?'':playerId+'-'))){
  const [id,startedAtMs]=key.slice(TASKS.length).split('-').map(Number);
  requests.push({playerId:id!,startedAtMs:startedAtMs!,fingerprint:data.fingerprint??'',taskId:data.taskId??null,failed:data.failed==='1'});
 }
 return requests;
}
