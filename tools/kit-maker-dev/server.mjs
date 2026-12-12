import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {clubCrestAssets} from '../club-crest-assets.mjs';
const root=new URL('../../',import.meta.url),dir='tools/kit-maker-dev/';
const fixed=new Map([['/',dir+'index.html'],['/assets/landing.css','assets/landing.css'],['/assets/app.css','assets/app.css'],...['editor.css','editor.mjs','state.mjs','labels.mjs'].map(p=>['/'+dir+p,dir+p]),...['kit-renderer.mjs','kit-geometry.mjs'].map(p=>['/assets/'+p,'assets/'+p])]);
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',svg:'image/svg+xml',json:'application/json; charset=utf-8'};
export async function createKitDevServer(){
 const clubs=JSON.parse(await readFile(new URL('data/clubs.json',root),'utf8'));
 const source=clubs.find(c=>c.countryId==='IT'&&c.clubId===1);if(!source)throw Error('Canonical IT-1 missing');
 const {countryId,clubId,primaryName,primaryColor,secondaryColor}=source,club={countryId,clubId,primaryName,primaryColor,secondaryColor};
 const crest=clubCrestAssets(fileURLToPath(root)).catalog['IT-1'],crestCatalog=crest?{'IT-1':crest}:{};
 const context=JSON.stringify({club,crestCatalog}),routes=new Map(fixed);if(crest)routes.set('/'+crest,crest);
 return createServer(async(req,res)=>{
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'Cross-Origin-Resource-Policy':'same-origin'};
  const respond=(status,type,body='')=>{res.writeHead(status,{...headers,'Content-Type':type});res.end(req.method==='HEAD'?undefined:body);};
  if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:'+req.socket.localPort)return respond(403,'text/plain','Forbidden');
  if(req.method!=='GET'&&req.method!=='HEAD')return respond(405,'text/plain','Method not allowed');
  if(req.url==='/context.json')return respond(200,types.json,context);
  const path=routes.get(req.url);if(!path)return respond(404,'text/plain','Not found');
  try{return respond(200,types[path.split('.').pop()],await readFile(new URL(path,root)));}catch{return respond(404,'text/plain','Not found');}
 });
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const server=await createKitDevServer();server.listen(2100,'127.0.0.1',()=>console.log('Kit Maker DEV: http://127.0.0.1:2100/ (session only; no Worker/D1)'));
}
