// Protected Debug is a separate, immutable artifact contract. It is never public.
import {createHash} from "node:crypto";
import {existsSync,lstatSync,realpathSync,readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {join,resolve,dirname,sep} from "node:path";
import {repositoryRoot,planPublicFiles,listFiles} from "./publication-guard.mjs";
import {embedCanonicalDebugDataset} from "./dev-match-dataset-build.mjs";

export const ARTIFACT_CONTRACTS=Object.freeze(["public","protected_debug"]);
export const DEBUG_MODE_BOOTSTRAP='<script>'+'window.fcDevPreviewMode=true;try{window.fcDebugEnabled=sessionStorage.getItem("football-conductor:debug-enabled")==="on"}catch{window.fcDebugEnabled=false}</script>';
export const DEBUG_SEASONS=Object.freeze([1,2,3,4,5,6]); // Fictional Preview only, never official competition history.
export const DEBUG_SEASON_BOOTSTRAP='<script>'+'document.documentElement.dataset.fcDevDefaultSeason="1";document.documentElement.dataset.fcDevSeasons="'+DEBUG_SEASONS.join(",")+'";(()=>{let season=1,enabled=false;try{enabled=sessionStorage.getItem("football-conductor:debug-enabled")==="on";const raw=sessionStorage.getItem("football-conductor:standings-dev-season"),value=raw===null||raw.trim()===""?NaN:Number(raw);if(Number.isInteger(value)&&value>=0&&value<=6)season=value}catch{}document.documentElement.dataset.fcDevCurrentSeason=String(season);document.documentElement.dataset.fcHistoryStatic=String(season===0&&enabled);try{if(enabled){const read=(key,min,max,fallback)=>{const raw=sessionStorage.getItem(key),n=raw===null||raw.trim()===""?NaN:Number(raw);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback};window.fcFixturesInitialProgress={currentSeason:season,day:read("football-conductor:calendar-dev-world-day",1,56,null),matchdays:read("football-conductor:standings-dev-matchdays",0,33,0)}}}catch{}})()</script>';
// Loader is installed only by protected HTML; the public match pages have no Debug data URL.
export const DEBUG_MATCH_BOOTSTRAP='<script>'+ 
 'if(window.fcDebugEnabled===true)document.documentElement.dataset.fcDebugMatch="true";'+
 'window.fcDevMatchLoader=()=>import("/__fc_dev__/dev-standings-preview-data.mjs");</script>';
// Only reserved synthetic player routes initialize the protected source.
export const DEBUG_PLAYER_BOOTSTRAP='<script>(()=>{'+
 'const id=Number(/^\\/players\\/([1-9][0-9]*)\\/?$/.exec(location.pathname)?.[1]);'+
 'if(!Number.isSafeInteger(id)||id<1000000000000||id>=1000000003520)return;'+
 'window.fcDevPreviewMode=true;try{window.fcDebugEnabled=sessionStorage.getItem("football-conductor:debug-enabled")==="on"}catch{window.fcDebugEnabled=false}'+
 'window.fcDevMatchLoader=()=>import("/__fc_dev__/dev-standings-preview-data.mjs");'+
 '})()</script>';
const MANIFEST="__fc_dev__/artifact-manifest.json";
// Injected only into DEV responses/artifacts, before the body can paint.
export const DEBUG_FIRST_PAINT="<style>html[data-fc-debug-pending=\"true\"] .app-world-standings{visibility:hidden}</style><script>"+"(()=>{let timer;const release=()=>{delete document.documentElement.dataset.fcDebugPending;clearTimeout(timer)};window.fcDebugFirstPaintRelease=release;try{if(sessionStorage.getItem('football-conductor:debug-enabled')==='on'&&/^\\/competitions\\/(?:it|eng|es|de|fr|pt|nl|br)-[12](?:\\/(?:index\\.html)?)?$/.test(location.pathname)){document.documentElement.dataset.fcDebugPending=\"true\";timer=setTimeout(release,10000)}}catch{release()}})();</script>";
export const CLUB_SUMMARY_INJECTION=DEBUG_MODE_BOOTSTRAP+'<script type="module" src="/__fc_dev__/debug-settings.mjs"></script><script type="module" data-fc-dev-club-summary src="/__fc_dev__/stats-client.mjs"></script>';
const INJECTION=DEBUG_MODE_BOOTSTRAP+'<script type="module" src="/__fc_dev__/debug-settings.mjs"></script><script type="module" src="/__fc_dev__/stats-client.mjs"></script>';
const DEBUG_ASSETS=Object.freeze([
 ["__fc_dev__/debug-settings.mjs","tools/dev-debug-settings.mjs"],
 ["__fc_dev__/standings-client.mjs","tools/dev-standings-preview-client.mjs"],
 ["__fc_dev__/debug-widget.mjs","tools/dev-debug-widget.mjs"],
  ["__fc_dev__/dev-world-clock.mjs","tools/dev-world-clock.mjs"],
 ["__fc_dev__/standings-data.mjs","tools/dev-standings-preview-data.mjs"],
 ["__fc_dev__/dev-standings-preview-data.mjs","tools/dev-standings-preview-data.mjs"],
 ["__fc_dev__/stats-client.mjs","tools/dev-competition-stats-client.mjs"],
 ["__fc_dev__/stats-data.mjs","tools/dev-competition-stats-data.mjs"]
]);

export function assertArtifactContract(contract) {
 if(!ARTIFACT_CONTRACTS.includes(contract))throw Error("Unrecognized artifact contract");
 return contract;
}

function safeDebugBytes(root,path) {
 const base=realpathSync(root);
 let file=base;
 try {
  for(const segment of path.split("/")){
   if(!segment||segment==="."||segment==="..")throw Error("Unsafe debug path");
   file=join(file,segment);
   if(lstatSync(file).isSymbolicLink())throw Error("Debug symlink forbidden: "+path);
  }
  if(!lstatSync(file).isFile()||!realpathSync(file).startsWith(base+sep))
   throw Error("Unsafe debug source: "+path);
  return readFileSync(file);
 }catch(error){
  throw Error("Missing or unsafe protected Debug source: "+path,{cause:error});
 }
}

function debugHtml(bytes,path) {
 // The protected player shell initializes Debug only on the reserved
 // synthetic player namespace. Ordinary and Admin identities remain authoritative.
 // Training remains an authenticated, non-simulated surface.
 if(path==='admin/players/preview/player/index.html'||path==='clubs/_training/index.html')return bytes;
 if(path==='players/_shared/index.html'){
  const html=bytes.toString('utf8');
  if(html.split('</head>').length!==2||/\/__f[ac]_dev__\//.test(html))throw Error('Unsafe protected player HTML');
  return Buffer.from(html.replace('</head>',DEBUG_PLAYER_BOOTSTRAP+'\n</head>'),'utf8');
 }
 if(path==='clubs/_shared/index.html'){
  const html=bytes.toString('utf8');
  if(html.split('</head>').length!==2||/\/__f[ac]_dev__\//.test(html))throw Error('Unsafe protected club HTML');
  return Buffer.from(html.replace('</head>',CLUB_SUMMARY_INJECTION+'\n</head>'),'utf8');
 }
 if(path==='matches/_shared/index.html'||path==='matches/index.html'){
  const html=bytes.toString('utf8');
  if(html.split('</head>').length!==2||/\/__f[ac]_dev__\//.test(html))throw Error('Unsafe protected match HTML');
  return Buffer.from(html.replace('</head>',DEBUG_MODE_BOOTSTRAP+DEBUG_SEASON_BOOTSTRAP+DEBUG_MATCH_BOOTSTRAP+
   '<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>\n</head>'),'utf8');
 }
 if(!/^(?:dashboard|calendar|settings|admin|competitions|clubs|players|history)\//.test(path)||!path.endsWith("/index.html"))return bytes;
 let html=bytes.toString("utf8");
 if(html.split("</head>").length!==2||/\/__f[ac]_dev__\//.test(html))
  throw Error("Unsafe protected Debug HTML: "+path);
 const detail=/^competitions\/(?:(?:it|eng|es|de|fr|pt|nl|br)-[12]|int-1|int-2)\/index\.html$/.test(path);
 const calendarClock=path==="calendar/index.html"?DEBUG_MODE_BOOTSTRAP+'<script>if(window.fcDebugEnabled===true)window.fcDevCalendarClockSnapshot={source:{kind:"dev",reference:"fictional protected Debug calendar"},current:{season:1,day:1}};</script>':"";
 if(calendarClock)html=html.replace('<script data-calendar-bootstrap>',calendarClock+'<script data-calendar-bootstrap>');
 const injection=path==="history/index.html"
  ? DEBUG_MODE_BOOTSTRAP+'<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>'
  : path==="players/index.html"
  ? DEBUG_MODE_BOOTSTRAP+'<script type="module" src="/__fc_dev__/debug-settings.mjs"></script>'
  : INJECTION;
 return Buffer.from(html.replace("</head>",
  DEBUG_FIRST_PAINT+(detail||path==="competitions/index.html"||path==="calendar/index.html"||path==="history/index.html"?DEBUG_SEASON_BOOTSTRAP:"")+injection+"\n</head>"),"utf8");
}

function expectedBytes(sourceRoot,debugRoot) {
 const publicFiles=planPublicFiles(sourceRoot);
 const result=new Map();
 let injected=0;
 for(const path of publicFiles){
  const original=readFileSync(join(sourceRoot,path));
  const bytes=debugHtml(original,path);
  if(bytes!==original)injected++;
  result.set(path,bytes);
 }
 if(injected<1)throw Error("No app pages available for protected Debug injection");
 for(const [destination,source] of DEBUG_ASSETS){
  if(result.has(destination))throw Error("Debug path collides with public artifact");
  let bytes=safeDebugBytes(debugRoot,source);
  if(source==='tools/dev-standings-preview-data.mjs')bytes=embedCanonicalDebugDataset(bytes,sourceRoot);
  if(source==='tools/dev-standings-preview-client.mjs'){
   // Bundle only this dependency into the existing protected client. The independent
   // download verifier's exact module allowlist stays unchanged; public bytes never use it.
   const config=safeDebugBytes(debugRoot,'tools/dev-debug-config.mjs').toString('utf8');
   bytes=Buffer.from(bytes.toString('utf8').replace('import { DEBUG_CONTROL_LIMITS } from "./dev-debug-config.mjs";',
    ()=>config.replace(/export const DEBUG_CONTROL_LIMITS\s*=/,'const DEBUG_CONTROL_LIMITS=')));
  }
  result.set(destination,bytes);
 }
 const files=[...result.keys()].sort().map(path=>({
  path,sha256:createHash("sha256").update(result.get(path)).digest("hex")
 }));
 result.set(MANIFEST,Buffer.from(JSON.stringify({
  schemaVersion:1,contract:"protected_debug",files
 })+"\n","utf8"));
 return result;
}

export function planProtectedDebugFiles(sourceRoot=repositoryRoot,{debugRoot=sourceRoot}={}) {
 return [...expectedBytes(sourceRoot,debugRoot).keys()].sort();
}

export function assertProtectedDebugArtifact(destination,{sourceRoot=repositoryRoot,debugRoot=sourceRoot}={}) {
 if(resolve(destination)===resolve(sourceRoot)||resolve(destination)===resolve(debugRoot))
  throw Error("Repository or Debug root cannot be a protected artifact");
 if(!existsSync(destination))throw Error("Protected Debug artifact missing");
 const expected=expectedBytes(sourceRoot,debugRoot);
 const actual=listFiles(destination);
 const planned=[...expected.keys()].sort();
 for(const path of actual)
  if(!expected.has(path))throw Error("Not allowlisted in protected Debug artifact: "+path);
 if(actual.length!==planned.length||actual.some((path,index)=>path!==planned[index]))
  throw Error("Protected Debug artifact does not match exact manifest");
 for(const path of planned)
  if(!readFileSync(join(destination,path)).equals(expected.get(path)))
   throw Error("Protected Debug artifact source mismatch: "+path);
 return actual;
}

export function stageProtectedDebugArtifact(sourceRoot,destination,{debugRoot=sourceRoot}={}) {
 if(resolve(destination)===resolve(sourceRoot)||resolve(destination)===resolve(debugRoot))
  throw Error("Repository or Debug root cannot be a protected artifact");
 if(existsSync(destination))throw Error("Refusing to overwrite protected Debug artifact");
 // Resolve all inputs and generate the manifest before writing any output.
 const expected=expectedBytes(sourceRoot,debugRoot);
 for(const [path,bytes] of expected){
  const target=join(destination,path);
  mkdirSync(dirname(target),{recursive:true});
  writeFileSync(target,bytes);
 }
 return assertProtectedDebugArtifact(destination,{sourceRoot,debugRoot});
}
