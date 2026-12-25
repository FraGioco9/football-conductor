/** #1153 — V4.4: the V4.3 catalogue with origin-aware weights.
 * Skin, hair texture, hair colour and eye colour follow the player's family
 * background again, as in V4.2: main background 85%, other nationality 15%.
 * Every other feature and the physique stay independent of the origin.
 * No D1, image provider, allocation, or player/contract generation.
 */
import {PORTRAIT_DEMONYMS} from './player-portrait-demonyms.mjs';
import {V43_TRAITS} from './player-portrait-v43-catalog.mjs';
import {defineAppearanceRevision,renderVersionedAppearancePrompt as renderEarlierAppearancePrompt} from './player-portrait-v43.mjs';

export const V44_SCHEMA_VERSION='player-portraits-v7';
export const V44_PROMPT_VERSION='player-portrait-v4.4';
export const V44_IDENTITY_VERSION=4;
export const V44_SEED_DOMAIN='football-conductor:portrait-identity:v4.4:domain-v4';
const MAIN_SHARE=.85;

// Broad fictional casting weights, not census data or ethnicity probabilities.
// One weight per V4.3 catalogue row, in catalogue order, each axis summing to
// 100. Every option stays possible everywhere. hairColor lists the 13 natural
// colours; the catalogue's 5% of dyed styles is the same for every origin.
export const V44_ORIGIN_WEIGHTS=Object.freeze({
 northernEurope:{
  complexion:[13,15,14,14,11,8,6,5,4,3,2,1.5,1,1,1,.5],
  eyeColor:[6,12,15,9,2,12,9,6,12,12,4,1],
  hairTexture:[20,24,9,17,12,6,5,3,2,1,.6,.4],
  hairColor:[8,20,18,13,10,6,6,3,2.5,3,3,1,1.5]
 },
 mediterranean:{
  complexion:[1,3,3,9,11,14,18,12,14,7,3,2,1,1,.5,.5],
  eyeColor:[20,30,22,9,3,7,3,1.5,1.5,1.5,.5,1],
  hairTexture:[11,20,9,19,17,10,7,3.5,2,.8,.4,.3],
  hairColor:[33,33,13,5,2.5,1,.7,.8,.3,4,.7,.7,.3]
 },
 northAfrica:{
  complexion:[.5,1,1,3,5,7,12,12,17,15,11,8,4,2,1,.5],
  eyeColor:[33,33,18,6,3,3,1.5,.6,.6,.5,.3,.5],
  hairTexture:[5,10,8,13,16,14,12,10,7,3,1.3,.7],
  hairColor:[52,30,6,1.8,.6,.3,.2,.4,.2,3,.2,.2,.1]
 },
 westCentralAfrica:{
  complexion:[.2,.2,.2,.4,.5,.5,.5,1,1,1.5,3,8,17,27,24,15],
  eyeColor:[62,29,6,1,.5,.5,.2,.2,.2,.1,.1,.2],
  hairTexture:[.3,.4,.3,.5,.5,1,2,5,13,16,29,32],
  hairColor:[78,13,1.5,.3,.1,.1,.1,.2,.1,1,.1,.4,.1]
 },
 eastAsia:{
  complexion:[3,9,6,16,18,24,9,8,3,2,1,.4,.2,.2,.1,.1],
  eyeColor:[58,31,7,1.5,.5,.6,.3,.2,.3,.2,.2,.2],
  hairTexture:[16,36,28,9,5,2,1.5,1,.6,.4,.3,.2],
  hairColor:[73,18,1.8,.4,.1,.1,.1,.2,.1,.8,.1,.2,.1]
 },
 latinAmerica:{
  complexion:[1,2,2,5,8,10,12,12,13,12,9,6,3,2.5,1.5,1],
  eyeColor:[30,34,19,6,2.5,3.5,1.5,.8,.8,.7,.4,.8],
  hairTexture:[8,19,14,14,14,8,8,6,4,2.5,1.5,1],
  hairColor:[46,31,8,2.5,1,.5,.4,.6,.3,3.5,.4,.6,.2]
 }
});
// Countries not listed (BRA FRA USA CAN AUS RSA) keep the worldwide V4.3 mix.
const REGIONS={
 northernEurope:'ENG SCO WAL GER NED BEL DEN NOR SWE AUT SUI POL HUN SVK RUS UKR',
 mediterranean:'ITA ESP POR GRE TUR IRN CRO SRB ARG URU',
 northAfrica:'MAR ALG EGY',
 westCentralAfrica:'NGA SEN CIV MLI CMR COD',
 eastAsia:'JPN KOR',
 latinAmerica:'MEX COL ECU PAR PAN VEN CHI'
};
const regionOf=new Map(Object.entries(REGIONS).flatMap(([region,codes])=>codes.split(' ').map(code=>[code,region])));
const AXES=['complexion','eyeColor','hairTexture','hairColor'];
const otherNationality=s=>s.family_background===s.nationality?s.secondary_nationality:s.nationality;

function weightsFor(country,axis){
 const catalogue=V43_TRAITS[axis].map(row=>row[1]),regional=V44_ORIGIN_WEIGHTS[regionOf.get(country)]?.[axis];
 return regional?[...regional,...catalogue.slice(regional.length)]:catalogue;
}
export function originWeightedRows(base){
 const other=otherNationality(base)??base.family_background;
 return Object.fromEntries(AXES.map(axis=>{
  const main=weightsFor(base.family_background,axis),second=weightsFor(other,axis);
  return [axis,V43_TRAITS[axis].map(([text,,tag],i)=>[text,main[i]*MAIN_SHARE+second[i]*(1-MAIN_SHARE),tag])];
 }));
}
/** "Italian family background with some Spanish heritage": the wording of the main origin. */
export function familyBackground(s){
 const other=otherNationality(s);
 return PORTRAIT_DEMONYMS[s.family_background]+' family background'+(other?' with some '+PORTRAIT_DEMONYMS[other]+' heritage':'');
}
function opening(s){
 return 'Unretouched documentary photograph of exactly one fictional adult male association footballer in his early twenties, of '+
  familyBackground(s)+
  '. An ordinary real-looking athlete, not a fashion model. His overall look is believable for that background, without caricature. '+
  'Follow each frozen visible feature below specifically: where they differ from the background, the listed features win.';
}

const V44=defineAppearanceRevision({label:'v44',schemaVersion:V44_SCHEMA_VERSION,promptVersion:V44_PROMPT_VERSION,
 identityVersion:V44_IDENTITY_VERSION,seedDomain:V44_SEED_DOMAIN,weightedRows:originWeightedRows,opening});
export const buildV44PortraitSnapshotForPlayer=V44.build;
export const validateV44PortraitSnapshot=V44.validate;
export const renderV44PortraitPromptFromSnapshot=V44.render;

/** Complete version dispatch: V4.2 and V4.3 snapshots keep their own renderers. */
export async function renderVersionedAppearancePrompt(snapshot){
 if(snapshot?.schema_version===V44_SCHEMA_VERSION&&snapshot?.prompt_version===V44_PROMPT_VERSION)
  return renderV44PortraitPromptFromSnapshot(snapshot);
 return renderEarlierAppearancePrompt(snapshot);
}
