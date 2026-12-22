// #955 — deterministic canonical competition SVG generation (source provenance + runtime files).
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {patchRevisions} from "./competition-patch-revisions.mjs";
const root=new URL("../docs/divisions/sources/",import.meta.url);
const provenance={
  "BR-2": {
    "blob": "545769d2f9a348cb31ad2417396dea715ba90d05",
    "masterSha256": "af22a3c5dc74d9edcbfd36233c7733371f7addee394b5d73a760b027db6de3a2",
    "sourceSha256": "1add6c73118c07e6e4f2640e7a8ce8c214fe93855ab85e797618d8d7ffcbc5bd"
  },
  "BR-1": {
    "blob": "1f615150fdb06ef0dae1c24fded0bcea93f77619",
    "masterSha256": "268f1f578713737bf72951756c93830cc59bce86edf0f311688897583c3390f9",
    "sourceSha256": "44fdcfafc7d36c9c2a39e39044ce8cc25a2754e08c7913c065c3ae8c7608effd"
  },
  "PT-2": {
    "blob": "049aa431ec3b641ebaf25c070cb603e8d6d7c403",
    "masterSha256": "5f2c2cc58e575adee74ca713ce39cc5d9d9eb2d40936177e464e4982badb7e68",
    "sourceSha256": "6f670235f68d3019f08fc39550993c36ce85d6b966d4a4329dcaa4db83cd8f1e"
  },
  "NL-2": {
    "blob": "161cfa132d1e22166a77a26d92a5642c2a8a0985",
    "masterSha256": "fee6b53ca095af19157c0d549310fed21591a295fff7944e346a3ce85cf24240",
    "sourceSha256": "cff5caca7e91accabdf7065f956bb0448364b3ce109e8b8789b0ae7d0e3aec07"
  },
  "NL-1": {
    "blob": "d4166241270613ee05467122bf84ab722516dc63",
    "masterSha256": "6fd8db5e990cd64aab57558ca80f8577784fe151d8a62d87d74db78bd4868ff4",
    "sourceSha256": "a7db64d41109fb8e47d78dfc7b3c20b60f636059fe7bdf74c5d1606a4f3b36a1"
  },
  "PT-1": {
    "blob": "2fcb9ce2d5a948de6a63b431c73edd002b7521f4",
    "masterSha256": "fe96a7cc85f497ffb3b5bc28fd64f7228a3fdd058fdfdc2ee8fda382591a1994",
    "sourceSha256": "498724e41489ad3b0a7a584a5e91cce3e8802d1a633496951e016554de1ca373"
  },
  "DE-2": {
    "blob": "277da4e835b9503d163fd530a875851579ee5c99",
    "masterSha256": "8ec5e28aeb0e06d8e96f1bb6a471dbc02ecb7db88e0eb91c8c0ddcb09ffc2533",
    "sourceSha256": "cc774aa8c354f4c3c5927e4199abfa44eecfda48636f4d2fd58439481194703d"
  },
  "DE-1": {
    "blob": "8aaf09e55779353028e618627acab6dfc0bc7261",
    "masterSha256": "c2cf0170afd69394c89951f62fb73796c1adf0ce2eef0728b4d1a947c6f06001",
    "sourceSha256": "8e157510dafcfdfbb6ffc8c60c8e5bbeea1185c1b8e00f9d20177c95106357b3"
  },
  "ENG-2": {
    "blob": "32390878f917ddadd20a5a4a24599878a5335874",
    "masterSha256": "4365da8b6a7a3c7c5cc8127a7634b49e5bea3b92bb53cbaeee28ac6a2d8e4ebe",
    "sourceSha256": "b0b2de9cb9d1f47f13f99396d9bea780c26a2add376b0a9c99b54892766d107f"
  },
  "ENG-1": {
    "blob": "ee2ea5cf739185eb6ef1876b3f1f16ce2c0f42a5",
    "masterSha256": "f035f021cda1d2f4323766ad2ad3f6adbbb1501f0150f21e3e65b1c5d8aa235a",
    "sourceSha256": "ac9a2c68ca47307095a0bd84984cd08a4cf66c8a783f967d5f7eedb20ba9ef81"
  },
  "int-1": {
    "blob": "f0c51c324a41117b7a053e2b4cddb6042bf5edc7",
    "masterSha256": "457fa6c28e8e054b1e66324ef9ab11c3fe484b8faab65045dff8c90ee32c7112",
    "sourceSha256": "22af0b637fa3e404c0a3932f53c200d5093a821db0399b3c642b4c84c06944dd"
  },
  "int-2": {
    "blob": "c3d3c50ed30cf35b89dd730b5e145a4aada405a9",
    "masterSha256": "9c88ffa1a597200c5240e255b140209e7ec2b5829d9e505b05327324449b7a31",
    "sourceSha256": "fca02fd87d564ae5eade1ec6ebb3f790f5c02b07032cb6cbb8b9f8e816ab9722"
  },
  "IT-1": {
    "blob": "043ec1d86b2bac514a9d27ccd9ae868b36b250cd",
    "masterSha256": "6f05eb11401824de2df52069c1be7082d3c439f87ceceed58c84c327332834b3",
    "sourceSha256": "dae3f28840bed51cc908c6128bd067bbdd56538863cbe9fb6410587f564973f5"
  },
  "IT-2": {
    "blob": "7a0e323bad3e9fa3faf2d9a132d778ca32264748",
    "masterSha256": "e4e6706513219390e4315b99982b1d9e5963bd44e49c982c07314dfc59892329",
    "sourceSha256": "66bdd8b63174c60ee59cf9d892980998895ddae6f07f3a30e536ee30c57a4f5f"
  },
  "ES-1": {
    "blob": "95c60f0fc507b7304d95d47267dcd592b8cf087f",
    "masterSha256": "28aa12730431f88c03c5d8ae31244ed38c3d5a1fef7a266b75475254bbf0ee3c",
    "sourceSha256": "5d826a800b7c0b5d18fe80beea97ea359e5176daee50e6a2ec2db9a81750246a"
  },
  "ES-2": {
    "blob": "0c447859f79321b8e4c5e34d883bdf25979f7ccc",
    "masterSha256": "f692695c45609417b8068c37692a0bd4518fc1084ece8809de1db7f5262aedf3",
    "sourceSha256": "0c3fb693ca9538695303312c7028335b6c7f6a71e65a77ce392636b2e5cf87b2"
  },
  "FR-1": {
    "blob": "eebdc3d6a61b07baa62c4f7eded55fcce649ae6e",
    "masterSha256": "76502be5dfcbffea828a974428f09086096f8f70110a0a13639a4894698746d2",
    "sourceSha256": "34d7eb19edb84768c5baa5b113c0a02accd1a5e21dcd44601a7b14567c9780ea"
  },
  "FR-2": {
    "blob": "98ff088b55cfd6effeb2dd8c7b326b8e273776fd",
    "masterSha256": "40a518bbcb81d5543dbbfc7d0b3ebc4c9ab29ffe98f5d90c4348c6eb2c3f8ab4",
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
 const outputs={master:raw},patch=Object.hasOwn(patchRevisions,p.id),width=patch?100:1024,primaryHeight=patch?150:1480;
 for(const variant of ["primary","compact"])for(const theme of ["light","dark"]){
  const height=variant==="primary"?primaryHeight:width;
  let svg=raw.replace(' — Primary Light</title>',` — ${variant==="primary"?"Primary":"Compact"} ${theme==="light"?"Light":"Dark"}</title>`)
   .replace("logo master. Symbol and outlined wordmark.",variant==="primary"?"logo variant. Symbol and outlined wordmark.":"logo variant. Symbol only.")
   .replace('"assetRole": "master"','"assetRole": "variant"')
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
 return name==="master"?new URL(id+"/master.svg",root):new URL("../assets/competitions/"+id+"/"+name.replace("-light","")+".svg",import.meta.url);
}
const check=process.argv[2]==="--check";
if(process.argv.length>(check?3:2))throw Error("Usage: node tools/generate-competition-identity-variants.mjs [--check]");
const ids=registry.competitions.map(p=>p.id);
if(ids.length!==18||new Set(ids).size!==18||ids.some(id=>!Object.hasOwn(provenance,id))||Object.keys(provenance).length!==ids.length)throw Error("catalogue identity coverage");
for(const [id,pin] of Object.entries(provenance)){
 const p=registry.competitions.find(v=>v.id===id);
 if(!p?.masterAvailable||!/^#[0-9A-F]{6}$/.test(p.primaryLight)||!/^#[0-9A-F]{6}$/.test(p.primaryDark))throw Error("identity registry "+id);
 const bytes=readFileSync(new URL(id+"/source.svg",root));
 const hash=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 const sha=createHash("sha256").update(bytes).digest("hex");
 if(hash!==pin.blob||sha!==pin.masterSha256)throw Error("unreviewed master bytes: "+id);
 const raw=bytes.toString("utf8");
 const header=raw.match(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n(<svg [^<>]+>\n)  <title>[^<>]+<\/title>\n  <desc>[^<>]+<\/desc>\n  <metadata>([\s\S]*?)<\/metadata>\n/);
 if(!header)throw Error("approved master metadata missing "+id);
 const meta=JSON.parse(header[2]);
 const single=["DE-1","DE-2","NL-1","NL-2"].includes(id);
 if(meta.schemaVersion!==1||meta.project!=="Football Conductor"||meta.competitionId!==id||meta.competitionName!==p.name||meta.assetType!=="competition-logo"||meta.assetRole!=="master"||meta.variant!=="primary"||meta.theme!=="light"||JSON.stringify(meta.viewBox)!==(Object.hasOwn(patchRevisions,id)?"[0,0,100,150]":"[0,0,1024,1480]")||meta.palette.light.primary!==p.primaryLight||meta.palette.dark.primary!==p.primaryDark||meta.palette.light.secondary!=="#243039"||meta.palette.dark.secondary!=="#F5F1E8"||meta.typography.family!=="Cinzel"||meta.typography.primaryWeight!==900||meta.typography.secondaryWeight!==(single?null:800)||meta.typography.outlined!==true||meta.typography.provenanceStatus!=="verified"||meta.provenance.sourceSha256!==pin.sourceSha256||meta.typography.fontSha256!==approvedFontSha)throw Error("approved master metadata drift "+id);
 const patch=Object.hasOwn(patchRevisions,id);
 if(patch&&(meta.provenance.designRevision!==patchRevisions[id]||meta.provenance.issue!==1113))throw Error("patch approval metadata");
 validateGeometry(header[1]+raw.slice(header[0].length),p.primaryLight,patch);
 for(const [name,svg] of Object.entries(approvedVariants(raw,p))){
  const file=outputFile(id,name);
  if(check){if(readFileSync(file,"utf8")!==svg)throw Error("variant drift "+id+"/"+name);}
  else writeFileSync(file,svg);
 }
}
console.log("18 pinned sources / 18 canonical masters / 72 canonical runtime variants "+(check?"verified":"generated"));
