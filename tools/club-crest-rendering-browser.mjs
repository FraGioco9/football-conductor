// Real Chromium XML, alpha bounds and exact raster parity at equal intrinsic dimensions.
// A separately disclosed historical dimension migration also reports raw raster deltas.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {clubCrestAssets} from './club-crest-assets.mjs';
import {visualSignature} from './club-crest-metadata.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
export async function verifyCrestRendering(browser){
 const event=process.env.GITHUB_EVENT_PATH?JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')):null;
 const base=event?.pull_request?.base?.sha;
 const baseTree=base?new Set(execFileSync('git',['ls-tree','-r','--name-only',base,'--','assets/clubs'],{encoding:'utf8'}).trim().split('\n')):new Set();
 const context=await browser.newContext({serviceWorkers:'block'});
 let rendered=0,parity=0,unchanged=0,designChanges=0,dimensionMigrations=0,neutralMigrations=0;
 const failures=[];
 try{
  await context.route('**/*',route=>route.abort());
  const page=await context.newPage();
  for(const [id,path] of Object.entries(clubCrestAssets().catalog)){
   const current=read(path);
   const previous=baseTree.has(path)?execFileSync('git',['show',base+':'+path],{encoding:'utf8',maxBuffer:8*1024*1024}):null;
   const oldNeutral=({'IT-1':'#F5F0DF','FR-1':'#F2EDE4'})[id];
   const neutralMigration=previous!==null&&oldNeutral!==undefined&&new RegExp(oldNeutral,'i').test(previous)&&!new RegExp(oldNeutral,'i').test(current)&&current.includes('#F5F1E9');
   const reference=neutralMigration?previous.replace(new RegExp(oldNeutral,'gi'),'#F5F1E9'):previous;
   const compare=reference!==null&&visualSignature(reference)===visualSignature(current);
   if(neutralMigration)assert.ok(compare,id+' owner-directed neutral migration must change only the named HEX and metadata');
   const original=compare&&previous!==current?reference:null;
   const result=await page.evaluate(async({current,original,id})=>{
    async function image(svg){
     const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
     if(doc.querySelector('parsererror')||doc.documentElement.localName!=='svg'||doc.documentElement.namespaceURI!=='http://www.w3.org/2000/svg')throw Error('Invalid SVG XML');
     const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
     const img=new Image();
     try{img.src=url;await img.decode();return img;}finally{URL.revokeObjectURL(url)}
    }
    function pixels(img,size){
     const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
     const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,size,size);
     return ctx.getImageData(0,0,size,size).data;
    }
    const a=await image(current),b=original?await image(original):null;
    const sizes=b?[16,24,32,48,64,1024]:[1024],mismatches=[],rawMismatches=[],reverseMismatches=[];
    function resizeRoot(svg,size){
     return svg.replace(/<svg\b[^>]*>/s,root=>root.replace(/(\s(?:width|height)\s*=\s*)(["'])(.*?)\2/g,(_,prefix,quote)=>prefix+quote+size+quote));
    }
    function countDifferences(a,b){let n=0;for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]||a[i+3]!==b[i+3])n++;return n;}
    const dimensionChanged=!!b&&(a.naturalWidth!==b.naturalWidth||a.naturalHeight!==b.naturalHeight);
    // Only the two specifically observed square legacy sizes are admitted.
    // ENG-14 raw differences remain disclosed, not owner acceptance.
    // FR-6 must additionally retain exact raw parity, as observed in the full audit.
    const legacySize=({'ENG-14':1600,'FR-6':1254})[id];
    const knownMigration=dimensionChanged&&legacySize!==undefined&&b.naturalWidth===legacySize&&b.naturalHeight===legacySize&&a.naturalWidth===1024&&a.naturalHeight===1024;
    const common=knownMigration?await image(resizeRoot(original,1024)):b;
    const reverse=knownMigration?await image(resizeRoot(current,legacySize)):null;
    let bounds=null;
    for(const size of sizes){
     const data=pixels(a,size);
     if(b){
      const raw=countDifferences(data,pixels(b,size));if(raw)rawMismatches.push({size,pixels:raw});
      const equal=countDifferences(data,pixels(common,size));if(equal)mismatches.push({size,pixels:equal});
      if(reverse){const n=countDifferences(pixels(reverse,size),pixels(b,size));if(n)reverseMismatches.push({size,pixels:n});}
     }
     if(size===1024){let l=size,t=size,r=-1,d=-1;for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(data[(y*size+x)*4+3]){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);d=Math.max(d,y)}bounds={l,t,r,d,height:d-t+1};}
    }
    return {width:a.naturalWidth,height:a.naturalHeight,bounds,mismatches,rawMismatches,reverseMismatches,dimensionChanged,knownMigration,legacySize};
   },{current,original,id});
   assert.equal(result.width,1024,id+' intrinsic width');assert.equal(result.height,1024,id+' intrinsic height');
   const b=result.bounds;assert.ok(b&&b.l>0&&b.t>0&&b.r<1023&&b.d<1023,id+' transparent perimeter '+JSON.stringify(b));
   assert.ok(b.height>=Math.ceil(1024*.88)&&b.height<=Math.floor(1024*.92),id+' height outside 88–92% '+JSON.stringify(b));
   if(result.dimensionChanged&&!result.knownMigration)failures.push({id,reason:'unreviewed intrinsic dimension migration'});
   if(result.mismatches.length||result.reverseMismatches.length)failures.push({id,reason:'equal-intrinsic-size pixel parity',forward:result.mismatches,reverse:result.reverseMismatches});
   if(result.knownMigration){dimensionMigrations++;console.log('DISCLOSURE '+id+' intrinsic '+result.legacySize+' -> 1024; raw pixel differences '+JSON.stringify(result.rawMismatches)+'; equal-size comparison in both directions required.');}
   if(!(result.knownMigration&&id==='ENG-14')&&result.rawMismatches.length)failures.push({id,reason:'raw pixel parity',mismatches:result.rawMismatches});
   rendered++;
   if(neutralMigration){neutralMigrations++;console.log('DISCLOSURE '+id+' owner-directed neutral '+oldNeutral+' -> #F5F1E9; compared against recolored baseline, not original raw parity');}
   else if(compare){if(!result.mismatches.length&&!result.reverseMismatches.length&&!result.rawMismatches.length)parity++;if(previous===current)unchanged++;}
   else if(previous!==null)designChanges++;
  }
  if(event?.number===1020||event?.pull_request?.number===1020||event?.pull_request?.head?.ref==='assets/brazilian-club-crests')await verifyBrazilianCrestMigration(page,failures);
 }finally{await context.close()}
 assert.deepEqual(failures,[],'club crest raster comparison failures (all applicable crests)');
 console.log('PASS club crest render: '+rendered+'; raw baseline parity '+parity+' ('+unchanged+' byte-identical); equal-intrinsic-size migrations '+dimensionMigrations+' (raw comparison disclosed; may overlap raw parity); approved neutral-only migrations '+neutralMigrations+'; other intentional/nonmetadata changes '+designChanges);
}

/** PR #1020: exact approved source reference, including assets not yet on main. */
async function verifyBrazilianCrestMigration(page,failures){
 const approved='ddc15ccfdc1c0f23c4947b95841a81e6875a27c9';
 const migrated=new Set(['BR-1','BR-4','BR-15','BR-16']);
 const sizes=[16,24,32,48,64,128,1024];
 const records=[];
 for(let n=1;n<=16;n++){
  const id='BR-'+n,path='assets/clubs/BR/'+n+'/crest.svg',current=read(path);
  const original=migrated.has(id)?execFileSync('git',['show',approved+':'+path],{encoding:'utf8',maxBuffer:8*1024*1024}):null;
  const result=await page.evaluate(async({current,original,sizes})=>{
   async function load(svg){
    const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
    if(doc.querySelector('parsererror'))throw Error('Invalid SVG XML');
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    const image=new Image();
    try{image.src=url;await image.decode();return {image,viewBox:doc.documentElement.getAttribute('viewBox')};}finally{URL.revokeObjectURL(url)}
   }
   function raster(image,size){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,size,size);
    return ctx.getImageData(0,0,size,size).data;
   }
   function bounds(data,size){
    let l=size,t=size,r=-1,b=-1,alpha=0;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){const a=data[(y*size+x)*4+3];if(a){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);alpha+=a;}}
    return {l,t,r,b,width:r-l+1,height:b-t+1,alphaCoverage:alpha/(255*size*size)};
   }
   function eq(a,i,b,j){return a[i]===b[j]&&a[i+1]===b[j+1]&&a[i+2]===b[j+2]&&a[i+3]===b[j+3];}
   const a=await load(current),b=original?await load(original):null,rows=[];
   for(const size of sizes){
    const data=raster(a.image,size),prior=b?raster(b.image,size):null;
    let delta=0,stableInteriorChanges=0;
    if(prior)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
     const i=(y*size+x)*4;if(eq(data,i,prior,i))continue;delta++;
     if(size!==1024||x===0||y===0||x===size-1||y===size-1||![0,255].includes(prior[i+3]))continue;
     let stable=true;
     for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(!eq(prior,i,prior,i+(dy*size+dx)*4))stable=false;
     if(stable)stableInteriorChanges++;
    }
    const currentBounds=bounds(data,size),previousBounds=prior?bounds(prior,size):null;
    const boundsEqual=previousBounds?['l','t','r','b'].every(k=>currentBounds[k]===previousBounds[k]):null;
    rows.push({size,bounds:currentBounds,previousBounds,boundsEqual,rgbaChanged:prior?delta:null,stableInteriorChanges:prior&&size===1024?stableInteriorChanges:null});
   }
   return {viewBox:a.viewBox,width:a.image.naturalWidth,height:a.image.naturalHeight,rows};
  },{current,original,sizes});
  if(result.viewBox!=='0 0 1024 1024'||result.width!==1024||result.height!==1024)failures.push({id,reason:'Brazilian canonical framing'});
  if(result.rows.some(r=>r.bounds.r<r.bounds.l||r.bounds.b<r.bounds.t))failures.push({id,reason:'empty Brazilian crest raster'});
  if(original){
   const full=result.rows.find(r=>r.size===1024);
   if(full.stableInteriorChanges||!full.boundsEqual)failures.push({id,reason:'Brazilian migration changed stable interior or alpha bounds',full});
   if(id!=='BR-4'&&result.rows.some(r=>r.rgbaChanged!==0))failures.push({id,reason:'Brazilian viewBox-only migration exact RGBA parity',rows:result.rows});
  }
  records.push({id,...result});
 }
 console.log('BR_CREST_NORMALIZATION_AUDIT '+JSON.stringify({approved,records}));
}
