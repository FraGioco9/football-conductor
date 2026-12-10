// Conservative, bounded MIME text projection for #1021. No browser DOM,
// network, file storage, provider calls or execution of message content.
// Unsupported/ambiguous syntax is rejected rather than silently dropping text.
import {SUPPORT_ADDRESS,SUPPORT_PREVIEW_ADDRESS,supportMailboxAllowed,SUPPORT_LIMITS as L,canonicalSupportAddress,projectSupportText,validSupportMessageId} from './support-mail-policy.ts';
import type {ParsedSupportText,SupportEnvironment} from './support-mail-policy.ts';

const fail=(code='support_mime_invalid'):never=>{throw Error(code)};
const utf8=new TextEncoder();
const trim=(s:string)=>s.replace(/^[ \t]+|[ \t]+$/g,'');
const token=/^[A-Za-z0-9!#$%&'*+.^_\x60|~-]+$/;
const forbidden=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
function binary(bytes:Uint8Array):string{
 const pieces:string[]=[];
 for(let i=0;i<bytes.length;i+=8192)pieces.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
 return pieces.join('');
}
function octets(s:string):Uint8Array{
 const out=new Uint8Array(s.length);
 for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);
 return out;
}
type Headers=Map<string,string[]>;
type Budget={headerBytes:number;alternativesBytes:number;entities:number;depth:number;attachmentSizes:number[];attachmentBytes:number};
function single(h:Headers,name:string):string|undefined{
 const values=h.get(name);
 if(values&&values.length!==1)fail();
 return values?.[0];
}
function headers(raw:string,start:number,end:number,b:Budget):{values:Headers;bodyStart:number}{
 const values:Headers=new Map();
 let pos=start,name='',last:string[]|undefined;
 while(pos<end){
  const next=raw.indexOf('\n',pos);
  if(next<0||next>=end)fail();
  const after=next+1;
  b.headerBytes+=after-pos;
  if(b.headerBytes>L.headerBytes)fail('support_mime_limit');
  let line=raw.slice(pos,next);pos=after;
  if(line.endsWith('\r'))line=line.slice(0,-1);
  if(forbidden.test(line)||line.includes('\r'))fail();
  if(!line)return {values,bodyStart:pos};
  if(/^[ \t]/.test(line)){
   if(!last||!name)fail();
   last![last!.length-1]+=' '+trim(line);
   continue;
  }
  const colon=line.indexOf(':');
  if(colon<1)fail();
  name=line.slice(0,colon).toLowerCase();
  if(!/^[a-z0-9-]+$/.test(name))fail();
  last=values.get(name)??[];
  last.push(trim(line.slice(colon+1)));values.set(name,last);
 }
 return fail();
}
function media(value:string):{kind:string;params:Map<string,string>}{
 const first=value.indexOf(';');
 const kind=trim(first<0?value:value.slice(0,first)).toLowerCase();
 const params=new Map<string,string>();
 let p=first<0?value.length:first;
 while(p<value.length){
  p++;
  while(p<value.length&&/[ \t]/.test(value[p]))p++;
  const eq=value.indexOf('=',p);
  if(eq<0)fail();
  const name=trim(value.slice(p,eq)).toLowerCase();
  if(!token.test(name)||params.has(name)||params.size>=32)fail();
  p=eq+1;while(p<value.length&&/[ \t]/.test(value[p]))p++;
  let val='';
  if(value[p]==='"'){
   p++;let closed=false;
   while(p<value.length){
    const c=value[p++];
    if(c==='"'){closed=true;break}
    if(c==='\\'){if(p===value.length)fail();val+=value[p++]}
    else val+=c;
   }
   if(!closed)fail();
   while(p<value.length&&/[ \t]/.test(value[p]))p++;
   if(p<value.length&&value[p]!==';')fail();
  }else{
   const next=value.indexOf(';',p);const end=next<0?value.length:next;
   val=trim(value.slice(p,end));p=end;
   if(!token.test(val))fail();
  }
  if(forbidden.test(val)||val.includes('\r')||val.includes('\n'))fail();
  params.set(name,val);
 }
 return {kind,params};
}
function decoded(raw:string,encoding:string,max:number):Uint8Array{
 if(max<0)fail('support_mime_limit');
 switch(encoding.toLowerCase()){
  case 'base64':{
   // Encoded input is already raw-budget bounded. Validate before allocating
   // decoded output and reject malformed padding instead of forgiving it.
   const s=raw.replace(/[ \t\r\n]/g,'');
   if(s.length%4||/[^A-Za-z0-9+/=]/.test(s))fail();
   const pad=s.endsWith('==')?2:s.endsWith('=')?1:0;
   if(s.slice(0,s.length-pad).includes('='))fail();
   if(s.length/4*3-pad>max)fail('support_mime_limit');
   try{return octets(atob(s))}catch{return fail()}
  }
  case 'quoted-printable':{
   const out=new Uint8Array(Math.min(raw.length,max));let n=0;
   for(let i=0;i<raw.length;i++){
    let c=raw.charCodeAt(i);
    if(c===61){
     if(raw.slice(i+1,i+3)==='\r\n'){i+=2;continue}
     if(raw[i+1]==='\n'){i++;continue}
     const hex=raw.slice(i+1,i+3);
     if(!/^[0-9a-f]{2}$/i.test(hex))fail();
     c=parseInt(hex,16);i+=2;
    }
    if(n>=max)fail('support_mime_limit');
    out[n++]=c;
   }
   return out.subarray(0,n);
  }
  case '7bit':if(/[\x80-\xff]/.test(raw))fail();break;
  case '8bit':case 'binary':break;
  default:fail('support_mime_unsupported');
 }
 if(raw.length>max)fail('support_mime_limit');
 return octets(raw);
}
function decodeText(data:Uint8Array,charset:string):string{
 const cs=charset.toLowerCase();
 if(cs==='us-ascii'||cs==='ascii'){
  if(data.some(c=>c>127))fail('support_mime_unsupported');
  return binary(data);
 }
 if(cs==='iso-8859-1'||cs==='latin1')return binary(data);
 if(!['utf-8','utf8','windows-1252'].includes(cs))fail('support_mime_unsupported');
 try{return new TextDecoder(cs,{fatal:true}).decode(data)}catch{return fail('support_mime_invalid')}
}
function subjectText(value:string):string{
 // RFC 2047 B/Q encoded words; reject incomplete encoded-word syntax.
 const joined=value.replace(/(\?=)[ \t]+(?==\?)/g,'$1');
 let out='',pos=0;
 const pattern=/=\?([^?\s]{1,40})\?([bBqQ])\?([^?\s]{1,1024})\?=/g;
 for(const m of joined.matchAll(pattern)){
  const index=m.index!;
  const prefix=joined.slice(pos,index);
  if(prefix.includes('=?'))fail();
  out+=decodeText(octets(prefix),'utf-8');
  out+=decodeText(decoded(m[2].toLowerCase()==='q'?m[3].replace(/_/g,' '):m[3],m[2].toLowerCase()==='q'?'quoted-printable':'base64',L.subjectBytes),m[1]);
  pos=index+m[0].length;
  if(utf8.encode(out).length>L.subjectBytes)fail('support_mime_limit');
 }
 const tail=joined.slice(pos);if(tail.includes('=?'))fail();
 return out+decodeText(octets(tail),'utf-8');
}
function mailbox(value:string|undefined):string|null{
 if(value===undefined)return null;
 const bare=canonicalSupportAddress(value);
 if(bare)return bare;
 const m=/^([^<>]*)<([^<>]+)>$/.exec(value);
 if(!m)return null;
 const display=trim(m[1]);
 // Deliberately refuse group syntax, lists and ambiguous comments.
 if(!/^(?:"(?:[^"\\\r\n]|\\[^\r\n])*"|[^",;:()<>@]*)$/.test(display))return null;
 return canonicalSupportAddress(trim(m[2]));
}
function referenceList(h:Headers):string[]{
 const fields=[single(h,'in-reply-to'),single(h,'references')].filter((v):v is string=>v!==undefined);
 const refs=fields.flatMap(v=>v.split(/[ \t]+/).filter(Boolean));
 return refs.length<=L.references&&refs.every(validSupportMessageId)?[...new Set(refs)]:[];
}
function multipart(raw:string,start:number,end:number,boundary:string):Array<[number,number]>{
 if(!/^[A-Za-z0-9'()+_,./:=? -]{1,70}$/.test(boundary)||boundary.endsWith(' '))fail();
 const delimiter='--'+boundary,parts:Array<[number,number]>=[];
 let pos=start,partStart:number|null=null,closed=false;
 while(pos<end){
  const lf=raw.indexOf('\n',pos),next=lf<0||lf>=end?end:lf+1;
  let lineEnd=next;
  if(raw[lineEnd-1]==='\n')lineEnd--;
  if(raw[lineEnd-1]==='\r')lineEnd--;
  if(raw.startsWith(delimiter,pos)&&lineEnd-pos<=delimiter.length+128){
   const suffix=trim(raw.slice(pos+delimiter.length,lineEnd));
   if(suffix===''||suffix==='--'){
    if(partStart!==null){
     let stop=pos;
     if(stop>partStart&&raw[stop-1]==='\n')stop--;
     if(stop>partStart&&raw[stop-1]==='\r')stop--;
     if(stop<=partStart||parts.length>=L.entities)fail('support_mime_limit');
     parts.push([partStart,stop]);
    }
    if(suffix==='--'){closed=true;break}
    partStart=next;
   }
  }
  pos=next;
 }
 if(!closed||!parts.length)fail();
 return parts;
}
const hidden=new Set(['head','script','style','template','noscript','iframe','object','svg','math','title']);
const blocks=new Set(['br','p','div','li','tr','h1','h2','h3','h4','h5','h6','blockquote','hr','section','article']);
function htmlText(html:string):string{
 // Nonexecuting lexical extraction, not HTML sanitization for rendering.
 // Output MUST be rendered with textContent, never innerHTML. Unsupported
 // malformed tags fail closed. No URL/attribute is emitted or followed.
 let result='',pos=0,tags=0;
 const lower=html.replace(/[A-Z]/g,c=>c.toLowerCase());
 const suppressed:string[]=[];
 while(pos<html.length){
  if(html[pos]!=='<'){
   const next=html.indexOf('<',pos),end=next<0?html.length:next;
   if(!suppressed.length)result+=html.slice(pos,end);
   pos=end;continue;
  }
  if(++tags>16384)fail('support_mime_limit');
  if(html.startsWith('<!--',pos)){
   const end=html.indexOf('-->',pos+4);if(end<0)fail();
   pos=end+3;continue;
  }
  // In raw-text elements, skip directly to a syntactically valid end tag.
  // Never interpret JavaScript or stylesheet text as markup.
  if(suppressed.length&&['script','style','title'].includes(suppressed.at(-1)!)){
   const name=suppressed.at(-1)!;
   let end=lower.indexOf('</'+name,pos);
   while(end>=0&&!/[\s>]/.test(html[end+name.length+2]??''))end=lower.indexOf('</'+name,end+2);
   if(end<0)fail();
   pos=end;suppressed.pop();
   const close=html.indexOf('>',pos);if(close<0)fail();pos=close+1;
   continue;
  }
  let end=pos+1,quote='';
  for(;end<html.length;end++){
   const c=html[end];
   if(quote){if(c===quote)quote='';continue}
   if(c==='"'||c==="'"){quote=c;continue}
   if(c==='>')break;
  }
  if(end===html.length)fail();
  const tag=html.slice(pos+1,end);pos=end+1;
  if(/^!doctype[ \t]/i.test(tag))continue;
  const m=/^(\/?)([a-z][a-z0-9:-]*)(?:[ \t\r\n/][\s\S]*)?$/i.exec(tag);
  if(!m)fail();
  const name=m![2].toLowerCase(),closing=m![1]==='/';
  if(hidden.has(name)){
   if(closing){if(suppressed.at(-1)!==name)fail();suppressed.pop()}
   else {if(suppressed.length>=L.entities)fail('support_mime_limit');suppressed.push(name)}
  }else if(!suppressed.length&&blocks.has(name))result+='\n';
 }
 if(suppressed.length)fail();
 const named:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
 return result.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi,(whole,key:string)=>{
  if(key[0]!=='#')return Object.hasOwn(named,key.toLowerCase())?named[key.toLowerCase()]:whole;
  const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):parseInt(key.slice(1),10);
  return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):whole;
 }).replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
type TextPart={body:string;plain:boolean};
function entity(raw:string,start:number,end:number,depth:number,b:Budget,root?:{headers:Headers}):TextPart|null{
 if(++b.entities>L.entities||depth>L.depth)fail('support_mime_limit');
 b.depth=Math.max(b.depth,depth);
 const {values:h,bodyStart}=headers(raw,start,end,b);
 if(root)root.headers=h;
 const type=media(single(h,'content-type')??'text/plain');
 if(!type.kind.split('/').every(v=>token.test(v))||type.kind.split('/').length!==2)fail();
 const disp=media(single(h,'content-disposition')??'inline');
 if(!token.test(disp.kind))fail();
 const encoding=(single(h,'content-transfer-encoding')??'7bit').toLowerCase();
 const named=[...type.params.keys(),...disp.params.keys()].some(k=>/^name(?:\*|$)|^filename(?:\*|$)/.test(k));
 const attachment=disp.kind!=='inline'||named||h.has('content-id')&&!root&&!type.kind.startsWith('text/');
 if(type.kind.startsWith('multipart/')){
  // Opaque nested multipart or message attachments can conceal entity/depth
  // budgets; reject instead of silently ignoring those structures.
  if(attachment||!['7bit','8bit','binary'].includes(encoding)||!['multipart/mixed','multipart/alternative','multipart/related'].includes(type.kind))fail('support_mime_unsupported');
  if(type.kind==='multipart/related'&&type.params.has('start'))fail('support_mime_unsupported');
  const boundary=type.params.get('boundary');if(!boundary)fail();
  const parts=multipart(raw,bodyStart,end,boundary!).map(([a,z])=>entity(raw,a,z,depth+1,b));
  const readable=parts.filter((p):p is TextPart=>p!==null&&p.body.trim().length>0);
  if(!readable.length)return null;
  if(type.kind==='multipart/alternative')return readable.find(p=>p.plain)??readable[0];
  if(type.kind==='multipart/related'){
   if(!parts[0]||readable.length!==1)fail('support_mime_unsupported');
   return parts[0];
  }
  return {body:readable.map(p=>p.body).join('\n\n'),plain:readable.every(p=>p.plain)};
 }
 if(type.kind.startsWith('message/'))fail('support_mime_unsupported');
 if(attachment||!['text/plain','text/html'].includes(type.kind)){
  if(b.attachmentSizes.length>=L.attachments)fail('support_mime_limit');
  const data=decoded(raw.slice(bodyStart,end),encoding,Math.min(L.attachmentBytes,L.aggregateAttachmentBytes-b.attachmentBytes));
  b.attachmentSizes.push(data.length);b.attachmentBytes+=data.length;
  return null;
 }
 const data=decoded(raw.slice(bodyStart,end),encoding,L.alternativesBytes-b.alternativesBytes);
 b.alternativesBytes+=data.length;
 const text=decodeText(data,type.params.get('charset')??'us-ascii');
 const body=type.kind==='text/html'?htmlText(text):text;
 return {body,plain:type.kind==='text/plain'};
}

export function parseSupportMime(raw:Uint8Array,sender:string,recipient:string,environment:SupportEnvironment='local'):{parsed:ParsedSupportText;externalMessageId:string|null;references:string[]}{
 if(!(raw instanceof Uint8Array)||!raw.length||raw.length>L.rawBytes)fail('support_raw_limit');
 const envelope=canonicalSupportAddress(sender);
 if(!supportMailboxAllowed(environment,recipient)||!envelope||envelope===SUPPORT_ADDRESS||envelope===SUPPORT_PREVIEW_ADDRESS)fail('support_invalid_envelope');
 const b:Budget={headerBytes:0,alternativesBytes:0,entities:0,depth:0,attachmentSizes:[],attachmentBytes:0};
 const root:{headers:Headers}={headers:new Map()};
 const text=entity(binary(raw),0,raw.length,1,b,root);
 const from=mailbox(single(root.headers,'from')),replyTo=single(root.headers,'reply-to'),senderHeader=single(root.headers,'sender');
 // Untrusted headers are never recipient verification. Disagreement or missing
 // sender evidence is rejected until recoverable restricted review exists.
 if(from!==envelope||(replyTo!==undefined&&mailbox(replyTo)!==envelope)||(senderHeader!==undefined&&mailbox(senderHeader)!==envelope))
  fail('support_ambiguous_sender');
 const subject=subjectText(single(root.headers,'subject')??'');
 const id=single(root.headers,'message-id');
 const parsed:ParsedSupportText={rawBytes:raw.length,headerBytes:b.headerBytes,alternativesBytes:b.alternativesBytes,
  entities:b.entities,depth:b.depth,attachmentSizes:b.attachmentSizes,subject,body:text?.body??null};
 projectSupportText(parsed);
 return {parsed,externalMessageId:validSupportMessageId(id)?id:null,references:referenceList(root.headers)};
}
