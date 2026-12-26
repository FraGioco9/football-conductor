import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planPublicFiles,isAllowlistedPublicPath,publicRequestFile} from '../tools/publication-guard.mjs';
import '../assets/world-calendar-model.js';
import '../assets/world-clock-adapter.js';

test('ARCH-CLEAN-02 security: public request paths allow only approved training and admin routes',()=>{
  for(const path of ['/clubs/it/1/training','/clubs/eng/40/training'])assert.equal(publicRequestFile(path),'clubs/_training/index.html');
  for(const path of ['/clubs/it/41/training','/clubs/it/01/training','/clubs/zz/1/training'])assert.equal(isAllowlistedPublicPath(publicRequestFile(path)),false,path);
  assert.equal(publicRequestFile('/admin/monitoring'),'admin/monitoring/index.html');
  assert.equal(isAllowlistedPublicPath(publicRequestFile('/admin/monitoring')),true);
  assert.equal(isAllowlistedPublicPath(publicRequestFile('/admin/monitoring-extra')),false);
  assert.equal(publicRequestFile('/admin/matches'),'admin/matches/index.html');
  assert.equal(isAllowlistedPublicPath(publicRequestFile('/admin/matches')),true);
  assert.equal(isAllowlistedPublicPath(publicRequestFile('/admin/matches-extra')),false);
});

test('ARCH-CLEAN-02 security: public plan excludes DEV, repository tooling, and tests',()=>{
  const files=planPublicFiles();
  assert.ok(files.length>0);
  for(const file of files){
    assert.equal(isAllowlistedPublicPath(file),true,file);
    assert.doesNotMatch(file,/^(?:__f[ac]_dev__|tools|tests|docs|\.github)\//);
  }
  assert.equal(isAllowlistedPublicPath('tools/dev-world-clock.mjs'),false);
  assert.equal(isAllowlistedPublicPath('tests/arch-clean-02-security.test.mjs'),false);
});

test('ARCH-CLEAN-02 security: invalid routes do not resolve to publishable files',()=>{
  for(const route of ['/competitions/it-3/overview','/clubs/it/41/stats','/competitions/it-1/unknown','/profile/ab','/profile/Agent%30','/profile/a/b','/profile/Agent-01']){
    assert.equal(isAllowlistedPublicPath(publicRequestFile(route)),false,route);
  }
});

test('ARCH-CLEAN-02 security: read-only world clock refuses untrusted event lifecycle',()=>{
  const adapter=globalThis.fcWorldClockAdapter;
  assert.ok(adapter);
  const snapshot={source:{kind:'dev',reference:'test only'},current:{season:1,day:17}};
  assert.equal(adapter.normalize(snapshot).eventStates.length,0);
  assert.throws(()=>adapter.normalize({...snapshot,eventStates:[{eventId:'any',competitionId:'int-1',status:'completed'}]}));
});
