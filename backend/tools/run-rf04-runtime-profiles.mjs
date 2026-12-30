// Run the selected Worker runtime tests against the current source.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const backend=join(root,'backend');
const args=process.argv.slice(2),selectors=[],exclusions=[],options=[];
for(let i=0;i<args.length;i++){
 const a=args[i];
 if(a==='--exclude'||a==='-t'||a==='--testNamePattern'){
  const value=args[++i];assert.ok(value&&!value.startsWith('-'),'Missing test selector value');
  if(a==='--exclude')exclusions.push(value);else options.push(a,value);
 }else if(a.startsWith('--exclude='))exclusions.push(a.slice('--exclude='.length));
 else if(a.startsWith('--testNamePattern='))options.push(a);
 else if(a.startsWith('-'))throw Error('Unsupported runtime profile argument: '+a+' (use exact file selectors and optional --exclude/-t)');
 else selectors.push(a);
}
const all=readdirSync(join(backend,'tests')).filter(p=>/(?:runtime\.test\.ts|^d1-integration\.test\.ts)$/.test(p)).map(p=>'tests/'+p).sort();
const normalize=p=>p.replaceAll('\\','/').replace(/^\.\//,'').replace(/^backend\//,'');
for(const p of [...selectors,...exclusions])assert.ok(all.includes(normalize(p)),'Unknown exact runtime file: '+p);
const files=all.filter(p=>(!selectors.length||selectors.map(normalize).includes(p))&&!exclusions.map(normalize).includes(p));
assert.ok(files.length,'Empty runtime inventory');
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(process.env.EXPECTED_SHA)assert.equal(head,process.env.EXPECTED_SHA);
console.log('WORKER_RUNTIME '+JSON.stringify({head,files,localOnly:true}));
const proc=spawnSync(process.execPath,[join(backend,'node_modules/vitest/vitest.mjs'),'run',...files,...options],{
 cwd:backend,stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false',CI:process.env.CI||'true'}
});
if(proc.error)throw proc.error;
assert.equal(proc.status,0,'Worker runtime failed: '+(proc.signal||proc.status));
