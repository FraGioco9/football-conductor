/**
 * Owner-approved photographic prompt for one player. It invents nothing: every
 * physical detail comes from the frozen snapshot saved at player admission, and
 * the canonical renderer of that snapshot's version validates it first.
 */
import {appearanceFeatures} from './player-portrait-v43.mjs';
import {familyBackground,renderVersionedAppearancePrompt} from './player-portrait-v44.mjs';

/** Fixed for every photo and independent of the player's age in the game. */
const AGE='in his early twenties';
const TEMPLATE=`SUBJECT:
Unretouched, high-detail documentary photograph of exactly one fictional adult male association footballer {age}, of {background}.
An ordinary real-looking athlete, not a fashion model.
His overall look is believable for that background, without caricature.
Exactly one person and one independent image.
Never substitute a previous player, generic face or other reference.

APPEARANCE:
Follow each frozen visible feature below specifically: where they differ from the background, the listed features win.
- Face: {face}.
- Eyes and brows: {eyesAndBrows}.
- Nose: {nose}.
- Mouth: {mouth}.
- Skin: {skin}.
- Facial hair: {facialHair}.
- Hair: {hair}.
- Physique: {physique}.
Natural footballer proportions, unretouched skin, no exaggerated bodybuilding definition.

POSE — MANDATORY:
Perfectly front-facing, head and shoulders level, direct eye contact, neutral closed mouth, arms hanging down naturally and slightly separated from the torso.
Both hands fully visible, relaxed and anatomically correct.
Keep a small, clearly visible gap of transparent background between each hand (including the thumb and all fingertips) and the side of the shorts. No touching or overlapping the fabric.
Keep the arms down close to the sides, without spreading them wide or splaying the fingers.

CLOTHING — MANDATORY:
Wear a plain neutral-white regular-fit short-sleeved football jersey with simple crew neck, clean hems, worn over plain dark charcoal (#333333) normal-length football shorts.
The shorts must have a realistic professional football fit and length, reaching approximately mid-thigh.
Do not use unusually short or tight shorts.
Natural fabric texture, realistic stitching and folds, neutral gray shadows, no blue cast.
No crest, logos, trim, text, props or numbers.
Maintain clearly defined natural boundaries between skin, jersey and shorts, suitable for subsequent digital garment recoloring.
Keep hair completely off the jersey, collar and shoulders: if the player has long hair, wear it neatly tied back or gathered behind the head (such as a low ponytail or bun), never loose over the shoulders or chest, so the entire jersey silhouette and neckline remain unobstructed.

CAMERA — MANDATORY:
Professional football squad portrait, photographed from a sufficient camera distance with natural perspective and realistic body proportions.
Keep the camera straight and level, with no wide-angle distortion, dramatic perspective or camera tilt.

FRAMING — MANDATORY:
Use a medium-long three-quarter-length portrait, not a headshot, chest-up portrait, waist-up portrait or close-up.
Frame the player from just above the complete head and hair to slightly below the bottom hems of the football shorts.
The entire head, neck, shoulders, torso, jersey, arms, hands and both shorts legs must be visible.
Both bottom hems of the shorts must be fully visible, with a small section of bare thigh visible beneath them.
The bottom edge of the jersey should fall approximately 75-80% down the image height.
Reserve sufficient space in the lower part of the image for the shorts and hands.
Do not enlarge the head or upper body to fill the canvas.
Do not zoom in.
Do not crop the hands, fingers, shorts hems or hair.

MARGINS AND CENTERING — MANDATORY:
On the 864 x 1152 canvas, frame the complete head and hair with a 10-25 px transparent top margin.
Aim for 18 px above the highest point of the hair or scalp. Keep the entire top strip empty, including above curls and stray hair.
Leave at least 54 px of transparent clearance on each side, measured from the outermost part of the player, including elbows, hands and fingertips.
These margins are required. Compose the shot to fit them before rendering.
Keep the subject horizontally centered within 21 px of frame center, never more than 27 px off center.
Never upscale a small portrait, shrink the face, distort anatomy or crop hair or arms to force the margins.

LIGHTING — MANDATORY:
Soft neutral daylight with consistent natural illumination across the entire subject.

BACKGROUND — MANDATORY:
The background must be fully transparent, with zero alpha outside the subject.
Genuine native RGBA transparency with clean natural subject edges and accurately preserved fine hair detail.
Preserve natural antialiasing and partial transparency only where appropriate along fine subject edges.
No scenery, solid background, background shadows, artificial checkerboard, colored fringe, white outline or halo.

PHOTOGRAPHIC QUALITY:
Professional photographic realism with crisp natural details, accurate anatomy, realistic facial features, individual hair detail, natural skin texture and realistic clothing material.
Preserve fine details throughout the entire subject, including the face, hair, hands, fingers, jersey and shorts.
No artificial skin smoothing, excessive sharpening, plastic appearance, illustration, CGI, painterly rendering, compression artifacts or unnatural textures.

OUTPUT — MANDATORY:
Exact native canvas dimensions: 864 pixels wide by 1152 pixels high.
Vertical portrait with an exact 3:4 aspect ratio (width:height).
Preserve native resolution and natural proportions.
The final image must use an exact vertical 3:4 canvas of 864 x 1152 pixels with native transparent RGBA background.
Do not use a 2:3 canvas, a 9:16 canvas or a square canvas.`;
const LABELS=Object.freeze({background:'Background',face:'Face',eyesAndBrows:'Eyes and brows',nose:'Nose',mouth:'Mouth',
 skin:'Skin',facialHair:'Facial hair',hair:'Hair',physique:'Physique'});

/** @returns the text sent to the photo service and the planned details shown during review. */
export async function playerPhotoPrompt(snapshot){
 await renderVersionedAppearancePrompt(snapshot);
 const values={age:AGE,background:familyBackground(snapshot),...appearanceFeatures(snapshot)};
 return Object.freeze({
  prompt:TEMPLATE.replace(/\{(\w+)\}/g,(_,key)=>values[key]),
  traits:Object.entries(LABELS).map(([key,label])=>label+': '+values[key]+'.')
 });
}
