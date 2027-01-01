import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './config.js';
import './core.js';
import './player-price.js';

const {config,playerPrice,expectedLater,salePrice}=globalThis.ECOV2_PRICE,{onScale}=globalThis.ECOV2;
const price=(age,...suitabilities)=>playerPrice({age,suitabilities});

test('a 16-year-old costs the C1 Academy cost of the tier',()=>{
 const costs=globalThis.ECOV2.config.economy.academyCosts,bounds=globalThis.ECOV2.config.economy.tierBounds;
 assert.deepEqual(config.anchors.map(x=>x[1]).reverse(),[...costs]);
 config.anchors.forEach(([s,p],i)=>{
  assert.equal(s,(bounds[4-i][0]+bounds[4-i][1])/2);assert.equal(price(16,s).value,p);
 });
});
test('price never falls with suitability nor rises with age',()=>{
 for(let age=16;age<=39;age++)for(let s=40;s<=99;s+=.5){
  const p=price(age,s);
  assert.ok(Number.isSafeInteger(p.value)&&p.low<p.value&&p.value<p.high&&p.low>0);
  if(s<99)assert.ok(price(age,s+.5).value>=p.value,`suitability ${s} age ${age}`);
  if(age<39)assert.ok(price(age+1,s).value<=p.value,`age ${age} suitability ${s}`);
 }
});
test('extra roles add a bounded bonus that fades with the suitability gap',()=>{
 assert.equal(price(22,75).bonus,0);
 assert.ok(price(22,75,75).value>price(22,75).value&&price(22,75,75).bonus>price(22,75,70).bonus&&price(22,75,70).bonus>0);
 assert.equal(price(22,75,65).value,price(22,75).value);
 assert.ok(Math.abs(price(22,...Array(9).fill(75)).bonus-.1)<1e-12);
 assert.deepEqual(price(22,70,75),price(22,75,70));
});
test('the range narrows from 16 to 25 and then stays constant',()=>{
 assert.ok(Math.abs(price(16,75).width-.30)<1e-12);
 assert.ok(price(20,75).width<price(18,75).width);
 assert.equal(price(25,75).width,.15);assert.equal(price(38,75).width,.15);
});
const isRound=v=>Number.isSafeInteger(v)&&/^\d{1,2}0*$/.test(String(v));
test('market values round up to two significant digits; sales use the approved $CC scale',()=>{
 for(let age=16;age<=39;age++)for(let s=1;s<=99;s+=.7){const p=price(age,s,Math.max(1,s-1));for(const v of [p.value,p.low,p.high])assert.ok(isRound(v),`${age} ${s} ${v}`);}
 assert.equal(price(21,79,76,73).value,8_400_000);
 assert.equal(salePrice(5_000_000,6_010_000),5_500_000);
 assert.equal(salePrice(5_480_000,5_590_000),5_500_000);
 assert.equal(salePrice(5_510_000,5_590_000),null); // no amount on the scale fits
 assert.equal(salePrice(12_000_000,12_260_000),12_250_000);
 for(let k=0;k<2000;k++){const floor=300_000+k*9973,ceiling=floor*(1+(k%40)/100),v=salePrice(floor,ceiling);assert.ok(v===null||onScale(BigInt(v))&&v>=floor&&v<=ceiling);}
});
test('expected later player and invalid inputs',()=>{
 assert.deepEqual(expectedLater({age:16,suitabilities:[80]},1),{age:17,suitabilities:[80.7098]});
 assert.equal(expectedLater({age:38,suitabilities:[80]},2),null);
 for(const bad of [{age:15,suitabilities:[70]},{age:40,suitabilities:[70]},{age:20.5,suitabilities:[70]},{age:20,suitabilities:[]},{age:20,suitabilities:[100]},{age:20,suitabilities:[NaN]}])
  assert.throws(()=>playerPrice(bad));
});
test('shared career values match the current game calculator; page embeds these sources',()=>{
 // Read as text: the evidence runner admits only pinned modules.
 const current=readFileSync(new URL('../../backend/src/player-market-value.mjs',import.meta.url),'utf8');
 const literal=key=>JSON.parse(new RegExp(key+String.raw`:Object\.freeze\(([^)]*)\)`).exec(current)[1].replace(/(\d+):/g,'"$1":').replace(/([:,[])\./g,'$10.'));
 for(const key of ['growth','retirement','versatility'])assert.deepEqual(config[key],literal(key));
 const rounding=readFileSync(new URL('../../backend/src/player-market-value-rounding.mjs',import.meta.url),'utf8');
 assert.ok(readFileSync(new URL('./player-price.js',import.meta.url),'utf8').includes(rounding.slice(rounding.indexOf('export function')+7).trim()));
 const page=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 const candidate=JSON.parse(readFileSync(new URL('./manifest.json',import.meta.url),'utf8')).candidate;
 assert.ok(page.includes('<h1>ECONOMY V2 — '+candidate+'</h1>'));
 assert.ok(page.includes(readFileSync(new URL('./config.js',import.meta.url),'utf8')));
 for(const file of ['player-price.js','player-price-ui.js'])assert.ok(page.includes(readFileSync(new URL('./'+file,import.meta.url),'utf8')));
});
