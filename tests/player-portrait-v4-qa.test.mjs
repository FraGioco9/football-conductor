import assert from 'node:assert/strict';
import test from 'node:test';
import {V4_QA_VERSION,V4_ALPHA_THRESHOLD,inspectV4Rgba} from '../tools/portrait-v4-pixels.mjs';

function pixels({width=768,height=1024,top=14,left=86,right=681,bottom=1023,halo=false}={}){
 const data=Buffer.alloc(width*height*4);
 for(let y=top;y<=Math.min(bottom,height-1);y++)
  for(let x=left;x<=Math.min(right,width-1);x++){
   const p=(y*width+x)*4;
   data[p]=175;data[p+1]=136;data[p+2]=101;data[p+3]=255;
  }
 if(halo){
  for(let y=25;y<120;y++){
   const p=(y*width+(left-1))*4;
   data[p]=255;data[p+1]=0;data[p+2]=255;data[p+3]=100;
  }
 }
 return data;
}
const codes=r=>r.findings.map(f=>f.code);
const raw=(settings={})=>inspectV4Rgba({width:settings.width??768,height:settings.height??1024,
 pixels:pixels(settings)});

test('calibrated final derivative returns PASS, transparent alpha bounds',()=>{
 const r=raw();
 assert.equal(r.qaVersion,V4_QA_VERSION);
 assert.equal(r.status,'PASS');
 assert.equal(r.metrics.alphaThreshold,V4_ALPHA_THRESHOLD);
 assert.equal(r.metrics.minRowPixels,8);
 assert.equal(r.metrics.topMargin,14);
 assert.deepEqual(r.metrics.boundingBox,{left:86,top:14,right:681,bottom:1023});
 assert.equal(r.metrics.leftClearance,86);
 assert.equal(r.metrics.rightClearance,86);
 assert.equal(r.metrics.centerOffset,0);
 assert.equal(r.metrics.fullyTransparentPixels>0,true);
});

test('only top margins of 9–22 px pass, including both endpoints',()=>{
 for(const top of [9,14,21,22])assert.equal(raw({top}).status,'PASS');
 for(const top of [0,4,8,23,30,33]){
  const r=raw({top});
  assert.equal(r.status,'FAIL','top='+top);
  assert.ok(codes(r).includes('top_margin_outside_target'));
 }
 for(const top of [34,45,60]){
  const r=raw({top});
  assert.equal(r.status,'FAIL');
  assert.ok(codes(r).includes('top_margin_exceeds_tolerance'));
  assert.equal(r.findings.find(f=>f.code==='top_margin_exceeds_tolerance').action,'PIXEL_REPAIR');
 }
});

test('side clearance, severe miscentering, dimensions and visible side cutoffs fail',()=>{
 const low=raw({left:20,right:747});
 assert.equal(low.status,'FAIL');
 assert.ok(codes(low).includes('insufficient_side_clearance'));
 assert.equal(raw({left:48,right:719}).status,'PASS');
 for(const bounds of [{left:47,right:719},{left:48,right:720},{left:42,right:725}]){
  const narrow=raw(bounds);
  assert.equal(narrow.status,'FAIL');
  assert.ok(codes(narrow).includes('side_clearance_below_target'));
 }
 assert.equal(raw({left:66,right:661}).status,'PASS_WITH_NOTE','moderate centring drift stays advisory');
 const uncentered=raw({left:60,right:600});
 assert.equal(uncentered.status,'FAIL');
 assert.ok(codes(uncentered).includes('subject_off_center'));
 const clipped=raw({left:0,right:700});
 assert.equal(clipped.status,'FAIL');
 assert.ok(codes(clipped).includes('subject_touches_side'));
 const size=raw({width:320,height:362,left:36,right:283,bottom:361});
 assert.equal(size.status,'FAIL');
 assert.ok(codes(size).includes('wrong_derivative_dimensions'));
});

test('opaque checkerboards, empty pixels, nontransparent corners and corrupted alpha are blocking',()=>{
 const empty=inspectV4Rgba({width:768,height:1024,pixels:Buffer.alloc(768*1024*4)});
 assert.equal(empty.status,'FAIL');
 assert.ok(codes(empty).includes('missing_visible_subject'));
 const allOpaque=Buffer.alloc(768*1024*4,255);
 const r=inspectV4Rgba({width:768,height:1024,pixels:allOpaque});
 assert.equal(r.status,'FAIL');
 assert.ok(codes(r).includes('missing_genuine_transparency'));
 assert.ok(codes(r).includes('nontransparent_corner'));
 assert.equal(r.findings.find(f=>f.code==='missing_genuine_transparency').action,'REGENERATE');
 assert.throws(()=>inspectV4Rgba({width:1,height:1,pixels:new Uint8Array(2)}),/invalid_rgba_pixel_data/);
 assert.throws(()=>inspectV4Rgba({width:10000,height:1,pixels:new Uint8Array(40000)}),/invalid_image_dimensions/);
});

test('saturated semi-alpha border is advisory, not an automatic false rejection',()=>{
 const r=raw({halo:true});
 assert.equal(r.status,'PASS_WITH_NOTE');
 assert.ok(codes(r).includes('possible_chromatic_fringe'));
 assert.equal(r.findings.find(f=>f.code==='possible_chromatic_fringe').action,'VISUAL_REVIEW');
});
