import {pathToFileURL} from 'node:url';

const origin='https://app.preview.footballconductor.com';
const expectedEnv={schemaVersion:1,pool:'dev-preview',origin,sharedWorld:true,separateSignIn:true};
const checks=[
 {name:'canonical-pool',path:'/api/dev/environment',headers:{'X-FC-Expected-Pool':'dev-preview'},status:200,body:expectedEnv},
 {name:'retired-pool-header',path:'/api/dev/environment',headers:{'X-FA-Expected-Pool':'dev-preview'},status:503,body:{error:{code:'environment_unavailable'}}},
 {name:'mixed-pool-headers',path:'/api/dev/environment',headers:{'X-FC-Expected-Pool':'dev-preview','X-FA-Expected-Pool':'dev-preview'},status:503,body:{error:{code:'environment_unavailable'}}},
 {name:'wrong-pool',path:'/api/dev/environment',headers:{'X-FC-Expected-Pool':'production'},status:503,body:{error:{code:'environment_unavailable'}}},
 {name:'anonymous-session',path:'/api/account/session',headers:{},status:401,body:{error:{code:'unauthorized'}}}
];
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
async function boundedJson(response){
 if(!response.body||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??''))throw Error('invalid_json_response');
 const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   bytes+=value.byteLength;if(bytes>4096)throw Error('response_too_large');
   text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
/** Fixed anonymous GETs only; no caller URL, cookie, token, redirect or retry. */
export async function probePreview(send=fetch){
 const results=[];
 for(const test of checks){
  let status=null,bodyMatches=false,reason=null;
  try{
   const response=await send(origin+test.path,{method:'GET',headers:{Accept:'application/json',...test.headers},redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(10000)});
   status=response.status;
   if(status!==test.status){await response.body?.cancel();reason='unexpected_status'}
   else if(response.headers.has('set-cookie')){await response.body?.cancel();reason='unexpected_cookie'}
   else{
    const body=await boundedJson(response);
    bodyMatches=JSON.stringify(canonical(body))===JSON.stringify(canonical(test.body));
    if(!bodyMatches)reason='unexpected_contract';
   }
  }catch{reason='transport_or_response_error'}
  results.push({test:test.name,expected:test.status,http:status,contract:bodyMatches,passed:reason===null&&status===test.status&&bodyMatches,reason});
 }
 return {target:origin,method:'GET',checks:results,passed:results.every(r=>r.passed)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const report=await probePreview();
 console.log('BR10C_HOSTED_PROBE '+JSON.stringify(report));
 if(!report.passed)process.exitCode=1;
}
