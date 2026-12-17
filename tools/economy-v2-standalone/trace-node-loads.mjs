import {appendFileSync,readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const workspace=fileURLToPath(new URL('../../',import.meta.url));
const directory=process.env.ECOV2_D07_TRACE_DIR;
if(!directory)throw Error('Missing D07 trace directory');
const allowed=new Set(JSON.parse(readFileSync(join(directory,'allowed.json'),'utf8')));
const observed=new Set();
const output=join(directory,process.pid+'.jsonl');

registerHooks({
 load(url,context,nextLoad){
  if(url.startsWith('node:'))return nextLoad(url,context);
  if(!url.startsWith('file:'))throw Error('Unsupported D07 module URL '+url);
  const path=relative(workspace,fileURLToPath(url)).split(sep).join('/');
  if(!allowed.has(path))throw Error('Unpinned D07 module '+path);
  if(!observed.has(path)){
   observed.add(path);
   appendFileSync(output,JSON.stringify(path)+'\n');
  }
  return nextLoad(url,context);
 },
});
