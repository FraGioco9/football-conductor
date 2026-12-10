// Node-only DEV bridge. The protected preview server serializes only the resulting
// synthetic trajectory as a virtual browser module. No DB, API, or live key.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const run=promisify(execFile);
export async function generateDebugProgressionHistory(){
 const {stdout}=await run(process.execPath,['--experimental-strip-types',fileURLToPath(new URL('./dev-progression-history-engine.mjs',import.meta.url))],{encoding:'utf8',timeout:120000,maxBuffer:2*1024*1024});
 return JSON.parse(stdout);
}
export const DEBUG_PROGRESSION_HISTORY=await generateDebugProgressionHistory();
