/**
 * Pure V4 portrait pixel QA: no Node, network or file access, so the same rules
 * run in the pipeline (portrait-v4-qa.mjs) and in the local Photo Review page.
 */
import {PORTRAIT_IMAGE_SIZE,PORTRAIT_IMAGE_SIZE_TEXT,PORTRAIT_FRAME as FRAME} from '../backend/src/player-portrait-image-size.mjs';

export const V4_QA_VERSION='portrait-qa-v4-v2';
export const V4_DERIVATIVE_SIZE=PORTRAIT_IMAGE_SIZE;
export const V4_ALPHA_THRESHOLD=64;
export const V4_MIN_FOREGROUND_ROW_PIXELS=FRAME.minRowPixels;
export const V4_MANUAL_REVIEW=Object.freeze([
 'exactly_one_individual','frozen_facial_traits','ordinary_adult_male',
 'body_profile_consistency','natural_appearance_no_beauty_retouching',
 'plain_white_regular_fit_jersey','all_hair_and_arms_visible',
 'head_to_hips_crop','face_scale_and_centering','skin_and_edge_color_fidelity',
 'no_lookalike_players','owner_approval'
]);

export function finding(code,level,action,detail){
 return {code,level,action,detail};
}
export function result(status,findings,metrics,extra={}){
 return {qaVersion:V4_QA_VERSION,status,findings,metrics,
  manualReviewRequired:V4_MANUAL_REVIEW,ownerApprovalRequired:true,approved:false,...extra};
}
export function determineStatus(findings){
 return findings.some(x=>x.level==='FAIL')?'FAIL':
  findings.some(x=>x.level==='NOTE')?'PASS_WITH_NOTE':'PASS';
}
export function invalid(stage,code,detail){
 const issues=[finding(code,'FAIL','REGENERATE',detail)];
 return result('FAIL',issues,null,{stage});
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

/**
 * Pure deterministic QA of DECODED real RGBA pixels.
 * stage='source' uses PNG geometry without derivative pixel targets.
 * stage='derivative' enforces the final native 768x1024 framing.
 */
export function inspectV4Rgba({width,height,pixels,stage='derivative'}){
 if(stage!=='source'&&stage!=='derivative')throw new TypeError('invalid_qa_stage');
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
 const metrics={width,height,stage,topMargin,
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
 if(stage==='source'){
  if(width!==PORTRAIT_IMAGE_SIZE.width||height!==PORTRAIT_IMAGE_SIZE.height)
   findings.push(finding('wrong_source_dimensions','FAIL','REGENERATE','Native source PNG must be exactly '+PORTRAIT_IMAGE_SIZE_TEXT+'; do not upscale.'));
  if(Math.abs(width/height-3/4)>0.002)
   findings.push(finding('source_not_3_4','FAIL','REGENERATE','Source PNG must be 3:4.'));
 }else{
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
 }
 if(tintedEdgeCount>=12&&edgeSamples>0&&tintedEdgeCount/edgeSamples>=0.08)
  findings.push(finding('possible_chromatic_fringe','NOTE','VISUAL_REVIEW',
   'Strongly saturated semi-transparent edge pixels detected; verify hair/skin on contrasting backgrounds.'));
 return result(determineStatus(findings),findings,metrics,{stage});
}
