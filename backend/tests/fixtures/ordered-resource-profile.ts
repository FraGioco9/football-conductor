/** Disposable D1 review instrumentation. No production import, DB write
 * authority, query rewriting, guard removal or inferred hosted quota.
 * Counts interface-level executed calls, not physical SQLite pages/rows. */
import type {Database,Statement,SqlResult} from '../../src/database.ts';
const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)??'').byteLength;
type Entry={raw:Statement;sql:string;values:unknown[]};
export function profileReviewDatabase(raw:Database){
 const metrics={readCalls:0,firstCalls:0,allCalls:0,runCalls:0,batchCalls:0,batchStatements:0,executedStatements:0,maxBatchStatements:0,maxParameters:0,maxSqlBytes:0,maxBoundBytes:0,sqlBytes:0,boundBytes:0,returnedBytes:0};
 const entries=new WeakMap<Statement,Entry>();
 const account=(e:Entry)=>{
  const sqlBytes=new TextEncoder().encode(e.sql).byteLength,boundBytes=bytes(e.values);
  metrics.executedStatements++;metrics.sqlBytes+=sqlBytes;metrics.boundBytes+=boundBytes;
  metrics.maxParameters=Math.max(metrics.maxParameters,e.values.length);
  metrics.maxSqlBytes=Math.max(metrics.maxSqlBytes,sqlBytes);metrics.maxBoundBytes=Math.max(metrics.maxBoundBytes,boundBytes);
 };
 const output=<T>(v:T):T=>{metrics.returnedBytes+=bytes(v);return v};
 const wrap=(e:Entry):Statement=>{
  const statement:Statement={
   bind(...values:unknown[]){return wrap({raw:e.raw.bind(...values),sql:e.sql,values})},
   async first<T=Record<string,unknown>>():Promise<T|null>{metrics.readCalls++;metrics.firstCalls++;account(e);return output(await e.raw.first<T>())},
   async all<T=Record<string,unknown>>():Promise<SqlResult<T>>{metrics.readCalls++;metrics.allCalls++;account(e);return output(await e.raw.all<T>())},
   async run<T=Record<string,unknown>>():Promise<SqlResult<T>>{metrics.runCalls++;account(e);return output(await e.raw.run<T>())}
  };
  entries.set(statement,e);return statement;
 };
 const db:Database={
  prepare(sql:string){return wrap({raw:raw.prepare(sql),sql,values:[]})},
  async batch(statements:Statement[]){
   const batch=statements.map(s=>{const e=entries.get(s);if(!e)throw Error('resource profile foreign statement');return e});
   metrics.batchCalls++;metrics.batchStatements+=batch.length;metrics.maxBatchStatements=Math.max(metrics.maxBatchStatements,batch.length);
   for(const e of batch)account(e);
   return output(await raw.batch(batch.map(e=>e.raw)));
  }
 };
 return {db,snapshot:()=>({...metrics})};
}
