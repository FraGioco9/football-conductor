/** PC-F1 I5.4 structural receipt preparation. Unwired, HOLD-compatible.
 * No session, negotiation, payment, policy or affordability authority.
 * Caller MUST authenticate both sides and certify the command/consent and
 * funding before using this adapter. Existing HOLD prevents execution.
 * Future approved SQL owns all fact writes inside the operation INSERT;
 * these statements add exact postconditions, not a second fact writer.
 */
import type {Database,Statement} from './database.ts';
import {abortUnless} from './atomic-guard.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import {prepareOrderedOperationAdmission,type OrdinaryClockKind} from './ordered-contract-operation-fence.ts';
const invalid=(why='invalid')=>{throw Error('ordered_structural_plan_'+why)};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const limit=1_000_000_000_000;
const hex=/^[0-9a-f]{64}$/;
const club=/^(IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
const text=(x:unknown,max:number):x is string=>typeof x==='string'&&x.length>=1&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
type Signing=Readonly<{clubKey:string;durationSeasons:number;annualSalaryCc:number;minimumCc:number;referenceCc:number;maximumCc:number;policyVersion:string;aiDemandCc:number|null}>;
type Action=Readonly<{kind:'free_agent_sign'|'renewal'|'transfer'|'precontract_sign';terms:Signing}>|Readonly<{kind:'mutual_release'|'precontract_dissolve'}>|Readonly<{kind:'mandate_acquire'|'mandate_transfer';accountId:string}>;
export type StructuralRequest=Readonly<{generation:string;playerId:number;operationKey:string;consentDigest:string;action:Action}>;
type Admission=Awaited<ReturnType<typeof prepareOrderedOperationAdmission>>;
type Fresh=Extract<Admission,{kind:'fresh'}>;
type TermMeta={id:number;scheduled_end_tick:number;clock_end_kind:string|null;clock_end_event_order:number|null;clock_end_tick:number|null;clock_end_order:number|null;closed_tick:number|null;close_reason:string|null;origin_kind:string|null};
type TermTuple=[number,string,number,number,number,number,number,number,number,number,string,number|null,number|null];
type Closure={id:number;tick:number;order:number;kind:'renewal'|'release'|'transfer'|'future_dissolution';storage:'primary'|'override'};
type MandateClosure={id:number;tick:number;order:number;kind:'transfer'};
export type StructuralReceipt={schema:'contract-facts-v2';generation:string;playerId:number;kind:OrdinaryClockKind;operationOrder:number;observedTick:number;worldRevision:number;consentDigest:string;oldContractId:number|null;oldMandateId:number|null;termClosure:Closure|null;mandateClosure:MandateClosure|null;newTerm:TermTuple|null;newMandate:[number,string,number]|null;signingKey:string|null;acquisitionKey:string|null};
export function normalizeOrderedStructuralRequest(input:StructuralRequest):StructuralRequest{
 if(!input||!text(input.generation,36)||input.generation.length!==36||!int(input.playerId,1)||!text(input.operationKey,240)||!hex.test(input.consentDigest)||!input.action)return invalid();
 const a=input.action;let action:Action;
 switch(a.kind){
  case 'free_agent_sign':case 'renewal':case 'transfer':case 'precontract_sign':{
   const t=a.terms;
   if(!t||!text(t.clubKey,6)||!club.test(t.clubKey)||!int(t.durationSeasons,1,3)||!int(t.minimumCc,1,limit)||!int(t.referenceCc,t.minimumCc,limit)||!int(t.maximumCc,t.referenceCc,limit)||!int(t.annualSalaryCc,t.minimumCc,t.maximumCc)||!text(t.policyVersion,100)||!(t.aiDemandCc===null||int(t.aiDemandCc,1,limit)&&t.aiDemandCc===t.annualSalaryCc))return invalid('quote');
   // Unknown policy versions require the future policy authority; do not
   // invent a version or use v1 to encode the 80/100% AI-President rules.
   if(t.policyVersion!=='contract-draft-v1'||![20,40].includes(t.minimumCc)||t.maximumCc!==2*t.referenceCc||(t.aiDemandCc!==null&&t.aiDemandCc!==Math.ceil(5*t.referenceCc/4)))return invalid('quote_policy_hold');
   action={kind:a.kind,terms:{clubKey:t.clubKey,durationSeasons:t.durationSeasons,annualSalaryCc:t.annualSalaryCc,minimumCc:t.minimumCc,referenceCc:t.referenceCc,maximumCc:t.maximumCc,policyVersion:t.policyVersion,aiDemandCc:t.aiDemandCc}};break;
  }
  case 'mutual_release':case 'precontract_dissolve':action={kind:a.kind};break;
  case 'mandate_acquire':case 'mandate_transfer':if(!text(a.accountId,240))return invalid('account');action={kind:a.kind,accountId:a.accountId};break;
  default:return invalid();
 }
 return {generation:input.generation,playerId:input.playerId,operationKey:input.operationKey,consentDigest:input.consentDigest,action};
}
const termSql=`SELECT c.id,c.scheduled_end_tick,c.clock_end_kind,c.clock_end_event_order,c.clock_end_tick,c.clock_end_order,c.closed_tick,c.close_reason,o.kind AS origin_kind
 FROM player_signed_contracts c LEFT JOIN player_contract_clock_operations o ON o.generation=c.world_generation AND o.operation_order=c.clock_signed_order
 WHERE c.id=? AND c.player_id=? AND c.world_generation=?`;
async function termMeta(db:Database,a:Fresh,id:number){
 const m=await db.prepare(termSql).bind(id,a.identity.playerId,a.world.generation).first<TermMeta>();
 if(!m||m.id!==id||!int(m.scheduled_end_tick,1)||m.closed_tick!==null||m.close_reason!==null)return invalid('term_source');
 // The admission snapshot guard already pins these bytes along with every
 // other scoped term, including existing override and receipt anchors.
 return m;
}
async function plan(db:Database,a:Fresh,request:StructuralRequest){
 const {current,future,mandate}=a.evidence,{action,playerId,generation,consentDigest}=request;
 const tick=a.observedTick,order=a.operationOrder,kind=action.kind,day=a.world.day;
 const result:StructuralReceipt={schema:'contract-facts-v2',generation,playerId,kind,operationOrder:order,observedTick:tick,worldRevision:a.world.revision,consentDigest,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:null,newMandate:null,signingKey:null,acquisitionKey:null};
 const extra:Statement[]=[];
 const close=(m:TermMeta,kind:Closure['kind'],endTick:number,endOrder:number)=>{
  const override=m.clock_end_kind==='renewal'&&(kind==='release'||kind==='transfer');
  if(m.clock_end_kind!==null&&!override)return invalid('closed_term');
  if(override&&(!int(m.clock_end_tick)||!int(m.clock_end_event_order,1)||m.clock_end_event_order>=order||endTick>=m.clock_end_tick))return invalid('override');
  result.oldContractId=m.id;result.termClosure={id:m.id,tick:endTick,order:endOrder,kind,storage:override?'override':'primary'};
 };
 // A disabled human is not AI. Commercial authority still has to verify
 // authenticated consents and all active-club/mandate conditions.
 if(mandate&&!a.evidence.accountEligibleNow)return invalid('agent_unavailable');
 if(action.kind==='mandate_acquire'||action.kind==='mandate_transfer'){
  if((action.kind==='mandate_acquire')!==!mandate||mandate?.accountId===action.accountId)return invalid('mandate_scope');
  const accountSql="SELECT 1 FROM player_accounts WHERE id=? AND status='active' AND email_verified_at IS NOT NULL";
  if(!await db.prepare(accountSql).bind(action.accountId).first())return invalid('account');
  extra.push(abortUnless(db,accountSql,[action.accountId]));
  if(mandate){result.oldMandateId=mandate.id;result.mandateClosure={id:mandate.id,tick,order,kind:'transfer'}}
  result.newMandate=[playerId,action.accountId,tick];result.acquisitionKey='pc-clock:'+generation+':'+order+':mandate';
 }else if(action.kind==='mutual_release'){
  if(!current)return invalid('no_current');
  close(await termMeta(db,a,current.id),'release',tick,order);
 }else if(action.kind==='precontract_dissolve'){
  if(!future)return invalid('no_future');
  const m=await termMeta(db,a,future.id);
  if(m.origin_kind!=='precontract_sign')return invalid('future_renewal_dissolution_hold');
  close(m,'future_dissolution',tick,order);
 }else if('terms' in action){
  const t=action.terms;
  if(future)return invalid('binding_future');
  if((mandate===null)!==(t.aiDemandCc!==null))return invalid('quote_representation');
  let start=tick+1,startOrder=0;
  if(action.kind==='free_agent_sign'||action.kind==='renewal'){
   // PC-16 duration at D56 and PC-31 AI renewal need explicit decision.
   if(day===56)return invalid('season_boundary_hold');
  }
  if(action.kind==='free_agent_sign'){
   if(current)return invalid('not_free_agent');
  }else if(action.kind==='renewal'){
   if(!current||current.clubKey!==t.clubKey)return invalid('renewal_club');
   const m=await termMeta(db,a,current.id),end=(Math.floor(start/56)+t.durationSeasons)*56;
   if(end<=m.scheduled_end_tick)return invalid('renewal_not_extending');
   close(m,'renewal',start,0);
  }else if(action.kind==='transfer'){
   if(!current||current.clubKey===t.clubKey||!(day<=12||day>=32&&day<=34))return invalid('transfer_scope');
   start=tick;startOrder=order;close(await termMeta(db,a,current.id),'transfer',tick,order);
  }else{
   if(!current||current.clubKey===t.clubKey||day<32)return invalid('precontract_scope');
   const m=await termMeta(db,a,current.id);
   if(m.scheduled_end_tick!==a.world.season*56||current.end.tick!==m.scheduled_end_tick||current.end.order!==0||m.clock_end_kind!==null)return invalid('precontract_expiry');
   start=m.scheduled_end_tick;
  }
  const end=(Math.floor(start/56)+t.durationSeasons)*56;
  if(!int(start)||!int(end,start+1))return invalid('coordinate');
  result.newTerm=[playerId,t.clubKey,start,startOrder,t.durationSeasons,end,t.annualSalaryCc,t.minimumCc,t.referenceCc,t.maximumCc,t.policyVersion,mandate?.id??null,t.aiDemandCc];
  result.signingKey='pc-clock:'+generation+':'+order+':term';
 }else return invalid();
 return {result,extra};
}
// A digest alone does not prove that the correct kind produced its required
// facts. Check the versioned payload and binding before constructing guards.
function validateReceipt(r:StructuralReceipt,q:StructuralRequest){
 const action=q.action,k=action.kind,o=r.operationOrder,tick=r.observedTick,t=r.newTerm,m=r.newMandate,c=r.termClosure,mc=r.mandateClosure;
 const signs='terms' in action,closes=['renewal','transfer','mutual_release','precontract_dissolve'].includes(k),mandates='accountId' in action;
 const keys=['schema','generation','playerId','kind','operationOrder','observedTick','worldRevision','consentDigest','oldContractId','oldMandateId','termClosure','mandateClosure','newTerm','newMandate','signingKey','acquisitionKey'];
 if(Object.keys(r).length!==keys.length||keys.some(key=>!Object.hasOwn(r,key))||
  (signs&&!Array.isArray(t))||(mandates&&!Array.isArray(m))||
  (closes&&(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).sort().join(',')!=='id,kind,order,storage,tick'))||
  (k==='mandate_transfer'&&(!mc||typeof mc!=='object'||Array.isArray(mc)||Object.keys(mc).sort().join(',')!=='id,kind,order,tick')))return invalid('receipt_shape');
 if(r.schema!=='contract-facts-v2'||r.generation!==q.generation||r.playerId!==q.playerId||r.kind!==k||r.consentDigest!==q.consentDigest||!int(o,1)||!int(tick)||!int(r.worldRevision)||
  (t!==null)!==signs||(c!==null)!==closes||(m!==null)!==mandates||(mc!==null)!==(k==='mandate_transfer')||
  r.oldContractId!==(c?.id??null)||r.oldMandateId!==(mc?.id??null)||r.signingKey!==(signs?'pc-clock:'+r.generation+':'+o+':term':null)||r.acquisitionKey!==(mandates?'pc-clock:'+r.generation+':'+o+':mandate':null))return invalid('receipt_shape');
 if(c){const expected=k==='renewal'?'renewal':k==='transfer'?'transfer':k==='mutual_release'?'release':'future_dissolution';
  if(!int(c.id,1)||c.kind!==expected||c.tick!==(k==='renewal'?tick+1:tick)||c.order!==(k==='renewal'?0:o)||!['primary','override'].includes(c.storage)||(c.storage==='override'&&k!=='transfer'&&k!=='mutual_release'))return invalid('receipt_closure');}
 if(mc&&(!int(mc.id,1)||mc.tick!==tick||mc.order!==o||mc.kind!=='transfer'))return invalid('receipt_mandate_closure');
 if(t&&'terms' in action){const a=action.terms;
  if(!Array.isArray(t)||t.length!==13||t[0]!==q.playerId||t[1]!==a.clubKey||!int(t[2])||t[2]!==(k==='transfer'?tick:k==='precontract_sign'?(Math.floor(tick/56)+1)*56:tick+1)||t[3]!==(k==='transfer'?o:0)||t[4]!==a.durationSeasons||t[5]!==((Math.floor(t[2]/56)+t[4])*56)||!int(t[5],t[2]+1)||t[6]!==a.annualSalaryCc||t[7]!==a.minimumCc||t[8]!==a.referenceCc||t[9]!==a.maximumCc||t[10]!==a.policyVersion||t[12]!==a.aiDemandCc||!(a.aiDemandCc===null?int(t[11],1):t[11]===null))return invalid('receipt_term');}
 if(m&&'accountId' in action&&(!Array.isArray(m)||m.length!==3||m[0]!==q.playerId||m[1]!==action.accountId||m[2]!==tick))return invalid('receipt_mandate');
}
/** Independent exact fact postcondition for the future INSERT-owned trigger.
 * A structurally completed operation must create exactly these facts, not
 * merely a completion marker. Later clock closures do not erase originals.
 * No wholesale snapshot/ledger certification or authority is implied.
 */
function factGuards(db:Database,r:StructuralReceipt,recordedAtMs:number):Statement[]{
 const g=r.generation,o=r.operationOrder,p=r.playerId,tc=r.termClosure,mc=r.mandateClosure,t=r.newTerm,m=r.newMandate;
 const counts=[['player_signed_contracts','world_generation','clock_signed_order',t?1:0],['player_signed_contracts','world_generation','clock_end_event_order',tc?.storage==='primary'?1:0],['player_contract_clock_renewal_overrides','generation','event_order',tc?.storage==='override'?1:0],['player_agent_mandates','world_generation','clock_start_order',m?1:0],['player_agent_mandates','world_generation','clock_end_event_order',mc?1:0]] as const;
 const guards=counts.map(([table,gen,col,n])=>abortUnless(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM ${table} WHERE ${gen}=? AND ${col}=?)=?`,[g,o,n]));
 guards.push(abortUnless(db,`SELECT 1 FROM pc_clock_fact_completions c JOIN pc_clock_fact_obligations b USING(generation,operation_order) WHERE c.generation=? AND c.operation_order=?`,[g,o]));
 if(t)guards.push(abortUnless(db,`SELECT 1 FROM player_signed_contracts WHERE world_generation=? AND clock_signed_order=? AND signed_at_ms=? AND signing_key=? AND player_id=? AND club_key=? AND start_tick=? AND clock_start_order=? AND duration_seasons=? AND scheduled_end_tick=? AND annual_salary_cc=? AND minimum_cc=? AND reference_cc=? AND maximum_cc=? AND policy_version=? AND signed_mandate_id IS ? AND ai_demand_cc IS ? AND closed_tick IS NULL AND close_reason IS NULL`,[g,o,recordedAtMs,r.signingKey,...t]));
 if(tc){
  guards.push(abortUnless(db,tc.storage==='primary'?`SELECT 1 FROM player_signed_contracts WHERE id=? AND player_id=? AND world_generation=? AND clock_end_tick=? AND clock_end_order=? AND clock_end_event_order=? AND clock_end_kind=? AND closed_tick IS NULL AND close_reason IS NULL`:`SELECT 1 FROM player_contract_clock_renewal_overrides x JOIN player_signed_contracts c ON c.id=x.contract_id WHERE c.id=? AND c.player_id=? AND c.world_generation=? AND x.end_tick=? AND x.end_order=? AND x.event_order=? AND x.kind=? AND x.generation=c.world_generation AND c.clock_end_kind='renewal'`,[tc.id,p,g,tc.tick,tc.order,o,tc.kind]));
 }
 if(m)guards.push(abortUnless(db,`SELECT 1 FROM player_agent_mandates WHERE world_generation=? AND clock_start_order=? AND acquired_at_ms=? AND acquisition_key=? AND player_id=? AND account_id=? AND start_tick=? AND end_tick IS NULL`,[g,o,recordedAtMs,r.acquisitionKey,...m]));
 if(mc)guards.push(abortUnless(db,`SELECT 1 FROM player_agent_mandates WHERE id=? AND player_id=? AND world_generation=? AND clock_end_tick=? AND clock_end_order=? AND clock_end_event_order=? AND clock_end_kind='transfer' AND end_tick IS NULL`,[mc.id,p,g,mc.tick,mc.order,o]));
 return guards;
}
/** Build a candidate batch, never execute it. Live caller must include its
 * authority and finance guards and the exact approved activation triggers.
 * A failed receipt/fact postcondition must roll back the entire batch.
 */
export async function prepareOrderedStructuralWriteCandidate(db:Database,input:StructuralRequest,recordedAtMs:number){
 const request=normalizeOrderedStructuralRequest(input);
 if(!int(recordedAtMs,1))return invalid('time');
 const requestHash=await canonicalHash(['contract-structural-request-v2',request]);
 const a=await prepareOrderedOperationAdmission(db,{generation:request.generation,playerId:request.playerId,operationKey:request.operationKey,requestHash,kind:request.action.kind});
 if(a.kind==='replay'){
  // Do not turn old unversioned receipts into a structural authority proof.
  const r=a.result as StructuralReceipt;
  if(r.schema!=='contract-facts-v2'||r.generation!==request.generation||r.playerId!==request.playerId||r.kind!==request.action.kind||r.operationOrder!==a.receipt.operation_order||r.observedTick!==a.receipt.observed_tick||r.worldRevision!==a.receipt.world_revision||r.consentDigest!==request.consentDigest)return invalid('replay_scope');
  validateReceipt(r,request);
  return {kind:'replay' as const,result:r,statements:[...a.guards,...factGuards(db,r,a.receipt.recorded_at_ms)]};
 }
 const {result,extra}=await plan(db,a,request);
 return prepareOrderedStructuralReceiptBatch(db,request,result,recordedAtMs,[...a.guards,...extra]);
}

/** Internal structural serialization only. The caller must independently
 * supply the complete admission and business guards. This is not permission
 * to construct arbitrary receipts or execute an unreviewed live writer. */
export async function prepareOrderedStructuralReceiptBatch(db:Database,input:StructuralRequest,result:StructuralReceipt,recordedAtMs:number,guards:readonly Statement[]){
 const request=normalizeOrderedStructuralRequest(input);
 if(!int(recordedAtMs,1))return invalid('time');
 const requestHash=await canonicalHash(['contract-structural-request-v2',request]);
 validateReceipt(result,request);
 const resultJson=JSON.stringify(result),resultDigest=await canonicalHash(result);
 const insert=db.prepare('INSERT INTO player_contract_clock_operations(generation,operation_order,operation_key,request_hash,observed_tick,world_revision,recorded_at_ms,kind,result_json,result_digest) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(request.generation,result.operationOrder,request.operationKey,requestHash,result.observedTick,result.worldRevision,recordedAtMs,request.action.kind,resultJson,resultDigest);
 const receiptGuard=abortUnless(db,'SELECT 1 FROM player_contract_clock_operations WHERE generation=? AND operation_order=? AND operation_key=? AND request_hash=? AND observed_tick=? AND world_revision=? AND recorded_at_ms=? AND kind=? AND result_json=? AND result_digest=?',[request.generation,result.operationOrder,request.operationKey,requestHash,result.observedTick,result.worldRevision,recordedAtMs,request.action.kind,resultJson,resultDigest]);
 return {kind:'fresh' as const,result,requestHash,resultDigest,statements:[...guards,insert,receiptGuard,...factGuards(db,result,recordedAtMs)]};
}

/** REVIEW ONLY: reconstruct the immutable ordinary v2 request and verify
 * exact receipt/fact binding without requiring the original HTTP command.
 * Caller must execute all guards together with the consuming snapshot.
 * This is not authorization, full epoch-prefix certification, or a writer.
 */
export async function prepareOrderedV2ReceiptEvidence(db:Database,generation:string,operationOrder:number){
 if(!text(generation,36)||generation.length!==36||!int(operationOrder,1))return invalid('historical_scope');
 const sql='SELECT * FROM player_contract_clock_operations WHERE generation=? AND operation_order=?';
 const row=await db.prepare(sql).bind(generation,operationOrder).first<{generation:string;operation_order:number;operation_key:string;request_hash:string;observed_tick:number;world_revision:number;recorded_at_ms:number;kind:string;result_json:string;result_digest:string}>();
 if(!row||row.generation!==generation||row.operation_order!==operationOrder||!int(row.observed_tick)||!int(row.world_revision)||!int(row.recorded_at_ms,1)||!hex.test(row.request_hash)||!hex.test(row.result_digest)||typeof row.result_json!=='string')return invalid('historical_operation');
 let r:StructuralReceipt;
 try{r=JSON.parse(row.result_json)}catch{return invalid('historical_json')}
 if(!r||r.schema!=='contract-facts-v2'||r.generation!==generation||r.operationOrder!==operationOrder||r.kind!==row.kind||r.observedTick!==row.observed_tick||r.worldRevision!==row.world_revision||!int(r.playerId,1)||!hex.test(r.consentDigest)||await canonicalHash(r)!==row.result_digest)return invalid('historical_binding');
 let action:Action;
 switch(r.kind){
  case 'free_agent_sign':case 'renewal':case 'transfer':case 'precontract_sign':{
   const t=r.newTerm;
   if(!Array.isArray(t)||t.length!==13)return invalid('historical_signing');
   action={kind:r.kind,terms:{clubKey:t[1],durationSeasons:t[4],annualSalaryCc:t[6],minimumCc:t[7],referenceCc:t[8],maximumCc:t[9],policyVersion:t[10],aiDemandCc:t[12]}};break;
  }
  case 'mutual_release':case 'precontract_dissolve':action={kind:r.kind};break;
  case 'mandate_acquire':case 'mandate_transfer':{
   if(!Array.isArray(r.newMandate)||r.newMandate.length!==3)return invalid('historical_mandate');
   action={kind:r.kind,accountId:r.newMandate[1]};break;
  }
  default:return invalid('historical_kind');
 }
 const request=normalizeOrderedStructuralRequest({generation,playerId:r.playerId,operationKey:row.operation_key,consentDigest:r.consentDigest,action});
 if(await canonicalHash(['contract-structural-request-v2',request])!==row.request_hash)return invalid('historical_request');
 validateReceipt(r,request);
 const guards=[abortUnless(db,'SELECT 1 FROM ('+sql+') WHERE operation_key=? AND request_hash=? AND kind=? AND observed_tick=? AND world_revision=? AND recorded_at_ms=? AND result_json=? AND result_digest=?',[generation,operationOrder,row.operation_key,row.request_hash,row.kind,row.observed_tick,row.world_revision,row.recorded_at_ms,row.result_json,row.result_digest]),
  ...factGuards(db,r,row.recorded_at_ms),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM pc_contract_term_events WHERE generation=? AND operation_order=?)',[generation,operationOrder])];
 let successorContractId:number|null=null;
 if(r.newTerm){
  const found=await db.prepare('SELECT id FROM player_signed_contracts WHERE world_generation=? AND clock_signed_order=? AND player_id=? AND signing_key=?').bind(generation,operationOrder,r.playerId,r.signingKey).first<{id:number}>();
  if(!found||!int(found.id,1))return invalid('historical_successor');
  successorContractId=found.id;
  guards.push(abortUnless(db,'SELECT 1 FROM player_signed_contracts WHERE id=? AND world_generation=? AND clock_signed_order=? AND player_id=? AND signing_key=?',[found.id,generation,operationOrder,r.playerId,r.signingKey]));
 }
 let acquiredMandateId:number|null=null;
 if(r.newMandate){
  const found=await db.prepare('SELECT id FROM player_agent_mandates WHERE world_generation=? AND clock_start_order=? AND player_id=? AND acquisition_key=?').bind(generation,operationOrder,r.playerId,r.acquisitionKey).first<{id:number}>();
  if(!found||!int(found.id,1))return invalid('historical_acquisition');
  acquiredMandateId=found.id;
  guards.push(abortUnless(db,'SELECT 1 FROM player_agent_mandates WHERE id=? AND world_generation=? AND clock_start_order=? AND player_id=? AND acquisition_key=?',[found.id,generation,operationOrder,r.playerId,r.acquisitionKey]));
 }
 return {receipt:r,successorContractId,acquiredMandateId,guards};
}
