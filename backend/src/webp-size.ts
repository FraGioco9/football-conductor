/** Size and transparency declared by a WebP file, or null for anything else. */
export function webpSize(bytes:Uint8Array):{width:number;height:number;alpha:boolean}|null{
 const text=(from:number)=>String.fromCharCode(...bytes.subarray(from,from+4));
 if(bytes.length<30||text(0)!=='RIFF'||text(8)!=='WEBP')return null;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(view.getUint32(4,true)+8!==bytes.length)return null;
 if(text(12)==='VP8X')return {alpha:(bytes[20]!&0x10)!==0,
  width:(view.getUint32(24,true)&0xffffff)+1,height:(view.getUint32(26,true)>>>8)+1};
 if(text(12)==='VP8L'&&bytes[20]===0x2f){
  const packed=view.getUint32(21,true);
  return {alpha:((packed>>>28)&1)===1,width:(packed&0x3fff)+1,height:((packed>>>14)&0x3fff)+1};
 }
 if(text(12)==='VP8 '&&bytes[23]===0x9d&&bytes[24]===0x01&&bytes[25]===0x2a)
  return {alpha:false,width:view.getUint16(26,true)&0x3fff,height:view.getUint16(28,true)&0x3fff};
 return null;
}
