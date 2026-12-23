/** Convert a verified native-resolution PNG into a lossless transparent WebP.
 * No scaling, cropping, AI generation, in-place overwrite, publication or D1 access.
 */
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectPortraitPng} from './portrait-png-preflight.mjs';
import {auditV4Png,auditV4PortraitPair,decodeWebPWithFfmpeg} from './portrait-v4-qa.mjs';

export function encodeNativeWebP(sourcePng){
 // A real file, not a pipe: FFmpeg writes the WebP sizes last and must be able to seek back.
 const folder=mkdtempSync(join(tmpdir(),'fc-portrait-')),target=join(folder,'portrait.webp');
 try{
  const child=spawnSync('ffmpeg',[
   '-hide_banner','-loglevel','error','-nostdin','-i','pipe:0','-frames:v','1',
   '-c:v','libwebp','-lossless','1','-compression_level','6','-pix_fmt','bgra','-f','webp',target
  ],{input:sourcePng,timeout:30000,windowsHide:true});
  if(child.error||child.status!==0)throw new Error('native_webp_encode_failed');
  return readFileSync(target);
 }finally{rmSync(folder,{recursive:true,force:true})}
}

/** Injectable codecs support deterministic tests; the CLI always uses real FFmpeg. */
export function convertNativePortrait(sourcePng,{encoder=encodeNativeWebP,decoder=decodeWebPWithFfmpeg}={}){
 const source=auditV4Png(sourcePng);
 if(source.status==='FAIL')throw new Error('native_portrait_source_failed: '+source.findings.map(f=>f.code).join(','));
 const input=inspectPortraitPng(sourcePng,{includePixels:true});
 const webp=encoder(sourcePng);
 const decoded=decoder(webp);
 const report=auditV4PortraitPair({sourcePng,derivativeWebP:webp,decoder:()=>decoded});
 if(report.status==='FAIL'||report.status==='INCOMPLETE')throw new Error('native_portrait_pair_failed');
 // RGB in fully transparent pixels is not visible; all alpha and every visible
 // channel must be preserved exactly, even on partially transparent hair edges.
 for(let i=0;i<input.pixels.length;i+=4){
  const a=input.pixels[i+3];
  if(a!==decoded.pixels[i+3]||(a!==0&&
   (input.pixels[i]!==decoded.pixels[i]||input.pixels[i+1]!==decoded.pixels[i+1]||input.pixels[i+2]!==decoded.pixels[i+2])))
   throw new Error('native_portrait_pixels_changed');
 }
 return {webp,report};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 if(args.length!==2||!args[0].toLowerCase().endsWith('.png')||!args[1].toLowerCase().endsWith('.webp')){
  console.error('Usage: node tools/convert-player-portrait.mjs source.png candidate.webp');
  process.exitCode=2;
 }else{
  try{
   const {webp,report}=convertNativePortrait(await readFile(args[0]));
   await writeFile(args[1],webp,{flag:'wx'});
   console.log(JSON.stringify(report,null,2));
  }catch(error){console.error(JSON.stringify({status:'FAIL',error:error.message}));process.exitCode=1;}
 }
}
