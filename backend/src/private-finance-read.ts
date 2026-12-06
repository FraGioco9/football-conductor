/** D01-M02: internal private actual-CC read candidate. Deliberately not
 * registered in HTTP/Worker routes. No ledger writer, provisioning or migration.
 * The authenticated transport must provide the canonical session, never a
 * client-supplied actor. Cross-request checkpoint/continuation remains HOLD. */
import type {Database,Statement} from './database.ts';
import {ApiError} from './errors.ts';
import {clubTreasuryId,userWalletId,CC_LIMIT} from './economic-ledger.ts';
import {clubSessionGuard,prepareClubCapabilityGuard,readClubAuthority,exactEvidenceGuard,type ClubSessionIdentity} from './club-role-authority.ts';
import {capabilitiesFor} from './club-role-policy.ts';
import {abortUnless} from './atomic-guard.ts';
import {g08ContextBinding,type G08Context,type G08Source,type G08Snapshot,type G08Bounds,type G08Leg,type G08Hold,type G08Release,type G08Query,type G08SqlSource,type G08SqlCapture} from './private-finance-g08.ts';
import {CC_DENOMINATION,baseToCc} from '../../assets/cc-denomination.mjs';

import {PRIVATE_FINANCE_CATEGORIES as categories,parsePrivateFinanceQuery,type PrivateFinanceScope,type FinanceQuery} from './private-finance-contract.ts';
export {parsePrivateFinanceQuery,type PrivateFinanceScope} from './private-finance-contract.ts';
type Category=typeof categories[number];
// Same explicit stable rank as G08 V1; generated only from trusted constants.
const categoryRank='CASE category '+categories.map((c,i)=>`WHEN '${c}' THEN ${i}`).join(' ')+' ELSE '+categories.length+' END';
const limit=50;
const unavailable=()=>new ApiError(503,'private_finance_unavailable');
const missing=()=>new ApiError(404,'private_finance_receipt_not_found');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const safeInt=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n);
function checkedInt(n:unknown,min:number,max:number):number{
 if(!safeInt(n)||n<min||n>max)throw unavailable();
 return n;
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
function scopedCte(receiptOnly=false,capture=false){return `WITH owned AS (${ownedSql}),
 legs AS (
 SELECT t.id,t.occurred_at,t.generation,t.season,t.day,e.amount_cc,
 ${capture?'t.purpose,t.reversal_of,t.hold_id,t.source_id,t.config_version,t.actor_kind,t.actor_id,t.request_hash,e.line_no,':''}
 CASE WHEN t.purpose='REVERSAL' AND o.purpose<>'REVERSAL' AND oe.amount_cc=-e.amount_cc THEN o.id ELSE NULL END AS original_ref,
 CASE WHEN t.purpose='REVERSAL' AND o.purpose<>'REVERSAL' AND oe.amount_cc=-e.amount_cc THEN o.purpose WHEN t.purpose<>'REVERSAL' THEN t.purpose ELSE '' END AS source_purpose,
 CASE WHEN t.purpose='REVERSAL' AND o.purpose<>'REVERSAL' AND oe.amount_cc=-e.amount_cc THEN oe.amount_cc ELSE e.amount_cc END AS source_amount,
 a.kind AS scope_kind,w.generation AS current_generation
 FROM owned a ${capture?'CROSS JOIN economic_entries e INDEXED BY economic_entries_account ON e.account_id=a.id CROSS JOIN':'JOIN economic_entries e ON e.account_id=a.id JOIN'} economic_transactions t ON t.id=e.transaction_id
 JOIN world_state w ON w.id=1
 LEFT JOIN economic_transactions o ON o.id=t.reversal_of
 LEFT JOIN economic_entries oe ON oe.transaction_id=o.id AND oe.account_id=a.id
 ${receiptOnly?'WHERE t.id=?':''}
 ), classified AS (
 SELECT id,occurred_at,generation,season,day,amount_cc,original_ref,current_generation,
 ${capture?'purpose,reversal_of,hold_id,source_id,config_version,actor_kind,actor_id,request_hash,line_no,':''}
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
function filtered(scope:PrivateFinanceScope,q:FinanceQuery,unassigned=false){
 const where:string[]=[],args:unknown[]=[];
 if(scope.kind==='club'){
  if(unassigned)where.push('generation IS NULL');
  else{where.push("generation=current_generation AND season=COALESCE(?,(SELECT season_number FROM world_state WHERE id=1))");args.push(q.season)}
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

/** G08-A2 native D1 candidate. These are conservative development guardrails,
 * not measured production capacity. No HTTP, real fence or key binding. */
export const G08_NATIVE_MAX_FACTS=2048;
export const G08_NATIVE_MAX_BYTES=2*1024*1024;
const nativeText=(v:unknown,max:number):string=>{
 if(typeof v!=='string'||!v.length||v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw unavailable();
 return v;
};
const nativeNullableText=(v:unknown,max:number)=>v===null?null:nativeText(v,max);
const nativeNullableInt=(v:unknown,min:number,max:number)=>v===null?null:checkedInt(v,min,max);
async function nativeDigest(value:unknown){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
function nativeSessionProof(db:Database,session:ClubSessionIdentity){
 return db.prepare('SELECT credential_version,created_at,expires_at FROM player_sessions WHERE token_digest=? AND account_id=? AND csrf_digest=?')
  .bind(session.digest,session.actor.id,session.csrfDigest);
}
async function nativeAuthorityProof(rows:Record<string,unknown>[],session:ClubSessionIdentity,role:readonly unknown[]){
 if(rows.length!==1)throw unavailable();
 const r=rows[0];
 return nativeDigest(['g08-native-authority-v1',session.actor.id,session.digest,session.csrfDigest,
  checkedInt(r.credential_version,1,Number.MAX_SAFE_INTEGER),checkedInt(r.created_at,1,Number.MAX_SAFE_INTEGER),
  checkedInt(r.expires_at,1,Number.MAX_SAFE_INTEGER),role]);
}
async function prepareNativeScope(db:Database,session:ClubSessionIdentity,scope:PrivateFinanceScope,now:number){
 if(scope.kind==='wallet')return {scope:await prepareScope(db,session,scope,now),role:[] as readonly unknown[]};
 // Reuse the canonical active-club and effective-President authority. The
 // exact evidence and live session are rechecked in the final data batch.
 const p=await readClubAuthority(db,scope.clubKey,now);
 if(!capabilitiesFor(p.authority,session.actor.id).includes('finances'))throw new ApiError(403,'private_finance_forbidden');
 const owned:OwnedScope={id:clubTreasuryId(scope.clubKey),kind:'CLUB_TREASURY',owner:scope.clubKey,
  guards:[clubSessionGuard(db,session,now),...p.membership,exactEvidenceGuard(db,scope.clubKey,p.row)]};
 return {scope:owned,role:[p.world.generation,p.row.license_account,p.row.license_version,p.row.president_eligible] as const};
}
/** An overflow sentinel, not a truncated successful count. In an accepted
 * snapshot every count is exact; an oversized scope stops before meta/facts.
 * Each indexed count visits at most its lookahead number of matching rows. */
function nativeCountsSql(club:boolean){return 'WITH owned AS ('+ownedSql+') SELECT '+[
 '(SELECT COUNT(*) FROM (SELECT 1 FROM owned a CROSS JOIN economic_entries e INDEXED BY economic_entries_account ON e.account_id=a.id LIMIT ?)) AS legs',
 '(SELECT COUNT(*) FROM (SELECT 1 FROM owned a CROSS JOIN economic_holds h INDEXED BY economic_holds_account ON h.account_id=a.id LIMIT ?)) AS holds',
 '(SELECT COUNT(*) FROM (SELECT 1 FROM owned a CROSS JOIN economic_holds h INDEXED BY economic_holds_account ON h.account_id=a.id CROSS JOIN economic_hold_releases r INDEXED BY economic_releases_hold ON r.hold_id=h.id LIMIT ?)) AS releases',
 (club?'(SELECT COUNT(*) FROM (SELECT 1 FROM seasons p WHERE p.generation=(SELECT generation FROM world_state WHERE id=1) LIMIT ?))':'0')+' AS seasons'
 ].join(',');}
function nativeCountArgs(s:OwnedScope,maxFacts:number,club:boolean){
 const lookahead=Math.floor(maxFacts/2)+1;
 return [...ownedArgs(s),lookahead,lookahead,lookahead,...(club?[maxFacts+1]:[])];
}
function nativeGenesisStatement(db:Database,s:OwnedScope){
 return db.prepare('WITH owned AS ('+ownedSql+'), matched AS ('+
 'SELECT g.generation,g.version,t.id,j.value AS amount,g.expected_funded_clubs,g.funded_clubs '+
 'FROM world_state w JOIN owned a ON 1=1 JOIN economic_genesis_status g ON g.generation=w.generation '+
 'JOIN economic_policy_versions p ON p.version=g.version JOIN json_each(p.club_opening_json) j ON j.key=a.owner_id '+
 'JOIN economic_entries e ON e.account_id=a.id JOIN economic_transactions t ON t.id=e.transaction_id '+
 "WHERE w.id=1 AND g.completed=1 AND g.funded_clubs=g.expected_funded_clubs AND j.type='integer' AND j.value>0 "+
 "AND e.amount_cc=j.value AND t.purpose='CLUB_OPENING' AND t.config_version=g.version AND t.source_id=a.owner_id "+
 "AND t.business_key='economic-genesis:club:'||a.owner_id AND t.generation IS NULL) SELECT * FROM matched LIMIT 2")
 .bind(...ownedArgs(s));
}
function nativeGenesisProof(rows:Record<string,unknown>[],generation:string){
 if(rows.length!==1)throw unavailable();
 const r=rows[0],expected=checkedInt(r.expected_funded_clubs,1,320),funded=checkedInt(r.funded_clubs,1,320);
 if(r.generation!==generation||!isUuid(r.id)||expected!==funded)throw unavailable();
 return JSON.stringify([generation,nativeText(r.version,100),r.id,checkedInt(r.amount,1,CC_LIMIT),expected,funded]);
}
/** Internal factory: caller supplies already authenticated session and
 * trusted environment identity. The resulting source cannot switch account,
 * club, session or environment using the G08 context argument. */
export function createPrivateFinanceG08NativeSource(db:Database,session:ClubSessionIdentity,scope:PrivateFinanceScope,environment:string,now:()=>number):{context:G08Context;source:G08Source}{
 const identity:ClubSessionIdentity={actor:{id:nativeText(session.actor.id,160)},digest:session.digest,csrfDigest:session.csrfDigest};
 if(!/^[a-f0-9]{64}$/.test(identity.digest)||!/^[a-f0-9]{64}$/.test(identity.csrfDigest))throw unavailable();
 const ownScope:PrivateFinanceScope=scope.kind==='club'?{kind:'club',clubKey:scope.clubKey}:{kind:'wallet'};
 const context:G08Context=Object.freeze({environment:nativeText(environment,128),subject:identity.actor.id,
  sessionBinding:identity.digest,scope:ownScope.kind==='club'?('club:'+ownScope.clubKey) as G08Context['scope']:'wallet'});
 const matches=(c:Readonly<G08Context>)=>c.environment===context.environment&&c.subject===context.subject&&c.sessionBinding===context.sessionBinding&&c.scope===context.scope;
 const prepare=async()=>prepareNativeScope(db,identity,ownScope,checkedInt(now(),1,Number.MAX_SAFE_INTEGER));
 const source:G08Source={
  async authorize(c){
   if(!matches(c))return null;
   try{
    const p=await prepare();
    const [credential]=await guardedRead(db,p.scope,[nativeSessionProof(db,identity)]);
    return await nativeAuthorityProof(credential.results,identity,p.role);
   }catch(e){if(e instanceof ApiError&&e.status===403)return null;throw unavailable()}
  },
  async capture(c,binding,q,bounds:Readonly<G08Bounds>):Promise<G08Snapshot>{
   if(!matches(c)||binding!==await g08ContextBinding(context))throw new ApiError(403,'private_finance_forbidden');
   const maxFacts=Math.min(checkedInt(bounds.maxFacts,1,100000),G08_NATIVE_MAX_FACTS);
   const maxBytes=Math.min(checkedInt(bounds.maxBytes,1,16*1024*1024),G08_NATIVE_MAX_BYTES);
   const p=await prepare(),s=p.scope,club=ownScope.kind==='club',args=ownedArgs(s);
   const countSql=nativeCountsSql(club),countArgs=nativeCountArgs(s,maxFacts,club);
   // Bound matching-row probes and transferred facts BEFORE selecting data,
   // inside the SAME guarded batch. An overflow sentinel always exceeds
   // maxFacts even if only one count overflows. Successful counts are exact.
   const cap=abortUnless(db,'SELECT 1 FROM ('+countSql+') c WHERE 2*(legs+holds+releases)+seasons<=?',[...countArgs,maxFacts]);
   const [credential,meta,count,legs,holds,releases,...clubRows]=await guardedRead(db,{...s,guards:[...s.guards,cap]},[
    nativeSessionProof(db,identity),metaStatement(db,s,club&&q.group==='period'?q.season:null),
    db.prepare(countSql).bind(...countArgs),
    // Canonical snapshot sorts immutable leg IDs itself. No SQL global order
    // or duplicate temp sort is required for this complete bounded capture.
    db.prepare(scopedCte(false,true)+' SELECT * FROM classified LIMIT ?').bind(...args,maxFacts+1),
    db.prepare('WITH owned AS ('+ownedSql+') SELECT h.id,h.amount_cc,h.purpose,h.source_id,h.config_version,h.created_at,h.actor_id FROM owned a CROSS JOIN economic_holds h INDEXED BY economic_holds_account ON h.account_id=a.id ORDER BY h.id LIMIT ?').bind(...args,maxFacts+1),
    db.prepare('WITH owned AS ('+ownedSql+') SELECT r.id,r.hold_id,r.amount_cc,r.transaction_id,r.created_at,r.actor_id, '+
     'CASE WHEN r.transaction_id IS NULL OR t.actor_id=r.actor_id THEN 1 ELSE 0 END AS actor_matches '+
     'FROM owned a CROSS JOIN economic_holds h INDEXED BY economic_holds_account ON h.account_id=a.id CROSS JOIN economic_hold_releases r INDEXED BY economic_releases_hold ON r.hold_id=h.id '+
     'LEFT JOIN economic_transactions t ON t.id=r.transaction_id ORDER BY r.id LIMIT ?').bind(...args,maxFacts+1),
    ...(club?[db.prepare('SELECT season_number FROM seasons WHERE generation=(SELECT generation FROM world_state WHERE id=1) ORDER BY season_number LIMIT ?').bind(maxFacts+1),nativeGenesisStatement(db,s)]:[])
   ]);
   const m=projectMeta(meta.results,ownScope);
   if(m.status!=='available'||count.results.length!==1||club&&q.group==='period'&&!m.seasonKnown)throw unavailable();
   const n=count.results[0],r=meta.results[0];
   const counts={legs:checkedInt(n.legs,0,maxFacts),holds:checkedInt(n.holds,0,maxFacts),releases:checkedInt(n.releases,0,maxFacts),proofs:0};
   const seasonCount=checkedInt(n.seasons,0,maxFacts);
   if(2*(counts.legs+counts.holds+counts.releases)+seasonCount>maxFacts||
      legs.results.length!==counts.legs||holds.results.length!==counts.holds||releases.results.length!==counts.releases)throw unavailable();
   const proofs:Array<readonly [string,string]>=[];
   const capturedLegs:G08Leg[]=legs.results.map(v=>{
    if(!isUuid(v.id)||v.reversal_of!==v.original_ref||!categories.includes(v.category as Category))throw unavailable();
    const actor=nativeText(v.actor_id,160),kind=nativeText(v.actor_kind,16),requestHash=nativeText(v.request_hash,64);
    if(!['system','admin','user'].includes(kind)||!/^[a-f0-9]{64}$/.test(requestHash))throw unavailable();
    proofs.push(['leg:'+v.id,JSON.stringify([kind,actor,requestHash,checkedInt(v.line_no,0,15)])]);
    return {id:v.id,occurredAt:checkedInt(v.occurred_at,1,Number.MAX_SAFE_INTEGER),
     generation:nativeNullableText(v.generation,36),season:nativeNullableInt(v.season,0,9999999999),day:nativeNullableInt(v.day,0,56),
     amountBase:checkedInt(v.amount_cc,-CC_LIMIT,CC_LIMIT),purpose:nativeText(v.purpose,64),category:v.category as Category,
     reversalOf:nativeNullableText(v.original_ref,36),holdRef:nativeNullableText(v.hold_id,240),
     sourceRef:nativeText(v.source_id,240),configVersion:nativeText(v.config_version,100)};
   });
   // IDs are ordered inside the batch; ordinal proof keys avoid putting
   // arbitrary-length hold/release identifiers in the proof-key field.
   const capturedHolds:G08Hold[]=holds.results.map((v,i)=>{
    proofs.push(['hold:'+i,JSON.stringify([nativeText(v.actor_id,160)])]);
    return {id:nativeText(v.id,240),amountBase:checkedInt(v.amount_cc,1,CC_LIMIT),purpose:nativeText(v.purpose,64),
     sourceRef:nativeText(v.source_id,240),configVersion:nativeText(v.config_version,100),createdAt:checkedInt(v.created_at,1,Number.MAX_SAFE_INTEGER)};
   });
   const capturedReleases:G08Release[]=releases.results.map((v,i)=>{
    if(v.actor_matches!==1)throw unavailable();
    proofs.push(['release:'+i,JSON.stringify([nativeText(v.actor_id,160)])]);
    return {id:nativeText(v.id,240),holdRef:nativeText(v.hold_id,240),amountBase:checkedInt(v.amount_cc,1,CC_LIMIT),
     transactionRef:nativeNullableText(v.transaction_id,36),createdAt:checkedInt(v.created_at,1,Number.MAX_SAFE_INTEGER)};
   });
   counts.proofs=proofs.length;
   const knownSeasons=club?clubRows[0].results.map(v=>checkedInt(v.season_number,0,9999999999)):[];
   if(knownSeasons.length!==seasonCount)throw unavailable();
   const balanceBase=checkedInt(r.balance_cc,0,CC_LIMIT),heldBase=checkedInt(r.reserved_cc,0,balanceBase);
   const snapshot:G08Snapshot={complete:true,environment:context.environment,scope:context.scope,binding,
    authorityProof:await nativeAuthorityProof(credential.results,identity,p.role),generation:m.generation,
    currentSeason:checkedInt(r.season_number,0,9999999999),knownSeasons,
    genesisProof:club?nativeGenesisProof(clubRows[1].results,m.generation):null,
    balanceBase,heldBase,counts,legs:capturedLegs,holds:capturedHolds,releases:capturedReleases,proofs};
   // Conservative serialized source bound in addition to the model's exact
   // canonical byte bound; no partial snapshot or truncation can escape.
   if(new TextEncoder().encode(JSON.stringify(snapshot)).byteLength>maxBytes)throw unavailable();
   return snapshot;
  }
 };
 return {context,source};
}

/** G08-A2 revision/SQL candidate. Authority and revision evidence are read
 * in the same guarded batch as the current position, filtered aggregates
 * and SQL keyset page. No full-history materialization in Worker memory.
 * Aggregates still scan own history; no production CPU/latency claim. */
export function createPrivateFinanceG08SqlSource(db:Database,session:ClubSessionIdentity,scope:PrivateFinanceScope,environment:string,now:()=>number):{context:G08Context;source:G08SqlSource}{
 const identity:ClubSessionIdentity={actor:{id:session.actor.id},digest:session.digest,csrfDigest:session.csrfDigest};
 const ownScope:PrivateFinanceScope=scope.kind==='club'?{kind:'club',clubKey:scope.clubKey}:{kind:'wallet'};
 const native=createPrivateFinanceG08NativeSource(db,identity,ownScope,environment,now),context=native.context;
 const source:G08SqlSource={
  authorize:c=>native.source.authorize(c),
  async capturePage(c,binding,q:Readonly<G08Query>,anchor):Promise<G08SqlCapture>{
   if(c.environment!==context.environment||c.subject!==context.subject||c.sessionBinding!==context.sessionBinding||c.scope!==context.scope||
      binding!==await g08ContextBinding(context))throw new ApiError(403,'private_finance_forbidden');
   if(anchor!==null&&!isUuid(anchor))throw unavailable();
   const p=await prepareNativeScope(db,identity,ownScope,checkedInt(now(),1,Number.MAX_SAFE_INTEGER)),s=p.scope;
   const club=ownScope.kind==='club',f=filtered(ownScope,q,q.group==='unassigned'),args=[...ownedArgs(s),...f.args];
   const matched=scopedCte(false,true)+', matched AS (SELECT '+selection+' FROM classified'+f.sql+')';
   const key=q.sort==='date'?'occurred_at':q.sort==='amount'?'amount_cc':categoryRank;
   const order=q.order==='asc'?'ASC':'DESC',op=q.order==='asc'?'>':'<';
   const aggregates="COUNT(*) AS n,CAST(COALESCE(SUM(CASE WHEN amount_cc>0 THEN amount_cc ELSE 0 END),0) AS TEXT) AS incoming,CAST(COALESCE(SUM(CASE WHEN amount_cc<0 THEN amount_cc ELSE 0 END),0) AS TEXT) AS outgoing,CAST(COALESCE(SUM(amount_cc),0) AS TEXT) AS net";
   // Resolve the anchor from the SAME scoped and filtered relation, never
   // trust a client-supplied sort value. Immutable UUID is the tie break.
   const pageSql=anchor===null?matched+' SELECT '+selection+' FROM matched':
    matched+', anchor AS (SELECT id AS anchor_id,'+key+' AS anchor_key FROM matched WHERE id=?) SELECT '+selection+
    ' FROM matched CROSS JOIN anchor WHERE ('+key+op+'anchor_key OR ('+key+'=anchor_key AND id'+op+'anchor_id))';
   const [credential,meta,revision,summary,groups,page,...rest]=await guardedRead(db,s,[
    nativeSessionProof(db,identity),metaStatement(db,s,club&&q.group==='period'?q.season:null),
    db.prepare('WITH owned AS ('+ownedSql+') SELECT r.revision FROM owned a JOIN economic_account_revisions r ON r.account_id=a.id').bind(...ownedArgs(s)),
    db.prepare(matched+' SELECT '+aggregates+' FROM matched').bind(...args),
    db.prepare(matched+' SELECT category,'+aggregates+' FROM matched GROUP BY category ORDER BY '+categoryRank).bind(...args),
    db.prepare(pageSql+' ORDER BY '+key+' '+order+',id '+order+' LIMIT 51').bind(...args,...(anchor===null?[]:[anchor])),
    ...(anchor===null?[]:[db.prepare(matched+' SELECT id FROM matched WHERE id=? LIMIT 2').bind(...args,anchor)]),
    ...(club?[nativeGenesisStatement(db,s)]:[])
   ]);
   const m=projectMeta(meta.results,ownScope);
   if(m.status!=='available'||revision.results.length!==1||club&&q.group==='period'&&!m.seasonKnown)throw unavailable();
   const {coverage:_coverage,...totals}=projectTotals(summary.results);
   const categoryTotals=groups.results.map(r=>{
    if(!categories.includes(r.category as Category))throw unavailable();
    const {coverage:_coverage,...t}=projectTotals([r]);return {category:r.category as Category,...t};
   });
   if(new Set(categoryTotals.map(r=>r.category)).size!==categoryTotals.length||
      categoryTotals.reduce((sum,r)=>sum+BigInt(r.count),0n)!==BigInt(totals.count)||
      (['incomingCc','outgoingCc','netCc'] as const).some(k=>categoryTotals.reduce((sum,r)=>sum+BigInt(r[k]),0n)!==BigInt(totals[k])))throw unavailable();
   const rows=page.results.map(projectRow);
   if(rows.length>51||new Set(rows.map(r=>r.receiptRef)).size!==rows.length||
      anchor!==null&&rows.some(r=>r.receiptRef===anchor))throw unavailable();
   const anchorRows=anchor===null?[]:rest[0].results;
   if(anchorRows.length>1||anchorRows.length===1&&anchorRows[0].id!==anchor)throw unavailable();
   const r=meta.results[0],balanceBase=checkedInt(r.balance_cc,0,CC_LIMIT);
   return {environment:context.environment,scope:context.scope,binding,
    authorityProof:await nativeAuthorityProof(credential.results,identity,p.role),generation:m.generation,
    currentSeason:checkedInt(r.season_number,0,9999999999),
    selectedSeason:club&&q.group==='period'?m.selectedSeason:null,
    genesisProof:club?nativeGenesisProof(rest[anchor===null?0:1].results,m.generation):null,
    revision:checkedInt(revision.results[0].revision,0,Number.MAX_SAFE_INTEGER),balanceBase,
    heldBase:checkedInt(r.reserved_cc,0,balanceBase),anchorFound:anchor===null||anchorRows.length===1,
    rows,totals,categoryTotals};
  }
 };
 return {context,source};
}
