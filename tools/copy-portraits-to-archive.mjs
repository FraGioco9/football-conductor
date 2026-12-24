// One-off (#1119): copies the approved repository portraits to the private DEV
// archive, then reads each one back. Never overwrites or deletes; safe to repeat.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {approvedDevPortraitSha256} from './approved-dev-portraits.mjs';

const root=new URL('../',import.meta.url),PREFIX='assets/players/portraits/',PARALLEL=6;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function copyPortraits(archive,{expected=approvedDevPortraitSha256,read=key=>readFile(new URL(key,root)),report=()=>{}}={}){
 // Every file is checked before the first upload.
 const photos=await Promise.all(Object.entries(expected).map(async([id,hash])=>{
  const key=PREFIX+id+'.webp',bytes=await read(key);
  if(sha256(bytes)!==hash)throw Error('Photo '+id+' differs from the approved one. Nothing was copied.');
  return {id,key,hash,bytes};
 }));
 const result={copied:0,already:0,verified:0,problems:[]};
 const queue=[...photos];
 async function one({id,key,hash,bytes}){
  // The archive itself refuses the write when a photo is already there.
  const stored=await archive.put(key,bytes,{onlyIf:{etagDoesNotMatch:'*'},
   httpMetadata:{contentType:'image/webp'},customMetadata:{source:hash,approver:'repository'}});
  const saved=await archive.get(key);
  if(!saved||sha256(Buffer.from(await saved.arrayBuffer()))!==hash)throw Error(stored?'copy not identical':'a different photo is already there, left untouched');
  result[stored?'copied':'already']++;result.verified++;
 }
 await Promise.all(Array.from({length:PARALLEL},async()=>{
  for(let photo;(photo=queue.shift());){
   try{await one(photo);}catch(error){result.problems.push(photo.id+': '+error.message);}
   report(result.verified+result.problems.length,photos.length);
  }
 }));
 return {...result,total:photos.length};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const flag=process.argv[2];
 if(process.argv.length>3||(flag&&flag!=='--local'))throw Error('Only --local is accepted.');
 const {getPlatformProxy}=await import(pathToFileURL(createRequire(new URL('backend/package.json',root)).resolve('wrangler')).href);
 const configPath=fileURLToPath(new URL(flag?'backend/wrangler.toml':'backend/wrangler.shared-dev.toml',root));
 console.log('Opening the '+(flag?'local test':'DEV')+' archive...');
 const proxy=await getPlatformProxy({configPath,persist:false});
 try{
  const result=await copyPortraits(proxy.env.PORTRAITS,{report:(done,total)=>{if(done%25===0||done===total)console.log(done+'/'+total);}});
  console.log('Copied: '+result.copied+'  Already there: '+result.already+'  Verified identical: '+result.verified+'/'+result.total);
  for(const problem of result.problems)console.error('PROBLEM '+problem);
  console.log(result.problems.length?'NOT COMPLETE: run the same command again.':'DONE');
  process.exitCode=result.problems.length?1:0;
 }finally{await proxy.dispose();}
}
