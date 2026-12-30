/** Active V4.2 raster contract; identity snapshots and face seeds are unchanged. */
export const PORTRAIT_IMAGE_SIZE=Object.freeze({width:768,height:1024});
export const PORTRAIT_IMAGE_SIZE_TEXT=PORTRAIT_IMAGE_SIZE.width+' x '+PORTRAIT_IMAGE_SIZE.height;
// Scale the former 320 x 362 QA geometry without widening its relative tolerance.
export const PORTRAIT_FRAME=Object.freeze({
 minRowPixels:8,topTargetMin:9,topTargetMax:22,topMax:33,
 sideTarget:48,sideMin:39,centerTarget:19,centerMax:24
});

// Visual framing instructions are shared by the canonical renderer and the
// image-only export; numeric targets/tolerances come from the QA contract.
export const PORTRAIT_FRAME_VISUAL_GUIDANCE=[
 'Frame the complete head and hair with a '+PORTRAIT_FRAME.topTargetMin+'-'+PORTRAIT_FRAME.topTargetMax+' px transparent top margin. Never exceed '+PORTRAIT_FRAME.topMax+' px; smaller margins are acceptable only if all hair is fully visible.',
 'Leave at least '+PORTRAIT_FRAME.sideTarget+' px of transparent clearance on each side, never less than '+PORTRAIT_FRAME.sideMin+' px.',
 'Keep the subject horizontally centered within '+PORTRAIT_FRAME.centerTarget+' px of frame center, never more than '+PORTRAIT_FRAME.centerMax+' px off center.',
 'Preserve native resolution and natural proportions. Never upscale a small portrait, shrink the face or crop hair or arms to force the margins.'
].join(' ');
