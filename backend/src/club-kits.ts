/** Local Kit Editor custody of club kits. Visual only: no gameplay, economy or contract authority. */
import clubs from '../../data/clubs.json' with {type:'json'};
import participants from '../catalogues/season-1.participants.json' with {type:'json'};
import {KIT_PLAYERS,defaultKits,validateKits} from '../../kit-editor/kit-model.mjs';
import {ApiError} from './errors.ts';
import type {Database} from './database.ts';
import type {AdminSession} from './auth.ts';
import {abortUnless,sessionGuard} from './command-guards.ts';

const catalogue=new Map(clubs.map(c=>[c.countryId+'-'+c.clubId,c] as const));
const leagues=new Map(participants.bindings.filter(b=>!b.competitionId.startsWith('int-'))
 .flatMap(b=>b.clubIds.map(id=>[id,b.competitionId] as const)));
const list=Object.freeze([...catalogue].map(([clubKey,c])=>Object.freeze({clubKey,name:c.primaryName,
 primaryColor:c.primaryColor.toUpperCase(),secondaryColor:c.secondaryColor.toUpperCase(),league:leagues.get(clubKey)??null})));
const invalid=()=>new ApiError(422,'invalid_club_kits');
const LATEST='SELECT version,kits_json FROM club_kit_versions WHERE club_key=? ORDER BY version DESC LIMIT 1';
type Row={version:number;kits_json:string};
const schema=async <T>(work:()=>Promise<T>):Promise<T>=>{
 try{return await work()}
 catch(error){
  if(/\bno such table:\s*(?:main\.)?club_kit_versions\b/i.test(String(error instanceof Error?error.message:error)))
   throw new ApiError(503,'club_kits_schema_unavailable');
  throw error;
 }
};
const latest=(db:Database,key:string)=>schema(()=>db.prepare(LATEST).bind(key).first<Row>());
/** The editor still opens on a database without the kit table: starting kits, nothing to save into. */
const current=async(db:Database,key:string)=>{
 try{return {row:await latest(db,key),savable:true}}
 catch(error){
  if(error instanceof ApiError&&error.code==='club_kits_schema_unavailable')return {row:null,savable:false};
  throw error;
 }
};

export const readKitClubs=()=>({clubs:list});

/** Current kits plus the signed players whose photo can wear them; the first catalogue player is the fallback. */
export async function readClubKits(db:Database,search:string){
 const params=new URLSearchParams(search),key=params.get('club')??'',club=catalogue.get(key);
 if(!club||search!=='?club='+key)throw invalid();
 const marks=KIT_PLAYERS.map(()=>'?').join(',');
 const [{row,savable},signed]=await Promise.all([current(db,key),db.prepare(
  "SELECT p.id,json_extract(p.payload_json,'$.display_name') AS name FROM player_signed_contracts c "+
  'JOIN generated_players p ON p.id=c.player_id '+
  'WHERE c.club_key=? AND c.closed_tick IS NULL AND c.world_generation=(SELECT generation FROM world_state WHERE id=1) '+
  'AND p.id IN ('+marks+') ORDER BY p.id'
 ).bind(key,...KIT_PLAYERS).all<{id:number;name:string|null}>()]);
 let players=signed.results;
 if(!players.length){
  const id=KIT_PLAYERS[0]!;
  const found=await db.prepare("SELECT json_extract(payload_json,'$.display_name') AS name FROM generated_players WHERE id=?")
   .bind(id).first<{name:string|null}>();
  players=[{id,name:found?.name??null}];
 }
 let kits=defaultKits(club);
 if(row){
  // Colours follow the official club identity, so a stored kit may only be shown while it is still within the rules.
  const stored=validateKits(club,JSON.parse(row.kits_json));
  if(!stored)throw new ApiError(503,'club_kits_unavailable');
  kits=stored;
 }
 return {clubKey:key,version:row?.version??0,savable,kits,signed:signed.results.length>0,players:players.map(p=>({id:p.id,name:p.name}))};
}

export async function saveClubKits(db:Database,session:AdminSession,input:unknown,now:number){
 if(!input||typeof input!=='object'||Array.isArray(input))throw invalid();
 const o=input as Record<string,unknown>,club=typeof o.clubKey==='string'?catalogue.get(o.clubKey):undefined;
 if(Object.keys(o).sort().join(',')!=='clubKey,expectedVersion,kits'||!club||
  !Number.isSafeInteger(o.expectedVersion)||Number(o.expectedVersion)<0||Number(o.expectedVersion)>2147483646)throw invalid();
 const kits=validateKits(club,o.kits);
 if(!kits)throw invalid();
 const key=o.clubKey as string,expected=Number(o.expectedVersion),text=JSON.stringify(kits),stale=()=>new ApiError(409,'stale_club_kits');
 const before=await latest(db,key);
 if((before?.version??0)!==expected)throw stale();
 if(before?.kits_json===text)return {clubKey:key,version:expected,kits};
 const version=expected+1;
 try{
  await db.batch([
   sessionGuard(db,session,now),
   abortUnless(db,'SELECT 1 WHERE (SELECT COALESCE(MAX(version),0) FROM club_kit_versions WHERE club_key=?)=?',[key,expected]),
   db.prepare('INSERT INTO club_kit_versions(club_key,version,kits_json,actor_id,created_at_ms) VALUES(?,?,?,?,?)')
    .bind(key,version,text,session.unified!.playerId,now)
  ]);
 }catch(error){
  if(((await latest(db,key))?.version??0)!==expected)throw stale();
  if(error instanceof ApiError)throw error;
  throw new ApiError(503,'club_kits_unavailable');
 }
 return {clubKey:key,version,kits};
}
