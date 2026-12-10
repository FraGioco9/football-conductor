#!/usr/bin/env node
// LOCAL ONLY. No migration, automatic apply, remote connection or reset.
import {open,readFile,lstat,realpath} from 'node:fs/promises';
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {openLocalDatabase} from './operator-local.mts';
import {validateFormationPlan,inspectFormationApplication,applyFormationBackfillPlan} from './formation-backfill-apply.mts';
const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
function localPath(value:string){
 if(!isAbsolute(value)||value.includes('://')||/^[\\/]{2}/.test(value))throw Error('explicit_local_path_required');
 return resolve(value);
}
async function privatePath(value:string){
 const path=localPath(value),parent=dirname(path);
 if(!path.endsWith('.private.json')||relative(parent,await realpath(parent))!=='')throw Error('unsafe_private_path');
 const root=await realpath(fileURLToPath(new URL('../../',import.meta.url))),rel=relative(root,path);
 if(rel===''||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel)))throw Error('private_file_must_be_outside_repository');
 return path;
}
async function readPrivate(path:string){
 const stat=await lstat(path);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>128*1024*1024)throw Error('invalid_private_file');
 return readFile(path);
}
export async function runLocalFormationApplication(argv:string[]){
 if(argv.length!==10||argv[0]!=='--persist-to'||argv[2]!=='--plan'||argv[4]!=='--sha256'||argv[6]!=='--backup'||argv[8]!=='--confirm-worker-stopped'||argv[9]!=='--apply-local')throw Error('Usage: --persist-to ABSOLUTE_LOCAL_STATE --plan ABSOLUTE_PRIVATE_JSON --sha256 REVIEWED_SHA256 --backup ABSOLUTE_PRIVATE_JSON --confirm-worker-stopped --apply-local');
 const persistTo=localPath(argv[1]),planPath=await privatePath(argv[3]),backup=await privatePath(argv[7]),expected=argv[5];
 if(planPath===backup||!/^[a-f0-9]{64}$/.test(expected))throw Error('invalid backup path or digest');
 const bytes=await readPrivate(planPath);
 if(sha(bytes)!==expected)throw Error('formation_plan_sha256_mismatch');
 const plan=validateFormationPlan(JSON.parse(bytes.toString('utf8')));
 const handle=await openLocalDatabase(persistTo,{requireExisting:true,migrate:false});
 try{
  const status=await inspectFormationApplication(handle.db,plan);
  // Logical backup of the entire affected player population, including exact
  // original payloads and row metadata. The reviewed plan itself is the backup.
  // Exclusive creation, sync, then independent read-back and hash verification.
  let file;
  try{file=await open(backup,'wx',0o600)}
  catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
  if(file)try{await file.writeFile(bytes);await file.sync()}finally{await file.close()}
  if(sha(await readPrivate(backup))!==expected)throw Error('formation_backup_sha256_mismatch');
  const result=await applyFormationBackfillPlan(handle.db,plan);
  return {localOnly:true,planSha256:expected,backupSha256:expected,initialStatus:status,...result};
 }finally{await handle.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(await runLocalFormationApplication(process.argv.slice(2))))}
 catch(error){console.error(error instanceof Error?error.message:'local_formation_application_failed');process.exitCode=1}
}
