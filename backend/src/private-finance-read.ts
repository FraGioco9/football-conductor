/** D01-M02: internal private actual-CC read candidate. Deliberately not
 * registered in HTTP/Worker routes. No ledger writer, provisioning or migration.
 * The authenticated transport must provide the canonical session, never a
 * client-supplied actor. Cross-request checkpoint/continuation remains HOLD. */
import type {Database,Statement} from './database.ts';
import {ApiError} from './errors.ts';
import {clubTreasuryId,userWalletId,CC_LIMIT} from './economic-ledger.ts';
import {clubSessionGuard,prepareClubCapabilityGuard,type ClubSessionIdentity} from './club-role-authority.ts';
import {CC_DENOMINATION,baseToCc} from '../../assets/cc-denomination.mjs';

export type PrivateFinanceScope={kind:'club';clubKey:string}|{kind:'wallet'};
const categories=['initial-capital','rewards','player-payroll','coach-payroll','coach-dismissal','coach-resignation','other'] as const;
type Category=typeof categories[number];
// Same explicit stable rank as G08 V1; generated only from trusted constants.
const categoryRank='CASE category '+categories.map((c,i)=>`WHEN '${c}' THEN ${i}`).join(' ')+' ELSE '+categories.length+' END';
const sorts=['date','amount','category'] as const;
const directions=['all','in','out'] as const;
type FinanceQuery={season:number|null;from:number|null;until:number|null;category:Category|null;direction:typeof directions[number];search:string;sort:typeof sorts[number];order:'asc'|'desc'};
const limit=50;
const invalid=()=>new ApiError(422,'invalid_private_finance_query');
const unavailable=()=>new ApiError(503,'private_finance_unavailable');
const missing=()=>new ApiError(404,'private_finance_receipt_not_found');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const safeInt=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n);
function checkedInt(n:unknown,min:number,max:number):number{
 if(!safeInt(n)||n<min||n>max)throw unavailable();
 return n;
}
function date(value:string|null):number|null{
 if(value===null)return null;
 if(!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value))throw invalid();
 const ms=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==value)throw invalid();
 return ms/1000;
}
export function parsePrivateFinanceQuery(scope:PrivateFinanceScope,params:URLSearchParams):FinanceQuery{
 const allowed=['category','direction','q','sort','order',...(scope.kind==='club'?['season']:['from','to'])];
 const seen=new Set<string>();
 // forEach avoids requiring DOM.Iterable in the Worker tsconfig.
 params.forEach((_value,key)=>{if(!allowed.includes(key)||seen.has(key))throw invalid();seen.add(key)});
 const rawSeason=params.get('season');
 if(rawSeason!==null&&!/^(0|[1-9][0-9]{0,9})$/.test(rawSeason))throw invalid();
 const season=rawSeason===null?null:Number(rawSeason);
 const from=date(params.get('from')),to=date(params.get('to'));
 if(from!==null&&to!==null&&from>to)throw invalid();
 const category=params.get('category'),direction=params.get('direction')??'all',sort=params.get('sort')??'date',order=params.get('order')??'desc';
 const search=params.get('q')??'';
 if(category!==null&&!categories.includes(category as Category)||!directions.includes(direction as FinanceQuery['direction'])||!sorts.includes(sort as FinanceQuery['sort'])||order!=='asc'&&order!=='desc'||search.length>80||/[\u0000-\u001f\u007f]/.test(search))throw invalid();
 return {season,from,until:to===null?null:to+86400,category:category as Category|null,direction:direction as FinanceQuery['direction'],search:search.trim().toLowerCase(),sort:sort as FinanceQuery['sort'],order};
}
function amountCc(value:unknown):string{
 // CAST SUM AS TEXT in SQL, before JS numeric conversion. Refuse overflow
 // rather than approximating large lifetime turnover. The shared scale is
 // the only denomination conversion; values in this DTO are display CC.
 if(typeof value==='string'&&!/^(0|-?[1-9][0-9]*)$/.test(value))throw unavailable();
 if(typeof value!=='string'&&!safeInt(value))throw unavailable();
 try{return String(baseToCc(Number(value)))}catch{throw unavailable()}
}
type OwnedScope={id:string;kind:'CLUB_TREASURY'|'USER_WALLET';owner:string;guards:Statement[]};
async function prepareScope(db:Database,session:ClubSessionIdentity,scope:PrivateFinanceScope,now:number):Promise<OwnedScope>{
 if(!safeInt(now)||now<=0||!session?.actor?.id||!session.digest||!session.csrfDigest)throw new ApiError(401,'authentication_required');
 if(scope.kind==='club'){
  const id=clubTreasuryId(scope.clubKey);
  const proof=await prepareClubCapabilityGuard(db,session,scope.clubKey,'finances',now);
  return {id,kind:'CLUB_TREASURY',owner:scope.clubKey,guards:proof.guards};
 }
 return {id:userWalletId(session.actor.id),kind:'USER_WALLET',owner:session.actor.id,guards:[clubSessionGuard(db,session,now)]};
}
const ownedSql="SELECT id,kind,owner_id FROM economic_accounts WHERE id=? AND kind=? AND owner_id=?";
const ownedArgs=(s:OwnedScope)=>[s.id,s.kind,s.owner];
function metaStatement(db:Database,s:OwnedScope,season:number|null){
 // The wallet has no dependency on Genesis policy or seasonal history.
 // Only the club branch reads those facts, and matches its opening credit
 // to the completed policy's exact own-club key, amount and configuration.
 // Frozen posting does not invalidate otherwise verified read facts.
 const club=s.kind==='CLUB_TREASURY';
 const seasonFields=club?`COALESCE(?,w.season_number) AS selected_season,
 CASE WHEN ? IS NULL OR ?=w.season_number OR EXISTS(SELECT 1 FROM seasons p WHERE p.generation=w.generation AND p.season_number=?) THEN 1 ELSE 0 END AS season_known`:
 'w.season_number AS selected_season,1 AS season_known';
 const funding=club?`CASE WHEN EXISTS(
 SELECT 1 FROM economic_genesis_status g JOIN economic_policy_versions p ON p.version=g.version
 JOIN json_each(p.club_opening_json) j ON j.key=a.owner_id
 JOIN economic_entries e ON e.account_id=a.id
 JOIN economic_transactions t ON t.id=e.transaction_id
 WHERE g.generation=w.generation AND g.completed=1 AND g.funded_clubs=g.expected_funded_clubs
 AND j.type='integer' AND j.value>0 AND e.amount_cc=j.value
 AND t.purpose='CLUB_OPENING' AND t.config_version=g.version AND t.source_id=a.owner_id
 AND t.business_key='economic-genesis:club:'||a.owner_id AND t.generation IS NULL
 ) THEN 1 ELSE 0 END`:'0';
 return db.prepare(`WITH owned AS (${ownedSql})
 SELECT w.generation,w.season_number,${seasonFields},
 CASE WHEN a.id IS NULL THEN 0 ELSE 1 END AS account_exists,
 b.balance_cc,b.reserved_cc,b.available_cc,${funding} AS club_funded
 FROM world_state w LEFT JOIN owned a ON 1=1 LEFT JOIN economic_available_balances b ON b.id=a.id WHERE w.id=1`)
 .bind(...ownedArgs(s),...(club?[season,season,season,season]:[]));
}
type Meta={generation:string;selectedSeason:number;status:'available'|'uninitialized'|'unavailable';balance:{balanceCc:string;heldCc:string;availableCc:string}|null;seasonKnown:boolean};
function projectMeta(rows:Record<string,unknown>[],scope:PrivateFinanceScope):Meta{
 if(rows.length!==1)throw unavailable();
 const r=rows[0];
 if(!isUuid(r.generation))throw unavailable();
 const current=checkedInt(r.season_number,0,Number.MAX_SAFE_INTEGER);
 const selectedSeason=checkedInt(r.selected_season,0,Number.MAX_SAFE_INTEGER);
 const seasonKnown=checkedInt(r.season_known,0,1)===1&&selectedSeason<=current;
 const exists=checkedInt(r.account_exists,0,1)===1;
 const basic={generation:r.generation,selectedSeason,seasonKnown};
 if(!exists)return {...basic,status:'uninitialized',balance:null};
 const b=checkedInt(r.balance_cc,0,CC_LIMIT),h=checkedInt(r.reserved_cc,0,b),a=checkedInt(r.available_cc,0,b);
 if(a!==b-h)throw unavailable();
 if(scope.kind==='club'&&checkedInt(r.club_funded,0,1)!==1)return {...basic,status:'unavailable',balance:null};
 return {...basic,status:'available',balance:{balanceCc:amountCc(b),heldCc:amountCc(h),availableCc:amountCc(a)}};
}
// A single account leg, never positive total of whole journal. Reversal
// category follows the original only if a matching opposite own leg exists.
// Restrict classification to journal-backed purposes; commercial source
// details and competition/Academy subtype attribution remain unproven.
function scopedCte(receiptOnly=false){return `WITH owned AS (${ownedSql}),
 legs AS (
 SELECT t.id,t.occurred_at,t.generation,t.season,t.day,e.amount_cc,
 CASE WHEN t.purpose='REVERSAL' AND o.purpose<>'REVERSAL' AND oe.amount_cc=-e.amount_cc THEN o.id ELSE NULL END AS original_ref,
 CASE WHEN t.purpose='REVERSAL' AND o.purpose<>'REVERSAL' AND oe.amount_cc=-e.amount_cc THEN o.purpose WHEN t.purpose<>'REVERSAL' THEN t.purpose ELSE '' END AS source_purpose,
 CASE WHEN t.purpose='REVERSAL' AND o.purpose<>'REVERSAL' AND oe.amount_cc=-e.amount_cc THEN oe.amount_cc ELSE e.amount_cc END AS source_amount,
 a.kind AS scope_kind,w.generation AS current_generation
 FROM owned a JOIN economic_entries e ON e.account_id=a.id JOIN economic_transactions t ON t.id=e.transaction_id
 JOIN world_state w ON w.id=1
 LEFT JOIN economic_transactions o ON o.id=t.reversal_of
 LEFT JOIN economic_entries oe ON oe.transaction_id=o.id AND oe.account_id=a.id
 ${receiptOnly?'WHERE t.id=?':''}
 ), classified AS (
 SELECT id,occurred_at,generation,season,day,amount_cc,original_ref,current_generation,
 CASE
 WHEN scope_kind='CLUB_TREASURY' AND source_purpose='CLUB_OPENING' AND source_amount>0 THEN 'initial-capital'
 WHEN scope_kind='CLUB_TREASURY' AND source_purpose='REWARD' AND source_amount>0 THEN 'rewards'
 WHEN scope_kind='CLUB_TREASURY' AND source_purpose IN ('PAYROLL_HUMAN','PAYROLL_AI') AND source_amount<0 THEN 'player-payroll'
 WHEN scope_kind='USER_WALLET' AND source_purpose='PAYROLL_HUMAN' AND source_amount>0 THEN 'player-payroll'
 WHEN source_purpose='COACH_PAYROLL' AND ((scope_kind='CLUB_TREASURY' AND source_amount<0) OR (scope_kind='USER_WALLET' AND source_amount>0)) THEN 'coach-payroll'
 WHEN source_purpose='COACH_DISMISSAL' AND ((scope_kind='CLUB_TREASURY' AND source_amount<0) OR (scope_kind='USER_WALLET' AND source_amount>0)) THEN 'coach-dismissal'
 WHEN source_purpose='COACH_RESIGNATION' AND ((scope_kind='CLUB_TREASURY' AND source_amount>0) OR (scope_kind='USER_WALLET' AND source_amount<0)) THEN 'coach-resignation'
 ELSE 'other' END AS category FROM legs
 )`;}
const scopedHistory=scopedCte();
function filtered(scope:PrivateFinanceScope,q:FinanceQuery){
 const where:string[]=[],args:unknown[]=[];
 if(scope.kind==='club'){
  where.push("generation=current_generation AND season=COALESCE(?,(SELECT season_number FROM world_state WHERE id=1))");args.push(q.season);
 }else{
  if(q.from!==null){where.push('occurred_at>=?');args.push(q.from)}
  if(q.until!==null){where.push('occurred_at<?');args.push(q.until)}
 }
 if(q.category!==null){where.push('category=?');args.push(q.category)}
 if(q.direction!=='all')where.push(q.direction==='in'?'amount_cc>0':'amount_cc<0');
 // Only search safe stable category tokens for this isolated foundation.
 // Do not search raw source IDs, actor fields, request keys or payloads.
 if(q.search){where.push('instr(category,?)>0');args.push(q.search)}
 return {sql:where.length?' WHERE '+where.join(' AND '):'',args};
}
const selection='id,occurred_at,generation,season,day,amount_cc,original_ref,current_generation,category';
function projectRow(r:Record<string,unknown>){
 if(!isUuid(r.id)||!isUuid(r.current_generation)||!categories.includes(r.category as Category))throw unavailable();
 const n=checkedInt(r.amount_cc,-CC_LIMIT,CC_LIMIT);
 if(n===0)throw unavailable();
 const occurredAt=checkedInt(r.occurred_at,1,Number.MAX_SAFE_INTEGER);
 if(r.original_ref!==null&&!isUuid(r.original_ref))throw unavailable();
 let sporting:null|{season:number;day:number;currentGeneration:boolean}=null;
 if(r.generation===null){if(r.season!==null||r.day!==null)throw unavailable()}
 else{
  if(!isUuid(r.generation))throw unavailable();
  sporting={season:checkedInt(r.season,0,Number.MAX_SAFE_INTEGER),day:checkedInt(r.day,0,56),currentGeneration:r.generation===r.current_generation};
 }
 return {receiptRef:r.id,occurredAt,sporting,category:r.category as Category,amountCc:amountCc(n),reversalOf:r.original_ref,balanceAfterCc:null};
}
function projectTotals(rows:Record<string,unknown>[]){
 if(rows.length!==1)throw unavailable();
 const r=rows[0];
 const count=checkedInt(r.n,0,Number.MAX_SAFE_INTEGER);
 const incomingCc=amountCc(r.incoming),outgoingCc=amountCc(r.outgoing),netCc=amountCc(r.net);
 if(BigInt(incomingCc)<0n||BigInt(outgoingCc)>0n||BigInt(incomingCc)+BigInt(outgoingCc)!==BigInt(netCc))throw unavailable();
 return {count,incomingCc,outgoingCc,netCc,coverage:'matched-posted-legs' as const};
}
async function guardedRead(db:Database,s:OwnedScope,reads:Statement[]){
 try{
  const result=await db.batch([...s.guards,...reads]);
  if(result.length!==s.guards.length+reads.length)throw unavailable();
  return result.slice(s.guards.length);
 }catch(e){
  if(e instanceof ApiError)throw e;
  // Guard rejection or storage failure: no data and no raw SQL diagnostics.
  throw unavailable();
 }
}
const dto=(scope:PrivateFinanceScope,now:number)=>({schemaVersion:1,ccDenomination:CC_DENOMINATION.version,scope:scope.kind==='club'?{kind:'club' as const,clubKey:scope.clubKey}:{kind:'wallet' as const},observedAt:now,checkpoint:null,checkpointStatus:'unavailable' as const});
function currentPosition(m:Meta){
 return {status:m.status,balance:m.balance,outstandingCc:null,restrictedCc:null,netFinancialPositionCc:null};
}
/** Independent current position: a heavy or unavailable history must not
 * prevent a certified balance read. No HTTP registration or new capability. */
export async function readPrivateFinanceCcBalance(db:Database,session:ClubSessionIdentity,scope:PrivateFinanceScope,now:number){
 const s=await prepareScope(db,session,scope,now);
 const [meta]=await guardedRead(db,s,[metaStatement(db,s,null)]);
 return {...dto(scope,now),current:currentPosition(projectMeta(meta.results,scope))};
}
/** First page + matched actual totals + current balance in one guarded batch.
 * No cursor accepted: complete restore epoch/token/order proof is not certified.
 * Do not present matched totals as a complete sporting season statement. */
export async function readPrivateFinanceActualCc(db:Database,session:ClubSessionIdentity,scope:PrivateFinanceScope,params:URLSearchParams,now:number){
 const s=await prepareScope(db,session,scope,now),q=parsePrivateFinanceQuery(scope,params);
 const f=filtered(scope,q),bind=[...ownedArgs(s),...f.args];
 const key=q.sort==='date'?'occurred_at':q.sort==='amount'?'amount_cc':categoryRank;
 const order=q.order==='asc'?'ASC':'DESC';
 const [meta,page,totals,groups,...nonseason]=await guardedRead(db,s,[
  metaStatement(db,s,q.season),
  db.prepare(scopedHistory+' SELECT '+selection+' FROM classified'+f.sql+' ORDER BY '+key+' '+order+',id '+order+' LIMIT 51').bind(...bind),
  db.prepare(scopedHistory+" SELECT COUNT(*) AS n,CAST(COALESCE(SUM(CASE WHEN amount_cc>0 THEN amount_cc ELSE 0 END),0) AS TEXT) AS incoming,CAST(COALESCE(SUM(CASE WHEN amount_cc<0 THEN amount_cc ELSE 0 END),0) AS TEXT) AS outgoing,CAST(COALESCE(SUM(amount_cc),0) AS TEXT) AS net FROM classified"+f.sql).bind(...bind),
  db.prepare(scopedHistory+" SELECT category,COUNT(*) AS n,CAST(COALESCE(SUM(CASE WHEN amount_cc>0 THEN amount_cc ELSE 0 END),0) AS TEXT) AS incoming,CAST(COALESCE(SUM(CASE WHEN amount_cc<0 THEN amount_cc ELSE 0 END),0) AS TEXT) AS outgoing,CAST(COALESCE(SUM(amount_cc),0) AS TEXT) AS net FROM classified"+f.sql+" GROUP BY category ORDER BY "+categoryRank).bind(...bind),
  ...(scope.kind==='club'?[
  db.prepare(scopedHistory+" SELECT COUNT(*) AS n,CAST(COALESCE(SUM(CASE WHEN amount_cc>0 THEN amount_cc ELSE 0 END),0) AS TEXT) AS incoming,CAST(COALESCE(SUM(CASE WHEN amount_cc<0 THEN amount_cc ELSE 0 END),0) AS TEXT) AS outgoing,CAST(COALESCE(SUM(amount_cc),0) AS TEXT) AS net FROM classified WHERE generation IS NULL").bind(...ownedArgs(s)),
  db.prepare(scopedHistory+' SELECT '+selection+' FROM classified WHERE generation IS NULL ORDER BY occurred_at DESC,id DESC LIMIT 51').bind(...ownedArgs(s))
 ]:[])
 ]);
 const m=projectMeta(meta.results,scope);
 const period=scope.kind==='club'?{season:m.selectedSeason}:{from:q.from,untilExclusive:q.until};
 const common={...dto(scope,now),period,current:currentPosition(m),openingBalanceCc:null,closingBalanceCc:null,completeSeasonStatement:false,classificationCoverage:'journal-purpose-only' as const};
 if(m.status!=='available'||scope.kind==='club'&&!m.seasonKnown)return {...common,unassignedClubMovements:null,unassignedClubTransactions:null,transactions:{status:m.status==='uninitialized'?'uninitialized':'unavailable',rows:[],totals:null,categoryTotals:null,limit,hasMore:null,nextCursor:null,continuationStatus:'unavailable' as const}};
 const summary=projectTotals(totals.results);
 const categoryTotals=groups.results.map(r=>{
  if(!categories.includes(r.category as Category))throw unavailable();
  return {category:r.category as Category,...projectTotals([r])};
 });
 if(new Set(categoryTotals.map(r=>r.category)).size!==categoryTotals.length||
  categoryTotals.reduce((sum,r)=>sum+BigInt(r.count),0n)!==BigInt(summary.count)||
  (['incomingCc','outgoingCc','netCc'] as const).some(k=>categoryTotals.reduce((sum,r)=>sum+BigInt(r[k]),0n)!==BigInt(summary[k])))throw unavailable();
 // Explicit nonseason group; not included in selected-season totals, and not
 // a certified opening balance. Its totals are independent of list filters.
 const unassignedClubMovements=scope.kind==='club'?projectTotals(nonseason[0].results):null;
 let unassignedClubTransactions:null|{
  rows:ReturnType<typeof projectRow>[];limit:number;hasMore:boolean;nextCursor:null;continuationStatus:'unavailable';
 }=null;
 if(unassignedClubMovements){
  const unassignedRows=nonseason[1].results.map(projectRow);
  if(unassignedRows.length!==Math.min(limit+1,unassignedClubMovements.count)||
   new Set(unassignedRows.map(r=>r.receiptRef)).size!==unassignedRows.length||
   unassignedRows.some(r=>r.sporting!==null))throw unavailable();
  unassignedClubTransactions={rows:unassignedRows.slice(0,limit),limit,hasMore:unassignedRows.length>limit,nextCursor:null,continuationStatus:'unavailable'};
 }
 if(page.results.length!==Math.min(limit+1,summary.count))throw unavailable();
 const rows=page.results.map(projectRow);
 if(new Set(rows.map(r=>r.receiptRef)).size!==rows.length)throw unavailable();
 return {...common,unassignedClubMovements,unassignedClubTransactions,transactions:{status:rows.length?'available':'empty',rows:rows.slice(0,limit),totals:summary,categoryTotals,limit,hasMore:rows.length>limit,nextCursor:null,continuationStatus:'unavailable' as const}};
}
/** Receipt references are candidate internal UUID lookups, not authorization.
 * Always scope the account leg BEFORE projecting the receipt or original. */
export async function readPrivateFinanceCcReceipt(db:Database,session:ClubSessionIdentity,scope:PrivateFinanceScope,receiptRef:string,now:number){
 const s=await prepareScope(db,session,scope,now);
 if(!isUuid(receiptRef))throw missing();
 const [meta,row]=await guardedRead(db,s,[metaStatement(db,s,null),db.prepare(scopedCte(true)+' SELECT '+selection+' FROM classified LIMIT 2').bind(...ownedArgs(s),receiptRef)]);
 const m=projectMeta(meta.results,scope);
 if(m.status!=='available'||row.results.length===0)throw missing();
 if(row.results.length!==1)throw unavailable();
 const receipt=projectRow(row.results[0]);
 if(receipt.receiptRef!==receiptRef)throw unavailable();
 return {...dto(scope,now),receipt};
}
