/** Local filesystem integrity boundary for reviewed plans and logical backups. */
import {open,readFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export const formationSha256=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
async function readPrivate(path:string){
 const stat=await lstat(path);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>128*1024*1024)throw Error('invalid_private_file');
 return readFile(path);
}
export async function readReviewedFormationBytes(path:string,expected:string){
 if(!/^[a-f0-9]{64}$/.test(expected))throw Error('invalid formation digest');
 const bytes=await readPrivate(path);
 if(formationSha256(bytes)!==expected)throw Error('formation_plan_sha256_mismatch');
 return bytes;
}
export async function ensureFormationBackup(path:string,bytes:Uint8Array,expected:string){
 if(formationSha256(bytes)!==expected)throw Error('formation_plan_sha256_mismatch');
 let file;
 try{file=await open(path,'wx',0o600)}
 catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
 if(file)try{await file.writeFile(bytes);await file.sync()}finally{await file.close()}
 if(formationSha256(await readPrivate(path))!==expected)throw Error('formation_backup_sha256_mismatch');
 return expected;
}
