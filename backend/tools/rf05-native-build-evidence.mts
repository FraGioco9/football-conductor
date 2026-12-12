/** Native S1 offline build comparison: no distributable package survives. */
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
assert.equal(source.split('const playerReplayCreationFrozen:boolean=false;').length,2);
assert.ok(!source.includes('const playerReplayCreationFrozen:boolean=true;'));
const temp=await mkdtemp(join(tmpdir(),'fc-rf05-native-'));
const evidence=join(repository,'rf05-native-build-evidence');
const target={sourceSha,repository,accountId:'1'.repeat(32),databaseId:'11111111-1111-4111-8111-111111111111',origin:'https://app.preview.footballconductor.com'};
try{
 const outputA=join(temp,'package-a'),outputB=join(temp,'package-b');
 const output=join(temp,'package'),freshBuildWorkspace=join(temp,'build-workspace');
 const compilerEvidence:unknown[]=[];
 const onCompilerEvidence=(entry:unknown)=>compilerEvidence.push(entry);
 const a=await preparePreview({...target,output,freshBuildWorkspace,onCompilerEvidence});
 await rename(output,outputA);
 const b=await preparePreview({...target,output,freshBuildWorkspace,onCompilerEvidence});
 await rename(output,outputB);
 assert.deepEqual(await verifyPreviewPackage(outputA),a);assert.deepEqual(await verifyPreviewPackage(outputB),b);
 assert.equal(a.sourceTree,sourceTree);assert.equal(b.sourceTree,sourceTree);
 assert.equal(a.publicationAuthorized,false);assert.equal(b.publicationAuthorized,false);
 const first=new Map(a.files.map(x=>[x.path,x])),second=new Map(b.files.map(x=>[x.path,x]));
 const differences=[...new Set([...first.keys(),...second.keys()])].filter(p=>JSON.stringify(first.get(p))!==JSON.stringify(second.get(p)));
 const manifestBytesA=await readFile(join(outputA,'manifest.json')),manifestBytesB=await readFile(join(outputB,'manifest.json'));
 assert.equal(compilerEvidence.length,2);assert.deepEqual(compilerEvidence[0],compilerEvidence[1]);
 console.log('RF05_S1_README_GENERATOR_PROVENANCE '+JSON.stringify(compilerEvidence[0]));
 const report={profile:'S1_V1_NATIVE',compilerEvidence,head:sourceSha,tree:sourceTree,sourceSha256:hash(source),lockSha256:hash(await readFile(join(repository,'backend/package-lock.json'))),node:process.version,wrangler:JSON.parse(await readFile(join(repository,'backend/node_modules/wrangler/package.json'),'utf8')).version,manifestA:hash(manifestBytesA),manifestB:hash(manifestBytesB),manifestBytesIdentical:manifestBytesA.equals(manifestBytesB),independentFreshBuilds:true,identicalLogicalPaths:true,files:a.files.length,assetFiles:a.files.filter(x=>x.path.startsWith('assets/')).length,bundleFiles:a.files.filter(x=>x.path.startsWith('bundle/')).length,differences,syntheticTarget:true,publicationAuthorized:false};
 await mkdir(evidence,{recursive:true});
 await writeFile(join(evidence,'manifest-a.json'),manifestBytesA);await writeFile(join(evidence,'manifest-b.json'),manifestBytesB);
 for(const [label,dir,entry] of [['a',outputA,first.get('bundle/README.md')],['b',outputB,second.get('bundle/README.md')]] as const){
  assert.ok(entry,'Expected generated README in both packages');const raw=await readFile(join(dir,'bundle/README.md'));
  assert.equal(hash(raw),entry.sha256);assert.equal(raw.length,entry.bytes);
  await writeFile(join(evidence,'wrangler-readme-'+label+'.txt'),raw);
  const encoded=raw.toString('base64');
  console.log('RF05_S1_README_META '+JSON.stringify({label,bytes:raw.length,sha256:hash(raw),encoding:'base64',length:encoded.length}));
  for(let start=0;start<encoded.length;start+=160)console.log('RF05_S1_README_CHUNK '+JSON.stringify({label,start,text:encoded.slice(start,start+160)}));
 }
 await writeFile(join(evidence,'report.json'),JSON.stringify(report,null,2)+'\n');
 assert.deepEqual(differences,[]);assert.ok(manifestBytesA.equals(manifestBytesB));assert.deepEqual(a,b);
 assert.equal(git('status','--porcelain','--untracked-files=no'),'');
 console.log('RF05_S1_BUILD_REPRODUCIBILITY PASS');
}finally{await rm(temp,{recursive:true,force:true})}
