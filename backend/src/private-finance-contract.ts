/** D01-M02: typed private read contract; registration is separately gated.
 * A matched request is only a typed intent, NEVER authentication or authority.
 * The existing guarded reader remains the sole source of financial facts. */
import {ApiError} from './errors.ts';
import {httpJson} from './http-contract.ts';
import clubs from '../../data/clubs.json' with {type:'json'};
import {CC_DENOMINATION} from '../../assets/cc-denomination.mjs';

export type PrivateFinanceScope={kind:'club';clubKey:string}|{kind:'wallet'};
export const PRIVATE_FINANCE_CATEGORIES=['initial-capital','rewards','player-payroll','coach-payroll','coach-dismissal','coach-resignation','other'] as const;
const categories=PRIVATE_FINANCE_CATEGORIES;
type Category=typeof categories[number];
const sorts=['date','amount','category'] as const;
const directions=['all','in','out'] as const;
export type FinanceQuery={season:number|null;from:number|null;until:number|null;category:Category|null;direction:typeof directions[number];search:string;sort:typeof sorts[number];order:'asc'|'desc'};
const invalid=()=>new ApiError(422,'invalid_private_finance_query');
const unavailable=()=>new ApiError(503,'private_finance_unavailable');
const clubKeys=new Set(clubs.map(c=>c.countryId+'-'+c.clubId));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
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

export type PrivateFinanceIntent=
 |{scope:PrivateFinanceScope;operation:'overview'|'transactions';params:URLSearchParams;query:FinanceQuery}
 |{scope:PrivateFinanceScope;operation:'receipt';receiptRef:string};
/** Raw origin-form target, before URL normalization. No encoded path, trailing
 * slash, fragment, alias, arbitrary selector or future continuation route.
 * Only recognized exact paths are returned; callers must keep unmatched
 * finance paths out of generic/public fallbacks. Query keys are literal ASCII,
 * value percent escapes must be well-formed UTF-8 before URLSearchParams. */
export function parsePrivateFinanceIntent(method:string,target:string):PrivateFinanceIntent|null{
 const split=target.indexOf('?'),path=split<0?target:target.slice(0,split);
 const club=/^\/api\/clubs\/([A-Z]{2,3}-[1-9][0-9]?)\/finances\/(overview|transactions)(?:\/([0-9a-f-]{36}))?$/.exec(path);
 const wallet=/^\/api\/account\/wallet\/(overview|cc\/transactions)(?:\/([0-9a-f-]{36}))?$/.exec(path);
 const match=club??wallet;
 if(!match)return null;
 const scope:PrivateFinanceScope=club?{kind:'club',clubKey:club[1]}:{kind:'wallet'};
 if(scope.kind==='club'&&!clubKeys.has(scope.clubKey))return null;
 const action=club?match[2]:match[1],ref=club?match[3]:match[2];
 if(ref!==undefined&&(action==='overview'||!isUuid(ref)))return null;
 if(method!=='GET')throw new ApiError(405,'method_not_allowed');
 if(target.length>2048||/[\u0000-\u0020\u007f#\\]/.test(target))throw invalid();
 if(ref!==undefined){
  if(split!==-1)throw invalid();
  return {scope,operation:'receipt',receiptRef:ref};
 }
 const operation=action==='overview'?'overview':'transactions';
 const raw=split<0?'':target.slice(split+1);
 if(split!==-1&&!raw)throw invalid();
 if(raw){
  for(const entry of raw.split('&')){
   const eq=entry.indexOf('=');
   if(eq<1||!/^[a-z]+$/.test(entry.slice(0,eq)))throw invalid();
   try{decodeURIComponent(entry.slice(eq+1).replace(/\+/g,' '))}catch{throw invalid()}
  }
 }
 const params=new URLSearchParams(raw);
 if(operation==='overview'){
  const allowed=scope.kind==='club'?['season']:['from','to'];
  params.forEach((_v,k)=>{if(!allowed.includes(k))throw invalid()});
 }
 return {scope,operation,params,query:parsePrivateFinanceQuery(scope,params)};
}

type Obj=Record<string,unknown>;
function object(v:unknown,keys:readonly string[]):Obj{
 if(v===null||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw unavailable();
 return v as Obj;
}
function ensure(ok:unknown):asserts ok{if(!ok)throw unavailable()}
function int(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):number{
 ensure(typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max);return v;
}
/** Already display CC. Verify canonical string, safe bound and denomination
 * granularity without converting, rounding or multiplying again. */
function money(v:unknown):bigint{
 ensure(typeof v==='string'&&v.length<=17&&/^(0|-?[1-9][0-9]*)$/.test(v));
 const n=BigInt(v),max=BigInt(Number.MAX_SAFE_INTEGER);
 ensure(n>=-max&&n<=max&&n%BigInt(CC_DENOMINATION.ccPerBase)===0n);
 return n;
}
const common=['schemaVersion','ccDenomination','scope','observedAt','checkpoint','checkpointStatus'];
const totalKeys=['count','incomingCc','outgoingCc','netCc','coverage'];
function totals(v:unknown,category=false){
 const t=object(v,category?['category',...totalKeys]:totalKeys);
 const count=int(t.count),incoming=money(t.incomingCc),outgoing=money(t.outgoingCc),net=money(t.netCc);
 ensure(incoming>=0n&&outgoing<=0n&&incoming+outgoing===net&&t.coverage==='matched-posted-legs');
 ensure(count===0?incoming===0n&&outgoing===0n:incoming>0n||outgoing<0n);
 return {count,incoming,outgoing,net};
}
function current(v:unknown){
 const c=object(v,['status','balance','outstandingCc','restrictedCc','netFinancialPositionCc']);
 ensure(c.outstandingCc===null&&c.restrictedCc===null&&c.netFinancialPositionCc===null);
 if(c.status==='available'){
  const b=object(c.balance,['balanceCc','heldCc','availableCc']);
  const balance=money(b.balanceCc),held=money(b.heldCc),available=money(b.availableCc);
  ensure(balance>=0n&&held>=0n&&available>=0n&&balance-held===available);
 }else ensure((c.status==='uninitialized'||c.status==='unavailable')&&c.balance===null);
 return c.status;
}
function row(v:unknown){
 const r=object(v,['receiptRef','occurredAt','sporting','category','amountCc','reversalOf','balanceAfterCc']);
 ensure(isUuid(r.receiptRef)&&(r.reversalOf===null||isUuid(r.reversalOf)&&r.reversalOf!==r.receiptRef)&&r.balanceAfterCc===null);
 int(r.occurredAt,1);ensure(categories.includes(r.category as Category)&&money(r.amountCc)!==0n);
 if(r.sporting!==null){
  const s=object(r.sporting,['season','day','currentGeneration']);
  int(s.season);int(s.day,0,56);ensure(typeof s.currentGeneration==='boolean');
 }
 return r;
}
function page(v:unknown,summary:ReturnType<typeof totals>,unassigned=false){
 ensure(Array.isArray(v)&&v.length===Math.min(50,summary.count));
 const rows=v.map(row);
 ensure(new Set(rows.map(r=>r.receiptRef)).size===rows.length&&(!unassigned||rows.every(r=>r.sporting===null)));
 let incoming=0n,outgoing=0n;
 for(const r of rows){const n=money(r.amountCc);if(n>0n)incoming+=n;else outgoing+=n}
 ensure(incoming<=summary.incoming&&outgoing>=summary.outgoing);
 if(summary.count<=50)ensure(incoming===summary.incoming&&outgoing===summary.outgoing);
 return rows;
}
function envelope(v:unknown,scope:PrivateFinanceScope,keys:readonly string[]){
 const d=object(v,[...common,...keys]);
 ensure(d.schemaVersion===1&&d.ccDenomination===CC_DENOMINATION.version&&d.checkpoint===null&&d.checkpointStatus==='unavailable');
 int(d.observedAt,1);
 const s=object(d.scope,scope.kind==='club'?['kind','clubKey']:['kind']);
 ensure(s.kind===scope.kind&&(scope.kind!=='club'||s.clubKey===scope.clubKey&&clubKeys.has(scope.clubKey)));
 return d;
}
/** Independent balance is an internal section, not a substitute for the
 * selected overview period. No extra balance endpoint is registered. */
export function validatePrivateFinanceBalance(scope:PrivateFinanceScope,value:unknown){
 const d=envelope(value,scope,['current']);current(d.current);return d;
}
/** Validate exact allowlist at a future wire boundary. On any mismatch throw
 * safe 503 before serialization. Validation cannot prove a receipt belongs
 * to the actor: only the guarded source can; this contract is not that proof. */
export function validatePrivateFinanceDto(intent:PrivateFinanceIntent,value:unknown){
 if(intent.operation==='receipt'){
  const d=envelope(value,intent.scope,['receipt']);ensure(row(d.receipt).receiptRef===intent.receiptRef);return d;
 }
 const d=envelope(value,intent.scope,['period','current','openingBalanceCc','closingBalanceCc','completeSeasonStatement','classificationCoverage','unassignedClubMovements','unassignedClubTransactions','transactions']);
 ensure(d.openingBalanceCc===null&&d.closingBalanceCc===null&&d.completeSeasonStatement===false&&d.classificationCoverage==='journal-purpose-only');
 const status=current(d.current);
 const p=object(d.period,intent.scope.kind==='club'?['season']:['from','untilExclusive']);
 if(intent.scope.kind==='club'){
  int(p.season);ensure(intent.query.season===null||p.season===intent.query.season);
 }else ensure(p.from===intent.query.from&&p.untilExclusive===intent.query.until);
 const t=object(d.transactions,['status','rows','totals','categoryTotals','limit','hasMore','nextCursor','continuationStatus']);
 ensure(t.limit===50&&t.nextCursor===null&&t.continuationStatus==='unavailable');
 if(t.status==='uninitialized'||t.status==='unavailable'){
  ensure(Array.isArray(t.rows)&&t.rows.length===0&&t.totals===null&&t.categoryTotals===null&&t.hasMore===null&&d.unassignedClubMovements===null&&d.unassignedClubTransactions===null);
  ensure(t.status==='uninitialized'?status==='uninitialized':status!=='uninitialized');return d;
 }
 ensure(status==='available'&&(t.status==='available'||t.status==='empty'));
 const sum=totals(t.totals),rows=page(t.rows,sum);
 ensure(t.hasMore===(sum.count>50)&&t.status===(sum.count?'available':'empty'));
 ensure(Array.isArray(t.categoryTotals)&&t.categoryTotals.length<=categories.length);
 const categorySums=new Map<Category,ReturnType<typeof totals>>();
 let count=0n,incoming=0n,outgoing=0n,net=0n,prev=-1;
 for(const v of t.categoryTotals){
  const c=object(v,['category',...totalKeys]),i=categories.indexOf(c.category as Category);
  ensure(i>prev);prev=i;
  const a=totals(c,true);ensure(a.count>0);categorySums.set(c.category as Category,a);
  count+=BigInt(a.count);incoming+=a.incoming;outgoing+=a.outgoing;net+=a.net;
 }
 ensure(count===BigInt(sum.count)&&incoming===sum.incoming&&outgoing===sum.outgoing&&net===sum.net);
 for(const category of categories){
  const a=categorySums.get(category),group=rows.filter(r=>r.category===category);
  if(!a){ensure(group.length===0);continue}
  let inc=0n,out=0n;
  for(const r of group){const n=money(r.amountCc);if(n>0n)inc+=n;else out+=n}
  ensure(group.length<=a.count&&inc<=a.incoming&&out>=a.outgoing);
  if(sum.count<=50)ensure(group.length===a.count&&inc===a.incoming&&out===a.outgoing);
 }
 for(const r of rows){
  const q=intent.query,n=money(r.amountCc);
  ensure((q.category===null||r.category===q.category)&&(q.direction==='all'||(q.direction==='in'?n>0n:n<0n))&&String(r.category).includes(q.search));
  if(intent.scope.kind==='club'){
   const s=object(r.sporting,['season','day','currentGeneration']);ensure(s.season===p.season&&s.currentGeneration===true);
  }else{
   const time=int(r.occurredAt,1);ensure((q.from===null||time>=q.from)&&(q.until===null||time<q.until));
  }
 }
 if(intent.scope.kind==='club'){
  const u=totals(d.unassignedClubMovements),g=object(d.unassignedClubTransactions,['rows','limit','hasMore','nextCursor','continuationStatus']);
  ensure(g.limit===50&&g.hasMore===(u.count>50)&&g.nextCursor===null&&g.continuationStatus==='unavailable');
  page(g.rows,u,true);
 }else ensure(d.unassignedClubMovements===null&&d.unassignedClubTransactions===null);
 return d;
}

/** Isolated wire response for an already classified finance intent. The caller
 * owns request admission, upstream body limits, and authorization. */
export function privateFinanceTransportResponse(
 intent:PrivateFinanceIntent,
 status:number,
 denomination:string|null,
 payload:unknown
):Response{
 if(status===200&&denomination===CC_DENOMINATION.version){
  try{
   return httpJson('account',200,validatePrivateFinanceDto(intent,payload),{
    'X-FC-CC-Denomination':CC_DENOMINATION.version
   });
  }catch{
   return httpJson('account',503,{error:{code:'private_finance_unavailable'}});
  }
 }
 return privateFinanceErrorResponse(status);
}

/** Safe errors for recognized finance requests even before intent/authentication. */
export function privateFinanceErrorResponse(status:number):Response{
 switch(status){
  case 401:return httpJson('account',401,{error:{code:'authentication_required'}});
  case 403:return httpJson('account',403,{error:{code:'forbidden'}});
  case 404:return httpJson('account',404,{error:{code:'not_found'}});
  case 405:return httpJson('account',405,{error:{code:'method_not_allowed'}},{Allow:'GET'});
  case 422:return httpJson('account',422,{error:{code:'invalid_private_finance_query'}});
  default:return httpJson('account',503,{error:{code:'private_finance_unavailable'}});
 }
}
