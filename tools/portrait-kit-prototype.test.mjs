import test from 'node:test';
import assert from 'node:assert/strict';
import { samples,makeMask,recolor } from './portrait-kit-prototype.mjs';

const w=320,h=362;
function fixture(){
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=100;y<350;y++)for(let x=50;x<270;x++){
    const p=(y*w+x)*4;
    data.set(x<90||x>=230||y<130?[190,140,110,255]:[214,220,239,255],p);
  }
  return data;
}
test('all twenty masks restrict selection to connected cool fabric above hem',()=>{
 for(const id of samples){
  const mask=makeMask(fixture(),w,h,id);
  assert.equal(mask[155*w+160],255);
  assert.equal(mask[140*w+70],0); // skin
  assert.equal(mask[110*w+160],0); // neck
  assert.equal(mask[350*w+160],0); // below hem
  assert.equal(mask[0],0); // background
 }
});
test('eight palette colours preserve source, alpha and pixels outside mask',()=>{
 const colors=['#9B2E35','#151515','#D0A85A','#00452A','#FFFFFF','#18546A','#523461','#3C8379'];
 for(const id of samples){
  const pixels=fixture(), before=pixels.slice(), mask=makeMask(pixels,w,h,id);
  for(const color of colors){
   const out=recolor(pixels,mask,color);let changed=0;
   for(let i=0;i<mask.length;i++){
    const p=i*4;
    assert.equal(out[p+3],before[p+3]);
    const different=out[p]!==before[p]||out[p+1]!==before[p+1]||out[p+2]!==before[p+2];
    if(different){assert.ok(mask[i]);changed++;}
   }
   assert.ok(changed>0);
  }
  assert.deepEqual(pixels,before);
 }
});
test('invalid input fails closed',()=>{
 assert.throws(()=>makeMask(fixture(),w,h,999999));
 assert.throws(()=>makeMask(fixture(),320,361,68));
 assert.throws(()=>recolor(fixture(),new Uint8Array(1),'#FFFFFF'));
 assert.throws(()=>recolor(fixture(),new Uint8Array(w*h),'red'));
});
