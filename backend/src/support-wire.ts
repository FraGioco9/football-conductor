import {parseSensitiveAction,type SensitiveAction} from './support-sensitive-policy.ts';
import {ApiError} from './errors.ts';
import type {SupportStatus,SupportEnvironment} from './support-mail-policy.ts';

export const SUPPORT_INTERNAL_URL='https://support.internal/v1';
export const SUPPORT_ROUTE='/api/admin/support';
export const SUPPORT_PAGE=25;
export const SUPPORT_DETAIL_PAGE=3;
export const SUPPORT_RESPONSE_LIMIT=3*1024*1024;
// JSON escaping can expand a 128 KiB text body by up to 6x.
export const SUPPORT_REQUEST_LIMIT=800*1024;
export const supportEnvironment=(v:unknown):v is SupportEnvironment=>v==='local'||v==='preview'||v==='production';
export const supportActor=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
export const supportToken=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
export const supportId=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const status=(v:unknown):v is SupportStatus=>v==='OPEN'||v==='WAITING_FOR_REPLY'||v==='RESOLVED';
export type SupportAction=
 |SensitiveAction
 |{op:'access'}
 |{op:'reply';id:string;version:number;requestId:string;recipient:string;body:string}
 |{op:'list';filter:'ACTIVE'|'ALL'|'REVIEW'|SupportStatus;search:string;cursor:{at:number;id:string}|null}
 |{op:'detail';id:string;before:number|null}
 |{op:'read';id:string;version:number;readRevision:number;unread:boolean}
 |{op:'status';id:string;version:number;status:SupportStatus;reopenConfirmed:boolean};
function invalid():never{throw new ApiError(422,'invalid_support_request')}
function record(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))return invalid();
 return value as Record<string,unknown>;
}
export function parseSupportAction(value:unknown):SupportAction{
 if(value&&typeof value==='object'&&!Array.isArray(value)&&['sensitive_prepare','sensitive_execute'].includes(String((value as Record<string,unknown>).op)))return parseSensitiveAction(value as Record<string,unknown>);
 const p=record(value,['op','filter','search','cursor','id','before','version','readRevision','unread','status','reopenConfirmed','requestId','recipient','body']);
 if(p.op==='reply'){
  record(value,['op','id','version','requestId','recipient','body']);
  if(!supportId(p.id)||!integer(p.version)||!supportId(p.requestId)||typeof p.recipient!=='string'||p.recipient.length>254||typeof p.body!=='string'||!p.body.trim()||new TextEncoder().encode(p.body).length>128*1024)return invalid();
  return {op:'reply',id:p.id,version:p.version,requestId:p.requestId,recipient:p.recipient,body:p.body};
 }
 if(p.op==='access'){record(value,['op']);return {op:'access'}}
 if(p.op==='list'){
  record(value,['op','filter','search','cursor']);
  const filter=p.filter??'ACTIVE',search=p.search??'';
  if(!(filter==='ACTIVE'||filter==='ALL'||filter==='REVIEW'||status(filter))||typeof search!=='string'||search.length>128||/[\x00-\x1f\x7f]/.test(search))return invalid();
  let cursor:{at:number;id:string}|null=null;
  if(p.cursor!=null){const c=record(p.cursor,['at','id']);if(!integer(c.at)||!supportId(c.id))return invalid();cursor={at:c.at,id:c.id}}
  return {op:'list',filter,search,cursor};
 }
 if(p.op==='detail'){
  record(value,['op','id','before']);if(!supportId(p.id)||p.before!=null&&(!integer(p.before)||p.before===0))return invalid();
  return {op:'detail',id:p.id,before:p.before==null?null:p.before as number};
 }
 if(p.op==='read'){
  record(value,['op','id','version','readRevision','unread']);
  if(!supportId(p.id)||!integer(p.version)||!integer(p.readRevision)||typeof p.unread!=='boolean')return invalid();
  return {op:'read',id:p.id,version:p.version,readRevision:p.readRevision,unread:p.unread};
 }
 if(p.op==='status'){
  record(value,['op','id','version','status','reopenConfirmed']);
  if(!supportId(p.id)||!integer(p.version)||!status(p.status)||typeof p.reopenConfirmed!=='boolean')return invalid();
  return {op:'status',id:p.id,version:p.version,status:p.status,reopenConfirmed:p.reopenConfirmed};
 }
 return invalid();
}
