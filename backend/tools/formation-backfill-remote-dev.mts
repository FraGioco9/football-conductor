#!/usr/bin/env node
/** Explicit remote DEV operator. No production/Preview target, schema changes or deployment. */
import {open,realpath} from 'node:fs/promises';
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {formationSha256,readReviewedFormationBytes,ensureFormationBackup} from './formation-backfill-files.mts';
import {FormationRemoteDatabase,FORMATION_DEV_ID,FORMATION_DEV_NAME} from './formation-backfill-remote-db.mts';
import {prepareFormationBackfillPlan} from './formation-backfill-plan.mts';
import {validateFormationPlan,inspectFormationApplication,applyFormationBackfillPlan} from './formation-backfill-apply.mts';
async function privatePath(value:string){
 if(!isAbsolute(value)||value.includes('://')||/^[\\/]{2}/.test(value))throw Error('explicit_private_path_required');
 const path=resolve(value),parent=dirname(path);
 if(!path.endsWith('.private.json')||relative(parent,await realpath(parent))!=='')throw Error('unsafe_private_path');
 const root=await realpath(fileURLToPath(new URL('../../',import.meta.url))),rel=relative(root,path);
 if(rel===''||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel)))throw Error('private_file_must_be_outside_repository');
 return path;
}
function client(writes=false){return new FormationRemoteDatabase(process.env.CLOUDFLARE_ACCOUNT_ID??'',process.env.CLOUDFLARE_API_TOKEN??'',writes)}
export async function runRemoteFormationOperator(argv:string[]){
 // Exact target must be explicit, even though transport hard-codes it.
 if(argv[1]!=='--target'||argv[2]!==FORMATION_DEV_NAME)throw Error('formation_remote_explicit_dev_target_required');
 if(argv[0]==='prepare'&&argv.length===5&&argv[3]==='--out'){
  const out=await privatePath(argv[4]),db=client();await db.verifyTarget();
  const file=await open(out,'wx',0o600);
  try{
   const plan=await prepareFormationBackfillPlan(db,Math.random,'remote-dev');
   const bytes=Buffer.from(JSON.stringify({databaseId:FORMATION_DEV_ID,plan},null,2)+'\n');
   await file.writeFile(bytes);await file.sync();
   return {localOnly:false,applied:false,total:plan.total,...plan.counts,sourceUnchanged:plan.sourceUnchanged,unrelatedFieldsUnchanged:plan.unrelatedFieldsUnchanged,sha256:formationSha256(bytes)};
  }finally{await file.close()}
 }
 if(argv[0]==='apply'&&argv.length===10&&argv[3]==='--plan'&&argv[5]==='--sha256'&&argv[7]==='--backup'&&argv[9]==='--apply-dev'){
  const planPath=await privatePath(argv[4]),backup=await privatePath(argv[8]),expected=argv[6];
  if(planPath===backup)throw Error('invalid_backup_path');
  const bytes=await readReviewedFormationBytes(planPath,expected),envelope=JSON.parse(bytes.toString('utf8'));
  if(envelope?.databaseId!==FORMATION_DEV_ID)throw Error('formation_remote_wrong_plan_target');
  const plan=validateFormationPlan(envelope.plan,'remote-dev');
  const db=client(true);await db.verifyTarget();
  const status=await inspectFormationApplication(db,plan,'remote-dev');
  // Logical before-image only; no full database copy/export. Mandatory and
  // verified before writes, including for exact replay.
  await ensureFormationBackup(backup,bytes,expected);
  const result=await applyFormationBackfillPlan(db,plan,'remote-dev');
  return {localOnly:false,database:FORMATION_DEV_NAME,planSha256:expected,backupSha256:expected,initialStatus:status,...result};
 }
 throw Error('Usage: prepare --target football-conductor-dev --out PRIVATE_JSON | apply --target football-conductor-dev --plan PRIVATE_JSON --sha256 REVIEWED_SHA --backup PRIVATE_JSON --apply-dev');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(await runRemoteFormationOperator(process.argv.slice(2))))}
 catch(error){console.error(error instanceof Error?error.message:'formation_remote_operator_failed');process.exitCode=1}
}
