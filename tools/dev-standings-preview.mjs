import {proxyAdminApi} from './dev-admin-api-proxy.mjs';
import {addDevelopmentToAppHtml,renderMatchEngineLab,renderMatchEngineGate,labFirstPaintBootstrap,renderKitEditorSidebar,renderPhotoReviewSidebar} from '../match-engine/src/sidebar-shell.mjs';
import {renderKitsShell} from '../kit-editor/shell.mjs';
import {renderPhotoReviewShell} from '../photo-review/shell.mjs';
import {PORTRAIT_MAX_BYTES} from '../backend/src/api-response-bounds.mjs';
import {readSharedPublicPortrait,readSharedPublicWorld} from './shared-nonproduction-proxy.mjs';
import {embedCanonicalDebugDatasetAsync,embedDatabaseDebugDatasetAsync} from './dev-match-dataset-build.mjs';
import {request as httpRequest} from 'node:http';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {validPublicWorld}=require('../assets/world-clock-adapter.js');
// Local DEV server: loopback, plus one private interface with the explicit LAN opt-in. Never stage this module in a public artifact.
import {resolveSubpage,clubViews} from "../assets/subpage-routes.mjs";
import {parseRoute,buildRoute} from "../assets/routes-registry.mjs";
import { createServer } from "node:http";
import { readFile, realpath, lstat } from "node:fs/promises";
import { resolve, dirname, relative, sep, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { networkInterfaces } from "node:os";
import { isAllowlistedPublicPath, publicRequestFile } from "./publication-guard.mjs";
import {clubCrestAssets} from "./club-crest-assets.mjs";
import { DEBUG_MODE_BOOTSTRAP, DEBUG_FIRST_PAINT, DEBUG_SEASONS, DEBUG_SEASON_BOOTSTRAP, CLUB_SUMMARY_INJECTION, DEBUG_MATCH_BOOTSTRAP } from "./dev-preview-artifact.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const HERE = dirname(fileURLToPath(import.meta.url));
const LOOPBACK = "127.0.0.1";
const LAN_ENABLED = process.env.FC_DEV_LAN === "1";
const HOST = LAN_ENABLED ? "0.0.0.0" : LOOPBACK;
const PORT = 2000;
const VIRTUAL = Object.freeze({
  "/__fc_dev__/debug-settings.mjs": "dev-debug-settings.mjs",
  "/__fc_dev__/progression-preview.mjs": "dev-progression-preview.mjs",
  "/__fc_dev__/dev-progression-history.mjs": "dev-progression-history.mjs",
  "/__fc_dev__/navigation-preview.js": "dev-navigation-preview.js",
  "/__fc_dev__/debug-widget.mjs": "dev-debug-widget.mjs",
  "/__fc_dev__/training-preview.mjs": "dev-training-preview.mjs",
  "/__fc_dev__/dev-debug-config.mjs": "dev-debug-config.mjs",
  "/__fc_dev__/dev-world-clock.mjs": "dev-world-clock.mjs",
  "/__fc_dev__/standings-data.mjs": "dev-standings-preview-data.mjs",
  "/__fc_dev__/dev-standings-preview-data.mjs": "dev-standings-preview-data.mjs",
  "/__fc_dev__/standings-client.mjs": "dev-standings-preview-client.mjs",
  "/__fc_dev__/stats-data.mjs": "dev-competition-stats-data.mjs",
  "/__fc_dev__/stats-client.mjs": "dev-competition-stats-client.mjs"
});
// ME-01: local tool hosts only (allowsLocalTools). Never listed in public artifacts.
// Local player Debug must restore the same session preferences as every other
// protected page. Only the explicit Reset all control resets Debug settings.
const PLAYER_PROGRESSION_DEBUG_BOOTSTRAP='<script data-fc-local-player-progression>window.fcDevPlayerProgression=true;</script>';
const MATCH_ENGINE_LAB = Object.freeze({
  '/dev/match-engine': 'match-engine/lab/index.html',
  '/__fc_match_engine__/core.mjs': 'match-engine/src/core.mjs',
  '/__fc_match_engine__/rapier-foot-contact-bridge.mjs': 'match-engine/src/rapier-foot-contact-bridge.mjs',
  '/__fc_match_engine__/private-physical-action-executor.mjs': 'match-engine/src/private-physical-action-executor.mjs',
  '/__fc_match_engine__/native-carry-contact-events.mjs': 'match-engine/src/native-carry-contact-events.mjs',
  '/__fc_match_engine__/canonical-action-recorder.mjs': 'match-engine/src/canonical-action-recorder.mjs',
  '/__fc_match_engine__/native-open-carry-cycle.mjs': 'match-engine/src/native-open-carry-cycle.mjs',
  '/__fc_match_engine__/native-sole-brake-policy.mjs': 'match-engine/src/native-sole-brake-policy.mjs',
  '/__fc_match_engine__/physical-receiving-cushion-m25.mjs': 'match-engine/src/physical-receiving-cushion-m25.mjs',
  '/__fc_match_engine__/lab-shot-calibration.mjs': 'match-engine/src/lab-shot-calibration.mjs',
  '/__fc_match_engine__/player-ball-uniform-autonomous-action.mjs': 'match-engine/src/player-ball-uniform-autonomous-action.mjs',
  '/__fc_match_engine__/action-labs.mjs': 'match-engine/src/action-labs.mjs',
  '/__fc_match_engine__/canonical-scenario.mjs': 'match-engine/src/canonical-scenario.mjs',
  '/__fc_match_engine__/canonical-tick.mjs': 'match-engine/src/canonical-tick.mjs',
  '/__fc_match_engine__/full-field-session.mjs': 'match-engine/src/full-field-session.mjs',
  '/__fc_match_engine__/canonical-runtime.mjs': 'match-engine/src/canonical-runtime.mjs',
  '/__fc_match_engine__/lab-observation.mjs': 'match-engine/src/lab-observation.mjs',
  '/__fc_match_engine__/lab-exercise-policy.mjs': 'match-engine/src/lab-exercise-policy.mjs',
  '/__fc_match_engine__/physical-football-decision-evidence-m23.mjs': 'match-engine/src/physical-football-decision-evidence-m23.mjs',
  '/__fc_match_engine__/real-post-contact-ball-continuity-m24.mjs': 'match-engine/src/real-post-contact-ball-continuity-m24.mjs',
  '/__fc_match_engine__/physical-receiver-choice-m27.mjs': 'match-engine/src/physical-receiver-choice-m27.mjs',
  '/__fc_match_engine__/physical-receiver-tap-m30.mjs': 'match-engine/src/physical-receiver-tap-m30.mjs',
  '/__fc_match_engine__/action-lab-scenarios.mjs': 'match-engine/src/action-lab-scenarios.mjs',
  '/__fc_match_engine__/small-sided-lab-scenarios.mjs': 'match-engine/src/small-sided-lab-scenarios.mjs',
  '/__fc_match_engine__/small-sided-context-choice.mjs': 'match-engine/src/small-sided-context-choice.mjs',
   '/__fc_match_engine__/isolated-dribble-touches.mjs': 'match-engine/src/isolated-dribble-touches.mjs',
   '/__fc_match_engine__/native-fundamental-mask.mjs': 'match-engine/src/native-fundamental-mask.mjs',
   '/__fc_match_engine__/player-objectives.mjs': 'match-engine/src/player-objectives.mjs',
   '/__fc_match_engine__/native-restart-policy.mjs': 'match-engine/src/native-restart-policy.mjs',
   '/__fc_match_engine__/sliding-tackle.mjs': 'match-engine/src/sliding-tackle.mjs',
   '/__fc_match_engine__/defensive-intervention-selection.mjs': 'match-engine/src/defensive-intervention-selection.mjs',
   '/__fc_match_engine__/isolated-dribble-native-audit.mjs': 'match-engine/src/isolated-dribble-native-audit.mjs',
  '/__fc_match_engine__/small-sided-native-body-guard.mjs': 'match-engine/src/small-sided-native-body-guard.mjs',
  '/__fc_match_engine__/goalkeeper-save-foundation-b02.mjs': 'match-engine/src/goalkeeper-save-foundation-b02.mjs',
  '/__fc_match_engine__/basic-defensive-physical-actions-b03.mjs': 'match-engine/src/basic-defensive-physical-actions-b03.mjs',
  '/__fc_match_engine__/basic-match-referee-b05.mjs': 'match-engine/src/basic-match-referee-b05.mjs',
  '/__fc_match_engine__/match-directions.mjs': 'match-engine/src/match-directions.mjs',
  '/__fc_match_engine__/offside.mjs': 'match-engine/src/offside.mjs',
  '/__fc_match_engine__/restart-positions.mjs': 'match-engine/src/restart-positions.mjs',
  '/__fc_match_engine__/rules-of-play.mjs': 'match-engine/src/rules-of-play.mjs',
  '/__fc_match_engine__/match-clock-policy.mjs': 'match-engine/src/match-clock-policy.mjs',
  '/__fc_match_engine__/oriented-first-touch.mjs': 'match-engine/src/oriented-first-touch.mjs',
  '/__fc_match_engine__/basic-match-clock-score-b06.mjs': 'match-engine/src/basic-match-clock-score-b06.mjs',
  '/__fc_match_engine__/period-clock-a3.mjs': 'match-engine/src/period-clock-a3.mjs',
  '/__fc_match_engine__/player-foot-contact.mjs': 'match-engine/src/player-foot-contact.mjs',
  '/__fc_match_engine__/player-foot-contact-timeline.mjs': 'match-engine/src/player-foot-contact-timeline.mjs',
  '/__fc_match_engine__/player-foot-contact-solver.mjs': 'match-engine/src/player-foot-contact-solver.mjs',
  '/__fc_match_engine__/magnus.mjs': 'match-engine/src/magnus.mjs',
  '/__fc_match_engine__/player-movement.mjs': 'match-engine/src/player-movement.mjs',
  '/__fc_match_engine__/individual-kinematics.mjs': 'match-engine/src/individual-kinematics.mjs',
  '/__fc_match_engine__/native-ground-lead-pass.mjs': 'match-engine/src/native-ground-lead-pass.mjs',
  '/__fc_match_engine__/native-delivery-movement.mjs': 'match-engine/src/native-delivery-movement.mjs',
  '/__fc_match_engine__/native-aerial-movement.mjs': 'match-engine/src/native-aerial-movement.mjs',
  '/__fc_match_engine__/native-team-movement.mjs': 'match-engine/src/native-team-movement.mjs',
  '/__fc_match_engine__/team-shape.mjs': 'match-engine/src/team-shape.mjs',
  '/__fc_match_engine__/native-movement-receipts.mjs': 'match-engine/src/native-movement-receipts.mjs',
  '/__fc_match_engine__/solo-carry-phases.mjs': 'match-engine/src/solo-carry-phases.mjs',
  '/__fc_match_engine__/running-capacity.mjs': 'match-engine/src/running-capacity.mjs',
  '/__fc_match_engine__/solo-carry-attribute-calibration.mjs': 'match-engine/src/solo-carry-attribute-calibration.mjs',
  '/__fc_match_engine__/native-shoe-body-handoff.mjs': 'match-engine/src/native-shoe-body-handoff.mjs',
  '/__fc_match_engine__/movement-labs.mjs': 'match-engine/src/movement-labs.mjs',
  '/__fc_match_engine__/movement-lab-scenarios.mjs': 'match-engine/src/movement-lab-scenarios.mjs',
  '/__fc_match_engine__/lab.mjs': 'match-engine/src/lab.mjs',
  '/__fc_match_engine__/pitch-markings.mjs': 'match-engine/src/pitch-markings.mjs',
  '/__fc_match_engine__/numeric-controls.mjs': 'match-engine/src/numeric-controls.mjs',
  '/__fc_match_engine__/lab.css': 'match-engine/lab/lab.css',
  '/__fc_match_engine__/sidebar-first-paint.js': 'assets/sidebar-first-paint.js',
  '/__fc_match_engine__/rapier.es.js': 'match-engine/node_modules/@dimforge/rapier3d-deterministic-compat/dist/rapier.mjs'
});
// IMG-01: the Kit Editor follows the same rule. Its page is built from the canonical Admin shell.
const KIT_EDITOR = Object.freeze({
  '/dev/kit-editor': 'admin/contracts/index.html',
  ...Object.fromEntries(['editor.mjs','editor.css','local-tool.mjs','kit-model.mjs','br-review-proposals.mjs'].map(file => ['/__fc_kit_editor__/' + file, 'kit-editor/' + file])),
  ...Object.fromEntries(['OpenSans-CondBold.ttf', 'LiberationSans-Bold.ttf', 'NeravoDisplay-Bold.ttf', 'DejaVuSerifCondensed-Bold.ttf'].map(file => ['/__fc_kit_editor__/fonts/' + file, 'assets/kit-fonts/' + file]))
});
// Each module keeps its repository path, so its relative imports resolve unchanged in the browser.
const PHOTO_REVIEW = Object.freeze({
  '/dev/photo-review': 'admin/contracts/index.html',
  ...Object.fromEntries(['photo-review/review.mjs','photo-review/review.css','photo-review/review-model.mjs','photo-review/lossless-webp.mjs',
    'photo-review/vendor/webp-encoder.mjs','photo-review/vendor/webp-encoder.wasm',
    'photo-review/vendor/README.md','photo-review/vendor/LICENSE.apache-2.0.md','photo-review/vendor/LICENSE.libwebp.md','kit-editor/local-tool.mjs',
    'tools/portrait-v4-pixels.mjs','backend/src/player-portrait-image-size.mjs'].map(file => ['/__fc_photo_review__/' + file, file]))
});
// Local tools rendered inside the canonical Admin page.
const ADMIN_TOOL_PAGES = Object.freeze({
  '/dev/kit-editor': (html, devPreview) => renderKitEditorSidebar(renderKitsShell(html), devPreview),
  '/dev/photo-review': (html, devPreview) => renderPhotoReviewSidebar(renderPhotoReviewShell(html), devPreview)
});
const LOCAL_TOOLS = Object.freeze({...MATCH_ENGINE_LAB, ...KIT_EDITOR, ...PHOTO_REVIEW});
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
  ".ttf": "font/ttf",
  ".md": "text/plain; charset=utf-8"
};
const DETAIL = /^\/competitions\/(it|eng|es|de|fr|pt|nl|br)-[12](?:\/(?:standings|postseason|fixtures|stats|history|rules|awards|rewards|index\.html)?)?$/;
const CUP_DETAIL = /^\/competitions\/(int-1|int-2)(?:\/(?:standings|postseason|fixtures|stats|history|rules|awards|rewards|index\.html)?)?$/;
const DEV_SEASONS = DEBUG_SEASONS; // Shared fictional DEV/Debug catalogue; never official history.
const defaultDevSeason = "1";
const INJECT = [
  DEBUG_SEASON_BOOTSTRAP,
  '<script>document.documentElement.dataset.fcDevStandingsPending="true"</script>',
  // Static view tabs stay visible while dynamic data and scroll restoration load.
  '<style>html[data-fc-dev-standings-pending="true"] .app-world-standing-table,html[data-fc-dev-standings-pending="true"] #app-standings-compact-list{visibility:hidden}</style>',
  // Only DEV navigation uses this; never suppress the public competition views.
  '<style>html[data-fc-dev-season-transition="true"] #competition-panel-standings{visibility:hidden!important}</style>',
  '<script type="module" data-fc-dev-preview src="/__fc_dev__/standings-client.mjs"></script>',
  '<script type="module" data-fc-dev-stats src="/__fc_dev__/stats-client.mjs"></script>'
].join("\n");

function ipv4(value) {
  if (typeof value !== "string") return null;
  const normalized = value.startsWith("::ffff:") ? value.slice(7) : value;
  const parts = normalized.split(".");
  if (parts.length !== 4 || parts.some(part => part.length === 0 || part.length > 3 || ![...part].every(char => char >= "0" && char <= "9") || Number(part) > 255)) return null;
  return parts.map(Number).join(".");
}
function isPrivateIPv4(value) {
  const address = ipv4(value);
  if (!address) return false;
  const [a,b] = address.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
function isLoopback(value) {
  return ipv4(value) === LOOPBACK || value === "::1";
}
function allowedHost(value, subdomains, lanHost = null) {
  if (subdomains && (value === "localhost:2000" || value === "app.localhost:2000")) return true;
  if (typeof value !== "string" || !value.endsWith(":" + PORT)) return false;
  const address = value.slice(0, -(String(PORT).length + 1));
  if (!subdomains && LAN_ENABLED) {
    if (lanHost) return address === lanHost && isPrivateIPv4(address);
    return isLoopback(address) || isPrivateIPv4(address);
  }
  return isLoopback(address);
}
// Navigation preview is presentation-only; LAN opt-in grants the same fixture
// controls as loopback.
export function allowsNavigationPreview({devPreview,subdomains,remote,host,lanEnabled=LAN_ENABLED}){
  if(!devPreview)return false;
  if(subdomains)return isLoopback(remote)&&host==='app.localhost:2000';
  if(!lanEnabled||!(isLoopback(remote)||isPrivateIPv4(remote)))return false;
  if(typeof host!=='string'||!host.endsWith(':'+PORT))return false;
  const address=host.slice(0,-(String(PORT).length+1));
  return isLoopback(address)||isPrivateIPv4(address);
}
// Local tools (Kit Editor, Match Engine, Photo Review) and the Debug dataset:
// the loopback app host, or the private LAN address when LAN is opted in.
// Admin permissions are enforced separately; hosts and peers are the only gate here.
export function allowsLocalTools({subdomains,remote,host,lanHost=null,lanEnabled=LAN_ENABLED}){
  if(subdomains)return isLoopback(remote)&&host==='app.localhost:2000';
  if(!lanEnabled||!(isLoopback(remote)||isPrivateIPv4(remote)))return false;
  const address=typeof host==='string'&&host.endsWith(':'+PORT)?host.slice(0,-(String(PORT).length+1)):'';
  return isPrivateIPv4(address)&&(!lanHost||address===lanHost);
}
// Serve the public 404 document only for missing HTML navigations. Asset,
// API, unsafe-path, forbidden and method-denied responses keep their status/type.
function isMissingDocumentRequest(req,raw){
  if(!['GET','HEAD'].includes(req.method)||!raw?.startsWith('/')||
    raw.startsWith('//')||raw.includes('%')||raw.includes('\\')||
    /\.(?!html(?:$|\/))[a-z0-9]+\/?$/i.test(raw)||
    /^\/(?:assets|api|__f[ac]_dev__|__f[ac]_(?:match_engine|kit_editor|photo_review)__|dev|backend|tools|tests|docs|\.git|\.github)(?:\/|$)/.test(raw))
    return false;
  const accept=req.headers.accept||'';
  return !accept||accept.includes('text/html')||accept.includes('*/*');
}
// Apply exactly the same local link/navigation decoration to regular pages
// and to missing HTML documents. Keep the public HTML source unchanged.
function rewriteLocalAppShellLinks(body,enabled){
  if(!enabled)return body;
  const appOrigin="http://app.localhost:2000",siteOrigin="http://localhost:2000";
  const config='<script>document.documentElement.dataset.fcDevAppOrigin="'+appOrigin+
    '";document.documentElement.dataset.fcDevSiteOrigin="'+siteOrigin+'"</script>';
  return Buffer.from(body.toString("utf8").replace("</head>",config+"\n</head>")
    .replace(/(\bhref=")([^"#]+)(")/g,(all,prefix,href,quote)=>{
      if(/^\/(?:account|profile|dashboard|calendar|settings|admin|competitions|players|clubs|matches|history|inbox)(?:[/?#]|$)/.test(href))
        return prefix+appOrigin+href+quote;
      if(href==="/"||/^\/guide(?:[/?#]|$)/.test(href))
        return prefix+siteOrigin+(href==="/"? "":href)+quote;
      return all;
    }),"utf8");
}
function insertLocalDevelopmentSidebar(body,enabled,includeMatchEngine=true){
  return enabled&&body.includes('<nav class="fc-shell-nav"')
    ?Buffer.from(addDevelopmentToAppHtml(body.toString('utf8'),includeMatchEngine),'utf8')
    :body;
}
function insertNavigationPreview(body,enabled){
  return enabled&&body.includes('<nav class="fc-shell-nav"')
    ?Buffer.from(body.toString('utf8').replace('</head>','<script src="/__fc_dev__/navigation-preview.js"></script></head>'),'utf8')
    :body;
}
async function respondMissingDocument(req,res,root,raw,context){
  if(!isMissingDocumentRequest(req,raw))return reject(res,404);
  try {
    if(!isAllowlistedPublicPath('404.html'))return reject(res,404);
    let html=await safeFile(root,'404.html');
    html=rewriteLocalAppShellLinks(html,(context.devPreview||context.sharedBackend)&&context.subdomains);
    html=insertLocalDevelopmentSidebar(html,context.kitPreview&&allowsLocalTools({...context,host:req.headers.host}),context.devPreview);
    html=insertNavigationPreview(html,allowsNavigationPreview({...context,host:req.headers.host}));
    res.writeHead(404,{'Content-Type':'text/html; charset=utf-8',
      'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow',
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'X-Frame-Options':'DENY'});
    res.end(req.method==='HEAD'?undefined:html);
  }catch{reject(res,404)}
}
function reject(res, status = 404) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end("DEV resource unavailable");
}

async function safeFile(root, relativePath) {
  const rootReal = await realpath(root);
  const segments = relativePath.split("/");
  if (!relativePath || segments.some(x => !x || x === "." || x === "..")) {
    throw Error("Bad local path");
  }
  let current = rootReal;
  for (const part of segments) {
    current = resolve(current, part);
    if ((await lstat(current)).isSymbolicLink()) throw Error("No symlink access");
  }
  const fileReal = await realpath(current);
  if (!fileReal.startsWith(rootReal + sep) || relative(rootReal, fileReal).startsWith("..")) {
    throw Error("Path outside DEV root");
  }
  if (!(await lstat(fileReal)).isFile()) throw Error("Not a regular file");
  return readFile(fileReal);
}

// Read the same canonical public endpoint used by the client before serving
// the local HTML. This is read-only; no sessionStorage or wall-clock inference.
async function readPublicWorldForFirstPaint(){
 const target=process.env.FC_ADMIN_API_TARGET;
 if(!target)return null;
 try{
  if(process.env.FC_ADMIN_API_POOL==='dev-preview')return await readSharedPublicWorld(target);
  if(!/^http:\/\/(?:127\.0\.0\.1|\[::1\]):[1-9][0-9]{0,4}\/?$/.test(target))return null;
  const upstream=new URL(target);
  return await new Promise(resolve=>{
   const req=httpRequest({hostname:upstream.hostname.replace(/^\[|\]$/g,''),port:upstream.port,
     path:'/api/world',method:'GET',timeout:2500,
     // Reuse the existing local app origin for the same anonymous world
     // endpoint; do not expose the upstream Worker port as browser Host.
     headers:{host:'app.localhost:2000'}},res=>{
    let size=0;const chunks=[];
    res.on('data',part=>{size+=part.length;if(size>4096)req.destroy();else chunks.push(part)});
    res.on('end',()=>{try{resolve(res.statusCode===200?JSON.parse(Buffer.concat(chunks).toString('utf8'))?.world??null:null)}catch{resolve(null)}});
    res.on('error',()=>resolve(null));
   });
   req.on('timeout',()=>req.destroy());req.on('error',()=>resolve(null));req.end();
  });
 }catch{return null}
}
/** Player photos are not files: only the Worker reads the archive. */
async function readArchivedPortrait(playerId){
 const target=process.env.FC_ADMIN_API_TARGET?.replace(/\/$/,'');
 if(process.env.FC_ADMIN_API_POOL==='dev-preview')return target?readSharedPublicPortrait(target,playerId):null;
 if(target!=='http://127.0.0.1:8787')return null;
 return new Promise(resolve=>{
  const req=httpRequest({hostname:'127.0.0.1',port:8787,path:'/api/players/'+playerId+'/portrait.webp',method:'GET',timeout:15000,
   headers:{host:'app.localhost:2000'}},res=>{
   let size=0;const chunks=[];
   res.on('data',part=>{size+=part.length;if(size>PORTRAIT_MAX_BYTES)req.destroy(Error('portrait too large'));else chunks.push(part);});
   res.on('end',()=>resolve(res.statusCode===200&&res.complete&&res.headers['content-type']==='image/webp'?Buffer.concat(chunks):null));
   res.on('error',()=>resolve(null));
  });
  req.on('timeout',()=>req.destroy());req.on('error',()=>resolve(null));req.end();
 });
}
// The Match Engine has no protected API of its own, so its page asks the local Worker for the
// same Admin session the other tools need. Only a server started without a Worker has no accounts.
async function matchEngineAccess(req){
 const target=process.env.FC_ADMIN_API_TARGET;
 if(!target)return null;
 let url;try{url=new URL(target)}catch{return 'unavailable'}
 if(url.protocol!=='http:'||!isLoopback(url.hostname.replace(/^\[|\]$/g,'')))return 'unavailable';
 return new Promise(resolve=>{
  const check=httpRequest({hostname:url.hostname.replace(/^\[|\]$/g,''),port:url.port,path:'/api/admin/session',method:'GET',timeout:15000,
   headers:{host:req.headers.host,accept:'application/json',...(req.headers.cookie?{cookie:req.headers.cookie}:{})}},res=>{
   res.resume();
   resolve(res.statusCode===200?null:res.statusCode===401?'signIn':res.statusCode===403?'denied':'unavailable');
  });
  check.on('timeout',()=>check.destroy());check.on('error',()=>resolve('unavailable'));check.end();
 });
}
// The same fixed local Worker and external host as the protected roster proxy.
async function readDebugSimulationRoster(){
 if(process.env.FC_ADMIN_API_POOL==='dev-preview'||process.env.FC_ADMIN_API_TARGET?.replace(/\/$/,'')!=='http://127.0.0.1:8787')throw Error('DEV database Worker unavailable');
 return new Promise((resolve,reject)=>{
  const req=httpRequest({hostname:'127.0.0.1',port:8787,path:'/api/dev/match-players',method:'GET',timeout:30000,
   headers:{host:'app.localhost:2000','X-FC-DEV-Simulation-Roster':'1'}},res=>{
   let size=0;const chunks=[];
   res.on('data',part=>{size+=part.length;if(size>4*1024*1024)req.destroy(Error('DEV roster too large'));else chunks.push(part);});
   res.on('end',()=>{try{if(res.statusCode!==200||!res.complete)throw Error('DEV roster unavailable');resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch(error){reject(error);}});
   res.on('error',reject);
  });
  req.on('timeout',()=>req.destroy(Error('DEV roster timeout')));req.on('error',reject);req.end();
 });
}
// Exported to test the server without opening a production or LAN socket.
export function createPreviewServer({ root = ROOT, subdomains = false, devPreview = true,
  readInitialWorld = readPublicWorldForFirstPaint, sharedBackend = process.env.FC_ADMIN_API_POOL==='dev-preview', fixtureDatasetForTests = false, readPortrait = readArchivedPortrait, lanHost = null } = {}) {
  const kitPreview=devPreview;
  devPreview=devPreview&&!sharedBackend;
  return createServer(async (req, res) => {
    try {
      const remote = req.socket.remoteAddress;
      if (!isLoopback(remote) && !(!subdomains && LAN_ENABLED && isPrivateIPv4(remote))) return reject(res, 403);
      if (!allowedHost(req.headers.host, subdomains, lanHost)) return reject(res, 403);
      if (await proxyAdminApi(req,res,{lanEnabled:!subdomains&&(LAN_ENABLED||!!lanHost),...(lanHost?{lanHosts:[lanHost]}:{})})) return;
      if (req.method !== "GET" && req.method !== "HEAD") return reject(res, 405);
      const raw = req.url?.split("?")[0] ?? "";
      if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("%") ||
          raw.includes("\\") || raw.includes("\0") || /\/\.{1,2}(?:\/|$)/.test(raw)) {
        return reject(res, 403);
      }
      // A standalone loopback preview has no Worker for these exact reads.
      // A bodyless 404 lets clients that do not consume error bodies release
      // the connection without changing authorization or inventing world data.
      if(devPreview&&subdomains&&!process.env.FC_ADMIN_API_TARGET&&req.headers.host==="app.localhost:2000"&&
          req.url===raw&&["/api/world","/api/account/permissions","/api/admin/session"].includes(raw)){
        res.writeHead(404,{"Content-Length":"0","Cache-Control":"no-store",
          "X-Content-Type-Options":"nosniff","X-FC-DEV-Worker-Unavailable":"1"});
        res.end();return;
      }
      // Reserved development routes resolve only through explicit canonical mappings.
      // Unknown namespaces and unlisted paths must never reach document fallback.
      if(/^\/__[a-z][a-z0-9]*_(?:dev|match_engine|kit_editor|photo_review)__(?:\/|$)/.test(raw)&&!Object.hasOwn(VIRTUAL,raw)&&!Object.hasOwn(LOCAL_TOOLS,raw))return reject(res,404);
      const kitLink = /^\/dev\/kit-editor\/(br|de|eng|es|fr|it|nl|pt)\/([1-9]|[1-3][0-9]|40)$/.test(raw);
      if (raw.startsWith('/dev/kit-editor/') && !kitLink) return reject(res,404);
      const toolRoute = kitLink ? '/dev/kit-editor' : raw;
      const labFile = Object.hasOwn(LOCAL_TOOLS,toolRoute)?LOCAL_TOOLS[toolRoute]:undefined, adminTool = Object.hasOwn(KIT_EDITOR,toolRoute)||Object.hasOwn(PHOTO_REVIEW,toolRoute);
      if (labFile) {
        // Kit Editor and Photo Review also support the loopback shared Preview bridge. Match Engine needs the local Worker.
        if (!(adminTool ? kitPreview : devPreview) ||
            !allowsLocalTools({subdomains,remote,host:req.headers.host,lanHost})) return reject(res, 404);
        const refused = raw === '/dev/match-engine' ? await matchEngineAccess(req) : null;
        let bytes = await safeFile(root, labFile);
        if (raw === '/dev/match-engine') {
          const canonicalDashboard = await safeFile(root, 'dashboard/index.html');
          const lab = refused ? renderMatchEngineGate(bytes.toString('utf8'), refused) : bytes.toString('utf8');
          // LAN serves site and app from one address, so its links stay relative.
          bytes = Buffer.from(renderMatchEngineLab(lab, canonicalDashboard.toString('utf8'), subdomains ? undefined : '').replace('</head>','<script src="/__fc_dev__/navigation-preview.js"></script></head>'), 'utf8');
        }
        if (Object.hasOwn(ADMIN_TOOL_PAGES,toolRoute))
          bytes = Buffer.from(rewriteLocalAppShellLinks(Buffer.from(ADMIN_TOOL_PAGES[toolRoute](bytes.toString('utf8'),devPreview)), subdomains)
            .toString('utf8').replace('</head>',devPreview?'<script src="/__fc_dev__/navigation-preview.js"></script></head>':'</head>'), 'utf8');
        if (raw === '/__fc_match_engine__/sidebar-first-paint.js')
          bytes = Buffer.from(labFirstPaintBootstrap(bytes.toString('utf8')), 'utf8');
        const type = TYPES[extname(labFile)];
        if (!type) return reject(res, 404);
        res.writeHead(refused ? {signIn:401,denied:403,unavailable:503}[refused] : 200, {
          'Content-Type': type,
          'Cache-Control': 'private, no-store',
          'X-Robots-Tag': 'noindex, nofollow',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          // The canonical Admin shell carries inline first-paint scripts; the tools add a module worker and PNG export.
          'Content-Security-Policy': adminTool
            ? "default-src 'none'; script-src 'self' 'unsafe-inline'" + (raw === '/dev/photo-review' ? " 'wasm-unsafe-eval'" : '') + "; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'"
            : "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'"
        });
        res.end(req.method === 'HEAD' ? undefined : bytes);
        return;
      }
      // Unlisted LAB assets must never reach public/document fallbacks.
      if(/^\/__fc_(?:match_engine|kit_editor|photo_review)__(?:\/|$)/.test(raw))return reject(res,404);
      // Club aliases share ROUTE-02 validation; only Fixtures accepts matchday, while Records retains season.
      const clubPath=raw.replace(/\/index\.html$/,"");
      const trainingRoute=parseRoute(clubPath);
      if(trainingRoute?.kind==='club-training'&&raw!==trainingRoute.canonical){
        const query=req.url.includes('?')?req.url.slice(req.url.indexOf('?')):'';
        res.writeHead(308,{Location:trainingRoute.canonical+query,'Cache-Control':'private, no-store'});res.end();return;
      }
      const clubRoute=resolveSubpage(clubPath);
      if(clubRoute?.kind==="club"){
        const params=new URL(req.url,"http://localhost").searchParams;
        const base=clubPath===clubRoute.base||clubPath===clubRoute.base+"/";
        const legacyView=params.get("view");
        const view=base&&(legacyView==="stats"||clubViews.includes(legacyView))
          ?(legacyView==="stats"?"records":legacyView):clubRoute.view;
        if(base||view!=="roster")params.delete("view");
        if(view==="overview"||view==="history"){params.delete("season");params.delete("matchday");}
        if(view==="records"){params.delete("matchday");params.delete("competition");
          if(!["season","verified"].includes(params.get("scope")))params.delete("scope");}
        const target=clubRoute.base+"/"+view+(params.size?"?"+params:"");
        if(req.url!==target){
          res.writeHead(308,{"Location":target,"Cache-Control":"no-store"});res.end();return;
        }
      }
      const parsedDivision=parseRoute(raw);
      const rootDivision=parsedDivision?.kind==="competition"&&raw.replace(/\/$/,"")===parsedDivision.base
        ? [raw,parsedDivision.base.slice("/competitions/".length)] : null;
      if(rootDivision){
        const query=req.url.includes("?")?req.url.slice(req.url.indexOf("?")):"";
        const legacy=new URLSearchParams(query);
        const allowed=new Set(["standings","postseason","fixtures","stats","history","rules","awards","rewards"]);
        const next=allowed.has(legacy.get("view"))?legacy.get("view"):"standings";
        legacy.delete("view");
        if(next==="history"||next==="rules"||next==="rewards")legacy.delete("matchday");
        const suffix=legacy.toString();
        res.writeHead(308,{"Location":buildRoute({kind:"competition",id:rootDivision[1],view:next})+(suffix?"?"+suffix:""),"Cache-Control":"no-store"});res.end();return;
      }
      const parsedView=parseRoute(raw);
      const viewSlash=parsedView?.kind==="competition"&&parsedView.redirect&&raw.endsWith("/")&&raw!==parsedView.base+"/"
        ? parsedView : null;
      if(viewSlash){
        const query=req.url.includes("?")?req.url.slice(req.url.indexOf("?")):"";
        res.writeHead(308,{"Location":viewSlash.canonical+query,"Cache-Control":"no-store"});
        res.end();return;
      }
      if(raw==='/inbox/'||raw==='/inbox/index.html'){
        const query=req.url.includes('?')?req.url.slice(req.url.indexOf('?')):'';
        res.writeHead(308,{Location:'/inbox'+query,'Cache-Control':'private, no-store'});res.end();return;
      }
      if(raw==='/404.html')return respondMissingDocument(req,res,root,raw,{devPreview,kitPreview,sharedBackend,subdomains,lanHost,remote:req.socket.remoteAddress});
      const virtual = VIRTUAL[raw];
      let body, type;
      if (virtual) {
        if(!devPreview)return reject(res,404);
        if(raw==="/__fc_dev__/training-preview.mjs"&&!allowsNavigationPreview({devPreview,subdomains,remote,host:req.headers.host}))return reject(res,404);
        if(raw==="/__fc_dev__/progression-preview.mjs"&&!allowsNavigationPreview({devPreview,subdomains,remote,host:req.headers.host}))return reject(res,404);
        if(raw==="/__fc_dev__/navigation-preview.js"&&!allowsNavigationPreview({devPreview,subdomains,remote,host:req.headers.host}))return reject(res,404);
        if(raw==="/__fc_dev__/dev-progression-history.mjs"){
          if(!allowsNavigationPreview({devPreview,subdomains,remote,host:req.headers.host}))return reject(res,404);
          // Serve only the synthetic projection, never the Node adapter, key or backend modules.
          const {DEBUG_PROGRESSION_HISTORY}=await import("./dev-progression-history.mjs");
          body=Buffer.from("export const DEBUG_PROGRESSION_HISTORY="+JSON.stringify(DEBUG_PROGRESSION_HISTORY)+";\n","utf8");
        }else body = await safeFile(HERE, virtual);
        if(virtual==='dev-standings-preview-data.mjs'){
          if(fixtureDatasetForTests&&isLoopback(remote))body=await embedCanonicalDebugDatasetAsync(body,ROOT);
          else{
          if(!allowsLocalTools({subdomains,remote,host:req.headers.host,lanHost}))return reject(res,404);
          try{body=await embedDatabaseDebugDatasetAsync(body,ROOT,await readDebugSimulationRoster());}
          catch{return reject(res,503);}
          }
        }
        if(raw==="/__fc_dev__/navigation-preview.js"){
          const clubs=JSON.parse((await safeFile(root,"data/clubs.json")).toString("utf8"));
          const {catalog:crests}=clubCrestAssets(root);
          const catalogue=clubs.map(club=>{
            const id=club.countryId+"-"+club.clubId;
            return {id,country:club.countryId,name:club.primaryName,compactName:club.compactName,path:"/clubs/"+club.countryId.toLowerCase()+"/"+club.clubId,crest:crests[id]?"/"+crests[id]:null,primaryColor:club.primaryColor,secondaryColor:club.secondaryColor};
          });
          body=Buffer.concat([Buffer.from("window.fcDevNavigationCatalogue="+JSON.stringify(catalogue)+";\n","utf8"),body]);
        }
        type = TYPES[".mjs"];
      } else {
        const appHost = subdomains && req.headers.host === "app.localhost:2000";
        const file = publicRequestFile(appHost && (raw === "/" || raw === "/index.html") ? "/dashboard" : raw);
        const portraitId=/^assets\/players\/portraits\/([1-9]\d{0,8})\.webp$/.exec(file)?.[1];
        const archived=portraitId?await readPortrait(portraitId):null;
        if (!archived&&!isAllowlistedPublicPath(file,root)) return respondMissingDocument(req,res,root,raw,{devPreview,kitPreview,sharedBackend,subdomains,lanHost,remote:req.socket.remoteAddress});
        body = archived ?? await safeFile(root, file);
        type = TYPES[extname(file)];
        if (!type) return respondMissingDocument(req,res,root,raw,{devPreview,kitPreview,sharedBackend,subdomains,lanHost,remote:req.socket.remoteAddress});
        // Isolated DEV only: loopback or the existing explicit private LAN opt-in.
        // Public/protected artifacts and shared D1 remain unchanged.
        if(file==="players/_shared/index.html"&&allowsNavigationPreview({devPreview,subdomains,remote,host:req.headers.host}))body=Buffer.from(body.toString("utf8").replace("</head>",DEBUG_MODE_BOOTSTRAP+PLAYER_PROGRESSION_DEBUG_BOOTSTRAP+'<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>\n</head>'),"utf8");
        if(devPreview&&file==="clubs/_shared/index.html")body=Buffer.from(body.toString('utf8').replace('</head>',CLUB_SUMMARY_INJECTION+'\n</head>'),'utf8');
        if(devPreview&&file==="history/index.html"){
          // Protected Debug controls and fictional History projection only.
          const scripts=DEBUG_MODE_BOOTSTRAP+DEBUG_SEASON_BOOTSTRAP+
            '<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>';
          body=Buffer.from(body.toString('utf8').replace('</head>',scripts+'\n</head>'),'utf8');
        }
        if(devPreview&&file==="calendar/index.html"){
          // Inject only on the DEV server; never present these fictional days as official time.
          const bootstrap=DEBUG_MODE_BOOTSTRAP+'<script>if(window.fcDebugEnabled===true)window.fcDevCalendarClockSnapshot={source:{kind:"dev",reference:"fictional local DEV calendar"},current:{season:1,day:1}};</script>';
          body=Buffer.from(body.toString("utf8").replace('<script data-calendar-bootstrap>',bootstrap+'<script data-calendar-bootstrap>'),"utf8");
        }
        if (devPreview && (DETAIL.test(raw) || CUP_DETAIL.test(raw) || file === "competitions/index.html" || file === "calendar/index.html")) {
          const html = body.toString("utf8");
          if (html.split("</head>").length !== 2) return reject(res, 500);
          // Resolve the requested DEV season before the browser paints the selector.
          const params = new URL(req.url, "http://localhost").searchParams;
          const requested = params.get("season");
          const season = requested && DEV_SEASONS.includes(Number(requested)) ? requested : defaultDevSeason;
          const seasonHtml = season !== "1"
            ? html.replace('id="app-competition-season-value">1</span>',
                `id="app-competition-season-value">${season}</span>`)
              .replace('id="app-competition-season-option-1" class="language-option" role="option" data-menu-value="1" aria-selected="true"',
                'id="app-competition-season-option-1" class="language-option" role="option" data-menu-value="1" aria-selected="false"')
            : html;
          body = Buffer.from(seasonHtml.replace("</head>", DEBUG_FIRST_PAINT + (file === "calendar/index.html" ? DEBUG_SEASON_BOOTSTRAP : "") + INJECT + "\n</head>"), "utf8");
        }
      }
      if(type===TYPES[".html"])
        body=rewriteLocalAppShellLinks(body,(devPreview||sharedBackend)&&subdomains);
      // Server-render only a *verified* canonical season into the first HTML
      // paint. Links retain their own valid earlier season, future URLs are
      // clamped, and plain /standings starts directly at the public latest.
      if((DETAIL.test(raw)||CUP_DETAIL.test(raw))&&type===TYPES[".html"]&&req.method==='GET'){
        const candidate=await readInitialWorld();
        const world=validPublicWorld(candidate)&&candidate.seasonNumber<=2?candidate:null;
        const param=new URL(req.url,'http://localhost').searchParams.get('season');
        const requested=/^[1-9]\d{0,8}$/.test(param||'')?Number(param):null;
        const current=world?Math.max(1,world.seasonNumber):null;
        const chosen=current===null?(requested===1?1:null):
          requested===null?current:Math.min(requested,current);
        let html=body.toString('utf8');
        if(chosen!==null)html=html.replace(/id="app-competition-season-value">\d+<\/span>/,
          'id="app-competition-season-value">'+chosen+'</span>');
        const head='<style>html:not([data-fc-competition-season-verified="true"]) #app-competition-season-value{visibility:hidden}</style>'+
          (chosen!==null?'<script>window.fcCompetitionInitialSeason='+(current===null?'null':current)+
           ';document.documentElement.dataset.fcCompetitionSeasonVerified="true";</script>':'');
        html=html.replace('</head>',head+'\n</head>');
        // Debug's isolated season comes from its own client-side session. The
        // parser-time script runs directly after the value and before paint.
        if(devPreview){
          const script='<script data-fc-competition-season-first-paint>(function(){'+
            'if(window.fcDebugEnabled!==true||!document.documentElement.dataset.fcDevSeasons)return;'+
            'const v=document.getElementById("app-competition-season-value");if(!v)return;'+
            'const s=new URLSearchParams(location.search).get("season"),'+
            'current=Math.max(1,Number(document.documentElement.dataset.fcDevCurrentSeason)||1),'+
            'requested=/^[1-9]\\d{0,8}$/.test(s||"")?Number(s):null;'+
            'v.textContent=String(requested!==null&&requested<=current?requested:current);'+
            'document.documentElement.dataset.fcCompetitionSeasonVerified="true";'+
            '})();</script>';
          html=html.replace(/(<span id="app-competition-season-value">\d+<\/span>)/,'$1'+script);
        }
        body=Buffer.from(html,'utf8');
      }
      // Match pages use the same static shell, with a protected-only source loader.
      if(devPreview&&['matches/_shared/index.html','matches/index.html'].includes(publicRequestFile(raw)))
        body=Buffer.from(body.toString('utf8').replace('</head>',DEBUG_MODE_BOOTSTRAP+DEBUG_SEASON_BOOTSTRAP+DEBUG_MATCH_BOOTSTRAP+
          '<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>\n</head>'),'utf8');
      if(devPreview&&(['dashboard/index.html','settings/index.html','clubs/index.html','players/index.html','competitions/index.html','transfers/index.html','inbox/index.html','account/index.html','profile/_shared/index.html'].includes(publicRequestFile(raw))||(/^admin\/(?:[^/]+\/)*index\.html$/.test(publicRequestFile(raw)||'')&&publicRequestFile(raw)!=='admin/players/preview/player/index.html')))body=Buffer.from(body.toString('utf8').replace('</head>',DEBUG_MODE_BOOTSTRAP+'<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>\n</head>'),'utf8');
      // The local Training fixture is an isolated browser transport, not a
      // private API override. Public/hosted Preview keep the original shell.
      const privateTraining= parseRoute(raw)?.kind==='club-training'||raw==='/clubs/_training/index.html';
      if(parseRoute(raw)?.kind==='club-training'&&type===TYPES[".html"]&&allowsNavigationPreview({devPreview,subdomains,remote,host:req.headers.host})){
        const html=body.toString("utf8"),entry='<script type="module" src="/assets/training-page.mjs"></script>';
        if(html.split(entry).length!==2)throw Error('Invalid local Training entrypoint');
        body=Buffer.from(html.replace(entry,DEBUG_MODE_BOOTSTRAP+'<script type="module" data-training-local-entry src="/__fc_dev__/training-preview.mjs"></script>'),"utf8");
      }
      // Mark other preview HTML routes before their scripts execute.
      if(devPreview && !privateTraining && type === TYPES[".html"]) body=Buffer.from(body.toString("utf8").replace("</head>",DEBUG_MODE_BOOTSTRAP+'\n</head>'),"utf8");
      // Keep local Development navigation identical to the 404 document.
      if(type===TYPES[".html"]){
        body=insertLocalDevelopmentSidebar(body,kitPreview&&allowsLocalTools({subdomains,remote,host:req.headers.host,lanHost}),devPreview);
        if(!privateTraining)body=insertNavigationPreview(body,allowsNavigationPreview({devPreview,subdomains,remote,host:req.headers.host}));
      }
      res.writeHead(200, {
        "Content-Type": type,
        "Cache-Control": raw === "/favicon.ico" || raw === "/favicon.svg" ? "public, max-age=86400" : "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        ...(parseRoute(raw)?.kind==='club-training'||raw==='/clubs/_training/index.html'?{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}:{})
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      const raw=req.url?.split('?')[0]??'';
      if(isMissingDocumentRequest(req,raw))return respondMissingDocument(req,res,root,raw,{devPreview,kitPreview,sharedBackend,subdomains,lanHost,remote:req.socket.remoteAddress});
      reject(res); // Fail closed: never serve a partial or unchecked artifact.
    }
  });
}

// Non-production Cloudflare DEV Preview builder: returns a read-only Map of
// internal Worker-gated admin tool files, reusing the canonical local tool maps.
export async function buildPreviewAdminAssets(sourceRoot, {
  siteOrigin = 'https://preview.footballconductor.com',
  localRepository = ROOT
} = {}) {
  const files = new Map();
  const lockA = await readFile(join(sourceRoot, 'match-engine/package-lock.json'));
  const lockB = await readFile(join(localRepository, 'match-engine/package-lock.json'));
  if (!lockA.equals(lockB)) throw Error('Pinned match-engine lock differs from requested source');
  const rewritePreviewSiteLinks = html => html
    .replace('class="app-brand" href="/"', `class="app-brand" href="${siteOrigin}/"`)
    .replace('class="fc-shell-link" href="/guide"', `class="fc-shell-link" href="${siteOrigin}/guide"`);
  const dashboardHtml = (await safeFile(sourceRoot, 'dashboard/index.html')).toString('utf8');
  const contractsHtml = (await safeFile(sourceRoot, 'admin/contracts/index.html')).toString('utf8');
  for (const [route, sourceRel] of Object.entries(LOCAL_TOOLS)) {
    if (route === '/dev/match-engine') {
      const labHtml = (await safeFile(sourceRoot, sourceRel)).toString('utf8');
      const rendered = renderMatchEngineLab(labHtml, dashboardHtml, siteOrigin)
        .replace('</head>', '<script src="/__fc_dev__/navigation-preview.js"></script></head>');
      files.set('dev/match-engine/index.html', Buffer.from(rendered, 'utf8'));
      continue;
    }
    if (Object.hasOwn(ADMIN_TOOL_PAGES, route)) {
      const rendered = rewritePreviewSiteLinks(ADMIN_TOOL_PAGES[route](contractsHtml, true))
        .replace('</head>', '<script src="/__fc_dev__/navigation-preview.js"></script></head>');
      files.set(route.slice(1) + '/index.html', Buffer.from(rendered, 'utf8'));
      continue;
    }
    let bytes = route === '/__fc_match_engine__/rapier.es.js'
      ? await safeFile(localRepository, sourceRel)
      : await safeFile(sourceRoot, sourceRel);
    if (route === '/__fc_match_engine__/sidebar-first-paint.js')
      bytes = Buffer.from(labFirstPaintBootstrap(bytes.toString('utf8')), 'utf8');
    files.set(route.slice(1), bytes);
  }
  const sourceTools = join(sourceRoot, 'tools');
  for (const [route, virtual] of Object.entries(VIRTUAL)) {
    let bytes;
    if (route === '/__fc_dev__/standings-data.mjs') {
      bytes = Buffer.from('export * from "./dev-standings-preview-data.mjs";\n', 'utf8');
    } else if (route === '/__fc_dev__/dev-standings-preview-data.mjs') {
      bytes = await embedCanonicalDebugDatasetAsync(await safeFile(sourceTools, virtual), sourceRoot);
    } else if (route === '/__fc_dev__/dev-progression-history.mjs') {
      const { DEBUG_PROGRESSION_HISTORY } = await import(pathToFileURL(join(sourceTools, 'dev-progression-history.mjs')).href);
      bytes = Buffer.from('export const DEBUG_PROGRESSION_HISTORY=' + JSON.stringify(DEBUG_PROGRESSION_HISTORY) + ';\n', 'utf8');
    } else if (route === '/__fc_dev__/navigation-preview.js') {
      const clubs = JSON.parse((await safeFile(sourceRoot, 'data/clubs.json')).toString('utf8'));
      const { catalog: crests } = clubCrestAssets(sourceRoot);
      const catalogue = clubs.map(club => {
        const id = club.countryId + '-' + club.clubId;
        return { id, country: club.countryId, name: club.primaryName, compactName: club.compactName, path: '/clubs/' + club.countryId.toLowerCase() + '/' + club.clubId, crest: crests[id] ? '/' + crests[id] : null, primaryColor: club.primaryColor, secondaryColor: club.secondaryColor };
      });
      bytes = Buffer.concat([Buffer.from('window.fcDevNavigationCatalogue=' + JSON.stringify(catalogue) + ';\n', 'utf8'), await safeFile(sourceTools, virtual)]);
    } else {
      bytes = await safeFile(sourceTools, virtual);
    }
    files.set(route.slice(1), bytes);
  }
  return files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) throw Error("DEV preview server accepts no CLI flags");
  createPreviewServer({ subdomains: !LAN_ENABLED }).listen(PORT, HOST, () => {
    const addresses = LAN_ENABLED
      ? Object.values(networkInterfaces()).flatMap(items => items || [])
        .filter(item => item.family === "IPv4" && !item.internal && isPrivateIPv4(item.address))
        .map(item => "http://" + item.address + ":" + PORT + "/competitions/it-1")
      : ["http://app.localhost:" + PORT + "/competitions/it-1"];
    process.stdout.write("Standings DEV preview (" + (LAN_ENABLED ? "LAN opt-in" : "local subdomains") + "):" + String.fromCharCode(10) +
      addresses.join(String.fromCharCode(10)) + String.fromCharCode(10));
  });
}
