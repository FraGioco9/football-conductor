import {requireDomainVersion,type DeterministicDomainVersion} from '../../deterministic-generation-domains.mjs';
/** D12-F4 isolated boundary and manifest policy (TC-06–08).
 * No clock mutation, scheduler, official match or receipt writer.
 * The durable adapter must establish exact canonical admission, frozen input
 * hashes, guarded persistence and a same-transaction dependent-consumer fence. */
import {parseWorldV1,type WorldV1} from '../../types.ts';
import {dailyProgressionEventId,type DailyBoundary} from './natural-development.ts';
import {isTrainingDay} from './training-daily.ts';
import {progressionDomainDigest} from './private-progression-context.ts';
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const whole=(v:number,min=0)=>Number.isSafeInteger(v)&&v>=min;
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const DAILY_MANIFEST_PAGE_SIZE=100;
export type NextDailyBoundary=Readonly<{source:WorldV1;target:DailyBoundary;eventId:string;training:boolean}>;
/** Existing match planner targets world.day+1 BEFORE its clock CAS. Day 0
 * preparation is not an XP event; the destination day 1 is. No wraparound. */
export function nextDailyBoundary(input:WorldV1):NextDailyBoundary{
 const source=Object.freeze(parseWorldV1(input));
 check(source.seasonNumber>=1&&source.revision<Number.MAX_SAFE_INTEGER&&((source.phase==='preparing'&&source.day===0)||(source.phase==='active'&&source.day>=1&&source.day<56)),'no next sporting daily boundary');
 const target=Object.freeze({generation:source.generation,season:source.seasonNumber,day:source.day+1});
 return Object.freeze({source,target,eventId:dailyProgressionEventId(target),training:isTrainingDay(target.day)});
}
export type DailyStage='freeze-daily'|'process-daily'|'reconcile-daily'|'daily-barrier'|'fixture-consumers'|'awards'|'rewards'|'payroll'|'archive'|'close';
/** Dependency order only. This neither schedules official matches nor makes
 * existing reward/payroll/season authority optional. Sporting XP awaits D12-ME. */
export function dailyDependencyOrder(day:number):readonly DailyStage[]{
 check(whole(day,1)&&day<=56,'invalid daily dependency day');
 return Object.freeze(['freeze-daily','process-daily','reconcile-daily','daily-barrier','fixture-consumers',...(day===55?['awards' as const]:[]),...(day===28||day===56?['rewards' as const,'payroll' as const]:[]),...(day===56?['archive' as const,'close' as const]:[])] as DailyStage[]);
}
export type FrozenDailyUnit=Readonly<{
 playerId:number;requestHash:string;beforeHash:string;afterHash:string;
 historyHash:string;derivedHash:string;changeCount:number;trainingFreezeHash:string|null;
}>;
export type ManifestProgress=Readonly<{domainVersion?:2;eventId:string;sourceRevision:number;scopeHash:string;expectedCount:number;count:number;lastPlayerId:number;root:string}>;
/** A private canonical streaming root; exact admitted population and the
 * source/pin hashes must originate from the durable guarded adapter, never
 * a client or untrusted receipt. No arbitrary page-size dependence. */
export async function beginDailyManifest(boundary:NextDailyBoundary,scopeHash:string,expectedCount:number,domainVersion:DeterministicDomainVersion=1):Promise<ManifestProgress>{
 const verified=nextDailyBoundary(boundary.source);
 check(boundary.eventId===verified.eventId&&JSON.stringify(boundary.target)===JSON.stringify(verified.target)&&boundary.training===verified.training&&hash(scopeHash)&&whole(expectedCount),'invalid manifest header');
 return Object.freeze({...(requireDomainVersion(domainVersion)===2?{domainVersion:2 as const}:{}),eventId:verified.eventId,sourceRevision:verified.source.revision,scopeHash,expectedCount,count:0,lastPlayerId:0,root:await progressionDomainDigest('manifest',domainVersion,[verified.eventId,verified.source.revision,scopeHash,expectedCount])});
}
function unitValid(u:FrozenDailyUnit){
 check(whole(u.playerId,1)&&[u.requestHash,u.beforeHash,u.afterHash,u.historyHash,u.derivedHash].every(hash)&&whole(u.changeCount)&&u.changeCount<=20&&(u.trainingFreezeHash===null||hash(u.trainingFreezeHash)),'invalid frozen daily unit');
}
export async function appendDailyManifestPage(p:ManifestProgress,afterPlayerId:number,units:readonly FrozenDailyUnit[]):Promise<ManifestProgress>{
 check(hash(p.root)&&whole(p.count)&&whole(p.expectedCount)&&whole(p.lastPlayerId)&&p.count<=p.expectedCount&&afterPlayerId===p.lastPlayerId&&units.length>=1&&units.length<=DAILY_MANIFEST_PAGE_SIZE&&units.length<=p.expectedCount-p.count,'invalid manifest page');
 const domainVersion=requireDomainVersion(p.domainVersion??1);
 let root=p.root,last=p.lastPlayerId;
 for(const u of units){
  unitValid(u);check(u.playerId>last,'unordered or duplicate manifest player');
  root=await progressionDomainDigest('manifestUnit',domainVersion,[root,u.playerId,u.requestHash,u.beforeHash,u.afterHash,u.historyHash,u.derivedHash,u.changeCount,u.trainingFreezeHash]);
  last=u.playerId;
 }
 return Object.freeze({...p,count:p.count+units.length,lastPlayerId:last,root});
}
export function completeDailyManifest(p:ManifestProgress){
 check(hash(p.root)&&whole(p.expectedCount)&&p.count===p.expectedCount,'incomplete daily manifest');
 return p;
}
export type DailyUnitReceipt=Readonly<{eventId:string;playerId:number;requestHash:string;beforeHash:string;afterHash:string;changeCount:number;committedAtMs:number;trainingFreezeHash:string|null}>;
export type ObservedUnit=Readonly<{playerId:number;stateHash:string;historyHash:string;derivedHash:string;receipt:DailyUnitReceipt|null}>;
export type UnitDisposition='missing'|'reconcile'|'complete';
/** Strict receipt-first recovery. A stale/conflicting receipt is corruption,
 * not a new grant. A derived-only failure is repaired without regranting XP.
 * Observations must be independently recomputed from authoritative rows. */
export function classifyDailyUnit(eventId:string,expected:FrozenDailyUnit,actual:ObservedUnit):UnitDisposition{
 unitValid(expected);
 check(actual.playerId===expected.playerId&&hash(actual.stateHash)&&hash(actual.historyHash)&&hash(actual.derivedHash),'invalid observed daily unit');
 const r=actual.receipt;
 if(!r){
  check(actual.stateHash===expected.beforeHash,'uncommitted daily state changed');
  return 'missing';
 }
 check(r.eventId===eventId&&r.playerId===expected.playerId&&r.requestHash===expected.requestHash&&r.beforeHash===expected.beforeHash&&r.afterHash===expected.afterHash&&r.changeCount===expected.changeCount&&r.trainingFreezeHash===expected.trainingFreezeHash&&whole(r.committedAtMs,1),'conflicting daily receipt');
 check(actual.stateHash===expected.afterHash&&actual.historyHash===expected.historyHash,'inconsistent committed daily state or history');
 return actual.derivedHash===expected.derivedHash?'complete':'reconcile';
}
export type ReconciliationPage=Readonly<{domainVersion?:2;afterPlayerId:number;lastPlayerId:number;count:number;missing:readonly number[];reconcile:readonly number[];receiptRoot:string}>;
/** One bounded page from an exact sealed manifest range; extras or missing
 * observations are errors, never silently counted as completed units. */
export async function reconcileDailyManifestPage(eventId:string,afterPlayerId:number,expected:readonly FrozenDailyUnit[],actual:readonly ObservedUnit[],domainVersion:DeterministicDomainVersion=1):Promise<ReconciliationPage>{
 check(whole(afterPlayerId)&&expected.length>0&&expected.length<=DAILY_MANIFEST_PAGE_SIZE&&expected.length===actual.length,'invalid reconciliation range');
 let last=afterPlayerId,root=await progressionDomainDigest('reconcilePage',domainVersion,[eventId,afterPlayerId]);
 const missing:number[]=[],reconcile:number[]=[];
 for(let i=0;i<expected.length;i++){
  const u=expected[i],o=actual[i];check(u.playerId>last,'unordered reconciliation range');
  const status=classifyDailyUnit(eventId,u,o);
  if(status==='missing')missing.push(u.playerId);else if(status==='reconcile')reconcile.push(u.playerId);
  root=await progressionDomainDigest('reconcileUnit',domainVersion,[root,u.playerId,status,o.receipt?.committedAtMs??null,o.stateHash,o.historyHash,o.derivedHash]);
  last=u.playerId;
 }
 return Object.freeze({...(domainVersion===2?{domainVersion:2 as const}:{}),afterPlayerId,lastPlayerId:last,count:expected.length,missing:Object.freeze(missing),reconcile:Object.freeze(reconcile),receiptRoot:root});
}
/** Candidate barrier summary, not an actual authorization token. The next
 * durable adapter must persist page coverage from sealed manifest rows and
 * recheck the completion proof in every dependent mutation transaction. */
export async function proposeDailyCompletion(manifest:ManifestProgress,pages:readonly ReconciliationPage[]){
 completeDailyManifest(manifest);
 const domainVersion=requireDomainVersion(manifest.domainVersion??1);
 let count=0,last=0,root=await progressionDomainDigest('reconcile',domainVersion,[manifest.root]);
 for(const p of pages){
  check((p.domainVersion??1)===domainVersion&&p.afterPlayerId===last&&whole(p.count,1)&&p.count<=DAILY_MANIFEST_PAGE_SIZE&&whole(p.lastPlayerId,last+1)&&hash(p.receiptRoot)&&p.missing.length===0&&p.reconcile.length===0,'daily barrier incomplete');
  count+=p.count;check(whole(count)&&count<=manifest.expectedCount,'excess reconciliation coverage');
  last=p.lastPlayerId;root=await progressionDomainDigest('reconcileRange',domainVersion,[root,p.afterPlayerId,p.lastPlayerId,p.count,p.receiptRoot]);
 }
 check(count===manifest.expectedCount&&last===manifest.lastPlayerId,'daily barrier coverage incomplete');
 return Object.freeze({eventId:manifest.eventId,sourceRevision:manifest.sourceRevision,manifestRoot:manifest.root,receiptRoot:root,count});
}
