// Node-only, protected Debug construction. Debug matches are independent and
// deterministic, so the corpus builder may simulate them on several threads.
import {createHash} from 'node:crypto';
import {availableParallelism} from 'node:os';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {simulateDebugMatch} from './dev-match-simulator.mjs';
import {debugRoster} from './dev-match-rosters.mjs';

const MAX_THREADS=4;
export async function simulateDebugMatchRequest(request){
 if(request.homeRoster!==undefined||request.awayRoster!==undefined){
  if(!Array.isArray(request.homeRoster)||!Array.isArray(request.awayRoster))throw Error('Both Debug rosters required');
  return simulateDebugMatch(request);
 }
 // Offline fixture generation only; the live builder always supplies both rosters.
 const [homeRoster,awayRoster]=await Promise.all([debugRoster(request.homeClubId),debugRoster(request.awayClubId)]);
 return simulateDebugMatch({...request,homeRoster,awayRoster});
}

/** `close()` must be called once every simulation has settled. */
export function createDebugMatchPool(threads=Math.min(MAX_THREADS,availableParallelism())){
 if(threads<2)return {simulate:simulateDebugMatchRequest,close:async()=>{}};
 const pending=new Map();
 let nextId=0,failure=null;
 const fail=error=>{
  failure??=error;
  for(const {reject} of pending.values())reject(failure);
  pending.clear();
 };
 const workers=Array.from({length:threads},()=>{
  const worker=new Worker(new URL(import.meta.url),{execArgv:[]});
  worker.on('message',({id,score,error})=>{
   const job=pending.get(id);
   if(!job)return;
   pending.delete(id);
   if(error)job.reject(error);else job.resolve(score);
  });
  worker.on('error',fail);
  worker.on('exit',()=>fail(Error('Debug match worker stopped')));
  return worker;
 });
 return {
  simulate:request=>new Promise((resolve,reject)=>{
   if(failure)return reject(failure);
   const id=nextId++;
   pending.set(id,{resolve,reject});
   workers[id%threads].postMessage({id,request});
  }),
  close:async()=>{await Promise.all(workers.map(worker=>worker.terminate()));}
 };
}

if(!isMainThread&&parentPort){
 // Same SHA-256 bytes as WebCrypto, without its thread-pool hop per digest.
 // This changes the worker's own global only; the shared engine is untouched.
 const digest=crypto.subtle.digest.bind(crypto.subtle);
 Object.defineProperty(crypto.subtle,'digest',{value:async(algorithm,data)=>{
  if(algorithm!=='SHA-256'||!(data instanceof Uint8Array))return digest(algorithm,data);
  return Uint8Array.from(createHash('sha256').update(data).digest()).buffer;
 }});
 parentPort.on('message',async({id,request})=>{
  try{parentPort.postMessage({id,score:await simulateDebugMatchRequest(request)});}
  catch(error){parentPort.postMessage({id,error});}
 });
}
