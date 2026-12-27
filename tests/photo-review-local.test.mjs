/** IMG-01: the Photo Review page exists only on the local development server, like the Kit Editor. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {readFileSync} from 'node:fs';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';
import {renderPhotoReviewShell} from '../photo-review/shell.mjs';
import {SIZE,languages,reviewChecks,texts} from '../photo-review/review-model.mjs';
import {isAllowlistedPublicPath,planPublicFiles} from '../tools/publication-guard.mjs';

const files=['photo-review/review.mjs','photo-review/review.css','photo-review/review-model.mjs','photo-review/lossless-webp.mjs','photo-review/vendor/webp-encoder.mjs','photo-review/vendor/webp-encoder.wasm','photo-review/vendor/README.md','photo-review/vendor/LICENSE.apache-2.0.md','photo-review/vendor/LICENSE.libwebp.md','kit-editor/local-tool.mjs','tools/portrait-v4-pixels.mjs','backend/src/player-portrait-image-size.mjs'];
const base='/__fc_photo_review__/',paths=['/dev/photo-review',...files.map(file=>base+file)];
async function withServer(options,run){
 const server=createPreviewServer(options);server.listen(0,'127.0.0.1');await once(server,'listening');
 const get=(path,host='app.localhost:2000')=>new Promise((resolve,reject)=>{
  request({host:'127.0.0.1',port:server.address().port,path,headers:{host}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c)).on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}));
  }).on('error',reject).end();
 });
 try{await run(get)}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
}

test('Photo Review opens on the local app host, in the Development group',()=>withServer({subdomains:true,devPreview:true},async get=>{
 for(const path of paths){
  const result=await get(path);assert.equal(result.status,200,path);
  assert.match(result.headers['cache-control'],/no-store/);assert.match(result.headers['content-security-policy'],/default-src 'none'/);
 }
 assert.match((await get('/dev/photo-review')).headers['content-security-policy'],/wasm-unsafe-eval/);
 assert.match((await get(base+'photo-review/vendor/webp-encoder.wasm')).headers['content-type'],/application\/wasm/);
 const {body}=await get('/dev/photo-review');
 assert.equal(body.split('id="me-nav-development"').length,2);
 assert.match(body,/is-active" href="\/dev\/photo-review" data-photo-dev-link aria-current="page"/);
 assert.doesNotMatch(body,/admin-contracts\.js|data-kit-dev-link aria-current/);
 for(const page of ['/dashboard','/dev/kit-editor','/dev/match-engine']){
  const other=(await get(page)).body;
  assert.match(other,/href="\/dev\/photo-review" data-photo-dev-link/,page);
  assert.doesNotMatch(other,/data-photo-dev-link aria-current/);
 }
 for(const path of [base+'photo-review/shell.mjs',base+'tools/dev.mjs',base+'../CLAUDE.md','/photo-review/review.mjs'])
  assert.ok([400,403,404].includes((await get(path)).status),path);
}));

test('Every module the page imports is served beside it',()=>{
 const served=new Set(files);
 for(const file of files.filter(file=>file.endsWith('.mjs')))for(const [,path] of readFileSync(new URL('../'+file,import.meta.url),'utf8').matchAll(/from\s*['"](\.[^'"]+)['"]/g))
  assert.ok(served.has(new URL(path,'http://x/'+file).pathname.slice(1)),file+' imports '+path);
});

test('Photo Review is served in shared DEV on loopback only and nowhere else',async()=>{
 await withServer({subdomains:true,devPreview:true,sharedBackend:true,readInitialWorld:async()=>null},async get=>{
  for(const path of paths){
   assert.equal((await get(path)).status,200,path);
   assert.ok([403,404].includes((await get(path,'localhost:2000')).status),path);
  }
 });
 for(const [options,host] of [[{subdomains:true,devPreview:false},'app.localhost:2000'],[{subdomains:true,devPreview:true},'localhost:2000'],[{subdomains:false},'localhost:2000']])
  await withServer(options,async get=>{for(const path of paths)assert.ok([403,404].includes((await get(path,host)).status),path)});
});

test('Photo Review page is identical with CRLF line endings and no published file mentions it',()=>{
 const lf=readFileSync(new URL('../admin/contracts/index.html',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assert.equal(renderPhotoReviewShell(lf.replace(/\n/g,'\r\n')),renderPhotoReviewShell(lf));
 for(const file of files)for(const path of [file,base.slice(1)+file])if(!file.startsWith('backend/'))assert.equal(isAllowlistedPublicPath(path),false,path);
 for(const path of planPublicFiles()){
  assert.doesNotMatch(path,/photo-review|photo_review/);
  if(/\.(?:html|js|mjs|json)$/.test(path))assert.doesNotMatch(readFileSync(new URL('../'+path,import.meta.url),'utf8'),/photo-review|api\/dev\/player-photo/,path);
 }
});

test('Every language has every text',()=>{
 for(const [key,values] of Object.entries(texts)){assert.equal(values.length,languages.length,key);assert.ok(values.every(value=>value.trim()),key)}
});

/** A centred person cut out on a transparent background, with soft edges. */
function person({top=14,background=0,shift=0}={}){
 const rgba=new Uint8Array(SIZE.width*SIZE.height*4);
 for(let y=0;y<SIZE.height;y++)for(let x=0;x<SIZE.width;x++){
  const half=y<top?-1:y<420?130:300,edge=half-Math.abs(x+.5-SIZE.width/2-shift),i=(y*SIZE.width+x)*4;
  rgba[i]=150;rgba[i+1]=110;rgba[i+2]=90;rgba[i+3]=half<0?background:edge>=2?255:edge>0?128:background;
 }
 return rgba;
}
const photo={playerId:7,name:'Test',width:1086,height:1448,current:true};
const levels=(changes,pixels=person())=>Object.fromEntries(reviewChecks({...photo,...changes},pixels).map(({key,level})=>[key,level]));
test('Automatic checks flag the wrong player, shape and missing transparency',()=>{
 const good=levels();
 assert.equal(good.checkPlayer,'pass');assert.equal(good.checkRatio,'pass');assert.equal(good.checkTransparency,'pass');
 assert.equal(levels({current:false}).checkPlayer,'fail');
 assert.equal(levels({width:1000,height:1000}).checkRatio,'fail');
 assert.equal(levels({},person({background:255})).checkTransparency,'fail');
 assert.equal(good.checkMargins,'pass');
 for(const top of [0,8,23,33,60])assert.equal(levels({},person({top})).checkMargins,'fail');
 for(const shift of [-37,37])assert.equal(levels({},person({shift})).checkMargins,'fail');
 assert.notEqual(levels({},person({shift:120})).checkCentre,'pass');
});

// A charcoal centre with a thumb, an inter-finger hole and an outer finger on each side.
function hands({left=8,right=8,alpha=0,rows=110,cloth=51,touchRows=0}={}){
 const pixels=new Uint8Array(SIZE.width*SIZE.height*4);
 for(let y=790;y<790+rows;y++){
  for(let x=112;x<656;x++){
   const distance=Math.abs(x+.5-SIZE.width/2)-180;
   const gap=x<384?(y<790+touchRows?0:left):right;
   const i=(y*SIZE.width+x)*4;
   if(distance<Math.min(0,gap))pixels.set([cloth,cloth,cloth,255],i);
   else if(distance<gap)pixels[i+3]=alpha;
   else if(distance<gap+12||distance>=gap+24&&distance<gap+54)
    pixels.set(x<384?[92,55,42,255]:[210,166,135,255],i);
  }
 }
 return pixels;
}
const handChecks=pixels=>reviewChecks(photo,pixels).filter(check=>check.key==='checkLeft'||check.key==='checkRight');
const details=options=>handChecks(hands(options)).map(check=>check.detail);

test('Hand clearance follows each inner finger, preserves pixels and never vetoes approval',()=>{
 const pixels=hands({left:0}),before=pixels.slice();
 assert.deepEqual(handChecks(pixels),[
  {key:'checkLeft',level:'note',detail:'contact'},
  {key:'checkRight',level:'pass',detail:'gap'}
 ]);
 assert.deepEqual(pixels,before);
 assert.deepEqual(details({}),['gap','gap']);
 assert.deepEqual(details({right:0}),['gap','contact']);
 assert.deepEqual(details({left:-7,right:-5}),['contact','contact']);
 assert.deepEqual(details({touchRows:8,right:0}),['contact','contact']);
});

test('Weak evidence, tiny gaps and transient contact stay inconclusive',()=>{
 assert.deepEqual(details({left:2,right:3}),['uncertain','gap']);
 assert.deepEqual(details({alpha:100}),['uncertain','uncertain']);
 assert.deepEqual(details({touchRows:4}),['uncertain','gap']);
 assert.deepEqual(details({left:0,rows:18}),['uncertain','uncertain']);
 assert.deepEqual(details({cloth:240}),['uncertain','uncertain']);
 const opaque=hands({left:0});
 for(let i=3;i<opaque.length;i+=4)opaque[i]=255;
 assert.deepEqual(handChecks(opaque).map(check=>check.detail),['uncertain','uncertain']);
 assert.deepEqual(handChecks(person()).map(check=>check.level),['note','note']);
});
