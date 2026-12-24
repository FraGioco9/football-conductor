/**
 * Owner-approved photographic wording for one player. It invents nothing: every
 * physical detail comes from the frozen snapshot saved at player admission.
 * The historical V4.2 prompt text stays untouched and acts as the validator here.
 */
import {PORTRAIT_IMAGE_SIZE} from './player-portrait-image-size.mjs';
import {FAMILY_V42_SCHEMA_VERSION,FAMILY_V42_PROMPT_VERSION} from './player-portrait-family-v42.mjs';
import {renderFamilyV42PortraitPromptFromSnapshot} from './player-portrait-relocated-v42.mjs';
import {renderVersionedAppearancePrompt} from './player-portrait-v43.mjs';

export const FLARE_PROMPT_VERSION='player-portrait-flare-v1';
const freeze=Object.freeze;
export const FLARE_DEMONYMS=freeze({
 ITA:'Italian',NGA:'Nigerian',FRA:'French',URU:'Uruguayan',GER:'German',ENG:'English',ESP:'Spanish',NED:'Dutch',
 POR:'Portuguese',BRA:'Brazilian',SEN:'Senegalese',CIV:'Ivorian',MAR:'Moroccan',EGY:'Egyptian',JPN:'Japanese',
 KOR:'South Korean',MEX:'Mexican',COL:'Colombian',ARG:'Argentine',SWE:'Swedish',POL:'Polish',TUR:'Turkish',
 IRN:'Iranian',USA:'American',RSA:'South African',AUS:'Australian',BEL:'Belgian',SUI:'Swiss',CRO:'Croatian',
 NOR:'Norwegian',DEN:'Danish',AUT:'Austrian',ECU:'Ecuadorian',CAN:'Canadian',ALG:'Algerian',PAR:'Paraguayan',
 RUS:'Russian',UKR:'Ukrainian',HUN:'Hungarian',WAL:'Welsh',COD:'Congolese',GRE:'Greek',CMR:'Cameroonian',
 SCO:'Scottish',SRB:'Serbian',SVK:'Slovak',PAN:'Panamanian',MLI:'Malian',VEN:'Venezuelan',CHI:'Chilean'
});
const SKIN=freeze({
 'very fair complexion':'very fair, pale skin, clearly light on the face, neck and arms, not tanned',
 'fair complexion':'fair, light skin on the face, neck and arms, not tanned, not olive',
 'light warm complexion':'light skin with a warm tone, not tanned',
 'light olive complexion':'light olive skin',
 'olive complexion':'olive skin',
 'medium golden-brown complexion':'medium golden-brown skin',
 'medium brown complexion':'medium brown skin',
 'warm tan complexion':'warm tan skin',
 'deep brown complexion':'deep brown, dark skin on the face, neck and arms',
 'very deep brown complexion':'very deep brown, very dark skin on the face, neck and arms'
});
const BODY=freeze({
 slim:'He has a naturally slender upper body: narrow relaxed shoulders, slim arms and no pronounced muscle definition.',
 'lean-fit':'He is slender: narrow shoulders, thin neck and slim arms, with the shirt hanging loose.',
 'average-fit':'He has an average everyday build: neither muscular nor thin, plain arms.',
 sturdy:'He is a fit footballer with a solid, stocky frame: broad chest and shoulders, slightly thick waist and neck, sturdy arms.',
 muscular:'He is a fit, clearly muscular footballer: developed natural shoulders and thick upper arms, not a bodybuilder.'
});
const HAIR_LENGTH=freeze({
 'very short':'very short hair',short:'short hair',
 medium:'medium-length hair reaching the top of the ears and part of the forehead, ending above the neck',
 longer:'longer hair covering the ears'
});
// Values missing from the maps below are already plain descriptions and are used as saved.
const FACE=freeze({
 'long oval face':'a long, narrow oval face',
 'asymmetric oval face':'an oval face with visibly uneven left and right halves',
 'triangular face':'a triangular face, wide at the forehead and narrow at the chin',
 'soft heart-shaped face':'a soft heart-shaped face, wide at the cheekbones with a small chin',
 'ordinary oval face':'an ordinary oval face',
 'broad face':'a broad, wide face'
});
const FACIAL_HAIR=freeze({
 'clean shaven':'clean shaven with smooth bare skin',
 'sparse facial hair':'only a few sparse, thin facial hairs on the chin and upper lip',
 'subtle mustache and stubble':'a subtle light moustache with light stubble',
 'natural short beard':'a natural short beard',
 'patchy short beard':'a patchy short beard',
 'short goatee':'a short goatee',
 'thin mustache':'a thin moustache'
});
const SKIN_MARK=freeze({
 'small natural facial mole':'a single small mole on one cheek and no other moles',
 'few tiny blemishes':'a few tiny red blemishes on the cheeks',
 'subtle acne marks':'faint acne marks on the cheeks',
 'no conspicuous facial mark':'',
 'small non-dramatic facial scar':'one small faint facial scar'
});
// The approved sturdy wording already covers this one; repeating it exaggerated the waist.
const REDUNDANT_VARIATION='a broader, naturally stocky torso with a softly rounded waist';
const POSE='Pose: facing the camera perfectly straight on, head level, nose and chest pointing at the lens, both ears equally visible, shoulders level, relaxed, arms hanging down and slightly separated from the torso so a narrow empty gap is visible on both sides. Neutral relaxed expression, mouth closed, eyes to the lens. Framed from just above the head to the upper-mid thigh, centred, with empty space above the head and on both sides.';
const CLOTHES='He wears a plain neutral-white regular-fit short-sleeved football jersey with a simple crew neck, clean sleeve hems, a clean lower hem worn over the shorts, natural fabric folds and neutral gray shadows, no blue cast. Plain dark charcoal (#333333) normal-length football shorts reaching just above the knee, their bottom hems below the frame. The boundary between white shirt and dark shorts is clear and distinct. No logo, crest, motif, number, text or trim. Soft neutral daylight, real skin with pores and slightly uneven tone. Background: none, fully transparent; only the man is visible, cleanly cut out, no shadow, no halo.';

const required=(map,key,code)=>{
 if(!Object.hasOwn(map,key))throw new TypeError('unsupported_flare_portrait_'+code);
 return map[key];
};
const optional=(map,key)=>Object.hasOwn(map,key)?map[key]:key;
const sentence=text=>text.charAt(0).toUpperCase()+text.slice(1).toLowerCase();

/** Pure wording. Callers outside tests should use flarePortraitRequest, which validates the snapshot. */
export function composeFlarePortraitPrompt({family_background,body_profile,body_variation,appearance_traits:t}){
 const mark=optional(SKIN_MARK,t.skinMark),beard=optional(FACIAL_HAIR,t.facialHair);
 return [
  `Unretouched documentary photograph of one real young man, an ordinary footballer in his early twenties of ${required(FLARE_DEMONYMS,family_background,'background')} family background, with ${required(SKIN,t.complexion,'complexion')}.`,
  `He has ${optional(FACE,t.face)}, with ${t.cheekFullness}, ${t.forehead}, ${t.jaw}, ${t.chin} and ${t.ears}. ${sentence(t.eyeColor)}, ${t.eyeShape}, ${t.eyeSpacing}, ${t.eyebrows}. The nose has a ${t.noseBridge} and ${t.noseTip}. ${sentence(t.mouth)}, ${t.lips}. ${sentence(t.skinTexture)}${mark&&', '+mark}. He is ${t.facialHair==='clean shaven'?beard:'not clean shaven: he has '+beard}.`,
  t.hairLength==='bald'
   ?'Hair: none, a naturally bald scalp with no visible scalp hair or hairline. Natural eyebrows.'
   :`Hair: natural ${t.hairColor}, ${t.hairTexture}, ${required(HAIR_LENGTH,t.hairLength,'hair_length')}; ${t.hairStyle}, ${t.hairDensity}, ${t.hairline}. Dry, no hair product.`,
  required(BODY,body_profile,'body')+(body_variation===REDUNDANT_VARIATION?'':` Body detail: ${body_variation}.`),
  POSE,CLOTHES
 ].join('\n\n');
}

/** One fixed request per player; provider-neutral until a real provider is authorized. */
export async function flarePortraitRequest(snapshot){
 let prompt;
 if(snapshot?.schema_version===FAMILY_V42_SCHEMA_VERSION&&snapshot?.prompt_version===FAMILY_V42_PROMPT_VERSION){
  await renderFamilyV42PortraitPromptFromSnapshot(snapshot);
  prompt=composeFlarePortraitPrompt(snapshot);
 }else prompt=await renderVersionedAppearancePrompt(snapshot);
 return freeze({prompt,image_size:PORTRAIT_IMAGE_SIZE,quality:'medium',
  background:'transparent',num_images:1,output_format:'png',sync_mode:true});
}
