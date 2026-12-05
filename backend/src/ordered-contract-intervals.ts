/** PC-F1 ordered-clock interval core. Pure, private and deliberately unwired.
 * Callers must certify the epoch, operation prefix and complete scoped facts
 * in one DB snapshot. No authority, account eligibility, payroll or writes.
 * Never use for pre-epoch history; those receipts require verified conversion.
 */
type Point = Readonly<{tick:number;order:number}>;
type Scope = Readonly<{generation:string;playerId:number;firstTick:number;point:Point;watermark:number}>;
type Fact = Readonly<{id:number;playerId:number;generation:string;start:Point;signedOrder:number;legacyEndTick:number|null;end:Closure|null}>;
type Closure = Readonly<{at:Point;eventOrder:number;kind:string}>;
export type OrderedTerm = Fact & Readonly<{clubKey:string;scheduledEndTick:number;override:Closure|null}>;
export type OrderedMandate = Fact & Readonly<{accountId:string}>;
const invalid=():never=>{throw new Error('invalid_ordered_contract_evidence')};
const whole=(x:number,min=0)=>Number.isSafeInteger(x)&&x>=min;
const cmp=(a:Point,b:Point)=>a.tick===b.tick?(a.order===b.order?0:a.order<b.order?-1:1):a.tick<b.tick?-1:1;
const validPoint=(p:Point)=>whole(p.tick)&&whole(p.order);
const at=(tick:number):Point=>({tick,order:0});
function validateScope(s:Scope){
 if(typeof s.generation!=='string'||s.generation.length!==36||!whole(s.playerId,1)||!whole(s.firstTick)||s.firstTick%56!==0||!validPoint(s.point)||s.point.tick<s.firstTick||!whole(s.watermark)||s.point.order>s.watermark)invalid();
}
function validateFact(s:Scope,f:Fact){
 if(!whole(f.id,1)||f.playerId!==s.playerId||f.generation!==s.generation||!validPoint(f.start)||!whole(f.signedOrder)||!(f.start.order===0||f.start.order===f.signedOrder)||
  (f.signedOrder>0&&f.start.tick<s.firstTick)||
  (f.legacyEndTick!==null&&(!whole(f.legacyEndTick)||cmp(at(f.legacyEndTick),f.start)<0||f.signedOrder!==0||f.end!==null)))invalid();
}
function validateClosure(s:Scope,f:Fact,c:Closure){
 if(!validPoint(c.at)||c.at.tick<s.firstTick||!whole(c.eventOrder,1)||c.eventOrder<f.signedOrder||!(c.at.order===0||c.at.order===c.eventOrder))invalid();
}
function termEnd(s:Scope,t:OrderedTerm):Point{
 validateFact(s,t);
 if(typeof t.clubKey!=='string'||!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(t.clubKey)||!whole(t.scheduledEndTick,1)||t.scheduledEndTick%56!==0||t.scheduledEndTick<=t.start.tick||
  (t.legacyEndTick!==null&&t.legacyEndTick>t.scheduledEndTick))invalid();
 const scheduled=at(t.scheduledEndTick);
 if(t.end){
  const c=t.end;validateClosure(s,t,c);
  const cancel=c.kind==='future_dissolution'||c.kind==='future_retirement';
  if(!['expiry','release','transfer','retirement','renewal','future_dissolution','future_retirement'].includes(c.kind)||cmp(c.at,scheduled)>0||
   (cancel?(cmp(c.at,t.start)>0||(c.kind==='future_dissolution'&&(cmp(c.at,t.start)===0||t.signedOrder===0))):cmp(c.at,t.start)<0)||
   (c.kind==='expiry'&&cmp(c.at,scheduled)!==0)||
   (['release','transfer','future_dissolution'].includes(c.kind)?c.at.order!==c.eventOrder:c.at.order!==0))invalid();
 }
 if(t.override){
  const c=t.override,old=t.end;validateClosure(s,t,c);
  if(!old||old.kind!=='renewal'||!['release','transfer','retirement'].includes(c.kind)||c.eventOrder<=old.eventOrder||cmp(c.at,t.start)<0||cmp(c.at,old.at)>0||
   (c.kind!=='retirement'&&cmp(c.at,old.at)===0)||
   (c.kind==='retirement'?c.at.order!==0:c.at.order!==c.eventOrder))invalid();
 }
 if(t.override&&t.override.eventOrder<=s.watermark)return t.override.at;
 if(t.end&&t.end.eventOrder<=s.watermark)return t.end.at;
 return t.legacyEndTick===null?scheduled:at(t.legacyEndTick);
}
function mandateEnd(s:Scope,m:OrderedMandate):Point|null{
 validateFact(s,m);
 if(typeof m.accountId!=='string'||!m.accountId||m.start.order!==m.signedOrder)invalid();
 if(m.end){
  validateClosure(s,m,m.end);
  if(!['transfer','retirement'].includes(m.end.kind)||m.end.eventOrder<=m.signedOrder||cmp(m.end.at,m.start)<0||(m.end.kind==='retirement'?m.end.at.order!==0:m.end.at.order!==m.end.eventOrder))invalid();
 }
 if(m.end&&m.end.eventOrder<=s.watermark)return m.end.at;
 return m.legacyEndTick===null?null:at(m.legacyEndTick);
}
function assertUniqueIds(rows:readonly Fact[]){
 if(new Set(rows.map(r=>r.id)).size!==rows.length)invalid();
}
/** Point and visibility watermark are independent. For a sealed day use
 * (tick,sealedOrder) / sealedOrder; for a proposed next day use (tick,0) /
 * latest committed order. The caller must pin the order before publishing.
 * A future cancellation has an empty interval; never accelerates a successor.
 * A missing mandate means AI only after caller certifies complete evidence.
 */
export function resolveOrderedContractFacts(s:Scope,terms:readonly OrderedTerm[],mandates:readonly OrderedMandate[]){
 validateScope(s);assertUniqueIds(terms);assertUniqueIds(mandates);
 const visibleTerms=terms.map(t=>({fact:t,end:termEnd(s,t)})).filter(({fact,end})=>fact.signedOrder<=s.watermark&&cmp(fact.start,end)<0);
 const visibleMandates=mandates.map(m=>({fact:m,end:mandateEnd(s,m)})).filter(({fact,end})=>fact.signedOrder<=s.watermark&&(!end||cmp(fact.start,end)<0));
 // Check all visible intervals, not just the requested coordinate; a future
 // overlapping commitment or corrupt historical overlap is not resolved by LIMIT 1.
 const disjoint=(rows:readonly {fact:Fact;end:Point|null}[])=>{
  const sorted=[...rows].sort((a,b)=>cmp(a.fact.start,b.fact.start));
  for(let i=1;i<sorted.length;i++)if(!sorted[i-1].end||cmp(sorted[i-1].end!,sorted[i].fact.start)>0)invalid();
 };
 disjoint(visibleTerms);disjoint(visibleMandates);
 const current=visibleTerms.filter(({fact,end})=>cmp(fact.start,s.point)<=0&&cmp(s.point,end)<0);
 const future=visibleTerms.filter(({fact})=>cmp(fact.start,s.point)>0);
 const representation=visibleMandates.filter(({fact,end})=>cmp(fact.start,s.point)<=0&&(!end||cmp(s.point,end)<0));
 if(current.length>1||future.length>1||representation.length>1||visibleMandates.some(({fact})=>cmp(fact.start,s.point)>0&&fact.start.tick>s.point.tick))invalid();
 // Do not return the raw row: it may contain a closure recorded after the
 // requested watermark. Return only the effective interval at that watermark.
 const projectTerm=(row:typeof visibleTerms[number]|undefined)=>row?{id:row.fact.id,clubKey:row.fact.clubKey,start:row.fact.start,end:row.end}:null;
 const agent=representation[0];
 return {current:projectTerm(current[0]),future:projectTerm(future[0]),mandate:agent?{id:agent.fact.id,accountId:agent.fact.accountId,start:agent.fact.start,end:agent.end}:null};
}

/** R3 V2: resolve training affiliation at a certified destination-day pin.
 * The caller must bind the pin to immutable event admission and supply complete
 * receipt-verified facts. This is not a live roster reader or an authority.
 * Later ordinary operations must not alter this historical training episode.
 */
export type OrderedTrainingTerm=OrderedTerm & Readonly<{legacyCloseReason:'expiry'|'release'|'transfer'|'retirement'|null}>;
export function resolveOrderedTrainingAffiliation(s:Scope,terms:readonly OrderedTrainingTerm[]){
 if(s.point.order!==0)return invalid();
 const {current}=resolveOrderedContractFacts(s,terms,[]);
 for(const t of terms){
  if((t.legacyEndTick===null)!==(t.legacyCloseReason===null)||
   (t.legacyCloseReason!==null&&!['expiry','release','transfer','retirement'].includes(t.legacyCloseReason))||
   (t.legacyCloseReason==='expiry'&&t.legacyEndTick!==t.scheduledEndTick))return invalid();
 }
 if(!current)return null;
 const visible=terms.filter(t=>t.signedOrder<=s.watermark).map(fact=>({fact,end:termEnd(s,fact),
  reason:fact.override&&fact.override.eventOrder<=s.watermark?fact.override.kind:
   fact.end&&fact.end.eventOrder<=s.watermark?fact.end.kind:fact.legacyCloseReason}))
  .filter(({fact,end})=>cmp(fact.start,end)<0&&cmp(fact.start,s.point)<=0)
  .sort((a,b)=>cmp(a.fact.start,b.fact.start));
 let episodeId:number|null=null;
 for(let i=0;i<visible.length;i++){
  const row=visible[i],previous=visible[i-1];
  if(!previous||previous.fact.clubKey!==row.fact.clubKey||cmp(previous.end,row.fact.start)!==0||
   !['expiry','renewal'].includes(previous.reason??''))episodeId=row.fact.id;
  if(row.fact.id===current.id){
   if(episodeId===null)return invalid();
   return {contractId:current.id,clubKey:current.clubKey,episodeId};
  }
 }
 return invalid();
}
