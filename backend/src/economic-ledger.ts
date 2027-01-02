/** #775 internal, inert ledger core. No HTTP routes or runtime activation.
 * Trusted domain adapters must construct live authorization and source guards.
 */
import clubs from '../../data/clubs.json' with {type:'json'};
import type {Database,Statement} from './database.ts';
import {ApiError} from './errors.ts';
import {coachJournalDraft,type CoachPostingPurpose} from './club-coach-posting-policy.ts';
import {prepareExistingCoachCommitments} from './club-coach-funding.ts';
import {encodeLedgerIntentV1,encodeLedgerLinesV1} from './economic-evidence-codec.mjs';
export const CC_LIMIT=1_000_000_000_000;
const clubKeys=new Set(clubs.map(c=>c.countryId+'-'+c.clubId));
if(clubKeys.size!==320)throw Error('Invalid canonical club catalogue');
const purposes=['GENESIS_RESERVE','ISSUE_RESERVE','RETIRE_RESERVE','CLUB_OPENING','REWARD','PAYROLL_HUMAN','PAYROLL_AI','YOUTH_PURCHASE','PRIMARY_MANDATE_PURCHASE','SPORTING_TRANSFER','CAPITAL_PURCHASE','ARC_ACQUISITION','MANDATE_TRADE','REVERSAL'] as const;
type Purpose=typeof purposes[number];
// Retired with player agents (#804): still decodable in history, never posted again.
const retiredPurposes:readonly string[]=['PAYROLL_HUMAN','PRIMARY_MANDATE_PURCHASE','MANDATE_TRADE'];
export const isEconomicPurpose=(value:string):value is Purpose=>purposes.some(p=>p===value);
type Kind='CLUB_TREASURY'|'USER_WALLET'|'PLATFORM_RESERVE'|'ISSUANCE_CONTROL';
type Line={accountId:string;amountCc:number};
export type LedgerIntent={
 businessKey:string;requestKey:string;purpose:Purpose;actorKind:'user'|'admin'|'system';actorId:string;
 configVersion:string;sourceId:string;generation?:string;season?:number;day?:number;
 reversalOf?:string;holdId?:string;lines:readonly Line[];
};
export type LedgerReceipt={id:string;business_key:string;request_key:string;request_hash:string;actor_kind:string;actor_id:string;purpose:Purpose;config_version:string;source_id:string;occurred_at:number;generation:string|null;season:number|null;day:number|null;reversal_of:string|null;hold_id:string|null;lines_json:string};
export type LedgerGuards={
 // Access guards must be replay-safe; domain preconditions apply only to a fresh operation.
 access:readonly Statement[];preconditions?:readonly Statement[];effects?:readonly Statement[];
};
export type LedgerBalance={id:string;kind:Kind;owner_id:string;balance_cc:number;reserved_cc:number;available_cc:number};
const invalid=()=>new ApiError(422,'economic_invalid_intent');
const text=(x:unknown,max:number):x is string=>typeof x==='string'&&x.length>0&&x.length<=max&&x.trim()===x&&!/[\u0000-\u001f]/.test(x);
const bounded=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
const timestamp=(n:number)=>{if(!bounded(n,1,Number.MAX_SAFE_INTEGER))throw invalid();};
export function clubTreasuryId(clubKey:string){
 if(!clubKeys.has(clubKey))throw invalid();
 return 'club:'+clubKey;
}
export function userWalletId(userId:string){
 if(!text(userId,160))throw invalid();
 return 'user:'+userId;
}
export function economicAssert(db:Database,condition:string,values:unknown[]=[]):Statement{
 // condition must be trusted static SQL supplied by server code, never request text.
 return db.prepare('INSERT INTO economic_assertions(must_be_true) SELECT 0 WHERE NOT EXISTS('+condition+')').bind(...values);
}
async function digest(value:string){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
type CoachIntent=Omit<LedgerIntent,'purpose'|'reversalOf'|'holdId'> & {
 purpose:CoachPostingPurpose;generation:string;season:number;day:number;reversalOf?:never;holdId?:never;
};
const coachPurposes:readonly CoachPostingPurpose[]=['COACH_PAYROLL','COACH_DISMISSAL','COACH_RESIGNATION'];
function normalize(i:LedgerIntent|CoachIntent,domain:'legacy'|'coach'='legacy'){
 if(!i||!text(i.businessKey,240)||!text(i.requestKey,160)||
 !(domain==='coach'?coachPurposes.includes(i.purpose as CoachPostingPurpose):purposes.includes(i.purpose as Purpose)&&!retiredPurposes.includes(i.purpose))
 ||!['user','admin','system'].includes(i.actorKind)||!text(i.actorId,160)||!text(i.configVersion,100)||!text(i.sourceId,240)
 ||!Array.isArray(i.lines)||i.lines.length<2||i.lines.length>(i.purpose==='REVERSAL'?3:2)
 ||(i.holdId!==undefined&&!text(i.holdId,240)))throw invalid();
 const scoped=domain==='coach'||i.generation!==undefined||i.season!==undefined||i.day!==undefined;
 if(domain==='coach'&&(i.holdId!==undefined||i.reversalOf!==undefined))throw invalid();
 if(scoped&&(!text(i.generation,36)||i.generation.length!==36||!bounded(i.season,0,Number.MAX_SAFE_INTEGER)||!bounded(i.day,0,56)))throw invalid();
 if(i.purpose==='REVERSAL'?(!text(i.reversalOf,36)||i.reversalOf.length!==36):i.reversalOf!==undefined)throw invalid();
 const lines=i.lines.map(l=>{
  if(!l||!text(l.accountId,165)||Object.hasOwn(l,'amountArc')||!bounded(l.amountCc,-CC_LIMIT,CC_LIMIT)||l.amountCc===0)throw invalid();
  return {accountId:l.accountId,amountCc:l.amountCc};
 }).sort((a,b)=>a.accountId<b.accountId?-1:a.accountId>b.accountId?1:0);
 if(new Set(lines.map(l=>l.accountId)).size!==lines.length||lines.reduce((sum,l)=>sum+l.amountCc,0)!==0)throw invalid();
 return {businessKey:i.businessKey,requestKey:i.requestKey,purpose:i.purpose,actorKind:i.actorKind,actorId:i.actorId,
  configVersion:i.configVersion,sourceId:i.sourceId,generation:i.generation??null,season:i.season??null,day:i.day??null,
  reversalOf:i.reversalOf??null,holdId:i.holdId??null,lines};
}
function requireAccess(g:LedgerGuards){
 if(!g||!Array.isArray(g.access)||g.access.length===0)throw new ApiError(403,'economic_authority_required');
}
async function authorizedReplay(db:Database,i:ReturnType<typeof normalize>,g:LedgerGuards):Promise<LedgerReceipt|null>{
 const q=db.prepare('SELECT * FROM economic_transactions WHERE business_key=? OR (actor_kind=? AND actor_id=? AND request_key=?)')
  .bind(i.businessKey,i.actorKind,i.actorId,i.requestKey);
 const results=await db.batch([...g.access,q]);
 const rows=results[results.length-1].results as LedgerReceipt[];
 if(!rows.length)return null;
 const [row]=rows;
 // A denomination cutover changes the request digest. Every field of the
 // immutable, normalized intent still has to match for a retry to succeed.
 if(rows.length!==1||row.business_key!==i.businessKey||row.request_key!==i.requestKey||
  row.purpose!==i.purpose||row.actor_kind!==i.actorKind||row.actor_id!==i.actorId||
  row.config_version!==i.configVersion||row.source_id!==i.sourceId||row.generation!==i.generation||
  row.season!==i.season||row.day!==i.day||row.reversal_of!==i.reversalOf||row.hold_id!==i.holdId||
  row.lines_json!==encodeLedgerLinesV1(i.lines))
  throw new ApiError(409,'economic_idempotency_conflict');
 return row;
}
function sealedInsert(db:Database,i:ReturnType<typeof normalize>,hash:string,id:string,now:number){
 return db.prepare('INSERT INTO economic_transactions(id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,generation,season,day,occurred_at,reversal_of,hold_id,lines_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind(id,i.businessKey,i.requestKey,hash,i.purpose,i.actorKind,i.actorId,i.configVersion,i.sourceId,i.generation,i.season,i.day,now,i.reversalOf,i.holdId,encodeLedgerLinesV1(i.lines));
}
/** Aggregate non-payroll debits across the entire atomic batch. Do not count
 * simultaneous credits as speculative funding. Player payroll uses its own
 * existing combined Coach/player settlement coordinator. */
async function outgoingCoachGuards(db:Database,intents:readonly ReturnType<typeof normalize>[]):Promise<Statement[]>{
 const debits=new Map<string,bigint>();
 for(const i of intents){
  // Held cash already left the available balance, and its reservation proved
  // Coach cover for it: consuming the hold must not count the amount twice.
  if(i.purpose==='PAYROLL_AI'||i.holdId!==null)continue;
  for(const line of i.lines)if(line.amountCc<0&&line.accountId.startsWith('club:')){
   const club=line.accountId.slice(5);
   if(clubTreasuryId(club)!==line.accountId)throw invalid();
   debits.set(club,(debits.get(club)??0n)-BigInt(line.amountCc));
  }
 }
 const guards:Statement[]=[];
 for(const [club,amount] of debits){
  if(amount>BigInt(CC_LIMIT))throw invalid();
  guards.push(...await prepareExistingCoachCommitments(db,club,Number(amount)));
 }
 return guards;
}
/** Bounded fresh-only atomic batch. Caller must reconcile immutable receipts
 * and retry from journal on any failure or unknown response. Same seal as single posting. */
export const ECONOMIC_FRESH_BATCH_LIMIT=24;
export async function postFreshEconomicBatch(db:Database,intents:readonly LedgerIntent[],guards:LedgerGuards,now:number){
 requireAccess(guards);timestamp(now);
 if(!Array.isArray(intents)||!intents.length||intents.length>ECONOMIC_FRESH_BATCH_LIMIT||!guards.preconditions?.length)throw invalid();
 const normalized=intents.map(i=>normalize(i));
 if(new Set(normalized.map(i=>i.businessKey)).size!==normalized.length)throw invalid();
 const generations=[...new Set(normalized.map(i=>i.generation).filter((g):g is string=>g!==null))];
 const inserts=await Promise.all(normalized.map(async i=>sealedInsert(db,i,await digest(encodeLedgerIntentV1(i)),crypto.randomUUID(),now)));
 try{
  await db.batch([...guards.access,...generations.map(g=>economicAssert(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=?',[g])),
   ...guards.preconditions,...await outgoingCoachGuards(db,normalized),...inserts,...(guards.effects??[])]);
 }catch{throw new ApiError(409,'economic_batch_rejected');}
}
/** #855: a separate internal, fresh-only writer for positive Coach settlements.
 * Generic journal APIs still reject all three Coach purposes. Only trusted
 * domain adapters can supply statements; never accept them from HTTP input.
 * The migration independently requires exact source, receipt and exit closure.
 * On uncertain response, callers must reconcile their immutable domain receipt
 * before retrying. Zero settlements use a separate domain batch without journal.
 */
export async function postFreshCoachSettlement(db:Database,draft:ReturnType<typeof coachJournalDraft>,
 authorization:{actorId:string;configVersion:string},guards:{
 access:readonly Statement[];preconditions:readonly Statement[];
 beforePosting:readonly Statement[];afterPosting:readonly Statement[];
 },now:number){
 requireAccess(guards);timestamp(now);
 if(!draft||!authorization||!guards.preconditions?.length||!Array.isArray(guards.beforePosting)||
 !Array.isArray(guards.afterPosting)||!guards.afterPosting.length)throw invalid();
 const kind=draft.purpose==='COACH_PAYROLL'?'payday':draft.purpose==='COACH_DISMISSAL'?'dismissal':
  draft.purpose==='COACH_RESIGNATION'?'resignation':null;
 if(!kind)throw invalid();
 const club=kind==='resignation'?draft.credit:draft.debit,wallet=kind==='resignation'?draft.debit:draft.credit;
 if(typeof club!=='string'||!club.startsWith('club:')||typeof wallet!=='string'||!wallet.startsWith('user:'))throw invalid();
 const clubKey=club.slice(5),coachId=wallet.slice(5);
 if(clubTreasuryId(clubKey)!==club||userWalletId(coachId)!==wallet)throw invalid();
 const canonical=coachJournalDraft({kind,contractId:draft.contractId,eventId:draft.eventId,clubKey,coachId,
  amountBase:draft.amountBase,generation:draft.generation,season:draft.season,day:draft.day});
 if(draft.purpose!==canonical.purpose||draft.sourceId!==canonical.sourceId||draft.businessKey!==canonical.businessKey||
 draft.requestKey!==canonical.requestKey||draft.debit!==canonical.debit||draft.credit!==canonical.credit||
 JSON.stringify(draft.lines)!==JSON.stringify(canonical.lines)||
 (kind==='payday'&&authorization.actorId!=='system:coach-payroll')||
 (kind!=='payday'&&authorization.actorId.startsWith('system:')))throw invalid();
 const i=normalize({businessKey:canonical.businessKey,requestKey:canonical.requestKey,purpose:canonical.purpose,
  actorKind:kind==='payday'?'system':'user',actorId:authorization.actorId,configVersion:authorization.configVersion,
  sourceId:canonical.sourceId,generation:canonical.generation,season:canonical.season,day:canonical.day,
  lines:canonical.lines.map(l=>({accountId:l.accountId,amountCc:l.amountBase}))},'coach');
 const hash=await digest(encodeLedgerIntentV1(i)),id=crypto.randomUUID();
 const receiptView=kind==='payday'?'club_coach_verified_paydays':'club_coach_verified_terminations';
 const receiptProof=economicAssert(db,`SELECT 1 FROM ${receiptView} v JOIN club_coach_journal_obligations o
  ON o.transaction_id=v.transaction_id AND o.receipt_id=v.id
  WHERE v.id=? AND v.event_id=? AND v.contract_id=? AND v.transaction_id=?`,
  [canonical.sourceId,canonical.eventId,canonical.contractId,id]);
 const exitProof=kind==='payday'?[]:[economicAssert(db,`SELECT 1 FROM club_coach_exit_obligations o
  JOIN club_coach_contracts c ON c.id=o.contract_id AND c.closed_at=o.closed_at AND c.close_reason=o.close_reason
  WHERE o.receipt_id=? AND o.contract_id=?`,[canonical.sourceId,canonical.contractId])];
 try{
  await db.batch([...guards.access,economicAssert(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=? AND season_number=? AND day=?',
   [canonical.generation,canonical.season,canonical.day]),...guards.preconditions,...guards.beforePosting,
   sealedInsert(db,i,hash,id,now),...guards.afterPosting,receiptProof,...exitProof]);
 }catch{throw new ApiError(409,'economic_coach_batch_rejected');}
 return {transactionId:id,receiptId:canonical.sourceId,requestHash:hash};
}
export async function postEconomicOperation(db:Database,intent:LedgerIntent,guards:LedgerGuards,now:number):Promise<LedgerReceipt>{
 requireAccess(guards);timestamp(now);
 const i=normalize(intent),hash=await digest(encodeLedgerIntentV1(i));
 const existing=await authorizedReplay(db,i,guards);
 if(existing)return existing;
 const id=crypto.randomUUID();
 const insert=sealedInsert(db,i,hash,id,now);
 // A sporting source must still belong to the current generation at posting.
 const generationGuard=i.generation===null?[]:[economicAssert(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=?',[i.generation])];
 try{
  const result=await db.batch([...guards.access,...generationGuard,...(guards.preconditions??[]),...await outgoingCoachGuards(db,[i]),insert,...(guards.effects??[]),
   db.prepare('SELECT * FROM economic_transactions WHERE id=?').bind(id)]);
  const receipt=result[result.length-1].results[0] as LedgerReceipt|undefined;
  if(!receipt)throw Error('Missing economic receipt');
  return receipt;
 }catch(error){
  // A racing identical request or lost response may already have committed.
  const replay=await authorizedReplay(db,i,guards);
  if(replay)return replay;
  const message=String(error);
  if(error instanceof ApiError&&error.code==='coach_insufficient_funding_proof')throw error;
  if(message.includes('economic insufficient funds'))throw new ApiError(409,'economic_insufficient_funds_or_limit');
  if(message.includes('economic posting disabled'))throw new ApiError(409,'economic_posting_disabled');
  if(message.includes('economic issuance ceiling'))throw new ApiError(409,'economic_issuance_limit');
  // Never expose SQL or report success on an unconfirmed outcome.
  throw new ApiError(409,'economic_post_rejected');
 }
}
/** Zero-balance provisioning only; not a grant or license acquisition.
 * Bounded batches make retries safe without assuming all 320 fit a D1 request.
 */
export async function provisionClubAccounts(db:Database,now:number,access:readonly Statement[]){
 timestamp(now);requireAccess({access});
 const accounts:[string,Kind,string][]=[['reserve','PLATFORM_RESERVE','platform'],['issuance','ISSUANCE_CONTROL','platform'],
  ...[...clubKeys].sort().map((key):[string,Kind,string]=>[clubTreasuryId(key),'CLUB_TREASURY',key])];
 for(let n=0;n<accounts.length;n+=32){
  await db.batch([...access,...accounts.slice(n,n+32).map(([id,kind,owner])=>db.prepare(
   'INSERT INTO economic_accounts(id,kind,owner_id,created_at) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM economic_accounts WHERE id=?)'
  ).bind(id,kind,owner,now,id))]);
 }
}
/** Compose the existing zero-grant wallet provisioning in a caller's
 * authenticated atomic transaction. This is not a standalone authorization. */
export function walletProvisionStatements(db:Database,userId:string,now:number):Statement[]{
 timestamp(now);
 const id=userWalletId(userId);
 return [economicAssert(db,"SELECT 1 FROM player_accounts WHERE id=? AND status='active' AND email_verified_at IS NOT NULL",[userId]),
  db.prepare("INSERT INTO economic_accounts(id,kind,owner_id,created_at) SELECT ?,'USER_WALLET',?,? WHERE NOT EXISTS(SELECT 1 FROM economic_accounts WHERE id=?)").bind(id,userId,now,id),
  economicAssert(db,"SELECT 1 FROM economic_accounts WHERE id=? AND kind='USER_WALLET' AND owner_id=?",[id,userId])];
}
export async function provisionWallet(db:Database,userId:string,now:number,access:readonly Statement[]){
 requireAccess({access});
 await db.batch([...access,...walletProvisionStatements(db,userId,now)]);
 return userWalletId(userId);
}
/** Protected internal read: caller supplies wallet-owner or appropriate finance read guard. */
export async function readEconomicBalance(db:Database,id:string,access:readonly Statement[]):Promise<LedgerBalance|null>{
 requireAccess({access});
 const results=await db.batch([...access,db.prepare('SELECT id,kind,owner_id,balance_cc,reserved_cc,available_cc FROM economic_available_balances WHERE id=?').bind(id)]);
 const row=results[results.length-1].results[0] as LedgerBalance|undefined;
 if(row&&!bounded(row.balance_cc,-CC_LIMIT,CC_LIMIT))throw new ApiError(503,'economic_integrity_error');
 return row??null;
}
/** Internal finance capability check. The HTTP boundary must still validate Origin,
 * CSRF and authenticated session, and supply the same actor to the intent.
 * No generic finance endpoint or permission-grant endpoint is exposed here.
 */
export type FinanceCapability='read'|'post'|'fund'|'reserve'|'reverse'|'freeze';
export function financeSessionGuard(db:Database,actorId:string,sessionDigest:string,csrfDigest:string,capability:FinanceCapability,now:number){
 timestamp(now);
 return economicAssert(db,`SELECT 1 FROM player_sessions s JOIN player_accounts a ON a.id=s.account_id
 JOIN economic_finance_permissions p ON p.account_id=a.id AND p.capability=?
 WHERE a.id=? AND s.token_digest=? AND s.csrf_digest=? AND a.status='active'
 AND a.email_verified_at IS NOT NULL AND a.credential_version=s.credential_version
 AND s.created_at>0 AND s.created_at<=? AND s.last_seen_at>=s.created_at AND s.last_seen_at<=?
 AND s.last_seen_at>? AND s.expires_at>? AND s.expires_at<=s.created_at+2592000
 AND EXISTS(SELECT 1 FROM account_permissions q WHERE q.account_id=a.id AND q.permission='admin.access')`,
 [capability,actorId,sessionDigest,csrfDigest,now,now,now-604800,now]);
}
export type EconomicHold={id:string;accountId:string;purpose:'REWARD_BUDGET'|'COMMITMENT';sourceId:string;configVersion:string;amountCc:number;actorId:string};
/** Stable identity, exact replay and guard composition; amounts are reservations, not debits. */
export async function reserveEconomicFunds(db:Database,h:EconomicHold,guards:LedgerGuards,now:number){
 requireAccess(guards);timestamp(now);
 if(!text(h.id,240)||!text(h.accountId,165)||!text(h.sourceId,240)||!text(h.configVersion,100)
 ||!text(h.actorId,160)||Object.hasOwn(h,'amountArc')||!bounded(h.amountCc,1,CC_LIMIT)||!['REWARD_BUDGET','COMMITMENT'].includes(h.purpose))throw invalid();
 const match=()=>db.prepare('SELECT 1 AS ok FROM economic_holds WHERE id=? AND account_id=? AND purpose=? AND source_id=? AND config_version=? AND amount_cc=? AND actor_id=?')
 .bind(h.id,h.accountId,h.purpose,h.sourceId,h.configVersion,h.amountCc,h.actorId);
 const query=()=>db.prepare('SELECT id,account_id,purpose,source_id,config_version,amount_cc,actor_id,created_at,remaining_cc FROM economic_open_holds WHERE id=?').bind(h.id);
 const replay=async()=>{
  const r=await db.batch([...guards.access,match(),query()]);
  if(!r[r.length-1].results.length)return null;
  if(!r[r.length-2].results.length)throw new ApiError(409,'economic_idempotency_conflict');
  return r[r.length-1].results[0];
 };
 const old=await replay();if(old)return old;
 try{
  const coachGuards=h.accountId.startsWith('club:')?await prepareExistingCoachCommitments(db,h.accountId.slice(5),h.amountCc):[];
  const r=await db.batch([...guards.access,...(guards.preconditions??[]),...coachGuards,db.prepare('INSERT INTO economic_holds VALUES(?,?,?,?,?,?,?,?)')
   .bind(h.id,h.accountId,h.purpose,h.sourceId,h.configVersion,h.amountCc,h.actorId,now),...(guards.effects??[]),query()]);
  return r[r.length-1].results[0];
 }catch{const existing=await replay();if(existing)return existing;throw new ApiError(409,'economic_hold_rejected');}
}
export async function releaseEconomicFunds(db:Database,id:string,holdId:string,amount:number,actorId:string,guards:LedgerGuards,now:number){
 requireAccess(guards);timestamp(now);
 if(!text(id,240)||id.startsWith('post:')||!text(holdId,240)||!text(actorId,160)||!bounded(amount,1,CC_LIMIT))throw invalid();
 const query=()=>db.prepare('SELECT id,hold_id,amount_cc,transaction_id,actor_id,created_at FROM economic_hold_releases WHERE id=?').bind(id);
 const replay=async()=>{
  const r=await db.batch([...guards.access,query()]);const row=r[r.length-1].results[0];
  if(!row)return null;
  if(row.hold_id!==holdId||row.amount_cc!==amount||row.actor_id!==actorId||row.transaction_id!==null)throw new ApiError(409,'economic_idempotency_conflict');
  return row;
 };
 const old=await replay();if(old)return old;
 try{
  const r=await db.batch([...guards.access,...(guards.preconditions??[]),db.prepare('INSERT INTO economic_hold_releases VALUES(?,?,?,NULL,?,?)')
   .bind(id,holdId,amount,actorId,now),...(guards.effects??[]),query()]);
  return r[r.length-1].results[0];
 }catch{const existing=await replay();if(existing)return existing;throw new ApiError(409,'economic_release_rejected');}
}
/** Aggregate audit in one snapshot: no unbounded result set crosses the D1 boundary.
 * SQL still scans indexed history; benchmark at production volume before activation.
 */
const invalidJournal="SELECT COUNT(*) AS n FROM economic_transactions t WHERE (SELECT COUNT(*)<>json_array_length(t.lines_json) OR COALESCE(SUM(amount_cc),0)<>0 FROM economic_entries e WHERE e.transaction_id=t.id) OR EXISTS(SELECT 1 FROM json_each(t.lines_json) j WHERE NOT EXISTS(SELECT 1 FROM economic_entries e WHERE e.transaction_id=t.id AND e.line_no=j.key AND e.account_id=json_extract(j.value,'$.accountId') AND e.amount_cc=json_extract(j.value,'$.amountCc')))";
const invalidBalances="SELECT COUNT(*) AS n FROM economic_available_balances WHERE balance_cc NOT BETWEEN CASE WHEN kind='ISSUANCE_CONTROL' THEN -1000000000000 ELSE 0 END AND CASE WHEN kind='ISSUANCE_CONTROL' THEN 0 ELSE 1000000000000 END OR reserved_cc<0 OR (kind<>'ISSUANCE_CONTROL' AND available_cc<0)";
const invalidHolds="SELECT COUNT(*) AS n FROM economic_open_holds WHERE remaining_cc<0 OR remaining_cc>amount_cc";
const totals="SELECT COUNT(*) AS account_count,COALESCE(SUM(CASE WHEN kind<>'ISSUANCE_CONTROL' THEN balance_cc ELSE 0 END),0) AS stock,COALESCE(-SUM(CASE WHEN kind='ISSUANCE_CONTROL' THEN balance_cc ELSE 0 END),0) AS issued FROM economic_balances";
/** Enforce the existing canonical aggregate audit inside a domain write batch. */
export function economicReconciliationGuard(db:Database,when?:{condition:string;values:unknown[]}){
 // Materialize only within this SQL statement, never across transactions.
 // Preserve the canonical projections and every predicate; avoid recalculating
 // a growing account balance and hold release sum for each predicate and total.
 const snapshot=`WITH audit_balances AS MATERIALIZED (SELECT * FROM economic_balances),
 audit_holds AS MATERIALIZED (SELECT * FROM economic_open_holds),
 audit_reserves AS MATERIALIZED (SELECT b.*,COALESCE((SELECT SUM(h.remaining_cc) FROM audit_holds h WHERE h.account_id=b.id),0) AS reserved_cc FROM audit_balances b),
 audit_available AS (SELECT r.*,r.balance_cc-r.reserved_cc AS available_cc FROM audit_reserves r) `;
 const valid="("+invalidJournal+")=0 AND ("+invalidBalances.replace('economic_available_balances','audit_available')+")=0 AND ("+invalidHolds.replace('economic_open_holds','audit_holds')+")=0 AND EXISTS(SELECT 1 FROM ("+totals.replace('economic_balances','audit_balances')+") WHERE stock=issued AND stock BETWEEN 0 AND "+CC_LIMIT+")";
 return economicAssert(db,snapshot+"SELECT 1 WHERE "+(when?"NOT ("+when.condition+") OR ":"")+"("+valid+")",when?.values??[]);
}
/** Compose the same read-only core audit with an authorized snapshot batch. */
export function economyReconciliationStatements(db:Database):Statement[]{
 return [db.prepare(invalidJournal),db.prepare(invalidBalances),db.prepare(invalidHolds),db.prepare(totals)];
}
export function parseEconomyReconciliationRows(result:Awaited<ReturnType<Database['batch']>>){
 if(result.length!==4)throw new ApiError(503,'admin_inspection_unavailable');
 const [j,b,h,t]=result.map(r=>r.results[0]);
 const invalidTransactions=Number(j?.n),invalidBalancesCount=Number(b?.n),invalidHoldsCount=Number(h?.n);
 const stock=Number(t?.stock),issued=Number(t?.issued);
 return {ok:invalidTransactions===0&&invalidBalancesCount===0&&invalidHoldsCount===0&&bounded(stock,0,CC_LIMIT)&&bounded(issued,0,CC_LIMIT)&&stock===issued,
 invalidTransactions,invalidBalances:invalidBalancesCount,invalidHolds:invalidHoldsCount,stockBaseCc:String(stock),netIssuedBaseCc:String(issued),accountCount:Number(t?.account_count)};
}
export async function reconcileEconomy(db:Database,access:readonly Statement[]){
 requireAccess({access});
 const result=await db.batch([...access,...economyReconciliationStatements(db)]);
 return parseEconomyReconciliationRows(result.slice(access.length));
}
/** Fail-closed posting switch; audit and recovery require a separately authorized
 * workflow. Never automatically re-enable posting after a discrepancy.
 */
export async function reconcileAndFreezeEconomy(db:Database,access:readonly Statement[]){
 requireAccess({access});
 // The SQL audit and freeze are evaluated in the same batch, avoiding a stale
 // clean/dirty report authorizing a new write between reconciliation and freeze.
 await db.batch([...access,db.prepare("UPDATE economic_control SET posting_enabled=0 WHERE id=1 AND posting_enabled=1 AND (("+invalidJournal+")>0 OR ("+invalidBalances+")>0 OR ("+invalidHolds+")>0 OR EXISTS(SELECT 1 FROM ("+totals+") WHERE stock<>issued OR stock<0 OR stock>1000000000000))")]);
 return reconcileEconomy(db,access);
}
