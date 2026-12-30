/** #1153 — V4.3 appearance revision, pure and opt-in until storage admission.
 * Reuses V4.2 identity context validation and the existing athletic classifier.
 * No D1, image provider, allocation, or player/contract generation.
 */
import {V4_BODY_ARCHETYPES} from './player-portrait-core.mjs';
import {buildFamilyV42PortraitSnapshotForPlayer,renderFamilyV42PortraitPromptFromSnapshot,
 FAMILY_V42_SCHEMA_VERSION,FAMILY_V42_PROMPT_VERSION} from './player-portrait-family-v42.mjs';
import {PORTRAIT_IMAGE_SIZE_TEXT,PORTRAIT_FRAME_VISUAL_GUIDANCE} from './player-portrait-image-size.mjs';
import {V43_TRAITS,V43_STYLES,V43_BALD,V43_BODY_VARIANTS,V43_TRAIT_KEYS} from './player-portrait-v43-catalog.mjs';

export const V43_SCHEMA_VERSION='player-portraits-v6';
export const V43_PROMPT_VERSION='player-portrait-v4.3';
export const V43_IDENTITY_VERSION=3;
export const V43_SEED_DOMAIN='football-conductor:portrait-identity:v4.3:domain-v3';
const FIELDS=['schema_version','prompt_version','identity_version','player_id','nationality','secondary_nationality',
 'name_origins','family_background','appearance_traits','appearance_fingerprint','body_profile','body_variation'].sort();
const NEUTRAL={strength:58,speed:58,stamina:58,agility:58};
const sha=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');

// Named independent entropy domains ensure a future axis cannot silently
// shift other draws. Each revision owns one seed domain, frozen forever.
async function namedRolls(seedDomain,id){
 const keys=[...V43_TRAIT_KEYS,'body_variation'];
 const rolls=await Promise.all(keys.map(async key=>{
  const bytes=await sha([seedDomain,id,key].join(':'));
  return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0,false)/4294967296;
 }));
 return Object.fromEntries(keys.map((key,i)=>[key,rolls[i]]));
}
function choose(rows,roll){
 if(rows.length===0)throw new TypeError('empty_v43_compatible_pool');
 let cut=roll*rows.reduce((n,row)=>n+row[1],0);
 for(const row of rows){if(cut<row[1])return row;cut-=row[1];}
 return rows.at(-1);
}
function rowFor(key,value){
 const row=V43_TRAITS[key].find(row=>row[0]===value);
 if(!row)throw new TypeError('unknown_v43_trait_'+key);
 return row;
}
function faceWidth(face){
 const group=rowFor('face',face)[2];
 if(['heart','diamond'].includes(group)||face.startsWith('narrow '))return 'narrow';
 if(['square','pear','trap'].includes(group)||face.startsWith('broad '))return 'wide';
 return 'medium';
}
export function compatibleV43Jaw(face,jaw){
 const width=faceWidth(face),tag=rowFor('jaw',jaw)[2];
 return width==='medium'||tag==='medium'||width===tag;
}
export function compatibleV43Chin(face,jaw,chin){
 const tag=rowFor('chin',chin)[2],width=faceWidth(face),j=rowFor('jaw',jaw)[2];
 return (tag==='medium'||width==='medium'||tag===width)&&(tag==='medium'||j==='medium'||tag===j);
}
export function compatibleV43Styles(length,texture,density){
 if(length==='bald')return Object.freeze([V43_BALD.hairStyle]);
 const group=rowFor('hairTexture',texture)[2];
 const options=V43_STYLES[length]?.[group];
 if(!options)throw new TypeError('unknown_v43_hair_length');
 // Low-density hair can still be long or textured, but avoid intentionally
 // voluminous or tension-heavy styling on sparse or thinning hair.
 if(rowFor('hairDensity',density)[2]!=='thin')return options;
 return Object.freeze(options.filter(style=>!/\b(afro|high-top|braids|cornrows|twists)\b/i.test(style)));
}
function bodyDetail(body,roll){
 const options=V43_BODY_VARIANTS[body];
 if(!options)throw new TypeError('invalid_v43_body_profile');
 return options[Math.floor(roll*options.length)];
}
async function canonicalFace(id,seedDomain,weightedRows){
 const rolls=await namedRolls(seedDomain,id),traits={};
 for(const key of Object.keys(V43_TRAITS)){
  const rows=weightedRows[key]??V43_TRAITS[key];
  let eligible=rows;
  if(key==='jaw')eligible=rows.filter(row=>compatibleV43Jaw(traits.face,row[0]));
  if(key==='chin')eligible=rows.filter(row=>compatibleV43Chin(traits.face,traits.jaw,row[0]));
  traits[key]=choose(eligible,rolls[key])[0];
 }
 if(traits.hairLength==='bald')Object.assign(traits,V43_BALD);
 else{
  const styles=compatibleV43Styles(traits.hairLength,traits.hairTexture,traits.hairDensity);
  if(!styles.length)throw new TypeError('empty_v43_style_pool');
  traits.hairStyle=styles[Math.floor(rolls.hairStyle*styles.length)];
 }
 // Hash visible traits only, not the player ID or citizenship: duplicate
 // descriptions would therefore be detectable rather than hidden by ID salts.
 return {appearance_traits:Object.freeze(traits),
  appearance_fingerprint:hex(await sha(JSON.stringify(traits))).slice(0,16),bodyRoll:rolls.body_variation};
}

/** The frozen visible details of one snapshot, grouped and worded as in every prompt. */
export function appearanceFeatures(s){
 const t=s.appearance_traits,list=(...parts)=>parts.join('; ');
 return Object.freeze({
  face:list(t.face,t.cheekFullness,t.forehead,t.jaw,t.chin,t.ears),
  eyesAndBrows:list(t.eyeColor,t.eyeShape,t.eyeSpacing,t.eyebrows),
  nose:list(t.noseBridge,t.noseTip),mouth:list(t.mouth,t.lips),
  skin:list(t.complexion,t.skinTexture,t.skinMark),facialHair:t.facialHair,
  hair:t.hairLength==='bald'?'naturally bald scalp; no scalp hair or visible hairline':
   list(t.hairLength+' length',t.hairTexture+' texture',t.hairColor+' color',t.hairDensity,t.hairline,t.hairStyle),
  physique:list(s.body_profile,s.body_variation)
 });
}

/** Wording shared by every catalogue-based revision; only the opening differs. */
function appearancePrompt(opening,s){
 const f=appearanceFeatures(s);
 return [
  opening,
  'Face: '+f.face+'.',
  'Eyes and brows: '+f.eyesAndBrows+'.',
  'Nose: '+f.nose+'. Mouth: '+f.mouth+'.',
  'Skin: '+f.skin+'. Facial hair: '+f.facialHair+'.',
  'Hair: '+f.hair+'.',
  'Physique: '+f.physique+'. Natural footballer proportions, unretouched skin, no exaggerated bodybuilding definition.',
  'Pose: perfectly front-facing, head and shoulders level, direct eye contact, neutral closed mouth, arms hanging down and slightly separated from the torso. Frame from just above all hair to upper-mid thigh; centered with transparent side clearance.',
  'Wear a plain neutral-white regular-fit short-sleeved football jersey with simple crew neck, clean hems, worn over plain dark charcoal (#333333) normal-length football shorts. Natural folds, neutral gray shadows, no blue cast. No crest, logos, trim, text, props or numbers.',
  'Soft neutral daylight. Source exact '+PORTRAIT_IMAGE_SIZE_TEXT+' vertical 3:4 PNG with genuine RGBA transparency, no scenery, shadow, checkerboard, or halo. '+PORTRAIT_FRAME_VISUAL_GUIDANCE,
  'Exactly one person and one independent image. Never substitute a previous player, generic face or other reference.'
 ].join('\n\n');
}

/** One immutable appearance revision over the shared V4.3 catalogue.
 * weightedRows(base) may replace the weights of selected axes from the frozen
 * identity context; opening(snapshot) is the first prompt paragraph.
 * build: caller provides an allocated ID and frozen initial physical attributes.
 * Approved snapshots must NEVER pass through a builder in a migration.
 */
export function defineAppearanceRevision({label,schemaVersion,promptVersion,identityVersion,seedDomain,weightedRows,opening}){
 const face=base=>canonicalFace(base.player_id,seedDomain,weightedRows(base));
 async function build(player){
  const base=await buildFamilyV42PortraitSnapshotForPlayer(player,2);
  const {appearance_traits,appearance_fingerprint,bodyRoll}=await face(base);
  return Object.freeze({schema_version:schemaVersion,prompt_version:promptVersion,
   identity_version:identityVersion,player_id:base.player_id,nationality:base.nationality,
   secondary_nationality:base.secondary_nationality,name_origins:base.name_origins,
   family_background:base.family_background,appearance_traits,appearance_fingerprint,
   body_profile:base.body_profile,body_variation:bodyDetail(base.body_profile,bodyRoll)});
 }
 async function validate(snapshot){
  if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||
   snapshot.schema_version!==schemaVersion||snapshot.prompt_version!==promptVersion||
   snapshot.identity_version!==identityVersion||
   Object.keys(snapshot).sort().join(',')!==FIELDS.join(',')||
   !V4_BODY_ARCHETYPES.includes(snapshot.body_profile))throw new TypeError(`invalid_${label}_snapshot`);
  const base=await buildFamilyV42PortraitSnapshotForPlayer({id:snapshot.player_id,
   nationality:snapshot.nationality,secondary_nationality:snapshot.secondary_nationality,
   name_origins:snapshot.name_origins,attributes:NEUTRAL},2);
  const expected=await face(base);
  if(snapshot.secondary_nationality!==base.secondary_nationality||
   JSON.stringify(snapshot.name_origins)!==JSON.stringify(base.name_origins)||
   snapshot.family_background!==base.family_background||
   snapshot.appearance_fingerprint!==expected.appearance_fingerprint||
   JSON.stringify(snapshot.appearance_traits)!==JSON.stringify(expected.appearance_traits)||
   snapshot.body_variation!==bodyDetail(snapshot.body_profile,expected.bodyRoll))
   throw new TypeError(`noncanonical_${label}_snapshot`);
  return snapshot;
 }
 /** Pure prompt, no image call. */
 async function render(snapshot){
  const valid=await validate(snapshot);
  return appearancePrompt(opening(valid),valid);
 }
 return Object.freeze({build,validate,render});
}

// V4.3: all visible facial traits are independent of citizenship and names;
// the family context is stored metadata, not a visual instruction.
const V43=defineAppearanceRevision({label:'v43',schemaVersion:V43_SCHEMA_VERSION,promptVersion:V43_PROMPT_VERSION,
 identityVersion:V43_IDENTITY_VERSION,seedDomain:V43_SEED_DOMAIN,weightedRows:()=>({}),
 opening:()=>'Unretouched documentary photograph of exactly one fictional adult male association footballer in his early twenties. An ordinary real-looking athlete, not a fashion model. Follow each frozen visible feature specifically; do not infer anatomy from nationality, name, club or position.'});
export const buildV43PortraitSnapshotForPlayer=V43.build;
export const validateV43PortraitSnapshot=V43.validate;
export const renderV43PortraitPromptFromSnapshot=V43.render;

/** V4.2/V4.3 dispatch. Consumers use the complete one in player-portrait-v44.mjs.
 * The V4.2 renderer is invoked unchanged for every historical snapshot.
 */
export async function renderVersionedAppearancePrompt(snapshot){
 if(snapshot?.schema_version===FAMILY_V42_SCHEMA_VERSION&&snapshot?.prompt_version===FAMILY_V42_PROMPT_VERSION)
  return renderFamilyV42PortraitPromptFromSnapshot(snapshot);
 if(snapshot?.schema_version===V43_SCHEMA_VERSION&&snapshot?.prompt_version===V43_PROMPT_VERSION)
  return renderV43PortraitPromptFromSnapshot(snapshot);
 throw new TypeError('unsupported_appearance_snapshot_version');
}
