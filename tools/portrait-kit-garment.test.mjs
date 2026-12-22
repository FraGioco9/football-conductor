import test from 'node:test';
import assert from 'node:assert/strict';
import { segment,renderKit,patterns } from './portrait-kit-garment.mjs';

// Synthetic figure on the approved baseline; `fold` adds one shaded diagonal crease.
const w=384,h=512,WHITE=[222,223,226],SKIN=[196,146,118],DARK=[51,51,51];
function figure({ shorts=DARK,fold=false }={}){
  const data=new Uint8ClampedArray(w*h*4);
  const put=(x,y,c,k=1)=>data.set([c[0]*k,c[1]*k,c[2]*k,255],(y*w+x)*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const d=Math.abs(x-192+0.5),shoulder=120+Math.max(0,d-40)*0.32;
    if(d<30&&y>20&&y<140)put(x,y,SKIN);
    if(y>=400&&d<98)put(x,y,shorts);
    if(y>=230&&y<440&&d>100&&d<128)put(x,y,SKIN);
    if(y>=shoulder&&y<405&&d<88&&!(d<30&&y<140))put(x,y,WHITE,fold?1-0.16*Math.exp(-((((x-192)*0.6+(y-300))/9)**2)):1);
    if(y>=shoulder&&y<236&&d>=88&&d<132)put(x,y,WHITE);
  }
  return { data,width:w,height:h };
}
const kit={ pattern:'stripes',primary:'#101418',secondary:'#1F5FC4',shorts:'#C4122F' };
const isBlue=(out,x,y)=>out[(y*w+x)*4+2]>out[(y*w+x)*4]+40;
const edges=(out,y)=>{ const found=[];for(let x=110;x<275;x++)if(isBlue(out,x,y)!==isBlue(out,x+1,y))found.push(x);return found; };

test('finds shirt and shorts without per-player data',()=>{
  const photo=segment(figure());
  assert.deepEqual(photo.problems,[]);
  assert.ok(photo.shirt[300*w+192]>0.99);
  assert.ok(photo.shorts[460*w+192]>0.99);
  for(const [x,y] of [[192,60],[80,320],[5,5]])assert.equal(photo.shirt[y*w+x]+photo.shorts[y*w+x],0);
});
test('refuses portraits off the baseline',()=>{
  const photo=segment(figure({ shorts:WHITE }));
  assert.equal(photo.ok,false);
  assert.throws(()=>renderKit(photo,kit),/Unsupported portrait/);
  assert.equal(segment({ data:new Uint8ClampedArray(w*h*4),width:w,height:h }).ok,false);
});
test('every pattern preserves the source, alpha, skin and background',()=>{
  const source=figure(),before=source.data.slice(),photo=segment(source);
  for(const pattern of Object.keys(patterns)){
    const out=renderKit(photo,{ ...kit,pattern });let changed=0;
    for(let i=0;i<w*h;i++){
      const p=i*4;assert.equal(out[p+3],before[p+3]);
      const same=[0,1,2].every(c=>out[p+c]===before[p+c]);
      if(photo.shirt[i]+photo.shorts[i]===0)assert.ok(same);else changed+=!same;
    }
    assert.ok(changed>10000);
  }
  assert.deepEqual(source.data,before);
});
test('stripes narrow towards the sides and bend at a fold',()=>{
  const flat=renderKit(segment(figure()),kit),folded=renderKit(segment(figure({ fold:true })),kit);
  const e=edges(flat,330),widths=e.slice(1).map((x,i)=>x-e[i]);
  assert.ok(e.length>=4);
  assert.ok(widths[0]<Math.max(...widths)&&widths.at(-1)<Math.max(...widths));
  const spread=out=>{ const x=[];for(let y=270;y<340;y++)x.push(edges(out,y).find(v=>v>192));return Math.max(...x)-Math.min(...x); };
  assert.ok(spread(folded)>=spread(flat)+2,`flat ${spread(flat)}, folded ${spread(folded)}`);
});
test('invalid pattern or colour fails closed',()=>{
  const photo=segment(figure());
  assert.throws(()=>renderKit(photo,{ ...kit,pattern:'toString' }),/Unknown pattern/);
  assert.throws(()=>renderKit(photo,{ ...kit,primary:'red' }),/Invalid colour/);
});
