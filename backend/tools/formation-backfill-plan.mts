/** GEN-FORMATION-01: read-only export and one-time JSON plan. No write API. */
import type {Database} from '../src/database.ts';
import {readWorld} from '../src/world-repository.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL} from '../src/effective-player-contracts.mjs';
import {backfillFormationClubs,isFormationClubId} from '../src/player-formation-club.mjs';

type SourceRow={id:number;batch_id:string;world_generation:string;entry_season:number;created_at:number;payload_json:string;clubKey:string|null};
type Payload={id:number;nationality:string;secondary_nationality?:string|null;formationClubId?:string|null};
type Projection={id:number;after_json:string;unchanged:number};
const insist=(ok:unknown,message:string)=>{if(!ok)throw Error(message)};
export type FormationScope='local'|'remote-dev';
export const formationPlanSchema=(scope:FormationScope)=>scope==='local'?'gen-formation-backfill-local-plan-v1':'gen-formation-backfill-remote-dev-plan-v1';
const PAGE=100;
async function snapshot(db:Database,scope:FormationScope){
 const world=await readWorld(db);
 const count=async()=>Number((await db.prepare('SELECT COUNT(*) AS n FROM generated_players').first<{n:number}>())?.n);
 const total=await count();
 insist(Number.isSafeInteger(total)&&total>=0,'invalid player count');
 const rows:SourceRow[]=[];
 let cursor=0;
 for(;;){
  // The remote correlated projection uses the same canonical effective relation,
  // but avoids materializing all contracts for every page. Count detects duplicates.
  const projection=scope==='remote-dev'
   ? `(SELECT json_array(COUNT(*),MIN(a.club_key)) FROM ${CURRENT_PLAYER_CONTRACTS_SQL} a WHERE a.player_id=p.id) AS effective`
   : 'a.club_key AS clubKey';
  const join=scope==='remote-dev'?'':`LEFT JOIN ${CURRENT_PLAYER_CONTRACTS_SQL} a ON a.player_id=p.id`;
  const page=(await db.prepare(`SELECT p.id,p.batch_id,p.world_generation,p.entry_season,p.created_at,p.payload_json,${projection}
   FROM generated_players p ${join}
   WHERE p.id>? ORDER BY p.id LIMIT ?`).bind(cursor,PAGE).all<SourceRow&{effective?:string}>()).results;
  for(const raw of page){
   let row:SourceRow=raw;
   if(scope==='remote-dev'){
    const {effective,...rest}=raw;
    const [n,k]=JSON.parse(effective??'null');
    insist((n===0&&k===null)||(n===1&&typeof k==='string'),'invalid effective contract cardinality');
    row={...rest,clubKey:k};
   }
   insist(Number.isSafeInteger(row.id)&&row.id>cursor,'duplicate or invalid player identity');
   cursor=row.id;rows.push(row);
  }
  if(page.length<PAGE)break;
  insist(rows.length<=total,'population changed during export');
 }
 insist(rows.length===total&&await count()===total&&JSON.stringify(await readWorld(db))===JSON.stringify(world),'local snapshot changed during export');
 return {world,rows};
}
function sourcePlayer(row:SourceRow){
 const p=JSON.parse(row.payload_json) as Payload;
 insist(p&&typeof p==='object'&&!Array.isArray(p)&&p.id===row.id&&typeof p.nationality==='string'&&p.nationality.length>0,'invalid persisted player');
 insist(p.secondary_nationality==null||typeof p.secondary_nationality==='string','invalid secondary nationality');
 insist(p.formationClubId==null||isFormationClubId(p.formationClubId),'invalid persisted formation club');
 insist(row.clubKey===null||isFormationClubId(row.clubKey),'invalid effective contract club');
 return {id:row.id,nationality:p.nationality,secondary_nationality:p.secondary_nationality,formationClubId:p.formationClubId,clubKey:row.clubKey};
}
export async function prepareFormationBackfillPlan(db:Database,rng:()=>number=Math.random,scope:FormationScope='local'){
 const before=await snapshot(db,scope);
 insist(before.rows.length>0,'no local players to export');
 const inputs=before.rows.map(sourcePlayer);
 const assigned=backfillFormationClubs(inputs,rng);
 const records: {id:number;batch_id:string;world_generation:string;entry_season:number;created_at:number;currentClubKey:string|null;formationClubId:string;beforePayloadJson:string;afterPayloadJson:string}[]=[];
 for(let offset=0;offset<before.rows.length;offset+=32){
  const rows=before.rows.slice(offset,offset+32);
  const proposed=rows.map((row,i)=>({id:row.id,before:row.payload_json,formationClubId:assigned.players[offset+i].formationClubId,preserve:inputs[offset+i].formationClubId!=null}));
  // SQLite JSON transformation executed as SELECT only. Keep the original text
  // verbatim for already assigned players. No JS reserialization of payload data.
  const projected=(await db.prepare(`WITH input AS (
   SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.before') AS before_json,
    json_extract(value,'$.formationClubId') AS formation_id,json_extract(value,'$.preserve') AS preserve
   FROM json_each(?)
  ), changed AS (
   SELECT id,before_json,CASE WHEN preserve THEN before_json ELSE json_set(before_json,'$.formationClubId',formation_id) END AS after_json
   FROM input
  ) SELECT id,after_json,json_remove(before_json,'$.formationClubId')=json_remove(after_json,'$.formationClubId') AS unchanged
   FROM changed ORDER BY id`).bind(JSON.stringify(proposed)).all<Projection>()).results;
  insist(projected.length===rows.length,'incomplete projection');
  for(let i=0;i<rows.length;i++){
   const row=rows[i],next=projected[i],id=proposed[i].formationClubId;
   insist(next.id===row.id&&next.unchanged===1&&isFormationClubId(id)&&JSON.parse(next.after_json).formationClubId===id,'payload preservation check failed');
   insist(!proposed[i].preserve||next.after_json===row.payload_json,'existing formation identity changed');
   records.push({id:row.id,batch_id:row.batch_id,world_generation:row.world_generation,entry_season:row.entry_season,created_at:row.created_at,currentClubKey:row.clubKey,formationClubId:id,beforePayloadJson:row.payload_json,afterPayloadJson:next.after_json});
  }
 }
 const after=await snapshot(db,scope);
 insist(JSON.stringify(before)===JSON.stringify(after),'local source changed during planning');
 return {schema:formationPlanSchema(scope),localOnly:scope==='local',applied:false,world:before.world,total:records.length,counts:assigned.counts,unrelatedFieldsUnchanged:true,sourceUnchanged:true,records};
}
