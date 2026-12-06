// SI-06C temporary owner-approved application package gate. No API calls.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {verifyPreviewPackage} from './prepare-preview.mts';
const [directory,sourceSha,sourceTree,mode]=process.argv.slice(2);
assert.ok(process.argv.length===5||process.argv.length===6&&mode==='--verify-only','Invalid arguments');
assert.match(sourceSha,/^[a-f0-9]{40}$/);
assert.match(sourceTree,/^[a-f0-9]{40}$/);
const root=resolve(directory),m=await verifyPreviewPackage(root);
assert.equal(m.sourceSha,sourceSha);
assert.equal(m.sourceTree,sourceTree);
assert.equal(m.pool,'dev-preview');
assert.equal(m.origin,'https://app.preview.footballconductor.com');
assert.deepEqual(m.target,{accountId:'e20c88bb42826f59efea469af0f82f96',databaseId:'49fd05a0-47c1-4861-a9ca-1852e2ab11a7'});
assert.equal(m.publicationAuthorized,false);
for(const file of ['bundle/preview.js','assets/admin/index.html','assets/assets/admin-support.mjs','assets/assets/admin-support.css'])assert.ok(m.files.some(x=>x.path===file),'Missing '+file);
const html=await readFile(join(root,'assets/admin/index.html'),'utf8');
assert.ok(html.includes('admin-support.mjs')&&html.includes('admin-support.css'));
const config=JSON.parse(await readFile(join(root,'wrangler.json'),'utf8'));
assert.equal(config.name,'preview');
assert.equal(config.workers_dev,false);
assert.equal(config.preview_urls,false);
assert.equal(config.no_bundle,true);
// Never attach Support D1 directly to Admin. Keep existing dashboard vars
// and inherited encrypted secrets; the pre-deployment readback verifies them.
const stage={...config,keep_vars:true,vars:{...config.vars,SUPPORT_ENABLED:'false'},services:[{binding:'SUPPORT_SERVICE',service:'football-conductor-support-preview'}]};
if(mode!=='--verify-only')await writeFile(join(root,'wrangler-support-stage.json'),JSON.stringify(stage,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({sourceSha,sourceTree,files:m.files.length,mode:mode??'stage-config',target:'preview',supportEnabled:false,publicationAuthorized:false}));
