// Opt-in, read-only rendering audit for an explicit technical crest harmonization.
// Commit trailers identify the immutable comparison base and expected changes.
// No changes to the ordinary crest validation or CI result gate.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {clubCrestAssets} from './club-crest-assets.mjs';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024});
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const sizes=[16,24,32,48,64,1024];
export async function verifyCrestUniformity(browser){
 const message=git('log','-1','--format=%B');
 const base=message.match(/^Crest-audit-base: ([0-9a-f]{40})$/m)?.[1];
 if(!base)return;
 execFileSync('git',['merge-base','--is-ancestor',base,'HEAD']);
 const parity=(message.match(/^Crest-audit-parity: ([A-Z0-9,-]+)$/m)?.[1]||'').split(',').filter(Boolean);
 const heights=Object.fromEntries((message.match(/^Crest-audit-height: ([A-Z0-9,=-]+)$/m)?.[1]||'').split(',').filter(Boolean).map(s=>{const [id,h]=s.split('=');return [id,Number(h)];}));
 const changedExpected=[...parity,...Object.keys(heights)].sort();
 assert.ok(changedExpected.length&&new Set(changedExpected).size===changedExpected.length,'explicit unique expected crest changes');
 const catalog=Object.entries(clubCrestAssets().catalog).sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true}));
 const previousPaths=new Set(git('ls-tree','-r','--name-only',base,'--','assets/clubs').trim().split('\n'));
 const context=await browser.newContext({serviceWorkers:'block'}),rows=[],failures=[];
 const folder='general-browser-artifacts/crest-uniformity';
 mkdirSync(folder,{recursive:true});
 try{
  await context.route('**/*',r=>r.abort());
  const page=await context.newPage();
  await page.evaluate(({sizes,count})=>{
   const sheets={};
   for(const size of sizes)for(const theme of ['light','dark']){
    const preview=Math.min(size,128),tile=Math.max(preview,48)+16,cols=12,cellH=Math.max(preview,48)+25;
    const c=document.createElement('canvas');c.width=tile*cols;c.height=cellH*Math.ceil(count/cols);
    const ctx=c.getContext('2d');ctx.fillStyle=theme==='light'?'#FFFFFF':'#18212B';ctx.fillRect(0,0,c.width,c.height);
    sheets[size+'-'+theme]={c,ctx,tile,cellH,cols,preview,theme};
   }
   window.__crestAuditSheets=sheets;
  },{sizes,count:catalog.length});
  for(const [index,[id,path]] of catalog.entries()){
   const current=read(path);
   const previous=previousPaths.has(path)?git('show',base+':'+path):null;
   const changed=previous!==current;
   const metrics=await page.evaluate(async({id,index,current,previous,changed,sizes})=>{
    async function decode(svg){
     const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
     if(doc.querySelector('parsererror'))throw Error(id+' invalid SVG');
     const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
     const img=new Image();try{img.src=url;await img.decode();return img;}finally{URL.revokeObjectURL(url);}
    }
    const a=await decode(current),b=changed&&previous!==null?await decode(previous):null,results=[];
    function render(img,size){
     const c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,size,size);
     return {c,data:ctx.getImageData(0,0,size,size).data};
    }
    function measure(data,size){
     let l=size,t=size,r=-1,d=-1,alpha=0,mx=0,my=0;
     for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const v=data[(y*size+x)*4+3];if(!v)continue;
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);d=Math.max(d,y);alpha+=v;mx+=(x+.5)*v;my+=(y+.5)*v;
     }
     return {l,t,r,d,w:r-l+1,h:d-t+1,cx:(l+r+1)/2,cy:(t+d+1)/2,coverage:alpha/(255*size*size),massX:mx/alpha,massY:my/alpha};
    }
    for(const size of sizes){
     const x=render(a,size),m=measure(x.data,size);let delta=0,prior=null;
     if(b){const y=render(b,size);prior=measure(y.data,size);for(let i=0;i<x.data.length;i+=4)if(x.data[i]!==y.data[i]||x.data[i+1]!==y.data[i+1]||x.data[i+2]!==y.data[i+2]||x.data[i+3]!==y.data[i+3])delta++;}
     results.push({size,...m,delta:previous===null?null:delta,prior});
     for(const theme of ['light','dark']){
      const sheet=window.__crestAuditSheets[size+'-'+theme],{ctx,tile,cellH,cols,preview}=sheet;
      const col=index%cols,row=Math.floor(index/cols),left=col*tile,top=row*cellH;
      ctx.drawImage(x.c,left+(tile-preview)/2,top+(cellH-18-preview)/2,preview,preview);
      ctx.font='10px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=theme==='light'?'#20242A':'#FFFFFF';ctx.fillText(id,left+tile/2,top+cellH-8);
     }
    }
    return {width:a.naturalWidth,height:a.naturalHeight,results};
   },{id,index,current,previous,changed,sizes});
   if(metrics.width!==1024||metrics.height!==1024)failures.push(id+' intrinsic size');
   for(const m of metrics.results)if(m.w<=0||m.h<=0||!Number.isFinite(m.coverage)||m.coverage<=0)failures.push(id+' empty at '+m.size);
   const full=metrics.results.at(-1);
   if(full.l<=0||full.t<=0||full.r>=1023||full.d>=1023||full.h<902||full.h>942)failures.push(id+' full perimeter or height');
   if(parity.includes(id)&&metrics.results.some(m=>m.delta!==0))failures.push(id+' exact RGBA mismatch '+JSON.stringify(metrics.results.map(m=>[m.size,m.delta])));
   if(Object.hasOwn(heights,id)&&(full.h!==heights[id]||Math.abs(full.cx-512)>.5||Math.abs(full.cy-512)>.5))failures.push(id+' target bounds '+JSON.stringify(full));
   rows.push({id,path,changed,...metrics});
  }
  const changedActual=rows.filter(r=>r.changed).map(r=>r.id).sort();
  if(JSON.stringify(changedActual)!==JSON.stringify(changedExpected))failures.push('unexpected changed SVG set '+JSON.stringify(changedActual));
  const stats=(list,size,key)=>{const a=list.map(r=>r.results.find(m=>m.size===size)[key]).sort((a,b)=>a-b);return {min:a[0],median:a[Math.floor(a.length/2)],max:a.at(-1)};};
  const pt=rows.filter(r=>r.id.startsWith('PT-')),other=rows.filter(r=>!r.id.startsWith('PT-'));
  const summary=sizes.map(size=>({size,PT:{width:stats(pt,size,'w'),height:stats(pt,size,'h'),coverage:stats(pt,size,'coverage')},other:{width:stats(other,size,'w'),height:stats(other,size,'h'),coverage:stats(other,size,'coverage')}}));
  for(const key of sizes.flatMap(size=>['light','dark'].map(theme=>size+'-'+theme))){
   const png=await page.evaluate(k=>window.__crestAuditSheets[k].c.toDataURL('image/png').split(',')[1],key);
   writeFileSync(folder+'/'+key+'.png',Buffer.from(png,'base64'));
  }
  const report={head:git('rev-parse','HEAD').trim(),base,sizes,count:rows.length,portuguese:pt.length,other:other.length,parity,heights,summary,rows,failures};
  writeFileSync(folder+'/report.json',JSON.stringify(report,null,2)+'\n');
  console.log('CREST_UNIFORMITY '+JSON.stringify({head:report.head,base,count:rows.length,portuguese:pt.length,other:other.length,renders:rows.length*sizes.length,summary,changed:rows.filter(r=>r.changed).map(r=>({id:r.id,bounds:r.results.at(-1),deltas:r.results.map(m=>[m.size,m.delta])})),portugueseBounds:pt.map(r=>({id:r.id,full:r.results.at(-1)})),failures}));
  assert.deepEqual(failures,[],'explicit crest harmonization audit');
 }finally{await context.close();}
}
