// DIV-ASSET-07: deterministic SVG paths; no separate logo registry.
import {readFileSync,lstatSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {competitionLogoUrl,themedCompetitionIds} from "../assets/public-image-urls.mjs";
import {patchRevisions} from "./competition-patch-revisions.mjs";
const ROOT=fileURLToPath(new URL("../",import.meta.url));
const CANONICAL=JSON.parse(readFileSync(new URL("../data/divisions.json",import.meta.url),"utf8"));
// Pin remaining original files to exact blob identities from the pre-rework
// approved main tree. Replaced assets no longer require archived copies.
const ORIGINAL_PINS=Object.freeze({});
const NEW_PINS=Object.freeze({
  "BR-2": {
    "primary": "69f4eeea3e3a21fb15a088fb32e6e8f7638f0143",
    "primary-dark": "05cad58fe0e61c0ea47587954c46eed2c792f201",
    "compact": "9a19618dbd171d2f1e1b199e8c52ee8f749d9627",
    "compact-dark": "36847bf871ba3e3de70dffddd7a7a53e1ae0eb91"
  },
  "BR-1": {
    "primary": "c767da67192ea0835c4b922d310171204deb7083",
    "primary-dark": "910b5c41f31c6a5b1a9e09bd85187d791007c996",
    "compact": "0d41ec484b6f6ef61e6d579c5283f25457804140",
    "compact-dark": "4b74f369362b712e91567acf7be422a3264e4b4b"
  },
  "PT-2": {
    "primary": "82860962451237dc4ef4ad38a59c085a641d5c12",
    "primary-dark": "92372785ed15f6c9239f29c77c344f0b843e2b16",
    "compact": "3bd29dcf85d8059e3771d09521b7ba5964ee2320",
    "compact-dark": "fe32e9b1b590b4ec6ca5cbb0966cc3a5eca4b692"
  },
  "NL-2": {
    "primary": "a810fb11aef526efccb5f1351b38f0e1a3ad59c0",
    "primary-dark": "c783d4e0f9342526bdf46eb7157241745f973ade",
    "compact": "c9db81f8e802b09e1bd021cac5db4c811ee24363",
    "compact-dark": "ae847730981d22c53421b639f2db7930e50cdd4f"
  },
  "NL-1": {
    "primary": "32f7d7f5fd41fc529599f7e5a0c8ba24b3302f0c",
    "primary-dark": "0adf5145c4470938bea7698f00ad7811dc2f8440",
    "compact": "547e17a2bc26efbb40334a592abccad834e39f2f",
    "compact-dark": "556de2f3a0175ea6f0dd82ccef8f6e1ec60bc5a1"
  },
  "PT-1": {
    "primary": "84ce83863f0f3423a69a93b29b35c99dc232fe54",
    "primary-dark": "83b5744bfa8278e6172a8c6a331e489174aebde7",
    "compact": "5ef9abd18707eeb5d84ee4b60d12db9952a5d447",
    "compact-dark": "600860ed05fd063e606053711bcfb0597613dc30"
  },
  "DE-2": {
    "primary": "93df62d58f18dea0424771f6f7af9ac3791257b1",
    "primary-dark": "1bac0f6c398dea71a75326037e86f9da0a1a7f3e",
    "compact": "0a4e81bfd3b6e3e6b1762fd36e020cc51e72160b",
    "compact-dark": "a10c98c2cf8f8e50a16734441319791b238bfa2d"
  },
  "DE-1": {
    "primary": "ed3460b1a611e7ef2173fa4ed24373715e0ab832",
    "primary-dark": "0dcc2201fefa2a60795e4ef17428ae8505c73f77",
    "compact": "1906a15afca452842dbb2f523dd857019d09ac74",
    "compact-dark": "99f32d2264977c34a13ae49df919edf8b040f618"
  },
  "ENG-2": {
    "primary": "84301df4066fd20f5e84d37b46bb954b3b40911f",
    "primary-dark": "9f3351ae09bd32c25a447aeb09b321fdb787db9f",
    "compact": "ad050dba6eceddf8338d75629b600cacc6d2fee3",
    "compact-dark": "48dfcdf4824bdf97b159bf1cc06cb12bfaedf7df"
  },
  "ENG-1": {
    "primary": "d41b6b41dd311158b54385bee5001ec8774dd75f",
    "primary-dark": "4fa0f813b392e312bdedfee1f584fdae31d28ced",
    "compact": "3b1fedbdd7b51dfeecd09462a79adf5d30d80495",
    "compact-dark": "275fef5f51924fe1326c079b3c16285b4633ff02"
  },
  "FR-2": {
    "primary": "adc7923ffdc7e2a3f7dcec30b88f633b91405436",
    "primary-dark": "121250790ae5f722c50992eaac250e79f78385f8",
    "compact": "a607d384e2962f8d8d5bc3d6ac08ee8156a28449",
    "compact-dark": "d67f7ff6cdf60bf8e19c0b29062a4654d826e66c"
  },
  "FR-1": {
    "primary": "28c0f57b0ed59f0a131aea618fe5edc5ff0fc5c0",
    "primary-dark": "d3f4cbb5699de5c57363c71127acbe6c047ef385",
    "compact": "1e12762a6d06848844cd6ec91c7e9cd8dc8193ea",
    "compact-dark": "9a8626e5ae748149835538c907ffa5614f27a395"
  },
  "int-1": {
    "compact-dark": "227d9634db0f446a166b22153e8faff864678ed0",
    "compact": "c738a90a0cba5c4a82b57d122d037b4a65b06986",
    "primary-dark": "c7d972b02870f875588405f2bc5a7ec246a3ce04",
    "primary": "760be5b2953e314930c5ec9d5bc46b71d4904a0c"
  },
  "int-2": {
    "compact-dark": "75cbb50856127a57990104ea02d263b5d44fddfd",
    "compact": "b047622c6687bb9c57b2ef74e4905f2efb3db640",
    "primary-dark": "f1bf7a1148603dc51e2d97e24bcc759b6d1e25ba",
    "primary": "02404731ff92b8f8ad8f184962c90012bfa80fc0"
  },
  "IT-1": {
    "compact-dark": "78b3933b8e8ece2d458b08a11d2c167e77415eae",
    "compact": "e66869bb13973c8c923474f693e8c72ba3839bad",
    "primary-dark": "b927985a0faabbc78673a102cacb729ac06e7d56",
    "primary": "c8b1ffc1f16870f18084dc00eba7446af9fe823a"
  },
  "IT-2": {
    "compact-dark": "b92522d2d5df46f12c31e19063e390ce8e5e5405",
    "compact": "a58b52d994b5c77861e68e6aa027a942ed911daa",
    "primary-dark": "5e4f5a445b664780e1e8e16e1ceac9abf04ba80c",
    "primary": "b0e3da4ecbb1dd45b9e338b122736031b6750630"
  },
  "ES-1": {
    "primary": "9ff9fe322f30efdcceb837f70425e64f5a4aec31",
    "primary-dark": "90649b00cfbb7a2b4fc879a8573f2d8b2cdab61f",
    "compact": "c9a53566e4c361245ca2c5e8f426156f32609b4f",
    "compact-dark": "c828955221cc7ab8e5592e33d4c627a79f2cfd8a"
  },
  "ES-2": {
    "primary": "de1def7152fa3873ce4442f0a7e8723df7dec54c",
    "primary-dark": "9634547c6dfc3d37a074891b8b11d7dda5203460",
    "compact": "bcd2a07547e782d9c8051c89e30b447cba244d68",
    "compact-dark": "06348ee53a8236abc2bd3f1b9e140b1ee7112ee1"
  }
});
const identities=JSON.parse(readFileSync(new URL("../data/competition-identities.json",import.meta.url),"utf8"));
const newIdentities=new Map(identities.competitions.filter(d=>themedCompetitionIds.includes(d.id)).map(d=>[d.id,d]));
const fail=message=>{throw Error("Division assets invalid: "+message);};
export const divisionAssetPath=(division,variant)=>{
 const url=competitionLogoUrl(division?.id,variant);
 if(!url)fail("division ID or variant");
 return url.slice(1);
};
// Deliberately narrow XML/CSS grammar for the approved path-only artwork.
// Everything outside this grammar is rejected, including entities and references.
export function validateDivisionSvg(raw,division,{modern=false,patch=false}={}){
 const source=Buffer.isBuffer(raw)?raw.toString("utf8"):raw;
 const svg=source.replace(/^<\?xml version=['"]1\.0['"] encoding=['"][Uu][Tt][Ff]-8['"]\?>\s*/,"").trim();
 if(!svg.startsWith('<svg ')||!svg.endsWith('</svg>')||/[&]|<!|<\?/.test(svg))fail("XML structure");
 const stack=[],allowed={svg:new Set(["xmlns","version","viewBox","width","height"]),style:new Set(),g:new Set(["transform","data-lettering","class"]),path:new Set(["class","d","fill-rule","transform"])};
 const colors=new Set([division.primaryHex,division.secondaryHex,division.ivoryHex].map(c=>c.toLowerCase()));
 let offset=0,rootAttributes,styleCount=0,pathCount=0;
 for(const match of svg.matchAll(/<([^<>]+)>/g)){
  const between=svg.slice(offset,match.index);
  if(stack.at(-1)==="style"){
   const css=between.replace(/tspan\s*\{\s*white-space:pre\s*\}/g,"").replace((patch?/\.s[012]\s*\{\s*fill:\s*(#[0-9a-fA-F]{6})\s*\}/g:/\.s[01]\s*\{\s*fill:\s*(#[0-9a-fA-F]{6})\s*\}/g),(_,color)=>{
    if(!colors.has(color.toLowerCase()))fail("noncanonical color");return "";
   });
   if(css.trim())fail("unsafe CSS");
  }else if(between.trim())fail("text content");
  const token=match[1];
  if(token.startsWith("/")){
   if(stack.pop()!==token.slice(1))fail("XML nesting");
  }else{
   const tag=token.match(/^([a-z]+)(?=\s|\/|$)/)?.[1];
   if(!allowed[tag]||(!stack.length&&rootAttributes)|| (stack.length&&tag==="svg")||stack.at(-1)==="style")fail("element");
   let rest=token.slice(tag.length).replace(/\/$/,""),attrs={};
   while(rest.trim()){
    const a=rest.match(/^\s+([\w-]+)="([^"<>]*)"/);
    if(!a||!allowed[tag].has(a[1])||Object.hasOwn(attrs,a[1]))fail("attribute");
    attrs[a[1]]=a[2];rest=rest.slice(a[0].length);
   }
   if(tag==="svg"){
    rootAttributes=attrs;
    const box=attrs.viewBox?.split(/\s+/).map(Number);
    if(attrs.xmlns!=="http://www.w3.org/2000/svg"||!box||box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)fail("viewBox");
    for(const dim of ["width","height"])if(attrs[dim]!==undefined&&!/^\d+(?:\.\d+)?$/.test(attrs[dim]))fail("dimensions");
   }
   if(tag==="style")styleCount++;
   if(tag==="path"){
    pathCount++;
    if((attrs.class!==undefined&&!(patch?/^s[012]$/:/^s[01]$/).test(attrs.class))||!attrs.d||!/^[MmZzLlHhVvCcSsQqTtAaEe\d\s.,+\-]+$/.test(attrs.d))fail("path");
    if(attrs["fill-rule"]!==undefined&&attrs["fill-rule"]!=="evenodd"&&!(modern&&attrs["fill-rule"]==="nonzero"))fail("fill rule");
   }
   if(attrs.transform!==undefined&&!(modern?/^(?:(?:translate|scale|matrix|rotate)\([-+\d. ,]+\)\s*)+$/:/^(?:(?:translate|scale|matrix)\([-\d. ,]+\)\s*)+$/).test(attrs.transform))fail("transform");
   if(!token.endsWith("/"))stack.push(tag);
  }
  offset=match.index+match[0].length;
 }
 if(stack.length||svg.slice(offset).trim()||styleCount!==1||!pathCount)fail("incomplete XML");
 return svg;
}
// Validate the full annotated asset against its exact reviewed blob, then
// strip informational metadata and semantic IDs for isolated inline rendering.
export function validateModernSvg(raw,id,variant,theme){
 const p=newIdentities.get(id),key=variant+(theme==="dark"?"-dark":"");
 if(!p||!Object.hasOwn(NEW_PINS[id]||{},key)||!["light","dark"].includes(theme))fail("new variant identity");
 const bytes=Buffer.isBuffer(raw)?raw:Buffer.from(raw,"utf8");
 const hash=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 if(hash!==NEW_PINS[id][key])fail("new SVG integrity "+id+"/"+key);
 const patch=Object.hasOwn(patchRevisions,id),w=patch?100:1024,h=variant==="primary"?(patch?150:1480):w;
 const source=bytes.toString("utf8");
 const header=source.match(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n(<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 (?:1024|100) (?:1480|1024|150|100)" width="(?:1024|100)" height="(?:1480|1024|150|100)">\n)  <title>[^<>]+<\/title>\n  <desc>[^<>]+<\/desc>\n  <metadata>([\s\S]*?)<\/metadata>\n/);
 if(!header||!header[1].includes('viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'"'))fail("new SVG header");
 let m;try{m=JSON.parse(header[2]);}catch{fail("new SVG metadata");}
 if(m.schemaVersion!==1||m.project!=="Football Conductor"||m.assetType!=="competition-logo"||m.assetRole!=="variant"||m.competitionId!==id||m.competitionName!==p.name||m.variant!==variant||m.theme!==theme||JSON.stringify(m.viewBox)!==JSON.stringify([0,0,w,h])||m.palette?.light?.primary!==p.primaryLight||m.palette?.dark?.primary!==p.primaryDark||m.palette?.light?.secondary!=="#243039"||m.palette?.dark?.secondary!=="#F5F1E8"||!/^#[0-9A-F]{6}$/.test(p.primaryLight)||!/^#[0-9A-F]{6}$/.test(p.primaryDark)||m.typography?.outlined!==true)fail("new SVG metadata mismatch");
 const primary=theme==="light"?p.primaryLight:p.primaryDark,secondary=theme==="light"?"#243039":"#F5F1E8";
 let graph=source.slice(header[0].length);
 if((graph.match(/<g id="Symbol"/g)||[]).length!==1||(graph.match(/<g id="Wordmark"/g)||[]).length!==(variant==="primary"?1:0))fail("new SVG groups");
 if(patch){
  if((graph.match(/<g id="Patch"/g)||[]).length!==(variant==="primary"?1:0)||m.provenance?.designRevision!==patchRevisions[id]||m.provenance?.issue!==1113)fail("patch groups or approval");
  graph=graph.replace(/(<g) id="Patch"/g,"$1");
 }
 graph=graph.replace(/(<g) id="(?:Symbol|Wordmark)(?:Primary|Secondary)?"/g,"$1");
 // Strip only the exact pinned FR-1 semantic IDs from the inline projection.
 if(id==="BR-2")graph=graph.replace(/(<g) id="(?:Symbol|Wordmark)-(?:Primary|Secondary)"/g,"$1");
 if(id==="FR-1")graph=graph.replace(/(<path) id="Symbol-(?:Primary|Secondary)"/g,"$1").replace(/(<g) id="Wordmark-(?:Primary|Secondary)"/g,"$1");
 // Strip only ENG-1 IDs from its exact blob-pinned projection.
 if(id==="ENG-1")graph=graph.replace(/(<path) id="(?:Blade|BladeAccent|Crossguard|GripLower|GripUpper|Pommel)"/g,"$1").replace(/(<g) id="(?:SWORD|LEAGUE)"/g,"$1");
 // Strip only ENG-2 Symbol path IDs from the exact blob-pinned projection.
 if(id==="ENG-2")graph=graph.replace(/(<path) id="Symbol(?:Primary|Secondary)"/g,"$1");
 // Strip only PT-2 semantic classes from its exact blob-pinned projection.
 if(id==="PT-2")graph=graph.replace(/ class="(?:Primary|Secondary)"/g,"");
 // The legacy restricted parser is reused only to validate a style-based
 // projection. Return explicit fills: two SVG styles in one shadow root
 // would otherwise allow the Dark .s0/.s1 rules to recolor Light.
 let checked=graph.replaceAll('fill="'+primary+'"','class="s0"').replaceAll('fill="'+secondary+'"','class="s1"');
 const third=theme==="light"?"#F5F1E8":"#243039";
 if(patch&&variant==="primary")checked=checked.replaceAll('fill="'+third+'"','class="s2"');
 validateDivisionSvg(header[1]+'<style>.s0 { fill: '+primary+' } .s1 { fill: '+secondary+' }'+(patch&&variant==="primary"?' .s2 { fill: '+third+' }':'')+'</style>\n'+checked,{primaryHex:primary,secondaryHex:secondary,ivoryHex:patch?third:secondary},{modern:true,patch});
 return (header[1]+graph).trim();
}
export function validateDivisionAssets(root=ROOT){
 const divisions=new Map(),paths=new Set();
 const blobHash=raw=>createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex");
 function readOrdinary(path){
  const dirs=path.split("/");dirs.pop();let directory="";
  for(const part of dirs){directory+=(directory?"/":"")+part;if(lstatSync(join(root,directory)).isSymbolicLink())fail("directory symlink");}
  const full=join(root,path);if(lstatSync(full).isSymbolicLink()||!lstatSync(full).isFile())fail("not ordinary file");return readFileSync(full);
 }
 for(const division of CANONICAL){
  const variants={},modern=newIdentities.has(division.id);
  for(const variant of ["primary","compact"]){
   const path=divisionAssetPath(division,variant);
   const raw=readOrdinary(path);
   if(modern){
    variants[variant]=validateModernSvg(raw,division.id,variant,"light");
    const dark=competitionLogoUrl(division.id,variant,"dark").slice(1);
    variants[variant+"-dark"]=validateModernSvg(readOrdinary(dark),division.id,variant,"dark");paths.add(dark);
   }else{
    variants[variant]=validateDivisionSvg(raw,division);
    if(blobHash(raw)!==ORIGINAL_PINS[division.id]?.[variant])fail("original SVG integrity "+division.id+"/"+variant);
   }
   paths.add(path);
  }
  divisions.set(division.id,variants);
 }
 for(const id of themedCompetitionIds.filter(id=>!divisions.has(id))){
  const variants={};
  for(const variant of ["primary","compact"])for(const theme of ["light","dark"]){
   const path=competitionLogoUrl(id,variant,theme).slice(1);
   variants[variant+(theme==="dark"?"-dark":"")]=validateModernSvg(readOrdinary(path),id,variant,theme);paths.add(path);
  }
  divisions.set(id,variants);
 }
 const actual=[];
 const walk=dir=>{for(const entry of readdirSync(join(root,dir),{withFileTypes:true})){
  const path=dir+"/"+entry.name;
  if(entry.isSymbolicLink())fail("symlink");
  if(entry.isDirectory())walk(path);else actual.push(path);
 }};
 walk("assets/competitions");
 if(actual.length!==paths.size||actual.some(p=>!paths.has(p)))fail("unexpected division asset");
 return {divisions,paths};
}
// Sources are byte-identical. Declarative shadow roots isolate their original .s0/.s1 CSS.
export function renderDivisionLogo(id,variant,artwork,{large=false,name=null}={}){
 if(!["primary","compact"].includes(variant))fail("variant");
 const escape=s=>String(s).replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");
 const svg=artwork.get(id)?.[variant],dark=artwork.get(id)?.[variant+"-dark"];
 const a11y=name?'role="img" aria-label="'+escape(name)+'"':'aria-hidden="true"';
 return '<div class="app-competition-logo-placeholder'+(large?' app-competition-logo-placeholder-large':'')+(svg?' app-competition-logo-approved':'')+'" data-division-variant="'+variant+'" '+a11y+'>'+
  (svg?'<template shadowrootmode="open"><style>:host{position:relative}svg{position:absolute;inset:0;display:block;width:100%;height:100%;overflow:visible}'+(dark?'.fc-logo-light{display:var(--fc-logo-light-display,none)}.fc-logo-dark{display:var(--fc-logo-dark-display,block)}':'')+'</style>'+(dark?'<span class="fc-logo-light">'+svg+'</span><span class="fc-logo-dark">'+dark+'</span>':svg)+'</template><span>'+escape(id)+'</span>':escape(id))+'</div>';
}
