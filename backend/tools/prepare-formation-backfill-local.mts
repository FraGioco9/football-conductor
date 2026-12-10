#!/usr/bin/env node
// Local operator CLI; exports a private plan, never applies it or uses remote D1.
import {open,realpath} from 'node:fs/promises';
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {openLocalDatabase} from './operator-local.mts';
import {prepareFormationBackfillPlan} from './formation-backfill-plan.mts';

function localPath(value:string){
 if(!isAbsolute(value)||value.includes('://')||/^[\\/]{2}/.test(value))throw Error('explicit_local_path_required');
 return resolve(value);
}
export async function runLocalFormationPreparation(argv:string[]){
 if(argv.length!==5||argv[0]!=='--persist-to'||argv[2]!=='--out'||argv[4]!=='--confirm-worker-stopped')throw Error('Usage: --persist-to ABSOLUTE_LOCAL_STATE --out ABSOLUTE_PRIVATE_JSON --confirm-worker-stopped');
 const persistTo=localPath(argv[1]),out=localPath(argv[3]);
 if(!out.endsWith('.private.json'))throw Error('private_json_output_required');
 const parent=dirname(out),actualParent=await realpath(parent);
 if(relative(parent,actualParent)!=='')throw Error('unsafe_output_directory');
 const root=await realpath(fileURLToPath(new URL('../../',import.meta.url)));
 const rel=relative(root,out);
 if(rel===''||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel)))throw Error('private_output_must_be_outside_repository');
 // Reserve the output first: never overwrite, never re-roll an existing plan.
 const file=await open(out,'wx',0o600);
 try{
  const handle=await openLocalDatabase(persistTo,{requireExisting:true,migrate:false});
  let plan:Awaited<ReturnType<typeof prepareFormationBackfillPlan>>;
  try{plan=await prepareFormationBackfillPlan(handle.db)}finally{await handle.close()}
  const bytes=JSON.stringify(plan,null,2)+'\n';
  await file.writeFile(bytes,'utf8');await file.sync();
  return {localOnly:true,applied:false,total:plan.total,...plan.counts,unrelatedFieldsUnchanged:plan.unrelatedFieldsUnchanged,sourceUnchanged:plan.sourceUnchanged,sha256:createHash('sha256').update(bytes).digest('hex')};
 }finally{await file.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(await runLocalFormationPreparation(process.argv.slice(2))))}
 catch(error){console.error(error instanceof Error?error.message:'local_formation_preparation_failed');process.exitCode=1}
}
