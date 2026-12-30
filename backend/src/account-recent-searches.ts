import type {Database} from './database.ts';
import {ApiError} from './errors.ts';
import {ensureObject} from './player-account-management.ts';

export type RecentSearchKind = 'page'|'section'|'club'|'player'|'division'|'cup';

export interface RecentSearchItem {
 href: string;
 kind: RecentSearchKind;
 label: string;
 meta: string;
 mediaKey: string;
 usedAt: number;
}

interface StoredRecentSearchRow {
 href: string;
 kind: RecentSearchKind;
 label: string;
 meta: string;
 media_key: string;
 used_at: number;
}

const MAX_RECENT_SEARCHES = 5;
const VALID_KINDS = new Set<RecentSearchKind>(['page','section','club','player','division','cup']);

function isValidHref(href:string,kind:RecentSearchKind):boolean{
 if(href.length<1||href.length>160)return false;
 if(kind==='page'){
  return /^\/(?:dashboard|calendar|settings|competitions|players|clubs|matches|history|transfers|guide|account(?:\/login)?|inbox)$/.test(href)
   || /^\/clubs\/(?:it|eng|es|de|fr|pt|nl|br)\/(?:[1-9]|[1-3]\d|40)\/roster$/.test(href);
 }
 if(kind==='section')return /^\/(?:dashboard|settings)#[a-z][a-z0-9-]{0,60}$/.test(href);
 if(kind==='club')return /^\/clubs\/(?:it|eng|es|de|fr|pt|nl|br)\/(?:[1-9]|[1-3]\d|40)\/overview$/.test(href);
 if(kind==='player')return /^\/players\/[1-9]\d{0,9}$/.test(href);
 if(kind==='division')return /^\/competitions\/(?:it|eng|es|de|fr|pt|nl|br)-[12]\/standings$/.test(href);
 if(kind==='cup')return /^\/competitions\/int-[12]\/standings$/.test(href);
 return false;
}

function isValidMediaKey(mediaKey:string,kind:RecentSearchKind):boolean{
 if(mediaKey==='')return true;
 if(kind==='club')return /^(?:BR|DE|ENG|ES|FR|IT|NL|PT)-(?:[1-9]|[1-3]\d|40)$/.test(mediaKey);
 if(kind==='division')return /^(?:BR|DE|ENG|ES|FR|IT|NL|PT)-[12]$/.test(mediaKey);
 if(kind==='cup')return /^int-[12]$/.test(mediaKey);
 if(kind==='player')return /^[1-9]\d{0,9}$/.test(mediaKey);
 return false;
}

function cleanText(value:unknown,maxLength:number):string{
 if(typeof value!=='string')return '';
 return value.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,maxLength);
}

function mapRow(row:StoredRecentSearchRow):RecentSearchItem{
 return {
  href: row.href,
  kind: row.kind,
  label: row.label,
  meta: row.meta,
  mediaKey: row.media_key,
  usedAt: row.used_at
 };
}

export function recentSearchesSchemaMissing(error:unknown):boolean{
 const message=error instanceof Error?error.message:String(error??'');
 return /no such table:\s*account_recent_searches/i.test(message);
}

export async function readAccountRecentSearches(db:Database,accountId:string):Promise<{items:RecentSearchItem[]}>{
 const {results}=await db.prepare(
  `SELECT href,kind,label,meta,media_key,used_at
   FROM account_recent_searches
   WHERE account_id=?
   ORDER BY used_at DESC, href ASC
   LIMIT ?`
 ).bind(accountId,MAX_RECENT_SEARCHES).all<StoredRecentSearchRow>();
 return {items:results.map(mapRow)};
}

export async function recordAccountRecentSearch(
 db:Database,
 accountId:string,
 rawPayload:unknown,
 nowMs:number
):Promise<{items:RecentSearchItem[]}>{
 const raw=rawPayload&&typeof rawPayload==='object'&&!Array.isArray(rawPayload)?rawPayload as Record<string,unknown>:null;
 if(!raw)throw new ApiError(422,'invalid_recent_search');
 const allowed=['href','kind','label'];
 if(Object.hasOwn(raw,'meta'))allowed.push('meta');
 if(Object.hasOwn(raw,'mediaKey'))allowed.push('mediaKey');
 const body=ensureObject(raw,allowed);
 const kind=typeof body.kind==='string'&&VALID_KINDS.has(body.kind as RecentSearchKind)?body.kind as RecentSearchKind:null;
 const href=typeof body.href==='string'?body.href.trim():'';
 const label=cleanText(body.label,160);
 const meta=Object.hasOwn(body,'meta')?cleanText(body.meta,120):'';
 const mediaKey=Object.hasOwn(body,'mediaKey')&&typeof body.mediaKey==='string'?body.mediaKey.trim():'';
 if(!kind||!isValidHref(href,kind)||!label||!isValidMediaKey(mediaKey,kind)){
  throw new ApiError(422,'invalid_recent_search');
 }
 if(Object.hasOwn(body,'meta')&&typeof body.meta!=='string')throw new ApiError(422,'invalid_recent_search');
 if(Object.hasOwn(body,'mediaKey')&&typeof body.mediaKey!=='string')throw new ApiError(422,'invalid_recent_search');
 const usedAt=Number.isSafeInteger(nowMs)&&nowMs>0?nowMs:Date.now();
 await db.batch([
  db.prepare(
   `INSERT INTO account_recent_searches (account_id,href,kind,label,meta,media_key,used_at)
    VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(account_id,href) DO UPDATE SET
     kind=excluded.kind,
     label=excluded.label,
     meta=excluded.meta,
     media_key=excluded.media_key,
     used_at=excluded.used_at`
  ).bind(accountId,href,kind,label,meta,mediaKey,usedAt),
  db.prepare(
   `DELETE FROM account_recent_searches
    WHERE account_id=? AND href NOT IN (
     SELECT href FROM account_recent_searches
     WHERE account_id=?
     ORDER BY used_at DESC, href ASC
     LIMIT ?
    )`
  ).bind(accountId,accountId,MAX_RECENT_SEARCHES)
 ]);
 return readAccountRecentSearches(db,accountId);
}

export async function removeAccountRecentSearch(
 db:Database,
 accountId:string,
 rawPayload:unknown
):Promise<{items:RecentSearchItem[]}>{
 const raw=rawPayload&&typeof rawPayload==='object'&&!Array.isArray(rawPayload)?rawPayload as Record<string,unknown>:null;
 if(!raw)throw new ApiError(422,'invalid_recent_search');
 if(Object.hasOwn(raw,'clearAll')){
  const body=ensureObject(raw,['clearAll']);
  if(body.clearAll!==true)throw new ApiError(422,'invalid_recent_search');
  await db.prepare('DELETE FROM account_recent_searches WHERE account_id=?').bind(accountId).run();
  return {items:[]};
 }
 const body=ensureObject(raw,['href']);
 const href=typeof body.href==='string'?body.href.trim():'';
 if(!href||href.length>160||!href.startsWith('/'))throw new ApiError(422,'invalid_recent_search');
 await db.prepare('DELETE FROM account_recent_searches WHERE account_id=? AND href=?').bind(accountId,href).run();
 return readAccountRecentSearches(db,accountId);
}
