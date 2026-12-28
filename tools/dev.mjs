// DEV launcher: local Worker code with the shared Cloudflare DEV/Preview D1 & R2.
// Ordinary development never creates or uses a local D1 database.
import {spawn} from 'node:child_process';
import {networkInterfaces} from 'node:os';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const LOCAL_API='http://127.0.0.1:8787';

function isPrivateIPv4Literal(value){
 const parts=typeof value==='string'?value.split('.'):[];
 if(parts.length!==4||parts.some(part=>!/^(0|[1-9][0-9]{0,2})$/.test(part)||Number(part)>255))return false;
 const [first,second]=parts.map(Number);
 return first===10||(first===172&&second>=16&&second<=31)||(first===192&&second===168);
}

// Only explicitly selected, owned RFC1918 Wi-Fi/LAN interfaces are eligible.
// Never infer LAN exposure from inherited environment variables.
export function validateLanAddress(value,interfaces=networkInterfaces()){
 const parts=typeof value==='string'?value.split('.'):[];
 if(parts.length!==4||parts.some(part=>!/^(0|[1-9][0-9]{0,2})$/.test(part)||Number(part)>255))
  throw Error('LAN address must be an IPv4 literal, e.g. 192.168.1.90');
 if(!isPrivateIPv4Literal(value))
  throw Error('LAN address must be a private RFC1918 IPv4 address');
 const owned=Object.values(interfaces||{}).flatMap(entries=>entries||[])
  .some(entry=>entry.family==='IPv4'&&!entry.internal&&entry.address===value);
 if(!owned)throw Error('LAN address must be assigned to an active non-loopback interface on this PC');
 return value;
}

export function localDevPlan({platform=process.platform,execPath=process.execPath,env=process.env,lanAddress=null}={}){
 const localEnv={...env,FC_ADMIN_API_TARGET:LOCAL_API,FC_ADMIN_API_POOL:'',FC_DEV_LAN:'',FC_DEV_LAN_HOST:''};
 if(lanAddress!==null&&!isPrivateIPv4Literal(lanAddress))throw Error('LAN address must be a private RFC1918 IPv4 address');
 const source=env.FC_DEV_OPERATOR_SOURCE??'';
 if(source&&!/^[a-f0-9]{40}$/.test(source))throw Error('DEV operator requires an exact source SHA');
 // The operator still answers only on this PC: the LAN listener never forwards it.
 const vars=[
  ...(source?['--var','DEV_OPERATOR_ENABLED:true','--var','DEV_OPERATOR_SOURCE:'+source]:[]),
  ...(lanAddress?['--var','PLAYER_LAN_ORIGIN:http://'+lanAddress+':2000']:[])
 ];
 const workerVars=vars.length?['--',...vars]:[];
 const frontendEnv=lanAddress?{...localEnv,FC_DEV_LAN:'1',FC_DEV_LAN_HOST:lanAddress}:localEnv;
 return [
  {name:'backend',command:platform==='win32'?'npm.cmd':'npm',args:['run','dev:shared','--prefix','backend',...workerVars],options:{cwd:ROOT,env:localEnv,stdio:'inherit',shell:platform==='win32'}},
  {name:'frontend',command:execPath,args:['tools/dev-app-preview.mjs'],options:{cwd:ROOT,env:frontendEnv,stdio:'inherit'}}
 ];
}

/** Parse before starting any children; ordinary DEV always uses Cloudflare Preview D1. */
export function selectDevMode(flags=[]){
 if(flags.length===0)return {mode:'remote-d1',lanAddress:null};
 if(flags.length===2&&flags[0]==='--lan')return {mode:'remote-d1',lanAddress:flags[1]};
 throw Error('DEV usage: node tools/dev.mjs [--lan <private IPv4>]');
}

export function startLocalDev({proc=process,spawnChild=spawn,interfaces=networkInterfaces}={}){
 const choice=selectDevMode(proc.argv.slice(2));
 const lanAddress=choice.lanAddress?validateLanAddress(choice.lanAddress,interfaces()):null;
 const children=[];
 let stopping=false;
 const stop=()=>{
  if(stopping)return;
  stopping=true;
  for(const child of children)if(child.pid&&!child.killed)child.kill();
 };
 const fail=(name,error)=>{
  if(stopping)return;
  proc.stderr.write('DEV '+name+' stopped: '+error+'\n');
  proc.exitCode=1;
  stop();
 };
 proc.on('SIGINT',stop);
 proc.on('SIGTERM',stop);
 try{
  for(const spec of localDevPlan({platform:proc.platform,execPath:proc.execPath,env:proc.env,lanAddress})){
   const child=spawnChild(spec.command,spec.args,spec.options);
   children.push(child);
   child.on('error',error=>fail(spec.name,error.message));
   child.on('exit',(code,signal)=>fail(spec.name,'exit '+(code??signal??'unknown')));
  }
 }catch(error){
  fail('startup',error.message);
  return {children,stop};
 }
 proc.stdout.write('DEV: Site http://localhost:2000/ | App http://app.localhost:2000/dashboard\n');
 if(lanAddress)proc.stdout.write('LAN app & API: http://'+lanAddress+':2000/dashboard (sign-in at /account/login; writes go to shared Preview D1)\n');
 proc.stdout.write('Local Worker: http://127.0.0.1:8787; remote binding: football-conductor-dev D1 and fc-player-portraits-dev R2 (Cloudflare Preview)\n');
 proc.stdout.write('Account sign-in: http://app.localhost:2000/account/login (separate session from hosted Preview)\n');
 proc.stdout.write('No deploy, schema migrations or database copy. Actions on this DEV may write to shared Preview D1.\n');
 return {children,stop};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  startLocalDev();
 }catch(error){
  process.stderr.write('DEV startup denied: '+error.message+'\n');
  process.exitCode=1;
 }
}
