/** IMG-01: like the Match Engine lab, the Kit Editor exists only on the local development server. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {readFileSync} from 'node:fs';
import {createPreviewServer} from '../tools/dev-standings-preview.mjs';
import {renderKitsShell} from '../kit-editor/shell.mjs';
import {isAllowlistedPublicPath,planPublicFiles} from '../tools/publication-guard.mjs';

const files=['editor.mjs','editor.css','local-tool.mjs','kit-model.mjs','br-review-proposals.mjs'];
const paths=['/dev/kit-editor','/dev/kit-editor/br/2',...files.map(file=>'/__fc_kit_editor__/'+file)];
async function withServer(options,run){
 const server=createPreviewServer(options);server.listen(0,'127.0.0.1');await once(server,'listening');
 const get=(path,host='app.localhost:2000',method='GET')=>new Promise((resolve,reject)=>{
  request({host:'127.0.0.1',port:server.address().port,path,method,headers:{host}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c)).on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}));
  }).on('error',reject).end();
 });
 try{await run(get)}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
}

test('Kit Editor opens on the local app host, in the Development group beside Match Engine',()=>withServer({subdomains:true,devPreview:true},async get=>{
 for(const path of paths){
  const result=await get(path);assert.equal(result.status,200,path);
  assert.match(result.headers['cache-control'],/no-store/);assert.match(result.headers['content-security-policy'],/default-src 'none'/);
 }
 const {body}=await get('/dev/kit-editor');
 assert.equal(body.split('id="me-nav-development"').length,2);
 assert.match(body,/is-active" href="\/dev\/kit-editor" data-kit-dev-link aria-current="page"/);
 assert.doesNotMatch(body,/admin-contracts\.js/);
 assert.doesNotMatch(body,/data-kit-copy="kitsDescription"|Choose a club, edit its kits/);
 for(const page of ['/dashboard','/dev/match-engine']){
  const other=(await get(page)).body;
  assert.equal(other.split('data-kit-dev-link').length>1,true,page);
  assert.doesNotMatch(other,/data-kit-dev-link aria-current/);
 }
 assert.equal((await get('/dev/kit-editor','app.localhost:2000','HEAD')).body,'');
 for(const path of ['/dev/kit-editor/br/2','/dev/kit-editor/eng/40','/dev/kit-editor/es/1','/dev/kit-editor/pt/16']) {
  const result=await get(path); assert.equal(result.status,200,path);
  assert.match(result.headers['cache-control'],/no-store/);
  assert.match(result.body,/data-admin-kits/);
  assert.match(result.body,/data-kit="loadProposal"[^>]* hidden/);
 }
 for(const path of ['/dev/kit-editor/br/0','/dev/kit-editor/br/41','/dev/kit-editor/xx/2','/dev/kit-editor/BR/2']) assert.equal((await get(path)).status,404,path);
 for(const path of ['/__fc_kit_editor__/players/2267.webp','/__fc_kit_editor__/shell.mjs','/__fc_kit_editor__/../CLAUDE.md','/kit-editor/editor.mjs','/admin/kits'])
  assert.ok([400,403,404].includes((await get(path)).status),path);
}));

test('Kit Editor page is identical when Windows checks files out with CRLF line endings',()=>{
 const lf=readFileSync(new URL('../admin/contracts/index.html',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 const crlf=lf.replace(/\n/g,'\r\n');
 assert.notEqual(crlf,lf);
 assert.equal(renderKitsShell(crlf),renderKitsShell(lf));
});

test('Kit Editor is served in shared DEV on loopback only; Match Engine and debug remain unavailable',()=>withServer({subdomains:true,devPreview:true,sharedBackend:true,readInitialWorld:async()=>null},async get=>{
 for(const path of paths){
  const result=await get(path);assert.equal(result.status,200,path);
  assert.match(result.headers['cache-control'],/no-store/);
 }
 assert.equal((await get('/dev/kit-editor/br/2')).status,200);
 assert.ok([403,404].includes((await get('/dev/kit-editor/br/2','localhost:2000')).status));
 for(const page of ['/dashboard','/dev/kit-editor','/404.html']){
  const {body}=await get(page);
  assert.match(body,/href="\/dev\/kit-editor" data-kit-dev-link/);
  assert.doesNotMatch(body,/href="\/dev\/match-engine" data-me-dev-link|__fc_dev__\/navigation-preview\.js/);
 }
 for(const path of ['/dev/match-engine','/__fc_dev__/navigation-preview.js',...paths]){
  assert.ok([403,404].includes((await get(path,'localhost:2000')).status),path);
 }
 for(const path of ['/dev/match-engine','/__fc_dev__/navigation-preview.js'])assert.equal((await get(path)).status,404,path);
}));

test('Kit Editor is absent from every other server mode and host',async()=>{
 for(const [options,host] of [[{subdomains:true,devPreview:false},'app.localhost:2000'],[{subdomains:true,devPreview:false,sharedBackend:true},'app.localhost:2000'],[{subdomains:true,devPreview:true},'localhost:2000'],[{subdomains:false},'localhost:2000']])
  await withServer(options,async get=>{
   for(const path of paths)assert.ok([403,404].includes((await get(path,host)).status),path);
   const page=await get('/dashboard',host);
   if(page.status===200&&!options.devPreview)assert.doesNotMatch(page.body,/kit-editor/i);
  });
});

test('No published file belongs to or mentions the Kit Editor',()=>{
 const published=planPublicFiles();
 for(const file of files)for(const path of ['kit-editor/'+file,'__fc_kit_editor__/'+file])assert.equal(isAllowlistedPublicPath(path),false,path);
 for(const path of published){
  assert.doesNotMatch(path,/kit-editor|admin\/kits/);
  if(/\.(?:html|js|mjs|json)$/.test(path))assert.doesNotMatch(readFileSync(new URL('../'+path,import.meta.url),'utf8'),/kit-editor|api\/(?:dev|admin)\/club-kits/,path);
 }
});
