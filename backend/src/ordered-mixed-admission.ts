/** REVIEW ONLY: common bounded V2/V3 ordinary clock admission and replay.
 * No signing, consent, quote, treasury, lifecycle or business eligibility.
 * A fresh result is a structural coordinate and CAS proof, NOT permission.
 * The V2 runtime reader and live HOLDs remain unchanged. Every guard must
 * be consumed in the eventual atomic receipt/fact batch.
 */
import type {Database} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {prepareOrderedHistoryReview} from './ordered-history-review.ts';
import type {OperationPrefix} from './ordered-operation-prefix.ts';
import {prepareOrderedV2ReceiptEvidence} from './ordered-contract-fact-plan.ts';
import {readOrderedRenewalReceipt} from './ordered-renewal-receipt.ts';
import type {OrdinaryClockKind} from './ordered-contract-operation-fence.ts';
type Manifest=Parameters<typeof prepareOrderedHistoryReview>[1];
type Scope=Parameters<typeof prepareOrderedHistoryReview>[2];
export type MixedAdmissionIdentity=Readonly<{generation:string;playerId:number;operationKey:string;requestHash:string}&({version:'v2';kind:OrdinaryClockKind}|{version:'v3';kind:'renewal'|'renewal_cancel'})>;
const kinds:readonly string[]=['free_agent_sign','renewal','transfer','mutual_release','precontract_sign','precontract_dissolve','mandate_acquire','mandate_transfer'];
const invalid=(why:string):never=>{throw Error('ordered_mixed_admission_'+why)};
const int=(x:unknown,min=0):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min;
const activeSql="SELECT 1 FROM generated_players WHERE id=? AND world_generation=? AND json_extract(payload_json,'$.career_status')='active'";
const keySql="SELECT operation_order,kind,request_hash,result_json FROM player_contract_clock_operations WHERE generation=? AND operation_key=?";
const unlockedSql=`SELECT 1 FROM world_state w WHERE w.id=1 AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=? AND w.phase='active'
 AND w.day BETWEEN 1 AND 55 AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation
 AND (d.phase<>'Completed' OR (d.season=w.season_number AND d.day=w.day+1)))
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations WHERE generation=w.generation AND operation_key=?)`;
export async function prepareOrderedMixedAdmission(db:Database,manifest:Manifest,scopeInput:Scope,input:MixedAdmissionIdentity,previous?:OperationPrefix){
 if(!input||!scopeInput||typeof input.generation!=='string'||input.generation!==scopeInput.generation||!int(input.playerId,1)||
 typeof input.operationKey!=='string'||input.operationKey.length<1||input.operationKey.length>240||/[\u0000-\u001f\u007f]/.test(input.operationKey)||
 typeof input.requestHash!=='string'||!/^[a-f0-9]{64}$/.test(input.requestHash)||
 !(input.version==='v2'&&kinds.includes(input.kind)||input.version==='v3'&&(input.kind==='renewal'||input.kind==='renewal_cancel')))return invalid('identity');
 const i={...input},scope={...scopeInput};
 // Optional retained prefix is a private reader capability; the prefix
 // reader rejects foreign identity/DB/epoch and retains all old guards.
 const history=await prepareOrderedHistoryReview(db,manifest,scope,[i.playerId],{kind:'latest'},previous);
 const keyArgs=[i.generation,i.operationKey];
 const saved=await db.prepare(keySql).bind(...keyArgs).first<{operation_order:number;kind:string;request_hash:string;result_json:string}>();
 if(saved){
  if(!int(saved.operation_order,1)||saved.operation_order>scope.watermark||saved.kind!==i.kind||saved.request_hash!==i.requestHash)return invalid('idempotency_conflict');
  const pin=abortUnless(db,`SELECT 1 FROM (${keySql}) WHERE operation_order=? AND kind=? AND request_hash=? AND result_json=?`,[...keyArgs,saved.operation_order,saved.kind,saved.request_hash,saved.result_json]);
  if(i.version==='v2'){
   const evidence=await prepareOrderedV2ReceiptEvidence(db,i.generation,saved.operation_order);
   if(evidence.receipt.playerId!==i.playerId||evidence.receipt.kind!==i.kind)return invalid('replay_identity');
   return {kind:'replay' as const,version:'v2' as const,receipt:evidence.receipt,guards:[...history.guards,pin,...evidence.guards]};
  }
  const evidence=await readOrderedRenewalReceipt(db,i.generation,saved.operation_order);
  if(evidence.requestHash!==i.requestHash||evidence.receipt.request.playerId!==i.playerId||evidence.receipt.request.kind!==i.kind||evidence.receipt.request.operationKey!==i.operationKey)return invalid('replay_identity');
  return {kind:'replay' as const,version:'v3' as const,receipt:evidence.receipt,guards:[...history.guards,pin,...evidence.guards]};
 }
 if(scope.phase!=='active'||scope.day>=56||scope.watermark>=128)return invalid('clock_scope');
 const guard=async(sql:string,args:unknown[])=>{
  if(!await db.prepare(sql).bind(...args).first())return invalid('stale_or_locked');
  return abortUnless(db,sql,args);
 };
 const guards=[...history.guards,await guard(activeSql,[i.playerId,i.generation]),
  await guard(unlockedSql,[i.generation,scope.revision,scope.seasonNumber,scope.day,i.operationKey])];
 return {kind:'fresh' as const,identity:i,history,operationOrder:scope.watermark+1,observedTick:(scope.seasonNumber-1)*56+scope.day-1,guards};
}
