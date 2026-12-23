/**
 * One player, one provider call, one outcome. A photo that fails a check is
 * rejected, never repaired or retried here. No provider, network, D1 or publication
 * is built in: the provider and the progress mark are injected by the caller.
 */
import {deflateSync,crc32} from 'node:zlib';
import {flarePortraitRequest} from '../backend/src/player-portrait-flare.mjs';
import {segment} from '../kit-editor/kit-garment.mjs';
import {convertNativePortrait} from './convert-player-portrait.mjs';
import {inspectPortraitPng} from './portrait-png-preflight.mjs';

/** Below 1% opacity: invisible cut-out residue that image providers leave in empty areas. */
export const INVISIBLE_ALPHA_MAX=2;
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
 * provider: {generate(request) -> {png}}
 * progress: {start(playerId) -> key, finish(key)} marks the player as "generation in progress".
 */
export async function generatePlayerPortrait({snapshot,provider,progress,check=checkPortraitPhoto}){
 const request=await flarePortraitRequest(snapshot);
 const key=await progress.start(snapshot.player_id);
 const attempt=async()=>{
  let png;
  try{
   const answer=await provider.generate(request);
   if(!(answer?.png instanceof Uint8Array)||!answer.png.length)throw new Error('portrait_provider_returned_no_photo');
   png=Buffer.from(answer.png);
  }catch(error){return {state:'failed',reason:reasonOf(error)}}
  try{
   const {webp,report}=await check(png);
   return {state:'ready',reason:null,webp,report};
  }catch(error){return {state:'rejected',reason:reasonOf(error)}}
 };
 const result=await attempt();
 await progress.finish(key);
 return result;
}
