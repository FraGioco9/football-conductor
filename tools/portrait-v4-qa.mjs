/**
 * Read-only V4/V4.1 portrait technical QA (Node 22).
 *
 * No image edits, uploads, identity inference, D1 writes or publication.
 * For actual derivative pixels, FFmpeg must decode the exact WebP bytes;
 * an un-decodable WebP can NEVER receive a technical PASS.
 */
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectPortraitPng} from './portrait-png-preflight.mjs';
import {V4_QA_VERSION,V4_DERIVATIVE_SIZE,V4_ALPHA_THRESHOLD,V4_MIN_FOREGROUND_ROW_PIXELS,V4_MANUAL_REVIEW,inspectV4Rgba,
 finding,result,determineStatus,invalid} from './portrait-v4-pixels.mjs';

export {V4_QA_VERSION,V4_DERIVATIVE_SIZE,V4_ALPHA_THRESHOLD,V4_MIN_FOREGROUND_ROW_PIXELS,V4_MANUAL_REVIEW,inspectV4Rgba};

/** Parse RIFF/WebP container and declared dimensions; pixels still require decode. */
export function inspectWebPHeader(bytes){
 const b=Buffer.from(bytes);
 if(b.length<20||b.toString('ascii',0,4)!=='RIFF'||
    b.toString('ascii',8,12)!=='WEBP'||b.readUInt32LE(4)+8!==b.length)
  throw new TypeError('invalid_webp_container');
 let offset=12,declared=null,coded=null,extended=false,hasAlphaSignal=false,animated=false;
 while(offset<b.length){
  if(offset+8>b.length)throw new TypeError('truncated_webp_chunk');
  const fourcc=b.toString('ascii',offset,offset+4),size=b.readUInt32LE(offset+4);
  const start=offset+8,end=start+size;
  if(end>b.length||end+(size%2)>b.length)throw new TypeError('truncated_webp_chunk');
  if(fourcc==='VP8X'){
   if(size<10||extended)throw new TypeError('invalid_webp_header');
   extended=true;
   const flags=b[start];
   declared={width:1+b[start+4]+(b[start+5]<<8)+(b[start+6]<<16),
    height:1+b[start+7]+(b[start+8]<<8)+(b[start+9]<<16)};
   hasAlphaSignal=(flags&0x10)!==0;
   animated=(flags&0x02)!==0;
  }else if(fourcc==='VP8L'){
   if(size<5||b[start]!==0x2f||coded)throw new TypeError('invalid_webp_image_chunk');
   coded={width:1+b[start+1]+((b[start+2]&63)<<8),
    height:1+(b[start+2]>>6)+(b[start+3]<<2)+((b[start+4]&15)<<10)};
   if(!extended)hasAlphaSignal=(b[start+4]&0x10)!==0;
  }else if(fourcc==='VP8 '){
   if(size<10||coded||b[start+3]!==0x9d||b[start+4]!==0x01||b[start+5]!==0x2a)
    throw new TypeError('invalid_webp_image_chunk');
   coded={width:b.readUInt16LE(start+6)&0x3fff,height:b.readUInt16LE(start+8)&0x3fff};
  }else if(fourcc==='ANIM'||fourcc==='ANMF')animated=true;
  offset=end+(size%2);
 }
 if(!coded||animated)throw new TypeError(animated?'animated_webp_not_allowed':'missing_webp_image_data');
 const dims=declared||coded;
 if(declared&&(declared.width!==coded.width||declared.height!==coded.height))
  throw new TypeError('mismatched_webp_dimensions');
 if(!dims.width||!dims.height||dims.width>4096||dims.height>4096)
  throw new TypeError('invalid_webp_dimensions');
 return {format:'WebP',width:dims.width,height:dims.height,extended,hasAlphaSignal,animated:false};
}

/**
 * Uses a REAL WebP decoder, not RIFF header guesses, to recover alpha pixels.
 * FFmpeg must be installed locally and on PATH; errors fail closed.
 */
export function decodeWebPWithFfmpeg(bytes){
 const b=Buffer.from(bytes),header=inspectWebPHeader(b);
 const size=header.width*header.height*4;
 const child=spawnSync('ffmpeg',[
  '-hide_banner','-loglevel','error','-nostdin','-i','pipe:0',
  '-frames:v','1','-f','rawvideo','-pix_fmt','rgba','pipe:1'
 ],{input:b,encoding:'buffer',maxBuffer:Math.max(size+1024,128*1024),
  timeout:15000,windowsHide:true});
 if(child.error){
  if(child.error.code==='ENOENT')throw new TypeError('ffmpeg_decoder_unavailable');
  throw new TypeError('ffmpeg_decode_error: '+child.error.message);
 }
 if(child.status!==0||!child.stdout||child.stdout.length!==size)
  throw new TypeError('webp_decode_failed');
 return {width:header.width,height:header.height,pixels:child.stdout,header};
}

export function auditV4Png(bytes){
 try{
  const inspected=inspectPortraitPng(bytes,{includePixels:true});
  const report=inspectV4Rgba({width:inspected.width,height:inspected.height,
   pixels:inspected.pixels,stage:'source'});
  const findings=[...report.findings];
  for(const code of inspected.issues){
   if(!findings.some(f=>f.code===code))
    findings.push(finding(code,'FAIL','REGENERATE','Legacy PNG structural preflight rejected this input.'));
  }
  return {...report,format:'PNG RGBA 8-bit',findings,status:determineStatus(findings)};
 }catch(error){return invalid('source','invalid_source_png',error.message)}
}

export function auditV4WebP(bytes,{decoder=decodeWebPWithFfmpeg}={}){
 try{
  const header=inspectWebPHeader(bytes);
  const decoded=decoder(bytes);
  if(!decoded||decoded.width!==header.width||decoded.height!==header.height)
   throw new TypeError('webp_decoder_dimension_mismatch');
  const report=inspectV4Rgba({...decoded,stage:'derivative'});
  const findings=[...report.findings];
  if(!header.hasAlphaSignal)
   findings.push(finding('webp_alpha_not_declared','FAIL','REGENERATE',
    'WebP bitstream does not advertise an alpha channel.'));
  return {...report,format:'WebP',header,findings,status:determineStatus(findings)};
 }catch(error){return invalid('derivative','invalid_or_undecodable_webp',error.message)}
}

export function auditV4PortraitPair({sourcePng,derivativeWebP,decoder}={}){
 if(!sourcePng&&!derivativeWebP)throw new TypeError('missing_portrait_files');
 const source=sourcePng?auditV4Png(sourcePng):null;
 const derivative=derivativeWebP?auditV4WebP(derivativeWebP,{decoder}):null;
 const stages=[source,derivative].filter(Boolean);
 const status=stages.some(x=>x.status==='FAIL')?'FAIL':
  !source||!derivative?'INCOMPLETE':
  stages.some(x=>x.status==='PASS_WITH_NOTE')?'PASS_WITH_NOTE':'PASS';
 const sha256=bytes=>bytes?createHash('sha256').update(bytes).digest('hex'):null;
 return {qaVersion:V4_QA_VERSION,status,
  source,derivative,
  sha256:{sourcePng:sha256(sourcePng),derivativeWebP:sha256(derivativeWebP)},
  manualReviewRequired:V4_MANUAL_REVIEW,ownerApprovalRequired:true,approved:false,
  notes:!source||!derivative?['Both the source PNG and final WebP are required for complete technical QA.']:[]
 };
}

function usage(){
 return 'Usage: node tools/portrait-v4-qa.mjs --png candidate.png --webp final.webp';
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 if(args.length<2||args.length%2!==0||args.some((x,i)=>i%2===0&&!['--png','--webp'].includes(x))){
  console.error(usage());process.exitCode=2;
 }else{
  const options={};
  let malformed=false;
  for(let i=0;i<args.length;i+=2){
   const key=args[i];
   if(options[key]||!args[i+1]||args[i+1].startsWith('--'))malformed=true;
   options[key]=args[i+1];
  }
  if(malformed){console.error(usage());process.exitCode=2;}
  else{
   try{
    const sourcePng=options['--png']?await readFile(options['--png']):null;
    const derivativeWebP=options['--webp']?await readFile(options['--webp']):null;
    const report=auditV4PortraitPair({sourcePng,derivativeWebP});
    console.log(JSON.stringify(report,null,2));
    if(report.status==='FAIL'||report.status==='INCOMPLETE')process.exitCode=1;
   }catch(error){
    console.error(JSON.stringify({status:'FAIL',error:error.message}));
    process.exitCode=1;
   }
  }
 }
}
