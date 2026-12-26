/**
 * Pure V4 portrait pixel QA: no Node, network or file access, so it
 * runs inside the local Photo Review page.
 */
import {PORTRAIT_IMAGE_SIZE,PORTRAIT_IMAGE_SIZE_TEXT,PORTRAIT_FRAME as FRAME} from '../backend/src/player-portrait-image-size.mjs';

export const V4_QA_VERSION='portrait-qa-v4-v2';
export const V4_DERIVATIVE_SIZE=PORTRAIT_IMAGE_SIZE;
export const V4_ALPHA_THRESHOLD=64;
export const V4_MIN_FOREGROUND_ROW_PIXELS=FRAME.minRowPixels;

function finding(code,level,action,detail){
 return {code,level,action,detail};
}
function determineStatus(findings){
 return findings.some(x=>x.level==='FAIL')?'FAIL':
  findings.some(x=>x.level==='NOTE')?'PASS_WITH_NOTE':'PASS';
}
function checkedPixels({width,height,pixels}){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||
    width<=0||height<=0||width>4096||height>4096||width*height>12000000)
  throw new TypeError('invalid_image_dimensions');
 if(!(pixels instanceof Uint8Array)||pixels.length!==width*height*4)
  throw new TypeError('invalid_rgba_pixel_data');
}
function alphaOf(pixels,width,x,y){
 return pixels[(y*width+x)*4+3];
}

// On the review canvas, scan outwards from each shorts leg. Stop at the
// innermost finger: a transparent hole between fingers is not a gap to the kit.
function handRow(pixels,width,y,direction){
 // Without a transparent outer margin this side may be cropped or opaque.
 if(alphaOf(pixels,width,direction<0?0:width-1,y)>8)return null;
 let cloth=0,warm=0,clear=0,gap=0,opaque=true;
 for(let d=Math.round(width*.10);d<width/2;d++){
  const x=width/2+(direction<0?-1-d:d);
  const p=(y*width+x)*4,a=pixels[p+3];
  const r=pixels[p],g=pixels[p+1],b=pixels[p+2];
  if(d<width*.18){
   const brightest=Math.max(r,g,b);
   if(a>=192&&brightest<120&&brightest-Math.min(r,g,b)<20)cloth++;
   continue;
  }
  // Require a substantial dark, neutral patch in the expected leg position.
  if(cloth<width*.06)return null;
  clear=a<=8?clear+1:0;
  gap=Math.max(gap,clear);
  if(a<192)opaque=false;
  warm=a>=192&&r-b>=20&&r>g?warm+1:0;
  if(warm===3){
   if(gap>=3)return 'gap';
   return opaque?'contact':'uncertain';
  }
 }
 return null;
}

/** Advisory only. Left and right refer to the displayed photo, not the player. */
export function inspectHandClearance({width,height,pixels}){
 checkedPixels({width,height,pixels});
 function side(direction){
  if(width!==V4_DERIVATIVE_SIZE.width||height!==V4_DERIVATIVE_SIZE.height)return 'uncertain';
  let samples=0,contacts=0,longestRun=0,longestContact=0,ambiguous=false;
  // Cover the waist through the fingertips, above the exposed thighs.
  for(let y=Math.floor(height*.70);y<height*.94;y++){
   const row=handRow(pixels,width,y,direction);
   samples=row?samples+1:0;
   contacts=row==='contact'?contacts+1:0;
   longestRun=Math.max(longestRun,samples);
   longestContact=Math.max(longestContact,contacts);
   if(row&&row!=='gap')ambiguous=true;
  }
  // A short touch, a thin translucent seam or too little evidence needs a look.
  if(longestRun<48)return 'uncertain';
  if(longestContact>=6)return 'contact';
  return ambiguous?'uncertain':'gap';
 }
 return {left:side(-1),right:side(1)};
}

/**
 * Pure deterministic QA of DECODED real RGBA pixels.
 * Enforces the final native 768x1024 framing.
 */
export function inspectV4Rgba({width,height,pixels}){
 checkedPixels({width,height,pixels});
 const findings=[],rows=new Uint32Array(height),total=width*height;
 let zero=0,opaque=0,partial=0,foreground=0;
 let minX=width,maxX=-1,minY=height,maxY=-1;
 let tintedEdgeCount=0,edgeSamples=0;
 for(let y=0;y<height;y++){
  for(let x=0;x<width;x++){
   const p=(y*width+x)*4,a=pixels[p+3];
   if(a===0)zero++;
   else if(a===255)opaque++;
   else partial++;
   if(a>=V4_ALPHA_THRESHOLD){
    foreground++;rows[y]++;
    if(x<minX)minX=x;
    if(x>maxX)maxX=x;
    if(y<minY)minY=y;
    if(y>maxY)maxY=y;
   }
   // Edge-fringe warning, not an assertion about skin/hair identity.
   // Require a nearby transparent pixel and a highly saturated semi-alpha color.
   if(a>=16&&a<=190&&x>0&&x<width-1&&y>0&&y<height-1){
    const touchesClear=alphaOf(pixels,width,x-1,y)<=8||
     alphaOf(pixels,width,x+1,y)<=8||
     alphaOf(pixels,width,x,y-1)<=8||
     alphaOf(pixels,width,x,y+1)<=8;
    if(touchesClear){
     edgeSamples++;
     const r=pixels[p],g=pixels[p+1],b=pixels[p+2];
     const hi=Math.max(r,g,b),lo=Math.min(r,g,b);
     if(hi>=210&&lo<=75&&hi-lo>=145)tintedEdgeCount++;
    }
   }
  }
 }
 const topMargin=rows.findIndex(count=>count>=V4_MIN_FOREGROUND_ROW_PIXELS);
 const box=foreground?{left:minX,top:minY,right:maxX,bottom:maxY}:null;
 const sideLeft=box?box.left:null;
 const sideRight=box?width-1-box.right:null;
 const centerOffset=box?(box.left+box.right-(width-1))/2:null;
 const metrics={width,height,topMargin,
  alphaThreshold:V4_ALPHA_THRESHOLD,minRowPixels:V4_MIN_FOREGROUND_ROW_PIXELS,
  boundingBox:box,leftClearance:sideLeft,rightClearance:sideRight,
  centerOffset,fullyTransparentPixels:zero,fullyOpaquePixels:opaque,
  partiallyTransparentPixels:partial,foregroundPixels:foreground,
  transparentFraction:Number((zero/total).toFixed(5)),
  tintedEdgeSamples:tintedEdgeCount,inspectedEdgeSamples:edgeSamples};
 if(zero/total<0.04)
  findings.push(finding('missing_genuine_transparency','FAIL','REGENERATE',
   'At least 4% of pixels must be completely transparent.'));
 if(foreground/total<0.08||topMargin<0)
  findings.push(finding('missing_visible_subject','FAIL','REGENERATE',
   'Insufficient significant alpha foreground.'));
 for(const [x,y] of [[0,0],[width-1,0],[0,height-1],[width-1,height-1]]){
  if(alphaOf(pixels,width,x,y)!==0){
   findings.push(finding('nontransparent_corner','FAIL','PIXEL_REPAIR',
    'All four corner alpha values must be exactly zero.'));
   break;
  }
 }
 if(width!==V4_DERIVATIVE_SIZE.width||height!==V4_DERIVATIVE_SIZE.height)
  findings.push(finding('wrong_derivative_dimensions','FAIL','PIXEL_REPAIR',
   'Final WebP derivative must be exactly '+PORTRAIT_IMAGE_SIZE_TEXT+'.'));
 if(topMargin>=0){
  if(topMargin>FRAME.topMax)
   findings.push(finding('top_margin_exceeds_tolerance','FAIL','PIXEL_REPAIR',
    'Significant top margin exceeds '+FRAME.topMax+' px; adjust placement and recheck hair.'));
  else if(topMargin<FRAME.topTargetMin||topMargin>FRAME.topTargetMax)
   findings.push(finding('top_margin_outside_target','NOTE','VISUAL_REVIEW',
    'Target '+FRAME.topTargetMin+'-'+FRAME.topTargetMax+' px; inspect all hair before allowing margins outside that range.'));
 }
 if(box){
  if(sideLeft===0||sideRight===0)
   findings.push(finding('subject_touches_side','FAIL','REGENERATE',
    'A side touches the frame; review missing hair/arm anatomy.'));
  else if(sideLeft<FRAME.sideMin||sideRight<FRAME.sideMin)
   findings.push(finding('insufficient_side_clearance','FAIL','PIXEL_REPAIR',
    'Less than '+FRAME.sideMin+' px side space; inspect and recenter without removing anatomy.'));
  else if(sideLeft<FRAME.sideTarget||sideRight<FRAME.sideTarget)
   findings.push(finding('side_clearance_below_target','NOTE','VISUAL_REVIEW',
    'Prefer at least '+FRAME.sideTarget+' px on each side.'));
  if(Math.abs(centerOffset)>FRAME.centerMax)
   findings.push(finding('subject_off_center','FAIL','PIXEL_REPAIR',
    'Bounding-box horizontal center deviates more than '+FRAME.centerMax+' px.'));
  else if(Math.abs(centerOffset)>FRAME.centerTarget)
   findings.push(finding('centering_needs_review','NOTE','VISUAL_REVIEW',
    'Bounding-box horizontal center is outside the +/-'+FRAME.centerTarget+' px target.'));
 }
 if(tintedEdgeCount>=12&&edgeSamples>0&&tintedEdgeCount/edgeSamples>=0.08)
  findings.push(finding('possible_chromatic_fringe','NOTE','VISUAL_REVIEW',
   'Strongly saturated semi-transparent edge pixels detected; verify hair/skin on contrasting backgrounds.'));
 return {qaVersion:V4_QA_VERSION,status:determineStatus(findings),findings,metrics};
}
