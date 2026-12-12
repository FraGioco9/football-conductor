import {kitAllowedColors,validateKitRenderConfig} from '../../assets/kit-renderer.mjs';
export const SLOTS=Object.freeze(['home','away','third','goalkeeper']);
const copy=x=>JSON.parse(JSON.stringify(x));
export function demoKits(club){
 const [p,s]=kitAllowedColors(club);
 const make=(a,b)=>validateKitRenderConfig({version:1,shirt:{pattern:'solid',primary:a,secondary:b,stripes:5,width:50,sleeves:a,cuffs:b,collar:'round',collarColor:b,hem:false,hemColor:b,back:'solid'},shorts:{pattern:'solid',primary:a,secondary:b,width:50,crest:false,number:false},socks:{pattern:'solid',primary:a,secondary:b,width:50},details:{font:'classic',color:b,outline:false,outlineColor:a}},club);
 return {home:make(p,s),away:make(s,p),third:null,goalkeeper:make('#808080','#000000')};
}
export function createEditorState(club){
 let baseline=demoKits(club),draft=copy(baseline),slot='home';
 return Object.freeze({selected:()=>slot,select(s){if(!SLOTS.includes(s))throw RangeError('Invalid slot');slot=s;},
 current:()=>copy(draft[slot]),snapshot:()=>copy(draft),dirty:()=>JSON.stringify(baseline)!==JSON.stringify(draft),
 change(section,key,value){
  if(!draft[slot]||!['shirt','shorts','socks','details'].includes(section)||!Object.hasOwn(draft[slot][section],key))throw RangeError('Invalid field');
  const next=copy(draft[slot]);next[section][key]=value;draft[slot]=validateKitRenderConfig(next,club);
 },
 createThird(){if(slot==='third'&&draft.third===null)draft.third=copy(draft.home);},
 removeThird(){if(slot==='third')draft.third=null;},
 reset(){draft[slot]=copy(baseline[slot]);},discard(){draft=copy(baseline);},
 saveSession(){baseline=copy(draft);}
 });
}
export function previewWarnings(kits,slot){
 const k=kits[slot];if(!k)return [];
 const warnings=[];
 if(kits.home.shirt.primary===kits.away.shirt.primary)warnings.push('similar');
 const colors=[k.shirt.primary];if(k.shirt.back==='same'&&k.shirt.pattern!=='solid')colors.push(k.shirt.secondary);
 if(colors.includes(k.details.color)&&(!k.details.outline||k.details.outlineColor===k.details.color))warnings.push('contrast');
 return warnings;
}
