// Node 22 type-strip compatible; no generator, progression or fixture invoked at import.
import {generateTrialWithCatalog,calculatePositionSuitability,ATTRIBUTES} from '../../backend/src/players-generator-core.mjs';
import {loadRuntimePlayerCatalog} from '../../backend/src/players-catalog.mjs';
import {resolveCatalogueNameOrigins} from '../../backend/src/player-portrait-name-origins.mjs';
import {buildFamilyV42PortraitSnapshotForPlayer} from '../../backend/src/player-portrait-family-v42.mjs';
import {initializeProgression,applyAttributeXP} from '../../backend/src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets,sportingReferenceFactors,PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS} from '../../backend/src/domain/progression/numerical-rules.ts';
import {allocateNaturalExperience,allocatePositionExperience,createNaturalAllocationRules} from '../../backend/src/domain/progression/position-allocation.ts';
import {planDailyProgressionAllocations} from './daily-adapter.ts';
import './config.js';
import './core.js';
const C=globalThis.ECOV2;
const need=(v,m)=>{if(!v)throw Error(m);};
let playerCatalog;
function getPlayerCatalog(){
 // The generator only reads the catalog. Keep it private to the adapter.
 return playerCatalog??=loadRuntimePlayerCatalog();
}

export function generateC01Age16(slot,target,seed,aptitude){
 need(slot.age>=16&&slot.age<=39&&typeof seed==='string'&&seed.length>0,'slot');
 const [countryId,clubId]=slot.club.split('-');
 const options={count:1,seed,age:16,club:{countryId,clubId:Number(clubId)},primaryPosition:slot.role,primarySuitability:target,secondaryPositionPolicy:'c01',positionRelationship:'c01',goalkeeperSuitability:'70-30',attributeDispersion:'marked',birthplaceEnabled:true};
 if(aptitude!==undefined)options.developmentAptitude=aptitude;
 const p=generateTrialWithCatalog(options,getPlayerCatalog()).candidates[0];
 need(p.primary_position===slot.role&&ATTRIBUTES.every(a=>Number.isInteger(p.attributes[a])&&p.attributes[a]>=1&&p.attributes[a]<=95),'C01 output');
 return p;
}
export function syntheticDraw(rootSeed,domain){
 return async r=>{
  const d=await C.streamDigest(rootSeed,domain,[r.identity.originGeneration,r.identity.playerId,r.rulesetVersion,r.attribute,r.kind,r.sequence,r.attempt,r.lane],0);
  return new DataView(d.buffer,d.byteOffset,d.byteLength).getUint32(0,false);
 };
}
export async function initializeSynthetic(player,identity,seed){
 return initializeProgression(player.attributes,identity,createNumericalProgressionRuleset(),syntheticDraw(seed,'progression-state'));
}
export async function dailySynthetic(player,initialSuitability,privateState,day,training,seed){
 if(day===56)return {status:'BLOCKED',reason:'transition has no XP'};
 const plan=planDailyProgressionAllocations(player,initialSuitability,day,training);
 const amounts=Object.fromEntries(ATTRIBUTES.map(a=>[a,plan.components.reduce((s,c)=>s+c.allocated[a],0)]));
 const result=await applyAttributeXP(player.attributes,privateState,amounts,createNumericalProgressionRuleset(),syntheticDraw(seed,'progression-state'));
 return {plan,result};
}
export function administrativeB1(player,initialSuitability,proof){
 need(proof.scope==='synthetic-CC-only'&&proof.verified===true&&proof.kind==='administrative-forfeit','administrative evidence');
 need(['winner-starter','winner-bench','other'].includes(proof.exposure),'exposure');
 const ref=seasonProgressionBudgets(initialSuitability,player.developmentAptitude,player.age,player.primaryPosition).sporting/25;
 const attrs=player.attributes,rules=createNaturalAllocationRules(PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS);
 const attendance=allocateNaturalExperience(proof.exposure==='other'?0:Math.round(ref*.1),attrs,player.primaryPosition,player.secondaryPositions,rules);
 if(proof.exposure!=='winner-starter')return {attendance,appearance:null,time:null,administrative:true,playedMinutes:null};
 const own=Math.max(1,Math.min(99,calculatePositionSuitability(attrs,player.primaryPosition,'70-30')));
 let opponent;
 if(proof.opponentKind==='verified-XI')opponent=proof.opponentStrength;
 else {need(proof.opponentKind==='attested-impossible-XI','opponent evidence HOLD');opponent=own;}
 const f=sportingReferenceFactors(own,opponent,6,88);
 return {attendance,appearance:allocatePositionExperience(Math.round(ref*f.appearance),attrs,proof.position,PROGRESSION_ROLE_WEIGHTS),time:allocatePositionExperience(Math.round(ref*f.minutes),attrs,proof.position,PROGRESSION_ROLE_WEIGHTS),administrative:true,playedMinutes:null};
}
export function ordinarySporting(){return {status:'BLOCKED',reason:'A3 deferred'};}

export function generateAcademyCandidate(club,target,seed){
 const [countryId,clubId]=club.split('-');
 const p=generateTrialWithCatalog({count:1,seed,age:16,club:{countryId,clubId:Number(clubId)},primarySuitability:target,secondaryPositionPolicy:'c01',positionRelationship:'c01',goalkeeperSuitability:'70-30',attributeDispersion:'marked',birthplaceEnabled:true},getPlayerCatalog()).candidates[0];
 need(ATTRIBUTES.every(a=>Number.isInteger(p.attributes[a])&&p.attributes[a]>=1&&p.attributes[a]<=95),'C01 academy profile');
 return p;
}
export async function syntheticPortrait(raw,numericId){
 // Frozen V4.2 reference: the simulator keeps it even though new players start with V4.4.
 // This is a synthetic reference snapshot, not an actual image or permanent ID.
 return buildFamilyV42PortraitSnapshotForPlayer({...raw,id:numericId,name_origins:resolveCatalogueNameOrigins(raw)},2);
}
