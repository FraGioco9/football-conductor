/** REVIEW ONLY: explicit resource accounting for one composed D1 review.
 * Counts logical calls, not internal retries, CPU, rows read or wire bytes.
 * No checkpoint authority, query splitting, cache, or production routing. */
import type {Database,Statement,SqlResult} from './database.ts';
export type ReviewBudget=Readonly<{maxCalls:number;maxBatchStatements:number;maxBatchPayloadBytes:number}>;
type Size=Readonly<{sqlBytes:number;bindings:number;valueBytes:number;payloadBytes:number}>;
const bytes=(s:string)=>new TextEncoder().encode(s).length;
const fail=():never=>{throw Error('ordered_review_budget_exceeded')};
const whole=(v:number,min=1)=>Number.isSafeInteger(v)&&v>=min;
// D1 statement limits: 100 parameters, 100,000 SQL bytes, 2 MB value.
// Local byte accounting is a conservative logical payload metric, not HTTP size.
const valueSize=(v:unknown):number=>{
 if(typeof v==='string')return bytes(v);
 if(typeof v==='number'&&Number.isFinite(v))return 8;
 if(v===null)return 0;
 return fail();
};
export function createOrderedReviewBudget(raw:Database,policy:ReviewBudget){
 if(!policy||!whole(policy.maxCalls,2)||policy.maxCalls>1000||!whole(policy.maxBatchStatements)||!whole(policy.maxBatchPayloadBytes))return fail();
 const limits={...policy},owned=new WeakMap<Statement,{inner:Statement;size:Size}>();
 let calls=0,statements=0,largestBatch=0,maxBindings=0,maxSqlBytes=0,maxValueBytes=0,totalPayloadBytes=0,finished=false;
 const checkOpen=()=>{if(finished)return fail()};
 const account=(sizes:readonly Size[],final=false)=>{
  checkOpen();
  const payload=sizes.reduce((sum,s)=>sum+s.payloadBytes,0);
  if(!sizes.length||sizes.length>limits.maxBatchStatements||payload>limits.maxBatchPayloadBytes||calls+1>limits.maxCalls-(final?0:1))return fail();
  calls++;statements+=sizes.length;largestBatch=Math.max(largestBatch,sizes.length);totalPayloadBytes+=payload;
  for(const s of sizes){maxBindings=Math.max(maxBindings,s.bindings);maxSqlBytes=Math.max(maxSqlBytes,s.sqlBytes);maxValueBytes=Math.max(maxValueBytes,s.valueBytes)}
  if(final)finished=true;
 };
 const wrap=(sql:string,values:unknown[],bound:boolean):Statement=>{
  checkOpen();
  const sqlBytes=bytes(sql),sizes=values.map(valueSize),valueBytes=sizes.reduce((n,v)=>Math.max(n,v),0);
  if(sqlBytes>100000||values.length>100||valueBytes>2000000)return fail();
  const size={sqlBytes,bindings:values.length,valueBytes,payloadBytes:sqlBytes+sizes.reduce((n,v)=>n+v,0)};
  const prepared=raw.prepare(sql),inner=bound?prepared.bind(...values):prepared;
  const statement:Statement={bind:(...next)=>wrap(sql,next,true),
   first:async<T=Record<string,unknown>>()=>{account([size]);return inner.first<T>()},
   all:async<T=Record<string,unknown>>()=>{account([size]);return inner.all<T>()},
   run:async<T=Record<string,unknown>>()=>{account([size]);return inner.run<T>()}};
  owned.set(statement,{inner,size});return statement;
 };
 const dispatch=async(batch:Statement[],final:boolean):Promise<SqlResult[]>=>{
  const entries=batch.map(s=>owned.get(s)??fail());
  account(entries.map(e=>e.size),final);
  // One original atomic batch. Never retry or split a failed transaction.
  return raw.batch(entries.map(e=>e.inner));
 };
 const db:Database={prepare:sql=>wrap(sql,[],false),batch:batch=>dispatch(batch,false)};
 return {db,finish:(batch:Statement[])=>dispatch(batch,true),metrics:()=>({calls,statements,largestBatch,maxBindings,maxSqlBytes,maxValueBytes,totalPayloadBytes,finished})};
}
