// Independent restore fence. The witness database must never be restored
// together with Support D1. No automatic epoch update/reactivation exists.
// This is an interlock for a controlled restore procedure, NOT an external
// deletion/dispatch ledger or detection of out-of-band same-epoch restores.
import type {Database} from './database.ts';
import {supportToken} from './support-wire.ts';
import type {SupportEnvironment} from './support-mail-policy.ts';
export interface SupportRecoveryEnv{
 SUPPORT_DB?:Database;SUPPORT_RECOVERY_DB?:Database;
}
export async function requireSupportRecoveryFence(env:SupportRecoveryEnv,mode:SupportEnvironment){
 if(mode==='local')return; // disposable local execution only; DB identity still checked by caller.
 try{
  const db=env.SUPPORT_DB,witness=env.SUPPORT_RECOVERY_DB;
  if(!db||!witness||db===witness)throw Error();
  // Reject accidental aliasing even if runtime wrappers have different identity.
  if(await witness.prepare("SELECT name FROM sqlite_master WHERE name='support_store_identity'").first())throw Error();
  if(await db.prepare("SELECT name FROM sqlite_master WHERE name='support_recovery_guard'").first())throw Error();
  const local=await db.prepare("SELECT epoch FROM support_restore_identity WHERE singleton=1").first<{epoch:string}>();
  const external=await witness.prepare("SELECT environment,epoch,state FROM support_recovery_guard WHERE singleton=1").first<{environment:string;epoch:string;state:string}>();
  if(!local||!external||external.environment!==mode||external.state!=='ACTIVE'||!supportToken(local.epoch)||local.epoch!==external.epoch)throw Error();
 }catch{throw Error('support_recovery_fenced')}
}
