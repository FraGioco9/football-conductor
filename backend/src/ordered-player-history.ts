/** REVIEW ONLY: bind independent player rows to a complete bounded operation
 * prefix and project contract/mandate history. No baseline authentication,
 * commercial authority, runtime routing or live writer. Consume all guards
 * in the same transaction; never substitute a current roster for a seal. */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {resolveRenewalLineage,type LineageTerm,type LineageEvent} from './ordered-renewal-lineage.ts';
import type {prepareOrderedOperationPrefix} from './ordered-operation-prefix.ts';
type Prefix=Awaited<ReturnType<typeof prepareOrderedOperationPrefix>>;
type Point={tick:number;order:number};
type Target={kind:'latest'}|{kind:'sealed';tick:number};
type Mandate={id:number;accountId:string;start:Point;signedOrder:number;legacyEnd:number|null;end:Point|null;endOrder:number|null;endKind:string|null};
const invalid=():never=>{throw Error('ordered_player_history_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const num=(v:unknown,min=0):number=>whole(v,min)?v:invalid();
const nullable=(v:unknown)=>v===null?null:num(v);
const str=(v:unknown):string=>typeof v==='string'&&v.length>0?v:invalid();
const tuple=(v:unknown,n:number):unknown[]=>Array.isArray(v)&&v.length===n?v:invalid();
const cmp=(a:Point,b:Point)=>a.tick-b.tick||a.order-b.order;
const MAX_ROWS=256;
const snapshotQuery=(playerId:string)=>`SELECT json_array(p.id,p.world_generation,p.entry_season,json_extract(p.payload_json,'$.career_status'),
 json(COALESCE((SELECT json_group_array(json(row_json)) FROM (SELECT json_array(c.id,c.player_id,c.world_generation,c.club_key,c.start_tick,c.clock_start_order,c.clock_signed_order,c.scheduled_end_tick,c.closed_tick,c.close_reason,c.signed_mandate_id) AS row_json FROM player_signed_contracts c WHERE c.player_id=p.id ORDER BY c.id LIMIT ${MAX_ROWS+1})),'[]')),
 json(COALESCE((SELECT json_group_array(json(row_json)) FROM (SELECT json_array(m.id,m.player_id,m.world_generation,m.account_id,m.start_tick,m.clock_start_order,m.end_tick,m.clock_end_tick,m.clock_end_order,m.clock_end_event_order,m.clock_end_kind) AS row_json FROM player_agent_mandates m WHERE m.player_id=p.id ORDER BY m.id LIMIT ${MAX_ROWS+1})),'[]'))) AS snapshot
 FROM generated_players p WHERE p.id=${playerId} AND p.world_generation=?`;
const snapshotSql=snapshotQuery('?');
const playerSources=new WeakMap<Statement,{db:Database;generation:string;id:number;snapshot:string}>();

/** Recheck the same byte-exact snapshots using one bound JSON value per group. */
export function packOrderedPlayerSourceGuards(db:Database,generation:string,guards:readonly Statement[],count:number){
 const result:Statement[]=[], encoder=new TextEncoder();
 let group:string[]=[],bytes=2,players=0;
 const flush=()=>{
  if(!group.length)return;
  const query=snapshotQuery('CAST(json_extract(expected.value,\'$[0]\') AS INTEGER)');
  result.push(abortUnless(db,`SELECT 1 WHERE NOT EXISTS(
   SELECT 1 FROM json_each(?) expected WHERE NOT EXISTS(
    SELECT 1 FROM (${query}) actual WHERE actual.snapshot=json_extract(expected.value,'$[1]') COLLATE BINARY
   )
  )`,['['+group.join(',')+']',generation]));
  group=[];bytes=2;
 };
 for(const guard of guards){
  const source=playerSources.get(guard);
  if(!source){result.push(guard);continue;}
  if(source.db!==db||source.generation!==generation)return invalid();
  const row=JSON.stringify([source.id,source.snapshot]),size=encoder.encode(row).byteLength;
  // Keep the original predicate for a row that cannot fit a packed value.
  if(size+2>65536){flush();result.push(guard);players++;continue;}
  if(group.length===64||bytes+size+(group.length?1:0)>65536)flush();
  bytes+=size+(group.length?1:0);
  group.push(row);players++;
 }
 flush();
 if(players!==count)return invalid();
 return result;
}
const cutoffSql=`SELECT json_array(d.sealed_order,d.world_revision,d.sealed_at_ms,d.policy_version) AS snapshot FROM player_contract_day_cutoffs d
 WHERE d.generation=? AND d.tick=? AND d.sealed_order<=? AND d.world_revision<=? AND d.world_revision>?
 AND NOT EXISTS(SELECT 1 FROM player_contract_clock_operations o WHERE o.generation=d.generation AND ((o.operation_order<=d.sealed_order AND (o.observed_tick>d.tick OR o.world_revision>=d.world_revision)) OR (o.operation_order>d.sealed_order AND o.world_revision<d.world_revision)))`;
export async function prepareOrderedPlayerHistoryEvidence(db:Database,prefix:Prefix,playerId:number,target:Target={kind:'latest'}){
 if(!whole(playerId,1)||!target||!['latest','sealed'].includes(target.kind))return invalid();
 const row=await db.prepare(snapshotSql).bind(playerId,prefix.scope.generation).first<{snapshot:string}>();
 return projectPlayerSnapshot(db,prefix,playerId,target,row);
}

/** Fetch an internally planned page in a single D1 call. Each statement
 * uses the same snapshot query as the single-player reviewer. */
export async function prepareOrderedPlayerHistoryPage(db:Database,prefix:Prefix,ids:readonly number[]){
 const players=[...ids];
 if(players.length<1||players.length>64||players.some((id,i)=>!whole(id,1)||(i>0&&id<=players[i-1])))return invalid();
 const results=await db.batch(players.map(id=>db.prepare(snapshotSql).bind(id,prefix.scope.generation)));
 if(results.length!==players.length)return invalid();
 return Promise.all(results.map(({results},i)=>{
  if(results.length!==1)return invalid();
  return projectPlayerSnapshot(db,prefix,players[i],{kind:'latest'},results[0]);
 }));
}

/** Internal multi-day review. The caller must independently verify and retain
 * the complete cutoff-chain guards; supplied points alone are not evidence. */
export async function prepareOrderedPlayerPayrollPage(db:Database,prefix:Prefix,ids:readonly number[],points:readonly Point[]){
 const players=[...ids],cutoffs=points.map(p=>({...p}));
 if(players.length<1||players.length>64||players.some((id,i)=>!whole(id,1)||(i>0&&id<=players[i-1]))||
  cutoffs.length<1||cutoffs.length>56||cutoffs.some((p,i)=>!whole(p.tick,prefix.epoch.firstTick)||p.tick>(prefix.scope.seasonNumber-1)*56+prefix.scope.day-1||!whole(p.order)||p.order>prefix.scope.watermark||(i>0&&(p.tick!==cutoffs[i-1].tick+1||p.order<cutoffs[i-1].order))))return invalid();
 const results=await db.batch(players.map(id=>db.prepare(snapshotSql).bind(id,prefix.scope.generation)));
 if(results.length!==players.length)return invalid();
 return Promise.all(results.map(async({results},i)=>{
  if(results.length!==1)return invalid();
  const result=await projectPlayerSnapshot(db,prefix,players[i],{kind:'latest'},results[0],cutoffs);
  if(!result.payroll)return invalid();
  return {evidence:result.evidence,guards:result.guards,payroll:result.payroll};
 }));
}

async function projectPlayerSnapshot(db:Database,prefix:Prefix,playerId:number,target:Target,row:Record<string,unknown>|null,payrollPoints?:readonly Point[]){
 const {scope,epoch}=prefix,g=scope.generation,w=scope.watermark,latestTick=(scope.seasonNumber-1)*56+scope.day-1;
 const args=[playerId,g];
 if(!row||typeof row.snapshot!=='string'||row.snapshot.length>500000)return invalid();
 const s=tuple(JSON.parse(row.snapshot),6),entry=num(s[2]);
 if(s[0]!==playerId||s[1]!==g||entry>scope.seasonNumber||!['active','retired'].includes(str(s[3]))||!Array.isArray(s[4])||!Array.isArray(s[5])||s[4].length>MAX_ROWS||s[5].length>MAX_ROWS)return invalid();
 const sourceGuard=abortUnless(db,`SELECT 1 FROM (${snapshotSql}) WHERE snapshot=?`,[...args,row.snapshot]);
 playerSources.set(sourceGuard,{db,generation:g,id:playerId,snapshot:row.snapshot});
 const guards=[...prefix.guards,sourceGuard];
 const sign=new Map<number,{order:number;tick:number}>(),signatureMandates=new Map<number,{order:number;tick:number;mandateId:number|null}>(),acquire=new Map<number,{order:number;tick:number}>(),close=new Map<number,{order:number;tick:number;kind:'transfer'|'retirement'}>(),events:LineageEvent[]=[];
 const addClose=(id:number,order:number,tick:number,kind:'transfer'|'retirement')=>{if(close.has(id))return invalid();close.set(id,{order,tick,kind})};
 for(const o of prefix.operations){
  if(o.version==='boundary-v1'){
   for(const e of o.events)if(e.playerId===playerId)events.push(e.event);
   for(const [id,p] of o.mandateClosures)if(p===playerId)addClose(id,o.operationOrder,o.observedTick,'retirement');
  }else if(o.playerId===playerId){
   if(o.successorContractId!==null){if(sign.has(o.successorContractId))return invalid();sign.set(o.successorContractId,{order:o.operationOrder,tick:o.observedTick})}
   if(o.acquiredMandateId!==null){if(acquire.has(o.acquiredMandateId))return invalid();acquire.set(o.acquiredMandateId,{order:o.operationOrder,tick:o.observedTick})}
   if(o.closedMandateId!==null)addClose(o.closedMandateId,o.operationOrder,o.observedTick,'transfer');
   if(o.event)events.push(o.event);
  }
 }
 const terms:LineageTerm[]=s[4].map(raw=>{
  const r=tuple(raw,11),id=num(r[0],1),signedOrder=num(r[6]),legacy=nullable(r[8]),origin=sign.get(id);
  if(r[1]!==playerId||r[2]!==g||signedOrder>w||signedOrder!==(origin?.order??0)||(legacy===null)!==(r[9]===null)||(legacy!==null&&legacy>epoch.firstTick))return invalid();
  if(origin)signatureMandates.set(id,{...origin,mandateId:r[10]===null?null:num(r[10],1)});
  sign.delete(id);
  const kind=r[9];if(kind!==null&&kind!=='expiry'&&kind!=='release'&&kind!=='transfer'&&kind!=='retirement')return invalid();
  return {id,playerId,generation:g,clubKey:str(r[3]),start:{tick:num(r[4]),order:num(r[5])},signedOrder,scheduledEndTick:num(r[7],1),legacyEnd:legacy===null?null:{tick:legacy,kind:kind as NonNullable<LineageTerm['legacyEnd']>['kind']}};
 });
 if(sign.size)return invalid();
 const mandateIds=new Set<number>();
 const mandates:Mandate[]=s[5].map(raw=>{
  const r=tuple(raw,11),id=num(r[0],1),signedOrder=num(r[5]),start={tick:num(r[4]),order:signedOrder},legacyEnd=nullable(r[6]),a=acquire.get(id),c=close.get(id);
  if(r[1]!==playerId||r[2]!==g||mandateIds.has(id)||signedOrder>w||signedOrder!==(a?.order??0)||(a&&start.tick!==a.tick)||(signedOrder>0&&start.tick<epoch.firstTick))return invalid();
  mandateIds.add(id);acquire.delete(id);close.delete(id);
  if(legacyEnd!==null&&(signedOrder!==0||legacyEnd>epoch.firstTick||cmp({tick:legacyEnd,order:0},start)<0||c))return invalid();
  const end=c?{tick:c.tick,order:c.kind==='transfer'?c.order:0}:null;
  if(r[7]!== (end?.tick??null)||r[8]!==(end?.order??null)||r[9]!==(c?.order??null)||r[10]!==(c?.kind??null)||(c&&(c.order<=signedOrder||cmp(end!,start)<0)))return invalid();
  return {id,accountId:str(r[3]),start,signedOrder,legacyEnd,end,endOrder:c?.order??null,endKind:c?.kind??null};
 });
 if(acquire.size||close.size)return invalid();
 const projectMandate=(point:Point,watermark:number)=>{
  const visible=mandates.filter(m=>m.signedOrder<=watermark).map(m=>({m,end:m.endOrder!==null&&m.endOrder<=watermark?m.end:m.legacyEnd===null?null:{tick:m.legacyEnd,order:0}})).filter(({m,end})=>!end||cmp(m.start,end)<0).sort((a,b)=>cmp(a.m.start,b.m.start));
  for(let i=1;i<visible.length;i++){const prev=visible[i-1].end;if(!prev||cmp(prev,visible[i].m.start)>0)return invalid()}
  if(visible.some(({m})=>cmp(m.start,point)>0))return invalid();
  const found=visible.find(({m,end})=>cmp(m.start,point)<=0&&(!end||cmp(point,end)<0));
  return found?{id:found.m.id,accountId:found.m.accountId,start:{...found.m.start},end:found.end?{...found.end}:null}:null;
 };
 for(const s of signatureMandates.values()){
  const mandate=projectMandate({tick:s.tick,order:s.order-1},s.order-1);
  if((mandate?.id??null)!==s.mandateId)return invalid();
 }
 const project=(point:Point,watermark:number)=>({...resolveRenewalLineage({generation:g,playerId,firstTick:epoch.firstTick,point,watermark},terms,events),mandate:projectMandate(point,watermark)});
 // Validate the full latest history even for a historical projection, then
 // derive the requested immutable cutoff without current career-status rules.
 const latest=project({tick:latestTick,order:w},w);
 if(s[3]==='retired'&&(latest.current||latest.future||latest.mandate))return invalid();
 const evidence={entrySeason:entry,careerStatus:s[3],termRows:s[4],mandateRows:s[5]};
 if(target.kind==='latest'){
  const payroll=payrollPoints?.map(point=>{
   if(entry>Math.floor(point.tick/56)+1)return invalid();
   const p=project(point,point.order);
   return {tick:point.tick,contract:p.current?{id:p.current.id,clubKey:p.current.clubKey}:null,
    mandate:p.mandate?{id:p.mandate.id,accountId:p.mandate.accountId}:null};
  });
  return {history:{...latest,point:{tick:latestTick,order:w},watermark:w},evidence,guards,payroll};
 }
 if(!whole(target.tick,epoch.firstTick)||target.tick>latestTick||entry>Math.floor(target.tick/56)+1)return invalid();
 const cutArgs=[g,target.tick,w,scope.revision,epoch.baselineRevision];
 const cut=await db.prepare(cutoffSql).bind(...cutArgs).first<{snapshot:string}>();
 if(!cut||typeof cut.snapshot!=='string')return invalid();
 const c=tuple(JSON.parse(cut.snapshot),4),watermark=num(c[0]);num(c[1]);num(c[2],1);
 if(watermark>w||c[3]!=='contract-clock-v2')return invalid();
 const point={tick:target.tick,order:watermark};
 guards.push(abortUnless(db,`SELECT 1 FROM (${cutoffSql}) WHERE snapshot=?`,[...cutArgs,cut.snapshot]));
 return {history:{...project(point,watermark),point,watermark},evidence,guards};
}
export async function prepareOrderedPlayerHistory(db:Database,prefix:Prefix,playerId:number,target:Target={kind:'latest'}){
 const {history,guards}=await prepareOrderedPlayerHistoryEvidence(db,prefix,playerId,target);return {...history,guards};
}

