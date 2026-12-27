// CI-only preview for the browser regression: port 2000 on loopback, no Worker, no D1/R2.
// Ordinary development keeps using tools/dev.mjs, whose data comes from Cloudflare Preview.
import {readFileSync} from 'node:fs';
import {createPreviewServer} from './dev-standings-preview.mjs';
if(process.argv.length!==2)throw Error('CI browser preview accepts no CLI flags');
const portrait=readFileSync(new URL('../tests/fixtures/synthetic-portrait.webp',import.meta.url));
createPreviewServer({subdomains:true,fixtureDatasetForTests:true,readPortrait:async()=>portrait})
 .listen(2000,'127.0.0.1',()=>console.log('CI browser preview: http://app.localhost:2000'));
