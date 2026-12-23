/** Active V4.2 raster contract; identity snapshots and face seeds are unchanged. */
export const PORTRAIT_IMAGE_SIZE=Object.freeze({width:768,height:1024});
export const PORTRAIT_IMAGE_SIZE_TEXT=PORTRAIT_IMAGE_SIZE.width+' x '+PORTRAIT_IMAGE_SIZE.height;
// Scale the former 320 x 362 QA geometry without widening its relative tolerance.
export const PORTRAIT_FRAME=Object.freeze({
 minRowPixels:8,topTargetMin:9,topTargetMax:22,topMax:33,
 sideTarget:48,sideMin:39,centerTarget:19,centerMax:24
});
