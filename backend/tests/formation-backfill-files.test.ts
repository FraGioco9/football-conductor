import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,symlink,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {formationSha256,readReviewedFormationBytes,ensureFormationBackup} from '../tools/formation-backfill-files.mts';
test('GEN-04 reviewed plan SHA-256 and exclusive durable logical backup',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'fc-formation-files-'));
 try{
  const path=join(dir,'plan.private.json'),backup=join(dir,'backup.private.json'),link=join(dir,'link.private.json');
  const bytes=Buffer.from(JSON.stringify({records:[{id:1,beforePayloadJson:'{"id":1}',afterPayloadJson:'{"id":1,"formationClubId":"IT-1"}'}]}));
  const sha=formationSha256(bytes);
  await writeFile(path,bytes);
  await assert.rejects(readReviewedFormationBytes(path,'0'.repeat(64)),/formation_plan_sha256_mismatch/);
  const approved=await readReviewedFormationBytes(path,sha);
  assert.deepEqual(approved,bytes);
  assert.equal(await ensureFormationBackup(backup,approved,sha),sha);
  assert.deepEqual(await readFile(backup),bytes);
  const first=await stat(backup);
  assert.equal(await ensureFormationBackup(backup,approved,sha),sha);
  assert.equal((await stat(backup)).mtimeMs,first.mtimeMs);
  await assert.rejects(ensureFormationBackup(backup,Buffer.from('altered'),sha),/formation_plan_sha256_mismatch/);
  await writeFile(backup,'wrong backup');
  await assert.rejects(ensureFormationBackup(backup,approved,sha),/formation_backup_sha256_mismatch/);
  assert.equal(await readFile(backup,'utf8'),'wrong backup');
  await writeFile(path,'changed plan');
  await assert.rejects(readReviewedFormationBytes(path,sha),/formation_plan_sha256_mismatch/);
  await symlink(path,link);
  await assert.rejects(readReviewedFormationBytes(link,sha),/invalid_private_file/);
  await assert.rejects(ensureFormationBackup(link,approved,sha),/invalid_private_file/);
  assert.equal(await readFile(path,'utf8'),'changed plan');
  console.log('GEN04_LOCAL_BACKUP '+JSON.stringify({shaVerified:true,backupBytesIdentical:true,replayNoOverwrite:true,wrongBackupRejected:true,changedPlanRejected:true,symlinkRejected:true}));
 }finally{await rm(dir,{recursive:true,force:true})}
});
