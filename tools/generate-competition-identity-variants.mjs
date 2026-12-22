// #955 / #1113 — derive three variants from each pinned public Light Primary.
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {patchRevisions} from "./competition-patch-revisions.mjs";
const root=new URL("../assets/competitions/",import.meta.url);
const provenance={
  "BR-2": {
    "blob": "69f4eeea3e3a21fb15a088fb32e6e8f7638f0143",
    "primarySha256": "67174f7b2b669389742969eecf46b4b7c65702be2d5b0d021ba31556e2730dca",
    "sourceSha256": "1add6c73118c07e6e4f2640e7a8ce8c214fe93855ab85e797618d8d7ffcbc5bd"
  },
  "BR-1": {
    "blob": "c767da67192ea0835c4b922d310171204deb7083",
    "primarySha256": "1d8885fa21b9dff4babf75a9be2c9a3ba6379fc48d8b6b556d54794c16fa78a6",
    "sourceSha256": "44fdcfafc7d36c9c2a39e39044ce8cc25a2754e08c7913c065c3ae8c7608effd"
  },
  "PT-2": {
    "blob": "82860962451237dc4ef4ad38a59c085a641d5c12",
    "primarySha256": "efd679f0bbdc727e6d0e8cf8f4038e2e9ef946652c6590e053d78279556eb565",
    "sourceSha256": "6f670235f68d3019f08fc39550993c36ce85d6b966d4a4329dcaa4db83cd8f1e"
  },
  "NL-2": {
    "blob": "a810fb11aef526efccb5f1351b38f0e1a3ad59c0",
    "primarySha256": "1b7505264dc8b170a5a69ecf5ed8998ccc6417fb28ec8bdaaff9232efe9456bc",
    "sourceSha256": "cff5caca7e91accabdf7065f956bb0448364b3ce109e8b8789b0ae7d0e3aec07"
  },
  "NL-1": {
    "blob": "32f7d7f5fd41fc529599f7e5a0c8ba24b3302f0c",
    "primarySha256": "9017797124441fdba6b433f437f4ac9b9c45f91ff8a234db3245cb58b679fe54",
    "sourceSha256": "a7db64d41109fb8e47d78dfc7b3c20b60f636059fe7bdf74c5d1606a4f3b36a1"
  },
  "PT-1": {
    "blob": "84ce83863f0f3423a69a93b29b35c99dc232fe54",
    "primarySha256": "6eca15982d3bb63b130090f3cae0347d7ea20b48c24af1191b5471cebb20d3d6",
    "sourceSha256": "498724e41489ad3b0a7a584a5e91cce3e8802d1a633496951e016554de1ca373"
  },
  "DE-2": {
    "blob": "93df62d58f18dea0424771f6f7af9ac3791257b1",
    "primarySha256": "8deedec9a9340da7459f1666be64dfd32dbd20ab56d4b5f7503e07a69bffe501",
    "sourceSha256": "cc774aa8c354f4c3c5927e4199abfa44eecfda48636f4d2fd58439481194703d"
  },
  "DE-1": {
    "blob": "ed3460b1a611e7ef2173fa4ed24373715e0ab832",
    "primarySha256": "9c19bb6ad9dceeaef5782ae3880839878bce6e11eec5e6fe5960778b3a836d21",
    "sourceSha256": "8e157510dafcfdfbb6ffc8c60c8e5bbeea1185c1b8e00f9d20177c95106357b3"
  },
  "ENG-2": {
    "blob": "84301df4066fd20f5e84d37b46bb954b3b40911f",
    "primarySha256": "820455118042933a79341315e4cadb3cd99842fdcd4e40513e3a9597a0b73913",
    "sourceSha256": "b0b2de9cb9d1f47f13f99396d9bea780c26a2add376b0a9c99b54892766d107f"
  },
  "ENG-1": {
    "blob": "d41b6b41dd311158b54385bee5001ec8774dd75f",
    "primarySha256": "f13b5891670937b283412ea08ce3682b63e3aa8b1b137887e2a97e1549364b61",
    "sourceSha256": "ac9a2c68ca47307095a0bd84984cd08a4cf66c8a783f967d5f7eedb20ba9ef81"
  },
  "int-1": {
    "blob": "760be5b2953e314930c5ec9d5bc46b71d4904a0c",
    "primarySha256": "93fbc1f2d22a289585127e3c5e75de6fa60109a5601f6cb7143764d66f15460d",
    "sourceSha256": "22af0b637fa3e404c0a3932f53c200d5093a821db0399b3c642b4c84c06944dd"
  },
  "int-2": {
    "blob": "02404731ff92b8f8ad8f184962c90012bfa80fc0",
    "primarySha256": "d80d3d559faaa2e45e9b03990a8b7e71734238f5fd774a24553ba3b2030b3b84",
    "sourceSha256": "fca02fd87d564ae5eade1ec6ebb3f790f5c02b07032cb6cbb8b9f8e816ab9722"
  },
  "IT-1": {
    "blob": "c8b1ffc1f16870f18084dc00eba7446af9fe823a",
    "primarySha256": "20ab3bb0b3f5dc00465e5d6ecaa634c44a53a4ef422e0a4105b95f87258c08df",
    "sourceSha256": "dae3f28840bed51cc908c6128bd067bbdd56538863cbe9fb6410587f564973f5"
  },
  "IT-2": {
    "blob": "b0e3da4ecbb1dd45b9e338b122736031b6750630",
    "primarySha256": "dce90ea385530913c8bfb335a7046ac2e223fa85901a0e5063036f36fdd945e4",
    "sourceSha256": "66bdd8b63174c60ee59cf9d892980998895ddae6f07f3a30e536ee30c57a4f5f"
  },
  "ES-1": {
    "blob": "9ff9fe322f30efdcceb837f70425e64f5a4aec31",
    "primarySha256": "c7a3881cbd4eaa72ceef573dbbd514e09ca6aa7d3c7f3dda928dafb8b8db9f30",
    "sourceSha256": "5d826a800b7c0b5d18fe80beea97ea359e5176daee50e6a2ec2db9a81750246a"
  },
  "ES-2": {
    "blob": "de1def7152fa3873ce4442f0a7e8723df7dec54c",
    "primarySha256": "fbc5e5084c608706bce23165b976a2acf1c711a280f0c117e866d566ef233551",
    "sourceSha256": "0c3fb693ca9538695303312c7028335b6c7f6a71e65a77ce392636b2e5cf87b2"
  },
  "FR-1": {
    "blob": "28c0f57b0ed59f0a131aea618fe5edc5ff0fc5c0",
    "primarySha256": "5e210f9a567ea75e7094b240ca94795300c1c6d48535896743a5b678653885e6",
    "sourceSha256": "34d7eb19edb84768c5baa5b113c0a02accd1a5e21dcd44601a7b14567c9780ea"
  },
  "FR-2": {
    "blob": "adc7923ffdc7e2a3f7dcec30b88f633b91405436",
    "primarySha256": "d2f5a103bbdb3b65e2ec5310b0c38a6060d92da4c4c124cd1f109f8b39a4d111",
    "sourceSha256": "5ad1735bc6ce0a4465832676d5574add9d83ab36ec9e7648c65572f9ec4903df"
  }
};
const approvedFontSha="3192c4e40421bf2824f40f5b0eba1047eacfa7b08d6e8ba6941b803e701a29bf";
function validateGeometry(raw,primary,patch=false){
 let source=raw.trim().replace(/^<\?xml[^?]*\?>\s*/,"");
 if(!source.startsWith("<svg ")||!source.endsWith("</svg>")||/[&]|<!|<\?/.test(source))throw Error("unsafe source XML");
 const stack=[],out=[];let offset=0,rootSeen=false,symbols=0,words=0,patches=0,paths=0;
 const allowed={svg:new Set(["xmlns","viewBox","width","height"]),g:new Set(["id","class","fill","transform"]),path:new Set(["id","class","fill","d","transform","fill-rule"])};
 const transform=/^(?:(?:translate|scale|matrix|rotate)\([-+\d. ,]+\)\s*)+$/;
 for(const match of source.matchAll(/<([^<>]+)>/g)){
  if(source.slice(offset,match.index).trim())throw Error("text in master");
  const token=match[1];
  if(token.startsWith("/")){
   const tag=token.slice(1);
   if(stack.pop()?.tag!==tag)throw Error("bad nesting");
   out.push("</"+tag+">");
  }else{
   const tag=token.match(/^([a-z]+)(?=\s|\/|$)/)?.[1];
   if(!allowed[tag]||(!stack.length&&rootSeen)||(stack.length&&tag==="svg")||stack.at(-1)?.tag==="path")throw Error("unsafe tag");
   const self=token.endsWith("/");
   let rest=token.slice(tag.length).replace(/\/$/,""),attrs={};
   while(rest.trim()){
    const m=rest.match(/^\s+([\w-]+)="([^"<>]*)"/);
    if(!m||!allowed[tag].has(m[1])||Object.hasOwn(attrs,m[1]))throw Error("unsafe attribute "+rest.slice(0,40));
    attrs[m[1]]=m[2];rest=rest.slice(m[0].length);
   }
   if(attrs.transform&&!transform.test(attrs.transform))throw Error("unsafe transform");
   if(attrs.fill&&![primary,"#243039",...(patch?["#F5F1E8"]:[])].includes(attrs.fill))throw Error("unexpected color");
   if(attrs.class&&!/^(Primary|Secondary)$/.test(attrs.class))throw Error("unexpected class");
   if(tag==="svg"){
    if(self||attrs.xmlns!=="http://www.w3.org/2000/svg"||attrs.viewBox!==(patch?"0 0 100 150":"0 0 1024 1480")||(attrs.width&&attrs.width!==(patch?"100":"1024"))||(attrs.height&&attrs.height!==(patch?"150":"1480")))throw Error("master canvas");
    rootSeen=true;out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1480" width="1024" height="1480">');
   }else{
    const top=stack.length===1;
    if(top){if(tag!=="g"||self||!(patch?["Symbol","Patch","Wordmark"]:["Symbol","Wordmark"]).includes(attrs.id))throw Error("top-level groups"); if(attrs.id==="Symbol"){if(words||patches||symbols++)throw Error("symbol order");}else if(attrs.id==="Patch"){if(symbols!==1||words||patches++)throw Error("patch order");}else{if(symbols!==1||patches!==Number(patch)||words++)throw Error("wordmark order");}}
    const fill=attrs.fill??stack.at(-1)?.fill;
    let keep=[];
    if(top)keep.push('id="'+attrs.id+'"');
    if(attrs.transform)keep.push('transform="'+attrs.transform+'"');
    if(tag==="path"){
     paths++;
     if(!attrs.d||!/^[MmZzLlHhVvCcSsQqTtAaEe\d\s.,+\-]+$/.test(attrs.d)||!fill)throw Error("invalid path");
     if(attrs["fill-rule"]&&attrs["fill-rule"]!=="evenodd"&&attrs["fill-rule"]!=="nonzero")throw Error("fill rule");
     keep.push('fill="'+fill+'"','d="'+attrs.d+'"');
     if(attrs["fill-rule"])keep.push('fill-rule="'+attrs["fill-rule"]+'"');
    }
    out.push("<"+tag+(keep.length?" "+keep.join(" "):"")+(self?"/>":">"));
   }
   if(!self)stack.push({tag,fill:attrs.fill??stack.at(-1)?.fill});
  }
  offset=match.index+match[0].length;
 }
 if(stack.length||source.slice(offset).trim()||symbols!==1||words!==1||patches!==Number(patch)||!paths)throw Error("incomplete master");
 return out.join("\n")+"\n";
}
function approvedVariants(raw,p) {
 const outputs={},patch=Object.hasOwn(patchRevisions,p.id),width=patch?100:1024,primaryHeight=patch?150:1480;
 for(const variant of ["primary","compact"])for(const theme of ["light","dark"]){
  if(variant==="primary"&&theme==="light")continue; // Canonical source is never overwritten.
  const height=variant==="primary"?primaryHeight:width;
  let svg=raw.replace(' — Primary Light</title>',` — ${variant==="primary"?"Primary":"Compact"} ${theme==="light"?"Light":"Dark"}</title>`)
   .replace("logo variant. Symbol and outlined wordmark.",variant==="primary"?"logo variant. Symbol and outlined wordmark.":"logo variant. Symbol only.")
   .replace('"variant": "primary"',`"variant": "${variant}"`)
   .replace('"theme": "light"',`"theme": "${theme}"`)
   .replace(`viewBox="0 0 ${width} ${primaryHeight}" width="${width}" height="${primaryHeight}"`,`viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"`)
   .replace(new RegExp('(\\"viewBox\\": \\[\\s*0,\\s*0,\\s*'+width+',\\s*)'+primaryHeight+'(\\s*\\])'),(_,a,b)=>a+height+b);
  if(variant==="compact"&&patch){
   const graph=/^  <g id="Symbol" transform="[^"]+">([\s\S]*?)<\/g>\n  <g id="Patch">[\s\S]*<\/g>\n(?=<\/svg>\n$)/m;
   if(!graph.test(svg))throw Error("missing patch groups "+p.id);
   svg=svg.replace(graph,'  <g id="Symbol">$1</g>\n');
  }else if(variant==="compact"){
   const wordmark=/^  <g id="Wordmark"(?: [^<>]*)?>[\s\S]*<\/g>\n(?=<\/svg>\n$)/m;
   if(!wordmark.test(svg))throw Error("missing final wordmark "+p.id);
   svg=svg.replace(wordmark,"");
   if(svg.includes('id="Wordmark"'))throw Error("wordmark retained "+p.id);
  }
  if(theme==="dark"&&patch)svg=svg.replace(/fill="(#[0-9A-F]{6})"/g,(_,color)=>'fill="'+({[p.primaryLight]:p.primaryDark,"#243039":"#F5F1E8","#F5F1E8":"#243039"}[color]??color)+'"');
  else if(theme==="dark")svg=svg.replaceAll('fill="'+p.primaryLight+'"','fill="'+p.primaryDark+'"').replaceAll('fill="#243039"','fill="#F5F1E8"');
  outputs[variant+"-"+theme]=svg;
 }
 return outputs;
}
const registry=JSON.parse(readFileSync(new URL("../data/competition-identities.json",import.meta.url),"utf8"));
function outputFile(id,name){
 return new URL(id+"/"+name.replace("-light","")+".svg",root);
}
const check=process.argv[2]==="--check";
if(process.argv.length>(check?3:2))throw Error("Usage: node tools/generate-competition-identity-variants.mjs [--check]");
const ids=registry.competitions.map(p=>p.id);
if(ids.length!==18||new Set(ids).size!==18||ids.some(id=>!Object.hasOwn(provenance,id))||Object.keys(provenance).length!==ids.length)throw Error("catalogue identity coverage");
for(const [id,pin] of Object.entries(provenance)){
 const p=registry.competitions.find(v=>v.id===id);
 if(!p?.masterAvailable||!/^#[0-9A-F]{6}$/.test(p.primaryLight)||!/^#[0-9A-F]{6}$/.test(p.primaryDark))throw Error("identity registry "+id);
 const bytes=readFileSync(new URL(id+"/primary.svg",root));
 const hash=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 const sha=createHash("sha256").update(bytes).digest("hex");
 if(hash!==pin.blob||sha!==pin.primarySha256)throw Error("unreviewed primary bytes: "+id);
 const raw=bytes.toString("utf8");
 const header=raw.match(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n(<svg [^<>]+>\n)  <title>[^<>]+<\/title>\n  <desc>[^<>]+<\/desc>\n  <metadata>([\s\S]*?)<\/metadata>\n/);
 if(!header)throw Error("approved primary metadata missing "+id);
 const meta=JSON.parse(header[2]);
 const single=["DE-1","DE-2","NL-1","NL-2"].includes(id);
 if(meta.schemaVersion!==1||meta.project!=="Football Conductor"||meta.competitionId!==id||meta.competitionName!==p.name||meta.assetType!=="competition-logo"||meta.assetRole!=="variant"||meta.variant!=="primary"||meta.theme!=="light"||JSON.stringify(meta.viewBox)!==(Object.hasOwn(patchRevisions,id)?"[0,0,100,150]":"[0,0,1024,1480]")||meta.palette.light.primary!==p.primaryLight||meta.palette.dark.primary!==p.primaryDark||meta.palette.light.secondary!=="#243039"||meta.palette.dark.secondary!=="#F5F1E8"||meta.typography.family!=="Cinzel"||meta.typography.primaryWeight!==900||meta.typography.secondaryWeight!==(single?null:800)||meta.typography.outlined!==true||meta.typography.provenanceStatus!=="verified"||meta.provenance.sourceSha256!==pin.sourceSha256||meta.typography.fontSha256!==approvedFontSha)throw Error("approved primary metadata drift "+id);
 const patch=Object.hasOwn(patchRevisions,id);
 if(patch&&(meta.provenance.designRevision!==patchRevisions[id]||meta.provenance.issue!==1113))throw Error("patch approval metadata");
 validateGeometry(header[1]+raw.slice(header[0].length),p.primaryLight,patch);
 for(const [name,svg] of Object.entries(approvedVariants(raw,p))){
  const file=outputFile(id,name);
  if(check){if(readFileSync(file,"utf8")!==svg)throw Error("variant drift "+id+"/"+name);}
  else writeFileSync(file,svg);
 }
}
console.log("18 pinned Light Primaries / 54 derived variants / 72 canonical runtime SVGs "+(check?"verified":"generated"));
