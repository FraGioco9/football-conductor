#!/usr/bin/env node
// LOCAL ONLY. No migration, automatic apply, remote connection or reset.
import {realpath} from 'node:fs/promises';
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readReviewedFormationBytes,ensureFormationBackup} from './formation-backfill-files.mts';
import {openLocalDatabase} from './operator-local.mts';
import {validateFormationPlan,inspectFormationApplication,applyFormationBackfillPlan} from './formation-backfill-apply.mts';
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
export async function runLocalFormationApplication(argv:string[]){
 if(argv.length!==10||argv[0]!=='--persist-to'||argv[2]!=='--plan'||argv[4]!=='--sha256'||argv[6]!=='--backup'||argv[8]!=='--confirm-worker-stopped'||argv[9]!=='--apply-local')throw Error('Usage: --persist-to ABSOLUTE_LOCAL_STATE --plan ABSOLUTE_PRIVATE_JSON --sha256 REVIEWED_SHA256 --backup ABSOLUTE_PRIVATE_JSON --confirm-worker-stopped --apply-local');
 const persistTo=localPath(argv[1]),planPath=await privatePath(argv[3]),backup=await privatePath(argv[7]),expected=argv[5];
 if(planPath===backup||!/^[a-f0-9]{64}$/.test(expected))throw Error('invalid backup path or digest');
 const bytes=await readReviewedFormationBytes(planPath,expected);
 const plan=validateFormationPlan(JSON.parse(bytes.toString('utf8')));
 const handle=await openLocalDatabase(persistTo,{requireExisting:true,migrate:false});
 try{
  const status=await inspectFormationApplication(handle.db,plan);
  // Logical backup of the entire affected player population, including exact
  // original payloads and row metadata. The reviewed plan itself is the backup.
  // Exclusive creation, sync, then independent read-back and hash verification.
  await ensureFormationBackup(backup,bytes,expected);
  const result=await applyFormationBackfillPlan(handle.db,plan);
  return {localOnly:true,planSha256:expected,backupSha256:expected,initialStatus:status,...result};
 }finally{await handle.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(await runLocalFormationApplication(process.argv.slice(2))))}
 catch(error){console.error(error instanceof Error?error.message:'local_formation_application_failed');process.exitCode=1}
}
