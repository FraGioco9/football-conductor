/**
 * One player, one provider call, one logged outcome. A photo that fails a check is
 * rejected, never repaired or retried here. No provider, network, D1 or publication
 * is built in: the provider and the log are injected by the caller.
 */
import {createHash} from 'node:crypto';
import {deflateSync,crc32} from 'node:zlib';
import {FLARE_PROMPT_VERSION,flarePortraitRequest} from '../backend/src/player-portrait-flare.mjs';
import {segment} from '../kit-editor/kit-garment.mjs';
import {convertNativePortrait} from './convert-player-portrait.mjs';
import {inspectPortraitPng} from './portrait-png-preflight.mjs';

/** Below 1% opacity: invisible cut-out residue that image providers leave in empty areas. */
export const INVISIBLE_ALPHA_MAX=2;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const reasonOf=error=>String(error?.message||error||'unknown').slice(0,500);

export function encodeRgbaPng({width,height,pixels}){
 const chunk=(type,data)=>{
  const body=Buffer.concat([Buffer.from(type,'ascii'),data]),out=Buffer.alloc(body.length+8);
  out.writeUInt32BE(data.length,0);body.copy(out,4);out.writeUInt32BE(crc32(body),body.length+4);
  return out;
 };
 const header=Buffer.alloc(13);
 header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const rows=Buffer.alloc((width*4+1)*height);
 for(let y=0;y<height;y++)Buffer.from(pixels.buffer,pixels.byteOffset+y*width*4,width*4).copy(rows,y*(width*4+1)+1);
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}

/** Makes invisible residue truly empty; every pixel a person can see is left exactly as generated. */
export function clearInvisibleResidue(png){
 const image=inspectPortraitPng(png,{includePixels:true}),pixels=Buffer.from(image.pixels);
 for(let i=3;i<pixels.length;i+=4)if(pixels[i]<=INVISIBLE_ALPHA_MAX)pixels.fill(0,i-3,i+1);
 return encodeRgbaPng({width:image.width,height:image.height,pixels});
}

/** Throws with the failed check; returns the WebP ready for the owner's visual review. */
export function checkPortraitPhoto(png,{convert=convertNativePortrait,garment=segment}={}){
 const clean=clearInvisibleResidue(png);
 const {webp,report}=convert(clean);
 const image=inspectPortraitPng(clean,{includePixels:true});
 const shirt=garment({data:image.pixels,width:image.width,height:image.height});
 if(!shirt.ok)throw new Error('portrait_shirt_not_editable: '+shirt.problems.join(', '));
 return {webp,report};
}

/**
 * provider: {name, generate(request) -> {png, billedMicrousd}}
 * log: {start(entry) -> key, finish(key, outcome)}
 */
export async function generatePlayerPortrait({snapshot,worldGeneration,actorId,provider,log,check=checkPortraitPhoto}){
 const request=await flarePortraitRequest(snapshot);
 const key=await log.start({worldGeneration,playerId:snapshot.player_id,provider:provider.name,
  promptVersion:FLARE_PROMPT_VERSION,promptSha256:sha256(request.prompt),actorId});
 const close=async(outcome,photo={})=>{
  const row={billedMicrousd:null,sourceSha256:null,webpSha256:null,reason:null,...outcome};
  await log.finish(key,row);
  return {...row,...photo,key};
 };
 let png,billedMicrousd=null;
 try{
  const answer=await provider.generate(request);
  // Keep a valid charge even when the photo itself is missing.
  if(Number.isSafeInteger(answer?.billedMicrousd)&&answer.billedMicrousd>=0)billedMicrousd=answer.billedMicrousd;
  if(!(answer?.png instanceof Uint8Array)||!answer.png.length)throw new Error('portrait_provider_returned_no_photo');
  png=Buffer.from(answer.png);
 }catch(error){return close({state:'failed',billedMicrousd,reason:reasonOf(error)})}
 const sourceSha256=sha256(png);
 let photo;
 try{photo=await check(png)}
 catch(error){return close({state:'rejected',billedMicrousd,sourceSha256,reason:reasonOf(error)})}
 return close({state:'ready',billedMicrousd,sourceSha256,webpSha256:sha256(photo.webp)},{webp:photo.webp,report:photo.report});
}
