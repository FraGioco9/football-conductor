import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {makeReplayFixture} from './replay-fixture.mjs';
import {makeReplayReport} from './replay-report.mjs';

const [revision,...extra]=process.argv.slice(2);
assert.match(revision??'',/^[a-f0-9]{40}$/);
assert.equal(extra.length,0);
const {ECOV2_EXT:E}=globalThis;
const workspace=fileURLToPath(new URL('../../',import.meta.url));
const build=fileURLToPath(new URL('./build-offline.mjs',import.meta.url));
const directory=await mkdtemp(join(tmpdir(),'ecov2-desktop-'));
let browser;

try{
 const html=join(directory,'economy-v2-offline.html');
 execFileSync(process.execPath,[build,revision,html],{cwd:workspace,stdio:'inherit'});
 const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
 const manifest=JSON.parse(await readFile(html+'.manifest.json','utf8'));
 assert.equal(manifest.revision,revision);
 assert.equal(sha256(await readFile(html)),manifest.htmlSha256);

 const dependencyRunner=fileURLToPath(new URL('./run-d07-evidence.mjs',import.meta.url));
 const d07=JSON.parse(execFileSync(process.execPath,[dependencyRunner,revision,html+'.manifest.json'],{
  cwd:workspace,encoding:'utf8',maxBuffer:10*1024*1024,
 }));
 assert.equal(d07.revision,revision);
 assert.equal(d07.suite.status,'PASS');
 assert.equal(d07.suite.totals.failed,0);
 assert.equal(d07.suite.totals.cancelled,0);
 assert.equal(d07.suite.totals.skipped,0);
 assert.equal(d07.suite.totals.todo,0);
 assert.equal(d07.suite.totals.passed,d07.suite.totals.tests);
 console.log('ECOV2_STANDALONE_SUITE '+JSON.stringify({revision,tree:manifest.tree,totals:d07.suite.totals,
  traceRows:d07.trace.length,matrixRows:d07.trace.filter(row=>row.matrix38).length,certification:d07.certification,traceSummary:d07.traceSummary}));
 assert.equal(d07.traceSummary.matrixMapped,38);
 assert.equal(d07.certification,'NOT_CERTIFIED');
 assert.equal(d07.dependencies.browser.htmlSha256,manifest.htmlSha256);
 console.log('ECOV2_DEPENDENCY_CLOSURE '+JSON.stringify({
  revision,tree:manifest.tree,node:d07.node,nodeInputs:d07.dependencies.nodeInputs.length,
  browserInputs:d07.dependencies.browser.sources.length,commonInputs:d07.dependencies.browser.commonInputs,
  htmlSha256:manifest.htmlSha256,evidenceDigest:d07.evidenceDigest,
 }));

 const {input}=await makeReplayFixture(revision);
 const expected=await makeReplayReport(input,revision);
 assert.equal(expected.status,'MATCH');
 assert.equal(expected.receipts,1);
 const replayFile=join(directory,'fixture.json');
 await writeFile(replayFile,E.serialize(input));
 const invalidFile=join(directory,'wrong-revision.json');
 const wrongRevision=revision==='0'.repeat(40)?'1'.repeat(40):'0'.repeat(40);
 await writeFile(invalidFile,E.serialize({...input,revision:wrongRevision}));

 browser=await chromium.launch();
 const context=await browser.newContext({offline:true,viewport:{width:1440,height:900}});
 const page=await context.newPage();
 const pageErrors=[],networkRequests=[];
 page.on('pageerror',error=>pageErrors.push(error.message));
 page.on('request',request=>{if(/^(?:https?|wss?):/.test(request.url()))networkRequests.push(request.url());});
 await page.goto(pathToFileURL(html).href);
 assert.equal(new URL(page.url()).protocol,'file:');
 assert.equal(await page.evaluate(()=>isSecureContext&&typeof crypto.subtle?.digest==='function'),true);
 assert.equal(JSON.parse(await page.locator('#summary').innerText()).revision,revision);
 assert.equal(await page.locator('#trace tr').count(),68);
 assert.equal(await page.locator('#saveReplay').isDisabled(),true);

 await page.locator('#report').setInputFiles(replayFile);
 await page.locator('#replay').click();
 await page.waitForFunction(()=>!document.getElementById('saveReplay').disabled,undefined,{timeout:60_000});
 assert.deepEqual(JSON.parse(await page.locator('#reportText').innerText()),JSON.parse(E.serialize(expected)));
 const downloadPromise=page.waitForEvent('download');
 await page.locator('#saveReplay').click();
 const download=await downloadPromise;
 assert.equal(download.suggestedFilename(),'ecov2-replay-report.json');
 const output=join(directory,'actual.json');
 await download.saveAs(output);
 const exported=await readFile(output,'utf8');
 assert.equal(exported,E.serialize(expected)+'\n');

 await page.locator('#report').setInputFiles(invalidFile);
 assert.equal(await page.locator('#saveReplay').isDisabled(),true);
 await page.locator('#replay').click();
 await page.getByText('Formato, perimetro o revisione del replay incompatibili',{exact:true}).waitFor();
 assert.equal(await page.locator('#saveReplay').isDisabled(),true);
 assert.deepEqual(pageErrors,[]);
 assert.deepEqual(networkRequests,[]);
 console.log('ECOV2_DESKTOP_FILE_REPLAY '+JSON.stringify({
  status:'PASS',revision,tree:manifest.tree,node:process.version,browser:browser.version(),
  htmlSha256:manifest.htmlSha256,exportSha256:sha256(exported),reportDigest:expected.reportDigest,
  receipts:expected.receipts,networkRequests:0,wrongRevisionRejected:true,
 }));
}finally{
 try{await browser?.close();}
 finally{await rm(directory,{force:true,recursive:true});}
}
