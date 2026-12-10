/** Operator-only Cloudflare DEV D1 REST transport. Never deploy a Worker. */
import type {Database,Statement,SqlResult} from '../src/database.ts';
export const FORMATION_DEV_ID='49fd05a0-47c1-4861-a9ca-1852e2ab11a7';
export const FORMATION_DEV_NAME='football-conductor-dev';
const MAX_BATCH_BYTES=48*1024*1024; // Conservative client ceiling, not a provider guarantee.
const MAX_VALUE_BYTES=2_000_000;
const MAX_SQL_BYTES=100_000;
const bytes=(s:string)=>Buffer.byteLength(s,'utf8');
type WireQuery={sql:string;params:string[]};
type Fetcher=typeof fetch;
const check=(ok:unknown,message:string)=>{if(!ok)throw Error(message)};
/** The shared formation SQL has only anonymous placeholders, no literal '?'.
 * REST's documented params are strings; CAST numeric binds explicitly, since
 * e.g. COUNT(*) = '6401' is false in SQLite. Never coerce JSON/text parameters. */
export function formationWireQuery(sql:string,values:unknown[]):WireQuery{
 let index=0;
 const params:string[]=[];
 const rewritten=sql.replace(/\?/g,()=>{
  const v=values[index++];
  if(typeof v==='number'){
   check(Number.isSafeInteger(v),'formation_remote_invalid_integer');
   params.push(String(v));return 'CAST(? AS INTEGER)';
  }
  check(typeof v==='string','formation_remote_invalid_parameter');
  params.push(v as string);return '?';
 });
 check(index===values.length&&index<=100&&bytes(rewritten)<=MAX_SQL_BYTES&&params.every(p=>bytes(p)<=MAX_VALUE_BYTES),'formation_remote_query_limits');
 return {sql:rewritten,params};
}
class RemoteStatement implements Statement{
 readonly db:FormationRemoteDatabase;
 readonly sql:string;
 readonly values:unknown[];
 constructor(db:FormationRemoteDatabase,sql:string,values:unknown[]=[]){this.db=db;this.sql=sql;this.values=values}
 bind(...values:unknown[]):Statement{return new RemoteStatement(this.db,this.sql,values)}
 async first<T=Record<string,unknown>>():Promise<T|null>{return (await this.all<T>()).results[0]??null}
 async all<T=Record<string,unknown>>():Promise<SqlResult<T>>{return (await this.db.send([this]))[0] as SqlResult<T>}
 async run<T=Record<string,unknown>>():Promise<SqlResult<T>>{return this.all<T>()}
}
export class FormationRemoteDatabase implements Database{
 private readonly url:string;
 private readonly token:string;
 private readonly allowWrites:boolean;
 private readonly request:Fetcher;
 constructor(account:string,token:string,allowWrites=false,request:Fetcher=fetch){
  this.token=token;this.allowWrites=allowWrites;this.request=request;
  check(/^[a-f0-9]{32}$/i.test(account)&&typeof token==='string'&&token.trim().length>0,'formation_remote_credentials_required');
  this.url='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+FORMATION_DEV_ID;
 }
 async verifyTarget(){
  const response=await this.request(this.url,{method:'GET',headers:{Authorization:'Bearer '+this.token},redirect:'error',signal:AbortSignal.timeout(35_000)});
  check(response.ok,'formation_remote_target_unavailable');
  const data=await response.json();
  check(data.success===true&&data.result?.uuid===FORMATION_DEV_ID&&data.result?.name===FORMATION_DEV_NAME,'formation_remote_wrong_target');
 }
 prepare(sql:string):Statement{return new RemoteStatement(this,sql)}
 async batch(statements:Statement[]):Promise<SqlResult[]>{return this.send(statements)}
 async send(statements:Statement[]):Promise<SqlResult[]>{
  check(statements.length>0&&statements.every(s=>s instanceof RemoteStatement&&s.db===this),'formation_remote_invalid_batch');
  const batch=(statements as RemoteStatement[]).map(s=>formationWireQuery(s.sql,s.values));
  if(!this.allowWrites)check(batch.every(q=>/^\s*(SELECT|WITH)\b/i.test(q.sql)&&!/\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|PRAGMA|ATTACH|DETACH|VACUUM)\b/i.test(q.sql)),'formation_remote_read_only');
  const body=JSON.stringify({batch});
  check(bytes(body)<=MAX_BATCH_BYTES,'formation_remote_batch_too_large');
  // No automatic retries or splitting. A transport failure may be ambiguous:
  // inspect the exact reviewed plan again, never reroll or blindly retry.
  const response=await this.request(this.url+'/query',{method:'POST',headers:{Authorization:'Bearer '+this.token,'Content-Type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(35_000)});
  check(response.ok,'formation_remote_request_failed_'+response.status);
  const data=await response.json();
  check(data.success===true&&Array.isArray(data.result)&&data.result.length===batch.length&&data.result.every((x:any)=>x.success===true&&Array.isArray(x.results)&&Number.isSafeInteger(x.meta?.changes)&&x.meta.changes>=0),'formation_remote_invalid_result');
  if(!this.allowWrites)check(data.result.every((x:any)=>x.meta.changes===0&&x.meta.changed_db===false&&x.meta.rows_written===0),'formation_remote_read_only_violation');
  return data.result.map((x:any)=>({results:x.results,meta:{changes:x.meta.changes}}));
 }
}
