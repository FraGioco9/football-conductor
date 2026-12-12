import test from 'node:test';
import assert from 'node:assert/strict';
import {KIT_NEUTRALS,KIT_SHIRT_PATTERNS,KIT_SHORTS_PATTERNS,KIT_SOCKS_PATTERNS,KIT_COLLARS,KIT_FONTS,kitAllowedColors,validateKitRenderConfig,renderKitSvg} from '../assets/kit-renderer.mjs';

const club={countryId:'IT',clubId:1,primaryColor:'#245991',secondaryColor:'#B62D3A'};
const crestCatalog={'IT-1':'assets/clubs/IT/1/crest.svg'};
const options={club,crestCatalog,view:'front',instanceId:'sample',label:'Kit',name:'Example',number:10};
const cfg=()=>({version:1,shirt:{pattern:'vertical',primary:'#245991',secondary:'#FFFFFF',stripes:5,width:50,sleeves:'#B62D3A',cuffs:'#C0C0C0',collar:'round',collarColor:'#808080',hem:true,hemColor:'#000000',back:'same'},shorts:{pattern:'side',primary:'#333333',secondary:'#B62D3A',width:50,crest:true,number:true},socks:{pattern:'double',primary:'#FFFFFF',secondary:'#245991',width:50},details:{font:'classic',color:'#FFFFFF',outline:true,outlineColor:'#000000'}});
const render=(c=cfg(),o={})=>renderKitSvg(c,{...options,...o});
const part=(svg,key)=>svg.split('data-kit-part="'+key+'">')[1].split('data-kit-part=')[0];
test('palette exact five neutrals + canonical club colors, normalized and deduplicated',()=>{
  assert.equal(KIT_NEUTRALS.join(','),'#FFFFFF,#C0C0C0,#808080,#333333,#000000');
  assert.equal(kitAllowedColors(club).length,7);
  assert.equal(kitAllowedColors({...club,primaryColor:'#ffffff'}).length,6);
  const c=cfg();c.shirt.primary='#245991';assert.equal(validateKitRenderConfig(c,club).shirt.primary,'#245991');
  for(const value of ['#FF00FF','red','url(x)','" onload="x']){const v=cfg();v.shirt.primary=value;assert.throws(()=>render(v),RangeError);}
});
test('strict shape, enum, width, count and boolean validation',()=>{
  for(const [section,key,value] of [['shirt','pattern','x'],['shirt','stripes',4],['shirt','width',86],['shirt','width',16],['shirt','hem',1],['shorts','crest','true'],['socks','width',0],['details','font','x'],['details','outlineColor','#123456']]){
    const c=cfg();c[section][key]=value;assert.throws(()=>render(c),RangeError);
  }
  assert.throws(()=>render({...cfg(),version:2}),RangeError);
  assert.throws(()=>render({...cfg(),customSvg:'<svg/>'}),RangeError);
  const c=cfg();delete c.shirt.cuffs;assert.throws(()=>render(c),RangeError);
});
test('all nine shirt patterns render distinctly and deterministic, front/back geometry fixed',()=>{
  const results=new Set();
  for(const pattern of KIT_SHIRT_PATTERNS){
    const c=cfg();c.shirt.pattern=pattern;
    const front=render(c),back=render(c,{view:'back'});
    assert.equal(render(c),front);assert.match(front,/viewBox="0 0 160 270"/);
    assert.match(back,/viewBox="0 0 160 270"/);
    results.add(part(front,'shirt'));
    assert.equal((front.match(/data-kit-part=/g)||[]).length,3);
  }
  assert.equal(results.size,9);
});
test('each applicable shirt width and stripe count changes the SVG',()=>{
  for(const pattern of ['vertical','horizontal','sash','central','band','chevron']){
    const c=cfg();c.shirt.pattern=pattern;c.shirt.width=15;
    const first=render(c);c.shirt.width=85;assert.notEqual(render(c),first);
  }
  for(const pattern of ['vertical','horizontal']){
    const c=cfg();c.shirt.pattern=pattern;
    const outputs=new Set([3,5,7,9,11].map(count=>{c.shirt.stripes=count;return render(c);}));
    assert.equal(outputs.size,5);
  }
});
test('independent shirt controls and collar, optional hem and solid back',()=>{
  for(const key of ['sleeves','cuffs','collarColor','hemColor']){
    const c=cfg(),before=render(c);c.shirt[key]='#FFFFFF';assert.notEqual(render(c),before);
  }
  const c=cfg(),before=render(c);c.shirt.hem=false;assert.notEqual(render(c),before);
  assert.equal(new Set(KIT_COLLARS.map(collar=>{c.shirt.collar=collar;return render(c);})).size,3);
  const back=render(c,{view:'back'});c.shirt.back='solid';assert.notEqual(render(c,{view:'back'}),back);
});
test('all shorts and socks patterns, widths and independent colors',()=>{
  for(const [section,patterns] of [['shorts',KIT_SHORTS_PATTERNS],['socks',KIT_SOCKS_PATTERNS]]){
    const c=cfg();const distinct=new Set();
    for(const pattern of patterns){
      c[section].pattern=pattern;c[section].width=15;const first=render(c);distinct.add(first);
      c[section].width=85;if(pattern!=='solid')assert.notEqual(render(c),first);
    }
    assert.equal(distinct.size,patterns.length);
    c[section].pattern=patterns[1];const before=render(c);c[section].secondary='#808080';assert.notEqual(render(c),before);
  }
});
test('canonical crest only; missing artwork clearly flagged; no crest from user URL',()=>{
  const c=cfg();assert.equal((render(c).match(/data-kit-crest="published"/g)||[]).length,2);
  assert.match(render(c),/href="\/assets\/clubs\/IT\/1\/crest.svg"/);
  for(const catalog of [{},{'IT-1':'https://external.invalid/crest.svg'},{'IT-1':'assets/clubs/IT/2/crest.svg'}]){
    const svg=render(c,{crestCatalog:catalog});assert.match(svg,/data-kit-crest="missing"/);assert.ok(!svg.includes('href='));
  }
  c.shorts.crest=false;assert.equal((render(c).match(/data-kit-crest="published"/g)||[]).length,1);
  assert.ok(!render(c,{view:'back'}).includes('data-kit-crest'));
});
test('markings use only supplied player values, independent typography and outline',()=>{
  const c=cfg(),back=()=>render(c,{view:'back'});
  assert.match(back(),/>Example<\/text>/);assert.match(back(),/>10<\/text>/);
  assert.ok(!render(c,{view:'back',name:null,number:null}).includes('data-kit-marking'));
  assert.ok(!render(c,{number:null}).includes('data-kit-marking="shorts-number"'));
  c.shorts.number=false;assert.ok(!render(c).includes('data-kit-marking="shorts-number"'));
  assert.equal(new Set(KIT_FONTS.map(font=>{c.details.font=font;return back();})).size,4);
  c.details.outline=false;assert.ok(!back().includes('paint-order'));
  assert.throws(()=>render(c,{number:0}),RangeError);assert.throws(()=>render(c,{number:'10'}),RangeError);
});
test('escape XML labels/player text, reject malformed text and unsafe instance IDs',()=>{
  const svg=render(cfg(),{view:'back',name:'A<&" B',label:'Kit " <&'});
  assert.match(svg,/A&lt;&amp;&quot; B/);assert.match(svg,/Kit &quot; &lt;&amp;/);
  for(const id of ['','1bad','" onload="x','x y','a'.repeat(65)])assert.throws(()=>render(cfg(),{instanceId:id}),RangeError);
  assert.throws(()=>render(cfg(),{name:'a\u0000b'}),RangeError);
  assert.throws(()=>render(cfg(),{name:'\ud800'}),RangeError);
  assert.throws(()=>render(cfg(),{view:'side'}),RangeError);
});
test('unique clip namespaces, all local references resolved and config unchanged',()=>{
  const c=cfg(),original=JSON.stringify(c);
  const svgs=[render(c),render(c,{view:'back'}),render(c,{instanceId:'another'})];
  const ids=new Set();
  for(const svg of svgs){
    const local=[...svg.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(local.length,4);
    for(const id of local){assert.ok(!ids.has(id));ids.add(id);}
    for(const match of svg.matchAll(/url\(#([^)]+)\)/g))assert.ok(local.includes(match[1]));
  }
  assert.equal(JSON.stringify(c),original);
});
