/** Local Kit Editor custody of club kits. Visual only: no gameplay, economy or contract authority. */
import clubs from '../../data/clubs.json' with {type:'json'};
import participants from '../catalogues/season-1.participants.json' with {type:'json'};
import {defaultKits,storedKits,validateKits} from '../../kit-editor/kit-model.mjs';
import {approvedDevPortraitSha256} from '../../tools/approved-dev-portraits.mjs';
import {CURRENT_PLAYER_CONTRACTS_SQL} from './effective-player-contracts.mjs';
import {ApiError} from './errors.ts';
import type {Database} from './database.ts';
import type {AdminSession} from './auth.ts';
import {abortUnless,sessionGuard} from './command-guards.ts';
import {archivedPlayerIds,type PortraitArchiveEnv} from './player-portrait-archive.ts';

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

/** Current kits and released portrait candidates from effective signed terms. The renderer checks garment compatibility. */
export async function readClubKits(db:Database,search:string,env:PortraitArchiveEnv={}){
 const params=new URLSearchParams(search),key=params.get('club')??'',club=catalogue.get(key);
 if(!club||search!=='?club='+key)throw invalid();
 const [{row,savable},approved]=await Promise.all([current(db,key),db.prepare(
  `SELECT p.id,json_extract(p.payload_json,'$.display_name') AS name,c.club_key AS clubKey
    FROM player_portrait_profiles portrait
    JOIN generated_players p ON p.id=portrait.player_id
    JOIN ${CURRENT_PLAYER_CONTRACTS_SQL} c ON c.player_id=p.id
    WHERE p.world_generation=(SELECT generation FROM world_state WHERE id=1)
      AND portrait.status='approved'
      AND ((portrait.schema_version='player-portraits-v5' AND portrait.prompt_version='player-portrait-v4.2')
     OR (portrait.schema_version='player-portraits-v6' AND portrait.prompt_version='player-portrait-v4.3'))
      AND portrait.asset_key=('assets/players/portraits/' || p.id || '.webp')
    ORDER BY p.id`
 ).all<{id:number;name:string|null;clubKey:string}>()]);
 // The canonical DEV release registry and the photo archive are the second fence, not a Kit Editor player catalogue.
 // Do not expose a portrait solely because a D1 row says it is approved.
 const released=(p:{id:number})=>Object.hasOwn(approvedDevPortraitSha256,String(p.id));
 const archived=approved.results.every(released)?new Set<number>():await archivedPlayerIds(env);
 const candidates=approved.results.filter(p=>released(p)||archived.has(p.id));
 const identity=({id,name}:{id:number;name:string|null})=>({id,name});
 const players=candidates.filter(p=>p.clubKey===key).map(identity);
 const fallbackPlayers=candidates.filter(p=>p.clubKey!==key).map(identity);
 let kits=defaultKits(club);
 if(row){
  // Colours follow the official club identity, so a stored kit may only be shown while it is still within the rules.
  const stored=storedKits(club,JSON.parse(row.kits_json));
  if(!stored)throw new ApiError(503,'club_kits_unavailable');
  kits=stored;
 }
 return {clubKey:key,version:row?.version??0,savable,kits,signed:players.length>0,players,fallbackPlayers};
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
