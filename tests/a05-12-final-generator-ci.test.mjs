import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const root=new URL('../',import.meta.url);
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('A05-12: generated pages remain byte-equivalent to the checked-in shell',()=>{
 const p=spawnSync(process.execPath,['tools/generate-app-pages.mjs','--check'],{cwd:root,encoding:'utf8',timeout:120000});
 // A drift failure stays a failure. On the existing exact-head CI only, record
 // reproducible canonical output differences from a clean isolated Git worktree.
 if(p.status!==0&&process.env.GITHUB_ACTIONS==='true'&&/Generated output differs from checked-in file/.test(p.stderr||'')){
  const diagnostic=spawnSync(process.execPath,['tools/diagnose-generated-drift.mjs'],{cwd:root,encoding:'utf8',timeout:240000,maxBuffer:16*1024*1024});
  if(diagnostic.stdout)console.log(diagnostic.stdout.trimEnd());
  if(diagnostic.status!==0)console.log('GEN_DRIFT_DIAGNOSTIC_FAILED '+(diagnostic.error?.message||diagnostic.status));
 }
 assert.equal(p.status,0,p.stderr||p.stdout||p.error?.message);
 assert.match(p.stdout,/Static HTML matches checked-in pages/);
});

test('A05-12: exact-head Node and Chromium CI remain mandatory and non-publishing',()=>{
 const general=read('.github/workflows/ci-general.yml');
 const full=read('.github/workflows/ci-periodic-full.yml');
 assert.match(general,/Verify exact source/);
 assert.match(general,/tools\/generate-app-pages\.mjs --check/);
 assert.match(general,/tools\/ci-general-browser\.mjs/);
 for(const name of ['ongoing-world','account-browser','operator-final','match-engine','browser','parity'])
  assert.match(full.split('\n  '+name+':\n')[1]?.split(/\n  [a-z][a-z-]*:\n/)[0],/test "\$\(git rev-parse HEAD\)" = "\$EXPECTED(?:_SHA)?"/,name);
 assert.match(general,/node tools\/ci-general\.mjs site/);
 assert.match(full,/tests\/int24-browser-qa\.mjs/);
 assert.doesNotMatch(general+full,/vercel deploy|supabase db push/);
});

test('A05-12: final WORLD-TIME and DEV guard regression suites are present',()=>{
 for(const p of ['tests/a05-07-world-equivalence.test.mjs','tests/a05-08-dev-world-integration.test.mjs','tests/a05-10-final-consumer-evidence.test.mjs','tests/a05-11-dev-publication-boundaries.test.mjs']){
  assert.match(read(p),/test\(/,p);
 }
});
