/** Exact-source offline build comparison. Only evidence is retained, never a deployable package. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,rm,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {preparePreview,verifyPreviewPackage} from './prepare-preview.mts';
const repository=fileURLToPath(new URL('../../',import.meta.url));
const git=(...args:string[])=>execFileSync('git',args,{cwd:repository,encoding:'utf8'}).trim();
const sourceSha=git('rev-parse','HEAD'),sourceTree=git('rev-parse','HEAD^{tree}');
assert.equal(sourceSha,process.env.EXPECTED_SHA??sourceSha);
assert.equal(git('status','--porcelain','--untracked-files=no'),'');
const hash=(v:Uint8Array|string)=>createHash('sha256').update(v).digest('hex');
const source=await readFile(join(repository,'backend/src/http-admin.ts'),'utf8');
assert.equal(source.split('const playerReplayCreationFrozen:boolean=true;').length,2);
assert.ok(!source.includes('const playerReplayCreationFrozen:boolean=false;'));
const temp=await mkdtemp(join(tmpdir(),'fc-rf04-floor-'));
const evidence=join(repository,'rf04-floor-evidence');
const target={sourceSha,repository,accountId:'1'.repeat(32),databaseId:'11111111-1111-4111-8111-111111111111',origin:'https://app.preview.footballconductor.com'};
try{
 const outputA=join(temp,'package-a'),outputB=join(temp,'package-b');
 // Independent fresh extractions and dry-run compilations, with identical logical
 // source/config/output paths so Wrangler cannot embed differing temporary paths.
 // Preserve the first untouched package before creating the second; no normalization.
 const output=join(temp,'package'),freshBuildWorkspace=join(temp,'build-workspace');
 const a=await preparePreview({...target,output,freshBuildWorkspace});
 await rename(output,outputA);
 const b=await preparePreview({...target,output,freshBuildWorkspace});
 await rename(output,outputB);
 assert.deepEqual(await verifyPreviewPackage(outputA),a);assert.deepEqual(await verifyPreviewPackage(outputB),b);
 assert.equal(a.sourceTree,sourceTree);assert.equal(b.sourceTree,sourceTree);
 assert.equal(a.publicationAuthorized,false);assert.equal(b.publicationAuthorized,false);
 const first=new Map(a.files.map(x=>[x.path,x])),second=new Map(b.files.map(x=>[x.path,x]));
 const differences=[...new Set([...first.keys(),...second.keys()])].filter(p=>JSON.stringify(first.get(p))!==JSON.stringify(second.get(p)));
 const manifestBytesA=await readFile(join(outputA,'manifest.json')),manifestBytesB=await readFile(join(outputB,'manifest.json'));
 const report={head:sourceSha,tree:sourceTree,sourceSha256:hash(source),lockSha256:hash(await readFile(join(repository,'backend/package-lock.json'))),node:process.version,wrangler:JSON.parse(await readFile(join(repository,'backend/node_modules/wrangler/package.json'),'utf8')).version,manifestA:hash(manifestBytesA),manifestB:hash(manifestBytesB),manifestBytesIdentical:manifestBytesA.equals(manifestBytesB),independentFreshBuilds:true,identicalLogicalPaths:true,files:a.files.length,assetFiles:a.files.filter(x=>x.path.startsWith('assets/')).length,bundleFiles:a.files.filter(x=>x.path.startsWith('bundle/')).length,differences,syntheticTarget:true,publicationAuthorized:false};
 await mkdir(evidence,{recursive:true});
 await writeFile(join(evidence,'manifest-a.json'),JSON.stringify(a,null,2)+'\n');
 await writeFile(join(evidence,'manifest-b.json'),JSON.stringify(b,null,2)+'\n');
 await writeFile(join(evidence,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log('RF04_FLOOR_BUILD '+JSON.stringify(report));
 assert.deepEqual(differences,[],'Offline build bytes are not identical');
 assert.ok(manifestBytesA.equals(manifestBytesB),'Manifest bytes are not identical');
 assert.deepEqual(a,b);assert.equal(git('status','--porcelain','--untracked-files=no'),'');
 console.log('RF04_FLOOR_REPRODUCIBILITY PASS');
}finally{await rm(temp,{recursive:true,force:true})}
