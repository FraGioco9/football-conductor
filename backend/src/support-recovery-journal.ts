// Independent D1 write-ahead evidence for irreversible Support effects.
// Cross-database work is NOT atomic. An unfinished intent is a recovery
// obligation, not proof of a deletion or provider result. No automatic replay.
import type {Database} from './database.ts';
import {requireSupportRecoveryFence,type SupportRecoveryEnv} from './support-recovery-fence.ts';
import {supportId,supportToken} from './support-wire.ts';
import type {SupportEnvironment} from './support-mail-policy.ts';
type DeletionKind='ERASE'|'PURGE_CONVERSATION'|'PURGE_QUARANTINE'|'PURGE_TOMBSTONE';
type Outcome='APPLIED'|'NO_EFFECT'|'ACCEPTED'|'REJECTED'|'UNKNOWN';
type Entry={id:string;epoch:string;kind:DeletionKind|'DISPATCH';target_id:string;conversation_id:string|null;expected_version:number|null;outcome:string;created_at:number;completed_at:number|null};
export interface SupportRecoveryJournal{
 beginDeletion(kind:DeletionKind,target:string,now:number,id?:string):Promise<string>;
 claimDispatch(id:string,conversation:string,version:number,now:number):Promise<boolean>;
 finish(id:string,outcome:Outcome,now:number):Promise<void>;
}
export async function openSupportRecoveryJournal(env:SupportRecoveryEnv,mode:SupportEnvironment):Promise<SupportRecoveryJournal|undefined>{
 if(mode==='local')return undefined;
 await requireSupportRecoveryFence(env,mode);
 const db=env.SUPPORT_DB!,witness=env.SUPPORT_RECOVERY_DB!;
 const local=await db.prepare("SELECT epoch FROM support_restore_identity WHERE singleton=1").first<{epoch:string}>();
 if(!local||!supportToken(local.epoch))throw Error('support_recovery_fenced');
 const epoch=local.epoch;
 const active="EXISTS(SELECT 1 FROM support_recovery_guard WHERE singleton=1 AND environment=? AND epoch=? AND state='ACTIVE')";
 const ensure=async()=>{
  await requireSupportRecoveryFence(env,mode);
  const marker=await db.prepare("SELECT epoch FROM support_restore_identity WHERE singleton=1").first<{epoch:string}>();
  if(marker?.epoch!==epoch)throw Error('support_recovery_fenced');
 };
 const validTime=(now:number)=>Number.isSafeInteger(now)&&now>=0;
 async function begin(kind:Entry['kind'],target:string,now:number,id:string,conversation:string|null,version:number|null){
  if(!supportId(id)||!supportId(target)||!validTime(now)||kind==='DISPATCH'&&(!supportId(conversation)||!Number.isSafeInteger(version)||version!<0))throw Error('support_recovery_fenced');
  await ensure();
  const inserted=await witness.prepare("INSERT INTO support_recovery_journal(id,epoch,kind,target_id,conversation_id,expected_version,created_at,outcome) SELECT ?,?,?,?,?,?,?,'INTENT' WHERE "+active+" ON CONFLICT DO NOTHING").bind(id,epoch,kind,target,conversation,version,now,mode,epoch).run();
  if(inserted.meta.changes!==1){
   // Duplicate dispatch claim must never cause a provider call. Distinguish
   // it from an unavailable/fenced witness with a fresh check.
   await ensure();
   return false;
  }
  await ensure();
  return true;
 }
 return {
  async beginDeletion(kind,target,now,id=crypto.randomUUID()){
   if(!await begin(kind,target,now,id,null,null))throw Error('support_recovery_fenced');
   return id;
  },
  async claimDispatch(id,conversation,version,now){return begin('DISPATCH',id,now,id,conversation,version)},
  async finish(id,outcome,now){
   if(!supportId(id)||!validTime(now))throw Error('support_recovery_fenced');
   // Final evidence remains writable after a fence to record a result of an
   // already-started operation, but cannot create or change an intent's scope.
   const updated=await witness.prepare("UPDATE support_recovery_journal SET outcome=?,completed_at=MAX(created_at,?) WHERE id=? AND epoch=? AND outcome='INTENT' AND EXISTS(SELECT 1 FROM support_recovery_guard WHERE singleton=1 AND environment=?)").bind(outcome,now,id,epoch,mode).run();
   if(updated.meta.changes!==1)throw Error('support_recovery_fenced');
  }
 };
}
// Offline read-only review of a restored candidate, while witness remains
// FENCED. Pages are explicitly incomplete until the entire journal is reviewed.
// No function in this module can rotate an epoch or reactivate any store.
export async function inspectSupportRestorePage(db:Database,witness:Database,mode:Exclude<SupportEnvironment,'local'>,after:string|null=null,limit=25){
 if(db===witness||after!==null&&!supportId(after)||!Number.isSafeInteger(limit)||limit<1||limit>25)throw Error('support_recovery_fenced');
 const guard=await witness.prepare("SELECT environment,state,epoch FROM support_recovery_guard WHERE singleton=1").first<{environment:string;state:string;epoch:string}>();
 const identity=await db.prepare("SELECT environment FROM support_store_identity WHERE singleton=1").first<{environment:string}>();
 if(guard?.environment!==mode||guard.state!=='FENCED'||identity?.environment!==mode||await db.prepare("SELECT name FROM sqlite_master WHERE name='support_recovery_guard'").first())throw Error('support_recovery_fenced');
 const page=(await witness.prepare("SELECT id,epoch,kind,target_id,conversation_id,expected_version,outcome,created_at,completed_at FROM support_recovery_journal WHERE id>? ORDER BY id LIMIT ?").bind(after??'',limit+1).all<Entry>()).results;
 const items=[];
 for(const entry of page.slice(0,limit)){
  let review=entry.outcome==='INTENT';
  if(entry.kind==='DISPATCH'){
   const receipt=await db.prepare("SELECT state,dispatch_claimed_at,conversation_id,expected_version FROM support_reply_attempts WHERE id=?").bind(entry.target_id).first<{state:string;dispatch_claimed_at:number|null;conversation_id:string;expected_version:number}>();
   // Missing/mismatched receipts need explicit review, even if a later
   // deletion may explain them. Never reconstruct or resend automatically.
   review=review||!receipt||receipt.dispatch_claimed_at===null||receipt.conversation_id!==entry.conversation_id||receipt.expected_version!==entry.expected_version||receipt.state!==entry.outcome||entry.outcome==='UNKNOWN';
  }else if(entry.outcome==='APPLIED'){
   if(entry.kind==='ERASE'||entry.kind==='PURGE_CONVERSATION'){
    review=review||!!await db.prepare("SELECT id FROM support_conversations WHERE id=? UNION ALL SELECT conversation_id FROM support_receipts WHERE conversation_id=? LIMIT 1").bind(entry.target_id,entry.target_id).first();
   }else{
    review=review||!!await db.prepare("SELECT attempt_id FROM support_receipts WHERE attempt_id=? AND disposition!='TOMBSTONE'").bind(entry.target_id).first();
    if(entry.kind==='PURGE_TOMBSTONE')review=review||!!await db.prepare("SELECT attempt_id FROM support_receipts WHERE attempt_id=?").bind(entry.target_id).first();
   }
  }
  items.push({id:entry.id,kind:entry.kind,targetId:entry.target_id,outcome:entry.outcome,reviewRequired:review});
 }
 const again=await witness.prepare("SELECT environment,state,epoch FROM support_recovery_guard WHERE singleton=1").first<{environment:string;state:string;epoch:string}>();
 if(again?.environment!==mode||again.state!=='FENCED'||again.epoch!==guard.epoch)throw Error('support_recovery_fenced');
 return {items,next:page.length>limit?items.at(-1)!.id:null,activationAuthorized:false};
}
