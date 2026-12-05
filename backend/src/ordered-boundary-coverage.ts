/** REVIEW ONLY: expected lifecycle closure set from independently certified
 * pre-boundary player, term and mandate projections. No source certification,
 * storage selection, DB write or qualification authority is implied. */
import type {BoundaryReceipt} from './ordered-season-boundary-receipt.ts';
type Point=Readonly<{tick:number;order:number}>;
type Term=Readonly<{id:number;start:Point;end:Point;scheduledEndTick:number}>;
export type BoundaryPlayer=Readonly<{playerId:number;entrySeason:number;age:number;retirementAge:number;current:(Term&{endKind:'scheduled'|'renewal'})|null;future:Term|null;mandateId:number|null}>;
type Scope=Readonly<{generation:string;boundaryTick:number;watermark:number}>;
type Closure=readonly [number,number,'expiry'|'retirement'|'future_retirement'];
const invalid=():never=>{throw Error('ordered_boundary_coverage_invalid')};
const whole=(v:unknown,min=0):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const cmp=(a:Point,b:Point)=>a.tick-b.tick||a.order-b.order;
const point=(p:Point)=>p&&whole(p.tick)&&whole(p.order);
/** Caller must provide the entire active entrant cohort, including free agents,
 * and complete receipt-certified projections at D56 / latest operation order.
 * Exclude next-season entrants and already retired players at the source. */
export function expectedBoundaryClosures(scope:Scope,players:readonly BoundaryPlayer[]){
 const {generation,boundaryTick:tick,watermark}=scope;
 if(typeof generation!=='string'||generation.length!==36||!whole(tick,56)||tick%56!==0||!whole(watermark)||watermark===Number.MAX_SAFE_INTEGER)return invalid();
 const season=tick/56,at={tick:tick-1,order:watermark},boundary={tick,order:0};
 const terms:Closure[]=[],mandates:[number,number][]=[],retired:number[]=[];
 const ids=new Set<number>(),termIds=new Set<number>(),mandateIds=new Set<number>();
 const validTerm=(t:Term)=>{
  if(!whole(t.id,1)||termIds.has(t.id)||!point(t.start)||!point(t.end)||!whole(t.scheduledEndTick,1)||t.scheduledEndTick%56!==0||t.start.order>watermark||t.end.order>watermark||cmp(t.start,t.end)>=0||cmp(t.end,{tick:t.scheduledEndTick,order:0})>0)return invalid();
  termIds.add(t.id);
 };
 for(const p of players){
  if(!whole(p.playerId,1)||ids.has(p.playerId)||!whole(p.entrySeason)||p.entrySeason>season||!whole(p.age,16)||p.age>39||!whole(p.retirementAge,33)||p.retirementAge>40||p.age>=p.retirementAge)return invalid();
  ids.add(p.playerId);
  const retire=p.age+1>=p.retirementAge,c=p.current,f=p.future;
  if(c){validTerm(c);if(cmp(c.start,at)>0||cmp(at,c.end)>=0||cmp(c.end,boundary)<0||!['scheduled','renewal'].includes(c.endKind)||(c.endKind==='scheduled'&&cmp(c.end,{tick:c.scheduledEndTick,order:0})!==0)||(c.endKind==='renewal'&&(cmp(c.end,boundary)!==0||!f||cmp(f.start,c.end)!==0)))return invalid();}
  if(f){validTerm(f);if(cmp(f.start,boundary)<0||f.start.order!==0||c&&cmp(c.end,f.start)>0)return invalid();}
  if(p.mandateId!==null){if(!whole(p.mandateId,1)||mandateIds.has(p.mandateId))return invalid();mandateIds.add(p.mandateId);}
  if(retire){retired.push(p.playerId);if(c)terms.push([c.id,p.playerId,'retirement']);if(f)terms.push([f.id,p.playerId,'future_retirement']);if(p.mandateId!==null)mandates.push([p.mandateId,p.playerId]);}
  else if(c?.endKind==='scheduled'&&c.scheduledEndTick===tick)terms.push([c.id,p.playerId,'expiry']);
 }
 terms.sort((a,b)=>a[0]-b[0]);mandates.sort((a,b)=>a[0]-b[0]);retired.sort((a,b)=>a-b);
 return {termClosures:terms,mandateClosures:mandates,retiredPlayerIds:retired};
}
/** Check logical closure identity in both directions. Storage-specific facts
 * and the independent source cohort are certified by separate guards. */
export function assertBoundaryClosureCoverage(scope:Scope,players:readonly BoundaryPlayer[],receipt:BoundaryReceipt){
 const expected=expectedBoundaryClosures(scope,players);
 if(receipt.request.generation!==scope.generation||receipt.request.boundaryTick!==scope.boundaryTick||receipt.operationOrder!==scope.watermark+1||JSON.stringify(receipt.termClosures.map(([id,player,kind])=>[id,player,kind]))!==JSON.stringify(expected.termClosures)||JSON.stringify(receipt.mandateClosures)!==JSON.stringify(expected.mandateClosures))return invalid();
 return expected;
}
