/** Custody of approved photos outside the repository. A photo is public only when the stored
 * profile is approved AND its object exists; an approved photo is never replaced. */
import {approvedDevPortraitSha256} from '../../tools/approved-dev-portraits.mjs';
import {PORTRAIT_MAX_BYTES} from './api-response-bounds.mjs';
import type {AdminSession} from './auth.ts';
import {abortUnless,sessionGuard} from './command-guards.ts';
import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {httpHeaders,httpJson} from './http-contract.ts';
import {discardQueuedPhoto,readQueuedPhoto} from './player-photo-review.ts';
import type {PortraitRequestEnv} from './player-portrait-request.ts';
import {PORTRAIT_IMAGE_SIZE} from './player-portrait-image-size.mjs';

interface ArchiveCondition {etagMatches?:string;etagDoesNotMatch?:string}
interface ArchivedPhoto {key:string;size:number;etag:string;httpEtag:string;uploaded:Date;customMetadata?:Record<string,string>}
/** The part of an R2 bucket used here. */
export interface PortraitArchive {
 head(key:string):Promise<ArchivedPhoto|null>;
 get(key:string,options?:{onlyIf?:Headers}):Promise<(ArchivedPhoto&{body?:ReadableStream})|null>;
 put(key:string,value:Uint8Array,options:{onlyIf:ArchiveCondition;httpMetadata:{contentType:string};customMetadata:Record<string,string>}):Promise<ArchivedPhoto|null>;
 list(options:{prefix:string;cursor?:string}):Promise<{objects:ArchivedPhoto[];truncated:boolean;cursor?:string}>;
}
export interface PortraitArchiveEnv extends PortraitRequestEnv {PORTRAITS?:unknown}

/** Approvals stop here, below the 10 GB that R2 includes at no cost. */
export const ARCHIVE_MAX_BYTES=8_000_000_000;
/** An upload this recent may still be waiting for its own database step. */
const UPLOAD_GRACE_MS=60_000;
const PREFIX='assets/players/portraits/';
const assetKey=(playerId:number)=>PREFIX+playerId+'.webp';

const bucket=(env:PortraitArchiveEnv)=>env.PORTRAITS as PortraitArchive|undefined;
const unavailable=()=>new ApiError(503,'portrait_archive_unavailable');

async function* archived(archive:PortraitArchive){
 let cursor:string|undefined;
 do{
  const page=await archive.list({prefix:PREFIX,cursor});
  yield* page.objects;
  cursor=page.truncated?page.cursor:undefined;
 }while(cursor);
}

/** Players whose photo is held by the archive. */
export async function archivedPlayerIds(env:PortraitArchiveEnv):Promise<Set<number>>{
 const archive=bucket(env),ids=new Set<number>();
 if(!archive)return ids;
 try{
  for await(const photo of archived(archive))ids.add(Number(photo.key.slice(PREFIX.length,-'.webp'.length)));
 }catch{throw unavailable()}
 return ids;
}

/** The game format: a WebP of the exact size that carries transparency. */
export function isPortraitWebP(bytes:Uint8Array):boolean{
 const text=(from:number)=>String.fromCharCode(...bytes.subarray(from,from+4));
 if(bytes.length<30||text(0)!=='RIFF'||text(8)!=='WEBP')return false;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(view.getUint32(4,true)+8!==bytes.length)return false;
 let width:number,height:number,alpha:boolean;
 if(text(12)==='VP8X'){
  alpha=(bytes[20]&0x10)!==0;
  width=(view.getUint32(24,true)&0xffffff)+1;height=(view.getUint32(26,true)>>>8)+1;
 }else if(text(12)==='VP8L'&&bytes[20]===0x2f){
  const packed=view.getUint32(21,true);
  width=(packed&0x3fff)+1;height=((packed>>>14)&0x3fff)+1;alpha=((packed>>>28)&1)===1;
 }else return false;
 return alpha&&width===PORTRAIT_IMAGE_SIZE.width&&height===PORTRAIT_IMAGE_SIZE.height;
}

function approval(input:unknown):{playerId:number;sha256:string;webp:Uint8Array}{
 const invalid=()=>new ApiError(422,'invalid_portrait');
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid();
 const {playerId,sha256,webp}=input as Record<string,unknown>;
 if(Object.keys(input).sort().join(',')!=='playerId,sha256,webp'||typeof playerId!=='number'||!Number.isSafeInteger(playerId)||playerId<1||
    typeof sha256!=='string'||!/^[0-9a-f]{64}$/.test(sha256)||typeof webp!=='string')throw invalid();
 let bytes:Uint8Array;
 try{bytes=Uint8Array.from(atob(webp),letter=>letter.charCodeAt(0))}catch{throw invalid()}
 if(bytes.length>PORTRAIT_MAX_BYTES||!isPortraitWebP(bytes))throw invalid();
 return {playerId,sha256,webp:bytes};
}

async function store(archive:PortraitArchive,key:string,webp:Uint8Array,sha256:string,approver:string,now:number):Promise<void>{
 const before=await archive.head(key);
 // The same photo again: an earlier approval stored it and stopped before the database step.
 if(before?.customMetadata?.source===sha256)return;
 if(before&&now-before.uploaded.getTime()<UPLOAD_GRACE_MS)throw new ApiError(409,'portrait_in_progress');
 let total=webp.length-(before?.size??0);
 for await(const photo of archived(archive))total+=photo.size;
 if(total>ARCHIVE_MAX_BYTES)throw new ApiError(409,'portrait_archive_full');
 const stored=await archive.put(key,webp,{onlyIf:before?{etagMatches:before.etag}:{etagDoesNotMatch:'*'},
  httpMetadata:{contentType:'image/webp'},customMetadata:{source:sha256,approver}});
 if(!stored)throw new ApiError(409,'portrait_in_progress');
}

/** Archive first, database last: if anything fails the player simply has no photo and the approval can be repeated. */
export async function approvePlayerPhoto(db:Database,env:PortraitArchiveEnv,session:AdminSession,input:unknown,now:number):Promise<{playerId:number}>{
 if(!['local','preview'].includes(env.PLAYER_MODE??''))throw new ApiError(403,'permission_denied');
 const archive=bucket(env),{playerId,sha256,webp}=approval(input),key=assetKey(playerId);
 if(!archive)throw new ApiError(503,'portrait_archive_not_configured');
 const state=()=>db.prepare('SELECT status,asset_key FROM player_portrait_profiles WHERE player_id=?').bind(playerId).first<{status:string;asset_key:string|null}>();
 const row=await state();
 if(!row)throw new ApiError(404,'portrait_not_found');
 if(Object.hasOwn(approvedDevPortraitSha256,String(playerId)))throw new ApiError(409,'portrait_already_exists');
 if(row.status==='approved'){
  // Repeating a completed approval only clears the queue.
  const same=(await archive.head(key).catch(()=>{throw unavailable()}))?.customMetadata?.source===sha256;
  if(!same)throw new ApiError(409,'portrait_already_exists');
  await discardQueuedPhoto(env,sha256);
  return {playerId};
 }
 if(row.status!=='pending')throw new ApiError(409,'portrait_unsupported');
 const queued=await readQueuedPhoto(db,env,sha256);
 if(queued.playerId!==playerId)throw new ApiError(422,'invalid_portrait');
 if(!queued.current)throw new ApiError(409,'portrait_outdated');
 try{
  await store(archive,key,webp,sha256,session.unified!.playerId,now);
 }catch(error){
  if(error instanceof ApiError)throw error;
  throw unavailable();
 }
 try{
  await db.batch([
   sessionGuard(db,session,now),
   abortUnless(db,`SELECT 1 FROM player_portrait_profiles WHERE player_id=? AND status='pending' AND generation_started_at_ms IS NULL
     AND json_extract(snapshot_json,'$.appearance_fingerprint')=?`,[playerId,queued.fingerprint]),
   db.prepare("UPDATE player_portrait_profiles SET status='approved',asset_key=? WHERE player_id=?").bind(key,playerId)
  ]);
 }catch(error){
  if(error instanceof ApiError)throw error;
  throw new ApiError(409,(await state())?.status==='pending'?'portrait_in_progress':'portrait_already_exists');
 }
 await discardQueuedPhoto(env,sha256);
 return {playerId};
}

/** Public photo of one player; the same answer for "no photo", "not approved" and "not in the archive". */
export async function readPublicPortrait(db:Database,env:PortraitArchiveEnv,playerId:number,request:Request):Promise<Response>{
 const headers={...httpHeaders('public'),'Cache-Control':'public, max-age=60, s-maxage=60, must-revalidate'};
 const missing=()=>httpJson('public',404,{error:{code:'portrait_not_found'}});
 const archive=bucket(env),key=assetKey(playerId);
 if(!archive)return missing();
 const approved=await db.prepare(`SELECT 1 AS found FROM player_portrait_profiles portrait JOIN generated_players p ON p.id=portrait.player_id
  WHERE portrait.player_id=? AND portrait.status='approved' AND portrait.asset_key=?
   AND p.world_generation=(SELECT generation FROM world_state WHERE id=1)`).bind(playerId,key).first();
 if(!approved)return missing();
 const conditions=new Headers(),known=request.headers.get('If-None-Match');
 if(known)conditions.set('If-None-Match',known);
 const photo=await archive.get(key,{onlyIf:conditions});
 if(!photo)return missing();
 if(!photo.body)return new Response(null,{status:304,headers:{...headers,ETag:photo.httpEtag}});
 return new Response(photo.body,{headers:{...headers,ETag:photo.httpEtag,'Content-Type':'image/webp','Content-Length':String(photo.size)}});
}
