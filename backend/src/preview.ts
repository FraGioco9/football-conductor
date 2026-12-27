/** Hosted Preview only. Static files arrive exclusively from a guarded artifact. */
import api,{type Env} from './index.ts';
import {assertEnvironmentPool,resolveAccountConfiguration} from './environment-pool.ts';
import {requireDatabase} from './database.ts';
import {readSessionCookie} from './http-contract.ts';
import {authorizeUnifiedAdmin} from './unified-admin-authorization.ts';
import {enhancePreviewAdmin404Html,enhancePreviewAdminHtml} from './preview-admin-html.ts';
import {PREVIEW_RETENTION_CRON,pruneExpiredPlayerPreviews} from './player-preview-retention.ts';
import {parseRoute,competitionViews,clubViews} from '../../assets/routes-registry.mjs';
export interface PreviewEnv extends Env {ASSETS:Pick<typeof globalThis,'fetch'>;PREVIEW_SOURCE_SHA?:string}
const privateHeaders={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
// Internal prefix inside ASSETS for Admin-only Preview tool files; never directly reachable.
const internalAdminPrefix='/__preview_admin_internal__';
const internalAdminPrefixPattern=/^\/(?:_preview_admin|__preview_admin_internal__)(?:\/|$)/;
// Keep retired namespaces, private DEV paths and Admin tool routes out of public access
// and out of missing-document HTML fallback.
const privateDevelopmentPath=/^\/(?:__f[ac]_(?:dev|match_engine|kit_editor|photo_review)__|dev\/(?:match-engine|kit-editor|photo-review))(?:\/|$)/;
const adminToolDocument=/^\/dev\/(match-engine|kit-editor|photo-review)$/;
const adminToolAsset=/^\/__fc_(dev|match_engine|kit_editor|photo_review)__\/[a-z0-9._/-]+$/i;
const ADMIN_TOOL_CSP="default-src 'none'; script-src 'self' 'unsafe-inline'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'";
const ENGINE_LAB_CSP="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'";
// Only eligible missing documents receive the friendly HTML; resources keep
// the binding's own response type/status, and APIs remain in the API router.
function eligibleMissingDocument(request:Request,url:URL,file:string){
 const path=url.pathname;
 if(!file.endsWith('.html')||privateDevelopmentPath.test(path)||internalAdminPrefixPattern.test(path)||/^\/(?:assets|api|backend|tools|tests|docs|\.git|\.github)(?:\/|$)/.test(path))return false;
 const accept=request.headers.get('Accept')||'';
 return !accept||accept.includes('text/html')||accept.includes('*/*');
}
const appOrigin='https://app.preview.footballconductor.com', siteOrigin='https://preview.footballconductor.com';
// Approved photos are never packaged: their public path is answered from the
// private archive by the same API route the local site uses.
const portraitPath=/^\/assets\/players\/portraits\/([1-9][0-9]{0,8})\.webp$/;
async function archivedPortrait(request:Request,url:URL,env:PreviewEnv,playerId:string):Promise<Response>{
 const known=request.headers.get('If-None-Match');
 // Cookies and authorization stay out of this public read.
 const response=await api.fetch(new Request(new URL('/api/players/'+playerId+'/portrait.webp',url.origin),
  {headers:known?{'If-None-Match':known}:{}}),env);
 return request.method==='HEAD'?new Response(null,response):response;
}
/** Verify an active, verified unified Admin session against D1.
 * Guests without the Preview session cookie short-circuit before touching D1. */
async function isPreviewAdmin(request:Request,env:PreviewEnv):Promise<boolean>{
 const token=readSessionCookie(request,'__Host-fc_player');
 if(!token||!env.DB)return false;
 try{
  await resolveAccountConfiguration(request,env,'preview_unavailable');
  await authorizeUnifiedAdmin(requireDatabase(env.DB),token,Math.floor(Date.now()/1000),'admin.world.read');
  return true;
 }catch{return false}
}
function applySourceSha(headers:Headers,env:PreviewEnv){
 const claimedSourceHeaders:string[]=[];
 headers.forEach((_,name)=>{if(/^x-[a-z0-9]+-source-sha$/i.test(name))claimedSourceHeaders.push(name);});
 for(const name of claimedSourceHeaders)headers.delete(name);
 if(env.PREVIEW_SOURCE_SHA&&/^[a-f0-9]{40}$/.test(env.PREVIEW_SOURCE_SHA))
  headers.set('X-FC-Source-SHA',env.PREVIEW_SOURCE_SHA);
}
async function servePreviewAdminTool(request:Request,url:URL,env:PreviewEnv):Promise<Response>{
 const isDoc=adminToolDocument.test(url.pathname);
 const assetMatch=isDoc?null:adminToolAsset.exec(url.pathname);
 const isAsset=!!assetMatch;
 if((!isDoc&&!isAsset)||!(await isPreviewAdmin(request,env)))return error(404,'not_found');
 const internalFile=internalAdminPrefix+(isDoc?url.pathname+'/index.html':url.pathname);
 try{
  const response=await env.ASSETS.fetch(new Request(new URL(internalFile,url.origin),{method:request.method}));
  if(response.status!==200)return error(404,'not_found');
  const headers=new Headers(response.headers);
  headers.delete('Set-Cookie');
  applySourceSha(headers,env);
  for(const [key,value] of Object.entries(privateHeaders))headers.set(key,value);
  headers.set('Vary','Cookie');
  headers.set('X-Frame-Options','DENY');
  const ns=assetMatch?.[1];
  if(url.pathname==='/dev/match-engine'||ns==='match_engine')
   headers.set('Content-Security-Policy',ENGINE_LAB_CSP);
  else if(isDoc||ns==='kit_editor'||ns==='photo_review')
   headers.set('Content-Security-Policy',url.pathname==='/dev/photo-review'?ADMIN_TOOL_CSP.replace("script-src 'self' 'unsafe-inline'","script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'"):ADMIN_TOOL_CSP);
  return new Response(request.method==='HEAD'?null:response.body,{status:200,headers});
 }catch{return error(503,'preview_unavailable')}
}
const publicDocument=(path:string)=>['/','/index.html','/guide','/guide/','/guide/index.html'].includes(path);
const publicAsset=(path:string)=>path.startsWith('/assets/')||['/favicon.svg','/favicon.ico','/robots.txt'].includes(path);
const error=(status:number,code:string)=>new Response(JSON.stringify({error:{code}}),{status,headers:{...privateHeaders,'Content-Type':'application/json; charset=utf-8'}});
function route(url:URL){
 const original=url.pathname;
 let path=original.replace(/\/index\.html$/,'').replace(/\/+$/,'')||'/';
 const params=new URLSearchParams(url.search),parsed=parseRoute(path);
 // Removed competition views must return the actual 404 document, including slash/index aliases.
 if(/^\/competitions\/(?:(?:it|eng|es|de|fr|pt|nl|br)-[12]|int-[12])\/(?:overview|teams)$/.test(path))return {file:'/404.html',retired:true};
 let changedQuery=false;
 if(parsed?.kind==='club'){
  const view=path===parsed.base&&clubViews.includes(params.get('view')??'')?params.get('view')!:parsed.view!;
  const rosterSubview=path!==parsed.base&&view==='roster';
  path=parsed.base+'/'+view;
  if(!rosterSubview&&params.has('view')){params.delete('view');changedQuery=true}
  if(view==='overview'||view==='history')for(const key of ['season','matchday'])if(params.has(key)){params.delete(key);changedQuery=true}
 }else if(parsed?.kind==='competition'&&path===parsed.base){
  const view=competitionViews.includes(params.get('view')??'')?params.get('view')!:'standings';
  path=parsed.base+'/'+view;
  if(params.has('view')){params.delete('view');changedQuery=true}
  if(['history','rules'].includes(view)&&params.has('matchday')){params.delete('matchday');changedQuery=true}
 }else if(/^\/competitions\/int-[12]$/.test(path))path+='/standings';
 const search=changedQuery?(params.size?'?'+params.toString():''):url.search;
 if(path!==original||changedQuery)return {redirect:path+search};
 const target=parseRoute(path);
 // The classic JS registry has a runtime 'player' branch that TS may omit from its inferred union.
 if((target?.kind as string|undefined)==='user-profile')return {file:'/profile/_shared/index.html'};
 if((target?.kind as string|undefined)==='player')return {file:'/players/_shared/index.html'};
 if((target?.kind as string|undefined)==='match')return {file:'/matches/_shared/index.html'};
 if(target?.kind==='club-training')return {file:'/clubs/_training/index.html'};
 if(target?.kind==='club')return {file:'/clubs/_shared/index.html'};
 if(target?.kind==='competition'||target?.kind==='cup')return {file:target.base+'/index.html'};
 return {file:path==='/'?'/index.html':/\.[a-z0-9]+$/i.test(path)?path:path+'/index.html'};
}
export default {
 async fetch(request:Request,env:PreviewEnv):Promise<Response>{
  const url=new URL(request.url);
  const site=url.origin===siteOrigin;
  if(env.PLAYER_MODE!=='preview'||env.PLAYER_TRUSTED_SOURCE!=='cloudflare'||url.protocol!=='https:'||env.PLAYER_ORIGIN!==appOrigin||(!site&&url.origin!==appOrigin))return error(503,'preview_unavailable');
  if(url.pathname==='/api'||url.pathname.startsWith('/api/'))return site?error(404,'not_found'):api.fetch(request,env);
  if(!['GET','HEAD'].includes(request.method))return error(405,'method_not_allowed');
  if(url.pathname.includes('%')||url.pathname.includes('\\')||url.pathname.includes('//')||url.pathname.includes('\0')||/\/\.{1,2}(?:\/|$)/.test(url.pathname))return error(403,'forbidden');
  if(internalAdminPrefixPattern.test(url.pathname)||/^\/(?:backend|tools|tests|docs|\.git|\.github|\.wrangler)(?:\/|$)/.test(url.pathname))return error(404,'not_found');
  if(privateDevelopmentPath.test(url.pathname))return site?error(404,'not_found'):servePreviewAdminTool(request,url,env);
  if(site&&!publicDocument(url.pathname)&&!publicAsset(url.pathname)){
   // Public host never serves account/app HTML or APIs. Safe GET/HEAD navigation
   // uses a fixed destination; do not carry query tokens, cookies or credentials.
   if(/^\/(?:dashboard|calendar|clubs|competitions|players|matches|profile|settings|account|admin|inbox)(?:\/|$)/.test(url.pathname))
    return new Response(null,{status:302,headers:{...privateHeaders,Location:appOrigin+url.pathname}});
   return error(404,'not_found');
  }
  if(!site&&publicDocument(url.pathname)){
   const landing=url.pathname.startsWith('/guide');
   const lang=url.searchParams.get('lang');
   const suffix=lang&&['en','de','es','fr','it'].includes(lang)?'?lang='+lang:'';
   return new Response(null,{status:302,headers:{...privateHeaders,Location:(landing?siteOrigin+'/guide':appOrigin+'/dashboard')+suffix}});
  }
  const portrait=site?null:portraitPath.exec(url.pathname);
  if(portrait)return archivedPortrait(request,url,env,portrait[1]!);
  const target=route(url);
  if(target.retired&&!eligibleMissingDocument(request,url,target.file!))return error(404,'not_found');
  if(target.redirect)return new Response(null,{status:308,headers:{...privateHeaders,Location:target.redirect}});
  try{
   // Cookies, authorization, CSRF, verification tokens and caller source never
   // enter the static binding or its cache key. Non-admin HTML streams unchanged.
   const response=await env.ASSETS.fetch(new Request(new URL(target.file!,url.origin),{method:request.method}));
   if((response.status===404||target.file==='/404.html'&&response.status===200)&&
     eligibleMissingDocument(request,url,target.file!)){
    // The fallback must itself be staged by the strict public artifact guard.
    // Do not turn a missing asset, JSON or blocked endpoint into HTML.
    const fallback=target.file==='/404.html'?response:
      await env.ASSETS.fetch(new Request(new URL('/404.html',url.origin),{method:request.method}));
    if(fallback.status===200){
     const headers=new Headers({...privateHeaders,'Content-Type':'text/html; charset=utf-8',
       'X-Frame-Options':'DENY'});
     if(!site)headers.set('Vary','Cookie');
     if(env.PREVIEW_SOURCE_SHA&&/^[a-f0-9]{40}$/.test(env.PREVIEW_SOURCE_SHA))
      headers.set('X-FC-Source-SHA',env.PREVIEW_SOURCE_SHA);
     if(request.method==='HEAD')return new Response(null,{status:404,headers});
     const admin=!site&&(await isPreviewAdmin(request,env));
     const body=admin?enhancePreviewAdmin404Html(await fallback.text()):fallback.body;
     return new Response(body,{status:404,headers});
    }
   }
   const headers=new Headers(response.headers);headers.delete('Set-Cookie');
   // Only the configured build SHA can establish provenance; never forward asset claims.
   applySourceSha(headers,env);
   headers.set('X-Content-Type-Options','nosniff');headers.set('X-Robots-Tag','noindex, nofollow');
   if(target.file!.endsWith('.html')||response.status!==200)for(const [key,value] of Object.entries(privateHeaders))headers.set(key,value);
   if(!site&&target.file!.endsWith('.html'))headers.set('Vary','Cookie');
   if(!site&&response.status===200&&target.file!.endsWith('.html')&&request.method==='GET'){
    const admin=await isPreviewAdmin(request,env);
    if(admin){
     const enhanced=enhancePreviewAdminHtml(await response.text(),target.file!);
     headers.delete('Content-Length');
     return new Response(enhanced,{status:200,headers});
    }
   }
   // Match documents must reach the browser without waiting for D1 for visitors.
   // Guests without a session cookie skip D1 completely and stream the neutral shell.
   return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers});
  }catch{return error(503,'preview_unavailable')}
 },
 // Only the canonical hosted Preview can receive the scheduled retention event.
 async scheduled(controller:{cron:string},env:PreviewEnv):Promise<void>{
  if(controller.cron!==PREVIEW_RETENTION_CRON||env.PLAYER_MODE!=='preview'||
     env.PLAYER_TRUSTED_SOURCE!=='cloudflare'||
     env.PLAYER_ORIGIN!==appOrigin)
   throw new Error('preview_retention_unavailable');
  await assertEnvironmentPool(env);
  const removed=await pruneExpiredPlayerPreviews(requireDatabase(env.DB),Math.floor(Date.now()/1000));
  console.info('preview_retention_cleanup',{removed});
 }
};
