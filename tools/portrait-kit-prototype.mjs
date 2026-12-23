// IMG-01D/E: isolated proof of concept; not a production mask generator.
// Coordinates are manually estimated in the original 320 x 362 image space.
// [left hem, centre hem, right hem]; the chroma gate protects visible skin.
export const sampleHems = Object.freeze({
  68:[322,331,323],101:[311,321,312],132:[322,329,320],150:[330,347,332],
  195:[314,324,316],204:[310,322,311],248:[316,326,317],290:[331,340,330],
  366:[319,332,320],424:[326,340,328],511:[317,327,317],585:[310,321,312],
  632:[318,330,319],638:[316,329,318],711:[326,334,325],731:[315,326,316],
  787:[298,313,302],868:[313,324,314],902:[317,328,319],2234:[327,341,328]
});
export const samples = Object.freeze(Object.keys(sampleHems).map(Number));
const clamp = (x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
export function makeMask(rgba,w,h,id){
  const hem=sampleHems[id];
  if(!hem || w!==320 || h!==362 || rgba.length!==w*h*4) throw Error('Unsupported portrait');
  const possible=new Uint8Array(w*h), mask=new Uint8Array(w*h);
  for(let y=97;y<h;y++)for(let x=0;x<w;x++){
    // The hem is approximate; the shirt-to-shorts boundary requires visual QA.
    const t=clamp((x-90)/140), edge=t<.5?hem[1]+(hem[0]-hem[1])*(1-2*t)**2:hem[1]+(hem[2]-hem[1])*(2*t-1)**2;
    if(y>=edge)continue;
    const i=y*w+x,p=i*4,[r,g,b,a]=rgba.subarray(p,p+4);
    if(a<8 || b<65 || b-r<1 || g-r< -9 || b-g>55)continue;
    // White fabric has cool neutral shadows, unlike normal warm skin.
    possible[i]=Math.round(255*clamp((b-r-1)/8)*clamp((g-r+9)/8)*clamp(edge-y));
  }
  // Restrict selection to the connected shirt component from the chest.
  const queue=new Int32Array(w*h);let start=0,end=0;
  const seed=155*w+160;
  if(!possible[seed])return mask;
  queue[end++]=seed;mask[seed]=possible[seed];
  while(start<end){
    const i=queue[start++],x=i%w;
    for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,i-w,i+w]){
      if(j>=0 && j<mask.length && !mask[j] && possible[j]){mask[j]=possible[j];queue[end++]=j;}
    }
  }
  // Fill small enclosed gaps in fabric, never flood skin/background regions.
  const visited=new Uint8Array(mask.length);
  for(let i=0;i<mask.length;i++){
    if(mask[i]||visited[i])continue;
    start=0;end=0;queue[end++]=i;visited[i]=1;
    while(start<end){
      const k=queue[start++],x=k%w;
      for(const j of [x>0?k-1:-1,x<w-1?k+1:-1,k-w,k+w]){
        if(j>=0&&j<mask.length&&!mask[j]&&!visited[j]){visited[j]=1;queue[end++]=j;}
      }
    }
    if(end<=24)for(let k=0;k<end;k++)mask[queue[k]]=255;
  }
  return mask;
}
export function recolor(rgba,mask,hex){
  if(!/^#[0-9a-f]{6}$/i.test(hex)||rgba.length!==mask.length*4)throw Error('Invalid color or mask');
  const out=new Uint8ClampedArray(rgba), rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  for(let i=0;i<mask.length;i++){
    if(!mask[i])continue;
    const p=i*4,k=mask[i]/255;
    const lum=0.2126*rgba[p]+0.7152*rgba[p+1]+0.0722*rgba[p+2];
    const shade=clamp(lum/225,0,1.15);
    for(let c=0;c<3;c++){
      // Retain original light/shadow and fold contrast, including dark kits.
      const base=rgb[c], value=clamp(base*Math.min(1,shade)+Math.max(0,shade-.84)*(255-base)*.23,0,255);
      out[p+c]=Math.round(rgba[p+c]*(1-k)+value*k);
    }
  }
  return out;
}
