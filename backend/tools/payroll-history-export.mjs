/** PC-F1 I5.3 offline read-only review adapter.
 * No authorization or D1 writer. Structural historical scope is NOT the
 * independent archive/Rewards/Coach/ledger authority required for activation.
 */
import {hash,clubKeys,convertWorldHistory} from './payroll-history-convert.mjs';
import {canonicalJson as canonical} from '../src/catalogue-snapshot.ts';
import {encodeLedgerIntentV1,ledgerLinesV1,rewardCompletionV1} from '../src/economic-evidence-codec.mjs';
import {rewardCalendarBudget} from '../src/reward-settlement-plan.mjs';
import {createHash} from 'node:crypto';
const require=(x,msg)=>{if(!x)throw Error(msg)};
const h64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const budget=rewardCalendarBudget();
// Technical review limits, not gameplay limits or a D1 pagination protocol.
const MAX_ROWS=100000,MAX_BYTES=24*1024*1024;
export const queries=Object.freeze({
 world:'SELECT id,generation,season_number,day,phase,revision FROM world_state ORDER BY id',
 epochs:'SELECT generation,first_tick FROM player_contract_clock_epochs ORDER BY generation',
 seasons:'SELECT season_number,generation,participants_hash,rules_hash,snapshot_json FROM seasons ORDER BY season_number',
 archives:'SELECT season_number,generation,calendar_hash,results_hash,knockout_hash,archive_hash,results_count,days_count,ties_count,created_at FROM season_archives ORDER BY season_number',
 summaries:'SELECT season_number,generation,archive_hash,summary_hash,summary_json,created_at FROM season_archive_summaries ORDER BY season_number',
 events:'SELECT season_number,event_id,kind,scope,scheduled_day,event_order,status,completed_at,receipt_hash FROM season_admin_events ORDER BY season_number,event_id',
 holds:"SELECT id,account_id,purpose,source_id,config_version,amount_cc,actor_id,remaining_cc FROM economic_open_holds WHERE purpose='REWARD_BUDGET' OR id LIKE 'reward-budget:%' ORDER BY id",
 audits:"SELECT id,generation,idempotency_key,command,request_hash,expected_revision,resulting_revision,outcome_json FROM admin_operations WHERE command IN ('complete-reward-calendar-v1','close-season-v2','prepare-season-two-v1','prepare-next-season-v2','archive-season-v2') ORDER BY id",
 terms:'SELECT id,player_id,world_generation,club_key,start_tick,scheduled_end_tick,closed_tick,close_reason,annual_salary_cc,clock_signed_order,clock_start_order,clock_end_tick,clock_end_order,clock_end_event_order,clock_end_kind FROM player_signed_contracts ORDER BY id',
 mandates:'SELECT id,player_id,world_generation,account_id,start_tick,end_tick,clock_start_order,clock_end_tick,clock_end_order,clock_end_event_order,clock_end_kind FROM player_agent_mandates ORDER BY id',
 retirements:'SELECT generation,player_id,last_active_season FROM player_retirement_seasons ORDER BY generation,player_id',
 promotions:'SELECT contract_id,annual_salary_cc,effective_season FROM player_contract_promotion_boundaries ORDER BY contract_id',
 runs:'SELECT id,generation,season,day,club_key,world_revision,policy_version,source_hash FROM payroll_runs ORDER BY season,day,club_key,id',
 claims:'SELECT id,run_id,contract_id,mandate_id,recipient_id,from_tick,to_tick,annual_salary_cc,due_cc FROM payroll_claims ORDER BY id',
 allocations:'SELECT id,run_id,claim_id,planned_cc FROM payroll_allocations ORDER BY id',
 milestones:'SELECT run_id,kind,digest FROM payroll_run_milestones ORDER BY run_id,kind',
 receipts:'SELECT transaction_id,allocation_id FROM payroll_payment_receipts ORDER BY transaction_id',
 transactions:"SELECT id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,generation,season,day,occurred_at,reversal_of,hold_id,lines_json FROM economic_transactions WHERE purpose IN ('PAYROLL_AI','PAYROLL_HUMAN') OR id IN (SELECT transaction_id FROM payroll_payment_receipts) ORDER BY id",
 entries:"SELECT e.transaction_id,e.account_id,e.amount_cc FROM economic_entries e JOIN economic_transactions t ON t.id=e.transaction_id WHERE t.purpose IN ('PAYROLL_AI','PAYROLL_HUMAN') OR t.id IN (SELECT transaction_id FROM payroll_payment_receipts) ORDER BY e.transaction_id,e.account_id",
 reversals:"SELECT v.id,v.reversal_of FROM economic_transactions v JOIN economic_transactions t ON t.id=v.reversal_of WHERE t.purpose IN ('PAYROLL_AI','PAYROLL_HUMAN') OR t.id IN (SELECT transaction_id FROM payroll_payment_receipts) ORDER BY v.id",
 policies:'SELECT version,rules_json FROM economic_policy_versions ORDER BY version',
 rewardEntries:"SELECT e.transaction_id,e.account_id,e.amount_cc FROM economic_entries e JOIN economic_transactions t ON t.id=e.transaction_id WHERE t.purpose='REWARD' OR t.hold_id LIKE 'reward-budget:%' OR t.business_key LIKE 'reward:%' ORDER BY e.transaction_id,e.account_id",
 rewardReleases:"SELECT id,hold_id,transaction_id,amount_cc FROM economic_hold_releases WHERE hold_id LIKE 'reward-budget:%' ORDER BY id",
 rewardReversals:"SELECT v.id,v.reversal_of FROM economic_transactions v JOIN economic_transactions t ON t.id=v.reversal_of WHERE t.purpose='REWARD' OR t.hold_id LIKE 'reward-budget:%' OR t.business_key LIKE 'reward:%' ORDER BY v.id",
 rewardTransactions:"SELECT id,business_key,request_key,request_hash,purpose,actor_kind,actor_id,config_version,source_id,generation,season,day,occurred_at,reversal_of,hold_id,lines_json FROM economic_transactions WHERE purpose='REWARD' OR hold_id LIKE 'reward-budget:%' OR business_key LIKE 'reward:%' ORDER BY id",
});
function capture(db){
 let bytes=0;const out={};
 for(const [name,q] of Object.entries(queries)){
  const rows=[];for(const row of db.prepare(q+' LIMIT '+(MAX_ROWS+1)).iterate()){
   const plain={...row};bytes+=Buffer.byteLength(canonical(plain));require(rows.length<MAX_ROWS&&bytes<=MAX_BYTES,'export technical bound');rows.push(plain);
  }out[name]=rows;
 }return out;
}
const group=(xs,k)=>{const m=new Map();for(const x of xs){const key=k(x);if(!m.has(key))m.set(key,[]);m.get(key).push(x)}return m};
const index=(xs,k)=>{const m=new Map();for(const x of xs){const key=k(x);require(!m.has(key),'duplicate export identity');m.set(key,x)}return m};
const get=(m,k)=>m.get(k)??[];
function verifyRewardHistory(s,w,k,hold,tx,byId){
 const g=w.generation,expectedId=['reward-budget',g,k,budget.version].join(':');
 require(hold.id===expectedId&&hold.amount_cc===budget.annual,'reward policy budget');
 const policy=s.policies.filter(p=>p.version===hold.config_version);
 require(policy.length===1&&JSON.parse(policy[0].rules_json).rewardVersion===budget.version,'reward policy unavailable');
 const ids=new Set(tx.map(t=>t.id)),linesByTx=group(s.rewardEntries,e=>e.transaction_id),releases=s.rewardReleases.filter(r=>r.hold_id===hold.id);
 require(!s.rewardReversals.some(v=>ids.has(v.reversal_of))&&releases.length===tx.length&&releases.every(r=>ids.has(r.transaction_id)),'reward reversal or release coverage');
 const auditRows=s.audits.filter(a=>a.generation===g&&a.command==='complete-reward-calendar-v1'&&[28,56].some(d=>a.idempotency_key===['reward-calendar',k,d].join(':')));
 require(auditRows.length===2,'reward audit coverage');
 const txSorted=[...tx].sort((a,b)=>a.business_key<b.business_key?-1:a.business_key>b.business_key?1:0);
 require(new Set(txSorted.map(t=>t.business_key)).size===tx.length,'reward key coverage');
 let priorManifestHash=null;
 for(const day of [28,56]){
  const own=txSorted.filter(t=>t.day===day),manifestHash=own[0]?.source_id?.slice('reward-manifest:'.length),event=byId.get('rewards:'+day),paid=day===28?budget.day28:budget.day56;
  require(h64(manifestHash)&&own.every(t=>t.source_id==='reward-manifest:'+manifestHash),'reward manifest anchor');
  let total=0;
  for(const t of own){
   const bits=t.business_key.split(':'),recipient=bits[5],lines=get(linesByTx,t.id).map(e=>({accountId:e.account_id,amountCc:e.amount_cc}));
   require(bits.length===7&&bits[0]==='reward'&&bits[1]===g&&bits[2]===String(k)&&bits[6]===String(day)&&clubKeys.includes(recipient)&&['participation','points','placement'].includes(bits[4])&&t.request_key===t.business_key&&t.reversal_of===null,'reward posting identity');
   const credit=lines.find(l=>l.accountId==='club:'+recipient),debit=lines.find(l=>l.accountId==='reserve');
   require(lines.length===2&&credit&&debit&&int(credit.amountCc)&&credit.amountCc>0&&debit.amountCc===-credit.amountCc&&t.lines_json===JSON.stringify(ledgerLinesV1(lines)),'reward journal lines');
   const intent={businessKey:t.business_key,requestKey:t.request_key,purpose:t.purpose,actorKind:t.actor_kind,actorId:t.actor_id,configVersion:t.config_version,sourceId:t.source_id,generation:t.generation,season:t.season,day:t.day,reversalOf:t.reversal_of,holdId:t.hold_id,lines};
   require(createHash('sha256').update(encodeLedgerIntentV1(intent)).digest('hex')===t.request_hash,'reward journal hash');
   const rel=releases.filter(r=>r.transaction_id===t.id);require(rel.length===1&&rel[0].amount_cc===credit.amountCc,'reward release amount');total+=credit.amountCc;
  }
  require(total===paid,'reward installment total');
  const receiptHash=hash(rewardCompletionV1({generation:g,season:k,day,manifestHash,priorManifestHash,holdId:hold.id,holdRemainingBaseCc:day===28?budget.day56:0,paidBaseCc:paid,receipts:txSorted.filter(t=>t.day<=day)}));
  require(event.receipt_hash===receiptHash,'reward completion digest');
  const audit=auditRows.find(a=>a.idempotency_key===['reward-calendar',k,day].join(':')),out=audit&&JSON.parse(audit.outcome_json);
  require(audit&&audit.request_hash===hash({generation:g,season:k,day,manifestHash,receiptHash})&&audit.resulting_revision===audit.expected_revision+1&&audit.resulting_revision<w.revision&&out.operationId===audit.id&&out.receiptHash===receiptHash&&out.world?.generation===g&&out.world?.seasonNumber===k&&out.world?.day===day&&out.world?.phase==='active'&&out.world?.revision===audit.resulting_revision,'reward audit digest');
  require(s.runs.filter(r=>r.season===k&&r.day===day).every(r=>r.world_revision>=audit.resulting_revision&&r.policy_version===hold.config_version),'payroll reward revision or policy');
  priorManifestHash=manifestHash;
 }
}
function deriveScope(s){
 require(s.world.length===1,'world singleton');const w=s.world[0],g=w.generation,n=w.season_number;
 require(w.id===1&&typeof g==='string'&&g.length===36&&int(n)&&int(w.revision)&&w.day===0&&((n===0&&w.phase==='unstarted')||(n>0&&w.phase==='preparing')),'unsafe boundary');
 require(s.epochs.length===0,'ordered epoch already exists');
 const holdIds=new Set(s.holds.map(h=>h.id));
 require(holdIds.size===s.holds.length&&s.holds.every(h=>{
  const [kind,gen,season,version,...extra]=h.id.split(':');
  return kind==='reward-budget'&&gen===g&&version===budget.version&&!extra.length&&/^[1-9][0-9]*$/.test(season)&&Number(season)<=Math.max(1,n)&&h.purpose==='REWARD_BUDGET'&&h.id===h.source_id;
 }),'reward hold scope');
 require(s.rewardReleases.every(r=>holdIds.has(r.hold_id)&&s.rewardTransactions.some(t=>t.id===r.transaction_id&&t.hold_id===r.hold_id)),'orphan reward release');
 require(s.events.every(e=>int(e.season_number)&&e.season_number>=1&&e.season_number<=n),'calendar scope');
 require(s.seasons.length===n&&s.seasons.every((x,i)=>x.generation===g&&x.season_number===i+1),'season coverage');
 require(s.archives.length===Math.max(0,n-1)&&s.summaries.length===Math.max(0,n-1),'archive coverage');
 const archives=index(s.archives,a=>a.season_number),summaries=index(s.summaries,a=>a.season_number),events=group(s.events,e=>e.season_number),days=[];
 for(let k=1;k<n;k++){
  const a=archives.get(k),b=summaries.get(k),ev=get(events,k),byId=index(ev,e=>e.event_id);
  require(a&&b&&a.generation===g&&b.generation===g&&a.results_count===4082&&a.days_count===56&&a.ties_count===54&&[a.archive_hash,a.calendar_hash,a.results_hash,a.knockout_hash,b.summary_hash].every(h64)&&b.archive_hash===a.archive_hash,'archive anchors');
  require(hash({schemaVersion:1,season:k,generation:g,calendarHash:a.calendar_hash,resultsHash:a.results_hash,knockoutHash:a.knockout_hash,resultsCount:4082,daysCount:56,tiesCount:54})===a.archive_hash,'archive outer digest');
  require(hash(JSON.parse(b.summary_json))===b.summary_hash,'summary digest');
  for(const [id,kind] of [['season:archive','archive-season'],['season:close','close-season'],['season:next-prepare','prepare-next-season']]){
   const e=byId.get(id);require(e&&e.kind===kind&&e.status==='completed'&&int(e.completed_at)&&e.completed_at>0&&h64(e.receipt_hash),'terminal evidence');
   if(id!=='season:next-prepare')require(e.receipt_hash===a.archive_hash,'archive milestone mismatch');
  }
  require(ev.every(e=>e.status==='completed'),'incomplete prior events');
  const prefix=['reward-budget',g,k,''].join(':'),holds=s.holds.filter(h=>h.id.startsWith(prefix)),rewards=ev.filter(e=>e.kind==='settle-rewards');
  const tx=s.rewardTransactions.filter(t=>t.generation===g&&t.season===k);
  if(!holds.length&&!rewards.length){require(!tx.length,'unenrolled reward residue');continue;}
  require(holds.length===1&&rewards.length===2,'enrollment coverage');const hold=holds[0];
  require(hold.id===hold.source_id&&hold.account_id==='reserve'&&hold.purpose==='REWARD_BUDGET'&&hold.actor_id==='reward-settlement-v1'&&int(hold.amount_cc)&&hold.amount_cc>0&&hold.remaining_cc===0,'reward hold anchor');
  for(const day of [28,56]){
   const e=byId.get('rewards:'+day),own=tx.filter(t=>t.day===day);
   require(e&&e.kind==='settle-rewards'&&e.scope==='rewards-'+day&&e.scheduled_day===day&&e.event_order===7000&&h64(e.receipt_hash)&&own.length>0&&own.every(t=>t.purpose==='REWARD'&&t.hold_id===hold.id&&t.config_version===hold.config_version&&t.actor_kind==='system'&&t.actor_id==='reward-settlement-v1'&&h64(t.request_hash)),'reward event scope');
   days.push({season:k,day});
  }
  require(tx.every(t=>[28,56].includes(t.day)),'unexpected reward day');
  verifyRewardHistory(s,w,k,hold,tx,byId);
 }
 require(s.rewardTransactions.every(t=>t.generation===g&&int(t.season)&&t.season>=1&&t.season<n),'reward transaction outside history');
 require(s.runs.every(r=>r.generation===g&&int(r.world_revision)&&r.world_revision<w.revision&&r.season<n),'run outside history');
 for(const f of [...s.terms,...s.mandates])require(f.world_generation===g&&f.clock_start_order===0&&f.clock_end_tick===null&&f.clock_end_order===null&&f.clock_end_event_order===null&&f.clock_end_kind===null&&(!Object.hasOwn(f,'clock_signed_order')||f.clock_signed_order===0),'ordered or cross-generation facts');
 require(s.retirements.every(r=>r.generation===g&&int(r.last_active_season)&&r.last_active_season>0&&r.last_active_season<n),'retirement scope');
 return {w,g,days};
}
function build(s){
 const {w,g,days}=deriveScope(s),retirements=index(s.retirements,r=>r.player_id),promotions=index(s.promotions,r=>r.contract_id),terms=group(s.terms,t=>t.club_key),mandates=group(s.mandates,m=>m.player_id);
 const byRun=index(s.runs,r=>r.id),claims=group(s.claims,c=>c.run_id),allocations=group(s.allocations,a=>a.run_id),milestones=group(s.milestones,m=>m.run_id),byClaim=index(s.claims,c=>c.id),byAlloc=index(s.allocations,a=>a.id),receipts=group(s.receipts,p=>p.allocation_id),transactions=index(s.transactions,t=>t.id),entries=group(s.entries,e=>e.transaction_id),reversed=new Set(s.reversals.map(v=>v.reversal_of));
 require(s.claims.every(c=>byRun.has(c.run_id))&&s.allocations.every(a=>byRun.has(a.run_id)&&byClaim.has(a.claim_id))&&s.milestones.every(m=>byRun.has(m.run_id)),'orphan domain evidence');
 require(s.receipts.every(p=>byAlloc.has(p.allocation_id)&&transactions.has(p.transaction_id))&&new Set(s.receipts.map(p=>p.transaction_id)).size===s.receipts.length,'orphan receipt');
 require(s.entries.every(e=>transactions.has(e.transaction_id))&&s.transactions.every(t=>['PAYROLL_AI','PAYROLL_HUMAN'].includes(t.purpose)&&t.generation===g),'invalid journal inventory');
 function recover(r){
  const hi=(r.season-1)*56+r.day,lo=hi-28;
  function candidate(rewind){
   const cs=[],ms=new Map();for(const c of get(terms,r.club_key)){
    if(c.start_tick>=hi)continue;let end=c.closed_tick??c.scheduled_end_tick;
    if(rewind&&c.closed_tick!==null&&c.closed_tick>=hi&&c.closed_tick%56===0){
     if(c.close_reason==='expiry'&&c.closed_tick===c.scheduled_end_tick&&c.closed_tick/56<w.season_number)end=c.scheduled_end_tick;
     if(c.close_reason==='retirement'&&retirements.get(c.player_id)?.last_active_season===c.closed_tick/56)end=c.scheduled_end_tick;
    }
    if(end<=lo)continue;const p=promotions.get(c.id),wage=r.season>=2&&p?.effective_season!==null&&p?.effective_season<=r.season?p.annual_salary_cc:c.annual_salary_cc;
    cs.push([c.id,c.player_id,c.world_generation,c.club_key,c.start_tick,end,wage]);
    for(const m of get(mandates,c.player_id)){
     if(m.start_tick>=hi)continue;let e=m.end_tick;
     if(rewind&&e!==null&&e>=hi&&e%56===0&&retirements.get(m.player_id)?.last_active_season===e/56)e=null;
     if(e===null||e>lo)ms.set(m.id,[m.id,m.player_id,m.world_generation,m.account_id,m.start_tick,e]);
    }
   }return {contracts:cs.sort((a,b)=>a[0]-b[0]),mandates:[...ms.values()].sort((a,b)=>a[0]-b[0])};
  }
  const current=candidate(false);if(hash(current)===r.source_hash)return {source:current,mode:'current'};
  const rewind=candidate(true);require(hash(rewind)===r.source_hash,'unrecoverable original source: '+r.id);return {source:rewind,mode:'seasonal-rewind'};
 }
 const recovered=[],clubs=clubKeys.map(clubKey=>({generation:g,clubKey,runs:[],allPayrollTransactionIds:[]})),byClub=index(clubs,c=>c.clubKey);
 for(const r of s.runs){const c=byClub.get(r.club_key);require(c,'unknown club');const m=get(milestones,r.id);require(m.length===2&&m.some(x=>x.kind==='sealed'&&h64(x.digest))&&m.some(x=>x.kind==='completed'&&h64(x.digest)),'incomplete run');
  const rec=recover(r);recovered.push([r.id,rec.mode]);
  const claimRows=get(claims,r.id).map(x=>({id:x.id,contractId:x.contract_id,mandateId:x.mandate_id,recipientId:x.recipient_id,fromTick:x.from_tick,toTick:x.to_tick,annualSalaryCc:x.annual_salary_cc,dueCc:x.due_cc}));
  const allocRows=get(allocations,r.id).map(a=>{const origin=byRun.get(byClaim.get(a.claim_id).run_id);require(origin.generation===g&&origin.club_key===r.club_key,'cross-club allocation');return {id:a.id,claimId:a.claim_id,plannedCc:a.planned_cc,payments:get(receipts,a.id).map(p=>{const t=transactions.get(p.transaction_id),lines=get(entries,t.id).map(e=>({accountId:e.account_id,amountCc:e.amount_cc}));c.allPayrollTransactionIds.push(t.id);return {transaction:t,entries:lines,amountCc:lines.filter(l=>l.amountCc>0).reduce((n,l)=>n+l.amountCc,0),reversed:reversed.has(t.id)}})} });
  c.runs.push({id:r.id,generation:g,clubKey:r.club_key,season:r.season,day:r.day,worldRevision:r.world_revision,policyVersion:r.policy_version,source:rec.source,sourceHash:r.source_hash,seal:m.find(x=>x.kind==='sealed').digest,completed:m.find(x=>x.kind==='completed').digest,claims:claimRows,allocations:allocRows});
 }
 const conversion=convertWorldHistory({generation:g,expectedPaydays:days,clubs,allPayrollTransactionIds:s.transactions.map(t=>t.id)});
 return {...conversion,recovered,expectedPaydays:days};
}
/** Offline SQLite only. No path, network or writer. Explicit read transaction
 * always rolls back; callers cannot use this result to authorize a cutover. */
export function exportCandidate(db){
 require(db.isTransaction===false,'export requires idle local SQLite');
 db.exec('BEGIN');try{
  const s=capture(db),result=build(s);
  const inventory=Object.fromEntries(Object.entries(s).map(([k,v])=>[k,{count:v.length,digest:hash(v)}]));
  return {...result,inventory,inventoryDigest:hash(inventory),authority:'REVIEW_ONLY'};
 }finally{db.exec('ROLLBACK')}
}
