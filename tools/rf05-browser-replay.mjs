// RF05 integrated test entrypoint. Fail closed if loopback-only OS isolation is unavailable.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {readlinkSync} from 'node:fs';
import {root,withR1,localEnv} from '../backend/tools/rf05-profile-sources.mjs';
const playwright=process.env.FC_ADMIN_PLAYWRIGHT||fileURLToPath(import.meta.resolve('playwright'));
assert.equal(process.platform,'linux','RF05 no-egress proof requires Linux network namespace support');
assert.ok(process.getuid()>0&&process.getgid()>0,'Use a non-root hosted runner; never execute candidate tests as root');
const parentNetworkNamespace=readlinkSync('/proc/self/ns/net');
withR1(({r1,copy,s1,lockSha256,v0Patch})=>{
 // Use the existing hosted runner's noninteractive sudo only to create a network
 // namespace and bring up loopback. Drop uid/gid, supplementary groups and all
 // capabilities BEFORE executing Node, Wrangler, Playwright or candidate tests.
 // Do not change container capabilities/security policy or fall back to host networking.
 const manifest=JSON.stringify({s1,lockSha256,v0Patch,parentNetworkNamespace});
 const cleanEnv=Object.entries(localEnv(s1.head)).map(([key,value])=>key+'='+value);
 const result=spawnSync('sudo',['-n','unshare','--net','--','sh','-c',
  'set -eu; ip link set lo up; uid="$1"; gid="$2"; shift 2; exec setpriv --reuid "$uid" --regid "$gid" --clear-groups --no-new-privs --bounding-set=-all -- env -i "$@"',
  'rf05-isolated',String(process.getuid()),String(process.getgid()),...cleanEnv,process.execPath,'--experimental-strip-types','backend/tools/rf05-cross-version.mjs',r1,copy,playwright,manifest],{cwd:root,env:localEnv(s1.head),stdio:'inherit'});
 if(result.error)throw result.error;
 assert.equal(result.status,0,'RF05 isolated browser/Worker test failed or namespace unavailable; no fallback');
},{v0:true});
