/** R2 REVIEW ONLY. Pure projection of independently receipt-certified,
 * complete signed terms and closure events. No authorization, DB or runtime hook.
 * Original signatures/closures are never mutated; cancellation retracts one
 * renewal edge and closes only its not-yet-effective successor. */
type Point=Readonly<{tick:number;order:number}>;
export type LineageTerm=Readonly<{id:number;playerId:number;generation:string;clubKey:string;start:Point;signedOrder:number;scheduledEndTick:number;legacyEnd:Readonly<{tick:number;kind:'expiry'|'release'|'transfer'|'retirement'}>|null}>;
type Base=Readonly<{order:number;tick:number}>;
export type LineageEvent=Base & (Readonly<{kind:'renewal';oldId:number;newId:number}>|Readonly<{kind:'cancel_renewal';oldId:number;newId:number;renewalOrder:number}>|Readonly<{kind:'close';termId:number;reason:'release'|'transfer'|'retirement'|'expiry'|'future_dissolution'|'future_retirement'}>);
type Scope=Readonly<{generation:string;playerId:number;firstTick:number;point:Point;watermark:number}>;
type End=Readonly<{at:Point;reason:string|null;order:number}>;
const bad=():never=>{throw Error('invalid_ordered_renewal_lineage')};
const whole=(v:number,min=0)=>Number.isSafeInteger(v)&&v>=min;
const cmp=(a:Point,b:Point)=>a.tick===b.tick?a.order-b.order:a.tick-b.tick;
const at=(tick:number,order=0)=>({tick,order});
const validPoint=(p:Point)=>whole(p.tick)&&whole(p.order);
const club=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
export function resolveRenewalLineage(s:Scope,terms:readonly LineageTerm[],events:readonly LineageEvent[]){
 if(s.generation.length!==36||!whole(s.playerId,1)||!whole(s.firstTick)||s.firstTick%56!==0||!validPoint(s.point)||s.point.tick<s.firstTick||!whole(s.watermark)||s.point.order>s.watermark)return bad();
 const byId=new Map<number,LineageTerm>(),ends=new Map<number,End>(),edges=new Map<number,{oldId:number;newId:number;order:number}>(),renewalSuccessors=new Set<number>();
 for(const t of terms){
  if(!whole(t.id,1)||byId.has(t.id)||t.playerId!==s.playerId||t.generation!==s.generation||!club.test(t.clubKey)||!validPoint(t.start)||!whole(t.signedOrder)||(t.start.order!==0&&t.start.order!==t.signedOrder)||!whole(t.scheduledEndTick,1)||t.scheduledEndTick%56!==0||t.scheduledEndTick<=t.start.tick||(t.signedOrder>0&&t.start.tick<s.firstTick))return bad();
  if(t.legacyEnd&&(t.signedOrder!==0||!whole(t.legacyEnd.tick)||t.legacyEnd.tick<t.start.tick||t.legacyEnd.tick>t.scheduledEndTick||!['expiry','release','transfer','retirement'].includes(t.legacyEnd.kind)||(t.legacyEnd.kind==='expiry'&&t.legacyEnd.tick!==t.scheduledEndTick)))return bad();
  byId.set(t.id,t);
 }
 const original=(t:LineageTerm):End=>({at:at(t.legacyEnd?.tick??t.scheduledEndTick),reason:t.legacyEnd?.kind??null,order:0});
 const end=(t:LineageTerm)=>ends.get(t.id)??original(t);
 const visible=(w:number)=>terms.filter(t=>t.signedOrder<=w&&cmp(t.start,end(t).at)<0).sort((a,b)=>cmp(a.start,b.start));
 const checkAt=(w:number,p:Point)=>{const a=visible(w);for(let i=1;i<a.length;i++)if(cmp(end(a[i-1]).at,a[i].start)>0)return bad();if(a.filter(t=>cmp(t.start,p)>0).length>1)return bad();return a};
 const active=(t:LineageTerm,p:Point,w:number)=>t.signedOrder<=w&&cmp(t.start,p)<=0&&cmp(p,end(t).at)<0;
 // A single certified season-boundary operation may close several terms.
 // Ordinary operations remain single-event; never expose intermediate state
 // inside a boundary receipt. Completeness of each group is a caller proof.
 const boundaryClose=(e:LineageEvent):e is Extract<LineageEvent,{kind:'close'}>=>e.kind==='close'&&['expiry','retirement','future_retirement'].includes(e.reason);
 let last=0,lastTick=s.firstTick,previous:LineageEvent|undefined;
 const groupTerms=new Set<number>();
 for(let i=0;i<events.length;i++){
  const e=events[i];
  if(!whole(e.order,1)||e.order<last||!whole(e.tick)||e.tick<lastTick)return bad();
  if(e.order===last){
   if(!previous||!boundaryClose(previous)||!boundaryClose(e)||e.tick!==lastTick||groupTerms.has(e.termId))return bad();
  }else groupTerms.clear();
  if(boundaryClose(e))groupTerms.add(e.termId);
  last=e.order;lastTick=e.tick;previous=e;
  if(e.order>s.watermark)continue;
  const p=at(e.tick,e.order),prior=at(e.tick,e.order-1);
  if(e.kind==='renewal'){
   const old=byId.get(e.oldId),next=byId.get(e.newId);
   if(!old||!next||old.id===next.id||old.clubKey!==next.clubKey||next.signedOrder!==e.order||cmp(next.start,at(e.tick+1))!==0||next.scheduledEndTick<=old.scheduledEndTick||!active(old,prior,e.order-1)||ends.has(old.id)||old.legacyEnd||visible(e.order-1).some(t=>cmp(t.start,prior)>0))return bad();
   ends.set(old.id,{at:next.start,reason:'renewal',order:e.order});edges.set(old.id,{oldId:old.id,newId:next.id,order:e.order});renewalSuccessors.add(next.id);
  }else if(e.kind==='cancel_renewal'){
   const old=byId.get(e.oldId),next=byId.get(e.newId),edge=edges.get(e.oldId);
   if(!old||!next||!edge||edge.newId!==next.id||edge.order!==e.renewalOrder||e.renewalOrder>=e.order||end(old).reason!=='renewal'||end(old).order!==edge.order||!active(old,prior,e.order-1)||next.signedOrder!==edge.order||cmp(p,next.start)>=0||ends.has(next.id)||next.legacyEnd)return bad();
   // Revert only this edge, not any unrelated independent closure. Preserve
   // the canceled signature as an empty interval for later watermark reads.
   ends.delete(old.id);edges.delete(old.id);ends.set(next.id,{at:p,reason:'renewal_cancellation',order:e.order});
  }else if(e.kind==='close'){
   const t=byId.get(e.termId);if(!t||t.signedOrder>=e.order||t.legacyEnd)return bad();
   const boundary=e.reason==='expiry'||e.reason==='retirement'||e.reason==='future_retirement',c=at(e.tick,boundary?0:e.order),future=e.reason==='future_dissolution'||e.reason==='future_retirement';
   const previous=end(t);if(!['release','transfer','retirement','expiry','future_dissolution','future_retirement'].includes(e.reason)||(future?cmp(c,t.start)>0:cmp(c,t.start)<0)||cmp(c,previous.at)>0||(e.reason==='expiry'&&e.tick!==t.scheduledEndTick)||(ends.has(t.id)&&previous.reason!=='renewal')||(e.reason==='future_dissolution'&&(cmp(c,t.start)===0||renewalSuccessors.has(t.id))))return bad();
   ends.set(t.id,{at:c,reason:e.reason,order:e.order});edges.delete(t.id);
  }else return bad();
  if(events[i+1]?.order!==e.order)checkAt(e.order,p);
 }
 const rows=checkAt(s.watermark,s.point),current=rows.find(t=>cmp(t.start,s.point)<=0&&cmp(s.point,end(t).at)<0),future=rows.find(t=>cmp(t.start,s.point)>0);
 const project=(t:LineageTerm|undefined)=>t?{id:t.id,clubKey:t.clubKey,start:{...t.start},end:{...end(t).at}}:null;
 let episodeId:number|null=null;
 for(let i=0;current&&i<rows.length;i++){const t=rows[i],prev=rows[i-1];if(!prev||prev.clubKey!==t.clubKey||cmp(end(prev).at,t.start)!==0||!['expiry','renewal'].includes(end(prev).reason??''))episodeId=t.id;if(t.id===current.id)break;}
 return {current:project(current),future:project(future),episodeId};
}
