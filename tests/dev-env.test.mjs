import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
 REPO_ROOT,
 PROFILES,
 readExpectedNodeMajor,
 readPinnedPlaywrightVersion,
 detectProfileFromFiles,
 resolveProfile,
 checkNodeComponent,
 checkNpmPackageDir,
 checkBrowserComponent,
 checkEnvironment,
 setupEnvironment,
} from '../tools/dev-env.mjs';

function makeTempWorkspace() {
 const dir = mkdtempSync(join(tmpdir(), 'fc-dev-env-'));
 writeFileSync(join(dir, '.nvmrc'), '22\n');
 mkdirSync(join(dir, '.github', 'workflows'), {recursive: true});
 writeFileSync(
  join(dir, '.github', 'workflows', 'ci-general.yml'),
  'npm install --no-save --no-package-lock --no-bin-links playwright@1.58.2\n'
 );
 mkdirSync(join(dir, 'backend'), {recursive: true});
 writeFileSync(
  join(dir, 'backend', 'package.json'),
  JSON.stringify({dependencies: {argon2id: '1.0.1'}, devDependencies: {wrangler: '4.153.0', typescript: '5.9.3', vitest: '4.1.11'}})
 );
 writeFileSync(
  join(dir, 'backend', 'package-lock.json'),
  JSON.stringify({
   packages: {
    'node_modules/argon2id': {version: '1.0.1'},
    'node_modules/wrangler': {version: '4.153.0'},
    'node_modules/typescript': {version: '5.9.3'},
    'node_modules/vitest': {version: '4.1.11'},
   },
  })
 );
 mkdirSync(join(dir, 'match-engine'), {recursive: true});
 writeFileSync(
  join(dir, 'match-engine', 'package.json'),
  JSON.stringify({dependencies: {'@dimforge/rapier3d-deterministic-compat': '0.21.0'}})
 );
 writeFileSync(
  join(dir, 'match-engine', 'package-lock.json'),
  JSON.stringify({
   packages: {
    'node_modules/@dimforge/rapier3d-deterministic-compat': {version: '0.21.0'},
   },
  })
 );
 return dir;
}

function seedInstalledPackage(nmDir, name, version) {
 const pkgDir = join(nmDir, ...name.split('/'));
 mkdirSync(pkgDir, {recursive: true});
 writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({name, version}));
}

test('repo environment metadata pins Node 22, Playwright version, .agents/environment.json, and .gitignore', () => {
 assert.equal(readExpectedNodeMajor(REPO_ROOT), 22);
 assert.match(readPinnedPlaywrightVersion(REPO_ROOT), /^\d+\.\d+\.\d+$/);

 const envJsonPath = join(REPO_ROOT, '.agents', 'environment.json');
 assert.equal(existsSync(envJsonPath), true, 'missing .agents/environment.json');
 const envJson = JSON.parse(readFileSync(envJsonPath, 'utf8'));
 assert.equal(typeof envJson.install, 'string');
 assert.match(envJson.install, /node tools\/dev-env\.mjs setup/);
 assert.doesNotMatch(envJson.install, /wrangler\s+deploy|d1\s+migrations|dev:shared/i);

 const gitignore = readFileSync(join(REPO_ROOT, '.gitignore'), 'utf8');
 for (const entry of ['node_modules/', 'backend/node_modules/', 'backend/.wrangler/', 'match-engine/node_modules/', '.dev.vars', '.dev.vars.*', 'backend/.dev.vars', 'backend/.dev.vars.*', '.env', '.env.*', '*.pem', '*.key']) {
  assert.ok(gitignore.split(/\r?\n/).includes(entry), `missing ${entry} in .gitignore`);
 }
});

test('detectProfileFromFiles mirrors CI path classification', () => {
 assert.equal(detectProfileFromFiles([]).profile, 'backend');
 assert.equal(detectProfileFromFiles(['README.md', 'docs/local-environment.md', 'AGENTS.md']).profile, 'docs');
 assert.equal(detectProfileFromFiles(['backend/src/index.ts']).profile, 'backend');
 assert.equal(detectProfileFromFiles(['match-engine/src/core.mjs']).profile, 'engine');
 assert.equal(detectProfileFromFiles(['assets/app.js', 'tests/app-home.test.mjs']).profile, 'browser');
 assert.equal(detectProfileFromFiles(['backend/src/index.ts', 'assets/app.js']).profile, 'full');
 assert.equal(detectProfileFromFiles(['.github/workflows/ci-general.yml']).profile, 'full');
 assert.throws(() => resolveProfile('nonexistent'), /Unknown profile/);
 assert.deepEqual(Object.keys(PROFILES), ['docs', 'backend', 'engine', 'browser', 'full']);
});

test('read-only check detects missing dependencies without creating files', () => {
 const dir = makeTempWorkspace();
 try {
  const report = checkEnvironment({profile: 'full', root: dir, platform: 'linux'});
  assert.equal(report.ok, false);
  const byComp = Object.fromEntries(report.results.map(r => [r.component, r]));
  assert.equal(byComp.node.status, 'ok');
  assert.equal(byComp.backend.status, 'missing');
  assert.equal(byComp['match-engine'].status, 'missing');
  assert.equal(byComp.browser.status, 'missing');
  assert.equal(existsSync(join(dir, 'node_modules')), false);
  assert.equal(existsSync(join(dir, 'backend', 'node_modules')), false);
  assert.equal(existsSync(join(dir, 'match-engine', 'node_modules')), false);
 } finally {
  rmSync(dir, {recursive: true, force: true});
 }
});

test('check detects lockfile version mismatches and root node_modules symlinks', () => {
 const dir = makeTempWorkspace();
 try {
  const backendNm = join(dir, 'backend', 'node_modules');
  seedInstalledPackage(backendNm, 'argon2id', '1.0.1');
  seedInstalledPackage(backendNm, 'wrangler', '4.0.0');
  seedInstalledPackage(backendNm, 'typescript', '5.9.3');
  seedInstalledPackage(backendNm, 'vitest', '4.1.11');
  mkdirSync(join(backendNm, '.bin'), {recursive: true});
  for (const bin of ['wrangler', 'tsc', 'vitest']) writeFileSync(join(backendNm, '.bin', bin), '');

  const backendCheck = checkNpmPackageDir('backend', {root: dir, requiredBins: ['wrangler', 'tsc', 'vitest'], platform: 'linux'});
  assert.equal(backendCheck.status, 'mismatch');
  assert.match(backendCheck.detail, /wrangler@4\.0\.0 \(expected 4\.153\.0\)/);

  const rootNm = join(dir, 'node_modules');
  seedInstalledPackage(rootNm, 'playwright', '1.58.2');
  mkdirSync(join(rootNm, '.bin'), {recursive: true});
  symlinkSync(join(rootNm, 'playwright', 'package.json'), join(rootNm, '.bin', 'playwright'));
  const browserCheck = checkBrowserComponent({root: dir, platform: 'linux'});
  assert.equal(browserCheck.status, 'mismatch');
  assert.match(browserCheck.detail, /symlink/);

  const nodeMismatch = checkNodeComponent({root: dir, nodeVersion: '20.11.0'});
  assert.equal(nodeMismatch.status, 'mismatch');
 } finally {
  rmSync(dir, {recursive: true, force: true});
 }
});

test('setup skips already-satisfied lockfile packages and runs exact commands only when missing', () => {
 const dir = makeTempWorkspace();
 try {
  const calls = [];
  const fakeRunner = (cmd, args) => {
   calls.push([cmd, ...args]);
   if (args.includes('backend')) {
    const nm = join(dir, 'backend', 'node_modules');
    seedInstalledPackage(nm, 'argon2id', '1.0.1');
    seedInstalledPackage(nm, 'wrangler', '4.153.0');
    seedInstalledPackage(nm, 'typescript', '5.9.3');
    seedInstalledPackage(nm, 'vitest', '4.1.11');
    mkdirSync(join(nm, '.bin'), {recursive: true});
    for (const bin of ['wrangler', 'tsc', 'vitest']) writeFileSync(join(nm, '.bin', bin), '');
   } else if (args.includes('match-engine')) {
    seedInstalledPackage(join(dir, 'match-engine', 'node_modules'), '@dimforge/rapier3d-deterministic-compat', '0.21.0');
   }
  };

  const first = setupEnvironment({profile: 'backend', root: dir, platform: 'linux', runner: fakeRunner});
  assert.equal(first.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ['npm', '--prefix', 'backend', 'ci', '--prefer-offline', '--no-audit', '--no-fund']);

  const second = setupEnvironment({profile: 'backend', root: dir, platform: 'linux', runner: fakeRunner});
  assert.equal(second.ok, true);
  assert.equal(calls.length, 1, 'second setup must not reinstall already-satisfied dependencies');
  assert.deepEqual(second.actions, [{component: 'backend', action: 'skipped', reason: 'already satisfied'}]);

  const engineRun = setupEnvironment({profile: 'engine', root: dir, platform: 'linux', runner: fakeRunner});
  assert.equal(engineRun.ok, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], ['npm', '--prefix', 'match-engine', 'ci', '--prefer-offline', '--no-audit', '--no-fund']);
 } finally {
  rmSync(dir, {recursive: true, force: true});
 }
});
