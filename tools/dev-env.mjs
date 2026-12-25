// Shared, idempotent, cross-platform development environment check and setup tool.
// Read-only `check` never installs or writes files; `setup` installs only missing
// or mismatched lockfile/pinned components and never touches remote D1 or deploys.
import {accessSync, constants as fsConstants, existsSync, lstatSync, readdirSync, readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_NODE_MAJOR = 22;
export const FALLBACK_PLAYWRIGHT_VERSION = '1.58.2';

export const PROFILES = Object.freeze({
 docs: Object.freeze({
  description: 'Documentation and code review (Node.js 22 only)',
  components: Object.freeze(['node']),
 }),
 backend: Object.freeze({
  description: 'Backend contracts, typecheck, and isolated local Worker/D1 (Wrangler + lockfile deps)',
  components: Object.freeze(['node', 'backend']),
 }),
 engine: Object.freeze({
  description: 'Match Engine and physics simulations (match-engine lockfile deps)',
  components: Object.freeze(['node', 'engine']),
 }),
 browser: Object.freeze({
  description: 'Frontend and browser QA (pinned Playwright + Chromium, no root symlinks)',
  components: Object.freeze(['node', 'browser']),
 }),
 full: Object.freeze({
  description: 'Complete validation (Node.js 22 + backend + match-engine + Playwright/Chromium)',
  components: Object.freeze(['node', 'backend', 'engine', 'browser']),
 }),
});

export function readExpectedNodeMajor(root = REPO_ROOT) {
 const nvmrcPath = join(root, '.nvmrc');
 if (existsSync(nvmrcPath)) {
  const raw = readFileSync(nvmrcPath, 'utf8').trim();
  const match = /^v?(\d+)/.exec(raw);
  if (match) return Number(match[1]);
 }
 return DEFAULT_NODE_MAJOR;
}

export function readPinnedPlaywrightVersion(root = REPO_ROOT) {
 const workflowPath = join(root, '.github', 'workflows', 'ci-general.yml');
 if (existsSync(workflowPath)) {
  const content = readFileSync(workflowPath, 'utf8');
  const match = /playwright@(\d+\.\d+\.\d+)/.exec(content);
  if (match) return match[1];
 }
 return FALLBACK_PLAYWRIGHT_VERSION;
}

// Mirrors the path classification in .github/workflows/ci-general.yml so local
// and cloud agents can request only the components needed for their changes.
export function detectProfileFromFiles(files = []) {
 const list = files.map(f => String(f || '').trim().replace(/\\/g, '/')).filter(Boolean);
 if (list.length === 0) return {profile: 'backend', reason: 'no changed files detected (defaulting to backend)'};
 let needsBackend = false;
 let needsEngine = false;
 let needsBrowser = false;
 let docsOnly = true;
 for (const file of list) {
  const isRootOrDocsMd =
   file.startsWith('docs/') ||
   file === 'README.md' ||
   file === 'CLAUDE.md' ||
   file === 'AGENTS.md' ||
   file.startsWith('LICENSE') ||
   file.startsWith('CHANGELOG') ||
   (!file.includes('/') && file.endsWith('.md'));
  if (isRootOrDocsMd) continue;
  if (file.startsWith('.github/workflows/') || file.startsWith('tools/ci-')) {
   return {profile: 'full', reason: 'CI infrastructure changed'};
  }
  if (file.startsWith('backend/')) {
   needsBackend = true;
   docsOnly = false;
   continue;
  }
  if (file.startsWith('match-engine/')) {
   needsEngine = true;
   docsOnly = false;
   continue;
  }
  if (
   file.startsWith('tests/') ||
   file.startsWith('templates/') ||
   file.startsWith('tools/generate-') ||
   file.startsWith('assets/') ||
   file.startsWith('data/') ||
   file.endsWith('.html') ||
   file.endsWith('.css')
  ) {
   needsBrowser = true;
   docsOnly = false;
   continue;
  }
  return {profile: 'full', reason: `mixed or general path changed (${file})`};
 }
 if (docsOnly) return {profile: 'docs', reason: 'documentation-only changes'};
 const areas = [needsBackend && 'backend', needsEngine && 'engine', needsBrowser && 'browser'].filter(Boolean);
 if (areas.length === 1) return {profile: areas[0], reason: `changes scoped to ${areas[0]}`};
 return {profile: 'full', reason: `multiple areas changed (${areas.join(', ')})`};
}

export function listGitChangedFiles(root = REPO_ROOT) {
 const files = new Set();
 const diff = spawnSync('git', ['diff', '--name-only', 'origin/main...HEAD'], {cwd: root, encoding: 'utf8'});
 if (diff.status === 0 && diff.stdout) {
  for (const line of diff.stdout.split(/\r?\n/)) if (line.trim()) files.add(line.trim());
 }
 const status = spawnSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'});
 if (status.status === 0 && status.stdout) {
  for (const line of status.stdout.split(/\r?\n/)) {
   const entry = line.slice(3).trim();
   if (entry) files.add(entry.includes(' -> ') ? entry.split(' -> ').pop() : entry);
  }
 }
 return [...files];
}

export function resolveProfile(name, {root = REPO_ROOT, files} = {}) {
 if (name === 'auto') {
  const changed = files ?? listGitChangedFiles(root);
  const detected = detectProfileFromFiles(changed);
  return {name: detected.profile, reason: detected.reason, ...PROFILES[detected.profile]};
 }
 if (!Object.hasOwn(PROFILES, name)) {
  throw new Error(`Unknown profile "${name}". Expected one of: ${Object.keys(PROFILES).join(', ')}, auto`);
 }
 return {name, reason: null, ...PROFILES[name]};
}

export function checkNodeComponent({root = REPO_ROOT, nodeVersion = process.versions.node} = {}) {
 const expectedMajor = readExpectedNodeMajor(root);
 const actualMajor = Number(String(nodeVersion).split('.')[0]);
 const ok = actualMajor === expectedMajor;
 return {
  component: 'node',
  status: ok ? 'ok' : 'mismatch',
  expected: `v${expectedMajor}.x`,
  actual: `v${nodeVersion}`,
  detail: ok ? `Node.js v${nodeVersion}` : `Expected Node.js ${expectedMajor}.x, found v${nodeVersion}`,
 };
}

function readJson(filePath) {
 return JSON.parse(readFileSync(filePath, 'utf8'));
}

export function findFirstSymlink(dirPath) {
 if (!existsSync(dirPath)) return null;
 const stack = [dirPath];
 while (stack.length > 0) {
  const current = stack.pop();
  let entries;
  try {
   entries = readdirSync(current, {withFileTypes: true});
  } catch {
   continue;
  }
  for (const entry of entries) {
   const full = join(current, entry.name);
   if (entry.isSymbolicLink() || lstatSync(full).isSymbolicLink()) return full;
   if (entry.isDirectory()) stack.push(full);
  }
 }
 return null;
}

export function checkNpmPackageDir(subdir, {root = REPO_ROOT, requiredBins = [], platform = process.platform} = {}) {
 const dir = join(root, subdir);
 const pkgPath = join(dir, 'package.json');
 const lockPath = join(dir, 'package-lock.json');
 const nmDir = join(dir, 'node_modules');
 if (!existsSync(pkgPath) || !existsSync(lockPath)) {
  return {component: subdir, status: 'missing', detail: `Missing package.json or package-lock.json in ${subdir}`};
 }
 const pkg = readJson(pkgPath);
 const lock = readJson(lockPath);
 const declared = {...(pkg.dependencies || {}), ...(pkg.devDependencies || {})};
 const lockPackages = lock.packages || {};
 if (!existsSync(nmDir)) {
  return {
   component: subdir,
   status: 'missing',
   expected: `${Object.keys(declared).length} lockfile packages`,
   actual: 'not installed',
   detail: `${subdir}/node_modules is missing`,
  };
 }
 const missing = [];
 const mismatched = [];
 for (const name of Object.keys(declared)) {
  const lockEntry = lockPackages[`node_modules/${name}`];
  const expectedVersion = lockEntry?.version;
  const installedPkgPath = join(nmDir, ...name.split('/'), 'package.json');
  if (!existsSync(installedPkgPath)) {
   missing.push(name);
   continue;
  }
  if (expectedVersion) {
   const installedVersion = readJson(installedPkgPath).version;
   if (installedVersion !== expectedVersion) {
    mismatched.push(`${name}@${installedVersion} (expected ${expectedVersion})`);
   }
  }
 }
 for (const bin of requiredBins) {
  const binName = platform === 'win32' ? `${bin}.cmd` : bin;
  const binPath = join(nmDir, '.bin', binName);
  if (!existsSync(binPath)) missing.push(`.bin/${binName}`);
 }
 if (missing.length > 0) {
  return {
   component: subdir,
   status: 'missing',
   detail: `Missing in ${subdir}/node_modules: ${missing.join(', ')}`,
  };
 }
 if (mismatched.length > 0) {
  return {
   component: subdir,
   status: 'mismatch',
   detail: `Lockfile mismatch in ${subdir}/node_modules: ${mismatched.join(', ')}`,
  };
 }
 const count = Object.keys(declared).length;
 const label = `${count} lockfile ${count === 1 ? 'package' : 'packages'}`;
 const wranglerVersion = lockPackages['node_modules/wrangler']?.version;
 const summary = wranglerVersion ? `${label} (wrangler ${wranglerVersion})` : label;
 return {
  component: subdir,
  status: 'ok',
  detail: summary,
 };
}

export function checkBrowserComponent({root = REPO_ROOT, platform = process.platform} = {}) {
 const expectedVersion = readPinnedPlaywrightVersion(root);
 const nmDir = join(root, 'node_modules');
 const pwPkgPath = join(nmDir, 'playwright', 'package.json');
 if (!existsSync(pwPkgPath)) {
  return {
   component: 'browser',
   status: 'missing',
   expected: `playwright@${expectedVersion} + chromium`,
   actual: 'not installed',
   detail: `playwright@${expectedVersion} is not installed in root node_modules`,
  };
 }
 const installedVersion = readJson(pwPkgPath).version;
 if (installedVersion !== expectedVersion) {
  return {
   component: 'browser',
   status: 'mismatch',
   expected: `playwright@${expectedVersion}`,
   actual: `playwright@${installedVersion}`,
   detail: `Found playwright@${installedVersion}, expected ${expectedVersion}`,
  };
 }
 const symlink = findFirstSymlink(nmDir);
 if (symlink) {
  return {
   component: 'browser',
   status: 'mismatch',
   detail: `Root node_modules contains a symlink (${symlink}); reinstall with --no-bin-links for publication-guard compatibility`,
  };
 }
 let chromiumPath = '';
 try {
  const req = createRequire(join(root, 'package.json'));
  const pw = req(join(nmDir, 'playwright'));
  chromiumPath = pw.chromium.executablePath();
 } catch (error) {
  return {
   component: 'browser',
   status: 'mismatch',
   detail: `Unable to load playwright from root node_modules: ${error.message}`,
  };
 }
 if (!chromiumPath || !existsSync(chromiumPath)) {
  return {
   component: 'browser',
   status: 'missing',
   expected: `playwright@${expectedVersion} + chromium`,
   actual: `playwright@${installedVersion} (chromium missing)`,
   detail: `Chromium binary not found at ${chromiumPath || '(unresolved)'}`,
  };
 }
 if (platform !== 'win32') {
  try {
   accessSync(chromiumPath, fsConstants.X_OK);
  } catch {
   return {
    component: 'browser',
    status: 'mismatch',
    detail: `Chromium binary is not executable: ${chromiumPath}`,
   };
  }
 }
 return {
  component: 'browser',
  status: 'ok',
  detail: `playwright@${installedVersion} + chromium (${chromiumPath})`,
  chromiumPath,
 };
}

export function checkEnvironment({profile = 'full', root = REPO_ROOT, platform = process.platform, files} = {}) {
 const resolved = resolveProfile(profile, {root, files});
 const results = [];
 for (const component of resolved.components) {
  if (component === 'node') {
   results.push(checkNodeComponent({root}));
  } else if (component === 'backend') {
   results.push(checkNpmPackageDir('backend', {root, requiredBins: ['wrangler', 'tsc', 'vitest'], platform}));
  } else if (component === 'engine') {
   results.push(checkNpmPackageDir('match-engine', {root, platform}));
  } else if (component === 'browser') {
   results.push(checkBrowserComponent({root, platform}));
  }
 }
 const notes = [];
 if (platform !== 'win32' && existsSync(join(root, 'backend', 'node_modules', '.bin'))) {
  if (findFirstSymlink(join(root, 'backend', 'node_modules', '.bin'))) {
   notes.push(
    'Linux note: backend/node_modules/.bin contains npm symlinks, which causes tests/publication-gate.test.mjs and match-engine/tests/lab-route.test.mjs to fail if run in the same checkout (CI runs site, engine, and backend in separate clean jobs).'
   );
  }
 }
 const ok = results.every(r => r.status === 'ok');
 return {ok, profile: resolved.name, reason: resolved.reason, results, notes};
}

function runCmd(command, args, {cwd, platform = process.platform, env = process.env} = {}) {
 const isWin = platform === 'win32';
 const cmd = isWin && command === 'npm' ? 'npm.cmd' : command;
 const res = spawnSync(cmd, args, {cwd, env, stdio: 'inherit', shell: isWin && command === 'npm'});
 if (res.error) throw res.error;
 if (res.status !== 0) {
  throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
 }
}

function canSudoWithoutPassword(platform = process.platform) {
 if (platform !== 'linux') return false;
 if (typeof process.getuid === 'function' && process.getuid() === 0) return true;
 const res = spawnSync('sudo', ['-n', 'true'], {stdio: 'ignore'});
 return res.status === 0;
}

export function setupEnvironment({
 profile = 'full',
 root = REPO_ROOT,
 force = false,
 platform = process.platform,
 files,
 runner = runCmd,
} = {}) {
 const startedAt = Date.now();
 const before = checkEnvironment({profile, root, platform, files});
 const actions = [];
 const nodeResult = before.results.find(r => r.component === 'node');
 if (nodeResult && nodeResult.status !== 'ok') {
  throw new Error(`${nodeResult.detail}. Install or activate Node.js ${readExpectedNodeMajor(root)} and re-run.`);
 }

 for (const item of before.results) {
  if (item.component === 'node') continue;
  if (item.status === 'ok' && !force) {
   actions.push({component: item.component, action: 'skipped', reason: 'already satisfied'});
   continue;
  }
  if (item.component === 'backend') {
   runner('npm', ['--prefix', 'backend', 'ci', '--prefer-offline', '--no-audit', '--no-fund'], {cwd: root, platform});
   actions.push({component: 'backend', action: 'installed'});
  } else if (item.component === 'match-engine') {
   runner('npm', ['--prefix', 'match-engine', 'ci', '--prefer-offline', '--no-audit', '--no-fund'], {cwd: root, platform});
   actions.push({component: 'match-engine', action: 'installed'});
  } else if (item.component === 'browser') {
   const version = readPinnedPlaywrightVersion(root);
   const pwPkgPath = join(root, 'node_modules', 'playwright', 'package.json');
   const hasMatchingPw =
    !force &&
    existsSync(pwPkgPath) &&
    readJson(pwPkgPath).version === version &&
    !findFirstSymlink(join(root, 'node_modules'));
   if (!hasMatchingPw) {
    runner(
     'npm',
     ['install', '--no-save', '--no-package-lock', '--no-bin-links', '--no-audit', '--no-fund', `playwright@${version}`],
     {cwd: root, platform}
    );
   }
   const cliPath = join(root, 'node_modules', 'playwright', 'cli.js');
   if (platform === 'linux' && canSudoWithoutPassword(platform)) {
    try {
     runner(process.execPath, [cliPath, 'install', '--with-deps', 'chromium'], {
      cwd: root,
      platform,
      env: {...process.env, DEBIAN_FRONTEND: 'noninteractive'},
     });
    } catch {
     runner(process.execPath, [cliPath, 'install', 'chromium'], {cwd: root, platform});
    }
   } else {
    runner(process.execPath, [cliPath, 'install', 'chromium'], {cwd: root, platform});
   }
   actions.push({component: 'browser', action: 'installed'});
  }
 }

 const after = checkEnvironment({profile: before.profile, root, platform, files});
 return {
  ok: after.ok,
  profile: after.profile,
  reason: after.reason,
  durationMs: Date.now() - startedAt,
  actions,
  results: after.results,
  notes: after.notes,
 };
}

function parseCliArgs(argv) {
 const args = [...argv];
 let command = 'check';
 if (args[0] && !args[0].startsWith('-')) command = args.shift();
 let profile = 'full';
 let json = false;
 let force = false;
 let help = false;
 for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--help' || arg === '-h') help = true;
  else if (arg === '--json') json = true;
  else if (arg === '--force') force = true;
  else if (arg === '--profile' && args[i + 1]) {
   profile = args[++i];
  } else if (arg.startsWith('--profile=')) {
   profile = arg.slice('--profile='.length);
  } else {
   throw new Error(`Unknown argument: ${arg}`);
  }
 }
 return {command, profile, json, force, help};
}

function printHelp() {
 const lines = [
  'Usage: node tools/dev-env.mjs <check|setup> [--profile <name>] [--force] [--json]',
  '',
  'Commands:',
  '  check    Read-only environment verification (never installs or writes files)',
  '  setup    Idempotent setup: installs only missing or mismatched components',
  '',
  'Profiles (default: full):',
  ...Object.entries(PROFILES).map(([k, v]) => `  ${k.padEnd(9)} ${v.description}`),
  '  auto      Detect minimal profile from current git changes (mirrors ci-general.yml)',
  '',
  'Safety: never connects to remote D1, runs migrations, deploys, or modifies lockfiles.',
 ];
 console.log(lines.join('\n'));
}

function printReport(report, command) {
 const header = report.reason
  ? `dev-env ${command} [profile=${report.profile}] (${report.reason})`
  : `dev-env ${command} [profile=${report.profile}]`;
 console.log(header);
 for (const item of report.results) {
  const tag = item.status === 'ok' ? 'PASS' : item.status.toUpperCase();
  console.log(`  [${tag}] ${item.component.padEnd(13)} ${item.detail}`);
 }
 if (report.actions?.length) {
  const summary = report.actions.map(a => `${a.component}:${a.action}`).join(', ');
  console.log(`  Actions: ${summary} (${report.durationMs} ms)`);
 }
 for (const note of report.notes || []) {
  console.log(`  Note: ${note}`);
 }
 if (!report.ok && command === 'check') {
  console.log(`  Fix: node tools/dev-env.mjs setup --profile ${report.profile}`);
 }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
 try {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
   printHelp();
   process.exit(0);
  }
  if (opts.command !== 'check' && opts.command !== 'setup') {
   throw new Error(`Unknown command "${opts.command}". Use "check" or "setup".`);
  }
  const report =
   opts.command === 'check'
    ? checkEnvironment({profile: opts.profile})
    : setupEnvironment({profile: opts.profile, force: opts.force});
  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else printReport(report, opts.command);
  process.exit(report.ok ? 0 : 1);
 } catch (error) {
  console.error(`dev-env error: ${error.message}`);
  process.exit(1);
 }
}
