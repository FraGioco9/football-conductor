import type {Database,Statement} from './database.ts';
type Predicate={db:Database;condition:string;values:unknown[]};
// Only predicates constructed by this module can be packed; ordinary
// statements and foreign database statements are never reinterpreted.
const predicates=new WeakMap<Statement,Predicate>();
/** Aborts the entire D1 batch when a security precondition is not satisfied. */
export function abortUnless(db:Database,condition:string,values:unknown[]):Statement{
 const statement=db.prepare(`INSERT INTO world_state(id,generation) SELECT 2,? WHERE NOT EXISTS(${condition})`)
  .bind('00000000-0000-4000-8000-000000000000',...values);
 predicates.set(statement,{db,condition,values:[...values]});
 return statement;
}
/** REVIEW ONLY: pack adjacent, bounded, simple exact predicates into
 * conjunctions of EXISTS. Never omit any condition or move a check across a
 * non-guard statement. This reduces D1 statement count, not predicate count.
 * Default atomic guards and their callers remain unchanged.
 */
export function packReviewGuards(db:Database,statements:readonly Statement[]):Statement[]{
 const out:Statement[]=[],group:{statement:Statement;predicate:Predicate}[]=[];
 let parameters=1,sqlBytes=0,boundBytes=0;
 const flush=()=>{
  if(group.length===1)out.push(group[0].statement);
  else if(group.length>1)out.push(abortUnless(db,'SELECT 1 WHERE '+group.map(x=>'EXISTS('+x.predicate.condition+')').join(' AND '),group.flatMap(x=>x.predicate.values)));
  group.length=0;parameters=1;sqlBytes=0;boundBytes=0;
 };
 const encoder=new TextEncoder();
 for(const statement of statements){
  const p=predicates.get(statement);
  // Only short SELECT 1 predicates, scalar bindings and no recursive CTE,
  // compound statement or deeply nested query. Large snapshot/pin guards
  // are intentionally kept separate. Bounds are review choices, not quotas.
  const eligible=p?.db===db&&/^SELECT 1 (?:WHERE |FROM )/i.test(p.condition)&&p.condition.length<=512&&
   !/\b(?:WITH|UNION|INTERSECT|EXCEPT|RECURSIVE)\b|;/i.test(p.condition)&&
   (p.condition.match(/\bSELECT\b/gi)?.length??0)<=3&&p.values.length<=20&&
   p.values.every(v=>v===null||typeof v==='string'||typeof v==='number'&&Number.isFinite(v));
  if(!eligible||!p){flush();out.push(statement);continue;}
  const bytes=encoder.encode(p.condition).byteLength,bindings=encoder.encode(JSON.stringify(p.values)).byteLength;
  if(bytes>1024||bindings>4096){flush();out.push(statement);continue;}
  if(group.length===4||parameters+p.values.length>80||sqlBytes+bytes>2048||boundBytes+bindings>8192)flush();
  group.push({statement,predicate:p});parameters+=p.values.length;sqlBytes+=bytes;boundBytes+=bindings;
 }
 flush();return out;
}
