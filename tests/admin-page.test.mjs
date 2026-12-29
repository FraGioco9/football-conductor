import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {publicRequestFile,isAllowlistedPublicPath,planPublicFiles} from '../tools/publication-guard.mjs';
import {parseRoute,buildRoute} from '../assets/routes-registry.mjs';
const require=createRequire(import.meta.url);
const navigation=require('../assets/profile-navigation.js');

test('Admin is a canonical published standalone page',()=>{
 assert.equal(parseRoute('/admin')?.kind,'page');
 assert.equal(buildRoute({kind:'page',id:'admin'}),'/admin');
 assert.equal(publicRequestFile('/admin'),'admin/index.html');
 assert.equal(isAllowlistedPublicPath('admin/index.html'),true);
 assert.ok(planPublicFiles().includes('admin/index.html'));
});
test('Settings no longer embeds or loads administration even with a legacy query',()=>{
 const html=readFileSync(new URL('../settings/index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/data-settings-admin|data-admin-settings|admin-settings\.(?:js|css)|dataset\.settingsView/);
});
test('Admin navigation requires verified access and world-read permissions',()=>{
 assert.equal(typeof navigation.canAccessAdmin,'function');
 for(const permissions of [null,{},[],['admin.access'],['admin.world.read'],'admin.access admin.world.read'])assert.equal(navigation.canAccessAdmin(permissions),false);
 assert.equal(navigation.canAccessAdmin(['admin.access','admin.world.read']),true);
 assert.equal(navigation.canAccessAdmin(['admin.access','admin.world.read','admin.world.write']),true);
});

test('Admin content is hidden in the initial HTML before any access check resolves',()=>{
 const html=readFileSync(new URL('../admin/index.html',import.meta.url),'utf8');
 assert.match(html,/<section\b[^>]*id="app-admin"[^>]*\bhidden(?:\s|>)/);
 const css=readFileSync(new URL('../assets/admin-settings.css',import.meta.url),'utf8');
 assert.match(css,/\.app-admin-view\[hidden\]\s*\{\s*display:none/);
});

test('Admin removes Details and retains inline protected reset with a next-day preview',async()=>{
 const {renderAdminSettings}=await import('../tools/render-admin-settings.mjs');
 const html=renderAdminSettings();
 assert.doesNotMatch(html,/data-admin-details|data-admin-world-details|data-admin-reschedule-section/);
 assert.match(html,/<section\b[^>]*data-admin-reset-section[^>]*>/);
 assert.doesNotMatch(html,/<details\b/);
 assert.match(html,/class="admin-summary-actions"[^]*?data-admin-working/);
 assert.doesNotMatch(html,/data-admin-copy="intro"|data-admin-copy="endSeasonFlow"/);
 assert.match(html,/data-admin-next-day/);
});


test('Admin directory and child pages have isolated, protected markup',async()=>{
 const publicFiles=new Set(planPublicFiles());
 for(const id of ['admin','admin/calendar','admin/players','admin/contracts','admin/licenses','admin/rewards','admin/economy','admin/reset','admin/monitoring','admin/matches','admin/audit']){
  const path='/'+id,file=id+'/index.html';
  assert.equal(parseRoute(path)?.canonical,path);
  assert.equal(buildRoute({kind:'page',id}),path);
  assert.equal(publicRequestFile(path),file);
  assert.ok(isAllowlistedPublicPath(file),file);
  assert.ok(publicFiles.has(file),file);
  const initial=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  if(id==='admin/contracts'||id==='admin/rewards'||id==='admin/economy'||id==='admin/reset'||id==='admin/monitoring'||id==='admin/matches'||id==='admin/audit'){
   assert.match(initial,/<section\b[^>]*id="app-admin"[^>]*data-admin-access="pending"/);
   assert.doesNotMatch(initial,/<section\b[^>]*id="app-admin"[^>]*\bhidden/);
  }else assert.match(initial,/<section\b[^>]*id="app-admin"[^>]*\bhidden/);
 }
 const home=readFileSync(new URL('../admin/index.html',import.meta.url),'utf8');
 assert.match(home,/data-admin-directory/);
 assert.equal((home.match(/class="app-panel admin-directory-card"/g)||[]).length,11,'Eleven separate Admin boxes');
 assert.equal((home.match(/<p data-(?:admin-directory-copy|inspection-copy|monitoring-copy|admin-matches-copy|app-i18n|audit-copy|support-copy)="(?:[^"]+Description|description)">[^<]+<\/p>/g)||[]).length,11,'Each directory card retains its localized description');
 assert.equal((home.match(/class="app-link app-link-primary"/g)||[]).length,11,'Each Admin box has a clear navigation button');
 assert.match(home,/href="\/admin\/calendar"/);
 assert.match(home,/href="\/admin\/players"/);
 assert.match(home,/href="\/admin\/contracts"/);
 assert.match(home,/href="\/admin\/licenses"/);
 assert.match(home,/href="\/admin\/rewards"/);
 const rewards=readFileSync(new URL('../admin/rewards/index.html',import.meta.url),'utf8');
 assert.match(rewards,/data-admin-rewards-content hidden/);
 assert.match(rewards,/\/assets\/rewards-ui\.mjs/);
 assert.doesNotMatch(rewards,/data-licenses-content|data-admin-contracts/);
 assert.doesNotMatch(home,/data-admin-world|data-admin-players-form|\/assets\/admin-settings\.js/);
 const licenses=readFileSync(new URL('../admin/licenses/index.html',import.meta.url),'utf8');
 const {renderAdminLicenses}=await import('../tools/render-admin-licenses.mjs');
 assert.ok(licenses.includes(renderAdminLicenses()));
 assert.match(licenses,/\/assets\/admin-licenses\.js/);
 assert.match(licenses,/data-licenses-content hidden/);
 const calendar=readFileSync(new URL('../admin/calendar/index.html',import.meta.url),'utf8');
 assert.match(calendar,/data-admin-world/);
 for(const child of [calendar,readFileSync(new URL('../admin/players/index.html',import.meta.url),'utf8'),readFileSync(new URL('../admin/contracts/index.html',import.meta.url),'utf8'),readFileSync(new URL('../admin/licenses/index.html',import.meta.url),'utf8')]){
  assert.match(child,/class="admin-page-heading"/);
  assert.match(child,/class="app-link app-link-secondary admin-back"/);
  assert.match(child,/href="\/admin" data-admin-back/);
  assert.match(child,/aria-label="Back to Admin"/);
  assert.match(child,/<svg[^>]*class="fc-icon"[^>]*>/);
 }
 assert.doesNotMatch(calendar,/data-admin-players-form|\/assets\/admin-players\.js/);
 const {renderAdminPlayers}=await import('../tools/render-admin-settings.mjs');
 const players=readFileSync(new URL('../admin/players/index.html',import.meta.url),'utf8');
 assert.ok(players.includes(renderAdminPlayers()));
 assert.match(players,/data-admin-players-preview/);
 assert.doesNotMatch(players,/data-admin-players-result|data-admin-players-rows|data-admin-players-confirmation|data-admin-players-commit/,'Preview and approval live on a separate page');
 const {renderAdminPlayersPreview}=await import('../tools/render-admin-settings.mjs');
 const preview=readFileSync(new URL('../admin/players/preview/index.html',import.meta.url),'utf8');
 assert.ok(preview.includes(renderAdminPlayersPreview()));
 for(const selector of ['data-admin-players-preview-page','data-admin-preview-view','data-admin-preview-group','data-admin-preview-rows','data-admin-players-confirmation','data-admin-players-commit'])
  assert.ok(preview.includes(selector),selector);
 assert.match(preview,/href="\/admin\/players" data-admin-preview-back/);
 assert.doesNotMatch(preview,/class="admin-page-heading"|data-admin-back|class="app-panel app-settings-panel admin-settings admin-players admin-players-preview-page"/);
 assert.doesNotMatch(players,/data-admin-players-copy|data-admin-players-command|Copy PowerShell command/,'Preview/approval replaces manual CLI copy');

 assert.doesNotMatch(players,/data-admin-players-label="intro"|Configure a local generator trial/,'Remove obsolete generator introduction');
 assert.doesNotMatch(players,/data-players-seed-help|admin-players-seed-help|Same seed and options/,'Remove seed explanation');
 const playersScript=readFileSync(new URL('../assets/admin-players.js',import.meta.url),'utf8');
 // RF-03: both directory and generator revalidate on BFCache restore.
 assert.match(playersScript,/update\(\);void check\(\);/);
 assert.match(playersScript,/win\.addEventListener\('pagehide',[^\n]*\n\s*win\.addEventListener\('pageshow',event=>\{if\(event\.persisted\)\{if\(isPlayers\)restoreHandoff\(\);permissionCache\?\.clear\(\);void check\(\)/);
 assert.equal((playersScript.match(/pageshow[^\n]*check\(/g)||[]).length,1,'One BFCache authorization recheck handler');
 const calendarScript=readFileSync(new URL('../assets/admin-settings.js',import.meta.url),'utf8');
 assert.match(calendarScript,/render\(\);void controller\.refresh\(\);/);
 assert.doesNotMatch(calendarScript,/pageshow[^\n]*controller\.refresh\(/);
 // Cross-page Admin routes share a tab-scoped permission snapshot; refresh
 // invalidates it. Session tokens and server authorization never use this cache.
 assert.match(playersScript,/permissionCache\?\.read\(\)/);
 assert.match(playersScript,/permissionCache\?\.write\(perms\)/);
 assert.match(calendarScript,/createAdminController\(cachedAdminRequest,render\)/);
 assert.match(calendarScript,/permissionCache\?\.clear\(\);void controller\.refresh\(\)/);
 for(const html of [home,calendar,players,readFileSync(new URL('../admin/contracts/index.html',import.meta.url),'utf8')])assert.match(html,/\/assets\/admin-permissions-cache\.js/);
 assert.ok(planPublicFiles().includes('assets/admin-permissions-cache.js'));
 const accountLogin=readFileSync(new URL('../assets/account-login.js',import.meta.url),'utf8');
 const accountProfile=readFileSync(new URL('../assets/account-settings.js',import.meta.url),'utf8');
 assert.match(accountLogin,/for\(const key of \['fc:admin:permissions:v1','fc:admin:nav-visible:v1','fc:player:anonymous:v1','fc:player:skip-login-session-probe:v1'\]/);
 assert.match(accountLogin,/sessionStorage\.removeItem\(key\)/);
 assert.match(accountProfile,/sessionStorage\.removeItem\('fc:admin:permissions:v1'\)/);
  assert.match(accountProfile,/sessionStorage\.removeItem\('fc:admin:nav-visible:v1'\)/);
 assert.doesNotMatch(playersScript,/data-players-seed-help|playersSeedHelp|Same seed and options|Stesso seed e stesse opzioni|Gleicher Seed und gleiche Einstellungen|Misma semilla y opciones|Même graine et mêmes options/);

 assert.doesNotMatch(players,/data-admin-world|\/assets\/admin-settings\.js/);
 for(const html of [home,calendar,players,readFileSync(new URL('../admin/contracts/index.html',import.meta.url),'utf8')]){
  assert.doesNotMatch(html,/<a[^>]*id="app-nav-divisions"[^>]*(?:is-active|aria-current="page")/,'No unrelated sidebar selection at first paint');
 }
 const css=readFileSync(new URL('../assets/admin-settings.css',import.meta.url),'utf8');
 assert.match(css,/\.app-admin-view\{[^}]*max-width:none/,'Admin pages must use the whole content width');
 assert.match(css,/\.admin-players-dropdown[^}]*\{/,'Players dropdowns must use the site styling');
 assert.match(css,/\.app-admin-view \.admin-players form\{[^}]*max-width:none/,'Players form must not inherit the legacy 30rem limit');
 assert.match(css,/\.app-admin-view\{grid-template-columns:minmax\(0,1fr\)\}/);
 assert.match(css,/\.app-admin-view > \.admin-players,[^}]*width:100%/);
 assert.match(css,/\.app-admin-view \.admin-players-fields \.admin-players-field,[^}]*background:transparent/);
 assert.match(css,/\.app-admin-view \.admin-players-fields :is\(input\[data-players-option\],\.language-trigger\):focus-visible/);
 const appCss=readFileSync(new URL('../assets/app.css',import.meta.url),'utf8');
 assert.match(appCss,/\.app-view>\.app-page-title,\.app-admin-view>\.admin-page-heading>\.app-page-title\{/,'Both Admin headings must use the standard page title rule');
 assert.match(appCss,/html\[data-theme="light"\] \.app-admin-view>\.admin-page-heading>\.app-page-title/,'Admin headings must match standard titles in light theme');
 assert.match(css,/\.admin-settings :is\(input,select,textarea,button,a,\[role="option"\]\):focus-visible/,'Only interactive elements receive focus decoration');
 assert.match(css,/\.app-admin-view \.admin-players-fields \.admin-players-field > \[data-admin-players-label\],/,'Caption text must remain visually neutral');
 assert.match(css,/\.app-admin-view \.admin-players-dropdown \.language-option\[aria-selected="true"\],/,'Menu label color must not change on selection');
 assert.match(css,/\.admin-players-field:is\(:hover,:focus-within\)/,'Hovering the field wrapper must not highlight its caption');
 assert.match(css,/\.app-admin-view \.admin-players-fields :is\(input\[data-players-option\],\.language-trigger\):hover:not\(:disabled\):not\(:focus\)/,'Hover highlight belongs only to unfocused inputs and dropdown boxes');
 const generatorForm=players.match(/<form data-admin-players-form novalidate>([\s\S]*?)<\/form>/)?.[1]||'';
 assert.doesNotMatch(generatorForm,/<label(?:\s|>)/,'Captions must not wrap the interactive controls');
 assert.equal((generatorForm.match(/class="admin-players-field"/g)||[]).length,43);
 const ariaCaptions=[...generatorForm.matchAll(/<span id="(admin-players-caption-[^"]+)" data-admin-players-label="([^"]+)">/g)];
 assert.equal(ariaCaptions.length,43);
 assert.equal(new Set(ariaCaptions.map(item=>item[1])).size,43,'Caption ids must be unique');
 for(const [,id,key] of ariaCaptions)assert.ok(
  generatorForm.includes('<input aria-labelledby="'+id+'" data-players-option="'+key+'"')||
  generatorForm.includes('<select aria-labelledby="'+id+'" data-players-option="'+key+'"'),
  key+' must remain accessible without clickable label wrappers');
 assert.match(css,/pointer-events:none/,'Captions must not forward pointer interactions');
 assert.match(playersScript,/select\.closest\('\.admin-players-field'\)/);
 assert.match(playersScript,/\.closest\('\.admin-players-field'\)\.hidden/);
  for(const name of 'count seed primarySuitabilityMin primarySuitabilityMax club primaryNationality secondaryMode secondaryCountry secondaryAllowed firstName lastName birthplaceCountry birthplaceRegion birthplaceCity primaryPosition allowedPositions preferredFoot secondaryCount secondaryPositions allowedSecondaries age height developmentAptitude'.split(' '))
  assert.ok(players.includes('data-players-option="'+name+'"'),name);
 for(const a of 'speed strength stamina agility passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure gk_reflexes gk_handling gk_positioning gk_aerial'.split(' '))
  assert.ok(players.includes('data-players-option="attribute.'+a+'"'),a);
 const autos=players.match(/data-players-option="(?:count|seed|primarySuitabilityMin|primarySuitabilityMax)"[^>]+/g)||[];
 assert.equal(autos.length,4,'No Players field begins with a manual value');
 assert.ok(autos.every(field=>!field.includes('value=')),autos.join('\n'));
});

test('Admin Contracts route uses canonical generator and the shared authorization boundary',async()=>{
 const {renderAdminContracts}=await import('../tools/render-admin-contracts.mjs');
 const html=readFileSync(new URL('../admin/contracts/index.html',import.meta.url),'utf8');
 const source=readFileSync(new URL('../assets/admin-contracts.js',import.meta.url),'utf8');
 const css=readFileSync(new URL('../assets/admin-settings.css',import.meta.url),'utf8');
 assert.ok(html.includes(renderAdminContracts()));
 assert.match(html,/<title>Admin Contracts — Football Conductor<\/title>/);
 assert.match(html,/href="\/admin" data-admin-back/);
 assert.match(html,/src="\/assets\/admin-contracts.js"/);
 assert.match(html,/src="\/assets\/players-nationality-tooltip.js"/);
 assert.ok(html.indexOf('src="/assets/players-nationality-tooltip.js"')<html.indexOf('src="/assets/admin-contracts.js"'));
 assert.match(source,/dataset\.playerCountry=p\.nationality/);
 assert.match(source,/fcPlayersNationality\?\.name\(p\.nationality\)/);
 assert.match(source,/img\.tabIndex=0/);
 assert.doesNotMatch(html,/src="\/assets\/admin-players.js"|src="\/assets\/admin-settings.js"/);
 assert.doesNotMatch(html,/data-contracts-(select|editor|all|selected-count|club-search|trigger|save|check)/);
 assert.doesNotMatch(html,/admin-contracts-assignment|type="checkbox"/);
 assert.match(html,/data-contracts-copy="salary"/);
 assert.match(html,/data-contracts-copy="duration"/);
 assert.match(html,/data-contracts-copy="start"/);
 assert.match(html,/data-contracts-copy="end"/);
 assert.match(html,/data-contracts-copy="signed"/);
 assert.match(html,/data-contracts-rows aria-busy="true"/);
 const firstPaint=renderAdminContracts();
 const staticRows=firstPaint.match(/<tr class="admin-contracts-skeleton" aria-hidden="true">[^]*?<\/tr>/g)||[];
 assert.equal(staticRows.length,0);
 assert.match(firstPaint,/<tbody data-contracts-rows aria-busy="true"><\/tbody>/);
 assert.match(source,/rows\.replaceChildren\(\);rows\.setAttribute\('aria-busy','true'\)/);
 assert.match(html,/<section id="app-admin"[^>]*data-admin-access="pending"/);
 assert.doesNotMatch(html,/<section id="app-admin"[^>]*hidden/);
 assert.match(source,/const ticket=\+\+epoch;host\.dataset\.adminAccess='pending'/);
 assert.match(css,/\[data-contracts-page\]\{display:inline-block;min-width:100px/);
 assert.match(css,/\[data-admin-contracts\]\[hidden\]/);
 assert.match(source,/\/api\/account\/permissions/);
 assert.match(source,/admin\.world\.read/);
 assert.match(source,/\/api\/admin\/contracts/);
 assert.doesNotMatch(source,/expectedClubKey|roster-affiliations/);
 assert.match(source,/admin\.world\.write/);
 assert.match(source,/\/api\/admin\/contracts\/preview/);
 assert.match(source,/\/api\/admin\/contracts\/sign/);
 assert.match(source,/Idempotency-Key/);
 assert.match(source,/quoteHash:quote.quoteHash/);
 assert.match(html,/data-contract-draft-sign disabled/);
 assert.match(html,/data-contract-draft-player aria-labelledby="contract-draft-player-caption" required disabled/);
 assert.match(html,/data-contract-draft data-draft-state="loading" aria-labelledby="contract-draft-heading">/);
 assert.match(html,/data-admin-contracts data-contracts-state="loading"/);
 assert.match(css,/admin-contracts-skeleton td:not\(:first-child\)::after/);
 assert.match(css,/data-contract-draft-message\]\{[^}]*height:2\.8em/);
 assert.match(html,/data-contract-draft-sign[^>]*>[^<]*<\/button><p data-contract-draft-message[^>]*><\/p><\/div>/);
 assert.match(css,/admin-contract-draft \.admin-licenses-actions\{display:grid;grid-template-columns:max-content max-content minmax\(0,1fr\)/);
 assert.match(css,/data-contract-draft-message\]\{[^}]*height:4\.2em/);
 assert.doesNotMatch(css,/data-contract-draft-message\]\{[^}]*overflow:auto/);
 assert.match(source,/previewError\(quote\?\.error\?\.code,res\.status\)/);
 assert.match(source,/unavailableRows\('loadFailed'\)/);
 assert.match(html,/class="app-panel admin-licenses admin-licenses-editor admin-contract-draft"/);
 assert.match(html,/class="app-link app-link-primary" data-contract-draft-sign/);
 assert.match(html,/class="app-link app-link-secondary" data-contract-draft-preview/);
 assert.match(html,/href="\/assets\/admin-licenses.css"/);
 assert.ok(html.indexOf('src="/assets/admin-licenses.js"')<html.indexOf('src="/assets/admin-contracts.js"'));
 assert.match(source,/fcAdminDropdowns/);
 assert.match(source,/credentials:'same-origin'/);
 assert.ok(isAllowlistedPublicPath('assets/admin-contracts.js'));
 assert.equal(parseRoute('/admin/contracts')?.canonical,'/admin/contracts');
 assert.equal(buildRoute({kind:'page',id:'admin/contracts'}),'/admin/contracts');
 assert.equal(publicRequestFile('/admin/contracts'),'admin/contracts/index.html');
});


test('Club licenses reuse app-native dropdowns and compact responsive table spacing',()=>{
 const source=readFileSync(new URL('../assets/admin-licenses.js',import.meta.url),'utf8');
 const styles=readFileSync(new URL('../assets/admin-licenses.css',import.meta.url),'utf8');
 assert.match(source,/className='language-control admin-licenses-dropdown'/);
 assert.match(source,/className='language-trigger admin-licenses-dropdown-trigger'/);
 assert.match(source,/setAttribute\('role','listbox'\)/);
 assert.match(source,/select\.dispatchEvent\(new win\.Event\('change'/);
 assert.match(source,/admin-licenses-row-action/);
 assert.match(styles,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(styles,/@media\(max-width:760px\)/);
 assert.match(styles,/min-height:30px;height:30px/);
 assert.match(styles,/--fc-radius-panel/);
 assert.match(styles,/data-menu-placement="above"/);
});

test('Admin captions are inert and section gaps use site spacing',async()=>{
 const {renderAdminLicenses}=await import('../tools/render-admin-licenses.mjs');
 const markup=renderAdminLicenses();
 const adminCss=readFileSync(new URL('../assets/admin-settings.css',import.meta.url),'utf8');
 const css=readFileSync(new URL('../assets/admin-licenses.css',import.meta.url),'utf8');
 const js=readFileSync(new URL('../assets/admin-licenses.js',import.meta.url),'utf8');
 assert.equal((markup.match(/class="admin-licenses-field"/g)||[]).length,3);
 assert.doesNotMatch(markup,/<label\b/i,'Captions must not wrap controls as native labels');
 for(const caption of ['licenses-club-caption','licenses-search-caption','licenses-account-caption'])
  assert.ok(markup.includes('aria-labelledby="'+caption+'"'),caption);
 assert.ok(markup.includes('class="admin-licenses-list"'));
 assert.ok(markup.includes('class="admin-licenses-history-section"'));
 assert.match(adminCss,/\.admin-directory\{[^}]*gap:var\(--app-page-section-gap\)/);
 assert.doesNotMatch(adminCss,/\.admin-directory-card:hover\{border-color:/);
 assert.match(css,/\[data-licenses-content\]\{[^}]*gap:var\(--app-page-section-gap\)/);
 assert.match(css,/\.admin-licenses-caption\{[^}]*pointer-events:none/);
 assert.match(css,/\.admin-licenses-message:empty\{display:none\}/);
 assert.ok(js.includes("select.closest('.admin-licenses-field')"));
});

test('Inspection routes reuse the canonical Admin shell and expose no execute controls',async()=>{const {renderAdminReset,renderAdminEconomy}=await import('../tools/render-admin-inspection.mjs');const reset=readFileSync(new URL('../admin/reset/index.html',import.meta.url),'utf8'),economy=readFileSync(new URL('../admin/economy/index.html',import.meta.url),'utf8');assert.ok(reset.includes(renderAdminReset()));assert.ok(economy.includes(renderAdminEconomy()));assert.match(reset,/<table class="inspection-preview-table">/);assert.equal((reset.match(/data-inspection-count="/g)||[]).length,4);assert.doesNotMatch(reset,/app-players-table-scroll inspection-table/);for(const page of [reset,economy]){assert.match(page,/<p class="inspection-summary-label" data-inspection-summary data-inspection-state="checking" role="status"/);assert.equal((page.match(/data-inspection-summary/g)||[]).length,1);}assert.equal((reset.match(/data-inspection-scope disabled/g)||[]).length,4);assert.equal((economy.match(/data-inspection-tab="/g)||[]).length,6);assert.match(reset,/data-inspection-copy="confirm" disabled/);assert.doesNotMatch(reset,/data-admin-reset-confirm/);});

test('Economy shares site cards, active tabs, tables and pagination without redundant headings',()=>{const page=readFileSync(new URL('../admin/economy/index.html',import.meta.url),'utf8');assert.match(page,/app-competition-stat-card app-competition-stat-card--compact inspection-metric/);assert.match(page,/app-competition-tab is-active" role="tab" id="inspection-tab-overview"/);assert.equal((page.match(/class="app-players-table" data-inspection-table/g)||[]).length,4);assert.equal((page.match(/class="app-players-pagination inspection-pagination"/g)||[]).length,4);assert.doesNotMatch(page,/<h2 data-inspection-copy="reconciliation"/);assert.match(page,/inspection-status-row/);});

test('Monitoring uses the canonical protected shell and static geometry without write controls',async()=>{const {renderAdminMonitoring}=await import('../tools/render-admin-monitoring.mjs');const page=readFileSync(new URL('../admin/monitoring/index.html',import.meta.url),'utf8');assert.ok(page.includes(renderAdminMonitoring()));assert.match(page,/data-admin-monitoring aria-busy="true"/);assert.match(page,/data-monitoring-refresh/);assert.equal((page.match(/data-monitoring-value="/g)||[]).length,20);assert.doesNotMatch(page,/data-admin-contracts|data-inspection-preview|data-inspection-scope|<form/);});

test('Admin Matches uses the canonical protected shell, fixed skeleton and read-only filters',async()=>{
 const {renderAdminMatches}=await import('../tools/render-admin-matches.mjs');
 const page=readFileSync(new URL('../admin/matches/index.html',import.meta.url),'utf8');
 assert.ok(page.includes(renderAdminMatches()));assert.match(page,/data-admin-access="pending"/);
 assert.equal((page.match(/class="inspection-skeleton admin-matches-placeholder"/g)||[]).length,10);
 assert.match(page,/data-matches-filter="season"/);assert.match(page,/data-matches-filter="competition"/);assert.match(page,/data-matches-filter="status"/);
 assert.match(page,/class="admin-licenses admin-licenses-fields admin-matches-filters"/);assert.match(page,/src="\/assets\/admin-licenses\.js" defer/);assert.match(page,/data-inspection-table/);assert.match(page,/data-matches-pagination/);assert.equal((page.match(/data-matches-dropdown-placeholder>/g)||[]).length,2);assert.equal((renderAdminMatches().match(/class="language-chevron" viewBox="0 0 20 20"/g)||[]).length,2);assert.match(page,/data-matches-filter="competition" hidden tabindex="-1" aria-hidden="true" disabled/);assert.match(page,/data-matches-filter="status" hidden tabindex="-1" aria-hidden="true" disabled/);assert.match(page,/data-matches-season-prev[^>]*><svg class="site-chevron site-chevron-left"/);assert.match(page,/data-matches-season-next[^>]*><svg class="site-chevron site-chevron-right"/);
 assert.match(page,/data-matches-refresh/);assert.match(page,/data-matches-prev/);assert.match(page,/data-matches-next/);
 assert.doesNotMatch(page,/data-admin-contracts|data-matches-(?:simulate|retry|delete|edit)/);
 const home=readFileSync(new URL('../admin/index.html',import.meta.url),'utf8');assert.match(home,/data-admin-panel="matches" hidden/);
});

test('Audit uses generated protected skeleton, refresh and localized read-only controls',async()=>{
 const {renderAdminAudit}=await import('../tools/render-admin-audit.mjs');
 const page=readFileSync(new URL('../admin/audit/index.html',import.meta.url),'utf8');
 assert.ok(page.includes(renderAdminAudit()));assert.match(page,/data-audit-refresh/);assert.match(page,/aria-sort="descending"/);
 assert.equal((renderAdminAudit().match(/inspection-skeleton/g)||[]).length,10);
 assert.doesNotMatch(renderAdminAudit(),/data-admin-reset-confirm|data-inspection-preview/);
 const publicFiles=new Set(planPublicFiles());
 assert.ok(publicFiles.has('assets/admin-audit.js'));assert.ok(publicFiles.has('assets/admin-audit.css'));
});

test('Audit reuses Admin dropdowns and non-activating captions',async()=>{
 const {renderAdminAudit}=await import('../tools/render-admin-audit.mjs');const html=renderAdminAudit();
 assert.equal((html.match(/class="admin-licenses-caption"/g)||[]).length,5);
 assert.equal((html.match(/aria-labelledby="audit-[a-z]+-caption"/g)||[]).length,5);
 assert.doesNotMatch(html,/<label\b/);assert.match(html,/app-players-table-scroll inspection-table audit-table/);
 const page=readFileSync(new URL('../admin/audit/index.html',import.meta.url),'utf8');assert.match(page,/assets\/admin-licenses\.js/);assert.match(page,/assets\/admin-licenses\.css/);
 const css=readFileSync(new URL('../assets/admin-audit.css',import.meta.url),'utf8');assert.match(css,/admin-licenses-caption\{[^}]*pointer-events:none/);
});

test('Audit has ten reserved rows, standard Players pagination and no redundant status copy',async()=>{
 const {renderAdminAudit}=await import('../tools/render-admin-audit.mjs');const html=renderAdminAudit();
 assert.match(html,/<nav class="app-players-pagination"/);assert.match(html,/data-audit-page aria-live="polite"><span class="app-skeleton-bar"/);
 assert.equal((html.match(/inspection-skeleton/g)||[]).length,10);assert.doesNotMatch(html,/audit-note|inspection-summary-label/);assert.match(html,/data-audit-page-size="10"/);assert.equal((html.match(/audit-skeleton-time/g)||[]).length,10);
 const js=readFileSync(new URL('../assets/admin-audit.js',import.meta.url),'utf8');assert.doesNotMatch(js,/cell\.title=|button\.title=/);
});

test('Audit reserves both dropdown chevrons in generated HTML and provides a read-only filter reset',async()=>{
 const {renderAdminAudit}=await import('../tools/render-admin-audit.mjs');const html=renderAdminAudit();
 assert.equal((html.match(/data-audit-dropdown-placeholder/g)||[]).length,2);
 assert.equal((html.match(/class="language-chevron"/g)||[]).length,2);
 assert.match(html,/type="button" data-audit-reset data-audit-copy="resetFilters" disabled/);
 assert.equal((html.match(/<select[^>]+ hidden tabindex="-1" aria-hidden="true" disabled/g)||[]).length,2);
 const css=readFileSync(new URL('../assets/admin-audit.css',import.meta.url),'utf8');
 assert.ok(css.includes('.audit-table .audit-player-link{display:inline;'));
});


test('Economy overview and wallets reserve all approved aggregate slots in canonical first paint',()=>{
 const page=readFileSync(new URL('../admin/economy/index.html',import.meta.url),'utf8');
 const overview=page.slice(page.indexOf('id="inspection-panel-overview"'),page.indexOf('id="inspection-panel-clubs"'));
 const wallets=page.slice(page.indexOf('id="inspection-panel-wallets"'),page.indexOf('id="inspection-panel-rewards"'));
 for(const field of ['netIssued','circulation','treasuries','walletTotal','reserveBalance','reserveHeld','reserveAvailable','stock','accountCount','invalidTransactions','invalidBalances','invalidHolds','nextPayday'])assert.ok(overview.includes('data-inspection-value="'+field+'">—'),field);
 for(const field of ['walletCount','walletTotal','walletHeld','walletAvailable'])assert.ok(wallets.includes('data-inspection-value="'+field+'">—'),field);
 assert.equal((overview.match(/inspection-metric"/g)||[]).length,4);
 assert.equal((wallets.match(/inspection-metric"/g)||[]).length,4);
 assert.match(overview,/data-inspection-copy="circulationNote"/);
 assert.match(wallets,/data-inspection-copy="walletNote"/);
 assert.doesNotMatch(wallets,/data-inspection-list|<table|owner_id/);
});


test('Economy lists reserve canonical filter controls and expanded table slots on first paint',()=>{
 const page=readFileSync(new URL('../admin/economy/index.html',import.meta.url),'utf8');
 for(const field of ['country','club','status','season','day','purpose','accountKind','reversal','from','to'])assert.equal((page.match(new RegExp('data-inspection-filter="'+field+'"','g'))||[]).length,1,field);
 for(const kind of ['clubs','ledger']){
  assert.match(page,new RegExp('data-inspection-apply="'+kind+'"[^>]*disabled'));
  assert.match(page,new RegExp('data-inspection-clear="'+kind+'"[^>]*disabled'));
 }
 assert.equal((page.match(/data-inspection-dropdown-placeholder/g)||[]).length,6);
 assert.ok(page.indexOf('src="/assets/admin-licenses.js"')<page.indexOf('src="/assets/admin-inspection.js"'));
 const clubOptions=page.slice(page.indexOf('data-inspection-filter="club"'),page.indexOf('</select>',page.indexOf('data-inspection-filter="club"')));
 assert.equal((clubOptions.match(/<option /g)||[]).length,321);
 assert.match(page,/data-inspection-copy="dateUtc"/);
 assert.match(page,/data-inspection-copy="reversalState"/);
 assert.match(page,/data-inspection-hydrating="true" aria-busy="true"/);
});


test('Economy filtered requests are snapshot-bound and cursor proposals do not mutate the last successful page',()=>{
 const source=readFileSync(new URL('../assets/admin-inspection.js',import.meta.url),'utf8');
 const start=source.indexOf('function listRequestState('),end=source.indexOf('function activeList()',start);
 assert.ok(start>=0&&end>start);
 const propose=new Function('URLSearchParams',source.slice(start,end)+';return listRequestState;')(URLSearchParams);
 const token='a'.repeat(64),cursor='1770000000:'+('b'.repeat(36));
 const initial={data:{nextCursor:cursor},cursor:null,history:[],filters:{purpose:'REWARD'}};
 const next=propose('ledger',initial,1,token);
 assert.deepEqual(initial.history,[]);assert.equal(initial.cursor,null);
 assert.deepEqual(next.history,[null]);assert.equal(next.cursor,cursor);
 const query=new URLSearchParams(next.path.split('?')[1]);
 assert.equal(query.get('cursor'),cursor);assert.equal(query.get('checkpoint'),token);assert.equal(query.get('purpose'),'REWARD');
 const prior=propose('ledger',{...initial,...next},-1,token);
 assert.deepEqual(prior.history,[]);assert.equal(prior.cursor,null);assert.ok(!new URLSearchParams(prior.path.split('?')[1]).has('cursor'));
 const reset=propose('ledger',{...initial,...next},0,token,{season:'0',day:'0'});
 assert.deepEqual(reset.history,[]);assert.equal(reset.cursor,null);assert.equal(new URLSearchParams(reset.path.split('?')[1]).get('season'),'0');
 const clubs=propose('clubs',{data:{page:2},history:[],cursor:null,filters:{country:'IT'}},1,token);
 const q=new URLSearchParams(clubs.path.split('?')[1]);assert.equal(q.get('page'),'3');assert.equal(q.get('country'),'IT');assert.equal(q.get('checkpoint'),token);
});


test('Economy payday panels have static navigation, no invented first-paint seasons, and paid components',()=>{
 const page=readFileSync(new URL('../admin/economy/index.html',import.meta.url),'utf8');
 const payroll=page.slice(page.indexOf('id="inspection-panel-payroll"'),page.indexOf('id="inspection-panel-ledger"'));
 assert.equal((page.match(/data-inspection-period-nav="/g)||[]).length,2);
 assert.equal((page.match(/data-inspection-period-season>—/g)||[]).length,8);
 assert.equal((page.match(/data-inspection-period-day>—/g)||[]).length,8);
 assert.equal((payroll.match(/data-inspection-value="payroll-[12]-(?:28|56)-humanPaidCc"/g)||[]).length,4);
 assert.equal((payroll.match(/data-inspection-value="payroll-[12]-(?:28|56)-aiPaidCc"/g)||[]).length,4);
 assert.match(payroll,/data-inspection-copy="paidSplitNote"/);
 const source=readFileSync(new URL('../assets/admin-inspection.js',import.meta.url),'utf8');
 assert.ok(source.includes('/api/admin/economy/summary?view=periods&season='));
 const start=source.indexOf('function nextPeriodStart('),end=source.indexOf('function paintPaydayControls()',start);
 const {nextPeriodStart,periodWindowMatches}=new Function(source.slice(start,end)+';return {nextPeriodStart,periodWindowMatches};')();
 for(const last of [1,2,3,4,5,49,50]){
  const back=[last];while(true){const next=nextPeriodStart(back.at(-1),last,-1);if(next===null)break;back.push(next);}
  const forward=[1];while(true){const next=nextPeriodStart(forward.at(-1),last,1);if(next===null)break;forward.push(next);}
  assert.deepEqual(forward,back.reverse());
 }
 const rows=[0,1,2,3].map(i=>({season:3+Math.floor(i/2),day:i%2?56:28}));
 assert.equal(periodWindowMatches({rewards:{rows},payroll:{rows}},3),true);
 assert.equal(periodWindowMatches({rewards:{rows},payroll:{rows:rows.slice(1)}},3),false);
 assert.equal(periodWindowMatches({rewards:{rows},payroll:{rows}},4),false);
});

 test('#915 S0-49 license errors use environment-neutral localized feedback',()=>{
 const source=readFileSync(new URL('../assets/admin-licenses.js',import.meta.url),'utf8');
 const expected=[
  "Club Licenses API is unavailable. Contact the administrator.",
  "Admin service is temporarily unavailable. Please try again later.",
  "Unexpected club licenses response. Contact the administrator.",
  "API delle licenze club non disponibile. Contatta l’amministratore.",
  "Servizio Admin temporaneamente non disponibile. Riprova più tardi.",
  "Risposta inattesa delle licenze club. Contatta l’amministratore.",
  "Vereinslizenz-API nicht verfügbar. Wende dich an den Administrator.",
  "Admin-Dienst vorübergehend nicht verfügbar. Bitte später erneut versuchen.",
  "Unerwartete Antwort der Vereinslizenz-API. Wende dich an den Administrator.",
  "API de licencias de clubes no disponible. Contacta con el administrador.",
  "Servicio Admin temporalmente no disponible. Inténtalo más tarde.",
  "Respuesta inesperada de las licencias de clubes. Contacta con el administrador.",
  "API des licences des clubs indisponible. Contactez l’administrateur.",
  "Service Admin temporairement indisponible. Veuillez réessayer plus tard.",
  "Réponse inattendue des licences des clubs. Contactez l’administrateur."
];
 for(const copy of expected)assert.ok(source.includes(copy),copy);
 const obsolete=[
  "Club Licenses API is not available. Start the updated local Worker.",
  "Admin backend unavailable. Start the full-stack development server.",
  "Unexpected license response. Check that the Worker matches this version.",
  "API delle licenze club non disponibile. Avvia il Worker locale aggiornato.",
  "Backend Admin non disponibile. Avvia il server di sviluppo completo.",
  "Risposta API inattesa. Verifica che il Worker sia aggiornato.",
  "Vereinslizenz-API nicht verfügbar. Aktualisierten lokalen Worker starten.",
  "Admin-Backend nicht verfügbar. Vollständigen Entwicklungsserver starten.",
  "Unerwartete API-Antwort. Worker-Version überprüfen.",
  "API de licencias no disponible. Inicia el Worker local actualizado.",
  "Backend Admin no disponible. Inicia el servidor de desarrollo completo.",
  "Respuesta inesperada. Comprueba la versión del Worker.",
  "API des licences indisponible. Démarrez le Worker local mis à jour.",
  "Backend Admin indisponible. Démarrez le serveur de développement complet.",
  "Réponse API inattendue. Vérifiez la version du Worker."
];
 for(const copy of obsolete)assert.ok(!source.includes(copy),copy);
 assert.match(source,/club_licenses_schema_unavailable[^\n]*l\('schema'\)/);
 });

test('#915 S0-55 reset caption distinguishes permanent economic records from sporting history',async()=>{
 const source=readFileSync(new URL('../assets/admin-inspection.js',import.meta.url),'utf8');
 const {renderAdminReset}=await import('../tools/render-admin-inspection.mjs');
 const html=readFileSync(new URL('../admin/reset/index.html',import.meta.url),'utf8');
 const pairs=[["Accounts, licenses and history protected.","Accounts, licenses and permanent economic records are protected."],["Account, licenze e storico protetti.","Account, licenze e registrazioni economiche permanenti sono protetti."],["Konten, Lizenzen und Historie geschützt.","Konten, Lizenzen und dauerhafte Wirtschaftsdaten sind geschützt."],["Cuentas, licencias e historial protegidos.","Las cuentas, las licencias y los registros económicos permanentes están protegidos."],["Comptes, licences et historique protégés.","Les comptes, les licences et les données économiques permanentes sont protégés."]];
 for(const [oldCopy,newCopy] of pairs){assert.ok(source.includes(newCopy),newCopy);assert.ok(!source.includes(oldCopy),oldCopy);}
 assert.ok(renderAdminReset().includes('<p data-inspection-copy="protected">'+pairs[0][1]+'</p>'));
 assert.ok(html.includes(renderAdminReset()));
});

test('Admin Matches uses only the FC request stamp and ignores legacy reload stamps without caching private data',()=>{
 const source=readFileSync(new URL('../assets/admin-matches.mjs',import.meta.url),'utf8');
 const start=source.indexOf(" const requestStamp="),end=source.indexOf(" const node=",start);
 assert.ok(start>=0&&end>start);
 const make=new Function('sessionStorage','performance','Date',source.slice(start,end)+';return {initialDelay,recordRequest}');
 const canonical='fc:admin:matches:last-request:v1',legacy='fa:admin:matches:last-request:v1';
 const now=10000;
 const scenario=(entries,blocked=false,type='reload')=>{
  const values=new Map(entries);
  const api=make({getItem:key=>values.get(key)??null,setItem:(key,value)=>{if(blocked)throw Error('blocked');values.set(key,value)},removeItem:key=>values.delete(key)}, {getEntriesByType:()=>[{type}]},{now:()=>now});
  return {values,...api};
 };
 const legacyOnly=scenario([[legacy,'9500']]);assert.equal(legacyOnly.initialDelay(),900);legacyOnly.recordRequest();assert.deepEqual([...legacyOnly.values],[[legacy,'9500'],[canonical,'10000']]);
  const recent=scenario([[canonical,'9500']]);assert.equal(recent.initialDelay(),1500);recent.recordRequest();assert.deepEqual([...recent.values],[[canonical,'10000']]);
  assert.ok(!source.includes(legacy),'Production must not read or write the legacy stamp');
 const both=scenario([[canonical,'7000'],[legacy,'9900']]);assert.equal(both.initialDelay(),900);
 const invalid=scenario([[canonical,'invalid'],[legacy,'9900']]);assert.equal(invalid.initialDelay(),900);
 const blocked=scenario([[legacy,'9500']],true);blocked.recordRequest();assert.deepEqual([...blocked.values],[[legacy,'9500']]);
 assert.equal(scenario([[legacy,'9500']],false,'navigate').initialDelay(),0);
 assert.equal(scenario([]).initialDelay(),900);
});

test('Admin document globals and access notifications use one canonical FC contract',()=>{
 const sources=Object.fromEntries(['admin-permissions-cache.js','admin-audit.js','admin-contracts.js','admin-inspection.js','admin-licenses.js','admin-matches.mjs','admin-monitoring.js','admin-players-preview.js','admin-players.js','admin-settings.js','player-detail.js','profile-navigation.js'].map(name=>[name,readFileSync(new URL('../assets/'+name,import.meta.url),'utf8')]));
 assert.ok(sources['admin-permissions-cache.js'].includes('root.fcAdminPermissionsCache=api'));
 assert.ok(sources['admin-licenses.js'].includes('root.fcAdminDropdowns=api.createDropdowns'));
 for(const name of ['admin-contracts.js','admin-matches.mjs','admin-players-preview.js','admin-players.js','admin-settings.js','player-detail.js','profile-navigation.js'])assert.match(sources[name],/\.fcAdminPermissionsCache\?\.create/);
 for(const name of ['admin-audit.js','admin-contracts.js','admin-matches.mjs'])assert.match(sources[name],/\.fcAdminDropdowns\?\./);
 for(const name of ['admin-audit.js','admin-contracts.js','admin-inspection.js','admin-licenses.js','admin-matches.mjs','admin-monitoring.js','admin-players-preview.js','admin-players.js','admin-settings.js','player-detail.js']){
  assert.match(sources[name],/\.fcAdminAccess=/);
  assert.match(sources[name],/CustomEvent\('fc:admin-access'/);
 }
 assert.match(sources['profile-navigation.js'],/typeof win\.fcAdminAccess==='boolean'/);
 assert.match(sources['profile-navigation.js'],/addEventListener\('fc:admin-access'/);
 for(const source of Object.values(sources))assert.doesNotMatch(source,/faAdmin(?:PermissionsCache|Dropdowns|Access)|fa:admin-access/);
});

 test('#983 Admin read-only inspection pending states suppress speculative rows and loading copy',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const matches=read('assets/admin-matches.mjs'),audit=read('assets/admin-audit.js'),monitoring=read('assets/admin-monitoring.js');
 assert.ok(matches.includes("message.textContent=messageKey==='checking'?'':messageKey?t(messageKey)"));
 assert.ok(matches.includes('if(busy){body.replaceChildren();}'));
 assert.ok(audit.includes("status.textContent=k==='checking'?'':tr(k)"));
 assert.ok(!audit.includes('body.innerHTML=skeleton'));
 assert.ok(monitoring.includes("status.textContent=state==='checking'?'':"));
 assert.ok(monitoring.includes("const v=state==='checking'?'':"));
 for(const name of ['matches','audit'])assert.ok(read('assets/admin-'+name+'.css').includes('[data-admin-'+name+'][aria-busy="true"] .inspection-skeleton{display:none!important}'));
 });

 test('#983 Economy/Reset/License pending reads remain silent',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const inspection=read('assets/admin-inspection.js'),licenses=read('assets/admin-licenses.js');
 assert.ok(inspection.includes("status.textContent=statusKey==='checking'?'':"));
 assert.ok(inspection.includes("busy=true;sync();msg.textContent=''"));
 assert.ok(inspection.includes("periodStatus&&periodStatus!=='periodsLoading'"));
 assert.ok(!inspection.includes("else if(!page.data){for(let i=0;i<5;i++)"));
 assert.ok(licenses.includes("gate.textContent='';gate.hidden=true;"));
 assert.ok(read('admin/licenses/index.html').includes('<p data-licenses-gate role="status" aria-live="polite" hidden></p>'));
 });


test('Rewards directory augmentation preserves Support Inbox and remains idempotent',async()=>{
 const {augmentRewardsShell}=await import('../tools/render-rewards-shell.mjs');
 const licenses='<div data-admin-directory><section>Club Licenses</a></section>';
 const support='<section data-admin-panel="support"><button data-support-open>Support Inbox</button></section>';
 for(const prefix of [licenses,licenses+support]){
  const result=augmentRewardsShell('admin/index.html',prefix+'</div>',[],String);
  assert.ok(result.startsWith(prefix));
  assert.equal((result.match(/data-admin-panel="rewards"/g)||[]).length,1);
  assert.equal(augmentRewardsShell('admin/index.html',result,[],String),result);
 }
 assert.throws(()=>augmentRewardsShell('admin/index.html','<div data-admin-panel="support"></div>',[],String),/anchor missing or ambiguous/);
});


test('Support confidential review validates exact projection scope and explicit 500-row boundary',async()=>{
 const {validateSupportExportPage,SUPPORT_EXPORT_BYTES}=await import('../assets/admin-support.mjs');
 assert.equal(SUPPORT_EXPORT_BYTES,8*1024*1024);
 const conversation={id:'a'.repeat(8)+'-aaaa-aaaa-aaaa-'+'a'.repeat(12),version:7,correspondent:'synthetic@example.invalid',subject:'Synthetic',status:'OPEN'};
 const {correspondent,subject,status}=conversation;
 const item={direction:'INBOUND',state:'RECEIVED',subject:'Synthetic',body:'<script>literal synthetic text</script>',eventAt:1000,omittedAttachmentCount:0};
 const page={ok:true,reviewRequired:true,conversationId:conversation.id,version:7,conversation:{correspondent,subject,status},offset:0,items:[item,item,item],nextOffset:3,scopeLimitReached:false};
 assert.equal(validateSupportExportPage(page,conversation,0),true);
 assert.equal(validateSupportExportPage({...page,version:8},conversation,0),false);
 assert.equal(validateSupportExportPage({...page,nextOffset:6},conversation,0),false);
 assert.equal(validateSupportExportPage({...page,conversation:{...page.conversation,correspondent:'other@example.invalid'}},conversation,0),false);
 assert.equal(validateSupportExportPage({...page,items:[{...item,state:'UNKNOWN'}]},conversation,0),false);
 assert.equal(validateSupportExportPage({...page,items:[{...item,body:'x'.repeat(131073)}]},conversation,0),false);
 assert.equal(validateSupportExportPage({...page,offset:498,items:[item,item],nextOffset:null},conversation,498),true);
 assert.equal(validateSupportExportPage({...page,offset:498,items:[item,item],nextOffset:null,scopeLimitReached:true},conversation,498),true);
 assert.equal(validateSupportExportPage({...page,offset:498,nextOffset:null,scopeLimitReached:true},conversation,498),false);
 assert.equal(validateSupportExportPage({...page,offset:3,items:[],nextOffset:null},conversation,3),false);
 assert.equal(validateSupportExportPage({...page,scopeLimitReached:true,nextOffset:null},conversation,0),false);
});


test('Support export enforces exact UTF-8 byte budget and rejects oversized multibyte projection rows',async()=>{
 const {fitsSupportExportBytes,validateSupportExportPage,SUPPORT_EXPORT_BYTES:cap}=await import('../assets/admin-support.mjs');
 assert.equal(fitsSupportExportBytes(0,'a'.repeat(cap-1)),true);
 assert.equal(fitsSupportExportBytes(0,'a'.repeat(cap)),true);
 assert.equal(fitsSupportExportBytes(0,'a'.repeat(cap+1)),false);
 assert.equal(fitsSupportExportBytes(cap-4,'😀'),true);
 assert.equal(fitsSupportExportBytes(cap-3,'😀'),false);
 assert.equal(fitsSupportExportBytes(0,'é'.repeat(cap/2)),true);
 assert.equal(fitsSupportExportBytes(0,'é'.repeat(cap/2+1)),false);
 for(const used of [-1,0.5,NaN,cap+1])assert.equal(fitsSupportExportBytes(used,''),false);
 const c={id:'00000000-0000-4000-8000-000000000001',version:501,correspondent:'synthetic@example.invalid',subject:'Synthetic',status:'OPEN'};
 const {correspondent,subject,status}=c;
 const item={direction:'INBOUND',state:'RECEIVED',subject,body:'é'.repeat(65536),eventAt:1000,omittedAttachmentCount:0};
 const data={ok:true,reviewRequired:true,conversationId:c.id,version:c.version,conversation:{correspondent,subject,status},offset:498,items:[item],nextOffset:null,scopeLimitReached:false};
 assert.equal(validateSupportExportPage(data,c,498),true);
 assert.equal(validateSupportExportPage({...data,items:[{...item,body:item.body+'é'}]},c,498),false);
 assert.equal(validateSupportExportPage({...data,items:[item,item]},c,498),true);
 assert.equal(validateSupportExportPage({...data,items:[item,item],scopeLimitReached:true},c,498),true);
});

test('Admin tables link canonical club names and keep other keys as plain text',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const licenses=read('assets/admin-licenses.js'),contracts=read('assets/admin-contracts.js');
 const source=licenses.match(/ function clubLink\(doc,clubKey,name\)\{[\s\S]*?\n \}/)[0];
 const clubLink=new Function(source+';return clubLink')();
 const doc={createElement:tag=>({tag})};
 assert.deepEqual(clubLink(doc,'ENG-40','Club A'),
  {tag:'a',textContent:'Club A',className:'app-world-standing-club-link',href:'/clubs/eng/40/overview'});
 for(const key of ['IT-0','IT-41','XX-1','IT-1/x',null])assert.deepEqual(clubLink(doc,key,'Club B'),{tag:'span',textContent:'Club B'});
 assert.equal((licenses.match(/append\(clubLink\(doc,/g)||[]).length,2);
 assert.ok(licenses.includes('root.fcAdminClubLink=api.clubLink'));
 assert.ok(contracts.includes('win.fcAdminClubLink(doc,p.clubKey,clubLabel)'));
});
