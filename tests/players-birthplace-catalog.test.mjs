import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root='data/players/birthplaces';
const run=(...args)=>execFileSync(process.execPath,args,{stdio:'pipe'});
test('pinned birthplace catalog and Admin projection are consistent',()=>{
 run('tools/check-player-birthplace-catalog.mjs');
 run('tools/build-admin-birthplace-catalog.mjs','--check');
});
test('retained evidence reconstructs every canonical geography file',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'fc-birthplace-'));
 try{
  const out=join(tmp,'catalog');
  run('tools/assemble-player-birthplaces-v2.mjs',root+'/evidence/schema1',root+'/evidence/reviewed',out);
  for(const p of ['regions.json','clubs.json',...readdirSync(root+'/countries').map(p=>'countries/'+p)])
   assert.deepEqual(readFileSync(join(out,p)),readFileSync(join(root,p)),p);
 }finally{rmSync(tmp,{recursive:true,force:true});}
});
