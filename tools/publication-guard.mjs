// Fail-closed allowlist for future static publication artifacts.
// Do not use the repository root as a public document root.
import {resolveSubpage} from "../assets/subpage-routes.mjs";
import {isDeepStrictEqual} from "node:util";
import {readdirSync,lstatSync,readFileSync,existsSync,mkdirSync,copyFileSync} from "node:fs";
import {join,resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {validateDivisionAssets} from "./validate-division-assets.mjs";
import {clubCrestAssets} from "./club-crest-assets.mjs";
import competitionModel from "../assets/competition-model.js";
import {SPONSOR_CATALOG} from "../assets/sponsor-catalog.mjs";

export const repositoryRoot=fileURLToPath(new URL("../",import.meta.url));
const required=["assets/sponsor-catalog.mjs",...SPONSOR_CATALOG.map(sponsor=>sponsor.src.slice(1)),"clubs/_training/index.html","assets/training-page.mjs","assets/training-group-model.mjs","assets/training-page.css","inbox/index.html","assets/inbox-page.css","assets/inbox-page.mjs","404.html","assets/admin-permissions-cache.js","assets/public-user-profile.js","assets/profile-navigation.js","assets/role-navigation.js","assets/account-ui.js","assets/account.css","data/country-codes.json","profile/_shared/index.html","account/index.html","account/login/index.html","account/recover/index.html","account/register/index.html","account/verify-email/index.html","assets/account-login.js","assets/local-dev-inbox-link.js","assets/account-onboarding.js","assets/account-recovery.js","assets/account-settings.js","assets/account-verification.js",
 "assets/competition-rewards.mjs","assets/cc-denomination.mjs","assets/cc-amount-format.mjs","assets/reward-cc-presentation.mjs","assets/rewards-ui.mjs","assets/competition-rewards.css","assets/competition-stats.js","assets/dashboard-overview.mjs","assets/persistent-navigation.mjs","assets/competition-first-paint.mjs","assets/competition-detail-dependencies.mjs","assets/dashboard-overview.css","assets/matches-directory.mjs","assets/matches-directory-words.mjs","assets/matches-directory-validation.mjs","assets/matches-directory.css","assets/players-directory.js","assets/players/free-agent.svg","assets/market-value-format.js","assets/transfers-page.mjs","assets/transfers-page.css","assets/transfers-discovery.mjs","assets/player-detail.js","assets/player-view-tabs.mjs","assets/player-detail.css","assets/player-stats.mjs","assets/player-history.mjs","assets/player-matches.mjs","assets/player-progression-model.mjs","assets/player-progression-read.mjs","assets/player-progression-view.mjs","assets/player-progression-host.mjs","assets/player-progression.css","assets/match-detail.js","assets/match-detail.css","assets/match-scoreboard-themes.mjs","assets/public-image-urls.mjs","assets/match-references.mjs","assets/match-public-context.mjs","assets/players-nationality-tooltip.js","assets/players-mobile.js","assets/admin-players-preview.js","assets/admin-contracts.js","assets/admin-inspection.js","assets/admin-inspection.css","assets/admin-monitoring.js","assets/admin-monitoring.css","assets/admin-matches.mjs","assets/admin-matches.css","assets/admin-audit.js","assets/admin-audit.css",
 "clubs/_shared/index.html","clubs/_shared/manifest.json","clubs/_shared/identity.json","assets/club-page.js","assets/club-kits.mjs","assets/kit-garment.mjs","assets/kit-images.mjs","assets/kit-worker.mjs","assets/club-first-paint.mjs","assets/club-model.js","assets/club-records.js","assets/club-page.css","assets/club-season-source.mjs","assets/club-history-source.mjs","assets/club-public-read-cache.mjs","assets/club-fixtures.js","assets/club-fixtures-source.mjs","assets/published-match-links.mjs","assets/club-fixtures-controller.mjs","assets/club-competition-catalogue.mjs",
 "index.html","guide/index.html","dashboard/index.html","players/index.html","players/_shared/index.html","transfers/index.html","matches/_shared/index.html","matches/index.html",
 "calendar/index.html","admin/index.html","admin/calendar/index.html","admin/players/index.html","admin/contracts/index.html","admin/licenses/index.html","admin/rewards/index.html","admin/economy/index.html","admin/reset/index.html","admin/monitoring/index.html","admin/matches/index.html","admin/audit/index.html","admin/players/preview/index.html","admin/players/preview/player/index.html","settings/index.html","competitions/index.html","history/index.html",
 "competitions/_shared/index.html","competitions/_shared/manifest.json","competitions/_shared/compact.json",
 "assets/competition-coefficient-views.mjs","assets/sporting-coefficients.mjs","assets/competition-rules.js","assets/competition-rules-view.js","assets/international-cups.js","assets/club-crests.js","assets/competition-model.js","assets/competition-history.js","assets/competition-page.js","assets/standings-subviews.mjs","assets/standings-loading.js","assets/competition-tabs.js","assets/competition-fixtures.js","assets/theme.js",
 "data/divisions.json","assets/world-calendar-model.js","assets/world-clock-adapter.js","assets/world-calendar.js"
];
const divisions=["it","eng","es","de","fr","pt","nl","br"]
 .flatMap(country=>[1,2].map(tier=>"competitions/"+country+"-"+tier+"/index.html"));
const rootFiles=new Set(["clubs/_training/index.html","inbox/index.html","404.html","data/country-codes.json","profile/_shared/index.html","account/index.html","account/login/index.html","account/recover/index.html","account/register/index.html","account/verify-email/index.html","competitions/int-1/index.html","competitions/int-2/index.html","clubs/index.html","clubs/_shared/index.html","clubs/_shared/manifest.json","clubs/_shared/identity.json","index.html","favicon.ico","favicon.svg","guide/index.html",
 "dashboard/index.html","players/index.html","players/_shared/index.html","transfers/index.html","matches/_shared/index.html","matches/index.html","admin/index.html","admin/calendar/index.html","admin/players/index.html","admin/contracts/index.html","admin/licenses/index.html","admin/rewards/index.html","admin/economy/index.html","admin/reset/index.html","admin/monitoring/index.html","admin/matches/index.html","admin/audit/index.html","admin/players/preview/index.html","admin/players/preview/player/index.html","calendar/index.html",
 "settings/index.html","competitions/index.html","history/index.html",
 "competitions/_shared/index.html","competitions/_shared/manifest.json","competitions/_shared/compact.json",
 "data/divisions.json"]);
const runtimeAssets=new Set(["sponsor-catalog.mjs","club-kits.mjs","kit-garment.mjs","kit-images.mjs","kit-worker.mjs","training-page.mjs","training-group-model.mjs","training-page.css","players/free-agent.svg","inbox-page.css","inbox-page.mjs","role-navigation.js","public-user-profile.js","profile-navigation.js","account-ui.js","account.css","account-login.js","local-dev-inbox-link.js","account-onboarding.js","account-recovery.js","account-settings.js","account-verification.js","authoritative-calendar.mjs","authoritative-history.mjs","authoritative-season.mjs","admin-support.mjs","admin-support.css","admin-settings.js","admin-settings.css","admin-permissions-cache.js","admin-players.js","admin-player-replay.js","admin-birthplace-catalog.js","admin-contracts.js","admin-inspection.js","admin-inspection.css","admin-monitoring.js","admin-monitoring.css","admin-matches.mjs","admin-matches.css","admin-audit.js","admin-audit.css","admin-licenses.js","admin-licenses.css","admin-players-preview.js","player-detail.js","player-view-tabs.mjs","player-detail.css","player-stats.mjs","player-history.mjs","player-matches.mjs","player-progression-model.mjs","player-progression-read.mjs","player-progression-view.mjs","player-progression-host.mjs","player-progression.css","match-detail.js","match-detail.css","match-scoreboard-themes.mjs","public-image-urls.mjs","match-references.mjs","match-public-context.mjs","players-nationality-tooltip.js","provider-selectors.mjs","provider-selectors-bootstrap.mjs","routes-registry.js","world-calendar-model.js","world-clock-adapter.js","world-calendar.js","calendar-simplified.js","club-page.js","club-first-paint.mjs","club-model.js","club-records.js","club-page.css","club-season-source.mjs","club-history-source.mjs","club-public-read-cache.mjs","club-fixtures.js","club-fixtures-source.mjs","published-match-links.mjs","club-fixtures-controller.mjs","club-competition-catalogue.mjs","landing.js","landing.css","guide.css","app.js","app.css",
 "world-history.js","world-history.css","app-search.js","dashboard-overview.mjs","persistent-navigation.mjs","competition-first-paint.mjs","competition-detail-dependencies.mjs","dashboard-overview.css","matches-directory.mjs","matches-directory-words.mjs","matches-directory-validation.mjs","matches-directory.css","players-directory.js","market-value-format.js","players-mobile.js","transfers-page.mjs","transfers-page.css","transfers-discovery.mjs","competition-stats.js","competition-coefficient-views.mjs","sporting-coefficients.mjs","competition-rules.js","competition-rules-view.js","international-cups.js","sidebar-evolution.js","sidebar-evolution.css","clubs-directory.js","clubs-directory.css","club-crests.js","competition-model.js","competition-history.js","competition-page.js","standings-subviews.mjs","standings-loading.js","competition-tabs.js","competition-fixtures.js","competition-awards.js","competition-awards.css","competition-rewards.mjs","cc-denomination.mjs","cc-amount-format.mjs","reward-cc-presentation.mjs","rewards-ui.mjs","competition-rewards.css","theme.js",
]);

export function isAllowlistedPublicPath(path,sourceRoot=repositoryRoot) {
 if(path.startsWith("clubs/_profiles/"))
  return /^clubs\/_profiles\/(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)\.json$/.test(path);
 if(["assets/kit-manufacturers/aurex.svg","assets/kit-manufacturers/veldor.svg","assets/kit-manufacturers/cortan.svg","assets/kit-manufacturers/neravo.svg","assets/kit-manufacturers/veldor.png","assets/kit-manufacturers/cortan.png","assets/kit-manufacturers/neravo.png"].includes(path))return true;
 if(path.startsWith("assets/clubs/"))return clubCrestAssets(sourceRoot).paths.has(path);
 if(path.startsWith("assets/competitions/"))return validateDivisionAssets(sourceRoot).paths.has(path);
 if(rootFiles.has(path)||divisions.includes(path))return true;
 if(path.startsWith("assets/brand/"))
  return /^assets\/brand\/[a-z0-9-]+\.(?:svg|png)$/.test(path);
 // Player photos live in the private archive: a file here is never public.
 if(path.startsWith("assets/players/portraits/"))return false;
 if(path.startsWith("assets/flags/"))
  return path==="assets/flags/LICENSE"||/^assets\/flags\/[a-z0-9-]+\.svg$/.test(path);
 if(path.startsWith("assets/"))
  return runtimeAssets.has(path.slice("assets/".length));
 return false;
}
export function listFiles(root,relative="") {
 const files=[];
 for(const entry of readdirSync(join(root,relative),{withFileTypes:true})){
  const path=relative?relative+"/"+entry.name:entry.name;
  if(entry.isSymbolicLink()||lstatSync(join(root,path)).isSymbolicLink())
   throw Error("Public artifact cannot contain symlinks: "+path);
  if(entry.isDirectory())files.push(...listFiles(root,path));
  else if(entry.isFile())files.push(path);
  else throw Error("Unsupported artifact item: "+path);
 }
 return files.sort();
}
export function planPublicFiles(sourceRoot=repositoryRoot) {
 const crests=clubCrestAssets(sourceRoot);
 const manifest=JSON.parse(readFileSync(join(sourceRoot,"competitions/_shared/manifest.json"),"utf8"));
 if(!isDeepStrictEqual(manifest.clubCrests,crests.catalog))throw Error("Club crest manifest differs from source assets; regenerate app pages");
 const compact=JSON.parse(readFileSync(join(sourceRoot,"competitions/_shared/compact.json"),"utf8"));
 if(!isDeepStrictEqual(compact,competitionModel.packCompactManifest(manifest))||
    !isDeepStrictEqual(competitionModel.expandCompactManifest(compact),manifest))
  throw Error("Compact competition catalogue does not match canonical manifest");
 const files=listFiles(sourceRoot).filter(path=>isAllowlistedPublicPath(path,sourceRoot));
 const clubIdentity=JSON.parse(readFileSync(join(sourceRoot,'clubs/_shared/identity.json'),'utf8'));
 if(clubIdentity?.projection!=='club-identity-v1'||!Array.isArray(clubIdentity.clubs)||clubIdentity.clubs.length!==320)
  throw Error('Club identity catalogue missing or invalid');
 for(const club of clubIdentity.clubs){
  const expected='clubs/_profiles/'+club.countryId+'-'+club.clubId+'.json';
  if(!files.includes(expected))throw Error('Required Club Overview profile missing: '+expected);
 }
 for(const path of crests.paths)if(!files.includes(path))throw Error("Required club crest missing: "+path);
 for(const path of [...required,...divisions])
  if(!files.includes(path))throw Error("Required public asset missing: "+path);
 const images=validateDivisionAssets(sourceRoot);
 for(const path of images.paths)
  if(!files.includes(path))throw Error("Required approved division asset missing: "+path);
 return files;
}
export function assertPublicArtifact(publicRoot,{sourceRoot=repositoryRoot}={}) {
 if(resolve(publicRoot)===resolve(sourceRoot))
  throw Error("Repository root is not a safe public artifact");
 if(!existsSync(publicRoot))throw Error("Public artifact missing");
 const actual=listFiles(publicRoot);
 const expected=planPublicFiles(sourceRoot);
 for(const path of actual)
  if(!isAllowlistedPublicPath(path,sourceRoot))throw Error("Not allowlisted for publication: "+path);
 if(actual.length!==expected.length||actual.some((path,i)=>path!==expected[i]))
  throw Error("Public artifact does not match exact approved manifest");
 for(const path of expected){
  const bytes=readFileSync(join(publicRoot,path));
  if(!bytes.equals(readFileSync(join(sourceRoot,path))))
   throw Error("Public artifact source mismatch: "+path);
  if(/\.(?:js|html|css|json)$/.test(path)&&
     /\bit1Demo\b|__f[ac]FixtureHooks|tests\/fixtures\/it-1-demo|__f[ac]_dev__\/|__f[ac]_match_engine__\/|dev-debug-settings/.test(bytes.toString("utf8")))
   throw Error("Private development fixture referenced by public asset: "+path);
 }
 return actual;
}
export function stagePublicArtifact(sourceRoot,destination) {
 if(existsSync(destination))throw Error("Refusing to overwrite an artifact");
 if(resolve(destination)===resolve(sourceRoot))
  throw Error("Repository root cannot be published");
 const files=planPublicFiles(sourceRoot);
 for(const path of files){
  const target=join(destination,path);
  mkdirSync(dirname(target),{recursive:true});
  copyFileSync(join(sourceRoot,path),target);
 }
 assertPublicArtifact(destination,{sourceRoot});
 return files;
}

// Canonical request paths resolve directly to allowlisted physical files.
export function publicRequestFile(pathname) {
  if(/^\/profile\/[A-Za-z0-9_]{3,24}\/?$/.test(pathname))return "profile/_shared/index.html";
  if(/^\/matches\/[1-9][0-9]*\/?$/.test(pathname))return "matches/_shared/index.html";
  if(/^\/players\/[1-9][0-9]*\/?$/.test(pathname))return "players/_shared/index.html";
  if(pathname==="/clubs"||pathname==="/clubs/")return "clubs/index.html";
  if(/^\/clubs\/(?:it|eng|es|de|fr|pt|nl|br)\/(?:[1-9]|[1-3][0-9]|40)\/training$/.test(pathname))return "clubs/_training/index.html";
  const club=resolveSubpage(pathname);
  if(club?.kind==="club"&&!club.redirect)return "clubs/_shared/index.html";
  const detail=pathname.match(/^\/competitions\/((?:it|eng|es|de|fr|pt|nl|br)-[12]|int-1|int-2)\/(standings|postseason|fixtures|stats|history|rules|awards|rewards)\/?$/);
  if(detail)return "competitions/"+detail[1]+"/index.html";
  return (pathname.endsWith("/") ? pathname + "index.html"
    : /\.[a-z0-9]+$/i.test(pathname) ? pathname : pathname + "/index.html").slice(1);
}
