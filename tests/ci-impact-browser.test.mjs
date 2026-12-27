import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {GROUPS,importsOf,selectGroups} from '../tools/ci-impact-browser.mjs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');

test('a change selects the browser suites of the pages it touches',()=>{
 for(const [files,groups] of [
  [['docs/README.md'],[]],[['backend/src/http-player.ts'],[]],
  [['assets/admin-settings.js'],['admin']],[['kit-editor/editor.mjs'],['admin']],[['kit-editor/kit-model.mjs'],['admin','site']],
  [['assets/competition-page.js'],['site']],[['data/clubs.json'],['admin','site']],
  [['assets/app.css'],['admin','site']],[['templates/app-page.html'],['admin','site']],
  [['tools/dev-standings-preview.mjs'],['admin','site']],[['.github/workflows/ci-periodic-full.yml'],['admin','site']],
  [['tests/admin-settings-browser.mjs'],['admin']],[['tests/competition-player-stats-browser.mjs'],['site']]
 ])assert.deepEqual(selectGroups(files),groups,files.join());
});
test('every selected suite exists and is also part of the nightly run',()=>{
 const nightly=read('.github/workflows/ci-periodic-full.yml');
 for(const {suites} of Object.values(GROUPS))for(const {file} of suites){
  assert.ok(existsSync(new URL('../'+file,import.meta.url)),file);assert.ok(nightly.includes(file),file);
 }
 assert.ok(importsOf('tests/admin-settings-browser.mjs').has('tests/kit-editor-browser.mjs'));
});
test('the pull-request browser lane runs the selector and fails with it',()=>{
 const lane=read('.github/workflows/ci-general.yml').split('\n  browser:\n')[1].split('\n  result:\n')[0];
 const step=lane.split('      - name: Browser suites of the changed areas\n')[1].split('\n      - ')[0];
 assert.match(step,/run: node tools\/ci-impact-browser\.mjs/);assert.doesNotMatch(step,/continue-on-error|\|\| true/);
 assert.match(step,/FC_IMPACT_BASE: \$\{\{ github\.event\.pull_request\.base\.sha \|\| 'origin\/main' \}\}/);
});
