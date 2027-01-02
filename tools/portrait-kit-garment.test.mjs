import test from 'node:test';
import assert from 'node:assert/strict';
import { segment,renderKit,patterns, sideStyles } from '../assets/kit-garment.mjs';
import { PATTERNS, SHORTS_PATTERNS, SIDE_STYLES, hasCount } from '../kit-editor/kit-model.mjs';

// Synthetic figure on the approved baseline; `fold` adds one shaded diagonal crease.
const w=384,h=512,WHITE=[222,223,226],SKIN=[196,146,118],DARK=[51,51,51];
// `flare` opens the shorts towards the bottom, by that many pixels a row on each side.
// `sewn` curves the hem up at the sides, rounds its corners, sews it 10 px up and softens the outline.
const hemRow=d=>405-12*(d/88)**2;
function figure({ shorts=DARK,fold=false,sewn=false,flare=0 }={}){
  const data=new Uint8ClampedArray(w*h*4);
  const put=(x,y,c,k=1)=>data.set([c[0]*k,c[1]*k,c[2]*k,255],(y*w+x)*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const d=Math.abs(x-192+0.5),shoulder=120+Math.max(0,d-40)*0.32;
    if(d<30&&y>20&&y<140)put(x,y,SKIN);
    if(y>=400&&d<(sewn?89:98+flare*(y-400)))put(x,y,shorts);
    if(y>=230&&y<440&&d>100&&d<128)put(x,y,SKIN);
    if(y>=shoulder&&y<405&&d<88&&!(d<30&&y<140))put(x,y,WHITE,fold?1-0.16*Math.exp(-((((x-192)*0.6+(y-300))/9)**2)):1);
    if(y>=shoulder&&y<236&&d>=88&&d<132)put(x,y,WHITE);
    if(sewn&&y>=380&&d<89){
      const up=hemRow(d)-y;
      if(up<=0||(d>84&&up<(d-84)*1.5))put(x,y,shorts);
      else if(d<88)put(x,y,WHITE,Math.abs(up-9)<1?0.93:Math.abs(up-11)<1?1.04:1);
    }
    if(sewn&&y>=410&&d>=89&&d<90){ put(x,y,shorts);data[(y*w+x)*4+3]=y===450?255:90; }
  }
  return { data,width:w,height:h };
}
const kit={ pattern:'vertical',primary:'#101418',secondary:'#1F5FC4',shorts:'#C4122F' };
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

test('every selectable shirt and shorts pattern responds to its own selected colours', () => {
  const photo = segment(figure()), shirt = [], shorts = [];
  for (let i = 0; i < w * h; i++) {
    if (photo.shirt[i] === 1 && !photo.surface.part[i]) shirt.push(i);
    if (photo.shorts[i] === 1 && !photo.shirt[i]) shorts.push(i);
  }
  const options = { pattern:'solid', primary:'#CF251E', secondary:'#3355CC', tertiary:'#E0BB1A', quaternary:'#AA47E0', sleeves:'pattern', shorts:'#CF251E', shortsSecondary:'#3355CC' };
  const changes = (a,b,indices) => indices.reduce((n,i) => n + (Math.abs(a[i*4]-b[i*4])+Math.abs(a[i*4+1]-b[i*4+1])+Math.abs(a[i*4+2]-b[i*4+2]) > 25 ? 1 : 0), 0);
  const third = new Set(['doubleBand','split2','split3','cross2','fanSash','sash2']);
  const alternative = { primary:'#15BC45', secondary:'#D4B012', tertiary:'#8517E0', quaternary:'#00BBC0', shorts:'#15BC45', shortsSecondary:'#D4B012' };
  const mono = { ...options, secondary:options.primary, tertiary:options.primary, quaternary:options.primary };
  const solid = renderKit(photo, mono);
  for (const pattern of PATTERNS) {
    const config = { ...options, pattern }, baseline = renderKit(photo, config);
    assert.equal(changes(solid, renderKit(photo, { ...mono, pattern }), shirt), 0, `${pattern}: matching colours`);
    for (const role of ['primary', ...(pattern === 'solid' ? [] : ['secondary']), ...(third.has(pattern) ? ['tertiary'] : []), ...(pattern === 'split3' ? ['quaternary'] : [])]) {
      assert.ok(changes(baseline, renderKit(photo, { ...config, [role]: alternative[role] }), shirt) > 20, `${pattern}: ${role}`);
    }
  }
  for (const shortsPattern of SHORTS_PATTERNS) {
    const config = { ...options, shortsPattern }, baseline = renderKit(photo, config);
    for (const role of ['shorts', ...(shortsPattern === 'solid' ? [] : ['shortsSecondary'])]) {
      assert.ok(changes(baseline, renderKit(photo, { ...config, [role]: alternative[role] }), shorts) > 20, `${shortsPattern}: ${role}`);
    }
  }
});

test('quarters use the selected first and second colours in alternating torso quadrants', () => {
  const photo = segment(figure()), s = photo.surface;
  const options = { pattern:'quarters', primary:'#CF251E', secondary:'#3355CC', sleeves:'pattern' };
  const out = renderKit(photo, options), first = renderKit(photo, { ...options, secondary:options.primary }), second = renderKit(photo, { ...options, primary:options.secondary });
  const counts = [0,0,0,0];
  for (let i = 0; i < w * h; i++) {
    if (photo.shirt[i] !== 1 || s.part[i] || Math.abs(s.U[i]) < s.half * 0.3 || Math.abs(s.V[i] + s.length * 0.47) < s.length * 0.1) continue;
    const right = s.U[i] > 0, bottom = s.V[i] > -s.length * 0.47, isSecond = right === bottom;
    const expected = isSecond ? second : first;
    if ([0,1,2].every(c => Math.abs(out[i*4+c] - expected[i*4+c]) <= 1)) counts[(right ? 1 : 0) + (bottom ? 2 : 0)]++;
  }
  assert.ok(counts.every(n => n > 100), `quarter colours: ${counts}`);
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
test('trims, sleeves, crest and patch change only their own cloth',()=>{
  const photo=segment(figure()),plain={ pattern:'solid',primary:'#ffffff',secondary:'#ffffff',shorts:'#ffffff' },base=renderKit(photo,plain);
  const changed=extra=>{ const out=renderKit(photo,{ ...plain,...extra }),at=[];for(let i=0;i<w*h;i++)if([0,1,2].some(c=>Math.abs(out[i*4+c]-base[i*4+c])>30))at.push([i%w,Math.floor(i/w)]);assert.ok(at.length>20,JSON.stringify(Object.keys(extra)));return at; };
  assert.ok(changed({ hem:'#000000' }).every(([,y])=>y>385&&y<406));
  assert.ok(changed({ collar:'#000000' }).every(([x,y])=>Math.abs(x-192)<50&&y<160));
  assert.ok(changed({ cuffs:'#000000' }).every(([x,y])=>Math.abs(x-192)>80&&y>205&&y<260));
  assert.ok(changed({ sleeves:'#000000' }).every(([x,y])=>Math.abs(x-192)>60&&y<260));
  assert.ok(changed({ shortsSide:'#000000' }).every(([x,y])=>Math.abs(x-192)>80&&y>=400));
  const legHem=Math.min(...changed({ shortsHem:'#000000' }).map(([,y])=>y));assert.ok(legHem>490);
  const crest={ width:4,height:4,data:new Uint8ClampedArray(64).fill(255).map((v,i)=>i%4===1?0:v) };
  // The crest goes on the chest and, smaller, low on the outer side of the other leg, clear of both hems.
  const prints=changed({ crest }),chest=prints.filter(([,y])=>y<400),leg=prints.filter(([,y])=>y>=400);
  assert.ok(chest.every(([x,y])=>x>192&&x<270&&y>150&&y<260));
  assert.ok(chest.reduce((sum,[,y])=>sum+y,0)/chest.length<193,'crest should remain high on the chest');
  assert.ok(chest.every(([x,y])=>photo.surface.collar[y*w+x]>w*0.021),'crest stays clear of the collar');
  assert.ok(leg.length>20&&leg.length<chest.length/2&&leg.every(([x,y])=>x<145&&y>450&&y<legHem-3));
  // The patch stays inside the sleeve: off the chest and off the cuff.
  const { part,cuff }=photo.surface;
  assert.ok(changed({ patch:{ ...crest,height:6,data:new Uint8ClampedArray(96).fill(255).map((v,i)=>i%4===1?0:v) } }).every(([x,y])=>part[y*w+x]===-1&&cuff[y*w+x]>w*0.022));
});
test('the crest on the shorts leans with the leg',()=>{
  // A tall narrow crest, so that the direction it points in can be measured.
  const crest={ width:4,height:12,data:new Uint8ClampedArray(192).fill(255).map((v,i)=>i%4===1?0:v) };
  const lean=flare=>{
    const photo=segment(figure({ flare })),plain={ pattern:'solid',primary:'#ffffff',shorts:'#ffffff' },base=renderKit(photo,plain),out=renderKit(photo,{ ...plain,crest }),at=[];
    for(let y=400;y<h;y++)for(let x=0;x<w;x++)if(base[(y*w+x)*4+1]-out[(y*w+x)*4+1]>30)at.push([x,y]);
    assert.ok(at.length>100);
    const mean=k=>at.reduce((sum,p)=>sum+p[k],0)/at.length,mx=mean(0),my=mean(1),sum=f=>at.reduce((total,[x,y])=>total+f(x-mx,y-my),0);
    return -Math.tan(Math.atan2(2*sum((x,y)=>x*y),sum((x,y)=>y*y-x*x))/2);
  };
  assert.ok(Math.abs(lean(0))<0.03,`straight ${lean(0)}`);
  assert.ok(Math.abs(lean(0.15)-0.15)<0.04,`open ${lean(0.15)}`);
});
test('every pattern can go on over both sleeves or leave them plain',()=>{
  // Skip the few pixels next to the shoulder seam, where sleeve and chest are blended on purpose.
  const crossing=['chevron','chevron3','sash','sash2','sashLines','fanSash','floral','lion','railway'],oneTone=['gradient','halves','quarters','central','yoke','cross','cross2','sides','twin','graded','stepped','halftone','hive','fishnet','waves','bear','staircase','redeemer','sunburst','collarRays','chestChevron','crestBand','crestChecks'];
  const photo=segment(figure()),{ part,seam }=photo.surface,sleeve=i=>part[i]&&photo.shirt[i]>.99&&seam.every(at=>Math.abs(i%w-at(Math.floor(i/w)))>3);
  for(const pattern of Object.keys(patterns).filter(p=>p!=='solid')){
    const tones=sleeves=>{ const out=renderKit(photo,{ ...kit,primary:'#ffffff',secondary:'#000000',pattern,width:crossing.includes(pattern)?85:35,sleeves }),found={ '-1':new Set(),1:new Set() };for(let i=0;i<w*h;i++)if(sleeve(i))found[part[i]].add(out[i*4]>128);return found; };
    const follow=tones('pattern'),plain=tones('#ffffff');
    for(const arm of [-1,1]){ if(crossing.includes(pattern))continue;assert.deepEqual([...plain[arm]],[true],pattern);assert.equal(follow[arm].size,oneTone.includes(pattern)?1:2,pattern); }
    if(['chevron','sash','sash2','sashLines','fanSash'].includes(pattern))assert.ok(plain[-1].size+plain[1].size>2,`${pattern} runs on over a shoulder`);
  }
});
test('a sash is one straight band from the shoulder to the opposite hip',()=>{
  const photo=segment(figure()),out=renderKit(photo,{ ...kit,pattern:'sash',primary:'#ffffff',secondary:'#000000',sleeves:'#ffffff',width:35 }),mid=[];
  for(let y=photo.surface.top+20;y<380;y++){ const xs=[];for(let x=60;x<330;x++)if(photo.shirt[y*w+x]===1&&out[(y*w+x)*4]<128)xs.push(x);if(xs[0]>108&&xs.at(-1)<276){ assert.equal(xs.at(-1)-xs[0]+1,xs.length,`one piece at row ${y}`);mid.push([y,(xs[0]+xs.at(-1))/2]); } }
  const [a,b]=[mid[0],mid.at(-1)],slope=(b[1]-a[1])/(b[0]-a[0]);
  assert.ok(mid.length>120&&slope>0.45&&slope<0.8,`${mid.length} rows, slope ${slope}`);
  for(const [y,x] of mid)assert.ok(Math.abs(x-a[1]-slope*(y-a[0]))<=2,`bends at row ${y}`);
});
test('both colours stay visible at every number and width the editor offers',()=>{
  const photo=segment(figure()),chest=[];for(let i=0;i<w*h;i++)if(!photo.surface.part[i]&&photo.shirt[i]===1)chest.push(i);
  for(const pattern of Object.keys(patterns).filter(p=>p!=='solid'))for(const stripes of [3,11,21])for(const width of [5,95]){
    const options={ ...kit,pattern,stripes,width,primary:'#ffffff',secondary:'#000000',sleeves:'pattern' },out=renderKit(photo,options);
    const share=chest.filter(i=>out[i*4]<128).length/chest.length;
    assert.ok(share>0.003&&share<0.985,`${pattern} ${stripes}/${width}: ${share.toFixed(3)}`);
    assert.deepEqual(renderKit(photo,options),out,'same picture every time');
  }
});
test('patterned shorts show both colours at every size and never touch the shirt',()=>{
  const photo=segment(figure()),legs=[],shirt=[];for(let i=0;i<w*h;i++){ if(photo.shorts[i]===1&&!photo.shirt[i])legs.push(i);if(photo.shirt[i]===1)shirt.push(i); }
  const options={ ...kit,pattern:'solid',primary:'#ffffff',shorts:'#ffffff',shortsSecondary:'#000000' },plain=renderKit(photo,options);
  for(const shortsPattern of SHORTS_PATTERNS.filter(p=>p!=='solid'))for(const shortsStripes of [3,11,21])for(const shortsWidth of [5,50,95]){
    const out=renderKit(photo,{ ...options,shortsPattern,shortsStripes,shortsWidth }),share=legs.filter(i=>out[i*4]<128).length/legs.length;
    assert.ok(share>0.003&&share<0.995,`${shortsPattern} ${shortsStripes}/${shortsWidth}: ${share.toFixed(3)}`);
    assert.ok(shirt.every(i=>out[i*4]===plain[i*4]),shortsPattern);
  }
  assert.deepEqual(renderKit(photo,{ ...options,shortsPattern:'checks',opacity:{ shortsSecondary:0 } }),plain);
});
test('the sleeves carry on the rows and the column count of the chest',()=>{
  const photo=segment(figure()),{ seam,pit,top,part }=photo.surface,render=(pattern,stripes,width=50)=>renderKit(photo,{ ...kit,pattern,stripes,width,primary:'#ffffff',secondary:'#000000',sleeves:'pattern' });
  // Horizontal stripes and the chest band meet at the seam, whatever their number and width.
  for(const [pattern,stripes,width] of [['horizontal',7,20],['horizontal',7,50],['horizontal',7,80],['horizontal',11,50],['horizontal',21,50],['band',5,30],['band',5,80]]){
    const out=render(pattern,stripes,width);let same=0,rows=0;
    for(let y=top+30;y<pit-10;y++)for(const side of [0,1]){ const x=Math.round(seam[side](y)),a=y*w+x-5,b=y*w+x+5;if(photo.shirt[a]<1||photo.shirt[b]<1)continue;rows++;if(out[a*4]>128===out[b*4]>128)same++; }
    assert.ok(rows>40&&same/rows>0.85,`${pattern} ${stripes}/${width}: ${same} of ${rows}`);
  }
  // More columns on the chest mean more colour changes along the sleeves too.
  const changes=stripes=>{ const out=render('checks',stripes);let n=0;for(let i=1;i<w*h;i++)if(part[i]&&part[i]===part[i-1]&&photo.shirt[i]===1&&photo.shirt[i-1]===1&&out[i*4]>128!==out[i*4-4]>128)n++;return n; };
  const found=[3,7,11,21].map(changes);assert.ok(found.every((n,i)=>!i||n>found[i-1]),found.join());
});
test('diagonal stripe spacing follows the selected count on both sleeves', () => {
  const photo = segment(figure()), s = photo.surface;
  const soft = d => Math.max(0, Math.min(1, d + 0.5));
  for (const stripes of [3, 5, 9, 15, 21]) {
    const draw = patterns.diagonal(s, { stripes, width: 50 }, soft);
    const unit = s.half * 2 / stripes * 0.92, dx = s.half * 1.72, dy = s.length, size = Math.hypot(dx, dy);
    const samples = [0, 0];
    for (let i = 0; i < w * h; i += 17) {
      const part = s.part[i]; if (!part || photo.shirt[i] < 0.99) continue;
      const line = (s.FX[i] * dy - (s.FY[i] + s.length * 0.5) * dx) / size;
      const phase = ((line / unit % 2) + 2) % 2;
      const expected = soft((0.5 - Math.abs(phase - 1)) * unit);
      assert.equal(draw(s.U[i], s.V[i], part, i), expected);
      samples[part < 0 ? 0 : 1]++;
    }
    assert.ok(samples.every(n => n > 10), `both sleeves: ${samples}`);
  }
});
test('narrow vertical stripes go on up to the shoulder seam',()=>{
  const photo=segment(figure()),{ U,V,part,round,half,pit,hemY }=photo.surface,out=renderKit(photo,{ ...kit,pattern:'vertical',stripes:21,width:50,primary:'#ffffff',secondary:'#000000',sleeves:'#ffffff' });
  // Beyond the width of the chest, above the armpits: both colours, not one plain block.
  let dark=0,all=0;for(let i=0;i<w*h;i++)if(!part[i]&&photo.shirt[i]===1&&round[i]>0&&V[i]<pit-hemY&&Math.abs(U[i])>half*1.12){all++;if(out[i*4]<128)dark++;}
  assert.ok(all>200&&dark/all>0.2&&dark/all<0.8,`${dark} of ${all}`);
});
test('opacity mixes each colour with what lies below and leaves solid kits unchanged',()=>{
  const photo=segment(figure()),options={ pattern:'vertical',primary:'#a02020',secondary:'#000000',shorts:'#000000',shortsSide:'#a02020' },plain=renderKit(photo,options);
  const mean=(out,of)=>{ let sum=0,n=0;for(let i=0;i<w*h;i++)if(of(i)){ sum+=out[i*4]+out[i*4+1]+out[i*4+2];n++; }return sum/n/3; };
  assert.deepEqual(renderKit(photo,{ ...options,opacity:{ primary:100,secondary:100,sleeves:100,shorts:100,shortsSide:100 } }),plain);
  const shirt=i=>photo.shirt[i]===1,shorts=i=>photo.shorts[i]===1&&!photo.shirt[i];
  for(const [role,where] of [['primary',shirt],['secondary',shirt],['shorts',shorts]])assert.ok(mean(renderKit(photo,{ ...options,opacity:{ [role]:30 } }),where)>mean(plain,where)+5,role);
  // A second colour with no strength is the first colour alone; the skin never shows through.
  assert.deepEqual(renderKit(photo,{ ...options,opacity:{ secondary:0 } }),renderKit(photo,{ ...options,pattern:'solid' }));
  const bare=renderKit(photo,{ ...options,pattern:'solid',opacity:{ primary:0 } }),white=renderKit(photo,{ ...options,pattern:'solid',primary:'#ffffff' });
  assert.deepEqual(bare,white);
});
test('a chevron crosses the shoulder seam without a break',()=>{
  const photo=segment(figure()),{ seam,pit,top }=photo.surface,out=renderKit(photo,{ ...kit,pattern:'chevron',primary:'#ffffff',secondary:'#000000',sleeves:'#ffffff',width:50 });
  // Follow the outer edge of the V down across the seam: it must move evenly, with no jump where sleeve and chest meet.
  for(const side of [0,1]){
    const dir=side?-1:1,edge=[];
    for(let y=top+26;y<pit-10;y++)for(let x=side?w-61:60,k=0;k<130;k++,x+=dir){ const i=y*w+x;if(photo.shirt[i]===1&&out[i*4]<128){ edge.push([y,(x-seam[side](y))*dir,x]);break; } }
    assert.ok(edge.some(e=>e[1]<-4)&&edge.some(e=>e[1]>4),'the V runs on both sides of the seam');
    for(let k=1;k<edge.length;k++)assert.ok(Math.abs(edge[k][2]-edge[k-1][2])<=3,`jump at row ${edge[k][0]}`);
  }
});
test('a hand over the shorts does not bend the side bands',()=>{
  const source=figure();
  for(let y=415;y<450;y++)for(let x=280;x<300;x++)source.data.set([...SKIN,255],(y*w+x)*4);
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const out=renderKit(photo,{ pattern:'solid',primary:'#ffffff',secondary:'#ffffff',shorts:'#ffffff',shortsSide:'#000000' });
  const inner=y=>{ let x=289;while(out[(y*w+x)*4]<128)x--;return x; };
  assert.ok(Math.abs(inner(470)-inner(500))<=1);
  assert.ok(out[(430*w+276)*4]>128,'no band beside the hand');
});
test('every side stripe style shows at each width and keeps to the sides',()=>{
  const photo=segment(figure()),options={ pattern:'solid',primary:'#ffffff',secondary:'#ffffff',shorts:'#ffffff',shortsSide:'#000000' };
  const runs=(style,width,y=460)=>{ const out=renderKit(photo,{ ...options,shortsSideStyle:style,shortsSideWidth:width });let n=0,dark=0;for(let x=200;x<289;x++){ const now=out[(y*w+x)*4]<128;if(now)dark++;if(now&&!(out[(y*w+x-1)*4]<128))n++; }assert.ok(out[(y*w+205)*4]>128,style);return [n,dark]; };
  assert.deepEqual(Object.keys(sideStyles),[...SIDE_STYLES]);
  for(const style of SIDE_STYLES){ const count={ double:2,triple:3 }[style]??1,small=runs(style,35),large=runs(style,95);assert.deepEqual([small[0],large[0]],[count,count],style);assert.ok(large[1]>small[1]&&small[1]>0,style);assert.notDeepEqual(renderKit(photo,{ ...options,shortsSideStyle:style,shortsSideWidth:5 }),renderKit(photo,{ ...options,shortsSide:null }),style); }
  assert.ok(runs('wedge',60,490)[1]>runs('wedge',60,430)[1],'the wedge widens on the way down');
  // Kits saved before the styles existed keep their single stripe.
  assert.deepEqual(renderKit(photo,options),renderKit(photo,{ ...options,shortsSideStyle:'single',shortsSideWidth:25 }));
  for(const extra of [{ shortsSideStyle:'toString' },{ shortsSideWidth:4 },{ shortsSideWidth:NaN }])assert.throws(()=>renderKit(photo,{ ...options,...extra }),/side stripes/);
});
test('the hem of the shorts starts on its stitching with one fixed depth, or shows just the corners when the photo ends too early',()=>{
  // A gap parts the legs. The seam hangs in a curve on each of them, a dark groove with a bright ridge on top, and the cloth ends a few px below it.
  const seam=(d,end)=>{ const t=(d-5)/93;return end+93*(-0.4*t*t+0.38*t+0.02); };
  const hemmed=(end,deep)=>{
    const source=figure(),put=(x,y,c)=>source.data.set(c,(y*w+x)*4);
    for(let y=415;y<h;y++)for(let x=94;x<290;x++){
      const d=Math.abs(x-192+0.5),up=end===null?99:seam(d,end)-y;
      if(d<5)put(x,y,[0,0,0,0]);
      else if(up<-deep)put(x,y,d<80?[...SKIN,255]:[0,0,0,0]);
      else { const v=51+(x*7+y*13)%5-2+(Math.abs(up)<=1?-9:Math.abs(up-2)<1?9:0);put(x,y,[v,v,v,255]); }
    }
    return source;
  };
  const options={ pattern:'solid',primary:'#ffffff',secondary:'#ffffff',shorts:'#ffffff' };
  const band=(end,deep=8)=>{ const photo=segment(hemmed(end,deep));assert.deepEqual(photo.problems,[]);const plain=renderKit(photo,options),out=renderKit(photo,{ ...options,shortsHem:'#000000',opacity:{ shorts:40 } });
    return x=>{ const found=[];for(let y=400;y<h;y++)if(photo.shorts[y*w+x]>0.99&&plain[(y*w+x)*4]-out[(y*w+x)*4]>100)found.push(y);return found; }; };
  for(const end of [470,485]){
    const rows=band(end);
    for(const d of [12,30,50,70,90])for(const x of [192-d-1,192+d]){
      const at=rows(x);assert.ok(at.length>4&&Math.abs(at[0]-seam(d,end))<=2.5,`column ${x}: starts at ${at[0]}, seam at ${seam(d,end).toFixed(1)}`);
      assert.equal(at.at(-1)-at[0]+1,at.length,'one piece');assert.ok(at.at(-1)>=seam(d,end)+5,'down to the end of the cloth');
    }
  }
  // 14 px in a portrait 768 px wide, so 7 here, wherever the photo has its stitching.
  for(const deep of [6,7,8]){
    const rows=band(470,deep);
    for(const d of [12,30,50,70,85])for(const x of [192-d-1,192+d]){ const n=rows(x).length;assert.ok(n>=6&&n<=9,`stitching ${deep} px up, column ${x}: ${n} px deep`); }
  }
  const rows=band(null);
  for(const x of [140,244])assert.deepEqual(rows(x),[],'nothing in the middle of the leg');
  for(const x of [97,286]){ const at=rows(x);assert.ok(at.length>0&&at.length<14&&at.at(-1)===h-1,`corner ${x}: ${at}`); }
});
test('sizes out of range fail closed',()=>{
  const photo=segment(figure());
  for(const extra of [{ stripes:2 },{ stripes:4.5 },{ stripes:23 },{ shortsStripes:4.5 },{ width:4 },{ width:96 },{ width:NaN }])assert.throws(()=>renderKit(photo,{ ...kit,...extra }),/Invalid pattern size/);
  for(const value of [-1,101,NaN])assert.throws(()=>renderKit(photo,{ ...kit,opacity:{ sleeves:value } }),/Invalid opacity/);
});

test('every even count gives the requested number of alternating vertical and horizontal bands', () => {
  const s = { half: 100, length: 240, unit: 1, sleeves: [], pit: 100, hemY: 400, U: [], V: [], part: [], round: [] };
  const hard = d => Number(d > 0);
  for (let stripes = 4; stripes <= 20; stripes += 2) {
    const unit = s.half * 2.24 / stripes, tall = s.length / stripes;
    for (const name of ['vertical', 'outlined']) {
      const draw = patterns[name](s, { stripes, width: 50 }, hard), colours = [];
      for (let k = 0; k < stripes; k++) colours.push(draw((k + 0.5 - stripes / 2) * unit, -100, 0));
      assert.ok(colours.every((value, k) => k === 0 || value !== colours[k - 1]), `${name}: ${stripes} bands`);
    }
    for (const name of ['split2', 'split3']) {
      const components = Array.from({ length: name === 'split2' ? 2 : 3 }, (_, k) => patterns[name](s, { stripes, width: 50, component: k + 1 }, hard));
      const colours = Array.from({ length: stripes }, (_, k) => Math.max(...components.map(draw => draw((k + 0.625 - stripes / 2) * unit, -100, 0))));
      assert.ok(colours.every((value, k) => k === 0 || value !== colours[k - 1]), `${name}: ${stripes} bands`);
    }
    const checks = patterns.checks(s, { stripes, width: 50 }, hard), squares = [];
    for (let k = 0; k < stripes; k++) squares.push(checks((k + 0.5 - stripes / 2) * unit, -103, 0, 0) > 0.5);
    assert.ok(squares.every((value, k) => k === 0 || value !== squares[k - 1]), `checks: ${stripes} columns`);
    const horizontal = patterns.horizontal(s, { stripes, width: 50 }, hard), colours = [];
    for (let k = 0; k < stripes; k++) colours.push(horizontal(0, -s.length / 2 + (k + 0.5 - stripes / 2) * tall, 0));
    assert.ok(colours.every((value, k) => k === 0 || value !== colours[k - 1]), `horizontal: ${stripes} bands`);
  }
});

test('odd and even sleeve counts align their inner band with the torso and continue to shirt sides', () => {
  const s = { half: 100, length: 240, unit: 1, sleeves: [{ half: 30 }, { half: 40 }], pit: 100, hemY: 400, U: [], V: [], part: [], round: [] };
  const hard = d => Number(d > 0);
  let sawEvenSleeve = false, sawOddSleeve = false;
  for (let stripes = 3; stripes <= 21; stripes++) for (const width of [20, 50, 80]) {
    const unit = s.half * 2.24 / stripes;
    for (const side of [-1, 1]) {
      const full = s.sleeves[side < 0 ? 0 : 1].half * 2.33, count = Math.max(2, Math.round(full / unit)), size = full / count;
      if (count % 2 === 0) sawEvenSleeve = true; else sawOddSleeve = true;
      const sampleU = count % 2 ? 0 : -side * (count / 2 - 0.5) * size;
      const shift = stripes % 2 ? (((stripes - 1) / 2) % 2 ? 0 : 1) : ((stripes / 2 + (side < 0 ? 1 : 0)) % 2 ? 0 : 1);
      for (const name of ['vertical', 'outlined', 'etched', 'split2', 'split3']) {
        const phase = stripes % 2 ? 0 : (name.startsWith('split') ? width / 100 : 1 - width / 100);
        const draw = patterns[name](s, { stripes, width, component: 1 }, hard);
        const torso = name === 'etched' ? patterns.vertical(s, { stripes, width }, hard) : draw;
        if (name === 'vertical' && width === 50) {
          const bands = Array.from({ length: count }, (_, k) => draw((k + 0.5 - count / 2) * size, -100, side));
          assert.ok(bands.every((v, k) => k === 0 || v !== bands[k - 1]), `sleeve ${side} ${stripes}/${width}: ${count} alternating bands`);
        }
        if (count % 2) assert.equal(draw(sampleU, -100, side), torso((shift - phase) * unit, -100, 0), `${name} ${stripes}/${width}, odd sleeve ${side}`);
        else if (name === 'vertical') {
          assert.notEqual(draw(-0.04 * size, -100, side), draw(0.04 * size, -100, side), `vertical ${stripes}/${width}, even sleeve ${side} meets at centre`);
          if (width === 50) assert.equal(draw(sampleU, -100, side), shift, `vertical ${stripes}/${width}, even sleeve ${side} inner band`);
        }
      }
    }
    if (stripes % 2 === 0 && width === 50) {
      const vertical = patterns.vertical(s, { stripes, width }, hard);
      const uL = Math.max(2, Math.round(s.sleeves[0].half * 2.33 / unit)), uR = Math.max(2, Math.round(s.sleeves[1].half * 2.33 / unit));
      const sL = s.sleeves[0].half * 2.33 / uL, sR = s.sleeves[1].half * 2.33 / uR;
      const innerL = uL % 2 ? 0 : (uL / 2 - 0.5) * sL, innerR = uR % 2 ? 0 : -(uR / 2 - 0.5) * sR;
      assert.notEqual(vertical(innerL, -100, -1), vertical(innerR, -100, 1), `${stripes}/${width}: opposite inner sleeve phases`);
    }
  }
  assert.ok(sawEvenSleeve && sawOddSleeve, 'both even and odd sleeve counts exercised');
  // Outer/side torso stripes continue alternating past s.half * 1.12 instead of clamping to a solid block.
  for (const name of ['vertical', 'outlined', 'split2', 'split3']) {
    const draw = patterns[name](s, { stripes: 5, width: 50, component: 1 }, hard);
    const unit = s.half * 2.24 / 5;
    const beyond = [draw(s.half * 1.12 + unit * 0.25, -100, 0), draw(s.half * 1.12 + unit * 1.25, -100, 0)];
    assert.notEqual(beyond[0], beyond[1], `${name} continues alternating past the shirt side`);
  }
});

test('counted shirt and shorts patterns remain bounded for every count and width', () => {
  const s = { half: 100, length: 240, unit: 1, sleeves: [], pit: 100, hemY: 400, w: 1, U: [], V: [], part: [], round: [], FX: [0], FY: [0] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const names = PATTERNS.filter(hasCount);
  for (let stripes = 3; stripes <= 21; stripes++) for (let width = 5; width <= 95; width++) for (const name of names) {
    for (const isShorts of SHORTS_PATTERNS.includes(name) ? [false, true] : [false]) {
      for (const component of name === 'split3' ? [1, 2, 3] : name === 'split2' ? [1, 2] : [1]) {
        const draw = patterns[name](s, { stripes, width, isShorts, component }, soft);
        for (const u of [-100, -31, 0, 29, 100]) for (const v of [-220, -119, -5]) {
          s.FX[0] = u; s.FY[0] = v;
          const value = draw(u, v, 0, 0);
          assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, `${name} ${stripes}/${width}, shorts ${isShorts}`);
        }
      }
    }
  }
});

test('even counts render both colours in every counted shirt and shorts pattern', () => {
  const photo = segment(figure()), shirt = [], legs = [];
  for (let i = 0; i < w * h; i++) {
    if (photo.shirt[i] === 1 && !photo.surface.part[i]) shirt.push(i);
    if (photo.shorts[i] === 1 && !photo.shirt[i]) legs.push(i);
  }
  const base = { ...kit, primary: '#ffffff', secondary: '#000000', tertiary: '#000000', quaternary: '#000000', shorts: '#ffffff', shortsSecondary: '#000000', sleeves: 'pattern' };
  const visible = (out, pixels) => pixels.filter(i => out[i * 4] < 128).length / pixels.length;
  for (const stripes of [4, 10, 20]) for (const width of [5, 50, 95]) {
    for (const pattern of PATTERNS.filter(hasCount)) {
      const out = renderKit(photo, { ...base, pattern, stripes, width }), share = visible(out, shirt);
      assert.ok(share > 0.003 && share < 0.985, `shirt ${pattern} ${stripes}/${width}: ${share}`);
    }
    for (const shortsPattern of SHORTS_PATTERNS.filter(hasCount)) {
      const out = renderKit(photo, { ...base, pattern: 'solid', shortsPattern, shortsStripes: stripes, shortsWidth: width }), share = visible(out, legs);
      assert.ok(share > 0.003 && share < 0.995, `shorts ${shortsPattern} ${stripes}/${width}: ${share}`);
    }
  }
});
test('the crest stands upright although the cloth slants',()=>{
  const photo=segment(figure());
  const w=photo.w??photo.width,size=40,data=new Uint8ClampedArray(size*size*4);
  for(let i=0;i<size*size;i++)data.set((i/size|0)<size/2?[255,0,0,255]:[0,0,255,255],i*4);
  // Slant the cloth more than a real chest does, then follow the line between the two halves of the crest.
  const s=photo.surface,V=s.V.map((v,i)=>v+0.15*(i%w)-0.15*230),out=renderKit({...photo,surface:{...s,V}},{pattern:'solid',primary:'#ffffff',crest:{width:size,height:size,data}}),line=[];
  for(let x=0;x<w;x++)for(let y=100;y<300;y++){ const a=(y*w+x)*4,b=a+w*4;if(out[a]>out[a+2]+60&&out[b+2]>out[b]+60){ line.push(y);break; } }
  assert.ok(line.length>20&&Math.max(...line)-Math.min(...line)<=2,`${line.length} columns, ${Math.min(...line)}-${Math.max(...line)}`);
});
test('the patch sits on the outer edge of the arm, turned partly out of sight, straight and in proportion',()=>{
  const photo=segment(figure()),s=photo.surface,{ ax,ay }=s.sleeves[0],art=Array.from({ length:40*60 },(_,i)=>i%40<20?[255,0,0,255]:[0,160,0,255]).flat();
  const out=renderKit(photo,{ pattern:'solid',primary:'#ffffff',patch:{ width:40,height:60,data:new Uint8ClampedArray(art) } }),rows=[];
  for(let y=100;y<300;y++){
    const row={ y,edge:-1,red:0,green:0,last:0 };
    for(let x=0;x<w/2;x++){ const i=y*w+x,[r,g,b]=out.slice(i*4,i*4+3);if(photo.shirt[i]<1||s.part[i]!==-1)continue;if(row.edge<0)row.edge=x;const tint=r>g+80&&r>b+80?'red':g>r+60&&g>b+60?'green':'';if(tint){ if(!row.red&&!row.green)row.first=x;row[tint]++;row.last=x; } }
    if(row.red+row.green)rows.push(row);
  }
  const full=rows.slice(12,-12),mean=key=>full.reduce((sum,r)=>sum+r[key],0)/full.length;
  assert.ok(full.length>10,`${rows.length} rows`);
  assert.ok(full.every(r=>r.first-r.edge<=2),'starts at the edge of the sleeve');
  assert.ok(mean('red')<mean('green')*0.75,'the outer half turns away');
  // The inner side is one straight line and the height matches the width of the cloth it covers.
  const slope=(full.at(-1).last-full[0].last)/(full.at(-1).y-full[0].y);
  assert.ok(full.every(r=>Math.abs(r.last-full[0].last-slope*(r.y-full[0].y))<=2.5),'straight');
  assert.ok(Math.abs(rows.length-s.half*0.35*1.5)<s.half*0.35*Math.abs(ax/ay)+6,`${rows.length} rows tall`);
});
test('the hem band stands a third taller than the stitching up to both corners and no stripe shows under it',()=>{
  const photo=segment(figure({ sewn:true })),red=(out,x,y)=>out[(y*w+x)*4]>out[(y*w+x)*4+2]+60;
  assert.deepEqual(photo.problems,[]);
  const band=renderKit(photo,{ pattern:'solid',primary:'#1030a0',hem:'#ff2020',shorts:'#ffffff' });
  for(const d of [0,40,70,80,86])for(const x of [192-d-1,192+d]){
    const row=up=>Math.round(hemRow(d)-up);
    assert.ok(red(band,x,row(10)),`band too low at ${x}`);
    assert.ok(!red(band,x,row(17)),`band too high at ${x}`);
  }
  const hoops=renderKit(photo,{ pattern:'horizontal',primary:'#ffd000',secondary:'#101a80',shorts:'#ffffff' });
  for(let x=108;x<277;x++)for(let y=385;y<h&&photo.shirt[y*w+x]>0.99;y++)assert.ok(hoops[(y*w+x)*4]>120,`stripe under the hem at ${x},${y}`);
});
test('light shorts keep no dark specks on their outline',()=>{
  const photo=segment(figure({ sewn:true })),out=renderKit(photo,{ pattern:'solid',primary:'#ffffff',shorts:'#ffffff' });
  for(let y=420;y<h-4;y++)for(let x=80;x<304;x++){ const p=(y*w+x)*4;if(photo.data[p+3])assert.ok(out[p]>120,`dark speck at ${x},${y}`); }
  // Rounding leftovers must not count as cloth: they have no light of their own to paint with.
  assert.ok([photo.shirt,photo.shorts].every(share=>share.every(v=>v===0||v>=1e-3)));
});

test('curved shorts keep side stripes visible and away from skin at several widths',()=>{
  const source=figure();
  // The cloth pulls in gently at the middle of the leg, while the hands remain outside it.
  for(let y=405;y<h;y++)for(let x=0;x<w;x++){
    const d=Math.abs(x-192+0.5),inset=7*Math.sin(Math.PI*(y-400)/(h-400));
    if(d>=98-inset&&d<98)source.data.fill(0,(y*w+x)*4,(y*w+x)*4+4);
  }
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const options={pattern:'solid',primary:'#ffffff',shorts:'#ffffff',shortsSide:'#000000'};
  for(const style of SIDE_STYLES)for(const width of [5,35,95]){
    const plain=renderKit(photo,{...options,shortsSide:null}),out=renderKit(photo,{...options,shortsSideStyle:style,shortsSideWidth:width});
    for(const y of [420,440,460,480,500])for(const [lo,hi] of [[85,120],[264,299]]){
      let changed=0;
      for(let x=lo;x<hi;x++){const i=y*w+x;assert.equal(out[i*4+3],source.data[i*4+3]);if(plain[i*4]-out[i*4]>10)changed++;if(photo.shorts[i]===0)assert.equal(out[i*4],plain[i*4]);}
      assert.ok(changed>0,`${style} width ${width} row ${y} side ${lo}`);
    }
  }
});

test('a curved shorts hem stays continuous and does not colour visible skin below it',()=>{
  const source=figure(),put=(x,y,c)=>source.data.set(c,(y*w+x)*4);
  const end=d=>480-Math.round(10*((d-48)/48)**2);
  for(let y=415;y<h;y++)for(let x=94;x<290;x++){
    const d=Math.abs(x-192+0.5);
    if(d<5)put(x,y,[0,0,0,0]);
    else if(y>end(d))put(x,y,d<85?[...SKIN,255]:[0,0,0,0]);
    else {const up=end(d)-y,v=51+(Math.abs(up-7)<=1?-9:Math.abs(up-9)<=1?9:0);put(x,y,[v,v,v,255]);}
  }
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const plain=renderKit(photo,{pattern:'solid',primary:'#ffffff',shorts:'#ffffff'});
  const out=renderKit(photo,{pattern:'solid',primary:'#ffffff',shorts:'#ffffff',shortsHem:'#000000'});
  for(const d of [15,30,50,70,80])for(const x of [192-d-1,192+d]){
    const rows=[];for(let y=450;y<490;y++)if(plain[(y*w+x)*4]-out[(y*w+x)*4]>60)rows.push(y);
    assert.ok(rows.length>=4,`hem missing at ${x}`);assert.equal(rows.at(-1)-rows[0]+1,rows.length,`hem broken at ${x}`);
    for(let y=end(d)+3;y<Math.min(end(d)+10,h);y++)assert.deepEqual(out.slice((y*w+x)*4,(y*w+x)*4+4),source.data.slice((y*w+x)*4,(y*w+x)*4+4),`skin at ${x},${y}`);
  }
});

test('a short-lived outline jump near the hem does not pull the side stripe across the leg',()=>{
  const normal=figure(),cut=figure();
  // At the last rows only an inner fragment remains visible on the left leg.
  for(let y=497;y<h;y++)for(let x=0;x<180;x++)if(x<290&&x>94)cut.data.fill(0,(y*w+x)*4,(y*w+x)*4+4);
  const options={pattern:'solid',primary:'#ffffff',shorts:'#ffffff',shortsSide:'#000000',shortsSideStyle:'double',shortsSideWidth:35};
  const a=renderKit(segment(normal),options),b=renderKit(segment(cut),options);
  const darkCentre=(out,y)=>{const xs=[];for(let x=95;x<130;x++)if(out[(y*w+x)*4]<100)xs.push(x);assert.ok(xs.length>2,`stripe missing at ${y}`);return xs.reduce((sum,x)=>sum+x,0)/xs.length;};
  for(const y of [430,450,470,485])assert.ok(Math.abs(darkCentre(a,y)-darkCentre(b,y))<3,`outline jump bends the stripe at ${y}`);
});

test('hair beside the neck cannot create coloured collar patches on the shoulders',()=>{
  const source=figure();
  // Hair reaches the edge of the white shirt outside the actual neck opening.
  for(const [lo,hi] of [[140,153],[231,244]])for(let y=108;y<140;y++)for(let x=lo;x<hi;x++)source.data.set([25,22,19,255],(y*w+x)*4);
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const options={pattern:'solid',primary:'#ffffff',shorts:'#ffffff'};
  const plain=renderKit(photo,options),coloured=renderKit(photo,{...options,collar:'#ff0000'});
  let collar=0;
  for(let y=100;y<180;y++)for(let x=110;x<274;x++){
    const i=(y*w+x)*4,changed=plain[i+1]-coloured[i+1]>30;
    if(changed){collar++;assert.ok(Math.abs(x-192)<41,`collar spills onto shoulder at ${x},${y}`);}
  }
  assert.ok(collar>100,'the collar remains visible');
  for(const x of [145,239])for(let y=110;y<138;y++)assert.deepEqual(coloured.slice((y*w+x)*4,(y*w+x)*4+4),source.data.slice((y*w+x)*4,(y*w+x)*4+4),`hair at ${x},${y}`);
});

test('narrow dark hair strands touching the neckline retain their original colour',()=>{
  const source=figure(), strands=[];
  // Fine strands touch the light shirt but are too narrow for the normal skin core.
  for(const [lo,hi] of [[152,154],[230,232]])for(let y=108;y<139;y++)for(let x=lo;x<=hi;x++){
    source.data.set([30,25,24,255],(y*w+x)*4);if(y>=126)strands.push((y*w+x)*4);
  }
  // A separated fine strand can be enclosed by the cloth mask after hole filling.
  for(let y=130;y<135;y++)for(let x=158;x<=159;x++){
    source.data.set([30,25,24,255],(y*w+x)*4);strands.push((y*w+x)*4);
  }
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  for(const kit of [{primary:'#1559d0',collar:'#ff0000'},{primary:'#101010',collar:'#ffffff'}]){
    const out=renderKit(photo,{pattern:'solid',...kit});
    for(const i of strands)assert.deepEqual(out.slice(i,i+4),source.data.slice(i,i+4),`hair at ${i/4%w},${Math.floor(i/4/w)}`);
  }
});

test('a pale collar fragment separated by hair can receive the collar colour',()=>{
  const source=figure(), fragment=[];
  for(let y=108;y<140;y++)for(let x=150;x<=161;x++)source.data.set([30,25,24,255],(y*w+x)*4);
  for(let y=130;y<135;y++)for(let x=159;x<=161;x++){
    source.data.set([210,210,212,255],(y*w+x)*4);fragment.push((y*w+x)*4);
  }
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const plain=renderKit(photo,{pattern:'solid',primary:'#ffffff'}),coloured=renderKit(photo,{pattern:'solid',primary:'#ffffff',collar:'#ff0000'});
  assert.ok(fragment.filter(i=>plain[i+1]-coloured[i+1]>30).length>=5,'the visible fragment receives collar colour');
  for(let y=126;y<130;y++)for(let x=152;x<=154;x++){
    const i=(y*w+x)*4;assert.deepEqual(coloured.slice(i,i+4),source.data.slice(i,i+4),`hair at ${x},${y}`);
  }
});

test('a shaded collar edge mixed with skin does not stay pale',()=>{
  const source=figure(), fragment=[];
  for(let y=108;y<140;y++)for(let x=150;x<=161;x++)source.data.set([30,25,24,255],(y*w+x)*4);
  // Partially shaded pixels on the visible edge are neither white cloth nor skin.
  for(let y=132;y<135;y++)for(let x=159;x<=161;x++){
    source.data.set([150,140,144,255],(y*w+x)*4);fragment.push((y*w+x)*4);
  }
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const plain=renderKit(photo,{pattern:'solid',primary:'#ffffff'}),coloured=renderKit(photo,{pattern:'solid',primary:'#ffffff',collar:'#ff0000'});
  assert.ok(fragment.filter(i=>plain[i+1]-coloured[i+1]>20).length>=5,'the shaded edge receives collar colour');
  const skin=(130*w+192)*4;
  assert.deepEqual(coloured.slice(skin,skin+4),source.data.slice(skin,skin+4),'skin remains unchanged');
});

test('visible collar pixels above the first solid shirt row use the collar colour',()=>{
  const source=figure(), fragment=[];
  // A small light fragment above the solid shirt can survive only in the soft mask.
  for(let y=116;y<118;y++)for(let x=225;x<227;x++){
    source.data.set([222,223,226,255],(y*w+x)*4);fragment.push((y*w+x)*4);
  }
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  assert.ok(fragment.every(i=>Math.floor(i/4/w)<photo.surface.top),'the fragment lies above the solid shirt');
  const plain=renderKit(photo,{pattern:'solid',primary:'#1559d0'}),coloured=renderKit(photo,{pattern:'solid',primary:'#1559d0',collar:'#ff0000'});
  assert.ok(fragment.some(i=>coloured[i]>plain[i]+30&&coloured[i+2]<plain[i+2]-30),'the fragment follows the collar');
});

test('collar colouring preserves different skin tones next to the neckline',()=>{
  for(const skin of [[224,188,171],[130,90,70],[214,199,192]]){
    const source=figure();
    for(let i=0;i<w*h;i++)if(SKIN.every((v,c)=>source.data[i*4+c]===v))source.data.set([...skin,255],i*4);
    const photo=segment(source);assert.deepEqual(photo.problems,[]);
    const out=renderKit(photo,{pattern:'solid',primary:'#ffffff',collar:'#ff0000'});
    for(let y=125;y<140;y++)for(let x=162;x<222;x++){
      const i=(y*w+x)*4;assert.deepEqual(out.slice(i,i+4),source.data.slice(i,i+4),`skin at ${x},${y}: ${skin}`);
    }
  }
});

test('the collar reaches the visible stitching at the centre of the neck',()=>{
  const source=figure();
  // The sewn groove lies farther from the neck than the default collar width.
  for(let x=177;x<=207;x++)for(let y=151;y<=153;y++)source.data.set([180,181,184,255],(y*w+x)*4);
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const options={pattern:'solid',primary:'#ffffff'},plain=renderKit(photo,options),coloured=renderKit(photo,{...options,collar:'#ff0000'});
  assert.ok(photo.surface.collarBand>w*0.021,'the seam sets the collar width');
  for(const x of [184,192,200]){
    const changed=y=>plain[(y*w+x)*4+1]-coloured[(y*w+x)*4+1]>30;
    assert.ok(changed(151),`the collar misses the seam at ${x}`);
    assert.ok(!changed(158),`the collar extends beyond the seam at ${x}`);
  }
  assert.deepEqual(coloured.slice((135*w+192)*4,(135*w+192)*4+4),source.data.slice((135*w+192)*4,(135*w+192)*4+4),'skin remains unchanged');
});

test('an uneven neck opening does not leave a notch in the centre of the collar',()=>{
  const source=figure();
  // The left side of the opening continues below its centre, as in some real portraits.
  for(let y=140;y<146;y++)for(let x=174;x<192;x++)source.data.set([...SKIN,255],(y*w+x)*4);
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const options={pattern:'solid',primary:'#ffffff'},plain=renderKit(photo,options),coloured=renderKit(photo,{...options,collar:'#ff0000'});
  const pixel=(x,y)=>(y*w+x)*4;
  for(const x of [180,184,188])assert.ok(plain[pixel(x,151)+1]-coloured[pixel(x,151)+1]>30,`missing collar at ${x}`);
  assert.deepEqual(coloured.slice(pixel(184,143),pixel(184,143)+4),source.data.slice(pixel(184,143),pixel(184,143)+4),'skin remains unchanged');
});

test('a warm skin shadow below the shorts receives less hem colour',()=>{
  const source=figure(),put=(x,y,c)=>source.data.set(c,(y*w+x)*4);
  const end=d=>480-Math.round(10*((d-48)/48)**2);
  for(let y=415;y<h;y++)for(let x=94;x<290;x++){
    const d=Math.abs(x-192+0.5),depth=y-end(d);
    if(d<5)put(x,y,[0,0,0,0]);
    else if(depth>0)put(x,y,d<85?[...(depth<4?[43,26,12]:[105,65,35]),255]:[0,0,0,0]);
    else {const up=-depth,v=51+(Math.abs(up-7)<=1?-9:Math.abs(up-9)<=1?9:0);put(x,y,[v,v,v,255]);}
  }
  const photo=segment(source);assert.deepEqual(photo.problems,[]);
  const out=renderKit(photo,{pattern:'solid',primary:'#ffffff',shorts:'#102450',shortsHem:'#f4d94c'});
  for(const x of [161,222]){
    const y=end(30)+3,p=(y*w+x)*4;
    assert.ok(out[p+1]<130,`yellow spills into the skin shadow at ${x},${y}`);
    assert.equal(out[p+3],source.data[p+3]);
    const coloured=Array.from({length:10},(_,k)=>out[((end(30)-k)*w+x)*4+1]>80).filter(Boolean).length;
    assert.ok(coloured>=3,'the hem stays coloured on the cloth');
  }
});

test('coloured cuffs stop at the armpit while remaining visible around both sleeves',()=>{
  const source=figure(),photo=segment(source),s=photo.surface;
  const options={pattern:'solid',primary:'#102450',shorts:'#102450'},base=renderKit(photo,options),out=renderKit(photo,{...options,cuffs:'#f4d94c'});
  let inner=0;const painted={'-1':0,'1':0};
  for(let i=0;i<w*h;i++){
    const arm=s.part[i];if(!arm||photo.shirt[i]<0.99||s.cuff[i]>=1)continue;
    const across=-arm*s.U[i]/s.sleeves[arm<0?0:1].half,p=i*4,change=Math.max(...[0,1,2].map(c=>Math.abs(out[p+c]-base[p+c])));
    if(across>=1.15){inner++;assert.equal(change,0,`cuff extends into the torso at ${i%w},${Math.floor(i/w)}`);}
    if(across<0.7&&change>30)painted[arm]++;
    assert.equal(out[p+3],source.data[p+3]);
  }
  assert.ok(inner>=5,'the synthetic photo contains extrapolated cuff pixels');
  for(const arm of [-1,1])assert.ok(painted[arm]>20,`cuff remains visible on sleeve ${arm}`);
});

test('shirt sponsor remains on the torso below the crest across patterns',()=>{
  const photo=segment(figure()), art={ width:20,height:6,data:new Uint8ClampedArray(20*6*4).fill(255).map((v,i)=>i%4===1?0:v) };
  for(const pattern of Object.keys(patterns)){
    const opts={pattern,primary:'#ffffff',secondary:'#ffffff'}, base=renderKit(photo,opts), out=renderKit(photo,{...opts,sponsor:art}); let count=0, sumY=0;
    for(let i=0;i<w*h;i++) if(Math.abs(out[i*4+1]-base[i*4+1])>30){ count++; sumY+=Math.floor(i/w); assert.equal(photo.surface.part[i],0); assert.ok(i/w>200&&i/w<330); }
    assert.ok(count>100,pattern);
    assert.ok(sumY/count<248,pattern + ': sponsor should remain high on the chest');
  }
  const options={pattern:'solid',primary:'#ffffff'}, base=renderKit(photo,options), crest={width:4,height:4,data:new Uint8ClampedArray(64).fill(255).map((v,i)=>i%4===1?0:v)};
  const sponsored=renderKit(photo,{...options,sponsor:art}), crested=renderKit(photo,{...options,crest});
  for(let i=0;i<w*h;i++) assert.ok(!(base[i*4+1]-sponsored[i*4+1]>30 && base[i*4+1]-crested[i*4+1]>30),'sponsor and crest overlap');
  const tall={width:20,height:13,data:new Uint8ClampedArray(20*13*4).fill(255).map((v,i)=>i%4===1?0:v)}, tallPrint=renderKit(photo,{...options,sponsor:tall});
  for(let i=0;i<w*h;i++) assert.ok(!(base[i*4+1]-tallPrint[i*4+1]>30 && base[i*4+1]-crested[i*4+1]>30),'tall sponsor overlaps crest');
  const tallCrest={width:4,height:8,data:new Uint8ClampedArray(4*8*4).fill(255).map((v,i)=>i%4===1?0:v)}, tallCrestPrint=renderKit(photo,{...options,crest:tallCrest}), both=renderKit(photo,{...options,crest:tallCrest,sponsor:tall});
  for(let i=0;i<w*h;i++) if(base[i*4+1]-tallCrestPrint[i*4+1]>30) assert.ok(photo.surface.collar[i]>w*0.021,'tall crest stays clear of the collar');
  let added=0;
  for(let i=0;i<w*h;i++) if(Math.abs(both[i*4+1]-tallCrestPrint[i*4+1])>30){ added++; assert.ok(!(base[i*4+1]-tallCrestPrint[i*4+1]>30),'tall sponsor overlaps tall crest'); }
  assert.ok(added>100,'tall sponsor stays visible beside a tall crest');
});

test('manufacturer mark is on the opposite side of the chest to the crest', () => {
  const photo=segment(figure()), plain={pattern:'solid',primary:'#ffffff'}, base=renderKit(photo,plain);
  const art={share:0.5,width:4,height:4,data:new Uint8ClampedArray(Array.from({length:64},(_,i)=>i%4===3?255:0))};
  const changed=renderKit(photo,{...plain,manufacturer:art}); let count=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){ const i=(y*w+x)*4; if(changed[i]!==base[i] || changed[i+1]!==base[i+1] || changed[i+2]!==base[i+2]) { assert.ok(x<w/2 && y<400); count++; } }
  assert.ok(count>0);
});

test('sample number appears on the shorts opposite the crest', () => {
  const photo=segment(figure()), kit={pattern:'solid',primary:'#ffffff',shorts:'#aa2233'}, base=renderKit(photo,kit);
  const number={width:4,height:4,data:new Uint8ClampedArray(64).fill(255)};
  const out=renderKit(photo,{...kit,number}); let count=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){ const i=(y*w+x)*4; if(out[i]!==base[i] || out[i+1]!==base[i+1] || out[i+2]!==base[i+2]) { assert.ok(x>w/2 && y>=400); count++; } }
  assert.ok(count>0);
});

test('manufacturer and commercial sponsor do not overlap each other or the crest',()=>{
  const photo=segment(figure()),kit={pattern:'solid',primary:'#ffffff'},base=renderKit(photo,kit);
  const image=(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4).fill(255).map((v,i)=>i%4===1?0:v)});
  const crest=image(12,12),manufacturer={...image(12,12),share:0.5},sponsor=image(30,8);
  const prints=[crest,manufacturer,sponsor].map((art,n)=>renderKit(photo,{...kit,...[{crest:art},{manufacturer:art},{sponsor:art}][n]}));
  const count=[0,0,0];
  for(let i=0;i<w*h;i++){
    const present=prints.map((pixels,n)=>{const painted=base[i*4+1]-pixels[i*4+1]>30;if(painted)count[n]++;return painted});
    assert.ok(present.filter(Boolean).length<=1,'artwork overlaps');
  }
  assert.ok(count.every(n=>n>20),'each mark is visible');
});


test('the number follows the opposite shorts leg as it flares outward',()=>{
  const number={width:4,height:12,data:new Uint8ClampedArray(192).fill(255).map((v,i)=>i%4===1?0:v)};
  const lean=(flare,crest)=>{
    const photo=segment(figure({flare})),plain={pattern:'solid',primary:'#ffffff',shorts:'#ffffff',crest},base=renderKit(photo,plain),out=renderKit(photo,{...plain,number}),at=[];
    for(let y=400;y<h;y++)for(let x=w/2;x<w;x++)if(base[(y*w+x)*4+1]-out[(y*w+x)*4+1]>30)at.push([x,y]);
    assert.ok(at.length>40,'the number is visible');
    const mean=k=>at.reduce((sum,p)=>sum+p[k],0)/at.length,mx=mean(0),my=mean(1),sum=f=>at.reduce((total,[x,y])=>total+f(x-mx,y-my),0);
    return -Math.tan(Math.atan2(2*sum((x,y)=>x*y),sum((x,y)=>y*y-x*x))/2);
  };
  for(const flare of [0,0.15]) for(const crest of [null,{width:12,height:12,data:new Uint8ClampedArray(576).fill(255)}]) {
    const slope=lean(flare,crest);assert.ok(Math.abs(slope+flare)<0.04,`flare ${flare}: slope ${slope}`);
  }
});

test('manufacturer mirrors the club crest at a smaller size',()=>{
  const photo=segment(figure()),kit={pattern:'solid',primary:'#ffffff'},base=renderKit(photo,kit);
  const art={share:0.5,width:12,height:12,data:new Uint8ClampedArray(12*12*4).fill(255).map((v,i)=>i%4===1?0:v)};
  const samples=['crest','manufacturer'].map(key=>{
    const out=renderKit(photo,{...kit,[key]:art}),points=[];
    for(let y=100;y<320;y++)for(let x=0;x<w;x++)if(base[(y*w+x)*4+1]-out[(y*w+x)*4+1]>30)points.push([x,y]);
    assert.ok(points.length>30,`${key} is visible`);
    const avg=axis=>points.reduce((sum,p)=>sum+p[axis],0)/points.length;
    return {x:avg(0),y:avg(1),area:points.length};
  });
  assert.ok(Math.abs(samples[0].x+samples[1].x-(w-1))<3,JSON.stringify(samples));
  assert.ok(Math.abs(samples[0].y-samples[1].y)<3,JSON.stringify(samples));
  assert.ok(samples[0].area/samples[1].area>1.7&&samples[0].area/samples[1].area<2.5,JSON.stringify(samples));
});

test('every manufacturer mark prints in proportion to its canvas',()=>{
  const photo=segment(figure()),kit={pattern:'solid',primary:'#ffffff'},base=renderKit(photo,kit);
  const area=(width,height,share)=>{
    const out=renderKit(photo,{...kit,manufacturer:{width,height,share,data:new Uint8ClampedArray(width*height*4).fill(255).map((v,i)=>i%4===1?0:v)}});let count=0;
    for(let i=0;i<w*h;i++)if(base[i*4+1]-out[i*4+1]>30)count++;
    return count;
  };
  const full=area(24,12,0.6);
  assert.ok(Math.abs(area(24,12,0.3)/full-0.25)<0.06,'half the drawn size prints at half the size');
  assert.ok(Math.abs(area(24,24,0.6)/full-2)<0.2,'the shape does not change the printed width');
});

test('gradient remains continuous where sleeves meet the torso', () => {
  const photo = segment(figure()), s = photo.surface, gradient = patterns.gradient(s);
  let samples = 0;
  for (const seam of s.seam) for (let y = s.top + 30; y < s.pit - 8; y += 3) {
    const x = Math.floor(seam(y)), a = y * w + x - 3, b = y * w + x + 3;
    if (!photo.shirt[a] || !photo.shirt[b] || s.part[a] === s.part[b]) continue;
    const left = gradient(s.U[a], s.V[a], s.part[a]), right = gradient(s.U[b], s.V[b], s.part[b]);
    assert.ok(Math.abs(left - right) < 0.1, `seam ${x},${y}: ${left} / ${right}`);
    samples++;
  }
  assert.ok(samples > 5);
});

test('reversed quarters swap both sleeves without changing the torso', () => {
  const s = { length: 200 }, soft = d => Math.max(0, Math.min(1, d + 0.5));
  const original = patterns.quarters(s, {}, soft);
  const normal = patterns.quarters(s, { reverseSleeves: false }, soft);
  const reversed = patterns.quarters(s, { reverseSleeves: true }, soft);
  for (const part of [-1, 1]) {
    assert.equal(original(20, -50, part), normal(20, -50, part));
    assert.equal(reversed(20, -50, part), 1 - normal(20, -50, part));
  }
  for (const u of [-20, 20]) for (const v of [-150, -50]) {
    assert.equal(reversed(u, v, 0), normal(u, v, 0));
  }
});

test('new patterns have distinct geometry', () => {
  const s = { half: 100, length: 200, unit: 1, sleeves: [], pit: 100, hemY: 400, U: [], V: [], part: [], round: [] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const band = patterns.doubleBand(s, { width: 50 }, soft);
  assert.ok(band(0, -s.length * 0.60, 0) > 0.9 && band(0, -s.length * 0.52, 0) > 0.9);
  assert.ok(band(0, -s.length * 0.56, 0) > 0.9, 'the bands touch');
  assert.ok(band(0, -s.length * 0.56, 0) > 0.9, 'the split aligns with the sponsor');
  const stepped = patterns.stepped(s, { stripes: 7 }, soft);
  assert.ok(stepped(0, -s.length * 0.9, 0) > stepped(0, -s.length * 0.1, 0));
  const dots = patterns.halftone(s, { stripes: 7 }, soft);
  const dotUnit = s.half * 2.24 / 7, dotY = -(0.58 * dotUnit + 0.63 * dotUnit * dotUnit / s.length) / (1 - 0.63 * dotUnit / s.length);
  assert.ok(dots(0, dotY, 0) > dots(s.half * 2.24 / 14, dotY, 0));
  assert.equal(dots(0, 0, 0), 0, 'the lower hem remains clear');
  assert.equal(dots(0, -s.length * 0.75, 0), 0);
});

test('touching chest bands render independently chosen colours on the torso', () => {
  const photo = segment(figure()), s = photo.surface;
  const out = renderKit(photo, { ...kit, pattern: 'doubleBand', width: 50, primary: '#ffffff', secondary: '#ff0000', tertiary: '#0000ff', sleeves: 'pattern' });
  const found = { torso: [0, 0] };
  for (let i = 0; i < w * h; i++) {
    if (photo.shirt[i] < 0.99) continue;
    if (s.part[i]) continue; const group = 'torso';
    const r = out[i * 4], b = out[i * 4 + 2];
    if (r > b + 60) found[group][0]++;
    if (b > r + 60) found[group][1]++;
  }
  for (const [part, counts] of Object.entries(found)) assert.ok(counts.every(n => n > 20), `${part}: ${counts}`);
});

test('split stripes and cross expose separate adjacent colour regions', () => {
  const s = { half: 100, length: 200, unit: 1, sleeves: [], pit: 100, hemY: 400, U: [], V: [], part: [], round: [] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (const [pattern, parts, width] of [['split2', 2, 67], ['split3', 3, 75]]) {
    const unit = s.half * 2.24 / 5, share = width / 100;
    for (let i = 1; i <= parts; i++) {
      const x = (-share + (i - 0.5) * 2 * share / parts) * unit;
      for (let j = 1; j <= parts; j++) assert.equal(patterns[pattern](s, { stripes: 5, width, component: j }, soft)(x, -100, 0), Number(i === j));
    }
  }
  const first = patterns.cross2(s, { width: 35, component: 1 }, soft), second = patterns.cross2(s, { width: 35, component: 2 }, soft);
  const middle = -s.length * 0.56;
  for (const [x, dy] of [[10,-30],[-10,30],[40,-10],[-40,10]]) assert.ok(first(x, middle + dy, 0) > second(x, middle + dy, 0), `first colour ${x}/${dy}`);
  for (const [x, dy] of [[-10,-30],[10,30],[-40,-10],[40,10]]) assert.ok(second(x, middle + dy, 0) > first(x, middle + dy, 0), `second colour ${x}/${dy}`);
});

test('stepped gradient uses equal-height steps and halftone stays in the lower two thirds', () => {
  const s = { half: 100, length: 210, unit: 1, sleeves: [] }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const steps = patterns.stepped(s, { stripes: 7 }), dots = patterns.halftone(s, { stripes: 7 }, soft);
  for (let n = 0; n < 7; n++) {
    const high = -s.length + (n + 0.1) * s.length / 7, low = -s.length + (n + 0.9) * s.length / 7;
    assert.equal(steps(0, high, 0), steps(0, low, 0), `step ${n}`);
    if (n < 6) assert.ok(steps(0, high, 0) > steps(0, low + 0.2 * s.length / 7, 0));
  }
  for (const v of [-200, -160, -145]) for (const u of [-20, 0, 20]) assert.equal(dots(u, v, 0), 0);
  const unit = s.half * 2.24 / 7, last = -(0.58 * unit + 0.63 * unit * unit / s.length) / (1 - 0.63 * unit / s.length);
  assert.ok(dots(0, last, 0) > 0);
  assert.equal(dots(0, 0, 0), 0, 'no dots at the hem');
});

test('etched stripes invert through a diagonal transition then return', () => {
  const s = { half: 100, length: 200, unit: 1, sleeves: [], pit: 100, hemY: 400, U: [], V: [], part: [], round: [] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5)), kit = { stripes: 5, width: 50 };
  const base = patterns.vertical(s, kit, soft), etched = patterns.etched(s, kit, soft), x = s.half * 2.24 / 5;
  const at = d => (d - 0.68 - 0.28 * x / s.half) * s.length;
  const first = base(x, at(-0.15), 0);
  assert.ok(Math.abs(etched(x, at(-0.15), 0) - first) < 0.05);
  assert.ok(Math.abs(etched(x, at(0.20), 0) - (1 - first)) < 0.05);
  assert.ok(Math.abs(etched(x, at(0.65), 0) - first) < 0.05);
});

test('new chest chevron and fading hexagons are confined to the torso', () => {
  const s = { half: 100, length: 200, unit: 1, sleeves: [] }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const chest = patterns.chestChevron(s, { width: 40 }, soft);
  assert.ok(chest(0, -124, 0) > 0.9);
  assert.ok(chest(50, -132, 0) > 0.9);
  assert.equal(chest(0, -124, 1), 0);
  const hive = patterns.hive(s, { stripes: 7 }, soft), unit = s.half * 2.24 / 7;
  assert.equal(hive(0, 0, 0), 0, 'hexagon centres stay empty');
  assert.ok(hive(unit / 2, 0, 0) > 0.9, 'neighbouring outlines meet');
  assert.ok(hive(unit / 2, -s.length * 0.75, 0) < hive(unit / 2, 0, 0), 'outline fades upward');
  assert.equal(hive(unit / 2, 0, 1), 0);
  const band = patterns.crestBand(s, { width: 30 }, soft), checks = patterns.crestChecks(s, { width: 30 }, soft);
  assert.ok(band(52, -100, 0) > 0.9 && band(-52, -100, 0) === 0);
  assert.notEqual(checks(45, -100, 0), checks(59, -100, 0));
  assert.notEqual(checks(45, -100, 0), checks(45, -70, 0));
  assert.equal(band(52, -100, 1), 0);

});

test('halftone hem spacing matches the last row gap at every stripe count', () => {
  const s = { half: 100, length: 300, unit: 1, hemBand: 6 }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (const hem of [null, '#000000']) for (let stripes = 5; stripes <= 21; stripes += 2) {
    const border = hem ? s.hemBand : 0, dot = patterns.halftone(s, { stripes, hem }, soft), segments = [];
    let start = null;
    for (let v = -s.length * 2 / 3; v <= 0.1; v += 0.05) {
      const inside = dot(0, v, 0) > 0.5;
      if (inside && start === null) start = v;
      if (!inside && start !== null) { segments.push([start, v]); start = null; }
    }
    assert.ok(segments.length >= 2, `count ${stripes}: two rows`);
    const last = segments.at(-1), previous = segments.at(-2);
    assert.ok(Math.abs(-border - last[1] - (last[0] - previous[1])) < 0.2, `count ${stripes}: hem and row gaps`);
  }
});

test('outlined stripe pattern continues past the former side cutoff', () => {
  const s = { half: 100, length: 200, unit: 1, sleeves: [{ half: 30 }, { half: 40 }], pit: 100, hemY: 400, U: [], V: [], part: [], round: [] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (let stripes = 3; stripes <= 21; stripes += 2) for (let width = 5; width <= 95; width++) {
    const draw = patterns.outlined(s, { stripes, width }, soft), unit = s.half * 2.24 / stripes;
    const stop = Math.round((s.half * 1.12 - 2 * s.unit) / unit) * unit;
    for (const sign of [-1, 1]) for (const v of [-310, -50]) for (const phase of [0.17, 0.43, 0.71, 0.93]) {
      const u = stop + phase * unit;
      assert.ok(Math.abs(draw(sign * u, v, 0) - draw(sign * (u - 2 * unit), v, 0)) < 1e-8, `${stripes}/${width}: side ${sign}, phase ${phase}`);
    }
  }
});

test('outlined transitions take equal space from both adjacent stripes', () => {
  const s = { half: 1000, length: 2000, unit: 1, sleeves: [], pit: 1000, hemY: 4000, U: [], V: [], part: [], round: [] };
  const hard = d => Number(d > 0);
  for (const stripes of [3, 7, 11, 21]) for (let width = 5; width <= 95; width++) {
    const draw = patterns.outlined(s, { stripes, width }, hard), unit = s.half * 2.24 / stripes, share = width / 100;
    const boundary = 1 - share, span = Math.min(share, 1 - share) * 0.96;
    for (const fraction of [0.51, 0.7, 0.95]) {
      assert.equal(draw((boundary + span * fraction) * unit, -50, 0), 1, `${stripes}/${width}: filled stripe`);
      assert.equal(draw((boundary - span * fraction) * unit, -50, 0), 0, `${stripes}/${width}: adjacent stripe`);
    }
  }
});

test('outlined stripe detail remains visible on both sides of a rendered shirt', () => {
  const photo = segment(figure()), s = photo.surface, stripes = 7, unit = s.half * 2.24 / stripes;
  const stop = Math.round((s.half * 1.12 - 2 * s.unit) / unit) * unit;
  const out = renderKit(photo, { ...kit, pattern: 'outlined', stripes, width: 50, primary: '#ffffff', secondary: '#000000', sleeves: 'pattern' });
  for (const sign of [-1, 1]) {
    const values = [], positions = [];
    for (let i = 0; i < w * h; i++) {
      const y = Math.floor(i / w);
      if (photo.shirt[i] !== 1 || s.part[i] || y < s.pit + 10 || y > s.hemY - 20 || sign * s.U[i] <= stop + s.unit * 2) continue;
      values.push(out[i * 4]);
      positions.push(sign * s.U[i]);
    }
    assert.ok(values.length > 30, `side ${sign}: enough visible cloth beyond the old cutoff`);
    assert.ok(Math.max(...values) - Math.min(...values) > 40, `side ${sign}: range ${Math.min(...values)}–${Math.max(...values)}, u ${Math.min(...positions).toFixed(1)}–${Math.max(...positions).toFixed(1)}, stop ${stop.toFixed(1)}, unit ${unit.toFixed(1)}`);
  }
});

function sleeveStripeGeometry(s, stripes, width, side, split = false) {
  const full = s.sleeves[side < 0 ? 0 : 1].half * 2.33;
  const count = Math.max(2, Math.round(full / (s.half * 2.24 / stripes)));
  const innerColour = stripes % 2 ? Number(stripes % 4 === 1) : Number((stripes / 2 + Number(side < 0)) % 2 === 0);
  const boundary = split ? width / 100 : 1 - width / 100;
  const sign = (innerColour + count / 2 + Number(side > 0)) % 2 ? -1 : 1;
  return { size: full / count, phase: count % 2 ? innerColour : sign * boundary, torsoPhase: stripes % 2 ? 0 : boundary };
}

test('outlined stripes remain bounded, symmetric and aligned on sleeves at every count and width', () => {
  const s = { half: 100, length: 200, unit: 1, sleeves: [{ half: 30 }, { half: 40 }], pit: 100, hemY: 400, U: [], V: [], part: [], round: [] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (let stripes = 3; stripes <= 21; stripes += 2) for (let width = 5; width <= 95; width++) {
    const draw = patterns.outlined(s, { stripes, width }, soft), hard = patterns.outlined(s, { stripes, width }, d => Number(d > 0)), unit = s.half * 2.24 / stripes;
    for (let x = 0.0313; x < 1; x += 0.1) {
      const u = x * unit, value = draw(u, -50, 0);
      assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, `${stripes}/${width}: bounded`);
      assert.ok(Math.abs(value - draw(-u, -50, 0)) < 1e-8, `${stripes}/${width}: symmetry`);
      for (const side of [-1, 1]) {
        const { size, phase, torsoPhase } = sleeveStripeGeometry(s, stripes, width, side);
        assert.equal(hard(x * size, -50, side), hard((x + phase - torsoPhase) * unit, -50, 0), `${stripes}/${width}: sleeve ${side}`);
      }
    }
  }
});

test('outlined transitions scale with width and remain visible at different stripe counts', () => {
  const s = { half: 1000, length: 2000, unit: 1, sleeves: [{ half: 300 }, { half: 400 }], pit: 1000, hemY: 4000, U: [], V: [], part: [], round: [] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (const stripes of [3, 9, 21]) for (const width of [5, 25, 50, 75, 95]) {
    const kit = { stripes, width }, outlined = patterns.outlined(s, kit, soft), vertical = patterns.vertical(s, kit, soft);
    const unit = s.half * 2.24 / stripes, boundary = 1 - width / 100, narrower = Math.min(width, 100 - width) / 100;
    let lateDifference = 0;
    for (let j = 10; j <= 40; j++) {
      const u = (boundary - narrower * j / 100) * unit;
      lateDifference = Math.max(lateDifference, Math.abs(outlined(u, -50, 0) - vertical(u, -50, 0)));
      assert.ok(Math.abs(outlined(u, -50, 0) - outlined(-u, -50, 0)) < 1e-8);
    }
    assert.ok(lateDifference > 0.25, `count ${stripes}, width ${width}: visible extended transition`);
    const outside = (boundary + narrower * 0.9) * unit;
    assert.ok(Math.abs(outlined(outside, -50, 0) - vertical(outside, -50, 0)) < 0.01);
  }
});

test('outlined transitions have three lines that get thinner away from the stripe', () => {
  const s = { half: 2000, length: 4000, unit: 1, sleeves: [{ half: 600 }, { half: 800 }], pit: 2000, hemY: 8000, U: [], V: [], part: [], round: [] };
  const hard = d => Number(d > 0);
  for (const stripes of [3, 9, 21]) for (const width of [5, 25, 50, 75, 95]) {
    const kit = { stripes, width }, outlined = patterns.outlined(s, kit, hard);
    const unit = s.half * 2.24 / stripes, boundary = 1 - width / 100, span = Math.min(width, 100 - width) / 100 * 0.96;
    const runs = []; let start = null;
    for (let j = 1; j <= 2000; j++) {
      const u = (boundary + span / 2 - span * j / 2000) * unit;
      const line = outlined(u, -50, 0) === 1;
      if (line && start === null) start = j;
      if (!line && start !== null) { runs.push(j - start); start = null; }
    }
    assert.equal(runs.length, 3, `count ${stripes}, width ${width}`);
    assert.ok(runs[0] > runs[1] && runs[1] > runs[2], `count ${stripes}, width ${width}: line thickness decreases`);
  }
});

test('all vertical stripe variants use the matching sleeve phase at every count', () => {
  const s = { half: 100, length: 200, unit: 1, sleeves: [{ half: 30 }, { half: 40 }], pit: 100, hemY: 400, U: [], V: [], part: [], round: [] };
  const hard = d => Number(d > 0);
  for (let stripes = 3; stripes <= 21; stripes++) for (const width of [25, 50, 75]) for (const side of [-1, 1]) {
    const unit = s.half * 2.24 / stripes;
    for (const name of ['vertical', 'outlined', 'etched', 'split2', 'split3']) {
      const { size, phase, torsoPhase } = sleeveStripeGeometry(s, stripes, width, side, name.startsWith('split'));
      const components = name === 'split3' ? [1, 2, 3] : name === 'split2' ? [1, 2] : [1];
      for (const component of components) {
        const draw = patterns[name](s, { stripes, width, component }, hard);
        // Etched adds artwork only on the torso; compare its plain sleeve to vertical.
        const reference = name === 'etched' ? patterns.vertical(s, { stripes, width }, hard) : draw;
        for (const x of [-0.413, 0.031, 0.407]) {
          assert.equal(draw(x * size, -100, side), reference((x + phase - torsoPhase) * unit, -100, 0),
            `${name}: count ${stripes}, width ${width}, sleeve ${side}, component ${component}`);
        }
      }
    }
  }
});

test('etched side stripes keep alternating through the former torso cutoff', () => {
  const s = { half: 100, length: 250, unit: 1, sleeves: [], U: [], V: [], part: [], round: [] };
  const hard = d => Number(d > 0), edge = s.half * 1.12;
  for (let stripes = 3; stripes <= 21; stripes++) for (const width of [25, 50, 75]) {
    const etched = patterns.etched(s, { stripes, width }, hard);
    const vertical = patterns.vertical(s, { stripes, width }, hard);
    const unit = s.half * 2.24 / stripes;
    for (const side of [-1, 1]) {
      const colours = new Set();
      for (let k = 0; k < 32; k++) {
        const u = side * (edge + (k + 0.37) * unit / 16);
        // Follow the fully inverted portion of the diagonal etching across the side.
        const v = (0.2 - 0.68 - 0.28 * u / s.half) * s.length;
        const colour = etched(u, v, 0);
        colours.add(colour);
        assert.equal(colour, 1 - vertical(u, v, 0), `count ${stripes}, width ${width}, side ${side}`);
      }
      assert.equal(colours.size, 2);
    }
  }
});

test('hexagons disappear two thirds up and crest checks fit the visible shirt', () => {
  const s = { half: 100, length: 240, unit: 1, hemBand: 6, U: [52], V: [-210], round: [1], part: [0] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (const stripes of [5, 9, 21]) {
    const hive = patterns.hive(s, { stripes }, soft), unit = s.half * 2.24 / stripes;
    for (let x = -100; x <= 100; x += 2) {
      assert.equal(hive(x, -s.length * 2 / 3, 0), 0);
      assert.equal(hive(x, -s.length * 0.8, 0), 0);
    }
    assert.ok(hive(unit / 2, 0, 0) > 0.9);
  }
  for (const width of [15, 30, 60]) for (const hem of [null, '#000000']) {
    const bottom = hem ? -s.hemBand : 0, desired = s.half * width / 100, count = Math.round((bottom + 210) / desired), size = (bottom + 210) / count;
    const checks = patterns.crestChecks(s, { width, hem }, soft);
    for (let row = 0; row < count; row++) {
      const middle = bottom - (row + 0.5) * size;
      assert.equal(checks(52 - size / 2, middle, 0), (row % 2 === 0) ? 1 : 0);
      assert.equal(checks(52 + size / 2, middle, 0), (row % 2 === 1) ? 1 : 0);
    }
    assert.equal(checks(52 - size / 2, bottom - size * 0.01, 0), checks(52 - size / 2, bottom - size * 0.99, 0));
    assert.equal(checks(52 - size / 2, -210 + size * 0.01, 0), checks(52 - size / 2, -210 + size * 0.99, 0));
  }
});

test('sash variants split colours and keep fine lines apart across the shoulder', () => {
  const s = { half: 100, length: 200, unit: 0.1, FX: [], FY: [] }, soft = d => Math.max(0, Math.min(1, d / (1.5 * s.unit) + 0.5));
  const scale = Math.hypot(s.length, s.half * 2.35) / s.length;
  const at = d => { const i = s.FX.length; s.FX.push(d * scale); s.FY.push(-s.length / 2); return i; };
  const kit = { width: 60 }, first = patterns.sash2(s, kit, soft), second = patterns.sash2(s, { ...kit, component: 2 }, soft), lines = patterns.sashLines(s, kit, soft);
  for (const part of [0, -1, 1]) {
    for (const d of [-22.5, -7.5, 7.5, 22.5]) {
      const i = at(d);
      assert.equal(first(0, 0, part, i), Number(d < 0));
      assert.equal(second(0, 0, part, i), Number(d > 0));
    }
    for (const d of [-30, -15, 0, 15, 30]) assert.ok(lines(0, 0, part, at(d)) > 0.9);
    for (const d of [-22.5, -7.5, 7.5, 22.5, 45]) assert.equal(lines(0, 0, part, at(d)), 0);
  }
});

test('two-colour sash renders both chosen colours on the garment', () => {
  const photo = segment(figure()), out = renderKit(photo, { ...kit, pattern: 'sash2', width: 60, primary: '#ffffff', secondary: '#ff0000', tertiary: '#0000ff', sleeves: '#ffffff' });
  const found = [0, 0];
  for (let i = 0; i < w * h; i++) {
    if (photo.shirt[i] < 0.99) continue;
    const r = out[i * 4], b = out[i * 4 + 2];
    if (r > b + 60) found[0]++;
    if (b > r + 60) found[1]++;
  }
  assert.ok(found.every(n => n > 20), `two visible colours: ${found}`);
});


test('opaque sponsor background hides the shirt pattern and leaves the rest untouched', () => {
  const photo = segment(figure()), art = { width: 40, height: 10, data: new Uint8ClampedArray(40 * 10 * 4) };
  for (let y = 3; y < 7; y++) for (let x = 5; x < 35; x++) art.data[(y * 40 + x) * 4 + 3] = 255;
  const options = { ...kit, pattern: 'vertical', primary: '#ff0000', secondary: '#0000ff', sponsor: art };
  const bare = renderKit(photo, options), backed = renderKit(photo, { ...options, sponsorPatch: '#ffffff' });
  let covered = 0;
  for (let i = 0; i < w * h; i++) {
    if (backed[4 * i + 1] > bare[4 * i + 1] + 80) {
      covered++;
      assert.equal(photo.surface.part[i], 0, 'background stays on the torso');
      assert.ok(photo.surface.V[i] > -photo.surface.length * 0.7 && photo.surface.V[i] < -photo.surface.length * 0.4, 'background stays near the sponsor');
    }
  }
  assert.ok(covered > 100, 'opaque backing covers the stripes');
  for (const sign of [-1, 1]) {
    let edge = 0;
    for (let i = 0; i < w * h; i++) {
      const s = photo.surface;
      if (s.part[i] || photo.shirt[i] < 0.99 || sign * s.U[i] < s.half * 0.72 || Math.abs(s.V[i] + s.length * 0.56) > s.length * 0.025) continue;
      if (backed[4 * i + 1] > bare[4 * i + 1] + 60) edge++;
    }
    assert.ok(edge > 10, `continuous band reaches torso edge ${sign}`);
  }
  const noSponsor = renderKit(photo, { ...options, sponsor: null, sponsorPatch: '#ffffff' });
  const noSponsorBare = renderKit(photo, { ...options, sponsor: null });
  assert.deepEqual(noSponsor, noSponsorBare, 'no sponsor means no background');
});

test('checks use complete rows at the hem and at the shoulder', () => {
  const s = { half: 100, length: 240, unit: 1, hemBand: 6, U: [52], V: [-210], round: [1], part: [0], sleeves: [] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (const stripes of [5, 9, 21]) for (const hem of [null, '#000000']) {
    const bottom = hem ? -s.hemBand : 0, unit = s.half * 2.24 / stripes;
    const count = Math.max(3, Math.round((bottom + 210) / unit)), tall = (bottom + 210) / count;
    const checks = patterns.checks(s, { stripes, hem }, soft);
    for (let k = 0; k < count; k++) {
      const a = checks(0, bottom - (k + 0.2) * tall, 0), b = checks(0, bottom - (k + 0.8) * tall, 0);
      assert.equal(a, b, `count ${stripes}, row ${k}`);
      if (k) assert.notEqual(a, checks(0, bottom - (k - 0.2) * tall, 0));
    }
  }
});

test('fan sash stays within its band on the sleeves', () => {
  const s = { half: 100, length: 200, unit: 1, FX: [0, 0, 0], FY: [-180, -100, -20] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (const width of [25, 50, 90]) for (const component of [1, 2]) {
    const draw = patterns.fanSash(s, { width, component }, soft);
    for (let i = 0; i < s.FX.length; i++) {
      const t = (s.FY[i] + s.length) / s.length, center = s.half * (1.20 - 2.40 * t + 0.10 * Math.sin(Math.PI * t)), reach = s.half * width / 100 * (1 - 0.35 * t);
      for (const x of [center - reach - 3, center + reach + 3]) {
        s.FX[i] = x;
        assert.equal(draw(0, 0, -1, i), 0);
        assert.equal(draw(0, 0, 1, i), 0);
      }
      s.FX[i] = center - reach * 0.25;
      assert.equal(draw(0, 0, 0, i), draw(0, 0, -1, i));
    }
  }
});

test('sponsor background has equal padding around off-centre artwork', () => {
  const photo = segment(figure()), art = { width: 80, height: 20, data: new Uint8ClampedArray(80 * 20 * 4) };
  for (let y = 2; y < 10; y++) for (let x = 10; x < 70; x++) art.data[(y * 80 + x) * 4 + 3] = 255;
  const out = renderKit(photo, { ...kit, pattern: 'solid', primary: '#ff0000', sponsor: art, sponsorPatch: '#ffffff' });
  const white = [], black = [];
  for (let y = photo.surface.top; y < photo.surface.hemY; y++) {
    const i = (y * w + 192) * 4, r = out[i], g = out[i + 1], b = out[i + 2];
    if (r > 140 && g > 140 && b > 140) white.push(y);
    if (r < 60 && g < 60 && b < 60) black.push(y);
  }
  assert.ok(white.length > 2 && black.length > 2, 'artwork and background are visible');
  const above = black[0] - white[0], below = white.at(-1) - black.at(-1);
  assert.ok(above >= 3 && below >= 3, `visible padding: top ${above}, bottom ${below}`);
  assert.ok(Math.abs(above - below) <= 2, `top ${above}, bottom ${below}`);
});

test('toggling sponsor background does not resize the sponsor artwork', () => {
  const photo = segment(figure()), art = { width: 24, height: 14, data: new Uint8ClampedArray(24 * 14 * 4) };
  for (let y = 1; y < 13; y++) for (let x = 2; x < 22; x++) {
    const o = (y * 24 + x) * 4;
    art.data[o] = 0; art.data[o + 1] = 0; art.data[o + 2] = 0; art.data[o + 3] = 255;
  }
  const base = { ...kit, pattern: 'solid', primary: '#ffffff', sponsor: art };
  const bare = renderKit(photo, base), backed = renderKit(photo, { ...base, sponsorPatch: '#ffffff' });
  const inkBox = img => {
    let minX = w, maxX = -1, minY = h, maxY = -1;
    for (let y = photo.surface.top; y < photo.surface.hemY; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        if (img[o] < 60 && img[o + 1] < 60 && img[o + 2] < 60) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
    }
    return { minX, maxX, minY, maxY };
  };
  const a = inkBox(bare), b = inkBox(backed);
  assert.ok(a.maxX > a.minX && a.maxY > a.minY, 'sponsor ink is rendered');
  assert.deepEqual(b, a, 'sponsor ink keeps the exact same position and size with a background');
});

test('mirroring both gradients reverses their vertical direction', () => {
  const s = { half: 100, length: 240, unit: 1, sleeves: [] }, opts = { stripes: 7 };
  for (const isShorts of [false, true]) {
    for (const name of ['gradient', 'stepped']) {
      const normal = patterns[name](s, { ...opts, isShorts }), reverse = patterns[name](s, { ...opts, isShorts, mirror: true });
      for (const y of [-220, -120, -20]) assert.ok(Math.abs(normal(0,y,0) + reverse(0,y,0) - 1) < 1e-9, `${name}(shorts=${isShorts}): ${y}`);
      assert.ok(normal(0,-220,0) > normal(0,-20,0));
      assert.ok(reverse(0,-220,0) < reverse(0,-20,0));
    }
  }
});

test('staircase and Redeemer motifs render on the torso and preserve sleeves', () => {
  const s = { half: 100, length: 240, unit: 1 }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const stairs = patterns.staircase(s, { width: 50, mirror: false }, soft), mirrored = patterns.staircase(s, { width: 50, mirror: true }, soft);
  const bear = patterns.bear(s, { width: 50, mirror: false }, soft), bearMirrored = patterns.bear(s, { width: 50, mirror: true }, soft);
  const statue = patterns.redeemer(s, { width: 50, mirror: false }, soft), statueMirrored = patterns.redeemer(s, { width: 50, mirror: true }, soft);
  assert.equal(bear(0, -50, 1), 0); assert.equal(statue(0, -50, -1), 0);
  for (const [x,y] of [[15,-50],[-45,-80],[60,-100]]) {
    assert.equal(stairs(x,y,0), mirrored(-x,y,0));
    assert.equal(bear(x,y,0), bearMirrored(-x,y,0));
  }
  assert.ok(Array.from({ length: 21 }, (_, k) => statue(-20 + k * 2, -2, 0)).some(v => v > 0.8), 'robe continues to hem without pedestal');
  assert.ok(Array.from({ length: 41 }, (_, k) => statue(-80 + k * 4, -180, 0)).some(v => v > 0.8), 'radiating rays reach upper torso');
  assert.equal(statue(98,-238,0), 0, 'outside artwork');
  for (const [x,y] of [[15,-50],[-45,-82],[60,-100]]) assert.equal(statue(x,y,0), statueMirrored(x,y,0));
  for (const pattern of ['staircase', 'bear', 'oak', 'pine', 'redeemer', 'mountains', 'compass', 'helm', 'railway', 'river', 'steelwork', 'millwheel', 'bridge', 'ropes', 'azulejo', 'lighthouse', 'arches', 'azahar', 'olive', 'fields']) {
    const photo=segment(figure()), base=renderKit(photo,{...kit,pattern:'solid',primary:'#ffffff'}), out=renderKit(photo,{...kit,pattern,primary:'#ffffff',secondary:'#000000'});
    assert.ok(out.some((value, i) => i % 4 === 0 && value + 20 < base[i]), pattern);
  }
});

test('motif size scales all full-torso motifs proportionally in both dimensions', () => {
  const s = { half: 100, length: 240, unit: 1 }, small = 25, large = 75;
  const fullScale = w => (0.96 + 0.72 * w / 100);
  const staircaseScale = w => (0.90 + 0.72 * w / 100);
  const lionScale = w => (1.24 + 0.72 * w / 100);
  const oakScale = w => (0.596 + 0.64 * w / 100);
  const pineScale = w => (0.88 + 0.72 * w / 100);
  const bridgeScale = w => (1.04 + 0.72 * w / 100);
  const nauticalScale = w => (1.644 + 1.60 * w / 100);
  const mountainsScale = w => (0.584 + 0.36 * w / 100);
  const floralScale = w => (0.92 + 0.60 * w / 100);
  const oliveScale = w => (0.85 + 0.60 * w / 100);
  const railwayScale = w => (0.50 + 0.44 * w / 100);
  const riverScale = w => (1.05 + 0.70 * w / 100);
  const tileScale = w => (0.55 + 0.50 * w / 100);
  const scale = w => (0.78 + 0.72 * w / 100);
  for (const name of ['staircase', 'floral', 'lion', 'bear', 'redeemer', 'oak', 'pine', 'mountains', 'compass', 'helm', 'railway', 'river', 'steelwork', 'millwheel', 'bridge', 'lighthouse', 'azahar', 'olive', 'fields']) {
    const sc = ['floral', 'azahar'].includes(name) ? floralScale : name === 'olive' ? oliveScale : name === 'mountains' ? mountainsScale : ['compass', 'helm'].includes(name) ? nauticalScale : name === 'staircase' ? staircaseScale : name === 'lion' ? lionScale : name === 'oak' ? oakScale : name === 'pine' ? pineScale : name === 'bridge' ? bridgeScale : ['millwheel', 'lighthouse'].includes(name) ? fullScale : name === 'railway' ? railwayScale : name === 'river' ? riverScale : ['steelwork', 'fields'].includes(name) ? tileScale : scale;
    const cx = name === 'lion' ? s.half * 0.80 : ['millwheel', 'lighthouse'].includes(name) ? s.half * 0.44 : ['compass', 'helm'].includes(name) ? s.half * 0.82 : 0;
    const cy = name === 'lion' ? -s.length * 0.06 : ['compass', 'helm'].includes(name) ? -s.length * 0.14 : 0;
    const a=patterns[name](s,{width:small}), b=patterns[name](s,{width:large});
    let hits=0;
    for(let x=-70;x<=70;x+=10) for(let y=-100;y<=0;y+=10) {
      const one=a(cx+x*sc(small),cy+y*sc(small),0), two=b(cx+x*sc(large),cy+y*sc(large),0);
      assert.ok(Math.abs(one-two)<1e-8, `${name}: ${x},${y}`); if(one>0.5) hits++;
    }
    assert.ok(hits>0, `${name} has visible artwork`);
  }
  // Tall mountains (240x500), compass, helm, and staircase (360x520) all span the full shirt height even at minimum size (width 5).
  for (const name of ['mountains', 'compass', 'helm', 'staircase']) {
    const fn = patterns[name](s, { width: 5, mirror: false });
    assert.ok(Array.from({ length: 96 }, (_, k) => fn(-95 + k * 2, -225, 0)).some(v => v > 0.5), `${name} reaches upper chest at size 5`);
  }
  // Mountains on shorts renders seamless pure topographic contours (no solid mountain peaks).
  const shortsMtn = patterns.mountains(s, { width: 50, mirror: false, isShorts: true });
  const mtnShortsHits = Array.from({ length: 96 }, (_, k) => shortsMtn(-95 + k * 2, -60, 0)).filter(v => v > 0.5).length;
  assert.ok(mtnShortsHits > 0 && mtnShortsHits < 40, `mountains shorts renders thin topographic contours (${mtnShortsHits})`);
  // Railway switch network tiles continuously across the full torso at all sizes and mirrors horizontally.
  for (const width of [15, 50, 85]) {
    const rail = patterns.railway(s, { width, mirror: false });
    const railMirrored = patterns.railway(s, { width, mirror: true });
    assert.ok(Array.from({ length: 41 }, (_, k) => rail(-95 + k * 4, -20, 0)).some(v => v > 0.5), `railway covers lower torso at ${width}`);
    assert.ok(Array.from({ length: 41 }, (_, k) => rail(-95 + k * 4, -220, 0)).some(v => v > 0.5), `railway covers upper torso at ${width}`);
    assert.equal(rail(20, -90, 0), railMirrored(-20, -90, 0), `railway mirrors at ${width}`);
  }
  // Diagonal diamonds default to the flipped orientation on both shirt and shorts and mirror horizontally when enabled.
  const shirtDD = patterns.diagonalDiamonds(s, { stripes: 7, mirror: false });
  const shirtDDMirrored = patterns.diagonalDiamonds(s, { stripes: 7, mirror: true });
  const shortsDD = patterns.diagonalDiamonds(s, { stripes: 7, mirror: false, isShorts: true });
  const shortsDDMirrored = patterns.diagonalDiamonds(s, { stripes: 7, mirror: true, isShorts: true });
  assert.equal(shortsDD(35, -75, 0), shirtDD(35, -75, 0), 'shirt and shorts diagonalDiamonds share the flipped default');
  assert.equal(shirtDDMirrored(35, -75, 0), shirtDD(-35, -75, 0), 'shirt diagonalDiamonds mirror flips horizontally');
  assert.equal(shortsDDMirrored(35, -75, 0), shortsDD(-35, -75, 0), 'shorts diagonalDiamonds mirror flips horizontally');
  // Lion rays extend all the way across the upper opposite torso even at small sizes (width 20).
  const smallLion = patterns.lion(s, { width: 20, mirror: false });
  assert.ok(Array.from({ length: 41 }, (_, k) => smallLion(-95 + k * 4, -225, 0)).some(v => v > 0.5), 'lion rays reach upper opposite torso at size 20');
});

test('maritime waves, Tudor rose, lion head, and halftone fleur-de-lis render cleanly', () => {
  const s = { half: 100, length: 240, unit: 1, hemBand: 8 }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  // Irregular maritime waves occupy the lower two-thirds, keep the upper chest clear, and mirror horizontally.
  const wave = patterns.waves(s, { width: 50, mirror: false }, soft);
  const waveMirrored = patterns.waves(s, { width: 50, mirror: true }, soft);
  assert.equal(wave(0, -100, -1), 0, 'waves stay off sleeves');
  assert.equal(wave(0, -210, 0), 0, 'waves keep upper third clear');
  const lowerSamples = Array.from({ length: 20 }, (_, k) => wave(-80 + k * 8, -70, 0));
  assert.ok(Math.min(...lowerSamples) < 0.2 && Math.max(...lowerSamples) > 0.8, 'waves modulate across lower torso');
  assert.ok(Math.abs(wave(40, -60, 0) - waveMirrored(-40, -60, 0)) < 1e-6, 'waves mirror horizontally');
  // Enriched Tudor rose bouquet, lion head and river map render strongly and mirror horizontally.
  for (const [name, sampleY, sleeveFollow] of [['floral', -55, true], ['lion', -40, true], ['river', -60, true]]) {
    const right = patterns[name](s, { width: 50, mirror: false }, soft);
    const left = patterns[name](s, { width: 50, mirror: true }, soft);
    if (!sleeveFollow) assert.equal(right(50, sampleY, 1), 0, `${name} stays off sleeves`);
    const flankHits = Array.from({ length: 15 }, (_, k) => right(20 + k * 6, sampleY, 0));
    assert.ok(Math.max(...flankHits) > 0.8, `${name} renders strongly on the lower flank`);
    assert.ok(Math.abs(right(60, sampleY, 0) - left(-60, sampleY, 0)) < 1e-6, `${name} mirrors horizontally`);
  }
  // All-over staggered fleur-de-lis jacquard repeats across both torso and sleeves.
  const unit = s.half * 2.24 / 7, rowH = unit * 0.92;
  for (const name of ['fleur']) {
    const fn = patterns[name](s, { stripes: 7 }, soft);
    assert.ok(fn(0, 0, -1) > 0.8, `${name} follows onto sleeves`);
    assert.ok(fn(0, 0, 0) > 0.8, `${name} fills motif centre on even row`);
    assert.ok(fn(unit / 2, -rowH, 0) > 0.8, `${name} staggers motif centre on odd row`);
    assert.ok(fn(0, -rowH * 6, 0) > 0.8, `${name} continues into the upper torso`);
  }
});

test('mirror horizontally flips sash, diagonal, and etched patterns', () => {
  const s = { half: 100, length: 240, unit: 1, w: 3, FX: [-60, 0, 60], FY: [-200, -120, -200], U: [-60, 0, 60], V: [-200, -120, -200], round: [1, 1, 1], part: [0, 0, 0], sleeves: [] };
  const soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  for (const [name, opts] of [
    ['sash', { width: 50 }],
    ['sash2', { width: 50, component: 1 }],
    ['sashLines', { width: 50 }],
    ['fanSash', { width: 50, component: 1 }],
    ['diagonal', { stripes: 5, width: 50 }],
    ['etched', { stripes: 5, width: 50 }]
  ]) {
    const normal = patterns[name](s, { ...opts, mirror: false }, soft);
    const flipped = patterns[name](s, { ...opts, mirror: true }, soft);
    const leftNormal = normal(-60, -200, 0, 0), rightNormal = normal(60, -200, 0, 2);
    const leftFlipped = flipped(-60, -200, 0, 0), rightFlipped = flipped(60, -200, 0, 2);
    assert.ok(Math.abs(leftFlipped - rightNormal) < 1e-6, `${name}: mirrored left matches original right`);
    assert.ok(Math.abs(rightFlipped - leftNormal) < 1e-6, `${name}: mirrored right matches original left`);
  }
});

test('halftone circles reach the lower two thirds and never the upper third', () => {
  const s = { half: 100, length: 300, unit: 1 }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const stripes = 11, unit = s.half * 2.24 / stripes;
  const last = -(0.58 * unit + 0.63 * unit * unit / s.length) / (1 - 0.63 * unit / s.length);
  const dots = patterns.halftone(s, { stripes }, soft), nearTop = last - 8 * unit;
  assert.ok(nearTop < -s.length * 0.5 && nearTop > -s.length * 2 / 3);
  assert.ok(dots(0, nearTop, 0) > 0.5, 'circles extend above the halfway point');
  for (const v of [-201, -230, -299]) for (const u of [-15, 0, 15]) assert.equal(dots(u, v, 0), 0);
});

test('checkered columns and rows continue across both shoulder seams', () => {
  const photo = segment(figure()), s = photo.surface, soft = d => Math.max(0, Math.min(1, d / (1.5 * s.unit) + 0.5));
  for (const stripes of [3, 5, 7, 11, 21]) {
    const draw = patterns.checks(s, { stripes }, soft), compared = [0, 0], same = [0, 0];
    for (let y = s.top + 32; y < s.pit - 10; y++) for (const side of [0, 1]) {
      const x = Math.round(s.seam[side](y)), dir = side === 0 ? 1 : -1;
      const inside = y * w + x + dir, outside = y * w + x - dir;
      if (photo.shirt[inside] < 0.99 || photo.shirt[outside] < 0.99 || s.part[inside] || !s.part[outside]) continue;
      const a = draw(s.U[inside], s.V[inside], 0, inside), b = draw(s.U[outside], s.V[outside], s.part[outside], outside);
      if (Math.abs(a - 0.5) < 0.2 || Math.abs(b - 0.5) < 0.2) continue;
      compared[side]++; if ((a > 0.5) === (b > 0.5)) same[side]++;
    }
    for (const side of [0, 1]) assert.ok(compared[side] > 25 && same[side] / compared[side] > 0.75, `${stripes} columns, side ${side}: ${same[side]}/${compared[side]}`);
  }
});


test('shorts use smaller hexagons without changing the shirt grid', () => {
  const s = { half: 100, length: 240, unit: 1 }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const unit = s.half * 2.24 / 7, shirt = patterns.hive(s, { stripes: 7 }, soft), shorts = patterns.hive(s, { stripes: 7, isShorts: true }, soft);
  assert.ok(shirt(unit * 0.5, 0, 0) > 0.9);
  assert.ok(shorts(unit * 0.4, 0, 0) > 0.9);
  assert.equal(shirt(unit * 0.4, 0, 0), 0);
  assert.equal(shorts(unit * 0.4, -s.length * 0.75, 0), 0);
});

test('fan sash lines vary subtly along the band while remaining inside it', () => {
  const s = { half: 100, length: 200, unit: 1, FX: [], FY: [] }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const draw = patterns.fanSash(s, { width: 50, component: 2 }, soft);
  const sample = (t, ratio) => {
    const center = s.half * (1.20 - 2.40 * t + 0.10 * Math.sin(Math.PI * t)), reach = s.half * 0.5 * (1 - 0.35 * t), step = Math.max(s.unit * 3, reach / 4), i = s.FX.length;
    s.FX.push(center + ratio * step); s.FY.push((t - 1) * s.length); return draw(0, 0, 0, i);
  };
  let different = 0;
  for (let ratio = 0.1; ratio < 3.8; ratio += 0.05) if (Math.abs(sample(0.1, ratio) - sample(0.6, ratio)) > 0.05) different++;
  assert.ok(different > 5, 'the line spacing varies along the sash');
  assert.equal(sample(0.5, 5), 0, 'the lines stay inside the sash');
});

test('fading fishnet draws a symmetric diamond mesh that fades out two thirds up and scales down on shorts', () => {
  const s = { half: 100, length: 240, unit: 1 }, soft = d => Math.max(0, Math.min(1, d / 1.5 + 0.5));
  const unit = s.half * 2.24 / 7, shirt = patterns.fishnet(s, { stripes: 7 }, soft), shorts = patterns.fishnet(s, { stripes: 7, isShorts: true }, soft);
  assert.equal(shirt(0, 0, 0), 0, 'diamond centres stay empty');
  assert.ok(shirt(unit * 0.5, 0, 0) > 0.9, 'mesh intersections are drawn');
  assert.ok(shirt(unit * 0.25, -unit * 0.35, 0) > 0.8, 'diagonal strands connect nodes');
  assert.equal(shirt(unit * 0.25, -unit * 0.35, 0), shirt(-unit * 0.25, -unit * 0.35, 0), 'mesh is left-right symmetric');
  assert.equal(shirt(unit * 0.5, 0, 1), 0, 'sleeves stay plain');
  for (const stripes of [5, 9, 21]) {
    const draw = patterns.fishnet(s, { stripes }, soft);
    for (let x = -100; x <= 100; x += 2) {
      assert.equal(draw(x, -s.length * 2 / 3, 0), 0);
      assert.equal(draw(x, -s.length * 0.8, 0), 0);
    }
  }
  assert.ok(shorts(unit * 0.4, 0, 0) > 0.9, 'shorts use a smaller fishnet grid');
  assert.equal(shirt(unit * 0.4, 0, 0), 0);
  assert.equal(shorts(unit * 0.4, -s.length * 0.75, 0), 0);
});
