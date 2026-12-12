import { KIT_VIEW_BOX, kitGeometryForView } from './kit-geometry.mjs';

// K02-I02: pure renderer and V1 render configuration. No DOM, storage,
// requests, arbitrary SVG, external font dependency or game-data invention.
export const KIT_RENDER_VERSION = 1;
export const KIT_NEUTRALS = Object.freeze(['#FFFFFF','#C0C0C0','#808080','#333333','#000000']);
export const KIT_SHIRT_PATTERNS = Object.freeze(['solid','vertical','horizontal','halves','quarters','sash','central','band','chevron']);
export const KIT_SHORTS_PATTERNS = Object.freeze(['solid','side','bottom']);
export const KIT_SOCKS_PATTERNS = Object.freeze(['solid','single','double','hoops']);
export const KIT_COLLARS = Object.freeze(['round','v','polo']);
export const KIT_FONTS = Object.freeze(['classic','condensed','geometric','varsity']);
const COUNTRIES = ['BR','DE','ENG','ES','FR','IT','NL','PT'];
const fail = key => { throw new RangeError('Invalid kit '+key); };
const hex = value => typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toUpperCase() : fail('color');
const choice = (value, values, key) => values.includes(value) ? value : fail(key);
const flag = (value,key) => typeof value === 'boolean' ? value : fail(key);
const width = (value,key) => Number.isInteger(value) && value>=15 && value<=85 && value%5===0 ? value : fail(key);
const fields = (value, keys, key) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length!==keys.length || keys.some(k=>!Object.hasOwn(value,k))) fail(key);
  return value;
};
function clubKey(club) {
  if (!club || !COUNTRIES.includes(club.countryId) || !Number.isInteger(club.clubId) || club.clubId<1 || club.clubId>40) fail('club');
  return club.countryId+'-'+club.clubId;
}
export function kitAllowedColors(club) {
  clubKey(club);
  return Object.freeze([...new Set([hex(club.primaryColor),hex(club.secondaryColor),...KIT_NEUTRALS])]);
}
export function validateKitRenderConfig(config, club) {
  const palette=kitAllowedColors(club);
  const color=value=>choice(hex(value),palette,'palette');
  fields(config,['version','shirt','shorts','socks','details'],'configuration');
  if(config.version!==KIT_RENDER_VERSION) fail('version');
  const s=fields(config.shirt,['pattern','primary','secondary','stripes','width','sleeves','cuffs','collar','collarColor','hem','hemColor','back'],'shirt');
  const h=fields(config.shorts,['pattern','primary','secondary','width','crest','number'],'shorts');
  const k=fields(config.socks,['pattern','primary','secondary','width'],'socks');
  const d=fields(config.details,['font','color','outline','outlineColor'],'details');
  return {
    version:KIT_RENDER_VERSION,
    shirt:{pattern:choice(s.pattern,KIT_SHIRT_PATTERNS,'shirt pattern'),primary:color(s.primary),secondary:color(s.secondary),
      stripes:choice(s.stripes,[3,5,7,9,11],'stripes'),width:width(s.width,'shirt width'),sleeves:color(s.sleeves),cuffs:color(s.cuffs),
      collar:choice(s.collar,KIT_COLLARS,'collar'),collarColor:color(s.collarColor),hem:flag(s.hem,'hem'),hemColor:color(s.hemColor),back:choice(s.back,['same','solid'],'back')},
    shorts:{pattern:choice(h.pattern,KIT_SHORTS_PATTERNS,'shorts pattern'),primary:color(h.primary),secondary:color(h.secondary),width:width(h.width,'shorts width'),crest:flag(h.crest,'shorts crest'),number:flag(h.number,'shorts number')},
    socks:{pattern:choice(k.pattern,KIT_SOCKS_PATTERNS,'socks pattern'),primary:color(k.primary),secondary:color(k.secondary),width:width(k.width,'socks width')},
    details:{font:choice(d.font,KIT_FONTS,'font'),color:color(d.color),outline:flag(d.outline,'outline'),outlineColor:color(d.outlineColor)}
  };
}

// A trusted canonical club record and published crest catalogue are supplied by
// the consumer, not by the editable kit. Only the exact canonical path is used.
function crestFor(club,catalog) {
  const id=clubKey(club);
  const expected='assets/clubs/'+club.countryId+'/'+club.clubId+'/crest.svg';
  return catalog && Object.hasOwn(catalog,id) && catalog[id]===expected ? '/'+expected : null;
}
const xml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const cleanText = (value,limit,key) => {
  if (typeof value!=='string' || /[\u0000-\u001f\u007f\ufffe\uffff]/u.test(value) || [...value].length>limit || !value.trim()) fail(key);
  // Reject isolated UTF-16 surrogates, while permitting actual Unicode pairs.
  for(const c of value) if(c.length===1 && /[\ud800-\udfff]/u.test(c)) fail(key);
  return value;
};
const n = value => String(Math.round(value*1000)/1000);
const rect=(x,y,w,h,fill)=>'<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" fill="'+fill+'"/>';
const path=(d,fill)=>'<path d="'+d+'" fill="'+fill+'"/>';
const group=(key,content)=>'<g data-kit-part="'+key+'">'+content+'</g>';
const clip=(id,content)=>'<g clip-path="url(#'+id+')">'+content+'</g>';
function stripes(start,length,count,pct,draw) {
  const unit=length/count, half=(count-1)/2, band=2*unit*pct/100;
  let out='';
  // Odd count, symmetric around the middle; central band is always primary.
  for(let i=-half;i<=half;i++) if(Math.abs(i)%2===1) {
    const center=start+length/2+i*unit;
    out+=draw(center-band/2,band);
  }
  return out;
}
function shirtPattern(s,b) {
  const {x,y,width:w,height:h}=b, c=s.secondary, p=s.width/100;
  switch(s.pattern){
    case 'solid': return '';
    case 'vertical': return stripes(x,w,s.stripes,s.width,(a,z)=>rect(a,y,z,h,c));
    case 'horizontal': return stripes(y,h,s.stripes,s.width,(a,z)=>rect(x,a,w,z,c));
    case 'halves': return rect(x+w/2,y,w/2,h,c);
    case 'quarters': return rect(x,y,w/2,h/2,c)+rect(x+w/2,y+h/2,w/2,h/2,c);
    case 'central': return rect(x+w*(1-p)/2,y,w*p,h,c);
    case 'band': return rect(x,y+h*.38-h*p/4,w,h*p/2,c);
    case 'sash': {
      const z=w*p/2;
      return path('M '+n(x-z)+' '+y+' L '+n(x+z)+' '+y+' L '+n(x+w+z)+' '+(y+h)+' L '+n(x+w-z)+' '+(y+h)+' Z',c);
    }
    case 'chevron': {
      const a=y+h*.12, mid=a+h*.23, z=h*p*.32;
      return path('M '+x+' '+n(a)+' L '+n(x+w/2)+' '+n(mid)+' L '+(x+w)+' '+n(a)+' L '+(x+w)+' '+n(a+z)+' L '+n(x+w/2)+' '+n(mid+z)+' L '+x+' '+n(a+z)+' Z',c);
    }
  }
}
function shortsPattern(s) {
  const p=s.width/100, c=s.secondary;
  if(s.pattern==='side'){
    const z=20*p;
    return path('M 39 138 L '+n(39+z)+' 138 L '+n(30+z)+' 194 L 30 194 Z',c)+
      path('M 121 138 L '+n(121-z)+' 138 L '+n(130-z)+' 194 L 130 194 Z',c);
  }
  if(s.pattern==='bottom'){
    const z=22*p;
    // The hem extends beyond the leg edges; the canonical shorts clip trims it.
    return path('M 20 '+n(194-z)+' L 80 '+n(196-z)+' L 140 '+n(194-z)+' L 140 198 L 20 198 Z',c);
  }
  return '';
}
function socksPattern(s) {
  const p=s.width/100,c=s.secondary;
  if(s.pattern==='single') return rect(48,212,64,14*p,c);
  if(s.pattern==='double') return rect(48,212,64,9*p,c)+rect(48,222,64,9*p,c);
  if(s.pattern==='hoops') return Array.from({length:4},(_,i)=>rect(48,210+i*11,64,11*p,c)).join('');
  return '';
}
function markingCrest(bounds,href) {
  const {x,y,width:w,height:h}=bounds;
  if(href) return '<image data-kit-crest="published" href="'+href+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid meet"/>';
  // Neutral missing-art indicator, never a claimed club crest.
  return '<g data-kit-crest="missing"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="2" fill="none" stroke="#808080" stroke-width="1" stroke-dasharray="2 2"/></g>';
}
// System font stacks are provisional visual styles, not a claim of bundled
// licensed font files or cross-platform pixel equivalence. Final fonts: I07.
const fonts=Object.freeze({
  classic:'Arial, sans-serif',condensed:'Arial, sans-serif',
  geometric:'monospace',varsity:'Georgia, serif'
});
function markingText(value,b,d,key) {
  if(value===null) return '';
  const count=[...value].length, size=key==='name'?10:key==='shorts-number'?14:46;
  const maxWidth=b.width*(d.font==='condensed'?.76:1);
  const estimate=size*count*(d.font==='geometric'?.62:.65);
  const fit=estimate>maxWidth?' textLength="'+n(maxWidth)+'" lengthAdjust="spacingAndGlyphs"':'';
  const stroke=d.outline?' stroke="'+d.outlineColor+'" stroke-width="'+(key==='number'?1.5:.6)+'" paint-order="stroke fill"':'';
  return '<text data-kit-marking="'+key+'" x="'+n(b.x+b.width/2)+'" y="'+n(b.y+b.height*.83)+'" text-anchor="middle" font-family="'+fonts[d.font]+'" font-size="'+size+'" font-weight="700" fill="'+d.color+'"'+fit+stroke+'>'+xml(value)+'</text>';
}
export function renderKitSvg(config,{club,crestCatalog,view,instanceId,label,name=null,number=null}={}) {
  const k=validateKitRenderConfig(config,club), g=kitGeometryForView(view);
  if(typeof instanceId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(instanceId)) fail('instance ID');
  const title=cleanText(label,160,'label');
  const playerName=name===null?null:cleanText(name,80,'player name');
  const playerNumber=number===null?null:Number.isInteger(number)&&number>=1&&number<=99?String(number):fail('player number');
  const id='kit-'+instanceId+'-'+view+'-', href=crestFor(club,crestCatalog);
  const s=k.shirt,h=k.shorts,z=k.socks,d=k.details;
  const clipDef=(key,paths)=>'<clipPath id="'+id+key+'" clipPathUnits="userSpaceOnUse">'+paths.map(p=>'<path d="'+p+'"/>').join('')+'</clipPath>';
  const defs='<defs>'+clipDef('shirt',[g.shirt.outline])+clipDef('torso',[g.shirt.torso])+clipDef('shorts',[g.shorts.outline])+clipDef('socks',[g.socks.left,g.socks.right])+'</defs>';
  let shirt=path(g.shirt.outline,s.primary);
  if(view==='front'||s.back==='same') shirt+=clip(id+'torso',shirtPattern(s,g.shirt.patternBounds));
  shirt+=path(g.shirt.leftSleeve,s.sleeves)+path(g.shirt.rightSleeve,s.sleeves)+path(g.shirt.leftCuff,s.cuffs)+path(g.shirt.rightCuff,s.cuffs);
  if(s.hem) shirt+=path(g.shirt.hem,s.hemColor);
  const collar=g.collar[view==='back'?'back':s.collar];
  shirt=clip(id+'shirt',shirt+'<path d="'+collar+'" fill="'+(view==='front'&&s.collar==='polo'?s.collarColor:'none')+'" stroke="'+s.collarColor+'" stroke-width="4" stroke-linejoin="round"/>');
  if(view==='front') shirt+=markingCrest(g.shirt.chestCrest,href);
  else shirt+=markingText(playerName,g.shirt.nameBounds,d,'name')+markingText(playerNumber,g.shirt.numberBounds,d,'number');
  let shorts=path(g.shorts.outline,h.primary)+clip(id+'shorts',shortsPattern(h));
  if(view==='front'){
    if(h.crest) shorts+=markingCrest(g.shorts.crestBounds,href);
    if(h.number) shorts+=markingText(playerNumber,g.shorts.numberBounds,d,'shorts-number');
  }
  const socks=path(g.socks.left,z.primary)+path(g.socks.right,z.primary)+clip(id+'socks',socksPattern(z));
  // Caller must supply a unique instanceId per simultaneously mounted kit;
  // no mutable global counters. Missing authoritative player values stay absent.
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+KIT_VIEW_BOX+'" role="img" aria-label="'+xml(title)+'" data-kit-version="'+KIT_RENDER_VERSION+'">'+defs+group('shirt',shirt)+group('shorts',shorts)+group('socks',socks)+'</svg>';
}
