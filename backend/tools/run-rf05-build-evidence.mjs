import {cpSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {root,R1,preflight,withR1,run} from './rf05-profile-sources.mjs';
const s1=preflight();
for(const dir of ['rf04-floor-evidence','rf05-native-build-evidence'])assert.ok(!existsSync(join(root,dir)),'Stale evidence directory: '+dir);
withR1(({r1})=>{
 try{run(r1,['--experimental-strip-types','backend/tools/rf04-floor-evidence.mts'],{head:R1.head});}
 finally{if(existsSync(join(r1,'rf04-floor-evidence')))cpSync(join(r1,'rf04-floor-evidence'),join(root,'rf04-floor-evidence'),{recursive:true});}
});
run(root,['--experimental-strip-types','backend/tools/rf05-native-build-evidence.mts'],{head:s1.head});
