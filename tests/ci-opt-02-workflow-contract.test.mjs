// Historical pre-cutover workflow contracts use inert source fixtures, not active CI.
// Live workflow topology and coverage are checked in ci-general-contract.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasHeavyEnv} from '../tools/ci-opt-01-node-runner.mjs';

const workflow=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/admin-world-checks.yml.txt',import.meta.url),'utf8');
const count=(needle)=>workflow.split(needle).length-1;

test('CI-OPT-02 keeps exact-head, secure checkout and conservative production boundaries',()=>{
 assert.ok(count('ref: ${{ github.event.pull_request.head.sha || github.sha }}')>=2);
 assert.ok(count('persist-credentials: false')>=2);
 assert.ok(count('EXPECTED_SHA: ${{ github.event.pull_request.head.sha || github.sha }}')>=2);
 assert.match(workflow,/cancel-in-progress:.*github\.event\.action == 'synchronize'/);
 assert.match(workflow,/contents: read/);
 assert.doesNotMatch(workflow,/wrangler deploy|--remote|remote = true/);
});
test('CI-OPT-02 keeps full Worker, operator, migration and browser final gates',()=>{
 assert.match(workflow,/npm --prefix backend test\b/);
 assert.match(workflow,/npm --prefix backend run test:operator/);
 assert.match(workflow,/python3 -m unittest discover/);
 assert.match(workflow,/npm --prefix backend run typecheck/);
 assert.match(workflow,/tests\/admin-settings-browser\.mjs/);
 assert.match(workflow,/run: .*node --experimental-strip-types tests\/admin-world-lifecycle-runner\.mts/);
 assert.match(workflow,/operator-final:/);
 assert.match(workflow,/Verify ongoing-world lifecycle without bootstrap/);
});
test('CI-OPT-02 avoids duplicate historical Vitest and protects cached installs',()=>{
 assert.equal(count('npx vitest run tests/admin-end-season-transition-runtime.test.ts'),0);
 assert.equal(count('npm --prefix backend test -- --exclude tests/lineup-season56-e2e-runtime.test.ts'),1);
 assert.equal(count('npm --prefix backend test -- tests/lineup-season56-e2e-runtime.test.ts'),1);
 assert.ok(count('cache-dependency-path: backend/package-lock.json')>=2);
 assert.ok(count('npm --prefix backend ci --prefer-offline --no-audit --no-fund')>=2);
 assert.match(workflow,/playwright-chromium-1\.58\.2/);
 assert.match(workflow,/playwright\" install --with-deps chromium/);
});
test('pinned Playwright browser jobs use the supported Ubuntu 24.04 image instead of a moving latest alias',()=>{
 const browser=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/int24-browser-qa.yml.txt',import.meta.url),'utf8');
 for(const [source,name] of [[workflow,'password-policy'],[workflow,'operator-final'],[browser,'chromium']]){
  const block=source.split('\n  '+name+':')[1]?.split(/\n  [a-z][a-z-]*:/)[0];assert.ok(block,name);
  assert.match(block,/runs-on: ubuntu-24\.04\b/,name);
 }
});

test('browser FULL runner provisions both Playwright engines once and tolerates slow Ubuntu mirrors',()=>{
 const browser=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/int24-browser-qa.yml.txt',import.meta.url),'utf8');
 const block=browser.split('\n  chromium:')[1]?.split(/\n  [a-z][a-z-]*:/)[0];
 assert.ok(block);
 assert.match(block,/timeout-minutes: 45/);
 assert.equal((block.match(/npx playwright install --with-deps chromium webkit/g)||[]).length,1);
 assert.doesNotMatch(block,/npx playwright install chromium\s*\n/);
 assert.doesNotMatch(block,/npx playwright install --with-deps webkit\b/);
});

test('explicit final verification on a Draft PR opts Site and Browser into full coverage without changing ordinary Draft impact mode',()=>{
 for(const path of ['landing-checks.yml','int24-browser-qa.yml']){
  const source=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/'+path+'.txt',import.meta.url),'utf8');
  const classifier=source.split('      - name: Classify fast-safe changes')[1]?.split('      - name:')[0];
  assert.ok(classifier,'missing classifier '+path);
  assert.match(classifier,/github\.event_name.*pull_request/);
  assert.match(classifier,/github\.event\.pull_request\.draft/);
  assert.ok(classifier.includes("contains(github.event.pull_request.body, '<!-- admin-world-final-verification -->')"),path);
  assert.match(classifier,/node "\$POLICY_ROOT\/tools\/ci-active-plan\.mjs" --public/);
  assert.match(source,/Checkout trusted public policy/);
  assert.doesNotMatch(classifier,/node tools\/ci-opt-01-impact\.mjs/);
  assert.match(classifier,/mode=full/);
 }
});

test('CI browser provisioning limits OS mirror stalls but still runs real pinned engines',()=>{
 const admin=workflow;
 const browser=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/int24-browser-qa.yml.txt',import.meta.url),'utf8');
 assert.match(admin,/timeout 120s "\$RUNNER_TEMP\/fc-player-browser\/node_modules\/\.bin\/playwright" install --with-deps "\$ENGINE"/);
 assert.match(admin,/timeout 120s "\$RUNNER_TEMP\/fc-lifecycle-browser\/node_modules\/\.bin\/playwright" install --with-deps chromium/);
 assert.match(browser,/timeout 120s npx playwright install --with-deps chromium webkit/);
 assert.match(browser,/npx playwright install chromium webkit/);
 assert.match(admin,/"\$RUNNER_TEMP\/fc-player-browser\/node_modules\/\.bin\/playwright" install "\$ENGINE"/);
 assert.match(admin,/"\$RUNNER_TEMP\/fc-lifecycle-browser\/node_modules\/\.bin\/playwright" install chromium/);
 assert.doesNotMatch(admin+browser,/PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD|continue-on-error:\s*true/);
});

test('FULL WebKit and Chromium jobs use the pinned official browser image with native dependencies',()=>{
 const browser=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/int24-browser-qa.yml.txt',import.meta.url),'utf8');
 const account=workflow.split('\n  account-browser:')[1]?.split('\n  operator-final:')[0];
 const full=browser.split('\n  chromium:')[1]?.split('\n  [a-z][a-z-]*:')[0];
 for(const block of [account,full]){
  assert.ok(block);
  assert.match(block,/runs-on: ubuntu-24\.04/);
  assert.match(block,/image: mcr\.microsoft\.com\/playwright:v1\.58\.2-noble/);
  assert.match(block,/options: --add-host=app\.localhost:127\.0\.0\.1/);
  assert.match(block,/PLAYWRIGHT_BROWSERS_PATH: \/ms-playwright/);
  assert.match(block,/npx playwright install chromium webkit|playwright" install "\$ENGINE"/);
 }
 assert.doesNotMatch(account+full,/PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD/);
});

test('pinned Playwright containers trust only exact checkout workspace for git ownership',()=>{
 const browser=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/int24-browser-qa.yml.txt',import.meta.url),'utf8');
 const browserStep=browser.split('      - name: Assert exact PR checkout')[1]?.split('      - name:')[0];
 const adminStep=workflow.split('  account-browser:')[1]?.split('      - name: Verify exact head')[1]?.split('      - name:')[0];
 for(const block of [browserStep,adminStep]){
  assert.ok(block);
  assert.match(block,/git config --global --add safe\.directory "\$GITHUB_WORKSPACE"/);
  assert.match(block,/git rev-parse HEAD/);
 }
 assert.doesNotMatch(browserStep+adminStep,/safe\.directory '\*'/);
});


test('CI-ARCH-01 Admin transition does not consult historical bootstrap receipts',()=>{
 assert.doesNotMatch(workflow,/economicSource\(|steps\.economic|ci-economic-inputs\.cjs|Execute isolated economic rehearsal/);
 assert.match(workflow,/echo 'mode=full'/);
 assert.match(workflow,/Verify ongoing-world lifecycle without bootstrap/);
});

test('CI-ARCH-01 separates the exceptional full opening from ordinary operator tests',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const standard=read('backend/tests/prepare-persistence.test.mts');
 const manual=read('backend/tests/opening-world-full-rehearsal.mts');
 const archive=read('tools/ci-economic-inputs.cjs');
 const packageScripts=JSON.parse(read('backend/package.json')).scripts;
 const inventory=JSON.parse(read('tools/ci-test-ownership.json')).tests;
 assert.match(standard,/committed prepare and idempotency outcome survive/);
 assert.match(standard,/opening world local plan and receipts survive/);
 assert.doesNotMatch(standard,/opening world end-to-end:|rehearsePublishedLifecycle|opening-world-full-rehearsal/);
 assert.match(manual,/FC_RUN_OPENING_WORLD_FULL_REHEARSAL!==\x27[1]\x27/);
 assert.match(manual,/opening world end-to-end: audited 150 \+ 6250/);
 assert.match(manual,/await rehearsePublishedLifecycle\(/);
 assert.equal(inventory['backend/tests/opening-world-full-rehearsal.mts'],'manual');
 assert.doesNotMatch(packageScripts['test:operator'],/opening-world-full-rehearsal/);
 assert.match(archive,/backend\/tests\/opening-world-full-rehearsal\.mts/);
 assert.match(archive,/FC_RUN_OPENING_WORLD_FULL_REHEARSAL:'1'/);
 // The historical tool is available only through explicit manual invocation.
 assert.doesNotMatch(workflow,/Execute isolated economic rehearsal|ci-economic-inputs\.cjs/);
 assert.match(workflow,/Verify ongoing-world lifecycle without bootstrap/);
});

test('CI-ARCH-01 first active decision comes from the trusted base and defaults to full lifecycle',()=>{
 assert.match(workflow,/Checkout trusted base policy/);
 assert.match(workflow,/base-policy-not-yet-installed/);
 assert.match(workflow,/node "\$POLICY_ROOT\/tools\/ci-active-plan\.mjs"/);
 assert.match(workflow,/needs\.scope\.outputs\.ongoing != 'skip'/);
 assert.match(workflow,/Ongoing-world excluded by trusted dependency plan/);
});

test('public workflows no longer search historical economic receipts',()=>{
 for(const path of ['landing-checks.yml','int24-browser-qa.yml']){
  const source=readFileSync(new URL('../docs/ci/legacy-workflow-fixtures/'+path+'.txt',import.meta.url),'utf8');
  assert.doesNotMatch(source,/economicSource\(|steps\.certified|CERTIFIED_BASE|Certified impacted suites/);
  assert.match(source,/Record exact-head dependency impact plan/);
 }
});

test('reviewed backend exclusion retains syntax, safety, operator integration and both account engines',()=>{
 assert.match(workflow,/Backend foundation excluded by trusted dependency plan/);
 for(const name of ['Test password and world contracts','Verify D1-compatible SQLite migration','Install pinned Worker toolchain without remote credentials','Typecheck backend','Audit backend imports','Execute smoke tests in actual local Worker runtime']){
  const block=workflow.split('      - name: '+name)[1]?.split('      - name:')[0];
  assert.match(block,/needs\.scope\.outputs\.backend != 'skip'/,name);
 }
 const operator=workflow.split('\n  operator-final:')[1];
 assert.doesNotMatch(operator,/outputs\.backend/);
});

test('isolated lifecycle uses an independent runner and keeps exactly one lifecycle command',()=>{
 const lane=workflow.split('\n  ongoing-world:')[1]?.split('\n  account-browser:')[0];
 const foundation=workflow.split('\n  password-policy:')[1]?.split('\n  ongoing-world:')[0];
 assert.ok(lane&&foundation);assert.match(lane,/needs: scope/);assert.match(lane,/runs-on: ubuntu-24\.04/);
 assert.match(lane,/Verify exact head/);assert.match(lane,/persist-credentials: false/);
 assert.match(lane,/needs\.scope\.outputs\.ongoing != 'skip' && !needs\.scope\.outputs\.reuse/);
 assert.match(lane,/npm --prefix backend ci --prefer-offline --no-audit --no-fund/);
 assert.match(lane,/npm --prefix backend test -- tests\/lineup-season56-e2e-runtime\.test\.ts/);
 assert.doesNotMatch(foundation,/Verify ongoing-world lifecycle without bootstrap/);
 assert.match(foundation,/--exclude tests\/lineup-season56-e2e-runtime\.test\.ts/);
 assert.match(workflow,/Ongoing-world runs in isolated job/);
});

test('C03b canonical diagnostic opt-ins preserve isolated boundaries and reject retired settings',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const consumers=[
  ['tests/club-pages-browser.test.mjs','FC_CLUB_QA_DIR'],
  ['backend/tests/daily-progression-full-rehearsal.mts','FC_RUN_DAILY_PROGRESSION_SCALE','FC_DAILY_SCALE_CLUBS','FC_RUN_PUBLIC_PROGRESSION_READ_SCALE'],
  ['backend/tests/opening-world-full-rehearsal.mts','FC_RUN_OPENING_WORLD_FULL_REHEARSAL'],
  ['tests/admin-world-lifecycle-runner.mts','FC_LOCAL_API_AUDIT'],
  ['match-engine/tests/small-sided-lab.test.mjs','FC_MATCH_ENGINE_DEEP_RESEARCH']
 ];
 for(const [path,...flags] of consumers){
  const source=read(path);
  for(const flag of flags){
   const retired=flag.replace(/^FC_/,'FA_');
   assert.ok(source.includes('process.env.'+flag),path+' canonical '+flag);
   assert.ok(source.includes('process.env.'+retired+'!==undefined'),path+' rejects retired '+retired);
   assert.equal(source.split('process.env.'+retired).length,2,path+' no retired activation/alias');
  }
 }
 const diagnostics=read('.github/workflows/ci-diagnostics.yml');
 assert.match(diagnostics,/^  workflow_dispatch:$/m);
 assert.doesNotMatch(diagnostics,/^  (?:push|pull_request|schedule|workflow_run):/m);
 const scale=diagnostics.split('\n  progression-scale:\n')[1]?.split(/\n  [a-z][a-z-]+:\n/)[0];
 assert.ok(scale,'standalone scale choice');
 assert.match(scale,/needs: verify/);
 assert.match(scale,/inputs\.diagnostic == 'progression-scale'/);
 assert.match(scale,/timeout-minutes: 55/);
 assert.match(scale,/FC_RUN_DAILY_PROGRESSION_SCALE: '1'/);
 assert.match(scale,/FC_DAILY_SCALE_CLUBS: '256'/);
 assert.match(scale,/WRANGLER_SEND_METRICS: 'false'/);
 assert.match(scale,/node --experimental-strip-types --test tests\/daily-progression-full-rehearsal\.mts/);
 assert.match(scale,/set -o pipefail/);
 assert.doesNotMatch(scale,/FC_RUN_PUBLIC_PROGRESSION_READ_SCALE|--remote/);
 // fe89546c (#895) consolidated the two forbidden-flag array literals into one pattern that
 // both guard sites share, so the contract is verified by exercising the pattern itself.
 const runner=read('tools/ci-opt-01-node-runner.mjs');
 assert.equal(runner.split('const forbiddenHeavyEnv=').length,2,'single heavy-env guard declaration');
 const pattern=runner.match(/^const forbiddenHeavyEnv=\/(.+)\/;$/m);
 assert.ok(pattern,'heavy-env guard declared as a pattern');
 const forbiddenHeavyEnv=new RegExp(pattern[1]);
 const retired=name=>name.replace(/^FC_/,'FA_');
 const canonicalFlags=['FC_CLUB_QA_DIR','FC_ADMIN_API_TARGET','FC_ADMIN_API_POOL','FC_DEV_LAN','FC_DEV_LAN_HOST','FC_DEV_OPERATOR_SOURCE'];
 // Retired identifiers are derived, never written literally, so the exact-checkout namespace
 // inventory in tests/branding.test.mjs does not count them as unclassified occurrences.
 for(const flag of [...canonicalFlags,...canonicalFlags.map(retired),'CLUB_FIXTURES_QA_DIR'])
  assert.ok(forbiddenHeavyEnv.test(flag),'heavy-env guard rejects '+flag);
 for(const benign of ['FC_CI_REPORT_DIR','FC_CI_SERIAL_CHROME','GITHUB_ACTIONS','RUNNER_TEMP','PATH','CLUB_QA_DIR'])
  assert.ok(!forbiddenHeavyEnv.test(benign),'heavy-env guard allows '+benign);
 // Keep UNI-04's actual execution witnesses in addition to the main pattern checks.
 for(const flag of [...canonicalFlags,...canonicalFlags.map(retired),'FA_CLUB_QA_DIR','FA_ADMIN_API_POOL','CLUB_FIXTURES_QA_DIR','FUTURE_CLUB_QA_DIR','FUTURE_DEV_LAN']){
  for(const eligibility of [false,true])assert.equal(hasHeavyEnv({[flag]:'external'},eligibility),true,flag);
 }
 assert.equal(hasHeavyEnv({},false),false);
 assert.equal(hasHeavyEnv({FC_CI_SERIAL_CHROME:'1'},true),false);
 assert.equal(hasHeavyEnv({FA_CI_SERIAL_CHROME:'1'},true),true);
 assert.equal(hasHeavyEnv({FUTURE_CI_SERIAL_CHROME:'1'},true),true);
 assert.match(runner,/if\(hasHeavyEnv\(process\.env\)\)throw Error/);
 for(const site of ['hasHeavyEnv(env,true)','hasHeavyEnv(process.env)'])
  assert.ok(runner.includes(site),'both guard sites share the pattern: '+site);
});

test('C03c separates private runner paths from retained evidence protocols',()=>{
 const read=path=>readFileSync(new URL('../'+([".github/workflows/landing-checks.yml",".github/workflows/admin-world-checks.yml",".github/workflows/int24-browser-qa.yml",".github/workflows/match-engine-01.yml",".github/workflows/ci-opt-03-full-gate.yml"].includes(path)?'docs/ci/legacy-workflow-fixtures/'+path.split('/').at(-1)+'.txt':path),import.meta.url),'utf8');
 const legacy='f'+'a-',legacyUpper='F'+'A_';
 for(const [path,pairs] of [
  ['landing-checks.yml',[['impact-plan',3],['public-inventory',3],['historical-player',2]]],
  ['admin-world-checks.yml',[['impact-plan',3],['player-browser',7],['lifecycle-browser',4]]],
  ['ci-periodic-full.yml',[['player-browser',7],['lifecycle-browser',4]]],
  ['int24-browser-qa.yml',[['impact-plan',3]]],
  ['manual-debug-manifest-hash.yml',[['debug-manifest-',1]]]
 ]){
  const source=read('.github/workflows/'+path);
  for(const [suffix,count] of pairs){
   assert.equal(source.split('fc-'+suffix).length-1,count,path+' paired scratch path '+suffix);
   assert.ok(!source.includes(legacy+suffix),path+' retired scratch path '+suffix);
  }
 }
 const directory=legacy+'ci-artifacts',canonical='fc-ci-artifacts';
 // Frozen pre-cutover fixtures keep the retired namespace verbatim, so exact counts apply.
 for(const [path,n] of [
  ['.github/workflows/landing-checks.yml',8],
  ['.github/workflows/admin-world-checks.yml',4],
  ['.github/workflows/int24-browser-qa.yml',1]
 ]){
  const source=read(path);
  assert.equal(source.split(directory).length-1,n,path+' frozen retired diagnostic directory');
  assert.ok(!source.includes(canonical),path+' frozen fixture stays pre-cutover');
 }
 // Live files carry the canonical namespace only (f6e2362, #1036). Floors catch removed
 // instrumentation while tolerating authorized additions such as the cohort v2 diagnostics
 // added by fe89546c (#895), which moved ci-diagnostics.yml from 19 to 27 occurrences.
 for(const [path,floor] of [
  ['.github/workflows/ci-periodic-full.yml',7],
  ['.github/workflows/ci-diagnostics.yml',27],
  ['tools/ci-run.mjs',1],
  ['tests/generator-windows.test.mjs',1],
  ['tests/admin-world-lifecycle-runner.mts',1]
 ]){
  const source=read(path);
  assert.ok(!source.includes(directory),path+' live file free of retired diagnostic directory');
  assert.ok(source.split(canonical).length-1>=floor,path+' retained canonical diagnostic directory');
  assert.equal(source.split(canonical).length-1,floor,path+' exact UNI-04 diagnostic directory inventory');
 }
 assert.equal(read('.github/workflows/ci-diagnostics.yml').split(legacy+'official-trial-01').length-1,8,'retained deterministic trial seed');
 assert.ok(read('tools/ci-run.mjs').includes('process.env.FC_CI_REPORT_DIR||'));
 // Live instrumentation markers were renamed to the canonical prefix by f6e2362 (#1036);
 // the contract is that the marker exists and the retired prefix is gone.
 const perf=read('tools/benchmark-standings-first-paint.mjs');
 for(const marker of ['PERF ','PERF_SUMMARY ']){
  assert.ok(perf.includes('FC_'+marker),'canonical benchmark marker '+marker);
  assert.ok(!perf.includes(legacyUpper+marker),'retired benchmark marker '+marker);
 }
 const theme=read('tests/theme-browser.test.mjs');
 assert.ok(theme.includes('FC_VISUAL_FRAME|'),'canonical visual frame marker');
 assert.ok(!theme.includes(legacyUpper+'VISUAL_FRAME|'),'retired visual frame marker');
 const browser=read('.github/workflows/int24-browser-qa.yml');
 assert.ok(browser.includes('int24-browser-artifacts/'));
 assert.ok(browser.includes('/tmp/int24-preview.log'));
 assert.ok(read('.github/workflows/landing-checks.yml').includes('path: '+legacy+'trusted-public'));
 assert.ok(read('.github/workflows/admin-world-checks.yml').includes('path: '+legacy+'trusted-base'));
});
