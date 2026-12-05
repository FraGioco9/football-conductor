import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {hash,clubKeys,convertClubHistory,convertWorldHistory} from '../tools/payroll-history-convert.mjs';
import {exportCandidate} from '../tools/payroll-history-export.mjs';
import {canonicalJson as canonical,canonicalHash} from '../src/catalogue-snapshot.ts';
import {payrollCompletionV1,ledgerLinesV1,encodeLedgerIntentV1} from '../src/economic-evidence-codec.mjs';

const gen='00000000-0000-4000-8000-000000000001',h='a'.repeat(64),club='ENG-1';
const sha=s=>createHash('sha256').update(s).digest('hex');
const archivedSource={contracts:[[1,1,gen,club,0,112,56]],mandates:[[1,1,gen,'agent',0,null]]};
const archivedSourceHash='cc2b122cbfb950d7de20e327e4f309ba8f36b8aa61b5fc9c77f7a1f35ae243ce';
// Fixed synthetic archived wire vectors from I5.3a, not generated hashes.
const archivedPayments=[
 [28,20,'9d798aaf282d021aeb5d136e208e5ce3fd3dc35e8f136cda286299d64d8eb623','a0dc946d9de6fdfb0944a916206f7e5c56898e6732ac912b472c36b225170e07'],
 [56,8,'abff2b6c48ea69db6ddc4bc4b070a3cb84e3aeb071edc45d341609824ace0b73','f581dde8d44f0db9860d4001d6a0d9e6b8d1be1426c0b3f30d01c5c1550c3c4b'],
 [56,28,'de4dd1294564dce912872c84ee3d61e54a98fca4e42dae65c5e6a77ed407b624','b9161443e8cd9f9af74e1fa58c8d7327f3baedc2495ab449081acf8661834ce3']
];
function archivedVector(){
 const transactions=[],entries=[];
 for(const [day,amount,alloc,request_hash] of archivedPayments){
  const source_id='payroll-allocation:'+alloc,id='t'+source_id,business_key=source_id+':0';
  transactions.push({id,business_key,request_key:business_key,request_hash,source_id,generation:gen,season:1,day,purpose:'PAYROLL_HUMAN',config_version:'p1',actor_kind:'system',actor_id:'payroll-settlement-v1',reversal_of:null,hold_id:null,lines_json:'[{"accountId":"club:ENG-1","amountArc":-'+amount+'},{"accountId":"user:agent","amountArc":'+amount+'}]'});
  entries.push({transaction_id:id,account_id:'club:ENG-1',amount_cc:-amount},{transaction_id:id,account_id:'user:agent',amount_cc:amount});
 }return {source:structuredClone(archivedSource),sourceHash:archivedSourceHash,transactions,entries};
}
test('offline hash is the existing canonicalHash, including unicode and key order',async()=>{
 for(const v of [archivedSource,{b:[1,'é',null],a:{z:true,k:'日本語'}},[]])assert.equal(hash(v),await canonicalHash(v));
});
function converterTests(){
 const generation=gen,clubKey='IT-1';
 const runId=day=>['payroll',generation,1,day,clubKey].join(':');
 const claim=(day,mid,account)=>({id:['payroll',generation,1,1,day,day-28,day].join(':'),contractId:1,mandateId:mid,recipientId:account?'user:'+account:'reserve',fromTick:day-28,toTick:day,annualSalaryCc:40,dueCc:20});
 function fixture(){
  const c1=claim(28,1,'agent-a'),c2=claim(56,2,'agent-b'),txIds=[];
  const source1={contracts:[[1,1,generation,clubKey,0,56,40]],mandates:[[1,1,generation,'agent-a',0,null]]};
  const source2={contracts:source1.contracts,mandates:[[2,1,generation,'agent-b',28,null]]};
  function run(day,source,claimRows,allocRows,arrears){
   const id=runId(day),policyVersion='fixture-policy',receipts=[];
   const allocations=allocRows.map(([c,amounts])=>{
    const aid='payroll-allocation:'+hash([id,c.id]);let paid=0;
    const payments=amounts.map(amountCc=>{const key=aid+':'+paid;paid+=amountCc;const entries=[{accountId:'club:'+clubKey,amountCc:-amountCc},{accountId:c.recipientId,amountCc}];const intent={businessKey:key,requestKey:key,purpose:c.mandateId===null?'PAYROLL_AI':'PAYROLL_HUMAN',actorKind:'system',actorId:'payroll-settlement-v1',configVersion:policyVersion,sourceId:aid,generation,season:1,day,reversalOf:null,holdId:null,lines:entries};const txid='00000000-0000-4000-8000-'+String(txIds.length+1).padStart(12,'0');txIds.push(txid);const transaction={id:txid,business_key:key,request_key:key,request_hash:sha(encodeLedgerIntentV1(intent)),purpose:intent.purpose,actor_kind:intent.actorKind,actor_id:intent.actorId,config_version:policyVersion,source_id:aid,generation,season:1,day,reversal_of:null,hold_id:null,lines_json:JSON.stringify(ledgerLinesV1(entries))};receipts.push({id:txid,business_key:key,request_hash:transaction.request_hash,allocation_id:aid});return {transaction,entries,amountCc,reversed:false}});
    return {id:aid,claimId:c.id,plannedCc:paid,payments};
   }).sort((a,b)=>a.id<b.id?-1:1);
   receipts.sort((a,b)=>a.business_key<b.business_key?-1:1);
   const sourceHash=hash(source),seal=hash({sourceHash,allocations:allocations.map(a=>[a.id,a.claimId,a.plannedCc])}),plannedCc=allocations.reduce((s,a)=>s+a.plannedCc,0);
   const completed=hash(payrollCompletionV1({runId:id,seal,plannedCc,paidCc:plannedCc,arrearsCc:arrears,receipts}));
   return {id,generation,clubKey,season:1,day,worldRevision:day,policyVersion,source,sourceHash,seal,completed,claims:claimRows,allocations};
  }
  const runs=[run(28,source1,[c1],[[c1,[2,10]]],8),run(56,source2,[c2],[[c1,[8]],[c2,[20]]],0)];
  return {generation,clubKey,expectedRunIds:runs.map(r=>r.id),runs,allPayrollTransactionIds:txIds};
 }
 const convert=f=>convertClubHistory(f);
 test('original historic hash, arrears as of D28, D56 settlement',()=>{const f=fixture(),before=canonical(f),p=convert(f).map(p=>JSON.parse(p.proof_json));assert.equal(canonical(f),before);assert.equal(p[0].paidCc,12);assert.equal(p[0].arrearsCc,8);assert.equal(p[1].paidCc,28);assert.equal(p[1].arrearsCc,0);assert.equal(p[1].allocations.find(a=>a.mandateId===1).recipientId,'user:agent-a');assert.equal(p[1].allocations.find(a=>a.mandateId===2).recipientId,'user:agent-b');assert.equal(p[0].anchors.completion,f.runs[0].completed)});
 test('deterministic retry and canonical CC only',()=>{const f=fixture(),p=convert(f);assert.deepEqual(convert(f),p);for(const row of p){assert.equal(hash(JSON.parse(row.proof_json)),row.proof_digest);assert.doesNotMatch(row.proof_json,/"(?:plannedArc|paidArc|arrearsArc|amountArc)"/);assert.equal(JSON.parse(row.proof_json).schema,'payroll-proof-v2')}});
 test('later receipts do not modify an earlier canonical proof',()=>{const f=fixture(),both=convert(f),one=structuredClone(f);one.runs.pop();one.expectedRunIds.pop();one.allPayrollTransactionIds=one.runs[0].allocations.flatMap(a=>a.payments.map(p=>p.transaction.id));assert.deepEqual(convert(one)[0],both[0])});
 test('business-key numeric payment chain independent of transport order',()=>{const f=fixture(),p=convert(f);f.runs[0].allocations[0].payments.reverse();assert.deepEqual(convert(f),p)});
 test('original archived vector hash and wire codec',()=>{const v=archivedVector();assert.equal(hash(v.source),v.sourceHash);for(const t of v.transactions){const lines=v.entries.filter(e=>e.transaction_id===t.id).map(e=>({accountId:e.account_id,amountCc:e.amount_cc})).sort((a,b)=>a.accountId<b.accountId?-1:1);assert.equal(JSON.stringify(ledgerLinesV1(lines)),t.lines_json);assert.equal(sha(encodeLedgerIntentV1({businessKey:t.business_key,requestKey:t.request_key,purpose:t.purpose,actorKind:t.actor_kind,actorId:t.actor_id,configVersion:t.config_version,sourceId:t.source_id,generation:t.generation,season:t.season,day:t.day,reversalOf:t.reversal_of,holdId:t.hold_id,lines})),t.request_hash)}});
 const corrupt=[
 ['missing historical source',f=>delete f.runs[0].source],['later mandate closure changes original preimage',f=>f.runs[0].source.mandates[0][5]=28],['wrong source hash',f=>f.runs[0].sourceHash='0'.repeat(64)],['wrong claim amount',f=>f.runs[0].claims[0].dueCc++],['wrong claimant',f=>f.runs[0].claims[0].recipientId='reserve'],['missing run',f=>f.runs.pop()],['duplicate run',f=>f.runs.push(f.runs[0])],['reordered runs',f=>f.runs.reverse()],['missing arrears allocation',f=>f.runs[1].allocations.pop()],['duplicate allocation',f=>f.runs[0].allocations.push(f.runs[0].allocations[0])],['wrong seal',f=>f.runs[0].seal='0'.repeat(64)],['wrong completion',f=>f.runs[0].completed='0'.repeat(64)],['incomplete payment',f=>f.runs[0].allocations[0].payments.pop()],['reversed payment',f=>f.runs[0].allocations[0].payments[0].reversed=true],['wrong original wire hash',f=>f.runs[0].allocations[0].payments[0].transaction.request_hash='0'.repeat(64)],['wrong journal amount',f=>f.runs[0].allocations[0].payments[0].entries[0].amountCc=-3],['wrong journal source',f=>f.runs[0].allocations[0].payments[0].transaction.source_id='other'],['wrong journal generation',f=>f.runs[0].allocations[0].payments[0].transaction.generation='other'],['wrong journal key',f=>f.runs[0].allocations[0].payments[0].transaction.business_key='other'],['wrong wire serialization',f=>f.runs[0].allocations[0].payments[0].transaction.lines_json='[]'],['orphan transaction',f=>f.allPayrollTransactionIds.push('orphan')],['missing transaction inventory',f=>f.allPayrollTransactionIds.pop()],['duplicate transaction inventory',f=>f.allPayrollTransactionIds.push(f.allPayrollTransactionIds[0])]
 ];for(const [name,mutate] of corrupt)test('reject '+name,()=>{const f=fixture();mutate(f);assert.throws(()=>convert(f))});
 function worldFixture(){
  const f=fixture(),expectedPaydays=[{season:1,day:28},{season:1,day:56}];
  const clubs=clubKeys.map(clubKey=>{
   if(clubKey===f.clubKey)return f;
   const runs=expectedPaydays.map(({season,day})=>{const id=['payroll',generation,season,day,clubKey].join(':'),source={contracts:[],mandates:[]},sourceHash=hash(source),seal=hash({sourceHash,allocations:[]}),completed=hash(payrollCompletionV1({runId:id,seal,plannedCc:0,paidCc:0,arrearsCc:0,receipts:[]}));return {id,generation,clubKey,season,day,worldRevision:day,policyVersion:'fixture-policy',source,sourceHash,seal,completed,claims:[],allocations:[]}});
   return {generation,clubKey,runs,allPayrollTransactionIds:[]};
  });
  return {generation,expectedPaydays,clubs,allPayrollTransactionIds:[...f.allPayrollTransactionIds]};
 }
 test('world coverage 320 clubs x 2 paydays, empty clubs get explicit proofs',()=>{const f=worldFixture(),p=convertWorldHistory(f);assert.equal(p.proofs.length,640);assert.equal(p.proofs.filter(x=>JSON.parse(x.proof_json).allocations.length===0).length,638);assert.deepEqual(convertWorldHistory(f),p)});
 test('world rejects absent empty club',()=>{const f=worldFixture();f.clubs.pop();assert.throws(()=>convertWorldHistory(f),/world club coverage/)});
 test('world rejects missing empty run',()=>{const f=worldFixture();f.clubs[0].runs.pop();assert.throws(()=>convertWorldHistory(f),/run coverage/)});
 test('world rejects orphan transaction not assigned to a club',()=>{const f=worldFixture();f.allPayrollTransactionIds.push('unscoped');assert.throws(()=>convertWorldHistory(f),/world transaction coverage/)});
 test('world rejects unordered/duplicate expected paydays',()=>{const f=worldFixture();f.expectedPaydays.reverse();assert.throws(()=>convertWorldHistory(f),/payday coverage/)});
 test('oldest payday priority rejects a rehashed unfair allocation',()=>{const f=fixture(),r=f.runs[1],a=r.allocations.find(a=>a.claimId===f.runs[0].claims[0].id);a.plannedCc=4;r.seal=hash({sourceHash:r.sourceHash,allocations:r.allocations.map(a=>[a.id,a.claimId,a.plannedCc])});assert.throws(()=>convert(f),/allocation priority mismatch/)});
 test('world rejects inconsistent revision at same payday',()=>{const f=worldFixture();f.clubs[1].runs[0].worldRevision++;assert.throws(()=>convertWorldHistory(f),/world payday revision\/policy mismatch/)});
 test('world rejects inconsistent policy at same payday',()=>{const f=worldFixture();f.clubs[1].runs[0].policyVersion='other';assert.throws(()=>convertWorldHistory(f),/world payday revision\/policy mismatch/)});
}
converterTests();

// Production-column review fixture only. No actual archive/sporting or Coach authority.
const ddl=`
CREATE TABLE world_state(id INTEGER PRIMARY KEY,generation TEXT,season_number INT,day INT,phase TEXT,revision INT);
CREATE TABLE player_contract_clock_epochs(generation TEXT,first_tick INT);
CREATE TABLE seasons(season_number INT PRIMARY KEY,generation TEXT,participants_hash TEXT,rules_hash TEXT,snapshot_json TEXT);
CREATE TABLE season_archives(season_number INT,generation TEXT,calendar_hash TEXT,results_hash TEXT,knockout_hash TEXT,archive_hash TEXT,results_count INT,days_count INT,ties_count INT,created_at INT);
CREATE TABLE season_archive_summaries(season_number INT,generation TEXT,archive_hash TEXT,summary_hash TEXT,summary_json TEXT,created_at INT);
CREATE TABLE season_admin_events(season_number INT,event_id TEXT,kind TEXT,scope TEXT,scheduled_day INT,event_order INT,status TEXT,completed_at INT,receipt_hash TEXT);
CREATE TABLE economic_open_holds(id TEXT,account_id TEXT,purpose TEXT,source_id TEXT,config_version TEXT,amount_cc INT,actor_id TEXT,remaining_cc INT);
CREATE TABLE economic_policy_versions(version TEXT PRIMARY KEY,rules_json TEXT);
CREATE TABLE economic_hold_releases(id TEXT,hold_id TEXT,transaction_id TEXT,amount_cc INT);
CREATE TABLE admin_operations(id TEXT,generation TEXT,idempotency_key TEXT,command TEXT,request_hash TEXT,expected_revision INT,resulting_revision INT,outcome_json TEXT);
CREATE TABLE player_signed_contracts(id INT PRIMARY KEY,player_id INT,world_generation TEXT,club_key TEXT,start_tick INT,scheduled_end_tick INT,closed_tick INT,close_reason TEXT,annual_salary_cc INT,clock_signed_order INT DEFAULT 0,clock_start_order INT DEFAULT 0,clock_end_tick INT,clock_end_order INT,clock_end_event_order INT,clock_end_kind TEXT);
CREATE TABLE player_agent_mandates(id INT PRIMARY KEY,player_id INT,world_generation TEXT,account_id TEXT,start_tick INT,end_tick INT,clock_start_order INT DEFAULT 0,clock_end_tick INT,clock_end_order INT,clock_end_event_order INT,clock_end_kind TEXT);
CREATE TABLE player_retirement_seasons(generation TEXT,player_id INT,last_active_season INT);
CREATE TABLE player_contract_promotion_boundaries(contract_id INT,annual_salary_cc INT,effective_season INT);
CREATE TABLE payroll_runs(id TEXT PRIMARY KEY,generation TEXT,season INT,day INT,club_key TEXT,world_revision INT,policy_version TEXT,source_hash TEXT);
CREATE TABLE payroll_claims(id TEXT PRIMARY KEY,run_id TEXT,contract_id INT,mandate_id INT,recipient_id TEXT,from_tick INT,to_tick INT,annual_salary_cc INT,due_cc INT);
CREATE TABLE payroll_allocations(id TEXT PRIMARY KEY,run_id TEXT,claim_id TEXT,planned_cc INT);
CREATE TABLE payroll_run_milestones(run_id TEXT,kind TEXT,digest TEXT,PRIMARY KEY(run_id,kind));
CREATE TABLE payroll_payment_receipts(transaction_id TEXT PRIMARY KEY,allocation_id TEXT);
CREATE TABLE economic_transactions(id TEXT PRIMARY KEY,business_key TEXT,request_key TEXT,request_hash TEXT,purpose TEXT,actor_kind TEXT,actor_id TEXT,config_version TEXT,source_id TEXT,generation TEXT,season INT,day INT,occurred_at INT,reversal_of TEXT,hold_id TEXT,lines_json TEXT);
CREATE TABLE economic_entries(transaction_id TEXT,account_id TEXT,amount_cc INT);
`;
function fixture(){const v=archivedVector(),db=new DatabaseSync(':memory:');db.exec(ddl);const put=(table,row)=>db.prepare('INSERT INTO '+table+' ('+Object.keys(row).join(',')+') VALUES('+Object.keys(row).map(()=>'?').join(',')+')').run(...Object.values(row));
 put('world_state',{id:1,generation:gen,season_number:2,day:0,phase:'preparing',revision:100});
 for(const season_number of [1,2])put('seasons',{season_number,generation:gen,participants_hash:h,rules_hash:h,snapshot_json:'{}'});
 const archiveHash=hash({schemaVersion:1,season:1,generation:gen,calendarHash:h,resultsHash:h,knockoutHash:h,resultsCount:4082,daysCount:56,tiesCount:54});
 put('season_archives',{season_number:1,generation:gen,calendar_hash:h,results_hash:h,knockout_hash:h,archive_hash:archiveHash,results_count:4082,days_count:56,ties_count:54,created_at:1});
 put('season_archive_summaries',{season_number:1,generation:gen,archive_hash:archiveHash,summary_hash:hash({}),summary_json:'{}',created_at:1});
 for(const [event_id,kind] of [['season:archive','archive-season'],['season:close','close-season'],['season:next-prepare','prepare-next-season']])put('season_admin_events',{season_number:1,event_id,kind,scope:'season',scheduled_day:56,event_order:8000,status:'completed',completed_at:1,receipt_hash:event_id==='season:next-prepare'?h:archiveHash});
 const hold=['reward-budget',gen,1,'draft-5'].join(':');put('economic_open_holds',{id:hold,account_id:'reserve',purpose:'REWARD_BUDGET',source_id:hold,config_version:'p1',amount_cc:2400000,actor_id:'reward-settlement-v1',remaining_cc:0});
 put('economic_policy_versions',{version:'p1',rules_json:JSON.stringify({rewardVersion:'draft-5'})});
 const rewardReceipts=[];let priorManifestHash=null;
 for(const day of [28,56]){
  const amount=day===28?676800:1723200,manifestHash=hash(['synthetic-manifest',day]),key=['reward',gen,1,'ENG-1','participation','ENG-1',day].join(':'),id='reward-'+day;
  const lines=[{accountId:'club:ENG-1',amountCc:amount},{accountId:'reserve',amountCc:-amount}],intent={businessKey:key,requestKey:key,purpose:'REWARD',actorKind:'system',actorId:'reward-settlement-v1',configVersion:'p1',sourceId:'reward-manifest:'+manifestHash,generation:gen,season:1,day,reversalOf:null,holdId:hold,lines};
  const request_hash=sha(encodeLedgerIntentV1(intent));
  put('economic_transactions',{id,business_key:key,request_key:key,request_hash,purpose:intent.purpose,actor_kind:intent.actorKind,actor_id:intent.actorId,config_version:'p1',source_id:intent.sourceId,generation:gen,season:1,day,occurred_at:1,reversal_of:null,hold_id:hold,lines_json:JSON.stringify(ledgerLinesV1(lines))});
  for(const l of lines)put('economic_entries',{transaction_id:id,account_id:l.accountId,amount_cc:l.amountCc});
  put('economic_hold_releases',{id:'release-'+day,hold_id:hold,transaction_id:id,amount_cc:amount});
  rewardReceipts.push({id,businessKey:key,requestHash:request_hash});
  // Independent historical wire preimage fixture, not the converter under test.
  const receiptHash=hash({schemaVersion:1,generation:gen,season:1,day,manifestHash,priorManifestHash,holdId:hold,holdRemainingArc:day===28?1723200:0,paidArc:amount,receipts:rewardReceipts});
  put('season_admin_events',{season_number:1,event_id:'rewards:'+day,kind:'settle-rewards',scope:'rewards-'+day,scheduled_day:day,event_order:7000,status:'completed',completed_at:1,receipt_hash:receiptHash});
  const auditId='reward-audit-'+day;put('admin_operations',{id:auditId,generation:gen,idempotency_key:'reward-calendar:1:'+day,command:'complete-reward-calendar-v1',request_hash:hash({generation:gen,season:1,day,manifestHash,receiptHash}),expected_revision:day-1,resulting_revision:day,outcome_json:JSON.stringify({operationId:auditId,receiptHash,world:{generation:gen,seasonNumber:1,day,phase:'active',revision:day}})});
  priorManifestHash=manifestHash;
 }
 put('player_signed_contracts',{id:1,player_id:1,world_generation:gen,club_key:club,start_tick:0,scheduled_end_tick:112,closed_tick:56,close_reason:'retirement',annual_salary_cc:56});
 put('player_agent_mandates',{id:1,player_id:1,world_generation:gen,account_id:'agent',start_tick:0,end_tick:56});
 put('player_retirement_seasons',{generation:gen,player_id:1,last_active_season:1});
 for(const c of clubKeys)for(const day of [28,56]){
  const id=['payroll',gen,1,day,c].join(':'),source=c===club?v.source:{contracts:[],mandates:[]},source_hash=c===club?v.sourceHash:hash(source),rows=[],receipts=[];
  put('payroll_runs',{id,generation:gen,season:1,day,club_key:c,world_revision:day,policy_version:'p1',source_hash});
  if(c===club){const claimId=['payroll',gen,1,1,day,day-28,day].join(':');put('payroll_claims',{id:claimId,run_id:id,contract_id:1,mandate_id:1,recipient_id:'user:agent',from_tick:day-28,to_tick:day,annual_salary_cc:56,due_cc:28});
   for(const t of v.transactions.filter(t=>t.day===day)){
    const from=v.entries.filter(e=>e.transaction_id===t.id),amount=from.find(e=>e.amount_cc>0).amount_cc;
    const cid=day===56&&amount===8?['payroll',gen,1,1,28,0,28].join(':'):claimId;
    put('payroll_allocations',{id:t.source_id,run_id:id,claim_id:cid,planned_cc:amount});rows.push([t.source_id,cid,amount]);put('economic_transactions',{...t,occurred_at:1});for(const e of from)put('economic_entries',e);put('payroll_payment_receipts',{transaction_id:t.id,allocation_id:t.source_id});receipts.push({id:t.id,business_key:t.business_key,request_hash:t.request_hash,allocation_id:t.source_id});
   }
  }
  rows.sort((a,b)=>a[0]<b[0]?-1:1);receipts.sort((a,b)=>a.business_key<b.business_key?-1:1);const seal=hash({sourceHash:source_hash,allocations:rows}),total=rows.reduce((n,r)=>n+r[2],0),completed=hash(payrollCompletionV1({runId:id,seal,plannedCc:total,paidCc:total,arrearsCc:c===club&&day===28?8:0,receipts}));
  for(const [kind,digest] of [['sealed',seal],['completed',completed]])put('payroll_run_milestones',{run_id:id,kind,digest});
 }return db;
}
function using(fn){const db=fixture();try{return fn(db)}finally{db.close()}}
test('export 640 receipts from actual-name SQL projections, recover retirement original hashes',()=>using(db=>{db.exec('PRAGMA query_only=ON');const a=exportCandidate(db),b=exportCandidate(db);assert.equal(a.proofs.length,640);assert.deepEqual(a,b);assert.equal(a.recovered.filter(r=>r[1]==='seasonal-rewind').length,2);const p=a.proofs.filter(r=>r.run_id.endsWith(':ENG-1')).map(r=>JSON.parse(r.proof_json));assert.equal(p[0].arrearsCc,8);assert.equal(p[1].paidCc,36);assert.equal(p[1].arrearsCc,0);assert.equal(a.authority,'REVIEW_ONLY');assert.equal(a.inventory.transactions.count,3);assert.equal(a.inventory.entries.count,6);assert.equal(a.inventory.receipts.count,3)}));
test('accept exact current source when future closure absent',()=>using(db=>{db.exec('UPDATE player_signed_contracts SET closed_tick=NULL,close_reason=NULL; UPDATE player_agent_mandates SET end_tick=NULL; DELETE FROM player_retirement_seasons');const x=exportCandidate(db);assert.equal(x.recovered.filter(r=>r[1]==='seasonal-rewind').length,0)}));
test('refuse nested transaction without rolling back caller state',()=>using(db=>{db.exec('BEGIN');assert.throws(()=>exportCandidate(db),/idle local SQLite/);assert.equal(db.isTransaction,true);db.exec('ROLLBACK')}));
const corrupt=[
 ['unsafe world day',"UPDATE world_state SET day=1,phase='active'",/unsafe boundary/],
 ['existing epoch',"INSERT INTO player_contract_clock_epochs VALUES('"+gen+"',0)",/epoch already exists/],
 ['missing season',"DELETE FROM seasons WHERE season_number=1",/season coverage/],
 ['missing archive',"DELETE FROM season_archives",/archive coverage/],
 ['tampered summary',"UPDATE season_archive_summaries SET summary_json='[1]'",/summary digest/],
 ['missing close',"DELETE FROM season_admin_events WHERE event_id='season:close'",/terminal evidence/],
 ['missing reward',"DELETE FROM season_admin_events WHERE event_id='rewards:28'",/enrollment coverage/],
 ['unsettled hold',"UPDATE economic_open_holds SET remaining_cc=1",/reward hold anchor/],
 ['missing empty club run',"DELETE FROM payroll_runs WHERE club_key='IT-40' AND day=28",/orphan domain evidence/],
 ['missing empty club run plus milestones',"DELETE FROM payroll_run_milestones WHERE run_id LIKE '%:28:IT-40'; DELETE FROM payroll_runs WHERE club_key='IT-40' AND day=28",/run coverage/],
 ['ordinary closure not rewound',"UPDATE player_signed_contracts SET close_reason='release'",/unrecoverable original source/],
 ['missing retirement proof',"DELETE FROM player_retirement_seasons",/unrecoverable original source/],
 ['incorrect retirement tick',"UPDATE player_retirement_seasons SET last_active_season=0",/retirement scope/],
 ['incomplete milestone',"DELETE FROM payroll_run_milestones WHERE kind='completed' AND run_id LIKE '%:ENG-1'",/incomplete run/],
 ['source hash altered',"UPDATE payroll_runs SET source_hash='bad' WHERE club_key='ENG-1'",/unrecoverable original source/],
 ['cross generation mandate',"UPDATE player_agent_mandates SET world_generation='other'",/cross-generation/],
 ['ordered metadata',"UPDATE player_signed_contracts SET clock_signed_order=1",/ordered or cross-generation/],
 ['orphan claim',"UPDATE payroll_claims SET run_id='missing' WHERE from_tick=0",/orphan domain evidence/],
 ['orphan receipt',"UPDATE payroll_payment_receipts SET allocation_id='missing'",/orphan receipt/],
 ['missing ledger line',"DELETE FROM economic_entries WHERE amount_cc=-20",/journal lines/],
 ['reversal',"INSERT INTO economic_transactions(id,reversal_of) SELECT 'rev',id FROM economic_transactions WHERE purpose='PAYROLL_HUMAN' LIMIT 1",/journal scope/],
 ['orphan posting',"INSERT INTO economic_transactions(id,purpose,generation) SELECT 'orphan',purpose,generation FROM economic_transactions WHERE purpose='PAYROLL_HUMAN' LIMIT 1",/world transaction coverage/],
 ['wrong run revision',"UPDATE payroll_runs SET world_revision=99 WHERE club_key='ENG-1' AND day=28",/world payday revision\/policy mismatch/],
 ['wrong original journal hash',"UPDATE economic_transactions SET request_hash='bad' WHERE purpose='PAYROLL_HUMAN'",/journal hash/],
 ['wrong original recipient',"UPDATE payroll_claims SET recipient_id='reserve' WHERE from_tick=0",/claim mismatch/],
];for(const [name,sql,pattern] of corrupt)test('reject '+name,()=>using(db=>{db.exec(sql);assert.throws(()=>exportCandidate(db),pattern);assert.equal(db.isTransaction,false)}));
test('snapshot fingerprint detects source metadata change without changing converted payroll',()=>using(db=>{const a=exportCandidate(db);db.exec("UPDATE seasons SET snapshot_json='[]' WHERE season_number=2");const b=exportCandidate(db);assert.equal(a.manifestDigest,b.manifestDigest);assert.notEqual(a.inventoryDigest,b.inventoryDigest)}));
for(const [name,sql,pattern] of [
 ['archive outer digest',"UPDATE season_archives SET calendar_hash='"+h.replaceAll('a','b')+"'",/archive outer digest/],
 ['unknown reward policy',"UPDATE economic_policy_versions SET rules_json='{}'",/reward policy unavailable/],
 ['missing reward audit',"DELETE FROM admin_operations WHERE idempotency_key='reward-calendar:1:28'",/reward audit coverage/],
 ['reward audit tamper',"UPDATE admin_operations SET outcome_json='{}'",/reward audit digest/],
 ['reward completion hash tamper',"UPDATE season_admin_events SET receipt_hash='"+h+"' WHERE event_id='rewards:28'",/reward completion digest/],
 ['reward release tamper',"UPDATE economic_hold_releases SET amount_cc=amount_cc-1",/reward release amount/],
 ['reward original request hash tamper',"UPDATE economic_transactions SET request_hash='"+h+"' WHERE purpose='REWARD'",/reward journal hash/],
 ['reward reversal',"INSERT INTO economic_transactions(id,reversal_of) VALUES('reward-reversal','reward-28')",/reward reversal or release coverage/],
 ['reward recipient entry altered',"UPDATE economic_entries SET account_id='club:IT-1' WHERE transaction_id='reward-28' AND amount_cc>0",/reward journal lines/],
 ['payroll before reward completion',"UPDATE payroll_runs SET world_revision=27 WHERE day=28",/payroll reward revision or policy/],
])test('reject '+name,()=>using(db=>{db.exec(sql);assert.throws(()=>exportCandidate(db),pattern)}));
for(const [name,sql,pattern] of [
 ['foreign reward hold',"UPDATE economic_open_holds SET id='reward-budget:other:1:draft-5',source_id='reward-budget:other:1:draft-5'",/reward hold scope/],
 ['orphan reward release',"INSERT INTO economic_hold_releases VALUES('orphan','reward-budget:unknown:1:draft-5','reward-28',1)",/orphan reward release/],
 ['unexpected calendar scope',"UPDATE season_admin_events SET season_number=3 WHERE event_id='season:close'",/calendar scope/],
])test('reject '+name,()=>using(db=>{db.exec(sql);assert.throws(()=>exportCandidate(db),pattern)}));
